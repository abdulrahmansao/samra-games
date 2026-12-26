import {
  AccountError, accountDb, digest, fixedCompare, getPrincipal, jsonResponse,
  passwordHash, PBKDF2_ITERATIONS, randomHex, readSessionToken, serializedCookie,
  SESSION_SECONDS, takeAttempt, validatePassword, type Principal,
} from './accounts';
import type { D1PreparedStatement } from '@/server/d1';
import { emailVerificationStatus } from '@/server/email-verification';

export function normalizeEmail(value: unknown): string {
  if (typeof value !== 'string') throw new AccountError(400, 'أدخل بريدك الإلكتروني.');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || /[\u0000-\u001f\u007f]/.test(email) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    throw new AccountError(400, 'تأكد من كتابة البريد الإلكتروني بشكل صحيح.');
  }
  return email;
}

export function accountName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 50) throw new AccountError(400, 'اكتب اسمًا بين حرفين و٥٠ حرفًا.');
  return name;
}

export interface EmailAccount {
  id: string; name: string; phone: string | null; email: string | null;
  email_verified_at: string | null; status: string;
  must_change_password?: boolean;
  salt: string | null; password_hash: string | null; iterations: number | null;
}

export function accountPrincipal(row: Pick<EmailAccount, 'id' | 'name' | 'phone' | 'email' | 'email_verified_at' | 'must_change_password'>): Principal {
  return { id: row.id, name: row.name, phone: row.phone, email: row.email, emailVerified: Boolean(row.email_verified_at), mustChangePassword: Boolean(row.must_change_password) };
}

export async function authenticateEmail(request: Request, body: Record<string, unknown>): Promise<Response> {
  const register = body.action === 'register';
  const verificationRequired = emailVerificationStatus().enabled;
  if (register && verificationRequired) throw new AccountError(403, 'إنشاء الحساب يحتاج رمز توثيق البريد أولًا.');
  if (!register && body.action !== 'login') throw new AccountError(400, 'اختر تسجيل الدخول أو إنشاء حساب.');
  const email = normalizeEmail(body.email), password = validatePassword(body.password, register);
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  await takeAttempt('email-login-ip:' + ip, 100, 15 * 60 * 1000);
  const bucket = await takeAttempt('email-login:' + email, 12, 15 * 60 * 1000);
  const db = accountDb(), now = new Date().toISOString();
  const existing = await db.prepare('SELECT id,name,phone,email,email_verified_at,salt,password_hash,iterations,status,must_change_password FROM player_accounts WHERE lower(btrim(email))=?')
    .bind(email).first<EmailAccount>();
  const statements: D1PreparedStatement[] = [];
  let player: Principal, authenticatedHash: string;
  if (register) {
    if (existing) throw new AccountError(409, 'تعذّر إنشاء الحساب بهذا البريد. إذا كان حسابك موجودًا، سجّل الدخول.');
    const name = accountName(body.name), salt = randomHex(16);
    authenticatedHash = await passwordHash(password, salt, PBKDF2_ITERATIONS);
    player = { id: 'player_' + crypto.randomUUID(), name, email, emailVerified: false };
    statements.push(db.prepare('INSERT INTO player_accounts(id,name,email,salt,password_hash,iterations,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?)')
      .bind(player.id, name, email, salt, authenticatedHash, PBKDF2_ITERATIONS, now, now));
  } else {
    const actual = await passwordHash(password, existing?.salt || '00000000000000000000000000000000', existing?.iterations || PBKDF2_ITERATIONS);
    if (!existing || !existing.password_hash || !fixedCompare(actual, existing.password_hash)) {
      throw new AccountError(401, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }
    if (existing.status !== 'active') throw new AccountError(403, 'حسابك موقوف مؤقتًا. تواصل مع إدارة ألعاب سمرة.');
    if (verificationRequired && !existing.email_verified_at && !existing.phone) throw new AccountError(403, 'وثّق بريدك مرة واحدة من «حساب جديد»، ثم ادخل بكلمة المرور.');
    authenticatedHash = existing.password_hash;
    player = accountPrincipal(existing);
    statements.push(db.prepare('UPDATE player_accounts SET last_login_at=? WHERE id=?').bind(now, player.id));
  }
  const token = randomHex(32), tokenHash = await digest(token), old = readSessionToken(request);
  if (old) statements.push(db.prepare('DELETE FROM player_logins WHERE token_hash=?').bind(await digest(old)));
  statements.push(
    db.prepare("INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) SELECT ?,id,?,? FROM player_accounts WHERE id=? AND email=? AND password_hash=? AND status='active'")
      .bind(tokenHash, Date.now() + SESSION_SECONDS * 1000, now, player.id, email, authenticatedHash),
    db.prepare('DELETE FROM auth_limits WHERE id=? OR expires_at<=?').bind(bucket, Date.now()),
    db.prepare('DELETE FROM player_logins WHERE expires_at<=?').bind(Date.now()),
  );
  try { await db.batch(statements); }
  catch (error) {
    if (/23505/.test(String(error))) throw new AccountError(409, 'البريد مرتبط بحساب آخر. جرّب تسجيل الدخول.');
    throw error;
  }
  if (!(await db.prepare('SELECT account_id FROM player_logins WHERE token_hash=?').bind(tokenHash).first())) {
    throw new AccountError(409, 'تغيّر الحساب أثناء الدخول. حاول مجددًا.');
  }
  return jsonResponse({ user: player }, register ? 201 : 200, { 'Set-Cookie': serializedCookie(request, token, SESSION_SECONDS) });
}

/** Temporary bridge for an existing signed-in phone account; never fabricates an email. */
export async function linkEmailWithPassword(request: Request, body: Record<string, unknown>): Promise<Response> {
  const user = await getPrincipal(request);
  if (!user || !readSessionToken(request)) throw new AccountError(401, 'سجّل الدخول بحسابك الحالي أولًا.');
  const email = normalizeEmail(body.email), password = validatePassword(body.currentPassword);
  await takeAttempt('email-link:' + user.id, 8, 15 * 60 * 1000);
  const db = accountDb();
  const row = await db.prepare('SELECT id,name,phone,email,email_verified_at,salt,password_hash,iterations,status FROM player_accounts WHERE id=?')
    .bind(user.id).first<EmailAccount>();
  const actual = await passwordHash(password, row?.salt || '00000000000000000000000000000000', row?.iterations || PBKDF2_ITERATIONS);
  if (!row?.password_hash || !fixedCompare(actual, row.password_hash)) throw new AccountError(401, 'كلمة المرور الحالية غير صحيحة.');
  // A verified identity is changed only through the email OTP flow, even while its provider is unavailable.
  if (row.email_verified_at) throw new AccountError(409, 'تغيير بريد موثّق يحتاج رمز تحقق للبريد الجديد.');
  const taken = await db.prepare('SELECT id FROM player_accounts WHERE lower(btrim(email))=? AND id<>?').bind(email, user.id).first();
  if (taken) throw new AccountError(409, 'البريد مرتبط بحساب آخر. استخدم بريدك الخاص.');
  const now = new Date().toISOString();
  try {
    const result = await db.prepare("UPDATE player_accounts SET email=? WHERE id=? AND status='active' AND email_verified_at IS NULL AND password_hash=? RETURNING id")
      .bind(email, user.id, row.password_hash).first();
    if (!result) throw new AccountError(409, 'تغيّر الحساب أثناء العملية. حاول مجددًا.');
  } catch (error) {
    if (/23505/.test(String(error))) throw new AccountError(409, 'البريد مرتبط بحساب آخر.');
    throw error;
  }
  await db.prepare('INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at) VALUES(?,?,?,?,?,?)')
    .bind(crypto.randomUUID(), user.id, user.id, 'email-linked', 'بانتظار توثيق البريد', now).run();
  return jsonResponse({ user: { ...user, email, emailVerified: false }, message: 'حُفظ بريدك، ويمكنك الدخول به وكلمة مرورك. التوثيق يصبح متاحًا عند تفعيل خدمة البريد.' });
}
