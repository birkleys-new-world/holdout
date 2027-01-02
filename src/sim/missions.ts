// SWITCHED OFF (MISSION.on below): radios offer none of these and nothing is owed at nightfall. Rescue calls, the story and the side stories don't go through here.
// Missions. A radio nobody needs for a rescue can pick up one every couple of days: go there, do it before the deadline, get paid.
// Failing costs you the reward; the hard ones, and all of them later on, also make the next night worse.
// Everything about a kind of mission is its entry in MISSIONS: a new one is a new entry, plus whatever it does in update().
// One at a time, shared by the squad and decided by the auth copy; clients get the whole of it whenever `ver` changes.
import { cluttered } from './furniture.ts';
import type { Car } from './cars.ts';
import { CYCLE, ZOMBIES, type GunId, type ZType } from './config.ts';
import { gunItem, ITEMS, makeGun, makeItem, stash, type ContainerKind, type Item, type ItemId } from './items.ts';
import { flat, level } from './levels.ts';
import type { Player } from './player.ts';
import type { Radio } from './rescue.ts';
import { Rng } from './rng.ts';
import { intact, mount, sirens } from './sirens.ts';
import type { Sim } from './sim.ts';
import type { PoiKind } from './worldgen.ts';
import { spawnZombie, type Zombie } from './zombies.ts';

import { canShare, share } from './carry.ts';
export type MissionKind = 'strongbox' | 'haul' | 'relay' | 'nest' | 'siren' | 'butcher';
/** What the next night owes you after a failure: more of them, brutes at your walls, or the Butcher himself. */
export type Debt = 'more' | 'siege' | 'butcher';
interface Def {
  name: string; /** what the voice on the radio says */ call: string; /** what to do, on screen */ goal: string; /** on the map */ map: string; done: string; lost: string; pay: string;
  /** first day it can come up */ from: number; hard: boolean; at: PoiKind[]; /** metres from the radio */ far: [number, number]; indoors?: boolean;
  /** seconds of work, or how many to kill */ need: number; debt: Debt;
}
export const MISSIONS: Record<MissionKind, Def> = {
  strongbox: { name: 'The Strongbox', call: 'An army courier never made it through. His strongbox is still locked, and it has an alarm on it', goal: 'Break open the strongbox', map: 'Strongbox', done: 'The strongbox is open', lost: 'Someone else got to the strongbox', pay: 'weapons and ammunition',
    from: 1, hard: false, at: ['military', 'police', 'airstrip', 'radar', 'gas', 'compressor'], far: [110, 420], need: 20, debt: 'more' },
  haul: { name: 'Heavy Medicine', call: 'There is a crate of medicine out there, too heavy for a pack. Bring it back to this radio and a plane will trade you for it', goal: 'Find the medicine crate', map: 'Medicine crate', done: 'The medicine is on its way', lost: 'The medicine is lost', pay: 'a plane drops supplies',
    from: 2, hard: false, at: ['clinic', 'hospital', 'warehouse', 'airstrip', 'pier', 'fishing', 'mine', 'logging', 'store'], far: [130, 340], need: 1, debt: 'more' },
  relay: { name: 'Dead Air', call: 'Our relay is down and the pilots are flying blind. Start it up and keep them off it until we are through', goal: 'Start the relay', map: 'Radio relay', done: 'The relay is through', lost: 'The relay went quiet', pay: 'a supply plane and a paper map',
    from: 2, hard: false, at: ['weather', 'ranger', 'radar', 'cabin', 'logging', 'herders', 'hamlet', 'fishing'], far: [110, 420], need: 75, debt: 'more' },
  nest: { name: 'The Nest', call: 'They are gathering in one place, standing there in the dark, packed in. Clear it before they all wake at once', goal: 'Clear out the nest', map: 'Nest', done: 'The nest is clear', lost: 'The nest has woken', pay: 'what its victims were carrying',
    from: 3, hard: true, at: ['farm', 'hamlet', 'store', 'warehouse', 'cabin', 'mine', 'gulag', 'town'], far: [120, 440], indoors: true, need: 16, debt: 'more' },
  siren: { name: 'The Siren', call: 'An air raid siren has started by itself. Every one of them for miles is walking to it. Shut it off before night, or they walk on to you', goal: 'Shut off the siren at its control box', map: 'Siren', done: 'Silence', lost: 'The siren brought them all', pay: 'the crew’s gun locker',
    from: 3, hard: true, at: ['hamlet', 'town', 'compressor', 'gas', 'military', 'airstrip', 'radar', 'warehouse'], far: [120, 440], need: 8, debt: 'siege' },
  butcher: { name: 'The Butcher', call: 'We lost nine people to one of them. Big, fast, and it does not go down. Kill it in daylight, or it will come looking for you', goal: 'Hunt down the Butcher', map: 'The Butcher', done: 'The Butcher is dead', lost: 'The Butcher has your scent', pay: 'what it took from nine people',
    from: 4, hard: true, at: ['logging', 'farm', 'herders', 'gulag', 'camp', 'cabin', 'hamlet', 'mine'], far: [140, 460], need: 1, debt: 'butcher' },
};
export const KINDS = Object.keys(MISSIONS) as MissionKind[];
/** on: whether radios offer missions at all, and whether failing one costs anything.
 *  gap: days from taking a mission to the next one on the air. late: from this day on, every failure has a consequence. more: how much bigger the night gets.
 *  deliver: metres from the radio that count as there. laden, pair: walking speed with the crate, alone and with someone at the other end. alone: seconds the relay runs unguarded. hold: metres that count as guarding it. */
export const MISSION = { on: false, gap: 2, late: 6, more: 1.4, deliver: 16, laden: 1.95, pair: 2.75, alone: 20, hold: 14, nest: 45, siren: 70 };

export interface Mission {
  id: number; kind: MissionKind; /** where the thing is: strongbox, crate, relay, siren, the middle of the nest, the Butcher's last tracks */ x: number; z: number; yaw: number; poi: number;
  /** the radio it came from */ r: number; /** the day whose nightfall is the deadline */ due: number; /** work done, or kills */ t: number; need: number;
  /** the relay is running, the strongbox alarm has been set off */ on: boolean; /** seconds left unguarded */ alone: number;
  /** who carries the crate, and the car it is in */ by: number; car: number; /** the Butcher's health */ hp: number;
  /** a siren on a building: what you work is a box against its wall, facing out along yaw */ wall?: boolean;
}
/** What an old mission left standing: the relay, the siren's pole or box, the heap of the nest. */
export type Husk = Pick<Mission, 'id' | 'kind' | 'x' | 'z' | 'yaw' | 'wall'>;
export interface MissionWire { cur: Mission | null; offer: Mission | null; next: number; debt: Debt | null; left: Husk[] }
/** What E does for a mission here. */
export interface Task { act: 'work' | 'lift' | 'share' | 'put' | 'load' | 'unload'; x: number; z: number }

type Prize = [what: ItemId | `gun:${GunId}`, n: number];
const GOOD: Prize[] = [['medkit', 1], ['rifleMag', 2], ['smgMag', 2], ['akMag', 2], ['shells', 12], ['r308', 10], ['frag', 2], ['pills', 2], ['splint', 2], ['battery', 1], ['tire', 1], ['fuel', 2], ['plate', 3], ['molotov', 2]];
const BETTER: Prize[] = [['suppressor', 1], ['reddot', 1], ['foregrip', 1], ['gunlight', 1], ['rifleMagX', 1], ['smgMagX', 1], ['pistolMagX', 2], ['akMagX', 1], ['vest1', 1], ['pack2', 1], ['gun:revolver', 1], ['gun:dbl', 1], ['gun:shotgun', 1]];
const BEST: Prize[] = [['gun:carbine', 1], ['gun:ak', 1], ['gun:carbine', 1], ['gun:ak', 1], ['gun:rifle', 1], ['gun:lmg', 1], ['vest2', 1], ['pack3', 1]];

export class Missions {
  cur: Mission | null = null; /** heard, not taken yet */ offer: Mission | null = null; /** the first day a radio has something new */ next = 1; debt: Debt | null = null; left: Husk[] = [];
  /** Goes up with every change, so the server knows to send it. */
  ver = 0;
  private count = 0; private last: MissionKind | null = null; private solid = new Map<number, { x: number; z: number }>(); private sim: Sim; private raged = false; private spawned = 0; private warned = false;
  constructor(sim: Sim) { this.sim = sim; }
  private rng(salt = 0) { return new Rng((this.sim.seed ^ Math.imul(this.count + 1, 0x3c6ef372) ^ Math.imul(salt + 1, 0x1b873593)) >>> 0); }
  private crew() { let n = 0; for (const p of this.sim.players.values()) if (p.alive && !p.away && !this.sim.bots.has(p.id)) n++; return 1 + 0.4 * Math.max(0, n - 1); }
  private say(p: Player, text: string) { this.sim.emit({ t: 'msg', p: p.id, text }); }
  /** Does failing this one have a consequence? */
  risky(m: Mission) { return MISSIONS[m.kind].hard || m.due > MISSION.late; }

  // --- hearing about it ---
  /** What the radio would say, for its prompt. */
  onAir(): 'busy' | 'offer' | 'new' | 'quiet' { return !MISSION.on ? 'quiet' : this.cur ? 'busy' : this.offer ? 'offer' : this.sim.day >= this.next ? 'new' : 'quiet'; }
  /** Someone sat down at a radio nobody needs for a rescue: hear what is out there, and the second time take it on. */
  listen(r: Radio, p: Player) {
    const { sim } = this, s = this.onAir();
    if (s === 'busy') { const d = MISSIONS[this.cur!.kind]; sim.banner(d.name, d.call); return; }
    if (s === 'offer') { this.take(); return; }
    const m = s === 'new' ? this.find(r) : null; sim.emit({ t: 'sound', id: 'radio', x: r.x, z: r.z });
    if (!m) { this.say(p, 'Nothing but static. Try again another day'); return; }
    this.offer = m; this.ver++; const d = MISSIONS[m.kind]; sim.banner(d.name, d.call);
  }
  /** A mission and a place for it, some way off and away from anyone's base. */
  private find(r: Radio, kind?: MissionKind): Mission | null {
    const { sim } = this; this.count++; const g = this.rng(), pool = kind ? [kind] : g.shuffle(KINDS.filter(k => MISSIONS[k].from <= sim.day && k !== this.last));
    for (const k of pool) {
      const d = MISSIONS[k], P = sim.map.pois, off = (q: { x: number; z: number }) => Math.hypot(q.x - r.x, q.z - r.z);
      const near = (q: { x: number; z: number }, m: number) => [...sim.players.values()].some(p => Math.hypot(flat(p.x) - q.x, p.z - q.z) < m) || [...sim.builds.list.values()].some(b => Math.hypot(flat(b.x) - q.x, b.z - q.z) < 50) || sim.containers.some(c => c.kind === 'bench' && !c.gone /* one somebody built, not the fire station's */ && !sim.tiles.some(t => c.id >= t.c && c.id < t.c1) && Math.hypot(flat(c.x) - q.x, c.z - q.z) < 50);
      const fits = P.filter(q => q.id !== r.poi && off(q) >= d.far[0] && off(q) <= d.far[1] && !near(q, 75)), best = g.shuffle(fits.filter(q => d.at.includes(q.kind))), rest = g.shuffle(fits.filter(q => !d.at.includes(q.kind) && q.kind !== 'camp'));
      if (k === 'siren') { const m = this.mounted(g, r, q => near(q, 75)); if (m) return m; } // no building to hang it on: a pole in the open
      for (const strict of d.indoors ? [true, false] : [true]) for (const q of [...best, ...rest]) { // a nest under a roof if there is one anywhere
        const s = this.spot(g, q, !!d.indoors); if (!s || (strict && d.indoors && !sim.indoors(s.x, s.z))) continue; const need = k === 'nest' ? Math.round(Math.min(34, d.need + sim.day * 1.5) * this.crew()) : d.need;
        return { id: this.count, kind: k, x: s.x, z: s.z, yaw: g.range(0, 6.283), poi: q.id, r: r.id, due: sim.day + 1, t: 0, need, on: false, alone: 0, by: 0, car: -1, hp: ZOMBIES.butcher.hp };
      }
    }
    return null;
  }
  /** The siren on a building some way off, the best kind there is: the box you shut it off at goes against the wall. */
  private mounted(g: Rng, r: Radio, taken: (q: { x: number; z: number }) => boolean): Mission | null {
    const { sim } = this, [min, max] = MISSIONS.siren.far, off = (q: { x: number; z: number }) => Math.hypot(q.x - r.x, q.z - r.z);
    for (const s of g.shuffle(sirens(sim).filter(s => off(s) >= min - 20 && off(s) <= max + 20 && intact(sim, s) && !taken(s))).sort((a, b) => a.rank - b.rank)) {
      const at = mount(sim, s); if (!at || off(at) < min || off(at) > max) continue;
      const q = sim.map.pois.reduce((a, q) => Math.hypot(q.x - at.x, q.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? q : a); if (q.id === r.poi) continue;
      return { id: this.count, kind: 'siren', ...at, poi: q.id, r: r.id, due: sim.day + 1, t: 0, need: MISSIONS.siren.need, on: false, alone: 0, by: 0, car: -1, hp: ZOMBIES.butcher.hp, wall: true };
    }
    return null;
  }
  /** Clear ground in a place, with room to walk all round it. */
  private spot(g: Rng, q: { x: number; z: number; r: number }, indoors: boolean) {
    const { sim } = this, R = Math.min(26, Math.max(10, q.r)); let any: { x: number; z: number } | null = null;
    for (let i = 0; i < 260; i++) {
      const a = g.range(0, 6.283), d = Math.sqrt(g.next()) * R, x = Math.floor((q.x + Math.sin(a) * d) * 2) / 2 + 0.25, z = Math.floor((q.z + Math.cos(a) * d) * 2) / 2 + 0.25;
      let room = true; const w = indoors ? 2 : 3; for (let v = -w; v <= w && room; v++) for (let u = -w; u <= w && room; u++) room = sim.nav.isOpen(x + u * 0.5, z + v * 0.5); if (!room || cluttered(sim, x, z, 0.6)) continue;
      if (sim.containers.some(c => !c.gone && Math.abs(c.x - x) < 2 && Math.abs(c.z - z) < 2) || sim.cars.some(c => Math.abs(c.x - x) < 4 && Math.abs(c.z - z) < 4)) continue;
      if (indoors && [-2, 0, 2].some(u => [-2, 0, 2].some(v => sim.stream.at(x + u, z + v).props.some(o => Math.hypot(o.x - x, o.z - z) < 1.7)))) { if (sim.indoors(x, z)) any = { x, z }; continue; } // not on top of the furniture, if it can be helped
      if (sim.indoors(x, z) === indoors) return { x, z }; any ??= { x, z };
    }
    return indoors ? any : null;
  }
  /** Say yes to it: from here on it is on everyone's map, and the clock runs. */
  take() {
    const { sim } = this, m = this.offer; if (!m || this.cur) return;
    this.offer = null; this.cur = m; this.last = m.kind; m.due = sim.day + 1; this.next = sim.day + MISSION.gap; this.raged = this.warned = false; this.spawned = 0; this.ver++;
    const q = sim.map.pois[m.poi], d = MISSIONS[m.kind]; if (!q.known) { q.known = true; sim.emit({ t: 'poi', id: q.id }); }
    this.stand(); this.fill(m);
    sim.banner(d.goal, `Marked on your map. You have until nightfall tomorrow${this.risky(m) ? ', and you will pay for it if you fail' : ''}`);
  }
  /** Who is waiting there. Nobody is close enough to see them appear. */
  private fill(m: Mission) {
    const { sim } = this, g = this.rng(7), put = (n: number, r: number, type: () => ZType, inside = false) => { for (let i = 0, k = 0; i < n * 12 && k < n; i++) { const a = g.range(0, 6.283), d = Math.sqrt(g.next()) * r, x = m.x + Math.sin(a) * d, z = m.z + Math.cos(a) * d; if (d > 1 && sim.nav.isOpen(x, z) && (!inside || sim.indoors(x, z)) && !(m.wall && sim.indoors(x, z))) { sim.stream.addPop(x, z, type()); k++; } } };
    if (m.kind === 'nest') { put(Math.round(m.need * 0.65), 9, () => this.foe(g), true); put(Math.round(m.need * 0.45), 15, () => this.foe(g)); } else if (m.kind === 'siren') put(Math.round((12 + sim.day * 2) * this.crew()), 20, () => this.foe(g));
    else if (m.kind === 'butcher') { put(6, 14, () => 'walker'); sim.stream.addPop(m.x, m.z, 'butcher'); } else put(4 + sim.day, 18, () => this.foe(g));
  }
  private foe(g: Rng): ZType { const n = this.sim.day, k = g.next(), a = CYCLE.runners(n) * 0.6, b = a + CYCLE.crawlers(n), c = b + (n < 4 ? 0 : 0.08); return k < a ? 'runner' : k < b ? 'crawler' : k < c ? 'armored' : 'walker'; }

  /** The thing itself, where it blocks the way. The same in every copy. */
  private stand() {
    const { sim } = this, all: Husk[] = this.cur ? [...this.left, this.cur] : this.left;
    for (const [id, { x, z }] of this.solid) if (!all.some(h => h.id === id)) { sim.stream.take(x, z, s => s.look === 'mission' && s.ref === id); this.solid.delete(id); }
    for (const want of all) if (!this.solid.has(want.id) && (want.kind === 'strongbox' || want.kind === 'relay' || want.kind === 'siren')) { const h = want.kind === 'strongbox' ? [0.62, 0.42, 0.4] : want.kind === 'relay' ? [0.45, 0.7, 0.4] : want.wall ? [0.31, 0.8, 0.18] : [0.42, 1.2, 0.42]; sim.stream.addSolid({ x: want.x, z: want.z, yaw: want.yaw, mat: 'metal', kind: 'static', ref: want.id, look: 'mission', boxes: [[h[0], h[1], h[2], h[1]]] }); this.solid.set(want.id, { x: want.x, z: want.z }); }
  }

  // --- doing it ---
  /** Is this player hauling the crate, at either end? It takes both hands. */
  hauling(p: Player) { const m = this.cur; return !!m && m.by > 0 && m.kind === 'haul' && (m.by === p.id || p.carry === -m.by); }
  /** Has the far end, and goes where the other one leads. */
  helping(p: Player) { return p.carry < 0 && this.hauling(p); }
  /** The car with the crate in it. */
  cargo(): Car | null { return this.cur && this.cur.car >= 0 ? this.sim.cars[this.cur.car] ?? null : null; }
  /** Where the crate or whatever else it is about is now. */
  where(m: Mission) { const p = m.by ? this.sim.players.get(m.by) : null, c = m.car >= 0 ? this.sim.cars[m.car] : null; return p ? { x: p.x, z: p.z } : c ? { x: c.m?.x ?? c.x, z: c.m?.z ?? c.z } : { x: m.x, z: m.z }; }
  /** Where you have to go next. */
  goal(m: Mission) { const r = this.sim.radios[m.r]; return m.kind === 'haul' && (m.by || m.car >= 0) && r ? { x: r.x, z: r.z, name: 'Deliver the medicine' } : { ...this.where(m), name: MISSIONS[m.kind].map }; }
  private loadable(p: Player) { const G = this.sim.garage; return level(p.x) ? null : G.near(p.x, p.z, 6, c => !c.dead && G.side(c, p.x, p.z) < 1.5 && G.speed(c) < 0.5); }
  /** What E would do here, if anything. */
  task(p: Player): Task | null {
    const m = this.cur; if (!m) return null;
    if (this.helping(p)) return null; if (this.hauling(p)) { const c = this.loadable(p); return { act: c ? 'load' : 'put', x: p.x + Math.sin(p.yaw) * 0.6, z: p.z + Math.cos(p.yaw) * 0.6 }; }
    if (p.carry) return null;
    if (m.wall && (p.x - m.x) * Math.sin(m.yaw) + (p.z - m.z) * Math.cos(m.yaw) < -0.25) return null; // not from the far side of the wall
    if (m.kind === 'haul' && m.by) { const q = this.sim.players.get(m.by); return q && canShare(q, p) ? { act: 'share', x: q.x + Math.sin(q.yaw) * 0.6, z: q.z + Math.cos(q.yaw) * 0.6 } : null; }
    if (m.kind === 'nest' || m.kind === 'butcher' || m.by || (m.kind === 'relay' && m.on)) return null;
    const c = this.cargo(); if (c) { const w = this.where(m); return this.sim.garage.fault(c) && this.sim.garage.side(c, p.x, p.z) < 1.4 ? { act: 'unload', x: p.x + (w.x - p.x) * 0.3, z: p.z + (w.z - p.z) * 0.3 } : null; }
    return { act: m.kind === 'haul' ? 'lift' : 'work', x: m.x, z: m.z };
  }
  /** Seconds of holding E for each. Work goes a second at a time and what is done stays done. */
  static readonly time: Record<Task['act'], number> = { work: 1, lift: 0.9, share: 0.3, put: 0.3, load: 1.2, unload: 1.4 };
  act(p: Player, act: string) {
    const { sim } = this, m = this.cur, now = this.task(p); if (!m || !now || now.act !== act || Math.hypot(now.x - p.x, now.z - p.z) > 2.4) return; this.ver++;
    switch (act) {
      case 'lift': m.by = p.id; p.reload = null; sim.emit({ t: 'sound', id: 'loot', x: p.x, z: p.z }); this.say(p, `Take it back to the radio at ${sim.map.pois[sim.radios[m.r].poi]?.name ?? 'where you heard this'}, or put it in a car`); break;
      case 'share': share(sim, sim.players.get(m.by)!, p); break;
      case 'put': this.putDown(p); break;
      case 'load': { const c = this.loadable(p); if (c) { m.by = 0; m.car = c.id; sim.garage.changed(c); sim.emit({ t: 'sound', id: 'cardoor', x: c.x, z: c.z }); this.say(p, 'The crate is in the car. Drive it to the radio, in one piece'); } break; }
      case 'unload': m.car = -1; m.by = p.id; break;
      case 'work':
        m.t++; if (m.kind === 'strongbox') { if (!m.on) { m.on = true; sim.banner('The alarm is going', 'They all heard that. Keep at it'); } sim.emit({ t: 'break', x: m.x, y: 0.8, z: m.z, mat: 'metal', size: 0.25 }); }
        if (m.kind === 'relay') { if (m.t >= 2) { m.on = true; m.t = 0; sim.emit({ t: 'sound', id: 'genstart', x: m.x, z: m.z }); sim.banner('The relay is running', `Keep them off it for ${m.need} seconds`); } break; }
        if (m.t >= m.need) this.win(); break;
    }
  }
  private putDown(p: Player) { const m = this.cur!; const s = this.sim.openNear(p.x + Math.sin(p.yaw) * 0.7, p.z + Math.cos(p.yaw) * 0.7); m.by = 0; m.x = s.x; m.z = s.z; m.yaw = p.yaw; this.ver++; this.sim.emit({ t: 'sound', id: 'thud', x: s.x, z: s.z }); }
  /** Let go of the crate (Space). */
  release(p: Player) { if (this.hauling(p) && !this.helping(p)) this.putDown(p); }

  /** They come for the noise: up to `want` of them so far. */
  private rush(m: Mission, want: number) {
    const { sim } = this; if (this.spawned >= want || sim.zombies.length >= 150 || sim.tick % 12) return;
    const s = sim.findSpot(m.x, m.z, 28, 40); this.spawned++; if (s) spawnZombie(sim, this.foe(sim.rng), s.x, s.z, true);
  }
  update(dt: number) {
    const { sim } = this, m = this.cur; if (!m || sim.over) return; const d = MISSIONS[m.kind], P = [...sim.players.values()].filter(p => p.alive && !p.away), far = Math.min(1e9, ...P.map(p => Math.hypot(flat(p.x) - flat(m.x), p.z - m.z)));
    if (!this.warned && sim.phase === 'day' && sim.day >= m.due && sim.phaseT < 80) { this.warned = true; sim.banner(d.name, 'Last light. It has to be done before night falls'); }
    switch (m.kind) {
      case 'strongbox': // once the alarm is off they keep coming until it is open
        if (!m.on || far > 60) break; if (sim.tick % 45 === 0) { sim.noise(m.x, m.z, 60); sim.emit({ t: 'sound', id: 'alarm', x: m.x, z: m.z }); } this.rush(m, (8 + 2.5 * sim.day) * this.crew() * Math.min(1, 0.25 + m.t / m.need)); break;
      case 'relay': {
        if (!m.on) break; const near = P.some(p => !p.down && Math.hypot(p.x - m.x, p.z - m.z) < MISSION.hold), was = Math.floor(m.t), alone = m.alone > 0;
        if (near) { m.t += dt; m.alone = 0; } else if ((m.alone += dt) > MISSION.alone) { this.fail(); return; }
        if (Math.floor(m.t) !== was || alone !== m.alone > 0) this.ver++;
        if (sim.tick % 120 === 0) { sim.noise(m.x, m.z, 70); sim.emit({ t: 'sound', id: 'radio', x: m.x, z: m.z }); }
        this.rush(m, (11 + 3 * sim.day) * this.crew() * Math.min(1, m.t / (m.need * 0.85))); if (m.t >= m.need) this.win(); break;
      }
      case 'haul': {
        const p = m.by ? sim.players.get(m.by) : null, c = this.cargo();
        if (m.by && (!p || !p.alive || p.down || p.away || p.car >= 0 || p.fallen > 0 || p.rope || p.carry < 0)) { if (p) this.putDown(p); else { m.by = 0; this.ver++; } }
        if (c && (sim.garage.gone(c) || c.dead)) { this.fail(); return; }
        const r = sim.radios[m.r], w = this.where(m); if ((m.by || m.car >= 0) && Math.hypot(flat(w.x) - r.x, w.z - r.z) < MISSION.deliver && (!c || sim.garage.speed(c) < 2)) this.win(); break;
      }
      case 'nest': // enough of them, always: any that wandered off are made up for by others waking
        if (far < 40 && sim.tick % 90 === 0 && this.about(m) < Math.min(6, m.need - m.t)) { const s = sim.findSpot(m.x, m.z, 16, 34); if (s) { const z = spawnZombie(sim, this.foe(sim.rng), s.x, s.z, false); z.hx = m.x; z.hz = m.z; z.ht = 12; z.alert = 12; } } break;
      case 'siren':
        if (sim.tick % 330 === 0) sim.emit({ t: 'sound', id: 'wail', x: m.x, z: m.z }); if (far < 90 && sim.tick % 120 === 0) sim.noise(m.x, m.z, MISSION.siren);
        if (far < 55 && sim.tick % 420 === 0 && sim.zombies.length < 60) { const s = sim.findSpot(m.x, m.z, 32, 44); if (s) { const z = spawnZombie(sim, this.foe(sim.rng), s.x, s.z, false); z.hx = m.x; z.hz = m.z; z.ht = 30; z.alert = 30; } } break;
      case 'butcher': this.stalk(m, far); break;
    }
  }
  private about(m: Mission) { let n = 0; for (const z of this.sim.zombies) if (Math.hypot(z.x - m.x, z.z - m.z) < MISSION.nest) n++; return n; }
  /** Keep track of the one you hunt. Hurt badly enough, it loses its temper. */
  private stalk(m: Mission, far: number) {
    const { sim } = this; if (sim.tick % 20) return; const z = sim.zombies.find(z => z.type === 'butcher');
    if (z) {
      m.hp = z.hp; if (Math.hypot(flat(z.x) - m.x, z.z - m.z) > 40) { m.x = flat(z.x); m.z = z.z; this.ver++; }
      if (!this.raged && z.hp < ZOMBIES.butcher.hp * 0.5) { this.raged = true; z.rage = 14; sim.emit({ t: 'sound', id: 'butcher', x: z.x, z: z.z }); sim.noise(z.x, z.z, 45); } else if (z.aware && sim.tick % 540 === 0) sim.emit({ t: 'sound', id: 'butcher', x: z.x, z: z.z });
    } else if (far < 70 && ![...sim.stream.chunks.values()].some(c => c.pop.some(p => p.type === 'butcher'))) { const s = sim.findSpot(m.x, m.z, 0, 20) ?? sim.openNear(m.x, m.z); if (sim.nearestPlayer(s.x, s.z).d > 14) spawnZombie(sim, 'butcher', s.x, s.z, false).hp = m.hp; }
  }
  /** Something died. */
  killed(z: Zombie) {
    const m = this.cur; if (!m) return;
    if (m.kind === 'butcher' && z.type === 'butcher') { m.x = z.x; m.z = z.z; this.win(); }
    else if (m.kind === 'nest' && Math.hypot(flat(z.x) - m.x, z.z - m.z) < MISSION.nest) { m.t++; this.ver++; if (m.t >= m.need) this.win(); }
  }

  // --- how it ends ---
  loot(m: Mission) {
    const g = this.rng(23), hard = MISSIONS[m.kind].hard, out: Item[] = [], take = (l: Prize[], n: number) => { for (const [what, k] of g.shuffle(l.slice()).slice(0, n)) {
      if (!what.startsWith('gun:')) { const id = what as ItemId; if (ITEMS[id].stack > 1) stash(out, makeItem(id, k)); else for (let i = 0; i < k; i++) stash(out, makeItem(id)); continue; }
      const gun = makeGun(what.slice(4) as GunId), am = gun.def.ammo; stash(out, gunItem(gun)); if (ITEMS[am].mag) for (let i = 0; i < 2; i++) stash(out, makeItem(am)); else stash(out, makeItem(am, 10));
    } };
    if (m.kind === 'haul') { stash(out, makeItem('medkit', 1)); stash(out, makeItem('pills', 2)); }
    take(GOOD, 4); take(BETTER, hard || g.next() < 0.65 ? 1 : 2); if (hard || g.next() < 0.2) take(BEST, 1); return out;
  }
  /** It is over, but what it was about doesn't vanish into thin air. */
  private close(m: Mission, won: boolean) { this.cur = null; if (m.kind === 'relay' || m.kind === 'siren' || m.kind === 'nest' || (m.kind === 'strongbox' && !won)) this.left.push({ id: m.id, kind: m.kind, x: m.x, z: m.z, yaw: m.yaw, wall: m.wall }); this.stand(); }
  private win() {
    const { sim } = this, m = this.cur!, d = MISSIONS[m.kind], loot = this.loot(m); this.close(m, true); this.ver++;
    const box = (kind: ContainerKind, x: number, z: number) => { const c = sim.addContainer(kind, x, z, m.yaw, loot); sim.emit({ t: 'container', c }); };
    let where = 'Search it';
    if (m.kind === 'strongbox') box('ammobox', m.x, m.z);
    else if (m.kind === 'haul' || m.kind === 'relay') { const by = m.kind === 'haul' ? sim.radios[m.r] : m; if (m.kind === 'relay') sim.atlas.paper(flat(m.x), m.z); where = sim.sendDrop(by.x, by.z, loot) ? 'The plane is coming in. Watch for the parachute' : 'They left it close by'; }
    else { const s = m.kind === 'siren' ? this.beside(m) : sim.openNear(m.x, m.z); box(m.kind === 'siren' ? 'gunlocker' : 'duffel', s.x, s.z); where = m.kind === 'siren' ? 'The crew left a gun locker beside it' : m.kind === 'nest' ? 'There is a bag in the middle of it' : 'It was dragging a bag with it'; }
    sim.banner(d.done, where);
  }
  private beside(m: Mission) { const { sim } = this; for (const r of [1.5, 2, 2.5]) for (let i = 0; i < 8; i++) { const a = m.yaw + i * 0.785, x = m.x + Math.sin(a) * r, z = m.z + Math.cos(a) * r; if (!(m.wall && sim.indoors(x, z)) && [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([u, v]) => sim.nav.isOpen(x + u, z + v))) return { x, z }; } return sim.openNear(m.x + 2, m.z); }
  /** Too late, or lost for good. */
  fail() {
    const m = this.cur; if (!m) return; const d = MISSIONS[m.kind]; this.close(m, false); this.ver++;
    if (this.risky(m)) this.debt = d.debt;
    this.sim.banner(d.lost, this.risky(m) ? this.threat(d.debt) : 'There will be others');
    if (m.kind === 'butcher') { for (const z of [...this.sim.zombies]) if (z.type === 'butcher') this.sim.removeZombie(z); for (const c of this.sim.stream.chunks.values()) c.pop = c.pop.filter(p => p.type !== 'butcher'); } // it is on its way
  }
  private threat(d: Debt) { return d === 'butcher' ? 'It is coming for you tonight' : d === 'siege' ? 'The big ones are coming for your walls tonight' : 'There will be more of them tonight'; }
  /** Night falls: the deadline, then what you owe. The last words are for the night's banner. */
  nightfall(): { debt: Debt | null; text: string } {
    if (!MISSION.on) return { debt: null, text: '' };
    const m = this.cur; let text = ''; if (m && this.sim.day >= m.due && !(m.kind === 'relay' && m.on)) { text = MISSIONS[m.kind].lost; this.fail(); }
    if (this.offer) { this.offer = null; this.ver++; } // it was for today
    const { debt } = this; if (debt) { this.debt = null; this.ver++; text = `${text ? text + '. ' : ''}${this.threat(debt)}`; } return { debt, text };
  }

  // --- dev tools and co-op ---
  /** Dev tools: this one, now, as if just taken from the nearest radio. */
  force(kind: MissionKind) {
    if (!MISSION.on) return false;
    const p = [...this.sim.players.values()].find(p => p.alive), r = p && [...this.sim.radios].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); this.drop();
    for (const q of r ?? []) if ((this.offer = this.find(q, kind))) { this.take(); return true; } return false;
  }
  /** Dev tools: forget about it, no harm done. */
  drop() { this.cur = this.offer = null; this.stand(); this.ver++; }
  /** Dev tools: done, just like that. */
  finish() { const m = this.cur; if (!m) return false; if (m.kind === 'butcher') { for (const z of [...this.sim.zombies]) if (z.type === 'butcher') this.sim.removeZombie(z); for (const c of this.sim.stream.chunks.values()) c.pop = c.pop.filter(p => p.type !== 'butcher'); } this.win(); return true; }
  wire(): MissionWire { return { cur: this.cur && { ...this.cur }, offer: this.offer && { ...this.offer }, next: this.next, debt: this.debt, left: this.left }; }
  sync(w: MissionWire) { this.cur = w.cur; this.offer = w.offer; this.next = w.next; this.debt = w.debt; this.left = w.left; this.stand(); this.ver++; }
}
