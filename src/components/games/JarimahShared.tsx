'use client';
import GameOpening from '../GameOpening';
import WinnerStage from '../WinnerStage';
import {playGameCue,useStageSound,useStormScene,useMysteryNarration} from '@/hooks/use-game-audio';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, Eye, EyeOff, Flag, LockKeyhole, MoonStar, Play, Plus, RefreshCw, Smartphone, Sun, Trash2, UsersRound, Vote } from 'lucide-react';
import { arabicNumber, type GameProps } from '@/lib/types';
import { beginGameSave, loadGameSave, writeGameSave } from '@/lib/game-saves';
import { type JarimahRole } from '@/lib/jarimah-roles';
import { initializeJarimah, viewJarimah } from '@/lib/jarimah-room';
import { beginVoting, copiedRole, executeSharedAction, finishSharedResult, finishNotes, isSharedNight, newSharedNight, openSharedSeat, plannedTask, sealBallot, sealNightPlan, timeoutSeat, type NightPlan, type SharedNight } from '@/lib/jarimah-shared';
import { JarimahPortrait } from './JarimahPortrait';
import JarimahRoleBrief from './JarimahRoleBrief';
import MysteryGameDifference from './MysteryGameDifference';
import {JarimahFindings,JarimahEliminated} from './JarimahMoments';
import { Choices, DeckEditor } from './JarimahView';

type Times={nightTime:number;discussionTime:number;voteTime:number};
type Props=GameProps & {onBack:()=>void;initialTimes:Times;initialTitle:string};
const labels={plans:'توزيع البطاقات',actions:'حركات الليل',result:'نتيجة خاصة',notes:'رسائل الفجر',discussion:'نقاش القرية',votes:'تصويت سرّي',shot:'الفرصة الأخيرة',finished:'كشف الحقيقة'};
const timeFields=[['nightTime','وقت البطاقة',120],['discussionTime','وقت النقاش',600],['voteTime','وقت كل صوت',180]] as const;
const seatKey=(s:SharedNight)=>[s.stage,s.cursor,s.game.round,s.game.nightStep].join('/');
type PrivateProps={s:SharedNight;commit:(next:SharedNight)=>void};
function PrivateTurn({s,commit}:PrivateProps){
  const [copyTarget,setCopyTarget]=useState(''),[ballot,setBallot]=useState('');
  const who=s.game.players[s.cursor],view=viewJarimah(s.game,{id:who.id,host:false}),self=view.self!,initial=self.initial!;
  const ready=(plan:NightPlan)=>commit(sealNightPlan(s,plan));
  if(s.flow==='ordered'&&s.stage==='plans')return <div className="jrs-secret-turn"><span className="jr-eyebrow"><LockKeyhole size={13}/>بطاقة {who.name} الخاصة</span><div className="jrs-private-card"><JarimahRoleBrief role={initial} names={view.names} label="شخصيتك عند بداية الليلة"/></div><div className="jrs-action-note"><MoonStar size={20}/><p>احفظ دورك الآن. سيعود إليك الجوال عندما يحين وقت حركتك، وتظهر نتيجتها لك فورًا.</p></div><button className="jr-primary jrs-next" onClick={()=>ready({})}><EyeOff size={17}/>فهمت دوري، أخفِ البطاقة ومرّر الجوال</button></div>;
  if(s.flow==='ordered'&&(s.stage==='actions'||s.stage==='result')){
    const actingRole=self.copied??initial;
    const result=s.stage==='result';
    const authorizedResult=!result||s.resultObservationId===undefined||s.resultObservationId===self.latestObservation?.id;
    return <div className="jrs-secret-turn jrs-night-turn"><span className="jr-eyebrow"><LockKeyhole size={13}/>{who.name} · {result?'نتيجتك أنت فقط':'دورك الآن'}</span>
      {result?<><h2>{self.latestObservation?.receivedRole&&authorizedResult?'تعرّف على بطاقتك الجديدة':'اكتملت حركتك'}</h2>{authorizedResult?<JarimahFindings self={self} names={view.names}/>:<div className="jrs-action-note"><CheckCircle2 size={25}/><p>تجاوزت هذه الحركة. لم تكشف بطاقة جديدة ولم تبدّلها.</p></div>}
        {authorizedResult&&self.latestObservation?.receivedRole&&<JarimahRoleBrief role={self.latestObservation.receivedRole} names={view.names} label="هدف البطاقة التي أخذتها" showAction={false}/>}
        <p className="jr-private-status">هذه المعلومة لك وحدك. لا تعرضها لبقية اللاعبين.</p>
      </>:<><JarimahRoleBrief role={actingRole} names={view.names} copied={!!self.copied} activeTurn label="القدرة المتاحة لك الآن"/>
        {self.task?<Choices key={seatKey(s)} view={{...view,players:view.players.filter(p=>p.id!==who.id)}} pick={move=>commit(executeSharedAction(s,move))}/>:<JarimahFindings self={self} names={view.names}/>}</>}
      {(result||!self.task)&&<button className="jr-primary jrs-next" onClick={()=>commit(finishSharedResult(s))}><EyeOff size={17}/>اطّلعت على النتيجة، أخفِ الشاشة وتابع</button>}
    </div>;
  }
  if(s.stage==='votes'||s.stage==='shot'){
    const last=s.stage==='shot';
    return <div className="jrs-secret-turn"><Vote size={27}/><span className="jr-eyebrow">{who.name} · {last?'اختيارك الأخير':'صوتك الخاص'}</span>
      <h2>{last?'من يخرج معك؟':'من تتهم؟'}</h2>
      <label className="jrs-label">{last?'اختر لاعبًا من الباقين':'اختر اسمًا واحدًا'}<select value={ballot} onChange={e=>setBallot(e.target.value)}><option value="">اختر</option>{!last&&<option value="none">لا يوجد قاتل</option>}{view.players.filter(p=>!last||(!p.dead&&p.id!==who.id)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <button className="jr-primary" disabled={!ballot} onClick={()=>commit(sealBallot(s,ballot))}><LockKeyhole size={16}/>ثبّت الاختيار وأخفه</button>
    </div>;
  }
  if(s.stage==='notes'){
    return <div className="jrs-secret-turn"><Eye size={27}/><span className="jr-eyebrow">الملاحظات الخاصة بـ {who.name}</span><h2>ماذا حدث في الليل؟</h2>
      <JarimahFindings self={self} names={view.names}/>
      {self.lastKnownRole?<JarimahRoleBrief role={self.lastKnownRole} names={view.names} label={self.knownRoleSource==='initial'?'بطاقتك عند بداية الليلة':'آخر بطاقة اطّلعت عليها'} showAction={false}/>:self.latestObservation?.kind!=='rob'?<div className="jr-unknown-card"><LockKeyhole size={30}/><h3>بطاقتك الجديدة مخفية</h3><p>بدّلت دون النظر إليها. حاول معرفة بطاقتك أثناء النقاش.</p></div>:null}
      <p className="jr-private-status">هذه المعلومات تخصّك وحدك. قد تكون البطاقة تبدّلت بعد آخر مرة رأيتها.</p>
      <button className="jr-primary" onClick={()=>commit(finishNotes(s,Date.now()))}><EyeOff size={17}/>فهمت النتيجة، أخفِ الشاشة ومرّر الجوال</button></div>;
  }
  const role=copyTarget?copiedRole(s,copyTarget):initial,task=plannedTask(role);
  const actionView={...view,players:view.players.filter(p=>p.id!==who.id),self:{...self,task}};
  return <div className="jrs-secret-turn"><span className="jr-eyebrow">بطاقة {who.name} الخاصة</span>
    <div className="jrs-private-card"><JarimahRoleBrief key={role} role={role} names={view.names} copied={!!copyTarget} label={copyTarget?'الشخصية التي نسختها':'بطاقتك عند التوزيع'}/></div>
    <p className="jrs-plan-step">{task?'سجّل اختيارك الآن. بعد أن يأخذ الجميع دورهم، افتح «رسائل الفجر» لتعرف ماذا حدث.':'لا تحتاج إلى اختيار الآن. أخفِ البطاقة ومرّر الجوال. تقرأ ملاحظاتك الخاصة في «رسائل الفجر» بعد دور آخر لاعب.'}</p>
    {task?<Choices key={role} view={actionView} pick={move=>{
      if(task==='copy')setCopyTarget(String(move.target));
      else ready({copy:copyTarget||undefined,move});
    }}/>:<button className="jr-primary" onClick={()=>ready({copy:copyTarget||undefined})}><EyeOff size={17}/>فهمت دوري، أخفِ البطاقة</button>}
    </div>;
}
export function SharedSeatPanel({session,open,reveal,conceal,commit}:{session:SharedNight;open:boolean;reveal:()=>void;conceal:()=>void;commit:PrivateProps['commit']}){
  const who=session.game.players[session.cursor];
  return <section className={'jr-panel jrs-stage'+(open?' jrs-private-open':'')}>{open?<><PrivateTurn key={seatKey(session)} s={session} commit={commit}/><button className="jr-subtle jrs-lock" onClick={conceal}><EyeOff size={15}/>غطِّ الشاشة</button></>:
      <div className="jrs-handoff"><div className="jrs-seal"><Smartphone size={35}/><LockKeyhole size={15}/></div><span className="jr-eyebrow">{labels[session.stage]}{session.stage==='plans'?` · ${arabicNumber(session.cursor+1)} / ${arabicNumber(session.game.players.length)}`:''}</span><h2>مرّر الجوال إلى {who.name}</h2><p>اجعل الشاشة باتجاهك. بطاقتك وحركتك ونتيجتها لا يراها أحد غيرك.</p><button className="jr-primary" onClick={reveal}><Eye size={17}/>أنا {who.name}، افتح شاشتي</button></div>}</section>;
}
export default function JarimahShared({config,data,onBack,onExit,onComplete,initialTimes,initialTitle}:Props){
  const base='samar-jarimah-'+config.id+'-v1';
  const [names,setNames]=useState(['','','']),[times,setTimes]=useState(initialTimes),[title,setTitle]=useState(initialTitle);
  const [deck,setDeck]=useState<JarimahRole[]|null>(null);
  const [opening,setOpening]=useState(false);
  const [session,setSession]=useState<SharedNight|null>(null),[saved,setSaved]=useState<SharedNight|null>(null),[loading,setLoading]=useState(true);
  useStormScene(!!session&&!session.finished);
  const narrationPhase=session?.finished?'finished':session?.stage==='discussion'?'discussion':session?.stage==='votes'?'vote':'';
  useMysteryNarration(session?[base,session.game.round,session.stage].join('/'):undefined,narrationPhase?'jarimah.narration.'+narrationPhase:'',!!narrationPhase&&!opening);
  const [unlocked,setUnlocked]=useState(''),[error,setError]=useState(''),[now,setNow]=useState(Date.now);
  const latest=useRef<SharedNight|null>(null);
  function show(s:SharedNight|null){latest.current=s;setSession(s);setUnlocked('');setError('');}
  useEffect(()=>{
    let mounted=true;
    setLoading(true);
    void loadGameSave(base).then(value=>{
      if(!mounted)return;
      if(isSharedNight(value)){if(location.hash.endsWith('/saved'))show(value);else setSaved(value);}
    }).finally(()=>{if(mounted)setLoading(false);});
    return()=>{mounted=false;};
  },[base]);
  function persist(s:SharedNight,conceal=true){
    latest.current=s;setSession(s);writeGameSave(base,s);if(conceal)setUnlocked('');
    setError('');
  }
  useEffect(()=>{
    const conceal=()=>setUnlocked('');
    const onVisibility=()=>{if(document.hidden)conceal();};
    document.addEventListener('visibilitychange',onVisibility);window.addEventListener('pagehide',conceal);
    return()=>{document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',conceal);};
  },[]);
  useEffect(()=>{
    if(!session||session.finished)return;
    const timer=window.setInterval(()=>setNow(Date.now()),350);
    return()=>window.clearInterval(timer);
  },[!!session,session?.finished]);
  useEffect(()=>{
    if(!session||session!==latest.current)return;
    if(session.seatUntil&&now>=session.seatUntil){
      const next=timeoutSeat(session);const keepPrivate=next.stage==='result'&&next.cursor===session.cursor&&unlocked===seatKey(session)&&!document.hidden;persist(next,!keepPrivate);if(keepPrivate)setUnlocked(seatKey(next));
      if(next.finished)onComplete?.(winningTitle(next));
    }else if(session.stage==='discussion'&&session.game.deadline&&now>=session.game.deadline){
      persist(beginVoting(session));
    }
  },[now,session]);
  function winningTitle(s:SharedNight){return s.game.winner==='village'?'أهل القرية':s.game.winner==='killers'?'فريق المجرمين':s.game.winner==='solo'?s.game.players.find(p=>s.game.winners.includes(p.id))?.name||'المستفز':'';}
  function start(e:React.FormEvent){
    e.preventDefault();if(loading)return;
    try{const created=newSharedNight(config,data,times,names,title,deck);beginGameSave(base);persist(created);setSaved(null);setOpening(config.settings.introEnabled!==false);}
    catch(e){setError(e instanceof Error?e.message:'راجع خيارات الجلسة.');}
  }
  function commit(next:SharedNight){
    if(latest.current!==session||!session)return;
    const actual=session.seatUntil&&session.seatUntil<=Date.now()?timeoutSeat(session):next;
    const keepPrivate=session.stage==='actions'&&actual.stage==='result'&&actual.cursor===session.cursor&&unlocked===seatKey(session)&&!document.hidden;
    persist(actual,!keepPrivate);if(keepPrivate){setUnlocked(seatKey(actual));playGameCue(actual.game.observations?.[actual.game.players[actual.cursor].id]?.at(-1)?.receivedRole?'roleSwap':'roleReveal');}
    if(actual.finished)onComplete?.(winningTitle(actual));
  }
  function reveal(){
    if(!session||latest.current!==session)return;
    playGameCue(session.stage==='actions'?'roleTurn':'cardTurn');
    const opened=openSharedSeat(session,Date.now());
    if(opened!==session)persist(opened,false);
    setNow(Date.now());setUnlocked(seatKey(opened));
  }
  function quickReplay(){
    if(!session)return;
    try{const next=newSharedNight(config,data,session.game.options,session.game.players.map(p=>p.name),session.title,session.game.deck);beginGameSave(base);persist(next);setSaved(null);setOpening(config.settings.introEnabled!==false);}
    catch(e){setError(e instanceof Error?e.message:'تعذّر بدء الليلة.');}
  }
  function replay(){if(!session)return;setNames(session.game.players.map(p=>p.name));setTitle(session.title);setTimes(session.game.options);setDeck(session.game.deck);setSaved(session);show(null);}
  function setupDeck(){
    const lobby=initializeJarimah(config,{},data);
    lobby.players=names.map((name,i)=>({id:'seat-'+i,name}));lobby.deck=deck;
    return viewJarimah(lobby,{id:'host',host:true});
  }
  const privateStage=session&&['plans','actions','result','notes','votes','shot'].includes(session.stage);
  const open=!!session&&privateStage&&unlocked===seatKey(session);
  const until=session?.stage==='discussion'?session.game.deadline:session?.seatUntil,seconds=until?Math.max(0,Math.ceil((until-now)/1000)):null;
  return <section className="jr-shell jrs-shell">{opening&&session&&<GameOpening game="jarimah" title={session.title||config.title} onDone={()=>setOpening(false)}/>}<div className="jr-top"><button onClick={session?onExit:onBack}><ArrowRight size={17}/>{session?'كل الألعاب':'طريقة اللعب'}</button>{session&&<button onClick={()=>{setUnlocked('');location.hash='sessions';}}>سجل الألعاب</button>}<MysteryGameDifference game="jarimah"/></div>
  {!session?<><header className="jr-room-head"><div><span className="jr-label"><Smartphone size={16}/>جوال واحد</span><h1>{config.title}</h1><p>مرّروا الجوال بينكم. لكل لاعب بطاقة، ولكل ليلة سرّ.</p></div><MoonStar size={38}/></header>
    <div className="jr-layout"><form className="jr-panel" onSubmit={start}><span className="jr-eyebrow">تجهيز القرية</span><h2>مين بيلعب؟</h2>
      <p>اجتمعوا من ٣ إلى ١٠ لاعبين. الجوال يدير الليلة ويمكن لصاحبه اللعب معكم.</p>
      {saved&&<div className="jrs-resume"><b>{saved.title}</b><small>{labels[saved.stage]} · {arabicNumber(saved.game.players.length)} لاعبين</small><button type="button" className="jr-secondary" onClick={()=>show(saved)}>{saved.finished?'عرض نتيجة الجلسة':'استئناف الجلسة'}</button></div>}
      <label className="jrs-label">اسم الجلسة<input maxLength={80} value={title} placeholder={config.title+' · جوال واحد'} onChange={e=>setTitle(e.target.value)}/></label>
      <div className="jrs-names">{names.map((name,i)=><div key={i}><label className="jrs-label">اللاعب {arabicNumber(i+1)}<input value={name} required maxLength={32} autoComplete="off" placeholder="اكتب الاسم" onChange={e=>setNames(old=>old.map((n,j)=>i===j?e.target.value:n))}/></label><button type="button" disabled={names.length<=3} aria-label={'حذف اللاعب '+arabicNumber(i+1)} onClick={()=>{setNames(old=>old.filter((_,j)=>j!==i));setDeck(null);}}><Trash2 size={16}/></button></div>)}</div>
      <button type="button" className="jr-secondary" disabled={names.length>=10} onClick={()=>{setNames(v=>[...v,'']);setDeck(null);}}><Plus size={15}/>إضافة لاعب</button>
      <details className="jr-setup-timing"><summary>تعديل الوقت · تنتهي الحركة بمجرد تنفيذها</summary><div className="jr-time-fields">{timeFields.map(([key,label,max])=><label key={key}><span>{label}</span><div><input type="number" required min={15} max={max} value={times[key]} onChange={e=>setTimes({...times,[key]:Number(e.target.value)})}/><small>ثانية</small></div></label>)}</div></details>
      {error&&<p className="jr-error" role="alert">{error}</p>}<button type="submit" className="jr-primary" disabled={loading}><Play size={18}/>ابدأ الجولة ووزّع الأدوار</button></form>
      <aside className="jr-panel jr-story"><DeckEditor key={names.length} view={setupDeck()} apply={setDeck}/><span className="jr-eyebrow">طريقة اللعب</span>{[['١','تعرّف على شخصيتك','يأخذ كل لاعب الجوال ليقرأ بطاقته وحده. تُخفى البطاقة قبل تمرير الجهاز.'],['٢','نفّذ حركتك','عندما يظهر اسمك، نفّذ المطلوب. الفحص يكشف البطاقة؛ التبديل لا يكشفها. أخفِ الشاشة ثم مرّر الجوال.'],['٣','ناقشوا ثم صوّتوا','بعد انتهاء الأدوار يبدأ النقاش. يصوّت كل لاعب سرًا، وتنكشف كل البطاقات بعد اكتمال التصويت.']].map(([n,h,p])=><div key={n}><span>{n}</span><section><h3>{h}</h3><p>{p}</p></section></div>)}</aside>
    </div></>:<><header className="jr-room-head"><div><span className="jr-label"><Smartphone size={16}/>جوال واحد · {labels[session.stage]}</span><h1>{session.title}</h1></div>{seconds!==null&&<span className="jrs-clock"><Clock3 size={16}/>{arabicNumber(seconds)} ث</span>}</header>
    {privateStage&&<SharedSeatPanel key={seatKey(session)} session={session} open={!!open} reveal={reveal} conceal={()=>setUnlocked('')} commit={commit}/>}
    {session.stage==='discussion'&&<section className="jr-panel jrs-stage jrs-day"><Sun size={38}/><span className="jr-eyebrow">شاشة للجميع</span><h2>طلع الفجر، من تتهمون؟</h2><p>قولوا لبعض وش صار معكم في الليل. يمكن تكون بطاقتك النهائية غير اللي بدأت بها.</p><div className="jr-roster">{session.game.players.map(p=><span key={p.id}>{p.name}</span>)}</div><button className="jr-primary" onClick={()=>commit(beginVoting(session))}>أنهوا النقاش وافتحوا التصويت<ArrowLeft size={16}/></button></section>}
    {session.finished&&<section className="jr-panel jr-outcome"><WinnerStage title={winningTitle(session)?'فاز '+winningTitle(session):'لا فائز هذه الليلة'} subtitle={session.game.verdict} color={session.game.winner==='killers'?'#943c54':'#4f6c58'}/><JarimahEliminated players={viewJarimah(session.game,{id:'host',host:true}).players} names={session.game.names}/><div className="jr-outcome-list">{session.game.players.map(p=>{const v=session.game.votes[p.id];return <article key={p.id}><JarimahPortrait role={session.game.current[p.id]} variant="thumb"/><b>{p.name}{session.game.winners.includes(p.id)?' · فائز':''}</b><span>{session.game.names[session.game.original[p.id]]} ← {session.game.names[session.game.current[p.id]]}</span><small>{session.game.dead.includes(p.id)?'استُبعد':'نجا'} · {v?('صوّت لـ '+(session.game.players.find(x=>x.id===v)?.name||'لا يوجد قاتل')):'لم يصوّت'}</small></article>;})}</div><p>بطاقات الوسط · {session.game.center.map(r=>session.game.names[r]).join('، ')}</p><div className="jr-replay-panel"><div><h3>نفتح ملف ليلة جديدة؟</h3><p>نفس الرفقة، وبطاقات جديدة.</p></div><button className="jr-primary" onClick={quickReplay}><RefreshCw size={18}/>ابدأ ليلة جديدة</button><button className="jr-subtle" onClick={replay}>تعديل اللاعبين والتشكيلة</button></div></section>}</>}
  </section>;
}
