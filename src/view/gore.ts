// What the dead leave behind on screen: blood soaked into the ground, flies over what has lain too long, and the dev tools' ring
// for how far it smells. The rules are in sim/gore.ts; burning bodies are drawn with the other flames in fire.ts.
import * as THREE from 'three';
import { flat, level, STOREY } from '../sim/levels.ts';
import type { Sim } from '../sim/sim.ts';
import { opt } from '../settings.ts';
import { ceiling, shown, up } from './storeys.ts';
import type { Fx } from './fx.ts';

/** Stains drawn at once; swarms and flies in each; metres from the camera; seconds something lies before flies find it. */
const STAINS = 256, SWARMS = 6, EACH = 7, SEEN = 34, ROT = 20;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const FRESH = new THREE.Color(0x3a0403), OLD = new THREE.Color(0x24150b), col = new THREE.Color();

export class GoreView {
  /** Dev tools: ring the ground as far as the smell here carries. */
  smell = false;
  /** Where flies are buzzing, for the sound. */
  swarms: { x: number; z: number; k: number }[] = [];
  private marks: THREE.InstancedMesh; private alpha = new THREE.InstancedBufferAttribute(new Float32Array(STAINS), 1);
  private flies: THREE.Points; private at = new Float32Array(SWARMS * EACH * 3); private ring: THREE.LineLoop;
  /** When each stain and body was first seen; and whether the fresh puddle under a stain has been taken away. */
  private seen = new Map<number, { t: number; x: number; z: number; wiped: boolean }>(); private lain = new Map<number, number>();
  private wait = 0; private think = 0;
  constructor(scene: THREE.Scene, fx: Fx) {
    // The same shape and blotch as the puddle under a fresh kill (fx.ts), with a strength of its own for each.
    const geo = fx.pools.m.geometry.clone(), mat = (fx.pools.m.material as THREE.MeshLambertMaterial).clone(); geo.setAttribute('iA', this.alpha);
    mat.color.set(0xffffff); mat.clippingPlanes = [ceiling]; mat.polygonOffsetFactor = mat.polygonOffsetUnits = -1;
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float iA; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vA = iA;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n diffuseColor.a *= vA;');
    };
    mat.customProgramCacheKey = () => 'stain';
    this.marks = new THREE.InstancedMesh(geo, mat, STAINS); this.marks.frustumCulled = false; this.marks.receiveShadow = true; this.marks.setColorAt(0, FRESH); this.marks.count = 0; scene.add(this.marks);
    const pts = new THREE.BufferGeometry(); pts.setAttribute('position', new THREE.BufferAttribute(this.at, 3)); pts.setDrawRange(0, 0);
    this.flies = new THREE.Points(pts, new THREE.PointsMaterial({ color: 0x080806, size: 0.04 })); this.flies.frustumCulled = false; scene.add(this.flies);
    const loop = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, (_, i) => new THREE.Vector3(Math.cos(i / 96 * 6.2832), 0, Math.sin(i / 96 * 6.2832))));
    this.ring = new THREE.LineLoop(loop, new THREE.LineBasicMaterial({ color: 0xd4513d, transparent: true, opacity: 0.8, depthTest: false })); this.ring.frustumCulled = false; this.ring.visible = false; scene.add(this.ring);
  }
  /** fx0, fz0: the camera focus as drawn. eye: whose nose the dev ring asks. */
  update(sim: Sim, dt: number, fx0: number, fz0: number, day: number, rain: number, eye: { x: number; z: number }, fx: Fx) {
    const t = sim.time, G = sim.gore, close = (x: number, z: number) => Math.abs(flat(x) - fx0) < SEEN && Math.abs(z - fz0) < SEEN && shown(x, z);
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.1; let n = 0;
      for (const s of G.stains.values()) {
        let m = this.seen.get(s.id); if (!m) this.seen.set(s.id, m = { t, x: s.x, z: s.z, wiped: false });
        const age = t - m.t; if (!m.wiped && age > 25) { m.wiped = true; this.wipe(fx, s.x, s.z); } // from here on the stain ages for both
        if (n >= STAINS || !close(s.x, s.z)) continue;
        const size = (0.8 + 1.5 * Math.sqrt(Math.min(3, Math.max(0, s.str)))) * Math.min(1, 0.35 + age / 4), wet = Math.max(0, Math.min(1, (s.str - 0.15) / 0.6));
        this.marks.setMatrixAt(n, m4.compose(p3.set(flat(s.x), up(s.x, s.z) + 0.0068, s.z), q.setFromAxisAngle(UP, s.id * 2.4 % 6.283), s3.set(size, 1, size)));
        this.marks.setColorAt(n, col.copy(OLD).lerp(FRESH, wet)); this.alpha.array[n++] = Math.max(0, Math.min(0.92, s.str * 2.2));
      }
      for (const [id, m] of this.seen) if (!G.stains.has(id)) { if (!m.wiped) this.wipe(fx, m.x, m.z); this.seen.delete(id); } // washed away
      this.marks.count = n; this.marks.visible = n > 0; if (n) this.marks.instanceMatrix.needsUpdate = this.marks.instanceColor!.needsUpdate = this.alpha.needsUpdate = true;
    }
    // Flies: by day, out of the rain, never at Lowest.
    if ((this.think -= dt) <= 0) {
      this.think = 0.3; this.swarms.length = 0;
      for (const id of this.lain.keys()) if (!G.bodies.has(id)) this.lain.delete(id);
      for (const b of G.bodies.values()) if (!this.lain.has(b.id)) this.lain.set(b.id, t);
      if (day > 0.35 && rain < 0.1 && opt('quality') !== 'lowest') {
        const list: { x: number; z: number; k: number }[] = [];
        for (const b of G.bodies.values()) if (b.blood > 0.5 && !b.burn && t - this.lain.get(b.id)! > ROT && close(b.x, b.z)) list.push({ x: b.x, z: b.z, k: b.blood });
        for (const s of G.stains.values()) if (s.str > 0.8 && t - (this.seen.get(s.id)?.t ?? t) > ROT && close(s.x, s.z)) list.push({ x: s.x, z: s.z, k: Math.min(1, s.str) });
        const far = (o: { x: number; z: number }) => Math.hypot(flat(o.x) - fx0, o.z - fz0);
        for (const o of list.sort((a, b) => far(a) - far(b))) if (this.swarms.length < SWARMS && !this.swarms.some(w => Math.hypot(w.x - o.x, w.z - o.z) < 1.5)) this.swarms.push(o);
      }
    }
    let i = 0;
    this.swarms.forEach((w, k) => {
      const x = flat(w.x), y = up(w.x, w.z);
      for (let j = 0; j < EACH; j++, i += 3) { const a = k * 5.1 + j * 2.4, u = t * (2.2 + j % 3 * 0.7) + a, r = 0.18 + (j % 4) * 0.11; this.at[i] = x + Math.cos(u) * r + Math.sin(t * 9 + a) * 0.05; this.at[i + 1] = y + 0.35 + (j % 3) * 0.14 + Math.sin(u * 2.3) * 0.12; this.at[i + 2] = w.z + Math.sin(u * 1.37) * r + Math.cos(t * 11 + a) * 0.05; }
    });
    this.flies.geometry.setDrawRange(0, i / 3); this.flies.visible = i > 0; if (i) this.flies.geometry.attributes.position.needsUpdate = true;
    const r = this.smell ? G.reek(eye.x, eye.z) : null; this.ring.visible = !!r; if (r) { this.ring.position.set(flat(r.x), up(r.x, r.z) + 0.05, r.z); this.ring.scale.set(r.reach, 1, r.reach); }
  }
  private wipe(fx: Fx, x: number, z: number) { fx.pools.wipe(flat(x), z, level(x) ? level(x) * STOREY : up(x, z), 1); }
}
