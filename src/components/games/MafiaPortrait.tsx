'use client';

import {useState} from 'react';
import {HeartPulse, Search, Skull, UsersRound} from 'lucide-react';
import type {CrimeRole} from '@/lib/crime-engine';
import './mafia-portraits.css';

export const mafiaCharacters = {
  mafia:{name:'المافيا',icon:Skull,description:'اختر مع رفاقك هدفًا واحدًا في الليل. أثناء النقاش، أبعد الشك عن فريقك.'},
  doctor:{name:'الطبيب',icon:HeartPulse,description:'تحمي شخصًا واحدًا كل ليلة، ويجوز لك حماية نفسك.'},
  detective:{name:'المحقق',icon:Search,description:'اختر شخصًا كل ليلة لمعرفة إن كان من المافيا. نتيجة التحقيق لك وحدك.'},
  citizen:{name:'المواطن',icon:UsersRound,description:'استمع إلى النقاش وراقب التناقضات. صوتك قد يكشف المافيا.'},
} satisfies Record<CrimeRole,{name:string;icon:typeof Skull;description:string}>;

export function MafiaPortrait({role,variant='private'}:{role:CrimeRole;variant?:'private'|'guide'|'thumb'}){
  const [failed,setFailed]=useState<CrimeRole|null>(null);
  const {icon:Icon}=mafiaCharacters[role];
  return <span className={'mf-art mf-art-'+role+' mf-art-'+variant} aria-hidden="true">
    <Icon className="mf-art-back"/>
    {failed!==role && <img src={'/mafia/'+role+'.webp'} alt="" width={419} height={560} draggable={false} decoding="async" onError={()=>setFailed(role)}/>}
  </span>;
}

// The guide describes the public cast. It never receives a roster or role assignments.
export function MafiaGallery(){
  return <div className="mf-cast" role="group" aria-label="شخصيات مافيا">
    {(['mafia','doctor','detective','citizen'] as const).map(role=>
      <figure className="mf-cast-card" key={role}><MafiaPortrait role={role} variant="guide"/><figcaption>{mafiaCharacters[role].name}</figcaption></figure>
    )}
  </div>;
}
