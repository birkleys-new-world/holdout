// Helping a friend with a broken leg: an arm round you and off you go, or a slow drag when both legs are gone. The one on good legs leads.
import { GROUPS, PLAYER } from './config.ts';
import { INJURY } from './injuries.ts';
import { level, onto } from './levels.ts';
import { emptyInput, shift, travel, type Player, type PlayerInput } from './player.ts';
import type { Sim } from './sim.ts';

/** assist, drag: the pair's top speed in m/s. side, rope: how far apart they are, walking and dragging. slack: further than this and they are pulled past what holds them back. gone: a teleport, which ends it.
 *  load: how far apart two people are with something heavy between them. spread, recoil: shooting with one hand. turn: how fast either can turn. */
export const CARRY = { assist: 2.65, drag: 1.4, side: 0.5, rope: 0.68, slack: 1.7, gone: 8, load: 1.45, spread: 0.035, recoil: 1.6, turn: 0.6 };

export const legsBroken = (p: Player) => +(p.wLegL >= INJURY.broken) + +(p.wLegR >= INJURY.broken);
/** The one you are holding up (carry > 0) or who is holding you up (carry < 0). */
export const partner = (sim: Sim, p: Player): Player | null => p.carry ? sim.players.get(Math.abs(p.carry)) ?? null : null;
/** Both legs broken: dragged along the ground instead of walked. */
export const dragged = (p: Player) => p.carry < 0 && legsBroken(p) > 1;
export const dragging = (sim: Sim, p: Player) => p.carry > 0 && legsBroken(partner(sim, p) ?? p) > 1;

export const fit = (p: Player) => p.alive && !p.down && !p.air && !p.climb && p.prone < 0.3;
export const canCarry = (by: Player, q: Player) => by !== q && !by.carry && !q.carry && fit(by) && !by.away && fit(q) && !legsBroken(by) && legsBroken(q) > 0;
export function hold(sim: Sim, by: Player, q: Player) {
  by.carry = q.id; q.carry = -by.id; by.reload = null; const d = legsBroken(q) > 1;
  sim.emit({ t: 'msg', p: by.id, text: d ? `Dragging ${q.name}: Space to let go` : `Helping ${q.name} walk: Space to let go` });
  sim.emit({ t: 'msg', p: q.id, text: d ? `${by.name} is dragging you: you can still shoot` : `${by.name} has you: they lead the way` });
}
export function letGo(sim: Sim, p: Player) { const q = partner(sim, p); p.carry = 0; if (q && Math.abs(q.carry) === p.id) q.carry = 0; }
/** Two people with one load between them (missions.ts): the first to pick it up leads, the other has the far end. */
export const canShare = (by: Player, q: Player) => by !== q && !by.carry && !q.carry && fit(by) && fit(q) && !by.away && !legsBroken(by) && !legsBroken(q) && !q.fallen;
export function share(sim: Sim, by: Player, q: Player) {
  by.carry = q.id; q.carry = -by.id; q.reload = null;
  sim.emit({ t: 'msg', p: by.id, text: `${q.name} has the other end: you lead the way` }); sim.emit({ t: 'msg', p: q.id, text: `You have the other end, ${by.name} leads: Space to let go` });
}
/** Once a tick, where decisions are made: is everyone who holds on still able to? Then bring the hurt ones along. */
export function updateCarry(sim: Sim, dt: number) {
  for (const p of sim.players.values()) if (p.carry) {
    const q = partner(sim, p); if (!q || q.carry !== (p.carry > 0 ? -p.id : p.id)) { p.carry = 0; continue; }
    if (p.carry < 0) continue;
    if (!fit(p) || p.away || !fit(q) || legsBroken(p) || (sim.missions.hauling(p) ? legsBroken(q) || q.fallen : !legsBroken(q)) || sim.floors.gap(p.x, p.z, q.x, q.z) > CARRY.gone) letGo(sim, p); else tow(sim, p, q, dt);
  }
}
/** Where a helper has walked lately, by who they are bringing along. */
const trails = new WeakMap<Player, { by: number; x: number; z: number; t: { x: number; z: number }[] }>();
/** Bring q along with h: at h's left side, or in behind where there is no room, such as a doorway. Round corners they follow h's own footsteps,
 *  and when something holds them back they are pulled past it, so nobody is left behind. This never waits for q's own input: their connection may be slow.
 *  In co-op the helper's browser runs it too, so that on their screen the friend stays at their side. */
export function tow(sim: Sim, h: Player, q: Player, dt: number) {
  let w = trails.get(q); if (level(q.x) !== level(h.x)) { shift(sim, q, onto(q.x, h.x)); if (w) { w.x = onto(w.x, h.x); for (const s of w.t) s.x = onto(s.x, h.x); } } // up or down the stairs with them
  if (!w || w.by !== h.id || Math.hypot(w.x - h.x, w.z - h.z) > 3) trails.set(q, w = { by: h.id, x: h.x, z: h.z, t: [{ x: q.x, z: q.z }] });
  const hx = (h.x - w.x) / dt, hz = (h.z - w.z) / dt, t = w.t, end = t[t.length - 1]; w.x = h.x; w.z = h.z;
  if (Math.hypot(h.x - end.x, h.z - end.z) > 0.2) { t.push({ x: h.x, z: h.z }); if (t.length > 24) t.shift(); }
  const clear = (x: number, z: number) => { const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz); return d < 0.1 || !sim.castRay(q.x, 0.6, q.z, dx / d, 0, dz / d, d, GROUPS.qBullet); };
  const drag = legsBroken(q) > 1, dx = q.x - h.x, dz = q.z - h.z, d = Math.hypot(dx, dz) || 1, load = sim.missions.hauling(h), far = d > CARRY.slack + (load ? 0.9 : 0);
  const gap = load ? CARRY.load : CARRY.side, sx = load ? Math.sin(h.yaw) : Math.cos(h.yaw), sz = load ? Math.cos(h.yaw) : -Math.sin(h.yaw), room = gap + PLAYER.radius + 0.05; // a load is held out in front
  if (far) { // caught on something: past it, to a step h took a moment ago
    const s = [...t].reverse().find(c => Math.hypot(c.x - h.x, c.z - h.z) > 0.5) ?? h; q.x = s.x; q.z = s.z; q.vx = hx; q.vz = hz; sim.place(q); return;
  }
  let tx = h.x + sx * gap, tz = h.z + sz * gap, vx = hx, vz = hz;
  if (!clear(h.x, h.z)) { const s = [...t].reverse().find(c => clear(c.x, c.z)); if (s) { tx = s.x; tz = s.z; vx = vz = 0; } }
  else if (drag || sim.castRay(h.x, 0.6, h.z, sx, 0, sz, room, GROUPS.qBullet)) { const r = drag ? CARRY.rope : load ? gap : CARRY.side + 0.05; tx = h.x + dx / d * r; tz = h.z + dz / d * r; }
  vx += (tx - q.x) * 8; vz += (tz - q.z) * 8; const v = Math.hypot(vx, vz), top = 6 * Math.max(1, sim.dev.speed);
  if (v > top) { vx *= top / v; vz *= top / v; } if (v < 0.05) vx = vz = 0;
  q.vx = vx; q.vz = vz; travel(sim, q, dt);
}

/** A stand-in friend for testing alone (dev tools). As the helper it goes where your movement keys point; hurt, it just hangs on and looks where you look. */
export function botInput(inputs: Map<number, PlayerInput | PlayerInput[]>, bot: Player): PlayerInput {
  const i = emptyInput(), one = inputs.values().next().value, o = Array.isArray(one) ? one[one.length - 1] : one;
  if (o) { i.ax = o.ax; i.ay = o.ay; i.az = o.az; if (bot.carry > 0) { i.mx = o.mx; i.mz = o.mz; i.slow = o.slow; } }
  return i;
}
