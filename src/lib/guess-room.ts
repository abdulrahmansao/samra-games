import type {AppData,GameConfig} from './types';
import type {RoomActor,RoomPlayer} from './room-types';
import {GUESS_DIFFICULTIES,GUESS_ROUND_LIMITS,GUESS_TURN_SECONDS,GUESS_STRIKE_LIMITS,guessCardDifficulty,type GuessCard,type GuessCategory,type GuessDifficultyFilter,type GuessHostMode} from './guess-content';
import {getGuessCategories,getGuessCards} from './guess-bank';
import {guessAnswerMatches} from './guess-answer-match';

export type GuessPhase='lobby'|'reveal'|'playing'|'finished';
export type GuessPublicCard=Pick<GuessCard,'id'|'label'|'imageUrl'|'attribution'>;
export type GuessPublicCategory=Pick<GuessCategory,'id'|'name'|'icon'|'color'>;
export interface GuessResult {
  round:number;winnerId:string|null;turnCount:number;
  cards:Array<{playerId:string;card:GuessPublicCard}>;
  reason?:'correct'|'strikes'|'draw';
}
export interface GuessEvent {kind:'wrong'|'timeout'|'skip'|'yes'|'no'|'unknown';playerId:string;seq:number;}
export interface GuessState {
  game:'guess';title:string;phase:GuessPhase;round:number;stageSeq:number;
  category:GuessPublicCategory;bank:GuessCard[];players:RoomPlayer[];
  secrets:Record<string,GuessPublicCard>;readyIds:string[];turnPlayerId:string|null;turnNumber:number;
  claim:{playerId:string}|null;scores:Record<string,number>;used:string[];
  result:GuessResult|null;history:GuessResult[];
  hostMode?:GuessHostMode;difficulty?:GuessDifficultyFilter;roundLimit?:number;seriesId?:string;
  rulesVersion?:2;turnSeconds?:number;strikeLimit?:number;deadline?:number;
  strikes?:Record<string,number>;skippedIds?:string[];choiceIds?:Record<string,string[]>;
  resumePlayerId?:string|null;lastEvent?:GuessEvent|null;
}
function fail(message:string):never{throw new Error(message);}
function object(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function text(value:unknown,max:number,fallback:string){
  if(value===undefined)return fallback;
  if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail('اكتب اسمًا واضحًا لا يتجاوز '+max+' حرفًا.');
  return value.trim().replace(/\s+/g,' ');
}
function pick<T>(values:T[]):T{return values[crypto.getRandomValues(new Uint32Array(1))[0]%values.length];}
function publicCard(card:GuessCard):GuessPublicCard {
  return {id:card.id,label:card.label,imageUrl:card.imageUrl,...(card.attribution?{attribution:structuredClone(card.attribution)}:{})};
}
function publicCategory(category:GuessCategory):GuessPublicCategory {
  return {id:category.id,name:category.name,icon:category.icon,color:category.color};
}
export function initializeGuess(config:GameConfig,raw:unknown,_platform:AppData):GuessState {
  const input=object(raw),categories=getGuessCategories(config.settings).filter(item=>item.enabled);
  const hostMode=input.hostMode??config.settings.hostMode??'play';
  const difficulty=input.difficulty??config.settings.difficulty??'all';
  const roundLimit=input.roundLimit??config.settings.roundLimit??3;
  const turnSeconds=input.turnSeconds??config.settings.turnSeconds??30,strikeLimit=input.strikeLimit??config.settings.strikeLimit??3;
  if(hostMode!=='play'&&hostMode!=='host-only')fail('اختر المشاركة كلاعب أو إدارة التحدي فقط.');
  if(difficulty!=='all'&&!GUESS_DIFFICULTIES.includes(difficulty as never))fail('اختر مستوى صعوبة متاحًا.');
  if(typeof roundLimit!=='number'||!GUESS_ROUND_LIMITS.includes(roundLimit as never))fail('اختر جولة واحدة أو ٣ أو ٥ أو ١٠ جولات.');
  if(!GUESS_TURN_SECONDS.includes(turnSeconds as never))fail('اختر وقتًا بين ١٥ و٦٠ ثانية من الخيارات المتاحة.');
  if(!GUESS_STRIKE_LIMITS.includes(strikeLimit as never))fail('اختر حد الإخفاقات: ١ أو ٣ أو ٥.');
  const allCards=getGuessCards(config.settings).filter(item=>item.enabled&&(difficulty==='all'||guessCardDifficulty(item)===difficulty));
  const usable=categories.filter(category=>allCards.filter(card=>card.categoryId===category.id).length>=2);
  const selected=input.categoryId??usable[0]?.id;
  const category=usable.find(item=>item.id===selected);
  if(!category)fail('هذا المستوى يحتاج صورتين مختلفتين في المجال. اختر مستوى آخر أو كل المستويات.');
  const bank=allCards.filter(card=>card.categoryId===category!.id);
  if(new Set(bank.map(card=>card.id)).size!==bank.length)fail('توجد بطاقات مكررة في الفئة. راجع بنك الصور من لوحة الإدارة.');
  return {game:'guess',title:config.title,phase:'lobby',round:0,stageSeq:0,category:publicCategory(category!),bank:structuredClone(bank),
    hostMode:hostMode as GuessHostMode,difficulty:difficulty as GuessDifficultyFilter,roundLimit,seriesId:crypto.randomUUID(),
    rulesVersion:2,turnSeconds:turnSeconds as number,strikeLimit:strikeLimit as number,deadline:0,strikes:{},skippedIds:[],choiceIds:{},resumePlayerId:null,lastEvent:null,
    players:hostMode==='host-only'?[]:[{id:'_host',name:text(input.hostName,32,'المضيف')}],secrets:{},readyIds:[],turnPlayerId:null,turnNumber:0,
    claim:null,scores:hostMode==='host-only'?{}:{_host:0},used:[],result:null,history:[]};
}
export function guessCanJoin(state:GuessState){return state.phase==='lobby'&&state.players.length<2;}
function enter(s:GuessState,phase:GuessPhase){s.phase=phase;s.stageSeq++;}
function nextTurn(s:GuessState,now:number){
  s.turnPlayerId=s.players.find(player=>player.id!==s.turnPlayerId)!.id;s.turnNumber++;s.stageSeq++;
  if(s.rulesVersion===2)s.deadline=now+(s.turnSeconds??30)*1000;
}
function finish(s:GuessState,winnerId:string|null,reason?:GuessResult['reason']){
  if(winnerId!==null)s.scores[winnerId]=(s.scores[winnerId]??0)+1;
  s.result={round:s.round,winnerId,turnCount:s.turnNumber,cards:s.players.map(player=>({playerId:player.id,card:structuredClone(s.secrets[player.id])})),...(reason?{reason}:{})};
  s.history.push(structuredClone(s.result));s.claim=null;s.turnPlayerId=null;s.deadline=0;s.choiceIds={};enter(s,'finished');
}
function event(s:GuessState,kind:GuessEvent['kind'],playerId:string){s.lastEvent={kind,playerId,seq:s.stageSeq+1};}
export function guessClockAt(s:GuessState){return s.rulesVersion===2&&s.phase==='playing'?s.deadline??0:0;}
export function settleGuessClock(original:GuessState,now=Date.now()):GuessState{
  const deadline=guessClockAt(original);if(!deadline||now<deadline)return original;
  const s=structuredClone(original);event(s,'timeout',s.turnPlayerId!);nextTurn(s,now);return s;
}
function deal(s:GuessState){
  if(s.players.length!==2||(s.hostMode!=='host-only'&&s.players[0].id!=='_host')||(s.hostMode==='host-only'&&s.players.some(player=>player.id==='_host')))fail('يحتاج التحدّي لاعبين. في وضع «أدير فقط» ينتظر المضيف انضمام مشاركين اثنين.');
  if(s.round>=(s.roundLimit??100))fail('اكتملت جولات هذه السلسلة. ارجع إلى غرفة الانتظار لبدء تحدٍ جديد حسب باقتك.');
  const selected:GuessCard[]=[];
  for(const player of s.players){
    const different=s.bank.filter(card=>!selected.some(other=>other.id===card.id));
    const available=different.filter(card=>!s.used.includes(card.id));
    if(!available.length)s.used=[];
    const chosen=pick(available.length?available:different);
    if(!chosen)fail('أضف صورتين مختلفتين على الأقل لهذه الفئة.');
    selected.push(chosen);s.used.push(chosen.id);s.scores[player.id]??=0;
  }
  s.secrets=Object.fromEntries(s.players.map((player,index)=>[player.id,publicCard(selected[index])]));
  if(s.rulesVersion===2){
    // Disjoint private choices never contain the other player's secret or choices.
    s.choiceIds=Object.fromEntries(s.players.map((p,i)=>[p.id,[selected[i].id]]));
    const remaining=s.bank.filter(card=>!selected.some(item=>item.id===card.id)&&!s.used.includes(card.id));
    for(let i=0;remaining.length;i++){
      const chosen=pick(remaining);remaining.splice(remaining.indexOf(chosen),1);
      s.choiceIds[s.players[i%2].id].push(chosen.id);
    }
    s.strikes=Object.fromEntries(s.players.map(p=>[p.id,0]));s.deadline=0;s.resumePlayerId=null;s.lastEvent=null;
  }
  s.round++;s.readyIds=[];s.turnPlayerId=null;s.turnNumber=0;s.claim=null;s.result=null;enter(s,'reveal');
}
function fresh(s:GuessState,input:Record<string,unknown>){
  if(input.phase!==s.phase||input.round!==s.round||input.stageSeq!==s.stageSeq)fail('تغيّر الدور. راجع الشاشة المحدّثة ثم أعد المحاولة.');
}
export function actGuess(original:GuessState,who:RoomActor|null,action:string,raw:unknown,now=Date.now()):GuessState {
  if(!who||who.host!==(who.id==='_host')||(!who.host&&!original.players.some(player=>player.id===who.id)))fail('انضم إلى التحدّي أولًا.');
  const actor=who!,s=structuredClone(original),input=object(raw);
  const settled=settleGuessClock(original,now);if(settled!==original)return settled;
  const host=()=>{if(!actor.host)fail('تحديد النتيجة وإدارة التحدّي من صلاحيات المضيف.');};
  if(action==='start'){
    host();if(s.phase!=='lobby')fail('بدأ التحدّي بالفعل.');deal(s);return s;
  }
  if(action==='kick'){
    host();if(s.phase!=='lobby')fail('تغيير المنافس متاح قبل بدء التحدّي فقط.');
    if(typeof input.target!=='string'||input.target==='_host'||!s.players.some(player=>player.id===input.target))fail('اختر المنافس الموجود في الغرفة.');
    s.players=s.players.filter(player=>player.id!==input.target);return s;
  }
  fresh(s,input);
  if(action==='playAgain'){
    host();if(s.phase!=='finished')fail('أنهِ التحدّي الحالي قبل بدء جولة جديدة.');deal(s);return s;
  }
  if(action==='restart'){
    host();if(s.phase!=='finished')fail('أنهِ التحدّي الحالي قبل العودة إلى الغرفة.');
    s.round=0;s.seriesId=crypto.randomUUID();s.scores=Object.fromEntries(s.players.map(player=>[player.id,0]));s.used=[];s.history=[];s.secrets={};s.readyIds=[];
    s.turnPlayerId=null;s.turnNumber=0;s.claim=null;s.result=null;s.deadline=0;s.skippedIds=[];s.strikes={};s.choiceIds={};s.resumePlayerId=null;s.lastEvent=null;enter(s,'lobby');return s;
  }
  if(['ready','nextTurn','claim','guess','skip','chooseCard','answer'].includes(action)&&!s.players.some(player=>player.id===actor.id))fail('أنت تدير التحدّي فقط. الجاهزية والتخمين من صلاحيات اللاعبين.');
  if(action==='chooseCard'&&s.rulesVersion===2&&s.phase==='reveal'){
    if(s.readyIds.includes(actor.id))fail('ثبّتّ جاهزيتك؛ لا يمكن تغيير البطاقة بعد ذلك.');
    const card=s.bank.find(card=>card.id===input.cardId&&s.choiceIds?.[actor.id]?.includes(card.id));
    if(!card)fail('اختر صورة من اختياراتك الخاصة.');
    s.secrets[actor.id]=publicCard(card);if(!s.used.includes(card.id))s.used.push(card.id);s.stageSeq++;return s;
  }
  if(action==='ready'&&s.phase==='reveal'){
    if(s.readyIds.includes(actor.id))fail('أكّدت جاهزيتك من قبل.');s.readyIds.push(actor.id);
    if(s.readyIds.length===2){s.turnPlayerId=s.resumePlayerId??pick(s.players).id;s.turnNumber=s.resumePlayerId?s.turnNumber+1:1;s.resumePlayerId=null;s.choiceIds={};enter(s,'playing');if(s.rulesVersion===2)s.deadline=now+(s.turnSeconds??30)*1000;}return s;
  }
  if(s.phase!=='playing')fail('هذه الحركة غير متاحة في المرحلة الحالية.');
  if(action==='nextTurn'){
    if(s.turnPlayerId!==actor.id)fail('انتظر دورك لتسأل منافسك.');
    if(s.claim)fail('راجعوا طلب الفوز أولًا، ثم تابعوا التحدّي.');
    nextTurn(s,now);return s;
  }
  if(s.rulesVersion===2&&action==='answer'){
    if(s.turnPlayerId===actor.id)fail('الإجابة بنعم أو لا من اللاعب الآخر.');
    if(!['yes','no','unknown'].includes(String(input.answer)))fail('اختر نعم أو لا أو لا أعرف.');
    event(s,input.answer as 'yes'|'no'|'unknown',s.turnPlayerId!);nextTurn(s,now);return s;
  }
  if(s.rulesVersion===2&&action==='guess'){
    if(s.turnPlayerId!==actor.id)fail('التخمين في دورك فقط.');
    const answer=text(input.answer,80,'');if(!answer)fail('اكتب اسم الصورة أو اللاعب.');
    const other=s.players.find(p=>p.id!==actor.id)!,target=s.bank.find(card=>card.id===s.secrets[other.id].id)!;
    if(guessAnswerMatches(answer,target,s.bank)){finish(s,actor.id,'correct');return s;}
    s.strikes??={};s.strikes[actor.id]=(s.strikes[actor.id]??0)+1;event(s,'wrong',actor.id);
    if(s.strikes[actor.id]>=(s.strikeLimit??3))finish(s,other.id,'strikes');else nextTurn(s,now);
    return s;
  }
  if(s.rulesVersion===2&&action==='skip'){
    if(s.turnPlayerId!==actor.id)fail('السكيب في دورك فقط.');
    if(s.skippedIds?.includes(actor.id))fail('استخدمت السكيب الوحيد في هذا التحدي.');
    const other=s.players.find(p=>p.id!==actor.id)!;
    const alternatives=s.bank.filter(card=>!Object.values(s.secrets).some(secret=>secret.id===card.id));
    if(!alternatives.length)fail('لا توجد صورة أخرى في هذا المستوى لتبديل الهدف.');
    const unused=alternatives.filter(card=>!s.used.includes(card.id)),chosen=pick(unused.length?unused:alternatives);
    s.secrets[other.id]=publicCard(chosen);s.used.push(chosen.id);s.skippedIds=[...(s.skippedIds??[]),actor.id];
    s.readyIds=[];s.choiceIds={};s.deadline=0;s.resumePlayerId=other.id;event(s,'skip',actor.id);enter(s,'reveal');return s;
  }
  if(action==='claim'){
    if(s.rulesVersion===2)fail('اكتب تخمينك ليتحقق منه التحدي تلقائيًا.');
    if(s.claim)fail('يوجد طلب فوز بانتظار المضيف.');s.claim={playerId:actor.id};s.stageSeq++;return s;
  }
  if(action==='dismissClaim'){
    host();if(!s.claim)fail('لا يوجد طلب فوز الآن.');s.claim=null;s.stageSeq++;return s;
  }
  if(action==='finish'){
    host();const winner=input.winnerId;
    if(winner!==null&&(typeof winner!=='string'||!s.players.some(player=>player.id===winner)))fail('حدّد الفائز من اللاعبين، أو اختر التعادل.');
    if(s.rulesVersion===2&&winner!==null)fail('الفوز يتحقق تلقائيًا من التخمين. يمكنك إنهاء الجولة بلا نقاط فقط.');
    finish(s,winner as string|null,s.rulesVersion===2?'draw':undefined);return s;
  }
  return fail('هذه الحركة غير متاحة في المرحلة الحالية.');
}
export function viewGuess(s:GuessState,who:RoomActor,now=Date.now()){
  const member=s.players.find(player=>player.id===who.id);
  if((!member&&!who.host)||who.host!==(who.id==='_host'))fail('انضم إلى التحدّي أولًا.');
  const ready=!!member&&s.readyIds.includes(who.id),card=!member||s.phase==='lobby'?null:s.secrets[who.id]??null;
  return {game:s.game,title:s.title,phase:s.phase,round:s.round,stageSeq:s.stageSeq,category:{...s.category},
    hostMode:s.hostMode??'play',difficulty:s.difficulty??'all',roundLimit:s.roundLimit??100,seriesComplete:s.phase==='finished'&&s.round>=(s.roundLimit??100),
    rulesVersion:s.rulesVersion??1,turnSeconds:s.turnSeconds??30,strikeLimit:s.strikeLimit??3,deadline:guessClockAt(s),serverNow:now,lastEvent:s.lastEvent?{...s.lastEvent}:null,
    players:s.players.map(player=>({id:player.id,name:player.name,score:s.scores[player.id]??0,ready:s.readyIds.includes(player.id),strikes:s.strikes?.[player.id]??0,skipUsed:s.skippedIds?.includes(player.id)??false})),
    readyIds:[...s.readyIds],turnPlayerId:s.turnPlayerId,turnNumber:s.turnNumber,
    self:{card:card?structuredClone(card):null,participating:!!member,ready,canAdvance:!!member&&s.phase==='playing'&&!s.claim&&s.turnPlayerId===who.id,claimed:!!member&&s.claim?.playerId===who.id,
      choices:member&&s.phase==='reveal'&&!ready?s.bank.filter(card=>s.choiceIds?.[who.id]?.includes(card.id)).map(publicCard):[],
      canSkip:s.rulesVersion===2&&!!member&&s.phase==='playing'&&s.turnPlayerId===who.id&&!s.skippedIds?.includes(who.id)&&s.bank.some(card=>!Object.values(s.secrets).some(secret=>secret.id===card.id))},
    claim:s.claim?{...s.claim}:null,scores:{...s.scores},result:s.phase==='finished'&&s.result?structuredClone(s.result):null,
    history:structuredClone(s.history)};
}
export type GuessView=ReturnType<typeof viewGuess>;
