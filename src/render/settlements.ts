import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, N, WS, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import { regionPop } from '../sim/economy';
import { mulberry32 } from '../sim/rng';

export const MAXB = 44;
export const MAXF = 9;
export const MAXT = 64;
export const MAXM = 8;
const dummy = new THREE.Object3D();
const hide = (m: THREE.InstancedMesh, i: number) => { dummy.position.set(0, -200, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); };

export type EntityKind = 'city' | 'factory' | 'port';
export interface Pickable { mesh: THREE.InstancedMesh; kind: EntityKind; region: (instanceId: number) => number }

export function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}

/** Cities, night lights, trees, factories, ports, capitals and military markers — all instanced. */
export class Settlements {
  group = new THREE.Group();
  cities: THREE.InstancedMesh;
  factories: THREE.InstancedMesh;
  chimneys: THREE.InstancedMesh;
  ports: THREE.InstancedMesh;
  trees: THREE.InstancedMesh;
  military: THREE.InstancedMesh;
  capitals: THREE.Group = new THREE.Group();
  lights: THREE.Points;
  lightMat: THREE.PointsMaterial;
  pickables: Pickable[];
  private bpos: { x: number; z: number; y: number; rnd: number; r: number }[][] = [];
  private fpos: { x: number; z: number; y: number; rot: number }[][] = [];
  private tpos: { x: number; z: number; y: number; rnd: number; thr: number }[][] = [];
  private portRegions: number[] = [];
  /** world positions of chimney tops per region, for smog emitters */
  chimneyTops: { x: number; y: number; z: number }[][] = [];
  private lightPos: Float32Array; private lightCol: Float32Array;
  night = 0;

  constructor(private world: World, s: SimState) {
    const R = s.regions.length;
    const rnd = mulberry32(s.seed ^ 0x9e3779b9);
    // ---- cities
    // Stepped, monolithic Art Deco tower: three setbacks and a spire in one instanced geometry (unit height).
    const tier = (w: number, y0: number, y1: number) => { const g = new THREE.BoxGeometry(w, y1 - y0, w); g.translate(0, (y0 + y1) / 2, 0); return g; };
    const bg = mergeGeometries([tier(1, 0, 0.5), tier(0.72, 0.5, 0.76), tier(0.46, 0.76, 0.93), tier(0.14, 0.93, 1.0)])!;
    this.cities = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 }), R * MAXB);
    this.cities.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.Color();
    for (const r of s.regions) {
      const arr: typeof this.bpos[number] = [];
      for (let i = 0; i < MAXB; i++) {
        const ang = i * 2.399 + rnd() * 0.3, rad = 0.95 * Math.sqrt(i + 0.6) * (0.85 + rnd() * 0.3);
        let x = r.cx + Math.cos(ang) * rad, z = r.cz + Math.sin(ang) * rad;
        let y = heightAt(world, x, z);
        if (y < 0.35) { x = r.cx + Math.cos(ang) * rad * 0.35; z = r.cz + Math.sin(ang) * rad * 0.35; y = heightAt(world, x, z); }
        arr.push({ x, z, y: Math.max(0, y), rnd: rnd(), r: rad });
        const nc = new THREE.Color(s.nations[r.nation].color);
        col.setHSL(0.58 + rnd() * 0.05, 0.12, 0.62 + rnd() * 0.2).lerp(nc, 0.28);
        this.cities.setColorAt(r.id * MAXB + i, col);
      }
      this.bpos.push(arr);
    }
    // ---- night lights
    this.lightPos = new Float32Array(R * MAXB * 3); this.lightCol = new Float32Array(R * MAXB * 3);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.lightPos, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(this.lightCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.lightMat = new THREE.PointsMaterial({ size: 2.6, map: glowTexture(), vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.lights = new THREE.Points(lg, this.lightMat);
    this.lights.frustumCulled = false;

    // ---- factories
    const fb = new THREE.BoxGeometry(1.3, 0.8, 1.3); fb.translate(0, 0.4, 0);
    const ch = new THREE.CylinderGeometry(0.2, 0.28, 1.7, 8); ch.translate(0, 1.2, 0);
    this.factories = new THREE.InstancedMesh(fb, new THREE.MeshStandardMaterial({ color: '#59616e', roughness: 0.8 }), R * MAXF);
    this.chimneys = new THREE.InstancedMesh(ch, new THREE.MeshStandardMaterial({ color: '#8d939c', roughness: 0.7 }), R * MAXF);
    for (const m of [this.factories, this.chimneys]) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const r of s.regions) {
      const arr: typeof this.fpos[number] = [];
      const base = rnd() * 6.28;
      for (let i = 0; i < MAXF; i++) {
        const ang = base + i * (6.28 / MAXF) * 0.9 + rnd() * 0.3, rad = 7.4 + rnd() * 2.2;
        let x = r.cx + Math.cos(ang) * rad, z = r.cz + Math.sin(ang) * rad, y = heightAt(world, x, z);
        if (y < 0.4 || y > 9) { x = r.cx + Math.cos(ang) * 4.5; z = r.cz + Math.sin(ang) * 4.5; y = heightAt(world, x, z); }
        arr.push({ x, z, y: Math.max(0.05, y), rot: rnd() * 3 });
      }
      this.fpos.push(arr); this.chimneyTops.push([]);
    }
    // ---- ports
    const pg = new THREE.BoxGeometry(2.2, 0.5, 1.2); pg.translate(0, 0.25, 0);
    const portRegs = s.regions.filter((r) => r.port);
    this.portRegions = portRegs.map((r) => r.id);
    this.ports = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ roughness: 0.6 }), Math.max(1, portRegs.length));
    portRegs.forEach((r, i) => {
      const y = Math.max(0.1, heightAt(world, r.px, r.pz));
      dummy.position.set(r.px, y, r.pz); dummy.rotation.set(0, Math.atan2(r.cz - r.pz, r.cx - r.px), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      this.ports.setMatrixAt(i, dummy.matrix);
      this.ports.setColorAt(i, col.set(s.nations[r.nation].color).lerp(new THREE.Color('#ffffff'), 0.25));
    });
    // ---- trees
    const tg = new THREE.ConeGeometry(0.34, 1.15, 5); tg.translate(0, 0.65, 0);
    this.trees = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ roughness: 0.9 }), R * MAXT);
    this.trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const r of s.regions) {
      const arr: typeof this.tpos[number] = [];
      for (let t = 0; t < MAXT; t++) {
        let x = 0, z = 0, y = 0, ok = false;
        for (let tries = 0; tries < 8 && !ok; tries++) {
          const vs = world.regionVerts[r.id]; const kk = vs[Math.floor(rnd() * vs.length)];
          x = (kk % N) - WS / 2 + rnd() - 0.5; z = ((kk / N) | 0) - WS / 2 + rnd() - 0.5;
          y = heightAt(world, x, z);
          const d = Math.hypot(x - r.cx, z - r.cz);
          ok = y > 0.6 && y < 7 && d > 5.5;
        }
        arr.push({ x, z, y: ok ? y : -50, rnd: rnd(), thr: rnd() });
        this.trees.setColorAt(r.id * MAXT + t, col.setHSL(0.27 + rnd() * 0.06, 0.45, 0.22 + rnd() * 0.12));
      }
      this.tpos.push(arr);
    }
    // ---- military markers
    const mg = new THREE.ConeGeometry(0.45, 1.5, 4); mg.translate(0, 0.75, 0);
    this.military = new THREE.InstancedMesh(mg, new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: '#111111' }), s.nations.length * MAXM);
    this.military.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const n of s.nations) for (let i = 0; i < MAXM; i++) this.military.setColorAt(n.id * MAXM + i, col.set(n.color));
    // ---- capitals
    for (const n of s.nations) {
      const r = s.regions[n.capital];
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), new THREE.MeshBasicMaterial({ color: n.color }));
      pole.position.y = 3;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshBasicMaterial({ color: n.color }));
      orb.position.y = 6.3;
      g.add(pole, orb);
      g.position.set(r.cx, Math.max(0, heightAt(world, r.cx, r.cz)) + 1.2, r.cz);
      this.capitals.add(g);
    }
    this.group.add(this.cities, this.lights, this.factories, this.chimneys, this.ports, this.trees, this.military, this.capitals);
    this.pickables = [
      { mesh: this.cities, kind: 'city', region: (i) => Math.floor(i / MAXB) },
      { mesh: this.factories, kind: 'factory', region: (i) => Math.floor(i / MAXF) },
      { mesh: this.ports, kind: 'port', region: (i) => this.portRegions[i] },
    ];
    this.cities.instanceColor!.needsUpdate = true; this.trees.instanceColor!.needsUpdate = true;
    if (this.ports.instanceColor) this.ports.instanceColor.needsUpdate = true; this.military.instanceColor!.needsUpdate = true;
    this.ports.instanceMatrix.needsUpdate = true;
  }

  /** Re-lay all instances from simulation state (called ~4x / second). */
  sync(s: SimState) {
    const warm = new THREE.Color(), tmp = new THREE.Color();
    for (const r of s.regions) {
      const n = s.nations[r.nation];
      const total = regionPop(r);
      // cities: count and height grow with development
      const dev = Math.min(1, r.build / 10);
      const vis = Math.round(4 + dev * (MAXB - 4));
      const prosperity = Math.min(1, (r.output / Math.max(0.5, total)) / 22);
      const electrified = Math.min(1, 0.25 + prosperity * 0.9) * (1 - Math.min(0.8, r.quake > 0 ? 0.5 : 0)) * (n.stability < 25 ? 0.6 : 1);
      for (let i = 0; i < MAXB; i++) {
        const idx = r.id * MAXB + i, p = this.bpos[r.id][i];
        if (i >= vis) { hide(this.cities, idx); this.lightPos[idx * 3 + 1] = -200; continue; }
        const rad = Math.min(1, p.r / 7);
        const h = (0.5 + dev * 3.4 * (1 - 0.72 * rad) * (0.55 + p.rnd * 0.9)) * (r.quake > 0 ? 0.8 : 1);
        const w = 0.62 + p.rnd * 0.35 - Math.min(0.2, h * 0.04);
        dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rnd * 3, 0); dummy.scale.set(w, h, w); dummy.updateMatrix();
        this.cities.setMatrixAt(idx, dummy.matrix);
        this.lightPos[idx * 3] = p.x; this.lightPos[idx * 3 + 1] = p.y + h * 0.82; this.lightPos[idx * 3 + 2] = p.z;
        // wealthy, electrified regions glow warm-white and bright; poor ones stay dim amber
        warm.set('#F5B041').multiplyScalar(0.25 + prosperity * 0.95 + (n.capital === r.id ? 0.5 : 0));
        const lit = (p.rnd < 0.35 + electrified * 0.65 ? 1 : 0) * electrified;
        tmp.copy(warm).multiplyScalar(lit);
        this.lightCol[idx * 3] = tmp.r; this.lightCol[idx * 3 + 1] = tmp.g; this.lightCol[idx * 3 + 2] = tmp.b;
      }
      // factories
      const fcount = Math.min(MAXF, Math.round(r.industry));
      const tops = this.chimneyTops[r.id]; tops.length = 0;
      for (let i = 0; i < MAXF; i++) {
        const idx = r.id * MAXF + i;
        if (i >= fcount) { hide(this.factories, idx); hide(this.chimneys, idx); continue; }
        const f = this.fpos[r.id][i];
        dummy.position.set(f.x, f.y, f.z); dummy.rotation.set(0, f.rot, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        this.factories.setMatrixAt(idx, dummy.matrix); this.chimneys.setMatrixAt(idx, dummy.matrix);
        tops.push({ x: f.x, y: f.y + 2.1, z: f.z });
      }
      // trees thin out where air is dirty or ground is barren
      const green = Math.max(0.04, r.fertility * (1 - r.pollution * 0.85)) * (r.biome === 'desert' ? 0.25 : r.biome === 'mountain' ? 0.3 : 1);
      for (let t = 0; t < MAXT; t++) {
        const idx = r.id * MAXT + t, p = this.tpos[r.id][t];
        if (p.y < -10 || p.thr > green) { hide(this.trees, idx); continue; }
        const sc = 0.8 + p.rnd * 0.7;
        dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.rnd * 6, 0); dummy.scale.set(sc, sc * (0.9 + p.rnd * 0.5), sc); dummy.updateMatrix();
        this.trees.setMatrixAt(idx, dummy.matrix);
      }
    }
    // military markers ring the capital
    for (const n of s.nations) {
      const cap = s.regions[n.capital];
      const count = Math.round((n.policies.military / 100) * MAXM);
      for (let i = 0; i < MAXM; i++) {
        const idx = n.id * MAXM + i;
        if (i >= count) { hide(this.military, idx); continue; }
        const a = (i / MAXM) * Math.PI * 2 + 0.4, rad = 3.2;
        const x = cap.cx + Math.cos(a) * rad, z = cap.cz + Math.sin(a) * rad;
        dummy.position.set(x, Math.max(0.1, heightAt(this.world, x, z)), z); dummy.rotation.set(0, a, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
        this.military.setMatrixAt(idx, dummy.matrix);
      }
    }
    for (const m of [this.cities, this.factories, this.chimneys, this.trees, this.military]) m.instanceMatrix.needsUpdate = true;
    (this.lights.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lights.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  setNight(n: number) { this.night = n; this.lightMat.opacity = Math.min(1, n * 1.15); this.lights.visible = n > 0.03; }
}
