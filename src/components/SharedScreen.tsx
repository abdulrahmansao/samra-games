'use client';
import {useEffect,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react';
import {Cast,Expand,Home,LockKeyhole,Radio,RefreshCw,Shuffle,SlidersHorizontal,X} from 'lucide-react';
import {ApiFailure,fetchJson,postJson} from '@/lib/client-api';
import {sessionPath,validSessionCode} from '@/lib/session-links';
import type {PublicScreen} from '@/lib/screen-types';
import LettersBoard from './games/LettersBoard';
import HiveBoard from './games/HiveBoard';
import WinnerStage from './WinnerStage';
import ScreenCodeEntry from './ScreenCodeEntry';
import ScreenQuizBoard from './ScreenQuizBoard';
import './screen.css';
import './screen-appearance.css';
import ScreenAppearance from './ScreenAppearance';
import {defaultScreenPreferences,screenPreferences,type ScreenPreferences} from '@/lib/screen-preferences';

/** Poll from request start, with slower idle rooms and backoff on transient failures. */
export function screenPollDelay(phase:string,elapsed:number,failures=0){
  const interval=failures?Math.min(12000,1500*2**(failures-1)):phase==='finished'?4000:phase==='lobby'?1800:['question','steal','playing','drawing'].includes(phase)?750:1100;
  return Math.max(180,interval-elapsed);
}
export default function SharedScreen({code,onSessionChange}:{code:string;onSessionChange?:(nextCode:string)=>void}){
  const [view,setView]=useState<PublicScreen|null>(null),[error,setError]=useState(''),[pairCode,setPairCode]=useState(''),[pairRequired,setPairRequired]=useState(false),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[clock,setClock]=useState(Date.now()),[offset,setOffset]=useState(0);
  const [appearance,setAppearance]=useState(false),[prefs,setPrefs]=useState<ScreenPreferences>(defaultScreenPreferences);
  const appearanceButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{try{setPrefs(screenPreferences(JSON.parse(localStorage.getItem('samra-screen-display-v1')||'null')));}catch{}},[]);
  useEffect(()=>{if(appearance)document.querySelector<HTMLButtonElement>('.screen-appearance button')?.focus();},[appearance]);
  function changeAppearance(value:ScreenPreferences){setPrefs(value);try{localStorage.setItem('samra-screen-display-v1',JSON.stringify(value));}catch{}}
  function closeAppearance(){setAppearance(false);appearanceButton.current?.focus();}
  const [menu,setMenu]=useState(false),[nextCode,setNextCode]=useState('');
  const handoff=useRef<{code:string;promise:Promise<unknown>}|null>(null),menuPanel=useRef<HTMLDivElement>(null),switchButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    let stopped=false,blocked=false,inFlight=false,failures=0,timer:ReturnType<typeof setTimeout>|undefined;
    let snapshot:PublicScreen|null=null,request:AbortController|null=null;
    setView(previous=>previous?.code===code?previous:null);setPairRequired(false);setPairCode('');setError('');setMenu(false);
    const fragment=/^#pair=(\d{8})$/.exec(window.location.hash);
    if(window.location.hash.startsWith('#pair='))window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
    if(fragment){
      // Consume the short-lived capability before any poll; never keep it in history or storage.
      setBusy(true);handoff.current={code,promise:postJson('/api/screen',{op:'pair',code,pairCode:fragment[1]})};
    }
    const tick=async()=>{
      if(stopped||blocked||inFlight||document.hidden)return;
      clearTimeout(timer);inFlight=true;request=new AbortController();const began=Date.now();
      try{
        const headers:Record<string,string>={};if(snapshot?.pollTag)headers['If-None-Match']=snapshot.pollTag;
        const incoming=await fetchJson<PublicScreen>('/api/screen?code='+encodeURIComponent(code),{headers,signal:request.signal},true);
        if(stopped||request.signal.aborted)return;
        if(incoming){snapshot=incoming;setView(incoming);setOffset(incoming.serverNow-(began+Date.now())/2);}
        failures=0;setPairRequired(false);setError('');
      }catch(e){
        if(stopped||request.signal.aborted)return;
        failures++;setError(e instanceof Error?e.message:'تعذّر تحديث الشاشة.');
        if(e instanceof ApiFailure&&[401,403,404,410].includes(e.status)){blocked=true;setView(null);setPairRequired(e.status===401||e.status===403);}
      }finally{
        inFlight=false;
        if(!stopped&&!blocked&&!document.hidden)timer=setTimeout(tick,screenPollDelay(snapshot?.phase??'',Date.now()-began,failures));
      }
    };
    const setup=async()=>{
      if(handoff.current?.code===code){
        try{await handoff.current.promise;}catch(e){if(!stopped){handoff.current=null;blocked=true;setPairRequired(true);setError(e instanceof Error?e.message:'انتهى رمز الربط. اطلب رمزًا جديدًا من المضيف.');setBusy(false);}return;}
        if(stopped)return;handoff.current=null;setBusy(false);
      }
      if(!stopped)void tick();
    };
    const resume=()=>{if(!handoff.current)void tick();};
    const visibility=()=>{if(document.hidden){clearTimeout(timer);request?.abort();}else resume();};
    window.addEventListener('focus',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',visibility);
    void setup();return()=>{stopped=true;clearTimeout(timer);request?.abort();window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',visibility);};
  },[code,reload]);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    if(menu)menuPanel.current?.querySelector('input')?.focus();
    const remote=(event:globalThis.KeyboardEvent)=>{
      if(event.defaultPrevented)return;
      if(event.key==='ArrowUp'&&(event.target as Element)?.closest?.('form')&&!(event.target as Element).closest('.screen-code-entry')){
        event.preventDefault();(event.target as Element).closest('form')?.querySelector<HTMLButtonElement>('.screen-keypad button:last-child')?.focus();return;
      }
      if(['Escape','BrowserBack','GoBack'].includes(event.key)||event.keyCode===10009){event.preventDefault();if(appearance){closeAppearance();return;}setMenu(open=>!open);if(menu)switchButton.current?.focus();}
      if(!menu&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&!(event.target as Element)?.closest?.('input')){
        const buttons=Array.from(document.querySelectorAll<HTMLElement>(appearance?'.screen-appearance button':'.screen-toolbar button,.screen-toolbar a'));
        const index=buttons.indexOf(document.activeElement as HTMLElement),step=event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1;
        event.preventDefault();buttons[index<0?0:(index+step+buttons.length)%buttons.length]?.focus();
      }
    };
    document.addEventListener('keydown',remote);return()=>document.removeEventListener('keydown',remote);
  },[menu,appearance]);
  function closeMenu(){setMenu(false);switchButton.current?.focus();}
  function menuKeys(event:KeyboardEvent<HTMLDivElement>){
    if(event.key==='Tab'){
      const nodes=Array.from(menuPanel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input,a[href]')??[]),first=nodes[0],last=nodes.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    }
    if(['ArrowLeft','ArrowRight'].includes(event.key)&&(event.target as Element).closest('.screen-menu-actions')){
      event.preventDefault();const nodes=Array.from(menuPanel.current?.querySelectorAll<HTMLElement>('.screen-menu-actions button,.screen-menu-actions a')??[]),index=nodes.indexOf(event.target as HTMLElement);nodes[(index+1)%nodes.length]?.focus();
    }
  }
  function switchSession(event:React.FormEvent){event.preventDefault();try{const next=validSessionCode(nextCode);if(next===code){setReload(value=>value+1);closeMenu();return;}if(onSessionChange)onSessionChange(next);else window.location.assign(sessionPath(next,'screen'));}catch{setError('أدخل رقم الجلسة المكوّن من ٦ أرقام.');}}
  async function pair(event:React.FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{await postJson('/api/screen',{op:'pair',code,pairCode});setPairCode('');setReload(v=>v+1);}catch(e){setError(e instanceof Error?e.message:'تعذّر ربط الشاشة.');}finally{setBusy(false);}}
  async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen?.();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else setError('استخدم وضع العرض الكامل من متصفح الشاشة.');}catch{setError('يمكنك تكبير الصفحة من إعدادات متصفح الشاشة.');}}
  const controls=<nav className="screen-toolbar" aria-label="أدوات شاشة العرض"><button ref={appearanceButton} type="button" aria-expanded={appearance} aria-label="تخصيص العرض" onClick={()=>{setAppearance(v=>!v);setMenu(false);}}><SlidersHorizontal size={18}/><span>تخصيص العرض</span></button><button ref={switchButton} type="button" onClick={()=>{setNextCode('');setAppearance(false);setMenu(true);}}><Shuffle size={18}/><span>تبديل الجلسة</span></button><button type="button" aria-label="عرض بملء الشاشة" onClick={()=>void fullscreen()}><Expand size={20}/></button><a href="/" aria-label="الخروج إلى الرئيسية"><Home size={19}/><span>خروج</span></a></nav>;
  const menuContent=menu&&<div className="screen-menu-backdrop" onClick={e=>{if(e.target===e.currentTarget)closeMenu();}}><div ref={menuPanel} className="screen-session-menu" role="dialog" aria-modal="true" aria-labelledby="screen-session-menu-title" onKeyDown={menuKeys}><button type="button" className="screen-menu-close" aria-label="إغلاق تبديل الجلسة" onClick={closeMenu}><X size={23}/></button><span className="screen-kicker"><Cast size={18}/> شاشة اللمّة</span><h2 id="screen-session-menu-title">نغيّر الجلسة؟</h2><form onSubmit={switchSession}><ScreenCodeEntry label="رقم الجلسة" value={nextCode} onChange={setNextCode}/><div className="screen-menu-actions"><button className="button primary" disabled={nextCode.length!==6}>فتح الجلسة</button><button type="button" className="button" onClick={closeMenu}>العودة للعرض</button><a href="/">الرئيسية</a></div></form><small>استخدم الأرقام أو الأسهم وزر OK. زر الرجوع يفتح هذه القائمة.</small></div></div>;
  const appearanceContent=appearance&&<ScreenAppearance value={prefs} change={changeAppearance} close={closeAppearance}/>;
  const displayAttrs={'data-screen-theme':prefs.theme,'data-layout':prefs.layout,'data-motion':prefs.motion?'on':'off',style:{'--question-scale':prefs.size} as CSSProperties};
  const remaining=view?.deadline?Math.max(0,Math.ceil((view.deadline-clock-offset)/1000)):null;
  if(!view||view.code!==code)return <main className="shared-screen screen-wait" dir="rtl" {...displayAttrs}>{controls}<section><Cast size={48}/><span className="screen-kicker">ألعاب سمرة · شاشة للجميع</span><h1>{pairRequired?'اربط الشاشة باللمّة':error?'نرجع للّمة؟':'نجهّز شاشة العرض'}</h1>{pairRequired?<><p>اكتب رمز الربط الظاهر على جهاز المضيف.</p><form onSubmit={pair}><ScreenCodeEntry label="رمز ربط الشاشة" value={pairCode} onChange={setPairCode} length={8} disabled={busy}/><button className="button primary" disabled={busy||pairCode.length!==8}>{busy?'نربط الشاشة…':'عرض اللعبة'}</button></form><small><LockKeyhole size={15}/> دون تسجيل دخول على التلفزيون.</small></>:<button type="button" className="button" onClick={()=>setReload(v=>v+1)}><RefreshCw size={18}/>إعادة المحاولة</button>}{error&&<p role="alert" className="screen-error">{error}</p>}</section>{menuContent}{appearanceContent}</main>;
  const quizBoard=view.kind==='quiz'&&['lobby','board','prepared','roundEnd'].includes(view.phase)&&view.quizCategories?.length>0;
  const showBoard=view.board.length>0&&view.kind!=='quiz';
  const stageKey=[code,view.phase,view.round,view.activeCell,view.category].join(':');
  return <main className={'shared-screen screen-game-'+view.kind+(view.prompt?' has-question':'')+(view.phase==='finished'?' is-finished':'')} dir="rtl" {...displayAttrs}>
    <header className="screen-header"><div><span className="screen-kicker"><Radio size={16}/> عرض مباشر · ألعاب سمرة</span><h1>{view.title}</h1></div><div className="screen-header-end"><div className="screen-status"><span>{view.phaseLabel}</span>{view.round>0&&<b>الجولة {view.round.toLocaleString('ar-SA')}</b>}</div>{controls}</div></header>
    {error&&<p className="screen-error" role="status">{error} · نعيد الاتصال؛ آخر تحديث ظاهر مؤقتًا.</p>}
    {view.scores.length>0&&<section className="screen-scores" aria-label="لوحة النقاط">{view.scores.map(team=><article key={team.id} data-current={team.name===view.turnName||undefined} style={{'--team-color':team.color??'#b19af9'} as CSSProperties}><span>{team.name}{team.name===view.turnName&&<small>الدور الآن</small>}</span><strong key={team.points}>{team.points.toLocaleString('ar-SA')}</strong></article>)}</section>}
    {quizBoard?<ScreenQuizBoard view={view}/>:<div className={'screen-main-grid'+(showBoard?' has-board':'')}>
      <section className="screen-stage" key={stageKey}>
        <div className="screen-stage-meta"><span>{view.category||view.phaseLabel}</span>{view.turnName&&<b>الدور: {view.turnName}</b>}{remaining!==null&&<strong className={remaining<=5?'screen-timer ended':'screen-timer'}>{remaining.toLocaleString('ar-SA')}<small>ثانية</small></strong>}</div>
        {view.phase==='finished'?<WinnerStage title={view.winnerNames?.length?'مبروك '+view.winnerNames.join(' و')+'!':'اكتملت اللمّة!'} subtitle={view.winnerNames?.length?'لعب يستاهل التصفيق… والتحدّي الجاي يجمعنا.':view.notice} color={view.winnerColor}/>:view.prompt?<h2 className={'screen-question'+(view.prompt.length>160?' is-long':'')}>{view.prompt}</h2>:<div className="screen-quiet"><Cast size={55}/><h2>{view.phaseLabel}</h2><p>{view.notice}</p></div>}
        {view.choices.length>0&&view.phase!=='finished'&&<div className="screen-choices">{view.choices.map((choice,i)=><div key={i}><b>{(i+1).toLocaleString('ar-SA')}</b><span>{choice}</span></div>)}</div>}
        {view.answer&&view.phase!=='finished'&&<div className="screen-answer" key={view.answer}><small>الإجابة بعد الكشف</small><strong>{view.answer}</strong></div>}
        {view.revealedImages.length>0&&<div className="screen-revealed-images">{view.revealedImages.map((card,i)=><figure key={i}><img src={card.url} alt={card.label} referrerPolicy="no-referrer"/><figcaption><small>{card.playerName}</small><strong>{card.label}</strong></figcaption></figure>)}</div>}
        {view.responses.length>0&&<div className="screen-responses">{view.responses.map((response,i)=><article key={i}><b>{response.name}</b><p>{response.text||'—'}</p></article>)}</div>}
        {view.drawing.length>0&&<svg className="screen-drawing" viewBox="0 0 1000 1000" role="img" aria-label="الرسم المشترك">{view.drawing.map((stroke,i)=><polyline key={i} points={stroke.points.map(p=>p.join(',')).join(' ')} fill="none" stroke={stroke.color} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round"/>)}</svg>}
      </section>
      {showBoard&&<section className={'screen-board-wrap screen-board-'+view.kind} aria-label="لوحة اللعبة">{view.kind==='letters'?<LettersBoard cells={view.board.map(cell=>({letter:cell.label,owner:cell.owner==='0'?0:cell.owner==='1'?1:null,available:cell.available}))} options={{boardSize:view.boardColumns,colors:view.scores.map(team=>team.color??'#8264cc'),names:view.scores.map(team=>team.name),cellColor:view.boardCellColor}} path={view.winningCells} active={view.activeCell}/>:view.kind==='hive'?<HiveBoard cells={view.board.map(cell=>({index:cell.index,categoryId:'',categoryName:cell.category??'',level:'easy',value:cell.value??0,owner:cell.owner===null?null:Number(cell.owner),shielded:!!cell.shielded,available:cell.available??true}))} teams={view.scores.map(team=>({id:Number(team.id),name:team.name,color:team.color??'#8264cc',score:team.points,powers:[],powersUsed:[],captured:view.board.filter(cell=>cell.owner===team.id).length}))} mode="view" turn={0} winningCells={view.winningCells} active={view.activeCell??undefined}/>:<div className="screen-board" style={{'--screen-columns':view.boardColumns} as CSSProperties}>{view.board.map(cell=><div key={cell.index} className={cell.owner!==null?'owned':''} style={{'--cell-color':cell.color??'#635283'} as CSSProperties}>{cell.label}</div>)}</div>}</section>}
    </div>}
    {prefs.members&&view.members.length>0&&<section className="screen-members" aria-label="المشاركون">{view.members.map(player=><span key={player.id} className={player.alive===false?'eliminated':''}>{player.name}{player.alive===false?' · يتابع معنا':''}</span>)}</section>}
    <footer><LockKeyhole size={15}/><span>شاشة للّمة · التحكم على جوالاتكم</span><b dir="ltr">{code}</b></footer>{menuContent}{appearanceContent}
  </main>;
}
