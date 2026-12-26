'use client';
import { useEffect, useId, useState } from 'react';
import { Clock3 } from 'lucide-react';

export default function LettersAnswerSeconds({value,onChange,disabled=false}:{value:number;onChange:(seconds:number)=>void;disabled?:boolean}){
  const id=useId(),[draft,setDraft]=useState(String(value)),[error,setError]=useState('');
  useEffect(()=>{setDraft(String(value));setError('');},[value,disabled]);
  function commit(){
    const normalized=draft.trim().replace(/[٠-٩]/g,n=>String(n.charCodeAt(0)-1632)).replace(/[۰-۹]/g,n=>String(n.charCodeAt(0)-1776));
    const seconds=Number(normalized);
    if(!/^\d+$/.test(normalized)||!Number.isInteger(seconds)||seconds<10||seconds>120){
      setDraft(String(value));setError('اختر من ١٠ إلى ١٢٠ ثانية. بقيت المدة السابقة.');return;
    }
    setDraft(String(seconds));setError('');
    if(seconds!==value)onChange(seconds);
  }
  return <div className="letters-duration">
    <label htmlFor={id}><Clock3 size={15}/> وقت الإجابة بعد الجرس</label>
    <div><input id={id} type="text" inputMode="numeric" pattern="[0-9٠-٩۰-۹]+" maxLength={3} disabled={disabled} value={draft}
      aria-describedby={id+'-hint'} onChange={e=>{setDraft(e.target.value);setError('');}} onBlur={commit}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/><span>ثانية</span></div>
    <small id={id+'-hint'} role={error?'status':undefined}>{error||'يبدأ العدّ عند أول ضغطة. إذا انتقل الدور قبل اكتمال السؤال، تظهر الكلمات الباقية للفريق الثاني. يقرأها أولًا ثم يحصل على وقت الإجابة كاملًا.'}</small>
  </div>;
}
