// The found story: journals, tapes, letters and radio logs lying in the world, read with E.
// Nothing here is a quest box. Reading opens new pages somewhere else on the map; a few pages ask
// you to choose; the radio can end it. Ignore all of it and the game is the same game.
// Story state is shared by the squad (anyone reading a page reads it for everyone) and decided by
// the auth copy; clients mirror it from 'story' / 'pick' / 'ending' events and the full snapshot.
import type { Sim } from './sim.ts';
import type { PoiKind } from './worldgen.ts';
import { Rng } from './rng.ts';
import { makeItem, type ContainerKind, type ItemId } from './items.ts';
import { DOCS, ENDINGS } from './story-data.ts';

export type Form = 'journal' | 'letter' | 'note' | 'tape' | 'radio' | 'photo' | 'report' | 'scrawl';
/** A choice offered at the bottom of a page. Each option sets flags; `text` is the line shown after. */
export interface Choice { q: string; opts: { label: string; set: Record<string, number>; text: string }[] }
export interface Doc {
  id: string; form: Form; title: string; by: string; date?: string; text: string;
  /** Where it lies: a kind of place (first match on the starting map, in order), with a fallback. */
  at: PoiKind[];
  /** Pages that must be read first. Any one of `any` is enough as well. */
  needs?: string[]; any?: string[];
  /** Flag conditions (see `cond`), e.g. 'spared' or '!burned&day>=3'. */
  when?: string;
  /** Pages with the same spot share one place (a character's home). Defaults to the page's own id. */
  spot?: string;
  /** Not marked on the map when it opens: found only by walking in. */
  hidden?: boolean;
  /** Flags set on reading. */
  set?: Record<string, number>;
  choice?: Choice;
  /** Which act of the story it belongs to (for the journal's order). Side pages use 0. */
  act: number;
  /** Illustration shown at the top of the page, relative to public/ (e.g. 'story/barn.webp'). */
  img?: string;
  /** Side content (src/sim/side.ts): which side story it belongs to, for the journal. */
  side?: { q: string; title: string };
  /** Side content: a cache that appears when this page is read (the auth copy makes it; clients get it as a box). */
  reward?: Reward;
}
export interface Reward { kind: ContainerKind; x: number; z: number; yaw: number; items: [ItemId, number][]; label: string }
/** A card: a line of text, or a line shown only when the condition holds. */
export type Card = string | { if: string; text: string };
export interface Ending { id: string; title: string; when: string; cards: Card[]; stay?: boolean; /** Banner when the radio call starts. */ call?: string; /** Dim background behind the cards, relative to public/. */ img?: string }

export interface Note { id: string; x: number; z: number; poi: number }
export interface Story {
  notes: Note[]; read: string[]; flags: Record<string, number>; ended: string;
  /** Side pages lying in the world, added as each map tile is built (the same on every copy). */
  extra: Note[];
  /** Side pages by id: made per tile from the seed, so every copy has the same ones. */
  docs: Map<string, Doc>;
  /** Side caches already made (auth only; not on the wire: the boxes travel as boxes). */
  paid: string[];
}

export const BY_ID = new Map(DOCS.map(d => [d.id, d]));
export const newStory = (): Story => ({ notes: [], read: [], flags: {}, ended: '', extra: [], docs: new Map(), paid: [] });
/** Ids of side pages: sq<ti>_<tj>_<quest>_<step> and sl<ti>_<tj>_<n> made per tile, qsci<k> and qgst<k> of the side quests (quest-data.ts). */
export const SIDE_ID = /^(s[ql]-?\d+_-?\d+_\d+(_\d+)?|q(sci|gst)\d)$/;
/** Any page, main story or side. */
export const docOf = (sim: Sim, id: string) => BY_ID.get(id) ?? sim.story.docs.get(id);

/** 'a&!b&day>=3&kills<200': all parts must hold. Unknown flags are 0. */
export function cond(sim: Sim, s: string | undefined): boolean {
  if (!s) return true;
  const f = sim.story.flags, val = (k: string) => k === 'day' ? sim.day : k === 'kills' ? sim.kills : k === 'read' ? sim.story.read.length : f[k] ?? 0;
  return s.split('&').every(part => {
    const t = part.trim(), m = /^([a-z0-9_]+)\s*(>=|<=|>|<|=)\s*(-?\d+)$/i.exec(t);
    if (m) { const v = val(m[1]), n = +m[3]; return m[2] === '>=' ? v >= n : m[2] === '<=' ? v <= n : m[2] === '>' ? v > n : m[2] === '<' ? v < n : v === n; }
    return t.startsWith('!') ? !val(t.slice(1)) : !!val(t);
  });
}

/** Can this page be found right now? */
export function isOpen(sim: Sim, d: Doc) {
  const r = sim.story.read;
  return !r.includes(d.id) && (d.needs ?? []).every(n => r.includes(n)) && (!d.any || d.any.some(n => r.includes(n))) && cond(sim, d.when);
}

/** Lay every page in a clear spot of its place on the starting map. Its own random stream: the world layout never moves. */
export function placeStory(sim: Sim) {
  const rng = new Rng((sim.seed ^ 0x5709e1) >>> 0), pois = sim.map.pois, used: { x: number; z: number }[] = [];
  const home = pois.find(p => p.kind === 'town') ?? pois[0], spots = new Map<string, number>(), load = new Map<number, number>();
  const far = (p: { x: number; z: number }) => home ? Math.hypot(p.x - home.x, p.z - home.z) : 0;
  for (const d of DOCS) {
    const key = d.spot ?? d.id;
    let q = spots.has(key) ? pois[spots.get(key)!] : undefined;
    if (!q) {
      const l = d.at.map(k => pois.filter(p => p.kind === k)).find(l => l.length);
      // Least-used place of that kind; early acts take the nearest, later ones go further out.
      q = l ? l.slice().sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || (d.act >= 3 ? far(b) - far(a) : far(a) - far(b)))[0] : pois[rng.int(pois.length)];
      if (!q) continue;
      spots.set(key, q.id); load.set(q.id, (load.get(q.id) ?? 0) + 1);
    }
    let best: { x: number; z: number; s: number } | null = null;
    for (let k = 0; k < 60; k++) {
      const a = rng.range(0, 6.283), rr = rng.range(1, Math.min(14, q.r)), x = q.x + Math.sin(a) * rr, z = q.z + Math.cos(a) * rr;
      if (!sim.nav.isOpen(x, z)) continue;
      const crowd = used.reduce((m, u) => Math.min(m, Math.hypot(u.x - x, u.z - z)), 99);
      const box = sim.containers.some(c => Math.abs(c.x - x) < 1.6 && Math.abs(c.z - z) < 1.6);
      const s = (sim.indoors(x, z) ? 0 : 6) + rr * 0.15 + (crowd < 2.5 ? 20 : 0) + (box ? 10 : 0);
      if (!best || s < best.s) best = { x, z, s };
    }
    const spot = best ?? { x: q.x, z: q.z };
    used.push(spot); sim.story.notes.push({ id: d.id, x: spot.x, z: spot.z, poi: q.id });
  }
}

/** Notes lying in the world that can be picked up now. */
export const openNotes = (sim: Sim) => {
  const out: Note[] = [];
  for (const l of [sim.story.notes, sim.story.extra]) for (const n of l) { const d = docOf(sim, n.id); if (d && isOpen(sim, d)) out.push(n); }
  return out;
};

/** A page was read (auth decides; clients replay the event). Returns the places that just got a new page. */
export function markRead(sim: Sim, id: string, by = -1) {
  const s = sim.story, d = docOf(sim, id);
  if (s.read.includes(id)) return [];
  // A side page from a tile this copy hasn't built yet: remember it was read.
  if (!d) { if (SIDE_ID.test(id)) s.read.push(id); return []; }
  const before = new Set(openNotes(sim).map(n => n.id));
  s.read.push(id); Object.assign(s.flags, d.set ?? {});
  const fresh = openNotes(sim).filter(n => !before.has(n.id) && !docOf(sim, n.id)!.hidden);
  if (sim.auth) {
    sim.emit({ t: 'story', id, p: by });
    const places = [...new Set(fresh.map(n => n.poi))];
    for (const pid of places) { const q = sim.map.pois[pid]; if (q && !q.known) { q.known = true; sim.emit({ t: 'poi', id: pid }); } }
    if (places.length) sim.banner(d.side ? 'A side lead' : 'A new lead', places.map(pid => sim.map.pois[pid]?.name).filter(Boolean).join(', ') + '. Marked on your map');
    if (d.reward && !s.paid.includes(id)) payReward(sim, id, d.reward);
    sim.quests.read(id);
  }
  return fresh;
}
/** A side story's cache: made once by the auth copy, sent to clients like any new box. */
function payReward(sim: Sim, id: string, w: Reward) {
  sim.story.paid.push(id);
  const c = sim.addContainer(w.kind, w.x, w.z, w.yaw, w.items.map(([k, n]) => makeItem(k, n)));
  sim.emit({ t: 'container', c });
  sim.banner(w.label, 'Close by. Search it');
}

/** Someone chose an option on a page they have read. Once per page, for the whole squad. */
export function pick(sim: Sim, id: string, k: number, by = -1) {
  const d = docOf(sim, id), key = 'pick_' + id;
  if (!d?.choice || !sim.story.read.includes(id) || key in sim.story.flags) return false;
  const o = d.choice.opts[k]; if (!o) return false;
  sim.story.flags[key] = k; Object.assign(sim.story.flags, o.set);
  if (sim.auth) { sim.emit({ t: 'pick', id, k, p: by }); unlockAfterPick(sim); }
  return true;
}
/** A pick can open pages too (flags in `when`): mark them like a read would. */
function unlockAfterPick(sim: Sim) {
  const places = [...new Set(openNotes(sim).filter(n => !docOf(sim, n.id)!.hidden).map(n => n.poi))].filter(pid => !sim.map.pois[pid]?.known);
  for (const pid of places) { sim.map.pois[pid].known = true; sim.emit({ t: 'poi', id: pid }); }
  if (places.length) sim.banner('A new lead', places.map(pid => sim.map.pois[pid].name).join(', ') + '. Marked on your map');
}

/** The ending the radio would bring right now, if any: the first whose condition holds. */
export const readyEnding = (sim: Sim) => sim.story.ended ? null : ENDINGS.find(e => cond(sim, e.when)) ?? null;

/** Lines of an ending's cards that apply to this run. */
export const cardsOf = (sim: Sim, e: Ending) => e.cards.flatMap(c => typeof c === 'string' ? [c] : cond(sim, c.if) ? [c.text] : []);

export function endStory(sim: Sim, id: string) {
  if (sim.story.ended) return;
  sim.story.ended = id;
  if (sim.auth) sim.emit({ t: 'ending', id });
}

/** For the full snapshot and late joiners. */
export const storyWire = (sim: Sim) => ({ read: sim.story.read.slice(), flags: { ...sim.story.flags }, ended: sim.story.ended });
export function applyStoryWire(sim: Sim, w: { read: string[]; flags: Record<string, number>; ended: string } | undefined) {
  if (!w) return;
  sim.story.read = w.read.filter(id => BY_ID.has(id) || SIDE_ID.test(id)); sim.story.flags = { ...w.flags }; sim.story.ended = w.ended || '';
}
