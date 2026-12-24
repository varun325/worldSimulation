import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Page } from 'playwright';
import { setup, teardown, open, startGame, game, type Env } from './helpers';

let env: Env;
beforeAll(async () => { env = await setup(); });
afterAll(async () => { await teardown(env); });

/** Walks the visible DOM under `root` and reports Swiss-Deco violations. */
const audit = (p: Page, root: string) => p.evaluate((sel) => {
  const out: Record<string, string[]> = { font: [], italic: [], radius: [], target: [], emoji: [], motion: [], tabular: [], measure: [] };
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
  const rootEl = document.querySelector(sel); if (!rootEl) return { missing: true, out };
  const label = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}`;
  for (const e of [rootEl, ...rootEl.querySelectorAll('*')]) {
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
    if (['SCRIPT', 'STYLE', 'SVG', 'PATH', 'LINE', 'CIRCLE', 'RECT', 'POLYLINE', 'POLYGON', 'G'].includes(e.tagName.toUpperCase())) continue;
    const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
    if (!/^(Inter|JetBrains Mono)$/.test(fam)) out.font.push(label(e) + ' ' + fam);
    if (cs.fontStyle === 'italic' || cs.fontStyle === 'oblique') out.italic.push(label(e));
    const rad = Math.max(...['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].map((c) => parseFloat((cs as any)['border' + c + 'Radius']) || 0));
    if (rad > 2.01 && !(e as HTMLElement).classList.contains('swatch') && !/^(50%|999)/.test(cs.borderTopLeftRadius)) out.radius.push(label(e) + ' ' + rad);
    if (['BUTTON', 'A', 'SELECT'].includes(e.tagName) || e.getAttribute('role') === 'button') {
      if (r.height < 43.5 || r.width < 43.5) { const ok = e.closest('[data-small]'); if (!ok) out.target.push(`${label(e)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
    }
    const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
    if (EMOJI.test(own)) out.emoji.push(label(e));
    for (const m of cs.transitionProperty.split(',').map((s) => s.trim())) {
      if (cs.transitionDuration.split(',').some((d) => parseFloat(d) > 0.3001)) out.motion.push(label(e) + ' >300ms');
      if (!['all', 'none', 'transform', 'opacity', 'color', 'background-color', 'border-color', 'box-shadow', 'outline-color', 'fill', 'stroke'].includes(m) && parseFloat(cs.transitionDuration) > 0) out.motion.push(label(e) + ' ' + m);
    }
    if (/\d{2,}/.test(own) && /JetBrains/.test(cs.fontFamily) && !/tabular-nums|tnum/.test(cs.fontVariantNumeric + cs.fontFeatureSettings)) out.tabular.push(label(e));
    if (e.tagName === 'P' && r.width > 0) { const ch = r.width / (parseFloat(cs.fontSize) * 0.5); if (ch > 90) out.measure.push(label(e) + ' ' + Math.round(ch) + 'ch'); }
  }
  return { missing: false, out };
}, root);

const clean = (res: any, ignore: string[] = []) => { expect(res.missing).toBe(false); for (const k of Object.keys(res.out)) if (!ignore.includes(k)) expect(res.out[k].slice(0, 6), k).toEqual([]); };

describe('design system audit', () => {
  it('start screen', async () => {
    const r = await open(env); await r.page.waitForTimeout(400);
    clean(await audit(r.page, '#start'));
  });
  it('in-game HUD and drawer', async () => {
    const r = await open(env); await startGame(r); await r.page.keyboard.press(' ');
    clean(await audit(r.page, '#topbar')); clean(await audit(r.page, '#drawer'));
    for (const t of ['government', 'tech', 'diplomacy']) { await r.page.click(`#drawer .tabs button[data-tab=${t}]`); clean(await audit(r.page, '#drawer')); }
  });
  it('main menu', async () => {
    const r = await open(env); await startGame(r); await game(r.page, 'g.speed = 0; null');
    await r.page.evaluate(() => (window as any).__saver.now());
    await r.page.click('#btn-menu'); await r.page.waitForSelector('#menu [data-fork]'); await r.page.waitForTimeout(400);
    clean(await audit(r.page, '#menu'));
  });
  it('keyboard focus shows a 2px brass outline', async () => {
    const r = await open(env); const p = r.page; await p.waitForTimeout(300);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    const ring = await p.evaluate(() => { const e = document.activeElement as HTMLElement; const cs = getComputedStyle(e); return { w: cs.outlineWidth, c: cs.outlineColor, s: cs.outlineStyle }; });
    expect(ring.s).toBe('solid'); expect(parseFloat(ring.w)).toBeGreaterThanOrEqual(2); expect(ring.c).toMatch(/212, ?175, ?55/);
  });
  it('reduced motion removes animation', async () => {
    const r = await open(env, { reducedMotion: true }); await startGame(r);
    const d = await r.page.evaluate(() => { const e = document.querySelector('#drawer, #topbar, #start') as HTMLElement; const cs = getComputedStyle(e); return [cs.animationDuration, cs.transitionDuration]; });
    for (const v of d) for (const x of v.split(',')) expect(parseFloat(x)).toBeLessThan(0.02);
  });
  it('text contrast meets WCAG AA on the main surfaces', async () => {
    const r = await open(env); await startGame(r); await r.page.keyboard.press(' ');
    const bad = await r.page.evaluate(() => {
      const lum = (c: number[]) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const parse = (s: string) => (s.match(/[\d.]+/g) || []).map(Number);
      const bg = (e: Element): number[] => { let n: Element | null = e; let acc = [11, 14, 19]; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c.length >= 3 && (c[3] ?? 1) > 0.6) return c.slice(0, 3); n = n.parentElement; } return acc; };
      const res: string[] = [];
      for (const e of document.querySelectorAll('#topbar *, #drawer *, #ticker *')) {
        const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3 && n.textContent!.trim()).length; if (!own) continue;
        const cs = getComputedStyle(e), r = e.getBoundingClientRect(); if (!r.width || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) continue;
        const fg = parse(cs.color).slice(0, 3), b = bg(e); const L1 = lum(fg), L2 = lum(b); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const big = parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && parseInt(cs.fontWeight) >= 700);
        if (ratio < (big ? 3 : 4.5)) res.push(`${e.tagName}.${(e as HTMLElement).className} ${ratio.toFixed(2)}`);
      }
      return res.slice(0, 8);
    });
    expect(bad).toEqual([]);
  });
});
