import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './ui/styles.css';
import { Simulation } from './sim/Simulation';
import { GameRenderer } from './render/Renderer';
import { Game } from './ui/game';
import { mountStart, type StartConfig } from './ui/start';
import { mountHud } from './ui/hud';
import { mountDrawer } from './ui/drawer';
import { mountTicker, mountAdvisor, mountInspect, mountDilemma, toast } from './ui/panels';
import { mountKeys } from './ui/keys';
import { GOVS } from './sim/governments';

const TICKS_PER_SEC = 3;

function startGame(cfg: StartConfig) {
  const sim = new Simulation({ seed: cfg.seed, nations: cfg.nations, player: cfg.player });
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const gfx = new GameRenderer(canvas, sim, document.getElementById('labels')!);
  gfx.skipRender = new URLSearchParams(location.search).has('norender');
  const game = new Game(sim, gfx);
  gfx.setSelectedNation(sim.s.player);
  mountHud(game); mountDrawer(game); mountTicker(game); mountAdvisor(game);
  const inspect = mountInspect(game);
  mountDilemma(game);
  mountKeys(game, () => { if (inspect.open) { inspect.hide(); return true; } return false; });
  gfx.focusNation(sim.s.player);

  sim.on((e) => {
    if (e.type === 'news') { game.recentNews.push(e.item); if (game.recentNews.length > 40) game.recentNews.shift(); }
    else if (e.type === 'disaster') gfx.overlays.disaster(sim.s, e.region, e.kind);
    else if (e.type === 'dilemma') { game.changed(); }
    else if (e.type === 'regime' && e.nation === sim.s.player) toast(`Regime change: your government is now ${GOVS[e.gov].label}.`);
  });

  // click vs drag
  let down: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved > 5) return;
    const hit = gfx.pick(e.clientX, e.clientY);
    if (hit.type === 'entity') { inspect.show(hit); game.selectNation(sim.s.regions[hit.region].nation, false); }
    else if (hit.type === 'terrain' && hit.region >= 0) { inspect.hide(); game.selectNation(sim.s.regions[hit.region].nation); }
    else inspect.hide();
  });

  let last = performance.now(), acc = 0, ui = 0, dirty = false;
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (game.speed > 0 && !sim.s.pendingDilemma) {
      acc += dt * game.speed * TICKS_PER_SEC;
      let n = 0;
      while (acc >= 1 && n < 24) { if (!sim.step()) { acc = 0; break; } acc -= 1; n++; }
      if (n) dirty = true;
    } else acc = 0;
    ui += dt;
    if (ui > 0.25) { ui = 0; if (dirty) { gfx.sync(); dirty = false; } game.changed(); }
    gfx.frame(dt);
    inspect.reposition();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  game.changed();
  (window as any).__game = game;
}

mountStart(startGame);
