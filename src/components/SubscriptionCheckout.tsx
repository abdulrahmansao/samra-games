'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { BadgePercent, CheckCircle2, ChevronLeft, CreditCard, LoaderCircle, RefreshCw, ShieldCheck, TicketCheck, TriangleAlert, X } from 'lucide-react';
import type { SubscriptionPlan, SubscriptionQuote } from '@/lib/subscription-types';
import type { PublicPaymentAttempt } from '@/lib/payment-types';
import { subscriptionDuration } from '@/lib/subscription-presentation';

export type CheckoutPhase = 'idle' | 'order' | 'link' | 'verify' | 'redirect';
export const checkoutCanContinue = (payment?: PublicPaymentAttempt | null) => !payment || ['failed','cancelled','expired'].includes(payment.status) || (['ready','pending'].includes(payment.status) && !!payment.checkoutUrl);
const money = (minor: number) => (minor / 100).toLocaleString('ar-SA', { maximumFractionDigits: 2 }) + ' ر.س';
type Props = {
  plan: SubscriptionPlan; quote: SubscriptionQuote | null; quoting: boolean; busy: boolean; phase: CheckoutPhase;
  online: boolean; active: boolean; orderCreated: boolean; payment?: PublicPaymentAttempt | null;
  coupon: string; couponDraft: string; error: string; quoteError: string; notice: string;
  onCouponChange: (value: string) => void; onApply: () => void; onRetryQuote: () => void;
  onSubmit: () => void; onVerify: () => void; onClose: () => void; onRestoreFocus: () => void;
};
export default function SubscriptionCheckout(props: Props) {
  const { plan, quote, quoting, busy, phase, online, active, orderCreated, payment, coupon, couponDraft, error, quoteError, notice } = props;
  const pay = !plan.isTrial && online && !!quote && quote.totalMinor >= 100;
  const verify = orderCreated && !!payment && !checkoutCanContinue(payment);
  const phaseText = phase === 'order' ? 'نحفظ طلبك…' : phase === 'verify' ? 'نتحقق من حالة الدفع…' : phase === 'redirect' ? 'نفتح صفحة الدفع الآمنة…' : 'نجهّز رابط الدفع الآمن…';
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) props.onClose(); }}>
    <Dialog.Portal><Dialog.Overlay className="subscription-checkout-overlay" />
      <Dialog.Content className="subscription-checkout-dialog" dir="rtl" aria-busy={busy}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onInteractOutside={event => { if (busy) event.preventDefault(); }}
        onCloseAutoFocus={event => { event.preventDefault(); props.onRestoreFocus(); }}>
        <header className="subscription-checkout-heading"><span><ShieldCheck size={17} />{plan.isTrial ? 'تفعيل التجربة' : 'تأكيد الباقة'}</span><Dialog.Close className="subscription-checkout-close" aria-label="إغلاق اختيار الباقة" disabled={busy}><X size={18} /></Dialog.Close></header>
        <Dialog.Title className="subscription-checkout-name">{plan.name}</Dialog.Title>
        <Dialog.Description className="subscription-checkout-description">{plan.isTrial ? `تجربة ${subscriptionDuration(plan.durationMinutes)}: مباراة لكل لعبة، وثلاث لمافيا ولغز منتصف الليل.` : `${subscriptionDuration(plan.durationMinutes)} من اللعب · بدون تجديد تلقائي`}</Dialog.Description>
        {!plan.isTrial && <p className="subscription-checkout-timing">{active ? 'تُضاف المدة بعد انتهاء اشتراكك الحالي.' : 'تبدأ المدة بعد تأكيد الدفع وتفعيل الباقة.'}</p>}
        {!plan.isTrial && !orderCreated && <details className="subscription-checkout-coupon"><summary><BadgePercent size={16} />عندك كود خصم؟{coupon && <span>{coupon}</span>}</summary>
          <form className="subscription-coupon-form" onSubmit={event => { event.preventDefault(); props.onApply(); }}><label htmlFor="subscription-coupon">كود الخصم</label><div className="subscription-coupon-input"><input id="subscription-coupon" value={couponDraft} onChange={event => props.onCouponChange(event.target.value)} placeholder="اكتب الكود هنا" autoComplete="off" maxLength={40} disabled={busy || quoting} /><button type="submit" disabled={busy || quoting}>{quoting ? 'نتحقق…' : couponDraft.trim() ? 'تطبيق' : 'بدون كود'}</button></div></form>
        </details>}
        {quoteError && <div className="subscription-error" role="alert"><TriangleAlert size={18} /><div>{quoteError}<button className="subscription-quote-retry" type="button" onClick={props.onRetryQuote} disabled={busy || quoting}>المتابعة بدون كود خصم</button></div></div>}
        {quote && coupon && !plan.isTrial && <p className="subscription-notice" role="status"><BadgePercent size={17}/><span>الكود المطبّق: <bdi>{coupon}</bdi> · خصم {quote.discountPercent.toLocaleString('ar-SA')}٪</span></p>}
        {quote && <div className="subscription-checkout-amount">{quote.discountMinor > 0 && <p><span>قيمة الباقة <s>{money(quote.priceMinor)}</s></span><span>خصم {money(quote.discountMinor)}</span></p>}<div><span>الإجمالي</span><strong>{quote.totalMinor === 0 ? 'مجانًا' : money(quote.totalMinor)}</strong></div></div>}
        {quoting && <p className="subscription-checkout-progress" role="status"><LoaderCircle size={18} />نحسب قيمة الباقة…</p>}
        {error && <div className="subscription-error" role="alert"><TriangleAlert size={18} /><span>{error}</span></div>}
        {notice && !busy && !error && <div className={payment && payment.status !== 'paid' ? 'subscription-checkout-status' : 'subscription-notice'} role="status">{payment && payment.status !== 'paid' ? <CreditCard size={18} /> : <CheckCircle2 size={18} />}<span>{notice}</span></div>}
        {busy && <div className="subscription-checkout-progress" role="status"><LoaderCircle size={19} /><div><strong>{phaseText}</strong><small>طلبك محفوظ. انتظر قليلًا؛ لا تحتاج ضغط الزر مرة أخرى.</small></div></div>}
        <footer className="subscription-checkout-footer">
          {(!orderCreated || pay || verify) && <button className="subscription-button" type="button" disabled={busy || quoting || !quote} onClick={verify ? props.onVerify : props.onSubmit}>
            {busy ? <><LoaderCircle size={18} />{phaseText}</> : verify ? <><RefreshCw size={17} />تحقّق من الدفع</> : plan.isTrial ? <><TicketCheck size={17} />تفعيل التجربة الآن</> : pay ? <><CreditCard size={18} />{payment && ['failed','cancelled','expired'].includes(payment.status) ? 'إعادة محاولة الدفع' : 'المتابعة للدفع'}<ChevronLeft size={17} /></> : <>إرسال طلب الاشتراك<ChevronLeft size={17} /></>}
          </button>}
          <small>{plan.isTrial ? 'بالتفعيل تبدأ مدة تجربتك مباشرة.' : pay ? 'دفع آمن عبر StreamPay. تظهر وسائل الدفع المتاحة في الخطوة التالية.' : quote?.totalMinor === 0 ? 'طلب بدون تكلفة، تراجعه الإدارة للتفعيل.' : 'الطلب محفوظ للمراجعة اليدوية؛ الدفع الإلكتروني غير متاح لهذا الطلب.'}</small>
          {orderCreated && <span className="subscription-checkout-saved">يمكنك العودة للطلب من «سجل باقاتك».</span>}
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
