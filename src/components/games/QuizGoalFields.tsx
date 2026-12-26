'use client';
import {useRef} from 'react';
import {Infinity as Unlimited, Trophy} from 'lucide-react';
export default function QuizGoalFields({value,onChange,defaultGoal=2000,disabled=false}:{value:number|null;onChange:(value:number|null)=>void;defaultGoal?:number;disabled?:boolean}){
  const last=useRef(value&&value>0?value:defaultGoal>0?defaultGoal:2000);
  function change(raw:string){
    const digits=raw.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
    if(!/^\d{0,6}$/.test(digits))return;
    const goal=Number(digits);
    if(goal>0&&goal<=100000)last.current=goal;
    onChange(goal>0?goal:null);
  }
  return <fieldset className="tq-goal-fields" disabled={disabled}><legend>هدف الفوز</legend>
    <div className="tq-goal-choices"><button type="button" aria-pressed={value!==0} onClick={()=>onChange(last.current)}><Trophy size={16}/>بالنقاط</button>
      <button type="button" aria-pressed={value===0} onClick={()=>onChange(0)}><Unlimited size={17}/>لعب مفتوح</button></div>
    {value===0?<small>بلا حدّ للنقاط. أنهِ الجلسة متى شئت، ويفوز الأعلى رصيدًا.</small>:<label className="tq-field">النقاط المطلوبة للفوز<input inputMode="numeric" dir="ltr" type="text" required maxLength={6} value={value??''} onChange={e=>change(e.target.value)} placeholder="2000"/>{value!==null&&value>100000&&<small role="alert">الحد الأعلى ١٠٠٬٠٠٠ نقطة.</small>}</label>}
  </fieldset>;
}
