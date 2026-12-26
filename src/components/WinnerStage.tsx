import type {CSSProperties} from 'react';
import {Sparkles,Star,Trophy} from 'lucide-react';
import './game-visuals.css';

const shards=Array.from({length:22},(_,i)=>({
  '--x':((i*37+9)%96)+'%','--travel':((i%2?1:-1)*(12+(i*9)%46))+'px',
  '--spin':((i%2?1:-1)*(95+i*8))+'deg','--delay':(i%7)*75+'ms','--duration':(1800+(i%5)*110)+'ms',
} as CSSProperties));
export default function WinnerStage({title,subtitle,color}:{title:string;subtitle?:string;color?:string}){
  return <section className="win-stage" style={{'--win-color':/^#[\da-f]{6}$/i.test(color??'')?color:'#8460b1'} as CSSProperties} aria-live="polite" aria-atomic="true">
    <div className="win-fan" aria-hidden="true"/><div className="win-streamers" aria-hidden="true">{shards.map((s,i)=><i key={i} style={s}/>)}</div>
    <div className="win-medal" aria-hidden="true"><div className="win-orbit"/><Star className="win-star one" size={19}/><Star className="win-star two" size={13}/><div className="win-cup"><Trophy size={45} strokeWidth={1.65}/></div></div>
    <span className="win-caption"><Sparkles size={13}/> لحظة الحسم</span><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}
  </section>;
}
