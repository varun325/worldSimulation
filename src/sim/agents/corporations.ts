import { chance, clamp, pick, rand } from '../rng';
import { regionPop, envStrict, modSum } from '../economy';
import { POP_UNIT as U } from '../eras';
import { news, type Ctx } from '../events';

const industryCap = (r: { minerals: number; pop: [number, number, number]; build: number; biome: string }) =>
  (3 + r.minerals * 6 + Math.min(3, (r.pop[0] + r.pop[1]) / U * 0.5) + r.build * 0.15) * Math.min(1, Math.max(0.02, (r.pop[0] + r.pop[1] + r.pop[2]) / 6000));

/** Attractiveness for a firm HQ'd in `home` to operate in region `rid`. */
function score(c: Ctx, rid: number, home: number) {
  const s = c.s, r = s.regions[rid], n = s.nations[r.nation], p = n.policies;
  let sc = (r.pop[0] + r.pop[1]) / U / 3 + r.minerals * 1.2 + (r.coast ? 0.4 : 0) + r.build * 0.08
    - (p.corpTax / 100) * 3.2 + (p.subsidies / 100) * 2 - envStrict(n) * 1.1 * (1 + r.industry * 0.04)
    + (n.stability / 100) * 1.1 - r.unrest * 1.2 - (r.industry / industryCap(r)) * 1.5
    + modSum(n, (m) => (m.outputMult ? m.outputMult - 1 : undefined), 0) * 2;
  if (r.nation !== home) {
    sc -= 0.9 + s.nations[home].policies.tariffs / 100;     // cost of moving abroad (tariff walls)
    sc -= s.sanctions[home][r.nation] * 6 + s.sanctions[r.nation][home] * 6;
    sc += s.tradePacts[home][r.nation] ? 0.5 : 0;
  }
  return sc;
}

/** Stochastic firms: expand at home, offshore, or lobby. Runs every 5 days. */
export function stepCorporations(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const attempts = n.scramble > 0 ? 7 : 4;
    const homeRegs = s.regions.filter((r) => r.nation === n.id && r.settled);
    if (!homeRegs.length) continue;
    for (let a = 0; a < attempts; a++) {
      const live = s.regions.filter((r) => r.settled);
      const cands = [pick(s, live), pick(s, live), pick(s, homeRegs), pick(s, homeRegs)];
      let best = cands[0], bs = -1e9;
      for (const r of cands) { const sc = score(c, r.id, n.id); if (sc > bs) { bs = sc; best = r; } }
      if (best.nation === n.id) {
        const cap = industryCap(best);
        if (bs > 1.0 && best.industry < cap) best.industry += 0.16 * clamp(bs - 0.5, 0.2, 1.5) * n.policies.subsidies / 100 * 2 + 0.1;
      } else {
        // relocation: pull a unit from the weakest-scoring home region
        let donor = homeRegs[0], ds = 1e9;
        for (const r of homeRegs) { if (r.industry < 1) continue; const sc = score(c, r.id, n.id); if (sc < ds) { ds = sc; donor = r; } }
        if (donor && donor.industry >= 1 && bs > ds + 0.8 && best.industry < industryCap(best) && rand(s) < 0.6) {
          const mv = 0.35;
          donor.industry -= mv; best.industry += mv;
          const to = s.nations[best.nation];
          n.relocCount[to.id] = (n.relocCount[to.id] ?? 0) + mv;
          if (n.relocCount[to.id] > 1.4) {
            n.relocCount[to.id] = 0;
            const sector = best.minerals > 0.55 ? 'Mining and heavy industry' : best.coast ? 'Shipping and logistics firms' : n.policies.corpTax > to.policies.corpTax + 8 ? 'Tech firms' : 'Manufacturers';
            const why = n.policies.corpTax > to.policies.corpTax + 6 ? `after tax cuts` : to.policies.envLaw < n.policies.envLaw - 15 ? 'seeking looser environmental rules' : n.scramble > 0 ? 'to escape trade restrictions' : 'chasing resources and labour';
            if (c.s.day - (to.lastNews['reloc' + n.id] ?? -999) > 60) {
              to.lastNews['reloc' + n.id] = c.s.day;
              news(c, `${sector} relocate from ${n.name} to ${to.name} ${why}`, 'info', { region: best.id, nation: to.id });
            }
          }
        }
      }
    }
    // decay: unstable or heavily taxed economies lose capacity
    for (const r of homeRegs) {
      if (n.stability < 30 || n.policies.corpTax > 70) r.industry = Math.max(0, r.industry - 0.03);
      r.industry = Math.min(r.industry, industryCap(r) * 1.2);
    }
    // lobbying: elites unhappy -> push to relax enforcement
    if (n.approval[2] < 40 && chance(s, 0.04) && n.mods.every((m) => m.label !== 'Corporate lobbying')) {
      n.mods.push({ label: 'Corporate lobbying', days: 70, pollutionMult: 1.35, treasuryPerDay: -0.006, approval: 0 });
      news(c, `Industry lobbyists in ${n.name} pressure officials to loosen enforcement`, 'info', { nation: n.id });
    }
  }
  void regionPop;
}
