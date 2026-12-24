import { Simulation, type SimOptions } from '../src/sim/Simulation';
import { TECHS } from '../src/sim/tech';
import { stepUrban } from '../src/sim/urban';
import type { GovType } from '../src/sim/types';

export const MODERN: GovType[] = ['capitalism', 'socialDemocracy', 'communism', 'dictatorship'];
export const run = (sim: Simulation, days: number) => { sim.s.nextCrisis = 1e9; for (let i = 0; i < days; i++) sim.step(); };

/** Put a freshly generated world into a settled Era IV state so modern mechanics can be tested directly. */
export function mature(sim: Simulation, persons = 90000) {
  const s = sim.s;
  sim.quiet = true;
  for (const n of s.nations) { n.techs = TECHS.map((t) => t.id); n.reformed = true; n.baseWage = 0; }
  for (const r of s.regions) {
    const k = 0.5 + r.fertility;
    r.settled = true; r.pop = [persons * k * 0.65, persons * k * 0.28, persons * k * 0.07];
    r.roadTier = 4; r.industry = 1.5 + r.minerals * 3; r.build = 6;
  }
  sim.quiet = false;
  stepUrban(sim.ctx);
  for (let i = 0; i < 40; i++) sim.step();
  for (const n of s.nations) { n.treasury = n.gdp * 0.1; n.baseWage = 0; }
  for (let i = 0; i < 40; i++) sim.step();
  for (const n of s.nations) n.treasury = n.gdp * 0.1;
  s.nextCrisis = 1e9;
  return sim;
}
export const modernSim = (opts: SimOptions = {}) => mature(new Simulation({ nations: MODERN.map((gov) => ({ gov })), ...opts }));
