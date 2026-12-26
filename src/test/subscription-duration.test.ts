// @vitest-environment node
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {activateSubscription,getEntitlement,mutateSubscriptionAdmin} from '@/lib/subscriptions';
const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;const db=new Database(),now=Date.now();
const owner={id:'test-owner',name:'owner'},user={id:'duration-member',name:'لاعب'};
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);await db.prepare('INSERT INTO player_accounts(id,name,created_at,last_login_at) VALUES(?,?,?,?)').bind(user.id,user.name,new Date(now).toISOString(),new Date(now).toISOString()).run();},60000);
afterAll(async()=>{await harness?.close();});
const update=(durationMinutes:unknown,planId='day')=>({action:'updatePlan',planId,priceMinor:planId==='trial12h'?0:2400,durationMinutes,enabled:true});
describe('editable plan durations preserve financial snapshots',()=>{
  it('restricts duration changes to server admins and rejects unsafe durations',async()=>{
    await expect(mutateSubscriptionAdmin(user,update(4320))).rejects.toMatchObject({status:403});
    for(const invalid of [0,-1,1.2,NaN,Infinity,'4320',366*1440+1])await expect(mutateSubscriptionAdmin(owner,update(invalid))).rejects.toMatchObject({status:400});
  });
  it('uses 3 days for new orders while preserving an older day order on approval',async()=>{
    const old=await activateSubscription(user,{planId:'day',idempotencyKey:'old-order-duration'},now);
    expect(old.order.durationMinutes).toBe(1440);
    await mutateSubscriptionAdmin(owner,update(4320),now+1);
    await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:old.order.id,reason:'اختبار محلي'},now+2);
    expect((await getEntitlement(user,now+2)).expiresAt).toBe(now+2+1440*60000);
    const fresh=await activateSubscription(user,{planId:'day',idempotencyKey:'new-order-duration'},now+3);
    expect(fresh.order.durationMinutes).toBe(4320);
    expect(await db.prepare("SELECT details FROM subscription_audit WHERE action='updatePlan' ORDER BY created_at DESC LIMIT 1").first('details')).toContain('4320');
  });
  it('allows custom trial duration without resetting once-only claims',async()=>{
    await mutateSubscriptionAdmin(owner,update(90,'trial12h'),now+10);
    const first=await activateSubscription(user,{planId:'trial12h',idempotencyKey:'trial-duration-90'},now+11);
    expect(first.order.durationMinutes).toBe(90);
    expect(await db.prepare('SELECT expires_at-starts_at AS duration FROM subscription_account_trials WHERE account_id=?').bind(user.id).first('duration')).toBe(90*60000);
    await mutateSubscriptionAdmin(owner,update(120,'trial12h'),now+12);
    await expect(activateSubscription(user,{planId:'trial12h',idempotencyKey:'trial-duration-again'},now+13)).rejects.toMatchObject({status:409});
  });
});
