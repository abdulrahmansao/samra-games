import {accountDb,AccountError,type Principal} from '@/lib/accounts';
import {PLAYER_GAME_NAMES,type PlayerGameStats,type PlayerMatchOutcome,type PlayerStats} from '@/lib/player-stats';
import type {RoomKind} from '@/lib/room-types';

export const PLAYER_STATS_LIMIT=100;
/** The account filter runs before LIMIT; only aggregate inputs leave Postgres, never answer keys or seat hashes. */
export const PLAYER_STATS_SQL=`WITH mine AS MATERIALIZED (
  SELECT code,kind,title,updated_at,host_id,state_json::jsonb AS state,
    COALESCE((SELECT seat.key FROM jsonb_each(seats_json::jsonb) AS seat
      WHERE seat.key<>'_host' AND seat.value->>'accountId'=? LIMIT 1),
      CASE WHEN host_id=? THEN '_host' END) AS player_id
  FROM game_rooms
  WHERE host_id=? OR EXISTS(SELECT 1 FROM jsonb_each(seats_json::jsonb) AS seat WHERE seat.value->>'accountId'=?)
  ORDER BY updated_at DESC,code DESC LIMIT ?
)
SELECT code,kind,title,updated_at AS "updatedAt",host_id=? AS host,player_id AS "playerId",
  jsonb_build_object(
    'phase',state->'phase','players',state->'players','teams',state->'teams','scores',state->'scores',
    'quizTeamId',state->'assignments'->player_id,
    'winner',state->'winner','winnerIds',state->'winnerIds','winners',state->'winners',
    'role',CASE WHEN state->>'phase'='finished' THEN state->'roles'->player_id ELSE NULL END,
    'resultWinner',state->'result'->'winnerId',
    'submissions',CASE WHEN kind='quiz' AND state->>'phase'='finished' THEN
      (SELECT jsonb_agg(jsonb_build_object('correct',submission->'correct'))
       FROM jsonb_array_elements(COALESCE(state->'history','[]'::jsonb)) AS item
       CROSS JOIN LATERAL jsonb_array_elements(COALESCE(item->'submissions','[]'::jsonb)) AS submission
       WHERE submission->>'playerId'=player_id) ELSE NULL END
  ) AS stats
FROM mine ORDER BY updated_at DESC,code DESC`;

type ObjectValue=Record<string,any>;
export interface PlayerStatsRow {code:string;kind:RoomKind;title:string;updatedAt:string;host:boolean;playerId:string|null;stats:ObjectValue|string;}
const object=(value:unknown):ObjectValue=>value&&typeof value==='object'&&!Array.isArray(value)?value as ObjectValue:{};
const array=(value:unknown):ObjectValue[]=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'):[];
const count=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.floor(value):null;
const score=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:0;
function ranked(ids:string[],points:(id:string)=>number,self:string):PlayerMatchOutcome{
  if(!ids.length)return 'completed';
  const best=Math.max(...ids.map(points)),leaders=ids.filter(id=>points(id)===best);
  return !leaders.includes(self)?'completed':leaders.length>1?'draw':'win';
}
function outcome(kind:RoomKind,s:ObjectValue,player:ObjectValue,id:string):PlayerMatchOutcome{
  if(s.phase!=='finished')return 'playing';
  if(kind==='letters'||kind==='hive')return s.winner!==null&&s.winner!==undefined&&s.winner===player.team?'win':'completed';
  if(kind==='quiz'){
    const winners=Array.isArray(s.winnerIds)?s.winnerIds:[];
    return winners.includes(s.quizTeamId)?winners.length>1?'draw':'win':'completed';
  }
  if(kind==='jarimah')return Array.isArray(s.winners)&&s.winners.includes(id)?'win':'completed';
  if(kind==='crime')return s.winner==='mafia'&&s.role==='mafia'||s.winner==='citizens'&&typeof s.role==='string'&&s.role!=='mafia'?'win':'completed';
  if(kind==='guess')return s.resultWinner===id?'win':s.resultWinner===null?'draw':'completed';
  if(kind==='words'){
    const teams=array(s.teams);return ranked(teams.map(team=>String(team.id)),teamId=>score(teams.find(team=>team.id===teamId)?.points),String(player.teamId));
  }
  const players=array(s.players),scores=object(s.scores);
  return ranked(players.map(p=>String(p.id)),key=>kind==='live'?score(object(scores[key]).points):score(scores[key]),id);
}
export function aggregatePlayerStats(rows:PlayerStatsRow[]):PlayerStats{
  const games=(Object.keys(PLAYER_GAME_NAMES) as RoomKind[]).map(kind=>({kind,played:0,completed:0,wins:0,draws:0,hosted:0,correctAnswers:null,answerAttempts:null} as PlayerGameStats));
  const recent:PlayerStats['recent']=[];
  for(const row of rows.slice(0,PLAYER_STATS_LIMIT)){
    const game=games.find(game=>game.kind===row.kind);if(!game)continue;
    let s:ObjectValue;try{s=object(typeof row.stats==='string'?JSON.parse(row.stats):row.stats);}catch{continue;}
    if(row.host)game.hosted++;
    const player=array(s.players).find(player=>player.id===row.playerId);
    if(!player||s.phase==='lobby'){
      if(row.host&&recent.length<8)recent.push({code:row.code,kind:row.kind,title:row.title,updatedAt:row.updatedAt,outcome:'host'});
      continue;
    }
    game.played++;const result=outcome(row.kind,s,player,row.playerId!);
    if(s.phase==='finished'){
      game.completed++;if(result==='win')game.wins++;if(result==='draw')game.draws++;
      if(row.kind==='quiz'){
        const submissions=array(s.submissions);game.answerAttempts=(game.answerAttempts??0)+submissions.length;
        const marked=submissions.filter(sub=>typeof sub.correct==='boolean');
        if(marked.length)game.correctAnswers=(game.correctAnswers??0)+marked.filter(sub=>sub.correct).length;
      }else if(row.kind==='live'){
        const correct=count(object(object(s.scores)[row.playerId!]).correct);
        if(correct!==null)game.correctAnswers=(game.correctAnswers??0)+correct;
      }
    }
    if(recent.length<8)recent.push({code:row.code,kind:row.kind,title:row.title,updatedAt:row.updatedAt,outcome:result});
  }
  const sum=(key:'played'|'completed'|'wins'|'draws'|'hosted')=>games.reduce((total,game)=>total+game[key],0);
  const answered=games.filter(game=>game.correctAnswers!==null);
  return {games,totals:{played:sum('played'),completed:sum('completed'),wins:sum('wins'),draws:sum('draws'),hosted:sum('hosted'),correctAnswers:answered.length?answered.reduce((n,game)=>n+game.correctAnswers!,0):null,gamesPlayed:games.filter(game=>game.played>0).length},recent,truncated:rows.length>PLAYER_STATS_LIMIT,limit:PLAYER_STATS_LIMIT};
}
export async function getPlayerStats(user:Principal|null):Promise<PlayerStats>{
  if(!user)throw new AccountError(401,'سجّل الدخول لعرض إحصاءاتك.');
  const result=await accountDb().prepare(PLAYER_STATS_SQL).bind(user.id,user.id,user.id,user.id,PLAYER_STATS_LIMIT+1,user.id).all<PlayerStatsRow>();
  return aggregatePlayerStats(result.results);
}
