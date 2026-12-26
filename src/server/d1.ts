/**
 * D1-compatible adapter over Lovable Cloud Postgres.
 * The ported game/account code keeps its D1 call shape (prepare/bind/first/all/run/batch);
 * statements are rendered with safely quoted literals and executed server-side in one
 * transaction per call through the service-role-only `samra_exec` database function.
 */
type Value = string | number | boolean | null | undefined | bigint;

function literal(v: Value): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  // Numbers stay typed (SQLite bound them as INTEGER/REAL); large values become bigint/numeric.
  if (typeof v === 'number' || typeof v === 'bigint') {
    if (typeof v === 'number' && !Number.isFinite(v)) return 'NULL';
    const n = String(v);
    return n.startsWith('-') ? '(' + n + ')' : n;
  }
  const s = String(v).replace(/\u0000/g, '');
  return "'" + s.replace(/'/g, "''") + "'";
}

/** Mask data/identifiers/comments while retaining token offsets in trusted SQL. */
function sqlStructure(sql: string): string {
  const visible = sql.split('');
  let i = 0;
  while (i < sql.length) {
    const start = i;
    if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i + 2); i = end < 0 ? sql.length : end;
    } else if (sql.startsWith('/*', i)) {
      i += 2; let depth = 1;
      while (i < sql.length && depth) {
        if (sql.startsWith('/*', i)) {depth++; i += 2;}
        else if (sql.startsWith('*/', i)) {depth--; i += 2;}
        else i++;
      }
    } else if (sql[i] === "'" || sql[i] === '"') {
      const quote = sql[i++];
      const escaped = quote === "'" && /[eE]/.test(sql[start - 1] ?? '') && !/[\w$]/.test(sql[start - 2] ?? '');
      while (i < sql.length) {
        if (escaped && sql[i] === '\\') {i += 2; continue;}
        if (sql[i] === quote) {if (sql[i + 1] === quote) {i += 2; continue;} i++; break;}
        i++;
      }
    } else if (sql[i] === '$') {
      const tag = /^\$(?:[a-z_][a-z0-9_]*)?\$/i.exec(sql.slice(i))?.[0];
      if (!tag) {i++; continue;}
      const end = sql.indexOf(tag, i + tag.length); i = end < 0 ? sql.length : end + tag.length;
    } else {i++; continue;}
    for (let j = start; j < Math.min(i, sql.length); j++) visible[j] = ' ';
  }
  return visible.join('');
}

/** Replace `?` / `?N` placeholders outside string literals. */
export function render(sql: string, params: Value[]): string {
  // Postgres folds unquoted identifiers; keep camelCase result aliases exactly as SQLite returned them.
  sql = sql.replace(/\bAS\s+([a-z][a-z0-9_]*[A-Z][A-Za-z0-9_]*)\b/g, 'AS "$1"');
  let out = '', i = 0, seq = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "'") {
      const end = sql.indexOf("'", i + 1);
      const stop = end < 0 ? sql.length : end + 1;
      out += sql.slice(i, stop); i = stop;
      while (sql[i] === "'") { const e2 = sql.indexOf("'", i + 1); const st = e2 < 0 ? sql.length : e2 + 1; out += sql.slice(i, st); i = st; }
      continue;
    }
    if (c === '?') {
      let j = i + 1; while (j < sql.length && /\d/.test(sql[j])) j++;
      const idx = j > i + 1 ? Number(sql.slice(i + 1, j)) - 1 : seq++;
      if (idx >= params.length) throw new Error('Missing SQL parameter ' + (idx + 1));
      out += literal(params[idx]); i = j; continue;
    }
    out += c; i++;
  }
  // SQLite dialect bridges.
  if (/^\s*INSERT\s+OR\s+IGNORE\s+/i.test(out)) {
    out = out.replace(/^\s*INSERT\s+OR\s+IGNORE\s+/i, 'INSERT ');
    const returning = /\bRETURNING\b/i.exec(sqlStructure(out));
    out = returning ? out.slice(0, returning.index) + 'ON CONFLICT DO NOTHING ' + out.slice(returning.index) : out.trimEnd().replace(/;?$/, ' ON CONFLICT DO NOTHING');
  }
  return out;
}

interface Exec { sql: string; mode: 'rows' | 'exec' }
interface ExecResult { rows: Record<string, unknown>[]; changes: number }
let serverClient: Promise<typeof import('@/integrations/supabase/client.server')> | undefined;

async function execute(stmts: Exec[]): Promise<ExecResult[]> {
  // Concurrent queries share one lazy server-only module load. A failed load can retry.
  serverClient ??= import('@/integrations/supabase/client.server').catch(error => {serverClient = undefined; throw error;});
  const { supabaseAdmin } = await serverClient;
  const { data, error } = await (supabaseAdmin as any).rpc('samra_exec', { stmts });
  if (error) {
    console.error('database statement failed', error.code, error.message);
    throw new Error('Database error: ' + (error.code || 'unknown'));
  }
  return data as ExecResult[];
}

export interface D1Result<T = Record<string, unknown>> { results: T[]; success: true; meta: { changes: number } }

export class Statement {
  constructor(private sql: string, private params: Value[] = []) {}
  bind(...params: Value[]) { return new Statement(this.sql, params); }
  toExec(): Exec {
    const sql = render(this.sql, this.params);
    // Bound email/content values must never change the statement's execution mode.
    const structure = sqlStructure(this.sql);
    const mode = /^\s*(SELECT|WITH)\b/i.test(structure) || /\bRETURNING\b/i.test(structure) ? 'rows' : 'exec';
    return { sql, mode };
  }
  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const [r] = await execute([this.toExec()]);
    return { results: r.rows as T[], success: true, meta: { changes: r.changes } };
  }
  async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
    const { results } = await this.all<Record<string, unknown>>();
    const row = results[0];
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> { return this.all<T>(); }
}

export class Database {
  prepare(sql: string) { return new Statement(sql); }
  async batch<T = Record<string, unknown>>(stmts: Statement[]): Promise<D1Result<T>[]> {
    const res = await execute(stmts.map(s => s.toExec()));
    return res.map(r => ({ results: r.rows as T[], success: true as const, meta: { changes: r.changes } }));
  }
}

export type D1Database = Database;
export type D1PreparedStatement = Statement;
