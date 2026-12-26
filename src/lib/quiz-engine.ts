import { z } from 'zod';
import type { Category, Difficulty, Question } from './types';

export const MIN_CATEGORIES = 4;
export const MAX_CATEGORIES = 8;
export const QUESTIONS_PER_CATEGORY = 6;
const pointValues = [200, 200, 400, 400, 600, 600];
const levels: Difficulty[] = ['easy', 'medium', 'hard'];
export type QuizDifficulty = Difficulty | 'mixed';
export type Team = 0 | 1;
export type Helper = 'pit' | 'double' | 'friend' | 'time' | 'eliminate' | 'pass' | 'steal';
export type HelperFlags = Record<Helper, boolean>;
export type Stage = 'board' | 'brief' | 'question' | 'answer';
export interface QuizSlot { id: string; categoryId: string; points: number; question: Question; answeredBy?: Team | null; }
export interface QuizSession {
  version: 2; sessionName?: string;
  teams: [string, string]; categories: Category[]; slots: QuizSlot[];
  scores: [number, number]; turn: Team; helpers: [HelperFlags, HelperFlags];
  enabledHelpers: HelperFlags; activeId: string | null; stage: Stage;
  modifier: 'pit' | 'double' | null; remaining: number; deadline: number | null;
  friendUntil: number | null; friendSeconds: number; secondsPerQuestion: number;
  targetScore: number; finished: boolean; endedByHost?: boolean; startedAt: string;
  replaced: {id:string; key:string}[];
  responder:Team|null; attempt:'original'|'pass'|'steal'; removed:string[]; missed:boolean; stealRate:number;
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
const questionKey = (q: Question) => q.question.normalize('NFKC').toLocaleLowerCase('ar').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]|ـ/gu, '');
export function uniqueQuizQuestions(questions: Question[], categoryId: string): Question[] {
  const seen = new Set<string>();
  return questions.filter(q => {
    if (!q.enabled || q.game !== 'quiz' || q.categoryId !== categoryId || !q.answer.trim()) return false;
    const key = questionKey(q);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function enough(pool: Question[], difficulty: QuizDifficulty): boolean {
  if (difficulty === 'mixed') return levels.every(d => pool.filter(q => q.difficulty === d).length >= 2);
  return pool.filter(q => q.difficulty === difficulty).length >= QUESTIONS_PER_CATEGORY;
}
export function eligibleQuizCategory(questions: Question[], categoryId: string, difficulty: QuizDifficulty): boolean {
  return enough(uniqueQuizQuestions(questions, categoryId), difficulty);
}
export function createQuizBoard(questions: Question[], categories: Category[], ids: string[], difficulty: QuizDifficulty): QuizSlot[] {
  if (ids.length < MIN_CATEGORIES || ids.length > MAX_CATEGORIES || new Set(ids).size !== ids.length) {
    throw new Error('اختر من ٤ إلى ٨ فئات مختلفة.');
  }
  const seen = new Set<string>();
  return ids.flatMap(categoryId => {
    if (!categories.some(c => c.enabled && c.id === categoryId)) throw new Error('إحدى الفئات لم تعد متاحة. اختر بديلًا.');
    const pool = uniqueQuizQuestions(questions, categoryId).filter(q => !seen.has(questionKey(q)));
    if (!enough(pool, difficulty)) throw new Error('إحدى الفئات لا تملك أسئلة فريدة كافية لهذا المستوى. غيّر الفئة أو المستوى.');
    const picked = difficulty === 'mixed'
      ? levels.flatMap(d => shuffle(pool.filter(q => q.difficulty === d)).slice(0, 2))
      : shuffle(pool.filter(q => q.difficulty === difficulty)).slice(0, QUESTIONS_PER_CATEGORY);
    picked.forEach(q => seen.add(questionKey(q)));
    return picked.map((question, index) => ({ id: `${categoryId}-${index}`, categoryId, points: pointValues[index], question }));
  });
}
export const answeredQuizSlots = (slots: QuizSlot[]) => slots.filter(s => s.answeredBy !== undefined).length;
export const winnerOf = (s: QuizSession): Team | null => s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1;
export function quizNumber(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.trunc(parsed))) : fallback;
}
const freshFlags = (value: boolean): HelperFlags => ({ pit: value, double: value, friend: value, time: value, eliminate:value, pass:value, steal:value });
export function createQuizSession(teams: [string, string], categories: Category[], slots: QuizSlot[], settings: Record<string, unknown>): QuizSession {
  const seconds = quizNumber(settings.timer, 60, 20, 180);
  return {
    version: 2, teams, categories, slots, scores: [0, 0], turn: 0,
    helpers: [freshFlags(false), freshFlags(false)],
    enabledHelpers: { pit: settings.enablePit !== false, double: settings.enableDouble !== false, friend: settings.enableFriend !== false, time:(settings.enableTime??settings.enablePause)!==false, eliminate:settings.enableEliminate!==false, pass:settings.enablePass!==false&&settings.passLimit!==0, steal:settings.enableSteal!==false },
    activeId: null, stage: 'board', modifier: null, remaining: seconds, deadline: null, friendUntil: null,
    friendSeconds: 60, secondsPerQuestion: seconds,
    responder:null,attempt:'original',removed:[],missed:false,stealRate:settings.stealRate===100?100:50,
    targetScore: quizNumber(settings.targetScore, 2000, 0, 100000), replaced: [], finished: false, startedAt: new Date().toISOString(),
  };
}
export function selectQuizTile(s: QuizSession, id: string): QuizSession {
  const slot = s.slots.find(x => x.id === id);
  if (s.finished || s.stage !== 'board' || !slot || slot.answeredBy !== undefined) return s;
  return { ...s, activeId: id, stage: 'brief', modifier: null, responder:null,attempt:'original',removed:[],missed:false, remaining: s.secondsPerQuestion, deadline: null, friendUntil: null };
}
export function cancelQuizTile(s: QuizSession): QuizSession {
  if (s.stage !== 'brief') return s;
  const helpers: QuizSession['helpers'] = [...s.helpers];
  if (s.modifier) helpers[s.turn] = { ...helpers[s.turn], [s.modifier]: false };
  return { ...s, stage: 'board', activeId: null, modifier: null, helpers, deadline: null, friendUntil: null };
}
export function showQuizQuestion(s: QuizSession, now: number): QuizSession {
  if (s.stage !== 'brief' || !s.activeId) return s;
  return { ...s, stage: 'question', deadline: now + s.secondsPerQuestion * 1000 };
}
export function quizReplacements(s: QuizSession, bank: Question[]): Question[] {
  if (s.finished || s.stage !== 'question' || s.missed || s.attempt!=='original') return [];
  const active = s.slots.find(slot => slot.id === s.activeId);
  if (!active) return [];
  const blockedIds = new Set([...s.slots.map(x => x.question.id), ...s.replaced.map(x => x.id)]);
  const blockedText = new Set([...s.slots.map(x => questionKey(x.question)), ...s.replaced.map(x => x.key)]);
  return uniqueQuizQuestions(bank, active.categoryId).filter(q =>
    q.difficulty === active.question.difficulty && !blockedIds.has(q.id) && !blockedText.has(questionKey(q)));
}
export function replaceQuizQuestion(s: QuizSession, bank: Question[], now: number): QuizSession {
  const choices = quizReplacements(s, bank);
  if (!choices.length) return s;
  const next = choices[Math.floor(Math.random() * choices.length)];
  const current = s.slots.find(slot => slot.id === s.activeId)!;
  return {...s, replaced:[...s.replaced, {id:current.question.id, key:questionKey(current.question)}],
    slots:s.slots.map(slot => slot.id === current.id ? {...slot,question:next} : slot),
    remaining:s.secondsPerQuestion, deadline:now + s.secondsPerQuestion * 1000, friendUntil:null,removed:[]};
}
export function secondsLeft(s: QuizSession, now: number): number {
  if (s.deadline === null) return s.remaining;
  return Math.max(0, Math.min(s.remaining, Math.ceil((s.deadline - now) / 1000)));
}
export function phoneLeft(s: QuizSession, now: number): number {
  return s.friendUntil === null ? 0 : Math.max(0, Math.ceil((s.friendUntil - now) / 1000));
}
export function resumeLegacyQuizClock(s:QuizSession,now:number):QuizSession {
  if(s.stage!=='question'||s.deadline!==null||s.remaining<=0||s.missed)return s;
  return {...s,deadline:now+s.remaining*1000};
}
export const quizAnswerTeam=(s:QuizSession):Team=>s.responder??s.turn;
function toolOwner(s:QuizSession,kind:Helper):Team {
  const answering=quizAnswerTeam(s);
  return kind==='steal'?(answering===0?1:0):answering;
}
export function availableHelper(s: QuizSession, kind: Helper, now?:number): boolean {
  if (s.finished || !s.activeId || !s.enabledHelpers[kind] || s.helpers[toolOwner(s,kind)][kind]) return false;
  if (kind === 'pit' || kind === 'double') return s.stage === 'brief' && s.modifier === null;
  if(s.stage!=='question')return false;
  if(kind==='steal')return s.attempt==='original'&&(s.missed||(now!==undefined&&secondsLeft(s,now)===0));
  if(s.missed||(now!==undefined&&(secondsLeft(s,now)===0||phoneLeft(s,now)>0)))return false;
  if(kind==='pass')return s.attempt==='original';
  if(kind==='eliminate')return !s.removed.length && s.slots.find(q=>q.id===s.activeId)?.question.options?.length===4;
  return true;
}
export function markQuizMiss(s:QuizSession):QuizSession {
  if(s.stage!=='question'||s.missed)return s;
  return {...s,missed:true,deadline:null,remaining:0,friendUntil:null};
}
export function useQuizHelper(s: QuizSession, kind: Helper, now: number): QuizSession {
  if (!availableHelper(s, kind, now)) return s;
  const helpers: QuizSession['helpers'] = [...s.helpers], owner=toolOwner(s,kind);
  helpers[owner] = { ...helpers[owner], [kind]: true };
  if (kind === 'pit' || kind === 'double') return { ...s, helpers, modifier: kind };
  if(kind==='pass'||kind==='steal'){
    const recipient=quizAnswerTeam(s)===0?1:0;
    return {...s,helpers,responder:recipient,attempt:kind,removed:[],missed:false,modifier:null,
      friendUntil:null,deadline:now+s.secondsPerQuestion*1000,remaining:s.secondsPerQuestion};
  }
  if(kind==='eliminate'){
    const card=s.slots.find(q=>q.id===s.activeId)!.question;
    const canonical=(text:string)=>text.normalize('NFKC').replace(/[\p{M}ـ]/gu,'').replace(/[أإآٱ]/g,'ا').trim();
    const falseChoices=(card.options??[]).filter(x=>canonical(x)!==canonical(card.answer));
    if(falseChoices.length!==3)return s;
    return {...s,helpers,removed:shuffle(falseChoices).slice(0,2)};
  }
  const remaining=secondsLeft(s,now);
  if (kind === 'friend') {
    const friendUntil = now + 60000;
    return { ...s, helpers, remaining, friendUntil, deadline: friendUntil + remaining * 1000 };
  }
  return { ...s, helpers, remaining:remaining+60, deadline:(s.deadline??(now+remaining*1000))+60000 };
}
export function endQuizCall(s: QuizSession, now: number): QuizSession {
  if (s.stage !== 'question' || !phoneLeft(s, now)) return s;
  const remaining = secondsLeft(s, now);
  return { ...s, remaining, deadline: now + remaining * 1000, friendUntil: null };
}
export function revealQuizAnswer(s: QuizSession, now: number): QuizSession {
  if (s.stage !== 'question') return s;
  return { ...s, stage: 'answer', remaining: secondsLeft(s, now), deadline: null, friendUntil: null };
}
export const awardPoints = (s: QuizSession, slot: QuizSlot, team: Team) => Math.round(slot.points * (s.attempt==='steal'?s.stealRate/100:team===s.turn&&s.modifier==='double'?2:1));
export function finishLocalQuiz(s:QuizSession,endedByHost=true):QuizSession {
  return {...s,finished:true,endedByHost,stage:'board',activeId:null,modifier:null,deadline:null,friendUntil:null};
}
export function changeQuizGoal(s:QuizSession,target:number):QuizSession {
  if(s.finished||!Number.isSafeInteger(target)||target<0||target>100000)return s;
  const updated={...s,targetScore:target};
  return target>0 && Math.max(...s.scores)>=target?finishLocalQuiz(updated,false):updated;
}
function refillOpenBoard(s:QuizSession, bank:Question[]) {
  const blocked=new Set([...s.slots.map(x=>questionKey(x.question)),...s.replaced.map(r=>r.key)]);
  const ids=new Set([...s.slots.map(x=>x.question.id),...s.replaced.map(r=>r.id)]);
  const unseen=shuffle(bank.filter(q=>q.enabled&&q.game==='quiz'&&q.answer.trim()&&!ids.has(q.id)&&!blocked.has(questionKey(q))));
  const replaced=[...s.replaced];
  const slots=s.slots.map(slot=>{
    const index=unseen.findIndex(q=>q.categoryId===slot.categoryId && q.difficulty===slot.question.difficulty && !blocked.has(questionKey(q)));
    if(index<0)return slot;
    const [question]=unseen.splice(index,1);
    blocked.add(questionKey(question));
    replaced.push({id:slot.question.id,key:questionKey(slot.question)});
    return {...slot,question,answeredBy:undefined};
  });
  return {...s,slots,replaced,finished:slots.every(slot=>slot.answeredBy!==undefined)};
}
/** Resolve a newly submitted/local oral answer in one step, including its steal window. */
export function resolveLocalQuizResponse(s:QuizSession,correct:boolean,now:number,bank:Question[]):QuizSession{
  if(s.finished||s.stage!=='question'||!s.activeId||s.missed||phoneLeft(s,now)>0||s.deadline===null||secondsLeft(s,now)===0)return s;
  if(!correct){
    const missed=markQuizMiss(s);
    if(availableHelper(missed,'steal',now))return missed;
    return awardQuizSlot(revealQuizAnswer(missed,now),null,bank);
  }
  return awardQuizSlot(revealQuizAnswer(s,now),quizAnswerTeam(s),bank);
}
export function awardQuizSlot(s: QuizSession, team: Team | null, bank:Question[]=[]): QuizSession {
  const slot = s.slots.find(x => x.id === s.activeId);
  if (s.finished || s.stage !== 'answer' || !slot || slot.answeredBy !== undefined || (team !== null && (team !== quizAnswerTeam(s)||s.missed))) return s;
  const scores: [number, number] = [...s.scores];
  if (team !== null) {
    const points = awardPoints(s, slot, team);
    scores[team] += points;
    if (s.modifier === 'pit' && team === s.turn && s.attempt==='original') {
      const opponent = team === 0 ? 1 : 0;
      scores[opponent] = scores[opponent] - points;
    }
  }
  const slots = s.slots.map(x => x.id === slot.id ? { ...x, answeredBy: team } : x);
  const finished = (s.targetScore > 0 && Math.max(...scores) >= s.targetScore) || answeredQuizSlots(slots) === slots.length;
  const next:QuizSession={...s,scores,slots,finished,turn:s.turn===0?1:0,activeId:null,stage:'board',modifier:null,deadline:null,friendUntil:null};
  return finished && s.targetScore===0 && bank.length?refillOpenBoard(next,bank):next;
}

const legacyFlags=(enabled:boolean)=>z.object({double:z.boolean(),time:z.boolean(),pit:z.boolean().default(false),friend:z.boolean().default(false),
  eliminate:z.boolean().default(enabled),pass:z.boolean().default(enabled),steal:z.boolean().default(enabled)});
const flags=legacyFlags(false);
const teamIndex = z.union([z.literal(0), z.literal(1)]);
const question = z.object({ id: z.string(), game: z.literal('quiz'), categoryId: z.string(), difficulty: z.enum(['easy', 'medium', 'hard']), question: z.string().min(1), answer: z.string().min(1), options: z.array(z.string()).optional(), source: z.string().optional(), explanation: z.string().optional(), format: z.literal('charade').optional(), enabled: z.boolean() });
const common = z.object({
  teams: z.tuple([z.string().min(1), z.string().min(1)]),
  categories: z.array(z.object({ id: z.string(), name: z.string(), color: z.string(), icon: z.string(), enabled: z.boolean() })).min(4).max(8),
  slots: z.array(z.object({ id: z.string(), categoryId: z.string(), points: z.number().int().positive(), question, answeredBy: teamIndex.nullable().optional() })).min(24).max(48),
  scores: z.tuple([z.number().finite(), z.number().finite()]), turn: teamIndex,
  helpers: z.tuple([flags, flags]), activeId: z.string().nullable(), remaining: z.number().finite().nonnegative(),
  finished: z.boolean(), secondsPerQuestion: z.number().min(20).max(180), startedAt: z.string(),
});
const current = common.extend({
  endedByHost:z.boolean().optional(),sessionName:z.string().max(80).optional(), version: z.literal(2), enabledHelpers: legacyFlags(true), responder:teamIndex.nullable().default(null),attempt:z.enum(['original','pass','steal']).default('original'),removed:z.array(z.string()).max(2).default([]),missed:z.boolean().default(false),stealRate:z.union([z.literal(50),z.literal(100)]).default(50), stage: z.enum(['board', 'brief', 'question', 'answer']),
  replaced: z.array(z.object({id:z.string(),key:z.string()})).default([]),
  modifier: z.enum(['pit', 'double']).nullable(), deadline: z.number().finite().nullable(), friendUntil: z.number().finite().nullable(),
  friendSeconds: z.number().min(10).max(90), targetScore: z.number().int().min(0).max(100000),
});
const previous = common.extend({ version: z.literal(1), revealed: z.boolean(), doubleActive: z.boolean() });
export function restoreQuizSession(raw: unknown): QuizSession | null {
  let session: QuizSession;
  const v2 = current.safeParse(raw);
  if (v2.success) session = v2.data;
  else {
    const v1 = previous.safeParse(raw);
    if (!v1.success) return null;
    const old = v1.data;
    session = { ...old, version: 2, stage: !old.activeId ? 'board' : old.revealed ? 'answer' : 'question',
      modifier: old.doubleActive ? 'double' : null, deadline: null, friendUntil: null,
      enabledHelpers: freshFlags(true), friendSeconds: 60, targetScore: 0, replaced: [],responder:null,attempt:'original',removed:[],missed:false,stealRate:50 };
  }
  session.friendSeconds=60;
  if (session.slots.length !== session.categories.length * QUESTIONS_PER_CATEGORY) return null;
  const ids = new Set(session.categories.map(c => c.id));
  if (ids.size !== session.categories.length || new Set(session.slots.map(x => x.id)).size !== session.slots.length) return null;
  if ([...ids].some(id => session.slots.filter(slot => slot.categoryId === id).length !== QUESTIONS_PER_CATEGORY)) return null;
  if (session.stage === 'board' ? session.activeId !== null : !session.slots.some(slot => slot.id === session.activeId && slot.answeredBy === undefined)) return null;
  return session;
}
