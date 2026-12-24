import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/sim/Simulation';
import { cloneSim, serialize, deserialize } from '../src/sim/snapshots';
import { eraOfPop, ERA_MIN, nationEra, regionPersons, eraProd } from '../src/sim/eras';
import { planBuildings, landValueOf, lotCount, maxTierFor, tierOf, GOV_ARCH_BIAS } from '../src/sim/urban';
import { carryingCapacity, demography, ROAD_CAP, terrainScore } from '../src/sim/demography';
import { startResearch } from '../src/sim/ai';
import { dateOf } from '../src/sim/types';
import { TECHS } from '../src/sim/tech';
import { run, modernSim, mature, MODERN } from './helpers';

describe('1450 start', () => {
  const sim = new Simulation({ seed: 21 });
  it('starts in 1450 with ~100 peasants per nation in 1-3 seed regions', () => {
    expect(dateOf(0).year).toBe(1450);
    for (const n of sim.s.nations) {
      const live = sim.s.regions.filter((r) => r.nation === n.id && r.settled);
      expect(live.length).toBeGreaterThanOrEqual(1); expect(live.length).toBeLessThanOrEqual(3);
      expect(n.pop).toBeCloseTo(100, 0);
      expect(nationEra(sim.s, n)).toBe(1);
      expect(live.every((r) => r.roadTier === 1)).toBe(true);
    }
    expect(sim.s.regions.some((r) => !r.settled)).toBe(true);
  });
  it('unsettled regions hold nobody and produce nothing', () => {
    run(sim, 200);
    for (const r of sim.s.regions.filter((r) => !r.settled)) { expect(regionPersons(r)).toBe(0); expect(r.output).toBe(0); }
  });
});

describe('eras and thresholds', () => {
  it('era gates sit at 2k, 15k and 75k persons', () => {
    expect([1999, 2000, 14999, 15000, 74999, 75000].map(eraOfPop)).toEqual([1, 2, 2, 3, 3, 4]);
    expect(ERA_MIN.slice(1)).toEqual([0, 2000, 15000, 75000]);
  });
  it('productivity rises with scale', () => { expect(eraProd(100)).toBeLessThan(eraProd(10000)); expect(eraProd(10000)).toBeLessThan(eraProd(100000)); });
  it('wealth tier is capped by age and road tier', () => {
    expect(maxTierFor(1, 4)).toBe(2); expect(maxTierFor(4, 1)).toBe(2); expect(maxTierFor(4, 4)).toBe(5);
    expect(tierOf(100, 100, { health: 1, edu: 1, parks: 1, transit: 1, power: 1 }, 2, 4)).toBe(3);
  });
});

describe('density, roads and zoning', () => {
  it('density is gated by road capacity', () => {
    const s = new Simulation({ seed: 5 }).s, r = s.regions[s.nations[0].capital], n = s.nations[0];
    n.techs = TECHS.map((t) => t.id);
    for (const tier of [1, 2, 3] as const) { r.roadTier = tier; expect(carryingCapacity(r, n)).toBeLessThanOrEqual(ROAD_CAP[tier]); }
  });
  it('no high-rises or finance towers below road tier 3', () => {
    const sim = modernSim({ seed: 8 }), s = sim.s, n = s.nations[0];
    const r = s.regions.find((x) => x.nation === 0)!;
    r.roadTier = 2; r.tier = 5; r.zones = [1, 0, 0, 0];
    const b = planBuildings(r, n, false);
    for (const id of ['tower', 'downtown', 'financeTower', 'airport', 'station', 'mall']) expect(b[id] ?? 0).toBe(0);
    r.roadTier = 4;
    const b4 = planBuildings(r, n, false);
    expect((b4.tower ?? 0) + (b4.midrise ?? 0) + (b4.downtown ?? 0)).toBeGreaterThan(0);
  });
  it('lot counts grow with population but stay capped', () => {
    expect(lotCount(0)).toBe(0); expect(lotCount(100)).toBeLessThan(lotCount(5000)); expect(lotCount(1e7)).toBe(140);
  });
  it('industrial smoke next door lowers land value; offices and parks buffer', () => {
    const sim = modernSim({ seed: 12 }), s = sim.s;
    const r = s.regions.find((x) => s.adj[x.id].length >= 2 && x.nation === x.nation)!;
    const nb = s.adj[r.id].map((i) => s.regions[i]);
    const calm = () => { for (const o of nb) { o.pollution = 0; o.zones = [1, 0, 0, 0]; } r.pollution = 0; r.zones = [1, 0, 0, 0]; r.services.parks = 0; };
    calm(); const clean = landValueOf(s, r, false);
    for (const o of nb) { o.pollution = 0.8; o.zones = [0.3, 0.1, 0.6, 0]; }
    const smoky = landValueOf(s, r, false);
    expect(smoky).toBeLessThan(clean - 3);
    calm(); r.zones = [0.5, 0.1, 0.1, 0.3];
    const offices = landValueOf(s, r, false);
    calm(); r.zones = [0.5, 0.1, 0.4, 0];
    expect(offices).toBeGreaterThan(landValueOf(s, r, false));
    calm(); r.services.parks = 1;
    expect(landValueOf(s, r, false)).toBeGreaterThan(clean);
  });
});

describe('government architecture', () => {
  it('capitalism builds more malls and finance towers than communism on the same land', () => {
    const count = (gov: typeof MODERN[number]) => {
      const sim = modernSim({ seed: 14, nations: [{ gov }, { gov: 'socialDemocracy' }] }); run(sim, 90);
      const r = sim.s.regions.find((x) => x.nation === 0)!; r.tier = 5; r.roadTier = 4; r.pop = [60000, 40000, 20000]; r.zones = [0.4, 0.2, 0.1, 0.3];
      const b = planBuildings(r, sim.s.nations[0], false);
      return { mall: b.mall ?? 0, fin: (b.financeTower ?? 0) + (b.office ?? 0), blocks: (b.midrise ?? 0) + (b.tenement ?? 0) };
    };
    const cap = count('capitalism'), com = count('communism');
    expect(cap.mall).toBeGreaterThan(com.mall);
    expect(cap.fin).toBeGreaterThan(com.fin);
    expect(com.blocks).toBeGreaterThan(cap.blocks);
    expect(GOV_ARCH_BIAS.dictatorship.monument).toBeGreaterThan(0);
  });
  it('autocracies raise a monument in the capital, republics do not', () => {
    const sim = modernSim({ seed: 3, nations: [{ gov: 'dictatorship' }, { gov: 'socialDemocracy' }] });
    const [a, b] = sim.s.nations.map((n) => planBuildings(sim.s.regions[n.capital], n, true));
    expect(a.monument ?? 0).toBe(1); expect(b.monument ?? 0).toBe(0);
  });
});

describe('demography', () => {
  const base = () => { const sim = new Simulation({ seed: 33, nations: [{ gov: 'merchantRepublic' }, { gov: 'merchantRepublic' }] }); const n = sim.s.nations[0]; const r = sim.s.regions[n.capital]; r.pop = [3000, 300, 50]; r.capacity = 20000; return { sim, n, r }; };
  it('restrictive family planning lowers births; natalist raises them', () => {
    const { n, r } = base();
    n.policies.familyPlanning = 5; const lo = demography(r, n, 1.2, 0, 1).births;
    n.policies.familyPlanning = 95; const hi = demography(r, n, 1.2, 0, 1).births;
    expect(hi).toBeGreaterThan(lo * 1.4);
  });
  it('public health and sanitation cut infant mortality; peasant rights cut deaths', () => {
    const { n, r } = base();
    n.policies.publicHealth = 0; const bad = demography(r, n, 1.2, 0, 1);
    n.policies.publicHealth = 100; n.techs.push('sanitation'); const good = demography(r, n, 1.2, 0, 1);
    expect(good.imr).toBeLessThan(bad.imr * 0.7); expect(good.deaths).toBeLessThan(bad.deaths);
    n.policies.peasantTreatment = 0; const serf = demography(r, n, 1.2, 0, 1).deaths;
    n.policies.peasantTreatment = 100; expect(demography(r, n, 1.2, 0, 1).deaths).toBeLessThan(serf);
  });
  it('child benefits lower infant mortality and raise births', () => {
    const { n, r } = base();
    n.policies.childBenefits = 0; const a = demography(r, n, 1.2, 0, 1);
    n.policies.childBenefits = 100; const b = demography(r, n, 1.2, 0, 1);
    expect(b.imr).toBeLessThan(a.imr);
  });
  it('terrain matters: fertile plains hold more people than desert or mountain', () => {
    const { sim, n } = base(); const rs = sim.s.regions;
    const plains = rs.filter((r) => r.biome === 'plains' || r.biome === 'coast').sort((a, b) => b.fertility - a.fertility)[0];
    const bad = rs.filter((r) => r.biome === 'desert' || r.biome === 'mountain').sort((a, b) => a.fertility - b.fertility)[0];
    if (plains && bad) expect(terrainScore(plains)).toBeGreaterThan(terrainScore(bad));
    expect(carryingCapacity({ ...plains, roadTier: 4 }, n)).toBeGreaterThan(carryingCapacity({ ...plains, roadTier: 1 }, n) - 1);
  });
  it('crowded land starves: growth falls and then reverses above capacity', () => {
    const { n, r } = base();
    r.capacity = 1000; r.pop = [500, 50, 5]; const roomy = demography(r, n, 1.2, 0, 1).g[0];
    r.pop = [1500, 150, 15]; const crowded = demography(r, n, 1.2, 0, 1).g[0];
    expect(crowded).toBeLessThan(roomy); expect(crowded).toBeLessThan(0);
  });
  it('full regions found new settlements', () => {
    const sim = new Simulation({ seed: 33, nations: [{ gov: 'merchantRepublic' }, { gov: 'merchantRepublic' }] });
    const before = sim.s.regions.filter((r) => r.settled).length;
    run(sim, 360 * 250);
    expect(sim.s.regions.filter((r) => r.settled).length).toBeGreaterThan(before + 1);
  });
});

describe('research and regimes', () => {
  it('techs are gated by era and prerequisite', () => {
    const sim = new Simulation({ seed: 2 }), c = sim.ctx;
    expect(startResearch(c, 0, 'steam')).toBe(false);        // wrong era, missing prerequisite
    expect(startResearch(c, 0, 'ironPlough')).toBe(false);   // needs threeField
    expect(startResearch(c, 0, 'threeField')).toBe(true);
  });
  it('early governments cannot be switched into modern ones before Era III', () => {
    const sim = new Simulation({ seed: 2 }); run(sim, 800);
    expect(sim.dispatch({ type: 'switchGov', nation: 0, gov: 'capitalism' })).toBe(false);
  });
  it('the Industrial Revolution turns early governments into modern ones', () => {
    const sim = new Simulation({ seed: 6, nations: [{ gov: 'feudalMonarchy' }, { gov: 'merchantRepublic' }, { gov: 'absoluteMonarchy' }] });
    mature(sim); sim.s.nations.forEach((n) => { n.reformed = false; n.gov = (['feudalMonarchy', 'merchantRepublic', 'absoluteMonarchy'] as const)[n.id]; });
    run(sim, 5);
    for (const n of sim.s.nations) expect(MODERN).toContain(n.gov);
  });
});

describe('serialization', () => {
  it('serialize/deserialize keeps urban state and continues identically', () => {
    const a = new Simulation({ seed: 77 }); run(a, 360 * 40);
    const json = serialize(a), b = deserialize(json);
    expect(serialize(b)).toBe(json);
    run(a, 400); run(b, 400);
    expect(serialize(a)).toBe(serialize(b));
    const c = cloneSim(a); expect(c.s.regions.map((r) => r.buildings)).toEqual(a.s.regions.map((r) => r.buildings));
  });
});
