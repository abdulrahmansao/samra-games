import type {D1Database} from './d1';
import {currentGameTitle,upgradeSavedGameNames} from '@/lib/game-names';

/** Release maintenance, server-only. No schema changes, no audio/payment/account writes.
 * Compare-and-swap every row so an in-flight match or offline save cannot be overwritten.
 * Safe to repeat: unchanged rows keep their revision and timestamps.
 */
export async function upgradeStoredGameNames(db:D1Database){
  const report={roomsUpdated:0,savesUpdated:0,conflicts:0};
  const rooms=await db.prepare('SELECT code,kind,title,state_json,revision FROM game_rooms WHERE kind IN (?,?)').bind('quiz','jarimah')
    .all<{code:string;kind:string;title:string;state_json:string;revision:number}>();
  for(const row of rooms.results){
    const state=JSON.parse(row.state_json),next=upgradeSavedGameNames(row.kind,state),title=currentGameTitle(row.kind,row.title);
    if(title===row.title&&JSON.stringify(next)===JSON.stringify(state))continue;
    const saved=await db.prepare('UPDATE game_rooms SET title=?,state_json=?,revision=revision+1 WHERE code=? AND revision=? AND state_json=?')
      .bind(title,JSON.stringify(next),row.code,row.revision,row.state_json).run();
    if(saved.meta.changes===1)report.roomsUpdated++;else report.conflicts++;
  }
  const saves=await db.prepare('SELECT owner_id,save_key,game,title,data,revision FROM player_saves WHERE game IN (?,?) AND data IS NOT NULL').bind('quiz','jarimah')
    .all<{owner_id:string;save_key:string;game:string;title:string;data:string;revision:number}>();
  for(const row of saves.results){
    const value=JSON.parse(row.data),next=upgradeSavedGameNames(row.game,value),title=currentGameTitle(row.game,row.title);
    if(title===row.title&&JSON.stringify(next)===JSON.stringify(value))continue;
    const saved=await db.prepare('UPDATE player_saves SET title=?,data=?,revision=revision+1 WHERE owner_id=? AND save_key=? AND revision=? AND data=?')
      .bind(title,JSON.stringify(next),row.owner_id,row.save_key,row.revision,row.data).run();
    if(saved.meta.changes===1)report.savesUpdated++;else report.conflicts++;
  }
  return report;
}
