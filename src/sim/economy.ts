import { clamp } from './rng';
import { GOVS } from './governments';
import type { Ctx } from './events';
import { newsOnce } from './events';
import { POP_UNIT as U, eraProd } from './eras';
import { demography } from './demography';
import type { Nation, Region, SimState } from './types';
import { DAYS_PER_YEAR } from './types';

export const regionPop = (r: Region) => r.pop[0] + r.pop[1] + r.pop[2];
export const hasTech = (n: Nation, id: string) => n.techs.includes(id);

export function modSum(n: Nation, f: (m: Nation['mods'][number]) => number | undefined, base = 0, mult = false) {
  let v = mult ? 1 : base;
  for (const m of n.mods) { const x = f(m); if (x !== undefined) v = mult ? v * x : v + x; }
  return v;
}

/** Effective environmental strictness 0..1 (lobbying can erode enforcement via pollutionMult mods). */
export const envStrict = (n: Nation) => clamp(n.policies.envLaw / 100, 0, 1);

export function nationRegions(s: SimState, id: number) { return s.regions.filter((r) => r.nation === id); }

/** Per-region production, pollution, population dynamics and unrest. Runs every day. */
export function stepRegions(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const gov = GOVS[n.gov];
    const regs = nationRegions(s, n.id);
    const outMult = modSum(n, (m) => m.outputMult, 1, true);
    const pollMult = modSum(n, (m) => m.pollutionMult, 1, true);
    const unrestShift = modSum(n, (m) => m.unrest, 0);
    const popGrowthMod = modSum(n, (m) => m.popGrowth, 0);
    const auto = hasTech(n, 'automation'), rail = hasTech(n, 'rail') || hasTech(n, 'railways'), green = hasTech(n, 'renewables'), agri = hasTech(n, 'agritech');
    const env = envStrict(n);
    let gdp = 0, pop = 0, food = 0, need = 0, jobsTot = 0, laborTot = 0, pollSum = 0, unrestSum = 0, wageNum = 0, wageDen = 0;
    const pol = n.policies;

    for (const r of regs) {
      if (!r.settled) { r.output = 0; continue; }
      const totalP = r.pop[0] + r.pop[1] + r.pop[2];
      const w = r.pop[0] / U, m = r.pop[1] / U, e = r.pop[2] / U;
      const total = w + m + e;
      const ptr = pol.peasantTreatment / 100;
      // ---- employment
      const jobs = (r.industry * 0.45 + r.fertility * 0.8 * (agri ? 1.1 : 1) + r.build * 0.3 + 0.12 + m * 0.9 + e * 0.6) * (1 + pol.subsidies / 100 * 0.2) * gov.fullEmployment * (auto ? 0.86 : 1) * (r.strike > 0 ? 0.8 : 1);
      const labor = w + 0.7 * m;
      r.unemployment = clamp(1 - jobs / Math.max(1e-6, labor), 0, 0.5);
      // ---- production ($B / yr)
      const desertPenalty = r.biome === 'desert' ? (agri ? 0.8 : 0.45) : 1;
      const agrO = 3.2 * r.fertility * w * desertPenalty * (agri ? 1.25 : 1);
      const indO = r.industry * (1 + r.minerals * 0.6) * 9 * (1 - 0.14 * env) * (auto ? 1.22 : 1) * (r.strike > 0 ? 0.55 : 1);
      const svcO = (m * 14 + e * 22) * (1 + r.build * 0.05) * gov.innovation ** 0.5 * (1 + Math.min(4, r.buildings.mall ?? 0) * 0.04);
      let out = (agrO + indO + svcO) * gov.outputMult * outMult * (1 - 0.15 * r.pollution) * (rail ? 1.05 : 1) * eraProd(totalP) * (0.92 + 0.16 * ptr);
      out *= 1 + n.tradeBoost * (r.coast ? 1.6 : 0.6);
      if (r.quake > 0) { out *= 0.8; r.quake--; }
      r.output = out;
      gdp += out; pop += totalP;
      food += agrO * 1.8 + 0.2 * total; need += total * 0.55;
      jobsTot += Math.min(jobs, labor); laborTot += labor;
      wageNum += (out / eraProd(totalP)) * 0.5 * (1 - r.unemployment); wageDen += labor;

      // ---- pollution
      const gen = r.industry * 0.00075 * (1 - 0.85 * env) * pollMult * (green ? 0.5 : 1) * (auto ? 1.1 : 1) * clamp(1 + (r.buildings.coalPlant ?? 0) * 0.35 - (r.buildings.solarWind ?? 0) * 0.3, 0.5, 1.8) + r.build * 0.0001;
      const clean = 0.006 + 0.008 * env;
      r.pollution = clamp(r.pollution + gen - r.pollution * clean, 0, 1);

      // ---- unrest
      const suppress = (pol.censorship * 0.5 + pol.military * 0.5) / 100 * 0.7;
      const target = clamp(((60 - n.approval[0]) / 60) * 0.85 + r.unemployment * 1.1 + r.pollution * 0.25 + unrestShift + (r.strike > 0 ? 0.15 : 0) + (n.inflation > 7 ? 0.08 : 0) - suppress * 0.55 + (auto ? 0.04 : 0) + Math.max(0, 0.5 - ptr) * 0.3 + Math.max(0, 22 - pol.corpTax) / 100 * 0.3 * (1 - pol.welfare / 150), 0, 1);
      r.unrest = clamp(r.unrest + (target - r.unrest) * 0.05, 0, 1);
      if (r.strike > 0) r.strike--;
      pollSum += r.pollution; unrestSum += r.unrest;

      // ---- demographics: growth, class mobility
      const dem = demography(r, n, n.food, popGrowthMod, s.settings?.growth ?? 1);
      r.imr = dem.imr;
      const edu = 1 + pol.welfare / 100 + pol.education / 200 + (gov.innovation - 1);
      const up1 = w * 0.00003 * edu * (r.unemployment < 0.15 ? 1 : 0.4);
      const up2 = m * 0.000012 * (1 - pol.corpTax / 120) * (gov.equality < 0 ? 1.8 : 0.6);
      const down = (m * 0.00002 + e * 0.00005) * (gov.equality > 0 ? 1.4 : 0.8) * (n.unemployment > 0.12 ? 2 : 1);
      let nw = w * (1 + dem.g[0]) - up1 + down * 0.6 + e * 0.00002 * gov.equality;
      let nm = m * (1 + dem.g[1]) + up1 - up2 - down * 0.5 - e * 0.00001 * Math.max(0, gov.equality);
      let ne = e * (1 + dem.g[2] * 0.5) + up2 - down * 0.1;
      if (gov.equality > 0.4) { ne -= e * 0.00003; nm += e * 0.00003; }
      r.pop[0] = Math.max(0, nw * U); r.pop[1] = Math.max(0, nm * U); r.pop[2] = Math.max(0, ne * U);
      if (r.pop[0] + r.pop[1] + r.pop[2] < 1.5) { r.pop = [0, 0, 0]; r.settled = false; r.industry = 0; }
      // ---- city growth tracks population and prosperity
      const prosperity = clamp((out / Math.max(0.0004, total)) / 14, 0.3, 2);
      const buildTarget = clamp(Math.sqrt(total) * 1.6 * (0.55 + 0.45 * prosperity) + r.industry * 0.1, 0.4, 10);
      r.build += (buildTarget - r.build) * 0.004;
    }
    // ---- nation aggregates
    n.gdp = gdp; n.pop = pop;
    n.food = clamp(food / Math.max(0.01, need), 0.3, 1.6);
    n.unemployment = laborTot > 0 ? 1 - jobsTot / laborTot : 0;
    n.pollution = pollSum / Math.max(1, regs.length);
    n.unrest = unrestSum / Math.max(1, regs.length);
    const wage = (wageNum / Math.max(1e-6, wageDen)) * (1 - pol.incomeTax / 130);
    if (n.baseWage <= 0) n.baseWage = wage;
    n.wageIndex = wage / n.baseWage;

    // ---- fiscal
    const corpBase = 0.25 * gdp, wageBase = 0.5 * gdp * (1 + Math.max(0, 0.5 - pol.peasantTreatment / 100) * 0.3);
    const compliance = 1 - 0.2 * Math.min(1, n.scramble / 90);
    const rev = corpBase * pol.corpTax / 100 * compliance + wageBase * pol.incomeTax / 100
      + gdp * gov.stateRevenue + totalImports(s, n.id) * pol.tariffs / 100 * 0.5;
    const spend = gdp * (pol.welfare / 100 * 0.16 + pol.subsidies / 100 * 0.1 + pol.military / 100 * 0.08 + gov.admin
        + pol.childBenefits / 100 * 0.02 + pol.publicHealth / 100 * 0.03 + pol.education / 100 * 0.03 + pol.infrastructure / 100 * 0.03 + pol.parks / 100 * 0.01)
      + gdp * gov.corruption + Math.max(0, -n.treasury) * 0.03;
    n.income = rev; n.spending = spend;
    n.treasury += (rev - spend) / DAYS_PER_YEAR + modSum(n, (m) => (m.treasuryPerDay ? m.treasuryPerDay * gdp : undefined), 0) / DAYS_PER_YEAR;
    const debtRatio = -n.treasury / Math.max(1, gdp);
    const infTarget = 2 + pol.subsidies * 0.02 + Math.max(0, debtRatio) * 28 + (n.treasury > 0 ? 0 : 1.5) + (n.mods.some((m) => m.treasuryPerDay && m.treasuryPerDay > 0) ? 2 : 0);
    n.inflation += (infTarget - n.inflation) * 0.02;
    n.mods = n.mods.filter((m) => --m.days > 0);
    if (n.scramble > 0) n.scramble--;
    if (n.treasury < -0.1 * gdp) newsOnce(c, n.id, 'debt', 180, `${n.name} sinks into debt crisis; bond markets panic`, 'bad');
    if (n.inflation > 9) newsOnce(c, n.id, 'infl', 200, `Prices spiral in ${n.name}: inflation hits ${n.inflation.toFixed(1)}%`, 'bad');
  }
}

export function totalImports(s: SimState, id: number) {
  let t = 0;
  for (let j = 0; j < s.nations.length; j++) if (j !== id) t += s.tradeFlow[id][j] * 0.5;
  return t;
}
export function totalTrade(s: SimState, id: number) {
  let t = 0;
  for (let j = 0; j < s.nations.length; j++) if (j !== id) t += s.tradeFlow[id][j];
  return t;
}

/** Class approvals, aggregate approval, stability, military loyalty. */
export function stepPolitics(c: Ctx) {
  const s = c.s;
  for (const n of s.nations) {
    const gov = GOVS[n.gov], p = n.policies;
    const wi = n.wageIndex, un = n.unemployment * 100, pol = n.pollution;
    const modAppr = modSum(n, (m) => m.approval, 0);
    const infl = Math.max(0, n.inflation - 4) * 1.4;
    const comm = n.gov === 'communism', dict = n.gov === 'dictatorship' || n.gov === 'absoluteMonarchy' || n.gov === 'feudalMonarchy';
    const malls = s.regions.reduce((k, r) => (r.nation === n.id ? k + Math.min(4, r.buildings.mall ?? 0) : k), 0);
    const tW = 50 + 26 * (wi - 1) + (p.welfare - 30) * 0.3 - (p.incomeTax - 25) * 0.4 + (p.corpTax - 25) * 0.5
      - un * 0.8 - p.censorship * 0.16 - pol * 22 - infl + (p.peasantTreatment - 40) * 0.18 + (p.childBenefits - 15) * 0.05 + (n.gov === 'feudalMonarchy' || n.gov === 'absoluteMonarchy' ? 9 : n.gov === 'merchantRepublic' ? 3 : 0) + (comm ? 9 : 0) + (dict ? -4 : 0) + modAppr + (n.unrest > 0.5 ? -4 : 0);
    const tM = 52 + 18 * (wi - 1) - (p.incomeTax - 25) * 0.5 + (p.welfare - 30) * 0.06 - un * 0.5
      - p.censorship * 0.22 - pol * 16 - infl + (p.corpTax - 25) * 0.05 + (dict ? -5 : 0) + modAppr + Math.min(5, malls * 0.8) + (p.education - 25) * 0.04;
    const tE = 52 - (p.corpTax - 25) * 0.75 - (p.incomeTax - 25) * 0.25 + p.subsidies * 0.1 - (p.envLaw - 40) * 0.12
      - p.censorship * 0.05 - (p.tariffs - 15) * 0.1 + (n.stability - 50) * 0.1 - infl * 0.6 + (comm ? 12 : 0) + (dict ? 10 : 0) + modAppr;
    const t = [tW, tM, tE];
    for (let i = 0; i < 3; i++) n.approval[i] = clamp(n.approval[i] + (clamp(t[i], 0, 100) - n.approval[i]) * 0.04, 0, 100);
    n.approvalTotal = n.approval[0] * gov.weights[0] + n.approval[1] * gov.weights[1] + n.approval[2] * gov.weights[2];

    const loyTarget = clamp(32 + p.military * 0.5 + (n.treasury > 0 ? 8 : -22) - n.unrest * 40 + (dict ? 6 : 0) - p.censorship * 0.05, 0, 100);
    n.militaryLoyalty = clamp(n.militaryLoyalty + (loyTarget - n.militaryLoyalty) * 0.03, 0, 100);

    let stabT: number;
    if (gov.democracy) stabT = 0.65 * n.approvalTotal + 0.35 * (100 - n.unrest * 100);
    else if (dict) stabT = 0.5 * n.militaryLoyalty + 0.25 * (100 - n.unrest * 100) + 0.25 * n.approvalTotal;
    else stabT = 0.45 * n.approvalTotal + 0.35 * (100 - n.unrest * 100) + 0.2 * n.militaryLoyalty;
    n.stability = clamp(n.stability + (stabT - n.stability) * 0.05, 0, 100);
    if (n.unrest > 0.55) newsOnce(c, n.id, 'unrestHigh', 150, `Mass protests sweep ${n.name} as unrest boils over`, 'bad');
  }
}
