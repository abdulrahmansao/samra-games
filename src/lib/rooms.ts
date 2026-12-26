import {persistGameStart} from './trial-access';
import {startsNewTrialMatch} from './trial-policy';
import {publicScreen} from './public-screen';
import type {ScreenPairing} from './screen-types';
import type { Principal } from './accounts';
import type { AppData,GameConfig } from './types';
import {initializeGuess,actGuess,viewGuess,guessCanJoin,guessClockAt,settleGuessClock} from './guess-room';
import {initializeSalfa,actSalfa,viewSalfa,salfaCanJoin,salfaClockAt,settleSalfaClock} from './salfa-room';
import {revealedWordCount} from './letters-reveal';
import {initializeHive,actHive,viewHive,hiveCanJoin,hiveClockAt,settleHiveClock} from './hive-room';
import {initializeLetters,actLetters,viewLetters,lettersClockAt,settleLettersClock,readLettersModeratorQuestion,type LettersState,lettersCanJoin,lettersRevealTimeline} from './letters-room';
import {initializeTeamQuiz,actTeamQuiz,viewTeamQuiz,quizCanJoin,quizClockAt,settleQuizClock} from './quiz-room';
import {initializeWords, actWords, viewWords, wordsCanJoin, wordActorReading} from './word-room';
import {initializeJarimah,actJarimah,viewJarimah} from './jarimah-room';
import { AccountError, accountDb } from './accounts';
import { initializeMafia, actMafia, viewMafia } from './mafia-room';
import { initializeLive, actLive, viewLive, settleLiveClock } from './live-room';
import { readPlatform } from './store';
import { normalizeRoomCode, type RoomActor, type RoomEnvelope, type RoomKind } from './room-types';

interface Seat { hash: string; accountId: string|null; seen: string[] }
interface RecordRow {code:string;kind:RoomKind;archive_of:string|null;host_id:string;title:string;state_json:string;seats_json:string;revision:number;created_at:string;updated_at:string;}
type Seats=Record<string, Seat>;
interface RoomProtocol {
  initialize:(config:GameConfig,options:any,platform:AppData)=>any;
  advance:(state:any,actor:RoomActor,action:string,payload:any)=>any;
  project:(state:any,actor:RoomActor)=>any;
  capacity:(state:any)=>number;
  canJoin?:(state:any)=>boolean;
  nextClockAt?:(state:any)=>number;
  settleClock?:(state:any)=>any;
}
const protocols:Record<RoomKind,RoomProtocol>={
  guess:{initialize:initializeGuess,advance:actGuess,project:viewGuess,capacity:()=>2,canJoin:guessCanJoin,nextClockAt:guessClockAt,settleClock:settleGuessClock},
  salfa:{initialize:initializeSalfa,advance:actSalfa,project:viewSalfa,capacity:s=>s.maxPlayers,canJoin:salfaCanJoin,nextClockAt:salfaClockAt,settleClock:settleSalfaClock},
  hive:{initialize:initializeHive,advance:actHive,project:viewHive,capacity:()=>60,canJoin:hiveCanJoin,nextClockAt:hiveClockAt,settleClock:settleHiveClock},
  letters:{initialize:initializeLetters,advance:actLetters,project:viewLetters,capacity:()=>60,canJoin:lettersCanJoin,nextClockAt:lettersClockAt,settleClock:settleLettersClock},
  crime:{initialize:initializeMafia,advance:actMafia,project:viewMafia,capacity:()=>16},
  live:{initialize:initializeLive,advance:actLive,project:viewLive,capacity:s=>Math.min(60,s.maxPlayers||40),settleClock:settleLiveClock,nextClockAt:s=>s.phase==='question'?s.deadline:s.phase==='reveal'?s.autoNextAt:0},
  quiz:{initialize:initializeTeamQuiz,advance:actTeamQuiz,project:viewTeamQuiz,capacity:()=>60,canJoin:quizCanJoin,nextClockAt:quizClockAt,settleClock:settleQuizClock},
  words:{initialize:initializeWords,advance:actWords,project:viewWords,capacity:()=>48,canJoin:wordsCanJoin},
  jarimah:{initialize:initializeJarimah,advance:actJarimah,project:viewJarimah,capacity:s=>Math.min(10,s.maxPlayers||10)},
};
function isRoomKind(value:unknown):value is RoomKind{return typeof value==='string'&&Object.hasOwn(protocols,value);}
const cleanId=(value:unknown)=>typeof value==='string'&&/^[a-zA-Z0-9_-]{8,90}$/.test(value)?value:'';
function roomCode(value:unknown){
  const code=normalizeRoomCode(String(value??''));
  if(!/^\d{6}$/.test(code))throw new AccountError(400,'أدخل رمز الغرفة المكوّن من ستة أرقام.');
  return code;
}
async function rowFor(code:string):Promise<RecordRow> {
  const row=await accountDb().prepare('SELECT * FROM game_rooms WHERE code=?').bind(code).first<RecordRow>();
  if(!row)throw new AccountError(404,'لم نجد هذه الغرفة. راجع الرمز مع المضيف.');
  return row;
}
async function hash(value:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
async function deviceHash(key:string|null){
  if(!key || !/^[a-f0-9]{64}$/.test(key))return null;
  return hash(key);
}
function identify(row:Pick<RecordRow,'host_id'>,seats:Seats,user:Principal|null,tokenHash:string|null):RoomActor|null{
  if(user?.id===row.host_id)return {id:'_host',host:true};
  for(const [id,seat] of Object.entries(seats)){
    if(id==='_host')continue;
    if(seat.accountId ? user?.id===seat.accountId : !user && tokenHash!==null && seat.hash===tokenHash)return {id,host:false};
  }
  return null;
}
function turnKey(state:any):string {return [state.phase,state.round??'',state.index??'',state.nightStep??'',state.stageSeq??'',state.startedAt??''].join(':');}
// Keep only revision markers and timer boundaries, never a private player's view.
interface RoomMarker { revision:number; created:string; deadlines:number[]; settleAt:number; reveal:ReturnType<typeof lettersRevealTimeline>; }
const roomMarkers=new Map<string,RoomMarker>();
function markRoom(row:RecordRow,state:any){
  const settleAt=row.archive_of?0:protocols[row.kind].nextClockAt?.(state)??0;
  const marker={revision:row.revision,created:row.created_at,deadlines:[state.deadline,state.active?.deadline,state.active?.friendUntil,state.active?.bellOpensAt].filter(n=>typeof n==='number'&&n>0),settleAt:settleAt||0,reveal:row.kind==='letters'?lettersRevealTimeline(state):null};
  roomMarkers.delete(row.code);
  if(roomMarkers.size>=256)roomMarkers.delete(roomMarkers.keys().next().value!);
  roomMarkers.set(row.code,marker);
  return marker;
}
function pollTag(marker:RoomMarker,actor:RoomActor){
  const now=Date.now(),passed=marker.deadlines.map(n=>Number(n<=now)).join('');
  const time=marker.reveal;
  const wordTag=time?'/'+revealedWordCount(time.count,time.start,now):'';
  return '"'+[marker.created,marker.revision,actor.id,passed].join('/')+wordTag+'"';
}
function envelope(row:RecordRow,state:any,actor:RoomActor):RoomEnvelope & {turnKey:string}{
  return {code:row.code,kind:row.kind,playerId:actor.id,host:actor.host,revision:row.revision,updatedAt:row.updated_at,turnKey:turnKey(state),pollTag:pollTag(markRoom(row,state),actor),
    introEnabled:state._introEnabled!==false,...(state._soundEnabled===false?{soundEnabled:false}:{}),readOnly:!!row.archive_of,archiveOf:row.archive_of,archivedCode:state._lastArchiveCode,view:protocols[row.kind].project(state,actor)};
}
function asGameError(error:unknown):never{
  const message=error instanceof Error?error.message:'';
  throw new AccountError(400,/[\u0600-\u06ff]/.test(message)?message:'تعذّر تنفيذ هذه الحركة في المرحلة الحالية.');
}
export async function createGameRoom(user:Principal|null,body:Record<string,unknown>){
  if(!user)throw new AccountError(401,'سجّل الدخول بحسابك لإنشاء غرفة وحفظها.');
  const kind=body.kind;const requestId=cleanId(body.requestId);
  if(!isRoomKind(kind)||!requestId)throw new AccountError(400,'إعدادات الغرفة غير صالحة.');
  const {data}=await readPlatform(user.siteUserId);
  const config=data.games.find(g=>g.id===body.configId&&g.engine===kind&&g.enabled);
  if(!config)throw new AccountError(400,'هذه اللعبة غير متاحة الآن.');
  const options=body.options??{};
  if(typeof options!=='object'||Array.isArray(options))throw new AccountError(400,'راجع إعدادات الجولة.');
  let state:any;
  try{state=protocols[kind].initialize(config,options,data);}catch(e){asGameError(e);}
  state._introEnabled=config.settings.introEnabled!==false && (options as Record<string,unknown>).introEnabled!==false;
  if((kind==='hive'||kind==='salfa'||kind==='guess')&&config.settings.soundEnabled===false)state._soundEnabled=false;
  const proposedTitle=(options as Record<string,unknown>).title;
  if(proposedTitle!==undefined)state.title=cleanRoomTitle(proposedTitle);
  const db=accountDb(), stamp=new Date().toISOString();
  const createFingerprint=await hash(user.id+':'+requestId);
  const seats:Seats={_host:{accountId:user.id,hash:createFingerprint,seen:[]}};
  for(let n=0;n<6;n++){
    const value=await hash(createFingerprint+':'+n);
    const code=String(100000+(parseInt(value.slice(0,10),16)%900000));
    const created=await db.prepare(`INSERT OR IGNORE INTO game_rooms (code,kind,host_id,title,state_json,seats_json,revision,created_at,updated_at)
      SELECT ?,?,?,?,?,?,1,?,? WHERE NOT EXISTS(SELECT 1 FROM game_rooms WHERE archive_of=?)`)
      .bind(code,kind,user.id,state.title,JSON.stringify(state),JSON.stringify(seats),stamp,stamp,code).run();
    const row=await db.prepare('SELECT * FROM game_rooms WHERE code=?').bind(code).first<RecordRow>();
    if(row && (created.meta.changes||row.host_id===user.id&&JSON.parse(row.seats_json)._host?.hash===createFingerprint)){
      return envelope(row,JSON.parse(row.state_json),{id:'_host',host:true});
    }
  }
  throw new AccountError(503,'تعذّر حجز رمز جديد، أعد المحاولة.');
}
async function persist(row:RecordRow,state:any,seats:Seats,mutationId:string){
  const stamp=new Date().toISOString();
  const saved=await accountDb().prepare('UPDATE game_rooms SET state_json=?, seats_json=?, revision=revision+1, updated_at=?,last_mutation=? WHERE code=? AND revision=?')
    .bind(JSON.stringify(state),JSON.stringify(seats),stamp,mutationId,row.code,row.revision).run();
  return saved.meta.changes===1 ? {...row,revision:row.revision+1,updated_at:stamp} : null;
}
export async function claimWordActor(user:Principal|null,body:Record<string,unknown>){
  const code=roomCode(body.code),token=body.token;
  const binding=await deviceHash(typeof body.deviceKey==='string'?body.deviceKey:null);
  if(typeof token!=='string'||!/^[0-9a-f]{48}$/.test(token)||!binding)
    throw new AccountError(400,'افتح رابط الممثّل من رمز الدور الحالي.');
  for(let attempt=0;attempt<7;attempt++){
    const row=await rowFor(code),now=Date.now();
    if(row.kind!=='words'||row.archive_of)throw new AccountError(410,'انتهت صلاحية بطاقة الممثّل.');
    const s:ReturnType<typeof initializeWords>=JSON.parse(row.state_json);
    const invite=s.actorInvite;
    if(s.mode!=='host'||!s.scene||!invite||invite.token!==token||now>=invite.expiresAt||
        !['ready','playing','paused'].includes(s.phase)||(s.phase==='playing'&&s.deadline<=now))
      throw new AccountError(410,'انتهى هذا الرمز. اطلب من المضيف رمز الدور الحالي.');
    if(user?.id===row.host_id)throw new AccountError(403,'هذه البطاقة لجوال الممثّل. استخدم شاشة المضيف لإدارة الدور.');
    if(invite.deviceHash){
      if(invite.deviceHash!==binding)throw new AccountError(409,'فُتحت هذه البطاقة على جوال آخر. يقدر المضيف إصدار رمز بديل.');
      return wordActorReading(s,now);
    }
    // Claim and invalidate competing devices via the same room revision used for host actions.
    invite.deviceHash=binding;
    if(await persist(row,s,JSON.parse(row.seats_json),'word-actor-claim'))return wordActorReading(s,now);
  }
  throw new AccountError(409,'تغيّر الدور أثناء فتح البطاقة. افتح رمز الدور الحالي.');
}
export async function joinGameRoom(user:Principal|null,body:Record<string,unknown>){
  const code=roomCode(body.code);
  const name=typeof body.name==='string'?body.name.trim().replace(/\s+/g,' '):'';
  const keyHash=await deviceHash(typeof body.deviceKey==='string'?body.deviceKey:null);
  if(!name || name.length>32 || !keyHash)throw new AccountError(400,'أدخل اسمًا من حرف إلى ٣٢ حرفًا وأعد المحاولة.');
  const retryUntil=Date.now()+10_000;
  for(let i=0;i<20;i++){
    const row=await rowFor(code), state=JSON.parse(row.state_json), seats:Seats=JSON.parse(row.seats_json);
    const existing=identify(row,seats,user,keyHash);
    if(existing)return envelope(row,state,existing);
    if(row.archive_of||state.phase!=='lobby'||protocols[row.kind].canJoin?.(state)===false)throw new AccountError(409,'بدأت الجولة. يمكن للاعبين المسجلين فيها فقط العودة إليها.');
    const capacity=protocols[row.kind].capacity(state);
    if(state.players.length>=capacity)throw new AccountError(409,'اكتملت الغرفة.');
    if(state.players.some((p:{name:string})=>p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw new AccountError(409,'هذا الاسم موجود في الغرفة. اختر اسمًا مميزًا لك.');
    const id=crypto.randomUUID();
    seats[id]={hash:keyHash,accountId:user?.id??null,seen:[]};
    state.players.push({id,name});
    const next=await persist(row,state,seats,'join-'+id);
    if(next)return envelope(next,state,{id,host:false});
    // Retry only a proven revision conflict, never an unknown database outcome.
    // Spread devices across time instead of repeating the same seven collisions.
    if(i<19&&Date.now()<retryUntil){
      const spread=Math.min(800,40*2**Math.min(i,5));
      await new Promise(resolve=>setTimeout(resolve,40+Math.floor(Math.random()*spread)));
    }else break;
  }
  throw new AccountError(409,'الغرفة تستقبل لاعبين الآن. انتظر لحظة ثم اضغط الانضمام مجددًا؛ لن يتكرر مقعدك.');
}
async function touchPresence(code:string,playerId:string,now:number){
  await accountDb().prepare('INSERT INTO room_presence(code,player_id,last_seen) VALUES(?,?,?) ON CONFLICT(code,player_id) DO UPDATE SET last_seen=excluded.last_seen WHERE room_presence.last_seen < ?')
    .bind(code,playerId,now,now-10000).run();
}
export function getGameRoom(user:Principal|null,code:unknown,device:string|null,heartbeat?:boolean):Promise<RoomEnvelope>;
export function getGameRoom(user:Principal|null,code:unknown,device:string|null,heartbeat:boolean,knownTag:string|null):Promise<RoomEnvelope|null>;
export async function getGameRoom(user:Principal|null,code:unknown,device:string|null,heartbeat=false,knownTag?:string|null){
  const parsedCode=roomCode(code),tokenHash=await deviceHash(device);
  const marker=roomMarkers.get(parsedCode);
  let changedRow:RecordRow|undefined;
  if(marker && knownTag?.startsWith('"'+marker.created+'/'+marker.revision+'/') && (!marker.settleAt||marker.settleAt>Date.now())){
    // An unchanged poll carries only membership metadata. A changed revision returns the
    // state in this same trip instead of doing a second database request for every move.
    const row=await accountDb().prepare(`SELECT code,kind,archive_of,host_id,title,seats_json,revision,created_at,updated_at,
      CASE WHEN revision=? AND created_at=? THEN NULL ELSE state_json END AS state_json
      FROM game_rooms WHERE code=?`).bind(marker.revision,marker.created,parsedCode).first<Omit<RecordRow,'state_json'>&{state_json:string|null}>();
    if(!row)throw new AccountError(404,'لم نجد هذه الغرفة. راجع الرمز مع المضيف.');
    if(row){
      const actor=identify(row,JSON.parse(row.seats_json),user,tokenHash);
      if(!actor)throw new AccountError(403,'انضم إلى الغرفة باسمك أولًا.');
      const presence=heartbeat&&row.kind==='quiz'&&!row.archive_of;
      if(row.state_json!==null)changedRow={...row,state_json:row.state_json};
      else if(knownTag===pollTag(marker,actor) && !(presence&&actor.host)){
        if(presence)await touchPresence(parsedCode,actor.id,Date.now());
        return null;
      }
    }
  }
  let row=changedRow??await rowFor(parsedCode);
  let actor:RoomActor|null=null,state:any;
  for(let attempt=0;;attempt++){
    const seats:Seats=JSON.parse(row.seats_json);
    actor=identify(row,seats,user,tokenHash);
    if(!actor)throw new AccountError(403,'انضم إلى الغرفة باسمك أولًا.');
    state=JSON.parse(row.state_json);
    const settleClock=protocols[row.kind].settleClock;
    if(!settleClock||row.archive_of)break;
    const next=settleClock(state);
    if(state===next)break;
    const saved=await persist(row,next,seats,row.kind+'-clock');
    if(saved){row=saved;state=next;break;}
    if(attempt>=6)throw new AccountError(409,'يتحدّث السؤال. حاول مجددًا.');
    row=await rowFor(parsedCode);
  }
  const response=envelope(row,state,actor);
  if(row.kind!=='quiz'||row.archive_of)return response;
  const now=Date.now(),db=accountDb();
  if(heartbeat && !actor.host){
    await touchPresence(row.code,actor.id,now);
  }
  if(actor.host){
    const result=await db.prepare('SELECT player_id,last_seen FROM room_presence WHERE code=?').bind(row.code).all<{player_id:string;last_seen:number}>();
    const times=new Map(result.results.map(p=>[p.player_id,p.last_seen]));
    response.view.players=response.view.players.map((p:{id:string})=>({...p,lastSeen:times.get(p.id)??null,connected:now-(times.get(p.id)??0)<45000}));
  }
  return response;
}
async function archiveAndRestart(row:RecordRow,next:any,seats:Seats,mutationId:string,admit=false){
  for(let attempt=0;attempt<5;attempt++){
    const code=String(100000+(crypto.getRandomValues(new Uint32Array(1))[0]%900000));
    const stamp=new Date().toISOString(),db=accountDb();
    next._lastArchiveCode=code;
    try{
      if(admit){
        const saved=await persistGameStart({row,state:next,seats,mutationId,archiveCode:code});
        return saved?{...row,revision:row.revision+1,updated_at:stamp}:null;
      }
      const result=await db.batch([
        db.prepare(`INSERT INTO game_rooms(code,kind,host_id,title,state_json,seats_json,revision,last_mutation,created_at,updated_at,archive_of)
          SELECT ?,kind,host_id,title,state_json,seats_json,revision,last_mutation,created_at,updated_at,code FROM game_rooms WHERE code=? AND revision=? AND NOT EXISTS(SELECT 1 FROM game_rooms WHERE archive_of=?)`)
          .bind(code,row.code,row.revision,code),
        db.prepare('UPDATE game_rooms SET state_json=?,seats_json=?,revision=revision+1,updated_at=?,last_mutation=? WHERE code=? AND revision=? AND EXISTS(SELECT 1 FROM game_rooms WHERE code=? AND archive_of=?)')
          .bind(JSON.stringify(next),JSON.stringify(seats),stamp,mutationId,row.code,row.revision,code,row.code),
      ]);
      if (!result[0].meta.changes && !result[1].meta.changes) {
        if ((await rowFor(row.code)).revision!==row.revision) return null;
        continue;
      }
      return result[1].meta.changes===1?{...row,revision:row.revision+1,updated_at:stamp}:null;
    }catch(e){if(!/unique|23505/i.test(String(e)))throw e;}
  }
  throw new AccountError(503,'تعذّر حفظ نتيجة الجولة السابقة. أعد المحاولة.');
}
export async function moveGameRoom(user:Principal|null,key:string|null,body:Record<string,unknown>){
  const code=roomCode(body.code),mutationId=cleanId(body.mutationId),tokenHash=await deviceHash(key);
  if(!mutationId||typeof body.action!=='string'||body.action.length>35)throw new AccountError(400,'طلب الحركة غير صالح.');
  for(let i=0;i<7;i++){
    const row=await rowFor(code), state=JSON.parse(row.state_json),seats:Seats=JSON.parse(row.seats_json);
    const actor=identify(row,seats,user,tokenHash);
    if(!actor)throw new AccountError(403,'أعد الانضمام إلى الغرفة.');
    if(row.archive_of)throw new AccountError(409,'هذه نتيجة مؤرشفة. افتح الغرفة الأصلية للعب جولة جديدة.');
    const seat=seats[actor.id];
    if(seat.seen.includes(mutationId))return envelope(row,state,actor);
    if(body.turnKey!==turnKey(state))throw new AccountError(409,'تغيّرت المرحلة. راجع الشاشة المحدّثة.');
    let next:any;
    const wasFinished=state.phase==='finished',introEnabled=state._introEnabled!==false;
    const beforeBoundary={phase:state.phase,seriesId:state.seriesId};
    try{next=protocols[row.kind].advance(state,actor,body.action,body.payload??{});}catch(e){asGameError(e);}
    // Removing a lobby participant also revokes their account/device seat.
    // This prevents stale history membership and lets them rejoin with a new
    // seat if the host admits them again while the lobby remains open.
    if((row.kind==='guess'||row.kind==='salfa')&&body.action==='kick'){
      for(const id of Object.keys(seats))if(id!=='_host'&&!next.players.some((player:{id:string})=>player.id===id))delete seats[id];
    }
    next._introEnabled=introEnabled;
    if(state._display)next._display=state._display;
    if(state._soundEnabled===false)next._soundEnabled=false;
    seat.seen=[...seat.seen.slice(-15),mutationId];
    const restarted=wasFinished&&next.phase!=='finished'&&!(row.kind==='letters'&&body.action==='adjustCell');
    const admit=actor.host&&startsNewTrialMatch(row.kind,beforeBoundary,next,body.action);
    // Admission, trial consumption and the accepted game revision share one database transaction.
    const saved=restarted?await archiveAndRestart(row,next,seats,mutationId,admit)
      :admit?(await persistGameStart({row,state:next,seats,mutationId})?{...row,revision:row.revision+1,updated_at:new Date().toISOString()}:null)
      :await persist(row,next,seats,mutationId);
    if(saved)return envelope(saved,next,actor);
  }
  throw new AccountError(409,'وصلت عدة حركات معًا. أعد المحاولة.');
}
function cleanRoomTitle(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80)
    throw new AccountError(400,'اكتب اسمًا للجلسة بين حرف و٨٠ حرفًا.');
  return value.trim().replace(/\s+/g,' ');
}

// History edits affect this room only, including when it is an individual archived match.
export async function manageGameRoom(user: Principal|null, body: Record<string,unknown>) {
  if (!user) throw new AccountError(401,'سجّل الدخول لإدارة جلساتك.');
  const row=await rowFor(roomCode(body.code));
  if (row.host_id!==user.id) throw new AccountError(403,'إدارة سجل الجلسة للمضيف فقط.');
  if (row.revision!==body.revision) throw new AccountError(409,'تغيّرت الجلسة. حدّث السجل وراجعها قبل المحاولة مجددًا.');
  const db=accountDb();
  let changed=0;
  if (body.op==='rename') {
    const title=cleanRoomTitle(body.title);
    const state=JSON.parse(row.state_json);
    state.title=title;
    if (state.options && typeof state.options.title==='string') state.options.title=title;
    const result=await db.prepare('UPDATE game_rooms SET title=?,state_json=?,revision=revision+1,updated_at=? WHERE code=? AND host_id=? AND revision=?')
      .bind(title,JSON.stringify(state),new Date().toISOString(),row.code,user.id,row.revision).run();
    changed=result.meta.changes??0;
  } else if (body.op==='delete') {
    const [,removed]=await db.batch([
      db.prepare('DELETE FROM room_presence WHERE code=? AND EXISTS(SELECT 1 FROM game_rooms WHERE code=? AND host_id=? AND revision=?)').bind(row.code,row.code,user.id,row.revision),
      db.prepare('DELETE FROM game_rooms WHERE code=? AND host_id=? AND revision=?').bind(row.code,user.id,row.revision),
    ]);
    changed=removed.meta.changes??0;
  }
  if (!changed) throw new AccountError(409,'تغيّرت الجلسة. حدّث السجل وأعد المحاولة.');
  return {code:row.code};
}
export async function myRooms(user:Principal|null){
  if(!user)return [];
  const q=await accountDb().prepare(`SELECT code,kind,title,revision,archive_of AS archiveOf,host_id= ? AS host,json_extract(state_json,'$.phase') AS phase,
    json_array_length(state_json,'$.players') AS players,updated_at AS updatedAt FROM game_rooms
    WHERE host_id=? OR EXISTS (SELECT 1 FROM json_each(seats_json) s WHERE json_extract(s.value,'$.accountId')=?)
    ORDER BY updated_at DESC LIMIT 100`).bind(user.id,user.id,user.id).all();
  return q.results;
}

/** The public board and the reader use separate projections, even for the same signed-in host. */
export async function getLettersReader(user:Principal|null,code:unknown) {
  if (!user) throw new AccountError(401,'سجّل الدخول على جوالك بحساب المضيف الذي أنشأ الجلسة.');
  const row=await rowFor(roomCode(code));
  if (row.host_id!==user.id) throw new AccountError(403,'شاشة القراءة خاصة بحساب مضيف هذه الجلسة.');
  if (row.archive_of || row.kind!=='letters') throw new AccountError(410,'شاشة القراءة متاحة لجلسة حروف وألوف الجارية فقط.');
  const state:LettersState=JSON.parse(row.state_json);
  if (!state.options.hostHandsetOnly) throw new AccountError(409,'عند إنشاء الجلسة اختر عرض السؤال على جوال المضيف.');
  return {code:row.code,title:state.title,phase:state.phase,question:readLettersModeratorQuestion(state)};
}

interface ScreenAccess {pairHash:string;pairExpiresAt:number;expiresAt:number;tokenHash?:string;}
const SCREEN_LIFETIME=12*60*60*1000;
function screenSecret(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
function equalDigest(a:string,b:string){let diff=a.length^b.length;for(let i=0;i<64;i++)diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return diff===0;}
function screenOwner(row:RecordRow,user:Principal|null){
  if(!user||row.host_id!==user.id)throw new AccountError(403,'ربط شاشة العرض وإيقافها متاحان لمضيف الجلسة فقط.');
  if(row.archive_of)throw new AccountError(410,'افتح الجلسة الأصلية لربط شاشة العرض.');
}
export async function manageRoomScreen(user:Principal|null,rawCode:unknown,op:'issue'|'revoke'|'status',replaceExisting=true){
  const code=roomCode(rawCode);
  for(let attempt=0;attempt<7;attempt++){
    const row=await rowFor(code);screenOwner(row,user);
    const state=JSON.parse(row.state_json),old:ScreenAccess|undefined=state._display,now=Date.now();
    if(op==='status')return {active:!!old?.tokenHash&&old.expiresAt>now,expiresAt:old?.expiresAt??null};
    let pairing:ScreenPairing|undefined;
    if(op==='revoke')delete state._display;
    else {
      // Recheck after every CAS retry: another tab may have paired since the UI read status.
      if(!replaceExisting&&old?.tokenHash&&old.expiresAt>now)throw new AccountError(409,'توجد شاشة مرتبطة بالفعل. اختر فصلها وربط شاشة أخرى إذا أردت استبدالها.');
      const pairCode=String(10000000+(crypto.getRandomValues(new Uint32Array(1))[0]%90000000));
      state._display={pairHash:await hash(code+':'+pairCode),pairExpiresAt:now+10*60*1000,expiresAt:now+SCREEN_LIFETIME} satisfies ScreenAccess;
      pairing={pairCode,pairExpiresAt:state._display.pairExpiresAt,screenExpiresAt:state._display.expiresAt};
    }
    if(await persist(row,state,JSON.parse(row.seats_json),'screen-'+op))return pairing??{active:false};
  }
  throw new AccountError(409,'تغيّرت الجلسة. أعد محاولة ربط الشاشة.');
}
/** One-time pairing grants only the separate public projection; it never creates a player seat. */
export async function pairRoomScreen(rawCode:unknown,rawPairCode:unknown){
  const code=roomCode(rawCode),pairCode=normalizeRoomCode(String(rawPairCode??''));
  if(!/^\d{8}$/.test(pairCode))throw new AccountError(400,'اكتب رمز ربط الشاشة المكوّن من ثمانية أرقام.');
  const pairHash=await hash(code+':'+pairCode),token=screenSecret(),tokenHash=await hash(token);
  for(let attempt=0;attempt<7;attempt++){
    const row=await rowFor(code),state=JSON.parse(row.state_json),access:ScreenAccess|undefined=state._display,now=Date.now();
    if(row.archive_of||!access||access.tokenHash||access.pairExpiresAt<=now||access.expiresAt<=now||!equalDigest(access.pairHash,pairHash))
      throw new AccountError(403,'رمز الربط غير صالح أو انتهى. اطلب رمزًا جديدًا من المضيف.');
    access.tokenHash=tokenHash;access.pairHash='';access.pairExpiresAt=0;
    if(await persist(row,state,JSON.parse(row.seats_json),'screen-pair'))return {code,token,expiresAt:access.expiresAt};
  }
  throw new AccountError(409,'تغيّرت الجلسة أثناء الربط. أعد المحاولة.');
}
export async function getRoomScreen(user:Principal|null,rawCode:unknown,token:string|null){
  const code=roomCode(rawCode),tokenHash=token&&/^[a-f0-9]{64}$/.test(token)?await hash(token):null;
  let row=await rowFor(code),state:any;
  for(let attempt=0;;attempt++){
    state=JSON.parse(row.state_json);
    const access:ScreenAccess|undefined=state._display;
    if(row.archive_of)throw new AccountError(410,'انتهت شاشة العرض لهذه الجلسة.');
    // Even the authenticated host gets this whitelist DTO, never the host/player envelope.
    if(user?.id!==row.host_id&&(!access?.tokenHash||access.expiresAt<=Date.now()||!tokenHash||!equalDigest(access.tokenHash,tokenHash)))
      throw new AccountError(403,'اربط هذه الشاشة برمز يصدره مضيف الجلسة.');
    const next=protocols[row.kind].settleClock?.(state);
    if(!next||next===state)break;
    if(state._display)next._display=state._display;
    const saved=await persist(row,next,JSON.parse(row.seats_json),row.kind+'-clock');
    if(saved){row=saved;state=next;break;}
    if(attempt>=6)throw new AccountError(409,'تتحدث الشاشة. أعد المحاولة.');
    row=await rowFor(code);
  }
  return publicScreen(row.code,row.kind,state);
}
