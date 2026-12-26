import { lettersAnswerSeconds, lettersReadingMs, letterWords, visibleLetterWords } from './letters-reveal';

export type BellTeam = 0 | 1;
type Miss = 'timeout' | 'wrong';

export interface LocalBellState {
  phase: 'open' | 'first' | 'other' | 'captured';
  team: BellTeam | null;
  /** Legacy saved field; choosing a letter no longer reserves its buzzer. */
  openingTeam?: BellTeam | null;
  deadline: number | null;
  readingUntil: number | null;
  answerSeconds: number;
  revealStartAt: number;
  frozenWords: number | null;
  totalWords: number | null;
  allWordsShown: boolean;
  lastMiss: Miss | null;
}

export function createLocalBell(revealStartAt: number, answerSeconds = 10): LocalBellState {
  return {
    phase: 'open', team: null, openingTeam:null, deadline: null, readingUntil: null,
    answerSeconds: lettersAnswerSeconds(answerSeconds), revealStartAt,
    frozenWords: null, totalWords: null, allWordsShown: false, lastMiss: null,
  };
}

function miss(state: LocalBellState, at: number, lastMiss: Miss): LocalBellState {
  if (state.phase === 'first') {
    const remaining = state.allWordsShown ? 0 : state.totalWords === null ? 1 : state.totalWords - (state.frozenWords ?? 0);
    const readingMs = lettersReadingMs(remaining);
    const startsAt = at + readingMs;
    return {
      ...state, openingTeam:null, phase: 'other', team: state.team === 0 ? 1 : 0, lastMiss,
      allWordsShown: true, frozenWords: state.totalWords ?? state.frozenWords,
      readingUntil: readingMs ? startsAt : null, deadline: startsAt + state.answerSeconds * 1000,
    };
  }
  return { ...state, openingTeam:null, phase: 'open', team: null, deadline: null, readingUntil: null, lastMiss };
}

export function settleLocalBell(state: LocalBellState, now: number): LocalBellState {
  let current = state;
  // Anchor both windows to their scheduled times when the tab resumes late.
  if (current.phase === 'first' && current.deadline !== null && now >= current.deadline) {
    current = miss(current, current.deadline, 'timeout');
  }
  if (current.phase === 'other') {
    if (current.deadline !== null && now >= current.deadline) return miss(current, current.deadline, 'timeout');
    if (current.readingUntil !== null && now >= current.readingUntil) return { ...current, readingUntil: null };
  }
  return current;
}

export function canRingLocalBell(state:LocalBellState,now:number,firstPressTimeLeft:number|null):boolean {
  return state.phase==='open' && now>=state.revealStartAt
    && (firstPressTimeLeft===null || firstPressTimeLeft>0 || state.frozenWords!==null);
}

export function ringLocalBell(state:LocalBellState,team:BellTeam,prompt:string,now:number,progressive=true,firstPressTimeLeft:number|null=null):LocalBellState {
  const current=settleLocalBell(state,now);
  if(!canRingLocalBell(current,now,firstPressTimeLeft))return current;
  const totalWords = letterWords(prompt).length;
  const frozenWords = !progressive || current.allWordsShown ? totalWords : visibleLetterWords(prompt, current.revealStartAt, now);
  return {
    ...current, phase: 'first', team, deadline: now + current.answerSeconds * 1000,
    readingUntil: null, totalWords, frozenWords, allWordsShown: frozenWords === totalWords, lastMiss: null,
  };
}

export function judgeLocalBell(state: LocalBellState, expectedTeam: BellTeam, correct: boolean, now: number): LocalBellState {
  const current = settleLocalBell(state, now);
  if ((current.phase !== 'first' && current.phase !== 'other') || current.team !== expectedTeam || current.readingUntil !== null) return current;
  return correct ? { ...current, phase: 'captured', deadline: null } : miss(current, now, 'wrong');
}

type SavedBellContext = { prompt?: string; progressive?: boolean; answerSeconds?: number };

export function readLocalBell(raw: unknown, now: number, options: SavedBellContext = {}): LocalBellState | null {
  if (!raw || typeof raw !== 'object') return null;
  const state = raw as Partial<LocalBellState>;
  if (!Number.isFinite(state.revealStartAt)
    || !(state.lastMiss === null || state.lastMiss === 'wrong' || state.lastMiss === 'timeout')
    || !(state.frozenWords === null || (typeof state.frozenWords === 'number' && Number.isSafeInteger(state.frozenWords) && state.frozenWords >= 0))) return null;
  const hasTeam = state.team === 0 || state.team === 1;
  switch (state.phase) {
    case 'open':
      if (state.team !== null || state.deadline !== null) return null;
      break;
    case 'first':
    case 'other':
      if (!hasTeam || !Number.isFinite(state.deadline) || state.frozenWords === null) return null;
      break;
    case 'captured':
      if (!hasTeam || state.deadline !== null || state.frozenWords === null) return null;
      break;
    default:
      return null;
  }

  // Older saves keep any exclusive deadline already in progress. An opponent who
  // already had the floor sees the full question immediately on upgrade.
  const totalWords = state.totalWords ?? (options.prompt ? letterWords(options.prompt).length : null);
  if (totalWords !== null && (!Number.isSafeInteger(totalWords) || totalWords < 0)) return null;
  const readingUntil = state.readingUntil ?? null;
  if (readingUntil !== null && (state.phase !== 'other' || !Number.isFinite(readingUntil) || readingUntil >= state.deadline!)) return null;
  const allWordsShown = state.allWordsShown === true || state.phase === 'other' ||
    (state.frozenWords !== null && (state.phase === 'open' || options.progressive === false || state.frozenWords === totalWords));
  return settleLocalBell({
    ...state as LocalBellState, openingTeam:null, totalWords, readingUntil, allWordsShown,
    frozenWords: allWordsShown ? totalWords ?? state.frozenWords : state.frozenWords,
    answerSeconds: lettersAnswerSeconds(state.answerSeconds ?? options.answerSeconds),
  }, now);
}

export function localBellPrompt(state: LocalBellState, fullPrompt: string, progressive: boolean, now: number) {
  const words = letterWords(fullPrompt);
  const count = progressive && !state.allWordsShown
    ? Math.min(words.length, state.frozenWords ?? visibleLetterWords(fullPrompt, state.revealStartAt, now))
    : words.length;
  const complete = count === words.length;
  return {
    prompt: complete ? fullPrompt : words.slice(0, count).join(' '),
    frozen: progressive && !complete && state.frozenWords !== null,
    complete,
    visibleWordCount: count,
    totalWords: words.length,
  };
}
