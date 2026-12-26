import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import HomeCommunity,{gameIdeaMessage} from './HomeCommunity';
import {siteContent} from '@/lib/site-content';
import {siteSettingsSchema} from '@/lib/platform-validation';
import {seedData} from '@/lib/seed';
vi.mock('@tanstack/react-router',()=>({Link:({to,hash,children,...props}:any)=><a href={to+(hash?'#'+hash:'')} {...props}>{children}</a>}));
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const settings={...seedData.settings,footerWhatsApp:'966500000000'};
it('covers the seven onboarding topics with Samra-specific trial terms',()=>{
 const {container}=render(<HomeCommunity settings={settings} content={siteContent()}/>);
 expect(container.querySelectorAll('.home-faq details')).toHaveLength(7);
 expect(screen.getByText(/مافيا ولغز منتصف الليل ثلاث مباريات لكل لعبة/)).toBeInTheDocument();
 expect(screen.getByRole('link',{name:'شوف الباقات الحالية'})).toHaveAttribute('href','/#subscriptions');
 expect(container.querySelectorAll('details[name="samra-home-faq"]')).toHaveLength(7);
});
it('opens only a visitor-confirmed WhatsApp draft at the configured destination',()=>{
 const open=vi.spyOn(window,'open').mockImplementation(()=>null);
 render(<HomeCommunity settings={settings} content={siteContent()}/>);
 fireEvent.click(screen.getByText('شاركنا فكرتك'));
 fireEvent.change(screen.getByLabelText(/اسمك/),{target:{value:'نورة'}});
 fireEvent.change(screen.getByLabelText('فكرتك للعبة'),{target:{value:'تحدي الرسم & التخمين <script> مع الأصدقاء'}});
 expect(open).not.toHaveBeenCalled();
 fireEvent.submit(screen.getByRole('form',{name:'اقتراح لعبة'}));
 expect(open).toHaveBeenCalledOnce();
 const url=new URL(open.mock.calls[0][0] as string);
 expect(url.origin+url.pathname).toBe('https://wa.me/966500000000');
 expect(url.searchParams.get('text')).toContain('تحدي الرسم & التخمين <script> مع الأصدقاء');
 expect(url.searchParams.get('text')).toContain('نورة');
 expect(open.mock.calls[0].slice(1)).toEqual(['_blank','noopener,noreferrer']);
 expect(screen.queryByText(/تم إرسال/)).toBeNull();
});
it('rejects whitespace ideas and does not turn missing contact into a fallback phone',()=>{
 const open=vi.spyOn(window,'open').mockImplementation(()=>null);
 const {rerender}=render(<HomeCommunity settings={settings} content={siteContent()}/>);
 fireEvent.click(screen.getByText('شاركنا فكرتك'));
 fireEvent.change(screen.getByLabelText('فكرتك للعبة'),{target:{value:'            '}});
 fireEvent.submit(screen.getByRole('form',{name:'اقتراح لعبة'}));
 expect(open).not.toHaveBeenCalled();expect(screen.getByRole('status')).toHaveTextContent('عشرة أحرف');
 rerender(<HomeCommunity settings={{...settings,footerWhatsApp:''}} content={siteContent()}/>);
 expect(screen.getByRole('button',{name:'افتح الفكرة في واتساب'})).toBeDisabled();
 expect(screen.getByRole('link',{name:'تفتح صفحة الدعم'})).toHaveAttribute('href','/support');
});
it('preserves and validates admin FAQ and idea copy through the existing save schema',()=>{
 const saved=siteSettingsSchema.parse({...settings,homeFaq1Question:'كيف نربط الشاشة؟',homeFaq1Answer:'الجواب المعدل من الأدمن',ideaTitle:'فكرتك الجاية',ideaText:'وصف مخصص'});
 const content=siteContent(JSON.parse(JSON.stringify(saved)));
 render(<HomeCommunity settings={settings} content={content}/>);
 expect(screen.getByRole('heading',{name:'كيف نربط الشاشة؟'})).toBeInTheDocument();
 expect(screen.getByRole('heading',{name:'فكرتك الجاية'})).toBeInTheDocument();
 expect(siteSettingsSchema.safeParse({...saved,homeFaq1Answer:'س'.repeat(1001)}).success).toBe(false);
 expect(siteContent().homeFaq1Question).not.toBe(content.homeFaq1Question);
});
it('lets the admin hide individual questions or entire community sections with empty titles',()=>{
 const {container,rerender}=render(<HomeCommunity settings={settings} content={siteContent({homeFaq2Question:''})}/>);
 expect(container.querySelectorAll('.home-faq details')).toHaveLength(6);
 rerender(<HomeCommunity settings={settings} content={siteContent({homeFaqTitle:'',ideaTitle:''})}/>);
 expect(container.querySelector('section')).toBeNull();
});
it('bounds draft content without evaluating visitor text',()=>{
 expect(gameIdeaMessage('ن'.repeat(90),'ف'.repeat(1800))).not.toContain('ن'.repeat(61));
 expect(gameIdeaMessage('','ف'.repeat(1800))).not.toContain('ف'.repeat(1501));
});
