// Quests: one main quest (find the stolen AI's weights) and side quests you take on when you feel ready.
// Nothing here has a deadline, and ignoring or setting aside a quest never costs anything.
// The main quest is read off the found story (story.ts). Side quests are shared by the squad and decided by the auth copy;
// clients get the whole state whenever `ver` changes. Places come from their own random stream, so no seed's layout moves.
// Texts, numbers and rewards are in quest-data.ts.
import type { Sim } from './sim.ts';
import { AT, LOOK, LOOT, MAIN, MAIN_STEPS, PAGES, QUEST, SIDE } from './quest-data.ts';
import { pay } from './builds.ts';
import { cluttered } from './furniture.ts';
import { ZOMBIES } from './config.ts';
import { gunItem, ITEMS, makeGun, makeItem, stash, type ContainerKind, type Item } from './items.ts';
import { flat } from './levels.ts';
import { Field } from './nav.ts';
import type { Player } from './player.ts';
import { lost, type Radio } from './rescue.ts';
import { Rng } from './rng.ts';
import { cond, endStory, isOpen, markRead, pick, readyEnding, BY_ID, type Note } from './story.ts';
import { DOCS, ENDINGS } from './story-data.ts';
import type { Poi, PoiKind } from './worldgen.ts';
import { spawnZombie, type Zombie } from './zombies.ts';

export type SideId = 'scientist' | 'butcher' | 'ghost' | 'mast';
export const SIDES: SideId[] = ['scientist', 'butcher', 'ghost', 'mast'];
/** Things a quest puts in the world, for the screen to draw and E to work on. Pages are ordinary story pages, not sites.
 *  kill: what is left of something the Butcher caught. prints: its huge tracks, leading along yaw. lair: where it sleeps.
 *  camp: the silent team's camp. mast: the broken radio mast's control box. */
export type SiteKind = 'kill' | 'prints' | 'lair' | 'camp' | 'mast';
export interface Site { id: number; q: SideId; kind: SiteKind; x: number; z: number; yaw: number; poi: number }

/** heard: it is in the log. on: the squad has taken it on, so it is on the map and the screen. step: how far along. */
export interface SideState { heard: boolean; on: boolean; step: number; done: boolean }
export interface QuestWire { side: Record<SideId, SideState>; /** sites already looked at or worked on */ seen: number[]; /** the Butcher's health and last known whereabouts */ hp: number; at: [number, number] | null; /** the day each radio last told of a side quest */ radio: Record<number, number> }

/** One entry of the quest log, ready to show. kind 'story': one of the side stories told in notes, listed from its first page on. */
export interface Card {
  id: string; kind: 'main' | 'side' | 'story'; name: string;
  /** the whole quest in one plain sentence */ goal: string;
  /** what to do now */ now: string;
  /** what has been done and what is next, in order */ steps: { text: string; done: boolean }[];
  /** what it is good for; empty for the main quest and the stories */ reward: string;
  /** a fair warning for a hard one, or empty */ warn: string;
  on: boolean; done: boolean;
  /** where to go now, if the squad knows. r: only somewhere within this many metres */ at: { x: number; z: number; name: string; r?: number } | null;
}

/** A found page of a side quest: which quest, and which page of it. */
const pageOf = (id: string): [SideId, number] | null => { const m = /^q(sci|gst)(\d)$/.exec(id); return m ? [m[1] === 'sci' ? 'scientist' : 'ghost', +m[2]] : null; };
type Spot = { x: number; z: number };
type At = NonNullable<Card['at']>;
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

export class Quests {
  sites: Site[] = []; side = Object.fromEntries(SIDES.map(k => [k, { heard: false, on: false, step: 0, done: false }])) as Record<SideId, SideState>; seen: number[] = [];
  /** Goes up with every change, so the server knows to send it. */
  ver = 0;
  /** The Butcher's health, and where it was last (null: in its lair). */
  hp: number = ZOMBIES.butcher.hp; at: [number, number] | null = null; radio: Record<number, number> = {};
  protected sim: Sim;
  /** The Butcher's zombie while it is awake, the way home it follows, and the ring it was narrowed to (same in every copy). */
  private zid = 0; private home = new Field(); private rings: Spot[] = []; private cache: Spot = { x: 0, z: 0 };
  constructor(sim: Sim) { this.sim = sim; }

  // --- laying it out: once, on the start tile, from its own random stream, the same in every copy ---
  place() {
    const { sim } = this, g = new Rng((sim.seed ^ 0x9e57a11) >>> 0), pois = sim.map.pois.slice(), start = sim.map.start, off = (q: Spot) => gap(q, start);
    const taken: Spot[] = [...sim.story.notes, ...sim.story.extra, ...sim.radios], used = new Set<number>();
    const nearest = (s: Spot) => pois.reduce((a, q) => gap(q, s) < gap(a, s) ? q : a);
    /** A clear spot near c, w half-metres of open ground all round. */
    const spot = (c: Spot, R: number, w: number, outside = true): Spot | null => {
      for (let i = 0; i < 300; i++) {
        const a = g.range(0, 6.283), d = Math.sqrt(g.next()) * R, x = Math.floor((c.x + Math.sin(a) * d) * 2) / 2 + 0.25, z = Math.floor((c.z + Math.cos(a) * d) * 2) / 2 + 0.25;
        if (Math.abs(x) > 250 || Math.abs(z) > 250 || (outside && sim.indoors(x, z))) continue;
        let room = true; for (let v = -w; v <= w && room; v++) for (let u = -w; u <= w && room; u++) room = sim.nav.isOpen(x + u * 0.5, z + v * 0.5);
        if (!room || cluttered(sim, x, z, 0.6) || taken.some(t => gap(t, { x, z }) < 3) || sim.containers.some(k => !k.gone && Math.abs(k.x - x) < 2 && Math.abs(k.z - z) < 2) || sim.cars.some(k => Math.abs(k.x - x) < 4 && Math.abs(k.z - z) < 4)) continue;
        taken.push({ x, z }); return { x, z };
      }
      return null;
    };
    /** A place of one of these kinds that meets `ok`, failing that any that does, failing that the furthest; and a spot in it. */
    const place = (kinds: PoiKind[], ok: (q: Poi) => boolean, w: number, outside = true) => {
      const free = g.shuffle(pois.filter(q => !used.has(q.id))), good = free.filter(ok), order = [...good.filter(q => kinds.includes(q.kind)), ...good.filter(q => !kinds.includes(q.kind)), ...free.sort((a, b) => off(b) - off(a))];
      for (const q of order) { const s = spot(q, Math.min(26, Math.max(10, q.r)), w, outside); if (s) { used.add(q.id); return { q, ...s }; } }
      const q = pois[0], s = sim.openNear(q.x, q.z); return { q, ...s };
    };
    const site = (q: SideId, kind: SiteKind, s: Spot, yaw = g.range(0, 6.283)) => { const t: Site = { id: this.sites.length, q, kind, x: s.x, z: s.z, yaw, poi: nearest(s).id }; this.sites.push(t); return t; };
    const note = (q: 'scientist' | 'ghost', k: number, s: Spot, poi: number, names: Record<string, string>) => {
      const d = { ...PAGES[q][k] }; d.text = d.text.replace(/\{(\w+)\}/g, (m, n: string) => names[n] ?? m); d.at = [sim.map.pois[poi].kind];
      sim.story.docs.set(d.id, d); sim.story.extra.push({ id: d.id, x: s.x, z: s.z, poi });
    };

    // The lair first, as far out as the tile allows, and what it left lying around its ground.
    const L = place(AT.lair, q => off(q) >= QUEST.butcher.far && sim.radios.every(r => gap(r, q) > 60), 3);
    site('butcher', 'lair', L);
    const a0 = g.range(0, 6.283), [near, far] = QUEST.butcher.kill;
    for (let k = 0; k < 3; k++) {
      let s: Spot | null = null;
      for (let i = 0; !s && i < 24; i++) { const a = a0 + k * 2.094 + g.range(-0.3, 0.3) + i * 0.53, d = g.range(near, far), c = { x: L.x + Math.sin(a) * d, z: L.z + Math.cos(a) * d }; if (Math.abs(c.x) < 235 && Math.abs(c.z) < 235) s = spot(c, 18, 2); }
      s ??= sim.openNear(L.x + Math.sin(a0 + k * 2.094) * 30, L.z + Math.cos(a0 + k * 2.094) * 30);
      const yaw = Math.atan2(L.x - s.x, L.z - s.z); site('butcher', 'kill', s, yaw);
      for (const f of [0.3, 0.55]) { const p = spot({ x: s.x + (L.x - s.x) * f, z: s.z + (L.z - s.z) * f }, 8, 1); if (p) site('butcher', 'prints', p, Math.atan2(L.x - p.x, L.z - p.z)); }
    }
    this.rings = QUEST.butcher.rings.map(r => { const a = g.range(0, 6.283), d = Math.sqrt(g.next()) * r * 0.7; return { x: L.x + Math.sin(a) * d, z: L.z + Math.cos(a) * d }; });

    // The silent team: their camp with the first page in it, the second and their box a walk away.
    const C = place(AT.camp, q => off(q) >= 110 && gap(q, L) > 100, 3);
    site('ghost', 'camp', C);
    const p0 = spot(C, 4, 1) ?? sim.openNear(C.x + 2, C.z); note('ghost', 0, p0, C.q.id, {});
    let p1: Spot | null = null; for (let i = 0; !p1 && i < 24; i++) { const a = g.range(0, 6.283), d = g.range(35, 70); p1 = spot({ x: C.x + Math.sin(a) * d, z: C.z + Math.cos(a) * d }, 10, 2); }
    p1 ??= sim.openNear(C.x + 12, C.z); note('ghost', 1, p1, nearest(p1).id, {});
    let box: Spot | null = null; for (let i = 0; !box && i < 12; i++) { const a = g.range(0, 6.283), d = g.range(3.2, 5); box = spot({ x: p1.x + Math.sin(a) * d, z: p1.z + Math.cos(a) * d }, 0.8, 2); }
    this.cache = box ?? sim.openNear(p1.x + 1.5, p1.z);

    // The doctor: three places, each page naming the next.
    const docs: { q: Poi; x: number; z: number }[] = [];
    for (let k = 0; k < 3; k++) docs.push(place(AT.scientist, q => (k ? off(q) >= 90 : off(q) >= 50 && off(q) <= 200) && docs.every(d => gap(d, q) > 70), 1, false));
    docs.forEach((d, k) => note('scientist', k, d, d.q.id, { next: docs[k + 1]?.q.name ?? '', here: d.q.name }));

    const M = place(AT.mast, q => off(q) >= 90 && gap(q, L) > 110, 3);
    site('mast', 'mast', M, 0);
    sim.stream.addSolid({ x: M.x, z: M.z, yaw: 0, mat: 'metal', kind: 'static', boxes: [[0.4, 0.6, 0.25, 0.6]], look: 'quest' });
  }

  // --- the log ---
  private noteAt(id: string): At | null {
    const s = this.sim.story, n = s.notes.find(n => n.id === id) ?? s.extra.find(n => n.id === id);
    return n ? { x: n.x, z: n.z, name: this.sim.map.pois[n.poi]?.name ?? '' } : null;
  }
  private siteAt(s: Site, name?: string): At { return { x: s.x, z: s.z, name: name ?? this.sim.map.pois[s.poi]?.name ?? '' }; }
  private site(kind: SiteKind) { return this.sites.find(s => s.kind === kind)!; }
  /** The first main step not done, or the number of steps once the story is over. */
  private mainStep() {
    const s = this.sim.story; if (s.ended) return MAIN_STEPS.length;
    return MAIN_STEPS.findIndex(m => m.id === '' ? !s.read.some(id => BY_ID.get(id)?.act === 1) : m.id === 'weights' ? !s.flags.weights : m.id === 'end' ? true : !s.read.includes(m.id));
  }
  /** The open page that moves step k on: the page itself, what it waits for, or any open main page. */
  private lead(k: number): At | null {
    const { sim } = this, m = MAIN_STEPS[k];
    if (m.id === 'weights') return this.noteAt('drive');
    if (m.id === 'end') { const r = [...sim.radios].sort((a, b) => gap(a, sim.map.start) - gap(b, sim.map.start))[0]; return r ? { x: r.x, z: r.z, name: 'A radio' } : null; }
    const notes = sim.story.notes.filter(n => { const d = BY_ID.get(n.id); return d && isOpen(sim, d); });
    const best = (l: Note[]) => l.sort((a, b) => (BY_ID.get(a.id)!.hidden ? 1 : 0) - (BY_ID.get(b.id)!.hidden ? 1 : 0) || gap(a, sim.map.start) - gap(b, sim.map.start))[0];
    let found: Note | undefined;
    const seen = new Set<string>(), queue = [m.id || ''];
    if (!m.id) found = best(notes.filter(n => BY_ID.get(n.id)!.act === 1));
    while (!found && queue.length) {
      const id = queue.shift()!, d = BY_ID.get(id); if (!d || seen.has(id)) continue; seen.add(id);
      found = notes.find(n => n.id === id);
      queue.push(...(d.needs ?? []).filter(n => !sim.story.read.includes(n)), ...(d.any && !d.any.some(n => sim.story.read.includes(n)) ? d.any : []));
    }
    found ??= best(notes.filter(n => BY_ID.get(n.id)!.act > 0));
    return found ? this.noteAt(found.id) : null;
  }
  private main(): Card {
    const k = this.mainStep(), over = k >= MAIN_STEPS.length, at = over ? null : this.lead(k);
    const steps = MAIN_STEPS.slice(0, k + 1).map((m, i) => ({ text: i < k ? m.done : m.now, done: i < k }));
    return { id: 'main', kind: 'main', name: MAIN.name, goal: MAIN.goal, now: over ? MAIN.over : at ? MAIN_STEPS[k].now : MAIN.nothing, steps, reward: '', warn: '', on: true, done: over, at };
  }
  /** Where a side quest leads right now. */
  private target(id: SideId): At | null {
    const st = this.side[id]; if (st.done) return null;
    switch (id) {
      case 'scientist': return this.noteAt(PAGES.scientist[st.step]?.id);
      case 'ghost': { const camp = this.site('camp'); return !st.step && !this.used(camp) ? this.siteAt(camp) : this.noteAt(PAGES.ghost[st.step]?.id); }
      case 'mast': return this.siteAt(this.site('mast'), 'Radio mast');
      case 'butcher': {
        if (st.step >= 3) return this.siteAt(this.site('lair'), 'The lair');
        if (st.step) return { ...this.rings[st.step - 1], name: 'The Butcher, somewhere here', r: QUEST.butcher.rings[st.step - 1] };
        const k = this.sites.find(s => s.kind === 'kill' && !this.used(s)); return k ? this.siteAt(k, 'Something it killed') : null;
      }
    }
  }
  private card(id: SideId): Card {
    const st = this.side[id], d = SIDE[id], list: [string, boolean][] = [];
    if (id === 'scientist') list.push(['Find the doctor’s first notes', st.step > 0], ['Follow them to the next place', st.step > 1], ['Read the last page', st.step > 2]);
    else if (id === 'ghost') list.push(['Find the silent team’s camp', st.step > 0 || this.used(this.site('camp'))], ['Read what they wrote there', st.step > 0], ['Find where they went', st.step > 1]);
    else if (id === 'mast') list.push(['Bring a battery and 4 scrap to the mast, and fit them', st.done]);
    else list.push(['Look at something it killed', st.step > 0], ['Look at a second, to narrow it down', st.step > 1], ['Look at a third, to find the lair', st.step > 2], ['Kill the Butcher', st.done]);
    if (st.done) for (const l of list) l[1] = true;
    const k = list.findIndex(l => !l[1]), steps = list.slice(0, k < 0 ? list.length : k + 1).map(([text, done]) => ({ text, done }));
    let now = k < 0 ? d.done : list[k][0];
    if (id === 'butcher' && !st.done && st.step > 0 && st.step < 3) { const s = this.sites.find(s => s.kind === 'kill' && !this.used(s)); if (s) now += `. One is near ${this.sim.map.pois[s.poi].name}`; }
    return { id, kind: 'side', name: d.name, goal: d.goal, now, steps, reward: d.reward, warn: d.warn, on: st.on, done: st.done, at: st.on ? this.target(id) : null };
  }
  /** The side stories told in notes: one card for each that has a page read. */
  private stories(): Card[] {
    const { sim } = this, out: Card[] = [], ids = new Set(sim.story.read.filter(id => id.startsWith('sq')).map(id => id.slice(0, id.lastIndexOf('_'))));
    for (const q of ids) {
      const pages = []; for (let i = 0, d; (d = sim.story.docs.get(`${q}_${i}`)); i++) pages.push(d);
      if (!pages.length) continue;
      const k = pages.findIndex(d => !sim.story.read.includes(d.id)), done = k < 0, title = pages[0].side!.title;
      const steps = pages.slice(0, done ? pages.length : k).map(d => ({ text: `Read “${d.title}”`, done: true }));
      if (!done) steps.push({ text: 'Find the next page', done: false });
      out.push({ id: q, kind: 'story', name: title, goal: 'Find out how it ends.', now: done ? 'You know how it ended' : 'Find the next page', steps, reward: 'Something hidden at the end', warn: '', on: !done, done, at: done ? null : this.noteAt(pages[k].id) });
    }
    return out;
  }
  /** The quest log: main first, then side quests heard of, then side stories. Cheap enough to call a few times a second, not every frame. */
  cards(): Card[] { return this.sim.endless ? [this.main(), ...SIDES.filter(k => this.side[k].heard).map(k => this.card(k)), ...this.stories()] : []; }
  /** Is this site there to be seen (a repaired mast stays, prints can go)? */
  shown(s: Site): boolean { return s.kind !== 'prints' && s.kind !== 'kill' ? true : !this.side.butcher.done; }
  /** Has it been looked at, or repaired? */
  used(s: Site): boolean { return this.seen.includes(s.id); }
  /** Is there anything for E to do here? */
  usable(s: Site) { return !this.side[s.q].done && !this.used(s); }

  // --- hearing of one and taking it on ---
  /** Would this radio tell of a side quest now? Rescue calls and endings come first. */
  onAir(r: Radio): boolean { const { sim } = this; return sim.endless && !sim.call && !lost(sim).length && !readyEnding(sim) && this.radio[r.id] !== sim.day && SIDES.some(k => !this.side[k].heard); }
  listen(r: Radio) {
    const { sim } = this; if (!this.onAir(r)) return;
    const id = new Rng((sim.seed ^ Math.imul(r.id + 1, 0x3c6ef372) ^ Math.imul(sim.day, 0x1b873593)) >>> 0).pick(SIDES.filter(k => !this.side[k].heard));
    this.radio[r.id] = sim.day; sim.emit({ t: 'sound', id: 'radio', x: r.x, z: r.z }); this.hear(id, SIDE[id].radio);
  }
  private hear(id: SideId, small = 'Added to your log') {
    const s = this.side[id]; if (s.heard) return;
    s.heard = true; this.ver++; if (!s.done) this.sim.banner(SIDE[id].name, small);
  }
  /** Take it on (map, compass, screen) or set it aside. Costs nothing either way. */
  take(id: SideId, on: boolean) {
    const s = SIDES.includes(id) ? this.side[id] : null; if (!s || typeof on !== 'boolean' || !s.heard || s.done || s.on === on) return false;
    s.on = on; this.ver++; if (on) this.reveal(id); return true;
  }
  /** Mark the place it leads to on the map, once the squad has taken it on. A ring is not a place. */
  private reveal(id: SideId) {
    const t = this.target(id); if (!t || t.r) return;
    const q = this.sim.map.pois.reduce((a, q) => gap(q, t) < gap(a, t) ? q : a); this.know(q);
  }
  private know(q: Poi) { if (!q.known) { q.known = true; this.sim.emit({ t: 'poi', id: q.id }); } }
  private moved(id: SideId) { this.ver++; if (this.side[id].on) this.reveal(id); }

  // --- doing it ---
  /** A page was read (story.ts calls this on the auth copy). */
  read(id: string) {
    const p = pageOf(id); if (!p) return;
    const [q, k] = p, s = this.side[q]; if (s.done) return;
    this.hear(q); s.step = Math.max(s.step, k + 1); this.moved(q);
    if (s.step >= PAGES[q as 'scientist' | 'ghost'].length) this.finish(q);
  }
  /** Each second or so of repair work makes a noise. */
  working(id: number) { const s = this.sites[id]; if (s?.kind === 'mast' && this.sim.tick % 60 === 0) { this.sim.noise(s.x, s.z, QUEST.noise); this.sim.emit({ t: 'break', x: s.x, y: 0.9, z: s.z, mat: 'metal', size: 0.2 }); } }
  /** E on a site has run its time. */
  act(p: Player, id: number) {
    const { sim } = this, s = this.sites[id]; if (!sim.auth || !s || !this.usable(s) || Math.hypot(s.x - p.x, s.z - p.z) > 2.4) return;
    const say = (text: string) => sim.emit({ t: 'msg', p: p.id, text }), st = this.side[s.q];
    if (s.kind === 'mast') {
      if (!pay([p.inv], QUEST.parts)) { say(LOOK.parts); return; }
      this.seen.push(id); this.hear('mast'); st.step = 1; say(LOOK.fitted); this.finish('mast'); return;
    }
    this.seen.push(id); this.hear(s.q);
    if (s.kind === 'kill') { const n = this.sites.filter(q => q.kind === 'kill' && this.used(q)).length; st.step = Math.max(st.step, n); say(LOOK.kill[(n - 1) % LOOK.kill.length]); }
    else { if (s.kind === 'lair') st.step = 3; say(s.kind === 'lair' ? LOOK.lair : s.kind === 'camp' ? LOOK.camp : LOOK.prints); }
    this.moved(s.q);
  }
  /** Done: the unlock is the done flag itself (recipesFor), plus whatever lies there to take. */
  private finish(id: SideId, where?: Spot) {
    const { sim } = this, s = this.side[id]; if (s.done) return;
    s.done = s.heard = true; s.on = false; this.ver++;
    let small = 'A new recipe at the workbench';
    if (id === 'ghost') { this.box('gunlocker', this.cache, this.loot('ghost')); small = 'Their box is close by. A new recipe too'; }
    else if (id === 'butcher') { const at = where ?? this.site('lair'); this.box('duffel', sim.openNear(at.x, at.z), this.loot('butcher')); small = 'It was dragging a bag. A new recipe too'; this.calm(); }
    else if (id === 'mast') { for (const q of sim.map.pois) if (Math.abs(q.x) < 256 && Math.abs(q.z) < 256) this.know(q); small = 'Every place around here is on your map'; }
    sim.banner(SIDE[id].done, small);
  }
  private box(kind: ContainerKind, at: Spot, items: Item[]) { const c = this.sim.addContainer(kind, at.x, at.z, 0, items); this.sim.emit({ t: 'container', c }); }
  private loot(k: 'butcher' | 'ghost') {
    const g = new Rng((this.sim.seed ^ (k === 'ghost' ? 0x6057 : 0xb07c)) >>> 0), l = LOOT[k], out: Item[] = [], gun = makeGun(g.pick(l.guns)), am = gun.def.ammo;
    stash(out, gunItem(gun)); if (ITEMS[am].mag) for (let i = 0; i < 2; i++) stash(out, makeItem(am)); else stash(out, makeItem(am, 20));
    for (const [id, n] of l.items) { if (ITEMS[id].stack > 1) stash(out, makeItem(id, n)); else for (let i = 0; i < n; i++) stash(out, makeItem(id)); }
    return out;
  }

  // --- the Butcher ---
  private beast() { return this.zid ? this.sim.zombies.find(z => z.id === this.zid) : undefined; }
  /** Take the quest's Butcher out of the world. */
  private calm() { const z = this.beast(); if (z) this.sim.removeZombie(z); this.zid = 0; }
  /** It is being streamed out (stream.ts): keep its wounds and where it was. */
  stored(z: Zombie) { this.keep(z); this.zid = 0; }
  private keep(z: Zombie) {
    const x = flat(z.x), at = this.at; if (z.hp === this.hp && at && Math.hypot(at[0] - x, at[1] - z.z) < 4) return;
    this.hp = z.hp; this.at = [x, z.z]; this.ver++;
  }
  update(_dt: number) {
    const { sim } = this; if (!sim.auth || !sim.endless || sim.over || this.side.butcher.done) return;
    const lair = this.site('lair'), z = this.beast(), B = QUEST.butcher;
    if (z) {
      const out = gap({ x: flat(z.x), z: z.z }, lair);
      if (!z.home && out > B.territory) { sim.nav.compute(this.home, lair.x, lair.z); z.home = this.home; }
      else if (z.home && out < B.territory * 0.5) z.home = undefined;
      if (z.home) { z.aware = z.sees = z.trek = false; z.sus = z.alert = z.ht = z.hunt = z.lost = 0; if (sim.tick % 240 === 0) sim.nav.compute(this.home, lair.x, lair.z); }
      if (sim.tick % 30 === 0) this.keep(z);
      if (z.aware && sim.tick % 540 === 0) sim.emit({ t: 'sound', id: 'butcher', x: z.x, z: z.z });
      return;
    }
    if (sim.tick % 20) return;
    let at: Spot = this.at && gap({ x: this.at[0], z: this.at[1] }, lair) < B.territory ? { x: this.at[0], z: this.at[1] } : lair;
    const near = (q: Spot) => Math.min(1e9, ...sim.focus().map(p => gap({ x: flat(p.x), z: p.z }, q)));
    if (near(at) > B.wake) return;
    if (near(at) < 14) { const s = sim.findSpot(at.x, at.z, 16, 28); if (!s) return; at = s; } // never out of thin air at your side
    const b = spawnZombie(sim, 'butcher', at.x, at.z, false); b.lair = true; b.hp = this.hp; this.zid = b.id;
  }
  /** Something died. Only the one from the lair counts. */
  killed(z: Zombie) { if (!z.lair || !this.sim.auth) return; this.zid = 0; this.hp = 0; this.finish('butcher', { x: flat(z.x), z: z.z }); }

  // --- dev tools and co-op ---
  /** Dev tools. a: 'hear', 'take', 'reset', 'main' or a side quest, then b: 'go', 'next', 'win' or, for the Butcher, 'weak'. */
  dev(p: Player, a: string, b?: string) {
    const { sim } = this; if (!sim.endless) return;
    if (a === 'hear') for (const k of SIDES) this.hear(k);
    else if (a === 'take') for (const k of SIDES) { this.hear(k); this.take(k, true); }
    else if (a === 'reset') this.reset();
    else if (a === 'butcher' && b === 'weak') { this.hp = 60; const z = this.beast(); if (z) z.hp = 60; this.ver++; }
    else if (a === 'main') {
      const m = MAIN_STEPS[this.mainStep()]; if (!m) return;
      if (m.id === 'weights') { sim.story.flags.weights = 0; if (!pick(sim, 'drive', 0, p.id)) sim.story.flags.weights = 1; }
      else if (m.id === 'end') endStory(sim, (ENDINGS.find(e => cond(sim, e.when)) ?? ENDINGS[ENDINGS.length - 1]).id);
      else markRead(sim, m.id || DOCS.find(d => d.act === 1)!.id, p.id);
    } else if (SIDES.includes(a as SideId)) {
      const id = a as SideId, st = this.side[id];
      if (b === 'go') { const t = this.target(id); if (t) { const s = sim.openNear(t.x + 1.4, t.z); sim.teleport(p, s.x, s.z); } return; }
      this.hear(id); if (st.done) return;
      if (b === 'win') { if (id === 'scientist' || id === 'ghost') for (const d of PAGES[id]) markRead(sim, d.id, p.id); this.finish(id, id === 'butcher' ? { x: p.x, z: p.z } : undefined); }
      else if (b === 'next') {
        if (id === 'mast') { for (const [k, n] of Object.entries(QUEST.parts)) stash(p.inv, makeItem(k as 'scrap', n)); return; }
        if (id === 'butcher') { const s = this.sites.find(s => s.kind === 'kill' && !this.used(s)) ?? this.site('lair'); if (!this.used(s)) { this.seen.push(s.id); st.step = s.kind === 'lair' ? 3 : Math.min(3, st.step + 1); this.moved(id); } }
        else if (id === 'ghost' && !st.step && !this.used(this.site('camp'))) { this.seen.push(this.site('camp').id); this.moved(id); }
        else markRead(sim, PAGES[id][st.step].id, p.id);
      }
    }
  }
  /** Dev tools: as if none of it had happened. */
  private reset() {
    this.calm(); for (const k of SIDES) Object.assign(this.side[k], { heard: false, on: false, step: 0, done: false });
    this.seen = []; this.radio = {}; this.at = null; this.hp = ZOMBIES.butcher.hp; this.forget(); this.ver++;
  }
  /** Pages past where a quest has got to are unread (only a reset can make that so). */
  private forget() { this.sim.story.read = this.sim.story.read.filter(id => { const p = pageOf(id); return !p || p[1] < this.side[p[0]].step || this.side[p[0]].done; }); }
  wire(): QuestWire { return { side: Object.fromEntries(SIDES.map(k => [k, { ...this.side[k] }])) as Record<SideId, SideState>, seen: this.seen.slice(), hp: this.hp, at: this.at, radio: { ...this.radio } }; }
  sync(w: QuestWire) {
    const back = SIDES.some(k => w.side[k].step < this.side[k].step);
    for (const k of SIDES) Object.assign(this.side[k], w.side[k]);
    this.seen = w.seen.slice(); this.hp = w.hp; this.at = w.at; this.radio = { ...w.radio }; if (back) this.forget(); this.ver++;
  }
}

/** Is there a good signal here (the mast repaired)? For a sat phone, later. */
export const signalGood = (sim: Sim) => sim.quests.side.mast.done;
