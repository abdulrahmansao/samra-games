// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from '@/test/postgres-harness';
import {aggregatePlayerStats,getPlayerStats,type PlayerStatsRow} from './player-stats';
import {GET} from './api/account';
import {initializeTeamQuiz} from '@/lib/quiz-room';
import {seedData} from '@/lib/seed';
import {readFileSync} from 'node:fs';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const user={id:'player-account',name:'لاعب'};
beforeAll(async()=>{harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);},60_000);
beforeEach(async()=>{await harness.pg.exec('DELETE FROM game_rooms;');});
afterAll(async()=>{await harness?.close();});
async function room(code:string,kind:string,state:Record<string,unknown>,owner='owner-other',account=user.id){
  await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at)
    VALUES($1,$2,$3,'جلسة',$4,$5,'2026-01-01','2026-01-01')`,[code,kind,owner,JSON.stringify(state),JSON.stringify({_host:{accountId:owner,hash:'SECRET_HOST'},p:{accountId:account,hash:'SECRET_SEAT'}})]);
}
describe('private player statistics over actual Postgres',()=>{
  it('only counts the authenticated player and never emits answer keys, names of others or seat secrets',async()=>{
    const initialized=initializeTeamQuiz(seedData.games.find(game=>game.id==='quiz')!,{},seedData);
    await room('123456','quiz',{...initialized,phase:'finished',players:[{id:'p',name:'اللاعب'},{id:'other',name:'PRIVATE_NAME'}],assignments:{p:initialized.teams[0].id,other:initialized.teams[1].id},winnerIds:[initialized.teams[0].id],bank:[{answer:'SECRET_ANSWER'}],history:[{answer:'SECRET_ANSWER',submissions:[{playerId:'p',correct:true,text:'PRIVATE_TEXT'},{playerId:'p',correct:false},{playerId:'other',correct:true},{playerId:'p'}]}]});
    await room('123457','quiz',{phase:'finished',players:[{id:'p',teamId:'t1'}],winnerIds:['t1']},'someone-else','someone-else');
    const stats=await getPlayerStats(user),game=stats.games.find(game=>game.kind==='quiz')!;
    expect(game).toMatchObject({played:1,completed:1,wins:1,correctAnswers:1,answerAttempts:3});
    expect(stats.recent.map(row=>row.code)).toEqual(['123456']);
    expect(JSON.stringify(stats)).not.toMatch(/SECRET_|PRIVATE_|player-account|teamId/);
  });
  it('separates hosting from playing and does not award a host-only user a win',async()=>{
    await room('223456','guess',{phase:'finished',players:[{id:'p'},{id:'other'}],result:{winnerId:'p'}},user.id,'another-account');
    const stats=await getPlayerStats(user);
    expect(stats.totals).toMatchObject({hosted:1,played:0,wins:0});expect(stats.recent[0].outcome).toBe('host');
  });
  it('keeps unknown answer counts unknown and counts shared first place as a draw',async()=>{
    await room('323456','letters',{phase:'finished',players:[{id:'p',team:0}],winner:0});
    await room('323457','live',{phase:'finished',players:[{id:'p'},{id:'other'}],scores:{p:{points:100,correct:2},other:{points:100,correct:2}}});
    const stats=await getPlayerStats(user);
    expect(stats.games.find(game=>game.kind==='letters')).toMatchObject({wins:1,correctAnswers:null,answerAttempts:null});
    expect(stats.games.find(game=>game.kind==='live')).toMatchObject({wins:0,draws:1,correctAnswers:2,answerAttempts:null});
  });
  it('requires authentication and ignores account IDs supplied in the URL',async()=>{
    await expect(getPlayerStats(null)).rejects.toMatchObject({status:401});
    const response=await GET(new Request('https://samra.test/api/account?view=stats&accountId=player-account'));
    expect(response.status).toBe(401);
  });
  it('reflects deleted sessions and caps history instead of claiming lifetime statistics',async()=>{
    await room('423456','jarimah',{phase:'finished',players:[{id:'p'}],winners:['p']});
    expect((await getPlayerStats(user)).totals.wins).toBe(1);
    await harness.pg.exec('DELETE FROM game_rooms;');
    expect((await getPlayerStats(user)).totals.wins).toBe(0);
    await harness.pg.query(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,created_at,updated_at)
      SELECT (500000+n)::text,'live','host','جلسة',$1,$2,'2026-01-01','2026-01-01' FROM generate_series(1,105) n`,[JSON.stringify({phase:'finished',players:[{id:'p'}],scores:{p:{points:1,correct:1}}}),JSON.stringify({p:{accountId:user.id}})]);
    const stats=await getPlayerStats(user);expect(stats.truncated).toBe(true);expect(stats.totals.played).toBe(100);expect(stats.recent).toHaveLength(8);
  });
  it('covers game-specific winners without inferring wins from team score when the game has an explicit winner',()=>{
    const make=(kind:PlayerStatsRow['kind'],stats:Record<string,unknown>):PlayerStatsRow=>({code:'123456',kind,title:'جلسة',updatedAt:'2026-01-01',host:false,playerId:'p',stats:{phase:'finished',players:[{id:'p',team:0,teamId:'t1'}],...stats}});
    const stats=aggregatePlayerStats([
      make('hive',{winner:null,teams:[{id:0,score:100}]}),
      make('crime',{winner:'citizens',role:'doctor'}),
      make('jarimah',{winners:['p']}),
      make('words',{teams:[{id:'t1',points:10},{id:'t2',points:5}]}),
      make('salfa',{scores:{p:10}}),
      make('guess',{resultWinner:'p'}),
    ]);
    expect(stats.games.find(game=>game.kind==='hive')?.wins).toBe(0);expect(stats.totals.wins).toBe(5);
  });
  it('validates the proposed durable-results SQL only in disposable Postgres, including RLS and uniqueness',async()=>{
    const sql=readFileSync(new URL('../../drizzle/migrations/0004_create_permanent_player_match_results.sql',import.meta.url),'utf8');
    await harness.pg.exec(sql);
    const insert=`INSERT INTO player_match_results(match_id,player_id,account_id,source_room_code,game_kind,outcome,answer_attempts,correct_answers,completed_at,recorded_at)
      VALUES('00000000-0000-0000-0000-000000000001','p','test-owner','123456','quiz','win',3,2,1000,1000)`;
    await harness.pg.exec('SET ROLE service_role;');await harness.pg.exec(insert);
    await expect(harness.pg.exec(insert)).rejects.toMatchObject({code:'23505'});
    await harness.pg.exec('RESET ROLE; SET ROLE anon;');
    await expect(harness.pg.query('SELECT * FROM player_match_results')).rejects.toMatchObject({code:'42501'});
    await harness.pg.exec('RESET ROLE; SET ROLE authenticated;');
    await expect(harness.pg.exec(insert)).rejects.toMatchObject({code:'42501'});
    await harness.pg.exec('RESET ROLE; DELETE FROM game_rooms;');
    const results=await harness.pg.query('SELECT * FROM player_match_results');expect(results.rows).toHaveLength(1);
  });
});
