import { Simulation } from '../src/sim/Simulation';
import { demography, healthLevel } from '../src/sim/demography';
const govs = ['merchantRepublic', 'feudalMonarchy', 'absoluteMonarchy', 'feudalMonarchy'] as const;
const sim = new Simulation({ seed: 20250101, nations: govs.map((g) => ({ gov: g })) }); sim.quiet = true; const s = sim.s;
for (let y = 0; y < 420; y++) { for (let d = 0; d < 360; d++) { s.nextCrisis = 1e12; sim.step(); }
  if (y % 140 === 139) { const n = s.nations[1];
  console.log('year', 1450 + y + 1, n.name, 'food', n.food.toFixed(2), 'unemp', n.unemployment.toFixed(2), 'stab', n.stability.toFixed(0), 'techs', n.techs.join(','), 'research', n.research?.id, n.research?.left.toFixed(0), 'gdp', n.gdp.toFixed(4));
  for (const r of s.regions.filter((r) => r.nation === n.id)) { const dm = demography(r, n, n.food, 0, 1);
    console.log('  ', r.name, r.biome, r.settled, 'fert', r.fertility.toFixed(2), 'pop', (r.pop[0]+r.pop[1]+r.pop[2]).toFixed(0), 'cap', r.capacity.toFixed(0), 'g%', (dm.g[0] * 36000).toFixed(2), 'imr', dm.imr.toFixed(2), 'unrest', r.unrest.toFixed(2), 'strike', r.strike, 'rt', r.roadTier); } } }
