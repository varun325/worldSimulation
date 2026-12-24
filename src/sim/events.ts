import type { NewsItem, SimEvent, SimState } from './types';
import type { World } from './world/worldgen';

export interface Ctx {
  s: SimState;
  world: World;
  emit: (e: SimEvent) => void;
  quiet: boolean; // forecasts / headless runs: no crises, no news fan-out
}

export function news(c: Ctx, text: string, kind: NewsItem['kind'] = 'info', opt: { region?: number; nation?: number } = {}) {
  const item: NewsItem = { id: ++c.s.newsId, day: c.s.day, text, kind, ...opt };
  c.s.news.push(item);
  if (c.s.news.length > 200) c.s.news.splice(0, c.s.news.length - 200);
  if (!c.quiet) c.emit({ type: 'news', item });
}

/** Throttle repeated headlines per nation. */
export function newsOnce(c: Ctx, nation: number, key: string, cooldown: number, text: string, kind: NewsItem['kind'], opt: { region?: number } = {}) {
  const n = c.s.nations[nation];
  const last = n.lastNews[key] ?? -1e9;
  if (c.s.day - last < cooldown) return;
  n.lastNews[key] = c.s.day;
  news(c, text, kind, { ...opt, nation });
}
