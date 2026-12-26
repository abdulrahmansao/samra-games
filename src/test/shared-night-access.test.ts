// @vitest-environment node
import {afterAll,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createPostgresHarness,type PostgresHarness} from './postgres-harness';
import {Database} from '@/server/d1';
import {activateSubscription} from '@/lib/subscriptions';
import {digest,type Principal} from '@/lib/accounts';
import {newSharedNight} from '@/lib/jarimah-shared';
import {actControlledNight,persistSharedNightStart,readSharedNight,startControlledNight} from '@/server/shared-night';
import {persistGameStart} from '@/lib/trial-access';
import {GET as readSave,POST as writeSave} from '@/server/api/saves';
import type {AppData,GameConfig} from '@/lib/types';
import type {SharedNightView} from '@/lib/shared-night-types';

const bridge=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{rpc:bridge.rpc}}));
let harness:PostgresHarness;
const db=new Database(),now=Date.now(),user:Principal={id:'shared-trial',name:'لاعب',email:'shared@example.test',emailVerified:true},other:Principal={id:'shared-other',name:'آخر'},token='b'.repeat(64);
const config={id:'night-fixture',engine:'jarimah',title:'ليلة اختبار',enabled:true,settings:{}} as GameConfig;
const data={} as AppData;
const createNight=()=>newSharedNight(config,data,{nightTime:15,discussionTime:15,voteTime:15},['أمل','نورة','محمد'],'ليلة الاختبار');
const key=(n:number)=>'samar-jarimah-night-fixture-v1--controlled--'+n.toString(16).padStart(32,'0');
const mutation=(n:number)=>n.toString(16).padStart(32,'0');
const start=(n:number)=>persistSharedNightStart(user,key(n),createNight(),mutation(n),now);
const used=()=>db.prepare("SELECT count(*) AS count FROM subscription_game_trial_uses WHERE account_id=? AND game_kind='jarimah'").bind(user.id).first<number>('count');
let sequence=1000;
async function act(s:SharedNightView,action:string,extra:Record<string,unknown>={},time=Date.now()){
  return (await actControlledNight(user,{key:s.key,revision:s.revision,mutationId:mutation(++sequence),action,...extra},time))!;
}
beforeAll(async()=>{
  harness=await createPostgresHarness();bridge.rpc.mockImplementation(harness.rpc);
  for(const p of [user,other])await db.prepare('INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?)').bind(p.id,p.name,p.email??'other@example.test',new Date(now).toISOString(),new Date(now).toISOString()).run();
  await db.prepare('INSERT INTO player_logins(token_hash,account_id,expires_at) VALUES(?,?,?)').bind(await digest(token),user.id,now+86400000).run();
},60_000);
beforeEach(async()=>{
  await harness.pg.exec('TRUNCATE subscription_game_trial_uses,subscription_account_trials,subscription_account_grants,subscription_trial_claims,subscription_grants,subscription_entitlements,subscription_orders,subscription_audit,game_rooms,player_saves CASCADE;');
  await activateSubscription(user,{planId:'trial12h',idempotencyKey:'shared-trial-claim'},now);
});
afterAll(async()=>{await harness?.close();});

describe('shared phone authority on actual Postgres',()=>{
  it('shares the three-match quota with connected rooms and retains it after deletion',async()=>{
    const first=await start(1);await start(2);
    const room={code:'739123',kind:'jarimah' as const,host_id:user.id,revision:1,created_at:new Date(now).toISOString()};
    await db.prepare('INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,?)').bind(room.code,room.kind,user.id,'غرفة','{}','{}',room.created_at,room.created_at).run();
    expect(await persistGameStart({row:room,state:{phase:'reveal'},seats:{},mutationId:'room-start',now})).toBe(true);
    expect(await used()).toBe(3);await expect(start(4)).rejects.toMatchObject({status:402});
    await act(first,'delete');await expect(start(1)).rejects.toMatchObject({status:404});
    await expect(start(5)).rejects.toMatchObject({status:402});expect(await used()).toBe(3);
  });
  it('deduplicates starts and concurrent last-slot attempts',async()=>{
    await Promise.all([start(1),start(1)]);expect(await used()).toBe(1);await start(2);
    const results=await Promise.allSettled([start(3),start(4)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(await used()).toBe(3);
    expect(await db.prepare('SELECT count(*) AS count FROM player_saves').first('count')).toBe(3);
  });
  it('returns only the current holder secret after explicit open and no secrets during handover/read',async()=>{
    let s=await start(1);expect(s.view.self).toBeNull();expect(s.view.players.every(p=>!p.initial&&!p.final)).toBe(true);expect(s.view.step).toBeNull();
    await expect(act(s,'ack')).rejects.toMatchObject({status:400});
    s=await act(s,'open');expect(s.privateOpen).toBe(true);expect(s.view.self?.initial).toBeTruthy();expect(s.view.players.every(p=>!p.initial&&!p.final)).toBe(true);
    const read=await readSharedNight(user,s.key);expect(read.privateOpen).toBe(false);expect(read.view.self).toBeNull();expect(JSON.stringify(read)).not.toContain('original');
    s=await act(s,'ack');expect(s.cursor).toBe(1);expect(s.view.self).toBeNull();expect(s.privateOpen).toBe(false);
    await expect(readSharedNight(other,s.key)).rejects.toMatchObject({status:404});await expect(actControlledNight(other,{key:s.key,revision:s.revision,mutationId:mutation(55),action:'open'})).rejects.toMatchObject({status:404});
  });
  it('rejects stale actions, deduplicates retries, and never accepts replacement state',async()=>{
    let s=await start(1);s=await act(s,'open');
    const command={key:s.key,revision:s.revision,mutationId:mutation(90),action:'ack',value:{finished:true,game:{current:{}}}};
    const next=(await actControlledNight(user,command))!;expect(next.stage).toBe('plans');expect(next.cursor).toBe(1);
    const retry=(await actControlledNight(user,command))!;expect(retry.revision).toBe(next.revision);expect(retry.cursor).toBe(1);
    await expect(actControlledNight(user,{...command,mutationId:mutation(91)})).rejects.toMatchObject({status:409});expect(await used()).toBe(1);
  });
  it('blocks generic save reads and writes to controlled records, even for paid accounts',async()=>{
    const s=await start(1),headers={cookie:'samar_player='+token,origin:'https://samra.test','content-type':'application/json'};
    const response=await readSave(new Request('https://samra.test/api/saves?key='+encodeURIComponent(s.key),{headers}));expect(response.status).toBe(403);expect(await response.text()).not.toContain('original');
    await db.prepare('INSERT INTO subscription_account_grants(id,account_id,idempotency_key,kind,starts_at,created_at) VALUES(?,?,?,?,?,?)').bind('shared-paid',user.id,'shared-paid','admin',now,now).run();
    for(const action of ['set','delete'])expect((await writeSave(new Request('https://samra.test/api/saves',{method:'POST',headers,body:JSON.stringify({action,key:s.key,revision:s.revision,mutationId:'generic-save-123',value:{finished:true}})}))).status).toBe(403);
    expect((await readSharedNight(user,s.key)).finished).toBe(false);
  });
  it('allows an admitted match to finish after trial expiry, without spending another match',async()=>{
    let s=await start(1);await db.prepare('UPDATE subscription_account_trials SET starts_at=?,expires_at=? WHERE account_id=?').bind(now-86400000,now-1,user.id).run();
    await expect(start(2)).rejects.toMatchObject({status:402});
    for(let guard=0;!s.finished&&guard<100;guard++){
      if(s.stage==='discussion'){s=await act(s,'voting');continue;}
      s=await act(s,'open');
      if(s.stage==='plans')s=await act(s,'ack');
      else if(s.stage==='actions')s=await act(s,'tick',{},s.seatUntil!+1);
      else if(s.stage==='result')s=await act(s,'continue');
      else if(s.stage==='votes'||s.stage==='shot')s=await act(s,'tick',{},s.seatUntil!+1);
    }
    expect(s.finished).toBe(true);expect(s.view.players.every(p=>!!p.initial&&!!p.final)).toBe(true);expect(await used()).toBe(1);
  });
  it('validates invalid starts before the ledger and keeps owner matches unrestricted',async()=>{
    await expect(startControlledNight(user,{action:'start',mutationId:mutation(1),configId:'missing-game',names:['أ','أ','ب'],title:'x',times:{nightTime:1},deck:null})).rejects.toMatchObject({status:400});expect(await used()).toBe(0);
    for(let i=1;i<=4;i++)await persistSharedNightStart({id:harness.ownerId,name:'المالك'},key(i),createNight(),mutation(i),now);
    expect(await used()).toBe(0);
  });
});
