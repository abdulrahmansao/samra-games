import type { RoomKind } from './room-types';

export const TRIAL_GAME_NAMES: Record<RoomKind, string> = {
  letters: 'حروف وألوف', quiz: 'تحدّي سمرة', crime: 'مافيا', live: 'لمحة',
  jarimah: 'لغز منتصف الليل', words: 'ولا كلمة', hive: 'خلية الحروف',
  salfa: 'برا السالفة', guess: 'تحدي الصور',
};
export const TRIAL_GAME_KINDS = Object.keys(TRIAL_GAME_NAMES) as RoomKind[];
export function trialMatchLimit(kind: RoomKind): number {
  return kind === 'crime' || kind === 'jarimah' ? 3 : 1;
}

/** Counts complete matches, never a question, a Mafia night, or a reconnect. */
export function startsNewTrialMatch(kind: RoomKind, before: {phase?: string; seriesId?: string}, after: {phase?: string; seriesId?: string}, action: string): boolean {
  if (!after.phase || after.phase === 'lobby' || after.phase === 'finished') return false;
  if (before.phase === 'lobby') return true;
  if (before.phase !== 'finished') return false;
  // Image duels belong to one configured series. The engine requires a lobby
  // restart before another series; legacy rooms retain their current series.
  if (kind === 'guess' && action === 'playAgain' && before.seriesId === after.seriesId) return false;
  return true;
}
