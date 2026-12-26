'use client';
import {useState} from 'react';
import {MoonStar} from 'lucide-react';
import type {JarimahNames, JarimahRole} from '@/lib/jarimah-roles';
import {jarimahPortraitUrl} from '@/lib/jarimah-portraits';
import './jarimah-portrait.css';

type PortraitProps = {
  role: JarimahRole;
  name?: string;
  variant?: 'gallery' | 'private' | 'thumb';
  className?: string;
};

export function JarimahPortrait({role, name, variant='gallery', className=''}:PortraitProps){
  const [failedRole,setFailedRole]=useState<JarimahRole>();
  return <span className={`jr-portrait jr-portrait--${variant} ${className}`}>
    <MoonStar className="jr-portrait-fallback" aria-hidden="true"/>
    {failedRole!==role&&<img src={jarimahPortraitUrl(role)} alt="" draggable={false}
      loading={variant==='gallery'?'lazy':'eager'} decoding="async" onError={()=>setFailedRole(role)}/>}
    {name&&<span className="jr-portrait-name">{name}</span>}
  </span>;
}

export function JarimahHeroDeck({names}:{names:JarimahNames}){
  return <div className="jr-hero-deck" aria-hidden="true">
    <JarimahPortrait role="seer" name={names.seer}/>
    <JarimahPortrait role="troublemaker" name={names.troublemaker}/>
    <JarimahPortrait role="wolf" name={names.wolf}/>
  </div>;
}
