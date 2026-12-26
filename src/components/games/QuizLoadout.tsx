'use client';

import {useState, type CSSProperties} from 'react';
import {Check, CheckCircle2, CornerUpLeft, Hand, HandCoins, Layers, MicOff, PhoneCall, RotateCcw, Scale, Scissors, ShieldCheck, TimerReset, Zap} from 'lucide-react';
import {availableQuizPowers, quizPowerChoices, type QuizPowerId} from '@/lib/quiz-powers';
import type {QuizRoomView, QuizTeam} from '@/lib/quiz-room';
import {arabicNumber as n} from '@/lib/types';
import PowerCardFace from './PowerCardFace';
import './quiz-loadout.css';

export const quizPowerVisuals = {
  pit:{icon:Layers,tone:'amber'}, double:{icon:Zap,tone:'violet'}, friend:{icon:PhoneCall,tone:'mint'},
  steal:{icon:HandCoins,tone:'amber'}, eliminate:{icon:Scissors,tone:'violet'}, extend:{icon:TimerReset,tone:'blue'},
  pass:{icon:CornerUpLeft,tone:'blue'}, review:{icon:Scale,tone:'mint'}, retry:{icon:RotateCcw,tone:'blue'},
  block:{icon:Hand,tone:'rose'}, silence:{icon:MicOff,tone:'violet'},
};

export function quizHasPower(v:QuizRoomView,team:QuizTeam|undefined,id:QuizPowerId){
  if(!team)return false;
  const allowed=v.availablePowers??availableQuizPowers(v.options);
  return allowed.includes(id)&&(team.powers?.includes(id)??!['retry','block','silence'].includes(id));
}

type Props={v:QuizRoomView;host:boolean;busy:boolean;send:(action:string,payload?:Record<string,unknown>)=>Promise<boolean>};
export default function QuizLoadout({v,host,busy,send}:Props){
  const teams=host&&v.options.mode==='verbal'?v.teams:v.self?.captain?v.teams.filter(t=>t.id===v.self?.teamId):[];
  const [teamId,setTeamId]=useState(teams[0]?.id??'');
  const [saved,setSaved]=useState(false);
  const team=teams.find(t=>t.id===teamId)??teams[0];
  if(!team)return null;
  const allowed=v.availablePowers??availableQuizPowers(v.options);
  const selected=team.powers??allowed.filter(id=>!['retry','block','silence'].includes(id));
  const limit=Math.min(v.options.powerLimit??4,allowed.length);
  const legacy=selected.length>limit;
  async function toggle(id:QuizPowerId){
    if(busy)return;
    const next=selected.includes(id)?selected.filter(value=>value!==id):[...selected,id];
    if(next.length>limit)return;
    setSaved(false);
    if(await send('selectPowers',{teamId:team.id,powers:next}))setSaved(true);
  }
  return <section className="ql-deck" aria-label="اختيار وسائل المساعدة" style={{'--ql-team':team.color} as CSSProperties}>
    <header className="ql-heading"><span className="ql-heading-icon"><ShieldCheck size={22}/></span><div><h2>جهّزوا وسائل المساعدة</h2><p>{legacy?'هذه جلسة محفوظة بوسائل المساعدة السابقة. يمكنك اعتماد حد البطاقات الحالي لهذا الفريق.':limit?'اختاروا حتى '+n(limit)+' بطاقات. لكل بطاقة استخدام واحد خلال الجلسة.':'وسائل المساعدة معطّلة لهذه الجلسة بإعدادات الإدارة.'}</p></div><span className="ql-count" aria-label={'مختار '+n(selected.length)+' من '+n(limit)}><b>{n(selected.length)}</b> / {n(limit)}</span></header>
    {teams.length>1&&<div className="ql-team-tabs" role="group" aria-label="اختيار فريق وسائل المساعدة">{teams.map(t=><button key={t.id} type="button" aria-pressed={t.id===team.id} disabled={busy} onClick={()=>{setTeamId(t.id);setSaved(false);}} style={{'--ql-team':t.color} as CSSProperties}><i/>{t.name}</button>)}</div>}
    <div className="ql-team-caption"><b>{team.name}</b><span>{host?'يمكنك اختيار بطاقات كل فريق من هنا.':'بطاقاتكم خاصة بقائد الفريق حتى استخدامها.'}</span></div>
    {legacy?<div className="ql-legacy"><p>المتاح حاليًا {n(selected.length)} بطاقات. عند تطبيق الاختيار الجديد يصبح الحد {n(limit)} ويمكنكم تبديل البطاقات قبل البداية.</p><button type="button" className="tq-secondary" disabled={busy} onClick={async()=>{if(await send('selectPowers',{teamId:team.id,powers:selected.slice(0,limit)}))setSaved(true);}}>اختيار بطاقات لهذه الجلسة</button></div>:limit>0&&<div className="ql-grid">{quizPowerChoices.filter(power=>allowed.includes(power.id)).map(power=>{
      const chosen=selected.includes(power.id),{icon:Icon,tone}=quizPowerVisuals[power.id];
      return <button key={power.id} type="button" className="ql-card" aria-pressed={chosen} disabled={busy||!chosen&&selected.length>=limit} onClick={()=>void toggle(power.id)}>
        <span className="ql-check" aria-hidden="true">{chosen&&<Check size={14}/>}</span>
        <PowerCardFace icon={<Icon/>} tone={tone} name={power.name} timing={power.timing} description={power.description} status={chosen?'ضمن بطاقات الفريق':selected.length>=limit?'أزل بطاقة لإضافة هذه':'اختر البطاقة'}/>
      </button>;
    })}</div>}
    <footer className="ql-footer"><span role="status"><CheckCircle2 size={15}/>{saved?'تم حفظ الاختيارات':'الاختيارات الحالية محفوظة'}</span><small>يمكن تغييرها حتى بدء اللعب.</small></footer>
  </section>;
}
