import * as THREE from 'three';
import { heightAt, N, WS, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import { mulberry32 } from '../sim/rng';

const dummy = new THREE.Object3D();

/** Smog particles rising from factory chimneys, scaled by regional pollution. */
export class Smog {
  points: THREE.Points;
  private N = 2800;
  private pos: Float32Array; private vel: Float32Array; private life: Float32Array; private size: Float32Array; private alpha: Float32Array;
  private next = 0;
  private acc: number[] = [];
  private rnd = mulberry32(77);
  constructor() {
    this.pos = new Float32Array(this.N * 3).fill(-500); this.vel = new Float32Array(this.N * 3); this.life = new Float32Array(this.N);
    this.size = new Float32Array(this.N); this.alpha = new Float32Array(this.N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color('#6b625a') }, uScale: { value: 400 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; varying float vA; uniform float uScale;
        void main(){ vA=aAlpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uScale/-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.05,d)*vA; if(a<0.01) discard; gl_FragColor=vec4(uColor,a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  update(dt: number, s: SimState, tops: { x: number; y: number; z: number }[][], night: number) {
    const mat = this.points.material as THREE.ShaderMaterial;
    (mat.uniforms.uColor.value as THREE.Color).setRGB(0.42 - night * 0.2, 0.39 - night * 0.2, 0.36 - night * 0.18);
    for (const r of s.regions) {
      const t = tops[r.id]; if (!t || !t.length) continue;
      const rate = r.pollution * 18 * Math.min(1, r.industry / 4) + (r.pollution > 0.05 ? 0.3 : 0);
      this.acc[r.id] = (this.acc[r.id] ?? 0) + rate * dt;
      while (this.acc[r.id] >= 1) {
        this.acc[r.id] -= 1;
        const e = t[Math.floor(this.rnd() * t.length)];
        const i = this.next; this.next = (this.next + 1) % this.N;
        this.pos[i * 3] = e.x; this.pos[i * 3 + 1] = e.y; this.pos[i * 3 + 2] = e.z;
        this.vel[i * 3] = (this.rnd() - 0.3) * 0.5; this.vel[i * 3 + 1] = 0.9 + this.rnd() * 0.7; this.vel[i * 3 + 2] = (this.rnd() - 0.5) * 0.5;
        this.life[i] = 6 + this.rnd() * 4; this.size[i] = 1.2; this.alpha[i] = 0.5;
      }
    }
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.pos[i * 3 + 1] = -500; } continue; }
      this.life[i] -= dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.vel[i * 3] += 0.15 * dt;
      const k = 1 - this.life[i] / 10;
      this.size[i] = 1.3 + k * 4.5; this.alpha[i] = Math.max(0, 0.5 * Math.min(1, this.life[i] / 3));
    }
    for (const a of ['position', 'aSize', 'aAlpha'] as const) (this.points.geometry.attributes[a] as THREE.BufferAttribute).needsUpdate = true;
  }
  setScale(h: number) { (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = h * 0.9; }
}

/** Pulsing red rings over restless regions + one-shot disaster shockwaves + selection highlight. */
export class Overlays {
  group = new THREE.Group();
  rings: THREE.InstancedMesh;
  private phase: number[] = [];
  private waves: { mesh: THREE.Mesh; t: number; active: boolean; x: number; z: number; color: THREE.Color }[] = [];
  private highlight: THREE.Points;
  private hlT = 0;
  private hlMat: THREE.PointsMaterial;

  constructor(private world: World, s: SimState) {
    const g = new THREE.RingGeometry(0.93, 1, 6); g.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), s.regions.length);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.frustumCulled = false;
    const rnd = mulberry32(5);
    s.regions.forEach((r) => { this.phase.push(rnd()); this.rings.setColorAt(r.id, new THREE.Color(0, 0, 0)); });
    this.group.add(this.rings);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff9f1c', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; this.group.add(m);
      this.waves.push({ mesh: m, t: 0, active: false, x: 0, z: 0, color: new THREE.Color() });
    }
    this.hlMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.9, transparent: true, opacity: 0.9, depthTest: false, sizeAttenuation: true });
    this.highlight = new THREE.Points(new THREE.BufferGeometry(), this.hlMat);
    this.highlight.renderOrder = 10; this.highlight.visible = false; this.highlight.frustumCulled = false;
    this.group.add(this.highlight);
  }

  disaster(s: SimState, region: number, kind: string) {
    const w = this.waves.find((x) => !x.active) ?? this.waves[0];
    const r = s.regions[region];
    w.active = true; w.t = 0; w.x = r.cx; w.z = r.cz;
    w.color.set(kind === 'quake' ? '#ff9f1c' : kind === 'storm' ? '#4cc9f0' : '#ff3b6b');
    (w.mesh.material as THREE.MeshBasicMaterial).color.copy(w.color);
    w.mesh.position.set(r.cx, heightAt(this.world, r.cx, r.cz) + 0.6, r.cz); w.mesh.visible = true;
  }

  highlightRegion(s: SimState, id: number) {
    const cr = this.world.cellRegion;
    const pts: number[] = [];
    for (const k of this.world.regionVerts[id]) {
      const i = k % N, j = (k / N) | 0;
      if (cr[k - 1] === id && cr[k + 1] === id && cr[k - N] === id && cr[k + N] === id) continue; // interior
      pts.push(i - WS / 2, Math.max(0.2, this.world.heights[k]) + 0.45, j - WS / 2);
    }
    this.highlight.geometry.dispose();
    this.highlight.geometry = new THREE.BufferGeometry();
    this.highlight.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.highlight.visible = true; this.hlT = 4.5;
  }

  update(dt: number, time: number, s: SimState) {
    const col = new THREE.Color();
    for (const r of s.regions) {
      const i = r.id;
      if (r.unrest < 0.32) { dummy.position.set(0, -100, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix(); this.rings.setMatrixAt(i, dummy.matrix); continue; }
      const p = (time * 0.55 + this.phase[i]) % 1;
      const sc = 1.5 + p * (3 + r.unrest * 4);
      dummy.position.set(r.cx, Math.max(0.2, heightAt(this.world, r.cx, r.cz)) + 0.5, r.cz); dummy.scale.set(sc, 1, sc); dummy.updateMatrix();
      this.rings.setMatrixAt(i, dummy.matrix);
      col.setRGB(1, 0.15, 0.1).multiplyScalar((1 - p) * Math.min(1, r.unrest * 1.4));
      this.rings.setColorAt(i, col);
    }
    this.rings.instanceMatrix.needsUpdate = true; if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
    for (const w of this.waves) {
      if (!w.active) continue;
      w.t += dt;
      const k = w.t / 2.6;
      if (k >= 1) { w.active = false; w.mesh.visible = false; continue; }
      const sc = 2 + k * 22;
      w.mesh.scale.set(sc, 1, sc);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
    if (this.hlT > 0) {
      this.hlT -= dt;
      this.hlMat.opacity = Math.min(1, this.hlT) * (0.6 + 0.4 * Math.sin(time * 9));
      if (this.hlT <= 0) this.highlight.visible = false;
    }
  }
}
