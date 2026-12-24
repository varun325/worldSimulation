import { Simulation } from '../src/sim/Simulation';
import { nationEra, ERA_NUMERAL } from '../src/sim/eras';
const seed = +(process.argv[2] ?? 20250101);
const sim = new Simulation({ seed });
sim.quiet = true;
const s = sim.s;
const t0 = Date.now();
for (let y = 0; y <= 520; y++) {
  if (y % 20 === 0) {
    const line = s.nations.map((n) => { const cap = s.regions[n.capital]; const cp = cap.pop[0]+cap.pop[1]+cap.pop[2];
      return `${n.name.slice(0,4)} ${ERA_NUMERAL[nationEra(s, n)]} pop ${Math.round(n.pop)} cap ${Math.round(cp)}/${Math.round(cap.capacity)} rt${cap.roadTier} T${cap.tier} gdp ${n.gdp.toFixed(3)} ${n.gov.slice(0,5)} tech${n.techs.length} st${n.stability.toFixed(0)} tr${n.treasury.toFixed(2)}`; }).join(' | ');
    console.log(1450 + y, line);
  }
  for (let d = 0; d < 360; d++) { s.nextCrisis = 1e12; sim.step(); }
}
console.log('ms', Date.now() - t0);
