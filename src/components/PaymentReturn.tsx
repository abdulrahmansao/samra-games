'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CreditCard, Gamepad2, LoaderCircle, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import { ApiFailure, fetchJson } from '@/lib/client-api';
import type { PaymentResponse, PublicPaymentAttempt } from '@/lib/payment-types';
import SubscriptionCountdown from './SubscriptionCountdown';
import './payment-return.css';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TERMINAL = new Set(['paid', 'failed', 'cancelled', 'expired', 'review']);
export type PaymentReturnSearch = { attempt?: string; invoice_id?: string; payment_id?: string };

/** Callback parameters are only references. A redirect never proves that money was collected. */
export function paymentReturnSearch(search: Record<string, unknown>): PaymentReturnSearch {
  const id = (value: unknown) => typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : undefined;
  return { attempt: id(search.attempt), invoice_id: id(search.invoice_id), payment_id: id(search.payment_id) };
}

/** Defence in depth: the server independently validates every provider-issued URL. */
export function safeCheckoutUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (value.length > 2048 || url.protocol !== 'https:' || url.hostname !== 'streampay.sa' || url.port || url.username || url.password || url.hash || !/^\/(?:s|ds)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return null;
    return url.toString();
  } catch { return null; }
}

function stateCopy(payment: PublicPaymentAttempt | null, busy: boolean) {
  if (payment?.environment === 'test') return {
    title: payment.status === 'paid' ? 'اكتمل اختبار الدفع' : 'متابعة دفعة تجريبية',
    message: 'هذه عملية في وضع الاختبار. لا تفعّل اشتراكًا حقيقيًا.',
  };
  if (payment?.status === 'paid' && payment.subscriptionActive) return { title: 'باقتك جاهزة للّمة!', message: 'تأكدنا من الدفع وتفعيل باقتك. حان وقت اللعب.' };
  if (payment?.status === 'paid') return { title: 'تأكدنا من الدفع', message: 'تحتاج حالة الاشتراك مراجعة الإدارة. لا تعِد الدفع لهذا الطلب.' };
  if (payment?.status === 'review') return { title: 'دفعتك تحت المراجعة', message: 'حُفظت تفاصيل المحاولة للإدارة. لا تعِد الدفع حتى تتضح النتيجة.' };
  if (payment && ['failed', 'cancelled', 'expired'].includes(payment.status)) return { title: 'لم يكتمل الدفع', message: 'راجع حالة الطلب في باقاتك قبل بدء محاولة أخرى.' };
  if (payment?.status === 'unknown') return { title: 'ننتظر تأكيد بوابة الدفع', message: 'لم تصلنا نتيجة مؤكدة بعد. يمكنك العودة لاحقًا للتحقق دون إعادة الدفع.' };
  return { title: busy ? 'نتأكد من دفعتك…' : 'بانتظار تأكيد الدفع', message: 'نحدّث حالة الطلب من بوابة الدفع. لا تحتاج إلى الدفع مرة أخرى.' };
}

export default function PaymentReturn({ attempt, invoice_id, payment_id }: PaymentReturnSearch) {
  const [payment, setPayment] = useState<PublicPaymentAttempt | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [loginRequired, setLoginRequired] = useState(false);
  const [run, setRun] = useState(0);
  const sequence = useRef(0);

  useEffect(() => {
    const current = ++sequence.current;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelWait: (() => void) | undefined;
    const active = () => !controller.signal.aborted && sequence.current === current;
    const wait = (delay=2000) => new Promise<void>(resolve => { cancelWait = resolve; timer = setTimeout(resolve, delay); });
    if (!attempt || !UUID.test(attempt)) { setPayment(null); setBusy(false); setLoginRequired(false); setError('رابط متابعة الدفع غير مكتمل. افتح سجل باقاتك للتحقق من طلبك.'); return () => controller.abort(); }
    setPayment(null); setError(''); setLoginRequired(false); setBusy(true);
    async function check() {
      try {
        // All hints must belong to this account's saved attempt; only the server can verify them.
        let failures=0;
        for (let checks = 0; checks<30&&active(); checks++) {
          let result:PaymentResponse;
          try{
            result=checks===0?await fetchJson<PaymentResponse>('/api/payments', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, timeoutMs: 60000,
              body: JSON.stringify({ action: 'verify', attemptId: attempt, ...(invoice_id ? { invoiceId: invoice_id } : {}), ...(payment_id ? { paymentId: payment_id } : {}) }),
            }):await fetchJson<PaymentResponse>('/api/payments?attemptId='+encodeURIComponent(attempt!),{signal:controller.signal,timeoutMs:60000});
            failures=0;
          }catch(cause){
            // Recovery only reads the saved attempt. Never resubmit checkout/refund.
            if(!active())return;
            if(!(cause instanceof ApiFailure)||![0,408,502,503,504].includes(cause.status)||++failures>=4||checks===29)throw cause;
            setError('تأخر تأكيد الدفع. نعيد التحقق تلقائيًا؛ لا تدفع مرة أخرى.');
            await wait(Math.min(8000,2000*2**(failures-1)));continue;
          }
          if(!active())return;
          if (!result.payment || result.payment.id !== attempt) throw new Error('تعذّر العثور على هذه المحاولة في حسابك. راجع سجل باقاتك.');
          setPayment(result.payment);setError('');
          if (TERMINAL.has(result.payment.status) || checks >= 29) break;
          await wait(checks<10?2000:4000);
        }
      } catch (cause) {
        if (!active()) return;
        setLoginRequired(cause instanceof ApiFailure && cause.status === 401);
        setError(cause instanceof Error ? cause.message : 'تعذّر التحقق الآن. يمكنك المحاولة مجددًا.');
      } finally { if (active()) setBusy(false); }
    }
    void check();
    return () => { controller.abort(); clearTimeout(timer); cancelWait?.(); };
  }, [attempt, invoice_id, payment_id, run]);

  const success = payment?.environment === 'live' && payment.status === 'paid' && payment.subscriptionActive;
  const warning = !!error || payment?.status === 'review' || payment?.status === 'unknown';
  const copy = stateCopy(payment, busy);
  const checkoutUrl = payment && ['ready','pending'].includes(payment.status) && payment.checkoutUrl ? safeCheckoutUrl(payment.checkoutUrl) : null;
  function prepareLogin() { try { sessionStorage.setItem('samar-login-return', 'subscriptions'); } catch { /* Login still works without browser storage. */ } }

  return <main className="payment-return" dir="rtl">
    <a className="payment-return-brand" href="/"><Gamepad2 size={26} /><span>ألعاب سمرة</span></a>
    <section className={'payment-return-card' + (success ? ' success' : warning ? ' warning' : '')} aria-labelledby="payment-return-title" aria-busy={busy}>
      <div className="payment-return-icon" aria-hidden="true">{success ? <Check /> : busy ? <LoaderCircle className="payment-return-spinner" /> : warning ? <TriangleAlert /> : <CreditCard />}</div>
      {payment?.environment === 'test' && <span className="payment-return-test">وضع الاختبار</span>}
      <h1 id="payment-return-title">{loginRequired ? 'ادخل لمتابعة طلبك' : !attempt ? 'نحتاج رابط الطلب' : copy.title}</h1>
      <p className="payment-return-intro">{loginRequired ? 'سجّل الدخول بالحساب الذي طلبت منه الباقة، ثم تحقّق من الدفع في سجل باقاتك.' : copy.message}</p>
      {error && <p className="payment-return-error" role="alert">{error}</p>}
      {payment && <div className="payment-return-summary"><span>قيمة الطلب</span><strong>{(payment.amountMinor / 100).toLocaleString('ar-SA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <small>ر.س</small></strong><p role="status">{payment.message}</p></div>}
      <div className="payment-return-actions">
        {success && payment.subscriptionPeriod && <SubscriptionCountdown expiresAt={payment.subscriptionPeriod.expiresAt} serverNow={payment.subscriptionPeriod.serverNow} />}
        {loginRequired ? <a className="payment-return-button" href="/#login" onClick={prepareLogin}>الدخول بالإيميل<ArrowRight size={17} /></a> : success ? <a className="payment-return-button" href="/">يلا نلعب<Gamepad2 size={18} /></a> : <button type="button" className="payment-return-button" disabled={busy || !attempt} onClick={() => setRun(value => value + 1)}><RefreshCw size={17} />{busy ? 'جارٍ التحقق…' : 'تحقّق من حالة الدفع'}</button>}
        {!busy && checkoutUrl && <a className="payment-return-button secondary" href={checkoutUrl} referrerPolicy="no-referrer">العودة لصفحة الدفع<CreditCard size={17} /></a>}
        <a className="payment-return-back" href="/#subscriptions">العودة إلى باقاتي<ArrowRight size={16} /></a>
      </div>
      <p className="payment-return-assurance"><ShieldCheck size={16} />حالة الدفع تُؤكّد من بوابة الدفع مباشرة.</p>
    </section>
  </main>;
}
