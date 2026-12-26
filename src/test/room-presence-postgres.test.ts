// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {GET,POST} from '@/server/api/rooms';
import {getGameRoom} from '@/lib/rooms';
import {initializeTeamQuiz} from '@/lib/quiz-room';
import {seedData} from '@/lib/seed';
import {claimGuestRoom} from '@/lib/room-claim';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const code='785412',key='a'.repeat(64),host={id:'test-owner',name:'Owner fixture'};
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);},60_000);
beforeEach(async()=>{
  await harness.pg.exec('DELETE FROM game_rooms; DELETE FROM room_presence; DELETE FROM auth_limits;');
  const state=initializeTeamQuiz(seedData.games.find(g=>g.engine==='quiz')!,{mode:'phone'},seedData);
  await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at)
    VALUES($1,'quiz',$2,$3,$4,$5,$6,$6)`,[code,host.id,state.title,JSON.stringify(state),JSON.stringify({_host:{accountId:host.id,hash:'fixture',seen:[]}}),'2026-01-01T00:00:00.000Z']);
});
afterAll(async()=>{await harness?.close();});
function read(seat=key,tag?:string){return GET(new Request('https://samra.example/api/rooms?code='+code,{headers:{'X-Samar-Seat':seat,'X-Samar-Presence':'1',...(tag?{'If-None-Match':tag}:{})}}));}

describe('quiz guest connection and heartbeat over real Postgres',()=>{
 it('joins, reads, reconnects and updates presence without a storage error',async()=>{
   const request=()=>POST(new Request('https://samra.example/api/rooms',{method:'POST',headers:{Origin:'https://samra.example','Content-Type':'application/json'},body:JSON.stringify({op:'join',code,name:'لاعب التجربة',deviceKey:key})}));
   const joined=await request();expect(joined.status).toBe(200);
   const seat=await joined.json();
   const first=await read();expect(first.status).toBe(200);
   const snapshot=await first.json();expect(snapshot.playerId).toBe(seat.playerId);
   const repeated=await read(key,snapshot.pollTag);expect(repeated.status).toBe(304);
   await harness.pg.query('UPDATE game_rooms SET revision=revision+1 WHERE code=$1',[code]);
   bridge.rpc.mockClear();
   const changed=await GET(new Request('https://samra.example/api/rooms?code='+code,{headers:{'X-Samar-Seat':key,'If-None-Match':snapshot.pollTag}}));
   expect(changed.status).toBe(200);expect((await changed.json()).revision).toBe(snapshot.revision+1);
   expect(bridge.rpc).toHaveBeenCalledTimes(1);
   const resumed=await request();expect(resumed.status).toBe(200);expect((await resumed.json()).playerId).toBe(seat.playerId);
   const presence=await harness.pg.query<{last_seen:number}>('SELECT last_seen FROM room_presence WHERE code=$1 AND player_id=$2',[code,seat.playerId]);
   expect(Number(presence.rows[0].last_seen)).toBeGreaterThan(Date.now()-5000);
   const hostView=await getGameRoom(host,code,null,true);
   expect(hostView.view.players).toHaveLength(1);expect(hostView.view.players[0].connected).toBe(true);
 });
 it('still checks the seat before returning an unchanged response or recording presence',async()=>{
   const hostView=await getGameRoom(host,code,null,false);
   const denied=await read('b'.repeat(64),hostView.pollTag);
   expect(denied.status).toBe(403);
   expect((await harness.pg.query('SELECT * FROM room_presence')).rows).toHaveLength(0);
 });
 it('links a guest and its archived result using Postgres without granting another account the seat',async()=>{
   const joined=await POST(new Request('https://samra.example/api/rooms',{method:'POST',headers:{Origin:'https://samra.example','Content-Type':'application/json'},body:JSON.stringify({op:'join',code,name:'ضيف مسجل',deviceKey:key})}));
   expect(joined.status).toBe(200);const seat=await joined.json();
   await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at,archive_of)
     SELECT '785413',kind,host_id,title,state_json,seats_json,created_at,updated_at,code FROM game_rooms WHERE code=$1`,[code]);
   const member={id:'registered-player',name:'ضيف مسجل'};
   const linked=await claimGuestRoom(member,code,key);
   expect(linked.linkedRooms.sort()).toEqual([code,'785413']);
   expect((await getGameRoom(member,code,null)).playerId).toBe(seat.playerId);
   await expect(getGameRoom(null,code,key)).rejects.toMatchObject({status:403});
   await expect(claimGuestRoom({id:'other-account',name:'آخر'},code,key)).rejects.toMatchObject({status:409});
   await expect(claimGuestRoom({id:'other-account',name:'آخر'},code,'b'.repeat(64))).rejects.toMatchObject({status:403});
   expect((await claimGuestRoom(member,code,key)).count).toBe(2);
 });
});
