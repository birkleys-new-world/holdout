// The ways the dead move, from recordings of people acting them out (gaits.ts). Which one a zombie has comes from its number, and where it is in
// its stride from its phase, so the server, bullets and every player's screen agree.
import { DATA, LOOPS, STEPS } from './gaits.ts';

/** As many as the skeleton has (rig.ts, which itself needs this file). */
const PARTS = 11;
const ROW = 3 + PARTS * 4, raw = (() => { const s = atob(DATA), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new Int16Array(b.buffer); })();
/** The recordings list head, chest and pelvis, then left arm, right arm, left leg, right leg: the skeleton's own order. */
const index = new Map(LOOPS.map(([name, stride], i) => [name, { at: i * STEPS * ROW, stride }] as const)), loop = (n: string) => index.get(n)!;
type Loop = ReturnType<typeof loop>;
interface Walk { amble: Loop; go: Loop; idle: Loop; run: Loop }
const walk = (n: string, run: string, idle = n): Walk => ({ amble: loop(`${n}_walk`), go: loop(`${n}_run`), idle: loop(`${idle}_idle`), run: loop(`sprint_${run}`) });
/** Dragging a leg, drunk, doubled over, stiff... */
const WALKS = [walk('Zombie', '127_08'), walk('DragRightLeg', '09_01'), walk('BentForward', '127_08'), walk('Drunk', '16_46', 'Zombie'), walk('Stiff', '16_46'), walk('DragLeftLeg', '09_01')], HEAVY = walk('Heavyset', '09_01');
/** Which walk: the big ones lumber. */
const walkOf = (id: number, scale: number) => scale > 1.2 ? HEAVY : WALKS[(id * 5) % WALKS.length];
const ease = (v: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of each: strolling, coming for you, running flat out. gait: 1 is 1.3 m/s. */
const brisk = (gait: number) => ease(gait, 0.3, 0.75), flatOut = (gait: number) => ease(gait, 1.4, 1.95);
/** Metres one full stride covers, for a body of normal size. */
export function stride(id: number, scale: number, gait: number) { const w = walkOf(id, scale), a = w.amble.stride + (w.go.stride - w.amble.stride) * brisk(gait); return a + (w.run.stride - a) * flatOut(gait); }

/** What `sampleWalk` found: the hips' offset, and each part's turn (x, y, z, w) facing +z. */
export const hips = [0, 0, 0], turns = new Float32Array(PARTS * 4);
/** Add `k` of a loop, `u` of the way round (0..1). */
function add(l: Loop, u: number, k: number) {
  const f = (u - Math.floor(u)) * STEPS, i = Math.floor(f) % STEPS, t = f - Math.floor(f), a = l.at + i * ROW, b = l.at + (i + 1) % STEPS * ROW;
  for (let c = 0; c < 3; c++) hips[c] += (raw[a + c] + (raw[b + c] - raw[a + c]) * t) * 1e-4 * k;
  for (let o = 0; o < PARTS * 4; o += 4) for (const [at, w] of [[a + 3 + o, (1 - t) * k], [b + 3 + o, t * k]]) {
    const x = raw[at] / 32000, y = raw[at + 1] / 32000, z = raw[at + 2] / 32000, q = raw[at + 3] / 32000, s = turns[o] * x + turns[o + 1] * y + turns[o + 2] * z + turns[o + 3] * q < 0 ? -w : w;
    turns[o] += x * s; turns[o + 1] += y * s; turns[o + 2] += z * s; turns[o + 3] += q * s;
  }
}
/** time: seconds, for swaying on the spot; without it they stand as the sway begins. */
export function sampleWalk(id: number, scale: number, phase: number, gait: number, time: number) {
  const w = walkOf(id, scale), u = phase / (Math.PI * 2), still = 1 - ease(gait, 0.04, 0.3), fast = flatOut(gait) * (1 - still), go = brisk(gait) * (1 - still - fast), slow = 1 - still - fast - go; hips.fill(0); turns.fill(0);
  if (still > 0) add(w.idle, time * 0.32 + (id * 0.37) % 1 * +(time > 0), still); if (slow > 0.001) add(w.amble, u, slow); if (go > 0.001) add(w.go, u, go); if (fast > 0.001) add(w.run, u, fast);
  for (let o = 0; o < PARTS * 4; o += 4) { const l = 1 / Math.hypot(turns[o], turns[o + 1], turns[o + 2], turns[o + 3]); for (let c = 0; c < 4; c++) turns[o + c] *= l; }
}
