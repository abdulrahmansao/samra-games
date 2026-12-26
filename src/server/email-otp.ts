import {
  AccountError, accountDb, adminRoleFor, digest, getPrincipal, jsonResponse, limitRequest, randomHex,
  readSessionToken, serializedCookie, SESSION_SECONDS, takeAttempt, fixedCompare, passwordHash, validatePassword, PBKDF2_ITERATIONS,
} from '@/lib/accounts';
import { accountName, accountPrincipal, normalizeEmail, type EmailAccount } from '@/lib/email-auth';
import { readPlatform } from '@/lib/store';
import { siteContent, renderOtpText } from '@/lib/site-content';
import type { D1PreparedStatement } from './d1';
import { emailProviderSettings } from './env';
import { emailVerificationStatus } from './email-verification';
export { emailVerificationStatus } from './email-verification';

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const encoder = new TextEncoder();
type OtpPurpose = 'login' | 'link-email' | 'signup';
type Challenge = { id: string; email: string; account_id: string | null; purpose: OtpPurpose; consumed_at: number | null; code_digest: string };

export async function otpPresentation() {
  const { data } = await readPlatform();
  const s = siteContent(data.settings);
  return {
    otpTitle: s.otpTitle, otpSubtitle: s.otpSubtitle, otpEmailLabel: s.otpEmailLabel,
    otpSendLabel: s.otpSendLabel, otpVerifyLabel: s.otpVerifyLabel, otpResendLabel: s.otpResendLabel,
    otpHelp: s.otpHelp, otpLogoUrl: s.otpLogoUrl, otpLogoAlt: s.otpLogoAlt, otpAccentColor: s.otpAccentColor,
  };
}

export async function otpDigest(secret: string, id: string, email: string, purpose: OtpPurpose, code: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(JSON.stringify([id, email, purpose, code])));
  return Array.from(new Uint8Array(signed), value => value.toString(16).padStart(2, '0')).join('');
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
}

export async function requestEmailOtp(request: Request, body: Record<string, unknown>): Promise<Response> {
  const config = emailProviderSettings();
  if (!emailVerificationStatus().enabled) throw new AccountError(503, 'إنشاء الحسابات الجديدة ينتظر تفعيل إرسال رمز التوثيق. الدخول متاح للحسابات الحالية.');
  if (body.purpose !== 'signup' && body.purpose !== 'link-email') throw new AccountError(400, 'الدخول متاح بالبريد وكلمة المرور فقط.');
  const email = normalizeEmail(body.email), purpose: OtpPurpose = body.purpose;
  const signupPassword = purpose === 'signup' ? validatePassword(body.password, true) : '';
  const signupName = purpose === 'signup' ? accountName(body.name) : '';
  const user = purpose === 'link-email' ? await getPrincipal(request) : null;
  if (purpose === 'link-email' && !user) throw new AccountError(401, 'سجّل الدخول بحسابك الحالي لربط البريد.');
  if (user) {
    await takeAttempt('email-link-proof:' + user.id, 8, 15 * 60 * 1000);
    const identity = await accountDb().prepare('SELECT salt,password_hash,iterations FROM player_accounts WHERE id=?').bind(user.id)
      .first<{ salt: string | null; password_hash: string | null; iterations: number | null }>();
    if (identity?.password_hash) {
      const password = validatePassword(body.currentPassword);
      if (!fixedCompare(await passwordHash(password, identity.salt!, identity.iterations!), identity.password_hash)) throw new AccountError(401, 'كلمة المرور الحالية غير صحيحة.');
    } else {
      const token = readSessionToken(request);
      const session = token ? await accountDb().prepare('SELECT created_at FROM player_logins WHERE token_hash=? AND account_id=?')
        .bind(await digest(token), user.id).first<{created_at: string}>() : null;
      const createdAt = session ? Date.parse(session.created_at) : NaN;
      if (!user.emailVerified || !Number.isFinite(createdAt) || Date.now() - createdAt > 5 * 60 * 1000) throw new AccountError(403, 'سجّل الدخول مجددًا برمز بريدك الحالي، ثم غيّر البريد خلال خمس دقائق.');
    }
  }
  await limitRequest(request, 'otp-send', 20);
  await takeAttempt('otp-send-email:' + email, 5, 15 * 60 * 1000);
  await takeAttempt('otp-cooldown:' + email, 1, 60 * 1000);
  const db = accountDb();
  const existing = await db.prepare('SELECT id FROM player_accounts WHERE lower(btrim(email))=?').bind(email).first<{ id: string }>();
  if (purpose === 'signup' && existing) {
    const protectedAccount = await db.prepare(`SELECT a.id FROM player_accounts a WHERE a.id=? AND
      (a.email_verified_at IS NOT NULL OR a.phone IS NOT NULL OR EXISTS(SELECT 1 FROM account_admin_roles r WHERE r.account_id=a.id AND r.revoked_at IS NULL))`).bind(existing.id).first();
    if (protectedAccount) throw new AccountError(409, 'البريد مسجّل من قبل. ادخل بكلمة مرور حسابك.');
  }
  if (purpose === 'link-email' && existing && existing.id !== user!.id) throw new AccountError(409, 'البريد مرتبط بحساب آخر.');
  // A cryptographically random challenge id is required together with the code.
  const id = randomHex(32), now = Date.now();
  // Rejection sampling avoids modulo bias in the six-digit code.
  const values = new Uint32Array(1), maximum = Math.floor(0x100000000 / 1000000) * 1000000;
  do { crypto.getRandomValues(values); } while (values[0] >= maximum);
  const code = String(values[0] % 1000000).padStart(6, '0');
  if (!config.otpSecret) throw new AccountError(503, 'إرسال رمز التوثيق غير متاح.');
  const codeDigest = await otpDigest(config.otpSecret, id, email, purpose, purpose === 'signup' ? JSON.stringify([code, signupPassword, signupName]) : code);
  await db.batch([
    db.prepare('UPDATE email_otp_challenges SET consumed_at=? WHERE email=? AND purpose=? AND consumed_at IS NULL').bind(now, email, purpose),
    db.prepare('INSERT INTO email_otp_challenges(id,email,account_id,purpose,code_digest,created_at,expires_at) VALUES(?,?,?,?,?,?,?)')
      .bind(id, email, purpose === 'link-email' ? user?.id : existing?.id ?? null, purpose, codeDigest, now, now + OTP_LIFETIME_MS),
    db.prepare('DELETE FROM email_otp_challenges WHERE expires_at<?').bind(now - 24 * 60 * 60 * 1000),
  ]);
  const { data } = await readPlatform(), copy = siteContent(data.settings);
  const substitutions = { code, minutes: '٥', name: user?.name || 'يا صاحب اللمّة', siteName: data.settings.siteName || 'ألعاب سمرة' };
  const subject = renderOtpText(copy.otpEmailSubject, substitutions).replace(/[\r\n]/g, ' ').slice(0, 180);
  const preheader = renderOtpText(copy.otpEmailPreheader, substitutions);
  const content = renderOtpText(copy.otpEmailBody, substitutions);
  const footer = renderOtpText(copy.otpEmailFooter, substitutions);
  const accent = /^#[0-9a-f]{6}$/i.test(copy.otpAccentColor) ? copy.otpAccentColor : '#2563eb';
  let logo = '';
  try {
    const url = new URL(copy.otpLogoUrl, new URL(request.url).origin);
    if (copy.otpLogoUrl && url.protocol === 'https:' && !url.username && !url.password) logo = url.toString();
  } catch { /* A logo is optional and never prevents delivery. */ }
  const html = `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f2f4fa;font-family:Tahoma,Arial,sans-serif;color:#14213d"><div style="display:none">${escapeEmailHtml(preheader)}</div><main style="max-width:520px;margin:32px auto;background:#fff;border-radius:24px;padding:36px;text-align:right">${logo ? `<img src="${escapeEmailHtml(logo)}" alt="${escapeEmailHtml(copy.otpLogoAlt)}" width="100" style="max-height:80px;object-fit:contain">` : ''}<h1 style="font-size:25px;color:${accent}">${escapeEmailHtml(data.settings.siteName || 'ألعاب سمرة')}</h1><p style="line-height:1.9;white-space:pre-line">${escapeEmailHtml(content)}</p><div dir="ltr" style="text-align:center;font:700 36px monospace;letter-spacing:12px;padding:24px;background:#f2f4fa;border-radius:16px;color:${accent}">${code}</div><p style="font-size:12px;line-height:1.8;color:#667085;white-space:pre-line">${escapeEmailHtml(footer)}</p></main></body></html>`;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'samra-otp-' + id },
      body: JSON.stringify({ from: config.from, to: [email], subject, html, text: [preheader, content, code, footer].join('\n\n') }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error('delivery_failed');
    const sent = await db.prepare("UPDATE email_otp_challenges SET delivery_status='sent',sent_at=? WHERE id=? AND consumed_at IS NULL RETURNING id").bind(Date.now(), id).first();
    if (!sent) throw new Error('challenge_replaced');
  } catch {
    await db.prepare("UPDATE email_otp_challenges SET delivery_status='failed',consumed_at=? WHERE id=?").bind(Date.now(), id).run();
    throw new AccountError(503, 'تعذّر إرسال الرمز. انتظر قليلًا ثم حاول مجددًا.');
  }
  return jsonResponse({ challengeId: id, email, expiresAt: now + OTP_LIFETIME_MS, resendAt: now + 60_000, message: 'أرسلنا الرمز إلى بريدك. تحقّق من الوارد والبريد غير المرغوب.' });
}

export async function verifyEmailOtp(request: Request, body: Record<string, unknown>): Promise<Response> {
  if (!emailVerificationStatus().enabled) throw new AccountError(503, 'التحقق بالبريد غير متاح حاليًا.');
  const id = typeof body.challengeId === 'string' ? body.challengeId : '';
  const newName = body.name === undefined ? 'لاعب سمرة' : accountName(body.name);
  const code = typeof body.code === 'string' ? body.code.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0)) : '';
  if (!/^[0-9a-f]{64}$/.test(id) || !/^\d{6}$/.test(code)) throw new AccountError(400, 'أدخل الرمز المكوّن من ستة أرقام.');
  await limitRequest(request, 'otp-verify', 60);
  const db = accountDb();
  const challenge = await db.prepare('SELECT id,email,account_id,purpose,consumed_at,code_digest FROM email_otp_challenges WHERE id=?').bind(id).first<Challenge>();
  if (!challenge) throw new AccountError(400, 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.');
  if (challenge.purpose !== 'signup' && challenge.purpose !== 'link-email') throw new AccountError(400, 'الدخول متاح بالبريد وكلمة المرور فقط.');
  const user = challenge.purpose === 'link-email' ? await getPrincipal(request) : null;
  if (challenge.purpose === 'link-email' && (!user || user.id !== challenge.account_id)) throw new AccountError(403, 'افتح التحقق من الحساب الذي طلب ربط البريد.');
  const secret = emailProviderSettings().otpSecret;
  if (!secret) throw new AccountError(503, 'التحقق بالبريد غير متاح.');
  const signupPassword = challenge.purpose === 'signup' ? validatePassword(body.password, true) : '';
  const expected = await otpDigest(secret, id, challenge.email, challenge.purpose,
    challenge.purpose === 'signup' ? JSON.stringify([code, signupPassword, newName]) : code), now = Date.now();
  // One atomic update counts each guess and consumes a valid code once. Concurrent replays return no row.
  const checked = await db.prepare(`UPDATE email_otp_challenges SET attempts=attempts+1,
    consumed_at=CASE WHEN code_digest=? THEN ? ELSE consumed_at END
    WHERE id=? AND consumed_at IS NULL AND delivery_status='sent' AND expires_at>? AND attempts<max_attempts
    RETURNING code_digest,consumed_at`).bind(expected, now, id, now).first<{ code_digest: string; consumed_at: number | null }>();
  if (!checked || checked.code_digest !== expected || checked.consumed_at === null) throw new AccountError(400, 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.');
  const iso = new Date(now).toISOString(), statements: D1PreparedStatement[] = [];
  let account: EmailAccount | null;
  if (challenge.purpose === 'link-email') {
    account = await db.prepare('SELECT id,name,phone,email,email_verified_at,salt,password_hash,iterations,status FROM player_accounts WHERE id=?').bind(user!.id).first<EmailAccount>();
    if (!account || account.status !== 'active') throw new AccountError(403, 'الحساب غير متاح.');
    const taken = await db.prepare('SELECT id FROM player_accounts WHERE lower(btrim(email))=? AND id<>?').bind(challenge.email, user!.id).first();
    if (taken) throw new AccountError(409, 'البريد مرتبط بحساب آخر.');
    statements.push(db.prepare("UPDATE player_accounts SET email=?,email_verified_at=? WHERE id=? AND status='active'").bind(challenge.email, iso, account.id));
    // Changing an identity invalidates older browser sessions; this browser receives a rotated session below.
    statements.push(db.prepare('DELETE FROM player_logins WHERE account_id=?').bind(account.id));
    account = { ...account, email: challenge.email, email_verified_at: iso };
  } else {
    account = await db.prepare('SELECT id,name,phone,email,email_verified_at,salt,password_hash,iterations,status FROM player_accounts WHERE lower(btrim(email))=?').bind(challenge.email).first<EmailAccount>();
    if (challenge.account_id && account?.id !== challenge.account_id) throw new AccountError(409, 'تغيّر البريد المرتبط بالحساب. اطلب رمزًا جديدًا.');
    if (account && account.status !== 'active') throw new AccountError(403, 'حسابك موقوف مؤقتًا. تواصل مع إدارة ألعاب سمرة.');
    // A mailbox entered during phone-account migration is not yet proof that its owner
    // owns the legacy account. Only authenticated link-email may verify that binding.
    if (account && (account.email_verified_at || account.phone || await adminRoleFor(account))) throw new AccountError(403, 'ادخل بكلمة مرور حسابك الحالي ثم وثّق البريد من «حسابي» أولًا.');
    const salt = randomHex(16), iterations = PBKDF2_ITERATIONS;
    const hash = await passwordHash(signupPassword, salt, iterations);
    if (!account) {
      account = { id: 'player_' + crypto.randomUUID(), name: newName, email: challenge.email, phone: null, email_verified_at: iso, status: 'active', salt, password_hash: hash, iterations };
      statements.push(db.prepare('INSERT INTO player_accounts(id,name,email,email_verified_at,salt,password_hash,iterations,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(account.id, account.name, account.email, iso, salt, hash, iterations, iso, iso));
    } else if (!account.email_verified_at) {
      // Email/password signup before provider activation is unverified. Proof of mailbox ownership
      // retires its old password and sessions, preventing pre-account takeover by a previous registrant.
      statements.push(db.prepare('SELECT id FROM player_accounts WHERE id=? FOR UPDATE').bind(account.id));
      statements.push(db.prepare(`UPDATE player_accounts SET email_verified_at=?,name=?,salt=?,password_hash=?,iterations=?,must_change_password=false WHERE id=? AND email=? AND email_verified_at IS NULL AND phone IS NULL
        AND NOT EXISTS(SELECT 1 FROM account_admin_roles r WHERE r.account_id=player_accounts.id AND r.revoked_at IS NULL)`)
        .bind(iso, newName, salt, hash, iterations, account.id, challenge.email));
      statements.push(db.prepare('DELETE FROM player_logins WHERE account_id=? AND EXISTS(SELECT 1 FROM player_accounts WHERE id=? AND password_hash=?)').bind(account.id,account.id,hash));
      account = { ...account, name: newName, email_verified_at: iso, salt, password_hash: hash, iterations };
    }
  }
  const token = randomHex(32), hash = await digest(token), previous = readSessionToken(request);
  if (previous) statements.push(db.prepare('DELETE FROM player_logins WHERE token_hash=?').bind(await digest(previous)));
  statements.push(
    db.prepare("UPDATE player_accounts SET last_login_at=? WHERE id=? AND email=? AND status='active'").bind(iso, account.id, challenge.email),
    db.prepare(`INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) SELECT ?,id,?,? FROM player_accounts WHERE id=? AND email=? AND email_verified_at IS NOT NULL AND status='active'${challenge.purpose === 'signup' ? ' AND password_hash=?' : ''}`)
      .bind(hash, now + SESSION_SECONDS * 1000, iso, account.id, challenge.email,...(challenge.purpose === 'signup' ? [account.password_hash] : [])),
    db.prepare('INSERT INTO account_events(id,account_id,actor_id,action,reason,created_at) VALUES(?,?,?,?,?,?)')
      .bind(crypto.randomUUID(), account.id, account.id, 'email-verified', '', iso),
  );
  try { await db.batch(statements); }
  catch (error) {
    if (/23505/.test(String(error))) throw new AccountError(409, 'تغيّر الحساب أثناء التحقق. اطلب رمزًا جديدًا.');
    throw error;
  }
  if (!(await db.prepare('SELECT account_id FROM player_logins WHERE token_hash=?').bind(hash).first())) throw new AccountError(409, 'تغيّر الحساب أثناء الدخول. حاول مجددًا.');
  return jsonResponse({ user: accountPrincipal(account), message: challenge.purpose === 'link-email' ? 'تم توثيق بريدك وحفظ حسابك وجولاتك.' : 'حيّاك في ألعاب سمرة.' }, 200,
    { 'Set-Cookie': serializedCookie(request, token, SESSION_SECONDS) });
}
