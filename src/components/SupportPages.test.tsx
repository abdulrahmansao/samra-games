import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {SupportPage,HelpPage,PrivacyPage} from './SupportPages';
import SiteFooter from './SiteFooter';
import {seedData} from '@/lib/seed';
import {supportMessage,supportWhatsAppUrl} from '@/lib/support';
vi.mock('@tanstack/react-router',()=>({Link:({to,hash,children,...props}:any)=><a href={to+(hash?'#'+hash:'')} {...props}>{children}</a>}));
vi.mock('@/lib/client-api',()=>({fetchJson:vi.fn(async()=>({data:{settings:{...seedData.settings,footerWhatsApp:'966500000000',footerLinkedIn:'https://www.linkedin.com/in/example/'}}}))}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('keeps direct personal contact links off the footer while exposing actual help routes',()=>{
 const {container}=render(<SiteFooter settings={seedData.settings} onRules={()=>{}}/>);
 expect(screen.getByRole('link',{name:'الدعم الفني'})).toHaveAttribute('href','/support');
 expect(screen.getByRole('link',{name:'المساعدة والبلاغات'})).toHaveAttribute('href','/help');
 expect(screen.getByRole('link',{name:'الخصوصية'})).toHaveAttribute('href','/privacy');
 expect(container.querySelector('a[href*="wa.me"],a[href*="linkedin"]')).toBeNull();
});
it('reads contact settings and presents them only in the contact page',async()=>{
 render(<SupportPage/>);
 await waitFor(()=>expect(screen.getByRole('link',{name:/تواصل عبر واتساب/})).toHaveAttribute('href','https://wa.me/966500000000'));
 expect(screen.getByRole('link',{name:/تواصل عبر لينكدإن/})).toHaveAttribute('href','https://www.linkedin.com/in/example/');
});
it('filters answers and prepares an encoded report without claiming it was sent',async()=>{
 const open=vi.spyOn(window,'open').mockImplementation(()=>null);render(<HelpPage/>);
 fireEvent.change(screen.getByRole('textbox',{name:'ابحث في المساعدة'}),{target:{value:'الدفع'}});expect(screen.getByText('دفعت ولم تتفعل الباقة، ماذا أفعل؟')).toBeVisible();
 fireEvent.change(screen.getByRole('textbox',{name:'وش صار معك؟'}),{target:{value:'توقف السؤال & <script> في جوالي'}});
 await waitFor(()=>expect(screen.getByRole('button',{name:/متابعة البلاغ عبر واتساب/})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:/متابعة البلاغ عبر واتساب/}));
 expect(open).toHaveBeenCalledOnce();const url=new URL(open.mock.calls[0][0] as string);expect(url.hostname).toBe('wa.me');expect(url.searchParams.get('text')).toContain('توقف السؤال & <script> في جوالي');
 expect(screen.queryByText(/تم إرسال البلاغ/)).toBeNull();expect(screen.getByText(/لا يُرسل البلاغ من الموقع/)).toBeVisible();open.mockRestore();
});
it('uses the actual payment provider and explains data requests without copying another platform',()=>{
 render(<PrivacyPage/>);expect(screen.getByText(/StreamPay/)).toBeVisible();expect(screen.getByRole('link',{name:/طلب يخص بياناتي/})).toHaveAttribute('href','/help#report');expect(screen.queryByText(/Lemon Squeezy/)).toBeNull();
});
it('validates destinations, encodes details, bounds input and normalizes Arabic session digits',()=>{
 expect(supportWhatsAppUrl('javascript:alert(1)')).toBeNull();
 const text=supportMessage({topic:'invalid',name:'نورة',reference:'١٢٣٤٥٦',message:'x'.repeat(1800)});expect(text).toContain('123456');expect(text).toContain('مشكلة أثناء اللعب');expect(text).not.toContain('x'.repeat(1501));
 expect(supportWhatsAppUrl('+966 50 000 0000','&? <script>')).toBe('https://wa.me/966500000000?text=%26%3F%20%3Cscript%3E');
});
