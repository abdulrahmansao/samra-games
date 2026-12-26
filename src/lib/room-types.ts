export type RoomKind = 'crime' | 'live' | 'quiz' | 'jarimah' | 'words' | 'letters' | 'hive' | 'salfa' | 'guess';
export const BELL_COUNTDOWN_MS = 3000;
export function minimumHiveQuestions(teamCount:number){return 5*teamCount+1;}
export interface RoomPlayer { id: string; name: string; accountId?: string; }
export interface RoomActor { id: string; host: boolean; }
export interface RoomEnvelope {
  code: string;
  kind: RoomKind;
  host: boolean;
  playerId: string;
  revision: number;
  turnKey: string;
  pollTag?: string;
  updatedAt: string;
  view: any;
  readOnly?:boolean;
  introEnabled?:boolean;
  soundEnabled?:boolean;
  archiveOf?:string|null;
  archivedCode?:string;
}
export function normalizeRoomCode(value: string): string {
  return value.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}
