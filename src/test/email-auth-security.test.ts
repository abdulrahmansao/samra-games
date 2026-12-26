// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPostgresHarness, type PostgresHarness } from './postgres-harness';
import { adminRoleFor, digest, getPrincipal, isPlatformAdmin, isPlatformOwner, passwordHash, PBKDF2_ITERATIONS } from '@/lib/accounts';
import { authenticateEmail, normalizeEmail } from '@/lib/email-auth';
import { emailVerificationStatus, escapeEmailHtml, otpDigest, requestEmailOtp, verifyEmailOtp } from '@/server/email-otp';
import { GET as getUsers, POST as manageUser } from '@/server/api/admin-data';
import { GET as getPlatform, PUT as savePlatform } from '@/server/api/platform';
import { POST as accountPost } from '@/server/api/account';

const bridge = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: bridge.rpc } }));
let harness: PostgresHarness, ownerCookie: string;
const delivered = new Map<string, string>();
const fetchMail = vi.fn(async (_input: unknown, init?: RequestInit) => {
  const mail = JSON.parse(String(init?.body));
  const code = mail.text.match(/(?:^|\n)(\d{6})(?:\n|$)/)?.[1];
  if (!code) throw new Error('OTP message has no numeric code');
  delivered.set(mail.to[0], code);
  return Response.json({ id: 'test-delivery' });
});
const request = (cookie = '') => new Request('https://samra.example/api/account', { headers: { cookie, origin: 'https://samra.example', 'cf-connecting-ip': 'test-ip' } });
const adminRequest = (cookie: string, body: unknown) => new Request('https://samra.example/api/admin-data', { method: 'POST', headers: { cookie, origin: 'https://samra.example', 'content-type': 'application/json' }, body: JSON.stringify(body) });
function configured() {
  vi.stubEnv('RESEND_API_KEY', 'test-only-key'); vi.stubEnv('RESEND_FROM_EMAIL', 'Samra <signin@example.test>'); vi.stubEnv('SAMAR_OTP_SECRET', 'test-only-hmac-secret-at-least-32-characters');
}
async function challenge(email: string, cookie = '', extra: Record<string, unknown> = {}) {
  const response = await requestEmailOtp(request(cookie), { email, purpose:'signup', name:'لاعب', password:'a', ...extra });
  return response.json() as Promise<{ name:'لاعب', password:'a', challengeId: string; expiresAt: number }>;
}
async function account(id: string, email: string, verified = true) {
  const now = new Date().toISOString();
  await harness.pg.query('INSERT INTO player_accounts(id,name,email,email_verified_at,created_at,last_login_at) VALUES($1,$2,$3,$4,$5,$5)', [id, 'Test account', email, verified ? now : null, now]);
}
async function session(id: string, marker: string) {
  const token = marker.repeat(64), now = Date.now();
  await harness.pg.query('INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) VALUES($1,$2,$3,$4)', [await digest(token), id, now + 3600000, new Date(now).toISOString()]);
  return 'samar_player=' + token;
}
beforeAll(async () => {
  harness = await createPostgresHarness(); bridge.rpc.mockImplementation(harness.rpc);
  const salt = 'test-owner-salt';
  await harness.pg.query('UPDATE player_accounts SET salt=$1,password_hash=$2,iterations=$3 WHERE id=$4', [salt, await passwordHash('a', salt, PBKDF2_ITERATIONS), PBKDF2_ITERATIONS, harness.ownerId]);
  ownerCookie = await session(harness.ownerId, 'a');
  configured(); vi.stubGlobal('fetch', fetchMail);
}, 60_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await harness?.close(); });

describe('email and OTP security using the actual Postgres adapter', () => {
  it('normalizes email and rejects control characters that the SQL adapter would strip', () => {
    expect(normalizeEmail(' MEMBER@Example.Test ')).toBe('member@example.test');
    for (const email of ['a\u0000b@example.test', 'a\u0001b@example.test', 'bad@example', 'a@b@example.test']) expect(() => normalizeEmail(email)).toThrow();
  });
  it('binds the digest to challenge, email and purpose and escapes editable email content', async () => {
    const args = ['secret', 'id', 'a@example.test', 'login', '123456'] as const;
    const original = await otpDigest(...args);
    expect(original).toHaveLength(64);
    expect(await otpDigest('secret', 'other', args[2], 'login', args[4])).not.toBe(original);
    expect(await otpDigest('secret', 'id', 'b@example.test', 'login', args[4])).not.toBe(original);
    expect(await otpDigest('secret', 'id', args[2], 'link-email', args[4])).not.toBe(original);
    expect(escapeEmailHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  });
  it('fails closed without a provider and never reports an unsent OTP', async () => {
    vi.stubEnv('RESEND_API_KEY', ''); const before = fetchMail.mock.calls.length;
    expect(emailVerificationStatus().enabled).toBe(false);
    await expect(requestEmailOtp(request(), { email: 'offline@example.test' })).rejects.toMatchObject({ status: 503 });
    expect(fetchMail).toHaveBeenCalledTimes(before); configured();
  });
  it('requires signup verification once and retains a one-character password for later logins', async () => {
    await expect(authenticateEmail(request(), {action:'register',name:'لاعب',email:'pwd@example.test',password:'a'})).rejects.toMatchObject({status:403});
    const next = await challenge('pwd@example.test');
    expect((await harness.pg.query('SELECT id FROM player_accounts WHERE email=$1',['pwd@example.test'])).rows).toHaveLength(0);
    const verified = await verifyEmailOtp(request(), {challengeId:next.challengeId,code:delivered.get('pwd@example.test'),name:'لاعب',password:'a'});
    expect(verified.status).toBe(200);
    for (let i=0;i<2;i++) expect((await authenticateEmail(request(), {action:'login',email:'pwd@example.test',password:'a'})).status).toBe(200);
    await expect(requestEmailOtp(request(), {purpose:'login',email:'pwd@example.test'})).rejects.toMatchObject({status:400});
    const result = await harness.pg.query<{phone:null;email_verified_at:string}>('SELECT phone,email_verified_at FROM player_accounts WHERE email=$1',['pwd@example.test']);
    expect(result.rows[0].phone).toBeNull(); expect(result.rows[0].email_verified_at).toBeTruthy();
  });
  it('allows password signup and login without OTP configuration but never marks email verified', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    try {
      const before = fetchMail.mock.calls.length;
      const response = await accountPost(new Request('https://samra.example/api/account', {
        method: 'POST', headers: { origin: 'https://samra.example', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'register', name: 'لاعب', email: 'fallback@example.test', password: 'a' }),
      }));
      expect(response.status).toBe(201);
      const body = await response.json() as { user: { emailVerified: boolean }; challengeId?: string };
      expect(body.user.emailVerified).toBe(false);
      expect(body.challengeId).toBeUndefined();
      expect((await authenticateEmail(request(), { action: 'login', email: 'fallback@example.test', password: 'a' })).status).toBe(200);
      const rows = await harness.pg.query<{ email_verified_at: string | null }>('SELECT email_verified_at FROM player_accounts WHERE email=$1', ['fallback@example.test']);
      expect(rows.rows[0].email_verified_at).toBeNull();
      expect(fetchMail).toHaveBeenCalledTimes(before);
      await expect(authenticateEmail(request(), { action: 'register', name: 'آخر', email: 'fallback@example.test', password: 'b' })).rejects.toMatchObject({ status: 409 });
    } finally { configured(); }
  });
  it('requires verification after activation for fallback accounts and permits later password-only login', async () => {
    await expect(authenticateEmail(request(), { action: 'login', email: 'fallback@example.test', password: 'a' })).rejects.toMatchObject({ status: 403 });
    const response = await accountPost(new Request('https://samra.example/api/account', {
      method: 'POST', headers: { origin: 'https://samra.example', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'register', name: 'لاعب', email: 'fallback@example.test', password: 'a' }),
    }));
    expect(response.status).toBe(200);
    const body = await response.json() as { user?: unknown; challengeId: string };
    expect(body.user).toBeUndefined(); expect(body.challengeId).toHaveLength(64);
    expect((await verifyEmailOtp(request(), { challengeId: body.challengeId, code: delivered.get('fallback@example.test'), name: 'لاعب', password: 'a' })).status).toBe(200);
    for (let i = 0; i < 2; i++) expect((await authenticateEmail(request(), { action: 'login', email: 'fallback@example.test', password: 'a' })).status).toBe(200);
  });
  it('consumes a correct challenge exactly once under concurrent verification', async () => {
    const email = 'once@example.test', next = await challenge(email), code = delivered.get(email)!;
    const results = await Promise.allSettled([verifyEmailOtp(request(), { name:'لاعب', password:'a', challengeId: next.challengeId, code }), verifyEmailOtp(request(), { name:'لاعب', password:'a', challengeId: next.challengeId, code })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    const rows = await harness.pg.query<{attempts:number;consumed_at:number}>('SELECT attempts,consumed_at FROM email_otp_challenges WHERE id=$1', [next.challengeId]);
    expect(rows.rows[0].attempts).toBe(1); expect(rows.rows[0].consumed_at).toBeTruthy();
  });
  it('counts wrong guesses, rejects exhausted codes, and cannot use expired challenges', async () => {
    const email = 'attempts@example.test', next = await challenge(email), code = delivered.get(email)!;
    const wrong = code[0] === '0' ? '1' + code.slice(1) : '0' + code.slice(1);
    for (let i = 0; i < 5; i++) await expect(verifyEmailOtp(request(), { name:'لاعب', password:'a', challengeId: next.challengeId, code: wrong })).rejects.toMatchObject({ status: 400 });
    await expect(verifyEmailOtp(request(), { name:'لاعب', password:'a', challengeId: next.challengeId, code })).rejects.toMatchObject({ status: 400 });
    const expiry = await challenge('expired@example.test');
    await harness.pg.query('UPDATE email_otp_challenges SET created_at=0,expires_at=1 WHERE id=$1', [expiry.challengeId]);
    await expect(verifyEmailOtp(request(), { name:'لاعب', password:'a', challengeId: expiry.challengeId, code: delivered.get('expired@example.test') })).rejects.toMatchObject({ status: 400 });
  });
  it('binds signup verification to the password and name chosen when requesting the code', async () => {
    const next=await challenge('binding@example.test');
    await expect(verifyEmailOtp(request(),{challengeId:next.challengeId,code:delivered.get('binding@example.test'),name:'لاعب',password:'other'})).rejects.toMatchObject({status:400});
    expect((await harness.pg.query('SELECT id FROM player_accounts WHERE email=$1',['binding@example.test'])).rows).toHaveLength(0);
    expect((await verifyEmailOtp(request(),{challengeId:next.challengeId,code:delivered.get('binding@example.test'),name:'لاعب',password:'a'})).status).toBe(200);
  });
  it('lets admin create and manage an unverified player without granting admin authority', async () => {
    const response=await manageUser(adminRequest(ownerCookie,{action:'createUser',name:'لاعب جديد',email:'created@example.test',password:'a',reason:'إضافة لاعب جديد'}));
    expect(response.status).toBe(201); const body=await response.json();
    expect(await adminRoleFor({id:body.accountId,name:'لاعب جديد'})).toBeNull();
    await expect(authenticateEmail(request(),{action:'login',email:'created@example.test',password:'a'})).rejects.toMatchObject({status:403});
    const next=await challenge('created@example.test');
    expect((await verifyEmailOtp(request(),{challengeId:next.challengeId,code:delivered.get('created@example.test'),name:'لاعب',password:'a'})).status).toBe(200);
    expect((await authenticateEmail(request(),{action:'login',email:'created@example.test',password:'a'})).status).toBe(200);
    expect((await manageUser(adminRequest(ownerCookie,{action:'rename',accountId:body.accountId,name:'اسم معدل',reason:'تعديل اسم اللاعب'}))).status).toBe(200);
    expect((await manageUser(adminRequest('',{action:'createUser',name:'لاعب',email:'denied@example.test',password:'a',reason:'غير مسموح'}))).status).toBe(403);
  });
  it('cannot claim the legacy owner through an unverified mailbox and requires authenticated link proof', async () => {
    const email = 'owner-pending@example.test';
    await harness.pg.query('UPDATE player_accounts SET email=$1 WHERE id=$2', [email, harness.ownerId]);
    await expect(challenge(email)).rejects.toMatchObject({status:409});
    expect(await adminRoleFor({id:harness.ownerId,name:'Owner'})).toBe('owner');
    await expect(requestEmailOtp(request(), { email:'new-owner@example.test', purpose:'link-email' })).rejects.toMatchObject({ status:401 });
    await expect(requestEmailOtp(request(ownerCookie), { email:'new-owner@example.test', purpose:'link-email', currentPassword:'wrong' })).rejects.toMatchObject({ status:401 });
    const linked = await challenge('new-owner@example.test', ownerCookie, { purpose:'link-email',currentPassword:'a' });
    const verified = await verifyEmailOtp(request(ownerCookie), { name:'لاعب', password:'a', challengeId:linked.challengeId,code:delivered.get('new-owner@example.test') });
    ownerCookie = verified.headers.get('set-cookie')!.split(';')[0];
    expect((await getPrincipal(request(ownerCookie)))?.id).toBe(harness.ownerId);
    expect((await getPrincipal(request(ownerCookie)))?.emailVerified).toBe(true);
    expect(await isPlatformOwner(request(ownerCookie))).toBe(true);
  });
  it('does not treat editable browser identity headers as a session or administrator', async () => {
    const fake = new Request('https://samra.example/api/account', {headers:{'oai-authenticated-user-id':harness.ownerId,'oai-authenticated-user-email':'owner@example.test'}});
    expect(await getPrincipal(fake)).toBeNull(); expect(await isPlatformAdmin(fake)).toBe(false);
  });
  it('lets the owner save a game name and shows the saved name to players', async () => {
    const read = await getPlatform(new Request('https://samra.example/api/platform',{headers:{cookie:ownerCookie}}));
    const snapshot = await read.json();
    const next = {...snapshot.data,games:snapshot.data.games.map((game:{id:string;title:string})=>game.id==='quiz'?{...game,title:'تحدي عبدالرحمن'}:game)};
    const response = await savePlatform(new Request('https://samra.example/api/platform',{method:'PUT',headers:{cookie:ownerCookie,origin:'https://samra.example','content-type':'application/json'},body:JSON.stringify({data:next,revision:snapshot.revision,mutationId:'game-title-test-01'})}));
    expect(response.status).toBe(200);
    const shown = await (await getPlatform(new Request('https://samra.example/api/platform'))).json();
    expect(shown.data.games.find((game:{id:string})=>game.id==='quiz').title).toBe('تحدي عبدالرحمن');
    const denied = await savePlatform(new Request('https://samra.example/api/platform',{method:'PUT',headers:{origin:'https://samra.example','content-type':'application/json'},body:JSON.stringify({data:next,revision:snapshot.revision})}));
    expect(denied.status).toBe(403);
  });
  it('permits only the real owner to grant/revoke admins and preserves the owner role', async () => {
    await account('new-admin','admin@example.test'); await account('ordinary','ordinary@example.test'); await account('unverified','unverified@example.test',false);
    const grant = await manageUser(adminRequest(ownerCookie, {action:'grantAdmin',accountId:'new-admin',reason:'تفويض إدارة المحتوى'}));
    expect(grant.status).toBe(200);
    const adminCookie = await session('new-admin','b');
    expect(await isPlatformAdmin(request(adminCookie))).toBe(true); expect(await isPlatformOwner(request(adminCookie))).toBe(false);
    expect((await manageUser(adminRequest(adminCookie,{action:'grantAdmin',accountId:'ordinary',reason:'غير مسموح'}))).status).toBe(403);
    expect((await manageUser(adminRequest(ownerCookie,{action:'grantAdmin',accountId:'unverified',reason:'توثيق ناقص'}))).status).toBe(400);
    expect((await manageUser(adminRequest(ownerCookie,{action:'revokeAdmin',accountId:harness.ownerId,reason:'محاولة إلغاء المالك'}))).status).toBe(400);
    const listing = await getUsers(new Request('https://samra.example/api/admin-data?q=admin%40example.test',{headers:{cookie:adminCookie}}));
    expect(listing.status).toBe(200); const snapshot = await listing.json();
    expect(snapshot.canManageAdmins).toBe(false); expect(snapshot.accounts[0].email).toBe('admin@example.test');
    expect((await manageUser(adminRequest(ownerCookie,{action:'revokeAdmin',accountId:'new-admin',reason:'انتهاء التفويض'}))).status).toBe(200);
    expect(await isPlatformAdmin(request(adminCookie))).toBe(false);
  });
  it('marks provider failures as unusable instead of successful sends', async () => {
    fetchMail.mockImplementationOnce(async () => new Response('failed', {status:502}));
    await expect(challenge('provider-failed@example.test')).rejects.toMatchObject({status:503});
    const result = await harness.pg.query<{delivery_status:string;consumed_at:number}>('SELECT delivery_status,consumed_at FROM email_otp_challenges WHERE email=$1',['provider-failed@example.test']);
    expect(result.rows[0].delivery_status).toBe('failed'); expect(result.rows[0].consumed_at).toBeTruthy();
  });
});
