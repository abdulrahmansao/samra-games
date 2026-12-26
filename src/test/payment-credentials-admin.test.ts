// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {digest,passwordHash,type Principal} from '@/lib/accounts';
import {getPaymentAdmin,savePaymentCredentials,savePaymentSettings,verifyPaymentConnection} from '@/server/payment-admin';
import {getGatewayByEnvironment,gatewayReadiness,paymentAvailable} from '@/server/payment-store';
import {resolveGatewayCredentials} from '@/server/payment-credentials';
import {ProviderError,StreamPayClient} from '@/server/streampay-client';
import {GET,POST} from '@/server/api/admin-payments';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
const db=new Database(),org=crypto.randomUUID(),salt='credential-fixture-salt';
const owner:Principal={id:'test-owner',name:'المالك',email:'owner@example.test'};
const player:Principal={id:'credential-player',name:'لاعب',email:'player@example.test'};
const delegated:Principal={id:'credential-admin',name:'أدمن',email:'admin@example.test'};
const values={apiKey:'dashboard_key_fixture',apiSecret:'dashboard_secret_fixture',webhookSecret:'dashboard_webhook_fixture'};
const environmentValues={apiKey:'environment_key_fixture',apiSecret:'environment_secret_fixture',webhookSecret:'environment_webhook_fixture'};
let harness:PostgresHarness,hash:string;
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  hash=await passwordHash('x',salt,1000);
  for(const actor of [player,delegated])await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)')
    .bind(actor.id,actor.name,actor.email,new Date().toISOString(),new Date().toISOString()).run();
  await db.prepare("INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at) VALUES(?,'admin',?,?)").bind(delegated.id,owner.id,Date.now()).run();
},60_000);
beforeEach(async()=>{
  vi.restoreAllMocks();vi.unstubAllEnvs();
  vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','ab'.repeat(32));
  vi.stubEnv('STREAMPAY_LIVE_API_KEY',environmentValues.apiKey);
  vi.stubEnv('STREAMPAY_LIVE_API_SECRET',environmentValues.apiSecret);
  vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET',environmentValues.webhookSecret);
  for(const field of ['API_KEY','API_SECRET','WEBHOOK_SECRET'])vi.stubEnv('STREAMPAY_TEST_'+field,'');
  await harness.pg.exec('TRUNCATE payment_gateway_settings,subscription_audit,auth_limits,player_logins CASCADE;');
  await db.prepare("UPDATE player_accounts SET salt=?,password_hash=?,iterations=1000,status='active',must_change_password=false WHERE id=?").bind(salt,hash,owner.id).run();
  await db.prepare('UPDATE account_admin_roles SET revoked_at=NULL WHERE account_id=?').bind(owner.id).run();
  const now=Date.now();
  await db.prepare(`INSERT INTO payment_gateway_settings(environment,enabled,organization_id,connection_verified_at,method_preferences,updated_at)
    VALUES('live',1,?,?,'{"vatExempt":true}'::jsonb,?)`).bind(org,now,now).run();
  vi.spyOn(StreamPayClient.prototype,'getMe').mockResolvedValue({organizationId:org,name:'Fixture',sandbox:false});
});
afterAll(async()=>{vi.restoreAllMocks();vi.unstubAllEnvs();await harness?.close();});
async function row(){return (await getGatewayByEnvironment('live'))!;}
async function input(patch:Record<string,unknown>={}) {return {environment:'live',revision:Number((await row()).revision),currentPassword:'x',...values,...patch};}
async function save(patch:Record<string,unknown>={}){return savePaymentCredentials(owner,await input(patch));}
async function settings(patch:Record<string,unknown>={}) {
  const gateway=await row();
  return {environment:'live',revision:Number(gateway.revision),enabled:false,branchId:gateway.branch_id,publicOrigin:gateway.public_origin,checkoutTitle:gateway.checkout_title,checkoutDescription:gateway.checkout_description,vatExempt:true,...patch};
}
async function audit(){return (await db.prepare('SELECT action,details FROM subscription_audit ORDER BY created_at').all()).results;}
async function login(actor=owner){
  const token='a'.repeat(64),now=Date.now();
  await db.prepare('INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) VALUES(?,?,?,?)').bind(await digest(token),actor.id,now+600_000,new Date(now).toISOString()).run();
  return token;
}

 describe('owner-managed encrypted credentials against real Postgres',()=>{
  it('rejects players and delegated administrators before provider access or storage changes',async()=>{
    const before=await row();
    for(const actor of [player,delegated])await expect(savePaymentCredentials(actor,await input({canManage:true}))).rejects.toMatchObject({status:403});
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();expect(await row()).toEqual(before);expect(await audit()).toEqual([]);
  });
  it('requires the existing owner password without adding a new minimum length',async()=>{
    await expect(save({currentPassword:'wrong'})).rejects.toMatchObject({status:401});
    await expect(save({currentPassword:''})).rejects.toMatchObject({status:400});
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    await save({currentPassword:'x'});
    expect((await row()).method_preferences.credentials).toBeDefined();
  });
  it('blocks secret writes without the external encryption key while keeping administration readable',async()=>{
    vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','');const before=await row();
    await expect(save()).rejects.toMatchObject({status:503});
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();expect(await row()).toEqual(before);
    expect(await getPaymentAdmin(owner,new URL('https://samra.example/api/admin-payments'))).toMatchObject({credentialStorage:{encryptionReady:false,source:'environment',healthy:true}});
  });
  it('stores only authenticated ciphertext, resets checkout, and never returns secrets in public administration or audit',async()=>{
    expect(await paymentAvailable()).toBe(true);const response=await save(),gateway=await row();
    expect(gateway).toMatchObject({enabled:0,connection_verified_at:null,organization_id:org,revision:2});
    expect(gateway.method_preferences).toMatchObject({vatExempt:true,credentials:{version:1,algorithm:'AES-256-GCM'}});
    expect(await resolveGatewayCredentials(gateway)).toEqual(values);expect(await paymentAvailable()).toBe(false);
    const listed=await getPaymentAdmin(owner,new URL('https://samra.example/api/admin-payments'));
    const delegatedView=await getPaymentAdmin(delegated,new URL('https://samra.example/api/admin-payments'));
    expect(listed).toMatchObject({readiness:{apiKey:true,apiSecret:true,webhookSecret:true},credentialStorage:{source:'dashboard',encryptionReady:true,healthy:true}});
    const stored=JSON.stringify([gateway,await audit(),listed,delegatedView,response]);
    for(const value of Object.values(values))expect(stored).not.toContain(value);
    expect(JSON.stringify(listed)).not.toContain('ciphertext');expect(JSON.stringify(delegatedView)).not.toContain('ciphertext');
    expect(await audit()).toEqual([{action:'paymentCredentials',details:JSON.stringify({environment:'live',changedFields:['apiKey','apiSecret','webhookSecret'],source:'dashboard'})}]);
  });
  it('preserves blank fields and migrates existing environment values into the encrypted record',async()=>{
    await save({apiKey:'',apiSecret:'',webhookSecret:'new_webhook_fixture'});
    expect(await resolveGatewayCredentials(await row())).toEqual({...environmentValues,webhookSecret:'new_webhook_fixture'});
    await save({apiKey:'replacement_key_fixture',apiSecret:'replacement_secret_fixture',webhookSecret:''});
    expect(await resolveGatewayCredentials(await row())).toEqual({apiKey:'replacement_key_fixture',apiSecret:'replacement_secret_fixture',webhookSecret:'new_webhook_fixture'});
    vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET','later_environment_change');
    expect((await resolveGatewayCredentials(await row())).webhookSecret).toBe('new_webhook_fixture');
  });
  it('rejects partial API-pair replacement and empty submissions without touching saved data',async()=>{
    const before=await row();
    for(const patch of [{apiSecret:''},{apiKey:''},{apiKey:'',apiSecret:'',webhookSecret:''}])await expect(save(patch)).rejects.toMatchObject({status:400});
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();expect(await row()).toEqual(before);
  });
  it('allows initial API-pair setup without a webhook but keeps payment disabled',async()=>{
    vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET','');
    await save({webhookSecret:''});
    expect(await gatewayReadiness(await row())).toEqual({apiKey:true,apiSecret:true,webhookSecret:false});
    expect(await paymentAvailable()).toBe(false);
    await verifyPaymentConnection(owner,{environment:'live'});
    await expect(savePaymentSettings(owner,await settings({enabled:true}))).rejects.toMatchObject({status:409});
  });
  it('leaves the working configuration unchanged when replacement keys belong to another merchant or environment',async()=>{
    const before=await row();
    vi.mocked(StreamPayClient.prototype.getMe).mockResolvedValueOnce({organizationId:crypto.randomUUID(),name:'Other',sandbox:false});
    await expect(save()).rejects.toMatchObject({status:409});expect(await row()).toEqual(before);
    vi.mocked(StreamPayClient.prototype.getMe).mockResolvedValueOnce({organizationId:org,name:'Fixture',sandbox:true});
    await expect(save()).rejects.toMatchObject({status:409});expect(await row()).toEqual(before);
    vi.mocked(StreamPayClient.prototype.getMe).mockRejectedValueOnce(new ProviderError('PROVIDER_UNAVAILABLE',502));
    await expect(save()).rejects.toMatchObject({code:'PROVIDER_UNAVAILABLE'});expect(await row()).toEqual(before);expect(await audit()).toEqual([]);
  });
  it('rejects a stale revision and preserves the encrypted record through ordinary settings edits',async()=>{
    const stale=await settings();await save();const encrypted=(await row()).method_preferences.credentials;
    await expect(savePaymentSettings(owner,stale)).rejects.toMatchObject({status:409});
    await savePaymentSettings(owner,await settings({checkoutTitle:'اسم جديد'}));
    expect((await row()).method_preferences.credentials).toEqual(encrypted);
    expect(await resolveGatewayCredentials(await row())).toEqual(values);
    vi.mocked(StreamPayClient.prototype.getMe).mockClear();
    await expect(save({revision:1})).rejects.toMatchObject({status:409});expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
  });
  it('does not overwrite settings that changed during provider verification',async()=>{
    vi.spyOn(Date,'now').mockReturnValue(Date.now()+1000);
    const current=await settings({checkoutTitle:'تعديل متزامن'});
    vi.mocked(StreamPayClient.prototype.getMe).mockImplementationOnce(async()=>{
      await savePaymentSettings(owner,current);return {organizationId:org,name:'Fixture',sandbox:false};
    });
    await expect(save()).rejects.toMatchObject({status:409});
    const gateway=await row();expect(gateway.checkout_title).toBe('تعديل متزامن');expect(gateway.method_preferences.credentials).toBeUndefined();
    expect((await audit()).map(row=>row.action)).toEqual(['paymentSettings']);
  });
  it('rejects a concurrent password change or owner revocation at the final atomic write',async()=>{
    const before=await row();
    vi.mocked(StreamPayClient.prototype.getMe).mockImplementationOnce(async()=>{
      await db.prepare('UPDATE player_accounts SET password_hash=? WHERE id=?').bind('replacement-password-hash',owner.id).run();
      return {organizationId:org,name:'Fixture',sandbox:false};
    });
    await expect(save()).rejects.toMatchObject({status:409});expect(await row()).toEqual(before);expect(await audit()).toEqual([]);
    await db.prepare('UPDATE player_accounts SET password_hash=? WHERE id=?').bind(hash,owner.id).run();
    vi.mocked(StreamPayClient.prototype.getMe).mockImplementationOnce(async()=>{
      await db.prepare('UPDATE account_admin_roles SET revoked_at=? WHERE account_id=?').bind(Date.now(),owner.id).run();
      return {organizationId:org,name:'Fixture',sandbox:false};
    });
    await expect(save()).rejects.toMatchObject({status:409});expect(await row()).toEqual(before);expect(await audit()).toEqual([]);
  });
  it('fails closed on corrupt ciphertext and permits authenticated full replacement recovery',async()=>{
    await save();await db.prepare("UPDATE payment_gateway_settings SET method_preferences=jsonb_set(method_preferences,'{credentials}',?::jsonb)").bind(JSON.stringify({version:1,ciphertext:'broken'})).run();
    expect(await gatewayReadiness(await row())).toEqual({apiKey:false,apiSecret:false,webhookSecret:false});
    const listed=await getPaymentAdmin(owner,new URL('https://samra.example/api/admin-payments'));
    expect(listed).toMatchObject({credentialStorage:{source:'dashboard',healthy:false},readiness:{apiKey:false,apiSecret:false,webhookSecret:false}});
    vi.mocked(StreamPayClient.prototype.getMe).mockClear();
    await expect(save({apiKey:'',apiSecret:''})).rejects.toMatchObject({status:503});expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    await save();expect(await resolveGatewayCredentials(await row())).toEqual(values);
  });
  it('requires explicit full replacement after a master-key change and never restores stale environment keys',async()=>{
    await save();vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','cd'.repeat(32));
    await expect(resolveGatewayCredentials(await row())).rejects.toMatchObject({status:503});
    await expect(save({webhookSecret:''})).rejects.toMatchObject({status:503});
    await save();expect(await resolveGatewayCredentials(await row())).toEqual(values);
  });
  it('enforces same-site authenticated owner access at the actual API boundary',async()=>{
    const body=await input({action:'saveCredentials'}),token=await login();
    const request=(origin:string,cookie?:string)=>new Request('https://samra.example/api/admin-payments',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:'samar_player='+cookie}:{})},body:JSON.stringify(body)});
    expect((await POST(request('https://evil.example',token))).status).toBe(403);
    expect((await POST(request('https://samra.example'))).status).toBe(401);
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    const response=await POST(request('https://samra.example',token));expect(response.status).toBe(200);
    const payload=await response.text();for(const secret of Object.values(values))expect(payload).not.toContain(secret);
    expect((await row()).method_preferences.credentials).toBeDefined();
  });
  it('identifies the deployed payment API on authorized and denied responses without contacting the provider',async()=>{
    const denied=await GET(new Request('https://samra.example/api/admin-payments'));
    expect(denied.status).toBe(403);
    const token=await login();
    const allowed=await GET(new Request('https://samra.example/api/admin-payments',{headers:{Cookie:'samar_player='+token}}));
    expect(allowed.status).toBe(200);
    const crossSite=await POST(new Request('https://samra.example/api/admin-payments',{method:'POST',headers:{Origin:'https://evil.example'},body:'{}'}));
    expect(crossSite.status).toBe(403);
    for(const response of [denied,allowed,crossSite])expect(response.headers.get('X-Samra-Payments-Runtime')).toBe('refunds-20261112.2');
    expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    expect(await audit()).toEqual([]);
  });
  it('rate-limits repeated password guesses before provider calls',async()=>{
    for(let attempt=0;attempt<8;attempt++)await expect(save({currentPassword:'bad'})).rejects.toMatchObject({status:401});
    await expect(save()).rejects.toMatchObject({status:429});expect(StreamPayClient.prototype.getMe).not.toHaveBeenCalled();
    expect((await row()).method_preferences.credentials).toBeUndefined();
  });
});
