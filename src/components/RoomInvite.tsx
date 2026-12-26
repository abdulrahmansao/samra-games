'use client';

import {useEffect,useState} from 'react';
import {Check,Copy,Share2} from 'lucide-react';
import InviteQr from './InviteQr';
import {sessionUrl} from '@/lib/session-links';
import './room-invite.css';

export function roomJoinUrl(code:string,origin:string) {
  return sessionUrl(code,origin,'join');
}

export default function RoomInvite({code}:{code:string}) {
  const [url,setUrl]=useState(''),[message,setMessage]=useState('');
  useEffect(()=>{setUrl(roomJoinUrl(code,window.location.origin));},[code]);
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setMessage('تم النسخ');}
    catch{setMessage(value);}
  }
  async function share(){
    if(navigator.share){try{await navigator.share({title:'انضم إلى جلسة ألعاب سمرة',url});}catch{}}
    else await copy(url);
  }
  return <section className="room-invite" aria-label="دعوة اللاعبين">{url&&<a aria-label="رابط الانضمام للغرفة" href={url} target="_blank" rel="noreferrer"><InviteQr url={url} label="رمز الاستجابة السريعة للانضمام إلى الغرفة"/></a>}<div><small>امسح بكاميرا الجوال أو أدخل الرمز</small><b dir="ltr">{code}</b><div className="invite-actions"><button type="button" onClick={()=>copy(code)}><Copy size={15}/>نسخ الرمز</button><button type="button" onClick={share}><Share2 size={15}/>مشاركة الرابط</button></div>{message&&<p role="status"><Check size={13}/>{message}</p>}</div></section>;
}
