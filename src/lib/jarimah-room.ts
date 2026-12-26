import type { AppData, GameConfig } from './types';
import type { RoomActor, RoomPlayer } from './room-types';
import { JARIMAH_ROLES, currentJarimahDeck, currentRoleName, earlyCopyRoles, jarimahNames, recommendedJarimahDeck, roleCopies } from './jarimah-roles';
import {upgradeSavedGameNames} from './game-names';
import type { JarimahRole, JarimahNames } from './jarimah-roles';

type Phase = 'lobby'|'reveal'|'night'|'discussion'|'vote'|'shot'|'finished';
type Step = JarimahRole|'copiedAction';
type Task = 'copy'|'scan'|'rob'|'swap'|'center';
type Team = 'killers'|'village'|'solo'|'none';
interface Options {nightTime:number;discussionTime:number;voteTime:number}
export interface JarimahObservation {
  id:string;nightStep:number;kind:'peers'|'scan'|'swap'|'copy'|'rob'|'center'|'insomniac';
  title:string;message:string;cards:Array<{label:string;role:JarimahRole}>;playerIds?:string[];receivedRole?:JarimahRole;targetName?:string;
}
type KnownRoleSource='initial'|'copy'|'rob'|'insomniac'|'unknown';
export interface JarimahState {
  game:'jarimah';title:string;maxPlayers:number;players:RoomPlayer[];phase:Phase;round:number;
  names:JarimahNames;options:Options;deck:JarimahRole[]|null;cast:JarimahRole[];
  original:Record<string,JarimahRole>;current:Record<string,JarimahRole>;center:JarimahRole[];
  copied:Record<string,JarimahRole>;copyMissed:string[];notes:Record<string,string[]>;
  ack:string[];steps:Step[];nightStep:number;done:string[];deadline:number|null;
  votes:Record<string,string>;dead:string[];shotDone:string[];winner:Team|null;winners:string[];verdict:string;
  observations?:Record<string,JarimahObservation[]>;
  knownRoles?:Record<string,{role:JarimahRole|null;source:KnownRoleSource}>;
}
const ROLES = new Set<string>(JARIMAH_ROLES.map(r=>r.id));
const order:Step[]=['doppelganger','copiedAction','wolf','minion','mason','seer','robber','troublemaker','drunk','insomniac'];
const defaults:Options={nightTime:45,discussionTime:120,voteTime:45};
const err=(message:string):never=>{throw new Error(message);};
function settings(input:unknown):Options{
  const source=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  function time(key:keyof Options,max:number){const n=Number(source[key]??defaults[key]);if(!Number.isInteger(n)||n<15||n>max)err('مدة المرحلة خارج الحدود المتاحة.');return n;}
  return {nightTime:time('nightTime',120),discussionTime:time('discussionTime',600),voteTime:time('voteTime',180)};
}
export function initializeJarimah(config:GameConfig,raw:unknown,_platform:AppData):JarimahState {
  const input=raw&&typeof raw==='object'?raw:{};
  return {game:'jarimah',title:config.title,maxPlayers:10,players:[],phase:'lobby',round:0,names:jarimahNames(config.settings),
    options:settings({...config.settings,...input}),deck:null,cast:[],original:{},current:{},center:[],copied:{},copyMissed:[],notes:{},
    ack:[],steps:[],nightStep:0,done:[],deadline:null,votes:{},dead:[],shotDone:[],winner:null,winners:[],verdict:'',observations:{},knownRoles:{}};
}
function randomIndex(n:number){return crypto.getRandomValues(new Uint32Array(1))[0]%n;}
function shuffled<T>(items:T[]){const out=[...items];for(let i=out.length-1;i>0;i--){const j=randomIndex(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
function validateDeck(input:unknown):JarimahRole[]{
  if(!Array.isArray(input)||input.length>13||input.some(x=>!ROLES.has(x)))err('راجع قائمة الشخصيات.');
  const deck=input as JarimahRole[];
  for(const role of JARIMAH_ROLES)if(deck.filter(x=>x===role.id).length>roleCopies(role.id))err('تجاوزت الحد المتاح لهذه الشخصية.');
  return [...deck];
}
function enter(s:JarimahState,phase:Phase,seconds?:number){s.phase=phase;s.deadline=seconds?Date.now()+seconds*1000:null;}
function nameOf(s:JarimahState,id:string){return s.players.find(p=>p.id===id)?.name||'لاعب';}
function note(s:JarimahState,id:string,text:string){(s.notes[id]??=[]).push(text);}
function observe(s:JarimahState,id:string,result:Omit<JarimahObservation,'id'|'nightStep'>){
  const observations=s.observations??={};const entries=observations[id]??=[];
  entries.push({...result,id:s.round+':'+s.nightStep+':'+entries.length,nightStep:s.nightStep});
}
function learnRole(s:JarimahState,id:string,role:JarimahRole|null,source:KnownRoleSource){(s.knownRoles??={})[id]={role,source};}
function knownRole(s:JarimahState,id:string):{role:JarimahRole|null;source:KnownRoleSource}{
  const saved=s.knownRoles?.[id];
  // Earlier saves exposed the stolen card. Never restore that obsolete knowledge.
  if(saved)return saved.source==='rob'?{role:null,source:'unknown'}:saved;
  let known:{role:JarimahRole|null;source:KnownRoleSource}={role:s.copied[id]??s.original[id]??null,source:s.copied[id]?'copy':'initial'};
  // Older saved rooms contain the same observations as text. Read only facts the
  // player was told, never the current card that another role may have swapped.
  for(const text of s.notes[id]??[]){
    if(text.startsWith('استبدلت بطاقتك ببطاقة الوسط')||text.startsWith('بدّلت مع ')){known={role:null,source:'unknown'};continue;}
    const source=text.startsWith('نسخت بطاقة ')?'copy':text.startsWith('آخر الليل، بطاقتك الآن ')?'insomniac':null;
    const name=text.match(/«([^»]+)»/)?.[1];
    const role=name?(Object.keys(s.names) as JarimahRole[]).find(id=>s.names[id]===currentRoleName(id,name)):null;
    if(source&&role)known={role,source};
  }
  return known;
}
function effective(s:JarimahState,id:string){return s.copied[id]??s.original[id];}
function nightActors(s:JarimahState){
  if(s.phase!=='night')return [];
  const step=s.steps[s.nightStep];
  return s.players.filter(p=>{
    const original=s.original[p.id],role=effective(s,p.id);
    if(step==='doppelganger')return original==='doppelganger';
    if(step==='copiedAction')return original==='doppelganger'&&!s.copyMissed.includes(p.id)&&earlyCopyRoles.includes(role);
    return role===step&&!(original==='doppelganger'&&earlyCopyRoles.includes(role));
  });
}
function taskFor(s:JarimahState,id:string):Task|null{
  if(s.phase!=='night'||s.done.includes(id))return null;
  const step=s.steps[s.nightStep],initial=s.original[id],role=effective(s,id);
  if(step==='doppelganger')return initial==='doppelganger'?'copy':null;
  if(step==='copiedAction'){
    if(initial!=='doppelganger'||s.copyMissed.includes(id)||!earlyCopyRoles.includes(role))return null;
  }else if(step!==role||(initial==='doppelganger'&&earlyCopyRoles.includes(role)))return null;
  // Killers only learn who shares their role. They never inspect the center.
  if(role==='wolf')return null;
  if(role==='seer')return 'scan';if(role==='robber')return 'rob';if(role==='troublemaker')return 'swap';
  if(role==='drunk')return 'center';return null;
}
function startStep(s:JarimahState,idx:number){
  if(idx>=s.steps.length){enter(s,'discussion',s.options.discussionTime);return;}
  s.nightStep=idx;s.done=[];enter(s,'night',s.options.nightTime);
  const step=s.steps[idx];
  if(step==='minion'||step==='wolf'||step==='mason'){
    const seek=step==='mason'?'mason':'wolf';
    for(const p of s.players.filter(p=>effective(s,p.id)===step)){
      const people=s.players.filter(x=>x.id!==p.id&&effective(s,x.id)===seek);
      const peers=people.map(x=>x.name);
      const message=peers.length?(step==='minion'?'المجرمون هم: ':'معك في الفريق: ')+peers.join('، '):step==='wolf'?'أنت المجرم الوحيد':step==='minion'?'لا يوجد مجرم بين اللاعبين.':`أنت ${s.names.mason} الوحيد`;
      note(s,p.id,message);
      observe(s,p.id,{kind:'peers',title:step==='mason'?'من معك؟':'تعرّف على فريقك',message,cards:people.map(x=>({label:x.name,role:seek})),playerIds:people.map(x=>x.id)});
    }
  }
  if(step==='insomniac')for(const p of s.players.filter(x=>effective(s,x.id)==='insomniac')){
    const role=s.current[p.id];note(s,p.id,`آخر الليل، بطاقتك الآن «${s.names[role]}».`);
    observe(s,p.id,{kind:'insomniac',title:'بطاقتك عند الفجر',message:'هذه البطاقة التي رأيتها بعد انتهاء التبديلات.',cards:[{label:'بطاقتك',role}],receivedRole:role});
    learnRole(s,p.id,role,'insomniac');
  }
  if(!nightActors(s).length)startStep(s,idx+1);
}
function centerNumber(v:unknown){if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>2)err('اختر بطاقة صحيحة من الوسط.');return v as number;}
function target(s:JarimahState,v:unknown,actor:string){if(typeof v!=='string'||v===actor||!s.players.some(p=>p.id===v))err('اختر لاعبًا آخر في هذه الجلسة.');return v as string;}
function swapCenter(s:JarimahState,id:string,n:number){
  [s.current[id],s.center[n]]=[s.center[n],s.current[id]];
  note(s,id,`استبدلت بطاقتك ببطاقة الوسط رقم ${n+1} دون كشفها.`);
  observe(s,id,{kind:'center',title:'اكتمل تبديل البطاقة',message:`أخذت بطاقة الوسط رقم ${n+1}. تبقى هويتها مخفية، وتحدّد فريقك عند التصويت.`,cards:[]});
  learnRole(s,id,null,'unknown');
}
function copy(s:JarimahState,id:string,other:string,missed:boolean){
  const role=s.current[other];s.copied[id]=role;s.current[id]=role;
  note(s,id,`نسخت بطاقة ${nameOf(s,other)} وأصبحت «${s.names[role]}».`);
  observe(s,id,{kind:'copy',title:'دورك المنسوخ',message:`نسخت دور ${nameOf(s,other)}. ما زالت بطاقته معه.`,cards:[{label:'الدور الذي نسخته',role}],receivedRole:role,playerIds:[other]});
  learnRole(s,id,role,'copy');
  if(missed){s.copyMissed.push(id);if(role==='drunk')swapCenter(s,id,randomIndex(3));}
}
function nightChoice(s:JarimahState,id:string,input:Record<string,unknown>){
  const task=taskFor(s,id);
  if(!task)err('لا توجد لك حركة متاحة في هذه المرحلة.');
  if(input.skip===true&&task!=='center'&&task!=='copy'){s.done.push(id);return;}
  if(task==='copy')copy(s,id,target(s,input.target,id),false);
  if(task==='scan'){
    if(typeof input.target==='string'&&input.target){const other=target(s,input.target,id);note(s,id,`فحصت بطاقة ${nameOf(s,other)}: ${s.names[s.current[other]]}.`);
      observe(s,id,{kind:'scan',title:'نتيجة فحص اللاعب',message:'هذه البطاقة التي رأيتها لحظة الفحص. قد تتبدل لاحقًا.',cards:[{label:nameOf(s,other),role:s.current[other]}],playerIds:[other]});}
    else{if(!Array.isArray(input.centers)||input.centers.length!==2)err('اختر بطاقتين من الوسط أو لاعبًا واحدًا.');const cs=(input.centers as unknown[]).map(centerNumber);
      if(cs[0]===cs[1])err('اختر بطاقتين مختلفتين.');note(s,id,`رأيت في الوسط ${cs.map(i=>`${i+1}: ${s.names[s.center[i]]}`).join('، ')}.`);
      observe(s,id,{kind:'scan',title:'نتيجة كشف الوسط',message:'هذان الدوران كما رأيتهما لحظة الفحص.',cards:cs.map(i=>({label:'بطاقة الوسط '+(i+1),role:s.center[i]}))});}
  }
  if(task==='rob'){const other=target(s,input.target,id);[s.current[id],s.current[other]]=[s.current[other],s.current[id]];
    const targetName=nameOf(s,other),message=`بدّلت بطاقتك مع ${targetName}. دورك الجديد مخفي؛ حاول معرفته أثناء النقاش.`;
    note(s,id,`بدّلت مع ${targetName} دون كشف البطاقة. استنتج دورك الجديد أثناء النقاش.`);
    observe(s,id,{kind:'rob',title:'تم التبديل، ودورك سرّ',message,cards:[],playerIds:[other],targetName});
    learnRole(s,id,null,'unknown');}
  if(task==='swap'){const a=target(s,input.target,id),b=target(s,input.second,id);if(a===b)err('اختر لاعبين مختلفين.');[s.current[a],s.current[b]]=[s.current[b],s.current[a]];note(s,id,`بدّلت بطاقتي ${nameOf(s,a)} و${nameOf(s,b)} من دون الاطلاع عليهما.`);
    observe(s,id,{kind:'swap',title:'تم تبديل البطاقتين',message:`أصبحت بطاقة ${nameOf(s,a)} لدى ${nameOf(s,b)} والعكس. تبقى هويتا البطاقتين مخفيتين.`,cards:[],playerIds:[a,b]});}
  if(task==='center')swapCenter(s,id,centerNumber(input.center));
  s.done.push(id);
}
function finishNightStep(s:JarimahState){
  for(const p of s.players){
    const task=taskFor(s,p.id);
    if(task==='copy'){const others=s.players.filter(x=>x.id!==p.id);copy(s,p.id,others[randomIndex(others.length)].id,true);}
    if(task==='center')swapCenter(s,p.id,randomIndex(3));
  }
  startStep(s,s.nightStep+1);
}
function finishCompletedStep(s:JarimahState){
  if(s.phase==='night'&&nightActors(s).every(p=>s.done.includes(p.id)))finishNightStep(s);
}
function tally(s:JarimahState){
  const counts:Record<string,number>={};
  for(const id of Object.values(s.votes))counts[id]=(counts[id]||0)+1;
  return counts;
}
function nextHunter(s:JarimahState){return s.dead.find(id=>s.current[id]==='hunter'&&!s.shotDone.includes(id));}
function finalize(s:JarimahState){
  const players=s.players,dead=new Set(s.dead);
  const wolves=players.filter(p=>s.current[p.id]==='wolf'),minions=players.filter(p=>s.current[p.id]==='minion');
  const tanners=players.filter(p=>s.current[p.id]==='tanner'&&dead.has(p.id));
  if(tanners.length){
    s.winner='solo';s.winners=tanners.map(p=>p.id);s.verdict=`استُبعد ${s.names.tanner}، فانتصر وحده.`;
  }else{
    const deadWolf=wolves.some(p=>dead.has(p.id));
    const villageWins=deadWolf||(!wolves.length&&(!dead.size||minions.some(p=>dead.has(p.id))));
    if(villageWins){s.winner='village';s.winners=players.filter(p=>!['wolf','minion','tanner'].includes(s.current[p.id])).map(p=>p.id);
      s.verdict=deadWolf?'نجحت القرية في كشف المجرمين.':dead.size?'كشفت القرية حليف المجرمين.':'لم يحمل أحد من اللاعبين بطاقة مجرم ولم يُستبعد أحد.';}
    else if(wolves.length||minions.length){s.winner='killers';s.winners=[...wolves,...minions].map(p=>p.id);s.verdict=wolves.length?'نجا جميع المجرمين من التصويت.':'نجا '+s.names.minion+' بعد استبعاد أحد أهل القرية، وكانت بطاقات المجرمين في الوسط.';}
    else{s.winner='none';s.winners=[];s.verdict='استُبعد أحد أهل القرية وجميع المجرمين في الوسط. لم يفز أحد.';}
  }
  enter(s,'finished');
}
function resolveBallots(s:JarimahState){
  const counts=tally(s);const top=Math.max(0,...s.players.map(p=>counts[p.id]||0));
  s.dead=top>=2&&top>(counts.none||0)?s.players.filter(p=>counts[p.id]===top).map(p=>p.id):[];
  if(nextHunter(s))enter(s,'shot',s.options.voteTime);else finalize(s);
}
function takeShot(s:JarimahState,hunter:string,choice:string){
  if(choice!=='none'&&choice!==hunter&&!s.dead.includes(choice)&&s.players.some(p=>p.id===choice))s.dead.push(choice);
  s.shotDone.push(hunter);
  if(nextHunter(s))enter(s,'shot',s.options.voteTime);else finalize(s);
}
function deal(s:JarimahState){
  const n=s.players.length;if(n<3||n>s.maxPlayers)err('تحتاج الجلسة من ٣ إلى ١٠ لاعبين غير المضيف.');
  if(s.deck)s.deck=currentJarimahDeck(s.deck);
  const cards=validateDeck(s.deck??recommendedJarimahDeck(n));
  if(cards.length!==n+3||!cards.includes('wolf'))err('اختر بطاقة لكل لاعب وثلاثًا للوسط، منها مجرم واحد على الأقل.');
  const draw=shuffled(cards);s.cast=[...cards];s.original={};s.current={};s.notes={};s.copied={};s.copyMissed=[];s.dead=[];s.ack=[];s.done=[];s.votes={};s.shotDone=[];s.winner=null;s.winners=[];s.verdict='';s.observations={};s.knownRoles={};
  s.players.forEach((p,i)=>{s.original[p.id]=s.current[p.id]=draw[i];});s.center=draw.slice(n);
  s.steps=order.filter(role=>role==='copiedAction'?cards.includes('doppelganger'):cards.includes(role));s.nightStep=0;s.round++;enter(s,'reveal',45);
}
export function actJarimah(original:JarimahState,who:RoomActor|null,action:string,raw:unknown,deferProgress=false):JarimahState {
  if(!who)err('انضم إلى الجلسة أولًا.');
  const actor=who!,s=upgradeSavedGameNames('jarimah',structuredClone(original));const p=(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}) as Record<string,unknown>;
  const host=()=>{if(!actor.host)err('هذه الحركة للمضيف فقط.');};
  if(!actor.host&&!s.players.some(x=>x.id===actor.id))err('مقعد اللاعب غير موجود.');
  if(action==='setDeck'){host();if(s.phase!=='lobby')err('لا يتغير التوزيع بعد البدء.');s.deck=p.deck===null?null:validateDeck(p.deck);return s;}
  if(action==='start'){host();if(s.phase!=='lobby')err('الجولة بدأت بالفعل.');deal(s);return s;}
  if(p.phase!==s.phase||p.round!==s.round||(s.phase==='night'&&p.nightStep!==s.nightStep))err('تغيّرت المرحلة. حدّث الشاشة.');
  const late=!!s.deadline&&Date.now()>=s.deadline;
  if(action==='playAgain'){host();if(s.phase!=='finished')err('أنهِ الليلة أولًا.');deal(s);return s;}
  if(action==='restart'){host();if(s.phase!=='finished')err('أنهِ الليلة أولًا.');s.phase='lobby';s.deadline=null;s.original={};s.current={};s.center=[];s.notes={};s.cast=[];s.votes={};s.dead=[];s.winner=null;s.winners=[];s.verdict='';s.observations={};s.knownRoles={};return s;}
  if(action==='extend'){host();if(!s.deadline)err('لا مؤقت في هذه المرحلة.');s.deadline=Math.min(Date.now()+600000,Math.max(Date.now(),s.deadline!)+30000);return s;}
  if(action==='advance'){
    host();
    if(s.phase==='reveal'){if(!late&&s.ack.length<s.players.length)err('انتظر كشف البطاقات أو انتهاء مهلة الكشف.');startStep(s,0);}
    else if(s.phase==='night')finishNightStep(s);
    else if(s.phase==='discussion')enter(s,'vote',s.options.voteTime);
    else if(s.phase==='vote'){if(!late&&Object.keys(s.votes).length<s.players.length)err('انتظر بقية الأصوات أو انتهاء مهلة التصويت.');resolveBallots(s);}
    else if(s.phase==='shot'){if(!late)err('ما زالت فرصة الاختيار مفتوحة.');const h=nextHunter(s);if(h)takeShot(s,h,s.votes[h]||'none');}
    else err('لا يمكن الانتقال من هذه المرحلة.');return s;
  }
  if(actor.host)err('هذه الحركة من مقعد اللاعب.');
  if(late)err('انتهى وقت هذه المرحلة.');
  if(action==='ack'&&s.phase==='reveal'){
    if(s.ack.includes(actor.id))err('كُشفت بطاقتك من قبل.');s.ack.push(actor.id);
    if(!deferProgress&&s.ack.length===s.players.length)startStep(s,0);return s;
  }
  if(action==='choose'&&s.phase==='night'){nightChoice(s,actor.id,p);if(!deferProgress)finishCompletedStep(s);return s;}
  if(action==='nightAck'&&s.phase==='night'){
    if(!nightActors(s).some(player=>player.id===actor.id)||taskFor(s,actor.id)||s.done.includes(actor.id))err('لا توجد نتيجة ليلية تحتاج تأكيدك الآن.');
    s.done.push(actor.id);if(!deferProgress)finishCompletedStep(s);return s;
  }
  if(action==='vote'&&s.phase==='vote'){
    if(Object.hasOwn(s.votes,actor.id))err('صوتك مثبت.');if(p.target!=='none'&&!s.players.some(x=>x.id===p.target))err('اختيار التصويت غير صالح.');
    s.votes[actor.id]=p.target as string;if(!deferProgress&&Object.keys(s.votes).length===s.players.length)resolveBallots(s);return s;
  }
  if(action==='shoot'&&s.phase==='shot'){
    if(nextHunter(s)!==actor.id)err('ليست فرصتك الأخيرة.');const other=target(s,p.target,actor.id);
    if(s.dead.includes(other))err('هذا اللاعب مستبعد بالفعل.');takeShot(s,actor.id,other);return s;
  }
  return err('هذه الحركة غير متاحة الآن.');
}
export function viewJarimah(s:JarimahState,who:RoomActor){
  s=upgradeSavedGameNames('jarimah',s);
  const member=!who.host?s.players.find(p=>p.id===who.id):null;
  if(!who.host&&!member)err('انضم إلى الغرفة أولًا.');
  const finished=s.phase==='finished';
  // Project legacy rooms through the current privacy rules as well as new rooms.
  const observations:JarimahObservation[]=member&&s.phase!=='lobby'?(s.observations?.[member.id]??[]).map(item=>{
    if(item.kind==='peers'&&!item.cards.length&&effective(s,member.id)==='wolf')return {...structuredClone(item),message:'أنت المجرم الوحيد'};
    if(item.kind!=='rob')return structuredClone(item);
    const targetName=item.playerIds?.[0]?nameOf(s,item.playerIds[0]):'لاعب آخر';
    return {id:item.id,nightStep:item.nightStep,kind:'rob',title:'تم التبديل، ودورك سرّ',message:`بدّلت بطاقتك مع ${targetName}. دورك الجديد مخفي؛ حاول معرفته أثناء النقاش.`,cards:[],playerIds:item.playerIds?[...item.playerIds]:[],targetName};
  }):[];
  const notes=member?(s.notes[member.id]??[]).map(text=>text.startsWith('بدّلت مع ')?'بدّلت بطاقتك دون كشفها. استنتج دورك الجديد أثناء النقاش.':text.startsWith('لم تجد لاعبًا آخر')&&effective(s,member.id)==='wolf'?'أنت المجرم الوحيد':text):[];
  const known=member&&s.phase!=='lobby'?knownRole(s,member.id):null;
  return {game:s.game,title:s.title,phase:s.phase,round:s.round,deadline:s.deadline,options:s.options,names:s.names,
    deck:s.phase==='lobby'?(s.deck??recommendedJarimahDeck(s.players.length)):s.cast,autoDeck:s.deck===null,
    players:s.players.map(p=>({id:p.id,name:p.name,dead:s.dead.includes(p.id),...(finished?{initial:s.original[p.id],final:s.current[p.id],vote:s.votes[p.id]??'none'}:{})})),
    nightStep:s.nightStep,step:s.phase==='night'?s.steps[s.nightStep]:null,
    acknowledged:s.phase==='reveal'?s.ack.length:0,ballots:s.phase==='vote'||finished?Object.keys(s.votes).length:0,
    self:member?{initial:s.phase==='lobby'?null:s.original[member.id],copied:s.phase==='lobby'?null:s.copied[member.id]??null,notes,ack:s.ack.includes(member.id),
      observations,latestObservation:observations.at(-1)??null,lastKnownRole:known?.role??null,knownRoleSource:known?.source??'initial',
      awaitingNightAck:s.phase==='night'&&nightActors(s).some(p=>p.id===member.id)&&!taskFor(s,member.id)&&!s.done.includes(member.id),
      task:taskFor(s,member.id),voted:Object.hasOwn(s.votes,member.id),shot:s.phase==='shot'&&nextHunter(s)===member.id}:null,
    ...(finished?{center:s.center,winner:s.winner,winners:s.winners,verdict:s.verdict,counts:tally(s)}:{})};
}
