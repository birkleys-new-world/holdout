// Zombies, corpses and the player. Zombies and corpses share one instanced skeleton renderer.
import * as THREE from 'three';
import { LEAN, SEATS } from '../sim/cars.ts';
import { ATTACH, PLAYER, TICK, ZOMBIES, type ZType } from '../sim/config.ts';
import { legsBroken } from '../sim/carry.ts';
import { INJURY } from '../sim/injuries.ts';
import { hasAtt } from '../sim/items.ts';
import { clamp, Rng, wrap } from '../sim/rng.ts';
import { HIP, jointWorld, P, PARTS, Pose, setJoint, setRoot, setTurn, STAND } from '../sim/rig.ts';
import { gunOf, gunY, type Player } from '../sim/player.ts';
import type { Sim } from '../sim/sim.ts';
import { flat as ground, level, onto, STOREY } from '../sim/levels.ts';
import { shown, up as floorY } from './storeys.ts';
import { poseAt } from '../sim/zombies.ts';
import { Kit, mesh, vmat } from './geo.ts';
import { strike, SWINGS, type Strike } from './swing.ts';
import { takeArms, takenBody } from './takedown.ts';
import { TD_KINDS, tdSecs } from '../sim/takedown.ts';
import type { Zombie } from '../sim/zombies.ts';
import { dress as dressGun, gunModels, meleeGeo, type GunModel, chuteGeo } from './models.ts';
import { B } from './body.ts';
import { sinkAt } from './water.ts';
import { Crowd, Figure, opts, type Gear, type Rags } from './people.ts';
import { blade, carried, ease, fromHand, GRIP, HOLDS, onFore, onGrip, planted, shouldered, sightHead, LAID, type Swing } from './hold.ts';
import { grasp, leg, pointed, reach, round } from './limbs.ts';
import { along, Down, down as lying, HIPS } from './prone.ts';
import { motionReady, Mover } from './motion.ts';
import type { Bed } from './sleep.ts';

interface Look { cloth: THREE.Color; pants: THREE.Color; skin: THREE.Color; blood: number; apron?: boolean }
const looks = new Map<number, Look>();
function lookOf(seed: number, type: string): Look {
  let l = looks.get(seed);
  if (!l) {
    const r = new Rng(seed + 1), skin = new THREE.Color(r.pick([0xc4b19c, 0xbba48c, 0xcabdac, 0xb09a86, 0x9a7c62, 0x7c5f4a, 0x5f4838])).lerp(new THREE.Color(r.pick([0x8c9488, 0x9a9690, 0x8a8a94])), r.range(0.3, 0.6));
    const cloth = new THREE.Color(type === 'brute' ? r.pick([0x3b3f33, 0x4d3a2c]) : type === 'runner' ? r.pick([0x6f2f2a, 0x74622e, 0x7a4426]) : type === 'screamer' ? r.pick([0xa8a294, 0x9a9c98]) : type === 'crawler' ? r.pick([0x2c2e24, 0x33302a]) : type === 'armored' ? 0x1f262e : r.pick([0x566676, 0x7a6e58, 0x4c5c46, 0x74443e, 0x434c68, 0x908c7e, 0x785252, 0x9c9486, 0x44605f, 0x7e6a42, 0x564a5e, 0x34383e]));
    const pants = new THREE.Color(r.pick([0x3a4a66, 0x4a5b78, 0x6e604a, 0x474a44, 0x5a5148, 0x2b2c30]));
    if (type === 'screamer') { skin.set(0xb9b7ac); pants.set(0x8d877a); } else if (type === 'armored') pants.set(0x171b21); else if (type === 'crawler') { skin.multiplyScalar(0.7); pants.set(0x26251f); }
    l = { cloth, skin, pants, blood: type === 'armored' ? r.range(0.08, 0.25) : r.range(0.15, 0.62) };
    if (type === 'butcher') { l.apron = true; l.cloth.set(0x8a8478); l.pants.set(0x17181b); l.skin.set(0xa8948a); l.blood = 0.34; }
    looks.set(seed, l);
  }
  return l;
}

/** What a zombie on the smooth body has on: the same colours as before, plus hair, sleeves and whatever else they died in. */
const rags = new Map<number, Rags>();
function ragsOf(seed: number, type: string): Rags {
  let g = rags.get(seed);
  if (!g) {
    const l = lookOf(seed, type), r = new Rng(seed * 31 + 7), big = type === 'brute' || type === 'butcher', gear = type === 'armored', bare = type === 'crawler' || type === 'screamer';
    const body = big ? 2 : type === 'screamer' ? 1 : gear ? 0 : r.next() < 0.42 ? 1 : r.next() < 0.22 ? 2 : 0;
    let o = body === 1 ? (r.next() < 0.7 ? opts('long') : opts('short')) : r.next() < 0.6 ? opts('short') : r.next() < 0.5 ? opts('fringe') : 0; if (big && r.next() < 0.6) o = opts('fringe'); if (type === 'screamer') o = opts('long');
    if (!big && !gear && !bare) { if (r.next() < 0.13) o = (o & ~opts('short')) | opts('cap'); const k = r.next(); if (k < 0.2) o |= opts('hood'); else if (k < 0.44) o |= opts('jacket'); else if (k < 0.54 && body !== 1) o |= opts('tie'); if (body === 1 && r.next() < 0.3) o |= opts('skirt'); }
    if (l.apron) o |= opts('apron');
    const hair = new THREE.Color(r.pick([0x1a1410, 0x2f2016, 0x2f2016, 0x4a2f1c, 0x7a6038, 0x5c5854])), skirt = o & opts('skirt');
    g = { top: l.cloth, pants: l.pants, skin: l.skin, hair, print: big || gear || bare ? 0 : r.pick([0, 0, 1, 1, 2, 3, 3, 4]), blood: l.blood, body, seed: r.next(), opts: o, sleeve: gear || o & (opts('jacket') | opts('tie')) ? 2 : bare ? r.range(-0.2, 0.3) : r.next() < 0.45 ? r.range(0.3, 0.5) : r.next() < 0.25 ? r.range(0.6, 0.85) : 2, leg: skirt ? 0.1 : gear ? 2 : r.next() < 0.2 ? r.range(0.45, 0.7) : r.next() < 0.3 ? r.range(0.75, 0.9) : 2 };
    rags.set(seed, g);
  }
  return g;
}

export class DeadView {
  private crowd: Crowd;
  pose = new Pose(); fade = new Map<number, number>();
  constructor(scene: THREE.Scene) { this.crowd = new Crowd(scene); }
  private put(pose: Pose, mask: number, scale: number, seed: number, type: ZType, fade: number, extraBlood = 0, solid = false) {
    const hip = pose.p[P.pelvis], ox = ground(hip.x) - hip.x, oy = (solid ? level(hip.x) * STOREY : floorY(hip.x, hip.z)) - sinkAt(hip.x, hip.z);
    this.crowd.put(pose, mask, scale, type === 'brute' || type === 'butcher' ? 1.08 : type === 'screamer' ? 0.92 : 1, ragsOf(seed, type), fade, extraBlood, ox, oy, solid);
  }
  /** visible(x, z) decides whether the local player can see a spot right now. */
  update(sim: Sim, alpha: number, dt: number, visible: (x: number, z: number, low?: boolean) => boolean, fx: number, fz: number) {
    this.crowd.begin();
    const ids = new Set<number>();
    for (const z of sim.zombies) {
      ids.add(z.id);
      if (Math.abs(ground(z.x) - fx) > 34 || Math.abs(z.z - fz) > 34) { this.fade.set(z.id, 0); continue; }
      const x = z.px + (z.x - z.px) * alpha, zz = z.pz + (z.z - z.pz) * alpha, yaw = z.pyaw + wrap(z.yaw - z.pyaw) * alpha;
      let f = this.fade.get(z.id) ?? 0;
      f = clamp(f + (visible(x, zz, z.crawl) ? dt * 9 : -dt * 4), 0, 1); this.fade.set(z.id, f);
      if (f <= 0.02) continue;
      this.put(poseAt(z, this.pose, x, zz, yaw, sim.time), z.mask, z.scale, z.look, z.type, f, 1 - z.hp / ZOMBIES[z.type].hp > 0.3 ? 0.15 : 0);
    }
    for (const id of this.fade.keys()) if (!ids.has(id)) this.fade.delete(id);
    for (const c of sim.corpses) if (Math.abs(ground(c.pose.p[1].x) - fx) < 34 && Math.abs(c.pose.p[1].z - fz) < 34 && shown(c.pose.p[1].x, c.pose.p[1].z)) this.put(c.pose, c.mask, c.scale, c.look, c.type, 1, 0.12, true);
    this.crowd.end();
  }
}

// --- player -----------------------------------------------------------------------------------
const BLK = 0x1d1f21, TAN = 0x6d6048;

const down = new THREE.Vector3(0, -1, 0), S = new THREE.Vector3(), E = new THREE.Vector3(), D = new THREE.Vector3(), PL = new THREE.Vector3(), V = new THREE.Vector3(), T = new THREE.Vector3(), HL = new THREE.Vector3(), eu = new THREE.Euler();
const K = new THREE.Vector3(), q2 = new THREE.Quaternion(), QY = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0), EYE = new THREE.Vector3(), GP = new THREE.Vector3(), GQ = new THREE.Quaternion(), TORCH = new THREE.Quaternion(), ARMS: Swing = { free: new THREE.Vector3(), freePole: new THREE.Vector3(), gunPole: new THREE.Vector3() }, RH = new THREE.Vector3();
/** Sprinting: how much of the way to the mouse the chest and the head turn. The gun rides on the chest. */
/** Which way an elbow goes with weight on the hand: back towards the feet and out, as in a push-up; up as well once the hand is back beside the ribs, low when it is out in front. side: 1 left, -1 right. */
const PROP = { out: 0.42, back: 0.8, up: [-0.55, 0.45] }, PV = new THREE.Vector3(), PS = new THREE.Vector3();
function propped(pose: Pose, side: number, hand: THREE.Vector3, s: number, c: number) {
  jointWorld(pose, side > 0 ? P.uarmL : P.uarmR, 1, PS); const ahead = (hand.x - PS.x) * s + (hand.z - PS.z) * c, k = ease(clamp((0.12 - ahead) / 0.24, 0, 1)), out = PROP.out + (1 - k) * 0.25;
  return PV.set(c * side * out - s * PROP.back, PROP.up[0] + (PROP.up[1] - PROP.up[0]) * k, -s * side * out - c * PROP.back);
}
/** From the ground to the gun the free hand goes round the shoulder, this far out. */ const BOW = 0.22;
const GLANCE = { chest: 0.42, head: 0.78 };
/** The flashlight: half-angle in radians, and reach in metres. */
export const BEAM = { angle: 0.5, range: 34 };
/** Half angle of a beam from its reach: a weapon light is both longer and wider. */
export const beamAngle = (range: number) => range > 40 ? ATTACH.gunlight.angle : BEAM.angle;
export class PlayerView {
  fig = new Figure(); move = new Mover(); private hold: (THREE.Quaternion | null)[] = [null, null]; private hq = [new THREE.Quaternion(), new THREE.Quaternion()];
  pose = new Pose(); group = new THREE.Group(); guns: Record<string, GunModel>;
  /** Where the flashlight shines, for working out what you can see at night. `w` is 1 when it is on. */
  beam = { from: new THREE.Vector3(), dir: new THREE.Vector4() };
  gunPos = new THREE.Vector3(); muzzle = new THREE.Vector3(); gunQ = new THREE.Quaternion(); light: THREE.SpotLight; flash: THREE.Mesh; flashT = 0; deadT = 0;
  private chute: THREE.Group; private arms: Record<string, THREE.Mesh> = {}; private hit: Strike = { at: [0, 0, 0], q: new THREE.Quaternion(), twist: 0, bend: 0, out: 0 };
  /** 0..1: sat on the ground, being dragged. */ private sit = 0;
  /** How far the walk has dropped the hips, and the sideways weight shift: the camera rides on these. */
  bob = 0; shiftX = 0; shiftZ = 0;
  /** id: whose colours to wear. friend: their flashlight casts no shadows, which are expensive. */
  constructor(scene: THREE.Scene, cookie: THREE.Texture, id = 0, friend = false) {
    const mat = vmat({ roughness: 0.8 });
    this.group.add(this.fig.group); this.dress();
    this.guns = gunModels(vmat({ roughness: 0.45, metalness: 0.4 }));
    for (const k in this.guns) this.group.add(this.guns[k].root);
    for (const k in SWINGS) { const m = this.arms[k] = mesh(meleeGeo(k), mat); m.visible = false; this.group.add(m); }
    const l = this.light = new THREE.SpotLight(0xfff0d4, 250, BEAM.range, BEAM.angle, 0.55, 1.25); l.map = cookie; l.castShadow = !friend; l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.15; l.shadow.bias = -0.0012; l.shadow.normalBias = 0.02;
    this.chute = new THREE.Group(); const c = mesh(chuteGeo(), vmat({ roughness: 0.95, side: THREE.DoubleSide })); c.scale.setScalar(0.8); c.position.y = 2; this.chute.add(c); this.chute.visible = false; this.group.add(this.chute);
    scene.add(this.group, l, l.target);
    const fl = new Kit(); for (let i = 0; i < 5; i++) { const a = i * 1.257; fl.cyl(0, 0.05, 0.34, Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0.1, 0xffffff, Math.PI / 2 - Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0, 5); } fl.cyl(0, 0.07, 0.6, 0, 0, 0.28, 0xffffff, Math.PI / 2, 0, 0, 6);
    this.flash = new THREE.Mesh(fl.build(), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 2.2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); this.flash.visible = false; scene.add(this.flash);
  }
  private lookKey = '';
  /** Put on a camp-lobby look (src/sim/cosmetics.ts). */
  wear(look: unknown) { this.look = look ?? null; this.dress(); }
  private look: unknown = null; private gear: Gear = { vest: null, pack: null };
  private dress() { const k = JSON.stringify([this.look, this.gear]); if (k === this.lookKey) return; this.lookKey = k; this.fig.wear(this.look, this.gear); }
  fire(big: boolean) { this.flashT = 0.045; this.hot = 0.7; this.flash.scale.setScalar(big ? 1.5 : 1); this.flash.rotation.z = Math.random() * 6; }

  /** off: a correction from the server that is still being smoothed away. */
  /** The zombie they are taking down. */ victim: Zombie | null = null; private prey = new Pose();
  /** The body they are dragging, if any: where the game keeps it. */ drag: { x: number; z: number } | null = null;
  /** Set while they are asleep: the bed they lie on (sleep.ts). */ bed: Bed | null = null;
  /** On their back on a bed or slung in a hammock, nothing in their hands. */
  private rest(b: Bed, p: Player, time: number) {
    const x = ground(b.x), { z, yaw } = b, { pose } = this, breath = Math.sin(time * 1.3) * 0.018, sag = b.slung ? 1 : 0;
    this.group.position.y = floorY(b.x, z); this.chute.visible = false; this.move.stop(); this.was = false; this.melt = this.deadT = this.bob = this.shiftX = this.shiftZ = this.flashT = 0; this.flash.visible = false;
    for (const k in this.guns) this.guns[k].root.visible = false; for (const k in this.arms) this.arms[k].visible = false;
    if ((p.vest?.id ?? null) !== this.gear.vest || (p.pack?.id ?? null) !== this.gear.pack) { this.gear = { vest: p.vest?.id ?? null, pack: p.pack?.id ?? null }; this.dress(); }
    setRoot(pose, x, b.h + 0.13, z, yaw, -Math.PI / 2, 0); // on their back, head to the pillow
    setJoint(pose, P.chest, sag * 0.28 + breath, 0, 0, 1); setJoint(pose, P.head, 0.18 + sag * 0.15, 0.35, 0, 1);
    for (const [u, f, s] of [[P.uarmL, P.farmL, 1], [P.uarmR, P.farmR, -1]]) { setJoint(pose, u, -sag * 0.2, 0, s * 0.16, 1); setJoint(pose, f, -0.12 - sag * 0.25, 0, -s * 0.06, 1); }
    setJoint(pose, P.thighL, -sag * 0.32, 0, 0.05, 1); setJoint(pose, P.shinL, sag * 0.2, 0, 0, 1); setJoint(pose, P.thighR, -sag * 0.32 - 0.12, 0, -0.04, 1); setJoint(pose, P.shinR, sag * 0.2 + 0.22, 0, 0, 1);
    const e = this.fig.ends.follow(pose); pointed(pose, e, 0.3); for (const h of [B.handL, B.handR]) e.hang(pose, h); e.bent = [false, false]; this.fig.set(pose);
    this.light.intensity = 0; this.light.shadow.autoUpdate = !this.light.shadow.map; this.beam.dir.w = 0;
    this.gunPos.set(x, b.h + 0.4, z); this.muzzle.set(x, b.h + 0.4 + this.group.position.y, z);
  }
  /** Carrying the medicine crate, and where that is drawn. */ laden = false; load = new THREE.Vector3(); loadYaw = 0;
  /** Set while they sit in a car: where the seat is drawn, which one, and how the car stands. */ out = 0; ride: { x: number; z: number; yaw: number; steer: number; seat: number } | null = null;
  update(p: Player, alpha: number, dt: number, time: number, off = { x: 0, z: 0, yaw: 0 }, mate: Player | null = null) {
    if (this.bed && p.alive && !(p.down > 0)) { this.rest(this.bed, p, time); return; }
    const car = p.alive ? this.ride : null, wheel = car?.seat === 0, o = this.out = car ? this.out + (p.ads - this.out) * Math.min(1, dt * 16) : 0, half = car ? Math.sign(SEATS[car.seat][0]) * LEAN.far * 0.8 * o : 0, gx = car ? car.x + Math.cos(car.yaw) * half : p.px + (p.x - p.px) * alpha + off.x, x0 = ground(gx), z0 = car ? car.z - Math.sin(car.yaw) * half : p.pz + (p.z - p.pz) * alpha + off.z, yaw = wheel ? car!.yaw + wrap(p.yaw - car!.yaw) * o : p.pyaw + wrap(p.yaw - p.pyaw) * alpha + off.yaw, flat = !p.alive || p.down > 0, idle = flat || p.air > 0;
    const rise = floorY(gx, z0) + p.high - (car ? 0 : sinkAt(gx, z0)); this.group.position.y = p.air * 1.5 + rise; this.chute.visible = p.air > 0; this.chute.position.set(x0, 0, z0); this.chute.rotation.set(Math.sin(time * 1.1) * 0.08, yaw, Math.cos(time * 1.4) * 0.08);
    if ((p.vest?.id ?? null) !== this.gear.vest || (p.pack?.id ?? null) !== this.gear.pack) { this.gear = { vest: p.vest?.id ?? null, pack: p.pack?.id ?? null }; this.dress(); } // what you find, you wear
    const { pose } = this, sn = Math.sin(p.phase), cs = Math.cos(p.phase), g = clamp(p.speed / 3, 0, 1.5), cr = p.crouch, run = 1 - p.ready, pr = flat ? 0 : p.prone;
    const up = p.climb ? Math.sin(Math.min(1, p.climb.t / p.climb.dur) * Math.PI) : 0;
    if (flat) this.deadT = Math.min(1, this.deadT + dt * 2.2); else this.deadT = Math.max(0, this.deadT - dt * 2.5);
    const dd = this.deadT * this.deadT;
    const legYaw = car ? car.yaw + wrap(yaw - car.yaw) * 0.65 * o : p.carry < 0 && this.sit > 0.05 && mate ? Math.atan2(x0 - mate.x, z0 - mate.z) : yaw;
    const towed = !!mate && p.carry < 0 && legsBroken(p) > 1, tows = !!mate && p.carry > 0 && legsBroken(mate) > 1; // on the ground behind someone, or pulling someone
    const mx = mate ? ground(mate.px + (mate.x - mate.px) * alpha) : 0, mz = mate ? mate.pz + (mate.z - mate.pz) * alpha : 0;
    // Dragging a body: stooped and leaning away from it, both hands on it, the gun put away.
    const haul = this.drag && !mate && !car && !flat && p.alive && !(p.down > 0) && pr < 0.5 ? this.drag : null, hx = haul ? ground(haul.x) - x0 : 0, hz = haul ? haul.z - z0 : 0, haulBend = haul ? 0.1 - 0.24 * (hx * Math.sin(yaw) + hz * Math.cos(yaw)) / (Math.hypot(hx, hz) || 1) : 0;
    this.sit += ((towed && !flat ? 1 : 0) - this.sit) * Math.min(1, dt * 7); if (car) this.sit = 1; const sit = this.sit;
    const upright = !flat && p.air <= 0 && !p.climb && !p.rope && pr < 0.02 && sit < 0.05 && motionReady();
    const grounded = !upright && !flat && p.air <= 0 && !p.climb && !p.rope && sit < 0.05 && motionReady();
    if (grounded !== this.was && (grounded || upright)) { this.was = grounded; this.keep(x0, z0); if (grounded) this.entry = cr; } if (!grounded && !upright) { this.was = false; this.melt = 0; }
    let x = x0, z = z0, hipY: number; const mover = this.move, sore = p.numb > 0 ? INJURY.dull : 1, sL = p.wLegL >= INJURY.hurt ? p.wLegL * sore : 0, sR = p.wLegR >= INJURY.hurt ? p.wLegR * sore : 0, lame = Math.max(sL, sR) * (p.carry < 0 ? 0.45 : 1);
    if (upright) { // on your feet: real people's steps (motion.ts), pushed against something only as fast as you really get on
      if (dt > 0) { const k = Math.min(1, dt * 12), at = this.at; this.real += (Math.min(9, Math.hypot(x0 - at.x, z0 - at.y) / dt) - this.real) * k; at.set(x0, z0); } const go = Math.min(1, this.real / Math.max(0.3, Math.hypot(p.vx, p.vz)) + 0.12);
      mover.update({ x: x0, z: z0, vx: p.vx * go, vz: p.vz * go, yaw, gait: lame > 18 ? sL >= sR ? 'limpL' : 'limpR' : cr > 0.45 || tows || haul ? 'low' : 'up', low: tows ? 0.6 : haul ? Math.max(cr, 0.4) : cr, run }, dt);
      x = mover.hip.x; z = mover.hip.z; hipY = mover.hip.y; const k = Math.min(1, dt * 14), rest = 0.92 - cr * 0.3; this.bob += (clamp(rest - hipY, -0.1, 0.16) - this.bob) * k; this.shiftX += (x - x0 - this.shiftX) * k; this.shiftZ += (z - z0 - this.shiftZ) * k;
    } else {
      mover.stop(); this.at.set(x0, z0); this.bob = this.shiftX = this.shiftZ = 0;
      hipY = (STAND - cr * 0.36 - Math.abs(sn) * 0.03 * g + up * 0.8) * (1 - dd) + 0.14 * dd;
      hipY += (0.17 - hipY) * pr; hipY += ((car ? 0.74 + o * 0.2 : 0.19) - hipY) * sit;
    }
    const breath = !flat ? Math.sin(time * (1.7 + run * 1.8)) * (0.012 + run * 0.012) : 0; this.hold[0] = this.hold[1] = null;
    // Leaning tips the upper body so the head moves out by p.lean; a stumble pitches it forward.
    // A takedown: bent over it and sunk with it, arms on it (takedown.ts).
    const victim = this.victim && p.tdT > 0 && p.alive && !flat && !(p.down > 0) ? this.victim : null, tdK = victim ? clamp(1 - p.tdT / tdSecs(p.tdK), 0, 1) : 0, vx = victim ? ground(victim.px + (onto(victim.x, victim.px) - victim.px) * alpha) : 0;
    const td = victim ? takenBody(tdK, victim.crawl || victim.type === 'crawler', p.tdK, cr) : { bend: 0, drop: 0 }; if (victim) hipY -= td.drop;
    const leanA = Math.asin(clamp(p.lean / 0.62, -0.9, 0.9)) * (1 - pr), st = clamp(p.stumble / 0.35, 0, 1), fall = p.fallen > 0 ? 1 : 0, hang = mate && !this.laden && !towed && !tows ? Math.sign((mx - x0) * Math.cos(yaw) - (mz - z0) * Math.sin(yaw)) * (p.carry < 0 ? -0.16 : 0.07) : 0; // the hurt one leans in on the other, who leans out against it
    const swing = p.melee && SWINGS[p.melee.id] && p.shoveT > 0 && !idle && !p.climb && !victim ? SWINGS[p.melee.id] : null, hit = this.hit; if (swing) strike(swing, 1 - Math.max(0, p.shoveT - TICK * alpha) / 0.65, yaw, hit); else hit.out = hit.twist = hit.bend = 0;
    this.stoop += ((p.gunPitch < -0.25 && !run ? clamp(-p.gunPitch - 0.25, 0, 0.9) * 0.45 : 0) * (1 - pr) * (idle ? 0 : 1) - this.stoop) * Math.min(1, dt * 10); // bending to look down
    if (upright) {
      // The hips are the recording's. The chest squares up to the gun and keeps the recording's sway; the head looks where you look.
      pose.q[P.pelvis].copy(mover.pelvis).multiply(q2.setFromEuler(eu.set(mover.tip.z * 0.5 + run * clamp(p.speed / 5, 0, 1) * 0.1, 0, -mover.tip.x * 0.5))); pose.p[P.pelvis].set(0, STAND - HIP - td.drop, 0).applyQuaternion(pose.q[P.pelvis]); pose.p[P.pelvis].x += x; pose.p[P.pelvis].y += hipY; pose.p[P.pelvis].z += z;
      const c = mover.chest, h = mover.head, bend = this.stoop + hit.bend + td.bend + breath + st * 0.45 + cr * 0.3 + (tows ? 0.3 : 0) + haulBend, face = yaw + this.square * (1 - run), off = wrap(mover.yaw - yaw) * (1 - run), ahead = mover.tip.z * Math.cos(off) - mover.tip.x * Math.sin(off), aside = mover.tip.x * Math.cos(off) + mover.tip.z * Math.sin(off), body = mover.yaw + c.y * (0.4 + run * 0.6), turned = wrap(face - body);
      setTurn(pose, P.chest, q2.setFromEuler(eu.set((clamp(c.x, -0.1, 0.14) + (c.x - clamp(c.x, -0.1, 0.14)) * clamp(p.speed / 0.8, 0, 1)) * (0.65 + run * 0.35) + 0.05 + run * clamp(p.speed / 5, 0, 1) * 0.2 + ahead + p.ads * 0.06 + bend, body + turned * (1 - run * (1 - GLANCE.chest)) + hit.twist, c.z * 0.8 + leanA + hang - aside, 'YXZ')), 1);
      setTurn(pose, P.head, q2.setFromEuler(eu.set(clamp(h.x, -0.3, 0.3) * 0.4 + this.stoop * 1.1 + st * 0.2 + p.ads * 0.1 + run * 0.06, yaw + wrap(mover.yaw + clamp(h.y, -0.4, 0.4) - yaw) * (0.25 + run * (0.75 - GLANCE.head)), clamp(h.z, -0.2, 0.2) * 0.6 + leanA * 0.5, 'YXZ')), 1);
    } else if (grounded) { // hand, knee, hand, chest; and then elbows and knees in turn
      const d = this.down; this.pull += (clamp(p.speed / 0.5, 0, 1) * (pr > 0.98 ? 1 : 0) - this.pull) * Math.min(1, dt * 7); if (pr > 0.98) this.entry = 0;
      this.lay = along(pr, Math.max(this.entry, cr)); lying(d, this.lay, pr, p.phase * 1.9, this.pull, breath); if (cr > 0) { const k = 1 - cr + cr * ease(pr / 0.22); d.palm[0] *= k; d.palm[1] *= k; } QY.setFromAxisAngle(UPV, yaw);
      pose.q[P.pelvis].copy(QY).multiply(d.pelvis); pose.p[P.pelvis].set(0, HIPS, 0).applyQuaternion(pose.q[P.pelvis]).add(V.copy(d.hip).applyQuaternion(QY)); pose.p[P.pelvis].x += x; pose.p[P.pelvis].z += z;
      setTurn(pose, P.chest, q2.copy(QY).multiply(d.chest), 1); setTurn(pose, P.head, q2.copy(QY).multiply(d.head), 1);
    } else {
      setRoot(pose, x, hipY, z, legYaw, ((0.05 + run * 0.15 + up * 0.5 + dd * 1.5) * (1 - pr) + pr * 1.45 + st * 0.25) * (1 - sit) - (car ? 0.12 : 0.6) * sit, Math.sin(time * 9) * 0.08 * st + fall * pr * 0.35 + hang * 0.5);
      setJoint(pose, P.chest, breath + this.stoop + hit.bend + td.bend + (0.1 + cr * 0.35 + run * 0.16 + p.ads * 0.05) * (1 - pr) - pr * 0.28 + st * 0.4 + (tows ? 0.3 : 0) + haulBend, (hit.twist + 0.22 * (1 - run) * (1 - dd) * (1 - pr)) * (1 - sit) + clamp(wrap(yaw - legYaw), -1.1, 1.1) * sit, leanA + hang, 1);
      setJoint(pose, P.head, -breath * 0.7 + this.stoop * 0.3 + (-0.1 - cr * 0.3 - run * 0.1) * (1 - pr) - pr * 0.85, -0.2 * (1 - run) * (1 - pr) - hit.twist * 0.8, p.ads * -0.12 - leanA * 0.5, 1);
    }
    if (upright || grounded) { /* legs further down, with the feet */
    } else if (sit > 0.05 && !flat) { // sat up, legs trailing out in front along the ground
      const w = Math.sin(time * 5) * 0.03 * g; setJoint(pose, P.thighL, -(car ? 1.4 - o * 1.2 : 0.95) + w, 0, 0.12 * (1 - o), 1); setJoint(pose, P.shinL, car ? 0.75 + o * 0.5 : 0.12, 0, 0, 1); setJoint(pose, P.thighR, -(car ? 1.42 - o * 1.2 : 1.05) - w, 0, -0.16 * (1 - o), 1); setJoint(pose, P.shinR, car ? 0.7 + o * 0.5 : 0.28, 0, 0, 1);
    } else if (p.rope && !flat) { // knees up, feet on the rope, one after the other
      setJoint(pose, P.thighL, -1.15 + sn * 0.35, 0, 0.18, 1); setJoint(pose, P.shinL, 1.5 - sn * 0.35, 0, 0, 1); setJoint(pose, P.thighR, -1.15 - sn * 0.35, 0, -0.18, 1); setJoint(pose, P.shinR, 1.5 + sn * 0.35, 0, 0, 1);
    } else {
      const amp = 0.5 * g + run * 0.2;
      setJoint(pose, P.thighL, -sn * amp - cr * 1.15 - up * 1.3, 0, 0.05, 1); setJoint(pose, P.shinL, 0.08 + Math.max(0, -cs) * 0.8 * g + cr * 1.5 + up * 1.4, 0, 0, 1);
      setJoint(pose, P.thighR, sn * amp - cr * 0.35 - up * 0.5, 0, -0.05, 1); setJoint(pose, P.shinR, 0.08 + Math.max(0, cs) * 0.8 * g + cr * 1.25 + up * 1.2, 0, 0, 1);
    }

    // Feet and all that hangs below the hips. What was there a moment ago melts into it when they change between standing and lying.
    const e = this.fig.ends.follow(pose);
    if (upright) mover.feet.forEach((f, i) => leg(pose, e, i === 0, f.ankle, f.q, f.toe, f.knee));
    else if (grounded) for (const i of [0, 1]) { const d = this.down, an = d.ankle[i].clone().applyQuaternion(QY), kn = d.knee[i].clone().applyQuaternion(QY).add(V.set(x, 0, z)); an.x += x; an.z += z; jointWorld(pose, i ? P.thighR : P.thighL, 1, V); kn.sub(V.lerp(an, 0.5)); leg(pose, e, i === 0, an, q2.copy(QY).multiply(d.foot[i]).clone(), 0, kn); }
    else if (pr > 0.5 || flat || p.air > 0) pointed(pose, e, 0.9);
    if (this.melt > 0) this.blend(x0, z0, dt);

    // Gun placement: up in the shoulder, before the eye, across the chest at a run, or in the hand that is not on the ground.
    const gun = gunOf(p), gm = this.guns[gun.def.id], how = HOLDS[gun.def.id] ?? HOLDS.carbine; dressGun(gm, gun);
    for (const k in this.guns) this.guns[k].root.visible = k === gun.def.id && !(p.alive && idle) && !(wheel && o < 0.35) && !this.laden && !haul && !victim;
    const gy = gunY(p) - (car ? 0 : sit * Math.max(0, gunY(p) - 0.7)), sw = p.swap > 0 ? Math.sin(Math.min(1, p.swap / gun.def.t.swap) * Math.PI) : 0, sY = Math.sin(yaw), cY = Math.cos(yaw);
    const rl = p.reload ? 1 : 0; this.tilt += (rl - this.tilt) * Math.min(1, dt * 9); this.hot -= dt;
    const busy = p.action ? 1 : 0; this.low += (Math.max(busy, run) - this.low) * Math.min(1, dt * 9); this.square += ((idle || swing ? 0.2 : this.laden || haul || mate || (wheel && o < 0.35) ? 0 : blade(how) * (1 - this.low)) - this.square) * Math.min(1, dt * 8);
    const push = p.shoveT > 0.3 && !swing ? Math.sin((0.65 - p.shoveT) / 0.35 * Math.PI) : 0, chk = p.checkT > 0 ? 1 : 0, aim = ease(p.ads), lieK = grounded ? ease((this.lay - 0.75) / 0.25) : 0, thick = p.vest?.id === 'vest2' ? 0.035 : p.vest ? 0.01 : 0.015;
    const gyaw = yaw + wrap(p.gunYaw - p.yaw) + push * 1.1 + hit.out * 0.9, pitch = -p.gunPitch - p.blocked * 1.1 - this.tilt * 0.22 + sw * 1.1 + hit.out * 0.75;
    this.gunQ.setFromEuler(eu.set(pitch, gyaw, -this.tilt * 0.4 - chk * 0.7, 'YXZ'));
    if (!idle) sightHead(pose, how, aim * (1 - this.low), yaw + wrap(p.gunYaw - p.yaw), -p.gunPitch, EYE); else EYE.copy(pose.p[P.head]);
    shouldered(pose, how, this.gunQ, gyaw, EYE, aim, lieK, thick, this.gunPos);
    { const back = p.kick * (0.02 + gun.def.shake * 0.16) + this.tilt * 0.05 + p.blocked * 0.08 + hit.out * 0.1 - push * 0.22; V.set(0, 0, -back).applyQuaternion(this.gunQ); this.gunPos.add(V); this.gunPos.y += Math.sin(time * 1.8) * 0.003 * (1 - aim) - hit.out * 0.2 - sw * 0.2 + up * 0.25; }
    TORCH.copy(this.gunQ); 
    { // the arms go with the legs, each against its own; their swing is as wide as the stride, never cut short, and the forearms trail a little
      const w = this.legs, sw = upright ? mover.swing : 0; w.wide = Math.max(Math.abs(sw), w.wide - w.wide * dt * 1.2, 0.35); const to = clamp(-sw / w.wide, -1, 1) * clamp(p.speed / 4, 0, 1) * run; w.arm += (to - w.arm) * (1 - Math.exp(-dt * 26)); w.fore += (w.arm - w.fore) * (1 - Math.exp(-dt * 17)); }

    const crawl = grounded ? this.pull * (1 - aim) * (this.hot > 0 ? 0.25 : 1) : 0, slung = ease(this.low);
    if (slung > 0 || crawl > 0) {
      V.set(0, 0, 1).applyQuaternion(pose.q[P.chest]); this.glance += (clamp(wrap(yaw - Math.atan2(V.x, V.z)), -0.9, 0.9) * run - this.glance) * Math.min(1, dt * 7);
      carried(pose, how, this.legs.arm, this.legs.fore, thick, this.glance, GP, GQ, ARMS); let k = slung;
      if (grounded) { // the right hand goes down with the gun still in it, laid on its side
        const palm = this.down.hand[1], w = ease((this.lay - 0.2) / 0.2) * ease(pr / 0.22), side = w * (1 - lieK); T.copy(palm).applyQuaternion(QY); T.x += x; T.z += z; T.y = Math.max(0.1, T.y - 0.02);
        q2.setFromEuler(eu.set(0.02, yaw + 0.18 + 0.12 * Math.sin(p.phase * 1.9) * crawl, -0.95 * side - 0.3 * crawl, 'YXZ')); fromHand(how, T, q2, V); GP.lerp(V.clone(), w); GQ.slerp(q2, w); k = Math.max(slung, crawl * 0.8);
      }
      this.gunPos.lerp(GP, k); this.gunQ.slerp(GQ, k); TORCH.slerp(q2.setFromEuler(eu.set(0.3 * (1 - lieK), yaw, 0, 'YXZ')), k);
    }
    gm.root.position.copy(this.gunPos); gm.root.quaternion.copy(this.gunQ);
    const local = (v: THREE.Vector3) => T.copy(v).applyQuaternion(this.gunQ).add(this.gunPos);
    this.muzzle.set(0, 0.03, gm.len + (hasAtt(gun, 'suppressor') ? ATTACH.suppressor.long : 0)).applyQuaternion(this.gunQ).add(this.gunPos);

    // Hands. The left hand acts out the current reload step.
    const pouch = V.set(0.17, -0.02, 0.2).applyQuaternion(pose.q[P.chest]).add(pose.p[P.chest]).clone(); if (!upright && !grounded) pouch.set(x + sY * 0.14 + cY * 0.18, hipY + 0.16, z + cY * 0.14 - sY * 0.18);
    const magW = local(gm.mag ? V.copy(gm.magAt).setZ(gm.magAt.z - 0.02) : gm.magAt).clone(), rackW = local(gm.rack).clone(), rightAt = RH, much = [1, 1], wrist = [1.25, 1.25];
    onGrip(how, this.gunPos, this.gunQ, rightAt, this.hq[1]); onFore(how, hasAtt(gun, 'foregrip') && gm.att.foregrip ? gm.att.foregrip.position : null, this.gunPos, this.gunQ, HL, this.hq[0], lieK * LAID.near); const grip = HL.clone();
    let magVis = gun.def.feed === 'mag' && gun.mag !== null;
    let magOff = 0, pumpOff = 0;
    if (p.pump > 0) { const k = clamp(1 - p.pump / gun.def.t.pump, 0, 1); pumpOff = k < 0.25 ? 0 : -Math.sin((k - 0.25) / 0.75 * Math.PI) * 0.11; if (gun.def.modes[0] === 'BOLT') HL.copy(rackW); HL.add(V.set(0, 0, pumpOff).applyQuaternion(this.gunQ)); }
    const rest = HL.clone();
    if (p.reload) {
      const now = p.reload.steps[p.reload.i], st = { dur: now.dur, name: ({ unseat: 'out', clear: 'rack', reseat: 'in', most: 'in' } as Record<string, string>)[now.name] ?? now.name }, k = clamp(p.reload.t / st.dur, 0, 1);
      if (st.name === 'out' || st.name === 'drop') { HL.copy(grip).lerp(magW, ease(Math.min(1, k * 1.8))); magOff = ease(clamp(k * 2 - 1, 0, 1)) * (st.name === 'drop' ? 0.5 : 0.14); if (st.name === 'out') HL.addScaledVector(V.set(0, -1, 0).applyQuaternion(this.gunQ), magOff); }
      else if (st.name === 'stow') { HL.copy(magW).lerp(pouch, ease(k)); magVis = false; }
      else if (st.name === 'in') { if (k < 0.3) HL.copy(pouch); else HL.copy(pouch).lerp(magW, ease((k - 0.3) / 0.7)); magVis = k > 0.82; }
      else if (st.name === 'rack') { HL.copy(rackW).add(V.set(0, 0, -Math.sin(k * Math.PI) * 0.1).applyQuaternion(this.gunQ)); if (gm.pump) pumpOff = -Math.sin(k * Math.PI) * 0.11; }
      else if (st.name === 'shell') { const u = k < 0.4 ? 1 - ease(k / 0.4) : ease((k - 0.4) / 0.6); HL.copy(pouch).lerp(magW, u); }
      else HL.copy(grip).lerp(magW, ease(k));
    }
    if (p.throwT > 0.2) HL.set(x + sY * 0.5 + cY * 0.25, gy + 0.35 - (0.7 - p.throwT), z + cY * 0.5 - sY * 0.25);
    if (p.action) { const b = Math.sin(time * 11) * 0.06; HL.set(x + sY * 0.42 + cY * (0.1 + b), gy - 0.1 + b, z + cY * 0.42 - sY * (0.1 + b)); }
    if (gm.mag) { gm.mag.visible = magVis; gm.mag.position.y = -magOff; }
    if (gm.pump) gm.pump.position.z = pumpOff;
    if (!idle) {
      const armed = gun.def.id !== 'hands', off = clamp((HL.distanceTo(rest) - 0.05) / 0.12, 0, 1); if (off > 0) { this.hq[0].slerp(q2.copy(this.gunQ).multiply(GRIP), off); much[0] = 1 - 0.55 * off * clamp((HL.distanceTo(magW) - 0.15) / 0.1, 0, 1); }
      const loose = !how.butt ? slung * run * (p.reload || p.action ? 0 : 1) : 0; if (loose) { HL.lerp(ARMS.free, loose); much[0] *= 1 - loose; } // one hand is enough for a pistol: the other arm runs
      let propL = 0; const propR = grounded && this.lay < 1 ? this.down.palm[1] * (1 - lieK) * ease(pr / 0.22) : 0; // how much each arm holds them up
      if (grounded) { const w = Math.max(this.down.palm[0] * (this.lay < 1 ? 1 : 0), crawl) * (p.reload || p.action ? 0 : 1); propL = this.lay < 1 ? w : 0; if (w > 0) { T.copy(this.down.hand[0]).applyQuaternion(QY); T.x += x; T.z += z; T.y = Math.max(0.03, T.y - 0.05); HL.lerp(T.clone(), w); if (this.lay > 0.6 && this.lay < 1) { const bow = w * (1 - w) * 4 * BOW; HL.x += cY * bow; HL.z -= sY * bow; } this.hq[0].slerp(planted(true, yaw, q2), w); much[0] = 1; wrist[0] = 1.25 + w * 0.5; } wrist[1] = 1.25 + this.down.palm[1] * 0.4; }
      const back = slung * run, flat2 = lieK * 0.6; V.set(0, 0, 1).applyQuaternion(pose.q[P.chest]); const out = yaw + wrap(Math.atan2(V.x, V.z) - yaw) * back, sE = Math.sin(out), cE = Math.cos(out); // at a run the elbows go by the chest, not the mouse
      PL.set(-cE * (0.62 - aim * 0.05 + flat2 - back * 0.4) - sE * (0.12 + back * 0.7), -0.8, sE * (0.62 - aim * 0.05 + flat2 - back * 0.4) - cE * (0.12 + back * 0.7)); PL.normalize().lerp(ARMS.gunPole, loose); if (propR) PL.lerp(propped(pose, -1, rightAt, sY, cY), propR); reach(pose, P.uarmR, P.farmR, rightAt, PL);
      PL.set(cE * (0.3 - loose * 0.08 - lieK * 0.1) - sE * loose * 0.8, -0.9, -sE * (0.3 - loose * 0.08 - lieK * 0.1) - cE * loose * 0.8); PL.normalize().lerp(ARMS.freePole, loose); if (propL) PL.lerp(propped(pose, 1, HL, sY, cY), propL); reach(pose, P.uarmL, P.farmL, HL, PL);
      this.hold[0] = this.hq[0]; this.hold[1] = this.hq[1]; if (!armed) much[0] = much[1] = 0.5;
      if (mate && !towed && !this.laden) { // an arm over their shoulders, round their waist, or a fist in their collar; the other hand keeps the gun
        const dx = mx - x, dz = mz - z, d = Math.hypot(dx, dz) || 1, left = dx * cY - dz * sY > 0, my = p.carry < 0 ? 1.36 - mate.crouch * 0.4 : tows ? 0.62 : 1.02 - mate.crouch * 0.35, past = p.carry < 0 ? 0.06 : tows ? -0.3 : 0.02;
        T.set(mx + dx / d * past, my, mz + dz / d * past); if (!tows) { T.x -= sY * 0.1; T.z -= cY * 0.1; } const at = T.clone(), k = left ? 1 : -1;
        if (!left) reach(pose, P.uarmL, P.farmL, grip.copy(gm.root.position).add(V.set(0, -0.06, 0)), PL.set(cY * 0.6, -0.9, -sY * 0.6).clone());
        this.hold[left ? 0 : 1] = null; reach(pose, left ? P.uarmL : P.uarmR, left ? P.farmL : P.farmR, at, PL.set(cY * 0.7 * k, tows ? -0.3 : 0.2, -sY * 0.7 * k).clone());
      }
      if (this.laden) { // both arms round the crate
        const h = hipY + 0.02 + Math.sin(p.phase * 2) * 0.012, f = 0.58;
        if (mate) { // one at each end, whichever way they look: facing away, the hands are behind
          const dx = mx - x, dz = mz - z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, e = Math.max(0.2, d / 2 - 0.4), k = ux * sY + uz * cY < 0 ? -1 : 1;
          this.load.set(x + dx / 2, h - 0.1 + this.group.position.y, z + dz / 2); this.loadYaw = Math.atan2(ux, uz) + Math.PI / 2; this.hold[0] = this.hold[1] = null;
          for (const s of [1, -1]) { T.set(x + ux * e + uz * 0.2 * s * k, h + 0.2, z + uz * e - ux * 0.2 * s * k); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.8 * s, -0.5, -sY * 0.8 * s).clone()); }
        } else { this.load.set(x + sY * f, h - 0.1 + this.group.position.y, z + cY * f); this.loadYaw = yaw; this.hold[0] = this.hold[1] = null;
        for (const s of [1, -1]) { T.set(x + cY * 0.4 * s + sY * (f - 0.04), h + 0.2, z - sY * 0.4 * s + cY * (f - 0.04)); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.8 * s, -0.5, -sY * 0.8 * s).clone()); } }
      }
      if (haul) { // both hands down on it, whichever way they face
        const dx = ground(haul.x) - x, dz = haul.z - z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, e = Math.min(0.46, d), k = ux * sY + uz * cY < 0 ? -1 : 1; this.hold[0] = this.hold[1] = null;
        for (const s of [1, -1]) { T.set(x + ux * e + uz * 0.13 * s * k, hipY - 0.24, z + uz * e - ux * 0.13 * s * k); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.7 * s, -0.2, -sY * 0.7 * s).clone()); }
      }
      if (wheel && o < 0.35) for (const s of [1, -1]) { // hands on the steering wheel, turning with it
        const t = car!.steer * 2.2, u = Math.cos(t) * 0.16 * s, h = 0.95 + Math.sin(t) * 0.14 * s, f = 0.43 + (h - 0.95) * 0.5; T.set(x0 + cY * u + sY * f, h, z0 - sY * u + cY * f); const at = T.clone(); reach(pose, s > 0 ? P.uarmL : P.uarmR, s > 0 ? P.farmL : P.farmR, at, PL.set(cY * 0.7 * s, -0.8, -sY * 0.7 * s).clone()); this.hold[s > 0 ? 0 : 1] = round(pose, s > 0, V.set(-Math.sin(t) * s * cY, Math.cos(t) * s * s, Math.sin(t) * s * sY).normalize().clone(), this.hq[s > 0 ? 0 : 1]);
      }
      for (const k in this.arms) this.arms[k].visible = victim ? k === TD_KINDS[p.tdK] : !!swing && k === p.melee!.id;
      if (victim) { this.hold[0] = this.hold[1] = null; takeArms(pose, poseAt(victim, this.prey, vx, victim.pz + (victim.z - victim.pz) * alpha, victim.pyaw + wrap(victim.yaw - victim.pyaw) * alpha, time), tdK, p.tdK, yaw, this.arms[TD_KINDS[p.tdK]]); }
      if (swing) { // the weapon in the right hand, as far out as the arm goes; the big ones take both
        const m = this.arms[p.melee!.id], y = gy - PLAYER.gunY + hit.at[1]; T.set(x - cY * hit.at[0] + sY * hit.at[2], y, z + sY * hit.at[0] + cY * hit.at[2]);
        jointWorld(pose, P.uarmR, 1, V); const l = T.distanceTo(V); if (l > 0.56) T.sub(V).multiplyScalar(0.56 / l).add(V);
        const at = T.clone(); reach(pose, P.uarmR, P.farmR, at, PL.set(-cY * 0.9, -0.5, sY * 0.9).clone()); m.quaternion.copy(hit.q); m.position.copy(at).sub(V.set(swing.grip, 0, 0).applyQuaternion(hit.q)); const bar = K.set(1, 0, 0).applyQuaternion(hit.q).clone(); this.hold[1] = round(pose, false, bar, this.hq[1]); this.hold[0] = null;
        if (swing.both) reach(pose, P.uarmL, P.farmL, at.add(V.set(swing.both, 0, 0).applyQuaternion(hit.q)), PL.set(cY * 0.7, -0.7, -sY * 0.7).clone()); if (swing.both) this.hold[0] = round(pose, true, bar, this.hq[0]);
      }
    } else if (p.down > 0) { // dragging forward, one arm then the other
      setJoint(pose, P.uarmL, -2.5 + sn * 0.45, 0, 0.35, 1); setJoint(pose, P.farmL, -0.5 - sn * 0.35, 0, 0, 1); setJoint(pose, P.uarmR, -2.5 - sn * 0.45, 0, -0.35, 1); setJoint(pose, P.farmR, -0.5 + sn * 0.35, 0, 0, 1);
    } else if (p.air > 0) { setJoint(pose, P.uarmL, -2.9, 0, 0.35, 1); setJoint(pose, P.farmL, -0.2, 0, 0, 1); setJoint(pose, P.uarmR, -2.9, 0, -0.35, 1); setJoint(pose, P.farmR, -0.2, 0, 0, 1);
    } else { setJoint(pose, P.uarmL, -2.2, 0, 0.5, 1); setJoint(pose, P.farmL, -0.4, 0, 0, 1); setJoint(pose, P.uarmR, -0.4, 0, -0.5, 1); setJoint(pose, P.farmR, -0.3, 0, 0, 1); gm.root.position.y = 0.05 + gm.root.position.y * (1 - dd); }
    for (const h of [B.handL, B.handR]) e.hang(pose, h); e.ease = 1 - Math.exp(-dt * 16); if (idle) e.bent = [false, false]; else for (const i of [0, 1]) if (this.hold[i]) grasp(pose, e, i === 0, this.hold[i]!, much[i], wrist[i]);
    this.fig.set(pose);

    this.light.intensity = !idle && !p.away && p.light && !wheel ? (hasAtt(gun, 'gunlight') ? 430 : 250) : 0; // never toggle visibility: that recompiles every shader mid-fight
    this.light.shadow.autoUpdate = this.light.intensity > 0 || !this.light.shadow.map; // an unlit torch keeps its old shadow map
    const shine = hasAtt(gun, 'gunlight') ? ATTACH.gunlight.range : BEAM.range; this.light.distance = shine; this.light.angle = beamAngle(shine);
    this.muzzle.y += rise; this.light.position.copy(this.muzzle); this.light.position.y += 0.02;
    V.set(0, -0.13, 1).applyQuaternion(TORCH); this.light.target.position.copy(this.muzzle).addScaledVector(V, 10);
    V.normalize(); this.beam.from.copy(this.light.position); this.beam.dir.set(V.x, V.y, V.z, this.light.intensity > 0 ? shine : 0);
    this.flashT -= dt; this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { this.flash.position.copy(this.muzzle); this.flash.quaternion.copy(this.gunQ); }
  }
  /** Coming down to the ground and up from it. entry: how low they were to start with. lay: 0 on their feet .. 1 flat. pull: how much they are crawling. */
  private down = new Down(); private entry = 0; private lay = 0; private pull = 0; private was = false;
  /** The chest's turn against the gun; and time left with a gun just fired. */ private square = 0; private hot = 0;
  /** The body as it was when it changed between ways of moving, for that to melt away. */ private melt = 0; private last = new Pose(); private lastEnds = Array.from({ length: 4 }, () => new THREE.Quaternion()); private lastAt = new THREE.Vector2();
  private keep(x: number, z: number) { this.last.copy(this.pose); [B.footL, B.footR, B.toeL, B.toeR].forEach((b, i) => this.lastEnds[i].copy(this.fig.ends.q[b - PARTS])); this.lastAt.set(x, z); this.melt = 1; }
  private blend(x: number, z: number, dt: number) {
    this.melt = Math.max(0, this.melt - dt / 0.3); const k = 1 - ease(this.melt), { pose, last } = this, e = this.fig.ends; V.copy(last.p[P.pelvis]); V.x += x - this.lastAt.x; V.z += z - this.lastAt.y; pose.p[P.pelvis].lerpVectors(V, pose.p[P.pelvis].clone(), k); pose.q[P.pelvis].slerpQuaternions(last.q[P.pelvis], pose.q[P.pelvis].clone(), k);
    for (const j of [P.chest, P.head, P.thighL, P.shinL, P.thighR, P.shinR]) setTurn(pose, j, q2.slerpQuaternions(last.q[j], pose.q[j], k).clone(), 1);
    [B.footL, B.footR, B.toeL, B.toeR].forEach((b, i) => { const t = e.q[b - PARTS]; t.slerpQuaternions(this.lastEnds[i], t.clone(), k); e.hang(pose, b, 1, true); });
  }
  /** Arms at a run: the widest the stride has been lately, and where upper arms and forearms are, -1 .. 1. */ private legs = { wide: 0.7, arm: 0, fore: 0 };
  /** How far past the chest they look at a run; the gun swings a little after it. */ private glance = 0;
  private tilt = 0; private low = 0; private real = 0; private at = new THREE.Vector2(); private stoop = 0;
}
