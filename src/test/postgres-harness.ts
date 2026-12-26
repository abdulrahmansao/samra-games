import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

type RpcStatement = {sql:string;mode:'rows'|'exec'};
type RpcResult = {rows:Record<string,unknown>[];changes:number};

/** Ephemeral real Postgres, using the exact reviewed Lovable migrations and RPC. */
export async function createPostgresHarness(options:{payments?:boolean}={}) {
  const pg = await PGlite.create();
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  const initial = readFileSync(new URL('../../drizzle/migrations/0000_migration.sql',import.meta.url),'utf8');
  const preparation = readFileSync(new URL('../../drizzle/migrations/0001_samra_account_email_roles_trial_preparation.sql',import.meta.url),'utf8');
  await pg.exec(initial);
  // The migration checks the already configured owner. This is an isolated fixture;
  // no real user credentials or database connections are used by these tests.
  const ownerPhone = preparation.match(/WHERE phone = '([^']+)' AND status = 'active'/)?.[1];
  if (!ownerPhone) throw new Error('Owner preflight is missing from the current migration.');
  await pg.query(`INSERT INTO player_accounts
    (id,name,phone,salt,password_hash,iterations,created_at,last_login_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$7)`,
    ['test-owner','Owner fixture',ownerPhone,'fixture-salt','fixture-hash',1,'2026-01-01T00:00:00.000Z']);
  await pg.exec(preparation);
  await pg.exec(readFileSync(new URL('../../drizzle/migrations/0002_samra_signup_verification_purpose.sql',import.meta.url),'utf8'));
  await pg.exec(readFileSync(new URL('../../drizzle/migrations/0003_samra_admin_account_details_password_reset.sql',import.meta.url),'utf8'));
  if (options.payments !== false) {
    await pg.exec(readFileSync(new URL('../../drizzle/migrations/0005_prepare_streampay_server_only_stores.sql',import.meta.url),'utf8'));
    await pg.exec(readFileSync(new URL('../../drizzle/migrations/0006_prepare_marketing_coupons.sql',import.meta.url),'utf8'));
  }

  async function rpc(name:string,args:{stmts:RpcStatement[]}) {
    if (name !== 'samra_exec') throw new Error('Unexpected RPC in database test: '+name);
    try {
      const result = await pg.transaction(async tx => {
        await tx.exec('SET LOCAL ROLE service_role');
        return tx.query<{result:RpcResult[]}>('SELECT public.samra_exec($1::jsonb) AS result',[JSON.stringify(args.stmts)]);
      });
      return {data:result.rows[0].result,error:null};
    } catch (error) {
      const failure = error as {code?:string;message?:string};
      return {data:null,error:{code:failure.code??'unknown',message:failure.message??'Postgres query failed'}};
    }
  }
  return {pg,rpc,ownerId:'test-owner',ownerPhone,close:()=>pg.close()};
}

export type PostgresHarness = Awaited<ReturnType<typeof createPostgresHarness>>;
