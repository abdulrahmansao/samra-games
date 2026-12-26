import type {JarimahRole} from './jarimah-roles';

/** Versioned artwork so cached cards, public screens and guides use the same cast. */
export function jarimahPortraitUrl(role:JarimahRole):string {
  return role==='drunk'?'/jarimah/drunk.webp':`/jarimah/midnight-v1/${role}.webp`;
}
