import { AccountError, accountDb, adminRoleFor, type Principal } from '@/lib/accounts';
import type { PaymentResponse } from '@/lib/payment-types';
import { getAttempt, getGatewayByEnvironment, getGatewayById, gatewayUsable, paymentId, paymentKey, paymentText, publicAttempt, verifiedGatewayClient, paymentAudit, type AttemptRow } from './payment-store';
import { ProviderError, sha256Hex } from './streampay-client';

interface OrderRow {id:string;account_id:string;plan_id:string;plan_name:string;status:string;total_minor:number;currency:string;is_trial:number;decision_id:string|null}
export async function getPlayerPayment(actor:Principal,input:{attemptId?:unknown;orderId?:unknown}):Promise<PaymentResponse> {
  const db=accountDb();let row:AttemptRow|null;
  if(input.attemptId)row=await getAttempt(paymentId(input.attemptId));
  else row=await db.prepare(`SELECT p.* FROM payment_attempts p JOIN subscription_orders o ON o.id=p.order_id WHERE o.id=? AND o.account_id=? ORDER BY p.created_at DESC,p.id DESC LIMIT 1`)
    .bind(paymentText(input.orderId,80),actor.id).first<AttemptRow>();
  if(!row)return {payment:null,message:'لا توجد عملية دفع لهذا الطلب.'};
  const order=await db.prepare('SELECT account_id,status,decision_id FROM subscription_orders WHERE id=? AND account_id=?').bind(row.order_id,actor.id).first<OrderRow>();
  if(!order)throw new AccountError(404,'عملية الدفع غير موجودة.');
  const gateway=await getGatewayById(row.gateway_id);
  if(!gateway)throw new AccountError(503,'تعذّر قراءة إعدادات العملية.');
  const payment=publicAttempt(row,gateway.environment,order.status==='active'&&order.decision_id==='streampay:'+row.id);
  if(gateway.environment==='live'&&payment.status==='paid'&&payment.subscriptionActive){
    const grant=await db.prepare(`SELECT starts_at AS "startsAt",expires_at AS "expiresAt" FROM subscription_account_grants
      WHERE order_id=? AND account_id=? AND revoked_at IS NULL AND expires_at IS NOT NULL`).bind(row.order_id,actor.id)
      .first<{startsAt:number;expiresAt:number}>();
    if(grant)payment.subscriptionPeriod={startsAt:Number(grant.startsAt),expiresAt:Number(grant.expiresAt),serverNow:Date.now()};
  }
  return {payment,message:payment.message};
}
/** A persisted lease precedes every provider POST; ambiguous outcomes are never retried. */
export async function startPayment(actor:Principal,body:Record<string,unknown>):Promise<PaymentResponse> {
  const orderId=paymentText(body.orderId,80),key=paymentKey(body.idempotencyKey),db=accountDb();
  const environment=body.environment===undefined?'live':body.environment;
  if(environment!=='test'&&environment!=='live')throw new AccountError(400,'وضع الدفع غير صحيح.');
  if(environment==='test'&&await adminRoleFor(actor)!=='owner')throw new AccountError(403,'الاختبار متاح للمالك فقط.');
  const order=await db.prepare(`SELECT o.*,COALESCE(p.is_trial,0) AS is_trial FROM subscription_orders o LEFT JOIN subscription_plans p ON p.id=o.plan_id WHERE o.id=? AND o.account_id=?`)
    .bind(orderId,actor.id).first<OrderRow>();
  if(!order)throw new AccountError(404,'الطلب غير موجود.');
  const gateway=await getGatewayByEnvironment(environment);
  const hash=await sha256Hex(JSON.stringify({orderId,environment,amountMinor:order.total_minor,currency:order.currency}));
  const existing=await db.prepare('SELECT * FROM payment_attempts WHERE order_id=? AND idempotency_key=?').bind(orderId,key).first<AttemptRow>();
  if(existing){
    if(existing.request_sha256!==hash)throw new AccountError(409,'معرّف العملية مستخدم لطلب مختلف.');
    return getPlayerPayment(actor,{attemptId:existing.id});
  }
  const attached=await db.prepare("SELECT * FROM payment_attempts WHERE order_id=? AND status NOT IN ('failed','cancelled','expired') ORDER BY created_at DESC LIMIT 1")
    .bind(orderId).first<AttemptRow>();
  if(attached)return getPlayerPayment(actor,{attemptId:attached.id});
  if(order.status!=='pending'||order.is_trial||order.plan_id==='trial12h')throw new AccountError(409,'الطلب غير متاح للدفع.');
  if(order.currency!=='SAR'||!Number.isSafeInteger(order.total_minor)||order.total_minor<100)throw new AccountError(409,'هذا الطلب يحتاج تأكيد الإدارة؛ الحد الأدنى للدفع الإلكتروني ريال واحد.');
  if(!gateway||!await gatewayUsable(gateway))throw new AccountError(503,'الدفع الإلكتروني غير متاح حاليًا. طلبك محفوظ لدى الإدارة.');
  if(!actor.email||!/^\S+@\S+\.\S+$/.test(actor.email))throw new AccountError(409,'أضف بريدك الإلكتروني إلى حسابك قبل الدفع.');
  const client=await verifiedGatewayClient(gateway);
  const id=crypto.randomUUID(),lease=crypto.randomUUID(),now=Date.now(),expiresAt=now+30*60_000;
  await db.batch([
    db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(actor.id),
    db.prepare('SELECT id FROM payment_gateway_settings WHERE id=? FOR UPDATE').bind(gateway.id),
    db.prepare(`INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,currency,status,lease_token,lease_expires_at,creation_started_at,expires_at,created_at,updated_at)
      SELECT ?1,?2,o.id,?3,?4,o.total_minor,'SAR','creating',?5,?6,?7,?8,?7,?7 FROM subscription_orders o
      JOIN player_accounts a ON a.id=o.account_id JOIN payment_gateway_settings g ON g.id=?2
      LEFT JOIN subscription_plans p ON p.id=o.plan_id
      WHERE o.id=?9 AND o.account_id=?10 AND o.status='pending' AND a.status='active' AND NOT a.must_change_password
      AND o.currency='SAR' AND o.total_minor=?11 AND o.total_minor>=100 AND COALESCE(p.is_trial,0)=0
      AND o.plan_id<>'trial12h' AND g.enabled=1 AND g.revision=?12
      AND NOT EXISTS(SELECT 1 FROM payment_attempts old WHERE old.order_id=o.id AND old.status NOT IN ('failed','cancelled','expired'))
      AND NOT EXISTS(SELECT 1 FROM payment_transactions t JOIN payment_attempts old ON old.id=t.attempt_id WHERE old.order_id=o.id AND t.captured_minor>0)
      ON CONFLICT DO NOTHING`)
      .bind(id,gateway.id,key,hash,lease,now+180_000,now,expiresAt,orderId,actor.id,order.total_minor,gateway.revision),
  ]);
  const claimed=await getAttempt(id);
  if(!claimed){
    const prior=await getPlayerPayment(actor,{orderId});
    if(prior.payment)return prior;
    throw new AccountError(409,'تغيّرت حالة الطلب أو الإعدادات. حدّث الصفحة.');
  }
  const saveStep=async(field:'provider_consumer_id'|'provider_product_id',value:string)=>{
    // Field is a server literal, never user input.
    const saved=await db.prepare(`UPDATE payment_attempts SET ${field}=?,updated_at=? WHERE id=? AND lease_token=? AND status='creating' AND lease_expires_at>? RETURNING id`)
      .bind(value,Date.now(),id,lease,Date.now()).first();
    if(!saved)throw new ProviderError('CREATION_LEASE_LOST',409,true);
  };
  try{
    const consumer=await client.findConsumer({externalId:actor.id,email:actor.email})??await client.createConsumer({name:actor.name,email:actor.email,externalId:actor.id});
    if(consumer.externalId!==actor.id||consumer.email?.trim().toLowerCase()!==actor.email.trim().toLowerCase()||(gateway.branch_id&&consumer.branchId!==gateway.branch_id))throw new ProviderError('CONSUMER_IDENTITY_MISMATCH',409,true);
    await saveStep('provider_consumer_id',consumer.id);
    const product=await client.createProduct({name:order.plan_name,description:gateway.checkout_description||undefined,amountMinor:order.total_minor,vatExempt:gateway.method_preferences.vatExempt as boolean,externalId:id});
    await saveStep('provider_product_id',product.id);
    const returnUrl=new URL('/checkout/return',gateway.public_origin);returnUrl.searchParams.set('attempt',id);
    const link=await client.createPaymentLink({name:gateway.checkout_title,description:gateway.checkout_description||undefined,productId:product.id,consumerId:consumer.id,amountMinor:order.total_minor,
      expiresAt,successUrl:returnUrl.toString(),failureUrl:returnUrl.toString(),orderId,attemptId:id});
    if(link.organizationId!==gateway.organization_id||(gateway.branch_id&&link.branchId&&link.branchId!==gateway.branch_id)||link.consumerId!==consumer.id||link.amountMinor!==order.total_minor||link.currency!=='SAR'||link.metadata.attempt_id!==id||link.metadata.order_id!==orderId)throw new ProviderError('LINK_IDENTITY_MISMATCH',409,true);
    const done=Date.now();
    await db.batch([
      db.prepare(`UPDATE payment_attempts SET provider_link_id=?,checkout_url=?,provider_link_status=?,status='ready',lease_token=NULL,lease_expires_at=NULL,next_reconcile_at=?,updated_at=? WHERE id=? AND lease_token=? AND lease_expires_at>? RETURNING id`)
        .bind(link.id,link.url,link.status,done+30_000,done,id,lease,done),
      db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,'paymentCheckout',?, ?,? WHERE EXISTS(SELECT 1 FROM payment_attempts WHERE id=? AND status='ready' AND provider_link_id=?)`)
        .bind(crypto.randomUUID(),actor.id,id,JSON.stringify({orderId,environment,amountMinor:order.total_minor}),done,id,link.id),
    ]);
  }catch(error){
    const code=error instanceof ProviderError?error.code:'CHECKOUT_UNCERTAIN';
    const uncertain=!(error instanceof ProviderError)||error.uncertain;
    // A crash/timeout after a provider side effect stays blocked until reconciliation.
    await db.batch([
      db.prepare(`UPDATE payment_attempts SET status=?,last_error_code=?,review_reason=?,lease_token=NULL,lease_expires_at=NULL,next_reconcile_at=?,updated_at=? WHERE id=? AND lease_token=?`)
        .bind(uncertain?'unknown':'failed',code,uncertain?'تعذّر تأكيد نتيجة إنشاء الدفع؛ يلزم التحقق قبل المحاولة مجددًا.':null,Date.now()+30_000,Date.now(),id,lease),
      paymentAudit(actor.id,'paymentCheckoutError',id,{code,uncertain},Date.now()),
    ]);
  }
  return getPlayerPayment(actor,{attemptId:id});
}
