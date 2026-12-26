'use client';
import {BellRing,Check,LockKeyhole,Radio} from 'lucide-react';
import {useId,type CSSProperties} from 'react';
import './letters-buzzer.css';

export type BuzzerState='idle'|'countdown'|'ready'|'sending'|'claimed'|'blocked'|'finished';
export interface LettersBuzzerProps {
  title:string;
  label:string;
  status:string;
  subtitle?:string;
  color?:string;
  state:BuzzerState;
  onPress?:()=>void;
}

export default function LettersBuzzer({title,label,status,subtitle,color,state,onPress}:LettersBuzzerProps){
  const infoId=useId();
  const ready=state==='ready'&&!!onPress;
  const Emblem=state==='claimed'?Check:state==='blocked'?LockKeyhole:state==='sending'?Radio:BellRing;
  return <button type="button" className="letters-buzzer" data-state={state}
    aria-label={label} disabled={!ready} aria-describedby={infoId} style={{'--buzzer-ink':color||'var(--primary)'} as CSSProperties} onClick={ready?onPress:undefined}>
    <span className="letters-buzzer-cap" aria-hidden="true"><Emblem size={27} strokeWidth={2.35}/></span>
    <span className="letters-buzzer-copy" id={infoId}><small>{title}</small><b aria-live="polite" aria-atomic="true">{status}</b>{subtitle&&<span>{subtitle}</span>}</span>
  </button>;
}
