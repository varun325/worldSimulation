import { Simulation } from './Simulation';
import type { GovType, SimState } from './types';

export interface Snapshot { id: number; label: string; day: number; json: string }

export function serialize(sim: Simulation): string { return JSON.stringify(sim.s); }
export function deserialize(json: string): Simulation { const sim = new Simulation(JSON.parse(json) as SimState); return sim; }
export function cloneSim(sim: Simulation, quiet = true): Simulation { const c = deserialize(serialize(sim)); c.quiet = quiet; return c; }

export interface WhatIfResult {
  years: number; gov: GovType;
  base: Metrics; alt: Metrics;
}
export interface Metrics { gdp: number; pop: number; approval: number; stability: number; pollution: number; treasury: number; unrest: number }

export function metricsOf(sim: Simulation, nation: number): Metrics {
  const n = sim.s.nations[nation];
  return { gdp: n.gdp, pop: n.pop, approval: n.approvalTotal, stability: n.stability, pollution: n.pollution, treasury: n.treasury, unrest: n.unrest };
}

/** Fork the snapshot twice (same RNG state): a control and a variant with a different ideology, then run both forward. */
export function runWhatIf(json: string, nation: number, gov: GovType, years: number): WhatIfResult {
  const mk = () => { const sim = deserialize(json); sim.quiet = true; sim.s.nextCrisis = 1e9; sim.s.nations.forEach((n) => (n.lastGovChange = -9999)); return sim; };
  const base = mk(), alt = mk();
  if (alt.s.nations[nation].gov !== gov) alt.dispatch({ type: 'switchGov', nation, gov });
  const days = years * 360;
  for (let i = 0; i < days; i++) { base.step(); alt.step(); }
  return { years, gov, base: metricsOf(base, nation), alt: metricsOf(alt, nation) };
}
