'use client';
import {useEffect,useMemo,useState} from 'react';
import {Check,Clock3,Image as ImageIcon,Send,Shuffle,SkipForward,Target,X} from 'lucide-react';
import {arabicNumber} from '@/lib/types';
import type {GuessView as View} from '@/lib/guess-room';
import './guess-interactive.css';

type SendAction=(action:string,payload?:Record<string,unknown>)=>Promise<void>;
export function GuessClock({view}:{view:View}){
  const offset=useMemo(()=>view.serverNow-Date.now(),[view.serverNow]);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(timer);},[view.deadline]);
  const left=Math.max(0,Math.ceil((view.deadline-now-offset)/1000));
  return <div className={'gi-clock '+(left<=5?'is-urgent':'')} role="timer" aria-label={'متبقي '+arabicNumber(left)+' ثانية'}>
    <div><Clock3 size={19}/><span>وقت السؤال</span><strong>{arabicNumber(left)}<small>ث</small></strong></div>
    <progress value={Math.min(left,view.turnSeconds)} max={view.turnSeconds}/>
    {left===0&&<small>انتهى الوقت، ينتقل الدور تلقائيًا…</small>}
  </div>;
}

export function GuessStrikes({view}:{view:View}){
  return <div className="gi-strikes" aria-label="الإخفاقات والسكيب">{view.players.map(p=><div key={p.id}>
    <b>{p.name}</b><span className="gi-strike-dots" aria-label={arabicNumber(p.strikes)+' من '+arabicNumber(view.strikeLimit)+' إخفاقات'}>{Array.from({length:view.strikeLimit},(_,i)=><i key={i} className={i<p.strikes?'is-used':''}><X size={13}/></i>)}</span>
    <small><SkipForward size={13}/>{p.skipUsed?'السكيب مستخدم':'سكيب واحد'}</small>
  </div>)}</div>;
}

export function GuessChoices({view,disabled,send,onChoose}:{view:View;disabled:boolean;send:SendAction;onChoose:()=>void}){
  const [open,setOpen]=useState(false);
  useEffect(()=>{const hide=()=>setOpen(false);window.addEventListener('blur',hide);document.addEventListener('visibilitychange',hide);return()=>{window.removeEventListener('blur',hide);document.removeEventListener('visibilitychange',hide);};},[]);
  if(view.phase!=='reveal'||view.self.ready||view.self.choices.length<2)return null;
  return <div className="gi-choose-card"><button type="button" className="gi-secondary gi-wide" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(!open)}><Shuffle size={17}/>{open?'إخفاء الاختيارات':'أختار صورة من جوالي'}</button>
    {open&&<><p>اختر الصورة التي سيحاول منافسك معرفتها. هذه الاختيارات خاصة بك.</p><div className="gi-card-options">{view.self.choices.map(card=><button type="button" key={card.id} disabled={disabled} aria-pressed={view.self.card?.id===card.id} onClick={()=>{onChoose();void send('chooseCard',{cardId:card.id});setOpen(false);}}><img src={card.imageUrl} alt="" loading="lazy"/><b>{card.label}</b>{view.self.card?.id===card.id&&<Check size={17}/>}</button>)}</div></>}
  </div>;
}

export default function GuessInteractiveTurn({view,playerId,disabled,send}:{view:View;playerId:string;disabled:boolean;send:SendAction}){
  const [answer,setAnswer]=useState(''),[confirmSkip,setConfirmSkip]=useState(false);
  const ownTurn=view.turnPlayerId===playerId,observer=!view.self.participating;
  useEffect(()=>{setAnswer('');setConfirmSkip(false);},[view.stageSeq]);
  const turn=view.players.find(p=>p.id===view.turnPlayerId),last=view.lastEvent;
  const lastName=view.players.find(p=>p.id===last?.playerId)?.name??'اللاعب';
  const feedback=last?.kind==='wrong'?`تخمين ${lastName} غير صحيح. انحسب إخفاق.`:last?.kind==='timeout'?`انتهى وقت ${lastName}، والدور للطرف الثاني.`:last?.kind==='skip'?`${lastName} استخدم السكيب. الصورة تبدّلت.`:last?`آخر إجابة: ${last.kind==='yes'?'نعم':last.kind==='no'?'لا':'لا أعرف'}`:'';
  return <div className="gi-interactive-turn">
    <GuessClock view={view}/>
    {feedback&&<p className={'gi-turn-feedback '+(last?.kind==='wrong'?'is-wrong':'')} role="status" key={last?.seq}>{feedback}</p>}
    <span className="gi-overline">الدور {arabicNumber(view.turnNumber)}</span>
    <h2>{observer?`${turn?.name} يسأل الآن`:ownTurn?'سؤال ذكي… أو تخمين يحسمها':'اسمع السؤال، واضغط جوابك'}</h2>
    <p>{observer?'النقاط والإخفاقات تُحسب تلقائيًا. لا تحتاج لاعتماد فائز.':ownTurn?'اسأل عن صورة منافسك بصوتك. إذا عرفتها، اكتب اسمها هنا.':'جاوب عن صورتك بنعم أو لا. بعدها ينتقل الدور لك مباشرة.'}</p>
    {!observer&&(ownTurn?<>
      <form className="gi-guess-form" onSubmit={e=>{e.preventDefault();if(answer.trim()&&!disabled)void send('guess',{answer:answer.trim()});}}>
        <label htmlFor="guess-answer"><Target size={17}/>عرفت الصورة أو اللاعب؟</label>
        <input id="guess-answer" maxLength={80} value={answer} onChange={e=>setAnswer(e.target.value)} disabled={disabled} autoComplete="off" placeholder={view.category.id==='football'?'اكتب اسم اللاعب…':'اكتب الاسم…'}/>
        <button type="submit" className="gi-primary gi-wide" disabled={disabled||!answer.trim()}><Send size={17}/>هذا تخميني</button>
        <small>الاسم المختصر مقبول إذا كان معروفًا. التخمين الخاطئ يُحسب إخفاقًا وينقل الدور.</small>
      </form>
      <div className="gi-skip-area">{confirmSkip?<div role="group" aria-label="تأكيد السكيب"><p>نبدّل الصورة التي تحاول تخمينها، وينتقل الدور لمنافسك. مرة واحدة طوال التحدي.</p><button type="button" className="gi-secondary" disabled={disabled} onClick={()=>void send('skip')}><SkipForward size={16}/>أكيد، بدّل الصورة</button><button type="button" className="gi-text-button" onClick={()=>setConfirmSkip(false)}>أكمل بدون سكيب</button></div>:<button type="button" className="gi-secondary gi-wide" disabled={disabled||!view.self.canSkip} onClick={()=>setConfirmSkip(true)}><SkipForward size={17}/>{view.players.find(p=>p.id===playerId)?.skipUsed?'استخدمت السكيب':'سكيب · بدّل الصورة'}</button>}
      {!view.self.canSkip&&!view.players.find(p=>p.id===playerId)?.skipUsed&&<small>لا توجد صورة بديلة في هذا المستوى.</small>}</div>
    </>:<div className="gi-answer-options" role="group" aria-label="إجابتك عن الصورة">{([{value:'yes',label:'نعم',Icon:Check},{value:'no',label:'لا',Icon:X},{value:'unknown',label:'لا أعرف',Icon:ImageIcon}] as const).map(({value,label,Icon})=><button key={value} type="button" disabled={disabled} onClick={()=>void send('answer',{answer:value})}><Icon size={22}/><b>{label}</b></button>)}</div>)}
  </div>;
}
