'use client';
import {postJson} from './client-api';
import type {RecentRoom} from './room-client';

const guestHistoryKey = 'samar-rooms:guests';
function tokenKey(code: string) { return 'samar-seat:guests:'+code; }
function readGuestRooms(): RecentRoom[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(guestHistoryKey)||'[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((room): room is RecentRoom => !!room && typeof room === 'object'
      && /^\d{6}$/.test(room.code) && typeof room.title === 'string');
  } catch {return [];}
}

export function claimableGuestRooms(): RecentRoom[] {
  try {return readGuestRooms().filter(room => /^[0-9a-f]{64}$/.test(localStorage.getItem(tokenKey(room.code))||''));}
  catch {return [];}
}

export async function linkGuestRoom(code: string, ownerId: string) {
  const token = localStorage.getItem(tokenKey(code));
  if (!token) throw new Error('افتح ألعاب سمرة من المتصفح الذي انضممت منه كضيف.');
  const result = await postJson<{count:number;linkedRooms:string[]}>('/api/room-claim',{code,ownerId},{'X-Samar-Seat':token});
  try {
    localStorage.setItem(guestHistoryKey,JSON.stringify(readGuestRooms().filter(room=>room.code!==code)));
    localStorage.removeItem(tokenKey(code));
  } catch { /* Server ownership has already been committed; device cleanup is best-effort. */ }
  return result;
}
