// @vitest-environment node
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {Database} from '@/server/d1';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';

const bridge = vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));

let harness:PostgresHarness;
const db = new Database();
beforeAll(async()=>{
  harness = await createPostgresHarness();
  bridge.rpc.mockImplementation(harness.rpc);
},60_000);
afterAll(async()=>{await harness?.close();});

describe('actual Lovable Postgres RPC through the D1 adapter',()=>{
  it('preserves quoted aliases, Arabic, quotes, question marks and bound SQL-looking text',async()=>{
    const attack = "عبدالرحمن ؟ '); DROP TABLE player_accounts; --";
    const row = await db.prepare(`SELECT ? AS "displayName", '?1' AS "literalText", ?2 AS "createdAt"`)
      .bind(attack,1_793_908_800_000).first<{displayName:string;literalText:string;createdAt:number}>();
    expect(row).toEqual({displayName:attack,literalText:'?1',createdAt:1_793_908_800_000});
    expect(await db.prepare('SELECT count(*)::integer AS count FROM player_accounts').first('count')).toBe(1);
  });

  it('supports real INSERT/UPDATE RETURNING and complete rollback of a failed batch',async()=>{
    const created = await db.prepare('INSERT INTO auth_limits(id,count,expires_at) VALUES(?,?,?) RETURNING count')
      .bind('adapter-returning',1,200).first('count');
    expect(created).toBe(1);
    const updated = await db.prepare('UPDATE auth_limits SET count=count+1 WHERE id=? RETURNING count')
      .bind('adapter-returning').run<{count:number}>();
    expect(updated.meta.changes).toBe(1);
    expect(updated.results[0].count).toBe(2);
    const quiet = vi.spyOn(console,'error').mockImplementation(()=>{});
    try {
      await expect(db.batch([
        db.prepare('INSERT INTO auth_limits(id,count,expires_at) VALUES(?,?,?)').bind('must-rollback',1,100),
        db.prepare('INSERT INTO auth_limits(id,count,expires_at) VALUES(?,?,?)').bind('must-rollback',2,100),
      ])).rejects.toThrow('23505');
    } finally {quiet.mockRestore();}
    expect(await db.prepare('SELECT id FROM auth_limits WHERE id=?').bind('must-rollback').first()).toBeNull();
  });

  it('does not interpret RETURNING in bound emails or quoted text as a SQL clause',async()=>{
    const inserted=await db.prepare('INSERT INTO auth_limits(id,count,expires_at) VALUES(?,?,?)')
      .bind('returning@example.test',1,200).run();
    expect(inserted.meta.changes).toBe(1);
    const changed=await db.prepare("UPDATE auth_limits SET count=count+1 WHERE id='returning@example.test'").run();
    expect(changed.meta.changes).toBe(1);
  });

  it('keeps every prepared table and arbitrary-SQL RPC inaccessible to browser roles',async()=>{
    const tables = ['account_admin_roles','email_otp_challenges','subscription_account_grants','subscription_account_trials','subscription_game_trial_uses'];
    for (const table of tables) {
      const row = await harness.pg.query<{rls:boolean;anon:boolean;authenticated:boolean}>(
        `SELECT relrowsecurity AS rls,
        has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE') AS anon,
        has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE') AS authenticated
        FROM pg_class WHERE oid=$1::regclass`,['public.'+table]);
      expect(row.rows[0]).toEqual({rls:true,anon:false,authenticated:false});
    }
    for (const role of ['anon','authenticated']) {
      await expect(harness.pg.transaction(async tx=>{
        await tx.exec('SET LOCAL ROLE '+role);
        await tx.query('SELECT public.samra_exec($1::jsonb)',['[]']);
      })).rejects.toMatchObject({code:'42501'});
    }
    expect(await db.prepare('SELECT role FROM account_admin_roles WHERE account_id=?').bind(harness.ownerId).first('role')).toBe('owner');
  });

  it('accepts email-only accounts and enforces one canonical email regardless of case/space',async()=>{
    const created = await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?) RETURNING id,phone,password_hash')
      .bind('email-fixture','Email fixture','member@example.test','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z').first();
    expect(created).toEqual({id:'email-fixture',phone:null,password_hash:null});
    const quiet = vi.spyOn(console,'error').mockImplementation(()=>{});
    try {
      await expect(db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)')
        .bind('duplicate-email-fixture','Duplicate fixture',' MEMBER@EXAMPLE.TEST ','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z').run()).rejects.toThrow('23505');
    } finally {quiet.mockRestore();}
  });
});
