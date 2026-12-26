import { AccountError, accountDb, adminRoleFor, fixedCompare, passwordHash, takeAttempt, validatePassword, type Principal } from '@/lib/accounts';
import type { AdminPaymentAttempt, PaymentAdminData, PaymentAdminDetail, PaymentAttemptStatus } from '@/lib/payment-types';
import { gatewayClient, gatewayReadiness, getGatewayByEnvironment, getGatewayById, paymentAudit, paymentEnvironment, paymentId, paymentText, publicAttempt, publicSettings, requirePaymentOwner, verifiedGatewayClient, type AttemptRow, type GatewayRow } from './payment-store';

import { credentialStorageStatus, encryptGatewayCredentials, encryptionConfigured, resolveGatewayCredentials } from './payment-credentials';
import { StreamPayClient } from './streampay-client';

interface AdminRow extends AttemptRow {environment:'test'|'live';account_name:string;email:string|null;plan_name:string;order_status:string;decision_id:string|null}
function adminAttempt(row:AdminRow):AdminPaymentAttempt {
  return {...publicAttempt(row,row.environment,row.order_status==='active'&&row.decision_id==='streampay:'+row.id),accountName:row.account_name,email:row.email,planName:row.plan_name,
    orderStatus:row.order_status,reviewReason:row.review_reason,lastErrorCode:row.last_error_code,providerLinkId:row.provider_link_id};
}
const ADMIN_SELECT=`SELECT p.*,g.environment,a.name AS account_name,a.email,o.plan_name,o.status AS order_status,o.decision_id
 FROM payment_attempts p JOIN payment_gateway_settings g ON g.id=p.gateway_id
 JOIN subscription_orders o ON o.id=p.order_id JOIN player_accounts a ON a.id=o.account_id`;
async function ensureSettings():Promise<void> {
  const now=Date.now();
  await accountDb().batch(['test','live'].map(environment=>accountDb().prepare(`INSERT INTO payment_gateway_settings(environment,enabled,updated_at) VALUES(?,0,?) ON CONFLICT(environment) DO NOTHING`).bind(environment,now)));
}
export async function getPaymentAdmin(actor:Principal,url:URL):Promise<PaymentAdminData|{detail:PaymentAdminDetail}> {
  const role=await adminRoleFor(actor);if(!role)throw new AccountError(403,'صفحة المدفوعات متاحة للإدارة فقط.');
  await ensureSettings();
  const environment=paymentEnvironment(url.searchParams.get('environment')||'live'),db=accountDb();
  if(url.searchParams.has('attemptId')){
    const id=paymentId(url.searchParams.get('attemptId'));
    const row=await db.prepare(ADMIN_SELECT+' WHERE p.id=? AND g.environment=?').bind(id,environment).first<AdminRow>();
    if(!row)throw new AccountError(404,'العملية غير موجودة في الوضع المحدد.');
    const [transactions,refunds,events,audit]=await Promise.all([
      db.prepare(`SELECT id,provider_payment_id AS "providerPaymentId",provider_invoice_id AS "providerInvoiceId",provider_status AS "providerStatus",amount_minor AS "amountMinor",captured_minor AS "capturedMinor",refunded_minor AS "refundedMinor",payment_method AS "paymentMethod",paid_at AS "paidAt",verified_at AS "verifiedAt" FROM payment_transactions WHERE attempt_id=? ORDER BY created_at DESC LIMIT 100`).bind(id).all<PaymentAdminDetail['transactions'][number]>(),
      db.prepare(`SELECT r.id,r.transaction_id AS "transactionId",r.amount_minor AS "amountMinor",r.status,r.reason,r.note,r.requested_at AS "requestedAt",r.completed_at AS "completedAt",r.entitlement_action AS "entitlementAction",r.last_error_code AS "lastErrorCode" FROM payment_refund_requests r JOIN payment_transactions t ON t.id=r.transaction_id WHERE t.attempt_id=? ORDER BY r.requested_at DESC LIMIT 100`).bind(id).all<PaymentAdminDetail['refunds'][number]>(),
      db.prepare(`SELECT id,event_type AS "eventType",status,received_at AS "receivedAt",processed_at AS "processedAt",delivery_count AS "deliveryCount",last_error_code AS "lastErrorCode" FROM payment_webhook_events WHERE attempt_id=? ORDER BY received_at DESC LIMIT 100`).bind(id).all<PaymentAdminDetail['events'][number]>(),
      db.prepare(`SELECT s.id,s.action,a.name AS "actorName",s.created_at AS "createdAt",s.details FROM subscription_audit s LEFT JOIN player_accounts a ON a.id=s.actor_id WHERE s.target=?1 OR s.target=?2 OR s.target IN(SELECT r.id::text FROM payment_refund_requests r JOIN payment_transactions t ON t.id=r.transaction_id WHERE t.attempt_id=?1::uuid) ORDER BY s.created_at DESC LIMIT 100`).bind(id,row.order_id).all<PaymentAdminDetail['audit'][number]>(),
    ]);
    return {detail:{attempt:adminAttempt(row),transactions:transactions.results,refunds:refunds.results,events:events.results,audit:audit.results}};
  }
  const gateway=(await getGatewayByEnvironment(environment))!;
  const offset=Math.floor(Math.min(1_000_000,Math.max(0,Number(url.searchParams.get('offset'))||0)));
  const limit=Math.floor(Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||30)));
  const search=(url.searchParams.get('search')||'').trim().slice(0,100).replace(/[\\%_]/g,'\\$&');
  const valid:PaymentAttemptStatus[]=['created','creating','ready','pending','unknown','paid','failed','cancelled','expired','review'];
  const status=url.searchParams.get('status')||'';
  if(status&&!valid.includes(status as PaymentAttemptStatus))throw new AccountError(400,'حالة البحث غير صحيحة.');
  const [rows,totals,events]=await Promise.all([
    db.prepare(ADMIN_SELECT+` WHERE g.id=?1 AND (?2='' OR p.status=?2) AND (a.email ILIKE ?3 ESCAPE '\' OR a.name ILIKE ?3 ESCAPE '\' OR o.id ILIKE ?3 ESCAPE '\' OR p.id::text ILIKE ?3 ESCAPE '\') ORDER BY p.created_at DESC,p.id DESC LIMIT ?4 OFFSET ?5`)
      .bind(gateway.id,status,'%'+search+'%',limit+1,offset).all<AdminRow>(),
    db.prepare(`SELECT (SELECT COALESCE(sum(captured_minor),0) FROM payment_transactions WHERE gateway_id=?1) AS captured,
      (SELECT COALESCE(sum(refunded_minor),0) FROM payment_transactions WHERE gateway_id=?1) AS refunded,
      (SELECT count(*) FROM payment_attempts WHERE gateway_id=?1 AND status IN ('created','creating','ready','pending')) AS pending,
      (SELECT count(*) FROM payment_attempts WHERE gateway_id=?1 AND status IN ('unknown','review')) AS review`).bind(gateway.id).first<{captured:number;refunded:number;pending:number;review:number}>(),
    db.prepare(`SELECT id,event_type AS "eventType",status,received_at AS "receivedAt",processed_at AS "processedAt",delivery_count AS "deliveryCount",last_error_code AS "lastErrorCode" FROM payment_webhook_events WHERE gateway_id=? AND status IN ('received','processing','retry','review') ORDER BY received_at DESC LIMIT 30`).bind(gateway.id).all<PaymentAdminDetail['events'][number]>(),
  ]);
  return {environment,canManage:role==='owner',settings:publicSettings(gateway),readiness:await gatewayReadiness(gateway),credentialStorage:await credentialStorageStatus(gateway),
    totals:{capturedMinor:Number(totals?.captured||0),refundedMinor:Number(totals?.refunded||0),netMinor:Number(totals?.captured||0)-Number(totals?.refunded||0),pending:Number(totals?.pending||0),review:Number(totals?.review||0)},
    attempts:rows.results.slice(0,limit).map(adminAttempt),events:events.results,offset,limit,hasMore:rows.results.length>limit};
}
export async function savePaymentSettings(actor:Principal,body:Record<string,unknown>) {
  await requirePaymentOwner(actor);await ensureSettings();
  const environment=paymentEnvironment(body.environment),row=(await getGatewayByEnvironment(environment))!,db=accountDb();
  if(!Number.isSafeInteger(body.revision)||body.revision!==Number(row.revision))throw new AccountError(409,'تغيّرت الإعدادات. حدّث الصفحة قبل الحفظ.');
  if(typeof body.enabled!=='boolean'||(body.vatExempt!==null&&typeof body.vatExempt!=='boolean'))throw new AccountError(400,'حدّد حالة البوابة والمعاملة الضريبية.');
  const branchId=body.branchId===null||body.branchId===''?null:paymentId(body.branchId);
  const publicOrigin=paymentText(body.publicOrigin,200);
  if(publicOrigin!=='https://samra.example')throw new AccountError(400,'رابط العودة المعتمد هو https://samra.example. تغيير النطاق يحتاج تحديث إعدادات الربط أولًا.');
  const title=paymentText(body.checkoutTitle,160),description=paymentText(body.checkoutDescription,512,0);
  const identityChanged=branchId!==row.branch_id;
  if(identityChanged&&await db.prepare('SELECT id FROM payment_attempts WHERE gateway_id=? LIMIT 1').bind(row.id).first())throw new AccountError(409,'لا يمكن تغيير فرع بوابة لها عمليات محفوظة.');
  if(body.enabled){
    if(identityChanged||!row.organization_id||!row.connection_verified_at||Date.now()-Number(row.connection_verified_at)>86400000)throw new AccountError(409,'تحقق من الاتصال أولًا خلال آخر ٢٤ ساعة.');
    const ready=await gatewayReadiness(row);
    if(!ready.apiKey||!ready.apiSecret||!ready.webhookSecret||typeof body.vatExempt!=='boolean')throw new AccountError(409,'أكمل مفاتيح الخادم وإشعارات الدفع واختيار المعاملة الضريبية أولًا.');
    await verifiedGatewayClient(row);
  }
  const now=Date.now(),revision=Number(row.revision)+1;
  await db.batch([
    db.prepare('SELECT id FROM payment_gateway_settings WHERE id=? FOR UPDATE').bind(row.id),
    db.prepare(`UPDATE payment_gateway_settings SET enabled=?,branch_id=?,public_origin=?,checkout_title=?,checkout_description=?,method_preferences=?::jsonb,connection_verified_at=?,revision=revision+1,updated_by=?,updated_at=? WHERE id=? AND revision=?
      AND (? IS NOT DISTINCT FROM branch_id OR NOT EXISTS(SELECT 1 FROM payment_attempts WHERE gateway_id=payment_gateway_settings.id)) RETURNING id`)
      .bind(body.enabled?1:0,branchId,publicOrigin,title,description,JSON.stringify({...row.method_preferences,vatExempt:body.vatExempt}),identityChanged?null:row.connection_verified_at,actor.id,now,row.id,row.revision,branchId),
    db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,'paymentSettings',?,?,? WHERE EXISTS(SELECT 1 FROM payment_gateway_settings WHERE id=? AND revision=? AND updated_at=?)`)
      .bind(crypto.randomUUID(),actor.id,row.id,JSON.stringify({environment,enabled:body.enabled,branchId,vatExempt:body.vatExempt,revision}),now,row.id,revision,now),
  ]);
  const updated=await getGatewayById(row.id);
  if(updated?.revision!==revision||updated.updated_at!==now)throw new AccountError(409,'تغيّرت الإعدادات أثناء الحفظ. حدّث الصفحة.');
  return {message:body.enabled?'حُفظت الإعدادات وفُعّل إنشاء روابط الدفع.':'حُفظت الإعدادات. إنشاء روابط جديدة معطّل؛ الروابط السابقة تظل قيد المتابعة.'};
}
export async function verifyPaymentConnection(actor:Principal,body:Record<string,unknown>) {
  await requirePaymentOwner(actor);await ensureSettings();
  const environment=paymentEnvironment(body.environment),row=(await getGatewayByEnvironment(environment))!;
  const me=await (await gatewayClient(row)).getMe();
  if(me.sandbox!==(environment==='test'))throw new AccountError(409,'المفاتيح لا تطابق وضع الاختبار أو الفعلي المختار.');
  if(row.organization_id&&row.organization_id!==me.organizationId)throw new AccountError(409,'المفاتيح تخص منشأة مختلفة عن الربط المحفوظ.');
  const now=Date.now();
  const result=await accountDb().batch([
    accountDb().prepare(`UPDATE payment_gateway_settings SET organization_id=?,connection_verified_at=?,revision=revision+1,updated_by=?,updated_at=? WHERE id=? AND revision=? RETURNING id`)
      .bind(me.organizationId,now,actor.id,now,row.id,row.revision),
    accountDb().prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at) SELECT ?,?,'paymentConnection',?,?,? WHERE EXISTS(SELECT 1 FROM payment_gateway_settings WHERE id=? AND revision=? AND updated_at=?)`)
      .bind(crypto.randomUUID(),actor.id,row.id,JSON.stringify({environment,organizationId:me.organizationId}),now,row.id,Number(row.revision)+1,now),
  ]);
  if(!result[0].results.length)throw new AccountError(409,'تغيّرت الإعدادات أثناء التحقق. أعد التحقق.');
  return {message:'نجح الاتصال وتطابقت المنشأة ووضع الحساب. لا يثبت هذا وحده نجاح تحصيل أو Apple Pay.'};
}

/** Blank fields preserve saved values. API key pairs must be replaced together. */
function credentialInput(value:unknown,max:number):string|undefined {
  if(value===undefined||value==='')return undefined;
  if(typeof value!=='string'||value.length>max||!value.trim()||/[\u0000-\u001f\u007f]/.test(value))throw new AccountError(400,'تحقق من حقول بيانات الربط.');
  return value.trim();
}
export async function savePaymentCredentials(actor:Principal,body:Record<string,unknown>) {
  await requirePaymentOwner(actor);
  await takeAttempt('payment-credentials:'+actor.id,8,15*60_000);
  const password=validatePassword(body.currentPassword),db=accountDb();
  const auth=await db.prepare("SELECT salt,password_hash,iterations FROM player_accounts WHERE id=? AND status='active' AND NOT must_change_password")
    .bind(actor.id).first<{salt:string|null;password_hash:string|null;iterations:number|null}>();
  if(!auth?.password_hash||!auth.salt||!auth.iterations)throw new AccountError(403,'عيّن كلمة مرور لحساب المالك من إعدادات الحساب أولًا.');
  if(!fixedCompare(await passwordHash(password,auth.salt,auth.iterations),auth.password_hash))throw new AccountError(401,'كلمة المرور الحالية غير صحيحة.');
  if(!encryptionConfigured())throw new AccountError(503,'أكمل تهيئة مفتاح حماية بيانات الدفع في Lovable مرة واحدة أولًا.');
  await ensureSettings();
  const environment=paymentEnvironment(body.environment),row=(await getGatewayByEnvironment(environment))!;
  if(!Number.isSafeInteger(body.revision)||Number(body.revision)!==Number(row.revision))throw new AccountError(409,'تغيّرت الإعدادات. حدّث الصفحة وأعد إدخال البيانات.');
  const apiKey=credentialInput(body.apiKey,2048),apiSecret=credentialInput(body.apiSecret,2048),webhookSecret=credentialInput(body.webhookSecret,4096);
  if(Boolean(apiKey)!==Boolean(apiSecret))throw new AccountError(400,'أدخل API Key وAPI Secret معًا عند استبدالهما.');
  if(!apiKey&&!apiSecret&&!webhookSecret)throw new AccountError(400,'أدخل بيانات الربط التي تريد حفظها أو استبدالها.');
  // A corrupt envelope cannot silently fall back to stale environment credentials.
  // Supplying a full replacement lets the owner recover a lost encryption key.
  const previous=apiKey&&apiSecret&&webhookSecret?{}:await resolveGatewayCredentials(row);
  const candidate={apiKey:apiKey??previous.apiKey,apiSecret:apiSecret??previous.apiSecret,webhookSecret:webhookSecret??(previous.webhookSecret||undefined)};
  if(!candidate.apiKey||!candidate.apiSecret)throw new AccountError(400,'أدخل API Key وAPI Secret أولًا.');
  const me=await new StreamPayClient({apiKey:candidate.apiKey,apiSecret:candidate.apiSecret},row.branch_id).getMe();
  if(me.sandbox!==(environment==='test'))throw new AccountError(409,'المفاتيح لا تطابق وضع الاختبار أو الفعلي المختار.');
  if(row.organization_id&&row.organization_id!==me.organizationId)throw new AccountError(409,'هذه المفاتيح تخص منشأة أخرى. يبقى الربط الحالي محفوظًا.');
  const now=Date.now(),envelope=await encryptGatewayCredentials(row,candidate,now);
  const changedFields=[...(apiKey?['apiKey','apiSecret']:[]),...(webhookSecret?['webhookSecret']:[])];
  const output=await db.batch([
    db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(actor.id),
    db.prepare('SELECT id FROM payment_gateway_settings WHERE id=? FOR UPDATE').bind(row.id),
    db.prepare(`UPDATE payment_gateway_settings SET method_preferences=jsonb_set(method_preferences,'{credentials}',?1::jsonb,true),
      enabled=0,connection_verified_at=NULL,organization_id=?2,revision=revision+1,updated_by=?3,updated_at=?4
      WHERE id=?5 AND revision=?6 AND (organization_id IS NULL OR organization_id=?2)
      AND EXISTS(SELECT 1 FROM player_accounts a JOIN account_admin_roles r ON r.account_id=a.id
        WHERE a.id=?3 AND a.password_hash=?7 AND a.status='active' AND NOT a.must_change_password AND r.role='owner' AND r.revoked_at IS NULL)
      RETURNING id`)
      .bind(JSON.stringify(envelope),me.organizationId,actor.id,now,row.id,row.revision,auth.password_hash),
    db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
      SELECT ?,?,'paymentCredentials',?,?,? WHERE EXISTS(SELECT 1 FROM payment_gateway_settings WHERE id=? AND revision=? AND updated_by=? AND updated_at=? AND method_preferences->'credentials'=?::jsonb)`)
      .bind(crypto.randomUUID(),actor.id,row.id,JSON.stringify({environment,changedFields,source:'dashboard'}),now,row.id,Number(row.revision)+1,actor.id,now,JSON.stringify(envelope)),
  ]);
  if(!output[2].results.length)throw new AccountError(409,'تغيّرت الإعدادات أو الحساب أثناء الحفظ. حدّث الصفحة وأعد المحاولة.');
  return {message:'حُفظت بيانات الربط مشفّرة وتطابقت المنشأة. إنشاء روابط جديدة معطّل؛ تحقق من الاتصال والإشعارات ثم فعّل الدفع من الإعدادات.'};
}
