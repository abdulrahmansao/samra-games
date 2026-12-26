'use client';
import {useEffect,useState} from 'react';
import {Check,Copy,LockKeyhole,Smartphone} from 'lucide-react';
import InviteQr from '../InviteQr';
import {moderatorReaderUrl} from '@/lib/session-links';
import './letters-reader.css';

export default function LettersReaderInvite({code}:{code:string}){
  const [url,setUrl]=useState(''),[copied,setCopied]=useState(false),[manual,setManual]=useState(false);
  useEffect(()=>{setUrl(moderatorReaderUrl(code,location.origin));setCopied(false);setManual(false);},[code]);
  async function copy(){try{await navigator.clipboard.writeText(url);setCopied(true);}catch{setManual(true);}}
  return <details className="lr-invite"><summary><Smartphone size={19}/> ربط جوال المضيف <LockKeyhole size={15}/></summary>
    <div className="lr-pair">
      {url&&<div className="lr-qr"><InviteQr url={url} label="رمز فتح شاشة المضيف الخاصة"/></div>}
      <div><b>امسح الرمز بجوالك</b><p>افتحه بالحساب الذي أنشأت به الجلسة. اقرأ السؤال من الجوال، واترك اللوحة والجرس على الشاشة أمام الفريقين.</p>
      <button className="button" type="button" onClick={copy} disabled={!url}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'نُسخ الرابط':'نسخ رابط جوال المضيف'}</button></div>
      {manual&&<label>رابط شاشة المضيف<input dir="ltr" readOnly value={url} onFocus={e=>e.target.select()}/></label>}
    </div></details>;
}
