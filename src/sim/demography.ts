import { clamp } from './rng';
import { capMult } from './tech';
import type { Nation, Region } from './types';

/** Persons a region's roads, lanes and districts can physically hold, by road tier. */
export const ROAD_CAP = [0, 3500, 14000, 60000, 1e9] as const;

const BIOME_CAP: Record<string, number> = { coast: 1.05, plains: 1.1, forest: 0.85, highland: 0.75, mountain: 0.5, desert: 0.45 };

/** Land quality: fertility, water, coast (fishing), forest (timber, fuel) and minerals (trade wealth that buys grain). */
export function terrainScore(r: Region, hasAgritech = false) {
  const biome = r.biome === 'desert' && hasAgritech ? 0.85 : BIOME_CAP[r.biome] ?? 1;
  return (0.25 + r.fertility * 1.25 + (r.coast ? 0.25 : 0) + (r.river ? 0.22 : 0) + (r.biome === 'forest' ? 0.08 : 0) + r.minerals * 0.15) * biome;
}

/** Carrying capacity in persons: land x farming/medical technology, limited by what the road network can serve. */
export function carryingCapacity(r: Region, n: Nation): number {
  const land = 4200 * terrainScore(r, n.techs.includes('agritech')) * capMult(n.techs);
  return Math.max(60, Math.min(land, ROAD_CAP[r.roadTier]));
}

/** 0..1 how well the population is protected against disease. */
export function healthLevel(r: Region, n: Nation): number {
  const t = n.techs, p = n.policies;
  return clamp(0.06 + p.publicHealth / 100 * 0.34 + (t.includes('sanitation') ? 0.22 : 0) + (t.includes('medicine') ? 0.28 : 0) + r.services.health * 0.18 + p.welfare / 100 * 0.04, 0, 1);
}

export interface Demo { g: [number, number, number]; imr: number; births: number; deaths: number }

/**
 * Daily growth rates per class. Births respond to family planning, child benefits, education and food;
 * deaths to disease (density vs sanitation), famine (crowding vs capacity) and how peasants are treated.
 */
export function demography(r: Region, n: Nation, foodRatio: number, popMod: number, growth: number): Demo {
  const p = n.policies, total = r.pop[0] + r.pop[1] + r.pop[2];
  const health = healthLevel(r, n);
  const crowd = total / Math.max(60, r.capacity);
  const pt = p.peasantTreatment / 100;
  const edu = clamp(r.education / 100, 0, 1);
  const fp = 0.55 + 0.8 * p.familyPlanning / 100;
  const benefits = 1 + p.childBenefits / 100 * 0.25;
  const transition = 1 - 0.5 * Math.pow(edu, 1.2);                 // education and wealth slow births
  const hunger = clamp(foodRatio, 0.55, 1.3);
  const food = 0.8 + 0.2 * hunger;
  const room = 1 - 0.5 * clamp(crowd - 0.7, 0, 1);                  // crowded land discourages families
  const imr = clamp(0.30 * (1 - 0.62 * health) * (1.2 - 0.4 * pt) * (1 + 0.7 * Math.max(0, crowd - 0.6)) * (1 + 0.4 * (1 - hunger)) * (1 - p.childBenefits / 100 * 0.12), 0.012, 0.5);
  const famine = Math.max(0, crowd - 0.85) * 0.12 + Math.max(0, 1 - hunger) * 0.03;
  const dens = clamp(total / Math.max(1500, ROAD_CAP[r.roadTier]), 0, 1);
  const disease = 0.012 * dens * (1 - 0.8 * health) * (1 + r.pollution * 0.6);
  const baseDeath = 0.021 * (1 - 0.5 * health) + disease + famine;
  const bRate = [0.055, 0.044, 0.0325];
  const dMult = [1.3 - 0.5 * pt, 0.95, 0.85];
  const g = [0, 0, 0] as [number, number, number];
  let births = 0, deaths = 0;
  for (let i = 0; i < 3; i++) {
    const b = bRate[i] * fp * benefits * transition * food * room * (1 - imr);
    const d = baseDeath * dMult[i];
    g[i] = ((b - d) * growth + popMod) / 360;
    births += b * r.pop[i]; deaths += d * r.pop[i];
  }
  return { g, imr, births, deaths };
}
