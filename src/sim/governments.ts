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

export const GOVS: Record<GovType, GovDef> = {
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
};
export const GOV_LIST = Object.values(GOVS);

export function clampPolicies(gov: GovType, p: Policies): Policies {
  const out = { ...p };
  (Object.keys(out) as PolicyKey[]).forEach((k) => {
    const [a, b] = GOVS[gov].limits[k];
    out[k] = Math.min(b, Math.max(a, Math.round(out[k])));
  });
  return out;
}
