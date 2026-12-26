import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentReturn, { paymentReturnSearch, safeCheckoutUrl } from '@/components/PaymentReturn';
import { ApiFailure, fetchJson } from '@/lib/client-api';
import type { PaymentResponse, PublicPaymentAttempt } from '@/lib/payment-types';

vi.mock('@/lib/client-api', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/client-api')>(), fetchJson: vi.fn() }));
const attempt = '11111111-1111-4111-8111-111111111111';
const invoice = '22222222-2222-4222-8222-222222222222';
const paymentId = '33333333-3333-4333-8333-333333333333';
const request = vi.mocked(fetchJson);
const response = (patch: Partial<PublicPaymentAttempt> = {}): PaymentResponse => ({
  payment: { id: attempt, orderId: 'order-1', environment: 'live', status: 'pending', amountMinor: 1000, currency: 'SAR', checkoutUrl: null, createdAt: 1000, updatedAt: 1000, subscriptionActive: false, message: 'بانتظار تأكيد البوابة', ...patch }, message: 'بانتظار تأكيد البوابة',
});
beforeEach(() => { vi.useFakeTimers(); request.mockReset(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('payment return trust boundaries', () => {
  it('keeps UUID references only and discards forged success, amount and redirect parameters', () => {
    expect(paymentReturnSearch({ attempt, invoice_id: invoice, payment_id: paymentId, status: 'paid', success: true, amount: 0, redirect: 'https://evil.test' })).toEqual({ attempt, invoice_id: invoice, payment_id: paymentId });
    expect(paymentReturnSearch({ attempt: ['x'], invoice_id: '../admin', payment_id: 'success' })).toEqual({ attempt: undefined, invoice_id: undefined, payment_id: undefined });
  });
  it.each(['http://streampay.sa/s/abc', 'https://streampay.sa.evil.test/s/abc', 'https://evil.test/s/abc', 'https://user:password@streampay.sa/s/abc', 'https://streampay.sa:444/s/abc', 'https://streampay.sa/s/abc#x', 'https://streampay.sa/other', 'javascript:alert(1)', 'https://streampay.sa.evil.test/ds/abc', 'https://streampay.sa/redirect?url=https://evil.test', 'https://streampay.sa/ds/abc/redirect?url=https://evil.test', 'https://streampay.sa/ds/%2F'])('rejects an untrusted checkout URL %s', url => {
    expect(safeCheckoutUrl(url)).toBeNull();
  });
  it.each(['/s/checkout_123', '/ds/checkout_123', '/ds/checkout_123/'])('accepts the provider hosted link %s', path => {
    expect(safeCheckoutUrl(`https://streampay.sa${path}?language=ar`)).toBe(`https://streampay.sa${path}?language=ar`);
  });
  it('does not send a request for an incomplete return link', async () => {
    await act(async () => { render(<PaymentReturn />); });
    expect(request).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('غير مكتمل');
  });
  it('verifies provider references on the server before showing live subscription success', async () => {
    request.mockResolvedValue(response({ status: 'paid', subscriptionActive: true }));
    await act(async () => { render(<PaymentReturn attempt={attempt} invoice_id={invoice} payment_id={paymentId} />); });
    const init = request.mock.calls[0][1]!;
    expect(JSON.parse(init.body as string)).toEqual({ action: 'verify', attemptId: attempt, invoiceId: invoice, paymentId });
    expect(request.mock.calls[0][0]).toBe('/api/payments');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(screen.getByRole('heading').textContent).toBe('باقتك جاهزة للّمة!');
    expect(screen.getByRole('link', { name: 'يلا نلعب' })).toHaveAttribute('href', '/');
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('never describes a test payment as an activated subscription', async () => {
    request.mockResolvedValue(response({ status: 'paid', environment: 'test', subscriptionActive: true }));
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    expect(screen.getByRole('heading').textContent).toBe('اكتمل اختبار الدفع');
    expect(screen.getByText('هذه عملية في وضع الاختبار. لا تفعّل اشتراكًا حقيقيًا.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'يلا نلعب' })).toBeNull();
  });
  it('automatically replaces pending with a verified active countdown without admin action', async () => {
    const serverNow = 1_794_500_000_000;
    request.mockResolvedValueOnce(response()).mockResolvedValue(response({status:'paid',subscriptionActive:true,
      subscriptionPeriod:{startsAt:serverNow,expiresAt:serverNow+86400000,serverNow}}));
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    expect(screen.queryByRole('timer')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(screen.getByRole('heading', {name:'باقتك جاهزة للّمة!'})).toBeVisible();
    expect(screen.getByRole('timer')).toBeVisible();
    expect(screen.getByText('بتوقيت السعودية')).toBeVisible();
    expect(screen.getByRole('link',{name:'يلا نلعب'})).toBeVisible();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('does not promise access for a paid order still awaiting entitlement review', async () => {
    request.mockResolvedValue(response({ status: 'paid', subscriptionActive: false }));
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    expect(screen.getByText('تحتاج حالة الاشتراك مراجعة الإدارة. لا تعِد الدفع لهذا الطلب.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'يلا نلعب' })).toBeNull();
  });
  it('bounds polling and uses read-only GET after its initial verification', async () => {
    request.mockResolvedValue(response());
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    await act(async () => { await vi.advanceTimersByTimeAsync(110000); });
    expect(request).toHaveBeenCalledTimes(30);
    expect(request.mock.calls.slice(1).every(([url, init]) => url === '/api/payments?attemptId=' + attempt && !init?.method)).toBe(true);
    expect(screen.getByRole('button', { name: 'تحقّق من حالة الدفع' })).not.toBeDisabled();
  });
  it('aborts the current request and stops polling when the route is left', async () => {
    request.mockResolvedValue(response());
    let unmount!: () => void;
    await act(async () => { ({ unmount } = render(<PaymentReturn attempt={attempt} />)); });
    const signal = request.mock.calls[0][1]?.signal;
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(signal?.aborted).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('shows a login path on an expired session and preserves the subscriptions return view', async () => {
    request.mockRejectedValue(new ApiFailure('سجل الدخول', 401));
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    const login = screen.getByRole('link', { name: 'الدخول بالإيميل' });
    expect(login).toHaveAttribute('href', '/#login');
    fireEvent.click(login);
    expect(sessionStorage.getItem('samar-login-return')).toBe('subscriptions');
  });
  it('refuses a response for another attempt', async () => {
    request.mockResolvedValue(response({ id: invoice, status: 'paid', subscriptionActive: true }));
    await act(async () => { render(<PaymentReturn attempt={attempt} />); });
    expect(screen.getByRole('alert').textContent).toContain('تعذّر العثور');
    expect(screen.queryByRole('link', { name: 'يلا نلعب' })).toBeNull();
  });
  it('recovers a transient initial verification failure with GET only',async()=>{
    request.mockRejectedValueOnce(new ApiFailure('تعذر الاتصال',503)).mockResolvedValue(response({status:'paid',subscriptionActive:true}));
    await act(async()=>{render(<PaymentReturn attempt={attempt}/>);});
    expect(screen.getByRole('alert')).toHaveTextContent('نعيد التحقق تلقائيًا');
    await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
    expect(screen.getByRole('heading',{name:'باقتك جاهزة للّمة!'})).toBeVisible();
    expect(request).toHaveBeenCalledTimes(2);expect(request.mock.calls[1][1]?.method).toBeUndefined();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('bounds retries during a prolonged outage without posting checkout again',async()=>{
    request.mockRejectedValue(new ApiFailure('تعذر الاتصال',503));
    await act(async()=>{render(<PaymentReturn attempt={attempt}/>);});
    await act(async()=>{await vi.advanceTimersByTimeAsync(60000);});
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls.slice(1).every(([url,init])=>url.includes('?attemptId=')&&!init?.method)).toBe(true);
    expect(screen.getByRole('button',{name:'تحقّق من حالة الدفع'})).not.toBeDisabled();
    expect(screen.queryByRole('link',{name:'يلا نلعب'})).toBeNull();
  });
});
