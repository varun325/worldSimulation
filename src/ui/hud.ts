import type { Game } from './game';
import { SPEEDS } from './game';
import { LENSES, LENS_INFO, lensStops } from '../render/terrain';
import { GOVS } from '../sim/governments';
import { dateString } from '../sim/types';
import { $, fmtMoney, fmtPop, setHTML, esc } from './util';
import { spark } from './charts';
import { icon } from './icons';

const METRICS = [
  { id: 'treasury', label: 'Treasury' }, { id: 'gdp', label: 'GDP' }, { id: 'pop', label: 'Population' },
  { id: 'approval', label: 'Approval' }, { id: 'stab', label: 'Stability' },
] as const;
const SPEED_ICONS = ['pause', 'play', 'play2', 'play3'];
const SPEED_LABELS = ['Pause', 'Speed 1x', 'Speed 2x', 'Speed 5x'];

const signed = (v: number, f: (x: number) => string) => `${v > 0 ? '▲ +' : '▼ −'}${f(Math.abs(v))}`;

export function mountHud(g: Game) {
  const top = $('#topbar'), lens = $('#lensbar'), legend = $('#legend');
  top.innerHTML = `
    <div class="nation-chip"><span class="swatch"></span><div class="trunc"><b class="nm trunc"></b><span class="gv eyebrow"></span></div></div>
    <div class="metrics" role="group" aria-label="National metrics">${METRICS.map((m) => `<div class="metric" data-m="${m.id}"><label class="eyebrow">${m.label}</label><div class="val"><span class="v">–</span><span class="g"></span></div><canvas aria-hidden="true"></canvas></div>`).join('')}</div>
    <div class="clock"><div class="date" aria-label="Date"></div><div class="speed" role="group" aria-label="Simulation speed">
      ${SPEED_ICONS.map((ic, i) => `<button data-s="${i}" aria-label="${SPEED_LABELS[i]}" title="${SPEED_LABELS[i]} (${i + 1})">${icon(ic)}</button>`).join('')}</div></div>`;
  lens.innerHTML = LENSES.map((l) => `<button data-l="${l.id}" aria-pressed="false" title="Map lens: ${l.label} (${l.key})"><kbd>${l.key}</kbd>${l.label}</button>`).join('') +
    `<span class="sep"></span><button id="btn-night" aria-pressed="false" title="Day/night cycle (N)">Night</button><button id="btn-cine" aria-pressed="false" title="Cinema mode (H)">Cinema</button><button id="btn-drawer" aria-pressed="true" title="Command console (D)">Console</button><button id="btn-menu" title="Main menu (Esc)">Menu</button>`;
  top.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button[data-s]') as HTMLElement | null; if (b) g.setSpeed(+b.dataset.s!); });
  lens.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const b = t.closest('button[data-l]') as HTMLElement | null;
    if (b) g.setLens(b.dataset.l as any);
    if (t.closest('#btn-night')) g.toggleNight();
    if (t.closest('#btn-cine')) g.toggleCinema();
    if (t.closest('#btn-menu')) g.openMenu();
    if (t.closest('#btn-drawer')) { g.drawerOpen = !g.drawerOpen; g.changed(); }
  });
  let exit = document.getElementById('cine-exit') as HTMLButtonElement | null;
  if (!exit) { exit = document.createElement('button'); exit.id = 'cine-exit'; exit.textContent = 'Exit cinema (H)'; exit.onclick = () => g.toggleCinema(); document.body.appendChild(exit); }

  const draw = () => {
    const n = g.me, s = g.s;
    $('.nm', top).textContent = n.name; $('.gv', top).textContent = GOVS[n.gov].label;
    ($('.swatch', top) as HTMLElement).style.background = n.color;
    $('.date', top).textContent = dateString(s.day);
    top.querySelectorAll('.speed button').forEach((b, i) => { const on = SPEEDS[i] === g.speed; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    lens.querySelectorAll('button[data-l]').forEach((b) => { const on = (b as HTMLElement).dataset.l === g.lens; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    for (const [id, on] of [['btn-night', g.night], ['btn-cine', g.cinema], ['btn-drawer', g.drawerOpen]] as const) { const b = $('#' + id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    const pv = g.preview;
    const rows: Record<string, { v: string; series: number[]; d?: number; fmt: (x: number) => string; low: boolean }> = {
      treasury: { v: fmtMoney(n.treasury), series: [...n.hist.treasury.slice(-11), n.treasury], d: pv?.treasury, fmt: fmtMoney, low: n.treasury < 0 },
      gdp: { v: fmtMoney(n.gdp), series: [...n.hist.gdp.slice(-11), n.gdp], d: pv?.gdp, fmt: fmtMoney, low: false },
      pop: { v: fmtPop(n.pop), series: [...n.hist.pop.slice(-11), n.pop], d: pv?.pop, fmt: fmtPop, low: false },
      approval: { v: `${n.approvalTotal.toFixed(0)}%`, series: [...n.hist.approval.slice(-11), n.approvalTotal], d: pv?.approval, fmt: (x) => x.toFixed(1) + ' pts', low: n.approvalTotal < 40 },
      stab: { v: `${n.stability.toFixed(0)}%`, series: [...n.hist.stab.slice(-11), n.stability], d: pv?.stability, fmt: (x) => x.toFixed(1) + ' pts', low: n.stability < 30 },
    };
    for (const m of METRICS) {
      const node = $(`.metric[data-m="${m.id}"]`, top), r = rows[m.id];
      $('.v', node).textContent = r.v;
      node.classList.toggle('warn', r.low);
      setHTML($('.g', node), r.d !== undefined && Math.abs(r.d) > 1e-6 ? `<span title="Projected over 45 days if applied">${signed(r.d, r.fmt)}</span>` : '');
      spark($('canvas', node) as HTMLCanvasElement, r.series, '#F1F5F9');
    }
    // legend
    const info = LENS_INFO[g.lens];
    if (g.lens === 'political') {
      setHTML(legend, `<h2 class="hd">Lens · Nations</h2><ul>${s.nations.map((x) => `<li><span class="swatch" style="background:${esc(x.color)}"></span><span class="trunc">${esc(x.name)}</span>${x.isPlayer ? '<span class="badge brass">You</span>' : ''}</li>`).join('')}</ul>
        <div class="hatch" title="Dark lines mark borders"></div><div class="eyebrow">Hatched line · border</div>`);
    } else {
      const stops = lensStops(g.lens as any);
      setHTML(legend, `<h2 class="hd">Lens · ${info.title}</h2><div class="bar" style="background:linear-gradient(90deg,${stops.join(',')})"></div>
        <div class="ticks"><span>0</span><span>50</span><span>100</span></div>
        <div class="row sp"><span class="eyebrow">◂ ${info.lo}</span><span class="eyebrow">${info.hi} ▸</span></div>`);
    }
  };
  g.onChange(draw);
  return draw;
}
