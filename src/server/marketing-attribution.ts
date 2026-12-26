import {accountDb, digest} from '@/lib/accounts';
import type {D1Database,D1PreparedStatement} from './d1';

export interface MarketingContext {campaignId:string;visitId:string|null;source:'link'|'account'|'code';expiresAt:number}
export const REFERRAL_COOKIE='samra_ref';
export const VISITOR_COOKIE='samra_visitor';
export function marketingCookieValue(request:Request,name:string):string|null {
  const values=(request.headers.get('cookie')||'').split(';').map(value=>value.trim()).filter(value=>value.startsWith(name+'='));
  return values.length===1?values[0].slice(name.length+1):null;
}
export function marketingCookie(request:Request,name:string,value:string,maxAge:number,path='/') {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${Math.max(0,Math.floor(maxAge))}${!import.meta.env.DEV||new URL(request.url).protocol==='https:'?'; Secure':''}`;
}
/** An opaque capability is authenticated against the saved visitor-token hash, not client metadata. */
export async function readMarketingContext(request:Request,accountId?:string|null,now=Date.now()):Promise<MarketingContext|null> {
  const db=accountDb(),raw=marketingCookieValue(request,REFERRAL_COOKIE),parts=raw?.match(/^([0-9a-f-]{36})\.([0-9a-f]{64})$/);
  if(parts){
    const row=await db.prepare(`SELECT c.id AS "campaignId",v.id AS "visitId",LEAST(v.created_at+c.attribution_days::bigint*86400000,p.expires_at) AS "expiresAt"
      FROM marketing_visits v JOIN marketing_campaigns c ON c.id=v.campaign_id
      JOIN subscription_coupons p ON p.id=c.coupon_id
      WHERE v.id=? AND v.visitor_key_hash=? AND c.enabled=1 AND v.created_at+c.attribution_days::bigint*86400000>?
        AND (p.expires_at IS NULL OR p.expires_at>?)`)
      .bind(parts[1],await digest(parts[2]),now,now).first<{campaignId:string;visitId:string;expiresAt:number}>();
    if(row)return {...row,expiresAt:Number(row.expiresAt),source:'link'};
  }
  if(accountId){
    const row=await db.prepare(`SELECT a.campaign_id AS "campaignId",a.visit_id AS "visitId",LEAST(a.expires_at,p.expires_at) AS "expiresAt"
      FROM marketing_account_attributions a JOIN marketing_campaigns c ON c.id=a.campaign_id
      JOIN subscription_coupons p ON p.id=c.coupon_id
      WHERE a.account_id=? AND a.expires_at>? AND c.enabled=1 AND (p.expires_at IS NULL OR p.expires_at>?)`)
      .bind(accountId,now,now).first<{campaignId:string;visitId:string|null;expiresAt:number}>();
    if(row)return {...row,expiresAt:Number(row.expiresAt),source:'account'};
  }
  return null;
}

export async function resolveMarketingOffer(db:D1Database,accountId:string,planId:string,explicitCouponCode:string|null,context:MarketingContext|null,now=Date.now(),autoCoupon=true):Promise<{couponCode:string|null;attribution:MarketingContext|null}> {
  // Context can have been captured before an owner changed the campaign end.
  if(context){
    const active=await db.prepare(`SELECT c.expires_at FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id
      WHERE m.id=? AND m.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?)`).bind(context.campaignId,now).first<{expires_at:number|null}>();
    context=active?{...context,expiresAt:Math.min(context.expiresAt,active.expires_at==null?Infinity:Number(active.expires_at))}:null;
  }
  if(explicitCouponCode){
    const row=await db.prepare(`SELECT m.id,m.attribution_days,c.expires_at FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id
      WHERE c.code=? AND m.enabled=1 AND c.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?)`).bind(explicitCouponCode,now).first<{id:string;attribution_days:number;expires_at:number|null}>();
    return {couponCode:explicitCouponCode,attribution:row?{campaignId:row.id,visitId:context?.campaignId===row.id?context.visitId:null,source:'code',expiresAt:Math.min(now+Number(row.attribution_days)*86400000,row.expires_at==null?Infinity:Number(row.expires_at))}:context};
  }
  if(!context||context.expiresAt<=now)return {couponCode:null,attribution:null};
  if(!autoCoupon)return {couponCode:null,attribution:context};
  const row=await db.prepare(`SELECT c.code FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id
    JOIN subscription_plans p ON p.id=?1 AND p.enabled=1 AND p.is_trial=0
    WHERE m.id=?2 AND m.enabled=1 AND c.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?3)
      AND (c.eligible_plan_ids IS NULL OR p.id=ANY(c.eligible_plan_ids))
      AND (c.max_redemptions IS NULL OR (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.status<>'cancelled')<c.max_redemptions)
      AND (c.max_redemptions_per_account IS NULL OR (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.account_id=?4 AND o.status<>'cancelled')<c.max_redemptions_per_account)`)
    .bind(planId,context.campaignId,now,accountId).first<{code:string}>();
  return {couponCode:row?.code??null,attribution:context};
}

function accountAttributionStatement(db:D1Database,accountId:string,context:MarketingContext,now:number,orderId:string|null=null){
  return db.prepare(`INSERT INTO marketing_account_attributions(account_id,campaign_id,visit_id,attributed_at,expires_at)
    SELECT a.id,c.id,v.id,?4,LEAST(?5::bigint,?4::bigint+c.attribution_days::bigint*86400000,p.expires_at)
    FROM player_accounts a JOIN marketing_campaigns c ON c.id=?2 AND c.enabled=1
    JOIN subscription_coupons p ON p.id=c.coupon_id AND (p.expires_at IS NULL OR p.expires_at>?4)
    LEFT JOIN marketing_visits v ON v.id=?3 AND v.campaign_id=c.id
    WHERE a.id=?1 AND a.status='active' AND ?5::bigint>?4::bigint
      AND (?6 IS NULL OR EXISTS(SELECT 1 FROM subscription_orders o WHERE o.id=?6 AND o.account_id=a.id AND o.created_at=?4))
      AND NOT EXISTS(SELECT 1 FROM subscription_account_trials t WHERE t.account_id=a.id AND t.order_id IS DISTINCT FROM ?6)
    ON CONFLICT(account_id) DO UPDATE SET campaign_id=excluded.campaign_id,visit_id=excluded.visit_id,
      attributed_at=CASE WHEN marketing_account_attributions.campaign_id=excluded.campaign_id
        THEN marketing_account_attributions.attributed_at ELSE excluded.attributed_at END,
      expires_at=CASE WHEN marketing_account_attributions.campaign_id=excluded.campaign_id
        THEN GREATEST(marketing_account_attributions.expires_at,excluded.expires_at) ELSE excluded.expires_at END
    WHERE marketing_account_attributions.trial_order_id IS NULL`)
    .bind(accountId,context.campaignId,context.visitId,now,context.expiresAt,orderId);
}

/** Call only after the existing account/coupon locks and order/grant statements in one batch. */
export function marketingOrderStatements(db:D1Database,accountId:string,orderId:string,context:MarketingContext|null,now:number):D1PreparedStatement[] {
  if(!context||context.expiresAt<=now)return [];
  return [
    db.prepare('SELECT id FROM marketing_campaigns WHERE id=? FOR UPDATE').bind(context.campaignId),
    // A code alone credits this order; only an actual visit can establish a
    // continuing account referral. Existing account/trial acquisition stays frozen.
    ...(context.source==='code'&&!context.visitId?[]:[accountAttributionStatement(db,accountId,context,now,orderId)]),
    db.prepare(`UPDATE marketing_account_attributions a SET trial_order_id=t.order_id,trial_started_at=t.starts_at
      FROM subscription_account_trials t JOIN subscription_orders o ON o.id=t.order_id
      WHERE a.account_id=?1 AND a.campaign_id=?2 AND a.trial_order_id IS NULL AND a.expires_at>?4
        AND t.account_id=a.account_id AND t.order_id=?3 AND o.created_at=?4 AND t.claimed_at=?4
        AND EXISTS(SELECT 1 FROM marketing_campaigns c JOIN subscription_coupons p ON p.id=c.coupon_id
          WHERE c.id=a.campaign_id AND c.enabled=1 AND (p.expires_at IS NULL OR p.expires_at>?4))`)
      .bind(accountId,context.campaignId,orderId,now),
    db.prepare(`INSERT INTO marketing_order_attributions(order_id,campaign_id,source,visit_id,trial_order_id,partner_name_snapshot,campaign_slug_snapshot,coupon_code_snapshot,revenue_share_bps_snapshot,commission_basis,created_at)
      SELECT o.id,c.id,?4,v.id,
        CASE WHEN a.campaign_id=c.id AND a.expires_at>?5 AND a.trial_started_at<=o.created_at THEN a.trial_order_id ELSE NULL END,
        c.partner_name,c.slug,COALESCE(o.coupon_code,''),c.revenue_share_bps,'net_collected_after_refunds',?5
      FROM subscription_orders o JOIN marketing_campaigns c ON c.id=?2 AND c.enabled=1
      JOIN subscription_coupons cp ON cp.id=c.coupon_id AND (cp.expires_at IS NULL OR cp.expires_at>?5)
      LEFT JOIN subscription_plans p ON p.id=o.plan_id
      LEFT JOIN marketing_visits v ON v.id=?3 AND v.campaign_id=c.id
      LEFT JOIN marketing_account_attributions a ON a.account_id=o.account_id
      WHERE o.id=?1 AND o.account_id=?6 AND o.created_at=?5 AND COALESCE(p.is_trial,0)=0 AND ?7::bigint>?5::bigint
        AND (?4<>'code' OR c.coupon_id=o.coupon_id)
      ON CONFLICT(order_id) DO NOTHING`)
      .bind(orderId,context.campaignId,context.visitId,context.source,now,accountId,context.expiresAt),
  ];
}

/** Called after successful identity verification; paid/trial creation repeats this inside its own transaction. */
export async function bindMarketingAccount(request:Request,accountId:string,now=Date.now()) {
  const context=await readMarketingContext(request,undefined,now);
  if(!context)return;
  const db=accountDb();
  await db.batch([db.prepare("SELECT id FROM player_accounts WHERE id=? AND status='active' FOR UPDATE").bind(accountId),
    db.prepare('SELECT id FROM marketing_campaigns WHERE id=? FOR UPDATE').bind(context.campaignId),accountAttributionStatement(db,accountId,context,now)]);
}
