// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {getGameRoom,moveGameRoom,getRoomScreen} from '@/lib/rooms';
import {actGuess,initializeGuess,type GuessState} from '@/lib/guess-room';
import {seedData} from '@/lib/seed';
const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness,state:GuessState;
const code='853746',host={id:'test-owner',name:'Owner fixture'},guest={id:'guest-account',name:'Guest fixture'};
const fresh=(s:GuessState)=>({phase:s.phase,round:s.round,stageSeq:s.stageSeq});
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);},60_000);
beforeEach(async()=>{
 await harness.pg.exec('DELETE FROM game_rooms; DELETE FROM room_presence;');
 const config=seedData.games.find(g=>g.engine==='guess')!;
 state=initializeGuess(config,{categoryId:'football',turnSeconds:60},seedData);state.players.push({id:'guest',name:'سالم'});
 state=actGuess(state,{id:'_host',host:true},'start',{});
 state=actGuess(state,{id:'_host',host:true},'ready',fresh(state));state=actGuess(state,{id:'guest',host:false},'ready',fresh(state));state.turnPlayerId='_host';
 await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at) VALUES($1,'guess',$2,$3,$4,$5,$6,$6)`,[code,host.id,state.title,JSON.stringify(state),JSON.stringify({_host:{accountId:host.id,hash:'fixture-host',seen:[]},guest:{accountId:guest.id,hash:'fixture-guest',seen:[]}}),new Date().toISOString()]);
});
afterAll(async()=>{await harness?.close();});
describe('image duel persistence and concurrency',()=>{
 it('settles an expired turn on reads, persists one revision under parallel reads, and broadcasts no secret',async()=>{
  state.deadline=Date.now()-1000;
  await harness.pg.query('UPDATE game_rooms SET state_json=$1 WHERE code=$2',[JSON.stringify(state),code]);
  const [a,b]=await Promise.all([getGameRoom(host,code,null),getGameRoom(guest,code,null)]);
  expect(a.view.turnPlayerId).toBe('guest');expect(b.view.turnPlayerId).toBe('guest');expect(a.revision).toBe(2);expect(b.revision).toBe(2);
  expect(a.view.lastEvent.kind).toBe('timeout');expect(a.view.players[0].strikes).toBe(0);
  const screen=await getRoomScreen(host,code,null);expect(screen.deadline).toBeGreaterThan(Date.now());expect(screen.revealedImages).toEqual([]);
  for(const card of Object.values(state.secrets))expect(JSON.stringify(screen)).not.toContain(card.imageUrl);
 });
 it('counts a repeated mutation once and rejects competing guesses from the previous turn',async()=>{
  const room=await getGameRoom(host,code,null);
  const body={code,mutationId:'wrong-once-12345',action:'guess',turnKey:room.turnKey,payload:{...fresh(state),answer:'هذا ليس اسمًا صحيحًا'}};
  const [a,b]=await Promise.all([moveGameRoom(host,null,body),moveGameRoom(host,null,body)]);
  expect(a.view.players[0].strikes).toBe(1);expect(b.view.players[0].strikes).toBe(1);expect(a.revision).toBe(b.revision);
  await expect(moveGameRoom(host,null,{...body,mutationId:'different-late-12345'})).rejects.toMatchObject({status:409});
  expect((await getGameRoom(host,code,null)).view.players[0].strikes).toBe(1);
 });
 it('does not grant duplicate wins or extend an expired turn by resending a request',async()=>{
  const room=await getGameRoom(host,code,null),body={code,mutationId:'win-once-12345',action:'guess',turnKey:room.turnKey,payload:{...fresh(state),answer:state.secrets.guest.label}};
  const [a,b]=await Promise.all([moveGameRoom(host,null,body),moveGameRoom(host,null,body)]);
  expect(a.view.scores._host).toBe(1);expect(b.view.scores._host).toBe(1);expect(a.view.history).toHaveLength(1);
  expect((await getGameRoom(host,code,null)).view.deadline).toBe(0);
 });
});
