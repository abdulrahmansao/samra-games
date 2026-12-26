import { AccountError, accountDb } from '@/lib/accounts';
import type { PaymentAttemptStatus } from '@/lib/payment-types';
import type { D1PreparedStatement } from './d1';
import { getAttempt, getGatewayById, paymentId, paymentMessage, verifiedGatewayClient, type AttemptRow, type GatewayRow } from './payment-store';
import { ProviderError, type ProviderInvoice, type ProviderLink, type ProviderPayment } from './streampay-client';

const LEASE_MS = 180_000;
const MAX_INVOICES = 12;
const MAX_PAYMENTS = 24;
const CAPTURED = new Set(['SUCCEEDED', 'SETTLED', 'PARTIALLY_REFUNDED', 'REFUNDED']);
// Stream's manual mark-paid action can also produce SUCCEEDED. Its generic CARD,
// CASH, BANK_TRANSFER and QURRAH methods are not evidence of an online capture.
const ONLINE_METHODS = new Set(['MADA', 'MASTERCARD', 'VISA', 'APPLE_PAY', 'SAMSUNG_PAY', 'AMEX', 'PGW_CARD_UNSPECIFIED']);
type VerifiedPayment = { invoice: ProviderInvoice; payment: ProviderPayment; capturedMinor: number };
export interface ReconcileResult { status: PaymentAttemptStatus; message: string; verified: boolean; retry: boolean }

class PaymentReview extends Error {
  constructor(readonly code: string) { super(code); }
}
function requireMatch(condition: boolean, code: string): asserts condition {
  if (!condition) throw new PaymentReview(code);
}

/** Redirect and webhook identifiers are only lookup hints, never proof of payment. */
export function validatePaymentLink(attempt: AttemptRow, gateway: GatewayRow, link: ProviderLink) {
  requireMatch(!attempt.provider_link_id || link.id === attempt.provider_link_id, 'LINK_ID_MISMATCH');
  requireMatch(link.organizationId === gateway.organization_id, 'LINK_ORGANIZATION_MISMATCH');
  // Link responses may omit branch_id. Enforce configured scope on the invoice,
  // and reject a conflicting link branch whenever the provider includes it.
  requireMatch(!gateway.branch_id || !link.branchId || link.branchId === gateway.branch_id, 'LINK_BRANCH_MISMATCH');
  requireMatch(Boolean(attempt.provider_consumer_id) && link.consumerId === attempt.provider_consumer_id, 'LINK_CONSUMER_MISMATCH');
  requireMatch(link.metadata.attempt_id === attempt.id && link.metadata.order_id === attempt.order_id, 'LINK_METADATA_MISMATCH');
  requireMatch(link.currency === 'SAR' && link.amountMinor === Number(attempt.expected_amount_minor), 'LINK_AMOUNT_MISMATCH');
  requireMatch(link.maxNumberOfPayments === 1, 'LINK_REUSE_NOT_ALLOWED');
}
export function validatePaymentInvoice(attempt: AttemptRow, gateway: GatewayRow, link: ProviderLink, invoice: ProviderInvoice) {
  requireMatch(invoice.linkId === link.id, 'INVOICE_LINK_MISMATCH');
  requireMatch(invoice.organizationId === gateway.organization_id, 'INVOICE_ORGANIZATION_MISMATCH');
  requireMatch(invoice.consumerId === attempt.provider_consumer_id, 'INVOICE_CONSUMER_MISMATCH');
  // An omitted link branch is not evidence of a different invoice branch.
  // Every known branch must match, alongside organization, consumer and link.
  requireMatch(!gateway.branch_id || invoice.branchId === gateway.branch_id, 'INVOICE_BRANCH_MISMATCH');
  requireMatch(!link.branchId || invoice.branchId === link.branchId, 'INVOICE_BRANCH_MISMATCH');
  requireMatch(invoice.currency === 'SAR' && invoice.amountMinor === Number(attempt.expected_amount_minor), 'INVOICE_AMOUNT_MISMATCH');
}
export function verifiedCaptureMinor(payment: ProviderPayment): number {
  if (!CAPTURED.has(payment.status)) return 0;
  if (!payment.method || !ONLINE_METHODS.has(payment.method)) return 0;
  return payment.amountMinor;
}

function transactionStatement(attempt: AttemptRow, token: string, item: VerifiedPayment, now: number): D1PreparedStatement {
  const { payment, invoice, capturedMinor } = item;
  return accountDb().prepare(`INSERT INTO payment_transactions
    (id,gateway_id,attempt_id,provider_payment_id,provider_invoice_id,provider_status,invoice_status,
      amount_minor,captured_minor,refunded_minor,currency,payment_method,paid_at,verified_at,created_at,updated_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,'SAR',?11,?12,?13,?13,?13
    WHERE EXISTS(SELECT 1 FROM payment_attempts WHERE id=?3 AND lease_token=?14 AND lease_expires_at>?13)
    ON CONFLICT(gateway_id,provider_payment_id) DO UPDATE SET
      provider_status=CASE
        WHEN GREATEST(payment_transactions.refunded_minor,excluded.refunded_minor)>0
          AND GREATEST(payment_transactions.refunded_minor,excluded.refunded_minor)=GREATEST(payment_transactions.captured_minor,excluded.captured_minor) THEN 'REFUNDED'
        WHEN GREATEST(payment_transactions.refunded_minor,excluded.refunded_minor)>0 THEN 'PARTIALLY_REFUNDED'
        WHEN payment_transactions.captured_minor>0 AND excluded.captured_minor=0 THEN payment_transactions.provider_status ELSE excluded.provider_status END,
      invoice_status=excluded.invoice_status,
      captured_minor=GREATEST(payment_transactions.captured_minor,excluded.captured_minor),
      refunded_minor=GREATEST(payment_transactions.refunded_minor,excluded.refunded_minor),
      payment_method=excluded.payment_method,paid_at=COALESCE(payment_transactions.paid_at,excluded.paid_at),
      verified_at=excluded.verified_at,updated_at=excluded.updated_at
    WHERE payment_transactions.attempt_id=excluded.attempt_id
      AND payment_transactions.provider_invoice_id=excluded.provider_invoice_id
      AND payment_transactions.amount_minor=excluded.amount_minor
      AND payment_transactions.verified_at<=excluded.verified_at`)
    .bind(crypto.randomUUID(), attempt.gateway_id, attempt.id, payment.id, invoice.id,
      payment.status, invoice.status, payment.amountMinor, capturedMinor,
      capturedMinor ? payment.refundedMinor : 0, payment.method, payment.paidAt, now, token);
}

async function finishSnapshot(attempt: AttemptRow, gateway: GatewayRow, link: ProviderLink, token: string,
  verified: VerifiedPayment[], now: number): Promise<ReconcileResult> {
  const db = accountDb();
  const account = await db.prepare('SELECT account_id FROM subscription_orders WHERE id=?').bind(attempt.order_id).first<{ account_id: string }>();
  if (!account) throw new PaymentReview('ORDER_MISSING');
  const decision = 'streampay:' + attempt.id;
  const hasCompletedCapture = link.amountCollectedMinor === Number(attempt.expected_amount_minor)
    && verified.some(({ invoice, capturedMinor }) => capturedMinor > 0 && invoice.status === 'COMPLETED'
    && invoice.paidMinor === Number(attempt.expected_amount_minor) && invoice.remainingMinor === 0);
  const manualCapture = verified.some(({ payment, capturedMinor }) => CAPTURED.has(payment.status) && capturedMinor === 0);
  const overCollected = link.amountCollectedMinor !== null && link.amountCollectedMinor > Number(attempt.expected_amount_minor);
  // The lease is checked again in EVERY write. A delayed worker cannot commit
  // after another reconcile/refund has taken the attempt lease.
  const locked = `a.id=?1 AND a.lease_token=?2 AND a.lease_expires_at>?3`;
  const financial = `COALESCE((SELECT SUM(t.captured_minor) FROM payment_transactions t WHERE t.attempt_id=a.id),0)=a.expected_amount_minor
    AND (SELECT COUNT(*) FROM payment_transactions t WHERE t.attempt_id=a.id AND t.captured_minor>0)=1
    AND NOT EXISTS(SELECT 1 FROM payment_transactions t WHERE t.attempt_id=a.id AND t.refunded_minor>0)
    AND NOT EXISTS(SELECT 1 FROM payment_refund_requests r JOIN payment_transactions t ON t.id=r.transaction_id
      WHERE t.attempt_id=a.id AND r.status IN ('requested','submitting','unknown','succeeded','review'))`;
  const statements: D1PreparedStatement[] = [
    db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(account.account_id),
    db.prepare('SELECT id FROM payment_attempts WHERE id=? FOR UPDATE').bind(attempt.id),
    ...verified.map(item => transactionStatement(attempt, token, item, now)),
    db.prepare(`UPDATE subscription_orders o SET status='active',activated_at=?3,updated_at=?3,
      decision_id=?4,decision_by=NULL,reason='دفع إلكتروني مؤكد عبر StreamPay'
      FROM payment_attempts a JOIN payment_gateway_settings g ON g.id=a.gateway_id
      WHERE ${locked} AND a.order_id=o.id AND o.status='pending'
        AND g.environment='live' AND o.total_minor=a.expected_amount_minor AND o.currency='SAR'
        AND o.plan_id<>'trial12h' AND o.duration_minutes>0
        AND NOT EXISTS(SELECT 1 FROM subscription_plans p WHERE p.id=o.plan_id AND p.is_trial=1)
        AND EXISTS(SELECT 1 FROM player_accounts p WHERE p.id=o.account_id AND p.status='active')
        AND ?5=1 AND ?6=0 AND ${financial}`)
      .bind(attempt.id, token, now, decision, hasCompletedCapture ? 1 : 0, manualCapture ? 1 : 0),
    db.prepare(`INSERT INTO subscription_account_grants(id,account_id,order_id,idempotency_key,kind,starts_at,expires_at,created_at)
      SELECT 'order:'||o.id,o.account_id,o.id,'order:'||o.id,'order',?3,
        GREATEST(?3::bigint,COALESCE((SELECT MAX(g.expires_at) FROM subscription_account_grants g
          WHERE g.account_id=o.account_id AND g.revoked_at IS NULL),0),
          COALESCE((SELECT t.expires_at FROM subscription_account_trials t WHERE t.account_id=o.account_id AND t.revoked_at IS NULL),0))
          +o.duration_minutes::bigint*60000,?3
      FROM subscription_orders o JOIN payment_attempts a ON a.order_id=o.id
      WHERE ${locked} AND o.status='active' AND o.decision_id=?4 AND o.activated_at=?3
        AND ?5=1 AND ?6=0 AND ${financial}
      ON CONFLICT(order_id) DO NOTHING`).bind(attempt.id, token, now, decision, hasCompletedCapture ? 1 : 0, manualCapture ? 1 : 0),
    db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
      SELECT ?4,o.account_id,'paymentVerified',o.id,?5,?3 FROM subscription_orders o JOIN payment_attempts a ON a.order_id=o.id
      WHERE ${locked} AND o.status='active' AND o.decision_id=?6 AND o.activated_at=?3
      ON CONFLICT(id) DO NOTHING`).bind(attempt.id, token, now, decision, JSON.stringify({ attemptId: attempt.id, environment: gateway.environment }), decision),
    db.prepare(`UPDATE payment_attempts a SET status=CASE
        WHEN ?4=1 AND ?5=0 AND ${financial}
          AND (g.environment='test' OR (o.status='active' AND o.decision_id=?6)) THEN 'paid'
        WHEN ?8=1 OR ?5=1 OR (NOT (${financial}) AND EXISTS(SELECT 1 FROM payment_transactions t WHERE t.attempt_id=a.id AND (t.captured_minor>0 OR t.refunded_minor>0)))
          OR (?4=1 AND g.environment='live' AND (o.status<>'active' OR o.decision_id IS DISTINCT FROM ?6))
          OR a.status IN ('review','paid') THEN 'review'
        WHEN EXISTS(SELECT 1 FROM payment_transactions t WHERE t.attempt_id=a.id AND t.captured_minor>0) THEN 'unknown' ELSE 'pending' END,
      review_reason=CASE WHEN ?8=1 THEN 'LINK_OVER_CAPTURED' WHEN ?5=1 THEN 'MANUAL_OR_UNSUPPORTED_PAYMENT_METHOD'
        WHEN NOT (${financial}) AND EXISTS(SELECT 1 FROM payment_transactions t WHERE t.attempt_id=a.id AND (t.captured_minor>0 OR t.refunded_minor>0)) THEN 'CAPTURE_OR_REFUND_REQUIRES_REVIEW'
        WHEN ?4=1 AND g.environment='live' AND (o.status<>'active' OR o.decision_id IS DISTINCT FROM ?6) THEN 'ORDER_REQUIRES_REVIEW'
        WHEN a.status='paid' AND ?4=0 THEN 'PAID_SNAPSHOT_INCONSISTENT'
        WHEN a.status='review' AND ?4=0 THEN a.review_reason ELSE NULL END,
      provider_link_status=?7,link_closed_at=CASE WHEN ?7<>'ACTIVE' THEN COALESCE(a.link_closed_at,?3) ELSE a.link_closed_at END,
      last_verified_at=?3,last_error_code=NULL,updated_at=?3,
      next_reconcile_at=CASE WHEN ?4=1 AND ?5=0 AND ${financial} THEN NULL ELSE ?3::bigint+5000 END,
      lease_token=NULL,lease_expires_at=NULL
      FROM subscription_orders o,payment_gateway_settings g
      WHERE ${locked} AND o.id=a.order_id AND g.id=a.gateway_id`)
      .bind(attempt.id, token, now, hasCompletedCapture ? 1 : 0, manualCapture ? 1 : 0, decision, link.status, overCollected ? 1 : 0),
  ];
  // A verified Apple Pay capture is evidence; a checkbox is not.
  if (gateway.environment === 'live' && verified.some(item => item.payment.method === 'APPLE_PAY' && item.capturedMinor > 0)) {
    statements.push(db.prepare(`UPDATE payment_gateway_settings SET apple_pay_verified_at=COALESCE(apple_pay_verified_at,?2)
      WHERE id=?1 AND EXISTS(SELECT 1 FROM payment_transactions WHERE attempt_id=?3 AND payment_method='APPLE_PAY'
        AND captured_minor>0 AND verified_at=?2)`).bind(gateway.id, now, attempt.id));
  }
  await db.batch(statements);
  const fresh = await getAttempt(attempt.id);
  if (!fresh || Number(fresh.last_verified_at) !== now) return { status: fresh?.status ?? attempt.status, message: 'توجد عملية تحقق أخرى. أعد التحديث بعد قليل.', verified: false, retry: true };
  return { status: fresh.status, message: paymentMessage(fresh.status, gateway.environment, fresh.status === 'paid' && gateway.environment === 'live'), verified: true, retry: fresh.status === 'pending' || fresh.status === 'unknown' };
}

/** Server-only. Caller must authenticate ownership/admin authority before invoking. */
export async function reconcileAttempt(attemptId: string, hints: { invoiceId?: string; paymentId?: string } = {}, now = Date.now()): Promise<ReconcileResult> {
  const id = paymentId(attemptId);
  if (hints.invoiceId) paymentId(hints.invoiceId);
  if (hints.paymentId) paymentId(hints.paymentId);
  const db = accountDb(), token = crypto.randomUUID();
  const before = await getAttempt(id);
  if (!before) throw new AccountError(404, 'عملية الدفع غير موجودة.');
  if (!before.provider_link_id && ['failed', 'cancelled', 'expired'].includes(before.status)) {
    return { status: before.status, message: 'العملية مغلقة دون رابط دفع.', verified: true, retry: false };
  }
  const attempt = await db.prepare(`UPDATE payment_attempts SET lease_token=?,lease_expires_at=?
    WHERE id=? AND (lease_token IS NULL OR lease_expires_at<=?) RETURNING *`)
    .bind(token, now + LEASE_MS, id, now).first<AttemptRow>();
  if (!attempt) {
    const current = await getAttempt(id);
    if (!current) throw new AccountError(404, 'عملية الدفع غير موجودة.');
    return { status: current.status, message: 'جارٍ التحقق من العملية. انتظر قليلًا.', verified: false, retry: true };
  }
  try {
    const gateway = await getGatewayById(attempt.gateway_id);
    if (!gateway) throw new PaymentReview('GATEWAY_MISSING');
    const client = await verifiedGatewayClient(gateway);
    let link: ProviderLink;
    if (!attempt.provider_link_id) {
      const found = await client.findPaymentLinksByAttempt(attempt.id, attempt.provider_product_id ?? undefined);
      requireMatch(found.complete, 'LINK_DISCOVERY_INCOMPLETE');
      if (!found.links.length) {
        await db.prepare(`UPDATE payment_attempts SET status='unknown',last_error_code='LINK_NOT_YET_RESOLVED',
          next_reconcile_at=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL WHERE id=? AND lease_token=?`)
          .bind(now + 60_000, now, id, token).run();
        return { status: 'unknown', message: 'لم يتأكد إنشاء رابط الدفع بعد. لا تنشئ دفعة جديدة.', verified: false, retry: true };
      }
      requireMatch(found.links.length === 1, 'MULTIPLE_PAYMENT_LINKS');
      link = found.links[0];
      validatePaymentLink(attempt, gateway, link);
      await db.prepare(`UPDATE payment_attempts SET provider_link_id=?,checkout_url=?,provider_link_status=?,
        expires_at=COALESCE(expires_at,?),updated_at=? WHERE id=? AND lease_token=? AND lease_expires_at>?`)
        .bind(link.id, link.url, link.status, link.expiresAt, now, id, token, now).run();
      attempt.provider_link_id = link.id;
    } else link = await client.getPaymentLink(attempt.provider_link_id);
    validatePaymentLink(attempt, gateway, link);
    const known = await db.prepare('SELECT DISTINCT provider_invoice_id FROM payment_transactions WHERE attempt_id=?').bind(id).all<{ provider_invoice_id: string }>();
    let invoiceIds = [...new Set([...known.results.map(row => row.provider_invoice_id), ...(hints.invoiceId ? [hints.invoiceId] : [])])];
    // The API has no documented link filter for invoices. A direct invoice hint
    // plus the current one-use link's collected total proves the complete amount;
    // scanning every unrelated invoice in a large merchant account does not.
    if (!invoiceIds.length || (link.amountCollectedMinor !== null && link.amountCollectedMinor > Number(attempt.expected_amount_minor))) {
      const discovered = await client.findInvoiceIdsByLink(link.id);
      invoiceIds = [...new Set([...invoiceIds, ...discovered.ids])];
      if (!invoiceIds.length && !discovered.complete) {
        await db.prepare(`UPDATE payment_attempts SET last_error_code='INVOICE_DISCOVERY_INCOMPLETE',
          next_reconcile_at=?,updated_at=?,lease_token=NULL,lease_expires_at=NULL WHERE id=? AND lease_token=?`)
          .bind(now + 60_000, now, id, token).run();
        return { status: attempt.status, message: 'بانتظار إشعار الدفع المؤكد. لا تعِد الدفع.', verified: false, retry: true };
      }
    }
    requireMatch(invoiceIds.length <= MAX_INVOICES, 'INVOICE_LIMIT_REQUIRES_REVIEW');
    const verified: VerifiedPayment[] = [], paymentsSeen = new Set<string>();
    for (const invoiceId of invoiceIds) {
      const invoice = await client.getInvoice(invoiceId);
      validatePaymentInvoice(attempt, gateway, link, invoice);
      requireMatch(paymentsSeen.size + invoice.paymentIds.length <= MAX_PAYMENTS, 'PAYMENT_LIMIT_REQUIRES_REVIEW');
      for (let offset = 0; offset < invoice.paymentIds.length; offset += 4) {
        const payments = await Promise.all(invoice.paymentIds.slice(offset, offset + 4).map(paymentId => client.getPayment(paymentId)));
        for (const payment of payments) {
          requireMatch(invoice.paymentIds.includes(payment.id), 'PAYMENT_INVOICE_MISMATCH');
          requireMatch(!paymentsSeen.has(payment.id), 'PAYMENT_MULTIPLE_INVOICES');
          requireMatch(payment.currency === 'SAR', 'PAYMENT_CURRENCY_MISMATCH');
          paymentsSeen.add(payment.id);
          verified.push({ invoice, payment, capturedMinor: verifiedCaptureMinor(payment) });
        }
      }
    }
    if (hints.paymentId) requireMatch(paymentsSeen.has(hints.paymentId), 'PAYMENT_HINT_NOT_IN_INVOICE');
    // Use actual completion time so expiry checks reject slow/expired workers.
    const completedAt = Math.max(now, Date.now());
    return await finishSnapshot(attempt, gateway, link, token, verified, completedAt);
  } catch (error) {
    const code = error instanceof PaymentReview ? error.code : error instanceof ProviderError ? error.code : 'RECONCILE_UNAVAILABLE';
    const review = error instanceof PaymentReview;
    await db.prepare(`UPDATE payment_attempts SET status=CASE WHEN ?1=1 THEN 'review' ELSE status END,
      review_reason=CASE WHEN ?1=1 THEN ?2 ELSE review_reason END,last_error_code=?2,next_reconcile_at=?3,
      updated_at=?4,lease_token=NULL,lease_expires_at=NULL WHERE id=?5 AND lease_token=?6`)
      .bind(review ? 1 : 0, code, now + 60_000, Math.max(now, Date.now()), id, token).run();
    if (review) return { status: 'review', message: 'تحتاج العملية إلى مراجعة الإدارة قبل التفعيل.', verified: false, retry: false };
    throw new AccountError(503, 'تعذّر تأكيد حالة الدفع الآن. لا تعِد الدفع؛ أعد التحقق بعد قليل.');
  }
}
