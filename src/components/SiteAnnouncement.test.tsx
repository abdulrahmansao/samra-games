import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import SiteAnnouncement from './SiteAnnouncement';
import {announcementActive,announcementDefaults,announcementSettings,isAnnouncementHref} from '@/lib/announcement';
import {siteSettingsSchema} from '@/lib/platform-validation';
import {platformDiff,applyPlatformPatch} from '@/lib/platform-patch';
import {projectPublicCatalog} from '@/lib/public-catalog';
import {seedData} from '@/lib/seed';

afterEach(()=>{cleanup();sessionStorage.clear();vi.useRealTimers();vi.restoreAllMocks();});
const active={...announcementDefaults,enabled:true,message:'أهلًا في {siteName}، الكود {coupon}',couponCode:'سمرة'};

it('saves announcement configuration through the existing validated revision-save payload',()=>{
  const settings=siteSettingsSchema.parse({...seedData.settings,announcement:active});
  const saved=applyPlatformPatch(seedData,platformDiff(seedData,{...seedData,settings}));
  const publicData=projectPublicCatalog(saved);
  expect(publicData.data.settings.announcement).toEqual(active);
  render(<SiteAnnouncement value={publicData.data.settings.announcement} siteName="سمرة"/>);
  expect(screen.getByRole('complementary')).toHaveTextContent('أهلًا في سمرة، الكود سمرة');
});

it('rejects script, credential, encoded slash, backslash and unknown template input on the server',()=>{
  for(const href of ['javascript:alert(1)','//evil.example','/\\evil.example','/%2fevil.example','https://user:pass@example.com','https://example.com/%0a']) {
    expect(isAnnouncementHref(href),href).toBe(false);
    expect(siteSettingsSchema.safeParse({...seedData.settings,announcement:{...active,href}}).success).toBe(false);
  }
  expect(isAnnouncementHref('/#subscriptions')).toBe(true);
  expect(isAnnouncementHref('https://samra.example/#subscriptions')).toBe(true);
  expect(siteSettingsSchema.safeParse({...seedData.settings,announcement:{...active,message:'{remaining}'}}).success).toBe(false);
  expect(siteSettingsSchema.safeParse({...seedData.settings,announcement:{...active,href:''}}).success).toBe(false);
});

it('renders admin text literally, and omits unknown fields from public configuration',()=>{
  const value={...active,message:'<script>alert(1)</script>',internalSecret:'must-not-leak'};
  const projected=announcementSettings(value);
  expect(projected).not.toHaveProperty('internalSecret');
  const {container}=render(<SiteAnnouncement value={projected} siteName="سمرة"/>);
  expect(container.querySelector('script')).toBeNull();
  expect(screen.getByRole('complementary')).toHaveTextContent('<script>alert(1)</script>');
});

it('never emits an unsafe draft URL in the admin preview',()=>{
  render(<SiteAnnouncement value={{...active,href:'javascript:alert(1)'}} siteName="سمرة" preview/>);
  expect(screen.queryByRole('link')).toBeNull();
  expect(()=>announcementSettings({message:null,href:42} as any)).not.toThrow();
});

it('enforces scheduled start/end boundaries and rejects inverted ranges',()=>{
  const value={...active,startsAt:'2026-11-14T10:00:00.000Z',endsAt:'2026-11-14T10:01:00.000Z'};
  const start=Date.parse(value.startsAt),end=Date.parse(value.endsAt);
  expect(announcementActive(value,start-1)).toBe(false);
  expect(announcementActive(value,start)).toBe(true);
  expect(announcementActive(value,end)).toBe(false);
  expect(siteSettingsSchema.safeParse({...seedData.settings,announcement:{...value,endsAt:value.startsAt}}).success).toBe(false);
  vi.useFakeTimers();vi.setSystemTime(start-1000);
  render(<SiteAnnouncement value={value} siteName="سمرة"/>);
  expect(screen.queryByRole('complementary')).toBeNull();
  act(()=>vi.advanceTimersByTime(1020));
  expect(screen.getByRole('complementary')).toBeVisible();
  act(()=>vi.advanceTimersByTime(60_000));
  expect(screen.queryByRole('complementary')).toBeNull();
});

it('remembers dismissal for this revision and reappears after the admin changes it',()=>{
  const {rerender}=render(<SiteAnnouncement value={active} siteName="سمرة"/>);
  fireEvent.click(screen.getByRole('button',{name:'إغلاق الإعلان لهذه الزيارة'}));
  expect(screen.queryByRole('complementary')).toBeNull();
  rerender(<SiteAnnouncement value={{...active,message:'إعلان جديد'}} siteName="سمرة"/>);
  expect(screen.getByRole('complementary')).toHaveTextContent('إعلان جديد');
});

it('respects disabled and home-only placement while allowing an admin-only preview',()=>{
  const {rerender}=render(<SiteAnnouncement siteName="سمرة"/>);
  expect(screen.queryByRole('complementary')).toBeNull();
  rerender(<SiteAnnouncement value={active} siteName="سمرة" page="public"/>);
  expect(screen.queryByRole('complementary')).toBeNull();
  rerender(<SiteAnnouncement value={{...active,placement:'public'}} siteName="سمرة" page="public"/>);
  expect(screen.getByRole('complementary')).toBeVisible();
  rerender(<SiteAnnouncement siteName="سمرة" preview/>);
  expect(screen.getByRole('complementary',{name:'معاينة الإعلان'})).toBeVisible();
});

it('keeps configured terms intact while expanding and preserves coupon copying',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
  render(<SiteAnnouncement value={active} siteName="سمرة"/>);
  const details=screen.getByRole('button',{name:'التفاصيل'});
  expect(details).toHaveAttribute('aria-expanded','false');
  fireEvent.click(details);
  expect(screen.getByRole('button',{name:'اختصر'})).toHaveAttribute('aria-expanded','true');
  await act(async()=>fireEvent.click(screen.getByRole('button',{name:'نسخ الكود سمرة'})));
  expect(writeText).toHaveBeenCalledExactlyOnceWith('سمرة');
  expect(screen.getByRole('status')).toHaveTextContent('نُسخ الكود');
});
