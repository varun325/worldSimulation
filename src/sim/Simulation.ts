import { generateWorld, MAX_NATIONS, type World } from './world/worldgen';
import { rand, clamp } from './rng';
import { GOVS, clampPolicies, govsForEra } from './governments';
import { techDef, availableTechs } from './tech';
import { POP_UNIT, nationEra } from './eras';
import { stepUrban } from './urban';
import { carryingCapacity, terrainScore } from './demography';
import { makeMatrix, setSanction, stepDiplomacy, stepTrade, treaty } from './diplomacy';
import { stepRegions, stepPolitics, nationRegions } from './economy';
import { stepCitizens } from './agents/citizens';
import { stepCorporations } from './agents/corporations';
import { stepFactions } from './agents/factions';
import { stepAI, startResearch } from './ai';
import { stepCrises, stepDisasters, resolveDilemma } from './crises';
import { stepRegime, changeGov } from './regime';
import { news, type Ctx } from './events';
import type { Command, GovType, Nation, Policies, SimEvent, SimState } from './types';

/** Setup for one nation. Nations are laid out west-to-east; neighbours are whoever shares a border. */
export interface NationSpec { name?: string; color?: string; gov: GovType; policies?: Partial<Policies> }

export const DEFAULT_NATIONS: NationSpec[] = [
  { name: 'Veridia', color: '#4cc9f0', gov: 'merchantRepublic' },
  { name: 'Nordhaven', color: '#80ed99', gov: 'feudalMonarchy' },
  { name: 'Krasnovia', color: '#ff5d5d', gov: 'absoluteMonarchy' },
  { name: 'Kharzan', color: '#ffca3a', gov: 'feudalMonarchy' },
];
export const NATION_DEFS = DEFAULT_NATIONS;
export const PALETTE = ['#4cc9f0', '#80ed99', '#ff5d5d', '#ffca3a', '#c77dff', '#ff9f6b', '#2ec4b6', '#f48fb1', '#a3b18a', '#e5e5e5', '#8ecae6', '#e9c46a'];
export const NAME_POOL = ['Veridia', 'Nordhaven', 'Krasnovia', 'Kharzan', 'Aurelia', 'Belmora', 'Corvane', 'Dravenna', 'Eskaria', 'Fenmark', 'Galdoria', 'Helvara'];

export function resolveSpecs(specs: NationSpec[]): Required<Pick<NationSpec, 'name' | 'color' | 'gov'>>[] & NationSpec[] {
  return specs.slice(0, MAX_NATIONS).map((d, i) => ({ ...d, name: d.name?.trim() || NAME_POOL[i % NAME_POOL.length] + (i >= NAME_POOL.length ? ` ${i}` : ''), color: d.color || PALETTE[i % PALETTE.length] })) as any;
}

export interface SimOptions {
  seed?: number;
  /** Any number of nations, 1..MAX_NATIONS. Defaults to the four classic nations. */
  nations?: NationSpec[];
  player?: number;
  playerGov?: GovType;
  /** Multiplier on disasters and crisis dilemmas (0.25 calm … 3 chaotic). */
  disasterFrequency?: number;
  /** Multiplier on population/urban growth (0.5 slow … 2 fast). */
  growthSpeed?: number;
}

type Listener = (e: SimEvent) => void;

export class Simulation {
  s: SimState;
  world: World;
  private listeners: Listener[] = [];
  quiet = false;

  constructor(opts: SimOptions | SimState = {}) {
    if ('regions' in opts) {
      this.s = opts;
      this.world = generateWorld(opts.seed, opts.nations.length).world;
    } else {
      const seed = opts.seed ?? 20250101;
      const specs = resolveSpecs(opts.nations?.length ? opts.nations : DEFAULT_NATIONS);
      const g = generateWorld(seed, specs.length);
      this.world = g.world;
      const count = new Set(g.regions.map((r) => r.nation)).size;
      this.s = this.init(seed, g.regions, g.adj, Math.min(opts.player ?? 0, count - 1), opts.playerGov, specs.slice(0, count));
      this.s.settings = { disasterFreq: opts.disasterFrequency ?? 1, growth: opts.growthSpeed ?? 1 };
    }
  }

  /** Pure JSON of the whole simulation (RNG, history buffers, news included). No browser APIs. */
  serialize(): string { return JSON.stringify(this.s); }
  static deserialize(json: string): Simulation { return new Simulation(JSON.parse(json) as SimState); }

  on(fn: Listener) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((l) => l !== fn); }; }
  private emit = (e: SimEvent) => { for (const l of this.listeners) l(e); };
  get ctx(): Ctx { return { s: this.s, world: this.world, emit: this.emit, quiet: this.quiet }; }

  private init(seed: number, regions: SimState['regions'], adj: number[][], player: number, playerGov: GovType | undefined, specs: NationSpec[]): SimState {
    const s: SimState = {
      seed, rng: seed >>> 0, day: 0, regions, adj, nations: [],
      relations: [], sanctions: [], tradePacts: [], defensePacts: [], tradeFlow: [],
      player, news: [], newsId: 0, pendingDilemma: null, dilemmaId: 0, nextCrisis: 420,
    };
    const count = specs.length;
    s.nations = specs.map((d, id) => {
      const gov = id === player && playerGov ? playerGov : d.gov;
      const n: Nation = {
        id, name: d.name!, color: d.color!, gov, isPlayer: id === player,
        policies: clampPolicies(gov, { ...GOVS[gov].defaults, ...(d.policies ?? {}) }),
        treasury: 0, gdp: 0, pop: 0, approval: [55, 55, 55], approvalTotal: 55, stability: 60, militaryLoyalty: 60,
        inflation: 2.2, unemployment: 0.08, pollution: 0, unrest: 0, baseWage: 0, wageIndex: 1, food: 1, tradeBoost: 0.04,
        income: 0, spending: 0, techs: [], research: null, mods: [], capital: -1,
        hist: { gdp: [], pop: [], stab: [], treasury: [], approval: [] },
        lowStabDays: 0, lowLoyaltyDays: 0, lastElection: 0, lastGovChange: -9999, scramble: 0, relocCount: {}, lastNews: {},
      };
      return n;
    });
    s.relations = makeMatrix(count, 0); s.sanctions = makeMatrix(count, 0);
    s.tradePacts = makeMatrix(count, false); s.defensePacts = makeMatrix(count, false); s.tradeFlow = makeMatrix(count, 0);
    for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
      const v = Math.round((rand(s) - 0.4) * 50);
      s.relations[a][b] = s.relations[b][a] = v;
    }
    // populate: every nation begins as ~100 peasants in one to three seed regions; the rest of the land is unsettled
    for (const r of s.regions) { r.settled = false; r.pop = [0, 0, 0]; r.industry = 0; r.build = 0; }
    for (const n of s.nations) {
      const regs = s.regions.filter((r) => r.nation === n.id);
      const score = (r: typeof regs[number]) => terrainScore(r) + (r.coast ? 0.1 : 0) + rand(s) * 0.05;
      const cap = regs.slice().sort((x, y) => score(y) - score(x))[0];
      n.capital = cap.id;
      const nb = s.adj[cap.id].map((i) => s.regions[i]).filter((o) => o.nation === n.id).sort((x, y) => terrainScore(y) - terrainScore(x)).slice(0, 2);
      const seeds = [cap, ...nb];
      const split = [[1], [0.7, 0.3], [0.6, 0.25, 0.15]][seeds.length - 1];
      const gov = GOVS[n.gov];
      const shareE = clamp(gov.weights[2] * 0.1, 0.02, 0.07), shareM = 0.05 + gov.weights[1] * 0.2;
      seeds.forEach((r, i) => {
        const tot = 100 * split[i];
        r.pop = [tot * (1 - shareE - shareM), tot * shareM, tot * shareE];
        r.settled = true; r.industry = 0.02; r.build = 0.4; r.capacity = carryingCapacity(r, n);
      });
    }
    // warm up: one economy pass to set baselines, then fund the treasury
    const c = this.ctxFor(s);
    stepRegions(c);
    for (const n of s.nations) { n.treasury = n.gdp * 0.1; n.baseWage = 0; }
    stepRegions(c);
    for (const n of s.nations) n.treasury = n.gdp * 0.1;
    stepTrade(c);
    for (let i = 0; i < 60; i++) stepTrade(c);
    for (const n of s.nations) { n.approval = [...GOVS[n.gov].weights].map(() => 55) as any; }
    stepUrban(c);
    for (const n of s.nations) this.sample(n);
    s.news = []; s.newsId = 0;
    return s;
  }
  private ctxFor(s: SimState): Ctx { return { s, world: this.world, emit: this.emit, quiet: true }; }

  private sample(n: Nation) {
    const h = n.hist;
    h.gdp.push(n.gdp); h.pop.push(n.pop); h.stab.push(n.stability); h.treasury.push(n.treasury); h.approval.push(n.approvalTotal);
    for (const k of Object.keys(h) as (keyof typeof h)[]) if (h[k].length > 36) h[k].shift();
  }

  /** Advance one day. Returns false if the sim is blocked on a player decision. */
  step(): boolean {
    const s = this.s;
    if (s.pendingDilemma) return false;
    const c = this.ctx;
    s.day++;
    stepRegions(c);
    stepTrade(c);
    stepPolitics(c);
    stepCitizens(c);
    if (s.day % 5 === 0) stepCorporations(c);
    if (s.day % 15 === 0) stepFactions(c);
    if (s.day % 30 === 15) stepUrban(c);
    if (s.day % 30 === 0) { stepDiplomacy(c); stepAI(c); for (const n of s.nations) this.sample(n); }
    stepDisasters(c);
    stepResearch(c);
    stepRegime(c);
    stepCrises(c);
    return true;
  }

  dispatch(cmd: Command): boolean {
    const s = this.s, c = this.ctx;
    switch (cmd.type) {
      case 'setPolicies': {
        const n = s.nations[cmd.nation];
        n.policies = clampPolicies(n.gov, { ...n.policies, ...cmd.policies });
        return true;
      }
      case 'switchGov': {
        const n = s.nations[cmd.nation];
        if (n.gov === cmd.gov || s.day - n.lastGovChange < 720 || !govsForEra(nationEra(s, n)).some((g) => g.id === cmd.gov)) return false;
        changeGov(c, cmd.nation, cmd.gov, `leadership reforms the state`);
        return true;
      }
      case 'sanction': setSanction(c, cmd.from, cmd.to, clamp(cmd.level, 0, 1)); return true;
      case 'treaty': return treaty(c, cmd.a, cmd.b, cmd.kind);
      case 'research': return startResearch(c, cmd.nation, cmd.tech);
      case 'resolveDilemma': resolveDilemma(c, cmd.option); return true;
    }
  }

  regionsOf(nation: number) { return nationRegions(this.s, nation); }
}

/** Daily research effort: more people and schools mean faster discovery. */
export function researchRate(s: SimState, n: Nation) {
  const univ = s.regions.reduce((k, r) => (r.nation === n.id ? k + (r.buildings.university ?? 0) : k), 0);
  const base = Math.sqrt(n.pop / 200) * (1 + n.policies.education / 100 * 0.8) * (1 + Math.min(0.5, univ * 0.18)) * GOVS[n.gov].innovation ** 0.5;
  return clamp(base, 0.3, 14) * (n.techs.includes('printing') ? 1.15 : 1) * (n.policies.subsidies > 50 ? 1.2 : 1);
}

function stepResearch(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    if (n.research) {
      n.researchIdle = 0;
      n.research.left -= researchRate(s, n);
      if (n.research.left <= 0) {
        const t = techDef(n.research.id);
        n.techs.push(t.id); n.research = null;
        news(c, `${n.name} completes ${t.label}`, 'good', { nation: n.id });
      }
    } else if (s.day % 30 === 0) {
      // scholars pick the next discovery on their own; the player has 90 days to choose first
      n.researchIdle = (n.researchIdle ?? 0) + 30;
      if (n.researchIdle > (n.isPlayer ? 90 : 0)) {
        const next = availableTechs(n.techs, nationEra(s, n))[0];
        if (next && startResearch(c, n.id, next.id) && n.isPlayer) news(c, `Court scholars begin work on ${next.label}`, 'info', { nation: n.id });
      }
    }
  }
}
