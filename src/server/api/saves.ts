import {
  AccountError, accountDb, accountFailure, getPrincipal, jsonResponse,
  readSmallJson, requireSameSite,
} from '@/lib/accounts';
import {getEntitlement} from '@/lib/subscriptions';
import {controlledNightKey} from '@/lib/shared-night-types';


interface SaveRow {
  save_key: string;
  data: string | null;
  revision: number;
  mutation_id: string;
  updated_at: string;
  title: string;
  game: string;
  finished: number;
}

function validateKey(key: unknown): string {
  if (typeof key !== 'string' || key.length > 200 || !/^samar-(letters|quiz|crime|live|jarimah)-[\p{L}\p{N}_-]+$/u.test(key)) {
    throw new AccountError(400, 'معرّف الجولة غير صالح.');
  }
  return key;
}

async function owner(request: Request) {
  const viewer = await getPrincipal(request);
  if (!viewer) throw new AccountError(401, 'سجّل الدخول لحفظ جولاتك على حسابك.');
  return viewer.id;
}

function present(row: SaveRow | null) {
  return row ? { key: row.save_key, value: row.data === null ? null : JSON.parse(row.data), revision: row.revision, updatedAt: row.updated_at } : null;
}

function readRow(accountId: string, key: string) {
  return accountDb().prepare(
    'SELECT save_key,data,revision,mutation_id,updated_at,title,game,finished FROM player_saves WHERE owner_id=? AND save_key=?'
  ).bind(accountId, key).first<SaveRow>();
}

function summarize(key: string, value: Record<string, unknown> | null) {
  const game = key.split('-')[1];
  const names: Record<string, string> = { letters: 'حروف وألوف', quiz: 'تحدّي سمرة', crime: 'مافيا', live: 'لمحة', jarimah: 'لغز منتصف الليل' };
  const options = value?.options && typeof value.options === 'object' ? value.options as Record<string, unknown> : null;
  const teams = Array.isArray(value?.teams) ? value.teams.filter(n => typeof n === 'string') : [];
  const rawTitle = value?.sessionName || options?.title || value?.title || (teams.length ? teams.join(' × ') : names[game]) || 'جولة محفوظة';
  return {
    game,
    title: String(rawTitle).slice(0, 100),
    finished: !!(value?.finished || value?.phase === 'over' || value?.phase === 'finished' || value?.winner != null),
  };
}

export async function GET(request: Request) {
  try {
    const userId = await owner(request);
    const query = new URL(request.url).searchParams;
    if (query.get('ownerId') && query.get('ownerId') !== userId) throw new AccountError(403, 'تغيّر الحساب. أعد فتح الجولة من حسابك الحالي.');
    const key = query.get('key');
    if (key !== null) {
      if(controlledNightKey(key))throw new AccountError(403,'افتح هذه الليلة من جلساتك لمتابعة الحركات المحمية.');
      return jsonResponse({ save: present(await readRow(userId, validateKey(key))) });
    }
    const result = await accountDb().prepare(
      'SELECT save_key AS key,revision,updated_at AS "updatedAt",title,game,finished FROM player_saves WHERE owner_id=? AND data IS NOT NULL ORDER BY updated_at DESC LIMIT 100'
    ).bind(userId).all();
    return jsonResponse({ saves: result.results.map(row => ({ ...row, finished: Boolean(row.finished) })) });
  } catch (error) { return accountFailure(error); }
}

export async function POST(request: Request) {
  try {
    requireSameSite(request);
    const userId = await owner(request);
    const body = await readSmallJson(request, 400_000);
    if (body.ownerId !== undefined && body.ownerId !== userId) throw new AccountError(403, 'تغيّر الحساب. أعد فتح الجولة من حسابك الحالي.');
    const key = validateKey(body.key);
    if(controlledNightKey(key))throw new AccountError(403,'هذه الليلة تُدار عبر حركات اللعبة فقط.');
    const revision = body.revision;
    const deleting = body.action === 'delete';
    if (!deleting && body.action !== 'set') throw new AccountError(400, 'إجراء الحفظ غير صالح.');
    if(!deleting){
      const access=await getEntitlement(await getPrincipal(request));
      if(access.access!=='admin'&&access.access!=='subscription')throw new AccountError(402,'تُحفظ مباريات التجربة في الغرف المتصلة. رقِّ الباقة لحفظ جولات محلية جديدة.');
    }
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
      throw new AccountError(400, 'نسخة الحفظ غير صالحة. أعد تحميل الجولة.');
    }
    const mutationId = body.mutationId;
    if (typeof mutationId !== 'string' || !/^[a-zA-Z0-9_:-]{8,100}$/.test(mutationId)) {
      throw new AccountError(400, 'معرّف طلب الحفظ غير صالح.');
    }
    if (!deleting && (!body.value || Array.isArray(body.value) || typeof body.value !== 'object')) {
      throw new AccountError(400, 'بيانات الجولة غير صالحة.');
    }
    const value = deleting ? null : body.value as Record<string, unknown>;
    const summary = summarize(key, value);
    const stamp = new Date().toISOString();
    const json = value === null ? null : JSON.stringify(value);
    const db = accountDb();
    if (deleting && revision === 0 && !(await readRow(userId,key))) {
      return jsonResponse({ save: { key, value:null, revision:0, updatedAt:stamp } });
    }
    const result = revision === 0
      ? await db.prepare(
        `INSERT INTO player_saves(owner_id,save_key,data,revision,mutation_id,title,game,finished,updated_at)
          SELECT ?,?,?,1,?,?,?,?,? WHERE (SELECT count(*) FROM player_saves WHERE owner_id=? AND data IS NOT NULL) < 100 ON CONFLICT(owner_id,save_key) DO NOTHING`
      ).bind(userId, key, json, mutationId, summary.title, summary.game, Number(summary.finished), stamp, userId).run()
      : await db.prepare(
        'UPDATE player_saves SET data=?,revision=revision+1,mutation_id=?,title=?,game=?,finished=?,updated_at=? WHERE owner_id=? AND save_key=? AND revision=? AND (?=1 OR data IS NOT NULL OR (SELECT count(*) FROM player_saves WHERE owner_id=? AND data IS NOT NULL)<100)'
      ).bind(json, mutationId, summary.title, summary.game, Number(summary.finished), stamp, userId, key, revision, Number(deleting), userId).run();
    if (result.meta.changes === 1) {
      return jsonResponse({ save: { key, value, revision: revision + 1, updatedAt: stamp } });
    }
    const latest = await readRow(userId, key);
    if (latest?.mutation_id === mutationId) return jsonResponse({ save: present(latest) });
    if ((!latest && revision === 0) || (latest && latest.revision === revision && latest.data === null && !deleting)) {
      return jsonResponse({ code:'save_limit', error:'بلغت حد ١٠٠ جولة محفوظة. احذف جولة قديمة لتحفظ جولة أخرى.' },409);
    }
    return jsonResponse({ error: 'حُفظت نسخة أخرى من هذه الجولة. استأنف أحدث نسخة قبل المتابعة.', save: present(latest) }, 409);
  } catch (error) { return accountFailure(error); }
}
