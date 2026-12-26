import { AccountError, accountDb, accountFailure, jsonResponse } from '@/lib/accounts';
import { getGatewayByEnvironment, getGatewayById, gatewayWebhookSecret, paymentEnvironment, paymentId, verifiedGatewayClient, UUID_PATTERN, type GatewayRow } from './payment-store';
import { ProviderError, sha256Hex, verifyWebhookSignature } from './streampay-client';
import { reconcileAttempt } from './payment-reconcile';

const BODY_LIMIT = 64 * 1024;
const EVENTS = new Set(['PAYMENT_SUCCEEDED', 'INVOICE_COMPLETED', 'PAYMENT_LINK_PAY_ATTEMPT_FAILED',
  'PAYMENT_FAILED', 'PAYMENT_CANCELED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_REFUNDED', 'PAYMENT_MARKED_AS_PAID']);
const FAILURE_EVENTS = new Set(['PAYMENT_LINK_PAY_ATTEMPT_FAILED', 'PAYMENT_FAILED', 'PAYMENT_CANCELED']);
interface EventSummary {
  eventType: string; entityType: string; entityId: string; linkId: string | null; invoiceId: string | null;
  paymentId: string | null; refundId: string | null; attemptId: string | null; eventAt: number | null;
}
interface EventRow {
  id: string; gateway_id: string; event_type: string; entity_type: string; entity_id: string;
  provider_link_id: string | null; provider_invoice_id: string | null; provider_payment_id: string | null;
  provider_refund_id: string | null; attempt_id: string | null; status: string; lease_token: string | null;
}
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function id(value: unknown): string | null { return typeof value === 'string' && UUID_PATTERN.test(value) ? value.toLowerCase() : null; }
/** Whitelisted references only. No card/customer data, signed body, URLs or secrets are stored. */
export function summarizeWebhook(value: unknown): EventSummary {
  const payload = object(value), data = object(payload.data), metadata = object(data.metadata);
  const eventType = payload.event_type, entityType = payload.entity_type, entityId = id(payload.entity_id);
  if (typeof eventType !== 'string' || !/^[A-Z_]{1,100}$/.test(eventType)
    || typeof entityType !== 'string' || !/^[A-Z_]{1,80}$/.test(entityType) || !entityId) {
    throw new AccountError(400, 'إشعار دفع غير صالح.');
  }
  let eventAt: number | null = null;
  if (typeof payload.timestamp === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/.test(payload.timestamp)) {
    const timestamp = /Z|[+-]\d\d:\d\d$/.test(payload.timestamp) ? payload.timestamp : payload.timestamp + 'Z';
    const parsed = Date.parse(timestamp);
    if (Number.isSafeInteger(parsed) && parsed > 0) eventAt = parsed;
  }
  return { eventType, entityType, entityId, eventAt,
    linkId: id(object(data.payment_link).id) ?? (entityType === 'PAYMENT_LINK' ? entityId : null),
    invoiceId: id(object(data.invoice).id) ?? (entityType === 'INVOICE' ? entityId : null),
    paymentId: id(object(data.payment).id) ?? (entityType === 'PAYMENT' ? entityId : null),
    refundId: id(object(data.refund).id) ?? (entityType === 'REFUND' ? entityId : null),
    attemptId: id(metadata.attempt_id),
  };
}
export async function readWebhookBody(request: Request): Promise<Uint8Array> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new AccountError(415, 'صيغة الإشعار غير صحيحة.');
  if (Number(request.headers.get('content-length')) > BODY_LIMIT) throw new AccountError(413, 'حجم الإشعار أكبر من المسموح.');
  const reader = request.body?.getReader();
  if (!reader) throw new AccountError(400, 'الإشعار فارغ.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_LIMIT) { await reader.cancel(); throw new AccountError(413, 'حجم الإشعار أكبر من المسموح.'); }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}

async function locateAttempt(event: EventRow, gateway: GatewayRow): Promise<string | null> {
  const db = accountDb();
  if (event.attempt_id) {
    const match = await db.prepare('SELECT id FROM payment_attempts WHERE id=? AND gateway_id=?').bind(event.attempt_id, gateway.id).first<{ id: string }>();
    if (match) return match.id;
  }
  if (event.provider_link_id) {
    const match = await db.prepare('SELECT id FROM payment_attempts WHERE gateway_id=? AND provider_link_id=?').bind(gateway.id, event.provider_link_id).first<{ id: string }>();
    if (match) return match.id;
  }
  if (event.provider_payment_id) {
    const match = await db.prepare('SELECT attempt_id FROM payment_transactions WHERE gateway_id=? AND provider_payment_id=?').bind(gateway.id, event.provider_payment_id).first<{ attempt_id: string }>();
    if (match) return match.attempt_id;
  }
  if (event.provider_invoice_id) {
    const client = await verifiedGatewayClient(gateway), invoice = await client.getInvoice(event.provider_invoice_id);
    if (invoice.organizationId !== gateway.organization_id || (gateway.branch_id && invoice.branchId !== gateway.branch_id)) {
      throw new ProviderError('WEBHOOK_ORGANIZATION_MISMATCH', 409);
    }
    const match = await db.prepare('SELECT id FROM payment_attempts WHERE gateway_id=? AND provider_link_id=?').bind(gateway.id, invoice.linkId).first<{ id: string }>();
    if (match) return match.id;
  }
  return null;
}

/** Safe to retry a verified inbox row: it only performs provider GETs and idempotent database writes. */
export async function retryWebhook(eventId: string, now = Date.now()): Promise<{ status: string; message: string }> {
  const db = accountDb(), token = crypto.randomUUID(), event = await db.prepare(`UPDATE payment_webhook_events
    SET status='processing',processing_count=processing_count+1,lease_token=?,lease_expires_at=?
    WHERE id=? AND status NOT IN ('processed','ignored') AND (lease_token IS NULL OR lease_expires_at<=?) RETURNING *`)
    .bind(token, now + 240_000, paymentId(eventId), now).first<EventRow>();
  if (!event) {
    const existing = await db.prepare('SELECT status FROM payment_webhook_events WHERE id=?').bind(eventId).first<{ status: string }>();
    if (!existing) throw new AccountError(404, 'الإشعار غير موجود.');
    return { status: existing.status, message: existing.status === 'processing' ? 'جارٍ التحقق من الإشعار.' : 'الإشعار محفوظ سابقًا.' };
  }
  try {
    if (!EVENTS.has(event.event_type)) {
      await db.prepare(`UPDATE payment_webhook_events SET status='ignored',processed_at=?,lease_token=NULL,lease_expires_at=NULL
        WHERE id=? AND lease_token=?`).bind(now, event.id, token).run();
      return { status: 'ignored', message: 'نوع الإشعار لا يغيّر حالة الاشتراك.' };
    }
    const gateway = await getGatewayById(event.gateway_id);
    if (!gateway) throw new ProviderError('WEBHOOK_GATEWAY_MISSING');
    const attemptId = await locateAttempt(event, gateway);
    if (!attemptId) throw new ProviderError('WEBHOOK_ATTEMPT_NOT_RESOLVED');
    await db.prepare('UPDATE payment_webhook_events SET attempt_id=? WHERE id=? AND lease_token=?')
      .bind(attemptId, event.id, token).run();
    const result = await reconcileAttempt(attemptId, {
      ...(event.provider_invoice_id ? { invoiceId: event.provider_invoice_id } : {}),
      ...(event.provider_payment_id ? { paymentId: event.provider_payment_id } : {}),
    }, now);
    // A failed card attempt does not close the reusable hosted link. For success
    // notifications, a not-yet-consistent provider snapshot must be retried.
    const needsRetry = result.retry && !(result.verified && FAILURE_EVENTS.has(event.event_type));
    const status = needsRetry ? 'retry' : result.status === 'review' ? 'review' : 'processed';
    await db.prepare(`UPDATE payment_webhook_events SET status=?,processed_at=?,next_retry_at=?,last_error_code=?,
      lease_token=NULL,lease_expires_at=NULL WHERE id=? AND lease_token=?`)
      .bind(status, status === 'processed' ? now : null, needsRetry ? now + 60_000 : null,
        needsRetry ? 'PROVIDER_STATE_PENDING' : result.status === 'review' ? 'PAYMENT_REQUIRES_REVIEW' : null, event.id, token).run();
    return { status, message: result.message };
  } catch (error) {
    const code = error instanceof ProviderError ? error.code : 'WEBHOOK_RETRY_REQUIRED';
    await db.prepare(`UPDATE payment_webhook_events SET status='retry',last_error_code=?,next_retry_at=?,
      lease_token=NULL,lease_expires_at=NULL WHERE id=? AND lease_token=?`)
      .bind(code, now + 60_000, event.id, token).run();
    return { status: 'retry', message: 'حُفظ الإشعار وسيحتاج إعادة تحقق.' };
  }
}

export async function processWebhook(request: Request): Promise<Response> {
  try {
    const environment = paymentEnvironment(new URL(request.url).searchParams.get('environment'));
    const gateway = await getGatewayByEnvironment(environment);
    if (!gateway) throw new AccountError(503, 'إعدادات الدفع غير متاحة.');
    const body = await readWebhookBody(request), now = Date.now(), signature = request.headers.get('x-webhook-signature');
    if (!await verifyWebhookSignature(await gatewayWebhookSecret(gateway), body, signature, now)) throw new AccountError(401, 'توقيع الإشعار غير صالح.');
    let parsed: unknown;
    try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
    catch { throw new AccountError(400, 'الإشعار غير صالح.'); }
    const summary = summarizeWebhook(parsed), hash = await sha256Hex(body);
    // The signature's delivery timestamp is checked, not the old business-event
    // timestamp. Retried events remain valid while replayed signatures expire.
    const timestamp = Number(/(?:^|,)\s*t=(\d+)/.exec(signature ?? '')?.[1]) * 1000;
    let attemptId: string | null = null;
    if (summary.attemptId) {
      const match = await accountDb().prepare('SELECT id FROM payment_attempts WHERE id=? AND gateway_id=?')
        .bind(summary.attemptId, gateway.id).first<{ id: string }>();
      attemptId = match?.id ?? null;
    }
    const event = await accountDb().prepare(`INSERT INTO payment_webhook_events
      (id,gateway_id,body_sha256,event_type,entity_type,entity_id,provider_link_id,provider_invoice_id,
        provider_payment_id,provider_refund_id,attempt_id,signature_at,event_at,received_at,last_received_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(gateway_id,body_sha256) DO UPDATE SET delivery_count=payment_webhook_events.delivery_count+1,
        last_received_at=excluded.last_received_at
      RETURNING id,status`).bind(crypto.randomUUID(), gateway.id, hash, summary.eventType, summary.entityType,
      summary.entityId, summary.linkId, summary.invoiceId, summary.paymentId, summary.refundId, attemptId,
      timestamp, summary.eventAt, now, now).first<{ id: string; status: string }>();
    if (!event) throw new AccountError(503, 'تعذّر حفظ الإشعار.');
    if (event.status === 'processed' || event.status === 'ignored') return jsonResponse({ received: true });
    const result = await retryWebhook(event.id, now);
    if (result.status === 'retry' || result.status === 'processing') return jsonResponse({ received: true, pending: true }, 503, { 'Retry-After': '60' });
    return jsonResponse({ received: true });
  } catch (error) { return accountFailure(error); }
}
