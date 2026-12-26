/// <reference types="vite/client" />
import { env, OWNER_IDENTITY } from '@/server/env';
import type { D1Database, D1PreparedStatement } from '@/server/d1';

export interface Principal {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  mustChangePassword?: boolean;
  siteUserId?: string;
}

export class AccountError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const SESSION_COOKIE = 'samar_player';
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
export const PBKDF2_ITERATIONS = 100000;
const encoder = new TextEncoder();

export function accountDb(): D1Database {
  if (!env.DB) throw new AccountError(503, 'تعذّر الاتصال بالمنصة. حاول مجددًا بعد قليل.');
  return env.DB;
}

export function jsonResponse(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra },
  });
}

export function accountFailure(error: unknown) {
  if (error instanceof AccountError) return jsonResponse({ error: error.message }, error.status);
  const reference=crypto.randomUUID();
  console.error('Account storage operation failed', {reference,type:error instanceof Error ? error.name : 'unknown'});
  return jsonResponse({ error: 'تعذّر الاتصال بالخدمة الآن. انتظر لحظة ثم حدّث الحالة. إذا استمرت المشكلة، تواصل مع الدعم.', reference }, 503, {'Retry-After':'3'});
}

export function requireSameSite(request: Request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  let matches = false;
  if (origin) {
    try { matches = new URL(origin).origin === new URL(request.url).origin; } catch { /* invalid origin */ }
  }
  // Browser-controlled fetch metadata survives a reverse proxy rewriting the Worker URL.
  if ((!matches && fetchSite !== 'same-origin') || fetchSite === 'cross-site') {
    throw new AccountError(403, 'افتح المنصة من رابطها الأصلي ثم أعد المحاولة.');
  }
}

export async function readSmallJson(request: Request, byteLimit: number): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new AccountError(415, 'صيغة الطلب غير صحيحة.');
  }
  if (Number(request.headers.get('content-length') || 0) > byteLimit) {
    throw new AccountError(413, 'حجم البيانات أكبر من المسموح.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AccountError(400, 'البيانات مفقودة.');
  let size = 0;
  const decoder = new TextDecoder();
  let body = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > byteLimit) {
      await reader.cancel();
      throw new AccountError(413, 'حجم البيانات أكبر من المسموح.');
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch { throw new AccountError(400, 'تعذّرت قراءة البيانات المرسلة.'); }
}

function hex(bytes: ArrayBuffer | Uint8Array) {
  return Array.from(new Uint8Array(bytes instanceof Uint8Array ? bytes.buffer as ArrayBuffer : bytes), value => value.toString(16).padStart(2, '0')).join('');
}

export function randomHex(length: number) {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

export async function digest(value: string) {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

export function normalizePhone(input: unknown): string {
  if (typeof input !== 'string' || input.length > 55) throw new AccountError(400, 'أدخل رقم الجوال مع مفتاح الدولة.');
  const normalized = input.trim()
    .replace(/[٠-٩]/g, value => String(value.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, value => String(value.charCodeAt(0) - 0x6f0))
    .replace(/[\s().\-\u200e\u200f]/g, '')
    .replace(/^00/, '+');
  if (!/^\+[1-9][0-9]{6,14}$/.test(normalized)) {
    throw new AccountError(400, 'أدخل رقم جوال دوليًا كاملًا يبدأ بمفتاح الدولة، مثل ‎+9665…');
  }
  return normalized;
}

export function validatePassword(value: unknown, creating = false): string {
  // Password length is the owner's product policy: accept every non-empty password.
  void creating;
  const minimum = 1;
  if (typeof value !== 'string' || Array.from(value).length < minimum || value.length > 128) {
    throw new AccountError(400, 'أدخل كلمة المرور.');
  }
  return value;
}

export async function passwordHash(password: string, salt: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations,
  }, key, 256));
}

export function fixedCompare(first: string, second: string) {
  if (first.length !== second.length) return false;
  let mismatch = 0;
  for (let i = 0; i < first.length; i++) mismatch |= first.charCodeAt(i) ^ second.charCodeAt(i);
  return mismatch === 0;
}

export function readSessionToken(request: Request) {
  const match = request.headers.get('cookie')?.match(/(?:^|;\s*)samar_player=([0-9a-f]{64})(?:;|$)/);
  return match?.[1] || null;
}

export function serializedCookie(request: Request, token: string, maxAge: number) {
  const secure = !import.meta.env.DEV || new URL(request.url).protocol === 'https:';
  return SESSION_COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (secure ? '; Secure' : '');
}

/** Sites dispatch authenticates these identity headers and strips external spoofed values. */
export function getSiteIdentity(request: Request): Principal | null {
  if (env.SAMAR_AUTH_MODE && env.SAMAR_AUTH_MODE !== 'sites') return null;
  const siteUserId = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (!siteUserId || !email) return null;
  const raw = request.headers.get('oai-authenticated-user-full-name');
  let name = raw || 'لاعب ألعاب سمرة';
  if (raw && request.headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try { name = decodeURIComponent(raw); } catch { name = 'لاعب ألعاب سمرة'; }
  }
  return { id: siteUserId, name, siteUserId };
}

export async function getPrincipal(request: Request, allowPasswordChange = false): Promise<Principal | null> {
  const token = readSessionToken(request);
  if (token) {
    const row = await accountDb().prepare(
      'SELECT a.id, a.name, a.phone, a.email, a.email_verified_at, a.status,a.must_change_password FROM player_logins l JOIN player_accounts a ON a.id = l.account_id WHERE l.token_hash = ? AND l.expires_at > ?'
    ).bind(await digest(token), Date.now()).first<{ id: string; name: string; phone: string | null; email: string | null; email_verified_at: string | null; status: string; must_change_password: boolean }>();
    if (row?.status === 'suspended') throw new AccountError(403, 'حسابك موقوف مؤقتًا. تواصل مع إدارة ألعاب سمرة.');
    if (row?.must_change_password && !allowPasswordChange) throw new AccountError(428, 'غيّر كلمة المرور المؤقتة أولًا حتى تكمّل دخولك.');
    if (row) return { id: row.id, name: row.name, phone: row.phone, email: row.email, emailVerified: Boolean(row.email_verified_at), mustChangePassword: Boolean(row.must_change_password) };
  }
  return getSiteIdentity(request);
}

export type AdminRole = 'owner' | 'admin';

/** Roles are resolved from the active server account, never from client claims. */
export async function adminRoleFor(principal: Principal | null): Promise<AdminRole | null> {
  if (!principal || principal.mustChangePassword) return null;
  const row = await accountDb().prepare(`SELECT r.role FROM account_admin_roles r
    JOIN player_accounts a ON a.id=r.account_id
    WHERE r.account_id=? AND r.revoked_at IS NULL AND a.status='active' AND NOT a.must_change_password`)
    .bind(principal.id).first<{role: AdminRole}>();
  return row?.role === 'owner' || row?.role === 'admin' ? row.role : null;
}

/** The legacy content store uses its document owner id as a write capability.
 * This mapping is ONLY for content access; use adminRoleFor for role decisions. */
export async function adminIdentityFor(principal: Principal | null): Promise<string | null> {
  if (!(await adminRoleFor(principal))) return null;
  const row = await accountDb().prepare('SELECT owner_id FROM platform WHERE id=?')
    .bind('main').first<{owner_id:string}>();
  return row?.owner_id ?? OWNER_IDENTITY;
}

export async function isPlatformOwner(request: Request) {
  return await adminRoleFor(await getPrincipal(request)) === 'owner';
}

export async function isPlatformAdmin(request: Request) {
  return Boolean(await adminRoleFor(await getPrincipal(request)));
}

export async function takeAttempt(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const id = await digest(key);
  const row = await accountDb().prepare(
    `INSERT INTO auth_limits (id, count, expires_at) VALUES (?, 1, ?)
     ON CONFLICT(id) DO UPDATE SET
       count = CASE WHEN auth_limits.expires_at > ? THEN auth_limits.count + 1 ELSE 1 END,
       expires_at = CASE WHEN auth_limits.expires_at > ? THEN auth_limits.expires_at ELSE excluded.expires_at END
     RETURNING count`
  ).bind(id, now + windowMs, now, now).first<{ count: number }>();
  if (!row || row.count > limit) throw new AccountError(429, 'تكررت المحاولات. انتظر ١٥ دقيقة ثم جرّب مجددًا.');
  return id;
}

/** Request metadata is supplied by Cloudflare, never by a JSON client field. */
export async function limitRequest(request: Request, scope: string, limit: number, accountId?: string) {
  const key = accountId ? 'account:' + accountId : 'ip:' + ((request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()) || 'unknown');
  await takeAttempt(scope + ':' + key, limit, 15 * 60 * 1000);
}

interface StoredPlayer {
  status: string;
  id: string;
  name: string;
  phone: string;
  email: string | null;
  email_verified_at: string | null;
  salt: string;
  password_hash: string;
  iterations: number;
}

/** Temporary migration login for existing accounts. No new phone accounts are created. */
export async function authenticatePhone(request: Request, body: Record<string, unknown>): Promise<Response> {
  if (body.action !== 'login') throw new AccountError(400, 'إنشاء الحسابات الجديدة متاح بالبريد الإلكتروني فقط.');
  const phone = normalizePhone(body.phone), password = validatePassword(body.password);
  await limitRequest(request, 'legacy-login', 80);
  const bucket = await takeAttempt('legacy-phone:' + phone, 12, 15 * 60 * 1000);
  const db = accountDb();
  const row = await db.prepare('SELECT id,name,phone,email,email_verified_at,salt,password_hash,iterations,status FROM player_accounts WHERE phone=?')
    .bind(phone).first<StoredPlayer>();
  const actual = await passwordHash(password, row?.salt || '00000000000000000000000000000000', row?.iterations || PBKDF2_ITERATIONS);
  if (!row?.password_hash || !fixedCompare(actual, row.password_hash)) throw new AccountError(401, 'رقم الحساب القديم أو كلمة المرور غير صحيحة.');
  if (row.status !== 'active') throw new AccountError(403, 'حسابك موقوف مؤقتًا. تواصل مع إدارة ألعاب سمرة.');
  if (row.email_verified_at) throw new AccountError(409, 'انتقل حسابك إلى البريد الإلكتروني. سجّل الدخول ببريدك.');
  const token = randomHex(32), hash = await digest(token), previous = readSessionToken(request), now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  if (previous) statements.push(db.prepare('DELETE FROM player_logins WHERE token_hash=?').bind(await digest(previous)));
  statements.push(
    db.prepare("INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) SELECT ?,id,?,? FROM player_accounts WHERE id=? AND password_hash=? AND email_verified_at IS NULL AND status='active'")
      .bind(hash, Date.now() + SESSION_SECONDS * 1000, now, row.id, row.password_hash),
    db.prepare('UPDATE player_accounts SET last_login_at=? WHERE id=?').bind(now, row.id),
    db.prepare('DELETE FROM auth_limits WHERE id=? OR expires_at<=?').bind(bucket, Date.now()),
  );
  await db.batch(statements);
  if (!(await db.prepare('SELECT account_id FROM player_logins WHERE token_hash=?').bind(hash).first())) throw new AccountError(409, 'تغيّر الحساب أثناء الدخول. حاول مجددًا.');
  return jsonResponse({ user: { id: row.id, name: row.name, phone: row.phone, email: row.email, emailVerified: false }, needsEmailLink: true }, 200,
    { 'Set-Cookie': serializedCookie(request, token, SESSION_SECONDS) });
}

export async function logoutPhone(request: Request) {
  const token = readSessionToken(request);
  if (token) await accountDb().prepare('DELETE FROM player_logins WHERE token_hash=?').bind(await digest(token)).run();
  return jsonResponse({ user: getSiteIdentity(request) }, 200, { 'Set-Cookie': serializedCookie(request, '', 0) });
}

/** Session secrets and password data never leave this boundary. */
export async function getAccountDetails(request: Request) {
  const user = await getPrincipal(request, true);
  if (!user) return { user, profile: null, sessions: [], adminRole: null };
  const db = accountDb();
  const profile = await db.prepare(`SELECT name,phone,email,email_verified_at AS "emailVerifiedAt",created_at AS "createdAt",last_login_at AS "lastLoginAt",
    status,phone_verified_at AS "phoneVerifiedAt",password_hash IS NOT NULL AS "hasPassword" FROM player_accounts WHERE id=?`).bind(user.id).first();
  const token = readSessionToken(request);
  const currentHash = token ? await digest(token) : '';
  const rows = await db.prepare(`SELECT created_at AS createdAt,expires_at AS expiresAt,
    CASE WHEN token_hash=? THEN 1 ELSE 0 END AS current FROM player_logins
    WHERE account_id=? AND expires_at>? ORDER BY expires_at DESC LIMIT 100`)
    .bind(currentHash, user.id, Date.now()).all<{createdAt: string; expiresAt: number; current: number}>();
  return { user, profile: profile ? { ...profile, phoneVerified: Boolean(profile.phoneVerifiedAt), emailVerified: Boolean(profile.emailVerifiedAt) } : null, adminRole: await adminRoleFor(user),
    sessions: rows.results.map(row => ({ ...row, current: Boolean(row.current) })) };
}

export async function updateAccount(request: Request, body: Record<string, unknown>) {
  const user = await getPrincipal(request, body.action === 'password');
  const token = readSessionToken(request);
  if (!user || !token) throw new AccountError(401, 'سجّل الدخول بحسابك أولًا.');
  const db = accountDb();
  const now = new Date().toISOString();
  const audit = (action: string) => db.prepare('INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), user.id, user.id, action, '', now);
  if (body.action === 'profile') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 50) throw new AccountError(400, 'اكتب اسمًا بين حرفين و٥٠ حرفًا.');
    await db.batch([db.prepare("UPDATE player_accounts SET name=? WHERE id=? AND status='active'").bind(name, user.id), audit('profile')]);
    return jsonResponse({ user: { ...user, name }, message: 'حُفظ اسمك.' });
  }
  if (body.action === 'logoutOthers') {
    await db.batch([db.prepare('DELETE FROM player_logins WHERE account_id=? AND token_hash<>?').bind(user.id, await digest(token)), audit('logoutOthers')]);
    return jsonResponse({ user, message: 'سُجّل الخروج من بقية الأجهزة.' });
  }
  if (body.action !== 'password') throw new AccountError(400, 'اختر العملية المطلوبة.');
  const replacement = validatePassword(body.newPassword, true);
  await takeAttempt('password-change:' + user.id, 12, 15 * 60 * 1000);
  const row = await db.prepare('SELECT salt,password_hash,iterations FROM player_accounts WHERE id=?').bind(user.id)
    .first<{salt: string | null; password_hash: string | null; iterations: number | null}>();
  if (!row) throw new AccountError(401, 'الحساب غير متاح.');
  if (row.password_hash) {
    const password = validatePassword(body.currentPassword);
    if (password === replacement) throw new AccountError(400, 'اختر كلمة مرور مختلفة عن الحالية.');
    if (!row.salt || !row.iterations || !fixedCompare(await passwordHash(password, row.salt, row.iterations), row.password_hash)) {
      throw new AccountError(401, 'كلمة المرور الحالية غير صحيحة.');
    }
  } else {
    const session = await db.prepare('SELECT created_at FROM player_logins WHERE token_hash=? AND account_id=?')
      .bind(await digest(token), user.id).first<{created_at: string}>();
    if (!user.emailVerified || !session || !Number.isFinite(Date.parse(session.created_at)) || Date.now() - Date.parse(session.created_at) > 5 * 60 * 1000) {
      throw new AccountError(403, 'سجّل الدخول مجددًا برمز البريد، ثم اختر كلمة المرور خلال خمس دقائق.');
    }
  }
  const salt = randomHex(16), replacementHash = await passwordHash(replacement, salt, PBKDF2_ITERATIONS);
  const nextToken = randomHex(32), nextHash = await digest(nextToken);
  await db.batch([
    db.prepare("UPDATE player_accounts SET salt=?,password_hash=?,iterations=?,must_change_password=false WHERE id=? AND password_hash IS NOT DISTINCT FROM ? AND status='active'")
      .bind(salt, replacementHash, PBKDF2_ITERATIONS, user.id, row.password_hash),
    db.prepare('DELETE FROM player_logins WHERE account_id=? AND EXISTS(SELECT 1 FROM player_accounts WHERE id=? AND password_hash=?)')
      .bind(user.id, user.id, replacementHash),
    db.prepare("INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) SELECT ?,id,?,? FROM player_accounts WHERE id=? AND password_hash IS NOT DISTINCT FROM ? AND status='active'")
      .bind(nextHash, Date.now() + SESSION_SECONDS * 1000, now, user.id, replacementHash),
    db.prepare('INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at) SELECT ?,id,id,?,?,? FROM player_accounts WHERE id=? AND password_hash=?')
      .bind(crypto.randomUUID(), 'password', '', now, user.id, replacementHash),
  ]);
  if (!(await db.prepare('SELECT account_id FROM player_logins WHERE token_hash=?').bind(nextHash).first())) {
    throw new AccountError(409, 'تغيّر الحساب أثناء العملية. سجّل الدخول مجددًا.');
  }
  return jsonResponse({ user: { ...user, mustChangePassword: false }, message: 'تغيّرت كلمة المرور، وسُجّل الخروج من بقية الأجهزة.' }, 200,
    { 'Set-Cookie': serializedCookie(request, nextToken, SESSION_SECONDS) });
}
