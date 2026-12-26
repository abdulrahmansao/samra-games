'use client';

import {useState} from 'react';
import {BookOpen,ShieldCheck} from 'lucide-react';
import type {CrimeRole} from '@/lib/crime-engine';
import {MafiaPortrait,mafiaCharacters} from './games/MafiaPortrait';
import RoleGuideAudio from './RoleGuideAudio';

const roles:CrimeRole[]=['mafia','doctor','detective','citizen'];
const villageGoal='تفوز مع أهل المدينة عندما يخرج آخر عضو في المافيا.';
const details:Record<CrimeRole,{side:string;goal:string;tip:string}>={
  mafia:{side:'فريق المافيا',goal:'تفوز المافيا عندما يساوي عدد أفرادها الأحياء عدد بقية الأحياء أو يزيد عليه.',tip:'اتفقوا على هدف واحد من خارج فريقكم. هويات رفاقك تظهر لك وحدك.'},
  doctor:{side:'أهل المدينة',goal:villageGoal,tip:'إذا استهدفت المافيا الشخص الذي حميته، ينجو من هجوم تلك الليلة. يظهر دورك إذا فعّله المضيف.'},
  detective:{side:'أهل المدينة',goal:villageGoal,tip:'اختر لاعبًا آخر حيًّا. التحقيق يبيّن إن كان من المافيا؛ لا يكشف اسم دوره بالتحديد. يظهر دورك إذا فعّله المضيف.'},
  citizen:{side:'أهل المدينة',goal:villageGoal,tip:'ليس لك اختيار ليلي. شارك في النقاش والتصويت، وراقب التناقضات بين الروايات.'},
};

/** Static public reference only: never receives players or secret assignments. */
export default function MafiaRoleAtlas(){
  const [selected,setSelected]=useState<CrimeRole>('mafia');
  const role=mafiaCharacters[selected],guide=details[selected];
  return <aside className="guide-atlas guide-mafia-atlas" aria-label="دليل شخصيات مافيا">
    <header className="guide-atlas-heading"><div><span className="guide-atlas-kicker"><BookOpen size={14}/>اعرف دورك قبل اللعب</span><h3>شخصيات المافيا</h3></div><span className="guide-atlas-count">٤</span></header>
    <div className="guide-role-picker">{roles.map(id=><button type="button" key={id} aria-pressed={selected===id} onClick={()=>setSelected(id)}><MafiaPortrait role={id} variant="thumb"/><span>{mafiaCharacters[id].name}</span></button>)}</div>
    <article className="guide-role-detail" aria-label={'شرح '+role.name}>
      <div className="guide-mafia-identity"><MafiaPortrait role={selected} variant="private"/><div><span>بطاقة الشخصية</span><h3>{role.name}</h3><small><ShieldCheck size={14}/>{guide.side}</small></div></div>
      <dl className="guide-mafia-facts"><div><dt>وش تسوي؟</dt><dd>{role.description}</dd></div><div><dt>كيف تفوز؟</dt><dd>{guide.goal}</dd></div><div><dt>تذكّر</dt><dd>{guide.tip}</dd></div></dl>
      <RoleGuideAudio scope="crime" role={selected}/>
    </article>
    <p className="guide-atlas-empty">هذا دليل عام للشخصيات. بطاقات اللاعبين ونتائج التحقيق تبقى سرّية أثناء اللعب.</p>
  </aside>;
}
