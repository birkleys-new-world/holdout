// Cars: what state they are in, repairs, trunks, driving, crashing, and driving together over a bad connection.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';
import { CAR, WHEELS, spot, type Car } from '../src/sim/cars.ts';
import { countOf, makeGun, makeItem, type ItemId } from '../src/sim/items.ts';
import { emptyInput, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

/** Bare paved ground far outside the town, with one car beside you. */
function lot(how: 'good' | 'broken' | 'dead' = 'good') {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = []; sim.phaseT = 1e6; sim.autoTiles = false; for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  sim.dev.weather = 'clear'; // the handling itself is under test: it is wet out there on this seed (grip in weather: exposure.test.ts)
  const c = sim.cars[0], G = sim.garage; sim.groundAt = () => 1; G.bring(c, 1.5, 2000, 0); G.mend(c, how); sim.teleport(p, 0, 2000); p.inv = []; p.pack = makeItem('pack3');
  const run = (secs: number, inp: Partial<PlayerInput> = {}, each?: (t: number) => void) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x + 5, az: p.z, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events.splice(0)); each?.(i / 60); } };
  const cmd = (...cmds: Cmd[]) => run(1 / 60, { cmds }), v = () => G.speed(c); run(0.2);
  return { sim, p, c, G, log, run, cmd, v };
}

test('most cars never run again, a working one is very rare, and nobody gets a different answer', () => {
  let all = 0, fine = 0, dead = 0; for (let s = 1; s <= 12; s++) { const m = new Sim(s); all += m.cars.length; for (const c of m.cars) { if (!m.garage.fault(c)) fine++; if (c.dead) dead++; } }
  console.log(`   ${all} cars: ${dead} dead, ${fine} ready to drive`); assert.ok(fine / all < 0.03 && dead / all > 0.45 && dead / all < 0.65);
  const bits = (m: Sim) => m.cars.map(c => [c.dead, c.engine, c.battery, c.tires.join(''), c.hull, m.tanks[c.tank].left].join()).join('|'); assert.equal(bits(new Sim(5)), bits(new Sim(5, undefined, 'client')));
});

test('a tap gets you in a car that runs, holding E opens the trunk, and a broken one says what is wrong', () => {
  const { sim, p, c, run, log } = lot(); run(0.1, { use: true }); run(0.05); assert.equal(p.car, c.id); assert.equal(p.seat, 0); assert.ok(c.m, 'live now');
  run(0.1, { use: true }); run(0.3); assert.equal(p.car, -1, 'and out again'); assert.ok(Math.hypot(p.x - c.x, p.z - c.z) > 1.1); run(1); assert.ok(!c.m, 'parked');
  run(0.3, { ax: c.x, az: c.z }); run(1.6, { use: true, ax: c.x, az: c.z }); assert.ok(p.open >= 0); assert.equal(sim.containers[p.open].kind, 'trunk'); assert.equal(c.trunk, p.open);
  const o = lot('broken'); o.run(0.1, { use: true }); o.run(1.2); assert.equal(o.p.car, -1); assert.ok(o.p.open >= 0, 'its window opens instead'); assert.ok(o.sim.garage.fault(o.c)); void log;
});

test('a broken car can be fixed with parts and then drives', () => {
  const { sim, p, c, G, run, cmd } = lot('broken'), give = (id: ItemId, n = 1) => p.inv.push(makeItem(id, n)); sim.dev.build = 1000; p.mule = sim.dev.weight = true;
  run(1.4, { use: true }); assert.ok(p.open >= 0); const job = (j: string, n = 0) => { cmd({ c: 'car', job: j as any, n }); run(0.1); };
  job('battery'); assert.ok(!c.battery, 'nothing to fit'); give('battery'); give('tire'); give('tire'); give('scrap', 20); give('fuel', 2); give('plate', 2);
  job('battery'); assert.ok(c.battery); assert.match(G.fault(c)!, /engine/); job('engine'); job('engine'); assert.equal(c.engine, 60); assert.match(G.fault(c)!, /tank/); job('fill'); assert.equal(G.fuel(c), 1); assert.equal(G.fault(c), null, 'three wheels will do');
  job('tire', 1); job('tire', 3); assert.deepEqual(c.tires, [2, 2, 2, 2]); job('plate'); assert.equal(c.plates, 1); assert.equal(countOf(p.inv, 'battery') + countOf(p.inv, 'tire'), 0);
  job('siphon'); assert.equal(G.fuel(c), 0); assert.equal(countOf(p.inv, 'fuel'), 2); job('untire', 0); assert.equal(c.tires[0], 0); assert.equal(countOf(p.inv, 'tire'), 1);
  const d = lot('dead'); d.sim.dev.build = 1000; d.run(1.4, { use: true }); d.cmd({ c: 'car', job: 'strip', n: 0 }); d.run(0.1); assert.ok(countOf(d.p.inv, 'scrap') >= 6); d.cmd({ c: 'car', job: 'engine', n: 0 }); d.run(0.1); assert.equal(d.c.engine, 0, 'beyond repair');
});

test('it pulls away, brakes, backs up, steers and burns fuel', () => {
  const { p, c, G, run, v } = lot(); G.enter(p, c); run(1.5, { mz: -1 }); assert.ok(v() > 5 && v() < 9, `${v()}`); run(6, { mz: -1 }); const top = v(); assert.ok(top > 15 && top < CAR.top, `${top}`); assert.ok(c.m!.z > 2060); assert.ok(Math.abs(c.m!.x - 1.5) < 0.3, 'straight');
  let t = 0; run(4, { mz: 1 }, s => { if (!t && v() < 0.5) t = s; }); assert.ok(t > 1.2 && t < 3.2, `stops in ${t}`); assert.ok(c.m!.vz < -2, 'then backs up'); run(1, { mz: -1 }); run(3, { mz: -1 });
  const y = c.m!.yaw; run(1.2, { mz: -0.7, mx: 0.7 }); const right = Math.sin(c.m!.yaw - y); assert.ok(right < -0.3, `D turns right: ${right}`); run(1.5, { mz: -1 }); assert.ok(Math.abs(c.m!.w) < 0.05, 'and straightens up'); assert.ok(G.fuel(c) < CAR.tank - 0.05);
  run(6, { vault: true }); assert.ok(v() < 0.1, 'the handbrake holds it'); assert.ok(Math.hypot(p.x - c.x, p.z - c.z) < 0.5, 'and you are still in your seat');
});

test('weak walls give way to a fast car, a tree does not', () => {
  const { sim, p, c, G } = lot(), run = (secs: number, i: Partial<PlayerInput> = {}) => { for (let k = 0; k < secs * 60; k++) { sim.step(new Map([[1, { ...emptyInput(), ...i }]])); sim.events.length = 0; } };
  const b = sim.st.blocks.find(q => { if (q.mat !== 'siding' || q.row || q.axis !== 'x' || !sim.st.structures[q.sid].roof) return false; for (let d = 2; d < 9; d += 0.5) for (const u of [-1.5, 0, 1.5]) if (!sim.nav.isOpen(q.x + u, q.z - d)) return false; return true; })!; assert.ok(b);
  const ram = (speed: number) => { const n = sim.st.blocks.filter(q => q.alive).length; if (p.car >= 0) G.leave(p); G.park(c); G.mend(c, 'good'); G.bring(c, b.x, b.z - 4.5, 0); sim.teleport(p, b.x + 3, b.z - 4.5); p.hp = 100; G.enter(p, c); c.m!.vz = speed; run(1.5, { mz: -1 }); return n - sim.st.blocks.filter(q => q.alive).length; };
  assert.equal(ram(4), 0, 'a nudge does nothing'); assert.ok(c.hull > 95); assert.ok(ram(16) > 20, 'flat out it goes through'); assert.ok(c.hull < 97 && c.hull > 20, `${c.hull}`);
  const o = lot(); o.sim.stream.addSolid({ x: 1.5, z: 2030, yaw: 0, mat: 'wood', kind: 'static', boxes: [[0.2, 2, 0.2, 2]], round: true }); o.G.enter(o.p, o.c); o.run(5, { mz: -1 }); assert.ok(o.c.m!.z < 2031, 'stopped'); assert.ok(o.c.hull < 80 && o.p.hp < 100); assert.ok(o.log.some(e => e.t === 'crash'));
});

test('it runs zombies down, and each one costs it speed', () => {
  const { sim, p, c, G, run, v } = lot(); G.enter(p, c); run(4, { mz: -1 }); for (let i = 0; i < 8; i++) spawnZombie(sim, 'walker', c.m!.x + (i % 3 - 1) * 0.6, c.m!.z + 25 + i * 3, false); const before = v(), kills = sim.kills; run(3); assert.ok(sim.kills - kills >= 4, `${sim.kills - kills}`); assert.ok(v() < before - 2); assert.ok(c.hull < 100);
  const o = lot(); o.sim.dev.ghost = true; const z = spawnZombie(o.sim, 'walker', 1.5, 2003.2, false); o.G.enter(o.p, o.c); o.c.m!.vz = 1.5; o.run(1); assert.ok(z.alive, 'creeping only shoves it');
});

test('zombies break the glass before they get at you, and plates help', () => {
  const siege = (plates: number) => { const { sim, p, c, G, run } = lot(); c.plates = plates; G.enter(p, c); for (let i = 0; i < 4; i++) spawnZombie(sim, 'walker', c.x + (i % 2 ? 1.6 : -1.6), c.z + (i >> 1) * 0.8, true).aware = true; let hurt = 0, glass = 0; run(14, {}, t => { if (!glass && c.glass <= 0) glass = t; if (!hurt && p.hp < 100) hurt = t; }); return { hurt, glass, hp: p.hp }; };
  const a = siege(0), b = siege(4); console.log(`   4 zombies: glass goes after ${a.glass.toFixed(1)} s, with plates ${b.glass.toFixed(1)} s`); assert.ok(a.glass > 1.5 && a.hurt >= a.glass, `${a.glass} ${a.hurt}`); assert.ok(b.glass > a.glass * 1.5 || !b.glass);
});

test('bullets, spikes and a dead engine', () => {
  const { sim, p, c, G, run, v } = lot(), w = spot(c, ...WHEELS[1]); G.shot(c, w.x, 0.35, w.z, 30); assert.equal(c.tires[1], 1, 'popped'); G.shot(c, c.x, 0.7, c.z + 2.1, 100); assert.ok(c.engine < 100 && c.hull < 100); G.mend(c, 'good');
  sim.builds.add('spikes', 1.5, 2020, 0); G.enter(p, c); run(3.5, { mz: -1 }); assert.ok(c.tires.filter(t => t === 1).length >= 2, c.tires.join('')); const flat = v(); G.mend(c, 'good'); run(4, { mz: -1 }); assert.ok(v() > flat + 1, 'flats are slow');
  sim.tanks[c.tank].left = 0; run(8, { mz: -1 }); assert.ok(v() < 6, 'out of fuel it rolls to a stop');
});

test('a wrecked engine burns, blows up, throws you out and takes most of the trunk with it', () => {
  const { sim, p, c, G, run, log } = lot(), b = G.trunk(c)!; b.items = [makeItem('plank', 10), makeItem('nails', 60), makeItem('scrap', 20), makeItem('cloth', 20)]; G.enter(p, c); run(2, { mz: -1 }); sim.dev.god = true; G.hurt(c, 1000); run(3); assert.ok(!G.gone(c), 'a few seconds of warning'); assert.ok(log.some(e => e.t === 'msg' && /Get out/.test(e.text)));
  run(6); assert.ok(G.gone(c)); assert.equal(p.car, -1); assert.ok(b.gone); assert.ok(sim.props.some(q => q.kind === 'wreck')); const left = sim.ground.reduce((n, g) => n + (['plank', 'nails', 'scrap', 'cloth'].includes(g.item.id) ? g.item.n : 0), 0); assert.ok(left > 8 && left < 55, `${left} of 110 left`);
});

test('where you leave it is where it is: in the way, with its trunk, and new land does not notice', () => {
  const { sim, p, c, G, run } = lot(), b = G.trunk(c)!, home = [c.hx, c.hz]; assert.ok(!sim.nav.isOpen(1.5, 2000)); G.enter(p, c); run(2, { mz: -1 }); assert.ok(sim.nav.isOpen(1.5, 2000) || sim.nav.version, 'gone from there'); run(3, { vault: true }); G.leave(p); run(1);
  assert.ok(!c.m); assert.ok(c.z > 2005); assert.ok(sim.st.solid.has(cellAt(c.x, c.z))); assert.ok(Math.hypot(b.x - c.x, b.z - c.z) < 2); assert.deepEqual([c.hx, c.hz], home);
  const a = new Sim(6), q = new Sim(6); for (const k of a.cars) a.garage.bring(k, k.x + 300, k.z, 0); a.addTile(1, 0); q.addTile(1, 0); assert.equal(a.cars.length, q.cars.length); assert.equal(a.map.trees.length, q.map.trees.length);
});

test('to shoot from a car you lean out of your own window first, at the wheel or beside it', () => {
  const { sim, p, c, G, log } = lot(), q = sim.addPlayer(2, 3.5, 2000); G.enter(p, c); G.enter(q, c); assert.equal(q.seat, 1); p.guns = [makeGun('carbine'), null, makeGun('pistol')]; p.cur = 2; q.guns = [makeGun('carbine'), null, null]; q.cur = 0; sim.dev.ghost = true;
  const both = (secs: number, a: Partial<PlayerInput>, b: Partial<PlayerInput>) => { log.length = 0; for (let i = 0; i < secs * 60; i++) { sim.step(new Map([[1, { ...emptyInput(), ...a, fire: !!a.fire && i % 12 < 6 }], [2, { ...emptyInput(), ...b, fire: !!b.fire && i % 12 < 6 }]])); log.push(...sim.events.splice(0)); } }, shots = (n: number) => log.filter(e => e.t === 'shot' && e.p === n).length;
  const left = { ax: c.x + 8, ay: 1.2, az: c.z }, right = { ax: c.x - 8, ay: 1.2, az: c.z };
  both(1, { ...left, fire: true }, { ...right, fire: true }); assert.equal(shots(1) + shots(2), 0, 'not from inside'); assert.ok(log.some(e => e.t === 'msg' && /lean out/.test(e.text)));
  const z = spawnZombie(sim, 'walker', c.x + 8, c.z, false), y = spawnZombie(sim, 'walker', c.x - 8, c.z, false), was = [z.hp, y.hp];
  both(1.5, { ...left, ads: true, fire: true }, { ...right, ads: true, fire: true }); assert.ok(shots(1) && shots(2)); assert.ok(z.hp < was[0] || !z.alive, 'the driver hits what they aim at'); assert.ok(y.hp < was[1] || !y.alive, 'and so does the passenger'); assert.ok(p.x - c.x > CAR.half[0] && c.x - q.x > CAR.half[0], 'out of the window');
  both(1, { ...right, ads: true }, { ...left, ads: true }); both(1, { ...right, ads: true, fire: true }, { ...left, ads: true, fire: true }); assert.equal(shots(1) + shots(2), 0, 'not across the car'); assert.ok(log.some(e => e.t === 'msg' && /in the way/.test(e.text)));
  both(1.5, { ax: c.x + 1, ay: 1, az: c.z + 12, ads: true, fire: true }, { ax: c.x - 1, ay: 1, az: c.z - 12, ads: true, fire: true }); assert.ok(shots(1) && shots(2), 'ahead and behind'); assert.equal(c.hull, 100, 'never their own car');
  both(1, {}, {}); assert.ok(Math.abs(p.x - c.x) < 0.4 && p.ads === 0 && Math.abs(p.yaw - c.yaw) < 0.01, 'back at the wheel');
  both(1.5, { mz: -1, mx: -1, ...left, az: c.z + 4, ads: true }, {}); const m = c.m!; assert.ok(G.speed(c) > 3 && p.ads > 0.9); assert.ok(Math.abs(m.yaw) < 0.02, `no steering while out there: ${m.yaw}`);
  both(1, { mz: -1, mx: -1 }, {}); assert.ok(Math.abs(m.yaw) > 0.2, 'hands back on the wheel');
  both(0.8, { slot: 0 }, {}); both(1, { ...left, ads: true, fire: true }, {}); assert.ok(p.cur === 0 && p.ads === 0 && !shots(1), 'no rifle from the wheel'); assert.ok(log.some(e => e.t === 'msg' && /Only a pistol/.test(e.text)));
});

test('hanging out of the window, a zombie gets at you past the glass and the plates', () => {
  const { sim, p, c, G, run } = lot(); G.enter(p, c); c.plates = 4; c.glass = 100; const z = spawnZombie(sim, 'walker', c.x + 1.6, c.z, false);
  const hp = p.hp; G.claw(p, z, 10); assert.equal(p.hp, hp); assert.ok(c.glass < 100); sim.dev.ghost = true; run(0.6, { ads: true, ax: c.x + 6, az: c.z }); z.x = p.x + 0.6; z.z = p.z; const g = c.glass; G.claw(p, z, 10); assert.ok(p.hp < hp); assert.equal(c.glass, g);
});

// --- together ---
interface Bot { id: number; seat: Seat; rep: Replica; input: Partial<PlayerInput>; link: Link; events: any[] }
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
/** A long clear bit of road, and the way it runs. */
function road(sim: Sim) {
  for (let z = -200; z < 200; z += 2) for (let x = -200; x < 200; x += 2) for (const [dx, dz, yaw] of [[0, 1, 0], [1, 0, Math.PI / 2]] as const) { let ok = true; for (let d = -5; d < 58 && ok; d += 1) for (const u of [-1.5, -0.5, 0.5, 1.5]) if (!sim.nav.isOpen(x + dx * d + dz * u, z + dz * d + dx * u) || sim.groundAt(cellAt(x + dx * d, z + dz * d)) !== 1) { ok = false; break; } if (ok) return { x, z, yaw }; }
  throw new Error('no road');
}

test('driving together: smooth for the driver, side by side for the passenger, and the same car for all', () => {
  const { sim, bots, run, real, join } = party(3), [a, b, far] = bots, at = road(sim), G = sim.garage, c = sim.cars[2], s = Math.sin(at.yaw), k = Math.cos(at.yaw); void far;
  G.bring(c, at.x, at.z, at.yaw); G.mend(c, 'good'); sim.teleport(real(a), at.x + k * 1.5, at.z - s * 1.5); sim.teleport(real(b), at.x - k * 1.5, at.z + s * 1.5); run(1);
  const same = (r: Sim): Car => r.cars[c.id], me = a.rep.me; assert.ok(Math.hypot(same(a.rep.sim).x - at.x, same(a.rep.sim).z - at.z) < 0.01, 'moved for everyone');
  for (const q of [a, b]) { q.input = { use: true, ax: c.x, az: c.z }; run(0.1); q.input = { ax: c.x, az: c.z }; run(0.5); } assert.equal(real(a).car, c.id); assert.equal(real(b).seat, 1); assert.equal(me.car, c.id); assert.equal(b.rep.me.car, c.id); assert.equal(a.rep.sim.players.get(b.id)!.car, c.id);
  a.input = { mz: -1 }; let worst = 0, jump = 0, apart = 0, back = 0; const e0 = a.rep.corrections; let px = me.x, pz = me.z, qx = b.rep.me.x, qz = b.rep.me.z;
  run(4, () => { worst = Math.max(worst, Math.hypot(a.rep.err.x, a.rep.err.z)); const d = (me.x - px) * s + (me.z - pz) * k; jump = Math.max(jump, d); back = Math.min(back, d); px = me.x; pz = me.z; const m = same(b.rep.sim).m!; const o = b.rep.me; apart = Math.max(apart, Math.abs(Math.hypot(o.x - m.x, o.z - m.z) - 0.383)); back = Math.min(back, (o.x - qx) * s + (o.z - qz) * k); qx = o.x; qz = o.z; });
  const m = same(a.rep.sim).m!; console.log(`   ${G.speed(c).toFixed(1)} m/s, worst correction ${worst.toFixed(3)} m, longest step ${jump.toFixed(3)} m, ${a.rep.corrections - e0} corrections`); assert.ok(G.speed(c) > 11); assert.ok(worst < 0.12, `${worst}`); assert.ok(jump < 0.36 && back > -0.02, `${jump} ${back}`); assert.ok(apart < 0.02, `passenger sits still in it: ${apart}`); assert.ok(Math.abs(m.x - c.m!.x) + Math.abs(m.z - c.m!.z) < 6);
  worst = 0; a.input = { vault: true, mx: 1, ads: true, ax: me.x + k * 40, az: me.z - s * 40, slot: 2 }; run(1.5, () => { worst = Math.max(worst, Math.hypot(a.rep.err.x, a.rep.err.z)); }); assert.ok(real(a).ads > 0.9 && me.ads > 0.9 && b.rep.sim.players.get(a.id)!.ads > 0.9, 'everyone sees the driver lean out'); assert.ok(worst < 0.12, `leaning out does not make it jump: ${worst}`);
  a.input = { vault: true }; run(3); for (const q of [a, b]) { q.input = { use: true }; run(0.1); q.input = {}; run(0.4); } run(2); assert.ok(!c.m); for (const q of bots) { const o = same(q.rep.sim); assert.ok(!o.m); assert.ok(Math.hypot(o.x - c.x, o.z - c.z) < 0.01); assert.equal(q.rep.me.car, -1); }
  assert.ok(a.rep.me.col.isEnabled() && b.rep.me.col.isEnabled()); sim.teleport(real(a), c.x + k * 1.5, c.z - s * 1.5); run(0.5); a.input = { use: true, ax: c.x, az: c.z }; run(1.8); a.input = {}; run(0.4); assert.ok(a.rep.me.open >= 0 && a.rep.sim.containers[a.rep.me.open].kind === 'trunk', 'the trunk opens over there too');
  const late = join('Late'); run(1.5); const o = same(late.rep.sim); assert.ok(Math.hypot(o.x - c.x, o.z - c.z) < 0.01, 'and for whoever joins later'); assert.equal(o.engine, Math.round(c.engine)); assert.equal(late.rep.sim.tanks[c.tank].left, sim.tanks[c.tank].left);
});
