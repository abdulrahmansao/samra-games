'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowRight, CheckCircle2, ChevronLeft, Clock3, CreditCard, Crown, Gamepad2, Gift, HeartHandshake, History, Infinity as InfinityIcon, LoaderCircle, MoonStar, Mail, RefreshCw, ShieldCheck, Sparkles, TicketCheck, TriangleAlert, UsersRound, X } from 'lucide-react';
import type { SubscriptionPlan as Plan, SubscriptionEntitlement as Entitlement, SubscriptionOrder as Order, SubscriptionCatalog as Catalog, SubscriptionQuote as Quote } from '@/lib/subscription-types';
import { siteContent } from '@/lib/site-content';
import { TRIAL_GAME_NAMES } from '@/lib/trial-policy';
import type { RoomKind } from '@/lib/room-types';
import { subscriptionDuration } from '@/lib/subscription-presentation';
import type { SiteSettings } from '@/lib/types';
import type { PaymentResponse, PublicPaymentAttempt } from '@/lib/payment-types';
import { safeCheckoutUrl } from './PaymentReturn';
import { ApiFailure, fetchJson } from '@/lib/client-api';
import SubscriptionCheckout, { checkoutCanContinue, type CheckoutPhase } from './SubscriptionCheckout';
import SubscriptionCountdown from './SubscriptionCountdown';
import './subscriptions.css';

export type SubscriptionsPanelProps = { onRequireLogin?: () => void; onActivated?: () => void; onExit?: () => void; settings?: SiteSettings };

const number = (value: number) => value.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const money = (minor: number) => number(minor / 100) + ' ر.س';
const date = (value: number) => new Date(value).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
const orderStatus: Record<Order['status'], string> = { pending: 'بانتظار التفعيل', active: 'تم التفعيل', cancelled: 'ملغي', revoked: 'أُلغي الاشتراك' };
function remaining(expiresAt: number, now: number) {
  const minutes = Math.max(0, Math.ceil((expiresAt - now) / 60000));
  if (!minutes) return 'انتهت الباقة';
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
  if (days) return `متبقّي ${number(days)} يوم${hours ? ` و${number(hours)} ساعة` : ''}`;
  return hours ? `متبقّي ${number(hours)} ساعة و${number(rest)} دقيقة` : `متبقّي ${number(minutes)} دقيقة`;
}
function errorText(cause: unknown) {
  const message = cause instanceof TypeError ? 'تعذّر الاتصال. تأكد من الشبكة ثم حاول مرة أخرى.' : cause instanceof Error ? cause.message : 'تعذّر إتمام الطلب.';
  return cause instanceof ApiFailure && cause.reference ? message + ' مرجع المشكلة: ' + cause.reference : message;
}

export default function SubscriptionsPanel({ onRequireLogin, onActivated, onExit, settings }: SubscriptionsPanelProps) {
  const [data, setData] = useState<Catalog | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Plan | null>(null), [couponDraft, setCouponDraft] = useState(''), [coupon, setCoupon] = useState(''), [quote, setQuote] = useState<Quote | null>(null), [quoting, setQuoting] = useState(false), [busy, setBusy] = useState(false), [quoteError, setQuoteError] = useState('');
  const [now, setNow] = useState(Date.now());
  const checkoutTrigger = useRef<HTMLButtonElement | null>(null), quoteSequence = useRef(0), mutationKey = useRef(''), busyRef = useRef(false);
  const [checkoutOrder, setCheckoutOrder] = useState<Order | null>(null), [phase, setPhase] = useState<CheckoutPhase>('idle');
  const paymentKeys = useRef<Record<string,string>>({}), useReferralCoupon = useRef(true);
  const [payments,setPayments] = useState<Record<string,PublicPaymentAttempt|null>>({});

  async function paymentRequest(body:Record<string,unknown>) {
    return fetchJson<PaymentResponse>('/api/payments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),timeoutMs:body.action==='checkout'?120000:60000});
  }
  function rememberPayment(orderId:string,result:PaymentResponse) {
    setPayments(current=>({...current,[orderId]:result.payment}));
    setNotice(result.message);
    if(result.payment && ['failed','cancelled','expired'].includes(result.payment.status)) delete paymentKeys.current[orderId];
    if(result.payment)setData(current=>current?{...current,orders:current.orders.map(order=>order.id===orderId?{...order,paymentAttached:true}:order)}:current);
  }
  async function openCheckout(order:Order) {
    paymentKeys.current[order.id] ||= crypto.randomUUID();
    setPhase('link');
    const result=await paymentRequest({action:'checkout',orderId:order.id,idempotencyKey:paymentKeys.current[order.id]});
    rememberPayment(order.id,result);
    if(result.payment&&['ready','pending'].includes(result.payment.status)&&result.payment.checkoutUrl){
      const url=safeCheckoutUrl(result.payment.checkoutUrl);
      if(!url)throw new Error('تعذّر فتح رابط دفع موثوق. أعد التحقق من حالة الطلب.');
      setPhase('redirect');
      window.location.assign(url);
    }else if(result.payment?.subscriptionActive){await refresh();onActivated?.();}
  }
  function reviewOrder(order: Order, event?: MouseEvent<HTMLButtonElement>) {
    if (busyRef.current) return;
    if (event) checkoutTrigger.current = event.currentTarget;
    const plan = data?.plans.find(plan => plan.id === order.planId) ?? { id: order.planId, name: order.planName, description: '', durationMinutes: order.durationMinutes, priceMinor: order.priceMinor, currency: 'SAR' as const, enabled: true, isTrial: false, sortOrder: 0 };
    ++quoteSequence.current; setQuoting(false); setQuoteError('');
    setSelected({...plan,name:order.planName,durationMinutes:order.durationMinutes,priceMinor:order.priceMinor}); setCheckoutOrder(order); setQuote(order); setCoupon(order.couponCode || ''); setCouponDraft(order.couponCode || ''); setError(''); setNotice(payments[order.id]?.message || '');
  }
  async function recoverPayment(order: Order, cause: unknown) {
    setError(errorText(cause));
    if (cause instanceof ApiFailure && cause.status === 0) {
      setPhase('verify');
      try {
        const result = await fetchJson<PaymentResponse>('/api/payments?orderId='+encodeURIComponent(order.id), {timeoutMs:60000});
        if (result.payment) { rememberPayment(order.id,result); setError(''); }
      } catch { /* Preserve the error and the same key: a network failure never authorizes a second charge. */ }
    }
  }

  async function verifyOrder(order:Order) {
    if(busyRef.current)return;busyRef.current=true;setBusy(true);setPhase('verify');setError('');setNotice('');
    try{
      const existing=await fetchJson<PaymentResponse>('/api/payments?orderId='+encodeURIComponent(order.id),{timeoutMs:60000});
      const result=existing.payment?await paymentRequest({action:'verify',attemptId:existing.payment.id}):existing;
      rememberPayment(order.id,result);
      if(result.payment?.subscriptionActive){await refresh();onActivated?.();}
    }catch(cause){setError(errorText(cause));}finally{busyRef.current=false;setBusy(false);setPhase('idle');}
  }

  async function refresh() {
    setLoading(true); setError('');
    try { setData(await fetchJson<Catalog>('/api/subscriptions')); }
    catch (cause) { setError(errorText(cause)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const waitingStatus = checkoutOrder ? payments[checkoutOrder.id]?.status : undefined;
  useEffect(() => {
    if (!selected || !checkoutOrder || busy || !['creating','unknown'].includes(waitingStatus || '')) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>, checks = 0;
    async function poll() {
      try {
        const result = await fetchJson<PaymentResponse>('/api/payments?orderId='+encodeURIComponent(checkoutOrder!.id), {signal:controller.signal,timeoutMs:60000});
        if (controller.signal.aborted) return;
        rememberPayment(checkoutOrder!.id,result);
        if (result.payment?.subscriptionActive) { await refresh(); onActivated?.(); }
        if (++checks < 12 && result.payment && ['creating','unknown'].includes(result.payment.status)) timer=setTimeout(() => void poll(),3000);
      } catch { /* Manual verification remains available; never retry a financial POST. */ }
    }
    timer=setTimeout(() => void poll(),3000);
    return () => {controller.abort();clearTimeout(timer);};
  }, [selected?.id,checkoutOrder?.id,waitingStatus,busy]);
  async function getQuote(plan: Plan, code: string, allowReferral = true) {
    const sequence = ++quoteSequence.current;
    setQuoting(true); setQuoteError(''); setQuote(null);
    try {
      const result = await fetchJson<Quote>('/api/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'quote', planId: plan.id, couponCode: code || undefined, useReferralCoupon: allowReferral }) });
      if (sequence === quoteSequence.current) { setQuote(result); const applied = result.couponCode === undefined ? code : result.couponCode || ''; setCoupon(applied); setCouponDraft(applied); useReferralCoupon.current = allowReferral; mutationKey.current = crypto.randomUUID(); }
    } catch (cause) { if (sequence === quoteSequence.current) setQuoteError(errorText(cause)); }
    finally { if (sequence === quoteSequence.current) setQuoting(false); }
  }
  function choose(plan: Plan, event: MouseEvent<HTMLButtonElement>) {
    if (busyRef.current) return;
    checkoutTrigger.current = event.currentTarget;
    if (!data?.entitlement.authenticated) { onRequireLogin?.(); return; }
    setCheckoutOrder(null); setSelected(plan); setCouponDraft(''); setCoupon(''); setNotice(''); setError('');
    void getQuote(plan, '');
  }
  async function activate() {
    if (!selected || !quote || busyRef.current || quoting) return;
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    let order = checkoutOrder;
    try {
      if (!order) {
        setPhase('order');
        const result = await fetchJson<{ order: Order; entitlement: Entitlement; message: string }>('/api/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'activate', planId: selected.id, couponCode: coupon || undefined, useReferralCoupon: useReferralCoupon.current, idempotencyKey: mutationKey.current }), timeoutMs:60000 });
        order = result.order;
        setCheckoutOrder(order); setQuote(order); setSelected({...selected,name:order.planName,durationMinutes:order.durationMinutes,priceMinor:order.priceMinor}); setNow(Date.now());
        setData(current => current ? { ...current, entitlement: result.entitlement, orders: [result.order, ...current.orders.filter(saved => saved.id !== result.order.id)] } : current);
        if (order.status === 'active') { setSelected(null); setQuote(null); setCheckoutOrder(null); setNotice(result.message); onActivated?.(); return; }
        setNotice(result.message);
      }
      if (order.status === 'pending' && !selected.isTrial && order.totalMinor >= 100 && data?.integration.payment === 'streampay_hosted') await openCheckout(order);
    } catch (cause) {
      if (order) await recoverPayment(order,cause); else setError(errorText(cause));
    } finally { busyRef.current=false; setBusy(false); setPhase('idle'); }
  }

  async function cancelPending(order: Order) {
    if (busyRef.current) return;
    busyRef.current=true; setBusy(true); setError(''); setNotice('');
    try {
      // A previous browser tab may have created a link since this catalog was read.
      if(order.totalMinor>0){
        const current=await fetchJson<PaymentResponse>('/api/payments?orderId='+encodeURIComponent(order.id));
        if(current.payment&&!['failed','cancelled','expired'].includes(current.payment.status)){
          rememberPayment(order.id,current);throw new Error('هذا الطلب مرتبط بمحاولة دفع. تحقّق من حالتها قبل الإلغاء.');
        }
      }
      const result = await fetchJson<Catalog & {message:string}>('/api/subscriptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', orderId: order.id }) });
      setData(result); setNotice(result.message || 'أُلغي الطلب. تقدر تختار باقة أو كودًا آخر.');
    } catch (cause) { setError(errorText(cause)); }
    finally { busyRef.current=false; setBusy(false); }
  }
  function applyCoupon() { if (selected && !busyRef.current && !checkoutOrder) void getQuote(selected, couponDraft.trim().toUpperCase(), false); }
  const content = siteContent(settings);
  const entitlement = data?.entitlement;
  const onlinePayment=data?.integration.payment==='streampay_hosted';
  const isActive = !!entitlement?.active && (entitlement.admin || !entitlement.expiresAt || entitlement.expiresAt > now);
  const pendingOrder = data?.orders.find(order => order.status === 'pending');

  return <main className="subscriptions-page">
    {onExit && <button className="subscriptions-back" type="button" onClick={onExit}><ArrowRight size={16} />العودة للألعاب</button>}
    <header className="subscriptions-hero"><div><span className="subscriptions-eyebrow"><Sparkles size={15} />{content.subscriptionsEyebrow}</span><h1>{content.subscriptionsTitle}</h1><p>{content.subscriptionsIntro}</p></div><div className="subscriptions-hero-art" aria-hidden="true"><Gamepad2 /><span><Sparkles size={20} /></span></div></header>
    {error && !selected && <div className="subscription-error" role="alert"><TriangleAlert size={18} /><span>{error}</span></div>}
    {notice && !selected && <div className="subscription-notice" role="status"><CheckCircle2 size={18} /><span>{notice}</span></div>}
    {loading && !data ? <div className="subscription-loading" role="status"><LoaderCircle size={27} /><p>نجهّز لك الباقات…</p></div> : !data ? <div className="subscription-empty"><p>ما قدرنا نحمّل الباقات الآن.</p><button type="button" className="subscription-button secondary" onClick={() => void refresh()}><RefreshCw size={16} />حاول مرة ثانية</button></div> : <>
      {entitlement && <section className={'subscription-account ' + (isActive ? 'active' : '')} aria-label="حالة اشتراكك"><span className="subscription-account-icon">{isActive ? <TicketCheck size={23} /> : <Mail size={22} />}</span><div><h2>{entitlement.admin ? 'حساب الإدارة جاهز للعب' : isActive ? (entitlement.access==='trial'?'تجربتك المجانية بدأت':entitlement.unlimited?'اشتراكك مفتوح':'كل الألعاب متاحة لك') : entitlement.authenticated ? 'باقتك محفوظة على حسابك' : 'باقتك معك، على أي جهاز'}</h2><p>{entitlement.admin ? 'تقدر تدير الباقات وتجرّب جميع الألعاب من حسابك.' : isActive && entitlement.expiresAt ? <>ينتهي الاشتراك {date(entitlement.expiresAt)}{entitlement.email && <> · <bdi>{entitlement.email}</bdi></>}</> : isActive && entitlement.unlimited ? <>اشتراكك متاح دون تاريخ انتهاء{entitlement.email && <> · <bdi>{entitlement.email}</bdi></>}</> : entitlement.authenticated ? <>اختر باقتك وابدأ اللعب{entitlement.email && <> · <bdi>{entitlement.email}</bdi></>}</> : 'ادخل بإيميلك لتفعيل الباقة وحفظ اشتراكك وجولاتك.'}</p></div>{isActive && entitlement.expiresAt && <span className="subscription-time-left"><Clock3 size={13} /> {remaining(entitlement.expiresAt, now)}</span>}{(!entitlement.authenticated) && onRequireLogin && <button className="subscription-button secondary" type="button" onClick={onRequireLogin}>الدخول بالإيميل<ChevronLeft size={15} /></button>}</section>}
      {entitlement?.access==='trial'&&<section className="subscription-history" aria-label="محاولات تجربتك"><header className="subscription-history-heading"><h2><Gift size={20}/>وش باقي من تجربتك؟</h2></header><p>المحاولة تُحتسب عند بدء مباراة جديدة. استكمال المباراة أو تحديث الصفحة لا يستهلك محاولة.</p><div className="subscription-history-list">{Object.entries(entitlement.trialGames).map(([kind,usage])=><article className="subscription-history-item" key={kind}><Gamepad2 size={18}/><div><strong>{TRIAL_GAME_NAMES[kind as RoomKind]}</strong><small>{usage.remaining?number(usage.remaining)+' من '+number(usage.limit)+' متاحة':'اكتملت التجربة لهذه اللعبة'}</small></div><span className={'subscription-status '+(usage.remaining?'active':'')}>{usage.remaining?'متاحة':'تحتاج ترقية'}</span></article>)}</div></section>}
      {pendingOrder && <section className="subscription-resume"><CreditCard size={21} /><div><strong>عندك طلب لم يكتمل</strong><span>{pendingOrder.planName} · {money(pendingOrder.totalMinor)}</span></div><button type="button" className="subscription-button secondary" disabled={busy} onClick={event => reviewOrder(pendingOrder,event)}>متابعة الطلب<ChevronLeft size={16} /></button></section>}
      {entitlement?.active && entitlement.expiresAt && <SubscriptionCountdown expiresAt={entitlement.expiresAt} serverNow={Number.isFinite(entitlement.remainingSeconds) ? entitlement.expiresAt - entitlement.remainingSeconds * 1000 : undefined} />}
      <div className="subscription-plans">{data.plans.filter(plan => plan.enabled).sort((a, b) => a.sortOrder - b.sortOrder).map(plan => {
        const used = plan.isTrial && entitlement?.trialUsed;
        const cardClass = plan.isTrial ? 'trial' : plan.id === 'month' ? 'month featured' : 'day';
        const Icon = plan.isTrial ? Gift : plan.id === 'month' ? Crown : MoonStar;
        return <article key={plan.id} className={'subscription-plan ' + cardClass}>
          <div className="subscription-plan-top"><span className="subscription-plan-icon" aria-hidden="true"><Icon size={25} /></span><span className="subscription-plan-badge">{plan.isTrial ? content.subscriptionBadgeTrial : plan.id === 'month' ? content.subscriptionBadgeMonth : content.subscriptionBadgeDay}</span></div>
          <h2>{plan.name}</h2>
          <div className="subscription-plan-duration"><Clock3 size={15} aria-hidden="true" /><span>{subscriptionDuration(plan.durationMinutes)}</span></div>
          <p className="subscription-plan-description">{plan.description}</p>
          <div className="subscription-price">{plan.priceMinor === 0 ? 'مجانًا' : <><span>{number(plan.priceMinor / 100)}</span><small>ر.س</small></>}</div>
          <ul className="subscription-features">
            <li><span className="subscription-feature-icon games" aria-hidden="true"><Sparkles size={18} /></span><span>{content.subscriptionFeatureGames}</span></li>
            <li><span className="subscription-feature-icon friends" aria-hidden="true"><UsersRound size={18} /></span><span>{content.subscriptionFeatureFriends}</span></li>
            <li><span className="subscription-feature-icon start" aria-hidden="true"><Clock3 size={18} /></span><span>{content.subscriptionFeatureStart}</span></li>
            <li><span className="subscription-feature-icon rounds" aria-hidden="true"><InfinityIcon size={19} /></span><span>{plan.isTrial?'مباراة لكل لعبة · ٣ لمافيا ولغز منتصف الليل':content.subscriptionFeatureRounds}</span></li>
          </ul>
          <p className="subscription-plan-note"><Mail size={13} aria-hidden="true" /><span>{plan.isTrial ? 'التجربة مرة واحدة لكل حساب' : 'باقتك محفوظة على حسابك'}</span></p>
          <button type="button" className={'subscription-button ' + (plan.id === 'month' ? '' : 'secondary')} disabled={used || busy} onClick={event => choose(plan,event)}>{used ? 'استخدمت التجربة المجانية' : plan.isTrial ? content.subscriptionTrialButton : content.subscriptionChooseButton}{!used && <ChevronLeft size={16} />}</button>
        </article>;
      })}</div>
      {!data.plans.some(plan => plan.enabled) && <p className="subscription-empty">الباقات غير متاحة الآن. ارجع لنا قريبًا.</p>}
      {onlinePayment&&<p className="subscription-payment-assurance"><ShieldCheck size={17}/><span>دفع آمن عبر StreamPay · اختر وسيلة الدفع المتاحة لك في صفحة الدفع.</span></p>}
      {content.showDonation && <aside className="subscription-donation">{content.donationLogoUrl ? <span className="subscription-donation-logo"><img src={content.donationLogoUrl} alt={content.donationLogoAlt} width={82} height={72} loading="lazy" referrerPolicy="no-referrer" /></span> : <HeartHandshake size={27} />}<strong>{content.donationMessage}</strong></aside>}
      {selected && <SubscriptionCheckout plan={selected} quote={quote} quoting={quoting} busy={busy} phase={phase} online={onlinePayment} active={isActive}
        orderCreated={!!checkoutOrder} payment={checkoutOrder ? payments[checkoutOrder.id] : null} coupon={coupon} couponDraft={couponDraft} error={error} quoteError={quoteError} notice={notice}
        onCouponChange={setCouponDraft} onApply={applyCoupon} onRetryQuote={() => void getQuote(selected,'',false)} onSubmit={() => void activate()}
        onVerify={() => { if(checkoutOrder) void verifyOrder(checkoutOrder); }} onRestoreFocus={() => checkoutTrigger.current?.focus()}
        onClose={() => { if(!busyRef.current){++quoteSequence.current;setSelected(null);setCheckoutOrder(null);setQuote(null);setError('');setNotice('');} }} />}

      {entitlement?.authenticated && <section className="subscription-history"><header className="subscription-history-heading"><h2><History size={20} />سجل باقاتك</h2><button type="button" disabled={loading || busy} onClick={() => void refresh()}><RefreshCw size={14} />{loading ? 'جارٍ التحديث…' : 'تحديث'}</button></header>{data.orders.length ? <div className="subscription-history-list">{data.orders.map(order => <article className="subscription-history-item" key={order.id}><TicketCheck size={21} /><div><strong>{order.planName}</strong><small>{date(order.createdAt)} · {order.totalMinor === 0 ? 'مجانًا' : money(order.totalMinor)}{order.couponCode ? ` · ${order.couponCode}` : ''}</small></div><span className={'subscription-status ' + order.status}>{orderStatus[order.status] || order.status}</span>{order.status==='pending'&&<div className="subscription-order-actions">{order.totalMinor>=100&&onlinePayment&&checkoutCanContinue(payments[order.id])&&<button className="subscription-button secondary" type="button" disabled={busy} onClick={event=>reviewOrder(order,event)}><CreditCard size={15}/>{order.paymentAttached||payments[order.id]?'متابعة الدفع':'الدفع الآن'}</button>}{(order.paymentAttached||payments[order.id])&&<button className="subscription-order-verify" type="button" disabled={busy} onClick={()=>void verifyOrder(order)}><RefreshCw size={14}/>تحقّق من الدفع</button>}{!order.paymentAttached&&!payments[order.id]&&<button className="subscription-cancel-order" type="button" disabled={busy} aria-label={'إلغاء طلب '+order.planName} onClick={()=>void cancelPending(order)}><X size={13}/>إلغاء الطلب</button>}{payments[order.id]&&<small className="subscription-payment-message">{payments[order.id]?.message}</small>}</div>}</article>)}</div> : <p className="subscription-empty">أول باقة تفعّلها بتظهر هنا.</p>}</section>}
      <section className="subscription-faq" aria-label="عن الباقات">{[[content.subscriptionFaq1Question, content.subscriptionFaq1Answer], [content.subscriptionFaq2Question, content.subscriptionFaq2Answer], [content.subscriptionFaq3Question, content.subscriptionFaq3Answer]].filter(([question]) => question.trim()).map(([question, answer], index) => <details key={index}><summary>{question}</summary><p>{answer}</p></details>)}</section>
    </>}
  </main>;
}

