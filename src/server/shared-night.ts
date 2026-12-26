import {AccountError,accountDb,digest,type Principal} from '@/lib/accounts';
import {legacySubscriptionStatements,subscriptionAccountLock} from '@/lib/subscriptions';
import {readPlatform} from '@/lib/store';
import {beginVoting,executeSharedAction,finishSharedResult,newSharedNight,openSharedSeat,sealBallot,sealNightPlan,timeoutSeat,type SharedNight} from '@/lib/jarimah-shared';
import {viewJarimah} from '@/lib/jarimah-room';
import type {JarimahRole} from '@/lib/jarimah-roles';
import {controlledNightKey,type SharedNightView} from '@/lib/shared-night-types';

interface StoredNight {controlledShared:true;opened:boolean;night:SharedNight}
interface Row {save_key:string;data:string|null;revision:number;mutation_id:string;title:string}
const privateStages=new Set(['plans','actions','result','votes','shot']);
const mutation=(value:unknown)=>{if(typeof value!=='string'||!/^[a-f0-9]{32}$/.test(value))throw new AccountError(400,'معرّف الحركة غير صالح.');return value;};
const keyOf=(value:unknown)=>{if(!controlledNightKey(value))throw new AccountError(400,'معرّف الليلة غير صالح.');return value;};
const readRow=(owner:string,key:string)=>accountDb().prepare('SELECT save_key,data,revision,mutation_id,title FROM player_saves WHERE owner_id=? AND save_key=?').bind(owner,key).first<Row>();
function stored(row:Row):StoredNight {if(!row.data)throw new AccountError(404,'حُذفت هذه الجلسة.');return JSON.parse(row.data);}
export function projectSharedNight(row:Row,reveal=false):SharedNightView {
  const state=stored(row),s=state.night,show=reveal&&state.opened&&privateStages.has(s.stage)&&!s.finished;
  const view=viewJarimah(s.game,show?{id:s.game.players[s.cursor].id,host:false}:{id:'host',host:true});
  if(!show&&!s.finished){view.step=null;view.nightStep=-1;}
  return {key:row.save_key,revision:row.revision,title:row.title,stage:s.stage,cursor:s.cursor,finished:s.finished,
    seatUntil:s.seatUntil,resultObservationId:show?s.resultObservationId:undefined,privateOpen:show,view};
}
export async function readSharedNight(user:Principal,key:unknown){
  const row=await readRow(user.id,keyOf(key));if(!row)throw new AccountError(404,'لم نجد هذه الجلسة في حسابك.');return projectSharedNight(row);
}

/** Only validated engine state reaches this transaction. Quota and initial save commit together. */
export async function persistSharedNightStart(user:Principal,key:string,night:SharedNight,mutationId:string,now=Date.now()){
  keyOf(key);mutation(mutationId);
  const db=accountDb(),existing=await readRow(user.id,key);
  if(existing)return projectSharedNight(existing);
  const args=[user.id,key,now,'shared:'+key,JSON.stringify({controlledShared:true,opened:false,night} satisfies StoredNight),mutationId,night.title,new Date(now).toISOString()] as const;
  const active=`EXISTS(SELECT 1 FROM player_accounts WHERE id=?1 AND status='active')`;
  const fresh=`NOT EXISTS(SELECT 1 FROM player_saves WHERE owner_id=?1 AND save_key=?2)`;
  const capacity=`(SELECT count(*) FROM player_saves WHERE owner_id=?1 AND data IS NOT NULL)<100`;
  const unrestricted=`(EXISTS(SELECT 1 FROM account_admin_roles WHERE account_id=?1 AND revoked_at IS NULL) OR EXISTS(SELECT 1 FROM subscription_account_grants WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?3 AND (expires_at IS NULL OR expires_at>?3)))`;
  const trial=`EXISTS(SELECT 1 FROM subscription_account_trials WHERE account_id=?1 AND revoked_at IS NULL AND starts_at<=?3 AND expires_at>?3)`;
  const admitted=`(${unrestricted} OR (${trial} AND EXISTS(SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind='jarimah' AND attempt_id=?4)))`;
  await db.batch([
    subscriptionAccountLock(user.id),...legacySubscriptionStatements(user.id),
    db.prepare(`INSERT INTO subscription_game_trial_uses(account_id,game_kind,slot,attempt_id,room_code,started_at)
      SELECT ?1,'jarimah',candidate.slot,?4,NULL,?3 FROM generate_series(1,3) AS candidate(slot)
      WHERE ${active} AND ${fresh} AND ${capacity} AND ${trial} AND NOT ${unrestricted}
      AND NOT EXISTS(SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind='jarimah' AND attempt_id=?4)
      AND NOT EXISTS(SELECT 1 FROM subscription_game_trial_uses WHERE account_id=?1 AND game_kind='jarimah' AND slot=candidate.slot)
      ORDER BY candidate.slot LIMIT 1 ON CONFLICT(account_id,game_kind,attempt_id) DO NOTHING`).bind(...args),
    db.prepare(`INSERT INTO player_saves(owner_id,save_key,data,revision,mutation_id,title,game,finished,updated_at)
      SELECT ?1,?2,?5,1,?6,?7,'jarimah',0,?8 WHERE ${active} AND ${fresh} AND ${capacity} AND ${admitted}
      ON CONFLICT(owner_id,save_key) DO NOTHING`).bind(...args),
  ]);
  const row=await readRow(user.id,key);if(row)return projectSharedNight(row);
  throw new AccountError(402,'اكتملت مبارياتك المجانية أو انتهت الباقة. رقِّ الباقة لليلة جديدة، أو استأنف جلسة محفوظة.');
}
export async function startControlledNight(user:Principal,body:Record<string,unknown>){
  const requestId=mutation(body.mutationId),{data}=await readPlatform(user.siteUserId);
  const config=data.games.find(g=>g.id===body.configId&&g.engine==='jarimah'&&g.enabled);
  if(!config)throw new AccountError(400,'هذه اللعبة غير متاحة الآن.');
  if(!Array.isArray(body.names)||body.names.length<3||body.names.length>10||body.names.some(n=>typeof n!=='string')||typeof body.title!=='string'||body.title.length>80)throw new AccountError(400,'راجع أسماء اللاعبين واسم الجلسة.');
  if(body.deck!==null&&body.deck!==undefined&&(!Array.isArray(body.deck)||body.deck.length>13))throw new AccountError(400,'راجع تشكيلة الأدوار.');
  let night:SharedNight;
  try{night=newSharedNight(config,data,body.times as SharedNight['game']['options'],body.names as string[],body.title,body.deck as JarimahRole[]|null);}
  catch(error){throw new AccountError(400,error instanceof Error?error.message:'راجع خيارات الليلة.');}
  const key=`samar-jarimah-${config.id}-v1--controlled--${(await digest(user.id+':'+requestId)).slice(0,32)}`;
  return persistSharedNightStart(user,key,night,requestId);
}
export async function actControlledNight(user:Principal,body:Record<string,unknown>,now=Date.now()){
  const key=keyOf(body.key),mutationId=mutation(body.mutationId),row=await readRow(user.id,key);
  if(!row)throw new AccountError(404,'لم نجد هذه الجلسة في حسابك.');
  const action=body.action;
  if(!['open','close','ack','choose','continue','vote','voting','tick','rename','delete'].includes(String(action)))throw new AccountError(400,'الحركة غير متاحة.');
  if(row.mutation_id===mutationId)return row.data?projectSharedNight(row,action==='open'||action==='choose'):null;
  if(!Number.isSafeInteger(body.revision)||body.revision!==row.revision)throw new AccountError(409,'تقدّمت الجلسة. حدّث الشاشة قبل المتابعة.');
  const state=stored(row);let next=state.night,opened=state.opened;
  try{
    if(action==='rename'){
      if(typeof body.title!=='string'||!body.title.trim()||body.title.trim().length>80)throw new Error('اكتب اسمًا من حرف إلى ٨٠ حرفًا.');
      next={...next,title:body.title.trim()};
    }else if(action==='delete')opened=false;
    else if(action==='close')opened=false;
    else if(next.finished)throw new Error('انتهت هذه الليلة.');
    else if(next.seatUntil&&next.seatUntil<=now){next=timeoutSeat(next);opened=false;}
    else if(next.stage==='discussion'&&next.game.deadline&&next.game.deadline<=now){next=beginVoting(next);opened=false;}
    else if(action==='tick')return projectSharedNight(row);
    else if(action==='open'){
      if(!privateStages.has(next.stage))throw new Error('لا توجد بطاقة خاصة الآن.');
      next=openSharedSeat(next,now);opened=true;
    }else if(action==='voting'){next=beginVoting(next);opened=false;}
    else {
      if(!opened)throw new Error('افتح شاشة اللاعب الحالي أولًا.');
      if(action==='ack')next=sealNightPlan(next,{});
      else if(action==='choose')next=executeSharedAction(next,body.move as Parameters<typeof executeSharedAction>[1]);
      else if(action==='continue')next=finishSharedResult(next,now);
      else if(action==='vote'){if(typeof body.target!=='string')throw new Error('اختر لاعبًا.');next=sealBallot(next,body.target);}
      else throw new Error('الحركة غير متاحة الآن.');
      opened=action==='choose'&&next.stage==='result';
    }
  }catch(error){throw new AccountError(400,error instanceof Error?error.message:'تعذّر تنفيذ الحركة.');}
  const db=accountDb(),value=action==='delete'?null:JSON.stringify({controlledShared:true,opened,night:next} satisfies StoredNight);
  const result=await db.prepare(`UPDATE player_saves SET data=?,revision=revision+1,mutation_id=?,title=?,finished=?,updated_at=?
    WHERE owner_id=? AND save_key=? AND revision=? AND data IS NOT NULL
    AND EXISTS(SELECT 1 FROM player_accounts WHERE id=? AND status='active')`)
    .bind(value,mutationId,next.title,Number(next.finished),new Date(now).toISOString(),user.id,key,row.revision,user.id).run();
  if(result.meta.changes!==1)throw new AccountError(409,'تقدّمت الجلسة. حدّث الشاشة قبل المتابعة.');
  return value?projectSharedNight({...row,data:value,revision:row.revision+1,mutation_id:mutationId,title:next.title},opened&&(action==='open'||action==='choose')):null;
}
