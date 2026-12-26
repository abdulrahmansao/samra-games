import type { AppData, Category, Difficulty, GameConfig, Question } from './types';
import type { RoomActor, RoomPlayer } from './room-types';

type Phase = 'lobby' | 'question' | 'reveal' | 'finished';
export type CustomLiveQuestion = { question: string; options: string[]; correctIndex: number };
type CategoryLook = Pick<Category,'id'|'color'|'icon'>;
interface DeckItem extends CustomLiveQuestion { categoryName: string; categoryLook?:CategoryLook; }
interface Submission { choice: number; submittedAt: number; }
interface Score { points: number; correct: number; }
export interface LiveState {
  game: 'live'; title: string; phase: Phase; players: RoomPlayer[]; maxPlayers: number;
  timer: number; points: number; speedBonus: boolean; deck: DeckItem[]; index: number;
  startedAt: number; deadline: number; autoNextAt?: number; submissions: Record<string, Submission>; scores: Record<string, Score>;
}

function integer(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}
function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function trimmed(value: unknown, max: number) {
  return typeof value === 'string' && value.length <= max ? value.trim() : '';
}
function validateCustom(raw: any): CustomLiveQuestion {
  if (!raw || typeof raw !== 'object') throw new Error('صيغة السؤال غير صالحة.');
  const question = trimmed(raw.question, 400);
  const options = Array.isArray(raw.options) ? raw.options.map((opt:unknown) => trimmed(opt, 160)) : [];
  if (!question || options.length !== 4 || options.some((opt:string) => !opt) || new Set(options).size !== 4) {
    throw new Error('يحتاج كل سؤال خاص إلى نص وأربعة خيارات مختلفة.');
  }
  if (!Number.isInteger(raw.correctIndex) || raw.correctIndex < 0 || raw.correctIndex > 3) {
    throw new Error('حدد الإجابة الصحيحة لكل سؤال خاص.');
  }
  return {question, options, correctIndex:raw.correctIndex};
}
function fromBank(question: Question, category: Category): DeckItem | null {
  const options = question.options?.map(o=>o.trim());
  if (!options || options.length !== 4 || new Set(options).size !== 4 || options.some(o=>!o)) return null;
  const correctIndex = options.indexOf(question.answer.trim());
  return correctIndex < 0 ? null : {question:question.question, options, correctIndex, categoryName:category.name, categoryLook:{id:category.id,color:category.color,icon:category.icon}};
}
function randomizeChoices(q: DeckItem): DeckItem {
  const right = q.options[q.correctIndex];
  const options = shuffled(q.options);
  return {...q, options, correctIndex:options.indexOf(right)};
}
export function initializeLive(config: GameConfig, raw: any, platform: AppData): LiveState {
  const options = raw && typeof raw === 'object' ? raw : {};
  const settings = config.settings || {};
  const source = ['bank', 'custom', 'both'].includes(options.source) ? options.source : 'bank';
  const title = trimmed(options.title, 80) || config.title;
  const timer = integer(options.timer, integer(settings.timer, 20, 5, 120), 5, 120);
  const points = integer(options.points, integer(settings.points, 1000, 10, 5000), 10, 5000);
  const questionCount = integer(options.questionCount, integer(settings.questionCount, 8, 1, 50), 1, 50);
  const maxPlayers = integer(settings.maxPlayers, 40, 1, 60);
  const limit = integer(options.maxPlayers, maxPlayers, 1, maxPlayers);
  const speedBonus = typeof options.speedBonus === 'boolean' ? options.speedBonus : settings.speedBonus !== false;
  const shouldShuffle = typeof options.shuffleQuestions === 'boolean' ? options.shuffleQuestions : settings.shuffleQuestions !== false;
  const categoryMap = new Map(platform.categories.filter(c=>c.enabled).map(c=>[c.id,c]));
  const selected = Array.isArray(options.categoryIds) ? new Set<string>(options.categoryIds) : new Set(categoryMap.keys());
  const levels = new Set<Difficulty>(Array.isArray(options.levels) ? options.levels : ['easy','medium','hard']);
  const bank: DeckItem[] = [];
  const seen = new Set<string>();
  if (source !== 'custom') {
    for (const q of platform.questions) {
      if (!q.enabled || q.game !== 'live' || !selected.has(q.categoryId) || !categoryMap.has(q.categoryId) || !levels.has(q.difficulty)) continue;
      const item = fromBank(q, categoryMap.get(q.categoryId)!);
      if (item && !seen.has(item.question.trim())) { bank.push(item); seen.add(item.question.trim()); }
    }
  }
  let custom: DeckItem[] = [];
  if (source !== 'bank') {
    if (settings.allowCustom === false) throw new Error('إضافة أسئلة خاصة غير متاحة حسب إعدادات المنصة.');
    if (!Array.isArray(options.customQuestions) || !options.customQuestions.length || options.customQuestions.length > 50) {
      throw new Error('أضف من سؤال واحد إلى خمسين سؤالًا خاصًا للجولة.');
    }
    const customSet = new Set<string>();
    custom = options.customQuestions.map((q:unknown) => {
      const item = validateCustom(q);
      if (customSet.has(item.question)) throw new Error('يوجد سؤال خاص مكرر. راجع قائمتك.');
      customSet.add(item.question);
      return {...item, categoryName:'من إعداد المضيف'};
    });
  }
  let deck: DeckItem[];
  if (source === 'custom') {
    deck = custom;
  } else {
    if (source === 'both' && custom.length >= questionCount) throw new Error('زِد عدد الأسئلة ليبقى مكان لسؤال من البنك مع أسئلتك الخاصة.');
    const bankFiltered = bank.filter(q=>!custom.some(c=>c.question === q.question));
    const needed = questionCount - custom.length;
    if (bankFiltered.length < needed) throw new Error(`تتوفر ${bankFiltered.length.toLocaleString('ar-SA')} أسئلة من البنك ضمن اختيارك. قلّل العدد أو وسّع الفئات والمستويات.`);
    deck = [...custom,...(shouldShuffle ? shuffled(bankFiltered) : bankFiltered).slice(0,needed)];
  }
  if (shouldShuffle) deck = shuffled(deck);
  return { game:'live', title, phase:'lobby', players:[], maxPlayers:limit, timer, points, speedBonus,
    deck:deck.map(randomizeChoices), index:-1, startedAt:0, deadline:0, submissions:{}, scores:{} };
}
function openQuestion(state: LiveState, index: number, now: number): LiveState {
  return {...state, phase:'question', index, startedAt:now, deadline:now+state.timer*1000, autoNextAt:0, submissions:{}};
}
function award(state: LiveState, autoNextAt = 0): LiveState {
  const scores = {...state.scores};
  for (const p of state.players) {
    const old = scores[p.id] || {points:0,correct:0};
    const answer = state.submissions[p.id];
    const isCorrect = !!answer && answer.choice === state.deck[state.index].correctIndex;
    const fraction = answer ? Math.min(1, Math.max(0,(state.deadline-answer.submittedAt)/(state.timer*1000))) : 0;
    const gained = isCorrect ? Math.round(state.points * (state.speedBonus ? 0.5 + fraction * 0.5 : 1)) : 0;
    scores[p.id] = {points:old.points+gained,correct:old.correct+(isCorrect?1:0)};
  }
  return {...state, phase:'reveal', autoNextAt, scores};
}
const RESULT_WINDOW = 5000;

function nextQuestion(state: LiveState, now: number): LiveState {
  return state.index + 1 >= state.deck.length
    ? {...state, phase:'finished', autoNextAt:0}
    : openQuestion(state,state.index+1,now);
}

// A room clock advances one visible stage at a time, including when all devices reconnect later.
export function settleLiveClock(state: LiveState, now = Date.now()): LiveState {
  if (state.phase === 'question' && (now >= state.deadline ||
      state.players.length > 0 && state.players.every(p => Object.hasOwn(state.submissions,p.id)))) {
    return award(state, now + RESULT_WINDOW);
  }
  if (state.phase === 'reveal' && state.autoNextAt && now >= state.autoNextAt) return nextQuestion(state, now);
  return state;
}
export function actLive(state: LiveState, who: RoomActor | null, action: string, payload: any): LiveState {
  if (!who) throw new Error('سجّل الدخول إلى الغرفة أولًا.');
  const now = Date.now();
  if (action === 'answer') {
    if (who.host || !state.players.some(p=>p.id === who.id)) throw new Error('الإجابة متاحة للمشاركين فقط.');
    if (state.phase !== 'question' || payload?.index !== state.index) throw new Error('هذا السؤال لم يعد مفتوحًا.');
    if (now >= state.deadline) throw new Error('انتهى وقت الإجابة.');
    if (Object.hasOwn(state.submissions,who.id)) throw new Error('تم تسجيل إجابتك بالفعل.');
    if (!Number.isInteger(payload.choice) || payload.choice < 0 || payload.choice > 3) throw new Error('اختر إحدى الإجابات الأربع.');
    return settleLiveClock({...state, submissions:{...state.submissions,[who.id]:{choice:payload.choice,submittedAt:now}}}, now);
  }
  if (!who.host) throw new Error('هذا الإجراء مخصص لمضيف الجولة.');
  if (action === 'start' && state.phase === 'lobby') {
    if (!state.players.length) throw new Error('ينضم لاعب واحد على الأقل قبل بدء السباق.');
    return openQuestion(state,0,now);
  }
  if (action === 'reveal' && state.phase === 'question' && payload?.index === state.index) return award(state);
  if (action === 'next' && state.phase === 'reveal' && payload?.index === state.index) {
    return nextQuestion(state,now);
  }
  if (action === 'finish' && state.phase !== 'finished' && state.phase !== 'lobby' && payload?.index === state.index) {
    const final = state.phase === 'question' ? award(state) : state;
    return {...final, phase:'finished'};
  }
  throw new Error('تغيّرت مرحلة الجولة. حدّث الشاشة ثم حاول مجددًا.');
}
export function viewLive(state: LiveState, who: RoomActor) {
  if (!who.host && !state.players.some(p=>p.id===who.id)) throw new Error('انضم إلى الغرفة أولًا.');
  const revealed = state.phase === 'reveal' || state.phase === 'finished';
  const item = state.index < 0 ? null : state.deck[state.index];
  const ranking = state.players.map(p=>({id:p.id,name:p.name,...(state.scores[p.id]||{points:0,correct:0})}))
    .sort((a,b)=>b.points-a.points || b.correct-a.correct || a.name.localeCompare(b.name,'ar'));
  const answered = Object.values(state.submissions);
  return {
    title:state.title, phase:state.phase, maxPlayers:state.maxPlayers, index:state.index,
    questionCount:state.deck.length, timer:state.timer, points:state.points, speedBonus:state.speedBonus,
    deadline:state.deadline, autoNextAt:state.autoNextAt || 0, serverNow:Date.now(), players:state.players.map(({id,name})=>({id,name})),
    ranking, answeredCount:answered.length, myChoice:state.submissions[who.id]?.choice ?? null,
    question:item && {text:item.question, category:item.categoryName, categoryLook:item.categoryLook, options:item.options},
    correctIndex:revealed && item ? item.correctIndex : null,
    distribution:revealed && item ? item.options.map((_,i)=>answered.filter(a=>a.choice===i).length) : null,
  };
}
