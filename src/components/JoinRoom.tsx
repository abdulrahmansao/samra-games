'use client';
import {useEffect,useState,lazy} from 'react';
import { ArrowLeft, ArrowRight, Cast, Hash, RefreshCw, Smartphone, UsersRound } from 'lucide-react';
import GameOpening,{MatchPulse} from './GameOpening';
import FinishedAccountPrompt from './FinishedAccountPrompt';
import {takeOpening,MATCH_BEAT_EVENT,type MatchBeat} from '../lib/match-motion';
import {fetchRoom,joinRoom} from '@/lib/room-client';
import {normalizeRoomCode, type RoomKind} from '@/lib/room-types';
import {useNavigate} from '@tanstack/react-router';
import {sessionTarget} from '@/lib/session-links';
const HiveView=lazy(()=>import('./games/HiveView'));
const SalfaView=lazy(()=>import('./games/SalfaView'));
const GuessView=lazy(()=>import('./games/GuessView'));
const LettersBellView=lazy(()=>import('./games/LettersBellView'));
const MafiaView=lazy(()=>import('./games/MafiaView'));
const WordView=lazy(()=>import('./games/WordView'));
const LiveView=lazy(()=>import('./games/LiveView'));
const TeamQuizView=lazy(()=>import('./games/TeamQuizView'));
const JarimahView=lazy(()=>import('./games/JarimahView'));
export function JoinRoom({initialCode='',name='',onExit}:{initialCode?:string;name?:string;onExit:()=>void}){
 const navigate=useNavigate();
 const [code,setCode]=useState(initialCode),[display,setDisplay]=useState(name),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event:React.FormEvent){
   event.preventDefault();if(busy)return;setError('');setBusy(true);
   try{const result=await joinRoom(normalizeRoomCode(code),display);await navigate(sessionTarget(result.code));}
   catch(e){setError(e instanceof Error?e.message:'تعذّر الانضمام.');}finally{setBusy(false);}
 }
 return <main className="join-page"><button className="utility-back" onClick={onExit}><ArrowRight size={17}/>الرئيسية</button><section className="join-card"><div className="join-mark"><Smartphone size={34}/><span>✦</span></div><span className="section-kicker">مقعدك في اللمّة</span><h1>ادخل الغرفة</h1><p>خذ الرمز من المضيف، واكتب الاسم اللي تحب يعرفك فيه الفريق.</p><form onSubmit={submit}><label>رمز الغرفة<div className="join-input"><Hash size={18}/><input aria-label="رمز الغرفة" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} dir="ltr" placeholder="٠ ٠ ٠ ٠ ٠ ٠" value={code} onChange={e=>setCode(normalizeRoomCode(e.target.value).replace(/[^0-9]/g,''))} required/></div></label><label>اسمك في اللعبة<div className="join-input"><UsersRound size={18}/><input aria-label="اسمك في اللعبة" autoComplete="nickname" placeholder="مثل يمان" maxLength={32} required value={display} onChange={e=>setDisplay(e.target.value)}/></div></label>{error&&<p role="alert" className="inline-error">{error}</p>}<button className="button primary" disabled={busy||code.length!==6||!display.trim()}>{busy?'نحجز مقعدك…':'انضم للغرفة'}<ArrowLeft size={17}/></button></form><button type="button" className="button" disabled={busy||code.length!==6} onClick={()=>void navigate(sessionTarget(code,'screen'))}><Cast size={17}/>فتح الجلسة على التلفزيون</button><small>تقدر تنضم ضيفًا. ارجع من نفس المتصفح لو انقطع الاتصال.</small></section></main>;
}
export function RoomRoute({code,onExit,onKind,guest=false,onAccount}:{code:string;onExit:()=>void;onKind?:(code:string,kind:RoomKind,soundEnabled:boolean,host:boolean)=>void;guest?:boolean;onAccount?:(mode:'login'|'register')=>void}){
 const navigate=useNavigate();
 const [kind,setKind]=useState<RoomKind|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0),[finished,setFinished]=useState(false);
 const [opening,setOpening]=useState(''),[pulse,setPulse]=useState<{beat:MatchBeat;id:number}|null>(null);
 useEffect(()=>{
   let active=true,serial=0;let timer:ReturnType<typeof setTimeout>|undefined;
   setKind(null);setOpening('');setError('');setPulse(null);setFinished(false);
   function change(event:Event){
     const detail=(event as CustomEvent<{code:string;beat:MatchBeat;title:string;introEnabled:boolean}>).detail;
     if(detail.code!==code)return;
     if(detail.beat==='finish')setFinished(true);
     else if(detail.beat==='rematch'||detail.beat==='close')setFinished(false);
     setOpening('');
     if(document.hidden||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
     if(detail.beat==='rematch'){if(detail.introEnabled)setOpening(detail.title||'ألعاب سمرة');return;}
     if(detail.beat==='close')return;
     if(timer)clearTimeout(timer);
     setPulse({beat:detail.beat,id:++serial});
     timer=setTimeout(()=>setPulse(null),detail.beat==='finish'?1600:1100);
   }
   window.addEventListener(MATCH_BEAT_EVENT,change);
   fetchRoom(code).then(room=>{if(active){
     setKind(room.kind);setFinished(room.view.phase==='finished');onKind?.(code,room.kind,room.soundEnabled!==false,room.host);
     if(takeOpening(room))setOpening(room.view.title||'ألعاب سمرة');
   }}).catch(e=>{if(active)setError(e.message);});
   return()=>{active=false;clearTimeout(timer);window.removeEventListener(MATCH_BEAT_EVENT,change);};
 },[code,onKind,reload]);
 const View=kind==='guess'?GuessView:kind==='salfa'?SalfaView:kind==='hive'?HiveView:kind==='words'?WordView:kind==='letters'?LettersBellView:kind==='quiz'?TeamQuizView:kind==='jarimah'?JarimahView:kind==='crime'?MafiaView:kind==='live'?LiveView:null;
 if(View&&kind)return <>
   {opening&&<GameOpening game={kind} title={opening} onDone={()=>setOpening('')}/>}
   {pulse&&<MatchPulse key={pulse.id} beat={pulse.beat} game={kind}/>}
   {guest&&finished&&onAccount&&<FinishedAccountPrompt onAccount={onAccount}/>}
   <View code={code} onExit={onExit}/>
 </>;
 if(error)return <div className="error-state"><h2>العودة للغرفة</h2><p role="alert">{error}</p><button className="button primary" onClick={()=>setReload(value=>value+1)}><RefreshCw size={17}/>إعادة الاتصال</button><button className="button" onClick={()=>void navigate(sessionTarget(code,'join'))}>الانضمام بالرمز</button><button className="button" onClick={onExit}>الرئيسية</button></div>;
 return <div className="loading-state"><span className="loader"/><p>نستعيد آخر حركة في الغرفة…</p></div>;
}
