import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarketingAdmin from '@/components/MarketingAdmin';
import PartnerDashboard from '@/components/PartnerDashboard';
import MarketingReportView from '@/components/MarketingReportView';
import { marketingDateRange } from '@/components/marketing-report-range';
import type { MarketingAdminData, MarketingCampaign, MarketingReport } from '@/lib/marketing-types';
import type { SubscriptionCoupon, SubscriptionPlan } from '@/lib/subscription-types';

const coupon: SubscriptionCoupon = { id:'c1',code:'سمرة',percentOff:50,enabled:true,expiresAt:null,maxRedemptions:1000,maxRedemptionsPerAccount:1,eligiblePlanIds:['month'],redemptions:0,reservedRedemptions:0,completedRedemptions:0,createdAt:1000 };
const plan: SubscriptionPlan = { id:'month',name:'باقة الشهر',description:'لمّة سمرة',durationMinutes:43200,priceMinor:5000,currency:'SAR',enabled:true,isTrial:false,sortOrder:1 };
const campaign: MarketingCampaign = { id:'m1',slug:'creator',partnerName:'مؤثر سمرة',couponId:'c1',couponCode:'سمرة',discountPercent:50,enabled:true,couponEnabled:true,revenueShareBps:null,attributionDays:30,eligiblePlanIds:['month'],revision:1,createdAt:1000,updatedAt:1000,reportAccessExpiresAt:null };
const report: MarketingReport = { campaign,metrics:{from:0,to:Date.now(),entryHits:20,visits:12,uniqueVisitors:9,attributedAccounts:4,trialsStarted:3,trialConversions:1,trialConversionPercent:33.33,paidSubscribers:2,paidSubscriptions:3,directSubscriptions:1,convertedSubscriptions:1,repeatSubscriptions:1,pendingOrders:1,discountMinor:7500,capturedMinor:7500,refundedMinor:1000,netCollectedMinor:6500,pendingRefundMinor:500,commissionMinor:null,commissionOnHoldMinor:100,pricedCommissionMinor:550,reviewCollectedMinor:500,fullyRefundedSubscriptions:0,unpricedSubscriptions:1,currency:'SAR'} };
const admin = (canManage=true, withReport=false): MarketingAdminData => ({ campaigns:[campaign],report:withReport?report:null,canManage,offset:0,limit:20,hasMore:false });
const ok=(body:unknown)=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
const mockFetch=vi.fn();
beforeEach(()=>{mockFetch.mockReset();vi.stubGlobal('fetch',mockFetch);window.history.replaceState(null,'','/');});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});

describe('marketing admin',()=>{
  it('keeps campaign and private link mutation controls out of delegated admin view',async()=>{
    mockFetch.mockImplementation(()=>Promise.resolve(ok(admin(false,true))));
    await act(async()=>{render(<MarketingAdmin coupons={[coupon]} plans={[plan]}/>);});
    expect(screen.queryByRole('button',{name:'حملة جديدة'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'الإحصائيات والرابط الخاص'}));
    await screen.findByText('من وين جاءت الاشتراكات؟');
    expect(screen.queryByRole('button',{name:'إنشاء رابط جديد'})).toBeNull();
    expect(screen.queryByRole('button',{name:'إلغاء الرابط الحالي'})).toBeNull();
  });
  it('preserves the difference between an unspecified share and an explicit zero',async()=>{
    const bodies:Record<string,unknown>[]=[];
    mockFetch.mockImplementation((_url:string,init?:RequestInit)=>{if(init?.method==='POST'){bodies.push(JSON.parse(String(init.body)));return Promise.resolve(ok({campaign}));}return Promise.resolve(ok(admin()));});
    await act(async()=>{render(<MarketingAdmin coupons={[coupon]} plans={[plan]}/>);});
    for(const share of ['', '0']){
      fireEvent.click(screen.getByRole('button',{name:'حملة جديدة'}));
      fireEvent.change(screen.getByLabelText('اسم المؤثر'),{target:{value:'مؤثر جديد'}});
      fireEvent.change(screen.getByLabelText(/رمز الرابط/),{target:{value:'new-creator'}});
      fireEvent.change(screen.getByLabelText(/كود الخصم المرتبط/),{target:{value:'c1'}});
      fireEvent.change(screen.getByLabelText(/نسبة مشاركة الدخل/),{target:{value:share}});
      await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الحملة'}));});
    }
    expect(bodies.map(body=>body.revenueShareBps)).toEqual([null,0]);
    expect(bodies[0]).toMatchObject({action:'saveCampaign',couponId:'c1',attributionDays:30,enabled:false,endsAt:null,expectedEndsAt:null});
  });
  it('saves a chosen Saudi end date and refreshes the parent coupon catalog',async()=>{
    const bodies:Record<string,unknown>[]=[]; const onSaved=vi.fn().mockResolvedValue(undefined);
    mockFetch.mockImplementation((_url:string,init?:RequestInit)=>{if(init?.method==='POST'){bodies.push(JSON.parse(String(init.body)));return Promise.resolve(ok({campaign}));}return Promise.resolve(ok(admin()));});
    await act(async()=>{render(<MarketingAdmin coupons={[coupon]} plans={[plan]} onSaved={onSaved}/>);});
    fireEvent.click(screen.getByRole('button',{name:'تعديل'}));
    fireEvent.click(screen.getByRole('radio',{name:/حتى تاريخ محدد/}));
    expect(screen.getByRole('button',{name:'حفظ الحملة'})).toBeDisabled();
    fireEvent.change(screen.getByLabelText('تاريخ انتهاء الحملة'),{target:{value:'2099-12-10'}});
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الحملة'}));});
    expect(bodies[0]).toMatchObject({id:'m1',endsAt:Date.parse('2099-12-10T23:59:59.999+03:00'),expectedEndsAt:null});
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
  it('preserves an existing exact expired time on metadata edits and can reopen the campaign',async()=>{
    const endsAt=Date.parse('2025-06-03T07:11:24.321Z');const bodies:Record<string,unknown>[]=[];
    mockFetch.mockImplementation((_url:string,init?:RequestInit)=>{if(init?.method==='POST'){bodies.push(JSON.parse(String(init.body)));return Promise.resolve(ok({campaign}));}return Promise.resolve(ok({...admin(),campaigns:[{...campaign,endsAt}]}));});
    await act(async()=>{render(<MarketingAdmin coupons={[{...coupon,expiresAt:endsAt}]} plans={[plan]}/>);});
    fireEvent.click(screen.getByRole('button',{name:'تعديل'}));
    expect(screen.getByLabelText('تاريخ انتهاء الحملة')).toHaveValue('2025-06-03');
    fireEvent.change(screen.getByLabelText('اسم المؤثر'),{target:{value:'اسم جديد'}});
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الحملة'}));});
    expect(bodies[0]).toMatchObject({endsAt,expectedEndsAt:endsAt});
    fireEvent.click(screen.getByRole('button',{name:'تعديل'}));
    fireEvent.click(screen.getByRole('radio',{name:/مفتوحة/}));
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الحملة'}));});
    expect(bodies[1]).toMatchObject({endsAt:null,expectedEndsAt:endsAt});
  });
  it('starts a new campaign with the selected coupon expiry without silently making it open',async()=>{
    const endsAt=Date.parse('2099-12-10T10:15:20.456Z');const bodies:Record<string,unknown>[]=[];
    mockFetch.mockImplementation((_url:string,init?:RequestInit)=>{if(init?.method==='POST'){bodies.push(JSON.parse(String(init.body)));return Promise.resolve(ok({campaign}));}return Promise.resolve(ok(admin()));});
    await act(async()=>{render(<MarketingAdmin coupons={[{...coupon,expiresAt:endsAt}]} plans={[plan]}/>);});
    fireEvent.click(screen.getByRole('button',{name:'حملة جديدة'}));
    fireEvent.change(screen.getByLabelText('اسم المؤثر'),{target:{value:'مؤثر جديد'}});
    fireEvent.change(screen.getByLabelText(/رمز الرابط/),{target:{value:'new-creator'}});
    fireEvent.change(screen.getByLabelText(/كود الخصم المرتبط/),{target:{value:'c1'}});
    expect(screen.getByRole('radio',{name:/حتى تاريخ محدد/})).toBeChecked();
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الحملة'}));});
    expect(bodies[0]).toMatchObject({endsAt,expectedEndsAt:endsAt});
  });
  it('shows a private capability only after explicit issuance and clears it on selection change',async()=>{
    const token='a'.repeat(64),expiresAt=Date.now()+86400000;
    const writes=vi.spyOn(Storage.prototype,'setItem');
    mockFetch.mockImplementation((url:string,init?:RequestInit)=>Promise.resolve(ok(init?.method==='POST'?{campaign,token,expiresAt}:admin(true,String(url).includes('campaignId=')))));
    await act(async()=>{render(<MarketingAdmin coupons={[coupon]} plans={[plan]}/>);});
    fireEvent.click(screen.getByRole('button',{name:'الإحصائيات والرابط الخاص'}));
    await screen.findByRole('button',{name:'إنشاء رابط جديد'});
    expect(screen.queryByLabelText('الرابط الخاص الجديد')).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'إنشاء رابط جديد'}));
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'تأكيد'}));});
    const link=screen.getByLabelText('الرابط الخاص الجديد') as HTMLInputElement;
    expect(link.value).toContain('/partners/creator#access='+token);
    expect(link.value).not.toContain('?');
    expect(writes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'الإحصائيات والرابط الخاص'}));
    expect(screen.queryByLabelText('الرابط الخاص الجديد')).toBeNull();
  });
});

describe('partner report',()=>{
  it('removes the token before requests, exchanges once in StrictMode, and does not render extra personal fields',async()=>{
    const token='b'.repeat(64);window.history.replaceState(null,'','/partner/m1#access='+token);
    const writes=vi.spyOn(Storage.prototype,'setItem');
    mockFetch.mockImplementation((url:string,init?:RequestInit)=>{
      expect(window.location.hash).toBe('');
      expect(String(url)).not.toContain(token);
      return Promise.resolve(ok(init?.method==='POST'?{ok:true}:{...report,customers:[{email:'private@example.test',name:'Private Buyer'}]}));
    });
    await act(async()=>{render(<StrictMode><PartnerDashboard campaignId="m1"/></StrictMode>);});
    await screen.findByText('مرات فتح الرابط');
    expect(mockFetch.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(1);
    expect(screen.queryByText('private@example.test')).toBeNull();
    expect(screen.queryByText('Private Buyer')).toBeNull();
    expect(writes).not.toHaveBeenCalled();
  });
  it('shows a revoked/expired access error without retaining old figures',async()=>{
    mockFetch.mockResolvedValueOnce(ok(report)).mockResolvedValueOnce(new Response(JSON.stringify({error:'انتهت صلاحية رابط التقرير.'}),{status:403,headers:{'Content-Type':'application/json'}}));
    await act(async()=>{render(<PartnerDashboard campaignId="m1"/>);});
    await screen.findByText('مرات فتح الرابط');
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'تحديث الأرقام'}));});
    expect(screen.getByRole('alert')).toHaveTextContent('انتهت صلاحية');
    expect(screen.queryByText('مرات فتح الرابط')).toBeNull();
  });
  it('shows an expired campaign while keeping its historical report readable',()=>{
    render(<MarketingReportView report={{...report,campaign:{...campaign,endsAt:1000}}}/>);
    expect(screen.getByText('انتهت الحملة')).toBeInTheDocument();
    expect(screen.getByText('مرات فتح الرابط')).toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'كيف تُحسب مشاركتك؟'})).toBeInTheDocument();
    expect(screen.getByText(/قبل رسوم بوابة الدفع ومخصص التبرع/)).toBeInTheDocument();
  });
  it('labels incomplete and held commission figures without calling them payouts',()=>{
    render(<MarketingReportView report={report}/>);
    expect(screen.getByText('غير محددة بالكامل')).toBeInTheDocument();
    expect(screen.getByText(/إجمالي الجزء المحدد/)).toBeInTheDocument();
    expect(screen.getByText(/منها معلّق للمراجعة/)).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/صرف|سحب/})).toBeNull();
  });
  it('hides figures while refresh is pending and after a failed request',async()=>{
    let release!:(value:Response)=>void;
    mockFetch.mockResolvedValueOnce(ok(report)).mockImplementationOnce(()=>new Promise<Response>(resolve=>{release=resolve;}));
    await act(async()=>{render(<PartnerDashboard campaignId="m1"/>);});
    await screen.findByText('مرات فتح الرابط');
    await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'تحديث الأرقام'}));});
    expect(screen.queryByText('مرات فتح الرابط')).toBeNull();
    await act(async()=>{release(new Response(JSON.stringify({error:'تعذّر عرض التقرير'}),{status:503,headers:{'Content-Type':'application/json'}}));});
    expect(screen.getByRole('alert')).toHaveTextContent('تعذّر عرض التقرير');
    expect(screen.queryByText('مرات فتح الرابط')).toBeNull();
    expect(screen.queryByText('private@example.test')).toBeNull();
  });
  it('uses an empty-cohort message when the backend returns a zero conversion percent',()=>{
    render(<MarketingReportView report={{...report,metrics:{...report.metrics,trialsStarted:0,trialConversions:0,trialConversionPercent:0}}}/>);
    expect(screen.getByText('لا توجد تجارب لاحتساب النسبة')).toBeInTheDocument();
    expect(screen.getByText('حسابات من الحملة')).toBeInTheDocument();
    expect(screen.getByText(/حتى لو حصل الشراء بعد نهايتها/)).toBeInTheDocument();
  });

});


describe('report date boundaries',()=>{
 it('includes the chosen end day but never sends a future timestamp',()=>{
  const now=new Date('2026-11-13T12:00:00').getTime();vi.spyOn(Date,'now').mockReturnValue(now);
  expect(marketingDateRange('2026-11-12','2026-11-13')).toEqual({from:new Date('2026-11-12T00:00:00').getTime(),to:now});
  expect(marketingDateRange('2026-11-11','2026-11-12').to).toBe(new Date('2026-11-13T00:00:00').getTime());
  expect(()=>marketingDateRange('2026-11-14','')).toThrow();
  expect(()=>marketingDateRange('bad-date','')).toThrow();
  expect(()=>marketingDateRange('2026-11-13','2026-11-12')).toThrow();
 });
});
