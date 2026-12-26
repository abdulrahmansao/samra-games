'use client';

import {useEffect,useState} from 'react';
import {Check,Copy,KeyRound,RefreshCw} from 'lucide-react';
import InviteQr from '../InviteQr';
import {actorCardUrl} from '@/lib/session-links';

type Invite={token:string;claimed:boolean;expiresAt:number};
export default function WordActorInvite({code,invite,now,busy,renew}:{code:string;invite:Invite;now:number;busy:boolean;renew:()=>void}){
  const [origin,setOrigin]=useState(''),[copied,setCopied]=useState(false),[copyField,setCopyField]=useState(false),[confirm,setConfirm]=useState(false);
  useEffect(()=>{setOrigin(location.origin);},[]);
  useEffect(()=>{setCopied(false);setCopyField(false);setConfirm(false);},[invite.token]);
  const url=origin?actorCardUrl(code,invite.token,origin):'';
  const expired=invite.expiresAt<=now;
  async function copy(){try{await navigator.clipboard.writeText(url);setCopied(true);}catch{setCopyField(true);}}
  return <section className="wd-actor-invite" aria-label="رمز الممثّل الخاص">
    <div className="wd-actor-invite-main">
      {(!invite.claimed&&!expired&&url)?<div className="wd-pass-qr"><InviteQr url={url} label="رمز بطاقة الممثّل لهذا الدور"/></div>:<span className="wd-pass-stamp">{invite.claimed&&!expired?<Check size={34}/>:<KeyRound size={32}/>}</span>}
      <div><span className="wd-label"><KeyRound size={15}/> بطاقة شخص واحد</span>
        <h3>{expired?'انتهت صلاحية الرمز':invite.claimed?'استلم الممثّل بطاقته':'وجّه الرمز إلى الممثّل فقط'}</h3>
        <p>{expired?'أنشئ رمزًا جديدًا لنفس المشهد.':invite.claimed?'البطاقة مرتبطة الآن بجوال الممثّل الذي فتحها.':'يمسح الممثّل الرمز ويضغط «استلم بطاقتي» على جواله. كلمة المشهد لا تظهر على شاشة المضيف.'}</p>
      </div>
    </div>
    <div className="wd-invite-tools">
      {!invite.claimed&&!expired&&<button type="button" disabled={!url} onClick={copy}><Copy size={15}/>{copied?'نُسخ الرابط':'نسخ رابط الممثّل'}</button>}
      {!confirm?<button type="button" disabled={busy} onClick={()=>{if(expired)renew();else setConfirm(true);}}><RefreshCw size={15}/>{expired?'أنشئ رمزًا جديدًا':'استبدل الرمز'}</button>:<>
        <span>سينتهي الرمز السابق فورًا.</span><button type="button" disabled={busy} onClick={()=>{setConfirm(false);renew();}}>استبدل الآن</button><button type="button" onClick={()=>setConfirm(false)}>إلغاء</button></>}
    </div>
    {copyField&&<label className="wd-field">انسخ رابط الممثّل<input readOnly dir="ltr" value={url} onFocus={e=>e.target.select()}/></label>}
  </section>;
}
