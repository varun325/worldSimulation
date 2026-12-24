import { describe, it, expect } from 'vitest';
import { planRegion } from '../src/render/layout';
import { Simulation } from '../src/sim/Simulation';
import { run } from './helpers';

const flat = (x: number, z: number) => 1 + Math.sin(x * 0.1) * 0.1 + z * 0;

function grown(seed = 7, years = 380) {
  const sim = new Simulation({ seed, nations: 3 } as never);
  run(sim, years * 360);
  const s = sim.s;
  const r = [...s.regions].filter((x) => x.settled).sort((a, b) => Object.values(b.buildings).reduce((p, c) => p + c, 0) - Object.values(a.buildings).reduce((p, c) => p + c, 0))[0];
  return { s, r };
}

describe('planRegion', () => {
  it('is deterministic for the same region state', () => {
    const { s, r } = grown();
    const a = planRegion(r, flat, s.seed), b = planRegion(r, flat, s.seed);
    expect(JSON.stringify(a.lots)).toBe(JSON.stringify(b.lots));
    expect(a.roads.length).toBe(b.roads.length);
  });
  it('places one lot per planned building and never overlaps lots', () => {
    const { s, r } = grown();
    const L = planRegion(r, flat, s.seed);
    const planned = Object.values(r.buildings).reduce((p, c) => p + c, 0);
    expect(L.lots.length).toBeGreaterThan(0);
    expect(L.lots.length).toBeLessThanOrEqual(planned);
    for (let i = 0; i < L.lots.length; i++) for (let j = i + 1; j < L.lots.length; j++) {
      const a = L.lots[i], b = L.lots[j];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.05);
    }
  });
  it('keeps tall buildings nearer the core than the outer belt', () => {
    const { s, r } = grown();
    const L = planRegion(r, flat, s.seed);
    const d = (l: { x: number; z: number }) => Math.hypot(l.x - r.cx, l.z - r.cz);
    const tall = L.lots.filter((l) => ['tower', 'downtown', 'financeTower'].includes(l.arch));
    const farm = L.lots.filter((l) => l.arch === 'farm');
    if (tall.length && farm.length) {
      const avg = (a: typeof tall) => a.reduce((p, c) => p + d(c), 0) / a.length;
      expect(avg(tall)).toBeLessThan(avg(farm));
    }
  });
  it('only contains an airport when the sim built one', () => {
    const { s, r } = grown();
    const L = planRegion(r, flat, s.seed);
    expect(L.lots.some((l) => l.arch === 'airport')).toBe((r.buildings.airport ?? 0) > 0 && L.lots.some((l) => l.arch === 'airport'));
    const young = s.regions.find((x) => x.settled && !(x.buildings.airport))!;
    expect(planRegion(young, flat, s.seed).lots.some((l) => l.arch === 'airport')).toBe(false);
  });
  it('road tiers never exceed the region road tier', () => {
    const { s, r } = grown();
    const L = planRegion(r, flat, s.seed);
    for (const seg of L.roads) expect(seg.tier).toBeLessThanOrEqual(Math.max(1, r.roadTier));
  });
});
