import { actJarimah, initializeJarimah, viewJarimah, type JarimahState } from './jarimah-room';
import { type JarimahRole } from './jarimah-roles';
import type { AppData, GameConfig } from './types';

type SharedStage = 'plans' | 'actions' | 'result' | 'notes' | 'discussion' | 'votes' | 'shot' | 'finished';
type Move = {target?:string;second?:string;center?:number;centers?:number[];skip?:boolean};
export interface NightPlan { copy?:string; move?:Move }
export interface SharedNight {
  mode:'jarimah-shared-v1'; title:string; stage:SharedStage; cursor:number; finished:boolean;
  game:JarimahState; plans:Record<string,NightPlan>; seatUntil:number|null;
  // Missing on saved v1 sessions, which keep their original plan/notes flow.
  flow?:'ordered';
  resultObservationId?:string|null;
}
const host={id:'host',host:true};
const member=(id:string)=>({id,host:false});
const phaseData=(s:JarimahState)=>({phase:s.phase,round:s.round,nightStep:s.nightStep});
// Defer engine progression until the person holding the phone acknowledges their
// private result. Legacy sessions still collect plans and resolve them together.
const act=(s:JarimahState,who:{id:string;host:boolean},action:string,input:unknown)=>actJarimah(s,who,action,input,true);
const advance=(s:JarimahState)=>act(s,host,'advance',phaseData(s));

export function newSharedNight(config:GameConfig, data:AppData, input:{nightTime:number;discussionTime:number;voteTime:number}, rawNames:string[], title:string, deck:JarimahRole[]|null=null):SharedNight {
  const names=rawNames.map(name=>name.trim().replace(/\s+/g,' '));
  if(names.some(name=>!name||name.length>32)||new Set(names.map(n=>n.toLocaleLowerCase())).size!==names.length)throw new Error('اكتب اسمًا مختلفًا لكل لاعب، من حرف إلى ٣٢ حرفًا.');
  const lobby=initializeJarimah(config,input,data);
  lobby.players=names.map((name,i)=>({id:'seat-'+i,name}));
  const configured=deck?act(lobby,host,'setDeck',{deck}):lobby;
  const game=act(configured,host,'start',{});
  // On a shared device the clock belongs to the person holding it, never to the handover.
  game.deadline=null;
  return {mode:'jarimah-shared-v1',flow:'ordered',title:title.trim().slice(0,80)||config.title+' · جوال واحد',stage:'plans',cursor:0,finished:false,game,plans:{},seatUntil:null};
}
export function isSharedNight(value:any):value is SharedNight {
  return value?.mode==='jarimah-shared-v1'&&value.game?.game==='jarimah'&&Array.isArray(value.game?.players)&&value.game.players.length>=3&&value.game.players.length<=10&&
    (value.flow===undefined||value.flow==='ordered')&&
    ['plans','actions','result','notes','discussion','votes','shot','finished'].includes(value.stage)&&
    (!['actions','result'].includes(value.stage)||value.flow==='ordered')&&
    Number.isInteger(value.cursor)&&value.cursor>=0&&value.cursor<value.game.players.length;
}
export function plannedTask(role:JarimahRole):NonNullable<ReturnType<typeof viewJarimah>['self']>['task'] {
  const tasks={doppelganger:'copy',seer:'scan',robber:'rob',troublemaker:'swap',drunk:'center'} as const;
  return tasks[role as keyof typeof tasks]??null;
}
export function copiedRole(s:SharedNight,other:string):JarimahRole {
  if(other===s.game.players[s.cursor].id||!s.game.players.some(p=>p.id===other))throw new Error('اختر لاعبًا آخر.');
  return s.game.original[other];
}
export function openSharedSeat(s:SharedNight,now:number):SharedNight {
  if(s.seatUntil||!['plans','actions','votes','shot'].includes(s.stage))return s;
  return {...s,seatUntil:now+(['plans','actions'].includes(s.stage)?s.game.options.nightTime:s.game.options.voteTime)*1000};
}

function routeNight(s:SharedNight,initial:JarimahState,now:number):SharedNight {
  let game={...initial,deadline:null};
  // Each exhausted step moves forward exactly once; no private choice is made by
  // this router. A holder's result remains on their screen until acknowledged.
  while(game.phase==='night'){
    const cursor=game.players.findIndex(player=>{
      const self=viewJarimah(game,member(player.id)).self;
      return !!(self?.task||self?.awaitingNightAck);
    });
    if(cursor>=0)return {...s,game,stage:'actions',cursor,seatUntil:null,plans:{}};
    game={...advance(game),deadline:null};
  }
  if(game.phase!=='discussion')throw new Error('تعذّر متابعة تسلسل أدوار الليلة.');
  return {...s,game:{...game,deadline:now+game.options.discussionTime*1000},stage:'discussion',cursor:0,seatUntil:null,plans:{}};
}

/** Apply only the current holder's authorized action, then keep its result open. */
export function executeSharedAction(s:SharedNight,move:Move={}):SharedNight {
  if(s.flow!=='ordered'||s.stage!=='actions'||s.game.phase!=='night')throw new Error('انتهى دور هذه الحركة.');
  const actor=member(s.game.players[s.cursor].id),self=viewJarimah(s.game,actor).self!;
  if(!self.task&&!self.awaitingNightAck)throw new Error('لا توجد حركة متاحة لهذا اللاعب الآن.');
  const game=act({...s.game,deadline:null},actor,self.task?'choose':'nightAck',{...phaseData(s.game),...move});
  const observed=viewJarimah(game,actor).self?.latestObservation?.id;
  return {...s,game:{...game,deadline:null},stage:'result',seatUntil:null,resultObservationId:observed&&observed!==self.latestObservation?.id?observed:null};
}

/** Passive roles may acknowledge their already visible finding with one tap. */
export function finishSharedResult(s:SharedNight,now=Date.now()):SharedNight {
  if(s.flow!=='ordered'||!['actions','result'].includes(s.stage))throw new Error('لا توجد نتيجة جاهزة للمتابعة.');
  let game=s.game;
  if(s.stage==='actions'){
    const actor=member(game.players[s.cursor].id),self=viewJarimah(game,actor).self!;
    if(self.task||!self.awaitingNightAck)throw new Error('نفّذ حركتك أولًا، ثم اقرأ النتيجة.');
    game=act({...game,deadline:null},actor,'nightAck',phaseData(game));
  }
  return routeNight(s,game,now);
}
function resolvePlans(initial:JarimahState,plans:Record<string,NightPlan>){
  let game=advance(initial);
  while(game.phase==='night'){
    game.deadline=null;
    for(const p of game.players){
      const task=viewJarimah(game,member(p.id)).self?.task;
      if(!task)continue;
      const plan=plans[p.id];
      const move=task==='copy'?(plan?.copy?{target:plan.copy}:undefined):plan?.move;
      if(move)game=act(game,member(p.id),'choose',{...phaseData(game),...move});
    }
    game=advance(game);
  }
  game.deadline=null;
  return game;
}
export function sealNightPlan(s:SharedNight,plan:NightPlan):SharedNight {
  if(s.stage!=='plans')throw new Error('انتهت مرحلة البطاقات.');
  if(s.flow==='ordered'&&(plan.copy||plan.move))throw new Error('اكشف بطاقتك الآن. تنفّذ حركتك عندما يحين دورك في الليل.');
  const player=s.game.players[s.cursor];
  const game=act(s.game,member(player.id),'ack',phaseData(s.game));
  const plans={...s.plans,[player.id]:plan};
  if(s.cursor+1<game.players.length)return {...s,game,plans,cursor:s.cursor+1,seatUntil:null};
  if(s.flow==='ordered')return routeNight(s,advance(game),Date.now());
  return {...s,game:resolvePlans(game,plans),stage:'notes',plans:{},cursor:0,seatUntil:null};
}
export function finishNotes(s:SharedNight,now:number):SharedNight {
  if(s.stage!=='notes')throw new Error('انتهت مرحلة الملاحظات.');
  if(s.cursor+1<s.game.players.length)return {...s,cursor:s.cursor+1};
  return {...s,stage:'discussion',cursor:0,game:{...s.game,deadline:now+s.game.options.discussionTime*1000}};
}
export function beginVoting(s:SharedNight):SharedNight {
  if(s.stage!=='discussion')throw new Error('التصويت غير متاح.');
  return {...s,stage:'votes',cursor:0,seatUntil:null,game:{...advance(s.game),deadline:null}};
}
function afterBallots(s:SharedNight,game:JarimahState):SharedNight {
  if(game.phase==='shot'){
    const cursor=game.players.findIndex(p=>viewJarimah(game,member(p.id)).self?.shot);
    return {...s,game:{...game,deadline:null},stage:'shot',cursor,seatUntil:null};
  }
  return {...s,game,stage:'finished',finished:true,seatUntil:null,cursor:0};
}
export function sealBallot(s:SharedNight,target:string|null):SharedNight {
  const actor=member(s.game.players[s.cursor].id);
  let game=s.game;
  if(s.stage==='shot'){
    if(target)game=act(game,actor,'shoot',{...phaseData(game),target});
    else game=advance({...game,deadline:1});
    return afterBallots(s,game);
  }
  if(s.stage!=='votes')throw new Error('التصويت غير متاح.');
  if(target)game=act(game,actor,'vote',{...phaseData(game),target});
  if(s.cursor+1<game.players.length)return {...s,game,cursor:s.cursor+1,seatUntil:null};
  // Uncast ballots truly abstain. They do not add to «لا يوجد قاتل».
  return afterBallots(s,advance({...game,deadline:1}));
}
export function timeoutSeat(s:SharedNight):SharedNight {
  if(s.stage==='plans')return sealNightPlan(s,{});
  if(s.stage==='actions'&&s.flow==='ordered'){
    const actor=member(s.game.players[s.cursor].id),self=viewJarimah(s.game,actor).self!;
    if(self.task==='copy'||self.task==='center'){
      // These mandatory roles have one owner per step. The engine supplies their
      // established random fallback, including missed-copy ability semantics.
      const game=advance({...s.game,deadline:null});
      const observed=viewJarimah(game,actor).self?.latestObservation?.id;
      return {...s,game:{...game,deadline:null},stage:'result',seatUntil:null,resultObservationId:observed&&observed!==self.latestObservation?.id?observed:null};
    }
    if(self.task)return executeSharedAction(s,{skip:true});
    return finishSharedResult(s);
  }
  if(s.stage==='votes'||s.stage==='shot')return sealBallot(s,null);
  return s;
}
