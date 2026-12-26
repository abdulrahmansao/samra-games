import {AccountError,accountDb,adminRoleFor,digest,jsonResponse,limitRequest,randomHex,type Principal} from '@/lib/accounts';
import type {MarketingAdminData,MarketingCampaign,MarketingCampaignPublic,MarketingReport} from '@/lib/marketing-types';
import {getCampaignMetrics} from './marketing-metrics';
import {marketingCookie,marketingCookieValue,readMarketingContext,REFERRAL_COOKIE,VISITOR_COOKIE} from './marketing-attribution';

const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN=/^[0-9a-f]{64}$/;
const SLUG=/^[a-z0-9][a-z0-9_-]{1,79}$/;
const REPORT_COOKIE='samra_partner';
const COLUMNS=`m.id,m.coupon_id AS "couponId",m.slug,m.partner_name AS "partnerName",m.enabled,
  m.revenue_share_bps AS "revenueShareBps",m.attribution_days AS "attributionDays",m.revision,m.created_at AS "createdAt",
  m.updated_at AS "updatedAt",m.dashboard_token_expires_at AS "reportAccessExpiresAt",c.code AS "couponCode",
  c.percent_off AS "discountPercent",c.enabled AS "couponEnabled",c.eligible_plan_ids AS "eligiblePlanIds",c.expires_at AS "endsAt"`;
type CampaignRow=Omit<MarketingCampaign,'enabled'|'couponEnabled'> & {enabled:number;couponEnabled:number};
function campaign(row:CampaignRow):MarketingCampaign{return {...row,enabled:row.enabled===1,couponEnabled:row.couponEnabled===1,
  revision:Number(row.revision),createdAt:Number(row.createdAt),updatedAt:Number(row.updatedAt),
  endsAt:row.endsAt==null?null:Number(row.endsAt),reportAccessExpiresAt:row.reportAccessExpiresAt===null?null:Number(row.reportAccessExpiresAt)};}
function publicCampaign(row:MarketingCampaign):MarketingCampaignPublic {
  const {id,slug,partnerName,couponCode,discountPercent,enabled,couponEnabled,revenueShareBps,attributionDays,eligiblePlanIds,endsAt}=row;
  return {id,slug,partnerName,couponCode,discountPercent,enabled,couponEnabled,revenueShareBps,attributionDays,eligiblePlanIds,endsAt};
}
function text(value:unknown,min:number,max:number,message:string){if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new AccountError(400,message);return value.trim();}
function whole(value:unknown,min:number,max:number,message:string){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new AccountError(400,message);return value;}
export function marketingId(value:unknown){if(typeof value!=='string'||!ID.test(value))throw new AccountError(400,'معرّف الحملة غير صحيح.');return value;}
function revision(value:unknown){return whole(value,1,Number.MAX_SAFE_INTEGER,'حدّث بيانات الحملة وأعد المحاولة.');}
async function requireAdmin(actor:Principal,owner=false){const role=await adminRoleFor(actor);if(!role||(owner&&role!=='owner'))throw new AccountError(403,owner?'إدارة الحملات وروابط التقارير متاحة للمالك فقط.':'تقارير التسويق متاحة للإدارة فقط.');return role;}
export async function getMarketingCampaign(id:string):Promise<MarketingCampaign|null>{const row=await accountDb().prepare(`SELECT ${COLUMNS} FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id WHERE m.id=?`).bind(marketingId(id)).first<CampaignRow>();return row?campaign(row):null;}
function period(url:URL,now:number){
  const read=(key:string,fallback:number)=>{const v=url.searchParams.get(key);if(v===null||v==='')return fallback;const n=Number(v);if(!Number.isSafeInteger(n)||n<0||n>now)throw new AccountError(400,'اختر فترة صحيحة للتقرير.');return n;};
  const from=read('from',0),to=read('to',now);if(from>=to)throw new AccountError(400,'بداية الفترة يجب أن تسبق نهايتها.');return {from,to};
}
export async function marketingReport(id:string,url:URL,now=Date.now()):Promise<MarketingReport>{const c=await getMarketingCampaign(id);if(!c)throw new AccountError(404,'الحملة غير موجودة.');return {campaign:publicCampaign(c),metrics:await getCampaignMetrics(accountDb(),id,period(url,now))};}
export async function getMarketingAdmin(actor:Principal,url:URL,now=Date.now()):Promise<MarketingAdminData>{
  const role=await requireAdmin(actor),limit=Math.min(100,Math.max(1,Math.floor(Number(url.searchParams.get('limit'))||30))),offset=Math.min(100000,Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0)));
  const search='%'+(url.searchParams.get('search')||'').trim().slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';
  const rows=await accountDb().prepare(`SELECT ${COLUMNS} FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id
    WHERE m.partner_name ILIKE ?1 ESCAPE '\\' OR m.slug ILIKE ?1 ESCAPE '\\' OR c.code ILIKE ?1 ESCAPE '\\'
    ORDER BY m.created_at DESC,m.id LIMIT ?2 OFFSET ?3`).bind(search,limit+1,offset).all<CampaignRow>();
  const selected=url.searchParams.get('campaignId');
  return {campaigns:rows.results.slice(0,limit).map(campaign),report:selected?await marketingReport(marketingId(selected),url,now):null,canManage:role==='owner',offset,limit,hasMore:rows.results.length>limit};
}
export async function mutateMarketingAdmin(actor:Principal,body:Record<string,unknown>,now=Date.now()){
  await requireAdmin(actor,true);const db=accountDb();
  if(body.action==='saveCampaign'){
    const id=body.id===undefined?crypto.randomUUID():marketingId(body.id),isNew=body.id===undefined;
    const couponId=text(body.couponId,1,80,'اختر كوبون الحملة.'),slug=text(body.slug,2,80,'اكتب رمز رابط من حرفين إلى ٨٠ حرفًا.');
    if(!SLUG.test(slug))throw new AccountError(400,'رابط الحملة يقبل الحروف الإنجليزية الصغيرة والأرقام والشرطة.');
    const partnerName=text(body.partnerName,1,100,'اكتب اسم الشريك.'),attributionDays=whole(body.attributionDays,1,90,'مدة الإسناد من يوم إلى ٩٠ يومًا.');
    const share=body.revenueShareBps===null?null:whole(body.revenueShareBps,0,10000,'نسبة المشاركة من ٠ إلى ١٠٠٪.');
    if(typeof body.enabled!=='boolean')throw new AccountError(400,'حدّد حالة الحملة.');
    const expected=isNew?0:revision(body.revision),operation=isNew?'createMarketingCampaign':'updateMarketingCampaign';
    // A campaign has one dedicated coupon. Their shared end date is stored in
    // the existing coupon column; an omitted field preserves older clients.
    const changesEnd=body.endsAt!==undefined;
    const timestamp=(value:unknown)=>value===null?null:whole(value,1,8_640_000_000_000_000,'اختر تاريخ انتهاء صحيحًا أو اجعل الحملة مفتوحة.');
    const endsAt=changesEnd?timestamp(body.endsAt):null,expectedEndsAt=changesEnd?timestamp(body.expectedEndsAt):null;
    if(endsAt!==null&&endsAt<=now&&(isNew||endsAt!==expectedEndsAt))throw new AccountError(400,'اختر تاريخ انتهاء لم يمر بعد.');
    const auditId=crypto.randomUUID();
    let saved;
    try{
      const results=await db.batch([
        db.prepare('SELECT id FROM subscription_coupons WHERE id=? FOR UPDATE').bind(couponId),
        db.prepare('SELECT id FROM marketing_campaigns WHERE id=? FOR UPDATE').bind(id),
        db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
          SELECT ?1,?2,?3,?4,?5,?6 WHERE
            EXISTS(SELECT 1 FROM subscription_coupons WHERE id=?8 AND (?10=0 OR expires_at IS NOT DISTINCT FROM ?11::bigint))
            AND ((?7=1 AND NOT EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=?4))
            OR (?7=0 AND EXISTS(SELECT 1 FROM marketing_campaigns WHERE id=?4 AND coupon_id=?8 AND revision=?9)))`)
          .bind(auditId,actor.id,operation,id,JSON.stringify({slug,partnerName,enabled:body.enabled,revenueShareBps:share,attributionDays,...(changesEnd?{endsAt}:{})}),now,isNew?1:0,couponId,expected,changesEnd?1:0,expectedEndsAt),
        isNew?db.prepare(`INSERT INTO marketing_campaigns(id,coupon_id,slug,partner_name,enabled,revenue_share_bps,attribution_days,created_by,created_at,updated_at)
          SELECT ?,id,?,?,?,?,?,?,?,? FROM subscription_coupons WHERE id=?
            AND EXISTS(SELECT 1 FROM subscription_audit WHERE id=?) RETURNING id,revision`)
          .bind(id,slug,partnerName,body.enabled?1:0,share,attributionDays,actor.id,now,now,couponId,auditId)
          :db.prepare(`UPDATE marketing_campaigns SET slug=?,partner_name=?,enabled=?,revenue_share_bps=?,attribution_days=?,revision=revision+1,updated_at=GREATEST(updated_at,?)
            WHERE id=? AND coupon_id=? AND revision=? AND EXISTS(SELECT 1 FROM subscription_audit WHERE id=?) RETURNING id,revision`)
            .bind(slug,partnerName,body.enabled?1:0,share,attributionDays,now,id,couponId,expected,auditId),
        ...(changesEnd?[db.prepare(`UPDATE subscription_coupons SET expires_at=?,updated_at=GREATEST(updated_at,?)
          WHERE id=? AND EXISTS(SELECT 1 FROM subscription_audit WHERE id=?)`).bind(endsAt,now,couponId,auditId)]:[]),
      ]);
      saved=results[3].results[0];
    }catch(error){if(/23505|unique constraint/i.test(String(error)))throw new AccountError(409,'الرابط أو الكوبون مرتبط بحملة أخرى.');throw error;}
    if(!saved)throw new AccountError(409,'تغيّرت الحملة أو مدة كودها، أو لم يعد الكود متاحًا. حدّث القائمة وأعد المحاولة؛ ربط الكود لا يتغيّر بعد إنشاء الحملة.');
    return {campaign:await getMarketingCampaign(id),message:'حُفظت الحملة. النسبة الجديدة تخص الطلبات الجديدة فقط.'};
  }
  if(body.action==='issueDashboard'||body.action==='revokeDashboard'){
    const id=marketingId(body.campaignId),expected=revision(body.revision),issue=body.action==='issueDashboard';
    const days=issue?whole(body.validityDays,1,90,'صلاحية الرابط من يوم إلى ٩٠ يومًا.'):0;
    const token=issue?randomHex(32):null,hash=token?await digest(token):null,expiresAt=issue?now+days*86400000:null;
    const rows=await db.batch([
      db.prepare('SELECT id FROM marketing_campaigns WHERE id=? FOR UPDATE').bind(id),
      db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
        SELECT ?,?,?,id,?,? FROM marketing_campaigns WHERE id=? AND revision=?`)
        .bind(crypto.randomUUID(),actor.id,issue?'issueMarketingReport':'revokeMarketingReport',JSON.stringify({expiresAt}),now,id,expected),
      db.prepare(`UPDATE marketing_campaigns SET dashboard_token_hash=?,dashboard_token_expires_at=?,revision=revision+1,updated_at=GREATEST(updated_at,?)
        WHERE id=? AND revision=? RETURNING id`).bind(hash,expiresAt,now,id,expected),
    ]);
    if(!rows[2].results[0])throw new AccountError(409,'تغيّرت الحملة. حدّث القائمة وأعد المحاولة.');
    return {campaign:await getMarketingCampaign(id),...(issue?{token,expiresAt}:{}),message:issue?'انسخ الرابط الآن. لن يظهر الرمز مرة أخرى.':'أُلغي الوصول إلى التقرير من الروابط السابقة.'};
  }
  throw new AccountError(400,'اختر إجراءً صحيحًا.');
}

/** Public entry: only opaque visitor randomness is persisted, never IP or account details. */
export async function trackMarketingVisit(request:Request,slug:string,now=Date.now()):Promise<Response>{
  if(!SLUG.test(slug))throw new AccountError(404,'رابط الحملة غير موجود.');
  const redirect=()=>new Response(null,{status:303,headers:{Location:'/#subscriptions','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
  if(request.method!=='GET')throw new AccountError(405,'الرابط يُفتح من المتصفح.');
  if(/bot|crawler|spider|facebookexternalhit|whatsapp|telegrambot|slackbot/i.test(request.headers.get('user-agent')||'')||/prefetch/i.test(request.headers.get('purpose')||request.headers.get('sec-purpose')||''))return redirect();
  await limitRequest(request,'marketing-entry',120);
  const c=await accountDb().prepare(`SELECT m.id,m.attribution_days,c.expires_at FROM marketing_campaigns m
    JOIN subscription_coupons c ON c.id=m.coupon_id WHERE m.slug=? AND m.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?)`)
    .bind(slug,now).first<{id:string;attribution_days:number;expires_at:number|null}>();
  if(!c)throw new AccountError(404,'رابط الحملة غير متاح الآن.');
  const previous=marketingCookieValue(request,VISITOR_COOKIE),token=previous&&TOKEN.test(previous)?previous:randomHex(32),hash=await digest(token),bucket=Math.floor(now/1800000);
  const row=await accountDb().prepare(`INSERT INTO marketing_visits(id,campaign_id,visitor_key_hash,session_bucket,created_at,last_seen_at)
    SELECT ?,m.id,?,?,?,? FROM marketing_campaigns m JOIN subscription_coupons c ON c.id=m.coupon_id
    WHERE m.id=? AND m.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?)
    ON CONFLICT(campaign_id,visitor_key_hash,session_bucket) DO UPDATE SET entry_hits=LEAST(marketing_visits.entry_hits+1,1000000000),last_seen_at=GREATEST(marketing_visits.last_seen_at,excluded.last_seen_at)
    RETURNING id,created_at`).bind(crypto.randomUUID(),hash,bucket,now,now,c.id,now).first<{id:string;created_at:number}>();
  if(!row)return redirect();
  const response=redirect(),expires=Math.min(Number(row.created_at)+Number(c.attribution_days)*86400000,c.expires_at==null?Infinity:Number(c.expires_at));
  response.headers.append('Set-Cookie',marketingCookie(request,VISITOR_COOKIE,token,90*86400));
  response.headers.append('Set-Cookie',marketingCookie(request,REFERRAL_COOKIE,row.id+'.'+token,(expires-now)/1000));
  return response;
}
export async function marketingReferral(request:Request,accountId?:string|null,now=Date.now()){
  const context=await readMarketingContext(request,accountId,now);if(!context)return null;
  const row=await accountDb().prepare(`SELECT c.code AS "couponCode",m.partner_name AS "partnerName" FROM marketing_campaigns m
    JOIN subscription_coupons c ON c.id=m.coupon_id WHERE m.id=? AND m.enabled=1 AND c.enabled=1 AND (c.expires_at IS NULL OR c.expires_at>?)`).bind(context.campaignId,now).first<{couponCode:string;partnerName:string}>();
  return row?{...row,expiresAt:context.expiresAt}:null;
}
/** Human-readable report URLs resolve internally; the slug never grants access. */
async function reportCampaignId(selector:{campaignId?:unknown;slug?:unknown}):Promise<string>{
  const hasId=selector.campaignId!==undefined&&selector.campaignId!==null;
  const hasSlug=selector.slug!==undefined&&selector.slug!==null;
  if(hasId&&hasSlug)throw new AccountError(400,'افتح رابط تقرير واحدًا صحيحًا.');
  if(hasId)return marketingId(selector.campaignId);
  if(!hasSlug||typeof selector.slug!=='string'||!SLUG.test(selector.slug))throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  const row=await accountDb().prepare('SELECT id FROM marketing_campaigns WHERE slug=?').bind(selector.slug).first<{id:string}>();
  if(!row)throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  return row.id;
}
export async function exchangeMarketingReport(request:Request,body:Record<string,unknown>,now=Date.now()):Promise<Response>{
  await limitRequest(request,'marketing-report-exchange',40);
  const token=typeof body.token==='string'&&TOKEN.test(body.token)?body.token:'';
  if(!token)throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  const id=await reportCampaignId(body);
  const row=await accountDb().prepare('SELECT dashboard_token_expires_at AS "expiresAt" FROM marketing_campaigns WHERE id=? AND dashboard_token_hash=? AND dashboard_token_expires_at>?')
    .bind(id,await digest(token),now).first<{expiresAt:number}>();
  if(!row)throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  return jsonResponse({ok:true},200,{'Set-Cookie':marketingCookie(request,REPORT_COOKIE,id+'.'+token,Math.min(7*86400,(Number(row.expiresAt)-now)/1000),'/api/marketing'),'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});
}
export async function getPartnerMarketingReport(request:Request,now=Date.now()){
  await limitRequest(request,'marketing-report-read',180);
  const url=new URL(request.url),id=await reportCampaignId({campaignId:url.searchParams.get('campaignId'),slug:url.searchParams.get('slug')}),cookie=marketingCookieValue(request,REPORT_COOKIE),parts=cookie?.match(/^([0-9a-f-]{36})\.([0-9a-f]{64})$/);
  if(!parts||parts[1]!==id)throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  const row=await accountDb().prepare('SELECT id FROM marketing_campaigns WHERE id=? AND dashboard_token_hash=? AND dashboard_token_expires_at>?').bind(id,await digest(parts[2]),now).first();
  if(!row)throw new AccountError(403,'رابط التقرير غير صالح أو انتهت صلاحيته.');
  return marketingReport(id,url,now);
}
