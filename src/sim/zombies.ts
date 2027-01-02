import type { Field } from './nav.ts';
import { depthAt, wadeSpeed } from './water.ts';
import { stride } from './walks.ts';
import { FLASH, mireAt, reach, heardRadius, scentRange, sightBetween, sightRange, soundAt } from './exposure.ts';
import { gunOf, headOf, type Player } from './player.ts';
import { hasAtt, MELEE, type ItemId } from './items.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { ARMOR, ATTACH, GROUPS, isBig, NIGHT, PLAYER, SCREAM, ZOMBIES, type Mat, type ZType } from './config.ts';
import { approach, clamp, wrap } from './rng.ts';
import { ALL_PARTS, bit, HELMET, P, Pose, VEST, poseZombie } from './rig.ts';
import { spawnRagdoll } from './ragdoll.ts';
import { isClub, poseTaken, TD_KINDS, TD_STRIKE, tdSecs } from './takedown.ts';
import type { Sim } from './sim.ts';
import { isBed, lyingGap, sleeperIn } from './sleep.ts';
import { SLEEP } from './config.ts';
import { HIDE } from './plants.ts';
import { flat, level, OFF, onto, STOREY } from './levels.ts';
import { followTrail } from './tracks.ts';
import { cellAt, cellX, cellZ } from './structures.ts';

export interface Zombie {
  id: number; type: ZType; alive: boolean; /** knows where you are and never gives up. Only the dev tools make one. */ hunter: boolean;
  x: number; z: number; px: number; pz: number; yaw: number; pyaw: number; scale: number; look: number;
  hp: number; limb: { head: number; armL: number; armR: number; legL: number; legR: number };
  mask: number; crawl: boolean; speed: number; vel: number; /** how much the snow and mud underfoot slow it */ mire: number;
  aware: boolean; sees: boolean; alert: number; lost: number;
  /** sus: how sure an unaware zombie is that it saw someone, 0..1. hx, hz, ht: where it heard or smelled something, and how long it keeps looking. */
  sus: number; hx: number; hz: number; ht: number; /** it has come a long way for that, and finds its way round things */ trek: boolean;
  /** The Butcher of the side quest (quests.ts), and, once it has given up a chase, the way home it follows, deaf and blind. */
  lair?: boolean; home?: Field;
  /** hunt: spots it still means to search after losing you among plants. sx, sz: where it last saw you. veiled: seconds plants have hidden you. */
  hunt: number; sx: number; sz: number; veiled: number;
  /** The footprint or drip it is walking to, by when it was made (0: not following), and when it may take up another trail. */
  trail: number; trailRest: number;
  /** What is left of its riot gear, seconds of frenzy after a scream, and seconds until it can scream again. */
  helmet: number; vest: number; rage: number; cryT: number;
  /** Seconds it stays alight, and who lit it. */
  fire: number; lit: number;
  attackT: number; target: 'player' | 'structure' | 'scream' | 'dog' | null; bashCell: number; bashProp: number; struck: boolean;
  /** Taken from behind: 0 not, else how far through it (0..1), by whose hand (0 once it is being finished), seconds so far and with what (takedown.ts). */
  held: number; heldBy: number; heldT: number; heldK: number;
  stagger: number; staggerAmt: number;
  /** Bullet flinch: strength 0..1, the eased value the pose uses, push direction in the world, and twist. */
  flinch: number; flinchAmt: number; fdx: number; fdz: number; twist: number; phase: number; gait: number; raise: number;
  /** wall: it is going up the outside of a building, this high. */
  climb: { t: number; x0: number; z0: number; x1: number; z1: number; wall?: number } | null;
  /** How far up that wall it is, and the upstairs window it means to get in by (-1: none). */
  high: number; ledge: number; /** falling, this fast (m/s) */ fall: number;
  wanderYaw: number; wanderT: number; stuck: number; groanT: number;
  body: RAPIER.RigidBody; col: RAPIER.Collider; pose: Pose; poseTick: number;
  /** The last half second, so a shot can be judged against what the shooter saw. Servers only. */
  hist: PastZombie[];
}
/** The fields that shape a zombie's pose. */
export type PoseState = Pick<Zombie, 'id' | 'type' | 'scale' | 'x' | 'z' | 'yaw' | 'phase' | 'gait' | 'raise' | 'attackT' | 'held' | 'heldK' | 'staggerAmt' | 'flinchAmt' | 'fdx' | 'fdz' | 'twist' | 'crawl' | 'mask' | 'high'> & { climb: { t: number } | null };
export type PastZombie = PoseState & { tick: number };
function remember(sim: Sim, z: Zombie) {
  const h = z.hist[sim.tick & 31] ??= { id: z.id, type: z.type, scale: z.scale } as PastZombie;
  h.tick = sim.tick; h.x = z.x; h.z = z.z; h.yaw = z.yaw; h.phase = z.phase; h.gait = z.gait; h.raise = z.raise; h.attackT = z.attackT; h.held = z.held; h.heldK = z.heldK; h.staggerAmt = z.staggerAmt;
  h.flinchAmt = z.flinchAmt; h.fdx = z.fdx; h.fdz = z.fdz; h.twist = z.twist; h.high = z.high; h.crawl = z.crawl; h.mask = z.mask; h.climb = z.climb ? { t: z.climb.t } : null;
}

/** What the dark makes of a multiplier right now. */
const dark = (sim: Sim, k: number) => 1 + (k - 1) * sim.nightPower;
/** The share of a hit that hurts: less in the dark. */
export const toughness = (sim: Sim) => dark(sim, NIGHT.taken);
/** Metres a second one of these covers on its way somewhere, all told. */
export const paceOf = (sim: Sim, t: ZType) => { const [a, b] = ZOMBIES[t].speed; return (a + b) / 2 * (t === 'runner' && sim.phase === 'day' ? 0.36 : 1) * dark(sim, NIGHT.speed[t]); };
/** Set it walking to a spot, as if it had heard something there. */
export function sendZombie(z: Zombie, x: number, zz: number, secs: number) { z.hx = x; z.hz = zz; z.ht = Math.max(z.ht, secs); z.alert = Math.max(z.alert, secs); z.trek = true; z.hunt = 0; z.trail = 0; }

/** Size and clothes follow from the id, so they never need sending. */
export const build = (id: number, type: ZType) => ({ scale: ZOMBIES[type].scale * (0.95 + (id * 7919 % 101) / 1000), look: id * 48271 % 1000003 });
export function spawnZombie(sim: Sim, type: ZType, x: number, z: number, hunter: boolean): Zombie {
  const d = ZOMBIES[type], r = sim.rng;
  const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.9, z)
    .enabledTranslations(true, false, true).lockRotations().setCanSleep(false));
  const rad = isBig(type) ? 0.36 : 0.25;
  const col = sim.world.createCollider(RAPIER.ColliderDesc.capsule(0.82 - rad, rad).setMass(d.mass).setFriction(0).setCollisionGroups(GROUPS.zombie), body);
  const yaw = r.range(-3, 3), id = sim.nextId++;
  const zb: Zombie = {
    id, type, alive: true, hunter, x, z, px: x, pz: z, yaw, pyaw: yaw, ...build(id, type),
    hp: d.hp, limb: { head: d.head, armL: d.limb, armR: d.limb, legL: d.limb, legR: d.limb },
    mask: type === 'armored' ? ALL_PARTS | HELMET | VEST : ALL_PARTS, helmet: ARMOR.helmet, vest: ARMOR.vest, rage: 0, cryT: 0, fire: 0, lit: 0, crawl: false, speed: r.range(d.speed[0], d.speed[1]), vel: 0, mire: 1,
    aware: hunter, sees: false, alert: 0, lost: 0, sus: 0, hx: x, hz: z, ht: 0, trek: false, hunt: 0, sx: x, sz: z, veiled: 0, trail: 0, trailRest: 0, attackT: 0, held: 0, heldBy: 0, heldT: 0, heldK: 0, target: null, bashCell: -1, bashProp: -1, struck: false,
    stagger: 0, staggerAmt: 0, flinch: 0, flinchAmt: 0, fdx: 0, fdz: 0, twist: 0, phase: r.range(0, 6), gait: 0, raise: 0, climb: null, high: 0, ledge: -1, fall: 0,
    wanderYaw: yaw, wanderT: 0, stuck: 0, groanT: type === 'crawler' ? r.range(18, 40) : r.range(1, 8), body, col, pose: new Pose(), poseTick: -1, hist: [],
  };
  if (type === 'crawler') goLow(zb);
  sim.zombies.push(zb);
  return zb;
}

/** Down to the ground for good: a crawler, or one that lost a leg. */
function goLow(z: Zombie) { z.crawl = true; z.col.setShape(new RAPIER.Ball(0.26)); z.col.setTranslationWrtParent({ x: 0, y: -0.6, z: 0 }); }

/** Current pose at simulation positions: the exact geometry bullets are tested against. */
export function zombiePose(z: Zombie): Pose { return poseAt(z, z.pose, z.x, z.z, z.yaw); }
export function poseAt(z: PoseState, out: Pose, x: number, zz: number, yaw: number, time?: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw), f = z.flinchAmt;
  poseZombie(out, x, zz, yaw, { time,
    flinchZ: (z.fdx * s + z.fdz * c) * f, flinchX: (z.fdx * c - z.fdz * s) * f, twist: z.twist * f,
    id: z.id, scale: z.scale, phase: z.phase, gait: z.gait, raise: z.raise,
    attack: z.attackT > 0 ? z.attackT / ZOMBIES[z.type].attack : 0, stagger: z.staggerAmt, crawl: z.crawl, climb: z.climb && !z.high ? z.climb.t : 0, mask: z.mask, low: z.type === 'crawler', scream: z.type === 'screamer',
  });
  if (z.held) poseTaken(out, x, zz, yaw, z.scale, z.held, isClub(z.heldK), z.crawl || z.type === 'crawler');
  if (z.high) for (const p of out.p) p.y += z.high; // on its way up a wall
  return out;
}

export function staggerZombie(z: Zombie, t: number, ix: number, iz: number) {
  if (z.climb) return;
  z.stagger = Math.max(z.stagger, t); z.attackT = 0;
  z.body.applyImpulse({ x: ix, y: 0, z: iz }, true);
}

const GROUP: Record<number, keyof Zombie['limb'] | null> = {
  [P.head]: 'head', [P.chest]: null, [P.pelvis]: null, [P.uarmL]: 'armL', [P.farmL]: 'armL', [P.uarmR]: 'armR', [P.farmR]: 'armR',
  [P.thighL]: 'legL', [P.shinL]: 'legL', [P.thighR]: 'legR', [P.shinR]: 'legR',
};
const vel = new Vector3(), imp = new Vector3();

export function damageZombie(sim: Sim, z: Zombie, part: number, dmg: number, dir: Vector3, impulse: number, blast: boolean, at?: Vector3) {
  if (!z.alive || !(z.mask & (1 << part))) return;
  const pose = zombiePose(z), pos = at ?? pose.p[part], g = GROUP[part];
  // Riot gear takes most of it until it breaks. Arms and legs are bare.
  const gear = z.mask & (part === P.head ? HELMET : part === P.chest || part === P.pelvis ? VEST : 0);
  if (gear) sim.emit({ t: 'impact', x: pos.x, y: pos.y, z: pos.z, nx: -dir.x, ny: 0.3, nz: -dir.z, mat: 'metal', block: -1 });
  if (!gear || dmg >= 100) sim.emit({ t: 'blood', x: pos.x, y: pos.y, z: pos.z, dx: dir.x, dy: dir.y, dz: dir.z, amount: clamp(dmg / 45, 0.35, 1.4) });
  if (!sim.auth) return;
  if (z.held && z.heldBy) return finishTakedown(sim, z); // already as good as dead: it was theirs
  if (gear) {
    const left = gear === HELMET ? z.helmet -= dmg : z.vest -= dmg;
    dmg *= blast ? ARMOR.blast : dmg >= 100 ? ARMOR.heavy : ARMOR.thru;
    if (left <= 0) { z.mask &= ~gear; sim.emit({ t: 'break', x: pos.x, y: pos.y, z: pos.z, mat: 'metal', size: gear === HELMET ? 0.6 : 1 }); }
  }
  dmg *= toughness(sim);
  z.hp -= dmg * (g === 'head' || g === null ? 1 : 0.5);
  if (!z.aware) { z.aware = true; z.lost = 0; }
  let head = false;
  if (g) {
    z.limb[g] -= dmg;
    if (z.limb[g] <= 0) {
      if (g === 'head') {
        head = true; z.hp = 0;
        if (dmg >= 40 || blast) { z.mask &= ~bit(P.head); sim.emit({ t: 'sever', x: pos.x, y: pos.y, z: pos.z, head: true }); }
      } else if (g === 'armL' || g === 'armR') {
        const u = g === 'armL' ? P.uarmL : P.uarmR, f = g === 'armL' ? P.farmL : P.farmR;
        sever(sim, z, part === u || blast ? bit(u, f) : bit(f), dir, part);
      } else {
        const t = g === 'legL' ? P.thighL : P.thighR, s = g === 'legL' ? P.shinL : P.shinR;
        sever(sim, z, part === t || blast ? bit(t, s) : bit(s), dir, part);
        if (!z.crawl) { // Lost a leg: it drags itself on.
          z.crawl = true; z.climb = null; z.attackT = 0; z.stagger = 0.7;
          z.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
          goLow(z);
        }
      }
    }
  }
  if (z.hp <= 0) return killZombie(sim, z, part, dir, impulse, head, blast);
  const heavy = ZOMBIES[z.type].mass / 75;
  if (!z.climb) {
    const leg = g === 'legL' || g === 'legR';
    if (blast) { z.stagger = Math.max(z.stagger, clamp(dmg / 110, 0, 0.9) / heavy ** 2); if (dmg > 30 * heavy) z.attackT = 0; }
    else {
      // A bullet rocks it back the way the shot was going, but it keeps coming.
      const add = clamp(dmg / 70, 0, 1) / heavy * (leg ? 1.4 : 1), l = Math.hypot(dir.x, dir.z) || 1, k = add / (z.flinch + add);
      z.fdx += (dir.x / l - z.fdx) * k; z.fdz += (dir.z / l - z.fdz) * k;
      const s = Math.sin(z.yaw), c = Math.cos(z.yaw), off = clamp(((pos.x - z.x) * c - (pos.z - z.z) * s) / 0.16, -1, 1);
      z.twist += (-off * (z.fdx * s + z.fdz * c) - z.twist) * k;
      z.flinch = Math.min(1, z.flinch + add);
      if (z.attackT > 0 && !z.struck) z.attackT = Math.max(0.001, z.attackT - dmg / 220 / heavy); // spoils the swing for a moment
    }
    z.body.applyImpulse({ x: dir.x * impulse, y: 0, z: dir.z * impulse }, true);
  }
}

/** Take hold of it (player.ts decides who may): from now it makes no sound and can do nothing, and it dies when it reaches the ground. */
export function seizeZombie(z: Zombie, p: Player, weapon: string) {
  const k = Math.max(0, TD_KINDS.indexOf(weapon));
  z.held = 0.001; z.heldBy = p.id; z.heldT = 0; z.heldK = k; z.target = null;
  z.attackT = z.stagger = z.staggerAmt = z.flinch = z.flinchAmt = z.vel = z.sus = 0;
  p.tdT = tdSecs(k); p.tdZ = z.id; p.tdK = k;
}
/** The kill itself, at the end, or at once if whoever it is goes down or away, or something else hits the body. */
export function finishTakedown(sim: Sim, z: Zombie) {
  const by = z.heldBy, p = sim.players.get(by), was = sim.shooter, heavy = MELEE[TD_KINDS[z.heldK] as ItemId]!.dmg >= 55;
  z.heldBy = 0; if (p && p.tdZ === z.id) p.tdT = p.tdZ = 0;
  if (z.heldT < tdSecs(z.heldK) * TD_STRIKE) sim.emit({ t: 'sound', id: 'stab', x: z.x, z: z.z, p: by });
  // A heavy blade takes the head clean off.
  z.limb.head = Math.min(z.limb.head, 1); z.hp = Math.min(z.hp, 1);
  sim.shooter = by; sim.gore.quiet = true; // little blood spilt
  damageZombie(sim, z, P.head, heavy ? 999 : 39 / toughness(sim), new Vector3(Math.sin(z.yaw), 0, Math.cos(z.yaw)), 0, false);
  sim.gore.quiet = false; sim.shooter = was;
}
function taken(sim: Sim, z: Zombie, dt: number) {
  const p = sim.players.get(z.heldBy), secs = tdSecs(z.heldK), strike = secs * TD_STRIKE, before = z.heldT;
  z.heldT += dt; z.held = Math.min(1, z.heldT / secs);
  z.body.setTranslation({ x: z.x, y: 0.9, z: z.z }, true); z.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
  if (before < strike && z.heldT >= strike) sim.emit({ t: 'sound', id: 'stab', x: z.x, z: z.z, p: z.heldBy });
  if (!p || !p.alive || p.down > 0 || p.away || p.tdZ !== z.id || z.heldT >= secs) return finishTakedown(sim, z);
  // it turns its back square to them
  if (!z.crawl) z.yaw = wrap(z.yaw + clamp(wrap(Math.atan2(z.x - onto(p.x, z.x), z.z - p.z) - z.yaw), -9 * dt, 9 * dt));
}

const up = new Vector3(0, 0.2, 0);
/** Fire hurts it all over, whatever it wears. It knows where you are by the time it burns. */
export function burnZombie(sim: Sim, z: Zombie, dmg: number) {
  if (!z.alive) return; if (z.held && z.heldBy) return finishTakedown(sim, z);
  z.hp -= dmg * toughness(sim); if (!z.aware) { z.aware = true; z.lost = 0; }
  if (z.hp <= 0) killZombie(sim, z, P.chest, up, 0, false);
}

/** Bodies and limbs are scenery: a server only tells its clients to throw one. */
function fling(sim: Sim, z: Zombie, mask: number, v: Vector3, part: number, push: Vector3, gib: boolean) {
  if (sim.headless) sim.emit({ t: 'ragdoll', z: z.id, x: z.x, mask, v: v.toArray(), part, push: push.toArray(), gib });
  else spawnRagdoll(sim, z.pose, mask, z.scale, z.type, z.look, v, part, push, gib, gib ? 0 : z.id);
}
function sever(sim: Sim, z: Zombie, mask: number, dir: Vector3, part: number) {
  mask &= z.mask;
  if (!mask) return;
  z.mask &= ~mask;
  const v = z.body.linvel();
  fling(sim, z, mask, vel.set(v.x + dir.x * 2, 1.5, v.z + dir.z * 2), part, imp.set(0, 0, 0), true);
  const p = z.pose.p[part];
  sim.emit({ t: 'sever', x: p.x, y: p.y, z: p.z, head: false });
}

function killZombie(sim: Sim, z: Zombie, part: number, dir: Vector3, impulse: number, head: boolean, blast = false) {
  z.alive = false;
  sim.gore.killed(z, blast);
  const v = z.body.linvel();
  zombiePose(z);
  fling(sim, z, z.mask, vel.set(v.x * 0.8, 0, v.z * 0.8), part, imp.copy(dir).multiplyScalar(Math.min(impulse * 1.6, 420)), false);
  sim.world.removeRigidBody(z.body);
  sim.zombies.splice(sim.zombies.indexOf(z), 1);
  sim.kills++; const by = sim.players.get(sim.shooter); if (by) by.kills++;
  sim.emit({ t: 'kill', p: sim.shooter, type: z.type, x: z.x, z: z.z, head }); sim.missions.killed(z); sim.quests.killed(z);
}

export function updateZombies(sim: Sim, dt: number) {
  for (let i = sim.zombies.length - 1; i >= 0; i--) updateZombie(sim, sim.zombies[i], dt);
  if (sim.headless) for (const z of sim.zombies) remember(sim, z);
  if (!sim.auth) return;
  // How much the dead know about each player: drives the HUD, and says so the moment you are seen.
  for (const p of sim.players.values()) {
    let m = 0;
    for (const z of sim.zombies) {
      if (z.held || Math.abs(z.x - p.x) > 40 || Math.abs(z.z - p.z) > 40) continue;
      m = Math.max(m, z.aware ? (z.sees && sim.prey(z.x, z.z).p === p ? 1 : z.hunter ? 0 : 0.7) : z.sus * 0.6);
    }
    if (m >= 1 && p.detect < 1 && p.alive && !p.down) sim.emit({ t: 'msg', p: p.id, text: 'Spotted!' });
    p.detect = m;
  }
}

const toNoise = (sim: Sim, z: Zombie) => Math.hypot(flat(sim.noiseAt!.x) - flat(z.hx), sim.noiseAt!.z - z.hz);
function updateZombie(sim: Sim, z: Zombie, dt: number) {
  const def = ZOMBIES[z.type], r = sim.rng;
  z.px = z.x; z.pz = z.z; z.pyaw = z.yaw;
  if (z.held) { if (sim.auth) taken(sim, z, dt); return; }
  const t = z.body.translation(), lv = z.body.linvel();
  if (!z.climb) {
    z.x = t.x; z.z = t.z; const x = sim.floors.step(z.x, z.z);
    if (x !== z.x) { z.px += x - z.x; z.x = x; z.body.setTranslation({ x, y: 0.9, z: z.z }, true); } // over the top of the stairs, either way
  }
  if (!z.climb && !z.fall && z.ledge < 0 && level(z.x) && !sim.floors.ground.has(cellAt(z.x, z.z))) { // the floor went from under it
    let n = 0; do n++; while (level(z.x) - n > 0 && !sim.floors.ground.has(cellAt(z.x - n * OFF, z.z)));
    z.x -= n * OFF; z.px -= n * OFF; const s = sim.nav.isOpen(z.x, z.z) ? z : sim.openNear(z.x, z.z); z.x = s.x; z.z = s.z; z.high = n * STOREY; z.fall = 0.01;
  }
  if (z.fall) {
    z.fall += 9.81 * dt; z.high = Math.max(0, z.high - z.fall * dt); z.vel = 0; z.attackT = 0; z.body.setTranslation({ x: z.x, y: 0.9, z: z.z }, true); z.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    if (!z.high) { z.hp = Math.max(1, z.hp - Math.max(0, z.fall - 4) * 12); z.stagger = Math.max(z.stagger, 1.4); z.fall = 0; sim.emit({ t: 'sound', id: 'thud', x: z.x, z: z.z }); }
    return;
  }
  z.staggerAmt = approach(z.staggerAmt, z.stagger > 0 ? Math.min(1, z.stagger * 1.6) : 0, dt * 6);
  z.flinch = Math.max(0, z.flinch - dt * 2.2); z.flinchAmt = approach(z.flinchAmt, z.flinch, dt * (z.flinch > z.flinchAmt ? 14 : 4));
  const near = sim.prey(z.x, z.z), p = near.p, d = p?.sleep ? lyingGap(sim, p, z.x, z.z) : near.d, tx = p ? onto(p.x, z.x) : 0, fast = z.type === 'runner' && sim.phase === 'night'; // runners only run after dark

  z.groanT -= dt;
  if (z.groanT <= 0) {
    z.groanT = z.type === 'crawler' ? r.range(18, 40) : r.range(z.aware ? 4 : 7, 14); // crawlers hardly make a sound
    sim.emit({ t: 'groan', x: z.x, z: z.z, kind: z.type, mood: z.aware ? 'alert' : 'idle' });
  }

  if (z.climb) {
    const c = z.climb;
    if (c.wall) {
      c.t = Math.min(1, c.t + dt / (c.wall / CLIMB)); const k = Math.min(1, c.t * 6); z.high = c.wall * c.t; z.raise = approach(z.raise, 1, dt * 3); z.gait = 1; z.phase += dt * 5;
      z.x = c.x0 + (flat(c.x1) - c.x0) * k; z.z = c.z0 + (c.z1 - c.z0) * k;
      if (c.t >= 1) { z.climb = null; z.high = 0; z.x = z.px = c.x1; z.pz = z.z; z.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); z.body.setTranslation({ x: z.x, y: 0.9, z: z.z }, true); z.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      else z.body.setNextKinematicTranslation({ x: z.x, y: 0.9, z: z.z });
      return;
    }
    c.t += dt / (fast ? 0.65 : 1.35);
    const k = Math.min(1, c.t), s = k * k * (3 - 2 * k);
    z.x = c.x0 + (c.x1 - c.x0) * s; z.z = c.z0 + (c.z1 - c.z0) * s;
    z.body.setNextKinematicTranslation({ x: z.x, y: 0.9, z: z.z });
    z.raise = approach(z.raise, 1, dt * 3); z.gait = 0;
    if (k >= 1) { z.climb = null; z.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); z.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
    return;
  }

  sim.builds.tread(z, dt); if (!z.alive) return;

  // Perception, spread across ticks: sight, hearing (see sim.noise) and the smell of blood.
  if ((sim.tick + z.id) % 12 === 0 && !z.home) {
    z.mire = mireAt(sim, z.x, z.z); // snow and mud underfoot: looked up here, not every tick
    z.sees = false; let veiled = false;
    if (p) {
      const ang = Math.abs(wrap(Math.atan2(tx - z.x, p.z - z.z) - z.yaw)), stance = p.prone > 0.5 ? 0.45 : p.crouch > 0.5 ? 0.6 : 1;
      const flash = sim.flash && !sim.indoors(p.x, p.z); // lightning shows you up for a moment
      const bright = flash || p.light || (p.car >= 0 && sim.cars[p.car].lights) || sim.builds.lit(p.x, p.z) || sim.fire.lit(p.x, p.z), clearRange = Math.max(flash ? FLASH.range : 0, bright ? p.light && hasAtt(gunOf(p), 'gunlight') ? ATTACH.gunlight.seen : 17 : 11 * dark(sim, NIGHT.sight), 22 * sim.light) * stance * (z.aware ? 1.4 : 1) * (z.alert > 0 ? 1.2 : 1);
      const range = d < clearRange ? sightRange(clearRange, sightBetween(sim, z.x, z.z, p.x, p.z), p.prone > 0.5, p.crouch > 0.5) : clearRange; // fog, rain and snow in between
      const feel = z.aware ? 2 : 0.9; // right up against it, it knows you are there whichever way it faces
      let look = false, veil = false;
      if (d < range && (d < feel || ang < (z.alert > 0 ? 1.5 : 1.1) || z.aware)) { const h = headOf(p); if (p.sleep) h.y = SLEEP.head; /* above the bed, not inside it */ const ey = z.type === 'crawler' ? 0.6 : 1.55; look = sim.canSee(z.x, ey, z.z, h.x, h.y, h.z); if (look && p.car < 0 && d >= feel) { veil = sim.plants.veil(z.x, ey, z.z, h.x, h.y * HIDE.aim, h.z) >= 1; look = !veil; } } // lean out and they can see your head
      veiled = veil; if (look && z.aware) z.sees = true;
      else if (look) {
        // An unaware zombie needs a moment to make you out: less when you are close, standing, lit or moving fast.
        const near = 1 - d / range, move = 0.35 + clamp(p.speed / 3, 0, 1.2);
        z.sus += 0.2 * (d < feel ? 8 : (0.5 + 3.5 * near * near) * move * (bright ? 1.5 : 1) * (z.alert > 0 ? 1.5 : 1));
        if (z.sus >= 1) z.sees = true;
        else if (z.sus > 0.45) { z.hx = p.x; z.hz = p.z; z.ht = Math.max(z.ht, 3); z.alert = Math.max(z.alert, 4); } // something moved over there
      } else z.sus = Math.max(0, z.sus - 0.05);
      // Blood: a bleeding or badly hurt player can be smelled through walls.
      const scent = (p.bleed > 0 || p.hp < 35) && !depthAt(sim, p.x, p.z) /* water washes the smell away */ ? 3 + 3 * p.bleed + (p.hp < 35 ? 3 : 0) : 0;
      const nose = scent && !z.aware ? scentRange(sim, scent, p.x, p.z, z.x, z.z) : 0; // the wind carries it, the rain washes it out
      if (d < nose) {
        if (z.alert <= 0) sim.gore.drew(z, 'wound', p.x, p.z);
        z.hx = p.x; z.hz = p.z; z.ht = Math.max(z.ht, 4); z.alert = Math.max(z.alert, 6);
        if (d < Math.min(nose, scent) * 0.35) z.sees = z.sees || sim.canSee(z.x, 1.2, z.z, p.x, 1.2, p.z) || d < 1.5;
      }
    }
    if (z.sees && p) { z.sx = p.x; z.sz = p.z; z.hunt = 0; z.veiled = 0; }
    followTrail(sim, z); // footprints or blood it has stumbled on, if nothing else has its attention
    sim.gore.seek(z); // or the smell of its own kind lying dead
    if (z.sees) {
      if (!z.aware) {
        z.aware = true; z.sus = 0; z.ht = 0; sim.emit({ t: 'groan', x: z.x, z: z.z, kind: z.type, mood: 'alert' }); z.groanT = r.range(3, 7);
        // Its cry brings the others: the close ones know where you are, the rest come to look.
        if (p) for (const o of sim.zombies) if (o !== z && !o.aware) {
          const od = sim.floors.gap(o.x, o.z, z.x, z.z);
          if (od < 14 && (od < 6 || o.alert <= 0)) sim.gore.drew(o, 'cry', z.x, z.z);
          if (od < 6) { o.aware = true; o.lost = 0; } else if (od < 14) { o.alert = Math.max(o.alert, 10); o.hx = p.x; o.hz = p.z; o.ht = 10; }
        }
      }
      z.lost = 0;
    } else if (z.aware && !z.hunter) {
      z.lost += 0.2; z.veiled = veiled ? z.veiled + 0.2 : 0;
      if (z.veiled >= HIDE.lose) { z.aware = false; z.veiled = z.lost = 0; z.hx = z.sx; z.hz = z.sz; z.hunt = HIDE.hunt; z.alert = z.ht = HIDE.search; } // you slipped into the corn: it searches where it saw you last
      if (z.lost > NIGHT.memory[0] + (NIGHT.memory[1] - NIGHT.memory[0]) * sim.nightPower) { z.aware = false; z.alert = 6; }
    }
    if (z.trek) { // a way there is worked out around wherever the last noise was: when that is somewhere else or over, this is the noise
      if (z.aware || z.ht <= 0) z.trek = false;
      else if (!sim.noiseAt) { if (!sim.nav.clearLine(z.x, z.z, z.hx, z.hz)) sim.noiseAt = { x: z.hx, z: z.hz, t: 3 }; }
      else if (toNoise(sim, z) < 3) sim.noiseAt.t = Math.max(sim.noiseAt.t, 3);
    }
  }
  z.rage = Math.max(0, z.rage - dt); z.cryT = Math.max(0, z.cryT - dt); z.alert = Math.max(0, z.alert - dt); z.ht = Math.max(0, z.ht - dt);

  const setV = (vx: number, vz: number, accel: number) => {
    const ex = vx - lv.x, ez = vz - lv.z, e = Math.hypot(ex, ez), a = accel * dt;
    const k = e > a ? a / e : 1;
    z.body.setLinvel({ x: lv.x + ex * k, y: 0, z: lv.z + ez * k }, true);
  };
  const turn = (yaw: number, rate: number) => { z.yaw = wrap(z.yaw + clamp(wrap(yaw - z.yaw), -rate * dt, rate * dt)); };
  const sp = Math.hypot(lv.x, lv.z);
  z.vel = sp;
  z.gait = approach(z.gait, z.crawl ? 1 : clamp(sp / 1.3, 0, 2), dt * 6);
  z.phase += sp * dt * (z.type === 'crawler' ? 3.6 : z.crawl ? 7 : Math.PI * 2 / stride(z.id, z.scale, z.gait)) / z.scale; // as far as the feet go, so they don't slide
  z.raise = approach(z.raise, z.aware && (d < 9 || z.type === 'crawler') ? 1 : 0.1, dt * 1.6);

  if (z.stagger > 0) { z.stagger -= dt; setV(0, 0, 7); return; }

  const reach = def.reach * (z.crawl ? 0.95 : 1);
  if (z.attackT > 0) {
    const hitAt = def.attack * 0.45;
    z.attackT += dt;
    if (z.target === 'scream') {
      if (p) turn(Math.atan2(tx - z.x, p.z - z.z), 4);
      if (!z.struck && z.attackT > def.attack * 0.5) { z.struck = true; scream(sim, z); }
      setV(0, 0, 8);
    } else if (z.target === 'player' && p) {
      turn(Math.atan2(tx - z.x, p.z - z.z), 4);
      if (!z.struck && z.attackT > hitAt) {
        z.struck = true;
        const ang = Math.abs(wrap(Math.atan2(tx - z.x, p.z - z.z) - z.yaw));
        if (d < reach + 0.3 && ang < 0.9 && !p.climb && p.high < 1.2) {
          const arms = (z.mask & bit(P.farmL) ? 0.5 : 0) + (z.mask & bit(P.farmR) ? 0.5 : 0);
          const dmg = def.dmg * dark(sim, NIGHT.dmg) * r.range(0.8, 1.25) * (0.45 + 0.55 * arms) * (z.crawl && z.type !== 'crawler' ? 0.6 : 1);
          if (p.car >= 0) { sim.garage.claw(p, z, dmg); return; }
          sim.hurtPlayer(p, dmg, isBig(z.type) ? 0.4 : 0.2, (tx - z.x) / (d + 0.01), (p.z - z.z) / (d + 0.01), z.crawl ? 'low' : 'bite');
          p.grabbed = Math.max(p.grabbed, arms > 0 ? 0.5 : 0);
          sim.emit({ t: 'sound', id: 'hit', x: p.x, z: p.z });
        }
      }
      setV(0, 0, 8);
    } else if (z.target === 'dog') {
      const q = sim.dogs.list.find(o => o.id === z.bashProp); // which dog: the slot is free while it is not bashing furniture
      if (q) {
        turn(Math.atan2(q.x - z.x, q.z - z.z), 4);
        if (!z.struck && z.attackT > hitAt) { z.struck = true; if (sim.floors.gap(z.x, z.z, q.x, q.z) < reach + 0.3) sim.dogs.hurt(q, def.dmg * dark(sim, NIGHT.dmg) * r.range(0.8, 1.25)); }
      }
      setV(0, 0, 8);
    } else {
      if (!z.struck && z.attackT > hitAt) { z.struck = true; bash(sim, z, def.structure * dark(sim, NIGHT.structure) * r.range(0.8, 1.2)); }
      setV(0, 0, 8);
    }
    if (z.attackT >= def.attack) { z.attackT = 0; z.target = null; }
    return;
  }

  // A screamer hangs back where it can see you and calls the rest. Hurt it while it draws breath and the scream comes late; shove or kill it and it never comes.
  if (z.type === 'screamer' && z.aware && z.sees && p && d < SCREAM.sight && z.cryT <= 0) {
    z.attackT = 0.001; z.target = 'scream'; z.struck = false; z.cryT = SCREAM.every;
    sim.emit({ t: 'sound', id: 'inhale', x: z.x, z: z.z }); return;
  }

  if (z.aware && p && d < reach && p.high < 1.2 && (z.sees || sim.canSee(z.x, 1.2, z.z, p.x, 1.2, p.z))) {
    z.attackT = 0.001; z.target = 'player'; z.struck = false;
    if (r.next() < 0.45) sim.emit({ t: 'groan', x: z.x, z: z.z, kind: z.type, mood: 'attack' });
    return;
  }

  // A dog nearer than anyone it can see. With no dog about this is null and nothing below changes.
  const dog = sim.dogs.preyOf(z, p && z.sees ? d : Infinity);
  if (dog && dog.straight && dog.dist < reach) { z.attackT = 0.001; z.target = 'dog'; z.struck = false; z.bashProp = dog.dog.id; return; }

  if (z.type === 'screamer' && z.aware && z.sees && p && d < SCREAM.stand) { turn(Math.atan2(tx - z.x, p.z - z.z), 4); setV(0, 0, 5); return; }

  // Steering
  let gx = 0, gz = 0, go = false, speed = z.speed;
  if (z.type === 'crawler') { const w = scaleWall(sim, z, p); if (w === true) { setV(0, 0, 9); return; } if (w) { gx = w.x - z.x; gz = w.z - z.z; go = true; } }
  const c = cellAt(z.x, z.z);
  const field = dog ? sim.dogs.field : z.home ? z.home : z.aware && p ? p.field : z.alert > 0 && sim.noiseAt && (!z.trek || toNoise(sim, z) < 12) ? sim.noiseField : sim.gore.fieldFor(z);
  // With nobody in sight, a running generator or a burning lamp is the next best thing.
  const m = z.sees || z.home || dog ? null : sim.builds.lure(z.x, z.z);
  if (m) {
    const mx = m.x - z.x, mz = m.z - z.z, l = Math.hypot(mx, mz) + 0.01, near = Math.max(0, l - 1);
    if (sim.nav.clearLine(z.x, z.z, z.x + mx / l * near, z.z + mz / l * near) && sim.canSee(z.x, 1.2, z.z, m.x, 1.2, m.z)) {
      if (l < reach + 0.1) { z.attackT = 0.001; z.target = 'structure'; z.struck = false; z.bashCell = cellAt(m.x + 0.01, m.z + 0.01); z.bashProp = -1; turn(Math.atan2(mx, mz), 6); return; }
      gx = mx; gz = mz; go = true;
    }
  }
  if (go) { /* off to break it */ }
  else if (dog?.straight) { gx = dog.dog.x - z.x; gz = dog.dog.z - z.z; go = true; }
  else if (!dog && z.aware && z.sees && p && d < 14 && sim.nav.clearLine(z.x, z.z, p.x, p.z)) { gx = tx - z.x; gz = p.z - z.z; go = true; }
  else if (!dog && !z.aware && z.ht > 0 && Math.hypot(z.hx - z.x, z.hz - z.z) < 1.2 && !(z.trail && followTrail(sim, z, true))) { // got there, and no trail leads on: look around
    z.ht = 0; z.wanderT = r.range(1, 3); z.wanderYaw = 99;
    if (z.hunt > 0) { z.hunt--; z.hx = z.sx + r.range(-1, 1) * HIDE.around; z.hz = z.sz + r.range(-1, 1) * HIDE.around; z.ht = HIDE.search; z.alert = Math.max(z.alert, HIDE.search); }
  }
  else if (!dog && !z.aware && z.ht > 0 && sim.nav.clearLine(z.x, z.z, z.hx, z.hz)) { gx = z.hx - z.x; gz = z.hz - z.z; go = true; speed *= 0.75; } // go and see what that was
  else if (field?.valid && c >= 0) {
    const n = sim.nav.next(field, c);
    if (n >= 0) {
      const ob = sim.st.obstacle(n), nx = onto(cellX(n), z.x), nz = cellZ(n);
      gx = nx - z.x; gz = nz - z.z; go = true;
      if (ob !== 'free') {
        const close = Math.hypot(gx, gz) < (isBig(z.type) ? 0.95 : 0.78);
        // Somebody asleep on it: they come up to the bed without a sound, not over or through it.
        const m2 = close && sim.builds.at.get(n); if (m2 && isBed(m2) && sleeperIn(sim, m2.id) && !isBig(z.type)) { turn(Math.atan2(gx, gz), 6); setV(0, 0, 6); return; }
        if (close && ob === 'vault' && !z.crawl && !isBig(z.type)) { if (startClimb(sim, z, n)) return; }
        if (close) { z.attackT = 0.001; z.target = 'structure'; z.struck = false; z.bashCell = n; z.bashProp = -1; turn(Math.atan2(gx, gz), 6); return; }
      } else {
        // Look one cell further ahead for smoother lines.
        const n2 = sim.nav.next(field, n);
        if (n2 >= 0 && sim.st.obstacle(n2) === 'free') { gx = onto(cellX(n2), z.x) - z.x; gz = cellZ(n2) - z.z; }
      }
    }
  }
  if (!go && !dog && z.aware && p && (z.hunter || z.sees) && d > 3) { gx = tx - z.x; gz = p.z - z.z; go = true; } // beyond the field: head straight over
  if (!go && !dog && z.trek && !z.aware && z.ht > 0) { // a long way still: straight on, round whatever stands there
    const yaw = Math.atan2(z.hx - z.x, z.hz - z.z), side = z.id & 1 ? 1 : -1;
    for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2]) { const u = Math.sin(yaw + o * side), v = Math.cos(yaw + o * side); if (sim.nav.isOpen(z.x + u * 0.7, z.z + v * 0.7) && sim.nav.isOpen(z.x + u * 1.5, z.z + v * 1.5)) { gx = u; gz = v; go = true; speed *= 0.75; break; } }
  }
  if (!go && !dog && !z.aware) { // Wander
    z.wanderT -= dt;
    if (z.type === 'crawler' && z.alert <= 0) z.wanderYaw = 99; // lies in wait
    else if (z.wanderT <= 0) { z.wanderT = r.range(2, 7); z.wanderYaw = r.next() < 0.4 - 0.15 * sim.nightPower ? 99 : r.range(-3.1, 3.1); }
    if (z.wanderYaw < 10) {
      gx = Math.sin(z.wanderYaw); gz = Math.cos(z.wanderYaw); speed *= 0.4; go = true;
      if (!sim.nav.isOpen(z.x + gx * 0.8, z.z + gz * 0.8)) { z.wanderT = 0; go = false; }
    }
  }
  if (!z.aware && (z.alert > 0 || sim.gore.going(z))) speed *= 0.8; // the same pace to a smell as to a noise
  if (z.aware || z.alert > 0 || sim.gore.going(z) || dog) speed *= dark(sim, NIGHT.speed[z.type]);
  if (z.type === 'runner') { if (!fast) speed *= 0.36; else if (!z.aware) speed *= 0.3; }
  if (z.aware && z.sees && !z.crawl && d < 6) speed *= 1.0; // once it has seen you it lunges the last few metres
  if (z.type === 'crawler') { if (!(z.mask & bit(P.farmL)) || !(z.mask & bit(P.farmR)) || !(z.mask & bit(P.shinL)) || !(z.mask & bit(P.shinR))) speed *= 0.5; }
  else if (z.crawl) speed = Math.min(0.75, speed * 0.5);
  if (z.rage > 0) speed *= SCREAM.speed;
  if (z.type !== 'crawler') speed *= sim.builds.slow(z.x, z.z); // it slips under the wire
  speed *= z.mire;
  if (z.trek && !z.aware && d > SLEEP.danger) speed *= Math.min(sim.rate, SLEEP.hurry); // far off and unseen, it keeps up with the clock
  if (!go) { setV(0, 0, 5); z.stuck = 0; return; }
  speed *= wadeSpeed(sim, z.x, z.z);

  const yaw = Math.atan2(gx, gz);
  turn(yaw, fast ? 7 : 3.6);
  const align = clamp(Math.cos(wrap(yaw - z.yaw)), 0.15, 1);
  const k = sim.nightPower, lurch = fast ? 1 : 0.8 + 0.15 * k + (0.3 - 0.15 * k) * Math.sin(z.phase * 2 + z.id); // steadier on their feet in the dark
  const l = Math.hypot(gx, gz) || 1;
  speed *= 1 - 0.45 * z.flinch;
  setV(gx / l * speed * align * lurch, gz / l * speed * align * lurch, (fast ? 9 : 6) * (1 - 0.5 * z.flinch));

  // Blocked by furniture? Claw at it.
  if (sp < speed * 0.25) z.stuck += dt; else z.stuck = Math.max(0, z.stuck - dt * 2);
  if (z.stuck > 0.7) {
    z.stuck = 0.2;
    const h = sim.castRay(z.x, 0.4, z.z, gx / l, 0, gz / l, 0.95, GROUPS.qBullet);
    const tag = h && sim.tags.get(h.collider.handle);
    if (tag && tag.kind === 'prop' && tag.p.kind !== 'wreck') { z.attackT = 0.001; z.target = 'structure'; z.struck = false; z.bashCell = -1; z.bashProp = tag.p.id; }
  }
}

/** Everyone in earshot knows where you are, and the near ones go into a frenzy. Rain muffles it. */
function scream(sim: Sim, z: Zombie) {
  const air = soundAt(sim, z.x, z.z), carry = heardRadius(SCREAM.carry, air.bg), frenzy = heardRadius(SCREAM.frenzy, air.bg);
  sim.emit({ t: 'sound', id: 'scream', x: z.x, z: z.z });
  for (const o of sim.zombies) if (o !== z) {
    const d = sim.floors.gap(o.x, o.z, z.x, z.z), ux = flat(o.x) - flat(z.x), uz = o.z - z.z;
    if (d < reach(air, carry, ux, uz)) { if (!o.aware) sim.gore.drew(o, 'cry', z.x, z.z); o.aware = true; o.lost = 0; o.sus = 0; }
    if (d < reach(air, frenzy, ux, uz)) o.rage = SCREAM.time;
  }
}

/** Metres a second up a wall. */
const CLIMB = 0.9;
/** Crawlers don't need the stairs: with somebody upstairs, they go up the outside wall and in at a window. Boards have to be broken from out there.
 *  Returns true while busy with that, or the foot of the wall to make for. */
function scaleWall(sim: Sim, z: Zombie, p: Player | null): true | { x: number; z: number } | null {
  const { st, floors } = sim;
  if (level(z.x) && !floors.floorAt(z.x, z.z) && !floors.lane.has(cellAt(z.x, z.z))) { // hanging on outside
    z.high = 0.6; const c = z.ledge, ob = c >= 0 ? st.obstacle(c) : 'wall'; if (c >= 0) z.yaw = Math.atan2(cellX(c) - z.x, cellZ(c) - z.z);
    if (ob === 'boards') { z.attackT = 0.001; z.target = 'structure'; z.struck = false; z.bashCell = c; z.bashProp = -1; return true; }
    if (ob === 'vault' && startClimb(sim, z, c)) { if (z.climb) { z.ledge = -1; z.high = 0; } return true; }
    z.x = z.px = flat(z.x); z.ledge = -1; z.high = 0; z.stagger = 1; z.body.setTranslation({ x: z.x, y: 0.9, z: z.z }, true); return true; // nothing to hold on to
  }
  const k = p ? level(p.x) : 0; if (!p || !z.aware || !k || level(z.x)) return null;
  const b = floors.tallAt(p.x, p.z); if (!b || floors.tallAt(z.x, z.z) === b) return null;
  let best: { x: number; z: number; c: number } | null = null, bd = 14;
  for (const w of floors.windows(b)) {
    if (level(w.x) !== k) continue; const fx = flat(w.x); if (Math.abs(fx - z.x) > bd || Math.abs(w.z - z.z) > bd) continue;
    const u = w.axis === 'z' ? fx + Math.sign(fx - (b.x0 + b.x1) / 2) * 0.6 : fx, v = w.axis === 'x' ? w.z + Math.sign(w.z - (b.z0 + b.z1) / 2) * 0.6 : w.z, d = Math.hypot(u - z.x, v - z.z);
    if (d >= bd || !sim.nav.isOpen(u, v) || sim.zombies.some(o => o !== z && (o.climb?.wall || level(o.x) === k) && Math.hypot(flat(o.x) - u, o.z - v) < 0.7) || (d > 0.4 && !sim.nav.clearLine(z.x, z.z, u, v))) continue;
    bd = d; best = { x: u, z: v, c: w.cells[1] ?? w.cells[0] };
  }
  if (!best) return null;
  if (bd > 0.3) return best;
  z.climb = { t: 0, x0: z.x, z0: z.z, x1: best.x + k * OFF, z1: best.z, wall: k * STOREY }; z.ledge = best.c; z.yaw = Math.atan2(flat(cellX(best.c)) - best.x, cellZ(best.c) - best.z);
  z.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); sim.emit({ t: 'bash', x: z.x, z: z.z, mat: 'wood' }); return true;
}

function startClimb(sim: Sim, z: Zombie, cell: number) {
  const axis = sim.st.vaultAxis(cell);
  const sx = axis === 'z' ? Math.sign(cellX(cell) - z.x) : 0, sz = axis === 'x' ? Math.sign(cellZ(cell) - z.z) : 0;
  const x1 = sx ? cellX(cell) + sx * 0.6 : cellX(cell), z1 = sz ? cellZ(cell) + sz * 0.6 : cellZ(cell);
  if (!sim.nav.isOpen(x1, z1)) return false;
  for (const o of sim.zombies) if (o !== z && o.climb && Math.hypot(o.climb.x1 - x1, o.climb.z1 - z1) < 0.45) return true; // wait for your turn
  const w = sim.st.windowAt.get(cell);
  if (w) sim.st.breakGlass(w, sx, sz);
  z.climb = { t: 0, x0: z.x, z0: z.z, x1, z1 };
  z.yaw = Math.atan2(sx, sz);
  z.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  return true;
}

function bash(sim: Sim, z: Zombie, dmg: number) {
  const dx = Math.sin(z.yaw), dz = Math.cos(z.yaw);
  if (z.bashProp >= 0) {
    const p = sim.props.find(q => q.id === z.bashProp);
    if (p) {
      p.body.applyImpulse({ x: dx * dmg * 3, y: 0, z: dz * dmg * 3 }, true);
      const t = p.body.translation();
      if (p.kind !== 'barrel') sim.damageProp(p, dmg, dx, dz);
      sim.emit({ t: 'bash', x: t.x, z: t.z, mat: 'wood' });
    }
    return;
  }
  const c = z.bashCell, ob = sim.st.obstacle(c), m = sim.builds.at.get(c);
  if (m && (m.kind === 'generator' || m.kind === 'flood')) { sim.builds.damage(m, dmg * (isBig(z.type) ? 2 : 1), dx, dz); sim.emit({ t: 'bash', x: m.x, z: m.z, mat: 'metal' }); return; }
  if (ob === 'free' || ob === 'solid') return;
  const w = sim.st.windowAt.get(c), door = sim.st.doorAt.get(c), bag = ob === 'vault' && sim.builds.bag(c);
  let mat: Mat = 'wood';
  if (bag) { mat = 'sandbag'; sim.builds.damage(bag, dmg * (isBig(z.type) ? 2 : 1), dx, dz); }
  else if (ob === 'door') { mat = door!.mat; sim.st.damageDoor(door!, dmg, dx, dz); }
  else if (ob === 'boards') {
    sim.st.breakGlass(w!, dx, dz);
    for (let i = w!.boards.length - 1; i >= 0; i--) if (w!.boards[i].alive) { if (w!.boards[i].metal) mat = 'metal'; sim.st.damageBoard(w!, w!.boards[i], dmg, dx, dz); break; }
  } else {
    const col = sim.st.cells.get(c)!, b = col[2] ?? col[1] ?? col[3] ?? col[0];
    if (b) { mat = b.mat; sim.st.damageBlock(b, dmg * (isBig(z.type) ? 1.6 : 0.2), dx, dz); if (isBig(z.type)) for (const o of [col[0], col[1], col[3]]) if (o) sim.st.damageBlock(o, dmg, dx, dz); }
  }
  sim.emit({ t: 'bash', x: cellX(c), z: cellZ(c), mat });
}
