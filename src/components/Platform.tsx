'use client';
import PromoVideo from './PromoVideo';
import { useEffect, useState, useRef, useCallback, lazy, Suspense, type CSSProperties } from 'react';
import { ArrowLeft, ArrowUpLeft, Moon, Sun, Settings2, Heart, UsersRound, Clock3, Sparkles, Play, CirclePlay, Search, X, Gamepad2, Check, ShieldCheck, RotateCcw, Grid2X2, CircleHelp } from 'lucide-react';
import type { AppData, GameConfig } from '@/lib/types';
import { arabicNumber } from '@/lib/types';
import {jarimahPortraitUrl} from '@/lib/jarimah-portraits';
import type {JarimahRole} from '@/lib/jarimah-roles';
import { siteContent } from '@/lib/site-content';
import type {PublicCatalog} from '@/lib/public-catalog';
import {GAME_SLUGS} from '@/lib/seo';
import './site-content.css';


import ContestCover from './ContestCover';
import SiteFooter from './SiteFooter';
import BrandCaption from './BrandCaption';
import {Button} from '@/components/ui/button';
import {BookOpen} from 'lucide-react';
import HomeMotion from './HomeMotion';
import MobileHeroGames from './MobileHeroGames';
import HomeCommunity from './HomeCommunity';
import './home-experience.css';
import SalfaArt from './games/SalfaArt';
import GuessArt from './games/GuessArt';

import { Hand, MessageCircleOff } from 'lucide-react';
import './word-cover.css';






import { PlayerMenu, PlayerSessions, type PlayerUser } from './PlayerNavigation';
import { fetchJson, postJson } from '@/lib/client-api';
import { setGameSaveAccount, flushGameSaves } from '@/lib/game-saves';
import {linkGuestRoom} from '@/lib/claim-client';
import AudioScene from './AudioScene';
const GameDisplayControls=lazy(()=>import('./GameDisplayControls'));
import HomeStartSteps from './HomeStartSteps';
import SiteAnnouncement from './SiteAnnouncement';
import { Hash, Smartphone, Zap, LogIn, House, History } from 'lucide-react';
import './player.css';
import PlayAccessGuard,{usePlayAccess} from './PlayAccessGuard';
import {Link,useNavigate,useRouterState} from '@tanstack/react-router';
import {accountReturnView,legacySessionPath,sessionTarget} from '@/lib/session-links';
const SubscriptionsPanel=lazy(()=>import('./SubscriptionsPanel'));
const AccountProfile=lazy(()=>import('./AccountProfile'));
const HiveGame=lazy(()=>import('./games/HiveGame'));
const SalfaGame=lazy(()=>import('./games/SalfaGame'));
const GuessGame=lazy(()=>import('./games/GuessGame'));
const LocalGameBank=lazy(()=>import('./games/LocalGameBank'));
const JarimahGame=lazy(()=>import('./games/JarimahGame'));
const WordGame=lazy(()=>import('./games/WordGame'));
const LettersReader=lazy(()=>import('./games/LettersReader'));
const WordActor=lazy(()=>import('./games/WordActor'));
const TeamQuizGame=lazy(()=>import('./games/TeamQuizGame'));
const MafiaOnline=lazy(()=>import('./games/MafiaOnline'));
const CrimeGame=lazy(()=>import('./games/CrimeGame'));
const LiveGame=lazy(()=>import('./games/LiveGame'));
const AccountPanel=lazy(()=>import('./AccountPanel'));
const RequiredPasswordChange=lazy(()=>import('./RequiredPasswordChange'));
const AdminWorkspace=lazy(()=>import('./AdminWorkspace'));
const GameGuide=lazy(()=>import('./GameGuide'));
const PlatformRules=lazy(()=>import('./PlatformRules'));
const JoinRoom=lazy(()=>import('./JoinRoom').then(m=>({default:m.JoinRoom})));
const RoomRoute=lazy(()=>import('./JoinRoom').then(m=>({default:m.RoomRoute})));
const opening=<div className="loading-state" role="status"><span className="loader"/><span>لحظة ونبدأ…</span></div>;
const readLocal=(key:string,fallback:any)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}};
const saveLocal=(key:string,value:any)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};

function GameArt({kind,image,alt}:{kind:string;image?:string;alt?:string}) {
 if(image)return <div className="game-art custom-game-art"><img src={image} alt={alt||''} loading="lazy" decoding="async" referrerPolicy="no-referrer"/></div>;
 if(kind==='guess') return <div className="game-art guess-cover"><GuessArt compact/></div>;
 if(kind==='salfa') return <div className="game-art salfa-cover"><SalfaArt compact/></div>;
 if(kind==='letters') return <div className="game-art letters-art" aria-hidden="true"><div className="art-spark sp-one">✦</div><div className="art-spark sp-two">✳</div><div className="mini-honeycomb">{['أ','ل','ف','و','ح','ر','ب','م','س','ع','ن','ك','ي'].map((s,i)=><span className={`hex-art hx-${i}`} key={i}>{s}</span>)}</div><span className="art-pill"><span className="live-dot"/> الحرف عليك، والفوز لفريقك</span></div>;
 if(kind==='quiz'||kind==='live'||kind==='hive')return <ContestCover game={kind}/>;
 if(kind==='words')return <div className="game-art word-cover" aria-hidden="true"><div className="word-card-back"/><div className="word-card-front"><span>بطاقة سرّية</span><Hand size={53} strokeWidth={1.5}/><strong>ولا كلمة</strong></div><i><MessageCircleOff size={25}/></i><b className="word-cover-spark">✧</b></div>;
 const night=kind==='jarimah';
 const cast=night?['robber','troublemaker','wolf']:['doctor','mafia','detective'];
 return <div className={'game-art cast-cover '+(night?'night-cover':'city-cover')} aria-hidden="true">
   <div className="cast-sky"/><div className="cast-window">{cast.map((role,i)=><span key={role} style={{'--seat':i} as CSSProperties}><img src={night?jarimahPortraitUrl(role as JarimahRole):'/mafia/'+role+'.webp'} alt="" width="110" height="142" loading="lazy" decoding="async"/></span>)}</div>
   <span className="cast-note">{night?'ليلة واحدة':'أدوار خفيّة'}</span>
 </div>;
}

function SavedCrime(props:React.ComponentProps<typeof CrimeGame>){
 const access=usePlayAccess();
 return access?.access==='trial'?<MafiaOnline {...props}/>:<CrimeGame {...props}/>;
}

export default function Platform({initialCatalog}:{initialCatalog?:PublicCatalog}={}){
 const navigate=useNavigate();
 const pathname=useRouterState({select:state=>state.location.pathname});
 const [data,setData]=useState<AppData|null>(initialCatalog?.data??null),[canAdmin,setCanAdmin]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(!initialCatalog);
 const [view,setView]=useState('home'),[dark,setDark]=useState(false),[sound,setSound]=useState(true),[filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[favorites,setFavorites]=useState<string[]>([]),[favoriteOnly,setFavoriteOnly]=useState(false),[recent,setRecent]=useState<{id:string;date:string}[]>([]),[toast,setToast]=useState(''),[showRules,setShowRules]=useState(false);
 const [user,setUser]=useState<PlayerUser|null>(null),[questionCount,setQuestionCount]=useState(initialCatalog?.questionCount??0);
 const [identityReady,setIdentityReady]=useState(false);
 const [guide,setGuide]=useState<GameConfig|null>(null);
 const [playFocus,setPlayFocus]=useState(false);
 const loadId=useRef(0);
 const [roomKind,setRoomKind]=useState<{code:string;kind:string;soundEnabled:boolean;host:boolean}|null>(null);
 const onRoomKind=useCallback((code:string,kind:string,soundEnabled:boolean,host:boolean)=>setRoomKind({code,kind,soundEnabled,host}),[]);
 const catalogRequested=useRef(false);
 const adminDirty=useRef(false); const onAdminDirty=useCallback((value:boolean)=>{adminDirty.current=value;},[]);
 const toastRef=useRef<ReturnType<typeof setTimeout>|null>(null);
 const notify=(s:string)=>{setToast(s);if(toastRef.current)clearTimeout(toastRef.current);toastRef.current=setTimeout(()=>setToast(''),4000);};
 async function load(background=false){
   const request=++loadId.current;
   if(!background)setLoading(true);setError('');
   try{
     const j=await fetchJson('/api/platform?scope=player');
     if(request!==loadId.current)return;
     setGameSaveAccount(j.user?.id??null,!!j.canAdmin);setUser(j.user);setIdentityReady(true);setQuestionCount(j.questionCount);setData(j.data);setCanAdmin(j.canAdmin);
     setDark(readLocal('samar-theme',j.data.settings.defaultDark));setSound(readLocal('samar-sound',j.data.settings.soundEnabled));
     return j.user as PlayerUser|null;
   }catch(e){if(request===loadId.current){if(background)notify('تعذّر تحديث العرض. أعد تحميل الصفحة لمشاهدة أحدث التعديلات.');else setError(e instanceof Error?e.message:'تعذّر تحميل المنصة.');}}finally{if(request===loadId.current)setLoading(false);}
 }
 useEffect(()=>{const listener=(e:Event)=>notify((e as CustomEvent<string>).detail);window.addEventListener('samar-save-notice',listener);return()=>window.removeEventListener('samar-save-notice',listener);},[]);
 async function logout(){
   try{await flushGameSaves();await postJson('/api/account',{action:'logout'});saveLocal('samar-account-change',Date.now());setGameSaveAccount(null);go('home');await load();notify('تم تسجيل الخروج');}catch(e){notify(e instanceof Error?e.message:'تعذّر تسجيل الخروج');}
 }
 function enterAccount(next:string){try{sessionStorage.setItem('samar-login-return',next);}catch{}go('login');}
 function saveFinishedRoom(code:string,mode:'login'|'register'){
   try{sessionStorage.setItem('samar-login-return','room/'+code);sessionStorage.setItem('samar-link-finished-room',JSON.stringify({code,expiresAt:Date.now()+30*60*1000}));}catch{notify('بعد الدخول، اربط جلستك من صفحة «جلساتي» على هذا الجهاز.');}
   go(mode);
 }
 async function afterLogin(){
   saveLocal('samar-account-change',Date.now());let next='home',claimCode='',claimRequested=false;
   try{next=accountReturnView(sessionStorage.getItem('samar-login-return'));const intent=JSON.parse(sessionStorage.getItem('samar-link-finished-room')||'null');if(intent&&/^\d{6}$/.test(intent.code)&&next==='room/'+intent.code){claimRequested=true;if(intent.expiresAt>Date.now())claimCode=intent.code;}}catch{}
   const account=await load();
   if(!account?.id){notify('تعذّر تأكيد الحساب. أعد المحاولة لإكمال حفظ جلستك.');go('login');return;}
   if(claimRequested){
     if(claimCode&&!account.siteUser){try{await linkGuestRoom(claimCode,account.id);notify('حُفظت جلستك في حسابك. تلقى إحصاءاتك في «ملفي وإنجازاتي».');}catch{next='sessions';notify('تم الدخول. اختر جلستك أدناه لإكمال ربطها بحسابك.');}}
     else{next='sessions';notify('اختر جلستك من جلسات الضيف على هذا الجهاز واربطها بحسابك.');}
   }
   try{sessionStorage.removeItem('samar-login-return');sessionStorage.removeItem('samar-link-finished-room');}catch{}
   go(next);
 }

 useEffect(()=>{
   const switchAccount=(event:StorageEvent)=>{if(event.key==='samar-account-change'&&!location.hash.startsWith('#word-actor/')){setData(null);setUser(null);setIdentityReady(false);setCanAdmin(false);setGameSaveAccount(null);void load();}};
   window.addEventListener('storage',switchAccount);
   return()=>window.removeEventListener('storage',switchAccount);
 },[]);
 useEffect(()=>{setFavorites(readLocal('samar-favorites',[]));setRecent(readLocal('samar-recent',[]));const change=()=>{const hash=location.hash.slice(1);const legacy=legacySessionPath(hash);if(legacy){const [kind,code]=hash.split('/');void navigate({...sessionTarget(code,kind==='join'?'join':'play'),replace:true,hash:''});return;}const match=/^\/(join|sessions)\/(\d{6})\/?$/.exec(pathname);let next=hash||(match?(match[1]==='join'?'join/':'room/')+match[2]:'home');try{next=decodeURIComponent(next);}catch{}if(['games','features','how'].includes(next))next='home';if(!next.startsWith('word-actor/')&&!catalogRequested.current){catalogRequested.current=true;void load(!!initialCatalog);}if(adminDirty.current&&next!=='admin'){if(!window.confirm('لديك تعديلات غير محفوظة. هل تريد مغادرة لوحة الإدارة؟')){location.hash='admin';return;}adminDirty.current=false;}setView(next);};change();addEventListener('hashchange',change);return()=>{removeEventListener('hashchange',change);if(toastRef.current)clearTimeout(toastRef.current);};},[pathname,navigate]);
 useEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';},[dark]);
 useEffect(()=>{document.documentElement.dataset.gameSound=sound?'on':'off';},[sound]);
 useEffect(()=>{if(data){document.documentElement.style.setProperty('--primary',data.settings.primaryColor);}},[data]);
 function go(v:string){if(view==='admin'&&v!=='admin'&&adminDirty.current){if(!window.confirm('لديك تعديلات غير محفوظة. هل تريد مغادرة لوحة الإدارة؟'))return;adminDirty.current=false;}const session=/^(room|join)\/(\d{6})$/.exec(v);if(session){void navigate(sessionTarget(session[2],session[1]==='join'?'join':'play'));return;}if(pathname!=='/')void navigate({to:'/',hash:v==='home'?'':v});else location.hash=v==='home'?'':v;setView(v);window.scrollTo({top:0,behavior:'smooth'});}
 async function launch(g:GameConfig){const account=identityReady?user:await load(true);if(account===undefined)return;if(!account){enterAccount('game/'+g.id);return;}const next=[{id:g.id,date:new Date().toISOString()},...recent.filter(x=>x.id!==g.id)].slice(0,6);setRecent(next);saveLocal('samar-recent',next);go('game/'+g.id);}
 function favorite(id:string){const next=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];setFavorites(next);saveLocal('samar-favorites',next);}
 const games=data?.games.filter(g=>g.enabled).sort((a,b)=>a.order-b.order)||[];
 const active=view.startsWith('game/')?games.find(g=>g.id===view.split('/')[1]):null;
 const sharedResume=active?.engine==='jarimah'&&view.startsWith('game/'+active.id+'/shared/')&&/^[a-f0-9]{32}$/.test(view.slice(('game/'+active.id+'/shared/').length));
 const visible=games.filter(g=>(filter==='all'||(filter==='knowledge'?['letters','quiz','live','hive']:filter==='mystery'?['crime','jarimah','salfa']:['words','guess']).includes(g.engine))&&(!favoriteOnly||favorites.includes(g.id))&&(`${g.title} ${g.description}`).includes(query));
 const actorLink=view.startsWith('word-actor/');
 const actorParts=actorLink?view.split('/'):[];
 const readerMode=view.startsWith('letters-reader/');
 const roomMode=view.startsWith('room/');const gameMode=!!active||roomMode||readerMode||actorLink;const s=data?.settings;
 const content=siteContent(s);
 function homeSection(id:string){go('home');setTimeout(()=>document.getElementById(id)?.scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),70);}
 const kind=active?.engine??(roomMode&&roomKind?.code===view.slice(5)?roomKind.kind:null);
 const mystery=kind==='crime'||kind==='jarimah';
 const soundScope=active?.engine??games.find(g=>g.engine===kind)?.engine??(readerMode?'letters':actorLink?'words':undefined);
 const allowGameSound=s?.soundEnabled!==false&&(roomMode?(roomKind?.code!==view.slice(5)||roomKind.soundEnabled):(!['hive','salfa','guess'].includes(active?.engine??'')||active?.settings.soundEnabled!==false));
 const toggleSound=()=>{setSound(!sound);saveLocal('samar-sound',!sound);};
 const displayGuide=active??games.find(g=>g.engine===kind);
 const displayControls=gameMode?<Suspense fallback={null}><GameDisplayControls active={gameMode} scope={view} focused={playFocus} onFocusChange={setPlayFocus} sound={sound} soundAllowed={allowGameSound} onSoundChange={toggleSound} mystery={mystery} roomCode={roomMode&&roomKind?.code===view.slice(5)&&roomKind.host?roomKind.code:undefined} onGuide={displayGuide&&displayGuide.settings.guideEnabled!==false?()=>setGuide(displayGuide):undefined}/></Suspense>:null;
 const audioControls=<AudioScene hideControls={gameMode} quickMute={mystery} enabled={sound} allowed={allowGameSound} publicNarrator={gameMode&&!readerMode&&!actorLink&&(!roomMode||roomKind?.code===view.slice(5)&&roomKind.host===true)} localNarrator={active?.engine==='crime'} onToggle={toggleSound} buttonSounds={s?.buttonSounds??true} ambientAllowed={s?.stormSounds??true} defaultVolume={s?.soundVolume??70} library={s?.audioLibrary} scope={soundScope}/>;
 if(user?.mustChangePassword)return <div className="platform"><Suspense fallback={opening}><RequiredPasswordChange onSuccess={afterLogin} onLogout={async()=>{await postJson('/api/account',{action:'logout'});setGameSaveAccount(null);await load();go('login');}}/></Suspense></div>;
 if(actorLink)return <div className={'platform actor-display'+(playFocus?' game-focused':'')}>{audioControls}{displayControls}<Suspense fallback={opening}><WordActor key={view} code={actorParts[1]??''} token={actorParts.length===3?actorParts[2]:''} onExit={()=>go('home')}/></Suspense></div>;
 return <div className={`platform ${gameMode?'playing':''} ${mystery?'mystery-playing':''} ${playFocus?'game-focused':''}`}>
  {(view==='home'||view==='subscriptions')&&<SiteAnnouncement value={s?.announcement} siteName={s?.siteName||'ألعاب سمرة'} page={view==='home'?'home':'public'}/>}
  <header className="site-header"><div className="header-inner"><button className="brand" onClick={()=>go('home')} aria-label="العودة للرئيسية"><span className="brand-symbol">{s?.logoUrl?<img src={s.logoUrl} alt=""/>:<><i/><i/><i/><i/>{s?.logoText&&<strong className="logo-text">{s.logoText}</strong>}</>}</span><span className="brand-copy"><b>{s?.siteName||'ألعاب سمرة'}</b><BrandCaption tagline={s?.tagline||'ألعاب تجمعنا'}/></span></button><nav className="main-nav" aria-label="التنقل الرئيسي"><button className={view==='home'?'active':''} onClick={()=>go('home')}>الرئيسية</button><button onClick={()=>homeSection('games')}>الألعاب <span>{arabicNumber(games.length)}</span></button><button className={view==='subscriptions'?'active':''} onClick={()=>go('subscriptions')}>الباقات</button><button onClick={()=>setShowRules(true)}>كيف نلعب؟</button></nav><div className="header-actions"><button className="icon-button theme-toggle" title={dark?'الوضع الفاتح':'الوضع الداكن'} aria-label={dark?'الوضع الفاتح':'الوضع الداكن'} onClick={()=>{setDark(!dark);saveLocal('samar-theme',!dark);}}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>{audioControls}<PlayerMenu user={user} canAdmin={canAdmin} go={go} logout={logout}/></div></div></header>
  {displayControls}
  <Suspense fallback={opening}>{loading?<div className="loading-state"><span className="loader"/><h2>نجهّز لكم الوناسة…</h2></div>:error?<main className="error-state panel"><CircleHelp size={42}/><h1>نحتاج نحاول مرة ثانية</h1><p>{error}</p><button className="button primary" onClick={()=>void load()}><RotateCcw size={17}/>إعادة المحاولة</button></main>:data&&<>
  {view==='subscriptions'?<SubscriptionsPanel settings={data.settings} onRequireLogin={()=>enterAccount('subscriptions')} onExit={()=>go('home')}/>:view==='account'?(user?.id?<AccountProfile onExit={()=>go('home')} onUpdated={()=>void load(true)}/>:<AccountPanel mode="login" onSuccess={afterLogin} onExit={()=>go('home')}/>):view==='login'||view==='register'?<AccountPanel key={view} mode={view==='login'?'login':'register'} onSuccess={afterLogin} onExit={()=>go('home')}/>:readerMode?<LettersReader key={view+'/'+(user?.id??'guest')} code={view.split('/')[1]||''} onLogin={()=>enterAccount(view)} onExit={()=>go('home')}/>:view.startsWith('join')?<JoinRoom key={view} initialCode={view.split('/')[1]||''} name={user?.name||''} onExit={()=>go('home')}/>:roomMode?<main className="play-container"><RoomRoute key={view+':'+(user?.id||'guest')} code={view.slice(5)} onKind={onRoomKind} guest={!user||!!user.siteUser} onAccount={mode=>saveFinishedRoom(view.slice(5),mode)} onExit={()=>go('sessions')}/></main>:view==='sessions'?<PlayerSessions user={user} games={games} go={go}/>:view==='admin'?(canAdmin&&user?<AdminWorkspace key={user.id} ownerId={user.id} onLaunchGame={launch} onDirtyChange={onAdminDirty} onSaved={()=>{notify('حُفظت التعديلات على المنصة');void load(true);}} onExit={()=>{adminDirty.current=false;go('home');}}/>:<div className="error-state"><ShieldCheck/><h2>إدارة المنصة</h2><p>سجّل الدخول بحساب لديه صلاحية إدارة ألعاب سمرة.</p><button className="button primary" onClick={()=>enterAccount('admin')}>الدخول بالإيميل</button><button className="button" onClick={()=>go('home')}>الرئيسية</button></div>):active?(!identityReady?opening:!user?<AccountPanel mode="login" onSuccess={async()=>{await load();go(view);}} onExit={()=>go('home')}/>:<PlayAccessGuard key={view+'/'+user.id} canAdmin={canAdmin} gameKind={active.engine} allowSavedResume={sharedResume} onPlans={()=>go('subscriptions')}><main className="play-container">{active.engine==='guess'?<GuessGame data={data} config={active} playerName={user.name} onExit={()=>go('home')}/>:active.engine==='salfa'?<SalfaGame data={data} config={active} playerName={user.name} onExit={()=>go('home')}/>:active.engine==='hive'?<HiveGame data={data} config={active} onExit={()=>go('home')}/>:active.engine==='letters'?<LocalGameBank engine="letters" data={data} config={active} onExit={()=>go('home')}/>:active.engine==='quiz'&&view.endsWith('/saved')?<LocalGameBank engine="quiz" data={data} config={active} onExit={()=>go('sessions')}/>:active.engine==='quiz'?<TeamQuizGame data={data} config={active} onExit={()=>go('home')}/>:active.engine==='words'?<WordGame data={data} config={active} onExit={()=>go('home')}/>:active.engine==='jarimah'?<JarimahGame data={data} config={active} onExit={()=>go('home')}/>:active.engine==='crime'&&view.endsWith('/saved')?<SavedCrime data={data} config={active} onExit={()=>go('sessions')}/>:active.engine==='crime'?<MafiaOnline data={data} config={active} onExit={()=>go('home')}/>:<LiveGame data={data} config={active} onExit={()=>go('home')}/>}</main></PlayAccessGuard>):<HomeMotion refreshKey={visible.map(g=>g.id).join(',')+content.showFeatures}>
  <section className="hero"><div className="hero-copy"><span className="eyebrow"><span className="live-dot"/> {content.heroEyebrow}</span><h1>{data.settings.heroTitle||'كل لَمّة، لها لعبة.'}<span className="hero-doodle">✳</span></h1><p>{data.settings.heroSubtitle}</p><div className="hero-buttons"><button className="button primary big" onClick={()=>homeSection('games')}>{content.heroPlayLabel} <ArrowLeft size={20}/></button><button className="button join-hero" onClick={()=>go('join')}><Hash size={18}/> {content.heroJoinLabel}</button></div><div className="hero-help-links"><Button variant="ghost" className="home-help-button" aria-haspopup="dialog" onClick={()=>setShowRules(true)}><span className="home-help-icon guide-help-icon" aria-hidden="true"><BookOpen size={20}/></span><span>أول مرة؟</span></Button><PromoVideo/></div><div className="hero-note"><div className="avatar-stack"><span>أ</span><span>س</span><span>ي</span><span>م</span></div><div><b>{content.heroNoteTitle}</b><small>{content.heroNoteText}</small></div></div>{!content.heroImageUrl&&<MobileHeroGames games={games}/>}</div>{content.heroImageUrl?<div className="hero-visual custom-hero-visual"><img src={content.heroImageUrl} alt={content.heroImageAlt} decoding="async" referrerPolicy="no-referrer"/></div>:<div className="hero-visual" aria-hidden="true"><span className="floating-label fl-top"><span>✨</span> {content.heroArtLabel}</span><div className="hero-disc"><div className="hero-grid"/><div className="hero-tile tile-h"><b>ح</b><span>حروف وألوف</span></div><div className="hero-tile tile-q"><b>س<span>؟</span></b><span>تحدّي سمرة</span></div><div className="hero-tile tile-m"><div className="mask"><i/><i/></div><span>مافيا</span></div><div className="hero-tile tile-live"><Zap size={38} fill="currentColor"/><span>لمحة</span></div><span className="visual-star star-one">✦</span><span className="visual-star star-two">✳</span><span className="visual-ring"/></div><div className="floating-label fl-bottom"><span className="mini-trophy">♜</span><div><b>{content.heroArtTitle}</b><small>{arabicNumber(games.length)} ألعاب، ولكل لمّة تحدّي</small></div></div><span className="dot-trail">· · ·</span></div>}</section>
  {s?.showHowTo!==false&&<HomeStartSteps content={content}/>}
  {s?.showStats!==false&&<div className="feature-strip"><span><Gamepad2 size={19}/><b>{arabicNumber(games.length)} ألعاب</b> لكل الأجواء</span><span><Grid2X2 size={18}/><b>{arabicNumber(data.categories.filter(c=>c.enabled).length)} فئة</b> تختبر معلوماتك</span><span><Sparkles size={18}/><b>{arabicNumber(questionCount)} سؤال</b> جاهز للتحدّي</span><span><UsersRound size={19}/> للجمعة، والعائلة، والأصدقاء</span></div>}
  <section className="games-section" id="games"><div className="section-top"><div><span className="section-kicker">{content.catalogEyebrow}</span><h2>{s?.catalogTitle||'اللعبة عليكم، الوناسة علينا'}<span className="heading-dot">.</span></h2><p>{s?.catalogSubtitle||'من أول حرف لآخر اتهام… كل لعبة لها حكاية.'}</p></div><div className="catalog-switch"><button className={!favoriteOnly?'active':''} onClick={()=>setFavoriteOnly(false)}><Grid2X2 size={16}/>{content.catalogAllLabel}</button><button className={favoriteOnly?'active':''} onClick={()=>setFavoriteOnly(true)}><Heart size={16}/>{content.catalogFavoritesLabel}{favorites.length>0&&<small>{arabicNumber(favorites.length)}</small>}</button></div></div><div className="catalog-toolbar"><div className="filter-chips">{[['all',content.groupAllTitle],['knowledge',content.groupKnowledgeTitle],['mystery',content.groupMysteryTitle],['acting',content.groupActingTitle]].map(([id,title])=><button key={id} className={filter===id?'selected':''} onClick={()=>setFilter(id)}>{title}</button>)}</div><label className="game-search"><Search size={17}/><input aria-label="ابحث عن لعبة" placeholder={content.catalogSearchPlaceholder} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="مسح البحث" onClick={()=>setQuery('')}><X size={14}/></button>}</label></div>
  <div className="game-cards">{visible.map(g=><article className={`game-card ${g.engine}-card`} key={g.id} data-reveal style={{'--game-color':g.color} as CSSProperties}><div className="card-art-wrap"><GameArt kind={g.engine} image={g.coverImage} alt={g.coverAlt||g.title}/>{g.settings.guideEnabled!==false&&<button className="card-guide" onClick={()=>setGuide(g)} aria-haspopup="dialog" aria-label={'شرح سريع للعبة '+g.title}><CirclePlay size={16}/>{content.gameGuideLabel}</button>}<span className="card-tag">{g.badge}</span><button className={`favorite-button ${favorites.includes(g.id)?'favorited':''}`} aria-label={`${favorites.includes(g.id)?'إزالة':'إضافة'} ${g.title} ${favorites.includes(g.id)?'من':'إلى'} المفضلة`} onClick={()=>favorite(g.id)}><Heart size={19} fill={favorites.includes(g.id)?'currentColor':'none'}/></button></div><div className="card-body"><div className="game-card-title"><h3><Link to="/games/$slug" params={{slug:GAME_SLUGS[g.engine]}} preload={false}>{g.title}</Link></h3><span className="game-number">{g.engine==='letters'?'٠١':g.engine==='quiz'?'٠٢':g.engine==='crime'?'٠٣':g.engine==='live'?'٠٤':g.engine==='jarimah'?'٠٥':g.engine==='words'?'٠٦':g.engine==='hive'?'٠٧':g.engine==='salfa'?'٠٨':'٠٩'}</span></div><p>{g.description}</p><div className="game-meta"><span><UsersRound size={15}/>{g.players}</span><span><Clock3 size={15}/>{g.duration}</span></div><button className="start-game" onClick={()=>launch(g)}>{content.gamePlayLabel} <ArrowUpLeft size={20}/></button></div></article>)}</div>{visible.length===0&&<div className="empty-state"><Gamepad2 size={36}/><h3>{favoriteOnly?'لسّه ما اخترت ألعابك المفضلة':'ما لقينا لعبة بهذا الاسم'}</h3><p>{favoriteOnly?'اضغط القلب على أي لعبة وبتلقاها هنا.':'جرّب اسمًا ثانيًا أو غيّر التصنيف.'}</p><button className="button" onClick={()=>{setFavoriteOnly(false);setFilter('all');setQuery('');}}>عرض كل الألعاب</button></div>}</section>
  {s?.showJoinBanner!==false&&<section className="gather-banner" data-reveal><div className="banner-icon"><Gamepad2 size={34}/></div><div><h3>{s?.joinBannerTitle||'معك رمز من المضيف؟'}</h3><p>{s?.joinBannerText||'ادخل من جوّالك باسمك، واختر فريقك أو اكتشف دورك الخاص.'}</p></div><button className="button" onClick={()=>go('join')}>{content.joinButtonLabel} <ArrowLeft size={17}/></button><span className="banner-doodle">✷</span></section>}
  {recent.some(r=>games.find(g=>g.id===r.id))&&<section className="recent-section" data-reveal><h3><Clock3 size={20}/>{content.recentGamesTitle}</h3><div className="recent-list">{recent.map(r=>{const g=games.find(g=>g.id===r.id);return g?<button key={r.id} onClick={()=>launch(g)}><Gamepad2 size={18}/><b>{g.title}</b><small>{new Date(r.date).toLocaleDateString('ar-SA',{day:'numeric',month:'short'})}</small><ArrowLeft size={16}/></button>:null;})}</div></section>}
  <HomeCommunity content={content} settings={data.settings}/>
  </HomeMotion>}
  </>}</Suspense>
  {!gameMode&&view!=='admin'&&<nav className="mobile-nav" aria-label="التنقل بالجوال"><button className={view==='home'?'current':''} onClick={()=>go('home')}><House size={18}/>الرئيسية</button><button className={view.startsWith('join')?'current':''} onClick={()=>go('join')}><Hash size={19}/>رمز غرفة</button><button className={view==='subscriptions'?'current':''} onClick={()=>go('subscriptions')}><Sparkles size={18}/>الباقات</button><button className={view==='sessions'?'current':''} onClick={()=>go('sessions')}><History size={18}/>جلساتي</button></nav>}
  <SiteFooter settings={s} onRules={()=>setShowRules(true)}/>
  {toast&&<div className="toast" role="status"><Check size={18}/>{toast}</div>}
  {guide&&<Suspense fallback={<div className="guide-loading" role="status">نفتح الشرح…</div>}><GameGuide game={guide} onClose={()=>setGuide(null)}/></Suspense>}
  {showRules&&<Suspense fallback={null}><PlatformRules games={games} onJoin={()=>{setShowRules(false);go('join');}} onClose={()=>setShowRules(false)} onGuide={game=>{setShowRules(false);setGuide(game);}} onPlay={()=>{setShowRules(false);go('home');setTimeout(()=>document.getElementById('games')?.scrollIntoView({behavior:'smooth'}),60);}}/></Suspense>}
 </div>;
}
