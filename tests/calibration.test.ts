import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/Simulation';
import { nationEra } from '../src/sim/eras';
import { START_YEAR } from '../src/sim/types';

/** Headless fast-forward: ~500 in-game years is about 90 minutes at 5x. Era-entry years must stay in a playable window. */
describe('pacing calibration', () => {
  const govs = ['merchantRepublic', 'feudalMonarchy', 'absoluteMonarchy', 'feudalMonarchy'] as const;
  it('most nations climb from 100 peasants to a metropolis in 360-540 years', () => {
    const reached: number[] = []; let total = 0;
    for (const seed of [1, 7, 99]) {
      const sim = new Simulation({ seed, nations: govs.map((gov) => ({ gov })) }); sim.quiet = true; const s = sim.s;
      const entry = s.nations.map(() => [0, 0, 0, 0, 0]); let prev = s.nations.map(() => 1);
      for (let d = 0; d < 360 * 560; d++) {
        s.nextCrisis = 1e12; sim.step();
        if (d % 30 === 0) s.nations.forEach((n, i) => { const e = nationEra(s, n); expect(e).toBeGreaterThanOrEqual(prev[i] - 1); prev[i] = e; if (!entry[i][e]) entry[i][e] = START_YEAR + Math.floor(d / 360); });
      }
      for (const e of entry) { total++; if (e[4]) reached.push(e[4] - START_YEAR); if (e[2]) expect(e[2] - START_YEAR).toBeGreaterThan(120); }
    }
    expect(reached.length / total).toBeGreaterThanOrEqual(0.7);
    const med = reached.sort((a, b) => a - b)[Math.floor(reached.length / 2)];
    console.log('Era IV reached by', reached.length, 'of', total, 'nations; median years', med);
    expect(med).toBeGreaterThan(330); expect(med).toBeLessThan(520);
  }, 120000);
});
