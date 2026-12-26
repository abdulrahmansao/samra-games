import {Gamepad2,Monitor,Smartphone,SlidersHorizontal,Sparkles,Trophy,Check,LockKeyhole} from 'lucide-react';
import type {SiteContent} from '@/lib/site-content';
import './home-features.css';

function ScreenPreview(){
  return <div className="sf-screen-preview" aria-hidden="true">
    <div className="sf-tv"><div className="sf-tv-top"><span>سمرة</span><i/><i/><i/></div>
      <div className="sf-tv-play"><span className="sf-tv-orbit"/><div className="sf-tv-letters">{['س','م','ر','ة','أ','ل','ف'].map((letter,i)=><b key={i}>{letter}</b>)}</div><span className="sf-tv-spark">✦</span><span className="sf-tv-caption">الحرف عليكم… والفوز لمين؟</span></div>
      <div className="sf-tv-scores"><span><i/>الفريق البنفسجي<b>٦٠٠</b></span><span><i/>الفريق الأخضر<b>٤٠٠</b></span></div>
    </div><span className="sf-tv-stand"/><div className="sf-phone"><span/><LockKeyhole size={21}/><i/><i/><b>سرّك عندك</b></div><span className="sf-link-dot"/><span className="sf-link-dot second"/>
  </div>;
}

export default function HomeFeatures({content}:{content:SiteContent}){
  if(!content.showFeatures)return null;
  return <section className="samra-features" id="features" aria-labelledby="features-title">
    <header className="sf-heading" data-reveal><span className="section-kicker"><Sparkles size={15}/>{content.featuresEyebrow}</span><h2 id="features-title">{content.featuresTitle} <em>{content.featuresTitleAccent}</em></h2><p>{content.featuresIntro}</p></header>
    <div className="sf-grid">
      <article className="sf-card sf-screen" data-reveal><span className="sf-icon"><Monitor size={27}/></span><h3>{content.featureScreenTitle}</h3><p>{content.featureScreenText}</p><ScreenPreview/></article>
      <article className="sf-card sf-phones" data-reveal><span className="sf-icon"><Smartphone size={25}/></span><h3>{content.featurePhonesTitle}</h3><p>{content.featurePhonesText}</p><div className="sf-join-art" aria-hidden="true"><span><Check size={15}/>أنا جاهز</span><b>+١</b><i>✦</i></div></article>
      <article className="sf-card sf-choice" data-reveal><span className="sf-icon"><Gamepad2 size={27}/></span><h3>{content.featureVarietyTitle}</h3><p>{content.featureVarietyText}</p><div className="sf-deck-art" aria-hidden="true"><span>ح</span><span>؟</span><span>✦</span></div></article>
      <article className="sf-card sf-control" data-reveal><span className="sf-icon"><SlidersHorizontal size={25}/></span><h3>{content.featureControlTitle}</h3><p>{content.featureControlText}</p><div className="sf-sliders-art" aria-hidden="true"><span><i/></span><span><i/></span></div></article>
      <article className="sf-card sf-win" data-reveal><span className="sf-icon"><Trophy size={26}/></span><h3>{content.featureScoreTitle}</h3><p>{content.featureScoreText}</p><div className="sf-podium-art" aria-hidden="true"><span/><span><Trophy size={18}/></span><span/><i>✦</i></div></article>
    </div>
  </section>;
}
