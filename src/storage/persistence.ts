/**
 * Local-first persistence. Browser-only: imported by main.ts and the UI, never by src/sim.
 * IndexedDB holds full sessions and branch timelines; localStorage holds tiny preferences.
 */
export const SCHEMA_VERSION = 2;   // 2: persons-scale populations, urban state, 1450 calendar
const DB_NAME = 'worldsim', DB_VERSION = 1;
const PREFS_KEY = 'ws.prefs';
export const MAX_SLOTS = 20;

export interface SessionMeta {
  nationName: string; era: string; population: number; gdp: number;
  inGameDate: string; inGameDay: number; savedAt: number;
  seed: number; nationCount: number; government: string; label: string;
}
export interface SessionRecord { id: string; meta: SessionMeta; schemaVersion: number; json: string }
export interface SessionSummary { id: string; meta: SessionMeta; corrupted: boolean }
export interface BranchRecord { id: number; label: string; day: number; seed: number; json: string }

/** Error whose message is already written for the player. */
export class StorageError extends Error {
  constructor(message: string, public code: 'quota' | 'unavailable' | 'corrupt' | 'missing' | 'version') { super(message); }
}
const MSG = {
  quota: 'Storage is full. Delete a saved session to make room, then try again.',
  unavailable: 'Saving is unavailable in this browser. Your session will not be kept after you close this tab.',
  corrupt: 'Saved session could not be loaded. Start a new world or delete the corrupted slot.',
  missing: 'That saved session no longer exists.',
  version: 'This save was made by a different version of the game and cannot be opened.',
};
const fail = (code: keyof typeof MSG) => new StorageError(MSG[code], code);
const mapErr = (e: unknown): StorageError => {
  if (e instanceof StorageError) return e;
  const name = (e as { name?: string })?.name;
  return name === 'QuotaExceededError' ? fail('quota') : fail('unavailable');
};

let dbPromise: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(fail('unavailable'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('branches')) d.createObjectStore('branches', { keyPath: 'sessionId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(fail('unavailable'));
    req.onblocked = () => reject(fail('unavailable'));
  }).catch((e) => { dbPromise = null; throw mapErr(e); });
  dbPromise = p;
  return p;
}
/** Test hook: forget the cached connection (e.g. after swapping in a fresh fake database). */
export function _resetForTests() { dbPromise = null; }

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then((d) => new Promise<T | undefined>((resolve, reject) => {
    let out: T | undefined;
    try {
      const t = d.transaction(store, mode);
      const r = run(t.objectStore(store));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(mapErr(t.error));
      t.onabort = () => reject(mapErr(t.error));
    } catch (e) { reject(mapErr(e)); }
  }));
}

export const newSessionId = () => (globalThis.crypto?.randomUUID?.() ?? `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

export async function saveSession(id: string, json: string, meta: SessionMeta): Promise<void> {
  const rec: SessionRecord = { id, meta, schemaVersion: SCHEMA_VERSION, json };
  await tx('sessions', 'readwrite', (s) => { s.put(rec); });
}

/** Cheap structural check (no full parse) so the slot list can flag truncated or foreign data. */
const looksLikeSession = (j: unknown) =>
  typeof j === 'string' && j.length > 20 && j[0] === '{' && j[j.length - 1] === '}' && j.includes('"nations"') && j.includes('"regions"');

/** Every slot, newest first. Slots that fail a cheap sanity check are flagged instead of throwing. */
export async function listSessions(): Promise<SessionSummary[]> {
  const all = ((await tx<SessionRecord[]>('sessions', 'readonly', (s) => s.getAll())) ?? []) as Partial<SessionRecord>[];
  return all.map((r) => ({
    id: String(r.id),
    meta: r.meta as SessionMeta,
    corrupted: !r.meta || r.schemaVersion !== SCHEMA_VERSION || !looksLikeSession(r.json),
  })).sort((a, b) => (b.meta?.savedAt ?? 0) - (a.meta?.savedAt ?? 0));
}

/** Returns the raw JSON after validating schema and shape. Throws a StorageError with a player-readable message. */
export async function loadSession(id: string): Promise<{ json: string; meta: SessionMeta }> {
  const rec = (await tx<SessionRecord>('sessions', 'readonly', (s) => s.get(id))) as SessionRecord | undefined;
  if (!rec) throw fail('missing');
  if (rec.schemaVersion !== SCHEMA_VERSION) throw fail('version');
  try {
    const s = JSON.parse(rec.json);
    if (!s || !Array.isArray(s.nations) || !Array.isArray(s.regions) || !Array.isArray(s.adj) || typeof s.day !== 'number' || typeof s.seed !== 'number') throw new Error('shape');
  } catch { throw fail('corrupt'); }
  return { json: rec.json, meta: rec.meta };
}

export async function deleteSession(id: string): Promise<void> {
  await tx('sessions', 'readwrite', (s) => { s.delete(id); });
  await tx('branches', 'readwrite', (s) => { s.delete(id); });
}

/** Fork: copy a slot (and its branch timelines) under a new id. */
export async function duplicateSession(id: string): Promise<string> {
  const rec = (await tx<SessionRecord>('sessions', 'readonly', (s) => s.get(id))) as SessionRecord | undefined;
  if (!rec) throw fail('missing');
  const copyId = newSessionId();
  await saveSession(copyId, rec.json, { ...rec.meta, label: `${rec.meta.label} (fork)`, savedAt: Date.now() });
  const br = await loadBranches(id);
  if (br.length) await saveBranches(copyId, br);
  return copyId;
}

export async function saveBranches(sessionId: string, snapshots: BranchRecord[]): Promise<void> {
  await tx('branches', 'readwrite', (s) => { s.put({ sessionId, snapshots }); });
}
export async function loadBranches(sessionId: string): Promise<BranchRecord[]> {
  try {
    const r = (await tx<{ snapshots: BranchRecord[] }>('branches', 'readonly', (s) => s.get(sessionId))) as { snapshots: BranchRecord[] } | undefined;
    return r?.snapshots ?? [];
  } catch { return []; }
}

/* ---------------------------------------------------------------- preferences (localStorage) */
export interface Prefs { activeSessionId?: string; speed?: number; lens?: string; cinema?: boolean; night?: boolean; quality?: string }
export function loadPrefs(): Prefs {
  try { const v = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export function savePrefs(patch: Prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), ...patch })); } catch { /* private mode / quota: prefs are optional */ }
}
export function clearActiveSession() {
  try { const p = loadPrefs(); delete p.activeSessionId; localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
