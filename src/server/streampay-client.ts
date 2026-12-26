/** StreamPay's hosted-checkout API. Import only from server modules. */
const API_BASE = 'https://stream-app-service.streampay.sa/api/v2';
const RESPONSE_LIMIT = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 12_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
type JsonObject = Record<string, unknown>;
export interface ProviderCredentials { apiKey: string; apiSecret: string; webhookSecret?: string }
export interface ProviderMe { organizationId: string; name: string; sandbox: boolean }
export interface ProviderConsumer { id: string; name: string; email: string | null; externalId: string | null; branchId: string | null }
export interface ProviderProduct { id: string; amountMinor: number; currency: 'SAR'; vatExempt: boolean }
export interface ProviderLink {
  id: string; url: string; amountMinor: number; currency: 'SAR'; status: 'ACTIVE' | 'INACTIVE' | 'COMPLETED';
  organizationId: string; consumerId: string | null; branchId: string | null; expiresAt: number | null;
  amountCollectedMinor: number | null; maxNumberOfPayments: number | null; metadata: JsonObject;
}
export interface ProviderInvoice {
  id: string; linkId: string; organizationId: string; consumerId: string; branchId: string; status: string;
  amountMinor: number; paidMinor: number; remainingMinor: number; currency: 'SAR'; paymentIds: string[];
}
export interface ProviderRefund { id: string; amountMinor: number; refundedAt: number | null; note: string | null; reason: string | null }
export interface ProviderPayment {
  id: string; status: string; amountMinor: number; refundedMinor: number; currency: 'SAR';
  method: string | null; paidAt: number | null; refunds: ProviderRefund[];
}
export type ProviderRefundReason = 'REQUESTED_BY_CUSTOMER' | 'DUPLICATE' | 'FRAUDULENT' | 'OTHER';
export interface ProviderLinkInput {
  name: string; description?: string; productId: string; consumerId: string; amountMinor: number;
  expiresAt: number; successUrl: string; failureUrl: string; orderId: string; attemptId: string;
  methods?: { visa?: boolean; mastercard?: boolean; amex?: boolean };
}

/** Never carries a provider response body, request headers, secret, or customer data. */
export class ProviderError extends Error {
  constructor(public readonly code: string, public readonly status = 502, public readonly uncertain = false) {
    super('تعذّر التحقق من بوابة الدفع.');
    this.name = 'ProviderError';
  }
}
function invalid(): never { throw new ProviderError('INVALID_PROVIDER_RESPONSE'); }
function object(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
  return value as JsonObject;
}
function string(value: unknown, max = 512): string {
  if (typeof value !== 'string' || !value.length || value.length > max) return invalid();
  return value;
}
function nullableString(value: unknown, max = 512): string | null {
  if (value === undefined || value === null || value === '') return null;
  return string(value, max);
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) return invalid();
  return value.toLowerCase();
}
function optionalUuid(value: unknown): string | null { return value == null ? null : uuid(value); }
function requestId(value: string): string {
  if (!UUID.test(value)) throw new ProviderError('INVALID_PROVIDER_ID', 400);
  return value.toLowerCase();
}
function requestText(value: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new ProviderError('INVALID_PROVIDER_INPUT', 400);
  return value.trim();
}
function currency(value: unknown): 'SAR' { if (value !== 'SAR') return invalid(); return 'SAR'; }
function date(value: unknown): number | null {
  if (value == null) return null;
  const text = string(value, 80);
  // Stream sometimes returns a UTC datetime without a suffix. Do not use the host's timezone.
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/.test(text)) return invalid();
  const parsed = Date.parse(/[Zz]|[+-]\d\d:\d\d$/.test(text) ? text : text + 'Z');
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return invalid();
  return parsed;
}

/** Parses decimal SAR exactly; no binary floating-point rounding of provider amounts. */
export function moneyToMinor(value: unknown): number {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof text !== 'string' || text.length > 40) return invalid();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match || (match[2]?.slice(2).replace(/0/g, '') ?? '') !== '') return invalid();
  const minor = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').slice(0, 2).padEnd(2, '0'));
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return invalid();
  return Number(minor);
}
export function minorToMoney(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new ProviderError('INVALID_AMOUNT', 400);
  const minor = BigInt(value);
  return `${minor / 100n}.${String(minor % 100n).padStart(2, '0')}`;
}
export function validateCheckoutUrl(value: unknown): string {
  const input = string(value, 2048);
  let url: URL;
  try { url = new URL(input); } catch { return invalid(); }
  if (url.protocol !== 'https:' || url.hostname !== 'streampay.sa' || url.username || url.password || url.port || url.hash
    || !/^\/(?:s|ds)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return invalid();
  url.searchParams.set('language', 'ar');
  return url.toString();
}
function returnUrl(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new ProviderError('INVALID_RETURN_URL', 400); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || value.length > 2048) throw new ProviderError('INVALID_RETURN_URL', 400);
  return url.toString();
}
function parseConsumer(value: unknown): ProviderConsumer {
  const r = object(value);
  if (r.is_deleted === true) throw new ProviderError('CONSUMER_DELETED');
  return { id: uuid(r.id), name: string(r.name, 512), email: nullableString(r.email, 254), externalId: nullableString(r.external_id, 512), branchId: r.branch == null ? null : optionalUuid(object(r.branch).id) };
}
function parseLink(value: unknown): ProviderLink {
  const r = object(value);
  if (!['ACTIVE', 'INACTIVE', 'COMPLETED'].includes(String(r.status))) return invalid();
  if (r.max_number_of_payments != null && (typeof r.max_number_of_payments !== 'number' || !Number.isSafeInteger(r.max_number_of_payments) || r.max_number_of_payments < 0)) return invalid();
  const metadata = r.custom_metadata == null ? {} : object(r.custom_metadata);
  return { id: uuid(r.id), url: validateCheckoutUrl(r.url), amountMinor: moneyToMinor(r.amount), currency: currency(r.currency),
    status: r.status as ProviderLink['status'], organizationId: uuid(r.organization_id), consumerId: optionalUuid(r.organization_consumer_id),
    branchId: optionalUuid(r.branch_id), expiresAt: date(r.valid_until), amountCollectedMinor: r.amount_collected == null ? null : moneyToMinor(r.amount_collected),
    maxNumberOfPayments: r.max_number_of_payments == null || r.max_number_of_payments === 0 ? null : r.max_number_of_payments as number, metadata };
}
function parseInvoice(value: unknown): ProviderInvoice {
  const r = object(value);
  if (!Array.isArray(r.payments) || r.payments.length > 100) return invalid();
  const paymentIds = r.payments.map(payment => uuid(object(payment).id));
  if (new Set(paymentIds).size !== paymentIds.length) return invalid();
  return { id: uuid(r.id), linkId: uuid(r.payment_link_id), organizationId: uuid(r.organization_id), consumerId: uuid(r.organization_consumer_id),
    branchId: uuid(r.branch_id), status: string(r.status, 80), amountMinor: moneyToMinor(r.total_amount), paidMinor: moneyToMinor(r.paid_amount),
    remainingMinor: moneyToMinor(r.remaining_amount), currency: currency(r.currency), paymentIds };
}
function parsePayment(value: unknown): ProviderPayment {
  const r = object(value), amountMinor = moneyToMinor(r.amount), refundedMinor = moneyToMinor(r.amount_refunded);
  if (amountMinor <= 0 || refundedMinor > amountMinor || !Array.isArray(r.refunds) || r.refunds.length > 500) return invalid();
  const refunds = r.refunds.map(value => { const refund = object(value); return { id: uuid(refund.id), amountMinor: moneyToMinor(refund.amount_refunded), refundedAt: date(refund.refunded_at), note: nullableString(refund.refund_note, 512), reason: nullableString(refund.refund_reason, 80) }; });
  if (new Set(refunds.map(refund => refund.id)).size !== refunds.length || refunds.some(refund => refund.amountMinor <= 0)
    || refunds.reduce((total, refund) => total + BigInt(refund.amountMinor), 0n) !== BigInt(refundedMinor)) return invalid();
  return { id: uuid(r.id), status: string(r.current_status, 80), amountMinor, refundedMinor, currency: currency(r.currency),
    method: nullableString(r.payment_method, 80), paidAt: date(r.payed_at), refunds };
}
function hasNextPage(result: JsonObject, page: number, count: number, limit: number): boolean {
  if (result.pagination == null) return count === limit;
  const pagination = object(result.pagination);
  if (typeof pagination.has_next_page === 'boolean') return pagination.has_next_page;
  if (typeof pagination.max_page === 'number' && Number.isSafeInteger(pagination.max_page)) return pagination.max_page > page;
  return count === limit;
}
function pageData(value: unknown): { result: JsonObject; data: unknown[] } {
  const result = object(value);
  if (!Array.isArray(result.data) || result.data.length > 100) return invalid();
  return { result, data: result.data };
}
async function readBounded(response: Response, limit: number): Promise<string> {
  const size = response.headers.get('content-length');
  if (size && /^\d+$/.test(size) && Number(size) > limit) { await response.body?.cancel(); return invalid(); }
  if (!response.body) return '';
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const next = await reader.read(); if (next.done) break;
      total += next.value.byteLength;
      if (total > limit) { await reader.cancel(); return invalid(); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return invalid(); }
}

export class StreamPayClient {
  #token: string;
  #branchId: string | null;
  constructor(credentials: ProviderCredentials, branchId?: string | null) {
    const key = credentials?.apiKey, secret = credentials?.apiSecret;
    if (typeof key !== 'string' || !key || key.length > 2048 || key.includes(':') || typeof secret !== 'string' || !secret || secret.length > 2048) throw new ProviderError('MISSING_PROVIDER_CREDENTIALS', 503);
    this.#token = btoa(Array.from(encoder.encode(key + ':' + secret), byte => String.fromCharCode(byte)).join(''));
    this.#branchId = branchId ? requestId(branchId) : null;
  }
  async #request<T>(path: string, parse: (value: unknown) => T, method: 'GET' | 'POST' | 'PATCH' = 'GET', payload?: unknown): Promise<T> {
    const mutating = method !== 'GET', controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let receivedStatus = 0;
    try {
      const headers: Record<string, string> = { 'x-api-key': this.#token, Accept: 'application/json' };
      if (this.#branchId) headers['x-branch-id'] = this.#branchId;
      if (payload !== undefined) headers['Content-Type'] = 'application/json';
      // Workers throws before sending when redirect:'error' is used. Manual
      // handling keeps API credentials on this fixed host without following 3xx.
      const response = await fetch(API_BASE + path, { method, headers, body: payload === undefined ? undefined : JSON.stringify(payload), signal: controller.signal, redirect: 'manual' });
      receivedStatus = response.status;
      if (receivedStatus >= 300 && receivedStatus < 400) {
        // Do not read Location or an arbitrary redirect body. A POST may already
        // have taken effect before the redirect, so recovery must stay read-only.
        await response.body?.cancel();
        throw new ProviderError('PROVIDER_REDIRECT', receivedStatus, mutating);
      }
      if (!response.ok) {
        let code = `HTTP_${response.status}`;
        try {
          const data = JSON.parse(await readBounded(response, 8192)), providerCode = data?.error?.code ?? data?.code;
          // Only known enum literals are retained. Never propagate provider error messages or inputs.
          if (['INVALID_PARAMETERS', 'DUPLICATE_CONSUMER', 'DUPLICATE_PAYMENT', 'BRANCH_ACCESS_DENIED', 'PERMISSION_FORBIDDEN', 'PAYMENT_REFUND_INSUFFICIENT_BALANCE', 'PAYMENT_REFUND_WINDOW_EXPIRED', 'PAYMENT_REFUNDED_ALREADY', 'PAYMENT_REFUNDED_FAILED', 'STREAM_ERROR', 'STREAM_UNKNOWN_ERROR'].includes(providerCode)) code = providerCode;
        } catch { /* Status alone is sufficient. */ }
        throw new ProviderError(code, response.status, mutating && (response.status >= 500 || [408, 425, 429].includes(response.status)
          || ['DUPLICATE_PAYMENT', 'PAYMENT_REFUNDED_ALREADY', 'PAYMENT_REFUNDED_FAILED', 'STREAM_ERROR', 'STREAM_UNKNOWN_ERROR'].includes(code)));
      }
      const type = response.headers.get('content-type')?.toLowerCase() ?? '';
      if (!type.includes('application/json')) return invalid();
      return parse(JSON.parse(await readBounded(response, RESPONSE_LIMIT)));
    } catch (error) {
      if (error instanceof ProviderError) {
        if (mutating && receivedStatus >= 200 && receivedStatus < 300) throw new ProviderError(error.code, error.status, true);
        throw error;
      }
      throw new ProviderError(controller.signal.aborted ? 'PROVIDER_TIMEOUT' : receivedStatus ? 'INVALID_PROVIDER_RESPONSE' : 'PROVIDER_UNAVAILABLE', 502, mutating);
    } finally { clearTimeout(timeout); }
  }
  getMe(): Promise<ProviderMe> {
    return this.#request('/me', value => { const organization = object(object(value).organization); if (typeof organization.sandbox !== 'boolean') return invalid(); return { organizationId: uuid(organization.id), name: string(organization.name, 512), sandbox: organization.sandbox }; });
  }
  async findConsumer(input: { externalId: string; email: string }): Promise<ProviderConsumer | null> {
    const externalId = requestText(input.externalId, 128), email = requestText(input.email, 254).toLowerCase();
    // Independent read-only lookups run together; both must finish before any POST.
    const searches = await Promise.all([externalId, email].map(async term => {
      const matches: ProviderConsumer[] = [];
      let complete = false;
      for (let page = 1; page <= 4; page++) {
        const query = new URLSearchParams({ search_term: term, page: String(page), limit: '100' });
        const { result, data } = await this.#request('/consumers?' + query, pageData);
        for (const value of data) {
          const raw = object(value); if (raw.is_deleted === true) continue;
          const consumer = parseConsumer(raw), sameEmail = consumer.email?.trim().toLowerCase() === email;
          if (consumer.externalId === externalId || sameEmail) {
            if (consumer.externalId !== externalId || !sameEmail || (this.#branchId && consumer.branchId !== this.#branchId)) throw new ProviderError('CONSUMER_CONFLICT', 409);
            matches.push(consumer);
          }
        }
        if (!hasNextPage(result, page, data.length, 100)) { complete = true; break; }
      }
      if (!complete) throw new ProviderError('CONSUMER_SEARCH_INCOMPLETE', 409);
      return matches;
    }));
    const found = new Map(searches.flat().map(consumer => [consumer.id, consumer]));
    if (found.size > 1) throw new ProviderError('CONSUMER_CONFLICT', 409);
    return [...found.values()][0] ?? null;
  }
  createConsumer(input: { name: string; email: string; externalId: string }): Promise<ProviderConsumer> {
    const name = requestText(input.name, 160), email = requestText(input.email, 254).toLowerCase(), externalId = requestText(input.externalId, 128);
    return this.#request('/consumers', value => {
      const consumer = parseConsumer(value);
      if (consumer.externalId !== externalId || consumer.email?.trim().toLowerCase() !== email
        || (this.#branchId && consumer.branchId !== this.#branchId)) return invalid();
      return consumer;
    }, 'POST', { name, email, external_id: externalId, preferred_language: 'AR', consumer_type: 'INDIVIDUAL', communication_methods: ['EMAIL'] });
  }
  createProduct(input: { name: string; description?: string; amountMinor: number; vatExempt: boolean; externalId: string }): Promise<ProviderProduct> {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 100 || typeof input.vatExempt !== 'boolean') throw new ProviderError('INVALID_PRODUCT_PRICE', 400);
    return this.#request('/products', value => {
      const r = object(value); if (r.type !== 'ONE_OFF' || !Array.isArray(r.prices)) return invalid();
      const prices = r.prices.map(object).filter(price => price.currency === 'SAR' && price.is_active !== false);
      if (prices.length !== 1 || prices[0].is_price_exempt_from_vat !== input.vatExempt || moneyToMinor(prices[0].amount) !== input.amountMinor
        || (!input.vatExempt && prices[0].is_price_inclusive_of_vat === false)) return invalid();
      return { id: uuid(r.id), amountMinor: input.amountMinor, currency: 'SAR', vatExempt: input.vatExempt };
    }, 'POST', { name: requestText(input.name, 160), ...(input.description ? { description: requestText(input.description, 512) } : {}), type: 'ONE_OFF', is_one_time: true,
      // The order amount is the final amount. Stream currently defaults this
      // deprecated flag to true and will assume inclusive pricing after removal.
      prices: [{ currency: 'SAR', amount: minorToMoney(input.amountMinor), is_price_exempt_from_vat: input.vatExempt, is_price_inclusive_of_vat: true }], external_metadata: { samra_attempt_id: requestText(input.externalId, 128) } });
  }
  createPaymentLink(input: ProviderLinkInput): Promise<ProviderLink> {
    if (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= Date.now() || input.expiresAt > Date.now() + 7 * 86400000 || !Number.isSafeInteger(input.amountMinor) || input.amountMinor < 100) throw new ProviderError('INVALID_PROVIDER_INPUT', 400);
    const consumerId = requestId(input.consumerId), productId = requestId(input.productId), attemptId = requestId(input.attemptId);
    const methods = input.methods ?? {}; for (const value of Object.values(methods)) if (typeof value !== 'boolean') throw new ProviderError('INVALID_PROVIDER_INPUT', 400);
    return this.#request('/payment_links', value => {
      const link = parseLink(value);
      if (link.amountMinor !== input.amountMinor || link.consumerId !== consumerId || link.status !== 'ACTIVE' || link.maxNumberOfPayments !== 1
        || link.metadata.order_id !== input.orderId || link.metadata.attempt_id !== attemptId) return invalid();
      return link;
    }, 'POST', { name: requestText(input.name, 512), ...(input.description ? { description: requestText(input.description, 512) } : {}), currency: 'SAR',
      items: [{ product_id: productId, quantity: 1, allow_custom_quantity: false }], organization_consumer_id: consumerId, contact_information_type: 'EMAIL', max_number_of_payments: 1,
      valid_until: new Date(input.expiresAt).toISOString(), success_redirect_url: returnUrl(input.successUrl), failure_redirect_url: returnUrl(input.failureUrl),
      custom_metadata: { order_id: requestText(input.orderId, 128), attempt_id: attemptId },
      payment_methods: { visa: methods.visa ?? true, mastercard: methods.mastercard ?? true, amex: methods.amex ?? false, bank_transfer: false, installment: false, bnpl: false } });
  }
  getPaymentLink(id: string): Promise<ProviderLink> { const target = requestId(id); return this.#request('/payment_links/' + target, value => { const link = parseLink(value); if (link.id !== target) return invalid(); return link; }); }
  getInvoice(id: string): Promise<ProviderInvoice> { const target = requestId(id); return this.#request('/invoices/' + target, value => { const invoice = parseInvoice(value); if (invoice.id !== target) return invalid(); return invoice; }); }
  getPayment(id: string): Promise<ProviderPayment> { const target = requestId(id); return this.#request('/payments/' + target, value => { const payment = parsePayment(value); if (payment.id !== target) return invalid(); return payment; }); }
  refundPayment(id: string, input: { amountMinor: number; reason: ProviderRefundReason; note: string }): Promise<ProviderPayment> {
    const target = requestId(id);
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || !['REQUESTED_BY_CUSTOMER', 'DUPLICATE', 'FRAUDULENT', 'OTHER'].includes(input.reason)) throw new ProviderError('INVALID_REFUND', 400);
    return this.#request('/payments/' + target + '/refund', value => { const payment = parsePayment(value); if (payment.id !== target) return invalid(); return payment; }, 'POST',
      { amount: minorToMoney(input.amountMinor), refund_reason: input.reason, refund_note: requestText(input.note, 512), payment_is_part_of_related_set: false });
  }
  deactivateLink(id: string): Promise<ProviderLink> {
    const target = requestId(id);
    return this.#request('/payment_links/' + target + '/status', value => { const link = parseLink(value); if (link.id !== target || link.status === 'ACTIVE') return invalid(); return link; }, 'PATCH',
      { status: 'INACTIVE', deactivate_message: 'هذا الرابط مغلق. ارجع إلى ألعاب سمرة لمتابعة طلبك.' });
  }
  async findInvoiceIdsByLink(linkId: string): Promise<{ ids: string[]; complete: boolean }> {
    const target = requestId(linkId), ids = new Set<string>();
    for (let page = 1; page <= 4; page++) {
      const { result, data } = await this.#request(`/invoices?page=${page}&limit=50&sort_field=created_at&sort_direction=desc`, pageData);
      for (const value of data) { const invoice = object(value); if (invoice.payment_link_id === target) ids.add(uuid(invoice.id)); }
      if (!hasNextPage(result, page, data.length, 50)) return { ids: [...ids], complete: true };
    }
    return { ids: [...ids], complete: false };
  }
  async findPaymentLinksByAttempt(attemptId: string, productId?: string): Promise<{ links: ProviderLink[]; complete: boolean }> {
    const target = requestId(attemptId), links = new Map<string, ProviderLink>();
    // Each attempt gets its own product, persisted before the link POST. This
    // documented filter bounds recovery independently of total merchant history.
    const product = productId ? requestId(productId) : null;
    for (let page = 1; page <= 4; page++) {
      const query = new URLSearchParams({ page: String(page), limit: '50', sort_field: 'created_at', sort_direction: 'desc' });
      if (product) query.set('product_ids', product);
      const { result, data } = await this.#request('/payment_links?' + query, pageData);
      for (const value of data) { const r = object(value); if (r.custom_metadata && object(r.custom_metadata).attempt_id === target) { const link = parseLink(r); links.set(link.id, link); } }
      if (!hasNextPage(result, page, data.length, 50)) return { links: [...links.values()], complete: true };
    }
    return { links: [...links.values()], complete: false };
  }
}

function rawBytes(value: Uint8Array | string): Uint8Array<ArrayBuffer> { return typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value); }
export async function sha256Hex(rawBody: Uint8Array | string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', rawBytes(rawBody));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
/** Verify exact bytes before parsing JSON. Timestamp is the signature's time, not event time. */
export async function verifyWebhookSignature(secret: string, rawBody: Uint8Array | string, signature: string | null, nowMs = Date.now()): Promise<boolean> {
  if (typeof secret !== 'string' || !secret || secret.length > 4096 || !signature || signature.length > 200) return false;
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/i.exec(signature.trim());
  if (!match || !Number.isFinite(nowMs) || Math.abs(nowMs - Number(match[1]) * 1000) > 300_000) return false;
  const body = rawBytes(rawBody); if (body.byteLength > 64 * 1024) return false;
  const prefix = encoder.encode(match[1] + '.'), signed = new Uint8Array(prefix.length + body.length); signed.set(prefix); signed.set(body, prefix.length);
  const provided = Uint8Array.from(match[2].match(/../g)!, hex => Number.parseInt(hex, 16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, provided, signed);
}
