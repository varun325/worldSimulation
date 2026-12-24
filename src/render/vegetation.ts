import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash2 } from './textures';

/** Shared wind uniform, advanced once per frame. */
export const WIND = { value: 0 };

const paintAO = (g: THREE.BufferGeometry, top: THREE.Color, bottom: THREE.Color, y0: number, y1: number, seed: number, jitter = 0.12) => {
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - y0) / (y1 - y0), 0, 1);
    c.copy(bottom).lerp(top, t);
    const j = 1 + (hash2(Math.round(pos.getX(i) * 997), Math.round(pos.getZ(i) * 991 + pos.getY(i) * 331), seed) - 0.5) * jitter * 2;
    col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const out = g.index ? g.toNonIndexed() : g; out.deleteAttribute('uv'); return out;
};
const noisy = (g: THREE.BufferGeometry, amt: number, seed: number) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = Math.round(x * 53 + y * 71 + z * 97);
    const k = 1 + (hash2(s, s >> 3, seed) - 0.5) * amt;
    p.setXYZ(i, x * k, y * (1 + (hash2(s, s >> 2, seed + 1) - 0.5) * amt * 0.5), z * k);
  }
  g.computeVertexNormals(); return g;
};
const trunk = (h: number, r: number, bark: string) => {
  const g = new THREE.CylinderGeometry(r * 0.6, r, h, 6, 1); g.translate(0, h / 2, 0);
  return paintAO(g, new THREE.Color(bark), new THREE.Color(bark).multiplyScalar(0.45), 0, h, 7, 0.1);
};

/** Fir-like tree: stacked tapering skirts of needles on a trunk. */
export function conifer(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(0.4, 0.05, '#4a3524')];
  const dark = new THREE.Color('#1d3620'), tip = new THREE.Color('#38603a');
  const tiers = [[0.46, 0.55, 0.28], [0.37, 0.52, 0.62], [0.28, 0.46, 0.92], [0.18, 0.4, 1.2]];
  tiers.forEach(([r, h, y], i) => {
    const g = new THREE.ConeGeometry(r, h, 7, 1); g.rotateY(i * 0.7); g.translate(0, y + h / 2, 0);
    noisy(g, 0.22, 10 + i); parts.push(paintAO(g, tip, dark, y, y + h, 20 + i, 0.14));
  });
  return mergeGeometries(parts)!;
}
/** Broadleaf tree: trunk with a crown of three lumpy foliage masses. */
export function broadleaf(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [trunk(0.55, 0.06, '#5a4630')];
  const dark = new THREE.Color('#2a4220'), tip = new THREE.Color('#5f8639');
  const blobs = [[0, 0.95, 0, 0.5], [0.26, 0.78, 0.1, 0.34], [-0.22, 0.82, -0.14, 0.36]];
  blobs.forEach(([x, y, z, r], i) => {
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 1); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-3); g.scale(1, 0.82, 1); g.translate(x, y, z);
    noisy(g, 0.3, 30 + i); parts.push(paintAO(g, tip, dark, y - r, y + r, 40 + i, 0.16));
  });
  return mergeGeometries(parts)!;
}

/** Foliage material: vertex-coloured, wind-swayed by height above the base. */
export function treeMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swayAmt = position.y * position.y * 0.05;
        float ph = uWind * 1.7 + instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.83;
        transformed.x += sin(ph) * swayAmt + sin(ph * 2.3) * swayAmt * 0.3;
        transformed.z += cos(ph * 0.9) * swayAmt * 0.6;`);
  };
  return m;
}
