import {CircleHelp,Heart,Headphones,ShieldCheck,Flag} from 'lucide-react';
import {Link} from '@tanstack/react-router';
import type {SiteSettings} from '@/lib/types';
import {creatorFooter} from '@/lib/site-footer';
import './site-footer.css';
import {siteContent} from '@/lib/site-content';

export default function SiteFooter({settings,onRules}:{settings?:SiteSettings;onRules?:()=>void}){
  const content=siteContent(settings);
  const signature=settings?.footerText??creatorFooter.footerText;
  const avatar=settings?.footerAvatar??creatorFooter.footerAvatar;
  return <footer className="site-footer"><div className="footer-inner">
    <span className="footer-brand">{settings?.siteName||'ألعاب سمرة'}<small>{content.footerTagline}</small></span>
    <p className="creator-byline">{avatar&&<img src={avatar} alt="" width="24" height="24" loading="lazy"/>}<span>{signature}</span>{signature&&!/[♥❤💜]/.test(signature)&&<Heart size={13} fill="currentColor" aria-hidden="true"/>}</p>
    <nav className="footer-links" aria-label="روابط التذييل">
      <Link to="/support"><Headphones size={15}/>الدعم الفني</Link>
      <Link to="/help"><Flag size={15}/>المساعدة والبلاغات</Link>
      <Link to="/privacy"><ShieldCheck size={15}/>الخصوصية</Link>
      {onRules&&<button onClick={onRules}>{content.footerGuideLabel} <CircleHelp size={15}/></button>}
    </nav>
  </div></footer>;
}
