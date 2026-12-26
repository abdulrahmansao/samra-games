'use client';
import GameOpening from '../GameOpening';
import WinnerStage from '../WinnerStage';
import MysteryGameDifference from './MysteryGameDifference';

import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronLeft, Eye, EyeOff, Fingerprint, Heart, Moon, Pause, Play, Plus, RotateCcw, Search, ShieldCheck, Skull, Sun, Users, X } from 'lucide-react';
import type { GameProps } from '../../lib/types';
import { arabicNumber, shuffle } from '../../lib/types';
import { crimeWinner, resolveCrimeNight, resolveCrimeVote, type CrimePlayer, type CrimeRole, type CrimeWinner } from '../../lib/crime-engine';
import { beginGameSave, loadGameSave, releaseGameSave, writeGameSave } from '@/lib/game-saves';
import { playGameCue, useStageSound, useStormScene, useMysteryNarration, type GameCue } from '@/hooks/use-game-audio';
import {mafiaCharacters as roles, MafiaPortrait, MafiaGallery} from './MafiaPortrait';
import {MafiaRoleBrief,MafiaInvestigation,MafiaOutcome,type MafiaOutcomeValue} from './MafiaCards';
import './crime.css';

type Phase = 'reveal' | 'night' | 'day' | 'vote' | 'vote-result' | 'over';
const stageCues:Partial<Record<Phase,GameCue>> = {
  reveal:'reveal', night:'night', day:'dawn', vote:'vote', 'vote-result':'reveal',
};
interface CrimeSession {
  title?:string;
  players: CrimePlayer[]; phase: Phase; round: number; revealIndex: number;
  nightStage: number; target: string | null; protection: string | null;
  investigation: string | null; votes: Record<string, string | null>; voteIndex: number;
  announcement: string; winner: CrimeWinner; voteCounts: Record<string, number>;
  outcome?:MafiaOutcomeValue;
  discussionTime?: number; dayClock?: { until: number | null; remaining: number };
}
const validRoles = new Set(Object.keys(roles));
const validPhases = new Set(['reveal', 'night', 'day', 'vote', 'vote-result', 'over']);
function isSession(s: unknown): s is CrimeSession {
  if (!s || typeof s !== 'object') return false;
  const x = s as CrimeSession;
  return Array.isArray(x.players) && x.players.length >= 5 && x.players.length <= 16 && x.players.every(p => typeof p.id === 'string' && typeof p.name === 'string' && validRoles.has(p.role) && typeof p.alive === 'boolean') && validPhases.has(x.phase) && Number.isInteger(x.round) && Number.isInteger(x.revealIndex) && Number.isInteger(x.nightStage) && Number.isInteger(x.voteIndex) && !!x.votes;
}

export default function CrimeGame({ config, onExit, onComplete }: GameProps) {
  const storageKey = `samar-crime-${config.id}-v1`;
  const [title,setTitle]=useState(config.title);
  const [names, setNames] = useState(['', '', '', '', '', '']);
  const [doctor, setDoctor] = useState(config.settings.doctorEnabled !== false && config.settings.doctor !== false);
  const [detective, setDetective] = useState(config.settings.detectiveEnabled !== false && config.settings.detective !== false);
  const [opening,setOpening]=useState(false);
  const [game, setGame] = useState<CrimeSession | null>(null);
  const [saved, setSaved] = useState<CrimeSession | null>(null);
  const [secretOpen, setSecretOpen] = useState(false);
  const [hostUnlocked, setHostUnlocked] = useState(false);
  const [selection, setSelection] = useState<string | null>(null);
  const [investigationShown, setInvestigationShown] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [hydrating, setHydrating] = useState(true);
  const [discussionTime, setDiscussionTime] = useState(() => Math.max(15, Math.min(600, Number(config.settings.discussionTime ?? config.settings.discussionSeconds) || 120)));
  const [seconds, setSeconds] = useState(discussionTime);
  const [timerRunning, setTimerRunning] = useState(false);
  useStormScene(!!game && game.phase!=='over');
  const mafiaCount = Math.max(1, Math.floor(names.length / 4));

  useEffect(() => {
    let active = true;
    setHydrating(true);
    const fromHistory = window.location.hash.startsWith('#game/' + config.id + '/saved');
    void loadGameSave(storageKey).then(value => {
      if (!active) return;
      if (isSession(value)) {
        if (fromHistory) resumeSession(value);
        else setSaved(value);
      } else if (fromHistory) {
        setError('لم نجد نسخة صالحة من هذه الجولة.');
      }
    }).catch(() => { if (active) setStorageError(true); }).finally(() => { if (active) setHydrating(false); });
    return () => { active = false; };
  }, [storageKey, config.id]);
  useEffect(() => {
    if (!game) return;
    try { writeGameSave(storageKey, game); } catch { setStorageError(true); }
  }, [game, storageKey]);
  useEffect(() => {
    if (!timerRunning || game?.phase !== 'day') return;
    const until = game.dayClock?.until;
    if (!until) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(left);
      if (!left) setTimerRunning(false);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [timerRunning, game?.phase, game?.dayClock?.until]);

  useEffect(() => {
    // Returning the shared phone must never reopen a previous private card or vote.
    function conceal() { setSecretOpen(false); setHostUnlocked(false); setSelection(null); setInvestigationShown(false); }
    function onVisibility() { if (document.hidden) conceal(); }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', conceal);
    return () => { document.removeEventListener('visibilitychange',onVisibility); window.removeEventListener('pagehide',conceal); };
  }, []);

  function resumeSession(snapshot: CrimeSession) {
    const storedDuration = Number(snapshot.discussionTime);
    const duration = Number.isInteger(storedDuration) && storedDuration >= 15 && storedDuration <= 600 ? storedDuration : discussionTime;
    const clock = snapshot.dayClock;
    const remaining = clock?.until ? Math.ceil((clock.until - Date.now()) / 1000) : clock?.remaining ?? duration;
    const left = Number.isFinite(remaining) ? Math.max(0, Math.min(duration, remaining)) : duration;
    setTitle(snapshot.title||config.title);
    setNames(snapshot.players.map(p=>p.name));
    setDoctor(snapshot.players.some(p=>p.role==='doctor'));
    setDetective(snapshot.players.some(p=>p.role==='detective'));
    setDiscussionTime(duration);
    setSeconds(left);
    setTimerRunning(false);
    setGame(snapshot.phase === 'day' ? {...snapshot, dayClock:{until:null, remaining:left}} : snapshot);
    setSaved(null);
    resetSecrets();
  }
  function setDiscussionClock(running: boolean, left: number) {
    setSeconds(left);
    setTimerRunning(running);
    setGame(current => current && ({ ...current, dayClock: { until: running ? Date.now() + left * 1000 : null, remaining: left } }));
  }

  function resetSecrets() { setSecretOpen(false); setHostUnlocked(false); setSelection(null); setInvestigationShown(false); }
  function start(roster=names,useDoctor=doctor,useDetective=detective) {
    const cleaned = roster.map(n => n.trim());
    if (cleaned.some(n => !n)) { setError('اكتب اسمًا لكل لاعب قبل البداية.'); return; }
    if (new Set(cleaned.map(n => n.replace(/\s+/g, ' ').toLocaleLowerCase())).size !== cleaned.length) { setError('خلّ لكل لاعب اسمًا مختلفًا حتى يكون التصويت واضحًا.'); return; }
    const pool: CrimeRole[] = Array(Math.max(1,Math.floor(cleaned.length/4))).fill('mafia');
    if (useDoctor) pool.push('doctor');
    if (useDetective) pool.push('detective');
    while (pool.length < cleaned.length) pool.push('citizen');
    const assigned = shuffle(pool);
    try { beginGameSave(storageKey); }
    catch { setError('تعذّر تجهيز حفظ الجولة. حاول مرة أخرى.'); return; }
    setOpening(config.settings.introEnabled!==false);
    setGame({ title:title.trim()||config.title, players: cleaned.map((name, i) => ({ id: `p${i}`, name, role: assigned[i], alive: true })), phase: 'reveal', round: 1, revealIndex: 0, nightStage: 0, target: null, protection: null, investigation: null, votes: {}, voteIndex: 0, announcement: '', winner: null, voteCounts: {}, discussionTime });
    setNames(cleaned);setDoctor(useDoctor);setDetective(useDetective);
    setSaved(null); setError(''); resetSecrets();
  }
  function complete(next: CrimeSession) {
    const winner = crimeWinner(next.players);
    if (winner) { setGame({ ...next, phase: 'over', winner }); onComplete?.(winner === 'mafia' ? 'المافيا' : 'أهل المدينة'); }
    else setGame(next);
    resetSecrets();
  }
  function nextRole() {
    if (!game) return;
    setGame({ ...game, revealIndex: game.revealIndex + 1, phase: game.revealIndex + 1 === game.players.length ? 'night' : 'reveal' }); resetSecrets();
  }
  function nextNightAction() {
    if (!game) return;
    let next = { ...game };
    const stage = nightStages[game.nightStage];
    if (stage === 'mafia') next.target = selection;
    if (stage === 'doctor') next.protection = selection;
    if (stage === 'detective') {
      if (!investigationShown) { playGameCue('investigate');setGame({ ...next, investigation: selection }); setInvestigationShown(true); return; }
    }
    if (game.nightStage < nightStages.length - 1) {
      next.nightStage += 1; setGame(next); resetSecrets(); return;
    }
    const result = resolveCrimeNight(next.players, next.target, next.protection);
    if(result.casualty)playGameCue('eliminate');
    next = { ...next, outcome:{id:game.round+'/night',kind:'night',round:game.round,eliminated:result.casualty?[{id:result.casualty.id,name:result.casualty.name}]:[],survived:!result.casualty,tied:false}, players: result.players, phase: 'day', announcement: result.casualty ? `مع شروق الشمس… غادر ${result.casualty.name} المدينة.` : 'أشرقت الشمس على خبر جميل: نجا الجميع هذه الليلة.', votes: {}, voteIndex: 0, dayClock: { until: Date.now() + discussionTime * 1000, remaining: discussionTime } };
    setSeconds(discussionTime); setTimerRunning(true); complete(next);
  }
  function castVote(target: string | null) {
    if (!game || !voter) return;
    const votes = { ...game.votes, [voter.id]: target };
    if (game.voteIndex < living.length - 1) { setGame({ ...game, votes, voteIndex: game.voteIndex + 1 }); resetSecrets(); return; }
    const result = resolveCrimeVote(game.players, votes);
    if(result.eliminated)playGameCue('eliminate');
    const announcement = result.eliminated ? `قررت المدينة استبعاد ${result.eliminated.name}. كان دوره: ${roles[result.eliminated.role].name}.` : result.tied ? 'تعادلت الأصوات. لن يُستبعد أحد هذه الجولة.' : 'امتنع الجميع عن التصويت. لن يُستبعد أحد هذه الجولة.';
    complete({ ...game, outcome:{id:game.round+'/vote',kind:'vote',round:game.round,eliminated:result.eliminated?[{id:result.eliminated.id,name:result.eliminated.name}]:[],survived:!result.eliminated,tied:result.tied}, players: result.players, votes, phase: 'vote-result', announcement, voteCounts: result.counts });
  }
  function newNight() {
    if (!game) return;
    setGame({ ...game, round: game.round + 1, phase: 'night', nightStage: 0, target: null, protection: null, investigation: null, votes: {}, voteIndex: 0 }); resetSecrets();
  }
  function resetGame() { setGame(null); setSaved(null); setResetOpen(false); setTimerRunning(false); resetSecrets(); try { releaseGameSave(storageKey); } catch { setStorageError(true); } }
  const living = game?.players.filter(p => p.alive) || [];
  const nightStages: CrimeRole[] = ['mafia', ...(living.some(p => p.role === 'doctor') ? ['doctor' as const] : []), ...(living.some(p => p.role === 'detective') ? ['detective' as const] : [])];
  const nightRole = game ? nightStages[game.nightStage] : null;
  const currentPlayer = game?.players[game.revealIndex];
  const voter = living[game?.voteIndex || 0];
  const selectedPlayer = living.find(p => p.id === selection);
  const NightIcon = nightRole ? roles[nightRole].icon : Moon;
  const publicPhase=game?.phase==='day'?'discussion':game?.phase==='vote-result'?'verdict':game?.phase==='over'?'finished':game?.phase;
  const nightNarration=game?.phase==='night'&&nightRole?'crime.narration.'+nightRole:publicPhase&&publicPhase!=='reveal'?'crime.narration.'+publicPhase:'';
  useMysteryNarration(game?`${storageKey}/${game.round}/${game.phase}/${game.nightStage}`:'',nightNarration,!!nightNarration&&!hostUnlocked&&!secretOpen&&!opening);
  const phaseName = !game ? 'جهّزوا الجلسة' : game.phase === 'reveal' ? 'توزيع الأدوار' : game.phase === 'night' ? 'المدينة نائمة' : game.phase === 'day' ? 'وقت النقاش' : game.phase === 'vote' ? 'صوت المدينة' : game.phase === 'over' ? 'أُغلقت القضية' : 'قرار المدينة';

  return <div className="crime-game" dir="rtl">
    {opening&&game&&<GameOpening game="crime" title={game.title||config.title} onDone={()=>setOpening(false)}/>}
    <div className="crime-topbar"><button className="crime-back" onClick={onExit}><ArrowRight size={18} /> كل الألعاب</button><span className="crime-stage-label"><span /> {phaseName}</span><div className="crime-top-actions"><MysteryGameDifference game="mafia"/><button aria-label="شرح اللعبة" onClick={() => setRulesOpen(true)}><BookOpen size={18} /></button>{game && <button aria-label="بدء لعبة جديدة" onClick={() => setResetOpen(true)}><RotateCcw size={18} /></button>}</div></div>
    <div className="crime-heading"><div className="crime-eyebrow"><Fingerprint size={17} /> كل وجه يحكي قصة. وكل قصة تخفي سرًا.</div><h1>{game?.title || config.title || 'مافيا'}<span className="crime-heading-dot">.</span></h1><p>{!game ? 'اجتمعوا، وزّعوا الأدوار… وخلّوا الشك يبدأ.' : `الجولة ${arabicNumber(game.round)} · ${arabicNumber(living.length)} أشخاص ما زالوا في المدينة`}</p></div>
    {storageError && <p className="crime-notice">الحفظ على هذا الجهاز غير متاح. أبقِ الصفحة مفتوحة لإكمال اللعبة.</p>}

    {!game && <div className="crime-setup-grid">
      <section className="crime-panel crime-setup-panel"><div className="crime-section-heading"><div><span className="crime-kicker">أولًا · سكان المدينة</span><h2>مين معنا الليلة؟</h2></div><span className="crime-count">{arabicNumber(names.length)} / ١٦</span></div>
        <p className="crime-muted">من ٥ إلى ١٦ لاعبًا، ومعكم راوٍ موثوق يدير الهاتف ولا يدخل في الأدوار.</p>
        {saved && <div className="crime-resume"><div><strong>القضية ما انتهت</strong><span>لديك جولة محفوظة · الجولة {arabicNumber(saved.round)}</span></div><button onClick={() => resumeSession(saved)}>إكمال اللعبة <ChevronLeft size={16}/></button></div>}
        <label className="mf-session-title">اسم الجلسة<input value={title} maxLength={80} onChange={event=>setTitle(event.target.value)}/></label>
        <div className="crime-name-grid">{names.map((name, i) => <label className="crime-name" key={i}><span>{arabicNumber(i + 1)}</span><input aria-label={`اسم اللاعب ${i + 1}`} placeholder={`اللاعب ${arabicNumber(i + 1)}`} value={name} maxLength={24} onChange={e => setNames(prev => prev.map((n, j) => i === j ? e.target.value : n))}/><button type="button" disabled={names.length <= 5} aria-label={`حذف اللاعب ${i + 1}`} onClick={() => setNames(prev => prev.filter((_, j) => i !== j))}><X size={15}/></button></label>)}</div>
        <button className="crime-add-player" disabled={names.length >= 16} onClick={() => setNames(prev => [...prev, ''])}><Plus size={17}/> أضف لاعبًا</button>
        <div className="crime-role-options"><label><input type="checkbox" checked={doctor} onChange={e => setDoctor(e.target.checked)}/><Heart size={18}/><span>الطبيب<small>فرصة نجاة كل ليلة</small></span></label><label><input type="checkbox" checked={detective} onChange={e => setDetective(e.target.checked)}/><Search size={18}/><span>المحقق<small>معلومة تغيّر القضية</small></span></label></div>
        <label className="crime-discussion-time"><span>وقت النقاش</span><select value={discussionTime} onChange={e=>setDiscussionTime(Number(e.target.value))}>{Array.from(new Set([30,60,90,120,180,300,discussionTime])).sort((a,b)=>a-b).map(value=><option key={value} value={value}>{arabicNumber(value)} ثانية</option>)}</select></label>
        <div className="crime-role-summary"><span><i className="mafia-dot"/>{arabicNumber(mafiaCount)} مافيا</span>{doctor && <span>١ طبيب</span>}{detective && <span>١ محقق</span>}<span>{arabicNumber(names.length - mafiaCount - Number(doctor) - Number(detective))} مواطن</span></div>
        {error && <p className="crime-error" role="alert">{error}</p>}<button className="crime-button crime-primary crime-start" disabled={hydrating} onClick={()=>start()}>{hydrating ? 'نستعيد آخر جولة…' : 'وزّع الأدوار سرًا'} <ChevronLeft size={20}/></button><small className="crime-storage-note">هاتف واحد · توزيع عشوائي · حفظ تلقائي</small>
      </section>
      <aside className="crime-intro"><MafiaGallery/><span className="crime-kicker">القواعد بسيطة. الثقة أصعب.</span><h2>أصدقاؤك…<br/>لكن هل تعرفهم فعلًا؟</h2><div className="crime-how"><div><b>٠١</b><p><strong>لكل شخص سر</strong><span>يمرّر الراوي الهاتف ليكشف كل لاعب دوره وحده.</span></p></div><div><b>٠٢</b><p><strong>الليل يكشف نواياكم</strong><span>المافيا تختار، الطبيب يحمي، والمحقق يبحث.</span></p></div><div><b>٠٣</b><p><strong>الصباح لكم</strong><span>ناقشوا الأدلة وصوّتوا. صوت واحد قد يحسم كل شيء.</span></p></div></div><button className="crime-link" onClick={() => setRulesOpen(true)}>اقرأ قواعد اللعبة <ChevronLeft size={16}/></button></aside>
    </div>}

    {game?.phase === 'reveal' && currentPlayer && <section className="crime-secret-panel crime-panel"><div className="crime-progress">{game.players.map((p, i) => <span key={p.id} className={i < game.revealIndex ? 'done' : i === game.revealIndex ? 'current' : ''}/>)}</div><span className="crime-kicker">بطاقة سرية · {arabicNumber(game.revealIndex + 1)} من {arabicNumber(game.players.length)}</span><h2>مرّر الهاتف إلى {currentPlayer.name}</h2>{!secretOpen ? <><div className="crime-sealed"><Fingerprint size={65} strokeWidth={1}/><span>دورك بينك وبين الشاشة</span></div><p className="crime-muted">تأكد أن لا أحد يشاهد، ثم افتح بطاقتك.</p><button className="crime-button crime-primary" onClick={() => {playGameCue('cardTurn');setSecretOpen(true);}}><Eye size={18}/> أنا {currentPlayer.name}، اكشف دوري</button></> : <><MafiaRoleBrief role={currentPlayer.role} partners={currentPlayer.role==='mafia'?game.players.filter(p=>p.role==='mafia'&&p.id!==currentPlayer.id).map(p=>p.name):[]}/><button className="crime-button crime-primary" onClick={nextRole}><EyeOff size={18}/> فهمت دوري، أخفِ البطاقة</button><p className="crime-muted crime-small">يختفي دورك قبل انتقال الهاتف إلى اللاعب التالي.</p></>}</section>}

    {game?.phase === 'night' && nightRole && <section className="crime-panel crime-night"><div className="crime-night-steps">{nightStages.map((role, i) => <span key={role} className={i === game.nightStage ? 'active' : i < game.nightStage ? 'done' : ''}>{i < game.nightStage ? <Check size={14}/> : <Moon size={14}/>} {roles[role].name}</span>)}</div><NightIcon size={40} className="crime-stage-icon"/><span className="crime-kicker">الليلة {arabicNumber(game.round)} · شاشة الراوي</span><h2>{nightRole === 'mafia' ? 'تنام المدينة… وتستيقظ المافيا' : nightRole === 'doctor' ? 'ينام الجميع… ويستيقظ الطبيب' : 'ينام الجميع… ويستيقظ المحقق'}</h2>{!hostUnlocked ? <><p className="crime-muted">الهاتف الآن عند الراوي فقط. اطلب من الجميع إغلاق أعينهم، ثم نادِ {nightRole === 'mafia' ? 'المافيا' : roles[nightRole].name} بصوتك.</p><div className="crime-sealed compact"><EyeOff size={46} strokeWidth={1}/><span>اخفِ هذه الشاشة عن بقية اللاعبين</span></div><button className="crime-button crime-primary" onClick={() => setHostUnlocked(true)}>أنا الراوي، افتح الاختيار <ChevronLeft size={18}/></button></> : <><p className="crime-muted">{nightRole === 'mafia' ? 'أشِر إلى الهدف بصمت. لا تختار أحدًا من المافيا.' : nightRole === 'doctor' ? 'من تريد أن تحمي الليلة؟ تستطيع اختيار نفسك.' : 'عن أي شخص تريد أن تحقق الليلة؟'}</p>{!investigationShown ? <><div className="crime-target-grid">{living.filter(p => nightRole === 'mafia' ? p.role !== 'mafia' : nightRole === 'detective' ? p.role !== 'detective' : true).map(p => <button className={selection === p.id ? 'selected' : ''} key={p.id} onClick={() => setSelection(p.id)}><span className="crime-avatar">{p.name.slice(0, 1)}</span>{p.name}{selection === p.id && <Check size={17}/>}</button>)}</div><button className="crime-button crime-primary" disabled={!selection} onClick={nextNightAction}>{nightRole === 'detective' ? 'اكشف نتيجة التحقيق سرًا' : `تأكيد اختيار ${selectedPlayer?.name || 'اللاعب'}`} <ChevronLeft size={18}/></button></> : <><MafiaInvestigation inquiry={{round:game.round,name:game.players.find(p=>p.id===game.investigation)?.name??'اللاعب',mafia:game.players.find(p=>p.id===game.investigation)?.role==='mafia'}}/><button className="crime-button crime-primary" onClick={nextNightAction}><EyeOff size={18}/> أخفِ النتيجة وأنهِ الليل</button></>}</>}</section>}

    {game?.outcome&&['day','vote-result','over'].includes(game.phase)&&<MafiaOutcome outcome={game.outcome}/>}
    {game?.phase === 'day' && <section className="crime-panel crime-day"><Sun size={43} className="crime-stage-icon"/><span className="crime-kicker">صباح جديد · الجولة {arabicNumber(game.round)}</span><h2>{game.outcome?'المدينة تحتاج أصواتكم':game.announcement}</h2><p className="crime-muted">افتحوا أعينكم. من تصرف بغرابة؟ استمعوا لبعضكم قبل التصويت.</p><div className={`crime-timer ${seconds === 0 ? 'finished' : ''}`}><span>{Math.floor(seconds / 60).toLocaleString('ar-SA', { minimumIntegerDigits: 2 })}:{(seconds % 60).toLocaleString('ar-SA', { minimumIntegerDigits: 2 })}</span><small>{seconds === 0 ? 'انتهى وقت النقاش' : 'وقت النقاش'}</small><div><button aria-label={timerRunning ? 'إيقاف المؤقت' : 'تشغيل المؤقت'} onClick={() => setDiscussionClock(!timerRunning, seconds || discussionTime)}>{timerRunning ? <Pause size={18}/> : <Play size={18}/>}</button><button aria-label="إعادة المؤقت" onClick={() => setDiscussionClock(true, discussionTime)}><RotateCcw size={17}/></button></div></div><div className="crime-living-chips">{game.players.map(p => <span key={p.id} className={!p.alive ? 'eliminated' : ''}>{!p.alive && <X size={13}/>} {p.name}</span>)}</div><button className="crime-button crime-primary" onClick={() => { setGame({ ...game, phase: 'vote', voteIndex: 0, votes: {} }); setTimerRunning(false); resetSecrets(); }}>ابدأ التصويت <ChevronLeft size={18}/></button><p className="crime-small crime-muted">اللاعب المستبعد يتابع بصمت ولا يصوّت.</p></section>}

    {game?.phase === 'vote' && voter && <section className="crime-panel crime-vote"><span className="crime-kicker">صوت {arabicNumber(game.voteIndex + 1)} من {arabicNumber(living.length)}</span><h2>دور {voter.name} للتصويت</h2>{!secretOpen ? <><div className="crime-sealed compact"><Fingerprint size={57} strokeWidth={1}/><span>صوت واحد. قرار مصيري.</span></div><p className="crime-muted">مرّر الهاتف إلى {voter.name}. اختياره سيبقى مخفيًا حتى اكتمال الأصوات.</p><button className="crime-button crime-primary" onClick={() => {playGameCue('cardTurn');setSecretOpen(true);}}>أنا {voter.name}، دعني أصوّت <ChevronLeft size={18}/></button></> : <><p className="crime-muted">من تشك أنه من المافيا؟</p><div className="crime-target-grid">{living.map(p => <button key={p.id} className={selection === p.id ? 'selected' : ''} onClick={() => setSelection(p.id)}><span className="crime-avatar">{p.name.slice(0, 1)}</span>{p.name}{selection === p.id && <Check size={17}/>}</button>)}</div><div className="crime-vote-actions"><button className="crime-button crime-primary" disabled={!selection} onClick={() => castVote(selection)}>تأكيد التصويت لـ {selectedPlayer?.name || '…'}</button><button className="crime-button crime-secondary" onClick={() => castVote(null)}>أمتنع عن التصويت</button></div></>}</section>}

    {game?.phase === 'vote-result' && <section className="crime-panel crime-day"><ShieldCheck size={48} className="crime-stage-icon"/><span className="crime-kicker">انتهى التصويت</span><h2>{game.announcement}</h2><div className="crime-results">{game.players.filter(p => game.voteCounts[p.id]).sort((a,b) => game.voteCounts[b.id] - game.voteCounts[a.id]).map(p => <div key={p.id}><span>{p.name}</span><span>{arabicNumber(game.voteCounts[p.id])} صوت</span></div>)}</div><p className="crime-muted">القضية ما زالت مفتوحة. المدينة تستعد لليلة أخرى.</p><button className="crime-button crime-primary" onClick={newNight}><Moon size={18}/> حلول الليل التالي</button></section>}

    {game?.phase === 'over' && <section className="crime-panel crime-finale"><WinnerStage title={game.winner==='mafia'?'فازت المافيا':'فاز أهل المدينة'} subtitle={'أُغلقت القضية بعد '+arabicNumber(game.round)+' جولات.'} color={game.winner==='mafia'?'#973654':'#367565'}/><h3>كل الأسرار… على الطاولة</h3><div className="crime-final-roles">{game.players.map(p => <div key={p.id} className={`role-${p.role}`}><MafiaPortrait role={p.role} variant="thumb"/><strong>{p.name}</strong><span>{roles[p.role].name}</span>{!p.alive && <small>مستبعد</small>}</div>)}</div><div className="crime-finale-actions"><button className="crime-button crime-primary" onClick={()=>start(game.players.map(p=>p.name),game.players.some(p=>p.role==='doctor'),game.players.some(p=>p.role==='detective'))}><Play size={18}/> توزيع جديد بنفس اللاعبين</button><button className="crime-button crime-secondary" onClick={resetGame}>تعديل اللاعبين</button><button className="crime-button crime-secondary" onClick={onExit}>كل الألعاب</button></div></section>}

    {game && game.phase !== 'over' && <div className="crime-game-footnote"><EyeOff size={15}/><span>جلسة محلية بهاتف واحد. الراوي وحده يدير شاشات الليل.</span></div>}
    {rulesOpen && <div className="crime-modal-backdrop" onClick={() => setRulesOpen(false)}><section className="crime-modal" role="dialog" aria-modal="true" aria-label="قواعد مافيا" onClick={e => e.stopPropagation()}><button className="crime-modal-close" aria-label="إغلاق الشرح" onClick={() => setRulesOpen(false)}><X size={20}/></button><span className="crime-kicker">دليلك إلى أول ليلة</span><h2>الثقة جزء من اللعبة</h2><p>تحتاجون ٥–١٦ لاعبًا وراويًا إضافيًا موثوقًا. الراوي يدير الهاتف ويرى الخيارات السرية، لذلك لا يشارك كلاعب. لا تحتاجون أجهزة متعددة.</p><ol><li><strong>توزيع الأدوار:</strong> يفتح كل لاعب بطاقته سرًا، ثم يخفيها قبل تسليم الهاتف.</li><li><strong>الليل:</strong> يغمض الجميع أعينهم. ينادي الراوي المافيا لتختار هدفًا بصمت، ثم الطبيب للحماية، ثم المحقق للتحقيق. ينام كل دور قبل استيقاظ التالي.</li><li><strong>الصباح:</strong> يُعلن من خرج، دون كشف دوره. إن حمى الطبيب الهدف ينجو. يتناقش الأحياء فقط.</li><li><strong>التصويت:</strong> لكل لاعب حي صوت واحد أو امتناع. يُستبعد صاحب أعلى عدد من الأصوات وتُكشف هويته. عند التعادل لا يُستبعد أحد.</li><li><strong>الفوز:</strong> تفوز المدينة باستبعاد كل المافيا. تفوز المافيا عندما يصبح عددها مساويًا لبقية الأحياء أو أكثر.</li></ol><p className="crime-notice">تُحفظ الجلسة وأدوارها لتستطيع إكمالها. لا تترك الهاتف مع اللاعبين دون إشراف الراوي.</p><button className="crime-button crime-primary" onClick={() => setRulesOpen(false)}>فهمنا، نبدأ اللعب</button></section></div>}
    {resetOpen && <div className="crime-modal-backdrop"><section className="crime-modal crime-confirm" role="dialog" aria-modal="true" aria-label="بدء ليلة جديدة"><RotateCcw size={31}/><h2>ننهي هذه الليلة؟</h2><p>ستبقى هذه الجولة في سجل الجلسات، وستعود إلى اختيار لاعبين لليلة جديدة.</p><div><button className="crime-button crime-primary" onClick={resetGame}>نعم، ليلة جديدة</button><button className="crime-button crime-secondary" onClick={() => setResetOpen(false)}>نكمل اللعب</button></div></section></div>}
  </div>;
}
