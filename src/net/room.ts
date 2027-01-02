// One co-op game on the server: who is in it, their input, and telling each of them what happened.
// Knows nothing about sockets (see server/main.ts), so tests can run it with simulated bad connections.
import { storyWire } from '../sim/story.ts';
import { ZOMBIES } from '../sim/config.ts';
import { emptyInput, type Player, type PlayerInput } from '../sim/player.ts';
import { Sim, type SimEvent } from '../sim/sim.ts';
import { flat } from '../sim/levels.ts';
import { MOVE } from '../sim/cars.ts';
import { sanitizeLook } from '../sim/cosmetics.ts';
import { Pace } from './pace.ts';
import { brief, cleanName, fingerprint, MATE_NUM, MAX_PLAYERS, ME_NUM, NEAR, packBusy, packGear, packItem, packPublic, PROTOCOL, SNAP_EVERY, unpackInput, Writer, writeZombie, type Full, type Head, type LanState, type Tail, type ToClient, type ToServer, type WireBox, type WireDoor, type WireProp, type WireWindow } from './protocol.ts';

export interface Link { send(data: string | Uint8Array): void; close(): void; /** bytes still waiting to go out */ backlog(): number }

class Seat {
  id: number; token: string; name: string; host: boolean; link: Link | null = null;
  /** Built its world and is getting snapshots. */
  ready = false;
  /** Camp lobby: what they wear, and whether they have readied up. */
  look = sanitizeLook(null); rdy = false;
  /** Their page reports what arrived, and how often we send to suit their line. */
  acks = false; pace = new Pace();
  queue: { i: PlayerInput; shown: number }[] = []; ack = 0; idle = 0; low = 1e9; extra = 0; watch = 0; last = emptyInput();
  out: Tail = {}; hurt = new Map<number, number>(); props = new Map<number, string>(); gear = ''; head = ''; headT = 0; animals = '[]'; dogs = ''; /* nothing sent yet: the first snapshot trims what the full one listed */
  constructor(id: number, token: string, name: string, host: boolean) { this.id = id; this.token = token; this.name = name; this.host = host; }
  tell(m: ToClient) { this.link?.send(brief(m)); }
}

const GO_TICKS = 180;
/** These reach everyone, however far away. */
const ALWAYS = new Set(['blockBreak', 'blockFix', 'banner', 'phase', 'died', 'down', 'up', 'over', 'ping', 'poi', 'reveal', 'plane', 'bolt', 'story', 'pick', 'ending', 'drawn']);
/** Clients work these out from the state changes they get anyway. */
const IMPLIED = new Set(['wrecked', 'window', 'brace', 'container', 'roof', 'blockHurt']);

export class Room {
  /** Ticks left on the countdown once everyone is ready (0: not counting), and the host's seed for it. */
  go = 0; pick = 0;
  /** Same-wifi play: the server opens and closes it (server/lan.ts), this only passes the switch and its state along. */
  lan: LanState | undefined; onLan: (on: boolean) => void = () => {};
  code: string; hostKey: string; link = ''; seats = new Map<number, Seat>(); sim: Sim | null = null; run = 0;
  /** Seats that pressed Enter to skip the intro of this run. */
  skips = new Set<number>();
  private w = new Writer(); private pub = new Map<number, string>(); private ground = new Set<number>(); private base = 0; private check = 0;
  constructor(code: string, hostKey: string) { this.code = code; this.hostKey = hostKey; }

  /** First message on a new connection. Returns the seat, or null after telling the visitor why not. */
  join(link: Link, m: ToServer | undefined): Seat | null {
    const no = (why: string) => { link.send(brief({ t: 'no', why })); link.close(); return null; };
    if (m?.t !== 'hello') return no('That did not look like a game client.');
    if (m.v !== PROTOCOL) return no('Your page is out of date. Reload it.');
    const host = !!m.host && m.host === this.hostKey;
    if (!host && m.code !== this.code) return no('This link is for a game that has ended. Ask the host for a new one.');
    const token = String(m.token ?? '').slice(0, 64), name = cleanName(m.name), all = [...this.seats.values()];
    if (token.length < 8) return no('That did not look like a game client.');
    let seat = all.find(s => s.token === token) ?? all.find(s => !s.link && s.name === name);
    if (!seat) {
      if (this.seats.size >= MAX_PLAYERS) for (const s of all) if (!s.link && !this.sim?.players.has(s.id)) { this.seats.delete(s.id); break; } // never came back
      let id = 1; while (this.seats.has(id)) id++;
      if (id > MAX_PLAYERS) return no(`The game is full: ${MAX_PLAYERS} players at most.`);
      seat = new Seat(id, token, name, host); this.seats.set(id, seat);
    }
    if (seat.link && seat.link !== link) { seat.tell({ t: 'no', why: 'You opened the game in another tab.' }); seat.link.close(); }
    Object.assign(seat, { link, token, name, ready: false, acks: m.acks === 1 }); seat.host ||= host;
    if (m.look) seat.look = sanitizeLook(m.look);
    this.lobby();
    if (this.sim) seat.tell({ t: 'start', seed: this.sim.map.seed, you: seat.id, run: this.run });
    return seat;
  }
  leave(seat: Seat, link: Link) {
    if (seat.link !== link) return; // already back on a new connection
    seat.link = null; seat.ready = false; seat.queue = [];
    const p = this.sim?.players.get(seat.id);
    if (p) p.away = true; else if (!this.sim) this.seats.delete(seat.id); // mid-game the seat is kept: everyone reloads when a new world starts
    this.lobby(); this.skipCheck();
  }
  message(seat: Seat, m: ToServer) {
    switch (m?.t) {
      case 'lan': if (seat.host && typeof m.on === 'boolean') this.onLan(m.on); break;
      case 'name': seat.name = cleanName(m.name); { const p = this.sim?.players.get(seat.id); if (p) p.name = seat.name; } this.lobby(); break;
      case 'start': if (seat.host) this.start(Number.isFinite(m.seed) && m.seed > 0 ? Math.floor(m.seed) % 1e9 || 1 : 1 + Math.floor(Math.random() * 1e6)); break;
      case 'ready': this.ready(seat); break;
      case 'look': seat.look = sanitizeLook(m.look); this.lobby(); break;
      case 'rdy': if (!this.sim) { seat.rdy = !!m.on; if (seat.host && Number.isFinite(m.seed) && m.seed! > 0) this.pick = Math.floor(m.seed!) % 1e9 || 1; this.lobby(); } break;
      case 'skip': if (this.sim && !seat.ready) { this.skips.add(seat.id); this.skipCheck(); } break;
      case 'ack': if (this.sim && seat.ready) seat.pace.ack(m.k, this.sim.tick); break;
      case 'in':
        if (this.sim && seat.ready) seat.pace.ack(m.k, this.sim.tick);
        if (!seat.ready || !Array.isArray(m.i)) break;
        seat.watch = Number(m.w) || 0;
        for (const w of m.i.slice(0, 60)) { const i = unpackInput(w, seat.host); if (i && i.n! > seat.ack && seat.queue.length < 120) seat.queue.push({ i, shown: Number(w[8]) || 0 }); }
        break;
    }
  }
  private lobby() {
    const seats = [...this.seats.values()].map(s => ({ id: s.id, name: s.name, host: s.host, here: !!s.link, look: s.look, rdy: s.rdy }));
    for (const s of this.seats.values()) s.tell({ t: 'lobby', you: s.id, host: s.host, seats, playing: !!this.sim, link: this.link, go: this.go, lan: s.host ? this.lan : undefined });
  }
  setLan(lan: LanState) { this.lan = lan; this.lobby(); }
  /** The address to share changed or became known. */
  share(link: string) { this.link = link; this.lobby(); }

  start(seed: number) {
    for (const [id, s] of this.seats) if (!s.link) this.seats.delete(id);
    this.go = 0; for (const s of this.seats.values()) s.rdy = false;
    const sim = this.sim = new Sim(seed, undefined, 'server'); this.run++; this.skips.clear();
    this.base = sim.containers.length; this.check = fingerprint(sim); this.pub.clear(); this.ground.clear(); this.land = sim.tiles.length; this.atlas = sim.atlas.ver; this.mission = sim.missions.ver; this.quest = sim.quests.ver; this.grown = sim.plants.log.length; sim.touched.clear(); sim.builds.moved.clear(); sim.garage.moved.clear(); sim.fire.moved.clear(); sim.floors.moved.length = sim.floors.turned.length = 0;
    for (const s of this.seats.values()) { s.ready = false; s.queue = []; s.tell({ t: 'start', seed, you: s.id, run: this.run, fresh: true }); } // fresh: everyone watches the intro first
    this.lobby();
  }
  private ready(seat: Seat) {
    const { sim } = this; if (!sim || seat.ready) return;
    let p = sim.players.get(seat.id);
    if (!p) { p = sim.addPlayer(seat.id); }
    p.name = seat.name; p.away = false;
    Object.assign(seat, { ready: true, queue: [], ack: 0, idle: 0, out: {}, gear: '', head: '', extra: 0, low: 1e9 }); seat.hurt.clear(); seat.props.clear(); seat.animals = '[]'; seat.dogs = '';
    const full = brief({ t: 'full', ...this.full() });
    seat.pace.reset(seat.acks); seat.pace.sent(sim.tick, full.length, false); seat.link?.send(full);
  }
  /** Before the first game: when everyone connected has readied up, count down three seconds and start. */
  private waiting() {
    const here = [...this.seats.values()].filter(s => s.link);
    if (!here.length || !here.every(s => s.rdy)) { if (this.go) { this.go = 0; this.lobby(); } return; }
    if (!this.go) { this.go = GO_TICKS; this.lobby(); return; }
    if (--this.go <= 0) { this.start(this.pick || 1 + Math.floor(Math.random() * 1e6)); return; }
    if (this.go % 60 === 0) this.lobby();
  }
  /** The intro ends for everyone once every connected player still watching it pressed Enter. Players who are in already do not count. */
  private skipCheck() {
    if (!this.sim || !this.skips.size) return;
    const watching = [...this.seats.values()].filter(s => s.link && !s.ready);
    const n = watching.filter(s => this.skips.has(s.id)).length, of = watching.length, go = of > 0 && n >= of;
    for (const s of watching) s.tell({ t: 'skip', n, of, go });
    if (go) this.skips.clear();
  }
  get live() { return !!this.sim && [...this.seats.values()].some(s => s.ready); }

  /** One 60 Hz step. Waits while nobody is connected. */
  tick() {
    const { sim } = this; if (!sim) { this.waiting(); return; }
    if (!this.live) return;
    const inputs = new Map<number, PlayerInput[]>();
    for (const s of this.seats.values()) if (sim.players.has(s.id)) inputs.set(s.id, this.take(s));
    sim.step(inputs);
    const ready = [...this.seats.values()].filter(s => s.ready);
    for (const e of sim.events) this.event(e, ready);
    sim.events.length = 0;
    if (sim.tick % SNAP_EVERY === 0) {
      this.changes(ready); for (const s of ready) this.snapshot(s);
      // New map tiles are built right after a snapshot, so on clients they land before everything the next one carries.
      if (sim.tick % (SNAP_EVERY * 10) === 0) sim.grow();
    }
  }
  /** Normally one input per tick. Extra ones run when the network delivered a burst, so delay never piles up. */
  private take(s: Seat): PlayerInput[] {
    const q = s.queue, out: PlayerInput[] = [];
    const next = () => { const a = q.shift()!; s.ack = a.i.n!; a.i.lag = a.shown ? Math.max(0, Math.min(30, this.sim!.tick + 1 - a.shown)) : 0; s.last = a.i; out.push(a.i); };
    if (q.length) { next(); s.idle = 0; } else if (++s.idle > 60) return [{ ...emptyInput(), ax: s.last.ax, ay: s.last.ay, az: s.last.az, crouch: true, n: s.ack }]; // gone quiet: keep the body going
    if (s.extra > 0 && q.length) { next(); s.extra--; }
    if (q.length > 20) next();
    s.low = Math.min(s.low, q.length);
    if (this.sim!.tick % 60 === 0) { s.extra = s.low < 1e9 && s.low > 1 ? s.low - 1 : 0; s.low = 1e9; }
    return out;
  }
  private eye(s: Seat): Player { const { players } = this.sim!, p = players.get(s.id)!, w = players.get(s.watch); return !p.alive && w?.alive ? w : p; }

  private event(e: SimEvent & { own?: number }, seats: Seat[]) {
    if (e.t === 'blockHurt') { for (const s of seats) s.hurt.set(e.b.id, e.b.hp); return; }
    if (IMPLIED.has(e.t)) return;
    const tick = this.sim!.tick, own = e.own, wire: any = e.t === 'blockBreak' ? { t: e.t, b: e.b.id, c: e.collapse ? 1 : 0, dx: e.dx, dz: e.dz } : { ...e, own: undefined };
    for (const s of seats) {
      if (own === s.id || ((e.t === 'msg' || e.t === 'hurt' || e.t === 'drawn') && e.p !== s.id)) continue;
      if (!ALWAYS.has(e.t) && 'x' in e && (e as any).p !== 0) { const v = this.eye(s), z = 'z' in e && e.t !== 'ragdoll' ? e.z : v.z; if (Math.hypot(flat(e.x) - flat(v.x), z - v.z) > (e.t === 'explosion' || e.t === 'shot' || e.t === 'sound' ? 120 : NEAR)) continue; }
      (s.out.ev ??= []).push([tick, wire]);
      if (s.out.ev.length > 3000) s.out.ev.splice(0, 1000);
    }
  }
  private door = (id: number): WireDoor => { const d = this.sim!.st.doors[id]; return [id, d.target, d.braces, +d.alive + d.lock * 2, d.wear, d.plates]; };
  private window = (id: number): WireWindow => { const w = this.sim!.st.windows[id]; return [id, w.glass ? 1 : 0, ...w.boards.map(b => b.alive ? [b.y, b.tilt, b.wear, b.metal ? 1 : 0] as [number, number, number, number] : 0 as const)]; };
  private box = (id: number): WireBox => { const c = this.sim!.containers[id]; return { id, s: c.gone ? 2 : c.searched ? 1 : 0, i: c.searched && !c.gone ? c.items.map(packItem) : undefined, n: id >= this.base && !this.sim!.worldBox(id) ? [c.kind, c.x, c.z, c.yaw] : undefined }; };
  private head(): Head {
    const s = this.sim!;
    return { rate: s.rate, day: s.day, night: s.phase === 'night', T: s.phaseT, kills: s.kills, dev: { ...s.dev }, over: s.over,
      drop: s.drop, mark: s.dropMark, alarm: s.cars.filter(c => c.alarm > 0).map(c => c.id), tanks: [...s.tapped].map(i => [i, s.tanks[i].left] as [number, number]), blown: [...s.wrecks.blown], hot: [...s.wrecks.hot], call: s.call };
  }
  /** Collect what changed in the world and put it in everyone's outbox. */
  private changes(seats: Seat[]) {
    const { sim } = this, st = sim!.st, put = (k: 'd' | 'w' | 'b' | 'c' | 'g' | 'gx' | 'u' | 't' | 'f' | 'l' | 'st' | 'pl', l: any[]) => { if (l.length) for (const s of seats) (s.out[k] as any[] | undefined)?.push(...l) ?? ((s.out as any)[k] = [...l]); };
    put('t', sim!.tiles.slice(this.land).map(t => [t.i, t.j, t.c])); this.land = sim!.tiles.length; put('d', [...st.moved.doors].map(this.door)); put('w', [...st.moved.windows].map(this.window)); put('b', [...sim!.touched].sort((a, b) => a - b).map(this.box));
    put('c', [...sim!.garage.moved].map(sim!.garage.wire)); sim!.garage.moved.clear();
    put('u', [...sim!.builds.moved.values()].map(sim!.builds.wire)); sim!.builds.moved.clear(); put('f', sim!.fire.wire()); put('l', sim!.floors.moved.splice(0)); put('st', sim!.floors.turned.splice(0)); put('pl', sim!.plants.log.slice(this.grown)); this.grown = sim!.plants.log.length;
    st.moved.doors.clear(); st.moved.windows.clear(); sim!.touched.clear();
    const gore = sim!.gore.wire(); if (gore) for (const s of seats) { const o = s.out.go ??= { b: [], s: [], x: [] }; o.b.push(...gore.b); o.s.push(...gore.s); o.x!.push(...gore.x!); }
    const now = new Set(sim!.ground.map(g => g.id));
    put('g', sim!.ground.filter(g => !this.ground.has(g.id)).map(g => [g.id, packItem(g.item), g.x, g.z, g.yaw])); put('gx', [...this.ground].filter(id => !now.has(id))); this.ground = now;
    if (sim!.atlas.ver !== this.atlas) { this.atlas = sim!.atlas.ver; const m = sim!.atlas.wire(); for (const s of seats) s.out.m = m; }
    if (sim!.missions.ver !== this.mission) { this.mission = sim!.missions.ver; const m = sim!.missions.wire(); for (const s of seats) s.out.mi = m; }
    if (sim!.quests.ver !== this.quest) { this.quest = sim!.quests.ver; const m = sim!.quests.wire(); for (const s of seats) s.out.qs = m; }
    for (const p of sim!.players.values()) { const o = packPublic(p), k = brief(o); if (this.pub.get(p.id) !== k) { this.pub.set(p.id, k); for (const s of seats) (s.out.pub ??= {})[p.id] = o; } }
  }
  /** How many map tiles everyone has been told of. */
  private land = 1; private atlas = 0; private mission = 0; private quest = 0; private grown = 0;
  private full(): Full {
    const sim = this.sim!, st = sim.st, pub: Full['pub'] = {}; for (const p of sim.players.values()) pub[p.id] = packPublic(p);
    return {
      dg: sim.dogs.wire(0, 0, Infinity), tick: sim.tick, check: fingerprint(sim), broken: st.blocks.filter(b => !b.alive && !(sim.floors.bars.has(b.cell) && st.plan.get(b.cell)!.every(q => !q.alive))).map(b => b.id), hurt: st.blocks.filter(b => b.alive && b.hp < b.maxHp).map(b => [b.id, b.hp]),
      d: st.doors.filter(d => !d.alive || d.target || d.braces || d.wear || d.lock === 2 || (d.roll && !d.target)).map(d => this.door(d.id)), w: st.windows.filter(w => !w.glass || w.boards.length).map(w => this.window(w.id)),
      b: sim.containers.filter(c => c.searched || (c.id >= this.base && !sim.worldBox(c.id))).map(c => this.box(c.id)), c: [...sim.garage.known].map(sim.garage.wire), g: sim.ground.map(g => [g.id, packItem(g.item), g.x, g.z, g.yaw]),
      u: [...sim.builds.list.values()].map(sim.builds.wire), f: sim.fire.all(), pl: sim.plants.all(), l: [...sim.floors.fallen], st: sim.floors.allTurned(), up: [...sim.floors.bars.keys()].filter(c => st.plan.get(c)!.some(q => q.alive)), ash: sim.fire.ash,
      fog: [...sim.fog].map(([k, p]) => [k % 65536 - 32768, Math.floor(k / 65536) - 32768, btoa(String.fromCharCode(...p))]), known: sim.map.pois.filter(q => q.known).map(q => q.id), tk: sim.tracks.pack(sim.time), go: sim.gore.all(), m: sim.atlas.wire(), mi: sim.missions.wire(), qs: sim.quests.wire(), h: this.head(), pub,
      tiles: sim.tiles.slice(1).map(t => [t.i, t.j, t.c]), story: storyWire(sim),
    };
  }
  private snapshot(s: Seat) {
    if (s.link!.backlog() > 200_000) return; // their line is choked: changes wait in the outbox
    if (!s.pace.allow(this.sim!.tick)) return; // so is the line beyond the tunnel: same wait
    const sim = this.sim!, p = sim.players.get(s.id)!, eye = this.eye(s), w = this.w, o = s.out; s.out = {};
    w.u8(1); w.u32(sim.tick); w.u32(s.ack);
    for (const k of ME_NUM) w.f64(p[k]);
    w.u8((p.alive ? 1 : 0) | (p.winded ? 2 : 0) | (p.light ? 4 : 0));
    const mates = [...sim.players.values()].filter(q => q !== p);
    w.u8(mates.length); for (const q of mates) { w.u8(q.id); for (const k of MATE_NUM) w.f32(q[k]); w.f32(q.reload?.t ?? 0); w.f32(q.action?.t ?? 0); w.f32(q.climb?.t ?? 0); }
    const near = sim.zombies.filter(z => Math.abs(flat(z.x) - flat(eye.x)) < NEAR && Math.abs(z.z - eye.z) < NEAR);
    w.u16(near.length); for (const z of near) writeZombie(w, z, ZOMBIES[z.type].hp);
    // Furniture: introduce it when it comes near, then send only what moves.
    const moved: [number, number[]][] = [], here = new Set<number>();
    for (const b of sim.props) {
      const t = b.body.translation(); if (Math.abs(flat(t.x) - flat(eye.x)) > NEAR || Math.abs(t.z - eye.z) > NEAR) continue;
      here.add(b.id); const old = s.props.get(b.id); if (old && b.body.isSleeping() && old[0] === 's') continue;
      const q = b.body.rotation(), v = [t.x, t.y, t.z, q.x, q.y, q.z, q.w], key = (b.body.isSleeping() ? 's' : 'm') + v.map(n => Math.round(n * 200)).join();
      if (!old) (o.p ??= []).push([b.id, b.kind, ...v] as WireProp); else if (old.slice(1) !== key.slice(1)) moved.push([b.id, v]);
      s.props.set(b.id, key);
    }
    for (const id of s.props.keys()) if (!here.has(id)) { s.props.delete(id); (o.px ??= []).push(id); }
    w.u16(moved.length); for (const [id, v] of moved) { w.u32(id); for (const n of v) w.f32(n); }
    // Moving cars; the one they are driving themselves to the last digit, so that their own running ahead starts from the same place.
    const live = [...sim.garage.live].filter(c => c.id === p.car || (Math.abs(c.x - flat(eye.x)) < NEAR * 1.5 && Math.abs(c.z - eye.z) < NEAR * 1.5)).slice(0, 255), own = p.car >= 0 && p.seat === 0 ? sim.cars[p.car]?.m : null;
    w.u8(live.length); for (const c of live) { w.u16(c.id); for (const k of MOVE) w.f32(c.m![k]); } w.u8(own ? 1 : 0); if (own) for (const k of MOVE) w.f64(own[k]);
    if (s.hurt.size) { o.bh = [...s.hurt]; s.hurt.clear(); }
    const gear = JSON.stringify(packGear(p)); if (gear !== s.gear) { s.gear = gear; o.gear = JSON.parse(gear); }
    o.busy = packBusy(p);
    const an = sim.wild.wire(eye.x, eye.z, NEAR), ak = brief(an); if (ak !== s.animals) { s.animals = ak; o.an = an; }
    const dg = sim.dogs.wire(eye.x, eye.z, NEAR), dk = brief(dg); if (dk !== s.dogs) { s.dogs = dk; o.dg = dg; }
    const h = this.head(), hk = brief({ ...h, T: 0, drop: !!h.drop, call: h.call && h.call.r }); if (hk !== s.head || sim.tick - s.headT >= 30) { s.head = hk; s.headT = sim.tick; o.h = h; }
    const { busy, ...rest } = o, tail = brief(rest); // the player's own timers keep full precision
    w.text(tail); w.text(busy ? JSON.stringify(busy) : '');
    const bytes = w.done(); s.pace.sent(sim.tick, bytes.length);
    s.link!.send(bytes);
  }
}
export type { Seat };
