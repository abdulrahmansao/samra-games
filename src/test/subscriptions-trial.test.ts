// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {activateSubscription,getEntitlement,getSubscriptionAdmin,mutateSubscriptionAdmin} from '@/lib/subscriptions';
import {persistGameStart} from '@/lib/trial-access';
import {startsNewTrialMatch,trialMatchLimit} from '@/lib/trial-policy';
import {getGameRoom,moveGameRoom} from '@/lib/rooms';
import {initializeLetters} from '@/lib/letters-room';
import {digest,type Principal} from '@/lib/accounts';
import {GET as localBank} from '@/server/api/local-bank';
import {POST as writeLocalSave} from '@/server/api/saves';
import type {AppData,GameConfig} from '@/lib/types';
import type {RoomKind} from '@/lib/room-types';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const db=new Database(),now=Date.now();
const user:Principal={id:'quota-member',name:'لاعب التجربة',email:'quota@example.test',emailVerified:true};
const other:Principal={id:'other-member',name:'لاعب آخر',email:'other@example.test',emailVerified:true};
const owner:Principal={id:'test-owner',name:'المالك'};
const token='a'.repeat(64);

beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  for(const member of [user,other])await db.prepare('INSERT INTO player_accounts(id,name,email,email_verified_at,created_at,last_login_at) VALUES(?,?,?,?,?,?)')
    .bind(member.id,member.name,member.email,new Date(now).toISOString(),new Date(now).toISOString(),new Date(now).toISOString()).run();
  await db.prepare('INSERT INTO player_logins(token_hash,account_id,expires_at) VALUES(?,?,?)').bind(await digest(token),user.id,now+86400000).run();
},60_000);
beforeEach(async()=>{
  await harness.pg.exec(`TRUNCATE subscription_game_trial_uses,subscription_account_trials,subscription_account_grants,
    subscription_trial_claims,subscription_grants,subscription_entitlements,subscription_orders,subscription_audit,subscription_coupons,game_rooms,player_saves CASCADE;
    UPDATE subscription_plans SET price_minor=CASE id WHEN 'day' THEN 1000 WHEN 'month' THEN 3000 ELSE 0 END,enabled=1;`);
});
afterAll(async()=>{await harness?.close();});

async function trial(member=user){return activateSubscription(member,{planId:'trial12h',idempotencyKey:'claim_'+member.id},now);}
async function room(code:string,kind:RoomKind='guess',host=user.id,state:unknown={phase:'lobby'},created=now){
  const row={code,kind,host_id:host,revision:1,created_at:new Date(created).toISOString()};
  await db.prepare('INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,?)')
    .bind(code,kind,host,'اختبار',JSON.stringify(state),JSON.stringify({_host:{accountId:host,hash:'fixture',seen:[]}}),row.created_at,row.created_at).run();
  return row;
}
const write=(row:Awaited<ReturnType<typeof room>>,extra:Partial<Parameters<typeof persistGameStart>[0]>={})=>persistGameStart({row,state:{phase:'reveal'},seats:{},mutationId:'start-mutation-123',now,...extra});
const used=async(accountId=user.id,kind='guess')=>Number(await db.prepare('SELECT count(*) AS count FROM subscription_game_trial_uses WHERE account_id=? AND game_kind=?').bind(accountId,kind).first('count'));

describe('email account subscriptions on actual Postgres',()=>{
  it('activates a 12-hour trial once, preserving the account across retries',async()=>{
    const first=await trial();const retry=await trial();
    expect(first.order.id).toBe(retry.order.id);
    expect(first.entitlement.access).toBe('trial');
    expect(first.entitlement.expiresAt).toBe(now+12*60*60*1000);
    expect(first.entitlement.phoneRequired).toBe(false);
    expect(first.entitlement.email).toBe(user.email);
    expect(first.entitlement.trialGames.crime.remaining).toBe(3);
    await expect(activateSubscription(user,{planId:'trial12h',idempotencyKey:'another-trial-claim'},now)).rejects.toMatchObject({status:409});
    expect(await db.prepare('SELECT count(*) AS count FROM subscription_account_trials').first('count')).toBe(1);
  });

  it('ignores client prices and keeps a discounted paid order pending until manual approval',async()=>{
    await mutateSubscriptionAdmin(owner,{action:'upsertCoupon',code:'SAMRA25',percentOff:25,enabled:true,maxRedemptions:1},now);
    const result=await activateSubscription(user,{planId:'day',couponCode:'SAMRA25',idempotencyKey:'paid-order-123',totalMinor:0,donationMinor:0},now);
    expect(result.order).toMatchObject({status:'pending',priceMinor:1000,discountMinor:250,totalMinor:750,donationMinor:225,currency:'SAR'});
    expect(result.entitlement.active).toBe(false);
    await expect(activateSubscription(other,{planId:'day',couponCode:'SAMRA25',idempotencyKey:'paid-order-456'},now)).rejects.toMatchObject({status:400});
    await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:result.order.id,reason:'تم التحصيل'},now);
    const access=await getEntitlement(user,now);
    expect(access.access).toBe('subscription');expect(access.expiresAt).toBe(now+24*60*60*1000);
  });

  it('keeps zero-price and fully discounted nontrial plans pending for manual activation',async()=>{
    await db.prepare("UPDATE subscription_plans SET price_minor=0 WHERE id='day'").run();
    const zero=await activateSubscription(user,{planId:'day',idempotencyKey:'zero-price-order'},now);
    expect(zero.order).toMatchObject({status:'pending',totalMinor:0,donationMinor:0});
    expect(zero.entitlement.active).toBe(false);
    await mutateSubscriptionAdmin(owner,{action:'upsertCoupon',code:'FREE100',percentOff:100,enabled:true},now);
    const discounted=await activateSubscription(other,{planId:'month',couponCode:'FREE100',idempotencyKey:'full-discount-order'},now);
    expect(discounted.order).toMatchObject({status:'pending',totalMinor:0,donationMinor:0});
    expect(discounted.entitlement.active).toBe(false);
    await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:discounted.order.id,reason:'هدية شهر'},now);
    expect(await getEntitlement(other,now)).toMatchObject({active:true,expiresAt:now+30*86400000});
  });

  it('grants true unlimited/date access by account, keeps retries idempotent, and rejects non-admins',async()=>{
    await expect(mutateSubscriptionAdmin(user,{action:'grant',accountId:other.id,grantType:'unlimited',reason:'محاولة غير مصرح بها',idempotencyKey:'unauthorized-grant'},now)).rejects.toMatchObject({status:403});
    const grant={action:'grant',accountId:user.id,grantType:'unlimited',reason:'هدية',idempotencyKey:'open-grant-123'};
    await mutateSubscriptionAdmin(owner,grant,now);await mutateSubscriptionAdmin(owner,grant,now);
    expect(await getEntitlement(user,now)).toMatchObject({active:true,unlimited:true,expiresAt:null,access:'subscription'});
    expect(await db.prepare('SELECT count(*) AS count FROM subscription_account_grants WHERE account_id=?').bind(user.id).first('count')).toBe(1);
    const expiry=now+7*86400000;
    await mutateSubscriptionAdmin(owner,{action:'grant',email:other.email,grantType:'until',expiresAt:expiry,reason:'تعويض',idempotencyKey:'dated-grant-123'},now);
    expect(await getEntitlement(other,now)).toMatchObject({active:true,unlimited:false,expiresAt:expiry});
    await expect(mutateSubscriptionAdmin(owner,{...grant,grantType:'until',expiresAt:expiry},now)).rejects.toMatchObject({status:409});
    const admin=await getSubscriptionAdmin('quota@example.test');
    expect(admin.members).toHaveLength(1);expect(admin.members[0].unlimited).toBe(true);
    await mutateSubscriptionAdmin(owner,{action:'revoke',accountId:user.id,reason:'انتهت الهدية'},now+1);
    expect((await getEntitlement(user,now+2)).active).toBe(false);
  });
});

describe('durable match quota and room commit',()=>{
  it('accepts only one of two rooms racing for the last free image match',async()=>{
    await trial();const a=await room('111111'),b=await room('222222');
    const outcomes=await Promise.allSettled([write(a),write(b)]);
    expect(outcomes.filter(x=>x.status==='fulfilled'&&x.value)).toHaveLength(1);
    expect(outcomes.filter(x=>x.status==='rejected')).toHaveLength(1);
    expect(await used()).toBe(1);
    expect(await db.prepare('SELECT count(*) AS count FROM game_rooms WHERE revision=2').first('count')).toBe(1);
  });

  it('does not consume on stale CAS and cannot recycle client mutations after deleting a room',async()=>{
    await trial();const row=await room('333333');
    await db.prepare('UPDATE game_rooms SET revision=2 WHERE code=?').bind(row.code).run();
    expect(await write(row)).toBe(false);expect(await used()).toBe(0);
    expect(await write({...row,revision:2})).toBe(true);expect(await used()).toBe(1);
    expect(await write({...row,revision:2})).toBe(false);expect(await used()).toBe(1);
    await db.prepare('DELETE FROM game_rooms WHERE code=?').bind(row.code).run();
    const replacement=await room('333333','guess',user.id,{phase:'lobby'},now+1000);
    await expect(write(replacement)).rejects.toMatchObject({status:402});expect(await used()).toBe(1);
  });

  it('rolls the ledger back when the accepted room write fails inside the transaction',async()=>{
    await trial();const row=await room('444444');
    const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
    try{await expect(write(row,{state:undefined})).rejects.toThrow('23502');}finally{quiet.mockRestore();}
    expect(await used()).toBe(0);
    expect(await db.prepare('SELECT revision FROM game_rooms WHERE code=?').bind(row.code).first('revision')).toBe(1);
  });

  it('permits three complete matches each for Mafia and One Night Crime, then requires upgrade',async()=>{
    await trial();
    for(const [gameIndex,kind] of (['crime','jarimah'] as const).entries()){
      for(let i=0;i<3;i++)expect(await write(await room(String(500000+gameIndex*100+i),kind))).toBe(true);
      await expect(write(await room(String(500010+gameIndex*100),kind))).rejects.toMatchObject({status:402});
      expect(await used(user.id,kind)).toBe(3);
    }
  });

  it('rejects expired or revoked trials while paid and owner starts spend no trial quota',async()=>{
    await trial();
    await expect(write(await room('611111'),{now:now+12*3600000+1})).rejects.toMatchObject({status:402});
    await mutateSubscriptionAdmin(owner,{action:'revoke',accountId:user.id,reason:'إيقاف التجربة'},now);
    await expect(write(await room('611112'))).rejects.toMatchObject({status:402});
    await expect(activateSubscription(user,{planId:'trial12h',idempotencyKey:'retry-revoked-trial'},now)).rejects.toMatchObject({status:409});
    await mutateSubscriptionAdmin(owner,{action:'grant',accountId:user.id,grantType:'unlimited',reason:'ترقية',idempotencyKey:'upgrade-after-trial'},now);
    expect(await write(await room('611113'))).toBe(true);expect(await used()).toBe(0);
    expect(await write(await room('611114','guess',owner.id))).toBe(true);expect(await used(owner.id)).toBe(0);
  });

  it('charges a real mutating letters start only after game validation, and deduplicates retries',async()=>{
    await trial();
    const config={id:'letters-fixture',engine:'letters',title:'حروف اختبار',enabled:true,settings:{}} as GameConfig;
    const data={categories:[{id:'fixture',enabled:true}],questions:Array.from({length:30},(_,i)=>({id:'letter-'+i,game:'letters',categoryId:'fixture',enabled:true,difficulty:'easy',letter:'ا',question:'ما الاسم رقم '+i+'؟',answer:'اسم'}))} as unknown as AppData;
    const invalid=initializeLetters(config,{mode:'bell',levels:['easy']},data);
    await room('711111','letters',user.id,invalid);
    const before=await getGameRoom(user,'711111',null);
    await expect(moveGameRoom(user,null,{code:'711111',action:'start',mutationId:'invalid-start-123',turnKey:before.turnKey})).rejects.toMatchObject({status:400});
    expect(await used(user.id,'letters')).toBe(0);
    const valid=initializeLetters(config,{mode:'host',levels:['easy']},data);
    await room('711112','letters',user.id,valid);
    const lobby=await getGameRoom(user,'711112',null);
    const body={code:'711112',action:'start',mutationId:'valid-start-123',turnKey:lobby.turnKey};
    const started=await moveGameRoom(user,null,body);expect(started.view.phase).toBe('board');
    await moveGameRoom(user,null,body);expect(await used(user.id,'letters')).toBe(1);
  });

  it('rejects downloading a free local bank and writing local saves outside the controlled room flow',async()=>{
    await trial();
    const bank=await localBank(new Request('https://samra.test/api/local-bank?game=letters',{headers:{cookie:'samar_player='+token}}));
    expect(bank.status).toBe(402);
    const saved=await writeLocalSave(new Request('https://samra.test/api/saves',{method:'POST',headers:{cookie:'samar_player='+token,origin:'https://samra.test','content-type':'application/json'},body:JSON.stringify({action:'set',key:'samar-letters-local',revision:0,mutationId:'save-local-123',value:{phase:'board'}})}));
    expect(saved.status).toBe(402);
    expect(await db.prepare('SELECT count(*) AS count FROM player_saves').first('count')).toBe(0);
  });
});

describe('trial match boundaries',()=>{
  it('keeps internal questions, Mafia nights and image series rounds inside one match',()=>{
    expect(startsNewTrialMatch('crime',{phase:'verdict'},{phase:'night'},'advance')).toBe(false);
    expect(startsNewTrialMatch('quiz',{phase:'roundEnd'},{phase:'board'},'nextRound')).toBe(false);
    expect(startsNewTrialMatch('guess',{phase:'finished',seriesId:'series-a'},{phase:'reveal',seriesId:'series-a'},'playAgain')).toBe(false);
    expect(startsNewTrialMatch('guess',{phase:'finished'},{phase:'lobby'},'restart')).toBe(false);
    expect(startsNewTrialMatch('guess',{phase:'lobby',seriesId:'series-b'},{phase:'reveal',seriesId:'series-b'},'start')).toBe(true);
    expect(startsNewTrialMatch('jarimah',{phase:'finished'},{phase:'reveal'},'playAgain')).toBe(true);
    expect(startsNewTrialMatch('letters',{phase:'finished'},{phase:'board'},'adjustCell')).toBe(true);
    expect(trialMatchLimit('crime')).toBe(3);expect(trialMatchLimit('guess')).toBe(1);
  });
});
