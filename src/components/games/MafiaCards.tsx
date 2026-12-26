'use client';

import {EyeOff, Fingerprint, Search, ShieldCheck, Skull, Sun, Target, Trophy} from 'lucide-react';
import type {CrimeRole} from '@/lib/crime-engine';
import {arabicNumber} from '@/lib/types';
import {MafiaPortrait, mafiaCharacters} from './MafiaPortrait';
import './mafia-cards.css';

const goals:Record<CrimeRole,string>={
  mafia:'تفوز مع المافيا عندما يصبح عددكم مساويًا لبقية الأحياء أو أكثر.',
  doctor:'تفوز مع أهل المدينة عندما يُستبعد جميع أفراد المافيا.',
  detective:'تفوز مع أهل المدينة عندما يُستبعد جميع أفراد المافيا.',
  citizen:'تفوز مع أهل المدينة عندما يُستبعد جميع أفراد المافيا.',
};
const steps:Record<CrimeRole,string>={
  mafia:'عند حلول الليل، اختر لاعبًا خارج فريق المافيا ثم أكّد الهدف. اختياراتكم المتعادلة تُنقذ الجميع.',
  doctor:'عند حلول الليل، اضغط اسم من تريد حمايته ثم أكّد الحماية. تستطيع اختيار نفسك.',
  detective:'عند حلول الليل، اختر لاعبًا ثم اضغط تأكيد التحقيق. تظهر لك نتيجته سرًا في بطاقة واضحة.',
  citizen:'أثناء الليل انتظر الصباح. في النقاش استمع للأدلة، ثم اختر اسم المشتبه به وثبّت صوتك.',
};

export function MafiaRoleBrief({role,partners=[]}:{role:CrimeRole;partners?:string[]}){
  return <section className={'mf-role-brief mf-role-brief-'+role} aria-label="بطاقتك السرية">
    <div className="mf-role-identity"><MafiaPortrait role={role}/><div><span><Fingerprint size={15}/> شخصيتك في هذه الجولة</span><h3>{mafiaCharacters[role].name}</h3><p>{mafiaCharacters[role].description}</p></div></div>
    <div className="mf-role-instruction"><Target size={19}/><div><b>وش تسوي؟</b><p>{steps[role]}</p></div></div>
    <div className="mf-role-instruction"><Trophy size={19}/><div><b>كيف تفوز؟</b><p>{goals[role]}</p></div></div>
    {partners.length>0&&<p className="mf-partners"><ShieldCheck size={16}/> رفاقك في المافيا <b>{partners.join('، ')}</b></p>}
  </section>;
}

type Inquiry={round:number;name:string;mafia:boolean};
export function MafiaInvestigation({inquiry}:{inquiry:Inquiry}){
  return <section className={'mf-investigation-card '+(inquiry.mafia?'mf-investigation-guilty':'mf-investigation-clear')} aria-label="نتيجة التحقيق السرية" role="status">
    <span className="mf-investigation-label"><EyeOff size={15}/> للمحقق وحده · الليلة {arabicNumber(inquiry.round)}</span>
    <div className="mf-investigation-mark">{inquiry.mafia?<Skull size={35}/>:<ShieldCheck size={35}/>}</div>
    <small>نتيجة التحقيق عن</small><h3>{inquiry.name}</h3>
    <strong>{inquiry.mafia?'من فريق المافيا':'ليس من فريق المافيا'}</strong>
    <p>{inquiry.mafia?'عرفت أحد أفراد المافيا. استخدم المعلومة في نقاش المدينة.':'استبعدته من قائمة المافيا. تبقى شخصيته التفصيلية سرًا.'}</p>
    <span className="mf-investigation-stamp"><Search size={14}/> معلومة مؤكّدة لهذه الجولة</span>
  </section>;
}

export type MafiaOutcomeValue={id:string;kind:'night'|'vote';round:number;eliminated:Array<{id:string;name:string}>;survived:boolean;tied:boolean};
export function MafiaOutcome({outcome}:{outcome:MafiaOutcomeValue}){
  const lost=outcome.eliminated.length>0;
  return <section key={outcome.id} className={'mf-outcome-stage '+(lost?'mf-outcome-lost':'mf-outcome-safe')} role="status" aria-label="نتيجة المرحلة">
    <div className="mf-outcome-symbol">{lost?<Skull size={34}/>:<Sun size={34}/>}</div>
    <div className="mf-outcome-copy"><span>{outcome.kind==='night'?'انكشف خبر الليلة':'حُسم تصويت المدينة'} · الجولة {arabicNumber(outcome.round)}</span>
      <h2>{lost?outcome.eliminated.map(p=>p.name).join('، '):'نجا الجميع'}</h2>
      <p>{lost?outcome.kind==='night'?'استهدفته المافيا وغادر المدينة. يتابع بقية الجولة بصمت.':'اختارته المدينة للاستبعاد. يتابع بقية الجولة بصمت.':outcome.tied?'تعادلت الاختيارات، وتستمر القضية.':'تستمر القضية، وكل أهل المدينة باقون.'}</p>
    </div><b className="mf-outcome-tag">{lost?'خارج الجولة':'الجميع بخير'}</b>
  </section>;
}
