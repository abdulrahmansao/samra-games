import type { D1PreparedStatement } from '@/server/d1';
import { AccountError, accountDb, accountFailure, adminRoleFor, getPrincipal, jsonResponse, readSmallJson, requireSameSite, passwordHash, PBKDF2_ITERATIONS, randomHex, validatePassword, normalizePhone } from '@/lib/accounts';
import { accountName, normalizeEmail } from '@/lib/email-auth';
import { emailVerificationStatus } from '@/server/email-otp';

function boundedInt(value: string | null, fallback: number, min: number, max: number) {
  return value && /^\d+$/.test(value) ? Math.min(max, Math.max(min, Number(value))) : fallback;
}

export async function GET(request: Request) {
  try {
    const actor = await getPrincipal(request), viewerRole = await adminRoleFor(actor);
    if (!viewerRole) throw new AccountError(403, 'بيانات اللاعبين متاحة لإدارة المنصة فقط.');
    const url = new URL(request.url), db = accountDb();
    const limit = boundedInt(url.searchParams.get('limit'), 30, 1, 100);
    const offset = boundedInt(url.searchParams.get('offset'), 0, 0, 1_000_000);
    const query = (url.searchParams.get('q') || '').trim().slice(0, 60).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660));
    const status = ['active','suspended'].includes(url.searchParams.get('status') || '') ? url.searchParams.get('status')! : '';
    const accountId = (url.searchParams.get('accountId') || '').slice(0,80);
    const filter = `(?='' OR strpos(lower(a.name),lower(?))>0 OR strpos(lower(COALESCE(a.email,'')),lower(?))>0 OR strpos(COALESCE(a.phone,''),?)>0) AND (?='' OR a.status=?) AND (?='' OR a.id=?)`;
    const args = [query,query,query,query,status,status,accountId,accountId];
    const [counts, matched, accounts, rooms, saves] = await db.batch<Record<string, unknown>>([
      db.prepare(`SELECT
        (SELECT count(*) FROM player_accounts) AS accounts,
        (SELECT count(*) FROM player_accounts WHERE status='suspended') AS "suspendedAccounts",
        (SELECT count(*) FROM player_accounts WHERE email_verified_at IS NOT NULL) AS "verifiedAccounts",
        (SELECT count(*) FROM player_logins WHERE expires_at>?1) AS "activeSessions",
        (SELECT count(DISTINCT account_id) FROM player_logins WHERE expires_at>?1) AS "activeAccounts",
        (SELECT count(*) FROM game_rooms) AS rooms,
        (SELECT count(*) FROM player_saves WHERE data IS NOT NULL) AS saves`).bind(Date.now()),
      db.prepare('SELECT count(*) AS count FROM player_accounts a WHERE ' + filter).bind(...args),
      db.prepare(`SELECT a.id,a.name,a.phone,a.email,a.admin_notes AS "adminNotes",a.must_change_password AS "mustChangePassword",a.email_verified_at AS "emailVerifiedAt",a.status,a.status_reason AS "statusReason",
        (SELECT role FROM account_admin_roles ar WHERE ar.account_id=a.id AND ar.revoked_at IS NULL) AS "adminRole",
        a.created_at AS "createdAt",a.last_login_at AS "lastLoginAt",
        (SELECT count(*) FROM player_logins s WHERE s.account_id=a.id AND s.expires_at>?) AS "activeSessions",
        (SELECT count(*) FROM player_saves g WHERE g.owner_id=a.id AND g.data IS NOT NULL) AS "savedGames",
        (SELECT count(*) FROM game_rooms r WHERE r.host_id=a.id) AS "hostedRooms"
        FROM player_accounts a WHERE ${filter} ORDER BY a.created_at DESC,a.id LIMIT ? OFFSET ?`).bind(Date.now(), ...args, limit, offset),
      db.prepare(`SELECT r.code,r.kind,r.title,COALESCE(a.name,'مقدّم الجلسة') AS "hostName",
        r.created_at AS "createdAt",r.updated_at AS "updatedAt",
        json_extract(r.state_json,'$.phase') AS phase,
        COALESCE(json_array_length(r.state_json,'$.players'),0) AS "playerCount",
        (SELECT coalesce(jsonb_agg(jsonb_build_object('name',json_extract(p.value,'$.name'))),'[]'::jsonb)::text
          FROM json_each(r.state_json,'$.players') p) AS "playerNames"
        FROM game_rooms r LEFT JOIN player_accounts a ON a.id=r.host_id
        WHERE (?='' OR r.host_id=?) ORDER BY r.updated_at DESC,r.code LIMIT ? OFFSET ?`).bind(accountId,accountId,limit,offset),
      db.prepare(`SELECT s.save_key AS key,s.title,s.game,s.finished,s.updated_at AS "updatedAt",s.revision,
        COALESCE(a.name,'مقدّم الجلسة') AS "ownerName"
        FROM player_saves s LEFT JOIN player_accounts a ON a.id=s.owner_id
        WHERE s.data IS NOT NULL AND (?='' OR s.owner_id=?) ORDER BY s.updated_at DESC,s.save_key LIMIT ? OFFSET ?`).bind(accountId,accountId,limit,offset),
    ]);
    const events = accountId ? await db.prepare(`SELECT action,reason,created_at AS "createdAt" FROM account_events WHERE account_id=? ORDER BY created_at DESC LIMIT 50`).bind(accountId).all() : {results: []};
    const sessions = accountId ? await db.prepare(`SELECT created_at AS "createdAt",expires_at AS "expiresAt" FROM player_logins WHERE account_id=? AND expires_at>? ORDER BY expires_at DESC LIMIT 100`).bind(accountId,Date.now()).all() : {results: []};
    return jsonResponse({
      accounts: accounts.results.map(row=>({...row,emailVerified:Boolean(row.emailVerifiedAt)})),
      rooms: rooms.results.map(({ playerNames, ...room }) => ({...room,participants: JSON.parse(String(playerNames || '[]'))})),
      saves: saves.results.map(row => ({ ...row, finished: Boolean(row.finished) })),
      totals: counts.results[0], matched: Number(matched.results[0]?.count || 0), events:events.results, sessions:sessions.results,
      verification: emailVerificationStatus(), viewerRole, viewerAccountId: actor!.id, canManageAdmins: viewerRole==='owner', offset, limit,
    });
  } catch (error) { return accountFailure(error); }
}

/** Lock the actor's account and role for the whole batch, including its audit event. */
const actorLock = `SELECT a.id FROM player_accounts a JOIN account_admin_roles r ON r.account_id=a.id
  WHERE a.id=? AND a.status='active' AND NOT a.must_change_password AND r.revoked_at IS NULL FOR UPDATE OF a,r`;
const adminExists = `EXISTS (SELECT 1 FROM account_admin_roles ar JOIN player_accounts actor ON actor.id=ar.account_id
  WHERE ar.account_id=? AND ar.revoked_at IS NULL AND actor.status='active' AND NOT actor.must_change_password AND ar.role IN ('owner','admin'))`;
const ownerExists = `EXISTS (SELECT 1 FROM account_admin_roles ar JOIN player_accounts actor ON actor.id=ar.account_id
  WHERE ar.account_id=? AND ar.revoked_at IS NULL AND actor.status='active' AND ar.role='owner')`;

export async function POST(request: Request) {
  try {
    requireSameSite(request);
    const actor = await getPrincipal(request), role = await adminRoleFor(actor);
    if (!actor || !role) throw new AccountError(403, 'إدارة الحسابات متاحة لإدارة المنصة فقط.');
    const body = await readSmallJson(request, 4096), db = accountDb();
    if (body.action === 'createUser') {
      const email = normalizeEmail(body.email), name = accountName(body.name), password = validatePassword(body.password, true);
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 240) throw new AccountError(400, 'اكتب سببًا واضحًا من ٣ إلى ٢٤٠ حرفًا.');
      const id = 'player_' + crypto.randomUUID(), salt = randomHex(16), iso = new Date().toISOString();
      const hash = await passwordHash(password, salt, PBKDF2_ITERATIONS);
      try {
        const result = await db.batch([
          db.prepare(actorLock).bind(actor.id),
          db.prepare(`INSERT INTO player_accounts(id,name,email,salt,password_hash,iterations,created_at,last_login_at)
            SELECT ?,?,?,?,?,?,?,? WHERE ${adminExists} RETURNING id`).bind(id,name,email,salt,hash,PBKDF2_ITERATIONS,iso,iso,actor.id),
          db.prepare(`INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at)
            SELECT ?,id,?,'createUser',?,? FROM player_accounts WHERE id=? AND ${adminExists}`).bind(crypto.randomUUID(),actor.id,reason,iso,id,actor.id),
        ]);
        if (!result[1].meta.changes) throw new AccountError(403, 'تغيّرت صلاحياتك. حدّث الصفحة.');
      } catch (error) {
        if (/23505/.test(String(error))) throw new AccountError(409, 'البريد مسجّل من قبل.');
        throw error;
      }
      return jsonResponse({ok:true,accountId:id,message:emailVerificationStatus().enabled?'أُضيف اللاعب. يحتاج توثيق بريده مرة واحدة من «حساب جديد» قبل الدخول.':'أُضيف اللاعب. يمكنه الدخول بالبريد وكلمة المرور.'},201);
    }
    const id = typeof body.accountId === 'string' ? body.accountId : '';
    const target = await db.prepare(`SELECT a.id,a.name,a.email,a.email_verified_at,a.status,
      (SELECT role FROM account_admin_roles r WHERE r.account_id=a.id AND r.revoked_at IS NULL) AS "adminRole"
      FROM player_accounts a WHERE a.id=?`).bind(id).first<{id:string;name:string;email:string|null;email_verified_at:string|null;status:string;adminRole:'owner'|'admin'|null}>();
    if (!target) throw new AccountError(404, 'الحساب غير موجود.');
    const action = String(body.action), reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!['setStatus','revokeSessions','rename','grantAdmin','revokeAdmin','editDetails','resetPassword'].includes(action)) throw new AccountError(400, 'العملية غير متاحة.');
    if (reason.length < 3 || reason.length > 240) throw new AccountError(400, 'اكتب سببًا واضحًا من ٣ إلى ٢٤٠ حرفًا.');
    const now = Date.now(), iso = new Date(now).toISOString();
    if (action === 'editDetails' || action === 'resetPassword') {
      if (target.adminRole === 'owner' || target.id === actor.id) throw new AccountError(400, 'تعديل بيانات دخول المالك أو حسابك يكون من إعدادات حسابك، وليس من إدارة اللاعبين.');
      if (role !== 'owner' && target.adminRole) throw new AccountError(403, 'تعديل بيانات الأدمن متاح للمالك فقط.');
      const protectedGuard = `NOT EXISTS(SELECT 1 FROM account_admin_roles r WHERE r.account_id=a.id AND r.revoked_at IS NULL AND ${role==='owner'?"r.role='owner'":"r.role IN ('owner','admin')"})`;
      const allowed = `a.id=? AND ${adminExists} AND ${protectedGuard}`;
      const batch: D1PreparedStatement[] = [db.prepare(actorLock).bind(actor.id), db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(id)];
      let temporaryPassword: string | undefined;
      if (action === 'editDetails') {
        const name = accountName(body.name), email = normalizeEmail(body.email);
        const phone = body.phone === '' || body.phone === null || body.phone === undefined ? null : normalizePhone(body.phone);
        const notes = typeof body.adminNotes==='string'?body.adminNotes.trim():'';
        if (notes.length>2000) throw new AccountError(400,'الملاحظات بحد أقصى ٢٠٠٠ حرف.');
        batch.push(db.prepare(`UPDATE player_accounts a SET name=?,email=?,phone=?,admin_notes=?,
          email_verified_at=CASE WHEN lower(btrim(a.email)) IS NOT DISTINCT FROM ? THEN a.email_verified_at ELSE NULL END,
          phone_verified_at=CASE WHEN a.phone IS NOT DISTINCT FROM ? THEN a.phone_verified_at ELSE NULL END
          WHERE ${allowed} RETURNING id`).bind(name,email,phone,notes,email,phone,id,actor.id));
      } else {
        temporaryPassword = randomHex(12);
        const salt = randomHex(16), hash = await passwordHash(temporaryPassword,salt,PBKDF2_ITERATIONS);
        batch.push(db.prepare(`UPDATE player_accounts a SET salt=?,password_hash=?,iterations=?,must_change_password=true WHERE ${allowed} RETURNING id`).bind(salt,hash,PBKDF2_ITERATIONS,id,actor.id));
      }
      batch.push(db.prepare(`DELETE FROM player_logins WHERE account_id=? AND EXISTS(SELECT 1 FROM player_accounts a WHERE ${allowed})`).bind(id,id,actor.id));
      batch.push(db.prepare(`INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at) SELECT ?,a.id,?,?,?,? FROM player_accounts a WHERE ${allowed}`).bind(crypto.randomUUID(),actor.id,action,reason,iso,id,actor.id));
      try {
        const results = await db.batch(batch);
        if (!results[2].meta.changes) throw new AccountError(403,'تغيّرت صلاحيات الحساب. حدّث الصفحة.');
      } catch(error) {
        if (/23505/.test(String(error))) throw new AccountError(409,'البريد أو رقم الجوال مرتبط بحساب آخر.');
        throw error;
      }
      return jsonResponse({ok:true,temporaryPassword,message:action==='editDetails'?'حُفظت بيانات اللاعب وسُجّل الخروج من أجهزته.':'أُنشئت كلمة مرور مؤقتة. يجب على اللاعب تغييرها عند أول دخول.'});
    }
    if (action === 'grantAdmin' || action === 'revokeAdmin') {
      if (role !== 'owner') throw new AccountError(403, 'إضافة الأدمن أو إلغاء صلاحياته متاحة لمالك المنصة فقط.');
      if (target.adminRole === 'owner' || target.id === actor.id) throw new AccountError(400, 'لا يمكن تغيير صلاحية المالك من هذه الصفحة.');
      if (action === 'grantAdmin' && (target.status !== 'active' || !target.email || !target.email_verified_at)) {
        throw new AccountError(400, 'يحتاج اللاعب إلى حساب فعّال وبريد موثّق قبل منحه صلاحية الأدمن.');
      }
      const mutation = action === 'grantAdmin'
        ? db.prepare(`INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at,revoked_at)
          SELECT id,'admin',?,?,NULL FROM player_accounts WHERE id=? AND status='active' AND email_verified_at IS NOT NULL AND ${ownerExists}
          ON CONFLICT(account_id) DO UPDATE SET role='admin',granted_by=EXCLUDED.granted_by,granted_at=EXCLUDED.granted_at,revoked_at=NULL
          WHERE account_admin_roles.role<>'owner' RETURNING account_id`).bind(actor.id,now,id,actor.id)
        : db.prepare(`UPDATE account_admin_roles SET revoked_at=? WHERE account_id=? AND role='admin' AND ${ownerExists} RETURNING account_id`).bind(now,id,actor.id);
      const results = await db.batch([
        db.prepare(actorLock).bind(actor.id),
        db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(id),
        mutation,
        db.prepare(`INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at)
          SELECT ?,account_id,?,?,?,? FROM account_admin_roles WHERE account_id=? AND role='admin' AND ${ownerExists}
          AND ${action === 'grantAdmin' ? 'granted_at=? AND revoked_at IS NULL' : 'revoked_at=?'}`)
          .bind(crypto.randomUUID(),actor.id,action,reason,iso,id,actor.id,now),
      ]);
      if (!results[2].meta.changes) throw new AccountError(409, 'تغيّرت صلاحية الحساب. حدّث الصفحة ثم حاول مجددًا.');
      return jsonResponse({ok:true,message:action==='grantAdmin'?'مُنح اللاعب صلاحية أدمن. تبقى إدارة الأدمن بيد المالك.':'أُلغيت صلاحية الأدمن، وبقي حساب اللاعب محفوظًا.'});
    }
    const self = target.id === actor.id;
    if ((self || target.adminRole === 'owner') && action !== 'rename') throw new AccountError(400, 'لا يمكن إيقاف حسابك أو حساب المالك من هنا. استخدم إعدادات حسابك.');
    if (role !== 'owner' && target.adminRole && !self) throw new AccountError(403, 'إدارة حسابات الأدمن متاحة للمالك فقط.');
    // Recheck target protection in SQL; a concurrent promotion must not be bypassed.
    const targetGuard = `${action === 'rename' ? '' : " AND NOT EXISTS(SELECT 1 FROM account_admin_roles protected WHERE protected.account_id=a.id AND protected.role='owner' AND protected.revoked_at IS NULL)"}${role === 'owner' ? '' : " AND (a.id=? OR NOT EXISTS(SELECT 1 FROM account_admin_roles protected WHERE protected.account_id=a.id AND protected.revoked_at IS NULL))"}`;
    const guardArgs = role === 'owner' ? [] : [actor.id];
    const allowed = `a.id=? AND ${adminExists}${targetGuard}`;
    // Acquire the target lock before the mutation takes its snapshot, so a
    // concurrent role grant/revocation is visible to the SQL protection below.
    const statements: D1PreparedStatement[] = [
      db.prepare(actorLock).bind(actor.id),
      db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(id),
    ];
    let event = action;
    if (action === 'setStatus') {
      if (body.status !== 'active' && body.status !== 'suspended') throw new AccountError(400, 'اختر تفعيل الحساب أو إيقافه.');
      statements.push(db.prepare(`UPDATE player_accounts a SET status=?,status_reason=? WHERE ${allowed} RETURNING id`).bind(body.status,reason,id,actor.id,...guardArgs));
      if (body.status === 'suspended') statements.push(db.prepare(`DELETE FROM player_logins WHERE account_id=? AND EXISTS(SELECT 1 FROM player_accounts a WHERE ${allowed})`).bind(id,id,actor.id,...guardArgs));
      event = body.status === 'suspended' ? 'suspended' : 'reactivated';
    } else if (action === 'revokeSessions') {
      statements.push(db.prepare(`DELETE FROM player_logins WHERE account_id=? AND EXISTS(SELECT 1 FROM player_accounts a WHERE ${allowed})`).bind(id,id,actor.id,...guardArgs));
    } else {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 50) throw new AccountError(400, 'الاسم من حرفين إلى ٥٠ حرفًا.');
      statements.push(db.prepare(`UPDATE player_accounts a SET name=? WHERE ${allowed} RETURNING id`).bind(name,id,actor.id,...guardArgs));
    }
    statements.push(db.prepare(`INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at)
      SELECT ?,a.id,?,?,?,? FROM player_accounts a WHERE ${allowed}`)
      .bind(crypto.randomUUID(),actor.id,event,reason,iso,id,actor.id,...guardArgs));
    const results = await db.batch(statements);
    if (!results[results.length-1].meta.changes) throw new AccountError(403, 'تغيّرت صلاحياتك أو صلاحية الحساب. حدّث الصفحة.');
    return jsonResponse({ok:true,message:action==='setStatus'?(body.status==='active'?'فُعّل الحساب.':'أُوقف الحساب وسُجّل الخروج من أجهزته.'):action==='rename'?'عُدّل اسم اللاعب.':'سُجّل الخروج من جميع أجهزة اللاعب.'});
  } catch (error) { return accountFailure(error); }
}
