import * as THREE from 'three';
import { heightAt, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import type { RegionLayout, RoadSeg } from './layout';

/** Tier 1 dirt, 2 paved streets, 3 avenues + rail, 4 arterials and ring roads. */
const STYLE = {
  1: { color: '#b59f76', width: 0.3, lift: 0.22 },
  2: { color: '#9aa3b2', width: 0.46, lift: 0.24 },
  3: { color: '#c2c9d4', width: 0.7, lift: 0.26 },
  4: { color: '#d6dbe3', width: 1.0, lift: 0.28 },
} as const;

type Pt = [number, number];
function ribbon(pts: Pt[], width: number, lift: number, h: (x: number, z: number) => number, pos: number[], idx: number[]) {
  if (pts.length < 2) return;
  const base = pos.length / 3;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz * width / 2, nz = tx * width / 2, [x, z] = pts[i];
    const yl = Math.max(0.02, h(x + nx, z + nz)) + lift, yr = Math.max(0.02, h(x - nx, z - nz)) + lift;
    pos.push(x + nx, yl, z + nz, x - nx, yr, z - nz);
    if (i > 0) { const k = base + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
}
const toMesh = (pos: number[], idx: number[], color: string, roughness = 0.95) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.frustumCulled = false; m.receiveShadow = false; return m;
};

interface Link { pts: Pt[]; len: number }
const MAX_TRAINS = 24;

export class RoadLayer {
  group = new THREE.Group();
  private tiers = new Map<number, THREE.Mesh>();
  private railBed: THREE.Mesh | null = null; private rails: THREE.Mesh | null = null;
  trains: THREE.InstancedMesh;
  links: Link[] = [];
  private key = '';
  private clock = 0;
  stats = { rebuilds: 0 };
  constructor(private world: World) {
    const g = new THREE.BoxGeometry(0.62, 0.16, 0.2); g.translate(0, 0.1, 0);
    this.trains = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.5 }), MAX_TRAINS);
    this.trains.count = 0; this.trains.frustumCulled = false;
    this.group.add(this.trains);
  }

  /** Rebuild the road meshes only when some region's road tier or layout changed. */
  update(s: SimState, layouts: (RegionLayout | null)[]) {
    const key = s.regions.map((r) => `${r.roadTier}${layouts[r.id]?.version ?? '-'}${r.buildings.station ?? 0}`).join('.');
    if (key === this.key) return false;
    this.key = key; this.stats.rebuilds++;
    const h = (x: number, z: number) => heightAt(this.world, x, z);
    const buckets: Record<number, { pos: number[]; idx: number[] }> = { 1: { pos: [], idx: [] }, 2: { pos: [], idx: [] }, 3: { pos: [], idx: [] }, 4: { pos: [], idx: [] } };
    for (const r of s.regions) {
      const lay = layouts[r.id]; if (!lay || !r.settled) continue;
      for (const seg of lay.roads) { const st = STYLE[seg.tier as 1 | 2 | 3 | 4]; ribbon(seg.pts, st.width, st.lift, h, buckets[seg.tier].pos, buckets[seg.tier].idx); }
    }
    for (const t of [1, 2, 3, 4] as const) {
      const old = this.tiers.get(t); if (old) { this.group.remove(old); old.geometry.dispose(); }
      const b = buckets[t];
      if (!b.idx.length) { this.tiers.delete(t); continue; }
      const m = toMesh(b.pos, b.idx, STYLE[t].color, t === 1 ? 1 : 0.9);
      this.tiers.set(t, m); this.group.add(m);
    }
    this.buildRail(s, h);
    return true;
  }

  private buildRail(s: SimState, h: (x: number, z: number) => number) {
    for (const m of [this.railBed, this.rails]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    this.links = [];
    for (const n of s.nations) {
      const st = s.regions.filter((r) => r.nation === n.id && (r.buildings.station ?? 0) > 0);
      if (st.length < 2) continue;
      // minimum spanning tree over stations by distance
      const inTree = [st[0]]; const rest = st.slice(1);
      while (rest.length) {
        let bi = 0, bj = 0, bd = Infinity;
        inTree.forEach((a, i) => rest.forEach((b, j) => { const d = Math.hypot(a.cx - b.cx, a.cz - b.cz); if (d < bd) { bd = d; bi = i; bj = j; } }));
        const a = inTree[bi], b = rest.splice(bj, 1)[0]; inTree.push(b);
        const pts: Pt[] = []; let ok = true;
        for (let i = 0; i <= 16; i++) { const t = i / 16, x = a.cx + (b.cx - a.cx) * t, z = a.cz + (b.cz - a.cz) * t; if (h(x, z) < 0.3) ok = false; pts.push([x, z]); }
        if (ok) this.links.push({ pts, len: bd });
      }
    }
    const bed = { pos: [] as number[], idx: [] as number[] }, rl = { pos: [] as number[], idx: [] as number[] };
    for (const l of this.links) {
      ribbon(l.pts, 0.4, 0.3, h, bed.pos, bed.idx);
      for (const off of [-0.09, 0.09]) {
        const shifted = l.pts.map((p, i, a) => { const q = a[Math.min(a.length - 1, i + 1)], o = a[Math.max(0, i - 1)]; const tx = q[0] - o[0], tz = q[1] - o[1], ln = Math.hypot(tx, tz) || 1; return [p[0] - (tz / ln) * off, p[1] + (tx / ln) * off] as Pt; });
        ribbon(shifted, 0.05, 0.32, h, rl.pos, rl.idx);
      }
    }
    this.railBed = bed.idx.length ? toMesh(bed.pos, bed.idx, '#7a828e', 1) : null;
    this.rails = rl.idx.length ? toMesh(rl.pos, rl.idx, '#b4bac4', 0.5) : null;
    if (this.railBed) this.group.add(this.railBed); if (this.rails) this.group.add(this.rails);
    this.trains.count = Math.min(MAX_TRAINS, this.links.length * 2);
  }

  /** Trains shuttle along each rail link. */
  frame(dt: number) {
    if (!this.links.length) return;
    this.clock += dt;
    const h = (x: number, z: number) => heightAt(this.world, x, z);
    const d = new THREE.Object3D();
    let k = 0;
    for (let li = 0; li < this.links.length && k < MAX_TRAINS; li++) {
      const l = this.links[li];
      for (let t = 0; t < 2 && k < MAX_TRAINS; t++) {
        const phase = ((this.clock * 0.05 + li * 0.37 + t * 0.5) % 1), u = t === 0 ? phase : 1 - phase;
        const f = u * (l.pts.length - 1), i0 = Math.min(l.pts.length - 2, Math.floor(f)), fr = f - i0;
        const a = l.pts[i0], b = l.pts[i0 + 1];
        const x = a[0] + (b[0] - a[0]) * fr, z = a[1] + (b[1] - a[1]) * fr;
        d.position.set(x, Math.max(0.05, h(x, z)) + 0.1, z);
        d.rotation.set(0, -Math.atan2(b[1] - a[1], b[0] - a[0]), 0); d.scale.setScalar(1); d.updateMatrix();
        this.trains.setMatrixAt(k++, d.matrix);
      }
    }
    this.trains.instanceMatrix.needsUpdate = true;
  }
  get meshCount() { return this.tiers.size + (this.railBed ? 1 : 0) + (this.rails ? 1 : 0) + (this.trains.count ? 1 : 0); }
}
export type { RoadSeg };
