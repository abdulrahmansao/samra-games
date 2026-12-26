// @vitest-environment node
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {digest} from '@/lib/accounts';
import {readPlatform} from '@/lib/store';
import {MAX_AUDIO_BYTES,MAX_AUDIO_SECONDS} from '@/lib/audio-catalog';
import {assertAudioAssetsExist,validateMp3} from '@/server/audio-assets';
import {GET,POST} from '@/server/api/audio';
import {POST as savePlatform,GET as getPlatform} from '@/server/api/platform';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness,ownerCookie:string,adminCookie:string,playerCookie:string,assetId:string;
function mp3(){const bytes=new Uint8Array(417*3);for(let i=0;i<3;i++)bytes.set([255,251,144,0],i*417);return bytes;}
function upload(cookie:string,bytes:Uint8Array=mp3(),extra:Record<string,string>={}){
  return new Request('https://samra.example/api/audio',{method:'POST',headers:{cookie,origin:'https://samra.example','content-type':'audio/mpeg',...extra},body:new Uint8Array(bytes)});
}
function get(id=assetId,headers:Record<string,string>={}){return new Request('https://samra.example/api/audio?id='+encodeURIComponent(id),{headers});}
async function session(id:string,marker:string){
  const token=marker.repeat(64);await harness.pg.query('INSERT INTO player_logins(token_hash,account_id,expires_at,created_at) VALUES($1,$2,$3,$4)',[await digest(token),id,Date.now()+3600000,new Date().toISOString()]);return 'samar_player='+token;
}
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  const now=new Date().toISOString();
  for(const id of ['audio-admin','audio-player'])await harness.pg.query('INSERT INTO player_accounts(id,name,email,salt,password_hash,iterations,created_at,last_login_at) VALUES($1,$2,$3,$4,$5,$6,$7,$7)',[id,id,id+'@example.test','fixture-salt','fixture-hash',1,now]);
  await harness.pg.query("INSERT INTO account_admin_roles(account_id,role,granted_by,granted_at) VALUES($1,'admin',$2,$3)",['audio-admin',harness.ownerId,Date.now()]);
  ownerCookie=await session(harness.ownerId,'a');adminCookie=await session('audio-admin','b');playerCookie=await session('audio-player','c');
  await readPlatform();
},60000);
afterAll(async()=>{await harness?.close();});

describe('persisted admin MP3 assets',()=>{
  it('blocks anonymous/player uploads, foreign origins and restricted admins',async()=>{
    expect((await POST(upload(''))).status).toBe(403);
    expect((await POST(upload(playerCookie))).status).toBe(403);
    expect((await POST(upload(ownerCookie,mp3(),{origin:'https://other.example'}))).status).toBe(403);
    await harness.pg.query('UPDATE player_accounts SET must_change_password=true WHERE id=$1',['audio-admin']);
    expect((await POST(upload(adminCookie))).status).toBe(428);
    await harness.pg.query('UPDATE player_accounts SET must_change_password=false WHERE id=$1',['audio-admin']);
  });
  it('validates binary MP3 frames and the byte ceiling independently of filename',async()=>{
    expect((await POST(upload(ownerCookie,new TextEncoder().encode('<script>alert(1)</script>')))).status).toBe(415);
    expect((await POST(upload(ownerCookie,mp3(),{'content-type':'image/png'}))).status).toBe(415);
    expect((await POST(upload(ownerCookie,mp3(),{'content-length':String(MAX_AUDIO_BYTES+1)}))).status).toBe(413);
    expect((await POST(upload(ownerCookie,new Uint8Array(MAX_AUDIO_BYTES+1)))).status).toBe(413);
    const disguised=new Uint8Array(40);disguised.set([73,68,51,4,0,0,0,0,0,0]);
    expect(()=>validateMp3(disguised)).toThrow();
    expect(()=>validateMp3(mp3().slice(0,420))).toThrow();
    const tagged=new Uint8Array(mp3().length+10);tagged.set([73,68,51,4,0,0,0,0,0,0]);tagged.set(mp3(),10);
    expect(()=>validateMp3(tagged)).not.toThrow();
  });
  it('rejects long low-bitrate recordings even when their encoded size is small',async()=>{
    // MPEG2.5 Layer III, 8kbps / 8kHz: each 72-byte frame carries 576 samples.
    const frameCount=Math.round(MAX_AUDIO_SECONDS/(576/8000));
    const bytes=new Uint8Array((frameCount+1)*72);for(let i=0;i<=frameCount;i++)bytes.set([255,227,24,0],i*72);
    expect(bytes.length).toBeLessThan(MAX_AUDIO_BYTES);
    expect(()=>validateMp3(bytes.slice(0,frameCount*72))).not.toThrow();
    const response=await POST(upload(ownerCookie,bytes));expect(response.status).toBe(413);expect((await response.json()).error).toContain('٩٠ ثانية');
  });
  it('persists immutable assets for owner/delegated admin without changing platform main',async()=>{
    const mainBefore=await harness.pg.query('SELECT document,revision,updated_at FROM platform WHERE id=$1',['main']);
    const first=await POST(upload(ownerCookie));expect(first.status).toBe(201);
    const result=await first.json();assetId=result.assetId;expect(assetId).toMatch(/^[a-f0-9]{64}$/);expect(result.bytes).toBe(mp3().length);
    const repeat=await POST(upload(adminCookie));expect(repeat.status).toBe(201);expect(await repeat.json()).toEqual(result);
    expect((await harness.pg.query('SELECT id FROM platform WHERE id=$1',['audio:'+assetId])).rows).toHaveLength(1);
    expect((await harness.pg.query('SELECT document,revision,updated_at FROM platform WHERE id=$1',['main'])).rows).toEqual(mainBefore.rows);
    const full=await GET(get());expect(full.status).toBe(200);expect(new Uint8Array(await full.arrayBuffer())).toEqual(mp3());
    expect(full.headers.get('content-type')).toBe('audio/mpeg');expect(full.headers.get('x-content-type-options')).toBe('nosniff');expect(full.headers.get('cache-control')).toContain('immutable');
  });
  it('supports seek ranges and rejects malformed/unsatisfiable ranges',async()=>{
    const partial=await GET(get(assetId,{range:'bytes=10-39'}));expect(partial.status).toBe(206);expect(partial.headers.get('content-range')).toBe('bytes 10-39/'+mp3().length);expect((await partial.arrayBuffer()).byteLength).toBe(30);
    const suffix=await GET(get(assetId,{range:'bytes=-10'}));expect(suffix.status).toBe(206);expect((await suffix.arrayBuffer()).byteLength).toBe(10);
    for(const range of ['bytes=99999-','bytes=9-2','bytes=-0','bytes=0-1,5-8','bytes=-'])expect((await GET(get(assetId,{range}))).status).toBe(416);
    expect((await GET(get(assetId,{'if-none-match':'"'+assetId+'"'}))).status).toBe(304);
    expect((await GET(get(assetId,{range:'bytes=0-1','if-range':'"old"'}))).status).toBe(200);
  });
  it('cannot read arbitrary platform rows and rejects references to absent assets',async()=>{
    expect((await GET(get('main'))).status).toBe(400);expect((await GET(get('f'.repeat(64)))).status).toBe(404);
    await expect(assertAudioAssetsExist({'global.finish':{assetId,enabled:true,volume:70}})).resolves.toBeUndefined();
    await expect(assertAudioAssetsExist({'global.finish':{assetId:'f'.repeat(64),enabled:true,volume:70}})).rejects.toMatchObject({status:400});
    await expect(assertAudioAssetsExist({'global.finish':{assetId:'main',enabled:true,volume:70}})).rejects.toMatchObject({status:400});
  });
  it('saves audio settings through the revisioned admin pipeline and rejects missing uploads',async()=>{
    const current=await readPlatform();
    const makeRequest=(id:string,revision:number)=>new Request('https://samra.example/api/platform',{method:'POST',headers:{cookie:adminCookie,origin:'https://samra.example','content-type':'application/json'},body:JSON.stringify({revision,mutationId:'audio-settings-save-'+id.slice(0,12),patch:{settings:{...current.data.settings,audioLibrary:{'global.finish':{assetId:id,enabled:true,volume:65,script:'مبروك للفائزين!'}}}}})});
    expect((await savePlatform(makeRequest('f'.repeat(64),current.revision))).status).toBe(400);
    const response=await savePlatform(makeRequest(assetId,current.revision));expect(response.status).toBe(200);
    const stored=await readPlatform();expect(stored.revision).toBe(current.revision+1);expect(stored.data.settings.audioLibrary?.['global.finish']).toEqual({assetId,enabled:true,volume:65,script:'مبروك للفائزين!'});
    const publicResponse=await getPlatform(new Request('https://samra.example/api/platform?scope=player'));
    const payload=await publicResponse.json();expect(payload.data.settings.audioLibrary['global.finish']).toEqual({assetId,enabled:true,volume:65});expect(JSON.stringify(payload)).not.toContain('samra-audio-v1');
    expect((await savePlatform(makeRequest(assetId,current.revision))).status).toBe(200);
  });
});
