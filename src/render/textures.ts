import * as THREE from 'three';

/** Deterministic tileable noise and procedural PBR-ish texture tiles (albedo in RGB, height in A). */
export function hash2(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const sm = (t: number) => t * t * (3 - 2 * t);
/** Value noise that tiles every `period` lattice cells. */
export function tnoise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = sm(x - xi), ty = sm(y - yi);
  const w = (v: number) => ((v % period) + period) % period;
  const a = hash2(w(xi), w(yi), seed), b = hash2(w(xi + 1), w(yi), seed), c = hash2(w(xi), w(yi + 1), seed), d = hash2(w(xi + 1), w(yi + 1), seed);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}
export function fbm(u: number, v: number, base: number, octaves: number, seed: number) {
  let s = 0, amp = 0.5, tot = 0, p = base;
  for (let o = 0; o < octaves; o++) { s += tnoise(u * p, v * p, p, seed + o * 17) * amp; tot += amp; amp *= 0.5; p *= 2; }
  return s / tot;
}
/** Voronoi cell distance (F1, F2) for pebbles, cracks, tiles; tiles every `cells`. */
export function voronoi(u: number, v: number, cells: number, seed: number): [number, number] {
  const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % cells) + cells) % cells, wy = ((cy % cells) + cells) % cells;
    const px = cx + hash2(wx, wy, seed), py = cy + hash2(wx, wy, seed + 99);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return [f1, f2];
}

export type Texel = (u: number, v: number) => [number, number, number, number];
const SRGB = (c: number) => Math.round(Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2) * 255);

/** Bake a texel function into a mipmapped, repeating, sRGB DataTexture. */
export function bake(size: number, fn: Texel, srgb = true): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b, a] = fn(x / size, y / size), o = (y * size + x) * 4;
    if (srgb) { data[o] = SRGB(r); data[o + 1] = SRGB(g); data[o + 2] = SRGB(b); } else { data[o] = Math.round(r * 255); data[o + 1] = Math.round(g * 255); data[o + 2] = Math.round(b * 255); }
    data[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lin = (hex: string) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }; // linear working space, SRGB() re-encodes

export interface TerrainTextures { grass: THREE.DataTexture; forest: THREE.DataTexture; rock: THREE.DataTexture; sand: THREE.DataTexture; snow: THREE.DataTexture }

/** Ground tiles; each is an albedo with height packed in alpha (used for bump). */
export function makeTerrainTextures(size = 512): TerrainTextures {
  const gA = lin('#4f7a2c'), gB = lin('#7e9a43'), gC = lin('#35571f'), dry = lin('#a3a255');
  const grass = bake(size, (u, v) => {
    const macro = fbm(u, v, 3, 4, 1), mid = fbm(u, v, 12, 3, 2), fine = tnoise(u * 160, v * 160, 160, 3), blades = tnoise(u * 256, v * 64, 256, 4);
    let c = mix3(gA, gB, macro); c = mix3(c, gC, fbm(u, v, 6, 3, 5) * 0.55); c = mix3(c, dry, Math.max(0, mid - 0.6) * 1.4);
    const k = 0.72 + fine * 0.35 + (blades - 0.5) * 0.25; return [c[0] * k, c[1] * k, c[2] * k, 0.35 + mid * 0.4 + fine * 0.25];
  });
  const fA = lin('#2f4a22'), fB = lin('#4d4a2a'), litter = lin('#6a4a2b');
  const forest = bake(size, (u, v) => {
    const m = fbm(u, v, 5, 4, 11), spec = tnoise(u * 90, v * 90, 90, 12), twig = tnoise(u * 200, v * 30, 200, 13);
    let c = mix3(fA, fB, m); c = mix3(c, litter, Math.max(0, spec - 0.62) * 2.2 + Math.max(0, twig - 0.8) * 1.2);
    const k = 0.6 + fbm(u, v, 40, 2, 14) * 0.5; return [c[0] * k, c[1] * k, c[2] * k, 0.3 + spec * 0.5];
  });
  const rA = lin('#7a766d'), rB = lin('#5d5a55'), rC = lin('#9a8f7c');
  const rock = bake(size, (u, v) => {
    const [f1, f2] = voronoi(u, v, 8, 21), edge = Math.min(1, (f2 - f1) * 2.2), strata = Math.sin((v + fbm(u, v, 4, 3, 22) * 0.6) * 60) * 0.5 + 0.5;
    const n = fbm(u, v, 10, 5, 23); let c = mix3(rA, rB, n); c = mix3(c, rC, strata * 0.25 + (1 - edge) * 0.1);
    const fineN = fbm(u, v, 64, 3, 25), k = (0.78 + edge * 0.16 + strata * 0.08) * (0.65 + fineN * 0.7) * (0.8 + n * 0.4); return [c[0] * k, c[1] * k, c[2] * k, 0.15 + edge * 0.25 + n * 0.35 + fineN * 0.25];
  });
  const sA = lin('#d8c79a'), sB = lin('#bfa974'), sC = lin('#e8dcb5');
  const sand = bake(size, (u, v) => {
    const ripple = Math.sin((u * 14 + fbm(u, v, 6, 3, 31) * 2.2) * Math.PI * 2) * 0.5 + 0.5, grain = tnoise(u * 220, v * 220, 220, 32);
    let c = mix3(sA, sB, fbm(u, v, 5, 3, 33)); c = mix3(c, sC, ripple * 0.28);
    const k = 0.86 + grain * 0.22; return [c[0] * k, c[1] * k, c[2] * k, 0.4 + ripple * 0.3 + grain * 0.2];
  });
  const nA = lin('#f2f5f9'), nB = lin('#cfdceb');
  const snow = bake(size, (u, v) => {
    const m = fbm(u, v, 6, 4, 41), sp = tnoise(u * 200, v * 200, 200, 42); const c = mix3(nA, nB, m * 0.8);
    const k = 0.94 + sp * 0.08; return [c[0] * k, c[1] * k, c[2] * k, 0.4 + m * 0.4];
  });
  return { grass, forest, rock, sand, snow };
}

/** Tileable water ripple normal map (linear, tangent space). */
export function makeWaterNormals(size = 256): THREE.DataTexture {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x / size, v = y / size; h[y * size + x] = fbm(u, v, 6, 4, 51) + 0.5 * fbm(u, v, 24, 2, 52); }
  return bake(size, (u, v) => {
    const x = Math.round(u * size), y = Math.round(v * size), at = (i: number, j: number) => h[(((j % size) + size) % size) * size + (((i % size) + size) % size)];
    const dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1), s = 3.2;
    const nx = -dx * s, ny = -dy * s, nz = 1, l = Math.hypot(nx, ny, nz);
    return [(nx / l) * 0.5 + 0.5, (ny / l) * 0.5 + 0.5, (nz / l) * 0.5 + 0.5, 1];
  }, false);
}
