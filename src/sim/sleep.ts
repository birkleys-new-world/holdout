// Sleep and tiredness: how tired you are, what it does to you, lying down, what wakes you, and how time passes meanwhile.
import { SLEEP, STRIDE } from './config.ts';
import type { Sim, SimEvent } from './sim.ts';
import type { Player, PlayerInput } from './player.ts';
import type { Built } from './builds.ts';
import { flat, level } from './levels.ts';
import { cellAt, cellX, cellZ } from './structures.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 0 fine to 1 at the end of your strength. p.tired is hours awake. */
export const weary = (p: Player) => clamp((p.tired - SLEEP.fresh) / (SLEEP.spent - SLEEP.fresh), 0, 1);
export const asleep = (p: Player) => p.sleep > 0;

// p.groggy does two jobs, so that both travel in one number: above SLEEP.groggy (or below 0, after a full sleep) you are still getting up.
/** Still getting up: no walking, no shooting. */
export const rising = (p: Player) => p.groggy < 0 || p.groggy > SLEEP.groggy;
export const speedOf = (p: Player) => rising(p) ? 0 : 1 - SLEEP.slow * weary(p);
const dull = (p: Player) => p.groggy > 0 ? 1 : weary(p); // a clouded head is as bad as no sleep at all
export const swayOf = (p: Player) => (1 + SLEEP.sway * dull(p)) * (p.rested > 0 ? 1 - SLEEP.steady : 1);
export const spreadOf = (p: Player) => 1 + SLEEP.spread * dull(p);
export function clearHead(p: Player, dt: number) { p.groggy = p.groggy > 0 ? Math.max(0, p.groggy - dt) : Math.min(0, p.groggy + dt); }

// --- beds ---
export const isBed = (u: Built) => u.kind === 'bed' || u.kind === 'hammock';
/** Who is asleep in it. */
export const sleeperIn = (sim: Sim, id: number) => { for (const p of sim.players.values()) if (p.alive && p.sleep === id) return p; return null; };
/** From (x, z) to the nearest bit of someone lying there: on a bed that is much closer than to their middle. */
export function lyingGap(sim: Sim, p: Player, x: number, z: number) {
  if (level(x) !== level(p.x)) return sim.floors.gap(x, z, p.x, p.z);
  const turn = sim.builds.list.get(p.sleep)?.turn, dx = flat(x) - flat(p.x), dz = z - p.z, along = turn ? dx : dz, over = turn ? dz : dx;
  return Math.hypot(over, along - clamp(along, -SLEEP.body, SLEEP.body));
}
/** Why you can't lie down in it just now, or null. */
export function whyNotSleep(sim: Sim, p: Player, u: Built): string | null {
  const q = sleeperIn(sim, u.id);
  if (q && q !== p) return `${q.name} is asleep in it`;
  if (p.carry || sim.missions.hauling(p)) return 'Not with your hands full';
  if (p.bleed > 0 || p.fire > 0) return 'Not in this state: see to yourself first';
  if (sim.phase === 'day' && p.tired < 1) return 'You aren’t tired enough to sleep';
  if (sim.zombies.some(o => o.aware && sim.floors.gap(o.x, o.z, p.x, p.z) < SLEEP.danger)) return 'Not with them this close';
  return null;
}
export function lieDown(sim: Sim, p: Player, u: Built) {
  if (!u.alive || !p.alive || p.down > 0) return;
  const no = whyNotSleep(sim, p, u); if (no) { sim.emit({ t: 'msg', p: p.id, text: no }); return; }
  p.sleep = u.id; p.groggy = 0; p.light = false; p.open = -1; p.reload = null; p.climb = null;
  settle(p, u.x, u.z); p.yaw = p.pyaw = u.turn ? Math.PI / 2 : 0; p.prone = 1;
  p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true);
  sim.emit({ t: 'asleep', p: p.id });
}
function settle(p: Player, x: number, z: number) { p.x = p.px = x; p.z = p.pz = z; p.vx = p.vz = p.speed = 0; p.ads = p.lean = p.steady = p.grabbed = 0; }
/** Somewhere to put your feet: beside the bed first, then at either end, never through a wall. */
function beside(sim: Sim, u: Built) {
  for (const [over, along] of [[0.85, 0], [-0.85, 0], [0, 1.35], [0, -1.35], [0.85, 0.7], [-0.85, -0.7]]) {
    const x = u.x + (u.turn ? along : over), z = u.z + (u.turn ? over : along);
    if (sim.nav.isOpen(x, z) && sim.canSee(u.x, 1.2, u.z, x, 1.2, z)) return { x, z };
  }
  return sim.openNear(u.x, u.z);
}
/** Out of bed, for whatever reason. Does nothing to someone who is up. */
export function wake(sim: Sim, p: Player, why: 'rested' | 'noise' | 'hurt' | 'self') {
  if (!p.sleep || !sim.auth) return;
  const u = sim.builds.list.get(p.sleep); p.sleep = 0; p.prone = 0; p.crouch = 1; // you get up from a crouch, not off your belly
  p.groggy = why === 'rested' ? -SLEEP.up : SLEEP.up + SLEEP.groggy;
  if (u) { const s = beside(sim, u); settle(p, s.x, s.z); p.body.setTranslation({ x: s.x, y: 0.9, z: s.z }, true); }
  sim.emit({ t: 'wake', p: p.id, why });
}
/** The player's own tick while asleep: lie still until a key says otherwise. Runs on both ends; only the server decides you are up. */
export function slumber(sim: Sim, p: Player, inp: PlayerInput) {
  const L = p.last, stir = Math.hypot(inp.mx, inp.mz) > 0.1 && !(Math.hypot(L.mx, L.mz) > 0.1);
  settle(p, p.x, p.z); p.prone = 1; p.crouch = 0; p.light = false; p.open = -1; p.action = null; p.reload = null; p.interact = null; p.useT = -1; p.gunYaw = p.yaw;
  p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
  if (stir || (inp.use && !L.use) || (inp.vault && !L.vault)) wake(sim, p, 'self');
  p.last = { ...inp }; // so that nothing pressed in bed counts again once up
}

// --- noise ---
/** How far off each kind of racket is still heard by a sleeper, as a multiple of their ear. */
const LOUD: Partial<Record<SimEvent['t'], number>> = { shot: 3, explosion: 5, cans: 1.6, glass: 1.2, break: 1, blockBreak: 1, bash: 1, down: 1.5, up: 1 };
/** Every event goes past here (sim.emit). Footsteps, hammering and a running generator are not events, so you sleep through them. */
export function hear(sim: Sim, e: any) {
  let k = LOUD[e.t as SimEvent['t']];
  if (e.t === 'sound') k = e.id === 'alarm' || e.id === 'scream' ? 2.5 : undefined;
  if (e.t === 'shot' && e.quiet) k = 0.6; // a suppressor
  if (k === undefined) return;
  let x = e.x, z = e.z;
  if (e.t === 'blockBreak') { x = e.b.x; z = e.b.z; } else if (e.t === 'down' || e.t === 'up') { const q = sim.players.get(e.t === 'up' ? e.by : e.p); if (!q) return; x = q.x; z = q.z; }
  for (const p of sim.players.values()) if (p.sleep && sim.floors.gap(p.x, p.z, x, z) < (SLEEP.ear - (SLEEP.ear - SLEEP.earSpent) * weary(p)) * k) wake(sim, p, 'noise');
}

// --- time ---
/** Game hours that go by in a second of real time. */
export const hoursPer = (sim: Sim) => (sim.phase === 'day' ? 14 : 10) / sim.phaseLen * sim.dev.clock * sim.rate;
/** A dead one near a sleeper that is after something: time goes at its own pace until that is over. */
const danger = (sim: Sim, p: Player) => sim.zombies.some(o => (o.aware || o.ht > 0 || (o.target && o.attackT > 0)) && sim.floors.gap(o.x, o.z, p.x, p.z) < SLEEP.danger);
const counts = (sim: Sim, p: Player) => p.alive && !p.away && !sim.bots.has(p.id);
export function rateOf(sim: Sim) {
  let n = 0, a = 0;
  for (const p of sim.players.values()) if (counts(sim, p) && !p.down) { n++; if (p.sleep) { a++; if (danger(sim, p)) return 1; } }
  return !a || sim.over ? 1 : a === n ? SLEEP.all : Math.max(1, SLEEP.some * a / n);
}
/** How good a night it is: the bed, and what is around it. */
export function comfortOf(sim: Sim, u: Built) {
  let q = SLEEP.quality[u.kind as 'hammock' | 'bed']; const got = new Set<string>(), all = [...sim.builds.list.values()];
  const powered = (b: Built) => all.some(g => g.kind === 'generator' && g.on && Math.hypot(flat(g.x) - flat(b.x), g.z - b.z) < 14);
  for (const b of all) {
    const add = SLEEP.comfort[b.kind as keyof typeof SLEEP.comfort];
    if (!add || got.has(b.kind) || level(b.x) !== level(u.x) || Math.hypot(b.x - u.x, b.z - u.z) > SLEEP.cosy || (b.kind === 'lamp' && !powered(b))) continue;
    got.add(b.kind); q += add;
  }
  return q;
}
const WOUNDED = ['wHead', 'wBody', 'wArmL', 'wArmR', 'wLegL', 'wLegR'] as const;
/** How much this bed gives away: how many times more of them find it than a dark, quiet, shut house. */
export function lifeSigns(sim: Sim, p: Player, u: Built) {
  const all = [...sim.builds.list.values()], near = (b: Built, r: number) => Math.hypot(flat(b.x) - flat(u.x), b.z - u.z) < r, gens = all.filter(g => g.kind === 'generator' && g.on && near(g, 30));
  let k = waysIn(sim, u.x, u.z).length ? SLEEP.visit.open : 1;
  if (gens.some(g => !all.some(m => m.kind === 'muffler' && Math.hypot(m.x - g.x, m.z - g.z) < 2.5))) k *= SLEEP.visit.noise;
  if (gens.length && (sim.builds.lit(u.x, u.z) || all.some(b => (b.kind === 'lamp' || b.kind === 'flood') && near(b, 12)))) k *= SLEEP.visit.light;
  if (p.hp < 60 || WOUNDED.some(w => p[w] >= 45)) k *= SLEEP.visit.blood;
  return k;
}

/** Once a tick, on the server: how fast the clock runs, who gets more tired or less, who wakes, and who comes looking. */
export function updateSleep(sim: Sim, dt: number) {
  for (const p of sim.players.values()) {
    if (p.away) { p.tired = p.rested = p.groggy = p.sleep = 0; continue; } // whoever comes back comes back fresh
    if (!p.sleep) continue;
    if (!sim.builds.list.has(p.sleep)) wake(sim, p, 'noise'); else if (p.bleed > 0) wake(sim, p, 'hurt'); else if (p.carry || p.down > 0) wake(sim, p, 'self');
  }
  sim.rate = rateOf(sim);
  const h = hoursPer(sim) * dt; let first: Player | null = null;
  for (const p of sim.players.values()) {
    if (!counts(sim, p)) continue;
    const u = p.sleep ? sim.builds.list.get(p.sleep) : null;
    if (!u) {
      const was = p.tired; p.tired = Math.min(SLEEP.spent, p.tired + h); p.rested = Math.max(0, p.rested - h);
      if (was <= SLEEP.fresh && p.tired > SLEEP.fresh) sim.emit({ t: 'msg', p: p.id, text: 'You are getting tired. Find a hammock or a bed' });
      continue;
    }
    first ??= p;
    const q = comfortOf(sim, u), best = SLEEP.rested * Math.min(1, q / SLEEP.quality.bed);
    p.tired = Math.max(0, p.tired - h * SLEEP.spent / SLEEP.need * q); p.rested = Math.max(p.rested, Math.min(best, p.rested + h * best / SLEEP.need));
    if (!p.tired && sim.phase === 'day') wake(sim, p, 'rested'); // never before first light
  }
  // The clock racing burns the fuel as fast (builds.update only takes the real second).
  if (sim.rate > 1) for (const g of sim.builds.list.values()) if (g.on) { const was = Math.ceil(g.fuel / 10); g.fuel = Math.max(0, g.fuel - (sim.rate - 1) * dt); if (Math.ceil(g.fuel / 10) !== was) sim.builds.moved.set(g.id, g); }
  // Over the hours, some of those who really are about find their way to a sleeper. Nobody about, nobody comes.
  const u = first && sim.builds.list.get(first.sleep);
  if (!u) { sim.prowl = 0; return; }
  sim.prowl += h;
  if (sim.prowl < 1) return;
  sim.prowl -= 1;
  sim.callers += SLEEP.visit.hourly * lifeSigns(sim, first!, u);
  const n = Math.floor(sim.callers); sim.callers -= n;
  sim.stream.draw(u.x, u.z, n, SLEEP.visit.from);
}

// --- the ways in ---
/** The ways in to the room or building a bed stands in that nothing holds shut, in words ("an open window"), for the hint at the bed. Empty: as safe as it gets. */
export function waysIn(sim: Sim, x: number, z: number): string[] {
  const { st, floors } = sim;
  if (!sim.indoors(x, z)) return ['open sky'];
  // Walk the floor from the bed until outdoors, remembering the last opening gone through.
  const start = cellAt(x, z), found = new Set<string>(), seen = new Set<number>([start]), todo: [number, string][] = [[start, '']];
  for (let i = 0; i < todo.length && seen.size < SLEEP.search; i++) {
    const [c, by] = todo[i];
    for (const n of [c + 1, c - 1, c + STRIDE, c - STRIDE, ...floors.gates.get(c) ?? []]) {
      if (n < 0 || seen.has(n)) continue;
      const d = st.doorAt.get(n), w = st.windowAt.get(n), plan = st.plan.get(n); let how = by;
      if (d?.alive) { if (d.braces || d.lock === 1) continue; how = d.target ? 'an open door' : 'a door that isn’t braced'; }
      else if (w) { if (st.boardCount(w)) continue; how = w.glass ? 'a window with no boards on it' : 'an open window'; }
      else if (st.obstacle(n) === 'wall') continue;
      else if (d) how = 'a doorway with no door';
      else if (plan) how = 'a hole in the wall';
      seen.add(n);
      if (!d && !w && !plan && !sim.indoors(cellX(n), cellZ(n))) { found.add(how || 'a hole in the wall'); continue; }
      todo.push([n, how]);
    }
  }
  return [...found];
}
