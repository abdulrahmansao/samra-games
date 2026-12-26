import {lettersAnswerSeconds,lettersReadingMs,letterWords,revealedWordCount,visibleLetterWords} from './letters-reveal';
import {lettersAnswersMatch} from './letters-answer-match';
import {normalizeLetter, winningPath, type LetterCell} from './letters-engine';
import {BELL_COUNTDOWN_MS, type RoomActor, type RoomPlayer} from './room-types';
import {shuffle, type AppData, type Difficulty, type GameConfig} from './types';

type Team = 0 | 1;
type Phase = 'lobby' | 'board' | 'question' | 'result' | 'finished';
type Player = RoomPlayer & {team?:Team};
interface Settings {
  title:string; names:[string,string]; colors:[string,string]; cellColor:string;
  levels:Difficulty[]; seconds:number; answerSeconds:number; boardSize:5|6|7; cellSize:'normal'|'large'|'xl'; introEnabled:boolean;
  mode:'host'|'bell'; progressiveReveal:boolean; hostHandsetOnly:boolean;
}
interface Card {letter:string; prompt:string; answer:string; level:Difficulty}
interface Ring {playerId:string; playerName:string; team:Team; teamName:string; at:number}
interface Attempt {index:number; card:Card; bellOpensAt:number; deadline:number; bellWinner:Ring|null; excluded:Team[]; notice:string; openingTeam?:Team|null; exclusiveTeam?:Team|null; revealStartAt?:number; frozenWords?:number; revealedForRival?:boolean; readingUntil?:number}
interface Resolution {kind?:'question'|'adjustment'; from?:Team|null; index:number;letter:string;question:string;answer:string;team:Team|null;reason:string;shownPrompt?:string}
export interface LettersState {
  game:'letters';title:string; options:Settings; phase:Phase; players:Player[]; cells:LetterCell[];
  bank:Card[]; used:number[]; active:Attempt|null; history:Resolution[]; winner:Team|null; path:number[]; stageSeq:number; selectingTeam?:Team|null; endReason?:'manual'|'won'|'exhausted';
}
const LEVELS:Difficulty[]=['easy','medium','hard'];
const ALPHABET='ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
function fail(message:string):never{throw new Error(message);}
function label(value:unknown,max:number,fallback:string){return typeof value==='string'&&value.trim()?value.trim().slice(0,max):fallback;}
function color(value:unknown,fallback:string){return typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)?value:fallback;}
function checkedAnswerSeconds(raw:unknown):number{
  const seconds=typeof raw==='number'||typeof raw==='string'?Number(raw):NaN;
  if(!Number.isInteger(seconds)||seconds<10||seconds>120)fail('مهلة الإجابة بين ١٠ و١٢٠ ثانية.');
  return seconds;
}
function setup(config:GameConfig,raw:Partial<Settings>):Settings {
  const admin=config.settings;
  const title=label(raw.title,80,label(admin.title,80,config.title));
  const size=Number(raw.boardSize??admin.boardSize??5), cellSize=raw.cellSize??admin.cellSize??'normal';
  const selected=raw.levels??admin.levels??LEVELS;
  const levels=LEVELS.filter(l=>Array.isArray(selected)&&selected.includes(l));
  if(![5,6,7].includes(size)||!['normal','large','xl'].includes(cellSize)||!levels.length)fail('اختر حجم لوحة صحيحًا ومستوى واحدًا على الأقل.');
  const names:[string,string]=[label(raw.names?.[0],40,admin.team1Name||'البنفسجي'),label(raw.names?.[1],40,admin.team2Name||'الأخضر')];
  if(names[0]===names[1])fail('اختر اسمًا مختلفًا لكل فريق.');
  const seconds=Number(raw.seconds??admin.timer??45);
  if(!Number.isInteger(seconds)||seconds<15||seconds>120)fail('مدة السؤال بين ١٥ و١٢٠ ثانية.');
  const answerSeconds=raw.answerSeconds===undefined?lettersAnswerSeconds(admin.answerSeconds):checkedAnswerSeconds(raw.answerSeconds);
  const mode=raw.mode??'bell';
  if(mode!=='host'&&mode!=='bell')fail('اختر نمط لعب صالحًا.');
  if([raw.progressiveReveal,raw.hostHandsetOnly].some(v=>v!==undefined&&typeof v!=='boolean'))fail('اختر إعدادات العرض المتاحة.');
  return {mode,answerSeconds,progressiveReveal:raw.progressiveReveal??(admin.progressiveReveal!==false),hostHandsetOnly:raw.hostHandsetOnly??(admin.hostHandsetOnly===true),title,names,colors:[color(raw.colors?.[0],color(admin.team1Color,'#8065e9')),color(raw.colors?.[1],color(admin.team2Color,'#4fba98'))],
    cellColor:color(raw.cellColor,color(admin.cellColor,'#fffdf7')),boardSize:size as Settings['boardSize'],cellSize,seconds,levels,introEnabled:raw.introEnabled??admin.introEnabled!==false};
}
function freshBoard(pool:Card[],options:Settings):LetterCell[]{
  const letters=shuffle([...new Set(pool.map(q=>q.letter))]);
  const remaining=new Map<string,number>();
  for(const card of pool)remaining.set(card.letter,(remaining.get(card.letter)??0)+1);
  const cells:LetterCell[]=[];
  if(pool.length<options.boardSize**2)fail('لا توجد أسئلة كافية للوحة بهذا الحجم. اختر مستويات إضافية أو لوحة أصغر.');
  while(cells.length<options.boardSize**2){
    for(const letter of letters){
      const count=remaining.get(letter)??0;
      if(!count)continue;
      cells.push({letter,owner:null});remaining.set(letter,count-1);
      if(cells.length===options.boardSize**2)break;
    }
  }
  return shuffle(cells);
}
function canonical(value:string){
  return value.normalize('NFKC').toLowerCase().replace(/[\p{M}ـ]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي')
    .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0))
    .replace(/[^\p{L}\p{N}]+/gu,'');
}
function isAnswer(card:Card,raw:string){
  return lettersAnswersMatch(raw,card.answer,card.letter);
}
export function initializeLetters(config:GameConfig,input:unknown,data:AppData):LettersState {
  const options=setup(config,(input??{}) as Partial<Settings>);
  const categories=new Set(data.categories.filter(c=>c.enabled).map(c=>c.id)),seen=new Set<string>();
  const pool:Card[]=[];
  for(const q of data.questions){
    if(q.game!=='letters'||!q.enabled||!q.letter||!options.levels.includes(q.difficulty)||!categories.has(q.categoryId))continue;
    const letter=normalizeLetter(q.letter),prompt=q.question.trim(),answer=q.answer.trim();
    const first=normalizeLetter(answer),key=letter+':'+canonical(prompt);
    if(letter.length!==1||!ALPHABET.includes(letter)||!prompt||!answer||seen.has(key)||
        !(first.startsWith(letter)||first.startsWith('ال')&&first.slice(2).startsWith(letter)))continue;
    seen.add(key);pool.push({letter,prompt,answer,level:q.difficulty});
  }
  const cells=freshBoard(pool,options);
  // Store a bounded, shuffled deck for this room, including extra tries for skipped cells.
  const counts=new Map<string,number>();
  for(const cell of cells)counts.set(cell.letter,(counts.get(cell.letter)??0)+1);
  const roomBank:Card[]=[],usedByLetter=new Map<string,number>();
  for(const card of shuffle(pool)){
    const cellsForLetter=counts.get(card.letter),count=usedByLetter.get(card.letter)??0;
    if(!cellsForLetter||count>=3*cellsForLetter+3)continue;
    roomBank.push(card);usedByLetter.set(card.letter,count+1);
  }
  return {game:'letters',title:options.title,options,phase:'lobby',players:[],cells,bank:roomBank,used:[],active:null,history:[],winner:null,path:[],stageSeq:0,selectingTeam:null};
}
const unusedByLetter=(s:LettersState)=>{
  const used=new Set(s.used);
  return new Set(s.bank.filter((_,i)=>!used.has(i)).map(q=>q.letter));
};
function playerTeam(s:LettersState,who:RoomActor){return s.players.find(p=>p.id===who.id)?.team??null;}
function canSelect(s:LettersState,who:RoomActor){return who.host||(s.options.mode!=='host'&&s.selectingTeam!=null&&playerTeam(s,who)===s.selectingTeam);}
function requireSelector(s:LettersState,who:RoomActor){if(!canSelect(s,who))fail('اختيار الحرف للفريق صاحب الإجابة الصحيحة أو المضيف.');}
function requireHost(who:RoomActor){if(!who.host)fail('هذه الحركة للمضيف فقط.');}
function requirePhase(s:LettersState,...phases:Phase[]){if(!phases.includes(s.phase))fail('تغيّرت مرحلة اللعب.');}
function eligible(s:LettersState,team:Team|null){
  const a=s.active;
  // Winning the previous question grants letter selection only, even in older saved rooms.
  return !!a&&s.phase==='question'&&team!==null&&!a.bellWinner&&(a.exclusiveTeam==null||a.exclusiveTeam===team);
}
function canBuzz(s:LettersState,who:RoomActor,now:number){
  const a=s.active,team=playerTeam(s,who);
  return !!a&&s.options.mode!=='host'&&!who.host&&eligible(s,team)&&now>=a.bellOpensAt&&(!a.deadline||now<a.deadline);
}
function canAnswer(s:LettersState,who:RoomActor,now:number){
  const a=s.active,team=playerTeam(s,who);
  if(!a||who.host||s.options.mode==='host'||!a.deadline||now<a.bellOpensAt||now>=a.deadline)return false;
  return a.bellWinner?a.bellWinner.playerId===who.id:team!==null&&a.exclusiveTeam===team;
}
function progressivePrompt(a:Attempt,now:number){
  const words=letterWords(a.card.prompt);
  const count=a.revealedForRival?words.length:(a.frozenWords??revealedWordCount(words.length,a.revealStartAt??a.bellOpensAt,now));
  const complete=count===words.length;
  return {text:complete?a.card.prompt:words.slice(0,count).join(' '),count,total:words.length,complete};
}
function promptProjection(s:LettersState,a:Attempt,now:number){
  if(s.options.hostHandsetOnly)return {text:'',count:0,total:0,complete:false};
  if(s.options.progressiveReveal)return progressivePrompt(a,now);
  const total=letterWords(a.card.prompt).length;
  return {text:a.card.prompt,count:total,total,complete:true};
}
// Conditional polling must change when the next visible word becomes due, even with no player moves.
export function lettersRevealTimeline(s:LettersState){
  const a=s.active;
  if(!a||s.phase!=='question'||!s.options.progressiveReveal||s.options.hostHandsetOnly||a.revealedForRival||a.frozenWords!==undefined)return null;
  return {start:a.revealStartAt??a.bellOpensAt,count:letterWords(a.card.prompt).length};
}
export const lettersCanJoin=(s:LettersState)=>s.phase==='lobby'&&s.options.mode!=='host';
function hasPlayableCell(s:LettersState){
  const unused=unusedByLetter(s);
  return s.cells.some(c=>c.owner===null&&unused.has(c.letter));
}
function finishCell(s:LettersState,team:Team|null,reason:string,now:number){
  const a=s.active!;
  s.history.push({kind:'question',index:a.index,letter:a.card.letter,question:a.card.prompt,answer:a.card.answer,team,reason,shownPrompt:promptProjection(s,a,now).text});
  if(team!==null){
    s.cells[a.index].owner=team;s.selectingTeam=team;
    const path=winningPath(s.cells,team,s.options.boardSize);
    if(path.length){s.winner=team;s.path=path;}
  }
  s.active=null;s.stageSeq++;
  if(s.winner!==null)s.endReason='won';
  else if(!hasPlayableCell(s))s.endReason='exhausted';
  s.phase=s.endReason?'finished':'result';
}
function adjustCell(s:LettersState,payload:Record<string,unknown>,now:number){
  requirePhase(s,'board','question','result','finished');
  const {index,team}=payload;
  if(typeof index!=='number'||!Number.isInteger(index)||!s.cells[index]||(team!==0&&team!==1&&team!==null))fail('اختر خلية وملكية صحيحتين.');
  const cell=s.cells[index],from=cell.owner;
  if(from===team)fail('الخلية مسجّلة بهذا اللون بالفعل.');
  // A voluntary stop remains stopped. A mistaken winning or final capture can reopen.
  const manual=s.endReason==='manual'||(s.phase==='finished'&&!s.endReason&&s.winner===null&&hasPlayableCell(s));
  if(s.active?.index===index)finishCell(s,team,team===null?'أعاد المضيف الخلية إلى اللوحة':'اعتمد المضيف الإجابة يدويًا لفريق '+s.options.names[team],now);
  cell.owner=team;
  // Correcting the latest result also corrects who chooses next; older board edits do not.
  if(!s.active&&s.history.findLast(h=>(h.kind??'question')==='question')?.index===index)s.selectingTeam=team;
  s.history.push({kind:'adjustment',index,letter:cell.letter,question:'',answer:'',team,from,
    reason:team===null?'أعاد المضيف الخلية إلى اللوحة':'صحّح المضيف ملكية الخلية لفريق '+s.options.names[team]});
  s.winner=null;s.path=[];
  for(const candidate of [0,1] as const){
    const path=winningPath(s.cells,candidate,s.options.boardSize);
    if(path.length){s.winner=candidate;s.path=path;break;}
  }
  s.endReason=manual?'manual':s.winner!==null?'won':!s.active&&!hasPlayableCell(s)?'exhausted':undefined;
  if(s.endReason){
    if(s.active)finishCell(s,null,'أُغلق السؤال بعد تعديل لوحة المضيف',now);
    s.phase='finished';
  }
  else if(s.phase==='finished')s.phase='board';
  s.stageSeq++;
  return s;
}
function revealForRival(a:Attempt,at:number){
  if(a.revealedForRival)return;
  const total=letterWords(a.card.prompt).length;
  const dwell=lettersReadingMs(total-(a.frozenWords??total));
  a.readingUntil=dwell?at+dwell:0;
  a.bellOpensAt=at+dwell;
  a.revealedForRival=true;delete a.frozenWords;
}
function moveOpportunity(s:LettersState,reason:string,at:number){
  const a=s.active!;
  a.readingUntil=0;a.bellOpensAt=at;a.openingTeam=null;
  if(a.exclusiveTeam!=null){
    a.exclusiveTeam=null;a.deadline=0;a.notice=reason+' · الجرس مفتوح للفريقين';
  }else{
    const previous=a.bellWinner!.team;
    a.exclusiveTeam=previous===0?1:0;
    if(s.options.progressiveReveal)revealForRival(a,at);
    a.deadline=a.bellOpensAt+lettersAnswerSeconds(s.options.answerSeconds)*1000;
    a.notice=reason+' · انتقلت الفرصة إلى '+s.options.names[a.exclusiveTeam];
  }
  a.excluded=a.exclusiveTeam===null?[]:[a.exclusiveTeam===0?1:0];
  a.bellWinner=null;s.stageSeq++;
}
// Map pre-update attempts to their original gate/claim times, not the time a tab reopened.
function upgradeAttempt(a:Attempt,seconds:number){
  a.revealStartAt=a.bellOpensAt;
  if(a.excluded.length){
    const previous=a.excluded[0],transferAt=a.bellOpensAt-BELL_COUNTDOWN_MS;
    a.exclusiveTeam=previous===0?1:0;a.deadline=transferAt+seconds*1000;a.bellOpensAt=transferAt;
  }else{
    a.exclusiveTeam=null;a.deadline=a.bellWinner?a.bellWinner.at+seconds*1000:0;
  }
}
function needsAttemptUpgrade(s:LettersState,a:Attempt){
  if(a.exclusiveTeam===undefined)return true;
  // Before the reading intermission existed a rival could remain on a frozen prefix.
  return s.options.progressiveReveal&&!a.revealedForRival
    &&(a.exclusiveTeam!=null||(!a.bellWinner&&a.frozenWords!==undefined));
}
function restoreAttempt(s:LettersState,a:Attempt){
  const seconds=lettersAnswerSeconds(s.options.answerSeconds);
  if(a.exclusiveTeam===undefined)upgradeAttempt(a,seconds);
  if(s.options.progressiveReveal&&!a.revealedForRival){
    if(a.exclusiveTeam!=null&&!a.bellWinner){
      revealForRival(a,a.bellOpensAt);a.deadline=a.bellOpensAt+seconds*1000;
    }else if(a.exclusiveTeam!=null||(!a.bellWinner&&a.frozenWords!==undefined)){
      // An already-claimed old turn keeps its original answer deadline.
      a.revealedForRival=true;delete a.frozenWords;
    }
  }
}
export function lettersClockAt(s:LettersState){
  return s.phase==='question'&&s.active?(needsAttemptUpgrade(s,s.active)?1:s.active.deadline):0;
}
export function settleLettersClock(s:LettersState,now=Date.now()):LettersState {
  const a=s.active;
  if(!a||s.phase!=='question'||(!needsAttemptUpgrade(s,a)&&(!a.deadline||now<a.deadline)))return s;
  const next=structuredClone(s),attempt=next.active!;
  if(needsAttemptUpgrade(next,attempt))restoreAttempt(next,attempt);
  // A sleeping room can miss the reading interval and both answer windows. Use the actual expiry.
  while(attempt.deadline&&now>=attempt.deadline)moveOpportunity(next,'انتهت مهلة الإجابة',attempt.deadline);
  return next;
}
export function actLetters(s:LettersState,who:RoomActor,action:string,payload:Record<string,unknown>={},now=Date.now()):LettersState {
  if(action==='adjustCell'){requireHost(who);return adjustCell(s,payload,now);}
  if(action==='setAnswerSeconds'){
    requireHost(who);requirePhase(s,'lobby','board','result');
    s.options.answerSeconds=checkedAnswerSeconds(payload.seconds);return s;
  }
  if(s.active&&needsAttemptUpgrade(s,s.active))restoreAttempt(s,s.active);
  const timed=settleLettersClock(s,now);
  if(timed!==s){
    // The current request can be the first one to observe a handoff or a reopening.
    // A legal press in the new window still counts. Never carry a stale verdict across it.
    if(action!=='bell')return timed;
    s=timed;
  }
  if(action==='chooseTeam'){
    requirePhase(s,'lobby');if(s.options.mode==='host')fail('هذا وضع شاشة المضيف.');
    const id=who.host?payload.playerId:who.id;
    const player=s.players.find(p=>p.id===id);
    if(!player||(payload.team!==0&&payload.team!==1))fail('اختر لاعبًا وفريقًا صالحين.');
    player.team=payload.team;return s;
  }
  if(action==='start'){
    requireHost(who);requirePhase(s,'lobby');
    if(s.options.mode!=='host'&&(!s.players.some(p=>p.team===0)||!s.players.some(p=>p.team===1)||s.players.some(p=>p.team===undefined)))fail('يلزم لاعب واحد في كل فريق، وتوزيع جميع اللاعبين أولًا.');
    s.phase='board';s.stageSeq++;return s;
  }
  if(action==='finish'){
    requireHost(who);if(s.phase==='finished')fail('انتهت الجلسة.');
    if(s.active)finishCell(s,null,'أنهى المضيف اللعبة',now);
    s.phase='finished';s.endReason='manual';s.stageSeq++;return s;
  }
  if(action==='replay'){
    requireHost(who);requirePhase(s,'finished');
    return {...s,endReason:undefined,cells:freshBoard(s.bank,s.options),used:[],active:null,history:[],winner:null,path:[],selectingTeam:null,stageSeq:s.stageSeq+1,phase:'lobby'};
  }
  if(action==='next'){
    requireSelector(s,who);requirePhase(s,'result');s.phase='board';s.stageSeq++;return s;
  }
  if(action==='open'){
    requireSelector(s,who);requirePhase(s,'board');
    const index=payload.index;
    if(typeof index!=='number'||!Number.isInteger(index)||!s.cells[index]||s.cells[index].owner!==null)fail('اختر خلية متاحة.');
    const used=new Set(s.used),matching=s.bank.map((q,id)=>({q,id})).filter(({q,id})=>q.letter===s.cells[index].letter&&!used.has(id));
    if(!matching.length)fail('نفدت الأسئلة الجديدة لهذا الحرف.');
    const {q,id}=matching[Math.floor(Math.random()*matching.length)];
    const bellOpensAt=now+BELL_COUNTDOWN_MS;
    s.used.push(id);s.active={index,card:q,bellOpensAt,revealStartAt:bellOpensAt,deadline:0,bellWinner:null,openingTeam:null,exclusiveTeam:null,excluded:[],notice:''};
    s.phase='question';s.stageSeq++;return s;
  }
  requirePhase(s,'question');
  const a=s.active!;
  if(action==='bell'){
    const shared=s.options.mode==='host';
    const team=shared?(payload.team===0||payload.team===1?payload.team:null):playerTeam(s,who);
    const allowed=shared?who.host&&eligible(s,team)&&now>=a.bellOpensAt&&(!a.deadline||now<a.deadline):canBuzz(s,who,now);
    if(!allowed||team===null)fail(a.bellWinner?'سبقك '+a.bellWinner.playerName+' إلى الجرس.':now<a.bellOpensAt?'انتظر انتهاء العد التنازلي للجرس.':'الجرس غير متاح لهذا الفريق.');
    const player=shared?{id:'team-'+team,name:s.options.names[team]}:s.players.find(p=>p.id===who.id)!;
    if(s.options.progressiveReveal&&!a.revealedForRival&&a.frozenWords===undefined){
      a.frozenWords=visibleLetterWords(a.card.prompt,a.revealStartAt??a.bellOpensAt,now);
    }
    a.bellWinner={playerId:player.id,playerName:player.name,team,teamName:s.options.names[team],at:now};
    // Claiming the transferred opportunity never replenishes the rival's remaining time.
    if(a.exclusiveTeam==null)a.deadline=now+lettersAnswerSeconds(s.options.answerSeconds)*1000;
    return s;
  }
  if(action==='skip'){
    requireHost(who);finishCell(s,null,'تخطّى المضيف السؤال',now);return s;
  }
  if(action==='answer'||action==='judge'){
    const entitled=a.bellWinner?.team??a.exclusiveTeam;
    if(entitled==null)fail('يلزم تسجيل ضغطة جرس أولًا.');
    if(now<a.bellOpensAt)fail('انتظر حتى ينتهي الفريق من قراءة السؤال.');
    let correct:boolean;
    if(action==='judge'){
      requireHost(who);if(typeof payload.correct!=='boolean')fail('حدّد نتيجة الإجابة.');
      correct=payload.correct;
    }else{
      if(!canAnswer(s,who,now))fail('حق الإجابة لصاحب الدور فقط.');
      if(typeof payload.text!=='string'||!payload.text.trim()||payload.text.length>250)fail('اكتب إجابة قصيرة.');
      correct=isAnswer(a.card,payload.text);
    }
    if(correct)finishCell(s,entitled,'إجابة صحيحة',now);
    else moveOpportunity(s,'إجابة غير صحيحة',now);
    return s;
  }
  return fail('حركة غير معروفة.');
}
export function viewLetters(s:LettersState,who:RoomActor,now=Date.now()){
  const a=s.active,ownTeam=playerTeam(s,who),remaining=unusedByLetter(s);
  const players=s.players.map(p=>({id:p.id,name:p.name,team:p.team??null}));
  const options={...s.options,answerSeconds:lettersAnswerSeconds(s.options.answerSeconds),mode:s.options.mode??'bell',progressiveReveal:s.options.progressiveReveal??false,hostHandsetOnly:s.options.hostHandsetOnly??false};
  const history=s.history.map(h=>({kind:h.kind??'question',from:h.from??null,index:h.index,letter:h.letter,team:h.team,reason:h.reason,
    question:options.hostHandsetOnly?'':h.shownPrompt??h.question,answer:options.hostHandsetOnly?'':h.answer}));
  const lastQuestionIndex=history.findLastIndex(h=>h.kind==='question');
  let lastResult=history[lastQuestionIndex]??null;
  if(lastResult){
    const correction=history.slice(lastQuestionIndex+1).findLast(h=>h.index===lastResult.index);
    if(correction)lastResult={...lastResult,team:correction.team,reason:correction.reason};
  }
  const visible=a?promptProjection(s,a,now):null;
  return {title:s.title,options,phase:s.phase,players,self:players.find(p=>p.id===who.id)??null,
    cells:s.cells.map(c=>({...c,available:c.owner===null&&remaining.has(c.letter)})),winner:s.winner,path:s.path,
    history,lastResult,serverNow:now,stageSeq:s.stageSeq,selectingTeam:s.selectingTeam??null,canChoose:canSelect(s,who),
    active:a&&visible?{index:a.index,letter:a.card.letter,prompt:visible.text,level:a.card.level,
      readingUntil:a.readingUntil&&now<a.readingUntil?a.readingUntil:0,bellOpensAt:a.bellOpensAt,deadline:a.deadline,bellWinner:a.bellWinner,excluded:a.excluded,notice:a.notice?.startsWith('اختيار الحرف والفرصة الأولى لـ ')?'':a.notice,
      openingTeam:null,exclusiveTeam:a.exclusiveTeam??null,progressiveReveal:options.progressiveReveal,hostHandsetOnly:options.hostHandsetOnly,
      revealFrozen:a.frozenWords!==undefined,promptComplete:visible.complete,visibleWordCount:visible.count,totalWords:visible.total,
      answer:who.host&&!options.hostHandsetOnly?a.card.answer:null,canBuzz:canBuzz(s,who,now),
      bellEligible:options.mode!=='host'&&!who.host&&eligible(s,ownTeam)&&(!a.deadline||now<a.deadline),
      sharedBellTeams:options.mode==='host'&&who.host&&now>=a.bellOpensAt&&(!a.deadline||now<a.deadline)?([0,1] as Team[]).filter(team=>eligible(s,team)):[],
      canJudge:who.host&&!!a.deadline&&now>=a.bellOpensAt&&now<a.deadline&&(!!a.bellWinner||a.exclusiveTeam!=null),
      canAnswer:canAnswer(s,who,now)}:null};
}
// Returned only by the separately authenticated moderator-handset endpoint.
export function readLettersModeratorQuestion(s:LettersState,now=Date.now()){
  if(!s.options.hostHandsetOnly||s.phase!=='question')return null;
  // The reader may be the first device to observe an expired bell.
  const settled=settleLettersClock(s,now),a=settled.active;
  if(!a)return null;
  const progress=s.options.progressiveReveal?progressivePrompt(a,now):null;
  const team=a.bellWinner?.team??a.exclusiveTeam;
  const timing=team==null||!a.deadline?null:{now,readingUntil:a.readingUntil??0,deadline:a.deadline,
    teamName:s.options.names[team],answerSeconds:lettersAnswerSeconds(s.options.answerSeconds)};
  return {timing,index:a.index,letter:a.card.letter,prompt:a.card.prompt,answer:a.card.answer,level:a.card.level,stageSeq:settled.stageSeq,
    reveal:progress?{text:progress.text,frozen:a.frozenWords!==undefined,complete:progress.complete}:null};
}
export type LettersRoomView=ReturnType<typeof viewLetters>;
