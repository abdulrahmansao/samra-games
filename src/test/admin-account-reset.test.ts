// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPostgresHarness, type PostgresHarness } from './postgres-harness';
import { digest, getPrincipal, PBKDF2_ITERATIONS, passwordHash, updateAccount } from '@/lib/accounts';
import { authenticateEmail } from '@/lib/email-auth';
import { GET as getUsers, POST as manageUser } from '@/server/api/admin-data';
import { GET as getCatalog } from '@/server/api/platform';
import { GET as getSubscriptions } from '@/server/api/subscriptions';
const bridge = vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness, ownerCookie:string, adminCookie:string;
const req=(cookie='',body?:unknown)=>new Request('https://samra.example/api/admin-data',{method:body?'POST':'GET',headers:{cookie,origin:'https://samra.example','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
function cookie(response:Response) { const value=response.headers.get('set-cookie'); if(!value) throw new Error('Missing session cookie'); return value.split(';')[0]; }
async function session(id:string,marker:string) {
  const token=marker.repeat(64); await harness.pg.query('INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) VALUES($1,$2,$3,$4)',[await digest(token),id,Date.now()+3600000,new Date().toISOString()]); return 'samar_player='+token;
}
async function player(id:string,email:string) {
 const salt='test-salt',now=new Date().toISOString();
 await harness.pg.query('INSERT INTO player_accounts(id,name,email,email_verified_at,salt,password_hash,iterations,created_at,last_login_at) VALUES($1,$2,$3,$4,$5,$6,$7,$4,$4)',[id,'لاعب',email,now,salt,await passwordHash('old',salt,PBKDF2_ITERATIONS),PBKDF2_ITERATIONS]);
}
beforeAll(async()=>{
 harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);vi.stubEnv('RESEND_API_KEY','');
 ownerCookie=await session(harness.ownerId,'a');await player('delegate','delegate@example.test');
 await harness.pg.query("INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at) VALUES($1,'admin',$2,$3)",['delegate',harness.ownerId,Date.now()]);
 adminCookie=await session('delegate','b');await player('member','member@example.test');await player('other','other@example.test');
},60000);
afterAll(async()=>{vi.unstubAllEnvs();await harness?.close();});
describe('admin account editing and temporary passwords',()=>{
 it('lets an admin edit email, phone, name and private notes without changing the account ID',async()=>{
  const oldCookie=await session('member','c');
  const response=await manageUser(req(adminCookie,{action:'editDetails',accountId:'member',name:'اسم جديد',email:'changed@example.test',phone:'+966500000777',adminNotes:'ملاحظة خاصة',reason:'تحديث بيانات اللاعب'}));
  expect(response.status).toBe(200);
  const result=await harness.pg.query<{id:string;name:string;email:string;phone:string;email_verified_at:null;admin_notes:string}>('SELECT id,name,email,phone,email_verified_at,admin_notes FROM player_accounts WHERE id=$1',['member']);
  expect(result.rows[0]).toMatchObject({id:'member',name:'اسم جديد',email:'changed@example.test',phone:'+966500000777',email_verified_at:null,admin_notes:'ملاحظة خاصة'});
  expect(await getPrincipal(req(oldCookie))).toBeNull();
  const login=await authenticateEmail(req(),{action:'login',email:'changed@example.test',password:'old'});
  const publicView=await (await getCatalog(req(cookie(login)))).json();
  expect(JSON.stringify(publicView)).not.toContain('ملاحظة خاصة');
  const listing=await (await getUsers(new Request('https://samra.example/api/admin-data?accountId=member',{headers:{cookie:adminCookie}}))).json();
  expect(listing.accounts[0].adminNotes).toBe('ملاحظة خاصة');
 });
 it('rejects duplicate email and phone atomically',async()=>{
  const duplicate=await manageUser(req(adminCookie,{action:'editDetails',accountId:'other',name:'آخر',email:'changed@example.test',phone:'',adminNotes:'',reason:'تحديث بيانات'}));
  expect(duplicate.status).toBe(409);
  const phone=await manageUser(req(adminCookie,{action:'editDetails',accountId:'other',name:'آخر',email:'other@example.test',phone:'+966500000777',adminNotes:'',reason:'تحديث بيانات'}));
  expect(phone.status).toBe(409);
  const result=await harness.pg.query<{name:string;email:string}>('SELECT name,email FROM player_accounts WHERE id=$1',['other']);
  expect(result.rows[0]).toEqual({name:'لاعب',email:'other@example.test'});
 });
 it('blocks ordinary callers and delegated admins from editing/resetting owner or admin accounts',async()=>{
  for(const action of ['editDetails','resetPassword']) {
   expect((await manageUser(req('',{action,accountId:'member',name:'لاعب',email:'changed@example.test',reason:'محاولة غير مسموحة'}))).status).toBe(403);
   expect((await manageUser(req(adminCookie,{action,accountId:harness.ownerId,name:'مالك',email:'owner@example.test',reason:'محاولة غير مسموحة'}))).status).toBe(400);
   expect((await manageUser(req(adminCookie,{action,accountId:'delegate',name:'أدمن',email:'delegate@example.test',reason:'محاولة غير مسموحة'}))).status).toBe(400);
  }
 });
 it('resets to a random temporary password and forces replacement before account activity',async()=>{
  const previous=await session('other','d');
  const response=await manageUser(req(adminCookie,{action:'resetPassword',accountId:'other',reason:'طلب اللاعب إعادة التعيين'}));
  expect(response.status).toBe(200);
  const body=await response.json() as {temporaryPassword:string};
  expect(body.temporaryPassword).toMatch(/^[0-9a-f]{24}$/);
  expect(await getPrincipal(req(previous))).toBeNull();
  await expect(authenticateEmail(req(),{action:'login',email:'other@example.test',password:'old'})).rejects.toMatchObject({status:401});
  const login=await authenticateEmail(req(),{action:'login',email:'other@example.test',password:body.temporaryPassword});
  const loginBody=await login.json();expect(loginBody.user.mustChangePassword).toBe(true);
  const temporaryCookie=cookie(login);
  await expect(getPrincipal(req(temporaryCookie))).rejects.toMatchObject({status:428});
  expect((await getSubscriptions(req(temporaryCookie))).status).toBe(428);
  await expect(updateAccount(req(temporaryCookie),{action:'profile',name:'تجاوز'})).rejects.toMatchObject({status:428});
  await expect(updateAccount(req(temporaryCookie),{action:'password',currentPassword:body.temporaryPassword,newPassword:body.temporaryPassword})).rejects.toMatchObject({status:400});
  await expect(updateAccount(req(temporaryCookie),{action:'password',currentPassword:'wrong',newPassword:'a'})).rejects.toMatchObject({status:401});
  const changed=await updateAccount(req(temporaryCookie),{action:'password',currentPassword:body.temporaryPassword,newPassword:'a'});
  expect(changed.status).toBe(200);expect((await getPrincipal(req(cookie(changed))))?.mustChangePassword).toBe(false);
  expect(await getPrincipal(req(temporaryCookie))).toBeNull();
  expect((await authenticateEmail(req(),{action:'login',email:'other@example.test',password:'a'})).status).toBe(200);
  await expect(authenticateEmail(req(),{action:'login',email:'other@example.test',password:body.temporaryPassword})).rejects.toMatchObject({status:401});
  const stored=await harness.pg.query<{password_hash:string;must_change_password:boolean}>('SELECT password_hash,must_change_password FROM player_accounts WHERE id=$1',['other']);
  expect(stored.rows[0].password_hash).not.toBe(body.temporaryPassword);expect(stored.rows[0].must_change_password).toBe(false);
  const audit=await harness.pg.query('SELECT action,reason FROM account_events WHERE account_id=$1',['other']);
  expect(JSON.stringify(audit.rows)).not.toContain(body.temporaryPassword);
 });
});