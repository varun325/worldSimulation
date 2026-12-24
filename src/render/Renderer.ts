import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Simulation } from '../sim/Simulation';
import { WS, heightAt, regionAtWorld } from '../sim/world/worldgen';
import { Terrain, type Lens } from './terrain';
import { Settlements, type EntityKind } from './settlements';
import { Smog, Overlays } from './effects';
import { TradeLayer } from './trade';
import { SkyRig } from './sky';
import { PostFX } from './post';
import { WIND } from './vegetation';

export type PickResult =
  | { type: 'entity'; kind: EntityKind; arch?: string; region: number; point: THREE.Vector3 }
  | { type: 'terrain'; region: number; point: THREE.Vector3 }
  | { type: 'none' };

const DAY_FOG = new THREE.Color('#b4c6d6'), NIGHT_FOG = new THREE.Color('#04060a');

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];
const QUALITY: Record<Quality, { pr: number; shadow: number; ao: boolean }> = {
  low: { pr: 1, shadow: 1024, ao: false }, medium: { pr: 1, shadow: 2048, ao: false },
  high: { pr: 1.5, shadow: 2048, ao: true }, ultra: { pr: 2, shadow: 4096, ao: true },
};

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
  private hemi = new THREE.HemisphereLight('#9db6d0', '#3b3a2c', 0.18);
  private sun = new THREE.DirectionalLight('#fff0d8', 2.6);
  private moon = new THREE.DirectionalLight('#8fa8dc', 0);
  skyRig: SkyRig;
  post: PostFX | null = null;
  /** Post-processing (ambient occlusion, bloom) on/off; shadows follow `shadows`. */
  postEnabled = true;
  quality: Quality = 'ultra';
  /** Called when the FPS safety valve (or the menu) changes the quality, so it can be persisted. */
  onQuality: ((q: Quality) => void) | null = null;
  autoQuality = !navigator.webdriver;
  private slowFor = 0; private lastT = 0;
  private sunAzim = 35; private sunElev = 42; private lastEnv = 0;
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
    this.renderer.setClearColor(DAY_FOG);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.FogExp2(DAY_FOG.clone(), 0.0016);
    this.skyRig = new SkyRig(this.renderer, this.scene);
    this.skyRig.updateEnv(true);
    this.scene.environmentIntensity = 0.28;
    this.camera = new THREE.PerspectiveCamera(48, 1, 1, 1600);
    this.camera.position.set(0, 135, 150);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 22; this.controls.maxDistance = 300;
    this.controls.maxPolarAngle = Math.PI * 0.44; this.controls.screenSpacePanning = false;
    this.controls.target.set(0, 0, 0);
    this.nationColors = s.nations.map((n) => new THREE.Color(n.color));

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.12;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 600;
    this.moon.position.set(-80, 120, -60); this.scene.add(this.hemi, this.sun, this.sun.target, this.moon);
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
    this.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== this.skyRig.sky) { /* shadow flags are set per layer */ } });
    this.terrain.mesh.receiveShadow = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.sync();
  }

  setQuality(q: Quality, notify = false) {
    const c = QUALITY[q]; this.quality = q;
    this.renderer.setPixelRatio(Math.min(c.pr, window.devicePixelRatio));
    if (this.sun.shadow.mapSize.x !== c.shadow) { this.sun.shadow.mapSize.set(c.shadow, c.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    if (this.post) this.post.ao.enabled = c.ao;
    this.slowFor = 0; this.resize();
    if (notify) this.onQuality?.(q);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.smog.setScale(h);
    this.post?.setSize(w, h);
  }

  /** Step quality down one notch when the frame rate stays under 24 FPS for three seconds. */
  private watchFps() {
    const now = performance.now(), d = this.lastT ? (now - this.lastT) / 1000 : 0; this.lastT = now;
    if (!this.autoQuality || this.skipRender || document.hidden || d > 0.5) { this.slowFor = 0; return; }
    this.slowFor = d > 1 / 24 ? this.slowFor + d : Math.max(0, this.slowFor - d * 2);
    if (this.slowFor > 3) { const i = QUALITY_ORDER.indexOf(this.quality); if (i > 0) this.setQuality(QUALITY_ORDER[i - 1], true); this.slowFor = 0; }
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
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(DAY_FOG).lerp(NIGHT_FOG, n);
    this.renderer.setClearColor(fog.color);
    const low = THREE.MathUtils.clamp(1 - this.sunElev / 30, 0, 1);       // warmer as the sun drops
    this.sun.color.set('#fff0d8').lerp(new THREE.Color('#ff9a4d'), low * 0.8);
    this.sun.intensity = 2.6 * (1 - n);
    this.hemi.intensity = 0.18 - 0.1 * n;
    this.scene.environmentIntensity = 0.28 * (1 - n * 0.9);
    this.renderer.toneMappingExposure = 1.0 + 0.25 * n;
    this.moon.intensity = 0.14 * n;
    for (const s of [this.skyRig.sky, this.skyRig.envSky]) { const u = s.material.uniforms; u.rayleigh.value = 1.6 * (1 - 0.92 * n) + 0.04; u.mieCoefficient.value = 0.004 * (1 - 0.9 * n); u.cloudDensity.value = 0.38 * (1 - 0.8 * n); }
    if (this.post) { this.post.bloom.threshold = 6 - 2.7 * n; this.post.bloom.strength = 0.3 + 0.1 * n; }
    this.settlements.setNight(n);
  }

  frame(dt: number) {
    this.time += dt; this.frames++;
    const s = this.sim.s;
    if (this.dayNight) {
      this.dayPhase = (this.dayPhase + dt / 60) % 1;      // 60 s per day
      const a = this.dayPhase * Math.PI * 2;
      this.sunElev = Math.sin(a) * 62; this.sunAzim = 35 + Math.cos(a) * 70;
      this.skyRig.setSun(this.sunElev, this.sunAzim);
      const night = THREE.MathUtils.smoothstep(-Math.sin(a), -0.1, 0.35);
      this.applyNight(night);
      if (this.time - this.lastEnv > 0.6) { this.skyRig.updateEnv(); this.lastEnv = this.time; }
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
    // sun and shadow frustum follow the view target so close-up detail stays crisp
    const tg = this.controls.target, dist = this.camera.position.distanceTo(tg), half = THREE.MathUtils.clamp(dist * 0.85, 24, 150);
    this.sun.position.copy(tg).addScaledVector(this.skyRig.sunDir, 260); this.sun.target.position.copy(tg);
    const sc = this.sun.shadow.camera; sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix();
    this.skyRig.follow(this.camera, this.time);
    this.terrain.waterFx.update(this.time);
    WIND.value = this.reduced ? 0 : this.time;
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
    this.watchFps();
    if (this.postEnabled && !this.post) { this.post = new PostFX(this.renderer, this.scene, this.camera, this.canvas.clientWidth || window.innerWidth, this.canvas.clientHeight || window.innerHeight); this.post.ao.enabled = QUALITY[this.quality].ao; }
    if (this.post && this.postEnabled) this.post.render(dt); else this.renderer.render(this.scene, this.camera);
  }
}
