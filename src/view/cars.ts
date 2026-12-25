// Draws every car near the camera: body, glass, wheels that turn and spin, plates, lamps, tire marks, dust and smoke.
// What state a car is in comes from sim/cars.ts; nothing here changes the game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAR, FLAT, GONE, SEATS, WHEELS, spot, type Car } from '../sim/cars.ts';
import { flat } from '../sim/levels.ts';
import type { Player } from '../sim/player.ts';
import { Rng, wrap } from '../sim/rng.ts';
import type { Sim } from '../sim/sim.ts';
import { cellAt } from '../sim/structures.ts';
import type { Fx } from './fx.ts';
import { Kit, mesh, vmat } from './geo.ts';

const RUST = 0x452a1e, DARK = 0x14181b, SEAT = 0x2b2a29;
/** Everything painted but the roof. dead: rusty, with its bonnet up. */
function shellGeo(color: number, dead: boolean) {
  const paint = dead ? new THREE.Color(color).lerp(new THREE.Color(0x6b5140), 0.5).getHex() : color, dim = new THREE.Color(paint).multiplyScalar(0.72).getHex(), k = new Kit();
  k.box(1.5, 0.22, 4.0, 0, 0.36, 0, DARK).round(1.78, 0.3, 4.26, 0.1, 0, 0.55, 0, paint); // floor pan and sills
  k.round(1.74, 0.24, 1.3, 0.09, 0, 0.76, 1.44, paint).round(1.7, 0.26, 0.86, 0.09, 0, 0.77, -1.68, paint); // bonnet and trunk
  if (dead) k.box(1.4, 0.04, 1.0, 0, 1.06, 1.12, dim, -0.62).box(1.3, 0.03, 0.9, 0, 0.885, 1.42, 0x0d0d0d).box(0.62, 0.12, 0.6, 0.05, 0.93, 1.36, 0x35322e, 0, 0.1); else k.box(1.36, 0.02, 1.02, 0, 0.882, 1.4, dim).box(1.2, 0.02, 0.5, 0, 0.9, -1.7, dim);
  for (const a of [-1, 1]) {
    k.round(0.12, 0.34, 2.24, 0.05, a * 0.82, 0.74, -0.22, paint).box(0.02, 0.26, 0.02, a * 0.885, 0.74, -0.34, dim).box(0.03, 0.03, 0.16, a * 0.89, 0.82, -0.12, 0x9a9d9c).box(0.03, 0.03, 0.16, a * 0.89, 0.82, -0.98, 0x9a9d9c); // doors
    for (const v of [WHEELS[0][1], WHEELS[2][1]]) k.cyl(0.42, 0.42, 0.1, a * 0.86, 0.42, v, dim, 0, 0, Math.PI / 2, 18); // arches
    k.round(0.13, 0.11, 0.18, 0.03, a * 0.98, 0.95, 0.66, dim).box(0.34, 0.14, 0.05, a * 0.62, 0.68, 2.13, 0x3a3d3e).box(0.36, 0.13, 0.05, a * 0.62, 0.68, -2.13, 0x3c1210);
  }
  k.box(1.76, 0.15, 0.12, 0, 0.43, 2.12, 0x26292b).box(1.76, 0.15, 0.12, 0, 0.43, -2.12, 0x26292b).box(0.8, 0.12, 0.04, 0, 0.67, 2.14, 0x15181a).box(0.44, 0.11, 0.02, 0, 0.5, -2.19, 0xb9b6a4).box(0.44, 0.11, 0.02, 0, 0.45, 2.19, 0xb9b6a4);
  // Inside
  k.box(1.52, 0.06, 2.2, 0, 0.62, -0.22, 0x1d1c1b).box(1.5, 0.2, 0.24, 0, 0.8, 0.76, 0x1a1a1a);
  for (const [u] of SEATS.slice(0, 2)) k.round(0.5, 0.14, 0.52, 0.05, u, 0.7, 0.05, SEAT).round(0.48, 0.52, 0.12, 0.05, u, 0.92, -0.26, SEAT, -0.16);
  k.round(1.4, 0.14, 0.5, 0.05, 0, 0.7, -0.88, SEAT).round(1.4, 0.44, 0.12, 0.05, 0, 0.9, -1.16, SEAT, -0.16);
  if (dead) { const r = new Rng(color ^ 77); for (let i = 0; i < 16; i++) { const top = i % 2, u = r.range(-0.7, 0.7), v = (r.next() < 0.5 ? r.range(-2, -1.4) : r.range(0.95, 1.95)); if (top) for (let j = 0; j < 4; j++) k.cyl(0.01, r.range(0.06, 0.2), 0.012, u * 0.8 + r.range(-0.14, 0.14), 0.905, v + r.range(-0.14, 0.14), RUST, 0, r.range(0, 3), 0, 7); else k.box(0.012, r.range(0.08, 0.26), r.range(0.15, 0.5), (u > 0 ? 1 : -1) * 0.893, r.range(0.55, 0.85), r.range(-0.85, 0.85), RUST); } }
  return k.build();
}
/** The roof and its pillars, on their own so that they can fade when somebody sits under them. */
function roofGeo(color: number, dead: boolean) {
  const paint = dead ? new THREE.Color(color).lerp(new THREE.Color(0x6b5140), 0.5).getHex() : color, k = new Kit().round(1.42, 0.07, 1.42, 0.03, 0, 1.38, -0.32, paint);
  for (const a of [-1, 1]) k.box(0.06, 0.62, 0.06, a * 0.73, 1.12, 0.6, paint, -0.76, 0, a * -0.12).box(0.05, 0.5, 0.07, a * 0.755, 1.13, -0.36, DARK, 0, 0, a * 0.12).box(0.06, 0.56, 0.1, a * 0.73, 1.13, -1.15, paint, 0.52, 0, a * 0.12);
  if (dead) { const r = new Rng(color ^ 5); for (let i = 0; i < 9; i++) k.cyl(0.02, r.range(0.07, 0.24), 0.012, (i < 5 ? 0.3 : -0.35) + r.range(-0.2, 0.2), 1.418, (i < 5 ? -0.6 : 0.05) + r.range(-0.2, 0.2), RUST, 0, r.range(0, 3), 0, 7); } return k.build();
}
const glassGeo = () => { const k = new Kit(); k.box(1.4, 0.64, 0.015, 0, 1.12, 0.62, 0x8fa3aa, -0.76).box(1.38, 0.56, 0.015, 0, 1.13, -1.17, 0x8fa3aa, 0.52); for (const a of [-1, 1]) k.box(0.012, 0.42, 0.88, a * 0.765, 1.12, 0.1, 0x8fa3aa, 0, 0, a * 0.12).box(0.012, 0.42, 0.7, a * 0.765, 1.12, -0.74, 0x8fa3aa, 0, 0, a * 0.12); return k.build(); };
const wheelGeo = (soft: boolean) => { const k = new Kit(), r = soft ? 0.29 : 0.33; k.cyl(r, r, 0.22, 0, 0, 0, 0x121213, 0, 0, Math.PI / 2, 18).cyl(0.19, 0.19, 0.235, 0, 0, 0, 0x74787a, 0, 0, Math.PI / 2, 12).cyl(0.06, 0.06, 0.25, 0, 0, 0, 0x2a2c2d, 0, 0, Math.PI / 2, 8); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; k.box(0.242, 0.05, 0.12, 0, Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0x3b3e40, a); } if (soft) k.box(0.27, 0.05, 0.36, 0, -0.27, 0, 0x121213); return k.build(); };
const helmGeo = () => { const k = new Kit().ring(0.17, 0.018, 0, 0, 0, 0x111111).box(0.32, 0.03, 0.02, 0, 0, 0, 0x161616).box(0.1, 0.08, 0.03, 0, 0, 0, 0x1c1c1c); return k.build(); };
/** Steel sheets in the order they go on: both sides, the nose, the back. */
const PLATES = [
  () => new Kit().box(0.05, 0.4, 1.9, 0.93, 0.8, -0.25, 0x5d6468, 0, 0, 0.04).box(0.055, 0.05, 0.3, 0.95, 0.94, 0.4, 0x3d4346).box(0.055, 0.05, 0.3, 0.95, 0.94, -0.9, 0x3d4346).build(),
  () => new Kit().box(0.05, 0.4, 1.9, -0.93, 0.8, -0.25, 0x656b6d, 0, 0, -0.04).box(0.055, 0.05, 0.3, -0.95, 0.94, 0.4, 0x3d4346).box(0.055, 0.05, 0.3, -0.95, 0.94, -0.9, 0x3d4346).build(),
  () => new Kit().box(1.8, 0.36, 0.06, 0, 0.56, 2.24, 0x596063, 0.16).box(0.1, 0.44, 0.1, 0.5, 0.56, 2.28, 0x3d4346).box(0.1, 0.44, 0.1, -0.5, 0.56, 2.28, 0x3d4346).box(1.2, 0.03, 0.9, 0, 0.92, 1.42, 0x656b6d).build(),
  () => new Kit().box(1.7, 0.34, 0.06, 0, 0.62, -2.22, 0x5d6468, -0.1).box(1.3, 0.34, 0.05, 0, 1.1, -1.24, 0x656b6d, 0.52).build(),
];
/** One whole car in a single piece, for scenery. */
export function carGeo(color: number) { const w = WHEELS.map(([u, v]) => { const g = wheelGeo(true); g.translate(u, 0.31, v); return g; }); return mergeGeometries([shellGeo(color, true), roofGeo(color, true), ...w])!; }

/** Where a car is on screen: between two ticks. */
export interface Shown { x: number; z: number; yaw: number; steer: number; speed: number }
interface View { c: Car; g: THREE.Group; roof: THREE.Mesh; look: string; spin: number; roll: number; pitch: number; bounce: number; clear: number; at: Shown; last: { x: number; z: number }[]; puff: number }
const NEAR = 62, MAX = 48, MARKS = 700;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), col = new THREE.Color(), rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class CarView {
  private scene: THREE.Scene; private sim: Sim; private views = new Map<number, View>(); private geos = new Map<string, THREE.BufferGeometry>();
  private paint = vmat({ roughness: 0.58, metalness: 0.12 }); private rusty = vmat({ roughness: 0.92, metalness: 0.05 });
  /** Roofs somebody sits under. */ private clear = vmat({ roughness: 0.58, metalness: 0.12, transparent: true, opacity: 0.2, depthWrite: false });
  private wheel: THREE.InstancedMesh; private soft: THREE.InstancedMesh; private glass: THREE.InstancedMesh; private lens: THREE.InstancedMesh; private tail: THREE.InstancedMesh; private helm: THREE.InstancedMesh; private plates: THREE.InstancedMesh[]; private marks: THREE.InstancedMesh; private mark = 0;
  constructor(scene: THREE.Scene, sim: Sim) {
    this.scene = scene; this.sim = sim; const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, shadow = true) => { const i = new THREE.InstancedMesh(g, m, n); i.castShadow = shadow; i.receiveShadow = true; i.frustumCulled = false; i.count = 0; scene.add(i); return i; };
    const rubber = vmat({ roughness: 0.85 }), lamp = (w: number, z: number) => { const k = new Kit(); for (const a of [-1, 1]) k.box(w, 0.1, 0.03, a * 0.62, 0.68, z, 0xffffff); return k.build(); };
    this.wheel = many(wheelGeo(false), rubber, MAX * 4); this.soft = many(wheelGeo(true), rubber, MAX * 4); this.helm = many(helmGeo(), rubber, MAX, false);
    this.glass = many(glassGeo(), new THREE.MeshStandardMaterial({ color: 0x33444c, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.62, depthWrite: false }), MAX, false);
    this.lens = many(lamp(0.28, 2.17), new THREE.MeshBasicMaterial(), MAX, false); this.tail = many(lamp(0.3, -2.17), new THREE.MeshBasicMaterial(), MAX, false); for (const i of [this.lens, this.tail]) i.setColorAt(0, col.set(0));
    this.plates = PLATES.map(f => many(f(), vmat({ roughness: 0.6, metalness: 0.45 }), MAX));
    const strip = new THREE.PlaneGeometry(1, 1); strip.rotateX(-Math.PI / 2); this.marks = many(strip, new THREE.MeshBasicMaterial({ color: 0x0b0a09, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), MARKS, false); this.marks.receiveShadow = false; this.marks.renderOrder = 1;
  }
  private geo(k: string, make: () => THREE.BufferGeometry) { let g = this.geos.get(k); if (!g) this.geos.set(k, g = make()); return g; }
  where(id: number) { return this.views.get(id)?.at ?? null; }
  /** Where the car someone sits in is drawn right now, and which seat they have. */
  seat(p: Player) { const v = p.car >= 0 ? this.views.get(p.car) : null; return v ? { ...v.at, seat: p.seat, ...spot(v.at, ...(SEATS[p.seat] ?? SEATS[0])) } : null; }

  /** a: how far between two ticks. mine: the car this player drives, off: what is still being smoothed out of its position. */
  update(a: number, dt: number, fx: number, fz: number, mine: number, off: { x: number; z: number; yaw: number }, effects: Fx) {
    const { sim } = this, G = sim.garage, keep = new Set<number>(), n = { wheel: 0, soft: 0, glass: 0, helm: 0, lamp: 0 }, plated = [0, 0, 0, 0];
    const near = sim.cars.filter(c => Math.abs(c.x - fx) < NEAR && Math.abs(c.z - fz) < NEAR && !G.gone(c)); if (near.length > MAX) near.sort((b, c) => Math.hypot(b.x - fx, b.z - fz) - Math.hypot(c.x - fx, c.z - fz)).length = MAX;
    for (const c of near) {
      keep.add(c.id); let v = this.views.get(c.id); const look = `${c.color}:${c.dead}`;
      if (!v || v.look !== look) {
        if (v) this.scene.remove(v.g); const mat = c.dead ? this.rusty : this.paint, g = new THREE.Group(), roof = mesh(this.geo('roof' + look, () => roofGeo(c.color, c.dead)), mat); g.add(mesh(this.geo('shell' + look, () => shellGeo(c.color, c.dead)), mat), roof); this.scene.add(g);
        this.views.set(c.id, v = { c, g, roof, look, spin: c.id, roll: 0, pitch: 0, bounce: 0, clear: 0, at: { x: c.x, z: c.z, yaw: c.yaw, steer: 0, speed: 0 }, last: [], puff: 0 });
      }
      const m = c.m, o = c.id === mine ? off : null, at = v.at;
      if (m) { at.x = m.px + (m.x - m.px) * a + (o?.x ?? 0); at.z = m.pz + (m.z - m.pz) * a + (o?.z ?? 0); at.yaw = m.pyaw + wrap(m.yaw - m.pyaw) * a + (o?.yaw ?? 0); at.steer = m.steer; at.speed = m.vx * Math.sin(m.yaw) + m.vz * Math.cos(m.yaw); }
      else { at.x = c.x; at.z = c.z; at.yaw = c.yaw; at.speed = 0; at.steer += (0 - at.steer) * Math.min(1, dt * 4) * (c.m ? 0 : 0.02); }
      // The body leans out of a turn, dives under braking, squats under power and sinks onto a bad wheel.
      const low = (i: number) => c.tires[i] === GONE ? 0.13 : c.tires[i] === FLAT ? 0.05 : 0, L = low(0) + low(2), R = low(1) + low(3), F = low(0) + low(1), B = low(2) + low(3), ease = Math.min(1, dt * 7);
      v.roll += ((m ? Math.max(-0.09, Math.min(0.09, m.w * at.speed * 0.009)) : 0) + (R - L) * 0.28 - v.roll) * ease; v.pitch += ((m ? Math.max(-0.05, Math.min(0.06, -m.lon * 0.007)) : 0) + (F - B) * 0.18 - v.pitch) * ease;
      const ground = sim.groundAt(cellAt(at.x, at.z)), rough = ground === 1 || ground === 3 ? 0.004 : 0.018, going = Math.min(1, Math.abs(at.speed) / 9); v.bounce = going * rough * (Math.sin(v.spin * 1.7) + Math.sin(v.spin * 2.9 + 1)) + (m && Math.abs(at.speed) < 1 && G.driver(c) && !G.fault(c) ? Math.sin(sim.time * 75) * 0.0025 : 0);
      v.g.position.set(at.x, v.bounce - (L + R) * 0.2, at.z); v.g.quaternion.setFromEuler(e.set(v.pitch, at.yaw, v.roll, 'YXZ')); v.g.updateMatrix();
      const inside = m ? G.riders(c).length > 0 : false; v.clear += ((inside ? 1 : 0) - v.clear) * Math.min(1, dt * 6); v.roof.material = v.clear > 0.5 ? this.clear : c.dead ? this.rusty : this.paint; v.roof.castShadow = v.clear <= 0.5;
      const body = v.g.matrix; if (c.glass > 0 && v.clear <= 0.5) this.glass.setMatrixAt(n.glass++, body);
      this.helm.setMatrixAt(n.helm++, m4.compose(p3.set(SEATS[0][0], 0.95, 0.5), q.setFromEuler(e.set(-0.5, 0, -at.steer * 2.6, 'XYZ')), s3).premultiply(body));
      for (let i = 0; i < c.plates; i++) this.plates[i].setMatrixAt(plated[i]++, body);
      const lit = c.lights, brake = m ? m.brake > 0.2 && Math.abs(at.speed) > 0.3 : false; this.lens.setMatrixAt(n.lamp, body); this.lens.setColorAt(n.lamp, lit ? col.setRGB(3.4, 3.2, 2.7) : col.setRGB(0.5, 0.5, 0.46)); this.tail.setMatrixAt(n.lamp, body); this.tail.setColorAt(n.lamp++, brake ? col.setRGB(3, 0.12, 0.08) : lit ? col.setRGB(0.9, 0.05, 0.03) : col.setRGB(0.2, 0.03, 0.025));
      v.spin += at.speed * dt / 0.33;
      WHEELS.forEach(([u, w], i) => { if (c.tires[i] === GONE) return; const s = spot(at, u, w), im = c.tires[i] === FLAT ? this.soft : this.wheel; im.setMatrixAt(c.tires[i] === FLAT ? n.soft++ : n.wheel++, m4.compose(p3.set(s.x, c.tires[i] === FLAT ? 0.29 : 0.33, s.z), q.setFromEuler(e.set(c.tires[i] === FLAT ? 0 : v!.spin, at.yaw + (i < 2 ? at.steer : 0), 0, 'YXZ')), s3)); });
      if (dt > 0) this.dirt(v, m, ground, dt, effects);
    }
    for (const [id, v] of this.views) if (!keep.has(id)) { this.scene.remove(v.g); this.views.delete(id); }
    const done = (i: THREE.InstancedMesh, k: number) => { i.count = k; i.instanceMatrix.needsUpdate = true; if (i.instanceColor) i.instanceColor.needsUpdate = true; };
    done(this.wheel, n.wheel); done(this.soft, n.soft); done(this.glass, n.glass); done(this.helm, n.helm); done(this.lens, n.lamp); done(this.tail, n.lamp); this.plates.forEach((i, k) => done(i, plated[k]));
  }
  /** Tire marks, dust, exhaust, and smoke from a battered engine. */
  private dirt(v: View, m: Car['m'], ground: number, dt: number, fx: Fx) {
    const { c, at } = v, fast = Math.abs(at.speed), hard = ground === 1 || ground === 3 || ground === 6;
    if (c.hull < CAR.smokes && c.hull > 0 && !c.dead && Math.random() < dt * (3 + (CAR.smokes - c.hull) * 0.35)) { const s = spot(at, rnd(-0.4, 0.4), 1.5); fx.soft.add(s.x, 0.95, s.z, rnd(-0.1, 0.25), rnd(0.6, 1.2), rnd(-0.1, 0.1), 0.2, rnd(1, 2), 0x4a4947, 0.2, -0.03, 0.7, 0.6); }
    if (!m) { v.last.length = 0; return; }
    if (m.gas && Math.random() < dt * (fast < 4 ? 14 : 5)) { const s = spot(at, -0.55, -2.2); fx.soft.add(s.x, 0.32, s.z, rnd(-0.2, 0.2), rnd(0.1, 0.3), rnd(-0.2, 0.2), 0.09, rnd(0.5, 1), 0x6b6a66, 0.12, -0.02, 1.5, 0.5); }
    for (let i = 0; i < 2; i++) {
      const s = spot(at, ...WHEELS[i + 2]), was = v.last[i], d = was ? Math.hypot(s.x - was.x, s.z - was.z) : 0, slide = m.skid > 0.25 && fast + Math.abs(m.w) > 1;
      if (slide && was && d > 0.12 && d < 1.5) { this.marks.setMatrixAt(this.mark, m4.compose(p3.set((s.x + was.x) / 2, 0.018, (s.z + was.z) / 2), q.setFromEuler(e.set(0, Math.atan2(s.x - was.x, s.z - was.z), 0)), new THREE.Vector3(0.19, 1, d + 0.04))); this.mark = (this.mark + 1) % MARKS; this.marks.count = Math.max(this.marks.count, this.mark || MARKS); this.marks.instanceMatrix.needsUpdate = true; }
      if (!was || d > 0.12) v.last[i] = { x: s.x, z: s.z };
      if (slide && Math.random() < dt * 26 * m.skid) fx.soft.add(s.x, 0.15, s.z, rnd(-0.5, 0.5), rnd(0.2, 0.7), rnd(-0.5, 0.5), 0.3, rnd(0.7, 1.5), hard ? 0xa5a39d : 0x5f5140, 0.2, -0.02, 1.4, 1.1);
      if (!hard && fast > 4 && Math.random() < dt * fast * 1.1) fx.soft.add(s.x, 0.15, s.z, rnd(-0.6, 0.6), rnd(0.2, 0.9), rnd(-0.6, 0.6), 0.25, rnd(0.8, 1.7), 0x5f5140, 0.2, -0.01, 1.2, 0.9);
    }
  }
}
