// Practice: a small safe yard, played alone, for the optional tutorial and the shooting range. No DOM and no network here.
// The screen side is view/practice.ts; it only uses what is exported from this file.
import { CYCLE, weapon, type GunId } from './config.ts';
import { countOf, makeGun, makeItem, type Gun } from './items.ts';
import { unhurt } from './injuries.ts';
import { CHAPTERS, type Dummy, type Lesson, type Now } from './practice-lessons.ts';
import { buildYard, LANES, START, SWAY, type Crate, type Yard } from './practice-yard.ts';
import type { Player, PlayerInput } from './player.ts';
import { Sim, type SimEvent } from './sim.ts';
import type { Projectile } from './ballistics.ts';
import { spawnZombie, type Zombie } from './zombies.ts';

export type PracticeMode = 'tutorial' | 'range';
/** Things only the screen knows about: the page reports them so a lesson can finish. */
export type Signal = 'pack' | 'map' | 'journal' | 'zoom' | 'wheel' | 'throwwheel' | 'scope' | 'low';
export type TargetKind = 'still' | 'moving';
export interface PracticeView {
  mode: PracticeMode;
  /** The lesson on show. text may hold <kbd>R</kbd> tags with the ORIGINAL key names; the page runs it through settings.tags() and settings.words(). */
  id: string; title: string; text: string;
  /** How far into this lesson: n of `of`. of is 1 for do-it-once lessons. */
  n: number; of: number;
  /** Lesson number (from 0) and how many there are. */
  index: number; total: number;
  /** Just finished this lesson: shown ticked for a moment before the next one comes up. */
  ticked: boolean;
  /** Every lesson is behind you. Nothing ends: you can stay and play about. */
  finished: boolean;
  chapters: { name: string; /** index of its first lesson */ at: number; count: number; done: number }[];
  /** Where the lesson wants you to go, if anywhere. */
  goal: { x: number; z: number } | null;
  /** The range's score since the last reset. best: longest run of hits without a miss. */
  score: { shots: number; hits: number; heads: number; downs: number; best: number };
  targets: TargetKind;
}

const LESSONS: Lesson[] = CHAPTERS.flatMap(c => c.lessons);
/** Seconds-in-ticks: the tick mark, a target getting up again, a body being cleared away. */
const TICKED = 60, RESPAWN = 90, CORPSE = 6, PACE = 1.2, HOUR = CYCLE.day(1) / 2;
interface Target extends Dummy { lane: boolean; z_: Zombie | null; wait: number; head: number; hp: number }
interface Flying { ps: Projectile[]; impulse: number; aimed: boolean }

export class Practice {
  mode: PracticeMode; sim: Sim;
  private p: Player | null = null; private yard!: Yard; private targets: Target[] = [];
  private index = 0; private wait = 0; private finished = false; private done = new Set<number>(); private n = 0;
  /** What the lesson handed out, to notice if any of it has been thrown away. */ private handed: string[] = [];
  private s: Record<string, number> = {}; private got = new Set<Signal>();
  /** The bodies the lesson put down, and whether one has been set alight. */ private laid: number[] = []; private lit = false;
  private kind: TargetKind = 'still'; private slide = 0;
  private score = { shots: 0, hits: 0, heads: 0, downs: 0, best: 0 }; private streak = 0; private flying: Flying[] = [];

  constructor(mode: PracticeMode) {
    this.mode = mode;
    const sim = this.sim = new Sim(1, (s, seed) => buildYard(s, seed, y => { this.yard = y; }));
    Object.assign(sim.dev, { god: true, ghost: true, clock: 0 }); // nothing hurts, nothing notices, the sun stands still
    sim.phaseT = HOUR; sim.setWeather('clear'); sim.view = { x: 0, z: 0 }; // the whole yard stays loaded
    sim.revealAll();
    // Remember which bullets belong to which shot, to tell a hit from a miss.
    const emit = sim.emit.bind(sim);
    sim.emit = (e: SimEvent) => {
      if (e.t === 'shot') { const d = weapon(e.weapon as GunId); this.flying.push({ ps: sim.projectiles.slice(-d.pellets), impulse: d.impulse, aimed: (sim.players.get(e.p)?.ads ?? 0) > 0.5 }); this.score.shots++; }
      emit(e);
    };
    for (const l of LANES) this.add({ x: l.x, z: l.z, yaw: 0 }, true);
  }

  /** Once, after sim.addPlayer: where they stand and what they carry. */
  begin(p: Player) {
    this.p = p; this.sim.teleport(p, START.x, START.z);
    if (this.mode === 'tutorial') this.goto(0); else { this.kit(); this.reset(); }
  }

  /** Every tick, straight after sim.step and before sim.events is emptied. */
  tick(input: PlayerInput) {
    const sim = this.sim, p = this.p; if (!p) return;
    sim.phaseT = HOUR;
    // Never worse than a scare.
    if (p.hp < 55) p.hp = 55; p.fire = 0; p.down = 0;
    const { hits, aimed, heads } = this.judge();
    for (const e of sim.events) if (e.t === 'kill' && e.p === p.id) this.score.downs++;
    this.upkeep();
    if (sim.containers[this.yard.loot.id].gone) this.restock(this.yard.loot, true);
    this.restock(this.yard.bench, false); // broken up for planks: another is put back
    if (this.mode === 'range') { this.supply(p, 3, 20); for (const g of p.guns) if (g) g.dirt = 0; return; }
    if (this.finished) { this.supply(p, 1, 1); return; }
    if (this.wait) { if (!--this.wait) this.next(); return; }
    const L = LESSONS[this.index];
    if (this.handed.some(id => p.melee?.id !== id && !p.guns.some(g => g?.def.id === id))) return this.goto(this.index); // gave it away: start the lesson again
    this.supply(p, 1, 1); this.top(L);
    const box = sim.containers[this.yard.loot.id];
    // The lesson's own dead: noted when they burn, and put back if they are all gone before it is done.
    this.lit ||= this.laid.some(id => !!sim.gore.bodies.get(id)?.burn);
    if (L.bodies && !this.laid.some(id => sim.gore.bodies.has(id))) this.lay(L);
    const now: Now = { burning: this.lit, p, i: input, events: sim.events, s: this.s, got: this.got, hits, aimed, heads, boards: sim.st.boardCount(this.yard.board), builds: sim.builds.list.size, searched: box.searched && !box.gone };
    const of = L.of ?? 1;
    this.n = Math.max(0, Math.min(of, L.n(now)));
    if (this.n >= of) { this.done.add(this.index); this.wait = TICKED; }
  }
  signal(s: Signal) { this.got.add(s); }

  /** Tutorial: leave this lesson, go back one, or jump to any. */
  skip() { if (this.mode === 'tutorial' && !this.finished) this.next(); }
  back() { this.goto(this.finished ? LESSONS.length - 1 : this.index - 1); }
  goto(index: number) {
    if (this.mode !== 'tutorial') return;
    this.index = Math.max(0, Math.min(LESSONS.length - 1, Math.trunc(index) || 0));
    this.finished = false; this.wait = 0; this.n = 0; this.s = {}; this.got.clear();
    if (this.p) this.setup(LESSONS[this.index]);
  }
  private next() {
    if (this.index < LESSONS.length - 1) return this.goto(this.index + 1);
    this.finished = true; this.wait = 0;
  }

  /** Range: take a gun from the rack with plenty of ammunition, pick how targets behave, start the score again. */
  gun(id: GunId) {
    const p = this.p; if (!p || id === 'hands') return;
    const g = makeGun(id), slot = g.def.side ? 2 : p.cur < 2 ? p.cur : 0;
    p.guns[slot] = g; p.cur = slot; p.nextGun = -1; p.swap = p.pump = 0; p.reload = null; p.action = null;
    this.supply(p, 3, 20);
  }
  setTargets(k: TargetKind) { this.kind = k; this.slide = 0; }
  reset() { this.score = { shots: 0, hits: 0, heads: 0, downs: 0, best: 0 }; this.streak = 0; this.flying = []; }

  view(): PracticeView {
    let at = 0;
    const chapters = CHAPTERS.map(c => { const a = at; at += c.lessons.length; return { name: c.name, at: a, count: c.lessons.length, done: c.lessons.filter((_, i) => this.done.has(a + i)).length }; });
    const base = { mode: this.mode, n: 0, of: 1, index: 0, total: 0, ticked: false, finished: false, chapters: [] as PracticeView['chapters'], goal: null as PracticeView['goal'], score: { ...this.score }, targets: this.kind };
    if (this.mode === 'range') return { ...base, id: 'range', title: 'Shooting range', text: 'Targets at 8, 15, 25 and 40 m. Take your time.' };
    const l = LESSONS[this.index], tut = { ...base, index: this.index, total: LESSONS.length, chapters };
    if (this.finished) return { ...tut, id: 'done', title: 'All done', text: 'That is everything. Stay and play about for as long as you like.', n: 1, finished: true };
    return { ...tut, id: l.id, title: l.title, text: l.text, n: this.n, of: l.of ?? 1, ticked: this.wait > 0, goal: l.goal ? l.goal(this.s) : null };
  }

  // --- the yard's own housekeeping ---
  /** The standard carbine and pistol, and nothing wrong with you. */
  private kit() {
    const p = this.p!;
    unhurt(p); p.hp = 100; p.bleed = p.pain = p.numb = p.fire = 0; p.stamina = 100; p.light = false;
    p.action = null; p.reload = null; p.open = -1; p.nextGun = -1; p.swap = p.pump = p.useT = 0; p.cur = 0; p.known = 3;
    p.guns = [makeGun('carbine'), null, makeGun('pistol')]; p.melee = makeItem('knife'); p.pack = makeItem('pack2'); p.vest = null;
    p.inv = [...[0, 1, 2].map(() => makeItem('rifleMag')), ...[0, 1, 2].map(() => makeItem('pistolMag')), makeItem('bandage', 2)];
  }
  /** Spare ammunition for whatever is carried: at least `mags` magazines, or `loose` rounds. */
  private supply(p: Player, mags: number, loose: number) {
    for (const g of p.guns) if (g) this.ammo(p, g, mags, loose);
  }
  private ammo(p: Player, g: Gun, mags: number, loose: number) {
    const d = g.def;
    if (d.feed === 'tube') { if (countOf(p.inv, d.ammo) < loose) p.inv.push(makeItem(d.ammo, 30)); return; }
    let have = 0; for (const i of p.inv) if ((i.id === d.ammo || i.id === d.bigMag) && i.rounds! > 0) have++;
    for (; have < mags; have++) p.inv.push(makeItem(d.ammo));
  }
  private top(l: Lesson) {
    const inv = this.p!.inv;
    for (const [id, k] of l.need ?? []) { const have = countOf(inv, id); if (have < k) inv.push(makeItem(id, k - have)); }
  }
  /** Start a lesson from a clean yard. */
  private setup(l: Lesson) {
    const sim = this.sim, y = this.yard, p = this.p!;
    this.kit(); l.setup?.(p);
    this.top(l); this.handed = [p.melee!.id, ...p.guns.flatMap(g => g?.def.id ?? [])];
    sim.ground.length = 0;
    for (const n of sim.nades) sim.world.removeRigidBody(n.body); sim.nades.length = 0;
    for (const b of [...sim.builds.list.values()]) sim.builds.remove(b);
    for (const w of [y.board, y.vault]) { sim.st.setWindow(w, false, w.boards.map(() => 0)); w.boards = []; }
    sim.st.setDoor(y.door, 0, 0, true);
    this.restock(y.loot, true); this.restock(y.bench, false);
    for (const t of this.targets.filter(t => !t.lane)) this.drop(t);
    this.targets = this.targets.filter(t => t.lane);
    for (const t of this.targets) { this.drop(t); this.raise(t); }
    for (const d of l.dummies ?? []) this.add(d, false);
    sim.gore.clear(); sim.corpses.forEach(c => { for (const b of c.bodies ?? []) if (b) sim.world.removeRigidBody(b); }); sim.corpses.length = 0;
    this.lit = false; this.laid = []; this.lay(l);
    this.flying = [];
  }
  private restock(k: Crate, fresh: boolean) {
    let c = this.sim.containers[k.id];
    if (c.gone) { c = this.sim.addContainer(k.kind, k.x, k.z, 0, []); k.id = c.id; } else if (!fresh) return;
    c.items = k.fill(); c.searched = !fresh; this.sim.touched.add(c.id);
  }

  private lay(l: Lesson) { this.laid = (l.bodies ?? []).map(b => this.sim.gore.corpse(b.x, b.z)); }
  private add(d: Dummy, lane: boolean) { const t: Target = { ...d, lane, z_: null, wait: 0, head: 0, hp: 0 }; this.targets.push(t); this.raise(t); }
  private drop(t: Target) { if (t.z_?.alive) this.sim.removeZombie(t.z_); t.z_ = null; t.wait = 0; }
  private raise(t: Target) {
    const z = t.z_ = spawnZombie(this.sim, 'walker', t.x, t.z, false);
    z.yaw = z.pyaw = z.wanderYaw = t.yaw; z.groanT = 1e9; t.head = z.limb.head; t.hp = z.hp;
  }
  /** Which of the shots in the air landed, and on what. A shot counts once, however many pellets it had. */
  private judge() {
    let head = false;
    for (const t of this.targets) if (t.z_) { if (t.z_.limb.head < t.head) head = true; t.head = t.z_.limb.head; }
    let hits = 0, aimed = 0, heads = 0;
    this.flying = this.flying.filter(f => {
      if (f.ps.some(q => q.impulse < f.impulse)) { // only a body halves a bullet's push
        hits++; if (f.aimed) aimed++; if (head) heads++;
        this.score.hits++; if (head) this.score.heads++; this.score.best = Math.max(this.score.best, ++this.streak);
        return false;
      }
      if (f.ps.some(q => this.sim.projectiles.includes(q))) return true;
      this.streak = 0; return false;
    });
    return { hits, aimed, heads };
  }
  /** Targets back on their marks, fallen ones up again, bodies and damage cleared away. */
  private upkeep() {
    const sim = this.sim;
    if (this.kind === 'moving') this.slide += 1 / 60;
    for (const t of this.targets) {
      const z = t.z_;
      if (!z?.alive) { if (++t.wait >= RESPAWN) { t.wait = 0; this.raise(t); } continue; }
      let x = t.x, v = 0;
      if (t.lane && this.kind === 'moving') { // there and back at a walking pace
        const u = (this.slide * PACE / (4 * SWAY) + t.x / 24) % 1, k = u < 0.25 ? 4 * u : u < 0.75 ? 2 - 4 * u : 4 * u - 4;
        x += SWAY * k; v = u < 0.25 || u >= 0.75 ? PACE : -PACE;
      }
      z.px = z.x; z.pz = z.z; z.x = x; z.z = t.z; z.yaw = z.pyaw = z.wanderYaw = t.yaw;
      z.aware = false; z.sus = z.alert = z.ht = z.lost = 0; z.groanT = 1e9;
      z.body.setTranslation({ x, y: 0.9, z: t.z }, true); z.body.setLinvel({ x: v, y: 0, z: 0 }, true);
    }
    if (this.p) this.p.detect = 0;
    for (let i = sim.corpses.length - 1; i >= 0; i--) {
      const c = sim.corpses[i]; if (sim.time - c.born < CORPSE || this.laid.includes(c.zid)) continue;
      if (c.zid) sim.gore.forget(c.zid); // no body, nothing to drag
      for (const b of c.bodies ?? []) if (b) sim.world.removeRigidBody(b);
      sim.corpses.splice(i, 1);
    }
    if (sim.tick % 120 === 0) for (const b of sim.st.blocks) if (!b.alive || b.hp < b.maxHp) sim.st.mend(b.cell);
  }
}
