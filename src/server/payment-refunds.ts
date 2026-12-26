import { AccountError, accountDb, type Principal } from '@/lib/accounts';
import { getGatewayById, paymentId, paymentKey, paymentText, requirePaymentOwner, verifiedGatewayClient, type GatewayRow } from './payment-store';
import { ProviderError, sha256Hex, type ProviderPayment, type ProviderRefundReason, type StreamPayClient } from './streampay-client';

const LEASE_MS = 180_000;
const OPEN = "('requested','submitting','unknown','review')";
type RefundStatus = 'requested'|'submitting'|'unknown'|'succeeded'|'failed'|'cancelled'|'review';
interface TransactionRow {
  id:string; gateway_id:string; attempt_id:string; provider_payment_id:string; provider_invoice_id:string;
  amount_minor:number; captured_minor:number; refunded_minor:number; currency:string;
  provider_link_id:string|null; provider_consumer_id:string|null; expected_amount_minor:number; order_id:string;
}
interface RefundRow {
  id:string; gateway_id:string; transaction_id:string; idempotency_key:string; request_sha256:string;
  amount_minor:number; reason:ProviderRefundReason; note:string; requested_by:string|null;
  provider_refund_id:string|null; status:RefundStatus; provider_refunded_before_minor:number;
  requested_at:number; lease_token:string|null; lease_expires_at:number|null;
}
interface RefundResult {refundId:string; status:RefundStatus; message:string}

function result(row:RefundRow):RefundResult {
  const message = row.status==='succeeded' ? 'تأكد الاسترداد لدى بوابة الدفع. راجع قرار الإبقاء على الاشتراك بشكل مستقل.'
    : row.status==='failed'||row.status==='cancelled' ? 'لم يُنفّذ هذا الطلب. راجع تفاصيله قبل إنشاء طلب جديد.'
    : 'الاسترداد قيد التحقق. لا ترسل طلبًا آخر للمبلغ نفسه.';
  return {refundId:row.id,status:row.status,message};
}
function refundRow(id:string) {return accountDb().prepare('SELECT * FROM payment_refund_requests WHERE id=?').bind(id).first<RefundRow>();}
function transactionRow(id:string) {
  return accountDb().prepare(`SELECT t.*,a.provider_link_id,a.provider_consumer_id,a.expected_amount_minor,a.order_id
    FROM payment_transactions t JOIN payment_attempts a ON a.id=t.attempt_id AND a.gateway_id=t.gateway_id WHERE t.id=?`)
    .bind(id).first<TransactionRow>();
}
function refundMarker(id:string) {return `[samra-refund:${id}]`;}
function identityFailure(code='REFUND_IDENTITY_MISMATCH'):never {throw new ProviderError(code,409);}
async function verifiedPayment(client:StreamPayClient,gateway:GatewayRow,tx:TransactionRow):Promise<ProviderPayment> {
  if(!tx.provider_link_id||!tx.provider_consumer_id)identityFailure('REFUND_REFERENCE_MISSING');
  const [link,invoice]=await Promise.all([client.getPaymentLink(tx.provider_link_id),client.getInvoice(tx.provider_invoice_id)]);
  if(link.id!==tx.provider_link_id)identityFailure('REFUND_LINK_ID_MISMATCH');
  if(invoice.id!==tx.provider_invoice_id||invoice.linkId!==link.id)identityFailure('REFUND_INVOICE_ID_MISMATCH');
  if(link.organizationId!==gateway.organization_id||invoice.organizationId!==gateway.organization_id)identityFailure('REFUND_ORGANIZATION_MISMATCH');
  if((gateway.branch_id!==null&&invoice.branchId!==gateway.branch_id)||(link.branchId!==null&&invoice.branchId!==link.branchId))identityFailure('REFUND_BRANCH_MISMATCH');
  if(link.consumerId!==tx.provider_consumer_id||invoice.consumerId!==tx.provider_consumer_id)identityFailure('REFUND_CONSUMER_MISMATCH');
  if(link.metadata.attempt_id!==tx.attempt_id||link.metadata.order_id!==tx.order_id)identityFailure('REFUND_METADATA_MISMATCH');
  if(link.amountMinor!==Number(tx.expected_amount_minor)||link.currency!=='SAR')identityFailure('REFUND_LINK_AMOUNT_MISMATCH');
  if(invoice.amountMinor!==Number(tx.expected_amount_minor)||invoice.currency!=='SAR')identityFailure('REFUND_INVOICE_AMOUNT_MISMATCH');
  if(!invoice.paymentIds.includes(tx.provider_payment_id))identityFailure('REFUND_PAYMENT_INVOICE_MISMATCH');
  const payment=await client.getPayment(tx.provider_payment_id);
  if(payment.id!==tx.provider_payment_id)identityFailure('REFUND_PAYMENT_ID_MISMATCH');
  if(payment.currency!=='SAR'||payment.amountMinor!==Number(tx.amount_minor))identityFailure('REFUND_PAYMENT_AMOUNT_MISMATCH');
  if(!['SUCCEEDED','SETTLED','PARTIALLY_REFUNDED','REFUNDED'].includes(payment.status))identityFailure('REFUND_PAYMENT_STATUS_MISMATCH');
  if(Number(tx.captured_minor)!==payment.amountMinor||payment.refundedMinor<Number(tx.refunded_minor))identityFailure('REFUND_LEDGER_MISMATCH');
  return payment;
}
function locks(tx:TransactionRow) {
  const db=accountDb();
  return [db.prepare('SELECT p.id FROM player_accounts p JOIN subscription_orders o ON o.account_id=p.id WHERE o.id=? FOR UPDATE OF p').bind(tx.order_id),
    db.prepare('SELECT id FROM payment_attempts WHERE id=? FOR UPDATE').bind(tx.attempt_id),
    db.prepare('SELECT id FROM payment_transactions WHERE id=? FOR UPDATE').bind(tx.id)];
}
function errorCode(error:unknown) {return error instanceof ProviderError ? error.code : error instanceof AccountError ? 'PAYMENT_CONFIGURATION' : 'REFUND_OPERATION_FAILED';}

/** All ledger changes and lease releases share one transaction; an expired worker cannot commit. */
async function finish(tx:TransactionRow,row:RefundRow,token:string,actorId:string,status:RefundStatus,code:string|null,payment?:ProviderPayment,providerRefundId?:string|null) {
  const db=accountDb(),now=Date.now();
  const owned=`EXISTS(SELECT 1 FROM payment_refund_requests r JOIN payment_attempts a ON a.id=? WHERE r.id=? AND r.lease_token=? AND a.lease_token=? AND r.lease_expires_at>? AND a.lease_expires_at>?)`;
  const own=[tx.attempt_id,row.id,token,token,now,now] as const;
  const statements=[...locks(tx)];
  if(payment)statements.push(db.prepare(`UPDATE payment_transactions SET refunded_minor=GREATEST(refunded_minor,?),
    provider_status=CASE WHEN GREATEST(refunded_minor,?)=amount_minor THEN 'REFUNDED' WHEN GREATEST(refunded_minor,?)>0 THEN 'PARTIALLY_REFUNDED' ELSE ? END,
    verified_at=GREATEST(verified_at,?),updated_at=GREATEST(updated_at,?) WHERE id=? AND ${owned}`)
    .bind(payment.refundedMinor,payment.refundedMinor,payment.refundedMinor,payment.status,now,now,tx.id,...own));
  statements.push(db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,?,?,?,? WHERE ${owned}`)
    .bind(crypto.randomUUID(),actorId,'payment.refund.'+status,row.id,JSON.stringify({transactionId:tx.id,amountMinor:row.amount_minor,code}),now,...own));
  // Keep access unchanged: refund entitlement review is an explicit, independent owner decision.
  statements.push(db.prepare(`UPDATE payment_refund_requests SET status=?,provider_refund_id=COALESCE(?,provider_refund_id),last_error_code=?,
    completed_at=CASE WHEN ?='succeeded' THEN ? ELSE completed_at END,next_reconcile_at=CASE WHEN ? IN ('unknown','review') THEN ? ELSE NULL END,
    updated_at=?,lease_token=NULL,lease_expires_at=NULL WHERE id=? AND ${owned} RETURNING *`)
    .bind(status,providerRefundId??null,code,status,now,status,now+60_000,now,row.id,...own));
  statements.push(db.prepare(`UPDATE payment_attempts SET lease_token=NULL,lease_expires_at=NULL,updated_at=GREATEST(updated_at,?)
    WHERE id=? AND lease_token=? AND EXISTS(SELECT 1 FROM payment_refund_requests WHERE id=? AND lease_token IS NULL)`)
    .bind(now,tx.attempt_id,token,row.id));
  const output=await db.batch(statements),updated=output[output.length-2].results[0] as unknown as RefundRow|undefined;
  return result(updated??await refundRow(row.id)??row);
}

/** Positive evidence only. A matching amount or a redirect alone never confirms a refund. */
export function matchRefundEvidence(row:Pick<RefundRow,'id'|'amount_minor'|'provider_refund_id'|'provider_refunded_before_minor'>,payment:ProviderPayment,beforeIds?:Set<string>):string|null {
  const expected=Number(row.amount_minor),before=Number(row.provider_refunded_before_minor);
  if(payment.refundedMinor<before+expected)return null;
  const exact=payment.refunds.filter(refund=>refund.amountMinor===expected&&(row.provider_refund_id ? refund.id===row.provider_refund_id : refund.note?.includes(refundMarker(row.id))));
  if(exact.length===1)return exact[0].id;
  if(exact.length>1)return null;
  // A direct successful response can prove the only new refund even when the provider omits notes.
  if(beforeIds&&payment.refundedMinor===before+expected) {
    const added=payment.refunds.filter(refund=>!beforeIds.has(refund.id));
    if(added.length===1&&added[0].amountMinor===expected)return added[0].id;
  }
  return null;
}

export async function refundPayment(actor:Principal,body:Record<string,unknown>):Promise<RefundResult> {
  await requirePaymentOwner(actor);
  const transactionId=paymentId(body.transactionId),key=paymentKey(body.idempotencyKey),note=paymentText(body.note,450,2),amount=body.amountMinor;
  if(!Number.isSafeInteger(amount)||Number(amount)<=0||Number(amount)>2_147_483_647)throw new AccountError(400,'أدخل مبلغ الاسترداد بالهللة بشكل صحيح.');
  const reason=body.reason as ProviderRefundReason;
  if(!['REQUESTED_BY_CUSTOMER','DUPLICATE','FRAUDULENT','OTHER'].includes(reason))throw new AccountError(400,'اختر سبب الاسترداد.');
  const tx=await transactionRow(transactionId);if(!tx)throw new AccountError(404,'عملية الدفع غير موجودة.');
  const hash=await sha256Hex(JSON.stringify({transactionId,amountMinor:amount,reason,note})),db=accountDb();
  const prior=await db.prepare('SELECT * FROM payment_refund_requests WHERE gateway_id=? AND idempotency_key=?').bind(tx.gateway_id,key).first<RefundRow>();
  if(prior){if(prior.request_sha256!==hash)throw new AccountError(409,'مفتاح الطلب مستخدم لعملية مختلفة.');return result(prior);}
  const id=crypto.randomUUID(),token=crypto.randomUUID(),now=Date.now(),expires=now+LEASE_MS;
  await db.batch([...locks(tx),
    db.prepare(`UPDATE payment_attempts SET lease_token=?,lease_expires_at=? WHERE id=? AND (lease_token IS NULL OR lease_expires_at<=?)
      AND NOT EXISTS(SELECT 1 FROM payment_refund_requests WHERE transaction_id=? AND status IN ${OPEN})`)
      .bind(token,expires,tx.attempt_id,now,tx.id),
    db.prepare(`INSERT INTO payment_refund_requests(id,gateway_id,transaction_id,idempotency_key,request_sha256,amount_minor,reason,note,requested_by,
      provider_refunded_before_minor,lease_token,lease_expires_at,requested_at,updated_at)
      SELECT ?,gateway_id,id,?,?,?,?,?,?,refunded_minor,?,?,?,? FROM payment_transactions WHERE id=? AND currency='SAR'
      AND ?<=captured_minor-refunded_minor AND EXISTS(SELECT 1 FROM payment_attempts WHERE id=? AND lease_token=?)
      ON CONFLICT DO NOTHING`).bind(id,key,hash,amount as number,reason,note,actor.id,token,expires,now,now,tx.id,amount as number,tx.attempt_id,token),
    db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM payment_refund_requests WHERE id=? AND lease_token=?)`)
      .bind(crypto.randomUUID(),actor.id,'payment.refund.requested',id,JSON.stringify({transactionId,amountMinor:amount,reason}),now,id,token),
    db.prepare(`UPDATE payment_attempts SET lease_token=NULL,lease_expires_at=NULL WHERE id=? AND lease_token=?
      AND NOT EXISTS(SELECT 1 FROM payment_refund_requests WHERE id=?)`).bind(tx.attempt_id,token,id),
  ]);
  const row=await refundRow(id);
  if(!row){const duplicate=await db.prepare('SELECT * FROM payment_refund_requests WHERE gateway_id=? AND idempotency_key=?').bind(tx.gateway_id,key).first<RefundRow>();
    if(duplicate&&duplicate.request_sha256===hash)return result(duplicate);
    throw new AccountError(409,'توجد عملية قيد التحقق أو أن المبلغ يتجاوز الرصيد القابل للاسترداد. حدّث السجل أولًا.');}
  let submitted=false,latestPayment:ProviderPayment|undefined;
  try {
    const gateway=await getGatewayById(tx.gateway_id);if(!gateway)throw new AccountError(409,'إعداد بوابة الدفع غير موجود.');
    const client=await verifiedGatewayClient(gateway),payment=await verifiedPayment(client,gateway,tx);
    latestPayment=payment;
    if(payment.refundedMinor+Number(amount)>payment.amountMinor)throw new ProviderError('REFUND_EXCEEDS_REMAINING',409);
    const start=Date.now();
    const update=await db.prepare(`UPDATE payment_refund_requests SET status='submitting',provider_refunded_before_minor=?,updated_at=?
      WHERE id=? AND status='requested' AND lease_token=? AND lease_expires_at>? AND EXISTS(SELECT 1 FROM payment_attempts WHERE id=? AND lease_token=? AND lease_expires_at>?) RETURNING id`)
      .bind(payment.refundedMinor,start,id,token,start,tx.attempt_id,token,start).first();
    if(!update)throw new AccountError(409,'تجري مراجعة العملية الآن. حدّث السجل.');
    row.provider_refunded_before_minor=payment.refundedMinor;
    submitted=true;
    const refunded=await client.refundPayment(tx.provider_payment_id,{amountMinor:Number(amount),reason,note:note+' '+refundMarker(id)});
    if(refunded.id!==payment.id||refunded.amountMinor!==payment.amountMinor||refunded.currency!=='SAR')identityFailure();
    const providerId=matchRefundEvidence(row,refunded,new Set(payment.refunds.map(refund=>refund.id)));
    return await finish(tx,row,token,actor.id,providerId?'succeeded':'review',providerId?null:'REFUND_EVIDENCE_AMBIGUOUS',refunded,providerId);
  } catch(error) {
    // Once submission begins, unknown responses are never retried as another financial request.
    const knownRejection=submitted&&error instanceof ProviderError&&!error.uncertain&&error.status>=400&&error.status<500&&error.code!=='REFUND_IDENTITY_MISMATCH';
    return finish(tx,row,token,actor.id,submitted&&!knownRejection?'unknown':'failed',errorCode(error),latestPayment);
  }
}

export async function reconcileRefund(actor:Principal,refundId:string):Promise<RefundResult> {
  await requirePaymentOwner(actor);
  const row=await refundRow(paymentId(refundId));if(!row)throw new AccountError(404,'طلب الاسترداد غير موجود.');
  if(['succeeded','failed','cancelled'].includes(row.status))return result(row);
  const tx=await transactionRow(row.transaction_id);if(!tx)throw new AccountError(404,'عملية الدفع غير موجودة.');
  const db=accountDb(),token=crypto.randomUUID(),now=Date.now();
  const outputs=await db.batch([...locks(tx),
    db.prepare(`UPDATE payment_attempts SET lease_token=?,lease_expires_at=? WHERE id=? AND (lease_token IS NULL OR lease_expires_at<=?)
      AND EXISTS(SELECT 1 FROM payment_refund_requests WHERE id=? AND status IN ${OPEN} AND (lease_token IS NULL OR lease_expires_at<=?))`)
      .bind(token,now+LEASE_MS,tx.attempt_id,now,row.id,now),
    db.prepare(`UPDATE payment_refund_requests SET lease_token=?,lease_expires_at=? WHERE id=? AND status IN ${OPEN}
      AND (lease_token IS NULL OR lease_expires_at<=?) AND EXISTS(SELECT 1 FROM payment_attempts WHERE id=? AND lease_token=?) RETURNING *`)
      .bind(token,now+LEASE_MS,row.id,now,tx.attempt_id,token),
  ]);
  const claimed=outputs[outputs.length-1].results[0] as unknown as RefundRow|undefined;
  if(!claimed)throw new AccountError(409,'تجري مراجعة عملية الدفع أو الاسترداد الآن. حاول بعد قليل.');
  if(claimed.status==='requested')return finish(tx,claimed,token,actor.id,'failed','REFUND_NOT_SUBMITTED');
  try {
    const gateway=await getGatewayById(tx.gateway_id);if(!gateway)throw new AccountError(409,'إعداد بوابة الدفع غير موجود.');
    const client=await verifiedGatewayClient(gateway),payment=await verifiedPayment(client,gateway,tx);
    const providerId=matchRefundEvidence(claimed,payment);
    return finish(tx,claimed,token,actor.id,providerId?'succeeded':'review',providerId?null:'REFUND_EVIDENCE_AMBIGUOUS',payment,providerId);
  } catch(error) {return finish(tx,claimed,token,actor.id,'unknown',errorCode(error));}
}

export async function reviewRefundEntitlement(actor:Principal,body:Record<string,unknown>):Promise<RefundResult> {
  await requirePaymentOwner(actor);
  const id=paymentId(body.refundId),note=paymentText(body.note,500,2);
  if(body.entitlementAction!=='keep')throw new AccountError(400,'المتاح هنا هو الإقرار بالإبقاء على الاشتراك. عدّل الاشتراك من إدارة المستخدم عند الحاجة.');
  const row=await refundRow(id);if(!row)throw new AccountError(404,'طلب الاسترداد غير موجود.');
  if(row.status!=='succeeded')throw new AccountError(409,'تحقق من نجاح الاسترداد أولًا.');
  const db=accountDb(),now=Date.now();
  await db.batch([db.prepare('SELECT id FROM payment_refund_requests WHERE id=? FOR UPDATE').bind(id),
    db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM payment_refund_requests WHERE id=? AND status='succeeded' AND entitlement_action='review')`)
      .bind(crypto.randomUUID(),actor.id,'payment.refund.entitlement.keep',id,JSON.stringify({note}),now,id),
    db.prepare(`UPDATE payment_refund_requests SET entitlement_action='keep',entitlement_reviewed_by=?,entitlement_reviewed_at=?,updated_at=?
      WHERE id=? AND status='succeeded' AND entitlement_action='review'`).bind(actor.id,now,now,id),
  ]);
  return {refundId:id,status:'succeeded',message:'حُفظ قرار الإبقاء على الاشتراك في سجل المراجعة.'};
}
