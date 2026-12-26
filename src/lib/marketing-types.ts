export interface MarketingCampaignPublic {
  id:string; slug:string; partnerName:string; couponCode:string; discountPercent:number;
  enabled:boolean; couponEnabled:boolean; revenueShareBps:number|null; attributionDays:number;
  eligiblePlanIds:string[]|null; endsAt?:number|null;
}
export interface MarketingCampaign extends MarketingCampaignPublic {
  couponId:string; revision:number; createdAt:number; updatedAt:number; reportAccessExpiresAt:number|null;
}
export interface MarketingMetrics {
  from:number; to:number; entryHits:number; visits:number; uniqueVisitors:number; attributedAccounts:number;
  trialsStarted:number; trialConversions:number; trialConversionPercent:number|null;
  paidSubscribers:number; paidSubscriptions:number; directSubscriptions:number; convertedSubscriptions:number;
  repeatSubscriptions:number; pendingOrders:number; discountMinor:number; capturedMinor:number; refundedMinor:number;
  netCollectedMinor:number; pendingRefundMinor:number; commissionMinor:number|null; commissionOnHoldMinor:number;
  pricedCommissionMinor:number; reviewCollectedMinor:number; fullyRefundedSubscriptions:number;
  unpricedSubscriptions:number; currency:'SAR';
}
export interface MarketingReport {campaign:MarketingCampaignPublic;metrics:MarketingMetrics}
export interface MarketingAdminData {campaigns:MarketingCampaign[];report:MarketingReport|null;canManage:boolean;offset:number;limit:number;hasMore:boolean}
export interface MarketingReferral {couponCode:string;partnerName:string;expiresAt:number}
