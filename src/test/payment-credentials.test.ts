// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {credentialStorageStatus,encryptGatewayCredentials,encryptionConfigured,hasStoredCredentials,resolveGatewayCredentials,type EncryptedGatewayCredentials} from '@/server/payment-credentials';
import {gatewayClient,gatewayReadiness,gatewayWebhookSecret,gatewayUsable,publicSettings,type GatewayRow} from '@/server/payment-store';

const master='17'.repeat(32);
const now=1_795_000_000_000;
const secrets={apiKey:'fixture-api-key',apiSecret:'fixture-api-secret',webhookSecret:'fixture-webhook-secret'};
function gateway():GatewayRow {return {
  id:'11111111-1111-4111-8111-111111111111',provider:'streampay',environment:'live',enabled:1,
  organization_id:'22222222-2222-4222-8222-222222222222',branch_id:null,public_origin:'https://samra.example',checkout_mode:'hosted',
  checkout_title:'ألعاب سمرة',checkout_description:'اختبار',method_preferences:{vatExempt:true},connection_verified_at:now,
  apple_pay_verified_at:null,revision:1,updated_by:null,updated_at:now,
};}
async function stored():Promise<GatewayRow> {const row=gateway();row.method_preferences.credentials=await encryptGatewayCredentials(row,secrets,now);return row;}
function replaceByte(encoded:string):string {const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));bytes[0]^=1;return btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join(''));}
beforeEach(()=>{
  vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY',master);
  for(const environment of ['LIVE','TEST'])for(const field of ['API_KEY','API_SECRET','WEBHOOK_SECRET'])vi.stubEnv(`STREAMPAY_${environment}_${field}`,'');
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe('encrypted owner-managed payment credentials',()=>{
  it('round-trips all credentials without storing plaintext and uses a fresh random IV on every save',async()=>{
    const row=gateway(),first=await encryptGatewayCredentials(row,secrets,now),second=await encryptGatewayCredentials(row,secrets,now);
    expect(first).toMatchObject({version:1,algorithm:'AES-256-GCM',savedAt:now});
    expect(atob(first.iv)).toHaveLength(12);
    expect(first.iv).not.toBe(second.iv);expect(first.ciphertext).not.toBe(second.ciphertext);
    for(const secret of Object.values(secrets))expect(JSON.stringify(first)).not.toContain(secret);
    row.method_preferences.credentials=first;
    expect(await resolveGatewayCredentials(row)).toEqual(secrets);
  });
  it('supports saving the API pair before adding a webhook secret',async()=>{
    const row=gateway(),pair={apiKey:secrets.apiKey,apiSecret:secrets.apiSecret};
    row.method_preferences.credentials=await encryptGatewayCredentials(row,pair,now);
    expect(await resolveGatewayCredentials(row)).toEqual(pair);
    expect(await gatewayReadiness(row)).toEqual({apiKey:true,apiSecret:true,webhookSecret:false});
    expect(await gatewayUsable(row)).toBe(false);
    await expect(gatewayWebhookSecret(row)).rejects.toMatchObject({status:503});
  });
  it.each(['iv','ciphertext'] as const)('authenticates modified %s bytes',async field=>{
    const row=await stored(),saved=row.method_preferences.credentials as EncryptedGatewayCredentials;
    row.method_preferences.credentials={...saved,[field]:replaceByte(saved[field])};
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
  });
  it.each([
    {id:'33333333-3333-4333-8333-333333333333'},
    {environment:'test'},
    {provider:'another'},
  ])('binds ciphertext to the gateway context %j',async change=>{
    const row=await stored();Object.assign(row,change);
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
  });
  it('authenticates saved metadata rather than trusting a rewritten timestamp',async()=>{
    const row=await stored();(row.method_preferences.credentials as EncryptedGatewayCredentials).savedAt++;
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
  });
  it('rejects a wrong master key and never falls back to configured environment credentials',async()=>{
    const row=await stored();vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','27'.repeat(32));
    vi.stubEnv('STREAMPAY_LIVE_API_KEY','legacy-key');vi.stubEnv('STREAMPAY_LIVE_API_SECRET','legacy-secret');vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET','legacy-webhook');
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
    expect(await gatewayReadiness(row)).toEqual({apiKey:false,apiSecret:false,webhookSecret:false});
    expect(await gatewayUsable(row)).toBe(false);
    expect(await credentialStorageStatus(row)).toEqual({source:'dashboard',encryptionReady:true,healthy:false,savedAt:null});
    const request=vi.fn();vi.stubGlobal('fetch',request);
    await expect(gatewayClient(row)).rejects.toMatchObject({status:503});
    await expect(gatewayWebhookSecret(row)).rejects.toMatchObject({status:503});
    expect(request).not.toHaveBeenCalled();
  });
  it('fails closed if the master key is removed after dashboard credentials are stored',async()=>{
    const row=await stored();vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','');
    expect(encryptionConfigured()).toBe(false);
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
    expect(await credentialStorageStatus(row)).toEqual({source:'dashboard',encryptionReady:false,healthy:false,savedAt:null});
  });
  it.each([undefined,null,{},[],{version:2},'plaintext-api-secret'])('presence of a malformed credential slot cannot restore legacy credentials: %j',async value=>{
    const row=gateway();row.method_preferences.credentials=value;
    vi.stubEnv('STREAMPAY_LIVE_API_KEY','legacy-key');vi.stubEnv('STREAMPAY_LIVE_API_SECRET','legacy-secret');
    expect(hasStoredCredentials(row)).toBe(true);
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
    expect((await credentialStorageStatus(row)).source).toBe('dashboard');
  });
  it.each([
    {version:2}, {algorithm:'AES-CBC'}, {extra:'unexpected'}, {savedAt:0}, {savedAt:1.5},
    {iv:'a'.repeat(500)}, {iv:'!'.repeat(16)}, {ciphertext:'a'.repeat(20_000)}, {ciphertext:'AA=='},
  ])('rejects unsupported, malformed or oversized envelopes %j',async change=>{
    const row=await stored();Object.assign(row.method_preferences.credentials as object,change);
    await expect(resolveGatewayCredentials(row)).rejects.toMatchObject({status:503});
  });
  it('uses legacy environment keys only when no encrypted slot exists, without requiring a master key',async()=>{
    const row=gateway();vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY','');
    vi.stubEnv('STREAMPAY_LIVE_API_KEY',secrets.apiKey);vi.stubEnv('STREAMPAY_LIVE_API_SECRET',secrets.apiSecret);vi.stubEnv('STREAMPAY_LIVE_WEBHOOK_SECRET',secrets.webhookSecret);
    vi.stubEnv('STREAMPAY_TEST_API_KEY','test-key');vi.stubEnv('STREAMPAY_TEST_API_SECRET','test-secret');
    expect(await resolveGatewayCredentials(row)).toEqual(secrets);
    expect(await credentialStorageStatus(row)).toEqual({source:'environment',encryptionReady:false,healthy:true,savedAt:null});
    expect(await gatewayUsable(row)).toBe(true);
    expect(await resolveGatewayCredentials({...row,environment:'test'})).toMatchObject({apiKey:'test-key',apiSecret:'test-secret'});
  });
  it('returns only safe state metadata and public settings for a healthy encrypted record',async()=>{
    const row=await stored(),status=await credentialStorageStatus(row);
    expect(status).toEqual({source:'dashboard',encryptionReady:true,healthy:true,savedAt:now});
    const serialized=JSON.stringify({status,settings:publicSettings(row),readiness:await gatewayReadiness(row)});
    for(const secret of Object.values(secrets))expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain(master);expect(serialized).not.toContain('ciphertext');expect(serialized).not.toContain('"iv"');
    expect(await gatewayWebhookSecret(row)).toBe(secrets.webhookSecret);
  });
  it('reports an unconfigured gateway without exposing environment values',async()=>{
    expect(await credentialStorageStatus(gateway())).toEqual({source:'none',encryptionReady:true,healthy:true,savedAt:null});
    expect(await gatewayReadiness(gateway())).toEqual({apiKey:false,apiSecret:false,webhookSecret:false});
  });
  it.each(['','1'.repeat(63),'1'.repeat(65),'g'.repeat(64),' '+master,master+'\n'])('requires exactly 32 bytes represented by 64 hex characters',async value=>{
    vi.stubEnv('SAMRA_PAYMENTS_ENCRYPTION_KEY',value);expect(encryptionConfigured()).toBe(false);
    await expect(encryptGatewayCredentials(gateway(),secrets)).rejects.toMatchObject({status:503});
  });
  it.each([
    {apiKey:'',apiSecret:'secret'}, {apiKey:'key'}, {apiKey:'key',apiSecret:''},
    {apiKey:'key:secret',apiSecret:'secret'}, {apiKey:'key',apiSecret:' secret'},
    {apiKey:'key',apiSecret:'secret\nvalue'}, {apiKey:'key',apiSecret:'secret',webhookSecret:''},
    {apiKey:'key',apiSecret:'secret',webhookSecret:'x'.repeat(4097)}, {apiKey:'x'.repeat(2049),apiSecret:'secret'},
  ])('rejects incomplete or malformed input %j',async input=>{
    await expect(encryptGatewayCredentials(gateway(),input)).rejects.toMatchObject({status:400});
  });
});
