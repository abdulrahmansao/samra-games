'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BarChart3, CheckCircle2, ChevronLeft, ChevronRight, Copy, ExternalLink, Link2, LoaderCircle, LockKeyhole, Megaphone, Pencil, Plus, RefreshCw, Save, Search, ShieldCheck, X } from 'lucide-react';
import type { SubscriptionCoupon, SubscriptionPlan } from '@/lib/subscription-types';
import type { MarketingAdminData, MarketingCampaign } from '@/lib/marketing-types';
import { fetchJson, postJson } from '@/lib/client-api';
import MarketingReportView from './MarketingReportView';
import { marketingDateRange } from './marketing-report-range';
import { campaignCalendarDate, campaignDateEndsAt } from './marketing-campaign-date';
import { marketingReportUrl } from '@/lib/marketing-links';
import './marketing.css';

const number = (value: number) => value.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const date = (value: number) => new Date(value).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
const errorText = (error: unknown) => error instanceof Error ? error.message : 'تعذّر إتمام الطلب. حاول مرة ثانية.';

function CampaignEditor({ campaign, coupons, plans, busy, onSave, onClose }: { campaign: MarketingCampaign | null; coupons: SubscriptionCoupon[]; plans: SubscriptionPlan[]; busy: boolean; onSave: (body: Record<string, unknown>) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState(campaign?.partnerName || ''), [slug, setSlug] = useState(campaign?.slug || ''), [couponId, setCouponId] = useState(campaign?.couponId || '');
  const [share, setShare] = useState(campaign?.revenueShareBps == null ? '' : String(campaign.revenueShareBps / 100)), [days, setDays] = useState(String(campaign?.attributionDays ?? 30)), [enabled, setEnabled] = useState(campaign?.enabled ?? false);
  const [duration, setDuration] = useState<'open' | 'date'>(campaign?.endsAt == null ? 'open' : 'date');
  const [endDate, setEndDate] = useState(campaignCalendarDate(campaign?.endsAt));
  const coupon = coupons.find(item => item.id === couponId);
  const expectedEndsAt = campaign ? campaign.endsAt ?? null : coupon?.expiresAt ?? null;
  let endsAt: number | null = null, validEnd = true;
  if (duration === 'date') {
    try { endsAt = campaignDateEndsAt(endDate, expectedEndsAt); validEnd = endsAt > Date.now() || (!!campaign && endsAt === expectedEndsAt); }
    catch { validEnd = false; }
  }
  const valid = !!name.trim() && /^[a-z0-9][a-z0-9_-]{1,79}$/.test(slug) && !!coupon && (share === '' || (Number.isFinite(Number(share)) && Number(share) >= 0 && Number(share) <= 100)) && Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 90 && validEnd;
  function selectCoupon(id: string) {
    setCouponId(id);
    const expiry = coupons.find(item => item.id === id)?.expiresAt ?? null;
    setDuration(expiry === null ? 'open' : 'date'); setEndDate(campaignCalendarDate(expiry));
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!valid) return;
    if (await onSave({ action: 'saveCampaign', id: campaign?.id, revision: campaign?.revision, couponId, partnerName: name.trim(), slug, enabled, revenueShareBps: share === '' ? null : Math.round(Number(share) * 100), attributionDays: Number(days), endsAt, expectedEndsAt })) onClose();
  }
  return <form className="sub-admin-editor marketing-campaign-editor" onSubmit={submit}>
    <header><h3><Megaphone size={20} />{campaign ? 'تعديل حملة المؤثر' : 'حملة مؤثر جديدة'}</h3><button type="button" className="sub-admin-icon" onClick={onClose} disabled={busy} aria-label="إغلاق حملة المؤثر"><X size={18} /></button></header>
    <div className="sub-admin-fields">
      <label>اسم المؤثر<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="الاسم الذي يظهر في التقرير" disabled={busy} /></label>
      <label>رمز الرابط<input required dir="ltr" pattern="[a-z0-9][a-z0-9_-]{1,79}" minLength={2} maxLength={80} value={slug} onChange={event => setSlug(event.target.value.toLowerCase())} placeholder="partner-name" disabled={busy} /><small>اسم قصير يميّز المؤثر في رابط الدعوة والتقرير. تغيير الرمز يوقف الروابط التي تستخدم الاسم القديم.</small></label>
      <label>كود الخصم المرتبط<select required value={couponId} onChange={event => selectCoupon(event.target.value)} disabled={busy || !!campaign}><option value="">اختر كودًا</option>{coupons.map(item => <option key={item.id} value={item.id}>{item.code} · {number(item.percentOff)}٪{!item.enabled ? ' · معطّل' : ''}</option>)}</select><small>أنشئ الكود وحدوده أولًا من «أكواد الخصم». يبقى هذا الكود مرتبطًا بالحملة.</small></label>
      <label>نسبة مشاركة الدخل ٪ <small>اختياري</small><input type="number" min={0} max={100} step="0.01" value={share} onChange={event => setShare(event.target.value)} placeholder="لم تُحدد بعد" disabled={busy} /><small>اتركها فارغة إذا لم تتفقوا على نسبة بعد. اكتب صفرًا إذا كانت الحملة بدون مشاركة دخل.</small></label>
    </div>
    <fieldset className="marketing-duration"><legend>مدة الحملة والكود</legend><div className="marketing-duration-options">
      <label className={duration === 'open' ? 'selected' : ''}><input type="radio" name="campaign-duration" checked={duration === 'open'} onChange={() => setDuration('open')} disabled={busy} /><span><strong>مفتوحة</strong><small>تستمر حتى توقفها</small></span></label>
      <label className={duration === 'date' ? 'selected' : ''}><input type="radio" name="campaign-duration" checked={duration === 'date'} onChange={() => setDuration('date')} disabled={busy} /><span><strong>حتى تاريخ محدد</strong><small>تنتهي تلقائيًا</small></span></label>
    </div>{duration === 'date' && <label className="marketing-end-date">تاريخ انتهاء الحملة<input type="date" required value={endDate} onChange={event => setEndDate(event.target.value)} disabled={busy} aria-describedby="campaign-end-help" /></label>}
    <p id="campaign-end-help">{duration === 'open' ? 'بدون تاريخ انتهاء للحملة وكودها. تظل حدود استخدام الكوبون سارية.' : 'التاريخ الجديد ينتهي بنهاية اليوم بتوقيت السعودية. ينتهي كود الخصم المرتبط في الموعد نفسه.'} يبقى التقرير والطلبات السابقة محفوظين.</p>
    {expectedEndsAt !== null && <small>الموعد المحفوظ حاليًا: {new Date(expectedEndsAt).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' })} بتوقيت السعودية.</small>}
    </fieldset>
    <div className="marketing-attribution-setting"><label>مدة احتساب عودة الزائر<input type="number" required min={1} max={90} step={1} value={days} onChange={event => setDays(event.target.value)} disabled={busy} aria-describedby="campaign-attribution-help" /><small>بالأيام · من ١ إلى ٩٠</small></label><div id="campaign-attribution-help"><strong>لو دخل من رابط المؤثر ورجع يشترك بعدين؟</strong><p>إذا اشترك خلال {number(Number(days) || 30)} يومًا من الزيارة، يُنسب الطلب للمؤثر، ما دامت الحملة سارية ولم يستخدم كود مؤثر آخر.</p><small>هذه مهلة احتساب العودة، وليست مدة الحملة أو صلاحية رابط التقرير. التتبع يكون من المتصفح نفسه، أو من الحساب بعد تسجيل الدخول.</small></div></div>
    {coupon && <p className="marketing-coupon-summary"><BadgeInfo />كود {coupon.code}: خصم {number(coupon.percentOff)}٪ · {coupon.eligiblePlanIds ? coupon.eligiblePlanIds.map(id => plans.find(plan => plan.id === id)?.name || id).join('، ') : 'كل الباقات المدفوعة'} · {coupon.maxRedemptions ? number(coupon.maxRedemptions) + ' استخدام كحد أقصى' : 'بدون حد إجمالي'}</p>}
    <p className="sub-admin-footnote">نسبة المشاركة الجديدة تخص الطلبات الجديدة فقط. الأرقام للمتابعة؛ صرف مستحقات المؤثر يتم خارج هذه الشاشة.</p>
    <div className="sub-admin-editor-footer"><label className="sub-admin-toggle"><input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} disabled={busy} />الحملة مفعّلة</label><button type="submit" className="sub-admin-button primary" disabled={busy || !valid}><Save size={15} />حفظ الحملة</button></div>
  </form>;
}
function BadgeInfo() { return <ShieldCheck size={17} aria-hidden="true" />; }

export default function MarketingAdmin({ coupons, plans, onSaved }: { coupons: SubscriptionCoupon[]; plans: SubscriptionPlan[]; onSaved?: () => Promise<void> }) {
  const [data, setData] = useState<MarketingAdminData | null>(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(''), [editor, setEditor] = useState<MarketingCampaign | 'new' | null>(null), [search, setSearch] = useState(''), [query, setQuery] = useState(''), [offset, setOffset] = useState(0);
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [range, setRange] = useState<{ from?: number; to?: number }>({});
  const [shareLink, setShareLink] = useState<{ campaignId: string; url: string; expiresAt: number } | null>(null), [validity, setValidity] = useState('30'), [linkConfirm, setLinkConfirm] = useState<'issue' | 'revoke' | null>(null);
  const sequence = useRef(0), busyRef = useRef(false);
  const refresh = useCallback(async () => {
    const current = ++sequence.current; setLoading(true); setError('');
    const params = new URLSearchParams({ offset: String(offset), limit: '20', search: query });
    if (selected) params.set('campaignId', selected); if (range.from) params.set('from', String(range.from)); if (range.to) params.set('to', String(range.to));
    try { const result = await fetchJson<MarketingAdminData>('/api/marketing-admin?' + params); if (current === sequence.current) setData(result); }
    catch (cause) { if (current === sequence.current) setError(errorText(cause)); }
    finally { if (current === sequence.current) setLoading(false); }
  }, [offset, query, selected, range]);
  useEffect(() => { void refresh(); return () => { sequence.current++; }; }, [refresh]);
  async function save(body: Record<string, unknown>) {
    if (busyRef.current) return false; busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try { await postJson('/api/marketing-admin', body); setNotice('حُفظت الحملة.'); await refresh(); await onSaved?.(); return true; } catch (cause) { setError(errorText(cause)); return false; } finally { busyRef.current = false; setBusy(false); }
  }
  async function copy(value: string) { try { await navigator.clipboard.writeText(value); setNotice('تم نسخ الرابط.'); } catch { setNotice('تعذّر النسخ التلقائي. حدّد الرابط وانسخه من الحقل.'); } }
  const active = data?.campaigns.find(item => item.id === selected);
  async function changeReportAccess(action: 'issueDashboard' | 'revokeDashboard') {
    if (!active || busyRef.current) return; busyRef.current = true; setBusy(true); setError(''); setNotice(''); setShareLink(null);
    try {
      const result = await postJson<{ campaign: MarketingCampaign; token?: string; expiresAt?: number }>('/api/marketing-admin', { action, campaignId: active.id, revision: active.revision, ...(action === 'issueDashboard' ? { validityDays: Number(validity) } : {}) });
      if (result.token && result.expiresAt) { const url = marketingReportUrl(active.slug, result.token, window.location.origin); setShareLink({ campaignId: active.id, url, expiresAt: result.expiresAt }); setNotice('الرابط الخاص جاهز. انسخه الآن؛ لا تُعرض قيمته مرة أخرى.'); } else setNotice('أُلغي الوصول بالرابط الخاص السابق.');
      setLinkConfirm(null); await refresh();
    } catch (cause) { setError(errorText(cause)); } finally { busyRef.current = false; setBusy(false); }
  }
  function applyRange(event: FormEvent) { event.preventDefault(); try { setRange(marketingDateRange(from, to)); } catch (cause) { setError(errorText(cause)); } }
  function selectCampaign(campaign: MarketingCampaign) { setSelected(campaign.id); setShareLink(null); setLinkConfirm(null); setNotice(''); }
  return <section className="marketing-admin" aria-label="تسويق المؤثرين">
    <div className="sub-admin-section-heading"><div><h3>كل مؤثر، وحملته</h3><p>كود ورابط للتتبع، وتقرير خاص يوضح الزيارات والاشتراكات والمشاركة.</p></div>{data?.canManage && <button type="button" className="sub-admin-button primary" disabled={busy || !coupons.length} onClick={() => setEditor('new')}><Plus size={16} />حملة جديدة</button>}</div>
    {!coupons.length && <p className="marketing-inline-note">ابدأ بإنشاء كود من تبويب «أكواد الخصم»، ثم اربطه بالمؤثر هنا.</p>}
    {data && !data.canManage && <p className="marketing-inline-note"><LockKeyhole size={17} />تستطيع مراجعة الإحصائيات. إنشاء الحملات وتعديل المشاركة والروابط الخاصة للمالك فقط.</p>}
    {error && <p className="subscription-error" role="alert">{error}</p>}{notice && <p className="subscription-notice" role="status"><CheckCircle2 size={17} />{notice}</p>}
    {editor && data?.canManage && <CampaignEditor key={editor === 'new' ? 'new' : editor.id} campaign={editor === 'new' ? null : editor} coupons={coupons} plans={plans} busy={busy} onSave={save} onClose={() => setEditor(null)} />}
    <form className="sub-admin-search" onSubmit={event => { event.preventDefault(); if (busyRef.current) return; setOffset(0); setSelected(''); setShareLink(null); setQuery(search.trim()); }}><Search size={17} /><input type="search" aria-label="البحث في حملات المؤثرين" placeholder="اسم المؤثر أو رمز الحملة…" value={search} onChange={event => setSearch(event.target.value)} /><button type="submit" disabled={loading || busy}>بحث</button></form>
    {loading && !data && <p className="subscription-loading" role="status"><LoaderCircle size={23} />نحمّل الحملات…</p>}
    {data && <><div className="marketing-campaigns">{data.campaigns.map(campaign => <article key={campaign.id} className={selected === campaign.id ? 'selected' : ''}><div className="marketing-campaign-title"><span><Megaphone size={23} /></span><div><h4>{campaign.partnerName}</h4><p><bdi>{campaign.couponCode}</bdi> · خصم {number(campaign.discountPercent)}٪</p></div><span className={'marketing-status ' + (campaign.enabled && campaign.couponEnabled && (!campaign.endsAt || campaign.endsAt > Date.now()) ? 'active' : '')}>{campaign.endsAt && campaign.endsAt <= Date.now() ? 'منتهية' : campaign.enabled && campaign.couponEnabled ? 'مفعّلة' : 'موقوفة'}</span></div><div className="marketing-campaign-meta"><span>المشاركة: {campaign.revenueShareBps === null ? 'غير محددة' : number(campaign.revenueShareBps / 100) + '٪'}</span><span>احتساب العودة: {number(campaign.attributionDays)} يومًا</span><span>{campaign.endsAt ? 'تنتهي ' + campaignCalendarDate(campaign.endsAt) : 'حملة مفتوحة'}</span></div><div className="marketing-link-field"><Link2 size={16} /><input aria-label={'رابط إحالة ' + campaign.partnerName} dir="ltr" readOnly value={typeof window === 'undefined' ? '/r/' + campaign.slug : new URL('/r/' + campaign.slug, window.location.origin).href} /><button type="button" aria-label={'نسخ رابط إحالة ' + campaign.partnerName} onClick={() => void copy(new URL('/r/' + campaign.slug, window.location.origin).href)}><Copy size={16} /></button></div><div className="marketing-actions"><button type="button" className="sub-admin-button primary" disabled={busy} onClick={() => selectCampaign(campaign)}><BarChart3 size={15} />الإحصائيات والرابط الخاص</button>{data.canManage && <button type="button" className="sub-admin-button" disabled={busy} onClick={() => setEditor(campaign)}><Pencil size={14} />تعديل</button>}</div></article>)}</div>{!data.campaigns.length && <p className="subscription-empty">لا توجد حملات تطابق البحث.</p>}<div className="sub-admin-pagination"><button type="button" className="sub-admin-button" disabled={loading || busy || !offset} onClick={() => { setOffset(value => Math.max(0, value - 20)); setSelected(''); setShareLink(null); }}><ChevronRight size={15} />السابق</button><small>صفحة {number(Math.floor(offset / 20) + 1)}</small><button type="button" className="sub-admin-button" disabled={loading || busy || !data.hasMore} onClick={() => { setOffset(value => value + 20); setSelected(''); setShareLink(null); }}>التالي<ChevronLeft size={15} /></button></div></>}
    {selected && <div className="marketing-detail"><form className="marketing-date-filter" onSubmit={applyRange}><label>من تاريخ<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>إلى تاريخ<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label><button type="submit" className="sub-admin-button" disabled={loading || busy}>عرض الفترة</button><button type="button" className="sub-admin-button" disabled={loading || busy} onClick={() => void refresh()}><RefreshCw size={15} />تحديث</button><small>المواعيد بتوقيت جهازك.</small></form>{loading ? <p role="status" className="subscription-loading"><LoaderCircle size={22} />نحدّث أرقام الحملة…</p> : !error && data?.report && <MarketingReportView report={data.report} />}
      {active && data?.canManage && <section className="marketing-private"><h4><LockKeyhole size={19} />رابط إحصائيات خاص للمؤثر</h4><p>يعرض نتائج هذه الحملة فقط دون أسماء العملاء أو إيميلاتهم. أي شخص معه الرابط يقدر يطّلع عليه حتى تنتهي صلاحيته أو تلغيه.</p><p>{active.reportAccessExpiresAt && active.reportAccessExpiresAt > Date.now() ? 'الرابط الحالي صالح حتى ' + date(active.reportAccessExpiresAt) : 'لا يوجد رابط خاص سارٍ.'}</p><div className="marketing-actions"><label>صلاحية الرابط<select value={validity} onChange={event => setValidity(event.target.value)} disabled={busy}><option value="7">٧ أيام</option><option value="30">٣٠ يومًا</option><option value="90">٩٠ يومًا</option></select></label><button type="button" className="sub-admin-button" disabled={busy} onClick={() => setLinkConfirm('issue')}><Link2 size={15} />إنشاء رابط جديد</button><button type="button" className="sub-admin-button danger" disabled={busy || !active.reportAccessExpiresAt} onClick={() => setLinkConfirm('revoke')}><X size={15} />إلغاء الرابط الحالي</button></div>{linkConfirm && <div className="marketing-confirm"><p>{linkConfirm === 'issue' ? 'سيُلغى الرابط السابق وتصدر نسخة جديدة. أرسلها للمؤثر بعد نسخها.' : 'سيتوقف الرابط الحالي عن عرض التقرير فورًا.'}</p><button type="button" className="sub-admin-button primary" disabled={busy} onClick={() => void changeReportAccess(linkConfirm === 'issue' ? 'issueDashboard' : 'revokeDashboard')}>{busy ? 'جارٍ الحفظ…' : 'تأكيد'}</button><button type="button" className="sub-admin-button" disabled={busy} onClick={() => setLinkConfirm(null)}>تراجع</button></div>}{shareLink?.campaignId === active.id && <div className="marketing-once-link" role="status"><strong>انسخ الرابط الآن — يظهر مرة واحدة</strong><div className="marketing-link-field"><input aria-label="الرابط الخاص الجديد" dir="ltr" readOnly value={shareLink.url} /><button type="button" onClick={() => void copy(shareLink.url)} aria-label="نسخ الرابط الخاص"><Copy size={17} /></button></div><small>ينتهي {date(shareLink.expiresAt)}</small><a href={shareLink.url} target="_blank" rel="noopener noreferrer" className="sub-admin-button"><ExternalLink size={15} />معاينة تقرير المؤثر</a></div>}</section>}
    </div>}
  </section>;
}
