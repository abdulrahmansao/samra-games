'use client';
import {useEffect,useRef,useState,type CSSProperties,type FormEvent} from 'react';
import {ArrowLeft,ArrowRight,Check,Clock3,Eye,EyeOff,Flag,Hexagon,History,Layers3,Maximize2,Minimize2,Monitor,RotateCcw,Send,Shield,ShieldCheck,Smartphone,Target,UsersRound,X} from 'lucide-react';
import type {HiveRoomView} from '@/lib/hive-room';
import {answersMatch} from '@/lib/answer-match';
import {hivePowerChoices,toggleHivePower,type HivePowerId} from '@/lib/hive-powers';
import {arabicNumber as n,difficultyLabels} from '@/lib/types';
import {useRoom} from '@/lib/room-client';
import {useStageSound} from '@/hooks/use-game-audio';
import RoomInvite from '../RoomInvite';
import WinnerStage from '../WinnerStage';
import PowerCards from './PowerCards';
import HiveBoard from './HiveBoard';
import './hive.css';

type Move=(action:string,payload?:Record<string,unknown>)=>Promise<void>;
type Common={v:HiveRoomView;host:boolean;busy:boolean;send:Move};
const ink=(color:string)=>({'--hv-team':color} as CSSProperties);
function useSecondsLeft(deadline:number,serverNow:number){
  const [left,setLeft]=useState(()=>Math.max(0,Math.ceil((deadline-serverNow)/1000)));
  useEffect(()=>{
    const offset=serverNow-Date.now();let timeout:ReturnType<typeof setTimeout>;
    function tick(){
      const remain=deadline-Date.now()-offset;setLeft(Math.max(0,Math.ceil(remain/1000)));
      if(remain>0)timeout=setTimeout(tick,(remain-1)%1000+1);
    }
    tick();return()=>clearTimeout(timeout);
  },[deadline,serverNow]);
  return left;
}
function TeamBar({v}:{v:HiveRoomView}){
  return <div className="hv-teamscores">{v.teams.map(team=><article key={team.id} style={ink(team.color)} data-turn={v.phase!=='finished'&&(v.active?.answeringTeam??v.turn)===team.id||undefined}>
    <i/><div><strong>{team.name}</strong><span>{n(team.captured)} خلايا</span></div><b>{n(team.score)}<small>نقاط</small></b></article>)}</div>;
}
function Lobby({v,host,busy,send,code}:{code:string}&Common){
  const phones=v.options.mode==='phones',myTeam=v.self?.team??null;
  const [picked,setPicked]=useState(0);
  const selected=host?v.teams[picked]:myTeam===null?null:v.teams[myTeam];
  return <div className="hv-lobby">
    <section className="hv-panel"><span className="hv-step"><UsersRound size={16}/> ردهة التحدّي</span><h2>{host&&phones?'ادعُ اللاعبين':'جهّزوا الفرق'}</h2>
      {phones&&host?<RoomInvite code={code}/>:phones?<><p>اختر فريقك. عندما يأتي دوره تستطيع فتح خلية والإجابة من جوالك.</p><div className="hv-join-choices">{v.teams.map(team=><button key={team.id} aria-pressed={myTeam===team.id} style={ink(team.color)} disabled={busy} onClick={()=>send('chooseTeam',{team:team.id})}><i/>{team.name}{myTeam===team.id&&<Check size={14}/>}</button>)}</div></>
        :<p>تُدار الجولة من هذه الشاشة. تتناوب الفرق في اختيار خلية، ويسجّل المضيف نتيجة الإجابة.</p>}
      <div className="hv-rosters">{v.teams.map(team=>{
        const seats=v.players.filter(p=>p.team===team.id);
        return <div className="hv-roster" key={team.id} style={ink(team.color)}><h3><i/>{team.name}{phones&&<small>اللاعبون · {n(seats.length)}</small>}</h3>
          <small className="hv-roster-powers">{v.options.powerLimit===0?'دون بطاقات مساعدة':n(team.powers.length)+' / '+n(v.options.powerLimit)+' بطاقات مختارة'}</small>
          {phones&&(!seats.length?<small>بانتظار لاعب…</small>:seats.map(p=><div key={p.id} className="hv-seat"><span>{p.name}{p.id===v.self?.id?' · أنت':''}</span>{host&&<select value={team.id} aria-label={'فريق '+p.name} disabled={busy} onChange={e=>send('chooseTeam',{team:Number(e.target.value),playerId:p.id})}>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}</div>))}
        </div>;
      })}</div>
      {phones&&v.players.some(p=>p.team===null)&&<div className="hv-unassigned"><b>بانتظار اختيار الفريق</b>{v.players.filter(p=>p.team===null).map(p=><div className="hv-seat" key={p.id}>{p.name}{host&&<select value="" disabled={busy} aria-label={'فريق '+p.name} onChange={e=>send('chooseTeam',{team:Number(e.target.value),playerId:p.id})}><option value="" disabled>اختر الفريق</option>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}</div>)}</div>}
      {host?<><button className="hv-primary hv-launch" disabled={!v.canStart||busy} onClick={()=>send('start')}>ابدأ التحدّي<ArrowLeft size={16}/></button>{!v.canStart&&phones&&<p>يبدأ اللعب بعد توزيع اللاعبين وتمثيل كل فريق بلاعب واحد على الأقل.</p>}</>:<p role="status">بانتظار المضيف لبدء الجولة.</p>}
    </section>
    <section className="hv-panel"><span className="hv-step"><Shield size={16}/> خطة الفريق</span><h2>بطاقات المساعدة</h2><p>{v.options.powerLimit===0?'هذه الجولة دون بطاقات مساعدة.':<>لكل فريق حتى {n(v.options.powerLimit)} بطاقات. {phones?'اختاروها من جوال أحد أعضاء الفريق.':'اختاروها هنا قبل البداية.'}</>}</p>
      {host&&<label className="hv-field">العدد المسموح لكل فريق<select aria-label="العدد المسموح لكل فريق" value={v.options.powerLimit} disabled={busy} onChange={e=>send('setPowerLimit',{limit:Number(e.target.value)})}>{Array.from({length:Math.max(v.options.powers.length,v.options.powerLimit)+1},(_,limit)=><option key={limit} value={limit}>{limit===0?'دون بطاقات':n(limit)+' بطاقات كحد أقصى'}</option>)}</select><small>عند تقليل العدد، تُحفظ أولى البطاقات المختارة ضمن الحد الجديد.</small></label>}
      {host&&<div className="hv-pick-teams" role="group" aria-label="فريق بطاقات المساعدة">{v.teams.map(t=><button aria-pressed={picked===t.id} key={t.id} type="button" onClick={()=>setPicked(t.id)}>{t.name}</button>)}</div>}
      {selected&&v.options.powerLimit>0?<><PowerCards mode="pick" title={'بطاقات '+selected.name} selected={selected.powers} allowed={v.options.powers} limit={v.options.powerLimit} disabled={busy} onChoose={id=>send('selectPowers',{team:selected.id,powers:toggleHivePower(selected.powers,id,v.options.powerLimit)})}/><p className="hv-note" role="status"><Check size={15}/>تُحفظ اختيارات فريقك مباشرة؛ يمكنك تعديلها حتى تبدأ اللعبة.</p></>:!selected&&v.options.powerLimit>0?<p>اختر فريقك أولًا لتجهّز بطاقاته.</p>:null}
    </section>
  </div>;
}
function Question({v,host,busy,send}:{v:HiveRoomView;host:boolean;busy:boolean;send:Move}){
  const [text,setText]=useState('');const a=v.active!;
  const left=useSecondsLeft(a.deadline,v.serverNow),expired=left===0,answering=v.teams[a.answeringTeam];
  const [spoken,setSpoken]=useState(''),[showAnswer,setShowAnswer]=useState(false);
  const wasRejected=(value:string)=>!!a.rejectedAnswer&&answersMatch(value,a.rejectedAnswer);
  const validText=!!text.trim()&&!wasRejected(text),validSpoken=!!spoken.trim()&&!wasRejected(spoken);
  function submit(e:FormEvent){e.preventDefault();if(validText&&a.canAnswer&&!busy&&!expired)void send('answer',{text:text.trim()});}
  function judge(correct:boolean){
    const record=a.secondTry==='retry'||a.secondTry==='ready'&&!correct;
    if(busy||expired||(record&&!validSpoken))return;
    void send('judge',record?{correct,text:spoken.trim()}:{correct});
  }
  return <div className="hv-question"><div className="hv-qmeta"><span>{a.categoryName} · {difficultyLabels[a.level]}</span><time className="hv-clock" data-urgent={left<=8||undefined}><Clock3 size={15}/>{n(left)} ث</time></div>
    <h2>{a.prompt}</h2><p className="hv-qworth"><Hexagon size={16}/>{n(a.value)} نقطة · حق الإجابة لـ {answering.name}</p>
    {a.trappedBy!=null&&<div className="hv-trap-note" role="status"><Shield size={17}/><span>نصب {v.teams[a.trappedBy].name} فخًا لـ {answering.name}. الإجابة الصحيحة تكسب الخلية، والخطأ أو انتهاء الوقت يخصم {n(a.value)} نقطة من {answering.name}.</span></div>}
    {a.secondTry&&<p className="hv-note hv-aid-note" role="status"><RotateCcw size={16}/><span>{a.secondTry==='retry'?'بقيت محاولة واحدة في الوقت نفسه.':'بإمكان الفريق تقديم إجابة ثانية إذا أخطأ في الأولى.'}
      {a.rejectedAnswer&&<> الإجابة السابقة «{a.rejectedAnswer}».</>}</span></p>}
    {a.eliminated&&<p className="hv-note" role="status">حُذف خياران خاطئان من السؤال.</p>}
    {a.options.length>0&&<div className="hv-choices">{a.options.map((option,i)=>a.canAnswer?<button key={i} disabled={busy||expired||wasRejected(option)} onClick={()=>send('answer',{text:option})}><b>{n(i+1)}</b>{option}</button>:<div key={i}><b>{n(i+1)}</b>{option}</div>)}</div>}
    {a.canAnswer&&a.options.length===0&&<form onSubmit={submit} className="hv-answer"><label>إجابة فريقك<input value={text} onChange={e=>setText(e.target.value)} maxLength={250} required enterKeyHint="send" autoComplete="off"/></label><button disabled={!validText||busy||expired} className="hv-primary"><Send size={16}/>اعتمد الإجابة</button></form>}
    {a.friendUsed&&<p className="hv-note">اتصال بصديق · أضيفت دقيقة إلى مهلة الإجابة.</p>}
    {host&&<div className="hv-judge">
      {a.answer&&<section className="hv-private-answer"><button type="button" className="hv-secondary" aria-expanded={showAnswer} aria-controls="hive-host-answer" onClick={()=>setShowAnswer(!showAnswer)}>{showAnswer?<EyeOff size={16}/>:<Eye size={16}/>} {showAnswer?'إخفاء الجواب':'إظهار الجواب لي فقط'}</button>{showAnswer&&<div id="hive-host-answer"><small>للمضيف فقط · لا يظهر على شاشة البث</small><strong>{a.answer}</strong></div>}</section>}
      {v.canJudge&&<>
        <label className="hv-field hv-answering-team">الفريق المجيب عن الخلية<select aria-label="الفريق المجيب عن الخلية" value={a.answeringTeam} disabled={busy||expired} onChange={e=>send('setAnsweringTeam',{team:Number(e.target.value)})}>{v.teams.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select><small>يبقى الوقت المتبقي كما هو. تغيير الفريق يلغي أثر الفخ ومساعدات الإجابة الحالية.</small></label>
        {a.secondTry&&<label className="hv-field">{a.secondTry==='retry'?'إجابة الفريق الثانية':'إجابة الفريق الشفهية'}
          {a.options.length?<select value={spoken} onChange={e=>setSpoken(e.target.value)} disabled={busy||expired}><option value="">اختر ما أجاب به الفريق</option>
            {a.options.map(option=><option key={option} value={option} disabled={wasRejected(option)}>{option}</option>)}</select>:
            <input value={spoken} onChange={e=>setSpoken(e.target.value)} maxLength={250} autoComplete="off" disabled={busy||expired}/>}
          <small>{a.secondTry==='retry'?'سجّل إجابة مختلفة عن الأولى، ثم احكم عليها.':'سجّل الإجابة الأولى إذا كانت خاطئة، ليفتح الفريق محاولته الثانية.'}</small>
        </label>}
        <div><button className="hv-primary" disabled={busy||expired||(a.secondTry==='retry'&&!validSpoken)} onClick={()=>judge(true)}><Check size={16}/>صحيحة</button>
          <button className="hv-secondary" disabled={busy||expired||(!!a.secondTry&&!validSpoken)} onClick={()=>judge(false)}><X size={16}/>خاطئة</button></div>
      </>}
      <button className="hv-link" disabled={busy} onClick={()=>send('skip')}>تخطَّ السؤال</button>
    </div>}
    {!host&&!a.canAnswer&&<p className="hv-note">ينتظر دورك. حق الإجابة لفريق {answering.name}.</p>}
  </div>;
}

export function HiveRoomContent({v,host,busy,send,code,onExit,error,readOnly=false}:Common&{code:string;onExit:()=>void;error?:string;readOnly?:boolean}){
  const [target,setTarget]=useState<'swap'|'block'|'trap'|'shield'|null>(null),[rival,setRival]=useState<number|null>(null),[confirmEnd,setConfirmEnd]=useState(false);
  const targetNote=useRef<HTMLDivElement>(null);
  const [zoom,setZoom]=useState(false);
  const taskPanel=useRef<HTMLDivElement>(null),boardPanel=useRef<HTMLElement>(null),finishPanel=useRef<HTMLDivElement>(null),lastPhase=useRef(v.phase);
  useEffect(()=>{
    if(lastPhase.current!==v.phase){
      lastPhase.current=v.phase;setTarget(null);setRival(null);
      if(window.matchMedia('(max-width:820px)').matches){
        const panel=v.phase==='board'?boardPanel.current:v.phase==='finished'?finishPanel.current:taskPanel.current;
        panel?.scrollIntoView({block:'start'});
      }
    }
  },[v.phase]);
  const current=v.teams[v.turn],armed=target&&v.canPower.includes(target)?target:null;
  const acting=v.phase==='question'&&v.active?v.teams[v.active.answeringTeam]:current;
  useEffect(()=>{setTarget(null);setRival(null);},[v.active?.answeringTeam]);
  const canNext=!readOnly&&(host||v.self?.team===v.turn),controllers=host||v.self?.team===acting.id;
  const targetingCell=armed==='swap'||armed==='block'||armed==='shield';
  useEffect(()=>{if(targetingCell)targetNote.current?.focus();},[targetingCell]);
  const winner=v.winner==null?null:v.teams[v.winner];
  const allowed=readOnly?[]:v.canPower;
  function usePower(power:HivePowerId){
    if(!allowed.includes(power)||busy)return;
    if(power==='friend'||power==='secondTry'||power==='eliminate'){void send('usePower',{power});return;}
    setRival(null);setTarget(old=>old===power?null:power);
  }
  function selectCell(index:number){
    if(busy||readOnly)return;
    if(targetingCell){setTarget(null);void send('usePower',{power:armed,index});}else if(v.canChoose)void send('open',{index});
  }
  return <section className="hv-game hv-room" dir="rtl"><nav className="hv-nav"><button type="button" onClick={onExit}><ArrowRight size={16}/>جلساتي</button><span>{host?<Monitor size={15}/>:<Smartphone size={15}/>} {host?'شاشة المضيف':'جوال اللاعب'} · <b dir="ltr">{code}</b></span></nav>
    <header className="hv-room-head"><div><span className="hv-kicker"><Hexagon size={16}/> <bdi>خلية+</bdi></span><h1>{v.title}</h1></div><span className="hv-goal"><Target size={17}/> ست خلايا متلامسة</span></header>
    {error&&<p className="hv-error" role="alert">{error}</p>}
    {v.phase==='lobby'?<Lobby v={v} host={host} busy={busy||readOnly} code={code} send={send}/>:<>
      <TeamBar v={v}/>
      {v.phase==='finished'&&<div className="hv-finish" role="status" ref={finishPanel}><WinnerStage title={winner?'فاز '+winner.name+'!':'انتهت الجولة'} color={winner?.color} subtitle={winner?'ربط الفريق ست خلايا أو أكثر داخل اللوحة.':v.endReason==='exhausted'?'اكتملت أسئلة الجلسة قبل أن تتصل ست خلايا.':v.endReason==='full'?'امتلأت اللوحة دون مجموعة فائزة.':'أنهى المضيف الجلسة.'}/>
        {host&&!readOnly&&<button className="hv-secondary" disabled={busy} onClick={()=>send('replay')}><RotateCcw size={16}/>جولة جديدة بنفس الفرق</button>}</div>}
      <div className={'hv-arena'+(v.phase==='finished'&&!v.lastResult?' hv-board-only':'')}>
        <section className="hv-board-shell" ref={boardPanel}><header><span><Hexagon size={16}/> لوحة الخلايا</span><small>٦ × ٦ · {n(v.remaining)} سؤال متبقٍ</small><button type="button" className="hv-zoom" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?<Minimize2 size={15}/>:<Maximize2 size={15}/>} {zoom?'ملاءمة الشاشة':'تكبير اللوحة'}</button></header>
          {targetingCell&&<div className="hv-target-row" role="status" tabIndex={-1} ref={targetNote}><span>{armed==='shield'?'اختر خلية لفريقك لتصد أول تبديل أو تعطيل. يستمر دورك بعد حمايتها.':<>اختر خلية يملكها خصم لتنفيذ «{hivePowerChoices.find(p=>p.id===armed)?.name}». الدرع يصد الهجوم إذا كانت الخلية محمية، وينتهي دورك.</>}</span><button onClick={()=>setTarget(null)}>إلغاء</button></div>}
          {zoom&&<p className="hv-pan-tip">حرّك اللوحة أفقيًا لرؤية بقية الخلايا.</p>}
          <div className="hv-scroll-board" data-zoom={zoom||undefined}><HiveBoard cells={v.cells} teams={v.teams} winningCells={v.winningCells} active={v.active?.index} mode={armed==='shield'?'shield':targetingCell?'target':v.canChoose&&!readOnly?'open':'view'}
            turn={v.turn} onSelect={!busy&&!readOnly&&(v.canChoose||targetingCell)?selectCell:undefined}/></div>
          <footer><span><i/>٢٠٠ · سهل</span><span><i/>٤٠٠ · متوسط</span><span><i/>٦٠٠ · صعب</span>{v.cells.some(c=>c.shielded)&&<span className="hv-shield-key"><ShieldCheck size={14}/>خلية محمية</span>}</footer></section>
        {v.phase==='finished'&&v.lastResult&&<aside className="hv-turn-panel hv-last-turn">
          <span className="hv-step"><Flag size={17}/> آخر دور</span>
          <h2>{v.teams[v.lastResult.team].name}</h2>
          <p>{v.lastResult.reason}</p>
          {v.lastResult.question&&<dl>
            <dt>السؤال</dt><dd>{v.lastResult.question}</dd>
            <dt>الجواب الصحيح</dt><dd>{v.lastResult.answer}</dd>
          </dl>}
          {v.winningCells.length>0&&<p className="hv-connected-note"><Hexagon size={18}/>{n(v.winningCells.length)} خلايا متصلة بلون الفريق</p>}
        </aside>}
        {v.phase!=='finished'&&<div className="hv-turn-panel" ref={taskPanel}>
          <div className="hv-turn-tag" style={ink(acting.color)}><i/>{v.phase==='question'?'حق الإجابة لـ ':'دور '}{acting.name}</div>
          {v.phase==='board'&&<section className="hv-standby"><Layers3 size={28}/><h2>{armed==='shield'?'أي خلية تحمي؟':armed?'حدّد خلية الخصم':v.canChoose?'أي خلية نفتح؟':'اختيار الخلية'}</h2><p>{armed?'الخلايا ذات الإطار الذهبي متاحة لهذه البطاقة.':v.canChoose?'اختر مجالًا وقيمة من خلايا اللوحة المفتوحة.':'ينتظر الجميع اختيار فريق '+current.name+'.'}</p></section>}
          {v.phase==='question'&&v.active&&<Question key={[v.active.index,v.active.answeringTeam,v.active.secondTry==='retry'].join('/')} v={v} host={host} busy={busy||readOnly} send={send}/>}
          {v.phase==='result'&&v.lastResult&&<section className="hv-result" role="status"><span className="hv-result-icon">{v.lastResult.kind==='power'?<Shield/>:v.lastResult.correct?<Check/>:<X/>}</span><h2>{v.lastResult.reason}</h2>
            {v.lastResult.points!==0&&<b>{v.lastResult.points>0?'أضيفت ':'خُصمت '}{n(Math.abs(v.lastResult.points))} نقطة · {v.teams[v.lastResult.team].name}</b>}
            {v.lastResult.trappedBy!=null&&<p>الفريق المستهدف بالفخ · {v.teams[v.lastResult.team].name}</p>}{v.lastResult.answer&&<p>الإجابة الصحيحة · <strong>{v.lastResult.answer}</strong></p>}
            {canNext?<button className="hv-primary" disabled={busy} onClick={()=>send('next')}>الدور التالي <ArrowLeft size={16}/></button>:<p>بانتظار الفريق التالي…</p>}</section>}
          {controllers&&!readOnly&&['board','question'].includes(v.phase)&&<PowerCards mode="play" title={'مساعدات '+acting.name} selected={acting.powers} used={acting.powersUsed} allowed={v.options.powers} enabled={allowed} activeId={armed} disabled={busy} onChoose={usePower}/>}
          {armed==='trap'&&v.active&&<section className="hv-trap-pick" aria-label="تحديد الفريق المستهدف"><h3>على من تنصب الفخ؟</h3><p>ينتقل حق الإجابة إلى الفريق الذي تختاره ويبدأ له وقت كامل. يكسب الخلية إن أجاب صحيحًا، أو يخسر {n(v.active.value)} نقطة إن أخطأ أو انتهى وقته.</p>
            <div className="hv-pick-teams">{v.teams.filter(t=>t.id!==acting.id).map(t=><button type="button" key={t.id} aria-pressed={rival===t.id} onClick={()=>setRival(t.id)}>{t.name}</button>)}</div>
            <div className="hv-trap-confirm"><button className="hv-primary" disabled={rival===null||busy} onClick={()=>{if(rival===null)return;setTarget(null);void send('usePower',{power:'trap',targetTeam:rival});}}>تأكيد تحويل السؤال</button><button className="hv-link" onClick={()=>setTarget(null)}>إلغاء</button></div>
          </section>}
        </div>}
      </div>
      {v.history.length>0&&<details className="hv-history"><summary><History size={16}/>سجل الجولة · {n(v.history.length)}</summary><ol>{v.history.slice().reverse().map((entry,i)=><li key={i}><b>{v.teams[entry.team]?.name} · {entry.reason}</b>{entry.question&&<span>{entry.question}</span>}</li>)}</ol></details>}
    </>}
    {host&&!readOnly&&v.phase!=='finished'&&<div className="hv-end">{confirmEnd?<><span>إنهاء الجولة عند اللوحة الحالية؟</span><button className="hv-secondary" disabled={busy} onClick={()=>{setConfirmEnd(false);void send('finish');}}>إنهاء الآن</button><button className="hv-link" onClick={()=>setConfirmEnd(false)}>استمر باللعب</button></>:<button className="hv-link" onClick={()=>setConfirmEnd(true)}><Flag size={15}/>إنهاء الجولة</button>}</div>}
  </section>;
}
export default function HiveView({code,onExit}:{code:string;onExit:()=>void}){
  const {room,busy,error,loading,act}=useRoom(code);const [issue,setIssue]=useState('');
  const v=room?.kind==='hive'&&room.code===code?room.view as HiveRoomView:null;
  const stage=v?v.phase+'/'+v.history.length+'/'+v.winner:undefined;
  useStageSound(stage,v?.phase==='finished'?(v.winner==null?undefined:'finish'):v?.phase==='question'?'question':v?.phase==='result'?(v.lastResult?.correct?'hiveClaim':v.lastResult?.kind==='power'?'cardTurn':'wrong'):undefined,room?.host===true);
  async function send(action:string,payload:Record<string,unknown>={}){try{setIssue('');await act(action,payload);}catch(e){setIssue(e instanceof Error?e.message:'تعذّرت الحركة.');}}
  if(!v)return <div className="loading-state" role="status">{loading&&!error?<><span className="loader"/><p>نفتح لوحة الخلية…</p></>:<><p>{error||'تعذّر فتح الجلسة.'}</p><button className="button" onClick={onExit}>جلساتي</button></>}</div>;
  return <HiveRoomContent v={v} host={room!.host} readOnly={room!.readOnly} busy={busy} send={send} error={issue||error} code={code} onExit={onExit}/>;
}
