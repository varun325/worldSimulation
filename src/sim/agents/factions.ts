import { chance } from '../rng';
import { newsOnce, type Ctx } from '../events';

export function factionStances(n: import('../types').Nation) {
  const p = n.policies;
  return {
    union: (p.welfare - 40) * 0.5 + (n.wageIndex - 1) * 60 - n.unemployment * 100 * 0.8 - (p.corpTax < 20 ? 8 : 0),
    ngo: (p.envLaw - 40) * 0.6 - n.pollution * 70,
    party: n.approvalTotal - 50,
  };
}

/** Unions, NGOs and political groups: monthly stances that push on approval and make headlines. */
export function stepFactions(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const { union, ngo, party } = factionStances(n);
    // factions nudge class approval: positive stance -> small boost, negative -> small drag
    n.approval[0] = Math.max(0, Math.min(100, n.approval[0] + Math.max(-1.5, Math.min(1.5, union * 0.03))));
    n.approval[1] = Math.max(0, Math.min(100, n.approval[1] + Math.max(-1, Math.min(1, ngo * 0.02))));
    if (union < -18 && chance(s, 0.5)) newsOnce(c, n.id, 'union', 120, `Unions rally in ${n.name} demanding higher wages and welfare`, 'info');
    if (ngo < -22 && chance(s, 0.5)) newsOnce(c, n.id, 'ngo', 120, `Environmental NGOs stage smog protests across ${n.name}`, 'info');
    if (party < -14 && n.gov !== 'dictatorship' && chance(s, 0.4)) newsOnce(c, n.id, 'party', 150, `Opposition parties in ${n.name} call for early elections`, 'info');
    if (union > 14 && chance(s, 0.2)) newsOnce(c, n.id, 'unionpraise', 200, `Trade unions in ${n.name} welcome the government's labour record`, 'good');
  }
}
