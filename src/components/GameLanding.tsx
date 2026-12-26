import {Link} from '@tanstack/react-router';
import {ArrowLeft,ArrowRight,ArrowRightLeft,Bell,BookOpen,Check,ChevronDown,Clock3,Eye,Flag,Grid2X2,Hand,Hexagon,KeyRound,Layers,MessageCircle,Monitor,Moon,Play,Route as RouteIcon,Smartphone,Sparkles,Target,Trophy,UsersRound,Vote,Zap} from 'lucide-react';
import type {PublicCatalog} from '@/lib/public-catalog';
import type {GameConfig} from '@/lib/types';
import {guideInfo} from '@/lib/game-guides';
import {GAME_SLUGS,publicGames} from '@/lib/seo';
import {JARIMAH_ROLES,type JarimahRole} from '@/lib/jarimah-roles';
import {jarimahPortraitUrl} from '@/lib/jarimah-portraits';
import SiteFooter from './SiteFooter';
import SiteAnnouncement from './SiteAnnouncement';
import BrandCaption from './BrandCaption';
import GameLandingArt from './GameLandingArt';
import GameShare from './GameShare';
import {landingIdentity} from './game-landing-content';
import './game-landing.css';

const stepIcons:Record<string,typeof BookOpen>={route:RouteIcon,hex:Hexagon,bell:Bell,check:Check,trophy:Trophy,users:UsersRound,cards:Layers,target:Target,grid:Grid2X2,phone:Smartphone,qr:Smartphone,timer:Clock3,bolt:Zap,moon:Moon,eye:Eye,hand:Hand,chat:MessageCircle,vote:Vote,swap:ArrowRightLeft,steal:KeyRound};

export default function GameLanding({catalog,game}:{catalog:PublicCatalog;game:GameConfig}){
  const settings=catalog.data.settings,info=guideInfo(game),identity=landingIdentity[game.engine],GameIcon=identity.icon;
  const showGuide=game.settings.guideEnabled!==false;
  const related=publicGames(catalog.data.games).filter(g=>g.engine!==game.engine);
  const roleCards=game.engine==='jarimah'&&!info.customSteps?info.chapters.filter(chapter=>JARIMAH_ROLES.some(role=>role.id===chapter.key)):[];
  const steps=roleCards.length?info.notes.filter((_,i)=>!roleCards.some(role=>role.key===info.chapters[i]?.key)):info.notes;
  return <div className={`game-landing gl-theme-${game.engine}`}>
    <SiteAnnouncement value={settings.announcement} siteName={settings.siteName} page="public"/>
    <header className="gl-header"><Link to="/" className="brand" aria-label="ألعاب سمرة، الرئيسية"><span className="brand-symbol">{settings.logoUrl?<img src={settings.logoUrl} alt="" width="44" height="44"/>:<><i/><i/><i/><i/>{settings.logoText&&<strong className="logo-text">{settings.logoText}</strong>}</>}</span><span className="brand-copy"><b>{settings.siteName}</b><BrandCaption tagline={settings.tagline}/></span></Link><Link to="/" className="gl-back"><ArrowRight size={17}/><span>كل الألعاب</span></Link></header>
    <main className="gl-main">
      <nav className="gl-breadcrumb" aria-label="مسار الصفحة"><Link to="/">ألعاب سمرة</Link><span aria-hidden="true">/</span><span aria-current="page">{game.title}</span></nav>
      <section className="gl-hero" aria-labelledby="game-title">
        <div className="gl-hero-copy"><span className="gl-eyebrow"><GameIcon size={16}/>{game.badge}</span><h1 id="game-title">{game.title}</h1><p className="gl-hook">{identity.hook}</p><p className="gl-description">{game.description}</p>
          <ul className="gl-tags" aria-label="جوّ اللعبة">{identity.tags.map(tag=><li key={tag}><span aria-hidden="true"/>{tag}</li>)}</ul>
          <div className="gl-actions"><Link to="/" hash={'game/'+game.id} className="button primary gl-play"><Play size={19} fill="currentColor"/>يلا نلعب<ArrowLeft size={19}/></Link>{showGuide&&<a href="#how-to-play" className="button gl-guide-link"><BookOpen size={18}/>طريقة اللعب</a>}</div>
          <div className="gl-meta"><div><span className="gl-meta-icon"><UsersRound size={20}/></span><span><small>اللمّة المناسبة</small><b>{game.players}</b></span></div><div><span className="gl-meta-icon"><Clock3 size={20}/></span><span><small>وقت الجولة تقريبًا</small><b>{game.duration}</b></span></div></div>
        </div>
        <div className="gl-hero-art"><div className="gl-art-top"><span><span className="gl-art-dot"/>من ألعاب سمرة</span><Sparkles size={20}/></div><GameLandingArt key={game.engine} game={game}/><div className="gl-art-caption"><GameIcon size={21}/><span>{identity.caption}</span><span aria-hidden="true">✦</span></div></div>
      </section>
      <GameShare key={game.engine} game={game}/>
      {showGuide&&<section className="gl-guide" id="how-to-play" aria-labelledby="guide-title"><div className="gl-section-heading"><div><span className="section-kicker"><BookOpen size={15}/>سهلة من أول جولة</span><h2 id="guide-title">كيف تلعبون {game.title}؟</h2><p>{info.intro}</p></div><span className="gl-section-art" aria-hidden="true"><Flag size={36} strokeWidth={1.4}/><i>✦</i></span></div><ol className={steps.length===4?'gl-four-steps':undefined}>{steps.map((note,i)=>{const StepIcon=stepIcons[note.icon]||BookOpen;return <li key={i}><div className="gl-step-top"><span className="gl-step-icon"><StepIcon size={23} strokeWidth={1.7}/></span><span className="gl-step-number">{String(i+1).padStart(2,'0').replace(/\d/g,n=>'٠١٢٣٤٥٦٧٨٩'[Number(n)])}</span></div><h3>{note.title||'الخطوة '+(i+1).toLocaleString('ar-SA')}</h3><p>{note.detail}</p></li>;})}</ol></section>}
      {showGuide&&roleCards.length>0&&<section className="gl-cast" aria-labelledby="cast-title"><div className="gl-section-heading"><div><span className="section-kicker">تعرّفوا على أهل الليلة</span><h2 id="cast-title">كل شخصية، ولها سرّ.</h2><p>اضغط على البطاقة واكتشف دورها قبل ما تبدأون.</p></div></div><div className="gl-cast-grid">{roleCards.map(role=><details key={role.key} className="gl-role-guide"><summary><img src={jarimahPortraitUrl(role.key as JarimahRole)} alt="" width="90" height="115" loading="lazy" decoding="async"/><span><b>{role.title}</b><small>{role.caption}</small></span><ChevronDown size={18} aria-hidden="true"/></summary><p>{role.detail}</p></details>)}</div></section>}
      <section className="gl-next"><div className="gl-next-art" aria-hidden="true"><span>س</span><span>م</span><span>ر</span><span>ة</span><i>✦</i></div><div><span className="section-kicker">اللعبة جاهزة… باقي لمّتكم</span><h2>خلّوا هالجولة لكم.</h2><p>جهّزوا أصحابكم، واضبطوا اللعب على جوّكم.</p><div className="gl-actions"><Link to="/" hash={'game/'+game.id} className="button primary">ابدأ {game.title}<ArrowLeft size={17}/></Link><Link to="/" hash="subscriptions" className="gl-text-link">شوف الباقات<ArrowLeft size={15}/></Link></div></div><Link to="/help" className="gl-help-link"><Monitor size={18}/><span>تحتاجون مساعدة؟<small>الدخول وربط الشاشة</small></span><ArrowLeft size={17}/></Link></section>
      {related.length>0&&<nav className="gl-related" aria-label="ألعاب أخرى"><div className="gl-section-heading"><div><span className="section-kicker">ولكل لمّة، جوّ</span><h2>وش نلعب بعدها؟</h2></div><Link to="/" className="gl-text-link">كل الألعاب<ArrowLeft size={16}/></Link></div><div className="gl-related-grid">{related.map(g=>{const RelatedIcon=landingIdentity[g.engine].icon;return <Link className={`gl-related-card gl-theme-${g.engine}`} key={g.id} to="/games/$slug" params={{slug:GAME_SLUGS[g.engine]}} preload={false}><GameLandingArt game={g} compact/><div><span className="gl-related-title"><RelatedIcon size={18}/><h3>{g.title}</h3><ArrowLeft size={17}/></span><p>{landingIdentity[g.engine].hook}</p></div></Link>;})}</div></nav>}
    </main><SiteFooter settings={settings}/>
  </div>;
}
