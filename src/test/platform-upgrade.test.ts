import {describe,expect,it} from 'vitest';
import {seedData} from '@/lib/seed';
import {siteSettingsSchema,validateAppData} from '@/lib/platform-validation';
import {contentTextDefaults} from '@/lib/site-content';
import {upgradeContent,CONTENT_VERSION} from '@/lib/store';

describe('New content validation and upgrade',()=>{
  it('accepts the expanded image catalog without weakening platform validation',()=>{
    const data=validateAppData({...structuredClone(seedData),questions:[]});
    expect(data.games.find(game=>game.engine==='guess')?.settings.guessCategories.length).toBeGreaterThan(5);
  });
  it('rejects unsupported OTP placeholders, unsafe logos and blank action labels',()=>{
    for(const change of [{otpEmailBody:'رمزك {secret}'},{otpLogoUrl:'javascript:alert(1)'},{otpSendLabel:'   '},{otpAccentColor:'red'}]){
      expect(siteSettingsSchema.safeParse({...seedData.settings,...change}).success).toBe(false);
    }
    expect(siteSettingsSchema.safeParse({...seedData.settings,otpEmailBody:'أهلًا {name}: {code} — {minutes}'}).success).toBe(true);
  });
  it('updates only exact legacy account copy and preserves edited copy',()=>{
    const data=structuredClone(seedData);
    data.settings.subscriptionFaq2Answer='أكيد. ادخل بنفس رقم الجوال وكلمة المرور، وتلقى اشتراكك وجولاتك المحفوظة.';
    data.settings.subscriptionFaq3Answer='هذه صياغة المالك الخاصة';
    const upgraded=upgradeContent(data,10).data;
    expect(upgraded.settings.subscriptionFaq2Answer).toBe(contentTextDefaults.subscriptionFaq2Answer);
    expect(upgraded.settings.subscriptionFaq3Answer).toBe('هذه صياغة المالك الخاصة');
    expect(CONTENT_VERSION).toBeGreaterThan(10);
  });
});
