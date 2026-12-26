import type { RoomKind } from './room-types';

export interface SubscriptionPlan {
  id: string; name: string; description: string; durationMinutes: number; priceMinor: number;
  currency: 'SAR'; enabled: boolean; isTrial: boolean; sortOrder: number;
}

export interface TrialGameUsage { used: number; limit: number; remaining: number }
export interface SubscriptionEntitlement {
  authenticated: boolean; phoneRequired: boolean; phone: string | null; active: boolean; admin: boolean;
  expiresAt: number | null; remainingSeconds: number; trialUsed: boolean; trialAvailable: boolean;
  email: string | null; access: 'none' | 'trial' | 'subscription' | 'admin'; unlimited: boolean;
  trialGames: Record<RoomKind, TrialGameUsage>;
}
export interface SubscriptionQuote {
  priceMinor: number; discountPercent: number; discountMinor: number; totalMinor: number; donationMinor: number; currency: 'SAR';
  couponCode?: string | null;
}
export interface SubscriptionOrder extends SubscriptionQuote {
  id: string; planId: string; planName: string; status: 'pending' | 'active' | 'cancelled' | 'revoked';
  createdAt: number; activatedAt: number | null; couponCode: string | null; durationMinutes: number;
  phone?: string | null; email?: string | null; accountName?: string; reason?: string; paymentAttached?: boolean;
}
export interface SubscriptionCoupon {
  id: string; code: string; percentOff: number; enabled: boolean; expiresAt: number | null;
  maxRedemptions: number | null; maxRedemptionsPerAccount: number | null; eligiblePlanIds: string[] | null;
  redemptions: number; reservedRedemptions: number; completedRedemptions: number; createdAt: number;
}
export interface SubscriptionCouponUsage extends SubscriptionOrder {
  accountId: string; accountName: string; email: string | null; phone: string | null;
  capturedMinor: number; refundedMinor: number;
  paymentState: 'reserved' | 'paid' | 'refunded' | 'partial_refund' | 'cancelled' | 'manual' | 'review';
}
export interface SubscriptionCouponUsageResponse {
  coupon: SubscriptionCoupon; usages: SubscriptionCouponUsage[]; total: number; offset: number; limit: number;
}
export interface SubscriptionMember {
  phone: string | null; email: string | null; name: string; accountId: string; expiresAt: number | null; trialUsed: boolean; active: boolean; unlimited: boolean;
}
export interface SubscriptionIntegration { payment: 'not_connected' | 'streampay_hosted'; otp: 'not_connected' | 'connected' }
export interface SubscriptionCatalog {
  plans: SubscriptionPlan[]; entitlement: SubscriptionEntitlement; orders: SubscriptionOrder[];
  integration: SubscriptionIntegration; donationPercent: number;
}
export interface SubscriptionAdminData {
  plans: SubscriptionPlan[]; coupons: SubscriptionCoupon[]; members: SubscriptionMember[]; orders: SubscriptionOrder[];
  totals: {activeSubscriptions: number; trialClaims: number; pendingOrders: number; activatedRevenueMinor: number; donationAllocatedMinor: number};
  integration: SubscriptionIntegration; offset: number; limit: number;
}
export type AdminSubscriptionData = SubscriptionAdminData;

