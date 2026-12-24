import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import type { RegionLayout, RoadSeg } from './layout';
import { hash2 } from './textures';

/** Painted road surface: asphalt grain, edge lines, centre markings. Dirt tracks get wheel ruts. u runs across, v along the road. */
function roadTexture(tier: number | 'rail'): THREE.CanvasTexture {
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!, img = x.createImageData(W, H), d = img.data;
  const base = tier === 1 ? [150, 126, 92] : tier === 'rail' ? [118, 114, 108] : [58, 60, 64];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const n = (hash2(i, j, 7) - 0.5) * (tier === 'rail' ? 70 : 26), m = (hash2(i >> 2, j >> 2, 9) - 0.5) * 14;
    let v = n + m;
    if (tier === 1) { const rut = Math.exp(-Math.pow((i - W * 0.33) / 7, 2)) + Math.exp(-Math.pow((i - W * 0.67) / 7, 2)); v -= rut * 28; }
    const k = (j * W + i) * 4; d[k] = base[0] + v; d[k + 1] = base[1] + v; d[k + 2] = base[2] + v; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const line = (px: number, w: number, col: string, dash?: [number, number]) => { x.fillStyle = col; if (!dash) x.fillRect(px - w / 2, 0, w, H); else for (let y = 0; y < H; y += dash[0] + dash[1]) x.fillRect(px - w / 2, y, w, dash[0]); };
  if (tier === 'rail') { x.fillStyle = 'rgba(58,40,28,0.9)'; for (let y = 0; y < H; y += 32) x.fillRect(W * 0.14, y, W * 0.72, 12); }
  else if (tier !== 1) {
    line(W * 0.07, 3, 'rgba(235,235,225,0.85)'); line(W * 0.93, 3, 'rgba(235,235,225,0.85)');
    if (tier === 2) line(W / 2, 3, 'rgba(235,235,225,0.7)', [28, 36]);
    if (tier === 3) line(W / 2, 4, 'rgba(240,238,225,0.9)', [40, 24]);
    if (tier === 4) { line(W / 2 - 4, 3, 'rgba(232,190,60,0.95)'); line(W / 2 + 4, 3, 'rgba(232,190,60,0.95)'); line(W * 0.25, 3, 'rgba(235,235,225,0.8)', [32, 32]); line(W * 0.75, 3, 'rgba(235,235,225,0.8)', [32, 32]); }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; tex.generateMipmaps = true; return tex;
}

/** Tier 1 dirt, 2 paved streets, 3 avenues + rail, 4 arterials and ring roads. */
const STYLE = {
  1: { color: '#b59f76', width: 0.3, lift: 0.22 },
  2: { color: '#9aa3b2', width: 0.46, lift: 0.24 },
  3: { color: '#c2c9d4', width: 0.7, lift: 0.26 },
  4: { color: '#d6dbe3', width: 1.0, lift: 0.28 },
} as const;

type Pt = [number, number];
function ribbon(pts: Pt[], width: number, lift: number, h: (x: number, z: number) => number, pos: number[], idx: number[], uv?: number[], tile = 1) {
  if (pts.length < 2) return;
  const base = pos.length / 3; let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const nx = -tz * width / 2, nz = tx * width / 2, [x, z] = pts[i];
    const yl = Math.max(0.02, h(x + nx, z + nz)) + lift, yr = Math.max(0.02, h(x - nx, z - nz)) + lift;
    pos.push(x + nx, yl, z + nz, x - nx, yr, z - nz);
    if (i > 0) run += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    if (uv) uv.push(0, run / (width * tile), 1, run / (width * tile));
    if (i > 0) { const k = base + (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
}
const toMesh = (pos: number[], idx: number[], mat: THREE.Material, uv?: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false; m.receiveShadow = true; return m;
};
const roadMat = (map: THREE.Texture | null, color: string, rough: number, off: number) => new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 - off, polygonOffsetUnits: -2 - off });

interface Link { pts: Pt[]; len: number }
const CARS = 4, MAX_TRAINS = 12, CAR_GAP = 0.66;

function carGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, col: string) => { g = g.toNonIndexed(); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g); };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); add(g, col); };
  box(0.6, 0.015, 0.17, 0, 0.04, 0, '#2d3036');            // underframe
  box(0.6, 0.1, 0.17, 0, 0.1, 0, '#d9dde2');                // body
  box(0.6, 0.035, 0.172, 0, 0.115, 0, '#1d2733');           // window band
  box(0.6, 0.012, 0.172, 0, 0.082, 0, '#b3202a');           // livery stripe
  box(0.56, 0.018, 0.14, 0, 0.168, 0, '#9aa0a6');           // roof
  box(0.1, 0.012, 0.1, 0.12, 0.185, 0, '#6c7177');          // aircon
  return mergeGeometries(parts)!;
}

export class RoadLayer {
  group = new THREE.Group();
  private tiers = new Map<number, THREE.Mesh>();
  private walks = new Map<number, THREE.Mesh>();
  private railBed: THREE.Mesh | null = null; private rails: THREE.Mesh | null = null;
  private mats: Record<string, THREE.MeshStandardMaterial>;
  private walkMat = roadMat(null, '#a9a69d', 0.95, 0);
  trains: THREE.InstancedMesh;
  links: Link[] = [];
  private key = '';
  private clock = 0;
  stats = { rebuilds: 0 };
  constructor(private world: World) {
    this.mats = {
      1: roadMat(roadTexture(1), '#ffffff', 1, 1), 2: roadMat(roadTexture(2), '#ffffff', 0.88, 1), 3: roadMat(roadTexture(3), '#ffffff', 0.86, 1), 4: roadMat(roadTexture(4), '#ffffff', 0.84, 1),
      rail: roadMat(roadTexture('rail'), '#ffffff', 1, 2), steel: roadMat(null, '#9aa0a8', 0.35, 3),
    };
    this.mats.steel.metalness = 0.9;
    this.trains = new THREE.InstancedMesh(carGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 }), MAX_TRAINS * CARS);
    this.trains.count = 0; this.trains.frustumCulled = false; this.trains.castShadow = true;
    this.group.add(this.trains);
  }

  /** Rebuild the road meshes only when some region's road tier or layout changed. */
  update(s: SimState, layouts: (RegionLayout | null)[]) {
    const key = s.regions.map((r) => `${r.roadTier}${layouts[r.id]?.version ?? '-'}${r.buildings.station ?? 0}`).join('.');
    if (key === this.key) return false;
    this.key = key; this.stats.rebuilds++;
    const h = (x: number, z: number) => heightAt(this.world, x, z);
    const mk = () => ({ pos: [] as number[], idx: [] as number[], uv: [] as number[] });
    const buckets: Record<number, ReturnType<typeof mk>> = { 1: mk(), 2: mk(), 3: mk(), 4: mk() }, kerbs: Record<number, ReturnType<typeof mk>> = { 2: mk(), 3: mk(), 4: mk() };
    for (const r of s.regions) {
      const lay = layouts[r.id]; if (!lay || !r.settled) continue;
      for (const seg of lay.roads) {
        const st = STYLE[seg.tier as 1 | 2 | 3 | 4], b = buckets[seg.tier];
        ribbon(seg.pts, st.width, st.lift, h, b.pos, b.idx, b.uv, 2.0);
        if (seg.tier > 1) ribbon(seg.pts, st.width + 0.2, st.lift - 0.025, h, kerbs[seg.tier].pos, kerbs[seg.tier].idx);   // pavement strip either side
      }
    }
    for (const m of [...this.tiers.values(), ...this.walks.values()]) { this.group.remove(m); m.geometry.dispose(); }
    this.tiers.clear(); this.walks.clear();
    for (const k of [1, 2, 3, 4] as const) {
      const b = buckets[k]; if (!b.idx.length) continue;
      const m = toMesh(b.pos, b.idx, this.mats[k], b.uv); this.tiers.set(k, m); this.group.add(m);
      if (k > 1 && kerbs[k].idx.length) { const w = toMesh(kerbs[k].pos, kerbs[k].idx, this.walkMat); this.walks.set(k, w); this.group.add(w); }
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
        for (let i = 0; i <= 24; i++) { const t = i / 24, x = a.cx + (b.cx - a.cx) * t, z = a.cz + (b.cz - a.cz) * t; if (h(x, z) < 0.3) ok = false; pts.push([x, z]); }
        if (ok) this.links.push({ pts, len: bd });
      }
    }
    const bed = { pos: [] as number[], idx: [] as number[], uv: [] as number[] }, rl = { pos: [] as number[], idx: [] as number[] };
    for (const l of this.links) {
      ribbon(l.pts, 0.4, 0.3, h, bed.pos, bed.idx, bed.uv, 1.2);
      for (const off of [-0.09, 0.09]) {
        const shifted = l.pts.map((p, i, a) => { const q = a[Math.min(a.length - 1, i + 1)], o = a[Math.max(0, i - 1)]; const tx = q[0] - o[0], tz = q[1] - o[1], ln = Math.hypot(tx, tz) || 1; return [p[0] - (tz / ln) * off, p[1] + (tx / ln) * off] as Pt; });
        ribbon(shifted, 0.035, 0.32, h, rl.pos, rl.idx);
      }
    }
    this.railBed = bed.idx.length ? toMesh(bed.pos, bed.idx, this.mats.rail, bed.uv) : null;
    this.rails = rl.idx.length ? toMesh(rl.pos, rl.idx, this.mats.steel) : null;
    if (this.railBed) this.group.add(this.railBed); if (this.rails) this.group.add(this.rails);
  }

  /** Trains shuttle along each rail link, four cars long, following the terrain. */
  frame(dt: number) {
    if (!this.links.length) { this.trains.count = 0; return; }
    this.clock += dt;
    const h = (x: number, z: number) => heightAt(this.world, x, z);
    const d = new THREE.Object3D();
    const at = (l: Link, u: number) => { const f = Math.min(l.pts.length - 1.001, Math.max(0, u * (l.pts.length - 1))), i0 = Math.floor(f), fr = f - i0, a = l.pts[i0], b = l.pts[i0 + 1]; return { x: a[0] + (b[0] - a[0]) * fr, z: a[1] + (b[1] - a[1]) * fr, ang: -Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    let k = 0, trains = 0;
    for (let li = 0; li < this.links.length && trains < MAX_TRAINS; li++) {
      const l = this.links[li];
      for (let t = 0; t < 2 && trains < MAX_TRAINS; t++, trains++) {
        const dir = t === 0 ? 1 : -1, phase = (this.clock * 0.05 + li * 0.37 + t * 0.5) % 1;
        const head = dir > 0 ? phase : 1 - phase, off = (CAR_GAP / Math.max(1, l.len)) * -dir;
        for (let c = 0; c < CARS; c++) {
          const p = at(l, Math.min(0.999, Math.max(0, head + off * c)));
          d.position.set(p.x, Math.max(0.05, h(p.x, p.z)) + 0.1, p.z);
          d.rotation.set(0, p.ang + (dir < 0 ? Math.PI : 0), 0); d.scale.setScalar(1); d.updateMatrix();
          this.trains.setMatrixAt(k++, d.matrix);
        }
      }
    }
    this.trains.count = k; this.trains.instanceMatrix.needsUpdate = true;
  }
  get meshCount() { return this.tiers.size + this.walks.size + (this.railBed ? 1 : 0) + (this.rails ? 1 : 0) + (this.trains.count ? 1 : 0); }
}
export type { RoadSeg };
