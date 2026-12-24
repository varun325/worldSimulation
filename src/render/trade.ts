import * as THREE from 'three';
import { heightAt, N, WS, type World } from '../sim/world/worldgen';
import type { SimState } from '../sim/types';
import { mulberry32 } from '../sim/rng';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const paint = (g: THREE.BufferGeometry, col: string) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, col: string) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return paint(g, col); };

/** Container ship: pointed-bow hull, stacked boxes on deck, aft bridge and funnel. Bow towards +z. */
function shipGeometry() {
  const s = new THREE.Shape(); const L = 1.7, W = 0.27;
  s.moveTo(-W, -L / 2); s.lineTo(W, -L / 2); s.lineTo(W, L * 0.18); s.quadraticCurveTo(W * 0.9, L * 0.4, 0, L / 2); s.quadraticCurveTo(-W * 0.9, L * 0.4, -W, L * 0.18); s.lineTo(-W, -L / 2);
  const hull = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false }); hull.rotateX(-Math.PI / 2); hull.translate(0, 0.03, 0);
  const parts = [paint(hull, '#ffffff'), bx(0.5, 0.025, 1.55, 0, 0.235, -0.02, '#4a3a2e')];
  const cols = ['#b5483a', '#3f6f9a', '#c9a23c', '#4e8b57', '#9aa0a6'];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) parts.push(bx(0.2, 0.11 + ((i + j) % 2) * 0.05, 0.2, -0.12 + j * 0.24, 0.3 + ((i + j) % 2) * 0.025, -0.45 + i * 0.26, cols[(i * 2 + j) % 5]));
  parts.push(bx(0.4, 0.2, 0.2, 0, 0.35, -0.7, '#f2f2f0'), bx(0.36, 0.04, 0.18, 0, 0.47, -0.7, '#2c3a48'), bx(0.07, 0.14, 0.07, 0, 0.55, -0.74, '#b5483a'));
  return mergeGeometries(parts)!;
}
/** Airliner: tube fuselage with nose cone, swept wings, tail fin and engines. Nose towards +z. */
function planeGeometry() {
  const fus = new THREE.CylinderGeometry(0.06, 0.06, 0.9, 10); fus.rotateX(Math.PI / 2);
  const nose = new THREE.ConeGeometry(0.06, 0.22, 10); nose.rotateX(Math.PI / 2); nose.translate(0, 0, 0.56);
  const tail = new THREE.ConeGeometry(0.06, 0.3, 10); tail.rotateX(-Math.PI / 2); tail.translate(0, 0.02, -0.6);
  const wing = (sgn: number) => { const sh = new THREE.Shape(); sh.moveTo(0, 0.18); sh.lineTo(sgn * 0.55, -0.12); sh.lineTo(sgn * 0.55, -0.2); sh.lineTo(0, -0.12); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false }); g.rotateX(Math.PI / 2); return paint(g, '#e6e8ea'); };
  const stab = (sgn: number) => { const sh = new THREE.Shape(); sh.moveTo(0, 0.08); sh.lineTo(sgn * 0.22, -0.06); sh.lineTo(sgn * 0.22, -0.1); sh.lineTo(0, -0.04); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, 0.02, -0.5); return paint(g, '#e6e8ea'); };
  const fin = new THREE.BoxGeometry(0.014, 0.2, 0.22); fin.translate(0, 0.14, -0.52);
  const eng = (x: number) => { const g = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8); g.rotateX(Math.PI / 2); g.translate(x, -0.05, 0.05); return paint(g, '#8e949b'); };
  return mergeGeometries([paint(fus, '#f4f5f6'), paint(nose, '#d8dadd'), paint(tail, '#f4f5f6'), wing(1), wing(-1), stab(1), stab(-1), paint(fin, '#b5483a'), eng(0.2), eng(-0.2)])!;
}

const dummy = new THREE.Object3D();
const MAX_SHIPS_PER = 36, MAX_PLANES_PER = 7;

interface Route { a: number; b: number; curve: THREE.CatmullRomCurve3; len: number; domestic: boolean }
interface Arc { a: number; b: number; curve: THREE.QuadraticBezierCurve3; mesh: THREE.Mesh; mat: THREE.ShaderMaterial; strength: number }

/** BFS across open water between two port positions; returns a smoothed polyline or null. */
function seaPath(world: World, ax: number, az: number, bx: number, bz: number): THREE.Vector3[] | null {
  const STEP = 2, M = Math.floor((N - 1) / STEP) + 1;
  const water = (i: number, j: number) => { const ii = Math.min(N - 1, i * STEP), jj = Math.min(N - 1, j * STEP); return world.heights[jj * N + ii] < -0.15; };
  const toCell = (x: number, z: number) => [Math.round((x + WS / 2) / STEP), Math.round((z + WS / 2) / STEP)] as const;
  const nearestWater = (x: number, z: number) => {
    const [ci, cj] = toCell(x, z);
    for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci + di, j = cj + dj;
      if (i >= 0 && j >= 0 && i < M && j < M && water(i, j)) return [i, j] as const;
    }
    return null;
  };
  const s = nearestWater(ax, az), t = nearestWater(bx, bz);
  if (!s || !t) return null;
  const prev = new Int32Array(M * M).fill(-2);
  const q = [s[1] * M + s[0]]; prev[q[0]] = -1;
  const goal = t[1] * M + t[0];
  for (let h = 0; h < q.length && prev[goal] === -2; h++) {
    const k = q[h], i = k % M, j = (k / M) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= M || jj >= M || !water(ii, jj)) continue;
      if (di && dj && (!water(i + di, j) || !water(i, j + dj))) continue; // no corner cutting
      const kk = jj * M + ii;
      if (prev[kk] !== -2) continue;
      prev[kk] = k; q.push(kk);
    }
  }
  if (prev[goal] === -2) return null;
  const cells: THREE.Vector3[] = [];
  for (let k = goal; k >= 0; k = prev[k]) cells.push(new THREE.Vector3((k % M) * STEP - WS / 2, 0.12, ((k / M) | 0) * STEP - WS / 2));
  cells.reverse();
  // smooth with moving average so routes hug coast gently instead of zig-zagging
  const sm = cells.map((p, i) => {
    const o = new THREE.Vector3(); let c = 0;
    for (let d = -3; d <= 3; d++) { const pp = cells[Math.min(cells.length - 1, Math.max(0, i + d))]; o.add(pp); c++; }
    return o.multiplyScalar(1 / c);
  });
  const out: THREE.Vector3[] = [new THREE.Vector3(ax, 0.12, az)];
  for (let i = 0; i < sm.length; i += 2) out.push(sm[i]);
  out.push(new THREE.Vector3(bx, 0.12, bz));
  return out;
}

/** Glowing arcs between capitals, instanced cargo ships on sea lanes and planes along the arcs. */
export class TradeLayer {
  group = new THREE.Group();
  arcs: Arc[] = [];
  routes: Route[] = [];
  ships: THREE.InstancedMesh;
  planes: THREE.InstancedMesh;
  private shipState: { route: number; t: number; speed: number; slot: number }[] = [];
  private airportCache: Record<number, boolean> = {}; private airportStamp = -1;
  private planeState: { arc: number; t: number; speed: number; dir: number; slot: number }[] = [];
  private maxFlow = 1;
  private shipRoutes: number[][] = [];

  constructor(world: World, s: SimState) {
    const rnd = mulberry32(31);
    const nn = s.nations.length;
    // arcs between capitals
    for (let a = 0; a < nn; a++) for (let b = a + 1; b < nn; b++) {
      const A = s.regions[s.nations[a].capital], B = s.regions[s.nations[b].capital];
      const pa = new THREE.Vector3(A.cx, heightAt(world, A.cx, A.cz) + 6.5, A.cz), pb = new THREE.Vector3(B.cx, heightAt(world, B.cx, B.cz) + 6.5, B.cz);
      const d = pa.distanceTo(pb);
      const mid = pa.clone().add(pb).multiplyScalar(0.5); mid.y += 8 + d * 0.28;
      const curve = new THREE.QuadraticBezierCurve3(pa, mid, pb);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uA: { value: new THREE.Color('#D4AF37') }, uB: { value: new THREE.Color('#F2D777') }, uStrength: { value: 0 }, uSanc: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uStrength; uniform float uSanc; varying vec2 vUv;
          void main(){
            float pulse = pow(fract(vUv.x*3.0 - uTime*0.22), 3.0);
            vec3 col = mix(uA, uB, vUv.x);
            col = mix(col, vec3(0.95,0.96,0.98), uSanc);
            float dash = mix(1.0, step(0.5, fract(vUv.x*40.0 - uTime*0.5)), uSanc);
            float a = uStrength * (0.28 + 0.9*pulse) * dash;
            gl_FragColor = vec4(col * (0.9 + pulse), a);
          }`,
      });
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.14, 6, false), mat);
      mesh.frustumCulled = false; mesh.visible = false;
      this.group.add(mesh);
      this.arcs.push({ a, b, curve, mesh, mat, strength: 0 });
    }
    // sea lanes: between ports of different nations, plus a domestic coastal lane per nation
    const portsOf = (n: number) => s.regions.filter((r) => r.nation === n && r.port);
    const addRoute = (a: number, b: number, pa: SimState['regions'][number], pb: SimState['regions'][number], domestic: boolean) => {
      const path = seaPath(world, pa.px, pa.pz, pb.px, pb.pz);
      if (!path || path.length < 3) return false;
      const curve = new THREE.CatmullRomCurve3(path, false, 'catmullrom', 0.3);
      this.routes.push({ a, b, curve, len: curve.getLength(), domestic });
      return true;
    };
    for (let a = 0; a < nn; a++) for (let b = a + 1; b < nn; b++) {
      const pairs: [number, SimState['regions'][number], SimState['regions'][number]][] = [];
      for (const x of portsOf(a)) for (const y of portsOf(b)) pairs.push([Math.hypot(x.px - y.px, x.pz - y.pz), x, y]);
      pairs.sort((u, v) => u[0] - v[0]);
      let added = 0;
      for (const [, x, y] of pairs.slice(0, 6)) { if (addRoute(a, b, x, y, false)) { if (++added >= 2) break; } }
    }
    for (let a = 0; a < nn; a++) {
      const ps = portsOf(a); if (ps.length < 2) continue;
      let best: [number, (typeof ps)[number], (typeof ps)[number]] | null = null;
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const d = Math.hypot(ps[i].px - ps[j].px, ps[i].pz - ps[j].pz);
        if (d > 18 && (!best || d > best[0]) && d < 70) best = [d, ps[i], ps[j]];
      }
      if (best) addRoute(a, a, best[1], best[2], true);
    }
    // ships
    this.ships = new THREE.InstancedMesh(shipGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }), Math.max(1, this.routes.length * MAX_SHIPS_PER));
    this.ships.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ships.frustumCulled = false; this.ships.castShadow = true;
    this.routes.forEach((r, ri) => {
      this.shipRoutes[ri] = [];
      for (let k = 0; k < MAX_SHIPS_PER; k++) {
        this.shipState.push({ route: ri, t: rnd(), speed: (0.7 + rnd() * 0.6) * (rnd() < 0.5 ? 1 : -1), slot: k });
        this.ships.setColorAt(ri * MAX_SHIPS_PER + k, new THREE.Color('#e9e4d2').lerp(new THREE.Color(s.nations[rnd() < 0.5 ? r.a : r.b].color), 0.25));
      }
    });
    // planes
    this.planes = new THREE.InstancedMesh(planeGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.5 }), Math.max(1, this.arcs.length * MAX_PLANES_PER));
    this.planes.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.planes.frustumCulled = false;
    this.arcs.forEach((arc, ai) => {
      for (let k = 0; k < MAX_PLANES_PER; k++) {
        this.planeState.push({ arc: ai, t: rnd(), speed: 0.05 + rnd() * 0.04, dir: k % 2 ? 1 : -1, slot: k });
        this.planes.setColorAt(ai * MAX_PLANES_PER + k, new THREE.Color('#ffffff'));
      }
    });
    this.group.add(this.ships, this.planes);
    if (this.ships.instanceColor) this.ships.instanceColor.needsUpdate = true;
    if (this.planes.instanceColor) this.planes.instanceColor.needsUpdate = true;
  }

  update(dt: number, time: number, s: SimState) {
    this.maxFlow = Math.max(1, ...s.tradeFlow.flat()) * 1.0;
    const ref = Math.max(this.maxFlow, 40);
    for (const arc of this.arcs) {
      const flow = s.tradeFlow[arc.a][arc.b];
      const target = Math.min(1, flow / ref);
      arc.strength += (target - arc.strength) * Math.min(1, dt * 2);
      arc.mat.uniforms.uTime.value = time;
      arc.mat.uniforms.uStrength.value = arc.strength * 1.1;
      const sanc = Math.max(s.sanctions[arc.a][arc.b], s.sanctions[arc.b][arc.a]);
      arc.mat.uniforms.uSanc.value += (sanc - arc.mat.uniforms.uSanc.value) * Math.min(1, dt * 3);
      arc.mesh.visible = arc.strength > 0.015 || sanc > 0.05 && flow > 0.5;
    }
    // ships
    const v = new THREE.Vector3(), tan = new THREE.Vector3();
    for (const st of this.shipState) {
      const route = this.routes[st.route];
      const idx = st.route * MAX_SHIPS_PER + st.slot;
      const flow = route.domestic ? s.nations[route.a].gdp * 0.045 : s.tradeFlow[route.a][route.b];
      const count = Math.round(Math.min(1, flow / (route.domestic ? 60 : ref)) * (route.domestic ? 12 : MAX_SHIPS_PER));
      if (st.slot >= count) { dummy.position.set(0, -200, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); this.ships.setMatrixAt(idx, dummy.matrix); continue; }
      st.t += (st.speed * 4.5 / route.len) * dt; st.t = ((st.t % 1) + 1) % 1;
      route.curve.getPointAt(st.t, v); route.curve.getTangentAt(st.t, tan);
      const sign = Math.sign(st.speed) || 1;
      dummy.position.copy(v).add(new THREE.Vector3(-tan.z * 0.35 * sign, 0, tan.x * 0.35 * sign));
      dummy.rotation.set(0, Math.atan2(tan.x * sign, tan.z * sign), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      this.ships.setMatrixAt(idx, dummy.matrix);
    }
    this.ships.instanceMatrix.needsUpdate = true;
    // planes
    for (const st of this.planeState) {
      const arc = this.arcs[st.arc];
      const idx = st.arc * MAX_PLANES_PER + st.slot;
      // international flights need an airport at both ends
      const hasPort = (n: number) => { let c = this.airportCache[n]; if (c === undefined || this.airportStamp !== s.day) c = this.airportCache[n] = s.regions.some((r) => r.nation === n && (r.buildings.airport ?? 0) > 0); return c; };
      const flying = hasPort(arc.a) && hasPort(arc.b);
      const count = flying ? Math.round(Math.min(1, arc.strength * 1.3) * MAX_PLANES_PER) : 0;
      if (st.slot >= count) { dummy.position.set(0, -200, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); this.planes.setMatrixAt(idx, dummy.matrix); continue; }
      st.t = (st.t + st.speed * dt) % 1;
      const t = st.dir > 0 ? st.t : 1 - st.t;
      arc.curve.getPoint(t, v); arc.curve.getTangent(t, tan);
      dummy.position.copy(v); dummy.lookAt(v.x + tan.x * st.dir, v.y + tan.y * st.dir, v.z + tan.z * st.dir); dummy.scale.setScalar(1); dummy.updateMatrix();
      this.planes.setMatrixAt(idx, dummy.matrix);
    }
    this.airportStamp = s.day;
    this.planes.instanceMatrix.needsUpdate = true;
  }
}
