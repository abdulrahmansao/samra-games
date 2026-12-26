'use client';

import {currentGameTitle,upgradeSavedGameNames} from './game-names';

/** Each local snapshot belongs to one account, including pending offline changes. */
interface Snapshot {
  value: any;
  revision: number | null;
  dirty: boolean;
  mutationId: string;
}
interface RemoteSave { key: string; value: any; revision: number; updatedAt: string; }
interface Entry {
  owner: string | null;
  key: string;
  storageKey: string;
  snapshot: Snapshot;
  blocked: boolean;
  timer?: ReturnType<typeof setTimeout>;
  loading?: Promise<void>;
  writing?: Promise<void>;
  lastAttempt: number;
  failures: number;
  confirmed: boolean;
}

let accountId: string | null = null;
let legacyOwner = false;
const entries = new Map<string, Entry>();
const selected = new Map<string, string>();
const ROUND_SEPARATOR = '--round--';

export interface LocalGameSummary {
  key: string; game: string; title: string; finished: boolean; revision: number; updatedAt: string;
}

function scope() { return encodeURIComponent(accountId || 'guest'); }
function indexKey() { return 'samar-save-index-v1:' + scope(); }
function pointerKey(base: string) { return 'samar-save-selection-v1:' + scope() + ':' + base; }
function belongsTo(base: string, key: string) {
  return key === base || (key.startsWith(base + ROUND_SEPARATOR) && /^[0-9a-f]{32}$/.test(key.slice(base.length + ROUND_SEPARATOR.length)));
}
function physicalBase(key: string) { return key.replace(/--round--[0-9a-f]{32}$/, ''); }

export function listLocalGameSaves(): LocalGameSummary[] {
  try {
    const value = JSON.parse(localStorage.getItem(indexKey()) || '[]');
    return Array.isArray(value) ? value.filter(s => s && typeof s.key === 'string' && typeof s.updatedAt === 'string').slice(0,100).map(item=>({...item,title:currentGameTitle(item.game,item.title)})) : [];
  } catch { return []; }
}

export function pendingLocalGameSaves(): LocalGameSummary[] {
  return listLocalGameSaves().filter(item=>entryFor(item.key).snapshot.dirty);
}

function remember(entry: Entry, updatedAt = new Date().toISOString()) {
  if (!current(entry)) return;
  const items = listLocalGameSaves().filter(item => item.key !== entry.key);
  const value = entry.snapshot.value;
  if (value !== null) {
    const game = entry.key.split('-')[1];
    const labels: Record<string, string> = { letters:'حروف وألوف', quiz:'تحدّي سمرة', crime:'مافيا', live:'لمحة', jarimah:'لغز منتصف الليل' };
    const title = value?.sessionName || value?.options?.title || value?.title || (Array.isArray(value?.teams) && value.teams.join(' × ')) || labels[game] || 'جولة محفوظة';
    items.push({ key: entry.key, game, title: String(title).slice(0,100), finished: !!(value?.finished || value?.phase === 'over' || value?.phase === 'finished' || value?.winner != null), revision: entry.snapshot.revision ?? 0, updatedAt });
  }
  items.sort((left,right) => right.updatedAt.localeCompare(left.updatedAt));
  try { localStorage.setItem(indexKey(), JSON.stringify(items.slice(0,100))); } catch { /* Main snapshot has its own storage warning. */ }
}

function getSelection(base: string) {
  if (selected.has(base)) return selected.get(base)!;
  try {
    const stored = localStorage.getItem(pointerKey(base));
    if (stored && belongsTo(base, stored)) { selected.set(base, stored); return stored; }
  } catch { /* Memory selections remain available for this tab. */ }
  return null;
}

export function selectGameSave(base: string, physical: string): boolean {
  if (!belongsTo(base, physical)) return false;
  selected.set(base, physical);
  try { localStorage.setItem(pointerKey(base), physical); } catch { /* Works in memory. */ }
  return true;
}

export function releaseGameSave(base: string) {
  selected.delete(base);
  try { localStorage.removeItem(pointerKey(base)); } catch { /* Works in memory. */ }
}

/** Starting a new match allocates a distinct record. A replay never replaces its predecessor. */
export function beginGameSave(base: string): string {
  const physical = base + ROUND_SEPARATOR + mutationId();
  selectGameSave(base, physical);
  const entry = entryFor(physical);
  entry.confirmed = true;
  entry.snapshot.revision = 0;
  return physical;
}

function pendingDeletion(key: string) {
  const snapshot = entryFor(key).snapshot;
  return snapshot.dirty && snapshot.value === null;
}

async function chooseRound(base: string): Promise<string | null> {
  const existing = getSelection(base);
  if (existing) return existing;
  const owner = accountId;
  const local = listLocalGameSaves().filter(item => belongsTo(base,item.key));
  let preferred = local[0]?.key || base;
  if (owner) {
    try {
      const query = new URLSearchParams({ownerId:owner});
      const response = await fetch('/api/saves?' + query.toString(), { credentials:'same-origin', cache:'no-store' });
      if (accountId !== owner) return null;
      if (response.ok) {
        const result = await response.json() as { saves: LocalGameSummary[] };
        if (accountId !== owner) return null;
        const server = result.saves.filter(item => belongsTo(base,item.key) && !pendingDeletion(item.key));
        const localPending = local.filter(item => entryFor(item.key).snapshot.dirty);
        const candidates = [...localPending,...server].sort((l,r) => r.updatedAt.localeCompare(l.updatedAt));
        if (candidates[0]) preferred = candidates[0].key;
      }
    } catch { /* Use the locally indexed match while offline. */ }
  }
  if (accountId !== owner) return null;
  const chosen = getSelection(base) || preferred;
  selectGameSave(base, chosen);
  return chosen;
}

const announced = new Map<string, number>();
let hooksInstalled = false;

function notice(topic: string, message: string) {
  if (typeof window === 'undefined' || Date.now() - (announced.get(topic) || 0) < 60_000) return;
  announced.set(topic, Date.now());
  window.dispatchEvent(new CustomEvent('samar-save-notice', { detail: message }));
}

function persist(entry: Entry) {
  try {
    localStorage.setItem(entry.storageKey, JSON.stringify(entry.snapshot));
  } catch {
    notice('storage', 'مساحة الحفظ على الجهاز غير متاحة. سجّل الدخول واتصل بالإنترنت لحفظ الجولة.');
  }
}

function installHooks() {
  if (hooksInstalled || typeof window === 'undefined') return;
  hooksInstalled = true;
  window.addEventListener('online', () => { void flushGameSaves(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushGameSaves();
  });
}

function storageName(owner: string | null, key: string) {
  return 'samar-save-v2:' + encodeURIComponent(owner || 'guest') + ':' + key;
}

function mutationId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(16).padStart(8, '0')).join('');
}

function blank(): Snapshot {
  return { value: null, revision: null, dirty: false, mutationId: '' };
}

function entryFor(key: string): Entry {
  installHooks();
  const storageKey = storageName(accountId, key);
  const known = entries.get(storageKey);
  if (known) return known;
  let snapshot = blank();
  try {
    const text = localStorage.getItem(storageKey);
    if (text !== null) {
      const parsed = JSON.parse(text);
      if (parsed && 'value' in parsed && (parsed.revision === null || Number.isSafeInteger(parsed.revision))) snapshot = parsed;
    } else if (legacyOwner && accountId) {
      const old = localStorage.getItem(key);
      if (old) snapshot = { value: JSON.parse(old), revision: null, dirty: true, mutationId: mutationId() };
    }
  } catch { /* A corrupted local copy is replaced on the next successful cloud read. */ }
  const entry: Entry = { owner: accountId, key, storageKey, snapshot, blocked: false, confirmed: false, lastAttempt: 0, failures: 0 };
  entries.set(storageKey, entry);
  return entry;
}

function current(entry: Entry) {
  return entry.owner === accountId && entries.get(entry.storageKey) === entry;
}

export function setGameSaveAccount(id: string | null, allowLegacy = false) {
  const nextLegacy = Boolean(id && allowLegacy);
  if (accountId === id && legacyOwner === nextLegacy) return;
  for (const entry of entries.values()) {
    if (entry.timer) clearTimeout(entry.timer);
  }
  entries.clear();
  selected.clear();
  announced.clear();
  accountId = id;
  legacyOwner = nextLegacy;
}

export function getGameSaveAccount() { return accountId; }

function applyRemote(entry: Entry, remote: RemoteSave | null) {
  entry.snapshot = {
    value: remote?.value ?? null, revision: remote?.revision || 0, dirty: false, mutationId: '',
  };
  persist(entry);
  remember(entry, remote?.updatedAt);
}

function conflict(entry: Entry, remote: RemoteSave | null) {
  try {
    localStorage.setItem(entry.storageKey + ':recovery', JSON.stringify(entry.snapshot));
  } catch { /* Preserve the latest server copy even when the device has no free space. */ }
  entry.blocked = true;
  applyRemote(entry, remote);
  notice('conflict:' + entry.key, 'حُفظت نسخة أحدث من جهاز آخر. ارجع إلى الألعاب ثم استأنف الجولة لاستخدام أحدث نسخة.');
}

async function fetchRemote(entry: Entry) {
  const query = new URLSearchParams({ key: entry.key, ownerId: entry.owner! });
  const response = await fetch('/api/saves?' + query.toString(), { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error(String(response.status));
  const result = await response.json() as { save: RemoteSave | null };
  if (!current(entry)) return;
  const remote = result.save;
  const snapshot = entry.snapshot;
  const revision = remote?.revision || 0;
  entry.confirmed = true;
  if (!snapshot.dirty) { applyRemote(entry, remote); return; }
  if (snapshot.revision === revision || (snapshot.revision === null && !remote)) {
    snapshot.revision = revision;
    persist(entry);
  } else if (snapshot.value !== null && JSON.stringify(snapshot.value) === JSON.stringify(remote?.value)) {
    applyRemote(entry, remote);
  } else {
    conflict(entry, remote);
  }
}

async function hydrate(entry: Entry) {
  if (entry.loading) return entry.loading;
  entry.loading = fetchRemote(entry).finally(() => { entry.loading = undefined; });
  return entry.loading;
}

export async function loadGameSave(key: string): Promise<any | null> {
  const physical = physicalBase(key) === key ? await chooseRound(key) : key;
  if (!physical) return null;
  const entry = entryFor(physical);
  if (!entry.owner) return upgradeSavedGameNames(entry.key.split('-')[1],entry.snapshot.value);
  if (entry.writing) await entry.writing;
  entry.blocked = false;
  try {
    await hydrate(entry);
    if (!current(entry)) return null;
    if (entry.snapshot.dirty && !entry.blocked) schedule(entry);
  } catch {
    if (!current(entry)) return null;
    notice('offline', 'تعذّر الاتصال بحسابك. نستخدم نسخة هذا الجهاز حتى يعود الاتصال.');
  }
  return upgradeSavedGameNames(entry.key.split('-')[1],entry.snapshot.value);
}

function schedule(entry: Entry) {
  if (!entry.owner || !current(entry) || entry.blocked || entry.timer || entry.writing || !entry.snapshot.dirty) return;
  const interval = entry.failures ? Math.min(60_000, 4_000 * (2 ** Math.min(entry.failures - 1, 4))) : 1_250;
  const delay = Math.max(300, interval - (Date.now() - entry.lastAttempt));
  entry.timer = setTimeout(() => { entry.timer = undefined; void startWrite(entry); }, delay);
}

async function writeOnce(entry: Entry) {
  if (!entry.owner || !current(entry) || entry.blocked || !entry.snapshot.dirty) return;
  entry.lastAttempt = Date.now();
  try {
    if (entry.loading) await entry.loading;
    if (!entry.confirmed || entry.snapshot.revision === null) await hydrate(entry);
    if (!current(entry) || entry.blocked || !entry.snapshot.dirty) return;
    const sent = { ...entry.snapshot };
    const body = JSON.stringify({
      action: sent.value === null ? 'delete' : 'set', ownerId: entry.owner,
      key: entry.key, revision: sent.revision, mutationId: sent.mutationId, value: sent.value,
    });
    const response = await fetch('/api/saves', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body, keepalive: new Blob([body]).size < 60_000,
    });
    if (!current(entry)) return;
    if (response.status === 401 || response.status === 403) {
      entry.blocked = true;
      notice('identity', 'تغيّر تسجيل الدخول. احتفظنا بالجولة على هذا الجهاز لحسابها الأصلي.');
      return;
    }
    const result = await response.json() as { save?: RemoteSave | null; error?: string; code?: string };
    if (!current(entry)) return;
    if (response.status === 409 && result.code === 'save_limit') {
      entry.blocked = true;
      notice('archive-limit', 'جولتك محفوظة على هذا الجهاز. لديك ١٠٠ جولة في الحساب؛ احذف جولة قديمة من «جلساتي» لمزامنة جولة أخرى.');
      return;
    }
    if (response.status === 409) { conflict(entry, result.save ?? null); return; }
    if (!response.ok || !result.save) throw new Error(result.error || 'sync');
    entry.snapshot.revision = result.save.revision;
    if (entry.snapshot.mutationId === sent.mutationId) entry.snapshot.dirty = false;
    entry.failures = 0;
    persist(entry);
  } catch {
    if (!current(entry)) return;
    entry.failures++;
    notice('offline', 'الجولة محفوظة على هذا الجهاز. سنزامنها مع حسابك عند عودة الاتصال.');
  }
}

function startWrite(entry: Entry): Promise<void> {
  if (entry.writing) return entry.writing;
  entry.writing = writeOnce(entry).finally(() => {
    entry.writing = undefined;
    if (current(entry) && entry.snapshot.dirty && !entry.blocked) schedule(entry);
  });
  return entry.writing;
}

function enqueue(key: string, value: any) {
  const entry = entryFor(key);
  if (entry.blocked) return;
  entry.snapshot = {
    value, revision: entry.snapshot.revision, dirty: Boolean(entry.owner), mutationId: mutationId(),
  };
  persist(entry);
  remember(entry);
  schedule(entry);
}

function target(key: string) { return physicalBase(key) !== key ? key : getSelection(key) || key; }
export function writeGameSave(key: string, value: any) {
  const physical=target(key);
  const previousName=entryFor(physical).snapshot.value?.sessionName;
  enqueue(physical,previousName && value ? {...value,sessionName:previousName} : value);
}

export async function renameSavedRound(physical: string, name:string): Promise<boolean> {
  const entry=entryFor(physical);
  if (!name.trim() || name.trim().length>80) return false;
  if (entry.writing) await entry.writing;
  if (!current(entry)) return false;
  if (entry.owner) {
    try { await hydrate(entry); } catch { return false; }
  }
  if (!current(entry) || entry.blocked || !entry.snapshot.value) return false;
  enqueue(physical,{...entry.snapshot.value,sessionName:name.trim()});
  if (!entry.owner) return true;
  if(entry.timer){clearTimeout(entry.timer);entry.timer=undefined;}
  await startWrite(entry);
  return current(entry) && !entry.blocked && !entry.snapshot.dirty;
}

export async function removeSavedRound(physical: string): Promise<boolean> {
  const entry = entryFor(physical);
  if (entry.owner && !entry.confirmed && entry.snapshot.revision === null) {
    try { await hydrate(entry); } catch {
      notice('archive-delete', 'اتصل بالإنترنت لحذف هذه الجولة من حسابك.');
      return false;
    }
  }
  if (!current(entry)) return false;
  entry.blocked = false;
  const base = physicalBase(physical);
  if (getSelection(base) === physical) releaseGameSave(base);
  enqueue(physical, null);
  if (!entry.owner) return true;
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
  if (entry.writing) await entry.writing;
  if (entry.snapshot.dirty && !entry.blocked && current(entry)) await startWrite(entry);
  return !entry.blocked && !entry.snapshot.dirty;
}

export function deleteGameSave(key: string) { void removeSavedRound(target(key)); }

export async function flushGameSaves(): Promise<void> {
  const pending = Array.from(entries.values()).filter(entry =>
    current(entry) && entry.owner && !entry.blocked && entry.snapshot.dirty);
  await Promise.all(pending.map(async entry => {
    if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
    if (entry.writing) await entry.writing;
    if (!current(entry) || entry.blocked || !entry.snapshot.dirty) return;
    await startWrite(entry);
  }));
}
