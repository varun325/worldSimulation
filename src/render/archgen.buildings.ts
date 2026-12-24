import * as THREE from 'three';
import { B } from './archgen';
import { L, FLOOR } from './facades';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const fl = (n: number) => n * FLOOR;
const STONE = '#8a8272', BRASS = '#D4AF37', DARK = '#2c3036', WHITE = '#eceff1', STEEL = '#aab0b6';

/** Flat roof edge: four slim parapets. */
function parapet(b: B, cx: number, y: number, cz: number, w: number, d: number, color = '#bdb7ab') {
  const t = 0.025, h = 0.06;
  b.solid(cx, y, cz + d / 2 - t / 2, w, h, t, color); b.solid(cx, y, cz - d / 2 + t / 2, w, h, t, color);
  b.solid(cx + w / 2 - t / 2, y, cz, t, h, d - 2 * t, color); b.solid(cx - w / 2 + t / 2, y, cz, t, h, d - 2 * t, color);
}
/** Slim balcony slab rows on the +z face. */
function balconies(b: B, cx: number, cz: number, w: number, d: number, floors: number, every = 2) {
  for (let i = 1; i < floors; i += every) { b.solid(cx, i * FLOOR - 0.012, cz + d / 2 + 0.035, w * 0.9, 0.024, 0.07, '#9a9c98'); b.solid(cx, i * FLOOR + 0.012, cz + d / 2 + 0.07, w * 0.9, 0.07, 0.01, '#6f7378'); }
}
function rooftop(b: B, cx: number, y: number, cz: number, w: number, d: number, seed: number) {
  b.box(cx + w * 0.22, y, cz - d * 0.18, w * 0.3, 0.16, d * 0.3, L.panel, L.flatRoof);
  b.cyl(cx - w * 0.25, y, cz + d * 0.15, 0.07, 0.07, 0.14, L.metal, undefined, 10); b.cone(cx - w * 0.25, y + 0.14, cz + d * 0.15, 0.08, 0.05, L.metal, '#7d8187', 10);
  b.solid(cx - w * 0.1, y, cz - d * 0.25, 0.16, 0.07, 0.1, '#9ea3a8');
  if (seed % 2) { b.solid(cx + w * 0.3, y, cz + d * 0.25, 0.012, 0.3, 0.012, '#555a60'); }
}

export const GENERATORS: Record<string, () => B> = {
  cottage: () => { const b = new B();
    b.box(0, 0, 0, 0.8, 0.34, 0.6, L.timber, L.flatRoof); b.gable(0, 0.34, 0, 0.8, 0.6, 0.28, L.clay, L.timber, 0.06);
    b.box(-0.52, 0, 0.12, 0.3, 0.22, 0.3, L.timber, L.flatRoof); b.gable(-0.52, 0.22, 0.12, 0.3, 0.3, 0.12, L.clay, L.timber, 0.04, true);
    b.box(0.22, 0.34, -0.08, 0.09, 0.34, 0.09, L.stone, L.stone); b.solid(0.22, 0.68, -0.08, 0.12, 0.03, 0.12, '#5b564e');
    b.solid(0.1, 0, 0.31, 0.12, 0.2, 0.02, '#4a3321'); return b; },
  tenement: () => { const b = new B(); const h = fl(4);
    b.box(0, 0, 0, 0.9, h, 0.8, L.brick, L.flatRoof, '#ffffff'); b.solid(0, h, 0, 0.96, 0.045, 0.86, '#cfc6b6'); parapet(b, 0, h + 0.045, 0, 0.96, 0.86);
    b.box(-0.2, h + 0.045, 0.1, 0.09, 0.2, 0.09, L.brick, L.brick); b.box(0.22, h + 0.045, -0.15, 0.09, 0.2, 0.09, L.brick, L.brick);
    b.solid(0, 0, 0.405, 0.96, 0.02, 0.02, '#b6ab98'); balconies(b, 0, 0, 0.5, 0.8, 4, 2);
    b.geometryFloors = 4; return b; },
  midrise: () => { const b = new B(); const h = fl(8);
    b.box(0, 0, 0, 0.95, h, 0.7, L.panel, L.flatRoof); b.solid(0, h, 0, 1.0, 0.04, 0.75, '#8d8f8b'); parapet(b, 0, h + 0.04, 0, 1.0, 0.75, '#9a9c98');
    balconies(b, 0, 0, 0.95, 0.7, 8, 2); rooftop(b, 0, h + 0.04, 0, 0.95, 0.7, 1); b.geometryFloors = 8; return b; },
  tower: () => { const b = new B();
    b.box(0, 0, 0, 0.9, fl(6), 0.9, L.glass, L.flatRoof); b.box(0, fl(6), 0, 0.72, fl(5), 0.72, L.glass, L.flatRoof); b.box(0, fl(11), 0, 0.54, fl(4), 0.54, L.glass, L.flatRoof);
    b.solid(0, fl(15), 0, 0.4, 0.14, 0.4, '#3a4048'); b.spire(0, fl(15) + 0.14, 0, 0.035, 0.55, '#cfd3d6');
    b.solid(0, 0, 0, 0.96, 0.05, 0.96, '#6c7177'); b.geometryFloors = 15; return b; },
  villa: () => { const b = new B();
    b.box(-0.05, 0, 0, 0.9, 0.4, 0.6, L.plaster, L.flatRoof); b.hip(-0.05, 0.4, 0, 0.9, 0.6, 0.26, L.clay, 0.06);
    b.box(0.52, 0, 0.02, 0.36, 0.3, 0.46, L.plaster, L.flatRoof); b.gable(0.52, 0.3, 0.02, 0.36, 0.46, 0.18, L.clay, L.plaster, 0.04, true);
    for (const x of [-0.3, -0.05, 0.2]) b.cyl(x, 0, 0.36, 0.022, 0.026, 0.36, L.plain, '#f1ede4', 8);
    b.solid(-0.05, 0.36, 0.36, 0.62, 0.03, 0.14, '#e6e0d2'); b.solid(-0.05, 0, 0.34, 0.66, 0.03, 0.2, '#cfc8b6');
    b.box(-0.3, 0.4, -0.1, 0.08, 0.3, 0.08, L.stone, L.stone); return b; },
  stall: () => { const b = new B();
    for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) b.solid(x, 0, z, 0.04, 0.52, 0.04, '#6b4d30');
    b.box(0, 0, 0, 0.55, 0.22, 0.4, L.timber, L.flatRoof);
    b.quad(V(-0.38, 0.5, 0.38), V(0.38, 0.5, 0.38), V(0.38, 0.62, -0.38), V(-0.38, 0.62, -0.38), [0, 0], [1, 0], [1, 1], [0, 1], { layer: L.awning });
    b.quad(V(-0.38, 0.62, -0.38), V(0.38, 0.62, -0.38), V(0.38, 0.5, 0.38), V(-0.38, 0.5, 0.38), [0, 0], [1, 0], [1, 1], [0, 1], { layer: L.awning });
    for (const x of [-0.12, 0.1]) b.solid(x, 0.22, 0.05, 0.1, 0.07, 0.1, x < 0 ? '#c9a03a' : '#8e3b2e'); return b; },
  shop: () => { const b = new B(); const h = fl(2);
    b.box(0, 0, 0, 1.0, h, 0.5, L.brick, L.flatRoof, '#e8d6c6'); parapet(b, 0, h, 0, 1.0, 0.5);
    b.quad(V(-0.5, 0.26, 0.25), V(0.5, 0.26, 0.25), V(0.5, 0.2, 0.42), V(-0.5, 0.2, 0.42), [0, 0], [3, 0], [3, 0.3], [0, 0.3], { layer: L.awning });
    b.solid(0, 0.3, 0.255, 1.0, 0.07, 0.02, BRASS); b.solid(0, 0, 0.255, 0.9, 0.17, 0.01, '#1f2a33'); b.geometryFloors = 2; return b; },
  mall: () => { const b = new B();
    b.box(0, 0, 0, 1.8, fl(2), 1.3, L.panel, L.flatRoof, '#d9d6cf'); b.gable(0, fl(2), 0, 1.0, 0.8, 0.22, L.skylight, L.glass, 0.02, true);
    b.box(0.2, fl(2), 0, 1.4, 0.0, 0.95, L.panel, L.flatRoof);
    b.solid(0.1, 0.0, 0.7, 1.2, 0.03, 0.2, '#c9c3b6'); b.solid(0.1, 0.3, 0.8, 0.9, 0.03, 0.22, '#444a52');
    for (const x of [-0.25, 0.45]) b.solid(x, 0, 0.86, 0.03, 0.3, 0.03, '#444a52');
    b.box(-0.55, 0, -0.9, 0.7, fl(3), 0.5, L.panel, L.flatRoof, '#c3beb2'); b.solid(0.45, fl(2) + 0.0, -0.55, 0.5, 0.18, 0.015, '#d4af37'); return b; },
  downtown: () => { const b = new B(); let y = 0;
    for (const [w, f] of [[0.95, 6], [0.8, 5], [0.65, 4], [0.5, 3], [0.36, 2]] as [number, number][]) { b.box(0, y, 0, w, fl(f), w, L.limestone, L.flatRoof); b.solid(0, y + fl(f) - 0.01, 0, w + 0.04, 0.03, w + 0.04, '#cfc6ad'); y += fl(f); }
    b.cyl(0, y, 0, 0.1, 0.14, 0.2, L.limestone, undefined, 8); b.spire(0, y + 0.2, 0, 0.05, 0.6, BRASS); b.geometryFloors = 20; return b; },
  farm: () => { const b = new B();
    b.box(0, 0, 0, 1.5, 0.03, 1.1, L.furrow, L.furrow); b.box(0.45, 0.03, 0.0, 0.6, 0.012, 1.0, L.furrow, L.furrow, '#d9c37a');
    b.box(-0.5, 0.03, -0.3, 0.42, 0.24, 0.3, L.plain, L.flatRoof, '#8e3a2c'); b.gable(-0.5, 0.27, -0.3, 0.42, 0.3, 0.14, L.corrugated, L.plain, 0.03, false, '#9aa0a4');
    b.cyl(-0.22, 0.03, -0.38, 0.07, 0.07, 0.44, L.corrugated, undefined, 12); b.dome(-0.22, 0.47, -0.38, 0.07, L.corrugated);
    b.box(-0.05, 0.03, 0.35, 0.28, 0.16, 0.2, L.plaster, L.flatRoof); b.gable(-0.05, 0.19, 0.35, 0.28, 0.2, 0.1, L.clay, L.plaster, 0.03); return b; },
  forestry: () => { const b = new B();
    b.box(0, 0, 0, 0.6, 0.26, 0.4, L.timber, L.flatRoof); b.gable(0, 0.26, 0, 0.6, 0.4, 0.14, L.corrugated, L.timber, 0.04);
    for (let i = 0; i < 6; i++) b.cyl(0.42 + (i % 3) * 0.075, 0, 0.18 + Math.floor(i / 3) * 0.08, 0.034, 0.034, 0.34 + (i % 2) * 0.05, L.plain, '#6e5236', 8);
    b.solid(-0.4, 0, -0.1, 0.22, 0.05, 0.22, '#7a6246'); return b; },
  mine: () => { const b = new B();
    b.cone(0.3, 0, 0.1, 0.55, 0.45, L.stone, undefined, 9);
    for (const x of [-0.34, -0.1]) b.solid(x, 0, -0.2, 0.05, 0.95, 0.05, '#4a4f55');
    b.solid(-0.22, 0.9, -0.2, 0.36, 0.05, 0.07, '#3d4248'); b.cyl(-0.22, 0.78, -0.2, 0.09, 0.09, 0.05, L.plain, '#565c63', 12);
    b.solid(-0.22, 0.2, -0.2, 0.012, 0.7, 0.012, '#2a2d31');
    b.box(-0.22, 0, 0.3, 0.52, 0.28, 0.36, L.panel, L.flatRoof, '#a8aaa6'); return b; },
  oilrig: () => { const b = new B();
    b.box(0, 0.15, 0, 0.9, 0.05, 0.9, L.metal, L.metal); for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) b.solid(x, 0, z, 0.05, 0.2, 0.05, '#555b61');
    b.cone(0, 0.2, 0, 0.26, 1.2, L.metal, '#c8402e', 4); b.solid(0, 1.35, 0, 0.1, 0.08, 0.1, '#444a50');
    b.cyl(0.5, 0.2, 0.28, 0.22, 0.22, 0.3, L.metal, undefined, 12); b.box(-0.35, 0.2, 0.3, 0.3, 0.16, 0.22, L.panel, L.flatRoof); return b; },
  factory: () => { const b = new B();
    b.box(0, 0, 0, 1.3, fl(3), 1.0, L.brick, L.flatRoof, '#b8a89a');
    for (let i = 0; i < 3; i++) { const zt = -0.5 + (i + 1) * 0.333, y0 = fl(3), y1 = y0 + 0.17, x0 = -0.65, x1 = 0.65;
      b.quad(V(x1, y0, zt - 0.333), V(x0, y0, zt - 0.333), V(x0, y1, zt), V(x1, y1, zt), [0, 0], [3, 0], [3, 1], [0, 1], { layer: L.corrugated });
      b.quad(V(x0, y0, zt), V(x1, y0, zt), V(x1, y1, zt), V(x0, y1, zt), [0, 0], [4, 0], [4, 0.6], [0, 0.6], { layer: L.skylight, wall: false }); }
    b.cyl(0.48, 0, 0.32, 0.09, 0.14, 1.75, L.brick, '#b8a89a', 10); b.solid(0.48, 1.75, 0.32, 0.22, 0.04, 0.22, '#3a3d42');
    b.cyl(0.2, 0, 0.4, 0.07, 0.1, 1.35, L.brick, '#b8a89a', 10); b.solid(-0.2, fl(3) + 0.05, 0.0, 0.5, 0.05, 0.05, '#7d8287'); b.geometryFloors = 0; return b; },
  warehouse: () => { const b = new B();
    b.box(0, 0, 0, 1.5, 0.5, 0.8, L.metal, L.flatRoof); b.gable(0, 0.5, 0, 1.5, 0.8, 0.12, L.corrugated, L.metal, 0.04);
    for (const x of [-0.5, 0, 0.5]) { b.solid(x, 0, 0.405, 0.3, 0.3, 0.015, '#4a5058'); b.solid(x, 0.3, 0.405, 0.3, 0.02, 0.03, '#d9a227'); }
    b.solid(0.62, 0, 0.55, 0.3, 0.17, 0.12, '#cdd0d3'); return b; },
  hightech: () => { const b = new B();
    b.box(0, 0, 0, 1.1, fl(2), 0.9, L.panel, L.flatRoof, '#f1f3f4'); b.box(0, fl(2), 0, 1.0, fl(1), 0.8, L.glass, L.flatRoof);
    b.cyl(0.35, fl(3), 0.2, 0.2, 0.04, 0.12, L.plain, '#d7dadc', 14); b.solid(0.35, fl(3) + 0.12, 0.2, 0.015, 0.22, 0.015, '#555'); 
    b.box(-0.3, fl(3), -0.1, 0.4, 0.1, 0.3, L.metal, L.metal); return b; },
  office: () => { const b = new B(); const h = fl(9);
    b.box(0, 0, 0, 1.1, fl(1), 1.1, L.panel, L.flatRoof, '#8e9298'); b.box(0, fl(1), 0, 0.9, h - fl(1), 0.9, L.glass, L.flatRoof);
    b.solid(0, h, 0, 0.96, 0.04, 0.96, '#3a4048'); rooftop(b, 0, h + 0.04, 0, 0.9, 0.9, 2); b.geometryFloors = 9; return b; },
  itCluster: () => { const b = new B();
    b.box(0, 0, 0, 1.3, 0.02, 1.3, L.paving, L.paving);
    b.box(0, 0.02, -0.42, 1.1, fl(3), 0.34, L.glass, L.flatRoof); b.box(0, 0.02, 0.42, 1.1, fl(3), 0.34, L.glass, L.flatRoof); b.box(-0.5, 0.02, 0, 0.3, fl(3), 0.5, L.glass, L.flatRoof);
    b.dome(0.2, 0.02, 0, 0.3, L.skylight); b.cyl(0.2, 0.02, 0, 0.3, 0.3, 0.14, L.glass, undefined, 16); return b; },
  financeTower: () => { const b = new B(); let y = 0;
    for (const [w, f] of [[0.95, 9], [0.8, 7], [0.64, 6], [0.48, 4]] as [number, number][]) { b.box(0, y, 0, w, fl(f), w, L.darkGlass, L.flatRoof); b.solid(0, y + fl(f) - 0.015, 0, w + 0.03, 0.03, w + 0.03, BRASS); y += fl(f); }
    b.solid(0, y, 0, 0.34, 0.2, 0.34, BRASS); b.spire(0, y + 0.2, 0, 0.05, 0.8, BRASS); b.geometryFloors = 26; return b; },
  hospital: () => { const b = new B();
    b.box(0, 0, 0, 1.4, fl(3), 0.45, L.medical, L.flatRoof); b.box(0, 0, 0.1, 0.45, fl(3), 1.2, L.medical, L.flatRoof);
    b.cyl(0.55, fl(3), 0.0, 0.22, 0.22, 0.02, L.plain, '#3a4046', 18); b.solid(0.55, fl(3) + 0.02, 0.0, 0.03, 0.005, 0.18, '#fff'); b.solid(0.55, fl(3) + 0.02, 0.0, 0.03, 0.005, 0.03, '#fff'); b.solid(0.5, fl(3) + 0.02, 0.0, 0.03, 0.005, 0.16, '#fff'); b.solid(0.6, fl(3) + 0.02, 0.0, 0.03, 0.005, 0.16, '#fff');
    b.solid(0, 0.5, 0.715, 0.2, 0.06, 0.012, '#c4302b'); b.solid(0, 0.43, 0.715, 0.06, 0.2, 0.012, '#c4302b'); b.solid(0, 0, 0.74, 0.5, 0.03, 0.18, '#d6dbde'); b.solid(0, 0.24, 0.74, 0.5, 0.02, 0.18, '#aeb4b8'); return b; },
  university: () => { const b = new B();
    b.box(0, 0, -0.55, 1.6, fl(2), 0.3, L.limestone, L.flatRoof); b.gable(0, fl(2), -0.55, 1.6, 0.3, 0.12, L.slate, L.limestone, 0.03);
    b.box(0, 0, 0.55, 1.6, fl(2), 0.3, L.limestone, L.flatRoof); b.gable(0, fl(2), 0.55, 1.6, 0.3, 0.12, L.slate, L.limestone, 0.03);
    b.box(-0.65, 0, 0, 0.3, fl(2), 0.8, L.limestone, L.flatRoof); b.gable(-0.65, fl(2), 0, 0.3, 0.8, 0.12, L.slate, L.limestone, 0.03, true);
    b.box(0.65, 0, 0, 0.3, fl(2), 0.8, L.limestone, L.flatRoof); b.gable(0.65, fl(2), 0, 0.3, 0.8, 0.12, L.slate, L.limestone, 0.03, true);
    b.box(0, fl(2), -0.55, 0.22, fl(2), 0.22, L.limestone, L.flatRoof); b.cone(0, fl(4), -0.55, 0.19, 0.3, L.slate, undefined, 4);
    b.solid(0, fl(3) - 0.04, -0.435, 0.11, 0.11, 0.012, '#f3eedc'); b.spire(0, fl(4) + 0.3, -0.55, 0.01, 0.1, BRASS);
    b.box(0, 0, 0, 0.6, 0.015, 0.7, L.lawn, L.lawn); return b; },
  windmill: () => { const b = new B();
    b.cyl(0, 0, 0, 0.2, 0.3, 0.8, L.stone, '#d8d0bd', 12); b.cone(0, 0.8, 0, 0.26, 0.2, L.clay, undefined, 12);
    const arm = (rot: number) => b.at(0, 0.7, 0.28, 0, () => { b.at(0, 0, 0, 0, () => { void rot; }); });
    void arm;
    b.solid(0, 0.7 - 0.02, 0.27, 0.9, 0.04, 0.02, '#6b4d30'); b.solid(-0.02, 0.7 - 0.45, 0.27, 0.04, 0.9, 0.02, '#6b4d30');
    for (const [x, y, w, h] of [[0.28, 0.7, 0.3, 0.1], [-0.28, 0.58, 0.3, 0.1], [-0.1, 1.0, 0.1, 0.3], [0.1, 0.4, 0.1, 0.3]]) b.solid(x - w / 2, y, 0.275, w, h, 0.01, '#e7dec8');
    b.solid(0, 0, 0.3, 0.1, 0.2, 0.02, '#4a3321'); return b; },
  coalPlant: () => { const b = new B();
    b.box(-0.2, 0, 0, 1.2, 0.5, 0.8, L.metal, L.corrugated, '#b4b8bb');
    for (const z of [-0.2, 0.35]) { const pts = [] as THREE.Vector2[]; for (let i = 0; i <= 12; i++) { const t = i / 12, r = 0.3 + 0.14 * Math.pow(t - 0.55, 2) * 4 + (1 - t) * 0.1; pts.push(new THREE.Vector2(r, t * 1.5)); }
      const g = new THREE.LatheGeometry(pts, 20); g.translate(0.45, 0, z); b.geo(g, { layer: L.paving, wall: true, color: '#d2d0ca' }, 6, 4); }
    for (let i = 0; i < 4; i++) b.cyl(-0.5, 0.5 + i * 0.35, 0.2, 0.08 - i * 0.004, 0.09 - i * 0.004, 0.35, L.plain, i % 2 ? '#e8e8e8' : '#c4302b', 10);
    b.solid(0.05, 0.1, -0.5, 0.6, 0.03, 0.05, '#555a60'); return b; },
  solarWind: () => { const b = new B();
    for (const x of [-0.55, -0.2, 0.15]) for (const z of [-0.4, 0.05]) { b.quad(V(x, 0.12, z + 0.3), V(x + 0.3, 0.12, z + 0.3), V(x + 0.3, 0.26, z), V(x, 0.26, z), [0, 0], [1, 0], [1, 1], [0, 1], { layer: L.plain, color: '#1b3558' }); b.solid(x + 0.14, 0, z + 0.12, 0.02, 0.14, 0.02, '#8a9096'); }
    b.cyl(0.55, 0, 0.4, 0.025, 0.05, 1.3, L.plain, '#eef0f2', 10); b.solid(0.55, 1.3, 0.4, 0.07, 0.06, 0.14, '#dfe2e5');
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5, ex = Math.cos(a) * 0.5, ey = Math.sin(a) * 0.5; b.quad(V(0.55 - 0.015, 1.33, 0.48), V(0.55 + 0.015, 1.33, 0.48), V(0.55 + ex * 0.04 + 0.01, 1.33 + ey, 0.48), V(0.55 + ex * 0.04 - 0.01, 1.33 + ey, 0.48), [0, 0], [1, 0], [1, 1], [0, 1], { layer: L.plain, color: '#f3f5f6' }); }
    return b; },
  park: () => { const b = new B();
    b.cyl(0, 0, 0, 1.0, 1.0, 0.04, L.lawn, undefined, 28, false); b.cyl(-0.15, 0.04, 0.05, 0.24, 0.24, 0.012, L.plain, '#2a6a88', 20, false);
    b.cyl(-0.15, 0.04, 0.05, 0.27, 0.27, 0.02, L.paving, undefined, 20, false);
    const blob = (x: number, z: number, r: number, c: string) => { const g = new THREE.IcosahedronGeometry(r, 1); g.translate(x, 0.04 + r * 1.9, z); b.geo(g, { layer: L.plain, color: c }, 1, 1); b.cyl(x, 0.04, z, 0.02, 0.03, r * 1.6, L.plain, '#5a4630', 6); };
    blob(0.45, 0.25, 0.16, '#4b7a33'); blob(-0.5, -0.1, 0.15, '#5a8a3a'); blob(0.1, -0.45, 0.17, '#3f6b2d'); blob(0.5, -0.35, 0.12, '#6a9440');
    b.solid(0.1, 0.04, 0.3, 0.5, 0.008, 0.08, '#cdbfa0'); return b; },
  station: () => { const b = new B();
    b.box(0, 0, 0, 1.2, 0.1, 1.5, L.paving, L.paving);
    const g = new THREE.CylinderGeometry(0.46, 0.46, 1.5, 16, 1, true, -Math.PI / 2, Math.PI); g.rotateX(Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(0, 0.1, 0); b.geo(g, { layer: L.skylight, wall: false }, 3, 3);
    for (let i = 0; i < 7; i++) { const z = -0.7 + i * 0.233; b.solid(-0.46, 0.1, z, 0.02, 0.01, 0.025, '#4b5158'); }
    for (const x of [-0.3, 0.3]) b.solid(x, 0.1, 0, 0.03, 0.012, 1.5, '#555a60');
    b.box(0.72, 0, 0, 0.4, fl(3), 0.5, L.limestone, L.flatRoof); b.gable(0.72, fl(3), 0, 0.4, 0.5, 0.12, L.slate, L.limestone, 0.03, true); b.solid(0.72, 0.55, 0.255, 0.1, 0.1, 0.012, '#f3eedc'); return b; },
  airport: () => { const b = new B();
    b.box(0, 0, 0.9, 3.6, 0.025, 0.5, L.asphalt, L.asphalt);
    for (let i = 0; i < 12; i++) b.solid(-1.65 + i * 0.3, 0.025, 0.9, 0.16, 0.004, 0.025, '#f1f1ee');
    b.solid(0, 0.025, 0.66, 3.5, 0.004, 0.012, '#f1f1ee'); b.solid(0, 0.025, 1.14, 3.5, 0.004, 0.012, '#f1f1ee');
    b.box(-0.4, 0, 0.3, 1.5, 0.01, 0.4, L.paving, L.paving);
    b.box(-0.4, 0, -0.15, 1.2, fl(1) + 0.02, 0.5, L.panel, L.flatRoof, '#d6d6d2'); b.box(-0.4, 0.28, -0.15, 1.05, 0.14, 0.4, L.glass, L.flatRoof); b.solid(-0.4, 0.28, 0.17, 1.2, 0.025, 0.2, '#3a4048');
    b.cyl(0.5, 0, -0.1, 0.07, 0.09, 0.8, L.plain, '#d7dadc', 10); b.cyl(0.5, 0.8, -0.1, 0.12, 0.09, 0.14, L.glass, undefined, 10); b.cone(0.5, 0.94, -0.1, 0.13, 0.05, L.plain, '#6b7076', 10);
    b.at(0.2, 0.03, 0.95, 0.0, () => { b.cyl(0, 0.03, 0, 0.03, 0.03, 0.32, L.plain, '#e4e7ea', 8); });
    return b; },
  monument: () => { const b = new B();
    b.box(0, 0, 0, 2.0, 0.04, 2.0, L.paving, L.paving);
    b.box(0, 0.04, 0, 0.9, 0.06, 0.9, L.limestone, L.limestone); b.box(0, 0.1, 0, 0.7, 0.06, 0.7, L.limestone, L.limestone); b.box(0, 0.16, 0, 0.5, 0.06, 0.5, L.limestone, L.limestone);
    b.box(0, 0.22, 0, 0.22, 1.8, 0.22, L.limestone, L.limestone); b.cone(0, 2.02, 0, 0.16, 0.26, L.limestone, undefined, 4); b.spire(0, 2.28, 0, 0.03, 0.14, BRASS);
    for (const [x, z] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) { b.cyl(x, 0.04, z, 0.05, 0.06, 0.5, L.limestone, undefined, 10); b.solid(x, 0.54, z, 0.16, 0.04, 0.16, '#cfc6ad'); }
    return b; },
};
