import type { Game } from './game';
import type { Autosaver } from '../storage/autosave';
import { loadPrefs, savePrefs, listSessions, duplicateSession, deleteSession, StorageError, type SessionSummary } from '../storage/persistence';
import { $, esc, fmtMoney, fmtPop } from './util';

export interface MenuHooks {
  /** Switch to another saved session (the caller saves the current one and reloads). */
  load(id: string): void;
  /** Open the setup editor to create a new world. */
  newWorld(): void;
}

/** File number: a stable short stamp derived from the session id, so a save keeps its number. */
export const fileNo = (id: string) => 'F-' + id.replace(/[^0-9a-f]/gi, '').slice(0, 4).toUpperCase().padEnd(4, '0');

/** Main Menu / session manager. The single brass action is RESUME. */
export function mountMenu(g: Game, saver: Autosaver, hooks: MenuHooks) {
  const root = $('#menu');
  let sessions: SessionSummary[] = [];
  let message = '', loadError = '', confirmDelete = '';
  let resumeSpeed = 1, opener: HTMLElement | null = null;

  const row = (s: SessionSummary, i: number) => {
    const active = s.id === saver.id, m = s.meta;
    if (s.corrupted || !m) {
      return `<tr class="bad"><td class="num">${fileNo(s.id)}</td><td colspan="4"><span class="badge">Unreadable</span> This save is damaged or from another version.</td>
        <td class="acts"><button data-del="${esc(s.id)}" ${confirmDelete === s.id ? 'class="on"' : ''}>${confirmDelete === s.id ? 'Confirm delete' : 'Delete'}</button></td></tr>`;
    }
    return `<tr ${active ? 'class="active"' : ''}><td class="num">${fileNo(s.id)}</td>
      <td><b class="trunc">${esc(m.label)}</b><div class="eyebrow">${esc(m.nationName)} · ${m.nationCount} nation${m.nationCount > 1 ? 's' : ''}${active ? ' · Active' : ''}</div></td>
      <td class="num">${esc(m.era)}</td><td class="num">${esc(m.inGameDate)}</td>
      <td class="num">${fmtPop(m.population)}<div class="eyebrow">${fmtMoney(m.gdp)}</div></td>
      <td class="acts">
        <button data-load="${esc(s.id)}" ${active ? 'disabled' : ''}>Load</button>
        <button data-fork="${esc(s.id)}">Fork</button>
        <button data-del="${esc(s.id)}" ${active ? 'disabled title="The active session cannot be deleted. Load another one first."' : ''} ${confirmDelete === s.id ? 'class="on"' : ''}>${confirmDelete === s.id ? 'Confirm delete' : 'Delete'}</button></td></tr>`;
  };

  const render = () => {
    root.innerHTML = `<div class="sheet">
      <header><div><div class="eyebrow">Records office</div><h1>Main menu</h1></div>
        <button class="primary" data-act="resume">Resume</button></header>
      <div class="menu-actions"><button data-act="new">New world / change setup</button>
        <span class="copy">Your current session is saved first and stays in the list below.</span></div>
      <section aria-label="Graphics" class="gfx-row"><h2 class="hd">Graphics</h2>
        <div class="seg4" role="group" aria-label="Graphics quality">${(['low', 'medium', 'high', 'ultra'] as const).map((q) => `<button data-q="${q}" aria-pressed="${g.gfx.quality === q}">${q}</button>`).join('')}</div>
        <span class="copy">Ultra renders shadows, ambient occlusion and bloom at full resolution. It steps down by itself if the frame rate drops.</span></section>
      ${message ? `<div class="notice" role="status">${esc(message)}</div>` : ''}
      ${loadError ? `<div class="error" role="alert">${esc(loadError)}</div>` : ''}
      <section aria-label="Saved sessions"><h2 class="hd">Saved sessions <span class="num">${sessions.length}</span></h2>
        ${sessions.length ? `<table class="sess"><thead><tr><th>File</th><th>Session</th><th>Era</th><th>Date</th><th>Pop / GDP</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${sessions.map(row).join('')}</tbody></table>`
          : `<div class="empty">No saved sessions yet. Your game saves itself every 30 in-game days, whenever you pause, and when you leave this page.</div>`}
      </section></div>`;
  };

  const refresh = async () => {
    try { sessions = await listSessions(); loadError = ''; }
    catch (e) { sessions = []; loadError = e instanceof StorageError ? e.message : 'Saved sessions could not be read.'; }
    render();
  };

  const open = async () => {
    if (g.menuOpen) return;
    opener = document.activeElement as HTMLElement | null;
    g.menuOpen = true; resumeSpeed = g.speed || g.lastSpeed || 1;
    g.setSpeed(0); message = ''; confirmDelete = '';
    root.hidden = false; render();
    await saver.now();
    if (saver.error) loadError = saver.error;
    await refresh();
    ($('[data-act=resume]', root) as HTMLElement | null)?.focus();
  };
  const close = (resume = true) => {
    g.menuOpen = false; root.hidden = true; root.innerHTML = '';
    if (resume) { const i = [0, 1, 2, 5].indexOf(resumeSpeed); g.setSpeed(i < 1 ? 1 : i); }
    opener?.focus?.();
  };
  g.openMenu = () => { void open(); };

  root.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement, b = t.closest('button') as HTMLElement | null;
    if (!b || b.hasAttribute('disabled')) return;
    message = '';
    if (b.dataset.q) { g.gfx.setQuality(b.dataset.q as any); savePrefs({ quality: b.dataset.q }); return render(); }
    if (b.dataset.act === 'resume') return close();
    if (b.dataset.act === 'new') { close(false); return hooks.newWorld(); }
    if (b.dataset.load) return hooks.load(b.dataset.load);
    if (b.dataset.fork) {
      try { await duplicateSession(b.dataset.fork); message = 'Session forked. The copy is in the list.'; }
      catch (err) { loadError = err instanceof StorageError ? err.message : 'Could not fork that session.'; }
      return refresh();
    }
    if (b.dataset.del) {
      if (confirmDelete !== b.dataset.del) { confirmDelete = b.dataset.del; return render(); }
      try { await deleteSession(b.dataset.del); message = 'Session deleted.'; confirmDelete = ''; }
      catch (err) { loadError = err instanceof StorageError ? err.message : 'Could not delete that session.'; }
      return refresh();
    }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') {   // keep focus inside the dialog
      const f = [...root.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  return { open, close };
}
