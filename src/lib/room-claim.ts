import { AccountError, accountDb, type Principal } from './accounts';
import { normalizeRoomCode } from './room-types';

interface SeatMatch {
  code: string;
  seat_id: string;
  account_id: string | null;
  host_id: string;
  revision: number;
  already_seated: number;
}

// Only search the room identified by the guest's local code, including archived copies of that room.
// This query deliberately avoids fetching state_json, which contains secret roles and answer keys.
const MATCHES = `SELECT r.code, r.revision, r.host_id, seat.key AS seat_id,
  seat.value->>'accountId' AS account_id,
  EXISTS(SELECT 1 FROM jsonb_each(r.seats_json::jsonb) other
    WHERE other.key != seat.key AND other.key != '_host'
    AND other.value->>'accountId' = ?3) AS already_seated
  FROM game_rooms r CROSS JOIN LATERAL jsonb_each(r.seats_json::jsonb) seat
  WHERE (r.code = ?1 OR r.archive_of = ?1) AND seat.key != '_host'
  AND seat.value->>'hash' = ?2`;

async function hashKey(value: unknown): Promise<string> {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    throw new AccountError(403, 'لم نتحقق من مقعد الضيف في هذا المتصفح.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

function checkMatches(rows: SeatMatch[], accountId: string) {
  if (!rows.length) throw new AccountError(403, 'لم نتحقق من مقعد الضيف في هذا المتصفح.');
  if (rows.some(row => row.account_id && row.account_id !== accountId)) {
    throw new AccountError(409, 'هذا المقعد مرتبط مسبقًا بحساب آخر.');
  }
  if (rows.some(row => row.host_id === accountId || row.already_seated)) {
    throw new AccountError(409, 'لديك دور أو مقعد آخر في إحدى هذه الجولات.');
  }
  if (new Set(rows.map(row => row.code)).size !== rows.length) {
    throw new AccountError(409, 'تعذّر تحديد مقعد واحد لهذه الجلسة.');
  }
}

export async function claimGuestRoom(user: Principal | null, rawCode: unknown, guestKey: unknown) {
  if (!user) throw new AccountError(401, 'سجّل الدخول أولًا لربط هذه الجلسة بحسابك.');
  const code = normalizeRoomCode(typeof rawCode === 'string' ? rawCode : '');
  if (!/^\d{6}$/.test(code)) throw new AccountError(400, 'رمز الغرفة غير صالح.');
  const hash = await hashKey(guestKey);
  const db = accountDb();
  const matches = () => db.prepare(MATCHES).bind(code, hash, user.id).all<SeatMatch>();
  // Membership, conflicting identities and revisions are evaluated together inside one SQL statement.
  // A concurrent move either sees this new revision, or its original room compare-and-swap fails.
  const sql = `WITH candidates AS MATERIALIZED (${MATCHES}),
    safe AS MATERIALIZED (SELECT COUNT(*)>0
      AND COUNT(*)=COUNT(DISTINCT code)
      AND SUM(CASE WHEN host_id=?3 OR already_seated OR (account_id IS NOT NULL AND account_id!=?3)
                  THEN 1 ELSE 0 END)=0 AS ok FROM candidates),
    changes AS MATERIALIZED (SELECT * FROM candidates WHERE account_id IS NULL AND (SELECT ok FROM safe))
    UPDATE game_rooms SET seats_json=jsonb_set(seats_json::jsonb,
        ARRAY[(SELECT seat_id FROM changes WHERE changes.code=game_rooms.code),'accountId'], to_jsonb(?3::text))::text,
      revision=revision+1
    WHERE (code,revision) IN (SELECT code,revision FROM changes)
    RETURNING code`;
  await db.prepare(sql).bind(code, hash, user.id).run();
  const rows = (await matches()).results;
  checkMatches(rows, user.id);
  if (rows.some(row => row.account_id !== user.id)) {
    throw new AccountError(409, 'تغيّرت الجلسة أثناء الربط. حاول مرة أخرى.');
  }
  return {code, linkedRooms:rows.map(row => row.code), count:rows.length};
}
