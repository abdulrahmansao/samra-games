// @vitest-environment node
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {GET} from '@/server/api/rooms';
import {getGameRoom,joinGameRoom,moveGameRoom,getRoomScreen} from '@/lib/rooms';
import {initializeTeamQuiz} from '@/lib/quiz-room';
import {seedData} from '@/lib/seed';
import {appendFileSync} from 'node:fs';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const host={id:'test-owner',name:'Fixture owner'};
const key=(n:number)=>n.toString(16).padStart(64,'0');
const config=seedData.games.find(g=>g.engine==='quiz')!;
const stress=process.env.SAMRA_STRESS==='1';
function metric(name:string,value:Record<string,unknown>){
  if(stress)appendFileSync('/tmp/samra-launch-stress.ndjson',JSON.stringify({name,...value})+'\n');
}
async function insert(code:string,players=0){
  const state=initializeTeamQuiz(config,{mode:'phone'},seedData);
  const seats:Record<string,unknown>={_host:{accountId:host.id,hash:'fixture',seen:[]}};
  for(let i=1;i<=players;i++){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key(i)));
    seats['p'+i]={accountId:null,hash:Buffer.from(bytes).toString('hex'),seen:[]};
    state.players.push({id:'p'+i,name:'لاعب '+i});
  }
  await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at)
    VALUES($1,'quiz',$2,$3,$4,$5,$6,$6)`,[code,host.id,state.title,JSON.stringify(state),JSON.stringify(seats),new Date().toISOString()]);
  return state;
}
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);},60_000);
afterAll(async()=>{await harness?.close();});

describe('isolated launch concurrency and outage recovery',()=>{
  it('admits a simultaneous group without losing or duplicating seats',async()=>{
    const code='910001',count=stress?60:24;
    await insert(code);
    // Include RPC latency: an in-process Postgres queue alone hides revision races.
    bridge.rpc.mockImplementation(async(...args:Parameters<PostgresHarness['rpc']>)=>{
      await new Promise(resolve=>setTimeout(resolve,10));
      const result=await harness.rpc(...args);
      await new Promise(resolve=>setTimeout(resolve,10));return result;
    });
    const start=performance.now();bridge.rpc.mockClear();
    const results=await Promise.allSettled(Array.from({length:count},(_,i)=>joinGameRoom(null,{code,name:'لاعب '+i,deviceKey:key(i+1)})));
    bridge.rpc.mockImplementation(harness.rpc);
    const failures=results.filter(x=>x.status==='rejected');
    metric('join',{clients:count,failed:failures.length,ms:Math.round(performance.now()-start),rpc:bridge.rpc.mock.calls.length});
    expect(failures).toHaveLength(0);
    const latest=await getGameRoom(host,code,null);
    expect(latest.view.players).toHaveLength(count);
    expect(new Set(latest.view.players.map((p:{id:string})=>p.id)).size).toBe(count);
    const resumed=await Promise.all(Array.from({length:count},(_,i)=>joinGameRoom(null,{code,name:'لاعب '+i,deviceKey:key(i+1)})));
    expect(new Set(resumed.map(x=>x.playerId)).size).toBe(count);
    expect((await getGameRoom(host,code,null)).revision).toBe(latest.revision);
  },120_000);
  it('serves separate guest sessions with unchanged polls and no answer-bank disclosure',async()=>{
    const rooms=stress?100:8,players=12;
    for(let i=0;i<rooms;i++)await insert(String(920000+i),players);
    const clients=Array.from({length:rooms*players},(_,i)=>({code:String(920000+Math.floor(i/players)),seat:key(i%players+1)}));
    for(const concurrency of stress?[25,50,100]:[24]){
    const jobs=Array.from({length:stress?3:1},()=>clients).flat();
    const latencies:number[]=[];let cursor=0,unchanged=0;
    const start=performance.now();bridge.rpc.mockClear();
    await Promise.all(Array.from({length:concurrency},async()=>{
      while(cursor<jobs.length){
        const item=jobs[cursor++],begin=performance.now();
        const room=await getGameRoom(null,item.code,item.seat);
        expect(JSON.stringify(room)).not.toContain('"bank":');
        const response=await GET(new Request('https://samra.example/api/rooms?code='+item.code,{headers:{'X-Samar-Seat':item.seat,'If-None-Match':room.pollTag!}}));
        expect(response.status).toBe(304);unchanged++;
        latencies.push(performance.now()-begin);
      }
    }));
    latencies.sort((a,b)=>a-b);
    metric('rooms',{rooms,clients:clients.length,concurrency,reads:jobs.length*2,unchanged,ms:Math.round(performance.now()-start),p95PairMs:Math.round(latencies[Math.floor(latencies.length*.95)]),rpc:bridge.rpc.mock.calls.length});
    expect(unchanged).toBe(jobs.length);
    // No heartbeat: each read must stay one DB round trip, not an N+1 per player.
    expect(bridge.rpc).toHaveBeenCalledTimes(jobs.length*2);
    }
  },120_000);
  it('keeps the capacity and identity checks under simultaneous joins',async()=>{
    const code='930003';await insert(code,59);
    const results=await Promise.allSettled(Array.from({length:8},(_,i)=>joinGameRoom(null,{code,name:'قادم '+i,deviceKey:key(i+1000)})));
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(results.filter(r=>r.status==='rejected').every(r=>r.status==='rejected'&&r.reason.status===409)).toBe(true);
    const room=await getGameRoom(host,code,null);expect(room.view.players).toHaveLength(60);
    const duplicateCode='930004';await insert(duplicateCode);
    const duplicates=await Promise.all(Array.from({length:8},()=>joinGameRoom(null,{code:duplicateCode,name:'نفس الضيف',deviceKey:key(9999)})));
    expect(new Set(duplicates.map(r=>r.playerId)).size).toBe(1);
    expect((await getGameRoom(host,duplicateCode,null)).view.players).toHaveLength(1);
  });
  it('fails closed during a database outage, then reconnects to the same seat',async()=>{
    const code='930001';await insert(code,1);
    const before=await getGameRoom(null,code,key(1));
    const quiet=vi.spyOn(console,'error').mockImplementation(()=>{});
    bridge.rpc.mockResolvedValueOnce({data:null,error:{code:'08006',message:'fixture database offline'}});
    const failed=await GET(new Request('https://samra.example/api/rooms?code='+code,{headers:{'X-Samar-Seat':key(1)}}));
    expect(failed.status).toBe(503);expect(JSON.stringify(await failed.json())).not.toContain('08006');
    const recovered=await getGameRoom(null,code,key(1));
    expect(recovered.playerId).toBe(before.playerId);expect(recovered.revision).toBe(before.revision);
    quiet.mockRestore();
  });
  it('survives a lost mutation response without applying the action twice',async()=>{
    const code='930002';await insert(code,1);
    const room=await getGameRoom(null,code,key(1));
    const body={code,mutationId:'launch-move-once',turnKey:room.turnKey,action:'chooseTeam',payload:{teamId:room.view.teams[0].id}};
    const accepted=await moveGameRoom(null,key(1),body);
    const replayed=await Promise.all(Array.from({length:stress?50:8},()=>moveGameRoom(null,key(1),body)));
    expect(replayed.every(x=>x.revision===accepted.revision)).toBe(true);
    const screen=await getRoomScreen(host,code,null);
    expect(JSON.stringify(screen)).not.toContain('"bank":');
    expect(JSON.stringify(screen)).not.toContain('"seats":');
  });
});
