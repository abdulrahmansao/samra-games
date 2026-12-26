'use client';

import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Award, BellRing, Check, CheckCircle2,
  ChevronLeft, CircleHelp, Clock3, Crown, Download, Eye, EyeOff, Flag, Grid2X2, Layers, ListChecks, LockKeyhole, MessageCircle, Monitor, TimerReset, Scissors, CornerUpLeft, HandCoins, PhoneCall,
  Play, Plus, Radio, RefreshCw, Repeat2, RotateCcw, Scale, Settings2, ShieldCheck, Hand, MicOff,
  Shuffle, SkipForward, Trophy, UsersRound, X, Zap,
} from 'lucide-react';
import RoomInvite from '../RoomInvite';
import CategoryArt from '../CategoryArt';
import QuizBoardArt from './QuizBoardArt';
import QuizGoalFields from './QuizGoalFields';
import PowerCardFace from './PowerCardFace';
import QuizLoadout, {quizHasPower} from './QuizLoadout';
import {useGameAudio} from '@/hooks/use-game-audio';
import {ownAudio,invalidatePendingEffects} from '@/lib/game-audio';
import {roomAudioCue} from '@/lib/room-audio-policy';
import WinnerStage from '../WinnerStage';
import { useRoom } from '@/lib/room-client';
import { arabicNumber as n, difficultyLabels } from '@/lib/types';
import type { QuizRoomView, QuizTeam, QuizSeat } from '@/lib/quiz-room';
import './team-quiz.css';
import './quiz-arena.css';

type Send = (action: string, payload?: Record<string, unknown>) => Promise<boolean>;
type Common = { v: QuizRoomView; host: boolean; busy: boolean; send: Send };
const cssTeam = (t?: QuizTeam) => ({ '--tq-team': t?.color || 'var(--primary)' } as CSSProperties);
const phaseNames: Record<QuizRoomView['phase'], string> = { lobby: 'ردهة الفرق', board: 'اختيار الخلية', prepared: 'قبل كشف السؤال', question: 'السؤال مفتوح', steal: 'فرصة السرقة', result: 'نتيجة السؤال', roundEnd: 'ختام الجولة', finished: 'الترتيب النهائي' };
function teamName(v: QuizRoomView, id: string | null | undefined) { return v.teams.find(t => t.id === id)?.name || 'غير محدد'; }
function presence(player: QuizSeat): string {
  const connected = (player as QuizSeat & { connected?: boolean }).connected;
  return connected === undefined ? '' : connected ? 'متصل الآن' : 'غير متصل الآن';
}
function timeLabel(ms: number) { const sec = Math.max(0, Math.ceil(ms / 1000)); return n(Math.floor(sec / 60)) + ':' + (sec % 60).toLocaleString('ar-SA', { minimumIntegerDigits: 2 }); }
function Pill({ children }: { children: ReactNode }) {  
return <span className="tq-pill">{children}
  </span>;
}
function TeamTag({ team }: { team: QuizTeam }) {  
return <span style={cssTeam(team)} className="tq-team-tag">
    <i />{team.name}
  </span>;
}
function ScoreStrip({v}:{v:QuizRoomView}){
  return <div className="sq-scorestrip" role="list" aria-label="النقاط المباشرة">{v.order.map(id=>{
    const team=v.teams.find(t=>t.id===id);
    if(!team)return null;
    const current=v.turnTeamId===id && v.phase!=='finished' && v.phase!=='roundEnd';
    return <div key={id} className="sq-scoreline" role="listitem" data-current={current||undefined} style={cssTeam(team)}>
      <div className="sq-score-name"><i aria-hidden="true"/><strong>{team.name}</strong></div>
      <div className="sq-score-value"><b>{n(team.score)}</b><small>نقطة</small></div>
      {current&&<span className="sq-onturn"><Play size={10} fill="currentColor"/>الدور الآن</span>}
    </div>;
  })}</div>;
}
function TeamSelect({ teams, value, onChange, label, disabled = false }: { teams: QuizTeam[]; value: string; onChange: (id: string) => void; label: string; disabled?: boolean }) {
  return <label className="tq-field">{label}<select value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>{!value && <option value="">اختر فريقًا</option>}
    {teams.map(t =>
      <option key={t.id} value={t.id}>{t.name}
      </option>)}
  </select>
  </label>;
}
function OrderEditor({ v, busy, send }: Pick<Common, 'v' | 'busy' | 'send'>) {
  function move(index: number, by: number) { const order = [...v.order]; const other = index + by; if (other < 0 || other >= order.length) return;[order[index], order[other]] = [order[other], order[index]]; void send('setOrder', { order }); }
  return <details className="tq-detail">
    <summary>
      <Shuffle size={16} />ترتيب اللعب</summary>
    <div className="tq-detail-content">
      <TeamSelect teams={v.teams} value={v.turnTeamId} onChange={teamId => void send(v.phase === 'lobby' ? 'setFirst' : 'setTurn', { teamId })} label={v.phase === 'lobby' ? 'الفريق الذي يبدأ' : 'صاحب الدور'} disabled={busy} />
      <ol className="tq-order">{v.order.map((id, i) =>
        <li key={id}>
          <span>{n(i + 1)}
          </span>
          <b>{teamName(v, id)}
          </b>
          <button type="button" aria-label={'تقديم ' + teamName(v, id)} disabled={busy || i === 0} onClick={() => move(i, -1)}>
            <ArrowUp size={14} />
          </button>
          <button type="button" aria-label={'تأخير ' + teamName(v, id)} disabled={busy || i === v.order.length - 1} onClick={() => move(i, 1)}>
            <ArrowDown size={14} />
          </button>
        </li>)}
      </ol>
      <button className="tq-secondary" disabled={busy} onClick={() => send('setOrder', { shuffle: true })}>
        <Shuffle size={15} />قرعة الترتيب</button>
    </div>
  </details>;
}
function Lobby({ v, host, busy, send, code, present }: { code: string; present: boolean } & Common) {
  if (v.options.mode==='verbal') return <section className="tq-panel tq-host-lobby">
    <span className="tq-eyebrow"><Monitor size={15}/>وضع المضيف · شاشة واحدة</span>
    <h1>{v.title}</h1><p>الفرق تجيب شفهيًا. تختار الخلية عن الفريق صاحب الدور، وتكشف السؤال وتعتمد الإجابة من هنا.</p>
    <div className="tq-host-roster">{v.teams.map(t=><TeamTag key={t.id} team={t}/>)}</div>
    {host&&!present&&<><QuizLoadout v={v} host={host} busy={busy} send={send}/><OrderEditor v={v} busy={busy} send={send}/><button className="tq-primary" disabled={busy} onClick={()=>send('start')}><Play size={17}/>ابدأ اللعب</button></>}
  </section>;
  const unassigned = v.players.filter(p => !p.teamId);
  return <div className="tq-lobby">
    <section className="tq-panel tq-invite-panel">
      <span className="tq-eyebrow">
        <Radio size={16} />غرفة تحدّي سمرة</span>
      <h1>{v.title}
      </h1>
      <p>{host ? 'اعرض الرمز للّاعبين. بعد انضمامهم، راجع الفرق واختر من يبدأ.' : 'اختر الفريق الذي ستلعب معه. ستظهر الأسئلة على هاتفك وقت التحدّي.'}
      </p>
      <RoomInvite code={code} />
      <div className="tq-meta">
        <span>
          <UsersRound size={15} />{n(v.players.length)} لاعبًا</span>
        <span>
          <Trophy size={15} />{n(v.teams.length)} فرق</span>
        <span>
          <Layers size={15} />{n(v.options.rounds)} جولات</span>
      </div>
    </section>
    <section className="tq-panel">
      <div className="tq-title">
        <UsersRound />
        <div>
          <h2>{host ? 'توزيع اللاعبين' : 'فريقك في التحدّي'}
          </h2>
          <p>{host ? 'انقل اللاعبين بين الفرق، وحدد قائدًا لكل فريق.' : 'القائد يحمل علامة التاج.'}
          </p>
        </div>
      </div>
      <div className="tq-rosters">{v.teams.map(team => {
        const members = v.players.filter(p => p.teamId === team.id); const own = v.self?.teamId === team.id;
        const mayChoose = !host && !!v.self && (!v.self.teamId || v.options.allowTeamSwitch) && !own;
        return <section className="tq-roster" key={team.id} style={cssTeam(team)}>
          <header>
            <TeamTag team={team} />
            <small>{n(members.length)} لاعبين</small>
          </header>
          <div className="tq-members">
            {members.length ? members.map(p =>
              <span className="tq-member" key={p.id} title={presence(p)}>{presence(p) && <i aria-label={presence(p)} className={presence(p) === 'متصل الآن' ? 'tq-online-dot' : 'tq-offline-dot'} />}
                {p.captain && <Crown size={13} />}
                {p.name}{p.id === v.self?.id && <small>أنت</small>}
              </span>) : <small>بانتظار لاعبي الفريق</small>}
          </div>{!host && <button className={own ? 'tq-selected' : 'tq-secondary'} disabled={busy || !mayChoose} onClick={() => send('chooseTeam', { teamId: team.id })}>{own ? <>
            <Check size={14} />فريقك</> : <>
            <Plus size={14} />انضم للفريق</>}
          </button>}
        </section>;
      })}
      </div>
      {unassigned.length > 0 && <p className="tq-note">بانتظار اختيار الفريق: {unassigned.map(p => p.name).join('، ')}
      </p>}
      {host && !present && <>
        <details className="tq-detail"><summary><Crown size={16}/>تعديل القادة وتوزيع اللاعبين</summary><div className="tq-lobby-admin">{v.players.map(p =>
          <div className="tq-seat-row" key={p.id}>
            <b>{p.name}{presence(p) && <small className="tq-presence">{presence(p)}
            </small>}
            </b>
            <select aria-label={'فريق ' + p.name} value={p.teamId || ''} disabled={busy} onChange={e => send('movePlayer', { playerId: p.id, teamId: e.target.value })}>
              <option value="" disabled>بدون فريق</option>{v.teams.map(t =>
                <option key={t.id} value={t.id}>{t.name}
                </option>)}
            </select>
            <button title={p.captain ? 'قائد الفريق' : 'تعيين قائد'} aria-label={'تعيين ' + p.name + ' قائدًا'} disabled={busy || p.captain || !p.teamId} className={'tq-icon' + (p.captain ? ' on' : '')} onClick={() => send('setCaptain', { playerId: p.id, teamId: p.teamId })}>
              <Crown size={16} />
            </button>
          </div>)}
        </div>
        </details><OrderEditor v={v} busy={busy} send={send} />{v.teams.some(t => !v.players.some(p => p.teamId === t.id)) && <p className="tq-note">يحتاج كل فريق إلى لاعب واحد على الأقل قبل البداية.</p>}<div className="tq-buttons">
          <button className="tq-primary" disabled={busy || unassigned.length > 0 || v.teams.some(t => !v.players.some(p => p.teamId === t.id))} onClick={() => send('start')}>
            <Play size={17} />ثبّت الفرق وابدأ</button>
          <button className="tq-secondary" disabled={busy} onClick={() => send('lockJoin', { locked: !v.joinLocked })}>
            <LockKeyhole size={16} />{v.joinLocked ? 'إعادة فتح الانضمام' : 'إيقاف الانضمام'}
          </button>
        </div>
      </>}
      {!host&&!present&&<QuizLoadout v={v} host={host} busy={busy} send={send}/>}
      {!host && <p className="tq-note">
        <Clock3 size={15} />{v.self?.teamId ? 'أنت جاهز. انتظر إشارة المضيف.' : 'اختر فريقًا قبل بدء المسابقة.'}
      </p>}
    </section>
  </div>;
}
function Board({v,host,busy,send,present}:Common & {present:boolean}) {
  const canPick=!present&&(v.options.mode==='verbal'?host:!!v.self?.captain&&v.self.teamId===v.turnTeamId);
  const team=v.teams.find(t=>t.id===v.turnTeamId);
  const teamLabel=team?.name||'الفريق';
  const openCount=v.slots.filter(slot=>slot.status==='open').length;
  const statusLabel={open:'متاحة',used:'مستخدمة',reserved:'محجوزة',empty:'غير متاحة'} as const;
  function jumpToConsole(){
    const consolePanel=document.getElementById('tq-session-console');
    consolePanel?.focus({preventScroll:true});
    consolePanel?.scrollIntoView({block:'start'});
  }
  return <section className="tq-panel tq-board-panel sq-arena" aria-label="لوحة اختيار السؤال">
    <header className="sq-board-head" style={cssTeam(team)}>
      <div className="sq-board-title">
        <span className="sq-board-label"><Layers size={14}/> لوحة الجولة {n(v.round)}</span>
        <h2><i aria-hidden="true"/>{teamLabel}، اختاروا السؤال</h2>
        <p>{canPick?'اختر فئة واضغط قيمة السؤال على أحد جانبيها.':'الدور الآن لـ'+teamLabel+'. '+(v.options.mode==='verbal'?'يختار المضيف الخلية من شاشته.':'يختار قائد الفريق الخلية من جواله.')}</p>
      </div>
      <div className="sq-board-meter"><Grid2X2 size={18}/><span><b>{n(openCount)}</b><small>خلية متاحة</small></span></div>
    </header>
    <div className="sq-legend"><span><i className="sq-live-mark" aria-hidden="true"/> متاحة</span><span><Check size={13}/> مستخدمة</span>
      {!present&&<button type="button" className="sq-tools-jump" onClick={jumpToConsole}><Settings2 size={14}/>{host?'أدوات المضيف':'لوحة الفريق'}</button>}
    </div>
    <div className="sq-board-grid" data-count={v.categories.length}>{v.categories.map((category,categoryIndex)=>{
      const slots=v.slots.filter(s=>s.categoryId===category.id);
      const remaining=slots.filter(s=>s.status==='open').length;
      const paired=new Map<number,typeof slots>();
      for(const slot of slots){const pair=paired.get(slot.value)??[];pair.push(slot);paired.set(slot.value,pair);}
      const ordered=Array.from(paired.entries()).sort(([a],[b])=>a-b);
      const color=/^#[a-f\d]{6}$/i.test(category.color??'')?category.color:'#438476';
      const rail=(side:0|1)=>{
        const wing=side===0?'يمين':'يسار';
        return <div className="sq-point-rail" role="group" aria-label={'قيم '+wing+' بطاقة '+category.name}>
          {ordered.flatMap(([,pair])=>pair.filter((_,i)=>i%2===side).map(slot=>{
            const label=category.name+'، '+n(slot.value)+' نقطة، '+wing+' البطاقة، '+statusLabel[slot.status];
            return <button key={slot.id} type="button" data-state={slot.status} disabled={busy||!canPick||slot.status!=='open'}
              aria-label={label} title={label} onClick={()=>void send('reserve',{slotId:slot.id})}>
              {slot.status==='used'?<Check size={12}/>:slot.status==='reserved'?<LockKeyhole size={12}/>:slot.status==='empty'?<span aria-hidden="true">—</span>:null}
              <b>{n(slot.value)}</b>
            </button>;
          }))}
        </div>;
      };
      return <article className="tq-board-card sq-ticket" key={category.id} style={{'--sq-cat':color} as CSSProperties}
        data-exhausted={remaining===0||undefined} aria-label={category.name}>
        {rail(0)}
        <div className="sq-stamp">
          <span className="sq-ticket-id" aria-hidden="true">{n(categoryIndex+1).padStart(2,'٠')}</span>
          <div className="sq-stamp-art"><QuizBoardArt category={category}/></div>
          <div className="sq-stamp-name"><h3>{category.name}</h3><span>{remaining?n(remaining)+' متاحة':'اكتملت الفئة'}</span></div>
        </div>
        {rail(1)}
      </article>;
    })}</div>
  </section>;
}
function Prepared({v,host,busy,send,present}:Common & {present:boolean}){
  const a=v.active!, team=v.teams.find(t=>t.id===a.originalTeam)!;
  const rivals=v.teams.filter(t=>t.id!==team.id);
  const [target,setTarget]=useState(rivals[0]?.id||'');
  const controls=!present&&(v.options.mode==='verbal'?host:!!v.self?.captain&&v.self.teamId===team.id);
  return <section className="tq-panel tq-prepared">
    {controls&&<button type="button" className="tq-close-prepared" aria-label="إغلاق والعودة لاختيار خلية أخرى" disabled={busy} onClick={()=>send('cancel')}><X size={20}/></button>}
    <div className="tq-seal"><LockKeyhole size={31}/></div><span className="tq-overline">قبل كشف السؤال</span><h1>{a.category}</h1>
    <div className="tq-center-pills"><Pill>{n(a.value)} نقطة</Pill><Pill>{difficultyLabels[a.level]}</Pill><TeamTag team={team}/></div>
    {!controls?<p>{v.options.mode==='verbal'?'المضيف يستعد لكشف السؤال.':'الخلية محجوزة. قائد '+team.name+' يستعد لكشف السؤال.'}</p>:<>
      {v.tieBreak?<p>سؤال فاصل للفرق المتعادلة.</p>:<>
      {(quizHasPower(v,team,'pit')||quizHasPower(v,team,'double'))&&<div className="tq-card-plans">
        <span className="tq-overline">{v.options.mode==='verbal'?'بطاقات قبل كشف السؤال':'قرار خاص بقائد الفريق'}</span>
        <p className="power-deck-lead">يمكن تفعيل كل بطاقة مرة واحدة في الجلسة.</p>
        <div className="power-deck-grid">
          {quizHasPower(v,team,'pit')&&<div className="tq-card-with-target">
            <AssistTile label="الحفرة" tone="amber" icon={<Layers/>} timing="قبل السؤال" disabled={busy||team.used.pit||a.pit}
              description="اختر فريقًا منافسًا. إذا أجاب فريقك صح، تكسب النقاط نفسها التي يخسرها خصمك، حتى لو صار رصيده بالسالب."
              status={a.pit?'الحفرة مثبّتة · '+teamName(v,a.pitTarget??target):team.used.pit?'استُخدمت في هذه الجلسة':'ثبّت الحفرة'} onClick={()=>send('pit',{teamId:target})}/>
            {rivals.length>1&&!team.used.pit&&!a.pit&&<TeamSelect teams={rivals} value={target} label="الفريق المستهدف" onChange={setTarget} disabled={busy}/>}
          </div>}
          {quizHasPower(v,team,'double')&&<AssistTile label="مضاعفة النقاط" tone="violet" icon={<Zap/>} timing="قبل السؤال" disabled={busy||team.used.double||a.doubled}
            description="فعّلها قبل كشف السؤال. إذا أجاب فريقك صح، تحصل على ضعف نقاط السؤال."
            status={a.doubled?'المضاعفة مثبّتة':team.used.double?'استُخدمت في هذه الجلسة':'ضاعف النقاط'} onClick={()=>send('double')}/>}
        </div>
      </div>}
      </>}
      <TacticalPowers v={v} host={host} busy={busy} send={send} present={present}/>
      <button className="tq-primary" disabled={busy} onClick={()=>send('open')}><Play size={17}/>كشف السؤال</button>
    </>}
  </section>;
}

function useRoomTime(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const localStart = performance.now();
    const tick = () => setNow(serverNow + performance.now() - localStart);
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [serverNow]);
  return now;
}
function ElapsedClock({ v, now }: { v: QuizRoomView; now: number }) {
  const a = v.active!;
  const call = a.friendUntil && a.friendUntil > now;
  const ms = call ? a.friendUntil! - now : a.paused ? a.remainingMs : a.deadline === null ? a.remainingMs : a.deadline - now;
  return <div className={'tq-clock' + (ms <= 5000 && !a.paused ? ' urgent' : '')}>
    <Clock3 size={17} />
    <b>{timeLabel(ms)}
    </b>
    <small>{call ? 'اتصال الصديق' : a.revealed ? 'كُشفت الإجابة' : a.paused ? 'الوقت مجمّد' : ms <= 0 ? 'انتهى الوقت' : a.locked ? 'الإجابة مقفلة' : 'زمن الإجابة'}
    </small>
  </div>;
}
function AssistTile({label,description,icon,disabled,onClick,tone,timing='أثناء السؤال',status}:{label:string;description:string;icon:ReactNode;disabled:boolean;onClick:()=>void;tone:string;timing?:string;status?:string}){
  return <button type="button" className="power-deck-entry" disabled={disabled} onClick={onClick}>
    <PowerCardFace icon={icon} tone={tone} name={label} timing={timing} description={description}
      status={status??(disabled?'غير متاحة الآن':'تفعيل البطاقة')}/>
  </button>;
}
function TacticalPowers({v,host,busy,send,present}:Common&{present:boolean}){
  const a=v.active!, owner=v.teams.find(t=>t.id===a.originalTeam)!;
  const [target,setTarget]=useState(''),[playerId,setPlayerId]=useState('');
  const controls=!present&&!v.tieBreak&&(v.options.mode==='verbal'?host:!!v.self?.captain&&v.self.teamId===owner.id);
  if(!controls||(!quizHasPower(v,owner,'block')&&!quizHasPower(v,owner,'silence')))return null;
  const rivals=v.teams.filter(t=>t.id!==owner.id&&t.id!==a.blockedTeamId&&(v.phase==='prepared'||a.transferTargets.includes(t.id)));
  const players=v.players.filter(p=>rivals.some(t=>t.id===p.teamId));
  const selectedTeam=rivals.some(t=>t.id===target)?target:rivals[0]?.id??'';
  const selectedPlayer=players.some(p=>p.id===playerId)?playerId:players[0]?.id??'';
  const closed=a.locked||a.revealed||a.judgedWrong||a.paused||!!a.friendUntil||!!a.bellWinner||a.receivedTeamIds.length>0||a.answerTeam!==owner.id;
  return <div className="ql-tactical"><div className="power-deck-grid">
    {quizHasPower(v,owner,'block')&&<div className="tq-card-with-target"><AssistTile label="بلوك" icon={<Hand/>} tone="rose" timing="قبل أول إجابة" description="امنع فريقًا منافسًا من الإجابة أو ضغط الجرس أو سرقة هذا السؤال. ينتهي المنع مع السؤال."
      disabled={busy||closed||!!owner.used.block||!selectedTeam} status={a.blockedTeamId?'مفعّلة على '+teamName(v,a.blockedTeamId):owner.used.block?'استُخدمت في هذه الجلسة':'فعّل البلوك'} onClick={()=>send('block',{teamId:selectedTeam})}/>
      {!owner.used.block&&rivals.length>0&&<TeamSelect teams={rivals} value={selectedTeam} label="الفريق الذي سيُمنع" onChange={setTarget} disabled={busy||closed}/>}</div>}
    {quizHasPower(v,owner,'silence')&&<div className="tq-card-with-target"><AssistTile label="سكت لاعب" icon={<MicOff/>} tone="violet" timing="قبل أول إجابة" description="اختر لاعبًا منافسًا ليلتزم الصمت. يتعطل جرسه وإرسال إجابته حتى نهاية السؤال."
      disabled={busy||closed||!!owner.used.silence||!selectedPlayer} status={a.silencedPlayerId?'مفعّلة على '+(v.players.find(p=>p.id===a.silencedPlayerId)?.name??'اللاعب'):owner.used.silence?'استُخدمت في هذه الجلسة':'حدّد اللاعب وفعّل'} onClick={()=>send('silence',{playerId:selectedPlayer})}/>
      {!owner.used.silence&&players.length>0&&<label className="tq-field">اللاعب المستهدف<select value={selectedPlayer} disabled={busy||closed} onChange={e=>setPlayerId(e.target.value)}>{players.map(p=><option key={p.id} value={p.id}>{p.name} · {teamName(v,p.teamId)}</option>)}</select></label>}</div>}
  </div></div>;
}
function BellPad({v,host,present,busy,send,expired,now}:{v:QuizRoomView;host:boolean;present:boolean;busy:boolean;send:Send;expired:boolean;now:number}){
  const a=v.active!,winner=a.bellWinner, mine=!!winner&&winner.playerId===v.self?.id;
  const [pending,setPending]=useState(false),inFlight=useRef(false);
  const countdown=Math.max(0,Math.ceil(((a.bellOpensAt??0)-now)/1000));
  const canPress=(a.canBuzz||a.bellEligible)&&!countdown&&!expired&&!winner&&!present&&!host;
  async function press(){
    if(!canPress||busy||inFlight.current)return;
    inFlight.current=true;setPending(true);
    try{await send('bell');}finally{inFlight.current=false;setPending(false);}
  }
  return <section className={'tq-bell-pad '+(winner?'claimed':'waiting')} aria-label="جرس الأسبقية">
    <div className="tq-bell-announcement" aria-live="polite" aria-atomic="true">
      <span className="tq-bell-mark"><BellRing size={24}/></span>
      <div><small>جرس الأسبقية</small>
        <strong>{winner?winner.playerName+' · '+winner.teamName:pending?'جارٍ إرسال ضغطتك…':countdown?'يفتح الجرس خلال '+n(countdown):expired||a.locked||a.revealed?'أُغلق الجرس':'الجرس مفتوح'}</strong>
        <p>{winner?mine?'الجرس لك! أجب الآن قبل انتهاء وقت الإجابة.':'وصلت ضغطته أولًا. حق الإجابة له وحده.':countdown?'اقرؤوا السؤال. يُفتح الجرس في موعد موحّد للجميع.':v.options.captainOnly?'ننتظر أول ضغطة من قادة الفرق.':'ننتظر أول ضغطة من اللاعبين.'}</p>
      </div>
    </div>
    {!winner&&!host&&!present&&<button type="button" className="tq-bell-button" disabled={!canPress||busy||pending} onPointerDown={e=>{if(e.button===0&&e.isPrimary)void press();}} onClick={e=>{if(e.detail===0)void press();}}>
      <BellRing size={26}/>{pending?'نرسل ضغطتك…':countdown?'استعدّ للجرس':'اضغط الجرس'}</button>}
  </section>;
}
function QuestionPanel({ v, host, busy, send, present }: { present: boolean } & Common) {
  const a = v.active!;
  const answering = v.teams.find(t => t.id === a.answerTeam)!;
  const self = v.self;
  const [text, setText] = useState('');
  const [target, setTarget] = useState(''),[thief,setThief]=useState('');
  const [judgeSelection, setJudgeSelection]=useState('');
  const [reason, setReason] = useState('');
  const sendingAnswer=useRef(false);
  const [revealHost, setRevealHost] = useState(false);
  useEffect(()=>{setRevealHost(false);},[present,a.slotId,a.prompt]);
  const now = useRoomTime(v.serverNow);
  const [toolsOpen, setToolsOpen] = useState(false);
  const complete = a.revealed || a.locked || a.judgedWrong;
  const expired = !!a.deadline && now >= a.deadline && !a.paused;
  const broadcast=v.options.mode==='buzzer', bell=v.options.mode==='bell';
  const eligibleTeams=v.tieBreak?v.teams.filter(t=>v.tiedTeamIds.includes(t.id)&&!a.tieMisses.includes(t.id)):broadcast?v.teams:v.teams.filter(t=>t.id===a.answerTeam);
  const judgeId=bell?a.bellWinner?.teamId:eligibleTeams.some(t=>t.id===judgeSelection)?judgeSelection:eligibleTeams[0]?.id;
  const isTeam=bell?!!self&&a.bellWinner?.playerId===self.id:!!self?.teamId&&eligibleTeams.some(t=>t.id===self.teamId);
  const permitted=isTeam&&(bell|| (broadcast?!v.options.captainOnly||self?.captain:self?.captain));
  const ownReply=self?a.submissions.find(s=>s.playerId===self.id):undefined;
  const submitted=!!ownReply;
  const frozen=a.paused||!!a.friendUntil&&a.friendUntil>now;
  const closed=expired||complete||frozen;
  const mayAnswer=!host&&(!a.charade||a.performerId!==self?.id)&&permitted&&!closed&&(a.answerAllowed??!submitted)&&v.options.mode!=='verbal';
  const canRecord=host&&!present&&v.options.mode==='verbal'&&!a.charade&&!closed&&!!judgeId&&(a.answerAllowed??true);
  const controller=v.options.mode==='verbal'?host:!!self?.captain&&self.teamId===a.answerTeam;
  const canHelp=!v.tieBreak&&!broadcast&&(!bell||!!a.bellWinner)&&!present&&!complete&&!expired&&!a.receivedTeamIds.includes(a.answerTeam)&&controller;
  const ownsDirectedTools = !v.tieBreak&&!broadcast&&(!bell||!!a.bellWinner)&&controller;
  const extendTeam = broadcast?v.teams.find(t=>t.id===self?.teamId&&self?.captain):ownsDirectedTools?answering:null;
  const otherTeams = v.teams.filter(t => (a.transferTargets??[]).includes(t.id));
  const recipient = otherTeams.some(t => t.id === target) ? target : otherTeams[0]?.id || '';
  const thieves=a.stealTargets?v.teams.filter(t=>a.stealTargets!.includes(t.id)):otherTeams.filter(t=>!t.used.steal);
  const stealId=thieves.some(t=>t.id===thief)?thief:'';
  const canOfferSteal=host&&!broadcast&&!bell&&!v.tieBreak&&v.options.enableSteal;
  const stealPoints=Math.round(a.value*v.options.stealRate/100);
  const reviewTeam=v.options.mode==='verbal'&&host?answering:v.teams.find(t=>t.id===self?.teamId);
  const canReview=!v.tieBreak&&quizHasPower(v,reviewTeam,'review')&&(v.options.mode==='verbal'?host:!host&&!!self?.teamId&&(!v.options.captainOnly||self.captain));
  const hasChoices = a.options.length >= 2;
  const charade = a.charade;
  const secretWord = a.performanceWord;
  const shownRemoved = present && v.options.mode!=='verbal' ? [] : a.removed;
  const selectedAnswer = a.submissions.filter(s=>self?s.playerId===self.id:s.teamId===judgeId).at(-1)?.text??'';
  const retryActive=a.retryTeamId===judgeId;
  const retryPending=!!a.retryTeamId&&a.retryRemaining===0&&!closed;
  async function judge(correct:boolean){
    if(await send('judge',{correct,teamId:judgeId,...(retryActive?{text:text.trim()}:{})}))setText('');
  }
  async function sendAnswer(value:string){
    const reply=value.trim();
    if(!reply||busy||sendingAnswer.current||(!mayAnswer&&!canRecord))return;
    sendingAnswer.current=true;
    try{if(await send('answer',canRecord?{text:reply,teamId:judgeId}:{text:reply}))setText('');}
    finally{sendingAnswer.current=false;}
  }
  const submit=(event:FormEvent)=>{event.preventDefault();void sendAnswer(text);};
  return <section className="tq-active-stack">
    <section className="tq-question">
      <div className="tq-question-top">
        <span className="tq-overline">{a.category} · السؤال {n(v.number)}
        </span>
        <ElapsedClock v={v} now={now} />
      </div>
      <div className="tq-center-pills">
        {v.tieBreak?<Pill>فاصل مشترك للفرق المتعادلة</Pill>:broadcast?<Pill>الجواب الأسرع · لجميع الفرق</Pill>:bell?<Pill>الجرس · أول من يضغط يجيب</Pill>:<TeamTag team={answering} />}
        <Pill>{n(a.value)} نقطة</Pill>
        <Pill>{phaseNames[v.phase]}
        </Pill>{!present && a.doubled && <Pill>نقاط مضاعفة</Pill>}
        {a.stolen && <Pill>السارق {answering.name} · {n(stealPoints)} نقطة</Pill>}
      </div>
      <h1>{a.prompt || 'السؤال محجوب'}
      </h1>
      {host&&!present&&a.hostSolution&&!a.solution&&<div className="tq-private" aria-label="جواب المضيف الخاص">
        <button type="button" className="tq-secondary" aria-expanded={revealHost} onClick={()=>setRevealHost(!revealHost)}>{revealHost?<EyeOff size={16}/>:<Eye size={16}/>}{revealHost?'إخفاء الجواب':'إظهار الجواب لي فقط'}</button>
        {revealHost&&<div role="status"><small>ظاهر لك فقط · شاشة البث واللاعبون لا يرونه</small><p><b>{a.hostSolution}</b>{a.hostExplanation&&<> · {a.hostExplanation}</>}</p></div>}
      </div>}
      {host&&!present&&v.phase==='question'&&!a.revealed&&!a.judgedWrong&&<details className="tq-swap-box">
        <summary><Shuffle size={15}/>تبديل السؤال</summary>
        <div><label>سبب التبديل (اختياري)<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={200} placeholder="مثلاً سؤال مكرر أو غير مناسب"/></label>
          <button className="tq-secondary" disabled={busy} onClick={()=>send('replace',{reason:reason.trim()})}>اعرض سؤالًا آخر من الفئة</button></div></details>}
      {a.stolen&&<p className="tq-steal-banner"><HandCoins size={18}/>الدور الآن لفريق {answering.name}. الإجابة الصحيحة تمنحه {n(stealPoints)} نقطة من قيمة السؤال الأصلية. الحفرة والمضاعفة لا تدخلان في السرقة.</p>}
      {bell&&<BellPad v={v} host={host} busy={busy} present={present} send={send} expired={expired} now={now}/>}
      {canRecord&&v.tieBreak&&<TeamSelect teams={eligibleTeams} label="الفريق المجيب في الفاصل" value={judgeId||''} onChange={setJudgeSelection}/>}
      {hasChoices&&(mayAnswer||canRecord)&&<p className="tq-commit-note">{canRecord?'اختر جواب '+teamName(v,judgeId)+' لتُحسب النتيجة فورًا.':'اضغط الإجابة مرة واحدة. تُحسب النتيجة فورًا.'}</p>}
      {hasChoices && <div className="tq-options" aria-label="اختيارات السؤال">{a.options.map((o, i) =>
        <button key={i} type="button" aria-pressed={selectedAnswer === o} disabled={(!mayAnswer&&!canRecord) || busy || shownRemoved.includes(o)} className={(selectedAnswer === o ? 'picked ' : '') + (a.solution === o ? 'correct ' : '') + (shownRemoved.includes(o) ? 'eliminated' : '')} onClick={()=>void sendAnswer(o)}>
          <span>{n(i + 1)}
          </span>{shownRemoved.includes(o) ? 'خيار محذوف' : o}
        </button>)}
      </div>}
      {!present && secretWord && charade && <details className="tq-secret">
        <summary>
          <EyeOff size={16}/>{host&&!a.performerId?'بطاقة المضيف الممثّل':'بطاقة الممثّل الخاصة'}</summary>
        <b>{secretWord}
        </b>
        <small>أخفِ البطاقة عن بقية اللاعبين قبل التمثيل.</small>
      </details>}
      {a.solution && <div className="tq-solution">
        <CheckCircle2 size={20} />
        <div>
          <small>الإجابة الصحيحة</small>
          <b>{a.solution}
          </b>{a.explanation && <p>{a.explanation}
          </p>}
        </div>
      </div>}
      {!present&&retryPending&&(host||self?.teamId===a.retryTeamId)&&<p role="status" className="ql-retry-feedback">المحاولة الأولى غير صحيحة. بقيت محاولة واحدة بإجابة مختلفة خلال الوقت المتبقي.</p>}
      {!present&&a.retryTeamId&&!retryPending&&!a.revealed&&!a.judgedWrong&&(host||self?.teamId===a.retryTeamId)&&<p className="ql-retry-feedback">بطاقة إجابتين مفعّلة. إذا أخطأ الفريق في الأولى، يحاول بإجابة مختلفة خلال الوقت نفسه.</p>}
      {!host && isTeam && <div className="tq-player-answer">
        {mayAnswer&&!hasChoices&&<form onSubmit={submit}><label className="tq-field">إجابة الفريق<input value={text} onChange={e=>setText(e.target.value)} maxLength={500} placeholder="اكتب الإجابة قبل انتهاء الوقت…"/></label>
          <button className="tq-primary" disabled={busy||!text.trim()}><Check size={16}/>إرسال الإجابة</button>
        </form>}
        {submitted&&!retryPending&&<p role="status" className="tq-feedback"><CheckCircle2 size={16}/>{broadcast&&ownReply?.correct===false?'إجابتك غير صحيحة. بقية المتسابقين يستطيعون المحاولة.':a.judgedWrong?'الإجابة غير صحيحة. للمضيف فتح السرقة أو إنهاء السؤال.':'سُجّلت إجابتك.'}</p>}
        {v.options.mode === 'verbal' && <p className="tq-note">
          <MessageCircle size={16} />الإجابة شفهية. المضيف يعتمد النتيجة.</p>}
        {charade && self?.id === a.performerId && <p className="tq-note">مثّل الكلمة بصمت. يعتمد المضيف تخمين الفريق شفهيًا.</p>}
        {!bell&&(!broadcast||v.options.captainOnly) && !self?.captain && <p className="tq-note">قائد فريقك يرسل الإجابة.</p>}
      </div>}
      {!bell&&!host&&self?.teamId&&!isTeam&&<p className="tq-note"><Clock3 size={15}/>السؤال موجّه إلى {teamName(v,a.answerTeam)}. انتظر دور فريقك.</p>}
      {a.receivedTeamIds.length > 0 && <div className="tq-received">
        <ShieldCheck size={15} />تم الاستلام من {a.receivedTeamIds.map(id => teamName(v, id)).join('، ')}
      </div>}
    </section>
    {!present&&<><div className="ql-status">{a.blockedTeamId&&<span><Hand size={16}/>{teamName(v,a.blockedTeamId)} ممنوع من هذا السؤال</span>}{a.silencedPlayerId&&<span><MicOff size={16}/>{v.players.find(p=>p.id===a.silencedPlayerId)?.name} يلتزم الصمت لهذا السؤال</span>}</div><TacticalPowers v={v} host={host} busy={busy} send={send} present={present}/></>}
    {!present && ((host&&!bell)||ownsDirectedTools||extendTeam) && <section className="tq-panel tq-assist-desk" aria-label="أدوات السؤال">
      <div className="tq-assist-heading"><div><span className="tq-overline">خلال السؤال</span><h2>أدوات الفريق</h2></div><small>لكل فريق استخدام واحد لكل مساعدة</small></div>
      {ownsDirectedTools&&quizHasPower(v,answering,'pass')&&otherTeams.length>1&&
        <TeamSelect teams={otherTeams} value={recipient} label="الفريق الذي يستلم التمرير" onChange={setTarget}/>}
      <div className="power-deck-grid tq-live-power-grid">
        {ownsDirectedTools&&quizHasPower(v,answering,'retry')&&<AssistTile label="إجابتين" tone="blue" icon={<RotateCcw/>} timing="قبل إرسال الإجابة" disabled={busy||!canHelp||!!answering.used.retry||frozen}
          description="فعّلها قبل الإجابة. إذا أخطأت في الأولى، جرّب إجابة مختلفة خلال الوقت المتبقي نفسه." status={a.retryTeamId===answering.id?'بطاقة إجابتين مفعّلة':answering.used.retry?'استُخدمت في هذه الجلسة':undefined} onClick={()=>send('retry')}/>}
        {ownsDirectedTools&&quizHasPower(v,answering,'eliminate')&&<AssistTile label="حذف خيارين" tone="violet" icon={<Scissors/>} disabled={busy||!canHelp||a.options.length!==4||!!a.removed.length||answering.used.eliminate||frozen}
          description="في سؤال بأربعة خيارات، تُحذف إجابتان خاطئتان ويبقى خياران أمام الفريق." status={answering.used.eliminate?'استُخدمت في هذه الجلسة':undefined} onClick={()=>send('eliminate')}/>}
        {extendTeam&&quizHasPower(v,extendTeam,'extend')&&<AssistTile label="تمديد الوقت" tone="blue" icon={<TimerReset/>} disabled={busy||closed||extendTeam.used.extend||a.receivedTeamIds.includes(extendTeam.id)}
          description="أضف دقيقة كاملة إلى الوقت المتبقي قبل إرسال إجابة فريقك." status={extendTeam.used.extend?'استُخدمت في هذه الجلسة':undefined} onClick={()=>send('extend')}/>}
        {ownsDirectedTools&&quizHasPower(v,answering,'pass')&&<AssistTile label="تمرير السؤال" tone="amber" icon={<CornerUpLeft/>} disabled={busy||!canHelp||!recipient||answering.used.passes>=Math.min(v.options.passLimit,1)||frozen}
          description={recipient?'امنح فريق '+teamName(v,recipient)+' حق الإجابة بدلًا من فريقك.':'يتطلب التمرير فريقًا آخر مؤهلًا للإجابة.'} status={answering.used.passes?'استُخدمت في هذه الجلسة':undefined} onClick={()=>send('pass',{teamId:recipient})}/>}
        {ownsDirectedTools&&quizHasPower(v,answering,'friend')&&<AssistTile label="اتصال بصديق" tone="mint" icon={<PhoneCall/>} disabled={busy||!canHelp||answering.used.friend||frozen}
          description={'استشر صديقًا لمدة '+n(v.options.friendSeconds)+' ثانية، ثم أكمل الإجابة بما تبقّى من وقتك الأصلي.'} status={answering.used.friend?'استُخدمت في هذه الجلسة':undefined} onClick={()=>send('friend')}/>}

        {host && (a.paused||!!a.friendUntil&&a.friendUntil>now) && <button className="tq-secondary" disabled={busy} onClick={()=>send('resume')}><Play size={16}/>استئناف المؤقت</button>}
      </div>
      {!host&&!bell&&canHelp&&<button type="button" className="tq-secondary" disabled={busy||frozen} onClick={()=>send('withdraw')}><Flag size={16}/>انسحاب من السؤال</button>}
      {canOfferSteal&&!a.stolen&&<div className="tq-steal-pick">
        <div><HandCoins size={20}/><b>فرصة السرقة</b><small>بعد الخطأ أو انتهاء الوقت</small></div>
        <p>بعد الخطأ أو انتهاء الوقت، يختار المضيف فريقًا آخر ليجيب. إذا أجاب صح يكسب {n(stealPoints)} من أصل {n(a.value)} نقطة ({n(v.options.stealRate)}٪). لا تنتقل إليه المضاعفة، ولا تخصم الحفرة من أي فريق.</p>
        {a.judgedWrong||expired?<><TeamSelect teams={thieves} label="اختر الفريق السارق" value={stealId} onChange={setThief} disabled={busy||a.revealed||!thieves.length}/>
          <button className="tq-secondary" disabled={busy||!stealId||a.revealed} onClick={()=>send('steal',{teamId:stealId})}><HandCoins size={16}/>{stealId?'افتح السرقة لفريق '+teamName(v,stealId):'فتح السرقة'}</button>
          {!thieves.length&&<small>لا يوجد فريق مؤهل لهذه السرقة.</small>}</>:<small>تفتح بعد إجابة خاطئة أو انتهاء الوقت وقبل كشف الحل.</small>}
      </div>}

    </section>}
    {!present&&<section className="tq-review-request">
      {canReview && <details className="tq-detail">
        <summary>
          <Scale size={15} />طلب مراجعة</summary>
        <div className="tq-detail-content">
          <label className="tq-field">سبب المراجعة<input value={reason} maxLength={240} onChange={e => setReason(e.target.value)} />
          </label>
          <button className="tq-secondary" disabled={busy || !reason.trim() || reviewTeam?.used.review || a.review?.status === 'pending'} onClick={() => send('review', { reason: reason.trim() })}>{host?'سجّل طلب المراجعة':'أرسل الطلب إلى المضيف'}</button>
        </div>
      </details>}
    </section>}
    {a.review && !present && <aside className="tq-panel tq-review">
      <b>مراجعة من {teamName(v, a.review.teamId)}
      </b>
      <p>{a.review.reason}
      </p>
      <small>{a.review.status === 'pending' ? 'بانتظار قرار المضيف' : a.review.status === 'accepted' ? 'قُبلت المراجعة' : 'رُفضت المراجعة'} {a.review.decision}
      </small>{host && a.review.status === 'pending' && <div className="tq-detail-content">
        <label className="tq-field">سبب القرار<input value={reason} onChange={e => setReason(e.target.value)} maxLength={240} />
        </label>
        <div className="tq-buttons">
          <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('resolveReview', { accepted: true, reason })}>قبول المراجعة</button>
          <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('resolveReview', { accepted: false, reason })}>رفض المراجعة</button>
        </div>
      </div>}
    </aside>}
    {host && !present && <section className="tq-panel tq-referee">
      <div className="tq-title">
        <ShieldCheck />
        <div>
          <span className="tq-overline">للمضيف فقط</span>
          <h2>{v.options.mode==='verbal'?'إجابة الفريق':'متابعة الإجابات'}</h2>
        </div>
      </div>
      {a.submissions.length ? <ul className="tq-submissions">{a.submissions.map((s, i) =>
        <li key={i}>
          <b>{teamName(v, s.teamId)}
          </b>
          <span>{s.text}
          </span>
          <small>{timeLabel(s.elapsedMs)}
          </small>
        </li>)}
      </ul> : <p className="tq-muted">{v.options.mode === 'verbal' ? 'سجّل إجابة الفريق أو احكم على تخمينه الشفهي.' : 'تُحتسب الإجابات المرسلة من الجوال تلقائيًا.'}
      </p>}
      {canRecord&&!hasChoices&&<form className="tq-player-answer" onSubmit={submit}><label className="tq-field">سجّل إجابة {teamName(v,judgeId)}<input autoComplete="off" value={text} onChange={e=>setText(e.target.value)} maxLength={500} placeholder="اكتب ما قاله الفريق"/></label><button className="tq-primary" disabled={busy||!text.trim()}><Check size={16}/>إرسال الإجابة</button></form>}
      {broadcast?<p className="tq-note"><Zap size={16}/>يفوز أول جواب صحيح تلقائيًا. إذا أخطأ أحد المتسابقين، يظل السؤال مفتوحًا للبقية.</p>:<>
        {bell&&!a.bellWinner&&<p className="tq-note"><BellRing size={16}/>ننتظر صاحب أول ضغطة. إذا أجاب من جواله تُحسب النتيجة مباشرة.</p>}
        {a.judgedWrong&&<p role="status" className="tq-note"><X size={16}/>إجابة {answering.name} غير صحيحة. يمكنك فتح السرقة أو إنهاء السؤال.</p>}
        {(v.options.mode==='verbal'||bell&&!!a.bellWinner||charade)&&!a.judgedWrong&&(!a.submissions.some(sub=>sub.teamId===judgeId)||retryPending&&retryActive)&&<>
          <p className="tq-note"><MessageCircle size={16}/>إذا أجاب {teamName(v,judgeId)} شفهيًا، سجّل النتيجة بضغطة واحدة.</p>
          {v.tieBreak&&!bell&&!canRecord&&<TeamSelect teams={eligibleTeams} label="الفريق المجيب في الفاصل" value={judgeId||''} onChange={setJudgeSelection}/>}
          {retryActive&&<label className="tq-field">نص الإجابة الشفهية<input value={text} onChange={e=>setText(e.target.value)} maxLength={500} placeholder="سجّل ما قاله الفريق قبل اختيار النتيجة"/></label>}
          <div className="tq-judge">
            <button className="tq-good" disabled={busy||!judgeId||retryActive&&(!text.trim()||closed)} onClick={()=>void judge(true)}><Check/>صحيحة</button>
            <button className="tq-bad" disabled={busy||!judgeId||retryActive&&(!text.trim()||closed)} onClick={()=>void judge(false)}><X/>خاطئة</button>
          </div></>}
      </>}
      <div className="tq-buttons">
        <button className="tq-secondary" disabled={busy || a.revealed} onClick={() => send('reveal')}>
          <Eye size={15} />كشف الحل للجميع</button>
        <button className="tq-secondary" disabled={busy || a.locked} onClick={() => send('close')}>
          <LockKeyhole size={15} />إغلاق الإجابات</button>
      </div>
      <button className="tq-text" onClick={() => setToolsOpen(!toolsOpen)} aria-expanded={toolsOpen}>
        <Settings2 size={15} />تخطّي السؤال</button>
      {toolsOpen && <div className="tq-detail-content">
        <label className="tq-field">السبب في سجل الجولة<input maxLength={240} value={reason} onChange={e => setReason(e.target.value)} placeholder="مثال: صياغة تحتاج تعديل" />
        </label>
        <div className="tq-buttons">
          <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('skip', { reason })}>
            <SkipForward size={15} />تخطّي السؤال</button>
        </div>
      </div>}
    </section>}
  </section>;
}

function GoalControl({v,busy,send}:Pick<Common,'v'|'busy'|'send'>){
  const [goal,setGoal]=useState<number|null>(v.options.targetScore);
  return <details className="tq-detail tq-goal-control"><summary><Trophy size={16}/>هدف الفوز · {v.options.targetScore?n(v.options.targetScore)+' نقطة':'لعب مفتوح'}</summary>
    <form className="tq-detail-content" onSubmit={e=>{e.preventDefault();if(goal!==null&&goal>=0&&goal<=100000)void send('setGoal',{targetScore:goal});}}>
      <QuizGoalFields value={goal} onChange={setGoal} defaultGoal={v.options.targetScore} disabled={busy}/>
      {goal!==null&&goal>0&&v.teams.some(t=>t.score>=goal)&&v.phase!=='lobby'&&<p className="tq-note">أحد الفرق بلغ الهدف الجديد. حفظه يحسم المباراة فورًا.</p>}
      <button className="tq-secondary" disabled={busy||goal===null||goal===v.options.targetScore||goal>100000}>احفظ هدف الجلسة</button>
    </form></details>;
}
function PointAdjust({ v, busy, send }: Pick<Common, 'v' | 'busy' | 'send'>) {
  const [id, setId] = useState(v.teams[0].id), [direction, setDirection] = useState(1), [magnitude, setMagnitude] = useState(100), [reason, setReason] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); if (!reason.trim() || magnitude < 1) return; if (await send('adjust', { teamId: id, delta: magnitude * direction, reason: reason.trim() })) setReason(''); };
  return <details className="tq-detail">
    <summary>
      <Scale size={16} />تعديل النقاط يدويًا</summary>
    <form className="tq-detail-content" onSubmit={submit}>
      <TeamSelect label="الفريق" teams={v.teams} value={id} onChange={setId} />
      <div className="tq-grid2">
        <label className="tq-field">العملية<select value={direction} onChange={e => setDirection(Number(e.target.value))}>
          <option value={1}>إضافة نقاط</option>
          <option value={-1}>خصم نقاط</option>
        </select>
        </label>
        <label className="tq-field">المقدار<input type="number" min={1} max={100000} value={magnitude} onChange={e => setMagnitude(Number(e.target.value))} required />
        </label>
      </div>
      <label className="tq-field">سبب التعديل<input value={reason} maxLength={200} onChange={e => setReason(e.target.value)} required />
      </label>
      <button className="tq-secondary" disabled={busy || !reason.trim() || magnitude < 1}>اعتماد التعديل في السجل</button>
    </form>
  </details>;
}
function Records({ v }: { v: QuizRoomView }) {
  return <div className="tq-records">
    <details className="tq-detail">
      <summary>
        <ListChecks size={16} />سجل الأسئلة <small>{n(v.history.length)}
        </small>
      </summary>
      <div className="tq-detail-content tq-record-list">{v.history.length ? [...v.history].reverse().map((h, i) =>
        <article key={i}>
          <small>الجولة {n(h.round)} · السؤال {n(h.number)} · {teamName(v, h.teamId)}
          </small>
          <b>{h.question}
          </b>
          <p>{h.outcome} {h.winnerId ? ' · ' + teamName(v, h.winnerId) + ' +' + n(h.points) : ''}
          </p>{h.answer && <small>الإجابة: {h.answer}
          </small>}
        </article>) : <p className="tq-muted">ستظهر الأسئلة هنا بعد حسمها.</p>}
      </div>
    </details>
    <details className="tq-detail">
      <summary>
        <MessageCircle size={16} />سجل الأحداث <small>{n(v.log.length)}
        </small>
      </summary>
      <div className="tq-detail-content tq-record-list">{[...v.log].reverse().map(event =>
        <article key={event.seq}>
          <small>{new Date(event.at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })} · جولة {n(event.round)}
          </small>
          <p>{event.text}
          </p>
        </article>)}
      </div>
    </details>
  </div>;
}
function Results({ v, host, busy, send, code, present, archived }: { code: string; present: boolean; archived: boolean } & Common) {
  const final = v.phase === 'finished';
  const ranking = v.scores;
  const leader = ranking[0], gap = ranking.length > 1 ? leader.score - ranking[1].score : 0;
  const winnerNames = v.winnerIds.map(id => teamName(v, id)).join(' و');
  return <section className="tq-panel tq-results">
    {final?<WinnerStage title={v.winnerIds.length===1?'الفوز لفريق '+winnerNames:'تعادل '+winnerNames}
      subtitle={gap>0?'حسمها بفارق '+n(gap)+' نقطة.':'اكتمل التحدّي واعتمد الترتيب النهائي.'} color={leader?.color}/>:<><span className="tq-overline">حصاد الجولة {n(v.round)}</span><h1>ترتيب الفرق الآن</h1></>}
    <div className="tq-table-wrap">
      <table>
        <thead>
          <tr>
            <th>الترتيب</th>
            <th>الفريق</th>
            <th>النقاط</th>
            <th>صحيحة</th>
            <th>خاطئة</th>
            <th>تمريرات</th>
            <th>سرقات</th>
            <th>أسرع إجابة صحيحة</th>
          </tr>
        </thead>
        <tbody>{ranking.map((t, i) =>
          <tr key={t.id}>
            <td>{n(i + 1)}
            </td>
            <td>
              <TeamTag team={t} />
            </td>
            <td>
              <b>{n(t.score)}
              </b>
            </td>
            <td>{n(t.stats.correct)}
            </td>
            <td>{n(t.stats.wrong)}
            </td>
            <td>{n(t.stats.passes)}
            </td>
            <td>{n(t.stats.steals)}
            </td>
            <td>{t.stats.fastestCorrectMs!==null ? n(Math.round(t.stats.fastestCorrectMs/100)/10)+' ث' : '—'}
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
    {v.roundSummaries.length > 0 && <details className="tq-detail">
      <summary>
        <Layers size={16} />نتائج الجولات</summary>
      <div className="tq-detail-content tq-record-list">{v.roundSummaries.map((r, i) =>
        <article key={i}>
          <b>الجولة {n(r.round)} · {n(r.answered)} أسئلة</b>
          <p>{r.scores.map(s => teamName(v, s.teamId) + ' ' + n(s.score)).join(' · ')}
          </p>
        </article>)}
      </div>
    </details>}
    {host && !present && <div className="tq-buttons">{archived ? <Pill>جلسة مؤرشفة</Pill> : final ? <button className="tq-primary" disabled={busy} onClick={() => send('replay')}>
      <RotateCcw size={16} />العب مجددًا بنفس الفرق</button> : <button className="tq-primary" disabled={busy} onClick={() => send('nextRound')}>{v.options.targetScore===0?'جولة أخرى إن بقيت أسئلة':v.round >= v.options.rounds ? 'احسم النتيجة النهائية' : 'ابدأ الجولة التالية'}<ChevronLeft size={16} />
    </button>}<a className="tq-secondary" href={'/api/quiz-results?code=' + encodeURIComponent(code)} download={'نتائج-سين-جيم-' + code + '.xlsx'}>
        <Download size={16} />تصدير النتائج إلى Excel
      </a>
    </div>}
  </section>;
}
function ItemResult({ v, host, busy, send, present }: { present: boolean } & Common) {
  const [reason, setReason] = useState('');
  const h = v.history.at(-1), a = v.active;
  return <section className="tq-panel tq-item-result">
    <div className="tq-award">
      <Award size={33} />
    </div>
    <span className="tq-overline">نتيجة السؤال {n(v.number)}
    </span>
    <h1>{h?.winnerId ? 'النقاط لفريق ' + teamName(v, h.winnerId) : 'أُغلق السؤال'}
    </h1>
    <div className="tq-center-pills">
      <Pill>{h?.outcome || 'قرار المضيف'}
      </Pill>
      <Pill>{n(h?.points ?? 0)} نقطة</Pill>
    </div>
    {h?.stealTeamId&&<p className="tq-steal-result"><HandCoins size={17}/>الفريق السارق: {teamName(v,h.stealTeamId)} · {n(h.points)} نقطة</p>}
    {h?.bellWinner&&<p className="tq-bell-record"><BellRing size={17}/>أول ضغطة: {h.bellWinner.playerName} · {h.bellWinner.teamName}</p>}
    <h3>{h?.question || a?.prompt}
    </h3>{(a?.solution || h?.answer) && <div className="tq-solution">
      <CheckCircle2 size={18} />
      <div>
        <small>الإجابة المعتمدة</small>
        <b>{a?.solution || h?.answer}
        </b>{(a?.explanation || h?.explanation) && <p>{a?.explanation || h?.explanation}
        </p>}
      </div>
    </div>}
    {(!present || v.options.showAnswers) && h && h.submissions.length > 0 && <div className="tq-answer-record">
      <h3>إجابات الفرق</h3>
      <ul className="tq-submissions">{h.submissions.map((entry, index) =>
        <li key={index}>
          <b>{teamName(v, entry.teamId)}
          </b>
          <span>{entry.text}
          </span>
          <small>{timeLabel(entry.elapsedMs)}
          </small>
        </li>)}
      </ul>
    </div>}
    {!present && v.options.enableReview && a && <details className="tq-detail" open={a.review?.status === 'pending' || undefined}>
      <summary>
        <Scale size={16} />مراجعة نتيجة السؤال</summary>
      <div className="tq-detail-content">
        {a.review && <p>{teamName(v, a.review.teamId)} · {a.review.reason}<br />{a.review.status === 'pending' ? 'بانتظار قرار المضيف' : a.review.decision}
        </p>}
        {((!host && v.self?.teamId && (!v.options.captainOnly || v.self.captain) && !v.teams.find(t=>t.id===v.self?.teamId)?.used.review && a.review?.status !== 'pending') || (host && a.review?.status === 'pending')) && <>
          <label className="tq-field">{host ? 'سبب القرار' : 'سبب المراجعة'}<input maxLength={200} value={reason} onChange={e => setReason(e.target.value)} />
          </label>
          {host ? <div className="tq-buttons">
            <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('resolveReview', { accepted: true, reason })}>قبول الطلب</button>
            <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('resolveReview', { accepted: false, reason })}>رفض الطلب</button>
          </div> : <button className="tq-secondary" disabled={busy || !reason.trim()} onClick={() => send('review', { reason })}>إرسال المراجعة</button>}</>}
      </div>
    </details>}
    {host && !present && <button className="tq-primary" disabled={busy || a?.review?.status === 'pending'} onClick={() => send('next')}>انتقل إلى الخطوة التالية <ArrowLeft size={16} />
    </button>}
  </section>;
}
function Instructions({ v }: { v: QuizRoomView }) {
  const o = v.options;
  return <details className="tq-detail">
    <summary>
      <CircleHelp size={16} />تعليمات هذه الجلسة</summary>
    <div className="tq-detail-content">
      <p>{o.targetScore>0?'يتنافس '+n(v.teams.length)+' فرق عبر '+n(o.rounds)+' جولات.':'يتنافس '+n(v.teams.length)+' فرق دون هدف نقاط.'} {o.targetScore ? 'أول فريق يبلغ ' + n(o.targetScore) + ' نقطة يحسم الفوز.' : 'هذه جلسة مفتوحة. يختار المضيف وقت اعتماد النتيجة، أو تتوقف عند نفاد الأسئلة.'}
      </p>
      <p>{o.mode==='verbal'?'المضيف يختار الخلية عن الفريق صاحب الدور ويعتمد الإجابة الشفهية.':'قائد الفريق صاحب الدور يختار الخلية ويكشف السؤال من جواله.'}</p>
      {o.enablePit&&<p>الحفرة قبل الكشف. إن أجاب فريقك إجابة صحيحة يكسب النقاط وتُخصم من الفريق المستهدف.</p>}
      {o.enableDouble&&<p>تُثبّت المضاعفة قبل كشف السؤال للحصول على ضعف نقاطه عند الإجابة الصحيحة.</p>}
      <p>{o.mode==='buzzer'?'السؤال لجميع الفرق. '+(o.captainOnly?'يرسل القادة فقط.':'يستطيع جميع اللاعبين إرسال إجاباتهم.')+' أول جواب صحيح يُحتسب تلقائيًا.':o.mode==='bell'?'أول ضغطة يقبلها الخادم تحجز حق الإجابة لصاحبها. يظهر اسمه وفريقه، وتُحتسب النقاط إذا أرسل جوابًا صحيحًا.':o.mode==='phone'?'يرسل قائد الفريق الذي وُجّه إليه السؤال الإجابة.':'الفرق تجيب شفهيًا من دون جوالات.'}</p>
      {o.enableSteal&&o.mode!=='buzzer'&&o.mode!=='bell'&&<p>يسمّي المضيف الفريق السارق بعد الخطأ أو انتهاء الوقت. السرقة الصحيحة تمنحه {n(o.stealRate)}٪ من القيمة الأصلية. لا تعمل الحفرة أو المضاعفة على السرقة.</p>}
    </div>
  </details>;
}
function useQuizSound(code:string, v:QuizRoomView|undefined,host:boolean){
  const audio=useGameAudio();
  const cancel=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>()=>{cancel.current?.();invalidatePendingEffects();},[]);
  const phase=v?.phase,slot=v?.active?.slotId,revealed=!!v?.active?.revealed;
  const bellKey=v?.active?.bellWinner?v.active.bellWinner.playerId+'-'+v.active.bellWinner.at:'';
  const won=!!v?.history[v.history.length-1]?.winnerId;
  const last=useRef<{code:string;phase:typeof phase;slot?:string;revealed:boolean;bellKey:string}|null>(null);
  useEffect(()=>{
    const play=(cue:Parameters<typeof audio>[0])=>{const permitted=roomAudioCue(cue,host);if(permitted)cancel.current=ownAudio(()=>audio(permitted));};
    if(!phase){cancel.current?.();invalidatePendingEffects();return;}
    const previous=last.current;
    last.current={code,phase,slot,revealed,bellKey};
    if(!previous||previous.code!==code)return;
    if(phase!==previous.phase||slot!==previous.slot){cancel.current?.();invalidatePendingEffects();}
    if(phase==='finished'&&previous.phase!==phase){if(v?.winnerIds.length)play('finish');}
    else if(phase==='result'&&previous.phase!==phase)play(won?'correct':'reveal');
    else if(phase==='question'&&(previous.phase!==phase||previous.slot!==slot))play('question');
    else if(phase==='question'&&bellKey&&bellKey!==previous.bellKey)play('bell');
    else if(slot===previous.slot&&!previous.revealed&&revealed)play('reveal');
  },[code,phase,slot,revealed,bellKey,won,audio,host]);
}
export default function TeamQuizView({ code, onExit }: { code: string; onExit: () => void }) {
  const connection=useRoom(code);
  return <TeamQuizScreen code={code} onExit={onExit} connection={connection}/>;
}
export function TeamQuizScreen({ code, onExit, connection }: { code:string;onExit:()=>void;connection:ReturnType<typeof useRoom> }) {
  const { room, loading, error, act, refresh, busy } = connection;
  const v: QuizRoomView | undefined = room?.kind === 'quiz' ? room.view : undefined;
  useQuizSound(code, v,room?.host===true);
  const [feedback, setFeedback] = useState(''), [present, setPresent] = useState(false), [confirm, setConfirm] = useState<'' | 'endRound' | 'finish'>('');
  const send: Send = async (action, payload = {}) => {
    if (busy) return false; setFeedback('');
    try { await act(action, payload); return true; } catch (e) { setFeedback(e instanceof Error ? e.message : 'تعذّر تنفيذ الحركة.'); return false; }
  };
  useEffect(() => { setFeedback(''); setConfirm(''); }, [code, v?.phase, v?.active?.slotId]);
  if (!room || !v || error) return <div className="tq-shell tq-state" dir="rtl">
    <Radio size={32} />
    <h2>{loading ? 'نفتح ساحة تحدّي سمرة…' : 'تعذّر فتح الغرفة'}
    </h2>
    <p>{error || 'نستعيد الجلسة من آخر حركة.'}
    </p>
    <div className="tq-buttons">
      <button className="tq-secondary" onClick={() => void refresh()}>
        <RefreshCw size={16} />إعادة المحاولة</button>
      <button className="tq-secondary" onClick={() => { location.hash = 'join/' + code; }}>الدخول بالرمز</button>
      <button className="tq-secondary" onClick={onExit}>جلساتي</button>
    </div>
  </div>;
  const archived = !!('readOnly' in room && room.readOnly);
  const host = room.host, common = { v, host, busy: busy || archived, send };
  const playing = v.phase !== 'lobby' && v.phase !== 'finished';
  return <section className={'tq-shell tq-room' + (present ? ' tq-projector' : '')} dir="rtl">
    <nav className="tq-nav">
      <button onClick={onExit}>
        <ArrowRight size={16} />جلساتي</button>
      <div>
        <span className="tq-eyebrow">
          <Radio size={14} />{host ? 'شاشة المضيف' : 'شاشة اللاعب'} · <b dir="ltr">{code}
          </b>
        </span>{host && <button aria-pressed={present} onClick={() => setPresent(!present)}>
          <Monitor size={15} />{present ? 'لوحة المضيف' : 'شاشة العرض'}
        </button>}
      </div>
    </nav>
    {feedback && <p className="tq-error" role="alert">{feedback}<button aria-label="إغلاق الرسالة" onClick={() => setFeedback('')}>
      <X size={15} />
    </button>
    </p>}
    {v.phase === 'lobby' ? <><Lobby {...common} code={code} present={present}/>{host&&!present&&!archived&&<GoalControl key={v.options.targetScore} {...common}/>}</> : <>
      <header className="tq-room-heading">
        <div>
          <span className="tq-overline">{v.tieBreak ? 'سؤال فاصل' : phaseNames[v.phase]}
          </span>
          <h1>{v.title}
          </h1>
        </div>
        <div className="tq-round-mark">
          <Layers size={17} />
          <span>الجولة {n(v.round)}{v.tieBreak ? '' : v.options.targetScore===0?' · لعب مفتوح':' / ' + n(v.options.rounds)}
          </span>
        </div>
      </header>
      <ScoreStrip v={v} />
      <div className="tq-play-layout">
        <div className="tq-stack">
          {v.phase === 'board' && <Board {...common} present={present} />}
          {v.phase === 'prepared' && v.active && <Prepared {...common} present={present} />}
          {(v.phase === 'question' || v.phase === 'steal') && v.active && <QuestionPanel key={[v.phase, v.active.slotId, v.active.prompt, v.active.answerTeam].join('|')} {...common} present={present} />}
          {v.phase === 'result' && <ItemResult {...common} present={present} />}
          {(v.phase === 'roundEnd' || v.phase === 'finished') && <Results {...common} code={code} present={present} archived={archived} />}
        </div>{!present&&<aside id="tq-session-console" tabIndex={-1} className="tq-panel tq-side sq-console" aria-label={host?'أدوات المضيف':'لوحة الفريق'}>
          <header className="sq-console-head">
            <div className="sq-console-icon">{host?<Settings2 size={20}/>:<UsersRound size={20}/>}</div>
            <div><span>لوحة الجلسة</span><h2>{v.self?teamName(v,v.self.teamId):'أدوات المضيف'}</h2></div>
            {v.self&&<p>{v.self.name}{v.self.captain?' · قائد الفريق':''}</p>}
          </header>
          <section className="sq-console-group"><h3>حول الجلسة</h3>
            <Instructions v={v}/>
            <details className="tq-detail"><summary><UsersRound size={16}/>لاعبو الغرفة <small>{n(v.players.length)}</small></summary>
              <div className="tq-detail-content tq-record-list">{v.teams.map(t=><article key={t.id}>
                <TeamTag team={t}/><p>{v.players.filter(p=>p.teamId===t.id).map(p=>p.name+(p.captain?' ♛':'')+(presence(p)?' ('+presence(p)+')':'')).join('، ')||'بدون لاعبين'}</p>
              </article>)}</div>
            </details>
          </section>
          {host&&playing&&!archived&&<section className="sq-console-group"><h3>النقاط والهدف</h3>
            <GoalControl key={v.options.targetScore} {...common}/><PointAdjust v={v} busy={busy} send={send}/>
          </section>}
          <section className="sq-console-group"><h3>سجل اللعب</h3><Records v={v}/></section>
          {host&&playing&&!archived&&<div className="sq-console-end">
            <div className="tq-buttons">{v.phase!=='roundEnd'&&<button className="tq-secondary" disabled={busy} onClick={()=>setConfirm('endRound')}>
              <Flag size={15}/>إنهاء الجولة</button>}
              <button className="tq-secondary" disabled={busy} onClick={()=>setConfirm('finish')}><Trophy size={15}/>إنهاء الجلسة</button>
            </div>
            {confirm&&<div className="tq-confirm" role="alert">
              <b>{confirm==='endRound'?'إنهاء الجولة الحالية؟':'إنهاء المسابقة واعتماد الترتيب؟'}</b>
              <small>يُغلق السؤال الجاري وتُحفظ النتائج.</small>
              <div className="tq-buttons"><button className="tq-secondary" onClick={()=>setConfirm('')}>متابعة اللعب</button>
                <button className="tq-primary" disabled={busy} onClick={async()=>{if(await send(confirm))setConfirm('');}}>تأكيد الإنهاء</button></div>
            </div>}
          </div>}
        </aside>}
      </div>
    </>}
  </section>;
}
