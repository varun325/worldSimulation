import { Simulation } from '../src/sim/Simulation';
import { nationEra, ERA_NUMERAL } from '../src/sim/eras';
const govs = ['merchantRepublic', 'feudalMonarchy', 'absoluteMonarchy', 'feudalMonarchy'] as const;
const sim = new Simulation({ seed: 7, nations: govs.map((g) => ({ gov: g })) }); sim.quiet = true; const s = sim.s;
for (let y = 0; y < 560; y++) { for (let d = 0; d < 360; d++) { s.nextCrisis = 1e12; sim.step(); }
  if (y % 70 === 69) console.log(1450 + y + 1, s.nations.map((n) => `${n.gov.slice(0,4)} E${ERA_NUMERAL[nationEra(s, n)]} pop${Math.round(n.pop)} gdp${n.gdp.toFixed(1)} tr${(n.treasury/Math.max(n.gdp,1e-6)).toFixed(2)} stab${n.stability.toFixed(0)} apr${n.approvalTotal.toFixed(0)} unr${n.unrest.toFixed(2)} inf${n.inflation.toFixed(1)} un${(n.unemployment*100).toFixed(0)}% poll${n.pollution.toFixed(2)} food${n.food.toFixed(2)}`).join('\n    ')); }
