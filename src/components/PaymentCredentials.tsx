'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, ExternalLink, KeyRound, LockKeyhole, Save, ShieldCheck } from 'lucide-react';
import type { PaymentAdminData } from '@/lib/payment-types';

const WEBHOOK_EVENTS = [
  'PAYMENT_SUCCEEDED', 'INVOICE_COMPLETED', 'PAYMENT_LINK_PAY_ATTEMPT_FAILED',
  'PAYMENT_FAILED', 'PAYMENT_CANCELED', 'PAYMENT_PARTIALLY_REFUNDED', 'PAYMENT_REFUNDED',
];
type Props = { data: PaymentAdminData; busy: boolean; mutate: (body: Record<string, unknown>) => Promise<boolean> };

/** Write-only fields: stored credentials are never requested, echoed or cached in the browser. */
export default function PaymentCredentials({ data, busy, mutate }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const storage = data.credentialStorage;
  const encryptionReady = storage?.encryptionReady === true;
  const fieldsLocked = busy || !encryptionReady;
  const webhookUrl = data.settings.publicOrigin + '/api/payments-webhook?environment=' + data.environment;
  const source = storage?.source === 'dashboard' ? 'محفوظة مشفّرة من لوحة المالك' : storage?.source === 'environment' ? 'محفوظة في إعدادات الخادم السابقة' : 'لم تُحفظ بيانات الربط بعد';

  useEffect(() => {
    const form = formRef.current;
    return () => { form?.reset(); };
  }, [data.canManage]);

  function changed() {
    const form = formRef.current;
    if (!form) return;
    setError('');
    // Keep only presence in React state, never key or password values.
    setHasChanges(['apiKey', 'apiSecret', 'webhookSecret'].some(name => (form.elements.namedItem(name) as HTMLInputElement | null)?.value.trim()));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data.canManage || fieldsLocked || sending.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const apiKey = String(fields.get('apiKey') || '').trim();
    const apiSecret = String(fields.get('apiSecret') || '').trim();
    const webhookSecret = String(fields.get('webhookSecret') || '').trim();
    const currentPassword = String(fields.get('currentPassword') || '');
    form.reset(); setHasChanges(false);
    if (Boolean(apiKey) !== Boolean(apiSecret)) { setError('عند تغيير بيانات API، أدخل المفتاح والسر الجديدين معًا. أُفرغت الحقول لحماية بياناتك.'); return; }
    if (!apiKey && !apiSecret && !webhookSecret) { setError('أدخل بيانات الربط التي تريد إضافتها أو استبدالها.'); return; }
    if (!currentPassword) { setError('أدخل كلمة مرور حساب المالك لتأكيد حفظ بيانات الربط.'); return; }
    sending.current = true; setError('');
    try {
      await mutate({ action: 'saveCredentials', environment: data.environment, revision: data.settings.revision, apiKey, apiSecret, webhookSecret, currentPassword });
    } finally { sending.current = false; }
  }
  async function copyWebhook() {
    setCopyError(false); setCopied(false);
    try { await navigator.clipboard.writeText(webhookUrl); setCopied(true); }
    catch { setCopyError(true); }
  }

  if (!data.canManage) return null;
  return <details className="payment-settings payment-credentials" open={!data.readiness.apiKey || !data.readiness.apiSecret || storage?.healthy === false}>
    <summary><KeyRound size={19} /><span>بيانات الربط الآمنة</span><span className="payment-status">للمالك فقط</span></summary>
    <div className="payment-settings-body">
      <div className="payment-credentials-source"><LockKeyhole size={18} /><div><strong>{source}</strong><small>البيئة الحالية: {data.environment === 'live' ? 'الدفع الفعلي' : 'الاختبار'}. القيم المحفوظة لا تُعرض مجددًا.</small>{storage?.savedAt && <small>آخر حفظ: {new Date(storage.savedAt).toLocaleString('ar-SA')}</small>}</div></div>
      {!encryptionReady && <div className="payment-credentials-setup"><strong>تهيئة الحماية مرة واحدة</strong><p>أضف في Lovable Secrets مفتاح تشفير عشوائيًا باسم <code>SAMRA_PAYMENTS_ENCRYPTION_KEY</code>، بطول ٦٤ خانة بالنظام الست عشري. بعد تهيئته تدخل بيانات StreamPay وتستبدلها من هنا.</p><small>احتفظ بمفتاح التشفير؛ تغييره دون إعادة تشفير البيانات يمنع قراءة الربط المحفوظ.</small></div>}
      {storage?.source === 'dashboard' && storage.healthy === false && <p className="subscription-error" role="alert">تعذّر فتح بيانات الربط المحفوظة. راجع مفتاح التشفير في Lovable قبل تشغيل الدفع.</p>}
      <form ref={formRef} onSubmit={save} onChange={changed} autoComplete="off" aria-label="حفظ بيانات ربط StreamPay">
        <div className="payment-fields">
          <label>API Key<input name="apiKey" type="password" dir="ltr" autoComplete="new-password" maxLength={2048} disabled={fieldsLocked} spellCheck={false} autoCapitalize="none" placeholder={data.readiness.apiKey ? 'محفوظ — اتركه فارغًا للإبقاء عليه' : 'أدخل مفتاح API'} /></label>
          <label>API Secret<input name="apiSecret" type="password" dir="ltr" autoComplete="new-password" maxLength={2048} disabled={fieldsLocked} spellCheck={false} autoCapitalize="none" placeholder={data.readiness.apiSecret ? 'محفوظ — اتركه فارغًا للإبقاء عليه' : 'أدخل سر API'} /></label>
          <label>Webhook Secret<input name="webhookSecret" type="password" dir="ltr" autoComplete="new-password" maxLength={4096} disabled={fieldsLocked} spellCheck={false} autoCapitalize="none" placeholder={data.readiness.webhookSecret ? 'محفوظ — اتركه فارغًا للإبقاء عليه' : 'أدخل سر توقيع الإشعارات'} /></label>
          <label>كلمة مرور حساب المالك<input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} disabled={fieldsLocked} required /></label>
        </div>
        <p className="payment-note">املأ القيم التي تريد تغييرها فقط. عند استبدال API Key أدخل API Secret معه. تُفرّغ الحقول عند إرسال الطلب.</p>
        <p className="payment-note"><ShieldCheck size={15} />يحفظ الخادم القيم مشفّرة بعد فحص الحساب. يتوقف إنشاء روابط جديدة بعد الحفظ حتى تعيد فحص الاتصال والتفعيل.</p>
        {error && <p className="subscription-error" role="alert">{error}</p>}
        <div className="payment-settings-footer"><a href="https://app.streampay.sa/settings/api-keys" target="_blank" rel="noopener noreferrer" className="payment-credentials-link">استخراج المفاتيح من StreamPay<ExternalLink size={14} /></a><button className="sub-admin-button primary" type="submit" disabled={fieldsLocked || !hasChanges}><Save size={15} />حفظ بيانات الربط بأمان</button></div>
      </form>
      <details className="payment-webhook-help"><summary>ربط إشعارات الدفع</summary><p className="payment-note">سجّل هذا الرابط في إعدادات Webhooks لدى StreamPay للوضع المختار، ثم احفظ سر التوقيع في الحقل أعلاه.</p><div className="payment-webhook-copy"><input readOnly dir="ltr" aria-label="رابط إشعارات الدفع" value={webhookUrl} onFocus={event => event.target.select()} /><button type="button" className="sub-admin-button" onClick={() => void copyWebhook()}>{copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}{copied ? 'تم نسخ الرابط' : 'نسخ الرابط'}</button></div>{copyError && <p className="payment-note" role="status">تعذّر النسخ التلقائي. حدّد الرابط وانسخه يدويًا.</p>}<p className="payment-note">اختر الإشعارات التالية:</p><ul>{WEBHOOK_EVENTS.map(name => <li key={name}><code>{name}</code></li>)}</ul><a className="payment-credentials-link" href="https://app.streampay.sa/settings/webhooks" target="_blank" rel="noopener noreferrer">فتح إعدادات Webhooks<ExternalLink size={14} /></a></details>
    </div>
  </details>;
}
