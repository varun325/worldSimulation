import { saveBranches, loadBranches } from '../storage/persistence';
import type { Game, Tab } from './game';
import { GOVS, govsForEra } from '../sim/governments';
import { nationEra, policyText, ERA_NAMES, ERA_NUMERAL, regionPersons } from '../sim/eras';
import { POLICY_META } from '../sim/policies';
import { TECHS } from '../sim/tech';
import { previewPolicy } from '../sim/forecast';
import { factionStances } from '../sim/agents/factions';
import { totalTrade } from '../sim/economy';
import { runWhatIf, serialize, deserialize, type WhatIfResult } from '../sim/snapshots';
import { CLASS_NAMES, dateString, type GovType, type PolicyKey } from '../sim/types';
import { $, esc, fmtMoney, fmtPop, setHTML } from './util';

const TABS: { id: Tab; label: string }[] = [
  { id: 'policies', label: 'Policies' }, { id: 'government', label: 'Government' }, { id: 'agents', label: 'Agents' },
  { id: 'diplomacy', label: 'Diplomacy' }, { id: 'tech', label: 'Tech' }, { id: 'branches', label: 'Branches' },
];
const sgnM = (v: number) => `${v >= 0 ? '▲ +' : '▼ −'}${fmtMoney(Math.abs(v))}`;
const sgn = (v: number, d = 1) => `${v >= 0 ? '▲ +' : '▼ −'}${Math.abs(v).toFixed(d)}`;

interface Saved { id: number; label: string; day: number; seed: number; json: string }

export function mountDrawer(g: Game, sessionId: () => string = () => 'default') {
  const root = $('#drawer');
  root.innerHTML = `<div class="tabs" role="tablist" aria-label="Console sections">${TABS.map((t) => `<button role="tab" data-tab="${t.id}" aria-selected="false">${t.label}</button>`).join('')}</div>
    <div class="body" id="drawer-body" role="tabpanel" tabindex="-1"></div><div class="foot" id="drawer-foot" hidden></div>`;
  const body = $('#drawer-body'), foot = $('#drawer-foot');
  let builtKey = '';
  let message = '';
  let confirmGov: GovType | null = null;
  let saved: Saved[] = [];
  let storageError = '';
  let whatIf: { result?: WhatIfResult; running?: boolean; gov: GovType; years: number; from?: number } = { gov: 'communism', years: 3 };
  /** What-if snapshots live in IndexedDB, one list per session. Legacy localStorage entries migrate once. */
  const persist = () => { saveBranches(sessionId(), saved).then(() => { storageError = ''; }, () => { storageError = 'Could not store the snapshot in this browser (storage is full or blocked). It is kept for this session only.'; render(); }); };
  void loadBranches(sessionId()).then((list) => {
    let legacy: Saved[] = []; try { legacy = JSON.parse(localStorage.getItem('ws.snapshots') || '[]'); localStorage.removeItem('ws.snapshots'); } catch { /* none */ }
    const known = new Set(list.map((x) => x.id)); saved = [...saved, ...list, ...legacy.filter((x) => !known.has(x.id))].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i).slice(0, 5);
    if (legacy.length) persist();
    render();
  });

  root.querySelector('.tabs')!.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button[data-tab]') as HTMLElement | null; if (b) { g.openTab(b.dataset.tab as Tab); } });

  /* ------------------------------------------------ policies */
  let forecastTimer = 0;
  const schedulePreview = () => {
    clearTimeout(forecastTimer);
    if (!Object.keys(g.pending).length) { g.preview = null; g.changed(); return; }
    forecastTimer = window.setTimeout(() => { g.preview = previewPolicy(g.sim, g.s.player, g.pending); g.changed(); }, 120);
  };
  const buildPolicies = () => {
    const n = g.me, gov = GOVS[n.gov];
    body.innerHTML = `<div class="sec"><h2 class="hd">Policy levers · ${esc(gov.label)}</h2><p class="copy">Drag a fader to queue a change. Nothing takes effect until you apply. Hatched zones are outside this government's limits.</p></div>
      <div class="sec" id="faders">${POLICY_META.map((m0) => {
        const [lo, hi] = gov.limits[m0.key], m = { ...m0, ...policyText(nationEra(g.s, n), m0.key) };
        return `<div class="fader" data-k="${m.key}"><div class="top"><span class="lab">${m.label}</span><span class="badge brass" data-pend hidden>Pending</span><span class="vals"><span data-val></span></span></div>
          <div class="track"><div class="scale"></div><div class="rail"></div><div class="zone" style="left:0;width:${lo}%"></div><div class="zone" style="left:${hi}%;width:${100 - hi}%"></div><div class="applied" data-ap></div>
          <input type="range" min="0" max="100" step="1" aria-label="${m.label}" data-min="${lo}" data-max="${hi}"></div>
          <div class="desc">${m.desc}</div></div>`;
      }).join('')}</div><div class="sec" id="forecast"></div>`;
    body.querySelectorAll<HTMLInputElement>('.fader input').forEach((inp) => {
      const k = (inp.closest('.fader') as HTMLElement).dataset.k as PolicyKey;
      inp.addEventListener('input', () => {
        const lo = +inp.dataset.min!, hi = +inp.dataset.max!;
        let v = Math.max(lo, Math.min(hi, +inp.value)); inp.value = String(v);
        if (v === g.me.policies[k]) delete g.pending[k]; else g.pending[k] = v;
        updatePolicies(); schedulePreview();
      });
    });
  };
  const updatePolicies = () => {
    const n = g.me;
    body.querySelectorAll<HTMLElement>('.fader').forEach((f) => {
      const k = f.dataset.k as PolicyKey, inp = f.querySelector('input') as HTMLInputElement;
      const applied = n.policies[k], pend = g.pending[k];
      const shown = pend ?? applied;
      if (document.activeElement !== inp || pend === undefined) inp.value = String(shown);
      f.classList.toggle('pending', pend !== undefined);
      f.classList.toggle('hl', g.highlightPolicy === k);
      (f.querySelector('[data-pend]') as HTMLElement).hidden = pend === undefined;
      (f.querySelector('[data-val]') as HTMLElement).textContent = pend !== undefined ? `${applied} → ${pend}` : `${applied}`;
      (f.querySelector('[data-ap]') as HTMLElement).style.left = applied + '%';
    });
    const pv = g.preview, pending = Object.keys(g.pending).length;
    const fc = body.querySelector('#forecast') as HTMLElement;
    if (fc) setHTML(fc, pending ? (pv ? `<h2 class="hd">Projected after 45 days</h2><table class="t">
        <tr><th>Treasury</th><td class="num">${sgnM(pv.treasury)}</td></tr><tr><th>GDP</th><td class="num">${sgnM(pv.gdp)}</td></tr>
        <tr><th>Approval</th><td class="num">${sgn(pv.approval)} pts</td></tr><tr><th>Stability</th><td class="num">${sgn(pv.stability)} pts</td></tr>
        <tr><th>Corporate growth</th><td class="num">${sgn(pv.industry, 2)} units</td></tr><tr><th>Pollution</th><td class="num">${sgn(pv.pollution * 100)} pts</td></tr>
        <tr><th>Unrest</th><td class="num">${sgn(pv.unrest * 100)} pts</td></tr></table>` : `<div class="empty">Calculating projection…</div>`)
      : `<div class="empty">No changes queued. Move a fader to see its projected effect.</div>`);
    foot.hidden = !(g.tab === 'policies' && pending);
    if (pending) setHTML(foot, `<div class="info"><b class="num">${pending}</b> change${pending > 1 ? 's' : ''} queued</div><button data-act="reset">Reset</button><button class="primary" data-act="apply">Apply policies</button>`);
  };

  /* ------------------------------------------------ other tabs */
  const nationChips = () => `<div class="chips" role="group" aria-label="Select nation">${g.s.nations.map((x) => `<button data-sel="${x.id}" aria-pressed="${x.id === g.selected}" class="${x.id === g.selected ? 'on' : ''}"><span class="swatch" style="background:${esc(x.color)}"></span><span class="trunc">${esc(x.name)}</span></button>`).join('')}</div>`;

  const governmentHtml = () => {
    const s = g.s, n = s.nations[g.selected], gov = GOVS[n.gov], mine = n.id === s.player;
    const cool = Math.max(0, 720 - (s.day - n.lastGovChange));
    const w = gov.weights.map((x) => `${(x * 100).toFixed(0)}`).join(' / ');
    return `<div class="sec">${nationChips()}</div>
      <div class="sec"><h2 class="hd">File · ${esc(n.name)} · ${esc(gov.label)}</h2><p class="copy">${gov.blurb}</p><p class="copy"><b>Stability rule.</b> ${gov.stabilityNote}</p></div>
      <div class="sec"><h2 class="hd">Government traits</h2><table class="t">
        <tr><th>Elections</th><td>${gov.democracy ? 'Every 4 years' : 'None'}</td></tr>
        <tr><th>Influence W / M / E</th><td class="num">${w}</td></tr>
        <tr><th>Productivity</th><td class="num">×${gov.outputMult.toFixed(2)}</td></tr><tr><th>Innovation</th><td class="num">×${gov.innovation.toFixed(2)}</td></tr>
        <tr><th>Admin cost</th><td class="num">${(gov.admin * 100).toFixed(1)}% GDP</td></tr><tr><th>State revenue</th><td class="num">${(gov.stateRevenue * 100).toFixed(0)}% GDP</td></tr>
        <tr><th>Corruption leak</th><td class="num">${(gov.corruption * 100).toFixed(1)}% GDP</td></tr></table></div>
      <div class="sec"><h2 class="hd">Live status</h2><table class="t">
        <tr><th>Treasury</th><td class="num">${fmtMoney(n.treasury)}${n.treasury < 0 ? ' <span class="badge">Deficit</span>' : ''}</td></tr><tr><th>GDP</th><td class="num">${fmtMoney(n.gdp)}</td></tr>
        <tr><th>Population</th><td class="num">${fmtPop(n.pop)}</td></tr><tr><th>Inflation</th><td class="num">${n.inflation.toFixed(1)}%</td></tr>
        <tr><th>Unemployment</th><td class="num">${(n.unemployment * 100).toFixed(1)}%</td></tr><tr><th>Pollution</th><td class="num">${(n.pollution * 100).toFixed(0)}%</td></tr>
        <tr><th>Unrest</th><td class="num">${(n.unrest * 100).toFixed(0)}%${n.unrest > 0.45 ? ' <span class="badge">Strike risk</span>' : ''}</td></tr>
        <tr><th>Army loyalty</th><td class="num">${n.militaryLoyalty.toFixed(0)}%</td></tr><tr><th>Stability</th><td class="num">${n.stability.toFixed(0)}%</td></tr></table></div>
      <div class="sec"><h2 class="hd">Approval by class</h2>${n.approval.map((a, i) => `<div class="row sp"><span>${CLASS_NAMES[i]}</span><span class="num">${a.toFixed(0)}% ${a < 40 ? '<span class="badge">Low</span>' : ''}</span></div><div class="bar2"><i style="width:${a}%"></i></div>`).join('')}</div>
      ${mine ? `<div class="sec"><h2 class="hd">Change government</h2><p class="copy">${nationEra(s, n) < 3 ? 'The old orders hold until the Industrial Revolution; then the modern systems of rule become available.' : 'The modern systems of rule are open to you.'} Switching resets policies to the new system's defaults, costs stability and slows output for months. Allowed once every two years.</p>
        ${cool > 0 ? `<div class="empty">Locked for ${cool} more days.</div>` : `<div class="chips">${govsForEra(nationEra(s, n)).filter((x) => x.id !== n.gov).map((x) => `<button data-gov="${x.id}" ${confirmGov === x.id ? 'class="on"' : ''}>${confirmGov === x.id ? 'Confirm: ' : ''}${x.label}</button>`).join('')}</div>${confirmGov ? `<div class="row"><button class="primary" data-act="govgo">Confirm transition</button><button data-act="govno">Cancel</button></div>` : ''}`}</div>`
      : `<div class="sec"><button data-sel="${s.player}">Return to my nation</button></div>`}`;
  };

  const agentsHtml = () => {
    const s = g.s, n = s.nations[g.selected], regs = s.regions.filter((r) => r.nation === n.id);
    const tot = regs.reduce((a, r) => [a[0] + r.pop[0], a[1] + r.pop[1], a[2] + r.pop[2]], [0, 0, 0]);
    const all = tot[0] + tot[1] + tot[2];
    const ind = regs.reduce((a, r) => a + r.industry, 0);
    const fs = factionStances(n);
    const stance = (v: number) => (v > 6 ? '<span class="badge brass">▲ Supports</span>' : v < -6 ? '<span class="badge">▼ Opposes</span>' : '<span class="badge">– Neutral</span>');
    const top = regs.slice().sort((a, b) => b.unrest - a.unrest).slice(0, 5);
    return `<div class="sec">${nationChips()}</div>
      <div class="sec"><h2 class="hd">Citizens · ${fmtPop(all)}</h2>${tot.map((v, i) => `<div class="row sp"><span>${CLASS_NAMES[i]}</span><span class="num">${fmtPop(v)} · ${(v / all * 100).toFixed(1)}%</span></div><div class="bar2"><i style="width:${v / all * 100}%"></i></div>`).join('')}
        <p class="copy">Citizens move toward regions with better wages, welfare and air, and protest when jobs and approval collapse.</p></div>
      <div class="sec"><h2 class="hd">Corporations</h2><table class="t"><tr><th>Industrial capacity</th><td class="num">${ind.toFixed(1)} units</td></tr>
        <tr><th>Corporate tax</th><td class="num">${n.policies.corpTax}%</td></tr><tr><th>Environment law</th><td class="num">${n.policies.envLaw}</td></tr>
        <tr><th>Supplier scramble</th><td>${n.scramble > 0 ? `<span class="badge">Active · ${n.scramble} d</span>` : '<span class="num">None</span>'}</td></tr></table>
        <p class="copy">Firms weigh taxes, labour, resources and stability, and relocate across borders when another nation scores higher.</p></div>
      <div class="sec"><h2 class="hd">Factions</h2><table class="t"><tr><th>Unions</th><td>${stance(fs.union)}</td></tr><tr><th>Environmental NGOs</th><td>${stance(fs.ngo)}</td></tr><tr><th>Political parties</th><td>${stance(fs.party)}</td></tr></table></div>
      <div class="sec"><h2 class="hd">Hot regions</h2>${top.map((r) => `<button data-region="${r.id}" class="row sp" style="justify-content:space-between;width:100%"><span class="trunc">${esc(r.name)}</span><span class="num">${(r.unrest * 100).toFixed(0)}% ${r.strike > 0 ? '<span class="badge">Strike</span>' : r.unrest > 0.45 ? '<span class="badge">Risk</span>' : ''}</span></button>`).join('')}</div>`;
  };

  const diplomacyHtml = () => {
    const s = g.s, me = g.me, others = s.nations.filter((x) => x.id !== me.id);
    if (!others.length) return `<div class="empty">Your nation is alone on this map. Add neighbours on the start screen to open diplomacy.</div>`;
    const act = others.filter((o) => s.sanctions[me.id][o.id] > 0 || s.sanctions[o.id][me.id] > 0);
    return `${message ? `<div class="error" role="alert">${esc(message)}</div>` : ''}
      ${others.map((o) => {
        const rel = s.relations[me.id][o.id], flow = s.tradeFlow[me.id][o.id], mine = s.sanctions[me.id][o.id], theirs = s.sanctions[o.id][me.id];
        const tp = s.tradePacts[me.id][o.id], dp = s.defensePacts[me.id][o.id];
        return `<div class="card"><div class="row sp"><span class="row trunc"><span class="swatch" style="background:${esc(o.color)}"></span><b class="trunc">${esc(o.name)}</b></span><span class="eyebrow">${GOVS[o.gov].label}</span></div>
          <table class="t"><tr><th>Relations</th><td class="num">${rel >= 0 ? '▲ +' : '▼ −'}${Math.abs(rel).toFixed(0)}</td></tr><tr><th>Trade flow</th><td class="num">${fmtMoney(flow)}/yr</td></tr></table>
          <div class="chips">${tp ? '<span class="badge brass">Trade pact</span>' : ''}${dp ? '<span class="badge brass">Defense pact</span>' : ''}${mine > 0 ? `<span class="badge">You sanction ${(mine * 100).toFixed(0)}%</span>` : ''}${theirs > 0 ? `<span class="badge">Sanctioned by them ${(theirs * 100).toFixed(0)}%</span>` : ''}${!tp && !dp && !mine && !theirs ? '<span class="eyebrow">No treaties or sanctions</span>' : ''}</div>
          <div class="chips">
            ${mine < 0.5 ? `<button data-dip="sanction:${o.id}:0.5">Sanction</button>` : ''}${mine < 1 ? `<button data-dip="sanction:${o.id}:1">Embargo</button>` : ''}${mine > 0 ? `<button data-dip="sanction:${o.id}:0">Lift</button>` : ''}
            <button data-dip="${tp ? 'cancelTrade' : 'trade'}:${o.id}">${tp ? 'Cancel trade pact' : 'Trade pact'}</button>
            <button data-dip="${dp ? 'cancelDefense' : 'defense'}:${o.id}">${dp ? 'Leave defense pact' : 'Defense pact'}</button></div></div>`;
      }).join('')}
      <div class="sec"><h2 class="hd">Active sanctions</h2>${act.length ? act.map((o) => `<div class="row sp"><span class="trunc">${esc(o.name)}</span><span class="num">${(s.sanctions[me.id][o.id] * 100).toFixed(0)}% out · ${(s.sanctions[o.id][me.id] * 100).toFixed(0)}% in</span></div>`).join('') : '<div class="empty">No active sanctions. Trade flows freely.</div>'}</div>
      <div class="sec"><h2 class="hd">Your trade</h2><div class="row sp"><span>Total flow</span><span class="num">${fmtMoney(totalTrade(s, me.id))}/yr</span></div></div>`;
  };

  const techHtml = () => {
    const n = g.me;
    return `${message ? `<div class="error" role="alert">${esc(message)}</div>` : ''}<div class="sec"><h2 class="hd">Technology</h2><p class="copy">One project at a time. Cost is paid up front from the treasury.</p></div>` +
      TECHS.map((t) => {
        const owned = n.techs.includes(t.id), active = n.research?.id === t.id;
        const cost = t.costPct * n.gdp;
        const era = nationEra(g.s, n), locked = t.era > era ? `Needs Era ${ERA_NUMERAL[t.era]}` : t.prereq && !n.techs.includes(t.prereq) ? `Needs ${TECHS.find((x) => x.id === t.prereq)!.label}` : '';
        const can = !owned && !n.research && !locked && n.treasury >= cost * 0.5;
        return `<div class="card"><div class="row sp"><b>${t.label}</b>${owned ? '<span class="badge brass">Unlocked</span>' : active ? `<span class="badge brass">${(100 - (n.research!.left / n.research!.total) * 100).toFixed(0)}%</span>` : ''}</div>
          <p class="copy">${t.desc}</p>${active ? `<div class="bar2"><i style="width:${100 - (n.research!.left / n.research!.total) * 100}%"></i></div>` : ''}
          ${owned ? '' : `<div class="row sp"><span class="num">${locked || fmtMoney(cost)}${t.cap ? ` · +${Math.round((t.cap - 1) * 100)}% land capacity` : ''}</span><button data-tech="${t.id}" ${can ? '' : 'disabled'}>${active ? 'Researching' : 'Research'}</button></div>`}</div>`;
      }).join('');
  };

  const branchesHtml = () => {
    const open = govsForEra(nationEra(g.s, g.me));
    if (!open.some((x) => x.id === whatIf.gov)) whatIf.gov = (open.find((x) => x.id !== g.me.gov) ?? open[0]).id;
    const s = g.s;
    const r = whatIf.result;
    const rows: [string, (m: any) => number, (x: number) => string][] = [['GDP', (m) => m.gdp, fmtMoney], ['Population', (m) => m.pop, fmtPop], ['Approval', (m) => m.approval, (x) => x.toFixed(1) + '%'], ['Stability', (m) => m.stability, (x) => x.toFixed(1) + '%'], ['Pollution', (m) => m.pollution * 100, (x) => x.toFixed(0) + '%'], ['Treasury', (m) => m.treasury, fmtMoney]];
    return `${storageError ? `<div class="error" role="alert">${esc(storageError)}</div>` : ''}${message ? `<div class="error" role="alert">${esc(message)}</div>` : ''}
      <div class="sec"><h2 class="hd">Timeline snapshots</h2><p class="copy">Save the world at any date, then fork it to test how a different ideology changes the same starting conditions. Control and variant share the same random seed state.</p>
        <button data-act="save">Save snapshot · ${dateString(s.day)}</button></div>
      <div class="sec">${saved.length ? saved.map((x) => `<div class="card"><div class="row sp"><b class="trunc">${esc(x.label)}</b><span class="eyebrow num">SEED ${x.seed}</span></div>
          <div class="row sp"><span class="num">${dateString(x.day)}</span><span class="chips"><button data-load="${x.id}">Load</button><button data-fork="${x.id}" ${whatIf.from === x.id ? 'class="on"' : ''}>What-if</button><button data-del="${x.id}" aria-label="Delete snapshot">Delete</button></span></div></div>`).join('') : '<div class="empty">No snapshots saved yet. Save one to start a branch.</div>'}</div>
      ${whatIf.from !== undefined ? `<div class="sec"><h2 class="hd">What-if run</h2><div class="row"><label class="eyebrow" for="wi-gov">Government</label><select id="wi-gov">${govsForEra(nationEra(g.s, g.me)).map((x) => `<option value="${x.id}" ${x.id === whatIf.gov ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
        <div class="row"><label class="eyebrow" for="wi-years">Years</label><select id="wi-years">${[1, 3, 5, 10].map((y) => `<option ${y === whatIf.years ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
        <button class="primary ${whatIf.running ? 'loading' : ''}" data-act="runwi" ${whatIf.running ? 'disabled' : ''}>${whatIf.running ? 'Running' : 'Run comparison'}</button></div>` : ''}
      ${r ? `<div class="sec"><h2 class="hd">Result · +${r.years} yr · ${GOVS[r.gov].label}</h2><table class="t"><tr><th>Metric</th><td class="eyebrow">Control</td><td class="eyebrow">Variant</td><td class="eyebrow">Δ</td></tr>
        ${rows.map(([l, f, fmt]) => { const a = f(r.base), b = f(r.alt), d = b - a; return `<tr><th>${l}</th><td class="num">${fmt(a)}</td><td class="num">${fmt(b)}</td><td class="num">${d >= 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</td></tr>`; }).join('')}</table></div>` : ''}`;
  };

  /* ------------------------------------------------ render */
  const render = () => {
    root.classList.toggle('closed', !g.drawerOpen);
    root.querySelectorAll('.tabs button').forEach((b) => { const on = (b as HTMLElement).dataset.tab === g.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    if (g.tab === 'policies') {
      const key = `p:${g.me.gov}:${g.s.player}:${nationEra(g.s, g.me)}`;
      if (builtKey !== key) { buildPolicies(); builtKey = key; }
      updatePolicies();
      return;
    }
    builtKey = ''; foot.hidden = true;
    const html = g.tab === 'government' ? governmentHtml() : g.tab === 'agents' ? agentsHtml() : g.tab === 'diplomacy' ? diplomacyHtml() : g.tab === 'tech' ? techHtml() : branchesHtml();
    if (!(document.activeElement && body.contains(document.activeElement) && document.activeElement.tagName === 'SELECT')) setHTML(body, html);
  };
  g.onChange(render);

  body.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.id === 'wi-gov') whatIf.gov = t.value as GovType;
    if (t.id === 'wi-years') whatIf.years = +t.value;
  });
  const toast = (m: string) => { message = m; render(); setTimeout(() => { if (message === m) { message = ''; render(); } }, 5000); };
  const click = (e: Event) => {
    const t = e.target as HTMLElement;
    const q = (sel: string) => t.closest(sel) as HTMLElement | null;
    let b: HTMLElement | null;
    if ((b = q('[data-sel]'))) return g.selectNation(+b.dataset.sel!);
    if ((b = q('[data-region]'))) return g.focusRegion(+b.dataset.region!);
    if ((b = q('[data-gov]'))) { confirmGov = b.dataset.gov as GovType; return render(); }
    if ((b = q('[data-dip]'))) {
      const [kind, id, lvl] = b.dataset.dip!.split(':'); const o = +id;
      if (kind === 'sanction') { g.sim.dispatch({ type: 'sanction', from: g.s.player, to: o, level: +lvl }); message = ''; }
      else if (!g.sim.dispatch({ type: 'treaty', a: g.s.player, b: o, kind: kind as any })) {
        const rel = g.s.relations[g.s.player][o];
        message = Math.max(g.s.sanctions[g.s.player][o], g.s.sanctions[o][g.s.player]) > 0.05 ? 'Treaty refused: sanctions are in force between your nations.' : kind === 'trade' ? `Trade pact refused: relations are ${rel.toFixed(0)}, they need to be at least +5.` : `Defense pact refused: relations are ${rel.toFixed(0)}, they need to be at least +35.`;
      } else message = '';
      return render();
    }
    if ((b = q('[data-tech]'))) { if (!g.sim.dispatch({ type: 'research', nation: g.s.player, tech: b.dataset.tech! })) toast('Cannot start research: not enough treasury or another project is running.'); return render(); }
    if ((b = q('[data-load]'))) { const x = saved.find((s) => s.id === +b!.dataset.load!); if (x) { g.sim.s = deserialize(x.json).s; g.pending = {}; g.preview = null; g.gfx.sync(); builtKey = ''; g.changed(); } return; }
    if ((b = q('[data-del]'))) { saved = saved.filter((s) => s.id !== +b!.dataset.del!); persist(); return render(); }
    if ((b = q('[data-fork]'))) { whatIf = { ...whatIf, from: +b.dataset.fork!, result: undefined }; return render(); }
    if ((b = q('[data-act]'))) {
      const a = b.dataset.act;
      if (a === 'apply') { g.sim.dispatch({ type: 'setPolicies', nation: g.s.player, policies: g.pending }); g.pending = {}; g.preview = null; g.gfx.sync(); g.changed(); }
      else if (a === 'reset') { g.pending = {}; g.preview = null; g.changed(); }
      else if (a === 'govgo' && confirmGov) { if (!g.sim.dispatch({ type: 'switchGov', nation: g.s.player, gov: confirmGov })) toast('Government change is on cooldown.'); confirmGov = null; builtKey = ''; g.changed(); }
      else if (a === 'govno') { confirmGov = null; render(); }
      else if (a === 'save') {
        saved.unshift({ id: Date.now(), label: `${g.me.name} · ${GOVS[g.me.gov].label}`, day: g.s.day, seed: g.s.seed, json: serialize(g.sim) });
        saved = saved.slice(0, 5); persist(); render();
      } else if (a === 'runwi') {
        const x = saved.find((s) => s.id === whatIf.from); if (!x) return;
        whatIf.running = true; render();
        setTimeout(() => { try { whatIf.result = runWhatIf(x.json, g.s.player, whatIf.gov, whatIf.years); } catch (err) { message = 'The comparison failed to run.'; } whatIf.running = false; render(); }, 30);
      }
    }
  };
  body.addEventListener('click', click); foot.addEventListener('click', click);
  return render;
}
