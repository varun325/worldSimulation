import { Simulation } from './Simulation';
import { cloneSim, metricsOf, type Metrics } from './snapshots';
import type { Policies } from './types';

export type Deltas = Record<keyof Metrics, number> & { industry: number };

/** Short lookahead: how would metrics differ after `days` if these policies were applied now? */
export function previewPolicy(sim: Simulation, nation: number, pending: Partial<Policies>, days = 45): Deltas {
  const base = cloneSim(sim), alt = cloneSim(sim);
  base.s.nextCrisis = alt.s.nextCrisis = 1e9;
  alt.dispatch({ type: 'setPolicies', nation, policies: pending });
  for (let i = 0; i < days; i++) { base.step(); alt.step(); }
  const a = metricsOf(base, nation), b = metricsOf(alt, nation);
  const ind = (x: Simulation) => x.s.regions.filter((r) => r.nation === nation).reduce((t, r) => t + r.industry, 0);
  return {
    gdp: b.gdp - a.gdp, pop: b.pop - a.pop, approval: b.approval - a.approval, stability: b.stability - a.stability,
    pollution: b.pollution - a.pollution, treasury: b.treasury - a.treasury, unrest: b.unrest - a.unrest,
    industry: ind(alt) - ind(base),
  };
}
