import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GovType } from '../sim/types';

/** Matte, desaturated materials: limestone, slate, concrete, brick, with brass and warm glass as the only accents. */
const C = {
  stone: '#d6cebf', lime: '#e4decd', slate: '#929bab', concrete: '#b6bac2', dark: '#5c6470', brick: '#b0705a', roof: '#80634f', terracotta: '#c77d52',
  glass: '#a9b9c8', brass: '#D4AF37', warm: '#F7D58C', green: '#5f7b52', field: '#8a9150', ochre: '#b79f5c', white: '#eef1f5', rail: '#5a606a', asphalt: '#434951', timber: '#8a7152',
};

type P = THREE.BufferGeometry;
const paint = (g: P, color: string) => {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y + h / 2, z); return paint(g, color);
};
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 10) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y + h / 2, z); return paint(g, color); };
const cone = (r: number, h: number, x: number, y: number, z: number, color: string, seg = 4, ry = Math.PI / 4) => { const g = new THREE.ConeGeometry(r, h, seg); g.rotateY(ry); g.translate(x, y + h / 2, z); return paint(g, color); };
/** Art Deco setbacks: stacked, narrowing blocks plus a spire. */
const stepped = (w: number, h: number, body: string, crown: string, steps = 3) => {
  const parts: P[] = []; let y = 0;
  for (let i = 0; i < steps; i++) { const f = 1 - i * 0.26, hh = h * (i === 0 ? 0.5 : 0.5 / steps * 1.6) * (i === steps - 1 ? 1 : 1); parts.push(box(w * f, hh, w * f, 0, y, 0, i === steps - 1 ? crown : body)); y += hh; }
  parts.push(box(w * 0.08, h * 0.18, w * 0.08, 0, y, 0, crown));
  return parts;
};
const bands = (w: number, d: number, h: number, n: number, color: string) => Array.from({ length: n }, (_, i) => box(w + 0.02, 0.06, d + 0.02, 0, (h / (n + 1)) * (i + 1), 0, color));
const merge = (parts: P[]) => mergeGeometries(parts)!;

export const BUILDERS: Record<string, () => P> = {
  cottage: () => merge([box(0.8, 0.4, 0.6, 0, 0, 0, C.stone), cone(0.62, 0.34, 0, 0.4, 0, C.roof)]),
  tenement: () => merge([box(0.9, 1.1, 0.8, 0, 0, 0, C.stone), box(0.96, 0.06, 0.86, 0, 1.1, 0, C.dark), ...bands(0.9, 0.8, 1.1, 3, C.slate)]),
  midrise: () => merge([box(0.95, 2.0, 0.7, 0, 0, 0, C.concrete), box(1.0, 0.07, 0.75, 0, 2.0, 0, C.dark), ...bands(0.95, 0.7, 2.0, 5, C.slate)]),
  tower: () => merge(stepped(0.9, 4.2, C.glass, C.slate, 3)),
  villa: () => merge([box(0.9, 0.5, 0.6, 0, 0, 0, C.lime), box(0.4, 0.3, 0.5, 0.35, 0.5, 0, C.lime), cone(0.7, 0.32, -0.1, 0.5, 0, C.terracotta), box(1.0, 0.04, 0.7, 0, 0, 0, C.stone)]),
  stall: () => merge([box(0.7, 0.05, 0.7, 0, 0.5, 0, C.brass), box(0.05, 0.5, 0.05, -0.3, 0, -0.3, C.timber), box(0.05, 0.5, 0.05, 0.3, 0, -0.3, C.timber), box(0.05, 0.5, 0.05, -0.3, 0, 0.3, C.timber), box(0.05, 0.5, 0.05, 0.3, 0, 0.3, C.timber), box(0.5, 0.25, 0.4, 0, 0, 0, C.ochre)]),
  shop: () => merge([box(1.0, 0.6, 0.5, 0, 0, 0, C.lime), box(1.04, 0.07, 0.62, 0, 0.45, 0.06, C.brass), box(1.0, 0.04, 0.5, 0, 0.6, 0, C.dark)]),
  mall: () => merge([box(1.8, 0.55, 1.3, 0, 0, 0, C.concrete), box(1.3, 0.22, 0.9, 0, 0.55, 0, C.lime), box(1.0, 0.05, 0.14, 0, 0.77, 0, C.warm), box(0.5, 0.35, 0.3, 0.6, 0.55, 0.4, C.glass)]),
  downtown: () => merge(stepped(0.95, 5.6, C.glass, C.concrete, 4)),
  farm: () => merge([box(1.5, 0.04, 1.1, 0, 0, 0, C.field), box(0.7, 0.03, 1.0, 0.3, 0.04, 0, C.ochre), box(0.4, 0.28, 0.3, -0.5, 0.04, -0.3, C.brick), cone(0.36, 0.2, -0.5, 0.32, -0.3, C.roof)]),
  forestry: () => merge([box(0.6, 0.3, 0.4, 0, 0, 0, C.timber), cone(0.5, 0.4, 0, 0.3, 0, C.roof), cyl(0.07, 0.07, 0.5, 0.5, 0.05, 0.3, C.timber, 6), cyl(0.07, 0.07, 0.5, 0.5, 0.05, 0.45, C.timber, 6)]),
  mine: () => merge([cone(0.7, 0.5, 0.25, 0, 0.2, C.concrete, 7), box(0.08, 0.9, 0.08, -0.3, 0, -0.2, C.dark), box(0.08, 0.9, 0.08, -0.1, 0, -0.2, C.dark), box(0.34, 0.06, 0.1, -0.2, 0.9, -0.2, C.dark), box(0.5, 0.3, 0.4, -0.2, 0, 0.3, C.slate)]),
  oilrig: () => merge([cone(0.28, 1.4, 0, 0, 0, C.dark, 4), box(0.9, 0.06, 0.9, 0, 0.15, 0, C.slate), cyl(0.32, 0.32, 0.4, 0.55, 0, 0.3, C.concrete, 12)]),
  factory: () => merge([box(1.3, 0.6, 1.0, 0, 0, 0, C.brick), box(1.3, 0.12, 0.3, 0, 0.6, -0.25, C.slate), box(1.3, 0.12, 0.3, 0, 0.6, 0.15, C.slate), cyl(0.12, 0.17, 1.7, 0.45, 0.6, 0.3, C.brick, 8), box(1.3, 0.04, 1.0, 0, 0.6, 0, C.dark)]),
  warehouse: () => merge([box(1.5, 0.55, 0.8, 0, 0, 0, C.concrete), box(1.52, 0.05, 0.84, 0, 0.55, 0, C.dark), ...[-0.5, 0, 0.5].map((x) => box(0.28, 0.32, 0.03, x, 0, 0.41, C.slate))]),
  hightech: () => merge([box(1.1, 0.7, 0.9, 0, 0, 0, C.white), box(1.12, 0.12, 0.92, 0, 0.35, 0, C.glass), cyl(0.2, 0.05, 0.12, 0.35, 0.7, 0.2, C.concrete, 10), box(0.04, 0.3, 0.04, 0.35, 0.78, 0.2, C.dark)]),
  office: () => merge([box(0.9, 2.4, 0.9, 0, 0, 0, C.glass), box(0.96, 0.08, 0.96, 0, 2.4, 0, C.slate), ...bands(0.9, 0.9, 2.4, 6, C.slate)]),
  itCluster: () => merge([box(1.1, 0.8, 0.4, 0, 0, -0.4, C.glass), box(1.1, 0.8, 0.4, 0, 0, 0.4, C.glass), box(0.4, 0.8, 1.2, -0.5, 0, 0, C.glass), cyl(0.3, 0.3, 1.0, 0.25, 0, 0, C.white, 14), box(1.2, 0.05, 1.2, 0, 0, 0, C.concrete)]),
  financeTower: () => merge([...stepped(0.95, 6.8, C.slate, C.brass, 4)]),
  hospital: () => merge([box(1.4, 0.7, 0.45, 0, 0, 0, C.white), box(0.45, 0.7, 1.2, 0, 0, 0, C.white), box(0.14, 0.34, 0.04, 0, 0.5, 0.62, C.brass), cyl(0.22, 0.22, 0.04, 0.5, 0.7, 0.4, C.concrete, 14), box(0.12, 0.01, 0.04, 0.5, 0.75, 0.4, C.brass)]),
  university: () => merge([box(1.6, 0.4, 0.3, 0, 0, -0.55, C.lime), box(1.6, 0.4, 0.3, 0, 0, 0.55, C.lime), box(0.3, 0.4, 0.8, -0.65, 0, 0, C.lime), box(0.3, 0.4, 0.8, 0.65, 0, 0, C.lime), box(0.22, 1.2, 0.22, 0, 0, -0.55, C.stone), cone(0.18, 0.3, 0, 1.2, -0.55, C.roof), box(0.12, 0.12, 0.02, 0, 0.9, -0.43, C.warm)]),
  windmill: () => merge([cone(0.3, 0.8, 0, 0, 0, C.stone, 8, 0), cone(0.34, 0.2, 0, 0.8, 0, C.roof, 8, 0), box(0.04, 0.9, 0.02, 0, 0.7, 0.3, C.timber), box(0.9, 0.04, 0.02, 0, 0.8, 0.3, C.timber)]),
  coalPlant: () => merge([box(1.2, 0.5, 0.8, -0.2, 0, 0, C.concrete), cyl(0.32, 0.46, 1.5, 0.45, 0, -0.2, C.concrete, 14), cyl(0.32, 0.46, 1.5, 0.45, 0, 0.35, C.concrete, 14), cyl(0.08, 0.1, 1.8, -0.5, 0.5, 0.2, C.dark, 8)]),
  solarWind: () => merge([...[-0.5, 0, 0.5].map((x) => { const g = new THREE.BoxGeometry(0.4, 0.03, 0.5); g.rotateX(-0.45); g.translate(x, 0.2, -0.3); return paint(g, C.glass); }), cyl(0.04, 0.06, 1.3, 0.2, 0, 0.45, C.white, 6), box(0.04, 0.7, 0.02, 0.2, 0.95, 0.48, C.white), box(0.7, 0.04, 0.02, 0.2, 1.3, 0.48, C.white)]),
  park: () => merge([cyl(1.0, 1.0, 0.04, 0, 0, 0, C.green, 18), cone(0.16, 0.5, 0.4, 0.04, 0.2, '#3f5a37', 6, 0), cone(0.16, 0.45, -0.3, 0.04, 0.35, '#3f5a37', 6, 0), cone(0.16, 0.55, 0.1, 0.04, -0.4, '#3f5a37', 6, 0), cyl(0.22, 0.22, 0.05, -0.2, 0.04, 0, C.brass, 14)]),
  station: () => {
    const v = new THREE.CylinderGeometry(0.5, 0.5, 1.5, 12, 1, false, 0, Math.PI); v.rotateZ(Math.PI / 2); v.rotateY(Math.PI / 2); v.translate(0, 0.25, 0); paint(v, C.slate);
    return merge([box(1.2, 0.25, 1.5, 0, 0, 0, C.concrete), v, box(0.2, 0.6, 0.3, 0.7, 0.25, 0, C.lime), box(0.1, 0.22, 0.02, 0.7, 0.7, 0.16, C.warm)]);
  },
  airport: () => merge([box(3.6, 0.03, 0.5, 0, 0, 0.9, C.asphalt), box(3.2, 0.005, 0.05, 0, 0.03, 0.9, C.white), box(1.2, 0.3, 0.5, -0.4, 0, -0.1, C.concrete), box(1.0, 0.1, 0.35, -0.4, 0.3, -0.1, C.glass), cyl(0.07, 0.09, 0.8, 0.45, 0, -0.1, C.concrete, 8), (() => { const g = new THREE.BoxGeometry(0.3, 0.18, 0.2); g.rotateZ(0.25); g.translate(0.45, 0.9, -0.1); return paint(g, C.glass); })()]),
  monument: () => merge([box(2.0, 0.04, 2.0, 0, 0, 0, C.lime), box(0.5, 0.1, 0.5, 0, 0.04, 0, C.stone), cone(0.2, 2.2, 0, 0.14, 0, C.stone, 4, Math.PI / 4), box(0.06, 0.2, 0.06, 0, 2.3, 0, C.brass)]),
};

/** Architectural character of each form of rule, as a gentle tint multiplied into the instance colour. */
const GOV_TINT: Record<GovType, string> = {
  capitalism: '#dde5ee', socialDemocracy: '#e6e6df', communism: '#bfc2c6', dictatorship: '#d9cdbd',
  feudalMonarchy: '#e3d6bf', merchantRepublic: '#e8dcc8', absoluteMonarchy: '#ece1cf',
};
export const govTint = (g: GovType) => new THREE.Color(GOV_TINT[g]);

/** A faint emissive lift keeps tall vertical faces readable under the cool key light. */
export const SHARED_MATERIAL = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, emissive: new THREE.Color('#444a54'), emissiveIntensity: 0.55 });
