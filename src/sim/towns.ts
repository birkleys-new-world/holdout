// How a town is laid out: two main roads that cross, side streets that turn off them wherever they like, and buildings along the streets
// with gaps, yards and different distances from the road. Shops and the like gather near the crossing; houses thin out towards the edge.
import type { Mat } from './config.ts';
import type { ContainerKind } from './items.ts';
import { steadyMath as Math, type Rng } from './rng.ts';
import type { PropKind } from './sim.ts';
import type { BKind, Built, Lamp, Side } from './worldgen.ts';

const GROUND = { dirt: 2, lot: 3, field: 8 };
/** side: metres from the crossing to a side street. arm: how long its two halves can be. homes: how many houses. setback: metres from the road to a front wall. */
export const TOWN = { half: [74, 64], side: [[30, 56], [32, 50]], arm: [24, 56], width: 6, homes: [21, 30], setback: { house: [3.5, 9], other: [4, 7] }, lots: 2, places: ['police', 'clinic', 'store', 'store', 'garage'] as BKind[] };

interface Street { pts: { x: number; z: number }[]; /** runs along x */ ax: boolean; w: number; main: boolean }
interface Tools {
  r: Rng; tx: number; tz: number; lamps: Lamp[];
  road: (pts: Street['pts'], width: number, paved: boolean) => void; plaza: (x: number, z: number, r: number) => void; fill: (x0: number, z0: number, x1: number, z1: number, t: number, over?: boolean) => void; free: (x: number, z: number) => boolean;
  car: (x: number, z: number, yaw: number, gap?: number) => void; size: (k: BKind) => [number, number]; building: (k: BKind, x: number, z: number, f: Side, size?: [number, number]) => Built;
  fence: (axis: 'x' | 'z', a0: number, a1: number, at: number, mat: Mat, gaps?: [number, number][]) => void; box: (k: ContainerKind, x: number, z: number, yaw: number) => void; prop: (k: PropKind, x: number, z: number, yaw: number) => void;
  hits: (x: number, z: number, hx: number, hz: number) => boolean; onRoad: (x: number, z: number, hx: number, hz: number) => boolean; claim: (x: number, z: number, hx: number, hz: number) => void;
  crowd: (x: number, z: number, n: number, spread: number, opt?: { armored?: number }) => void; mark: (k: BKind, x: number, z: number) => void;
}

export function layTown(t: Tools) {
  const { r, tx, tz, fill } = t, [HX, HZ] = TOWN.half, streets: Street[] = [
    { pts: [{ x: tx - HX, z: tz }, { x: tx + HX, z: tz }], ax: true, w: 8, main: true }, { pts: [{ x: tx, z: tz - HZ }, { x: tx, z: tz + HZ }], ax: false, w: 8, main: true }];
  // Two streets off each main road. An arm that is left out makes a T, not a cross; each bends a little on its way.
  for (const ax of [false, true]) for (const s of [-1, 1]) {
    const [lo, hi] = TOWN.side[ax ? 1 : 0], o = s * r.range(lo, hi), most = ax ? HX - 6 : HZ - 6, arm = () => Math.min(most, r.range(TOWN.arm[0], TOWN.arm[1])); let a = arm(), b = arm(); const k = r.next(); if (k < 0.2) a = 0; else if (k < 0.4) b = 0;
    const p1 = r.range(-5, 5), p2 = r.range(-5, 5), pts: Street['pts'] = [], n = 10;
    for (let i = 0; i <= n; i++) { const u = -a + (a + b) * i / n, q = u < 0 ? u / Math.max(a, 1) : u / Math.max(b, 1), w = o + q * q * (u < 0 ? p1 : p2); pts.push(ax ? { x: tx + u, z: tz + w } : { x: tx + w, z: tz + u }); }
    t.road(pts, TOWN.width, true); streets.push({ pts, ax, w: TOWN.width, main: false });
    for (const e of [a ? pts[0] : null, b ? pts[n] : null]) if (e && r.next() < 0.5) t.plaza(e.x, e.z, 5); // somewhere to turn round
  }

  // Every few metres along both sides of every street is a place something could stand.
  interface Slot { x: number; z: number; f: Side; w: number; d: number; main: boolean }
  const slots: Slot[] = [];
  const walk = (s: Street, step: () => number, f: (x: number, z: number) => void) => {
    let left = step() / 2; for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1], b = s.pts[i], l = Math.hypot(b.x - a.x, b.z - a.z); let at = left; for (; at < l; at += step()) f(a.x + (b.x - a.x) * at / l, a.z + (b.z - a.z) * at / l); left = at - l; }
  };
  for (const s of streets) walk(s, () => 2.5, (x, z) => { for (const sd of [-1, 1]) slots.push({ x, z, f: s.ax ? (sd < 0 ? 's' : 'n') : sd < 0 ? 'e' : 'w', w: s.w, d: Math.hypot(x - tx, z - tz), main: s.main }); });
  r.shuffle(slots); // never sort(() => random): each browser sorts its own way, and the town would differ between friends
  const out = (f: Side) => f === 's' ? [0, -1] : f === 'n' ? [0, 1] : f === 'e' ? [-1, 0] : [1, 0]; // away from the street
  const place = (k: BKind, s: Slot, gap: number) => {
    let [w, d] = t.size(k); if (s.f === 'e' || s.f === 'w') [w, d] = [d, w];
    const [nx, nz] = out(s.f), hx = w / 4, hz = d / 4, [lo, hi] = k === 'house' ? TOWN.setback.house : TOWN.setback.other, back = s.w / 2 + r.range(lo, hi) + (nx ? hx : hz), x = s.x + nx * back, z = s.z + nz * back;
    if (t.hits(x, z, hx + gap, hz + gap) || t.onRoad(x, z, hx + 1.5, hz + 1.5)) return null; return t.building(k, x, z, s.f, [w, d]);
  };
  /** From the front of a building to the kerb. */
  const front = (h: Built, s: Slot, x0: number, x1: number, kind: number) => { const [nx, nz] = out(s.f), { b } = h; if (nz) fill(x0, nz > 0 ? s.z : b.z1, x1, nz > 0 ? b.z0 : s.z, kind, false); else fill(nx > 0 ? s.x : b.x1, x0, nx > 0 ? b.x0 : s.x, x1, kind, false); };

  for (const k of TOWN.places) for (const near of [34, 52, 90]) { // as close to the crossing as there is room
    const h = slots.filter(s => s.d < near).reduce<{ h: Built; s: Slot } | null>((got, s) => { if (got) return got; const n = place(k, s, 1.5); return n && { h: n, s }; }, null); if (!h) continue;
    const { b } = h.h, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, [nx] = out(h.s.f); front(h.h, h.s, nx ? b.z0 : b.x0, nx ? b.z1 : b.x1, GROUND.lot);
    t.mark(k, x, z); t.crowd(x, z, k === 'police' || k === 'clinic' ? 5 : 2, 13, k === 'police' ? { armored: 0.3 } : {}); if (r.next() < 0.6) { const [ox, oz] = out(h.s.f); t.prop('barrel', x - ox * ((b.x1 - b.x0) / 2 + 0.8) + oz * 4, z - oz * ((b.z1 - b.z0) / 2 + 0.8) + ox * 4, 0); } break;
  }
  // A couple of places to park, where people left in a hurry.
  for (let i = 0, n = 0; i < slots.length && n < TOWN.lots; i++) {
    const s = slots[i], [nx, nz] = out(s.f), x = s.x + nx * (s.w / 2 + 6.5), z = s.z + nz * (s.w / 2 + 6.5), hx = nx ? 6 : 8.5, hz = nx ? 8.5 : 6; if (s.d > 60 || t.hits(x, z, hx + 1, hz + 1) || t.onRoad(x, z, hx, hz)) continue;
    fill(x - hx, z - hz, x + hx, z + hz, GROUND.lot); fill(Math.min(x, s.x) - (nx ? 0 : 3), Math.min(z, s.z) - (nz ? 0 : 3), Math.max(x, s.x) + (nx ? 0 : 3), Math.max(z, s.z) + (nz ? 0 : 3), GROUND.lot, false); n++;
    for (let c = -2; c <= 2; c++) if (r.next() < 0.55) t.car(x + (nx ? nx * 2.5 : c * 3.2), z + (nx ? c * 3.2 : nz * 2.5), (nx ? Math.PI / 2 : 0) + r.range(-0.1, 0.1) + (r.next() < 0.5 ? Math.PI : 0), 2.9);
    t.claim(x, z, hx, hz);
  }
  const want = TOWN.homes[0] + r.int(TOWN.homes[1] - TOWN.homes[0] + 1); let homes = 0;
  for (const s of slots) {
    if (homes >= want) break; if (r.next() < (s.d - 20) / 110) continue; const h = place('house', s, r.range(0.6, 2.8)); if (!h) continue; homes++;
    const { b, door } = h, [nx, nz] = out(s.f), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; front(h, s, (nx ? door.z : door.x) - 0.6, (nx ? door.z : door.x) + 0.6, GROUND.dirt);
    if (r.next() < 0.4) { const sd = r.sign(), x = nx ? cx - nx * 2 : (sd > 0 ? b.x1 : b.x0) + sd * 2, z = nx ? (sd > 0 ? b.z1 : b.z0) + sd * 2 : cz - nz * 2; if (!t.onRoad(x, z, 2, 2)) t.car(x, z, (nx ? Math.PI / 2 : 0) + r.range(-0.12, 0.12)); }
    if (r.next() < 0.3) t.box('mailbox', nx ? s.x + nx * (s.w / 2 + 0.7) : door.x + 1.3, nx ? door.z + 1.3 : s.z + nz * (s.w / 2 + 0.7), nx ? -nx * Math.PI / 2 : nz > 0 ? Math.PI : 0);
    if (r.next() < 0.3) t.box('bin', nx ? (nx > 0 ? b.x0 : b.x1) - nx * 0.5 : door.x - 2, nx ? door.z - 2 : (nz > 0 ? b.z0 : b.z1) - nz * 0.5, 0);
    // Out at the back: a vegetable patch, a fence on some sides, or nothing.
    const depth = r.range(4, 7), gx = nx ? (nx > 0 ? b.x1 : b.x0) + nx * depth / 2 : cx, gz = nx ? cz : (nz > 0 ? b.z1 : b.z0) + nz * depth / 2, hx = nx ? depth / 2 : (b.x1 - b.x0) / 2, hz = nx ? (b.z1 - b.z0) / 2 : depth / 2, k = r.next();
    if (k > 0.6 || t.onRoad(gx, gz, hx + 1, hz + 1) || t.hits(gx + nx, gz + nz, hx - 0.6, hz - 0.6)) continue; t.claim(gx + nx * 0.6, gz + nz * 0.6, hx, hz);
    if (k < 0.32) fill(gx - hx * 0.6, gz - hz * 0.6, gx + hx * 0.6, gz + hz * 0.6, GROUND.field, false);
    const gate: [number, number][] = [[(nx ? gz : gx) - 1.2 + r.range(-2, 2), 0]]; gate[0][1] = gate[0][0] + 2.4;
    if (nx) { t.fence('z', gz - hz, gz + hz, gx + nx * hx, 'wood', gate); if (r.next() < 0.75) t.fence('x', gx - hx + (nx > 0 ? 0.5 : 0), gx + hx - (nx < 0 ? 0.5 : 0), gz - hz, 'wood'); if (r.next() < 0.75) t.fence('x', gx - hx + (nx > 0 ? 0.5 : 0), gx + hx - (nx < 0 ? 0.5 : 0), gz + hz, 'wood'); }
    else { t.fence('x', gx - hx, gx + hx, gz + nz * hz, 'wood', gate); if (r.next() < 0.75) t.fence('z', gz - hz + (nz > 0 ? 0.5 : 0), gz + hz - (nz < 0 ? 0.5 : 0), gx - hx, 'wood'); if (r.next() < 0.75) t.fence('z', gz - hz + (nz > 0 ? 0.5 : 0), gz + hz - (nz < 0 ? 0.5 : 0), gx + hx, 'wood'); }
  }

  for (const s of streets) {
    let sd = r.sign(); walk(s, () => 26, (x, z) => { sd = -sd; const o = sd * (s.w / 2 + 0.7), lx = s.ax ? x : x + o, lz = s.ax ? z + o : z; if (t.free(lx, lz) && !t.hits(lx, lz, 0.4, 0.4)) t.lamps.push({ x: lx, y: 6, z: lz, kind: 'street', yaw: s.ax ? (sd > 0 ? Math.PI : 0) : sd > 0 ? -Math.PI / 2 : Math.PI / 2 }); });
    walk(s, () => r.range(16, 40), (x, z) => { const o = r.sign() * (s.w / 2 - 1.6); t.car(s.ax ? x : x + o, s.ax ? z + o : z, (s.ax ? Math.PI / 2 : 0) + r.range(-0.15, 0.15) + (r.next() < 0.15 ? 0.9 : 0)); });
    const a = s.pts[0], b = s.pts[s.pts.length - 1]; t.crowd((a.x + b.x) / 2, (a.z + b.z) / 2, s.main ? 8 : 5, Math.hypot(b.x - a.x, b.z - a.z) / 3);
  }
}
