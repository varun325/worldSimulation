export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
export const fmtMoney = (b: number) => (Math.abs(b) >= 1000 ? `$${(b / 1000).toFixed(2)}T` : `$${b.toFixed(0)}B`);
export const fmtPop = (m: number) => `${m.toFixed(1)}M`;
export const pct = (v: number, d = 0) => `${v.toFixed(d)}%`;
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Only touch the DOM when the markup actually changed, so clicks aren't lost to re-renders. */
export function setHTML(node: HTMLElement, html: string) { if ((node as any)._h !== html) { (node as any)._h = html; node.innerHTML = html; } }
export const arrow = (d: number, eps = 1e-6, goodWhenUp = true) => {
  if (Math.abs(d) < eps) return '';
  const up = d > 0; const good = up === goodWhenUp;
  return `<span class="ghost ${good ? 'good' : 'bad'}">${up ? '↑' : '↓'}</span>`;
};
