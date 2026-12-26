import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentsAdmin from '@/components/PaymentsAdmin';
import type { PaymentAdminData, PaymentAdminDetail } from '@/lib/payment-types';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), id: vi.fn(() => 'stable-refund-idempotency-key') }));
vi.mock('@/lib/client-api', () => ({ fetchJson: api.get, postJson: api.post, clientRequestId: api.id }));

const base: PaymentAdminData = {
  environment: 'live', canManage: true,
  settings: { id: 'gateway-live', environment: 'live', enabled: false, organizationId: null, branchId: null, publicOrigin: 'https://samra.example', checkoutTitle: 'ألعاب سمرة', checkoutDescription: 'باقة اللعب', vatExempt: null, revision: 1, connectionVerifiedAt: null, applePayVerifiedAt: null },
  readiness: { apiKey: false, apiSecret: false, webhookSecret: false },
  totals: { capturedMinor: 1000, refundedMinor: 0, netMinor: 1000, pending: 1, review: 0 },
  attempts: [{ id: 'attempt-1', orderId: 'order-1', environment: 'live', status: 'paid', amountMinor: 1000, currency: 'SAR', checkoutUrl: null, createdAt: 1760000000000, updatedAt: 1760000000000, subscriptionActive: true, message: 'تم التحقق من التحصيل.', accountName: 'لاعب سمرة', email: 'player@example.com', planName: 'ليلة من اللعب', orderStatus: 'active', reviewReason: null, lastErrorCode: null, providerLinkId: 'provider-link-1' }],
  offset: 0, limit: 30, hasMore: false,
};
const detail: PaymentAdminDetail = {
  attempt: base.attempts[0],
  transactions: [{ id: 'transaction-1', providerPaymentId: 'provider-payment-1', providerInvoiceId: 'invoice-1', providerStatus: 'SUCCEEDED', amountMinor: 1000, capturedMinor: 1000, refundedMinor: 0, paymentMethod: 'VISA', paidAt: 1760000000000, verifiedAt: 1760000000000 }],
  refunds: [], events: [], audit: [],
};

function respond(data = base, selectedDetail = detail) {
  api.get.mockImplementation(async (url: string, options?: RequestInit) => options?.method === 'POST' ? api.post(url, JSON.parse(String(options.body))) : url.includes('attemptId=') ? { detail: structuredClone(selectedDetail) } : structuredClone(data));
}

beforeEach(() => { vi.clearAllMocks(); respond(); });
afterEach(cleanup);

describe('Payments administration', () => {
  it('keeps live activation disabled without server secrets and verified organization', async () => {
    render(<PaymentsAdmin />);
    const activate = await screen.findByRole('checkbox', { name: 'إتاحة الدفع الفعلي للاعبين' });
    expect(activate).toBeDisabled();
    expect(screen.getByRole('button', { name: 'فحص الاتصال' })).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: /API/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Apple Pay/ })).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('requires an explicit VAT choice even after keys and account verification are ready', async () => {
    respond({ ...base, readiness: { apiKey: true, apiSecret: true, webhookSecret: true }, settings: { ...base.settings, organizationId: 'org-1', connectionVerifiedAt: 1760000000000 } });
    render(<PaymentsAdmin />);
    await screen.findByText('هوية حساب StreamPay متحققة');
    fireEvent.click(screen.getByText('إعدادات StreamPay وجاهزية الربط'));
    const activate = screen.getByRole('checkbox', { name: 'إتاحة الدفع الفعلي للاعبين' });
    expect(activate).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: /معاملة ضريبة القيمة المضافة/ }), { target: { value: 'included' } });
    expect(activate).toBeEnabled();
    fireEvent.click(activate);
    api.post.mockResolvedValue({ message: 'حُفظت الإعدادات.' });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ إعدادات الدفع' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin-payments', expect.objectContaining({ action: 'saveSettings', environment: 'live', revision: 1, enabled: true, vatExempt: false })));
  });

  it('gives delegated administrators read-only payment details and no financial controls', async () => {
    respond({ ...base, canManage: false });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    await screen.findByRole('region', { name: 'تفاصيل عملية الدفع' });
    expect(screen.queryByRole('button', { name: 'فحص الاتصال' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حفظ إعدادات الدفع' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'استرداد كلي أو جزئي' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تحقق الآن من StreamPay' })).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('ignores a stale live response after switching to the test environment', async () => {
    let resolveLive!: (value: PaymentAdminData) => void;
    api.get.mockImplementation((url: string) => url.includes('environment=test') ? Promise.resolve({ ...structuredClone(base), environment: 'test', settings: { ...base.settings, environment: 'test' }, attempts: [] }) : new Promise<PaymentAdminData>(resolve => { resolveLive = resolve; }));
    render(<PaymentsAdmin />);
    fireEvent.click(screen.getByRole('button', { name: 'بيئة الاختبار' }));
    await screen.findByText('لا توجد عمليات تطابق البحث في هذه البيئة.');
    await act(async () => { resolveLive(structuredClone(base)); });
    expect(screen.queryByRole('button', { name: /لاعب سمرة/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'إتاحة اختبارات المالك' })).toBeDisabled();
  });

  it('submits exact minor units once and keeps refunds blocked after a transport failure', async () => {
    api.post.mockRejectedValue(new Error('انقطع الاتصال أثناء التحقق.'));
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.click(screen.getByRole('button', { name: /استرداد جزئي/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ }), { target: { value: '5.25' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'تعويض بطلب اللاعب' } });
    expect(screen.getByRole('button', { name: 'تأكيد الاسترداد' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الاسترداد' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith('/api/admin-payments', { action: 'refund', transactionId: 'transaction-1', amountMinor: 525, reason: 'REQUESTED_BY_CUSTOMER', note: 'تعويض بطلب اللاعب', idempotencyKey: 'stable-refund-idempotency-key' });
    expect(api.get).toHaveBeenCalledWith('/api/admin-payments', expect.objectContaining({ method: 'POST', timeoutMs: 90_000 }));
    expect(await screen.findByRole('button', { name: 'تحقق من الاسترداد المعلّق أولًا' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('انقطع الاتصال أثناء التحقق.');
    fireEvent.click(screen.getByRole('button', { name: 'تحديث المدفوعات' }));
    expect(await screen.findByRole('button', { name: 'تحقق من الاسترداد المعلّق أولًا' })).toBeDisabled();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('refunds only the remaining balance in full mode and refreshes the confirmed result', async () => {
    const selected = structuredClone(detail);
    selected.transactions[0].refundedMinor = 400;
    respond(base, selected);
    api.post.mockImplementation(async () => {
      selected.transactions[0].refundedMinor = 1000;
      selected.refunds.push({ id: 'refund-complete', transactionId: 'transaction-1', amountMinor: 600, status: 'succeeded', reason: 'REQUESTED_BY_CUSTOMER', note: 'استرداد الرصيد المتبقي', requestedAt: Date.now(), completedAt: Date.now(), entitlementAction: 'review' });
      return { status: 'succeeded', message: 'تأكد الاسترداد لدى بوابة الدفع.' };
    });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    expect(screen.getByRole('button', { name: /كامل المبلغ المتبقي/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ })).toHaveValue('6.00');
    expect(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ })).toHaveAttribute('readonly');
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'استرداد الرصيد المتبقي' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الاسترداد' }));
    expect(await screen.findByText('استُردّ كامل المبلغ.')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/api/admin-payments', expect.objectContaining({ action: 'refund', amountMinor: 600 }));
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'استرداد كلي أو جزئي' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'الإبقاء على الصلاحية الحالية' })).toBeInTheDocument();
  });

  it.each(['٥٫٢٥', '۵٫۲۵', '5.25'])('accepts an exact partial refund in local or Latin digits: %s', async amount => {
    api.post.mockResolvedValue({ status: 'succeeded', message: 'تم الاسترداد' });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.click(screen.getByRole('button', { name: /استرداد جزئي/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ }), { target: { value: amount } });
    const note = screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' });
    expect(note).toHaveAttribute('maxlength', '450');
    fireEvent.change(note, { target: { value: 'تعويض جزئي' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    const submit = screen.getByRole('button', { name: 'تأكيد الاسترداد' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith('/api/admin-payments', expect.objectContaining({ amountMinor: 525 }));
  });

  it.each(['0', '-1', '10.01', '5.255', '1e1', '1,00', '٠٫٠٠'])('blocks an invalid or excessive amount without sending a financial request: %s', async amount => {
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.click(screen.getByRole('button', { name: /استرداد جزئي/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ }), { target: { value: amount } });
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'سبب الاسترداد' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    expect(screen.getByRole('button', { name: 'تأكيد الاسترداد' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('دون أكثر من منزلتين عشريتين');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('requires confirmation again after changing the amount, reason or note', async () => {
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'تعويض اللاعب' } });
    const confirm = () => fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    confirm();
    fireEvent.click(screen.getByRole('button', { name: /استرداد جزئي/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /مبلغ الاسترداد بالريال/ }), { target: { value: '2.50' } });
    expect(screen.getByRole('checkbox', { name: /أؤكد إعادة/ })).not.toBeChecked();
    confirm();
    fireEvent.change(screen.getByRole('combobox', { name: 'السبب' }), { target: { value: 'OTHER' } });
    expect(screen.getByRole('button', { name: 'تأكيد الاسترداد' })).toBeDisabled();
    confirm();
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'تعديل سبب التعويض' } });
    expect(screen.getByRole('button', { name: 'تأكيد الاسترداد' })).toBeDisabled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('prevents another refund while the server reports an unresolved request', async () => {
    respond(base, { ...detail, refunds: [{ id: 'refund-1', transactionId: 'transaction-1', amountMinor: 400, status: 'unknown', reason: 'REQUESTED_BY_CUSTOMER', note: 'تعويض', requestedAt: 1760000000000, completedAt: null, entitlementAction: 'review' }] });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    expect(await screen.findByRole('button', { name: 'تحقق من الاسترداد المعلّق أولًا' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تحقق من نتيجة الاسترداد' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'الإبقاء على الصلاحية الحالية' })).not.toBeInTheDocument();
  });

  it('reconciles an uncertain refund without sending a second refund instruction', async () => {
    const selected = structuredClone(detail);
    respond(base, selected);
    api.post.mockImplementation(async (_url: string, body: { action: string }) => {
      if (body.action === 'refund') {
        selected.refunds.push({ id: 'refund-pending', transactionId: 'transaction-1', amountMinor: 1000, status: 'unknown', reason: 'REQUESTED_BY_CUSTOMER', note: 'استرداد كامل', requestedAt: Date.now(), completedAt: null, entitlementAction: 'review' });
        return { status: 'unknown', message: 'الاسترداد قيد التحقق.' };
      }
      selected.refunds[0].status = 'succeeded';
      selected.refunds[0].completedAt = Date.now();
      selected.transactions[0].refundedMinor = 1000;
      return { status: 'succeeded', message: 'تأكد الاسترداد.' };
    });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'استرداد كامل' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الاسترداد' }));
    expect(await screen.findByText('الاسترداد قيد التحقق.')).toHaveClass('payment-pending-notice');
    fireEvent.click(await screen.findByRole('button', { name: 'تحقق من نتيجة الاسترداد' }));
    expect(await screen.findByText('استُردّ كامل المبلغ.')).toBeInTheDocument();
    expect(api.post.mock.calls.map(call => call[1].action)).toEqual(['refund', 'reconcileRefund']);
  });

  it('shows a definitive provider rejection as a failure, not a success notification', async () => {
    api.post.mockResolvedValue({ status: 'failed', message: 'لم يُنفّذ هذا الطلب.' });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'استرداد كلي أو جزئي' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'ملاحظة الاسترداد' }), { target: { value: 'طلب الاسترداد' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /أؤكد إعادة/ }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الاسترداد' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('لم يُنفّذ هذا الطلب.');
    expect(screen.queryByText('لم يُنفّذ هذا الطلب.', { selector: '.subscription-notice' })).not.toBeInTheDocument();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('explains a stored refund identity failure in the owner payment details', async () => {
    respond(base, { ...detail, refunds: [{ id: 'refund-failed', transactionId: 'transaction-1', amountMinor: 400, status: 'failed', reason: 'REQUESTED_BY_CUSTOMER', note: 'تعويض', requestedAt: 1760000000000, completedAt: null, entitlementAction: 'review', lastErrorCode: 'REFUND_BRANCH_MISMATCH' }] });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: /لاعب سمرة/ }));
    expect(await screen.findByText(/فرع الفاتورة لا يطابق فرع العملية/)).toBeInTheDocument();
    expect(screen.getByText('REFUND_BRANCH_MISMATCH')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'الإبقاء على الصلاحية الحالية' })).not.toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('exposes orphan webhook retries to the owner without needing a payment attempt', async () => {
    respond({ ...base, attempts: [], events: [{ id: 'unattached-event', eventType: 'PAYMENT_SUCCEEDED', status: 'retry', receivedAt: 1760000000000, processedAt: null, deliveryCount: 2, lastErrorCode: 'ATTEMPT_NOT_FOUND' }] });
    api.post.mockResolvedValue({ message: 'تمت إعادة التحقق.' });
    render(<PaymentsAdmin />);
    fireEvent.click(await screen.findByText('إشعارات تحتاج متابعة في هذه البيئة'));
    fireEvent.click(screen.getByRole('button', { name: 'إعادة التحقق' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin-payments', { action: 'retryWebhook', eventId: 'unattached-event' }));
  });

  it('creates an explicit test checkout only for an owned pending order and rejects external checkout URLs', async () => {
    const testData = { ...base, environment: 'test', settings: { ...base.settings, environment: 'test', enabled: true } };
    api.get.mockImplementation(async (url: string) => url === '/api/subscriptions' ? { orders: [{ id: 'own-pending', status: 'pending', totalMinor: 1000, planName: 'ليلة من اللعب', createdAt: 1760000000000 }, { id: 'old-paid', status: 'active', totalMinor: 1000, planName: 'باقة مفعّلة', createdAt: 1760000000000 }] } : testData);
    api.post.mockResolvedValue({ payment: { ...base.attempts[0], environment: 'test', status: 'ready', checkoutUrl: 'https://attacker.example/s/fake' }, message: 'رابط اختبار' });
    render(<PaymentsAdmin />);
    fireEvent.click(screen.getByRole('button', { name: 'بيئة الاختبار' }));
    fireEvent.click(await screen.findByText('تجربة صفحة الدفع بحساب المالك'));
    const order = await screen.findByRole('combobox', { name: 'طلب اختبار الدفع' });
    expect(order).toHaveValue('own-pending');
    expect(screen.queryByRole('option', { name: /باقة مفعّلة/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تجهيز رابط الاختبار' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/payments', { action: 'checkout', environment: 'test', orderId: 'own-pending', idempotencyKey: 'stable-refund-idempotency-key' }));
    expect(screen.queryByRole('link', { name: 'فتح صفحة الدفع للاختبار' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'عرض نتيجة طلب الاختبار' })).toBeInTheDocument();
  });
});
