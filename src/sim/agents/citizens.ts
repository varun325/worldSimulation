import { chance, clamp, rand } from '../rng';
import { regionPop, hasTech } from '../economy';
import { POP_UNIT } from '../eras';
import { newsOnce, type Ctx } from '../events';
import { GOVS } from '../governments';


/** Attractiveness of living in a region for a given class (higher = better). */
function attract(c: Ctx, rid: number, cls: number) {
  const s = c.s, r = s.regions[rid], n = s.nations[r.nation], p = n.policies;
  const gov = GOVS[n.gov];
  const wage = n.wageIndex * (cls === 0 ? 1 : cls === 1 ? 1.4 : 2);
  return wage * 3 + (cls === 0 ? p.welfare * 0.03 : 0) - p.incomeTax * (cls === 2 ? 0.05 : 0.03) - p.censorship * 0.025 - r.unrest * 3 - r.pollution * 2.5
    - r.unemployment * 6 + r.fertility * 0.8 + r.build * 0.06 + (n.stability - 50) * 0.02 + (gov.democracy ? 0.5 : 0) - (cls === 2 ? p.corpTax * 0.03 : 0);
}

/** Citizen cohorts move between neighbouring regions (and across borders) chasing better lives. */
export function stepCitizens(c: Ctx) {
  const s = c.s;
  for (const r of s.regions) {
    if (!r.settled || !chance(s, 0.35)) continue;
    const cls = Math.floor(rand(s) * 3);
    let best = -1, bs = -1e9;
    const here = attract(c, r.id, cls);
    for (const id of s.adj[r.id]) {
      if (!s.regions[id].settled) continue;
      const sc = attract(c, id, cls) - (s.regions[id].nation !== r.nation ? (s.sanctions[r.nation][s.regions[id].nation] > 0.5 ? 99 : 0.6) : 0);
      if (sc > bs) { bs = sc; best = id; }
    }
    if (best < 0 || bs <= here + 0.25) continue;
    const t = s.regions[best];
    const rate = clamp((bs - here) * 0.0001, 0, 0.0006) * ((hasTech(s.nations[r.nation], 'rail') || hasTech(s.nations[r.nation], 'railways')) ? 1.4 : 1);
    const move = r.pop[cls] * rate * (0.5 + rand(s));
    if (move < 0.8 || r.pop[cls] - move < 20) continue;
    r.pop[cls] -= move; t.pop[cls] += move;
    if (t.nation !== r.nation) {
      const F = s.nations[r.nation], T = s.nations[t.nation];
      F.relocCount[-1 - T.id] = (F.relocCount[-1 - T.id] ?? 0) + move;
      if ((F.relocCount[-1 - T.id] ?? 0) > 60) {
        F.relocCount[-1 - T.id] = 0;
        const who = cls === 0 ? 'Workers' : cls === 1 ? 'Skilled professionals' : 'Wealthy families';
        newsOnce(c, F.id, 'migr' + T.id, 120, `${who} migrate from ${F.name} to ${T.name} in search of better conditions`, 'info', { region: t.id });
      }
    }
  }
  // protests / strikes
  for (const r of s.regions) {
    if (r.unrest > 0.5 && r.strike <= 0 && chance(s, 0.012 * r.unrest)) {
      r.strike = 25;
      const n = s.nations[r.nation];
      newsOnce(c, n.id, 'strike' + r.id, 90, `Factory strike erupts in ${r.name}, ${n.name}`, 'bad', { region: r.id });
    }
  }
  void regionPop; void POP_UNIT;
}
