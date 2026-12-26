// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {getRoomScreen,manageRoomScreen,moveGameRoom,pairRoomScreen} from '@/lib/rooms';
import {GET,POST} from '@/server/api/screen';

const bridge = vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const host={id:'test-owner',name:'Owner fixture'};
const room='123456';
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
},60_000);
beforeEach(async()=>{
  await harness.pg.exec('DELETE FROM game_rooms; DELETE FROM auth_limits;');
  const state={game:'crime',phase:'night',title:'جلسة اختبار',round:1,deadline:null,
    players:[{id:'alice',name:'لاعب أول'},{id:'bob',name:'لاعب ثان'}],eliminated:[],
    roles:{alice:'PRIVATE_MAFIA_ROLE',bob:'PRIVATE_DETECTIVE_ROLE'},
    nightActions:{alice:'PRIVATE_TARGET'},investigations:{bob:['PRIVATE_INVESTIGATION']},
    announcement:'',options:{},ballots:{},acknowledged:[]};
  await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at)
    VALUES ($1,'crime',$2,$3,$4,$5,$6,$6)`,[room,host.id,state.title,JSON.stringify(state),JSON.stringify({_host:{accountId:host.id,hash:'fixture',seen:[]}}),'2026-01-01T00:00:00.000Z']);
});
afterAll(async()=>{await harness?.close();});

describe('screen pairing and public projection over actual Postgres',()=>{
  it('rejects room-code-only access and prevents non-host pairing management',async()=>{
    await expect(getRoomScreen(null,room,null)).rejects.toMatchObject({status:403});
    await expect(manageRoomScreen({id:'stranger',name:'Stranger'},room,'issue')).rejects.toMatchObject({status:403});
    const view=await getRoomScreen(host,room,null);
    expect(view.title).toBe('جلسة اختبار');
    expect(JSON.stringify(view)).not.toContain('PRIVATE_');
    expect(view).not.toHaveProperty('roles');
    expect(view).not.toHaveProperty('_display');
  });

  it('allows only one consumer of a pair code and never turns a display token into a player seat',async()=>{
    const issued=await manageRoomScreen(host,room,'issue');
    expect('pairCode' in issued).toBe(true);
    const attempts=await Promise.allSettled([
      pairRoomScreen(room,(issued as {pairCode:string}).pairCode),
      pairRoomScreen(room,(issued as {pairCode:string}).pairCode),
    ]);
    expect(attempts.filter(result=>result.status==='fulfilled')).toHaveLength(1);
    const paired=attempts.find(result=>result.status==='fulfilled') as PromiseFulfilledResult<{token:string}>;
    const view=await getRoomScreen(null,room,paired.value.token);
    expect(JSON.stringify(view)).not.toContain('PRIVATE_');
    await expect(moveGameRoom(null,paired.value.token,{code:room,mutationId:'display-action-attempt',action:'advance',turnKey:'night:1::::'}))
      .rejects.toMatchObject({status:403});
    const seats=await harness.pg.query<{seats_json:string}>('SELECT seats_json FROM game_rooms WHERE code=$1',[room]);
    expect(Object.keys(JSON.parse(seats.rows[0].seats_json))).toEqual(['_host']);
  });

  it('revokes old screen tokens immediately on rotation and explicit stop',async()=>{
    const first=await manageRoomScreen(host,room,'issue') as {pairCode:string};
    const paired=await pairRoomScreen(room,first.pairCode);
    await manageRoomScreen(host,room,'issue');
    await expect(getRoomScreen(null,room,paired.token)).rejects.toMatchObject({status:403});
    const second=await manageRoomScreen(host,room,'issue') as {pairCode:string};
    const next=await pairRoomScreen(room,second.pairCode);
    await expect(getRoomScreen(null,room,next.token)).resolves.toHaveProperty('kind','crime');
    await manageRoomScreen(host,room,'revoke');
    await expect(getRoomScreen(null,room,next.token)).rejects.toMatchObject({status:403});
  });

  it('preserves a screen paired after an earlier status check until replacement is explicit',async()=>{
    expect(await manageRoomScreen(host,room,'status')).toMatchObject({active:false});
    const first=await manageRoomScreen(host,room,'issue',false) as {pairCode:string};
    const paired=await pairRoomScreen(room,first.pairCode);
    await expect(manageRoomScreen(host,room,'issue',false)).rejects.toMatchObject({status:409});
    await expect(getRoomScreen(null,room,paired.token)).resolves.toHaveProperty('kind','crime');
    await manageRoomScreen(host,room,'issue',true);
    await expect(getRoomScreen(null,room,paired.token)).rejects.toMatchObject({status:403});
  });

  it('keeps the token in a secure HttpOnly cookie, never in the pairing response or view',async()=>{
    const issued=await manageRoomScreen(host,room,'issue') as {pairCode:string};
    const request=new Request('https://games.example.test/api/screen',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://games.example.test'},body:JSON.stringify({op:'pair',code:room,pairCode:issued.pairCode})});
    const paired=await POST(request);
    expect(paired.status).toBe(200);
    const body=await paired.json();
    expect(body).toMatchObject({paired:true});expect(body).not.toHaveProperty('token');
    const cookie=paired.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Strict');expect(cookie).toContain('Path=/api/screen');
    const response=await GET(new Request('https://games.example.test/api/screen?code='+room,{headers:{Cookie:cookie.split(';')[0]}}));
    expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');
    const view=await response.json();
    expect(JSON.stringify(view)).not.toContain('PRIVATE_');
    expect(JSON.stringify(view)).not.toContain(cookie.split('=')[1].split(';')[0]);
    const crossOrigin=await POST(new Request('https://games.example.test/api/screen',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://other.example.test'},body:JSON.stringify({op:'pair',code:room,pairCode:issued.pairCode})}));
    expect(crossOrigin.status).toBe(403);
  });
  it('returns 304 only for an unchanged authorized screen and rechecks revocation first',async()=>{
    const issued=await manageRoomScreen(host,room,'issue') as {pairCode:string};
    const paired=await pairRoomScreen(room,issued.pairCode),cookie='samra_screen_'+room+'='+paired.token;
    const first=await GET(new Request('https://games.example.test/api/screen?code='+room,{headers:{Cookie:cookie}}));
    const tag=first.headers.get('etag')!;expect(tag).toMatch(/^"screen-[a-f0-9]{64}"$/);
    expect((await first.json()).pollTag).toBe(tag);
    const request=()=>new Request('https://games.example.test/api/screen?code='+room,{headers:{Cookie:cookie,'If-None-Match':tag}});
    const unchanged=await GET(request());expect(unchanged.status).toBe(304);expect(await unchanged.text()).toBe('');
    await manageRoomScreen(host,room,'revoke');
    expect((await GET(request())).status).toBe(403);
  });
});
