import * as THREE from 'three';
import { makeFacades } from './facades';

/** Shared uniform: how dark it is, 0 (day) to 1 (night). Drives window emission. */
export const NIGHT = { value: 0 };

/**
 * One PBR material for every building: albedo, roughness, AO and bump come from facade tile arrays, selected per vertex.
 * Window glass reflects the sky, and lit windows glow at night with a per-window random pattern.
 * Per-instance data: aInst = (lit fraction, seed).
 */
export function buildingMaterial(): THREE.MeshStandardMaterial {
  const f = makeFacades();
  const dummyBump = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); dummyBump.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, bumpMap: dummyBump, bumpScale: 1, envMapIntensity: 1.0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tAlb = { value: f.albedo }; sh.uniforms.tNrm = { value: f.nrm }; sh.uniforms.uNight = NIGHT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 aUv; attribute vec2 aTile; attribute vec2 aInst;
      varying vec2 vTUV; varying float vLayer; varying vec2 vInst;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTUV = aUv; vLayer = aTile.x; vInst = aInst;
        #ifdef USE_INSTANCING
          float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
          if (aTile.y > 0.5) vTUV.y *= sy / max(sx, 1e-4);
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray;
      uniform sampler2DArray tAlb; uniform sampler2DArray tNrm; uniform float uNight;
      varying vec2 vTUV; varying float vLayer; varying vec2 vInst;
      float gGlass = 0.0, gH = 0.5, gAO = 1.0, gR = 0.85;
      float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec4 alb = texture(tAlb, vec3(vTUV, vLayer)); vec4 nm = texture(tNrm, vec3(vTUV, vLayer));
          diffuseColor.rgb *= alb.rgb; gGlass = alb.a; gR = nm.r; gAO = nm.g; gH = nm.b;
          diffuseColor.rgb *= mix(1.0, gAO, 0.85);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = gR;`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = gGlass * 0.1;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(gH), dFdy(gH)) * 0.6, faceDirection);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec2 cell = floor(vTUV * vec2(1.0, 1.0));
          float lit = step(hash21(cell + vInst.y * 31.7), vInst.x);
          float flick = 0.75 + 0.25 * hash21(cell * 1.7 + vInst.y);
          totalEmissiveRadiance += vec3(1.0, 0.5, 0.17) * gGlass * lit * flick * uNight * 4.6;
        }`);
  };
  return mat;
}
