import { clamp } from './rng';
import { news, newsOnce, type Ctx } from './events';
import { carryingCapacity, ROAD_CAP, terrainScore } from './demography';
import { ERA_NAMES, ERA_NUMERAL, nationEra, regionEra, regionPersons } from './eras';
import type { GovType, Nation, Region, SimState } from './types';

/* ------------------------------------------------------------------ archetype taxonomy */
export type ArchGroup = 'R' | 'C' | 'I' | 'O' | 'civic';
export interface ArchDef { id: string; group: ArchGroup; label: string }
export const ARCHETYPES: ArchDef[] = [
  { id: 'cottage', group: 'R', label: 'Cottage' }, { id: 'tenement', group: 'R', label: 'Tenement' }, { id: 'midrise', group: 'R', label: 'Mid-rise block' },
  { id: 'tower', group: 'R', label: 'Residential tower' }, { id: 'villa', group: 'R', label: 'Hillside villa' },
  { id: 'stall', group: 'C', label: 'Market stall' }, { id: 'shop', group: 'C', label: 'Shop row' }, { id: 'mall', group: 'C', label: 'Shopping mall' }, { id: 'downtown', group: 'C', label: 'Downtown tower' },
  { id: 'farm', group: 'I', label: 'Farm' }, { id: 'forestry', group: 'I', label: 'Forestry' }, { id: 'mine', group: 'I', label: 'Mine' }, { id: 'oilrig', group: 'I', label: 'Oil rig' },
  { id: 'factory', group: 'I', label: 'Factory' }, { id: 'warehouse', group: 'I', label: 'Warehouse' }, { id: 'hightech', group: 'I', label: 'High-tech plant' },
  { id: 'office', group: 'O', label: 'Office block' }, { id: 'itCluster', group: 'O', label: 'IT cluster' }, { id: 'financeTower', group: 'O', label: 'Finance tower' },
  { id: 'hospital', group: 'civic', label: 'Hospital' }, { id: 'university', group: 'civic', label: 'University' },
  { id: 'windmill', group: 'civic', label: 'Windmill' }, { id: 'coalPlant', group: 'civic', label: 'Coal plant' }, { id: 'solarWind', group: 'civic', label: 'Solar and wind farm' },
  { id: 'park', group: 'civic', label: 'Grand park' }, { id: 'station', group: 'civic', label: 'Railway station' }, { id: 'airport', group: 'civic', label: 'Airport' }, { id: 'monument', group: 'civic', label: 'Monumental plaza' },
];
export const ARCH_IDS = ARCHETYPES.map((a) => a.id);
/** Buildings the player can click to inspect. */
export const INSPECTABLE = new Set(['hospital', 'university', 'mall', 'station', 'airport', 'office', 'itCluster', 'financeTower']);

/** Architectural character of each form of rule: multipliers on archetype weights. */
export const GOV_ARCH_BIAS: Record<GovType, Record<string, number>> = {
  capitalism: { mall: 1.6, office: 1.5, financeTower: 1.5, downtown: 1.4, villa: 1.3, itCluster: 1.3, tenement: 0.8, midrise: 0.9 },
  socialDemocracy: { park: 1.4, station: 1.3, hospital: 1.2, university: 1.2, mall: 0.9, villa: 0.8 },
  communism: { midrise: 1.9, tenement: 1.5, factory: 1.5, station: 1.5, warehouse: 1.3, mall: 0.25, villa: 0.2, financeTower: 0.3, office: 0.6, downtown: 0.5 },
  dictatorship: { monument: 1, villa: 1.4, mall: 0.6, midrise: 1.2, financeTower: 0.6, park: 0.5 },
  feudalMonarchy: { villa: 1.6, monument: 1, cottage: 1.1, shop: 0.7 },
  merchantRepublic: { shop: 1.4, stall: 1.3, warehouse: 1.3, villa: 0.9 },
  absoluteMonarchy: { monument: 1, villa: 1.3, midrise: 1.1, park: 1.2 },
};
const bias = (g: GovType, id: string) => GOV_ARCH_BIAS[g][id] ?? 1;

/* ------------------------------------------------------------------ pure planners (also used by tests) */
export const lotCount = (persons: number) => (persons < 1 ? 0 : Math.min(140, Math.max(1, Math.round(1.6 * Math.sqrt(persons)))));

interface Env { has: (t: string) => boolean; gov: GovType; policies: Nation['policies']; capital: boolean }
const envOf = (n: Nation, r: Region, capital: boolean): Env => ({ has: (t) => n.techs.includes(t), gov: n.gov, policies: n.policies, capital });

/** Largest wealth tier a region may reach: set by age, and by what its roads can carry. */
export const maxTierFor = (era: number, roadTier: number) => Math.min([0, 2, 3, 4, 5][era], roadTier + 1);

/** Spreads a region's lots over the taxonomy. Deterministic from the region state. */
export function planBuildings(r: Region, n: Nation, capital: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  const persons = regionPersons(r);
  if (!r.settled || persons < 1) return out;
  const e = envOf(n, r, capital), era = regionEra(r), L = lotCount(persons);
  const add = (id: string, k: number) => { if (k > 0) out[id] = (out[id] ?? 0) + k; };
  const rt = r.roadTier, t = r.tier;
  const eliteShare = r.pop[2] / persons;

  // ---- single civic buildings (counts are capped by what the region and its techs can host)
  const civ = (id: string, k: number) => add(id, Math.floor(k));
  if (e.has('sanitation') && persons >= 2500 && e.policies.publicHealth >= 10) civ('hospital', 1 + (e.has('medicine') ? persons / 45000 : 0));
  if (e.has('university') && persons >= 8000 && e.policies.education >= 20) civ('university', 1 + persons / 70000);
  if (e.has('railways') && rt >= 3) civ('station', 1);
  if (e.has('aviation') && rt >= 4 && persons >= 60000 && (r.coast || r.biome === 'plains')) civ('airport', 1);
  if (persons >= 2500 && e.policies.parks >= 12) civ('park', (1 + persons / 60000) * bias(e.gov, 'park'));
  if (e.has('renewables') && persons >= 20000) civ('solarWind', 1 + persons / 100000);
  else if (e.has('steam') && r.industry > 0.8) civ('coalPlant', 1);
  if (!e.has('electricity') && persons >= 250 && !e.has('steam')) civ('windmill', 1 + persons / 1500);
  if (e.capital && persons >= 3000 && GOV_ARCH_BIAS[e.gov].monument) add('monument', 1);
  if (era >= 3 && persons >= 15000 && rt >= 3) civ('mall', (persons / 40000) * bias(e.gov, 'mall'));

  let free = Math.max(0, L - Object.values(out).reduce((a, b) => a + b, 0));
  if (free <= 0) return out;
  // ---- zoning shares
  const indShare = clamp(r.industry / 7, 0, 0.5) * (era >= 2 ? 1 : 0.5) + (era === 1 ? 0.18 : 0);
  const offShare = era >= 3 ? clamp(0.04 + 0.05 * (t - 1) + (r.pop[1] + r.pop[2]) / persons * 0.2, 0, 0.3) : 0;
  const comShare = clamp(0.08 + 0.05 * t, 0.08, 0.3);
  const resShare = Math.max(0.2, 1 - indShare - offShare - comShare);
  const sum = indShare + offShare + comShare + resShare;
  r.zones = [resShare / sum, comShare / sum, indShare / sum, offShare / sum];
  const slots = r.zones.map((z) => Math.round(free * z));
  slots[0] += free - slots.reduce((a, b) => a + b, 0);

  const spread = (n0: number, weights: [string, number][]) => {
    const ws = weights.filter(([, w]) => w > 0); const tot = ws.reduce((a, [, w]) => a + w, 0);
    if (!tot || n0 <= 0) return;
    let left = n0;
    ws.forEach(([id, w], i) => { const k = i === ws.length - 1 ? left : Math.min(left, Math.round(n0 * w / tot)); add(id, k); left -= k; });
  };
  const g = e.gov;
  spread(slots[0], [
    ['cottage', Math.max(0.12, 1.25 - 0.28 * (t - 1)) * bias(g, 'cottage')],
    ['tenement', (rt >= 2 ? (t >= 2 ? 1 : 0.25) : 0) * bias(g, 'tenement')],
    ['midrise', (rt >= 2 && era >= 2 && t >= 3 ? (rt >= 3 ? 1.1 : 0.4) : 0) * bias(g, 'midrise')],
    ['tower', (rt >= 3 && t >= 4 ? 1 : 0) * bias(g, 'tower')],
    ['villa', (0.02 + eliteShare * 2.2 + (r.form === 'hillVillas' ? 0.25 : 0)) * bias(g, 'villa')],
  ]);
  spread(slots[1], [
    ['stall', Math.max(0.1, 1.2 - 0.4 * t) * bias(g, 'stall')],
    ['shop', (rt >= 2 ? 1 : 0.2) * bias(g, 'shop')],
    ['downtown', (rt >= 3 && t >= 4 ? 0.8 : 0) * bias(g, 'downtown')],
  ]);
  spread(slots[2], [
    ['farm', (0.2 + r.fertility * 1.6 * (r.biome === 'desert' ? 0.2 : 1)) * (era === 1 ? 2 : 0.6)],
    ['forestry', r.biome === 'forest' || r.biome === 'highland' ? 1.2 : 0.1],
    ['mine', r.minerals > 0.35 ? r.minerals * 2.2 : 0],
    ['oilrig', era >= 3 && r.coast && r.minerals > 0.45 ? r.minerals : 0],
    ['factory', (e.has('steam') ? 1.4 : 0) * bias(g, 'factory')],
    ['warehouse', (e.has('railways') ? 0.6 : 0) * bias(g, 'warehouse')],
    ['hightech', (e.has('computing') && t >= 3 ? 0.9 : 0) * bias(g, 'hightech')],
  ]);
  spread(slots[3], [
    ['office', 1 * bias(g, 'office')],
    ['itCluster', (e.has('computing') ? 0.9 : 0) * bias(g, 'itCluster')],
    ['financeTower', (t >= 5 && rt >= 4 ? 0.7 : 0) * bias(g, 'financeTower')],
  ]);
  return out;
}

/** Land value 0..100 from land, access, services, and the zoning penalty of smoke and noise next door. */
export function landValueOf(s: SimState, r: Region, capital: boolean): number {
  let nb = 0, k = 0;
  for (const q of s.adj[r.id]) { const o = s.regions[q]; if (!o.settled) continue; nb += o.pollution * 0.6 + o.zones[2] * 0.5; k++; }
  nb = k ? nb / k : 0;
  const lv = 22 + (r.coast ? 12 : 0) + (r.biome === 'plains' ? 8 : 0) + (r.river ? 6 : 0) + 6 * r.roadTier + 18 * r.services.parks
    + 0.18 * r.education + 14 * r.services.health + (capital ? 10 : 0)
    - 38 * r.pollution - 20 * nb - 22 * r.zones[2] + 10 * r.zones[3];   // industry/port noise and smoke depress, offices buffer
  return clamp(lv, 0, 100);
}

export const tierOf = (lv: number, edu: number, services: Region['services'], era: number, roadTier: number): 1 | 2 | 3 | 4 | 5 => {
  const civic = (services.health + services.edu + services.parks + services.transit + services.power) / 5;
  const score = 0.5 * lv + 0.3 * edu + 20 * civic;
  return clamp(1 + Math.floor(score / 22), 1, maxTierFor(era, roadTier)) as 1 | 2 | 3 | 4 | 5;
};

/* ------------------------------------------------------------------ the monthly pass */
const same = (a: Record<string, number>, b: Record<string, number>) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
};
const ease = (v: number, target: number, k: number) => v + (target - v) * k;

export function stepUrban(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const p = n.policies, has = (t: string) => n.techs.includes(t);
    const prevEra = n.era ?? 1;
    for (const r of s.regions) {
      if (r.nation !== n.id || !r.settled) continue;
      const persons = regionPersons(r), era = regionEra(r), capital = n.capital === r.id;
      const b = r.buildings;
      // services
      const th = ((has('sanitation') ? 0.3 : 0) + (has('medicine') ? 0.4 : 0) + ((b.hospital ?? 0) > 0 ? 0.3 : 0)) * (0.5 + p.publicHealth / 100 * 0.8) + p.publicHealth / 100 * 0.15;
      r.services.health = ease(r.services.health, clamp(th, 0, 1), 0.2);
      r.services.edu = ease(r.services.edu, clamp(((has('printing') ? 0.2 : 0) + (has('university') ? 0.3 : 0) + p.education / 100 * 0.5) * (persons > 300 ? 1 : 0.4), 0, 1), 0.2);
      r.services.parks = ease(r.services.parks, clamp((p.parks / 100 + ((b.park ?? 0) > 0 ? 0.4 : 0)) * (persons > 1500 ? 1 : 0.3), 0, 1), 0.2);
      r.services.transit = ease(r.services.transit, clamp(((r.roadTier - 1) / 3 + ((b.station ?? 0) > 0 ? 0.2 : 0)) * (0.5 + p.infrastructure / 100 * 0.8), 0, 1), 0.2);
      r.services.power = ease(r.services.power, clamp((has('steam') ? 0.25 : 0.05) + (has('electricity') ? 0.55 : 0) + (has('renewables') ? 0.2 : 0), 0, 1), 0.2);
      r.education = ease(r.education, clamp(p.education * 0.55 + r.services.edu * 25 + (has('printing') ? 8 : 0) + (era - 1) * 4, 0, 100), 0.08);
      // roads: monotone upgrades, earlier when the infrastructure budget is high
      const thr = 0.6 - 0.2 * p.infrastructure / 100;
      if (r.roadTier === 1 && persons >= thr * ROAD_CAP[1]) r.roadTier = 2;
      else if (r.roadTier === 2 && has('railways') && persons >= thr * ROAD_CAP[2]) r.roadTier = 3;
      else if (r.roadTier === 3 && has('electricity') && persons >= thr * ROAD_CAP[3]) r.roadTier = 4;
      r.density = clamp(persons / (r.roadTier === 4 ? 300000 : ROAD_CAP[r.roadTier]), 0, 1);
      r.form = r.river ? 'riverAligned' : r.biome === 'highland' || r.biome === 'mountain' || r.biome === 'forest' ? 'hillVillas' : 'grid';
      r.capacity = carryingCapacity(r, n);
      r.landValue = ease(r.landValue, landValueOf(s, r, capital), 0.25);
      const tier = tierOf(r.landValue, r.education, r.services, era, r.roadTier);
      const roadChanged = tier !== r.tier;
      r.tier = tier;
      const plan = planBuildings(r, n, capital);
      if (roadChanged || !same(plan, r.buildings)) { r.buildings = plan; r.urbanVersion++; }
      // settlers found new villages when a region fills up
      if (persons >= 200 && persons / Math.max(60, r.capacity) > 0.1) colonise(c, r, n);
    }
    // age milestones
    const e = nationEra(s, n);
    n.era = e;
    if (e > prevEra) {
      news(c, `${n.name} enters the Age of ${ERA_NAMES[e]} (Era ${ERA_NUMERAL[e]})`, 'good', { nation: n.id, region: n.capital });
      c.emit({ type: 'era', nation: n.id, era: e });
    }
  }
}

function colonise(c: Ctx, from: Region, n: Nation) {
  const s = c.s;
  const open = s.adj[from.id].map((i) => s.regions[i]).filter((o) => o.nation === n.id && !o.settled);
  // coastal regions can also be settled by sea once the home region is large
  if (!open.length && from.coast && regionPersons(from) >= 1000) open.push(...s.regions.filter((o) => o.nation === n.id && !o.settled && o.coast));
  if (!open.length) return;
  open.sort((a, b) => terrainScore(b) - terrainScore(a));
  const t = open[0];
  const settlers = Math.min(30, regionPersons(from) * 0.06);
  for (let i = 0; i < 3; i++) from.pop[i] -= settlers * [0.9, 0.08, 0.02][i];
  t.pop = [settlers * 0.92, settlers * 0.06, settlers * 0.02];
  t.settled = true; t.industry = 0.02; t.build = 0.4; t.roadTier = 1; t.tier = 1; t.urbanVersion++;
  t.capacity = carryingCapacity(t, n);
  newsOnce(c, n.id, 'found' + t.id, 30, `Settlers from ${from.name} found a new village in ${t.name}`, 'good', { region: t.id });
}

/* ------------------------------------------------------------------ inspection cards */
export interface CivicInfo { title: string; status: string; rows: [string, string][] }
const pc = (v: number) => `${(v * 100).toFixed(0)}%`;
export function civicStatus(s: SimState, r: Region, arch: string): CivicInfo {
  const n = s.nations[r.nation], k = r.buildings[arch] ?? 1, persons = regionPersons(r);
  const label = ARCHETYPES.find((a) => a.id === arch)?.label ?? arch;
  const util = (served: number) => { const u = persons / (served * Math.max(1, k)); return { u, status: u > 0.95 ? 'Full capacity' : u > 0.5 ? 'Busy' : 'Spare capacity' }; };
  switch (arch) {
    case 'hospital': { const { status } = util(45000); return { title: `${r.name} Hospital`, status, rows: [['Infant mortality', pc(r.imr)], ['Public health', pc(r.services.health)], ['Beds served', `${k} hospital${k > 1 ? 's' : ''}`]] }; }
    case 'university': { const { status } = util(70000); return { title: `${r.name} University`, status, rows: [['Research', `+${(18 * Math.min(2, k)).toFixed(0)}%`], ['Region education', `${r.education.toFixed(0)} / 100`], ['Institutions', String(k)]] }; }
    case 'mall': { const { status } = util(40000); return { title: `${r.name} Shopping Mall`, status, rows: [['Consumer output', `+${(Math.min(4, k) * 4).toFixed(0)}%`], ['Middle and Elite approval', `+${Math.min(4, k)}`], ['Government style', GOV_ARCH_BIAS[n.gov].mall && GOV_ARCH_BIAS[n.gov].mall > 1 ? 'Encouraged' : GOV_ARCH_BIAS[n.gov].mall && GOV_ARCH_BIAS[n.gov].mall < 1 ? 'Discouraged' : 'Neutral']] }; }
    case 'station': return { title: `${r.name} Railway Station`, status: r.roadTier >= 4 ? 'Hub' : 'Terminus', rows: [['Road tier', String(r.roadTier)], ['Transit service', pc(r.services.transit)]] };
    case 'airport': return { title: `${r.name} Airport`, status: n.techs.includes('aviation') ? 'Open to international flights' : 'Closed', rows: [['Air routes', n.techs.includes('aviation') ? 'International' : 'None'], ['Region population', persons.toFixed(0)]] };
    default: return { title: `${r.name} ${label}`, status: 'Operating', rows: [['Zone', r.zones[3] > 0.1 ? 'Office district' : 'Mixed'], ['Land value', r.landValue.toFixed(0)], ['Wealth tier', String(r.tier)]] };
  }
}
