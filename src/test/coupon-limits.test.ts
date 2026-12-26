// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {activateSubscription,cancelSubscriptionOrder,getSubscriptionAdmin,getSubscriptionCouponUsage,mutateSubscriptionAdmin,quoteSubscription} from '@/lib/subscriptions';
import {GET as adminGet} from '@/server/api/admin-subscriptions';
const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;const db=new Database(),now=Date.now();
const owner={id:'test-owner',name:'المالك'},user={id:'coupon-user',name:'لاعب الكوبون',email:'coupon@example.test'},other={id:'coupon-other',name:'لاعب آخر',email:'other@example.test'};
const input=(overrides:Record<string,unknown>={})=>({action:'upsertCoupon',code:'سمرة',percentOff:50,enabled:true,eligiblePlanIds:['month'],maxRedemptions:1000,maxRedemptionsPerAccount:1,...overrides});
const buy=(member=user,key='coupon-order-1',planId='month',code='سمرة')=>activateSubscription(member,{planId,couponCode:code,idempotencyKey:key},now);
async function couponId(){return await db.prepare('SELECT id FROM subscription_coupons WHERE code=?').bind('سمرة').first<string>('id') as string;}
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);for(const member of [user,other])await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)').bind(member.id,member.name,member.email,new Date(now).toISOString(),new Date(now).toISOString()).run();},60_000);
beforeEach(async()=>{await harness.pg.exec(`TRUNCATE marketing_order_attributions,marketing_account_attributions,marketing_visits,marketing_campaigns,payment_webhook_events,payment_refund_requests,payment_transactions,payment_attempts,payment_gateway_settings,subscription_game_trial_uses,subscription_account_trials,subscription_account_grants,subscription_trial_claims,subscription_grants,subscription_entitlements,subscription_orders,subscription_audit,subscription_coupons CASCADE;
 UPDATE subscription_plans SET enabled=1,price_minor=CASE id WHEN 'month' THEN 3000 WHEN 'day' THEN 2400 ELSE 0 END;`);});
afterAll(async()=>{await harness?.close();});

describe('server-owned coupon scope and redemption limits',()=>{
  it('validates existing paid plans, integer limits and server authority',async()=>{
    await expect(mutateSubscriptionAdmin(user,input(),now)).rejects.toMatchObject({status:403});
    for(const scope of [[],['month','month'],['trial12h'],['missing'],['month',null],'month'])await expect(mutateSubscriptionAdmin(owner,input({eligiblePlanIds:scope}),now)).rejects.toMatchObject({status:400});
    for(const max of [0,-1,1.5,'1',Infinity])await expect(mutateSubscriptionAdmin(owner,input({maxRedemptionsPerAccount:max}),now)).rejects.toMatchObject({status:400});
    await mutateSubscriptionAdmin(owner,input(),now);
    await expect(quoteSubscription(user,{planId:'day',couponCode:'سمرة'},now)).rejects.toThrow('لا يشمل');
    await expect(quoteSubscription(user,{planId:'trial12h',couponCode:'سمرة'},now)).rejects.toThrow('مجانية');
    expect(await quoteSubscription(user,{planId:'month',couponCode:'سمرة',percentOff:100,totalMinor:0},now)).toMatchObject({couponCode:'سمرة',priceMinor:3000,discountMinor:1500,totalMinor:1500,donationMinor:450});
  });
  it('keeps legacy NULL scope and per-account behavior and supports a tracking-only code',async()=>{
    await mutateSubscriptionAdmin(owner,input({percentOff:0,eligiblePlanIds:null,maxRedemptionsPerAccount:null}),now);
    const id=await couponId();expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({eligiblePlanIds:null,maxRedemptionsPerAccount:null,redemptions:0,reservedRedemptions:0,completedRedemptions:0});
    const result=await buy(user,'tracking-only-code','day');expect(result.order).toMatchObject({totalMinor:2400,couponCode:'سمرة'});
    const usages=await getSubscriptionCouponUsage(id);expect(usages.usages[0]).toMatchObject({paymentState:'reserved',capturedMinor:0,accountId:user.id});
  });
  it('reuses its own full-cap pending reservation for retries before checking the limit',async()=>{
    await mutateSubscriptionAdmin(owner,input({maxRedemptions:1}),now);
    const first=await buy();expect((await buy()).order.id).toBe(first.order.id);
    expect((await buy(user,'new-key-same-pending')).order.id).toBe(first.order.id);
    // Omitted auto-coupon preference preserves the original order on retries;
    // explicitly clearing it changes checkout intent and must not reuse a discount.
    for(const idempotencyKey of ['coupon-order-1','new-key-same-pending']){
      expect((await activateSubscription(user,{planId:'month',idempotencyKey},now)).order.id).toBe(first.order.id);
      await expect(activateSubscription(user,{planId:'month',couponCode:'',useReferralCoupon:false,idempotencyKey},now)).rejects.toMatchObject({status:409});
    }
    await expect(buy(other,'another-person-key')).rejects.toThrow('محجوزة');
    await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:first.order.id,reason:'تحصيل يدوي موثق'},now+1);
    await expect(buy(user,'account-limit-repeat')).rejects.toMatchObject({status:400});
    const saved=(await getSubscriptionAdmin()).coupons[0];expect(saved).toMatchObject({redemptions:1,reservedRedemptions:0,completedRedemptions:1});
  });
  it('applies the per-account cap across different included plans under one account lock',async()=>{
    await mutateSubscriptionAdmin(owner,input({eligiblePlanIds:['day','month']}),now);
    const results=await Promise.allSettled([buy(user,'concurrent-day-key','day'),buy(user,'concurrent-month-key','month')]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_orders WHERE coupon_id=? AND status!='cancelled'").bind(await couponId()).first('n')).toBe(1);
  });
  it('releases a safely cancelled reservation, but retains ambiguous or captured attempts',async()=>{
    await mutateSubscriptionAdmin(owner,input({maxRedemptions:1}),now);
    const first=await buy();await cancelSubscriptionOrder(user,{orderId:first.order.id},now+1);
    const next=await buy(other,'replacement-reservation');
    const gateway=crypto.randomUUID(),attempt=crypto.randomUUID();
    await db.prepare('INSERT INTO payment_gateway_settings(id,environment,updated_at) VALUES(?,?,?)').bind(gateway,'live',now).run();
    await db.prepare("INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'unknown',?,?)").bind(attempt,gateway,next.order.id,'ambiguous-attempt','a'.repeat(64),1500,now,now).run();
    await expect(cancelSubscriptionOrder(other,{orderId:next.order.id},now+2)).rejects.toMatchObject({status:409});
    expect((await getSubscriptionAdmin()).coupons[0].redemptions).toBe(1);
  });
  it('rejects lowering a global or account cap below saved reservations and preserves prior data',async()=>{
    await mutateSubscriptionAdmin(owner,input({eligiblePlanIds:null,maxRedemptionsPerAccount:2}),now);const id=await couponId();
    const first=await buy();await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:first.order.id,reason:'تحصيل محلي'},now);
    await buy(user,'second-plan-order','day');
    await expect(mutateSubscriptionAdmin(owner,input({id,maxRedemptions:1,eligiblePlanIds:null,maxRedemptionsPerAccount:2}),now+1)).rejects.toMatchObject({status:409});
    await expect(mutateSubscriptionAdmin(owner,input({id,eligiblePlanIds:null,maxRedemptionsPerAccount:1}),now+2)).rejects.toMatchObject({status:409});
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({maxRedemptions:1000,maxRedemptionsPerAccount:2,redemptions:2});
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='upsertCoupon'").first('n')).toBe(1);
  });
  it('rejects an admin cap decrease if another reservation wins before the locked write',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const id=await couponId();await buy();let inserted=false;
    bridge.rpc.mockImplementation(async(name,args)=>{
      if(!inserted&&args.stmts.some((s:{sql:string})=>s.sql.includes('INSERT INTO subscription_coupons'))){inserted=true;await buy(other,'admin-race-other');}
      return harness.rpc(name,args);
    });
    try{await expect(mutateSubscriptionAdmin(owner,input({id,maxRedemptions:1}),now+1)).rejects.toMatchObject({status:409});}finally{bridge.rpc.mockImplementation(harness.rpc);}
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({maxRedemptions:1000,redemptions:2});
  });
  it('guards shared campaign expiry in both directions without audits for stale coupon editors',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const id=await couponId(),endsAt=now+86_400_000;
    await mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt:null,expiresAt:endsAt}),now);
    await expect(mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt:null,expiresAt:null,percentOff:25}),now)).rejects.toMatchObject({status:409});
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({expiresAt:endsAt,percentOff:50});
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='upsertCoupon'").first('n')).toBe(2);
    await mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt:endsAt,expiresAt:null}),now);
    await expect(mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt:endsAt,expiresAt:endsAt,enabled:false}),now)).rejects.toMatchObject({status:409});
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({expiresAt:null,enabled:true});
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='upsertCoupon'").first('n')).toBe(3);
    // Older clients omit the CAS field and retain their previous update behavior.
    await mutateSubscriptionAdmin(owner,input({id,expiresAt:endsAt,percentOff:20}),now);
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({expiresAt:endsAt,percentOff:20});
    for(const expectedExpiresAt of [0,-1,1.5,'1',Infinity])await expect(mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt}),now)).rejects.toMatchObject({status:400});
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='upsertCoupon'").first('n')).toBe(4);
  });
  it('checks expiry after acquiring the coupon lock even if another editor wins after the initial read',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const id=await couponId(),endsAt=now+86_400_000;let edited=false;
    bridge.rpc.mockImplementation(async(name,args)=>{
      if(!edited&&args.stmts.some((s:{sql:string})=>s.sql.includes('INSERT INTO subscription_coupons'))){
        edited=true;await harness.pg.query('UPDATE subscription_coupons SET expires_at=$1,updated_at=$2 WHERE id=$3',[endsAt,now,id]);
      }
      return harness.rpc(name,args);
    });
    try{await expect(mutateSubscriptionAdmin(owner,input({id,expectedExpiresAt:null,expiresAt:null,percentOff:25}),now)).rejects.toMatchObject({status:409});}finally{bridge.rpc.mockImplementation(harness.rpc);}
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({expiresAt:endsAt,percentOff:50});
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_audit WHERE action='upsertCoupon'").first('n')).toBe(1);
  });
  it('rejects expired and disabled coupons and rejects duplicate codes without modifying them',async()=>{
    await mutateSubscriptionAdmin(owner,input({expiresAt:now-1}),now);const id=await couponId();
    await expect(buy()).rejects.toThrow('انتهت');
    await mutateSubscriptionAdmin(owner,input({id,enabled:false}),now+1);await expect(buy()).rejects.toThrow('متاح');
    const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
    try{await expect(mutateSubscriptionAdmin(owner,input(),now+2)).rejects.toMatchObject({status:409});}finally{quiet.mockRestore();}
    expect((await getSubscriptionAdmin()).coupons[0]).toMatchObject({id,enabled:false});
  });
  it('rechecks coupon edits inside the same transaction that reserves the order',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const id=await couponId();let edited=false;
    bridge.rpc.mockImplementation(async(name,args)=>{
      if(!edited&&args.stmts.some((s:{sql:string})=>s.sql.includes('INSERT INTO subscription_orders'))){edited=true;await harness.pg.query('UPDATE subscription_coupons SET eligible_plan_ids=ARRAY[$1] WHERE id=$2',['day',id]);}
      return harness.rpc(name,args);
    });
    try{await expect(buy()).rejects.toMatchObject({status:409});}finally{bridge.rpc.mockImplementation(harness.rpc);}
    expect(await db.prepare('SELECT count(*) AS n FROM subscription_orders').first('n')).toBe(0);
  });
  it('does not expose usage identities to guests and pages/searches the admin log safely',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const id=await couponId();await buy();await buy(other,'other-usage-key');
    expect((await adminGet(new Request('https://samra.test/api/admin-subscriptions?couponId='+id))).status).toBe(403);
    const first=await getSubscriptionCouponUsage(id,'',0,1),second=await getSubscriptionCouponUsage(id,'',1,1);
    expect(first.total).toBe(2);expect(first.usages).toHaveLength(1);expect(second.usages[0].id).not.toBe(first.usages[0].id);
    expect((await getSubscriptionCouponUsage(id,user.email)).usages.map(o=>o.accountId)).toEqual([user.id]);
    expect((await getSubscriptionCouponUsage(id,'%')).total).toBe(0);
  });
  it('counts only live verified capture and labels partial/unconfirmed money for review',async()=>{
    await mutateSubscriptionAdmin(owner,input(),now);const order=await buy(),id=await couponId();
    const live=crypto.randomUUID(),test=crypto.randomUUID(),attempt=crypto.randomUUID(),sandbox=crypto.randomUUID();
    for(const [gateway,environment] of [[live,'live'],[test,'test']])await db.prepare('INSERT INTO payment_gateway_settings(id,environment,updated_at) VALUES(?,?,?)').bind(gateway,environment,now).run();
    for(const [a,g,status] of [[attempt,live,'review'],[sandbox,test,'paid']])await db.prepare('INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,status,provider_link_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(a,g,order.order.id,'pay-'+a,'a'.repeat(64),1500,status,crypto.randomUUID(),now,now).run();
    for(const [a,g,capture] of [[attempt,live,1000],[sandbox,test,1500]] as const)await db.prepare("INSERT INTO payment_transactions(id,gateway_id,attempt_id,provider_payment_id,provider_invoice_id,provider_status,amount_minor,captured_minor,refunded_minor,verified_at,created_at,updated_at) VALUES(?,?,?,?,?,'PAID',1500,?,0,?,?,?)").bind(crypto.randomUUID(),g,a,crypto.randomUUID(),crypto.randomUUID(),capture,now,now,now).run();
    expect((await getSubscriptionCouponUsage(id)).usages[0]).toMatchObject({capturedMinor:1000,refundedMinor:0,paymentState:'review'});
    await db.prepare("UPDATE payment_attempts SET status='paid' WHERE id=?").bind(attempt).run();
    await db.prepare('UPDATE payment_transactions SET captured_minor=1500,refunded_minor=500 WHERE attempt_id=?').bind(attempt).run();
    await db.prepare("INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) VALUES(?,?,'paymentVerified',?,'{}',?)").bind(crypto.randomUUID(),user.id,order.order.id,now).run();
    expect((await getSubscriptionCouponUsage(id)).usages[0]).toMatchObject({capturedMinor:1500,refundedMinor:500,paymentState:'partial_refund'});
    await db.prepare('UPDATE payment_transactions SET refunded_minor=1500 WHERE attempt_id=?').bind(attempt).run();
    expect((await getSubscriptionCouponUsage(id)).usages[0]).toMatchObject({paymentState:'refunded'});
    // A historical verification audit must not turn duplicate or excess capture
    // into a successful payment in the usage log.
    const extra=crypto.randomUUID();
    await db.prepare("INSERT INTO payment_transactions(id,gateway_id,attempt_id,provider_payment_id,provider_invoice_id,provider_status,amount_minor,captured_minor,refunded_minor,verified_at,created_at,updated_at) VALUES(?,?,?,?,?,'PAID',1500,500,0,?,?,?)").bind(extra,live,attempt,crypto.randomUUID(),crypto.randomUUID(),now,now,now).run();
    expect((await getSubscriptionCouponUsage(id)).usages[0]).toMatchObject({capturedMinor:2000,paymentState:'review'});
    await db.prepare('UPDATE payment_transactions SET captured_minor=1000,refunded_minor=0 WHERE attempt_id=? AND id!=?').bind(attempt,extra).run();
    expect((await getSubscriptionCouponUsage(id)).usages[0]).toMatchObject({capturedMinor:1500,paymentState:'review'});
    expect((await getSubscriptionAdmin()).coupons[0].redemptions).toBe(1);
  });
  it('never exceeds 1000 reservations across 1001 overlapping application requests',async()=>{
    // PGlite executes real Postgres transactions in one engine. This validates the
    // application interleavings and SQL guard; it is not a multi-connection load test.
    await harness.pg.query(`INSERT INTO player_accounts(id,name,created_at,last_login_at) SELECT 'cap-'||g,'Cap fixture', $1,$1 FROM generate_series(1,1001) g ON CONFLICT(id) DO NOTHING`,[new Date(now).toISOString()]);
    await mutateSubscriptionAdmin(owner,input(),now);
    const results=await Promise.allSettled(Array.from({length:1001},(_,i)=>buy({id:'cap-'+(i+1),name:'Cap fixture',email:''},'cap-key-'+(i+1))));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1000);
    expect(await db.prepare("SELECT count(*) AS n FROM subscription_orders WHERE coupon_id=? AND status!='cancelled'").bind(await couponId()).first('n')).toBe(1000);
    expect((await getSubscriptionAdmin()).coupons[0].reservedRedemptions).toBe(1000);
  },180_000);
});
