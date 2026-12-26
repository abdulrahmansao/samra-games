import type { D1PreparedStatement } from '@/server/d1';
import { emailVerificationStatus } from '@/server/email-otp';
import { paymentAvailable } from '@/server/payment-store';
import { marketingOrderStatements, resolveMarketingOffer, type MarketingContext } from '@/server/marketing-attribution';
import { AccountError, accountDb, adminRoleFor, getPrincipal, type Principal } from './accounts';
import { TRIAL_GAME_KINDS, trialMatchLimit } from './trial-policy';
import type { RoomKind } from './room-types';
import type { SubscriptionAdminData, SubscriptionCatalog, SubscriptionCoupon, SubscriptionEntitlement, SubscriptionOrder, SubscriptionPlan, SubscriptionQuote, SubscriptionCouponUsage, SubscriptionCouponUsageResponse } from './subscription-types';

export const SUBSCRIPTION_INTEGRATION = { payment: 'not_connected', otp: emailVerificationStatus().enabled ? 'connected' : 'not_connected' } as const;
async function subscriptionIntegration() {
  return {...SUBSCRIPTION_INTEGRATION,payment:await paymentAvailable()?'streampay_hosted' as const:'not_connected' as const};
}
export const DONATION_PERCENT = 30;
// Checked under the account lock: an unresolved/collected payment blocks manual decisions.
const PAYMENT_BLOCK = `EXISTS(SELECT 1 FROM payment_attempts pa WHERE pa.order_id=subscription_orders.id AND (pa.status NOT IN ('failed','cancelled','expired') OR EXISTS(SELECT 1 FROM payment_transactions pt WHERE pt.attempt_id=pa.id AND pt.captured_minor>0)))`;
const MAX_PRICE_MINOR = 10_000_000;
const MAX_STACK_MS = 366 * 24 * 60 * 60 * 1000;
const ORDER_COLUMNS = `id,plan_id AS "planId",plan_name AS "planName",duration_minutes AS "durationMinutes",status,price_minor AS "priceMinor",discount_percent AS "discountPercent",discount_minor AS "discountMinor",total_minor AS "totalMinor",donation_minor AS "donationMinor",currency,created_at AS "createdAt",activated_at AS "activatedAt",coupon_code AS "couponCode",reason`;
const PLAN_COLUMNS = `id,name,description,duration_minutes AS "durationMinutes",price_minor AS "priceMinor",currency,enabled,is_trial AS "isTrial",sort_order AS "sortOrder"`;
const COUPON_COLUMNS = `c.id,c.code,c.percent_off AS "percentOff",c.enabled,c.expires_at AS "expiresAt",c.max_redemptions AS "maxRedemptions",c.eligible_plan_ids AS "eligiblePlanIds",c.max_redemptions_per_account AS "maxRedemptionsPerAccount",c.created_at AS "createdAt",
  (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.status!='cancelled') AS redemptions,
  (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.status='pending') AS "reservedRedemptions",
  (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.status IN ('active','revoked')) AS "completedRedemptions"`;

type PlanRow = Omit<SubscriptionPlan, 'enabled'|'isTrial'> & { enabled:number;isTrial:number };
type CouponRow = Omit<SubscriptionCoupon, 'enabled'> & {enabled:number};
function plan(row:PlanRow):SubscriptionPlan {
  const description=row.isTrial&&row.description==='كل الألعاب لمدة ١٢ ساعة، مرة واحدة لكل رقم جوال.'
    ?'مباراة لكل لعبة، وثلاث مباريات لمافيا ولغز منتصف الليل خلال مدة الباقة.' : row.description;
  return {...row,description,enabled:Boolean(row.enabled),isTrial:Boolean(row.isTrial)};
}
function coupon(row:CouponRow):SubscriptionCoupon { return {...row,enabled:Boolean(row.enabled),eligiblePlanIds:row.eligiblePlanIds??null,maxRedemptionsPerAccount:row.maxRedemptionsPerAccount??null,
  redemptions:Number(row.redemptions),reservedRedemptions:Number(row.reservedRedemptions),completedRedemptions:Number(row.completedRedemptions)}; }
function cleanText(value:unknown, label:string, min=1, max=120):string {
  if (typeof value !== 'string' || value.trim().length<min || value.trim().length>max) throw new AccountError(400,label);
  return value.trim();
}
function whole(value:unknown, min:number, max:number, message:string):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new AccountError(400,message);
  return value;
}
function couponCode(value:unknown):string|null {
  if(value===undefined||value===null||value==='')return null;
  const code=cleanText(value,'اكتب كود خصم صحيحًا.',2,40).toUpperCase();
  if(!/^[A-Z0-9\u0621-\u064A_-]+$/.test(code))throw new AccountError(400,'كود الخصم يقبل الحروف والأرقام والشرطة فقط.');
  return code;
}
function accountOf(principal:Principal|null):Principal {
  if(!principal)throw new AccountError(401,'سجّل الدخول أولًا.');
  return principal;
}
/** Serializes grants, trial claims and match starts for one stable account. */
export function subscriptionAccountLock(accountId:string) {
  return accountDb().prepare("SELECT id FROM player_accounts WHERE id=? AND status='active' FOR UPDATE").bind(accountId);
}
/** Transitional reads copy old records by account ID, preserving expiry and revocation. */
export function legacySubscriptionStatements(accountId:string):D1PreparedStatement[] {
  const db=accountDb();
  return [
    db.prepare(`INSERT INTO subscription_account_grants
      (id,account_id,order_id,idempotency_key,kind,starts_at,expires_at,revoked_at,created_at,reason)
      SELECT 'legacy:'||g.order_id,o.account_id,g.order_id,'legacy:'||g.order_id,
        CASE WHEN o.plan_id='admin' THEN 'admin' ELSE 'order' END,g.starts_at,g.expires_at,
        COALESCE(g.revoked_at,CASE WHEN o.status='revoked' THEN o.updated_at END),g.created_at,o.reason
      FROM subscription_grants g JOIN subscription_orders o ON o.id=g.order_id
      LEFT JOIN subscription_plans p ON p.id=o.plan_id
      WHERE o.account_id=? AND COALESCE(p.is_trial,0)=0 AND o.plan_id<>'trial12h'
      ON CONFLICT(order_id) DO UPDATE SET revoked_at=COALESCE(subscription_account_grants.revoked_at,excluded.revoked_at)
      WHERE subscription_account_grants.id=excluded.id`).bind(accountId),
    db.prepare(`INSERT INTO subscription_account_trials(account_id,order_id,claimed_at,starts_at,expires_at,revoked_at)
      SELECT t.account_id,t.order_id,t.claimed_at,g.starts_at,g.expires_at,
        COALESCE(g.revoked_at,CASE WHEN o.status='revoked' THEN o.updated_at END)
      FROM subscription_trial_claims t JOIN subscription_orders o ON o.id=t.order_id
      JOIN subscription_grants g ON g.order_id=t.order_id WHERE t.account_id=?
      ON CONFLICT(account_id) DO UPDATE SET revoked_at=COALESCE(subscription_account_trials.revoked_at,excluded.revoked_at)
      WHERE subscription_account_trials.order_id=excluded.order_id`).bind(accountId),
  ];
}
function audit(actorId:string,action:string,target:string,details:Record<string,unknown>,now:number) {
  return accountDb().prepare('INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(),actorId,action,target,JSON.stringify(details),now);
}

export async function getEntitlement(principal:Principal|null,now=Date.now()):Promise<SubscriptionEntitlement> {
  const trialGames=Object.fromEntries(TRIAL_GAME_KINDS.map(kind=>[kind,{used:0,limit:trialMatchLimit(kind),remaining:trialMatchLimit(kind)}])) as SubscriptionEntitlement['trialGames'];
  const value:SubscriptionEntitlement={authenticated:Boolean(principal),phoneRequired:false,phone:principal?.phone||null,email:principal?.email||null,
    active:false,admin:false,expiresAt:null,remainingSeconds:0,trialUsed:false,trialAvailable:Boolean(principal),access:'none',unlimited:false,trialGames};
  if(!principal)return value;
  const db=accountDb();
  await db.batch([subscriptionAccountLock(principal.id),...legacySubscriptionStatements(principal.id)]);
  const [role,row,uses]=await Promise.all([
    adminRoleFor(principal),
    db.prepare(`SELECT
      EXISTS(SELECT 1 FROM subscription_account_grants WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?2 AND (expires_at IS NULL OR expires_at>?2)) AS paid,
      EXISTS(SELECT 1 FROM subscription_account_grants WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?2 AND expires_at IS NULL) AS unlimited,
      (SELECT MAX(expires_at) FROM subscription_account_grants WHERE account_id=?1 AND revoked_at IS NULL AND expires_at>?2) AS "paidExpiresAt",
      EXISTS(SELECT 1 FROM subscription_account_trials WHERE account_id=?1) AS "trialUsed",
      (SELECT expires_at FROM subscription_account_trials WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?2 AND expires_at>?2) AS "trialExpiresAt"
      FROM player_accounts WHERE id=?1 AND status='active'`)
      .bind(principal.id,now).first<{paid:boolean;unlimited:boolean;paidExpiresAt:number|null;trialUsed:boolean;trialExpiresAt:number|null}>(),
    db.prepare('SELECT game_kind AS "gameKind",count(*) AS used FROM subscription_game_trial_uses WHERE account_id=? GROUP BY game_kind').bind(principal.id).all<{gameKind:RoomKind;used:number}>(),
  ]);
  for(const use of uses.results)if(trialGames[use.gameKind]){
    const usage=trialGames[use.gameKind];usage.used=Number(use.used);usage.remaining=Math.max(0,usage.limit-usage.used);
  }
  value.admin=Boolean(role);value.unlimited=Boolean(role||row?.unlimited);
  value.access=role?'admin':row?.paid?'subscription':row?.trialExpiresAt?'trial':'none';
  value.active=value.access!=='none';value.trialUsed=Boolean(row?.trialUsed);value.trialAvailable=!value.trialUsed;
  value.expiresAt=value.unlimited?null:row?.paid?row.paidExpiresAt:row?.trialExpiresAt??null;
  value.remainingSeconds=value.expiresAt?Math.max(0,Math.ceil((value.expiresAt-now)/1000)):0;
  return value;
}
export async function requirePrincipalPlayEntitlement(principal:Principal|null):Promise<Principal> {
  if(!principal)throw new AccountError(401,'سجّل الدخول لبدء جلسة.');
  const entitlement=await getEntitlement(principal);
  if(!entitlement.active)throw new AccountError(402,'اختر باقة اللعب أو فعّل تجربتك المجانية لبدء جلسة.');
  return principal;
}
export async function requirePlayEntitlement(request:Request):Promise<Principal> {
  return requirePrincipalPlayEntitlement(await getPrincipal(request));
}
export async function getSubscriptionCatalog(principal:Principal|null):Promise<SubscriptionCatalog> {
  const db=accountDb();
  const [plans,entitlement,orders]=await Promise.all([
    db.prepare(`SELECT ${PLAN_COLUMNS} FROM subscription_plans WHERE enabled=1 ORDER BY sort_order,id`).all<PlanRow>(),
    getEntitlement(principal),
    principal?db.prepare(`SELECT ${ORDER_COLUMNS},${PAYMENT_BLOCK} AS "paymentAttached" FROM subscription_orders WHERE account_id=? ORDER BY created_at DESC,id DESC LIMIT 30`).bind(principal.id).all<SubscriptionOrder>():Promise.resolve({results:[] as SubscriptionOrder[]}),
  ]);
  return {plans:plans.results.map(plan),entitlement,orders:orders.results.map(publicOrder),integration:await subscriptionIntegration(),donationPercent:DONATION_PERCENT};
}

export async function quoteSubscription(principal:Principal|null,body:Record<string,unknown>,now=Date.now(),context:MarketingContext|null=null):Promise<SubscriptionQuote> {
  const user=accountOf(principal);
  const planId=cleanText(body.planId,'اختر الباقة.',1,50);
  const row=await accountDb().prepare(`SELECT ${PLAN_COLUMNS} FROM subscription_plans WHERE id=? AND enabled=1`).bind(planId).first<PlanRow>();
  if(!row)throw new AccountError(404,'هذه الباقة غير متاحة الآن.');
  const explicitCode=couponCode(body.couponCode);
  const offer=await resolveMarketingOffer(accountDb(),user.id,planId,explicitCode??'',context,now,body.useReferralCoupon!==false);
  const code=row.isTrial?explicitCode:(offer.couponCode||null);
  if(row.isTrial&&code)throw new AccountError(400,'التجربة مجانية ولا تحتاج كود خصم.');
  let percent=0;
  if(code){
    const c=await accountDb().prepare(`SELECT ${COUPON_COLUMNS} FROM subscription_coupons c WHERE c.code=?`).bind(code).first<CouponRow>();
    if(!c||!c.enabled||(c.expiresAt!==null&&c.expiresAt<=now))throw new AccountError(400,'كود الخصم غير متاح أو انتهت صلاحيته.');
    if(c.eligiblePlanIds&&!c.eligiblePlanIds.includes(planId))throw new AccountError(400,'هذا الكود لا يشمل الباقة المختارة.');
    if(c.maxRedemptions!==null&&Number(c.redemptions)>=c.maxRedemptions)throw new AccountError(400,Number(c.reservedRedemptions)>0?'كل استخدامات العرض مستخدمة أو محجوزة حاليًا. جرّب لاحقًا.':'وصل هذا الكود إلى الحد الأقصى للاستخدام.');
    if(c.maxRedemptionsPerAccount!==null){
      const usage=await accountDb().prepare("SELECT count(*) AS n FROM subscription_orders WHERE coupon_id=? AND account_id=? AND status!='cancelled'").bind(c.id,user.id).first<{n:number}>();
      if(Number(usage?.n||0)>=c.maxRedemptionsPerAccount)throw new AccountError(400,'استخدمت الحد المتاح لهذا الكود في حسابك. راجع طلباتك السابقة.');
    }
    percent=c.percentOff;
  }
  const discountMinor=Math.round(row.priceMinor*percent/100),totalMinor=row.priceMinor-discountMinor;
  return {priceMinor:row.priceMinor,discountPercent:percent,discountMinor,totalMinor,donationMinor:Math.round(totalMinor*DONATION_PERCENT/100),currency:'SAR',couponCode:code};
}
/** The order ID is the idempotency barrier; callers hold the account row lock. */
function grantStatements(orderId:string,now:number):D1PreparedStatement[] {
  const db=accountDb();
  return [
    db.prepare(`INSERT INTO subscription_account_trials(account_id,order_id,claimed_at,starts_at,expires_at)
      SELECT o.account_id,o.id,?2,?2,?2::bigint+o.duration_minutes::bigint*60000
      FROM subscription_orders o JOIN subscription_plans p ON p.id=o.plan_id
      WHERE o.id=?1 AND o.status='active' AND p.is_trial=1
      ON CONFLICT(account_id) DO NOTHING`).bind(orderId,now),
    db.prepare(`INSERT INTO subscription_account_grants(id,account_id,order_id,idempotency_key,kind,starts_at,expires_at,created_at)
      SELECT 'order:'||o.id,o.account_id,o.id,'order:'||o.id,'order',?2,
        GREATEST(?2::bigint,COALESCE((SELECT MAX(g.expires_at) FROM subscription_account_grants g WHERE g.account_id=o.account_id AND g.revoked_at IS NULL),0),
          COALESCE((SELECT t.expires_at FROM subscription_account_trials t WHERE t.account_id=o.account_id AND t.revoked_at IS NULL),0))+o.duration_minutes::bigint*60000,?2
      FROM subscription_orders o LEFT JOIN subscription_plans p ON p.id=o.plan_id
      WHERE o.id=?1 AND o.status='active' AND COALESCE(p.is_trial,0)=0
      ON CONFLICT(order_id) DO NOTHING`).bind(orderId,now),
  ];
}
function publicOrder(order:SubscriptionOrder):SubscriptionOrder {
  // Admin decision notes may contain payment references or private context.
  const {reason,phone,email,accountName,...visible}=order;
  return visible;
}
function sameIntent(order:SubscriptionOrder,planId:string,code:string|null) {
  if(order.planId!==planId||order.couponCode!==code)throw new AccountError(409,'هذا الطلب استُخدم لباقة أخرى. حدّث الصفحة وأعد المحاولة.');
}
async function orderResult(order:SubscriptionOrder,principal:Principal) {
  const paymentAttached=await accountDb().prepare(`SELECT ${PAYMENT_BLOCK} AS attached FROM subscription_orders WHERE id=?`).bind(order.id).first<{attached:boolean}>();
  order={...order,paymentAttached:Boolean(paymentAttached?.attached)};
  return {order:publicOrder(order),entitlement:await getEntitlement(principal),message:order.status==='pending'?'حُفظ طلبك. أكمل الدفع إذا كان متاحًا، أو انتظر تأكيد الإدارة.':order.status==='active'?(order.planId==='trial12h'?'تجربتك جاهزة: مباراة لكل لعبة، وثلاث مباريات لمافيا ولغز منتصف الليل.':'باقتك جاهزة. استمتع بكل الألعاب!'):'هذا الطلب مغلق. يمكنك إنشاء طلب جديد.'};
}
export async function activateSubscription(principal:Principal|null,body:Record<string,unknown>,now=Date.now(),context:MarketingContext|null=null) {
  const user=accountOf(principal);const phone=user.phone??null;
  const planId=cleanText(body.planId,'اختر الباقة.',1,50),explicitCode=couponCode(body.couponCode);
  const key=cleanText(body.idempotencyKey,'أعد المحاولة من صفحة الباقات.',8,100);
  if(!/^[A-Za-z0-9_-]+$/.test(key))throw new AccountError(400,'أعد المحاولة من صفحة الباقات.');
  const db=accountDb();
  const existing=await db.prepare(`SELECT ${ORDER_COLUMNS} FROM subscription_orders WHERE account_id=? AND idempotency_key=?`).bind(user.id,key).first<SubscriptionOrder>();
  // Resolve replay before current coupon eligibility: its own reservation may fill the cap.
  if(existing){sameIntent(existing,planId,explicitCode??(body.useReferralCoupon===false?null:existing.couponCode));return orderResult(existing,user);}
  const pending=await db.prepare(`SELECT ${ORDER_COLUMNS} FROM subscription_orders WHERE account_id=? AND plan_id=? AND status='pending'`).bind(user.id,planId).first<SubscriptionOrder>();
  if(pending){sameIntent(pending,planId,explicitCode??(body.useReferralCoupon===false?null:pending.couponCode));return orderResult(pending,user);}
  const offer=await resolveMarketingOffer(db,user.id,planId,explicitCode??'',context,now,body.useReferralCoupon!==false);
  const code=offer.couponCode||null;
  await quoteSubscription(user,{...body,couponCode:code,useReferralCoupon:false},now);
  const id='sub_'+crypto.randomUUID();
  // Eligibility and price are calculated again INSIDE the transaction: edits,
  // trial claims and last-coupon redemptions cannot race the earlier quote.
  const statement=db.prepare(`INSERT INTO subscription_orders
    (id,account_id,phone,idempotency_key,plan_id,plan_name,duration_minutes,price_minor,discount_percent,discount_minor,total_minor,donation_minor,currency,coupon_id,coupon_code,status,created_at,activated_at,updated_at)
    SELECT ?1,?2,?3,?4,p.id,p.name,p.duration_minutes,p.price_minor,COALESCE(c.percent_off,0),CAST(ROUND(p.price_minor*COALESCE(c.percent_off,0)/100.0) AS INTEGER),
    p.price_minor-CAST(ROUND(p.price_minor*COALESCE(c.percent_off,0)/100.0) AS INTEGER),
    CAST(ROUND((p.price_minor-ROUND(p.price_minor*COALESCE(c.percent_off,0)/100.0))*0.3) AS INTEGER),p.currency,c.id,c.code,
    CASE WHEN p.is_trial=1 THEN 'active' ELSE 'pending' END,?6,
    CASE WHEN p.is_trial=1 THEN ?6 ELSE NULL END,?6
    FROM subscription_plans p LEFT JOIN subscription_coupons c ON c.code=?5
    WHERE p.id=?7 AND p.enabled=1
      AND (p.is_trial=0 OR (?5 IS NULL AND NOT EXISTS(SELECT 1 FROM subscription_account_trials t WHERE t.account_id=?2)))
      AND (?5 IS NULL OR (c.id IS NOT NULL AND c.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?6) AND
        (c.eligible_plan_ids IS NULL OR p.id=ANY(c.eligible_plan_ids)) AND
        (c.max_redemptions IS NULL OR (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.status!='cancelled')<c.max_redemptions) AND
        (c.max_redemptions_per_account IS NULL OR (SELECT count(*) FROM subscription_orders o WHERE o.coupon_id=c.id AND o.account_id=?2 AND o.status!='cancelled')<c.max_redemptions_per_account)))
      AND NOT EXISTS(SELECT 1 FROM subscription_orders o WHERE o.account_id=?2 AND o.plan_id=?7 AND o.status='pending')
      AND COALESCE((SELECT MAX(expires_at) FROM subscription_account_grants WHERE account_id=?2 AND revoked_at IS NULL),0)<?8
      AND EXISTS(SELECT 1 FROM player_accounts WHERE id=?2 AND status='active')
      ON CONFLICT(account_id,idempotency_key) DO NOTHING`)
    .bind(id,user.id,phone,key,code,now,planId,now+MAX_STACK_MS);
  await db.batch([
    subscriptionAccountLock(user.id),
    db.prepare('SELECT id FROM subscription_coupons WHERE code=? FOR UPDATE').bind(code),
    ...legacySubscriptionStatements(user.id),
    statement,
    ...grantStatements(id,now),
    ...marketingOrderStatements(db,user.id,id,offer.attribution,now),
  ]);
  const result=await db.prepare(`SELECT ${ORDER_COLUMNS} FROM subscription_orders WHERE account_id=? AND idempotency_key=?`).bind(user.id,key).first<SubscriptionOrder>();
  if(!result){
    const entitlement=await getEntitlement(user,now);
    if(planId==='trial12h'&&entitlement.trialUsed)throw new AccountError(409,'سبق لهذا الحساب استخدام التجربة المجانية. اختر إحدى الباقات المدفوعة.');
    if(entitlement.expiresAt&&entitlement.expiresAt>=now+MAX_STACK_MS)throw new AccountError(409,'لديك أكثر من سنة لعب متاحة. جدّد لاحقًا.');
    throw new AccountError(409,'تغيّرت حالة الباقة أو كود الخصم. حدّث الصفحة وأعد المحاولة.');
  }
  sameIntent(result,planId,code);return orderResult(result,user);
}
export async function cancelSubscriptionOrder(principal:Principal|null,body:Record<string,unknown>,now=Date.now()) {
  const user=accountOf(principal),id=cleanText(body.orderId,'اختر الطلب.',1,80),db=accountDb();
  const before=await db.prepare('SELECT status FROM subscription_orders WHERE id=? AND account_id=?').bind(id,user.id).first<{status:string}>();
  if(!before)throw new AccountError(404,'الطلب غير موجود.');
  if(before.status!=='pending'&&before.status!=='cancelled')throw new AccountError(409,'لا يمكن إلغاء طلب تم تفعيله من هذه الصفحة.');
  await db.batch([subscriptionAccountLock(user.id),db.prepare(`UPDATE subscription_orders SET status='cancelled',updated_at=?,reason='ألغاه صاحب الحساب' WHERE id=? AND account_id=? AND status='pending' AND NOT (${PAYMENT_BLOCK})`).bind(now,id,user.id)]);
  const decided=await db.prepare('SELECT status FROM subscription_orders WHERE id=? AND account_id=?').bind(id,user.id).first<{status:string}>();
  if(decided?.status!=='cancelled')throw new AccountError(409,'للطلب عملية دفع قيد المتابعة أو تغيّرت حالته. راجع حالة الدفع قبل الإلغاء.');
  return {message:'أُلغي الطلب.',...(await getSubscriptionCatalog(principal))};
}

export async function getSubscriptionAdmin(search='',offset=0,limit=40,now=Date.now()):Promise<SubscriptionAdminData> {
  const db=accountDb(),needle='%'+search.trim().slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';
  const [plans,coupons,members,orders,totals]=await Promise.all([
    db.prepare(`SELECT ${PLAN_COLUMNS} FROM subscription_plans ORDER BY sort_order,id`).all<PlanRow>(),
    db.prepare(`SELECT ${COUPON_COLUMNS} FROM subscription_coupons c ORDER BY c.created_at DESC LIMIT 500`).all<CouponRow>(),
    db.prepare(`SELECT a.id AS "accountId",a.name,a.phone,a.email,
      (SELECT MAX(expires_at) FROM subscription_account_grants g WHERE g.account_id=a.id AND g.revoked_at IS NULL AND g.expires_at>?1) AS "paidExpiresAt",
      (SELECT expires_at FROM subscription_account_trials t WHERE t.account_id=a.id AND t.revoked_at IS NULL AND t.starts_at<=?1 AND t.expires_at>?1) AS "trialExpiresAt",
      EXISTS(SELECT 1 FROM subscription_account_grants g WHERE g.account_id=a.id AND g.revoked_at IS NULL AND g.starts_at<=?1 AND g.expires_at IS NULL) AS unlimited,
      EXISTS(SELECT 1 FROM subscription_account_grants g WHERE g.account_id=a.id AND g.revoked_at IS NULL AND g.starts_at<=?1 AND (g.expires_at IS NULL OR g.expires_at>?1)) AS paid,
      EXISTS(SELECT 1 FROM subscription_account_trials t WHERE t.account_id=a.id) AS "trialUsed"
      FROM player_accounts a WHERE a.email ILIKE ?2 ESCAPE '\' OR a.name ILIKE ?2 ESCAPE '\' OR a.phone LIKE ?2 ESCAPE '\'
      ORDER BY a.created_at DESC,a.id LIMIT ?3 OFFSET ?4`).bind(now,needle,limit,offset).all<{accountId:string;name:string;phone:string|null;email:string|null;paidExpiresAt:number|null;trialExpiresAt:number|null;trialUsed:boolean;paid:boolean;unlimited:boolean}>(),
    db.prepare(`SELECT ${ORDER_COLUMNS.split(',').map(s=>'o.'+s).join(',')},${PAYMENT_BLOCK.replaceAll('subscription_orders.id','o.id')} AS "paymentAttached",o.phone,a.email,COALESCE(a.name,'حساب سابق') AS "accountName"
      FROM subscription_orders o LEFT JOIN player_accounts a ON a.id=o.account_id
      WHERE a.email ILIKE ?1 ESCAPE '\' OR a.name ILIKE ?1 ESCAPE '\' OR o.phone LIKE ?1 ESCAPE '\'
      ORDER BY o.created_at DESC,o.id DESC LIMIT ?2 OFFSET ?3`).bind(needle,limit,offset).all<SubscriptionOrder>(),
    db.prepare(`SELECT (SELECT count(DISTINCT account_id) FROM subscription_account_grants WHERE revoked_at IS NULL AND starts_at<=?1 AND (expires_at IS NULL OR expires_at>?1)) AS "activeSubscriptions",
      (SELECT count(*) FROM subscription_account_trials) AS "trialClaims",
      (SELECT count(*) FROM subscription_orders WHERE status='pending') AS "pendingOrders",
      (SELECT COALESCE(sum(total_minor),0) FROM subscription_orders WHERE activated_at IS NOT NULL) AS "activatedRevenueMinor",
      (SELECT COALESCE(sum(donation_minor),0) FROM subscription_orders WHERE activated_at IS NOT NULL) AS "donationAllocatedMinor"`).bind(now).first<SubscriptionAdminData['totals']>(),
  ]);
  return {plans:plans.results.map(plan),coupons:coupons.results.map(coupon),members:members.results.map(m=>({accountId:m.accountId,name:m.name,phone:m.phone,email:m.email,
    expiresAt:m.unlimited?null:m.paid?m.paidExpiresAt:m.trialExpiresAt,trialUsed:Boolean(m.trialUsed),active:Boolean(m.paid||m.trialExpiresAt),unlimited:Boolean(m.unlimited)})),
    orders:orders.results,totals:totals!,integration:await subscriptionIntegration(),offset,limit};
}
export async function getSubscriptionCouponUsage(couponId:string,search='',offset=0,limit=40):Promise<SubscriptionCouponUsageResponse> {
  const id=cleanText(couponId,'اختر كود الخصم.',1,80),db=accountDb();
  const row=await db.prepare(`SELECT ${COUPON_COLUMNS} FROM subscription_coupons c WHERE c.id=?`).bind(id).first<CouponRow>();
  if(!row)throw new AccountError(404,'كود الخصم غير موجود.');
  offset=Math.min(1_000_000,Math.max(0,Math.floor(Number(offset)||0)));limit=Math.min(100,Math.max(1,Math.floor(Number(limit)||40)));
  const needle='%'+search.trim().slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';
  const filter=`o.coupon_id=?1 AND (a.email ILIKE ?2 ESCAPE '\\' OR a.name ILIKE ?2 ESCAPE '\\' OR o.phone LIKE ?2 ESCAPE '\\' OR o.id ILIKE ?2 ESCAPE '\\')`;
  const [rows,total]=await Promise.all([
    db.prepare(`SELECT ${ORDER_COLUMNS.split(',').map(s=>'o.'+s).join(',')},o.account_id AS "accountId",o.phone,a.email,COALESCE(a.name,'حساب سابق') AS "accountName",
      COALESCE(paid.captured,0) AS "capturedMinor",COALESCE(paid.refunded,0) AS "refundedMinor",COALESCE(paid.captures,0) AS "captureCount",
      EXISTS(SELECT 1 FROM subscription_audit sa WHERE sa.target=o.id AND sa.action='paymentVerified') AS "paymentVerified",
      EXISTS(SELECT 1 FROM payment_attempts pa JOIN payment_gateway_settings g ON g.id=pa.gateway_id AND g.environment='live'
        WHERE pa.order_id=o.id AND pa.status IN ('creating','unknown','review')) AS "paymentReview"
      FROM subscription_orders o LEFT JOIN player_accounts a ON a.id=o.account_id
      LEFT JOIN LATERAL (SELECT sum(pt.captured_minor) AS captured,sum(pt.refunded_minor) AS refunded,count(*) FILTER (WHERE pt.captured_minor>0) AS captures
        FROM payment_attempts pa JOIN payment_gateway_settings g ON g.id=pa.gateway_id AND g.environment='live'
        JOIN payment_transactions pt ON pt.attempt_id=pa.id AND pt.gateway_id=g.id WHERE pa.order_id=o.id AND pt.verified_at>0) paid ON true
      WHERE ${filter} ORDER BY o.created_at DESC,o.id DESC LIMIT ?3 OFFSET ?4`).bind(id,needle,limit,offset).all<SubscriptionCouponUsage & {paymentVerified:boolean;paymentReview:boolean;captureCount:number}>(),
    db.prepare(`SELECT count(*) AS n FROM subscription_orders o LEFT JOIN player_accounts a ON a.id=o.account_id WHERE ${filter}`).bind(id,needle).first<{n:number}>(),
  ]);
  const usages=rows.results.map(o=>{
    const {paymentVerified,paymentReview,captureCount,...visible}=o;
    const capturedMinor=Number(o.capturedMinor),refundedMinor=Number(o.refundedMinor);
    const paymentState:SubscriptionCouponUsage['paymentState']=paymentReview||(capturedMinor>0&&(!paymentVerified||capturedMinor!==Number(o.totalMinor)||Number(captureCount)!==1))?'review':
      capturedMinor>0?(refundedMinor>=capturedMinor?'refunded':refundedMinor>0?'partial_refund':'paid'):
      o.status==='cancelled'?'cancelled':o.status==='pending'?'reserved':'manual';
    return {...visible,capturedMinor,refundedMinor,paymentState};
  });
  return {coupon:coupon(row),usages,total:Number(total?.n||0),offset,limit};
}
export async function mutateSubscriptionAdmin(actor:Principal,body:Record<string,unknown>,now=Date.now()) {
  if(!await adminRoleFor(actor))throw new AccountError(403,'إدارة الاشتراكات متاحة للإدارة فقط.');
  const db=accountDb();
  if(body.action==='updatePlan'){
    const id=cleanText(body.planId,'اختر الباقة.',1,50);
    const row=await db.prepare(`SELECT ${PLAN_COLUMNS} FROM subscription_plans WHERE id=?`).bind(id).first<PlanRow>();
    if(!row)throw new AccountError(404,'الباقة غير موجودة.');
    const priceMinor=whole(body.priceMinor,0,MAX_PRICE_MINOR,'أدخل سعرًا صالحًا بالهللات.');
    if(row.isTrial&&priceMinor!==0)throw new AccountError(400,'باقة التجربة تبقى مجانية.');
    if(typeof body.enabled!=='boolean')throw new AccountError(400,'حدّد حالة الباقة.');
    const name=body.name===undefined?row.name:cleanText(body.name,'اكتب اسم الباقة.',2,80);
    const description=body.description===undefined?row.description:cleanText(body.description,'اكتب وصفًا مختصرًا.',2,200);
    const durationMinutes=body.durationMinutes===undefined?row.durationMinutes:whole(body.durationMinutes,1,366*1440,'مدة الباقة من دقيقة واحدة إلى ٣٦٦ يومًا.');
    await db.batch([db.prepare('UPDATE subscription_plans SET name=?,description=?,price_minor=?,duration_minutes=?,enabled=?,updated_at=? WHERE id=?').bind(name,description,priceMinor,durationMinutes,body.enabled?1:0,now,id),audit(actor.id,'updatePlan',id,{name,description,priceMinor,durationMinutes,enabled:body.enabled},now)]);
    return {message:'حُفظت الباقة. السعر والمدة الجديدان يطبّقان على الطلبات الجديدة.'};
  }
  if(body.action==='upsertCoupon'){
    const code=couponCode(body.code);if(!code)throw new AccountError(400,'اكتب كود الخصم.');
    const percent=whole(body.percentOff,0,100,'نسبة الخصم من ٠ إلى ١٠٠.');
    const max=body.maxRedemptions===null||body.maxRedemptions===undefined?null:whole(body.maxRedemptions,1,1_000_000,'حد الاستخدام يجب أن يكون عددًا موجبًا.');
    const expires=body.expiresAt===null||body.expiresAt===undefined?null:whole(body.expiresAt,1,8_640_000_000_000_000,'تاريخ الانتهاء غير صحيح.');
    if(typeof body.enabled!=='boolean')throw new AccountError(400,'حدّد حالة الكود.');
    const id=body.id?cleanText(body.id,'كود غير صالح.',1,80):'coupon_'+crypto.randomUUID();
    const previous=body.id?await db.prepare(`SELECT ${COUPON_COLUMNS} FROM subscription_coupons c WHERE c.id=?`).bind(id).first<CouponRow>():null;
    if(body.id&&!previous)throw new AccountError(404,'الكود غير موجود.');
    const checksExpiry=Boolean(body.id)&&body.expectedExpiresAt!==undefined;
    const expectedExpiry=!checksExpiry||body.expectedExpiresAt===null?null:whole(body.expectedExpiresAt,1,8_640_000_000_000_000,'تاريخ الانتهاء السابق غير صحيح. حدّث القائمة.');
    const perValue=body.maxRedemptionsPerAccount===undefined?previous?.maxRedemptionsPerAccount??null:body.maxRedemptionsPerAccount;
    const perAccount=perValue===null?null:whole(perValue,1,1_000_000,'حد الاستخدام للحساب يجب أن يكون عددًا موجبًا.');
    const planValue=body.eligiblePlanIds===undefined?previous?.eligiblePlanIds??null:body.eligiblePlanIds;
    let eligiblePlanIds:string[]|null=null;
    if(planValue!==null){
      if(!Array.isArray(planValue)||planValue.length<1||planValue.length>100)throw new AccountError(400,'اختر باقة مدفوعة واحدة على الأقل، أو جميع الباقات.');
      eligiblePlanIds=planValue.map(v=>cleanText(v,'معرّف الباقة غير صالح.',1,50));
      if(new Set(eligiblePlanIds).size!==eligiblePlanIds.length)throw new AccountError(400,'قائمة الباقات تحتوي تكرارًا.');
      const allowed=await db.prepare('SELECT id FROM subscription_plans WHERE is_trial=0 AND id IN (SELECT jsonb_array_elements_text(?::jsonb))').bind(JSON.stringify(eligiblePlanIds)).all<{id:string}>();
      if(allowed.results.length!==eligiblePlanIds.length)throw new AccountError(400,'الكوبون يشمل باقات مدفوعة موجودة فقط.');
    }
    const details={code,percentOff:percent,enabled:body.enabled,expiresAt:expires,maxRedemptions:max,maxRedemptionsPerAccount:perAccount,eligiblePlanIds};
    const operationId=crypto.randomUUID(),encodedPlans=eligiblePlanIds===null?null:JSON.stringify(eligiblePlanIds);
    // This shares the coupon lock with order creation. Counts are rechecked after the
    // lock. The operation audit gates the write, including the linked campaign's
    // expiry CAS, so a stale editor cannot overwrite its end date or emit an audit.
    try{
      const results=await db.batch([
        db.prepare('SELECT id FROM subscription_coupons WHERE id=? FOR UPDATE').bind(id),
        db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
          SELECT ?1,?2,'upsertCoupon',?5,?3,?4
          WHERE (?6 IS NULL OR (SELECT count(*) FROM subscription_orders WHERE coupon_id=?5 AND status!='cancelled')<=?6)
            AND (?7 IS NULL OR NOT EXISTS(SELECT account_id FROM subscription_orders WHERE coupon_id=?5 AND status!='cancelled' GROUP BY account_id HAVING count(*)>?7))
            AND (?8 IS NULL OR (SELECT count(*) FROM subscription_plans WHERE is_trial=0 AND id IN (SELECT jsonb_array_elements_text(?8::jsonb)))=jsonb_array_length(?8::jsonb))
            AND (?9=0 OR EXISTS(SELECT 1 FROM subscription_coupons WHERE id=?5 AND expires_at IS NOT DISTINCT FROM ?10::bigint))`)
          .bind(operationId,actor.id,JSON.stringify(details),now,id,max,perAccount,encodedPlans,checksExpiry?1:0,expectedExpiry),
        db.prepare(`INSERT INTO subscription_coupons(id,code,percent_off,enabled,expires_at,max_redemptions,max_redemptions_per_account,eligible_plan_ids,created_at,updated_at)
          SELECT ?1,?2,?3,?4,?5,?6,?7,CASE WHEN ?8 IS NULL THEN NULL ELSE ARRAY(SELECT jsonb_array_elements_text(?8::jsonb)) END,?9,?9
          WHERE EXISTS(SELECT 1 FROM subscription_audit WHERE id=?10)
          ON CONFLICT(id) DO UPDATE SET code=excluded.code,percent_off=excluded.percent_off,enabled=excluded.enabled,
            expires_at=excluded.expires_at,max_redemptions=excluded.max_redemptions,max_redemptions_per_account=excluded.max_redemptions_per_account,
            eligible_plan_ids=excluded.eligible_plan_ids,updated_at=excluded.updated_at RETURNING id`)
          .bind(id,code,percent,body.enabled?1:0,expires,max,perAccount,encodedPlans,now,operationId),
      ]);
      if(!results[2]?.results.length)throw new AccountError(409,'تعذّر حفظ الكود: قد تكون مدة الحملة أو الباقات تغيّرت، أو الحدود أقل من الاستخدامات والطلبات المحجوزة. حدّث القائمة وأعد المحاولة.');
    }catch(error){if(/23505|unique constraint.*subscription_coupons.code/i.test(String(error)))throw new AccountError(409,'كود الخصم موجود بالفعل.');throw error;}
    return {message:'حُفظ كود الخصم.',couponId:id};
  }
  if(body.action==='grant'||body.action==='revoke'){
    const reason=cleanText(body.reason,'اكتب سبب تعديل الاشتراك.',2,300);
    const accountId=typeof body.accountId==='string'?cleanText(body.accountId,'اختر حساب اللاعب.',1,100):null;
    const email=accountId?null:cleanText(body.email,'اكتب إيميل الحساب.',3,254).toLowerCase();
    const account=await db.prepare("SELECT id FROM player_accounts WHERE status='active' AND ((?1 IS NOT NULL AND id=?1) OR (?1 IS NULL AND lower(btrim(email))=?2))").bind(accountId,email).first<{id:string}>();
    if(!account)throw new AccountError(404,'لم نجد حسابًا نشطًا مطابقًا. اختر اللاعب من قائمة الحسابات.');
    if(body.action==='revoke'){
      await db.batch([
        subscriptionAccountLock(account.id),...legacySubscriptionStatements(account.id),
        db.prepare('UPDATE subscription_account_grants SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL').bind(now,account.id),
        db.prepare('UPDATE subscription_account_trials SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL').bind(now,account.id),
        db.prepare("UPDATE subscription_orders SET status='revoked',updated_at=?,decision_by=?,reason=? WHERE account_id=? AND status='active'").bind(now,actor.id,reason,account.id),
        audit(actor.id,'revoke',account.id,{reason},now),
      ]);
      return {message:'أُوقف الاشتراك. سجل التجربة ومحاولات الألعاب محفوظ ولا يُصفّر.'};
    }
    const unlimited=body.grantType==='unlimited';
    if(!unlimited&&body.grantType!=='until')throw new AccountError(400,'اختر اشتراكًا مفتوحًا أو تاريخ انتهاء.');
    const expiresAt=unlimited?null:whole(body.expiresAt,now+1,8_640_000_000_000_000,'اختر تاريخ انتهاء في المستقبل.');
    const key=cleanText(body.idempotencyKey,'أعد إرسال المنحة من لوحة الإدارة.',8,100);
    if(!/^[A-Za-z0-9_-]+$/.test(key))throw new AccountError(400,'معرّف الطلب غير صالح.');
    const id='grant_'+crypto.randomUUID();
    await db.batch([
      subscriptionAccountLock(account.id),
      db.prepare(`INSERT INTO subscription_account_grants(id,account_id,idempotency_key,kind,starts_at,expires_at,created_at,created_by,reason)
        SELECT ?,?,?,'admin',?,?,?,?,? WHERE EXISTS(SELECT 1 FROM player_accounts WHERE id=? AND status='active')
        ON CONFLICT(account_id,idempotency_key) DO NOTHING`).bind(id,account.id,key,now,expiresAt,now,actor.id,reason,account.id),
      db.prepare('INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM subscription_account_grants WHERE id=?)')
        .bind(crypto.randomUUID(),actor.id,'grant',account.id,JSON.stringify({grantId:id,expiresAt,unlimited,reason}),now,id),
    ]);
    const stored=await db.prepare('SELECT kind,expires_at AS "expiresAt",reason FROM subscription_account_grants WHERE account_id=? AND idempotency_key=?').bind(account.id,key).first<{kind:string;expiresAt:number|null;reason:string}>();
    if(!stored||stored.kind!=='admin'||stored.expiresAt!==expiresAt||stored.reason!==reason)throw new AccountError(409,'معرّف المنحة مستخدم لطلب مختلف. حدّث الصفحة.');
    return {message:unlimited?'مُنح اللاعب اشتراكًا مفتوحًا حتى تلغيه الإدارة.':'حُفظ الاشتراك حتى التاريخ المحدد.'};
  }
  if(body.action==='approveOrder'||body.action==='rejectOrder'){
    const id=cleanText(body.orderId,'اختر الطلب.',1,80),reason=cleanText(body.reason,'اكتب سبب القرار أو مرجع التحصيل.',2,300);
    const row=await db.prepare('SELECT status,account_id AS "accountId" FROM subscription_orders WHERE id=?').bind(id).first<{status:string;accountId:string}>();
    if(!row)throw new AccountError(404,'الطلب غير موجود.');
    const approve=body.action==='approveOrder';const decisionId=crypto.randomUUID();
    if(row.status!=='pending'){
      if((approve&&row.status==='active')||(!approve&&row.status==='cancelled'))return {message:'هذا القرار محفوظ سابقًا.'};
      throw new AccountError(409,'تغيّرت حالة الطلب. حدّث القائمة.');
    }
    await db.batch([
      subscriptionAccountLock(row.accountId),...legacySubscriptionStatements(row.accountId),
      db.prepare(`UPDATE subscription_orders SET status=?,activated_at=?,updated_at=?,decision_by=?,decision_id=?,reason=? WHERE id=? AND status='pending' AND NOT (${PAYMENT_BLOCK})`).bind(approve?'active':'cancelled',approve?now:null,now,actor.id,decisionId,reason,id),
      ...(approve?grantStatements(id,now):[]),
      db.prepare('INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM subscription_orders WHERE id=? AND decision_id=?)').bind(decisionId,actor.id,String(body.action),id,JSON.stringify({reason}),now,id,decisionId),
    ]);
    const decided=await db.prepare('SELECT status,decision_id FROM subscription_orders WHERE id=?').bind(id).first<{status:string;decision_id:string}>();
    if(decided?.status!==(approve?'active':'cancelled')||decided.decision_id!==decisionId)throw new AccountError(409,'للطلب عملية دفع قيد المتابعة أو تغيّرت حالته. استخدم صفحة المدفوعات للتحقق.');
    return {message:approve?'تأكّد التحصيل يدويًا وتفعّلت الباقة.':'أُلغي الطلب وأُتيح استخدام الكود مجددًا.'};
  }
  throw new AccountError(400,'اختر إجراءً صحيحًا.');
}

