import {answerKey, answersMatch} from './answer-match';
import {hiveQuestions, minimumHiveQuestions} from './hive-bank';
import {applyHivePower, HIVE_POWER_IDS, HIVE_POWER_LIMIT, isHivePower, selectHivePowers, type HivePowerId} from './hive-powers';
import {neighbors} from './letters-engine';
import type {RoomActor, RoomPlayer} from './room-types';
import {arabicNumber, shuffle, type AppData, type Difficulty, type GameConfig, type Question} from './types';

const SIDE = 6;
const BOARD_SIZE = SIDE * SIDE;
const DECK_LIMIT = BOARD_SIZE * 4;
const VALUES: Record<Difficulty, number> = {easy:200, medium:400, hard:600};
const TEAM_NAMES = ['البنفسجي','الأخضر','الأزرق','الذهبي'];
const TEAM_COLORS = ['#7957ba','#218968','#2d75b4','#bb7925'];
type Phase = 'lobby'|'board'|'question'|'result'|'finished';
type EndReason = 'connection'|'exhausted'|'full'|'host'|null;
type Player = RoomPlayer & {team?:number};
interface Team {id:number; name:string; color:string; score:number; powers:HivePowerId[]; powersUsed:HivePowerId[]}
interface Options {title:string; mode:'host'|'phones'; names:string[]; colors:string[]; categoryIds:string[]; seconds:number; powers:HivePowerId[]; powerLimit?:number}
interface Label {categoryId:string; categoryName:string; level:Difficulty; value:number}
interface Card extends Label {prompt:string; answer:string; options:string[]}
interface Cell extends Label {index:number; owner:number|null; shielded?:boolean}
interface Attempt {index:number; cardIndex:number; startedAt:number; deadline:number; friendUsed:boolean; answeringTeam:number; trappedBy:number|null; secondTry?:'ready'|'retry'; rejectedAnswer?:string; removedOptions?:string[]}
interface Result extends Label {
  kind:'answer'|'power'; power:HivePowerId|null; index:number; team:number; originalTeam:number; trappedBy:number|null; correct:boolean; points:number;
  reason:string; question:string; answer:string;
}
export interface HiveState {
  game:'hive'; title:string; options:Options; phase:Phase; teams:Team[]; players:Player[]; cells:Cell[];
  bank:Card[]; drawn:number[]; active:Attempt|null; turn:number; history:Result[]; winner:number|null;
  winningCells:number[]; endReason:EndReason; stageSeq:number;
}
function fail(message:string):never {throw new Error(message);}
function cleanText(raw:unknown,max:number,fallback:string){
  const value=typeof raw==='string'?raw.trim():'';
  if(value.length>max)fail('النص أطول من الحد المسموح.');
  return value||fallback;
}
function readPowerLimit(value:unknown):number{
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>HIVE_POWER_IDS.length)fail('عدد البطاقات من صفر إلى '+arabicNumber(HIVE_POWER_IDS.length)+'.');
  return value;
}
function powerLimit(s:HiveState){return s.options.powerLimit??HIVE_POWER_LIMIT;}
function readOptions(config:GameConfig,input:unknown,data:AppData){
  if(input!==undefined&&input!==null&&(typeof input!=='object'||Array.isArray(input)))fail('راجع إعدادات الخلية.');
  const raw=(input??{}) as Record<string,unknown>, admin=config.settings;
  const title=cleanText(raw.title,80,config.title),mode=raw.mode??admin.mode??'host';
  if(mode!=='host'&&mode!=='phones')fail('اختر شاشة المضيف أو جوالات الفرق.');
  const namesInput=raw.names??TEAM_NAMES.slice(0,2),colorsInput=raw.colors??TEAM_COLORS;
  if(!Array.isArray(namesInput)||namesInput.length<2||namesInput.length>4)fail('اختر فريقين إلى أربعة فرق.');
  if(!Array.isArray(colorsInput))fail('اختر ألوان الفرق.');
  const names=namesInput.map((name,i)=>cleanText(name,40,TEAM_NAMES[i]));
  if(new Set(names).size!==names.length)fail('اختر اسمًا مختلفًا لكل فريق.');
  const colors=names.map((_,i)=>typeof colorsInput[i]==='string'&&/^#[a-f\d]{6}$/i.test(colorsInput[i])?colorsInput[i]:TEAM_COLORS[i]);
  const duration=raw.seconds??admin.seconds??admin.timer??45;
  const seconds=typeof duration==='number'||typeof duration==='string'?Number(duration):NaN;
  if(!Number.isInteger(seconds)||seconds<10||seconds>120)fail('مدة السؤال بين ١٠ و١٢٠ ثانية.');
  const ids=raw.categoryIds, available=new Set(data.categories.filter(c=>c.enabled).map(c=>c.id));
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'||!available.has(id)))fail('اختر فئة أسئلة متاحة واحدة على الأقل.');
  const categoryIds=[...new Set(ids as string[])];
  const adminPowers=admin.powers??HIVE_POWER_IDS;
  if(!Array.isArray(adminPowers)||!adminPowers.every(isHivePower))fail('راجع بطاقات الخلية في إعدادات الإدارة.');
  const allowed=raw.powers??adminPowers;
  if(!Array.isArray(allowed)||!allowed.every(p=>isHivePower(p)&&adminPowers.includes(p))||new Set(allowed).size!==allowed.length)fail('راجع البطاقات المتاحة في اللعبة.');
  const limit=readPowerLimit(raw.powerLimit??admin.powerLimit??HIVE_POWER_LIMIT);
  const options:Options={title,mode,names,colors,categoryIds,seconds,powers:[...allowed],powerLimit:limit};
  const chosen=raw.teamPowers??[];
  if(!Array.isArray(chosen)||chosen.length>names.length)fail('راجع بطاقات الفرق المشاركة.');
  const teams:Team[]=names.map((name,id)=>({id,name,color:colors[id],score:0,powers:selectHivePowers(chosen[id]??[],options.powers,limit),powersUsed:[]}));
  return {options,teams};
}
function cardLabel(card:Label):Label {
  return {categoryId:card.categoryId,categoryName:card.categoryName,level:card.level,value:card.value};
}
function bucketKey(label:Label){return label.level+'/'+label.categoryId;}
function makeCard(q:Question,categoryName:string):Card {
  const choices=q.options?.filter((opt):opt is string=>typeof opt==='string'&&!!opt.trim()).map(opt=>opt.trim())??[];
  const valid=choices.length>=2&&choices.length<=8&&new Set(choices.map(answerKey)).size===choices.length&&choices.some(opt=>answersMatch(opt,q.answer));
  return {categoryId:q.categoryId,categoryName,level:q.difficulty,value:VALUES[q.difficulty],prompt:q.question.trim(),answer:q.answer.trim(),options:valid?shuffle(choices):[]};
}
function makeBank(data:AppData,options:Options):Card[]{
  const questions=hiveQuestions(data,options.categoryIds);
  const minimum=minimumHiveQuestions(options.names.length);
  if(questions.length<minimum)fail('الفئات المختارة تضم '+arabicNumber(questions.length)+' سؤالًا مختلفًا. يلزم '+arabicNumber(minimum)+' لهذا العدد من الفرق؛ أضف فئة أخرى.');
  const represented=new Set(questions.map(q=>q.categoryId));
  if(options.categoryIds.some(id=>!represented.has(id)))fail('إحدى الفئات المختارة لا تضم أسئلة متاحة. اختر فئات لها رصيد من الأسئلة.');
  const categories=new Map(data.categories.map(c=>[c.id,c.name]));
  const buckets=new Map<string,Question[]>();
  for(const q of shuffle(questions)){
    const key=q.difficulty+'/'+q.categoryId;
    const group=buckets.get(key);
    if(group)group.push(q);else buckets.set(key,[q]);
  }
  const groups=shuffle([...buckets.values()]),bank:Card[]=[];
  const limit=Math.min(questions.length,Math.max(DECK_LIMIT,groups.length));
  while(bank.length<limit){
    for(const group of groups){
      const q=group.pop();
      if(q)bank.push(makeCard(q,categories.get(q.categoryId)!));
      if(bank.length===limit)break;
    }
  }
  return bank;
}
function remainingBuckets(s:HiveState){
  const buckets=new Map<string,Card>(),used=new Set(s.drawn);
  s.bank.forEach((card,i)=>{if(!used.has(i))buckets.set(bucketKey(card),card);});
  return buckets;
}
function freshBoard(bank:Card[]):Cell[]{
  const unique=new Map(bank.map(card=>[bucketKey(card),card]));
  // Show each selected domain before assigning it a second difficulty when space is limited.
  const byCategory=new Map<string,Card[]>();
  for(const card of shuffle([...unique.values()])){
    const group=byCategory.get(card.categoryId);
    if(group)group.push(card);else byCategory.set(card.categoryId,[card]);
  }
  const labels:Card[]=[];
  for(let level=0;level<3;level++){
    for(const group of byCategory.values())if(group[level])labels.push(group[level]);
  }
  return shuffle(Array.from({length:BOARD_SIZE},(_,i)=>cardLabel(labels[i%labels.length]))).map((label,index)=>({...label,index,owner:null}));
}
// A cell is a position, not a preassigned question. A sparse category stays playable
// at every free position even if one of its difficulty buckets has been exhausted.
function refreshOpenCells(s:HiveState){
  const available=remainingBuckets(s);
  if(!available.size)return;
  const labels=shuffle([...available.values()]);let n=0;
  for(const cell of s.cells){
    if(cell.owner===null&&!available.has(bucketKey(cell)))Object.assign(cell,cardLabel(labels[n++%labels.length]));
  }
}
export function initializeHive(config:GameConfig,input:unknown,data:AppData):HiveState{
  const {options,teams}=readOptions(config,input,data);
  const bank=makeBank(data,options);
  return {game:'hive',title:options.title,options,teams,players:[],cells:freshBoard(bank),bank,drawn:[],active:null,
    phase:'lobby',turn:0,history:[],winner:null,winningCells:[],endReason:null,stageSeq:0};
}
export function hiveComponent(cells:readonly {owner:number|null}[],index:number):number[]{
  const team=cells[index]?.owner;
  if(team===undefined||team===null)return [];
  const found=new Set([index]),queue=[index];
  for(let i=0;i<queue.length;i++){
    for(const next of neighbors(queue[i],SIDE)){
      if(cells[next]?.owner===team&&!found.has(next)){found.add(next);queue.push(next);}
    }
  }
  return queue;
}
function mayStart(s:HiveState){
  return s.options.mode==='host'||(s.players.every(p=>p.team!==undefined)&&s.teams.every(t=>s.players.some(p=>p.team===t.id)));
}
function controlsTeam(s:HiveState,actor:RoomActor,team=s.turn){
  if(s.options.mode==='host')return actor.host;
  return !actor.host&&s.players.some(p=>p.id===actor.id&&p.team===team);
}
function requireHost(actor:RoomActor){if(!actor.host)fail('هذه الحركة للمضيف فقط.');}
function requirePhase(s:HiveState,...phases:Phase[]){if(!phases.includes(s.phase))fail('تغيّرت مرحلة اللعب.');}
function cellAt(s:HiveState,index:unknown):Cell{
  if(typeof index!=='number'||!Number.isInteger(index)||!s.cells[index])fail('اختر خلية صحيحة.');
  return s.cells[index];
}
function end(s:HiveState,reason:EndReason){s.phase='finished';s.endReason=reason;s.active=null;}
function finishTurn(s:HiveState,result:Result,captured:boolean){
  s.history.push(result);s.active=null;s.stageSeq++;
  if(captured){
    const component=hiveComponent(s.cells,result.index);
    if(component.length>=SIDE){s.winner=result.team;s.winningCells=component;end(s,'connection');return;}
  }
  if(s.drawn.length===s.bank.length){end(s,'exhausted');return;}
  if(s.cells.every(cell=>cell.owner!==null)){end(s,'full');return;}
  refreshOpenCells(s);
  s.turn=(s.turn+1)%s.teams.length;s.phase='result';
}
function resolveAnswer(s:HiveState,correct:boolean,reason:string,penalizeTrap=true){
  const active=s.active!,card=s.bank[active.cardIndex],cell=s.cells[active.index];
  const answering=active.answeringTeam??s.turn,trappedBy=active.trappedBy??null;
  const points=correct?card.value:trappedBy!==null&&penalizeTrap?-card.value:0;
  s.teams[answering].score+=points;
  if(correct)cell.owner=answering;
  if(points<0)reason+=' خسر فريق '+s.teams[answering].name+' قيمة سؤال الفخ.';
  finishTurn(s,{...cardLabel(card),kind:'answer',power:trappedBy===null?null:'trap',index:cell.index,team:answering,originalTeam:s.turn,trappedBy,
    correct,points,reason,question:card.prompt,answer:card.answer},correct);
}
export function hiveCanJoin(s:HiveState){return s.phase==='lobby'&&s.options.mode==='phones';}
export function hiveClockAt(s:HiveState){return s.phase==='question'?s.active?.deadline??0:0;}
export function settleHiveClock(s:HiveState,now=Date.now()):HiveState{
  if(s.phase!=='question'||!s.active||now<s.active.deadline)return s;
  const next=structuredClone(s);
  resolveAnswer(next,false,'انتهى الوقت دون إجابة.');
  return next;
}
function wrongChoices(card:Card,active:Attempt){
  if(card.options.length<4||active.removedOptions?.length)return [];
  return card.options.filter(option=>!answersMatch(option,card.answer)).slice(0,2);
}
function usePower(s:HiveState,actor:RoomActor,payload:Record<string,unknown>,now:number){
  requirePhase(s,'board','question');
  const team=s.teams[s.active?.answeringTeam??s.turn];
  if(!actor.host&&!controlsTeam(s,actor,team.id))fail('البطاقة للفريق صاحب الدور.');
  const power=payload.power;
  if(!isHivePower(power))fail('اختر بطاقة متاحة.');
  const cell=power==='swap'||power==='block'||power==='shield'?cellAt(s,payload.index):null;
  const targetTeam=typeof payload.targetTeam==='number'?payload.targetTeam:undefined;
  if(power==='trap'&&(targetTeam===undefined||!s.teams.some(t=>t.id===targetTeam)))fail('اختر فريقًا منافسًا للفخ.');
  const wrong=power==='eliminate'&&s.active?wrongChoices(s.bank[s.active.cardIndex],s.active):[];
  const effect=applyHivePower({power,team:team.id,selected:team.powers,used:team.powersUsed,phase:s.phase as 'board'|'question',
    targetOwner:cell?.owner,shielded:!!cell?.shielded,canEliminate:wrong.length===2,targetTeam,trapped:s.active?.trappedBy!=null,deadline:s.active?.deadline,now});
  team.powersUsed.push(power);
  if(effect.type==='redirect'){
    const active=s.active!;
    active.trappedBy=team.id;active.answeringTeam=effect.team;active.friendUsed=false;
    delete active.secondTry;delete active.rejectedAnswer;delete active.removedOptions;
    active.deadline=now+s.options.seconds*1000;s.stageSeq++;return;
  }
  if(effect.type==='time'){
    s.active!.deadline=effect.deadline;s.active!.friendUsed=true;
    return;
  }
  if(effect.type==='retry'||effect.type==='eliminate'){
    if(effect.type==='retry')s.active!.secondTry='ready';
    else s.active!.removedOptions=wrong;
    s.stageSeq++;return;
  }
  const target=cell!;
  if(effect.type==='shield'||effect.type==='absorb'){
    const placed=effect.type==='shield';
    target.shielded=placed;
    const result:Result={...cardLabel(target),kind:'power',power,index:target.index,team:team.id,originalTeam:s.turn,trappedBy:null,correct:false,points:0,
      reason:placed?'حصّن الفريق إحدى خلاياه بدرع.':'صدّ الدرع الهجوم وبقيت الخلية لفريقها.',question:'',answer:''};
    if(placed){s.history.push(result);s.stageSeq++;}
    else finishTurn(s,result,false);
    return;
  }
  if(effect.type!=='cell')fail('تعذّر تطبيق البطاقة.');
  target.owner=effect.owner;
  finishTurn(s,{...cardLabel(target),kind:'power',power,index:target.index,team:team.id,originalTeam:s.turn,trappedBy:null,correct:false,points:0,
    reason:power==='swap'?'غيّر الفريق لون خلية الخصم.':'أعاد الفريق خلية الخصم إلى اللوحة.',question:'',answer:''},effect.owner===team.id);
}
export function actHive(s:HiveState,actor:RoomActor,action:string,payload:Record<string,unknown>={},now=Date.now()):HiveState{
  const settled=settleHiveClock(s,now);
  if(settled!==s)return settled; // Never apply a stale verdict to the next turn.
  if(action==='chooseTeam'){
    requirePhase(s,'lobby');
    if(s.options.mode!=='phones')fail('هذه جلسة على شاشة واحدة.');
    const player=s.players.find(p=>p.id===(actor.host?payload.playerId:actor.id));
    if(!player||typeof payload.team!=='number'||!s.teams.some(t=>t.id===payload.team))fail('اختر لاعبًا وفريقًا صالحين.');
    player.team=payload.team;return s;
  }
  if(action==='selectPowers'){
    requirePhase(s,'lobby');
    const team=s.teams.find(t=>t.id===payload.team);
    if(!team||!(actor.host||s.players.some(p=>p.id===actor.id&&p.team===team.id)))fail('اختر بطاقات فريقك فقط.');
    team.powers=selectHivePowers(payload.powers,s.options.powers,powerLimit(s));return s;
  }
  if(action==='setPowerLimit'){
    requireHost(actor);requirePhase(s,'lobby');
    const limit=readPowerLimit(payload.limit);
    s.options.powerLimit=limit;
    for(const team of s.teams)team.powers=team.powers.slice(0,limit);
    s.stageSeq++;return s;
  }
  if(action==='setAnsweringTeam'){
    requireHost(actor);requirePhase(s,'question');
    const team=payload.team,active=s.active!;
    if(typeof team!=='number'||!Number.isInteger(team)||!s.teams.some(t=>t.id===team))fail('اختر الفريق الذي يجيب عن الخلية.');
    if(active.answeringTeam===team)return s;
    // Host reassignment keeps the existing clock and spent cards. A new team does
    // not inherit a rival's trap penalty or limited answer/choice advantages.
    active.answeringTeam=team;active.trappedBy=null;active.friendUsed=false;
    delete active.secondTry;delete active.rejectedAnswer;delete active.removedOptions;
    s.stageSeq++;return s;
  }
  if(action==='start'){
    requireHost(actor);requirePhase(s,'lobby');
    if(!mayStart(s))fail('يلزم توزيع اللاعبين ووجود لاعب في كل فريق.');
    s.phase='board';s.stageSeq++;return s;
  }
  if(action==='finish'){
    requireHost(actor);
    if(s.phase==='finished')fail('انتهت هذه الجولة.');
    if(s.active)resolveAnswer(s,false,'أنهى المضيف اللعبة.',false);
    end(s,'host');s.stageSeq++;return s;
  }
  if(action==='replay'){
    requireHost(actor);requirePhase(s,'finished');
    return {...s,phase:'lobby',teams:s.teams.map(t=>({...t,score:0,powersUsed:[]})),cells:freshBoard(s.bank),turn:0,
      drawn:[],active:null,history:[],winner:null,winningCells:[],endReason:null,stageSeq:s.stageSeq+1};
  }
  if(action==='next'){
    requirePhase(s,'result');
    if(!actor.host&&!controlsTeam(s,actor))fail('المتابعة للمضيف أو الفريق صاحب الدور.');
    s.phase='board';s.stageSeq++;return s;
  }
  if(action==='usePower'){usePower(s,actor,payload,now);return s;}
  if(action==='open'){
    requirePhase(s,'board');
    if(!controlsTeam(s,actor))fail('اختيار الخلية للفريق صاحب الدور.');
    const cell=cellAt(s,payload.index);
    if(cell.owner!==null)fail('هذه الخلية مملوكة لأحد الفرق.');
    const used=new Set(s.drawn),pool=s.bank.map((card,i)=>({card,i})).filter(({card,i})=>!used.has(i)&&bucketKey(card)===bucketKey(cell));
    if(!pool.length)fail('لا يوجد سؤال جديد متاح لهذه الخلية.');
    const cardIndex=pool[Math.floor(Math.random()*pool.length)].i;
    s.drawn.push(cardIndex);s.active={index:cell.index,cardIndex,startedAt:now,deadline:now+s.options.seconds*1000,friendUsed:false,answeringTeam:s.turn,trappedBy:null};
    s.phase='question';s.stageSeq++;return s;
  }
  requirePhase(s,'question');
  if(action==='skip'){
    requireHost(actor);resolveAnswer(s,false,'تخطّى المضيف السؤال.',false);return s;
  }
  if(action==='answer'||action==='judge'){
    const oral=action==='judge',active=s.active!,card=s.bank[active.cardIndex];
    if(oral){
      requireHost(actor);if(typeof payload.correct!=='boolean')fail('حدّد نتيجة الإجابة.');
    }else if(s.options.mode!=='phones'||!controlsTeam(s,actor,active.answeringTeam))fail('حق الإجابة للفريق صاحب الدور.');
    const text=typeof payload.text==='string'?payload.text.trim():'';
    const needsText=!oral||active.secondTry==='retry'||active.secondTry==='ready'&&payload.correct===false;
    if((needsText&&(!text||!answerKey(text)))||text.length>500)fail('أدخل الإجابة التي اختارها الفريق.');
    if(text&&active.removedOptions?.some(option=>answerKey(option)===answerKey(text)))fail('حُذف هذا الخيار. اختر إجابة من الخيارات المتبقية.');
    if(active.secondTry==='retry'&&answerKey(text)===answerKey(active.rejectedAnswer??''))fail('جرّب إجابة مختلفة عن المحاولة الأولى.');
    const correct=oral?payload.correct===true:answersMatch(text,card.answer);
    if(!correct&&active.secondTry==='ready'){
      active.secondTry='retry';active.rejectedAnswer=text;s.stageSeq++;return s;
    }
    resolveAnswer(s,correct,correct?'إجابة صحيحة.':'إجابة غير صحيحة.');return s;
  }
  return fail('حركة غير معروفة.');
}
export function viewHive(s:HiveState,actor:RoomActor,now=Date.now()){
  const controls=controlsTeam(s,actor),a=s.active,card=a?s.bank[a.cardIndex]:null;
  const players=s.players.map(p=>({id:p.id,name:p.name,team:p.team??null}));
  const teams=s.teams.map(t=>({...t,captured:s.cells.filter(c=>c.owner===t.id).length}));
  const available=remainingBuckets(s),team=teams[a?.answeringTeam??s.turn];
  const canControlQuestion=controlsTeam(s,actor,team.id);
  const canPower=actor.host||canControlQuestion?team.powers.filter(p=>{
    if(team.powersUsed.includes(p))return false;
    if(p==='eliminate')return s.phase==='question'&&!!a&&!!card&&now<a.deadline&&wrongChoices(card,a).length===2;
    if(p==='shield')return s.phase==='board'&&s.cells.some(c=>c.owner===team.id&&!c.shielded);
    if(p==='friend'||p==='trap'||p==='secondTry')return s.phase==='question'&&!!a&&now<a.deadline&&(p!=='trap'||a.trappedBy==null);
    return s.phase==='board'&&s.cells.some(c=>c.owner!==null&&c.owner!==team.id);
  }):[];
  return {title:s.title,options:{...s.options,powerLimit:powerLimit(s)},phase:s.phase,teams,players,self:players.find(p=>p.id===actor.id)??null,
    cells:s.cells.map(c=>({...c,shielded:!!c.shielded,available:c.owner===null&&available.has(bucketKey(c))})),turn:s.turn,stageSeq:s.stageSeq,serverNow:now,
    active:a&&card?{...cardLabel(card),index:a.index,prompt:card.prompt,options:card.options.filter(option=>!a.removedOptions?.includes(option)),eliminated:!!a.removedOptions?.length,
      secondTry:a.secondTry??null,rejectedAnswer:actor.host||canControlQuestion?a.rejectedAnswer??null:null,answer:actor.host?card.answer:null,startedAt:a.startedAt,
      deadline:a.deadline,friendUsed:a.friendUsed,answeringTeam:team.id,trappedBy:a.trappedBy??null,canAnswer:s.options.mode==='phones'&&canControlQuestion&&now<a.deadline}:null,
    history:s.history,lastResult:s.history.at(-1)??null,winner:s.winner,winningCells:s.winningCells,remaining:s.bank.length-s.drawn.length,
    endReason:s.endReason,canChoose:s.phase==='board'&&controls,canStart:actor.host&&s.phase==='lobby'&&mayStart(s),
    canJudge:actor.host&&s.phase==='question'&&!!a&&now<a.deadline,canPower};
}
export type HiveRoomView=ReturnType<typeof viewHive>;
export type HiveView=HiveRoomView;
