// @vitest-environment node
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';

let harness:PostgresHarness;
const tables=['payment_gateway_settings','payment_attempts','payment_transactions','payment_webhook_events','payment_refund_requests'];
beforeAll(async()=>{
 harness=await createPostgresHarness({payments:false});
 await harness.pg.exec(readFileSync(new URL('../../drizzle/migrations/0005_prepare_streampay_server_only_stores.sql',import.meta.url),'utf8'));
 await harness.pg.exec("INSERT INTO public.payment_gateway_settings(environment,updated_at) VALUES ('test',1794229800000),('live',1794229800000)");
},60_000);
afterAll(async()=>{await harness?.close();});

describe('StreamPay database-only safeguards',()=>{
 it('starts test and live disabled',async()=>{
  expect((await harness.pg.query('SELECT environment,enabled FROM payment_gateway_settings ORDER BY environment')).rows).toEqual([{environment:'live',enabled:0},{environment:'test',enabled:0}]);
 });
 for(const table of tables){
  it(`forces RLS without browser policies on ${table}`,async()=>{
   expect((await harness.pg.query('SELECT relrowsecurity,relforcerowsecurity,(SELECT count(*)::integer FROM pg_policy WHERE polrelid=c.oid) AS policies FROM pg_class c WHERE oid=$1::regclass',[`public.${table}`])).rows).toEqual([{relrowsecurity:true,relforcerowsecurity:true,policies:0}]);
  });
  for(const role of ['anon','authenticated']){
   it(`rejects ${role} reads and writes on ${table}`,async()=>{
    for(const sql of [`SELECT * FROM public.${table}`,`INSERT INTO public.${table} DEFAULT VALUES`,`UPDATE public.${table} SET id=id`,`DELETE FROM public.${table}`]){
     await expect(harness.pg.transaction(async tx=>{await tx.exec(`SET LOCAL ROLE ${role}`);return tx.exec(sql);})).rejects.toMatchObject({code:'42501'});
    }
   });
  }
  it(`allows server reads and all CRUD privileges on ${table}`,async()=>{
   await harness.pg.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE service_role');
    await tx.query(`SELECT * FROM public.${table}`);
    expect((await tx.query("SELECT has_table_privilege(current_user,$1,'SELECT') AND has_table_privilege(current_user,$1,'INSERT') AND has_table_privilege(current_user,$1,'UPDATE') AND has_table_privilege(current_user,$1,'DELETE') AS allowed",[`public.${table}`])).rows).toEqual([{allowed:true}]);
   });
  });
 }
 it('rejects activation without verified connection and organization',async()=>{
  await expect(harness.pg.exec("UPDATE payment_gateway_settings SET enabled=1 WHERE environment='live'")).rejects.toMatchObject({code:'23514'});
 });
 it('preserves exactly one existing owner and unique grant per order',async()=>{
  expect((await harness.pg.query("SELECT count(*)::integer AS owners FROM account_admin_roles WHERE role='owner' AND revoked_at IS NULL")).rows).toEqual([{owners:1}]);
  expect((await harness.pg.query("SELECT count(*)::integer AS constraints FROM pg_constraint WHERE conrelid='public.subscription_account_grants'::regclass AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (order_id)'")).rows).toEqual([{constraints:1}]);
 });
});
