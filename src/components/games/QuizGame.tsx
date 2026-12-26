'use client';
import GameOpening from '../GameOpening';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight, Check, CheckCheck, ChevronLeft, Clock3, Crown, Grid2X2, HelpCircle, Hourglass, Layers,
  Scissors, CornerUpLeft, HandCoins, Lightbulb, PhoneCall, PhoneOff, Play, RotateCcw, Search, Shuffle, Sparkles, Target, Trophy, Users, X, Zap,
} from 'lucide-react';
import type { GameProps, Question } from '../../lib/types';
import { arabicNumber, difficultyLabels, shuffle } from '../../lib/types';
import {
  MIN_CATEGORIES, MAX_CATEGORIES, QUESTIONS_PER_CATEGORY, createQuizBoard, eligibleQuizCategory,
  uniqueQuizQuestions, createQuizSession, quizNumber, restoreQuizSession, answeredQuizSlots,
  selectQuizTile, cancelQuizTile, showQuizQuestion, availableHelper, useQuizHelper, resumeLegacyQuizClock, resolveLocalQuizResponse, quizAnswerTeam, endQuizCall,
  secondsLeft, phoneLeft, revealQuizAnswer, awardQuizSlot, awardPoints, changeQuizGoal, finishLocalQuiz, winnerOf, quizReplacements, replaceQuizQuestion,
  type Helper, type QuizSession, type QuizSlot, type Team,
} from '../../lib/quiz-engine';
import { answersMatch } from '../../lib/answer-match';
import { loadGameSave, writeGameSave, deleteGameSave, beginGameSave, releaseGameSave } from '@/lib/game-saves';
import CategoryArt from '../CategoryArt';
import {useGameAudio} from '@/hooks/use-game-audio';
import QuizGoalFields from './QuizGoalFields';
import WinnerStage from '../WinnerStage';
import './quiz.css';

const teamColors = ['#7962e8', '#259b80'];
const groupNames = ['الكل', 'ثقافة ومجتمع', 'علوم وطبيعة', 'رياضة', 'فن وترفيه'];
const groups = [[], ['general', 'saudi', 'geography', 'history', 'islamic', 'arabic', 'landmarks'],
  ['science', 'animals', 'space', 'technology', 'nature'], ['sports', 'football'], ['arts', 'puzzles', 'children', 'food']];
const helperNames: Record<Helper, string> = { pit: 'الحفرة', double: 'ضاعف النقاط', time:'تمديد دقيقة', friend:'اتصال بصديق', eliminate:'حذف خيارين', pass:'تمرير السؤال', steal:'فتح السرقة' };
const helperIcons = { pit: Layers, double: Zap, time: Hourglass, friend: PhoneCall, eliminate:Scissors,pass:CornerUpLeft,steal:HandCoins };
const helperOrder: Helper[] = ['pit','double','friend','time','eliminate','pass','steal'];
const colorStyle = (name: string, value: string) => ({ [name]: value } as CSSProperties);

function Dialog({ title, children, onClose, className = 'qg-small-modal' }: {
  title: string; children: ReactNode; onClose?: () => void; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current?.();
      if (e.key !== 'Tab') return;
      const items = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, [tabindex="0"]');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (before?.isConnected) before.focus(); };
  }, []);
  return <div className="qg-overlay"><div className={className} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
    {onClose && <button className="qg-modal-close" onClick={onClose} aria-label="إغلاق"><X size={17} /></button>}
    {children}
  </div></div>;
}

function Setup({ data, config, saved, onStart, onResume, onDiscard, ready }: GameProps & {
  saved: QuizSession | null; onStart: (s: QuizSession) => void; onResume: () => void; onDiscard: () => void; ready: boolean;
}) {
  const [sessionName, setSessionName] = useState(config.title);
  const [teams, setTeams] = useState<[string, string]>(['فريق النجوم', 'فريق الأبطال']);
  const [selected, setSelected] = useState<string[]>([]);
  const randomCount = quizNumber(config.settings.defaultCategoryCount, 6, 4, 8);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState(0);
  const difficulty = 'mixed';
  const [error, setError] = useState('');
  const categories = data.categories.filter(c => c.enabled);
  const choice = categories.map(category => ({ category,
    eligible: eligibleQuizCategory(data.questions, category.id, difficulty),
    count: uniqueQuizQuestions(data.questions, category.id).length,
  }));
  const eligible = choice.filter(item => item.eligible).map(item => item.category);
  const visible = choice.filter(({ category }) => {
    const section = groups.findIndex((ids, index) => index > 0 && ids.includes(category.id));
    return category.name.includes(search.trim()) && (!group || (section < 0 ? 1 : section) === group);
  });
  const defaultGoal=quizNumber(config.settings.targetScore,2000,0,100000);
  const [target,setTarget]=useState<number|null>(defaultGoal);
  const enoughNames = teams.every(t => t.trim().length > 0) && teams[0].trim() !== teams[1].trim();
  const canStart = ready && target!==null && target<=100000 && !!sessionName.trim() && enoughNames && selected.length >= MIN_CATEGORIES && selected.length <= MAX_CATEGORIES;
  const timer = quizNumber(config.settings.timer, 60, 20, 180);
  function toggle(id: string) {
    setError('');
    if (selected.includes(id)) setSelected(selected.filter(x => x !== id));
    else if (selected.length < MAX_CATEGORIES) setSelected([...selected, id]);
    else setError('اخترت ٨ فئات. أزل إحداها لتبدّلها بفئة أخرى.');
  }
  function start() {
    if (!canStart) return;
    try {
      const slots = createQuizBoard(data.questions, categories, selected, difficulty);
      const chosen = selected.map(id => categories.find(c => c.id === id)!);
      onStart({...createQuizSession([teams[0].trim(), teams[1].trim()], chosen, slots, {...config.settings,targetScore:target}), sessionName:sessionName.trim()});
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر بدء الجولة. حاول مجددًا.'); }
  }
  return <>
    <header className="qg-cover">
      <div className="qg-cover-copy"><span className="qg-eyebrow"><Sparkles size={16} /> تحدّي الفرق</span>
        <h1>{config.title}</h1><p>اختاروا فئاتكم، وخلّوا كل إجابة تقرّب فريقكم من الفوز.</p>
        <div className="qg-cover-facts"><span><Users size={16} /> فريقان</span><span><Grid2X2 size={16} /> ٤–٨ فئات</span><span><Target size={16} /> {target ? `${arabicNumber(target)} نقطة للفوز` : 'الأعلى نقاطًا يفوز'}</span></div>
      </div>
      <div className="qg-cover-art" aria-hidden="true"><i>✦</i><span className="qg-cover-tile qg-cover-one">س</span><span className="qg-cover-tile qg-cover-two">ج</span><b>+٦٠٠</b></div>
    </header>
    {saved && <div className="qg-resume"><div><strong>{saved.finished ? 'نتيجة آخر جولة محفوظة' : 'جولتكم السابقة بانتظاركم'}</strong>
      <span>{saved.teams.join(' ضد ')} · {arabicNumber(answeredQuizSlots(saved.slots))} من {arabicNumber(saved.slots.length)} سؤالًا</span></div>
      <div><button className="qg-button qg-primary" onClick={onResume}>{saved.finished ? 'عرض النتيجة' : 'نكمل اللعب'}<ChevronLeft size={16} /></button>
        <button className="qg-button qg-ghost" onClick={onDiscard}>حذف الحفظ</button></div></div>}
    <div className="qg-setup-layout">
      <section className="qg-category-section">
        <div className="qg-section-title"><div><span className="qg-step">١</span><h2>مجالات الجولة</h2></div><span className="qg-selected-count">{arabicNumber(selected.length)} من ٨</span></div>
        <p className="qg-section-lead">اختر من ٤ إلى ٨ فئات. كل فئة تضيف ستة أسئلة إلى اللوحة.</p>
        <div className="qg-draw-tools"><label className="qg-search"><Search size={17} /><input aria-label="ابحث عن فئة" placeholder="ابحث عن فئة…" value={search} onChange={e => setSearch(e.target.value)} /></label>
          <div className="qg-draw-count"><button className="qg-button qg-ghost" disabled={eligible.length < MIN_CATEGORIES} onClick={() => {
            setSelected(shuffle(eligible).slice(0, randomCount).map(c => c.id)); setError('');
          }}><Shuffle size={16} /> اختيار عشوائي</button></div>
        </div>
        <div className="qg-group-tabs" aria-label="تصفية المجالات">{groupNames.map((name, i) => <button key={name} aria-pressed={group === i} className={group === i ? 'chosen' : ''} onClick={() => setGroup(i)}>{name}</button>)}</div>
        <div className="qg-categories">{visible.map(({ category, eligible: enabled, count }) => {
          const chosen = selected.includes(category.id);
          return <button key={category.id} aria-pressed={chosen} disabled={!enabled} onClick={() => toggle(category.id)} className={`qg-category ${chosen ? 'qg-category-selected' : ''}`} style={colorStyle('--category-color', category.color)}>
            <span className="qg-category-check">{chosen && <Check size={13} />}</span><CategoryArt category={category} /><strong>{category.name}</strong>
            <small>{enabled ? `${arabicNumber(count)} سؤال` : 'أسئلة غير كافية لهذا المستوى'}</small></button>;
        })}</div>
        {visible.length === 0 && <div className="qg-empty"><Search size={26} /><p>لا توجد فئات تطابق بحثك.</p><button className="qg-button qg-ghost" onClick={() => { setSearch(''); setGroup(0); }}>عرض الكل</button></div>}
      </section>
      <aside className="qg-setup-sidebar"><div className="qg-setup-card">
        <div className="qg-section-title"><div><span className="qg-step">٢</span><h2>إعدادات الجولة</h2></div></div>
        <label className="qg-field"><span>اسم الجلسة</span><input value={sessionName} onChange={e=>setSessionName(e.target.value)} maxLength={80} required/></label>
        {teams.map((team, i) => <label key={i} className="qg-field"><span><i style={{ background: teamColors[i] }} />اسم الفريق {i ? 'الثاني' : 'الأول'}</span>
          <input value={team} maxLength={28} onChange={e => setTeams(teams.map((t, j) => j === i ? e.target.value : t) as [string, string])} /></label>)}
        <QuizGoalFields value={target} defaultGoal={defaultGoal} onChange={setTarget}/>
        <div className="qg-game-facts"><span><Lightbulb size={16} />{arabicNumber(selected.length * QUESTIONS_PER_CATEGORY)} سؤالًا</span><span><Clock3 size={16} />{arabicNumber(timer)} ثانية للسؤال</span></div>
        {selected.length > 0 && <div className="qg-selection-chips">{selected.map(id => <button key={id} onClick={() => toggle(id)} aria-label={`إزالة ${categories.find(c => c.id === id)?.name}`}>{categories.find(c => c.id === id)?.name}<X size={12} /></button>)}</div>}
        {error && <p className="qg-error" role="alert">{error}</p>}
        {eligible.length < MIN_CATEGORIES && <p className="qg-error">المتاح {arabicNumber(eligible.length)} فئات بهذا المستوى. تحتاج الجولة إلى ٤ فئات على الأقل.</p>}
        {!enoughNames && <p className="qg-error">أدخل اسمين مختلفين للفريقين.</p>}
        <button className="qg-button qg-primary qg-start" disabled={!canStart} onClick={start}><Play size={17} /> ابدأ التحدّي</button>
        <p className="qg-small-note qg-centered">{selected.length < MIN_CATEGORIES ? `باقي ${arabicNumber(MIN_CATEGORIES - selected.length)} للوصول إلى الحد الأدنى.` : `جاهزين بـ ${arabicNumber(selected.length)} فئات.`}</p>
      </div></aside>
    </div>
    <div className="qg-mobile-launch"><span>{arabicNumber(selected.length)} فئات <small>· {arabicNumber(selected.length * QUESTIONS_PER_CATEGORY)} سؤالًا</small></span><button className="qg-button qg-primary" disabled={!canStart} onClick={start}><Play size={15} /> ابدأ الجولة</button></div>
  </>;
}

function Board({ title, session: s, onTile, onResult }: { title: string; session: QuizSession; onTile: (id: string) => void; onResult: () => void }) {
  const answered = answeredQuizSlots(s.slots);
  return <>
    <header className="qg-board-header"><div><span className="qg-eyebrow">{s.finished ? 'انتهت الجولة' : 'لوحة التحدّي'}</span><h1>{title}</h1></div><div className="qg-progress-text"><CheckCheck size={17} />{arabicNumber(answered)} من {arabicNumber(s.slots.length)} سؤالًا</div></header>
    <div className="qg-scorebar">{s.teams.map((team, i) => <div key={i} className={`qg-score-team ${s.turn === i && !s.finished ? 'qg-team-active' : ''}`} style={colorStyle('--team-color', teamColors[i])}>
      <div><span>{s.finished ? 'الرصيد النهائي' : s.turn === i ? 'الدور عليكم' : 'الفريق المنافس'}</span><h2>{team}</h2></div><strong>{arabicNumber(s.scores[i])}</strong>
      <div className="qg-team-tools" role="group" aria-label={`مساعدات ${team}`}>{helperOrder.filter(k => s.enabledHelpers[k]).map(k => {
        const Icon = helperIcons[k], label = `${helperNames[k]} · ${s.helpers[i][k] ? 'استُخدمت' : 'متاحة'}`;
        return <span key={k} role="img" className={s.helpers[i][k] ? 'qg-used' : ''} title={label} aria-label={label}><Icon size={14} /></span>;
      })}</div></div>)}<span className="qg-versus" aria-hidden="true">ضد</span></div>
    <div className="qg-progress-track"><span style={{ width: `${answered / s.slots.length * 100}%` }} /></div>
    <div className="qg-board-hint"><span>{s.finished ? 'اكتملت المواجهة' : `الدور الآن لـ ${s.teams[s.turn]} · اختاروا قيمة السؤال.`}</span>
      {s.finished ? <button className="qg-button qg-ghost" onClick={onResult}><Trophy size={16} /> عرض النتيجة</button> : s.targetScore > 0 && <span className="qg-target-tag"><Target size={15} />الهدف {arabicNumber(s.targetScore)}</span>}</div>
    <div className="qg-board">{s.categories.map(category => <section className="qg-board-column" key={category.id} style={colorStyle('--category-color', category.color)}>
      <header><CategoryArt category={category} /><h3>{category.name}</h3></header><div className="qg-column-slots">{s.slots.filter(x => x.categoryId === category.id).map(slot => {
        const used = slot.answeredBy !== undefined;
        return <button key={slot.id} disabled={used || s.finished} className={`qg-point ${used ? 'qg-point-answered' : ''}`} onClick={() => onTile(slot.id)}
          aria-label={`${category.name}، ${arabicNumber(slot.points)} نقطة${used ? '، حُسم السؤال' : ''}`} style={typeof slot.answeredBy === 'number' ? colorStyle('--answer-color', teamColors[slot.answeredBy]) : undefined}>
          {used ? <><Check size={15} /><small>{slot.answeredBy == null ? 'لا أحد' : s.teams[slot.answeredBy]}</small></> : <><strong>{arabicNumber(slot.points)}</strong><small>نقطة</small></>}
        </button>;
      })}</div></section>)}</div>
    <p className="qg-small-note qg-centered">تُحفظ الجولة تلقائيًا بعد كل قرار.</p>
  </>;
}

function QuizQuestion({ session: s, slot, bank, update, award, onManage }: {onManage:()=>void; session: QuizSession; slot: QuizSlot; bank:Question[]; update: (change: (s: QuizSession) => QuizSession) => void; award: (team: Team | null) => void }) {
  const [now, setNow] = useState(Date.now);
  const [phone, setPhone] = useState('');
  const [response,setResponse]=useState('');
  const normalizedPhone = phone.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace(/[()\s-]/g, '');
  const dialable = /^\+?[0-9]{6,15}$/.test(normalizedPhone);
  useEffect(() => {
    setNow(Date.now());
    if (s.stage !== 'question' || s.deadline === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [s.stage, s.deadline]);
  const remaining = secondsLeft(s, now), calling = phoneLeft(s, now);
  const category = s.categories.find(c => c.id === slot.categoryId)!;
  const answering=quizAnswerTeam(s),other=answering===0?1:0;
  function helperButton(kind: Helper) {
    if (!s.enabledHelpers[kind]) return null;
    const Icon = helperIcons[kind], used = s.helpers[kind==='steal'?other:answering][kind];
    return <button key={kind} disabled={!availableHelper(s,kind,now)}
      onClick={() => update(state => useQuizHelper(state, kind, Date.now()))}><Icon size={17} />
      {kind==='steal'?'السرقة لفريق '+s.teams[other]:helperNames[kind]}{used && <small>{s.modifier === kind ? 'مفعّلة' : 'استُخدمت'}</small>}</button>;
  }
  const before = s.stage === 'brief';
  const canSubmit=s.stage==='question'&&s.deadline!==null&&remaining>0&&!calling&&!s.missed;
  function reply(value:string){if(canSubmit&&value.trim())award(answersMatch(value,slot.question.answer)?answering:null);}
  const hasReplacement = useMemo(() => quizReplacements(s, bank).length > 0, [s, bank]);
  return <Dialog title={before ? 'قبل فتح السؤال' : slot.question.question} className="qg-question-modal" onClose={before ? () => update(cancelQuizTile) : undefined}>
    <div className="qg-modal-meta"><span>{category.name} · {difficultyLabels[slot.question.difficulty]}</span><strong>{arabicNumber(awardPoints(s,slot,answering))} نقطة</strong></div>
    {before ? <div className="qg-brief"><div className="qg-mystery-card" aria-hidden="true">؟</div>
      <span className="qg-eyebrow">قبل معرفة السؤال</span><h2>{s.teams[s.turn]}، تختارون مساعدة؟</h2>
      <p>تظهر صياغة السؤال ويبدأ المؤقت عند الضغط على «افتح السؤال».</p>
      {(s.enabledHelpers.pit || s.enabledHelpers.double) && <><div className="qg-question-helpers">{helperButton('pit')}{helperButton('double')}</div>
        <p className="qg-small-note">{s.modifier ? `اختياركم لهذا السؤال «${helperNames[s.modifier]}».` : 'يمكن اختيار مساعدة واحدة هنا. تُستخدم كل مساعدة مرة واحدة لكل فريق.'}</p>
        {s.enabledHelpers.pit && <p className="qg-small-note">الحفرة تخصم قيمة السؤال من رصيد المنافس إذا أجاب فريق الدور صحيحًا، وقد يصبح رصيده بالسالب.</p>}</>}
      <button className="qg-button qg-primary qg-start" onClick={() => update(state => showQuizQuestion(state, Date.now()))}><Play size={17} /> افتح السؤال</button>
    </div> : <>
      <div className={`qg-timer ${remaining === 0 ? 'qg-time-up' : ''}`}><Clock3 size={20} /><b>{arabicNumber(remaining)}</b>
        <span>{s.stage === 'answer' ? 'وقت الإجابة' : calling > 0 ? 'موقوف للمكالمة' : remaining === 0 ? 'انتهى الوقت' : s.deadline === null ? 'موقوف' : 'ثانية'}</span>
        {s.stage==='question' && s.deadline===null && remaining>0 && !s.missed && <button onClick={()=>update(state=>resumeLegacyQuizClock(state,Date.now()))}>استئناف الجلسة</button>}</div>
      <span className="qg-question-turn">السؤال لـ {s.teams[answering]} {s.modifier && `· ${helperNames[s.modifier]}`}</span>
      <div className="qg-revealed-card" key={slot.question.id}><h2>{slot.question.question}</h2>
        {!!slot.question.options?.length && <><p className="qg-small-note">اختر جواب {s.teams[answering]} ليُحتسب مباشرة.</p><ol className="qg-question-options">{slot.question.options.map(option=><li key={option} className={s.removed.includes(option)?'qg-eliminated':undefined}><button type="button" disabled={!canSubmit||s.removed.includes(option)} onClick={()=>reply(option)}>{s.removed.includes(option)?'خيار محذوف':option}</button></li>)}</ol></>}
        {!slot.question.options?.length&&slot.question.format!=='charade'&&s.stage==='question'&&<form className="qg-answer-input" onSubmit={e=>{e.preventDefault();reply(response);}}><label className="qg-field">جواب {s.teams[answering]}<input disabled={!canSubmit} value={response} onChange={e=>setResponse(e.target.value)} maxLength={500} autoComplete="off"/></label><button type="submit" className="qg-button qg-primary" disabled={!canSubmit||!response.trim()}>إرسال الإجابة</button></form>}
        {s.missed&&<p role="status" className="qg-small-note">الإجابة غير صحيحة. يمكن فتح السرقة للفريق الآخر أو إنهاء السؤال.</p>}
      </div>
      {s.stage === 'question' ? <>
        <div className="qg-replace"><button className="qg-button qg-ghost" disabled={!hasReplacement} onClick={()=>update(current=>replaceQuizQuestion(current, bank, Date.now()))}><Shuffle size={16}/>تبديل السؤال</button>
          {!hasReplacement&&<small>لا يوجد بديل جديد بالمستوى نفسه في هذه الفئة.</small>}</div>
        <span className="qg-phase-label">أدوات الفريق خلال السؤال</span><div className="qg-question-helpers">{(['eliminate','time','pass','steal','friend'] as Helper[]).map(helperButton)}</div>
        {s.enabledHelpers.steal&&<p className="qg-small-note">السارق {s.teams[s.attempt==='steal'?answering:other]} يحصل على {arabicNumber(Math.round(slot.points*s.stealRate/100))} من {arabicNumber(slot.points)} نقطة إذا أجاب صح. لا تُطبّق الحفرة أو المضاعفة على السرقة.</p>}
        {s.attempt==='original'&&<p className="qg-small-note">{s.missed||remaining===0?'تتاح السرقة للفريق الآخر قبل كشف الحل.':'تتاح السرقة بعد الخطأ أو انتهاء المؤقت، والتمرير ينقل الدور مباشرة.'}</p>}
        {canSubmit&&<div className="qg-oral"><small>إذا أجاب الفريق شفهيًا</small><div className="qg-award-buttons"><button className="qg-button qg-primary" onClick={()=>award(answering)}><Check size={15}/>صحيحة</button><button className="qg-button qg-ghost" onClick={()=>award(null)}><X size={15}/>خاطئة</button></div></div>}
        {calling > 0 && <div className="qg-call"><PhoneCall size={21} /><div><strong>اتصلوا بصديقكم الآن</strong><span>مؤقت المكالمة {arabicNumber(calling)} ثانية. يعود وقت السؤال تلقائيًا.</span></div>
          <button onClick={() => update(state => endQuizCall(state, Date.now()))}><PhoneOff size={15} /> إنهاء</button>
          <div className="qg-dial-row"><label><span>رقم الصديق (اختياري)</span><input type="tel" inputMode="tel" dir="ltr" value={phone} maxLength={26} onChange={e => setPhone(e.target.value)} placeholder="+966…" /></label>
            {dialable && <a href={`tel:${normalizedPhone}`}><PhoneCall size={14} /> فتح الاتصال</a>}</div></div>}
        <button className="qg-button qg-primary qg-reveal" onClick={() => update(state => revealQuizAnswer(state, Date.now()))}><Lightbulb size={17} /> إظهار الإجابة</button>
      </> : <><div className="qg-answer"><span><Check size={15} /> الإجابة الصحيحة</span><strong>{slot.question.answer}</strong></div>
        <h3 className="qg-award-title">هل أجاب {s.teams[answering]} إجابة صحيحة؟</h3><div className="qg-award-buttons">
          <button className="qg-award" disabled={s.missed} style={colorStyle('--team-color',teamColors[answering])} onClick={()=>award(answering)}><span><Check size={15}/> صحيحة</span><strong>+{arabicNumber(awardPoints(s,slot,answering))}</strong></button>
          <button className="qg-button qg-ghost" onClick={()=>award(null)}>لم يُجب إجابة صحيحة</button></div></>}
    </>}
    <button className="qg-button qg-ghost qg-start" onClick={onManage}><Target size={16}/>هدف الفوز أو إنهاء الجلسة</button>
  </Dialog>;
}

export default function QuizGame(props: GameProps) {
  return <QuizRound key={props.config.id} {...props} />;
}

function QuizRound(props: GameProps) {
  const { config, onExit, onComplete } = props;
  const play=useGameAudio();
  const key = `samar-quiz-${config.id}-v1`;
  const [opening,setOpening]=useState(false);
  const [session, setSession] = useState<QuizSession | null>(null);
  const [saved, setSaved] = useState<QuizSession | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [dialog, setDialog] = useState<'rules' | 'reset' | 'result' | 'discard' | 'manage' | null>(null);
  const [goal,setGoal]=useState<number|null>(2000);
  function openManagement(){if(session&&!session.finished){setGoal(session.targetScore);setDialog('manage');}}
  const lastAward = useRef<QuizSession | null>(null);
  useEffect(() => {
    let mounted = true;
    setReady(false);
    loadGameSave(key).then((raw: unknown) => {
      if (!mounted) return;
      const restored = restoreQuizSession(raw);
      if (restored && /\/saved\/?$/.test(window.location.hash)) {
        setSession(restored);
        setDialog(restored.finished ? 'result' : null);
      } else setSaved(restored);
      if (raw && !restored) setMessage('تعذّر قراءة الحفظ السابق لهذه اللعبة. يمكنك بدء جولة جديدة.');
    })
      .catch(() => { if (mounted) setMessage('تعذر استرجاع الجولة المحفوظة. يمكنك بدء جولة جديدة.'); })
      .finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, [key]);
  useEffect(() => {
    if (!ready || !session) return;
    writeGameSave(key, session);
  }, [ready, key, session]);
  const active = session?.slots.find(x => x.id === session.activeId);
  const update = (change: (s: QuizSession) => QuizSession) => setSession(old => old ? change(old) : null);
  function reset() { releaseGameSave(key); setSession(null); setSaved(null); setDialog(null); }
  function award(team: Team | null) {
    if (!session || lastAward.current === session) return;
    const next = session.stage==='question'?resolveLocalQuizResponse(session,team!==null,Date.now(),props.data.questions):awardQuizSlot(session,team,props.data.questions);
    if (next === session) return;
    lastAward.current = session;
    if(!next.finished||winnerOf(next)!==null)play(next.finished?'finish':team!==null?'correct':'wrong');
    setSession(next);
    if (next.finished) {
      setDialog('result'); const winner = winnerOf(next);
      onComplete?.(winner === null ? 'تعادل' : next.teams[winner]);
    }
  }
  return <div className="quiz-game" dir="rtl">{opening&&session&&<GameOpening game="quiz" title={session.sessionName||config.title} onDone={()=>setOpening(false)}/>}
    <div className="qg-topbar"><button className="qg-back" onClick={onExit}><ArrowRight size={18} /> كل الألعاب</button>
      <div className="qg-actions"><button className="qg-icon-button" aria-label="طريقة اللعب" onClick={() => setDialog('rules')}><HelpCircle size={19} /></button>
        {session&&!session.finished&&<button className="qg-button qg-ghost" onClick={openManagement}><Target size={15}/>هدف الفوز</button>}
        {session && <button className="qg-icon-button" aria-label="لعبة جديدة" onClick={() => setDialog('reset')}><RotateCcw size={19} /></button>}</div></div>
    {message && <p className="qg-error" role="status">{message}</p>}
    {session ? <Board title={session.sessionName || config.title} session={session} onTile={id => update(s => selectQuizTile(s, id))} onResult={() => setDialog('result')} /> :
      <Setup {...props} saved={saved} ready={ready} onDiscard={() => setDialog('discard')} onResume={() => {
        setSession(saved); if (saved?.finished) setDialog('result'); setSaved(null);
      }} onStart={newSession => {
        beginGameSave(key);
        setOpening(config.settings.introEnabled!==false);setSession(newSession);
        setSaved(null);
      }} />}
    {session && active && !dialog && <QuizQuestion key={active.question.id+':'+session.attempt} onManage={openManagement} session={session} slot={active} bank={props.data.questions} update={update} award={award} />}
    {dialog==='manage'&&session&&<Dialog title="إدارة الجلسة" onClose={()=>setDialog(null)}>
      <h2>إدارة الجلسة</h2><QuizGoalFields value={goal} onChange={setGoal}/>
      <p className="qg-small-note">إذا بلغ فريق الهدف الجديد، تُحسم النتيجة الآن. عند الإنهاء اليدوي تُعتمد الأرصدة الحالية.</p>
      <div className="qg-modal-buttons"><button className="qg-button qg-primary" disabled={goal===null||goal>100000} onClick={()=>{
        if(goal===null)return;const next=changeQuizGoal(session,goal);setSession(next);setDialog(next.finished?'result':null);
      }}>حفظ الهدف</button><button className="qg-button qg-ghost" onClick={()=>{setSession(finishLocalQuiz(session));setDialog('result');}}>إنهاء الجلسة الآن</button></div></Dialog>}
    {dialog === 'rules'  && <Dialog title="طريقة لعب تحدّي سمرة" onClose={() => setDialog(null)} className="qg-small-modal qg-rules"><Lightbulb size={30} />
      <h2>طريقة اللعب</h2><ol><li>سمّوا الفريقين واختاروا من ٤ إلى ٨ مجالات. لكل مجال ستة أسئلة بقيم ٢٠٠ و٤٠٠ و٦٠٠ نقطة.</li>
        <li>يتناوب الفريقان اختيار السؤال. قبل فتحه، يمكن تفعيل الحفرة أو مضاعفة نقاط فريق الدور إذا كانت المساعدة متاحة.</li>
        <li>الحفرة تخصم قيمة السؤال كاملة من المنافس عند الإجابة الصحيحة، حتى لو أصبح رصيده سالبًا.</li>
        <li>قبل كشف الحل، يمكن استخدام الاتصال بصديق أو حذف خيارين أو التمرير أو تمديد المؤقت دقيقة. وتفتح السرقة بعد الخطأ أو انتهاء الوقت. كل مساعدة مرة لكل فريق.</li>
        <li>يكشف المضيف الحل ثم يعتمد إجابة الفريق صاحب الدور. تنتهي الجولة عند بلوغ هدف النقاط أو نفاد الأسئلة. أعلى رصيد يفوز، وتساوي الرصيد تعادل.</li></ol>
      <button className="qg-button qg-primary qg-start" onClick={() => setDialog(null)}>واضحة</button></Dialog>}
    {dialog === 'discard' && <Dialog title="حذف الجولة" onClose={() => setDialog(null)}><RotateCcw size={28} />
      <h2>تحذفون هذه الجولة من جلساتي؟</h2><p>{saved?.teams.join(' ضد ')} · {arabicNumber(saved ? answeredQuizSlots(saved.slots) : 0)} أسئلة محسومة.</p>
      <div className="qg-modal-buttons"><button className="qg-button qg-ghost" onClick={() => setDialog(null)}>إلغاء</button><button className="qg-button qg-primary" onClick={() => {
        deleteGameSave(key); releaseGameSave(key); setSaved(null); setDialog(null);
      }}>حذف الجولة</button></div></Dialog>}
    {dialog === 'reset' && <Dialog title="جولة جديدة" onClose={() => setDialog(null)}><RotateCcw size={29} /><h2>تبدأون جولة جديدة؟</h2><p>تبقى جولتك الحالية محفوظة في «جلساتي» لتستكملها لاحقًا.</p>
      <div className="qg-modal-buttons"><button className="qg-button qg-ghost" onClick={() => setDialog(null)}>نكمّل جولتنا</button><button className="qg-button qg-primary" onClick={reset}>جولة جديدة</button></div></Dialog>}
    {dialog === 'result' && session && <Dialog title="نتيجة الجولة" onClose={() => setDialog(null)} className="qg-result-modal"><WinnerStage title={winnerOf(session) === null ? 'تعادل الفريقان!' : `الفوز لـ${session.teams[winnerOf(session)!]}!`}
        subtitle={session.targetScore > 0 && Math.max(...session.scores) >= session.targetScore ? `حُسمت الجولة عند بلوغ هدف ${arabicNumber(session.targetScore)} نقطة.` : session.endedByHost?'أنهى المضيف الجلسة واعتمد الرصيد النهائي.':'حُسمت النتيجة بعد آخر سؤال.'}
        color={teamColors[winnerOf(session)??0]}/>
      <div className="qg-final-scores">{session.teams.map((team, i) => <div key={i} className={winnerOf(session) === i ? 'qg-final-winner' : ''}><span>{winnerOf(session) === i && <Crown size={15} />}{team}</span><strong>{arabicNumber(session.scores[i])}</strong></div>)}</div>
      <button className="qg-button qg-primary qg-start" onClick={reset}><RotateCcw size={17} /> جولة ثانية</button><button className="qg-button qg-ghost qg-start" onClick={onExit}>كل الألعاب</button></Dialog>}
  </div>;
}
