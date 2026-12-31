// What the weather does to people, zombies, cars and fires: small formulas over the live air and ground, then the same ones asked of a Sim.
// Every formula is exactly neutral (1, or the value passed in) in clear, calm, dry weather. Nothing here rolls a die.
import { flat, level, OFF } from './levels.ts';
import { FOG, STORM } from './nights.ts';
import { clamp } from './rng.ts';
import type { Sim } from './sim.ts';
import { cellAt } from './structures.ts';
import type { Air } from './weather.ts';

/** Below these a value counts as nothing: a light breeze or a trace of damp changes nothing. */
export const DEAD = { wet: 0.05, wind: 0.15, air: 0.05 };
/** How much of the mud and the snow each kind of ground holds (GROUND in worldgen.ts: grass, road, dirt, lot, wood, tile, concrete, forest, field, tundra, bog, water, gravel). slick: how slippery it gets when wet. */
export const FOOTING = {
  mud: [1, 0.2, 1, 0.2, 0, 0, 0, 0.8, 1, 1, 1, 0, 0.4],
  snow: [1, 0.35, 0.9, 0.35, 0, 0, 0, 0.75, 1, 1, 0.9, 0, 0.6],
  slick: [1, 1, 1, 1, 0, 0, 0, 0.8, 1, 1, 1, 0, 0.6],
};
/** On foot. mud, snow, head: speed lost at full strength; tail: gained; least: never slower than this. */
export const MOVE = { mud: 0.1, snow: 0.2, head: 0.1, tail: 0.04, least: 0.65 };
/** Extra stamina a sprint costs in deep snow, mud and straight into the wind. slip: how much weaker stopping is on wet ground. */
export const TOIL = { snow: 0.35, mud: 0.2, head: 0.25, slip: 0.2 };
/** Zombies wade too: less bothered by mud than people, much the same in snow. */
export const SHAMBLE = { mud: 0.07, snow: 0.2 };
/** How much quieter a footstep is in deep snow. */
export const HUSH = 0.4;
/** Tyre grip lost on a wet and on a snowed-over surface. wet 0.28 is what a storm night has always cost. */
export const GRIP = { wet: 0.28, snow: 0.35, least: 0.5 };
/** Sight lost in full fog, rain and falling snow. fog and rain come from the numbers of the fog and storm nights (nights.ts). floor: metres the weather never takes a zombie's sight below. points: samples along the line. */
export const SIGHT = { fog: 1 - FOG.zombie, rain: 1 - STORM.zombie, snow: 0.35, points: 4, floor: { stand: 5, crouch: 4, prone: 2.5 } };
/** A bolt lights everything for secs seconds: outdoors, you can be seen from at least this far. */
export const FLASH = { secs: 1, range: 22 };
/** Background noise from rain, wind and falling snow. mask: the most metres it takes off a sound, set so a storm leaves a medium one STORM.noise of its reach. indoors: the share heard through a roof. carry: how much farther downwind. medium: the sound the HUD speaks for. */
export const HEAR = { rain: 1, wind: 0.5, snow: 0.3, mask: (1 - STORM.noise) * 16, indoors: 0.6, carry: 0.25, medium: 16 };
/** Blood scent: down and up stretch and shrink it in steady wind, gust takes the steadiness away, breakup and rain thin it out. */
export const SCENT = { down: 1.5, up: 0.7, gust: 0.7, breakup: 0.3, rain: 0.7 };
/** How hard rain and falling snow work on a fire, 0 to 1. */
export const DOUSE = { rain: 1, snow: 0.6 };

/** v above the dead zone, stretched back so that 1 stays 1. */
export const over = (v: number, dead: number) => clamp((v - dead) / (1 - dead), 0, 1);

// --- the formulas ---------------------------------------------------------------------------------------
const mudOn = (wet: number, g: number) => over(wet, DEAD.wet) * (FOOTING.mud[g] ?? 0);
const snowOn = (depth: number, g: number) => over(depth, DEAD.wet) * (FOOTING.snow[g] ?? 0);
/** Walking speed. along: 1 with the wind at your back, -1 straight into it, 0 standing or across. */
export function walkFactor(wet: number, depth: number, g: number, wind: number, along: number) {
  return Math.max(MOVE.least, (1 - MOVE.mud * mudOn(wet, g) - MOVE.snow * snowOn(depth, g)) * (1 + along * over(wind, DEAD.wind) * (along > 0 ? MOVE.tail : MOVE.head)));
}
/** How many times the stamina a sprint costs. */
export const toilFactor = (wet: number, depth: number, g: number, wind: number, along: number) => 1 + TOIL.snow * snowOn(depth, g) + TOIL.mud * mudOn(wet, g) + TOIL.head * over(wind, DEAD.wind) * Math.max(0, -along);
/** How well you stop: less than 1 means a longer slide. */
export const stopFactor = (wet: number, g: number) => 1 - TOIL.slip * over(wet, DEAD.wet) * (FOOTING.slick[g] ?? 0);
export const shambleFactor = (wet: number, depth: number, g: number) => 1 - SHAMBLE.mud * mudOn(wet, g) - SHAMBLE.snow * snowOn(depth, g);
export const hushFactor = (depth: number, g: number) => 1 - HUSH * snowOn(depth, g);
/** Tyre grip, from the rain coming down, the water lying and the snow. */
export const gripFactor = (rain: number, wet: number, depth: number, g: number) => Math.max(GRIP.least, 1 - GRIP.wet * over(Math.max(rain, wet), DEAD.wet) - GRIP.snow * over(depth, DEAD.wet) * Math.max(0.6, FOOTING.snow[g] ?? 1));
/** How far a zombie sees through this much fog, rain and falling snow. */
export const sightFactor = (fog: number, rain: number, snow: number) => (1 - SIGHT.fog * over(fog, DEAD.air)) * (1 - SIGHT.rain * over(rain, DEAD.air)) * (1 - SIGHT.snow * over(snow, DEAD.air));
/** A sight range with the weather on it, never below the floor for your stance (nor raised above what it was without weather). */
export const sightRange = (range: number, factor: number, prone: boolean, crouch: boolean) => factor >= 1 ? range : Math.max(range * factor, Math.min(range, SIGHT.floor[prone ? 'prone' : crouch ? 'crouch' : 'stand']));
/** Background noise, 0 to 1. */
export const background = (rain: number, snow: number, wind: number) => clamp(HEAR.rain * over(rain, DEAD.air) + HEAR.snow * over(snow, DEAD.air) + HEAR.wind * over(wind, DEAD.wind), 0, 1);
/** How far a sound of this radius carries over the background: a quiet one can vanish, a loud one hardly notices. */
export const heardRadius = (radius: number, bg: number) => radius - bg * Math.min(radius, HEAR.mask);
/** Carry towards a listener. along: 1 straight downwind of the sound, -1 straight upwind. */
export const carryFactor = (wind: number, along: number) => 1 + HEAR.carry * over(wind, DEAD.wind) * along;
/** How far blood can be smelled, as a share of still clear air. along: 1 for a nose straight downwind of you. */
export function scentFactor(rain: number, wind: number, gust: number, along: number) {
  const w = over(wind, DEAD.wind), steady = w * clamp(1 - SCENT.gust * gust, 0, 1);
  return (1 + along * steady * (along > 0 ? SCENT.down : SCENT.up)) * (1 - SCENT.breakup * w * gust) * (1 - SCENT.rain * over(rain, DEAD.air));
}
export const dousing = (rain: number, snow: number) => clamp(DOUSE.rain * over(rain, DEAD.air) + DOUSE.snow * over(snow, DEAD.air), 0, 1);

// --- the same, asked of a Sim. The objects returned are reused: the next call overwrites them ------------
/** The ground type underfoot, or -1 where no mud or snow can be: indoors or upstairs. */
function outside(sim: Sim, x: number, z: number) { if (level(x) || sim.indoors(x, z)) return -1; return sim.groundAt(cellAt(x, z)); }
/** The unit dot product of (x, z) with the wind. */
const downwind = (a: Air, x: number, z: number) => { const l = Math.hypot(x, z); return l > 1e-6 ? (x * a.dx + z * a.dz) / l : 0; };

const foot = { move: 1, toil: 1, stop: 1, hush: 1 };
/** For someone on foot at (x, z) heading (mx, mz): speed, sprint cost, stopping and footstep loudness. The client predicts with this too. */
export function underfoot(sim: Sim, x: number, z: number, mx: number, mz: number) {
  foot.move = foot.toil = foot.stop = foot.hush = 1;
  if (sim.indoors(x, z)) return foot;
  const a = sim.air(x, z), wind = a.wind, along = downwind(a, mx, mz), g = outside(sim, x, z), s = sim.soil(x, z), wet = g < 0 ? 0 : s.wet, depth = g < 0 ? 0 : s.depth;
  foot.move = walkFactor(wet, depth, g, wind, along); foot.toil = toilFactor(wet, depth, g, wind, along); foot.stop = stopFactor(wet, g); foot.hush = hushFactor(depth, g);
  return foot;
}
/** How fast a zombie gets along at (x, z). */
export function mireAt(sim: Sim, x: number, z: number) { const g = outside(sim, x, z); if (g < 0) return 1; const s = sim.soil(x, z); return shambleFactor(s.wet, s.depth, g); }
/** Tyre grip at (x, z). */
export function gripAt(sim: Sim, x: number, z: number) {
  if (sim.indoors(x, z)) return 1;
  const rain = sim.air(x, z).rain, s = sim.soil(x, z); return gripFactor(rain, s.wet, s.depth, sim.groundAt(cellAt(x, z)));
}
/** Sight from (ax, az) to (bx, bz): the weather averaged along the line. Points indoors count as clear, so only the outdoor part matters. */
export function sightBetween(sim: Sim, ax: number, az: number, bx: number, bz: number) {
  let fog = 0, rain = 0, snow = 0; const n = SIGHT.points, x0 = flat(ax), x1 = flat(bx);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t + level(t < 0.5 ? ax : bx) * OFF, z = az + (bz - az) * t;
    if (sim.indoors(x, z)) continue;
    const a = sim.air(x, z); fog += a.fog; rain += a.rain; snow += a.snow;
  }
  return sightFactor(fog / n, rain / n, snow / n);
}
const sound = { bg: 0, wind: 0, dx: 1, dz: 0 };
/** The noise and wind around a sound made at (x, z). One weather lookup, however many listeners. */
export function soundAt(sim: Sim, x: number, z: number) {
  const a = sim.air(x, z), inside = sim.indoors(x, z);
  sound.bg = background(a.rain, a.snow, a.wind) * (inside ? HEAR.indoors : 1); sound.wind = inside ? 0 : a.wind; sound.dx = a.dx; sound.dz = a.dz;
  return sound;
}
/** How far a sound carries towards a listener (ux, uz) away, given soundAt() and the radius already masked. */
export function reach(s: typeof sound, radius: number, ux: number, uz: number) { const l = Math.hypot(ux, uz); return radius * carryFactor(s.wind, l > 1e-6 ? (ux * s.dx + uz * s.dz) / l : 0); }
/** How far a nose at (nx, nz) can smell blood at (x, z) that would carry `base` metres in still air. */
export function scentRange(sim: Sim, base: number, x: number, z: number, nx: number, nz: number) {
  if (sim.indoors(x, z) || sim.indoors(nx, nz)) return base;
  const a = sim.air(x, z); return base * scentFactor(a.rain, a.wind, a.gust, downwind(a, flat(nx) - flat(x), nz - z));
}
/** How hard the sky is putting out a fire at (x, z). Whether it can reach it (roofs) is the caller's business. */
export function dousingAt(sim: Sim, x: number, z: number) { const a = sim.air(x, z); return dousing(a.rain, a.snow); }

const felt = { move: 1, sight: 1, hearing: 1, scentX: 0, scentZ: 0 };
/** For the HUD: what the weather is doing to this player right now. move: speed on their present heading. sight: how far zombies see, through the air where they stand.
 *  hearing: how far a middling sound of theirs carries. (scentX, scentZ): the wind their scent rides on, length 0 to 1. All 1 and 0 indoors and in clear weather.
 *  The object is reused: copy what you keep. */
export function feltBy(sim: Sim, p: { x: number; z: number; vx: number; vz: number; car: number }) {
  felt.move = felt.sight = felt.hearing = 1; felt.scentX = felt.scentZ = 0;
  if (sim.indoors(p.x, p.z)) return felt;
  felt.move = p.car >= 0 ? 1 : underfoot(sim, p.x, p.z, p.vx, p.vz).move;
  const a = sim.air(p.x, p.z), w = over(a.wind, DEAD.wind);
  felt.sight = sightFactor(a.fog, a.rain, a.snow); felt.hearing = heardRadius(HEAR.medium, background(a.rain, a.snow, a.wind)) / HEAR.medium;
  felt.scentX = a.dx * w || 0; felt.scentZ = a.dz * w || 0; // never -0
  return felt;
}
