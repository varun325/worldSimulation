import { createNoise2D } from 'simplex-noise';
import { mulberry32, clamp } from '../rng';
import type { Biome, Region } from '../types';

export const RG = 10;           // regions per axis
export const CS = 16;           // cells per region side
export const N = RG * CS + 1;   // height samples per axis
export const WS = RG * CS;      // world size in units (1 unit per cell)
export const MAX_H = 14;

// Cell biome ids used for terrain colouring
export const CB = { deep: 0, shallow: 1, beach: 2, desert: 3, plains: 4, forest: 5, hills: 6, mountain: 7, snow: 8, river: 9 } as const;

export interface World {
  seed: number;
  heights: Float32Array;   // world-space y per vertex (sea = 0)
  moisture: Float32Array;
  cellBiome: Uint8Array;
  cellRegion: Int16Array;  // vertex -> region id (land only) or -1
  regionVerts: Int32Array[]; // vertex indices owned by each region
}

export interface GeneratedWorld { world: World; regions: Region[]; adj: number[][] }

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function worldToVertex(x: number, z: number) {
  return { i: clamp(Math.round(x + WS / 2), 0, N - 1), j: clamp(Math.round(z + WS / 2), 0, N - 1) };
}
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
/** Extra depth near the map border so land sinks into open ocean instead of ending in a slab edge (render-only consumers). */
export function edgeDrop(x: number, z: number) {
  const d = Math.min(WS / 2 - Math.abs(x), WS / 2 - Math.abs(z)), t = Math.min(1, Math.max(0, 1 - d / 8));
  return -11 * t * t * (3 - 2 * t);
}
/** Smooth (Catmull-Rom bicubic) terrain height at a world position; renderer-only consumers rely on it matching the mesh. */
export function heightAt(w: World, x: number, z: number) {
  const fx = clamp(x + WS / 2, 0, N - 1.001), fz = clamp(z + WS / 2, 0, N - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
  const h = w.heights, col = (v: number) => (v < 0 ? 0 : v > N - 1 ? N - 1 : v);
  const row = (jj: number) => { const o = col(jj) * N; return cr(h[o + col(i - 1)], h[o + i], h[o + col(i + 1)], h[o + col(i + 2)], tx); };
  return cr(row(j - 1), row(j), row(j + 1), row(j + 2), tz) + edgeDrop(x, z);
}
export function regionAtWorld(w: World, x: number, z: number): number {
  const { i, j } = worldToVertex(x, z);
  const r = w.cellRegion[j * N + i];
  if (r >= 0) return r;
  // clicked on a beach/sea vertex: snap to the nearest owned vertex within 3 cells
  for (let d = 1; d <= 3; d++) for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) {
    const ii = i + di, jj = j + dj;
    if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
    const rr = w.cellRegion[jj * N + ii]; if (rr >= 0) return rr;
  }
  return -1;
}

const worldCache = new Map<string, GeneratedWorld>();

/** Hard cap: every nation needs a few land regions to be viable on the 10x10 region grid. */
export const MAX_NATIONS = 12;

const cloneRegion = (r: Region): Region => ({ ...r, pop: [...r.pop] as any, services: { ...r.services }, zones: [...r.zones] as any, buildings: { ...r.buildings } });

export function generateWorld(seed: number, nationCount = 4): GeneratedWorld {
  nationCount = Math.max(1, Math.min(MAX_NATIONS, Math.floor(nationCount)));
  const key = `${seed}:${nationCount}`;
  const cached = worldCache.get(key);
  if (cached) return { world: cached.world, regions: cached.regions.map(cloneRegion), adj: cached.adj.map((a) => [...a]) };
  const g = build(seed, nationCount);
  worldCache.set(key, g);
  return { world: g.world, regions: g.regions.map(cloneRegion), adj: g.adj.map((a) => [...a]) };
}

function build(seed: number, nationCount: number): GeneratedWorld {
  const rnd = mulberry32(seed);
  const nElev = createNoise2D(rnd), nMoist = createNoise2D(rnd), nRidge = createNoise2D(rnd), nSeis = createNoise2D(rnd), nWeather = createNoise2D(rnd), nMin = createNoise2D(rnd), nWarpA = createNoise2D(rnd), nWarpB = createNoise2D(rnd), nGrow = createNoise2D(rnd);
  const fbm = (n: (x: number, y: number) => number, x: number, y: number, oct = 5) => {
    let a = 1, f = 1, s = 0, t = 0;
    for (let o = 0; o < oct; o++) { s += n(x * f, y * f) * a; t += a; a *= 0.5; f *= 2; }
    return s / t;
  };

  const e = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / (N - 1) * 2 - 1, z = j / (N - 1) * 2 - 1;
    const d = Math.hypot(x, z * 1.05);
    const mask = smooth(0.55, 1.05, d);
    let v = fbm(nElev, i * 0.018, j * 0.018) * 0.55 + 0.5;
    const ridge = 1 - Math.abs(fbm(nRidge, i * 0.03 + 11, j * 0.03 - 7, 4));
    v += Math.max(0, ridge - 0.62) * 0.9 * smooth(0.35, 0.6, v);
    e[j * N + i] = v - mask * 0.75;
  }
  // choose sea level so that ~50% of the map is land
  const sorted = Float32Array.from(e).sort();
  const sea = sorted[Math.floor(N * N * 0.5)];
  const top = sorted[N * N - 1];

  const heights = new Float32Array(N * N);
  const moisture = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    const v = e[k] - sea;
    heights[k] = v > 0 ? Math.pow(v / (top - sea), 1.15) * MAX_H : v * 8;
    moisture[k] = clamp(fbm(nMoist, i * 0.022 + 40, j * 0.022 + 9, 4) * 0.8 + 0.5, 0, 1);
  }
  // distance-to-water boost on moisture
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i;
    if (heights[k] <= 0) { moisture[k] = 1; continue; }
    let near = 99;
    for (let dj = -4; dj <= 4 && near > 1; dj += 2) for (let di = -4; di <= 4; di += 2) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      if (heights[jj * N + ii] <= 0) near = Math.min(near, Math.hypot(di, dj));
    }
    moisture[k] = clamp(moisture[k] + (near < 8 ? (8 - near) * 0.025 : 0) - (heights[k] / MAX_H) * 0.1, 0, 1);
  }

  // rivers: spring in highlands, run downhill to the sea
  const river = new Uint8Array(N * N);
  const springs: number[] = [];
  for (let t = 0; t < 400 && springs.length < 16; t++) {
    const i = Math.floor(rnd() * N), j = Math.floor(rnd() * N);
    const h = heights[j * N + i] / MAX_H;
    if (h > 0.45 && h < 0.8) springs.push(j * N + i);
  }
  for (const s0 of springs) {
    let k = s0; const seen = new Set<number>();
    for (let step = 0; step < 400; step++) {
      seen.add(k);
      if (heights[k] <= 0.05) break;
      river[k] = 1;
      const i = k % N, j = (k / N) | 0;
      let best = -1, bh = heights[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
        const kk = jj * N + ii;
        if (seen.has(kk)) continue;
        if (heights[kk] < bh) { bh = heights[kk]; best = kk; }
      }
      if (best < 0) break;
      k = best;
    }
  }
  for (let k = 0; k < N * N; k++) if (river[k] && heights[k] > 0.2) { heights[k] = Math.max(0.12, heights[k] - 0.18); }

  // biome per vertex
  const cellBiome = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) {
    const h = heights[k], m = moisture[k];
    let b: number;
    if (h <= -1.2) b = CB.deep; else if (h <= 0) b = CB.shallow;
    else if (river[k]) b = CB.river;
    else if (h < 0.5) b = CB.beach;
    else if (h > 11.2) b = CB.snow;
    else if (h > 8) b = CB.mountain;
    else if (h > 5.2) b = CB.hills;
    else if (m < 0.34) b = CB.desert;
    else if (m > 0.62) b = CB.forest;
    else b = CB.plains;
    cellBiome[k] = b;
  }

  // =====================================================================
  // REGIONS: jittered seeds + domain-warped, relief-aware Voronoi cells.
  // Borders come out irregular and tend to follow slope changes (ridges).
  // =====================================================================
  const seedsXY: { x: number; y: number; h: number }[] = [];
  for (let gy = 0; gy < RG; gy++) for (let gx = 0; gx < RG; gx++) {
    const x = clamp((gx + 0.5 + (rnd() - 0.5) * 0.85) * CS, 1, N - 2), y = clamp((gy + 0.5 + (rnd() - 0.5) * 0.85) * CS, 1, N - 2);
    seedsXY.push({ x, y, h: heights[Math.round(y) * N + Math.round(x)] });
  }
  const owner = new Int16Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wi = i + nWarpA(i * 0.035, j * 0.035) * 6.5, wj = j + nWarpB(i * 0.035 + 50, j * 0.035 - 20) * 6.5;
    const hv = heights[j * N + i];
    let best = 0, bd = 1e9;
    for (let s = 0; s < seedsXY.length; s++) {
      const sd = seedsXY[s];
      if (Math.abs(sd.x - wi) > CS * 1.7 || Math.abs(sd.y - wj) > CS * 1.7) continue;
      const d = Math.hypot(sd.x - wi, sd.y - wj) + 0.7 * Math.abs(hv - sd.h);
      if (d < bd) { bd = d; best = s; }
    }
    owner[j * N + i] = best;
  }
  // which candidate cells are land?
  const cellLand = new Int32Array(seedsXY.length), cellAll = new Int32Array(seedsXY.length);
  for (let k = 0; k < N * N; k++) { cellAll[owner[k]]++; if (heights[k] > 0) cellLand[owner[k]]++; }
  const regionOfSeed = new Int16Array(seedsXY.length).fill(-1);
  let nRegions = 0;
  for (let s = 0; s < seedsXY.length; s++) if (cellLand[s] >= 45 && cellLand[s] / cellAll[s] > 0.4) regionOfSeed[s] = nRegions++;
  const cellRegion = new Int16Array(N * N).fill(-1);
  const verts: number[][] = Array.from({ length: nRegions }, () => []);
  for (let k = 0; k < N * N; k++) {
    const r = regionOfSeed[owner[k]];
    if (r >= 0 && heights[k] > 0) { cellRegion[k] = r; verts[r].push(k); }
  }
  // adjacency across shared borders (4-neighbourhood)
  const adjSet: Set<number>[] = Array.from({ length: nRegions }, () => new Set());
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = cellRegion[j * N + i]; if (a < 0) continue;
    for (const [di, dj] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const ii = i + di, jj = j + dj; if (ii >= N || jj < 0 || jj >= N) continue;
      const b = cellRegion[jj * N + ii];
      if (b >= 0 && b !== a) { adjSet[a].add(b); adjSet[b].add(a); }
    }
  }
  const adj = adjSet.map((s) => [...s].sort((a, b) => a - b));

  // per-region statistics
  interface Stat { cx: number; cy: number; h: number; hmax: number; m: number; riv: number; n: number; shore: number }
  const st: Stat[] = verts.map((vs) => {
    const o: Stat = { cx: 0, cy: 0, h: 0, hmax: 0, m: 0, riv: 0, n: vs.length, shore: 0 };
    for (const k of vs) {
      const i = k % N, j = (k / N) | 0;
      o.cx += i; o.cy += j; o.h += heights[k]; o.m += moisture[k]; o.riv += river[k]; o.hmax = Math.max(o.hmax, heights[k]);
      if (heights[k + 1] <= 0 || heights[k - 1] <= 0 || heights[k + N] <= 0 || heights[k - N] <= 0) o.shore++;
    }
    o.cx /= Math.max(1, o.n); o.cy /= Math.max(1, o.n); o.h /= Math.max(1, o.n); o.m /= Math.max(1, o.n);
    return o;
  });

  // =====================================================================
  // NATIONS: competitive, terrain-aware growth over the region graph.
  // Each nation starts at a seed region and repeatedly claims the cheapest
  // neighbouring region. Crossing mountains/rivers costs more, so borders
  // settle on natural barriers; the smallest nation always moves next, so
  // sizes stay balanced. Shared borders exist wherever two fronts meet.
  // =====================================================================
  const K = Math.max(1, Math.min(nationCount, nRegions));
  const dist = (a: number, b: number) => Math.hypot(st[a].cx - st[b].cx, st[a].cy - st[b].cy);
  const edgeCost = (a: number, b: number) => {
    const ridge = Math.abs(st[a].h - st[b].h) / MAX_H;
    const rv = (st[a].riv + st[b].riv) / Math.max(1, st[a].n + st[b].n);
    const wob = 1 + 0.35 * nGrow((st[a].cx + st[b].cx) * 0.05, (st[a].cy + st[b].cy) * 0.05);
    return dist(a, b) * (1 + 3.2 * ridge + 6 * rv) * wob;
  };
  const grow = (capitals: number[], weights: number[]) => {
    const nat = new Int16Array(nRegions).fill(-1);
    const size = new Array<number>(K).fill(0);
    capitals.forEach((c, n) => { nat[c] = n; size[n] = 1; });
    for (let guard = 0; guard < nRegions * 4; guard++) {
      // nations that still have a claimable neighbour, smallest (relative to weight) first
      const order = [...Array(K).keys()].sort((a, b) => size[a] / weights[a] - size[b] / weights[b]);
      let claimed = false;
      for (const n of order) {
        let best = -1, bc = 1e9;
        for (let r = 0; r < nRegions; r++) {
          if (nat[r] !== n) continue;
          for (const q of adj[r]) { if (nat[q] >= 0) continue; const c = edgeCost(r, q); if (c < bc) { bc = c; best = q; } }
        }
        if (best >= 0) { nat[best] = n; size[n]++; claimed = true; break; }
      }
      if (!claimed) break;
    }
    // islands unreachable by land go to the nearest nation
    for (let r = 0; r < nRegions; r++) if (nat[r] < 0) {
      let b = 0, bd = 1e9;
      for (let q = 0; q < nRegions; q++) if (nat[q] >= 0) { const d = dist(r, q); if (d < bd) { bd = d; b = nat[q]; } }
      nat[r] = b; size[b]++;
    }
    return { nat, size };
  };
  // capital seeds: farthest-point sampling, then re-centre on each nation's centroid and grow again
  // capitals must sit on the main landmass so every nation can actually grow; islands become overseas territory
  const comp = new Int16Array(nRegions).fill(-1); const compSize: number[] = [];
  for (let r = 0; r < nRegions; r++) {
    if (comp[r] >= 0) continue;
    const id = compSize.length; compSize.push(0); const q = [r]; comp[r] = id;
    while (q.length) { const c = q.pop()!; compSize[id]++; for (const o of adj[c]) if (comp[o] < 0) { comp[o] = id; q.push(o); } }
  }
  const mainComp = compSize.indexOf(Math.max(...compSize));
  const allR = [...Array(nRegions).keys()].filter((r) => comp[r] === mainComp);
  const K2 = Math.min(K, allR.length);
  let caps = [allR[Math.floor(rnd() * allR.length)]];
  while (caps.length < K2) {
    let b = -1, bd = -1;
    for (const r of allR) { const d = Math.min(...caps.map((c) => dist(c, r))); if (d > bd) { bd = d; b = r; } }
    caps.push(b);
  }
  const weights = Array.from({ length: K }, () => 0.8 + rnd() * 0.5);
  let res = grow(caps, weights);
  for (let it = 0; it < 3; it++) {
    caps = caps.map((c, n) => {
      const mem = allR.filter((r) => res.nat[r] === n);
      const mx = mem.reduce((a, r) => a + st[r].cx, 0) / mem.length, my = mem.reduce((a, r) => a + st[r].cy, 0) / mem.length;
      let best = mem[0], bd = 1e9;
      for (const r of mem) { const d = Math.hypot(st[r].cx - mx, st[r].cy - my); if (d < bd) { bd = d; best = r; } }
      return best;
    });
    res = grow(caps, weights);
  }
  // order nations west -> east by capital for stable naming
  const order = caps.map((c, n) => ({ n, x: st[c].cx + st[c].cy * 0.01 })).sort((a, b) => a.x - b.x).map((o) => o.n);
  const remap = new Map<number, number>(order.map((n, i) => [n, i]));

  // =====================================================================
  // Build Region objects
  // =====================================================================
  const regions: Region[] = [];
  const words: Record<Biome, string[]> = {
    coast: ['Coast', 'Harbour', 'Bay'], plains: ['Plains', 'Valley', 'Basin'], mountain: ['Ridge', 'Peaks', 'Crags'],
    desert: ['Dunes', 'Wastes', 'Flats'], forest: ['Woods', 'Forest', 'Weald'], highland: ['Highlands', 'Plateau', 'Moor'],
  };
  const used = new Set<string>();
  for (let id = 0; id < nRegions; id++) {
    const s = st[id], vs = verts[id];
    const avgH = s.h, avgM = s.m, riv = s.riv / Math.max(1, s.n);
    const coast = s.shore > 8;
    let biome: Biome = 'plains';
    if (avgH > 7.5) biome = 'mountain'; else if (avgH > 4.8) biome = 'highland'; else if (avgM < 0.36) biome = 'desert'; else if (avgM > 0.62) biome = 'forest'; else if (coast) biome = 'coast';
    if (coast && biome === 'plains') biome = 'coast';
    const fertility = clamp((avgM * 1.15 - 0.15 + riv * 6) * (1 - Math.max(0, avgH - 3) / 12) * (biome === 'desert' ? 0.45 : 1), 0.05, 1);
    const nx = (s.cx / N) * 4, ny = (s.cy / N) * 4;
    const minerals = clamp((avgH / MAX_H) * 1.3 + nMin(nx * 1.7, ny * 1.7) * 0.25 + (biome === 'mountain' ? 0.25 : 0) + (biome === 'highland' ? 0.12 : 0), 0.03, 1);
    const seismic = clamp(0.25 + nSeis(nx, ny) * 0.4 + (avgH / MAX_H) * 0.6, 0, 1);
    const weather = clamp(0.25 + nWeather(nx + 9, ny - 3) * 0.4 + (coast ? 0.3 : 0), 0, 1);

    // city site: flat, wet land near the centroid
    let bestK = vs[0], bestScore = -1e9;
    for (const k of vs) {
      const h = heights[k]; if (h < 0.6 || h > 7) continue;
      const i = k % N, j = (k / N) | 0;
      if (i < 3 || j < 3 || i > N - 4 || j > N - 4) continue;
      const slope = Math.abs(heights[k + 1] - h) + Math.abs(heights[k + N] - h) + Math.abs(heights[k - 1] - h) + Math.abs(heights[k - N] - h);
      const sc = -slope * 2 - Math.hypot(i - s.cx, j - s.cy) * 0.25 + moisture[k] * 1.5 - (river[k] ? 3 : 0) - (heights[k + 3] <= 0 || heights[k - 3] <= 0 ? 1.5 : 0);
      if (sc > bestScore) { bestScore = sc; bestK = k; }
    }
    const cx = (bestK % N) - WS / 2, cz = ((bestK / N) | 0) - WS / 2;
    let pk = -1, pd = 1e9;
    for (const k of vs) {
      if (heights[k] <= 0.25 || heights[k] > 2.2) continue;
      if (heights[k + 1] > 0 && heights[k - 1] > 0 && heights[k + N] > 0 && heights[k - N] > 0) continue;
      const d = Math.hypot((k % N) - (bestK % N), ((k / N) | 0) - ((bestK / N) | 0));
      if (d < pd) { pd = d; pk = k; }
    }
    const hasPort = coast && pk >= 0;
    const gx = Math.min(RG - 1, Math.floor(s.cx / CS)), gy = Math.min(RG - 1, Math.floor(s.cy / CS));
    const ns = gy < RG / 3 ? 'Northern' : gy > (2 * RG) / 3 ? 'Southern' : '', ew = gx < RG / 3 ? 'Western' : gx > (2 * RG) / 3 ? 'Eastern' : '';
    const dir = (ns + ' ' + ew).trim() || 'Central';
    let name = '', tries = 0;
    do { name = `${dir} ${words[biome][(id + tries) % 3]}${tries >= 3 ? ' ' + ['II', 'III', 'IV', 'V', 'VI'][Math.min(4, tries - 3)] : ''}`; tries++; } while (used.has(name) && tries < 9);
    used.add(name);
    regions.push({
      id, gx, gy, nation: remap.get(res.nat[id])!, name, biome, fertility, minerals, coast, port: hasPort, seismic, weather,
      cx, cz, px: hasPort ? (pk % N) - WS / 2 : cx, pz: hasPort ? ((pk / N) | 0) - WS / 2 : cz,
      pop: [0, 0, 0], industry: 0, build: 0, pollution: 0, unrest: 0, output: 0, unemployment: 0.08, strike: 0, quake: 0,
      settled: false, imr: 0.3, capacity: 1500, roadTier: 1, density: 0, tier: 1, landValue: 30, education: 0,
      services: { health: 0, edu: 0, parks: 0, transit: 0, power: 0 }, zones: [1, 0, 0, 0], form: 'grid', buildings: {}, urbanVersion: 0, river: s.riv > 4,
    });
  }
  const regionVerts = verts.map((v) => Int32Array.from(v));
  return { world: { seed, heights, moisture, cellBiome, cellRegion, regionVerts }, regions, adj };
}
