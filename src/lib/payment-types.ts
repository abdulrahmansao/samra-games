export type PaymentEnvironment = 'test' | 'live';
export type PaymentAttemptStatus = 'created' | 'creating' | 'ready' | 'pending' | 'unknown' | 'paid' | 'failed' | 'cancelled' | 'expired' | 'review';
export interface PublicPaymentAttempt {
  id:string; orderId:string; environment:PaymentEnvironment; status:PaymentAttemptStatus;
  amountMinor:number; currency:'SAR'; checkoutUrl:string|null; createdAt:number; updatedAt:number;
  subscriptionActive:boolean; message:string;
  subscriptionPeriod?:{startsAt:number;expiresAt:number;serverNow:number};
}
export interface PaymentResponse {payment:PublicPaymentAttempt|null; message:string}
export interface PaymentGatewaySettings {
  id:string; environment:PaymentEnvironment; enabled:boolean; organizationId:string|null; branchId:string|null;
  publicOrigin:string; checkoutTitle:string; checkoutDescription:string; vatExempt:boolean|null;
  revision:number; connectionVerifiedAt:number|null; applePayVerifiedAt:number|null;
}
export interface AdminPaymentAttempt extends PublicPaymentAttempt {
  accountName:string; email:string|null; planName:string; orderStatus:string;
  reviewReason:string|null; lastErrorCode:string|null; providerLinkId:string|null;
}
export interface AdminPaymentTransaction {
  id:string; providerPaymentId:string; providerInvoiceId:string; providerStatus:string;
  amountMinor:number; capturedMinor:number; refundedMinor:number; paymentMethod:string|null;
  paidAt:number|null; verifiedAt:number;
}
export interface AdminPaymentRefund {
  id:string; transactionId:string; amountMinor:number; status:string; reason:string; note:string;
  requestedAt:number; completedAt:number|null; entitlementAction:'review'|'keep'|'adjusted';
  lastErrorCode?:string|null;
}
export interface AdminPaymentEvent {
  id:string; eventType:string; status:string; receivedAt:number; processedAt:number|null;
  deliveryCount:number; lastErrorCode:string|null;
}
export interface AdminPaymentAudit {id:string; action:string; actorName:string|null; createdAt:number; details:string}
export interface PaymentAdminDetail {
  attempt:AdminPaymentAttempt; transactions:AdminPaymentTransaction[]; refunds:AdminPaymentRefund[];
  events:AdminPaymentEvent[]; audit:AdminPaymentAudit[];
}
export interface PaymentCredentialStorage {
  source:'dashboard'|'environment'|'none'; encryptionReady:boolean; healthy:boolean; savedAt:number|null;
}
export interface PaymentAdminData {
  environment:PaymentEnvironment; canManage:boolean; settings:PaymentGatewaySettings;
  readiness:{apiKey:boolean; apiSecret:boolean; webhookSecret:boolean};
  credentialStorage?:PaymentCredentialStorage;
  totals:{capturedMinor:number;refundedMinor:number;netMinor:number;pending:number;review:number};
  attempts:AdminPaymentAttempt[]; events?:AdminPaymentEvent[]; offset:number; limit:number; hasMore:boolean;
}
