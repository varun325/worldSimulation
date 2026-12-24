import type { GovType, Policies, PolicyKey, Triple } from './types';

export interface GovDef {
  id: GovType; label: string; blurb: string;
  democracy: boolean;
  limits: Record<PolicyKey, [number, number]>;
  defaults: Policies;
  weights: Triple;        // whose approval matters for the regime
  outputMult: number;     // structural productivity
  innovation: number;     // multiplier on investment attractiveness
  admin: number;          // administrative cost as share of GDP
  stateRevenue: number;   // share of GDP taken as state-enterprise revenue
  fullEmployment: number; // job-capacity multiplier
  equality: number;       // pushes class mobility toward the middle
  corruption: number;     // share of GDP leaking from treasury
  stabilityNote: string;
}

type CoreKey = 'corpTax' | 'incomeTax' | 'subsidies' | 'tariffs' | 'envLaw' | 'censorship' | 'welfare' | 'military';
type RawGov = Omit<GovDef, 'limits' | 'defaults'> & { limits: Record<CoreKey, [number, number]>; defaults: Record<CoreKey, number> };
const RAW: Record<GovType, RawGov> = {
  capitalism: {
    id: 'capitalism', label: 'Capitalism', democracy: true,
    blurb: 'Market economy with elections every 4 years. Investment flows to low taxes and light regulation; inequality is the price.',
    limits: { corpTax: [5, 45], incomeTax: [5, 45], subsidies: [0, 60], tariffs: [0, 50], envLaw: [0, 80], censorship: [0, 35], welfare: [0, 60], military: [5, 70] },
    defaults: { corpTax: 22, incomeTax: 24, subsidies: 12, tariffs: 10, envLaw: 25, censorship: 5, welfare: 25, military: 30 },
    weights: [0.35, 0.4, 0.25], outputMult: 1.06, innovation: 1.2, admin: 0.04, stateRevenue: 0, fullEmployment: 1, equality: -0.4, corruption: 0.005,
    stabilityNote: 'Approval-driven. Lose an election (<45% approval) and the opposition swings the country.',
  },
  socialDemocracy: {
    id: 'socialDemocracy', label: 'Social Democracy', democracy: true,
    blurb: 'Mixed economy with strong welfare and regulation. Higher taxes buy broad approval and low unrest.',
    limits: { corpTax: [15, 60], incomeTax: [20, 60], subsidies: [0, 60], tariffs: [0, 50], envLaw: [20, 100], censorship: [0, 20], welfare: [40, 100], military: [5, 60] },
    defaults: { corpTax: 30, incomeTax: 38, subsidies: 14, tariffs: 8, envLaw: 65, censorship: 3, welfare: 62, military: 18 },
    weights: [0.5, 0.4, 0.1], outputMult: 1.0, innovation: 1.0, admin: 0.045, stateRevenue: 0, fullEmployment: 1.04, equality: 0.5, corruption: 0.002,
    stabilityNote: 'Approval-driven. Voters punish deficits and pollution.',
  },
  communism: {
    id: 'communism', label: 'Communism', democracy: false,
    blurb: 'Centralised production and allocation. Stable jobs and equality, but weaker innovation and heavy censorship.',
    limits: { corpTax: [40, 90], incomeTax: [10, 60], subsidies: [20, 100], tariffs: [10, 80], envLaw: [0, 70], censorship: [40, 100], welfare: [30, 100], military: [20, 90] },
    defaults: { corpTax: 48, incomeTax: 20, subsidies: 55, tariffs: 35, envLaw: 25, censorship: 62, welfare: 55, military: 45 },
    weights: [0.6, 0.2, 0.2], outputMult: 0.96, innovation: 0.78, admin: 0.08, stateRevenue: 0.06, fullEmployment: 1.16, equality: 1.0, corruption: 0.012,
    stabilityNote: 'Party loyalty and central allocation keep order; collapse of the Working class base brings reform or revolution.',
  },
  dictatorship: {
    id: 'dictatorship', label: 'Dictatorship', democracy: false,
    blurb: 'Rule through the military and suppression. No elections; the army\'s loyalty is the only vote that counts.',
    limits: { corpTax: [5, 70], incomeTax: [5, 70], subsidies: [0, 80], tariffs: [0, 80], envLaw: [0, 60], censorship: [40, 100], welfare: [0, 60], military: [40, 100] },
    defaults: { corpTax: 28, incomeTax: 26, subsidies: 25, tariffs: 25, envLaw: 8, censorship: 78, welfare: 12, military: 72 },
    weights: [0.2, 0.25, 0.55], outputMult: 0.97, innovation: 0.85, admin: 0.05, stateRevenue: 0.04, fullEmployment: 1.06, equality: -0.8, corruption: 0.035,
    stabilityNote: 'Military loyalty and suppression hold power. A disloyal army means a coup.',
  },
  feudalMonarchy: {
    id: 'feudalMonarchy', label: 'Feudal Monarchy', democracy: false,
    blurb: 'Lords hold the land and the crown holds the lords. Peasants farm, nobles tax them, and loyalty is sworn rather than voted.',
    limits: { corpTax: [10, 50], incomeTax: [10, 70], subsidies: [0, 40], tariffs: [0, 50], envLaw: [0, 30], censorship: [20, 80], welfare: [0, 30], military: [30, 90] },
    defaults: { corpTax: 20, incomeTax: 35, subsidies: 8, tariffs: 20, envLaw: 5, censorship: 45, welfare: 8, military: 55 },
    weights: [0.15, 0.25, 0.6], outputMult: 0.92, innovation: 0.6, admin: 0.03, stateRevenue: 0.03, fullEmployment: 1.05, equality: -1.0, corruption: 0.02,
    stabilityNote: 'Held together by noble loyalty and the levy. Famine and harsh tithes breed peasant revolts.',
  },
  merchantRepublic: {
    id: 'merchantRepublic', label: 'Merchant Republic', democracy: true,
    blurb: 'Guild houses and trading families elect the council. Trade and craft flourish; the poor have little voice.',
    limits: { corpTax: [5, 45], incomeTax: [5, 50], subsidies: [0, 50], tariffs: [0, 40], envLaw: [0, 40], censorship: [0, 50], welfare: [0, 45], military: [10, 70] },
    defaults: { corpTax: 18, incomeTax: 22, subsidies: 14, tariffs: 8, envLaw: 8, censorship: 20, welfare: 14, military: 25 },
    weights: [0.15, 0.45, 0.4], outputMult: 1.03, innovation: 1.1, admin: 0.035, stateRevenue: 0, fullEmployment: 1, equality: -0.2, corruption: 0.01,
    stabilityNote: 'Council approval decides. Lose the guilds and the council falls to a strongman.',
  },
  absoluteMonarchy: {
    id: 'absoluteMonarchy', label: 'Absolute Monarchy', democracy: false,
    blurb: 'One crown, one court, one law. A standing army and a loyal bureaucracy centralise taxes and build the state.',
    limits: { corpTax: [10, 60], incomeTax: [10, 70], subsidies: [0, 70], tariffs: [0, 70], envLaw: [0, 35], censorship: [30, 90], welfare: [0, 40], military: [40, 100] },
    defaults: { corpTax: 24, incomeTax: 30, subsidies: 22, tariffs: 25, envLaw: 6, censorship: 60, welfare: 10, military: 68 },
    weights: [0.2, 0.25, 0.55], outputMult: 0.97, innovation: 0.8, admin: 0.05, stateRevenue: 0.04, fullEmployment: 1.06, equality: -0.7, corruption: 0.025,
    stabilityNote: 'The army and the court hold power. Defeat, famine or an empty treasury invite revolt.',
  },
};

/** New levers every government shares, with per-government limits/defaults (default span 0-100). */
const EXTRA_KEYS = ['familyPlanning', 'childBenefits', 'peasantTreatment', 'publicHealth', 'education', 'infrastructure', 'parks'] as const;
const EXTRA_DEFAULT: Record<typeof EXTRA_KEYS[number], number> = { familyPlanning: 55, childBenefits: 15, peasantTreatment: 40, publicHealth: 25, education: 25, infrastructure: 30, parks: 15 };
const EXTRA_BY_GOV: Partial<Record<GovType, Partial<Record<typeof EXTRA_KEYS[number], { lim?: [number, number]; def: number }>>>> = {
  feudalMonarchy: { peasantTreatment: { lim: [0, 45], def: 15 }, education: { lim: [0, 40], def: 8 }, familyPlanning: { lim: [30, 100], def: 70 }, publicHealth: { lim: [0, 60], def: 10 } },
  absoluteMonarchy: { peasantTreatment: { lim: [0, 60], def: 25 }, education: { lim: [0, 70], def: 18 }, infrastructure: { def: 45 }, familyPlanning: { lim: [20, 100], def: 62 } },
  merchantRepublic: { peasantTreatment: { lim: [15, 100], def: 48 }, education: { def: 30 }, infrastructure: { def: 38 } },
  capitalism: { peasantTreatment: { lim: [35, 100], def: 55 }, education: { def: 32 }, publicHealth: { def: 28 } },
  socialDemocracy: { peasantTreatment: { lim: [55, 100], def: 78 }, education: { lim: [30, 100], def: 62 }, publicHealth: { lim: [35, 100], def: 62 }, childBenefits: { def: 48 }, parks: { def: 35 } },
  communism: { peasantTreatment: { lim: [40, 100], def: 62 }, education: { lim: [25, 100], def: 55 }, publicHealth: { lim: [30, 100], def: 55 }, familyPlanning: { def: 60 }, infrastructure: { def: 50 } },
  dictatorship: { peasantTreatment: { lim: [0, 55], def: 25 }, education: { lim: [0, 70], def: 22 }, familyPlanning: { def: 60 }, parks: { lim: [0, 60], def: 8 } },
};
export const GOVS = Object.fromEntries((Object.keys(RAW) as GovType[]).map((id) => {
  const g = RAW[id] as unknown as GovDef;
  const limits = { ...g.limits } as Record<PolicyKey, [number, number]>, defaults = { ...g.defaults } as Policies;
  for (const k of EXTRA_KEYS) {
    const o = EXTRA_BY_GOV[id]?.[k];
    limits[k] = o?.lim ?? [0, 100]; defaults[k] = o?.def ?? EXTRA_DEFAULT[k];
  }
  return [id, { ...g, limits, defaults }];
})) as Record<GovType, GovDef>;
export const GOV_LIST = Object.values(GOVS);
/** Systems of rule that exist in each age: the old orders before Era III, the modern four after. */
export const EARLY_GOVS: GovType[] = ['feudalMonarchy', 'merchantRepublic', 'absoluteMonarchy'];
export const MODERN_GOVS: GovType[] = ['capitalism', 'socialDemocracy', 'communism', 'dictatorship'];
export const govsForEra = (era: number): GovDef[] => (era >= 3 ? MODERN_GOVS : EARLY_GOVS).map((g) => GOVS[g]);

export function clampPolicies(gov: GovType, p: Policies): Policies {
  const out = { ...p };
  (Object.keys(out) as PolicyKey[]).forEach((k) => {
    const [a, b] = GOVS[gov].limits[k];
    out[k] = Math.min(b, Math.max(a, Math.round(out[k])));
  });
  return out;
}
