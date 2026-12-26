import { AccountError, adminRoleFor, getPrincipal, jsonResponse, limitRequest, readSmallJson, requireSameSite } from '@/lib/accounts';
import { getPaymentAdmin, savePaymentCredentials, savePaymentSettings, verifyPaymentConnection } from '../payment-admin';
import { paymentId, requirePaymentOwner } from '../payment-store';
import { reconcileAttempt } from '../payment-reconcile';
import { retryWebhook } from '../payment-webhook';
import { refundPayment, reconcileRefund, reviewRefundEntitlement } from '../payment-refunds';
import { paymentFailure } from '../payment-errors';
// A runtime marker lets deployment checks distinguish the API from static assets.
// It carries no account data, configuration, or credentials.
function runtimeResponse(response:Response) {
  response.headers.set('X-Samra-Payments-Runtime','refunds-20261112.2');
  return response;
}
export async function GET(request:Request) {return runtimeResponse(await get(request));}
export async function POST(request:Request) {return runtimeResponse(await post(request));}
async function get(request:Request) {
  try {
    const actor=await getPrincipal(request);if(!actor||!await adminRoleFor(actor))throw new AccountError(403,'صفحة المدفوعات متاحة للإدارة فقط.');
    return jsonResponse(await getPaymentAdmin(actor,new URL(request.url)));
  }catch(error){return paymentFailure(error,'admin',true);}
}
async function post(request:Request) {
  try {
    requireSameSite(request);const actor=await getPrincipal(request);if(!actor)throw new AccountError(401,'سجّل الدخول أولًا.');
    await requirePaymentOwner(actor);await limitRequest(request,'admin-payment-change',90,actor.id);
    const body=await readSmallJson(request,16384);
    if(body.action==='saveCredentials')return jsonResponse(await savePaymentCredentials(actor,body));
    if(body.action==='saveSettings')return jsonResponse(await savePaymentSettings(actor,body));
    if(body.action==='verifyConnection')return jsonResponse(await verifyPaymentConnection(actor,body));
    if(body.action==='reconcileAttempt')return jsonResponse(await reconcileAttempt(paymentId(body.attemptId)));
    if(body.action==='refund')return jsonResponse(await refundPayment(actor,body));
    if(body.action==='reconcileRefund')return jsonResponse(await reconcileRefund(actor,paymentId(body.refundId)));
    if(body.action==='retryWebhook')return jsonResponse(await retryWebhook(paymentId(body.eventId)));
    if(body.action==='reviewRefund')return jsonResponse(await reviewRefundEntitlement(actor,body));
    throw new AccountError(400,'اختر إجراءً صحيحًا.');
  }catch(error){return paymentFailure(error,'admin',true);}
}
