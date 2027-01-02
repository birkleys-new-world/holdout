// The base dog: found, led home, and trusted to say when the dead are coming.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Replica } from '../src/net/replica.ts';
import { Room, type Link } from '../src/net/room.ts';
import { DOG } from '../src/sim/config.ts';
import { devCommand } from '../src/sim/dev.ts';
import type { Dog } from '../src/sim/dog.ts';
import { OFF } from '../src/sim/levels.ts';
import { emptyInput, type PlayerInput } from '../src/sim/player.ts';
import { Sim, type SimEvent } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import type { Building } from '../src/sim/worldgen.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

type Spot = { x: number; z: number };
const clearOut = (sim: Sim) => { sim.phaseT = 1e6; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); (sim.wild as any).populate = () => {}; sim.wild.list = []; };
const spots = (sim: Sim, b: Building) => { const out: Spot[] = []; for (let x = b.x0 + 0.75; x < b.x1; x += 0.5) for (let z = b.z0 + 0.75; z < b.z1; z += 0.5) if (sim.dogs.den(b, x, z)) out.push({ x, z }); return out; };
const mid = (b: Building) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 });
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const houses = (sim: Sim) => sim.map.buildings.filter(b => b.kind === 'house' && spots(sim, b).length > 12).sort((a, b) => apart(mid(a), sim.map.start) - apart(mid(b), sim.map.start));
const bench = (sim: Sim, b: Building) => { const s = spots(sim, b).at(-1)!, c = sim.addContainer('bench', s.x, s.z, 0, []); c.searched = true; return c; };

/** One player, nobody else about, and the strays cleared away. */
function world(seed = 4, ghost = true) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: SimEvent[] = [], heard: number[] = [];
  clearOut(sim); sim.dogs.list = []; sim.dev.ghost = ghost; sim.dev.god = true;
  const noise = sim.noise.bind(sim); sim.noise = (x, z, r) => { heard.push(r); noise(x, z, r); };
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp }]])); log.push(...sim.events.splice(0)); } };
  const said = (say: string) => log.filter(e => e.t === 'dog' && e.say === say).length;
  const told = () => log.flatMap(e => e.t === 'msg' ? [e.text] : []);
  const forget = () => { log.length = 0; heard.length = 0; };
  /** E, aimed at a spot: a tap, or held for a second. */
  const press = (at: Spot, hold = false) => { const yaw = { ax: at.x, az: at.z }; run(0.1, yaw); run(hold ? 0.6 : 0.1, { ...yaw, use: true }); run(0.1, yaw); };
  return { sim, p, run, log, heard, said, told, forget, press };
}
/** A house with a bench and a dog settled in it; the player well away. */
function homed(seed = 4, ghost = true) {
  const w = world(seed, ghost), b = houses(w.sim)[0]!, s = spots(w.sim, b), at = s[s.length >> 1]!;
  bench(w.sim, b); w.sim.teleport(w.p, at.x, at.z);
  const d = w.sim.dogs.add(at.x, at.z, 'Belka', 0); w.sim.dogs.take(w.p, d); w.run(0.1);
  assert.equal(d.state, 'home');
  w.sim.teleport(w.p, b.x0 - 30, b.z0 - 30); clearOut(w.sim); w.run(0.1); w.forget();
  return { ...w, b, d };
}
/** An open spot outside, about `far` from the dog. */
const outside = (sim: Sim, d: Spot, far: number) => {
  for (let a = 0; a < 6.28; a += 0.2) { const x = d.x + Math.sin(a) * far, z = d.z + Math.cos(a) * far; if (sim.nav.isOpen(x, z) && !sim.indoors(x, z)) return { x, z }; }
  throw new Error('no room outside');
};
/** A walker that stays where it is put. */
const still = (sim: Sim, at: Spot, horde = false) => { const z = spawnZombie(sim, 'walker', at.x, at.z, horde); z.stagger = 1e9; return z; };

test('same seed, same strays: one on the first tile, a good walk off, with a note by it; nothing else moves', () => {
  for (const seed of [1, 4, 7, 11]) {
    const sim = new Sim(seed), l = sim.dogs.list; assert.equal(l.length, 1, `seed ${seed}`);
    assert.ok(apart(l[0]!, sim.map.start) > 100, `seed ${seed}: ${apart(l[0]!, sim.map.start)}`);
    const n = sim.story.extra.find(n => n.id === 'sd0_0')!; assert.ok(apart(n, l[0]!) < 9, `seed ${seed}: note ${apart(n, l[0]!)}`);
    assert.ok(sim.story.docs.get('sd0_0')!.text.includes(l[0]!.name) || sim.story.docs.get('sd0_0')!.title.includes(l[0]!.name));
    assert.ok(!sim.indoors(l[0]!.x, l[0]!.z));
  }
  const tiles = [[1, 0], [0, -1], [-1, 0], [0, 1], [1, 1], [-1, -1]] as const;
  const make = (role?: 'client') => { const s = new Sim(7, undefined, role); for (const [i, j] of tiles) s.addTile(i, j); return s; };
  const a = make(), b = make(), c = make('client');
  assert.deepEqual(a.dogs.list, b.dogs.list); assert.deepEqual(a.story.extra, c.story.extra); assert.equal(c.dogs.list.length, 0, 'clients are sent them');
  assert.ok(a.dogs.list.length >= 2 && a.dogs.list.length < 7, `${a.dogs.list.length} strays on seven tiles`);
  // With no dog anywhere the world, its boxes, the other pages and the game's dice come out the same.
  const was = { ...DOG }; DOG.chance = 0; DOG.away = 1e9; const bare = make(); Object.assign(DOG, was);
  assert.equal(bare.dogs.list.length, 0);
  const boxes = (s: Sim) => s.containers.map(q => [q.kind, q.x, q.z, q.items.map(i => i.id)]);
  assert.deepEqual(boxes(a), boxes(bare));
  assert.deepEqual(a.story.extra.filter(n => !n.id.startsWith('sd')), bare.story.extra);
  assert.equal(a.rng.next(), bare.rng.next());
});

test('a stray whines; E takes the rope; with no bench you are told once; E lets go', () => {
  const w = world(), s = w.sim.map.start, d = w.sim.dogs.add(s.x, s.z + 1.2, 'Naida', 1);
  w.sim.teleport(w.p, s.x, s.z); clearOut(w.sim); d.x = w.p.x; d.z = w.p.z + 1.1; w.run(20); assert.ok(w.said('whine') >= 1); w.forget();
  w.press(d); assert.equal(d.state, 'lead'); assert.equal(d.by, 1);
  w.run(2); assert.equal(w.told().filter(t => /workbench/.test(t)).length, 1);
  w.press(d); assert.equal(d.state, 'stray'); assert.equal(d.by, 0);
  w.press(d); assert.equal(d.state, 'lead', 'and it can be picked up again');
});

test('on the rope it walks with you, and in a house with a workbench it settles', () => {
  const w = world(), { sim, p } = w, b = houses(sim)[0]!, s = spots(sim, b), goal = s[s.length >> 1]!;
  bench(sim, b);
  for (const d of sim.st.doors) if (d.alive && Math.abs(d.hx - mid(b).x) < 12 && Math.abs(d.hz - mid(b).z) < 12) { d.lock = 0; if (!d.target) sim.st.toggleDoor(d, d.hx, d.hz + 1); }
  w.run(2); clearOut(sim);
  // Walk in from the street along the way the dead would take.
  const start = outside(sim, goal, 9); sim.teleport(p, start.x, start.z); clearOut(sim);
  const d = sim.dogs.add(p.x + 0.8, p.z, 'Dymka', 2); sim.dogs.take(p, d); assert.equal(d.state, 'lead');
  const f = new (sim.dogs.field.constructor as any)(); sim.nav.compute(f, goal.x, goal.z);
  for (let i = 0; i < 200 && d.state === 'lead'; i++) {
    const n = sim.nav.next(f, cellAt(p.x, p.z)); if (n < 0) break;
    const x = cellX(n), z = cellZ(n); p.x = p.px = x; p.z = p.pz = z; p.body.setTranslation({ x, y: 0.9, z }, true); w.run(0.3);
  }
  w.run(2);
  assert.equal(d.state, 'home', `dog at ${d.x},${d.z}, player ${p.x},${p.z}, house ${JSON.stringify(b)}`);
  assert.ok(sim.dogs.den(b, d.x, d.z)); assert.ok(w.told().some(t => /settled/.test(t)));
});

test('at home it never leaves the building, whatever is open or broken', () => {
  const w = world(), { sim } = w; sim.addTile(1, 0); clearOut(sim); sim.dogs.list = [];
  const kinds = new Set<string>(), some = sim.map.buildings.filter(b => spots(sim, b).length > 12 && (kinds.has(b.kind + (b.plan ? '+' : '')) ? false : !!kinds.add(b.kind + (b.plan ? '+' : '')))).slice(0, 5);
  assert.ok(some.length >= 3, [...kinds].join());
  for (const b of some) {
    const s = spots(sim, b), at = s[s.length >> 1]!, d = sim.dogs.add(at.x, at.z, 'Taiga', 0), c = bench(sim, b);
    const near = (x: number, z: number) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1;
    for (const q of sim.st.doors) if (near(q.hx, q.hz)) sim.st.damageDoor(q, 1e6, 0, 1);
    for (const q of sim.st.blocks) if (q.alive && near(cellX(q.cell), cellZ(q.cell)) && q.id % 3 === 0) sim.st.breakBlock(q, 0, 0, false);
    sim.teleport(w.p, at.x, at.z); sim.dogs.take(w.p, d); w.run(0.1); assert.equal(d.state, 'home', b.kind);
    sim.teleport(w.p, b.x0 - 40, b.z0); clearOut(sim); w.run(1);
    let walked = 0, last = { x: d.x, z: d.z };
    for (let i = 0; i < 60 * 60 * 10; i++) { // ten minutes of the dog on its own
      sim.tick++; sim.time += 1 / 60; sim.dogs.update(1 / 60);
      walked += apart(last, d); last = { x: d.x, z: d.z };
      assert.ok(sim.indoors(d.x, d.z) && d.x > b.x0 + 0.4 && d.x < b.x1 - 0.4 && d.z > b.z0 + 0.4 && d.z < b.z1 - 0.4, `${b.kind}: out at ${d.x},${d.z}`);
    }
    assert.ok(walked > 2, `${b.kind}: it did move about (${walked})`);
    sim.dogs.remove(d); c.gone = true; sim.events.length = 0;
  }
});

test('it barks at what is coming within a second or so, stands its ground, and the dead can hear it', () => {
  const w = homed(), { sim, d } = w, at = { x: d.x, z: d.z };
  const z = still(sim, outside(sim, d, 26), true);
  w.run(1.5); assert.equal(w.said('bark'), 1); assert.ok(w.heard.includes(DOG.barkNoise)); assert.equal(d.mood, 'alert'); assert.equal(sim.dogs.warning, 'coming');
  w.run(60); const n = w.said('bark'); assert.ok(n >= 3 && n <= 7, `${n} barks in a minute: bouts with growing gaps`);
  assert.ok(apart(d, at) < 0.01, 'it does not run from it'); assert.equal(w.said('alarm'), 0);
  sim.removeZombie(z); w.run(DOG.calm + 1); assert.equal(sim.dogs.warning, ''); assert.notEqual(d.mood, 'alert');
});

test('a wanderer passing far off does not set it off; anything close does', () => {
  const w = homed(), { sim, d } = w;
  const far = still(sim, outside(sim, d, 28)); w.run(10); assert.equal(w.said('bark'), 0); assert.equal(sim.dogs.warning, '');
  sim.removeZombie(far);
  still(sim, outside(sim, d, 12)); w.run(1.5); assert.equal(w.said('bark'), 1);
});

test('the alarm for one inside: at once, again and again, and a hush does not stop it', () => {
  const w = homed(), { sim, p, b, d } = w, s = spots(sim, b);
  const door = s.reduce((m, q) => apart(q, d) < 1.4 && apart(q, d) > apart(m, d) ? q : m, d as Spot);
  sim.teleport(p, door.x, door.z); clearOut(sim); w.run(0.2);
  w.press(d); assert.ok(d.hush > 55); assert.equal(w.said('hush'), 1);
  still(sim, outside(sim, d, 12), true); w.run(5); assert.equal(w.said('bark'), 0); assert.equal(sim.dogs.warning, 'coming', 'quiet, but still listening');
  const far = s.reduce((m, q) => apart(q, d) > apart(m, d) ? q : m, s[0]!);
  still(sim, far); w.forget(); w.run(1.2); assert.equal(w.said('alarm'), 1); assert.ok(w.heard.includes(DOG.alarmNoise)); assert.equal(sim.dogs.warning, 'inside');
  w.run(8); assert.ok(w.said('alarm') >= 5);
});

test('one in a doorway or upstairs of the walls counts as inside', () => {
  const w = homed(), { sim, b, d } = w;
  assert.ok(sim.dogs.inside(b, b.x0 + 0.3, mid(b).z), 'in the wall line');
  assert.ok(sim.dogs.inside(b, mid(b).x + OFF, mid(b).z), 'upstairs');
  assert.ok(!sim.dogs.inside(b, b.x0 - 0.3, mid(b).z)); assert.ok(!sim.dogs.den(b, b.x0 + 0.3, mid(b).z)); assert.ok(d);
});

test('one in the house goes for the dog and can kill it; those outside cannot touch it', () => {
  const w = homed(), { sim, b, d } = w;
  for (let i = 0; i < 3; i++) spawnZombie(sim, 'walker', outside(sim, d, 10 + i).x, outside(sim, d, 10 + i).z, false);
  for (let i = 0; i < 60 * 8; i++) { w.run(1 / 60); for (const z of sim.zombies) if (!sim.dogs.inside(b, z.x, z.z)) assert.notEqual(z.target, 'dog'); }
  assert.equal(d.hp, DOG.hp);
  for (const z of [...sim.zombies]) sim.removeZombie(z);
  const s = spots(sim, b), far = s.reduce((m, q) => apart(q, d) > apart(m, d) && sim.nav.clearLine(q.x, q.z, d.x, d.z) ? q : m, d as Spot);
  spawnZombie(sim, 'walker', far.x, far.z, false); w.forget(); w.run(40);
  assert.equal(d.state, 'dead'); assert.equal(w.said('die'), 1); assert.ok(w.told().some(t => t === 'Belka is dead')); assert.ok(w.said('yelp') > 0);
  assert.equal(sim.dogs.warning, ''); assert.ok(sim.dogs.list.includes(d), 'the body stays');
});

test('one dog at a time, until it dies', () => {
  const w = homed(), { sim, p, d } = w, s = sim.map.start;
  sim.teleport(p, s.x, s.z); clearOut(sim);
  const other = sim.dogs.add(p.x, p.z + 1.1, 'Umka', 3);
  w.press(other); assert.equal(other.state, 'stray'); assert.ok(w.told().some(t => /Belka is still yours/.test(t)));
  sim.dogs.hurt(d, 999); w.press(other); assert.equal(other.state, 'lead');
});

test('moving house: only with a bench elsewhere; it settles in the new one, or goes back', () => {
  const w = homed(), { sim, p, b, d } = w, s = spots(sim, b);
  const door = s.reduce((m, q) => apart(q, d) < 1.4 && apart(q, d) > apart(m, d) ? q : m, d as Spot);
  sim.teleport(p, door.x, door.z); clearOut(sim); w.run(0.2);
  w.press(d, true); assert.equal(d.state, 'home'); assert.ok(w.told().some(t => /another building/.test(t)));
  const b2 = houses(sim).find(q => q !== b)!; bench(sim, b2);
  w.press(d, true); assert.equal(d.state, 'lead'); w.run(1); assert.equal(d.state, 'lead', 'not straight back into the old one');
  w.press(d); assert.equal(d.state, 'home', 'let go in the old house, it stays there');
  w.press(d, true); assert.equal(d.state, 'lead');
  const to = spots(sim, b2)[spots(sim, b2).length >> 1]!;
  sim.teleport(p, to.x, to.z); clearOut(sim); d.x = to.x; d.z = to.z; w.run(0.1); assert.equal(d.state, 'home'); assert.ok(sim.dogs.den(b2, d.x, d.z));
});

test('the rope slips when you go too far, go down, leave or are lost; upstairs it waits below', () => {
  const lose = (how: (w: ReturnType<typeof world>) => void) => {
    const w = world(), s = w.sim.map.start; w.sim.teleport(w.p, s.x, s.z); clearOut(w.sim);
    const d = w.sim.dogs.add(w.p.x, w.p.z + 1, 'Sonya', 0); w.sim.dogs.take(w.p, d); how(w); w.sim.dogs.update(1 / 60);
    assert.equal(d.state, 'stray'); assert.equal(d.by, 0); return d;
  };
  lose(w => { w.p.x += DOG.rope + 3; }); lose(w => { w.p.down = 20; }); lose(w => { w.p.away = true; }); lose(w => { w.p.alive = false; }); lose(w => w.sim.removePlayer(1));
  const w = world(), s = w.sim.map.start; w.sim.teleport(w.p, s.x, s.z); clearOut(w.sim);
  const d = w.sim.dogs.add(w.p.x, w.p.z + 1, 'Sonya', 0); w.sim.dogs.take(w.p, d); w.p.x += OFF; const at = { x: d.x, z: d.z };
  for (let i = 0; i < 120; i++) w.sim.dogs.update(1 / 60);
  assert.ok(d.x < OFF / 2 && apart(at, d) < 3);
});

test('it rides in the car with you if it was at your side', () => {
  const w = world(), { sim, p } = w, s = sim.map.start; sim.teleport(p, s.x, s.z); clearOut(sim);
  const d = sim.dogs.add(p.x, p.z + 1, 'Vyuga', 0); sim.dogs.take(p, d);
  devCommand(sim, p, 'car', 'good'); devCommand(sim, p, 'car', 'in'); assert.ok(p.car >= 0, 'in the car');
  d.x = p.x + 2; d.z = p.z; w.run(0.5); assert.equal(d.state, 'lead'); assert.ok(apart(d, p) < 0.1);
  sim.garage.leave(p); w.run(0.5); assert.equal(d.state, 'lead'); assert.ok(p.car < 0 && apart(d, p) < 1.5, 'it gets out beside you');
});

test('dev buttons: stray, home, near, inside, kill, goto', () => {
  const w = world(), { sim, p } = w, b = houses(sim)[0]!, at = spots(sim, b)[3]!; sim.teleport(p, at.x, at.z); clearOut(sim);
  devCommand(sim, p, 'dog', 'home'); w.run(0.2); const d = sim.dogs.home!; assert.ok(d, w.told().join());
  devCommand(sim, p, 'dog', 'near'); assert.equal(sim.zombies.length, 3); assert.ok(sim.zombies.every(z => !sim.indoors(z.x, z.z)));
  for (const z of [...sim.zombies]) sim.removeZombie(z);
  devCommand(sim, p, 'dog', 'inside'); assert.equal(sim.zombies.length, 1); assert.ok(sim.dogs.inside(b, sim.zombies[0]!.x, sim.zombies[0]!.z));
  devCommand(sim, p, 'dog', 'kill'); assert.equal(d.state, 'dead');
  devCommand(sim, p, 'dog', 'stray'); const q = sim.dogs.list.at(-1)!; assert.equal(q.state, 'stray');
  sim.teleport(p, q.x + 30, q.z); devCommand(sim, p, 'dog', 'goto'); assert.ok(apart(p, q) < 6);
});

test('co-op: the client is sent the dogs and hears them, and one joining late knows', () => {
  const room = new Room('code', 'key'), reps = new Map<number, Replica>(), heard: SimEvent[] = [];
  const join = (n: number) => {
    let seat: any;
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { reps.get(n)?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') reps.set(n, new Replica(m.seed, m.you, x => room.message(seat, JSON.parse(JSON.stringify(x)) as ToServer))); else if (m.t === 'full') reps.get(n)!.full(m); } };
    seat = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: n ? undefined : 'key', token: 'token-number-' + n, name: 'P' + n } as any);
    return seat;
  };
  const go = (n: number) => { for (let i = 0; i < n; i++) { for (const r of reps.values()) if (r.live) { r.step(emptyInput()); if (r === reps.get(0)) heard.push(...r.sim.events); r.sim.events.length = 0; } room.tick(); } };
  const a = join(0); room.start(4); room.message(a, { t: 'ready' }); const sim = room.sim!; sim.dev.god = sim.dev.ghost = true; clearOut(sim); go(30);
  const p = sim.players.get(a.id)!, far = sim.dogs.list[0]!;
  assert.ok(apart(far, p) > 62); assert.ok(!reps.get(0)!.sim.dogs.list.some(d => d.id === far.id), 'a far stray is not sent');
  const b = houses(sim)[0]!, at = spots(sim, b)[4]!; bench(sim, b); sim.teleport(p, at.x, at.z); clearOut(sim); go(5);
  const d = sim.dogs.add(at.x, at.z, 'Belka', 0); sim.dogs.take(p, d); go(20); assert.equal(d.state, 'home');
  const mine = () => reps.get(0)!.sim.dogs.home as Dog;
  assert.equal(mine().name, 'Belka'); assert.ok(heard.some(e => e.t === 'dog' && e.say === 'happy'));
  sim.teleport(p, at.x + 40, at.z); clearOut(sim); heard.length = 0;
  still(sim, outside(sim, d, 12), true); go(120);
  assert.ok(heard.some(e => e.t === 'dog' && e.say === 'bark'), 'near enough to hear');
  assert.equal(reps.get(0)!.sim.dogs.warning, 'coming');
  sim.teleport(p, at.x + 150, at.z); clearOut(sim); go(30); assert.equal(mine().name, 'Belka', 'the one at home is always sent');
  sim.teleport(p, at.x + 40, at.z); clearOut(sim); go(5); still(sim, spots(sim, b)[0]!); go(60); assert.equal(reps.get(0)!.sim.dogs.warning, 'inside');
  const late = join(1); room.message(late, { t: 'ready' }); go(30);
  const seen = reps.get(1)!.sim.dogs; assert.equal(seen.home?.name, 'Belka'); assert.equal(seen.warning, 'inside');
});
