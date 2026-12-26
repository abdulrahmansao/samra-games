import {difficultyLabels,type Difficulty,type GameConfig} from './types';
import type {RoomActor,RoomPlayer} from './room-types';
import {normalizeWordCards,wordLevels,type WordCard,type WordCategory} from './word-cards';

type Phase='lobby'|'ready'|'playing'|'paused'|'summary'|'finished';
interface Player extends RoomPlayer {teamId?:string;acted?:number;solved?:number}
interface Team {id:string;name:string;color:string;captainId?:string;points:number;correct:number;missed?:number;skipped:number;violations:number;steals:number}
interface Settings {timer:number;rounds:number;fixedPoints:number;rotate:boolean;categories:string[];levels:Difficulty[]}
interface Scene {category:string;difficulty:Difficulty}
interface ActorInvite {token:string;expiresAt:number;deviceHash?:string}
interface Log {text:string;time:number;round:number}
interface TurnStats {correct:number;skipped:number;violations:number;cards:number;points:number}
interface WordState {
  mode?:'phones'|'host'; actorName?:string;actorInvite?:ActorInvite;
  scene?:Scene|null;silentVersion?:1;title:string;phase:Phase;players:Player[];teams:Team[];settings:Settings;deck:WordCard[];cursor:number;
  index:number;round:number;stageSeq:number;teamIndex:number;actorId:string;deadline:number;remaining:number;
  joins:boolean;stats:TurnStats;endedCard:boolean;pending:boolean;awaitingJudgement?:boolean;reason:string;log:Log[];
}
const colors=['#7051a0','#258067','#ac6044','#3b6fab'];
const fail=(message:string):never=>{throw new Error(message);};
const number=(value:unknown,fallback:number,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)?Math.min(max,Math.max(min,Math.round(value))):fallback;
const text=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';
const emptyStats=():TurnStats=>({correct:0,skipped:0,violations:0,cards:0,points:0});
function shuffle<T>(source:T[]){const a=[...source];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function event(s:WordState,message:string,now:number){s.log.push({text:message,time:now,round:s.round});if(s.log.length>650)s.log.shift();}
function requireHost(actor:RoomActor){if(!actor.host)fail('اعتماد النتيجة وإدارة الدور للمضيف فقط.');}
function requirePhase(s:WordState,...phases:Phase[]){if(!phases.includes(s.phase))fail('لا يمكن تنفيذ هذه الحركة في المرحلة الحالية.');}
function getTeam(s:WordState,id:unknown){return s.teams.find(t=>t.id===id)??fail('اختر فريقًا موجودًا.');}
function getPlayer(s:WordState,id:unknown){return s.players.find(p=>p.id===id)??fail('لا يوجد هذا اللاعب في الغرفة.');}
function selection<T extends string>(input:unknown,available:T[],label:string):T[]{
  if(input===undefined)return available;
  if(!Array.isArray(input)||!input.length||input.some(v=>!available.includes(v)))fail('اختر '+label+' متاحًا من القائمة.');
  return [...new Set(input as T[])];
}
function selectedSettings(s:WordState){
  return {timer:s.settings.timer,rounds:s.settings.rounds,rotate:s.settings.rotate,fixedPoints:s.settings.fixedPoints??0,
    categories:s.settings.categories??[...new Set(s.deck.map(c=>c.category))],
    levels:s.settings.levels??wordLevels.filter(l=>s.deck.some(c=>c.difficulty===l))};
}
export function initializeWords(config:Pick<GameConfig,'title'|'settings'>,options:any={},_platform?:unknown):WordState{
  const c=config.settings||{},available=normalizeWordCards(c.cards);
  const categories=selection(options.categories,[...new Set(available.map(card=>card.category))],'مجالًا');
  const levels=selection(options.levels,wordLevels,'مستوى');
  const deck=available.filter(card=>categories.includes(card.category)&&levels.includes(card.difficulty));
  const rows=options.teams??[{name:'الفريق البنفسجي'},{name:'الفريق الأخضر'}];
  if(!Array.isArray(rows)||rows.length<2||rows.length>4)fail('اختر من فريقين إلى أربعة فرق.');
  const teams:Team[]=rows.map((row:any,i:number)=>{
    const name=text(row?.name,32);if(!name)fail('اكتب اسم كل فريق.');
    return {id:'t'+(i+1),name,color:/^#[a-f0-9]{6}$/i.test(row?.color)?row.color:colors[i],points:0,correct:0,skipped:0,violations:0,steals:0};
  });
  if(new Set(teams.map(t=>t.name)).size!==teams.length)fail('اكتب اسمًا مختلفًا لكل فريق.');
  // Use complete rounds so every team receives the same number of distinct cards.
  const fullRounds=Math.floor(deck.length/teams.length);
  if(!fullRounds)fail('تحتاج كل فرقة إلى بطاقة مختلفة. أضف مجالًا أو مستوى آخر.');
  const settings:Settings={timer:number(options.timer,number(c.timer,60,15,300),15,300),
    rounds:Math.min(number(c.rounds,3,1,10),fullRounds),rotate:c.rotate!==false,
    fixedPoints:number(c.fixedPoints,0,0,5000),categories,levels};
  return {mode:options.mode==='host'?'host':'phones',scene:null,silentVersion:1,title:text(options.title,80)||config.title,phase:'lobby',teams,settings,players:[],deck:shuffle(deck),cursor:0,
    round:1,index:0,stageSeq:0,teamIndex:0,actorId:'',deadline:0,remaining:0,
    joins:options.mode!=='host',stats:emptyStats(),pending:false,endedCard:false,reason:'',log:[]};
}
export const wordsCanJoin=(s:WordState)=>s.mode!=='host'&&s.phase==='lobby'&&s.joins;
function syncCaptains(s:WordState){
  for(const team of s.teams){const members=s.players.filter(p=>p.teamId===team.id);
    if(!members.some(p=>p.id===team.captainId))team.captainId=members[0]?.id;}
}
function nextReady(s:WordState){
  const members=s.players.filter(p=>p.teamId===s.teams[s.teamIndex].id).sort((a,b)=>(a.acted??0)-(b.acted??0));
  s.actorId=s.mode==='host'?'':members[0]?.id??fail('اختر لاعبًا واحدًا على الأقل لكل فريق.');
  s.actorName='';delete s.actorInvite;
  s.scene=null;s.phase='ready';s.stats=emptyStats();s.awaitingJudgement=false;s.reason='';s.pending=false;s.endedCard=false;s.stageSeq++;
}
function sceneOptions(s:WordState):WordCategory[]{
  const catalog=new Map<string,WordCategory>();
  for(const category of selectedSettings(s).categories)catalog.set(category,{category,counts:{easy:0,medium:0,hard:0}});
  for(let i=s.cursor;i<s.deck.length;i++){
    const card=s.deck[i],entry=catalog.get(card.category);if(entry)entry.counts[card.difficulty]++;
  }
  return [...catalog.values()];
}
function chooseScene(s:WordState,actor:RoomActor,payload:Record<string,unknown>,now:number){
  requirePhase(s,'ready');
  const team=s.teams[s.teamIndex];
  if(s.mode==='host')requireHost(actor);
  else if(actor.host||actor.id!==(team.captainId??s.actorId))fail('قائد الفريق صاحب الدور هو من يختار المشهد.');
  if(s.scene)fail('ثُبّت اختيار هذا الدور.');
  const target=s.deck.findIndex((c,i)=>i>=s.cursor&&c.category===payload.category&&c.difficulty===payload.difficulty);
  if(target<0)fail('نفدت بطاقات هذا الاختيار. جرّب مجالًا أو مستوى آخر.');
  // Consumed cards stay before the cursor. Exchange only within the undealt shuffled suffix.
  const card=s.deck[target];
  [s.deck[s.cursor],s.deck[target]]=[card,s.deck[s.cursor]];
  s.scene={category:card.category,difficulty:card.difficulty};s.stageSeq++;
  if(s.mode==='host'){s.actorName=text(payload.actorName,32);issueInvite(s,now);}
  event(s,'اختار '+team.name+' مجال '+card.category+' · '+difficultyLabels[card.difficulty]+'.',now);
}
function issueInvite(s:WordState,now:number){
  // The QR identifies this single scene. The independently generated device capability binds its first claim.
  const token=Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('');
  s.actorInvite={token,expiresAt:now+15*60*1000};
}
function begin(s:WordState,now:number){
  if(!s.scene)fail('بانتظار قائد الفريق ليختار المجال والمستوى.');
  let name=s.actorName||'ممثّل الفريق';
  if(s.mode==='host'){
    const invite=s.actorInvite??fail('اعرض رمز الممثّل لهذا الدور.');
    if(!invite.deviceHash)fail('انتظر مسح الممثّل للرمز وفتح البطاقة.');
    if(invite.expiresAt<=now)fail('انتهت صلاحية رمز الممثّل. اعرض رمزًا جديدًا.');
    invite.expiresAt=now+15*60*1000;
  }else{
    const player=getPlayer(s,s.actorId);player.acted=(player.acted??0)+1;name=player.name;
  }
  s.phase='playing';s.deadline=now+s.settings.timer*1000;s.remaining=0;s.stageSeq++;
  event(s,'بدأ '+name+' التمثيل لفريق '+s.teams[s.teamIndex].name+'.',now);
}
function endTurn(s:WordState,reason:string,now:number){
  delete s.actorInvite;s.phase='summary';s.deadline=0;s.remaining=0;s.pending=false;s.endedCard=true;s.reason=reason;s.stageSeq++;
  event(s,reason+' · '+s.teams[s.teamIndex].name,now);
}
function finish(s:WordState,now:number){delete s.actorInvite;s.phase='finished';s.deadline=0;s.pending=false;s.endedCard=false;s.stageSeq++;event(s,'انتهت اللعبة واعتمد ترتيب الفرق.',now);}
function restart(s:WordState){
  const settings=selectedSettings(s);
  const fresh=initializeWords({title:s.title,settings:{...settings,cards:s.deck}},
    {mode:s.mode??'phones',teams:s.teams,timer:settings.timer,categories:settings.categories,levels:settings.levels});
  fresh.players=s.players.map(({id,name,teamId})=>({id,name,teamId}));fresh.teams.forEach((t,i)=>{t.captainId=s.teams[i].captainId;});
  syncCaptains(fresh);fresh.stageSeq=s.stageSeq+1;return fresh;
}
// Legacy rooms can contain revealed card text in their old log or drawing. Never project those fields.
function upgradeOldTurn(s:WordState){
  if(s.silentVersion)return;
  s.log=[];s.silentVersion=1;s.settings=selectedSettings(s);
}
export function actWords(s:WordState,actor:RoomActor,action:string,raw:Record<string,unknown>={},now=Date.now()):WordState{
  upgradeOldTurn(s);
  if(s.phase==='playing'&&s.deadline<=now){endTurn(s,'انتهى الوقت',now);s.awaitingJudgement=true;return s;}
  if(action==='expire'){requirePhase(s,'playing');return fail('ما زال الوقت جاريًا.');}
  const team=s.teams[s.teamIndex];
  if(s.mode==='host'&&['joinTeam','captain','lock','actor','guess'].includes(action))
    fail('في وضع المضيف تُدار الجولة من الشاشة المشتركة، ويمسح الممثّل رمزه الخاص.');
  if(action==='joinTeam'){
    requirePhase(s,'lobby');const player=getPlayer(s,actor.host?raw.playerId:actor.id);
    player.teamId=raw.teamId==='audience'?'audience':getTeam(s,raw.teamId).id;syncCaptains(s);
  }else if(action==='captain'){
    requireHost(actor);requirePhase(s,'lobby');const p=getPlayer(s,raw.playerId),t=getTeam(s,raw.teamId);
    if(p.teamId!==t.id)fail('اختر القائد من لاعبي الفريق.');t.captainId=p.id;
  }else if(action==='lock'){requireHost(actor);requirePhase(s,'lobby');s.joins=!s.joins;}
  else if(action==='first'){requireHost(actor);requirePhase(s,'lobby');s.teamIndex=s.teams.indexOf(getTeam(s,raw.teamId));}
  else if(action==='start'){
    requireHost(actor);requirePhase(s,'lobby');
    if(s.mode!=='host'&&s.teams.some(t=>!s.players.some(p=>p.teamId===t.id)))fail('تحتاج كل فرقة إلى ممثل له جوال. يستطيع البقية التخمين مع الفريق.');
    if(s.players.some(p=>!p.teamId))fail('وزّع من انضم على الفرق أو شاشة الجمهور.');
    s.joins=false;nextReady(s);event(s,'بدأت الجولة الأولى.',now);
  }else if(action==='actor'){
    requirePhase(s,'ready');
    if(!actor.host&&getPlayer(s,actor.id).teamId!==team.id)fail('اختيار الممثل للفريق صاحب الدور أو للمضيف.');
    const p=getPlayer(s,raw.playerId),mates=s.players.filter(x=>x.teamId===team.id);
    if(p.teamId!==team.id)fail('اختر لاعبًا من الفريق صاحب الدور.');
    if(s.settings.rotate&&(p.acted??0)>Math.min(...mates.map(x=>x.acted??0)))fail('أعطِ الفرصة لمن مثّل مرات أقل.');
    s.actorId=p.id;
  }else if(action==='chooseScene'){chooseScene(s,actor,raw,now);}
  else if(action==='renewActor'){
    requireHost(actor);requirePhase(s,'ready','playing','paused');
    if(s.mode!=='host'||!s.scene)fail('لا توجد بطاقة منفردة لهذا الدور.');
    issueInvite(s,now);s.stageSeq++;
  }else if(action==='begin'){requireHost(actor);requirePhase(s,'ready');begin(s,now);}
  else if(action==='pause'){
    requireHost(actor);requirePhase(s,'playing');s.remaining=s.deadline-now;s.deadline=0;s.phase='paused';s.stageSeq++;
  }else if(action==='resume'){
    requireHost(actor);requirePhase(s,'paused');s.deadline=now+s.remaining;s.remaining=0;s.phase='playing';s.stageSeq++;
  }else if(action==='guess'){
    requirePhase(s,'playing');if(actor.host||!(actor.id===s.actorId||actor.id===team.captainId))fail('إشعار التخمين للممثل أو قائد فريقه.');
    if(s.pending)fail('تم إبلاغ المضيف.');s.pending=true;
  }else if(action==='correct'||action==='reject'){
    requireHost(actor);requirePhase(s,'playing','summary');
    if(s.phase==='summary'&&!s.awaitingJudgement)fail('اعتمدت نتيجة هذه البطاقة بالفعل.');
    s.awaitingJudgement=false;
    if(action==='correct'){
      const points=s.settings.fixedPoints||s.deck[s.cursor].points;
      team.correct++;team.points+=points;s.stats.correct++;s.stats.points+=points;
      if(s.mode!=='host'){const p=getPlayer(s,s.actorId);p.solved=(p.solved??0)+1;}
    }else {team.missed=(team.missed??0)+1;}
    s.stats.cards++;endTurn(s,action==='correct'?'تخمين صحيح':'لم يخمّن الفريق البطاقة',now);
  }else if(action==='endTurn'){
    requireHost(actor);requirePhase(s,'playing','paused');endTurn(s,'أنهى المضيف الدور',now);
  }else if(action==='next'){
    requireHost(actor);requirePhase(s,'summary');
    if(s.awaitingJudgement)fail('اعتمد نتيجة البطاقة قبل الانتقال.');
    if(s.endedCard)s.cursor++;s.index++;
    if(s.cursor>=s.deck.length||s.index>=s.settings.rounds*s.teams.length)finish(s,now);
    else{s.teamIndex=(s.teamIndex+1)%s.teams.length;s.round=Math.floor(s.index/s.teams.length)+1;nextReady(s);}
  }else if(action==='adjust'){
    requireHost(actor);requirePhase(s,'ready','playing','paused','summary');
    const t=getTeam(s,raw.teamId),delta=raw.delta,reason=text(raw.reason,120);
    if(typeof delta!=='number'||!Number.isInteger(delta)||!delta||Math.abs(delta)>10000||!reason)fail('أدخل تعديل نقاط غير صفري وسببًا واضحًا.');
    t.points+=Number(delta);if(t.id===team.id)s.stats.points+=Number(delta);event(s,'تعديل نقاط '+t.name+' ('+delta+') · '+reason,now);
  }else if(action==='finish'){requireHost(actor);requirePhase(s,'ready','playing','paused','summary');finish(s,now);}
  else if(action==='replay'){requireHost(actor);requirePhase(s,'finished');return restart(s);}
  else fail('هذه الحركة ليست متاحة في التمثيل الصامت.');
  return s;
}
export function viewWords(s:WordState,actor:RoomActor,now=Date.now()){
  const visible=s.mode!=='host'&&!actor.host&&actor.id===s.actorId&&s.phase==='playing'&&s.deadline>now;
  const card=visible?s.deck[s.cursor]:null;
  const invite=s.actorInvite;
  return {title:s.title,phase:s.phase,settings:selectedSettings(s),mode:s.mode??'phones',actorName:s.actorName??'',
    actorInvite:s.mode==='host'&&actor.host&&invite?{token:invite.token,claimed:!!invite.deviceHash,expiresAt:invite.expiresAt}:null,players:s.players.map(({id,name,teamId,acted,solved})=>({id,name,teamId,acted,solved})),
    teams:s.teams,index:s.index,round:s.round,teamId:s.teams[s.teamIndex].id,actorId:s.actorId,
    deadline:s.deadline,serverNow:now,remaining:s.remaining,joins:s.joins,stats:s.stats,pending:s.pending,
    card:card?{word:card.word,category:card.category,difficulty:card.difficulty,points:s.settings.fixedPoints||card.points}:null,
    scene:s.scene??(s.phase!=='ready'&&s.phase!=='lobby'&&s.phase!=='finished'&&s.deck[s.cursor]?{category:s.deck[s.cursor].category,difficulty:s.deck[s.cursor].difficulty}:null),
    choices:s.phase==='ready'&&!s.scene?sceneOptions(s):[],
    reason:s.reason,awaitingJudgement:!!s.awaitingJudgement,log:s.silentVersion?s.log:[]};
}

// Only this projection reaches the guest at the QR endpoint. It never includes a future card or the room secret.
export function wordActorReading(s:WordState,now:number){
  const card=s.deck[s.cursor];
  return {teamName:s.teams[s.teamIndex].name,actorName:s.actorName??'',phase:s.phase,deadline:s.deadline,remaining:s.remaining,serverNow:now,
    card:{word:card.word,category:card.category,difficulty:card.difficulty,points:s.settings.fixedPoints||card.points}};
}
