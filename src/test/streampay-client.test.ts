// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StreamPayClient, ProviderError, moneyToMinor, minorToMoney, validateCheckoutUrl, sha256Hex, verifyWebhookSignature } from '../server/streampay-client';

const ids = {
  organization: '11111111-1111-4111-8111-111111111111',
  branch: '22222222-2222-4222-8222-222222222222',
  consumer: '33333333-3333-4333-8333-333333333333',
  product: '44444444-4444-4444-8444-444444444444',
  link: '55555555-5555-4555-8555-555555555555',
  invoice: '66666666-6666-4666-8666-666666666666',
  payment: '77777777-7777-4777-8777-777777777777',
  attempt: '88888888-8888-4888-8888-888888888888',
  refund: '99999999-9999-4999-8999-999999999999',
};
const credentials = { apiKey: 'fixture-key', apiSecret: 'fixture-secret' };
const client = () => new StreamPayClient(credentials, ids.branch);
const consumer = () => ({ id: ids.consumer, name: 'لاعب سمرة', email: 'player@example.com', external_id: 'account-1', branch: { id: ids.branch }, is_deleted: false });
const link = () => ({ id: ids.link, url: 'https://streampay.sa/s/checkout_123', amount: '12.34', currency: 'SAR', status: 'ACTIVE', max_number_of_payments: 1, organization_id: ids.organization, organization_consumer_id: ids.consumer, branch_id: ids.branch, valid_until: '2026-11-12T12:00:00Z', amount_collected: '0', custom_metadata: { order_id: 'order-1', attempt_id: ids.attempt } });
const payment = () => ({ id: ids.payment, current_status: 'SUCCEEDED', amount: '12.34', amount_refunded: '0', currency: 'SAR', payment_method: 'APPLE_PAY', payed_at: '2026-11-12T11:30:00.123456', refunds: [] as Record<string, unknown>[] });
const invoice = () => ({ id: ids.invoice, payment_link_id: ids.link, organization_id: ids.organization, organization_consumer_id: ids.consumer, branch_id: ids.branch, status: 'COMPLETED', total_amount: '12.34', paid_amount: '12.34', remaining_amount: '0', currency: 'SAR', payments: [{ id: ids.payment }] });
const jsonResponse = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
function mockResponse(value: unknown, status = 200) { const mock = vi.fn(async () => jsonResponse(value, status)); vi.stubGlobal('fetch', mock); return mock; }
const linkInput = () => ({ name: 'ليلة من اللعب', productId: ids.product, consumerId: ids.consumer, amountMinor: 1234, expiresAt: Date.now() + 3600_000, successUrl: `https://samra.example/checkout/return?attempt=${ids.attempt}`, failureUrl: `https://samra.example/checkout/return?attempt=${ids.attempt}`, orderId: 'order-1', attemptId: ids.attempt });

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('StreamPay monetary and URL boundaries', () => {
  it.each([['0', 0], ['0.01', 1], ['10.1', 1010], ['1234.5600', 123456], [12.34, 1234], ['90071992547409.91', Number.MAX_SAFE_INTEGER]])('parses %s exactly', (value, minor) => {
    expect(moneyToMinor(value)).toBe(minor);
    expect(moneyToMinor(minorToMoney(minor))).toBe(minor);
  });
  it.each(['-1', '+1', '1e3', '1.001', '1.0001', 'NaN', 'Infinity', '', ' 1', '1 ', '.25', '1.', '90071992547409.92', 0.1 + 0.2, null, true])('rejects imprecise or invalid provider amount %s', value => {
    expect(() => moneyToMinor(value)).toThrow(ProviderError);
  });
  it.each([-1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid outbound minor units %s', value => {
    expect(() => minorToMoney(value)).toThrow(ProviderError);
  });
  it.each(['/s/a-B_123', '/ds/a-B_123', '/ds/a-B_123/'])('permits the documented hosted checkout %s and sets Arabic', path => {
    expect(validateCheckoutUrl(`https://streampay.sa${path}?language=en`)).toBe(`https://streampay.sa${path}?language=ar`);
  });
  it.each(['http://streampay.sa/s/a', 'https://streampay.sa.attacker.example/s/a', 'https://evil.streampay.sa/s/a', 'https://user:pass@streampay.sa/s/a', 'https://streampay.sa:8443/s/a', 'https://streampay.sa/s/a#fragment', 'https://streampay.sa/redirect?url=https://attacker.example', 'https://streampay.sa/s/a/b', 'javascript:alert(1)', 'https://streampay.sa/s/%2F', 'https://streampay.sa.attacker.example/ds/a', 'https://streampay.sa/ds/a/redirect?url=https://attacker.example', 'https://streampay.sa/ds/%2F'])('rejects checkout redirect %s', url => {
    expect(() => validateCheckoutUrl(url)).toThrow(ProviderError);
  });
});

describe('StreamPay transport and creation', () => {
  it('uses the fixed API host, x-api-key authentication, branch scope, and no redirects', async () => {
    const request = mockResponse({ organization: { id: ids.organization, name: 'ألعاب سمرة', sandbox: true } });
    expect(await client().getMe()).toEqual({ organizationId: ids.organization, name: 'ألعاب سمرة', sandbox: true });
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://stream-app-service.streampay.sa/api/v2/me');
    expect(init).toMatchObject({ method: 'GET', redirect: 'manual', headers: { 'x-api-key': btoa('fixture-key:fixture-secret'), 'x-branch-id': ids.branch } });
    expect(JSON.stringify(client())).not.toContain('fixture-secret');
  });
  it.each([301, 302, 303, 307, 308])('rejects HTTP %s without following Location or repeating a financial POST', async status => {
    const cancel = vi.fn();
    const request = vi.fn(async () => new Response(new ReadableStream({ cancel }), {
      status, headers: { location: 'https://untrusted.example/collect?private=fixture-secret' },
    }));
    vi.stubGlobal('fetch', request);
    let error: unknown;
    try { await client().createPaymentLink(linkInput()); } catch (caught) { error = caught; }
    expect(error).toMatchObject({ code: 'PROVIDER_REDIRECT', status, uncertain: true });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toEqual([expect.stringContaining('https://stream-app-service.streampay.sa/'), expect.objectContaining({ redirect: 'manual' })]);
    expect(cancel).toHaveBeenCalledOnce();
    expect(JSON.stringify(error)).not.toMatch(/untrusted|private|fixture-secret/);
  });
  it('fails a redirected identity check without reading or forwarding its body', async () => {
    const cancel = vi.fn();
    const request = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status: 302, headers: { location: 'https://untrusted.example/' } }));
    vi.stubGlobal('fetch', request);
    await expect(client().getMe()).rejects.toMatchObject({ code: 'PROVIDER_REDIRECT', uncertain: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledOnce();
  });
  it('rejects missing credentials and untrusted path IDs before a request', async () => {
    const request = mockResponse({});
    expect(() => new StreamPayClient({ apiKey: '', apiSecret: 'secret' })).toThrow(ProviderError);
    expect(() => client().getPayment('../../me')).toThrow(ProviderError);
    expect(request).not.toHaveBeenCalled();
  });
  it('creates an email-only consumer with exact account binding', async () => {
    const request = mockResponse(consumer());
    expect(await client().createConsumer({ name: 'لاعب سمرة', email: 'PLAYER@example.com', externalId: 'account-1' })).toMatchObject({ id: ids.consumer, externalId: 'account-1' });
    const body = JSON.parse((request.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toEqual({ name: 'لاعب سمرة', email: 'player@example.com', external_id: 'account-1', preferred_language: 'AR', consumer_type: 'INDIVIDUAL', communication_methods: ['EMAIL'] });
  });
  it.each([{ external_id: 'another-account' }, { email: 'another@example.com' }, { branch: { id: ids.organization } }])('does not attach a newly returned consumer with mismatched identity %j', async change => {
    mockResponse({ ...consumer(), ...change });
    await expect(client().createConsumer({ name: 'لاعب', email: 'player@example.com', externalId: 'account-1' })).rejects.toMatchObject({ uncertain: true, code: 'INVALID_PROVIDER_RESPONSE' });
  });
  it('creates a one-time fixed-price product with an explicit VAT choice', async () => {
    const request = mockResponse({ id: ids.product, type: 'ONE_OFF', prices: [{ currency: 'SAR', amount: '12.34', is_active: true, is_price_exempt_from_vat: false }] });
    await expect(client().createProduct({ name: 'باقة', amountMinor: 1234, vatExempt: false, externalId: ids.attempt })).resolves.toMatchObject({ amountMinor: 1234, vatExempt: false });
    const body = JSON.parse((request.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ type: 'ONE_OFF', is_one_time: true, prices: [{ amount: '12.34', currency: 'SAR', is_price_exempt_from_vat: false, is_price_inclusive_of_vat: true }] });
    expect(body).not.toHaveProperty('recurring_interval');
  });
  it('rejects a returned product whose price or VAT changed', async () => {
    mockResponse({ id: ids.product, type: 'ONE_OFF', prices: [{ currency: 'SAR', amount: '14.19', is_price_exempt_from_vat: false }] });
    await expect(client().createProduct({ name: 'باقة', amountMinor: 1234, vatExempt: false, externalId: ids.attempt })).rejects.toMatchObject({ uncertain: true });
  });
  it('rejects tax-exclusive pricing because the server order total already includes any tax', async () => {
    mockResponse({ id: ids.product, type: 'ONE_OFF', prices: [{ currency: 'SAR', amount: '12.34', is_price_exempt_from_vat: false, is_price_inclusive_of_vat: false }] });
    await expect(client().createProduct({ name: 'باقة', amountMinor: 1234, vatExempt: false, externalId: ids.attempt })).rejects.toMatchObject({ uncertain: true });
  });
  it('creates one-use checkout with immutable quantity and no instalments or fabricated Apple Pay field', async () => {
    const request = mockResponse(link());
    expect((await client().createPaymentLink(linkInput())).url).toBe('https://streampay.sa/s/checkout_123?language=ar');
    const body = JSON.parse((request.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ currency: 'SAR', contact_information_type: 'EMAIL', max_number_of_payments: 1, organization_consumer_id: ids.consumer, items: [{ product_id: ids.product, quantity: 1, allow_custom_quantity: false }], payment_methods: { visa: true, mastercard: true, amex: false, bank_transfer: false, installment: false, bnpl: false }, custom_metadata: { order_id: 'order-1', attempt_id: ids.attempt } });
    expect(body.payment_methods).not.toHaveProperty('apple_pay');
  });
  it.each([{ amount: '99.00' }, { currency: 'USD' }, { max_number_of_payments: null }, { max_number_of_payments: 2 }, { custom_metadata: { attempt_id: ids.attempt, order_id: 'wrong-order' } }, { organization_consumer_id: ids.product }])('leaves ambiguous creation unresolved when the response mismatches %j', async change => {
    const request = mockResponse({ ...link(), ...change });
    await expect(client().createPaymentLink(linkInput())).rejects.toMatchObject({ uncertain: true });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it.each([400, 500])('does not blindly retry an ambiguous provider business error on HTTP %s', async status => {
    const request = mockResponse({ error: { code: 'STREAM_UNKNOWN_ERROR', message: 'fixture-secret customer@example.com' } }, status);
    let error: unknown; try { await client().createPaymentLink(linkInput()); } catch (caught) { error = caught; }
    expect(error).toMatchObject({ code: 'STREAM_UNKNOWN_ERROR', uncertain: true });
    expect(JSON.stringify(error)).not.toContain('fixture-secret');
    expect(String(error)).not.toContain('customer@example.com');
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('keeps a rejected request distinct from an uncertain successful response', async () => {
    mockResponse({ detail: [{ msg: 'private input' }] }, 422);
    await expect(client().createPaymentLink(linkInput())).rejects.toMatchObject({ code: 'HTTP_422', uncertain: false });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not-json', { status: 200, headers: { 'content-type': 'application/json' } })));
    await expect(client().createPaymentLink(linkInput())).rejects.toMatchObject({ uncertain: true });
  });
  it('bounds both advertised and streamed response sizes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': '1048577' } })));
    await expect(client().getMe()).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE', uncertain: false });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x'.repeat(1048577), { headers: { 'content-type': 'application/json' } })));
    await expect(client().getMe()).rejects.toMatchObject({ code: 'INVALID_PROVIDER_RESPONSE', uncertain: false });
  });
  it('times out once and leaves an outgoing mutation uncertain', async () => {
    vi.useFakeTimers();
    const request = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => { init.signal?.addEventListener('abort', () => reject(new Error('aborted'))); }));
    vi.stubGlobal('fetch', request);
    const assertion = expect(client().createPaymentLink(linkInput())).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', uncertain: true });
    await vi.advanceTimersByTimeAsync(12_001);
    await assertion;
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('StreamPay readback and recovery', () => {
  it('requires matching resource IDs and preserves current payment and refund facts', async () => {
    mockResponse({ ...payment(), current_status: 'PARTIALLY_REFUNDED', amount_refunded: '2.34', refunds: [{ id: ids.refund, amount_refunded: '2.34', refunded_at: '2026-11-12T11:31:00Z', refund_note: 'request-1', refund_reason: 'OTHER' }] });
    await expect(client().getPayment(ids.payment)).resolves.toMatchObject({ status: 'PARTIALLY_REFUNDED', amountMinor: 1234, refundedMinor: 234, method: 'APPLE_PAY', paidAt: Date.parse('2026-11-12T11:30:00.123Z'), refunds: [{ id: ids.refund, amountMinor: 234, note: 'request-1', reason: 'OTHER' }] });
    mockResponse({ ...payment(), id: ids.refund });
    await expect(client().getPayment(ids.payment)).rejects.toThrow(ProviderError);
  });
  it.each([{ amount_refunded: '2.34' }, { amount_refunded: '99.00' }, { amount: '0' }, { currency: 'USD' }])('rejects inconsistent payment/refund accounting %j', async change => {
    mockResponse({ ...payment(), ...change });
    await expect(client().getPayment(ids.payment)).rejects.toThrow(ProviderError);
  });
  it('extracts invoice membership, and rejects duplicate payment IDs', async () => {
    mockResponse(invoice());
    await expect(client().getInvoice(ids.invoice)).resolves.toMatchObject({ linkId: ids.link, organizationId: ids.organization, consumerId: ids.consumer, branchId: ids.branch, amountMinor: 1234, paidMinor: 1234, remainingMinor: 0, paymentIds: [ids.payment] });
    mockResponse({ ...invoice(), payments: [{ id: ids.payment }, { id: ids.payment }] });
    await expect(client().getInvoice(ids.invoice)).rejects.toThrow(ProviderError);
  });
  it('sends a precise refund only to its verified payment ID without spreading it to other payments', async () => {
    const request = mockResponse({ ...payment(), current_status: 'PARTIALLY_REFUNDED', amount_refunded: '2.34', refunds: [{ id: ids.refund, amount_refunded: '2.34', refunded_at: '2026-11-12T11:31:00Z', refund_note: 'request-1', refund_reason: 'OTHER' }] });
    await client().refundPayment(ids.payment, { amountMinor: 234, reason: 'OTHER', note: 'request-1' });
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://stream-app-service.streampay.sa/api/v2/payments/${ids.payment}/refund`);
    expect(JSON.parse(init.body as string)).toEqual({ amount: '2.34', refund_reason: 'OTHER', refund_note: 'request-1', payment_is_part_of_related_set: false });
  });
  it('reuses a consumer only when both email and account ID match', async () => {
    const request = mockResponse({ data: [consumer()], pagination: { has_next_page: false } });
    await expect(client().findConsumer({ externalId: 'account-1', email: 'PLAYER@example.com' })).resolves.toMatchObject({ id: ids.consumer });
    expect(request).toHaveBeenCalledTimes(2);
    mockResponse({ data: [{ ...consumer(), external_id: 'another-account' }], pagination: { has_next_page: false } });
    await expect(client().findConsumer({ externalId: 'account-1', email: 'player@example.com' })).rejects.toMatchObject({ code: 'CONSUMER_CONFLICT' });
  });
  it('does not create a consumer after an incomplete lookup', async () => {
    const request = mockResponse({ data: [], pagination: { has_next_page: true } });
    await expect(client().findConsumer({ externalId: 'account-1', email: 'player@example.com' })).rejects.toMatchObject({ code: 'CONSUMER_SEARCH_INCOMPLETE' });
    expect(request).toHaveBeenCalledTimes(8);
    expect(request.mock.calls.every(call => !((call as unknown as [string,RequestInit])[1]?.method === 'POST'))).toBe(true);
  });
  it('returns explicit incomplete recovery scans instead of assuming no payment exists', async () => {
    const request = mockResponse({ data: [], pagination: { has_next_page: true } });
    await expect(client().findInvoiceIdsByLink(ids.link)).resolves.toEqual({ ids: [], complete: false });
    expect(request).toHaveBeenCalledTimes(4);
    request.mockClear();
    await expect(client().findPaymentLinksByAttempt(ids.attempt)).resolves.toEqual({ links: [], complete: false });
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('matches recovery by exact link or attempt identity', async () => {
    mockResponse({ data: [invoice(), { ...invoice(), id: ids.refund, payment_link_id: ids.product }], pagination: { has_next_page: false } });
    await expect(client().findInvoiceIdsByLink(ids.link)).resolves.toEqual({ ids: [ids.invoice], complete: true });
    mockResponse({ data: [link(), { ...link(), id: ids.refund, custom_metadata: { attempt_id: ids.product } }], pagination: { has_next_page: false } });
    expect((await client().findPaymentLinksByAttempt(ids.attempt)).links.map(value => value.id)).toEqual([ids.link]);
  });
  it('narrows ambiguous link recovery to its persisted per-attempt product', async () => {
    const request = mockResponse({ data: [link()], pagination: { has_next_page: false } });
    expect((await client().findPaymentLinksByAttempt(ids.attempt, ids.product)).links.map(value => value.id)).toEqual([ids.link]);
    const url = new URL((request.mock.calls[0] as unknown as [string])[0]);
    expect(url.searchParams.get('product_ids')).toBe(ids.product);
  });
});

async function sign(body: string | Uint8Array, seconds: number, secret = 'webhook-fixture-secret') {
  const encoder = new TextEncoder(), bytes = typeof body === 'string' ? encoder.encode(body) : body;
  const prefix = encoder.encode(seconds + '.'), signed = new Uint8Array(prefix.length + bytes.length);
  signed.set(prefix); signed.set(bytes, prefix.length);
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, signed);
  return `t=${seconds},v1=${Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
describe('StreamPay webhook authenticity', () => {
  const now = 1794483000000, seconds = now / 1000, body = '{ "event_type": "PAYMENT_SUCCEEDED", "name": "سمرة" }';
  it('verifies the exact raw UTF-8 bytes and a fresh timestamp', async () => {
    const header = await sign(body, seconds);
    expect(await verifyWebhookSignature('webhook-fixture-secret', body, header, now)).toBe(true);
    expect(await verifyWebhookSignature('webhook-fixture-secret', new TextEncoder().encode(body), header, now)).toBe(true);
    expect(await verifyWebhookSignature('webhook-fixture-secret', JSON.stringify(JSON.parse(body)), header, now)).toBe(false);
    expect(await verifyWebhookSignature('different-secret', body, header, now)).toBe(false);
  });
  it('rejects replay, excessive future timestamps, missing and malformed signatures', async () => {
    expect(await verifyWebhookSignature('webhook-fixture-secret', body, await sign(body, seconds - 301), now)).toBe(false);
    expect(await verifyWebhookSignature('webhook-fixture-secret', body, await sign(body, seconds + 301), now)).toBe(false);
    for (const header of [null, '', `t=${seconds},v1=bad`, `t=${seconds},v1=${'a'.repeat(64)},v1=${'b'.repeat(64)}`]) expect(await verifyWebhookSignature('webhook-fixture-secret', body, header, now)).toBe(false);
  });
  it('rejects oversized bodies even with a valid signature', async () => {
    const largeBody = new Uint8Array(65537);
    expect(await verifyWebhookSignature('webhook-fixture-secret', largeBody, await sign(largeBody, seconds), now)).toBe(false);
  });
  it('hashes raw bytes deterministically for durable duplicate detection', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex(body)).toBe(await sha256Hex(new TextEncoder().encode(body)));
    expect(await sha256Hex(body)).not.toBe(await sha256Hex(body + '\n'));
  });
});
