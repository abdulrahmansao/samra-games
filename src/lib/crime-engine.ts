export type CrimeRole = 'mafia' | 'doctor' | 'detective' | 'citizen';
export interface CrimePlayer { id: string; name: string; role: CrimeRole; alive: boolean; }
export type CrimeWinner = 'citizens' | 'mafia' | null;
export function crimeWinner(players: CrimePlayer[]): CrimeWinner {
  const alive = players.filter(p => p.alive);
  const mafia = alive.filter(p => p.role === 'mafia').length;
  if (mafia === 0) return 'citizens';
  return mafia >= alive.length - mafia ? 'mafia' : null;
}
export function resolveCrimeNight(players: CrimePlayer[], target: string | null, protection: string | null): { players: CrimePlayer[]; casualty: CrimePlayer | null } {
  const victim = players.find(p => p.id === target && p.alive && p.role !== 'mafia');
  const casualty = victim && target !== protection ? victim : null;
  return { players: players.map(p => casualty?.id === p.id ? { ...p, alive: false } : p), casualty };
}
export function resolveCrimeVote(players: CrimePlayer[], votes: Record<string, string | null>): { players: CrimePlayer[]; eliminated: CrimePlayer | null; tied: boolean; counts: Record<string, number> } {
  const alive = players.filter(p => p.alive);
  const ids = new Set(alive.map(p => p.id));
  const counts: Record<string, number> = {};
  for (const voter of alive) {
    const target = votes[voter.id];
    if (target && ids.has(target)) counts[target] = (counts[target] || 0) + 1;
  }
  const highest = Math.max(0, ...Object.values(counts));
  const winners = alive.filter(p => highest > 0 && counts[p.id] === highest);
  const eliminated = winners.length === 1 ? winners[0] : null;
  return { players: players.map(p => eliminated?.id === p.id ? { ...p, alive: false } : p), eliminated, tied: winners.length > 1, counts };
}
