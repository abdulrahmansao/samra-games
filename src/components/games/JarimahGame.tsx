'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, EyeOff, MoonStar, Smartphone, UsersRound } from 'lucide-react';
import { createRoom } from '@/lib/room-client';
import { type GameProps } from '@/lib/types';
import { jarimahNames } from '@/lib/jarimah-roles';
import { JarimahHeroDeck } from './JarimahPortrait';
import JarimahShared from './JarimahShared';
import JarimahSharedOnline from './JarimahSharedOnline';
import JarimahRoleAtlas from '../JarimahRoleAtlas';
import MysteryGameDifference from './MysteryGameDifference';
import {usePlayAccess} from '../PlayAccessGuard';
import './jarimah.css';
import './jarimah-shared.css';
import './jarimah-entry.css';

export default function JarimahGame(props:GameProps){
  const {config,onExit}=props;
  const trial=usePlayAccess()?.access==='trial';
  const resumeId=typeof location!=='undefined'?location.hash.match(/\/shared\/([a-f0-9]{32})$/)?.[1]:undefined;
  const [single,setSingle]=useState(!!resumeId),[title,setTitle]=useState('');
  useEffect(()=>{if(!trial&&location.hash.endsWith('/saved'))setSingle(true);},[trial]);
  const [night,setNight]=useState(Number(config.settings.nightTime)||45);
  const [discussion,setDiscussion]=useState(Number(config.settings.discussionTime)||120);
  const [vote,setVote]=useState(Number(config.settings.voteTime)||45);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const setupBox=useRef<HTMLDivElement>(null);
  const names=jarimahNames(config.settings);
  async function start(e:React.FormEvent){
    e.preventDefault();if(busy)return;setBusy(true);setError('');
    try{const code=await createRoom('jarimah',config.id,{nightTime:night,discussionTime:discussion,voteTime:vote,title:title.trim()||config.title});location.hash='room/'+code;}
    catch(e){setError(e instanceof Error?e.message:'تعذّر إنشاء غرفة.');}finally{setBusy(false);}
  }
  if(single&&(trial||resumeId))return <JarimahSharedOnline {...props} onBack={()=>setSingle(false)} initialTimes={{nightTime:night,discussionTime:discussion,voteTime:vote}} initialTitle={title} resumeId={resumeId}/>;
  if(single)return <JarimahShared {...props} onBack={()=>setSingle(false)} initialTimes={{nightTime:night,discussionTime:discussion,voteTime:vote}} initialTitle={title}/>;
  return <section className="jr-shell jr-entry" dir="rtl"><div className="jr-top"><button onClick={onExit}><ArrowRight size={17}/>كل الألعاب</button><MysteryGameDifference game="jarimah"/></div>
  <div className="jr-hero"><div><span className="jr-label"><MoonStar size={16}/>ليلة واحدة. أسرار كثيرة.</span><h1>{config.title}</h1><p>تعرف بطاقتك أول الليل، لكن ممكن تتبدّل بدون ما تدري. اسمع، ناقش، واكتشفوا المجرم.</p><div className="jr-meta"><span><UsersRound size={16}/>٣–١٠ لاعبين</span><span><EyeOff size={16}/>كل واحد وسرّه</span></div><button className="jr-primary jr-hero-start" onClick={()=>setupBox.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}>جهّز الجولة <ArrowLeft size={17}/></button></div><JarimahHeroDeck names={names}/></div>
  <JarimahRoleAtlas game={config} canSeek={false} spotlight/>
  <div className="jr-entry-setup" ref={setupBox}>
  <div className="jrs-modes" aria-label="طريقة اللعب"><button type="button" aria-pressed="true" className="chosen"><UsersRound/><span><b>جوّال لكل لاعب</b><small>غرفة ورمز انضمام وشاشة للمضيف</small></span></button><button type="button" aria-pressed="false" onClick={()=>setSingle(true)}><Smartphone/><span><b>جوال واحد</b><small>مرّروا الجوال بينكم، وكل لاعب يشوف بطاقته سرًا</small></span></button></div>
  {trial&&<p className="jr-entry-foot">تجربتك تشمل ثلاث مباريات للغز منتصف الليل، سواء بجوال واحد أو بجوال لكل لاعب.</p>}
  <div className="jr-layout"><form className="jr-panel" onSubmit={start}><span className="jr-eyebrow">جمّع الربع</span><h2>نبدأ الليلة؟</h2><p>افتح غرفة وشارك الرمز. بعد ما يدخلون، اختر الشخصيات أو خلّنا نوزّعها لك.</p>
  <label className="jrs-label">اسم الجلسة<input value={title} maxLength={80} placeholder={config.title} onChange={e=>setTitle(e.target.value)}/></label>
  <details className="jr-setup-timing"><summary>تعديل وقت الأدوار والنقاش</summary><p>تنتهي نافذة الشخصية عند تنفيذ المطلوب. الوقت حدّ أقصى للانتظار.</p><div className="jr-time-fields">{[{text:'وقت كل دور ليلي',v:night,fn:setNight,max:120},{text:'وقت النقاش',v:discussion,fn:setDiscussion,max:600},{text:'وقت التصويت',v:vote,fn:setVote,max:180}].map(f=><label key={f.text}><span>{f.text}</span><div><input type="number" min={15} max={f.max} required value={f.v} onChange={e=>f.fn(Number(e.target.value))}/><small>ثانية</small></div></label>)}</div></details>{error&&<div className="jr-error" role="alert">{error}</div>}<button className="jr-primary" disabled={busy}>{busy?'نفتح ملف الليلة…':'ابدأ الآن وشارك الرمز'}<ArrowLeft size={18}/></button></form>
  <aside className="jr-panel jr-story"><span className="jr-eyebrow">اللعبة في ٣ خطوات</span>{[['١','شوف دورك ونفّذه','كل واحد يشوف بطاقته سرًا. إذا جاء دوره، يسوي المطلوب منه.'],['٢','افتحوا السالفة','وش شفت؟ ووش بدّلت؟ ناقشوا بعض، يمكن بطاقتك تغيّرت بدون ما تدري.'],['٣','صوّتوا واكشفوا الحقيقة','اختاروا المشتبه فيه. نكشف البطاقات، وبطاقتك الأخيرة تحدد فوزك.']].map(([i,t,b])=><div key={i}><span>{i}</span><section><h3>{t}</h3><p>{b}</p></section></div>)}</aside></div></div>
  <small className="jr-entry-foot">تُحفظ الجلسة تلقائيًا. ارجعوا لها وكملوا من مكانكم.</small></section>;
}
