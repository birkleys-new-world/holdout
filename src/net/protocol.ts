// What travels between the server and the browsers. Lobby talk and input are JSON text; snapshots are binary with a JSON tail for rare changes.
import { isMark, type AtlasWire } from '../sim/atlas.ts';
import type { MissionWire } from '../sim/missions.ts';
import type { GoreWire } from '../sim/gore.ts';
import { SIDES, type QuestWire } from '../sim/quests.ts';
import { RECIPES, type WireBuilt } from '../sim/builds.ts';
import type { Kit } from '../sim/base.ts';
import { weapon, type AttId, type GunId, type ZType } from '../sim/config.ts';
import { WOUNDS } from '../sim/injuries.ts';
import { isJob, type WireCar } from '../sim/cars.ts';
import { isAtt, type Gun, type Item, type ItemId } from '../sim/items.ts';
import { emptyInput, type Cmd, type Player, type PlayerInput, type ReloadStep } from '../sim/player.ts';
import type { PingKind, Sim } from '../sim/sim.ts';
import type { Look } from '../sim/cosmetics.ts';

export const PROTOCOL = 39;      // raise when the format changes, so an old tab is told to reload
export const MAX_PLAYERS = 4;
export const SNAP_EVERY = 3;    // ticks between snapshots: 20 a second
export const NEAR = 62;         // zombies and props further than this from a player are not sent

// --- lobby ---
/** look: what they wear at camp and in the game. rdy: readied up in the camp lobby. */
export interface SeatInfo { id: number; name: string; host: boolean; here: boolean; look: Look; rdy: boolean }
/** Same-wifi play as the host's lobby shows it. urls: what friends type. note: no private address, or none would open. */
export interface LanState { on: boolean; urls: string[]; note: '' | 'none' | 'failed' }
export type ToServer =
  | { t: 'lan'; on: boolean }
  | { t: 'hello'; v: number; code: string; host?: string; token: string; name: string; look?: unknown; /** says which snapshots arrived */ acks?: 1 } | { t: 'name'; name: string }
  | { t: 'look'; look: unknown } | { t: 'rdy'; on: boolean; seed?: number }
  | { t: 'start'; seed: number } | { t: 'ready' } | { t: 'skip' } | { t: 'in'; i: WireInput[]; w: number; /** newest snapshot received */ k?: number } | { t: 'ack'; k: number };
export type ToClient =
  | { t: 'no'; why: string } | { t: 'lobby'; you: number; host: boolean; seats: SeatInfo[]; playing: boolean; link: string; go: number; /** to the host only */ lan?: LanState }
  | { t: 'start'; seed: number; you: number; run: number; fresh?: boolean } | { t: 'skip'; n: number; of: number; go: boolean } | ({ t: 'full' } & Full);

// --- input ---
const FLAGS = ['fire', 'ads', 'sprint', 'crouch', 'reload', 'check', 'mode', 'shove', 'nade', 'light', 'use', 'bandage', 'vault', 'prone', 'slow', 'lure'] as const;
const LEAN_L = 1 << 16, LEAN_R = 1 << 17;
/** number, flags, mx, mz, ax, ay, az, slot, tick shown on screen, commands */
export type WireInput = [number, number, number, number, number, number, number, number, number, Cmd[]?];
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export function packInput(i: PlayerInput, n: number, shown: number): WireInput {
  let f = 0; FLAGS.forEach((k, b) => { if (i[k]) f |= 1 << b; });
  if (i.lean < -0.5) f |= LEAN_L; if (i.lean > 0.5) f |= LEAN_R;
  const w: WireInput = [n, f, r3(i.mx), r3(i.mz), r3(i.ax), r3(i.ay), r3(i.az), i.slot, Math.round(shown)];
  if (i.cmds?.length) w.push(i.cmds);
  return w;
}
const num = (v: unknown, lim: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0;
/** Also used by the client on its own input, so both sides work from the same rounded numbers. Trusts nothing. */
export function unpackInput(w: WireInput, dev: boolean): PlayerInput | null {
  if (!Array.isArray(w)) return null;
  const i = emptyInput(), f = num(w[1], 1 << 20) | 0;
  FLAGS.forEach((k, b) => { i[k] = !!(f & (1 << b)); });
  i.lean = (f & LEAN_R ? 1 : 0) - (f & LEAN_L ? 1 : 0);
  i.mx = num(w[2], 1); i.mz = num(w[3], 1); const l = Math.hypot(i.mx, i.mz); if (l > 1.001) { i.mx /= l; i.mz /= l; }
  i.ax = num(w[4], 1e5); i.ay = num(w[5], 100); i.az = num(w[6], 1e5); i.slot = num(w[7], 3) | 0; i.n = num(w[0], 1e9) | 0;
  if (Array.isArray(w[9])) { const c = w[9].slice(0, 12).filter(x => validCmd(x, dev)); if (c.length) i.cmds = c; }
  return i;
}
function validCmd(c: any, dev: boolean): boolean {
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  switch (c?.c) {
    case 'take': case 'put': case 'drop': case 'use': return n(c.uid);
    case 'car': return isJob(c.job) && (c.n === 0 || c.n === 1 || c.n === 2 || c.n === 3);
    case 'craft': return RECIPES.some(r => r.id === c.id);
    case 'quest': return SIDES.includes(c.id) && typeof c.on === 'boolean';
    case 'place': return n(c.uid) && n(c.x) && n(c.z);
    case 'kit': return (c.n === 0 || c.n === 1 || c.n === 2) && (c.op === 'save' || c.op === 'wear' || c.op === 'clear') && (c.name === undefined || (typeof c.name === 'string' && c.name.length <= 24));
    case 'stashAll': case 'takeAll': case 'close': case 'repack': case 'molotov': return true;
    case 'stowGun': case 'dropGun': case 'clean': return c.slot === 0 || c.slot === 1 || c.slot === 2;
    case 'strip': return (c.slot === 0 || c.slot === 1 || c.slot === 2) && isAtt(c.a);
    case 'takeOff': return c.what === 'vest' || c.what === 'pack' || c.what === 'melee';
    case 'ping': return n(c.x) && n(c.z) && ['go', 'danger', 'loot'].includes(c.kind as PingKind);
    case 'mark': return n(c.id) && n(c.x) && n(c.z) && Math.abs(c.x) < 1e6 && Math.abs(c.z) < 1e6 && isMark(c.kind) && typeof c.name === 'string' && c.name.length < 60;
    case 'unmark': return n(c.id);
    case 'cross': return n(c.b) && typeof c.on === 'boolean';
    case 'dev': return dev && typeof c.op === 'string';
    case 'pick': return typeof c.id === 'string' && c.id.length < 40 && n(c.k);
  }
  return false;
}

// --- bytes ---
export class Writer {
  private b = new Uint8Array(4096); private v = new DataView(this.b.buffer); private at = 0;
  private room(n: number) { if (this.at + n <= this.b.length) return; const b = new Uint8Array(Math.max(this.b.length * 2, this.at + n)); b.set(this.b); this.b = b; this.v = new DataView(b.buffer); }
  u8(x: number) { this.room(1); this.v.setUint8(this.at, x); this.at += 1; }
  i8(x: number) { this.room(1); this.v.setInt8(this.at, x); this.at += 1; }
  u16(x: number) { this.room(2); this.v.setUint16(this.at, x); this.at += 2; }
  i16(x: number) { this.room(2); this.v.setInt16(this.at, Math.max(-32768, Math.min(32767, Math.round(x)))); this.at += 2; }
  u32(x: number) { this.room(4); this.v.setUint32(this.at, x); this.at += 4; }
  f32(x: number) { this.room(4); this.v.setFloat32(this.at, x); this.at += 4; }
  f64(x: number) { this.room(8); this.v.setFloat64(this.at, x); this.at += 8; }
  /** 0..1 in one byte. */
  unit(x: number) { this.u8(Math.round(Math.max(0, Math.min(1, x)) * 255)); }
  text(s: string) { const t = new TextEncoder().encode(s); this.u32(t.length); this.room(t.length); this.b.set(t, this.at); this.at += t.length; }
  done() { const o = this.b.slice(0, this.at); this.at = 0; return o; }
}
export class Reader {
  private v: DataView; private b: Uint8Array; private at = 0;
  constructor(b: Uint8Array) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  u8() { return this.v.getUint8(this.at++); }
  i8() { return this.v.getInt8(this.at++); }
  u16() { this.at += 2; return this.v.getUint16(this.at - 2); }
  i16() { this.at += 2; return this.v.getInt16(this.at - 2); }
  u32() { this.at += 4; return this.v.getUint32(this.at - 4); }
  f32() { this.at += 4; return this.v.getFloat32(this.at - 4); }
  f64() { this.at += 8; return this.v.getFloat64(this.at - 8); }
  unit() { return this.u8() / 255; }
  text() { const n = this.u32(); this.at += n; return new TextDecoder().decode(this.b.subarray(this.at - n, this.at)); }
}

// --- players ---
/** Your own player, exact, so that prediction and server agree to the last bit. */
export const ME_NUM = ['x', 'z', 'vx', 'vz', 'yaw', 'aimYaw', 'gunYaw', 'gunPitch', 'hp', 'stamina', 'bleed', 'pain', 'crouch', 'ads', 'ready', 'blocked', 'phase', 'speed', 'useT', 'reloadT', 'cur', 'cool', 'pump', 'swap', 'nextGun',
  'recoilYaw', 'recoilPitch', 'bloom', 'spread', 'kick', 'checkT', 'known', 'shoveT', 'throwT', 'stepDist', 'aimDist', 'grabbed', 'open', 'down', 'downs', 'helped', 'air', 'kills', 'lean', 'prone', 'yawVel', 'steady', 'stumble', 'fallen', 'detect', 'canTD', 'tdT', 'tdZ', 'tdK', ...WOUNDS, 'numb', 'dope', 'mend', 'fire', 'carry', 'high', 'highV', 'rope', 'car', 'seat', 'haul', 'tired', 'rested', 'sleep', 'groggy'] as const;
/** Teammates: only what it takes to draw them. The last three are the progress of a reload, an action and a climb. */
export const MATE_NUM = ['x', 'z', 'vx', 'vz', 'yaw', 'gunYaw', 'gunPitch', 'crouch', 'ads', 'ready', 'blocked', 'phase', 'speed', 'swap', 'kick', 'pump', 'shoveT', 'throwT', 'checkT', 'hp', 'down', 'air', 'lean', 'prone', 'stumble', 'fallen', 'bleed', ...WOUNDS, 'numb', 'fire', 'high', 'rope', 'sleep', 'tdT', 'tdZ', 'tdK'] as const;
export const MATE_ALL = MATE_NUM.length + 3;

type WireAction = { kind: string; note?: string; t: number; dur: number; w?: number; d?: number; box?: number; who?: number; r?: number; prop?: number; cell?: number; u?: number; tank?: number; at?: [number, number, number, number] };
export interface Busy { a?: WireAction; c?: Player['climb']; r?: Player['reload'] }
export function packBusy(p: Player): Busy | undefined {
  const o: Busy = {};
  if (p.action) { const a = p.action; o.a = { kind: a.kind, note: a.note, t: a.t, dur: a.dur, w: a.w?.id, d: a.d?.id, box: a.box?.id, who: a.who?.id, r: a.r?.id, prop: a.prop, cell: a.cell, u: a.u?.id, tank: a.tank, at: a.at }; }
  if (p.climb) o.c = p.climb; if (p.reload) o.r = p.reload;
  return o.a || o.c || o.r ? o : undefined;
}
export function unpackBusy(sim: Sim, p: Player, o: Busy | undefined) {
  const a = o?.a;
  p.action = a ? { kind: a.kind as any, note: typeof a.note === 'string' ? a.note : undefined, t: a.t, dur: a.dur, w: sim.st.windows[a.w ?? -1], d: sim.st.doors[a.d ?? -1], box: sim.containers[a.box ?? -1], who: sim.players.get(a.who ?? -1), r: sim.radios[a.r ?? -1], prop: a.prop, cell: a.cell, u: sim.builds.list.get(a.u ?? -1), tank: a.tank, at: a.at } : null;
  p.climb = o?.c ? { ...o.c } : null;
  p.reload = o?.r ? { steps: o.r.steps.map(s => ({ ...s })), i: o.r.i, t: o.r.t } : null;
}
/** id, rounds in it, one in the chamber, fire mode, attachments, suppressor life, bigger magazine, dirt, jam */
export type WireGun = [GunId, number | null, 0 | 1, number, AttId[], number, 0 | 1, number, number];
const packGun = (g: Gun): WireGun => [g.def.id, g.mag, g.chamber ? 1 : 0, g.mode, g.att, g.can, g.big ? 1 : 0, g.dirt, g.jam];
const unpackGun = (g: WireGun): Gun => ({ def: weapon(g[0]), mag: g[1], chamber: !!g[2], mode: g[3], att: [...g[4]], can: g[5], big: !!g[6], dirt: g[7], jam: g[8] });
export interface WireItem { u: number; id: ItemId; n: number; r?: number; d?: number; g?: WireGun; /** a flat key's door, and its tag */ o?: number; t?: string }
export const packItem = (i: Item): WireItem => ({ u: i.uid, id: i.id, n: i.n, r: i.rounds, d: i.dura === undefined ? undefined : Math.round(i.dura * 100) / 100, g: i.gun && packGun(i.gun), o: i.door, t: i.tag });
export const unpackItem = (w: WireItem): Item => { const i: Item = { uid: w.u, id: w.id, n: w.n }; if (w.r !== undefined) i.rounds = w.r; if (w.d !== undefined) i.dura = w.d; if (w.g) i.gun = unpackGun(w.g); if (w.o !== undefined) i.door = w.o; if (w.t !== undefined) i.tag = w.t; return i; };
export interface Gear { i: WireItem[]; g: (WireGun | null)[]; /** loadouts */ k?: (Kit | null)[]; p?: WireItem; v?: WireItem; /** melee */ m?: WireItem }
export const packGear = (p: Player): Gear => ({ k: p.kits, i: p.inv.map(packItem), g: p.guns.map(g => g && packGun(g)), p: p.pack ? packItem(p.pack) : undefined, v: p.vest ? packItem(p.vest) : undefined, m: p.melee ? packItem(p.melee) : undefined });
export function unpackGear(p: Player, g: Gear) { p.kits = g.k ?? [null, null, null]; p.inv = g.i.map(unpackItem); p.guns = g.g.map(x => x && unpackGun(x)); p.pack = g.p ? unpackItem(g.p) : null; p.vest = g.v ? unpackItem(g.v) : null; p.melee = g.m ? unpackItem(g.m) : null; }

/** What everyone may know about a player, sent when it changes. */
export interface Public { name: string; alive: boolean; light: boolean; away: boolean; helped: boolean; kills: number; /** who they hold on to */ carry: number; /** the body they drag */ haul: number; /** the car they are in, and the seat */ car: number; seat: number; gun: WireGun | null; pack?: ItemId; vest?: ItemId; re?: { steps: ReloadStep[]; i: number }; act?: [string, number]; climb?: number }
export const packPublic = (p: Player): Public => ({
  name: p.name, alive: p.alive, light: p.light, away: p.away, helped: p.helped > 0, kills: p.kills, carry: p.carry, haul: p.haul, car: p.car, seat: p.seat, gun: p.guns[p.cur] ? packGun(p.guns[p.cur]!) : null, pack: p.pack?.id, vest: p.vest?.id,
  re: p.reload ? { steps: p.reload.steps, i: p.reload.i } : undefined, act: p.action ? [p.action.kind, p.action.dur] : undefined, climb: p.climb?.dur,
});
export function unpackPublic(p: Player, o: Public) {
  p.name = o.name; p.alive = o.alive; p.light = o.light; p.away = o.away; p.helped = o.helped ? 1 : 0; p.kills = o.kills; p.carry = o.carry; p.haul = o.haul; if (o.car < 0 && p.car >= 0) p.col.setEnabled(true); p.car = o.car; p.seat = o.seat;
  p.guns = [null, null, null]; p.cur = 0; if (o.gun) p.guns[0] = unpackGun(o.gun);
  const worn = (id?: ItemId): Item | null => id ? { uid: 0, id, n: 1, dura: 1 } : null; p.pack = worn(o.pack); p.vest = worn(o.vest);
  p.reload = o.re ? { steps: o.re.steps, i: o.re.i, t: p.reload?.t ?? 0 } : null;
  p.action = o.act ? { kind: o.act[0] as any, dur: o.act[1], t: p.action?.t ?? 0 } : null;
  p.climb = o.climb ? { t: p.climb?.t ?? 0, dur: o.climb, x0: 0, z0: 0, x1: 0, z1: 0 } : null;
}

// --- zombies ---
export interface ZState { id: number; type: ZType; crawl: boolean; climbing: boolean; burning: boolean; x: number; z: number; high: number; yaw: number; phase: number; gait: number; raise: number; attackT: number; held: number; heldK: number; stagger: number; flinch: number; fdx: number; fdz: number; twist: number; mask: number; climb: number; hp: number }
const TYPES: ZType[] = ['walker', 'runner', 'brute', 'screamer', 'crawler', 'armored', 'butcher'], TAU = Math.PI * 2;
export function writeZombie(w: Writer, z: Sim['zombies'][number], full: number) {
  w.u32(z.id); w.u8(TYPES.indexOf(z.type) | (z.crawl ? 8 : 0) | (z.climb ? 16 : 0) | (z.fire > 0 ? 32 : 0) | (z.held ? 64 : 0) | (z.held && z.heldK >= 2 ? 128 : 0)); w.f32(z.x); w.f32(z.z); w.u8(Math.min(255, Math.round(z.high * 32))); w.i16(z.yaw * 10000); w.unit(((z.phase % TAU) + TAU) % TAU / TAU);
  w.unit(z.gait / 2); w.unit(z.raise); w.unit((z.held || z.attackT) / 2); /* held: the takedown's progress goes where the swing's would */ w.unit(z.staggerAmt); w.unit(z.flinchAmt); w.i8(Math.round(z.fdx * 100)); w.i8(Math.round(z.fdz * 100)); w.i8(Math.round(z.twist * 60)); w.u16(z.mask); w.unit(z.climb?.t ?? 0); w.unit(z.hp / full);
}
export function readZombie(r: Reader): ZState {
  const id = r.u32(), f = r.u8();
  const o = { id, type: TYPES[f & 7], crawl: !!(f & 8), climbing: !!(f & 16), burning: !!(f & 32), x: r.f32(), z: r.f32(), high: r.u8() / 32, yaw: r.i16() / 10000, phase: r.unit() * TAU, gait: r.unit() * 2, raise: r.unit(), attackT: r.unit() * 2, stagger: r.unit(), flinch: r.unit(),
    fdx: r.i8() / 100, fdz: r.i8() / 100, twist: r.i8() / 60, mask: r.u16(), climb: r.unit(), hp: r.unit(), held: 0, heldK: f & 128 ? 2 : 0 };
  if (f & 64) { o.held = Math.max(0.001, o.attackT); o.attackT = 0; }
  return o;
}

// --- the rest of the world ---
export type WireDoor = [id: number, target: number, braces: number, /** plus twice the state of the lock */ alive: number, wear: number, plates: number];
export type WireWindow = [id: number, glass: 0 | 1, ...boards: (0 | [y: number, tilt: number, wear: number, metal: number])[]];
export interface WireBox { id: number; /** 2: broken up */ s: 0 | 1 | 2; i?: WireItem[]; /** only for boxes added after the world was made */ n?: [kind: string, x: number, z: number, yaw: number] }
export type WireGround = [id: number, item: WireItem, x: number, z: number, yaw: number];
export type WireProp = [id: number, kind: string, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number];
/** The clock and other things there is one of. */
export interface Head { /** how fast the clock runs while people sleep */ rate: number; day: number; night: boolean; T: number; kills: number; dev: Sim['dev']; over: boolean; drop: Sim['drop']; mark: Sim['dropMark']; alarm: number[]; /** cars and pumps that were siphoned, and what is left */ tanks: [id: number, left: number][]; /** cars and pumps blown up, and those about to be */ blown: number[]; hot: number[]; call: Sim['call'] }
export interface Tail {
  /** animals near this player, when they changed */ an?: import('../sim/wildlife.ts').WireAnimal[];
  /** dogs near this player, and the one at home or on the rope, when they changed */ dg?: import('../sim/dog.ts').WireDog[];
  ev?: [tick: number, e: any][]; bh?: [id: number, hp: number][]; d?: WireDoor[]; w?: WireWindow[]; b?: WireBox[]; /** cars that changed */ c?: WireCar[]; g?: WireGround[]; gx?: number[]; p?: WireProp[]; px?: number[]; u?: WireBuilt[]; /** fire: cell, kind, cell, kind... */ f?: number[]; /** squares of upstairs floor that came down (floors.ts) */ l?: number[]; /** stairs broken or rebuilt */ st?: number[];
  /** bodies and blood that changed (gore.ts) */ go?: GoreWire;
  h?: Head; pub?: Record<number, Public>; gone?: number[]; gear?: Gear; busy?: Busy;
  /** Map tiles the server built since the last snapshot, in order: [i, j, containers before it]. Built before anything else in the tail. */
  t?: [i: number, j: number, c: number][];
  /** the squad's map, whole, when it changed */ m?: AtlasWire; /** the mission, the same way */ mi?: MissionWire; /** the side quests, the same way */ qs?: QuestWire; /** plants that were flattened, cut or burnt: cell, state... */ pl?: number[];
}
export interface Full { dg: import('../sim/dog.ts').WireDog[]; tick: number; check: number; broken: number[]; hurt: [number, number][]; d: WireDoor[]; w: WireWindow[]; b: WireBox[]; c: WireCar[]; g: WireGround[]; u: WireBuilt[]; f: number[]; pl: number[]; l: number[]; st: number[]; /** barricades standing: their cells */ up: number[]; ash: number[]; fog: [i: number, j: number, seen: string][]; known: number[]; m: AtlasWire; mi: MissionWire; qs: QuestWire; h: Head; pub: Record<number, Public>; /** footprints and blood already there (tracks.ts) */ tk: number[]; /** bodies and blood stains */ go: GoreWire; tiles?: [i: number, j: number, c: number][]; story?: { read: string[]; flags: Record<string, number>; ended: string } }

/** Fingerprint of a generated world (every tile built so far), to be sure both sides built the same one. */
export function fingerprint(sim: Sim) {
  let h = 2166136261; const add = (v: number) => { h = Math.imul(h ^ (Math.round(v * 8) | 0), 16777619); };
  for (const b of sim.st.blocks) { add(b.cell); add(b.row); } for (const d of sim.st.doors) add(d.cells[0]); for (const w of sim.st.windows) add(w.cells[0]);
  for (const c of sim.containers) if (sim.worldBox(c.id)) { add(c.x); add(c.z); } // map-made ones only: those dropped in play come later for (const t of sim.map.trees) { add(t.x); add(t.z); } for (const r of sim.radios) { add(r.x); add(r.z); }
  return h >>> 0;
}
export const cleanName = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16) || 'Survivor';
/** Events and other JSON don't need 17 digits. */
export const brief = (o: unknown) => JSON.stringify(o, (_, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
