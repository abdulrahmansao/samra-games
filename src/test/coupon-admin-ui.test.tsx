import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SubscriptionsAdmin from '@/components/SubscriptionsAdmin';
import CouponUsage from '@/components/CouponUsage';
import type { SubscriptionAdminData, SubscriptionCoupon, SubscriptionCouponUsageResponse, SubscriptionPlan } from '@/lib/subscription-types';
vi.mock('@/components/PaymentsAdmin',()=>({default:()=>null}));
vi.mock('@/components/MarketingAdmin',()=>({default:()=>null}));
const month:SubscriptionPlan={id:'month',name:'باقة الشهر',description:'لعب شهر',durationMinutes:43200,priceMinor:5000,currency:'SAR',enabled:true,isTrial:false,sortOrder:2};
const trial:SubscriptionPlan={...month,id:'trial',name:'التجربة',isTrial:true,priceMinor:0};
const coupon:SubscriptionCoupon={id:'coupon',code:'سمرة',percentOff:50,enabled:true,expiresAt:null,maxRedemptions:1000,maxRedemptionsPerAccount:1,eligiblePlanIds:['month'],redemptions:2,reservedRedemptions:1,completedRedemptions:1,createdAt:1000};
const base:SubscriptionAdminData={plans:[trial,month],coupons:[],members:[],orders:[],totals:{activeSubscriptions:0,trialClaims:0,pendingOrders:0,activatedRevenueMinor:0,donationAllocatedMinor:0},integration:{payment:'not_connected',otp:'not_connected'},offset:0,limit:40};
const ok=(body:unknown)=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
const mockFetch=vi.fn();
beforeEach(()=>{mockFetch.mockReset();vi.stubGlobal('fetch',mockFetch);});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('coupon administration',()=>{
 it('submits the Arabic launch code with monthly eligibility and both limits',async()=>{
  const bodies:any[]=[];mockFetch.mockImplementation((_url,init)=>{if(init?.method==='POST')bodies.push(JSON.parse(init.body));return Promise.resolve(ok(init?.method==='POST'?{message:'saved'}:base));});
  await act(async()=>{render(<SubscriptionsAdmin/>);});
  fireEvent.click(screen.getByRole('button',{name:'أكواد الخصم'}));fireEvent.click(screen.getByRole('button',{name:'كود جديد'}));
  fireEvent.change(screen.getByLabelText(/^الكودحروف/),{target:{value:'سمرة'}});
  fireEvent.change(screen.getByLabelText(/نسبة الخصم/),{target:{value:'50'}});
  fireEvent.change(screen.getByLabelText(/الحد الإجمالي/),{target:{value:'1000'}});
  fireEvent.change(screen.getByLabelText(/الحد لكل حساب/),{target:{value:'1'}});
  fireEvent.click(screen.getByLabelText('كل الباقات المدفوعة'));
  expect(screen.queryByLabelText('التجربة')).toBeNull();
  expect(screen.getByRole('button',{name:'حفظ الكود'})).toBeDisabled();
  fireEvent.click(screen.getByLabelText('باقة الشهر'));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الكود'}));});
  expect(bodies).toHaveLength(1);expect(bodies[0]).toMatchObject({action:'upsertCoupon',code:'سمرة',percentOff:50,eligiblePlanIds:['month'],maxRedemptions:1000,maxRedemptionsPerAccount:1});
 });
 it('preserves exact expiry and sends its previous value when editing a linked coupon',async()=>{
  const expiresAt=Date.parse('2099-11-10T20:59:59.999Z'),bodies:Record<string,unknown>[]=[];
  mockFetch.mockImplementation((_url,init)=>{if(init?.method==='POST')bodies.push(JSON.parse(init.body));return Promise.resolve(ok(init?.method==='POST'?{message:'saved'}:{...base,coupons:[{...coupon,expiresAt}]}));});
  await act(async()=>{render(<SubscriptionsAdmin/>);});fireEvent.click(screen.getByRole('button',{name:'أكواد الخصم'}));
  const actions=screen.getByRole('group',{name:'إجراءات الكود سمرة'});
  fireEvent.click(within(actions).getByRole('button',{name:'تعديل'}));
  fireEvent.change(screen.getByLabelText(/نسبة الخصم/),{target:{value:'25'}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الكود'}));});
  expect(bodies[0]).toMatchObject({action:'upsertCoupon',expectedExpiresAt:expiresAt,expiresAt,percentOff:25});
 });
 it('keeps the editor open when the server rejects a lowered limit',async()=>{
  mockFetch.mockImplementation((_url,init)=>Promise.resolve(init?.method==='POST'?new Response(JSON.stringify({error:'الحد أقل من الاستخدامات الحالية'}),{status:409,headers:{'Content-Type':'application/json'}}):ok({...base,coupons:[coupon]})));
  await act(async()=>{render(<SubscriptionsAdmin/>);});fireEvent.click(screen.getByRole('button',{name:'أكواد الخصم'}));fireEvent.click(screen.getByRole('button',{name:'تعديل'}));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'حفظ الكود'}));});
  expect(screen.getByRole('alert')).toHaveTextContent('الحد أقل');expect(screen.getByLabelText(/^الكودحروف/)).toHaveValue('سمرة');
 });
 it('keeps confirmed payments distinguishable from manual activation in the usage log',async()=>{
  const row={id:'o1',planId:'month',planName:'باقة الشهر',status:'active' as const,priceMinor:5000,discountPercent:50,discountMinor:2500,totalMinor:2500,donationMinor:750,currency:'SAR' as const,createdAt:1000,activatedAt:2000,couponCode:'سمرة',durationMinutes:43200,accountId:'a1',accountName:'لاعب',email:'player@example.test',phone:null,capturedMinor:2500,refundedMinor:1000,paymentState:'partial_refund' as const};
  const data:SubscriptionCouponUsageResponse={coupon,usages:[row,{...row,id:'o2',capturedMinor:0,refundedMinor:0,paymentState:'manual'}],total:2,offset:0,limit:40};
  mockFetch.mockResolvedValue(ok(data));await act(async()=>{render(<CouponUsage coupon={coupon} onClose={()=>{}}/>);});
  expect(screen.getByText('استرداد جزئي')).toBeInTheDocument();expect(screen.getByText('تفعيل يدوي')).toBeInTheDocument();expect(screen.getAllByText('player@example.test')).toHaveLength(2);
  expect(mockFetch.mock.calls[0][0]).toContain('couponId=coupon');
 });
});
