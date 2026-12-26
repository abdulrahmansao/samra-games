import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentCredentials from '@/components/PaymentCredentials';
import type { PaymentAdminData } from '@/lib/payment-types';

const base: PaymentAdminData = {
  environment: 'live', canManage: true,
  settings: { id: 'gateway-live', environment: 'live', enabled: false, organizationId: null, branchId: null, publicOrigin: 'https://samra.example', checkoutTitle: 'ألعاب سمرة', checkoutDescription: 'باقة اللعب', vatExempt: null, revision: 7, connectionVerifiedAt: null, applePayVerifiedAt: null },
  readiness: { apiKey: false, apiSecret: false, webhookSecret: false },
  credentialStorage: { source: 'none', encryptionReady: true, healthy: true, savedAt: null },
  totals: { capturedMinor: 0, refundedMinor: 0, netMinor: 0, pending: 0, review: 0 },
  attempts: [], offset: 0, limit: 30, hasMore: false,
};
const mutate = vi.fn<() => Promise<boolean>>();
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
function fill(name: string, value: string) { fireEvent.change(field(name), { target: { value } }); }
function submit() { fireEvent.submit(screen.getByRole('form', { name: 'حفظ بيانات ربط StreamPay' })); }
beforeEach(() => { vi.restoreAllMocks(); mutate.mockReset().mockResolvedValue(true); });
afterEach(cleanup);

describe('owner payment credentials form', () => {
  it('renders empty write-only fields and never a stored value or key preview', () => {
    render(<PaymentCredentials data={{ ...base, credentialStorage: { source: 'dashboard', encryptionReady: true, healthy: true, savedAt: 1760000000000 } }} busy={false} mutate={mutate} />);
    expect(screen.getByText('محفوظة مشفّرة من لوحة المالك')).toBeInTheDocument();
    for (const label of ['API Key', 'API Secret', 'Webhook Secret', 'كلمة مرور حساب المالك']) {
      expect(field(label)).toHaveAttribute('type', 'password');
      expect(field(label)).toHaveValue('');
    }
    expect(screen.queryByRole('button', { name: /عرض.*المفتاح|إظهار.*السر/ })).not.toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('requires the one-time server encryption setup before accepting credentials', () => {
    render(<PaymentCredentials data={{ ...base, credentialStorage: { source: 'none', encryptionReady: false, healthy: false, savedAt: null } }} busy={false} mutate={mutate} />);
    expect(screen.getByText('SAMRA_PAYMENTS_ENCRYPTION_KEY')).toBeInTheDocument();
    expect(field('API Key')).toBeDisabled();
    expect(field('API Secret')).toBeDisabled();
    expect(field('Webhook Secret')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'حفظ بيانات الربط بأمان' })).toBeDisabled();
    submit();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('submits exact scope and a one-character owner password, clearing fields before the response', async () => {
    const storageWrite = vi.spyOn(Storage.prototype, 'setItem');
    let finish!: (value: boolean) => void;
    mutate.mockReturnValue(new Promise<boolean>(resolve => { finish = resolve; }));
    render(<PaymentCredentials data={base} busy={false} mutate={mutate} />);
    fill('API Key', 'new-key'); fill('API Secret', 'new-secret'); fill('Webhook Secret', 'new-webhook'); fill('كلمة مرور حساب المالك', 'ع');
    expect(screen.getByRole('button', { name: 'حفظ بيانات الربط بأمان' })).toBeEnabled();
    submit();
    expect(mutate).toHaveBeenCalledWith({ action: 'saveCredentials', environment: 'live', revision: 7, apiKey: 'new-key', apiSecret: 'new-secret', webhookSecret: 'new-webhook', currentPassword: 'ع' });
    for (const label of ['API Key', 'API Secret', 'Webhook Secret', 'كلمة مرور حساب المالك']) expect(field(label)).toHaveValue('');
    expect(storageWrite).not.toHaveBeenCalled();
    submit(); expect(mutate).toHaveBeenCalledTimes(1);
    await act(async () => finish(true));
  });

  it('rejects replacing only half of an API key pair and clears sensitive input', () => {
    render(<PaymentCredentials data={base} busy={false} mutate={mutate} />);
    fill('API Key', 'lonely-key'); fill('كلمة مرور حساب المالك', 'x'); submit();
    expect(screen.getByRole('alert')).toHaveTextContent('المفتاح والسر الجديدين معًا');
    expect(field('API Key')).toHaveValue(''); expect(field('كلمة مرور حساب المالك')).toHaveValue('');
    expect(mutate).not.toHaveBeenCalled();
  });

  it('preserves omitted API fields for a webhook-only update and clears fields even on failure', async () => {
    mutate.mockResolvedValue(false);
    render(<PaymentCredentials data={base} busy={false} mutate={mutate} />);
    fill('Webhook Secret', 'replacement-hook-secret'); fill('كلمة مرور حساب المالك', 'p');
    await act(async () => submit());
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ apiKey: '', apiSecret: '', webhookSecret: 'replacement-hook-secret', currentPassword: 'p' }));
    expect(field('Webhook Secret')).toHaveValue(''); expect(field('كلمة مرور حساب المالك')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'حفظ بيانات الربط بأمان' })).toBeDisabled();
  });

  it('requires owner reauthentication without altering the password length policy', () => {
    render(<PaymentCredentials data={base} busy={false} mutate={mutate} />);
    fill('API Key', 'key'); fill('API Secret', 'secret'); submit();
    expect(screen.getByRole('alert')).toHaveTextContent('كلمة مرور حساب المالك');
    expect(field('كلمة مرور حساب المالك')).not.toHaveAttribute('minlength');
    expect(mutate).not.toHaveBeenCalled();
  });

  it('clears unsubmitted keys on environment changes and on unmount', () => {
    const view = render(<PaymentCredentials key="live:7" data={base} busy={false} mutate={mutate} />);
    fill('API Key', 'live-only-key'); fill('كلمة مرور حساب المالك', 'p');
    const oldField = field('API Key');
    view.rerender(<PaymentCredentials key="test:1" data={{ ...base, environment: 'test', settings: { ...base.settings, environment: 'test', revision: 1 } }} busy={false} mutate={mutate} />);
    expect(oldField.value).toBe(''); expect(field('API Key')).toHaveValue('');
    fill('Webhook Secret', 'test-only-secret'); const current = field('Webhook Secret');
    view.unmount(); expect(current.value).toBe(''); expect(mutate).not.toHaveBeenCalled();
  });

  it('does not expose credential controls to delegated administrators', () => {
    render(<PaymentCredentials data={{ ...base, canManage: false }} busy={false} mutate={mutate} />);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('API Key')).not.toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('copies the selected-environment webhook URL and lists only the intended payment events', async () => {
    const copy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
    render(<PaymentCredentials data={{ ...base, environment: 'test' }} busy={false} mutate={mutate} />);
    fireEvent.click(screen.getByText('ربط إشعارات الدفع'));
    fireEvent.click(screen.getByRole('button', { name: 'نسخ الرابط' }));
    await waitFor(() => expect(copy).toHaveBeenCalledWith('https://samra.example/api/payments-webhook?environment=test'));
    expect(await screen.findByRole('button', { name: 'تم نسخ الرابط' })).toBeInTheDocument();
    expect(screen.getByText('PAYMENT_SUCCEEDED')).toBeInTheDocument();
    expect(screen.getByText('PAYMENT_PARTIALLY_REFUNDED')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'فتح إعدادات Webhooks' })).toHaveAttribute('href', 'https://app.streampay.sa/settings/webhooks');
    expect(mutate).not.toHaveBeenCalled();
  });
});
