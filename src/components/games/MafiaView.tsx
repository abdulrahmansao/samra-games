'use client';
import WinnerStage from '../WinnerStage';
import MysteryGameDifference from './MysteryGameDifference';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronLeft, Clock3, Eye, EyeOff, Fingerprint, Moon, Play, RefreshCw, Search, ShieldCheck, Skull, Smartphone, Sun, UsersRound, Vote } from 'lucide-react';
import RoomInvite from '../RoomInvite';
import {mafiaCharacters, MafiaPortrait} from './MafiaPortrait';
import {MafiaRoleBrief,MafiaInvestigation,MafiaOutcome} from './MafiaCards';
import { playGameCue, useStageSound, useStormScene, useMysteryNarration, type GameCue } from '@/hooks/use-game-audio';
import { useRoom } from '@/lib/room-client';
import type { MafiaProjection, MafiaPhase } from '@/lib/mafia-room';
import { arabicNumber } from '@/lib/types';
import { normalizeRoomCode } from '@/lib/room-types';
import './mafia-online.css';

const phases: Record<MafiaPhase, {title:string; icon: typeof Moon}> = {
  lobby:{title:'غرفة الانتظار',icon:UsersRound}, reveal:{title:'كشف البطاقات',icon:Fingerprint},
  night:{title:'المدينة نائمة',icon:Moon}, discussion:{title:'نقاش النهار',icon:Sun},
  vote:{title:'تصويت المدينة',icon:Vote}, verdict:{title:'قرار المدينة',icon:ShieldCheck},
  finished:{title:'أُغلقت القضية',icon:ShieldCheck},
};
const stageCues:Partial<Record<MafiaPhase,GameCue>> = {
  reveal:'reveal', night:'night', discussion:'dawn', vote:'vote', verdict:'reveal', finished:'finish',
};
const nextLabels: Partial<Record<MafiaPhase,string>> = {
  reveal:'ابدأ الليلة الأولى', night:'أعلن نتيجة الليل', discussion:'افتح التصويت', vote:'اكشف نتيجة التصويت', verdict:'ابدأ الليلة التالية',
};

function timeText(seconds:number) {
  return `${Math.floor(seconds / 60).toLocaleString('ar-SA', {minimumIntegerDigits:2})}:${(seconds % 60).toLocaleString('ar-SA', {minimumIntegerDigits:2})}`;
}

type Props = {code:string; onExit:()=>void};
export default function MafiaView({code,onExit}:Props) {
  const {room,loading,error,act,refresh,busy} = useRoom(code);
  const [checkingIdentity, setCheckingIdentity] = useState(false);
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);
  // Returning from another tab or bfcache requires a fresh authorized projection.
  // Conceal the previous card before the browser resumes painting the room.
  useEffect(() => {
    let mounted = true;
    let latest = 0;
    function conceal() {
      latest++;
      setOpenCard('');
      setCheckingIdentity(true);
    }
    async function verify() {
      const current = ++latest;
      setOpenCard('');
      setCheckingIdentity(true);
      try { await refreshRef.current(); }
      catch { /* The room hook supplies the recoverable Arabic error. */ }
      finally { if (mounted && current === latest && !document.hidden) setCheckingIdentity(false); }
    }
    function visibility() { if (document.hidden) conceal(); else void verify(); }
    function pageshow(event: PageTransitionEvent) { if (event.persisted) void verify(); }
    window.addEventListener('pagehide', conceal);
    window.addEventListener('pageshow', pageshow);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      mounted = false;
      window.removeEventListener('pagehide', conceal);
      window.removeEventListener('pageshow', pageshow);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [code]);
  const view: MafiaProjection | undefined = room?.kind === 'crime'
    && room.code === normalizeRoomCode(code) && !error && !checkingIdentity ? room.view : undefined;
  const [now,setNow] = useState(Date.now());
  const [openCard,setOpenCard] = useState('');
  const [chosen,setChosen] = useState({stage:'',target:''});
  const [feedback,setFeedback] = useState('');
  const lastAuto = useRef('');
  const stage = view ? `${code}-${room?.playerId}-${view.round}-${view.phase}` : '';
  useStormScene(!!view && view.phase!=='finished' && view.phase!=='lobby');
  useStageSound(view?.outcome?.id??stage,view?.outcome?.eliminated.length?'eliminate':undefined);
  const narration=view&&view.phase!=='lobby'?'crime.narration.'+view.phase:'';
  useMysteryNarration(stage,narration,!!room?.host&&!!view&&!!narration);
  const privateKey = view ? `${code}/${room?.playerId}` : '';
  const cardOpen = openCard === privateKey && !!privateKey;
  const latestInquiry = view?.self?.latestInquiry ?? view?.self?.inquiries.at(-1);
  const [resultOpen,setResultOpen]=useState(false);
  const inquiryStage=privateKey?privateKey+'/'+(latestInquiry?latestInquiry.round+'/'+latestInquiry.name:'none'):undefined;
  useStageSound(inquiryStage,cardOpen&&resultOpen?'investigate':undefined);
  const target = chosen.stage === stage ? chosen.target : '';
  const countdown = view?.deadline ? Math.max(0,Math.ceil((view.deadline-now)/1000)) : null;
  const expired = countdown === 0;
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),500);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{setChosen({stage:'',target:''}); setFeedback('');},[stage]);
  useEffect(()=>{if(view?.phase==='lobby'||view?.phase==='reveal'){setOpenCard('');setResultOpen(false);}},[view?.phase,privateKey]);
  useEffect(()=>{
    if (!room?.host || !view?.deadline || !expired || busy) return;
    const key = `${code}-${stage}-${view.deadline}`;
    if (lastAuto.current === key) return;
    lastAuto.current = key;
    void act('advance',{phase:view.phase,round:view.round}).catch((e:unknown)=>
      setFeedback(e instanceof Error ? e.message : 'تعذّر نقل المرحلة. استخدم زر المتابعة.'));
  },[room?.host,view?.deadline,expired,busy,code,stage,view?.phase,view?.round,act]);
  async function move(action:string,payload:Record<string,unknown>={}) {
    if (!view || busy) return;
    setFeedback('');
    try {
      if(action==='night'&&view.self?.role==='detective'){setOpenCard(privateKey);setResultOpen(true);}
      await act(action,{phase:view.phase,round:view.round,...payload});
    }
    catch(e) {setFeedback(e instanceof Error ? e.message : 'تعذّر إرسال اختيارك. جرّب مرة أخرى.');}
  }
  if (!view || !room) return <section className="mf-shell mf-wait" dir="rtl"><Moon size={40}/><h2>{loading||checkingIdentity?'نفتح ملف القضية…':'تعذّر فتح الغرفة'}</h2><p>{error || 'نبحث عن آخر مرحلة محفوظة.'}</p><button className="mf-secondary" onClick={()=>void refresh()}><RefreshCw size={16}/> إعادة المحاولة</button><button className="mf-secondary" onClick={()=>{location.hash='join/'+encodeURIComponent(code);}}>الدخول بالرمز {code}</button><button className="mf-text" onClick={onExit}>كل الألعاب</button></section>;
  const {phase,round,self,players} = view;
  const PhaseIcon=phases[phase].icon;
  const mine = self?.role ? mafiaCharacters[self.role] : null;
  const alive = players.filter(p=>p.alive);
  const available = alive.filter(p=>{
    if (phase!=='night' || !self) return true;
    if (self.role==='mafia') return p.id!==self.id && !self.partners.includes(p.id);
    if (self.role==='detective') return p.id!==self.id;
    return true;
  });
  const activePlayer = !!self?.alive && !self.submitted && !expired &&
    (phase==='vote' || (phase==='night' && self.role !== 'citizen'));
  const privateAction = self?.role==='doctor'?'من تحمي الليلة؟':self?.role==='detective'?'عن من تريد أن تحقق؟':'من تختار هدفًا؟';
  const submittedText=phase==='vote'?'تم تسجيل صوتك. يبقى سريًا حتى تُجمع الأصوات.':'سُجّل اختيارك لهذه المرحلة.';
  const instruction=phase==='reveal'?'افتح بطاقتك سرًا واضغط «عرفت دوري».':phase==='night'?'تابع تعليمات جوالك، وأبقِ اختيارك سريًا.':phase==='discussion'?'ناقشوا الأدلة واتركوا لكل لاعب فرصة للدفاع عن نفسه.':phase==='vote'?'صوت واحد لكل لاعب حي. عند التعادل لا يُستبعد أحد.':'';
  function submitChoice(e:FormEvent) {
    e.preventDefault();
    if (target && activePlayer) void move(phase==='vote'?'vote':'night',{target});
  }
  return <section className={`mf-shell mf-room mf-phase-${phase}`} dir="rtl">
    <nav className="mf-nav"><button onClick={onExit}><ArrowRight size={17}/> كل الألعاب</button><MysteryGameDifference game="mafia"/><span className="mf-connection"><i/> {room.host?'شاشة المقدّم':'شاشة اللاعب'}</span></nav>
    <header className="mf-room-heading" key={stage}><div><span className="mf-kicker"><Fingerprint size={15}/> {view.title}</span><h1>{phases[phase].title}</h1><p>{phase==='lobby'?'اجمعوا أهل المدينة قبل فتح الملف.':`الجولة ${arabicNumber(round)} · ${arabicNumber(alive.length)} لاعبين في المدينة`}</p></div><div className="mf-phase-icon"><PhaseIcon size={32}/></div></header>
    {(feedback||error) && <div className="mf-message" role="status">{feedback||error}</div>}
    {phase==='lobby' && <div className="mf-room-grid"><section className="mf-panel mf-lobby">
      <span className="mf-kicker"><Smartphone size={15}/> انضم من جوالك</span><h2>دعوة إلى المدينة</h2><RoomInvite code={code}/>
      <ol className="mf-start-steps"><li><b>١</b>شارك الرمز</li><li><b>٢</b>ينضم اللاعبون</li><li><b>٣</b>ابدأ الجولة</li></ol><p>{room.host?'شارك الرابط مع اللاعبين. تبدأ الجولة عند انضمام خمسة على الأقل.':'انضممت إلى المدينة. انتظر المقدّم ليبدأ توزيع الأدوار.'}</p>
      {room.host&&<button className="mf-primary" disabled={busy||players.length<5||players.length>16} onClick={()=>void move('start')}>ابدأ الجولة ووزّع الأدوار <Play size={17}/></button>}{room.host&&players.length<5&&<small className="mf-foot">باقي {arabicNumber(5-players.length)} لاعبين لتبدأ الجولة</small>}
    </section><section className="mf-panel"><span className="mf-kicker"><UsersRound size={15}/> قائمة اللاعبين</span><h2>سكان المدينة <small>{arabicNumber(players.length)} / ١٦</small></h2>{players.length===0?<p>بانتظار أول لاعب…</p>:<div className="mf-roster">{players.map(p=><span key={p.id}><i>{p.name.slice(0,1)}</i>{p.name}{self?.id===p.id&&<small>أنت</small>}</span>)}</div>}</section></div>}
    {phase!=='lobby' && <>
      {self&&mine&&<section className="mf-private-focus" aria-label="ملفك الخاص"><button className="mf-secondary" onClick={()=>{if(!cardOpen)playGameCue('cardTurn');setOpenCard(cardOpen?'':privateKey);}}><span>{cardOpen?'أخفِ ملفي الخاص':'اكشف بطاقتي'}</span>{cardOpen?<EyeOff size={17}/>:<Eye size={17}/>}</button>
        {cardOpen&&self.role&&<><MafiaRoleBrief role={self.role} partners={self.partners.map(id=>players.find(p=>p.id===id)?.name??'لاعب')}/>
          {latestInquiry&&<><button className="mf-secondary mf-investigation-peek" onClick={()=>{if(!resultOpen)playGameCue('investigate');setResultOpen(!resultOpen);}}><Search size={17}/>{resultOpen?'إخفاء نتيجة التحقيق':'اعرض نتيجة التحقيق عن '+latestInquiry.name}</button>{resultOpen&&<MafiaInvestigation key={latestInquiry.round+'/'+latestInquiry.name} inquiry={latestInquiry}/>}</>}
          {self.inquiries.length>1&&<details className="mf-inquiries"><summary>تحقيقات الليالي السابقة</summary>{self.inquiries.slice(0,-1).map((item,index)=><p key={index}>الليلة {arabicNumber(item.round)} · {item.name} · {item.mafia?'من المافيا':'ليس من المافيا'}</p>)}</details>}
        </>}
        {!cardOpen&&latestInquiry&&<button className="mf-secondary mf-investigation-peek" onClick={()=>{playGameCue('investigate');setOpenCard(privateKey);setResultOpen(true);}}><Search size={17}/>لديك نتيجة تحقيق سرية · اضغط لعرضها</button>}
      </section>}
      {view.outcome?<MafiaOutcome outcome={view.outcome}/>:view.announcement&&<div className="mf-announcement" role="status"><PhaseIcon size={21}/><strong>{view.announcement}</strong></div>}
      {phase==='finished' ? <section className="mf-panel mf-finish"><WinnerStage title={view.winner==='mafia'?'فازت المافيا':'فاز أهل المدينة'} subtitle={view.winner==='mafia'?'تساوى عدد المافيا مع بقية الأحياء أو تجاوزهم.':'كشفت المدينة جميع أفراد المافيا.'} color={view.winner==='mafia'?'#973654':'#367565'}/><div className="mf-results">{players.map(p=><div key={p.id}>{p.role&&<MafiaPortrait role={p.role} variant="thumb"/>}<b>{p.name}</b><span>{p.role?mafiaCharacters[p.role].name:''}</span><small>{p.alive?'باقٍ':'مستبعد'}</small></div>)}</div>{room.host&&<div className="mf-round-start"><RefreshCw size={27}/><div><b>جاهزين لقضية جديدة؟</b><p>نفس اللاعبين، وتوزيع أدوار جديد عشوائي.</p><button className="mf-primary" onClick={()=>void move('playAgain')} disabled={busy}><Play size={17}/>وزّع الأدوار وابدأ جولة جديدة</button><button className="mf-text" onClick={()=>void move('restart')} disabled={busy}>العودة للردهة لتعديل اللاعبين</button></div></div>}</section>:
      <div className="mf-room-grid"><section className="mf-panel mf-stage-panel">
        <span className="mf-kicker"><PhaseIcon size={17}/>{room.host?'إدارة المرحلة':players.find(p=>p.id===self?.id)?.name||'اللاعب'}</span><h2>{room.host?(phase==='reveal'?'وزّعت البطاقات السرية':phase==='night'?'اطلب من المدينة أن تنام':phase==='discussion'?'افتح باب النقاش':phase==='vote'?'اجمع أصوات المدينة':'استعد لليلة جديدة'):(phase==='reveal'?'بطاقتك وصلت':phase==='night'?'ليلة في المدينة':phase==='discussion'?'تكلّم، واسمع الآخرين':phase==='vote'?'قرارك يهمّ':'حُسم تصويت الجولة')}</h2>
        {instruction && <p>{instruction}</p>}
        {countdown!==null&&<div className={`mf-clock ${expired?'mf-clock-end':''}`}><Clock3 size={20}/><strong dir="ltr">{timeText(countdown)}</strong><span>{expired?'انتهى وقت المرحلة':'الوقت المتبقي'}</span></div>}
        {room.host && <>
          {view.expected>0&&<div className="mf-progress"><span>الاختيارات المستلمة <b>{arabicNumber(view.completed)} / {arabicNumber(view.expected)}</b></span><progress value={view.completed} max={view.expected}/></div>}
          <div className="mf-host-actions">{nextLabels[phase] && <button className="mf-primary" disabled={busy||(!view.canAdvance&&!expired)} onClick={()=>void move('advance')}>{nextLabels[phase]}<ChevronLeft size={17}/></button>}{countdown!==null&&<button className="mf-secondary" disabled={busy} onClick={()=>void move('extend')}><Clock3 size={15}/> إضافة ٣٠ ثانية</button>}</div>
          <small className="mf-foot">{phase==='verdict'?'ابدأ الليلة التالية عندما تكون المدينة جاهزة.':'عند اكتمال تأكيد البطاقات أو حركات الليل أو الأصوات ننتقل تلقائيًا. يدير المضيف وقت النقاش.'}</small>
        </>}
        {self && <>
          {!self.alive?<div className="mf-sealed"><EyeOff size={23}/><b>تتابع الجولة كمشاهد</b><p>أنت خارج المدينة وتقدر تتابع النتيجة من هنا.</p></div>:
          <>
            {phase==='reveal' && !self.submitted && <button className="mf-primary" disabled={busy||!cardOpen||expired} onClick={()=>{setOpenCard('');void move('acknowledge');}}><Check size={17}/> عرفت دوري</button>}
            {self.submitted && ['night','vote','reveal'].includes(phase) && <div className="mf-sent"><Check size={16}/>{submittedText}</div>}
            {activePlayer && <form className="mf-choice-form" onSubmit={submitChoice}><span className="mf-kicker">مهمتك الآن</span><h3>{phase==='vote'?'من ترشّح للاستبعاد؟':privateAction}</h3><p className="mf-action-hint">{phase==='vote'?'اختر اسمًا ثم ثبّت صوتك.':self.role==='detective'?'اختر شخصًا، ثم أكّد التحقيق لتظهر نتيجته لك وحدك.':self.role==='doctor'?'اختر لاعبًا لحمايته. تستطيع حماية نفسك.':'اتفق مع رفاقك على هدف واحد ثم أكّد اختيارك.'}</p><div className="mf-targets">{available.map(p=><button type="button" className={target===p.id?'selected':''} aria-pressed={target===p.id} key={p.id} onClick={()=>setChosen({stage,target:p.id})}><i>{p.name.slice(0,1)}</i>{p.name}{target===p.id&&<Check size={15}/>}</button>)}</div><button className="mf-primary" disabled={busy||!target}>{phase==='vote'?'ثبّت صوتي':self.role==='detective'?'أكّد التحقيق واكشف النتيجة':self.role==='doctor'?'أكّد الحماية':'أكّد الهدف'}<Check size={16}/></button>{phase==='vote'&&<button type="button" className="mf-text" disabled={busy} onClick={()=>void move('vote',{target:null})}>أمتنع عن التصويت</button>}</form>}
            {phase==='night'&&self.role==='citizen'&&<div className="mf-sealed"><Moon size={22}/><b>المدينة نائمة</b><p>انتظر خبر الصباح. لديك صوت في النهار.</p></div>}
          </>}
        </>}
      </section>
      <aside className="mf-panel mf-side">
        <span className="mf-kicker"><UsersRound size={15}/> المدينة الآن</span><h2>اللاعبون</h2><div className="mf-roster">{players.map(p=><span className={!p.alive?'out':''} key={p.id}><i>{p.name.slice(0,1)}</i>{p.name}{p.id===self?.id&&<small>أنت</small>}{!p.alive&&<small>غادر</small>}</span>)}</div>
        {phase==='verdict'&&Object.keys(view.counts).length>0&&<div className="mf-tally"><h3>حصيلة التصويت</h3>{players.filter(p=>view.counts[p.id]).sort((a,b)=>view.counts[b.id]-view.counts[a.id]).map(p=><p key={p.id}>{p.name}<b>{arabicNumber(view.counts[p.id])}</b></p>)}</div>}
      </aside></div>}
    </>}
    <small className="mf-foot">رقم القضية <b dir="ltr">{code}</b> · تُحفظ المرحلة تلقائيًا</small>
  </section>;
}
