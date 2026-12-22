// Small kit for building vertex-coloured models in code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export class Kit {
  parts: THREE.BufferGeometry[] = [];
  private add(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    if (g.index) g = g.toNonIndexed();
    g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(g);
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
  round(w: number, h: number, d: number, r: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0) { return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, x, y, z, rx, ry, rz); }
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0, rz = 0, seg = 12) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, x, y, z, rx, ry, rz); }
  ring(r: number, t: number, x: number, y: number, z: number, color: number, rx = 0, ry = 0) { return this.add(new THREE.TorusGeometry(r, t, 4, 14), color, x, y, z, rx, ry, 0); }
  build() { return mergeGeometries(this.parts)!; }
}
export const vmat = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...o });
export function mesh(g: THREE.BufferGeometry, m: THREE.Material, shadow = true) { const r = new THREE.Mesh(g, m); r.castShadow = shadow; r.receiveShadow = true; return r; }
