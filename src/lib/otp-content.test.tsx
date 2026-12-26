import {describe,expect,it} from 'vitest';
import {renderToString} from 'react-dom/server';
import SiteContentEditor from '../components/SiteContentEditor';
import {isOtpLogoUrl,isOtpTemplate,renderOtpText,siteContent} from './site-content';
import type {SiteSettings} from './types';

describe('Editable OTP content boundary',()=>{
  it('only substitutes the documented placeholder names',()=>{
    expect(isOtpTemplate('أهلًا {name}: {code}، {minutes} دقائق في {siteName}')).toBe(true);
    expect(isOtpTemplate('{constructor}')).toBe(false);
    expect(isOtpTemplate('رمزك {code')).toBe(false);
    expect(renderOtpText('رمزك {code} واسمك {name}',{code:'123456',name:'<b>صديق</b>'})).toBe('رمزك 123456 واسمك <b>صديق</b>');
  });
  it('rejects unsafe logo locations and invalid accent colors',()=>{
    for(const url of ['javascript:alert(1)','//evil.example/logo.png','data:image/png;base64,AAAA','https://user:pass@example.com/a.png','/../secret.svg'])expect(isOtpLogoUrl(url)).toBe(false);
    expect(isOtpLogoUrl('/images/logo.svg')).toBe(true);
    expect(isOtpLogoUrl('https://example.com/logo.png')).toBe(true);
    expect(siteContent({otpAccentColor:'red;position:fixed'}).otpAccentColor).toBe('#7654cf');
  });
  it('previews editable message text as escaped text, never executable HTML',()=>{
    const settings:SiteSettings={siteName:'ألعاب سمرة',tagline:'',heroTitle:'ألعاب',heroSubtitle:'',footerText:'',logoText:'س',logoUrl:'',primaryColor:'#7654cf',defaultDark:false,soundEnabled:true,
      otpEmailBody:'<script>alert(1)</script> {code}',otpTitle:'<img src=x onerror=alert(1)>'};
    const html=renderToString(<SiteContentEditor settings={settings} change={()=>{}}/>);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('رمز توضيحي غير صالح');
  });
});
