'use client';
import { useId, type ReactNode } from 'react';
import { Palette, PencilLine } from 'lucide-react';
import { arabicNumber } from '../../lib/types';
import './team-identity.css';

type Props={index:number; name:string; color:string; onName:(name:string)=>void; onColor:(color:string)=>void; maxLength?:number; hint?:string; children?:ReactNode};

export default function TeamIdentityFields({index,name,color,onName,onColor,maxLength=32,hint,children}:Props){
  const id=useId(),ordinal=['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن'][index]||arabicNumber(index+1);
  return <div className="team-identity">
    <div className="team-id-caption"><span style={{background:color}} aria-hidden="true"/><strong>الفريق {ordinal}</strong>{hint&&<small>{hint}</small>}{children}</div>
    <div className="team-id-controls">
      <label htmlFor={id+'-name'}><span><PencilLine size={13}/> اسم الفريق {ordinal}</span>
        <input id={id+'-name'} type="text" required maxLength={maxLength} placeholder={'اكتب اسم الفريق '+ordinal} value={name} onChange={e=>onName(e.target.value)}/>
      </label>
      <label htmlFor={id+'-color'}><span><Palette size={13}/> اللون</span>
        <input id={id+'-color'} aria-label={'لون الفريق '+ordinal} type="color" value={color} onChange={e=>onColor(e.target.value)}/>
      </label>
    </div>
  </div>;
}
