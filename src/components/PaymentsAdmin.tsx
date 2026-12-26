'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, CircleDollarSign, CreditCard, ExternalLink, FileClock, LoaderCircle, RefreshCw, RotateCcw, Save, Search, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { fetchJson, postJson, clientRequestId } from '@/lib/client-api';
import type { AdminPaymentRefund, AdminPaymentTransaction, PaymentAdminData, PaymentAdminDetail, PaymentAttemptStatus, PaymentEnvironment, PaymentResponse } from '@/lib/payment-types';
import type { SubscriptionCatalog, SubscriptionOrder } from '@/lib/subscription-types';
import { safeCheckoutUrl } from './PaymentReturn';
import PaymentCredentials from './PaymentCredentials';
import './payments-admin.css';

type Mutation = Record<string, unknown>;
type Mutate = (body: Mutation) => Promise<boolean>;
const money = (minor: number) => (minor / 100).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ر.س';
const date = (value: number | null) => value ? new Date(value).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const statusLabels: Record<PaymentAttemptStatus, string> = {
  created: 'قيد التجهيز', creating: 'إنشاء صفحة الدفع', ready: 'صفحة الدفع جاهزة', pending: 'بانتظار الدفع',
  unknown: 'بانتظار التحقق', paid: 'تم التحصيل', failed: 'لم يكتمل', cancelled: 'ملغي', expired: 'منتهي', review: 'تحتاج مراجعة',
};
const refundLabels: Record<string, string> = { requested: 'طلب مسجّل', submitting: 'جارٍ إرسال الاسترداد', unknown: 'بانتظار التحقق', succeeded: 'تم الاسترداد', failed: 'لم يتم الاسترداد', cancelled: 'ملغي', review: 'تحتاج مراجعة' };
const refundErrors: Record<string, string> = {
  REFUND_REFERENCE_MISSING: 'مرجع الدفع أو العميل غير مكتمل. تحقق من عملية الدفع أولًا.',
  REFUND_LINK_ID_MISMATCH: 'رابط الدفع لا يطابق العملية المحفوظة.',
  REFUND_INVOICE_ID_MISMATCH: 'الفاتورة لا تطابق عملية الدفع المحفوظة.',
  REFUND_ORGANIZATION_MISMATCH: 'بيانات المنشأة لا تطابق ربط الدفع.',
  REFUND_BRANCH_MISMATCH: 'فرع الفاتورة لا يطابق فرع العملية.',
  REFUND_CONSUMER_MISMATCH: 'عميل الفاتورة لا يطابق صاحب عملية الدفع.',
  REFUND_METADATA_MISMATCH: 'بيانات ربط الطلب لا تطابق العملية المحفوظة.',
  REFUND_LINK_AMOUNT_MISMATCH: 'مبلغ رابط الدفع أو عملته لا يطابقان الطلب.',
  REFUND_INVOICE_AMOUNT_MISMATCH: 'مبلغ الفاتورة أو عملتها لا يطابقان الطلب.',
  REFUND_PAYMENT_INVOICE_MISMATCH: 'لم تثبت تبعية الدفعة لهذه الفاتورة.',
  REFUND_PAYMENT_ID_MISMATCH: 'مرجع الدفعة لا يطابق العملية المحفوظة.',
  REFUND_PAYMENT_AMOUNT_MISMATCH: 'مبلغ الدفعة أو عملتها لا يطابقان السجل.',
  REFUND_PAYMENT_STATUS_MISMATCH: 'حالة الدفعة لدى المزود لا تسمح بتأكيد الاسترداد.',
  REFUND_LEDGER_MISMATCH: 'مبالغ التحصيل أو الاسترداد تختلف عن السجل. تحقق من العملية أولًا.',
  REFUND_EXCEEDS_REMAINING: 'المبلغ يتجاوز المتاح لدى المزود. حدّث العملية واختر المبلغ المتبقي.',
  REFUND_IDENTITY_MISMATCH: 'تعذّرت مطابقة بيانات العملية. هذا المرجع لا يحدد الحقل المختلف.',
  REFUND_EVIDENCE_AMBIGUOUS: 'لم يتأكد ارتباط نتيجة الاسترداد بهذا الطلب. استخدم التحقق ولا تنشئ طلبًا آخر.',
};
const eventLabels: Record<string, string> = { received: 'تم الاستلام', processing: 'جارٍ التحقق', processed: 'تمت المعالجة', ignored: 'لا يحتاج إجراء', retry: 'بانتظار إعادة التحقق', review: 'تحتاج مراجعة' };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'تعذّر إتمام الطلب. أعد تحديث البيانات.';
const environmentName = (environment: PaymentEnvironment) => environment === 'live' ? 'الدفع الفعلي' : 'الاختبار';

function Status({ status }: { status: PaymentAttemptStatus }) {
  return <span className={'payment-status payment-status-' + status}>{statusLabels[status]}</span>;
}

function TestCheckout({ busy, setBusy }: { busy: boolean; setBusy: (value: boolean) => void }) {
  const [orders, setOrders] = useState<SubscriptionOrder[]>([]), [orderId, setOrderId] = useState('');
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [result, setResult] = useState<PaymentResponse | null>(null);
  const submitted = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetchJson<SubscriptionCatalog>('/api/subscriptions', { signal: controller.signal }).then(catalog => {
      if (controller.signal.aborted) return;
      const available = catalog.orders.filter(order => order.status === 'pending' && order.totalMinor >= 100);
      setOrders(available); setOrderId(available[0]?.id || '');
    }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  async function prepare(event: FormEvent) {
    event.preventDefault();
    if (!orderId || busy || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    const existing = submitted.current.get(orderId);
    try {
      if (existing) setResult(await fetchJson<PaymentResponse>('/api/payments?' + new URLSearchParams({ orderId })));
      else {
        const key = clientRequestId(); submitted.current.set(orderId, key);
        setResult(await postJson<PaymentResponse>('/api/payments', { action: 'checkout', environment: 'test', orderId, idempotencyKey: key }));
      }
    } catch (cause) { setError(errorMessage(cause)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const url = result?.payment?.environment === 'test' && result.payment.status === 'ready' && result.payment.checkoutUrl ? safeCheckoutUrl(result.payment.checkoutUrl) : null;
  return <details className="payment-settings"><summary><ShieldCheck size={19} /><span>تجربة صفحة الدفع بحساب المالك</span></summary><div className="payment-settings-body">
    <p className="payment-note">اختر طلبًا معلقًا من حسابك. يُنشأ له رابط اختبار فقط، ولا تُفعّل نتيجة الاختبار الاشتراك.</p>
    {loading ? <p role="status" className="payment-note">نحمّل طلبات حسابك…</p> : orders.length ? <form className="payment-filters" onSubmit={prepare}><select aria-label="طلب اختبار الدفع" value={orderId} disabled={busy} onChange={event => { setOrderId(event.target.value); setResult(null); setError(''); }}>{orders.map(order => <option key={order.id} value={order.id}>{order.planName} · {money(order.totalMinor)} · {date(order.createdAt)}</option>)}</select><button className="sub-admin-button" type="submit" disabled={busy || !orderId}>{submitted.current.has(orderId) ? 'عرض نتيجة طلب الاختبار' : 'تجهيز رابط الاختبار'}</button></form> : <p className="payment-note">لا يوجد طلب مناسب بحسابك. أنشئ طلب باقة مدفوعة من صفحة الباقات ثم عد إلى هذا التبويب.</p>}
    {error && <p role="alert" className="subscription-error">{error}</p>}{result && <p role="status" className="payment-note">{result.message}</p>}
    {url && <a className="sub-admin-button primary" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">فتح صفحة الدفع للاختبار<ExternalLink size={15} /></a>}
  </div></details>;
}

function GatewaySettings({ data, busy, mutate }: { data: PaymentAdminData; busy: boolean; mutate: Mutate }) {
  const { settings, readiness, canManage } = data;
  const [enabled, setEnabled] = useState(settings.enabled);
  const [branch, setBranch] = useState(settings.branchId || '');
  const [title, setTitle] = useState(settings.checkoutTitle);
  const [description, setDescription] = useState(settings.checkoutDescription);
  const [vat, setVat] = useState(settings.vatExempt === null ? '' : settings.vatExempt ? 'exempt' : 'included');
  const allKeys = readiness.apiKey && readiness.apiSecret && readiness.webhookSecret;
  const connectionReady = Boolean(settings.connectionVerifiedAt && settings.organizationId);
  const canEnable = allKeys && connectionReady && vat !== '' && branch.trim() === (settings.branchId || '');
  const locked = busy || !canManage;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canManage || busy || (enabled && !canEnable)) return;
    await mutate({ action: 'saveSettings', environment: data.environment, revision: settings.revision, enabled, branchId: branch.trim() || null, publicOrigin: settings.publicOrigin, checkoutTitle: title.trim(), checkoutDescription: description.trim(), vatExempt: vat === '' ? null : vat === 'exempt' });
  }
  return <details className="payment-settings" open={!settings.connectionVerifiedAt}>
    <summary><ShieldCheck size={19} /><span>إعدادات StreamPay وجاهزية الربط</span><span className={'payment-status ' + (settings.enabled ? 'payment-status-paid' : '')}>{settings.enabled ? 'استقبال الطلبات مفعّل' : 'استقبال الطلبات معطّل'}</span></summary>
    <div className="payment-settings-body">
      <div className="payment-readiness" aria-label="جاهزية مفاتيح الخادم">
        {([['apiKey', 'مفتاح API'], ['apiSecret', 'سر API'], ['webhookSecret', 'توقيع الإشعارات']] as const).map(([key, label]) => <span key={key} className={readiness[key] ? 'ready' : ''}>{readiness[key] ? <CheckCircle2 size={15} /> : <FileClock size={15} />}{label}<b>{readiness[key] ? 'مُعدّ' : 'غير مُعدّ'}</b></span>)}
      </div>
      {!allKeys && <p className="payment-note">أكمل بيانات بيئة {environmentName(data.environment)} من قسم «بيانات الربط الآمنة» أعلاه، ثم افحص الاتصال.</p>}
      <div className="payment-connection">
        <div><strong>{connectionReady ? 'هوية حساب StreamPay متحققة' : 'يلزم التحقق من حساب StreamPay'}</strong><small>{connectionReady ? 'آخر تحقق: ' + date(settings.connectionVerifiedAt) : 'يتحقق الخادم من المؤسسة وبيئة الحساب قبل إتاحة الدفع.'}</small>{settings.organizationId && <code>{settings.organizationId}</code>}</div>
        {canManage && <button className="sub-admin-button" type="button" disabled={busy || !readiness.apiKey || !readiness.apiSecret} onClick={() => void mutate({ action: 'verifyConnection', environment: data.environment })}><ShieldCheck size={16} />فحص الاتصال</button>}
      </div>
      <form onSubmit={save}>
        <div className="payment-fields">
          <label>عنوان صفحة الدفع<input required minLength={2} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} disabled={locked} /></label>
          <label>معرّف الفرع <small>اختياري</small><input dir="ltr" maxLength={36} value={branch} onChange={event => setBranch(event.target.value)} disabled={locked} placeholder="UUID" /><small>احفظ الفرع ثم افحص الاتصال. لا يمكن تبديل ربط له عمليات سابقة.</small></label>
          <label className="payment-field-wide">وصف صفحة الدفع<textarea rows={2} maxLength={512} value={description} onChange={event => setDescription(event.target.value)} disabled={locked} /></label>
          <label>معاملة ضريبة القيمة المضافة<select value={vat} onChange={event => setVat(event.target.value)} disabled={locked}><option value="">اختر حسب تسجيل منشأتك</option><option value="included">سعر الباقة شامل الضريبة</option><option value="exempt">السعر معفى من الضريبة</option></select><small>يظل إجمالي طلب اللاعب ثابتًا. اختر المعاملة المطابقة لوضع منشأتك.</small></label>
          <label>نطاق العودة إلى الموقع<input dir="ltr" readOnly value={settings.publicOrigin} /><small>رابط العودة لا يثبت التحصيل؛ الخادم يتحقق من StreamPay.</small></label>
        </div>
        <div className="payment-apple"><CreditCard size={19} /><div><strong>Apple Pay عبر صفحة StreamPay</strong><p>{settings.applePayVerifiedAt ? 'تم رصد عملية متحققة عبر Apple Pay في هذه البيئة: ' + date(settings.applePayVerifiedAt) : 'يعتمد ظهوره على تفعيل الخدمة لدى StreamPay والجهاز المستخدم. لم تُرصد عملية متحققة عبر Apple Pay في هذه البيئة بعد.'}</p></div></div>
        {canManage && <div className="payment-settings-footer"><label className="sub-admin-toggle"><input type="checkbox" checked={enabled} disabled={busy || (!enabled && !canEnable)} onChange={event => setEnabled(event.target.checked)} />{data.environment === 'live' ? 'إتاحة الدفع الفعلي للاعبين' : 'إتاحة اختبارات المالك'}</label><button type="submit" className="sub-admin-button primary" disabled={busy || !title.trim() || (enabled && !canEnable)}><Save size={15} />حفظ إعدادات الدفع</button></div>}
        {!settings.enabled && !canEnable && <p className="payment-note">يُتاح التفعيل بعد اكتمال المفاتيح وفحص الاتصال وتحديد معاملة الضريبة.</p>}
      </form>
    </div>
  </details>;
}

function refundAmountMinor(value: string): number {
  const normalized = value.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0)).replace(/٫/g, '.');
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(normalized)) return 0;
  const [whole, fraction = ''] = normalized.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function RefundForm({ transaction, environment, busy, mutate, onClose }: { transaction: AdminPaymentTransaction; environment: PaymentEnvironment; busy: boolean; mutate: Mutate; onClose: () => void }) {
  const available = Math.max(0, transaction.capturedMinor - transaction.refundedMinor);
  const [mode, setMode] = useState<'full' | 'partial'>('full');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('REQUESTED_BY_CUSTOMER');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const key = useRef('');
  const sending = useRef(false);
  const cents = mode === 'full' ? available : refundAmountMinor(amount);
  const amountValid = Number.isSafeInteger(cents) && cents > 0 && cents <= available && cents <= 2_147_483_647;
  const valid = amountValid && note.trim().length >= 2 && note.trim().length <= 450 && confirmed;
  const locked = busy || submitted;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || busy || sending.current) return;
    sending.current = true;
    setSubmitted(true);
    key.current ||= clientRequestId();
    const completed = await mutate({ action: 'refund', transactionId: transaction.id, amountMinor: cents, reason, note: note.trim(), idempotencyKey: key.current });
    if (completed) onClose();
  }
  return <form className="payment-refund-form" onSubmit={submit}>
    <header><h4>استرداد مبلغ للاعب</h4><button type="button" className="sub-admin-icon" aria-label="إغلاق نموذج الاسترداد" onClick={onClose} disabled={busy}><X size={16} /></button></header>
    <p>{environment === 'live' ? 'استرداد فعلي إلى وسيلة دفع اللاعب.' : 'استرداد تجريبي دون إعادة أموال فعلية.'} المتاح وفق آخر تحقق: <strong>{money(available)}</strong></p>
    <div className="payment-refund-modes" role="group" aria-label="نوع الاسترداد">
      <button type="button" aria-pressed={mode === 'full'} disabled={locked} onClick={() => { setMode('full'); setConfirmed(false); }}>كامل المبلغ المتبقي<strong>{money(available)}</strong></button>
      <button type="button" aria-pressed={mode === 'partial'} disabled={locked} onClick={() => { setMode('partial'); setConfirmed(false); }}>استرداد جزئي<small>حدد المبلغ الذي تريد إعادته</small></button>
    </div>
    <div className="payment-fields"><label>مبلغ الاسترداد بالريال<input inputMode="decimal" type="text" dir="ltr" maxLength={12} required readOnly={mode === 'full'} value={mode === 'full' ? (available / 100).toFixed(2) : amount} aria-invalid={mode === 'partial' && amount !== '' && !amountValid} onChange={event => { setAmount(event.target.value); setConfirmed(false); }} disabled={locked} /><small>{mode === 'full' ? 'يُعاد المتبقي فقط بعد خصم أي استرداد سابق.' : 'مثال: ٥٫٢٥ أو 5.25 — حتى منزلتين عشريتين، دون فواصل آلاف.'}</small></label><label>السبب<select value={reason} onChange={event => { setReason(event.target.value); setConfirmed(false); }} disabled={locked}><option value="REQUESTED_BY_CUSTOMER">طلب العميل</option><option value="DUPLICATE">عملية مكررة</option><option value="FRAUDULENT">عملية احتيالية</option><option value="OTHER">سبب آخر</option></select></label><label className="payment-field-wide">ملاحظة الاسترداد<textarea required minLength={2} maxLength={450} rows={2} value={note} onChange={event => { setNote(event.target.value); setConfirmed(false); }} disabled={locked} /></label></div>
    {mode === 'partial' && amount !== '' && !amountValid && <p role="alert" className="subscription-error">أدخل مبلغًا من ٠٫٠١ إلى {money(available)}، دون أكثر من منزلتين عشريتين.</p>}
    {amountValid && <dl className="payment-refund-summary" aria-label="ملخص الاسترداد"><div><dt>سيُسترد الآن</dt><dd>{money(cents)}</dd></div><div><dt>المتبقي بعد الاسترداد</dt><dd>{money(available - cents)}</dd></div></dl>}
    <p className="payment-note">الاسترداد المالي لا يغيّر مدة الاشتراك تلقائيًا. راجع صلاحية اللاعب بعد تأكيد النتيجة.</p>
    {submitted ? <p role="status" className="payment-note">أُرسل الطلب. حدّث تفاصيل العملية وتحقق من سجل الاسترداد قبل أي إجراء جديد.</p> : <label className="payment-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />أؤكد إعادة {money(cents)} إلى وسيلة دفع اللاعب.</label>}
    <button type="submit" className="sub-admin-button danger" disabled={busy || submitted || !valid}><RotateCcw size={15} />تأكيد الاسترداد</button>
  </form>;
}

function RefundReview({ refund, busy, mutate }: { refund: AdminPaymentRefund; busy: boolean; mutate: Mutate }) {
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  if (refund.entitlementAction !== 'review') return <small>تمت مراجعة الاشتراك: {refund.entitlementAction === 'keep' ? 'الإبقاء على الصلاحية' : 'عُدّلت الصلاحية'}</small>;
  return <div className="payment-refund-review">{open ? <form onSubmit={event => { event.preventDefault(); if (note.trim().length >= 2) void mutate({ action: 'reviewRefund', refundId: refund.id, entitlementAction: 'keep', note: note.trim() }); }}><label>سبب الإبقاء على صلاحية الاشتراك<input required minLength={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} disabled={busy} /></label><button className="sub-admin-button" disabled={busy || note.trim().length < 2} type="submit">تأكيد الإبقاء على الصلاحية</button><button className="sub-admin-button" type="button" disabled={busy} onClick={() => setOpen(false)}>إلغاء</button></form> : <><small>صلاحية الاشتراك تحتاج مراجعة منفصلة. يمكن تعديلها من تبويب الاشتراكات.</small><button className="sub-admin-button" type="button" disabled={busy} onClick={() => setOpen(true)}>الإبقاء على الصلاحية الحالية</button></>}</div>;
}

function AttemptDetail({ detail, canManage, busy, mutate, blockedRefunds, onClose }: { detail: PaymentAdminDetail; canManage: boolean; busy: boolean; mutate: Mutate; blockedRefunds: ReadonlySet<string>; onClose: () => void }) {
  const [refunding, setRefunding] = useState<string | null>(null);
  const { attempt } = detail;
  return <section className="payment-detail" aria-label="تفاصيل عملية الدفع">
    <header><div><small>{environmentName(attempt.environment)} · {date(attempt.createdAt)}</small><h3>{attempt.accountName} · {attempt.planName}</h3><bdi>{attempt.email || 'لا يوجد إيميل'}</bdi></div><button className="sub-admin-icon" type="button" onClick={onClose} aria-label="إغلاق تفاصيل الدفع" disabled={busy}><X size={18} /></button></header>
    <div className="payment-detail-summary"><strong>{money(attempt.amountMinor)}</strong><Status status={attempt.status} /><span>{attempt.subscriptionActive ? 'الاشتراك فعّال' : 'الاشتراك غير مفعّل بهذه العملية'}</span></div>
    <p className="payment-note">{attempt.message}</p>
    {attempt.reviewReason && <p className="sub-admin-warning"><TriangleAlert size={16} />{attempt.reviewReason}</p>}
    <dl className="payment-identifiers"><div><dt>مرجع المحاولة</dt><dd><bdi>{attempt.id}</bdi></dd></div><div><dt>مرجع الطلب</dt><dd><bdi>{attempt.orderId}</bdi></dd></div><div><dt>رابط StreamPay</dt><dd><bdi>{attempt.providerLinkId || 'لم يثبت بعد'}</bdi></dd></div>{attempt.lastErrorCode && <div><dt>مرجع التعثر</dt><dd><bdi>{attempt.lastErrorCode}</bdi></dd></div>}</dl>
    {canManage && <button className="sub-admin-button" disabled={busy} type="button" onClick={() => void mutate({ action: 'reconcileAttempt', attemptId: attempt.id })}><RefreshCw size={15} />تحقق الآن من StreamPay</button>}
    <h4>التحصيل والاسترداد</h4>
    {!detail.transactions.length && <p className="payment-note">لا توجد عملية تحصيل متحققة لهذه المحاولة حتى الآن.</p>}
    {detail.transactions.map(transaction => {
      const unresolved = blockedRefunds.has(transaction.id) || detail.refunds.some(refund => refund.transactionId === transaction.id && ['requested', 'submitting', 'unknown', 'review'].includes(refund.status));
      return <article className="payment-transaction" key={transaction.id}>
        <div className="payment-transaction-heading"><div><strong>{money(transaction.capturedMinor)} محصّل</strong><small>{transaction.paymentMethod || 'وسيلة الدفع'} · {date(transaction.paidAt)}</small></div><span>مسترد {money(transaction.refundedMinor)}</span></div>
        <dl className="payment-identifiers"><div><dt>مرجع التحصيل</dt><dd><bdi>{transaction.providerPaymentId}</bdi></dd></div><div><dt>حالة المزود</dt><dd><bdi>{transaction.providerStatus}</bdi></dd></div></dl>
        <p className="payment-note">{transaction.capturedMinor > 0 && transaction.refundedMinor >= transaction.capturedMinor ? 'استُردّ كامل المبلغ.' : 'المتاح للاسترداد: ' + money(Math.max(0, transaction.capturedMinor - transaction.refundedMinor))}</p>
        {canManage && transaction.capturedMinor > transaction.refundedMinor && <button className="sub-admin-button" type="button" disabled={busy || unresolved} onClick={() => setRefunding(refunding === transaction.id ? null : transaction.id)}><RotateCcw size={14} />{unresolved ? 'تحقق من الاسترداد المعلّق أولًا' : 'استرداد كلي أو جزئي'}</button>}
        {canManage && refunding === transaction.id && !unresolved && <RefundForm key={transaction.id} transaction={transaction} environment={attempt.environment} busy={busy} mutate={mutate} onClose={() => setRefunding(null)} />}
      </article>;
    })}
    {detail.refunds.map(refund => <article className="payment-refund-record" key={refund.id}><header><strong>{money(refund.amountMinor)}</strong><span>{refundLabels[refund.status] || refund.status}</span></header><p>{refund.note}</p><small>{date(refund.requestedAt)}</small>{refund.lastErrorCode && <p>{refundErrors[refund.lastErrorCode] || 'تعذّر تأكيد الاسترداد. راجع مرجع التعثر وحالة الطلب.'}<br />مرجع التعثر: <bdi>{refund.lastErrorCode}</bdi></p>}{canManage && ['requested', 'submitting', 'unknown', 'review'].includes(refund.status) && <button className="sub-admin-button" type="button" disabled={busy} onClick={() => void mutate({ action: 'reconcileRefund', refundId: refund.id })}><RefreshCw size={14} />تحقق من نتيجة الاسترداد</button>}{refund.status === 'succeeded' && (canManage ? <RefundReview refund={refund} busy={busy} mutate={mutate} /> : <small>{refund.entitlementAction === 'review' ? 'صلاحية الاشتراك بانتظار مراجعة المالك' : 'تمت مراجعة صلاحية الاشتراك'}</small>)}</article>)}
    <details className="payment-log"><summary>إشعارات StreamPay <span>{detail.events.length}</span></summary>{detail.events.length ? <ol>{detail.events.map(event => <li key={event.id}><div><strong><bdi>{event.eventType}</bdi></strong><small>{date(event.receivedAt)} · {eventLabels[event.status] || event.status} · {event.deliveryCount} وصول</small>{event.lastErrorCode && <small><bdi>{event.lastErrorCode}</bdi></small>}</div>{canManage && ['retry', 'review', 'received'].includes(event.status) && <button className="sub-admin-button" type="button" disabled={busy} onClick={() => void mutate({ action: 'retryWebhook', eventId: event.id })}>إعادة التحقق</button>}</li>)}</ol> : <p className="payment-note">لم تصل إشعارات مرتبطة بهذه المحاولة.</p>}</details>
    <details className="payment-log"><summary>سجل إجراءات الإدارة <span>{detail.audit.length}</span></summary>{detail.audit.length ? <ol>{detail.audit.map(item => <li key={item.id}><div><strong>{item.action}</strong><small>{item.actorName || 'الخادم'} · {date(item.createdAt)}</small><p>{item.details}</p></div></li>)}</ol> : <p className="payment-note">لا توجد إجراءات مسجلة بعد.</p>}</details>
  </section>;
}

export default function PaymentsAdmin() {
  const [environment, setEnvironment] = useState<PaymentEnvironment>('live');
  const [data, setData] = useState<PaymentAdminData | null>(null);
  const [detail, setDetail] = useState<PaymentAdminDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [status, setStatus] = useState(''), [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true), [detailLoading, setDetailLoading] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [revision, setRevision] = useState(0);
  const [noticePending, setNoticePending] = useState(false);
  const [blockedRefunds, setBlockedRefunds] = useState<ReadonlySet<string>>(() => new Set());
  const actionLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({ environment, search: query, status, offset: String(offset), limit: '30' });
    void fetchJson<PaymentAdminData>('/api/admin-payments?' + params, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [environment, query, status, offset, revision]);
  useEffect(() => {
    if (!selectedId) { setDetail(null); setDetailLoading(false); return; }
    const controller = new AbortController();
    setDetailLoading(true); setDetail(null);
    void fetchJson<{ detail: PaymentAdminDetail }>('/api/admin-payments?' + new URLSearchParams({ environment, attemptId: selectedId }), { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setDetail(result.detail); }).catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [environment, selectedId, revision]);
  const mutate = useCallback(async (body: Mutation) => {
    if (actionLock.current || !data?.canManage) return false;
    actionLock.current = true; setBusy(true); setError(''); setNotice('');
    if (body.action === 'refund' && typeof body.transactionId === 'string') setBlockedRefunds(current => new Set(current).add(body.transactionId as string));
    try {
      // Identity checks and a provider response can exceed the ordinary 15-second UI timeout.
      // A financial POST is sent once; an uncertain response is reconciled, never resubmitted.
      const result = body.action === 'refund' || body.action === 'reconcileRefund'
        ? await fetchJson<{ message: string; status?: string }>('/api/admin-payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), timeoutMs: 90_000 })
        : await postJson<{ message: string; status?: string }>('/api/admin-payments', body);
      if (mounted.current) {
        if (result.status === 'failed' || result.status === 'cancelled') setError(result.message || 'لم يُنفّذ الطلب.');
        else {
          setNoticePending(['requested', 'submitting', 'unknown', 'review'].includes(result.status || ''));
          setNotice(result.message || 'حُفظ الإجراء.');
        }
      }
      if (mounted.current && ['succeeded', 'failed', 'cancelled'].includes(result.status || '')) {
        const transactionId = body.action === 'refund' ? body.transactionId : detail?.refunds.find(refund => refund.id === body.refundId)?.transactionId;
        if (typeof transactionId === 'string') setBlockedRefunds(current => { const next = new Set(current); next.delete(transactionId); return next; });
      }
      return true;
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause));
      return false;
    } finally {
      actionLock.current = false;
      if (mounted.current) { setBusy(false); setRevision(value => value + 1); }
    }
  }, [data?.canManage, detail]);
  function selectEnvironment(next: PaymentEnvironment) {
    if (busy || next === environment) return;
    setEnvironment(next); setData(null); setDetail(null); setSelectedId(null); setOffset(0); setNotice(''); setError('');
  }
  return <section className="payments-admin" aria-label="إدارة المدفوعات">
    <header className="payment-heading"><div><h3><CreditCard size={22} />المدفوعات</h3><p>التحصيل، الاسترداد، وحالة الربط في مكان واحد.</p></div><button type="button" className="sub-admin-button" disabled={loading || busy} onClick={() => { setError(''); setRevision(value => value + 1); }}><RefreshCw size={15} />تحديث المدفوعات</button></header>
    <div className="payment-environments" role="group" aria-label="بيئة الدفع"><button type="button" aria-pressed={environment === 'live'} disabled={busy} onClick={() => selectEnvironment('live')}>الدفع الفعلي</button><button type="button" aria-pressed={environment === 'test'} disabled={busy} onClick={() => selectEnvironment('test')}>بيئة الاختبار</button></div>
    {environment === 'test' && <p className="payment-test-banner"><ShieldCheck size={18} />بيئة الاختبار لا تُفعّل اشتراكًا ولا تدخل في إجمالي الدفع الفعلي.</p>}
    {error && <p className="subscription-error" role="alert"><TriangleAlert size={17} />{error}</p>}{notice && <p className={'subscription-notice' + (noticePending ? ' payment-pending-notice' : '')} role="status">{noticePending ? <FileClock size={17} /> : <CheckCircle2 size={17} />}{notice}</p>}
    {loading && !data ? <div className="subscription-loading" role="status"><LoaderCircle size={24} /><p>نحمّل بيانات المدفوعات…</p></div> : !data ? <p className="subscription-empty">تعذّر تحميل المدفوعات. حدّث الصفحة للمحاولة.</p> : <>
      {!data.canManage && <p className="payment-note"><ShieldCheck size={15} />عرض فقط. إعدادات البوابة والاسترداد متاحة لمالك المنصة.</p>}
      <div className="payment-totals"><article><CircleDollarSign size={19} /><span>المبالغ المحصّلة</span><strong>{money(data.totals.capturedMinor)}</strong></article><article><RotateCcw size={19} /><span>المبالغ المستردة</span><strong>{money(data.totals.refundedMinor)}</strong></article><article><CreditCard size={19} /><span>المحصّل بعد الاسترداد</span><strong>{money(data.totals.netMinor)}</strong></article><article><FileClock size={19} /><span>قيد الانتظار · تحتاج مراجعة</span><strong>{data.totals.pending.toLocaleString('ar-SA')} <small>·</small> {data.totals.review.toLocaleString('ar-SA')}</strong></article></div>
      <p className="payment-note">الأرقام من عمليات StreamPay المتحققة في {environmentName(environment)}، قبل خصم رسوم المزود.</p>
      {data.canManage && <p className="payment-note"><RotateCcw size={15} />لإعادة مبلغ: ابحث عن اللاعب، افتح عمليته، ثم اختر «استرداد كلي أو جزئي». يظهر سجل الاسترداد داخل العملية نفسها.</p>}
      <PaymentCredentials key={environment + ":credentials:" + data.settings.revision} data={data} busy={busy} mutate={mutate} />
      <GatewaySettings key={environment + ':' + data.settings.revision} data={data} busy={busy} mutate={mutate} />
      {environment === 'test' && data.canManage && data.settings.enabled && <TestCheckout busy={busy} setBusy={setBusy} />}
      {!!data.events?.length && <details className="payment-settings"><summary><FileClock size={19} /><span>إشعارات تحتاج متابعة في هذه البيئة</span><span className="payment-status">{data.events.length}</span></summary><div className="payment-settings-body"><p className="payment-note">تشمل الإشعارات التي لم تُربط بمحاولة دفع بعد. أعد التحقق بعد مراجعة الحالة لدى StreamPay.</p><div className="payment-log"><ol>{data.events.map(event => <li key={event.id}><div><strong><bdi>{event.eventType}</bdi></strong><small>{date(event.receivedAt)} · {eventLabels[event.status] || event.status}</small><small><bdi>{event.id}</bdi></small>{event.lastErrorCode && <small><bdi>{event.lastErrorCode}</bdi></small>}</div>{data.canManage && ['retry', 'review', 'received'].includes(event.status) && <button className="sub-admin-button" disabled={busy} type="button" onClick={() => void mutate({ action: 'retryWebhook', eventId: event.id })}>إعادة التحقق</button>}</li>)}</ol></div></div></details>}
      <form className="payment-filters" onSubmit={event => { event.preventDefault(); setQuery(search.trim()); setOffset(0); }}><label className="payment-search"><Search size={17} /><input type="search" aria-label="البحث في المدفوعات" placeholder="اسم اللاعب، إيميله، أو مرجع الطلب" value={search} onChange={event => setSearch(event.target.value)} maxLength={200} /></label><select aria-label="حالة الدفع" value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }} disabled={busy}><option value="">كل الحالات</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><button className="sub-admin-button" type="submit" disabled={loading || busy}>بحث</button></form>
      {detailLoading && <p className="payment-note" role="status"><LoaderCircle size={17} />نحمّل تفاصيل العملية…</p>}
      {detail && <AttemptDetail key={detail.attempt.id} detail={detail} canManage={data.canManage} busy={busy} mutate={mutate} blockedRefunds={blockedRefunds} onClose={() => setSelectedId(null)} />}
      <div className="payment-attempts" aria-busy={loading}>{data.attempts.length ? data.attempts.map(attempt => <button key={attempt.id} type="button" className={'payment-attempt ' + (selectedId === attempt.id ? 'selected' : '')} disabled={busy} onClick={() => setSelectedId(attempt.id)}><span className="payment-attempt-icon"><CreditCard size={20} /></span><span className="payment-attempt-person"><strong>{attempt.accountName}</strong><small>{attempt.planName} · {date(attempt.createdAt)}</small><bdi>{attempt.email}</bdi></span><span className="payment-attempt-value"><strong>{money(attempt.amountMinor)}</strong><Status status={attempt.status} /></span><ChevronLeft size={17} /></button>) : <p className="subscription-empty">لا توجد عمليات تطابق البحث في هذه البيئة.</p>}</div>
      <div className="sub-admin-pagination"><button className="sub-admin-button" type="button" disabled={loading || busy || offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}><ChevronRight size={15} />السابق</button><small>صفحة {(Math.floor(offset / 30) + 1).toLocaleString('ar-SA')}</small><button className="sub-admin-button" type="button" disabled={loading || busy || !data.hasMore} onClick={() => setOffset(offset + 30)}>التالي<ChevronLeft size={15} /></button></div>
      <p className="payment-note"><ExternalLink size={14} /><a href="https://docs.streampay.sa/" target="_blank" rel="noopener noreferrer">توثيق StreamPay</a></p>
    </>}
  </section>;
}
