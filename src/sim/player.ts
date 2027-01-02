import type { Dog } from './dog.ts';
import type { MarkKind } from './atlas.ts';
import type { Body } from './gore.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Flame } from './fire.ts';
import { Vector3 } from 'three';
import { SURGERY, ATTACH, BOUND, GORE, GROUPS, HANDS, isBig, LIE, PLAYER, SLEEP, STRIDE, type AttId } from './config.ts';
import { nextMag, CONTAINERS, consume, countOf, feeds, fit, gunCap, GUN_KG, gunItem, handling, hasAtt, isAtt, magCap, unfit, ITEMS, itemKg, itemName, makeGun, makeItem, MELEE, PACKS, POCKETS, stash, VESTS, weightOf, type Gun, type Item, type ItemId, type StoreKind } from './items.ts';
import { canCarry, CARRY, dragged, dragging, hold, legsBroken, letGo } from './carry.ts';
import { CARE, careFor, dulled, effects, heal as mendSelf, HELPING, INJURY, lightWound, needsCare, shaky, spend, treat, wound, WOUNDS, worstBreak, type Care } from './injuries.ts';
import { clearSteps, cleared, foul, JAM, moveRound, nextRound, UPKEEP, canJam } from './upkeep.ts';
import { TIMBER, type Stairs } from './floors.ts';
import { flat, level, OFF, onto, STOREY } from './levels.ts';
import { underfoot } from './exposure.ts';
import { Field } from './nav.ts';
import { devCommand, type DevOp } from './dev.ts';
import { approach, clamp, Rng, wrap } from './rng.ts';
import { depthAt, speedIn, splashNoise, WADE } from './water.ts';
import type { Container, Ground, PingKind, Prop, Sim, Tank } from './sim.ts';
import { cellAt, cellX, cellZ, MAX_BOARDS, lockOf, opensWith, type Door, type Window } from './structures.ts';
import { CAR, JOBS, type Car, type CarJob } from './cars.ts';
import { clearHead, isBed, lieDown, rising, slumber, sleeperIn, speedOf, spreadOf, swayOf, weary, whyNotSleep } from './sleep.ts';
import { damageZombie, seizeZombie, staggerZombie, type Zombie } from './zombies.ts';
import { TD_BESIDE, TD_NECK, tdGap } from './takedown.ts';
import { HELMET, P as PART } from './rig.ts';
import { launch, type Shot } from './ballistics.ts';
import { BAR_COST, STAIR_COST, BUILDS, billItems, craft, footprint, FROM_PROPS, has, isPlaceable, pay, POWER, strippable, turnsOf, WALL_COST, whyNot, type Built, type BuildKind } from './builds.ts';
import { baseCmd, canDress, isStore, operate, patientAt, roomIn, store, useRadioSet, type Kit } from './base.ts';
import { Missions, MISSION, type Task } from './missions.ts';
import { SIDES } from './quests.ts';
import { LOOK, QUEST } from './quest-data.ts';
import type { SideId, Site } from './quests.ts';
import { lost, startCall, type Radio } from './rescue.ts';
import { markRead, openNotes, pick, readyEnding, type Note } from './story.ts';

/** Discrete orders from the inventory and dev screens. */
export type Cmd = { c: 'take' | 'put' | 'drop'; uid: number } | { c: 'use'; uid: number; /** the gun to fit an attachment to */ slot?: number } | { c: 'takeAll' | 'close' | 'repack' | 'molotov' } | { c: 'clean'; slot: number } | { c: 'ping'; x: number; z: number; kind: PingKind } | { c: 'mark'; /** 0 for a new one */ id: number; kind: MarkKind; name: string; x: number; z: number } | { c: 'unmark'; id: number } | { c: 'cross'; b: number; on: boolean } | { c: 'stowGun' | 'dropGun'; slot: number } | { c: 'strip'; slot: number; a: AttId } | { c: 'pick'; id: string; k: number }
  | { c: 'stashAll' } | { c: 'kit'; op: 'save' | 'wear' | 'clear'; n: number; name?: string }
  | { c: 'car'; job: CarJob; /** which wheel */ n: number }
  | { c: 'quest'; id: SideId; on: boolean } | { c: 'craft'; id: ItemId } | { c: 'place'; uid: number; x: number; z: number; turn: number }
  | { c: 'takeOff'; what: 'vest' | 'pack' | 'melee' } | { c: 'dev'; op: DevOp; a?: string | number; b?: string | number };

/** Everything a client sends. Plain data, so it can go straight onto a network packet. */
export interface PlayerInput {
  mx: number; mz: number;             // movement, world axes, length <= 1
  ax: number; ay: number; az: number; // point in the world being aimed at
  fire: boolean; ads: boolean; sprint: boolean; crouch: boolean;
  reload: boolean; check: boolean; mode: boolean; shove: boolean; nade: boolean; light: boolean; lure: boolean;
  use: boolean; bandage: boolean; vault: boolean; slot: number; cmds?: Cmd[];
  /** lean: -1 left, 1 right. prone: lie flat. slow: a careful, quiet walk. */
  lean: number; prone: boolean; slow: boolean;
  /** Co-op: number of this input, and how many ticks in the past its sender saw the zombies. */
  n?: number; lag?: number;
}
export const emptyInput = (): PlayerInput => ({
  mx: 0, mz: 0, ax: 0, ay: 1.3, az: 5, fire: false, ads: false, sprint: false, crouch: false, reload: false, check: false,
  mode: false, shove: false, nade: false, light: false, lure: false, use: false, bandage: false, vault: false, slot: -1, lean: 0, prone: false, slow: false,
});

export interface ReloadStep { name: 'out' | 'drop' | 'stow' | 'in' | 'rack' | 'open' | 'shell' | 'unseat' | 'clear' | 'reseat' | /** the magazine with the most rounds */ 'most'; dur: number }
export type Interact = { kind: 'door'; d: Door } | { kind: 'loot'; c: Container } | { kind: 'item'; g: Ground } | { kind: 'board'; w: Window } | { kind: 'revive'; q: Player } | { kind: 'treat'; q: Player } | { kind: 'radio'; r: Radio } | { kind: 'note'; n: Note } | { kind: 'flame'; f: Flame } | { kind: 'task'; k: Task } | { kind: 'site'; s: Site } | { kind: 'dog'; dog: Dog }
  | { kind: 'prop'; p: Prop } | { kind: 'wall'; cell: number } | { kind: 'built'; u: Built } | { kind: 'tank'; k: Tank } | { kind: 'car'; c: Car }
  | { kind: 'body'; b: Body } | { kind: 'rope'; u: Built; up: boolean } | { kind: 'pole' } | { kind: 'stairs'; s: Stairs; cell: number; /** the barricade is up; it needs work; the steps are gone */ bar: boolean; worn: boolean; broken: boolean };

export interface Player {
  name: string; kills: number;
  /** down: seconds left on the ground, 0 when up. helped: being revived. air: seconds left under a parachute. away: lost connection. */
  down: number; downs: number; helped: number; air: number; away: boolean;
  /** Number of the input being run, and its lag (see PlayerInput). */
  n: number; lag: number;
  id: number; alive: boolean; x: number; z: number; px: number; pz: number; vx: number; vz: number;
  yaw: number; pyaw: number; aimYaw: number; gunYaw: number; gunPitch: number;
  hp: number; stamina: number; winded: boolean; bleed: number; pain: number; /** seconds their clothes stay alight */ fire: number;
  /** Saved loadouts (base.ts). tired: hours awake. rested: hours of a steady hand left. sleep: id of the bed they are asleep in, 0 awake. groggy: seconds of a clouded head (sleep.ts). */
  kits: (Kit | null)[]; /** the loadout last saved or worn (server only): stash-all leaves it on you */ kitOn?: number; tired: number; rested: number; sleep: number; groggy: number;
  /** Injuries by body part, 0 to 100 (see injuries.ts), and seconds of painkillers left. */
  wHead: number; wBody: number; wArmL: number; wArmR: number; wLegL: number; wLegR: number; numb: number; /** seconds of morphine, and of antibiotics, still working */ dope: number; mend: number;
  /** Holding on to a friend (see carry.ts): their id when you are helping them, minus their id when they are helping you. */
  carry: number;
  crouch: number; ads: number; ready: number; blocked: number; phase: number; speed: number; light: boolean;
  inv: Item[]; pack: Item | null; vest: Item | null; open: number; // open: id of the container being looked through
  field: Field; useT: number; /** How long R has been held. */ reloadT: number;
  /** The melee weapon at hand, swung with V. Carried outside the pack. */
  melee: Item | null;
  /** Two long guns, then a sidearm. */
  guns: (Gun | null)[]; cur: number; cool: number; pump: number; swap: number; nextGun: number;
  reload: { steps: ReloadStep[]; i: number; t: number } | null;
  recoilYaw: number; recoilPitch: number; bloom: number; spread: number; kick: number;
  checkT: number; known: number; shoveT: number; throwT: number;
  /** Carries any weight without feeling it: a dev switch. */
  mule: boolean;
  /** detect: how aware the zombies are of you, 0 unseen .. 1 seen right now. canTD: 1 when a stealth takedown is in reach. Both set by the server. */
  detect: number; canTD: number;
  /** A takedown under way: seconds left (you are held in place), which zombie, and with what (takedown.ts). */
  tdT: number; tdZ: number; tdK: number;
  /** The dead zombie you are dragging: its Body.id, or 0. Set by the server. */
  haul: number;
  action: { kind: Care | 'treat' | 'force' | 'loot' | 'board' | 'brace' | 'repair' | 'pry' | 'revive' | 'radio' | 'salvage' | 'plate' | 'mend' | 'fix' | 'surgery' | 'pickup' | 'site' | 'place' | 'crank' | 'refuel' | 'siphon' | 'read' | 'clean' | 'repack' | 'beat' | 'bar' | 'unbar' | 'steps' | 'boot' | 'car' | 'task' | 'lie' | /** setting light to the dead: prop is the body's id */ 'burn'; note?: string; t: number; dur: number; w?: Window; d?: Door; box?: Container; who?: Player; r?: Radio;
    /** prop: id of the furniture being broken up (or the body being burnt). cell: wall being mended. u: defence. at: item, spot and turn of what is being put up. */
    prop?: number; cell?: number; u?: Built; /** car or pump being siphoned */ tank?: number; at?: [uid: number, x: number, z: number, turn: number] } | null;
  climb: { t: number; dur: number; x0: number; z0: number; x1: number; z1: number } | null;
  body: RAPIER.RigidBody; col: RAPIER.Collider; last: PlayerInput; stepDist: number; interact: Interact | null;
  muzzle: Vector3; aimDist: number; grabbed: number;
  /** lean: how far the head is out to the side, in metres, + to the right. prone: 0 standing, 1 lying flat. yawVel: turning speed.
   *  steady: 0..1, grows while you hold still. stumble, fallen: seconds left staggering, or on the ground after a fall. kg: everything carried. */
  lean: number; prone: number; yawVel: number; steady: number; stumble: number; fallen: number; kg: number;
  /** Falling: metres above the floor below, and how fast. aimY: how high the cursor points. */
  high: number; highV: number; aimY: number;
  /** On a rope: its id, minus its id on the way down, 0 when not. */
  rope: number;
  /** The car they are in, -1 for none, and which seat: 0 drives. */
  car: number; seat: number;
}

export function createPlayer(sim: Sim, id: number, x: number, z: number): Player {
  const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.9, z));
  const col = sim.world.createCollider(RAPIER.ColliderDesc.capsule(0.55, PLAYER.radius).setCollisionGroups(GROUPS.player), body);
  return {
    name: `Player ${id}`, kills: 0, down: 0, downs: 0, helped: 0, air: 0, away: false, n: 0, lag: 0,
    id, alive: true, x, z, px: x, pz: z, vx: 0, vz: 0, yaw: 0, pyaw: 0, aimYaw: 0, gunYaw: 0, gunPitch: 0,
    hp: PLAYER.hp, stamina: PLAYER.stamina, winded: false, bleed: 0, pain: 0, fire: 0, wHead: 0, wBody: 0, wArmL: 0, wArmR: 0, wLegL: 0, wLegR: 0, numb: 0, dope: 0, mend: 0, carry: 0, kits: [null, null, null], tired: 0, rested: 0, sleep: 0, groggy: 0,
    crouch: 0, ads: 0, ready: 1, blocked: 0, phase: 0, speed: 0, light: false,
    inv: [...Array.from({ length: 8 }, () => makeItem('pistolMag')), makeItem('bandage', 2), makeItem('plank', 6), makeItem('nails', 8)], melee: makeItem('knife'), pack: null, vest: null, open: -1,
    field: new Field(), useT: 0, reloadT: 0, guns: [null, null, makeGun('pistol')], cur: 2, cool: 0, pump: 0, swap: 0, nextGun: -1, reload: null,
    recoilYaw: 0, recoilPitch: 0, bloom: 0, spread: 0, kick: 0, checkT: 0, known: 3, shoveT: 0, throwT: 0, detect: 0, canTD: 0, tdT: 0, tdZ: 0, tdK: 0, haul: 0,
    action: null, climb: null, body, col, last: emptyInput(), stepDist: 0, interact: null, muzzle: new Vector3(), aimDist: 5, grabbed: 0,
    lean: 0, prone: 0, yawVel: 0, steady: 0, stumble: 0, fallen: 0, kg: 0, high: 0, highV: 0, rope: 0, car: -1, seat: 0, aimY: 1.3, mule: false,
  };
}

/** What a pack holds with the dev switch for unlimited weight on. */
export const NO_LIMIT = 1e6;
const NONE: Gun = { def: HANDS, mag: null, chamber: false, mode: 0, att: [], can: 0, big: false, dirt: 0, jam: 0 };
export const gunOf = (p: Player): Gun => p.guns[p.cur] ?? NONE;
export const capacityOf = (p: Player) => p.mule ? NO_LIMIT : p.pack ? PACKS[p.pack.id]! : POCKETS;
export const spare = (p: Player) => { const d = gunOf(p).def; return countOf(p.inv, d.ammo) + (d.bigMag ? countOf(p.inv, d.bigMag) : 0); };
/** Everything you carry: the pack's contents, guns, and what you wear. */
export const carried = (p: Player) => weightOf(p.inv) + p.guns.reduce((s, g) => s + (g ? (GUN_KG[g.def.id] ?? 3) + g.att.reduce((k, a) => k + ITEMS[a].kg, 0) : 0), 0) + (p.pack ? itemKg(p.pack) : 0) + (p.vest ? itemKg(p.vest) : 0) + (p.melee ? itemKg(p.melee) : 0);
const stance = (p: Player, up: number, crouched: number, flat: number) => { const s = up + (crouched - up) * p.crouch; return s + (flat - s) * p.prone; };
export const eyeY = (p: Player) => stance(p, PLAYER.eye, PLAYER.eyeCrouch, PLAYER.eyeProne);
export const gunY = (p: Player) => stance(p, PLAYER.gunY, PLAYER.gunYCrouch, PLAYER.gunYProne);
/** Where your eyes are: leaning moves them out to the side while your body stays put. */
export const headOf = (p: Player) => ({ x: p.x - Math.cos(p.yaw) * p.lean, z: p.z + Math.sin(p.yaw) * p.lean, y: eyeY(p) });

/** Put as much of an item in the pack as fits. Returns true when all of it went in. */
export function carry(p: Player, it: Item): boolean {
  const room = capacityOf(p) - weightOf(p.inv), n = Math.min(it.n, Math.floor((room + 1e-6) / (itemKg(it) / it.n)));
  if (n <= 0) return false;
  if (n >= it.n) { stash(p.inv, it); return true; }
  it.n -= n; stash(p.inv, makeItem(it.id, n));
  return false;
}
/** Seconds R is held before it asks for the magazine with the most rounds. */
const HOLD_R = 0.3;
const freeSlot = (p: Player, g: Gun) => g.def.side ? (p.guns[2] ? -1 : 2) : p.guns[0] ? (p.guns[1] ? -1 : 1) : 0;
/** Pick something up, wearing or holding it straight away when that slot is empty. */
export function pickUp(sim: Sim, p: Player, it: Item): boolean {
  if (it.gun) {
    const s = freeSlot(p, it.gun);
    if (s >= 0) { p.guns[s] = it.gun; if (!p.guns[p.cur]) p.cur = s; snd(sim, p, 'swap'); return true; }
  } else if (PACKS[it.id] && !p.pack) { p.pack = it; snd(sim, p, 'loot'); return true; }
  else if (VESTS[it.id] && !p.vest) { p.vest = it; snd(sim, p, 'loot'); return true; }
  else if (MELEE[it.id] && !p.melee) { p.melee = it; snd(sim, p, 'loot'); return true; }
  const all = carry(p, it);
  if (all && it.id === 'flatkey') sim.heardOfKey(it);
  if (all) snd(sim, p, 'click'); else say(sim, p, 'Too heavy to carry');
  return all;
}
/** What you can still do while you are out: talk to the squad. */
const ANYTIME = new Set<Cmd['c']>(['ping', 'mark', 'unmark', 'cross', 'dev']);
function runCmd(sim: Sim, p: Player, c: Cmd) {
  if (c.c === 'close') { p.open = -1; return; }
  if (!sim.auth) return; // the rest is up to the server
  if (c.c === 'ping') return sim.emit({ t: 'ping', p: p.id, x: c.x, z: c.z, kind: c.kind });
  if (c.c === 'mark') return sim.atlas.mark(p.id, c.id, c.kind, c.name, c.x, c.z);
  if (c.c === 'unmark') return sim.atlas.unmark(c.id);
  if (c.c === 'cross') return sim.atlas.cross(c.b, c.on);
  if (c.c === 'dev') return devCommand(sim, p, c.op, c.a, c.b);
  if (c.c === 'quest') { if (sim.auth) sim.quests.take(c.id, c.on); return; }
  if (c.c === 'pick') { if (sim.auth) pick(sim, c.id, c.k, p.id); return; }
  if (p.down || p.air > 0) return;
  const box = p.open >= 0 ? sim.containers[p.open] : null; if (box) sim.touched.add(box.id);
  const put = (it: Item) => { if (box) { if (store(box, it) || carry(p, it)) return; say(sim, p, `No room for ${itemName(it).toLowerCase()}`); } sim.dropItem(it, p.x + Math.sin(p.yaw) * 0.6, p.z + Math.cos(p.yaw) * 0.6); };
  const full = () => say(sim, p, `The ${CONTAINERS[box!.kind].name.toLowerCase()} is full`);
  const pull = (l: Item[], uid: number) => { const i = l.findIndex(q => q.uid === uid); return i < 0 ? null : l.splice(i, 1)[0]; };
  switch (c.c) {
    case 'take': { const it = box && pull(box.items, c.uid); if (it && !pickUp(sim, p, it)) box!.items.push(it); break; }
    case 'takeAll': if (box) for (const it of [...box.items].sort((a, b) => +!!PACKS[b.id] - +!!PACKS[a.id] || itemKg(a) - itemKg(b))) { pull(box.items, it.uid); if (!pickUp(sim, p, it)) box.items.push(it); } break;
    case 'put': case 'drop': {
      const it = pull(p.inv, c.uid); if (!it) break;
      if (c.c === 'put' && box) { if (!store(box, it)) { p.inv.push(it); full(); break; } }
      else if (c.c === 'put') put(it); else sim.dropItem(it, p.x + Math.sin(p.yaw) * 0.6, p.z + Math.cos(p.yaw) * 0.6);
      snd(sim, p, 'click'); break;
    }
    case 'stashAll': case 'kit': baseCmd(sim, p, c); break;
    case 'stowGun': case 'dropGun': {
      const g = p.guns[c.slot]; if (!g) break;
      if (c.c === 'stowGun' && box) { if (roomIn(box) < itemKg(gunItem(g))) return full(); stash(box.items, gunItem(g)); } else if (c.c === 'stowGun') { if (!carry(p, gunItem(g))) return say(sim, p, 'Too heavy to carry'); } else sim.dropItem(gunItem(g), p.x, p.z);
      p.guns[c.slot] = null; p.reload = null; p.pump = 0; snd(sim, p, 'swap'); break;
    }
    case 'strip': {
      const g = p.guns[c.slot], it = g && unfit(g, c.a); if (!it) break;
      if (!carry(p, it)) put(it); snd(sim, p, 'click'); break;
    }
    case 'clean': {
      const g = p.guns[c.slot]; if (!g || p.climb || p.action) break;
      if (!canJam(g)) return say(sim, p, `The ${g.def.name} doesn’t need it: nothing in it can jam`);
      if (g.dirt < 1) return say(sim, p, `The ${g.def.name} is clean`);
      if (countOf(p.inv, 'cloth') < UPKEEP.cloth) return say(sim, p, 'You need cloth to clean a gun');
      p.reload = null; p.open = -1; p.action = { kind: 'clean', t: 0, dur: UPKEEP.clean, note: String(c.slot) }; snd(sim, p, 'bandage'); break;
    }
    case 'molotov':
      if (p.climb || p.fallen > 0 || p.throwT > 0) break;
      if (!consume(p.inv, 'molotov')) return say(sim, p, 'No molotovs. Make them from bottles, cloth and fuel');
      toss(sim, p, 0.7, 4, 16, true); snd(sim, p, 'light'); break;
    case 'car': {
      const k = sim.garage.carOf(p.open), no = k ? sim.garage.no(p, k, c.job, c.n) : 'Too far away'; if (no || !k) return say(sim, p, no ?? '');
      p.reload = null; p.action = { kind: 'car', t: 0, dur: JOBS[c.job].dur, note: c.job, tank: k.tank, at: [c.n, 0, 0, 0] }; snd(sim, p, c.job === 'fill' || c.job === 'siphon' ? 'pour' : 'click'); break;
    }
    case 'repack':
      if (p.climb || p.action) break;
      if (!nextRound(p.inv)) return say(sim, p, 'No half-empty magazines to combine');
      p.reload = null; p.action = { kind: 'repack', t: 0, dur: UPKEEP.round }; snd(sim, p, 'click'); break;
    case 'takeOff': {
      const it = p[c.what]; if (!it) break;
      if (c.what === 'pack' && !p.mule && weightOf(p.inv) > POCKETS) return say(sim, p, 'Empty your pack first: pockets hold 8 kg');
      p[c.what] = null; if (box || !carry(p, it)) put(it); break;
    }
    case 'craft': { const no = craft(sim, p, c.id, it => carry(p, it)); if (no) say(sim, p, no); else { snd(sim, p, 'hammer'); sim.noise(p.x, p.z, 8); } break; }
    case 'place': {
      const it = p.inv.find(q => q.uid === c.uid); if (!it || !isPlaceable(it.id) || p.action || p.climb || p.prone > 0.5) break;
      const ways = turnsOf(it.id), turn = (((Math.trunc(Number(c.turn)) || 0) % ways) + ways) % ways, no = whyNot(sim, p, it.id, c.x, c.z, turn); if (no) return say(sim, p, no);
      p.reload = null; p.open = -1; p.action = { kind: 'place', t: 0, dur: BUILDS[it.id].time, at: [c.uid, c.x, c.z, turn] }; snd(sim, p, 'loot'); break;
    }
    case 'use': {
      const it = p.inv.find(q => q.uid === c.uid); if (!it) break;
      if (it.id in CARE) { heal(sim, p, it.id as Care); break; }
      if (isAtt(it.id)) { // on the gun in hand if it goes there, else on the first one that takes it
        const here = p.guns[p.cur], takes = (g: Gun | null): g is Gun => !!g && g.def.rails.includes(it.id as AttId) && !hasAtt(g, it.id as AttId);
        const want = p.guns[c.slot ?? -1] ?? null, g = takes(want) ? want : takes(here) ? here : p.guns.find(takes) ?? here; if (!g) return say(sim, p, 'No gun to fit that to');
        const off = fit(g, it); if (typeof off === 'string') return say(sim, p, off);
        pull(p.inv, it.uid); if (off && !carry(p, off)) put(off); snd(sim, p, 'rack'); say(sim, p, `${ITEMS[it.id].name} fitted to the ${g.def.name}`); break;
      }
      if (it.gun) {
        pull(p.inv, it.uid);
        let s = freeSlot(p, it.gun); if (s < 0) s = it.gun.def.side ? 2 : p.cur < 2 ? p.cur : 0;
        const old = p.guns[s]; p.guns[s] = it.gun; if (old) { const o = gunItem(old); if (!carry(p, o)) put(o); }
        p.reload = null; p.pump = 0; snd(sim, p, 'swap');
      } else if (PACKS[it.id]) {
        const old = p.pack; if (old && !p.mule && weightOf(p.inv) - itemKg(it) > PACKS[it.id]!) return say(sim, p, 'That pack is too small for what you carry');
        pull(p.inv, it.uid); p.pack = it; if (old) put(old); snd(sim, p, 'loot');
      } else if (VESTS[it.id]) { pull(p.inv, it.uid); const old = p.vest; p.vest = it; if (old) put(old); snd(sim, p, 'loot'); }
      else if (MELEE[it.id]) { pull(p.inv, it.uid); const old = p.melee; p.melee = it; if (old && !carry(p, old)) put(old); snd(sim, p, 'loot'); }
      break;
    }
  }
}
function heal(sim: Sim, p: Player, want?: Care) {
  if (p.action || p.climb) return;
  const kind = want ?? careFor(p.inv, p);
  if (!kind) return say(sim, p, p.bleed || p.hp <= 92 ? 'No bandages left' : worstBreak(p) ? 'You need a splint: make one from a plank and 2 cloth' : lightWound(p) ? 'No bandages left' : 'Not hurt');
  if (!countOf(p.inv, kind)) return;
  if (kind === 'pills') { if (p.numb > INJURY.numb * 0.8) return say(sim, p, 'You just took some'); }
  else if (kind === 'splint') { if (!worstBreak(p)) return say(sim, p, 'Nothing is broken'); }
  else if (kind === 'morphine') { if (p.dope > INJURY.morph.secs * 0.8) return say(sim, p, 'You just took some'); }
  else if (kind === 'antibiotics') { if (p.mend > INJURY.anti.secs * 0.5) return say(sim, p, 'The last dose is still working'); if (p.hp > 92 && !lightWound(p)) return say(sim, p, 'Not hurt'); }
  else if (!p.bleed && p.hp > 92 && !lightWound(p) && !((kind === 'medkit' || kind === 'surgkit') && worstBreak(p))) return say(sim, p, worstBreak(p) ? 'A bandage won’t fix that: you need a splint' : 'Not hurt');
  p.action = { kind, t: 0, dur: CARE[kind].time }; p.reload = null; snd(sim, p, kind === 'pills' || kind === 'antibiotics' ? 'click' : 'bandage');
}
const say = (sim: Sim, p: Player, text: string) => sim.emit({ t: 'msg', p: p.id, text });
const snd = (sim: Sim, p: Player, id: string) => sim.emit({ t: 'sound', id, x: p.x, z: p.z, p: p.id });

function magSteps(p: Player, fast: boolean): ReloadStep[] {
  const g = gunOf(p), t = g.def.t, s: ReloadStep[] = [];
  if (g.mag !== null) {
    if (fast) s.push({ name: 'drop', dur: t.out * 0.6 });
    else s.push({ name: 'out', dur: t.out }, { name: 'stow', dur: t.stow });
  }
  s.push({ name: 'in', dur: t.in });
  if (!g.chamber) s.push({ name: 'rack', dur: t.rack });
  return s;
}
function pressReload(sim: Sim, p: Player) {
  const g = gunOf(p);
  if (p.swap > 0 || p.climb || g.def.id === 'hands') return;
  const ammo = spare(p), name = ITEMS[g.def.ammo].name.toLowerCase();
  if (p.reload) { // Second tap: dump the magazine instead of saving it.
    const r = p.reload;
    if (g.def.feed === 'mag' && r.i === 0 && r.steps[0].name === 'out') {
      r.steps = magSteps(p, true); r.t = Math.min(r.t, r.steps[0].dur * 0.9); say(sim, p, 'Speed reload');
    }
    return;
  }
  p.action = null;
  if (g.jam > 0) { p.reload = { steps: clearSteps(g), i: 0, t: 0 }; return; }
  if (g.def.feed === 'tube') {
    if (g.mag! >= g.def.capacity && g.chamber) return say(sim, p, 'Fully loaded');
    if (!ammo && !(g.mag && !g.chamber)) return say(sim, p, `No ${name} left`);
    p.reload = { steps: [{ name: 'open', dur: g.def.t.out }], i: 0, t: 0 };
    return;
  }
  if (!g.chamber && g.mag && p.pump <= 0) { p.reload = { steps: [{ name: 'rack', dur: g.def.t.rack }], i: 0, t: 0 }; return; }
  if (!ammo) return say(sim, p, `No spare ${name}s`);
  if (g.mag === gunCap(g) && g.chamber) return say(sim, p, nextMag(p.inv, g.def, true)!.rounds! > g.mag ? 'Magazine is full: hold R for a bigger one' : 'Magazine is full');
  p.reload = { steps: magSteps(p, false), i: 0, t: 0 };
}
/** R held down: load whichever magazine has the most rounds in it, even over a full one. */
function holdReload(p: Player) {
  const g = gunOf(p), r = p.reload; if (g.def.feed !== 'mag' || g.jam > 0 || p.swap > 0 || p.climb) return;
  const s = r?.steps.slice(r.i).find(q => q.name === 'in'); if (s) { s.name = 'most'; return; }
  if (r && r.steps[r.i].name !== 'rack') return;
  const m = nextMag(p.inv, g.def, true); if (!m || m.rounds! <= (g.mag ?? 0)) return;
  p.action = null; p.reload = { steps: magSteps(p, false).map(q => q.name === 'in' ? { ...q, name: 'most' } : q), i: 0, t: 0 };
}
function finishStep(sim: Sim, p: Player, step: ReloadStep) {
  const g = gunOf(p), r = p.reload!;
  switch (step.name) {
    case 'out': case 'unseat': snd(sim, p, 'magout'); break;
    case 'clear': if (cleared(g)) sim.emit({ t: 'casing', x: p.x + Math.sin(p.yaw) * 0.4, y: gunY(p), z: p.z + Math.cos(p.yaw) * 0.4, yaw: p.yaw, shell: g.def.ammo === 'shells' }); snd(sim, p, 'rack'); break;
    case 'reseat': snd(sim, p, 'magin'); break;
    case 'stow': if (g.mag) p.inv.push(makeItem(g.big ? g.def.bigMag! : g.def.ammo, 1, g.mag)); g.mag = null; g.big = false; break;
    case 'drop':
      snd(sim, p, 'magout');
      if (g.mag) sim.dropItem(makeItem(g.big ? g.def.bigMag! : g.def.ammo, 1, g.mag), p.x + Math.sin(p.yaw) * 0.3, p.z + Math.cos(p.yaw) * 0.3, 1.2);
      g.mag = null; g.big = false; break;
    case 'in': case 'most':
      {
        const m = nextMag(p.inv, g.def, step.name === 'most');
        if (m) { g.mag = m.rounds!; g.big = m.id === g.def.bigMag; if (sim.dev.ammo) m.rounds = magCap(m.id); else p.inv.splice(p.inv.indexOf(m), 1); }
      }
      p.known = 2.5; snd(sim, p, 'magin'); break;
    case 'rack': if (!g.chamber && g.mag) { g.mag--; g.chamber = true; } snd(sim, p, 'rack'); break;
    case 'open': case 'shell':
      if (step.name === 'open' && g.def.cyl) for (let i = g.def.capacity + 1 - g.mag! - +g.chamber; i > 0; i--) sim.emit({ t: 'casing', x: p.x + Math.sin(p.yaw) * 0.4, y: gunY(p), z: p.z + Math.cos(p.yaw) * 0.4, yaw: p.yaw, shell: g.def.ammo === 'shells' }); // the empties fall out
      if (step.name === 'shell') { if (g.def.cyl && !g.chamber) g.chamber = true; else g.mag!++; if (!sim.dev.ammo) consume(p.inv, g.def.ammo); snd(sim, p, 'shell'); p.known = 2.5; }
      if (g.mag! < g.def.capacity && spare(p) > 0) r.steps.push({ name: 'shell', dur: g.def.t.shell });
      else if (!g.chamber) r.steps.push({ name: 'rack', dur: g.def.t.rack });
      break;
  }
}

/** How far behind the muzzle a shot starts: at the shoulder, or a zombie pressed against you could not be hit. */
export const stock = (g: Gun) => g.def.barrel + handling(g).long - 0.15;
/** From a seat: metres to just outside the car, that way. */
function window(sim: Sim, p: Player, yaw: number) {
  const c = sim.cars[p.car]; if (!c) return 0; const m = c.m ?? c, a = yaw - m.yaw, dx = p.x - m.x, dz = p.z - m.z, s = Math.sin(m.yaw), k = Math.cos(m.yaw), u = dx * k - dz * s, v = dx * s + dz * k, su = Math.sin(a), cu = Math.cos(a);
  if (Math.abs(u) > CAR.half[0] && su * u > 0.04) return 0.06; // leaning out already
  return Math.min(su && !(su * u > 0 && Math.abs(u) > CAR.half[0]) ? ((su > 0 ? CAR.half[0] : -CAR.half[0]) - u) / su : 99, cu ? ((cu > 0 ? CAR.half[1] : -CAR.half[1]) - v) / cu : 99) + 0.06;
}
function shoot(sim: Sim, p: Player) {
  // Randomness follows from the input number, so a client's prediction and the server agree on every shot.
  const g = gunOf(p), d = g.def, r = new Rng(p.id * 7919 + p.n * 104729 + sim.map.seed), m = p.muzzle;
  const h = handling(g), can = hasAtt(g, 'suppressor'), quiet = can || !!d.quiet, back = stock(g), from = new Vector3(m.x - Math.sin(p.yaw) * back, m.y, m.z - Math.cos(p.yaw) * back);
  if (p.car >= 0) { const l = window(sim, p, p.gunYaw); from.set(p.x + Math.sin(p.gunYaw) * l, m.y, p.z + Math.cos(p.gunYaw) * l); } // out of the car window
  if (p.gunPitch < -0.1) { // down out of an upstairs window: over the sill, on the same line
    const o = sim.floors.out(p.x, m.y, p.z, Math.sin(p.gunYaw), Math.cos(p.gunYaw)), gs = Math.sin(p.gunYaw), gc = Math.cos(p.gunYaw), l = o ? (o.x - from.x) * gs + (o.z - from.z) * gc : 0;
    if (o && Math.hypot(o.x - p.x, o.z - p.z) > Math.hypot(m.x - p.x, m.z - p.z)) { from.set(from.x + gs * l, m.y + l * Math.tan(p.gunPitch), from.z + gc * l); while (from.y < 0 && level(from.x) && !sim.floors.floorAt(from.x, from.z)) { from.x -= OFF; from.y += STOREY; } from.y = Math.max(0.05, from.y); if (sim.auth && o.w?.glass) sim.st.breakGlass(o.w, Math.sin(p.yaw), Math.cos(p.yaw)); }
  }
  const shot: Shot = { p: p.id, weapon: d.id, from: [from.x, from.y, from.z], yaw: p.gunYaw, pitch: p.gunPitch, spread: d.pellets > 1 ? d.spread + p.spread * 0.4 : p.spread, seed: r.int(2 ** 31) };
  if (!sim.replaying) launch(sim, shot, p.lag);
  sim.emit({ t: 'shot', p: p.id, weapon: d.id, x: m.x, y: m.y, z: m.z, dx: Math.sin(p.gunYaw), dy: Math.sin(p.gunPitch), dz: Math.cos(p.gunYaw), shot, ...(quiet ? { quiet } : {}) });
  const brace = (1 + INJURY.arm.recoil * effects(p).arm + INJURY.snap.recoil * shaky(p)) * (p.carry && !dragged(p) ? CARRY.recoil : 1) * (1 - 0.3 * p.crouch) * (1 - 0.25 * p.ads) * (1 - 0.4 * p.prone) * (d.bipod ? 1 - 0.5 * Math.max(p.crouch, p.prone) : 1) * h.recoil;
  p.recoilPitch += d.recoilPitch * brace * r.range(0.8, 1.2);
  p.recoilYaw += d.recoilYaw * brace * r.range(-1, 1);
  p.bloom = Math.min(0.09, p.bloom + d.recoilPitch * 0.55 * brace);
  p.kick = 1; p.known = 0;
  p.cool = 60 / d.rpm;
  g.chamber = false;
  if (sim.dev.ammo && g.mag !== null && g.mag < 2) g.mag = gunCap(g);
  if (d.t.pump) p.pump = d.t.pump;
  else {
    if (g.mag) { g.mag--; g.chamber = true; }
    if (!d.cyl) sim.emit({ t: 'casing', x: p.x + Math.sin(p.yaw) * 0.45, y: m.y, z: p.z + Math.cos(p.yaw) * 0.45, yaw: p.yaw, shell: d.ammo === 'shells' });
  }
  sim.noise(p.x, p.z, d.noise * h.noise);
  const jam = foul(g, can, r); if (jam) { say(sim, p, jam === JAM.double ? 'Double feed: press R to clear it, or switch guns' : 'Jammed: press R to clear it'); snd(sim, p, 'jam'); }
  if (can) { // it burns out in the end
    g.can = Math.round((g.can - 100 / (ATTACH.suppressor.shots[d.id] ?? 100)) * 100) / 100;
    if (g.can <= 0) { g.can = 0; g.att = g.att.filter(a => a !== 'suppressor'); say(sim, p, 'Your suppressor has burned out'); snd(sim, p, 'dry'); }
  }
}

export function findInteract(sim: Sim, p: Player): Interact | null {
  if (p.haul) { const b = sim.gore.bodies.get(p.haul); return b ? { kind: 'body', b } : null; } // both hands full: E lets go
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  let best: Interact | null = null, bs = 1.75; const ax = onto(p.last.ax, p.x), az = p.last.az;
  const consider = (x: number, z: number, i: () => Interact, bias = 0) => {
    const dx = x - p.x, dz = z - p.z;
    if (dx > 2 || dx < -2 || dz > 2 || dz < -2) return;
    const d = Math.hypot(dx, dz), s = d - (dx * fx + dz * fz) / (d + 0.01) * 0.45 + bias - (Math.hypot(ax - x, az - z) < 0.55 ? 1 : 0); // what the cursor is on comes first
    if (d < 1.9 && s < bs) { bs = s; best = i(); }
  };
  for (const g of sim.ground) consider(g.x, g.z, () => ({ kind: 'item', g }), -0.2);
  for (const d of sim.dogs.list) if (d.state !== 'dead' && (d.state !== 'lead' || d.by === p.id)) consider(d.x, d.z, () => ({ kind: 'dog', dog: d }), d.state === 'lead' ? 0.3 : -0.3); // your own on the rope gives way to doors and boxes
  for (const c of sim.containers) if (!c.gone) consider(c.x, c.z, () => ({ kind: 'loot', c }), c.searched && !c.items.length ? 0.6 : -0.1);
  for (const d of sim.st.doors) if (d.alive) {
    const a = d.cells[0], b = d.cells[d.cells.length - 1];
    if (d.roll) { const x = d.axis === 'x', n = 0.6; consider(x ? clamp(p.x, cellX(a) + n, cellX(b) - n) : d.hx, x ? d.hz : clamp(p.z, cellZ(a) + n, cellZ(b) - n), () => ({ kind: 'door', d }), 0.1); } else consider((cellX(a) + cellX(b)) / 2, (cellZ(a) + cellZ(b)) / 2, () => ({ kind: 'door', d }));
  }
  for (const q of sim.players.values()) if (q.down > 0 && q !== p) consider(q.x, q.z, () => ({ kind: 'revive', q }), -0.6);
  for (const q of sim.players.values()) if (q !== p && q.alive && !q.down && !q.air && q.car < 0 && ((needsCare(q) && careFor(p.inv, q)) || canCarry(p, q) || canCarry(q, p))) consider(q.x, q.z, () => ({ kind: 'treat', q }), canCarry(p, q) || canCarry(q, p) ? -0.5 : 0.4);
  if (sim.missions.helping(p)) return null; const task = sim.missions.task(p); if (task && (task.act === 'put' || task.act === 'load')) return { kind: 'task', k: task }; if (task) consider(task.x, task.z, () => ({ kind: 'task', k: task }), -0.7); // both hands full: nothing else to do
  for (const s of sim.quests.sites) if (sim.quests.usable(s)) consider(s.x, s.z, () => ({ kind: 'site', s }), -0.4);
  for (const r of sim.radios) consider(r.x, r.z, () => ({ kind: 'radio', r }), lost(sim).length || readyEnding(sim) ? -0.9 : 0.1);
  for (const n of openNotes(sim)) consider(n.x, n.z, () => ({ kind: 'note', n }), -0.7);
  if (sim.fire.flames.size) { const f = sim.fire.nearest(p.x, p.z, 1.9); if (f) consider(f.x, f.z, () => ({ kind: 'flame', f }), -0.15); }
  if (level(p.x)) for (const q of sim.floors.poles) consider(q.x, q.z, () => ({ kind: 'pole' }), -0.3);
  for (const u of sim.builds.list.values()) if (u.kind === 'rope') {
    if (Math.abs(u.x - p.x) < 2 && Math.abs(u.z - p.z) < 2) consider(u.x, u.z, () => ({ kind: 'rope', u, up: false }), -0.5);
    else if (Math.abs(flat(u.x) - flat(p.x)) < 4 && Math.abs(u.z - p.z) < 4) { const d = sim.builds.drop(u); if (d) consider(d.x, d.z, () => ({ kind: 'rope', u, up: true }), -0.4); }
  }
  if (sim.floors.whose(p.x, p.z)) for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const cell = cellAt(p.x + i * 0.5, p.z + j * 0.5);
    const g = cell >= 0 && sim.floors.bars.get(cell); if (!g || (g.top && !sim.floors.ground.has(cell))) continue;
    const l = sim.st.plan.get(cell)!, bar = l.some(b => b.alive), worn = bar && g.s.bars[+g.top].some(c => sim.st.plan.get(c)!.some(b => !b.alive || b.hp < b.maxHp * 0.7)), broken = g.s.gone && !bar;
    if (broken ? !g.top && !g.s.metal : bar || has([p.inv], BAR_COST)) consider(cellX(cell), cellZ(cell), () => ({ kind: 'stairs', s: g.s, cell, bar, worn, broken }), bar || broken ? -0.1 : 0.05);
  }
  for (const u of sim.builds.list.values()) if (u.kind === 'stretcher' || u.kind === 'radioset' || isBed(u)) consider(u.x, u.z, () => ({ kind: 'built', u }), 0.1); // things you use
  const planks = countOf(p.inv, 'plank') > 0;
  for (const w of sim.st.windows) if (Math.abs(w.x - p.x) < 2 && Math.abs(w.z - p.z) < 2) {
    const n = sim.st.boardCount(w);
    if ((n || planks) && sim.st.cells.get(w.cells[0])?.[0]) consider(w.x, w.z, () => ({ kind: 'board', w }), 0.2);
  }
  // A friend down beside the stretcher goes straight on to it: surgery gets them up as well.
  const hit = best as Interact | null;
  if (hit?.kind === 'revive') for (const u of sim.builds.list.values()) if (u.kind === 'stretcher' && patientAt(sim, p, u) === hit.q && canDress(sim, p, u)) return { kind: 'built', u };
  if (hit) return hit;
  // Nothing better to do here: mend, pick up or break up what is in front of you.
  for (const u of sim.builds.list.values()) if (u.kind !== 'rope' && Math.abs(u.x - p.x) < 2.5 && Math.abs(u.z - p.z) < 2.5) { // long things: measure to the nearest bit
    const h = BUILDS[u.kind].w * 0.25; consider(u.x + (u.turn ? 0 : clamp(p.x - u.x, -h, h)), u.z + (u.turn ? clamp(p.z - u.z, -h, h) : 0), () => ({ kind: 'built', u }));
  }
  for (const k of sim.tanks) if (!sim.wrecks.blown.has(k.id) && Math.abs(k.x - p.x) < 4.2 && Math.abs(k.z - p.z) < 4.2) { // nearest point on its side
    const s = Math.sin(k.yaw), c = Math.cos(k.yaw), dx = p.x - k.x, dz = p.z - k.z, u = clamp(dx * c - dz * s, -k.h[0], k.h[0]), v = clamp(dx * s + dz * c, -k.h[1], k.h[1]);
    consider(k.x + u * c + v * s, k.z - u * s + v * c, () => k.car ? { kind: 'car', c: sim.cars[k.ref] } : { kind: 'tank', k }, k.car || k.left ? 0 : 0.6);
  }
  for (const o of sim.props) { const t = o.body.translation(); consider(t.x, t.z, () => ({ kind: 'prop', p: o }), 0.1); }
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const cell = cellAt(p.x + i * 0.5, p.z + j * 0.5); if (cell >= 0 && sim.st.holed(cell)) consider(cellX(cell), cellZ(cell), () => ({ kind: 'wall', cell }), 0.25); }
  // The dead come last of all: anything else there is to do wins.
  if (!best) for (const b of sim.gore.bodies.values()) if (!b.burn && !b.by) consider(b.x, b.z, () => ({ kind: 'body', b }));
  if (!best) { const d = sim.dogs.list.find(d => d.state === 'lead' && d.by === p.id && Math.hypot(d.x - p.x, d.z - p.z) < 2.5); if (d) return { kind: 'dog', dog: d }; } // it walks behind you: E with nothing else there lets go
  return best;
}

function tryVault(sim: Sim, p: Player, dx: number, dz: number) {
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  for (let d = 0.35; d < 1; d += 0.15) {
    const c = cellAt(p.x + dx * d, p.z + dz * d);
    if (c < 0 || sim.st.obstacle(c) !== 'vault') continue;
    const axis = sim.st.vaultAxis(c);
    const sx = axis === 'z' ? Math.sign(cellX(c) - p.x) : 0, sz = axis === 'x' ? Math.sign(cellZ(c) - p.z) : 0;
    const x1 = sx ? cellX(c) + sx * 0.6 : p.x, z1 = sz ? cellZ(c) + sz * 0.6 : p.z;
    if (!sim.nav.isOpen(x1, z1) && !(level(x1) && !sim.floors.ground.has(cellAt(x1, z1)))) continue; // from upstairs, out into thin air
    const w = sim.st.windowAt.get(c);
    if (w?.glass && sim.auth) decide(sim, () => { sim.st.breakGlass(w, dx, dz); sim.hurtPlayer(p, 6, 0.35, 0, 0, 'glass'); });
    if (p.down || !p.alive) return;
    p.climb = { t: 0, dur: 0.62 + (p.winded ? 0.35 : 0) + INJURY.leg.climb * effects(p).leg, x0: p.x, z0: p.z, x1, z1 };
    p.reload = null; p.action = null; p.stamina -= 9;
    snd(sim, p, 'vault'); sim.noise(p.x, p.z, 5);
    return;
  }
}

/** How hard to throw upwards, and for how long it flies: higher for an upstairs window, longer when it falls to the street. */
function arc(sim: Sim, p: Player, vy: number) {
  const d = p.aimY - PLAYER.gunY; let y = d > 1.2 || d < -1.9 ? p.aimY : 0;
  if (!y) for (let x = p.x + Math.sin(p.aimYaw) * p.aimDist, z = p.z + Math.cos(p.aimYaw) * p.aimDist; !sim.floors.floorAt(x, z); x -= OFF) y -= STOREY; // off a roof: down to the street
  if (y > 0) vy = Math.max(vy, Math.sqrt(2 * 9.81 * Math.max(0.1, y - 0.9)));
  const air = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * 9.81 * (1.5 - y)))) / 9.81; return { vy, air: (1 - Math.exp(-0.15 * air)) / 0.15 }; // the air slows it a little
 
}
/** Throw a bottle to land near the cursor. */
function toss(sim: Sim, p: Player, wait: number, vy0: number, far: number, lit = false) {
  p.throwT = wait; p.reload = null; p.action = null;
  const { vy, air } = arc(sim, p, vy0), dist = clamp(p.aimDist, 2, far), out = p.car >= 0 ? window(sim, p, p.aimYaw) + 0.1 : 0.35, v = (dist - out) / air, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
  decide(sim, () => throwNade(sim, sim.nextId++, p.id, p.x + (p.car >= 0 ? Math.sin(p.aimYaw) : sn) * out, 1.5, p.z + (p.car >= 0 ? Math.cos(p.aimYaw) : cs) * out, [Math.sin(p.aimYaw) * v + p.vx * 0.3, vy, Math.cos(p.aimYaw) * v + p.vz * 0.3], 6, lit));
}
export function throwNade(sim: Sim, id: number, owner: number, x: number, y: number, z: number, v: number[], bottle = 0, lit = false) {
  const body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(v[0], v[1], v[2]).setAngvel({ x: 8, y: 3, z: 5 })
    .setCcdEnabled(true).setAngularDamping(1.5).setLinearDamping(0.15));
  sim.world.createCollider(RAPIER.ColliderDesc.ball(0.05).setDensity(900).setRestitution(0.35).setFriction(0.9).setCollisionGroups(GROUPS.nade), body);
  // A bottle breaks on what it hits (Sim.smashed); its fuse is only there in case it never does.
  sim.nades.push({ id, body, fuse: bottle || 3, owner, bottle: bottle > 0, lit });
  if (sim.auth) sim.emit({ t: 'nade', id, x, y, z, v, p: owner, ...(bottle ? { b: bottle } : {}), ...(lit ? { f: 1 as const } : {}) });
}
/** Things only the server may decide. What it emits here goes to everyone, the player included. */
/** An unaware zombie in front of you, close, with its back turned (or crawling): one you can kill quietly. */
export function takedownTarget(sim: Sim, p: Player, m: { reach: number; brute: boolean }): Zombie | null {
  for (const z of sim.zombies) {
    if (z.held || z.aware || z.climb || z.type === 'butcher' || ((isBig(z.type) || z.mask & HELMET) && !m.brute)) continue;
    const dx = sim.floors.beside(z.x, z.z, p.x, p.z) - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz);
    if (d > m.reach + 0.2 || Math.abs(wrap(Math.atan2(dx, dz) - p.yaw)) > 0.9) continue;
    const behind = Math.abs(wrap(Math.atan2(-dx, -dz) - z.yaw)) > 1.75;
    if (behind || z.crawl) return z;
  }
  return null;
}
/** The nearest zombie in front of you within reach. */
function strikeTarget(sim: Sim, p: Player, reach: number) {
  let best: Zombie | null = null, bd = reach + 0.25;
  for (const z of sim.zombies) {
    if (z.held) continue;
    const dx = sim.floors.beside(z.x, z.z, p.x, p.z) - p.x, dz = z.z - p.z, d = Math.hypot(dx, dz);
    if (d < bd && Math.abs(wrap(Math.atan2(dx, dz) - p.yaw)) < 0.9) { bd = d; best = z; }
  }
  return best;
}
/** Nobody to hit: a pane of glass in front of you will do, or a barricade, or the stairs. */
function smash(sim: Sim, p: Player, reach: number, dmg = 0) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), on = sim.floors.lane.get(cellAt(p.x, p.z));
  for (let d = 0.3; d < reach; d += 0.1) {
    const q = cellAt(p.x + s * d, p.z + c * d), w = sim.st.windowAt.get(q);
    if (w?.glass) { sim.st.breakGlass(w, s, c); return; }
    if (dmg && sim.floors.bars.has(q) && sim.st.obstacle(q) !== 'free') { for (const b of [...sim.st.cells.get(q)!]) if (b) sim.st.damageBlock(b, dmg * 1.5, s, c); sim.emit({ t: 'bash', x: cellX(q), z: cellZ(q), mat: 'wood' }); sim.noise(p.x, p.z, 10); return; }
    if (sim.st.obstacle(q) === 'wall') return;
    const l = sim.floors.lane.get(q); if (!dmg || !l || l === on || l.metal || l.gone) continue; // not the ones you are standing on
    const was = l.hp; sim.floors.hurt(l, dmg * 2); sim.emit({ t: 'bash', x: cellX(q), z: cellZ(q), mat: 'wood' }); sim.noise(p.x, p.z, 12);
    if (l.gone) say(sim, p, 'The stairs are down'); else if (was >= TIMBER) say(sim, p, 'Keep going and these stairs will break'); return;
  }
}
function decide(sim: Sim, f: () => void) { if (!sim.auth) return; const q = sim.quiet; sim.quiet = 0; f(); sim.quiet = q; }

/** Work the dev build speed applies to. */
const BUILDING = new Set(['force', 'board', 'brace', 'repair', 'pry', 'salvage', 'plate', 'mend', 'fix', 'pickup', 'place', 'crank', 'refuel', 'siphon', 'bar', 'unbar', 'steps', 'car']);
export function updatePlayer(sim: Sim, p: Player, inp: PlayerInput | undefined, dt: number) {
  p.px = p.x; p.pz = p.z; p.pyaw = p.yaw;
  if (!inp) return;
  p.mule = sim.dev.weight; p.n = inp.n ?? p.n + 1; p.lag = inp.lag ?? 0;
  if (inp.cmds) for (const c of inp.cmds) if ((p.alive && !p.sleep) || ANYTIME.has(c.c)) runCmd(sim, p, c);
  if (!p.alive) return;
  clearHead(p, dt);
  if (p.sleep) { slumber(sim, p, inp); return; }
  sim.quiet = sim.headless ? p.id : 0;
  if (p.air > 0) { // under the parachute: only look around
    p.air = Math.max(0, p.air - dt); p.vx = p.vz = p.speed = 0; p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(inp.ax - p.x, inp.az - p.z) - p.yaw), -3 * dt, 3 * dt)); p.gunYaw = p.yaw; p.last = { ...inp };
  } else if (p.high > 0) drop(sim, p, inp, dt);
  else if (p.down > 0) crawl(sim, p, inp, dt);
  else if (p.car >= 0) { sim.garage.ride(p, inp, dt, i => act(sim, p, i, dt)); sim.quiet = 0; return; }
  else if (p.tdT > 0) takingDown(sim, p, inp, dt);
  else act(sim, p, inp, dt);
  tread(sim, p);
  sim.quiet = 0;
}
/** Busy with a takedown: held to it, facing the zombie, and stepping in close behind. The keys are still remembered. */
function takingDown(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  p.tdT = Math.max(0, p.tdT - dt);
  const z = sim.zombies.find(z => z.id === p.tdZ), flat = !!z && (z.crawl || z.type === 'crawler');
  let ax = z ? onto(z.x, p.x) : inp.ax, az = z ? z.z : inp.az, tx = ax, tz = az, gap = z ? tdGap(isBig(z.type)) : 0;
  if (z && flat) { // down on the ground: kneel beside its neck, whichever side you are already on
    const fx = Math.sin(z.yaw), fz = Math.cos(z.yaw); ax += fx * TD_NECK; az += fz * TD_NECK;
    const side = (p.x - ax) * fz - (p.z - az) * fx < 0 ? -TD_BESIDE : TD_BESIDE; tx = ax + fz * side; tz = az - fx * side; gap = 0;
  }
  act(sim, p, { ...emptyInput(), n: inp.n, lag: inp.lag, crouch: inp.crouch, ax, ay: flat ? 0.3 : 1.3, az }, dt);
  p.last = { ...inp }; // a trigger or key held through it is not pressed anew afterwards
  if (!z) return;
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), step = Math.min(d - gap, 5 * dt);
  if (step > 0.005) { p.vx = dx / d * step / dt; p.vz = dz / d * step / dt; travel(sim, p, dt); p.vx = p.vz = p.speed = 0; }
}
/** Move somebody to another storey at the same spot. */
export function shift(sim: Sim, p: Player, x: number) { const d = x - p.x; p.x = x; p.px += d; p.muzzle.x += d; p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true); }
/** Stairs carry you to the next storey; stepping off the edge of one drops you. */
function tread(sim: Sim, p: Player) {
  if (p.climb || p.high > 0 || p.carry < 0) return;
  const x = sim.floors.step(p.x, p.z); if (x !== p.x) return shift(sim, p, x);
  if (!level(p.x) || sim.floors.ground.has(cellAt(p.x, p.z))) return;
  if (sim.floors.poleAt.has(cellAt(p.x, p.z))) return clasp(sim, p);
  let h = 0; do { shift(sim, p, p.x - OFF); h += STOREY; } while (level(p.x) && !sim.floors.ground.has(cellAt(p.x, p.z)));
  const s = sim.nav.isOpen(p.x, p.z) ? p : sim.openNear(p.x, p.z); if (s !== p) { p.x = s.x; p.z = s.z; sim.place(p); }
  p.high = h; p.highV = 0; p.vx = p.vz = 0; p.reload = null; p.action = null; p.open = -1; if (p.carry) { if (sim.auth) decide(sim, () => letGo(sim, p)); else p.carry = 0; }
}
/** Is someone standing where this barricade goes? Only: just this player. */
function inGap(sim: Sim, s: Stairs, cells: number[], only?: Player) {
  const x = s.axis === 'x' ? 0.42 : 0.5, z = s.axis === 'x' ? 0.5 : 0.42;
  return (only ? [only] : [...sim.players.values(), ...sim.zombies]).some(o => o.alive && cells.some(c => Math.abs(o.x - cellX(c)) < x && Math.abs(o.z - cellZ(c)) < z));
}
/** Take hold of a rope, at the top or at the foot. */
function grab(sim: Sim, p: Player, u: Built, up: boolean) {
  const d = sim.builds.drop(u); if (!d) return say(sim, p, 'It doesn’t reach anywhere'); if (up && (p.wArmL >= INJURY.broken || p.wArmR >= INJURY.broken) && !p.numb) return say(sim, p, 'You can’t climb with a broken arm');
  if (p.carry) { if (sim.auth) decide(sim, () => letGo(sim, p)); else p.carry = 0; }
  p.reload = null; p.action = null; p.open = -1; p.vx = p.vz = 0; p.useT = -1; p.rope = up ? u.id : -u.id; p.highV = 0; snd(sim, p, 'vault');
  if (up) { p.high = 0.02; return; }
  const c = cellAt(u.x, u.z); for (let i = 1; i < 3; i++) { const w = sim.st.windowAt.get(c + [1, -1, STRIDE, -STRIDE][u.turn] * i); if (w?.glass && sim.auth) decide(sim, () => sim.st.breakGlass(w, d.x - flat(u.x), d.z - u.z)); }
  shift(sim, p, p.x - Math.round((u.x - d.x) / OFF) * OFF); p.high = d.h;
}
/** Not a rope's id: they are on a pole. */
const POLE = 1e6;
/** Round the pole and down. */
function clasp(sim: Sim, p: Player) {
  if (p.carry) { if (sim.auth) decide(sim, () => letGo(sim, p)); else p.carry = 0; }
  p.reload = null; p.action = null; p.open = -1; p.vx = p.vz = 0; p.useT = -1; p.highV = 0; p.rope = POLE; shift(sim, p, p.x - OFF); p.high = STOREY; snd(sim, p, 'vault');
}
/** Down a pole: quick, and no harm done. */
function glide(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  const q = sim.floors.poles.reduce((a, o) => Math.hypot(flat(o.x) - flat(p.x), o.z - p.z) < Math.hypot(flat(a.x) - flat(p.x), a.z - p.z) ? o : a, sim.floors.poles[0]); if (!q || p.down > 0) { p.rope = 0; p.highV = 0; return false; }
  const x = q.x - OFF * (level(q.x) - level(p.x)), a = p.x - x, b = p.z - q.z, l = Math.hypot(a, b), n = l > 0.05 ? 0.36 / l : 0, tx = n ? x + a * n : x, tz = n ? q.z + b * n : q.z + 0.36, d = Math.hypot(tx - p.x, tz - p.z), k = d > 4 * dt ? 4 * dt / d : 1;
  p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.vx = p.vz = 0; p.ads = 0; p.lean = 0; p.grabbed = 0; p.crouch = 0; p.interact = null; p.speed = 0; p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(x - p.x, q.z - p.z) - p.yaw), -9 * dt, 9 * dt)); p.gunYaw = p.yaw;
  p.highV = Math.max(-4.4, p.highV - 9 * dt); p.high += p.highV * dt; p.last = { ...inp }; p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
  if (p.high <= 0) { p.high = p.highV = p.rope = 0; snd(sim, p, 'vault'); sim.noise(p.x, p.z, 6); } return true;
}
/** Hand over hand along a rope. Space lets go. False when you are not holding on any more. */
function slide(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  const u = sim.builds.list.get(Math.abs(p.rope)), d = u && sim.builds.drop(u); if (!u || !d || p.down > 0 || (inp.vault && !p.last.vault)) { p.rope = 0; p.highV = 0; return false; }
  const up = p.rope > 0, step = 3.4 * dt, dx = d.x - p.x, dz = d.z - p.z, l = Math.hypot(dx, dz), k = l > step ? step / l : 1;
  p.x += dx * k; p.z += dz * k; p.vx = p.vz = 0; p.ads = 0; p.lean = 0; p.grabbed = 0; p.crouch = 0; p.interact = null; p.phase += dt * 5; p.speed = 1; p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(flat(u.x) - flat(d.x), u.z - d.z) - p.yaw), -6 * dt, 6 * dt)); p.gunYaw = p.yaw;
  p.high += (up ? 1.25 * (1 - 0.4 * effects(p).leg) : -2) * dt; p.last = { ...inp }; p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
  if (up && p.high >= d.h) { shift(sim, p, p.x + Math.round((u.x - d.x) / OFF) * OFF); p.x = u.x; p.z = u.z; p.high = p.rope = p.speed = 0; p.body.setTranslation({ x: p.x, y: 0.9, z: p.z }, true); snd(sim, p, 'vault'); }
  else if (p.high <= 0) { p.high = p.rope = p.speed = 0; p.x = d.x; p.z = d.z; snd(sim, p, 'vault'); sim.noise(p.x, p.z, 5); }
  return true;
}
/** On the way down. How hard you land depends on how far you fell. */
function drop(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  if (p.rope && (p.rope === POLE ? glide : slide)(sim, p, inp, dt)) return;
  p.highV -= 9.81 * dt; p.high += p.highV * dt; p.speed = p.vx = p.vz = 0; p.ads = 0; p.lean = 0; p.grabbed = 0; p.interact = null; p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(onto(inp.ax, p.x) - p.x, inp.az - p.z) - p.yaw), -3 * dt, 3 * dt)); p.gunYaw = p.yaw; p.last = { ...inp };
  if (p.high > 0) return;
  const v = -p.highV, dmg = FALL.k * Math.pow(Math.max(0, v - FALL.free), 1.45); p.high = p.highV = 0; if (!p.down) p.fallen = v > FALL.hard ? 1.5 : 0.45;
  snd(sim, p, 'thud'); sim.noise(p.x, p.z, v > FALL.hard ? 16 : 10);
  if (dmg > 1) decide(sim, () => {
    if (sim.dev.god) return; sim.hurtPlayer(p, dmg, 0, 0, 0, 'wLegL'); if (!p.alive) return;
    if (wound(p, 'wLegR', dmg) && !p.down) say(sim, p, 'Your right leg is broken: it needs a splint');
    if (!p.down) say(sim, p, v > FALL.hard ? 'That was a long way down' : 'You landed hard');
  });
}
/** Landing: speeds below free do nothing (m/s); past hard, from two floors up, you go down flat. */
const FALL = { free: 4.5, hard: 8.5, k: 3.3 };
/** Down, bleeding out, dragging yourself along. */
function crawl(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  p.helped = Math.max(0, p.helped - dt); p.pain = Math.max(0, p.pain - dt * 0.8); p.grabbed = 0; p.interact = null; p.useT = p.reloadT = 0;
  if (!p.helped) p.down = Math.max(1e-3, p.down - dt);
  if (p.down <= 1e-3) { decide(sim, () => sim.killPlayer(p)); if (!p.alive) return; }
  p.crouch = approach(p.crouch, 1, dt * 5); p.ads = 0; p.ready = 1; p.lean = 0; p.prone = 0; p.yawVel = 0; p.stumble = p.fallen = 0; p.kick = 0; p.blocked = 0; p.recoilPitch = p.recoilYaw = 0;
  const m = p.helped || Math.hypot(inp.mx, inp.mz) < 0.1 ? 0 : 0.65;
  if (m) p.yaw = wrap(p.yaw + clamp(wrap(Math.atan2(inp.mx, inp.mz) - p.yaw), -2.5 * dt, 2.5 * dt));
  p.vx = inp.mx * m; p.vz = inp.mz * m; p.gunYaw = p.yaw;
  travel(sim, p, dt); p.phase += p.speed * dt * 6;
  p.last = { ...inp };
}
/** Walk the body along its velocity, sliding on whatever is in the way. */
export function travel(sim: Sim, p: Player, dt: number) {
  sim.kcc.computeColliderMovement(p.col, { x: p.vx * dt, y: 0, z: p.vz * dt }, undefined, GROUPS.qMove);
  const m = sim.kcc.computedMovement();
  p.x += m.x; p.z += m.z; // the map grows ahead of players (Sim.grow), so there is no edge
  p.speed = Math.hypot(m.x, m.z) / dt;
  p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
}
function act(sim: Sim, p: Player, inp: PlayerInput, dt: number) {
  const L = p.last, g = gunOf(p), time = p.n * dt;
  const hit = (k: keyof PlayerInput) => !!inp[k] && !L[k];

  // Condition
  if (p.bleed > 0) {
    p.hp -= p.bleed * 0.75 * dt;
    if (p.hp <= 0) { if (sim.auth) { decide(sim, () => sim.dropPlayer(p)); return; } p.hp = 0.01; }
    if (p.n % 50 === 0) sim.emit({ t: 'blood', x: p.x, y: 0.5, z: p.z, dx: 0, dy: -1, dz: 0, amount: 0.15 });
  }
  p.pain = Math.max(0, p.pain - dt * 0.8);
  mendSelf(p, dt); const ill = effects(p);
  p.grabbed = Math.max(0, p.grabbed - dt);
  p.cool -= dt; p.shoveT -= dt; p.throwT -= dt; p.known -= dt;
  p.kick = Math.max(0, p.kick - dt * 9);

  // Weight: everything you carry, guns and armour included.
  p.kg = p.mule ? 0 : carried(p);
  const heavy = clamp((p.kg - 6) / 34, 0, 1);
  const fallen = p.fallen > 0; if (fallen) p.fallen = Math.max(0, p.fallen - dt);
  p.stumble = Math.max(0, p.stumble - dt);

  // Aim: the body turns towards the cursor with inertia. It speeds up into a turn and slows out of it,
  // at a rate set by the gun, your load and your stance.
  const ax = onto(inp.ax, p.x), dx = ax - p.x, dz = inp.az - p.z; p.aimY = inp.ay;
  p.aimDist = Math.hypot(dx, dz);
  p.aimYaw = p.aimDist > 0.15 ? Math.atan2(dx, dz) : p.yaw;
  const ha = handling(g), brl = g.def.barrel + ha.long;
  let rate = g.def.turnRate * ha.turn * (1 - 0.3 * p.ads * ha.aimTurn) * (1 - 0.35 * p.pain) * (1 - 0.3 * heavy);
  if (p.prone > 0.3) rate = Math.min(rate, 1.8);
  const laden = sim.missions.hauling(p); if (p.carry || laden) rate *= CARRY.turn;
  if (p.stumble > 0 || fallen) rate *= 0.3;
  const spin = rate * 6.5 * (1 - 0.3 * heavy);
  const err = wrap(p.aimYaw - p.yaw), ae = Math.abs(err);
  p.yawVel = approach(p.yawVel, Math.sign(err) * Math.min(rate, ae * 11, Math.sqrt(2 * spin * ae) * 0.9), spin * dt);
  p.yaw = wrap(p.yaw + p.yawVel * dt);

  // Stance
  const sat = dragged(p), hauling = laden || dragging(sim, p), oneArm = !!p.carry && !sat; // sat: being dragged, both hands free. hauling: doing the dragging, none free
  const moving = Math.hypot(inp.mx, inp.mz) > 0.1;
  const fwd = moving ? (inp.mx * Math.sin(p.yaw) + inp.mz * Math.cos(p.yaw)) / Math.hypot(inp.mx, inp.mz) : 0;
  if (p.stamina <= 0) p.winded = true;
  if (p.stamina > 30) p.winded = false;
  const wet = depthAt(sim, p.x, p.z);
  const wantProne = fallen || (inp.prone && wet < WADE.prone && !p.climb && !p.carry && !laden && !p.haul);
  p.prone = approach(p.prone, wantProne ? 1 : 0, dt * (fallen ? 5 : wantProne ? LIE.down : LIE.up));
  const shifting = p.prone > 0.02 && p.prone < 0.98, upright = p.prone < 0.02, busy = shifting || fallen || p.stumble > 0;
  const sprinting = inp.sprint && wet < WADE.sprint && moving && upright && !inp.slow && !p.winded && fwd > 0.25 && !inp.ads && !p.action && p.grabbed <= 0 && !p.climb && !busy && !p.carry && !p.haul && !laden && ill.leg < INJURY.noSprint;
  p.crouch = approach(p.crouch, sat || (inp.crouch && !sprinting && !wantProne) ? 1 : 0, dt * 5);
  p.ads = approach(p.ads, inp.ads && !oneArm && !laden && !p.haul && !p.reload && p.swap <= 0 && !p.action && !busy ? 1 : 0, dt * 5.5 * ha.aim * (1 - INJURY.arm.aim * ill.arm));
  p.ready = approach(p.ready, sprinting || p.climb || busy || hauling || p.haul ? 0 : 1, dt * (sprinting || busy ? 8 : 4));
  const foot = underfoot(sim, p.x, p.z, moving ? inp.mx : 0, moving ? inp.mz : 0); // mud, snow and wind, the same on the host and in prediction
  p.stamina = sim.dev.stamina ? PLAYER.stamina : clamp(p.stamina + dt * (sprinting ? -11 * foot.toil * (1 + heavy * 0.8) * (1 + INJURY.body.drain * ill.body) : (moving ? 7 : 13) * (1 - 0.35 * heavy) * (1 - INJURY.body.rest * ill.body)), 0, PLAYER.stamina);

  // Leaning: head and gun move out to the side while the feet stay behind cover. Never through a wall.
  const reachOut = (PLAYER.lean + (PLAYER.leanCrouch - PLAYER.lean) * p.crouch) * (1 - 0.75 * p.prone);
  let lt = sprinting || p.climb || busy || p.carry || p.haul || laden ? 0 : clamp(inp.lean, -1, 1) * reachOut;
  if (lt) {
    const sd = Math.sign(lt), hit = sim.castRay(p.x, eyeY(p) - 0.2, p.z, -Math.cos(p.yaw) * sd, 0, Math.sin(p.yaw) * sd, Math.abs(lt) + 0.17, GROUPS.qBullet);
    if (hit) lt = sd * Math.max(0, hit.timeOfImpact - 0.17);
  }
  p.lean = approach(p.lean, lt, dt * 2.4);

  if (p.climb) {
    const c = p.climb;
    c.t += dt;
    const k = Math.min(1, c.t / c.dur), s = k * k * (3 - 2 * k);
    p.x = c.x0 + (c.x1 - c.x0) * s; p.z = c.z0 + (c.z1 - c.z0) * s;
    p.vx = p.vz = 0; p.speed = 0;
    if (k >= 1) p.climb = null;
  } else {
    let max = PLAYER.sprint;
    if (!sprinting) {
      max = PLAYER.walk + (PLAYER.ads - PLAYER.walk) * p.ads;
      max = Math.min(max, PLAYER.walk + (PLAYER.crouch - PLAYER.walk) * p.crouch);
      if (inp.slow) max = Math.min(max, PLAYER.slow * (1 - 0.3 * p.crouch));
      max += (PLAYER.prone - max) * p.prone;
      if (shifting) max *= 0.3;
    }
    max *= (1 - 0.12 * heavy) * g.def.weight * (0.72 + 0.28 * clamp(p.hp / 60, 0, 1)) * (fwd < -0.2 ? 0.75 : 1) * (1 - INJURY.leg.speed * ill.leg) * (legsBroken(p) > 1 ? 1 - (1 - INJURY.leg.both) * dulled(p) : 1);
    if (laden) max = Math.min(max, p.carry > 0 ? MISSION.pair : MISSION.laden); else if (p.carry > 0) max = Math.min(max, hauling ? CARRY.drag : CARRY.assist);
    if (p.haul) max = Math.min(max, PLAYER.walk * GORE.haul.walk); // a body in tow
    if (Math.abs(p.lean) > 0.05) max *= 0.75;
    if (p.stumble > 0) max *= 0.4;
    if (fallen) max = 0;
    if (p.grabbed > 0) max *= 0.45;
    if (p.action) max *= p.action.kind in CARE ? 0.4 : 0;
    if (p.reload) max *= 0.82;
    max *= Math.max(0.45, sim.builds.slow(p.x, p.z)); // picking your way through your own wire
    max *= foot.move * speedIn(wet); // the weather underfoot, and wading
    max *= sim.dev.speed * speedOf(p); // tired, or still getting up
    const go = shifting && !fallen && p.carry === 0 ? LIE.far * (wantProne ? LIE.down : -LIE.up) : 0; // down onto your hands, or back up onto your feet
    const tx = inp.mx * max + Math.sin(p.yaw) * go, tz = inp.mz * max + Math.cos(p.yaw) * go;
    // Momentum: slow to get going, slower to stop, slower still out of a sprint or under a heavy load.
    const sp = Math.hypot(p.vx, p.vz), fast = sp > PLAYER.walk + 0.2 || p.ready < 0.6 && sp > 1.2, // still carrying a sprint
      gain = moving && Math.hypot(tx, tz) > sp - 0.05 && tx * p.vx + tz * p.vz >= -0.01;
    const a = (gain ? (fast ? PLAYER.sprintAccel : PLAYER.accel) : (fast ? PLAYER.sprintDecel : PLAYER.decel) * foot.stop) * (1 - 0.15 * heavy) * sim.dev.speed * dt;
    const ex = tx - p.vx, ez = tz - p.vz, e = Math.hypot(ex, ez);
    if (p.carry >= 0 && p.car < 0) { // someone holding you up moves you along (carry.ts), whatever keys you press
      if (e > a) { p.vx += ex / e * a; p.vz += ez / e * a; } else { p.vx = tx; p.vz = tz; }
      travel(sim, p, dt);
    }
    p.phase += p.speed * dt * 2.5 * (fwd < -0.2 ? -1 : 1);
    p.stepDist += p.speed * dt;
    if (p.stepDist > (sprinting ? 1.5 : p.prone > 0.5 ? 0.7 : 0.95)) {
      p.stepDist = 0;
      const loud = (sprinting ? 11 : p.prone > 0.5 ? 0.6 : inp.slow ? 0.9 : p.crouch > 0.5 ? 1.2 : p.speed < 2 ? 2.5 : 6) * (1 + heavy * 0.4) * foot.hush;
      const heard = wet ? splashNoise(wet, sprinting, inp.slow || p.crouch > 0.5) * (1 + heavy * 0.4) : loud; // rain masks it in sim.noise
      sim.noise(p.x, p.z, sim.plants.step(p.x, p.z, heard));
      sim.emit({ t: 'step', x: p.x, z: p.z, loud: heard, p: p.id, wet: wet || undefined });
    }
  }
  p.body.setNextKinematicTranslation({ x: p.x, y: 0.9, z: p.z });
  if (hit('vault') && laden && p.carry >= 0) { if (sim.auth) decide(sim, () => sim.missions.release(p)); }
  else if (hit('vault') && p.carry) { if (sim.auth) decide(sim, () => letGo(sim, p)); else p.carry = 0; }
  else if (hit('vault') && p.haul) { if (sim.auth) sim.gore.release(p); else p.haul = 0; }
  else if (hit('vault') && !p.climb && upright && !busy) tryVault(sim, p, moving ? inp.mx : Math.sin(p.yaw), moving ? inp.mz : Math.cos(p.yaw));

  // Gun geometry: where the barrel really points, including lag, sway and recoil.
  const gy = gunY(p) + (p.car >= 0 ? 0.25 : 0); // over the car door
  const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
  const ox = p.x - cs * (0.1 + p.lean), oz = p.z + sn * (0.1 + p.lean); // the gun rides on the right side, and leans out with you
  p.muzzle.set(ox + sn * brl, gy, oz + cs * brl);
  // Sighted from where the shot starts, so that it goes through the crosshair at any distance and any slope.
  const back = stock(g), mdx = ax - p.muzzle.x + sn * back, mdz = inp.az - p.muzzle.z + cs * back, md = Math.hypot(mdx, mdz);
  const far = p.aimDist > 0.5;
  // Wait for the body to come round before converging on the cursor.
  const converge = far && Math.abs(err) < 0.5 ? clamp(wrap(Math.atan2(mdx, mdz) - p.aimYaw), -0.2, 0.2) : 0;
  // Sway: hands are never quite still. Tiredness, pain, load and movement make it worse; holding still lets it settle.
  const calm = p.speed < 0.3 && Math.abs(p.yawVel) < 0.4 && !busy;
  p.steady = approach(p.steady, calm ? 1 : 0, dt * (calm ? 0.9 : 3));
  const tired = 1 - p.stamina / PLAYER.stamina;
  const sway = (1 - 0.6 * p.ads) * (1 - 0.4 * p.crouch) * (1 - 0.65 * p.prone) * (1 - 0.5 * p.steady) * 0.0065 * ha.sway
    * (1 + p.pain * 3 + (p.winded ? 2 : 0) + tired * 1.2 + p.speed * 0.3 + heavy * 0.6 + Math.abs(p.lean) * 0.8 + (p.stumble > 0 ? 4 : 0) + ill.arm * INJURY.arm.sway + shaky(p) * INJURY.snap.sway + ill.head * INJURY.head.sway) * swayOf(p);
  const swX = Math.sin(time * 1.3) * 0.6 + Math.sin(time * 2.9 + 1.7) * 0.3 + Math.sin(time * 0.53 + 4) * 0.4;
  const swY = Math.sin(time * 1.9 + 0.6) * 0.5 + Math.sin(time * 3.7 + 2.2) * 0.25 + (p.winded ? Math.sin(time * 4.2) * 0.7 : 0);
  // Inertia: the gun trails behind a fast turn, a heavy one more.
  const drag = p.yawVel * (0.012 + (1.06 - g.def.weight) * 0.12) * (1 + heavy * 0.5);
  p.recoilPitch *= Math.exp(-7 * dt); p.recoilYaw *= Math.exp(-8 * dt); p.bloom *= Math.exp(-4.5 * dt);
  p.gunYaw = p.yaw - drag + converge + p.recoilYaw + swX * sway;
  p.gunPitch = (far ? clamp(Math.atan2(inp.ay - gy, md), -1.4, 0.75) : 0) + p.recoilPitch + swY * sway * 0.6 - Math.abs(drag) * 0.15;
  p.spread = g.def.spread * (2.6 - (2.6 - ha.spread) * p.ads) * (1 - 0.25 * p.crouch) * (1 - 0.35 * p.prone) + p.speed * 0.011 * (1 - 0.4 * p.ads) + p.bloom + p.pain * 0.03 + ill.arm * INJURY.arm.spread + shaky(p) * INJURY.snap.spread + (oneArm ? CARRY.spread : 0) + (1 - p.steady) * 0.003;
  p.spread *= spreadOf(p);
  // A long barrel needs room: up against a wall the muzzle is forced up.
  const wall = p.car < 0 && sim.castRay(ox, gy, oz, sn, 0, cs, brl, GROUPS.qBullet);
  p.blocked = approach(p.blocked, wall && !(p.gunPitch < -0.1 && sim.floors.out(p.x, gy, p.z, sn, cs)) ? 1 : 0, dt * 7);

  // Switching
  if (inp.slot >= 0 && inp.slot !== L.slot && inp.slot < 3 && inp.slot !== p.cur && !p.climb) {
    if (!p.guns[inp.slot]) say(sim, p, 'Nothing in that slot');
    else { p.nextGun = inp.slot; p.swap = p.guns[inp.slot]!.def.t.swap; p.reload = null; p.action = null; p.checkT = 0; snd(sim, p, 'swap'); }
  }
  if (p.swap > 0) {
    const half = (p.guns[p.nextGun >= 0 ? p.nextGun : p.cur] ?? NONE).def.t.swap / 2;
    p.swap -= dt;
    if (p.nextGun >= 0 && p.swap < half) { p.cur = p.nextGun; p.nextGun = -1; p.pump = 0; p.known = 2; }
  }
  const gun = gunOf(p), mode = gun.def.modes[gun.mode];

  // Reload state machine: interrupt it halfway and the gun stays in that state.
  if (hit('reload')) pressReload(sim, p);
  const heldR = p.reloadT; p.reloadT = inp.reload ? heldR + dt : 0; if (heldR < HOLD_R && p.reloadT >= HOLD_R) holdReload(p);
  if (p.reload && (sprinting || hauling || p.haul)) p.reload = null;
  if (p.reload) {
    if (gun.def.feed === 'tube' && hit('fire') && gun.chamber) p.reload = null;
    else {
      const r = p.reload;
      r.t += dt * (1 - INJURY.arm.hands * ill.arm);
      if (r.t >= r.steps[r.i].dur) { finishStep(sim, p, r.steps[r.i]); r.t = 0; r.i++; if (r.i >= r.steps.length) p.reload = null; }
    }
  }
  if (p.pump > 0) {
    const was = p.pump; p.pump -= dt;
    if (was > 0.34 && p.pump <= 0.34) { snd(sim, p, 'pump'); sim.emit({ t: 'casing', x: p.x + sn * 0.4, y: gy, z: p.z + cs * 0.4, yaw: p.yaw, shell: gun.def.ammo === 'shells' }); }
    if (p.pump <= 0 && gun.mag && !gun.chamber) { gun.mag--; gun.chamber = true; }
  }

  // Fire
  if (hit('fire') && (p.action?.kind === 'repack' || p.action?.kind === 'clean')) p.action = null; // drop it and be ready
  const canFire = p.swap <= 0 && !p.reload && !p.action && !p.climb && p.ready > 0.85 && p.blocked < 0.5 && p.shoveT <= 0.2 && p.throwT <= 0 && p.checkT <= 0 && !busy && !p.haul;
  if (gun === NONE) { if (hit('fire')) inp.shove = true; }
  else if (inp.fire && !rising(p) && canFire && p.cool <= 0 && p.pump <= 0 && (mode === 'AUTO' || !L.fire)) {
    if (gun.jam) { p.cool = 0.25; if (gun.jam < 0 || !L.fire) { say(sim, p, gun.jam < 0 ? 'Misfire: press R to clear it' : 'Jammed: press R to clear it'); snd(sim, p, 'dry'); } if (gun.jam < 0) gun.jam = JAM.dud; }
    else if (gun.chamber) shoot(sim, p);
    else {
      p.cool = 0.25;
      if (!L.fire) { snd(sim, p, 'dry'); say(sim, p, gun.mag ? 'Chamber empty: press R' : 'Empty: press R'); }
    }
  }
  if (hit('mode') && gun.def.modes.length > 1) { gun.mode = (gun.mode + 1) % gun.def.modes.length; snd(sim, p, 'click'); }
  if (hit('check') && !p.reload && p.swap <= 0 && p.checkT <= 0) { p.checkT = 0.9; snd(sim, p, 'click'); }
  if (p.checkT > 0) { p.checkT -= dt; if (p.checkT <= 0) p.known = 5; }
  if (hit('light')) { p.light = !p.light; snd(sim, p, 'click'); }

  // Melee: with a blade or club in the melee slot, V strikes, and an unaware zombie taken from behind dies without a sound.
  const mel = p.melee ? MELEE[p.melee.id]! : null;
  if (sim.auth) p.canTD = mel && upright && !busy && !p.climb && p.tdT <= 0 && takedownTarget(sim, p, mel) ? 1 : 0;
  if (hit('shove') && mel && p.shoveT <= 0 && !p.climb && p.stamina > mel.cost * 0.6 && upright && !busy) {
    p.shoveT = 0.65; p.stamina -= mel.cost; p.reload = null; p.action = null; p.grabbed = 0;
    snd(sim, p, 'shove');
    decide(sim, () => {
      if (mel.dmg >= 55 && sim.plants.cut(p.x, p.z, p.yaw, mel.reach)) { sim.emit({ t: 'sound', id: 'cut', x: p.x, z: p.z }); sim.noise(p.x, p.z, 5); } // a machete or an axe clears a way
      const td = takedownTarget(sim, p, mel), z = td ?? strikeTarget(sim, p, mel.reach);
      if (!z) { smash(sim, p, mel.reach, mel.dmg); return; }
      const zx = onto(z.x, p.x), d = Math.hypot(zx - p.x, z.z - p.z) + 0.01, dir = new Vector3((zx - p.x) / d, 0, (z.z - p.z) / d);
      sim.shooter = p.id;
      if (td) {
        // Silent: no noise for the others to hear. It dies once it has been lowered to the ground (zombies.ts).
        seizeZombie(z, p, p.melee!.id);
        sim.emit({ t: 'msg', p: p.id, text: 'Silent takedown' });
      } else {
        // Out in the open it is a fight: the head only when it is reeling or down, the body otherwise.
        const head = z.stagger > 0 || z.crawl || z.flinch > 0.5;
        damageZombie(sim, z, head ? PART.head : PART.chest, mel.dmg, dir, 60, false);
        if (z.alive) staggerZombie(z, isBig(z.type) ? mel.stun * 0.2 : mel.stun, dir.x * 200, dir.z * 200);
        sim.emit({ t: 'sound', id: 'stab', x: z.x, z: z.z, p: p.id });
        sim.noise(p.x, p.z, 4);
      }
      sim.shooter = 0;
    });
  } else if (hit('shove') && p.shoveT <= 0 && !p.climb && p.stamina > 8 && upright && !busy) {
    p.shoveT = 0.65; p.stamina -= 13; p.reload = null; p.action = null; p.grabbed = 0;
    snd(sim, p, 'shove');
    let n = 0;
    for (const z of sim.zombies) {
      const zx = sim.floors.beside(z.x, z.z, p.x, p.z) - p.x, zz = z.z - p.z, d = Math.hypot(zx, zz) + 0.01;
      if (d > 1.65 || Math.abs(wrap(Math.atan2(zx, zz) - p.yaw)) > 1.1) continue;
      if (sim.auth) staggerZombie(z, isBig(z.type) ? 0.2 : 1.1, zx / d * 360, zz / d * 360);
      if (++n >= 5) break;
    }
    if (!n) decide(sim, () => smash(sim, p, 0.95));
  }
  // Grenade: thrown on a ballistic arc that lands near the cursor.
  if (hit('nade') && !p.climb && !fallen) {
    if (!countOf(p.inv, 'frag')) say(sim, p, 'No grenades left');
    else if (p.throwT <= 0) {
      consume(p.inv, 'frag'); p.throwT = 0.7; p.reload = null; p.action = null;
      const { vy, air } = arc(sim, p, 4.2), dist = clamp(p.aimDist, 2, 17), v = dist * 0.86 / air, out = p.car >= 0 ? window(sim, p, p.aimYaw) + 0.1 : 0.35, a = p.car >= 0 ? p.aimYaw : p.yaw;
      decide(sim, () => throwNade(sim, sim.nextId++, p.id, p.x + Math.sin(a) * out, 1.5, p.z + Math.cos(a) * out, [Math.sin(p.aimYaw) * v + p.vx * 0.3, vy, Math.cos(p.aimYaw) * v + p.vz * 0.3]));
      snd(sim, p, 'pin');
    }
  }
  // Bottle: thrown to break somewhere else and pull the dead that way.
  if (hit('lure') && !p.climb && !fallen) {
    if (!countOf(p.inv, 'bottle')) say(sim, p, 'No bottles to throw');
    else if (p.throwT <= 0) {
      consume(p.inv, 'bottle'); toss(sim, p, 0.6, 4.6, 20);
      snd(sim, p, 'shove');
    }
  }

  // Timed actions
  if (hit('bandage')) heal(sim, p);
  p.interact = p.climb || p.car >= 0 ? null : findInteract(sim, p);
  // Tap or hold: doors and windows do different things for each.
  const it = p.interact, tap = !inp.use && L.use && p.useT > 0 && p.useT < 0.25, before = p.useT;
  p.useT = inp.use ? (p.useT < 0 ? -1 : p.useT + dt) : 0;
  const held = p.useT >= 0.25, planks = countOf(p.inv, 'plank'), plates = countOf(p.inv, 'plate'), first = held && before < 0.25; // the tick a tap turns into a hold
  if (p.open >= 0) {
    const b = sim.containers[p.open];
    const car = b.kind === 'trunk' ? sim.garage.carOf(b.id) : null; // from any side of the car
    if (car ? sim.garage.speed(car) > 0.5 || sim.garage.side(car, p.x, p.z) > 2 : Math.hypot(b.x - p.x, b.z - p.z) > 2.3) p.open = -1;
    else if (hit('use')) { p.open = -1; p.useT = -1; }
  } else if (it && !p.action) {
    if (it.kind === 'body') { // tap: take hold, or let go. Hold: set light to it
      if (p.haul) { if (hit('use')) { p.useT = -1; if (sim.auth) sim.gore.release(p); else p.haul = 0; } }
      else if (tap && !p.carry && !laden && upright) decide(sim, () => { if (sim.gore.grab(p, it.b)) { say(sim, p, 'Dragging a body: E or Space to let go'); snd(sim, p, 'loot'); } });
      else if (held && sim.gore.canTorch(p)) { p.action = { kind: 'burn', t: 0, dur: GORE.burn.time, prop: it.b.id }; p.reload = null; if (first) snd(sim, p, 'pour'); }
      else if (first) say(sim, p, 'You need a fuel can or a molotov to burn it');
    } else if (it.kind === 'flame') { if (inp.use && !p.carry) { p.action = { kind: 'beat', t: 0, dur: 0.55 }; p.useT = -1; p.reload = null; snd(sim, p, 'shove'); } }
    else if (it.kind === 'door') {
      const d = it.d;
      if (d.lock === 1 && !d.braces && d.target === 0) {
        const key = opensWith(p.inv, d);
        if (tap && key) decide(sim, () => { if (!sim.st.unlock(d)) return; snd(sim, p, 'rack'); say(sim, p, key === 'own' ? 'The key turns' : 'One of the keys fits'); sim.st.toggleDoor(d, p.x, p.z); });
        else if (tap) { snd(sim, p, 'click'); sim.noise(p.x, p.z, 4); say(sim, p, d.flat?.own && countOf(p.inv, 'keys') ? 'None of the caretaker’s keys fit: this one had the lock changed' : 'Locked. Hold E to force it, or find a key'); }
        else if (held) { p.action = { kind: 'force', t: 0, dur: lockOf(d).time * (countOf(p.inv, 'axe') ? 0.5 : 1), d }; if (first) snd(sim, p, 'shove'); }
      } else if (d.target !== 0 ? hit('use') : tap && !d.braces) { decide(sim, () => sim.st.toggleDoor(d, p.x, p.z)); p.useT = -1; }
      else if (tap) p.action = { kind: 'pry', t: 0, dur: 0.9, d };
      else if (held && d.target === 0 && d.braces < MAX_BOARDS && planks) p.action = { kind: 'brace', t: 0, dur: 0.8, d };
      else if (held && d.target === 0 && plates && d.plates < d.braces) p.action = { kind: 'plate', t: 0, dur: 1.1, d };
      else if (held && d.target === 0 && d.wear) p.action = { kind: 'repair', t: 0, dur: 0.9, d };
      else if (held && d.target === 0 && d.braces < MAX_BOARDS) { if (first) say(sim, p, 'No planks to nail it shut'); }
    } else if (it.kind === 'board') {
      const n = sim.st.boardCount(it.w);
      if (tap && n) p.action = { kind: 'pry', t: 0, dur: 0.9, w: it.w };
      else if (held && planks && n < MAX_BOARDS) p.action = { kind: 'board', t: 0, dur: 0.8, w: it.w };
      else if (held && plates && sim.st.plainBoard(it.w)) p.action = { kind: 'plate', t: 0, dur: 1.1, w: it.w };
      else if (held && sim.st.wornBoard(it.w)) p.action = { kind: 'repair', t: 0, dur: 0.9, w: it.w };
    } else if (it.kind === 'item') {
      if (hit('use')) {
        decide(sim, () => { const n = itemName(it.g.item); if (pickUp(sim, p, it.g.item)) { sim.ground.splice(sim.ground.indexOf(it.g), 1); say(sim, p, `Picked up ${n.toLowerCase()}`); } });
        p.useT = -1;
      }
    } else if (it.kind === 'revive') {
      if (inp.use) { p.action = { kind: 'revive', t: 0, dur: 4, who: it.q }; p.reload = null; }
    } else if (it.kind === 'treat') {
      const can = careFor(p.inv, it.q), c = held && can, by = canCarry(p, it.q) ? p : canCarry(it.q, p) ? it.q : null;
      if (by && (can ? tap : hit('use'))) { // at once, unless holding E could mean treating them. A co-op browser goes ahead; the server confirms it
        p.useT = -1; if (sim.auth) decide(sim, () => hold(sim, by, by === p ? it.q : p)); else p.carry = by === p ? it.q.id : -by.id;
      }
      if (c) { p.action = { kind: 'treat', t: 0, dur: CARE[c].time * HELPING, who: it.q, note: c }; p.reload = null; snd(sim, p, 'bandage'); }
    } else if (it.kind === 'task') {
      if (held || ((it.k.act === 'put' || it.k.act === 'share') && hit('use'))) { p.action = { kind: 'task', t: 0, dur: Missions.time[it.k.act], note: it.k.act }; p.reload = null; if (it.k.act !== 'work') p.useT = -1; else if (first) snd(sim, p, 'click'); }
    } else if (it.kind === 'site') {
      if (hit('use')) {
        const mast = it.s.kind === 'mast'; p.useT = -1;
        if (mast && !has([p.inv], QUEST.parts)) say(sim, p, LOOK.parts);
        else { p.action = { kind: 'site', t: 0, dur: mast ? QUEST.work : QUEST.look, note: String(it.s.id) }; p.reload = null; snd(sim, p, 'click'); }
      }
    } else if (it.kind === 'radio') {
      if (hit('use')) {
        p.useT = -1;
        if (sim.call) say(sim, p, 'Already calling'); else if (!lost(sim).length && !readyEnding(sim) && !sim.quests.onAir(it.r) && sim.missions.onAir() === 'quiet') say(sim, p, MISSION.on || SIDES.some(k => !sim.quests.side[k].heard) ? 'Nothing but static. Try again another day' : 'Nothing but static. If you lose someone, call for help here');
        else { p.action = { kind: 'radio', t: 0, dur: 2.5, r: it.r }; p.reload = null; snd(sim, p, 'click'); }
      }
    } else if (it.kind === 'note') {
      if (hit('use')) { p.useT = -1; p.action = { kind: 'read', t: 0, dur: 1.1, note: it.n.id }; p.reload = null; snd(sim, p, 'click'); }
    } else if (it.kind === 'prop') {
      if (held) { p.action = { kind: 'salvage', t: 0, dur: it.p.kind === 'wreck' ? 4 : 1.5, prop: it.p.id }; p.reload = null; }
    } else if (it.kind === 'wall') {
      if (held && has([p.inv], WALL_COST)) { p.action = { kind: 'mend', t: 0, dur: 1.6, cell: it.cell }; p.reload = null; }
      else if (first) say(sim, p, 'You need 2 planks and 4 nails to mend this');
    } else if (it.kind === 'pole') { if (tap) clasp(sim, p); } else if (it.kind === 'rope') {
      if (it.up ? hit('use') : tap) { grab(sim, p, it.u, it.up); }
      else if (!it.up && first) p.action = { kind: 'pickup', t: 0, dur: 0.9, u: it.u };
    } else if (it.kind === 'stairs') {
      const cost = it.broken ? STAIR_COST : it.worn && it.bar ? WALL_COST : BAR_COST;
      if (it.bar && tap) p.action = { kind: 'unbar', t: 0, dur: 1.4, cell: it.cell };
      else if (held && it.bar && !it.worn) { /* nothing to mend */ }
      else if (held && !it.broken && inGap(sim, it.s, it.s.bars[+sim.floors.bars.get(it.cell)!.top], p)) { if (first) say(sim, p, 'Step back a little first'); }
      else if (held && has([p.inv], cost)) { p.action = { kind: it.broken ? 'steps' : 'bar', t: 0, dur: it.broken ? 4 : 2.2, cell: it.cell }; p.reload = null; }
      else if (first) say(sim, p, `You need ${cost.plank} planks and ${cost.nails} nails for that`);
    } else if (it.kind === 'car') {
      const c = it.c, no = sim.garage.riders(c).length ? null : sim.garage.fault(c);
      if (tap && !no) { p.useT = -1; decide(sim, () => { const w = sim.garage.enter(p, c); if (w) say(sim, p, w); }); if (p.car >= 0) { p.last = { ...inp }; return; } }
      else if ((tap && no) || first) { p.useT = -1; p.reload = null; if (sim.garage.riders(c).length) say(sim, p, 'Someone is in it'); else { p.action = { kind: 'boot', t: 0, dur: c.trunk >= 0 && sim.containers[c.trunk]?.searched ? 0.25 : CONTAINERS.trunk.time, tank: c.tank }; snd(sim, p, 'loot'); } }
    } else if (it.kind === 'tank') {
      if (held && it.k.left) { p.action = { kind: 'siphon', t: 0, dur: 2.4, tank: it.k.id }; p.reload = null; if (first) snd(sim, p, 'pour'); }
    } else if (it.kind === 'built' && it.u.kind === 'generator') {
      const u = it.u, room = u.fuel <= POWER.tank - POWER.can * 0.5;
      if (tap) {
        if (u.on) decide(sim, () => sim.builds.switch(u, false));
        else if (u.fuel <= 0) say(sim, p, countOf(p.inv, 'fuel') ? 'The tank is empty: hold E to fill it' : 'The tank is empty. Siphon fuel from cars and gas pumps');
        else { p.action = { kind: 'crank', t: 0, dur: 1.3, u }; p.reload = null; }
      } else if (held && room && countOf(p.inv, 'fuel')) { p.action = { kind: 'refuel', t: 0, dur: 1.6, u }; p.reload = null; snd(sim, p, 'pour'); }
      else if (held && u.wear && countOf(p.inv, 'scrap')) { p.action = { kind: 'fix', t: 0, dur: 1.2, u }; p.reload = null; }
      else if (first && !u.on) p.action = { kind: 'pickup', t: 0, dur: 1.6, u };
      else if (first) say(sim, p, 'Switch it off first');
    } else if (it.kind === 'built' && it.u.kind === 'stretcher') { // tap: pick it up. Hold: surgery, or mend it if nobody needs that
      const u = it.u;
      const q = patientAt(sim, p, u);
      if (tap && !q?.down) p.action = { kind: 'pickup', t: 0, dur: 0.9, u };
      else if (held) {
        if (q && canDress(sim, p, u)) { p.action = { kind: 'surgery', t: 0, dur: SURGERY.time * (q === p ? 1 : SURGERY.helped), u, who: q }; p.reload = null; snd(sim, p, 'bandage'); }
        else if (!q && u.wear && countOf(p.inv, BUILDS[u.kind].fix)) { p.action = { kind: 'fix', t: 0, dur: 1.2, u }; p.reload = null; }
        else if (first) say(sim, p, q ? 'You need a bandage or 2 cloth, on you or in the stores' : 'Nobody here needs surgery');
      }
    } else if (it.kind === 'built' && it.u.kind === 'radioset') { // tap: listen. Hold: mend it, else pick it up
      const u = it.u;
      if (tap) decide(sim, () => useRadioSet(sim, u));
      else if (held && u.wear && countOf(p.inv, BUILDS[u.kind].fix)) { p.action = { kind: 'fix', t: 0, dur: 1.2, u }; p.reload = null; }
      else if (first) p.action = { kind: 'pickup', t: 0, dur: 0.9, u };
    } else if (it.kind === 'built' && isBed(it.u) && sleeperIn(sim, it.u.id)) {
      if (hit('use')) say(sim, p, `${sleeperIn(sim, it.u.id)!.name} is asleep in it`);
    } else if (it.kind === 'built' && isBed(it.u) && held && !(it.u.wear && !weary(p) && countOf(p.inv, BUILDS[it.u.kind].fix))) {
      // Hold to sleep. A worn one is mended this way instead only while you are not tired and have the makings.
      const no = first ? whyNotSleep(sim, p, it.u) : null;
      if (no) say(sim, p, no); else if (first) { p.action = { kind: 'lie', t: 0, dur: SLEEP.lie, u: it.u }; p.reload = null; }
    } else if (it.kind === 'built') {
      const fix = BUILDS[it.u.kind].fix;
      if (tap) p.action = { kind: 'pickup', t: 0, dur: 0.9, u: it.u };
      else if (held && it.u.wear && countOf(p.inv, fix)) { p.action = { kind: 'fix', t: 0, dur: 1.2, u: it.u }; p.reload = null; }
      else if (first && it.u.wear) say(sim, p, `You need ${ITEMS[fix].name.toLowerCase()} to repair this`);
    } else if (it.kind === 'dog') { // stray: take the rope. led: let go. at home: tap to hush, hold to move house
      const d = it.dog;
      if (d.state === 'home') { if (tap) decide(sim, () => sim.dogs.hush(d)); else if (first) decide(sim, () => sim.dogs.take(p, d)); }
      else if (hit('use')) { p.useT = -1; decide(sim, () => d.state === 'lead' ? sim.dogs.release(d) : sim.dogs.take(p, d)); }
    } else if (strippable(it.c)) { // empty: tap to use it for storage, hold to break it up
      if (tap) p.open = it.c.id; else if (held) { p.action = { kind: 'salvage', t: 0, dur: 2, box: it.c }; p.reload = null; }
    } else if (hit('use')) {
      p.useT = -1; p.reload = null;
      if (it.c.searched) p.open = it.c.id;
      else { p.action = { kind: 'loot', t: 0, dur: CONTAINERS[it.c.kind].time, box: it.c }; snd(sim, p, 'loot'); }
    }
  }
  if (p.action) {
    const a = p.action, hold = a.kind === 'force' || a.kind === 'board' || a.kind === 'brace' || a.kind === 'repair' || a.kind === 'revive' || a.kind === 'treat' || a.kind === 'salvage' || a.kind === 'plate' || a.kind === 'mend' || a.kind === 'fix' || a.kind === 'surgery' || a.kind === 'refuel' || a.kind === 'beat' || a.kind === 'siphon' || a.kind === 'burn' || a.kind === 'bar' || a.kind === 'steps' || a.kind === 'lie' || (a.kind === 'task' && a.note !== 'put' && a.note !== 'share') || (a.kind === 'site' && sim.quests.sites[+a.note!]?.kind === 'mast'), q = a.who;
    if (a.kind === 'site' && sim.auth) sim.quests.working(+a.note!);
    if (q && (a.kind === 'revive' || a.kind === 'surgery') && sim.auth) q.helped = 0.25;
    if (a.kind === 'force' && inp.use) { const l = lockOf(a.d!); if (l.every && Math.floor((a.t + dt) / l.every) > Math.floor(a.t / l.every)) { sim.emit({ t: 'bash', x: a.d!.hx, z: a.d!.hz, mat: a.d!.mat }); sim.noise(p.x, p.z, l.heard); } } // a strong door is heard the whole time
    if ((hold && !inp.use) || ((a.kind === 'loot' || a.kind === 'boot' || a.kind === 'car' || a.kind === 'pry' || a.kind === 'radio' || a.kind === 'read' || a.kind === 'clean' || a.kind === 'repack' || a.kind === 'pickup' || a.kind === 'place' || a.kind === 'crank' || a.kind === 'unbar' || a.kind === 'site' || a.kind === 'surgery' || a.kind === 'lie') && moving) || (q && ((a.kind !== 'surgery' && !q.down === (a.kind === 'revive')) || !q.alive || Math.hypot(q.x - p.x, q.z - p.z) > 2.1))) p.action = null;
    else if ((a.t += dt * (BUILDING.has(a.kind) ? sim.dev.build : 1)) >= a.dur) {
      p.action = null;
      const give = (l: Item[]) => { for (const k of l) if (!carry(p, k)) sim.dropItem(k, p.x, p.z); };
      const nailed = () => { snd(sim, p, 'hammer'); sim.noise(p.x, p.z, 8); };
      decide(sim, () => { switch (a.kind) {
        case 'bandage': case 'medkit': case 'splint': case 'pills': case 'surgkit': case 'antibiotics': case 'morphine': if (spend(p.inv, a.kind)) treat(p, a.kind); break;
        case 'burn': sim.gore.torch(p, a.prop!); break;
        case 'beat': if (sim.fire.beat(p.x + sn * 0.8, p.z + cs * 0.8)) sim.emit({ t: 'sound', id: 'hiss', x: p.x + sn, z: p.z + cs }); break;
        case 'clean': { const g = p.guns[+a.note!]; if (g && consume(p.inv, 'cloth', UPKEEP.cloth)) { g.dirt = 0; say(sim, p, `The ${g.def.name} is clean`); snd(sim, p, 'rack'); } break; }
        case 'repack': moveRound(p.inv, gunOf(p).def.id); snd(sim, p, 'round'); if (!nextRound(p.inv)) say(sim, p, 'Magazines repacked'); break;
        case 'treat': { const c = a.note as Care; if (c in CARE && spend(p.inv, c)) { treat(q!, c); say(sim, q!, `${p.name} patched you up`); } break; }
        case 'board': if (sim.st.addBoard(a.w!)) { consume(p.inv, 'plank'); nailed(); } break;
        case 'force': if (sim.st.unlock(a.d!)) { const d = a.d!; sim.emit({ t: 'break', x: p.x + sn * 0.6, y: 1, z: p.z + cs * 0.6, mat: d.mat, size: 0.4 }); sim.noise(p.x, p.z, lockOf(d).heard); sim.st.toggleDoor(d, p.x, p.z); } break;
        case 'brace': if (sim.st.brace(a.d!)) { consume(p.inv, 'plank'); nailed(); } break;
        case 'repair': if (a.d ? sim.st.repairDoor(a.d) : sim.st.repairBoard(a.w!)) nailed(); break;
        case 'pry': { const got = a.d ? sim.st.unbrace(a.d) : sim.st.pryBoard(a.w!); if (got) { give(got > 1 ? [makeItem('plank'), makeItem('plate')] : [makeItem('plank')]); snd(sim, p, 'click'); } break; }
        case 'plate': if (countOf(p.inv, 'plate') && (a.d ? sim.st.plateDoor(a.d) : sim.st.plateBoard(a.w!))) { consume(p.inv, 'plate'); nailed(); } break;
        case 'mend': {
          const x = cellX(a.cell!), z = cellZ(a.cell!), near = (o: { x: number; z: number }) => Math.abs(o.x - x) < 0.5 && Math.abs(o.z - z) < 0.5;
          if (near(p) || [...sim.players.values()].some(o => o.alive && near(o)) || sim.zombies.some(near)) say(sim, p, 'Someone is in the gap');
          else if (sim.st.holed(a.cell!) && pay([p.inv], WALL_COST)) { sim.st.mend(a.cell!); nailed(); }
          break;
        }
        case 'bar': case 'unbar': {
          const g = sim.floors.bars.get(a.cell!); if (!g) break; const l = g.s.bars[+g.top], up = l.some(c => sim.st.plan.get(c)!.some(b => b.alive));
          if (a.kind === 'unbar') { if (up) { let whole = true; for (const c of l) for (const b of sim.st.plan.get(c)!) { if (!b.alive || b.hp < b.maxHp * 0.7) whole = false; sim.st.breakBlock(b, 0, 0, true); } give([makeItem('plank', whole ? 3 : 1)]); nailed(); } break; }
          if (inGap(sim, g.s, l)) say(sim, p, 'Someone is in the way');
          else if (pay([p.inv], up ? WALL_COST : BAR_COST)) { for (const c of l) sim.st.mend(c); nailed(); } break;
        }
        case 'steps': {
          const g = sim.floors.bars.get(a.cell!); if (!g?.s.gone) break;
          if (!sim.floors.mendable(g.s)) say(sim, p, 'There is no floor left up there for them to reach'); else if (sim.floors.crowded(g.s)) say(sim, p, 'Someone is in the way');
          else if (pay([p.inv], STAIR_COST)) { sim.floors.mend(g.s); nailed(); } break;
        }
        case 'fix': if (a.u!.alive && a.u!.wear && consume(p.inv, BUILDS[a.u!.kind].fix)) { sim.builds.repair(a.u!); nailed(); } break;
        case 'surgery': operate(sim, p, q!, a.u!); break;
        case 'lie': decide(sim, () => lieDown(sim, p, a.u!)); break; // the server puts you to sleep
        case 'pickup': if (a.u!.alive && !sleeperIn(sim, a.u!.id)) { sim.builds.remove(a.u!); if (a.u!.wear < 2) give([makeItem(a.u!.kind), ...a.u!.fuel >= POWER.can ? [makeItem('fuel', Math.floor(a.u!.fuel / POWER.can))] : []]); else say(sim, p, 'Too battered to use again'); snd(sim, p, 'loot'); } break;
        case 'crank': sim.builds.switch(a.u!, true); break;
        case 'refuel': if (a.u!.alive && consume(p.inv, 'fuel')) sim.builds.refuel(a.u!); break;
        case 'siphon': { const k = sim.tanks[a.tank!]; if (k?.left) { k.left--; sim.tapped.add(k.id); give([makeItem('fuel')]); say(sim, p, k.left ? 'Got a can of fuel. There is more in there' : 'Got a can of fuel. That was the last of it'); sim.noise(p.x, p.z, 6); } break; }
        case 'boot': { const c = sim.cars[sim.tanks[a.tank!]?.ref], b = c && !sim.garage.gone(c) && sim.garage.trunk(c); if (!b || b.gone) break; b.searched = true; sim.touched.add(b.id); p.open = b.id; break; }
        case 'car': { const c = sim.cars[sim.tanks[a.tank!]?.ref], j = a.note as CarJob; if (!c || sim.garage.side(c, p.x, p.z) > 2) break; const no = sim.garage.no(p, c, j, a.at![0]); if (no) say(sim, p, no); else sim.garage.done(p, c, j, a.at![0], give); break; }
        case 'salvage': {
          const o = a.box ? null : sim.props.find(k => k.id === a.prop), bill = a.box ? strippable(a.box) : o && FROM_PROPS[o.kind]; if (!bill) break;
          const at = a.box ?? o!.body.translation(), x = at.x, z = at.z; if (Math.hypot(x - p.x, z - p.z) > 2.5) break;
          if (a.box) sim.removeContainer(a.box); else sim.removeProp(o!);
          give(billItems(bill)); sim.emit({ t: 'break', x, y: 0.4, z, mat: bill.plank ? 'wood' : bill.scrap ? 'metal' : 'fabric', size: 0.8 }); sim.noise(x, z, 12); break;
        }
        case 'place': {
          const [uid, x, z, turn] = a.at!, k = p.inv.find(i => i.uid === uid); if (!k || !isPlaceable(k.id)) break;
          const no = whyNot(sim, p, k.id, x, z, turn), tie = k.id === 'rope' ? sim.floors.ledge(p.x, p.z, x - p.x, z - p.z) : null; if (no) { say(sim, p, no); break; }
          if (--k.n <= 0) p.inv.splice(p.inv.indexOf(k), 1);
          if (k.id === 'benchkit' || isStore(k.id)) { // furniture that holds things is a container, not a defence
            const f = footprint(k.id, x, z, turn), c = sim.addContainer(k.id === 'benchkit' ? 'bench' : k.id as StoreKind, f.x, f.z, turn ? Math.PI / 2 : 0, []); c.searched = true; sim.emit({ t: 'container', c });
            if (k.id === 'benchkit') say(sim, p, 'This is your base now. Defences can go up around it');
          } else if (tie) sim.builds.add('rope', cellX(tie.c), cellZ(tie.c), tie.turn);
          else sim.builds.add(k.id as BuildKind, x, z, turn);
          nailed(); break;
        }
        case 'loot': a.box!.searched = true; sim.touched.add(a.box!.id); if (sim.auth) sim.atlas.searched(a.box!.id); p.open = a.box!.id; break;
        case 'revive': q!.down = q!.helped = 0; q!.hp = 35; for (const w of WOUNDS) q![w] = Math.min(q![w], INJURY.broken - 1); sim.emit({ t: 'up', p: q!.id, by: p.id }); break;
        case 'radio': if (lost(sim).length || readyEnding(sim)) startCall(sim, a.r!); else if (sim.missions.onAir() === 'quiet' && sim.quests.onAir(a.r!)) sim.quests.listen(a.r!); else sim.missions.listen(a.r!, p); break;
        case 'site': sim.quests.act(p, +a.note!); break;
        case 'task': sim.missions.act(p, a.note!); break;
        case 'read': markRead(sim, a.note!, p.id); break;
      } });
      if (a.kind === 'repack' && nextRound(p.inv)) p.action = { kind: 'repack', t: 0, dur: UPKEEP.round }; // on to the next round
    }
  }
  // Magazines dropped in a hurry are picked up by walking over them.
  if (sim.auth) decide(sim, () => { for (let i = sim.ground.length - 1; i >= 0; i--) {
    const m = sim.ground[i];
    if (m.auto === 0 && Math.hypot(m.x - p.x, m.z - p.z) < 0.7 && carry(p, m.item)) { say(sim, p, `Recovered magazine (${m.item.rounds} rounds)`); snd(sim, p, 'click'); sim.ground.splice(i, 1); }
  } });
  p.last = { ...inp };
}
