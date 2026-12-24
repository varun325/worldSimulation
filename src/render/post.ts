import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const AO_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Depth-only screen-space ambient occlusion: hemispherical taps in view space, then a depth-aware blur, multiplied onto the frame. */
export class AOPass extends Pass {
  radius = 0.9; intensity = 1.25; bias = 0.02;
  private aoRT: THREE.WebGLRenderTarget; private blurRT: THREE.WebGLRenderTarget;
  private aoMat: THREE.ShaderMaterial; private blurMat: THREE.ShaderMaterial; private compMat: THREE.ShaderMaterial;
  private quad = new FullScreenQuad();

  constructor(private camera: THREE.PerspectiveCamera, w: number, h: number) {
    super();
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
    w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));   // AO works at half resolution
    this.aoRT = new THREE.WebGLRenderTarget(w, h, opts); this.blurRT = new THREE.WebGLRenderTarget(w, h, opts);
    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: AO_VERT, depthTest: false, depthWrite: false,
      uniforms: { tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uRadius: { value: this.radius }, uBias: { value: this.bias }, uRes: { value: new THREE.Vector2(w, h) }, uNear: { value: 1 }, uFar: { value: 1000 } },
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv;
        uniform sampler2D tDepth; uniform mat4 uProjInv, uProj; uniform float uRadius, uBias, uNear, uFar; uniform vec2 uRes;
        vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float d0 = texture2D(tDepth, vUv).x;
          if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
          vec3 P = viewPos(vUv); vec2 px = 1.0 / uRes;
          vec3 px1 = viewPos(vUv + vec2(px.x, 0.0)), nx1 = viewPos(vUv - vec2(px.x, 0.0));
          vec3 py1 = viewPos(vUv + vec2(0.0, px.y)), ny1 = viewPos(vUv - vec2(0.0, px.y));
          vec3 dx = abs(px1.z - P.z) < abs(P.z - nx1.z) ? px1 - P : P - nx1;
          vec3 dy = abs(py1.z - P.z) < abs(P.z - ny1.z) ? py1 - P : P - ny1;
          vec3 N = normalize(cross(dx, dy)); if (N.z < 0.0) N = -N;
          float ang = hash(gl_FragCoord.xy) * 6.2831853; float occ = 0.0;
          for (int i = 0; i < 14; i++) {
            float fi = float(i);
            float a = ang + fi * 2.399963; float r = (fi + 0.5) / 14.0;
            vec3 dir = vec3(cos(a) * sqrt(r), sin(a) * sqrt(r), sqrt(1.0 - r));
            vec3 T = normalize(abs(N.y) < 0.99 ? cross(vec3(0.0, 1.0, 0.0), N) : cross(vec3(1.0, 0.0, 0.0), N)); vec3 B = cross(N, T);
            vec3 S = P + (T * dir.x + B * dir.y + N * dir.z) * uRadius * (0.25 + 0.75 * r);
            vec4 pc = uProj * vec4(S, 1.0); vec2 suv = pc.xy / pc.w * 0.5 + 0.5;
            if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
            float sz = viewPos(suv).z;
            float range = smoothstep(0.0, 1.0, uRadius / max(abs(P.z - sz), 1e-4));
            occ += (sz >= S.z + uBias ? 1.0 : 0.0) * range;
          }
          gl_FragColor = vec4(vec3(1.0 - occ / 14.0), 1.0);
        }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: AO_VERT, depthTest: false, depthWrite: false,
      uniforms: { tAO: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(w, h) } },
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv; uniform sampler2D tAO, tDepth; uniform vec2 uDir, uRes;
        void main(){
          float d0 = texture2D(tDepth, vUv).x; float sum = 0.0, wsum = 0.0;
          for (int i = -3; i <= 3; i++) {
            vec2 uv = vUv + uDir * float(i) / uRes;
            float w = exp(-float(i * i) / 6.0) * exp(-abs(texture2D(tDepth, uv).x - d0) * 4000.0);
            sum += texture2D(tAO, uv).x * w; wsum += w;
          }
          gl_FragColor = vec4(vec3(sum / max(wsum, 1e-5)), 1.0);
        }`,
    });
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: AO_VERT, depthTest: false, depthWrite: false,
      uniforms: { tColor: { value: null }, tAO: { value: null }, uIntensity: { value: this.intensity } },
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv; uniform sampler2D tColor, tAO; uniform float uIntensity;
        void main(){ vec4 c = texture2D(tColor, vUv); float ao = pow(clamp(texture2D(tAO, vUv).x, 0.0, 1.0), uIntensity); gl_FragColor = vec4(c.rgb * mix(1.0, ao, 0.92), c.a); }`,
    });
  }

  setSize(w: number, h: number) {
    w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
    this.aoRT.setSize(w, h); this.blurRT.setSize(w, h);
    this.aoMat.uniforms.uRes.value.set(w, h); this.blurMat.uniforms.uRes.value.set(w, h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const depth = readBuffer.depthTexture; if (!depth) return;
    const cam = this.camera; cam.updateMatrixWorld();
    const u = this.aoMat.uniforms;
    u.tDepth.value = depth; u.uProj.value.copy(cam.projectionMatrix); u.uProjInv.value.copy(cam.projectionMatrixInverse);
    u.uRadius.value = this.radius; u.uBias.value = this.bias; u.uNear.value = cam.near; u.uFar.value = cam.far;
    this.quad.material = this.aoMat; renderer.setRenderTarget(this.aoRT); this.quad.render(renderer);
    this.blurMat.uniforms.tDepth.value = depth;
    this.blurMat.uniforms.tAO.value = this.aoRT.texture; this.blurMat.uniforms.uDir.value.set(1, 0);
    this.quad.material = this.blurMat; renderer.setRenderTarget(this.blurRT); this.quad.render(renderer);
    this.blurMat.uniforms.tAO.value = this.blurRT.texture; this.blurMat.uniforms.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.aoRT); this.quad.render(renderer);
    this.compMat.uniforms.tColor.value = readBuffer.texture; this.compMat.uniforms.tAO.value = this.aoRT.texture; this.compMat.uniforms.uIntensity.value = this.intensity;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }

  dispose() { this.aoRT.dispose(); this.blurRT.dispose(); this.aoMat.dispose(); this.blurMat.dispose(); this.compMat.dispose(); this.quad.dispose(); }
}

/** Scene render → ambient occlusion → bloom → tone mapping and sRGB output. */
export class PostFX {
  composer: EffectComposer; ao: AOPass; bloom: UnrealBloomPass;
  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number) {
    const pr = renderer.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(w * pr, h * pr, THREE.UnsignedIntType);
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new AOPass(camera, w * pr, h * pr); this.composer.addPass(this.ao);
    // NaN/Inf from any shader would be smeared across the frame by the bloom blur; flush them and cap runaway HDR values
    this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: AO_VERT, fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tDiffuse;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c = vec4(0.0, 0.0, 0.0, 1.0); c.rgb = clamp(c.rgb, 0.0, 24.0); gl_FragColor = c; }` }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.55, 6.0); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }
  setSize(w: number, h: number) { const pr = this.renderer.getPixelRatio(); this.composer.setSize(w, h); this.ao.setSize(w * pr, h * pr); }
  render(dt: number) { this.composer.render(dt); }
}
