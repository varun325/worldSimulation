import { DEFAULT_NATIONS, NAME_POOL, PALETTE, type NationSpec } from '../sim/Simulation';
import { EARLY_GOVS, GOVS } from '../sim/governments';
import { policyText } from '../sim/eras';
import { POLICY_META } from '../sim/policies';
import { generateWorld, MAX_NATIONS, N } from '../sim/world/worldgen';
import type { GovType, PolicyKey } from '../sim/types';
import { $, esc } from './util';
import { icon } from './icons';

export interface StartConfig { seed: number; nations: NationSpec[]; player: number; disasterFrequency: number; growthSpeed: number }
export const DISASTER_LEVELS = [{ v: 0.25, label: 'Rare' }, { v: 1, label: 'Normal' }, { v: 2, label: 'Frequent' }, { v: 3, label: 'Relentless' }];
export const GROWTH_LEVELS = [{ v: 0.5, label: 'Slow' }, { v: 1, label: 'Standard' }, { v: 2, label: 'Fast' }];
export interface StartController { show(opts?: { onBack?: () => void; onStart?: (c: StartConfig) => void }): void }
interface Row { name: string; color: string; gov: GovType; policies: Partial<Record<PolicyKey, number>> }

export function mountStart(onStart: (c: StartConfig) => void, opts: { onBack?: () => void; hidden?: boolean } = {}): StartController {
  const root = $('#start');
  let rows: Row[] = DEFAULT_NATIONS.map((d) => ({ name: d.name!, color: d.color!, gov: d.gov, policies: {} }));
  let sel = 0, player = 0, seed = 20250101, error = '', disasters = 1, growth = 1;
  let previewTimer = 0;

  const render = () => {
    const cur = rows[sel], gov = GOVS[cur.gov];
    root.innerHTML = `
      <header><div><div class="eyebrow">Executive briefing</div><b style="font-size:14px;letter-spacing:.12em;text-transform:uppercase">World Simulation</b></div>
        <div class="mini">${opts.onBack ? '<button data-act="back">Back to menu</button>' : ''}<label class="eyebrow" for="seed">Map seed</label><input id="seed" type="number" value="${seed}" min="1" step="1" aria-label="Map seed"><button data-act="rand">Randomise map</button></div></header>
      <div class="stage">
        <section class="col" aria-label="Nation roster"><h2 class="hd">Nations <span class="num">${rows.length} / ${MAX_NATIONS}</span></h2>
          <div class="roster">${rows.map((r, i) => `<div class="rrow"><button class="pick ${i === sel ? 'on' : ''}" data-pick="${i}" aria-pressed="${i === sel}"><span class="swatch" style="background:${esc(r.color)}"></span><span class="trunc">${esc(r.name || 'Unnamed')}</span>${i === player ? '<span class="badge brass">You</span>' : ''}</button><button class="rm" data-rm="${i}" aria-label="Remove ${esc(r.name)}" ${rows.length <= 1 ? 'disabled' : ''}>${icon('x', 16)}</button></div>`).join('')}</div>
          <button data-act="add" ${rows.length >= MAX_NATIONS ? 'disabled' : ''}>Add nation</button>
          <div class="field"><span class="eyebrow">Disaster frequency</span><div class="seg3" role="group" aria-label="Disaster frequency">${DISASTER_LEVELS.map((l) => `<button data-dis="${l.v}" aria-pressed="${l.v === disasters}">${l.label}</button>`).join('')}</div></div>
          <div class="field"><span class="eyebrow">Growth speed</span><div class="seg3" role="group" aria-label="Growth speed">${GROWTH_LEVELS.map((l) => `<button data-gro="${l.v}" aria-pressed="${l.v === growth}">${l.label}</button>`).join('')}</div></div>
          <p class="copy">Nations are placed west to east in list order. Neighbours are whoever shares a border once the map grows its territories.</p>
          <canvas class="preview" id="preview" width="${(N - 1) / 2 + 1}" height="${(N - 1) / 2 + 1}" aria-label="Map preview"></canvas></section>
        <section class="dossier sel col" aria-label="Nation dossier"><div class="file">File ${String(sel + 1).padStart(2, '0')} / ${esc((cur.name || 'Unnamed').toUpperCase())}</div>
          <h1 class="trunc">${esc(cur.name || 'Unnamed')}</h1>
          <div class="field"><label class="eyebrow" for="nm">Name</label><input type="text" id="nm" value="${esc(cur.name)}" maxlength="24"></div>
          <div class="field"><span class="eyebrow">Colour</span><div class="colors" role="group" aria-label="Colour">${PALETTE.map((c) => `<button data-color="${c}" aria-pressed="${c === cur.color}" aria-label="Colour ${c}"><span class="swatch" style="background:${c}"></span></button>`).join('')}</div></div>
          <div class="field"><span class="eyebrow">Government</span><div class="seg" role="group" aria-label="Government">${EARLY_GOVS.map((g) => GOVS[g]).map((x) => `<button data-gov="${x.id}" aria-pressed="${x.id === cur.gov}">${x.label}</button>`).join('')}</div></div>
          <div class="field"><span class="eyebrow">Role</span><button data-act="me" aria-pressed="${sel === player}">${sel === player ? 'You command this nation' : 'Command this nation'}</button></div>
          <details><summary class="eyebrow" style="min-height:44px;display:flex;align-items:center;cursor:pointer">Starting policies (${Object.keys(cur.policies).length} overridden)</summary>
            <div class="pols">${POLICY_META.map((m) => { const [lo, hi] = gov.limits[m.key]; const v = cur.policies[m.key] ?? gov.defaults[m.key];
              return `<div class="gridrow"><span class="eyebrow">${policyText(1, m.key).label}</span><input type="range" min="${lo}" max="${hi}" value="${v}" data-pol="${m.key}" aria-label="${policyText(1, m.key).label}"><span class="num">${v}</span></div>`; }).join('')}
              <button data-act="polreset">Reset policies</button></div></details></section>
        <section class="dossier col" aria-label="Government dossier"><div class="file">Government dossier</div><h1>${gov.label}</h1><p class="copy">${gov.blurb}</p>
          <table class="t"><tr><th>Elections</th><td>${gov.democracy ? 'Every 4 years' : 'None'}</td></tr><tr><th>Influence W / M / E</th><td class="num">${gov.weights.map((x) => (x * 100).toFixed(0)).join(' / ')}</td></tr>
            <tr><th>Productivity</th><td class="num">×${gov.outputMult.toFixed(2)}</td></tr><tr><th>Innovation</th><td class="num">×${gov.innovation.toFixed(2)}</td></tr>
            <tr><th>Admin cost</th><td class="num">${(gov.admin * 100).toFixed(1)}% GDP</td></tr><tr><th>Corruption leak</th><td class="num">${(gov.corruption * 100).toFixed(1)}% GDP</td></tr>
            ${POLICY_META.map((m) => `<tr><th>${policyText(1, m.key).label}</th><td class="num">${gov.limits[m.key][0]}–${gov.limits[m.key][1]}</td></tr>`).join('')}</table>
          <p class="copy"><b>Stability.</b> ${gov.stabilityNote}</p></section>
      </div>
      <footer><div>${error ? `<div class="error" role="alert">${esc(error)}</div>` : `<span class="copy">You will govern <b>${esc(rows[player].name || 'Unnamed')}</b> among ${rows.length} nation${rows.length > 1 ? 's' : ''}.</span>`}</div>
        <button class="primary" data-act="go">Assume command</button></footer>`;
    drawPreview();
  };

  const drawPreview = () => {
    clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => {
      const cv = document.getElementById('preview') as HTMLCanvasElement | null; if (!cv) return;
      const g = generateWorld(seed, rows.length), ctx = cv.getContext('2d')!, M = cv.width;
      const img = ctx.createImageData(M, M);
      const natAt = (x: number, y: number) => { const q = g.world.cellRegion[Math.min(N - 1, y * 2) * N + Math.min(N - 1, x * 2)]; return q >= 0 ? g.regions[q].nation : -1; };
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const k = Math.min(N - 1, j * 2) * N + Math.min(N - 1, i * 2), r = g.world.cellRegion[k], o = (j * M + i) * 4;
        let c = [11, 14, 19];
        if (r >= 0) {
          const n = g.regions[r].nation, hex = rows[Math.min(n, rows.length - 1)].color;
          const v = parseInt(hex.slice(1), 16), f = n === sel ? 1 : 0.55;
          c = [((v >> 16) & 255) * f, ((v >> 8) & 255) * f, (v & 255) * f];
          const e = natAt(i + 1, j), s = natAt(i, j + 1);
          if ((e >= 0 && e !== n) || (s >= 0 && s !== n)) c = [11, 14, 19];
        } else if (g.world.heights[k] > 0) c = [40, 46, 56];
        img.data.set([c[0], c[1], c[2], 255], o);
      }
      ctx.putImageData(img, 0, 0);
    }, 60);
  };

  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'nm') {
      rows[sel].name = t.value;
      root.querySelector('.file')!.textContent = `File ${String(sel + 1).padStart(2, '0')} / ${(t.value || 'Unnamed').toUpperCase()}`;
      root.querySelector('.dossier h1')!.textContent = t.value || 'Unnamed';
      root.querySelectorAll('.rrow .trunc')[sel].textContent = t.value || 'Unnamed';
    } else if (t.id === 'seed') { seed = Math.max(1, Math.floor(+t.value || 1)); drawPreview(); }
    else if (t.dataset.pol) {
      const k = t.dataset.pol as PolicyKey;
      rows[sel].policies[k] = +t.value; (t.nextElementSibling as HTMLElement).textContent = t.value;
      if (+t.value === GOVS[rows[sel].gov].defaults[k]) delete rows[sel].policies[k];
    }
  });
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const q = (s: string) => t.closest(s) as HTMLElement | null; let b: HTMLElement | null;
    error = '';
    if ((b = q('[data-pick]'))) { sel = +b.dataset.pick!; return render(); }
    if ((b = q('[data-rm]'))) { const i = +b.dataset.rm!; if (rows.length > 1) { rows.splice(i, 1); if (player === i) player = 0; else if (player > i) player--; sel = Math.min(sel, rows.length - 1); render(); } return; }
    if ((b = q('[data-dis]'))) { disasters = +b.dataset.dis!; return render(); }
    if ((b = q('[data-gro]'))) { growth = +b.dataset.gro!; return render(); }
    if ((b = q('[data-color]'))) { rows[sel].color = b.dataset.color!; return render(); }
    if ((b = q('[data-gov]'))) { rows[sel].gov = b.dataset.gov as GovType; rows[sel].policies = {}; return render(); }
    if ((b = q('[data-act]'))) {
      const a = b.dataset.act;
      if (a === 'add' && rows.length < MAX_NATIONS) {
        const used = new Set(rows.map((r) => r.color)), usedN = new Set(rows.map((r) => r.name));
        rows.push({ name: NAME_POOL.find((n) => !usedN.has(n)) ?? `Nation ${rows.length + 1}`, color: PALETTE.find((c) => !used.has(c)) ?? PALETTE[rows.length % PALETTE.length], gov: EARLY_GOVS[rows.length % 3], policies: {} });
        sel = rows.length - 1; render();
      } else if (a === 'rand') { seed = 1 + Math.floor(Math.random() * 999999999); render(); }
      else if (a === 'me') { player = sel; render(); }
      else if (a === 'back') { root.style.display = 'none'; root.innerHTML = ''; opts.onBack?.(); }
      else if (a === 'polreset') { rows[sel].policies = {}; render(); }
      else if (a === 'go') {
        const names = rows.map((r) => r.name.trim().toLowerCase());
        if (names.some((n) => !n)) { error = 'Every nation needs a name.'; return render(); }
        if (new Set(names).size !== names.length) { error = 'Two nations share a name. Rename one to continue.'; return render(); }
        root.classList.add('leaving');
        const cfg: StartConfig = { seed, player, disasterFrequency: disasters, growthSpeed: growth, nations: rows.map((r) => ({ name: r.name.trim(), color: r.color, gov: r.gov, policies: r.policies })) };
        setTimeout(() => { root.innerHTML = ''; root.classList.remove('leaving'); root.style.display = 'none'; onStart(cfg); }, 240);
      }
    }
  });
  if (opts.hidden) { root.style.display = 'none'; root.innerHTML = ''; } else render();
  return { show(o) { if (o?.onBack) opts.onBack = o.onBack; if (o?.onStart) onStart = o.onStart; root.style.display = ''; render(); (root.querySelector('button.pick.on') as HTMLElement | null)?.focus(); } };
}
