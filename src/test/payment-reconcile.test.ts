// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPostgresHarness, type PostgresHarness } from './postgres-harness';
import { Database } from '@/server/d1';
import { reconcileAttempt } from '@/server/payment-reconcile';
import { processWebhook, summarizeWebhook } from '@/server/payment-webhook';
import type { ProviderInvoice, ProviderLink, ProviderPayment } from '@/server/streampay-client';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), client: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock('@/server/payment-store', async importOriginal => ({ ...await importOriginal<object>(), verifiedGatewayClient: mocks.client }));
const NOW = 1_794_500_000_000;
const ids = {
  gateway: '10000000-0000-4000-8000-000000000001', organization: '10000000-0000-4000-8000-000000000002',
  branch: '10000000-0000-4000-8000-000000000003', consumer: '10000000-0000-4000-8000-000000000004',
  attempt: '10000000-0000-4000-8000-000000000005', link: '10000000-0000-4000-8000-000000000006',
  invoice: '10000000-0000-4000-8000-000000000007', payment: '10000000-0000-4000-8000-000000000008',
  other: '10000000-0000-4000-8000-000000000009', refund: '10000000-0000-4000-8000-000000000010',
};
let harness: PostgresHarness, link: ProviderLink, invoice: ProviderInvoice, payments: ProviderPayment[];
const db = new Database();
const provider = { getPaymentLink: vi.fn(), getInvoice: vi.fn(), getPayment: vi.fn(), findInvoiceIdsByLink: vi.fn(), findPaymentLinksByAttempt: vi.fn() };
const query = (sql: string) => db.prepare(sql).first<Record<string, unknown>>();
beforeAll(async () => {
  harness = await createPostgresHarness(); mocks.rpc.mockImplementation(harness.rpc);
  await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)')
    .bind('payment-member', 'لاعب الدفع', 'pay@example.test', new Date(NOW).toISOString(), new Date(NOW).toISOString()).run();
}, 60_000);
beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET', 'webhook-test-secret');
  vi.stubEnv('STREAMPAY_TEST_WEBHOOK_SECRET', 'sandbox-webhook-test-secret');
  await harness.pg.exec(`TRUNCATE payment_webhook_events,payment_refund_requests,payment_transactions,payment_attempts,
    payment_gateway_settings,subscription_account_grants,subscription_orders,subscription_audit CASCADE;
    UPDATE player_accounts SET status='active' WHERE id='payment-member';`);
  await db.prepare(`INSERT INTO payment_gateway_settings(id,environment,organization_id,connection_verified_at,updated_at)
    VALUES(?,'live',?,?,?)`).bind(ids.gateway, ids.organization, NOW, NOW).run();
  await db.prepare(`INSERT INTO subscription_orders(id,account_id,idempotency_key,plan_id,plan_name,duration_minutes,
    price_minor,total_minor,donation_minor,status,created_at,updated_at) VALUES('order-fixture','payment-member','order-fixture','day','يوم',1440,1000,1000,300,'pending',?,?)`)
    .bind(NOW, NOW).run();
  await db.prepare(`INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,
    status,provider_consumer_id,provider_link_id,checkout_url,created_at,updated_at)
    VALUES(?,?,'order-fixture','payment-fixture',?,1000,'ready',?,?,?, ?,?)`)
    .bind(ids.attempt, ids.gateway, 'a'.repeat(64), ids.consumer, ids.link, 'https://streampay.sa/s/fixture', NOW, NOW).run();
  link = { id: ids.link, url: 'https://streampay.sa/s/fixture', amountMinor: 1000, currency: 'SAR', status: 'COMPLETED',
    organizationId: ids.organization, consumerId: ids.consumer, branchId: ids.branch, expiresAt: null,
    amountCollectedMinor: 1000, maxNumberOfPayments: 1, metadata: { order_id: 'order-fixture', attempt_id: ids.attempt } };
  invoice = { id: ids.invoice, linkId: ids.link, organizationId: ids.organization, consumerId: ids.consumer,
    branchId: ids.branch, status: 'COMPLETED', amountMinor: 1000, paidMinor: 1000, remainingMinor: 0, currency: 'SAR', paymentIds: [ids.payment] };
  payments = [{ id: ids.payment, status: 'SUCCEEDED', amountMinor: 1000, refundedMinor: 0, currency: 'SAR', method: 'VISA', paidAt: NOW - 1000, refunds: [] }];
  for (const mock of Object.values(provider)) mock.mockReset();
  provider.getPaymentLink.mockImplementation(async () => structuredClone(link));
  provider.getInvoice.mockImplementation(async () => structuredClone(invoice));
  provider.getPayment.mockImplementation(async id => structuredClone(payments.find(item => item.id === id)));
  provider.findInvoiceIdsByLink.mockResolvedValue({ ids: [ids.invoice], complete: true });
  provider.findPaymentLinksByAttempt.mockImplementation(async () => ({ links: [structuredClone(link)], complete: true }));
  mocks.client.mockReset().mockResolvedValue(provider);
});
afterAll(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); await harness?.close(); });

describe('verified StreamPay capture and subscription atomicity', () => {
  it('accepts a branchless link whose invoice carries the default branch when no branch is configured', async () => {
    link.branchId = null;
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice }, NOW)).toMatchObject({ status: 'paid', verified: true });
    expect(await query('SELECT COUNT(*) AS n FROM subscription_account_grants')).toEqual({ n: 1 });
  });
  it('rejects a branchless link when the invoice branch differs from the configured branch', async () => {
    link.branchId = null;
    await db.prepare('UPDATE payment_gateway_settings SET branch_id=?').bind(ids.branch).run();
    invoice.branchId = ids.other;
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice }, NOW)).toMatchObject({ status: 'review', verified: false });
    expect(await query('SELECT COUNT(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('rejects an invoice on a different branch from a branch-scoped link', async () => {
    invoice.branchId = ids.other;
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice }, NOW)).toMatchObject({ status: 'review', verified: false });
    expect(await query('SELECT COUNT(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it.each([null, ids.branch])('recovers a completed payment when the link omits its branch (configured %s)', async branch => {
    link.branchId = null;
    await db.prepare('UPDATE payment_gateway_settings SET branch_id=?').bind(branch).run();
    await db.prepare("UPDATE payment_attempts SET status='review',review_reason='INVOICE_BRANCH_MISMATCH'").run();
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice })).toMatchObject({ status: 'paid' });
    expect(await query('SELECT starts_at,expires_at FROM subscription_account_grants')).toEqual({ starts_at: NOW, expires_at: NOW + 86_400_000 });
    await reconcileAttempt(ids.attempt);
    expect(await query('SELECT COUNT(*) AS n FROM subscription_account_grants')).toEqual({ n: 1 });
    expect(await query('SELECT review_reason,last_error_code FROM payment_attempts')).toEqual({ review_reason: null, last_error_code: null });
  });
  it.each(['configured branch', 'link branch', 'organization', 'consumer', 'link', 'amount'])('still rejects an invoice with a mismatched %s', async field => {
    link.branchId = field === 'link branch' ? ids.branch : null;
    if (field === 'configured branch') await db.prepare('UPDATE payment_gateway_settings SET branch_id=?').bind(ids.other).run();
    if (field === 'link branch') invoice.branchId = ids.other;
    if (field === 'organization') invoice.organizationId = ids.other;
    if (field === 'consumer') invoice.consumerId = ids.other;
    if (field === 'link') invoice.linkId = ids.other;
    if (field === 'amount') invoice.amountMinor = 900;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(provider.getPayment).not.toHaveBeenCalled();
    expect(await query('SELECT COUNT(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('grants the server-priced live order exactly once across repeated callbacks', async () => {
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice }, NOW)).toMatchObject({ status: 'paid', verified: true });
    expect(await query('SELECT status,decision_id FROM subscription_orders')).toEqual({ status: 'active', decision_id: 'streampay:' + ids.attempt });
    expect(await query('SELECT starts_at,expires_at FROM subscription_account_grants')).toEqual({ starts_at: NOW, expires_at: NOW + 86_400_000 });
    vi.spyOn(Date, 'now').mockReturnValue(NOW + 5000);
    expect(await reconcileAttempt(ids.attempt, {}, NOW + 5000)).toMatchObject({ status: 'paid' });
    expect(await query('SELECT COUNT(*) AS n,MAX(expires_at) AS expiry FROM subscription_account_grants')).toEqual({ n: 1, expiry: NOW + 86_400_000 });
    expect(await query('SELECT COUNT(*) AS n FROM subscription_audit')).toEqual({ n: 1 });
    expect(await query('SELECT captured_minor,refunded_minor FROM payment_transactions')).toEqual({ captured_minor: 1000, refunded_minor: 0 });
    expect(provider.findInvoiceIdsByLink).not.toHaveBeenCalled();
  });
  it('records sandbox success without activating real access', async () => {
    await db.prepare("UPDATE payment_gateway_settings SET environment='test'").run();
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'paid' });
    expect(await query('SELECT status FROM subscription_orders')).toEqual({ status: 'pending' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it.each(['CASH', 'CARD', 'BANK_TRANSFER', 'QURRAH', null])('does not confuse manual mark-paid (%s) with an online capture', async method => {
    payments[0].method = method;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT status FROM subscription_orders')).toEqual({ status: 'pending' });
    expect(await query('SELECT captured_minor FROM payment_transactions')).toEqual({ captured_minor: 0 });
  });
  it.each(['metadata', 'consumer', 'organization', 'branch', 'amount', 'reusable'])('rejects a mismatched %s link', async field => {
    if (field === 'metadata') link.metadata.order_id = 'another-order';
    if (field === 'consumer') link.consumerId = ids.other;
    if (field === 'organization') link.organizationId = ids.other;
    if (field === 'branch') await db.prepare('UPDATE payment_gateway_settings SET branch_id=?').bind(ids.other).run();
    if (field === 'amount') link.amountMinor = 900;
    if (field === 'reusable') link.maxNumberOfPayments = null;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT count(*) AS n FROM payment_transactions')).toEqual({ n: 0 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('rejects invoice/payment identifiers from a different purchase', async () => {
    invoice.linkId = ids.other;
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice, paymentId: ids.payment })).toMatchObject({ status: 'review' });
    expect(provider.getPayment).not.toHaveBeenCalled();
  });
  it('requires the actual payment to belong to the verified invoice', async () => {
    provider.getPayment.mockResolvedValue({ ...payments[0], id: ids.other });
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT count(*) AS n FROM payment_transactions')).toEqual({ n: 0 });
  });
  it('does not activate a partially refunded payment even though its invoice is still completed', async () => {
    payments[0].status = 'PARTIALLY_REFUNDED'; payments[0].refundedMinor = 200;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT captured_minor,refunded_minor FROM payment_transactions')).toEqual({ captured_minor: 1000, refunded_minor: 200 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('preserves refund totals and existing access for explicit admin entitlement review', async () => {
    await reconcileAttempt(ids.attempt);
    payments[0].status = 'REFUNDED'; payments[0].refundedMinor = 1000;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    payments[0].status = 'SUCCEEDED'; payments[0].refundedMinor = 0;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT refunded_minor,provider_status FROM payment_transactions')).toEqual({ refunded_minor: 1000, provider_status: 'REFUNDED' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants WHERE revoked_at IS NULL')).toEqual({ n: 1 });
  });
  it('records duplicate captures without issuing duplicate access', async () => {
    payments.push({ ...payments[0], id: ids.other }); invoice.paymentIds.push(ids.other);
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT SUM(captured_minor) AS total FROM payment_transactions')).toEqual({ total: 2000 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('does not overwrite a manual cancellation or suspended account', async () => {
    await db.prepare("UPDATE subscription_orders SET status='cancelled',decision_id='manual'").run();
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT status,decision_id FROM subscription_orders')).toEqual({ status: 'cancelled', decision_id: 'manual' });
    await db.prepare("UPDATE subscription_orders SET status='pending',decision_id=NULL").run();
    await db.prepare("UPDATE player_accounts SET status='suspended' WHERE id='payment-member'").run();
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('holds activation while the provider collected aggregate is not yet consistent', async () => {
    link.amountCollectedMinor = null;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'unknown', retry: true });
    expect(await query('SELECT next_reconcile_at FROM payment_attempts')).toEqual({ next_reconcile_at: NOW + 5000 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
    link.amountCollectedMinor = 1000;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'paid' });
  });
  it('never reopens paid checkout when a later provider snapshot regresses', async () => {
    await reconcileAttempt(ids.attempt);
    payments[0].status = 'PENDING'; link.status = 'ACTIVE'; link.amountCollectedMinor = 0;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT captured_minor,provider_status FROM payment_transactions')).toEqual({ captured_minor: 1000, provider_status: 'SUCCEEDED' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 1 });
  });
  it('keeps captured transactions reviewable when the link aggregate shows an extra charge', async () => {
    link.amountCollectedMinor = 2000;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT captured_minor FROM payment_transactions')).toEqual({ captured_minor: 1000 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
    expect(await query('SELECT review_reason FROM payment_attempts')).toEqual({ review_reason: 'LINK_OVER_CAPTURED' });
  });
  it('uses positive direct proof even when an unrelated merchant invoice scan would be incomplete', async () => {
    provider.findInvoiceIdsByLink.mockResolvedValue({ ids: [], complete: false });
    expect(await reconcileAttempt(ids.attempt, { invoiceId: ids.invoice })).toMatchObject({ status: 'paid' });
    expect(provider.findInvoiceIdsByLink).not.toHaveBeenCalled();
  });
  it('retains an unresolved payment when a bounded scan has no matching invoice', async () => {
    provider.findInvoiceIdsByLink.mockResolvedValue({ ids: [], complete: false });
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'ready', retry: true });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('serializes competing callbacks and rejects an expired worker before ledger and grant writes', async () => {
    await db.prepare('UPDATE payment_attempts SET lease_token=?,lease_expires_at=?').bind(ids.other, NOW + 1000).run();
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ verified: false, retry: true });
    expect(provider.getPaymentLink).not.toHaveBeenCalled();
    await db.prepare('UPDATE payment_attempts SET lease_token=NULL,lease_expires_at=NULL').run();
    provider.getPayment.mockImplementation(async () => { vi.spyOn(Date, 'now').mockReturnValue(NOW + 180_001); return structuredClone(payments[0]); });
    expect(await reconcileAttempt(ids.attempt, {}, NOW)).toMatchObject({ verified: false, retry: true });
    expect(await query('SELECT count(*) AS n FROM payment_transactions')).toEqual({ n: 0 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('sets Apple Pay evidence from a verified live capture', async () => {
    payments[0].method = 'APPLE_PAY';
    await reconcileAttempt(ids.attempt);
    expect(await query('SELECT apple_pay_verified_at FROM payment_gateway_settings')).toEqual({ apple_pay_verified_at: NOW });
  });
  it('serializes simultaneous verification without extending the subscription twice', async () => {
    const results = await Promise.all([reconcileAttempt(ids.attempt), reconcileAttempt(ids.attempt)]);
    expect(results.some(result => result.status === 'paid')).toBe(true);
    expect(await query('SELECT count(*) AS n,MAX(expires_at) AS expiry FROM subscription_account_grants')).toEqual({ n: 1, expiry: NOW + 86_400_000 });
    expect(await query('SELECT count(*) AS n FROM payment_transactions')).toEqual({ n: 1 });
  });
  it('does not grant while a financial refund request is unresolved', async () => {
    link.amountCollectedMinor = null;
    await reconcileAttempt(ids.attempt);
    await db.prepare(`INSERT INTO payment_refund_requests
      (id,gateway_id,transaction_id,idempotency_key,request_sha256,amount_minor,reason,note,requested_by,
        provider_refunded_before_minor,status,requested_at,updated_at)
      SELECT ?,gateway_id,id,'pending-refund',?,100,'REQUESTED_BY_CUSTOMER','طلب استرداد','test-owner',0,'unknown',?,?
      FROM payment_transactions`).bind(ids.refund, 'b'.repeat(64), NOW, NOW).run();
    link.amountCollectedMinor = 1000;
    expect(await reconcileAttempt(ids.attempt)).toMatchObject({ status: 'review' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('rolls back ledger and order activation if the grant fails in the transaction', async () => {
    await harness.pg.exec(`CREATE FUNCTION reject_payment_test_grant() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'fixture grant rejected'; END $$;
      CREATE TRIGGER reject_payment_test_grant BEFORE INSERT ON subscription_account_grants FOR EACH ROW EXECUTE FUNCTION reject_payment_test_grant();`);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(reconcileAttempt(ids.attempt)).rejects.toMatchObject({ status: 503 });
      expect(await query('SELECT status FROM subscription_orders')).toEqual({ status: 'pending' });
      expect(await query('SELECT count(*) AS n FROM payment_transactions')).toEqual({ n: 0 });
      expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
    } finally {
      quiet.mockRestore();
      await harness.pg.exec('DROP TRIGGER reject_payment_test_grant ON subscription_account_grants; DROP FUNCTION reject_payment_test_grant();');
    }
  });
});

async function webhook(eventType = 'PAYMENT_SUCCEEDED', extra: Record<string, unknown> = {}, options: { timestamp?: number; secret?: string; raw?: string } = {}) {
  const payload = { event_type: eventType, entity_type: 'PAYMENT', entity_id: ids.payment, timestamp: new Date(NOW).toISOString(),
    data: { payment: { id: ids.payment }, invoice: { id: ids.invoice }, payment_link: { id: ids.link }, metadata: { attempt_id: ids.attempt } }, ...extra };
  const raw = options.raw ?? JSON.stringify(payload), timestamp = options.timestamp ?? Math.floor(NOW / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(options.secret ?? 'webhook-test-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${raw}`));
  const signature = [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, '0')).join('');
  return processWebhook(new Request('https://samra.example/api/payments-webhook?environment=live', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-webhook-signature': `t=${timestamp},v1=${signature}` }, body: raw,
  }));
}
describe('signed durable webhook inbox', () => {
  it('rejects invalid signatures and old signature timestamps before storage', async () => {
    expect((await webhook('PAYMENT_SUCCEEDED', {}, { secret: 'wrong-secret' })).status).toBe(401);
    expect((await webhook('PAYMENT_SUCCEEDED', {}, { timestamp: Math.floor(NOW / 1000) - 301 })).status).toBe(401);
    expect(await query('SELECT count(*) AS n FROM payment_webhook_events')).toEqual({ n: 0 });
  });
  it('deduplicates repeated delivery while granting once and counting each delivery', async () => {
    expect((await webhook()).status).toBe(200);
    expect((await webhook()).status).toBe(200);
    expect(await query('SELECT delivery_count,status FROM payment_webhook_events')).toEqual({ delivery_count: 2, status: 'processed' });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 1 });
  });
  it('does not mistake old business event time for an expired delivery signature', async () => {
    expect((await webhook('PAYMENT_SUCCEEDED', { timestamp: '2025-07-22T14:40:31.485576' })).status).toBe(200);
  });
  it('returns retryable failure only after durable receipt if the provider is unavailable', async () => {
    mocks.client.mockRejectedValue(new Error('offline'));
    expect((await webhook()).status).toBe(503);
    expect(await query('SELECT status,delivery_count FROM payment_webhook_events')).toEqual({ status: 'retry', delivery_count: 1 });
    expect(await query('SELECT count(*) AS n FROM subscription_account_grants')).toEqual({ n: 0 });
  });
  it('does not close a payment link on a failed card attempt', async () => {
    provider.findInvoiceIdsByLink.mockResolvedValue({ ids: [], complete: true });
    link.status = 'ACTIVE'; link.amountCollectedMinor = 0;
    expect((await webhook('PAYMENT_LINK_PAY_ATTEMPT_FAILED', { entity_type: 'PAYMENT_LINK', entity_id: ids.link,
      data: { payment_link: { id: ids.link }, metadata: { attempt_id: ids.attempt } } })).status).toBe(200);
    expect(await query('SELECT status,link_closed_at FROM payment_attempts')).toEqual({ status: 'pending', link_closed_at: null });
  });
  it('keeps distinct partial refund events even for the same payment and event type', async () => {
    await webhook(); payments[0].status = 'PARTIALLY_REFUNDED'; payments[0].refundedMinor = 100;
    await webhook('PAYMENT_PARTIALLY_REFUNDED', { amount_refunded: '1.00' });
    payments[0].refundedMinor = 200;
    await webhook('PAYMENT_PARTIALLY_REFUNDED', { amount_refunded: '2.00' });
    expect(await query("SELECT count(*) AS n FROM payment_webhook_events WHERE event_type='PAYMENT_PARTIALLY_REFUNDED'")).toEqual({ n: 2 });
    expect(await query('SELECT refunded_minor FROM payment_transactions')).toEqual({ refunded_minor: 200 });
  });
  it('bounds raw request size and discards URLs/card/customer fields from the summary', async () => {
    expect((await webhook('PAYMENT_SUCCEEDED', {}, { raw: ' '.repeat(65 * 1024) })).status).toBe(413);
    const summary = summarizeWebhook({ event_type: 'PAYMENT_SUCCEEDED', entity_type: 'PAYMENT', entity_id: ids.payment,
      entity_url: 'https://attacker.test/steal', data: { email: 'secret@example.test', card_number: 'not-stored', payment: { id: ids.payment } } });
    expect(JSON.stringify(summary)).not.toMatch(/attacker|email|card_number|secret/);
  });
});
