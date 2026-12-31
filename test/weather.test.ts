// The weather: the same for everyone, smooth in time and space, and what it does to the ground. Then the few things the sim adds.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { CYCLE } from '../src/sim/config.ts';
import { emptyInput, type Cmd } from '../src/sim/player.ts';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { specialOf } from '../src/sim/nights.ts';
import { regionOf, TILE, type Region } from '../src/sim/tiles.ts';
import { OFF } from '../src/sim/levels.ts';
import { airAt, clockAt, outlook, OUTLOOK, storminessOf, Weather, WEATHER, type Air } from '../src/sim/weather.ts';

const KEYS = ['rain', 'snow', 'fog', 'wind', 'gust'] as const;
const gap = (a: Air, b: Air) => Math.max(...[...KEYS, 'dx', 'dz'].map(k => Math.abs(a[k as 'rain'] - b[k as 'rain'])));
/** The centre of some tile of each region. */
function lands(seed: number) {
  const out = new Map<Region, [number, number][]>();
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const r = regionOf(seed, i, j); if (!out.has(r)) out.set(r, []); out.get(r)!.push([i * TILE, j * TILE]); }
  return out;
}

test('the same seed, time and spot give the same weather, however and whenever it is asked', () => {
  const spots = Array.from({ length: 200 }, (_, k) => [6 + k * 1.37, (k * 97) % 1500 - 700, (k * 53) % 1300 - 600]);
  const a = new Weather(7), b = new Weather(7), other = new Weather(8);
  const first = spots.map(([t, x, z]) => ({ air: a.air(t, x, z), soil: a.soil(t, x, z), exact: airAt(7, t, x, z) }));
  for (let k = spots.length - 1; k >= 0; k--) {
    const [t, x, z] = spots[k]; other.air(t, x, z); // a second world in between must not leak into this one
    assert.deepEqual({ air: b.air(t, x, z), soil: b.soil(t, x, z), exact: airAt(7, t, x, z) }, first[k]);
    assert.ok(gap(first[k].air, first[k].exact) < 0.25, 'the cached grid stays close to the exact value');
  }
  assert.ok(spots.some(([t, x, z]) => gap(airAt(7, t, x, z), airAt(8, t, x, z)) > 0.3));
  assert.deepEqual(a.air(30, 40 + OFF, 50), a.air(30, 40, 50), 'upstairs is the same place');
});

test('values stay in range and the wind points somewhere', () => {
  for (let seed = 1; seed < 20; seed++) { const w = new Weather(seed); for (let k = 0; k < 150; k++) {
    const t = k * 1.9, x = (k * 211) % 3000 - 1500, z = (k * 131) % 3000 - 1500, a = w.air(t, x, z), s = w.soil(t, x, z);
    for (const v of [...KEYS.map(n => a[n]), s.wet, s.depth, storminessOf(a)]) assert.ok(v >= 0 && v <= 1, `${v}`);
    assert.ok(Math.abs(Math.hypot(a.dx, a.dz) - 1) < 1e-6);
  } }
});

test('the clock runs on through dusk, midnight and dawn', () => {
  for (const d of [1, 2, 7]) {
    assert.equal(clockAt(d, false, CYCLE.day(d)), (d - 1) * 24 + 6);
    assert.equal(clockAt(d, false, 0), clockAt(d, true, CYCLE.night(d)));
    assert.equal(clockAt(d, true, 0), clockAt(d + 1, false, CYCLE.day(d + 1)));
  }
  assert.equal(clockAt(1, false, 1e6), 6);
});

test('weather changes smoothly over time and over the ground, tile borders included', () => {
  const w = new Weather(3);
  for (const from of [19.8, 23.8, 29.8, 53.8, 100]) for (const [x, z] of [[0, 0], [700, -900], [256, -1280]]) {
    let a = w.air(from, x, z), s = w.soil(from, x, z), e = airAt(3, from, x, z);
    for (let t = from; t < from + 1.5; t += 0.002) {
      const b = w.air(t, x, z), r = w.soil(t, x, z), f = airAt(3, t, x, z);
      assert.ok(gap(a, b) < 0.08 && gap(e, f) < 0.08, `${t}`); assert.ok(Math.abs(s.wet - r.wet) < 0.01 && Math.abs(s.depth - r.depth) < 0.01, `ground at ${t}`);
      a = b; s = r; e = f;
    }
  }
  for (const t of [14, 40, 77]) for (const edge of [-768, -256, 256, 768, 1280]) {
    let a = w.air(t, edge - 20, edge), s = w.soil(t, edge - 20, edge), e = airAt(3, t, edge - 20, edge);
    for (let x = edge - 20; x < edge + 20; x += 0.5) {
      const b = w.air(t, x, edge), r = w.soil(t, x, edge), f = airAt(3, t, x, edge);
      assert.ok(gap(a, b) < 0.05 && gap(e, f) < 0.05, `${x}`); assert.ok(Math.abs(s.wet - r.wet) < 0.05 && Math.abs(s.depth - r.depth) < 0.05, `ground at ${x}`);
      a = b; s = r; e = f;
    }
  }
});

test('about half of the daytime is clear, and each land has its own weather', () => {
  const sum: Partial<Record<Region, { n: number; clear: number; snow: number; rain: number; fog: number; wind: number; storm: number }>> = {};
  let n = 0, clear = 0;
  for (let seed = 1; seed <= 40; seed++) for (const [r, l] of lands(seed)) {
    const s = sum[r] ??= { n: 0, clear: 0, snow: 0, rain: 0, fog: 0, wind: 0, storm: 0 };
    for (let k = 0; k < 60; k++) {
      const [x, z] = l[k % l.length], a = airAt(seed, 24 * (1 + k % 12) + 6 + (k * 2.71) % 14, x, z), fine = a.rain < 0.08 && a.snow < 0.08 && a.fog < 0.15 && a.wind < 0.6;
      s.n++; n++; if (fine) { s.clear++; clear++; } s.snow += a.snow; s.rain += a.rain; s.fog += a.fog; s.wind += a.wind; if (storminessOf(a) > WEATHER.bolt) s.storm++;
    }
  }
  assert.ok(clear / n > 0.4 && clear / n < 0.65, `${clear / n}`);
  for (const [r, s] of Object.entries(sum)) assert.ok(s.clear / s.n > 0.4 && s.clear / s.n < 0.65, `${r} ${s.clear / s.n}`);
  const of = (r: Region, k: 'snow' | 'rain' | 'fog' | 'wind') => sum[r]![k] / sum[r]!.n;
  for (const cold of ['tundra', 'hills'] as const) for (const mild of ['taiga', 'home'] as const) { assert.ok(of(cold, 'snow') > of(mild, 'snow') + 0.05); assert.ok(of(cold, 'wind') > of(mild, 'wind') + 0.08); assert.ok(of(mild, 'rain') > of(cold, 'rain') + 0.08); }
  for (const damp of ['bog', 'river'] as const) assert.ok(of(damp, 'fog') > of('taiga', 'fog') * 1.8);
  const storms = sum.home!.storm / sum.home!.n; assert.ok(storms > 0.02 && storms < 0.15, `lightning weather now and then: ${storms}`);
});

test('the first morning at home is clear and still', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const w = new Weather(seed);
    for (let t = 6; t <= WEATHER.calmUntil; t += 0.5) for (const [x, z] of [[0, 0], [-250, 250], [120, -200]]) {
      const a = w.air(t, x, z), s = w.soil(t, x, z);
      assert.ok(!a.rain && !a.snow && !a.fog && !a.gust && a.wind < 0.1, `seed ${seed} at ${t}`); assert.ok(!s.wet && !s.depth, `seed ${seed} ground at ${t}`);
    }
  }
});

test('rain wets the ground and it dries; snow piles up and melts away', () => {
  let soaked = 0, dried = 0, deep = 0, melted = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const w = new Weather(seed);
    for (const [r, l] of lands(seed)) {
      if (r !== 'taiga' && r !== 'tundra' && r !== 'hills') continue;
      const [x, z] = l[0], past = (t: number, h: number) => Array.from({ length: h }, (_, k) => airAt(seed, t - 1 - k, x, z));
      // The ground runs an hour behind the sky, so the hours it has lived through end at t - 1.
      // Storm nights soak the ground too, so leave the days around them out of the drying and melting checks.
      const stormy = (t: number) => [0, 1].some(k => specialOf(seed, Math.floor((t - 6) / 24) + 1 - k) === 'storm');
      for (let t = 72; t < 300; t += 6) {
        const s = w.soil(t, x, z), six = past(t, 6);
        if (six.every(a => a.rain > 0.5)) { soaked++; assert.ok(s.wet > 0.6, `wet ${s.wet}`); }
        if (!stormy(t) && past(t, 14).every(a => a.rain < 0.02 && a.snow < 0.02) && w.soil(t - 14, x, z).depth < 0.01) { dried++; assert.ok(s.wet < 0.2, `dry ${s.wet}`); }
        if (!stormy(t) && past(t, 8).every(a => a.snow > 0.5)) { deep++; assert.ok(s.depth > 0.35, `deep ${s.depth}`); }
        const before = w.soil(t - 10, x, z).depth;
        if (!stormy(t) && before > 0.15 && past(t, 10).every(a => a.snow < 0.02)) { melted++; assert.ok(s.depth < before * 0.9, `melt ${before} ${s.depth}`); }
      }
    }
  }
  assert.ok(soaked > 5 && dried > 5 && deep > 5 && melted > 5, `${soaked} ${dried} ${deep} ${melted}`);
});

test('the forecast names weather that is coming', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed < 300; seed++) { const k = outlook(seed, 34, 0, -(seed % 4) * TILE); if (k) { seen.add(k); assert.ok(OUTLOOK[k].radio && !OUTLOOK[k].radio.includes('—')); } }
  assert.ok(seen.size >= 4, [...seen].join());
});

// One world for all of the rest: making one is slow.
await RAPIER.init();
const sim = new Sim(4), p = sim.addPlayer(1);
for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); (sim as any).dropAt = -1; sim.dev.god = true;
const step = (cmds?: Cmd[]) => { sim.events.length = 0; sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, cmds }]])); };
/** Run the director alone for some seconds and hand back what it emitted. */
const direct = (secs: number) => { sim.events.length = 0; const log: SimEvent[] = []; for (let i = 0; i < secs * 10; i++) { (sim as any).director(0.1); log.push(...sim.events); sim.events.length = 0; } return log; };
const at = (clock: number) => { const day = Math.floor((clock - 6) / 24) + 1; sim.day = day; sim.phase = 'day'; (sim as any).dropAt = -1; sim.phaseT = CYCLE.day(day) * (1 - (clock - (day - 1) * 24 - 6) / 14); (sim as any).dropAt = -1; };

test('special nights still take the weather to the extreme', () => {
  assert.ok(!sim.air(p.x, p.z).rain && !sim.air(p.x, p.z).fog);
  sim.special = 'storm'; sim.startNight(); sim.toSpawn = [];
  const a = sim.air(p.x, p.z); assert.equal(a.rain, 1); assert.equal(a.wind, 1); assert.equal(a.snow, 0); assert.ok(sim.storminess(p.x, p.z) === 1 && sim.soil(p.x, p.z).wet >= 0.7);
  sim.special = 'fog'; assert.equal(sim.air(p.x, p.z).fog, 1);
  sim.special = null; sim.startDay(); sim.special = null;
});

test('dev: forcing the weather sets the air at once and the ground soon after', () => {
  at(8); sim.dev.clock = 1;
  const force = (a: string) => { step([{ c: 'dev', op: 'weather', a } as Cmd]); };
  force('snow'); assert.equal(sim.dev.weather, 'snow'); assert.equal(sim.air(p.x, p.z).snow, 0.7); assert.ok(sim.soil(p.x, p.z).depth < 0.1);
  sim.phaseT -= CYCLE.day(1) / 14 * WEATHER.ramp; assert.ok(sim.soil(p.x, p.z).depth > 0.65, 'snow lies');
  force('clear'); sim.phaseT -= CYCLE.day(1) / 14; assert.equal(sim.soil(p.x, p.z).depth, 0); assert.equal(sim.soil(p.x, p.z).wet, 0); assert.equal(sim.air(p.x, p.z).snow, 0);
  sim.dev.clock = 0; force('blizzard'); assert.equal(sim.soil(p.x, p.z).depth, 1, 'at once with the clock frozen'); assert.equal(sim.air(p.x, p.z).wind, 1);
  force('nonsense'); assert.equal(sim.dev.weather, 'none');
});

test('ordinary storms have lightning of their own, on their own dice, and the radio sees them coming', () => {
  sim.dev.clock = 0; sim.special = null;
  let t = 30; while (storminessOf(airAt(sim.seed, t, p.x, p.z)) < 0.9 || storminessOf(sim.air(p.x, p.z)) < 0.85) at(t += 0.25);
  const dice = sim.rng.s, n = direct(90).filter(e => e.t === 'bolt').length; assert.ok(n >= 2 && n <= 11, `${n}`); assert.equal(sim.rng.s, dice);
  t = 30; do at(t += 0.25); while (sim.storminess(p.x, p.z) > 0.01);
  assert.equal(direct(60).filter(e => e.t === 'bolt').length, 0, 'none under a calm sky');
  (sim as any).told_.day = 0; t = 31; while (t % 24 < 7 || t % 24 > 14 || !outlook(sim.seed, t, p.x, p.z)) t += 0.25;
  at(t); const k = outlook(sim.seed, t, p.x, p.z)!, said = () => direct(5).filter(e => e.t === 'banner' && e.big.startsWith('Forecast: '));
  const first = said(); assert.equal(first.length, 1); assert.equal((first[0] as any).big, `Forecast: ${OUTLOOK[k].name}`); assert.equal(said().length, 0);
});
