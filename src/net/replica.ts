// The browser's copy of a co-op game. Your own player is predicted: it reacts at once, and is corrected when the server disagrees.
// Everything else is shown a moment in the past, gliding between the server's snapshots.
import { applyStoryWire, endStory, markRead, pick } from '../sim/story.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { GROUPS, isBig, TICK, ZOMBIES } from '../sim/config.ts';
import { launch, stepProjectiles } from '../sim/ballistics.ts';
import { uidsFrom } from '../sim/items.ts';
import { tow } from '../sim/carry.ts';
import { MOVE } from '../sim/cars.ts';
import { throwNade, updatePlayer, type Player, type PlayerInput } from '../sim/player.ts';
import { spawnRagdoll, updateCorpses } from '../sim/ragdoll.ts';
import { flat, level, OFF, onto } from '../sim/levels.ts';
import { wrap } from '../sim/rng.ts';
import { Pose } from '../sim/rig.ts';
import { Sim } from '../sim/sim.ts';
import { build, zombiePose, type Zombie } from '../sim/zombies.ts';
import { fingerprint, MATE_ALL, MATE_NUM, ME_NUM, packInput, SNAP_EVERY, Reader, readZombie, unpackBusy, unpackGear, unpackInput, unpackItem, unpackPublic, type Full, type Gear, type Tail, type ToServer, type WireInput, type ZState } from './protocol.ts';

const far1 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
interface Snap { tick: number; /** where the server had us */ at: number[]; z: Map<number, ZState>; mates: Map<number, number[]>; props: Map<number, number[]>; cars: Map<number, number[]> }
const ANGLE = new Set([MATE_NUM.indexOf('yaw'), MATE_NUM.indexOf('gunYaw')]);
/** These are felt right away; the rest waits for the moment on screen to catch up. */
const NOW = new Set(['msg', 'hurt', 'banner', 'nade', 'door', 'ping', 'phase', 'poi', 'reveal', 'story', 'pick', 'ending', 'drawn']);
const BUFFER = 4.5; // ticks the newest snapshot should be ahead of the screen at worst, when they come SNAP_EVERY apart
const ACK_AFTER = 15; // ticks of snapshots (a quarter second) with no input going out before we report what arrived on its own

export class Replica {
  sim: Sim; id: number; send: (m: ToServer) => void;
  /** Server time being shown for everyone else, in ticks. */
  clock = 0; live = false; mismatch = false;
  /** Leftover of the last corrections, faded out so they never show as a jump. */
  err = { x: 0, z: 0, yaw: 0 };
  /** Round trip in ms, measured on real input. */
  ping = 0; corrections = 0;
  watch = 0;
  /** Newest snapshot received, the newest we have reported, and how many ticks apart they are coming. */
  private got = 0; private told = 0; private jump = SNAP_EVERY; private spacing = SNAP_EVERY;
  private snaps: Snap[] = []; private late: [number, any][] = []; private seq = 0; private pending: PlayerInput[] = []; private sent = new Map<number, number>(); private outbox: WireInput[] = [];
  private gear: Gear | null = null; private low = 1e9; private count = 0; private drift = 0; private dead = new Map<number, number>(); private byId = new Map<number, Zombie>(); private propAt = new Map<number, number[]>();

  constructor(seed: number, id: number, send: (m: ToServer) => void) {
    this.sim = new Sim(seed, undefined, 'client'); this.id = id; this.send = send; uidsFrom(1e9);
    const s = this.sim.map.start; this.sim.view = { x: s.x, z: s.z };
    this.me = this.sim.addPlayer(id, s.x, s.z);
  }
  me: Player;

  /** Everything that happened before we joined. */
  full(f: Full) {
    const { sim } = this, st = sim.st;
    for (const [i, j, c] of f.tiles ?? []) this.tile(i, j, c);
    this.mismatch = f.check !== fingerprint(sim);
    for (const c of f.up) st.mend(c);
    for (const id of f.broken) { const b = st.blocks[id]; if (b?.alive) { const s = st.structures[b.sid]; st.dropBlock(b); if (s.roof && !s.roof.gone && --s.ring < s.roof.total * 0.62) { s.roof.gone = true; sim.floors.collapse(s); } } }
    for (const [id, hp] of f.hurt) if (st.blocks[id]) st.blocks[id].hp = hp;
    for (const [i, j, s] of f.fog) { const p = sim.fogPage(i, j), bin = atob(s); for (let n = 0; n < p.length; n++) p[n] ||= bin.charCodeAt(n); }
    for (const id of f.known) sim.map.pois[id].known = true; sim.atlas.sync(f.m); sim.missions.sync(f.mi); sim.quests.sync(f.qs); sim.plants.sync(f.pl);
    applyStoryWire(sim, f.story);
    this.apply({ d: f.d, w: f.w, b: f.b, g: f.g, c: f.c, u: f.u, f: f.f, h: f.h, pub: f.pub, dg: f.dg }); sim.floors.lose(f.l, true); sim.floors.turn(f.st, true); sim.fire.scorch(f.ash);
    for (const d of st.doors) if (d.open !== d.target) { d.open = d.target; st.setDoorRot(d); }
    sim.tracks.unpack(f.tk, sim.time); sim.gore.sync(f.go);
    sim.events.length = 0; sim.tick = f.tick;
    this.ack(f.tick);
  }

  /** Build a map tile the server built. Boxes it made before that tile and hasn't told us about yet get stand-ins, so ids line up. */
  tile(i: number, j: number, c: number) {
    const { sim } = this; if (sim.pages.has(i, j)) return;
    while (sim.containers.length < c) { const k = sim.addContainer('bag', 0, 0, 0, []); k.gone = k.searched = k.pad = true; sim.touched.delete(k.id); }
    sim.addTile(i, j);
  }
  private ack(k: number) { this.got = this.told = k; this.send({ t: 'ack', k }); }
  receive(buf: Uint8Array) {
    const r = new Reader(buf); if (r.u8() !== 1) return;
    const { sim, me: p } = this, tick = r.u32(), ack = r.u32(), mine = ME_NUM.map(() => r.f64()), bits = r.u8();
    const snap: Snap = { tick, at: [mine[0], mine[1]], z: new Map(), mates: new Map(), props: new Map(), cars: new Map() };
    for (let n = r.u8(); n > 0; n--) snap.mates.set(r.u8(), Array.from({ length: MATE_ALL }, () => r.f32()));
    for (let n = r.u16(); n > 0; n--) { const z = readZombie(r); snap.z.set(z.id, z); }
    for (let n = r.u16(); n > 0; n--) snap.props.set(r.u32(), Array.from({ length: 7 }, () => r.f32()));
    for (let n = r.u8(); n > 0; n--) snap.cars.set(r.u16(), MOVE.map(() => r.f32())); const wheel = r.u8() ? MOVE.map(() => r.f64()) : null;
    const tail: Tail = JSON.parse(r.text()), busy = r.text();
    this.snaps.push(snap); if (this.snaps.length > 40) this.snaps.shift();
    this.pace(tick);
    this.apply(tail);
    // Input carries this along. A hidden tab gets messages but runs no frames, so then it has to go by itself.
    this.got = tick; if (tick - this.told >= ACK_AFTER) this.ack(tick);

    // Take the server's word for our own player, then replay the input it has not seen yet.
    const was = { x: p.x, z: p.z, yaw: p.yaw, px: p.px, pz: p.pz }, first = !this.live; this.live = true;
    ME_NUM.forEach((k, i) => { p[k] = mine[i]; }); p.alive = !!(bits & 1); p.winded = !!(bits & 2); p.light = !!(bits & 4);
    if (tail.gear) this.gear = tail.gear; if (this.gear) unpackGear(p, this.gear);
    unpackBusy(sim, p, busy ? JSON.parse(busy) : undefined);
    const last = this.pending.find(i => i.n === ack); if (last) p.last = { ...last };
    this.pending = this.pending.filter(i => i.n! > ack); p.n = ack;
    const t = this.sent.get(ack); if (t) { const ms = performance.now() - t; this.ping += (ms - this.ping) * (this.ping ? 0.1 : 1); for (const n of this.sent.keys()) if (n <= ack) this.sent.delete(n); }
    if (p.car < 0 && !p.col.isEnabled()) p.col.setEnabled(true);
    const drive = wheel && sim.cars[p.car]?.m; if (drive) { MOVE.forEach((k, i) => { drive[k] = wheel[i]; }); drive.px = drive.x; drive.pz = drive.z; drive.pyaw = drive.yaw; }
    sim.replaying = true; sim.place(p);
    for (const i of this.pending) { updatePlayer(sim, p, i, TICK); sim.place(p); }
    sim.replaying = false;
    if ((p.carry < 0 || (p.car >= 0 && p.seat > 0)) && !first && far1(was, p) < 6) { p.x = was.x; p.z = was.z; p.px = was.px; p.pz = was.pz; sim.place(p); } // being helped along: see step
    else if (!this.pending.length) { p.px = p.x; p.pz = p.z; p.pyaw = p.yaw; }
    const ex = was.x - p.x, ez = was.z - p.z, far = Math.hypot(ex, ez);
    if (first || far > 3) { this.err.x = this.err.z = this.err.yaw = 0; if (far > 3) { this.look(); sim.stream.update(true); } }
    else if (far > 1e-4) { this.err.x += ex; this.err.z += ez; if (far > 0.02) this.corrections++; }
    if (!first) this.err.yaw += wrap(was.yaw - p.yaw);
  }
  /** Speed our clock up or down a touch so the newest snapshot stays just far enough ahead, whatever the jitter. */
  private pace(tick: number) {
    const s = tick - this.clock, jump = this.snaps.length > 1 ? tick - this.snaps[this.snaps.length - 2].tick : SNAP_EVERY;
    // A server sparing a slow line sends further apart: keep that much more in hand. Two in a row, so one hiccup does not count.
    const apart = Math.max(SNAP_EVERY, Math.min(30, jump, this.jump)); this.jump = jump;
    this.spacing = apart >= this.spacing ? apart : Math.max(apart, this.spacing - 0.5);
    const buffer = BUFFER + this.spacing - SNAP_EVERY;
    if (!this.live || s > 45 || s < -15) { this.clock = tick - buffer - 1.5; this.low = 1e9; this.count = 0; this.drift = 0; return; }
    if (this.spacing > SNAP_EVERY) { this.drift = Math.max(-0.25, Math.min(0.12, (s - buffer) * 0.03)); this.low = 1e9; this.count = 0; return; } // too few to wait for twenty
    this.low = Math.min(this.low, s);
    if (++this.count >= 20) { this.drift = Math.max(-0.1, Math.min(0.12, (this.low - BUFFER) * 0.02)); this.low = 1e9; this.count = 0; }
  }

  private apply(o: Tail) {
    const { sim } = this, st = sim.st;
    for (const [i, j, c] of o.t ?? []) this.tile(i, j, c); // first: everything after it in this tail happened after it on the server
    for (const [id, t, b, a, k, m] of o.d ?? []) st.setDoor(st.doors[id], t, b, !!(a & 1), k, m, a >> 1);
    if (o.m) sim.atlas.sync(o.m); if (o.mi) sim.missions.sync(o.mi); if (o.qs) sim.quests.sync(o.qs); if (o.pl) sim.plants.sync(o.pl); if (o.l) sim.floors.lose(o.l); if (o.st) sim.floors.turn(o.st);
    for (const u of o.u ?? []) sim.builds.sync(u);
    if (o.f) sim.fire.sync(o.f);
    if (o.go) sim.gore.sync(o.go);
    if (o.an) sim.wild.sync(o.an);
    if (o.dg) sim.dogs.sync(o.dg);
    for (const [id, g, ...b] of o.w ?? []) st.setWindow(st.windows[id], !!g, b);
    for (const b of o.b ?? []) {
      let c = sim.containers[b.id];
      if ((!c || c.pad) && b.n) { c = sim.addContainer(b.n[0] as any, b.n[1], b.n[2], b.n[3], [], b.id); sim.emit({ t: 'container', c }); if (c.kind === 'airdrop') sim.drop = null; }
      if (c && b.s === 2) sim.removeContainer(c); else if (c) { c.searched = !!b.s; c.items = (b.i ?? []).map(unpackItem); if (!b.s) c.items.length = 0; }
    }
    for (const c of o.c ?? []) sim.garage.sync(c);
    for (const [id, i, x, z, yaw] of o.g ?? []) sim.ground.push({ id, item: unpackItem(i), x, z, yaw, auto: -1 });
    if (o.gx) { const x = new Set(o.gx); sim.ground = sim.ground.filter(g => !x.has(g.id)); }
    for (const [id, kind, x, y, z, qx, qy, qz, qw] of o.p ?? []) {
      const p = sim.spawnProp({ kind: kind as any, x, y, z, q: { x: qx, y: qy, z: qz, w: qw }, hp: -1 }); p.id = id; p.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); this.propAt.set(id, [x, y, z, qx, qy, qz, qw]);
    }
    for (const id of o.px ?? []) { const p = sim.props.find(q => q.id === id); if (p) sim.removeProp(p); this.propAt.delete(id); }
    for (const [id, hp] of o.bh ?? []) { const b = st.blocks[id]; if (b?.alive) { b.hp = hp; sim.emit({ t: 'blockHurt', b }); } }
    if (o.h) {
      const h = o.h; sim.rate = h.rate; sim.day = h.day; sim.phase = h.night ? 'night' : 'day'; sim.phaseT = h.T; sim.kills = h.kills;
      sim.dev = { ...h.dev }; sim.over = h.over; sim.drop = h.drop; sim.dropMark = h.mark; sim.call = h.call; for (const c of sim.cars) c.alarm = h.alarm.includes(c.id) ? 2 : -1; for (const [i, n] of h.tanks) sim.tanks[i].left = n; for (const i of h.blown) sim.wrecks.remove(i); sim.wrecks.hot = new Set(h.hot);
    }
    for (const k in o.pub ?? {}) {
      const id = +k, pub = o.pub![id]; let q = sim.players.get(id);
      if (id === this.id) { this.me.name = pub.name; continue; }
      if (!q) { const v = sim.view!; q = sim.addPlayer(id, v.x, v.z); }
      unpackPublic(q, pub);
    }
    for (const [tick, e] of o.ev ?? []) if (NOW.has(e.t)) this.event(e); else this.late.push([tick, e]);
  }

  /** old: from while the tab was in the background. Only its lasting effects count. */
  private event(e: any, old = false) {
    if (old && !['blockBreak', 'blockFix', 'ragdoll', 'over'].includes(e.t)) return;
    const { sim } = this, near = (x: number, z: number) => Math.hypot(flat(x) - flat(sim.view!.x), z - sim.view!.z) < 45;
    switch (e.t) {
      case 'blockBreak': { const b = sim.st.blocks[e.b]; if (b?.alive) sim.st.breakBlock(b, e.dx, e.dz, !!e.c); return; }
      case 'blockFix': sim.st.mend(e.c); return;
      case 'debris': sim.spawnDebris(...(e.a as Parameters<Sim['spawnDebris']>)); return;
      case 'ragdoll': {
        const z = this.byId.get(e.z); if (!e.gib) this.dead.set(e.z, this.clock + 300); if (!z) return;
        if (z.held && !e.gib) z.held = 1; // a takedown leaves it where it was laid
        if (!old && near(z.x, z.z)) spawnRagdoll(sim, zombiePose(z), e.mask, z.scale, z.type, z.look, new Vector3(...e.v), e.part, new Vector3(...e.push), e.gib, e.gib ? 0 : z.id);
        if (e.gib) z.mask &= ~e.mask; else this.remove(z);
        return;
      }
      case 'shot': launch(sim, e.shot); break;
      case 'nade': throwNade(sim, e.id, e.p, e.x, e.y, e.z, e.v, e.b ?? 0, !!e.f); break;
      case 'explosion': sim.blast(e.x, e.y, e.z, e.r); break;
      case 'poi': sim.map.pois[e.id].known = true; return;
      case 'reveal': if (e.off) sim.forgetMap(); else sim.revealAll(); return;
      case 'over': sim.over = true; break;
      case 'story': markRead(sim, e.id, e.p); break;
      case 'pick': pick(sim, e.id, e.k, e.p); break;
      case 'ending': endStory(sim, e.id); break;
    }
    sim.emit(e);
  }

  /** Where the world is loaded: around us, or around the friend we are watching. */
  get eye(): Player {
    if (this.me.alive) return this.me;
    const ps = [...this.sim.players.values()].filter(p => p.alive && !p.away); let q = ps.find(p => p.id === this.watch);
    if (!q && ps.length) { q = ps[0]; this.watch = q.id; }
    return q ?? this.me;
  }
  nextWatch() { const ids = [...this.sim.players.values()].filter(p => p.alive && !p.away).map(p => p.id); if (ids.length) this.watch = ids[(ids.indexOf(this.eye.id) + 1) % ids.length]; }
  private look() { const e = this.eye, v = this.sim.view!; const far = Math.hypot(flat(v.x) - flat(e.x), v.z - e.z) > 40; v.x = e.x; v.z = e.z; return far; }

  /** One 60 Hz step. */
  step(input: PlayerInput) {
    if (!this.live) return;
    const { sim, me } = this, dt = TICK;
    // The server gets the same rounded numbers we use here.
    const wire = packInput(input, ++this.seq, this.clock), i = unpackInput(wire, true)!;
    this.outbox.push(wire); this.pending.push(i); this.sent.set(this.seq, performance.now());
    if (this.pending.length > 240) this.pending.shift();
    if (this.outbox.length >= 2 || i.cmds) { this.send({ t: 'in', i: this.outbox, w: this.eye.id, k: this.got || undefined }); this.outbox = []; this.told = this.got; }

    sim.tick++; sim.time += dt;
    const newest = this.snaps[this.snaps.length - 1].tick; this.clock = Math.min(this.clock + 1 + this.drift, newest + 6);
    while (this.late.length && this.late[0][0] <= this.clock) { const [t, e] = this.late.shift()!; this.event(e, t < this.clock - 60); }
    this.glide();
    updatePlayer(sim, me, i, dt);
    // Helped along, we go where the helper goes, so we are shown like they are: a moment in the past, side by side with them.
    if (me.carry < 0) {
      const x = me.x, z = me.z; me.x = this.at[0]; me.z = this.at[1]; sim.place(me);
      if (!this.led || Math.hypot(me.x - x, me.z - z) > 1) { if (Math.hypot(me.x - x, me.z - z) < 4) { this.err.x += x - me.x; this.err.z += z - me.z; } me.px = me.x; me.pz = me.z; }
    }
    this.led = me.carry < 0;
    // Helping someone, we bring them along here ourselves: the server's word on where they are comes too late to look right.
    const q = me.carry > 0 ? sim.players.get(me.carry) : null; if (q) { sim.place(q); tow(sim, me, q, dt); }
    const k = Math.exp(-dt * 11); this.err.x *= k; this.err.z *= k; this.err.yaw *= k;
    for (const m of sim.players.values()) if (m !== me && m.car >= 0) sim.garage.seat(m); if (me.car >= 0 && me.seat === 0 && sim.cars[me.car]?.m) sim.garage.place(sim.cars[me.car]);
    if (this.look()) sim.stream.update(true);
    stepProjectiles(sim, dt); sim.st.update(dt); sim.fire.update(dt); sim.stream.update();
    if (sim.tick % 30 === 3) for (const p of sim.players.values()) if (p.alive) sim.explore(p);
    for (let n = sim.nades.length - 1; n >= 0; n--) if ((sim.nades[n].fuse -= dt) <= 0 || (sim.nades[n].bottle && sim.smashed(sim.nades[n]))) { sim.world.removeRigidBody(sim.nades[n].body); sim.nades.splice(n, 1); }
    sim.phaseT = Math.max(0, sim.phaseT - dt * sim.dev.clock * sim.rate);
    if (sim.drop && sim.sinkDrop(dt)) sim.drop.y = 0;
    if (sim.call) sim.call.t = Math.min(60, sim.call.t + (sim.call.alone ? 0 : dt));
    sim.world.step(); sim.floors.update(dt); updateCorpses(sim); sim.gore.update(dt);
    sim.tracks.update(sim, dt); // marks in the snow, from where we see everyone walk
  }

  /** Where the server had us at the moment on screen, and whether someone is helping us along. */
  private at = [0, 0]; private led = false;
  /** How far a friend we help, or just let go of, is shown from where the server's snapshots have them. */
  private apart = new Map<number, { x: number; z: number }>();
  private glide() {
    const { sim } = this, s = this.snaps; while (s.length > 2 && s[1].tick <= this.clock) { for (const [id, v] of s[0].props) this.propAt.set(id, v); s.shift(); }
    const a = s[0], b = s[1] ?? a, k = b === a ? 0 : Math.max(0, Math.min(1, (this.clock - a.tick) / (b.tick - a.tick))), mix = (x: number, y: number) => x + (y - x) * k;
    const ax = onto(a.at[0], b.at[0]);
    this.at = Math.hypot(b.at[0] - ax, b.at[1] - a.at[1]) > 4 ? b.at : [mix(ax, b.at[0]), mix(a.at[1], b.at[1])];
    for (const [id, t] of this.dead) if (t < this.clock) this.dead.delete(id);

    for (const [id, from] of a.z) {
      if (this.dead.has(id)) continue;
      const to = b.z.get(id) ?? from; let z = this.byId.get(id);
      if (!z) z = this.add(from); else { z.px = z.x; z.pz = z.z; z.pyaw = z.yaw; }
      const x0 = onto(from.x, to.x); if (level(z.px) !== level(to.x)) z.px = onto(z.px, to.x); // changed storey on the stairs
      z.x = mix(x0, to.x); z.high = mix(from.high, to.high); z.z = mix(from.z, to.z); z.yaw = wrap(from.yaw + wrap(to.yaw - from.yaw) * k); z.phase = from.phase + wrap(to.phase - from.phase) * k;
      z.gait = mix(from.gait, to.gait); z.raise = mix(from.raise, to.raise); z.attackT = to.attackT < from.attackT ? from.attackT : mix(from.attackT, to.attackT); z.staggerAmt = mix(from.stagger, to.stagger); z.held = from.held ? mix(from.held, to.held || 1) : to.held; z.heldK = to.heldK; z.flinchAmt = mix(from.flinch, to.flinch);
      z.fdx = mix(from.fdx, to.fdx); z.fdz = mix(from.fdz, to.fdz); z.twist = mix(from.twist, to.twist); z.mask &= from.mask; z.hp = from.hp * ZOMBIES[z.type].hp;
      z.fire = from.burning ? 1 : 0;
      z.climb = from.climbing ? { t: to.climbing ? mix(from.climb, to.climb) : from.climb, x0: 0, z0: 0, x1: 0, z1: 0 } : null;
      if (from.crawl && !z.crawl) { z.crawl = true; z.col.setShape(new RAPIER.Ball(0.26)); z.col.setTranslationWrtParent({ x: 0, y: -0.6, z: 0 }); }
      z.body.setNextKinematicTranslation({ x: z.x, y: 0.9, z: z.z });
    }
    for (const z of [...sim.zombies]) if (!a.z.has(z.id)) this.remove(z);

    for (const q of sim.players.values()) {
      if (q === this.me) continue; const from = a.mates.get(q.id), to = b.mates.get(q.id) ?? from; if (!from || !to) continue;
      const old = from[0]; from[0] = onto(old, to[0]); const jump = Math.hypot(to[0] - from[0], to[1] - from[1]) > 4, v = from.map((x, i) => jump ? to[i] : ANGLE.has(i) ? wrap(x + wrap(to[i] - x) * k) : x + (to[i] - x) * k);
      from[0] = old; q.px = onto(q.x, to[0]); q.pz = q.z; q.pyaw = q.yaw; MATE_NUM.forEach((f, i) => { q[f] = v[i]; });
      q.tdZ = to[MATE_NUM.indexOf('tdZ')]; q.tdK = to[MATE_NUM.indexOf('tdK')]; // names, not amounts: never in between
      let o = this.apart.get(q.id);
      if (this.me.carry === q.id) { o = { x: q.px - q.x, z: q.pz - q.z }; if (Math.hypot(o.x, o.z) < 4) this.apart.set(q.id, o); else o = undefined; } // stays where we have them
      else if (o) { const f = Math.exp(-TICK * 6); o.x *= f; o.z *= f; if (Math.hypot(o.x, o.z) < 0.01) this.apart.delete(q.id); }
      if (o) { q.x += o.x; q.z += o.z; }
      if (Math.hypot(q.x - q.px, q.z - q.pz) > 3) { q.px = q.x; q.pz = q.z; }
      const n = MATE_NUM.length; if (q.reload) q.reload.t = v[n]; if (q.action) q.action.t = v[n + 1]; if (q.climb) q.climb.t = v[n + 2];
    }
    for (const c of sim.garage.live) { if (this.me.car === c.id && this.me.seat === 0) continue; const from = a.cars.get(c.id), to = b.cars.get(c.id) ?? from; if (from && to) sim.garage.show(c, from.map((x, i) => i === 2 ? wrap(x + wrap(to[i] - x) * k) : mix(x, to[i]))); }
    for (const p of sim.props) {
      const from = a.props.get(p.id) ?? this.propAt.get(p.id), to = b.props.get(p.id) ?? from; if (!from || !to || (from === to && !a.props.has(p.id))) continue;
      const fell = Math.abs(from[0] - to[0]) > OFF / 2, g = from[3] * to[3] + from[4] * to[4] + from[5] * to[5] + from[6] * to[6] < 0 ? -1 : 1, v = from.map((x, i) => fell ? to[i] : mix(x, i > 2 ? to[i] * g : to[i]));
      const l = Math.hypot(v[3], v[4], v[5], v[6]) || 1;
      p.body.setNextKinematicTranslation({ x: v[0], y: v[1], z: v[2] }); p.body.setNextKinematicRotation({ x: v[3] / l, y: v[4] / l, z: v[5] / l, w: v[6] / l });
    }
  }
  private add(s: ZState): Zombie {
    const { sim } = this, rad = isBig(s.type) ? 0.36 : 0.25, body = sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(s.x, 0.9, s.z));
    const col = sim.world.createCollider(RAPIER.ColliderDesc.capsule(0.82 - rad, rad).setCollisionGroups(GROUPS.zombie), body);
    const z = { id: s.id, type: s.type, alive: true, hunter: false, x: s.x, z: s.z, px: s.x, pz: s.z, yaw: s.yaw, pyaw: s.yaw, ...build(s.id, s.type), hp: 1, mask: s.mask, crawl: false, aware: true, phase: s.phase, gait: 0, raise: 0, attackT: 0, held: 0, heldBy: 0, heldT: 0, heldK: 0, staggerAmt: 0, flinchAmt: 0, fdx: 0, fdz: 0, twist: 0, climb: null, high: 0, ledge: -1, body, col, pose: new Pose(), poseTick: -1, hist: [] } as unknown as Zombie;
    sim.zombies.push(z); this.byId.set(s.id, z); return z;
  }
  private remove(z: Zombie) { this.byId.delete(z.id); this.sim.removeZombie(z); }
}
