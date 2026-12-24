import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Simulation } from '../src/sim/Simulation';
import * as P from '../src/storage/persistence';

const meta = (sim: Simulation, label = 'Test'): P.SessionMeta => {
  const n = sim.s.nations[sim.s.player];
  return { nationName: n.name, era: 'I', population: n.pop, gdp: n.gdp, inGameDate: String(sim.s.day), inGameDay: sim.s.day, savedAt: Date.now(), seed: sim.s.seed, nationCount: sim.s.nations.length, government: n.gov, label };
};
const sim = () => { const s = new Simulation({ seed: 77 }); s.s.nextCrisis = 1e9; for (let i = 0; i < 120; i++) s.step(); return s; };

beforeEach(() => { (globalThis as any).indexedDB = new IDBFactory(); P._resetForTests(); });

describe('persistence', () => {
  it('round-trips a session and resumes identically', async () => {
    const a = sim(); const id = P.newSessionId();
    await P.saveSession(id, a.serialize(), meta(a));
    const { json } = await P.loadSession(id);
    const b = Simulation.deserialize(json); b.s.nextCrisis = 1e9;
    for (let i = 0; i < 100; i++) { a.step(); b.step(); }
    expect(b.serialize()).toBe(a.serialize());
  });
  it('lists newest first and supports duplicate (fork) with branches, and delete', async () => {
    const a = sim();
    await P.saveSession('a', a.serialize(), { ...meta(a, 'old'), savedAt: 1000 });
    await P.saveSession('b', a.serialize(), { ...meta(a, 'new'), savedAt: 2000 });
    await P.saveBranches('a', [{ id: 1, label: 'x', day: 5, seed: 77, json: '{}' }]);
    expect((await P.listSessions()).map((s) => s.id)).toEqual(['b', 'a']);
    const copy = await P.duplicateSession('a');
    const all = await P.listSessions();
    expect(all.length).toBe(3);
    expect(all.find((s) => s.id === copy)!.meta.label).toContain('(fork)');
    expect((await P.loadBranches(copy)).length).toBe(1);
    await P.deleteSession('a');
    expect((await P.listSessions()).some((s) => s.id === 'a')).toBe(false);
    expect((await P.loadBranches('a')).length).toBe(0);
  });
  it('empty database lists nothing', async () => { expect(await P.listSessions()).toEqual([]); });
  it('reports corrupt, wrong-version and missing slots in plain language', async () => {
    const a = sim();
    await P.saveSession('bad', '{not json', meta(a));
    await P.saveSession('shape', JSON.stringify({ hello: 1 }), meta(a));
    await expect(P.loadSession('bad')).rejects.toMatchObject({ code: 'corrupt', message: 'Saved session could not be loaded. Start a new world or delete the corrupted slot.' });
    await expect(P.loadSession('shape')).rejects.toMatchObject({ code: 'corrupt' });
    await expect(P.loadSession('nope')).rejects.toMatchObject({ code: 'missing' });
    // wrong schema version written straight to the store
    const d: IDBDatabase = await new Promise((res) => { const r = indexedDB.open('worldsim', 1); r.onsuccess = () => res(r.result); });
    await new Promise<void>((res) => { const t = d.transaction('sessions', 'readwrite'); t.objectStore('sessions').put({ id: 'old', meta: meta(a), schemaVersion: 0, json: a.serialize() }); t.oncomplete = () => res(); });
    await expect(P.loadSession('old')).rejects.toMatchObject({ code: 'version' });
    const list = await P.listSessions();
    expect(list.find((s) => s.id === 'bad')!.corrupted).toBe(true);
    expect(list.find((s) => s.id === 'old')!.corrupted).toBe(true);
  });
  it('maps quota errors to a readable message', async () => {
    const a = sim();
    await P.saveSession('ok', a.serialize(), meta(a));
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); } as any;
    try { await expect(P.saveSession('big', a.serialize(), meta(a))).rejects.toMatchObject({ code: 'quota', message: expect.stringContaining('Storage is full') }); }
    finally { IDBObjectStore.prototype.put = orig; }
  });
  it('degrades gracefully when IndexedDB is unavailable', async () => {
    delete (globalThis as any).indexedDB; P._resetForTests();
    await expect(P.listSessions()).rejects.toMatchObject({ code: 'unavailable' });
    expect(await P.loadBranches('x')).toEqual([]);
  });
});

describe('preferences', () => {
  const store = new Map<string, string>();
  beforeEach(() => { store.clear(); (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }; });
  afterEach(() => { delete (globalThis as any).localStorage; });
  it('merges patches and survives corrupt values', () => {
    P.savePrefs({ activeSessionId: 'x', lens: 'gdp' }); P.savePrefs({ speed: 2, night: true });
    expect(P.loadPrefs()).toEqual({ activeSessionId: 'x', lens: 'gdp', speed: 2, night: true });
    P.clearActiveSession(); expect(P.loadPrefs().activeSessionId).toBeUndefined(); expect(P.loadPrefs().lens).toBe('gdp');
    store.set('ws.prefs', '{broken'); expect(P.loadPrefs()).toEqual({});
  });
  it('never throws when localStorage is blocked', () => {
    (globalThis as any).localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(() => P.savePrefs({ speed: 1 })).not.toThrow(); expect(P.loadPrefs()).toEqual({});
  });
});
