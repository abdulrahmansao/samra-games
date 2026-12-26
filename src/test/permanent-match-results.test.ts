// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';

let harness:PostgresHarness;
const matchId='496a83b3-386e-430d-a8b8-2bc458716619';
const insert=`INSERT INTO public.player_match_results
 (match_id,player_id,account_id,source_room_code,game_kind,outcome,completed_at,recorded_at)
 VALUES ($1,$2,$3,'986427','quiz','completed',1793998740000,1793998740000)`;
beforeAll(async()=>{
 harness=await createPostgresHarness();
 await harness.pg.exec(readFileSync(new URL('../../drizzle/migrations/0004_create_permanent_player_match_results.sql',import.meta.url),'utf8'));
},60_000);
beforeEach(async()=>{
 await harness.pg.exec('DELETE FROM public.player_match_results; DELETE FROM public.game_rooms;');
});
afterAll(async()=>{await harness?.close();});

describe('permanent server-owned match statistics',()=>{
 for(const role of ['anon','authenticated']) {
  it(`denies ${role} reads and writes`,async()=>{
   await expect(harness.pg.transaction(async tx=>{
    await tx.exec(`SET LOCAL ROLE ${role}`);
    return tx.query('SELECT * FROM public.player_match_results');
   })).rejects.toMatchObject({code:'42501'});
   await expect(harness.pg.transaction(async tx=>{
    await tx.exec(`SET LOCAL ROLE ${role}`);
    return tx.query(insert,[matchId,'guest',null]);
   })).rejects.toMatchObject({code:'42501'});
  });
 }
 it('allows server CRUD while preserving unknown statistics as NULL',async()=>{
  await harness.pg.transaction(async tx=>{
   await tx.exec('SET LOCAL ROLE service_role');
   await tx.query(insert,[matchId,'guest',null]);
   const result=await tx.query<{answer_attempts:number|null;correct_answers:number|null;points:number|null}>('SELECT answer_attempts,correct_answers,points FROM public.player_match_results');
   expect(result.rows).toEqual([{answer_attempts:null,correct_answers:null,points:null}]);
   await tx.query('UPDATE public.player_match_results SET points=3 WHERE match_id=$1',[matchId]);
   expect((await tx.query('SELECT points FROM public.player_match_results')).rows).toEqual([{points:3}]);
   await tx.query('DELETE FROM public.player_match_results WHERE match_id=$1',[matchId]);
   expect((await tx.query('SELECT * FROM public.player_match_results')).rows).toHaveLength(0);
  });
 });
 it('prevents duplicate match/player pairs but allows another participant',async()=>{
  await harness.pg.query(insert,[matchId,'guest',null]);
  await expect(harness.pg.query(insert,[matchId,'guest',null])).rejects.toMatchObject({code:'23505'});
  await harness.pg.query(insert,[matchId,'other-player',null]);
  expect((await harness.pg.query('SELECT * FROM public.player_match_results')).rows).toHaveLength(2);
 });
 it('retains results after their source room is deleted',async()=>{
  await harness.pg.query(`INSERT INTO public.game_rooms(code,kind,host_id,title,state_json,created_at,updated_at)
   VALUES ('986427','quiz','host','fixture','{}','2026-11-06','2026-11-06')`);
  await harness.pg.query(insert,[matchId,'guest',null]);
  await harness.pg.query("DELETE FROM public.game_rooms WHERE code='986427'");
  expect((await harness.pg.query('SELECT source_room_code FROM public.player_match_results')).rows).toEqual([{source_room_code:'986427'}]);
 });
 it('removes associated results on account deletion without removing guest results',async()=>{
  await harness.pg.query(`INSERT INTO public.player_accounts(id,name,created_at,last_login_at) VALUES ('results-account','fixture','2026-11-06','2026-11-06')`);
  await harness.pg.query(insert,[matchId,'member','results-account']);
  await harness.pg.query(insert,[matchId,'guest',null]);
  await harness.pg.query("DELETE FROM public.player_accounts WHERE id='results-account'");
  expect((await harness.pg.query('SELECT player_id FROM public.player_match_results')).rows).toEqual([{player_id:'guest'}]);
 });
 it('rejects correct-answer counts exceeding attempts',async()=>{
  await harness.pg.query(insert,[matchId,'guest',null]);
  await expect(harness.pg.query('UPDATE public.player_match_results SET answer_attempts=2,correct_answers=3 WHERE match_id=$1',[matchId])).rejects.toMatchObject({code:'23514'});
 });
});