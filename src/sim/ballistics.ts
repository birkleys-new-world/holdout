// Bullets are real projectiles: travel time, gravity, drag, wall penetration, over-penetration and ricochets.
import type RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GROUPS, MATERIALS, weapon, type GunId } from './config.ts';
import { hitPart, Pose, rayPose } from './rig.ts';
import { Rng } from './rng.ts';
import type { Player } from './player.ts';
import type { Sim } from './sim.ts';
import { damageZombie, poseAt, zombiePose, type Zombie } from './zombies.ts';

export interface Projectile {
  pos: Vector3; vel: Vector3; damage: number; pen: number; structural: number; impulse: number; life: number; owner: number; bounces: number;
  /** How many ticks in the past the shooter was seeing the zombies. */
  lag: number;
}
/** Everything that decides where a shot goes, so each client can draw the same one. */
export interface Shot { p: number; weapon: string; from: [number, number, number]; yaw: number; pitch: number; spread: number; seed: number }
export const FRIENDLY = 0.3; // share of the damage teammates take
const rewound = new Pose();
const d = new Vector3(), n = new Vector3(), a = new Vector3();

export function launch(sim: Sim, s: Shot, lag = 0) {
  const d = weapon(s.weapon as GunId), r = new Rng(s.seed);
  for (let i = 0; i < d.pellets; i++) {
    const yaw = s.yaw + r.gauss() * s.spread, pitch = s.pitch + r.gauss() * s.spread * 0.6, v = d.muzzleVel * r.range(0.98, 1.02), c = Math.cos(pitch);
    sim.projectiles.push({
      pos: new Vector3(...s.from), vel: new Vector3(Math.sin(yaw) * c * v, Math.sin(pitch) * v, Math.cos(yaw) * c * v),
      damage: d.damage, pen: d.pen, structural: d.structural, impulse: d.impulse, life: 0.5, owner: s.p, bounces: 0, lag,
    });
  }
}
/** First teammate in a bullet's way. */
function pickPlayer(sim: Sim, o: Vector3, dir: Vector3, max: number, owner: number): { q: Player; t: number } | null {
  let best = max, q: Player | null = null; const ride = sim.players.get(owner)?.car ?? -1;
  for (const p of sim.players.values()) {
    if (p.id === owner || !p.alive || p.air > 0 || (ride >= 0 && p.car === ride)) continue;
    const l = dir.x * dir.x + dir.z * dir.z; if (l < 1e-6) continue;
    const t = ((p.x - o.x) * dir.x + (p.z - o.z) * dir.z) / l; if (t < 0 || t > best) continue;
    const y = o.y + dir.y * t, top = p.down || p.prone > 0.5 ? 0.45 : p.crouch > 0.5 ? 1.2 : 1.78;
    if (y > 0 && y < top && Math.hypot(o.x + dir.x * t - p.x, o.z + dir.z * t - p.z) < 0.23) { best = t; q = p; }
  }
  return q ? { q, t: best } : null;
}

/** Nearest zombie body part along a ray. Used by bullets and by the client to aim at what the cursor covers. */
export function pickZombie(sim: Sim, o: Vector3, dir: Vector3, max: number, skip?: Set<number>, lag = 0): { z: Zombie; t: number; part: number } | null {
  let best = max, z: Zombie | null = null, part = -1;
  for (const zb of sim.zombies) {
    if (skip?.has(zb.id)) continue;
    const past = lag ? zb.hist[(sim.tick - lag) & 31] : undefined, s = past?.tick === sim.tick - lag ? past : zb;
    const t = Math.min(best, Math.max(0, (s.x - o.x) * dir.x + (1 - o.y) * dir.y + (s.z - o.z) * dir.z));
    const ex = o.x + dir.x * t - s.x, ez = o.z + dir.z * t - s.z, ey = o.y + dir.y * t - 1;
    if (ex * ex + ez * ez + ey * ey > 2.6 * zb.scale * zb.scale) continue;
    const h = rayPose(s === zb ? zombiePose(zb) : poseAt(s, rewound, s.x, s.z, s.yaw), zb.scale, zb.mask, o, dir, best);
    if (h >= 0 && h < best) { best = h; z = zb; part = hitPart; }
  }
  return z ? { z, t: best, part } : null;
}

export function stepProjectiles(sim: Sim, dt: number) {
  const { projectiles: ps } = sim; sim.inShots = true;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i]; sim.shooter = p.owner;
    p.life -= dt;
    p.vel.y -= 9.81 * dt;
    p.vel.multiplyScalar(1 - 0.55 * dt);
    let start = p.pos.clone();
    const speed = p.vel.length();
    let left = speed * dt, alive = p.life > 0;
    const skip = new Set<number>();
    let ignore: RAPIER.Collider | undefined;
    for (let guard = 0; guard < 10 && alive && left > 0.001; guard++) {
      d.copy(p.vel).normalize();
      const hop = sim.floors.hop(p.pos, d, left), far = hop ? hop.t : left; // where it leaves this storey: out of a window, up the stairs
      const wall = sim.castRay(p.pos.x, p.pos.y, p.pos.z, d.x, d.y, d.z, far, GROUPS.qBullet, ignore);
      const wt = wall ? wall.timeOfImpact : far;
      const zh = pickZombie(sim, p.pos, d, wt, skip, p.lag), mate = pickPlayer(sim, p.pos, d, zh ? zh.t : wt, p.owner);
      if (mate) { // a teammate stops the bullet
        p.pos.addScaledVector(d, mate.t); alive = false;
        if (sim.auth) { sim.inShots = false; sim.hurtPlayer(mate.q, p.damage * FRIENDLY, 0.1, d.x * 0.5, d.z * 0.5, mate.q.down || mate.q.prone > 0.5 ? 'bite' : p.pos.y > 1.5 ? 'wHead' : p.pos.y < 0.8 ? 'low' : 'wBody'); sim.inShots = true; } else sim.emit({ t: 'blood', x: p.pos.x, y: p.pos.y, z: p.pos.z, dx: d.x, dy: d.y, dz: d.z, amount: 0.4 });
        break;
      }
      if (zh) {
        p.pos.addScaledVector(d, zh.t); left -= zh.t;
        skip.add(zh.z.id);
        damageZombie(sim, zh.z, zh.part, p.damage, a.copy(d), p.impulse, false, p.pos);
        p.pen -= 17; p.damage *= 0.62; p.impulse *= 0.5;
        if (p.pen <= 0) alive = false;
        continue;
      }
      if (!wall && hop) {
        p.pos.addScaledVector(d, far); left -= far; if (hop.dx !== hop.dx) { alive = false; break; } // into a floor or a ceiling
        sim.emit({ t: 'trace', a: start, b: p.pos.clone() }); p.pos.x += hop.dx; p.pos.y += hop.dy; start = p.pos.clone(); ignore = undefined; continue;
      }
      if (!wall) { p.pos.addScaledVector(d, left); break; }
      p.pos.addScaledVector(d, wt); left -= wt;
      ignore = wall.collider;
      const tag = sim.tags.get(wall.collider.handle);
      n.set(wall.normal.x, wall.normal.y, wall.normal.z);
      if (!tag) { alive = false; break; }
      const m = MATERIALS[tag.mat];
      sim.emit({ t: 'impact', x: p.pos.x, y: p.pos.y, z: p.pos.z, nx: n.x, ny: n.y, nz: n.z, mat: tag.mat, block: tag.kind === 'block' ? tag.b.id : -1 });
      if (sim.auth) switch (tag.kind) {
        case 'block': sim.st.damageBlock(tag.b, p.structural, d.x, d.z); break;
        case 'glass': sim.st.breakGlass(tag.w, d.x, d.z); break;
        case 'board': sim.st.damageBoard(tag.w, tag.board, p.structural, d.x, d.z); break;
        case 'door': sim.st.damageDoor(tag.d, p.structural, d.x, d.z); break;
        case 'built': sim.builds.damage(tag.u, p.structural * 0.5, d.x, d.z); break;
        case 'car': sim.hitCar(tag.car); sim.garage.shot(sim.cars[tag.car], p.pos.x, p.pos.y, p.pos.z, p.damage); break;
        case 'prop': {
          const f = p.impulse * 0.8;
          tag.p.body.applyImpulseAtPoint({ x: d.x * f, y: d.y * f, z: d.z * f }, p.pos, true);
          sim.damageProp(tag.p, p.structural, d.x, d.z); break;
        }
      }
      if (sim.auth && (tag.kind === 'block' && !tag.b.alive || tag.kind === 'glass')) ignore = undefined;
      if (m.hard && Math.abs(d.dot(n)) < 0.35 && p.bounces < 2 && sim.rng.next() < 0.7) {
        p.bounces++;
        p.vel.reflect(n).multiplyScalar(0.55);
        p.vel.x += sim.rng.range(-1, 1) * speed * 0.04; p.vel.z += sim.rng.range(-1, 1) * speed * 0.04;
        p.damage *= 0.45; p.pen *= 0.4; left *= 0.55;
        sim.emit({ t: 'ricochet', x: p.pos.x, y: p.pos.y, z: p.pos.z });
        continue;
      }
      if (p.pen > m.pen) { // Punches through, losing energy to the material.
        const k = 1 - m.pen / p.pen;
        p.pen -= m.pen; p.damage *= 0.45 + 0.55 * k; p.vel.multiplyScalar(0.6 + 0.4 * k);
      } else alive = false;
    }
    sim.emit({ t: 'trace', a: start, b: p.pos.clone() });
    if (!alive || sim.nearestPlayer(p.pos.x, p.pos.z).d > 85) ps.splice(i, 1);
  }
  sim.inShots = false; sim.shooter = 0;
}
