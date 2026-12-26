import {viewLetters,type LettersState} from './letters-room';
import type {RoomKind} from './room-types';
import type {PublicScreen,ScreenScore,ScreenCell} from './screen-types';

const phases:Record<string,string>={lobby:'بانتظار اكتمال اللمّة',reveal:'توزيع البطاقات',night:'حلول الليل',day:'وقت النقاش',discussion:'وقت النقاش',vote:'وقت التصويت',verdict:'نتيجة التصويت',shot:'حسم الجولة',finished:'انتهت المباراة',roundEnd:'ختام الجولة',board:'اختاروا التحدّي',question:'السؤال عليكم',prepared:'استعدّوا للسؤال',steal:'فرصة جديدة',result:'نتيجة الجولة',ready:'استعداد للدور',playing:'وقت التحدّي',paused:'توقف مؤقت',summary:'نتيجة الدور',answer:'الأجوبة على جوالاتكم',drawing:'ارسموا معًا',questioning:'وقت الأسئلة',guess:'التخمين الأخير'};
const text=(v:unknown,max=500)=>typeof v==='string'?v.slice(0,max):'';
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const list=(v:unknown):any[]=>Array.isArray(v)?v:[];
const color=(v:unknown)=>typeof v==='string'&&/^#[a-f\d]{6}$/i.test(v)?v:undefined;
const id=(v:unknown)=>typeof v==='number'?String(v):text(v,90);
function scores(teams:unknown):ScreenScore[]{return list(teams).map(t=>({id:id(t.id),name:text(t.name,60),points:num(t.score??t.points),color:color(t.color)}));}

/** Server-only projection: deliberately constructed field-by-field for every game. */
export function publicScreen(code:string,kind:RoomKind,s:any,now=Date.now()):PublicScreen {
  const members=list(s.players).map(p=>({id:id(p.id),name:text(p.name,60)}));
  const result:PublicScreen={code,kind,title:text(s.title,80),phase:text(s.phase,30),phaseLabel:phases[s.phase]??'الجلسة مستمرة',round:num(s.round),serverNow:now,deadline:num(s.deadline)||null,
    notice:'التحكم والأدوار الخاصة تبقى على جوالاتكم.',prompt:null,choices:[],answer:null,scores:[],members,board:[],boardColumns:5,boardCellColor:'#fffdf7',winningCells:[],activeCell:null,category:'',turnName:'',revealedImages:[],responses:[],drawing:[],quizCategories:[],winnerNames:[]};
  if(kind==='letters'){
    // Reuse the timed public prefix and handset privacy rule, never the moderator projection.
    const v=viewLetters(s as LettersState,{id:'_screen',host:false},now);
    result.prompt=v.active?.prompt||null;result.deadline=v.active?.deadline||null;
    const turn=v.active?(v.active.bellWinner?.team??v.active.exclusiveTeam):(v.phase==='board'||v.phase==='result'?v.selectingTeam:null);
    if(turn!=null)result.turnName=v.options.names[turn];
    result.notice=v.options.hostHandsetOnly?'السؤال مع المضيف. تابعوا اللوحة واستعدّوا للإجابة.':'الحرف عليكم، والفوز لفريقكم.';
    result.scores=v.options.names.map((name:string,i:number)=>({id:String(i),name,points:v.cells.filter(c=>c.owner===i).length,color:color(v.options.colors[i])}));
    result.boardColumns=v.options.boardSize;result.boardCellColor=color(v.options.cellColor)??'#fffdf7';result.winningCells=list(v.path).filter(Number.isInteger);result.activeCell=v.active?.index??null;
    result.board=v.cells.map((c:any,i:number)=>({index:i,label:text(c.letter,3),owner:c.owner==null?null:String(c.owner),color:c.owner==null?undefined:color(v.options.colors[c.owner]),available:c.available}));
    if(!v.active&&v.lastResult&&!v.options.hostHandsetOnly){result.prompt=text(v.lastResult.question);result.answer=text(v.lastResult.answer);}
    if(s.phase==='finished'&&v.winner!=null){const winner=result.scores.find(t=>t.id===String(v.winner));if(winner){result.winnerNames=[winner.name];result.winnerColor=winner.color;}}
  }else if(kind==='quiz'){
    result.scores=scores(s.teams);result.turnName=text(list(s.teams).find(t=>t.id===s.turnTeamId)?.name,60);
    const active=s.active,q=active?list(s.bank).find(q=>q.id===active.itemId):null;
    if(active&&q&&s.phase!=='prepared'&&s.phase!=='lobby'){
      result.prompt=q.charade?'تابعوا الممثّل واكتشفوا العبارة.':text(q.prompt);
      result.choices=q.charade?[]:list(q.options).map(v=>text(v,180));
      result.category=text(active.category,80);result.deadline=active.paused?null:num(active.deadline)||null;
      if(active.revealed)result.answer=text(q.answer);
    }
    result.boardColumns=Math.max(1,list(s.categories).length);
    result.quizCategories=list(s.categories).map(c=>({id:id(c.id),name:text(c.name,60),icon:text(c.icon,60),color:color(c.color)}));
    result.board=list(s.slots).map((slot,i)=>({index:i,label:text(list(s.categories).find(c=>c.id===slot.categoryId)?.name,60)+' · '+num(slot.value),categoryId:id(slot.categoryId),value:num(slot.value),status:['open','reserved','used','empty'].includes(slot.status)?slot.status:'empty',owner:slot.status==='open'?null:'used'}));
    if(s.phase==='finished')result.winnerNames=result.scores.filter(t=>list(s.winnerIds).includes(t.id)).map(t=>t.name);
  }else if(kind==='hive'){
    result.scores=scores(s.teams);result.boardColumns=6;result.turnName=text(list(s.teams).find(t=>t.id===(s.active?.answeringTeam??s.turn))?.name,60);
    result.board=list(s.cells).map((c,i):ScreenCell=>({index:i,label:text(c.categoryName,60)+' · '+num(c.value),category:text(c.categoryName,60),value:num(c.value),owner:c.owner==null?null:String(c.owner),color:color(list(s.teams).find(t=>t.id===c.owner)?.color),shielded:!!c.shielded,available:true}));
    result.winningCells=list(s.winningCells).filter(Number.isInteger);result.activeCell=s.active?.index??null;
    const a=s.active,q=a?list(s.bank)[a.cardIndex]:null;
    if(a&&q&&s.phase==='question'){
      result.prompt=text(q.prompt);result.choices=list(q.options).filter(o=>!list(a.removedOptions).includes(o)).map(o=>text(o,180));result.deadline=num(a.deadline)||null;result.category=text(q.categoryName,80);
    }else if(['result','finished'].includes(s.phase)){
      const last=list(s.history).at(-1);if(last?.kind==='answer'){result.prompt=text(last.question);result.answer=text(last.answer);}
    }
    if(s.phase==='finished'&&s.winner!=null){const winner=result.scores.find(t=>t.id===String(s.winner));if(winner){result.winnerNames=[winner.name];result.winnerColor=winner.color;}}
  }else if(kind==='live'){
    result.scores=members.map(p=>({...p,points:num(s.scores?.[p.id]?.points)})).sort((a,b)=>b.points-a.points);
    const q=s.index>=0?list(s.deck)[s.index]:null;
    if(q&&['question','reveal','finished'].includes(s.phase)){
      result.prompt=text(q.question);result.choices=list(q.options).map(o=>text(o,180));result.category=text(q.categoryName,80);
      if(s.phase!=='question')result.answer=text(q.options?.[q.correctIndex]);
    }
  }else if(kind==='words'){
    result.scores=scores(s.teams);result.turnName=text(list(s.teams)[s.teamIndex]?.name,60);
    result.category=text(s.scene?.category,80);result.notice='الكلمة مع الممثّل وحده. تابعوا التمثيل وخمّنوا مع فريقكم.';
    if(s.phase==='playing')result.prompt='الممثّل: '+(text(s.actorName,60)||text(members.find(p=>p.id===s.actorId)?.name,60)||'ممثّل الفريق');
  }else if(kind==='crime'){
    result.members=members.map(p=>({...p,alive:!list(s.eliminated).includes(p.id)}));
    result.notice=s.phase==='night'?'أغلقوا أعينكم واتبعوا تعليمات المضيف. الأدوار والاختيارات تبقى سرّية.':text(s.announcement)||result.notice;
    if(s.phase==='finished'&&s.winner)result.winnerNames=[s.winner==='mafia'?'المافيا':'أهل المدينة'];
  }else if(kind==='jarimah'){
    result.members=members.map(p=>({...p,alive:!list(s.dead).includes(p.id)}));
    result.notice=s.phase==='night'?'جوال كل لاعب يعرض تعليماته الخاصة. لا تُعرض البطاقات أو حركات الليل هنا.':s.phase==='finished'?text(s.verdict):result.notice;
    if(s.phase==='finished')result.winnerNames=members.filter(p=>list(s.winners).includes(p.id)).map(p=>p.name);
  }else if(kind==='guess'){
    result.scores=members.map(p=>({...p,points:num(s.scores?.[p.id])}));result.category=text(s.category?.name,80);
    result.turnName=text(members.find(p=>p.id===s.turnPlayerId)?.name,60);
    result.notice='كل صورة سرّ لصاحبها. تابعوا النقاط والدور، والبطاقات على جوالات اللاعبين.';
    if(s.rulesVersion===2){
      result.notice=s.phase==='reveal'?'كل لاعب يختار أو يحفظ صورته من جواله.':'اسألوا بنعم أو لا، واكتبوا التخمين في الجوال. النتيجة تُحسب تلقائيًا.';
      result.responses=members.map(p=>({name:p.name,text:`إخفاقات ${num(s.strikes?.[p.id])} / ${num(s.strikeLimit)||3} · ${list(s.skippedIds).includes(p.id)?'استخدم السكيب':'سكيب متاح'}`}));
    }
    if(s.phase==='finished'){
      result.revealedImages=list(s.result?.cards).map(item=>({playerName:text(members.find(p=>p.id===item.playerId)?.name,60),label:text(item.card?.label,120),url:text(item.card?.imageUrl,2000)})).filter(item=>/^(https:\/\/|\/(?!\/))/.test(item.url));
      result.winnerNames=members.filter(p=>p.id===s.result?.winnerId).map(p=>p.name);
    }
  }else if(kind==='salfa'){
    result.scores=members.map(p=>({...p,points:num(s.scores?.[p.id])}));result.category=text(s.category?.name,80);
    if(s.mode==='answers'&&['discussion','vote','result','finished'].includes(s.phase)){
      result.prompt=text(s.secret?.question);result.responses=members.map(p=>({name:p.name,text:text(s.answers?.[p.id],300)}));
    }
    if(s.mode==='drawing')result.drawing=list(s.drawing).flatMap(contribution=>list(contribution.strokes).map(stroke=>({color:color(stroke.color)??'#273044',width:Math.min(20,Math.max(1,num(stroke.width))),points:list(stroke.points).filter(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n))).map(p=>[Math.min(1,Math.max(0,p[0]))*1000,Math.min(1,Math.max(0,p[1]))*1000] as [number,number])}))).slice(0,500);
  }
  if(s.phase==='finished'&&['live','words','salfa'].includes(kind)&&result.scores.length){
    const max=Math.max(...result.scores.map(t=>t.points));result.winnerNames=result.scores.filter(t=>t.points===max).map(t=>t.name);
  }
  return result;
}
