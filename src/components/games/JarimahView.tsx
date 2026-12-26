'use client';
import WinnerStage from '../WinnerStage';
import {playGameCue,useStageSound,useStormScene,useMysteryNarration} from '@/hooks/use-game-audio';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,ArrowRight,Check,Clock3,Copy,Eye,EyeOff,Flag,HelpCircle,Home,Layers3,LockKeyhole,MoonStar,Play,RefreshCw,ScanEye,Share2,ShieldCheck,Sparkles,Sun,Timer,UsersRound,Vote} from 'lucide-react';
import {useRoom} from '@/lib/room-client';
import RoomInvite from '../RoomInvite';
import {JarimahPortrait} from './JarimahPortrait';
import JarimahRoleBrief from './JarimahRoleBrief';
import MysteryGameDifference from './MysteryGameDifference';
import {JarimahTurnStage,JarimahFindings,JarimahEliminated} from './JarimahMoments';
import {arabicNumber} from '@/lib/types';
import {JARIMAH_ROLES, roleCopies, type JarimahRole} from '@/lib/jarimah-roles';
import type {viewJarimah} from '@/lib/jarimah-room';
import './jarimah.css';

type View=ReturnType<typeof viewJarimah>;
type Props={code:string;onExit:()=>void};
const phaseTitle:Record<string,string>={lobby:'ردهة القرية',reveal:'توزيع البطاقات',night:'المدينة نائمة',discussion:'شروق الشمس',vote:'تصويت القرية',shot:'الفرصة الأخيرة',finished:'كشف الحقيقة'};
const choiceLabel={copy:'انسخ الدور',scan:'اكشف البطاقة',rob:'بدّل بطاقتي',swap:'بدّل البطاقتين',center:'بدّل مع الوسط'} as const;
const choiceDetails={
  copy:{title:'مَن ستنسخ شخصيته؟',hint:'تأخذ دور اللاعب، وتبقى بطاقته معه.',icon:Copy},
  scan:{title:'اكشف دليلًا من الليلة',hint:'افحص لاعبًا واحدًا، أو بطاقتين مختلفتين من الوسط.',icon:ScanEye},
  rob:{title:'مع من تبدّل بطاقتك؟',hint:'اختر لاعبًا. تتبدل بطاقتاكما دون كشفهما، وتستنتج دورك الجديد وقت النقاش.',icon:ArrowLeftRight},
  swap:{title:'غيّر مجرى الليلة',hint:'بدّل بطاقتي لاعبين آخرين. لا تُكشف لك هويتا البطاقتين.',icon:ArrowLeftRight},
  center:{title:'اختر بطاقة بديلة',hint:'ستأخذ بطاقة من الوسط دون كشفها. تحدد بطاقتك الأخيرة فريقك.',icon:Layers3},
} as const;
export function Choices({view,pick,busy=false}:{view:View;pick:(payload:Record<string,unknown>)=>void;busy?:boolean}){
  const [a,setA]=useState(''),[b,setB]=useState(''),[centers,setCenters]=useState<number[]>([]),[mode,setMode]=useState<'player'|'center'>('player');
  const self=view.self!;
  const task=self.task;
  const people=view.players.filter(p=>p.id!==a);
  if(!task)return null;
  function toggleCenter(i:number){
    setCenters(old=>old.includes(i)?old.filter(n=>n!==i):(task==='scan'?[...old.slice(-1),i]:[i]));
  }
  const centerTask=task==='center'||(task==='scan'&&mode==='center');
  let valid=centerTask?centers.length===(task==='scan'?2:1):!!a;
  if(task==='swap')valid=!!a&&!!b&&a!==b;
  function submit(){if(centerTask)pick(task==='scan'?{centers}:{center:centers[0]});else pick(task==='swap'?{target:a,second:b}:{target:a});}
  const detail=choiceDetails[task],ChoiceIcon=detail.icon;
  const selectedPeople=[a,...(task==='swap'?[b]:[])].filter(Boolean).map(id=>view.players.find(p=>p.id===id)?.name).filter(Boolean);
  const summary=centerTask?(centers.length?'بطاقات الوسط: '+centers.map(i=>arabicNumber(i+1)).join('، '):task==='scan'?'اختر بطاقتين من الوسط':'اختر بطاقة واحدة'):selectedPeople.length?selectedPeople.join(' ↔ '):task==='swap'?'اختر لاعبين مختلفين':'اختر لاعبًا من البطاقات';
  return <section className={'jr-choices jr-action-'+task} aria-label="تنفيذ حركتك السرية"><header className="jr-action-heading"><span><ChoiceIcon size={24}/></span><div><small><LockKeyhole size={12}/>حركتك السرية</small><h3>{detail.title}</h3></div></header><p className="jr-action-hint">{detail.hint}</p>
    {task==='scan'&&<div className="jr-mode" aria-label="طريقة الفحص">{(['player','center'] as const).map(m=><button key={m} type="button" disabled={busy} aria-pressed={mode===m} className={mode===m?'on':''} onClick={()=>setMode(m)}>{m==='player'?<UsersRound size={16}/>:<Layers3 size={16}/>} {m==='player'?'بطاقة لاعب':'بطاقتان من الوسط'}</button>)}</div>}
    {centerTask?<div className="jr-center jr-center-deck">{[0,1,2].map(i=><button key={i} type="button" disabled={busy} className={centers.includes(i)?'selected':''} aria-pressed={centers.includes(i)} aria-label={'بطاقة الوسط '+arabicNumber(i+1)} onClick={()=>toggleCenter(i)}><span className="jr-card-corner">{arabicNumber(i+1)}</span><span className="jr-card-sigil"><MoonStar size={34}/><i/><i/></span><strong>بطاقة {arabicNumber(i+1)}</strong><span className="jr-card-check">{centers.includes(i)?<Check size={16}/>:<LockKeyhole size={13}/>}</span></button>)}</div>:
      <><span className="jr-eyebrow">{task==='swap'?'اللاعب الأول':'اختر اللاعب'}</span><div className="jr-choice-people" role="group" aria-label="اختيار اللاعب">{view.players.map(player=><button type="button" key={player.id} aria-pressed={a===player.id} disabled={busy} onClick={()=>{setA(player.id);if(b===player.id)setB('');}}><UsersRound size={17}/><span>{player.name}</span>{a===player.id&&<Check size={15}/>}</button>)}</div>
      {task==='swap'&&<><span className="jr-eyebrow">اللاعب الثاني</span><div className="jr-choice-people" role="group" aria-label="اختيار اللاعب الثاني">{people.map(player=><button type="button" key={player.id} aria-pressed={b===player.id} disabled={busy||!a} onClick={()=>setB(player.id)}><UsersRound size={17}/><span>{player.name}</span>{b===player.id&&<Check size={15}/>}</button>)}</div></>}</>}
    <div className="jr-action-footer"><p className="jr-choice-summary" aria-live="polite">{summary}</p><button className="jr-primary" disabled={busy||!valid} onClick={submit}>{busy?'جارٍ تنفيذ الحركة…':choiceLabel[task]}<Check size={17}/></button>
    {task!=='center'&&task!=='copy'&&<button className="jr-subtle" disabled={busy} onClick={()=>pick({skip:true})}>أتجاوز هذه الحركة</button>}</div></section>;
}
export function DeckEditor({view,apply}:{view:View;apply:(deck:JarimahRole[]|null)=>void}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState<JarimahRole[]>(view.deck);
 const count=Math.max(view.players.length,3)+3;
 function adjust(r:JarimahRole,delta:number){setDraft(prev=>{const a=[...prev];if(delta>0)a.push(r);else a.splice(a.indexOf(r),1);return a;});}
 return <div className="jr-deck"><h3><Layers3 size={16}/>تشكيلة البطاقات</h3><p>{view.autoDeck?'تلقائية وفق عدد اللاعبين':'اختارها المضيف'} · ثلاث بطاقات تبقى في الوسط.</p><div className="jr-pills">{view.deck.map((id,i)=><span key={id+i}>{view.names[id]}</span>)}</div>
 <button className="jr-secondary" onClick={()=>{setDraft([...view.deck]);setOpen(!open);}}>{open?'إغلاق':'تعديل التشكيلة'}</button>
 {open&&<div className="jr-editor"><span>اختر {arabicNumber(count)} بطاقة · المحدد {arabicNumber(draft.length)}</span>{JARIMAH_ROLES.map(r=>{const n=draft.filter(x=>x===r.id).length;return <div key={r.id}><b className="jr-editor-role"><JarimahPortrait role={r.id} variant="thumb"/>{view.names[r.id]}</b><button aria-label={'تقليل '+view.names[r.id]} disabled={!n} onClick={()=>adjust(r.id,-1)}>−</button><span>{arabicNumber(n)}</span><button aria-label={'زيادة '+view.names[r.id]} disabled={n>=roleCopies(r.id)||draft.length>=13} onClick={()=>adjust(r.id,1)}>+</button></div>;})}<button className="jr-primary" disabled={draft.length!==count||!draft.includes('wolf')} onClick={()=>{apply(draft);setOpen(false);}}>اعتماد التشكيلة</button><button className="jr-subtle" onClick={()=>{apply(null);setOpen(false);}}>العودة إلى التوزيع التلقائي</button></div>}</div>;
}
export default function JarimahView({code,onExit}:Props){
 const {room,loading,error,act,refresh,busy}=useRoom(code);
 const view=room?.kind==='jarimah'&&room.code===code?room.view as View:null;
 useStormScene(!!view&&view.phase!=='lobby'&&view.phase!=='finished');
 const narration=view&&view.phase!=='lobby'?(view.phase==='night'?(view.step?'jarimah.narration.'+view.step:''):'jarimah.narration.'+view.phase):'';
 useMysteryNarration(view?[code,view.round,view.phase,view.nightStep].join('/'):undefined,narration,!!room?.host&&!!narration);
 const [now,setNow]=useState(Date.now),[message,setMessage]=useState(''),[openKey,setOpenKey]=useState(''),[target,setTarget]=useState(''),[copyText,setCopyText]=useState(''),[guide,setGuide]=useState(false);
 const auto=useRef(''),lastDiscovery=useRef('');const discovery=useRef<HTMLDivElement>(null);const stage=view?`${code}/${room?.playerId}/${view.round}/${view.phase}/${view.nightStep}`:'';
 const privateKey=view?`${code}/${room?.playerId}/${view.round}`:'';
 useStageSound(view&&openKey===privateKey?`${privateKey}/${view.self?.latestObservation?.id??'none'}`:undefined,view?.self?.latestObservation?.kind==='rob'||view?.self?.latestObservation?.kind==='copy'?'roleSwap':'roleReveal');
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(timer);},[]);
 useEffect(()=>{setTarget('');setMessage('');},[stage]);
 useEffect(()=>setOpenKey(''),[privateKey]);
 useEffect(()=>{
   const id=view?.self?.latestObservation?.id;
   if(!id||openKey!==privateKey||document.hidden||lastDiscovery.current===privateKey+'/'+id)return;
   lastDiscovery.current=privateKey+'/'+id;
   discovery.current?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
 },[view?.self?.latestObservation?.id,openKey,privateKey]);
 useEffect(()=>{const conceal=()=>{setOpenKey('');if(!document.hidden)void refresh();};document.addEventListener('visibilitychange',conceal);window.addEventListener('pagehide',conceal);return()=>{document.removeEventListener('visibilitychange',conceal);window.removeEventListener('pagehide',conceal);};},[refresh]);
 const move=useCallback(async(action:string,payload:Record<string,unknown>={})=>{
   if(!view||busy)return;setMessage('');
   try{await act(action,{phase:view.phase,round:view.round,nightStep:view.nightStep,...payload});}
   catch(e){setMessage(e instanceof Error?e.message:'تعذّرت الحركة.');}
 },[view,act,busy]);
 const seconds=view?.deadline?Math.max(0,Math.ceil((view.deadline-now)/1000)):null;
 useEffect(()=>{if(!view?.deadline||seconds!==0||!room?.host||busy)return;const id=stage+view.deadline;if(auto.current===id)return;auto.current=id;void move('advance');},[room?.host,seconds,view?.deadline,stage,busy,move]);
 async function share(link:boolean){
   const value=link?window.location.origin+window.location.pathname+'#join/'+code:code;
   try{if(link&&navigator.share){await navigator.share({title:view?.title,text:'ادخل غرفة لغز منتصف الليل',url:value});return;}await navigator.clipboard.writeText(value);setMessage(link?'نُسخ رابط الغرفة.':'نُسخ الرمز.');}
   catch(e){if(e instanceof Error&&e.name==='AbortError')return;setCopyText(value);}
 }
 if(!view||!room||error)return <div className="jr-shell jr-wait"><MoonStar size={32}/><h2>{loading?'نفتح ملف الليلة…':'العودة إلى الغرفة'}</h2><p>{error||'جارٍ تحميل الليلة المحفوظة.'}</p><button className="jr-secondary" onClick={()=>void refresh()}><RefreshCw size={16}/>تحديث</button><button className="jr-subtle" onClick={onExit}>جلساتي</button></div>;
 const {phase,self,names}=view,host=room.host,secret=openKey===privateKey;
  const role=self?.copied??self?.initial;const mine=room.playerId;
 const learnedRole=self?.lastKnownRole;
 const ownTurn=phase==='night'&&!!(self?.task||self?.awaitingNightAck);
 const canFinish=phase==='reveal'?view.acknowledged===view.players.length||seconds===0:phase==='vote'?view.ballots===view.players.length||seconds===0:phase==='shot'?seconds===0:true;
 const taskView={...view,players:view.players.filter(p=>p.id!==mine)};
 const winnerLabel=view.winner==='village'?'فازت القرية':view.winner==='killers'?'فاز فريق المجرمين':view.winner==='solo'?'انتصار مستقل':'لا فائز هذه الليلة';
 return <section className="jr-shell"><div className="jr-top"><button onClick={onExit}><ArrowRight size={17}/>جلساتي</button><button onClick={()=>setGuide(!guide)}><HelpCircle size={17}/>قواعد الليلة</button><MysteryGameDifference game="jarimah"/></div>
 <header className="jr-room-head"><div><span className="jr-label"><MoonStar size={15}/>{host?'شاشة المضيف':'شاشة اللاعب'} · {phaseTitle[phase]}</span><h1>{view.title}</h1></div><button className="jr-code" onClick={()=>share(false)} aria-label="نسخ رمز الغرفة"><small>رمز الغرفة</small><b dir="ltr">{code}</b><Copy size={14}/></button></header>
 {guide&&<div className="jr-panel jr-rules"><h3>القواعد</h3><p>نفّذ قدرة بطاقتك الأولى، ثم ناقش وصوّت وفق ما تظن أنه صار إليك. أعلى التعادل بصوتين فأكثر يستبعد المتعادلين. إذا توزّع صوت على كل لاعب ينجو الجميع. في ألعاب سمرة، إذا ساوى خيار «لا يوجد مجرم» أعلى أصوات اللاعبين أو تجاوزها، ينجو الجميع أيضًا. من يُستبعد وبطاقته «{names.tanner}» ينتصر وحده، و«{names.hunter}» يختار من يخرج معه.</p><p>إن بقيت كل بطاقات المجرمين في الوسط يفوز أهل القرية إذا لم يستبعدوا أحدًا. وجود «{names.minion}» يتيح له فوزًا مستقلًا باستبعاد قروي ونجاته.</p></div>}
 {message&&<p className="jr-note" role="status">{message}</p>}
 {phase==='lobby'?<div className="jr-layout"><section className="jr-panel"><div className="jr-section-title"><UsersRound/><h2>الموجودون في القرية</h2><b>{arabicNumber(view.players.length)} / ١٠</b></div><p>{view.players.length<3?`نحتاج ${arabicNumber(3-view.players.length)} لاعبين آخرين على الأقل.`:'اكتمل الحد الأدنى. يبدأ المضيف عندما يجهز الجميع.'}</p><div className="jr-roster">{view.players.map(p=><span key={p.id}>{p.name}{p.id===mine?' · أنت':''}</span>)}</div>{host?<RoomInvite code={code}/>:<button className="jr-secondary" onClick={()=>share(true)}><Share2 size={17}/>مشاركة رابط الانضمام</button>}{copyText&&<input aria-label="الرابط للنسخ" className="jr-copy" readOnly value={copyText} onFocus={e=>e.currentTarget.select()}/>}</section><section className="jr-panel">{host?<><div className="jr-ready-start"><span className="jr-ready-state"><ShieldCheck size={16}/>{view.players.length>=3?'القرية جاهزة':'بانتظار اكتمال اللاعبين'}</span><h2>ابدأوا ليلة جديدة</h2><p>التشكيلة جاهزة تلقائيًا. تبدأ البطاقات بلمسة، ثم تصل لكل لاعب على جواله.</p><button className="jr-primary" disabled={busy||view.players.length<3||(view.deck.length!==view.players.length+3)} onClick={()=>move('start')}><Play size={19}/>ابدأ الجولة ووزّع الأدوار</button></div><DeckEditor view={view} apply={deck=>void move('setDeck',{deck})}/></>:<><h2>مقعدك محفوظ</h2><p>ستصل بطاقتك هنا عند بدء الليلة. أبقِ هاتفك معك حتى لا يطّلع أحد على دورك.</p><div className="jr-pills">{view.deck.map((r,i)=><span key={i}>{names[r]}</span>)}</div></>}</section></div>:
 phase==='finished'?<section className="jr-panel jr-outcome"><WinnerStage title={winnerLabel} subtitle={view.verdict} color={view.winner==='killers'?'#943c54':'#4f6c58'}/><div className="jr-roster">{view.players.filter(p=>view.winners?.includes(p.id)).map(p=><span key={p.id}>{p.name}</span>)}</div><JarimahEliminated players={view.players} names={names}/><div className="jr-outcome-list">{view.players.map(p=><article key={p.id}><b className="jr-outcome-person">{p.final&&<JarimahPortrait role={p.final} variant="thumb"/>}{p.name}</b><span>{p.initial&&names[p.initial]} ← {p.final&&names[p.final]}</span><small>{p.dead?'استُبعد':'نجا'} · {arabicNumber(view.counts?.[p.id]||0)} صوت</small></article>)}</div><p>بطاقات الوسط: {view.center?.map(r=>names[r]).join('، ')}</p>{host&&<div className="jr-replay-panel"><div><h3>نفتح ملف ليلة جديدة؟</h3><p>نفس الرفقة، وبطاقات تتوزّع من جديد.</p></div><button className="jr-primary" disabled={busy} onClick={()=>move('playAgain')}><RefreshCw size={18}/>ليلة جديدة بنفس اللاعبين</button><button className="jr-subtle" disabled={busy} onClick={()=>move('restart')}>تعديل اللاعبين والتشكيلة</button></div>}</section>:
 <div className={"jr-layout jr-active-layout"+(ownTurn?" own-turn":"")}><section className={'jr-panel jr-stage '+phase}><div className="jr-section-title">{phase==='night'?<MoonStar/>:phase==='discussion'?<Sun/>:phase==='vote'?<Vote/>:<LockKeyhole/>}<h2>{phaseTitle[phase]}</h2>{seconds!==null&&<span className="jr-timer"><Clock3 size={14}/>{arabicNumber(seconds)} ث</span>}</div>
 {phase==='reveal'&&<p>اكشف بطاقتك بعيدًا عن بقية اللاعبين، ثم أكّد الاستلام. المضيف يتابع اكتمال التوزيع.</p>}
 {phase==='night'&&<JarimahTurnStage step={view.step} names={names} personal={ownTurn}/>}
 {phase==='discussion'&&<p>أشرقت الشمس. ناقشوا التحركات وما رأيتموه، وتذكّروا أن البطاقة النهائية هي التي تحدد فريقك.</p>}
 {phase==='vote'&&<><p>يصوّت كل لاعب مرة واحدة على مشتبه به أو «لا يوجد مجرم». تظل الأصوات سرية حتى إعلان النتيجة.</p><strong>{arabicNumber(view.ballots)} من {arabicNumber(view.players.length)} أصوات مسجلة</strong></>}
 {phase==='shot'&&<><JarimahEliminated players={view.players} names={names}/><p>استُبعد «{names.hunter}». لديه فرصة أخيرة لاختيار لاعب يخرج معه. عند انقضاء المهلة يُستخدم هدف تصويته إن كان صالحًا.</p></>}
 {host?<div className="jr-host-actions">{phase==='reveal'&&<p>كشف {arabicNumber(view.acknowledged)} من {arabicNumber(view.players.length)} لاعبين بطاقاتهم.</p>}<button className="jr-primary" disabled={busy||!canFinish} onClick={()=>move('advance')}>{phase==='night'?'أغلق نافذة الدور وتابع':phase==='discussion'?'افتح التصويت':phase==='vote'?'اعتمد الأصوات':phase==='reveal'?'ابدأ الليل':'احسم الاختيار'}</button><button className="jr-secondary" disabled={busy} onClick={()=>move('extend')}><Timer size={16}/>أضف ٣٠ ثانية</button>{phase==='night'&&<small>تنتقل الليلة تلقائيًا بعد تنفيذ أصحاب الدور حركتهم. يمكنك إغلاق الدور يدويًا عند الحاجة.</small>}</div>:
 phase==='vote'&&self&&!self.voted?<div className="jr-ballot"><label>صوّت على<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">اختر</option><option value="none">لا يوجد مجرم</option>{view.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button className="jr-primary" disabled={busy||!target||seconds===0} onClick={()=>move('vote',{target})}>ثبّت صوتي</button></div>:
 phase==='vote'&&self?.voted?<p className="jr-confirm"><Check size={16}/>صوتك مثبت.</p>:
 phase==='shot'&&self?.shot?<div className="jr-ballot"><label>اختيارك الأخير<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">اختر لاعبًا</option>{view.players.filter(p=>!p.dead&&p.id!==mine).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button className="jr-primary" disabled={busy||!target||seconds===0} onClick={()=>move('shoot',{target})}>اعتمد الاختيار</button></div>:null}</section>
 <aside className="jr-panel jr-private">{host?<><EyeOff size={26}/><h2>شاشة عامة آمنة</h2><p>يعرض المضيف توقيت المراحل من دون كشف هويات اللاعبين أو نتائج التحقيقات.</p><div className="jr-roster">{view.players.map(p=><span key={p.id}>{p.name}</span>)}</div></>:<><LockKeyhole size={25}/><h2>ملفك الخاص</h2><p>افتحه وحدك ثم أغلقه قبل عرض الهاتف.</p><button className="jr-secondary" onClick={()=>{if(!secret)playGameCue('cardTurn');setOpenKey(secret?'':privateKey);}}>{secret?<EyeOff size={15}/>:<Eye size={15}/>} {secret?'إخفاء بطاقتي':'اكشف بطاقتي'}</button>
 {ownTurn&&<div className="jr-own-turn"><Sparkles size={19}/><strong>{secret?'دورك الآن. نفّذ المطلوب في ملفك أدناه.':'دورك الآن. اكشف بطاقتك لتنفّذ حركتك.'}</strong></div>}
 {!secret&&self?.latestObservation&&<div className="jr-result-ready"><Sparkles size={21}/><div><strong>نتيجة حركتك جاهزة</strong><span>معلومة سرية لك وحدك، افتحها قبل أن تكمل.</span></div><button className="jr-secondary" onClick={()=>{playGameCue('cardTurn');setOpenKey(privateKey);}}><Eye size={15}/>عرض النتيجة</button></div>}
 {secret&&self&&role&&<div className="jr-secret">
   <div className="jr-findings-anchor" ref={discovery}><JarimahFindings self={self} names={names}/></div>
   {phase==='reveal'||ownTurn?<JarimahRoleBrief key={role+'/'+ownTurn} role={role} names={names} copied={!!self.copied} activeTurn={ownTurn} label={self.copied?'قدرتك الليلية بعد النسخ':'دورك عند بداية الليلة'}/>:
   learnedRole?<><JarimahRoleBrief role={learnedRole} names={names} label={self.knownRoleSource==='initial'?'بطاقتك عند بداية الليلة':'آخر بطاقة اطّلعت عليها'} showAction={false}/><p className="jr-private-status">هذه آخر بطاقة عرفتَها. التبديلات اللاحقة قد تغيّر بطاقتك دون أن تعلم.</p></>:
   self.latestObservation?.kind!=='rob'?<div className="jr-unknown-card"><LockKeyhole size={30}/><h3>بطاقتك الجديدة مخفية</h3><p>تم التبديل دون كشف البطاقة. استمع لمعلومات اللاعبين وقت النقاش.</p></div>:null}
   {phase==='reveal'&&!self.ack&&<div className="jr-private-actions"><p>احفظ دورك. وقت حركتك ستظهر لك تعليمات واضحة وزر التنفيذ.</p><button className="jr-primary" disabled={busy||seconds===0} onClick={()=>{setOpenKey('');void move('ack');}}><Check size={17}/>فهمت دوري، أخفِ البطاقة</button></div>}
   {self.task&&phase==='night'&&seconds!==0&&<Choices key={stage} view={taskView} busy={busy} pick={payload=>{void move('choose',payload);}}/>}
   {phase==='night'&&self.awaitingNightAck&&<button className="jr-primary" disabled={busy||seconds===0} onClick={()=>move('nightAck')}><Check size={17}/>اطّلعت على المعلومة، أكملوا الليلة</button>}
   {!ownTurn&&phase!=='reveal'&&<details className="jr-prior-role"><summary>تذكير بدوري وقدرتي عند البداية</summary><JarimahRoleBrief role={role} names={names} copied={!!self.copied} label="القدرة التي بدأت بها الليلة"/></details>}
 </div>}
 {phase==='reveal'&&self?.ack&&<p className="jr-confirm"><Check size={15}/>تم تأكيد بطاقتك.</p>}{phase==='night'&&self?.task&&!secret&&<p className="jr-confirm">لديك حركة الآن. افتح ملفك الخاص.</p>}</>}</aside></div>}</section>;
}
