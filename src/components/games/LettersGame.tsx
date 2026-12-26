'use client';
import WinnerStage from '../WinnerStage';
import {readableText} from './LettersBoard';
import LettersBoardEditor from './LettersBoardEditor';
import LettersAwardControls from './LettersAwardControls';
import LettersAnswerSeconds from './LettersAnswerSeconds';
import {lettersAnswerSeconds} from '../../lib/letters-reveal';
import LettersBuzzer, {type BuzzerState} from './LettersBuzzer';
import LettersPrompt from './LettersPrompt';
import TeamIdentityFields from './TeamIdentityFields';
import {BELL_COUNTDOWN_MS} from '../../lib/room-types';
import {createLocalBell,settleLocalBell,canRingLocalBell,ringLocalBell,judgeLocalBell,readLocalBell,localBellPrompt,type LocalBellState,type BellTeam} from '../../lib/letters-local-bell';
import LettersOpening from './LettersOpening';
import {createRoom} from '@/lib/room-client';
import {fetchJson} from '@/lib/client-api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Monitor, Smartphone, AlignRight, ArrowRight, ArrowLeftRight, ArrowUpDown, Check, ChevronLeft, CircleHelp, Clock3, Eye, Flag, Hexagon, History, Play, RefreshCw, RotateCcw, Settings2, Shuffle, Trophy, X } from 'lucide-react';
import { arabicNumber, difficultyLabels, shuffle, type Difficulty, type GameProps, type Question } from '../../lib/types';
import { captureHistory, normalizeLetter, letterBoardOutcome, packLetterBoard, unpackLetterBoard, type CaptureRecord, type CellOwner, type LetterCell } from '../../lib/letters-engine';
import { beginGameSave, deleteGameSave, loadGameSave, releaseGameSave, writeGameSave } from '@/lib/game-saves';
import { useGameAudio } from '@/hooks/use-game-audio';
import {usePlayAccess} from '../PlayAccessGuard';
import './letters.css';

type CellSize = 'normal' | 'large' | 'xl';
type BoardSize = 5 | 6 | 7;

interface Options {
  title: string;
  names: [string, string];
  colors: [string, string];
  cellColor: string;
  seconds: number;
  localWaitLimit:boolean;
  answerSeconds: number;
  levels: Difficulty[];
  boardSize: BoardSize;
  cellSize: CellSize;
  introEnabled: boolean;
  progressiveReveal: boolean;
  hostHandsetOnly: boolean;
}
interface GameState {
  options: Options;
  cells: LetterCell[];
  history: LetterCell[][];
  captures: CaptureRecord[];
  used: string[];
  active: number | null;
  questionId: string | null;
  questionSnapshot?: Question | null;
  revealed: boolean;
  bell: LocalBellState|null;
  winner: 0 | 1 | null;
  selectingTeam?: 0 | 1 | null;
  path: number[];
  clockEndsAt: number | null;
  clockRemaining: number;
}

const ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');
const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
const SCALE_NAMES: Record<CellSize, string> = { normal: 'عادي', large: 'كبير', xl: 'كبير جدًا' };

function selectedLevels(value: unknown): Difficulty[] {
  if (!Array.isArray(value)) return [...LEVELS];
  const selected = LEVELS.filter(level => value.includes(level));
  return selected.length ? selected : [...LEVELS];
}

function boardSize(value: unknown): BoardSize {
  const size = Number(value);
  return size === 7 || size === 6 ? size : 5;
}
function cellSize(value: unknown): CellSize {
  return value === 'large' || value === 'xl' ? value : 'normal';
}
function timeRemaining(state: GameState, now = Date.now()) {
  if (state.clockEndsAt === null) return state.clockRemaining;
  return Math.min(state.options.seconds, Math.max(0, Math.ceil((state.clockEndsAt - now) / 1000)));
}

function restoredStatus(game:GameState){
  if(game.winner!==null)return 'اكتملت الجولة وهذه نتيجتها المحفوظة.';
  if(game.revealed)return 'الإجابة مكشوفة. اختر الفريق الذي يستحق الخلية.';
  if(game.bell?.readingUntil&&game.bell.readingUntil>Date.now())return 'اكتمل السؤال للفريق الثاني. يبدأ وقت إجابته بعد القراءة.';
  if(game.bell?.deadline)return 'يستمر عدّاد الإجابة للفريق صاحب الدور.';
  if(game.bell?.frozenWords!=null)return 'الجرس متاح للفريقين من جديد.';
  if(game.active===null)return 'يمكنكم اختيار الخلية التالية.';
  return game.options.localWaitLimit?'عداد انتظار أول ضغطة متوقف حتى تكونوا جاهزين.':'الجرس مفتوح حتى أول ضغطة.';
}

function readSavedRound(raw: any, defaults: Options): GameState | null {
  if (!raw?.options || !Array.isArray(raw.cells) || !Array.isArray(raw.used) || !Array.isArray(raw.history)) return null;
  const size = Math.sqrt(raw.cells.length);
  if (size !== 5 && size !== 6 && size !== 7) return null;
  const validBoard = (cells: unknown): cells is LetterCell[] =>
    Array.isArray(cells) && cells.length === size * size && cells.every(c =>
      c && ARABIC.includes(c.letter) && (c.owner === null || c.owner === 0 || c.owner === 1));
  if(!validBoard(raw.cells))return null;
  const history:unknown[]=raw.history.map((row:unknown)=>unpackLetterBoard(row,raw.cells));
  if(!history.every(validBoard))return null;
  const old = raw.options;
  const pair = (value: unknown, fallback: [string,string]): [string,string] =>
    Array.isArray(value) && value.length === 2 && value.every(v => typeof v === 'string') ? [value[0], value[1]] : fallback;
  const options: Options = {
    ...defaults,
    title: typeof old.title === 'string' ? old.title : defaults.title,
    names: pair(old.names, defaults.names),
    colors: pair(old.colors, defaults.colors),
    cellColor: typeof old.cellColor === 'string' ? old.cellColor : defaults.cellColor,
    seconds: Math.min(120, Math.max(15, Number(old.seconds) || defaults.seconds)),
    localWaitLimit: old.localWaitLimit!==false,
    answerSeconds: lettersAnswerSeconds(old.answerSeconds),
    levels: selectedLevels(old.levels || (LEVELS.includes(old.difficulty) ? [old.difficulty] : LEVELS)),
    boardSize: size,
    cellSize: cellSize(old.cellSize),
    introEnabled: old.introEnabled ?? defaults.introEnabled,
    progressiveReveal: old.progressiveReveal===true,
    hostHandsetOnly: false,
  };
  const outcome=letterBoardOutcome(raw.cells,size);
  const active = Number.isInteger(raw.active) && raw.active >= 0 && raw.active < raw.cells.length ? raw.active : null;
  const captures=captureHistory(history,raw.cells,raw.captures);
  return {
    options, cells: raw.cells, history, captures, selectingTeam:raw.selectingTeam===0||raw.selectingTeam===1?raw.selectingTeam:captures.findLast(c=>!c.correction&&c.team!==null)?.team??null,
    used: raw.used.filter((id: unknown) => typeof id === 'string'), active,
    questionId: typeof raw.questionId === 'string' ? raw.questionId : null,
    questionSnapshot: raw.questionSnapshot?.id === raw.questionId ? raw.questionSnapshot : null,
    ...outcome,
    revealed: active !== null && raw.revealed === true,
    bell: active!==null&&raw.questionId?(readLocalBell(raw.bell,Date.now(),{prompt:raw.questionSnapshot?.question,progressive:options.progressiveReveal,answerSeconds:options.answerSeconds})??createLocalBell(Date.now(),options.answerSeconds)):null,
    clockRemaining: Number.isFinite(raw.clockRemaining) ? Math.max(0,Math.min(options.seconds,raw.clockRemaining)) : options.seconds,
    clockEndsAt: options.localWaitLimit && Number.isFinite(raw.clockEndsAt) ? raw.clockEndsAt : null,
  };
}

export default function LettersGame({data,config,onExit,onComplete}:GameProps) {
  const trial=usePlayAccess()?.access==='trial';
  const defaults = useMemo<Options>(() => ({
    title: String(config.settings.title || config.title || 'حروف وألوف'),
    names: [String(config.settings.team1Name || 'الفريق البنفسجي'), String(config.settings.team2Name || 'الفريق الأخضر')],
    colors: [String(config.settings.team1Color || '#8065e9'), String(config.settings.team2Color || '#4fba98')],
    cellColor: String(config.settings.cellColor || '#fffdf7'),
    seconds: Math.max(15,Math.min(120,Number(config.settings.timer) || 45)),
    localWaitLimit:config.settings.localWaitLimit!==false,
    answerSeconds: lettersAnswerSeconds(config.settings.answerSeconds),
    levels: selectedLevels(config.settings.levels),
    boardSize: boardSize(config.settings.boardSize),
    cellSize: cellSize(config.settings.cellSize),
    introEnabled: config.settings.introEnabled !== false,
    progressiveReveal: config.settings.progressiveReveal !== false,
    hostHandsetOnly: config.settings.hostHandsetOnly === true,
  }), [config]);
  const [options,setOptions] = useState<Options>(defaults);
  const [mode,setMode]=useState<'local'|'bell'>('local');
  const [starting,setStarting]=useState(false);
  const startLock=useRef(false);
  const [bank,setBank]=useState<Question[]|null>(null);
  const [bankFailure,setBankFailure]=useState(''),[bankAttempt,setBankAttempt]=useState(0);
  const [game,setGame] = useState<GameState|null>(null);
  const [saved,setSaved] = useState<GameState|null>(null);
  const [ready,setReady] = useState(false);
  const [now,setNow] = useState(Date.now);
  const [rules,setRules] = useState(false);
  const [notice,setNotice] = useState('');
  const [resetPrompt,setResetPrompt] = useState(false);
  const [discardPrompt,setDiscardPrompt] = useState(false);
  const [opening,setOpening] = useState(false);
  const [questionCycle,setQuestionCycle] = useState(0);
  const [captureEffect,setCaptureEffect] = useState<{index:number;team:0|1;letter:string;teamName:string}|null>(null);
  const playCue=useGameAudio(), winRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!captureEffect) return;
    const timer=setTimeout(()=>setCaptureEffect(null),2000);
    return ()=>clearTimeout(timer);
  },[captureEffect]);
  const cardRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const key = `samar-letters-${config.id}`;
  const available = useMemo(() => (bank??data.questions).filter(q => q.game === 'letters' && q.enabled && q.letter && q.question.trim() && q.answer.trim()),[bank,data.questions]);
  const levels = game?.options.levels || options.levels;
  const pool = useMemo(() => available.filter(q => levels.includes(q.difficulty)), [available, levels]);
  const current = game?.questionSnapshot?.id === game?.questionId && game?.questionSnapshot ? game.questionSnapshot : pool.find(q => q.id === game?.questionId);
  const remaining = game ? timeRemaining(game,now) : defaults.seconds;
  const running = !!game?.clockEndsAt && remaining > 0;
  const bell = game?.bell ? settleLocalBell(game.bell,now) : null;
  const bellInPlay = bell?.phase==='first'||bell?.phase==='other';
  const waitingForPress=bell?.phase==='open'&&bell.frozenWords!==null;
  const readingSeconds=bell?.readingUntil?Math.max(0,Math.ceil((bell.readingUntil-now)/1000)):0;
  const turnLength=bell?.answerSeconds??game?.options.answerSeconds??options.answerSeconds;
  const answerSeconds=bell?.deadline?Math.min(turnLength,Math.max(0,Math.ceil((bell.deadline-now)/1000))):0;
  const gateSeconds=bell?Math.max(0,Math.ceil((bell.revealStartAt-now)/1000)):0;
  const unlimitedFirstPress=game?.options.localWaitLimit===false;
  const canPress=!!(bell&&current&&game&&!game.revealed&&canRingLocalBell(bell,now,unlimitedFirstPress?null:remaining));
  const prompt=bell&&current&&game?localBellPrompt(bell,current.question,game.options.progressiveReveal&&!game.revealed,now):null;
  const reading=!!prompt&&!prompt.frozen&&!prompt.complete;
  const previousBeat=useRef<{id:string;state:string}|null>(null);
  useEffect(()=>{
    if(!current||!bell||!game||game.revealed){previousBeat.current=null;return;}
    const state=gateSeconds?'gate':readingSeconds?'reading':bell.phase+(bell.team===null?'':'-'+bell.team);
    const previous=previousBeat.current;
    previousBeat.current={id:current.id,state};
    if(previous?.id!==current.id||previous.state===state)return;
    if(state==='open')playCue('bellOpen');
    else if(bell.phase==='first')playCue('bell');
    else if(bell.phase==='other')playCue(previous.state==='reading'?'bellOpen':'next');
  },[current?.id,bell?.phase,bell?.team,!!gateSeconds,!!readingSeconds,game?.revealed,playCue]);


  useEffect(()=>{
    if(trial||!game||bank!==null||data.questions.some(q=>q.game==='letters'))return;
    let mounted=true;
    setBankFailure('');
    fetchJson<{questions:Question[]}>('/api/local-bank?game=letters').then(r=>{if(mounted)setBank(r.questions);}).catch(e=>{if(mounted)setBankFailure(e instanceof Error?e.message:'تعذّر تحميل بنك الحروف.');});
    return ()=>{mounted=false;};
  },[!!game,bank,bankAttempt,data.questions,trial]);
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setSaved(null);
    if(trial){setGame(null);setReady(true);return;}
    loadGameSave(key).then((raw: unknown) => {
      if (cancelled) return;
      const round = readSavedRound(raw, defaults);
      if (window.location.hash.endsWith('/saved') && round) {
        setGame({...round, clockRemaining: timeRemaining(round), clockEndsAt:null});
        setOptions(round.options);
        setSaved(null);
        setNow(Date.now());setNotice('استعدنا جولتك من «جلساتي». '+restoredStatus(round));
      } else {
        setSaved(round);
        if (window.location.hash.endsWith('/saved') && !round) setNotice('تعذّر فتح الجولة المطلوبة من «جلساتي».');
      }
    }).catch(() => {
      if (!cancelled) setNotice('تعذّر تحميل الجولة المحفوظة.');
    }).finally(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
  }, [key, defaults, trial]);
  useEffect(() => {
    if(!trial&&ready&&game)writeGameSave(key,{...game,history:game.history.map(packLetterBoard)});
  }, [ready, game, key, trial]);
  useEffect(() => {
    if ((!game?.clockEndsAt || !running) && !(game?.bell&&current&&!game.revealed&&(gateSeconds||bellInPlay||reading))) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [game?.clockEndsAt,running,game?.revealed,current?.id,!!gateSeconds,bellInPlay,reading]);
  useEffect(() => {
    if (game?.active !== null && current) cardRef.current?.focus();
  }, [game?.active, questionCycle]);
  useEffect(() => {
    if (!rules && !resetPrompt && !discardPrompt) return;
    const prev = document.activeElement as HTMLElement|null;
    const dialog = document.querySelector<HTMLElement>('.letters-game .letters-modal');
    const controls = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled),[href],input,select,[tabindex="0"]') || []);
    controls()[0]?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setRules(false); setResetPrompt(false); setDiscardPrompt(false); }
      if (event.key !== 'Tab') return;
      const items = controls(), first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handle);
    return () => { document.removeEventListener('keydown', handle); prev?.focus(); };
  }, [rules, resetPrompt, discardPrompt]);

  async function start(){
    if(!ready||startLock.current)return;
    startLock.current=true;setStarting(true);setNotice('');
    try{
      const clean:Options={...options,title:options.title.trim()||config.title,names:options.names.map((n,i)=>n.trim()||`الفريق ${i===0?'الأول':'الثاني'}`) as [string,string]};
      if(clean.names[0]===clean.names[1]){setNotice('اختر اسمًا مختلفًا لكل فريق حتى تميّز الجرسين.');return;}
      if(trial||mode==='bell'||clean.hostHandsetOnly){
        const code=await createRoom('letters',config.id,{...clean,localWaitLimit:undefined,mode:mode==='bell'?'bell':'host'});
        location.hash='room/'+code;
        return;
      }
      let rows=bank??data.questions.filter(q=>q.game==='letters');
      if(!rows.length&&bank===null){
        rows=(await fetchJson<{questions:Question[]}>('/api/local-bank?game=letters')).questions;
        setBank(rows);
      }
      const matching=rows.filter(q=>q.enabled&&q.letter&&q.question.trim()&&q.answer.trim()&&options.levels.includes(q.difficulty));
      const letters=shuffle([...new Set(matching.map(q=>normalizeLetter(q.letter!)))]);
      if(!letters.length){setNotice('لا توجد أسئلة للمستويات المختارة. عدّل الاختيار أو أضف أسئلة من لوحة الإدارة.');return;}
      const cells:LetterCell[]=Array.from({length:options.boardSize**2},(_,i)=>({letter:letters[i%letters.length],owner:null}));
      beginGameSave(key);
      setGame({options: clean, cells: shuffle(cells), history: [], captures: [], used: [], active: null, questionId: null, revealed: false, bell:null, winner: null, path: [], clockEndsAt: null, clockRemaining: clean.seconds});
      setOpening(clean.introEnabled);
      setDiscardPrompt(false);
      setSaved(null);
      setNotice('');
    }catch(e){setNotice(e instanceof Error?e.message:'تعذّر بدء الجولة.');}finally{startLock.current=false;setStarting(false);}
  }
  function toggleLevel(level: Difficulty) {
    if (options.levels.includes(level) && options.levels.length === 1) {
      setNotice('اختر مستوى واحدًا على الأقل.');
      return;
    }
    const updated = options.levels.includes(level) ? options.levels.filter(v => v !== level) : [...options.levels,level];
    setOptions({...options, levels: updated});
    setNotice('');
  }
  function showQuestion(state: GameState, index: number, question: Question, used: string[]) {
    const timestamp = Date.now();
    setNow(timestamp);
    const opensAt=timestamp+BELL_COUNTDOWN_MS;
    setGame({...state, active: index, questionId: question.id, questionSnapshot: question, revealed: false, bell:createLocalBell(opensAt,state.options.answerSeconds), used: [...used,question.id], clockEndsAt: state.options.localWaitLimit?opensAt+state.options.seconds*1000:null, clockRemaining: state.options.seconds});
    setQuestionCycle(v => v+1);
  }
  function choose(index: number) {
    if (!game || game.winner !== null || game.cells[index].owner !== null) return;
    const candidates = pool.filter(q => normalizeLetter(q.letter!) === game.cells[index].letter && !game.used.includes(q.id));
    if (!candidates.length) {
      setGame({...game, active: index, questionId: null, questionSnapshot: null, revealed: false, bell:null, clockEndsAt: null});
      setNotice('انتهت الأسئلة الجديدة لهذا الحرف. اختر حرفًا آخر أو أعد إتاحة أسئلته.');
      return;
    }
    showQuestion(game, index, shuffle(candidates)[0], game.used);
    setNotice('');
  }
  function changeQuestion() { if (game && game.active !== null) choose(game.active); }
  function restartLetter() {
    if (!game || game.active === null) return;
    const letter = game.cells[game.active].letter;
    const candidates = pool.filter(q => normalizeLetter(q.letter!) === letter);
    if (!candidates.length) { setNotice('لا توجد أسئلة مفعّلة لهذا الحرف في المستويات المختارة حاليًا.'); return; }
    const ids = new Set(candidates.map(q => q.id));
    showQuestion(game, game.active, shuffle(candidates)[0], game.used.filter(id => !ids.has(id)));
    setNotice('بدأت دورة جديدة لأسئلة هذا الحرف؛ قد تظهر أسئلة سابقة.');
  }
  function returnToBoard() {
    requestAnimationFrame(() => boardRef.current?.focus({
      preventScroll: !window.matchMedia('(max-width:680px)').matches,
    }));
  }
  function closeQuestion() {
    if (!game) return;
    setGame({...game, active: null, questionId: null, questionSnapshot: null, revealed: false, bell:null, clockEndsAt: null});
    returnToBoard();
  }
  function pressTeam(team:BellTeam){
    if(!current||!game||game.revealed||!game.bell)return;
    const stamp=Date.now();
    setNow(stamp);
    setGame(prev=>{
      if(!prev?.bell||prev.questionId!==current.id||prev.revealed)return prev;
      const firstPressTimeLeft=prev.options.localWaitLimit?timeRemaining(prev,stamp):null;
      const next=ringLocalBell(prev.bell,team,current.question,stamp,prev.options.progressiveReveal,firstPressTimeLeft);
      if(next===prev.bell)return prev;
      return {...prev,bell:next,clockRemaining:timeRemaining(prev,stamp),clockEndsAt:null};
    });
  }
  function judgeTeam(correct:boolean){
    if(!game?.bell||bell?.team==null)return;
    const stamp=Date.now(),next=judgeLocalBell(game.bell,bell.team,correct,stamp);
    setNow(stamp);
    if(next.phase==='captured'&&next.team!==null){capture(next.team,true);return;}
    setGame({...game,bell:next});
  }
  function applyCell(index:number,team:CellOwner,record:CaptureRecord){
    if(!game||game.cells[index]?.owner===team||!game.cells[index])return;
    const cells=game.cells.map((cell,i)=>i===index?{...cell,owner:team}:cell);
    const {winner,path}=letterBoardOutcome(cells,game.options.boardSize);
    const newWin=winner!==null&&winner!==game.winner;
    setCaptureEffect(!record.correction&&team!==null&&winner===null?{index,team,letter:record.letter,teamName:game.options.names[team]}:null);
    playCue(newWin?'finish':record.correction?'next':'correct');
    const closeCurrent=!record.correction||index===game.active||winner!==null;
    setGame({...game,cells,winner,path,selectingTeam:team!==null&&(!record.correction||index===game.active)?team:game.selectingTeam,captures:[...game.captures,record],history:[...game.history,game.cells],
      ...(closeCurrent?{active:null,questionId:null,questionSnapshot:null,revealed:false,bell:null,clockEndsAt:null}:{})});
    setNotice(record.correction?'تم تعديل خلية «'+record.letter+'».':'');
    if(newWin&&winner!==null){
      onComplete?.(game.options.names[winner]);
      requestAnimationFrame(()=>{winRef.current?.focus({preventScroll:true});winRef.current?.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});
    }else if(!record.correction)returnToBoard();
  }
  function capture(team:BellTeam,confirmed=false){
    if(!game||game.active===null||!current||(!game.revealed&&!confirmed))return;
    applyCell(game.active,team,{letter:game.cells[game.active].letter,team,question:current.question,answer:current.answer});
  }
  function adjustCell(index:number,team:CellOwner){
    if(!game||!game.cells[index])return;
    applyCell(index,team,{letter:game.cells[index].letter,team,correction:true,
      ...(index===game.active&&current?{question:current.question,answer:current.answer}:{})});
  }
  function undo(){
    if(!game||game.active!==null||!game.history.length)return;
    const cells=game.history[game.history.length-1];
    setCaptureEffect(null);
    setGame({...game,cells,...letterBoardOutcome(cells,game.options.boardSize),history:game.history.slice(0,-1),captures:game.captures.slice(0,-1),selectingTeam:game.captures.slice(0,-1).findLast(c=>!c.correction&&c.team!==null)?.team??null});
    setNotice('تم التراجع عن آخر تغيير في اللوحة.');
  }
  function backToSetup() {
    setOptions(game?.options || options);
    setGame(null);
    setSaved(null);
    setResetPrompt(false);
    setNotice('');
    setCaptureEffect(null);
    releaseGameSave(key);
  }
  function resume() {
    if (!saved) return;
    const timestamp=Date.now(),restored={...saved,bell:saved.bell?settleLocalBell(saved.bell,timestamp):null,clockRemaining:timeRemaining(saved,timestamp),clockEndsAt:null};
    setNow(timestamp);setGame(restored);
    setOptions(saved.options);
    setSaved(null);
    setNotice('تم استئناف الجولة. '+restoredStatus(restored));
  }
  function changeScale(size: CellSize) {
    if (game) setGame({...game,options:{...game.options,cellSize:size}});
    else setOptions({...options,cellSize:size});
  }
  function pauseOrStart() {
    if (!game || !game.options.localWaitLimit || bellInPlay || waitingForPress || game.revealed) return;
    const timestamp = Date.now(), seconds = timeRemaining(game, timestamp) || game.options.seconds;
    setNow(timestamp);
    setGame({...game, clockRemaining:seconds, clockEndsAt: running ? null : timestamp + seconds * 1000});
  }
  const gOptions = game?.options || options;
  const count = (team: 0 | 1) => game?.cells.filter(c => c.owner === team).length || 0;
  return <section className={`letters-game scale-${gOptions.cellSize}`} dir="rtl" style={{'--letter-a':gOptions.colors[0],'--letter-b':gOptions.colors[1]} as React.CSSProperties}>
    <div className="letters-topbar"><button className="letters-text-btn" onClick={onExit}><ArrowRight size={18}/> جميع الألعاب</button><a className="letters-text-btn letters-history-link" href="#sessions"><History size={17}/> سجل الألعاب</a><button className="letters-text-btn" onClick={()=>setRules(true)}><CircleHelp size={18}/> طريقة اللعب</button></div>
    {!game?<>
      <header className="letters-intro"><div className="letters-mark"><Hexagon size={34}/><span>ح</span></div><span className="letters-eyebrow">حرف يجمعنا، وتحدّي يحمّسنا</span><h1>{config.title}</h1><p>كوّنوا فريقين، اختاروا حرفًا، وصِلوا بين طرفي اللوحة قبل منافسكم.</p></header>
      {saved&&<div className="letters-resume"><div><strong>فيه جولة تنتظركم!</strong><p>{saved.options.title} · {arabicNumber(saved.cells.filter(c=>c.owner!==null).length)} خلية محسومة</p></div><button className="letters-btn primary" onClick={resume}>كمّل الجولة <Play size={16}/></button><button className="letters-icon-btn" aria-label="حذف الجولة المحفوظة" onClick={() => setDiscardPrompt(true)}><X size={17}/></button></div>}
      <fieldset className="letters-modes"><legend>طريقة اللعب</legend>
        <button type="button" aria-pressed={mode==='local'} onClick={()=>setMode('local')}><Monitor/><span><b>شاشة واحدة</b><small>{trial?'غرفة متصلة على شاشة المضيف، مع حفظ المحاولة تلقائيًا.':'جرسان على الشاشة المشتركة. اضغط باسم الفريق الذي سبق.'}</small></span></button>
        <button type="button" aria-pressed={mode==='bell'} onClick={()=>setMode('bell')}><BellRing/><span><b>جرس الأسبقية</b><small>يمكن لأكثر من لاعب الانضمام لكل فريق. صاحب أول ضغطة مقبولة يجيب.</small></span></button>
      </fieldset>
      <div className="letters-setup-grid"><div className="letters-panel letters-options"><div className="letters-panel-title"><Settings2 size={20}/><h2>جهّزوا لعبتكم</h2></div>
        <label className="letters-field">اسم اللعبة<input maxLength={60} value={options.title} onChange={e=>setOptions({...options,title:e.target.value})} placeholder="مثلًا: حروف مع يمان"/><small>اسمكم على اللعبة، والحماس عليكم.</small></label>
        <h3 className="letters-setup-subhead">أسماء الفرق وألوانها</h3>
        <div className="team-id-grid">{([0,1] as const).map(i=><TeamIdentityFields key={i} index={i} name={options.names[i]} color={options.colors[i]} maxLength={24}
          hint={i===0?'يمين ↔ يسار':'أعلى ↕ أسفل'} onName={name=>{const names:[string,string]=[...options.names];names[i]=name;setOptions({...options,names});}}
          onColor={color=>{const colors:[string,string]=[...options.colors];colors[i]=color;setOptions({...options,colors});}}/>)}</div>
        <fieldset className="letters-show-settings"><legend>طريقة عرض السؤال</legend>
          <label><input type="checkbox" checked={options.progressiveReveal} onChange={e=>setOptions({...options,progressiveReveal:e.target.checked})}/><AlignRight size={19}/><span><b>إظهار السؤال تدريجيًا</b><small>يتوقف ظهور الكلمات عند أول ضغطة. إذا انتقل الدور للفريق الآخر، يقرأ السؤال كاملًا قبل بدء مهلته.</small></span></label>
          <label><input type="checkbox" checked={options.hostHandsetOnly} onChange={e=>setOptions({...options,hostHandsetOnly:e.target.checked})}/><Smartphone size={19}/><span><b>السؤال على جوال المضيف فقط</b><small>امسح رمز جوال المضيف من الردهة وسجّل الدخول بحساب الجلسة. تعرض الشاشة المشتركة الحرف والجرس فقط.</small></span></label>
        </fieldset>
        <fieldset className="letters-levels"><legend>مستويات الأسئلة <small>يمكن جمع أكثر من مستوى</small></legend>
          <div>{LEVELS.map(level => <button type="button" key={level} aria-pressed={options.levels.includes(level)} onClick={() => toggleLevel(level)}>
            {options.levels.includes(level) && <Check size={14}/>} {difficultyLabels[level]}
          </button>)}</div>
        </fieldset>
        <LettersAnswerSeconds value={options.answerSeconds} onChange={answerSeconds=>setOptions({...options,answerSeconds})}/>
        {mode==='local'&&!trial&&!options.hostHandsetOnly&&<details className="letters-advanced-time">
          <summary>إعداد متقدم للشاشة الواحدة</summary>
          <label className="letters-field">حدّ انتظار الضغطة الأولى
            <select value={options.localWaitLimit?options.seconds:0} onChange={e=>{
              const seconds=Number(e.target.value);
              setOptions({...options,localWaitLimit:seconds!==0,seconds:seconds||options.seconds});
            }}>
              <option value={0}>بدون حد</option>
              {[...new Set([15,30,45,60,90,120,options.seconds])].sort((a,b)=>a-b).map(n=><option value={n} key={n}>{arabicNumber(n)} ثانية</option>)}
            </select>
            <small>{options.localWaitLimit?'يبدأ عند فتح الجرس ويتوقف عند أول ضغطة. إذا انتهى قبل أن يضغط أحد، يستطيع المضيف تشغيله من جديد.':'يبقى الجرس مفتوحًا حتى يضغط أحد الفريقين.'}</small>
          </label>
        </details>}
        <div className="letters-form-two">
          <label className="letters-field">أبعاد اللوحة<select value={options.boardSize} onChange={e => setOptions({...options,boardSize:boardSize(e.target.value)})}>
            {[5,6,7].map(n => <option value={n} key={n}>{arabicNumber(n)} × {arabicNumber(n)}</option>)}
          </select></label>
          <label className="letters-field">لون الخلية<div className="letters-color-alone"><input aria-label="لون الخلايا غير المحسومة" type="color" value={options.cellColor} onChange={e => setOptions({...options,cellColor:e.target.value})}/><span>اختر اللون</span></div></label>
        </div>
        <div className="letters-display-options">
          <label className="letters-field">حجم عرض الخلايا<select value={options.cellSize} onChange={e => changeScale(cellSize(e.target.value))}>
            {Object.entries(SCALE_NAMES).map(([v,name]) => <option key={v} value={v}>{name}</option>)}
          </select></label>
          <label className="letters-intro-switch"><input type="checkbox" checked={options.introEnabled} onChange={e => setOptions({...options,introEnabled:e.target.checked})}/> مقدمة متحركة باسم الجولة</label>
        </div>
        <button className="letters-btn primary letters-start" disabled={!ready||starting} onClick={start}>{starting?'نجهّز الجولة…':!ready?'نسترجع جولتك…':mode==='bell'?'أنشئ غرفة الجرس':options.hostHandsetOnly?'أنشئ غرفة المقدّم':'ابدأ التحدّي'} <ArrowRight size={20} style={{transform:'rotate(180deg)'}}/></button>
        <div className="letters-setup-meta"><span><Check size={14}/> حفظ تلقائي للجولة</span><span>{options.hostHandsetOnly?'جوال المقدّم + شاشة العرض':mode==='bell'?'انضمام برمز أو QR':bank||available.length?arabicNumber(pool.length)+' سؤال متاح':'بنك الحروف جاهز عند بدء اللعب'}</span></div>
      </div><aside className="letters-preview"><div className="letters-preview-label">هكذا تبدأ الحكاية</div><div className="letters-mini-board" aria-hidden="true">{Array.from({length:12},(_,i)=><span key={i} style={{background:i%5===0?options.colors[0]:i%7===0?options.colors[1]:options.cellColor,color:i%5===0?readableText(options.colors[0]):i%7===0?readableText(options.colors[1]):readableText(options.cellColor)}}>{ARABIC[(i*2)%ARABIC.length]}</span>)}</div><h3>خلية بعد خلية…<br/>يقترب الفوز!</h3><p><ArrowLeftRight size={18} style={{color:options.colors[0]}}/> الفريق الأول يصل اليمين باليسار.</p><p><ArrowUpDown size={18} style={{color:options.colors[1]}}/> الفريق الثاني يصل الأعلى بالأسفل.</p><span className="letters-preview-foot">إجابة كل سؤال تبدأ بحرف الخلية المختارة.</span></aside></div>
    </>:bank===null&&!available.length?<div className="letters-panel" role="status"><p>{bankFailure||'نستعيد أسئلة الجولة…'}</p>{bankFailure&&<button className="letters-btn" onClick={()=>setBankAttempt(v=>v+1)}>إعادة المحاولة</button>}</div>:<>
      <header className="letters-play-heading"><div><span className="letters-eyebrow">الساحة لكم</span><h1>{game.options.title}</h1></div><div className="letters-play-tools"><button className="letters-icon-btn" title="تراجع عن آخر خلية" aria-label="تراجع عن آخر خلية" disabled={!game.history.length||game.active!==null} onClick={undo}><RotateCcw size={19}/></button><button className="letters-icon-btn" title="جولة جديدة" aria-label="جولة جديدة" onClick={()=>setResetPrompt(true)}><Shuffle size={19}/></button></div></header>
      <section className="letters-local-station" aria-label="أجراس الفريقين">
        <header><BellRing size={19}/><h2>جرس الأسبقية</h2><small>{game.active===null?'يفتح عند اختيار حرف':gateSeconds?'يفتح بعد '+arabicNumber(gateSeconds)+' ث':waitingForPress?'فُتح مجددًا للفريقين':'شاشة الفريقين'}</small></header>
        <div className="letters-local-bells">{([0,1] as const).map(team=>{
          const own=bellInPlay&&bell?.team===team;
          const state:BuzzerState=game.winner!==null?'finished':!current||game.revealed?'idle':own?'claimed':bellInPlay?'blocked':gateSeconds?'countdown':canPress?'ready':'idle';
          const label=state==='claimed'?(readingSeconds?'اقرأ السؤال كاملًا':'لك الإجابة'):state==='blocked'?'الدور للفريق الآخر':state==='ready'?'اضغط الجرس':state==='countdown'?'استعدّ':state==='finished'?'انتهت الجولة':'بانتظار السؤال';
          return <LettersBuzzer key={team} title={game.options.names[team]} label={'جرس '+game.options.names[team]} status={label} state={state} color={game.options.colors[team]} onPress={()=>pressTeam(team)}/>;
        })}</div>
        {bellInPlay&&bell?.team!=null&&<div className="letters-local-turn"><span role="status">{readingSeconds?'اكتمل السؤال لـ':bell.phase==='other'?'انتقل حق الإجابة إلى ':'أول ضغطة لـ'}<b>{game.options.names[bell.team]}</b></span>
          <strong role="timer"><Clock3 size={15}/>{readingSeconds?'يبدأ وقت الإجابة بعد':'وقت الإجابة'} {arabicNumber(readingSeconds||answerSeconds)} ث</strong></div>}
        {waitingForPress&&<p className="letters-local-handoff" role="status">اكتملت محاولتا الفريقين. من يضغط الجرس الآن يأخذ فرصة جديدة.</p>}
      </section>
      <div className="letters-score-row">{([0,1] as const).map(i=><div key={i} className="letters-score" style={{'--team-color':game.options.colors[i]} as React.CSSProperties}><div className="letters-team-symbol">{i===0?<ArrowLeftRight size={22}/>:<ArrowUpDown size={22}/>}</div><div><strong>{game.options.names[i]}</strong><span>{i===0?'من اليمين إلى اليسار':'من الأعلى إلى الأسفل'}</span></div><b>{arabicNumber(count(i))}<small>خلايا</small></b></div>)}</div>
      {game.winner!==null&&<div className="letters-finish-banner" ref={winRef} tabIndex={-1}><WinnerStage title={'الفوز لـ'+game.options.names[game.winner]} subtitle={'اكتمل طريق '+arabicNumber(game.path.length)+' خلايا متصلة بين طرفي اللوحة.'} color={game.options.colors[game.winner]}/></div>}
      <div className="letters-play-grid"><div className="letters-board-panel"><div className="letters-board-top"><span><span className="letters-live-dot"/> {game.winner===null?(game.selectingTeam==null?'اختر حرفًا وابدأ التحدّي':'اختيار الحرف لـ '+game.options.names[game.selectingTeam]):'اكتمل طريق الفوز'}</span><span>{arabicNumber(game.cells.filter(c=>c.owner===null).length)} خلية متاحة</span></div>
        <div className="letters-board-sizing"><label>حجم الخلايا <select value={game.options.cellSize} onChange={e => changeScale(cellSize(e.target.value))} aria-label="حجم عرض الخلايا أثناء اللعب">{Object.entries(SCALE_NAMES).map(([v,name]) => <option key={v} value={v}>{name}</option>)}</select></label></div>
        {game.options.cellSize !== 'normal' && <small className="letters-pan-tip">يمكن سحب اللوحة أفقيًا لرؤية أطرافها عند التكبير.</small>}
        {game.active===null&&game.winner===null&&<details className="letters-board-duration"><summary>وقت الإجابة بعد الجرس · {arabicNumber(game.options.answerSeconds)} ث</summary>
          <LettersAnswerSeconds value={game.options.answerSeconds} onChange={answerSeconds=>setGame(prev=>prev&&prev.active===null?{...prev,options:{...prev.options,answerSeconds}}:prev)}/></details>}
        <LettersBoardEditor canEdit onAdjust={adjustCell} cells={game.cells} options={game.options} path={game.path} active={game.active} captured={captureEffect?.index} onSelect={game.winner===null&&game.active===null?choose:undefined} boardRef={boardRef}/>
        <div className="letters-board-bottom"><Hexagon size={15}/> اضغط خلية لفتح سؤالها، أو منحها مباشرة لأي فريق.</div></div>
      <div className="letters-question-panel" ref={cardRef} tabIndex={-1}>
        {game.winner!==null?<div className="letters-winner"><span className="letters-eyebrow">اكتملت الجولة</span><h3>تلعبون مرّة ثانية؟</h3><button className="letters-btn primary" onClick={backToSetup}>جولة جديدة <RefreshCw size={17}/></button><button className="letters-text-btn" onClick={undo}>التراجع عن النتيجة</button></div>:
        game.active===null?<div className="letters-waiting"><div className="letters-waiting-hex">؟</div><h2>{game.selectingTeam==null?'أي حرف تختارون؟':game.options.names[game.selectingTeam]+'، اختاروا الحرف التالي'}</h2>{game.selectingTeam!=null&&<p>الإجابة الصحيحة تمنحكم اختيار الحرف التالي، والجرس مفتوح للفريقين.</p>}<p>اضغطوا خلية، ثم افتحوا سؤالها<br/>أو امنحوها مباشرة لفريق.</p><div className="letters-host-tip"><Eye size={18}/><span>بعد اختيار الحرف، افتحوا الجرس واضغطوا باسم الفريق الذي سبق. عند أول ضغطة يبدأ وقت الإجابة، ومدته {arabicNumber(game.options.answerSeconds)} ثانية.</span></div></div>:
        <><div className="letters-question-head"><div className="letters-letter-label">حرف <strong>{game.cells[game.active].letter}</strong></div><button className="letters-icon-btn" aria-label="إغلاق السؤال" onClick={closeQuestion}><X size={18}/></button></div>
          {current?<>
            <div className="letters-timer-row">
              <span className="letters-difficulty">{difficultyLabels[current.difficulty]}</span>
              {bellInPlay?
                <span className={readingSeconds?'letters-timer':'letters-timer urgent'}><Clock3 size={17}/>
                  <span>{readingSeconds?'يبدأ وقت الإجابة بعد':'وقت الإجابة'}</span>{arabicNumber(readingSeconds||answerSeconds)} ث
                </span>
              :game.revealed?<span className="letters-timer"><Eye size={17}/>الإجابة مكشوفة</span>
              :waitingForPress||unlimitedFirstPress?
                <span className="letters-timer"><BellRing size={17}/>{gateSeconds?'يفتح الجرس بعد '+arabicNumber(gateSeconds)+' ث':'الجرس مفتوح'}</span>
              :<button className={`letters-timer ${remaining<=10?'urgent':''}`} onClick={pauseOrStart}
                  aria-label={running?'إيقاف عداد انتظار أول ضغطة':'تشغيل عداد انتظار أول ضغطة'}>
                <Clock3 size={17}/><span>انتظار أول ضغطة</span>{arabicNumber(remaining)} <span>ث</span>
                {running?<span className="letters-pause">Ⅱ</span>:<Play size={12}/>}
              </button>}
            </div>
            {(bellInPlay||(game.options.localWaitLimit&&!waitingForPress&&!game.revealed))&&<div className="letters-time-track">
              <div style={{width:`${bellInPlay?answerSeconds/turnLength*100:remaining/game.options.seconds*100}%`,background:bellInPlay||remaining<=10?'#e88266':undefined}}/>
            </div>}
            {prompt?<LettersPrompt {...prompt}/>:<LettersPrompt prompt={current.question}/>}
            {game.options.localWaitLimit&&remaining===0&&!game.revealed&&!bellInPlay&&!waitingForPress&&
              <p className="letters-time-ended" role="status">انتهى انتظار أول ضغطة. يستطيع المضيف تشغيل العداد من جديد أو كشف الإجابة.</p>}
          {readingSeconds>0&&bell?.team!=null?<p className="letters-local-read" role="status"><b>{game.options.names[bell.team]}</b>، اكتمل السؤال. اقرؤوا باقي السؤال، ثم يبدأ وقت إجابتكم كاملًا ({arabicNumber(turnLength)} ثانية).</p>:waitingForPress?<p className="letters-award-label">الجرسان متاحان. اضغط باسم الفريق الأسرع.</p>:null}
          {game.revealed&&<div className="letters-answer"><span><Check size={15}/> الإجابة الصحيحة</span><strong>{current.answer}</strong></div>}
          <LettersAwardControls names={game.options.names} colors={game.options.colors} currentTeam={bellInPlay?bell?.team:null}
            onAward={team=>capture(team,true)}/>
          <div className="letters-question-tools">
            {bellInPlay&&bell?.team!=null&&!readingSeconds&&<button className="letters-tool wrong" type="button" onClick={()=>judgeTeam(false)}><X size={17}/><span>إجابة خاطئة<small>انقل الفرصة للفريق الآخر</small></span></button>}
            {!game.revealed&&<button className="letters-tool" onClick={() => setGame({...game,revealed:true,clockEndsAt:null,clockRemaining:timeRemaining(game)})}><Eye size={17}/><span>إظهار الإجابة<small>اكشف الحل على الشاشة</small></span></button>}
            <button className="letters-tool" onClick={changeQuestion}><RefreshCw size={17}/><span>بدّل السؤال<small>سؤال آخر لنفس الحرف</small></span></button>
            <button className="letters-tool" onClick={closeQuestion}><X size={17}/><span>إغلاق السؤال<small>تبقى الخلية متاحة</small></span></button>
          </div></>:<div className="letters-empty-question"><Hexagon size={35}/><h3>خلصت أسئلة هذا الحرف</h3><p>اختاروا حرفًا آخر، أو ابدأوا دورة جديدة من الأسئلة المتاحة.</p><button className="letters-btn primary" onClick={restartLetter}><RefreshCw size={16}/> أعد إتاحة أسئلة الحرف</button></div>}</>}
      </div></div>
      <details className="letters-turn-log"><summary><History size={16}/> سجل الخلايا <b>{arabicNumber(game.captures.length)}</b></summary>{game.captures.length?<ol>{game.captures.map((move,i)=><li key={i}><span style={{background:move.team===null?game.options.cellColor:game.options.colors[move.team],color:readableText(move.team===null?game.options.cellColor:game.options.colors[move.team])}}>{move.letter}</span><div><strong>{move.correction?'تعديل يدوي · ':''}{move.team===null?'خلية محايدة':game.options.names[move.team]}</strong>{move.question&&<small>{move.question}</small>}{move.answer&&<b>{move.answer}</b>}</div></li>)}</ol>:<p>تظهر هنا الخلايا المكتسبة والتعديلات اليدوية بالترتيب.</p>}</details>
    </>}
    {captureEffect && game && <div className="letters-capture-note" role="status" style={{'--captured':game.options.colors[captureEffect.team]} as React.CSSProperties}><span><Check size={21}/></span><div><b>إجابة صحيحة!</b><small>حرف {captureEffect.letter} لـ{captureEffect.teamName}</small></div></div>}
    {game && opening && <LettersOpening name={game.options.title} finish={() => setOpening(false)}/>}
    {discardPrompt && saved && <div className="letters-modal-backdrop"><div className="letters-modal compact" role="dialog" aria-modal="true" aria-labelledby="letters-discard-title"><h2 id="letters-discard-title">حذف جولة «{saved.options.title}»؟</h2><p>سيُحذف تقدّم هذه الجولة من «جلساتي».</p><div className="letters-confirm-actions"><button className="letters-btn primary" onClick={() => { deleteGameSave(key); releaseGameSave(key); setSaved(null); setDiscardPrompt(false); }}>حذف هذه الجولة</button><button className="letters-btn" onClick={() => setDiscardPrompt(false)}>الاحتفاظ بها</button></div></div></div>}
    {notice&&<div className="letters-notice" role="status"><CircleHelp size={17}/><span>{notice}</span><button aria-label="إغلاق التنبيه" onClick={()=>setNotice('')}><X size={15}/></button></div>}
    {rules&&<div className="letters-modal-backdrop" onClick={()=>setRules(false)}><div className="letters-modal" role="dialog" aria-modal="true" aria-labelledby="letters-rules-title" onClick={e=>e.stopPropagation()}><button className="letters-modal-close letters-icon-btn" aria-label="إغلاق" onClick={()=>setRules(false)}><X size={20}/></button><div className="letters-modal-icon"><Hexagon size={32}/></div><h2 id="letters-rules-title">حروف تجمع، وحماس يوصل</h2><ol><li>كوّنوا فريقين، وسمّوا اللعبة والفرق بأسمائكم.</li><li>اختاروا حرفًا. تبدأ الإجابة بهذا الحرف، ويفتح الجرس بعد العدّ التنازلي.</li><li>أول ضغطة تمنح الفريق {arabicNumber(gOptions.answerSeconds)} ثانية. إذا أخطأ أو انتهت مهلته، يقرأ الفريق الآخر السؤال كاملًا ثم يحصل على المهلة نفسها. بعدها يُفتح الجرس للجميع.</li><li>الفريق صاحب الإجابة الصحيحة يختار الحرف التالي فقط. يفتح الجرس للفريقين، وأول ضغطة تمنح حق الإجابة.</li><li>عند اللعب على شاشة واحدة يعتمد المقدّم الإجابة الصحيحة فتُمنح الخلية مباشرة.</li><li>الفريق الأول يصل جانبي اليمين واليسار، والثاني يصل الأعلى والأسفل بخلايا متجاورة بلونه.</li><li>أول فريق يُكمل طريقًا متصلًا يفوز. لا يلزم أن يكون الطريق مستقيمًا!</li></ol><p className="letters-rules-note">اختاروا شاشة واحدة أو دخول اللاعبين بجوالاتهم. يمكن إخفاء نص السؤال عن الشاشة العامة وقراءته من جوال المقدّم.</p><button className="letters-btn primary" onClick={()=>setRules(false)}>واضحة، خلّنا نلعب <ChevronLeft size={17}/></button></div></div>}
    {resetPrompt&&<div className="letters-modal-backdrop"><div className="letters-modal compact" role="dialog" aria-modal="true" aria-labelledby="letters-reset-title"><Shuffle size={35}/><h2 id="letters-reset-title">نبدأ جولة جديدة؟</h2><p>تبقى الجولة الحالية محفوظة في «جلساتي»، وتعودون لإعداد الفرق واللوحة للجولة التالية.</p><div className="letters-confirm-actions"><button className="letters-btn primary" onClick={backToSetup}>نعم، جولة جديدة</button><button className="letters-btn" onClick={()=>setResetPrompt(false)}>نكمل جولتنا</button></div></div></div>}
  </section>;
}
