import type { Nation, PolicyKey, Region, SimState } from './types';
import { POLICY_META } from './policies';

/** Persons that stand for one "economy unit" (the unit the original $B-scale economy was tuned in). */
export const POP_UNIT = 25000;

export type EraId = 1 | 2 | 3 | 4;
export const ERA_NAMES = ['', 'Agrarian', 'Industrial', 'Modern', 'Metropolis'] as const;
export const ERA_NUMERAL = ['', 'I', 'II', 'III', 'IV'] as const;
/** Minimum region population (persons) for each era. */
export const ERA_MIN = [0, 0, 2000, 15000, 75000] as const;

export const eraOfPop = (persons: number): EraId => (persons >= ERA_MIN[4] ? 4 : persons >= ERA_MIN[3] ? 3 : persons >= ERA_MIN[2] ? 2 : 1);
export const regionPersons = (r: Region) => r.pop[0] + r.pop[1] + r.pop[2];
export const regionEra = (r: Region): EraId => eraOfPop(regionPersons(r));
/** A nation's era is that of its most advanced region: the leading city sets the tone. */
export function nationEra(s: SimState, n: Nation): EraId {
  let best = 0;
  for (const r of s.regions) if (r.nation === n.id && r.settled) { const p = regionPersons(r); if (p > best) best = p; }
  return eraOfPop(best);
}
export const eraLabel = (e: EraId) => `${ERA_NUMERAL[e]} · ${ERA_NAMES[e]}`;

/** Per-person productivity relative to the modern metropolis: tools, power and capital grow with a region's scale. */
export const eraProd = (persons: number) => Math.min(1.2, Math.max(0.05, Math.sqrt(persons / 100000)));

type Lab = { label: string; desc?: string };
const EARLY: Partial<Record<PolicyKey, Lab>> = {
  corpTax: { label: 'Guild & Merchant Levy', desc: 'Taxes on guilds and traders. High levies push merchants to rival towns.' },
  incomeTax: { label: 'Tithes & Hearth Tax', desc: 'Grain and coin taken from households. Heavy tithes breed resentment among peasants and craftsmen.' },
  subsidies: { label: 'Royal Patronage', desc: 'Grants for workshops, mills and roads; costs the treasury and drives up prices.' },
  tariffs: { label: 'Tolls & Customs', desc: 'Tolls on goods crossing the border. They protect craftsmen but throttle trade.' },
  envLaw: { label: 'Common Lands & Forest Law', desc: 'Limits on felling and burning. Cuts smoke and disease; discourages workshops.' },
  censorship: { label: 'Heresy & Press Licensing', desc: 'Suppresses sedition and heresy; angers every class and slows learning.' },
  welfare: { label: 'Alms & Granaries', desc: 'Grain stores and charity for the poor; expensive, but lifts the Working class.' },
  military: { label: 'Garrison & Levies', desc: 'Men under arms. Secures loyalty and deters rivals; drains the treasury.' },
};
const INDUSTRIAL: Partial<Record<PolicyKey, Lab>> = {
  corpTax: { label: 'Factory & Guild Tax' },
  incomeTax: { label: 'Poll & Land Tax' },
  subsidies: { label: 'State Patronage' },
  tariffs: { label: 'Customs Duties' },
  envLaw: { label: 'Smoke & Factory Ordinances' },
  censorship: { label: 'Press Licensing' },
  welfare: { label: 'Poor Law & Relief' },
  military: { label: 'Standing Army' },
};

/** Lever labels move with the age: Tithes & Levies in Era I, modern names from Era III. */
export function policyText(era: number, key: PolicyKey): { label: string; desc: string } {
  const base = POLICY_META.find((p) => p.key === key)!;
  const o = era <= 1 ? EARLY[key] : era === 2 ? { ...EARLY[key], ...INDUSTRIAL[key] } : undefined;
  return { label: o?.label ?? base.label, desc: (era <= 2 ? EARLY[key]?.desc : undefined) ?? base.desc };
}
