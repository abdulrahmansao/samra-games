'use client';
import {Megaphone} from 'lucide-react';
import {announcementDefaults, announcementSettings, type AnnouncementSettings} from '@/lib/announcement';
import SiteAnnouncement from './SiteAnnouncement';

// datetime-local is displayed in the admin's timezone and persisted as unambiguous UTC.
function localDate(value: string) {
  if (!value) return '';
  const date = new Date(value); if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0,16);
}
function utcDate(value: string) { const time = Date.parse(value); return value && Number.isFinite(time) ? new Date(time).toISOString() : ''; }

export default function AnnouncementEditor({value, siteName, onChange}: {
  value?: AnnouncementSettings; siteName: string; onChange: (value: AnnouncementSettings) => void;
}) {
  const settings = {...announcementDefaults, ...value};
  function change<K extends keyof AnnouncementSettings>(key: K, next: AnnouncementSettings[K]) { onChange({...settings, [key]: next}); }
  return <section className="ad-panel announcement-editor">
    <header className="content-heading"><Megaphone size={23}/><div><h3>إعلان أعلى الموقع</h3><p>رسالة قصيرة وزر واضح، مع موعد ظهور اختياري ومعاينة قبل الحفظ.</p></div></header>
    <label className="content-check"><input type="checkbox" checked={settings.enabled} onChange={e => change('enabled', e.target.checked)}/>تفعيل الإعلان</label>
    <label>نص الإعلان<textarea rows={3} maxLength={400} value={settings.message} onChange={e => change('message', e.target.value)}/><small>المتغيرات: {'{siteName}'} لاسم المنصة، و{'{coupon}'} للكود المكتوب أدناه. لا يدعم HTML.</small></label>
    <div className="ad-fields-two">
      <label>الكود للعرض والنسخ (اختياري)<input maxLength={40} value={settings.couponCode} onChange={e => change('couponCode', e.target.value)}/><small>عرض الكود هنا لا ينشئ خصمًا. أنشئ الكوبون واختبره من الباقات والخصومات أولًا.</small></label>
      <label>نص الزر<input maxLength={60} value={settings.buttonLabel} onChange={e => change('buttonLabel', e.target.value)}/></label>
      <label>رابط الزر<input dir="ltr" maxLength={1000} value={settings.href} onChange={e => change('href', e.target.value)}/><small>مثل /#subscriptions للباقات، /#games للألعاب، أو رابط HTTPS.</small></label>
      <label>الألوان<select value={settings.theme} onChange={e => change('theme', e.target.value as AnnouncementSettings['theme'])}><option value="purple">بنفسجي سمرة</option><option value="mint">نعناعي هادئ</option><option value="gold">ذهبي دافئ</option></select></label>
      <label>مكان الظهور<select value={settings.placement} onChange={e => change('placement', e.target.value as AnnouncementSettings['placement'])}><option value="home">الرئيسية فقط</option><option value="public">الرئيسية والباقات وصفحات الألعاب</option></select></label>
      <label className="content-check"><input type="checkbox" checked={settings.dismissible} onChange={e => change('dismissible', e.target.checked)}/>السماح بإغلاقه خلال الزيارة</label>
      <label>بداية الظهور<input type="datetime-local" value={localDate(settings.startsAt)} onChange={e => change('startsAt', utcDate(e.target.value))}/></label>
      <label>نهاية الظهور<input type="datetime-local" value={localDate(settings.endsAt)} onChange={e => change('endsAt', utcDate(e.target.value))}/></label>
    </div>
    <small>المواعيد حسب توقيت جهازك وتُحفظ بتوقيت موحّد. ترك الموعد فارغًا يلغي حده. الإعلان لا يظهر أثناء اللعب أو داخل الإدارة.</small>
    <SiteAnnouncement value={announcementSettings(settings)} siteName={siteName} preview/>
    <p className="ad-help">هذه معاينة حتى لو كان الإعلان معطّلًا أو مجدولًا. اضغط «حفظ التعديلات» في لوحة الإدارة لاعتمادها على الموقع.</p>
  </section>;
}
