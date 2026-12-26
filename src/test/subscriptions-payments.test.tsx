import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SubscriptionsPanel from '@/components/SubscriptionsPanel';
import type { SubscriptionCatalog, SubscriptionOrder, SubscriptionPlan, SubscriptionQuote } from '@/lib/subscription-types';
import type { PaymentResponse } from '@/lib/payment-types';

const day: SubscriptionPlan = { id: 'day', name: 'ليلة من اللعب', description: 'لمّة حلوة', durationMinutes: 1440, priceMinor: 1000, currency: 'SAR', enabled: true, isTrial: false, sortOrder: 1 };
const quote: SubscriptionQuote = { priceMinor: 1000, discountPercent: 0, discountMinor: 0, totalMinor: 1000, donationMinor: 300, currency: 'SAR' };
const order: SubscriptionOrder = { ...quote, id: 'order-1', planId: 'day', planName: 'ليلة من اللعب', status: 'pending', createdAt: 1000, activatedAt: null, couponCode: null, durationMinutes: 1440 };
function catalog(payment: SubscriptionCatalog['integration']['payment'] = 'not_connected', orders: SubscriptionOrder[] = []): SubscriptionCatalog {
  return { plans: [day], entitlement: { authenticated: true, phoneRequired: false, phone: null, active: false, admin: false, expiresAt: null, remainingSeconds: 0, trialUsed: false, trialAvailable: true, email: 'player@example.test', access: 'none', unlimited: false, trialGames: {} as SubscriptionCatalog['entitlement']['trialGames'] }, orders, integration: { payment, otp: 'not_connected' }, donationPercent: 30 };
}
const mockFetch = vi.fn();
const ok = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  mockFetch.mockReset(); vi.stubGlobal('fetch', mockFetch);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function choose() { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'اختر هذه الباقة' })); }); }

describe('subscription payment gating', () => {
  it('preserves manual pending orders when the gateway is disabled', async () => {
    const data = catalog();
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockResolvedValueOnce(ok({ order, entitlement: data.entitlement, message: 'حُفظ الطلب للمراجعة' }));
    await act(async () => { render(<SubscriptionsPanel />); });
    await choose();
    expect(screen.queryByRole('button', { name: 'المتابعة للدفع' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال طلب الاشتراك' })); });
    expect(mockFetch.mock.calls.some(([url]) => String(url).startsWith('/api/payments'))).toBe(false);
    expect(screen.getByText('حُفظ الطلب للمراجعة')).toBeTruthy();
  });
  it('uses the created server order for hosted checkout without submitting a browser price', async () => {
    const data = catalog('streampay_hosted');
    const unknown: PaymentResponse = { payment: { id: '11111111-1111-4111-8111-111111111111', orderId: order.id, environment: 'live', status: 'unknown', amountMinor: 1000, currency: 'SAR', checkoutUrl: null, createdAt: 1000, updatedAt: 1000, subscriptionActive: false, message: 'ننتظر تأكيد البوابة' }, message: 'ننتظر تأكيد البوابة' };
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockResolvedValueOnce(ok({ order, entitlement: data.entitlement, message: 'حُفظ الطلب' })).mockResolvedValueOnce(ok(unknown));
    await act(async () => { render(<SubscriptionsPanel />); });
    await choose();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'المتابعة للدفع' })); });
    const paymentCall = mockFetch.mock.calls.find(([url]) => url === '/api/payments');
    expect(paymentCall).toBeTruthy();
    const body = JSON.parse(paymentCall![1].body);
    expect(body).toEqual({ action: 'checkout', orderId: order.id, idempotencyKey: expect.any(String) });
    expect(screen.queryByRole('button', { name: 'متابعة الدفع' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'إلغاء طلب ليلة من اللعب' })).toBeNull();
    expect(screen.getByRole('button', { name: 'تحقّق من الدفع' })).toBeTruthy();
  });
  it('keeps fully discounted orders in the manual review flow', async () => {
    const data = catalog('streampay_hosted');
    const freeQuote = { ...quote, discountPercent: 100, discountMinor: 1000, totalMinor: 0, donationMinor: 0 };
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(freeQuote)).mockResolvedValueOnce(ok({ order: { ...order, ...freeQuote }, entitlement: data.entitlement, message: 'حُفظ الطلب' }));
    await act(async () => { render(<SubscriptionsPanel />); });
    await choose();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'إرسال طلب الاشتراك' })); });
    expect(mockFetch.mock.calls.some(([url]) => String(url).startsWith('/api/payments'))).toBe(false);
  });
  it('does not call the gateway for a free trial', async () => {
    const data = catalog('streampay_hosted');
    data.plans = [{ ...day, id: 'trial', isTrial: true, priceMinor: 0, durationMinutes: 720 }];
    const trialQuote = { ...quote, priceMinor: 0, totalMinor: 0, donationMinor: 0 };
    const activated = vi.fn();
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(trialQuote)).mockResolvedValueOnce(ok({ order: { ...order, ...trialQuote, status: 'active' }, entitlement: { ...data.entitlement, active: true }, message: 'باقتك جاهزة' }));
    await act(async () => { render(<SubscriptionsPanel onActivated={activated} />); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'ابدأ تجربتك المجانية' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'تفعيل التجربة الآن' })); });
    expect(activated).toHaveBeenCalledOnce();
    expect(mockFetch.mock.calls.some(([url]) => String(url).startsWith('/api/payments'))).toBe(false);
  });
  it('keeps verification available for an existing attempt even when checkout is disabled', async () => {
    mockFetch.mockResolvedValueOnce(ok(catalog('not_connected', [{ ...order, paymentAttached: true }])));
    await act(async () => { render(<SubscriptionsPanel />); });
    expect(screen.getByRole('button', { name: 'تحقّق من الدفع' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'الدفع الآن' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'إلغاء طلب ليلة من اللعب' })).toBeNull();
  });
});


describe('checkout recovery and focused mobile flow', () => {
  const payment = (status: 'failed'|'unknown'|'pending'): PaymentResponse => ({ payment: { id:'11111111-1111-4111-8111-111111111111',orderId:order.id,environment:'live',status,amountMinor:1000,currency:'SAR',checkoutUrl:null,createdAt:1000,updatedAt:1000,subscriptionActive:false,message:status==='failed'?'رفضت البوابة الطلب':'نتحقق من الطلب' },message:status==='failed'?'رفضت البوابة الطلب':'نتحقق من الطلب' });
  it('keeps errors beside the amount and pay button instead of closing the checkout', async () => {
    const data=catalog('streampay_hosted');
    const reference='22222222-2222-4222-8222-222222222222';
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockResolvedValueOnce(ok({order,entitlement:data.entitlement,message:'حُفظ الطلب'})).mockResolvedValueOnce(new Response(JSON.stringify({error:'رفض StreamPay الربط',reference}),{status:503,headers:{'Content-Type':'application/json'}}));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'المتابعة للدفع'}));});
    const dialog=screen.getByRole('dialog',{name:day.name});
    expect(within(dialog).getByRole('alert')).toHaveTextContent(reference);
    expect(within(dialog).getByText('الإجمالي')).toBeTruthy();
    expect(within(dialog).getByRole('button',{name:'المتابعة للدفع'})).not.toBeDisabled();
    expect(mockFetch.mock.calls.filter(([url,init])=>url==='/api/subscriptions'&&init?.method==='POST')).toHaveLength(2);
  });
  it('allows an explicit retry after confirmed failure with a new payment key and the same order',async()=>{
    const data=catalog('streampay_hosted');
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockResolvedValueOnce(ok({order,entitlement:data.entitlement,message:'حُفظ الطلب'})).mockResolvedValueOnce(ok(payment('failed'))).mockResolvedValueOnce(ok(payment('unknown')));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'المتابعة للدفع'}));});
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'إعادة محاولة الدفع'}));});
    const bodies=mockFetch.mock.calls.filter(([url])=>url==='/api/payments').map(([,init])=>JSON.parse(init.body));
    expect(bodies).toHaveLength(2);expect(bodies[0].orderId).toBe(bodies[1].orderId);expect(bodies[0].idempotencyKey).not.toBe(bodies[1].idempotencyKey);
    expect(screen.getByRole('button',{name:'تحقّق من الدفع'})).toBeTruthy();
    expect(screen.queryByRole('button',{name:'إعادة محاولة الدفع'})).toBeNull();
  });
  it('reopens a saved pending order without quoting or creating it again',async()=>{
    mockFetch.mockResolvedValueOnce(ok(catalog('streampay_hosted',[order]))).mockResolvedValueOnce(ok(payment('unknown')));
    await act(async()=>{render(<SubscriptionsPanel/>);});
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'متابعة الطلب'}));});
    expect(screen.getByRole('dialog',{name:day.name})).toBeTruthy();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'المتابعة للدفع'}));});
    expect(mockFetch.mock.calls.filter(([url])=>url==='/api/subscriptions')).toHaveLength(1);
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toMatchObject({action:'checkout',orderId:order.id});
  });
  it('does not submit the same order twice on a double tap',async()=>{
    const data=catalog('streampay_hosted');
    let release!:(value:Response)=>void;
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockImplementationOnce(()=>new Promise<Response>(resolve=>{release=resolve;})).mockResolvedValueOnce(ok(payment('unknown')));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    const button=screen.getByRole('button',{name:'المتابعة للدفع'});
    act(()=>{fireEvent.click(button);fireEvent.click(button);});
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button',{name:'إغلاق اختيار الباقة'})).toBeDisabled();
    await act(async()=>{release(ok({order,entitlement:data.entitlement,message:'حُفظ الطلب'}));});
    expect(mockFetch).toHaveBeenCalledTimes(4);
  });
  it('continues a pending hosted URL instead of doing nothing',async()=>{
    const assign=vi.fn();vi.stubGlobal('location',{assign});
    const data=catalog('streampay_hosted'),result=payment('pending');result.payment!.checkoutUrl='https://streampay.sa/ds/fixture?language=ar';
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(quote)).mockResolvedValueOnce(ok({order,entitlement:data.entitlement,message:'حُفظ الطلب'})).mockResolvedValueOnce(ok(result));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'المتابعة للدفع'}));});
    expect(assign).toHaveBeenCalledWith('https://streampay.sa/ds/fixture?language=ar');
  });
});


describe('server-applied referral coupon',()=>{
  it('shows the applied link code and sends it unchanged when creating the order',async()=>{
    const data=catalog(), discounted={...quote,couponCode:'سمرة',discountPercent:50,discountMinor:500,totalMinor:500,donationMinor:150};
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok(discounted)).mockResolvedValueOnce(ok({order:{...order,...discounted},entitlement:data.entitlement,message:'حُفظ الطلب'}));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    const dialog=screen.getByRole('dialog',{name:day.name});
    expect(within(dialog).getByText(/الكود المطبّق/)).toHaveTextContent('سمرة');
    expect(within(dialog).getByLabelText('كود الخصم')).toHaveValue('سمرة');
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'إرسال طلب الاشتراك'}));});
    const bodies=mockFetch.mock.calls.filter(([,init])=>init?.method==='POST').map(([,init])=>JSON.parse(init.body));
    expect(bodies[0]).toMatchObject({action:'quote',useReferralCoupon:true});
    expect(bodies[1]).toMatchObject({action:'activate',couponCode:'سمرة',useReferralCoupon:true});
    expect(bodies[1]).not.toHaveProperty('totalMinor');expect(bodies[1]).not.toHaveProperty('campaignId');
  });
  it('lets the user explicitly remove an automatic code without reapplying it',async()=>{
    const data=catalog();
    mockFetch.mockResolvedValueOnce(ok(data)).mockResolvedValueOnce(ok({...quote,couponCode:'سمرة'})).mockResolvedValueOnce(ok({...quote,couponCode:null})).mockResolvedValueOnce(ok({order,entitlement:data.entitlement,message:'حُفظ الطلب'}));
    await act(async()=>{render(<SubscriptionsPanel/>);});await choose();
    fireEvent.click(screen.getByText('عندك كود خصم؟'));
    fireEvent.change(screen.getByLabelText('كود الخصم'),{target:{value:''}});
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'بدون كود'}));});
    expect(screen.queryByText(/الكود المطبّق/)).toBeNull();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'إرسال طلب الاشتراك'}));});
    const bodies=mockFetch.mock.calls.filter(([,init])=>init?.method==='POST').map(([,init])=>JSON.parse(init.body));
    expect(bodies[1]).toMatchObject({action:'quote',useReferralCoupon:false});
    expect(bodies[2]).toMatchObject({action:'activate',useReferralCoupon:false});
    expect(bodies[2]).not.toHaveProperty('couponCode');
  });
});
