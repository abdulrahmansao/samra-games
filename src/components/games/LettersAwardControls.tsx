'use client';
import {Check,Flag} from 'lucide-react';
import type {CSSProperties} from 'react';
import {readableText} from './LettersBoard';
type Team=0|1;
export default function LettersAwardControls({names,colors,currentTeam,busy=false,onAward}:{names:string[];colors:string[];currentTeam?:Team|null;busy?:boolean;onAward:(team:Team)=>void}){
  return <section className="letters-award-control" aria-label="اعتماد يدوي أو إجابة في آخر ثانية">
    <header><span><Flag size={16}/>مين جاوب صح؟</span><small>امنح الخلية مباشرة، حتى في آخر ثانية.</small></header>
    <div className="letters-team-awards">{([0,1] as const).map(team=><button type="button" key={team} disabled={busy} data-current={currentTeam===team||undefined}
      style={{'--award-color':colors[team],'--award-ink':readableText(colors[team])} as CSSProperties}
      aria-label={'إجابة صحيحة، امنح الخلية لـ '+names[team]} onClick={()=>onAward(team)}>
      <i><Check size={20}/></i><strong>{names[team]}</strong><small>صحيح · امنح الخلية</small>{currentTeam===team&&<em>صاحب الدور</em>}
    </button>)}</div>
  </section>;
}
