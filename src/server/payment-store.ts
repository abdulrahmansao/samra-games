import { AccountError, accountDb, adminRoleFor, type Principal } from '@/lib/accounts';
import type { PaymentEnvironment, PaymentAttemptStatus, PublicPaymentAttempt, PaymentGatewaySettings } from '@/lib/payment-types';
import { resolveGatewayCredentials } from './payment-credentials';
import { StreamPayClient, ProviderError, validateCheckoutUrl } from './streampay-client';
import { paymentProblem } from './payment-errors';

export interface GatewayRow {
  id:string; provider:'streampay'; environment:PaymentEnvironment; enabled:number;
  organization_id:string|null; branch_id:string|null; public_origin:string; checkout_mode:'hosted';
  checkout_title:string; checkout_description:string; method_preferences:Record<string,unknown>;
  connection_verified_at:number|null; apple_pay_verified_at:number|null; revision:number;
  updated_by:string|null; updated_at:number;
}
export interface AttemptRow {
  id:string; gateway_id:string; order_id:string; idempotency_key:string; request_sha256:string;
  expected_amount_minor:number; currency:'SAR'; status:PaymentAttemptStatus;
  provider_product_id:string|null; provider_consumer_id:string|null; provider_link_id:string|null;
  checkout_url:string|null; provider_link_status:string|null; link_closed_at:number|null;
  expires_at:number|null; creation_started_at:number|null; lease_token:string|null; lease_expires_at:number|null;
  next_reconcile_at:number|null; last_verified_at:number|null; last_error_code:string|null;
  review_reason:string|null; created_at:number; updated_at:number;
}
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function paymentId(value:unknown):string {
  if(typeof value!=='string'||!UUID_PATTERN.test(value))throw new AccountError(400,'معرّف عملية الدفع غير صحيح.');
  return value.toLowerCase();
}
export function paymentEnvironment(value:unknown):PaymentEnvironment {
  if(value!=='test'&&value!=='live')throw new AccountError(400,'اختر وضع الاختبار أو الفعلي.');
  return value;
}
export function paymentText(value:unknown,max:number,min=1):string {
  if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new AccountError(400,'تحقق من البيانات المدخلة.');
  return value.trim();
}
export function paymentKey(value:unknown):string {
  const key=paymentText(value,100,8);
  if(!/^[A-Za-z0-9_-]+$/.test(key))throw new AccountError(400,'حدّث الصفحة وأعد المحاولة.');
  return key;
}
export async function requirePaymentOwner(actor:Principal) {
  if(await adminRoleFor(actor)!=='owner')throw new AccountError(403,'إعدادات الدفع والعمليات المالية متاحة للمالك فقط.');
}
export function getGatewayById(id:string) {
  return accountDb().prepare('SELECT * FROM payment_gateway_settings WHERE id=?').bind(paymentId(id)).first<GatewayRow>();
}
export function getGatewayByEnvironment(environment:PaymentEnvironment) {
  return accountDb().prepare('SELECT * FROM payment_gateway_settings WHERE environment=?').bind(environment).first<GatewayRow>();
}
export function getAttempt(id:string) {
  return accountDb().prepare('SELECT * FROM payment_attempts WHERE id=?').bind(paymentId(id)).first<AttemptRow>();
}
export function paymentAudit(actorId:string|null,action:string,target:string,details:Record<string,unknown>|string,now=Date.now()) {
  return accountDb().prepare('INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(),actorId,action,target,typeof details==='string'?details:JSON.stringify(details),now);
}
export async function gatewayReadiness(gateway:GatewayRow) {
  try {
    const s=await resolveGatewayCredentials(gateway);
    return {apiKey:Boolean(s.apiKey),apiSecret:Boolean(s.apiSecret),webhookSecret:Boolean(s.webhookSecret)};
  }catch{return {apiKey:false,apiSecret:false,webhookSecret:false};}
}
export async function gatewayWebhookSecret(gateway:GatewayRow):Promise<string> {
  const secret=(await resolveGatewayCredentials(gateway)).webhookSecret;
  if(!secret)throw new AccountError(503,'لم يكتمل إعداد إشعارات الدفع.');
  return secret;
}
export async function gatewayClient(gateway:GatewayRow):Promise<StreamPayClient> {
  const secrets=await resolveGatewayCredentials(gateway);
  if(!secrets.apiKey||!secrets.apiSecret)throw new AccountError(503,'لم يكتمل إعداد بوابة الدفع.');
  return new StreamPayClient({apiKey:secrets.apiKey,apiSecret:secrets.apiSecret},gateway.branch_id);
}
/** Check provider identity on every financial workflow, including disabled historic gateways. */
export async function verifiedGatewayClient(gateway:GatewayRow):Promise<StreamPayClient> {
  const client=await gatewayClient(gateway), me=await client.getMe();
  if(!gateway.organization_id||me.organizationId!==gateway.organization_id||me.sandbox!==(gateway.environment==='test')) {
    throw new ProviderError('GATEWAY_IDENTITY_MISMATCH',409);
  }
  return client;
}
export async function gatewayUsable(gateway:GatewayRow|null):Promise<boolean> {
  if(!gateway||gateway.enabled!==1||!gateway.organization_id||!gateway.connection_verified_at||typeof gateway.method_preferences?.vatExempt!=='boolean')return false;
  const ready=await gatewayReadiness(gateway);
  return ready.apiKey&&ready.apiSecret&&ready.webhookSecret;
}
export async function paymentAvailable():Promise<boolean> {
  return gatewayUsable(await getGatewayByEnvironment('live'));
}
export function publicSettings(row:GatewayRow):PaymentGatewaySettings {
  return {id:row.id,environment:row.environment,enabled:row.enabled===1,organizationId:row.organization_id,branchId:row.branch_id,
    publicOrigin:row.public_origin,checkoutTitle:row.checkout_title,checkoutDescription:row.checkout_description,
    vatExempt:typeof row.method_preferences?.vatExempt==='boolean'?row.method_preferences.vatExempt:null,
    revision:Number(row.revision),connectionVerifiedAt:row.connection_verified_at,applePayVerifiedAt:row.apple_pay_verified_at};
}
export function paymentMessage(status:PaymentAttemptStatus,environment:PaymentEnvironment,active:boolean):string {
  if(status==='paid')return environment==='test'?'نجحت عملية الاختبار. لم تُفعّل أي باقة فعلية.':active?'تأكد الدفع وتفعّلت باقتك.':'تأكد الدفع. راجع الإدارة بشأن حالة الاشتراك.';
  if(status==='review')return 'العملية قيد مراجعة الإدارة. لا تنشئ دفعة جديدة.';
  if(status==='unknown'||status==='creating')return 'جارٍ التحقق من حالة العملية. لا تعِد الدفع أثناء التحقق.';
  if(status==='failed'||status==='cancelled'||status==='expired')return 'لم تكتمل عملية الدفع. راجع طلبك في صفحة الباقات.';
  return 'بانتظار إتمام الدفع والتحقق منه.';
}
export function publicAttempt(row:AttemptRow,environment:PaymentEnvironment,active:boolean):PublicPaymentAttempt {
  let checkoutUrl:string|null=null;
  if(!active&&row.provider_link_status==='ACTIVE'&&row.checkout_url&&(row.status==='ready'||row.status==='pending')&&(!row.expires_at||row.expires_at>Date.now())) {
    try {checkoutUrl=validateCheckoutUrl(row.checkout_url);}catch{/* Never return untrusted saved URLs. */}
  }
  return {id:row.id,orderId:row.order_id,environment,status:row.status,amountMinor:Number(row.expected_amount_minor),currency:'SAR',
    checkoutUrl,createdAt:Number(row.created_at),updatedAt:Number(row.updated_at),subscriptionActive:active,
    message:row.status==='failed'&&row.last_error_code?paymentProblem(row.last_error_code).message:paymentMessage(row.status,environment,active)};
}
