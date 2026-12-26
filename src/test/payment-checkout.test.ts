// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {type Principal} from '@/lib/accounts';
import {activateSubscription,cancelSubscriptionOrder,getSubscriptionAdmin,mutateSubscriptionAdmin} from '@/lib/subscriptions';
import {getPlayerPayment,startPayment} from '@/server/payment-checkout';
import {getPaymentAdmin,savePaymentSettings,verifyPaymentConnection} from '@/server/payment-admin';
import {getGatewayByEnvironment,paymentAvailable} from '@/server/payment-store';
import {ProviderError,StreamPayClient} from '@/server/streampay-client';
import {processWebhook} from '@/server/payment-webhook';
import {refundPayment} from '@/server/payment-refunds';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const db=new Database(),now=Date.now(),org=crypto.randomUUID(),consumer=crypto.randomUUID(),product=crypto.randomUUID(),link=crypto.randomUUID();
const owner:Principal={id:'test-owner',name:'المالك',email:'owner@example.test'};
const player:Principal={id:'checkout-player',name:'لاعب الدفع',email:'checkout@example.test'};
const other:Principal={id:'checkout-other',name:'لاعب آخر',email:'other@example.test'};
const delegated:Principal={id:'checkout-admin',name:'أدمن مفوض',email:'admin@example.test'};
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  for(const actor of [player,other,delegated])await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)')
    .bind(actor.id,actor.name,actor.email,new Date(now).toISOString(),new Date(now).toISOString()).run();
  await db.prepare("INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at) VALUES(?,'admin',?,?)").bind(delegated.id,owner.id,now).run();
},60_000);
beforeEach(async()=>{
  vi.restoreAllMocks();vi.unstubAllEnvs();
  for(const environment of ['LIVE','TEST'])for(const field of ['API_KEY','API_SECRET','WEBHOOK_SECRET'])vi.stubEnv(`STREAMPAY_${environment}_${field}`,'fixture-'+field);
  await harness.pg.exec(`TRUNCATE payment_gateway_settings,subscription_orders,subscription_audit,subscription_coupons CASCADE;
    UPDATE subscription_plans SET price_minor=CASE id WHEN 'day' THEN 1000 WHEN 'month' THEN 3000 ELSE 0 END,enabled=1;`);
  await db.prepare(`INSERT INTO payment_gateway_settings(environment,enabled,organization_id,connection_verified_at,method_preferences,updated_at)
    VALUES('live',1,?,?,'{"vatExempt":true}'::jsonb,?)`).bind(org,now,now).run();
  vi.spyOn(StreamPayClient.prototype,'getMe').mockResolvedValue({organizationId:org,name:'Fixture',sandbox:false});
  vi.spyOn(StreamPayClient.prototype,'findConsumer').mockImplementation(async input=>({id:consumer,name:player.name,email:input.email,externalId:input.externalId,branchId:null}));
  vi.spyOn(StreamPayClient.prototype,'createConsumer').mockRejectedValue(new Error('Unexpected consumer creation'));
  vi.spyOn(StreamPayClient.prototype,'createProduct').mockImplementation(async input=>({id:product,amountMinor:input.amountMinor,currency:'SAR',vatExempt:input.vatExempt}));
  vi.spyOn(StreamPayClient.prototype,'createPaymentLink').mockImplementation(async input=>({id:link,url:'https://streampay.sa/s/fixture',amountMinor:input.amountMinor,currency:'SAR',status:'ACTIVE',organizationId:org,
    consumerId:input.consumerId,branchId:null,expiresAt:input.expiresAt,amountCollectedMinor:0,maxNumberOfPayments:1,metadata:{order_id:input.orderId,attempt_id:input.attemptId}}));
});
afterAll(async()=>{vi.restoreAllMocks();vi.unstubAllEnvs();await harness?.close();});
async function order(actor=player,planId='day') {return (await activateSubscription(actor,{planId,idempotencyKey:'fixture_order_'+crypto.randomUUID()})).order;}
async function checkout(actor=player) {const selected=await order(actor);return {selected,result:await startPayment(actor,{orderId:selected.id,idempotencyKey:'checkout_fixture_1'})};}
async function settings(enabled=false) {
  const row=(await getGatewayByEnvironment('live'))!;
  return {environment:'live',revision:Number(row.revision),enabled,branchId:row.branch_id,publicOrigin:row.public_origin,checkoutTitle:row.checkout_title,checkoutDescription:row.checkout_description,vatExempt:true};
}

describe('payment creation against real Postgres',()=>{
  it('uses the immutable server quote and leaves access pending until verified capture',async()=>{
    await mutateSubscriptionAdmin(owner,{action:'upsertCoupon',code:'SAVE25',percentOff:25,enabled:true});
    const selected=(await activateSubscription(player,{planId:'day',couponCode:'SAVE25',idempotencyKey:'discount_order'})).order;
    const result=await startPayment(player,{orderId:selected.id,idempotencyKey:'checkout_discount',amountMinor:1,currency:'USD',subscriptionActive:true});
    expect(result.payment).toMatchObject({status:'ready',amountMinor:750,currency:'SAR',subscriptionActive:false,checkoutUrl:'https://streampay.sa/s/fixture?language=ar'});
    expect(StreamPayClient.prototype.createProduct).toHaveBeenCalledWith(expect.objectContaining({amountMinor:750}));
    expect(await db.prepare('SELECT total_minor,donation_minor,status FROM subscription_orders WHERE id=?').bind(selected.id).first()).toEqual({total_minor:750,donation_minor:225,status:'pending'});
    expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants').first('n')).toBe(0);
  });
  it('deduplicates retries and simultaneous keys into a single provider checkout',async()=>{
    const selected=await order();
    const results=await Promise.all(['checkout_same_1','checkout_other_2'].map(idempotencyKey=>startPayment(player,{orderId:selected.id,idempotencyKey})));
    expect(new Set(results.map(result=>result.payment?.id)).size).toBe(1);
    const retry=await startPayment(player,{orderId:selected.id,idempotencyKey:'checkout_same_1'});
    expect(retry.payment?.id).toBe(results[0].payment?.id);
    expect(StreamPayClient.prototype.createPaymentLink).toHaveBeenCalledTimes(1);
    expect(await db.prepare('SELECT count(*) AS n FROM payment_attempts').first('n')).toBe(1);
  });
  it('blocks creation with disabled settings or missing webhook credentials',async()=>{
    const selected=await order();await db.prepare("UPDATE payment_gateway_settings SET enabled=0 WHERE environment='live'").run();
    expect(await paymentAvailable()).toBe(false);
    await expect(startPayment(player,{orderId:selected.id,idempotencyKey:'disabled_gateway'})).rejects.toMatchObject({status:503});
    await db.prepare("UPDATE payment_gateway_settings SET enabled=1 WHERE environment='live'").run();vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET','');
    await expect(startPayment(player,{orderId:selected.id,idempotencyKey:'missing_webhook'})).rejects.toMatchObject({status:503});
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    expect(StreamPayClient.prototype.createPaymentLink).not.toHaveBeenCalled();
  });
  it('rechecks an administrative disable between provider verification and the creation claim',async()=>{
    const selected=await order();
    vi.mocked(StreamPayClient.prototype.getMe).mockImplementationOnce(async()=>{
      await db.prepare("UPDATE payment_gateway_settings SET enabled=0,revision=revision+1 WHERE environment='live'").run();
      return {organizationId:org,name:'Fixture',sandbox:false};
    });
    await expect(startPayment(player,{orderId:selected.id,idempotencyKey:'disable_race'})).rejects.toMatchObject({status:409});
    expect(StreamPayClient.prototype.createProduct).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT count(*) AS n FROM payment_attempts').first('n')).toBe(0);
  });
  it('never retries an ambiguous provider POST, including when a different key is supplied',async()=>{
    const selected=await order();
    vi.mocked(StreamPayClient.prototype.createPaymentLink).mockRejectedValueOnce(new ProviderError('PROVIDER_TIMEOUT',502,true));
    const first=await startPayment(player,{orderId:selected.id,idempotencyKey:'uncertain_checkout'});
    expect(first.payment).toMatchObject({status:'unknown',checkoutUrl:null});
    const retry=await startPayment(player,{orderId:selected.id,idempotencyKey:'different_checkout'});
    expect(retry.payment?.id).toBe(first.payment?.id);
    expect(StreamPayClient.prototype.createPaymentLink).toHaveBeenCalledTimes(1);
    await expect(cancelSubscriptionOrder(player,{orderId:selected.id})).rejects.toMatchObject({status:409});
  });
  it('never returns a closed, expired or already activated checkout URL',async()=>{
    const {selected,result}=await checkout(),id=result.payment!.id;
    await db.prepare("UPDATE payment_attempts SET provider_link_status='INACTIVE' WHERE id=?").bind(id).run();
    expect((await getPlayerPayment(player,{attemptId:id})).payment?.checkoutUrl).toBeNull();
    await db.prepare("UPDATE payment_attempts SET provider_link_status='ACTIVE',expires_at=? WHERE id=?").bind(Date.now()-1,id).run();
    expect((await getPlayerPayment(player,{attemptId:id})).payment?.checkoutUrl).toBeNull();
    await db.prepare('UPDATE payment_attempts SET expires_at=? WHERE id=?').bind(Date.now()+60000,id).run();
    await db.prepare("UPDATE subscription_orders SET status='active',decision_id=? WHERE id=?").bind('streampay:'+id,selected.id).run();
    expect((await getPlayerPayment(player,{attemptId:id})).payment?.checkoutUrl).toBeNull();
  });
  it('does not reveal or charge another account order',async()=>{
    const {selected,result}=await checkout();
    await expect(startPayment(other,{orderId:selected.id,idempotencyKey:'foreign_checkout'})).rejects.toMatchObject({status:404});
    await expect(getPlayerPayment(other,{attemptId:result.payment!.id})).rejects.toMatchObject({status:404});
    expect(await getPlayerPayment(other,{orderId:selected.id})).toMatchObject({payment:null});
    expect(StreamPayClient.prototype.createPaymentLink).toHaveBeenCalledTimes(1);
  });
  it('keeps zero-price plans and the free trial out of electronic payment',async()=>{
    await db.prepare("UPDATE subscription_plans SET price_minor=0 WHERE id='day'").run();
    const zero=await order(),trial=await order(other,'trial12h');
    await expect(startPayment(player,{orderId:zero.id,idempotencyKey:'zero_checkout'})).rejects.toMatchObject({status:409});
    await expect(startPayment(other,{orderId:trial.id,idempotencyKey:'trial_checkout'})).rejects.toMatchObject({status:409});
    expect(StreamPayClient.prototype.createPaymentLink).not.toHaveBeenCalled();
    await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:zero.id,reason:'منحة مجانية'});
    expect(await db.prepare('SELECT status FROM subscription_orders WHERE id=?').bind(zero.id).first('status')).toBe('active');
  });
  it('allows test-mode checkout only for the owner and rejects environment confusion on retries',async()=>{
    const selected=await order();
    await expect(startPayment(player,{orderId:selected.id,idempotencyKey:'test_checkout',environment:'test',canManage:true})).rejects.toMatchObject({status:403});
    const own=await order(owner);const live=await startPayment(owner,{orderId:own.id,idempotencyKey:'owner_checkout'});
    expect(live.payment?.environment).toBe('live');
    await expect(startPayment(owner,{orderId:own.id,idempotencyKey:'owner_checkout',environment:'test'})).rejects.toMatchObject({status:409});
  });
});

describe('manual and electronic decisions share the account lock',()=>{
  it('blocks manual approval, rejection and player cancellation after a checkout is attached',async()=>{
    const {selected}=await checkout();
    const admin=await getSubscriptionAdmin();
    expect(admin.orders.find(order=>order.id===selected.id)?.paymentAttached).toBe(true);
    for(const action of ['approveOrder','rejectOrder'])await expect(mutateSubscriptionAdmin(owner,{action,orderId:selected.id,reason:'قرار متزامن'})).rejects.toMatchObject({status:409});
    await expect(cancelSubscriptionOrder(player,{orderId:selected.id})).rejects.toMatchObject({status:409});
    expect(await db.prepare('SELECT status FROM subscription_orders WHERE id=?').bind(selected.id).first('status')).toBe('pending');
    expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants').first('n')).toBe(0);
  });
  it('rejects checkout if manual approval wins before the claim',async()=>{
    const selected=await order();
    vi.mocked(StreamPayClient.prototype.getMe).mockImplementationOnce(async()=>{
      await mutateSubscriptionAdmin(owner,{action:'approveOrder',orderId:selected.id,reason:'تحصيل يدوي سابق'});
      return {organizationId:org,name:'Fixture',sandbox:false};
    });
    await expect(startPayment(player,{orderId:selected.id,idempotencyKey:'manual_won'})).rejects.toMatchObject({status:409});
    expect(StreamPayClient.prototype.createPaymentLink).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants').first('n')).toBe(1);
  });
});

describe('administration security and optimistic settings updates',()=>{
  it('lets delegated admins inspect data while keeping settings writes owner-only',async()=>{
    const {result}=await checkout();
    await expect(getPaymentAdmin(player,new URL('https://samra.example/api/admin-payments'))).rejects.toMatchObject({status:403});
    const listed=await getPaymentAdmin(delegated,new URL('https://samra.example/api/admin-payments'));
    expect(listed).toMatchObject({canManage:false,environment:'live',attempts:[{id:result.payment!.id}]});
    const detail=await getPaymentAdmin(delegated,new URL('https://samra.example/api/admin-payments?attemptId='+result.payment!.id));
    expect(detail).toMatchObject({detail:{attempt:{id:result.payment!.id},audit:[{action:'paymentCheckout'}]}});
    await expect(savePaymentSettings(delegated,{...await settings(),canManage:true})).rejects.toMatchObject({status:403});
    expect(JSON.stringify(listed)).not.toContain('fixture-API_SECRET');
  });
  it('uses revision checks, rejects arbitrary return origins, and locks branch identity after use',async()=>{
    const before=await settings(false);await savePaymentSettings(owner,before);
    await expect(savePaymentSettings(owner,before)).rejects.toMatchObject({status:409});
    await expect(savePaymentSettings(owner,{...await settings(),publicOrigin:'https://attacker.example'})).rejects.toMatchObject({status:400});
    await savePaymentSettings(owner,await settings(true));await checkout();
    await expect(savePaymentSettings(owner,{...await settings(),branchId:crypto.randomUUID()})).rejects.toMatchObject({status:409});
  });
  it('never verifies keys for a different organization or environment',async()=>{
    vi.mocked(StreamPayClient.prototype.getMe).mockResolvedValueOnce({organizationId:crypto.randomUUID(),name:'Other',sandbox:false});
    await expect(verifyPaymentConnection(owner,{environment:'live'})).rejects.toMatchObject({status:409});
    vi.mocked(StreamPayClient.prototype.getMe).mockResolvedValueOnce({organizationId:org,name:'Fixture',sandbox:true});
    await expect(verifyPaymentConnection(owner,{environment:'live'})).rejects.toMatchObject({status:409});
    expect((await getGatewayByEnvironment('live'))?.revision).toBe(1);
  });
});

describe('checkout transport integration',()=>{
  it('creates a complete hosted checkout through the real HTTP adapter and Postgres',async()=>{
    vi.restoreAllMocks();
    const transport=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      // Workers rejects redirect:'error' before any network request is sent.
      // Exercise its documented contract rather than accepting Node-only options.
      if(init?.redirect==='error')throw new TypeError('Unsupported redirect mode: error');
      if(init?.cache!==undefined)throw new TypeError('Unsupported cache mode');
      const url=new URL(String(input)),body=init?.body?JSON.parse(String(init.body)):{};
      if(url.pathname.endsWith('/me'))return Response.json({organization:{id:org,name:'Samra fixture',sandbox:false}});
      if(url.pathname.endsWith('/consumers')&&init?.method==='GET')return Response.json({data:[],pagination:{has_next_page:false}});
      if(url.pathname.endsWith('/consumers'))return Response.json({...body,id:consumer,is_deleted:false,branch:null});
      if(url.pathname.endsWith('/products'))return Response.json({...body,id:product,prices:body.prices.map((price:object)=>({...price,is_active:true}))});
      if(url.pathname.endsWith('/payment_links'))return Response.json({...body,id:link,url:'https://streampay.sa/ds/fixture',amount:'10.00',currency:'SAR',status:'ACTIVE',organization_id:org,branch_id:null,amount_collected:'0.00'});
      throw new Error('Unexpected fixture request');
    });
    vi.stubGlobal('fetch',transport);
    try {
      const selected=await order();
      const result=await startPayment(player,{orderId:selected.id,idempotencyKey:'real_adapter_fixture'});
      expect(result.payment).toMatchObject({status:'ready',checkoutUrl:'https://streampay.sa/ds/fixture?language=ar',subscriptionActive:false});
      expect(transport).toHaveBeenCalledTimes(6);
      expect(transport.mock.calls.every(([,init])=>!Object.hasOwn(init||{},'cache'))).toBe(true);
      expect(transport.mock.calls.every(([,init])=>init?.redirect==='manual')).toBe(true);
      expect(await db.prepare('SELECT status,total_minor FROM subscription_orders WHERE id=?').bind(selected.id).first()).toEqual({status:'pending',total_minor:1000});
      expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants').first('n')).toBe(0);
    } finally {vi.unstubAllGlobals();}
  });
  it('retries a confirmed failure only with a fresh explicit key, while preserving old attempt history',async()=>{
    const selected=await order();
    vi.mocked(StreamPayClient.prototype.createPaymentLink).mockRejectedValueOnce(new ProviderError('HTTP_422',422,false));
    const failed=await startPayment(player,{orderId:selected.id,idempotencyKey:'first_failed_key'});
    expect(failed.payment?.status).toBe('failed');
    expect((await startPayment(player,{orderId:selected.id,idempotencyKey:'first_failed_key'})).payment?.id).toBe(failed.payment?.id);
    const retry=await startPayment(player,{orderId:selected.id,idempotencyKey:'explicit_retry_key'});
    expect(retry.payment?.status).toBe('ready');expect(retry.payment?.id).not.toBe(failed.payment?.id);
    expect(StreamPayClient.prototype.createPaymentLink).toHaveBeenCalledTimes(2);
  });
  it.each([false,true])('verifies signed capture and an idempotent refund when the link omits branch_id (configured %s)',async configured=>{
    vi.restoreAllMocks();
    const branch=crypto.randomUUID(),invoice=crypto.randomUUID(),payment=crypto.randomUUID(),refund=crypto.randomUUID();
    if(configured)await db.prepare('UPDATE payment_gateway_settings SET branch_id=?').bind(branch).run();
    let hosted:Record<string,unknown>={},captured=false,refunds:Record<string,unknown>[]=[];
    const paymentData=()=>({id:payment,current_status:refunds.length?'PARTIALLY_REFUNDED':'SUCCEEDED',amount:'10.00',amount_refunded:refunds.length?'2.50':'0.00',
      currency:'SAR',payment_method:'APPLE_PAY',payed_at:new Date().toISOString(),refunds});
    const transport=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
      if(init?.redirect==='error')throw new TypeError('Unsupported redirect mode: error');
      if(init?.cache!==undefined)throw new TypeError('Unsupported cache mode');
      const path=new URL(String(input)).pathname,body=init?.body?JSON.parse(String(init.body)):{};
      if(path.endsWith('/me'))return Response.json({organization:{id:org,name:'Samra fixture',sandbox:false}});
      if(path.endsWith('/consumers')&&init?.method==='GET')return Response.json({data:[],pagination:{has_next_page:false}});
      if(path.endsWith('/consumers'))return Response.json({...body,id:consumer,is_deleted:false,branch:{id:branch}});
      if(path.endsWith('/products'))return Response.json({...body,id:product,prices:body.prices.map((price:object)=>({...price,is_active:true}))});
      if(path.endsWith('/payment_links')&&init?.method==='POST'){
        hosted={...body,id:link,url:'https://streampay.sa/ds/capture_fixture',amount:'10.00',currency:'SAR',organization_id:org};
        return Response.json({...hosted,status:'ACTIVE',amount_collected:'0.00'});
      }
      if(path.endsWith('/payment_links/'+link))return Response.json({...hosted,status:captured?'COMPLETED':'ACTIVE',amount_collected:captured?'10.00':'0.00'});
      if(path.endsWith('/invoices'))return Response.json({data:[{id:invoice,payment_link_id:link}],pagination:{has_next_page:false}});
      if(path.endsWith('/invoices/'+invoice))return Response.json({id:invoice,payment_link_id:link,organization_id:org,organization_consumer_id:consumer,branch_id:branch,
        status:'COMPLETED',total_amount:'10.00',paid_amount:'10.00',remaining_amount:'0.00',currency:'SAR',payments:[{id:payment}]});
      if(path.endsWith('/payments/'+payment+'/refund')&&init?.method==='POST'){
        expect(body).toMatchObject({amount:'2.50',payment_is_part_of_related_set:false});
        refunds=[{id:refund,amount_refunded:body.amount,refunded_at:new Date().toISOString(),refund_note:body.refund_note,refund_reason:body.refund_reason}];
        return Response.json(paymentData());
      }
      if(path.endsWith('/payments/'+payment))return Response.json(paymentData());
      throw new Error('Unexpected fixture request');
    });
    vi.stubGlobal('fetch',transport);
    try{
      const selected=await order(),started=await startPayment(player,{orderId:selected.id,idempotencyKey:'capture_transport_fixture'});
      expect(started.payment).toMatchObject({status:'ready',subscriptionActive:false});
      captured=true;
      const body=JSON.stringify({event_type:'PAYMENT_SUCCEEDED',entity_type:'PAYMENT',entity_id:payment,timestamp:new Date().toISOString(),
        data:{payment_link:{id:link},invoice:{id:invoice},payment:{id:payment},metadata:{attempt_id:started.payment!.id}}});
      const encoder=new TextEncoder(),seconds=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',encoder.encode('fixture-WEBHOOK_SECRET'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(seconds+'.'+body))),byte=>byte.toString(16).padStart(2,'0')).join('');
      for(let delivery=0;delivery<2;delivery++){
        const response=await processWebhook(new Request('https://samra.example/api/payments-webhook?environment=live',{method:'POST',headers:{'content-type':'application/json','x-webhook-signature':`t=${seconds},v1=${signature}`},body}));
        expect(response.status).toBe(200);
      }
      expect((await getPlayerPayment(player,{attemptId:started.payment!.id})).payment).toMatchObject({status:'paid',subscriptionActive:true,checkoutUrl:null});
      const saved=await db.prepare('SELECT starts_at,expires_at FROM subscription_account_grants WHERE order_id=?').bind(selected.id).first<{starts_at:number;expires_at:number}>();
      const visible=(await getPlayerPayment(player,{attemptId:started.payment!.id})).payment!;
      expect(visible.subscriptionPeriod).toMatchObject({startsAt:saved!.starts_at,expiresAt:saved!.expires_at});
      expect(saved!.expires_at-saved!.starts_at).toBe(86_400_000);
      expect(visible.subscriptionPeriod!.serverNow).toBeGreaterThanOrEqual(saved!.starts_at);
      expect(started.payment?.subscriptionPeriod).toBeUndefined();
      await expect(getPlayerPayment(other,{attemptId:started.payment!.id})).rejects.toMatchObject({status:404});
      expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants').first('n')).toBe(1);
      expect(await db.prepare('SELECT delivery_count FROM payment_webhook_events').first('delivery_count')).toBe(2);
      const transaction=await db.prepare('SELECT id,captured_minor FROM payment_transactions').first<{id:string;captured_minor:number}>();
      expect(transaction?.captured_minor).toBe(1000);
      const input={transactionId:transaction!.id,amountMinor:250,reason:'REQUESTED_BY_CUSTOMER',note:'اختبار الاسترداد',idempotencyKey:'refund_transport_fixture'};
      const first=await refundPayment(owner,input),again=await refundPayment(owner,input);
      expect(first.status).toBe('succeeded');expect(again.refundId).toBe(first.refundId);
      expect(transport.mock.calls.filter(([url,init])=>String(url).endsWith('/refund')&&init?.method==='POST')).toHaveLength(1);
      expect(await db.prepare('SELECT refunded_minor FROM payment_transactions').first('refunded_minor')).toBe(250);
      expect(await db.prepare('SELECT count(*) AS n FROM subscription_account_grants WHERE revoked_at IS NULL').first('n')).toBe(1);
      expect(transport.mock.calls.every(([,init])=>init?.redirect==='manual')).toBe(true);
    }finally{vi.unstubAllGlobals();}
  });
});
