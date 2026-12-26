'use client';
import {useState} from 'react';
import {ArrowLeft,Trophy,X} from 'lucide-react';
import './finished-account-prompt.css';

export default function FinishedAccountPrompt({onAccount}:{onAccount:(mode:'login'|'register')=>void}){
  const [dismissed,setDismissed]=useState(false);
  if(dismissed)return null;
  return <section className="finished-account-prompt" aria-labelledby="finished-account-title">
    <span className="finished-account-icon" aria-hidden="true"><Trophy size={25}/></span>
    <div><span className="section-kicker">جولتك تستاهل تنحفظ</span><h2 id="finished-account-title">خلّ لجلستك مكان في حسابك</h2><p>سجّل حسابًا لتربط مقعدك في هذه الجلسة، وترجع لنتائجك وإحصاءات مشاركاتك.</p></div>
    <div className="finished-account-actions"><button className="button primary" onClick={()=>onAccount('register')}>إنشاء حساب وحفظ جلستي <ArrowLeft size={16}/></button><button className="button" onClick={()=>onAccount('login')}>عندي حساب</button></div>
    <button type="button" className="finished-account-dismiss" aria-label="لاحقًا، متابعة نتيجة اللعبة" onClick={()=>setDismissed(true)}><X size={18}/></button>
  </section>;
}
