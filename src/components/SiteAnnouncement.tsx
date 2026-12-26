'use client';
import {useEffect, useState} from 'react';
import {ArrowLeft, Check, Copy, Megaphone, X} from 'lucide-react';
import {announcementActive, announcementSettings, announcementText, type AnnouncementSettings} from '@/lib/announcement';
import './site-announcement.css';
import {Button} from '@/components/ui/button';

export default function SiteAnnouncement({value, siteName, page = 'home', preview = false}: {
  value?: Partial<AnnouncementSettings>; siteName: string; page?: 'home' | 'public'; preview?: boolean;
}) {
  const settings = announcementSettings(value), identity = JSON.stringify(settings);
  const [now, setNow] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    setCopyStatus('');
    setExpanded(false);
    try { setDismissed(sessionStorage.getItem('samra-announcement-dismissed') || ''); } catch { setDismissed(''); }
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      const current = Date.now(); setNow(current);
      const next = [settings.startsAt, settings.endsAt].map(Date.parse).filter(time => time > current);
      if (next.length) timer = setTimeout(update, Math.min(Math.min(...next) - current + 20, 2_147_000_000));
    }
    update(); document.addEventListener('visibilitychange', update);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
  }, [identity]);
  if (!preview && ((page !== 'home' && settings.placement !== 'public') || dismissed === identity ||
    // Unscheduled content is safe to render on the server; scheduled content waits for hydration.
    (now === null && (!!settings.startsAt || !!settings.endsAt)) || !announcementActive(settings, now ?? 0))) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(settings.couponCode); setCopyStatus('نُسخ الكود'); }
    catch { setCopyStatus('تعذّر النسخ. حدّد الكود وانسخه.'); }
  }
  return <aside className={'site-announcement announcement-' + settings.theme + (expanded ? ' announcement-expanded' : '')} aria-label={preview ? 'معاينة الإعلان' : 'إعلان سمرة'}>
    <div className="announcement-inner"><Megaphone size={20} aria-hidden="true"/>
      <p>{announcementText(settings, siteName)}</p>
      <Button variant="ghost" type="button" className="announcement-details" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'اختصر':'التفاصيل'}</Button>
      {settings.couponCode && <Button variant="ghost" type="button" className="announcement-code" onClick={copy} aria-label={'نسخ الكود ' + settings.couponCode}>
        <bdi>{settings.couponCode}</bdi>{copyStatus === 'نُسخ الكود' ? <Check size={15}/> : <Copy size={15}/>}</Button>}
      {settings.href && settings.buttonLabel && <a href={settings.href} className="announcement-link" onClick={preview ? event => event.preventDefault() : undefined} rel="noopener noreferrer">{settings.buttonLabel}<ArrowLeft size={15}/></a>}
      {!preview && settings.dismissible && <Button variant="ghost" type="button" className="announcement-close" aria-label="إغلاق الإعلان لهذه الزيارة" onClick={() => {setDismissed(identity); try {sessionStorage.setItem('samra-announcement-dismissed', identity);} catch {}}}><X size={18}/></Button>}
      {copyStatus && <span className="announcement-status" role="status">{copyStatus}</span>}
    </div>
  </aside>;
}
