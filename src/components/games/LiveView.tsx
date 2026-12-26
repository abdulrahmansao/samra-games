'use client';
import WinnerStage from '../WinnerStage';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock3, Crown, Eye, Flag, Gamepad2, Layers, Medal, Play, Radio, RotateCcw, Trophy, UsersRound, Zap } from 'lucide-react';
import RoomInvite from '../RoomInvite';
import CategoryArt from '../CategoryArt';
import { useStageSound } from '@/hooks/use-game-audio';
import { useRoom } from '@/lib/room-client';
import { arabicNumber } from '@/lib/types';
import { shapeIcons, shapeNames } from './LiveGame';
import './live.css';

interface ScoreRow { id:string; name:string; points:number; correct:number }
interface View {
  phase:'lobby'|'question'|'reveal'|'finished'; title:string; timer:number; points:number; speedBonus:boolean;
  index:number; questionCount:number; deadline:number; autoNextAt:number; serverNow:number; maxPlayers:number;
  players:{id:string;name:string}[]; ranking:ScoreRow[]; answeredCount:number; myChoice:number|null;
  question:{text:string;category:string;categoryLook?:{id:string;color?:string;icon?:string};options:string[]}|null; correctIndex:number|null; distribution:number[]|null;
}
function Scoreboard({rows,playerId,final=false}:{rows:ScoreRow[];playerId:string;final?:boolean}) {
  let previous=-1, place=0;
  return <div className="lm-scoreboard"><h3><Trophy size={20}/>{final?'ترتيب السباق':'ترتيب اللاعبين'}</h3><ol>{rows.map((p,i)=>{
    if(p.points!==previous){previous=p.points;place=i+1;}
    return <li key={p.id} data-place={place} className={p.id===playerId?'lm-me':''}><span className="lm-rank">{place===1?<Crown size={17}/>:arabicNumber(place)}</span><div><b>{p.name} {p.id===playerId&&<small>أنت</small>}</b>{final&&<small>{arabicNumber(p.correct)} إجابات صحيحة</small>}</div><strong>{arabicNumber(p.points)} <small>نقطة</small></strong></li>;
  })}</ol></div>;
}
export default function LiveView({code,onExit}:{code:string;onExit:()=>void}) {
  const {room,loading,error,act,refresh,busy}=useRoom(code);
  const view = room?.view as View|undefined;
  const [seconds,setSeconds]=useState(0);
  const [actionError,setActionError]=useState('');
  const [confirmFinish,setConfirmFinish]=useState(false);
  const cue = view?.phase==='reveal' ? (view.correctIndex!==null && (room?.host ? !!view.distribution?.[view.correctIndex] : view.myChoice===view.correctIndex) ? 'correct' : 'reveal')
    : view?.phase==='question' ? 'question' : view?.phase==='finished' ? 'finish' : undefined;
  useStageSound(view && [code,view.index,view.phase].join('/'),cue,room?.host===true);
  useEffect(()=>{
    if(!view)return;
    const end=view.phase==='question'?view.deadline:view.phase==='reveal'?view.autoNextAt:0;
    if(!end)return;
    const localEnd=Date.now()+end-view.serverNow;
    function tick(){setSeconds(Math.max(0,Math.ceil((localEnd-Date.now())/1000)));}
    tick();const id=setInterval(tick,200);return ()=>clearInterval(id);
  },[view?.phase,view?.index,view?.serverNow,view?.deadline,view?.autoNextAt]);
  useEffect(()=>{setActionError('');setConfirmFinish(false);},[view?.phase,view?.index]);
  async function send(action:string,payload:Record<string,unknown>={}) {
    setActionError('');
    try {await act(action,payload);} catch(e){setActionError((e as Error).message || 'تعذر تنفيذ الطلب.');}
  }
  if(!room || !view)return <section className="lm-game lm-center-state" dir="rtl"><Radio size={32}/><h2>{loading?'نفتح غرفة لمحة…':'تعذّر فتح الغرفة'}</h2>{error&&<p className="lm-error" role="alert">{error}</p>}<div className="lm-buttons"><button type="button" className="lm-secondary" onClick={()=>refresh().catch(()=>{})}><RotateCcw size={16}/> إعادة المحاولة</button><button type="button" className="lm-primary" onClick={()=>{location.hash='join/'+code;}}>الدخول بالرمز</button><button type="button" className="lm-secondary" onClick={onExit}>الرئيسية</button></div></section>;
  const isHost=room.host;
  const own=view.ranking.find(p=>p.id===room.playerId);
  const question=view.question;
  const revealed=view.phase==='reveal';
  const currentAnswer=view.myChoice !== null && view.myChoice !== undefined;
  const leaders=view.ranking.filter(p=>p.points===view.ranking[0]?.points);
  return <section className="lm-game lm-room" dir="rtl">
    <nav className="lm-nav"><button type="button" onClick={onExit}><ArrowRight size={16}/> الرئيسـية</button><span><Radio size={15}/> {isHost?'شاشة المضيف':'شاشة اللاعب'} · <b dir="ltr">{code}</b></span></nav>
    {(error||actionError)&&<p role="alert" className="lm-error">{actionError||error}</p>}
    {view.phase==='lobby'&&<div className="lm-lobby"><div className="lm-lobby-main"><span className="lm-eyebrow"><Radio size={16}/> ردهة السباق</span><h1>{view.title}</h1><p>{isHost?'اعرض الرمز على الشاشة أو أرسل الرابط لأصحابك.':'وصلت إلى الغرفة! انتظر إشارة البداية من المضيف.'}</p><RoomInvite code={code}/><span className="lm-lobby-deco" aria-hidden="true">✦</span></div>
      <div className="lm-panel lm-lobby-people"><h2><UsersRound size={20}/> في الردهة <small>{arabicNumber(view.players.length)} / {arabicNumber(view.maxPlayers)}</small></h2>{view.players.length?<div className="lm-player-cloud">{view.players.map((p,i)=><span key={p.id} className={'lm-palette-'+i%4}>{p.name}</span>)}</div>:<p className="lm-empty">بانتظار أول لاعب يدخل من جواله…</p>}<div className="lm-lobby-details"><span><Layers size={15}/> {arabicNumber(view.questionCount)} سؤال</span><span><Clock3 size={15}/> {arabicNumber(view.timer)} ثانية</span><span><Trophy size={15}/> {arabicNumber(view.points)} نقطة</span></div>{isHost?<button type="button" className="lm-primary lm-create" disabled={busy||!view.players.length} onClick={()=>send('start')}><Play size={17}/> ابدأ السباق</button>:<p className="lm-wait"><i/> أنت جاهز للبدء</p>}</div></div>}
    {(view.phase==='question'||revealed)&&question&&<div className="lm-arena"><div className="lm-arena-main" key={view.index}><div className="lm-question-head"><div className="lm-category-stamp"><CategoryArt category={question.categoryLook??{icon:'Lightbulb'}}/><div><small>مجال السؤال</small><b>{question.category}</b></div></div><span className="lm-round-stamp">سؤال <b>{arabicNumber(view.index+1)}</b> / {arabicNumber(view.questionCount)}</span></div><div className={'lm-clock'+(seconds<=5?' urgent':'')}><span><Clock3 size={18}/>{revealed?'انتهى السؤال':seconds===0?'انتهى الوقت':`${arabicNumber(seconds)} ثانية`}</span><div><i style={{width:`${revealed?0:Math.min(100,seconds/view.timer*100)}%`}}/></div></div><h1 className="lm-main-question">{question.text}</h1>
      <div className="lm-choices" aria-label="خيارات الإجابة">{question.options.map((o,i)=>{
        const Icon=shapeIcons[i],selected=view.myChoice===i,correct=revealed&&view.correctIndex===i;
        const total=revealed?(view.distribution?.[i]??0):null;
        return <button type="button" key={`${view.index}-${i}`} className={`lm-choice lm-shape-${i}${selected?' lm-selected':''}${correct?' lm-correct':''}${revealed&&!correct?' lm-dim':''}`} aria-label={`${shapeNames[i]}، ${o}${correct?'، الإجابة الصحيحة':''}`} aria-pressed={selected} disabled={isHost||revealed||busy||currentAnswer||seconds<=0} onClick={()=>send('answer',{index:view.index,choice:i})}><span className="lm-answer-seal"><Icon size={24} strokeWidth={2.3} aria-hidden="true"/></span><b>{o}</b>{correct?<Check className="lm-answer-mark" size={22}/>:selected&&<Check className="lm-answer-mark" size={19}/>} {total!==null&&<small>{arabicNumber(total)} صوت</small>}</button>;
      })}</div>
      {revealed&&!!view.autoNextAt&&<p className="lm-auto-next" role="status"><Check size={17}/>{view.answeredCount===view.players.length?'اكتملت الإجابات':'انتهى وقت السؤال'} · {view.index+1===view.questionCount?'النتيجة النهائية':'السؤال التالي'} خلال {arabicNumber(seconds)} ثوانٍ</p>}
      {!isHost&&!revealed&&<p className="lm-feedback" role="status">{currentAnswer?<><Check size={18}/> تم تسجيل إجابتك. انتظر كشف النتيجة.</>:seconds<=0?'انتهى الوقت، انتظر كشف الحل.':'اختر إجابة واحدة من جوالك.'}</p>}
      {!isHost&&revealed&&<p className={`lm-feedback ${view.myChoice===view.correctIndex?'lm-good':''}`}>{view.myChoice===view.correctIndex?<><Zap size={18}/> إجابتك صحيحة!</>:view.myChoice==null?'انتهى السؤال قبل تسجيل إجابة.':'فرصة ثانية في السؤال القادم.'}</p>}
      {isHost&&<div className="lm-host-actions"><span><UsersRound size={16}/>{arabicNumber(view.answeredCount)} من {arabicNumber(view.players.length)} أجابوا</span>{!revealed?<button className="lm-primary" type="button" disabled={busy} onClick={()=>send('reveal',{index:view.index})}><Eye size={17}/> كشف الإجابة</button>:<button className="lm-primary" type="button" disabled={busy} onClick={()=>send('next',{index:view.index})}>{view.index+1>=view.questionCount?'اعرض النتيجة النهائية':'السؤال التالي'} <ArrowLeft size={17}/></button>}</div>}
      </div><aside className="lm-arena-aside">{isHost||revealed?<Scoreboard rows={view.ranking} playerId={room.playerId}/>:<div className="lm-panel lm-own-score"><Medal size={32}/><span>رصيدك في السباق</span><strong>{arabicNumber(own?.points||0)}</strong><small>نقطة</small></div>}{isHost&&<div className="lm-end-actions">{confirmFinish?<><p>إنهاء الجولة الآن واحتساب الإجابات الحالية؟</p><div className="lm-buttons"><button type="button" className="lm-secondary" onClick={()=>setConfirmFinish(false)}>متابعة اللعب</button><button type="button" className="lm-secondary" disabled={busy} onClick={()=>send('finish',{index:view.index})}>إنهاء الجولة</button></div></>:<button type="button" onClick={()=>setConfirmFinish(true)}><Flag size={15}/> إنهاء مبكر</button>}</div>}</aside></div>}
    {view.phase==='finished'&&<div className="lm-finals"><WinnerStage title={leaders.length===1?'مبروك يا '+leaders[0].name+'!':'تعادل في الصدارة!'} subtitle={leaders.map(p=>p.name).join('، ')+' · '+arabicNumber(leaders[0]?.points||0)+' نقطة'} color="#306d81"/><Scoreboard rows={view.ranking} playerId={room.playerId} final/><button type="button" className="lm-primary" onClick={onExit}><Gamepad2 size={17}/> العودة إلى المنصة</button></div>}
  </section>;
}
