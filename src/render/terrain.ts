import * as THREE from 'three';
import { CB, MAX_H, N, WS, heightAt, type World } from '../sim/world/worldgen';
import { makeTerrainTextures } from './textures';
import { Water, edgeDrop } from './water';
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
  waterFx: Water;
  private uLens = { value: 0 };
  private fineColors!: Float32Array; private fI0!: Int32Array; private fT!: Float32Array; private M = 0;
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
    // Render mesh is subdivided SUB times per cell and displaced by the bicubic height so hills read as smooth land.
    const SUB = 3, M = (N - 1) * SUB + 1; this.M = M;
    const fine = new THREE.PlaneGeometry(WS, WS, M - 1, M - 1); fine.rotateX(-Math.PI / 2);
    const pos = fine.attributes.position as THREE.BufferAttribute;
    this.fI0 = new Int32Array(M * M * 2); this.fT = new Float32Array(M * M * 2);
    const splat = new Float32Array(M * M * 4), snowA = new Float32Array(M * M);
    // per-cell splat weights: grass, forest floor, rock, sand
    const cw = new Float32Array(N * N * 4);
    for (let k = 0; k < N * N; k++) {
      const b = world.cellBiome[k]; const o = k * 4;
      if (b === CB.plains) { cw[o] = 1; } else if (b === CB.forest) { cw[o + 1] = 1; } else if (b === CB.hills) { cw[o] = 0.55; cw[o + 2] = 0.45; }
      else if (b === CB.mountain || b === CB.snow) { cw[o + 2] = 1; } else { cw[o + 3] = 1; }
    }
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const k = j * M + i, fx = i / SUB, fz = j / SUB, ci = Math.min(N - 2, Math.floor(fx)), cj = Math.min(N - 2, Math.floor(fz)), tx = fx - ci, tz = fz - cj;
      this.fI0[k * 2] = ci; this.fI0[k * 2 + 1] = cj; this.fT[k * 2] = tx; this.fT[k * 2 + 1] = tz;
      const x = -WS / 2 + (i / (M - 1)) * WS, z = -WS / 2 + (j / (M - 1)) * WS;
      const h = heightAt(world, x, z) + edgeDrop(x, z); pos.setY(k, h);
      for (let q = 0; q < 4; q++) {
        const a = cw[(cj * N + ci) * 4 + q], b = cw[(cj * N + ci + 1) * 4 + q], c = cw[((cj + 1) * N + ci) * 4 + q], d = cw[((cj + 1) * N + ci + 1) * 4 + q];
        splat[k * 4 + q] = lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
      }
      const alt = h / MAX_H; const sn = THREE.MathUtils.smoothstep(alt, 0.58, 0.8);
      snowA[k] = Math.max(sn, world.cellBiome[cj * N + ci] === CB.snow ? 0.9 : 0);
      if (h < 0.35) { splat[k * 4 + 3] += 1.2; }    // wet beach band and sea bed
    }
    fine.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4)); fine.setAttribute('aSnow', new THREE.BufferAttribute(snowA, 1));
    fine.computeVertexNormals();
    this.geo = fine;
    this.base = new Float32Array(N * N * 3);
    this.colors = new Float32Array(N * N * 3);
    this.base.fill(1); this.colors.fill(1);
    this.fineColors = new Float32Array(M * M * 3).fill(1);
    fine.setAttribute('color', new THREE.BufferAttribute(this.fineColors, 3));
    const tex = makeTerrainTextures(512);
    const dummyBump = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); dummyBump.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, bumpMap: dummyBump, bumpScale: 1 });
    const U = this.uLens;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uLens = U; sh.uniforms.tGrass = { value: tex.grass }; sh.uniforms.tForest = { value: tex.forest }; sh.uniforms.tRock = { value: tex.rock }; sh.uniforms.tSand = { value: tex.sand }; sh.uniforms.tSnow = { value: tex.snow };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSplat; attribute float aSnow; varying vec4 vSplat; varying float vSnow; varying vec3 vWPos; varying vec3 vWN; varying float vElev;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat; vSnow = aSnow; vWPos = position; vWN = normal; vElev = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vSplat; varying float vSnow; varying vec3 vWPos; varying vec3 vWN; varying float vElev;
        uniform float uLens; uniform sampler2D tGrass, tForest, tRock, tSand, tSnow;
        vec4 s2(sampler2D t, vec2 uv){ return 0.6 * texture2D(t, uv) + 0.4 * texture2D(t, uv * 0.187 + vec2(0.37, 0.11)); }
        vec4 tp(sampler2D t, vec3 p, vec3 n, float s){ vec3 b = pow(abs(n), vec3(4.0)); b /= (b.x + b.y + b.z); return texture2D(t, p.zy * s) * b.x + texture2D(t, p.xz * s) * b.y + texture2D(t, p.xy * s) * b.z; }
        float gDetail = 0.5;`)
        .replace('#include <color_fragment>', `
          vec3 N0 = normalize(vWN); float slope = 1.0 - clamp(N0.y, 0.0, 1.0);
          float wsn = vSnow * (1.0 - smoothstep(0.42, 0.7, slope));
          float wr = clamp(vSplat.z + smoothstep(0.26, 0.5, slope), 0.0, 1.0) * (1.0 - wsn);
          float wg = vSplat.x * (1.0 - wr) * (1.0 - wsn), wf = vSplat.y * (1.0 - wr) * (1.0 - wsn), ws = vSplat.w * (1.0 - wr) * (1.0 - wsn);
          float tot = max(wg + wf + wr + ws + wsn, 1e-3);
          vec4 texC = (s2(tGrass, vWPos.xz * 0.33) * wg + s2(tForest, vWPos.xz * 0.3) * wf + tp(tRock, vWPos, N0, 0.16) * wr + s2(tSand, vWPos.xz * 0.28) * ws + s2(tSnow, vWPos.xz * 0.25) * wsn) / tot;
          gDetail = texC.a;
          float shade = dot(texC.rgb, vec3(0.299, 0.587, 0.114));
          vec3 realC = texC.rgb * vColor.rgb;
          vec3 lensC = vColor.rgb * (0.45 + 1.3 * shade);
          diffuseColor.rgb *= mix(realC, lensC, uLens);
          if (vElev > 0.15 && uLens < 0.5) {
            float w = max(fwidth(vElev), 1e-4);
            float major = 1.0 - clamp(abs(fract(vElev / 3.0 - 0.5) - 0.5) * 3.0 / (w * 1.4), 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.9, 0.85), clamp(major * 0.06, 0.0, 0.08) * clamp(w * 30.0, 0.0, 1.0));
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(gDetail), dFdy(gDetail)) * 0.55, faceDirection);`);
    };
    this.mesh = new THREE.Mesh(fine, mat);
    this.mesh.receiveShadow = true;
    this.waterFx = new Water(world);
    this.water = this.waterFx.mesh;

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
    const out = this.colors, c = this.tmp;
    const vals = s.regions.map((r) => (this.lens === 'political' ? 0 : this.regionValue(s, r, this.lens)));
    this.uLens.value = this.lens === 'political' ? 0 : 1;
    const norm = new THREE.Color();
    for (let k = 0; k < N * N; k++) {
      const o = k * 3, own = this.vOwn[k];
      if (own < 0) { out[o] = out[o + 1] = out[o + 2] = this.lens === 'political' ? 1 : 0.35; continue; }
      let r = 1, g = 1, b = 1;
      if (this.lens === 'political') {
        const nation = s.regions[own].nation;
        norm.copy(nationColors[nation]); const mx = Math.max(norm.r, norm.g, norm.b, 1e-3); norm.multiplyScalar(1 / mx);
        const a = nation === this.selectedNation ? 0.28 : 0.13;
        r = 1 + (norm.r - 1) * a; g = 1 + (norm.g - 1) * a; b = 1 + (norm.b - 1) * a;
        const bd = this.border[k]; if (bd > 0) { const m = 1 - 0.55 * bd; r *= m; g *= m; b *= m; }
      } else {
        let v = 0;
        for (let q = 0; q < 4; q++) { const rr = this.vReg[k * 4 + q]; if (rr >= 0) v += vals[rr] * this.vW[k * 4 + q]; }
        RAMPS[this.lens](v, c); r = c.r; g = c.g; b = c.b;
        const bd = this.border[k]; if (bd > 0) { const m = 1 - 0.5 * bd; r *= m; g *= m; b *= m; }
      }
      out[o] = r; out[o + 1] = g; out[o + 2] = b;
    }
    // upsample coarse colours onto the fine render mesh
    const M = this.M, fc = this.fineColors;
    for (let k = 0; k < M * M; k++) {
      const ci = this.fI0[k * 2], cj = this.fI0[k * 2 + 1], tx = this.fT[k * 2], tz = this.fT[k * 2 + 1];
      const i00 = (cj * N + ci) * 3, i10 = i00 + 3, i01 = ((cj + 1) * N + ci) * 3, i11 = i01 + 3, o = k * 3;
      for (let q = 0; q < 3; q++) {
        const a = out[i00 + q], b = out[i10 + q], cc = out[i01 + q], d = out[i11 + q];
        fc[o + q] = (a + (b - a) * tx) * (1 - tz) + (cc + (d - cc) * tx) * tz;
      }
    }
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
