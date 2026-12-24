import { chance, clamp, rand } from './rng';
import { GOVS } from './governments';
import { news, newsOnce, type Ctx } from './events';
import { totalTrade } from './economy';
import type { GovType, SimState } from './types';

type Bloc = 'capitalism' | 'socialDemocracy' | 'communism' | 'dictatorship';
const BLOC: Record<GovType, Bloc> = { capitalism: 'capitalism', socialDemocracy: 'socialDemocracy', communism: 'communism', dictatorship: 'dictatorship', merchantRepublic: 'capitalism', feudalMonarchy: 'dictatorship', absoluteMonarchy: 'dictatorship' };
const AFFINITY: Record<Bloc, Record<Bloc, number>> = {
  capitalism: { capitalism: 8, socialDemocracy: 5, communism: -10, dictatorship: -4 },
  socialDemocracy: { capitalism: 5, socialDemocracy: 9, communism: -6, dictatorship: -10 },
  communism: { capitalism: -10, socialDemocracy: -6, communism: 7, dictatorship: 2 },
  dictatorship: { capitalism: -4, socialDemocracy: -10, communism: 2, dictatorship: 4 },
};

export function makeMatrix<T>(n: number, v: T): T[][] { return Array.from({ length: n }, () => Array.from({ length: n }, () => v)); }

const borderCache = new WeakMap<object, boolean[][]>();
/** Two nations share a border when any of their regions are adjacent in the region graph. */
function borders(s: SimState) {
  let m = borderCache.get(s.adj);
  if (!m) {
    m = makeMatrix(s.nations.length, false);
    for (const r of s.regions) for (const q of s.adj[r.id]) {
      const o = s.regions[q];
      if (o.nation !== r.nation) m[r.nation][o.nation] = true;
    }
    borderCache.set(s.adj, m);
  }
  return m;
}
export const sharesBorder = (s: SimState, a: number, b: number) => borders(s)[a][b];

/** Trade flows are smoothed toward a target so sanctions make arcs fade out over days. */
export function stepTrade(c: Ctx) {
  const s = c.s, n = s.nations.length;
  const bd = borders(s);
  const ports = s.nations.map((nat) => s.regions.filter((r) => r.nation === nat.id && r.port).length);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const A = s.nations[a], B = s.nations[b];
    const gdpMean = Math.sqrt(A.gdp * B.gdp);
    const access = 0.45 + (ports[a] > 0 && ports[b] > 0 ? 0.35 : 0) + (bd[a][b] ? 0.25 : 0);
    const aff = 0.4 + 0.6 * ((s.relations[a][b] + 100) / 200);
    const tariff = (1 - A.policies.tariffs / 100 * 0.9) * (1 - B.policies.tariffs / 100 * 0.9);
    const sanc = 1 - Math.max(s.sanctions[a][b], s.sanctions[b][a]);
    const pact = s.tradePacts[a][b] ? 1.5 : 1;
    const rail = (A.techs.includes('rail') ? 1.05 : 1) * (B.techs.includes('rail') ? 1.05 : 1);
    const modA = A.mods.reduce((v, m) => v * (m.tradeMult ?? 1), 1), modB = B.mods.reduce((v, m) => v * (m.tradeMult ?? 1), 1);
    // trade diversion: while a partner scrambles for suppliers, the others get more business
    const divert = (A.scramble > 0 || B.scramble > 0) && sanc > 0.5 ? 1.2 : 1;
    const target = 0.07 * gdpMean * access * aff * tariff * sanc * pact * rail * modA * modB * divert;
    const f = s.tradeFlow[a][b];
    const next = f + (target - f) * (target < f ? 0.06 : 0.03);
    s.tradeFlow[a][b] = s.tradeFlow[b][a] = next;
  }
  for (const nat of s.nations) {
    const t = totalTrade(s, nat.id);
    nat.tradeBoost = clamp(0.5 * t / Math.max(1, nat.gdp), 0, 0.2);
  }
}

export function setSanction(c: Ctx, from: number, to: number, level: number) {
  const s = c.s;
  const prev = s.sanctions[from][to];
  s.sanctions[from][to] = level;
  if (level > prev) {
    s.relations[from][to] = s.relations[to][from] = clamp(s.relations[from][to] - 25 * (level - prev) - 5, -100, 100);
    s.tradePacts[from][to] = s.tradePacts[to][from] = false;
    const F = s.nations[from], T = s.nations[to];
    news(c, level >= 0.99 ? `${F.name} declares full trade embargo on ${T.name}` : `${F.name} imposes economic sanctions on ${T.name}`, 'bad', { nation: to });
    T.scramble = 90;
    news(c, `Firms in ${T.name} scramble for new suppliers as ${F.name} trade dries up`, 'bad', { nation: to });
    // allies of the target sour on the sanctioner, and may join in
    for (const o of s.nations) {
      if (o.id === from || o.id === to) continue;
      if (s.defensePacts[o.id][to]) {
        s.relations[o.id][from] = s.relations[from][o.id] = clamp(s.relations[o.id][from] - 15, -100, 100);
      }
      if (s.defensePacts[o.id][from] && !o.isPlayer && chance(s, 0.4) && s.sanctions[o.id][to] < 0.4) {
        s.sanctions[o.id][to] = 0.4;
        news(c, `${o.name} joins ${F.name} in sanctioning ${T.name}`, 'bad', { nation: to });
      }
    }
  } else if (level < prev) {
    s.relations[from][to] = s.relations[to][from] = clamp(s.relations[from][to] + 8, -100, 100);
    news(c, `${s.nations[from].name} eases sanctions on ${s.nations[to].name}`, 'good', { nation: to });
  }
}

export function treaty(c: Ctx, a: number, b: number, kind: 'trade' | 'defense' | 'cancelTrade' | 'cancelDefense'): boolean {
  const s = c.s, A = s.nations[a], B = s.nations[b];
  const rel = s.relations[a][b];
  if (kind === 'cancelTrade') { s.tradePacts[a][b] = s.tradePacts[b][a] = false; s.relations[a][b] = s.relations[b][a] = clamp(rel - 10, -100, 100); news(c, `${A.name} cancels trade pact with ${B.name}`, 'bad'); return true; }
  if (kind === 'cancelDefense') { s.defensePacts[a][b] = s.defensePacts[b][a] = false; s.relations[a][b] = s.relations[b][a] = clamp(rel - 20, -100, 100); news(c, `${A.name} withdraws from defense pact with ${B.name}`, 'bad'); return true; }
  if (Math.max(s.sanctions[a][b], s.sanctions[b][a]) > 0.05) return false;
  if (kind === 'trade') {
    if (s.tradePacts[a][b] || rel < 5) return false;
    s.tradePacts[a][b] = s.tradePacts[b][a] = true;
    s.relations[a][b] = s.relations[b][a] = clamp(rel + 10, -100, 100);
    news(c, `${A.name} and ${B.name} sign a bilateral trade treaty`, 'good', { nation: a });
    return true;
  }
  if (s.defensePacts[a][b] || rel < 35) return false;
  s.defensePacts[a][b] = s.defensePacts[b][a] = true;
  s.relations[a][b] = s.relations[b][a] = clamp(rel + 12, -100, 100);
  news(c, `${A.name} and ${B.name} forge a mutual defense pact`, 'good', { nation: a });
  return true;
}

/** Monthly diplomacy: relations drift, AI nations strike deals, sanction rivals, retaliate. */
export function stepDiplomacy(c: Ctx) {
  const s = c.s, n = s.nations.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const A = s.nations[a], B = s.nations[b];
    let rel = s.relations[a][b];
    const base = AFFINITY[BLOC[A.gov]][BLOC[B.gov]] * 3;
    rel += (base - rel) * 0.02;
    rel += (s.tradeFlow[a][b] / Math.max(1, Math.sqrt(A.gdp * B.gdp))) * 6;
    if (s.tradePacts[a][b]) rel += 0.6;
    if (s.defensePacts[a][b]) rel += 0.8;
    const sanc = Math.max(s.sanctions[a][b], s.sanctions[b][a]);
    rel -= sanc * 3;
    rel -= (A.policies.tariffs + B.policies.tariffs) / 200 * 0.8;
    rel += (rand(s) - 0.5) * 3;
    s.relations[a][b] = s.relations[b][a] = clamp(rel, -100, 100);
  }
  // AI decisions
  for (const A of s.nations) {
    if (A.isPlayer) continue;
    for (const B of s.nations) {
      if (A.id === B.id) continue;
      const rel = s.relations[A.id][B.id];
      const sanctioned = s.sanctions[A.id][B.id] > 0;
      if (rel < -40 && !sanctioned && chance(s, 0.12) && A.stability > 35) setSanction(c, A.id, B.id, 0.5);
      else if (rel < -75 && s.sanctions[A.id][B.id] < 0.9 && chance(s, 0.06)) setSanction(c, A.id, B.id, 1);
      else if (sanctioned && rel > -10 && chance(s, 0.15)) setSanction(c, A.id, B.id, 0);
      else if (s.sanctions[B.id][A.id] > 0 && !sanctioned && rel < 0 && chance(s, 0.3)) setSanction(c, A.id, B.id, Math.min(1, s.sanctions[B.id][A.id])); // retaliate
      else if (rel > 30 && !s.tradePacts[A.id][B.id] && chance(s, 0.1)) treaty(c, A.id, B.id, 'trade');
      else if (rel > 55 && !s.defensePacts[A.id][B.id] && chance(s, 0.06)) treaty(c, A.id, B.id, 'defense');
    }
  }
  // border skirmishes between hostile, well-armed neighbours
  const bd = borders(s);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (!bd[a][b] || s.relations[a][b] > -55) continue;
    if (chance(s, 0.05)) {
      const A = s.nations[a], B = s.nations[b];
      for (const X of [A, B]) {
        X.mods.push({ label: 'Border skirmish', days: 40, approval: -2, unrest: 0.03, treasuryPerDay: -0.01 });
      }
      news(c, `Border skirmish erupts between ${A.name} and ${B.name}`, 'crisis', { nation: a });
    }
  }
  void GOVS; void newsOnce;
}
