'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Download, History, LoaderCircle, RefreshCw, Search, X } from 'lucide-react';
import type { SubscriptionCoupon, SubscriptionCouponUsageResponse } from '@/lib/subscription-types';
import { fetchJson } from '@/lib/client-api';

const number = (value: number) => value.toLocaleString('ar-SA', { maximumFractionDigits: 2 });
const money = (minor: number) => number(minor / 100) + ' ر.س';
const date = (value: number) => new Date(value).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
const paymentLabels = { reserved: 'حجز بانتظار الدفع', paid: 'دفع مؤكد', refunded: 'مسترد بالكامل', partial_refund: 'استرداد جزئي', cancelled: 'ملغي', manual: 'تفعيل يدوي', review: 'قيد التحقق' };
const orderLabels = { pending: 'معلّق', active: 'مفعّل', cancelled: 'ملغي', revoked: 'أُلغي الاشتراك' };
const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/^(\s*[=+\-@]|[\t\r\n])/, "'$&").replace(/"/g, '""') + '"';

export default function CouponUsage({ coupon, onClose }: { coupon: SubscriptionCoupon; onClose: () => void }) {
  const [data, setData] = useState<SubscriptionCouponUsageResponse | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [offset, setOffset] = useState(0), [revision, setRevision] = useState(0);
  const sequence = useRef(0);
  useEffect(() => {
    const current = ++sequence.current, controller = new AbortController(); setLoading(true); setError(''); setData(null);
    fetchJson<SubscriptionCouponUsageResponse>('/api/admin-subscriptions?' + new URLSearchParams({ couponId: coupon.id, search: query, offset: String(offset), limit: '40' }), { signal: controller.signal })
      .then(result => { if (sequence.current === current) setData(result); })
      .catch(cause => { if (!controller.signal.aborted && sequence.current === current) setError(cause instanceof Error ? cause.message : 'تعذّر تحميل سجل الكود.'); })
      .finally(() => { if (sequence.current === current) setLoading(false); });
    return () => { controller.abort(); };
  }, [coupon.id, query, offset, revision]);
  function submit(event: FormEvent) { event.preventDefault(); setOffset(0); setQuery(search.trim()); }
  function download() {
    if (!data || loading) return;
    const rows = [['اللاعب', 'الإيميل', 'الباقة', 'تاريخ الطلب', 'حالة الطلب', 'حالة الدفع', 'السعر بالريال', 'الخصم بالريال', 'الإجمالي بالريال', 'المحصّل بالريال', 'المسترد بالريال'], ...data.usages.map(row => [row.accountName, row.email, row.planName, date(row.createdAt), orderLabels[row.status], paymentLabels[row.paymentState], row.priceMinor / 100, row.discountMinor / 100, row.totalMinor / 100, row.capturedMinor / 100, row.refundedMinor / 100])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'samra-coupon-usage-page-' + (Math.floor(offset / 40) + 1) + '.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="sub-admin-editor" aria-label={'سجل استخدام ' + coupon.code}>
    <header><h3><History size={19} />استخدامات <bdi>{coupon.code}</bdi></h3><button type="button" className="sub-admin-icon" onClick={onClose} aria-label="إغلاق سجل الاستخدام"><X size={17} /></button></header>
    <p className="sub-admin-footnote">الطلبات المعلقة تحجز مكانًا في حد الاستخدام. يظهر الدفع المؤكد منفصلًا عن التفعيل اليدوي، ولا تعيد الاستردادات استخدام العرض.</p>
    <form className="sub-admin-search" onSubmit={submit}><Search size={17} /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="اسم اللاعب أو إيميله…" aria-label="البحث في استخدامات الكود" /><button disabled={loading}>بحث</button></form>
    <div className="sub-admin-usage-actions"><button type="button" className="sub-admin-button" disabled={loading} onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} />تحديث السجل</button><button type="button" className="sub-admin-button" disabled={loading || !data?.usages.length} onClick={download}><Download size={14} />تصدير هذه الصفحة</button>{data && <small>{number(data.total)} طلب يطابق البحث</small>}</div>
    {error && <p className="subscription-error" role="alert">{error}</p>}
    {loading && <p className="subscription-loading" role="status"><LoaderCircle size={20} />نحمّل الاستخدامات…</p>}
    {!loading && data && <><div className="sub-admin-table-wrap"><table className="sub-admin-table"><thead><tr><th>اللاعب</th><th>الباقة والطلب</th><th>قبل الخصم</th><th>الخصم</th><th>الإجمالي</th><th>الدفع والاسترداد</th></tr></thead><tbody>{data.usages.map(row => <tr key={row.id}><td><strong>{row.accountName || 'حساب مسجّل'}</strong><small><bdi>{row.email || row.phone || '—'}</bdi></small></td><td><strong>{row.planName}</strong><small>{date(row.createdAt)}</small><small>{orderLabels[row.status]}</small></td><td>{money(row.priceMinor)}</td><td>{money(row.discountMinor)}<small>{number(row.discountPercent)}٪</small></td><td>{money(row.totalMinor)}</td><td><strong>{paymentLabels[row.paymentState]}</strong><small>محصّل {money(row.capturedMinor)}</small><small>مسترد {money(row.refundedMinor)}</small></td></tr>)}</tbody></table>{!data.usages.length && <p className="subscription-empty">ما فيه استخدامات تطابق البحث.</p>}</div><div className="sub-admin-pagination"><button className="sub-admin-button" type="button" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 40))}><ChevronRight size={15} />السابق</button><small>صفحة {number(Math.floor(offset / 40) + 1)}</small><button className="sub-admin-button" type="button" disabled={offset + data.usages.length >= data.total} onClick={() => setOffset(value => value + 40)}>التالي<ChevronLeft size={15} /></button></div></>}
  </section>;
}
