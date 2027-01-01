// Lowers the picture quality when the game runs slowly. It only ever goes down, so it cannot swing back and forth. No DOM, and the clock is handed in.
export const STEPS = ['ultra', 'high', 'medium', 'low', 'lowest'];
/** ms: how long to wait after play starts, and after a step, for loading and shader building to pass. */
const GRACE = 2000, SETTLE = 3000, /** ms of frames judged together */ BUCKET = 1000, /** a single frame this long is a hitch, not a speed */ HITCH = 1000;
const SLOW = 37, /** share of the frame that is our own code, above which the processor is the likely limit */ CPU = 0.6;

export class AutoQuality {
  /** Why it is not stepping down although the game is slow. */ why: '' | 'cpu' | 'floor' = '';
  private now: () => number; private last = -1; private wait = 0; private ms = 0; private js = 0; private n = 0;
  /** The slow stretches in a row. */ private run: { fps: number; js: number }[] = [];
  constructor(now: () => number) { this.now = now; }
  private clear() { this.ms = this.js = this.n = 0; }
  /** Call once per drawn frame. active: really playing and on screen. js: ms of our own work in it. cap: the frame rate limit, 0 for none.
   *  Gives the quality to drop to, or null. */
  frame(level: string, active: boolean, js: number, cap = 0): string | null {
    const t = this.now(), dt = this.last < 0 ? -1 : t - this.last;
    if (!active) { this.last = -1; this.run = []; this.clear(); return null; }
    this.last = t;
    if (dt < 0) { this.wait = t + GRACE; return null; }
    if (t < this.wait) return null;
    if (dt > HITCH) { this.run = []; this.clear(); return null; }
    this.ms += dt; this.js += js; this.n++; if (this.ms < BUCKET) return null;
    const fps = this.n * 1000 / this.ms, share = this.js / this.ms; this.clear();
    if (fps >= (cap ? Math.min(SLOW, cap * 0.8) : SLOW)) { this.run = []; this.why = ''; return null; }
    const run = this.run; run.push({ fps, js: share }); if (run.length > 4) run.shift();
    // Terrible is acted on after 3 stretches, merely slow after 4. A 2 s loading spike cannot fill either.
    const last = run.slice(-3), awful = last.length === 3 && last.every(b => b.fps < 15);
    if (!awful && run.length < 4) return null;
    const used = awful ? last : run, mean = (k: 'fps' | 'js') => used.reduce((a, b) => a + b[k], 0) / used.length;
    const i = STEPS.indexOf(level); if (i < 0) return null;
    const low = STEPS.length - 1; // Only judged at the bottom: a struggling graphics card makes our own code wait, which looks just like a slow processor, and Lowest asks less of both.
    if (i === low) { this.why = mean('js') > CPU ? 'cpu' : 'floor'; return null; }
    const f = mean('fps'); this.why = ''; this.run = []; this.wait = t + SETTLE;
    return STEPS[f < 10 ? low : Math.min(low, i + (f < 20 ? 2 : 1))];
  }
}
