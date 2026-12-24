import type { Game } from './game';
import type { GameRenderer, PickResult } from '../render/Renderer';
import { regionPop, totalTrade } from '../sim/economy';
import { GOVS } from '../sim/governments';
import { dateOf, MONTHS, type Dilemma, type Fx, type NewsItem, type PolicyKey } from '../sim/types';
import { $, esc, fmtMoney, fmtPop, setHTML } from './util';
import { ERA_NAMES, ERA_NUMERAL, regionEra } from '../sim/eras';
import { civicStatus } from '../sim/urban';
import { icon } from './icons';
import type { Tab } from './game';

/* ------------------------------------------------------------ ticker */
const KIND_MARK: Record<NewsItem['kind'], string> = { info: '·', good: '▲', bad: '▼', crisis: '!' };
export function mountTicker(g: Game) {
  const root = $('#ticker');
  root.innerHTML = `<div class="lbl eyebrow">News</div><div class="items"></div>`;
  const items = $('.items', root);
  let lastId = -1;
  const draw = () => {
    const list = g.recentNews.slice(-5).reverse();
    if (!list.length) { setHTML(items, `<div class="none">No news yet. The world is quiet.</div>`); return; }
    const fresh = list[0].id !== lastId; lastId = list[0].id;
    setHTML(items, list.map((n, i) => {
      const d = dateOf(n.day);
      return `<button data-n="${n.id}" class="${fresh && i === 0 ? 'fresh' : ''}" title="${esc(n.text)}"><span class="k" aria-label="${n.kind}">${KIND_MARK[n.kind]}</span><span class="trunc">${esc(n.text)}</span><span class="d">${d.dom} ${MONTHS[d.month]}</span></button>`;
    }).join(''));
  };
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button[data-n]') as HTMLElement | null; if (!b) return;
    const n = g.recentNews.find((x) => x.id === +b.dataset.n!); if (!n) return;
    if (n.region !== undefined) g.focusRegion(n.region); else if (n.nation !== undefined) g.selectNation(n.nation);
  });
  g.onChange(draw);
  return draw;
}

/* ------------------------------------------------------------ advisor */
interface Alert { id: string; badge: string; text: string; tab: Tab; policy?: PolicyKey }
export function mountAdvisor(g: Game) {
  const root = $('#advisor');
  const dismissed = new Set<string>();
  const alerts = (): Alert[] => {
    const n = g.me, out: Alert[] = [];
    if (n.inflation > 8) out.push({ id: 'infl', badge: 'Inflation', text: `${n.inflation.toFixed(1)}% ↑`, tab: 'policies', policy: 'subsidies' });
    if (n.pollution > 0.45) out.push({ id: 'smog', badge: 'Smog critical', text: `${(n.pollution * 100).toFixed(0)}% ↑`, tab: 'policies', policy: 'envLaw' });
    if (n.treasury < 0) out.push({ id: 'debt', badge: 'Deficit', text: 'Treasury below zero ↓', tab: 'policies', policy: 'incomeTax' });
    if (n.unrest > 0.4) out.push({ id: 'unrest', badge: 'Strike risk', text: `Unrest ${(n.unrest * 100).toFixed(0)}% ↑`, tab: 'policies', policy: 'welfare' });
    if (n.unemployment > 0.12) out.push({ id: 'jobs', badge: 'Jobs', text: `${(n.unemployment * 100).toFixed(0)}% unemployed ↑`, tab: 'policies', policy: 'subsidies' });
    if (n.approvalTotal < 40) out.push({ id: 'appr', badge: 'Approval low', text: `${n.approvalTotal.toFixed(0)}% ↓`, tab: 'government' });
    if (n.stability < 30) out.push({ id: 'stab', badge: 'Unstable', text: `${n.stability.toFixed(0)}% ↓`, tab: 'government' });
    if (n.gov === 'dictatorship' && n.militaryLoyalty < 35) out.push({ id: 'army', badge: 'Army wavering', text: `Loyalty ${n.militaryLoyalty.toFixed(0)}% ↓`, tab: 'policies', policy: 'military' });
    return out;
  };
  const draw = () => {
    const now = alerts();
    for (const id of [...dismissed]) if (!now.some((a) => a.id === id)) dismissed.delete(id);
    const shown = now.filter((a) => !dismissed.has(a.id)).slice(0, 4);
    setHTML(root, shown.map((a) => `<div class="pill" data-id="${a.id}"><button class="open" data-open="${a.id}" title="Open the controls that fix this"><b>[${a.badge}]</b> <span class="num">${a.text}</span></button><button class="dismiss" data-dis="${a.id}" aria-label="Dismiss ${a.badge}">${icon('x', 16)}</button></div>`).join(''));
    (root as any)._alerts = shown;
  };
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const o = t.closest('[data-open]') as HTMLElement | null, d = t.closest('[data-dis]') as HTMLElement | null;
    if (d) { dismissed.add(d.dataset.dis!); draw(); }
    else if (o) { const a = ((root as any)._alerts as Alert[]).find((x) => x.id === o.dataset.open); if (a) g.openTab(a.tab, a.policy); }
  });
  g.onChange(draw);
  return draw;
}

/* ------------------------------------------------------------ inspect */
export function mountInspect(g: Game) {
  const root = $('#inspect');
  let cur: { kind: string; arch?: string; region: number; point: { x: number; y: number; z: number } } | null = null;
  const body = (): string => {
    if (!cur) return '';
    const s = g.s, r = s.regions[cur.region], n = s.nations[r.nation], pop = regionPop(r);
    const flow = totalTrade(s, n.id), ports = Math.max(1, s.regions.filter((x) => x.nation === n.id && x.port).length);
    let title = '', rows: [string, string][] = [], status = '';
    if (cur.kind === 'port') {
      const load = flow / ports / 60;
      const sanc = s.nations.some((o) => s.sanctions[n.id][o.id] > 0 || s.sanctions[o.id][n.id] > 0);
      status = sanc ? 'Disrupted by sanctions' : load > 1 ? 'Congested' : load > 0.4 ? 'Busy' : 'Quiet';
      title = `Port of ${r.name}`;
      rows = [['Output', `${n.tradeBoost >= 0 ? '+' : ''}${(n.tradeBoost * 100 * (r.coast ? 1.6 : 0.6)).toFixed(0)}% trade`], ['Nation trade', `${fmtMoney(flow)}/yr`], ['Status', status]];
    } else if (cur.kind === 'civic' && cur.arch) {
      const info = civicStatus(s, r, cur.arch); title = info.title; status = info.status; rows = [...info.rows, ['Status', info.status]];
    } else if (cur.kind === 'factory') {
      title = `${r.name} industrial zone`;
      status = r.strike > 0 ? `Strike · ${r.strike} d` : r.pollution > 0.5 ? 'Smog critical' : 'Operating';
      rows = [['Capacity', `${r.industry.toFixed(1)} units`], ['Pollution', `${(r.pollution * 100).toFixed(0)}%`], ['Unrest', `${(r.unrest * 100).toFixed(0)}%`], ['Status', status]];
    } else {
      title = `${r.name} city`;
      status = r.unrest > 0.45 ? 'Strike risk' : r.quake > 0 ? 'Recovering' : 'Stable';
      rows = [['Population', fmtPop(pop)], ['Era', `${ERA_NUMERAL[regionEra(r)]} · ${ERA_NAMES[regionEra(r)]}`], ['Output', `${fmtMoney(r.output)}/yr`], ['Road tier', `${r.roadTier} of 4`], ['Wealth tier', `${r.tier} of 5`], ['Land value', r.landValue.toFixed(0)], ['Infant mortality', `${(r.imr * 100).toFixed(0)}%`], ['Capacity', fmtPop(r.capacity)], ['Unemployment', `${(r.unemployment * 100).toFixed(0)}%`], ['Status', status]];
    }
    return `<div class="row sp"><b class="trunc">${esc(title)}</b><button data-close aria-label="Close card">${icon('x', 16)}</button></div>
      <div class="row"><span class="swatch" style="background:${esc(n.color)}"></span><span class="eyebrow trunc">${esc(n.name)} · ${GOVS[n.gov].label}</span></div>
      <table class="t">${rows.map(([k, v]) => `<tr><th>${k}</th><td class="num">${esc(v)}</td></tr>`).join('')}</table>`;
  };
  const place = () => {
    if (!cur) return;
    const p = g.gfx.project(cur.point.x, cur.point.y, cur.point.z);
    if (!p.visible) { root.hidden = true; return; }
    root.hidden = false;
    const w = 288, h = root.offsetHeight || 180;
    root.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, p.x + 16)) + 'px';
    root.style.top = Math.max(72, Math.min(window.innerHeight - h - 56, p.y - h / 2)) + 'px';
  };
  const draw = () => { if (!cur) { root.hidden = true; return; } setHTML(root, body()); place(); };
  root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-close]')) { cur = null; draw(); } });
  g.onChange(draw);
  return {
    show(hit: Extract<PickResult, { type: 'entity' }>) { cur = { kind: hit.kind, arch: hit.arch, region: hit.region, point: hit.point }; root.hidden = false; draw(); (root as any)._h = null; draw(); },
    hide() { cur = null; draw(); },
    get open() { return !!cur; },
    reposition: place,
  };
}

/* ------------------------------------------------------------ dilemma */
export function describeFx(fx: Fx): string[] {
  const l: string[] = [];
  if (fx.treasuryPct) l.push(`Treasury ${fx.treasuryPct > 0 ? '+' : '−'}${Math.abs(fx.treasuryPct)}% of GDP`);
  if (fx.popPct) l.push(`Population ${fx.popPct > 0 ? '+' : '−'}${Math.abs(fx.popPct)}%`);
  if (fx.approval) l.push(`Approval ${fx.approval > 0 ? '+' : '−'}${Math.abs(fx.approval)} pts, all classes`);
  if (fx.unrest) l.push(`Unrest ${fx.unrest > 0 ? '+' : '−'}${Math.abs(fx.unrest * 100).toFixed(0)} pts`);
  if (fx.industryDelta) l.push(`Industry ${fx.industryDelta > 0 ? '+' : '−'}${Math.abs(fx.industryDelta)} units in the region`);
  if (fx.buildDelta) l.push(`Region development ${fx.buildDelta > 0 ? '+' : '−'}${Math.abs(fx.buildDelta)}`);
  if (fx.mineralsBoost) l.push(`Mineral wealth +${(fx.mineralsBoost * 100).toFixed(0)}%`);
  if (fx.relation) l.push(`Relations with all nations +${fx.relation}`);
  for (const m of fx.mods ?? []) {
    const parts: string[] = [];
    if (m.outputMult) parts.push(`output ×${m.outputMult}`);
    if (m.pollutionMult) parts.push(`pollution ×${m.pollutionMult}`);
    if (m.approval) parts.push(`approval ${m.approval > 0 ? '+' : '−'}${Math.abs(m.approval)}`);
    if (m.unrest) parts.push(`unrest ${m.unrest > 0 ? '+' : '−'}${Math.abs(m.unrest * 100).toFixed(0)}`);
    if (m.treasuryPerDay) parts.push(`treasury ${m.treasuryPerDay > 0 ? '+' : '−'}${Math.abs(m.treasuryPerDay * 365 * 100).toFixed(0)}% GDP/yr`);
    if (parts.length) l.push(`${m.label}: ${parts.join(', ')} for ${m.days} days`);
  }
  return l;
}
export function mountDilemma(g: Game) {
  const root = $('#modal');
  let shown = -1;
  const draw = () => {
    const d: Dilemma | null = g.s.pendingDilemma;
    if (!d) { root.hidden = true; shown = -1; return; }
    if (shown === d.id) return;
    shown = d.id; root.hidden = false;
    root.innerHTML = `<div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="dl-t" aria-describedby="dl-d">
      <div class="eyebrow">Sim paused — decision required</div><h1 id="dl-t" style="font:700 24px/32px var(--sans)">${esc(d.title)}</h1><p id="dl-d" class="copy">${esc(d.text)}</p>
      <div class="opts">${d.options.map((o, i) => `<button class="opt" data-o="${i}"><b>${esc(o.label)}</b><span class="copy">${esc(o.desc)}</span><ul>${describeFx(o.fx).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></button>`).join('')}</div></div>`;
    (root.querySelector('.opt') as HTMLElement).focus();
  };
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-o]') as HTMLElement | null; if (!b) return;
    g.sim.dispatch({ type: 'resolveDilemma', option: +b.dataset.o! }); g.gfx.sync(); root.hidden = true; shown = -1; g.changed();
  });
  g.onChange(draw);
  return draw;
}

export function toast(msg: string) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}
