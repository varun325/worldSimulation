import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, N, WS, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import { mulberry32 } from '../sim/rng';
import { BuildingLayer, type Pickable, type EntityKind } from './buildings';
import { RoadLayer } from './roads';
import { conifer, broadleaf, treeMaterial } from './vegetation';

export const MAXT = 80;
export const MAXM = 8;
const dummy = new THREE.Object3D();
const hide = (m: THREE.InstancedMesh, i: number) => { dummy.position.set(0, -200, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); };

export type { Pickable, EntityKind };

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
  buildings: BuildingLayer;
  roads: RoadLayer;
  ports: THREE.InstancedMesh;
  trees: THREE.InstancedMesh;
  treesB: THREE.InstancedMesh;
  military: THREE.InstancedMesh;
  capitals: THREE.Group = new THREE.Group();
  private portPick: Pickable[] = [];
  /** Port markers plus every building archetype mesh (created lazily as eras unlock them). */
  get pickables(): Pickable[] { return [...this.portPick, ...this.buildings.pickables.filter((p) => p.mesh.count > 0)]; }
  private tpos: { x: number; z: number; y: number; rnd: number; thr: number; d: number; sp: number }[][] = [];
  private portRegions: number[] = [];
  /** world positions of chimney tops per region, for smog emitters */
  get chimneyTops() { return this.buildings.chimneyTops; }
  night = 0;

  constructor(private world: World, s: SimState) {
    const R = s.regions.length;
    const rnd = mulberry32(s.seed ^ 0x9e3779b9);
    const col = new THREE.Color();
    this.buildings = new BuildingLayer(world, s, glowTexture());
    this.roads = new RoadLayer(world);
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
    const tmat = treeMaterial();
    this.trees = new THREE.InstancedMesh(conifer(), tmat, R * MAXT);
    this.treesB = new THREE.InstancedMesh(broadleaf(), tmat, R * MAXT);
    this.trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.treesB.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
        arr.push({ x, z, y: ok ? y : -50, rnd: rnd(), thr: rnd(), d: Math.hypot(x - r.cx, z - r.cz), sp: rnd() });
        col.setHSL(0.27 + rnd() * 0.06, 0.05 + rnd() * 0.08, 0.86 + rnd() * 0.2); this.trees.setColorAt(r.id * MAXT + t, col); this.treesB.setColorAt(r.id * MAXT + t, col);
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
    this.group.add(this.roads.group, this.buildings.group, this.ports, this.trees, this.treesB, this.military, this.capitals);
    this.portPick = [{ mesh: this.ports, kind: 'port', region: (i) => this.portRegions[i] }];
    this.trees.instanceColor!.needsUpdate = true; this.treesB.instanceColor!.needsUpdate = true;
    for (const m of [this.trees, this.treesB, this.ports, this.military]) { m.castShadow = true; m.receiveShadow = true; }
    if (this.ports.instanceColor) this.ports.instanceColor.needsUpdate = true; this.military.instanceColor!.needsUpdate = true;
    this.ports.instanceMatrix.needsUpdate = true;
  }

  /** Re-lay all instances from simulation state (called ~4x / second). */
  sync(s: SimState) {
    const changed = this.buildings.sync(s);
    if (changed) this.roads.update(s, this.buildings.layouts);
    for (const r of s.regions) {
      // trees thin out where air is dirty or ground is barren
      const green = Math.max(0.04, r.fertility * (1 - r.pollution * 0.85)) * (r.biome === 'desert' ? 0.25 : 1);
      const conPref = r.biome === 'highland' ? 0.85 : r.biome === 'coast' ? 0.12 : 0.3;
      for (let t = 0; t < MAXT; t++) {
        const idx = r.id * MAXT + t, p = this.tpos[r.id][t];
        if (p.y < -10 || p.thr > green || (r.settled && p.d < this.buildings.radiusOf(r) + 0.8)) { hide(this.trees, idx); hide(this.treesB, idx); continue; }
        const sc = 0.42 + p.rnd * 0.4;
        dummy.position.set(p.x, p.y - 0.03, p.z); dummy.rotation.set(0, p.rnd * 6.28, 0); dummy.scale.set(sc, sc * (0.9 + p.rnd * 0.45), sc); dummy.updateMatrix();
        const con = p.sp < conPref;
        (con ? this.trees : this.treesB).setMatrixAt(idx, dummy.matrix); hide(con ? this.treesB : this.trees, idx);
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
    for (const m of [this.trees, this.treesB, this.military]) m.instanceMatrix.needsUpdate = true;
  }

  setNight(n: number) { this.night = n; this.buildings.setNight(n); }
  /** Per-frame animation (trains). */
  frame(dt: number) { this.roads.frame(dt); }
}
