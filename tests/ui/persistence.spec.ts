import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setup, teardown, open, startGame, game, type Env } from './helpers';

let env: Env;
beforeAll(async () => { env = await setup(); });
afterAll(async () => { await teardown(env); });

const save = (p: any) => p.evaluate(() => (window as any).__saver.now());

describe('persistence', () => {
  it('refresh restores nation, date, population and the 3D layout, paused', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    await game(p, `(() => { g.speed = 0; for (let d = 0; d < 200 * 360; d++) { g.s.nextCrisis = 1e12; g.sim.step(); } g.gfx.sync(); g.changed(); })()`);
    await save(p);
    const before = await game<any>(p, `({ day: g.s.day, seed: g.s.seed, name: g.me.name, pop: g.s.regions.reduce((a, r) => a + r.pop[0] + r.pop[1] + r.pop[2], 0), tiers: g.s.regions.map((r) => r.roadTier).join(''), inst: [...g.gfx.settlements.buildings.meshes.values()].reduce((a, m) => a + m.count, 0) })`);
    await p.reload(); await p.waitForFunction(() => !!(window as any).__game, null, { timeout: 30000 }); await p.waitForTimeout(500);
    const after = await game<any>(p, `({ day: g.s.day, seed: g.s.seed, name: g.me.name, pop: g.s.regions.reduce((a, r) => a + r.pop[0] + r.pop[1] + r.pop[2], 0), tiers: g.s.regions.map((r) => r.roadTier).join(''), inst: [...g.gfx.settlements.buildings.meshes.values()].reduce((a, m) => a + m.count, 0), speed: g.speed })`);
    expect(after.day).toBe(before.day); expect(after.seed).toBe(before.seed); expect(after.name).toBe(before.name);
    expect(after.tiers).toBe(before.tiers); expect(after.inst).toBe(before.inst); expect(after.speed).toBe(0);
    expect(Math.abs(after.pop - before.pop)).toBeLessThan(1);
    expect(r.errors).toEqual([]);
  });

  it('menu starts a different world, and the original save loads back cleanly', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    await game(p, `(() => { g.speed = 0; for (let d = 0; d < 40; d++) g.sim.step(); g.changed(); })()`);
    await save(p);
    const orig = await game<any>(p, `({ seed: g.s.seed, day: g.s.day, n: g.s.nations.length })`);
    await p.click('#btn-menu'); await p.waitForSelector('#menu:not([hidden]) [data-act=new]');
    await p.waitForSelector('#menu [data-fork]', { timeout: 5000 });
    await p.click('#menu [data-act=new]');
    await p.waitForSelector('#start button[data-act=go]');
    await p.fill('#seed', '4242');
    await p.click('#start button[data-act=go]');
    await p.waitForFunction(() => (window as any).__game?.s?.seed === 4242, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    await p.click('#btn-menu'); await p.waitForSelector('#menu:not([hidden]) [data-load]');
    expect(await p.locator('#menu [data-load]').count()).toBeGreaterThanOrEqual(1);
    await p.locator('#menu [data-load]:not([disabled])').first().click();
    await p.waitForFunction((seed) => (window as any).__game?.s?.seed === seed, orig.seed, { timeout: 30000 });
    await p.waitForTimeout(400);
    const back = await game<any>(p, `({ seed: g.s.seed, day: g.s.day, n: g.s.nations.length })`);
    expect(back).toEqual(orig);
    expect(r.errors).toEqual([]);
  });

  it('what-if snapshots are stored per session in IndexedDB and survive a reload', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    await p.click('#drawer .tabs button[data-tab=branches]');
    await p.click('button[data-act=save]');
    expect(await p.locator('#drawer-body [data-load]').count()).toBe(1);
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => localStorage.getItem('ws.snapshots'))).toBeNull();
    await p.evaluate(() => (window as any).__saver.now());
    await p.reload(); await p.waitForFunction(() => !!(window as any).__game, null, { timeout: 30000 }); await p.waitForTimeout(400);
    await p.click('#drawer .tabs button[data-tab=branches]');
    await p.waitForSelector('#drawer-body [data-load]', { timeout: 5000 });
    expect(await p.locator('#drawer-body [data-load]').count()).toBe(1);
    expect(r.errors).toEqual([]);
  });
  it('graphics quality is chosen in the menu and survives a reload', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    await p.click('#btn-menu'); await p.waitForSelector('#menu:not([hidden]) [data-q]');
    expect(await p.getAttribute('#menu [data-q=ultra]', 'aria-pressed')).toBe('true');
    await p.click('#menu [data-q=medium]');
    expect(await p.getAttribute('#menu [data-q=medium]', 'aria-pressed')).toBe('true');
    expect(await game<string>(p, 'g.gfx.quality')).toBe('medium');
    await save(p); await p.reload(); await p.waitForFunction(() => !!(window as any).__game, null, { timeout: 30000 }); await p.waitForTimeout(500);
    expect(await game<string>(p, 'g.gfx.quality')).toBe('medium');
  });
});
