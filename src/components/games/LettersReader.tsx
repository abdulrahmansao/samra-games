'use client';
import {useEffect,useState} from 'react';
import {ArrowRight,BookOpen,Eye,LockKeyhole,Radio,RotateCw,Smartphone} from 'lucide-react';
import {ApiFailure,fetchJson} from '@/lib/client-api';
import {difficultyLabels} from '@/lib/types';
import type {readLettersModeratorQuestion} from '@/lib/letters-room';
import LettersTurnStatus from './LettersTurnStatus';
import './letters-reader.css';

interface Reading {
  code:string; title:string; phase:string;
  question:ReturnType<typeof readLettersModeratorQuestion>;
}
export default function LettersReader({code,onLogin,onExit}:{code:string;onLogin:()=>void;onExit:()=>void}){
  const [reading,setReading]=useState<Reading|null>(null),[error,setError]=useState(''),[status,setStatus]=useState(0),[retry,setRetry]=useState(0);
  useEffect(()=>{
    setReading(null);setStatus(0);setError('');
    let active=true,busy=false,timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      clearTimeout(timer);
      if(busy||!active||document.hidden)return;
      busy=true;let again=true,interval=1250;
      try{
        const next=await fetchJson<Reading>('/api/letters-reader?code='+encodeURIComponent(code));
        if(!active||document.hidden)return;
        setReading(next);setError('');setStatus(200);if(next.phase==='finished')interval=4500;
        else if(next.question?.timing){
          const {readingUntil,deadline,now}=next.question.timing;
          const remaining=(readingUntil>now?readingUntil:deadline)-now;
          if(remaining>0)interval=Math.min(1000,Math.max(100,(remaining-1)%1000+1));
        }else if(next.question?.reveal&&!next.question.reveal.frozen&&!next.question.reveal.complete)interval=350;
      }catch(cause){
        if(!active||document.hidden)return;
        const value=cause instanceof ApiFailure?cause.status:0;
        setStatus(value);setError(cause instanceof Error?cause.message:'تعذّر تحديث شاشة المضيف.');setReading(null);
        again=value===0||value>=500;
      }finally{busy=false;if(active&&again&&!document.hidden)timer=setTimeout(refresh,interval);}
    }
    const visible=()=>{if(document.hidden){clearTimeout(timer);setReading(null);}else void refresh();};
    void refresh();document.addEventListener('visibilitychange',visible);
    return()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  },[code,retry]);
  const question=reading?.question;
  return <main className="lr-page" dir="rtl">
    <nav><button className="letters-text-btn" onClick={onExit}><ArrowRight size={16}/> الرئيسية</button><span dir="ltr">{code}</span></nav>
    <header className="lr-intro"><span><LockKeyhole size={15}/> شاشة خاصة بالمضيف</span><h1>{reading?.title||'قارئ حروف وألوف'}</h1><p>اقرأ السؤال للفريقين من جوالك. شاشة اللعب تعرض اللوحة وحالة الجرس.</p></header>
    {question?<article className="lr-card" key={question.index+'/'+question.prompt}><header><b>{question.letter}</b><div><small>سؤال الحرف</small><strong>{difficultyLabels[question.level]}</strong></div></header>
      <h2>{question.reveal ? (question.reveal.text||'…')+(question.reveal.text&&!question.reveal.complete?' …':'') : question.prompt}</h2>
      {question.timing&&<LettersTurnStatus {...question.timing} voice="reader"/>}
      {question.reveal&&!question.reveal.complete&&<p className="lr-reveal-status">{question.reveal.frozen?'توقّفت الكلمات عند أول ضغطة جرس.':'اقرأ الكلمات كما تظهر.'}</p>}
      {question.reveal&&!question.reveal.complete&&<details><summary><BookOpen size={17}/> النص الكامل للمراجعة الخاصة</summary><p>{question.prompt}</p></details>}
      <details><summary><Eye size={17}/> إظهار الإجابة للمضيف</summary><strong>{question.answer}</strong></details>
    </article>:error?<section className="lr-empty" role="status"><LockKeyhole/><h2>{status===401?'ادخل بحساب المضيف':status===403?'هذه شاشة مضيف الجلسة':'تعذّر فتح القارئ'}</h2><p>{error}</p>
      {status===401||status===403?<><button className="button primary" onClick={onLogin}><Smartphone size={17}/>الدخول بحساب المضيف</button><a className="lr-site-login" href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/#letters-reader/'+code)} target="_top">الدخول بحساب ChatGPT</a></>:<button className="button" onClick={()=>setRetry(v=>v+1)}><RotateCw size={16}/>إعادة المحاولة</button>}
    </section>:<section className="lr-empty" role="status">{reading?.phase==='finished'?<BookOpen/>:<Radio/>}<h2>{!reading?'نفتح شاشة القراءة…':reading.phase==='finished'?'انتهت الجولة':'بانتظار اختيار حرف'}</h2>
      {reading&&reading.phase!=='finished'&&<p>اختر خلية من لوحة اللعب. سيظهر سؤالها هنا تلقائيًا.</p>}</section>}
  </main>;
}
