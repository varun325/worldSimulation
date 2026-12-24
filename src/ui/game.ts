import type { Simulation } from '../sim/Simulation';
import type { GameRenderer } from '../render/Renderer';
import type { Lens } from '../render/terrain';
import type { NewsItem, PolicyKey, Policies } from '../sim/types';
import type { Deltas } from '../sim/forecast';

export type Tab = 'policies' | 'government' | 'agents' | 'diplomacy' | 'tech' | 'branches';
export const SPEEDS = [0, 1, 2, 5];

/** Shared UI/controller state. UI modules read the sim through here and send commands back. */
export class Game {
  speed = 1;
  lastSpeed = 1;
  selected: number;
  lens: Lens = 'political';
  tab: Tab = 'policies';
  drawerOpen = true;
  cinema = false;
  night = false;
  pending: Partial<Policies> = {};
  preview: Deltas | null = null;
  highlightPolicy: PolicyKey | null = null;
  recentNews: NewsItem[] = [];
  listeners = new Set<() => void>();
  menuOpen = false;
  /** Assigned by the menu module; opens the Main Menu (pauses and autosaves first). */
  openMenu: () => void = () => {};
  constructor(public sim: Simulation, public gfx: GameRenderer) { this.selected = sim.s.player; }

  get s() { return this.sim.s; }
  get me() { return this.sim.s.nations[this.sim.s.player]; }
  changed() { this.listeners.forEach((l) => l()); }
  onChange(fn: () => void) { this.listeners.add(fn); }

  setSpeed(i: number) { this.speed = SPEEDS[i]; if (this.speed) this.lastSpeed = this.speed; this.changed(); }
  togglePause() { this.speed = this.speed ? 0 : this.lastSpeed || 1; this.changed(); }
  setLens(l: Lens) { this.lens = l; this.gfx.setLens(l); this.changed(); }
  selectNation(id: number, focus = true) {
    this.selected = id; this.gfx.setSelectedNation(id);
    if (focus && id >= 0) this.gfx.focusNation(id);
    this.changed();
  }
  openTab(t: Tab, policy?: PolicyKey) { this.tab = t; this.drawerOpen = true; this.highlightPolicy = policy ?? null; this.changed(); }
  focusRegion(id: number) { this.gfx.focusRegion(id); }
  toggleCinema() { this.cinema = !this.cinema; document.body.classList.toggle('cinema', this.cinema); this.changed(); }
  toggleNight() { this.night = !this.night; this.gfx.setDayNight(this.night); this.changed(); }
}
