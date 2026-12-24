import { Simulation } from '../src/sim/Simulation';
const govs = ['merchantRepublic', 'feudalMonarchy', 'absoluteMonarchy', 'feudalMonarchy'] as const;
const sim = new Simulation({ seed: 20250101, nations: govs.map((g) => ({ gov: g })) }); sim.quiet = true; const s = sim.s;
const fl = s.regions.find((r) => r.name === 'Central Flats')!;
for (let d = 0; d < 360 * 430; d++) { s.nextCrisis = 1e12; const before = fl.pop[0] + fl.pop[1] + fl.pop[2]; sim.step(); const after = fl.pop[0] + fl.pop[1] + fl.pop[2];
  if (d > 360 * 240 && (after - before < -2 || d % (360*10) === 0)) console.log(1450 + d / 360 | 0, 'day', d % 360, 'pop', before.toFixed(0), '->', after.toFixed(0), 'cap', fl.capacity.toFixed(0), 'rt', fl.roadTier, 'settled', fl.settled); }
