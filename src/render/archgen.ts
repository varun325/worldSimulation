import * as THREE from 'three';
import { BAY, FLOOR, ROOF_TILE, L } from './facades';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WHITE = new THREE.Color('#ffffff');
const col = (c: string | THREE.Color) => (typeof c === 'string' ? new THREE.Color(c) : c);

interface Face { layer: number; wall?: boolean; color?: string | THREE.Color }

/** Collects textured faces (position, normal, facade UV, tile layer, colour) into one BufferGeometry. */
export class B {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; tile: number[] = []; cols: number[] = [];
  private xf = new THREE.Matrix4(); private nxf = new THREE.Matrix3();
  private tmp = new THREE.Vector3();
  /** Storeys in the main block; lets the layer keep window size constant when a lot is taller or shorter. */
  geometryFloors = 0;

  /** Draw everything emitted inside `fn` translated and rotated about Y. */
  at(x: number, y: number, z: number, rotY: number, fn: () => void) {
    const prev = this.xf.clone();
    this.xf.multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationY(rotY));
    this.nxf.getNormalMatrix(this.xf); fn(); this.xf.copy(prev); this.nxf.getNormalMatrix(this.xf);
  }
  private vtx(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, f: Face) {
    this.tmp.copy(p).applyMatrix4(this.xf); this.pos.push(this.tmp.x, this.tmp.y, this.tmp.z);
    this.tmp.copy(n).applyMatrix3(this.nxf).normalize(); this.nrm.push(this.tmp.x, this.tmp.y, this.tmp.z);
    this.uv.push(u, v); this.tile.push(f.layer, f.wall ? 1 : 0);
    const c = f.color ? col(f.color) : WHITE; this.cols.push(c.r, c.g, c.b);
  }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, uva: number[], uvb: number[], uvc: number[], f: Face, n?: THREE.Vector3) {
    const nn = n ?? new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    this.vtx(a, nn, uva[0], uva[1], f); this.vtx(b, nn, uvb[0], uvb[1], f); this.vtx(c, nn, uvc[0], uvc[1], f);
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uva: number[], uvb: number[], uvc: number[], uvd: number[], f: Face) {
    const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    this.tri(a, b, c, uva, uvb, uvc, f, n); this.tri(a, c, d, uva, uvc, uvd, f, n);
  }
  /** Vertical wall segment between two ground points; U runs along the wall, V in storeys from the ground. */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, f: Face) {
    const len = Math.hypot(x1 - x0, z1 - z0) / BAY, v0 = y0 / FLOOR, v1 = y1 / FLOOR;
    this.quad(V(x0, y0, z0), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z0), [0, v0], [len, v0], [len, v1], [0, v1], { ...f, wall: true });
  }
  /** Box with facade walls, a roof-textured top and no bottom. */
  box(cx: number, y: number, cz: number, w: number, h: number, d: number, wallL: number, roofL: number = L.flatRoof, color?: string | THREE.Color, roofColor?: string | THREE.Color) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y + h, f = { layer: wallL, color };
    this.wall(x0, z1, x1, z1, y, y1, f); this.wall(x1, z0, x0, z0, y, y1, f); this.wall(x1, z1, x1, z0, y, y1, f); this.wall(x0, z0, x0, z1, y, y1, f);
    const rt = ROOF_TILE;
    this.quad(V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), [x0 / rt, z1 / rt], [x1 / rt, z1 / rt], [x1 / rt, z0 / rt], [x0 / rt, z0 / rt], { layer: roofL, color: roofColor ?? color });
  }
  /** Plain solid-coloured box (trim, brass, metal). */
  solid(cx: number, y: number, cz: number, w: number, h: number, d: number, color: string | THREE.Color) { this.box(cx, y, cz, w, h, d, L.plain, L.plain, color); }
  /** Gabled roof over a w×d footprint at height y. Ridge runs along X unless `ridgeZ`. */
  gable(cx: number, y: number, cz: number, w: number, d: number, rise: number, roofL: number, wallL: number, over = 0.05, ridgeZ = false, color?: string | THREE.Color) {
    const rt = ROOF_TILE;
    if (!ridgeZ) {
      const x0 = cx - w / 2 - over, x1 = cx + w / 2 + over, z0 = cz - d / 2 - over, z1 = cz + d / 2 + over, zm = cz, ym = y + rise, sl = Math.hypot(d / 2 + over, rise) / rt, ln = (x1 - x0) / rt;
      this.quad(V(x0, y, z1), V(x1, y, z1), V(x1, ym, zm), V(x0, ym, zm), [0, 0], [ln, 0], [ln, sl], [0, sl], { layer: roofL, color });
      this.quad(V(x1, y, z0), V(x0, y, z0), V(x0, ym, zm), V(x1, ym, zm), [0, 0], [ln, 0], [ln, sl], [0, sl], { layer: roofL, color });
      const gz = d / 2, gf = { layer: wallL, wall: true }, uw = d / BAY, vh = rise / FLOOR, y0v = y / FLOOR;
      this.tri(V(cx + w / 2, y, cz + gz), V(cx + w / 2, y, cz - gz), V(cx + w / 2, ym, cz), [0, y0v], [uw, y0v], [uw / 2, y0v + vh], gf);
      this.tri(V(cx - w / 2, y, cz - gz), V(cx - w / 2, y, cz + gz), V(cx - w / 2, ym, cz), [0, y0v], [uw, y0v], [uw / 2, y0v + vh], gf);
    } else {
      const z0 = cz - d / 2 - over, z1 = cz + d / 2 + over, x0 = cx - w / 2 - over, x1 = cx + w / 2 + over, xm = cx, ym = y + rise, sl = Math.hypot(w / 2 + over, rise) / rt, ln = (z1 - z0) / rt;
      this.quad(V(x1, y, z1), V(x1, y, z0), V(xm, ym, z0), V(xm, ym, z1), [0, 0], [ln, 0], [ln, sl], [0, sl], { layer: roofL, color });
      this.quad(V(x0, y, z0), V(x0, y, z1), V(xm, ym, z1), V(xm, ym, z0), [0, 0], [ln, 0], [ln, sl], [0, sl], { layer: roofL, color });
      const gx = w / 2, gf = { layer: wallL, wall: true }, uw = w / BAY, vh = rise / FLOOR, y0v = y / FLOOR;
      this.tri(V(cx - gx, y, cz + d / 2), V(cx + gx, y, cz + d / 2), V(cx, ym, cz + d / 2), [0, y0v], [uw, y0v], [uw / 2, y0v + vh], gf);
      this.tri(V(cx + gx, y, cz - d / 2), V(cx - gx, y, cz - d / 2), V(cx, ym, cz - d / 2), [0, y0v], [uw, y0v], [uw / 2, y0v + vh], gf);
    }
  }
  /** Hipped roof: four sloping planes meeting at a short ridge. */
  hip(cx: number, y: number, cz: number, w: number, d: number, rise: number, roofL: number, over = 0.05, color?: string | THREE.Color) {
    const x0 = cx - w / 2 - over, x1 = cx + w / 2 + over, z0 = cz - d / 2 - over, z1 = cz + d / 2 + over, rl = Math.max(0, (w - d) / 2), ym = y + rise, rt = ROOF_TILE;
    const ra = V(cx - rl, ym, cz), rb = V(cx + rl, ym, cz), f = { layer: roofL, color }, sl = Math.hypot(d / 2 + over, rise) / rt, ln = (x1 - x0) / rt;
    this.quad(V(x0, y, z1), V(x1, y, z1), rb, ra, [0, 0], [ln, 0], [ln * 0.8, sl], [ln * 0.2, sl], f);
    this.quad(V(x1, y, z0), V(x0, y, z0), ra, rb, [0, 0], [ln, 0], [ln * 0.8, sl], [ln * 0.2, sl], f);
    this.tri(V(x1, y, z1), V(x1, y, z0), rb, [0, 0], [d / rt, 0], [d / 2 / rt, sl], f);
    this.tri(V(x0, y, z0), V(x0, y, z1), ra, [0, 0], [d / rt, 0], [d / 2 / rt, sl], f);
  }
  /** Round/tapered body from a three.js primitive, remapped onto facade UVs. */
  geo(g: THREE.BufferGeometry, f: Face, uScale: number, vScale: number) {
    const ng = g.index ? g.toNonIndexed() : g, p = ng.attributes.position, n = ng.attributes.normal, u = ng.attributes.uv, v1 = new THREE.Vector3(), n1 = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) this.vtx(v1.set(p.getX(i), p.getY(i), p.getZ(i)), n1.set(n.getX(i), n.getY(i), n.getZ(i)), u.getX(i) * uScale, u.getY(i) * vScale, f);
  }
  cyl(cx: number, y: number, cz: number, rTop: number, rBot: number, h: number, layer: number, color?: string | THREE.Color, seg = 14, wall = true) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, false); g.translate(cx, y + h / 2, cz);
    const per = 2 * Math.PI * Math.max(rTop, rBot);
    this.geo(g, { layer, wall, color }, per / BAY, h / FLOOR);
  }
  cone(cx: number, y: number, cz: number, r: number, h: number, layer: number, color?: string | THREE.Color, seg = 12) {
    const g = new THREE.ConeGeometry(r, h, seg); g.translate(cx, y + h / 2, cz); this.geo(g, { layer, color }, r * 4 / ROOF_TILE, h * 2 / ROOF_TILE);
  }
  dome(cx: number, y: number, cz: number, r: number, layer: number, color?: string | THREE.Color) {
    const g = new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(cx, y, cz); this.geo(g, { layer, color }, r * 6 / ROOF_TILE, r * 3 / ROOF_TILE);
  }
  /** Tapered stepped crown / spire. */
  spire(cx: number, y: number, cz: number, r: number, h: number, color: string | THREE.Color) { this.cone(cx, y, cz, r, h, L.plain, color, 6); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aTile', new THREE.Float32BufferAttribute(this.tile, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.cols, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); g.userData.floors = this.geometryFloors;
    return g;
  }
}
