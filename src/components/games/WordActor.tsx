'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowRight,Clock3,Clapperboard,Eye,EyeOff,KeyRound} from 'lucide-react';
import {ApiFailure,postJson} from '@/lib/client-api';
import {arabicNumber as n,difficultyLabels,type Difficulty} from '@/lib/types';
import WordGenreArt from './WordGenreArt';
import './words.css';

interface PrivateCard {teamName:string;actorName:string;phase:'ready'|'playing'|'paused';deadline:number;remaining:number;serverNow:number;card:{word:string;category:string;difficulty:Difficulty;points:number}}
type Props={code:string;token:string;onExit:()=>void};
function actorDeviceKey(){
  const storageKey='samar-private-actor-device-v1';
  try{
    let key=localStorage.getItem(storageKey);
    if(!key||!/^[a-f0-9]{64}$/.test(key)){
      key=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
      localStorage.setItem(storageKey,key);
    }
    return key;
  }catch{throw new Error('اسمح بتخزين بيانات ألعاب سمرة على هذا الجوال لاستعادة بطاقتك بعد التحديث.');}
}
function PrivateTurn({code,token,onExit}:Props){
  const [snapshot,setSnapshot]=useState<PrivateCard|null>(null),[show,setShow]=useState(false),[engaged,setEngaged]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(0),[now,setNow]=useState(Date.now);
  const active=useRef(false),sequence=useRef(0),locked=useRef(false),endAt=useRef(0);
  useEffect(()=>{
    active.current=true;
    const cover=()=>{if(document.hidden){sequence.current++;locked.current=false;setBusy(false);setEngaged(false);setShow(false);setSnapshot(null);}};
    document.addEventListener('visibilitychange',cover);
    return()=>{active.current=false;sequence.current++;document.removeEventListener('visibilitychange',cover);};
  },[]);
  const read=useCallback(async(reveal:boolean)=>{
    if(locked.current||document.hidden)return;
    const serial=++sequence.current;locked.current=true;if(reveal)setBusy(true);
    try{
      const next=await postJson<PrivateCard>('/api/word-actor',{code,token,deviceKey:actorDeviceKey()});
      if(serial!==sequence.current||!active.current)return;
      const localTime=Date.now();
      endAt.current=localTime+(next.deadline-next.serverNow);
      setNow(localTime);setSnapshot(next);setEngaged(true);if(reveal)setShow(true);setError('');setStatus(0);
    }catch(e){
      if(serial!==sequence.current||!active.current)return;
      setSnapshot(null);setShow(false);setEngaged(false);setStatus(e instanceof ApiFailure?e.status:0);setError(e instanceof Error?e.message:'تعذّر الوصول إلى البطاقة.');
    }finally{if(serial===sequence.current&&active.current){locked.current=false;setBusy(false);}}
  },[code,token]);
  useEffect(()=>{if(!engaged)return;const poll=setInterval(()=>void read(false),2000);const tick=setInterval(()=>setNow(Date.now()),400);return()=>{clearInterval(poll);clearInterval(tick);};},[engaged,read]);
  const seconds=snapshot?.phase==='paused'?Math.ceil(snapshot.remaining/1000):Math.max(0,Math.ceil((endAt.current-now)/1000));
  const expired=snapshot?.phase==='playing'&&seconds<=0,display=!!snapshot&&show&&!expired;
  const permanent=status===403||status===409||status===410||status===404||status===400;
  return <main className="wd-game wd-private-page"><nav className="wd-nav"><button onClick={onExit}><ArrowRight size={16}/>الرئيسية</button><span>ولا كلمة · بطاقة الممثّل</span></nav>
    <div className="wd-private-stage"><div className="wd-private-header"><span className="wd-label"><KeyRound size={15}/> للممثّل وحده</span>
      <h1>{snapshot?.actorName?'بطاقة '+snapshot.actorName:'بطاقة المشهد'}</h1><p>{snapshot?snapshot.teamName:'أبقِ شاشة جوالك بعيدًا عن أعين الفريق.'}</p></div>
      {error&&<div className="wd-tip wd-private-error" role="alert">{error}</div>}
      {permanent?<p>اطلب من المضيف رمزًا جديدًا للدور الحالي.</p>:<section className="wd-secret wd-private-ticket" data-open={display}>
        <div className="wd-ticket-frame" aria-hidden="true"/>
        {display?<><WordGenreArt category={snapshot.card.category}/><small>{snapshot.card.category} · {difficultyLabels[snapshot.card.difficulty]}</small>
          <h2>{snapshot.card.word}</h2><small>{n(snapshot.card.points)} نقطة</small><button onClick={()=>{setShow(false);setEngaged(false);setSnapshot(null);}}><EyeOff size={16}/>إخفاء العبارة</button></>:
        <><Clapperboard size={32}/><h2>{expired?'انتهى وقت المشهد':'أنت الممثّل؟'}</h2><p>{expired?'المضيف يعتمد نتيجة هذا الدور.':'أول جوال يستلم هذه البطاقة يصبح حاملها لهذا الدور.'}</p>
          {!expired&&<button disabled={busy} onClick={()=>void read(true)}><Eye size={16}/>{busy?'نفتح بطاقتك…':'استلم بطاقتي'}</button>}</>}
      </section>}
      {snapshot&&<div className="wd-performer-status" role="status"><Clock3 size={17}/>{snapshot.phase==='ready'?'استعد. يبدأ الوقت عندما يضغط المضيف «ابدأ».':snapshot.phase==='paused'?'أوقف المضيف الوقت مؤقتًا.':seconds?'وقت التمثيل · '+n(seconds)+' ثانية':'انتهى الوقت.'}</div>}
      <p className="wd-private-note"><EyeOff size={15}/> مثّل للفريق من دون كلام أو تهجئة. المضيف يعتمد التخمين.</p>
    </div>
  </main>;
}
export default function WordActor(props:Props){return <PrivateTurn key={props.code+'-'+props.token} {...props}/>;}
