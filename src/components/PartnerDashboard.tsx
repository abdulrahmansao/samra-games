'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, BarChart3, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { MarketingReport } from '@/lib/marketing-types';
import { fetchJson, postJson } from '@/lib/client-api';
import MarketingReportView from './MarketingReportView';
import { marketingDateRange } from './marketing-report-range';
import './marketing.css';

type PartnerTarget = { campaignId: string; campaignSlug?: never } | { campaignSlug: string; campaignId?: never };

export default function PartnerDashboard({ campaignId, campaignSlug }: PartnerTarget) {
  const [report, setReport] = useState<MarketingReport | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [range, setRange] = useState<{ from?: number; to?: number }>({}), [revision, setRevision] = useState(0);
  const targetKey = campaignSlug === undefined ? 'id:' + campaignId : 'slug:' + campaignSlug;
  const bootstrap = useRef<{ targetKey: string; token: string | null; promise: Promise<void> | null } | null>(null);
  const sequence = useRef(0);
  const load = useCallback(async (signal: AbortSignal) => {
    const current = ++sequence.current; setLoading(true); setError(''); setReport(null);
    if (!bootstrap.current || bootstrap.current.targetKey !== targetKey) {
      const token = new URLSearchParams(window.location.hash.slice(1)).get('access');
      // Remove the capability before starting a request. Never persist it in browser storage.
      if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      bootstrap.current = { targetKey, token, promise: null };
    }
    const entry = bootstrap.current;
    try {
      if (!entry.promise) entry.promise = entry.token
        ? postJson('/api/marketing', { action: 'exchange', ...(campaignSlug === undefined ? { campaignId } : { slug: campaignSlug }), token: entry.token }).then(() => { entry.token = null; })
        : Promise.resolve();
      await entry.promise;
      if (signal.aborted) return;
      const params = new URLSearchParams(campaignSlug === undefined ? { campaignId: campaignId! } : { slug: campaignSlug });
      if (range.from) params.set('from', String(range.from)); if (range.to) params.set('to', String(range.to));
      const result = await fetchJson<MarketingReport>('/api/marketing?' + params, { signal });
      if (current === sequence.current && !signal.aborted) setReport(result);
    } catch (cause) {
      if (current === sequence.current && !signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذّر فتح التقرير.');
      if (entry.token) entry.promise = null;
    } finally { if (current === sequence.current && !signal.aborted) setLoading(false); }
  }, [campaignId, campaignSlug, targetKey, range]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => { controller.abort(); }; }, [load, revision]);
  function filter(event: FormEvent) { event.preventDefault(); try { setRange(marketingDateRange(from, to)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'اختر فترة صحيحة.'); } }
  return <main className="partner-dashboard" dir="rtl">
    <header className="partner-header"><a href="/" aria-label="العودة إلى ألعاب سمرة"><span className="partner-brand-mark">سَ</span><span>ألعاب سمرة<small>مع بعض، تكبر اللمّة</small></span></a><span><LockKeyhole size={15} />تقرير خاص</span></header>
    <section className="partner-intro"><span><BarChart3 size={30} /></span><div><p>شراكتك مع سمرة</p><h1>{report ? 'أثر ' + report.campaign.partnerName + ' في اللمّة' : 'كل دعوة، لها أثر'}</h1><p>زيارات وتجارب واشتراكات؛ أرقام واضحة لحملتك، في مكان واحد.</p></div></section>
    {loading && <section className="partner-state" role="status"><LoaderCircle size={30} /><h2>نجهّز أرقام حملتك…</h2></section>}
    {error && <section className="partner-state"><TriangleAlert size={34} /><h2>ما قدرنا نعرض التقرير</h2><p role="alert">{error}</p><p>إذا انتهت صلاحية الرابط أو أُلغي، اطلب رابطًا جديدًا من إدارة سمرة.</p><button type="button" className="button primary" onClick={() => setRevision(value => value + 1)} disabled={loading}><RefreshCw size={17} />حاول مرة ثانية</button></section>}
    {report && <><form className="marketing-date-filter" onSubmit={filter}><label>من تاريخ<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>إلى تاريخ<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label><button type="submit" className="button" disabled={loading}>عرض الفترة</button><button type="button" className="button" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} />تحديث الأرقام</button><small>المواعيد بتوقيت جهازك.</small></form><MarketingReportView report={report} /></>}
    <footer className="partner-footer"><p><ShieldCheck size={16} />هذا التقرير يعرض مجاميع الحملة فقط، دون بيانات العملاء الشخصية.</p><a href="/"><ArrowRight size={16} />إلى ألعاب سمرة</a></footer>
  </main>;
}
