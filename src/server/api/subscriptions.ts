import { limitRequest, getPrincipal, jsonResponse, readSmallJson, requireSameSite, AccountError } from '@/lib/accounts';
import { activateSubscription, cancelSubscriptionOrder, getSubscriptionCatalog, quoteSubscription } from '@/lib/subscriptions';
import { paymentFailure } from '../payment-errors';
import { readMarketingContext } from '../marketing-attribution';
export async function GET(request:Request){
  try{return jsonResponse(await getSubscriptionCatalog(await getPrincipal(request)));}catch(error){return paymentFailure(error,'subscription');}
}
export async function POST(request:Request){
  try{
    requireSameSite(request);const body=await readSmallJson(request,4096);const principal=await getPrincipal(request);
    if(!principal)throw new AccountError(401,'سجّل الدخول أولًا.');
    await limitRequest(request,'subscription-change',120,principal.id);
    if(body.action==='activate')return jsonResponse(await activateSubscription(principal,body,Date.now(),await readMarketingContext(request,principal.id)));
    if(body.action==='quote')return jsonResponse(await quoteSubscription(principal,body,Date.now(),await readMarketingContext(request,principal.id)));
    if(body.action==='cancel')return jsonResponse(await cancelSubscriptionOrder(principal,body));
    throw new AccountError(400,'اختر إجراءً صحيحًا.');
  }catch(error){return paymentFailure(error,'subscription');}
}
