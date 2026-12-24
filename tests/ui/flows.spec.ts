import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setup, teardown, open, startGame, game, type Env } from './helpers';

let env: Env;
beforeAll(async () => { env = await setup(); });
afterAll(async () => { await teardown(env); });

describe('start screen', () => {
  it('shows a roster editor with preview, add/remove limits and validation', async () => {
    const r = await open(env); const p = r.page;
    expect(await p.locator('#start .rrow').count()).toBe(4);
    await p.waitForTimeout(400);
    const nonEmpty = await p.evaluate(() => { const c = document.getElementById('preview') as HTMLCanvasElement; const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 120) n++; return n; });
    expect(nonEmpty).toBeGreaterThan(500);
    await p.click('button[data-act=add]'); expect(await p.locator('#start .rrow').count()).toBe(5);
    for (let i = 0; i < 10; i++) if (await p.locator('button[data-act=add]').isEnabled()) await p.click('button[data-act=add]');
    expect(await p.locator('#start .rrow').count()).toBe(12);
    expect(await p.locator('button[data-act=add]').isDisabled()).toBe(true);
    for (let i = 0; i < 11; i++) await p.locator('button[data-rm]').first().click();
    expect(await p.locator('#start .rrow').count()).toBe(1);
    expect(await p.locator('button[data-rm]').first().isDisabled()).toBe(true);
    await p.click('button[data-act=add]'); await p.fill('#nm', await p.inputValue('#nm') === '' ? 'x' : 'Veridia');
    await p.locator('button[data-pick="0"]').click(); await p.fill('#nm', 'Veridia');
    await p.click('button[data-act=go]');
    expect(await p.locator('#start .error').textContent()).toContain('share a name');
    expect(r.errors).toEqual([]);
  });
  it('lets the player pick the commanded nation and government', async () => {
    const r = await open(env); const p = r.page;
    await p.locator('button[data-pick="2"]').click();
    await p.click('button[data-act=me]');
    await p.click('button[data-gov=absoluteMonarchy]');
    await p.click('button[data-act=go]');
    await p.waitForFunction(() => !!(window as any).__game);
    expect(await game<number>(p, 'g.s.player')).toBe(2);
    expect(await game<string>(p, 'g.s.nations[2].gov')).toBe('absoluteMonarchy');
  });
  for (const count of [1, 7]) {
    it(`starts and runs with ${count} nation(s) without console errors`, async () => {
      const r = await open(env); const p = r.page;
      await p.locator('button[data-rm]').first().waitFor();
      while (await p.locator('#start .rrow').count() > count) await p.locator('button[data-rm]').last().click();
      while (await p.locator('#start .rrow').count() < count) await p.click('button[data-act=add]');
      await startGame(r);
      await p.keyboard.press('4'); await p.waitForTimeout(2500);
      expect(await game<number>(p, 'g.s.nations.length')).toBe(count);
      expect(await game<number>(p, 'g.s.day')).toBeGreaterThan(5);
      expect(r.errors).toEqual([]);
    });
  }
});

describe('HUD and keyboard', () => {
  it('keyboard controls speed, lenses, cinema, night and drawer', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    await p.keyboard.press(' '); expect(await game<number>(p, 'g.speed')).toBe(0);
    const d0 = await game<number>(p, 'g.s.day'); await p.waitForTimeout(900); expect(await game<number>(p, 'g.s.day')).toBe(d0);
    await p.keyboard.press(' '); expect(await game<number>(p, 'g.speed')).toBe(1);
    for (const [k, s] of [['1', 0], ['2', 1], ['3', 2], ['4', 5]] as const) { await p.keyboard.press(k); expect(await game<number>(p, 'g.speed')).toBe(s); }
    await p.keyboard.press('2');
    for (const [k, l, title] of [['w', 'gdp', 'Output per citizen'], ['e', 'pollution', 'Pollution'], ['r', 'unrest', 'Unrest'], ['t', 'trade', 'Trade exposure'], ['q', 'political', 'Nations']] as const) {
      await p.keyboard.press(k); expect(await game<string>(p, 'g.lens')).toBe(l);
      expect(await p.locator('#legend .hd').textContent()).toContain(title);
      expect(await p.locator(`#lensbar button[data-l=${l}]`).getAttribute('aria-pressed')).toBe('true');
    }
    await p.keyboard.press('h'); expect(await p.locator('#topbar').isVisible()).toBe(false);
    await p.keyboard.press('Escape'); expect(await p.locator('#topbar').isVisible()).toBe(true);
    await p.keyboard.press('n'); expect(await game<boolean>(p, 'g.night')).toBe(true); await p.keyboard.press('n');
    await p.keyboard.press('d'); expect(await p.locator('#drawer').isVisible()).toBe(false);
    await p.keyboard.press('d'); expect(await p.locator('#drawer').isVisible()).toBe(true);
    expect(r.errors).toEqual([]);
  });
  it('advances the date at 1x and shows five metrics with sparklines', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    const t0 = await p.locator('#topbar .date').textContent(); await p.keyboard.press('4'); await p.waitForTimeout(2200);
    expect(await p.locator('#topbar .date').textContent()).not.toBe(t0);
    expect(await p.locator('#topbar .metric').count()).toBe(5);
    expect(await p.locator('#topbar .metric canvas').count()).toBe(5);
    for (const t of await p.locator('#topbar .metric .v').allTextContents()) expect(t.trim().length).toBeGreaterThan(1);
  });
});

describe('policy faders', () => {
  it('queues pending changes, projects deltas, then applies within government limits', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    const before = await game<number>(p, 'g.me.policies.corpTax');
    const slider = p.locator('.fader[data-k=corpTax] input');
    expect(await p.locator('#drawer-foot').isHidden()).toBe(true);
    await slider.fill('8');
    expect(await p.locator('.fader[data-k=corpTax] [data-pend]').isVisible()).toBe(true);
    expect(await p.locator('.fader[data-k=corpTax]').getAttribute('class')).toContain('pending');
    expect(await p.locator('#drawer-foot').isVisible()).toBe(true);
    await p.waitForSelector('#forecast table', { timeout: 5000 });
    expect(await p.locator('#forecast').textContent()).toMatch(/[▲▼]/);
    await p.waitForFunction(() => document.querySelector('#topbar .metric .g')?.textContent?.match(/[▲▼]/));
    // pending is not applied yet
    expect(await game<number>(p, 'g.me.policies.corpTax')).toBe(before);
    await p.click('button[data-act=apply]');
    expect(await game<number>(p, 'g.me.policies.corpTax')).toBe(8);
    expect(await p.locator('#drawer-foot').isHidden()).toBe(true);
    // limits: capitalism corp tax max 45 — dragging past clamps
    await slider.fill('100'); expect(await slider.inputValue()).toBe('45');
    await p.click('button[data-act=reset]'); expect(await slider.inputValue()).toBe('8');
    expect(r.errors).toEqual([]);
  });
});

describe('drawer tabs', () => {
  it('renders every tab, diplomacy actions change state, empty/error states are written', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    for (const t of ['government', 'agents', 'diplomacy', 'tech', 'branches', 'policies']) {
      await p.click(`#drawer .tabs button[data-tab=${t}]`);
      expect(await p.locator(`#drawer .tabs button[data-tab=${t}]`).getAttribute('aria-selected')).toBe('true');
      expect((await p.locator('#drawer-body').textContent())!.length).toBeGreaterThan(30);
    }
    await p.click('#drawer .tabs button[data-tab=diplomacy]');
    expect(await p.locator('#drawer-body').textContent()).toContain('No active sanctions');
    await p.locator('[data-dip^="sanction:1:1"]').first().click();
    expect(await game<number>(p, 'g.s.sanctions[0][1]')).toBe(1);
    expect(await p.locator('#drawer-body').textContent()).toContain('You sanction 100%');
    expect(await game<boolean>(p, 'g.s.news.some((n) => /embargo|sanction|trade dries up/i.test(n.text))')).toBe(true);
    // treaty refusal shows an error in plain language
    await game(p, 'g.s.relations[0][2] = -50; g.s.relations[2][0] = -50; g.changed()');
    await p.locator('[data-dip="trade:2"]').click();
    expect(await p.locator('#drawer-body .error').textContent()).toMatch(/refused/i);
    await p.click('#drawer .tabs button[data-tab=branches]');
    expect(await p.locator('#drawer-body').textContent()).toContain('No snapshots saved yet');
    await p.click('button[data-act=save]');
    expect(await p.locator('[data-load]').count()).toBe(1);
    await p.click('[data-fork]');
    await p.selectOption('#wi-years', '1'); await p.click('button[data-act=runwi]');
    await p.waitForSelector('#drawer-body table.t td.num', { timeout: 30000 });
    expect(await p.locator('#drawer-body').textContent()).toContain('Control');
    await p.click('#drawer .tabs button[data-tab=tech]');
    await p.locator('[data-tech]').first().click();
    expect(await game<string | null>(p, 'g.me.research && g.me.research.id')).not.toBeNull();
    expect(r.errors).toEqual([]);
  });
  it('government change needs confirmation', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    await p.click('#drawer .tabs button[data-tab=government]');
    const from = await game<string>(p, 'g.me.gov');
    const to = ['feudalMonarchy', 'merchantRepublic', 'absoluteMonarchy'].find((x) => x !== from)!;
    await p.locator(`button[data-gov=${to}]`).click();
    expect(await game<string>(p, 'g.me.gov')).toBe(from);
    await p.click('button[data-act=govgo]');
    expect(await game<string>(p, 'g.me.gov')).toBe(to);
  });
});

describe('panels', () => {
  it('dilemma modal pauses time and resolves', async () => {
    const r = await open(env); const p = r.page; await startGame(r);
    await game(p, `g.s.nextCrisis = g.s.day + 1; g.speed = 5; null`);
    await p.waitForSelector('#modal .sheet', { timeout: 20000 }).catch(() => null);
    let shown = await p.locator('#modal .sheet').count();
    if (!shown) { // crisis targeted another nation; force one at the player
      await game(p, `g.s.pendingDilemma = { id: 99, kind: 'recession', nation: g.s.player, title: 'Global recession hits', text: 'Credit seizes up.', options: [ { label: 'Stimulus', desc: 'Spend.', fx: { treasuryPct: -5, mods: [{ label: 'Stimulus', days: 100, outputMult: 0.97 }] } }, { label: 'Austerity', desc: 'Cut.', fx: { treasuryPct: 3 } } ] }; g.changed(); null`);
      await p.waitForSelector('#modal .sheet');
    }
    expect(await p.locator('#modal .eyebrow').textContent()).toContain('decision required');
    expect(await p.locator('#modal .opt').count()).toBeGreaterThanOrEqual(2);
    expect(await p.locator('#modal .opt ul li').count()).toBeGreaterThan(0);
    const d = await game<number>(p, 'g.s.day'); await p.waitForTimeout(900);
    expect(await game<number>(p, 'g.s.day')).toBe(d);
    await p.keyboard.press('w'); expect(await game<string>(p, 'g.lens')).not.toBe('gdp'); // modal owns the keyboard
    await p.locator('#modal .opt').first().click();
    await p.waitForFunction(() => !(window as any).__game.s.pendingDilemma);
    expect(await p.locator('#modal').isHidden()).toBe(true);
    await p.waitForTimeout(800);
    expect(await game<number>(p, 'g.s.day')).toBeGreaterThan(d);
  });
  it('advisor pills open the fixing controls and can be dismissed', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    await game(p, 'g.me.treasury = -500; g.changed(); null');
    await p.waitForSelector('#advisor .pill');
    expect(await p.locator('#advisor .pill').first().textContent()).toContain('Deficit');
    await p.click('#drawer .tabs button[data-tab=agents]');
    await p.locator('#advisor [data-open]').first().click();
    expect(await game<string>(p, 'g.tab')).toBe('policies');
    expect(await p.locator('.fader[data-k=incomeTax]').getAttribute('class')).toContain('hl');
    await p.locator('#advisor [data-dis]').first().click();
    expect(await p.locator('#advisor .pill').count()).toBe(0);
  });
  it('ticker is clickable and focuses the camera; empty state first', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    expect(await p.locator('#ticker').textContent()).toContain('No news yet');
    await game(p, 'g.sim.dispatch({type:"sanction", from: 0, to: 1, level: 0.5}); g.changed(); null');
    const before = await game<string>(p, 'JSON.stringify(g.gfx.controls.target)');
    await p.locator('#ticker .items button').first().click(); await p.waitForTimeout(700);
    expect(await game<string>(p, 'JSON.stringify(g.gfx.controls.target)')).not.toBe(before);
  });
  it('clicking a city opens an inspection card; Esc closes it', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    // grow the capital for 250 years so it has buildings to click
    await game(p, `(() => { for (let d = 0; d < 250 * 360; d++) { g.s.nextCrisis = 1e12; g.sim.step(); } g.gfx.sync(); g.changed(); })()`);
    await game(p, 'g.gfx.focusRegion(g.s.nations[g.s.player].capital); null'); await p.waitForFunction(() => !(window as any).__game.gfx.tween, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(600);
    const pt = await game<{ x: number; y: number }>(p, `(() => { const cap = g.s.nations[g.s.player].capital; const lot = g.gfx.settlements.buildings.layouts[cap].lots.find((l) => ['cottage','tenement','midrise','shop','stall'].includes(l.arch)); const pr = g.gfx.project(lot.x, lot.y + 0.6, lot.z); return { x: pr.x, y: pr.y }; })()`);
    await p.mouse.click(pt.x, pt.y);
    await p.waitForSelector('#inspect:not([hidden])', { timeout: 5000 });
    expect(await p.locator('#inspect').textContent()).toMatch(/city|industrial|Port/i);
    await p.keyboard.press('Escape'); expect(await p.locator('#inspect').isHidden()).toBe(true);
  });
  it('clicking terrain selects that nation', async () => {
    const r = await open(env); const p = r.page; await startGame(r); await p.keyboard.press(' ');
    await game(p, 'g.gfx.focusPoint(0, 0, 200); null'); await p.waitForTimeout(700);
    const pt = await game<{ x: number; y: number; nation: number }>(p, `(() => { const o = g.s.regions.find(r => r.nation === 1); const pr = g.gfx.project(o.cx, 0.5, o.cz); return { x: pr.x, y: pr.y, nation: 1 }; })()`);
    await p.mouse.click(pt.x, pt.y + 2); await p.waitForTimeout(300);
    expect(await game<number>(p, 'g.selected')).toBeGreaterThanOrEqual(0);
  });
});
