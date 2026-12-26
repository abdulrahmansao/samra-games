import { AccountError, accountDb } from './accounts';
import { legacySubscriptionStatements, subscriptionAccountLock } from './subscriptions';
import type { RoomKind } from './room-types';
import { TRIAL_GAME_NAMES } from './trial-policy';

interface StartRow { code: string; kind: RoomKind; host_id: string; revision: number; created_at: string }
export interface GameStartWrite {
  row: StartRow;
  state: unknown;
  seats: unknown;
  mutationId: string;
  archiveCode?: string;
  now?: number;
}

// Server room identity and its accepted revision define the attempt. A client
// cannot recycle an old mutation ID or delete/recreate a room to reuse a slot.
export function trialAttemptId(row: StartRow): string {
  return `${row.code}:${row.created_at}:${row.revision}`;
}

/**
 * Atomically admits a complete match, consumes its trial slot, and saves it.
 * Validate the game transition before calling this function. The account lock
 * serializes starts across different rooms; the room lock protects the CAS.
 * Failed CAS/validation/archive writes never spend a trial attempt.
 */
export async function persistGameStart({row,state,seats,mutationId,archiveCode,now=Date.now()}:GameStartWrite):Promise<boolean> {
  const db=accountDb(),stamp=new Date(now).toISOString(),attemptId=trialAttemptId(row);
  if(archiveCode&&await db.prepare('SELECT code FROM game_rooms WHERE code=?1 OR archive_of=?1 LIMIT 1').bind(archiveCode).first()){
    // The caller generates another archive code. This check precedes any quota
    // write; the archive INSERT's primary key also resolves concurrent claims.
    throw new Error('Archive code collision: 23505');
  }
  const args=[row.host_id,row.code,row.revision,row.kind,attemptId,JSON.stringify(state),JSON.stringify(seats),now,stamp,mutationId,archiveCode??null] as const;
  const activeAccount=`EXISTS(SELECT 1 FROM player_accounts WHERE id=?1 AND status='active')`;
  const currentRoom=`EXISTS(SELECT 1 FROM game_rooms WHERE code=?2 AND host_id=?1 AND revision=?3 AND archive_of IS NULL)`;
  const unrestricted=`(EXISTS(SELECT 1 FROM account_admin_roles WHERE account_id=?1 AND revoked_at IS NULL)
    OR EXISTS(SELECT 1 FROM subscription_account_grants WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?8 AND (expires_at IS NULL OR expires_at>?8)))`;
  const trial=`EXISTS(SELECT 1 FROM subscription_account_trials WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?8 AND expires_at>?8)`;
  const admitted=`(${activeAccount} AND (${unrestricted} OR (${trial} AND EXISTS(
    SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind=?4 AND attempt_id=?5 AND room_code=?2))))`;
  const statements=[
    subscriptionAccountLock(row.host_id),
    ...legacySubscriptionStatements(row.host_id),
    db.prepare('SELECT code FROM game_rooms WHERE code=? AND host_id=? AND revision=? FOR UPDATE').bind(row.code,row.host_id,row.revision),
    db.prepare(`INSERT INTO subscription_game_trial_uses(account_id,game_kind,slot,attempt_id,room_code,started_at)
      SELECT ?1,?4,candidate.slot,?5,?2,?8
      FROM generate_series(1,CASE WHEN ?4 IN ('crime','jarimah') THEN 3 ELSE 1 END) AS candidate(slot)
      WHERE ${activeAccount} AND ${currentRoom} AND ${trial} AND NOT ${unrestricted}
        AND NOT EXISTS(SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind=?4 AND attempt_id=?5)
        AND NOT EXISTS(SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind=?4 AND slot=candidate.slot)
      ORDER BY candidate.slot LIMIT 1 ON CONFLICT(account_id,game_kind,attempt_id) DO NOTHING`).bind(...args),
  ];
  if(archiveCode)statements.push(db.prepare(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,revision,last_mutation,created_at,updated_at,archive_of)
    SELECT ?11,kind,host_id,title,state_json,seats_json,revision,last_mutation,created_at,updated_at,code
    FROM game_rooms WHERE code=?2 AND host_id=?1 AND revision=?3 AND archive_of IS NULL AND ${admitted}`).bind(...args));
  statements.push(db.prepare(`UPDATE game_rooms SET state_json=?6,seats_json=?7,revision=revision+1,updated_at=?9,last_mutation=?10
    WHERE code=?2 AND host_id=?1 AND revision=?3 AND archive_of IS NULL AND ${admitted}`).bind(...args));
  const result=await db.batch(statements);
  if(result[result.length-1].meta.changes===1)return true;
  const current=await db.prepare('SELECT revision FROM game_rooms WHERE code=? AND host_id=?').bind(row.code,row.host_id).first<{revision:number}>();
  if(!current||current.revision!==row.revision)return false;
  throw new AccountError(402,`اكتملت تجربتك في ${TRIAL_GAME_NAMES[row.kind]} أو انتهت باقتك. رقِّ الباقة لبدء مباراة جديدة؛ يمكنك استكمال المباراة الحالية.`);
}
