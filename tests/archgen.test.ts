import { describe, it, expect } from 'vitest';
import { GENERATORS } from '../src/render/archgen.buildings';
import { hash2 } from '../src/render/textures';

const IDS = ['cottage', 'tenement', 'midrise', 'tower', 'villa', 'stall', 'shop', 'mall', 'downtown', 'farm', 'forestry', 'mine', 'oilrig', 'factory', 'warehouse', 'hightech', 'office', 'itCluster', 'financeTower', 'hospital', 'university', 'windmill', 'coalPlant', 'solarWind', 'park', 'station', 'airport', 'monument'];

describe('procedural building generators', () => {
  it('covers every archetype', () => { for (const id of IDS) expect(GENERATORS[id], id).toBeTypeOf('function'); });
  it.each(IDS)('%s builds clean, bounded geometry', (id) => {
    const g = GENERATORS[id]().build();
    for (const a of ['position', 'normal', 'aUv', 'aTile', 'color']) expect(g.getAttribute(a), `${id}.${a}`).toBeTruthy();
    const n = g.getAttribute('position').count;
    expect(n % 3).toBe(0);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThan(9000);
    for (const v of g.getAttribute('position').array) expect(Number.isFinite(v)).toBe(true);
    g.computeBoundingBox(); const s = g.boundingBox!.getSize(new (g.boundingBox!.min.constructor as any)());
    expect(Math.max(s.x, s.y, s.z)).toBeLessThan(8);
  });
  it('is deterministic', () => {
    const a = GENERATORS.downtown().build().getAttribute('position').array, b = GENERATORS.downtown().build().getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
  });
  it('hash noise is stable and in range', () => {
    expect(hash2(3, 5, 7)).toBe(hash2(3, 5, 7));
    for (let i = 0; i < 50; i++) { const v = hash2(i, i * 3, 1); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});
