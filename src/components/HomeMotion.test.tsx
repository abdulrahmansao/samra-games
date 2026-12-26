import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import HomeMotion from './HomeMotion';
import {siteContent} from '@/lib/site-content';
import {siteSettingsSchema} from '@/lib/platform-validation';
import {seedData} from '@/lib/seed';

let preference:{matches:boolean;addEventListener:ReturnType<typeof vi.fn>;removeEventListener:ReturnType<typeof vi.fn>};
let observe:ReturnType<typeof vi.fn>,disconnect:ReturnType<typeof vi.fn>;
let intersect:IntersectionObserverCallback;
beforeEach(()=>{
 localStorage.removeItem('samar-home-motion');
 preference={matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()};
 vi.spyOn(window,'matchMedia').mockImplementation(()=>preference as unknown as MediaQueryList);
 vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue({top:2000} as DOMRect);
 observe=vi.fn();disconnect=vi.fn();
 vi.stubGlobal('IntersectionObserver',class {constructor(callback:IntersectionObserverCallback){intersect=callback;}observe=observe;unobserve=vi.fn();disconnect=disconnect;});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const card=<section data-reveal aria-label="بطاقة"><button>ابدأ</button></section>;
it('reveals offscreen content on intersection and keyboard focus',()=>{
 const {rerender}=render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 const section=screen.getByRole('region',{name:'بطاقة'});expect(section).toHaveAttribute('data-reveal','pending');
 act(()=>intersect([{target:section,isIntersecting:true,intersectionRatio:1,time:0,rootBounds:null,boundingClientRect:section.getBoundingClientRect(),intersectionRect:section.getBoundingClientRect()}],{} as IntersectionObserver));
 expect(section).toHaveAttribute('data-reveal','visible');
 rerender(<HomeMotion refreshKey="b"><section key="b" data-reveal aria-label="جديدة"><button>جاهز</button></section></HomeMotion>);
 expect(screen.getByRole('region',{name:'جديدة'})).toHaveAttribute('data-reveal','pending');
 fireEvent.focus(screen.getByRole('button',{name:'جاهز'}));expect(screen.getByRole('region',{name:'جديدة'})).toHaveAttribute('data-reveal','visible');
});
it('keeps pending cards observable after filtering or a refresh',()=>{
 const {rerender}=render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 rerender(<HomeMotion refreshKey="b">{card}</HomeMotion>);
 expect(observe).toHaveBeenCalledTimes(2);expect(screen.getByRole('region')).toHaveAttribute('data-reveal','pending');
});
it('keeps content visible when reduced motion is enabled or the observer is unavailable',()=>{
 preference.matches=true;const {unmount}=render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 expect(screen.getByRole('region')).toHaveAttribute('data-reveal','visible');expect(observe).not.toHaveBeenCalled();unmount();
 vi.stubGlobal('IntersectionObserver',undefined);render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 expect(screen.getByRole('region')).not.toHaveAttribute('data-reveal','pending');
});
it('reveals pending content when the device motion preference changes',()=>{
 render(<HomeMotion refreshKey="a">{card}</HomeMotion>);preference.matches=true;
 act(()=>preference.addEventListener.mock.calls[0][1]());
 expect(screen.getByRole('region')).toHaveAttribute('data-reveal','visible');expect(disconnect).toHaveBeenCalled();
});
it('preserves edited feature copy and visibility through the server settings schema',()=>{
 const saved=siteSettingsSchema.parse({...seedData.settings,featuresTitle:'سمرة على كيفكم',featureScreenText:'شاشتكم تجمع اللمّة',showFeatures:false});
 const loaded=siteContent(JSON.parse(JSON.stringify(saved)));
 expect(loaded.featuresTitle).toBe('سمرة على كيفكم');expect(loaded.featureScreenText).toBe('شاشتكم تجمع اللمّة');expect(loaded.showFeatures).toBe(false);
 expect(siteContent(seedData.settings).showFeatures).toBe(true);
 expect(siteSettingsSchema.safeParse({...saved,featuresNavLabel:' '}).success).toBe(false);
 expect(siteSettingsSchema.safeParse({...saved,featureScreenTitle:'س'.repeat(101)}).success).toBe(false);
});
it('lets a visitor pause automatic movement and remembers only that preference',()=>{
 const {unmount}=render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 expect(screen.getByRole('main')).toHaveAttribute('data-motion','on');
 fireEvent.click(screen.getByRole('button',{name:'إيقاف الحركات التلقائية'}));
 expect(screen.getByRole('main')).toHaveAttribute('data-motion','off');
 expect(screen.getByRole('region')).toHaveAttribute('data-reveal','visible');
 expect(localStorage.getItem('samar-home-motion')).toBe('off');unmount();
 render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 expect(screen.getByRole('main')).toHaveAttribute('data-motion','off');
});
it('only marks an illustration active while it is in view',()=>{
 render(<HomeMotion refreshKey="a"><div data-ambient data-testid="illustration"/></HomeMotion>);
 const art=screen.getByTestId('illustration');
 const entry=(visible:boolean):IntersectionObserverEntry=>({target:art,isIntersecting:visible,intersectionRatio:visible?1:0,time:0,rootBounds:null,boundingClientRect:art.getBoundingClientRect(),intersectionRect:art.getBoundingClientRect()});
 expect(art).toHaveAttribute('data-ambient','idle');
 act(()=>intersect([entry(true)],{} as IntersectionObserver));expect(art).toHaveAttribute('data-ambient','visible');
 act(()=>intersect([entry(false)],{} as IntersectionObserver));expect(art).toHaveAttribute('data-ambient','idle');
});
it('pauses automatic movement when the tab is hidden',()=>{
 render(<HomeMotion refreshKey="a">{card}</HomeMotion>);
 const hidden=vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden');
 fireEvent(document,new Event('visibilitychange'));expect(screen.getByRole('main')).toHaveAttribute('data-motion','off');
 hidden.mockReturnValue('visible');fireEvent(document,new Event('visibilitychange'));expect(screen.getByRole('main')).toHaveAttribute('data-motion','on');
});
