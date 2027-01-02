// Plans for the big buildings: walls, doors, rooms and stairwells of every storey, drawn before anything is built. worldgen.ts puts up the
// ground floor and floors.ts the rest, both from the same sheets. A plan is drawn as if its front faced south, u cells from the left and v
// from the back, and then turned to face the street; half of them come out mirrored. To add a building, write another function like
// `hospital` and list it in BIG. What a room is furnished with goes by its role, in rooms.ts.
import { ROWS, STRIDE, type Mat } from './config.ts';
import { steadyMath as Math, type Rng } from './rng.ts';
import type { Role, Space } from './rooms.ts';
import { idx, type FlatDoor, type WallSpec } from './structures.ts';

type Side = 'n' | 's' | 'e' | 'w';
type Axis = 'x' | 'z';
export type Cut = 'door' | 'mdoor' | 'shutter' | 'window' | 'gap' | 'open';
export interface PlanRoom extends Space { role: Role; /** the dead shut in here, besides those wandering about */ pack?: number; /** nobody has been through it: full loot, where the rest of the building was picked over */ rich?: boolean }
/** Of a door: locked, or planks across it. Of a window: planks across it. */
export interface Shut { lock?: boolean; nails?: number; /** a shutter that was left up */ up?: boolean; /** the front door of a flat: its number, plate and whose lock it is */ flat?: FlatDoor }
/** Where a staircase stands: against the wall on `side`, the first step at a0. at: that wall, if it is not the outside one. free: no wall there at all, so it has a rail on both sides (an escalator). */
export interface Flight { side: Side; a0: number; dir: 1 | -1; at?: number; free?: boolean }
export interface Sheet {
  walls: { axis: Axis; at: number; a0: number; a1: number; mat: Mat; ext: boolean; /** a parapet: knee high */ low?: boolean }[]; cuts: { axis: Axis; at: number; a: number; n: number; kind: Cut; shut?: Shut }[]; /** spots the dev tools know by name */ marks: (Space & { tag: string })[];
  rooms: PlanRoom[]; /** where corridors meet: nothing stands here */ clear: Space[]; /** stairs from here to the next storey */ up: Flight[]; /** how many of the dead are in here */ zeds: [number, number];
  /** A tower: the only part of this storey with a floor. */ floor?: Space; /** openings left in the floor, with a pole to slide down */ poles?: Space[]; /** openings you can fall through, over an open hall */ voids?: Space[]; /** where no furniture goes: pillars, openings, round escalators */ hold?: Space[]; /** out in the open, on the roof of what is below */ deck?: boolean;
}
/** All of it in cells on the ground, the ground floor first. door: just outside the main entrance, in metres. */
export interface Big { x0: number; z0: number; x1: number; z1: number; sheets: Sheet[]; door: { x: number; z: number }; /** how much of what there was to find has been taken already, 0 to 1 */ taken: number }

/** Draws one storey in u and v. */
class Draft {
  s: Sheet = { walls: [], cuts: [], rooms: [], clear: [], up: [], zeds: [0, 0], marks: [] }; r: Rng; W: number; D: number; inner: Mat;
  constructor(r: Rng, W: number, D: number, ext: Mat, inner: Mat) {
    this.r = r; this.W = W; this.D = D; this.inner = inner;
    for (const v of [0, D - 1]) this.s.walls.push({ axis: 'x', at: v, a0: 0, a1: W - 1, mat: ext, ext: true }); for (const u of [0, W - 1]) this.s.walls.push({ axis: 'z', at: u, a0: 0, a1: D - 1, mat: ext, ext: true });
  }
  /** Along u at v, and along v at u. */
  across(v: number, a0: number, a1: number, mat = this.inner) { this.s.walls.push({ axis: 'x', at: v, a0, a1, mat, ext: false }); }
  down(u: number, a0: number, a1: number, mat = this.inner) { this.s.walls.push({ axis: 'z', at: u, a0, a1, mat, ext: false }); }
  cut(axis: Axis, at: number, a: number, n: number, kind: Cut, shut?: Shut) { this.s.cuts.push({ axis, at, a: Math.round(a), n, kind, shut }); }
  room(role: Role, x0: number, z0: number, x1: number, z1: number) { this.s.rooms.push({ role, x0, z0, x1, z1 }); }
  /** Windows spread over a stretch of outside wall. */
  windows(axis: Axis, at: number, a0: number, a1: number, n = 3, every = 6) { const len = a1 - a0 + 1, k = len >= n + 2 ? Math.max(1, Math.floor(len / every)) : 0; for (let i = 0; i < k; i++) this.cut(axis, at, a0 + len * (i + 0.5) / k - n / 2, n, 'window'); }
  /** Rooms side by side between two walls. door: the wall towards the corridor. out: an outside wall, which gets windows. */
  strip(u0: number, u1: number, v0: number, v1: number, list: [role: Role, share: number, way?: Cut][], door: number, out?: number) {
    const { r } = this, n = list.length, free = u1 - u0 + 1 - (n - 1), w = list.map(([, k]) => k * r.range(0.88, 1.12)), sum = w.reduce((a, b) => a + b, 0); let u = u0, left = free;
    list.forEach(([role, , way], i) => {
      const len = i === n - 1 ? left : Math.round(w[i] / sum * free), e = u + len - 1; left -= len; this.room(role, u, v0, e, v1);
      const k = way ?? 'door', wide = k === 'open' ? Math.min(len - 4, 10) : k === 'gap' ? 3 : 2, at = k === 'open' ? u + (len - wide) / 2 : r.next() < 0.5 ? u + 1 + r.int(2) : e - wide - r.int(2); this.cut('x', door, at, wide, k);
      if (len > 15 && k !== 'open') this.cut('x', door, at < u + len / 2 ? e - 2 : u + 1, 2, 'door'); // a second way out of anything large
      if (out !== undefined) this.windows('x', out, u, e);
      if (i < n - 1) { this.down(e + 1, v0, v1); if (r.next() < 0.3) this.cut('z', e + 1, v0 + 3 + r.int(v1 - v0 - 6), 2, 'door'); } u = e + 2;
    });
  }
}

/** Turn a finished storey to face the street. */
function turn(s: Sheet, W: number, D: number, X0: number, Z0: number, face: Side, flip: boolean): Sheet {
  const at = (u: number, v: number): [number, number] => { if (flip) u = W - 1 - u; return face === 's' ? [X0 + u, Z0 + v] : face === 'n' ? [X0 + u, Z0 + D - 1 - v] : face === 'e' ? [X0 + v, Z0 + u] : [X0 + D - 1 - v, Z0 + u]; };
  const space = <T extends Space>(q: T): T => { const [a, b] = at(q.x0, q.z0), [c, d] = at(q.x1, q.z1); return { ...q, x0: Math.min(a, c), z0: Math.min(b, d), x1: Math.max(a, c), z1: Math.max(b, d) }; };
  const line = (axis: Axis, l: number, a0: number, a1: number) => { const q = space(axis === 'x' ? { x0: a0, x1: a1, z0: l, z1: l } : { x0: l, x1: l, z0: a0, z1: a1 }), x = q.z0 === q.z1; return x ? { axis: 'x' as Axis, at: q.z0, a0: q.x0, a1: q.x1 } : { axis: 'z' as Axis, at: q.x0, a0: q.z0, a1: q.z1 }; };
  const flight = (f: Flight): Flight => {
    const wall = f.at ?? (f.side === 'w' || f.side === 'n' ? 0 : f.side === 'e' ? W - 1 : D - 1), cell = (i: number, d: number) => { const a = f.a0 + f.dir * i, w = wall + (f.side === 'w' || f.side === 'n' ? d : -d); return f.side === 'w' || f.side === 'e' ? at(w, a) : at(a, w); };
    const [x, z] = cell(0, 0), [ix, iz] = cell(0, 1), [nx, nz] = cell(1, 0); return { side: ix > x ? 'w' : ix < x ? 'e' : iz > z ? 'n' : 's', a0: ix === x ? x : z, dir: nx + nz > x + z ? 1 : -1, at: ix === x ? z : x, ...(f.free ? { free: true } : {}) };
  };
  return {
    floor: s.floor && space(s.floor), poles: s.poles?.map(space), voids: s.voids?.map(space), hold: s.hold?.map(space), deck: s.deck,
    walls: s.walls.map(w => ({ ...line(w.axis, w.at, w.a0, w.a1), mat: w.mat, ext: w.ext, low: w.low })), cuts: s.cuts.map(c => { const l = line(c.axis, c.at, c.a, c.a + c.n - 1); return { axis: l.axis, at: l.at, a: l.a0, n: c.n, kind: c.kind, shut: c.shut }; }),
    rooms: s.rooms.map(space), clear: s.clear.map(space), marks: s.marks.map(space), up: s.up.map(flight), zeds: s.zeds,
  };
}

/** Two corridors joined at both ends, rooms along the outside and a dark row of them in the middle, and a stairwell in two opposite corners.
 *  Only one of the two goes on up to the roof. */
function hospital(r: Rng): Draft[] {
  const W = 90, D = 51, N = 13, A = 19, B = 31, S = 37, STAIRS = 11, E = 78; // the long walls, back to front, and where the stairwells end
  return [0, 1, 2].map(k => {
    const d = new Draft(r, W, D, 'concrete', 'drywall'), { s } = d, back = D - 1;
    for (const v of [N, S]) d.across(v, 1, W - 2); for (const v of [A, B]) d.across(v, 6, W - 7); for (const u of [6, W - 7]) d.down(u, A + 1, B - 1); d.down(STAIRS, 1, N - 1, 'concrete'); d.down(E, S + 1, back - 1, 'concrete');
    // Corridors, and light at the ends of them.
    d.room('hall', 1, N + 1, W - 2, A - 1); d.room('hall', 1, B + 1, W - 2, S - 1); d.room('hall', 1, A, 5, B); d.room('hall', W - 6, A, W - 2, B); for (const u of [1, W - 6]) for (const v of [N + 1, B + 1]) s.clear.push({ x0: u, x1: u + 4, z0: v, z1: v + 4 });
    for (const u of [0, W - 1]) d.windows('z', u, A + 1, B - 1);
    if (k) for (const [u, v] of [[0, N + 2], [W - 1, N + 2], [0, B + 2], [W - 1, B + 2]]) d.cut('z', u, v, 3, 'window'); else { d.cut('z', W - 1, N + 2, 2, 'mdoor'); d.cut('z', 0, B + 2, 2, 'mdoor'); d.cut('z', 0, N + 2, 3, 'window'); d.cut('z', W - 1, B + 2, 3, 'window'); }
    // Stairwells: up along the outside wall, back along the inside one, and so on.
    d.room('stairs', 1, 1, STAIRS - 1, N - 1); d.room('stairs', E + 1, S + 1, W - 2, back - 1); d.cut('x', N, 5, 2, 'mdoor'); d.cut('x', S, E + 5, 2, 'mdoor'); d.cut('x', 0, 5, 3, 'window'); d.cut('x', back, E + 5, 3, 'window');
    s.up.push(k % 2 ? { side: 'e', at: STAIRS, a0: 3, dir: 1 } : { side: 'w', a0: 10, dir: -1 }); if (k < 2) s.up.push(k % 2 ? { side: 'w', at: E, a0: back - 3, dir: -1 } : { side: 'e', a0: S + 3, dir: 1 });

    if (!k) {
      const lobby = 32 + r.int(5), end = lobby + 21;
      d.strip(STAIRS + 1, W - 2, 1, N - 1, r.shuffle([['scan', 17], ['lab', 15], ['dispensary', 13], ['exam', 11], ['canteen', 17]] as [Role, number][]), N, 0);
      d.strip(7, W - 8, A + 1, B - 1, r.shuffle([['stock', 14], ['changing', 12], ['wc', 11], ['laundry', 13], ['morgue', 17]] as [Role, number][]), r.next() < 0.5 ? A : B);
      d.strip(1, lobby - 2, S + 1, back - 1, [['er', 19, 'gap'], ['exam', 11]], S, back); d.strip(end + 2, E - 1, S + 1, back - 1, [['exam', 10], ['office', 10]], S, back); d.down(lobby - 1, S + 1, back - 1); d.down(end + 1, S + 1, back - 1);
      s.cuts = s.cuts.filter(c => !(c.kind === 'window' && c.at === back && c.axis === 'x' && c.a < 9)); d.cut('x', back, 3, 2, 'mdoor'); d.cut('x', back, 6, 2, 'mdoor'); // the ambulances' way in
      const mid = (lobby + end) >> 1; d.room('reception', lobby, S + 1, end, back - 1); d.cut('x', S, lobby + 2, end - lobby - 3, 'open');
      d.cut('x', back, mid - 2, 2, 'mdoor'); d.cut('x', back, mid + 1, 2, 'mdoor'); d.cut('x', back, lobby + 1, 5, 'window'); d.cut('x', back, end - 5, 5, 'window'); s.zeds = [11, 15];
    } else {
      const top = k === 2, bed = (): [Role, number][] => Array.from({ length: 5 }, () => ['beds', 14] as [Role, number]);
      d.strip(STAIRS + 1, W - 2, 1, N - 1, top ? r.shuffle([...bed().slice(0, 4), ['office', 11]] as [Role, number][]) : r.shuffle([['surgery', 15, 'gap'], ['surgery', 15, 'gap'], ['icu', 18, 'gap'], ['dispensary', 10], ['changing', 10]] as [Role, number, Cut?][]), N, 0);
      d.strip(7, W - 8, A + 1, B - 1, r.shuffle([['stock', 13], ['wc', 11], ['station', 17, 'open'], ['office', 12], [top ? 'stash' : 'laundry', 12]] as [Role, number, Cut?][]), B);
      d.strip(1, E - 1, S + 1, back - 1, bed(), S, back); s.zeds = top ? [7, 10] : [8, 11];
    }
    return d;
  });
}

/** Who lived in a flat, or what became of it. bare: somebody has been through it. nest: nailed up from outside, for a reason. holdout: somebody lasted a while. */
type Who = 'family' | 'hoarder' | 'handyman' | 'reader' | 'gardener' | 'drinkers' | 'musician' | 'bare' | 'nest' | 'holdout' | 'vault' | 'nurse' | 'clinic';
interface Flat { u0: number; w: number; back: boolean; who: Who; lock: boolean; door?: FlatDoor }
/** Names on the doors. A woman's takes an -a. */
const RESIDENTS = ['Orlov', 'Belov', 'Sokolov', 'Zaitsev', 'Morozov', 'Lebedev', 'Volkov', 'Kuznetsov', 'Novikov', 'Fedorov', 'Baranov', 'Titov', 'Gusev', 'Komarov', 'Frolov', 'Ershov'];
/** What is on the door: the number, the name, and for some of them a hint of who lived behind it. */
function plate(r: Rng, who: Who, no: number): FlatDoor {
  const name = r.pick(RESIDENTS);
  if (who === 'vault') { const [owner, hint] = r.pick([[`Maj. ${name}`, 'A greatcoat button is nailed under the name'], [`Capt. ${name}`, 'Army boot scraper on the mat, and a lock newer than the door'], [`${name}, hunting society`, 'A gun club sticker, and a lock newer than the door']]); return { no, owner, plate: `Flat ${no} · ${owner}. ${hint}`, own: 'vault' }; }
  if (who === 'nurse') { const [owner, hint] = r.pick([[`Nurse ${name}a`, '“Knock at any hour”, says a card'], [`Dr. ${name}`, 'A card gives the clinic hours'], [`Feldsher ${name}a`, 'A red cross is drawn on the name card']]); return { no, owner, plate: `Flat ${no} · ${owner}. ${hint}`, own: 'nurse' }; }
  if (who === 'clinic') return { no, owner: 'Medpunkt', plate: `Flat ${no} · Medpunkt. A red cross in nail varnish` };
  return { no, owner: name, plate: `Flat ${no} · ${name}` };
}
/** One flat, w cells along the corridor and 15 deep: bathroom and hall by the corridor, the rest at the windows. Drawn from its own corner,
 *  a cells along and b cells in from the corridor wall, and then put on its side of the corridor, half of them mirrored. */
function flat(d: Draft, f: Flat, base: number) {
  const { r } = d, { w, who } = f, flip = r.next() < 0.5, U = (a: number) => f.u0 + (flip ? w - 1 - a : a), V = (b: number) => base + (f.back ? -b : b) + (f.back ? -1 : 1), bare = who === 'bare';
  const room = (role: Role, a0: number, b0: number, a1: number, b1: number, pack = 0) => { const [u, v, x, z] = [U(a0), V(b0), U(a1), V(b1)]; d.s.rooms.push({ role, x0: Math.min(u, x), x1: Math.max(u, x), z0: Math.min(v, z), z1: Math.max(v, z), ...(pack ? { pack } : {}), ...(who === 'nest' || who === 'holdout' || who === 'vault' || who === 'nurse' || who === 'clinic' ? { rich: true } : {}) }); };
  const wide = (a: number, b0: number, b1: number) => d.down(U(a), Math.min(V(b0), V(b1)), Math.max(V(b0), V(b1))), along = (b: number, a: number, n: number, kind: Cut, shut?: Shut) => d.cut('x', V(b), Math.min(U(a), U(a + n - 1)), n, kind, shut), side = (a: number, b: number, n: number, kind: Cut) => d.cut('z', U(a), Math.min(V(b), V(b + n - 1)), n, kind);
  const big = w > 30, one = w < 20, boards = who === 'holdout' ? { nails: 3 } : undefined, look = (a: number, n: number) => along(15, a, n, 'window', boards), any = (role: Role): Role => bare ? 'bare' : role;
  // Bathroom and hall, and the way in.
  const wet = one ? 5 : 6, end = big ? 24 : w - 1, way = wet + 2 + r.int(Math.max(1, end - wet - 5)); d.across(V(5), Math.min(U(0), U(w - 1)), Math.max(U(0), U(w - 1))); wide(wet, 0, 4); room(bare ? 'bare' : who === 'clinic' ? 'wc' : 'bath', 0, 0, wet - 1, 4); side(wet, 1, 2, 'door'); room(any('entry'), wet + 1, 0, end - (big ? 1 : 0), 4);
  along(-1, way, 2, who === 'holdout' || who === 'vault' || (who !== 'nurse' && f.lock && r.next() < 0.25) ? 'mdoor' : 'door', { lock: f.lock || who === 'holdout', nails: who === 'nest' ? 2 + r.int(2) : 0, flat: f.door }); const tag = who === 'nest' ? 'nailed' : who === 'holdout' ? 'holdout' : who === 'vault' ? 'vaultflat' : who === 'nurse' ? 'nurseflat' : who === 'clinic' ? 'clinicflat' : f.lock ? 'locked' : bare ? 'bare' : 'flat'; d.s.marks.push({ tag, x0: U(way), x1: U(way), z0: V(-3), z1: V(-3) });
  const main: Role = who === 'holdout' ? 'holdout' : who === 'hoarder' ? 'hoard' : who === 'reader' ? 'study' : who === 'gardener' ? 'greenery' : who === 'drinkers' ? 'drinkers' : who === 'musician' ? 'music' : who === 'handyman' && !big ? 'workshop' : who === 'clinic' ? 'blockclinic' : 'living', pack = who === 'nest' ? 4 + r.int(3) : 0;
  // The kitchen is through the living room, whose window is the biggest.
  const kit = one ? 7 : big ? 8 : 6; room(any(who === 'clinic' ? 'waiting' : 'kitchen'), 0, 6, kit - 1, 14); look((kit >> 1) - 1, 2); wide(kit, 6, 14); side(kit, 8 + r.int(4), 2, 'gap');
  if (one) { room(bare ? 'bare' : who === 'holdout' ? 'holdout' : 'bedsit', kit + 1, 6, w - 1, 14, pack); look(kit + 3, 4); along(5, kit + 2 + r.int(w - kit - 5), 2, 'door'); return; }
  const l = kit + 1, m = l + (big ? 11 : 8); room(any(main), l, 6, m - 1, 14, pack); look(l + (big ? 3 : 2), 4); along(5, l + 1 + r.int(m - l - 4), 2, r.next() < 0.5 ? 'gap' : 'door'); wide(m, 6, 14);
  const e = big ? m + 8 : w; room(any(who === 'vault' ? 'vault' : who === 'nurse' ? 'nursehome' : who === 'clinic' ? 'blockclinic' : 'bedroom'), m + 1, 6, e - 1, 14); look(m + (e - m >> 1) - 1, 3); along(5, m + 2, 2, who === 'vault' ? 'mdoor' : 'door'); if (!big) return;
  wide(e, 6, 14); room(any(who === 'family' ? 'nursery' : who === 'handyman' ? 'workshop' : 'bedroom'), e + 1, 6, w - 1, 14); look(e + (w - e >> 1) - 1, 2); // the far bedroom is reached through the little room
  wide(24, 0, 4); side(24, 1 + r.int(2), 2, 'door'); room(any(r.next() < 0.5 ? 'study' : 'storage'), 25, 0, w - 1, 4); along(5, e + 2, 2, 'door');
}
/** The odds that somebody has been through a flat. Flats that get something else later bring the share of bare ones to about 18%. */
const BARE = 0.24;
/** Four storeys along one corridor, with flats either side, the main stairs in the middle of the back and more stairs at one end. The main ones go on to the roof. */
function apartments(r: Rng): Draft[] {
  const W = 84, D = 38, N = 16, S = 21, back = D - 1, floors = 4, all: Flat[][] = [];
  for (let k = 0; k < floors; k++) {
    const l: Flat[] = [], add = (u0: number, w: number, side: boolean) => { const q = r.next(), who: Who = q < BARE ? 'bare' : r.pick(['family', 'family', 'family', 'hoarder', 'handyman', 'reader', 'gardener', 'drinkers', 'musician'] as Who[]); l.push({ u0, w, back: side, who, lock: who !== 'bare' && r.next() < 0.5 }); };
    for (const u of [1, 48]) if (!k && u > 1) add(u + 18, 17, true); else if (r.next() < 0.5) add(u, 35, true); else { add(u, 17, true); add(u + 18, 17, true); }
    for (const u of k ? [1, 25, 49] : [1, 49]) add(u, u === 25 ? 23 : 23, false); all.push(l);
  }
  // One flat somebody held, and two that were nailed shut, all of them upstairs.
  const up = r.shuffle(all.slice(1).flat()), held = up.find(f => f.w > 17)!; held.who = 'holdout'; held.lock = true; for (const f of up.filter(f => f !== held).slice(0, 2)) { f.who = 'nest'; f.lock = false; }
  // The ones worth coming for, each with a lock of its own: somebody with guns, and somebody with medicine. Half the blocks had a clinic on the first floor too.
  const free = up.filter(f => f.who !== 'holdout' && f.who !== 'nest' && f.w >= 23); free[0].who = 'vault'; free[1].who = 'nurse'; free[0].lock = free[1].lock = true;
  if (r.next() < 0.5) { const f = r.shuffle(all[1].filter(f => free.slice(2).includes(f)))[0]; if (f) { f.who = 'clinic'; f.lock = false; } }
  // Numbered floor by floor, the back of the corridor first.
  let no = 0; for (const l of all) for (const f of [...l].sort((a, b) => +b.back - +a.back || a.u0 - b.u0)) f.door = plate(r, f.who, ++no);
  return all.map((l, k) => {
    const d = new Draft(r, W, D, 'concrete', 'drywall'), { s } = d; for (const v of [N, S]) d.across(v, 1, W - 2, 'brick');
    d.room('corridor', 1, N + 1, W - 2, S - 1); d.cut('z', 0, N + 2, 3, 'window'); if (k) d.cut('z', W - 1, N + 2, 3, 'window'); else d.cut('z', W - 1, N + 2, 2, 'mdoor');
    for (const [u, v0, v1] of [[36, 1, N - 1], [47, 1, N - 1], [72, S + 1, back - 1]]) d.down(u, v0, v1, 'concrete');
    d.room('stairs', 37, 1, 46, N - 1); d.room('stairs', 73, S + 1, W - 2, back - 1); d.cut('x', N, 41, 2, k ? 'door' : 'gap'); d.cut('x', S, 77, 2, 'mdoor'); d.cut('x', 0, 40, 3, 'window'); d.cut('x', back, 76, 3, 'window');
    s.up.push(k % 2 ? { side: 'e', at: 47, a0: 3, dir: 1 } : { side: 'w', at: 36, a0: 13, dir: -1 }); if (k < floors - 1) s.up.push(k % 2 ? { side: 'w', at: 72, a0: back - 3, dir: -1 } : { side: 'e', a0: S + 3, dir: 1 });
    for (const f of l) { flat(d, f, f.back ? N : S); const e = f.u0 + f.w; if (e < W - 2 && ![36, 72].includes(e)) d.down(e, f.back ? 1 : S + 1, f.back ? N - 1 : back - 1, 'brick'); }
    if (!k) { // the front door, the caretaker, and where the bicycles were kept
      d.down(35, S + 1, back - 1, 'brick'); d.down(48, S + 1, back - 1, 'brick'); d.room('caretaker', 25, S + 1, 34, back - 1); d.windows('x', back, 25, 34); d.cut('z', 35, S + 4, 2, 'door'); d.room('lobby', 36, S + 1, 47, back - 1); d.cut('x', S, 38, 8, 'open'); d.cut('x', back, 41, 2, 'mdoor'); d.cut('x', back, 37, 3, 'window'); d.cut('x', back, 44, 3, 'window');
      d.down(65, 1, N - 1, 'brick'); d.room('bikes', 48, 1, 64, N - 1); d.cut('x', N, 55, 2, 'mdoor'); d.windows('x', 0, 48, 64, 2, 8);
    } else if (!l.some(f => f.u0 === 25)) d.down(48, S + 1, back - 1, 'brick');
    s.zeds = k ? [4, 7] : [3, 6]; return d;
  });
}
/** Two wide storeys: classrooms along one hallway, and a gym taking up the whole of one end. People were sheltered in the gym; it is nailed shut from the hallway now.
 *  The library and the assembly hall are above it. Stairs at the far end and beside the gym, which also go on to the roof. */
function school(r: Rng): Draft[] {
  const W = 108, D = 40, N = 16, S = 22, G = 71, back = D - 1;
  return [0, 1].map(k => {
    const d = new Draft(r, W, D, 'brick', 'drywall'), { s } = d, end = k ? W - 2 : G - 1; for (const v of [N, S]) d.across(v, 1, end); d.room('schoolhall', 1, N + 1, end, S - 1);
    d.room('stairs', 1, 1, 10, N - 1); d.room('stairs', 61, 1, G - 1, N - 1); d.down(11, 1, N - 1, 'concrete'); d.down(60, 1, N - 1, 'concrete'); for (const u of [5, 65]) { d.cut('x', N, u, 2, 'mdoor'); d.cut('x', 0, u, 3, 'window'); }
    s.up.push(k ? { side: 'e', at: G, a0: 3, dir: 1 } : { side: 'w', at: 60, a0: 13, dir: -1 }); if (!k) s.up.push({ side: 'w', a0: 13, dir: -1 });
    if (k) d.cut('z', 0, N + 2, 3, 'window'); else d.cut('z', 0, N + 2, 2, 'mdoor');
    if (!k) {
      d.down(G, 1, back - 1, 'brick'); s.rooms.push({ role: 'shelter', x0: G + 1, z0: 1, x1: W - 2, z1: back - 1, pack: 15, rich: true }); for (const v of [N + 1, S - 2]) d.cut('z', G, v, 2, 'mdoor', { nails: 3 }); d.cut('z', W - 1, N + 2, 2, 'mdoor', { lock: true }); d.windows('x', 0, G + 1, W - 2, 4, 8); d.windows('x', back, G + 1, W - 2, 4, 8);
      s.marks.push({ tag: 'gym', x0: G - 3, x1: G - 3, z0: N + 3, z1: N + 3 });
      const meal: [Role, number][] = [['lunchroom', 27], ['bigkitchen', 12]], wc: [Role, number][] = [['wc', 9]]; d.strip(12, 59, 1, N - 1, r.next() < 0.5 ? [...meal, ...wc] : [...wc, ...meal.reverse()], N, 0);
      const eat = s.rooms.find(q => q.role === 'lunchroom')!, cook = s.rooms.find(q => q.role === 'bigkitchen')!; d.cut('z', eat.x0 < cook.x0 ? eat.x1 + 1 : cook.x1 + 1, 6, 3, 'gap'); // where the food was handed out
      const hall = 27 + r.int(6), e = hall + 13; d.strip(1, hall - 2, S + 1, back - 1, r.shuffle([['classroom', 17], ['nurse', 10]] as [Role, number][]), S, back); d.strip(e + 2, 59, S + 1, back - 1, r.shuffle([['office', 9], ['principal', 9]] as [Role, number][]), S, back); d.down(hall - 1, S + 1, back - 1); d.down(e + 1, S + 1, back - 1);
      d.room('schoollobby', hall, S + 1, e, back - 1); d.cut('x', S, hall + 2, 10, 'open'); const m = (hall + e) >> 1; d.cut('x', back, m - 2, 2, 'mdoor'); d.cut('x', back, m + 1, 2, 'mdoor'); d.cut('x', back, hall + 1, 3, 'window'); d.cut('x', back, e - 3, 3, 'window');
      d.down(60, S + 1, back - 1); d.room('changing', 61, S + 1, G - 1, back - 1); d.cut('x', S, 64, 2, 'door'); d.cut('z', G, 29, 2, 'door'); d.windows('x', back, 61, G - 1, 2, 8);
      const head = s.rooms.find(q => q.role === 'principal')!; for (const c of s.cuts) if (c.at === S && c.kind === 'door' && c.a >= head.x0 && c.a <= head.x1) c.shut = { lock: true };
    } else {
      d.strip(12, 59, 1, N - 1, r.shuffle([['classroom', 17], ['science', 18], ['wc', 10]] as [Role, number][]), N, 0); d.strip(1, G - 1, S + 1, back - 1, r.shuffle([['classroom', 17], ['classroom', 17], ['music', 14], ['workshop', 14]] as [Role, number][]), S, back);
      d.down(G, 1, N - 1, 'brick'); d.down(G, S + 1, back - 1, 'brick'); d.strip(G + 1, W - 2, 1, N - 1, [['library', 1]], N, 0); d.strip(G + 1, W - 2, S + 1, back - 1, [['assembly', 1]], S, back); d.cut('z', W - 1, N + 2, 3, 'window');
    }
    s.zeds = k ? [8, 12] : [8, 12]; return d;
  });
}
/** Three bays with roll-down shutters and an engine in the middle one, rooms behind and beside them, and the crew's quarters upstairs with a pole
 *  down to the bays. The only stairwell goes on past the roof and is the tower they hung their hoses in; you can walk out onto the roof from it. */
function firestation(r: Rng): Draft[] {
  const W = 60, D = 36, N = 16, S = 21, G = 36, T = 47, B = 11, back = D - 1, tower: Space = { x0: T, z0: 0, x1: W - 1, z1: N };
  return [0, 1, 2, 3].map(k => {
    const d = new Draft(r, W, D, 'brick', 'drywall'), { s } = d; s.up.push(k % 2 ? { side: 'e', a0: 3, dir: 1 } : { side: 'w', at: T, a0: 13, dir: -1 });
    const well = () => { d.down(T, 0, N, 'brick'); d.across(N, T + 1, W - 2, 'brick'); d.room('stairs', T + 1, 1, W - 2, N - 1); d.cut('x', 0, 52, 3, 'window'); };
    if (k > 1) { // nothing but the tower, with the parapet of the roof round its foot
      s.walls = []; d.down(T, 0, N, 'brick'); d.down(W - 1, 0, N, 'brick'); d.across(0, T, W - 1, 'brick'); d.across(N, T, W - 1, 'brick'); for (const w of s.walls) w.ext = true; d.room('stairs', T + 1, 1, W - 2, N - 1); d.cut('x', 0, 52, 3, 'window');
      if (k === 3) { s.floor = tower; d.cut('x', N, 52, 3, 'window'); return d; }
      s.deck = true; d.cut('x', N, 52, 2, 'mdoor'); d.room('rooftop', 1, 1, T - 2, back - 1); s.zeds = [0, 2];
      for (const v of [0, back]) s.walls.push({ axis: 'x', at: v, a0: 0, a1: W - 1, mat: 'brick', ext: true, low: true }); for (const u of [0, W - 1]) s.walls.push({ axis: 'z', at: u, a0: 0, a1: back, mat: 'brick', ext: true, low: true });
      return d;
    }
    well(); d.down(G, 1, back - 1, 'brick'); d.cut('x', N, 52, 2, 'mdoor');
    if (!k) {
      d.across(B, 1, G - 1, 'brick'); d.room('bays', 1, B + 1, G - 1, back - 1); const up = r.int(3); [3, 14, 26].forEach((u, i) => d.cut('x', back, u, 7, 'shutter', { up: i !== 1 && i !== up }));
      s.marks.push({ tag: 'truck', x0: 15, z0: 17, x1: 19, z1: 31 }, { tag: 'pole', x0: 23, z0: 26, x1: 24, z1: 27 }, { tag: 'garage', x0: 10, z0: 21, x1: 10, z1: 21 }, { tag: 'hatch', x0: 21, z0: 21, x1: 21, z1: 21 });
      const left: Role = r.next() < 0.5 ? 'gear' : 'mechanics'; d.down(18, 1, B - 1); d.room(left, 1, 1, 17, B - 1); d.room(left === 'gear' ? 'mechanics' : 'gear', 19, 1, G - 1, B - 1); d.cut('x', B, 6, 3, 'gap'); d.cut('x', B, 25, 2, 'door'); d.windows('x', 0, 1, 17, 3, 9); d.windows('x', 0, 19, G - 1, 3, 9); d.windows('z', 0, B + 1, back - 1, 3, 11);
      d.across(N, G + 1, T - 1); d.across(S, G + 1, W - 2); d.room('hall', G + 1, N + 1, W - 2, S - 1); d.room('changing', G + 1, 1, T - 1, N - 1); d.cut('x', N, 40, 2, 'door'); d.windows('x', 0, G + 1, T - 1); d.cut('z', G, N + 2, 2, 'mdoor'); d.cut('z', G, 5, 2, 'door'); d.cut('z', W - 1, N + 2, 3, 'window');
      d.down(48, S + 1, back - 1); d.room('dispatch', G + 1, S + 1, 47, back - 1); d.room('foyer', 49, S + 1, W - 2, back - 1); d.cut('x', S, 42, 2, 'door'); d.cut('x', S, 52, 4, 'open'); d.cut('z', 48, 26, 2, 'door'); d.cut('x', back, 53, 2, 'mdoor'); d.windows('x', back, G + 1, 47); d.windows('z', W - 1, S + 1, back - 1, 3, 12); s.zeds = [5, 8];
    } else {
      d.across(N, 1, T - 1); d.across(S, 1, W - 2); d.room('hall', 1, N + 1, W - 2, S - 1); s.walls = s.walls.filter(w => !(w.axis === 'z' && w.at === G)); for (const u of [0, W - 1]) d.cut('z', u, N + 2, 3, 'window');
      d.strip(1, T - 1, 1, N - 1, [['bunks', 24], ['canteen', 21]], N, 0); d.strip(1, 17, S + 1, back - 1, [['lounge', 1]], S, back); d.down(18, S + 1, back - 1); d.down(30, S + 1, back - 1); d.strip(31, W - 2, S + 1, back - 1, r.shuffle([['chief', 11], ['wc', 9], ['bedsit', 10]] as [Role, number][]), S, back);
      d.room('landing', 19, S + 1, 29, back - 1); d.cut('x', S, 21, 6, 'open'); d.windows('x', back, 19, 29); s.poles = [{ x0: 23, z0: 26, x1: 24, z1: 27 }]; s.marks.push({ tag: 'polehole', x0: 21, z0: 24, x1: 21, z1: 24 }); s.zeds = [4, 7];
    }
    return d;
  });
}
/** One shop: how it is found. up, down: its shutter. open: it has none. shut: nailed up. staff: an ordinary doorway. */
type Shop = [role: Role, share: number, how?: 'up' | 'down' | 'open' | 'shut' | 'staff'];
/** Shops side by side, each with a shutter and shop windows on the hall. v: the wall on the hall. */
function shops(d: Draft, u0: number, u1: number, v0: number, v1: number, v: number, list: Shop[]) {
  const { r } = d, free = u1 - u0 + 1 - (list.length - 1), w = list.map(q => q[1] * r.range(0.9, 1.1)), sum = w.reduce((a, b) => a + b, 0), out: { u: number; e: number }[] = []; let u = u0, left = free;
  list.forEach(([role, , how = r.next() < 0.58 ? 'up' : 'down'], i) => {
    const len = i === list.length - 1 ? left : Math.round(w[i] / sum * free), e = u + len - 1, m = (u + e + 1) >> 1, wide = Math.min(8, len - 6); left -= len; d.room(role, u, v0, e, v1); out.push({ u, e });
    if (how === 'staff') d.cut('x', v, m - 1, 2, 'mdoor'); else if (how === 'open') d.cut('x', v, m - 4, 8, 'open'); else {
      d.cut('x', v, m - (wide >> 1), wide, 'shutter', { up: how === 'up', nails: how === 'shut' ? 3 : 0 }); if (how !== 'shut' && len >= 19) for (const a of [u + 1, e - 4]) d.cut('x', v, a, 4, 'window'); // glass to look through, and to break
    }
    if (how === 'shut') { const q = d.s.rooms[d.s.rooms.length - 1], o = v > v0 ? 3 : -3; q.rich = true; if (role !== 'holdout') q.pack = 9; d.s.marks.push({ tag: role === 'holdout' ? 'heldshop' : 'nailed', x0: m, x1: m, z0: v + o, z1: v + o }); }
    if (i < list.length - 1) d.down(e + 1, v0, v1); u = e + 2;
  });
  return out;
}
/** Two floors of shops along an open hall, with openings in the upper floor, a pair of escalators at each side of the middle, and something
 *  big at both ends. There is a stairwell too, one of them going on to the roof. */
function mall(r: Rng): Draft[] {
  const W = 240, D = 88, N = 30, S = 57, L = 44, R = 195, back = D - 1, A = 107, B = 132; // the walls of the hall, of the big shops, and of the way in
  const small = r.shuffle<Role>(['clothes', 'clothes', 'electronics', 'bookshop', 'jeweller', 'chemist', 'cafe', 'toyshop', 'furnish', 'sports', 'clothes', 'gym', 'arcade']), next = (): Shop => [small.pop() ?? 'clothes', r.range(20, 30)];
  return [0, 1].map(k => {
    const d = new Draft(r, W, D, 'concrete', 'drywall'), { s } = d; s.hold = []; const pillar = (u: number, v: number) => { for (const o of [0, 1]) { d.down(u + o, v, v + 1, 'concrete'); d.across(v + o, u, u + 1, 'concrete'); } s.hold!.push({ x0: u, z0: v, x1: u + 1, z1: v + 1 }); };
    for (const u of [L, R]) d.down(u, 1, back - 1, 'concrete'); for (const v of [N, S]) d.across(v, L + 1, R - 1); d.room('mallhall', L + 1, N + 1, R - 1, S - 1);
    // Stairwells: one at the back that goes on to the roof, one at the front, and a storeroom behind each.
    d.down(55, 1, N - 1, 'concrete'); d.across(14, L + 1, 54); d.room('stairs', L + 1, 15, 54, N - 1); d.cut('x', N, 49, 2, 'mdoor'); d.down(184, S + 1, back - 1, 'concrete'); d.across(73, 185, R - 1); d.room('stairs', 185, S + 1, R - 1, 72); d.cut('x', S, 189, 2, 'mdoor');
    d.room('stock', L + 1, 1, 54, 13); d.cut('z', 55, 6, 2, 'door'); d.room('stock', 185, 74, R - 1, back - 1); d.cut('z', 184, 79, 2, 'door');
    s.up.push(k ? { side: 'e', at: 55, a0: 17, dir: 1 } : { side: 'w', at: L, a0: 27, dir: -1 });
    const run = (side: Side, at: number, a0: number, dir: 1 | -1) => { if (!k) s.up.push({ side, at, a0, dir, free: true }); s.hold!.push({ x0: Math.min(a0 - dir * 3, a0 + dir * 10), x1: Math.max(a0 - dir * 3, a0 + dir * 10), z0: at - 1, z1: at + 4 }); };
    if (!k) s.up.push({ side: 'w', at: 184, a0: 70, dir: -1 }); for (const v of [37, 45]) { run('n', v, 91, 1); run('n', v, 148, -1); }
    s.marks.push({ tag: 'escalator', x0: k ? 101 : 87, x1: k ? 101 : 87, z0: 44, z1: 44 });
    for (const [u0, u1] of [[1, 43], [196, 238]]) for (const u of [u0 + 13, u0 + 28]) for (const v of k ? u0 > 1 ? [] : [44, 60, 74] : [38, 54, 70]) pillar(u, v);
    if (!k) {
      for (const u of [52, 64, 76, 88, 150, 162, 174, 186]) for (const v of [35, 51]) pillar(u, v); // what holds the walkways up
      s.marks.push({ tag: 'fountain', x0: 66, z0: 40, x1: 73, z1: 47 }, { tag: 'tree', x0: 167, z0: 41, x1: 172, z1: 46 }); for (const m of s.marks) if (m.tag !== 'escalator') s.hold!.push({ x0: m.x0 - 1, z0: m.z0 - 1, x1: m.x1 + 1, z1: m.z1 + 1 });
      d.down(A, S + 1, back - 1); d.down(B, S + 1, back - 1); d.room('mallentry', A + 1, S + 1, B - 1, back - 1); d.cut('x', S, A + 2, B - A - 3, 'open'); for (const u of [111, 115, 123, 127]) d.cut('x', back, u, 2, 'mdoor'); d.cut('x', back, 118, 4, 'window');
      shops(d, 56, R - 1, 1, N - 1, N, r.shuffle<Shop>([next(), next(), next(), next(), ['wc', 14, 'open'], ['security', 17, 'staff']])).forEach((q, i) => { if (i === 1 || i === 4) d.cut('x', 0, (q.u + q.e) >> 1, 2, 'mdoor'); });
      for (const q of [...shops(d, L + 1, A - 1, S + 1, back - 1, S, [next(), next()]), ...shops(d, B + 1, 183, S + 1, back - 1, S, [next(), next()])]) d.windows('x', back, q.u, q.e, 5, 11);
      for (const [u, sale] of [[1, 'market'], [196, 'diy']] as [number, Role][]) { // the two big shops, with their own doors to the street, and a loading bay behind
        d.across(21, u, u + 42, 'concrete'); d.room('warehouse', u, 1, u + 42, 20); d.room(sale, u, 22, u + 42, back - 1); d.cut('x', 21, u + 8, 3, 'gap'); d.cut('x', 21, u + 32, 2, 'door'); d.cut('z', u > 1 ? R : L, 38, 12, 'open'); s.marks.push({ tag: 'loading', x0: u + 20, x1: u + 20, z0: 6, z1: 6 });
        for (const v of [4, 13]) d.cut('z', u > 1 ? W - 1 : 0, v, 6, 'shutter', { up: r.next() < 0.25 }); for (const a of [16, 21]) d.cut('x', back, u + a, 2, 'mdoor'); for (const a of [3, 9, 27, 34]) d.cut('x', back, u + a, 5, 'window'); d.windows('z', u > 1 ? W - 1 : 0, 26, back - 2, 4, 16);
      }
      s.zeds = [46, 58];
    } else {
      s.voids = [[52, 88], [151, 187]].map(([a, b]) => ({ x0: a, z0: 37, x1: b, z1: 50 })); for (const q of s.voids) { s.hold.push({ x0: q.x0 - 1, z0: q.z0 - 1, x1: q.x1 + 1, z1: q.z1 + 1 }); for (const v of [q.z0 - 1, q.z1 + 1]) s.walls.push({ axis: 'x', at: v, a0: q.x0 - 1, a1: q.x1 + 1, mat: 'metal', ext: false, low: true }); for (const u of [q.x0 - 1, q.x1 + 1]) s.walls.push({ axis: 'z', at: u, a0: q.z0 - 1, a1: q.z1 + 1, mat: 'metal', ext: false, low: true }); }
      s.marks.push({ tag: 'railing', x0: 60, x1: 60, z0: 34, z1: 34 }); const list: Shop[] = r.shuffle<Shop>([['hunting', 22], ['holdout', 18, 'shut'], [small.pop()!, 22, 'shut'], next(), next(), next()]);
      shops(d, 56, R - 1, 1, N - 1, N, list); for (const q of shops(d, L + 1, 90, S + 1, back - 1, S, [next(), next()])) d.windows('x', back, q.u, q.e, 5, 11);
      for (const u of [91, 148]) d.down(u, S + 1, back - 1); d.room('foodcourt', 92, S + 1, 147, back - 1); d.cut('x', S, 94, 52, 'open'); d.windows('x', back, 92, 147, 6, 11); for (const u of [105, 133]) pillar(u, 70);
      const [q] = shops(d, 149, 183, S + 1, back - 1, S, [['bigkitchen', 14, 'staff'], next()]); d.cut('z', 148, 66, 3, 'gap'); d.windows('x', back, q.u, q.e, 3, 9);
      d.across(29, 1, L - 1, 'concrete'); d.room('furnish', 1, 1, L - 1, 28); d.room('depart', 1, N, L - 1, back - 1); d.cut('x', 29, 8, 8, 'open'); d.cut('x', 29, 32, 3, 'gap'); d.windows('z', 0, N + 2, back - 2, 4, 14); d.windows('x', back, 1, L - 1, 5, 11);
      for (const v of [N, S]) d.across(v, R + 1, W - 2, 'concrete'); d.room('cinema', R + 1, 1, W - 2, N - 1); d.room('cinemahall', R + 1, N + 1, W - 2, S - 1); d.room('cinema', R + 1, S + 1, W - 2, back - 1); for (const v of [N, S]) for (const u of [R + 5, W - 10]) d.cut('x', v, u, 3, 'gap'); d.windows('z', W - 1, N + 2, S - 2, 4, 9);
      for (const u of [L, R]) d.cut('z', u, 38, 12, 'open'); s.zeds = [32, 42];
    }
    return d;
  });
}
export const BIG = { hospital: { size: [90, 51], draw: hospital, taken: 0 }, apartments: { size: [84, 38], draw: apartments, taken: 0.42 }, school: { size: [108, 40], draw: school, taken: 0 }, firestation: { size: [60, 36], draw: firestation, taken: 0 }, mall: { size: [240, 88], draw: mall, taken: 0.4 } } as const;
export type BigKind = keyof typeof BIG;
export const isBig = (k: string): k is BigKind => Object.hasOwn(BIG, k);

/** x, z: the middle of it, in metres. */
export function drawBig(kind: BigKind, x: number, z: number, face: Side, r: Rng): Big {
  const [W, D] = BIG[kind].size, w = face === 'n' || face === 's' ? W : D, d = face === 'n' || face === 's' ? D : W, X0 = Math.round(x * 2 - w / 2), Z0 = Math.round(z * 2 - d / 2), flip = r.next() < 0.5, sheets = BIG[kind].draw(r).map(q => turn(q.s, W, D, X0, Z0, face, flip));
  const at = { s: [X0 + w / 2, Z0 + d], n: [X0 + w / 2, Z0], e: [X0 + w, Z0 + d / 2], w: [X0, Z0 + d / 2] }[face]; return { x0: X0, z0: Z0, x1: X0 + w - 1, z1: Z0 + d - 1, sheets, door: { x: at[0] / 2, z: at[1] / 2 }, taken: BIG[kind].taken };
}

/** A storey as walls to build, windows and doors to put in, and what furniture has to keep off. shift: cells east, for the storeys above. */
export function frame(s: Sheet, shift: number) {
  const cuts = new Map<number, Cut>(), wins: { cells: number[]; axis: Axis; nails: number }[] = [], doors: { cells: number[]; axis: Axis; mat: Mat; lock: boolean; nails: number; roll: boolean; up: boolean; flat?: FlatDoor }[] = [], keep = new Set<number>(), ways = new Set<number>(), at = (axis: Axis, l: number, a: number) => (axis === 'x' ? idx(a, l) : idx(l, a)) + shift;
  for (const c of s.cuts) {
    const cells = Array.from({ length: c.n }, (_, i) => at(c.axis, c.at, c.a + i)), n = c.axis === 'x' ? STRIDE : 1, win = c.kind === 'window'; if (cells.some(q => cuts.has(q))) continue;
    for (const q of cells) { cuts.set(q, c.kind); for (let i = win ? 1 : 2; i > 0; i--) { keep.add(q + n * i); keep.add(q - n * i); } if (!win) { ways.add(q + n); ways.add(q - n); } }
    if (win) wins.push({ cells, axis: c.axis, nails: c.shut?.nails ?? 0 }); else if (c.kind === 'door' || c.kind === 'mdoor' || c.kind === 'shutter') doors.push({ cells, axis: c.axis, mat: c.kind === 'door' ? 'wood' : 'metal', lock: !!c.shut?.lock, nails: c.shut?.nails ?? 0, roll: c.kind === 'shutter', up: !!c.shut?.up, flat: c.shut?.flat });
  }
  for (const q of s.clear) for (let z = q.z0; z <= q.z1; z++) for (let x = q.x0; x <= q.x1; x++) { keep.add(idx(x, z) + shift); if (x === (q.x0 + q.x1) >> 1 || z === (q.z0 + q.z1) >> 1) ways.add(idx(x, z) + shift); }
  const spec: WallSpec = new Map();
  for (const w of s.walls) for (let a = w.a0; a <= w.a1; a++) {
    const c = at(w.axis, w.at, a), old = spec.get(c), k = cuts.get(c); if (old) { old[w.axis] = true; continue; } if (k === 'open') continue;
    spec.set(c, { mat: w.mat, x: w.axis === 'x', z: w.axis === 'z', ext: w.ext, rows: Array.from({ length: ROWS }, (_, y) => w.low ? y === 0 : !k || y === 4 || (k === 'window' && y < 2)) });
  }
  return { spec, wins, doors, keep, ways, rooms: s.rooms.map(q => ({ ...q, x0: q.x0 + shift, x1: q.x1 + shift })) };
}
