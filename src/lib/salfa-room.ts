import type {AppData,GameConfig} from './types';
import type {RoomActor,RoomPlayer} from './room-types';
import {getSalfaTopics,getSalfaPrompts} from './salfa-bank';

export type SalfaMode='classic'|'answers'|'drawing';
export type SalfaPhase='lobby'|'reveal'|'questioning'|'answer'|'drawing'|'discussion'|'vote'|'guess'|'result'|'finished';
export interface SalfaOptions {rounds:number;discussionTime:number;answerTime:number;drawTime:number;voteTime:number;guessTime:number;}
export interface SalfaCategory {id:string;name:string;icon:string;color:string;}
export interface SalfaStroke {color:string;width:number;points:[number,number][];}
export interface SalfaContribution {playerId:string;strokes:SalfaStroke[];}
export interface SalfaResult {
  round:number;category:SalfaCategory;word:string|null;question:string|null;outsiderQuestion?:string|null;outsiderId:string;
  counts:Record<string,number>;votes:Record<string,string>;caught:boolean;escaped:boolean;
  guess:string|null;guessCorrect:boolean|null;awards:Array<{playerId:string;reason:'vote'|'escape'|'guess';points:number}>;canceled:boolean;
}
interface Topic extends SalfaCategory {enabled:boolean;words:string[];}
interface Prompt {id:string;categoryId:string;question:string;outsiderQuestion:string;enabled:boolean;}
interface SalfaSecret {outsiderId:string;word:string|null;question:string|null;outsiderQuestion:string|null;choices:string[];}
export interface SalfaState {
  game:'salfa';title:string;mode:SalfaMode;maxPlayers:number;options:SalfaOptions;categoryIds:string[];
  topics:Topic[];prompts:Prompt[];players:RoomPlayer[];phase:SalfaPhase;round:number;stageSeq:number;index:number;
  deadline:number|null;category:SalfaCategory|null;secret:SalfaSecret|null;order:string[];
  ack:string[];answers:Record<string,string>;drawing:SalfaContribution[];votes:Record<string,string>;
  scores:Record<string,number>;used:string[];outsiderCounts:Record<string,number>;
  result:SalfaResult|null;history:SalfaResult[];
}
const MODES:SalfaMode[]=['classic','answers','drawing'];
export const SALFA_DRAW_COLORS=['#273044','#7c5ce7','#e85764','#db9e32','#299e88','#408adb'] as const;
const defaults:SalfaOptions={rounds:3,discussionTime:120,answerTime:60,drawTime:30,voteTime:30,guessTime:30};
function fail(text:string):never{throw new Error(text);}
const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,max):'';
function object(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
function integer(input:unknown,fallback:number,min:number,max:number,message:string){
  const n=input===undefined?fallback:Number(input);
  if(!Number.isInteger(n)||n<min||n>max)fail(message);
  return n;
}
function options(input:Record<string,unknown>):SalfaOptions {
  return {
    rounds:integer(input.rounds,defaults.rounds,1,10,'عدد الجولات من ١ إلى ١٠.'),
    discussionTime:integer(input.discussionTime,defaults.discussionTime,15,600,'وقت النقاش من ١٥ إلى ٦٠٠ ثانية.'),
    answerTime:integer(input.answerTime,defaults.answerTime,15,180,'وقت الإجابة من ١٥ إلى ١٨٠ ثانية.'),
    drawTime:integer(input.drawTime,defaults.drawTime,10,120,'وقت الرسم من ١٠ إلى ١٢٠ ثانية.'),
    voteTime:integer(input.voteTime,defaults.voteTime,15,120,'وقت التصويت من ١٥ إلى ١٢٠ ثانية.'),
    guessTime:integer(input.guessTime,defaults.guessTime,10,120,'وقت التخمين من ١٠ إلى ١٢٠ ثانية.'),
  };
}
function category(topic:Topic):SalfaCategory{return {id:topic.id,name:topic.name,icon:topic.icon,color:topic.color};}
function randomIndex(n:number){return crypto.getRandomValues(new Uint32Array(1))[0]%n;}
function shuffled<T>(items:T[]){const list=[...items];for(let i=list.length-1;i>0;i--){const j=randomIndex(i+1);[list[i],list[j]]=[list[j],list[i]];}return list;}
function select<T>(items:T[]){return items[randomIndex(items.length)];}
function canon(text:string){return text.normalize('NFKC').replace(/[\p{M}ـ\u061c\u200e\u200f]/gu,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLocaleLowerCase('ar');}

export function initializeSalfa(config:GameConfig,raw:unknown,_platform:AppData):SalfaState {
  const input=object(raw),admin=object(config.settings);
  const allowed=Array.isArray(admin.allowedModes)?admin.allowedModes:MODES;
  const mode=String(input.mode??admin.mode??allowed[0]??'classic') as SalfaMode;
  if(!MODES.includes(mode)||!allowed.includes(mode))fail('نمط اللعب غير متاح في إعدادات الإدارة.');
  const allTopics=getSalfaTopics(config.settings).filter(topic=>topic.enabled) as Topic[];
  const allPrompts=getSalfaPrompts(config.settings).filter(prompt=>prompt.enabled) as Prompt[];
  const usable=allTopics.filter(topic=>mode==='answers'?allPrompts.some(prompt=>prompt.categoryId===topic.id):topic.words.length>=4);
  const ids=input.categoryIds===undefined?usable.map(topic=>topic.id):input.categoryIds;
  if(!Array.isArray(ids)||!ids.length||ids.length>40||ids.some(id=>typeof id!=='string'||!usable.some(topic=>topic.id===id))||new Set(ids).size!==ids.length)
    fail('اختر مجالًا متاحًا واحدًا على الأقل لهذه اللعبة.');
  const categoryIds=ids as string[],topics=usable.filter(topic=>categoryIds.includes(topic.id));
  const maxPlayers=integer(admin.maxPlayers,20,3,20,'عدد اللاعبين من ٣ إلى ٢٠.');
  const hostName=clean(input.hostName,32)||'المضيف';
  if(input.hostPlays===true&&typeof input.hostName==='string'&&input.hostName.trim().length>32)fail('اسم المضيف لا يتجاوز ٣٢ حرفًا.');
  return {game:'salfa',title:config.title,mode,maxPlayers,options:options({...admin,...input}),categoryIds:[...categoryIds],
    topics:structuredClone(topics),prompts:structuredClone(allPrompts.filter(prompt=>categoryIds.includes(prompt.categoryId))),
    players:input.hostPlays===true?[{id:'_host',name:hostName}]:[],phase:'lobby',round:0,stageSeq:0,index:0,deadline:null,category:null,secret:null,order:[],
    ack:[],answers:{},drawing:[],votes:{},scores:{},used:[],outsiderCounts:{},result:null,history:[]};
}
function enter(s:SalfaState,phase:SalfaPhase,seconds?:number){s.phase=phase;s.stageSeq++;s.deadline=seconds?Date.now()+seconds*1000:null;}
function startTurn(s:SalfaState,index:number){
  s.index=index;
  if(index>=s.order.length){enter(s,'discussion',s.options.discussionTime);return;}
  enter(s,s.mode==='drawing'?'drawing':'questioning',s.mode==='drawing'?s.options.drawTime:s.options.answerTime);
}
function startPlay(s:SalfaState){
  if(s.mode==='answers')enter(s,'answer',s.options.answerTime);
  else startTurn(s,0);
}
function chooseRoundContent(s:SalfaState):{category:SalfaCategory;word:string|null;question:string|null;outsiderQuestion:string|null;choices:string[]} {
  if(s.mode==='answers'){
    const choices=s.prompts.map(prompt=>({key:'prompt:'+prompt.id,prompt}));
    if(!choices.length)fail('أضف أسئلة الأجوبة لهذه المجالات من لوحة الإدارة.');
    const available=choices.filter(item=>!s.used.includes(item.key));
    const picked=select(available.length?available:choices);s.used.push(picked.key);
    const topic=s.topics.find(topic=>topic.id===picked.prompt.categoryId)!;
    return {category:category(topic),word:null,question:picked.prompt.question,outsiderQuestion:picked.prompt.outsiderQuestion,choices:[]};
  }
  const choices=s.topics.flatMap(topic=>topic.words.map(word=>({key:topic.id+':'+canon(word),topic,word})));
  if(!choices.length)fail('أضف كلمات لهذه المجالات من لوحة الإدارة.');
  const available=choices.filter(item=>!s.used.includes(item.key));
  const picked=select(available.length?available:choices);s.used.push(picked.key);
  // Only the outsider receives this shuffled list at the final guess; no answer index is exposed.
  const alternatives=shuffled(picked.topic.words.filter(word=>canon(word)!==canon(picked.word))).slice(0,7);
  return {category:category(picked.topic),word:picked.word,question:null,outsiderQuestion:null,choices:shuffled([picked.word,...alternatives])};
}
function deal(s:SalfaState){
  if(s.players.length<3||s.players.length>s.maxPlayers)fail(s.players.some(player=>player.id==='_host')?'تحتاجون ٣ لاعبين على الأقل مع المضيف.':'تحتاجون ٣ لاعبين على الأقل، غير شاشة المضيف.');
  if(s.round>=s.options.rounds)fail('اكتملت جولات هذه الجلسة.');
  const draw=chooseRoundContent(s);
  // Repeats remain possible so earlier public reveals never determine who must
  // be the next outsider in a small group.
  const outsider=select(s.players);
  s.outsiderCounts[outsider.id]=(s.outsiderCounts[outsider.id]??0)+1;
  s.secret={outsiderId:outsider.id,word:draw.word,question:draw.question,outsiderQuestion:draw.outsiderQuestion,choices:draw.choices};
  s.category=draw.category;s.round++;s.index=0;s.order=shuffled(s.players.map(player=>player.id));
  s.ack=[];s.answers={};s.drawing=[];s.votes={};s.result=null;
  for(const player of s.players)s.scores[player.id]??=0;
  enter(s,'reveal',60);
}
function award(s:SalfaState,playerId:string,reason:'vote'|'escape'|'guess'){
  s.scores[playerId]=(s.scores[playerId]??0)+1;
  s.result!.awards.push({playerId,reason,points:1});
}
function finishRound(s:SalfaState){
  if(!s.result)fail('لا توجد نتيجة جاهزة.');
  s.history.push(structuredClone(s.result));
  enter(s,s.round>=s.options.rounds?'finished':'result');
}
function resolveVotes(s:SalfaState){
  const counts:Record<string,number>={};
  for(const id of Object.values(s.votes))counts[id]=(counts[id]??0)+1;
  const outsider=s.secret!.outsiderId;
  // In the source game's answers mode survival requires strictly more than half
  // the participants NOT voting for the outsider; missing ballots grant no voter points.
  const avoidedVotes=Object.values(s.votes).filter(id=>id!==outsider).length;
  const escaped=avoidedVotes>s.players.length/2;
  const top=Math.max(0,...Object.values(counts));
  const leaders=Object.keys(counts).filter(id=>counts[id]===top);
  const caught=!escaped&&top>0&&leaders.length===1&&leaders[0]===outsider;
  s.result={round:s.round,category:s.category!,word:s.secret!.word,question:s.secret!.question,outsiderQuestion:s.mode==='answers'?s.secret!.outsiderQuestion:null,
    outsiderId:outsider,counts,votes:{...s.votes},caught,escaped,guess:null,guessCorrect:null,awards:[],canceled:false};
  for(const player of s.players)if(s.votes[player.id]===outsider)award(s,player.id,'vote');
  if(escaped)award(s,outsider,'escape');
  if(s.mode==='answers')finishRound(s);
  else enter(s,'guess',s.options.guessTime);
}
function completeGuess(s:SalfaState,choice:string|null){
  s.result!.guess=choice;
  s.result!.guessCorrect=choice!==null&&canon(choice)===canon(s.secret!.word!);
  if(s.result!.guessCorrect)award(s,s.secret!.outsiderId,'guess');
  finishRound(s);
}
function autoAdvance(s:SalfaState){
  if(s.phase==='reveal')startPlay(s);
  else if(s.phase==='questioning'||s.phase==='drawing')startTurn(s,s.index+1);
  else if(s.phase==='answer')enter(s,'discussion',s.options.discussionTime);
  else if(s.phase==='discussion')enter(s,'vote',s.options.voteTime);
  else if(s.phase==='vote')resolveVotes(s);
  else if(s.phase==='guess')completeGuess(s,null);
}
export function salfaClockAt(s:SalfaState){return s.deadline??0;}
export function salfaCanJoin(s:SalfaState){return s.phase==='lobby'&&s.players.length<s.maxPlayers;}
export function settleSalfaClock(original:SalfaState):SalfaState {
  if(!original.deadline||Date.now()<original.deadline)return original;
  const s=structuredClone(original);autoAdvance(s);return s;
}
export function normalizeSalfaStrokes(raw:unknown):SalfaStroke[]{
  if(!Array.isArray(raw)||raw.length<1||raw.length>12)fail('أضف من لمسة إلى ١٢ لمسة رسم فقط في دورك.');
  return raw.map(value=>{
    const item=object(value),width=Number(item.width),color=typeof item.color==='string'?item.color.toLowerCase():'';
    if(!SALFA_DRAW_COLORS.includes(color as typeof SALFA_DRAW_COLORS[number])||!Number.isInteger(width)||width<2||width>12)fail('اختر لونًا وسُمكًا من أدوات الرسم المتاحة.');
    if(!Array.isArray(item.points)||item.points.length<1||item.points.length>80)fail('الرسمة طويلة جدًا. أضف لمسة أبسط.');
    const points=item.points.map(point=>{
      if(!Array.isArray(point)||point.length!==2||point.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>1))fail('إحداثيات الرسمة غير صالحة.');
      return [(Math.round(Number(point[0])*10000)/10000),(Math.round(Number(point[1])*10000)/10000)] as [number,number];
    });
    return {color,width,points};
  });
}
function playerTarget(s:SalfaState,target:unknown,self?:string){
  if(typeof target!=='string'||!s.players.some(player=>player.id===target)||target===self)fail('اختر لاعبًا آخر من الجلسة.');
  return target as string;
}
function fresh(s:SalfaState,input:Record<string,unknown>){
  if(input.phase!==s.phase||input.round!==s.round||input.stageSeq!==s.stageSeq)fail('تغيّر الدور. انتظر تحديث الشاشة ثم أعد المحاولة.');
}
export function actSalfa(original:SalfaState,who:RoomActor|null,action:string,raw:unknown):SalfaState {
  if(!who)fail('انضم إلى الجلسة أولًا.');
  const actor=who!,s=structuredClone(original),input=object(raw),host=()=>{if(!actor.host)fail('هذه الحركة للمضيف فقط.');};
  if(!actor.host&&!s.players.some(player=>player.id===actor.id))fail('لا يوجد لك مقعد في هذه الجلسة.');
  if(action==='start'){host();if(s.phase!=='lobby')fail('بدأت الجلسة بالفعل.');deal(s);return s;}
  if(action==='kick'){host();if(s.phase!=='lobby')fail('تُعدّل قائمة اللاعبين قبل البداية فقط.');const id=playerTarget(s,input.target,'_host');s.players=s.players.filter(player=>player.id!==id);return s;}
  fresh(s,input);
  if(action==='playAgain'){
    host();if(s.phase!=='finished')fail('أنهِ الجلسة قبل إعادتها.');
    s.round=0;s.scores={};s.history=[];s.used=[];s.outsiderCounts={};deal(s);return s;
  }
  if(action==='restart'){
    host();if(s.phase!=='finished')fail('أنهِ الجلسة قبل العودة إلى الانتظار.');
    s.round=0;s.scores={};s.history=[];s.used=[];s.outsiderCounts={};s.category=null;s.secret=null;s.order=[];s.ack=[];s.answers={};s.drawing=[];s.votes={};s.result=null;s.index=0;
    enter(s,'lobby');return s;
  }
  if(action==='nextRound'){host();if(s.phase!=='result')fail('انتظر نتيجة الجولة.');deal(s);return s;}
  if(action==='extend'){host();if(!s.deadline)fail('لا يوجد مؤقت لهذه المرحلة.');s.deadline=Math.min(Date.now()+600000,Math.max(Date.now(),s.deadline!)+30000);return s;}
  if(action==='finish'){
    host();if(s.phase==='lobby'||s.phase==='finished')fail('لا توجد جلسة جارية لإنهائها.');
    if(s.phase==='guess'){completeGuess(s,null);enter(s,'finished');return s;}
    // Ending an unfinished round does not silently count abstentions as a win.
    if(s.phase!=='result'){
      s.result={round:s.round,category:s.category!,word:s.secret!.word,question:s.secret!.question,outsiderQuestion:s.mode==='answers'?s.secret!.outsiderQuestion:null,outsiderId:s.secret!.outsiderId,
        counts:{},votes:{},caught:false,escaped:false,guess:null,guessCorrect:null,awards:[],canceled:true};
      s.history.push(structuredClone(s.result));
    }
    enter(s,'finished');return s;
  }
  const late=!!s.deadline&&Date.now()>=s.deadline;
  if(action==='advance'){
    host();
    if(!['reveal','questioning','answer','drawing','discussion','vote','guess'].includes(s.phase))fail('لا توجد مرحلة تالية الآن.');
    if(['reveal','answer','vote','guess'].includes(s.phase)&&!late)fail('انتظر إكمال اللاعبين أو انتهاء الوقت.');
    autoAdvance(s);return s;
  }
  if(actor.host&&!s.players.some(player=>player.id===actor.id))fail('هذه الحركة من جوال اللاعب. شاشة العرض لا تحمل بطاقة.');
  if(late)fail('انتهى الوقت. انتظر انتقال المرحلة.');
  if(action==='ready'&&s.phase==='reveal'){
    if(s.ack.includes(actor.id))fail('أكّدت جاهزيتك من قبل.');s.ack.push(actor.id);
    if(s.ack.length===s.players.length)startPlay(s);return s;
  }
  if(action==='done'&&s.phase==='questioning'){
    if(s.order[s.index]!==actor.id)fail('السؤال للاعب الذي عليه الدور.');startTurn(s,s.index+1);return s;
  }
  if(action==='answer'&&s.phase==='answer'){
    if(Object.hasOwn(s.answers,actor.id))fail('إجابتك مثبتة ولا يمكن تعديلها.');
    if(typeof input.text!=='string'||!input.text.trim()||input.text.trim().length>160)fail('اكتب إجابة من حرف إلى ١٦٠ حرفًا.');
    s.answers[actor.id]=clean(input.text,160);
    if(Object.keys(s.answers).length===s.players.length)enter(s,'discussion',s.options.discussionTime);return s;
  }
  if(action==='draw'&&s.phase==='drawing'){
    if(s.order[s.index]!==actor.id)fail('انتظر دورك لتضيف لمستك على الرسمة.');
    s.drawing.push({playerId:actor.id,strokes:normalizeSalfaStrokes(input.strokes)});startTurn(s,s.index+1);return s;
  }
  if(action==='vote'&&s.phase==='vote'){
    if(Object.hasOwn(s.votes,actor.id))fail('صوتك مثبت ولا يمكن تغييره.');
    s.votes[actor.id]=playerTarget(s,input.target,actor.id);
    if(Object.keys(s.votes).length===s.players.length)resolveVotes(s);return s;
  }
  if(action==='guess'&&s.phase==='guess'){
    if(s.secret!.outsiderId!==actor.id)fail('التخمين الأخير للاعب الذي كان برا السالفة.');
    if(typeof input.choice!=='string'||!s.secret!.choices.includes(input.choice))fail('اختر السالفة من الخيارات المعروضة.');
    completeGuess(s,input.choice);return s;
  }
  return fail('هذه الحركة غير متاحة في المرحلة الحالية.');
}
function publicResult(result:SalfaResult|null,showWord:boolean):SalfaResult|null {
  if(!result)return null;
  return {...structuredClone(result),word:showWord?result.word:null};
}
export function viewSalfa(s:SalfaState,who:RoomActor){
  const member=s.players.find(player=>player.id===who.id);
  if(!who.host&&!member)fail('انضم إلى الجلسة أولًا.');
  const ended=s.phase==='result'||s.phase==='finished';
  const votedOut=s.phase==='guess'||ended;
  const answersPublic=s.mode==='answers'&&['discussion','vote','result','finished'].includes(s.phase);
  const turn=['questioning','drawing'].includes(s.phase)?{playerId:s.order[s.index],targetId:s.order[(s.index+1)%s.order.length],index:s.index,total:s.order.length}:null;
  const submitted=(id:string)=>s.mode==='answers'?Object.hasOwn(s.answers,id):s.mode==='drawing'?s.drawing.some(contribution=>contribution.playerId===id):s.order.indexOf(id)>=0&&s.order.indexOf(id)<s.index;
  const outsider=s.secret?.outsiderId;
  let privateCard:{word?:string;outsider?:boolean;question?:string}|null=null;
  if(member&&s.secret&&s.phase!=='lobby'){
    if(s.mode==='answers')privateCard={question:member.id===outsider?s.secret.outsiderQuestion!:s.secret.question!};
    else privateCard=member.id===outsider?{outsider:true}:{word:s.secret.word!};
  }
  const maxScore=Math.max(0,...s.players.map(player=>s.scores[player.id]??0));
  return {game:s.game,title:s.title,mode:s.mode,phase:s.phase,round:s.round,stageSeq:s.stageSeq,index:s.index,deadline:s.deadline,serverNow:Date.now(),options:{...s.options},maxPlayers:s.maxPlayers,
    hostPlays:s.players.some(player=>player.id==='_host'),hostPlayerId:s.players.some(player=>player.id==='_host')?'_host':null,
    players:s.players.map(player=>({id:player.id,name:player.name,score:s.scores[player.id]??0,ready:s.ack.includes(player.id),submitted:submitted(player.id),voted:Object.hasOwn(s.votes,player.id)})),
    categories:s.topics.map(category),category:s.category?{...s.category}:null,acknowledged:s.ack.length,
    submitted:s.mode==='answers'?Object.keys(s.answers).length:s.mode==='drawing'?s.drawing.length:s.index,
    ballots:Object.keys(s.votes).length,turn,question:answersPublic?s.secret?.question??null:null,
    answers:answersPublic?s.players.map(player=>({playerId:player.id,text:s.answers[player.id]??''})):[],
    drawing:s.mode==='drawing'?structuredClone(s.drawing):[],
    self:member?{ready:s.ack.includes(member.id),submitted:submitted(member.id),voted:Object.hasOwn(s.votes,member.id),myVote:s.votes[member.id]??null,
      canAct:(s.phase==='reveal'&&!s.ack.includes(member.id))||(s.phase==='answer'&&!Object.hasOwn(s.answers,member.id))||
        (s.phase==='vote'&&!Object.hasOwn(s.votes,member.id))||(turn?.playerId===member.id)||(s.phase==='guess'&&member.id===outsider),
      private:privateCard,choices:s.phase==='guess'&&member.id===outsider?[...s.secret!.choices]:null}:null,
    outsiderId:votedOut?outsider??null:null,result:publicResult(s.result,ended),history:structuredClone(s.history),
    winners:s.phase==='finished'?s.players.filter(player=>(s.scores[player.id]??0)===maxScore).map(player=>player.id):[]};
}
export type SalfaView=ReturnType<typeof viewSalfa>;
