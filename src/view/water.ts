// What water looks like with someone in it: legs under the surface, rings and drops as they move,
// and the shadows of fish in the deep parts. Looks only; the rules are in sim/water.ts.
import * as THREE from 'three';
import { depthAt, isWater } from '../sim/water.ts';
import { flat } from '../sim/levels.ts';
import type { Sim } from '../sim/sim.ts';

const SINK = 0.7; // metres the figure drops at full depth
let current: Sim | null = null;
/** How far below the ground someone standing here is drawn. */
export const sinkAt = (x: number, z: number) => current ? depthAt(current, x, z) * SINK : 0;

const RINGS = 80, FISH = 10;
export class WaterView {
  private sim: Sim;
  private rings: { m: THREE.Mesh; t: number; life: number; size: number }[] = [];
  private fish: { m: THREE.Mesh; x: number; z: number; yaw: number; on: boolean }[] = [];
  private head = 0; private last = new Map<string, { x: number; z: number; t: number }>();
  constructor(sim: Sim, scene: THREE.Scene) {
    this.sim = current = sim;
    const ring = new THREE.RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2);
    for (let i = 0; i < RINGS; i++) {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xcfe4ea, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; scene.add(m); this.rings.push({ m, t: 0, life: 1, size: 1 });
    }
    const body = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2).scale(0.1, 1, 0.34), mat = new THREE.MeshBasicMaterial({ color: 0x06141a, transparent: true, opacity: 0.45, depthWrite: false });
    for (let i = 0; i < FISH; i++) { const m = new THREE.Mesh(body, mat); m.visible = false; scene.add(m); this.fish.push({ m, x: 0, z: 0, yaw: 0, on: false }); }
  }
  ring(x: number, z: number, size: number, life = 1.1) {
    const r = this.rings[this.head++ % RINGS]; r.t = 0; r.life = life; r.size = size; r.m.position.set(x, 0.025, z); r.m.visible = true;
  }
  /** A wader this frame: a wake while moving, a slow ring while standing. */
  private wader(key: string, x: number, z: number, dt: number) {
    if (!depthAt(this.sim, x, z)) { this.last.delete(key); return; }
    let w = this.last.get(key); if (!w) { this.last.set(key, w = { x, z, t: 0 }); this.ring(x, z, 0.9); }
    w.t += dt;
    const moved = Math.hypot(x - w.x, z - w.z);
    if (moved > 0.3 || w.t > 0.9) { this.ring(x, z, moved > 0.3 ? 0.8 : 0.55); w.x = x; w.z = z; w.t = 0; }
  }
  update(dt: number, time: number, fx: number, fz: number) {
    const { sim } = this;
    for (const p of sim.players.values()) if (p.alive && p.car < 0) this.wader('p' + p.id, p.x, p.z, dt);
    for (const z of sim.zombies) if (Math.abs(flat(z.x) - fx) < 30 && Math.abs(z.z - fz) < 30) this.wader('z' + z.id, z.x, z.z, dt);
    for (const a of sim.wild.list) if (a.kind === 'deer' && a.state !== 2) this.wader('a' + a.id, a.x, a.z, dt);
    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.t += dt; const k = r.t / r.life; if (k >= 1) { r.m.visible = false; continue; }
      r.m.scale.setScalar(r.size * (0.3 + k)); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }
    for (const f of this.fish) {
      if (!f.on || Math.hypot(f.x - fx, f.z - fz) > 34 || !isWater(sim, f.x, f.z)) { // somewhere new, if there is water about
        const x = fx + (Math.random() - 0.5) * 50, z = fz + (Math.random() - 0.5) * 50;
        f.on = depthAt(sim, x, z) > 0.5; f.m.visible = f.on; if (f.on) { f.x = x; f.z = z; f.yaw = Math.random() * 6.3; }
        continue;
      }
      let fast = 0; // they dart away from anyone close
      for (const p of sim.players.values()) { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < 4) { f.yaw = Math.atan2(f.x - p.x, f.z - p.z); fast = 3; } }
      f.yaw += Math.sin(time * 0.7 + f.x) * dt * 0.8;
      const s = (0.5 + fast) * dt, u = f.x + Math.sin(f.yaw) * s, v = f.z + Math.cos(f.yaw) * s;
      if (depthAt(sim, u, v) > 0.3) { f.x = u; f.z = v; } else f.yaw += 2.5;
      f.m.position.set(f.x, 0.015, f.z); f.m.rotation.y = f.yaw + Math.sin(time * 6 + f.z) * 0.15;
    }
    if (this.last.size > 200) this.last.clear();
  }
}
