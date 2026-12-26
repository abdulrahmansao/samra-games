'use client';

import { BadgePercent, CalendarDays, CircleDollarSign, CircleHelp, Clock3, Eye, Gift, MousePointer2, ShieldCheck, TrendingUp, UsersRound } from 'lucide-react';
import type { MarketingReport } from '@/lib/marketing-types';
import './marketing.css';

const number = (value: number) => value.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const money = (minor: number) => number(minor / 100) + ' ر.س';
const day = (time: number) => new Date(time).toLocaleDateString('ar-SA', { dateStyle: 'medium' });

export default function MarketingReportView({ report }: { report: MarketingReport }) {
  const { campaign, metrics: m } = report;
  const expired = campaign.endsAt != null && campaign.endsAt <= Date.now();
  const stats = [
    { name: 'مرات فتح الرابط', value: number(m.entryHits), detail: 'تشمل الزيارات المتكررة', icon: MousePointer2 },
    { name: 'جلسات الزيارة', value: number(m.visits), detail: 'تجميع الدخول ضمن فترات ٣٠ دقيقة', icon: Eye },
    { name: 'متصفّحون فريدون', value: number(m.uniqueVisitors), detail: 'تقدير بالمتصفح، وليس إثبات عدد الأشخاص', icon: UsersRound },
    { name: 'حسابات من الحملة', value: number(m.attributedAccounts), detail: 'حسابات رُبطت بهذه الحملة', icon: UsersRound },
    { name: 'تجارب مجانية', value: number(m.trialsStarted), detail: 'تجارب بدأ تفعيلها من الحملة', icon: Gift },
    { name: 'من تجربة إلى اشتراك', value: number(m.trialConversions), detail: !m.trialsStarted || m.trialConversionPercent === null ? 'لا توجد تجارب لاحتساب النسبة' : number(m.trialConversionPercent) + '٪ من ' + number(m.trialsStarted) + ' تجربة', icon: TrendingUp },
    { name: 'مشتركون دفعوا', value: number(m.paidSubscribers), detail: 'عدد الحسابات ذات الاشتراكات المدفوعة المؤكدة', icon: UsersRound },
    { name: 'اشتراكات مدفوعة', value: number(m.paidSubscriptions), detail: 'التحصيل الفعلي فقط، دون الطلبات المعلقة', icon: ShieldCheck },
  ];
  return <div className="marketing-report">
    <header className="marketing-report-heading"><div><span className="marketing-kicker">نتائج الحملة</span><h3>{campaign.partnerName}</h3><p>من {m.from ? day(m.from) : 'بداية الحملة'} إلى {day(m.to - 1)} · <bdi>{campaign.couponCode}</bdi> · خصم {number(campaign.discountPercent)}٪</p></div><span className={'marketing-status ' + (campaign.enabled && campaign.couponEnabled && !expired ? 'active' : '')}>{expired ? 'انتهت الحملة' : campaign.enabled && campaign.couponEnabled ? 'الحملة مفعّلة' : 'الحملة أو الكود موقوف'}</span></header>
    <div className="marketing-stats">{stats.map(item => <article key={item.name}><item.icon size={21} /><span>{item.name}</span><strong>{item.value}</strong><small>{item.detail}</small></article>)}</div>
    <div className="marketing-breakdown"><article><h4><TrendingUp size={18} />من وين جاءت الاشتراكات؟</h4><dl><div><dt>أول اشتراك مباشر</dt><dd>{number(m.directSubscriptions)}</dd></div><div><dt>اشتراكات بعد تجربة الحملة</dt><dd>{number(m.convertedSubscriptions)}</dd></div><div><dt>اشتراكات لاحقة</dt><dd>{number(m.repeatSubscriptions)}</dd></div><div><dt>طلبات معلّقة</dt><dd>{number(m.pendingOrders)}</dd></div><div><dt>اشتراكات مستردة بالكامل</dt><dd>{number(m.fullyRefundedSubscriptions)}</dd></div></dl></article><article><h4><CircleDollarSign size={18} />المبالغ بالريال</h4><dl><div><dt>خصومات الاشتراكات المدفوعة</dt><dd>{money(m.discountMinor)}</dd></div><div><dt>التحصيل المؤكد</dt><dd>{money(m.capturedMinor)}</dd></div><div><dt>الاستردادات المؤكدة</dt><dd>{money(m.refundedMinor)}</dd></div><div className="marketing-total"><dt>صافي التحصيل</dt><dd>{money(m.netCollectedMinor)}</dd></div><div><dt>طلبات استرداد غير محسومة</dt><dd>{money(m.pendingRefundMinor)}</dd></div><div><dt>تحصيل يحتاج مراجعة</dt><dd>{money(m.reviewCollectedMinor)}</dd></div></dl></article></div>
    <section className="marketing-commission" aria-label="المشاركة التقديرية"><span><BadgePercent size={26} /></span><div><h4>مشاركة الدخل التقديرية</h4><strong>{m.commissionMinor === null ? 'غير محددة بالكامل' : money(m.commissionMinor)}</strong><p>النسبة الحالية: {campaign.revenueShareBps === null ? 'غير محددة' : number(campaign.revenueShareBps / 100) + '٪'} · يحتفظ كل طلب بنسبة المشاركة عند إنشائه.</p>{m.commissionMinor === null && <p>إجمالي الجزء المحدد: {money(m.pricedCommissionMinor)} · {number(m.unpricedSubscriptions)} اشتراك بدون نسبة محددة.</p>}<p>منها معلّق للمراجعة: {money(m.commissionOnHoldMinor)}</p></div></section>
    <section className="marketing-explainer" aria-labelledby="marketing-report-guide"><header><span><CircleHelp size={22} /></span><div><h4 id="marketing-report-guide">الأرقام، ببساطة</h4><p>كيف تُحسب النتائج، ومتى تتغير؟</p></div></header><div className="marketing-guide-grid">
      <article><h5><ShieldCheck size={19} />متى تُحسب المبيعات؟</h5><p>نحسب الاشتراك بعد تأكيد الدفع الفعلي من بوابة الدفع. الطلب المعلّق، والتفعيل اليدوي، والدفع التجريبي لا تدخل ضمن المبيعات هنا.</p></article>
      <article><h5><BadgePercent size={19} />كيف تُحسب مشاركتك؟</h5><p>نسبة المشاركة تُحسب من المبلغ المحصّل بعد الخصم والاستردادات المؤكدة، وقبل رسوم بوابة الدفع ومخصص التبرع.</p><div className="marketing-guide-example"><strong>مثال توضيحي</strong><p>تحصيل ١٠٠ ر.س، ثم استرداد ٢٠ ر.س = صافي ٨٠ ر.س. لو النسبة ١٠٪، تكون المشاركة ٨ ر.س.</p></div><small>المبلغ تقديري للمتابعة، وليس مبلغًا صُرف أو استحقاقًا تلقائيًا. يظهر الجزء المعلّق للمراجعة بشكل مستقل.</small></article>
      <article><h5><MousePointer2 size={19} />الزيارة غير الاشتراك</h5><p>فتح الرابط، وبدء التجربة، والاشتراك المدفوع: كل واحدة لها رقم مستقل. إذا بدأ اللاعب تجربته قبل دخوله من رابطك، ما نضيف تلك التجربة إلى حملتك.</p><small>أرقام الزيارات لا تعني عدد الموجودين في الموقع الآن.</small></article>
      <article><h5><Clock3 size={19} />لو رجع العميل بعدين؟</h5><p>مهلة احتساب العودة لهذه الحملة {number(campaign.attributionDays)} يومًا. خلالها يُربط الطلب بالحملة عند العودة من المتصفح نفسه، أو من الحساب الذي ارتبط بها، بشرط أن تكون الحملة سارية.</p><p>إذا استخدم العميل كود مؤثر آخر، تُحسب العملية لصاحب الكود. كل طلب يُنسب إلى حملة واحدة فقط.</p><small>هذه المهلة تختلف عن مدة الحملة وصلاحية رابط التقرير. {campaign.endsAt ? 'موعد انتهاء الحملة والكود: ' + new Date(campaign.endsAt).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }) + ' بتوقيت السعودية.' : 'الحملة والكود بدون تاريخ انتهاء محدد.'}</small></article>
      <article className="marketing-guide-period"><h5><CalendarDays size={19} />وش تشمل الفترة اللي اخترتها؟</h5><div><p>نعدّ الزيارات والتجارب والطلبات التي أُنشئت خلال الفترة. مبالغ هذه الطلبات تعرض آخر حالة لها؛ لذلك قد تتغير الأرقام بعد تأكيد دفع أو استرداد.</p><p>«من تجربة إلى اشتراك» يتابع التجارب التي بدأت في الفترة نفسها، حتى لو حصل الشراء بعد نهايتها.</p></div></article>
    </div></section>
  </div>;
}
