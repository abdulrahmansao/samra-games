/** Presentation only. Coupon eligibility and prices must be verified by checkout. */
export interface AnnouncementSettings {
  enabled: boolean;
  message: string;
  couponCode: string;
  buttonLabel: string;
  href: string;
  theme: 'purple' | 'mint' | 'gold';
  placement: 'home' | 'public';
  dismissible: boolean;
  startsAt: string;
  endsAt: string;
}

export const announcementDefaults: AnnouncementSettings = {
  enabled: false,
  message: 'أهلًا بكم في {siteName}… اختاروا لعبتكم وخلّونا نبدأ.',
  couponCode: '', buttonLabel: 'شوف الألعاب', href: '/#games',
  theme: 'purple', placement: 'home', dismissible: true, startsAt: '', endsAt: '',
};

export function isAnnouncementHref(value: string): boolean {
  if (!value) return true;
  if (value.length > 1000 || /[\\\s\u0000-\u001f\u007f]/u.test(value)) return false;
  try {
    const decoded = decodeURIComponent(value);
    if (/[\\\u0000-\u001f\u007f]/u.test(decoded) || decoded.startsWith('//')) return false;
    const url = new URL(value, 'https://samra.invalid');
    return value.startsWith('/') ? url.origin === 'https://samra.invalid' :
      value.startsWith('https://') && !url.username && !url.password;
  } catch { return false; }
}

export function isAnnouncementTemplate(value: string): boolean {
  return !/[{}]/.test(value.replace(/\{(?:siteName|coupon)\}/g, ''));
}

export function announcementSettings(value?: Partial<AnnouncementSettings>): AnnouncementSettings {
  const settings = {...announcementDefaults};
  for (const key of Object.keys(announcementDefaults) as (keyof AnnouncementSettings)[]) {
    if (typeof value?.[key] === typeof announcementDefaults[key]) Object.assign(settings, {[key]: value![key]});
  }
  // Fail closed for malformed old content as well as validated admin saves.
  if (!isAnnouncementHref(settings.href)) { settings.enabled = false; settings.href = ''; }
  if (!isAnnouncementTemplate(settings.message)) settings.enabled = false;
  if (!['purple', 'mint', 'gold'].includes(settings.theme)) settings.theme = 'purple';
  return settings;
}

export function announcementActive(settings: AnnouncementSettings, now: number): boolean {
  if (!settings.enabled || !settings.message.trim()) return false;
  const start = settings.startsAt ? Date.parse(settings.startsAt) : -Infinity;
  const end = settings.endsAt ? Date.parse(settings.endsAt) : Infinity;
  return !Number.isNaN(start) && !Number.isNaN(end) && start < end && now >= start && now < end;
}

export function announcementText(settings: AnnouncementSettings, siteName: string): string {
  return settings.message.replace(/\{(siteName|coupon)\}/g, (_, key: string) => key === 'siteName' ? siteName : settings.couponCode);
}
