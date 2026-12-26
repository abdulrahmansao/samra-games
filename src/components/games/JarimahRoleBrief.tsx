import {Flag, Sparkles, Target, UsersRound} from 'lucide-react';
import {jarimahRoleGuide,type JarimahNames,type JarimahRole} from '@/lib/jarimah-roles';
import {jarimahTurnPresentation} from '@/lib/jarimah-presentation';
import {JarimahPortrait} from './JarimahPortrait';
import './jarimah-role-brief.css';

type Props={role:JarimahRole;names:JarimahNames;label:string;copied?:boolean;showAction?:boolean;activeTurn?:boolean};

export default function JarimahRoleBrief({role,names,label,copied=false,showAction=true,activeTurn=false}:Props){
  const guide=jarimahRoleGuide(role,names,copied);
  const presentation=jarimahTurnPresentation(role,names);
  return <article className={'jr-role-brief jr-brief-'+role+(activeTurn?' jr-role-turn':'')} aria-label={'شرح '+names[role]}>
    <div className="jr-brief-heading"><JarimahPortrait role={role} variant="private"/><div><small>{activeTurn?'دورك الآن · '+label:label}</small><h3>{activeTurn?presentation.title:names[role]}</h3>{activeTurn&&<p className="jr-brief-story">{presentation.story}</p>}<span className="jr-role-side"><UsersRound size={14}/>{guide.side}</span></div></div>
    <dl>
      {showAction&&<div className="jr-role-action"><dt><Sparkles size={16}/>وش تسوي؟</dt><dd>{guide.action}</dd></div>}
      <div><dt><Target size={16}/>كيف تفوز؟</dt><dd>{guide.goal}</dd></div>
    </dl>
    {showAction&&<details className="jr-role-example"><summary><Flag size={14}/>مثال يوضّح دورك</summary><p>{guide.example}</p></details>}
  </article>;
}
