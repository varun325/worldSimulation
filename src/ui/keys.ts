import type { Game } from './game';
import { LENSES } from '../render/terrain';

export function mountKeys(g: Game, closeInspect: () => boolean) {
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    const typing = t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    if (document.getElementById('start')?.childElementCount || g.menuOpen) return;
    if (g.s.pendingDilemma) return; // the decision modal owns the keyboard
    if (e.key === 'Escape') {
      if (closeInspect()) return;
      if (g.cinema) return g.toggleCinema();
      if (g.drawerOpen) { g.drawerOpen = false; g.changed(); return; }
      g.openMenu();
      return;
    }
    if (typing) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); g.togglePause(); return; }
    if (k >= '1' && k <= '4') { g.setSpeed(+k - 1); return; }
    const lens = LENSES.find((l) => l.key.toLowerCase() === k);
    if (lens) { g.setLens(lens.id); return; }
    if (k === 'h') g.toggleCinema();
    else if (k === 'n') g.toggleNight();
    else if (k === 'd') { g.drawerOpen = !g.drawerOpen; g.changed(); }
  });
}
