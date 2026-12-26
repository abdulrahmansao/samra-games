'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {ArrowLeft,ArrowRight,Check,Clapperboard,Clock3,Drama,Eye,EyeOff,Flag,LockKeyhole,Presentation,Radio,Trophy,UsersRound,X} from 'lucide-react';
import {useRoom} from '@/lib/room-client';
import {playGameCue,useStageSound} from '@/hooks/use-game-audio';
import {arabicNumber as n,difficultyLabels} from '@/lib/types';
import type {viewWords} from '@/lib/word-room';
import RoomInvite from '../RoomInvite';
import WordActorInvite from './WordActorInvite';
import WinnerStage from '../WinnerStage';
import WordGenreArt from './WordGenreArt';
import WordScenePicker from './WordScenePicker';

import './words.css';

type View=ReturnType<typeof viewWords>;
type Send=(action:string,payload?:Record<string,unknown>)=>Promise<void>;
function exportResults(v:View){
  const rows:(string|number)[][]=[['الجلسة',v.title],['الفريق','النقاط','تخمينات صحيحة','بطاقات لم تُخمّن'],...v.teams.slice().sort((a,b)=>b.points-a.points).map(t=>[t.name,t.points,t.correct,t.missed??0]),[],['اللاعب','الفريق','الأدوار','كلمات نجح في تمثيلها'],...v.players.filter(p=>p.teamId!=='audience').map(p=>[p.name,v.teams.find(t=>t.id===p.teamId)?.name??'',p.acted??0,p.solved??0]),[],['الجولة','الوقت','الحدث'],...v.log.map(e=>[e.round,new Date(e.time).toISOString(),e.text])];
  const csv=rows.map(row=>row.map(x=>{let value=String(x);if(typeof x==='string'&&/^[\s]*[=+@\-]/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"';}).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='نتائج-ولا-كلمة.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function Score({v,final=false}:{v:View;final?:boolean}){
  const ordered=v.teams.slice().sort((a,b)=>b.points-a.points);
  return <section className="wd-panel wd-scores"><span className="wd-label"><Flag size={15}/> لوحة النقاط</span><h2>{final?'الترتيب النهائي':'الفرق على المسرح'}</h2>
    {ordered.map(t=><div key={t.id} className="wd-team-score" data-current={!final&&t.id===v.teamId} style={{'--team-color':t.color} as CSSProperties}>
      <span className="wd-emblem">{final&&t.points===ordered[0].points?<Trophy size={17}/>:<UsersRound size={17}/>}</span>
      <span><b>{t.name}</b><small>{!final&&t.id===v.teamId?'دورهم الآن · ':''}{n(t.correct)} تخمين صحيح</small></span><strong>{n(t.points)}<small>نقطة</small></strong>
    </div>)}</section>;
}
function Lobby({v,host,id,send,busy,code}:{v:View;host:boolean;id:string;send:Send;busy:boolean;code:string}){
  const me=v.players.find(p=>p.id===id),options=<><option value="" disabled>اختر فريقًا</option>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}<option value="audience">شاشة الجمهور</option></>;
  if(v.mode==='host')return <section className="wd-panel wd-operator-lobby">
    <span className="wd-label"><Clapperboard size={16}/> شاشة المضيف</span><h1>{v.title}</h1>
    <p>اجمعوا الفرق حول الشاشة. في كل دور تختارون مجالًا ومستوى، ثم يمسح الممثّل وحده رمز بطاقته. بقية الفريق يخمّن بصوت عالٍ.</p>
    <div className="wd-operator-teams">{v.teams.map(t=><span key={t.id} style={{'--team-color':t.color} as CSSProperties}>{t.name}</span>)}</div>
    <p className="wd-tip">مجالات هذه الجلسة · {v.settings.categories.join('، ')}<br/>{n(v.settings.timer)} ثانية لكل مشهد</p>
    {host&&<><label className="wd-field">الفريق الذي يبدأ<select disabled={busy} value={v.teamId} onChange={e=>send('first',{teamId:e.target.value})}>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <button type="button" className="wd-primary" disabled={busy} onClick={()=>send('start')}><Clapperboard size={17}/>ابدأ المشهد الأول</button></>}
  </section>;
  return <div className="wd-layout"><section className="wd-panel"><span className="wd-label"><Radio size={16}/>غرفة الانتظار</span><h1>{v.title}</h1><p>ينضم الممثّل من جواله ويختار فريقه. للعرض على التلفزيون اختر «شاشة الجمهور».</p><p className="wd-tip">{v.settings.categories.join(' · ')}<br/>{v.settings.levels.map(l=>difficultyLabels[l]).join('، ')} · {n(v.settings.timer)} ثانية لكل بطاقة</p><RoomInvite code={code}/></section>
    <section className="wd-panel"><h2>{host?'توزيع الفرق':'مقعدك في الجلسة'}</h2>{!host&&<label className="wd-field">انضم إلى<select disabled={busy} value={me?.teamId??''} onChange={e=>send('joinTeam',{teamId:e.target.value})}>{options}</select></label>}
    <div className="wd-roster">{v.players.map(p=><div key={p.id}><b>{p.name}{v.teams.some(t=>t.captainId===p.id)&&<small> · القائد</small>}</b>{host?<select aria-label={'فريق '+p.name} disabled={busy} value={p.teamId??''} onChange={e=>send('joinTeam',{teamId:e.target.value,playerId:p.id})}>{options}</select>:<small>{v.teams.find(t=>t.id===p.teamId)?.name??(p.teamId==='audience'?'الجمهور':'بانتظار اختيار الفريق')}</small>}</div>)}
    {!v.players.length&&<p>بانتظار أول لاعب…</p>}</div>
    {host&&<><details className="wd-details"><summary>قادة الفرق</summary><div className="wd-fields">{v.teams.map(t=><label className="wd-field" key={t.id}>{t.name}<select disabled={busy||!t.captainId} value={t.captainId??''} onChange={e=>send('captain',{teamId:t.id,playerId:e.target.value})}><option value="" disabled>بانتظار لاعب</option>{v.players.filter(p=>p.teamId===t.id).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}</div></details><label className="wd-field">الفريق الذي يبدأ<select disabled={busy} value={v.teamId} onChange={e=>send('first',{teamId:e.target.value})}>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    <div className="wd-actions"><button className="wd-primary" disabled={busy} onClick={()=>send('start')}>ثبّت الفرق وابدأ <ArrowLeft size={16}/></button><button disabled={busy} onClick={()=>send('lock')}><LockKeyhole size={15}/>{v.joins?'أغلق الانضمام':'افتح الانضمام'}</button></div></>}</section></div>;
}
function AdminTools({v,send,busy}:{v:View;send:Send;busy:boolean}){
  const [team,setTeam]=useState(v.teamId),[points,setPoints]=useState(''),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(false);
  return <details className="wd-panel wd-tools"><summary>أدوات المضيف وسجل الأحداث</summary><p>تعديلات النقاط تُحفظ مع سببها.</p>
    <form className="wd-fields" onSubmit={e=>{e.preventDefault();void send('adjust',{teamId:team,delta:Number(points),reason});}}><label className="wd-field">الفريق<select value={team} onChange={e=>setTeam(e.target.value)}>{v.teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><label className="wd-field">نقاط موجبة أو سالبة<input type="number" value={points} min="-10000" max="10000" required onChange={e=>setPoints(e.target.value)}/></label><label className="wd-field">سبب التعديل<input required value={reason} maxLength={120} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy}>اعتمد التعديل</button></form>
    <ol className="wd-log">{v.log.slice(-15).reverse().map((e,i)=><li key={i}>{e.text}</li>)}</ol>
    {confirm?<div className="wd-actions"><span>إنهاء اللعبة واعتماد الترتيب الآن؟</span><button disabled={busy} onClick={()=>send('finish')}>نعم، أنهِ اللعبة</button><button onClick={()=>setConfirm(false)}>رجوع</button></div>:<button onClick={()=>setConfirm(true)}>إنهاء اللعبة مبكرًا</button>}</details>;
}
export default function WordView({code,onExit}:{code:string;onExit:()=>void}){
  const {room,act,refresh,busy,error}=useRoom(code),v=room?.view as View|undefined;
  const [message,setMessage]=useState(''),[present,setPresent]=useState(false),[visibleTurn,setVisibleTurn]=useState(''),[seconds,setSeconds]=useState(0);
  const expiring=useRef('');
  useStageSound(v?code+'-'+v.index+'-'+v.phase+'-'+v.stats.correct:undefined,
    v?.phase==='playing'?'curtain':v?.phase==='summary'&&v.stats.correct?'correct':v?.phase==='finished'?'finish':v?.phase==='ready'?'boardReady':undefined,room?.host===true);
  async function send(action:string,p:Record<string,unknown>={}){setMessage('');try{await act(action,p);}catch(e){setMessage((e as Error).message);}}
  useEffect(()=>{
    const hide=()=>{if(document.visibilityState==='hidden')setVisibleTurn('');};
    document.addEventListener('visibilitychange',hide);
    return ()=>document.removeEventListener('visibilitychange',hide);
  },[]);
  useEffect(()=>{setVisibleTurn('');setMessage('');},[v?.index,v?.phase]);
  useEffect(()=>{
    if(!v||v.phase!=='playing')return;
    const end=Date.now()+v.deadline-v.serverNow,key=String(v.deadline);
    function tick(){const remaining=Math.max(0,end-Date.now());setSeconds(Math.ceil(remaining/1000));
      if(remaining===0&&!busy&&expiring.current!==key){expiring.current=key;void act('expire').catch(()=>{expiring.current='';});}}
    tick();const timer=setInterval(tick,250);return()=>clearInterval(timer);
  },[act,busy,v?.phase,v?.deadline,v?.serverNow]);
  if(!v||!room)return <div className="wd-game wd-panel"><h2>{error?'تعذر فتح الجلسة':'نفتح جلسة ولا كلمة…'}</h2>{error&&<p>{error}</p>}<button onClick={()=>refresh()}>تحديث</button> <button onClick={onExit}>الرئيسية</button></div>;
  const host=room.host&&!present&&!room.readOnly,me=v.players.find(p=>p.id===room.playerId),actor=v.players.find(p=>p.id===v.actorId),actorDevice=room.playerId===v.actorId,team=v.teams.find(t=>t.id===v.teamId)!,mates=v.players.filter(p=>p.teamId===v.teamId),ownTurn=me?.teamId===v.teamId;
  const active=v.phase==='playing',paused=v.phase==='paused',inTurn=active||paused;const card=actorDevice&&!present&&active&&seconds>0?v.card:null;const turnId=code+'-'+v.index;
  const single=v.mode==='host',captain=team.captainId??v.actorId;
  const canChoose=single?host:!room.host&&!room.readOnly&&ownTurn&&room.playerId===captain;
  const invite=single&&host?v.actorInvite:null;
  const actorName=single?v.actorName||'ممثّل الفريق':actor?.name;
  const best=Math.max(...v.teams.map(t=>t.points)),winners=v.teams.filter(t=>t.points===best);
  const actBtn=(label:string,action:string,p:Record<string,unknown>={},primary=false)=><button className={primary?'wd-primary':''} disabled={busy} onClick={()=>send(action,p)}>{label}</button>;
  return <section className="wd-game wd-room" style={{'--team-color':team.color} as CSSProperties}><nav className="wd-nav"><button onClick={onExit}><ArrowRight size={16}/>الرئيسية</button><span>{v.title} · <b dir="ltr">{code}</b></span>
    {room.host&&v.phase!=='lobby'&&<button onClick={()=>{setPresent(!present);setVisibleTurn('');}}><Presentation size={16}/>{present?'العودة للتحكم':'شاشة الجمهور'}</button>}</nav>
    {(error||message)&&<p role="alert" className="wd-error">{message||error}</p>}
    {v.phase==='lobby'?<Lobby v={v} id={room.playerId} code={code} host={host} busy={busy} send={send}/>:v.phase==='finished'?<><WinnerStage title={(winners.length>1?'تعادل ':'فاز ')+winners.map(t=>t.name).join(' و ')} subtitle={n(best)+' نقطة في «'+v.title+'»'} color={winners[0]?.color}/><section className="wd-panel wd-finale">
      {v.players.some(p=>(p.solved??0)>0)&&<p>أكثر الممثلين مساهمة · {v.players.filter(p=>p.solved===Math.max(...v.players.map(x=>x.solved??0))).map(p=>p.name).join('، ')}</p>}
      <div className="wd-actions"><button onClick={()=>exportResults(v)}>تنزيل النتائج CSV</button>{host&&actBtn('العب مجددًا بنفس الفرق','replay',{},true)}</div></section><Score v={v} final/></>:
      <><section className="wd-phase wd-backstage"><div><span className="wd-label"><Clapperboard size={15}/>الجولة {n(v.round)} من {n(v.settings.rounds)}</span><h1 style={{borderInlineStartColor:team.color}}>{team.name}</h1><p>يمثّل <b>{actorName}</b>{v.scene?' · '+v.scene.category+' · '+difficultyLabels[v.scene.difficulty]:' · تمثيل صامت'}</p></div>{inTurn&&<strong className={'wd-clock'+(active&&seconds<=10?' wd-hurry':'')} role="timer"><Clock3 size={21}/>{n(paused?Math.ceil(v.remaining/1000):seconds)}<small>ثانية</small></strong>}</section>
      <div className="wd-layout"><section className="wd-panel wd-play">
      {v.phase==='ready'&&<><span className="wd-label">قبل بدء المؤقت</span>
        {v.scene?<div className="wd-scene-seal"><WordGenreArt category={v.scene.category}/><div><span>اختيار {team.name}</span><h2>{v.scene.category}</h2><b>{difficultyLabels[v.scene.difficulty]}</b></div><Check size={22}/></div>:
        canChoose?<WordScenePicker key={turnId} choices={v.choices} levels={v.settings.levels} busy={busy} withActor={single} confirm={(category,difficulty,actorName)=>send('chooseScene',{category,difficulty,actorName})}/>:
        <div className="wd-stage-message wd-wait"><Clapperboard size={38}/><h2>الفريق يختار مشهده</h2><p>{single?'يحدّد المضيف على هذه الشاشة اختيار الفريق.':<>بانتظار {v.players.find(p=>p.id===captain)?.name??'قائد الفريق'} ليختار المجال والمستوى من جواله.</>}</p></div>}
        {!single&&(host||ownTurn)&&<label className="wd-field wd-actor">ممثل الدور<select value={v.actorId} disabled={busy} onChange={e=>send('actor',{playerId:e.target.value})}>{mates.map(p=><option key={p.id} value={p.id} disabled={v.settings.rotate&&(p.acted??0)>Math.min(...mates.map(x=>x.acted??0))}>{p.name}</option>)}</select></label>}
        {invite&&<WordActorInvite code={code} invite={invite} now={v.serverNow} busy={busy} renew={()=>void send('renewActor')}/>}
        {host?<button className="wd-primary" disabled={busy||!v.scene||(single&&(!invite?.claimed||invite.expiresAt<=v.serverNow))} onClick={()=>send('begin')}><Clock3 size={16}/>{single?'ابدأ مؤقت التمثيل':'ابدأ المؤقت وأرسل البطاقة'}</button>:v.scene&&<p>ثُبّت اختيار الفريق. يبدأ المضيف الوقت بعد استعداد الممثّل.</p>}
      </>}
      {inTurn&&<><span className="wd-ticket-label"><Clapperboard size={14}/> مشهد {n(v.index+1)}</span>
        {card?<section className="wd-secret" key={turnId} data-open={visibleTurn===turnId}><div className="wd-ticket-frame" aria-hidden="true"/><WordGenreArt category={card.category}/>
          <span><EyeOff size={16}/>للممثّل وحده</span>
          {visibleTurn===turnId?<><small>{card.category} · {difficultyLabels[card.difficulty]}</small><h2>{card.word}</h2><small>{n(card.points)} نقطة</small><button onClick={()=>setVisibleTurn('')}><EyeOff size={15}/>إخفاء البطاقة</button></>:
            <><h2>بطاقتك جاهزة</h2><p>وجّه الشاشة نحوك، ثم اكشف العبارة وابدأ التمثيل.</p><button onClick={()=>{playGameCue('cardTurn');setVisibleTurn(turnId);}}><Eye size={15}/>اكشف بطاقتي</button></>}
        </section>:<div className="wd-stage-message wd-audience-scene"><WordGenreArt category={v.scene?.category??''}/><h2>{paused?'المؤقت متوقف':host?'هل خمّن الفريق؟':'خمّنوا من حركته!'}</h2>
          <p>{host?'اسمع تخمين الفريق. يؤكّد الممثّل لك إن طابق البطاقة، ثم تعتمد النتيجة.':'البطاقة تظهر على جوال الممثّل. شاهدوا الحركة وخمّنوا بصوت عالٍ.'}</p></div>}
        {invite&&<details className="wd-details"><summary>رمز الممثّل</summary><WordActorInvite code={code} invite={invite} now={v.serverNow} busy={busy} renew={()=>void send('renewActor')}/></details>}
        {active&&v.pending&&<p className="wd-tip" role="status"><Check size={16}/>أبلغ الفريق عن تخمين وينتظر قرار المضيف.</p>}
        <div className="wd-actions wd-judgement">{host&&active&&<><button className="wd-yes" disabled={busy} onClick={()=>send('correct')}><Check size={19}/>خمّنوا صح</button><button className="wd-no" disabled={busy} onClick={()=>send('reject')}><X size={19}/>لم يخمّنوا</button></>}
        {active&&!room.host&&ownTurn&&(actorDevice||team.captainId===room.playerId)&&!v.pending&&actBtn('أبلغ المضيف بالتخمين','guess',{},true)}
        {host&&active&&actBtn('إيقاف مؤقت','pause')}{host&&paused&&actBtn('استأنف المؤقت','resume',{},true)}</div></>}
      {v.phase==='summary'&&<><span className="wd-label">حصيلة المشهد</span>
        <div className={'wd-stage-message '+(v.stats.correct?'wd-solved':'')}>{v.stats.correct?<Check size={35}/>:<X size={32}/>}<h2>{v.reason}</h2>
          {v.awaitingJudgement?<p>هل خمّن الفريق البطاقة قبل نهاية الوقت؟</p>:<p>{team.name} · {n(v.stats.points)} نقطة لهذا الدور</p>}</div>
        <div className="wd-actions">{host&&(v.awaitingJudgement?<>{actBtn('نعم، خمّنوا قبل الوقت','correct',{},true)}{actBtn('لم يخمّنوا','reject')}</>:actBtn('الدور التالي','next',{},true))}</div>
      </>}</section><Score v={v}/></div>{host&&<AdminTools v={v} send={send} busy={busy}/>}</>}
  </section>;
}
