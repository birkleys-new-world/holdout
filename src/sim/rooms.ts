// What stands in a room, and where: the same rules furnish the ground floor (worldgen.ts) and every storey above it (floors.ts).
// To add a kind of room, add a case to `furnish`. To add furniture, give it a size in PROPS or CONTAINERS, a model in view/models.ts,
// and use its name here. Names in PROPS are plain furniture; names in CONTAINERS can be searched. '*crate' is the loose crate, 'crate' the one you search.
import { CONTAINERS, type ContainerKind } from './items.ts';
import { steadyMath as Math, type Rng } from './rng.ts';
import { PROPS, type PropKind } from './sim.ts';
import { cellAt, idx } from './structures.ts';

/** In half-metre cells, both ends included. */
export interface Space { x0: number; z0: number; x1: number; z1: number }
export interface Spot { x: number; z: number; yaw: number }
type Side = 'n' | 's' | 'e' | 'w';
type Bit = ContainerKind | PropKind | '*crate';
export type Role = 'living' | 'kitchen' | 'bedroom' | 'bath' | 'storage' | 'study' | 'cabin' | 'shop' | 'stock' | 'office' | 'armory' | 'lockers' | 'cells' | 'waiting' | 'ward' | 'pharmacy' | 'warehouse' | 'garage' | 'barn' | 'barracks' | 'stash'
  | 'hall' | 'stairs' | 'changing' | 'reception' | 'er' | 'exam' | 'scan' | 'surgery' | 'icu' | 'beds' | 'station' | 'lab' | 'dispensary' | 'morgue' | 'wc' | 'laundry' | 'canteen'
  | 'corridor' | 'lobby' | 'caretaker' | 'bikes' | 'entry' | 'bedsit' | 'bare' | 'hoard' | 'greenery' | 'drinkers' | 'music' | 'workshop' | 'nursery' | 'holdout'
  | 'vault' | 'nursehome' | 'blockclinic'
  | 'schoolhall' | 'schoollobby' | 'classroom' | 'science' | 'library' | 'assembly' | 'lunchroom' | 'bigkitchen' | 'nurse' | 'principal' | 'shelter'
  | 'bays' | 'gear' | 'mechanics' | 'dispatch' | 'foyer' | 'bunks' | 'lounge' | 'landing' | 'chief' | 'rooftop'
  | 'mallhall' | 'mallentry' | 'market' | 'diy' | 'depart' | 'clothes' | 'electronics' | 'bookshop' | 'jeweller' | 'chemist' | 'cafe' | 'toyshop' | 'furnish' | 'sports' | 'hunting' | 'gym' | 'arcade' | 'foodcourt' | 'cinema' | 'cinemahall' | 'security';

export interface House {
  r: Rng; /** Cells nothing may stand on: in front of doors, windows and stairs. */ keep: Set<number>;
  /** Cells just inside each doorway. You can always walk from any of them to all the others in the same room. */ ways: Set<number>;
  box: (k: ContainerKind, x: number, z: number, yaw: number) => void; prop: (k: PropKind, x: number, z: number, yaw: number) => void;
  /** Lay tiles in this room. */ tile?: (q: Space) => void;
  /** Another say in whether these cells can be filled, and told of nothing else: upstairs also has to keep its stairs in reach. */ ok?: (cells: number[]) => boolean;
}
const sizeOf = (k: Bit) => k === '*crate' ? PROPS.crate.h : (CONTAINERS as Record<string, { h: [number, number, number] }>)[k]?.h ?? PROPS[k as PropKind].h;
const isBox = (k: Bit): k is ContainerKind => k in CONTAINERS;

export class Furnisher {
  used = new Set<number>(); private h: House;
  /** In front of things you search: somewhere to stand. */ private fronts = new Set<number>(); private stands: number[][] = [];
  constructor(h: House) { this.h = h; }

  private put(k: Bit, x: number, z: number, yaw: number) { if (k === '*crate') this.h.prop('crate', x, z, yaw); else if (isBox(k)) this.h.box(k, x, z, yaw); else this.h.prop(k, x, z, yaw); }
  private cells(x0: number, z0: number, x1: number, z1: number) { const l: number[] = []; for (let v = Math.floor(z0 * 2 + 0.16); v <= Math.floor(z1 * 2 - 0.16); v++) for (let u = Math.floor(x0 * 2 + 0.16); u <= Math.floor(x1 * 2 - 0.16); u++) l.push(idx(u, v)); return l; }
  /** The cells a box covers, for a yaw in quarter turns. */
  private under(s: Spot, hx: number, hz: number) { const t = Math.abs(Math.sin(s.yaw)) > 0.5, a = t ? hz : hx, b = t ? hx : hz; return this.cells(s.x - a, s.z - b, s.x + a, s.z + b); }
  /** Is there still a way, a metre wide, between all the doors, and to the front of everything you can search? */
  private open(q: Space, more: Set<number>) {
    const w = q.x1 - q.x0 + 1, d = q.z1 - q.z0 + 1, bad = new Uint8Array(w * d), seen = new Uint8Array(w * d), c = (u: number, v: number) => idx(q.x0 + u, q.z0 + v), ways: number[] = [];
    for (let v = 0; v < d; v++) for (let u = 0; u < w; u++) { const k = c(u, v); if (this.used.has(k) || more.has(k)) bad[v * w + u] = 1; if (this.h.ways.has(k)) ways.push(v * w + u); }
    const wide = (n: number) => { const u = n % w, v = (n - u) / w; return u < w - 1 && v < d - 1 && !bad[n] && !bad[n + 1] && !bad[n + w] && !bad[n + w + 1]; };
    let start = -1; const around = (n: number) => { const u = n % w, v = (n - u) / w; return [n, u ? n - 1 : -1, v ? n - w : -1, u && v ? n - w - 1 : -1].filter(m => m >= 0 && wide(m)); };
    for (const n of ways.length ? ways : Array.from({ length: w * d }, (_, i) => i)) { const a = around(n); if (a.length) { start = a[0]; break; } } if (start < 0) return false;
    const list = [start]; seen[start] = 1; for (const n of list) for (const m of [n % w ? n - 1 : -1, n % w < w - 1 ? n + 1 : -1, n - w, n + w]) if (m >= 0 && m < w * d && !seen[m] && wide(m)) { seen[m] = 1; list.push(m); }
    const there = (n: number) => around(n).some(m => seen[m]);
    return ways.every(there) && this.stands.every(s => s.some(k => { for (let v = 0; v < d; v++) { const u = k - c(0, v); if (u >= 0 && u < w) return there(v * w + u); } return false; }) || !s.some(k => this.inside(q, k)));
  }
  private inside(q: Space, k: number) { for (let v = q.z0; v <= q.z1; v++) { const u = k - idx(q.x0, v); if (u >= 0 && u <= q.x1 - q.x0) return true; } return false; }
  /** Take these cells if they are free and leave the room passable. */
  private claim(q: Space, cells: number[], loose = false, front: number[][] = []) {
    if (cells.some(c => this.used.has(c) || this.h.keep.has(c) || (!loose && this.fronts.has(c)) || !this.inside(q, c))) return false;
    const n = this.stands.length; this.stands.push(...front); const fine = this.open(q, new Set(cells)) && (this.h.ok?.(cells) ?? true);
    if (!fine) { this.stands.length = n; return false; } for (const c of cells) this.used.add(c); for (const f of front) for (const c of f) this.fronts.add(c); return true;
  }

  /** Things side by side against one wall, facing the room. Tries again without the last one if there is no wall long enough. */
  row(q: Space, ks: Bit[], least = 1): Spot[] | null {
    const { r } = this.h;
    for (let n = ks.length; n >= least; n--) {
      const l = ks.slice(0, n), hw = l.reduce((s, k) => s + sizeOf(k)[0] + 0.015, 0), hd = Math.max(...l.map(k => sizeOf(k)[2]));
      for (let t = 0; t < 16; t++) {
        const s = r.pick(['n', 's', 'e', 'w'] as Side[]), ax = s === 'n' || s === 's', lo = (ax ? q.x0 : q.z0) / 2, hi = (ax ? q.x1 : q.z1) / 2 + 0.5; if (hi - lo < hw * 2 + 0.04) continue;
        let a = r.range(lo + hw, hi - hw); if (r.next() < 0.6) a = r.next() < 0.5 ? lo + hw + 0.02 : hi - hw - 0.02; // people push things into corners
        const yaw = s === 'n' ? 0 : s === 's' ? Math.PI : s === 'w' ? Math.PI / 2 : -Math.PI / 2, fx = s === 'w' ? 1 : s === 'e' ? -1 : 0, fz = s === 'n' ? 1 : s === 's' ? -1 : 0, wall = s === 'n' ? q.z0 / 2 : s === 's' ? q.z1 / 2 + 0.5 : s === 'w' ? q.x0 / 2 : q.x1 / 2 + 0.5;
        const out: Spot[] = [], cells: number[] = [], front: number[][] = []; let u = -hw;
        for (const k of l) {
          const h = sizeOf(k), o = u + h[0] + 0.015, off = h[2] + 0.03; u += (h[0] + 0.015) * 2;
          const p = { x: ax ? a + o * (s === 'n' ? 1 : -1) : wall + fx * off, z: ax ? wall + fz * off : a + o * (s === 'w' ? -1 : 1), yaw }; out.push(p); cells.push(...this.under(p, h[0], h[2]));
          if (isBox(k)) front.push(this.under({ x: p.x + fx * (h[2] + 0.35), z: p.z + fz * (h[2] + 0.35), yaw }, Math.min(h[0], 0.4), 0.2));
        }
        void hd; if (this.claim(q, cells, false, front)) { l.forEach((k, i) => this.put(k, out[i].x, out[i].z, out[i].yaw)); return out; }
      }
    }
    return null;
  }
  /** The first of these rows that fits whole. */
  first(q: Space, ...rows: Bit[][]) { for (const ks of rows) { const l = this.row(q, ks, ks.length); if (l) return l; } return null; }
  /** Side by side as far as a wall allows, and the rest wherever there is room. */
  spread(q: Space, ks: Bit[], least = 2) { const n = this.row(q, ks, least)?.length ?? 0; this.each(q, ...ks.slice(n)); }
  /** One thing at a time, each along whatever wall has room. */
  each(q: Space, ...ks: Bit[]) { for (const k of ks) this.row(q, [k]); }
  /** Exactly here. */
  at(q: Space, k: Bit, x: number, z: number, yaw: number, turn = 0) { const h = sizeOf(k), s = { x, z, yaw }, loose = !isBox(k) && k !== '*crate' ? PROPS[k as PropKind].hold === undefined : k === '*crate'; if (!this.claim(q, this.under(s, h[0], h[2]), loose)) return false; this.put(k, x, z, yaw + turn); return true; }
  /** Somewhere in the middle, with room to walk round it. */
  free(q: Space, k: Bit, turn = 0): Spot | null {
    const { r } = this.h, h = sizeOf(k), m = 0.6;
    for (let t = 0; t < 14; t++) {
      const yaw = r.next() < 0.5 ? 0 : Math.PI / 2, a = yaw ? h[2] : h[0], b = yaw ? h[0] : h[2], w = (q.x1 - q.x0 + 1) / 2 - 2 * (a + m), d = (q.z1 - q.z0 + 1) / 2 - 2 * (b + m); if (w < 0 || d < 0) continue;
      const x = q.x0 / 2 + a + m + r.next() * w, z = q.z0 / 2 + b + m + r.next() * d; if (this.at(q, k, x, z, yaw, turn ? r.range(-turn, turn) : 0)) return { x, z, yaw };
    }
    return null;
  }
  /** Lengthways against a wall, the way a stretcher is parked in a corridor. */
  along(q: Space, k: Bit) {
    const { r } = this.h, h = sizeOf(k); for (let t = 0; t < 16; t++) {
      const ns = r.next() < (q.x1 - q.x0) / (q.x1 - q.x0 + q.z1 - q.z0), lo = (ns ? q.x0 : q.z0) / 2 + h[2] + 0.05, hi = (ns ? q.x1 : q.z1) / 2 + 0.5 - h[2] - 0.05; if (hi < lo) continue; const a = r.range(lo, hi), near = r.next() < 0.5, o = h[0] + 0.06;
      const x = ns ? a : near ? q.x0 / 2 + o : q.x1 / 2 + 0.5 - o, z = ns ? near ? q.z0 / 2 + o : q.z1 / 2 + 0.5 - o : a; if (this.at(q, k, x, z, ns ? Math.PI / 2 : 0, r.range(-0.05, 0.05))) return true;
    }
    return false;
  }
  /** Beds in rows, heads to two facing walls, with something beside each: the walls with the fewest doors and windows in them. */
  bays(q: Space, beside: Bit[], most: number, full = 0.9, step = 2.1) {
    const { r } = this.h, busy = (ns: boolean) => { let n = 0; for (let a = ns ? q.x0 : q.z0; a <= (ns ? q.x1 : q.z1); a++) for (const w of ns ? [q.z0, q.z1] : [q.x0, q.x1]) if (this.h.keep.has(ns ? idx(a, w) : idx(w, a))) n++; return n / (ns ? q.x1 - q.x0 : q.z1 - q.z0); };
    const deep = (ns: boolean) => (ns ? q.z1 - q.z0 : q.x1 - q.x0) + 1 >= 11, ns = deep(true) && (!deep(false) || busy(true) < busy(false)), lo = (ns ? q.x0 : q.z0) / 2, len = (ns ? q.x1 - q.x0 : q.z1 - q.z0) / 2 + 0.5, k = Math.max(1, Math.floor(len / step)), h = sizeOf('hbed'); let n = 0;
    for (let i = 0; i < k; i++) for (const near of [true, false]) {
      if (n >= most || r.next() > full) continue; const a = lo + len * (i + 0.5) / k, w = ns ? near ? q.z0 / 2 : q.z1 / 2 + 0.5 : near ? q.x0 / 2 : q.x1 / 2 + 0.5, o = (near ? 1 : -1) * (h[2] + 0.06), yaw = ns ? near ? 0 : Math.PI : near ? Math.PI / 2 : -Math.PI / 2, s = { x: ns ? a : w + o, z: ns ? w + o : a, yaw };
      if (!this.at(q, 'hbed', s.x, s.z, yaw)) continue; n++; const b = r.pick(beside), z = sizeOf(b); this.by(q, b, s, r.sign() * (h[0] + z[0] + 0.06), -h[2] + z[2], 0); if (r.next() < 0.25) this.by(q, 'divider', s, h[0] + 0.34, 0.35, Math.PI / 2, 0.08);
    }
    return n;
  }
  loose(q: Space, k: Bit, n: number) { for (let i = 0; i < n; i++) this.free(q, k, 0.3); }
  /** Beside something: u to its right, v out in front of it. */
  by(q: Space, k: Bit, s: Spot, u: number, v: number, turn: number, wobble = 0) { const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw); return this.at(q, k, s.x + cs * u + sn * v, s.z - sn * u + cs * v, s.yaw + turn, wobble ? this.h.r.range(-wobble, wobble) : 0); }
  /** A table with chairs pulled up to it. */
  table(q: Space, chairs = 2) { const s = this.free(q, 'table'); if (!s) return; const { r } = this.h; for (const [u, v, t] of r.shuffle([[-0.05, 0.68, Math.PI], [0.05, -0.68, 0], [0.95, 0, -Math.PI / 2], [-0.95, 0, Math.PI / 2]]).slice(0, chairs)) this.by(q, 'chair', s, u, v, t, 0.35); }
  /** Checkouts, somewhere in the room. */
  private till(q: Space, n: number) { for (let i = 0; i < n; i++) { const s = this.free(q, 'register'); if (s && i < 2) this.by(q, 'chair', s, 0, -0.6, 0, 0.5); } }
  /** Desks in rows, all facing the board. */
  pupils(q: Space, b: Spot) {
    const { r } = this.h, fx = Math.round(Math.sin(b.yaw)), fz = Math.round(Math.cos(b.yaw)), x0 = q.x0 / 2, x1 = q.x1 / 2 + 0.5, z0 = q.z0 / 2, z1 = q.z1 / 2 + 0.5, deep = fx ? x1 - x0 : z1 - z0, wide = fx ? z1 - z0 : x1 - x0, n = Math.max(1, Math.floor((wide - 1.6) / 1.45) + 1);
    for (let v = 3; v < deep - 1.1; v += 1.55) for (let i = 0; i < n; i++) { if (r.next() < 0.16) continue; const u = wide / 2 + (i - (n - 1) / 2) * 1.45; this.at(q, 'schooldesk', fx ? (fx > 0 ? x0 + v : x1 - v) : x0 + u, fz ? (fz > 0 ? z0 + v : z1 - v) : z0 + u, b.yaw + Math.PI, r.next() < 0.2 ? r.range(-0.7, 0.7) : r.range(-0.08, 0.08)); }
  }
  /** Beds for as many as would fit, and what they had brought with them. */
  camp(q: Space) {
    const { r } = this.h, w = (q.x1 - q.x0 + 1) / 2, d = (q.z1 - q.z0 + 1) / 2, long = w >= d, L = long ? w : d, D = long ? d : w, n = Math.floor((L - 4.5) / 1.65), m = Math.max(1, Math.floor((D - 5) / 2.9));
    for (let j = 0; j < m; j++) for (let i = 0; i <= n; i++) {
      if (r.next() < 0.2) continue; const u = 2.25 + i * 1.65, v = D / 2 + (j - (m - 1) / 2) * 2.9, x = q.x0 / 2 + (long ? u : v), z = q.z0 / 2 + (long ? v : u), yaw = long ? 0 : Math.PI / 2; if (!this.at(q, 'campcot', x, z, yaw, r.next() < 0.25 ? r.range(-0.6, 0.6) : r.range(-0.07, 0.07))) continue;
      const k = r.next(); if (k < 0.16) this.by(q, 'backpack', { x, z, yaw }, 0.72, -0.4, 0); else if (k < 0.2) this.by(q, 'pram', { x, z, yaw }, 0.75, 0.2, 0, 0.3);
    }
  }
  /** Rows of the same thing, back to back or not, with aisles you can walk down. */
  aisles(q: Space, ks: Bit[], most: number, gap = 1.5) {
    const { r } = this.h, w = (q.x1 - q.x0 + 1) / 2, d = (q.z1 - q.z0 + 1) / 2, long = w >= d, h = sizeOf(ks[0]), L = long ? w : d, D = long ? d : w; let n = 0;
    const across = Math.max(1, Math.floor((D - 2.4 + gap) / (h[2] * 2 + gap))), along = Math.floor((L - 2.8) / (h[0] * 2 + 0.02)), o0 = (D - (across * (h[2] * 2 + gap) - gap)) / 2 + h[2];
    for (let a = 0; a < across && n < most; a++) for (let i = 0; i < along && n < most; i++) {
      if (r.next() < 0.14) continue; const u = L / 2 + (i - (along - 1) / 2) * (h[0] * 2 + 0.02), v = o0 + a * (h[2] * 2 + gap), x = q.x0 / 2 + (long ? u : v), z = q.z0 / 2 + (long ? v : u);
      if (this.at(q, r.pick(ks), x, z, long ? (a % 2 ? Math.PI : 0) : (a % 2 ? -Math.PI / 2 : Math.PI / 2))) n++;
    }
    return n;
  }

  furnish(role: Role, q: Space) {
    const { r } = this.h, maybe = (p: number) => r.next() < p, area = (q.x1 - q.x0 + 1) * (q.z1 - q.z0 + 1) / 4, big = area > 16;
    switch (role) {
      case 'living': {
        const tv = this.row(q, r.pick<Bit[]>([['tvstand'], ['bookcase', 'tvstand'], ['tvstand', 'cabinet']]).slice() as Bit[]), seat = tv?.[tv.length > 1 && maybe(0.5) ? 1 : 0]; let sat = false;
        if (seat) for (const d of [2.5, 2.1, 2.9]) if (this.by(q, 'sofa', seat, 0, d, Math.PI)) { sat = true; this.by(q, 'coffee', seat, 0, d - 1.05, 0); if (maybe(0.6)) this.by(q, 'armchair', seat, r.sign() * 1.6, d - 0.7, r.sign() * Math.PI / 2); break; }
        if (!sat) this.row(q, maybe(0.5) ? ['sofa', 'armchair'] : ['sofa']);
        if (big) this.table(q, 2 + r.int(3)); if (maybe(0.6)) this.each(q, 'cabinet'); if (maybe(0.4)) this.each(q, 'bookcase'); if (maybe(0.55)) this.each(q, 'plant'); break;
      }
      case 'kitchen':
        this.h.tile?.(q); this.spread(q, r.pick<Bit[]>([['fridge', 'cupboard', 'sink', 'stove', 'cupboard'], ['stove', 'cupboard', 'sink', 'fridge'], ['sink', 'stove', 'cupboard', 'fridge', 'cupboard']]), 2);
        if (maybe(0.25)) this.each(q, 'cupboard'); this.table(q, 1 + r.int(4)); if (maybe(0.7)) this.each(q, 'bin'); break;
      case 'bedroom':
        if (area > 9) this.first(q, ...(maybe(0.6) ? [['nightstand', 'dbed', 'nightstand']] as Bit[][] : []), ['nightstand', 'dbed'], ['dbed'], ['bed', 'nightstand'], ['bed']); else this.first(q, maybe(0.5) ? ['bed', 'nightstand'] : ['nightstand', 'bed'], ['bed']);
        if (maybe(0.7)) this.each(q, 'dresser'); if (maybe(0.5)) this.each(q, 'wardrobe'); if (maybe(0.25)) { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.4); } if (maybe(0.25)) this.each(q, 'plant'); break;
      case 'bath': this.h.tile?.(q); this.row(q, maybe(0.5) ? ['toilet', 'basin'] : ['basin', 'toilet']); this.each(q, 'bath', 'medcab'); if (maybe(0.35)) this.each(q, 'washer'); break;
      case 'storage': this.each(q, 'toolbox'); if (maybe(0.5)) this.each(q, 'washer'); if (maybe(0.5)) this.each(q, 'shelf'); this.loose(q, '*crate', 1 + r.int(3)); if (maybe(0.35)) this.each(q, 'crate'); break;
      case 'study': { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.4); this.row(q, ['bookcase', 'bookcase']); if (maybe(0.6)) this.each(q, r.pick<Bit>(['sofa', 'armchair'])); if (maybe(0.5)) this.each(q, 'cabinet'); if (maybe(0.3)) this.each(q, 'toolbox'); if (maybe(0.4)) this.each(q, 'plant'); break; }
      case 'cabin': this.first(q, ['bed', 'nightstand'], ['bed']); this.spread(q, ['stove', 'cupboard']); this.each(q, r.pick<Bit>(['wardrobe', 'cabinet']), 'toolbox'); this.table(q, 1 + r.int(2)); break;
      case 'shop': {
        const c = this.free(q, 'register'); void c; this.aisles(q, ['goods'], Math.min(9, Math.floor(area / 9))); if (maybe(0.8)) this.row(q, ['cooler', 'cooler']); this.each(q, 'cabinet'); if (maybe(0.4)) this.each(q, 'vending'); if (maybe(0.6)) this.each(q, 'bin'); break;
      }
      case 'stock': this.row(q, ['crate', 'crate']); this.each(q, 'toolbox'); this.row(q, ['shelf', 'shelf']); this.loose(q, '*crate', 2 + r.int(3)); break;
      case 'office':
        for (let i = Math.min(4, 1 + Math.floor(area / 11)); i > 0; i--) { const d = maybe(0.5) ? this.free(q, 'desk') : this.row(q, ['desk'])?.[0]; if (d) this.by(q, 'chair', d, 0, 0.62, Math.PI, 0.5); }
        this.row(q, ['filing', 'filing', 'bookcase'], 1); if (maybe(0.4)) this.each(q, 'locker'); if (maybe(0.7)) this.each(q, 'bin'); if (maybe(0.5)) this.each(q, 'plant'); break;
      case 'armory': this.row(q, ['gunlocker', 'gunlocker']); this.each(q, 'ammobox', 'shelf'); break;
      case 'lockers': this.row(q, ['locker', 'locker', 'locker']); if (maybe(0.7)) this.row(q, ['locker', 'locker']); this.free(q, 'coffee'); if (maybe(0.5)) this.each(q, 'bin'); break;
      case 'cells': this.each(q, 'bed', 'toilet', 'bed'); if (maybe(0.6)) this.each(q, 'locker'); break;
      case 'waiting': {
        const d = this.free(q, 'desk'); if (d) this.by(q, 'chair', d, 0, 0.62, Math.PI, 0.4); this.row(q, ['sofa', 'plant']); this.row(q, ['sofa']); this.row(q, ['chair', 'chair', 'chair', 'chair'], 2); this.each(q, 'filing'); if (maybe(0.6)) this.each(q, 'vending'); this.each(q, 'bin'); break;
      }
      case 'ward': this.first(q, ['nightstand', 'bed'], ['bed']); this.first(q, ['bed', 'nightstand'], ['bed']); if (big) this.row(q, ['bed']); this.each(q, 'medcab'); if (maybe(0.6)) this.each(q, 'basin'); break;
      case 'pharmacy': this.row(q, ['medcab', 'medcab']); this.each(q, 'medcab', 'goods'); if (maybe(0.5)) this.each(q, 'basin'); break;
      case 'warehouse': {
        for (let i = 0; i < 4; i++) this.free(q, 'crate'); this.each(q, 'toolbox', 'crate', 'crate', 'filing'); this.aisles(q, ['shelf', 'shelf', '*crate'], 9, 2.4); this.loose(q, '*crate', 7); this.loose(q, 'barrel', 3); if (maybe(0.6)) { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.4); } break;
      }
      case 'garage': this.each(q, 'crate', 'toolbox'); this.row(q, ['toolbox', 'shelf']); this.loose(q, 'barrel', 2); this.loose(q, '*crate', 2); if (maybe(0.5)) this.each(q, 'shelf'); if (maybe(0.6)) this.each(q, 'bin'); break;
      case 'barn': this.each(q, 'toolbox', 'crate'); this.row(q, ['hay', 'hay', 'hay']); this.row(q, ['hay', 'hay']); if (maybe(0.6)) this.each(q, 'hay'); this.loose(q, '*crate', 3); this.loose(q, 'barrel', 1); break;
      case 'barracks': this.each(q, 'ammobox'); this.row(q, ['locker', 'locker', 'locker'], 3) ?? this.each(q, 'locker', 'locker', 'locker'); for (let i = 0; i < 2; i++) this.row(q, ['bed', 'nightstand', 'bed']); this.table(q, 3); break;
      // --- hospital
      case 'stairs': this.h.tile?.(q); break; // kept clear
      case 'changing': this.row(q, ['locker', 'locker', 'locker'], 1); this.row(q, ['basin']); this.free(q, 'seats'); this.each(q, 'bin'); break;
      case 'hall': { // whatever was being pushed along it when they ran
        this.h.tile?.(q); for (let i = Math.floor(area / 13); i > 0; i--) { const k = r.next(); if (k < 0.3) this.along(q, 'gurney'); else if (k < 0.45) this.free(q, 'wheelchair', 1.5); else if (k < 0.6) this.row(q, ['seats']); else if (k < 0.72) this.each(q, 'bin'); else if (k < 0.8) this.each(q, 'plant'); else if (k < 0.87) this.each(q, 'medcart'); else if (k < 0.93) this.free(q, 'ivstand'); else this.each(q, 'vending'); } break;
      }
      case 'reception': {
        const c = this.free(q, 'counter'); if (c) { this.by(q, 'counter', c, 2.02, 0, 0); this.by(q, 'chair', c, 0, -0.75, 0, 0.4); } this.aisles(q, ['seats'], 8, 1.3); this.row(q, ['filing', 'filing'], 1); this.row(q, ['vending', 'vending'], 1); this.each(q, 'plant', 'plant', 'bin'); this.free(q, 'wheelchair', 1.5); if (maybe(0.7)) this.free(q, 'gurney', 0.6); break;
      }
      case 'er': this.bays(q, ['medcart', 'ivstand', 'ivstand'], 6, 0.85); this.row(q, ['basin']); this.each(q, 'medcab'); this.loose(q, 'gurney', 2); this.loose(q, 'divider', 2); this.each(q, 'bin'); break;
      case 'exam': { this.first(q, ['hbed']); const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.5); this.row(q, ['basin']); if (maybe(0.5)) this.each(q, 'medcart'); if (maybe(0.6)) this.free(q, 'divider', 0.4); if (maybe(0.5)) this.each(q, 'filing'); break; }
      case 'scan': this.free(q, 'scanner'); this.row(q, ['desk', 'filing'], 1); this.along(q, 'gurney'); if (maybe(0.5)) this.free(q, 'wheelchair', 1); break;
      case 'surgery': { const t = this.free(q, 'optable'); if (t) { this.by(q, 'ivstand', t, 0.75, -0.7, 0); this.by(q, 'medcart', t, -1.15, 0.2, Math.PI / 2); } this.row(q, ['basin', 'basin'], 1); this.each(q, 'medcart'); if (maybe(0.6)) this.each(q, 'medcab'); if (maybe(0.7)) this.along(q, 'gurney'); this.each(q, 'bin'); break; }
      case 'icu': this.bays(q, ['medcart', 'ivstand'], 8, 1, 2.3); this.free(q, 'counter'); this.each(q, 'medcab', 'bin'); break;
      case 'beds': this.bays(q, ['nightstand', 'nightstand', 'ivstand'], 6, 0.88); this.row(q, ['basin']); if (maybe(0.4)) this.free(q, 'wheelchair', 1.5); if (maybe(0.3)) this.free(q, 'divider', 0.5); if (maybe(0.25)) this.each(q, 'wardrobe'); break;
      case 'station': { const c = this.free(q, 'counter'); if (c) { this.by(q, 'counter', c, 2.02, 0, 0); this.by(q, 'chair', c, 0.2, -0.75, 0, 0.5); } this.row(q, ['desk', 'filing', 'filing'], 1); this.each(q, 'medcab', 'medcart', 'bin'); break; }
      case 'lab': this.row(q, ['labbench', 'labbench', 'labbench'], 1); this.row(q, ['labbench', 'labbench'], 1); this.free(q, 'labbench'); this.each(q, 'fridge', 'medshelf', 'basin'); if (maybe(0.6)) this.each(q, 'filing'); this.loose(q, 'chair', 2); break;
      case 'dispensary': this.row(q, ['medshelf', 'medshelf', 'medshelf'], 1); this.row(q, ['medshelf', 'medshelf'], 1); this.each(q, 'medcab'); this.free(q, 'counter'); if (maybe(0.5)) this.each(q, 'fridge'); break;
      case 'morgue': this.row(q, ['coldroom', 'coldroom', 'coldroom'], 1); this.row(q, ['coldroom', 'coldroom'], 1); this.free(q, 'optable'); this.along(q, 'gurney'); this.along(q, 'gurney'); this.row(q, ['basin']); break;
      case 'wc': this.h.tile?.(q); this.row(q, ['toilet', 'toilet', 'toilet'], 1); this.row(q, ['basin', 'basin', 'basin'], 1); if (maybe(0.5)) this.row(q, ['toilet', 'toilet'], 1); this.each(q, 'bin'); break;
      case 'laundry': this.row(q, ['washer', 'washer', 'washer'], 1); this.row(q, ['shelf', 'shelf'], 1); this.loose(q, '*crate', 2); this.along(q, 'gurney'); break;
      case 'canteen': for (let i = Math.min(4, Math.floor(area / 13)); i > 0; i--) this.table(q, 2 + r.int(3)); this.row(q, ['cooler', 'vending'], 1); this.row(q, ['fridge', 'sink', 'stove', 'cupboard'], 2); this.each(q, 'bin'); break;
      // --- flats
      case 'corridor': this.h.tile?.(q); for (let i = 2 + r.int(3); i > 0; i--) { const k = r.next(); if (k < 0.25) this.along(q, 'bike'); else if (k < 0.45) this.along(q, 'pram'); else if (k < 0.6) this.each(q, 'plant'); else if (k < 0.75) this.each(q, 'bin'); else if (k < 0.9) this.each(q, '*crate'); else this.free(q, 'mattress', 0.5); } break;
      case 'lobby': this.h.tile?.(q); this.row(q, ['postboxes', 'postboxes'], 1); if (maybe(0.7)) this.along(q, 'pram'); this.each(q, 'plant', 'bin'); if (maybe(0.5)) this.each(q, 'seats'); break;
      case 'caretaker': { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.4); this.row(q, ['toolbox', 'filing'], 1); this.first(q, ['bed']); this.each(q, 'locker'); if (maybe(0.5)) this.each(q, 'plant'); break; }
      case 'bikes': this.h.tile?.(q); for (let i = 4 + r.int(3); i > 0; i--) this.along(q, 'bike'); this.along(q, 'pram'); this.row(q, ['shelf', 'shelf'], 1); this.row(q, ['washer', 'washer'], 1); this.loose(q, '*crate', 2); this.each(q, 'toolbox'); break;
      case 'entry': if (maybe(0.55)) this.each(q, 'wardrobe'); else this.each(q, 'cabinet'); if (maybe(0.2)) this.along(q, 'bike'); if (maybe(0.2)) this.each(q, 'plant'); break;
      case 'bedsit': { this.first(q, ['bed', 'nightstand'], ['bed']); const tv = this.row(q, ['tvstand']); if (!(tv && this.by(q, 'armchair', tv[0], 0, 1.8, Math.PI))) this.each(q, 'armchair'); if (maybe(0.6)) this.each(q, 'wardrobe'); if (maybe(0.5)) this.each(q, 'bookcase'); if (maybe(0.5)) this.table(q, 1); break; }
      case 'bare': { const k = r.next(); if (k < 0.3) this.free(q, 'mattress', 0.6); else if (k < 0.5) this.loose(q, 'chair', 1 + r.int(2)); else if (k < 0.65) this.loose(q, '*crate', 1); else if (k < 0.8 && big) this.each(q, 'sofa'); if (maybe(0.28)) this.each(q, r.pick<Bit>(['cabinet', 'dresser', 'cupboard', 'bin'])); break; } // somebody has been through it
      case 'hoard': this.aisles(q, ['shelf', '*crate', '*crate', 'bookcase'], 5, 1.4); this.each(q, 'crate', '*crate', 'cabinet', '*crate', 'bin', 'armchair'); this.loose(q, '*crate', 3); break;
      case 'greenery': this.row(q, ['plant', 'plant', 'plant', 'plant'], 2); this.row(q, ['plant', 'plant', 'plant'], 1); this.row(q, maybe(0.5) ? ['sofa'] : ['armchair']); this.table(q, 1); this.each(q, 'plant', 'cabinet', 'plant'); break;
      case 'drinkers': this.table(q, 4); this.row(q, ['sofa']); this.each(q, 'tvstand', 'bin'); this.loose(q, 'chair', 1); if (maybe(0.6)) this.free(q, 'mattress', 0.6); break;
      case 'music': { const s = this.row(q, ['piano']); if (s) this.by(q, 'chair', s[0], 0, 0.62, Math.PI, 0.3); this.row(q, ['sofa']); this.row(q, ['bookcase', 'plant'], 1); if (maybe(0.5)) this.each(q, 'cabinet'); break; }
      case 'workshop': this.row(q, ['toolbox', 'shelf'], 1); { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.4); } if (maybe(0.5)) this.each(q, 'bike'); this.loose(q, '*crate', 2); if (maybe(0.5)) this.each(q, 'crate'); break;
      case 'nursery': this.each(q, 'cot', 'dresser'); if (maybe(0.5)) this.first(q, ['bed']); if (maybe(0.5)) this.free(q, 'pram', 1); if (maybe(0.5)) this.each(q, 'bookcase'); break;
      case 'holdout': this.each(q, 'gunlocker', 'ammobox', 'duffel', 'medcab'); this.free(q, 'mattress', 0.3); this.each(q, 'crate'); this.loose(q, '*crate', 2); if (maybe(0.5)) this.table(q, 1); break;
      // the flats worth a key: a gun collector's or an officer's strongroom, a nurse's or doctor's bedroom, and the block's own clinic
      case 'vault': this.row(q, ['gunlocker', 'gunlocker', 'gunlocker'], 1); this.each(q, 'gunlocker', 'ammobox', 'ammobox'); if (maybe(0.5)) this.each(q, 'duffel'); break;
      case 'nursehome': this.first(q, ['bed', 'nightstand'], ['bed']); this.row(q, ['medcab', 'medshelf'], 1); this.each(q, 'medcab', 'medshelf'); if (maybe(0.5)) this.each(q, 'wardrobe'); break;
      case 'blockclinic': this.first(q, ['hbed']); this.row(q, ['medshelf', 'medcab'], 1); this.each(q, 'medcab', 'basin'); { const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.5); } if (maybe(0.5)) this.each(q, 'medcart'); break;
      // --- mall
      case 'mallhall': this.h.tile?.({ x0: q.x0 - 1, z0: q.z0 - 1, x1: q.x1 + 1, z1: q.z1 + 1 }); for (let i = Math.floor(area / 25); i > 0; i--) { const k = r.next(); if (k < 0.24) this.free(q, 'planter'); else if (k < 0.5) this.free(q, 'mallbench'); else if (k < 0.62) this.row(q, ['bin']); else if (k < 0.7) this.free(q, 'kiosk'); else if (k < 0.78) this.row(q, ['vending', 'vending'], 1); else if (k < 0.9) this.free(q, 'trolley', 3); else this.free(q, 'mannequin', 3); } break;
      case 'mallentry': this.h.tile?.({ x0: q.x0 - 1, z0: q.z0 - 1, x1: q.x1 + 1, z1: q.z1 + 1 }); this.row(q, ['vending', 'vending'], 1); this.row(q, ['mallbench'], 1); this.row(q, ['mallbench'], 1); this.each(q, 'planter', 'planter', 'bin', 'bin'); this.loose(q, 'trolley', 4); this.free(q, 'counter'); break;
      case 'market': this.h.tile?.(q); this.row(q, ['cooler', 'cooler', 'cooler', 'cooler', 'cooler'], 2); this.row(q, ['cooler', 'cooler', 'fridge', 'fridge'], 2); this.row(q, ['cooler', 'cooler', 'cooler'], 1); this.till(q, 5); this.aisles(q, ['goods', 'goods', 'shelf', 'shelf'], 74, 1.7); this.loose(q, 'trolley', 7); this.loose(q, '*crate', 2); this.each(q, 'bin'); break;
      case 'diy': this.first(q, ['bench']); this.row(q, ['toolbox', 'toolbox'], 1); this.till(q, 3); this.aisles(q, ['toolshelf', 'shelf', 'shelf', 'toolshelf', '*crate'], 56, 2); this.each(q, 'crate', 'crate', 'bin'); this.loose(q, 'trolley', 4); this.loose(q, 'barrel', 5); this.loose(q, '*crate', 5); break;
      case 'depart': this.till(q, 3); this.aisles(q, ['clothesrack', 'clothesrack', 'clothesrack', 'mannequin', 'shelf'], 62, 1.8); this.row(q, ['display', 'display', 'display'], 1); this.row(q, ['wardrobe', 'wardrobe', 'wardrobe'], 1); this.each(q, 'seats', 'plant', 'bin'); this.loose(q, 'mannequin', 5); break;
      case 'clothes': this.till(q, 1); this.aisles(q, ['clothesrack', 'clothesrack', 'mannequin', 'shelf'], 13, 1.9); this.row(q, ['clothesrack', 'clothesrack'], 1); this.row(q, ['wardrobe', 'wardrobe'], 1); this.loose(q, 'mannequin', 3); this.each(q, 'seats'); break;
      case 'electronics': this.till(q, 1); this.aisles(q, ['display', 'shelf', 'display'], 10, 1.9); this.row(q, ['tvstand', 'tvstand', 'tvstand'], 1); this.row(q, ['tvstand', 'tvstand'], 1); this.row(q, ['washer', 'washer', 'fridge', 'stove'], 2); this.each(q, 'desk', 'bin'); break;
      case 'bookshop': this.till(q, 1); this.aisles(q, ['bookcase', 'shelf', 'bookcase'], 14, 1.8); this.row(q, ['bookcase', 'bookcase', 'bookcase'], 1); this.row(q, ['bookcase', 'bookcase'], 1); this.each(q, 'armchair', 'armchair', 'plant'); this.free(q, 'coffee'); break;
      case 'jeweller': this.h.tile?.(q); for (let i = 0; i < 4; i++) this.free(q, 'display'); this.row(q, ['display', 'display', 'display'], 1); this.till(q, 1); this.each(q, 'desk', 'filing', 'locker', 'plant', 'armchair'); break;
      case 'chemist': this.h.tile?.(q); this.till(q, 1); this.aisles(q, ['medshelf', 'medshelf', 'shelf'], 9, 1.9); this.row(q, ['medcab', 'medcab'], 1); this.row(q, ['medshelf', 'medshelf'], 1); this.each(q, 'desk', 'seats', 'bin'); break;
      case 'cafe': this.h.tile?.(q); { const c = this.free(q, 'counter'); if (c) this.by(q, 'counter', c, 2.02, 0, 0); } this.row(q, ['cooler', 'cooler'], 1); this.row(q, ['sink', 'stove', 'cupboard', 'fridge'], 2); for (let i = 0; i < 6; i++) this.table(q, 2 + r.int(3)); this.each(q, 'plant', 'plant', 'bin'); break;
      case 'toyshop': this.till(q, 1); this.aisles(q, ['shelf', 'goods', 'shelf', 'shelf'], 11, 1.8); this.along(q, 'bike'); this.along(q, 'bike'); this.free(q, 'pram', 2); this.row(q, ['shelf', 'shelf'], 1); this.each(q, 'cot', 'piano', 'bin'); break;
      case 'furnish': this.till(q, 1); for (let i = Math.min(4, Math.floor(area / 34)); i > 0; i--) { const s = this.free(q, 'sofa'); if (s) { this.by(q, 'coffee', s, 0, 1.05, 0); this.by(q, 'armchair', s, 1.7, 1, -Math.PI / 2); } this.free(q, 'dbed'); this.table(q, 4); this.row(q, ['dresser', 'nightstand', 'wardrobe'], 1); } this.row(q, ['bath'], 1); this.each(q, 'desk', 'bookcase', 'cot', 'plant'); break;
      case 'sports': this.till(q, 1); this.aisles(q, ['sportrack', 'clothesrack', 'shelf'], 9, 1.9); this.row(q, ['sportrack', 'sportrack'], 1); for (let i = 0; i < 3; i++) this.along(q, 'bike'); this.free(q, 'treadmill'); this.each(q, 'hoop', 'locker', 'mannequin'); break;
      case 'hunting': this.till(q, 1); this.row(q, ['gunlocker', 'display', 'display'], 2); this.row(q, ['sportrack', 'sportrack'], 1); this.aisles(q, ['clothesrack', 'shelf', 'display'], 7, 1.9); this.each(q, 'ammobox', 'mannequin', 'locker'); break;
      case 'gym': for (let i = 0; i < 7; i++) this.free(q, 'treadmill'); this.row(q, ['lockers', 'lockers'], 1); this.row(q, ['locker', 'locker'], 1); this.row(q, ['sportrack'], 1); this.each(q, 'mallbench', 'mallbench', 'cooler', 'counter', 'bin'); break;
      case 'arcade': this.aisles(q, ['arcade'], 22, 1.5); this.row(q, ['arcade', 'arcade', 'arcade', 'arcade'], 1); this.row(q, ['vending', 'vending'], 1); this.each(q, 'counter', 'seats', 'bin'); break;
      case 'foodcourt': this.h.tile?.(q); this.row(q, ['cooler', 'vending', 'vending'], 1); this.row(q, ['counter', 'counter', 'counter'], 1); this.row(q, ['counter', 'counter'], 1); this.aisles(q, ['lunchtable'], 24, 1.7); for (let i = 0; i < 4; i++) this.each(q, 'bin'); this.loose(q, 'chair', 4); this.each(q, 'planter', 'planter'); this.free(q, 'backpack', 1); break;
      case 'cinema': this.first(q, ['screen']); this.aisles(q, ['seats'], 54, 1.15); this.free(q, 'backpack', 1); this.each(q, 'bin', 'bin'); break;
      case 'cinemahall': this.h.tile?.(q); this.row(q, ['counter', 'counter', 'counter'], 1); this.row(q, ['vending', 'cooler', 'vending'], 1); this.each(q, 'mallbench', 'mallbench', 'planter', 'planter', 'bin'); this.row(q, ['arcade', 'arcade', 'arcade'], 1); this.till(q, 1); break;
      case 'security': { for (let i = 0; i < 2; i++) { const d = this.row(q, ['desk', 'desk'], 1); if (d) for (const s of d) this.by(q, 'chair', s, 0, 0.62, Math.PI, 0.5); } this.row(q, ['gunlocker'], 1); this.row(q, ['locker', 'locker', 'locker'], 1); this.each(q, 'medcab', 'filing', 'filing', 'cooler', 'sofa', 'bin'); break; }
      // --- fire station
      case 'bays': this.row(q, ['gearrack', 'gearrack', 'gearrack'], 1); this.row(q, ['hoserack', 'hoserack'], 1); this.row(q, ['hoserack'], 1); this.row(q, ['toolbox', 'shelf'], 1); this.each(q, 'crate', 'bin'); for (let i = 0; i < 2; i++) this.along(q, 'barrel'); this.free(q, '*crate', 1); break;
      case 'gear': this.row(q, ['gearrack', 'gearrack', 'gearrack', 'gearrack'], 2); this.row(q, ['gearrack', 'gearrack'], 1); this.row(q, ['locker', 'locker'], 1); this.free(q, 'seats'); this.each(q, 'hoserack', 'bin'); break;
      case 'mechanics': this.first(q, ['bench']); this.row(q, ['toolbox', 'toolbox'], 1); this.row(q, ['shelf', 'shelf'], 1); this.each(q, 'crate', 'hoserack', 'bin'); this.loose(q, 'barrel', 1); this.loose(q, '*crate', 1); break;
      case 'dispatch': for (let i = 0; i < 2; i++) { const d = this.row(q, ['desk', 'desk'], 1); if (d) for (const s of d) this.by(q, 'chair', s, 0, 0.62, Math.PI, 0.5); } this.row(q, ['filing', 'filing'], 1); this.each(q, 'cabinet', 'plant', 'cooler', 'bin'); break;
      case 'foyer': this.h.tile?.(q); this.row(q, ['seats']); this.each(q, 'medcab', 'plant', 'counter', 'bin'); break;
      case 'bunks': for (let i = 0; i < 3; i++) this.row(q, ['bed', 'nightstand', 'bed'], 1); this.row(q, ['locker', 'locker', 'locker'], 1); this.row(q, ['wardrobe'], 1); this.free(q, 'seats'); break;
      case 'lounge': this.row(q, ['sofa']); this.each(q, 'armchair', 'armchair', 'bookcase', 'cupboard', 'plant'); this.free(q, 'coffee'); this.table(q, 4); break;
      case 'landing': this.row(q, ['gearrack', 'gearrack'], 1); this.each(q, 'plant'); break;
      case 'chief': { const d = this.free(q, 'desk'); if (d) this.by(q, 'chair', d, 0, -0.62, 0, 0.4); this.row(q, ['filing', 'bookcase'], 1); this.each(q, 'cabinet', 'bed', 'plant', 'duffel'); break; }
      case 'rooftop': this.free(q, 'vent'); this.free(q, 'vent'); this.free(q, 'vent'); this.free(q, '*crate', 1); this.free(q, 'chair', 3); if (maybe(0.4)) this.free(q, 'crate'); break;
      // --- school
      case 'schoolhall': this.h.tile?.(q); for (let i = Math.floor(area / 11); i > 0; i--) { const k = r.next(); if (k < 0.72) this.row(q, ['lockers', 'lockers', 'lockers'], 1); else if (k < 0.84) this.row(q, ['locker'], 1); else if (k < 0.92) this.each(q, 'bin'); else this.each(q, 'seats'); } for (let i = 1 + r.int(3); i > 0; i--) this.free(q, 'backpack', 1); if (maybe(0.5)) this.free(q, 'schooldesk', 1.5); break;
      case 'schoollobby': this.h.tile?.(q); this.row(q, ['counter']); this.row(q, ['seats', 'seats'], 1); this.each(q, 'plant', 'plant', 'vending', 'bin', 'seats'); this.free(q, 'backpack', 1); break;
      case 'classroom': { const b = this.row(q, ['blackboard'])?.[0]; if (b) { const e = r.sign(); if (this.by(q, 'desk', b, e * 1.1, 1.75, 0)) this.by(q, 'chair', b, e * 1.1, 1.05, 0, 0.4); this.pupils(q, b); } if (maybe(0.7)) this.each(q, 'bookcase'); if (maybe(0.5)) this.each(q, 'plant'); if (maybe(0.4)) this.each(q, 'piano'); for (let i = 1 + r.int(2); i > 0; i--) this.free(q, 'backpack', 1); if (maybe(0.4)) this.each(q, 'bin'); break; }
      case 'science': this.h.tile?.(q); this.row(q, ['blackboard']); this.aisles(q, ['labbench'], 6, 1.6); this.each(q, 'medshelf', 'basin', 'fridge'); this.loose(q, 'chair', 4); this.each(q, 'desk'); if (maybe(0.6)) this.free(q, 'backpack', 1); break;
      case 'library': this.aisles(q, ['shelf', 'shelf', 'shelf', 'bookcase'], 14, 1.5); this.row(q, ['counter']); this.table(q, 3); this.table(q, 2); this.each(q, 'desk', 'plant', 'armchair', 'plant'); this.free(q, 'backpack', 1); break;
      case 'assembly': this.row(q, ['piano']); this.aisles(q, ['seats'], 26, 1.15); this.each(q, 'counter', 'cabinet', '*crate', 'plant'); this.free(q, 'backpack', 1); break;
      case 'lunchroom': this.h.tile?.(q); this.aisles(q, ['lunchtable'], 9, 1.4); this.row(q, ['vending', 'cooler'], 1); this.each(q, 'bin', 'bin'); this.free(q, 'backpack', 1); if (maybe(0.5)) this.free(q, 'backpack', 1); break;
      case 'bigkitchen': this.h.tile?.(q); this.row(q, ['stove', 'stove', 'sink'], 1); this.row(q, ['fridge', 'fridge', 'cupboard'], 1); this.row(q, ['cupboard', 'shelf'], 1); this.free(q, 'counter'); this.each(q, 'crate', 'bin'); break;
      case 'nurse': { this.h.tile?.(q); this.first(q, ['hbed']); this.each(q, 'medcab', 'medshelf'); const d = this.row(q, ['desk']); if (d) this.by(q, 'chair', d[0], 0, 0.62, Math.PI, 0.5); this.free(q, 'divider', 0.3); this.each(q, 'seats', 'basin', 'bin'); break; }
      case 'principal': { const d = this.free(q, 'desk'); if (d) this.by(q, 'chair', d, 0, -0.62, 0, 0.4); this.row(q, ['bookcase', 'filing'], 1); this.each(q, 'cabinet', 'sofa', 'plant', 'duffel'); if (maybe(0.35)) this.each(q, 'gunlocker'); break; }
      case 'shelter': // the soldiers who guarded it had a corner of their own
        this.row(q, ['gunlocker', 'ammobox'], 1); this.row(q, ['reliefbox', 'reliefbox', 'reliefbox'], 1); this.row(q, ['reliefbox', 'reliefbox'], 1); this.row(q, ['bleacher', 'bleacher', 'bleacher'], 1); this.row(q, ['hoop']); this.row(q, ['hoop']); this.row(q, ['hbed', 'medcart'], 1); this.camp(q); this.each(q, 'divider', 'duffel'); this.free(q, 'divider', 0.5); break;
      case 'stash': this.each(q, 'gunlocker', 'ammobox', 'medcab', 'gunlocker', 'duffel', 'bed'); if (maybe(0.6)) this.table(q, 1); break; // somebody held out up here
    }
  }
}
