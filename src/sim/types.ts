// Pure data types for the simulation. No DOM / three.js imports allowed in src/sim.

export type GovType = 'capitalism' | 'communism' | 'dictatorship' | 'socialDemocracy' | 'feudalMonarchy' | 'merchantRepublic' | 'absoluteMonarchy';
export type PolicyKey =
  | 'corpTax' | 'incomeTax' | 'subsidies' | 'tariffs'
  | 'envLaw' | 'censorship' | 'welfare' | 'military'
  | 'familyPlanning' | 'childBenefits' | 'peasantTreatment' | 'publicHealth' | 'education' | 'infrastructure' | 'parks';
export type Policies = Record<PolicyKey, number>; // every lever is 0..100
export type Triple = [number, number, number]; // Working, Middle, Elite
export const CLASS_NAMES = ['Working', 'Middle', 'Elite'] as const;

export type Biome = 'coast' | 'plains' | 'mountain' | 'desert' | 'forest' | 'highland';

export interface Modifier {
  label: string;
  days: number;
  outputMult?: number;
  approval?: number;       // flat shift to all class approvals (target)
  pollutionMult?: number;
  unrest?: number;         // flat shift to unrest target
  treasuryPerDay?: number; // fraction of GDP/yr applied daily
  tradeMult?: number;
  popGrowth?: number;      // annual rate delta
}

export interface Region {
  id: number;
  gx: number; gy: number;       // coarse position (for naming)
  nation: number;
  name: string;
  biome: Biome;
  fertility: number; minerals: number;
  coast: boolean; port: boolean;
  seismic: number; weather: number;
  cx: number; cz: number;       // city centre (world units, centred on origin)
  px: number; pz: number;       // port position
  pop: Triple;                  // millions
  industry: number;             // 0..12 factory units
  build: number;                // 0..10 city development
  pollution: number;            // 0..1
  unrest: number;               // 0..1
  output: number;               // annualised $B
  unemployment: number;
  strike: number;               // days left
  quake: number;                // days of disaster aftermath
  // ---- demography & urban form (see eras.ts / demography.ts / urban.ts)
  settled: boolean;             // false until colonised; unsettled regions hold no people
  imr: number;                  // infant mortality rate 0..1 (display + model)
  capacity: number;             // carrying capacity in persons (cached monthly)
  roadTier: 1 | 2 | 3 | 4;
  density: number;              // 0..1 of the road-tier capacity
  tier: 1 | 2 | 3 | 4 | 5;      // building level / wealth
  landValue: number;            // 0..100
  education: number;            // 0..100
  services: { health: number; edu: number; parks: number; transit: number; power: number }; // 0..1
  zones: [number, number, number, number]; // residential, commercial, industrial, office shares
  form: 'grid' | 'riverAligned' | 'hillVillas';
  buildings: Record<string, number>;   // archetype id -> count (derived)
  urbanVersion: number;         // bumps whenever buildings/roads change: renderer dirty flag
  river: boolean;               // a river crosses the region
}

export interface Nation {
  id: number; name: string; color: string;
  gov: GovType; isPlayer: boolean;
  policies: Policies;
  treasury: number; gdp: number; pop: number;
  approval: Triple; approvalTotal: number;
  stability: number; militaryLoyalty: number;
  inflation: number; unemployment: number;
  pollution: number; unrest: number;
  baseWage: number; wageIndex: number;
  food: number; tradeBoost: number;
  income: number; spending: number;  // annualised $B
  techs: string[]; research: { id: string; left: number; total: number } | null;
  mods: Modifier[];
  capital: number;
  hist: { gdp: number[]; pop: number[]; stab: number[]; treasury: number[]; approval: number[] };
  lowStabDays: number; lowLoyaltyDays: number;
  lastElection: number; lastGovChange: number;
  scramble: number;       // days firms are scrambling for suppliers
  relocCount: Record<number, number>;
  lastNews: Record<string, number>;
  researchIdle?: number;
  era?: number;
  reformed?: boolean;    // already passed through the Era III reform
}

export interface NewsItem {
  id: number; day: number; text: string;
  kind: 'info' | 'good' | 'bad' | 'crisis';
  region?: number; nation?: number;
}

export interface Fx {
  treasuryPct?: number; popPct?: number; approval?: number; unrest?: number;
  industryDelta?: number; buildDelta?: number; mineralsBoost?: number; relation?: number;
  mods?: Modifier[];
}
export interface DilemmaOption { label: string; desc: string; fx: Fx }
export interface Dilemma {
  id: number; kind: 'pandemic' | 'recession' | 'resource' | 'disaster';
  title: string; text: string; nation: number; region?: number;
  options: DilemmaOption[];
}

export interface SimState {
  seed: number; rng: number;
  day: number;
  regions: Region[];
  adj: number[][];           // region adjacency graph (shared borders)
  nations: Nation[];
  relations: number[][];     // -100..100
  sanctions: number[][];     // sanctions[a][b]: level a imposes on b (0..1)
  tradePacts: boolean[][];
  defensePacts: boolean[][];
  tradeFlow: number[][];     // smoothed $B/yr
  player: number;
  news: NewsItem[]; newsId: number;
  pendingDilemma: Dilemma | null; dilemmaId: number;
  nextCrisis: number;
  speedLock?: boolean;
  /** Per-world tuning chosen in the menu. Absent in older saves (treated as 1). */
  settings?: { disasterFreq: number; growth: number };
}

export type Command =
  | { type: 'setPolicies'; nation: number; policies: Partial<Policies> }
  | { type: 'switchGov'; nation: number; gov: GovType }
  | { type: 'sanction'; from: number; to: number; level: number }
  | { type: 'treaty'; a: number; b: number; kind: 'trade' | 'defense' | 'cancelTrade' | 'cancelDefense' }
  | { type: 'research'; nation: number; tech: string }
  | { type: 'resolveDilemma'; option: number };

export type SimEvent =
  | { type: 'news'; item: NewsItem }
  | { type: 'disaster'; region: number; kind: string }
  | { type: 'dilemma'; dilemma: Dilemma }
  | { type: 'regime'; nation: number; gov: GovType }
  | { type: 'era'; nation: number; era: number };

export const DAYS_PER_YEAR = 360;
export const START_YEAR = 1450;
export function dateOf(day: number) {
  const year = START_YEAR + Math.floor(day / DAYS_PER_YEAR);
  const doy = day % DAYS_PER_YEAR;
  return { year, month: Math.floor(doy / 30), dom: (doy % 30) + 1 };
}
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateString(day: number) {
  const d = dateOf(day);
  return `${d.dom} ${MONTHS[d.month]} ${d.year}`;
}
