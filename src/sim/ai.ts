import { chance, clamp, pick, rand } from './rng';
import { GOVS, clampPolicies } from './governments';
import { POLICY_KEYS } from './policies';
import { TECHS, techDef } from './tech';
import type { Ctx } from './events';
import type { PolicyKey } from './types';

/** Non-player nations run the same loop; this nudges their levers monthly based on style and trouble. */
export function stepAI(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    if (n.isPlayer) continue;
    const p = { ...n.policies };
    const bump = (k: PolicyKey, d: number) => { p[k] = clamp(p[k] + d, 0, 100); };
    const g = GOVS[n.gov];
    const gdp = Math.max(1, n.gdp);
    if (n.treasury < 0) { bump('incomeTax', 2); bump('corpTax', 1); bump('subsidies', -2); if (n.gov !== 'dictatorship') bump('military', -1); }
    else if (n.treasury > 0.12 * gdp) {
      if (g.democracy) { bump('incomeTax', -1.5); bump(n.gov === 'socialDemocracy' ? 'welfare' : 'corpTax', n.gov === 'socialDemocracy' ? 2 : -2); }
      else bump('military', 2);
    }
    if (n.stability < 45) {
      if (g.democracy) { bump('welfare', 3); bump('incomeTax', -2); bump('envLaw', 2); }
      else { bump('censorship', 3); bump('military', 3); bump('welfare', 2); }
    }
    if (n.pollution > 0.5 && g.democracy) bump('envLaw', 3);
    if (n.inflation > 8) bump('subsidies', -3);
    if (n.unemployment > 0.14) bump('subsidies', 2);
    // style drift toward the government's character, plus a random mutation
    const def = g.defaults;
    for (const k of POLICY_KEYS) p[k] += (def[k] - p[k]) * 0.04;
    if (chance(s, 0.35)) bump(pick(s, POLICY_KEYS), (rand(s) - 0.5) * 8);
    n.policies = clampPolicies(n.gov, p);
    // research
    if (!n.research && n.treasury > 0.1 * gdp) {
      const left = TECHS.filter((t) => !n.techs.includes(t.id));
      if (left.length && chance(s, 0.3)) startResearch(c, n.id, pick(s, left).id);
    }
  }
}

export function startResearch(c: Ctx, nationId: number, tech: string): boolean {
  const n = c.s.nations[nationId];
  const t = techDef(tech);
  if (!t || n.techs.includes(tech) || n.research) return false;
  const cost = t.costPct * n.gdp;
  if (n.treasury < cost * 0.5) return false;
  n.treasury -= cost;
  n.research = { id: tech, left: t.days, total: t.days };
  return true;
}
