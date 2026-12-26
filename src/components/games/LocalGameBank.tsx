'use client';

import {useEffect,useState,lazy} from 'react';
import type {GameProps,Question} from '@/lib/types';
import {fetchJson} from '@/lib/client-api';
const LettersGame=lazy(()=>import('./LettersGame'));
const QuizGame=lazy(()=>import('./QuizGame'));
const TeamQuizGame=lazy(()=>import('./TeamQuizGame'));
import {usePlayAccess} from '../PlayAccessGuard';

export default function LocalGameBank({engine,...props}:GameProps&{engine:'letters'|'quiz'}){
  const trial=usePlayAccess()?.access==='trial';
  const [rows,setRows]=useState<Question[]|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(engine==='letters'||trial)return;
    let live=true;setError('');setRows(null);
    fetchJson('/api/local-bank?game='+engine).then(({questions})=>{if(live)setRows(questions);})
      .catch(e=>{if(live)setError(e instanceof Error?e.message:'تعذّر تحميل بنك الأسئلة.');});
    return()=>{live=false;};
  },[engine,retry,trial]);
  if(engine==='letters')return <LettersGame {...props}/>;
  if(trial)return <TeamQuizGame {...props}/>;
  if(!rows)return <section className="loading-state" aria-live="polite">{error?<><h2>{error}</h2><button className="button" onClick={()=>setRetry(retry+1)}>إعادة المحاولة</button><button className="button" onClick={props.onExit}>العودة</button></>:<><span className="loader"/><p>نجهّز أسئلة المضيف…</p></>}</section>;
  const data={...props.data,questions:rows};
  return <QuizGame {...props} data={data}/>;
}
