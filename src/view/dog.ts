// The base dog: a northern sled dog built from rounded shapes, with a thick ruff, a curled tail and pricked ears. Dogs come
// from sim.dogs.list, smoothed for co-op's stepped updates. A pose is a handful of angles, and each one eases to its target.
import * as THREE from 'three';
import type { Dog, DogSound } from '../sim/dog.ts';
import { flat } from '../sim/levels.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { DOG_CALLS, warning } from './dogcalls.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { shown, up } from './storeys.ts';
import { sinkAt } from './water.ts';

/** coat: sides and legs. saddle: along the back. pale: mask, chest, belly, paws. Grey husky, red laika, black and white. */
export const COATS = [{ coat: 0x74777b, saddle: 0x2c2e33, pale: 0xe9e5da }, { coat: 0xb06c32, saddle: 0x6a381c, pale: 0xefe0c2 }, { coat: 0x2d2d32, saddle: 0x131316, pale: 0xd9d6cf }];
type Coat = typeof COATS[number];
const BLK = 0x17171a, COLLAR = 0xa3261c, INNER = 0x8d6a62;
const MAT = vmat({ roughness: 0.95 }), ROPE = new THREE.MeshStandardMaterial({ color: 0xb99c63, roughness: 1 });
const LINK = new THREE.CylinderGeometry(0.018, 0.018, 1, 5), LINKS = 8, UP = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();

/** An egg shape painted vertex by vertex from which way its surface faces, so the markings run softly into each other. */
function egg(k: Kit, w: number, h: number, d: number, x: number, y: number, z: number, paint: number | ((nx: number, ny: number, nz: number) => number), tilt = 0, yaw = 0) {
  const g = new THREE.SphereGeometry(1, 14, 10).toNonIndexed(), p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { col.set(typeof paint === 'number' ? paint : paint(p.getX(i), p.getY(i), p.getZ(i))); col.toArray(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.scale(w / 2, h / 2, d / 2); g.computeVertexNormals(); g.rotateX(tilt); g.rotateY(yaw); g.translate(x, y, z); k.parts.push(g); return k;
}
const part = (parent: THREE.Object3D, k: Kit | null, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); if (k) g.add(mesh(k.build(), MAT)); parent.add(g); return g; };

export interface Rig {
  g: THREE.Group; torso: THREE.Group; chest: THREE.Group; hips: THREE.Group; neck: THREE.Group; head: THREE.Group; jaw: THREE.Group; tail: THREE.Group;
  ears: THREE.Group[]; legs: THREE.Group[]; knees: THREE.Group[]; hackles: THREE.Group; collar: THREE.Object3D;
}
/** Faces +z, about 0.6 m at the shoulder. Legs are front left, front right, back left, back right. */
export function dogModel(look: number): Rig {
  const c: Coat = COATS[Math.abs(Math.floor(look)) % COATS.length], g = new THREE.Group(), torso = part(g, null, 0, 0.45, 0);
  const back = (nx: number, ny: number) => ny > 0.55 && Math.abs(nx) < 0.72 ? c.saddle : ny < -0.35 ? c.pale : c.coat;
  const chest = part(torso, egg(egg(new Kit(), 0.34, 0.36, 0.46, 0, 0, 0.13, back), 0.25, 0.27, 0.2, 0, -0.04, 0.29, c.pale)), hips = part(torso, egg(egg(new Kit(), 0.28, 0.29, 0.42, 0, 0, -0.13, back), 0.31, 0.28, 0.24, 0, -0.01, -0.22, back));
  // The ruff, then the head on the end of a short thick neck.
  const ruff = egg(new Kit(), 0.31, 0.3, 0.28, 0, 0.05, 0.05, (_x, ny, nz) => ny < -0.1 && nz > -0.2 ? c.pale : ny > 0.6 ? c.saddle : c.coat, -0.6);
  egg(ruff, 0.2, 0.22, 0.26, 0, 0.13, 0.11, (_x, ny) => ny < 0 ? c.pale : c.coat, -0.75);
  ruff.ring(0.105, 0.017, 0, 0.14, 0.12, COLLAR, Math.PI / 2 - 0.75);
  const neck = part(chest, ruff, 0, 0.04, 0.28), collar = part(neck, null, 0, 0.23, 0.08);
  const skull = egg(new Kit(), 0.23, 0.2, 0.22, 0, 0.02, 0.03, (nx, ny, nz) => nz > 0.25 && (ny < 0.15 || Math.abs(nx) < 0.16) ? c.pale : ny > 0.6 ? c.saddle : c.coat);
  egg(skull, 0.12, 0.09, 0.2, 0, -0.012, 0.15, (_x, ny) => ny > 0.75 ? c.coat : c.pale); egg(skull, 0.055, 0.045, 0.04, 0, 0.005, 0.25, BLK);
  for (const s of [-1, 1]) { egg(skull, 0.034, 0.03, 0.028, s * 0.058, 0.055, 0.122, BLK); egg(skull, 0.04, 0.024, 0.026, s * 0.055, 0.086, 0.112, c.pale); egg(skull, 0.1, 0.11, 0.1, s * 0.07, -0.025, 0.04, c.pale); }
  const head = part(neck, skull, 0, 0.2, 0.17), jaw = part(head, egg(new Kit(), 0.085, 0.04, 0.16, 0, -0.01, 0.075, c.pale), 0, -0.055, 0.07);
  const ears = [-1, 1].map(s => part(head, new Kit().cyl(0.004, 0.055, 0.125, 0, 0.06, 0, c.saddle, 0, 0, 0, 7).cyl(0.002, 0.032, 0.085, 0, 0.048, 0.024, INNER, 0, 0, 0, 7), s * 0.072, 0.095, 0));
  // The tail curls up and over the back, pale on its underside, which the curl turns to the sky.
  const curl = new Kit(); [[0, 0.02, -0.05, 0.11], [0, 0.085, -0.1, 0.13], [0, 0.165, -0.1, 0.14], [0.02, 0.22, -0.04, 0.13], [0.04, 0.22, 0.04, 0.11], [0.06, 0.18, 0.09, 0.08]].forEach(([x, y, z, r], i) => egg(curl, r, r, r * 1.15, x, y, z, i > 2 ? c.pale : i ? c.coat : c.saddle));
  const tail = part(hips, curl, 0, 0.07, -0.3);
  const spikes = new Kit(); for (let i = 0; i < 7; i++) spikes.cyl(0.002, 0.032, 0.09, (i % 2 ? 0.018 : -0.018), 0.19 - i * 0.008, 0.28 - i * 0.075, c.saddle, -0.45, 0, 0, 5);
  const hackles = part(chest, spikes); hackles.visible = false;
  const legs: THREE.Group[] = [], knees: THREE.Group[] = [];
  for (const [parent, x, z, front] of [[chest, -0.11, 0.22, 1], [chest, 0.11, 0.22, 1], [hips, -0.11, -0.24, 0], [hips, 0.11, -0.24, 0]] as [THREE.Group, number, number, number][]) {
    const leg = part(parent, egg(new Kit(), front ? 0.1 : 0.13, 0.26, front ? 0.12 : 0.17, 0, -0.09, 0, c.coat), x, -0.04, z);
    const shin = egg(new Kit().cyl(0.034, 0.027, 0.17, 0, -0.085, 0, front ? c.pale : c.coat, 0, 0, 0, 8), 0.085, 0.055, 0.12, 0, -0.185, 0.022, c.pale);
    knees.push(part(leg, shin, 0, -0.2, 0)); legs.push(leg);
  }
  return { g, torso, chest, hips, neck, head, jaw, tail, ears, legs, knees, hackles, collar };
}

/** y: height of the body. pitch: nose down. roll: onto its side. bend: curled round. neck, turn, head: down and sideways. ears: forward. tail, wrap: let down and round. f, fk, b, bk: front and back legs and their knees. splay: feet apart. */
export interface Pose { y: number; pitch: number; roll: number; bend: number; neck: number; turn: number; head: number; ears: number; tail: number; wrap: number; f: number; fk: number; b: number; bk: number; splay: number }
export const POSES: Record<'rest' | 'idle' | 'walk' | 'alert' | 'alarm' | 'dead', Pose> = {
  rest: { y: 0.18, pitch: 0, roll: 0, bend: 0.62, neck: 0.95, turn: 0.75, head: -0.35, ears: -0.25, tail: 1.9, wrap: 1.1, f: -1.5, fk: 0.05, b: -1.25, bk: 2.4, splay: 0.08 },
  idle: { y: 0.45, pitch: 0, roll: 0, bend: 0, neck: 0.05, turn: 0, head: 0, ears: 0, tail: 0, wrap: 0, f: 0, fk: 0, b: -0.06, bk: 0.12, splay: 0 },
  walk: { y: 0.45, pitch: 0.02, roll: 0, bend: 0, neck: 0.22, turn: 0, head: -0.1, ears: -0.1, tail: 0.15, wrap: 0, f: 0, fk: 0, b: 0, bk: 0, splay: 0 },
  alert: { y: 0.46, pitch: -0.07, roll: 0, bend: 0, neck: -0.38, turn: 0, head: 0.28, ears: 0.3, tail: -0.1, wrap: 0, f: -0.08, fk: 0, b: 0.06, bk: 0, splay: 0.06 },
  alarm: { y: 0.37, pitch: 0.12, roll: 0, bend: 0, neck: 0.42, turn: 0, head: -0.42, ears: -0.75, tail: 0.85, wrap: 0, f: -0.42, fk: 0.08, b: 0.12, bk: 0.65, splay: 0.2 },
  dead: { y: 0.17, pitch: 0, roll: Math.PI / 2, bend: 0.1, neck: 0.4, turn: -0.4, head: 0.15, ears: -0.6, tail: 1.5, wrap: -0.2, f: -0.5, fk: 0.25, b: 0.3, bk: 0.4, splay: -0.1 },
};
interface View { rig: Rig; pose: Pose; x: number; z: number; yaw: number; stride: number; gait: number; say: DogSound; said: number; rope: THREE.Group }
/** 0 to 1 and back: how far into a bark the dog is, t seconds into the bout. */
export const jerk = (say: DogSound, t: number) => { const c = DOG_CALLS[say]; let k = 0; for (const at of c.at) { const u = (t - at) / c.dur; if (u > 0 && u < 1) k = Math.max(k, Math.sin(Math.sqrt(u) * Math.PI)); } return k; };

export class DogView {
  views = new Map<number, View>(); private scene: THREE.Scene;
  constructor(scene: THREE.Scene) { this.scene = scene; }
  /** It moves with what it says. */
  onEvent(e: SimEvent) { if (e.t !== 'dog') return; const v = this.views.get(e.id); if (v) { v.say = e.say; v.said = 0; } }
  /** alpha and off draw the one holding the rope where PlayerView draws them; off is our own correction in co-op. */
  update(sim: Sim, dt: number, time: number, visible: (x: number, z: number, low?: boolean) => boolean, alpha = 1, own = 0, off = { x: 0, z: 0 }) {
    const seen = new Set<number>(), k = Math.min(1, dt * 12), ease = Math.min(1, dt * 7);
    for (const d of sim.dogs.list) {
      seen.add(d.id);
      let v = this.views.get(d.id); if (!v) v = this.add(d);
      // Stairs, cars and dev jumps are not a run across the map.
      const jump = Math.hypot(d.x - v.x, d.z - v.z) > 4, px = v.x, pz = v.z;
      v.x = jump ? d.x : v.x + (d.x - v.x) * k; v.z = jump ? d.z : v.z + (d.z - v.z) * k; v.yaw += Math.atan2(Math.sin(d.yaw - v.yaw), Math.cos(d.yaw - v.yaw)) * (jump ? 1 : k);
      const moved = jump ? 0 : Math.hypot(v.x - px, v.z - pz), dead = d.state === 'dead';
      v.stride += moved / 0.7 * Math.PI * 2; if (dt > 0) v.gait += ((dead ? 0 : Math.min(1, moved / dt / 0.9)) - v.gait) * Math.min(1, dt * 10);
      const going = !dead && v.gait > 0.15, mood = dead ? 'dead' : d.mood === 'alarm' || d.mood === 'alert' ? d.mood : going ? 'walk' : d.mood === 'walk' ? 'idle' : d.mood;
      const to = POSES[mood], s = v.pose; for (const key in to) { const n = key as keyof Pose; s[n] += (to[n] - s[n]) * ease; }
      v.said += dt; const woof = dead || !warning(v.say) && v.say !== 'happy' && v.say !== 'hush' ? 0 : jerk(v.say, v.said);
      this.bend(v, s, woof, time + d.id * 1.7, mood);
      const q = d.state === 'lead' && d.by ? sim.players.get(d.by) : undefined, riding = !!q && q.car >= 0;
      const r = v.rig; r.g.position.set(flat(v.x), up(v.x, v.z) - sinkAt(v.x, v.z), v.z); r.g.rotation.y = v.yaw;
      r.g.visible = !riding && shown(v.x, v.z) && visible(d.x, d.z, true);
      v.rope.visible = !!q && r.g.visible;
      if (q && v.rope.visible) {
        const mine = d.by === own, x = q.px + (q.x - q.px) * alpha + (mine ? off.x : 0), z = q.pz + (q.z - q.pz) * alpha + (mine ? off.z : 0);
        r.g.updateMatrixWorld(true); r.collar.getWorldPosition(A); B.set(flat(x), up(x, z) + q.high - sinkAt(x, z) + 0.92 - q.crouch * 0.3, z); this.hang(v.rope, A, B);
      }
    }
    for (const [id, v] of this.views) if (!seen.has(id)) { this.scene.remove(v.rig.g, v.rope); v.rig.g.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); this.views.delete(id); }
  }
  private add(d: Dog) {
    const rig = dogModel(d.look), rope = new THREE.Group(); for (let i = 0; i < LINKS; i++) { const m = new THREE.Mesh(LINK, ROPE); m.castShadow = true; rope.add(m); } rope.visible = false;
    // Already lying or dead when first seen: no falling over in front of you.
    const v: View = { rig, rope, pose: { ...POSES[d.state === 'dead' ? 'dead' : d.mood] }, x: d.x, z: d.z, yaw: d.yaw, stride: 0, gait: 0, say: 'hush', said: 99 };
    this.scene.add(rig.g, rope); this.views.set(d.id, v); return v;
  }
  private bend(v: View, s: Pose, woof: number, time: number, mood: keyof typeof POSES) {
    const r = v.rig, live = mood !== 'dead', go = live ? v.gait : 0, breath = live ? Math.sin(time * (mood === 'rest' ? 1.9 : 3.4)) : 0;
    r.torso.position.y = s.y + breath * 0.004 + Math.abs(Math.sin(v.stride)) * 0.018 * go + woof * 0.025; r.torso.rotation.set(s.pitch - woof * 0.14, 0, s.roll);
    r.chest.rotation.y = s.bend; r.hips.rotation.y = -s.bend; r.chest.scale.x = r.hips.scale.x = 1 + breath * 0.012;
    r.neck.rotation.set(s.neck - woof * 0.22, s.turn + (mood === 'idle' ? Math.sin(time * 0.6) * 0.45 : 0), 0); r.head.rotation.x = s.head - woof * 0.38;
    r.jaw.rotation.x = woof * 0.55 + (mood === 'alarm' ? 0.16 : 0);
    r.ears.forEach((e, i) => { e.rotation.set(s.ears, 0, (i ? -1 : 1) * (0.18 + Math.max(0, -s.ears) * 0.6)); });
    r.tail.rotation.set(-s.tail, s.wrap + (mood === 'idle' || mood === 'walk' ? Math.sin(time * 4) * 0.12 : 0), 0);
    r.hackles.visible = mood === 'alarm';
    r.legs.forEach((leg, i) => {
      const front = i < 2, side = i % 2 ? 1 : -1, at = v.stride + (i === 0 || i === 3 ? 0 : Math.PI); // diagonal pairs step together
      leg.rotation.set((front ? s.f : s.b) + Math.sin(at) * 0.45 * go - (live ? r.torso.rotation.x : 0), 0, side * s.splay);
      r.knees[i].rotation.x = (front ? s.fk : s.bk) + Math.max(0, -Math.cos(at)) * 0.75 * go;
    });
  }
  /** A slack rope: short lengths along a curve that sags between the collar and the hand, never into the ground. */
  private hang(rope: THREE.Group, from: THREE.Vector3, to: THREE.Vector3) {
    const len = from.distanceTo(to), sag = Math.max(0, 1.8 - len) * 0.3, floor = Math.min(from.y, to.y) - 0.35;
    const on = (out: THREE.Vector3, t: number) => { out.lerpVectors(from, to, t); out.y = Math.max(floor, out.y - Math.sin(t * Math.PI) * sag); return out; };
    rope.children.forEach((m, i) => { on(C, i / LINKS); on(D, (i + 1) / LINKS); m.position.addVectors(C, D).multiplyScalar(0.5); D.sub(C); m.scale.y = D.length(); m.quaternion.setFromUnitVectors(UP, D.normalize()); });
  }
}
