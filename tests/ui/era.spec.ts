import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setup, teardown, open, startGame, game, type Env } from './helpers';

let env: Env;
beforeAll(async () => { env = await setup(); });
afterAll(async () => { await teardown(env); });

const FF = `(() => { g.speed = 0; let y = 0; const arch = (id) => g.s.regions.reduce((a, r) => a + (r.buildings[id] || 0), 0);
  for (let d = 0; d < 560 * 360; d++) { g.s.nextCrisis = 1e12; g.sim.step(); if (d % 360 === 0 && arch('airport') > 0 && arch('university') > 0 && arch('mall') > 0) { y = d / 360; break; } }
  g.gfx.sync(); g.changed(); return y; })()`;

describe('1450 to metropolis', () => {
  it('starts from a handful of peasants and grows roads, civic buildings and an inspectable skyline', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    const start = await game<any>(p, `({ pop: g.s.regions.reduce((a, r) => a + r.pop[0] + r.pop[1] + r.pop[2], 0), year: g.s.day / 360 + 1450, settled: g.s.regions.filter((r) => r.settled).length, total: g.s.regions.length, maxTier: Math.max(...g.s.regions.map((r) => r.roadTier)) })`);
    expect(start.pop).toBeLessThan(1000); expect(start.settled).toBeLessThan(start.total); expect(start.maxTier).toBeLessThanOrEqual(1);
    const years = await game<number>(p, FF);
    expect(years).toBeGreaterThan(150);
    const end = await game<any>(p, `({ tier: Math.max(...g.s.regions.map((r) => r.roadTier)), settled: g.s.regions.filter((r) => r.settled).length, arch: ['hospital','university','mall','station','airport','tower','downtown'].map((k) => [k, g.s.regions.reduce((a, r) => a + (r.buildings[k] || 0), 0)]), era: g.s.nations.map((n) => n.era) })`);
    expect(end.tier).toBe(4); expect(end.settled).toBeGreaterThan(start.settled);
    for (const [k, v] of end.arch.filter(([k]: string[]) => ['hospital', 'university', 'mall', 'airport'].includes(k))) expect(v, k).toBeGreaterThan(0);
    // click a university: the inspection card names it and reports its effect
    await game(p, `(() => { const r = g.s.regions.find((r) => r.buildings.university > 0); const lot = g.gfx.settlements.buildings.layouts[r.id].lots.find((l) => l.arch === 'university'); g.gfx.focusPoint(lot.x, lot.z, 7); g.gfx.controls.target.set(lot.x, lot.y, lot.z); g.gfx.camera.position.set(lot.x + 0.3, lot.y + 22, lot.z + 0.3); g.gfx.controls.update(); null })()`);
    await p.waitForTimeout(300);
    const pt = await game<{ x: number; y: number } | null>(p, `(() => { const r = g.s.regions.find((r) => r.buildings.university > 0); const lot = g.gfx.settlements.buildings.layouts[r.id].lots.find((l) => l.arch === 'university'); const c = g.gfx.project(lot.x, lot.y + 0.4, lot.z);
      for (let rad = 0; rad < 140; rad += 3) for (let a = 0; a < 6.28; a += 0.5) { const x = c.x + Math.cos(a) * rad, y = c.y + Math.sin(a) * rad; const h = g.gfx.pick(x, y); if (h.type === 'entity' && h.arch === 'university') return { x, y }; } return null; })()`);
    expect(pt, 'a visible university to click').not.toBeNull();
    await p.mouse.click(pt!.x, pt!.y);
    await p.waitForSelector('#inspect:not([hidden])', { timeout: 5000 });
    expect(await p.locator('#inspect').textContent()).toMatch(/universit/i);
    expect(r.errors).toEqual([]);
  });

  it('rendered scene stays inside the draw-call budget with a grown world', async () => {
    const r = await open(env, { render: true }); const p = r.page; await startGame(r);
    await game(p, FF); await p.waitForTimeout(2500);
    const info = await game<any>(p, `({ calls: g.gfx.renderer.info.render.calls, tris: g.gfx.renderer.info.render.triangles, bm: g.gfx.settlements.buildings.drawCalls })`);
    expect(info.calls).toBeLessThan(90);
    expect(info.bm).toBeLessThanOrEqual(27);
    expect(r.errors).toEqual([]);
  }, 180_000);
});
