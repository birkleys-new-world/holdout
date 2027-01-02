// Fields and plants: where they grow, hiding in them, being searched for, trails, blades and fire, and the same over a connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';
import { STRIDE } from '../src/sim/config.ts';
import { FIRE } from '../src/sim/fire.ts';
import { makeItem } from '../src/sim/items.ts';
import { HIDE, PLANT, STATE, stateOf, type PlantName } from '../src/sim/plants.ts';
import { emptyInput, eyeY, type Player, type PlayerInput } from '../src/sim/player.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { Sim } from '../src/sim/sim.ts';
import { spawnZombie, type Zombie } from '../src/sim/zombies.ts';
import { GROUND } from '../src/sim/worldgen.ts';

await RAPIER.init();

function world(seed = 4) {
  const sim = new Sim(seed), p = sim.addPlayer(1), log: any[] = []; sim.autoTiles = false; sim.phaseT = sim.phaseLen * 0.5; sim.dev.clock = 0; sim.dev.god = true; (sim as any).dropAt = -1; for (const c of sim.stream.chunks.values()) c.pop = [];
  const run = (secs: number, inp: Partial<PlayerInput> = {}, each?: () => void) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 5, ...inp }]])); log.push(...sim.events); sim.events.length = 0; each?.(); } };
  const go = (x: number, z: number) => { sim.teleport(p, x, z); run(0.1); };
  /** The biggest field of a kind, with nothing in it but plants. */
  const field = (k: PlantName) => sim.plants.fields.filter(f => f.kind === k).sort((a, b) => b.hx * b.hz - a.hx * a.hz)[0];
  /** Stand in a wide stretch of one plant, on open ground, with nobody else about. */
  const plant = (k: number, r = 24) => { const f = field('wheat'); go(f.x, f.z); const c = cellAt(p.x, p.z), n = r * 2; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const q = c + a + b * STRIDE; if (!sim.st.solid.has(q) && !sim.st.cells.has(q)) sim.plants.put(q, k); } for (const z of [...sim.zombies]) sim.removeZombie(z); };
  const watcher = (d: number): Zombie => { const z = spawnZombie(sim, 'walker', p.x, p.z + d, false); z.yaw = Math.PI; z.wanderYaw = 99; z.wanderT = 1e3; return z; };
  return { sim, p, log, run, go, field, plant, watcher };
}

test('fields grow beside farms in every world, the same each time, off roads and out of buildings', () => {
  for (const seed of [1, 4, 7, 1234]) {
    const a = new Sim(seed), b = new Sim(seed), farms = a.map.pois.filter(q => q.kind === 'farm'), big = a.plants.fields.filter(f => f.kind === 'corn' || f.kind === 'wheat');
    assert.ok(big.length >= farms.length, `seed ${seed}: ${big.length} fields`); assert.ok(big.some(f => f.kind === 'corn') && big.some(f => f.kind === 'wheat'));
    assert.deepEqual(a.plants.fields, b.plants.fields); assert.deepEqual(a.plants.finds, b.plants.finds); assert.ok(a.plants.finds.some(f => f.kind === 'scarecrow'));
    const [pa] = a.plants.pages.pages.values(), [pb] = b.plants.pages.pages.values(); assert.ok(Buffer.compare(pa, pb) === 0);
    for (const f of big) for (let x = f.x - f.hx; x < f.x + f.hx; x += 1.5) for (let z = f.z - f.hz; z < f.z + f.hz; z += 1.5) { const c = cellAt(x, z); if (a.plants.at(c)) assert.ok(![GROUND.road, GROUND.dirt, GROUND.wood, GROUND.tile, GROUND.concrete, GROUND.water].includes(a.groundAt(c) as any)); }
    for (const t of a.map.trees) assert.ok(a.groundAt(cellAt(t.x, t.z)) !== GROUND.field, 'no tree in a field'); for (const c of a.containers.filter(q => q.kind === 'body')) assert.ok(c.items.length > 0);
  }
  const s = new Sim(4); for (const [i, j] of [[1, 0], [2, 0], [-1, 0], [0, 1]]) s.addTile(i, j); assert.ok(s.plants.fields.length > 60 && s.plants.fields.some(f => f.kind === 'reeds') && s.plants.fields.some(f => f.kind === 'grass'));
});

test('what hides you: corn standing, wheat and reeds crouched, long grass only lying down', () => {
  const { sim, p, plant } = world(), seen = (d: number, eye: number, from = 1.55) => sim.plants.veil(p.x, from, p.z + d, p.x, eye * HIDE.aim, p.z) < 1, UP = 1.6, LOW = 0.85, FLAT = 0.4;
  plant(PLANT.corn); assert.ok(!seen(5, UP) && !seen(4, UP) && seen(2, UP)); assert.ok(sim.plants.hidden(p, eyeY(p)));
  plant(PLANT.wheat); assert.ok(seen(12, UP) && !seen(6, LOW) && !seen(4, FLAT) && seen(2, LOW)); assert.ok(!sim.plants.hidden(p, UP) && sim.plants.hidden(p, LOW)); assert.ok(sim.plants.veil(p.x, UP, p.z, p.x, 0.35, p.z + 5) >= 1, 'a crawler in wheat');
  plant(PLANT.reeds); assert.ok(seen(12, UP) && !seen(5, LOW)); plant(PLANT.grass); assert.ok(seen(12, UP) && seen(12, LOW) && !seen(8, FLAT) && seen(3, FLAT));
  plant(PLANT.corn); sim.plants.press(p.x, p.z, 7); assert.ok(seen(6, UP), 'flattened corn hides nobody'); assert.ok(!sim.plants.hidden(p, UP));
});

test('a zombie that has not noticed you walks past the corn you stand in, but not across an open field', () => {
  for (const hide of [true, false]) { const { sim, p, run, plant, watcher } = world(); plant(PLANT.corn); if (!hide) sim.plants.press(p.x, p.z, 16); const z = watcher(6); run(4); assert.equal(z.aware, !hide, hide ? 'hidden' : 'in the open'); void p; }
});

test('chased into corn, you are lost, searched for, and given up on; a hunter is not fooled', () => {
  const { sim, p, run, plant, watcher } = world(); plant(PLANT.corn); const z = watcher(7); z.aware = true; z.sx = p.x; z.sz = p.z + 4; let hunted = 0; run(3, {}, () => { hunted = Math.max(hunted, z.hunt); }); assert.ok(!z.aware && hunted === HIDE.hunt, `lost you: ${z.aware} ${hunted}`); assert.ok(z.ht > 0 || z.hunt < HIDE.hunt, 'and is looking');
  const h = watcher(9); h.aware = h.hunter = true; run(3); assert.ok(h.aware);
});

test('running through corn is heard from further off than creeping, and leaves a trail', () => {
  const { sim, p, run, plant } = world(); plant(PLANT.corn); const at = () => sim.plants.step(p.x, p.z, 11); assert.ok(at() > 11 && sim.plants.step(p.x, p.z, 1.2) < 2.2);
  const flat = () => { let n = 0; for (let i = 0; i < sim.plants.log.length; i += 2) if (stateOf(sim.plants.log[i + 1]) === STATE.flat) n++; return n; }; const a = flat(), x0 = p.z; run(3, { mz: 1 }); const walked = flat() - a; assert.ok(p.z - x0 > 4); assert.ok(walked >= (p.z - x0) * 1.8, `${walked} cells in ${p.z - x0} m`);
  const b = flat(), z1 = p.z; run(4, { mz: 1, crouch: true }); const crept = (flat() - b) / (p.z - z1); assert.ok(crept < walked / (z1 - x0) * 0.75, 'creeping leaves less of one');
});

test('a machete clears a way, a knife does not, and what is cut hides nothing and does not burn', () => {
  const { sim, p, run, plant } = world(); plant(PLANT.corn); p.melee = makeItem('knife'); run(0.5); const n = sim.plants.log.length; run(0.05, { shove: true }); run(1); assert.equal(sim.plants.log.length, n);
  p.melee = makeItem('machete'); run(0.05, { shove: true }); run(1); const c = cellAt(p.x, p.z + 1.2); assert.equal(stateOf(sim.plants.at(c)), STATE.cut); assert.ok(!sim.fire.catch(c)); assert.equal(stateOf(sim.plants.at(cellAt(p.x, p.z - 2))), STATE.up);
});

test('fire runs through a whole field, stops at cut ground, and leaves nothing to hide in', () => {
  const { sim, p, run, plant } = world(); plant(PLANT.wheat, 14); const c0 = cellAt(p.x, p.z), x = p.x, z = p.z; for (let b = -30; b <= 30; b++) for (let a = 8; a <= 12; a++) sim.plants.put(c0 + a + b * STRIDE, PLANT.wheat + 8 * STATE.cut); // a strip five cells wide
  sim.teleport(p, x + 60, z); assert.ok(sim.fire.catch(cellAt(x - 5, z))); let most = 0; run(45, {}, () => { most = Math.max(most, sim.fire.flames.size); });
  const left = (a0: number, a1: number) => { let up = 0, n = 0; for (let b = -20; b <= 20; b++) for (let a = a0; a <= a1; a++) { const q = c0 + a + b * STRIDE; if (!sim.plants.at(q)) continue; n++; if (sim.plants.standing(q)) up++; } return up / n; };
  assert.ok(left(-20, 6) < 0.1, `burnt: ${left(-20, 6)}`); assert.ok(left(15, 24) > 0.9, `behind the strip: ${left(15, 24)}`); assert.ok(most <= FIRE.fields * 1.05);
});

test('every dev button for fields does something', () => {
  const { sim, p, run } = world(); const dev = (a: string, b?: number) => { run(0.05, { cmds: [{ c: 'dev', op: 'plants', a, b }] as any }); };
  for (const k of ['corn', 'wheat', 'grass'] as const) { dev(k); const f = sim.plants.fields.filter(q => q.kind === k); assert.ok(f.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 6), k); } for (const k of ['scarecrow', 'body', 'tractor'] as const) { dev(k); assert.ok(sim.plants.finds.some(q => q.kind === k && Math.hypot(q.x - p.x, q.z - p.z) < 6), k); }
  dev('corn'); const n = sim.zombies.length; dev('lurk', 4); assert.ok(sim.zombies.length >= n + 3); dev('chase', 3); assert.ok(sim.zombies.some(z => z.aware)); dev('press'); assert.ok(!sim.plants.hidden(p, 1.6)); dev('grow', 1); assert.ok(sim.plants.standing(cellAt(p.x + 3, p.z)) || sim.plants.standing(cellAt(p.x, p.z + 3))); dev('burn'); assert.ok(sim.fire.flames.size > 0);
});

interface Bot { id: number; seat: Seat; rep: Replica; link: Link; input: Partial<PlayerInput>; events: any[] }
function party(n: number, lag = 6, jitter = 4) {
  const room = new Room('code', 'key'), wire: { at: number; f: () => void }[] = [], bots: Bot[] = []; let now = 0, k = 1; const rnd = () => (k = Math.imul(k, 48271) % 2147483647 >>> 0) / 4294967296;
  const line = () => { let last = 0; return (f: () => void) => { last = Math.max(last, now + lag + rnd() * jitter); wire.push({ at: last, f }); }; };
  const run = (secs: number, each?: () => void) => { for (let i = Math.round(secs * 60); i > 0; i--) { now++; const due = wire.filter(w => w.at <= now); for (const w of due) wire.splice(wire.indexOf(w), 1); for (const w of due) w.f(); room.tick(); for (const b of bots) if (b.rep?.live) { b.rep.step({ ...emptyInput(), ax: b.rep.me.x, az: b.rep.me.z + 5, ...b.input }); b.input.cmds = undefined; b.events.push(...b.rep.sim.events.splice(0)); } each?.(); } };
  const join = (name: string) => { const b = { input: {}, events: [] } as unknown as Bot, up = line(), down = line(), send = (m: ToServer) => { const s = JSON.stringify(m); up(() => room.message(b.seat, JSON.parse(s))); };
    b.link = { close() {}, backlog: () => 0, send: d => down(() => { if (typeof d !== 'string') return b.rep.receive(d); const m: ToClient = JSON.parse(d); if (m.t === 'start') { b.rep = new Replica(m.seed, m.you, send); b.id = m.you; send({ t: 'ready' }); } else if (m.t === 'full') b.rep.full(m); }) };
    b.seat = room.join(b.link, { t: 'hello', v: PROTOCOL, code: 'code', host: bots.length ? undefined : 'key', token: name + '-token', name })!; bots.push(b); return b; };
  for (let i = 0; i < n; i++) join('P' + (i + 1)); room.message(bots[0].seat, { t: 'start', seed: 4 }); run(1.5); const sim = room.sim!; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); sim.phaseT = 1e6; (sim as any).dropAt = -1; sim.dev.clock = 0; sim.dev.ghost = true;
  return { room, sim, bots, run, join, real: (b: Bot) => sim.players.get(b.id)! as Player };
}

test('co-op: friends see the same trails, cut corn and burnt fields, also when they join later', () => {
  const { sim, bots, run, join, real } = party(2), f = sim.plants.fields.filter(q => q.kind === 'corn')[0], a = real(bots[0]); sim.dev.god = true; sim.teleport(a, f.x, f.z); run(1); bots[0].input = { mz: 1 }; run(3); bots[0].input = {}; sim.plants.cut(a.x, a.z, 0, 2); sim.fire.catch(cellAt(f.x + 5, f.z + 3)); run(4);
  const same = (r: Replica) => { let n = 0; for (let i = 0; i < sim.plants.log.length - 40; i += 2) { const c = sim.plants.log[i]; if (Math.hypot(cellX(c) - f.x, cellZ(c) - f.z) < 60 && r.sim.plants.at(c) !== sim.plants.at(c)) n++; } return n; };
  assert.ok(sim.plants.log.length > 60); sim.fire.douse(); run(1); assert.equal(same(bots[1].rep), 0); assert.equal(same(bots[0].rep), 0); const late = join('Late'); run(2); assert.equal(same(late.rep), 0, 'someone who joins later');
});
