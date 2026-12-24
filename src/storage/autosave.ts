import type { Simulation } from '../sim/Simulation';
import { dateString } from '../sim/types';
import { ERA_NUMERAL, nationEra } from '../sim/eras';
import { saveSession, newSessionId, StorageError, type SessionMeta } from './persistence';

export const AUTOSAVE_DAYS = 30;

export function metaOf(sim: Simulation): SessionMeta {
  const s = sim.s, n = s.nations[s.player], era = ERA_NUMERAL[nationEra(s, n)];
  return { nationName: n.name, era, population: n.pop, gdp: n.gdp, inGameDate: dateString(s.day), inGameDay: s.day, savedAt: Date.now(), seed: s.seed, nationCount: s.nations.length, government: n.gov, label: `${n.name} · seed ${s.seed}` };
}

const idle = (fn: () => void) => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 50));

/** Saves one session: every N in-game days, on pause, on menu and on exit. Serialises on idle so frames are not dropped. */
export class Autosaver {
  id: string;
  lastDay: number;
  private pending = false;
  private writing: Promise<void> = Promise.resolve();
  error = '';
  constructor(private sim: Simulation, id: string | undefined, private onError: (message: string) => void = () => {}) {
    this.id = id ?? newSessionId();
    this.lastDay = sim.s.day;
  }
  /** Call every sim tick; cheap. */
  tick() { if (this.sim.s.day - this.lastDay >= AUTOSAVE_DAYS) this.request(); }
  /** Save soon, off the frame path. */
  request() { if (this.pending) return; this.pending = true; idle(() => { this.pending = false; void this.now(); }); }
  /** Save immediately (menu, pagehide). Resolves when the write finished or failed. */
  now(): Promise<void> {
    this.lastDay = this.sim.s.day;
    const json = this.sim.serialize(), meta = metaOf(this.sim);
    this.writing = this.writing.then(() => saveSession(this.id, json, meta)).then(
      () => { this.error = ''; },
      (e) => { this.error = e instanceof StorageError ? e.message : 'Could not save this session.'; this.onError(this.error); },
    );
    return this.writing;
  }
}
