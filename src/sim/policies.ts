import type { PolicyKey, Policies } from './types';

export interface PolicyMeta { key: PolicyKey; label: string; unit: string; desc: string; goodWhenHigh?: boolean }
export const POLICY_META: PolicyMeta[] = [
  { key: 'corpTax', label: 'Corporate Tax', unit: '%', desc: 'Raises revenue; high rates push firms (and investment) abroad and anger the Elite.' },
  { key: 'incomeTax', label: 'Income Tax', unit: '%', desc: 'Raises revenue from wages; squeezes Working and Middle class approval.' },
  { key: 'subsidies', label: 'Subsidies', unit: '%', desc: 'Supports industry and jobs; costs treasury, fuels inflation.' },
  { key: 'tariffs', label: 'Trade Tariffs', unit: '%', desc: 'Protects local firms and raises revenue, but throttles trade flows and relations.' },
  { key: 'envLaw', label: 'Environmental Laws', unit: '', desc: 'Cuts smog and disease; raises compliance costs and discourages heavy industry.' },
  { key: 'censorship', label: 'Censorship', unit: '', desc: 'Suppresses protest; angers every class and erodes long-term approval.' },
  { key: 'welfare', label: 'Welfare', unit: '', desc: 'Lifts Working-class approval and mobility; expensive.' },
  { key: 'military', label: 'Military Spending', unit: '', desc: 'Secures loyalty and deters rivals; drains treasury.' },
];
export const POLICY_KEYS = POLICY_META.map((p) => p.key);
export const policyLabel = (k: PolicyKey) => POLICY_META.find((p) => p.key === k)!.label;

export function clonePolicies(p: Policies): Policies { return { ...p }; }
