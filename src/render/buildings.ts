import * as THREE from 'three';
import { heightAt, type World } from '../sim/world/worldgen';
import type { Region, SimState } from '../sim/types';
import { ARCHETYPES, INSPECTABLE } from '../sim/urban';
import { regionPersons } from '../sim/eras';
import { mulberry32 } from '../sim/rng';
import { govTint } from './archetypes';
import { GENERATORS } from './archgen.buildings';
import { buildingMaterial, NIGHT } from './materials';
import { planRegion, cityRadius, type RegionLayout } from './layout';

const dummy = new THREE.Object3D();
export type EntityKind = 'city' | 'factory' | 'port' | 'civic';
export interface Pickable { mesh: THREE.InstancedMesh; kind: EntityKind; arch?: string; region: (instanceId: number) => number }

interface Cached { version: number; roadTier: number; gov: string; layout: RegionLayout; hash: number }

/**
 * One InstancedMesh per building archetype. Per-region layouts are only re-planned when that region's
 * `urbanVersion` (or road tier, or government) changes; matrices are rewritten from the cached layouts.
 */
export class BuildingLayer {
  group = new THREE.Group();
  meshes = new Map<string, THREE.InstancedMesh>();
  owner = new Map<string, Int32Array>();
  layouts: (RegionLayout | null)[] = [];
  chimneyTops: { x: number; y: number; z: number }[][] = [];
  lights: THREE.Points;
  private lightMat: THREE.PointsMaterial;
  private lightPos: Float32Array; private lightCol: Float32Array;
  private cache: (Cached | null)[] = [];
  private geo = new Map<string, THREE.BufferGeometry>();
  private mat: THREE.Material = buildingMaterial();
  private inst = new Map<string, THREE.InstancedBufferAttribute>();
  private capacity = new Map<string, number>();
  pickables: Pickable[] = [];
  /** Counts of layout rebuilds, so tests can assert dirty-flag behaviour. */
  stats = { planned: 0, composed: 0 };
  private maxLights: number;

  constructor(private world: World, s: SimState, private glow: THREE.Texture) {
    const R = s.regions.length;
    this.maxLights = R * 190;
    this.lightPos = new Float32Array(this.maxLights * 3); this.lightCol = new Float32Array(this.maxLights * 3);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(this.lightPos, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(this.lightCol, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setDrawRange(0, 0);
    this.lightMat = new THREE.PointsMaterial({ size: 1.5, map: glow, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.lights = new THREE.Points(lg, this.lightMat);
    this.lights.frustumCulled = false;
    for (let i = 0; i < R; i++) { this.layouts.push(null); this.cache.push(null); this.chimneyTops.push([]); }
    this.group.add(this.lights);
  }

  private meshFor(arch: string, need: number) {
    let m = this.meshes.get(arch);
    const cap = this.capacity.get(arch) ?? 0;
    if (m && need <= cap) return m;
    const next = Math.max(64, Math.ceil(need * 1.5));
    if (m) { this.group.remove(m); m.dispose(); }
    let g = this.geo.get(arch);
    if (!g) { g = GENERATORS[arch]().build(); this.geo.set(arch, g); }
    const ia = new THREE.InstancedBufferAttribute(new Float32Array(next * 2), 2); ia.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aInst', ia); this.inst.set(arch, ia);
    m = new THREE.InstancedMesh(g, this.mat, next);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.castShadow = true; m.receiveShadow = true;
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    this.capacity.set(arch, next); this.meshes.set(arch, m); this.owner.set(arch, new Int32Array(next));
    this.group.add(m);
    const kind: EntityKind = INSPECTABLE.has(arch) ? 'civic' : ['factory', 'coalPlant', 'hightech', 'warehouse'].includes(arch) ? 'factory' : 'city';
    const mm = m, ow = this.owner;
    this.pickables = this.pickables.filter((p) => p.arch !== arch);
    this.pickables.push({ mesh: mm, kind, arch, region: (i) => ow.get(arch)![i] ?? -1 });
    return m;
  }

  /** Re-plan dirty regions, then re-compose every archetype mesh from the cached layouts. */
  sync(s: SimState) {
    let dirty = false;
    const h = (x: number, z: number) => heightAt(this.world, x, z);
    for (const r of s.regions) {
      const gov = s.nations[r.nation].gov;
      const c = this.cache[r.id];
      if (c && c.version === r.urbanVersion && c.roadTier === r.roadTier && c.gov === gov) continue;
      const layout = planRegion(r, h, s.seed);
      this.layouts[r.id] = layout; this.cache[r.id] = { version: r.urbanVersion, roadTier: r.roadTier, gov, layout, hash: 0 };
      this.chimneyTops[r.id] = layout.chimneys;
      this.stats.planned++; dirty = true;
    }
    if (!dirty) { this.updateLights(s); return false; }
    this.compose(s);
    return true;
  }

  private compose(s: SimState) {
    this.stats.composed++;
    const per = new Map<string, { r: number; i: number }[]>();
    s.regions.forEach((r) => { this.layouts[r.id]?.lots.forEach((l, i) => { const a = per.get(l.arch); if (a) a.push({ r: r.id, i }); else per.set(l.arch, [{ r: r.id, i }]); }); });
    const base = new THREE.Color();
    for (const def of ARCHETYPES) {
      const list = per.get(def.id) ?? [];
      const m = this.meshFor(def.id, list.length);
      const own = this.owner.get(def.id)!;
      let k = 0;
      const ia = this.inst.get(def.id)!, floors = (m.geometry.userData.floors as number) || 0;
      for (const { r, i } of list) {
        const reg = s.regions[r], lot = this.layouts[r]!.lots[i], n = s.nations[reg.nation];
        const sc = lot.scale * (def.group === 'R' || def.group === 'C' ? 0.78 : 0.9);
        // whole storeys only, so windows keep their size on taller or shorter lots
        const hh = floors ? Math.max(1, Math.round(floors * lot.h)) / floors : 1;
        dummy.position.set(lot.x, lot.y, lot.z); dummy.rotation.set(0, lot.rot, 0);
        dummy.scale.set(sc, sc * hh, sc); dummy.updateMatrix();
        m.setMatrixAt(k, dummy.matrix);
        const rr = mulberry32((r * 977 + i * 131) >>> 0)();
        base.copy(govTint(n.gov)).lerp(new THREE.Color(n.color), 0.04).multiplyScalar(0.94 + rr * 0.12);
        m.setColorAt(k, base);
        const prosperity = Math.min(1, (reg.output / Math.max(0.0004, regionPersons(reg) / 25000)) / 22), power = Math.min(1, 0.15 + reg.services.power * 0.9);
        ia.setXY(k, Math.min(0.95, (0.25 + prosperity * 0.6 + (n.capital === r ? 0.15 : 0)) * power * (reg.quake > 0 ? 0.5 : 1)), rr * 100);
        own[k] = r; k++;
      }
      ia.needsUpdate = true;
      m.count = k; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateLights(s);
  }

  /** Night lights: one amber point per lit window block, brighter in wealthy, electrified regions. */
  private updateLights(s: SimState) {
    const warm = new THREE.Color(), tmp = new THREE.Color();
    let k = 0;
    for (const r of s.regions) {
      const lay = this.layouts[r.id]; if (!lay) continue;
      const n = s.nations[r.nation], persons = regionPersons(r);
      const prosperity = Math.min(1, (r.output / Math.max(0.0004, persons / 25000)) / 22);
      const power = Math.min(1, 0.15 + r.services.power * 0.9) * (r.quake > 0 ? 0.5 : 1) * (n.stability < 25 ? 0.6 : 1);
      warm.set('#F5B041').multiplyScalar(0.3 + prosperity * 0.8 + (n.capital === r.id ? 0.4 : 0));
      for (const l of lay.lots) {
        if (!l.lit || k >= this.maxLights) continue;
        tmp.copy(warm).multiplyScalar(power);
        const top = (l.arch === 'tower' ? 3.6 : l.arch === 'downtown' ? 4.8 : l.arch === 'financeTower' ? 5.8 : l.arch === 'office' ? 2.0 : l.arch === 'midrise' ? 1.7 : 0.45) * l.scale * l.h;
        this.lightPos[k * 3] = l.x; this.lightPos[k * 3 + 1] = l.y + top; this.lightPos[k * 3 + 2] = l.z;
        this.lightCol[k * 3] = tmp.r; this.lightCol[k * 3 + 1] = tmp.g; this.lightCol[k * 3 + 2] = tmp.b; k++;
      }
    }
    const g = this.lights.geometry;
    g.setDrawRange(0, k);
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true; (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Built-up radius used by the tree layer to stay out of town. */
  radiusOf(r: Region) { return this.layouts[r.id]?.radius ?? cityRadius(regionPersons(r)); }
  setNight(n: number) { NIGHT.value = n; this.lightMat.opacity = Math.min(1, n * 0.55); this.lights.visible = n > 0.03; }
  get drawCalls() { let k = 0; this.meshes.forEach((m) => { if (m.count > 0) k++; }); return k; }
}
