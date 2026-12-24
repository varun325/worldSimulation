export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
/** Money in billions internally; shown at the scale of the age (a village economy is thousands, a metropolis billions). */
export const fmtMoney = (b: number) => {
  const a = Math.abs(b), sg = b < 0 ? '−' : '';
  if (a >= 1000) return `${sg}$${(a / 1000).toFixed(2)}T`;
  if (a >= 10) return `${sg}$${a.toFixed(0)}B`;
  if (a >= 1) return `${sg}$${a.toFixed(1)}B`;
  if (a >= 0.001) return `${sg}$${(a * 1000).toFixed(a >= 0.01 ? 0 : 1)}M`;
  return `${sg}$${(a * 1e6).toFixed(0)}K`;
};
/** Population is a real head count: 100, 8,420, 125K, 1.4M. */
export const fmtPop = (p: number) => (p >= 1e6 ? `${(p / 1e6).toFixed(2)}M` : p >= 1e5 ? `${(p / 1e3).toFixed(0)}K` : Math.round(p).toLocaleString('en-US'));
export const pct = (v: number, d = 0) => `${v.toFixed(d)}%`;
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Only touch the DOM when the markup actually changed, so clicks aren't lost to re-renders. */
export function setHTML(node: HTMLElement, html: string) { if ((node as any)._h !== html) { (node as any)._h = html; node.innerHTML = html; } }
export const arrow = (d: number, eps = 1e-6, goodWhenUp = true) => {
  if (Math.abs(d) < eps) return '';
  const up = d > 0; const good = up === goodWhenUp;
  return `<span class="ghost ${good ? 'good' : 'bad'}">${up ? '↑' : '↓'}</span>`;
};
