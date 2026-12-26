import type { AppData, GameConfig } from './types';
import type { RoomActor, RoomPlayer } from './room-types';
import { crimeWinner, resolveCrimeNight, resolveCrimeVote } from './crime-engine';
import type { CrimePlayer, CrimeRole, CrimeWinner } from './crime-engine';

export type MafiaPhase = 'lobby' | 'reveal' | 'night' | 'discussion' | 'vote' | 'verdict' | 'finished';

export interface MafiaOptions {
  nightTime: number;
  discussionTime: number;
  voteTime: number;
  doctorEnabled: boolean;
  detectiveEnabled: boolean;
}

interface Investigation { round: number; name: string; mafia: boolean; targetId?:string; id?:string }
export interface MafiaOutcome { id:string; kind:'night'|'vote'; round:number; eliminated:Array<{id:string;name:string}>; survived:boolean; tied:boolean }
interface MafiaState {
  game: 'crime';
  phase: MafiaPhase;
  title: string;
  players: RoomPlayer[];
  round: number;
  deadline: number | null;
  options: MafiaOptions;
  roles: Record<string, CrimeRole>;
  eliminated: string[];
  acknowledged: string[];
  nightActions: Record<string, string>;
  ballots: Record<string, string | null>;
  investigations: Record<string, Investigation[]>;
  announcement: string;
  lastCounts: Record<string, number>;
  winner: CrimeWinner;
  outcome?:MafiaOutcome|null;
}

export interface MafiaProjection {
  title: string;
  phase: MafiaPhase;
  round: number;
  deadline: number | null;
  options: MafiaOptions;
  players: Array<{id: string; name: string; alive: boolean; role?: CrimeRole}>;
  announcement: string;
  winner: CrimeWinner;
  completed: number;
  expected: number;
  canAdvance: boolean;
  counts: Record<string, number>;
  outcome:MafiaOutcome|null;
  self: null | {
    id: string; role: CrimeRole | null; alive: boolean; submitted: boolean;
    partners: string[]; inquiries: Investigation[]; latestInquiry:Investigation|null;
  };
}

const DEFAULT_TIMES = { nightTime: 75, discussionTime: 120, voteTime: 60 };
const PHASE_SECONDS: Partial<Record<MafiaPhase, keyof typeof DEFAULT_TIMES>> = {
  night: 'nightTime', discussion: 'discussionTime', vote: 'voteTime',
};

function optionsFrom(config: GameConfig, input: Partial<MafiaOptions> = {}): MafiaOptions {
  const values = { ...config.settings, ...input };
  function duration(key: keyof typeof DEFAULT_TIMES) {
    const n = Number(values[key] ?? DEFAULT_TIMES[key]);
    if (!Number.isInteger(n) || n < 15 || n > 600) throw new Error('اختَر مدة بين ١٥ و٦٠٠ ثانية لكل مرحلة.');
    return n;
  }
  for (const key of ['doctorEnabled', 'detectiveEnabled'] as const) {
    if (values[key] !== undefined && typeof values[key] !== 'boolean') throw new Error('إعداد الدور غير صالح.');
  }
  return {
    nightTime: duration('nightTime'), discussionTime: duration('discussionTime'), voteTime: duration('voteTime'),
    doctorEnabled: values.doctorEnabled !== false, detectiveEnabled: values.detectiveEnabled !== false,
  };
}

export function initializeMafia(config: GameConfig, options: Partial<MafiaOptions>, _platform: AppData): MafiaState {
  return {
    game: 'crime', title: config.title || 'مافيا', phase: 'lobby', players: [],
    options: optionsFrom(config, options), round: 0, deadline: null, roles: {}, eliminated: [],
    acknowledged: [], nightActions: {}, ballots: {}, investigations: {}, announcement: '', lastCounts: {}, winner: null, outcome:null,
  };
}

function shuffledRoles(players: RoomPlayer[], options: MafiaOptions): CrimeRole[] {
  const roles: CrimeRole[] = Array(Math.max(1, Math.floor(players.length / 4))).fill('mafia');
  if (options.doctorEnabled) roles.push('doctor');
  if (options.detectiveEnabled) roles.push('detective');
  while (roles.length < players.length) roles.push('citizen');
  const random = new Uint32Array(1);
  for (let i = roles.length - 1; i > 0; i--) {
    crypto.getRandomValues(random);
    const j = random[0] % (i + 1);
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  return roles;
}

function cast(state: MafiaState): CrimePlayer[] {
  return state.players.map(({id,name}) => ({id, name, role: state.roles[id], alive: !state.eliminated.includes(id)}));
}

function enter(state: MafiaState, phase: MafiaPhase) {
  state.phase = phase;
  const timeKey = PHASE_SECONDS[phase];
  const seconds = phase === 'reveal' ? 45 : timeKey ? state.options[timeKey] : 0;
  state.deadline = seconds ? Date.now() + seconds * 1000 : null;
}

function completion(state: MafiaState) {
  const living = cast(state).filter(p => p.alive);
  switch (state.phase) {
    case 'reveal': return { completed: state.acknowledged.length, expected: living.length };
    case 'night': return { completed: Object.keys(state.nightActions).length, expected: living.filter(p => p.role !== 'citizen').length };
    case 'vote': return { completed: Object.keys(state.ballots).length, expected: living.length };
    default: return { completed: 0, expected: 0 };
  }
}

function canAdvance(state: MafiaState, now: number): boolean {
  if (state.phase === 'discussion' || state.phase === 'verdict') return true;
  if (!['reveal', 'night', 'vote'].includes(state.phase)) return false;
  const { completed, expected } = completion(state);
  return completed === expected || Boolean(state.deadline && now >= state.deadline);
}

function finishIfWon(state: MafiaState) {
  state.winner = crimeWinner(cast(state));
  if (state.winner) enter(state, 'finished');
  return !!state.winner;
}

function resolveNight(state: MafiaState) {
  const players = cast(state);
  const mafiaPicks = new Map<string,number>();
  let protection: string | null = null;
  for (const p of players.filter(p => p.alive)) {
    const target = state.nightActions[p.id];
    if (!target) continue;
    if (p.role === 'mafia') mafiaPicks.set(target, (mafiaPicks.get(target) || 0) + 1);
    if (p.role === 'doctor') protection = target;
  }
  const sorted = Array.from(mafiaPicks).sort((a, b) => b[1] - a[1]);
  const uniqueLeader = sorted.length && sorted[0][1] !== sorted[1]?.[1];
  const target = uniqueLeader ? sorted[0][0] : null;
  const { casualty } = resolveCrimeNight(players, target, protection);
  if (casualty) {
    state.eliminated.push(casualty.id);
    state.announcement = `مع شروق الشمس، غادر ${casualty.name} المدينة.`;
  } else state.announcement = 'أشرقت الشمس، ونجا الجميع هذه الليلة.';
  state.outcome={id:crypto.randomUUID(),kind:'night',round:state.round,eliminated:casualty?[{id:casualty.id,name:casualty.name}]:[],survived:!casualty,tied:!!sorted.length&&!uniqueLeader};
  state.nightActions = {};
  if (!finishIfWon(state)) enter(state, 'discussion');
}

function resolveBallots(state: MafiaState) {
  const result = resolveCrimeVote(cast(state), state.ballots);
  state.lastCounts = result.counts;
  if (result.eliminated) {
    state.eliminated.push(result.eliminated.id);
    state.announcement = `اختارت المدينة استبعاد ${result.eliminated.name}.`;
  } else {
    state.announcement = result.tied ? 'تعادلت الأصوات. بقي جميع الأحياء في المدينة.' : 'لم يحصل أي لاعب على صوت. بقي الجميع في المدينة.';
  }
  state.ballots = {};
  state.outcome={id:crypto.randomUUID(),kind:'vote',round:state.round,eliminated:result.eliminated?[{id:result.eliminated.id,name:result.eliminated.name}]:[],survived:!result.eliminated,tied:result.tied};
  if (!finishIfWon(state)) enter(state, 'verdict');
}

function sameStage(state: MafiaState, payload: Record<string, unknown>) {
  if (payload.phase !== state.phase || payload.round !== state.round) throw new Error('تغيّرت مرحلة اللعب. حدّث الغرفة وحاول مجددًا.');
}

function chooseTarget(state: MafiaState, input: unknown): CrimePlayer {
  const target = cast(state).find(p => p.id === input && p.alive);
  if (!target) throw new Error('اختر أحد اللاعبين الموجودين في الجولة.');
  return target;
}

export function actMafia(original: MafiaState, who: RoomActor | null, action: string, input: unknown): MafiaState {
  if (!who) throw new Error('انضم إلى الغرفة أولًا.');
  const state = structuredClone(original);
  const payload = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string,unknown>;
  const isHost = who.host;
  const member = state.players.find(p => p.id === who.id);
  if (!isHost && !member) throw new Error('اللاعب غير موجود في هذه الغرفة.');
  const hostOnly = () => { if (!isHost) throw new Error('هذا الإجراء متاح للمقدّم فقط.'); };
  if (action === 'start') {
    hostOnly();
    if (state.phase !== 'lobby') throw new Error('بدأت هذه الجولة بالفعل.');
    if (state.players.length < 5 || state.players.length > 16) throw new Error('تحتاجون من ٥ إلى ١٦ لاعبًا بالإضافة إلى المقدّم.');
    const roles = shuffledRoles(state.players, state.options);
    state.roles = Object.fromEntries(state.players.map((p, i) => [p.id, roles[i]]));
    state.round = 1;
    enter(state, 'reveal');
    return state;
  }
  sameStage(state, payload);
  if (action === 'restart'||action==='playAgain') {
    hostOnly();
    if (state.phase !== 'finished') throw new Error('تنتهي القضية الحالية قبل إعادة توزيع الأدوار.');
    const reset:MafiaState={ ...state, phase: 'lobby', round: 0, deadline: null, roles: {}, eliminated: [], acknowledged: [],
      nightActions: {}, ballots: {}, investigations: {}, announcement: '', lastCounts: {}, winner: null, outcome:null };
    return action==='playAgain'?actMafia(reset,who,'start',{}):reset;
  }
  if (action === 'extend') {
    hostOnly();
    if (!state.deadline) throw new Error('لا يوجد مؤقت في هذه المرحلة.');
    state.deadline = Math.min(Date.now() + 600_000, Math.max(Date.now(), state.deadline) + 30_000);
    return state;
  }
  if (action === 'advance') {
    hostOnly();
    if (!canAdvance(state, Date.now())) throw new Error('انتظر اختيارات اللاعبين أو انتهاء وقت المرحلة.');
    if (state.phase === 'reveal') enter(state, 'night');
    else if (state.phase === 'night') resolveNight(state);
    else if (state.phase === 'discussion') enter(state, 'vote');
    else if (state.phase === 'vote') resolveBallots(state);
    else if (state.phase === 'verdict') {
      state.round++;
      state.nightActions = {}; state.ballots = {}; state.lastCounts = {}; state.announcement = ''; state.outcome=null;
      enter(state, 'night');
    }
    return state;
  }
  if (isHost || !member || state.eliminated.includes(member.id)) throw new Error('الإجراء للاعب حي فقط.');
  if (state.deadline && Date.now() >= state.deadline) throw new Error('انتهى وقت هذه المرحلة.');
  const id = member.id;
  if (action === 'acknowledge' && state.phase === 'reveal') {
    if (!state.acknowledged.includes(id)) state.acknowledged.push(id);
    if(completion(state).completed===completion(state).expected)enter(state,'night');
    return state;
  }
  if (action === 'night' && state.phase === 'night') {
    const role = state.roles[id];
    if (!['mafia', 'doctor', 'detective'].includes(role)) throw new Error('ليس لدورك اختيار ليلي.');
    if (Object.hasOwn(state.nightActions, id)) throw new Error('تم تسجيل اختيارك لهذه الليلة.');
    const target = chooseTarget(state, payload.target);
    if (role === 'mafia' && target.role === 'mafia') throw new Error('اختر هدفًا خارج فريق المافيا.');
    if (role === 'detective' && target.id === id) throw new Error('اختر لاعبًا آخر للتحقيق معه.');
    state.nightActions[id] = target.id;
    if (role === 'detective') {
      const finding = { round: state.round, name: target.name, mafia: target.role === 'mafia',targetId:target.id,id:crypto.randomUUID() };
      state.investigations[id] = [...(state.investigations[id] || []), finding].slice(-24);
    }
    if(completion(state).completed===completion(state).expected)resolveNight(state);
    return state;
  }
  if (action === 'vote' && state.phase === 'vote') {
    if (Object.hasOwn(state.ballots, id)) throw new Error('سُجّل صوتك في هذه الجولة.');
    state.ballots[id] = payload.target === null ? null : chooseTarget(state, payload.target).id;
    if(completion(state).completed===completion(state).expected)resolveBallots(state);
    return state;
  }
  throw new Error('الإجراء غير متاح في هذه المرحلة.');
}

// The host may project this same response to a TV. Only the authenticated player
// receives their card, allies and investigation history. Ballots never leave storage.
export function viewMafia(state: MafiaState, who: RoomActor): MafiaProjection {
  const player = who.host ? null : state.players.find(p => p.id === who.id);
  if (!who.host && !player) throw new Error('انضم إلى الغرفة لعرض اللعبة.');
  const actorId = player?.id;
  const role = actorId ? state.roles[actorId] || null : null;
  const submitted = actorId ? state.phase === 'reveal' ? state.acknowledged.includes(actorId)
    : state.phase === 'night' ? Object.hasOwn(state.nightActions, actorId)
    : state.phase === 'vote' && Object.hasOwn(state.ballots, actorId) : false;
  const progress = who.host || state.phase === 'vote' || state.phase === 'reveal' ? completion(state) : {completed:0,expected:0};
  return {
    title: state.title, phase: state.phase, round: state.round, options: { ...state.options },
    deadline: state.deadline, announcement: state.announcement, winner: state.winner,
    ...progress, canAdvance: who.host && canAdvance(state, Date.now()),
    counts: state.phase === 'verdict' || state.phase === 'finished' ? { ...state.lastCounts } : {},
    outcome:state.outcome?structuredClone(state.outcome):null,
    players: state.players.map(p => ({ id: p.id, name: p.name, alive: !state.eliminated.includes(p.id),
      ...(state.phase === 'finished' ? {role: state.roles[p.id]} : {}) })),
    self: actorId ? { id: actorId, role, alive: !state.eliminated.includes(actorId), submitted,
      partners: role === 'mafia' ? state.players.filter(p => p.id !== actorId && state.roles[p.id] === 'mafia').map(p => p.id) : [],
      inquiries: role === 'detective' ? [...(state.investigations[actorId] || [])] : [],
      latestInquiry:role==='detective'?state.investigations[actorId]?.at(-1)??null:null,
    } : null,
  };
}
