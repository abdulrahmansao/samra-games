'use client';
import {useEffect,useRef,useState,type CSSProperties,type FormEvent} from 'react';
import {ArrowLeftRight,ArrowRight,ArrowUpDown,BellRing,Check,Clock3,Eye,Flag,Hexagon,History,LockKeyhole,Monitor,Radio,RotateCcw,Send,SkipForward,Smartphone,UsersRound,X} from 'lucide-react';
import type {LettersRoomView} from '@/lib/letters-room';
import {useRoom} from '@/lib/room-client';
import {arabicNumber as n,difficultyLabels} from '@/lib/types';
import {useStageSound} from '@/hooks/use-game-audio';
import RoomInvite from '../RoomInvite';
import WinnerStage from '../WinnerStage';
import LettersBoardEditor from './LettersBoardEditor';
import LettersAwardControls from './LettersAwardControls';
import {readableText} from './LettersBoard';
import LettersAnswerSeconds from './LettersAnswerSeconds';
import LettersBuzzer,{type BuzzerState} from './LettersBuzzer';
import LettersPrompt from './LettersPrompt';
import LettersTurnStatus from './LettersTurnStatus';
import LettersReaderInvite from './LettersReaderInvite';
import './letters.css';
import './letters-bell.css';

type Props={code:string;onExit:()=>void};
type Team=0|1;
type Move=(action:string,payload?:Record<string,unknown>)=>Promise<void>;
const teams=[0,1] as const;
function tint(color:string){return {'--lb-team':color} as CSSProperties;}

function TeamScores({v}:{v:LettersRoomView}){
  return <div className="letters-score-row">{teams.map(i=><div className="letters-score" key={i} style={{'--team-color':v.options.colors[i]} as CSSProperties}>
    <div className="letters-team-symbol">{i===0?<ArrowLeftRight size={21}/>:<ArrowUpDown size={21}/>}</div>
    <div><strong>{v.options.names[i]}</strong><span>{i===0?'بين اليمين واليسار':'بين الأعلى والأسفل'}</span></div>
    <b>{n(v.cells.filter(c=>c.owner===i).length)}<small>خلايا</small></b>
  </div>)}</div>;
}

function Lobby({v,host,busy,code,send}:{v:LettersRoomView;host:boolean;busy:boolean;code:string;send:Move}){
  if(v.options.mode==='host')return <section className="letters-panel lb-host-lobby"><span className="letters-eyebrow"><Monitor size={17}/> شاشة واحدة</span><h2>جرسان أمام الفريقين</h2><p>افتح حرفًا واضغط جرس الفريق الذي سبق. لديه {n(v.options.answerSeconds)} ثانية للإجابة ثم تنتقل الفرصة للفريق الآخر.</p>
    {host&&<button disabled={busy} className="letters-btn primary" onClick={()=>send('start')}><BellRing size={17}/> ابدأ لوحة الحروف</button>}</section>;
  const unassigned=v.players.filter(p=>p.team===null),ready=teams.every(t=>v.players.some(p=>p.team===t))&&!unassigned.length;
  return <div className="lb-lobby"><div className="letters-panel lb-invite">
    <div className="letters-eyebrow"><Radio size={15}/> ردهة الجرس</div><h2>{host?'اجمعوا الفريقين':'جهّز جرسك'}</h2>
    <p>{host?'شارك الرمز مع الجميع. يقبل كل فريق عدة لاعبين، ولكل لاعب جرس على جواله. يمكن البدء عند وجود لاعب على الأقل في كل فريق.':'انضم إلى فريقك حتى لو انضم إليه غيرك. يحق لكل لاعب ضغط الجرس من جواله، وأول ضغطة مقبولة تمنح صاحبها حق الإجابة.'}</p>
    {host?<RoomInvite code={code}/>:<div className="lb-team-choice">{teams.map(t=><button type="button" aria-pressed={v.self?.team===t} key={t} disabled={busy} style={tint(v.options.colors[t])} onClick={()=>send('chooseTeam',{team:t})}><i/>{v.options.names[t]}{v.self?.team===t&&<Check size={16}/>}</button>)}</div>}
  </div><section className="letters-panel"><div className="lb-section-heading"><UsersRound size={20}/><h2>تشكيلة الفريقين</h2></div>
    {teams.map(t=><div className="lb-roster" key={t} style={tint(v.options.colors[t])}><h3><i/>{v.options.names[t]}<small className="lb-roster-count">عدد اللاعبين · {n(v.players.filter(p=>p.team===t).length)}</small></h3>
      {v.players.some(p=>p.team===t)?v.players.filter(p=>p.team===t).map(p=><div className="lb-seat" key={p.id}><span>{p.name}{p.id===v.self?.id?' · أنت':''}</span>{host&&<button disabled={busy} onClick={()=>send('chooseTeam',{team:t===0?1:0,playerId:p.id})} aria-label={'نقل '+p.name+' إلى الفريق الآخر'}>نقل <ArrowLeftRight size={13}/></button>}</div>):<p>بانتظار أول لاعب…</p>}</div>)}
    {unassigned.length>0&&<div className="lb-unassigned"><h3>بانتظار اختيار الفريق</h3>{unassigned.map(p=><div className="lb-seat" key={p.id}><span>{p.name}</span>{host&&<select aria-label={'فريق '+p.name} value="" disabled={busy} onChange={e=>send('chooseTeam',{playerId:p.id,team:Number(e.target.value)})}><option value="" disabled>اختر الفريق</option>{teams.map(t=><option value={t} key={t}>{v.options.names[t]}</option>)}</select>}</div>)}</div>}
    {host?<button className="letters-btn primary lb-start" disabled={!ready||busy} onClick={()=>send('start')}><BellRing size={17}/>ابدأ لوحة الحروف</button>:<p className="lb-status" role="status">{v.self?.team===0||v.self?.team===1?'انضممت إلى '+v.options.names[v.self.team]+'. انتظر بدء الجولة.':'اختر فريقًا للانضمام إلى الجولة.'}</p>}
  </section></div>;
}

function DurationSetting({v,busy,send}:{v:LettersRoomView;busy:boolean;send:Move}){
  return <details className="lb-duration"><summary><Clock3 size={16}/> وقت الإجابة بعد الجرس · {n(v.options.answerSeconds)} ثانية</summary>
    <LettersAnswerSeconds value={v.options.answerSeconds} disabled={busy} onChange={seconds=>send('setAnswerSeconds',{seconds})}/>
  </details>;
}

function BellDock({v,host,busy,readOnly,now,send}:{v:LettersRoomView;host:boolean;busy:boolean;readOnly:boolean;now:number;send:Move}){
  const a=v.active, own=v.self?.team??null, shared=host&&v.options.mode==='host';
  const gate=a?Math.max(0,Math.ceil((a.bellOpensAt-now)/1000)):0;
  const seconds=a?.deadline?Math.max(0,Math.ceil((a.deadline-now)/1000)):null;
  const holder=a?.bellWinner, exclusive=a?.exclusiveTeam??null;
  function face(team:Team|null,observer:boolean){
    let state:BuzzerState='idle',status='بانتظار اختيار الحرف',subtitle='يضيء الجرس عند فتحه.';
    const mine=!!holder&&(shared?holder.team===team:holder.playerId===v.self?.id);
    if(v.phase==='lobby'){
      status='بانتظار بدء الجولة';subtitle=own===null&&!host?'اختر فريقك أولًا.':'الجرس جاهز على هذا الجهاز.';
    }else if(v.phase==='finished'||readOnly){
      state='finished';status='انتهت الجولة';subtitle=v.winner==null?'اكتمل اللعب.':'فاز '+v.options.names[v.winner]+'.';
    }else if(v.phase==='result'){
      state='blocked';status='أُغلق جرس هذا الحرف';subtitle='يفتح مع السؤال التالي.';
    }else if(a&&v.phase==='question'){
      if(holder){
        state=mine?'claimed':'blocked';status=mine?(shared?'الجرس لفريقك':'الجرس لك!'):'الجرس مع '+holder.teamName;
        subtitle=(shared?holder.teamName:holder.playerName+' · '+holder.teamName)+' · وقت الإجابة '+n(seconds??v.options.answerSeconds)+' ث';
      }else if(seconds===0){
        state='blocked';status='انتهت مهلة الإجابة';subtitle='تتحدّث أحقية الإجابة الآن.';
      }else if(a.readingUntil>now){
        state='countdown';status='اكتمل السؤال';subtitle=(v.options.hostHandsetOnly?'استمعوا إلى بقية السؤال':'اقرؤوا باقي السؤال')+' · يبدأ وقت الإجابة بعد '+n(gate)+' ث.';
      }else if(gate>0){
        state='countdown';status='يفتح بعد '+n(gate);subtitle='استعد عند انتهاء العد.';
      }else if(exclusive!==null&&exclusive!==team&&!observer){
        state='blocked';status='الفرصة لـ '+v.options.names[exclusive];subtitle=n(seconds??v.options.answerSeconds)+' ث ثم يعود الجرس للجميع.';
      }else if(observer){
        state='ready';status=exclusive==null?'الجرس مفتوح للفريقين':'الفرصة لـ '+v.options.names[exclusive];subtitle=exclusive==null?'في انتظار أول ضغطة من الجوال.':'وقت الإجابة · '+n(seconds??v.options.answerSeconds)+' ث.';
      }else if(team!==null&&(shared||a.bellEligible||a.canBuzz)){
        state=busy?'sending':'ready';status=busy?'تُرسل ضغطتك…':'اضغط الجرس';
        subtitle=exclusive==null?'أول ضغطة يقبلها الخادم تمنح حق الإجابة.':'وقت الإجابة لفريقك · '+n(seconds??v.options.answerSeconds)+' ث';
      }else{state='blocked';status='الجرس مغلق';subtitle='بانتظار دور فريقك.';}
    }
    return {state,status,subtitle};
  }
  const sides=shared?teams:[host?null:own];
  return <section className={'lb-bell-dock'+(shared?' lb-shared-dock':'')+(host?'':' lb-player-dock')} aria-label={shared?'جرسا الفريقين':'جرس الأسبقية'}>
    {sides.map(team=>{
      const info=face(team,host&&!shared);
      const title=team!==null?(shared?'جرس ':'جرسك · ')+v.options.names[team]:host?'حالة الجرس':'جرسك';
      const label=shared&&team!==null?'اضغط جرس '+v.options.names[team]:host?'حالة جرس الأسبقية':'اضغط جرس الأسبقية';
      return <LettersBuzzer key={team??'bell'} {...info} label={label} title={title} color={team===null?undefined:v.options.colors[team]}
        onPress={host&&!shared||readOnly?undefined:()=>{void send('bell',shared?{team}:{});}}/>;
    })}
  </section>;
}

function Question({v,host,busy,now,send}:{v:LettersRoomView;host:boolean;busy:boolean;now:number;send:Move}){
  const [text,setText]=useState('');
  const a=v.active!,winner=a.bellWinner,exclusive=a.exclusiveTeam??null,privateReading=v.options.hostHandsetOnly;
  const reading=a.readingUntil>now;
  const remain=a.deadline?Math.max(0,Math.ceil((a.deadline-Math.max(now,a.readingUntil||0))/1000)):null;
  const answeringTeam=winner?.team??exclusive;
  const shared=v.options.mode==='host';
  function submit(e:FormEvent){
    e.preventDefault();
    if(a.canAnswer&&remain!==0&&text.trim()&&!busy)void send('answer',{text:text.trim()});
  }
  return <section className="lb-question">
    <div className="lb-question-top"><span className="lb-letter">{a.letter}</span><div><small>سؤال الحرف</small><strong>{difficultyLabels[a.level]}</strong></div></div>
    {privateReading?<div className="lb-private-question"><LockKeyhole size={20}/><div><b>السؤال على جوال المضيف</b>{!winner&&exclusive==null&&<p>استمع للقراءة ثم اضغط الجرس عند فتحه.</p>}</div></div>
      :<LettersPrompt prompt={a.prompt} frozen={a.revealFrozen} complete={a.promptComplete} visibleWordCount={a.visibleWordCount} totalWords={a.totalWords}/>}
    {answeringTeam!==null&&<LettersTurnStatus readingUntil={a.readingUntil} deadline={a.deadline} now={now}
      answerSeconds={v.options.answerSeconds} teamName={v.options.names[answeringTeam]} voice={privateReading?'listen':'screen'}/>}
    {a.notice&&<p className="lb-turn-note" role="status">{a.notice}</p>}
    {winner&&<div className="lb-holder" role="status" style={tint(v.options.colors[winner.team])}><BellRing size={24}/><div><small>{winner.playerId===v.self?.id?'سبقت إلى الجرس':'أول ضغطة'}</small><b>{shared?winner.teamName:winner.playerName+' · '+winner.teamName}</b></div></div>}
    {a.canAnswer&&remain!==0&&!host?<form className="lb-entry" onSubmit={submit}><label>إجابتك تبدأ بحرف «{a.letter}»<input name="letterAnswer" value={text} onChange={e=>setText(e.target.value)} maxLength={250} placeholder="اكتب إجابتك هنا" autoComplete="off" enterKeyHint="send" required/></label><button className="letters-btn primary" disabled={busy||!text.trim()}><Send size={16}/>اعتمد إجابتي</button><p>تُحسب الإجابة المكتوبة تلقائيًا. ويمكنك الإجابة شفهيًا عند المضيف.</p></form>
      :!host&&!reading&&answeringTeam!=null&&<p className="lb-turn-note">حق الإجابة الآن لـ {v.options.names[answeringTeam]}.</p>}
    {host&&<div className="lb-judge">
      <LettersAwardControls names={v.options.names} colors={v.options.colors} currentTeam={answeringTeam} busy={busy}
        onAward={team=>{void send(a.canJudge&&remain!==0&&answeringTeam===team?'judge':'adjustCell',a.canJudge&&remain!==0&&answeringTeam===team?{correct:true}:{index:a.index,team});}}/>
      <div className="letters-question-tools">
        {a.canJudge&&remain!==0&&answeringTeam!=null&&<button className="letters-tool wrong" disabled={busy} onClick={()=>send('judge',{correct:false})}><X size={17}/><span>إجابة خاطئة<small>انقل الفرصة للفريق الآخر</small></span></button>}
        <button className="letters-tool" disabled={busy} onClick={()=>send('skip')}><SkipForward size={17}/><span>تخطي السؤال<small>تبقى الخلية متاحة</small></span></button>
      </div>
      {!privateReading&&a.answer&&<details className="letters-host-answer"><summary><Eye size={16}/>عرض إجابة المضيف</summary><b>{a.answer}</b></details>}
    </div>}
  </section>;
}

export function LettersRoomContent({v,host,busy,code,onExit,send,error,readOnly=false,now=v.serverNow}:{v:LettersRoomView;host:boolean;busy:boolean;code:string;onExit:()=>void;send:Move;error?:string;readOnly?:boolean;now?:number}){
  const [endConfirm,setEndConfirm]=useState(false);
  const lastPhase=useRef(v.phase), arena=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const changed=lastPhase.current!==v.phase;
    lastPhase.current=v.phase;
    if(!changed||!window.matchMedia('(max-width:760px)').matches)return;
    const panel=arena.current?.querySelector<HTMLElement>(v.phase==='board'?'.letters-board-panel':'.lb-action-panel');
    if(!panel)return;
    const dock=arena.current?.closest('.lb-room')?.querySelector<HTMLElement>('.lb-bell-dock');
    const margin=(dock?.offsetHeight??0)+12,box=panel.getBoundingClientRect();
    if(box.top<margin||box.top>window.innerHeight-52){
      panel.style.scrollMarginTop=margin+'px';
      panel.scrollIntoView({block:'start',behavior:'instant'});
    }
  },[v.phase]);
  const team=v.winner, options=v.options;
  const canEdit=host&&!readOnly&&v.phase!=='lobby';
  const resultEdited=v.lastResult&&v.history.findLast(h=>h.index===v.lastResult!.index)?.kind==='adjustment';
  const ownerLabel=(owner:Team|null|undefined)=>owner==null?'محايدة':options.names[owner];

  return <section className={'letters-game lb-room scale-'+options.cellSize} style={{'--letter-a':options.colors[0],'--letter-b':options.colors[1]} as CSSProperties}>
    <nav className="letters-topbar"><button className="letters-text-btn" onClick={onExit}><ArrowRight size={16}/>جلساتي</button><span className="lb-code"><Smartphone size={15}/>{host?'شاشة المضيف':'جوال اللاعب'} <b dir="ltr">{code}</b></span></nav>
    <header className="lb-room-heading"><small><BellRing size={15}/>جرس الأسبقية</small><h1>{v.title}</h1></header>
    <BellDock v={v} host={host} busy={busy} now={now} readOnly={readOnly} send={send}/>
    {host&&options.hostHandsetOnly&&!readOnly&&<LettersReaderInvite code={code}/>}
    {host&&!readOnly&&['lobby','board','result'].includes(v.phase)&&<DurationSetting v={v} busy={busy} send={send}/>}
    {error&&<p className="lb-error" role="alert">{error}</p>}
    {v.phase==='lobby'?<Lobby v={v} host={host} busy={busy} code={code} send={send}/>:<>
      <TeamScores v={v}/>
      {v.phase==='finished'&&<><WinnerStage key={team??'complete'} title={team===null?'انتهت الجولة':'فاز '+options.names[team]+'!'} color={options.colors[team??0]} subtitle={team===null?'انتهت جلسة الجرس بالأحرف المحفوظة.':'اكتمل مسار من '+n(v.path.length)+' خلايا متصلة.'}/>
        {host&&!readOnly&&<button className="letters-btn primary lb-replay" disabled={busy} onClick={()=>send('replay')}><RotateCcw size={16}/>جولة بنفس الفريقين</button>}</>}
      <div className={'lb-arena '+(host?'is-host':'is-player')} ref={arena}>
        <div className="letters-board-panel"><div className="letters-board-top"><span><span className="letters-live-dot"/>لوحة التحدّي</span><span>{n(v.cells.filter(c=>c.owner===null&&c.available).length)} خلية مفتوحة</span></div>
          <LettersBoardEditor cells={v.cells} canEdit={canEdit} busy={busy} onAdjust={(index,team)=>send('adjustCell',{index,team})} options={options} active={v.active?.index} path={v.path} captured={v.lastResult?.team!=null&&!resultEdited?v.lastResult.index:null} onSelect={(host||v.canChoose)&&v.phase==='board'&&!busy&&!readOnly?i=>send('open',{index:i}):undefined}/>
        </div>
        {v.phase!=='finished'&&<div className="lb-action-panel">
          {v.phase==='question'&&v.active&&<Question key={v.active.index+'/'+v.active.bellOpensAt+'/'+(v.active.bellWinner?.playerId??'')} v={v} host={host} busy={busy||readOnly} now={now} send={send}/>}
          {v.phase==='board'&&<div className="lb-standby"><Hexagon size={33}/><h2>{v.selectingTeam!=null?options.names[v.selectingTeam]+' يختار الحرف التالي':host?'أي حرف نفتح؟':'اختيار الحرف'}</h2><p>{v.canChoose?'اضغط حرفًا متاحًا لفتح سؤاله. الجرس مفتوح للفريقين، والأسبقية لأول ضغطة.':v.selectingTeam!=null?'انتظر اختيار الفريق الفائز بالسؤال السابق، ثم نافس على الجرس من البداية.':'المضيف يختار أول حرف، ثم صاحب الإجابة الصحيحة يختار الحرف التالي.'}</p></div>}
          {v.phase==='result'&&v.lastResult&&<div className="lb-result" role="status"><span className="lb-letter">{v.lastResult.letter}</span><h2>{resultEdited?'الخلية الآن · '+ownerLabel(v.lastResult.team):v.lastResult.team===null?'لم تُحسم الخلية':'كسب '+options.names[v.lastResult.team]+' الخلية'}</h2><p>{v.lastResult.reason}</p>{!options.hostHandsetOnly&&<><small>الإجابة الصحيحة</small><strong>{v.lastResult.answer}</strong></>}{(host||v.canChoose)&&!readOnly&&<button className="letters-btn primary" disabled={busy} onClick={()=>send('next')}>ارجع إلى اللوحة <ArrowRight size={15}/></button>}</div>}
        </div>}
      </div>
      {v.history.length>0&&<details className="lb-history"><summary><History size={16}/>سجل الجولة · {n(v.history.length)}</summary><ol>{v.history.slice().reverse().map((h,i)=><li key={i}><b>{h.kind==='adjustment'?'تعديل المضيف · ':''}{h.letter} · {h.team===null?'خلية محايدة':options.names[h.team]}</b>{h.kind==='adjustment'?<span>تغيّرت من {ownerLabel(h.from)} إلى {ownerLabel(h.team)}.</span>:options.hostHandsetOnly?<span>{h.reason}</span>:<><span>{h.question}</span><small>{h.answer}</small></>}</li>)}</ol></details>}
      {host&&!readOnly&&v.phase!=='finished'&&<div className="lb-end">{!endConfirm?<button className="letters-text-btn" onClick={()=>setEndConfirm(true)}><Flag size={15}/>إنهاء الجولة</button>:<><span>إنهاء اللعب وحفظ اللوحة الحالية؟</span><button className="letters-btn" disabled={busy} onClick={()=>{setEndConfirm(false);void send('finish');}}>إنهاء الآن</button><button className="letters-text-btn" onClick={()=>setEndConfirm(false)}>العودة للعب</button></>}</div>}
    </>}
  </section>;
}

export default function LettersBellView({code,onExit}:Props){
  const {room,loading,error,busy,act}=useRoom(code);
  const v=room?.kind==='letters'&&room.code===code?room.view as LettersRoomView:null;
  const [issue,setIssue]=useState(''),[now,setNow]=useState(Date.now);
  const a=v?.active;
  useEffect(()=>{
    if(!v)return;
    const offset=v.serverNow-Date.now();
    let timer:ReturnType<typeof setTimeout>;
    function update(){
      const clock=Date.now()+offset;
      setNow(clock);
      // Wake at the exact gate or next displayed second; idle rooms need no ticker.
      const boundaries=[a?.bellOpensAt,a?.deadline].filter((t):t is number=>!!t&&t>clock);
      if(boundaries.length){
        const delay=Math.min(...boundaries.map(t=>(t-clock-1)%1000+1));
        timer=setTimeout(update,Math.max(1,delay));
      }
    }
    update();
    return ()=>clearTimeout(timer);
  },[v?.serverNow,a?.bellOpensAt,a?.deadline]);
  const opened=!!a&&now>=a.bellOpensAt;
  const stage=!v?undefined:v.phase==='question'
    ?[v.phase,v.stageSeq,a?.bellWinner?.playerId,a?.exclusiveTeam,opened].join('/')
    :v.phase==='finished'?v.phase+'/'+v.winner:v.phase;
  useStageSound(stage,v?.phase==='finished'?(v.winner==null?undefined:'finish'):v?.phase==='result'?(v.lastResult?.team==null?'wrong':'correct'):v?.phase==='question'?(v.active?.bellWinner?'bell':opened?'bellOpen':'question'):undefined,room?.host===true);
  async function send(name:string,payload:Record<string,unknown>={}){try{setIssue('');await act(name,payload);}catch(e){setIssue(e instanceof Error?e.message:'تعذّرت الحركة.');}}
  if(!v)return <div className="loading-state" role="status">{loading&&!error?<><span className="loader"/><p>نفتح غرفة الحروف…</p></>:<><p>{error||'الغرفة غير متاحة.'}</p><button className="button" onClick={onExit}>جلساتي</button></>}</div>;
  return <LettersRoomContent v={v} host={room!.host} busy={busy} code={code} readOnly={room!.readOnly} error={issue||error} onExit={onExit} now={now} send={send}/>;
}
