import { accountFailure, getPrincipal, isPlatformAdmin, jsonResponse, readSmallJson, requireSameSite, AccountError } from '@/lib/accounts';
import { getSubscriptionAdmin, getSubscriptionCouponUsage, mutateSubscriptionAdmin } from '@/lib/subscriptions';
async function owner(request:Request){if(!await isPlatformAdmin(request))throw new AccountError(403,'إدارة الاشتراكات متاحة للإدارة فقط.');return (await getPrincipal(request))!;}
export async function GET(request:Request){
  try{await owner(request);const url=new URL(request.url);const offset=Math.min(1_000_000,Math.max(0,Number(url.searchParams.get('offset'))||0));const limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||40));const couponId=url.searchParams.get('couponId');return jsonResponse(couponId?await getSubscriptionCouponUsage(couponId,url.searchParams.get('search')||'',Math.floor(offset),Math.floor(limit)):await getSubscriptionAdmin(url.searchParams.get('search')||'',Math.floor(offset),Math.floor(limit)));}catch(error){return accountFailure(error);}
}
export async function POST(request:Request){
  try{requireSameSite(request);const actor=await owner(request);return jsonResponse(await mutateSubscriptionAdmin(actor,await readSmallJson(request,8192)));}catch(error){return accountFailure(error);}
}
export const PATCH=POST;
