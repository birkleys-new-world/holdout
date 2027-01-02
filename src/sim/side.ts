// Side stories and side lore: short chains of pages about ordinary people, and loose scraps of paper, made for
// every map tile from the seed. Each tile rolls its own people, places and details, so no two tiles read alike.
// Everything here comes from its own random stream per (seed, tile, salt): it never draws from the world's, so
// no seed's layout moves, and every copy (host, co-op clients) makes the same pages with the same ids.
// Templates and name pools live in side-data.ts.
import type { Sim } from './sim.ts';
import type { Poi, PoiKind } from './worldgen.ts';
import type { Container } from './sim.ts';
import { Rng } from './rng.ts';
import { tileSeed } from './tiles.ts';
import type { Doc, Note } from './story.ts';
import { FEMALE, FOREIGN, HERDERS, LORE, MALE, ORD, QUESTS, SURNAMES, TOWNS, type Gender, type LoreT, type QuestT, type StepT } from './side-data.ts';

/** A random stream for side content on tile (ti, tj). `salt` keeps each quest and note on its own stream. */
export const sideRng = (seed: number, ti: number, tj: number, salt: number) => new Rng(tileSeed((seed ^ Math.imul(salt + 1, 0x51de5eed) ^ 0x2c1b3c6d) >>> 0, ti, tj) ^ 0x9e3779b9);

export const fill = (s: string, ctx: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => ctx[k] ?? m);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fem = (s: string) => s + 'a';

/** People for one page or chain: the main character (by gender), relatives and neighbours, numbers and winters. */
export function people(r: Rng, who: Gender, sur: 'ru' | 'herder' | 'foreign' = 'ru', town = ''): Record<string, string> {
  const father = r.pick(MALE), me = who === 'm' ? r.pick(MALE) : r.pick(FEMALE), s = r.pick(sur === 'herder' ? HERDERS : SURNAMES);
  const pick2 = (l: string[][]) => { let v = r.pick(l); for (let k = 0; k < 4 && v === me; k++) v = r.pick(l); return v; };
  const son = pick2(MALE), daughter = pick2(FEMALE), spouse = who === 'm' ? r.pick(FEMALE) : r.pick(MALE);
  const brother = pick2(MALE), sister = pick2(FEMALE), friend = r.pick(MALE), friendF = r.pick(FEMALE);
  const n = r.pick(SURNAMES), n2 = r.pick(SURNAMES);
  const wa = 1 + r.int(5), wb = wa + 2 + r.int(5);
  const pat = who === 'm' ? father[3] : father[4], patRu = who === 'm' ? father[5] : father[6];
  const surEn = who === 'm' ? s[1] : fem(s[1]), surRu = who === 'm' ? s[0] : fem(s[0]);
  const ctx: Record<string, string> = {
    first: me[1], dim: me[2], pat, sur: surEn, fam: s[1], famRu: s[0],
    full: `${me[0]} ${patRu} ${surRu} [${me[1]} ${pat} ${surEn}]`,
    short: `${me[0]} ${surRu} [${me[1]} ${surEn}]`,
    son: son[2], daughter: daughter[2], sonFull: son[1], daughterFull: daughter[1],
    wife: (who === 'm' ? spouse : r.pick(FEMALE))[2], husband: (who === 'f' ? spouse : r.pick(MALE))[2],
    brother: brother[2], sister: sister[2], friend: friend[2], friendF: friendF[2],
    neighbour: `${friend[1]} ${n[1]}`, neighbourF: `${friendF[1]} ${fem(n2[1])}`, nsur: n[1], nsurF: fem(n2[1]),
    wa: ORD[wa], wb: ORD[wb], Wa: cap(ORD[wa]), Wb: cap(ORD[wb]),
    n1: String(2 + r.int(7)), n2: String(11 + r.int(30)), n3: String(100 + r.int(800)),
    town: town || r.pick(TOWNS),
  };
  if (sur === 'foreign') { const f = r.pick(FOREIGN); Object.assign(ctx, { first: f[0], sur: f[1], full: `${f[2]} ${f[0]} ${f[1]}`, short: `${f[0]} ${f[1]}`, country: f[3], rank: f[2] }); }
  return ctx;
}

/** The template's own word pools: each `{key}` gets one entry, chosen once for the whole chain. */
function pools(r: Rng, ctx: Record<string, string>, p: Record<string, string[]> | undefined) {
  for (const [k, l] of Object.entries(p ?? {})) ctx[k] = fill(r.pick(l), ctx);
}

/** Where a chain's pages lie: one place per step, preferring each step's kinds, never the same place twice if the tile can help it. */
export function stops(r: Rng, steps: { at: PoiKind[] }[], pois: Poi[]) {
  const used = new Set<Poi>(), out: Poi[] = [];
  for (const s of steps) {
    let q: Poi | undefined;
    for (const k of s.at) { const l = pois.filter(p => p.kind === k && !used.has(p)); if (l.length) { q = r.pick(l); break; } }
    if (!q) { const l = pois.filter(p => !used.has(p)); q = l.length ? r.pick(l) : r.pick(pois); }
    used.add(q); out.push(q);
  }
  return out;
}

const shortName = (p: Poi) => p.name;

/** One chain's pages, rendered. Pure: no placement, so tests can roll every template many times. */
export function renderQuest(t: QuestT, r: Rng, at: Poi[], town: string, qid: string): { docs: Doc[]; label: string } {
  const ctx = people(r, t.who, t.sur, town); pools(r, ctx, t.pools);
  at.forEach((p, k) => { ctx['p' + k] = shortName(p); });
  const title = fill(t.title, ctx);
  const docs = t.steps.map((s: StepT, k) => {
    const c = { ...ctx, here: shortName(at[k]), next: at[k + 1] ? shortName(at[k + 1]) : ctx.next };
    const d: Doc = {
      id: `${qid}_${k}`, act: 0, form: s.form, at: [at[k].kind], title: fill(s.title, c), by: fill(s.by, c), date: s.date ? fill(s.date, c) : undefined,
      text: fill(s.text, c), side: { q: qid, title }, hidden: k === 0 || undefined, needs: k ? [`${qid}_${k - 1}`] : undefined,
    };
    if (s.choice) d.choice = { q: fill(s.choice.q, c), opts: s.choice.opts.map((o, i) => ({ label: fill(o.label, c), text: fill(o.text, c), set: { [`${qid.replace(/-/g, 'm')}_c`]: i + 1 } })) };
    if (d.date === undefined) delete d.date;
    if (!d.needs) delete d.needs;
    if (!d.hidden) delete d.hidden;
    return d;
  });
  return { docs, label: fill(t.reward.label, ctx) };
}

export function renderLore(t: LoreT, r: Rng, at: Poi, town: string, id: string): Doc {
  const ctx = people(r, t.who ?? (r.next() < 0.5 ? 'm' : 'f'), t.sur, town); pools(r, ctx, t.pools); ctx.here = shortName(at);
  const d: Doc = { id, act: 0, form: t.form, at: [at.kind], title: fill(t.title, ctx), by: fill(t.by, ctx), text: fill(t.text, ctx), hidden: true, side: { q: 'lore', title: 'Scraps' } };
  if (t.date) d.date = fill(t.date, ctx);
  return d;
}

/** A clear spot within a place: open ground, preferably indoors, away from boxes (their E prompt) and other pages. */
export function spotIn(sim: Sim, r: Rng, q: { x: number; z: number; r: number }, taken: { x: number; z: number }[], boxes: Container[], rmin = 1, rmax = Math.min(14, q.r)) {
  const near = taken.filter(u => Math.abs(u.x - q.x) < rmax + 4 && Math.abs(u.z - q.z) < rmax + 4), bx = boxes.filter(c => Math.abs(c.x - q.x) < rmax + 4 && Math.abs(c.z - q.z) < rmax + 4);
  let best: { x: number; z: number; s: number } | null = null;
  for (let k = 0; k < 50; k++) {
    const a = r.range(0, 6.283), rr = r.range(rmin, Math.max(rmin + 0.5, rmax)), x = q.x + Math.sin(a) * rr, z = q.z + Math.cos(a) * rr;
    if (!sim.nav.isOpen(x, z)) continue;
    const crowd = near.reduce((m, u) => Math.min(m, Math.hypot(u.x - x, u.z - z)), 99);
    const box = bx.reduce((m, c) => Math.min(m, Math.hypot(c.x - x, c.z - z)), 99);
    const s = (sim.indoors(x, z) ? 0 : 5) + rr * 0.1 + (crowd < 3 ? 30 : 0) + (box < 2.2 ? 20 : 0);
    if (!best || s < best.s) best = { x, z, s };
  }
  return best ?? { x: q.x, z: q.z };
}

/** A spot for a cache next to the last page: open on all sides so the box blocks nothing. */
function cacheSpot(sim: Sim, r: Rng, at: { x: number; z: number }, taken: { x: number; z: number }[], boxes: Container[]) {
  for (let k = 0; k < 60; k++) {
    const a = r.range(0, 6.283), rr = r.range(1.6, 4.5), x = at.x + Math.sin(a) * rr, z = at.z + Math.cos(a) * rr;
    if (![[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].every(([dx, dz]) => sim.nav.isOpen(x + dx, z + dz))) continue;
    if (taken.some(u => Math.hypot(u.x - x, u.z - z) < 1.5) || boxes.some(c => Math.hypot(c.x - x, c.z - z) < 1.8)) continue;
    return { x, z };
  }
  return { x: at.x + 1.2, z: at.z };
}

/** Lay a tile's side stories and scraps. Called when the tile is built, after its nav and boxes exist, on every copy. */
export function placeSide(sim: Sim, ti: number, tj: number, pois: Poi[], c0: number, c1: number) {
  if (!pois.length) return;
  const s = sim.story, r = sideRng(sim.seed, ti, tj, 0), boxes = sim.containers.slice(c0, c1);
  const taken: { x: number; z: number }[] = [...s.notes, ...s.extra].filter(n => Math.abs(n.x - ti * 512) < 300 && Math.abs(n.z - tj * 512) < 300);
  const town = pois.find(p => p.kind === 'town')?.name ?? '';
  const nq = 2 + r.int(2), nl = 3 + r.int(4);
  const qs = r.shuffle(QUESTS.map((_, i) => i)).slice(0, nq), ls = r.shuffle(LORE.map((_, i) => i)).slice(0, nl);
  const put = (d: Doc, q: Poi) => {
    const p = spotIn(sim, r, q, taken, boxes), n: Note = { id: d.id, x: p.x, z: p.z, poi: q.id };
    taken.push(p); s.extra.push(n); s.docs.set(d.id, d); return n;
  };
  qs.forEach((qi, q) => {
    const t = QUESTS[qi], qr = sideRng(sim.seed, ti, tj, 100 + q), at = stops(qr, t.steps, pois), qid = `sq${ti}_${tj}_${q}`;
    const { docs, label } = renderQuest(t, qr, at, town, qid);
    let last: Note | null = null;
    docs.forEach((d, k) => { last = put(d, at[k]); });
    const spot = cacheSpot(sim, qr, last!, taken, boxes), w = t.reward, items = qr.shuffle(w.items.slice()).slice(0, w.pick);
    taken.push(spot);
    docs[docs.length - 1].reward = { kind: w.kind, x: spot.x, z: spot.z, yaw: qr.range(0, 6.283), label, items: items.map(([id, a, b]) => [id, a + qr.int(b - a + 1)]) };
  });
  ls.forEach((li, n) => {
    const t = LORE[li], lr = sideRng(sim.seed, ti, tj, 200 + n), q = stops(lr, [t], pois)[0];
    put(renderLore(t, lr, q, town, `sl${ti}_${tj}_${n}`), q);
  });
}
