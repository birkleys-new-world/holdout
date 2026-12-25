// What special nights look like from the camera: rain, lightning and lamps going out. Fog is drawn in post.ts.
import * as THREE from 'three';
import type { Sim } from '../sim/sim.ts';
import { STOREY } from '../sim/levels.ts';
import type { Fx } from './fx.ts';

const N = 1300, W = 46, D = 38, TOP = 11, ROOF = 2.8, FALL = 24;

export class Weather {
  /** 0 to 1: how much of each is on screen. They follow the simulation smoothly. */
  fog = 0; storm = 0; out = 0; /** Brightness of the lightning right now. */ flash = 0;
  private boltT = 9; private far = 1;
  private lines: THREE.LineSegments; private at = new Float32Array(N * 3); private pos = new Float32Array(N * 6); private mat: THREE.LineBasicMaterial; private sim: Sim;
  constructor(sim: Sim, scene: THREE.Scene) {
    this.sim = sim; for (let i = 0; i < N; i++) this.at.set([Math.random() * W, Math.random() * TOP, Math.random() * D], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(g, this.mat); this.lines.frustumCulled = false; this.lines.renderOrder = 7; this.lines.visible = false; scene.add(this.lines);
  }
  /** Lamps on the grid: 1 lit, 0 dead. They stutter on the way. */
  get power() { return this.out <= 0 ? 1 : this.out >= 1 ? 0 : (1 - this.out) * (Math.random() < 0.35 ? 0.15 : 1); }
  bolt(d: number) { this.boltT = 0; this.far = Math.max(0.45, 1 - d / 220); }
  update(dt: number, x: number, z: number, fx: Fx, jump: boolean, inside: boolean) {
    const { sim } = this, to = (v: number, k: 'fog' | 'storm' | 'blackout', rate: number) => { const t = sim.force(k); return jump ? t : v + Math.max(-dt * rate, Math.min(dt * rate, t - v)); };
    this.fog = to(this.fog, 'fog', 0.35); this.storm = to(this.storm, 'storm', 0.35); this.out = to(this.out, 'blackout', 0.6);
    // One strike: a flicker, then a longer glow that dies away.
    const t = this.boltT += dt; this.flash = this.far * (t < 0.07 ? 0.8 : t < 0.15 ? 0.3 : t < 0.9 ? (1 - (t - 0.15) / 0.75) ** 1.5 : 0);
    this.lines.visible = this.storm > 0.02; if (!this.lines.visible) return;
    this.mat.opacity = this.storm * 0.34 + this.flash * 0.3;
    const { at, pos } = this, x0 = x - W / 2, z0 = z - D / 2 - 2, wrap = (v: number, o: number, s: number) => o + ((v - o) % s + s) % s;
    for (let i = 0; i < N; i++) {
      const a = i * 3, b = i * 6; let y = at[a + 1] - FALL * dt;
      const px = wrap(at[a] + 3 * dt, x0, W), pz = wrap(at[a + 2], z0, D), floor = sim.indoors(px, pz) ? ROOF + ((sim.floors.tallAt(px, pz)?.floors ?? 1) - 1) * STOREY : 0;
      if (y < floor) {
        if (!floor && i % 5 === 0) fx.soft.add(px, 0.04, pz, 0, 0.5, 0, 0.05, 0.16, 0x8fa0ae, 0.3 * this.storm, 0.4, 0, 0.5);
        y = TOP - Math.random() * 3; at[a] = x0 + Math.random() * W; at[a + 2] = z0 + Math.random() * D;
      } else { at[a] = px; at[a + 2] = pz; }
      at[a + 1] = y;
      // From inside you look down through the cut-away roof: leave out rain that would cross the room.
      const len = y > floor + 0.6 && !(inside && (floor || sim.indoors(at[a], at[a + 2] - y * 0.55))) ? 0.55 : 0; pos[b] = pos[b + 3] = at[a]; pos[b + 3] -= len * 0.12; pos[b + 1] = y; pos[b + 4] = y + len; pos[b + 2] = pos[b + 5] = at[a + 2];
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}
