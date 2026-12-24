import * as THREE from 'three';
import { N, WS, type World } from '../sim/world/worldgen';
import { makeWaterNormals } from './textures';

/** Extra depth applied near the map border so land sinks into open ocean instead of ending in a slab edge. */
export function edgeDrop(x: number, z: number) {
  const d = Math.min(WS / 2 - Math.abs(x), WS / 2 - Math.abs(z)), t = Math.min(1, Math.max(0, 1 - d / 16));
  return -11 * t * t * (3 - 2 * t);
}

/** Physically lit water: env-map reflections, animated ripple normals, depth-based colour and shoreline foam from a heightmap texture. */
export class Water {
  mesh: THREE.Mesh;
  private uniforms: { uTime: { value: number }; tNormal: { value: THREE.Texture }; tHeight: { value: THREE.Texture } };

  constructor(world: World) {
    const hd = new Uint16Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hd[j * N + i] = THREE.DataUtils.toHalfFloat(world.heights[j * N + i] + edgeDrop(i - WS / 2, j - WS / 2));
    const tHeight = new THREE.DataTexture(hd, N, N, THREE.RedFormat, THREE.HalfFloatType);
    tHeight.magFilter = tHeight.minFilter = THREE.LinearFilter; tHeight.wrapS = tHeight.wrapT = THREE.ClampToEdgeWrapping; tHeight.needsUpdate = true;
    const tNormal = makeWaterNormals(256);
    this.uniforms = { uTime: { value: 0 }, tNormal: { value: tNormal }, tHeight: { value: tHeight } };
    const geo = new THREE.PlaneGeometry(WS * 3, WS * 3); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, roughness: 0.05, metalness: 0, envMapIntensity: 1.6, depthWrite: false });
    const U = this.uniforms;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vWXZ; uniform float uTime; uniform sampler2D tNormal, tHeight;
        float gFoam = 0.0;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 huv = (vWXZ + ${(WS / 2).toFixed(1)}) / ${WS.toFixed(1)};
          float inMap = step(0.0, huv.x) * step(huv.x, 1.0) * step(0.0, huv.y) * step(huv.y, 1.0);
          float terrainH = mix(-6.0, texture2D(tHeight, clamp(huv, 0.0, 1.0)).r, inMap);
          float depth = clamp(0.05 - terrainH, 0.0, 8.0);
          vec3 shallowC = vec3(0.10, 0.42, 0.46), deepC = vec3(0.006, 0.07, 0.14);
          vec3 wc = mix(shallowC, deepC, 1.0 - exp(-depth * 0.55));
          vec2 fp = vWXZ * 0.9;
          float wob = texture2D(tNormal, fp * 0.13 + uTime * 0.006).z;
          gFoam = smoothstep(0.42, 0.0, depth + (wob - 0.8) * 0.5) * (0.55 + 0.45 * sin(uTime * 1.4 + depth * 22.0 + wob * 9.0));
          diffuseColor.rgb = wc + vec3(gFoam * 0.8);
          diffuseColor.a = clamp(mix(0.22, 0.97, 1.0 - exp(-depth * 1.4)) + gFoam * 0.5, 0.0, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec2 q = vWXZ * 0.35;
            vec3 n1 = texture2D(tNormal, q + vec2(uTime * 0.02, uTime * 0.013)).xyz * 2.0 - 1.0;
            vec3 n2 = texture2D(tNormal, q * 2.3 - vec2(uTime * 0.017, -uTime * 0.021)).xyz * 2.0 - 1.0;
            vec3 pw = vec3(n1.x + n2.x, 0.0, n1.y + n2.y) * 0.22;
            normal = normalize(normal + (viewMatrix * vec4(pw, 0.0)).xyz);
          }`);
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = -0.05; this.mesh.renderOrder = 2;
  }
  update(t: number) { this.uniforms.uTime.value = t; }
}
