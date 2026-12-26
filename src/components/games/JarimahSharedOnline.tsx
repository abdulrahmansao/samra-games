'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Clock3,Eye,EyeOff,LockKeyhole,MoonStar,Play,Plus,RefreshCw,Smartphone,Sun,Trash2,Vote} from 'lucide-react';
import {arabicNumber,type GameProps} from '@/lib/types';
import {ApiFailure,clientRequestId,fetchJson,postJson} from '@/lib/client-api';
import type {SharedNightView} from '@/lib/shared-night-types';
import {initializeJarimah,viewJarimah} from '@/lib/jarimah-room';
import type {JarimahRole} from '@/lib/jarimah-roles';
import {Choices,DeckEditor} from './JarimahView';
import JarimahRoleBrief from './JarimahRoleBrief';
import {JarimahFindings,JarimahEliminated} from './JarimahMoments';
import {JarimahPortrait} from './JarimahPortrait';
import WinnerStage from '../WinnerStage';
import GameOpening from '../GameOpening';
import MysteryGameDifference from './MysteryGameDifference';
import {playGameCue,useStageSound,useStormScene,useMysteryNarration} from '@/hooks/use-game-audio';

type Times={nightTime:number;discussionTime:number;voteTime:number};
type Props=GameProps&{onBack:()=>void;initialTimes:Times;initialTitle:string;resumeId?:string};
const labels={plans:'توزيع البطاقات',actions:'حركات الليل',result:'نتيجة خاصة',notes:'رسائل الفجر',discussion:'نقاش القرية',votes:'تصويت سرّي',shot:'الفرصة الأخيرة',finished:'كشف الحقيقة'};
export default function JarimahSharedOnline({config,data,onBack,onExit,onComplete,initialTimes,initialTitle,resumeId}:Props){
  const [names,setNames]=useState(['','','']),[times,setTimes]=useState(initialTimes),[title,setTitle]=useState(initialTitle),[deck,setDeck]=useState<JarimahRole[]|null>(null);
  const [session,setSession]=useState<SharedNightView|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[opening,setOpening]=useState(false),[now,setNow]=useState(Date.now),[ballot,setBallot]=useState('');
  const lastTick=useRef(0);
  const busyRef=useRef(false),startId=useRef(clientRequestId()),latest=useRef<SharedNightView|null>(null),concealVersion=useRef(0);
  const key=resumeId?`samar-jarimah-${config.id}-v1--controlled--${resumeId}`:null;
  function accept(value:SharedNightView|null){latest.current=value;setSession(value);setBallot('');}
  async function refresh(target=latest.current?.key??key){if(!target)return;const result=await fetchJson<{session:SharedNightView}>('/api/shared-night?key='+encodeURIComponent(target));accept(result.session);}
  useEffect(()=>{if(!key)return;let alive=true;setBusy(true);void fetchJson<{session:SharedNightView}>('/api/shared-night?key='+encodeURIComponent(key)).then(result=>{if(alive)accept(result.session);}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setBusy(false);});return()=>{alive=false;};},[key]);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(timer);},[]);
  function conceal(){concealVersion.current++;const s=latest.current;if(s?.privateOpen)accept({...s,privateOpen:false,view:{...s.view,self:null}});}
  useEffect(()=>{const hide=()=>{if(document.hidden)conceal();};document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',conceal);return()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',conceal);};},[]);
  async function command(action:string,extra:Record<string,unknown>={}){
    const current=latest.current;if(!current||busyRef.current)return;busyRef.current=true;setBusy(true);setError('');
    if(!['open','choose'].includes(action))conceal();
    const requestConcealVersion=concealVersion.current;
    try{
      const result=await postJson<{session:SharedNightView}>('/api/shared-night',{action,key:current.key,revision:current.revision,mutationId:clientRequestId(),...extra});
      const next=result.session,canReveal=!document.hidden&&requestConcealVersion===concealVersion.current;
      // A late network reply must not reopen a card after the holder hid or left the screen.
      accept(next.privateOpen&&!canReveal?{...next,privateOpen:false,view:{...next.view,self:null}}:next);
      if(action==='open'&&next.privateOpen&&canReveal)playGameCue(next.stage==='actions'?'roleTurn':'cardTurn');
      if(action==='choose'&&next.privateOpen&&canReveal)playGameCue(next.view.self?.latestObservation?.kind==='scan'?'investigate':'roleReveal');
      if(next.finished&&!current.finished)onComplete?.(winner(next));
    }
    catch(e){setError(e instanceof Error?e.message:'تعذّر حفظ الحركة.');if(e instanceof ApiFailure&&e.status===409)await refresh(current.key).catch(()=>{});}
    finally{busyRef.current=false;setBusy(false);}
  }
  const until=session?.stage==='discussion'?session.view.deadline:session?.seatUntil;
  useEffect(()=>{if(session&&!session.finished&&until&&now>=until&&!busyRef.current&&now-lastTick.current>=5000){lastTick.current=now;void command('tick');}},[now,until,session?.revision]);
  async function start(e:React.FormEvent){
    e.preventDefault();if(busyRef.current)return;busyRef.current=true;setBusy(true);setError('');
    try{const result=await postJson<{session:SharedNightView}>('/api/shared-night',{action:'start',configId:config.id,names,times,title,deck,mutationId:startId.current});accept(result.session);setOpening(config.settings.introEnabled!==false);const id=result.session.key.split('--controlled--')[1];history.replaceState(history.state,'',location.pathname+location.search+'#game/'+config.id+'/shared/'+id);}
    catch(e){setError(e instanceof Error?e.message:'راجع خيارات الليلة.');}
    finally{busyRef.current=false;setBusy(false);}
  }
  function replay(){if(!session)return;setNames(session.view.players.map(p=>p.name));setTitle(session.title);setTimes(session.view.options);setDeck(session.view.deck);startId.current=clientRequestId();accept(null);history.replaceState(history.state,'',location.pathname+location.search+'#game/'+config.id);}
  function winner(s:SharedNightView){return s.view.winner==='village'?'أهل القرية':s.view.winner==='killers'?'فريق المجرمين':s.view.winner==='solo'?s.view.players.find(p=>s.view.winners?.includes(p.id))?.name||'المستفز':'';}
  const lobby=initializeJarimah(config,{},data);lobby.players=names.map((name,i)=>({id:'seat-'+i,name}));lobby.deck=deck;
  const view=session?.view,self=view?.self,who=session?view?.players[session.cursor]:null;
  useStormScene(!!session&&!session.finished);
  const narrationPhase=session?.finished?'finished':session?.stage==='discussion'?'discussion':session?.stage==='votes'?'vote':'';
  useMysteryNarration(session?[session.key,session.view.round,session.stage].join('/'):undefined,narrationPhase?'jarimah.narration.'+narrationPhase:'',!!narrationPhase&&!session?.privateOpen&&!opening);
  const resultAuthorized=session?.resultObservationId===self?.latestObservation?.id;
  return <section className="jr-shell jrs-shell">{opening&&session&&<GameOpening game="jarimah" title={session.title} onDone={()=>setOpening(false)}/>}<div className="jr-top"><button onClick={session?onExit:onBack}><ArrowRight size={17}/>{session?'كل الألعاب':'طريقة اللعب'}</button><button onClick={()=>{conceal();location.hash='sessions';}}>سجل الألعاب</button><MysteryGameDifference game="jarimah"/></div>
    {error&&<p className="jr-error" role="alert">{error}</p>}
    {!session?<><header className="jr-room-head"><div><span className="jr-label"><Smartphone size={16}/>جوال واحد</span><h1>{config.title}</h1><p>مرّروا الجوال بينكم. تُحفظ كل حركة في حسابك وتقدر تكملها لاحقًا.</p></div><MoonStar size={38}/></header>
      {key&&busy?<p role="status">نستعيد الليلة…</p>:<div className="jr-layout"><form className="jr-panel" onSubmit={start}><span className="jr-eyebrow">تجهيز القرية</span><h2>مين بيلعب؟</h2><p>من ٣ إلى ١٠ لاعبين. يمكن لصاحب الجوال اللعب معكم. تحتاجون اتصالًا بالإنترنت لحفظ الحركات.</p>
        <label className="jrs-label">اسم الجلسة<input maxLength={80} value={title} placeholder={config.title+' · جوال واحد'} onChange={e=>setTitle(e.target.value)}/></label>
        <div className="jrs-names">{names.map((name,i)=><div key={i}><label className="jrs-label">اللاعب {arabicNumber(i+1)}<input required maxLength={32} autoComplete="off" value={name} onChange={e=>setNames(old=>old.map((n,j)=>i===j?e.target.value:n))}/></label><button type="button" aria-label={'حذف اللاعب '+arabicNumber(i+1)} disabled={names.length<=3} onClick={()=>{setNames(old=>old.filter((_,j)=>j!==i));setDeck(null);}}><Trash2 size={16}/></button></div>)}</div>
        <button type="button" className="jr-secondary" disabled={names.length>=10} onClick={()=>{setNames(v=>[...v,'']);setDeck(null);}}><Plus size={15}/>إضافة لاعب</button>
        <details className="jr-setup-timing"><summary>تعديل أوقات الليلة</summary><div className="jr-time-fields">{([['nightTime','وقت البطاقة',120],['discussionTime','وقت النقاش',600],['voteTime','وقت كل صوت',180]] as const).map(([field,label,max])=><label key={field}><span>{label}</span><div><input type="number" min={15} max={max} required value={times[field]} onChange={e=>setTimes({...times,[field]:Number(e.target.value)})}/><small>ثانية</small></div></label>)}</div></details>
        <button className="jr-primary" disabled={busy}><Play size={18}/>{busy?'نجهّز الليلة…':'ابدأ الليلة ووزّع الأدوار'}</button></form><aside className="jr-panel jr-story"><DeckEditor key={names.length} view={viewJarimah(lobby,{id:'host',host:true})} apply={setDeck}/><h3>بطاقتك لك وحدك</h3><p>كل لاعب يفتح شاشته عندما يظهر اسمه، ثم يخفيها قبل تمرير الجوال. يبدأ النقاش بعد اكتمال الحركات، وتنكشف البطاقات بعد التصويت.</p></aside></div>}</>:<>
      <header className="jr-room-head"><div><span className="jr-label"><Smartphone size={16}/>جوال واحد · {labels[session.stage]}</span><h1>{session.title}</h1></div>{until&&<span className="jrs-clock"><Clock3 size={16}/>{arabicNumber(Math.max(0,Math.ceil((until-now)/1000)))} ث</span>}</header>
      {!session.finished&&session.stage!=='discussion'&&<section className={'jr-panel jrs-stage'+(session.privateOpen?' jrs-private-open':'')} aria-busy={busy}>
        {!session.privateOpen||!self?<div className="jrs-handoff"><div className="jrs-seal"><Smartphone size={35}/><LockKeyhole size={15}/></div><span className="jr-eyebrow">{labels[session.stage]}</span><h2>مرّر الجوال إلى {who?.name}</h2><p>وجّه الشاشة نحوك قبل فتحها، ولا تعكس الشاشة الخاصة على التلفزيون.</p><button className="jr-primary" disabled={busy} onClick={()=>void command('open')}><Eye size={17}/>أنا {who?.name}، افتح شاشتي</button></div>:<div className="jrs-secret-turn">
          <span className="jr-eyebrow"><LockKeyhole size={14}/>{who?.name} · شاشتك الخاصة</span>
          {session.stage==='plans'&&<><JarimahRoleBrief role={self.initial!} names={view!.names} label="شخصيتك عند بداية الليلة"/><p>احفظ شخصيتك. يرجع لك الجوال عندما يحين دور حركتك.</p><button className="jr-primary" disabled={busy} onClick={()=>void command('ack')}><EyeOff size={17}/>فهمت دوري، أخفِ البطاقة</button></>}
          {session.stage==='actions'&&<><JarimahRoleBrief role={self.copied??self.initial!} names={view!.names} copied={!!self.copied} activeTurn label="القدرة المتاحة لك الآن"/>{self.task?<fieldset disabled={busy} style={{border:0,padding:0,margin:0}}><Choices key={session.revision} view={{...view!,players:view!.players.filter(p=>p.id!==who?.id)}} pick={move=>void command('choose',{move})}/></fieldset>:<><JarimahFindings self={self} names={view!.names}/><button className="jr-primary" disabled={busy} onClick={()=>void command('continue')}>اطّلعت على النتيجة، أخفِ الشاشة</button></>}</>}
          {session.stage==='result'&&<><h2>نتيجتك أنت فقط</h2>{resultAuthorized?<JarimahFindings self={self} names={view!.names}/>:<p>اكتملت الحركة دون كشف بطاقة جديدة.</p>}{resultAuthorized&&self.latestObservation?.receivedRole&&<JarimahRoleBrief role={self.latestObservation.receivedRole} names={view!.names} label="هدف البطاقة التي أخذتها" showAction={false}/>}<button className="jr-primary" disabled={busy} onClick={()=>void command('continue')}><EyeOff size={17}/>اطّلعت عليها، أخفِ الشاشة وتابع</button></>}
          {(session.stage==='votes'||session.stage==='shot')&&<><Vote size={28}/><h2>{session.stage==='shot'?'من يخرج معك؟':'من تتهم؟'}</h2><label className="jrs-label">اختيارك الخاص<select value={ballot} onChange={e=>setBallot(e.target.value)}><option value="">اختر</option>{session.stage==='votes'&&<option value="none">لا يوجد قاتل</option>}{view!.players.filter(p=>session.stage!=='shot'||!p.dead&&p.id!==who?.id).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button className="jr-primary" disabled={busy||!ballot} onClick={()=>void command('vote',{target:ballot})}>ثبّت الاختيار وأخفه</button></>}
          <button className="jr-subtle jrs-lock" disabled={busy} onClick={()=>{conceal();void command('close');}}><EyeOff size={15}/>غطِّ الشاشة</button></div>}
      </section>}
      {session.stage==='discussion'&&<section className="jr-panel jrs-stage jrs-day"><Sun size={38}/><span className="jr-eyebrow">شاشة للجميع</span><h2>طلع الفجر، من تتهمون؟</h2><p>ناقشوا ما حدث. قد تختلف بطاقتك الأخيرة عن التي بدأت بها.</p><div className="jr-roster">{view!.players.map(p=><span key={p.id}>{p.name}</span>)}</div><button className="jr-primary" disabled={busy} onClick={()=>void command('voting')}>أنهوا النقاش وافتحوا التصويت</button></section>}
      {session.finished&&<section className="jr-panel jr-outcome"><WinnerStage title={winner(session)?'فاز '+winner(session):'لا فائز هذه الليلة'} subtitle={view!.verdict} color={view!.winner==='killers'?'#943c54':'#4f6c58'}/><JarimahEliminated players={view!.players} names={view!.names}/><div className="jr-outcome-list">{view!.players.map(p=><article key={p.id}><JarimahPortrait role={p.final!} variant="thumb"/><b>{p.name}{view!.winners?.includes(p.id)?' · فائز':''}</b><span>{view!.names[p.initial!]} ← {view!.names[p.final!]}</span><small>{p.dead?'استُبعد':'نجا'} · صوّت لـ {view!.players.find(v=>v.id===p.vote)?.name||'لا يوجد قاتل'}</small></article>)}</div><p>بطاقات الوسط · {view!.center?.map(r=>view!.names[r]).join('، ')}</p><button className="jr-primary" onClick={replay}><RefreshCw size={17}/>جهّز ليلة جديدة</button></section>}
    </>}
  </section>;
}
