// Fire: what burns, how it spreads, what it does to walls and bodies, and how it goes out.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Replica } from '../src/net/replica.ts';
import { PROTOCOL, type ToClient, type ToServer } from '../src/net/protocol.ts';
import { Room, type Link } from '../src/net/room.ts';
import { BURN, dry, FIRE } from '../src/sim/fire.ts';
import { countOf, makeItem } from '../src/sim/items.ts';
import { emptyInput, type Cmd, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { WRECK } from '../src/sim/wrecks.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

/** Paved open ground by day with nothing else about: only what a test puts there burns. */
function yard(green = false) {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = []; sim.phaseT = 1e6; let s = { x: 0, z: 0 };
  find: for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -12; a <= 12 && ok; a++) for (let b = -12; b <= 12 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1 && !sim.plants.at(cellAt(x + a, z + b));
    if (ok) { s = { x, z }; break find; }
  }
  sim.teleport(p, s.x, s.z); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  const real = sim.groundAt.bind(sim); sim.groundAt = c => { const x = cellX(c) - s.x, z = cellZ(c) - s.z; return Math.abs(x) < 16 && Math.abs(z) < 16 ? green ? 8 : 1 : real(c); };
  p.inv = []; p.pack = makeItem('pack3');
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events.splice(0)); } };
  const cmd = (...cmds: Cmd[]) => run(1 / 60, { cmds }), F = sim.fire;
  run(0.3); return { sim, p, s, run, cmd, log, F };
}
/** The nearest building that has walls of a material, and a ground-floor wall cell of it. */
function wallOf(sim: Sim, mat: string, roofed = true) { return sim.st.blocks.find(b => b.mat === mat && !b.row && b.alive && (!roofed || sim.st.structures[b.sid].roof) && Math.abs(b.x) < 200 && Math.abs(b.z) < 200)!; }

test('a molotov is made by hand, breaks where it is thrown and burns itself out', () => {
  const { sim, p, s, run, cmd, F, log } = yard();
  p.inv = [makeItem('bottle', 2), makeItem('cloth', 1), makeItem('fuel', 1)]; cmd({ c: 'craft', id: 'molotov' }); assert.equal(countOf(p.inv, 'molotov'), 2); assert.equal(countOf(p.inv, 'fuel'), 0);
  cmd({ c: 'molotov' }); assert.equal(countOf(p.inv, 'molotov'), 1); assert.ok(log.some(e => e.t === 'nade' && e.f)); assert.equal(sim.nades.length, 1); cmd({ c: 'molotov' }); assert.equal(countOf(p.inv, 'molotov'), 1, 'one at a time');
  run(1.6); assert.equal(sim.nades.length, 0); assert.ok(F.flames.size > 15 && F.flames.size < 50, `${F.flames.size}`);
  const mid = [...F.flames.values()].reduce((a, f) => a + f.z, 0) / F.flames.size; assert.ok(Math.abs(mid - s.z - 7.5) < 2, `lands near the cursor: ${mid - s.z}`);
  const n = F.flames.size; run(4); assert.ok(F.flames.size <= n, 'tarmac does not burn'); run(12); assert.equal(F.flames.size, 0); assert.ok(F.ash.length >= n);
  p.inv = []; cmd({ c: 'molotov' }); assert.ok(log.some(e => e.t === 'msg' && /No molotovs/.test(e.text)));
});
test('dry grass carries a fire a few metres, once', () => {
  const { sim, s, run, F } = yard(true); sim.dev.god = true; assert.ok(dry(8, 0) && !dry(1, 0) && !dry(10, 0));
  F.splash(s.x, s.z + 6); let far = 0; for (let i = 0; i < 40; i++) { run(1); for (const f of F.flames.values()) far = Math.max(far, Math.hypot(f.x - s.x, f.z - s.z - 6)); }
  assert.ok(far > 3 && far < 7.5, `${far}`); assert.equal(F.flames.size, 0); assert.ok(!F.catch(F.ash[0]), 'burnt ground does not catch again');
});
test('wooden walls burn through and come down; brick and concrete never catch', () => {
  const { sim, run, F } = yard(); sim.dev.god = sim.dev.ghost = true;
  for (const mat of ['brick', 'concrete']) { const b = wallOf(sim, mat); assert.ok(b, mat); assert.equal(F.catch(b.cell), false, mat); }
  const b = wallOf(sim, 'wood'), str = sim.st.structures[b.sid], all = sim.st.blocks.filter(q => q.sid === b.sid && q.mat === 'wood'); sim.teleport(sim.players.get(1)!, b.x + 9, b.z);
  F.catch(b.cell); run(6); assert.ok(b.alive && b.hp < b.maxHp, 'charring'); run(24); assert.ok(!b.alive, 'burnt through'); assert.ok(F.flames.size > 4, 'and spreading');
  let most = 0; for (let i = 0; i < 240 && F.flames.size; i += 5) { run(5); most = Math.max(most, F.flames.size); }
  assert.ok(all.filter(q => !q.alive).length > all.length * 0.6, `${all.filter(q => !q.alive).length} of ${all.length}`); assert.ok(str.roof!.gone); assert.ok(most <= FIRE.most * 1.25, `${most}`);
});
test('fire eats planks and wooden doors, not plates or sandbags', () => {
  const { sim, p, run, F } = yard(); sim.dev.god = sim.dev.ghost = true;
  const w = sim.st.windows.find(q => sim.st.cells.get(q.cells[0])?.[0]?.mat === 'brick')!, d = sim.st.doors.find(q => q.mat === 'wood' && q.alive && !q.braces && Math.hypot(q.hx, q.hz) < 200)!;
  sim.teleport(p, w.x, w.z); assert.equal(F.catch(w.cells[1]), false, 'an empty brick window has nothing to burn');
  sim.st.addBoard(w); sim.st.addBoard(w); assert.ok(F.catch(w.cells[1])); run(12); assert.equal(sim.st.boardCount(w), 2); run(18); assert.equal(sim.st.boardCount(w), 0); F.douse(); run(11);
  sim.st.addBoard(w); sim.st.plateBoard(w); assert.equal(F.catch(w.cells[1]), false, 'plated');
  sim.teleport(p, d.hx, d.hz); assert.ok(F.catch(d.cells[0])); run(34); assert.equal(d.alive, false);
});
test('burning bodies: zombies keep coming alight and spread it, players put it out by lying down', () => {
  const { sim, p, s, run, F } = yard(); sim.dev.ghost = true;
  const a = spawnZombie(sim, 'walker', s.x, s.z + 5, false), b = spawnZombie(sim, 'walker', s.x + 0.6, s.z + 5, false), hp = a.hp; p.id;
  F.ignite(a, p.id); run(1); assert.ok(a.hp < hp && a.alive); for (let i = 0; i < 12 && !b.fire && b.alive; i++) { b.x = a.x + 0.5; b.z = a.z; b.body.setTranslation({ x: b.x, y: 0.9, z: b.z }, true); run(0.5); }
  assert.ok(b.fire > 0 || !b.alive, 'it spreads'); run(10); assert.ok(!a.alive); assert.ok(p.kills >= 1, 'whoever lit it gets the kill');
  const br = spawnZombie(sim, 'brute', s.x + 6, s.z, false); F.ignite(br); run(9); assert.ok(br.alive && !br.fire, 'too big to burn to death');
  sim.removeZombie(br); F.douse(); run(0.1); F.splash(p.x, p.z); run(1); assert.ok(p.fire > 0 && p.hp < 100); const wounds = [p.wLegL, p.wLegR, p.wArmL, p.wArmR]; assert.ok(wounds.every(v => v < 60), 'burns never break bones');
  for (const f of [...F.flames.values()]) F.flames.delete(f.c); p.hp = 100; p.fire = FIRE.clothes; run(FIRE.clothes + 0.2); const up = 100 - p.hp; assert.equal(p.fire, 0); assert.ok(up > 15 && up < 45, `${up}`);
  p.hp = 100; run(1.5, { prone: true }); p.fire = FIRE.clothes; run(FIRE.clothes, { prone: true }); assert.ok(100 - p.hp < up / 2, 'lying down');
});
test('beating it out by hand, and rain', () => {
  const { sim, p, s, run, F } = yard(true); sim.dev.god = true;
  F.catch(cellAt(s.x, s.z + 1.3), 0, 1); assert.equal(F.flames.size, 1); run(0.05); assert.equal(p.interact?.kind, 'flame'); run(0.8, { use: true }); assert.equal(F.flames.size, 0, 'one swing for grass'); assert.ok(!F.catch(cellAt(s.x, s.z + 1.3)), 'damp for a while');
  F.splash(s.x, s.z + 9); run(1); const n = F.flames.size; sim.special = 'storm'; sim.phase = 'night'; sim.phaseT = 1e6; sim.toSpawn = []; sim.pulse = sim.pulses; assert.ok(sim.force('storm') > 0.9);
  run(3.5); assert.ok(F.flames.size < n / 4, `${n} to ${F.flames.size}`);
});
test('fuel goes up: barrels and running generators', () => {
  const { sim, p, s, run, F } = yard(); sim.dev.god = true;
  const b = sim.addProp('barrel', s.x, s.z + 8); sim.damageProp(b, 999, 0, 0); run(0.4); assert.ok(F.flames.size > 10); F.douse(); run(0.1);
  const g = sim.builds.add('generator', s.x, s.z + 5, 0); g.fuel = 60; sim.builds.damage(g, 1e6); assert.ok(F.flames.size > 5); F.douse(); run(0.1); void p;
});
test('co-op: everyone sees the same fire, latecomers too', () => {
  const room = new Room('code', 'key'), reps: Replica[] = [], seats: any[] = [];
  const join = (i: number) => {
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { reps[i]?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') { reps[i] = new Replica(m.seed, m.you, x => room.message(seats[i], JSON.parse(JSON.stringify(x)) as ToServer)); queueMicrotask(() => {}); } else if (m.t === 'full') reps[i].full(m); } };
    seats[i] = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: i ? undefined : 'key', token: `token-number-${i}`, name: `P${i}` });
  };
  join(0); room.start(4); room.message(seats[0], { t: 'ready' }); const sim = room.sim!; sim.dev.god = sim.dev.ghost = true;
  const go = (secs: number, cmds?: Cmd[]) => { for (let i = 0; i < secs * 60; i++) { for (const r of reps) if (r.live) { const q = r.me; r.step({ ...emptyInput(), ax: q.x, az: q.z + 6, cmds: i || r !== reps[0] ? undefined : cmds }); r.sim.events.length = 0; } room.tick(); } };
  const same = (r: Replica) => assert.deepEqual([...r.sim.fire.flames.keys()].sort((a, b) => a - b), [...sim.fire.flames.keys()].sort((a, b) => a - b));
  go(0.5); go(0.1, [{ c: 'dev', op: 'molotovs' }]); go(3, [{ c: 'molotov' }]); assert.ok(sim.fire.flames.size > 5); go(0.05); room.tick(); room.tick(); same(reps[0]);
  const q = sim.players.get(1)!, z = spawnZombie(sim, 'brute', q.x + 6, q.z, false); sim.fire.ignite(z); go(1.5); assert.ok(reps[0].sim.zombies.find(o => o.id === z.id)!.fire > 0, 'burning zombies too');
  join(1); room.message(seats[1], { t: 'ready' }); go(0.5); while (sim.tick % 3) room.tick(); for (const r of reps) same(r); assert.ok(reps[1].sim.fire.burnt.size >= 0);
  go(20); while (sim.tick % 3) room.tick(); for (const r of reps) same(r); assert.equal(reps[1].sim.fire.burnt.size, sim.fire.burnt.size); assert.ok(BURN.pool === 1);
});
/** Stand 9 m off a car (or pump), with nobody else about. */
function beside(car: boolean, fuel: boolean) {
  const y = yard(), { sim, p } = y; sim.dev.god = sim.dev.ghost = true;
  const far = (t: { x: number; z: number }, o: { x: number; z: number }) => Math.hypot(t.x - o.x, t.z - o.z) > 10, barrels = [...sim.stream.chunks.values()].flatMap(c => c.props.filter(q => q.kind === 'barrel')).concat(sim.props.filter(q => q.kind === 'barrel').map(q => q.body.translation() as never));
  const lone = (t: (typeof sim.tanks)[0]) => !car || (sim.tanks.every(o => o === t || far(t, o)) && barrels.every(o => far(t, o))); // nothing beside it to go up as well
  const k = sim.tanks.find(t => t.car === car && (!car || t.left > 0 === fuel) && Math.abs(t.x) < 200 && Math.abs(t.z) < 200 && lone(t))!; if (!fuel) k.left = 0;
  sim.teleport(p, k.x + Math.cos(k.yaw) * 9, k.z - Math.sin(k.yaw) * 9); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z); y.log.length = 0;
  return { ...y, k, wreck: () => sim.props.find(q => q.kind === 'wreck') };
}
test('a grenade blows a car up: it flies, flips, burns, and is in the way where it lands', () => {
  const { sim, k, run, log, wreck, F, p } = beside(true, true), was = cellAt(k.x, k.z), side = { x: k.x + Math.cos(k.yaw) * 1.8, z: k.z - Math.sin(k.yaw) * 1.8 }; assert.equal(sim.st.obstacle(was), 'solid');
  sim.explode(k.x + Math.cos(k.yaw) * 7, 0.3, k.z - Math.sin(k.yaw) * 7, 6.5, 300, 1); run(0.6); assert.ok(!sim.wrecks.blown.has(k.id), 'too far off'); log.length = 0;
  sim.explode(side.x, 0.3, side.z, 6.5, 300, 1); run(0.5); const w = wreck()!; assert.ok(w && sim.wrecks.blown.has(k.id)); assert.ok(log.filter(e => e.t === 'explosion').length >= 2); assert.ok(F.flames.size > 10);
  let high = 0, turned = 1; for (let i = 0; i < 100; i++) { run(0.1); const t = w.body.translation(), q = w.body.rotation(); high = Math.max(high, t.y); turned = Math.min(turned, 1 - 2 * (q.x * q.x + q.z * q.z)); }
  assert.ok(high > 1.6, `${high} m up`); assert.ok(turned < 0.3, `tipped over: ${turned}`); assert.ok(w.cells?.length, 'at rest'); const t = w.body.translation(); assert.ok(t.y > 0.3 && t.y < 1.6, `${t.y}`); assert.equal(sim.st.obstacle(cellAt(t.x, t.z)), 'solid'); assert.ok(Math.hypot(t.x - k.x, t.z - k.z) > 0.3);
  const cells = [...w.cells!]; sim.explode(t.x + 1.5, 0.3, t.z, 6.5, 300, 1); assert.ok(!w.cells, 'loose again'); assert.ok(cells.every(c => !sim.st.solid.has(c) || sim.tanks.some(o => sim.wrecks.side(o, cellX(c), cellZ(c)) < 1))); run(9.5); assert.ok(w.cells); void p;
});
test('a car with no fuel in it is thrown by a grenade but does not explode; fire only burns it out', () => { // and no black smoke, which means it is about to blow
  const a = beside(true, false); a.sim.explode(a.k.x + Math.cos(a.k.yaw) * 1.6, 0.3, a.k.z - Math.sin(a.k.yaw) * 1.6, 6.5, 300, 1); a.run(0.5); assert.ok(a.wreck()); assert.equal(a.log.filter(e => e.t === 'explosion').length, 1); assert.equal(a.F.flames.size, 0);
  const b = beside(true, false); b.sim.wrecks.light(b.k); b.run(9); assert.equal(b.sim.wrecks.hot.size, 0); b.run(WRECK.heat.dry - WRECK.catches - 6.5); const w = b.wreck()!; assert.ok(w); assert.equal(b.log.filter(e => e.t === 'explosion').length, 0); const t = w.body.translation(); assert.ok(Math.hypot(t.x - b.k.x, t.z - b.k.z) < 0.4, 'stays put');
});
test('a molotov on a car or a pump cooks it until it blows, with a warning; beaten out in time it cools down', () => {
  for (const car of [true, false]) {
    const { sim, k, run, log, F } = beside(car, true); F.splash(k.x + Math.cos(k.yaw) * (k.h[0] + 0.7), k.z - Math.sin(k.yaw) * (k.h[0] + 0.7), 1.7, 1); run(4.2); assert.ok(!sim.wrecks.blown.has(k.id)); const end = car ? WRECK.heat.car : WRECK.heat.pump;
    let at = 4.2, smoke = 0; while (!sim.wrecks.blown.has(k.id) && at < 20) { if (sim.wrecks.hot.has(k.id)) smoke += 0.2; run(0.2); at += 0.2; } assert.ok(smoke > (car ? 3.2 : 2) && smoke < WRECK.warn + 1.4, `black smoke for ${smoke.toFixed(1)} s before`); assert.ok(!sim.wrecks.hot.has(k.id)); assert.ok(at > end - 1.5 && at < end + 3, `${car ? 'car' : 'pump'}: ${at.toFixed(1)} s`); assert.ok(log.some(e => e.t === 'sound' && e.id === 'strain'));
    if (!car) { run(0.6); assert.ok(sim.st.obstacle(cellAt(k.x, k.z)) === 'solid', 'a stump'); const o = sim.tanks.filter(q => !q.car && Math.hypot(q.x - k.x, q.z - k.z) < 9); assert.ok(o.length > 1 && o.every(q => sim.wrecks.blown.has(q.id)), 'and takes the other pump with it'); }
  }
  const { sim, k, run, F } = beside(true, true); sim.wrecks.light(k, 0, true); run(1.5); assert.ok(sim.wrecks.hot.has(k.id)); assert.ok(F.flames.size > 0); for (const f of [...F.flames.values()]) for (let i = 0; i < 3; i++) F.beat(f.x, f.z); assert.equal(F.flames.size, 0); run(16); assert.ok(!sim.wrecks.blown.has(k.id) && !sim.wrecks.hot.size);
});
test('a flying wreck crushes whoever it lands on', () => {
  const { sim, k, run, s } = beside(true, true); void s; const zs = [2.2, 3, 3.8].map(d => spawnZombie(sim, 'walker', k.x - Math.cos(k.yaw) * d, k.z + Math.sin(k.yaw) * d, false)); sim.wrecks.blow(k, k.x + Math.cos(k.yaw) * 2, k.z - Math.sin(k.yaw) * 2, 1); run(3); assert.ok(zs.filter(z => !z.alive).length >= 2);
});
test('co-op: wrecks and blown pumps look the same to everyone, latecomers too', () => {
  const room = new Room('code', 'key'), reps: Replica[] = [], seats: any[] = [];
  const join = (i: number) => {
    const link: Link = { close() {}, backlog: () => 0, send: d => { if (typeof d !== 'string') { reps[i]?.receive(d); return; } const m: ToClient = JSON.parse(d); if (m.t === 'start') reps[i] = new Replica(m.seed, m.you, x => room.message(seats[i], JSON.parse(JSON.stringify(x)) as ToServer)); else if (m.t === 'full') reps[i].full(m); } };
    seats[i] = room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: i ? undefined : 'key', token: `token-number-${i}`, name: `P${i}` }); room.message(seats[i], { t: 'ready' });
  };
  join(0); room.start(4); room.message(seats[0], { t: 'ready' }); const sim = room.sim!; sim.dev.god = sim.dev.ghost = true;
  const go = (secs: number, cmds?: Cmd[]) => { for (let i = 0; i < secs * 60; i++) { for (const r of reps) if (r.live) { r.step({ ...emptyInput(), ax: r.me.x, az: r.me.z + 6, cmds: i || r !== reps[0] ? undefined : cmds }); r.sim.events.length = 0; } room.tick(); } };
  const same = (r: Replica) => { assert.deepEqual([...r.sim.wrecks.blown].sort(), [...sim.wrecks.blown].sort()); for (const w of sim.props.filter(q => q.kind === 'wreck')) { const o = r.sim.props.find(q => q.id === w.id)!; assert.ok(o); const a = w.body.translation(), b = o.body.translation(); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.05, 'same place'); } };
  go(0.5); go(0.5, [{ c: 'dev', op: 'car', a: 'go' }]); go(2, [{ c: 'dev', op: 'car', a: 'smoke' }]); assert.equal(sim.wrecks.hot.size, 1); assert.deepEqual([...reps[0].sim.wrecks.hot], [...sim.wrecks.hot]); go(8, [{ c: 'dev', op: 'car', a: 'blow' }]); assert.ok(sim.wrecks.blown.size >= 1 && sim.props.some(q => q.kind === 'wreck')); same(reps[0]);
  const k = sim.tanks[[...sim.wrecks.blown][0]]; assert.ok(!reps[0].sim.stream.at(k.x, k.z).solids.some(s => s.kind === 'car' && s.ref === k.ref)); join(1); go(1); same(reps[1]);
});
