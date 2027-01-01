// How often one friend gets a snapshot. The socket's own backlog only sees as far as the tunnel program on the host's PC,
// so we go by what they say they have received. All times are server ticks.
import { SNAP_EVERY } from './protocol.ts';

/** Delay beyond the line's own best that means a queue is building, and below which it has cleared. Set above ordinary jitter. */
const SLOW = 15, CLEAR = 10;
/** Anything this much later than the line's best, or this much unheard of: stop and wait. One snapshot a second still goes. */
const HOLD = 30, HOLD_BYTES = 400_000, PROBE = 60;
const MAX_GAP = 10, BUCKET = 300, BUCKETS = 6;

export class Pace {
  /** This client says what it received. Without that, every snapshot goes. */
  on = false;
  /** Send every nth snapshot. */
  gap = 1;
  private out: { tick: number; bytes: number; timed: boolean }[] = []; private bytes = 0; private last = -1e9; private changed = 0; private busy = 0;
  private lows: [bucket: number, low: number][] = []; private recent: number[] = [];

  reset(on: boolean) { this.on = on; this.gap = 1; this.out = []; this.bytes = 0; this.last = -1e9; this.changed = this.busy = 0; this.lows = []; this.recent = []; }
  /** The lowest round trip lately. */
  get best() { return this.lows.length ? Math.min(...this.lows.map(l => l[1])) : 0; }
  allow(now: number) {
    if (!this.on) return true;
    if (this.out.length && (now - this.out[0].tick > this.best + HOLD || this.bytes > HOLD_BYTES)) return now - this.last >= PROBE;
    return now - this.last >= this.gap * SNAP_EVERY;
  }
  /** timed: false for the big first message, whose transfer time says nothing about the round trip. */
  sent(tick: number, bytes: number, timed = true) {
    this.out.push({ tick, bytes, timed }); this.bytes += bytes; if (timed) this.last = tick;
    if (this.out.length > 400) this.bytes -= this.out.shift()!.bytes;
  }
  /** They have everything up to snapshot k. It comes from outside, so trust nothing. */
  ack(k: unknown, now: number) {
    if (typeof k !== 'number' || !Number.isFinite(k) || k <= 0 || k > now) return;
    this.on = true; let hit = false;
    while (this.out.length && this.out[0].tick <= k) { const e = this.out.shift()!; this.bytes -= e.bytes; hit = e.timed && e.tick === k; }
    if (!hit) return;
    const rtt = now - k, bucket = Math.floor(now / BUCKET), top = this.lows[this.lows.length - 1];
    if (top?.[0] === bucket) top[1] = Math.min(top[1], rtt); else this.lows.push([bucket, rtt]);
    while (this.lows[0][0] <= bucket - BUCKETS) this.lows.shift();
    this.recent.push(rtt); if (this.recent.length > 6) this.recent.shift();
    const queue = Math.min(...this.recent) - this.best; // the lowest of a few: one late packet is not a queue
    if (queue > CLEAR) this.busy = now;
    if (queue > SLOW) { if (now - this.changed >= Math.max(30, rtt)) { this.gap = Math.min(MAX_GAP, this.gap + Math.ceil(this.gap / 2)); this.changed = now; } }
    else if (this.gap > 1 && now - Math.max(this.changed, this.busy) >= 60) { this.gap = Math.max(1, Math.floor(this.gap * 0.7)); this.changed = now; }
  }
}
