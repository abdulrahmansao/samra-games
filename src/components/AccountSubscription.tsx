'use client';
import { useEffect, useState } from 'react';
import { fetchJson } from '@/lib/client-api';
import type { SubscriptionCatalog } from '@/lib/subscription-types';
import SubscriptionCountdown from './SubscriptionCountdown';

export default function AccountSubscription() {
  const [data, setData] = useState<SubscriptionCatalog['entitlement'] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetchJson<SubscriptionCatalog>('/api/subscriptions', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setData(result.entitlement);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  if (data?.expiresAt && data.active) return <SubscriptionCountdown expiresAt={data.expiresAt} serverNow={Number.isFinite(data.remainingSeconds) ? data.expiresAt - data.remainingSeconds * 1000 : undefined} />;
  return <section className="account-card" aria-label="باقتي"><h2>باقتي</h2><p>{error ? 'تعذّر تحميل حالة الباقة.' : !data ? 'نحمّل حالة باقتك…' : data.admin ? 'وصول الإدارة متاح لجميع الألعاب.' : data.unlimited ? 'اشتراكك مفتوح دون تاريخ انتهاء.' : 'اختر باقتك واجمع اللمّة.'}</p><a href="/#subscriptions">عرض الباقات وسجل اشتراكاتي</a></section>;
}
