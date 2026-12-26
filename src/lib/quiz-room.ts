import type { AppData, Difficulty, GameConfig, Question } from './types';
import { BELL_COUNTDOWN_MS, type RoomActor, type RoomPlayer } from './room-types';
import {answerKey, answersMatch} from './answer-match';
import {QUIZ_POWER_IDS,availableQuizPowers,selectQuizPowers,type QuizPowerId} from './quiz-powers';
type Phase = 'lobby' | 'board' | 'prepared' | 'question' | 'steal' | 'result' | 'roundEnd' | 'finished';
type QuizMode = 'phone' | 'verbal' | 'buzzer' | 'bell';
export interface QuizRoomOptions {
    title: string;
    categoryIds: string[];
    values: number[];
    difficulty: Difficulty | 'mixed';
    timer: number;
    levelTimers: Record<Difficulty, number>;
    rounds: number;
    questionsPerRound: number;
    targetScore: number;
    mode: QuizMode;
    captainOnly: boolean;
    lockAnswer: boolean;
    showAnswers: boolean;
    wrongPenalty: boolean;
    stealRate: number;
    hintMode: 'fixed' | 'percent';
    hintCost: number;
    passLimit: number;
    tieRule: 'speed' | 'extra';
    enablePit: boolean;
    enableDouble: boolean;
    enableFriend: boolean;
    enableHint: boolean;
    enableEliminate: boolean;
    enablePass: boolean;
    enableSteal: boolean;
    enableReview: boolean;
    enableTime: boolean;
    powerLimit?:number;
    enableRetry?:boolean;enableBlock?:boolean;enableSilence?:boolean;
    enablePause?: boolean; // Earlier rooms may still have a paused clock.
    friendSeconds: number;
    allowTeamSwitch: boolean;
}

export interface TeamStats {
    correct: number;
    wrong: number;
    hints: number;
    passes: number;
    steals: number;
    responseMs: number;
    fastestCorrectMs: number|null;
}

export interface QuizTeam {
    id: string;
    name: string;
    color: string;
    score: number;
    stats: TeamStats;
    powers?:QuizPowerId[];
    used: {
        pit: boolean;
        double: boolean;
        friend: boolean;
        eliminate: boolean;
        extend: boolean;
        passes: number;
        hint: boolean;
        steal: boolean;
        review: boolean;
        retry?:boolean;block?:boolean;silence?:boolean;
    };
}

export interface QuizSeat {
    id: string;
    name: string;
    teamId: string | null;
    captain: boolean;
}

export interface QuizSlot {
    id: string;
    categoryId: string;
    category: string;
    value: number;
    level: Difficulty;
    status: 'open' | 'reserved' | 'used' | 'empty';
}

interface BankItem {
    id: string;
    categoryId: string;
    level: Difficulty;
    prompt: string;
    answer: string;
    options: string[];
    explanation: string;
    hint: string;
    charade: boolean;
    sourcePoints: number | null;
}

export interface QuizBellClaim {
    playerId: string;
    playerName: string;
    teamId: string;
    teamName: string;
    at: number;
    elapsedMs: number;
}

export interface QuizSubmission {
    correct?: boolean; // Absent on submissions saved before automatic marking.
    teamId: string;
    playerId: string;
    text: string;
    at: number;
    elapsedMs: number;
}

export interface QuizEvent {
    seq: number;
    at: number;
    round: number;
    text: string;
}

export interface QuizHistory {
    round: number;
    number: number;
    question: string;
    answer: string;
    explanation: string;
    teamId: string;
    winnerId: string | null;
    points: number;
    value: number;
    stolen: boolean;
    stealTeamId?: string;
    outcome: string;
    bellWinner?: QuizBellClaim;
    elapsedMs: number | null;
    submissions: QuizSubmission[];
}

export interface QuizActiveView {
    slotId: string;
    categoryId: string;
    category: string;
    value: number;
    level: Difficulty;
    originalTeam: string;
    answerTeam: string;
    prompt: string | null;
    options: string[];
    solution: string | null;
    explanation: string;
    hostSolution: string | null;
    hostExplanation: string;
    deadline: number | null;
    paused: boolean;
    remainingMs: number;
    charade: boolean;
    performerId: string | null;
    performanceWord: string | null;
    pitTarget: string | null;
    friendUntil: number | null;
    locked: boolean;
    judgedWrong: boolean;
    revealed: boolean;
    pit: boolean;
    doubled: boolean;
    hint: string;
    hintDeduction: number;
    removed: string[];
    transferTargets: string[];
    passed: boolean;
    stolen: boolean;
    buzzes: string[];
    grantedTo: string | null;
    submissions: QuizSubmission[];
    receivedTeamIds: string[];
    fastestTeamId?: string | null;
    bellWinner?: QuizBellClaim | null;
    bellOpensAt?: number;
    bellEligible?: boolean;
    canBuzz?: boolean;
    tieMisses: string[];
    blockedTeamId?:string|null;silencedPlayerId?:string|null;retryTeamId?:string|null;retryRemaining?:number;answerAllowed?:boolean;stealTargets?:string[];
    review: {
        teamId: string;
        reason: string;
        status: 'pending' | 'accepted' | 'rejected';
        decision: string;
    } | null;
}

export interface QuizRoomView {
    serverNow: number;
    title: string;
    phase: Phase;
    options: QuizRoomOptions;
    availablePowers?:QuizPowerId[];
    teams: QuizTeam[];
    players: QuizSeat[];
    self: QuizSeat | null;
    order: string[];
    turnTeamId: string;
    joinLocked: boolean;
    categories: {
        id: string;
        name: string;
        icon?: string;
        color?: string;
    }[];
    slots: QuizSlot[];
    round: number;
    number: number;
    roundAnswered: number;
    tieBreak: boolean;
    tiedTeamIds: string[];
    active: QuizActiveView | null;
    scores: QuizTeam[];
    history: QuizHistory[];
    log: QuizEvent[];
    winnerIds: string[];
    roundSummaries: {
        round: number;
        answered: number;
        scores: {
            teamId: string;
            score: number;
        }[];
    }[];
}

interface Active extends Omit<QuizActiveView, 'prompt' | 'solution' | 'options' | 'explanation' | 'hostSolution' | 'hostExplanation' | 'charade' | 'performerId' | 'performanceWord' | 'receivedTeamIds' | 'transferTargets'> {
    retryFirstText?:string;
    itemId: string;
    openedAt: number;
    attemptAt: number;
    discarded: string[];
    triedTeams: string[];
    attemptPauseMs: number;
    pauseBeganAt: number | null;
}

export interface QuizRoomState {
    game: 'quiz';
    title: string;
    phase: Phase;
    players: RoomPlayer[];
    maxPlayers: number;
    options: QuizRoomOptions;
    teams: QuizTeam[];
    assignments: Record<string, string>;
    captains: Record<string, string>;
    order: string[];
    turnTeamId: string;
    joinLocked: boolean;
    categories: {
        id: string;
        name: string;
        icon?: string;
        color?: string;
    }[];
    bank: BankItem[];
    slots: QuizSlot[];
    usedIds: string[];
    active: Active | null;
    round: number;
    index: number;
    startedAt: number;
    number: number;
    roundAnswered: number;
    tieBreak: boolean;
    tiedTeams: string[];
    history: QuizHistory[];
    log: QuizEvent[];
    winnerIds: string[];
    roundSummaries: QuizRoomView['roundSummaries'];
    initialOrder: string[];
}
const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
const COLORS = ['#7654cf', '#368a74', '#c4793c', '#467eb1', '#b55875', '#736240', '#50848c', '#875a9b'];
const fail = (message: string): never => { throw new Error(message); };
function int(raw: unknown, fallback: number, min: number, max: number): number {
    if (raw === undefined || raw === null)
        return fallback;
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < min || raw > max)
        fail('قيمة رقمية خارج النطاق المسموح.');
    return raw as number;
}

function flag(raw: unknown, fallback: boolean): boolean {
    if (raw === undefined)
        return fallback;
    if (typeof raw !== 'boolean')
        fail('إعداد غير صالح.');
    return raw as boolean;
}

function label(raw: unknown, max: number): string {
    return typeof raw === 'string' && raw.trim().length <= max ? raw.trim() : '';
}

function shuffled<T>(items: T[]): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

function choose<T>(items: T[]): T { return items[Math.floor(Math.random() * items.length)]; }
function normalized(s: string) { return s.normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase(); }
function newStats(): TeamStats { return { correct: 0, wrong: 0, hints: 0, passes: 0, steals: 0, responseMs: 0, fastestCorrectMs: null }; }
function newUses() { return { pit: false, double: false, friend: false, eliminate: false, extend: false, passes: 0, hint: false, steal: false, review: false, retry:false,block:false,silence:false }; }
// Older rooms predate explicit usage flags. Preserve assists already recorded during their match.
function usesFor(s: QuizRoomState, t: QuizTeam): QuizTeam['used'] {
    const used = t.used;
    return { ...used, extend: used.extend ?? false, hint: used.hint ?? t.stats.hints > 0,
        steal: used.steal ?? (t.stats.steals > 0 || s.log.some(e => e.text === 'فتح المضيف فرصة سرقة لفريق ' + t.name + '.')),
        review: used.review ?? s.log.some(e => e.text === 'طلب ' + t.name + ' مراجعة السؤال.') };
}
function makeTeams(raw: any): QuizTeam[] {
    const source = raw ?? [{ name: 'الفريق البنفسجي', color: COLORS[0] }, { name: 'الفريق الأخضر', color: COLORS[1] }];
    if (!Array.isArray(source) || source.length < 2 || source.length > 8)
        fail('اختر فريقين إلى ثمانية فرق.');
    const names = new Set<string>();
    return source.map((team: any, i: number) => {
        const name = label(team?.name, 32);
        if (!name || names.has(normalized(name)))
            fail('اكتب اسمًا مختلفًا لكل فريق.');
        names.add(normalized(name));
        const color = typeof team.color === 'string' && /^#[a-f\d]{6}$/i.test(team.color) ? team.color : COLORS[i];
        return { id: 't' + (i + 1), name, color, score: 0, stats: newStats(), used: newUses() };
    });
}

function validGoal(value:unknown):number {
    if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>100000)
        return fail('اختر هدفًا من ١ إلى ١٠٠٬٠٠٠ نقطة، أو صفرًا للعب المفتوح.');
    return value;
}
function roomOptions(config: GameConfig, input: any, platform: AppData): QuizRoomOptions {
    const admin = config.settings || {}, raw = input && typeof input === 'object' ? input : {};
    const mode = raw.mode ?? admin.mode ?? 'verbal';
    const defaultCategories=()=>{
        const eligible=mode==='bell'?new Set(platform.questions.filter(q=>q.game==='quiz'&&q.enabled&&q.format!=='charade').map(q=>q.categoryId)):null;
        return platform.categories.filter(c=>c.enabled&&(!eligible||eligible.has(c.id))).slice(0,int(admin.defaultCategoryCount,6,4,8)).map(c=>c.id);
    };
    const ids: string[] = Array.isArray(raw.categoryIds) ? raw.categoryIds : defaultCategories();
    if (ids.length < 4 || ids.length > 8 || new Set(ids).size !== ids.length || ids.some(id => !platform.categories.some(c => c.enabled && c.id === id)))
        fail('اختر من أربع إلى ثماني فئات متاحة ومختلفة.');
    const values = [200, 400, 600];
    const tieRule = admin.tieRule ?? 'speed';
    if (!['phone', 'verbal', 'buzzer', 'bell'].includes(mode) || !['speed', 'extra'].includes(tieRule))
        fail('راجع نمط اللعب وقاعدة التعادل.');

    const boardSize = ids.length * values.length * 2;
    const timer = int(admin.timer, 60, 5, 300);
    const levelTimers = { easy: timer, medium: timer, hard: timer };
    for (const level of LEVELS) levelTimers[level] = int(admin.levelTimers?.[level], timer, 5, 300);
    return {
        title: label(raw.title, 80) || config.title, categoryIds: ids, values, mode,
        difficulty: 'mixed', timer, levelTimers, rounds: int(admin.rounds, 1, 1, 10),
        questionsPerRound: Math.min(int(admin.questionsPerRound, boardSize, 1, 64), boardSize),
        targetScore: raw.targetScore === undefined ? int(admin.targetScore, 2000, 0, 100000) : validGoal(raw.targetScore), tieRule,
        captainOnly: mode === 'phone' || ((mode === 'buzzer' || mode === 'bell') && flag(raw.captainOnly, admin.captainOnly ?? true)),
        lockAnswer: flag(admin.lockAnswer, true), showAnswers: flag(admin.showAnswers, false),
        wrongPenalty: flag(admin.wrongPenalty, false), stealRate: admin.stealRate === 100 ? 100 : 50,
        enableHint: false, hintMode: 'fixed', hintCost: 0, passLimit: Math.min(1, int(admin.passLimit, 1, 0, 10)),
        enablePit: flag(admin.enablePit, true), enableDouble: flag(admin.enableDouble, true),
        enableFriend: flag(admin.enableFriend, true), friendSeconds: 60,
        enableEliminate: flag(admin.enableEliminate, true), enableReview: flag(admin.enableReview, true),
        enablePass: mode !== 'buzzer' && mode !== 'bell' && flag(admin.enablePass, true),
        enableSteal: mode !== 'buzzer' && mode !== 'bell' && flag(admin.enableSteal, true),
        powerLimit:int(admin.powerLimit,4,0,QUIZ_POWER_IDS.length),enableRetry:flag(admin.enableRetry,true),enableBlock:flag(admin.enableBlock,true),enableSilence:flag(admin.enableSilence,true),
        enableTime: flag(admin.enableTime, flag(admin.enablePause,true)), allowTeamSwitch: flag(admin.allowTeamSwitch, true),
    };
}

// Project existing authored multiple-choice items for play, without inserting aliases into the admin bank.
export function playableQuizQuestions(questions:Question[], categoryIds:readonly string[]):Question[] {
    const ids=new Set(categoryIds);
    const originals=questions.filter(q=>q.game==='quiz'&&ids.has(q.categoryId));
    const seen=new Set(originals.map(q=>normalized(q.question)));
    const usable=originals.filter(q=>q.enabled);
    const nativeCategories=new Set(usable.map(q=>q.categoryId));
    const counts=new Map<string,number>();
    const bucket=(q:Question)=>q.categoryId+'|'+q.difficulty;
    const validOptions=(q:Question)=>{
        const keys=q.options?.map(answerKey)??[];
        return keys.length===4 && new Set(keys).size===4 && keys.includes(answerKey(q.answer));
    };
    for(const q of usable)if(validOptions(q))counts.set(bucket(q),(counts.get(bucket(q))??0)+1);
    for(const q of shuffled(questions.filter(q=>q.game==='live'&&q.enabled&&nativeCategories.has(q.categoryId)))){
        const key=normalized(q.question), count=counts.get(bucket(q))??0;
        if(!key || count>=2 || seen.has(key) || !validOptions(q))continue;
        usable.push({...q,game:'quiz'});seen.add(key);counts.set(bucket(q),count+1);
    }
    return usable;
}

function prepareBank(options: QuizRoomOptions, data: AppData): BankItem[] {
    const seen = new Set<string>(), quota = new Map<string, number>(), bank: BankItem[] = [];
    const bucketLimit = options.targetScore === 0 ? 32 : Math.min(32, options.rounds * options.questionsPerRound + 6);
    const questions=options.mode==='bell'?data.questions.filter(q=>q.format!=='charade'):data.questions;
    for (const q of shuffled(playableQuizQuestions(questions,options.categoryIds))) {
        if (!q.enabled || q.game !== 'quiz' || !options.categoryIds.includes(q.categoryId) || (options.difficulty !== 'mixed' && options.difficulty !== q.difficulty))
            continue;
        const charade = (q as any).format === 'charade';
        const key = normalized(q.question) + (charade ? ':' + normalized(q.answer) : ''), bucket = q.categoryId + '-' + q.difficulty;
        if (!key || !q.answer.trim() || seen.has(key) || (quota.get(bucket) ?? 0) >= bucketLimit)
            continue;
        seen.add(key);
        quota.set(bucket, (quota.get(bucket) ?? 0) + 1);
        const choices = q.options?.map(x => x.trim()).filter(Boolean) ?? [];
        const optionsValid = choices.length >= 2 && choices.length <= 8 && new Set(choices.map(answerKey)).size === choices.length && choices.some(opt => answersMatch(opt,q.answer));
        bank.push({ id: q.id, categoryId: q.categoryId, level: q.difficulty, prompt: q.question, answer: q.answer,
            options: optionsValid ? shuffled(choices) : [], explanation: label((q as any).explanation, 1000), hint: label((q as any).hint, 240), charade, sourcePoints: typeof (q as any).points === 'number' ? (q as any).points : null });
    }
    for (const c of options.categoryIds){
        if(bank.some(q=>q.categoryId===c))continue;
        if(options.mode==='bell')fail('فئة «'+(data.categories.find(cat=>cat.id===c)?.name??c)+'» لا تحتوي على أسئلة مناسبة للجرس. اختر فئة بأسئلة مباشرة بدل بطاقات التمثيل.');
        fail('إحدى الفئات لا تحتوي على أسئلة متاحة بهذا المستوى. غيّر الفئة أو الصعوبة.');
    }

    return bank;
}

export function initializeTeamQuiz(config: GameConfig, input: any, platform: AppData): QuizRoomState {
    const options = roomOptions(config, input, platform), teams = makeTeams(input?.teams);
    const defaults=availableQuizPowers(options).slice(0,options.powerLimit??4);
    for(const t of teams)t.powers=[...defaults];
    const initialOrder = teams.map(t => t.id);
    const order = [...initialOrder];
    const s: QuizRoomState = { game: 'quiz', title: options.title, phase: 'lobby', players: [], maxPlayers: 60, options, teams, assignments: {}, captains: {}, order, initialOrder: [...order], turnTeamId: order[0],
        joinLocked: false, categories: platform.categories.filter(c => options.categoryIds.includes(c.id)).map(c => ({ id: c.id, name: c.name, icon:c.icon, color:c.color })),
        bank: prepareBank(options, platform), slots: [], usedIds: [], active: null, round: 1, index: 0, startedAt: 0, number: 0, roundAnswered: 0, tieBreak: false, tiedTeams: [],
        history: [], log: [], winnerIds: [], roundSummaries: [] };
    addLog(s, 'أُنشئت الجلسة.');
    return s;
}
export const quizCanJoin = (s: QuizRoomState) => s.phase === 'lobby' && s.options.mode!=='verbal' && !s.joinLocked;
function addLog(s: QuizRoomState, text: string) {
    s.log.push({ seq: (s.log.at(-1)?.seq ?? 0) + 1, at: Date.now(), round: s.round, text });
    // Bounded replay log; IDs keep increasing when old rows roll out.
    if (s.log.length > 650)
        s.log.splice(0, s.log.length - 650);
}

function team(s: QuizRoomState, id: unknown): QuizTeam { return s.teams.find(t => t.id === id) ?? fail('الفريق غير موجود.'); }
function item(s: QuizRoomState, id: string): BankItem { return s.bank.find(q => q.id === id) ?? fail('السؤال غير موجود.'); }
function captain(s: QuizRoomState, id: string): string | undefined {
    const assigned = s.players.filter(p => s.assignments[p.id] === id);
    return assigned.find(p => p.id === s.captains[id])?.id ?? assigned[0]?.id;
}

// Legacy rooms never had a loadout. Only powers that existed when they were saved remain usable.
function teamPowers(s:QuizRoomState,t:QuizTeam):QuizPowerId[]{
    const allowed=availableQuizPowers(s.options);
    if(t.powers===undefined)return allowed.filter(id=>id!=='retry'&&id!=='block'&&id!=='silence');
    return t.powers.filter(id=>allowed.includes(id));
}
function hasPower(s:QuizRoomState,t:QuizTeam,id:QuizPowerId){return teamPowers(s,t).includes(id);}
function mayContribute(s:QuizRoomState,a:Active,id:string,playerId?:string):boolean{
    if(a.blockedTeamId===id||s.tieBreak&&!s.tiedTeams.includes(id)||playerId&&a.silencedPlayerId===playerId)return false;
    if(s.options.mode==='verbal')return true;
    if(!a.silencedPlayerId||s.assignments[a.silencedPlayerId]!==id)return true;
    if(s.options.captainOnly||s.options.mode==='phone')return captain(s,id)!==a.silencedPlayerId;
    return s.players.some(p=>s.assignments[p.id]===id&&p.id!==a.silencedPlayerId);
}
function maySteal(s:QuizRoomState,a:Active,t:QuizTeam){
    return hasPower(s,t,'steal')&&!s.tieBreak&&!a.stolen&&!a.revealed&&!t.used.steal&&!a.triedTeams.includes(t.id)&&mayContribute(s,a,t.id);
}
function requireParticipation(s:QuizRoomState,actor:RoomActor,id:string){
    const a=s.active;
    if(a&&(s.phase==='question'||s.phase==='steal')&&!mayContribute(s,a,id,actor.host?undefined:actor.id))fail('هذا السؤال محجوب عن الفريق أو اللاعب المحدد.');
}
/** When only captains answer, pick a teammate to mime so the captain can still guess. */
function performer(s:QuizRoomState,teamId:string):string|null {
    if(s.options.mode!=='phone') return null;
    const leader = captain(s, teamId);
    return s.players.find(player => s.assignments[player.id] === teamId && player.id !== leader)?.id ?? null;
}

function roster(s: QuizRoomState): QuizSeat[] {
    return s.players.map(p => ({ id: p.id, name: p.name, teamId: s.assignments[p.id] ?? null, captain: !!s.assignments[p.id] && captain(s, s.assignments[p.id]) === p.id }));
}

function requireHost(actor: RoomActor) { if (!actor.host)
    fail('هذه الحركة للمضيف فقط.'); }
function requirePhase(s: QuizRoomState, ...phases: Phase[]) { if (!phases.includes(s.phase))
    fail('هذه الحركة غير متاحة في المرحلة الحالية.'); }
function requireTeam(s: QuizRoomState, actor: RoomActor, id: string) {
    requireParticipation(s,actor,id);
    if (actor.host)
        return;
    if (s.assignments[actor.id] !== id)
        fail('الدور للفريق الآخر.');
    if ((s.options.mode==='phone'||s.options.captainOnly) && captain(s, id) !== actor.id)
        fail('اختيار الفريق متاح لقائده فقط.');
}

// Public host decisions and private captain controls belong to different screens.
function requireController(s:QuizRoomState, actor:RoomActor, id:string){
    requireParticipation(s,actor,id);
    if (s.options.mode==='verbal') { requireHost(actor); return; }
    if (actor.host || captain(s,id)!==actor.id) fail('الاختيار من جوال قائد الفريق صاحب الدور.');
}
function available(s: QuizRoomState, slot: QuizSlot, except: string[] = []): BankItem[] {
    return s.bank.filter(q => q.categoryId === slot.categoryId && q.level === slot.level && (!q.charade || (!s.tieBreak && s.options.mode!=='bell')) && !s.usedIds.includes(q.id) && !except.includes(q.id));
}

function newBoard(s: QuizRoomState) {
    s.phase = 'board';
    s.active = null;
    s.slots = [];
    for (const c of s.categories)
        for (const [vi, value] of s.options.values.entries()) {
            const pool = s.bank.filter(q => q.categoryId === c.id && !s.usedIds.includes(q.id) && (!q.charade || (!s.tieBreak && s.options.mode!=='bell')));
            const matching = pool.filter(q => q.sourcePoints === value);
            const defaultLevel = LEVELS[Math.min(vi, 2)];
            const eligible = pool.some(q => q.level === defaultLevel) ? defaultLevel : pool[0]?.level ?? defaultLevel;
            for (let copy = 0; copy < 2; copy++) {
                const level = s.options.difficulty === 'mixed' ? (matching.length ? matching[copy % matching.length].level : eligible) : s.options.difficulty;
                const slot: QuizSlot = { id: c.id + '-' + vi + '-' + copy, categoryId: c.id, category: c.name, value, level, status: 'open' };
                if (!available(s, slot).length)
                    slot.status = 'empty';
                s.slots.push(slot);
            }
        }
}

function openSlots(s: QuizRoomState) { return s.slots.filter(slot => slot.status === 'open' && available(s, slot).length); }
function nextTeam(s: QuizRoomState, id: string) {
    const eligible = s.tieBreak ? s.order.filter(x => s.tiedTeams.includes(x)) : s.order;
    return eligible[(eligible.indexOf(id) + 1) % eligible.length] ?? s.order[0];
}

function fastest(t:QuizTeam) {
    return t.stats.fastestCorrectMs ?? (t.stats.correct ? t.stats.responseMs / t.stats.correct : Infinity);
}

function ranking(s: QuizRoomState) {
    return [...s.teams].sort((a, b) => b.score - a.score ||
        (s.options.tieRule==='speed' ? fastest(a)-fastest(b) : 0) || s.order.indexOf(a.id)-s.order.indexOf(b.id));
}
function reserve(s: QuizRoomState, id: unknown) {
    const options = openSlots(s);
    const slot = id ? options.find(x => x.id === id) : options.length ? choose(options) : undefined;
    if (!slot)
        fail('هذه الخلية غير متاحة للاختيار.');
    const candidates = available(s, slot!);
    const matched = candidates.filter(q => q.sourcePoints === slot!.value);
    const pool=matched.length?matched:candidates;
    // The two cells in each tier rotate between authored choice and oral questions where both exist.
    const preferChoices=slot!.id.endsWith('-0');
    const preferred=pool.filter(q=>(q.options.length===4)===preferChoices);
    const selected = choose(preferred.length?preferred:pool);
    slot!.status = 'reserved';
    s.index++;
    s.phase = 'prepared';
    s.active = { slotId: slot!.id, categoryId: slot!.categoryId, category: slot!.category, value: slot!.value, level: slot!.level,
        originalTeam: s.turnTeamId, answerTeam: s.turnTeamId, itemId: selected.id, openedAt: 0, attemptAt: 0, discarded: [], triedTeams: [], attemptPauseMs: 0, pauseBeganAt: null,
        deadline: null, paused: false, remainingMs: 0, friendUntil: null, locked: false, judgedWrong: false, revealed: false, pit: false, doubled: false,
        hint: '', hintDeduction: 0, removed: [], passed: false, stolen: false, buzzes: [], grantedTo: null, submissions: [], review: null, pitTarget: null, tieMisses: [] };
    addLog(s, 'حجز ' + team(s, s.turnTeamId).name + ' خلية ' + slot!.category + ' بقيمة ' + slot!.value + '.');
}

function beginAttempt(s: QuizRoomState, a: Active, id: string, now: number) {
    a.answerTeam = id;
    a.retryTeamId = null;
    a.retryRemaining = 0;
    delete a.retryFirstText;
    a.attemptAt = now;
    a.attemptPauseMs = 0;
    a.pauseBeganAt = null;
    a.deadline = now + s.options.levelTimers[a.level] * 1000;
    a.locked = false;
    a.judgedWrong = false;
    a.paused = false;
    a.friendUntil = null;
    a.remainingMs = 0;
    a.grantedTo = null;
    a.buzzes = [];
    if (s.options.mode === 'bell') {
        a.bellWinner = null;
        // Publish the prompt first, then open one shared server-timed eligibility gate.
        a.bellOpensAt = now + BELL_COUNTDOWN_MS;
        a.deadline += a.bellOpensAt - now;
    }
    if (!a.triedTeams.includes(id))
        a.triedTeams.push(id);
}

function openQuestion(s: QuizRoomState, now: number) {
    const a = s.active!;
    s.phase = 'question';
    s.startedAt = now;
    a.openedAt = now;
    s.usedIds.push(a.itemId);
    s.number++;
    beginAttempt(s, a, s.turnTeamId, now);
    addLog(s, 'بدأ السؤال ' + s.number + '.');
}

function expired(a: Active, now: number) { return !a.paused && a.deadline !== null && now >= a.deadline; }
function canAnswer(a: Active, now: number) {
    if (a.revealed || a.locked || a.judgedWrong)
        fail('أُغلق استقبال الإجابات.');
    if (a.paused)
        fail('المؤقت متوقف مؤقتًا.');
    if (expired(a, now))
        fail('انتهى وقت المحاولة.');
}

function eligibleForBell(s: QuizRoomState, a: Active, who: RoomActor, now: number) {
    if (s.options.mode !== 'bell' || s.phase !== 'question' || who.host || a.bellWinner || !a.deadline || now >= a.deadline ||
        a.paused || a.locked || a.revealed || a.judgedWrong || item(s,a.itemId).charade) return false;
    const teamId=s.assignments[who.id];
    return !!teamId && mayContribute(s,a,teamId,who.id) && (!s.options.captainOnly || captain(s,teamId)===who.id) &&
        (!s.tieBreak || s.tiedTeams.includes(teamId));
}

function attemptElapsed(a: Active, now: number) { return Math.max(0, now - a.attemptAt - a.attemptPauseMs + Math.max(0, (a.friendUntil ?? 0) - now)); }
function submissionFor(a: Active, id: string) { return a.submissions.find(sub => sub.teamId === id); }
function markWrong(s: QuizRoomState, a: Active) {
    if (a.judgedWrong)
        return;
    const t = team(s, a.answerTeam);
    t.stats.wrong++;
    if (s.options.wrongPenalty)
        t.score -= a.value;
    a.judgedWrong = true;
    a.locked = true;
    a.paused = false;
    a.pauseBeganAt = null;
    a.friendUntil = null;
    addLog(s, 'إجابة خاطئة لفريق ' + t.name + '.');
}

function finishItem(s: QuizRoomState, winner: QuizTeam | null, outcome: string, now: number, acceptedMs?:number) {
    const a = s.active!, q = item(s, a.itemId), slot = s.slots.find(x => x.id === a.slotId)!;
    const responses = winner ? a.submissions.filter(sub => sub.teamId === winner.id) : [];
    const matching = responses.filter(sub => answersMatch(sub.text,q.answer));
    const accepted = matching.length ? matching : responses;
    const ms = acceptedMs ?? (winner ? (accepted.length ? Math.min(...accepted.map(sub => sub.elapsedMs)) : attemptElapsed(a, now)) : null);
    let points = 0;
    if (winner) {
        const base = a.stolen ? a.value : Math.max(0, a.value - a.hintDeduction);
        points = Math.round(base * (a.stolen ? s.options.stealRate / 100 : 1) * (a.doubled && winner.id===a.originalTeam && !a.stolen ? 2 : 1));
        winner.score += points;
        winner.stats.correct++;
        winner.stats.responseMs += ms ?? 0;
        if(ms!==null) winner.stats.fastestCorrectMs=Math.min(winner.stats.fastestCorrectMs??Infinity,ms);
        if (a.stolen)
            winner.stats.steals++;
        if (a.pit && winner.id === a.originalTeam && !a.stolen) {
            const rival = team(s, a.pitTarget ?? nextTeam(s, a.originalTeam));
            rival.score -= points;
            addLog(s,'الحفرة: خُصمت '+points+' نقطة من '+rival.name+'.');
        }
    }
    a.locked = true;
    a.revealed = true;
    a.paused = false;
    a.friendUntil = null;
    a.pauseBeganAt = null;
    a.deadline = null;
    slot.status = 'used';
    s.phase = 'result';
    s.roundAnswered++;
    s.history.push({ round: s.round, number: s.number, question: q.prompt, answer: q.answer, explanation: q.explanation, teamId: a.originalTeam,
        winnerId: winner?.id ?? null, points, value: a.value, stolen: a.stolen,
        ...(a.stolen?{stealTeamId:a.answerTeam}:{}), outcome: a.stolen ? ('محاولة سرقة '+team(s,a.answerTeam).name+' · '+outcome) : outcome, ...(a.bellWinner?{bellWinner:{...a.bellWinner}}:{}), elapsedMs: ms, submissions: a.submissions.map(x => ({ ...x })) });
    if(a.pit || a.doubled){
        const effects=[a.pit?'الحفرة':'',a.doubled?'مضاعفة النقاط':''].filter(Boolean).join(' و');
        addLog(s,winner?.id===a.originalTeam&&!a.stolen?'فعّل '+team(s,a.originalTeam).name+' '+effects+'.':'لم تُطبّق '+effects+' لأن فريق الدور لم يكسب السؤال.');
    }
    addLog(s, winner ? 'حصل ' + winner.name + ' على ' + points + ' نقطة.' : outcome);
}

function awardAnswer(s:QuizRoomState, winner:QuizTeam, outcome:string, now:number, elapsedMs?:number) {
    finishItem(s,winner,outcome,now,elapsedMs);
    if(!s.tieBreak && s.options.targetScore>0 && winner.score>=s.options.targetScore) finishGame(s);
}

function rejectDirected(s:QuizRoomState, a:Active, id:string, now:number) {
    if(s.tieBreak && s.options.mode!=='bell'){
        if(!s.tiedTeams.includes(id)||a.tieMisses.includes(id))fail('لا يحق لهذا الفريق الإجابة عن السؤال الفاصل.');
        team(s,id).stats.wrong++;
        a.tieMisses.push(id);
        addLog(s,'لم تصحّ إجابة '+team(s,id).name+' في السؤال الفاصل.');
        if(s.tiedTeams.every(teamId=>a.tieMisses.includes(teamId)))
            finishItem(s,null,'تعادلت المحاولات في السؤال الفاصل.',now);
        return;
    }
    if(a.judgedWrong)fail('تم اعتماد هذه المحاولة. افتح سرقة أو تخطّ السؤال.');
    markWrong(s,a);
    const canSteal=s.teams.some(t=>maySteal(s,a,t));
    if(!canSteal)finishItem(s,null,'إجابة خاطئة',now);
}

function raceComplete(s:QuizRoomState,a:Active){
    return s.players.every(p=>{
        const id=s.assignments[p.id];
        const eligible=id && mayContribute(s,a,id,p.id) && (!s.tieBreak||s.tiedTeams.includes(id)) && (!s.options.captainOnly||captain(s,id)===p.id);
        return !eligible || a.submissions.some(sub=>sub.playerId===p.id && sub.correct!==undefined);
    });
}

function grade(s:QuizRoomState, a:Active, sub:QuizSubmission, now:number) {
    sub.correct=answersMatch(sub.text,item(s,a.itemId).answer);
    const t=team(s,sub.teamId),race=s.options.mode==='buzzer';
    if(sub.correct){
        const outcome=race?'أسرع إجابة صحيحة':s.options.mode==='bell'?'إجابة صحيحة للجرس · '+a.bellWinner?.playerName:'إجابة صحيحة';
        awardAnswer(s,t,outcome,now,sub.elapsedMs);
    }else if(race){
        t.stats.wrong++;
        // Each player may try once. A team's configured penalty is charged at most once per question.
        if(s.options.wrongPenalty&&!a.submissions.some(other=>other!==sub&&other.teamId===t.id&&other.correct===false))
            t.score-=a.value;
        if(raceComplete(s,a))finishItem(s,null,'لم تصل إجابة صحيحة من أي مشارك.',now);
    }else{
        if(!allowSecondGuess(s,a,sub.teamId,sub.text,now))rejectDirected(s,a,sub.teamId,now);
    }
}

function allowSecondGuess(s:QuizRoomState,a:Active,id:string,text:string,now:number){
    if(a.retryTeamId!==id||!a.retryRemaining||expired(a,now))return false;
    a.retryFirstText=text;a.retryRemaining=0;
    addLog(s,'لدى '+team(s,id).name+' محاولة ثانية خلال الوقت المتبقي.');
    return true;
}
function isSecondGuess(a:Active,id:string){
    return a.retryTeamId===id&&!!a.retryFirstText&&!a.judgedWrong&&!a.revealed;
}
function unmarked(s:QuizRoomState,a:Active){
    if(a.judgedWrong)return [];
    return a.submissions.filter(sub=>sub.correct===undefined &&
        mayContribute(s,a,sub.teamId,sub.playerId) && (s.options.mode==='buzzer'||s.tieBreak||sub.teamId===a.answerTeam) &&
        !(s.tieBreak&&a.tieMisses.includes(sub.teamId))).sort((left,right)=>left.at-right.at);
}

export function quizClockAt(s:QuizRoomState):number{
    const a=s.active;
    if(!a||s.phase!=='question'&&s.phase!=='steal')return 0;
    if(unmarked(s,a).length)return 1;
    return s.options.mode==='buzzer'&&!a.paused?a.deadline??0:0;
}

export function settleQuizClock(original:QuizRoomState, now=Date.now()):QuizRoomState{
    const at=quizClockAt(original);
    if(!at||at>now)return original;
    const s=structuredClone(original), a=s.active!;
    // Preserve accepted server arrival order for rounds which were mid-question on upgrade.
    for(const sub of unmarked(s,a)){
        grade(s,a,sub,now);
        if(s.phase==='result'||s.phase==='finished'||a.judgedWrong)return s;
    }
    if(s.options.mode==='buzzer'&&expired(a,now))finishItem(s,null,'انتهى الوقت دون إجابة صحيحة.',now);
    return s;
}

function recordRound(s: QuizRoomState) {
    if (s.roundSummaries.some(r => r.round === s.round))
        return;
    s.roundSummaries.push({ round: s.round, answered: s.roundAnswered, scores: s.teams.map(t => ({ teamId: t.id, score: t.score })) });
}

function finishGame(s: QuizRoomState, allowExtra = true) {
    recordRound(s);
    const ranks = ranking(s);
    const top = ranks.filter(t => t.score === ranks[0].score);
    let winners = top;
    if (top.length > 1 && s.options.tieRule === 'speed') {
        const best = Math.min(...top.map(fastest));
        winners = top.filter(t => fastest(t) === best);
    }
    if (winners.length > 1 && s.options.tieRule === 'extra' && allowExtra && s.bank.some(q => !q.charade && !s.usedIds.includes(q.id))) {
        s.tieBreak = true;
        s.tiedTeams = winners.map(t => t.id);
        s.turnTeamId = s.order.find(x => s.tiedTeams.includes(x))!;
        s.round++;
        s.roundAnswered = 0;
        newBoard(s);
        const opts = openSlots(s);
        if (opts.length) {
            reserve(s, choose(opts).id);
            addLog(s, 'سؤال فاصل للفرق المتعادلة.');
            return;
        }
    }
    s.phase = 'finished';
    s.active = null;
    s.winnerIds = winners.map(t => t.id);
    addLog(s, 'انتهت الجلسة.');
}

function endRound(s: QuizRoomState) {
    recordRound(s);
    s.phase = 'roundEnd';
    s.active = null;
    addLog(s, 'اكتملت الجولة ' + s.round + '.');
}

function proceed(s: QuizRoomState) {
    const a = s.active!;
    if (s.tieBreak || s.options.targetScore > 0 && s.teams.some(t => t.score >= s.options.targetScore)) {
        finishGame(s);
        return;
    }
    s.turnTeamId = nextTeam(s, a.originalTeam);
    s.active = null;
    if (s.roundAnswered >= s.options.questionsPerRound || !openSlots(s).length) {
        endRound(s);
        return;
    }
    s.phase = 'board';
}

function freshCandidate(s: QuizRoomState, a: Active): BankItem {
    const slot = s.slots.find(x => x.id === a.slotId)!;
    const pool = available(s, slot, [a.itemId, ...a.discarded]);
    if (!pool.length)
        fail('لا يوجد سؤال بديل في هذه الفئة والمستوى.');
    const match = pool.filter(q => q.sourcePoints === a.value);
    return choose(match.length ? match : pool);
}

function startRoom(s: QuizRoomState, now: number) {
    if (s.players.some(p => !s.assignments[p.id]))
        fail('انقل كل لاعب إلى فريق قبل تثبيت التوزيع.');
    if (s.options.mode !== 'verbal' && s.teams.some(t => !s.players.some(p => s.assignments[p.id] === t.id)))
        fail('يحتاج كل فريق إلى لاعب واحد على الأقل في هذا النمط.');
    s.joinLocked = true;
    s.startedAt = now;
    s.initialOrder = [...s.order];
    s.turnTeamId = s.order[0];
    newBoard(s);
    addLog(s, 'بدأت المنافسة وثُبّت توزيع الفرق.');
}

function restart(s: QuizRoomState) {
    s.phase = 'lobby';
    s.active = null;
    s.slots = [];
    s.usedIds = [];
    s.round = 1;
    s.number = 0;
    s.index++;
    s.roundAnswered = 0;
    s.tieBreak = false;
    s.tiedTeams = [];
    s.turnTeamId = s.order[0];
    s.joinLocked = false;
    s.history = [];
    s.roundSummaries = [];
    s.winnerIds = [];
    s.log = [];
    for (const t of s.teams) {
        t.score = 0;
        t.stats = newStats();
        t.used = newUses();
    }
    addLog(s, 'إعادة لعب بنفس الفرق.');
}

function requiredReason(raw: unknown) { return label(raw, 200) || fail('اكتب سببًا واضحًا لهذه الحركة.'); }
function closeUnfinished(s: QuizRoomState, now: number, reason: string) {
    if (s.active && (s.phase === 'question' || s.phase === 'steal'))
        finishItem(s, null, reason, now);
    if (s.active && s.phase === 'prepared') {
        const slot = s.slots.find(b => b.id === s.active!.slotId);
        if (slot)
            slot.status = 'used';
    }
}

export function actTeamQuiz(original: QuizRoomState, actor: RoomActor | null, action: string, payload: any = {}): QuizRoomState {
    if (!actor || !actor.host && !original.players.some(p => p.id === actor.id))
        fail('انضم إلى الغرفة أولًا.');
    const now=Date.now(), settled=settleQuizClock(original,now);
    // An in-flight action for a question already scored by this tick cannot affect the next stage.
    if(settled.phase!==original.phase && (settled.phase==='finished' || !actor?.host || !['setGoal','adjust','endRound','finish'].includes(action))) return settled;
    const who=actor as RoomActor, s=settled===original?structuredClone(original):settled;
    for (const t of s.teams) t.used = usesFor(s, t);
    const args = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    if(action==='selectPowers'){
        requirePhase(s,'lobby');
        const t=team(s,args.teamId);requireController(s,who,t.id);
        t.powers=selectQuizPowers(args.powers,availableQuizPowers(s.options),s.options.powerLimit??4);
        return s;
    }
    if (action === 'chooseTeam' || action === 'movePlayer') {
        requirePhase(s, 'lobby');
        const t = team(s, args.teamId);
        const id = action === 'movePlayer' ? args.playerId : who.id;
        if (action === 'movePlayer')
            requireHost(who);
        const p = s.players.find(player => player.id === id);
        if (!p)
            fail('اختر لاعبًا من الغرفة.');
        if (action === 'chooseTeam' && !s.options.allowTeamSwitch && s.assignments[id] && s.assignments[id] !== t.id)
            fail('تغيير الفريق متاح للمضيف.');
        s.assignments[id] = t.id;
        addLog(s, 'انضم ' + p!.name + ' إلى ' + t.name + '.');
        return s;
    }
    if (action === 'setCaptain') {
        requireHost(who);
        requirePhase(s, 'lobby');
        const t = team(s, args.teamId);
        if (!s.players.some(p => p.id === args.playerId && s.assignments[p.id] === t.id))
            fail('اختر قائدًا من أعضاء الفريق.');
        s.captains[t.id] = args.playerId;
        addLog(s, 'تم تعيين قائد ' + t.name + '.');
        return s;
    }
    if (action === 'lockJoin') {
        requireHost(who);
        requirePhase(s, 'lobby');
        s.joinLocked = flag(args.locked, true);
        addLog(s, s.joinLocked ? 'أُغلق الانضمام.' : 'أُعيد فتح الانضمام.');
        return s;
    }
    if (action === 'setOrder') {
        requireHost(who);
        requirePhase(s, 'lobby', 'board');
        const order = args.shuffle ? shuffled(s.order) : args.order;
        if (!Array.isArray(order) || order.length !== s.teams.length || new Set(order).size !== order.length || order.some(x => !s.teams.some(t => t.id === x)))
            fail('رتّب جميع الفرق مرة واحدة.');
        s.order = [...order];
        s.turnTeamId = order[0];
        addLog(s, 'تغيّر ترتيب الفرق.');
        return s;
    }
    if (action === 'setFirst' || action === 'setTurn') {
        requireHost(who);
        requirePhase(s, ...(action === 'setFirst' ? ['lobby'] as Phase[] : ['board'] as Phase[]));
        const t = team(s, args.teamId);
        if (s.tieBreak && !s.tiedTeams.includes(t.id))
            fail('السؤال الفاصل للفرق المتعادلة فقط.');
        s.turnTeamId = t.id;
        if (action === 'setFirst') {
            const i = s.order.indexOf(t.id);
            s.order = [...s.order.slice(i), ...s.order.slice(0, i)];
        }
        addLog(s, 'الدور لفريق ' + t.name + '.');
        return s;
    }
    if (action === 'start') {
        requireHost(who);
        requirePhase(s, 'lobby');
        startRoom(s, now);
        return s;
    }
    if (action === 'replay') {
        requireHost(who);
        requirePhase(s, 'finished');
        restart(s);
        return s;
    }
    if (action === 'setGoal') {
        requireHost(who);
        if(s.phase==='finished')fail('انتهت الجلسة ولا يمكن تعديل هدفها.');
        const target=validGoal(args.targetScore);
        s.options.targetScore=target;
        addLog(s,target?'حدّد المضيف هدف الفوز عند '+target+' نقطة.':'اختار المضيف اللعب المفتوح دون هدف نقاط.');
        if(target>0 && s.teams.some(t=>t.score>=target)){
            closeUnfinished(s,now,'انتهى السؤال بعد بلوغ الهدف الجديد.');
            finishGame(s,false);
        }
        return s;
    }
    if (action === 'adjust') {
        requireHost(who);
        if (s.phase === 'finished' || s.phase === 'lobby')
            fail('التعديل متاح أثناء اللعب.');
        const t = team(s, args.teamId), delta = int(args.delta, 0, -100000, 100000), reason = requiredReason(args.reason);
        if (delta === 0)
            fail('حدّد مقدار الإضافة أو الخصم.');
        t.score += delta;
        addLog(s, 'تعديل نقاط ' + t.name + ' بمقدار ' + delta + ' (' + reason + ').');
        if (s.options.targetScore > 0 && t.score >= s.options.targetScore) {
            closeUnfinished(s, now, 'أُنهي السؤال بعد تعديل النقاط.');
            finishGame(s);
        }
        return s;
    }
    if (action === 'finish' || action === 'endRound') {
        requireHost(who);
        if (s.phase === 'finished' || s.phase === 'lobby')
            fail('الجلسة غير نشطة.');
        closeUnfinished(s, now, 'أنهى المضيف الجولة.');
        if (action === 'finish')
            finishGame(s, false);
        else
            endRound(s);
        return s;
    }
    if (action === 'nextRound') {
        requireHost(who);
        requirePhase(s, 'roundEnd');
        if ((s.options.targetScore>0 && s.round >= s.options.rounds) || s.tieBreak || !s.bank.some(q => !s.usedIds.includes(q.id))) {
            finishGame(s);
            return s;
        }
        s.round++;
        s.roundAnswered = 0;
        newBoard(s);
        addLog(s, 'بدأت الجولة ' + s.round + '.');
        return s;
    }
    if (action === 'reserve') {
        requirePhase(s, 'board');
        requireController(s, who, s.turnTeamId);
        reserve(s, args.slotId);
        return s;
    }
    if (action === 'next') {
        requireHost(who);
        requirePhase(s, 'result');
        if (s.active?.review?.status === 'pending')
            fail('احسم المراجعة قبل متابعة الجولة.');
        proceed(s);
        return s;
    }
    const a = s.active ?? fail('اختر خلية أولًا.');
    if (action === 'open') {
        requirePhase(s, 'prepared');
        requireController(s,who,a.originalTeam);
        openQuestion(s, now);
        return s;
    }
    if(action==='block'||action==='silence'){
        requirePhase(s,'prepared','question');
        requireController(s,who,a.originalTeam);
        const t=team(s,a.originalTeam);
        if(s.tieBreak||!hasPower(s,t,action)||t.used[action]||a.answerTeam!==t.id||a.bellWinner||a.submissions.length||a.triedTeams.length>1)fail('هذه البطاقة غير متاحة الآن.');
        if(s.phase==='question')canAnswer(a,now);
        if(action==='block'){
            const target=team(s,args.teamId);
            if(target.id===t.id||a.blockedTeamId||!mayContribute(s,a,target.id))fail('اختر فريقًا منافسًا مؤهلًا.');
            a.blockedTeamId=target.id;
        }else{
            const target=s.players.find(p=>p.id===args.playerId);
            const targetTeam=target&&s.assignments[target.id];
            if(!targetTeam||targetTeam===t.id||a.silencedPlayerId||!mayContribute(s,a,targetTeam))fail('اختر لاعبًا من فريق منافس.');
            a.silencedPlayerId=target!.id;
        }
        t.used[action]=true;
        return s;
    }
    if (action === 'double') {
        requirePhase(s, 'prepared');
        requireController(s, who, a.originalTeam);
        const t = team(s, a.originalTeam);
        if (s.tieBreak || !hasPower(s,t,'double') || t.used.double) fail('المضاعفة غير متاحة لهذا الفريق.');
        t.used.double = true;
        a.doubled = true;
        return s;
    }
    if (action === 'pit') {
        requirePhase(s, 'prepared');
        requireController(s, who, a.originalTeam);
        const t = team(s, a.originalTeam);
        if (s.tieBreak || !hasPower(s,t,'pit') || t.used.pit)
            fail('الحفرة غير متاحة لهذا الفريق.');
        const rival = team(s, args.teamId ?? nextTeam(s, t.id));
        if (rival.id === t.id)
            fail('اختر فريقًا منافسًا للحفرة.');
        t.used.pit = true;
        a.pit = true;
        a.pitTarget = rival.id;
        return s;
    }
    if (action === 'cancel') {
        requirePhase(s, 'prepared');
        requireController(s, who, a.originalTeam);
        if(s.tieBreak) fail('السؤال الفاصل مخصص للفرق المتعادلة.');
        s.slots.find(x => x.id === a.slotId)!.status = 'open';
        if (a.pit) team(s, a.originalTeam).used.pit = false;
        if (a.doubled) team(s, a.originalTeam).used.double = false;
        if(a.blockedTeamId)team(s,a.originalTeam).used.block=false;
        if(a.silencedPlayerId)team(s,a.originalTeam).used.silence=false;
        s.active = null;
        s.phase = 'board';
        s.index++;
        addLog(s, 'أُلغيت الخلية المحجوزة قبل فتحها.');
        if (!openSlots(s).length)
            endRound(s);
        return s;
    }
    if (action === 'review') {
        requirePhase(s, 'question', 'steal', 'result');
        if (!s.options.enableReview || a.review?.status === 'pending')
            fail('طلب المراجعة غير متاح.');
        const target = who.host ? a.answerTeam : s.assignments[who.id];
        const applicant = team(s, target);
        requireTeam(s, who, target);
        if (!hasPower(s,applicant,'review')||applicant.used.review) fail('استُخدمت مراجعة هذا الفريق في هذه الجلسة.');
        applicant.used.review = true;
        a.review = { teamId: target, reason: requiredReason(args.reason), status: 'pending', decision: '' };
        addLog(s, 'طلب ' + team(s, target).name + ' مراجعة السؤال.');
        return s;
    }
    if (action === 'resolveReview') {
        requirePhase(s, 'question', 'steal', 'result');
        requireHost(who);
        if (a.review?.status !== 'pending')
            fail('لا يوجد طلب مراجعة معلّق.');
        a.review!.status = args.accepted === true ? 'accepted' : 'rejected';
        a.review!.decision = requiredReason(args.reason);
        addLog(s, 'سجّل المضيف قرار المراجعة.');
        return s;
    }
    requirePhase(s, 'question', 'steal');
    const responder = team(s, a.answerTeam), q = item(s, a.itemId);
    function beforeSubmission() {
        if(s.options.mode==='bell' && !a.bellWinner)fail('انتظر حتى يسبق لاعب إلى الجرس.');

        if(s.tieBreak) fail('السؤال الفاصل بلا مساعدات لضمان فرص متساوية.');
        requireController(s,who,a.answerTeam);
        canAnswer(a, now);
        if (submissionFor(a, a.answerTeam))
            fail('استخدم المساعدة قبل إرسال الإجابة.');
        requireTeam(s, who, a.answerTeam);
    }
    if (action === 'bell') {
        if (!eligibleForBell(s,a,who,now))
            return fail(a.bellWinner?'سبقك '+a.bellWinner.playerName+' إلى الجرس.':'الجرس غير متاح لهذا المقعد الآن.');
        if(now<(a.bellOpensAt??a.openedAt))fail('انتظر انتهاء العد التنازلي للجرس.');
        const holder=team(s,s.assignments[who.id]), player=s.players.find(p=>p.id===who.id)!;
        // The room's revision-checked D1 write persists exactly one winning claim across devices.
        a.bellWinner={playerId:player.id,playerName:player.name,teamId:holder.id,teamName:holder.name,at:now,elapsedMs:Math.max(0,now-(a.bellOpensAt??a.openedAt))};
        a.answerTeam=holder.id;
        a.attemptAt=now;
        a.attemptPauseMs=0;
        a.deadline=now+s.options.levelTimers[a.level]*1000;
        addLog(s,'أول ضغطة للجرس من '+player.name+' · '+holder.name+'.');
        return s;
    }
    if (action === 'answer') {
        if(who.host && s.options.mode!=='verbal')fail('الإجابة الرقمية في هذا النمط من جوال المشارك.');
        if(!who.host && s.options.mode==='verbal')fail('يسجّل المضيف إجابات هذه الغرفة.');
        if(s.options.mode==='bell' && a.bellWinner?.playerId!==who.id)
            fail('حق الإجابة للاعب الذي سبق إلى الجرس.');
        canAnswer(a,now);
        const race=s.options.mode==='buzzer' && s.phase!=='steal';
        const id=who.host ? (args.teamId??a.answerTeam) : race||s.tieBreak?s.assignments[who.id]:a.answerTeam;
        if(!id || !race&&!s.tieBreak&&id!==a.answerTeam ||
            s.tieBreak&&(!s.tiedTeams.includes(id)||a.tieMisses.includes(id)))
            fail('هذه المحاولة للفريق المؤهّل فقط.');
        requireTeam(s,who,id);
        if(q.charade && (who.host || performer(s,a.answerTeam)===who.id))
            fail('الممثل يلمّح بصمت. سجّل التخمين شفهيًا أو أرسله من جوال الفريق.');
        const text=label(args.text,500);
        if(!text)fail('اكتب إجابة قصيرة.');
        if(q.options.length&&!q.options.includes(text) || id===a.answerTeam&&a.removed.includes(text))
            fail('اختر إجابة متاحة.');
        const previous=race ? a.submissions.some(sub=>sub.playerId===who.id) : !!submissionFor(a,id);
        if(previous&&!isSecondGuess(a,id))fail('ثُبتت الإجابة بالفعل.');
        if(isSecondGuess(a,id)&&answersMatch(text,a.retryFirstText!))fail('المحاولة الثانية تحتاج إلى إجابة مختلفة.');
        const sub={teamId:id,playerId:who.id,text,at:now,elapsedMs:attemptElapsed(a,now)};
        a.submissions.push(sub);
        addLog(s,'استُلمت إجابة '+team(s,id).name+'.');
        grade(s,a,sub,now);
        return s;
    }
    if(action==='retry'){
        beforeSubmission();
        if(!hasPower(s,responder,'retry')||responder.used.retry||a.retryTeamId)fail('بطاقة إجابتين غير متاحة.');
        responder.used.retry=true;a.retryTeamId=responder.id;a.retryRemaining=1;return s;
    }
    if (action === 'eliminate') {
        beforeSubmission();
        if (!hasPower(s,responder,'eliminate') || responder.used.eliminate || a.removed.length || q.options.length !== 4)
            fail('حذف خيارين غير متاح لهذا السؤال أو الفريق.');
        responder.used.eliminate = true;
        a.removed = shuffled(q.options.filter(x => !answersMatch(x,q.answer))).slice(0, 2);
        addLog(s, 'استخدم ' + responder.name + ' حذف خيارين.');
        return s;
    }
    if (action === 'friend') {
        beforeSubmission();
        if (!hasPower(s,responder,'friend') || responder.used.friend)
            fail('اتصال الصديق غير متاح.');
        responder.used.friend = true;
        a.friendUntil = now + 60000;
        a.deadline! += 60000;
        a.attemptPauseMs += 60000;
        addLog(s, 'بدأ ' + responder.name + ' استشارة الصديق لمدة ٦٠ ثانية.');
        return s;
    }
    if (action === 'extend') {
        if (s.options.mode==='bell' && !a.bellWinner) fail('انتظر تسجيل أول ضغطة.');

        const id = s.options.mode === 'buzzer' ? s.assignments[who.id] : a.answerTeam;
        if (!id || s.tieBreak) fail('التمديد متاح لفريق مشارك في السؤال الرئيسي فقط.');
        requireController(s, who, id);
        const t = team(s, id);
        canAnswer(a, now);
        if (!hasPower(s,t,'extend') || t.used.extend || submissionFor(a,id) || a.deadline===null || (a.friendUntil??0)>now)
            fail('لا يمكن تمديد هذه المحاولة. لكل فريق دقيقة إضافية واحدة في الجلسة.');
        t.used.extend = true;
        a.deadline = a.deadline! + 60_000;
        addLog(s, 'مدّد '+t.name+' وقت السؤال دقيقة إضافية.');
        return s;
    }
    if (action === 'resume') {
        requireHost(who);
        if (a.paused) {
            a.deadline = now + a.remainingMs;
            a.attemptPauseMs += Math.max(0, now - (a.pauseBeganAt ?? now));
            a.paused = false;
            a.pauseBeganAt = null;
            a.remainingMs = 0;
        }
        else if (a.friendUntil && a.friendUntil > now) {
            const left = a.friendUntil - now;
            a.deadline = (a.deadline ?? now) - left;
            a.attemptPauseMs -= left;
            a.friendUntil = null;
        }
        else
            fail('المؤقت يعمل.');
        addLog(s, 'استؤنف الوقت.');
        return s;
    }
    if (action === 'pass') {
        beforeSubmission();
        const target = team(s, args.teamId);
        if (s.options.mode==='buzzer' || !hasPower(s,responder,'pass') || !mayContribute(s,a,target.id) || responder.used.passes >= Math.min(1, s.options.passLimit) || target.id === responder.id || a.triedTeams.includes(target.id) || s.tieBreak && !s.tiedTeams.includes(target.id))
            fail('تمرير السؤال لهذا الفريق غير متاح.');
        responder.used.passes++;
        responder.stats.passes++;
        a.passed = true;
        a.doubled = false;
        a.hint = '';
        a.hintDeduction = 0;
        a.removed = [];
        beginAttempt(s, a, target.id, now);
        s.index++;
        addLog(s, 'مرّر ' + responder.name + ' السؤال إلى ' + target.name + '.');
        return s;
    }
    if (action === 'withdraw') {
        if(s.options.mode==='buzzer' || s.options.mode==='bell') fail('يستمر السؤال المفتوح للجميع.');
        beforeSubmission();
        a.locked = true;
        a.judgedWrong = true;
        a.paused = false;
        addLog(s, 'انسحب ' + responder.name + ' من المحاولة.');
        return s;
    }
    if (action === 'replace') {
        requireHost(who);
        requirePhase(s,'question');
        const reason = label(args.reason,200) || 'طلب المضيف استبدال السؤال.';
        const newItem = freshCandidate(s, a);
        if (a.revealed || a.judgedWrong)
            fail('لا يمكن تغيير سؤال بعد كشف حله أو اعتماد نتيجته.');
        const old = q;
        s.history.push({ round: s.round, number: s.number, question: old.prompt, answer: old.answer, explanation: old.explanation,
            teamId: a.originalTeam, winnerId: null, points: 0, value: a.value, stolen: a.stolen, outcome: 'تغيير السؤال: ' + reason, elapsedMs: null, submissions: [...a.submissions] });
        a.itemId = newItem.id;
        a.discarded.push(old.id);
        a.hint = '';
        a.hintDeduction = 0;
        a.removed = [];
        a.tieMisses=[];
        a.review = null;
        a.retryTeamId=null;a.retryRemaining=0;delete a.retryFirstText;
        a.blockedTeamId=null;a.silencedPlayerId=null;
        a.submissions = [];
        a.openedAt = now;
        a.triedTeams = [];
        s.startedAt = now;
        s.index++;
        s.usedIds.push(newItem.id);
        beginAttempt(s, a, s.options.mode==='bell'?a.originalTeam:a.answerTeam, now);
        addLog(s, 'تغيّر السؤال بعد فتحه (' + reason + ').');
        return s;
    }
    if (action === 'close') {
        requireHost(who);
        a.locked = true;
        addLog(s, 'أغلق المضيف الإجابات.');
        return s;
    }
    if (action === 'reveal') {
        requireHost(who);
        a.revealed = true;
        a.locked = true;
        addLog(s, 'كشف المضيف الحل وأغلق الإجابات.');
        return s;
    }
    if (action === 'steal') {
        requireHost(who);
        if(!args.teamId)fail('حدّد الفريق السارق قبل فتح المحاولة.');
        const target = team(s, args.teamId);
        if (!maySteal(s,a,target))
            fail('فرصة السرقة غير متاحة لهذا الفريق.');
        if (!a.judgedWrong && !expired(a, now))
            fail('تتاح السرقة بعد الخطأ أو الانسحاب أو انتهاء الوقت.');
        target.used.steal = true;
        a.stolen = true; // Preserve the declared powers for history; they apply only to the original team's win.
        a.hint = '';
        a.hintDeduction = 0;
        a.removed = [];
        s.phase = 'steal';
        s.index++;
        beginAttempt(s, a, target.id, now);
        addLog(s, 'فتح المضيف السرقة لفريق '+target.name+' مقابل '+Math.round(a.value*s.options.stealRate/100)+' نقطة من أصل '+a.value+'. لا تنتقل الحفرة أو المضاعفة.');
        return s;
    }
    if (action === 'skip') {
        requireHost(who);
        finishItem(s, null, label(args.reason, 200) || 'لم يحصل أي فريق على نقاط.', now);
        return s;
    }
    if (action === 'judge') {
        requireHost(who);
        if (typeof args.correct !== 'boolean')
            fail('حدّد نتيجة الإجابة.');
        if (a.review?.status === 'pending')
            fail('احسم طلب المراجعة أولًا.');
        const id = args.teamId ?? a.answerTeam;
        if(!mayContribute(s,a,id))fail('هذا الفريق غير مؤهّل للإجابة عن السؤال.');
        if(s.options.mode==='buzzer'){
            if(args.correct)fail('تُحتسب الإجابة الصحيحة تلقائيًا من جوال المشارك.');
            finishItem(s,null,'أغلق المضيف السؤال دون فائز.',now);
            return s;
        }
        if(s.options.mode==='bell'){
            const claim=a.bellWinner;
            if(!claim)return fail('لم يضغط أحد الجرس. انتظر أو أنهِ السؤال بلا نقاط.');
            if(id!==claim.teamId)return fail('هذه الإجابة لفريق صاحب الجرس فقط.');
        }
        if(!s.tieBreak && id!==a.answerTeam)fail('امنح فرصة الإجابة لهذا الفريق قبل التحكيم.');
        if(s.tieBreak&&(!s.tiedTeams.includes(id)||a.tieMisses.includes(id)))fail('اختر فريقًا مؤهّلًا في السؤال الفاصل.');
        if(a.judgedWrong)fail('تم اعتماد هذه المحاولة. افتح سرقة أو تخطّ السؤال.');
        if(a.retryTeamId===id){
            canAnswer(a,now);
            const text=label(args.text,500);
            if(!text)fail('سجّل نص الإجابة الشفهية لبطاقة إجابتين.');
            if(isSecondGuess(a,id)&&answersMatch(text,a.retryFirstText!))fail('المحاولة الثانية تحتاج إلى إجابة مختلفة.');
            a.submissions.push({teamId:id,playerId:who.id,text,correct:args.correct,elapsedMs:attemptElapsed(a,now),at:now});
            if(!args.correct&&allowSecondGuess(s,a,id,text,now))return s;
        }
        if(args.correct)awardAnswer(s,team(s,id),s.options.mode==='bell'?'إجابة صحيحة للجرس · '+a.bellWinner?.playerName:'إجابة شفهية صحيحة',now);
        else rejectDirected(s,a,id,now);
        return s;
    }
    return fail('حركة غير معروفة.');
}

function visibleSubmissions(rows: QuizSubmission[], who: RoomActor, teamId: string | null, showAll: boolean): QuizSubmission[] {
    return rows.filter(x => who.host || x.teamId === teamId || showAll).map(x => ({ ...x }));
}

function showsPlans(s: QuizRoomState, who: RoomActor, teamId: string) {
    if (s.phase === 'result' || s.phase === 'roundEnd' || s.phase === 'finished') return true;
    return s.options.mode === 'verbal' ? who.host : !who.host && captain(s, teamId) === who.id;
}

function mayAnswerNow(s:QuizRoomState,a:Active,who:RoomActor,self:QuizSeat|null,now:number){
    if(s.phase!=='question'&&s.phase!=='steal'||a.paused||a.locked||a.revealed||a.judgedWrong||expired(a,now))return false;
    const id=self?.teamId??a.answerTeam;
    if(!mayContribute(s,a,id,who.host?undefined:who.id)||a.tieMisses.includes(id))return false;
    if(who.host)return s.options.mode==='verbal';
    if(!self?.teamId||s.options.mode==='verbal'||s.options.captainOnly&&!self.captain)return false;
    if(s.options.mode==='bell'&&a.bellWinner?.playerId!==who.id)return false;
    if(s.options.mode==='buzzer')return !a.submissions.some(sub=>sub.playerId===who.id);
    if(!s.tieBreak&&id!==a.answerTeam||item(s,a.itemId).charade&&performer(s,a.answerTeam)===who.id)return false;
    return !submissionFor(a,id)||isSecondGuess(a,id);
}
function projectActive(s: QuizRoomState, who: RoomActor, self: QuizSeat | null): QuizActiveView | null {
    if (!s.active)
        return null;
    const a = s.active, opened = s.phase !== 'prepared', q = item(s, a.itemId), now = Date.now();
    const teamViewer = who.host || self?.teamId === a.answerTeam;
    const performerId = q.charade && opened ? performer(s, a.answerTeam) : null;
    const revealAnswer = opened && a.revealed;
    const hostOnly = who.host && opened;
    const privatePlans=showsPlans(s,who,a.originalTeam);
    const eligible=eligibleForBell(s,a,who,now);
    const broadcast=s.options.mode==='buzzer' && s.phase!=='steal';
    const personalLock=!!self&&(broadcast ? a.submissions.some(x=>x.playerId===self.id) : s.tieBreak&&!!self.teamId&&s.options.lockAnswer&&!!submissionFor(a,self.teamId));
    return {
        slotId: a.slotId, categoryId: a.categoryId, category: a.category, value: a.value, level: a.level,
        originalTeam: a.originalTeam, answerTeam: a.answerTeam, prompt: opened ? q.prompt : null,
        options: opened ? [...q.options] : [], solution: revealAnswer ? q.answer : null, explanation: revealAnswer ? q.explanation : '',
        hostSolution: hostOnly ? q.answer : null, hostExplanation: hostOnly ? q.explanation : '',
        charade: opened && q.charade, performerId, performanceWord: opened && q.charade && (who.host || who.id === performerId) ? q.answer : null,
        deadline: a.deadline, paused: a.paused, remainingMs: a.paused ? a.remainingMs : Math.max(0, (a.deadline ?? now) - now),
        friendUntil: a.friendUntil && a.friendUntil > now ? a.friendUntil : null, locked: a.locked || expired(a, now) || personalLock || Boolean(s.tieBreak && self?.teamId && a.tieMisses.includes(self.teamId)), judgedWrong: a.judgedWrong, revealed: a.revealed,
        pit: privatePlans&&a.pit, pitTarget:privatePlans?a.pitTarget:null, doubled:privatePlans&&a.doubled, hint:'', hintDeduction:0,
        removed: teamViewer || s.options.mode==='verbal' ? [...a.removed] : [],
        blockedTeamId:opened||privatePlans?a.blockedTeamId??null:null,silencedPlayerId:opened||privatePlans?a.silencedPlayerId??null:null,
        retryTeamId:a.retryTeamId??null,retryRemaining:a.retryRemaining??0,
        answerAllowed:mayAnswerNow(s,a,who,self,now),
        stealTargets:who.host&&opened&&(a.judgedWrong||expired(a,now))?s.teams.filter(t=>maySteal(s,a,t)).map(t=>t.id):[],
        transferTargets:opened?s.teams.filter(t=>!a.triedTeams.includes(t.id)&&mayContribute(s,a,t.id)).map(t=>t.id):[], passed: a.passed, stolen: a.stolen, buzzes: [...a.buzzes], grantedTo: a.grantedTo,
        submissions: broadcast&&!who.host&&!(s.options.showAnswers&&a.revealed)
          ? a.submissions.filter(sub=>sub.playerId===who.id).map(sub=>({...sub}))
          : visibleSubmissions(a.submissions, who, self?.teamId ?? null, s.options.showAnswers && a.revealed),
        ...(s.options.mode==='bell'?{
            bellWinner:a.bellWinner?{...a.bellWinner}:null,bellOpensAt:a.bellOpensAt??a.openedAt,
            bellEligible:eligible,canBuzz:eligible&&now>=(a.bellOpensAt??a.openedAt),
        }:{}),
        fastestTeamId: who.host&&broadcast?a.submissions.find(sub=>sub.correct)?.teamId??null:null,
        receivedTeamIds: [...new Set(a.submissions.map(sub => sub.teamId))], tieMisses:[...a.tieMisses],
        review: a.review && (who.host || self?.teamId === a.review.teamId) ? { ...a.review } : null,
    };
}

export function viewTeamQuiz(s: QuizRoomState, who: RoomActor): QuizRoomView {
    const players = roster(s), self = players.find(p => p.id === who.id) ?? null;
    if (!who.host && !self)
        fail('انضم إلى الجلسة أولًا.');
    const slots = s.slots.map(slot => ({ ...slot, status: slot.status === 'open' && !available(s, slot).length ? 'empty' as const : slot.status }));
    function publicTeam(t:QuizTeam):QuizTeam{
        const used=usesFor(s,t);
        if(!showsPlans(s,who,t.id)){used.pit=false;used.double=false;}
        const copy={...structuredClone(t),used};
        if(s.options.mode==='verbal'?who.host:!who.host&&captain(s,t.id)===who.id)copy.powers=teamPowers(s,t);
        else delete copy.powers;
        if(s.phase==='prepared'&&!showsPlans(s,who,t.id)){used.block=false;used.silence=false;}
        return copy;
    }
    // Old rooms may have logged private helpers in plain text during the preparation phase.
    const hidePrivateEvents = s.active && !showsPlans(s, who, s.active.originalTeam);
    const log = hidePrivateEvents
        ? s.log.filter(l => !l.text.includes('الحفرة قبل فتح') && !l.text.includes('قيمة السؤال.'))
        : s.log;
    return {
        serverNow: Date.now(), title: s.title, phase: s.phase, availablePowers:availableQuizPowers(s.options),options: {...structuredClone(s.options),powerLimit:s.options.powerLimit??4,friendSeconds:60,enableTime:s.options.enableTime??s.options.enablePause??true,enableHint:false, captainOnly:s.options.mode==='phone'||s.options.captainOnly}, teams:s.teams.map(publicTeam), players, self, order: [...s.order],
        turnTeamId: s.turnTeamId, joinLocked: s.joinLocked, categories: s.categories.map(c => ({ ...c })), slots,
        round: s.round, number: s.number, roundAnswered: s.roundAnswered, tieBreak: s.tieBreak, tiedTeamIds:[...s.tiedTeams], active: projectActive(s, who, self),
        scores: ranking(s).map(publicTeam), history: s.history.map(h => ({ ...h, submissions: visibleSubmissions(h.submissions, who, self?.teamId ?? null, s.options.showAnswers) })),
        log: log.map(l => ({ ...l })), winnerIds: [...s.winnerIds], roundSummaries: structuredClone(s.roundSummaries),
    };
}
