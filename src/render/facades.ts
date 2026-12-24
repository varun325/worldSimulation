import * as THREE from 'three';
import { hash2, fbm } from './textures';

/** Tile size in world units: one tile = one bay wide and one storey tall. */
export const BAY = 0.3, FLOOR = 0.26, ROOF_TILE = 0.5;
const S = 256;

/** Layer indices into the facade texture arrays. */
export const L = {
  brick: 0, plaster: 1, limestone: 2, panel: 3, glass: 4, darkGlass: 5, timber: 6, metal: 7,
  clay: 8, slate: 9, flatRoof: 10, paving: 11, corrugated: 12, medical: 13, stone: 14, asphalt: 15,
  skylight: 16, furrow: 17, lawn: 18, plain: 19, awning: 20, bronzeGlass: 21,
} as const;
export const LAYER_COUNT = 22;

type Cx = CanvasRenderingContext2D;
interface Painter { rough: number; grain: number; paint: (a: Cx, m: Cx, h: Cx) => void }
const rc = (c: Cx, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const grey = (v: number) => `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`;

function bricks(a: Cx, h: Cx, base: [number, number, number], mortar: string, seed: number, rows = 12, cols = 4) {
  rc(a, 0, 0, S, S, mortar); rc(h, 0, 0, S, S, grey(0.55));
  const bh = S / rows, bw = S / cols;
  for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) {
    const off = (r % 2) * bw / 2, x = c * bw + off, k = hash2(r, ((c % cols) + cols) % cols, seed), v = 0.82 + k * 0.3;
    rc(a, x + 2, r * bh + 2, bw - 4, bh - 4, `rgb(${Math.round(base[0] * v)},${Math.round(base[1] * v)},${Math.round(base[2] * v)})`);
    rc(h, x + 2, r * bh + 2, bw - 4, bh - 4, grey(0.78 + k * 0.1));
  }
}
function block(a: Cx, h: Cx, col: string, line: string, rows: number, seed: number) {
  rc(a, 0, 0, S, S, col); rc(h, 0, 0, S, S, grey(0.8));
  const bh = S / rows;
  for (let r = 0; r < rows; r++) {
    rc(a, 0, r * bh, S, 2, line); rc(h, 0, r * bh, S, 2, grey(0.5));
    const cuts = 2 + Math.floor(hash2(r, 3, seed) * 2);
    for (let i = 0; i < cuts; i++) { const x = ((i + hash2(r, i, seed + 1) * 0.5) / cuts) * S; rc(a, x, r * bh, 2, bh, line); rc(h, x, r * bh, 2, bh, grey(0.5)); }
  }
}
const glassPane = (a: Cx, m: Cx, h: Cx, x: number, y: number, w: number, hh: number, tint: [string, string]) => {
  const g = a.createLinearGradient(x, y, x + w, y + hh); g.addColorStop(0, tint[0]); g.addColorStop(1, tint[1]); a.fillStyle = g; a.fillRect(x, y, w, hh);
  rc(m, x, y, w, hh, '#fff'); rc(h, x, y, w, hh, grey(0.18));
};
const frame = (a: Cx, h: Cx, x: number, y: number, w: number, hh: number, t: number, col: string) => {
  for (const [rx, ry, rw, rh] of [[x - t, y - t, w + 2 * t, t], [x - t, y + hh, w + 2 * t, t], [x - t, y, t, hh], [x + w, y, t, hh]]) { rc(a, rx, ry, rw, rh, col); rc(h, rx, ry, rw, rh, grey(0.7)); }
};

const PAINTERS: Painter[] = [];
PAINTERS[L.brick] = { rough: 0.88, grain: 0.07, paint: (a, m, h) => {
  bricks(a, h, [150, 78, 58], '#b9aa98', 1);
  glassPane(a, m, h, 88, 66, 80, 120, ['#27384a', '#4d6279']); rc(a, 126, 66, 4, 120, '#e9e6de'); rc(a, 88, 118, 80, 4, '#e9e6de');
  frame(a, h, 88, 66, 80, 120, 8, '#e9e6de'); rc(a, 76, 192, 104, 12, '#cfc7b8'); rc(h, 76, 192, 104, 12, grey(0.95)); rc(a, 78, 54, 100, 8, '#b7ac9b'); rc(h, 78, 54, 100, 8, grey(0.9));
} };
PAINTERS[L.plaster] = { rough: 0.9, grain: 0.06, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#e8dfca'); rc(h, 0, 0, S, S, grey(0.8));
  glassPane(a, m, h, 92, 72, 72, 112, ['#2d3b48', '#556a7a']); rc(a, 126, 72, 4, 112, '#f2eee4');
  frame(a, h, 92, 72, 72, 112, 7, '#f2eee4'); rc(a, 52, 72, 34, 112, '#5b7a4a'); rc(a, 170, 72, 34, 112, '#5b7a4a'); rc(h, 52, 72, 34, 112, grey(0.85)); rc(h, 170, 72, 34, 112, grey(0.85));
  for (let i = 0; i < 7; i++) { rc(a, 56, 78 + i * 15, 26, 3, '#4a6a3a'); rc(a, 174, 78 + i * 15, 26, 3, '#4a6a3a'); }
  rc(a, 84, 190, 88, 10, '#d3c9b0'); rc(h, 84, 190, 88, 10, grey(0.95));
} };
PAINTERS[L.limestone] = { rough: 0.8, grain: 0.05, paint: (a, m, h) => {
  block(a, h, '#d9d1bd', '#b3a98f', 6, 5);
  rc(a, 0, 0, 22, S, '#cfc6ad'); rc(a, S - 22, 0, 22, S, '#cfc6ad'); rc(h, 0, 0, 22, S, grey(0.95)); rc(h, S - 22, 0, 22, S, grey(0.95));
  glassPane(a, m, h, 82, 52, 92, 150, ['#1d2833', '#42566a']); rc(a, 126, 52, 4, 150, '#2b2b2b'); rc(a, 82, 110, 92, 4, '#2b2b2b');
  frame(a, h, 82, 52, 92, 150, 6, '#3a3630'); rc(a, 74, 36, 108, 10, '#bdb298'); rc(h, 74, 36, 108, 10, grey(0.95)); rc(a, 22, 214, 212, 12, '#bdb298'); rc(h, 22, 214, 212, 12, grey(0.9));
} };
PAINTERS[L.panel] = { rough: 0.9, grain: 0.08, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#a9aaa6'); rc(h, 0, 0, S, S, grey(0.8));
  rc(a, 0, 0, 3, S, '#7c7d7a'); rc(a, 0, 0, S, 3, '#7c7d7a'); rc(h, 0, 0, 3, S, grey(0.45)); rc(h, 0, 0, S, 3, grey(0.45));
  glassPane(a, m, h, 20, 84, 216, 84, ['#2e3d4a', '#5d7183']);
  for (const x of [92, 164]) rc(a, x, 84, 4, 84, '#c8c9c7');
  frame(a, h, 20, 84, 216, 84, 6, '#c8c9c7'); rc(a, 20, 176, 216, 30, '#8f918d'); rc(h, 20, 176, 216, 30, grey(0.7));
} };
PAINTERS[L.glass] = { rough: 0.2, grain: 0.02, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#2c3a45'); rc(m, 0, 0, S, S, '#000'); rc(h, 0, 0, S, S, grey(0.7));
  glassPane(a, m, h, 6, 6, S - 12, 158, ['#5b8296', '#9fc2d2']);
  rc(a, 126, 6, 4, 158, '#b8c0c6'); rc(h, 126, 6, 4, 158, grey(0.85));
  rc(a, 6, 170, S - 12, 80, '#3d4650'); rc(h, 6, 170, S - 12, 80, grey(0.75)); rc(a, 6, 164, S - 12, 6, '#c3c9ce');
} };
PAINTERS[L.darkGlass] = { rough: 0.18, grain: 0.02, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#15191f'); rc(m, 0, 0, S, S, '#000'); rc(h, 0, 0, S, S, grey(0.7));
  glassPane(a, m, h, 5, 5, S - 10, 168, ['#1c2a38', '#3b5368']);
  for (const x of [64, 128, 192]) { rc(a, x - 2, 5, 4, 168, '#8a7a4c'); rc(h, x - 2, 5, 4, 168, grey(0.85)); }
  rc(a, 5, 178, S - 10, 73, '#262b33'); rc(h, 5, 178, S - 10, 73, grey(0.75));
} };
PAINTERS[L.timber] = { rough: 0.92, grain: 0.1, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#d9cfb4'); rc(h, 0, 0, S, S, grey(0.7));
  const beam = '#3e2b1c'; for (const [x, y, w, hh] of [[0, 0, 16, S], [S - 16, 0, 16, S], [0, 0, S, 16], [0, S - 16, S, 16], [0, 118, S, 14]]) { rc(a, x, y, w, hh, beam); rc(h, x, y, w, hh, grey(0.95)); }
  a.strokeStyle = beam; a.lineWidth = 12; h.strokeStyle = grey(0.95); h.lineWidth = 12;
  for (const c of [a, h]) { c.beginPath(); c.moveTo(16, 16); c.lineTo(100, 118); c.moveTo(S - 16, 16); c.lineTo(S - 100, 118); c.stroke(); }
  glassPane(a, m, h, 96, 150, 64, 74, ['#33404a', '#5e6e7a']); for (const [x, y, w, hh] of [[154, 150, 6, 74], [96, 184, 64, 6]]) rc(a, x, y, w, hh, beam);
  frame(a, h, 96, 150, 64, 74, 6, beam);
} };
PAINTERS[L.metal] = { rough: 0.55, grain: 0.04, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#b7bcc1'); rc(h, 0, 0, S, S, grey(0.7));
  for (let i = 0; i < 16; i++) { rc(a, i * 16, 0, 5, S, '#9aa0a6'); rc(h, i * 16, 0, 5, S, grey(0.35)); rc(a, i * 16 + 9, 0, 3, S, '#cfd3d6'); rc(h, i * 16 + 9, 0, 3, S, grey(0.95)); }
  glassPane(a, m, h, 20, 20, 216, 38, ['#5d7889', '#8fa9b8']); frame(a, h, 20, 20, 216, 38, 5, '#6b7077');
} };
PAINTERS[L.clay] = { rough: 0.8, grain: 0.09, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#9a4a2c'); rc(h, 0, 0, S, S, grey(0.5));
  const rows = 9, bh = S / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < 8; c++) {
    const x = c * 32 + (r % 2) * 16, k = hash2(r, c, 71);
    rc(a, x + 1, r * bh, 30, bh - 3, `rgb(${Math.round(150 + k * 45)},${Math.round(72 + k * 20)},${Math.round(44 + k * 14)})`); rc(h, x + 1, r * bh, 30, bh - 3, grey(0.7 + k * 0.2));
  }
} };
PAINTERS[L.slate] = { rough: 0.6, grain: 0.06, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#3c4249'); rc(h, 0, 0, S, S, grey(0.5));
  const rows = 12, bh = S / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < 6; c++) { const x = c * 43 + (r % 2) * 21, k = hash2(r, c, 81); rc(a, x + 1, r * bh, 41, bh - 2, `rgb(${Math.round(52 + k * 22)},${Math.round(58 + k * 22)},${Math.round(66 + k * 24)})`); rc(h, x + 1, r * bh, 41, bh - 2, grey(0.7 + k * 0.15)); }
} };
PAINTERS[L.flatRoof] = { rough: 0.95, grain: 0.14, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#6a6e72'); rc(h, 0, 0, S, S, grey(0.6));
  for (let i = 0; i < 700; i++) { const x = hash2(i, 1, 91) * S, y = hash2(i, 2, 91) * S, k = 0.5 + hash2(i, 3, 91) * 0.5; rc(a, x, y, 3, 3, grey(0.32 + k * 0.3)); rc(h, x, y, 3, 3, grey(0.5 + k * 0.4)); }
} };
PAINTERS[L.paving] = { rough: 0.9, grain: 0.08, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#b9b6ae'); rc(h, 0, 0, S, S, grey(0.8));
  for (let i = 0; i <= 4; i++) { rc(a, i * 64 - 1, 0, 3, S, '#8e8b84'); rc(a, 0, i * 64 - 1, S, 3, '#8e8b84'); rc(h, i * 64 - 1, 0, 3, S, grey(0.45)); rc(h, 0, i * 64 - 1, S, 3, grey(0.45)); }
} };
PAINTERS[L.corrugated] = { rough: 0.5, grain: 0.05, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#aeb3b6'); rc(h, 0, 0, S, S, grey(0.7));
  for (let i = 0; i < 16; i++) { rc(a, i * 16, 0, 8, S, '#c5c9cc'); rc(a, i * 16 + 8, 0, 8, S, '#8d9296'); rc(h, i * 16, 0, 8, S, grey(0.95)); rc(h, i * 16 + 8, 0, 8, S, grey(0.3)); }
} };
PAINTERS[L.medical] = { rough: 0.6, grain: 0.04, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#eef0f1'); rc(h, 0, 0, S, S, grey(0.8));
  glassPane(a, m, h, 14, 64, 228, 96, ['#6a97b3', '#a6c9dc']); for (const x of [70, 128, 186]) { rc(a, x - 2, 64, 4, 96, '#f6f7f8'); }
  frame(a, h, 14, 64, 228, 96, 6, '#f6f7f8'); rc(a, 0, 200, S, 12, '#c2cbd2'); rc(h, 0, 200, S, 12, grey(0.9));
} };
PAINTERS[L.stone] = { rough: 0.95, grain: 0.16, paint: (a, m, h) => {
  block(a, h, '#8b8577', '#5f5a50', 5, 9);
  for (let i = 0; i < 300; i++) { const x = hash2(i, 5, 99) * S, y = hash2(i, 6, 99) * S; rc(a, x, y, 5, 5, grey(0.3 + hash2(i, 7, 99) * 0.4)); }
} };
PAINTERS[L.asphalt] = { rough: 0.92, grain: 0.18, paint: (a, m, h) => { rc(a, 0, 0, S, S, '#3c3f43'); rc(h, 0, 0, S, S, grey(0.6)); } };
PAINTERS[L.skylight] = { rough: 0.12, grain: 0.02, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#a4bccb'); rc(m, 0, 0, S, S, '#fff'); rc(h, 0, 0, S, S, grey(0.2));
  for (const [x, y, w, hh] of [[0, 0, S, 8], [0, 0, 8, S], [0, 124, S, 8], [124, 0, 8, S]]) { rc(a, x, y, w, hh, '#5a6269'); rc(m, x, y, w, hh, '#000'); rc(h, x, y, w, hh, grey(0.9)); }
} };
PAINTERS[L.furrow] = { rough: 0.95, grain: 0.1, paint: (a, m, h) => {
  for (let i = 0; i < 16; i++) { rc(a, 0, i * 16, S, 8, '#7a5a34'); rc(a, 0, i * 16 + 8, S, 8, i % 3 ? '#6f8a3a' : '#8a9a42'); rc(h, 0, i * 16, S, 8, grey(0.3)); rc(h, 0, i * 16 + 8, S, 8, grey(0.9)); }
} };
PAINTERS[L.lawn] = { rough: 0.95, grain: 0.18, paint: (a, m, h) => { rc(a, 0, 0, S, S, '#5d8a3a'); rc(h, 0, 0, S, S, grey(0.6)); } };
PAINTERS[L.plain] = { rough: 0.6, grain: 0, paint: (a, m, h) => { rc(a, 0, 0, S, S, '#ffffff'); rc(h, 0, 0, S, S, grey(0.7)); } };
PAINTERS[L.awning] = { rough: 0.85, grain: 0.06, paint: (a, m, h) => {
  for (let i = 0; i < 8; i++) { rc(a, i * 32, 0, 32, S, i % 2 ? '#e9e2d0' : '#a8372c'); rc(h, i * 32, 0, 32, S, grey(0.7)); }
} };
PAINTERS[L.bronzeGlass] = { rough: 0.2, grain: 0.02, paint: (a, m, h) => {
  rc(a, 0, 0, S, S, '#3b2f22'); rc(m, 0, 0, S, S, '#000'); rc(h, 0, 0, S, S, grey(0.7));
  glassPane(a, m, h, 8, 8, S - 16, 170, ['#6b5a45', '#a38b6a']); rc(a, 126, 8, 4, 170, '#2a2118');
  rc(a, 8, 184, S - 16, 64, '#4a3b2a');
} };

export interface FacadeSet { albedo: THREE.DataArrayTexture; nrm: THREE.DataArrayTexture }

/** Paints every tile to canvases, then bakes two texture arrays: albedo (+glass mask in A) and material (rough, AO, height). */
export function makeFacades(): FacadeSet {
  const cv = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const ca = cv(), cm = cv(), ch = cv(), a = ca.getContext('2d', { willReadFrequently: true })!, m = cm.getContext('2d', { willReadFrequently: true })!, h = ch.getContext('2d', { willReadFrequently: true })!;
  const alb = new Uint8Array(S * S * 4 * LAYER_COUNT), nrm = new Uint8Array(S * S * 4 * LAYER_COUNT);
  for (let li = 0; li < LAYER_COUNT; li++) {
    const p = PAINTERS[li]; rc(a, 0, 0, S, S, '#000'); rc(m, 0, 0, S, S, '#000'); rc(h, 0, 0, S, S, '#808080'); p.paint(a, m, h);
    const A = a.getImageData(0, 0, S, S).data, Mk = m.getImageData(0, 0, S, S).data, H = h.getImageData(0, 0, S, S).data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const src = ((S - 1 - y) * S + x) * 4, dst = li * S * S * 4 + (y * S + x) * 4;   // flip: row 0 = ground side
      const g = 1 + (hash2(x, y, li + 5) - 0.5) * 2 * p.grain, glass = Mk[src] / 255, hh = H[src] / 255;
      alb[dst] = Math.min(255, A[src] * g); alb[dst + 1] = Math.min(255, A[src + 1] * g); alb[dst + 2] = Math.min(255, A[src + 2] * g); alb[dst + 3] = Mk[src];
      nrm[dst] = Math.round((p.rough * (1 - glass) + 0.06 * glass) * 255); nrm[dst + 1] = Math.round((0.55 + 0.45 * hh) * 255); nrm[dst + 2] = H[src]; nrm[dst + 3] = 255;
    }
  }
  const mk = (data: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(data, S, S, LAYER_COUNT);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.format = THREE.RGBAFormat; t.needsUpdate = true; return t;
  };
  void fbm;
  return { albedo: mk(alb, true), nrm: mk(nrm, false) };
}
