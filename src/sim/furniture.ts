// Furniture with weight. PROPS says how each piece behaves when pushed: hold 'fixed' never slides, 'slow' only creeps along while somebody
// leans on it, and anything else is loose. All of it can still be shot, blown up, burnt, broken up, and falls if the floor under it goes.
import type { Prop, Sim } from './sim.ts';
import { PROPS } from './sim.ts';
import { cellAt } from './structures.ts';
import { wrap } from './rng.ts';

/** speed: metres a second a bed or table gives way. settle: seconds of rest before the dead walk round it again. */
export const HEAVY = { speed: 0.13, settle: 0.4 };

/** Called once for every piece that comes into the world. */
export function plant(p: Prop) {
  const hold = PROPS[p.kind].hold; if (!hold) return;
  p.body.setEnabledRotations(false, false, false, false); if (hold === 'fixed') p.body.setEnabledTranslations(false, true, false, false);
}
/** Zombies walk round it instead of into it. Not once somebody has shoved it: a bed pushed into a doorway is clawed apart, not a wall nobody can pass. */
function stand(sim: Sim, p: Prop) {
  if (p.shoved) return;
  const t = p.body.translation(), q = p.body.rotation(), a = wrap(2 * Math.atan2(q.y, q.w)), s = Math.sin(a), c = Math.cos(a), [hx, , hz] = PROPS[p.kind].h, cells = new Set<number>();
  if (t.y > PROPS[p.kind].h[1] + 0.2) return; // still falling
  for (let u = -hx + 0.12; u < hx; u += 0.2) for (let v = -hz + 0.12; v < hz; v += 0.2) cells.add(cellAt(t.x + u * c + v * s, t.z - u * s + v * c));
  for (const o of sim.players.values()) if (o.alive && cells.has(cellAt(o.x, o.z))) return;
  for (const z of sim.zombies) if (cells.has(cellAt(z.x, z.z))) return;
  p.cells = [...cells].filter(k => !sim.st.solid.has(k)); for (const k of p.cells) sim.st.solid.add(k); sim.nav.touch(p.cells);
}
/** Is there a piece of furniture here, awake or still packed away with its part of the map? */
export function cluttered(sim: Sim, x: number, z: number, room = 0.32) {
  const on = (kind: Prop['kind'], px: number, pz: number, q: { y: number; w: number }) => { const dx = x - px, dz = z - pz; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return false; const a = 2 * Math.atan2(q.y, q.w), s = Math.sin(a), c = Math.cos(a), h = PROPS[kind].h; return Math.abs(dx * c - dz * s) < h[0] + room && Math.abs(dx * s + dz * c) < h[2] + room; };
  for (const p of sim.props) { const t = p.body.translation(); if (on(p.kind, t.x, t.z, p.body.rotation())) return true; }
  for (const u of [-3, 3]) for (const v of [-3, 3]) for (const p of sim.stream.at(x + u, z + v).props) if (on(p.kind, p.x, p.z, p.q)) return true;
  return false;
}
export function updateFurniture(sim: Sim, dt: number) {
  for (const p of sim.props) {
    if (!PROPS[p.kind].hold) continue;
    if (p.body.isSleeping()) { if (!p.cells && (sim.tick + p.id) % 24 === 0) stand(sim, p); continue; }
    const v = p.body.linvel(), l = Math.hypot(v.x, v.z), moving = l > 0.02 || Math.abs(v.y) > 0.3;
    if (l > HEAVY.speed) p.body.setLinvel({ x: v.x / l * HEAVY.speed, y: v.y, z: v.z / l * HEAVY.speed }, false);
    if (l > 0.02) p.shoved = true; if (moving) { sim.wrecks.free(p); p.still = 0; } else if (!p.cells && (p.still = (p.still ?? 0) + dt) > HEAVY.settle) stand(sim, p);
  }
}
