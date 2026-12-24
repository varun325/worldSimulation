import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

export const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export interface Env { browser: Browser; server: ViteDevServer; url: string }

export async function setup(): Promise<Env> {
  const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const addr = server.httpServer!.address() as { port: number };
  const browser = await chromium.launch({ args: ARGS });
  return { browser, server, url: `http://localhost:${addr.port}/` };
}
export async function teardown(e: Env) { await e.browser.close(); await e.server.close(); }

export interface Run { page: Page; errors: string[] }
export async function open(e: Env, opts: { reducedMotion?: boolean; w?: number; h?: number; render?: boolean } = {}): Promise<Run> {
  const ctx = await e.browser.newContext({ viewport: { width: opts.w ?? 1440, height: opts.h ?? 900 }, reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (er) => errors.push('PAGEERROR ' + er.message));
  await page.goto(opts.render ? e.url : e.url + '?norender=1');
  await page.waitForSelector('#start button[data-act=go]');
  return { page, errors };
}
export async function startGame(r: Run) {
  await r.page.click('#start button[data-act=go]');
  await r.page.waitForFunction(() => !!(window as any).__game, null, { timeout: 30000 });
  await r.page.waitForTimeout(600);
}
export const g = <T>(page: Page, fn: (game: any) => T) => page.evaluate(fn as any, undefined) as Promise<T>;
export const game = <T>(page: Page, expr: string): Promise<T> => page.evaluate(`(() => { const g = window.__game; return ${expr}; })()`) as Promise<T>;
