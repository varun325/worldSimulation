import * as THREE from 'three';
import { CB, MAX_H, N, WS, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import { totalTrade } from '../sim/economy';

export type Lens = 'political' | 'gdp' | 'pollution' | 'unrest' | 'trade';
export const LENSES: { id: Lens; label: string; key: string }[] = [
  { id: 'political', label: 'Political', key: 'Q' },
  { id: 'gdp', label: 'GDP', key: 'W' },
  { id: 'pollution', label: 'Pollution', key: 'E' },
  { id: 'unrest', label: 'Unrest', key: 'R' },
  { id: 'trade', label: 'Trade', key: 'T' },
];

// Desaturated matte slate / charcoal / olive: a war-room scale model, not a cartoon.
const PALETTE: Record<number, string> = {
  [CB.deep]: '#14303f', [CB.shallow]: '#2b5a68', [CB.beach]: '#cdbf94', [CB.desert]: '#c0a56f', [CB.plains]: '#6f8844',
  [CB.forest]: '#4d6b35', [CB.hills]: '#7b8052', [CB.mountain]: '#7e786d', [CB.snow]: '#eef2f6', [CB.river]: '#3d6e86',
};

const ramp = (stops: [number, string][]) => {
  const cs = stops.map(([t, c]) => [t, new THREE.Color(c)] as [number, THREE.Color]);
  return (v: number, out: THREE.Color) => {
    v = Math.min(1, Math.max(0, v));
    for (let i = 1; i < cs.length; i++) {
      if (v <= cs[i][0]) { const t = (v - cs[i - 1][0]) / (cs[i][0] - cs[i - 1][0]); return out.copy(cs[i - 1][1]).lerp(cs[i][1], t); }
    }
    return out.copy(cs[cs.length - 1][1]);
  };
};
const RAMPS: Record<Exclude<Lens, 'political'>, (v: number, o: THREE.Color) => THREE.Color> = {
  gdp: ramp([[0, '#1b2a41'], [0.35, '#1f7a8c'], [0.7, '#bfdb38'], [1, '#fff3b0']]),
  pollution: ramp([[0, '#2d936c'], [0.35, '#c9b227'], [0.7, '#b4501f'], [1, '#3b0d0d']]),
  unrest: ramp([[0, '#2a3b55'], [0.4, '#8a6d9e'], [0.75, '#e04848'], [1, '#ff1f1f']]),
  trade: ramp([[0, '#1b2a41'], [0.4, '#2a6f97'], [0.75, '#2ec4b6'], [1, '#e0fff8']]),
};

/** CSS colour stops for the HUD legend (same ramps as the terrain shader). */
export function lensStops(lens: Exclude<Lens, 'political'>): string[] {
  const c = new THREE.Color();
  return [0, 0.25, 0.5, 0.75, 1].map((v) => '#' + RAMPS[lens](v, c).getHexString());
}
export const LENS_INFO: Record<Lens, { title: string; lo: string; hi: string }> = {
  political: { title: 'Nations', lo: '', hi: '' },
  gdp: { title: 'Output per citizen', lo: 'LOW', hi: 'HIGH' },
  pollution: { title: 'Pollution', lo: 'CLEAN', hi: 'TOXIC' },
  unrest: { title: 'Unrest', lo: 'CALM', hi: 'RIOTING' },
  trade: { title: 'Trade exposure', lo: 'ISOLATED', hi: 'HUB' },
};

export class Terrain {
  mesh: THREE.Mesh;
  water: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private base: Float32Array;
  private colors: Float32Array;
  private vReg: Int16Array;     // 4 corner regions per vertex
  private vW: Float32Array;     // 4 weights
  private vOwn: Int16Array;     // owning region for political tint
  private border: Float32Array; // 0..1 darkening where two nations meet
  lens: Lens = 'political';
  selectedNation = -1;
  private tmp = new THREE.Color();

  constructor(private world: World, nationColors: string[]) {
    const geo = new THREE.PlaneGeometry(WS, WS, N - 1, N - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < N * N; k++) pos.setY(k, world.heights[k]);
    geo.computeVertexNormals();
    this.geo = geo;
    this.base = new Float32Array(N * N * 3);
    this.colors = new Float32Array(N * N * 3);
    const c = new THREE.Color();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      c.set(PALETTE[world.cellBiome[k]]);
      const h = world.heights[k];
      const jitter = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      const v = 1 + jitter * 0.07 + (h > 0 ? Math.min(0.12, h / MAX_H * 0.15) : 0);
      this.base[k * 3] = c.r * v; this.base[k * 3 + 1] = c.g * v; this.base[k * 3 + 2] = c.b * v;
    }
    this.colors.set(this.base);
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, flatShading: false });
    // Topographic contour lines: thin minor lines every 1 unit of height, stronger major lines every 4.
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vElev;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvElev = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vElev;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vElev > 0.15) {
            float w = max(fwidth(vElev), 1e-4);
            float minor = 1.0 - clamp(abs(fract(vElev - 0.5) - 0.5) / (w * 1.1), 0.0, 1.0);
            float major = 1.0 - clamp(abs(fract(vElev / 4.0 - 0.5) - 0.5) * 4.0 / (w * 1.6), 0.0, 1.0);
            float k = clamp(minor * 0.05 + major * 0.11, 0.0, 0.16) * clamp(w * 40.0, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.84), k);
          }`);
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;

    const wg = new THREE.PlaneGeometry(WS * 3, WS * 3);
    wg.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#1f5470', transparent: true, opacity: 0.82, roughness: 0.08, metalness: 0.0, envMapIntensity: 1.4 }));
    this.water.position.y = -0.05;

    // precompute smooth interpolation of region values: inverse-square blend of the 3 nearest region centroids
    this.vReg = new Int16Array(N * N * 4).fill(-1);
    this.vW = new Float32Array(N * N * 4);
    this.vOwn = new Int16Array(N * N).fill(-1);
    this.border = new Float32Array(N * N);
    const cen = world.regionVerts.map((vs) => {
      let x = 0, y = 0; for (const k of vs) { x += k % N; y += (k / N) | 0; }
      return [x / Math.max(1, vs.length), y / Math.max(1, vs.length)];
    });
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i;
      this.vOwn[k] = world.cellRegion[k];
      if (this.vOwn[k] < 0) continue;
      const best: [number, number][] = [];
      for (let r = 0; r < cen.length; r++) {
        const d = (cen[r][0] - i) ** 2 + (cen[r][1] - j) ** 2;
        if (best.length < 3 || d < best[best.length - 1][0]) { best.push([d, r]); best.sort((a, b) => a[0] - b[0]); if (best.length > 3) best.pop(); }
      }
      let tot = 0;
      best.forEach(([d, r], q) => { const w = 1 / (d + 20); this.vReg[k * 4 + q] = r; this.vW[k * 4 + q] = w; tot += w; });
      for (let q = 0; q < 4; q++) this.vW[k * 4 + q] /= tot;
    }
    void nationColors;
  }

  /** Organic nation borders: darken any land vertex within ~2 cells of a vertex owned by another nation. */
  initBorders(s: SimState) {
    const cr = this.world.cellRegion;
    const nat = (k: number) => (cr[k] < 0 ? -1 : s.regions[cr[k]].nation);
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
      const k = j * N + i, own = nat(k);
      if (own < 0) continue;
      let b = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const o = nat((j + dj) * N + i + di);
        if (o >= 0 && o !== own) b = Math.max(b, 1 - Math.hypot(di, dj) / 2.6);
      }
      this.border[k] = b;
    }
  }

  regionValue(s: SimState, r: SimState['regions'][number], lens: Exclude<Lens, 'political'>): number {
    const pc = r.pop[0] + r.pop[1] + r.pop[2];
    switch (lens) {
      case 'gdp': return Math.min(1, (r.output / Math.max(0.5, pc)) / 24);
      case 'pollution': return r.pollution;
      case 'unrest': return Math.min(1, r.unrest * 1.2);
      case 'trade': {
        const n = s.nations[r.nation];
        return Math.min(1, (r.coast ? 0.35 : 0.08) + (r.port ? 0.25 : 0) + (totalTrade(s, n.id) / Math.max(1, n.gdp)) * 3 * (r.coast ? 1 : 0.5));
      }
    }
  }

  updateColors(s: SimState, nationColors: THREE.Color[]) {
    const out = this.colors, base = this.base, c = this.tmp;
    const vals = s.regions.map((r) => (this.lens === 'political' ? 0 : this.regionValue(s, r, this.lens)));
    const polAlpha = 0.035;
    const slate = new THREE.Color('#7a8494');
    for (let k = 0; k < N * N; k++) {
      const o = k * 3;
      const own = this.vOwn[k];
      if (own < 0) { out[o] = base[o]; out[o + 1] = base[o + 1]; out[o + 2] = base[o + 2]; continue; }
      let r = base[o], g = base[o + 1], b = base[o + 2];
      if (this.lens === 'political') {
        const nation = s.regions[own].nation;
        const nc = this.tmp.copy(nationColors[nation]).lerp(slate, 0.4);
        const a = nation === this.selectedNation ? 0.07 : polAlpha;
        r = r + (nc.r - r) * a; g = g + (nc.g - g) * a; b = b + (nc.b - b) * a;
        const bd = this.border[k];
        if (bd > 0) { const m = 1 - 0.75 * bd; r *= m; g *= m; b *= m; }
      } else {
        let v = 0;
        for (let q = 0; q < 4; q++) { const rr = this.vReg[k * 4 + q]; if (rr >= 0) v += vals[rr] * this.vW[k * 4 + q]; }
        RAMPS[this.lens](v, c);
        const shade = 0.55 + 0.45 * (base[o] + base[o + 1] + base[o + 2]) / 2.0;
        r = r * 0.22 + c.r * 0.78 * Math.min(1.15, shade); g = g * 0.22 + c.g * 0.78 * Math.min(1.15, shade); b = b * 0.22 + c.b * 0.78 * Math.min(1.15, shade);
        const bd = this.border[k];
        if (bd > 0) { const m = 1 - 0.5 * bd; r *= m; g *= m; b *= m; }
      }
      out[o] = r; out[o + 1] = g; out[o + 2] = b;
    }
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
