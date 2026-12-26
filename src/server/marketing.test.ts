// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from '@/test/postgres-harness';
import {Database} from './d1';
import {getMarketingAdmin,getMarketingCampaign,mutateMarketingAdmin,trackMarketingVisit} from './marketing';
import {readMarketingContext} from './marketing-attribution';
const mocks=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:mocks.rpc}}));
const db=new Database(),NOW=1_794_500_000_000,owner={id:'test-owner',name:'Owner fixture'};
let harness:PostgresHarness;
beforeAll(async()=>{harness=await createPostgresHarness();mocks.rpc.mockImplementation(harness.rpc);},60_000);
beforeEach(async()=>{
  await harness.pg.exec('TRUNCATE marketing_order_attributions,marketing_account_attributions,marketing_visits,marketing_campaigns,subscription_orders,subscription_audit,subscription_coupons,auth_limits CASCADE;');
  await db.prepare(`INSERT INTO subscription_coupons(id,code,percent_off,enabled,created_at,updated_at) VALUES('coupon-a','SAMRA',50,1,?,?),('coupon-b','SECOND',25,1,?,?)`).bind(NOW,NOW,NOW,NOW).run();
});
afterAll(async()=>{await harness?.close();});
const draft={action:'saveCampaign',couponId:'coupon-a',slug:'partner-a',partnerName:'شريك سمرة',enabled:true,revenueShareBps:1250,attributionDays:30};
async function create(){return (await mutateMarketingAdmin(owner,draft,NOW)).campaign!;}
describe('marketing administration and entries with real Postgres',()=>{
  it('creates persistent campaign, preserves null/zero rates, and never exposes token hashes',async()=>{
    const c=await create();expect(c).toMatchObject({couponId:'coupon-a',couponCode:'SAMRA',discountPercent:50,revision:1,revenueShareBps:1250});
    const changed=await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,revenueShareBps:null},NOW+1);
    expect(changed.campaign).toMatchObject({revision:2,revenueShareBps:null});
    await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:2,revenueShareBps:0},NOW+2);
    const data=await getMarketingAdmin(owner,new URL('https://samra.test/api/marketing-admin'),NOW+3);
    expect(data).toMatchObject({canManage:true,hasMore:false});expect(data.campaigns[0].revenueShareBps).toBe(0);
    expect(JSON.stringify(data)).not.toMatch(/dashboard_token|token_hash/);
  });
  it('uses revision CAS and immutable coupon binding, without duplicate mutation audit entries',async()=>{
    const c=await create();await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,partnerName:'Updated'},NOW+1);
    await expect(mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,partnerName:'Stale'},NOW+1)).rejects.toMatchObject({status:409});
    await expect(mutateMarketingAdmin(owner,{...draft,id:c.id,revision:2,couponId:'coupon-b'},NOW+2)).rejects.toMatchObject({status:409});
    const audits=await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='updateMarketingCampaign'").first<{n:number}>();
    expect(Number(audits?.n)).toBe(1);expect((await getMarketingCampaign(c.id))?.partnerName).toBe('Updated');
  });
  it('rejects duplicate campaign slugs, invalid fields and unauthorized mutations',async()=>{
    await create();await expect(mutateMarketingAdmin(owner,{...draft,couponId:'coupon-b'},NOW+1)).rejects.toMatchObject({status:409});
    for(const patch of [{slug:'//evil.test'},{revenueShareBps:10001},{revenueShareBps:1.5},{attributionDays:91},{enabled:'true'}]){
      await expect(mutateMarketingAdmin(owner,{...draft,...patch},NOW)).rejects.toMatchObject({status:400});
    }
    await expect(mutateMarketingAdmin({id:'untrusted',name:'No role'},draft,NOW)).rejects.toMatchObject({status:403});
  });
  it('issues one-time report tokens, rotates/revokes them and leaves no secret in audits',async()=>{
    const c=await create();const issued=await mutateMarketingAdmin(owner,{action:'issueDashboard',campaignId:c.id,revision:c.revision,validityDays:30},NOW+1);
    expect('token' in issued&&issued.token).toMatch(/^[0-9a-f]{64}$/);
    const token='token' in issued?issued.token:null;
    const saved=await db.prepare('SELECT dashboard_token_hash FROM marketing_campaigns WHERE id=?').bind(c.id).first<{dashboard_token_hash:string}>();
    expect(saved?.dashboard_token_hash).not.toBe(token);
    expect(JSON.stringify((await getMarketingAdmin(owner,new URL('https://samra.test/api/marketing-admin'),NOW+2)))).not.toContain(token);
    const audits=await db.prepare('SELECT details FROM subscription_audit').all();expect(JSON.stringify(audits)).not.toContain(token);
    await mutateMarketingAdmin(owner,{action:'revokeDashboard',campaignId:c.id,revision:2},NOW+3);
    expect(await db.prepare('SELECT dashboard_token_hash,dashboard_token_expires_at FROM marketing_campaigns WHERE id=?').bind(c.id).first()).toEqual({dashboard_token_hash:null,dashboard_token_expires_at:null});
  });
  it('counts repeated valid entries in one browser bucket and authenticates opaque cookies',async()=>{
    const c=await create(),first=await trackMarketingVisit(new Request('https://samra.test/r/partner-a'),c.slug,NOW);
    expect(first.status).toBe(303);expect(first.headers.get('location')).toBe('/#subscriptions');
    const values=first.headers.getSetCookie(),visitor=values.find(v=>v.startsWith('samra_visitor='))!.split(';')[0],ref=values.find(v=>v.startsWith('samra_ref='))!.split(';')[0];
    expect(values.every(value=>value.includes('HttpOnly')&&value.includes('Secure')&&value.includes('SameSite=Lax'))).toBe(true);
    const request=new Request('https://samra.test/r/partner-a',{headers:{cookie:visitor+'; '+ref}});
    const second=await trackMarketingVisit(request,c.slug,NOW+10);expect(second.status).toBe(303);
    expect(await readMarketingContext(request,null,NOW+11)).toMatchObject({campaignId:c.id,source:'link'});
    const counts=await db.prepare('SELECT count(*) AS visits,sum(entry_hits) AS hits FROM marketing_visits').first<{visits:number;hits:number}>();
    expect(Number(counts?.visits)).toBe(1);expect(Number(counts?.hits)).toBe(2);
  });
  it('does not credit preview bots, prefetches or disabled campaigns',async()=>{
    const c=await create();await trackMarketingVisit(new Request('https://samra.test/r/partner-a',{headers:{'user-agent':'WhatsApp/1.0'}}),c.slug,NOW);
    await trackMarketingVisit(new Request('https://samra.test/r/partner-a',{headers:{'purpose':'prefetch'}}),c.slug,NOW);
    expect(Number((await db.prepare('SELECT count(*) AS n FROM marketing_visits').first<{n:number}>())?.n)).toBe(0);
    await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,enabled:false},NOW+1);
    await expect(trackMarketingVisit(new Request('https://samra.test/r/partner-a'),c.slug,NOW+2)).rejects.toMatchObject({status:404});
  });
  it('persists the shared campaign/coupon end, reopens it, and preserves expiry for older clients',async()=>{
    const end=NOW+86_400_000;
    const c=(await mutateMarketingAdmin(owner,{...draft,endsAt:end,expectedEndsAt:null},NOW)).campaign!;
    expect(c.endsAt).toBe(end);
    expect(await db.prepare('SELECT expires_at FROM subscription_coupons WHERE id=?').bind(c.couponId).first('expires_at')).toBe(end);
    const preserved=(await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:c.revision,partnerName:'New name'},NOW+1)).campaign!;
    expect(preserved.endsAt).toBe(end);
    const reopened=(await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:preserved.revision,endsAt:null,expectedEndsAt:end},NOW+2)).campaign!;
    expect(reopened.endsAt).toBeNull();
    expect(await db.prepare('SELECT expires_at FROM subscription_coupons WHERE id=?').bind(c.couponId).first('expires_at')).toBeNull();
  });
  it('rejects stale coupon expiry and campaign revision without any partial writes or phantom audit',async()=>{
    const c=await create(),end=NOW+86_400_000;
    await db.prepare('UPDATE subscription_coupons SET expires_at=? WHERE id=?').bind(end,c.couponId).run();
    await expect(mutateMarketingAdmin(owner,{...draft,id:c.id,revision:c.revision,partnerName:'Stale',endsAt:null,expectedEndsAt:null},NOW+1)).rejects.toMatchObject({status:409});
    expect((await getMarketingCampaign(c.id))?.partnerName).toBe(draft.partnerName);
    const saved=(await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,endsAt:end+1000,expectedEndsAt:end},NOW+2)).campaign!;
    await expect(mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,endsAt:null,expectedEndsAt:end+1000},NOW+2)).rejects.toMatchObject({status:409});
    expect((await getMarketingCampaign(c.id))?.endsAt).toBe(saved.endsAt);
    expect(Number(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='updateMarketingCampaign'").first('n'))).toBe(1);
    await expect(mutateMarketingAdmin(owner,{...draft,couponId:'coupon-b',slug:'partner-b',endsAt:end,expectedEndsAt:end},NOW+3)).rejects.toMatchObject({status:409});
    expect(Number(await db.prepare('SELECT count(*) AS n FROM marketing_campaigns').first('n'))).toBe(1);
  });
  it('validates end dates and permits editing expired metadata without silently extending it',async()=>{
    for(const patch of [{endsAt:'tomorrow',expectedEndsAt:null},{endsAt:NOW,expectedEndsAt:null},{endsAt:NOW+1000},{endsAt:-1,expectedEndsAt:null}]){
      await expect(mutateMarketingAdmin(owner,{...draft,...patch},NOW)).rejects.toMatchObject({status:400});
    }
    const c=(await mutateMarketingAdmin(owner,{...draft,endsAt:NOW+10,expectedEndsAt:null},NOW)).campaign!;
    const edited=await mutateMarketingAdmin(owner,{...draft,id:c.id,revision:1,endsAt:NOW+10,expectedEndsAt:NOW+10,partnerName:'Expired label'},NOW+20);
    expect(edited.campaign).toMatchObject({endsAt:NOW+10,partnerName:'Expired label'});
  });
  it('stops entries and truncates referral lifetime at campaign end without removing history',async()=>{
    const c=(await mutateMarketingAdmin(owner,{...draft,endsAt:NOW+10_000,expectedEndsAt:null},NOW)).campaign!;
    const entry=await trackMarketingVisit(new Request('https://samra.test/r/partner-a'),c.slug,NOW);
    const ref=entry.headers.getSetCookie().find(value=>value.startsWith('samra_ref='))!;
    expect(ref).toContain('Max-Age=10');
    const req=new Request('https://samra.test/',{headers:{cookie:ref.split(';')[0]}});
    expect(await readMarketingContext(req,null,NOW+1)).toMatchObject({expiresAt:NOW+10_000});
    expect(await readMarketingContext(req,null,NOW+10_000)).toBeNull();
    await expect(trackMarketingVisit(new Request('https://samra.test/r/partner-a'),c.slug,NOW+10_000)).rejects.toMatchObject({status:404});
    expect(Number(await db.prepare('SELECT count(*) AS n FROM marketing_visits').first('n'))).toBe(1);
    expect((await getMarketingCampaign(c.id))?.endsAt).toBe(NOW+10_000);
  });
});
