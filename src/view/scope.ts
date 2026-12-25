// The Hunting Rifle's scope: first-person look maths, kept free of the DOM so tests can drive it.
import { Vector3 } from 'three';
import { pickZombie } from '../sim/ballistics.ts';
import { GROUPS } from '../sim/config.ts';
import { level } from '../sim/levels.ts';
import type { Sim } from '../sim/sim.ts';

/** Guns that have a scope. */
export const SCOPED = new Set(['rifle']);
/** How far up and down you can look through it (radians); the gun itself stops at -0.9 / 0.5. */
export const PITCH = { min: -0.85, max: 0.45 };
/** Magnification steps on the wheel, and the furthest the scope ranges out. */
export const POWERS = [3, 4, 6, 8]; export const REACH = 160;

/** Unit vector for a yaw/pitch, in the same convention the bullets use (yaw 0 = +z). */
export const scopeDir = (yaw: number, pitch: number, out = new Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** Turn the look by a mouse move. Finer at higher magnification. */
export function scopeTurn(look: { yaw: number; pitch: number }, mx: number, my: number, power: number) {
  const k = 0.0024 / power; look.yaw -= mx * k; look.pitch = Math.min(PITCH.max, Math.max(PITCH.min, look.pitch - my * k));
}

/** What the crosshair covers: the zombie part, wall or ground it lands on, as an aim point plus the range to it. */
export function scopeAim(sim: Sim, o: Vector3, d: Vector3, skip?: Set<number>) {
  const p = o.clone(); let t = Infinity, gone = 0, z = null as ReturnType<typeof pickZombie>;
  for (let n = 0; n < 6 && gone < REACH; n++) { // storey by storey: out of the window and down to the street
    const start = n ? 0 : 0.6, hop = sim.floors.hop(p, d, REACH - gone), far = hop ? hop.t : REACH - gone; // start: clear of our own body
    const wall = far > start ? sim.castRay(p.x + d.x * start, p.y + d.y * start, p.z + d.z * start, d.x, d.y, d.z, far - start, GROUPS.qBullet) : null;
    let s = wall ? wall.timeOfImpact + start : hop && hop.dx !== hop.dx ? hop.t : Infinity;
    if (d.y < -1e-3 && !level(p.x)) s = Math.min(s, -p.y / d.y); // the ground
    z = pickZombie(sim, p, d, Math.min(s, far), skip); if (z) s = z.t + 0.05;
    if (Number.isFinite(s)) { t = gone + s; break; } if (!hop) break;
    gone += hop.t; p.addScaledVector(d, hop.t); p.x += hop.dx; p.y += hop.dy;
  }
  const range = Number.isFinite(t) ? t : -1;
  return { point: o.clone().addScaledVector(d, Number.isFinite(t) ? t : REACH), range, zombie: !!z };
}
