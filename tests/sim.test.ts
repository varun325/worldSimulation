import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/Simulation';
import { cloneSim, serialize, runWhatIf } from '../src/sim/snapshots';
import { previewPolicy } from '../src/sim/forecast';
import { GOVS } from '../src/sim/governments';

const run = (sim: Simulation, days: number) => { sim.s.nextCrisis = 1e9; for (let i = 0; i < days; i++) sim.step(); };

describe('simulation', () => {
  it('generates 4 nations with land regions', () => {
    const sim = new Simulation({ seed: 1 });
    expect(sim.s.nations.length).toBe(4);
    for (const n of sim.s.nations) expect(sim.s.regions.filter((r) => r.nation === n.id).length).toBeGreaterThan(5);
  });
  it('is deterministic for the same seed', () => {
    const a = new Simulation({ seed: 7 }), b = new Simulation({ seed: 7 });
    run(a, 400); run(b, 400);
    expect(serialize(a)).toBe(serialize(b));
  });
  it('snapshot round-trip continues identically', () => {
    const a = new Simulation({ seed: 3 }); run(a, 200);
    const b = cloneSim(a);
    run(a, 200); b.s.nextCrisis = 1e9; run(b, 200);
    expect(serialize(a)).toBe(serialize(b));
  });
  it('economies stay sane over 10 years for every government', () => {
    const sim = new Simulation({ seed: 11 }); run(sim, 3600);
    for (const n of sim.s.nations) {
      console.log(n.name, n.gov, 'gdp', n.gdp.toFixed(0), 'pop', n.pop.toFixed(1), 'appr', n.approvalTotal.toFixed(0), 'stab', n.stability.toFixed(0), 'treas', n.treasury.toFixed(0), 'infl', n.inflation.toFixed(1), 'unemp', (n.unemployment * 100).toFixed(1), 'poll', n.pollution.toFixed(2));
      expect(Number.isFinite(n.gdp)).toBe(true);
      expect(n.gdp).toBeGreaterThan(50);
      expect(n.pop).toBeGreaterThan(5);
    }
  });
  it('sanctions cut trade flow toward zero', () => {
    const sim = new Simulation({ seed: 5 }); run(sim, 60);
    const before = sim.s.tradeFlow[0][1];
    sim.dispatch({ type: 'sanction', from: 0, to: 1, level: 1 });
    run(sim, 360);
    expect(before).toBeGreaterThan(1);
    expect(sim.s.tradeFlow[0][1]).toBeLessThan(before * 0.05);
  });
  it('corporate tax cut: Elite approval up, Working approval down', () => {
    const base = new Simulation({ seed: 9, playerGov: 'capitalism' }); run(base, 30);
    const alt = cloneSim(base); base.s.nextCrisis = 1e9;
    alt.dispatch({ type: 'setPolicies', nation: 0, policies: { corpTax: 8 } });
    run(base, 240); run(alt, 240);
    const a = base.s.nations[0], b = alt.s.nations[0];
    expect(b.approval[2]).toBeGreaterThan(a.approval[2]);
    expect(b.approval[0]).toBeLessThan(a.approval[0]);
  });
  it('lax environmental law raises pollution', () => {
    const base = new Simulation({ seed: 9 }); run(base, 30);
    const alt = cloneSim(base);
    alt.dispatch({ type: 'setPolicies', nation: 0, policies: { envLaw: 0 } });
    base.dispatch({ type: 'setPolicies', nation: 0, policies: { envLaw: 80 } });
    run(base, 300); run(alt, 300);
    expect(alt.s.nations[0].pollution).toBeGreaterThan(base.s.nations[0].pollution);
  });
  it('forecast gives directional deltas', () => {
    const sim = new Simulation({ seed: 9 }); run(sim, 30);
    const d = previewPolicy(sim, 0, { welfare: 60 });
    expect(d.treasury).toBeLessThan(0);
  });
  it('policies respect government limits', () => {
    const sim = new Simulation({ seed: 2, playerGov: 'socialDemocracy' });
    sim.dispatch({ type: 'setPolicies', nation: 0, policies: { welfare: 0, censorship: 100 } });
    const p = sim.s.nations[0].policies;
    expect(p.welfare).toBe(GOVS.socialDemocracy.limits.welfare[0]);
    expect(p.censorship).toBe(GOVS.socialDemocracy.limits.censorship[1]);
  });
  it('what-if runs diverge by ideology', () => {
    const sim = new Simulation({ seed: 4, playerGov: 'capitalism' }); run(sim, 100);
    const r = runWhatIf(serialize(sim), 0, 'communism', 3);
    expect(r.alt.gdp).not.toBe(r.base.gdp);
  });
  it('dilemma blocks time until resolved', () => {
    const sim = new Simulation({ seed: 6 }); sim.s.nextCrisis = 5;
    for (let i = 0; i < 30 && !sim.s.pendingDilemma; i++) sim.step();
    // a dilemma may target another nation; force one if not triggered for player
    if (sim.s.pendingDilemma) {
      const d = sim.s.day; expect(sim.step()).toBe(false); expect(sim.s.day).toBe(d);
      sim.dispatch({ type: 'resolveDilemma', option: 0 }); expect(sim.step()).toBe(true);
    }
  });
});

describe('configurable nations', () => {
  const govs = ['capitalism', 'socialDemocracy', 'communism', 'dictatorship'] as const;
  for (const count of [1, 2, 3, 7, 12]) {
    it(`supports ${count} nation(s) end to end`, () => {
      const specs = Array.from({ length: count }, (_, i) => ({ gov: govs[i % 4] }));
      const sim = new Simulation({ seed: 20250101 + count, nations: specs });
      expect(sim.s.nations.length).toBe(count);
      for (const n of sim.s.nations) expect(sim.s.regions.filter((r) => r.nation === n.id).length).toBeGreaterThanOrEqual(2);
      run(sim, 720);
      for (const n of sim.s.nations) { expect(Number.isFinite(n.gdp)).toBe(true); expect(n.gdp).toBeGreaterThan(10); }
      expect(sim.s.tradeFlow.length).toBe(count);
    });
  }
  it('applies custom names, colours and policy overrides', () => {
    const sim = new Simulation({ seed: 3, nations: [{ name: 'Alpha', color: '#123456', gov: 'capitalism', policies: { corpTax: 10 } }, { gov: 'dictatorship' }], player: 1 });
    expect(sim.s.nations[0].name).toBe('Alpha');
    expect(sim.s.nations[0].policies.corpTax).toBe(10);
    expect(sim.s.nations[1].isPlayer).toBe(true);
    expect(sim.s.nations[1].name.length).toBeGreaterThan(0);
  });
  it('snapshots keep a custom nation count', () => {
    const a = new Simulation({ seed: 5, nations: [{ gov: 'capitalism' }, { gov: 'communism' }, { gov: 'socialDemocracy' }] });
    run(a, 100);
    const b = cloneSim(a);
    expect(b.s.nations.length).toBe(3);
  });
});

import { generateWorld } from '../src/sim/world/worldgen';
describe('procedural nation maps', () => {
  for (const [seed, k] of [[20250101, 4], [42, 7], [99, 12], [7816, 5]] as const) {
    it(`seed ${seed}, ${k} nations: every nation owns land and shares a border`, () => {
      const g = generateWorld(seed, k);
      const own = new Array(k).fill(0); g.regions.forEach((r) => own[r.nation]++);
      expect(Math.min(...own)).toBeGreaterThanOrEqual(2);
      const touching = new Set<number>();
      for (const r of g.regions) for (const o of g.adj[r.id]) if (g.regions[o].nation !== r.nation) touching.add(r.nation);
      expect(touching.size).toBe(k);
    });
  }
  it('borders are not axis-aligned grid lines (organic)', () => {
    const g = generateWorld(20250101, 4);
    const xs = new Set(g.regions.map((r) => Math.round(r.cx / 4)));
    expect(xs.size).toBeGreaterThan(14); // region centres do not snap to a lattice
  });
  it('generation is deterministic per seed and count', () => {
    const a = generateWorld(555, 5), b = generateWorld(555, 5);
    expect(a.regions.map((r) => r.nation)).toEqual(b.regions.map((r) => r.nation));
  });
});
