// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {refundPayment,reconcileRefund,reviewRefundEntitlement,matchRefundEvidence} from '@/server/payment-refunds';
import {getPaymentAdmin} from '@/server/payment-admin';
import {ProviderError,StreamPayClient,type ProviderPayment} from '@/server/streampay-client';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const db=new Database(),owner={id:'test-owner',name:'مالك الاختبار'},gateway=crypto.randomUUID(),org=crypto.randomUUID(),branch=crypto.randomUUID();
const attempt=crypto.randomUUID(),transaction=crypto.randomUUID(),link=crypto.randomUUID(),invoice=crypto.randomUUID(),paymentId=crypto.randomUUID(),consumer=crypto.randomUUID();
const order='refund-order',now=Date.now();
const request={transactionId:transaction,amountMinor:400,reason:'REQUESTED_BY_CUSTOMER',note:'طلب العميل استردادًا جزئيًا',idempotencyKey:'refund_request_0001'};
const payment=():ProviderPayment=>({id:paymentId,status:'SUCCEEDED',amountMinor:1000,refundedMinor:0,currency:'SAR',method:'APPLE_PAY',paidAt:now,refunds:[]});
let current:ProviderPayment;
let refundSpy:ReturnType<typeof vi.spyOn>;
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  vi.stubEnv('STREAMPAY_LIVE_API_KEY','fixture');vi.stubEnv('STREAMPAY_LIVE_API_SECRET','fixture');
},60_000);
beforeEach(async()=>{
  vi.restoreAllMocks();current=payment();
  await harness.pg.exec('TRUNCATE payment_refund_requests,payment_transactions,payment_webhook_events,payment_attempts,payment_gateway_settings,subscription_account_grants,subscription_orders,subscription_audit CASCADE');
  await db.prepare(`INSERT INTO subscription_orders(id,account_id,idempotency_key,plan_id,plan_name,duration_minutes,price_minor,total_minor,donation_minor,status,created_at,updated_at)
    VALUES(?,?,?,?,?,1440,1000,1000,300,'active',?,?)`).bind(order,owner.id,'order_key','day','سمرة يوم',now,now).run();
  await db.prepare(`INSERT INTO subscription_account_grants(id,account_id,order_id,idempotency_key,kind,starts_at,expires_at,created_at)
    VALUES(?,?,?,?,'order',?,?,?)`).bind('fixture-grant',owner.id,order,'grant_key',now,now+86400_000,now).run();
  await db.prepare(`INSERT INTO payment_gateway_settings(id,environment,organization_id,branch_id,updated_at) VALUES(?,'live',?,?,?)`).bind(gateway,org,branch,now).run();
  await db.prepare(`INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,status,provider_link_id,provider_consumer_id,created_at,updated_at)
    VALUES(?,?,?,?,?,1000,'paid',?,?,?,?)`).bind(attempt,gateway,order,'checkout_key','a'.repeat(64),link,consumer,now,now).run();
  await db.prepare(`INSERT INTO payment_transactions(id,gateway_id,attempt_id,provider_payment_id,provider_invoice_id,provider_status,amount_minor,captured_minor,verified_at,created_at,updated_at)
    VALUES(?,?,?,?,?,'SUCCEEDED',1000,1000,?,?,?)`).bind(transaction,gateway,attempt,paymentId,invoice,now,now,now).run();
  vi.spyOn(StreamPayClient.prototype,'getMe').mockResolvedValue({organizationId:org,name:'Fixture',sandbox:false});
  vi.spyOn(StreamPayClient.prototype,'getPaymentLink').mockResolvedValue({id:link,url:'https://streampay.sa/pay/fixture',amountMinor:1000,currency:'SAR',status:'COMPLETED',organizationId:org,consumerId:consumer,branchId:branch,expiresAt:null,amountCollectedMinor:1000,maxNumberOfPayments:1,metadata:{attempt_id:attempt,order_id:order}});
  vi.spyOn(StreamPayClient.prototype,'getInvoice').mockResolvedValue({id:invoice,linkId:link,organizationId:org,consumerId:consumer,branchId:branch,status:'COMPLETED',amountMinor:1000,paidMinor:1000,remainingMinor:0,currency:'SAR',paymentIds:[paymentId]});
  vi.spyOn(StreamPayClient.prototype,'getPayment').mockImplementation(async()=>structuredClone(current));
  refundSpy=vi.spyOn(StreamPayClient.prototype,'refundPayment').mockImplementation(async(_id,input)=>{
    const refundedMinor=current.refundedMinor+input.amountMinor;
    current={...current,status:refundedMinor===current.amountMinor?'REFUNDED':'PARTIALLY_REFUNDED',refundedMinor,refunds:[...current.refunds,{id:crypto.randomUUID(),amountMinor:input.amountMinor,refundedAt:Date.now(),note:input.note,reason:input.reason}]};return structuredClone(current);
  });
});
afterAll(async()=>{vi.unstubAllEnvs();vi.restoreAllMocks();await harness?.close();});

describe('StreamPay refunds with real Postgres transactions',()=>{
  it.each([false,true])('rejects a conflicting invoice branch before any refund POST (link omitted %s)',async omitted=>{
    const client=new StreamPayClient({apiKey:'fixture',apiSecret:'fixture'});
    const originalLink=await client.getPaymentLink(link),originalInvoice=await client.getInvoice(invoice);
    if(omitted)vi.mocked(StreamPayClient.prototype.getPaymentLink).mockResolvedValue({...originalLink,branchId:null});
    vi.mocked(StreamPayClient.prototype.getInvoice).mockResolvedValue({...originalInvoice,branchId:crypto.randomUUID()});
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(refundSpy).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT last_error_code FROM payment_refund_requests').first('last_error_code')).toBe('REFUND_BRANCH_MISMATCH');
  });
  it('accepts the observed live response shape with no configured branch and an omitted link branch',async()=>{
    await db.prepare('UPDATE payment_gateway_settings SET branch_id=NULL WHERE id=?').bind(gateway).run();
    const client=new StreamPayClient({apiKey:'fixture',apiSecret:'fixture'});
    const original=await client.getPaymentLink(link);
    vi.mocked(StreamPayClient.prototype.getPaymentLink).mockResolvedValue({...original,branchId:null});
    expect((await refundPayment(owner,request)).status).toBe('succeeded');
    expect(refundSpy).toHaveBeenCalledTimes(1);
  });
  it('refunds exactly once, records the ledger and leaves subscription access unchanged',async()=>{
    const done=await refundPayment(owner,request);
    expect(done.status).toBe('succeeded');
    expect((await refundPayment(owner,request)).refundId).toBe(done.refundId);
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(400);
    expect(await db.prepare('SELECT status FROM subscription_orders WHERE id=?').bind(order).first('status')).toBe('active');
    expect(await db.prepare('SELECT revoked_at FROM subscription_account_grants WHERE id=?').bind('fixture-grant').first('revoked_at')).toBeNull();
    expect(await db.prepare("SELECT count(*) AS count FROM subscription_audit WHERE action='payment.refund.succeeded'").first('count')).toBe(1);
    expect(await db.prepare('SELECT lease_token FROM payment_attempts WHERE id=?').bind(attempt).first('lease_token')).toBeNull();
  });
  it('rejects a changed payload for an existing idempotency key',async()=>{
    await refundPayment(owner,request);
    await expect(refundPayment(owner,{...request,amountMinor:401})).rejects.toMatchObject({status:409});
    expect(refundSpy).toHaveBeenCalledTimes(1);
  });
  it('confirms a full refund and prevents any additional refund of the exhausted payment',async()=>{
    const done=await refundPayment(owner,{...request,amountMinor:1000});
    expect(done.status).toBe('succeeded');
    expect(await db.prepare('SELECT refunded_minor,provider_status FROM payment_transactions WHERE id=?').bind(transaction).first()).toEqual({refunded_minor:1000,provider_status:'REFUNDED'});
    await expect(refundPayment(owner,{...request,amountMinor:1,idempotencyKey:'refund_after_full'})).rejects.toMatchObject({status:409});
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(await db.prepare('SELECT revoked_at FROM subscription_account_grants WHERE id=?').bind('fixture-grant').first('revoked_at')).toBeNull();
  });
  it('supports successive partial refunds up to the captured amount with distinct provider references',async()=>{
    const first=await refundPayment(owner,request);
    const second=await refundPayment(owner,{...request,amountMinor:600,idempotencyKey:'refund_remainder_02'});
    expect(first.status).toBe('succeeded');expect(second.status).toBe('succeeded');
    expect(refundSpy).toHaveBeenCalledTimes(2);
    expect(await db.prepare('SELECT refunded_minor,provider_status FROM payment_transactions WHERE id=?').bind(transaction).first()).toEqual({refunded_minor:1000,provider_status:'REFUNDED'});
    const rows=await db.prepare("SELECT amount_minor,provider_refund_id FROM payment_refund_requests WHERE status='succeeded' ORDER BY amount_minor").all<{amount_minor:number;provider_refund_id:string}>();
    expect(rows.results.map(row=>row.amount_minor)).toEqual([400,600]);
    expect(new Set(rows.results.map(row=>row.provider_refund_id)).size).toBe(2);
  });
  it.each([0,-1,0.5,NaN,Infinity,'400',2_147_483_648])('rejects an invalid minor-unit amount before contacting the gateway: %s',async amountMinor=>{
    await expect(refundPayment(owner,{...request,amountMinor})).rejects.toMatchObject({status:400});
    expect(refundSpy).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT count(*) AS count FROM payment_refund_requests').first('count')).toBe(0);
  });
  it('rejects an over-refund without leaving a lock or preventing a subsequent valid request',async()=>{
    await expect(refundPayment(owner,{...request,amountMinor:1001})).rejects.toMatchObject({status:409});
    expect(refundSpy).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT lease_token FROM payment_attempts WHERE id=?').bind(attempt).first('lease_token')).toBeNull();
    expect((await refundPayment(owner,request)).status).toBe('succeeded');
  });
  it('allows only one of two concurrent full refunds with different keys',async()=>{
    const outcomes=await Promise.allSettled([
      refundPayment(owner,{...request,amountMinor:1000}),
      refundPayment(owner,{...request,amountMinor:1000,idempotencyKey:'concurrent_refund_02'}),
    ]);
    expect(outcomes.filter(outcome=>outcome.status==='fulfilled')).toHaveLength(1);
    expect(outcomes.filter(outcome=>outcome.status==='rejected')).toHaveLength(1);
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(1000);
  });
  it('serializes simultaneous identical requests into one financial POST',async()=>{
    const results=await Promise.all([refundPayment(owner,request),refundPayment(owner,request)]);
    expect(new Set(results.map(item=>item.refundId)).size).toBe(1);
    expect(refundSpy).toHaveBeenCalledTimes(1);
  });
  it('does not allow a normal account or delegated admin to refund',async()=>{
    await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
      .bind('refund-admin','Admin','refund-admin@example.test',new Date(now).toISOString(),new Date(now).toISOString()).run();
    await expect(refundPayment({id:'refund-admin',name:'Admin'},request)).rejects.toMatchObject({status:403});
    await db.prepare("INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at) VALUES(?,'admin',?,?) ON CONFLICT DO NOTHING")
      .bind('refund-admin',owner.id,now).run();
    await expect(refundPayment({id:'refund-admin',name:'Admin'},request)).rejects.toMatchObject({status:403});
    expect(refundSpy).not.toHaveBeenCalled();
  });
  it('keeps an uncertain POST unresolved, prevents new refunds and reconciles by its unique marker',async()=>{
    refundSpy.mockImplementationOnce(async(_id:string,input:{amountMinor:number;note:string;reason:string})=>{
      current={...current,status:'PARTIALLY_REFUNDED',refundedMinor:400,refunds:[{id:crypto.randomUUID(),amountMinor:400,refundedAt:Date.now(),note:input.note,reason:input.reason}]};
      throw new ProviderError('PROVIDER_TIMEOUT',502,true);
    });
    const pending=await refundPayment(owner,request);expect(pending.status).toBe('unknown');
    expect((await refundPayment(owner,request)).status).toBe('unknown');
    await expect(refundPayment(owner,{...request,idempotencyKey:'refund_request_new'})).rejects.toMatchObject({status:409});
    expect((await reconcileRefund(owner,pending.refundId)).status).toBe('succeeded');
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(400);
  });
  it('does not mistake an unrelated refund of the same amount for a timed-out request',async()=>{
    refundSpy.mockRejectedValueOnce(new ProviderError('PROVIDER_TIMEOUT',502,true));
    const pending=await refundPayment(owner,request);
    current={...current,status:'PARTIALLY_REFUNDED',refundedMinor:400,refunds:[{id:crypto.randomUUID(),amountMinor:400,refundedAt:Date.now(),note:'different portal request',reason:'OTHER'}]};
    expect((await reconcileRefund(owner,pending.refundId)).status).toBe('review');
    expect(refundSpy).toHaveBeenCalledTimes(1);
  });
  it('honors the shared attempt lease so a payment verification and refund cannot race',async()=>{
    await db.prepare('UPDATE payment_attempts SET lease_token=?,lease_expires_at=? WHERE id=?').bind(crypto.randomUUID(),Date.now()+60_000,attempt).run();
    await expect(refundPayment(owner,request)).rejects.toMatchObject({status:409});
    expect(refundSpy).not.toHaveBeenCalled();
  });
  it('discards a late response after another worker owns the lease',async()=>{
    refundSpy.mockImplementationOnce(async()=>{
      await db.prepare('UPDATE payment_attempts SET lease_token=?,lease_expires_at=? WHERE id=?').bind(crypto.randomUUID(),Date.now()+60_000,attempt).run();
      return {...current,refundedMinor:400,refunds:[{id:crypto.randomUUID(),amountMinor:400,refundedAt:Date.now(),note:null,reason:null}]};
    });
    expect((await refundPayment(owner,request)).status).toBe('submitting');
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(0);
  });
  it('checks and records the provider remaining balance before submitting',async()=>{
    current={...current,refundedMinor:800,refunds:[{id:crypto.randomUUID(),amountMinor:800,refundedAt:now,note:null,reason:null}]};
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(refundSpy).not.toHaveBeenCalled();
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(800);
    await expect(refundPayment(owner,{...request,idempotencyKey:'refund_second_key'})).rejects.toMatchObject({status:409});
  });
  it('requires the payment to belong to the verified invoice before submitting',async()=>{
    vi.mocked(StreamPayClient.prototype.getInvoice).mockResolvedValueOnce({id:invoice,linkId:link,organizationId:org,consumerId:consumer,branchId:branch,status:'COMPLETED',amountMinor:1000,paidMinor:1000,remainingMinor:0,currency:'SAR',paymentIds:[crypto.randomUUID()]});
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(refundSpy).not.toHaveBeenCalled();
    const admin=await getPaymentAdmin(owner,new URL('https://samra.example/api/admin-payments?environment=live&attemptId='+attempt));
    expect('detail' in admin && admin.detail.refunds[0].lastErrorCode).toBe('REFUND_PAYMENT_INVOICE_MISMATCH');
  });
  it('requires the exact stored invoice ID even when other invoice details match',async()=>{
    const client=new StreamPayClient({apiKey:'fixture',apiSecret:'fixture'});
    const original=await client.getInvoice(invoice);
    vi.mocked(StreamPayClient.prototype.getInvoice).mockResolvedValue({...original,id:crypto.randomUUID()});
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(refundSpy).not.toHaveBeenCalled();
  });
  it('rejects a sandbox identity for a live payment before submitting',async()=>{
    vi.mocked(StreamPayClient.prototype.getMe).mockResolvedValue({organizationId:org,name:'Fixture',sandbox:true});
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(refundSpy).not.toHaveBeenCalled();
  });
  it('keeps a definite provider rejection out of the refunded totals',async()=>{
    refundSpy.mockRejectedValueOnce(new ProviderError('REFUND_NOT_ALLOWED',400,false));
    expect((await refundPayment(owner,request)).status).toBe('failed');
    expect(await db.prepare('SELECT refunded_minor FROM payment_transactions WHERE id=?').bind(transaction).first('refunded_minor')).toBe(0);
    expect(await db.prepare("SELECT count(*) AS count FROM subscription_audit WHERE action='payment.refund.succeeded'").first('count')).toBe(0);
    expect(refundSpy).toHaveBeenCalledTimes(1);
  });
  it('records an explicit keep-access decision only after a confirmed refund',async()=>{
    const done=await refundPayment(owner,request);
    await reviewRefundEntitlement(owner,{refundId:done.refundId,entitlementAction:'keep',note:'إبقاء الاشتراك بموافقة المالك'});
    expect(await db.prepare('SELECT entitlement_action FROM payment_refund_requests WHERE id=?').bind(done.refundId).first('entitlement_action')).toBe('keep');
    await expect(reviewRefundEntitlement(owner,{refundId:done.refundId,entitlementAction:'adjusted',note:'test'})).rejects.toMatchObject({status:400});
  });
  it('requires positive evidence, not a total-only increase',()=>{
    const row={id:crypto.randomUUID(),amount_minor:400,provider_refund_id:null,provider_refunded_before_minor:0};
    expect(matchRefundEvidence(row,{...payment(),refundedMinor:400,refunds:[]})).toBeNull();
  });
});
