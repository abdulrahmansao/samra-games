// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {PGlite} from '@electric-sql/pglite';
import {Database} from '@/server/d1';
import {getPlayerPayment,startPayment} from '@/server/payment-checkout';
import {reconcileAttempt} from '@/server/payment-reconcile';
import {refundPayment,reconcileRefund} from '@/server/payment-refunds';
import {processWebhook} from '@/server/payment-webhook';
import {ProviderError,type ProviderLink,type ProviderPayment} from '@/server/streampay-client';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),client:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:mocks.rpc}}));
vi.mock('@/server/payment-store',async original=>({...await original<object>(),verifiedGatewayClient:mocks.client}));
let harness:PostgresHarness,link:ProviderLink,payment:ProviderPayment;
const db=new Database(),owner={id:'test-owner',name:'Fixture owner',email:'owner@example.test'};
const ids={gateway:crypto.randomUUID(),organization:crypto.randomUUID(),consumer:crypto.randomUUID(),product:crypto.randomUUID(),link:crypto.randomUUID(),invoice:crypto.randomUUID(),payment:crypto.randomUUID(),branch:crypto.randomUUID()};
const order='launch-chaos-order';
const count=process.env.SAMRA_STRESS==='1'?50:12;
const provider={findConsumer:vi.fn(),createProduct:vi.fn(),createPaymentLink:vi.fn(),getPaymentLink:vi.fn(),findPaymentLinksByAttempt:vi.fn(),findInvoiceIdsByLink:vi.fn(),getInvoice:vi.fn(),getPayment:vi.fn(),refundPayment:vi.fn()};
const scalar=(sql:string)=>db.prepare(sql).first<number>('n');
beforeAll(async()=>{harness=await createPostgresHarness();},60_000);
beforeEach(async()=>{
  mocks.rpc.mockReset().mockImplementation(harness.rpc);
  for(const field of ['API_KEY','API_SECRET','WEBHOOK_SECRET'])vi.stubEnv('STREAMPAY_LIVE_'+field,'launch-fixture-secret');
  await harness.pg.exec('TRUNCATE payment_gateway_settings,subscription_orders,subscription_audit CASCADE');
  const now=Date.now();
  await db.prepare(`INSERT INTO payment_gateway_settings(id,environment,enabled,organization_id,connection_verified_at,method_preferences,updated_at)
    VALUES(?,'live',1,?,?,'{"vatExempt":true}'::jsonb,?)`).bind(ids.gateway,ids.organization,now,now).run();
  await db.prepare(`INSERT INTO subscription_orders(id,account_id,idempotency_key,plan_id,plan_name,duration_minutes,price_minor,total_minor,donation_minor,status,created_at,updated_at)
    VALUES(?,?,?,'day','باقة الاختبار',4320,1000,1000,300,'pending',?,?)`).bind(order,owner.id,order,now,now).run();
  payment={id:ids.payment,status:'SUCCEEDED',amountMinor:1000,refundedMinor:0,currency:'SAR',method:'APPLE_PAY',paidAt:now,refunds:[]};
  for(const method of Object.values(provider))method.mockReset();
  provider.findConsumer.mockResolvedValue({id:ids.consumer,name:owner.name,email:owner.email,externalId:owner.id,branchId:null});
  provider.createProduct.mockResolvedValue({id:ids.product,amountMinor:1000,currency:'SAR',vatExempt:true});
  provider.createPaymentLink.mockImplementation(async input=>{
    link={id:ids.link,url:'https://streampay.sa/s/launch-fixture',amountMinor:1000,currency:'SAR',status:'ACTIVE',organizationId:ids.organization,consumerId:ids.consumer,branchId:null,expiresAt:input.expiresAt,amountCollectedMinor:0,maxNumberOfPayments:1,metadata:{order_id:order,attempt_id:input.attemptId}};
    return structuredClone(link);
  });
  provider.getPaymentLink.mockImplementation(async()=>structuredClone(link));
  provider.findPaymentLinksByAttempt.mockImplementation(async()=>({links:[structuredClone(link)],complete:true}));
  provider.findInvoiceIdsByLink.mockResolvedValue({ids:[ids.invoice],complete:true});
  provider.getInvoice.mockImplementation(async()=>({id:ids.invoice,linkId:ids.link,organizationId:ids.organization,consumerId:ids.consumer,branchId:ids.branch,status:'COMPLETED',amountMinor:1000,paidMinor:1000,remainingMinor:0,currency:'SAR',paymentIds:[ids.payment]}));
  provider.getPayment.mockImplementation(async()=>structuredClone(payment));
  provider.refundPayment.mockImplementation(async(_id,input)=>{
    payment={...payment,refundedMinor:payment.refundedMinor+input.amountMinor,status:'REFUNDED',refunds:[...payment.refunds,{id:crypto.randomUUID(),amountMinor:input.amountMinor,refundedAt:Date.now(),note:input.note,reason:input.reason}]};
    return structuredClone(payment);
  });
  mocks.client.mockReset().mockResolvedValue(provider);
});
afterAll(async()=>{vi.unstubAllEnvs();vi.restoreAllMocks();await harness?.close();});
const checkout=(key='launch-checkout')=>startPayment(owner,{orderId:order,idempotencyKey:key});
function capture(){link.status='COMPLETED';link.amountCollectedMinor=1000;}
async function webhook(attemptId:string){
  const raw=JSON.stringify({event_type:'PAYMENT_SUCCEEDED',entity_type:'PAYMENT',entity_id:ids.payment,data:{payment:{id:ids.payment},invoice:{id:ids.invoice},payment_link:{id:ids.link},metadata:{attempt_id:attemptId}}});
  const timestamp=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',new TextEncoder().encode('launch-fixture-secret'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+raw))).toString('hex');
  return processWebhook(new Request('https://samra.example/api/payments-webhook?environment=live',{method:'POST',headers:{'Content-Type':'application/json','X-Webhook-Signature':`t=${timestamp},v1=${sig}`},body:raw}));
}
describe('payment launch stress and disaster recovery — no external requests',()=>{
  it('deduplicates a checkout burst and concurrent verification into one charge path and one duration',async()=>{
    const results=await Promise.all(Array.from({length:count},(_,i)=>checkout('launch-burst-'+i)));
    expect(new Set(results.map(r=>r.payment!.id)).size).toBe(1);
    expect(provider.createPaymentLink).toHaveBeenCalledTimes(1);expect(provider.createProduct).toHaveBeenCalledTimes(1);
    capture();const id=results[0].payment!.id;
    await Promise.all(Array.from({length:count},()=>reconcileAttempt(id)));
    expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants')).toBe(1);
    expect(await scalar('SELECT count(*) AS n FROM payment_transactions')).toBe(1);
    expect(await scalar('SELECT expires_at-starts_at AS n FROM subscription_account_grants')).toBe(3*86400_000);
  });
  it('accepts a webhook delivery storm without duplicate activation or lost receipt',async()=>{
    const result=await checkout();capture();
    const outcomes=await Promise.all(Array.from({length:count},()=>webhook(result.payment!.id)));
    expect(outcomes.every(r=>[200,503].includes(r.status))).toBe(true);
    expect((await webhook(result.payment!.id)).status).toBe(200);
    expect(await scalar('SELECT count(*) AS n FROM payment_webhook_events')).toBe(1);
    expect(await scalar('SELECT delivery_count AS n FROM payment_webhook_events')).toBe(count+1);
    expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants')).toBe(1);
  });
  it('recovers a provider-created link after database failure without replaying the financial POST',async()=>{
    let injected=false;
    mocks.rpc.mockImplementation(async(name,args)=>{
      if(!injected&&args.stmts.some((s:{sql:string})=>s.sql.includes("status='ready',lease_token=NULL"))){injected=true;return {data:null,error:{code:'08006',message:'fixture lost connection'}};}
      return harness.rpc(name,args);
    });
    const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
    const initial=await checkout();expect(injected).toBe(true);expect(initial.payment?.status).toBe('unknown');
    const retries=await Promise.all(Array.from({length:count},(_,i)=>checkout('recovery-'+i)));
    expect(retries.every(r=>r.payment?.id===initial.payment!.id)).toBe(true);
    capture();expect((await reconcileAttempt(initial.payment!.id)).status).toBe('paid');
    expect(provider.createPaymentLink).toHaveBeenCalledTimes(1);
    expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants')).toBe(1);quiet.mockRestore();
  });
  it('rolls back failed activation and activates exactly once after database recovery',async()=>{
    const result=await checkout();capture();
    await harness.pg.exec(`CREATE FUNCTION launch_reject_grant() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$;
      CREATE TRIGGER launch_reject_grant BEFORE INSERT ON subscription_account_grants FOR EACH ROW EXECUTE FUNCTION launch_reject_grant();`);
    const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
    try{
      await expect(reconcileAttempt(result.payment!.id)).rejects.toMatchObject({status:503});
      expect(await scalar('SELECT count(*) AS n FROM payment_transactions')).toBe(0);
      expect(await scalar("SELECT count(*) AS n FROM subscription_orders WHERE status='active'")).toBe(0);
    }finally{await harness.pg.exec('DROP TRIGGER launch_reject_grant ON subscription_account_grants; DROP FUNCTION launch_reject_grant();');quiet.mockRestore();}
    expect((await reconcileAttempt(result.payment!.id)).status).toBe('paid');
    expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants')).toBe(1);
  });
  it('blocks a full-refund burst and recovers an accepted refund whose response was lost',async()=>{
    const result=await checkout();capture();await reconcileAttempt(result.payment!.id);
    const transactionId=await db.prepare('SELECT id FROM payment_transactions').first<string>('id');
    const original=provider.refundPayment.getMockImplementation()!;
    provider.refundPayment.mockImplementationOnce(async(...args)=>{await original(...args);throw new ProviderError('PROVIDER_TIMEOUT',502,true);});
    const body={transactionId,amountMinor:1000,reason:'REQUESTED_BY_CUSTOMER',note:'اختبار معزول',idempotencyKey:'launch-refund-1'};
    const uncertain=await refundPayment(owner,body);expect(uncertain.status).toBe('unknown');
    const duplicates=await Promise.allSettled(Array.from({length:count},(_,i)=>refundPayment(owner,{...body,idempotencyKey:'launch-refund-burst-'+i})));
    expect(duplicates.every(r=>r.status==='rejected'&&r.reason.status===409)).toBe(true);
    expect((await reconcileRefund(owner,uncertain.refundId)).status).toBe('succeeded');
    expect(provider.refundPayment).toHaveBeenCalledTimes(1);
    expect(await scalar('SELECT refunded_minor AS n FROM payment_transactions')).toBe(1000);
    expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants WHERE revoked_at IS NULL')).toBe(1);
  });
  it('restores a local database snapshot with the paid grant and access controls intact',async()=>{
    const result=await checkout();capture();await reconcileAttempt(result.payment!.id);
    const before=await getPlayerPayment(owner,{attemptId:result.payment!.id});
    const backup=await harness.pg.dumpDataDir();
    const restored=await PGlite.create({loadDataDir:backup});
    try{
      mocks.rpc.mockImplementation(async(name,args)=>{
        expect(name).toBe('samra_exec');
        const result=await restored.transaction(async tx=>{
          await tx.exec('SET LOCAL ROLE service_role');
          return tx.query<{result:unknown}>('SELECT public.samra_exec($1::jsonb) AS result',[JSON.stringify(args.stmts)]);
        });
        return {data:result.rows[0].result,error:null};
      });
      const after=await getPlayerPayment(owner,{attemptId:result.payment!.id});
      expect(after.payment).toMatchObject({status:'paid',subscriptionActive:true,subscriptionPeriod:{startsAt:before.payment!.subscriptionPeriod!.startsAt,expiresAt:before.payment!.subscriptionPeriod!.expiresAt}});
      await reconcileAttempt(result.payment!.id);
      expect(await scalar('SELECT count(*) AS n FROM subscription_account_grants')).toBe(1);
      await expect(restored.transaction(async tx=>{await tx.exec('SET LOCAL ROLE anon');return tx.query('SELECT * FROM payment_transactions');})).rejects.toMatchObject({code:'42501'});
      expect(provider.createPaymentLink).toHaveBeenCalledTimes(1);
    }finally{mocks.rpc.mockImplementation(harness.rpc);await restored.close();}
  },60_000);
});
