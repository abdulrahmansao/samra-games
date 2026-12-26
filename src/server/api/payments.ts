import { AccountError, getPrincipal, jsonResponse, limitRequest, readSmallJson, requireSameSite } from '@/lib/accounts';
import { getPlayerPayment, startPayment } from '../payment-checkout';
import { getAttempt, paymentId } from '../payment-store';
import { reconcileAttempt } from '../payment-reconcile';
import { paymentFailure } from '../payment-errors';
export async function GET(request:Request) {
  try {
    const actor=await getPrincipal(request);if(!actor)throw new AccountError(401,'سجّل الدخول لمتابعة الدفع.');
    const url=new URL(request.url);
    const result=await getPlayerPayment(actor,{attemptId:url.searchParams.get('attemptId'),orderId:url.searchParams.get('orderId')});
    if(result.payment){
      const attempt=await getAttempt(result.payment.id);
      if(attempt?.next_reconcile_at&&Number(attempt.next_reconcile_at)<=Date.now()&&(!attempt.lease_expires_at||Number(attempt.lease_expires_at)<=Date.now())){
        await limitRequest(request,'payment-poll-verify',60,actor.id);
        try {await reconcileAttempt(attempt.id);}catch{/* Keep the saved honest status visible during provider outages. */}
        return jsonResponse(await getPlayerPayment(actor,{attemptId:attempt.id}));
      }
    }
    return jsonResponse(result);
  }catch(error){return paymentFailure(error,'status');}
}
export async function POST(request:Request) {
  try {
    requireSameSite(request);const actor=await getPrincipal(request);if(!actor)throw new AccountError(401,'سجّل الدخول لمتابعة الدفع.');
    const body=await readSmallJson(request,4096);
    await limitRequest(request,'payment-change',60,actor.id);
    if(body.action==='checkout')return jsonResponse(await startPayment(actor,body));
    if(body.action==='verify'){
      const attemptId=paymentId(body.attemptId);
      const owned=await getPlayerPayment(actor,{attemptId});
      if(!owned.payment)throw new AccountError(404,'عملية الدفع غير موجودة.');
      const invoiceId=body.invoiceId?paymentId(body.invoiceId):undefined,paymentIdHint=body.paymentId?paymentId(body.paymentId):undefined;
      await reconcileAttempt(attemptId,{invoiceId,paymentId:paymentIdHint});
      return jsonResponse(await getPlayerPayment(actor,{attemptId}));
    }
    throw new AccountError(400,'اختر إجراءً صحيحًا.');
  }catch(error){return paymentFailure(error,'checkout');}
}
