'use client';
import {useState,type FormEvent} from 'react';
import {ArrowLeft,ChevronDown,Copy,Lightbulb,MessageCircle,Plus,Sparkles} from 'lucide-react';
import {Link} from '@tanstack/react-router';
import type {SiteSettings} from '@/lib/types';
import type {SiteContent} from '@/lib/site-content';
import {supportWhatsAppUrl} from '@/lib/support';
import {creatorFooter} from '@/lib/site-footer';

export function gameIdeaMessage(name:string,idea:string){
  return ['أهلًا فريق ألعاب سمرة، عندي فكرة لعبة!',name.trim()?`الاسم: ${name.trim().slice(0,60)}`:'',idea.trim().slice(0,1500)].filter(Boolean).join('\n\n');
}

export default function HomeCommunity({content,settings}:{content:SiteContent;settings:SiteSettings}){
  const [name,setName]=useState(''),[idea,setIdea]=useState(''),[notice,setNotice]=useState('');
  const message=gameIdeaMessage(name,idea);
  const destination=supportWhatsAppUrl(settings.footerWhatsApp??creatorFooter.footerWhatsApp,message);
  const faqs=([1,2,3,4,5,6,7] as const).map(n=>({id:n,q:content[`homeFaq${n}Question`],a:content[`homeFaq${n}Answer`]})).filter(item=>item.q.trim());
  function submit(event:FormEvent){
    event.preventDefault();
    if(idea.trim().length<10){setNotice('وصف لنا الفكرة بعشرة أحرف على الأقل.');return;}
    if(!destination){setNotice('واتساب غير متاح حاليًا. انسخ فكرتك واحتفظ بها أو افتح صفحة الدعم.');return;}
    // The visitor explicitly opens a draft. This does not send a message or save it to the server.
    window.open(destination,'_blank','noopener,noreferrer');
    setNotice('راجع فكرتك في واتساب، ثم أرسلها لما تكون جاهز.');
  }
  async function copy(){
    try{await navigator.clipboard.writeText(message);setNotice('نُسخت الفكرة. تقدر تشاركها بالطريقة اللي تناسبك.');}
    catch{setNotice('تعذّر النسخ التلقائي. حدّد النص وانسخه من خانة الفكرة.');}
  }
  return <>
    {content.ideaTitle.trim()&&<section className="home-idea" id="idea" aria-labelledby="home-idea-title" data-reveal>
      <div className="home-idea-copy"><span className="section-kicker"><Sparkles size={15}/>{content.ideaEyebrow}</span><h2 id="home-idea-title">{content.ideaTitle}</h2><p>{content.ideaText}</p>
        <details className="home-idea-details"><summary>{content.ideaOpenLabel||'شاركنا فكرتك'}<ArrowLeft size={20}/></summary>
          <form className="home-idea-form" onSubmit={submit} aria-label="اقتراح لعبة">
            <label htmlFor="game-idea-name">اسمك <small>اختياري</small></label><input id="game-idea-name" value={name} onChange={e=>setName(e.target.value)} maxLength={60} autoComplete="given-name"/>
            <label htmlFor="game-idea-text">فكرتك للعبة</label><textarea id="game-idea-text" value={idea} onChange={e=>{setIdea(e.target.value);setNotice('');}} placeholder={content.ideaPlaceholder} required minLength={10} maxLength={1500} rows={4} aria-describedby="game-idea-help"/>
            <div className="home-idea-form-meta"><small id="game-idea-help">تفتح رسالتك في واتساب للمراجعة. الإرسال بيدك.</small><small>{idea.length.toLocaleString('ar-SA')} / ١٥٠٠</small></div>
            <div className="home-idea-actions"><button type="submit" className="home-community-button" disabled={!destination}><MessageCircle size={19}/>{content.ideaSendLabel||'افتح الفكرة في واتساب'}</button><button type="button" onClick={()=>void copy()} disabled={idea.trim().length<10} className="home-idea-copy-button"><Copy size={16}/>نسخ الفكرة</button></div>
            {!destination&&<p>واتساب غير متاح حاليًا. تقدر تنسخ فكرتك أو <Link to="/support">تفتح صفحة الدعم</Link>.</p>}
            {notice&&<p className="home-idea-notice" role="status"><MessageCircle size={16}/>{notice}</p>}
          </form>
        </details>
      </div>
      <div className="home-idea-art" data-ambient aria-hidden="true"><span className="idea-orbit"/><span className="idea-note note-one">؟</span><span className="idea-note note-two"><Sparkles size={31}/></span><span className="idea-bulb"><Lightbulb size={96} strokeWidth={1.5}/></span><i className="idea-spark spark-one">✦</i><i className="idea-spark spark-two">✳</i><span className="idea-sticker">فكرتك لها مكان</span></div>
    </section>}
    {content.homeFaqTitle.trim()&&faqs.length>0&&<section className="home-faq" id="faq" aria-labelledby="home-faq-title">
      <header data-reveal><span className="home-faq-symbol" aria-hidden="true">؟</span><h2 id="home-faq-title">{content.homeFaqTitle}</h2><p>{content.homeFaqIntro}</p><Link to="/help">كل المساعدة والبلاغات<ArrowLeft size={16}/></Link></header>
      <div className="home-faq-list">{faqs.map(item=><details key={item.id} name="samra-home-faq" data-reveal><summary><span className="home-faq-number" aria-hidden="true">{String(item.id).padStart(2,'0')}</span><h3>{item.q}</h3><Plus className="faq-plus" size={20}/><ChevronDown className="faq-chevron" size={20}/></summary><div className="home-faq-answer"><p>{item.a}</p>{item.id===6&&<Link to="/" hash="subscriptions">شوف الباقات الحالية<ArrowLeft size={15}/></Link>}</div></details>)}</div>
    </section>}
  </>;
}
