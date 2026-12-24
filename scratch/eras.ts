import { Simulation } from '../src/sim/Simulation';
import { nationEra } from '../src/sim/eras';
const govs = ['merchantRepublic', 'feudalMonarchy', 'absoluteMonarchy', 'feudalMonarchy', 'merchantRepublic', 'absoluteMonarchy'] as const;
for (const seed of [1, 7, 20250101, 99, 31337]) {
  const sim = new Simulation({ seed, nations: govs.slice(0, 4).map((g, i) => ({ gov: g })) }); sim.quiet = true; const s = sim.s;
  const entry = s.nations.map(() => [0, 0, 0, 0, 0]); let maxpop = s.nations.map(() => 0);
  for (let d = 0; d < 360 * 560; d++) { s.nextCrisis = 1e12; sim.step();
    if (d % 30 === 0) s.nations.forEach((n, i) => { const e = nationEra(s, n); if (!entry[i][e]) entry[i][e] = 1450 + Math.floor(d / 360); maxpop[i] = Math.max(maxpop[i], n.pop); }); }
  console.log(seed, s.nations.map((n, i) => `${n.gov.slice(0, 4)}→${n.gov.slice(0,4)} II:${entry[i][2] || '-'} III:${entry[i][3] || '-'} IV:${entry[i][4] || '-'} pop${Math.round(n.pop)}`).join(' | '));
}
