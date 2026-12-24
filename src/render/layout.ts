/**
 * Pure city layout planner: no three.js, no DOM. Turns a region's simulated state
 * (population, road tier, buildings, terrain form) into lot positions and street polylines.
 * Deterministic per (region, seed) so tests can assert it and buildings do not shuffle between syncs.
 */
import { mulberry32 } from '../sim/rng';
import { regionPersons } from '../sim/eras';
import type { Region } from '../sim/types';

export type HeightFn = (x: number, z: number) => number;
export interface Lot { arch: string; x: number; z: number; y: number; rot: number; scale: number; h: number; lit: boolean }
export interface RoadSeg { pts: [number, number][]; tier: 1 | 2 | 3 | 4; kind: 'path' | 'street' | 'avenue' | 'arterial' | 'ring' }
export interface RegionLayout { version: number; roadTier: number; lots: Lot[]; roads: RoadSeg[]; radius: number; chimneys: { x: number; y: number; z: number }[] }

/** Footprint radius of the built-up area in world units (a region is ~16 wide). */
export const cityRadius = (persons: number) => 2.0 + 4.0 * Math.sqrt(Math.min(1, persons / 90000));

const NO_LIGHT = new Set(['farm', 'forestry', 'mine', 'oilrig', 'park', 'windmill', 'solarWind', 'airport', 'stall']);
const TALL = new Set(['tower', 'downtown', 'financeTower', 'office', 'itCluster', 'midrise', 'mall']);
const OUTER = new Set(['farm', 'forestry', 'mine', 'oilrig', 'windmill', 'solarWind', 'villa']);
const INDUSTRY = new Set(['factory', 'warehouse', 'hightech', 'coalPlant']);

interface Slot { x: number; z: number; y: number; d: number; taken: boolean; slope: number }

export function planRegion(r: Region, h: HeightFn, seed: number): RegionLayout {
  const rnd = mulberry32((seed ^ (r.id * 7919 + 17)) >>> 0);
  const persons = regionPersons(r);
  const R = cityRadius(persons);
  const out: RegionLayout = { version: r.urbanVersion, roadTier: r.roadTier, lots: [], roads: [], radius: R, chimneys: [] };
  if (!r.settled || persons < 1) return out;
  const cx = r.cx, cz = r.cz;

  // orientation: streets follow the river / contour (down-slope), otherwise a seeded angle
  const gx = h(cx + 1, cz) - h(cx - 1, cz), gz = h(cx, cz + 1) - h(cx, cz - 1);
  const slopeAngle = Math.atan2(gz, gx);
  const theta = r.form === 'riverAligned' ? slopeAngle : r.form === 'hillVillas' ? slopeAngle + Math.PI / 2 : rnd() * (Math.PI / 6);
  const ux = Math.cos(theta), uz = Math.sin(theta), vx = -uz, vz = ux;
  const P = (a: number, b: number): [number, number] => [cx + ux * a + vx * b, cz + uz * a + vz * b];

  // ---- streets by tier
  const streetLines: { a: [number, number]; b: [number, number]; kind: RoadSeg['kind']; tier: 1 | 2 | 3 | 4 }[] = [];
  const tier = r.roadTier;
  if (tier === 1) {
    const n = Math.min(7, 3 + Math.floor(R));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rnd() * 0.5, len = R * (0.75 + rnd() * 0.5);
      const pts: [number, number][] = [[cx, cz]];
      let a = ang;
      for (let k = 1; k <= 5; k++) { a += (rnd() - 0.5) * 0.5; pts.push([cx + Math.cos(a) * len * k / 5, cz + Math.sin(a) * len * k / 5]); }
      out.roads.push({ pts, tier: 1, kind: 'path' });
    }
  } else {
    const sp = 1.35, K = Math.floor((R * 1.1) / sp), L = R * 1.15;
    for (let k = -K; k <= K; k++) {
      const main = k === 0 && tier >= 3;
      streetLines.push({ a: P(-L, k * sp), b: P(L, k * sp), kind: main ? 'avenue' : 'street', tier: main ? 3 : 2 });
      streetLines.push({ a: P(k * sp, -L), b: P(k * sp, L), kind: main ? 'avenue' : 'street', tier: main ? 3 : 2 });
    }
    for (const s of streetLines) out.roads.push({ pts: clipToDisc(s.a, s.b, cx, cz, R * 1.12), tier: s.tier, kind: s.kind });
    if (tier >= 4) {
      const ring: [number, number][] = [];
      for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2; ring.push([cx + Math.cos(a) * R * 0.82, cz + Math.sin(a) * R * 0.82]); }
      out.roads.push({ pts: ring, tier: 4, kind: 'ring' });
      for (let i = 0; i < 4; i++) { const a = theta + (i * Math.PI) / 2 + Math.PI / 4; out.roads.push({ pts: [[cx, cz], [cx + Math.cos(a) * R * 1.45, cz + Math.sin(a) * R * 1.45]], tier: 4, kind: 'arterial' }); }
    }
  }
  out.roads = out.roads.filter((s) => s.pts.length >= 2);

  // ---- candidate lots along the streets (both sides), then an outer belt for fields and plants
  const slots: Slot[] = [];
  const addSlot = (x: number, z: number) => {
    const y = h(x, z);
    if (y < 0.35) return;
    const d = Math.hypot(x - cx, z - cz);
    for (const s of slots) if ((s.x - x) ** 2 + (s.z - z) ** 2 < 0.55) return;
    const slope = Math.hypot(h(x + 0.6, z) - h(x - 0.6, z), h(x, z + 0.6) - h(x, z - 0.6));
    slots.push({ x, z, y, d, taken: false, slope });
  };
  for (const s of out.roads) {
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [x0, z0] = s.pts[i], [x1, z1] = s.pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.01) continue;
      const nx = -(z1 - z0) / len, nz = (x1 - x0) / len, steps = Math.max(1, Math.floor(len / 1.05));
      const off = s.tier >= 3 ? 0.85 : 0.62;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        addSlot(x + nx * off + (rnd() - 0.5) * 0.15, z + nz * off + (rnd() - 0.5) * 0.15);
        addSlot(x - nx * off + (rnd() - 0.5) * 0.15, z - nz * off + (rnd() - 0.5) * 0.15);
      }
    }
  }
  for (let i = 0; i < 90; i++) { const a = rnd() * Math.PI * 2, d = R * (0.85 + rnd() * 0.7); addSlot(cx + Math.cos(a) * d, cz + Math.sin(a) * d); }
  slots.sort((p, q) => p.d - q.d);

  // ---- allocate archetypes to slots
  const sector = rnd() * Math.PI * 2;                   // industry sits on one side of town
  const angleOf = (s: Slot) => Math.atan2(s.z - cz, s.x - cx);
  const inSector = (s: Slot) => Math.cos(angleOf(s) - sector) > 0.35;
  const place = (arch: string, s: Slot, scale = 1, hmul = 1) => {
    s.taken = true;
    out.lots.push({ arch, x: s.x, z: s.z, y: s.y, rot: theta + (rnd() < 0.5 ? 0 : Math.PI / 2) * (tier > 1 ? 1 : 0) + (tier === 1 ? rnd() * 6.28 : 0), scale, h: hmul, lit: !NO_LIGHT.has(arch) && rnd() < 0.8 });
  };
  const free = () => slots.filter((s) => !s.taken);
  const pickFrom = (cands: Slot[], key: (s: Slot) => number) => cands.slice().sort((a, b) => key(a) - key(b));

  const b = r.buildings;
  const want = (id: string) => b[id] ?? 0;
  // singular civic buildings first, at sensible spots
  if (want('monument')) { const s = slots[0]; if (s) place('monument', s, 1.4); }
  const ring = () => pickFrom(free().filter((s) => s.d > R * 0.25 && s.d < R * 0.75), (s) => Math.abs(s.d - R * 0.5));
  for (const id of ['station', 'mall', 'hospital', 'university', 'park']) {
    for (let k = 0; k < want(id); k++) {
      const c = ring()[Math.floor(rnd() * 3)] ?? free()[0]; if (!c) break;
      place(id, c, id === 'park' ? 1.5 : id === 'mall' ? 1.15 : 1);
      if (id === 'park') for (const s of slots) if (!s.taken && (s.x - c.x) ** 2 + (s.z - c.z) ** 2 < 1.6) s.taken = true;
    }
  }
  if (want('airport')) {
    const flat = pickFrom(slots.filter((s) => !s.taken && s.d > R * 1.0), (s) => s.slope + (1 - Math.min(1, s.d / (R * 1.4))) * 0.2)[0];
    if (flat) { place('airport', flat, 1.6); for (const s of slots) if (!s.taken && (s.x - flat.x) ** 2 + (s.z - flat.z) ** 2 < 4) s.taken = true; }
  }
  // dense / tall in the core, by descending height class
  const core = () => pickFrom(free(), (s) => s.d);
  for (const id of ['financeTower', 'downtown', 'tower', 'office', 'itCluster', 'midrise']) {
    let k = want(id); const cs = core();
    for (const s of cs) { if (k-- <= 0) break; place(id, s, 1, 0.85 + rnd() * 0.5 + (id === 'tower' || id === 'downtown' ? Math.max(0, (R - s.d) / R) * 0.6 : 0)); }
  }
  // industry on its side of town, outskirts first
  for (const id of ['factory', 'coalPlant', 'warehouse', 'hightech']) {
    let k = want(id); const cs = pickFrom(free().filter((s) => inSector(s) && s.d > R * 0.35), (s) => -s.d * 0.3 + (rnd() - 0.5));
    const fallback = pickFrom(free().filter((s) => s.d > R * 0.5), (s) => -s.d);
    for (const s of cs.concat(fallback)) {
      if (k <= 0) break; if (s.taken) continue; k--;
      place(id, s, id === 'coalPlant' ? 1.3 : 1, 0.9 + rnd() * 0.3);
      if (id === 'factory' || id === 'coalPlant') out.chimneys.push({ x: s.x, y: s.y + 1.9, z: s.z });
    }
  }
  // fields, forests, mines, wind and solar on the outer belt; villas on the highest ground
  for (const id of ['farm', 'forestry', 'mine', 'oilrig', 'windmill', 'solarWind']) {
    let k = want(id); const cs = pickFrom(free().filter((s) => s.d > R * 0.7), (s) => -s.d + rnd() * 1.2 - (id === 'windmill' ? s.y * 0.5 : 0));
    for (const s of cs) { if (k-- <= 0) break; place(id, s, id === 'farm' ? 1.3 : 1); }
  }
  for (let k = want('villa'); k > 0; k--) { const s = pickFrom(free().filter((q) => q.d > R * 0.4), (q) => -q.y)[0]; if (!s) break; place('villa', s, 1, 0.9 + rnd() * 0.3); }
  // everything else fills the remaining slots from the centre outward, low-rise towards the edge
  for (const id of ['tenement', 'shop', 'cottage', 'stall']) {
    let k = want(id); const cs = core();
    for (const s of cs) { if (k-- <= 0) break; place(id, s, 0.9 + rnd() * 0.2, 0.85 + rnd() * 0.4); }
  }
  // leftover lots that found no slot are simply dropped; the census in `buildings` still counts them
  void TALL; void OUTER; void INDUSTRY;
  return out;
}

function clipToDisc(a: [number, number], b: [number, number], cx: number, cz: number, rad: number): [number, number][] {
  const pts: [number, number][] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.hypot(x - cx, z - cz) <= rad) pts.push([x, z]); }
  return pts;
}
