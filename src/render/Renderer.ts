import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Simulation } from '../sim/Simulation';
import { WS, heightAt, regionAtWorld } from '../sim/world/worldgen';
import { Terrain, type Lens } from './terrain';
import { Settlements, type EntityKind } from './settlements';
import { Smog, Overlays } from './effects';
import { TradeLayer } from './trade';

export type PickResult =
  | { type: 'entity'; kind: EntityKind; arch?: string; region: number; point: THREE.Vector3 }
  | { type: 'terrain'; region: number; point: THREE.Vector3 }
  | { type: 'none' };

const DAY_BG = new THREE.Color('#0B0E13'), NIGHT_BG = new THREE.Color('#030508');

export class GameRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  terrain: Terrain;
  settlements: Settlements;
  smog = new Smog();
  overlays: Overlays;
  trade: TradeLayer;
  private hemi = new THREE.HemisphereLight('#8aa0c0', '#1b2018', 0.7);
  private sun = new THREE.DirectionalLight('#a9c2e8', 1.9);   // cool key light
  private rim = new THREE.DirectionalLight('#ffb36b', 1.1);   // warm low-angle rim
  private raycaster = new THREE.Raycaster();
  private nationColors: THREE.Color[];
  private tween: { t: number; dur: number; fromT: THREE.Vector3; toT: THREE.Vector3; fromD: number; toD: number } | null = null;
  private labelEls: HTMLElement[] = [];
  private time = 0;
  dayNight = false;
  private dayPhase = 0.25;
  private lastColorUpdate = -9;
  private dirtyColors = true;
  night = 0;
  frames = 0;
  /** Test hook: keep all logic and camera maths running but skip pixel output. */
  skipRender = false;
  reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private canvas: HTMLCanvasElement, private sim: Simulation, labelRoot: HTMLElement) {
    const s = sim.s;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setClearColor(DAY_BG);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene.background = DAY_BG.clone();
    this.scene.fog = new THREE.Fog(DAY_BG.clone(), 220, 520);
    this.camera = new THREE.PerspectiveCamera(48, 1, 1, 1200);
    this.camera.position.set(0, 135, 150);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 22; this.controls.maxDistance = 300;
    this.controls.maxPolarAngle = Math.PI * 0.44; this.controls.screenSpacePanning = false;
    this.controls.target.set(0, 0, 0);
    this.nationColors = s.nations.map((n) => new THREE.Color(n.color));

    this.sun.position.set(90, 140, 60);
    this.rim.position.set(-130, 22, -95);
    this.scene.add(this.hemi, this.sun, this.rim);
    this.terrain = new Terrain(sim.world, s.nations.map((n) => n.color));
    this.terrain.initBorders(s);
    this.settlements = new Settlements(sim.world, s);
    this.overlays = new Overlays(sim.world, s);
    this.trade = new TradeLayer(sim.world, s);
    this.scene.add(this.terrain.mesh, this.terrain.water, this.settlements.group, this.smog.points, this.overlays.group, this.trade.group);
    s.nations.forEach((n) => {
      const el = document.createElement('div');
      el.className = 'map-label'; el.textContent = n.name; el.style.setProperty('--c', n.color);
      labelRoot.appendChild(el); this.labelEls.push(el);
    });
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.sync();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.smog.setScale(h);
  }

  setLens(l: Lens) { this.terrain.lens = l; this.dirtyColors = true; }
  setSelectedNation(id: number) { this.terrain.selectedNation = id; this.dirtyColors = true; }
  setDayNight(on: boolean) { this.dayNight = on; if (!on) this.applyNight(0); }
  highlightRegion(id: number) { this.overlays.highlightRegion(this.sim.s, id); }

  /** Pull simulation state into instanced meshes (call a few times per second). */
  sync() {
    this.settlements.sync(this.sim.s);
    this.dirtyColors = true;
  }

  focusPoint(x: number, z: number, dist = 70) {
    const toT = new THREE.Vector3(x, 0, z);
    this.tween = { t: 0, dur: this.reduced ? 0.001 : 0.28, fromT: this.controls.target.clone(), toT, fromD: this.camera.position.distanceTo(this.controls.target), toD: dist };
  }
  focusNation(id: number) {
    const regs = this.sim.s.regions.filter((r) => r.nation === id);
    const x = regs.reduce((a, r) => a + r.cx, 0) / regs.length, z = regs.reduce((a, r) => a + r.cz, 0) / regs.length;
    this.focusPoint(x, z, 95);
  }
  focusRegion(id: number) { const r = this.sim.s.regions[id]; this.focusPoint(r.cx, r.cz, 48); this.highlightRegion(id); }

  pick(clientX: number, clientY: number): PickResult {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const t = this.raycaster.intersectObject(this.terrain.mesh)[0];
    let best: PickResult = { type: 'none' }; let bestD = t ? t.distance : Infinity;
    if (t) best = { type: 'terrain', region: regionAtWorld(this.sim.world, t.point.x, t.point.z), point: t.point };
    for (const p of this.settlements.pickables) {
      const hit = this.raycaster.intersectObject(p.mesh)[0];
      if (hit && hit.instanceId !== undefined && hit.distance < bestD + 3) {
        const region = p.region(hit.instanceId);
        if (region >= 0) { best = { type: 'entity', kind: p.kind, arch: p.arch, region, point: hit.point }; bestD = hit.distance; }
      }
    }
    return best;
  }

  /** Project a world point to screen coordinates (CSS pixels). */
  project(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * rect.width + rect.left, y: (-v.y * 0.5 + 0.5) * rect.height + rect.top, visible: v.z < 1 && v.z > -1 };
  }

  private applyNight(n: number) {
    this.night = n;
    const bg = this.scene.background as THREE.Color;
    bg.copy(DAY_BG).lerp(NIGHT_BG, n);
    (this.scene.fog as THREE.Fog).color.copy(bg);
    this.renderer.setClearColor(bg);
    this.hemi.intensity = 0.7 - 0.38 * n; this.sun.intensity = 1.9 * (1 - n * 0.82);
    this.rim.intensity = 1.1 * (1 - n * 0.9);
    this.sun.color.set(n > 0.4 ? '#6f8fd0' : '#a9c2e8');
    this.settlements.setNight(n);
  }

  frame(dt: number) {
    this.time += dt; this.frames++;
    const s = this.sim.s;
    if (this.dayNight) {
      this.dayPhase = (this.dayPhase + dt / 60) % 1;      // 60 s per day
      const a = this.dayPhase * Math.PI * 2;
      this.sun.position.set(Math.cos(a) * 150, Math.sin(a) * 140 + 10, 60);
      const night = THREE.MathUtils.smoothstep(-Math.sin(a), -0.1, 0.35);
      this.applyNight(night);
    }
    if (this.tween) {
      const tw = this.tween; tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur), e = k * k * (3 - 2 * k);
      const dir = this.camera.position.clone().sub(this.controls.target).normalize();
      this.controls.target.lerpVectors(tw.fromT, tw.toT, e);
      this.camera.position.copy(this.controls.target).addScaledVector(dir, tw.fromD + (tw.toD - tw.fromD) * e);
      if (k >= 1) this.tween = null;
    }
    // keep the camera over the map
    const t = this.controls.target, lim = WS * 0.55;
    t.x = Math.max(-lim, Math.min(lim, t.x)); t.z = Math.max(-lim, Math.min(lim, t.z));
    this.controls.update();
    if (this.dirtyColors && this.time - this.lastColorUpdate > 0.5) {
      this.terrain.updateColors(s, this.nationColors);
      this.dirtyColors = false; this.lastColorUpdate = this.time;
    }
    const wdt = this.reduced ? 0 : dt;
    this.settlements.frame(wdt);
    if (!this.reduced) this.smog.update(dt, s, this.settlements.chimneyTops, this.night);
    this.overlays.update(dt, this.reduced ? 0 : this.time, s);
    this.trade.update(wdt, this.reduced ? 0 : this.time, s);
    // nation labels
    const placed: { x: number; y: number }[] = [];
    s.nations.forEach((n, i) => {
      const r = s.regions[n.capital];
      const p = this.project(r.cx, heightAt(this.sim.world, r.cx, r.cz) + 8, r.cz);
      for (let k = 0; k < 6; k++) { const hit = placed.find((q) => Math.abs(q.x - p.x) < 128 && Math.abs(q.y - p.y) < 24); if (!hit) break; p.y -= 24; }
      placed.push({ x: p.x, y: p.y });
      const el = this.labelEls[i];
      el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
      el.style.display = p.visible && this.controls.getDistance() > 40 ? 'block' : 'none';
      el.classList.toggle('player', n.isPlayer);
    });
    if (this.skipRender) { this.camera.updateMatrixWorld(); this.terrain.mesh.updateMatrixWorld(); return; }
    this.renderer.render(this.scene, this.camera);
  }
}
