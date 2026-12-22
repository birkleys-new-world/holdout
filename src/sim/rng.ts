export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(n: number) { return Math.floor(this.next() * n); }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  gauss() { return (this.next() + this.next() + this.next() - 1.5) / 1.5 * 1.4; }
  pick<T>(a: T[]): T { return a[this.int(a.length)]; }
  shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
}
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const approach = (v: number, t: number, d: number) => v < t ? Math.min(t, v + d) : Math.max(t, v - d);

/** Maths for world generation. Browsers may round Math.sin and friends differently, and every player must build the same world from the same seed. */
const TAU = Math.PI * 2;
function sin(a: number) {
  a -= Math.floor(a / TAU + 0.5) * TAU;
  if (a > Math.PI / 2) a = Math.PI - a; else if (a < -Math.PI / 2) a = -Math.PI - a;
  const s = a * a;
  return a * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 + s * (-1 / 39916800 + s / 6227020800))))));
}
function atan(x: number): number {
  if (x < 0) return -atan(-x);
  if (x > 1) return Math.PI / 2 - atan(1 / x);
  if (x > 0.4142135623730951) return Math.PI / 4 + atan((x - 1) / (x + 1));
  const s = x * x; let r = 0;
  for (let k = 25; k >= 1; k -= 2) r = ((k - 1) / 2 % 2 ? -1 : 1) / k + s * r;
  return x * r;
}
export const steadyMath = {
  PI: Math.PI, floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, min: Math.min, max: Math.max, sign: Math.sign, sqrt: Math.sqrt, imul: Math.imul, trunc: Math.trunc,
  sin, cos: (a: number) => sin(a + Math.PI / 2), hypot: (x: number, y: number) => Math.sqrt(x * x + y * y),
  atan2: (y: number, x: number) => x > 0 ? atan(y / x) : x < 0 ? atan(y / x) + (y < 0 ? -Math.PI : Math.PI) : y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0,
};
