'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, Clock3 } from 'lucide-react';
import './subscription-countdown.css';

/** Presentation only. Access and the saved expiry are always enforced by the server. */
export default function SubscriptionCountdown({ expiresAt, serverNow }: { expiresAt: number; serverNow?: number }) {
  const [now, setNow] = useState(() => serverNow ?? Date.now());
  useEffect(() => {
    const offset = serverNow === undefined ? 0 : serverNow - Date.now();
    const tick = () => setNow(Date.now() + offset);
    tick();
    const timer = setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [expiresAt, serverNow]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) return null;
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const parts = [
    { value: Math.floor(seconds / 86400), label: 'يوم' },
    { value: Math.floor(seconds % 86400 / 3600), label: 'ساعة' },
    { value: Math.floor(seconds % 3600 / 60), label: 'دقيقة' },
    { value: seconds % 60, label: 'ثانية' },
  ];
  const expiry = new Date(expiresAt).toLocaleString('ar-SA-u-ca-gregory', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' });
  return <section className={'subscription-countdown' + (seconds === 0 ? ' is-expired' : '')} aria-label="مدة باقتك">
    <h2><Clock3 size={19} />{seconds ? 'الوقت المتبقي من باقتك' : 'انتهت مدة باقتك'}</h2>
    {seconds > 0 && <div className="subscription-countdown-digits" role="timer" aria-live="off" aria-label="الوقت المتبقي">{parts.map(part => <div key={part.label}><strong>{part.value.toLocaleString('ar-SA', { minimumIntegerDigits: 2 })}</strong><span>{part.label}</span></div>)}</div>}
    <p><CalendarClock size={17} /><span>{seconds ? 'تنتهي في ' : 'انتهت في '}<time dateTime={new Date(expiresAt).toISOString()}>{expiry}</time><small>بتوقيت السعودية</small></span></p>
    {seconds === 0 && <a href="/#subscriptions">استعرض الباقات وجدد لمّتك</a>}
  </section>;
}
