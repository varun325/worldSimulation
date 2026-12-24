import { chance, pick, rand, randRange } from './rng';
import { news, type Ctx } from './events';
import type { Dilemma, DilemmaOption, Fx } from './types';

export function applyFx(c: Ctx, nationId: number, fx: Fx, regionId?: number) {
  const s = c.s, n = s.nations[nationId];
  if (fx.treasuryPct) n.treasury += fx.treasuryPct / 100 * n.gdp;
  const regs = s.regions.filter((r) => r.nation === nationId);
  if (fx.popPct) for (const r of regs) for (let i = 0; i < 3; i++) r.pop[i] *= 1 + fx.popPct / 100;
  if (fx.approval) for (let i = 0; i < 3; i++) n.approval[i] = Math.max(0, Math.min(100, n.approval[i] + fx.approval));
  if (fx.unrest) for (const r of regs) r.unrest = Math.max(0, Math.min(1, r.unrest + fx.unrest));
  const target = regionId !== undefined ? s.regions[regionId] : undefined;
  if (target) {
    if (fx.industryDelta) target.industry = Math.max(0, target.industry + fx.industryDelta);
    if (fx.buildDelta) target.build = Math.max(0.3, target.build + fx.buildDelta);
    if (fx.mineralsBoost) target.minerals = Math.min(1, target.minerals + fx.mineralsBoost);
  }
  if (fx.mods) for (const m of fx.mods) n.mods.push({ ...m });
}

function pandemic(c: Ctx, nation: number): Dilemma {
  return {
    id: ++c.s.dilemmaId, kind: 'pandemic', nation, title: 'Pandemic: a novel virus is spreading',
    text: 'Hospitals are filling up worldwide. How do you respond?',
    options: [
      { label: 'Hard lockdown', desc: 'Output −12% for 3 months, few deaths, mild approval hit.', fx: { popPct: -0.1, approval: -3, mods: [{ label: 'Lockdown', days: 90, outputMult: 0.88, treasuryPerDay: -0.012 }] } },
      { label: 'Targeted measures', desc: 'Output −6% for 4 months, moderate deaths.', fx: { popPct: -0.6, approval: -2, mods: [{ label: 'Targeted measures', days: 120, outputMult: 0.94 }] } },
      { label: 'Keep the economy open', desc: 'Output −2%, many deaths, unrest and anger rise for a year.', fx: { popPct: -1.8, approval: -5, unrest: 0.08, mods: [{ label: 'Open economy during pandemic', days: 240, outputMult: 0.98, approval: -4, unrest: 0.04 }] } },
    ],
  };
}
function recession(c: Ctx, nation: number): Dilemma {
  return {
    id: ++c.s.dilemmaId, kind: 'recession', nation, title: 'Global recession hits',
    text: 'Credit markets seize up and world demand collapses.',
    options: [
      { label: 'Stimulus spending', desc: 'Treasury −5% of GDP; shallower slump, inflation runs hotter.', fx: { treasuryPct: -5, mods: [{ label: 'Stimulus', days: 240, outputMult: 0.97, treasuryPerDay: 0.0, approval: 3 }, { label: 'Stimulus inflation', days: 300, treasuryPerDay: 0.004 }] } },
      { label: 'Austerity', desc: 'Treasury +3% of GDP; Working class turns angry, deeper slump.', fx: { treasuryPct: 3, approval: -6, mods: [{ label: 'Austerity slump', days: 300, outputMult: 0.93, unrest: 0.06 }] } },
      { label: 'Let markets clear', desc: 'Sharp, short recession; Elite shrugs, Workers suffer.', fx: { mods: [{ label: 'Market correction', days: 150, outputMult: 0.9 }], approval: -3 } },
    ],
  };
}
function resource(c: Ctx, nation: number, region: number): Dilemma {
  const r = c.s.regions[region];
  return {
    id: ++c.s.dilemmaId, kind: 'resource', nation, region, title: `Resource discovery in ${r.name}`,
    text: `Surveyors found vast mineral deposits in ${r.name}. Who gets to exploit them?`,
    options: [
      { label: 'State-run mining', desc: 'Industry +2.5 there, big pollution, state revenue.', fx: { industryDelta: 2.5, mineralsBoost: 0.25, treasuryPct: 1, mods: [{ label: 'Mining pollution', days: 360, pollutionMult: 1.5 }] } },
      { label: 'Auction to private firms', desc: 'Treasury +4% of GDP, moderate expansion, Elite happy.', fx: { industryDelta: 1.2, mineralsBoost: 0.2, treasuryPct: 4, approval: 1 } },
      { label: 'Preserve as nature reserve', desc: 'No extraction; approval +4, cleaner air for a year.', fx: { approval: 4, mods: [{ label: 'Green legacy', days: 360, pollutionMult: 0.8, approval: 1 }] } },
    ],
  };
}
function disaster(c: Ctx, nation: number, region: number): Dilemma {
  const r = c.s.regions[region];
  return {
    id: ++c.s.dilemmaId, kind: 'disaster', nation, region, title: `Catastrophe strikes ${r.name}`,
    text: `A devastating ${r.seismic > r.weather ? 'earthquake' : 'superstorm'} has flattened parts of ${r.name}. Rescue crews await your orders.`,
    options: [
      { label: 'Massive reconstruction', desc: 'Treasury −4% of GDP; rebuild the region stronger.', fx: { treasuryPct: -4, buildDelta: 0.5, approval: 4 } },
      { label: 'Minimal aid', desc: 'Cheap, but the region stays damaged and angry.', fx: { buildDelta: -1.2, unrest: 0.15, approval: -3, popPct: -0.4, mods: [{ label: 'Neglected disaster zone', days: 200, unrest: 0.05 }] } },
      { label: 'Request foreign aid', desc: 'Moderate costs; relations change, treasury −1.5%.', fx: { treasuryPct: -1.5, buildDelta: -0.3, relation: 6, approval: 1 } },
    ],
  };
}

/** AI nations pick options automatically (cautious by default, austere if broke, open if authoritarian). */
export function aiPick(c: Ctx, nation: number, d: DilemmaOption[]): number {
  const n = c.s.nations[nation];
  if (n.gov === 'dictatorship') return Math.min(d.length - 1, n.treasury < 0 ? 1 : 0);
  if (n.treasury < 0 && d.length > 1) return 1;
  return Math.floor(rand(c.s) * d.length);
}

export function stepCrises(c: Ctx) {
  const s = c.s;
  if (c.quiet || s.day < s.nextCrisis || s.pendingDilemma) return;
  s.nextCrisis = s.day + Math.floor(randRange(s, 480, 960) / (s.settings?.disasterFreq || 1));
  const kind = pick(s, ['pandemic', 'recession', 'resource', 'disaster', 'resource', 'disaster'] as const);
  const player = s.player;
  const global = kind === 'pandemic' || kind === 'recession';
  const victim = global ? player : pick(s, s.nations).id;
  const build = (nation: number): Dilemma => {
    if (kind === 'pandemic') return pandemic(c, nation);
    if (kind === 'recession') return recession(c, nation);
    const regs = s.regions.filter((r) => r.nation === nation && r.settled);
    if (kind === 'resource') return resource(c, nation, pick(s, regs.filter((r) => r.minerals > 0.3).concat(regs.slice(0, 1))).id);
    const risky = regs.slice().sort((a, b) => b.seismic + b.weather - (a.seismic + a.weather))[0];
    return disaster(c, nation, risky.id);
  };
  if (global) news(c, kind === 'pandemic' ? 'WHO declares a global pandemic' : 'Global recession: world markets crash', 'crisis');
  // AI nations resolve their own dilemmas immediately
  const targets = global ? s.nations.filter((n) => !n.isPlayer) : victim !== player ? [s.nations[victim]] : [];
  for (const n of targets) {
    const d = build(n.id);
    const o = aiPick(c, n.id, d.options);
    applyFx(c, n.id, d.options[o].fx, d.region);
    if (!global) {
      news(c, kind === 'resource' ? `${n.name} announces major mineral discovery in ${s.regions[d.region!].name}` : `Disaster devastates ${s.regions[d.region!].name} in ${n.name}`, kind === 'resource' ? 'good' : 'crisis', { nation: n.id, region: d.region });
      if (kind === 'disaster') { s.regions[d.region!].quake = 60; c.emit({ type: 'disaster', region: d.region!, kind: 'mega' }); }
    }
  }
  if (global || victim === player) {
    const d = build(player);
    s.pendingDilemma = d;
    if (d.kind === 'disaster' && d.region !== undefined) { s.regions[d.region].quake = 60; c.emit({ type: 'disaster', region: d.region, kind: 'mega' }); }
    c.emit({ type: 'dilemma', dilemma: d });
    news(c, d.title, 'crisis', { nation: player, region: d.region });
  }
}

export function resolveDilemma(c: Ctx, option: number) {
  const s = c.s, d = s.pendingDilemma;
  if (!d) return;
  const o = d.options[Math.max(0, Math.min(d.options.length - 1, option))];
  applyFx(c, d.nation, o.fx, d.region);
  if (o.fx.relation) for (const n of s.nations) if (n.id !== d.nation) { s.relations[d.nation][n.id] = Math.min(100, s.relations[d.nation][n.id] + o.fx.relation); s.relations[n.id][d.nation] = s.relations[d.nation][n.id]; }
  news(c, `${s.nations[d.nation].name} chooses: ${o.label}`, 'info', { nation: d.nation, region: d.region });
  s.pendingDilemma = null;
}

/** Natural disasters: every region rolls daily against its seismic / weather risk. */
export function stepDisasters(c: Ctx) {
  const s = c.s;
  for (const r of s.regions) {
    if (!r.settled) continue;
    if (!chance(s, (r.seismic * 0.00004 + r.weather * 0.00005) * (s.settings?.disasterFreq ?? 1))) continue;
    const quake = r.seismic > r.weather;
    const n = s.nations[r.nation];
    const sev = 0.3 + rand(s) * 0.7;
    r.build = Math.max(0.3, r.build - 1.2 * sev);
    for (let i = 0; i < 3; i++) r.pop[i] *= 1 - 0.01 * sev;
    r.industry = Math.max(0, r.industry - sev);
    r.unrest = Math.min(1, r.unrest + 0.2 * sev);
    r.quake = Math.max(r.quake, 30);
    n.mods.push({ label: quake ? 'Earthquake damage' : 'Storm damage', days: 40, outputMult: 0.99 });
    news(c, `${quake ? 'Earthquake' : 'Violent storms'} strike ${r.name}, ${n.name}`, 'crisis', { region: r.id, nation: n.id });
    c.emit({ type: 'disaster', region: r.id, kind: quake ? 'quake' : 'storm' });
  }
}
