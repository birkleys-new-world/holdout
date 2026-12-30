// Crows and deer, built from a few boxes each, and the things that are only for nerves: small birds that go
// quiet when the dead are near, far-off calls, rustles, and eyes in the dark. Animals come from sim.wild.list,
// smoothed for co-op's stepped updates.
import * as THREE from 'three';
import { flat } from '../sim/levels.ts';
import type { Sim } from '../sim/sim.ts';
import type { Animal } from '../sim/wildlife.ts';
import type { Audio } from './audio.ts';
import { sinkAt } from './water.ts';

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
const HIDE = mat(0x7a5c42), PALE = mat(0xd9cdb8), DARK = mat(0x2a2320), ANTLER = mat(0xa89272), CROW = mat(0x15161a);
const SHINE = new THREE.MeshBasicMaterial({ color: 0xd8ffb0, toneMapped: false, fog: false });
const EYE = new THREE.SphereGeometry(0.035, 6, 4);
const box = (g: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
  const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.rotation.set(rx, 0, rz); q.castShadow = true; g.add(q); return q;
};
const eyes = (g: THREE.Object3D, x: number, y: number, z: number) => [-x, x].map(u => { const e = new THREE.Mesh(EYE, SHINE); e.position.set(u, y, z); g.add(e); return e; });
interface View { g: THREE.Group; legs: THREE.Object3D[]; neck?: THREE.Group; eyes: THREE.Mesh[]; birds: { g: THREE.Group; wings: THREE.Object3D[]; a: number }[]; flying: number; state: number }

function deer(): View {
  const g = new THREE.Group(), legs: THREE.Object3D[] = [];
  box(g, HIDE, 0.42, 0.46, 1.05, 0, 0.95, 0);
  box(g, PALE, 0.3, 0.28, 0.1, 0, 1, -0.55); // the white rump
  for (const [x, z] of [[-0.14, 0.4], [0.14, 0.4], [-0.14, -0.4], [0.14, -0.4]]) { const l = new THREE.Group(); l.position.set(x, 0.75, z); box(l, DARK, 0.09, 0.75, 0.1, 0, -0.37, 0); g.add(l); legs.push(l); }
  const neck = new THREE.Group(); neck.position.set(0, 1.08, 0.48);
  box(neck, HIDE, 0.18, 0.55, 0.2, 0, 0.22, 0.1, 0.45);
  box(neck, HIDE, 0.22, 0.22, 0.38, 0, 0.52, 0.32);
  box(neck, DARK, 0.12, 0.1, 0.1, 0, 0.48, 0.55);
  for (const s of [-1, 1]) { box(neck, ANTLER, 0.05, 0.45, 0.05, s * 0.16, 0.82, 0.2, -0.2, -s * 0.5); box(neck, ANTLER, 0.04, 0.24, 0.04, s * 0.28, 1.0, 0.24, 0.6, -s * 0.2); }
  g.add(neck);
  return { g, legs, neck, eyes: eyes(neck, 0.12, 0.56, 0.48), birds: [], flying: 0, state: 0 };
}
function flock(a: Animal): View {
  const g = new THREE.Group(), birds: View['birds'] = [];
  for (let i = 0; i < a.n; i++) {
    const b = new THREE.Group(), turn = i * 2.4 + a.id, r = 0.35 + (i % 3) * 0.4, wings: THREE.Object3D[] = [];
    box(b, CROW, 0.16, 0.15, 0.32, 0, 0.14, 0); box(b, CROW, 0.11, 0.11, 0.12, 0, 0.25, 0.18); box(b, DARK, 0.04, 0.04, 0.09, 0, 0.24, 0.28);
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(s * 0.07, 0.17, 0); box(w, CROW, 0.3, 0.025, 0.18, s * 0.15, 0, 0); w.rotation.z = -s * 1.35; b.add(w); wings.push(w); }
    // In a line along a roof ridge, or scattered on the ground.
    const along = (i - (a.n - 1) / 2) * 0.45;
    b.position.set(a.y ? Math.sin(a.yaw) * along : Math.sin(turn) * r, 0, a.y ? Math.cos(a.yaw) * along : Math.cos(turn) * r); b.rotation.y = turn * 1.7; g.add(b);
    b.userData.at = b.position.clone();
    birds.push({ g: b, wings, a: turn });
  }
  return { g, legs: [], eyes: [], birds, flying: 0, state: 0 };
}

export class WildlifeView {
  private views = new Map<number, View>(); private scene: THREE.Scene; private audio: Audio;
  private watcher = new THREE.Group(); private watching = 0;
  private chirp = 2; private call = 25; private rustle = 8; private look = 15; private hush = 0;
  constructor(scene: THREE.Scene, audio: Audio) { this.scene = scene; this.audio = audio; eyes(this.watcher, 0.07, 0, 0); this.watcher.visible = false; scene.add(this.watcher); }
  update(sim: Sim, dt: number, time: number, visible: (x: number, z: number) => boolean, fx: number, fz: number, dark: boolean) {
    const seen = new Set<number>(), k = Math.min(1, dt * 12);
    for (const a of sim.wild.list) {
      seen.add(a.id);
      let v = this.views.get(a.id);
      if (!v) { v = a.kind === 'deer' ? deer() : flock(a); v.g.position.set(a.x, a.y, a.z); v.g.rotation.y = a.kind === 'deer' ? a.yaw : 0; this.scene.add(v.g); this.views.set(a.id, v); }
      v.g.visible = visible(a.x, a.z) || (a.kind === 'birds' && (a.state === 1 || a.y > 0)); // birds up high show over anything
      if (a.kind === 'deer') {
        const g = v.g, moved = Math.hypot(a.x - g.position.x, a.z - g.position.z);
        g.position.x += (a.x - g.position.x) * k; g.position.z += (a.z - g.position.z) * k; g.position.y = -sinkAt(a.x, a.z);
        g.rotation.y += Math.atan2(Math.sin(a.yaw - g.rotation.y), Math.cos(a.yaw - g.rotation.y)) * k;
        const swing = a.state === 2 || moved < 0.005 ? 0 : a.state === 1 ? 0.8 : 0.3, rate = a.state === 1 ? 15 : 5;
        v.legs.forEach((l, i) => { l.rotation.x = Math.sin(time * rate + (i === 0 || i === 3 ? 0 : Math.PI)) * swing; });
        v.neck!.rotation.x = a.state === 0 && moved < 0.005 && Math.sin(time * 0.5 + a.id * 2) > -0.2 ? 1.5 : 0; // head down grazing, up when it watches
        for (const e of v.eyes) e.visible = dark && a.state !== 1;
        if (dark && a.state === 2 && Math.hypot(a.x - fx, a.z - fz) < 34) v.g.visible = true; // you catch its eyes first
      } else {
        v.g.position.set(a.x, a.y, a.z); v.flying = a.state === 1 ? v.flying + dt : 0;
        for (const b of v.birds) {
          const t = v.flying, away = a.yaw + Math.sin(b.a * 3) * 0.9, out = t * (4 + Math.sin(b.a) * 1.5), at = b.g.userData.at as THREE.Vector3;
          b.g.position.set(at.x + Math.sin(away) * out, t ? Math.min(t * 3.5, 9) : Math.max(0, Math.sin(time * 3 + b.a * 5) - 0.8) * 0.3, at.z + Math.cos(away) * out);
          if (t) b.g.rotation.y = away;
          b.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (t ? Math.sin(time * 26 + b.a) * 0.9 : 1.35); });
        }
      }
    }
    for (const [id, v] of this.views) if (!seen.has(id)) { this.scene.remove(v.g); v.g.traverse(o => { if (o instanceof THREE.Mesh && o.geometry !== EYE) o.geometry.dispose(); }); this.views.delete(id); }
    this.nerves(sim, dt, fx, fz, dark);
  }
  /** Nothing here touches the game: sounds and a pair of eyes, on this computer only. */
  private nerves(sim: Sim, dt: number, fx: number, fz: number, dark: boolean) {
    const around = (min: number, max: number) => { const t = Math.random() * 6.3, d = min + Math.random() * (max - min); return [fx + Math.sin(t) * d, fz + Math.cos(t) * d] as const; };
    // Small birds sing until the dead come close; then the woods go silent, and stay so for a while.
    this.hush = sim.zombies.some(z => Math.hypot(flat(z.x) - fx, z.z - fz) < 24) ? 8 : Math.max(0, this.hush - dt);
    if ((this.chirp -= dt) <= 0) { this.chirp = 1 + Math.random() * 4; if (!dark && !this.hush) this.audio.chirp(...around(6, 16)); }
    if ((this.call -= dt) <= 0) { this.call = 35 + Math.random() * 60; this.audio.farCall(...around(14, 22), dark); }
    if ((this.rustle -= dt) <= 0) { this.rustle = 9 + Math.random() * (dark ? 14 : 30); this.audio.rustle(...around(5, 11), 1 + Math.random() * 2); }
    this.watching -= dt;
    if ((this.look -= dt) <= 0) {
      this.look = 20 + Math.random() * 30;
      const [x, z] = around(17, 26);
      if (dark && sim.nav.isOpen(x, z) && !sim.indoors(x, z)) { this.watcher.position.set(x, 0.5 + Math.random() * 0.8, z); this.watcher.rotation.y = Math.atan2(fx - x, fz - z); this.watching = 6; }
    }
    const w = this.watcher.position;
    if (Math.hypot(w.x - fx, w.z - fz) < 14) this.watching = 0; // come closer and there is nothing there
    this.watcher.visible = dark && this.watching > 0 && Math.sin(this.watching * 2.3) > -0.92; // it blinks
  }
}
