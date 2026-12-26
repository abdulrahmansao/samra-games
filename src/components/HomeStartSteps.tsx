import {Monitor,ScanLine,Trophy,Check} from 'lucide-react';
import type {SiteContent} from '@/lib/site-content';

/** Presentational only: the same admin fields now introduce the room workflow. */
export default function HomeStartSteps({content}:{content:SiteContent}){
  const steps=[
    {title:content.howStep1Title,text:content.howStep1Text,Icon:Monitor,kind:'screen'},
    {title:content.howStep2Title,text:content.howStep2Text,Icon:ScanLine,kind:'phone'},
    {title:content.howStep3Title,text:content.howStep3Text,Icon:Trophy,kind:'win'},
  ];
  return <section id="how" className="home-start" aria-label={content.howTitle}>
    <ol>{steps.map(({title,text,Icon,kind},index)=><li key={kind} className={'home-start-step home-start-'+kind} data-reveal>
      <div className="home-start-art" data-ambient="idle" aria-hidden="true"><span className="start-art-orbit"/><Icon size={48} strokeWidth={1.7}/>{kind==='screen'?<span className="start-screen-dots"><i/><i/><i/></span>:kind==='phone'?<span className="start-phone-check"><Check size={13}/></span>:<><i className="start-confetti">✦</i><i className="start-confetti second">✧</i></>}</div>
      <div><h2><span className="home-start-number" aria-hidden="true">{(index+1).toLocaleString('ar-SA')}</span>{title}</h2><p>{text}</p></div>
    </li>)}</ol>
  </section>;
}
