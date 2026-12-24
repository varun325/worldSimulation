import type { SimState } from './types';

/** Seeded PRNG whose state lives inside SimState so snapshots are fully deterministic. */
export function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (s: SimState, a: number, b: number) => a + (b - a) * rand(s);
export const pick = <T>(s: SimState, arr: T[]): T => arr[Math.floor(rand(s) * arr.length)];
export const chance = (s: SimState, p: number) => rand(s) < p;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Standalone mulberry32 for world generation. */
export function mulberry32(seed: number) {
  const st = { rng: seed >>> 0 };
  return () => rand(st);
}
