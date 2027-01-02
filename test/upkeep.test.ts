// Looking after guns: dirt, jams, cleaning, and repacking magazines.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import type { GunId } from '../src/sim/config.ts';
import { countOf, makeGun, makeItem, rareFinds, rollLoot } from '../src/sim/items.ts';
import { emptyInput, pickUp, type Cmd, type PlayerInput } from '../src/sim/player.ts';
import { packGear, packItem, unpackGear, unpackItem } from '../src/net/protocol.ts';
import { gunItem } from '../src/sim/items.ts';
import { Rng } from '../src/sim/rng.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { WEAPONS } from '../src/sim/config.ts';
import { canJam, foul, JAM, jamChance, nextRound, UPKEEP } from '../src/sim/upkeep.ts';

await RAPIER.init();

/** Open ground by day with nothing else about. */
function yard(gun: GunId) {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = []; sim.phaseT = 1e6; sim.dev.god = true; let s = { x: 0, z: 0 };
  find: for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -14; a <= 14 && ok; a++) for (let b = -14; b <= 14 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { s = { x, z }; break find; }
  }
  sim.teleport(p, s.x, s.z); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  const g = makeGun(gun); p.guns = [null, null, null]; p.cur = g.def.side ? 2 : 0; p.guns[p.cur] = g; p.inv = []; p.pack = makeItem('pack3');
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) { sim.step(new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp, cmds: i ? undefined : inp.cmds }]])); log.push(...sim.events.splice(0)); } };
  const cmd = (...cmds: Cmd[]) => run(1 / 60, { cmds }), tap = (gap = 0.6) => { run(1 / 60, { fire: true, ads: true }); run(gap, { ads: true }); };
  const shots = () => log.filter(e => e.t === 'shot').length;
  run(0.5); return { sim, p, g, s, run, cmd, tap, log, shots };
}

test('guns get dirty as they fire, and only a neglected one jams often', () => {
  const count = (id: GunId, dirt: number, quiet = false) => { const g = makeGun(id), r = new Rng(3); let n = 0; for (let i = 0; i < 20000; i++) { g.dirt = dirt; g.mag = 5; g.chamber = true; g.jam = 0; foul(g, quiet, r); if (g.jam) n++; } return n / 20000; };
  assert.ok(count('carbine', 0) < 0.001); assert.ok(count('carbine', 50) < 0.008); const worst = count('carbine', 100); assert.ok(worst > 0.028 && worst < 0.043, `${worst}`);
  assert.equal(count('revolver', 100) + count('dbl', 100), 0);
  const life = (id: GunId, quiet = false) => { const g = makeGun(id), r = new Rng(1); let n = 0; while (g.dirt < 100) { foul(g, quiet, r); n++; } return n; };
  assert.ok(Math.abs(life('pistol') - UPKEEP.shots.pistol!) < 10); assert.ok(life('ak') > life('carbine') * 1.8, 'the AK shrugs it off'); assert.ok(life('pistol', true) < life('pistol') * 0.7);
  assert.ok(jamChance(makeGun('pistol')) < 0.001);
});
test('a jammed gun will not fire until R clears it; a dud is only found by pulling the trigger', () => {
  const { p, g, run, cmd, tap, shots, log } = yard('carbine'), said = (r: RegExp) => log.some(e => e.t === 'msg' && r.test(e.text)), jam = (a: string) => cmd({ c: 'dev', op: 'jam', a });
  jam('stuck'); tap(); assert.equal(shots(), 0); assert.ok(said(/Jammed/)); let have = g.mag! + 1; run(1 / 60, { reload: true }); run(0.4); assert.equal(g.jam, JAM.stuck, 'takes a moment'); run(0.6); assert.equal(g.jam, 0); assert.equal(g.mag! + +g.chamber, have); tap(); assert.equal(shots(), 1);
  jam('dud'); assert.ok(!said(/Misfire/)); tap(); assert.equal(shots(), 1); assert.ok(said(/Misfire/)); have = g.mag! + 1; run(1 / 60, { reload: true }); run(1); assert.equal(g.jam, 0); assert.equal(g.mag! + +g.chamber, have - 1, 'the bad round is thrown out'); tap(); assert.equal(shots(), 2);
  jam('double'); run(1 / 60, { reload: true }); run(1); assert.equal(g.jam, JAM.double, 'slower'); run(1.7); assert.equal(g.jam, 0); tap(); assert.equal(shots(), 3);
  jam('stuck'); run(1 / 60, { reload: true }); run(0.3); run(0.3, { sprint: true, mz: 1 }); assert.equal(g.jam, JAM.stuck, 'running off stops it');
});
test('firing a filthy gun really does jam it, and you can switch to another', () => {
  const { p, g, run, cmd, log } = yard('smg'); p.guns[2] = makeGun('pistol'); g.dirt = 100; let n = 0; while (!g.jam && n++ < 600) { g.mag = 20; run(1 / 60, { fire: true, ads: true }); }
  assert.ok(g.jam, 'jammed'); run(1 / 60, { slot: 2 }); run(0.8); const before = log.filter(e => e.t === 'shot').length; run(1 / 60, { fire: true }); run(0.3); assert.equal(log.filter(e => e.t === 'shot').length, before + 1);
});
test('cleaning takes cloth and time, standing still', () => {
  const { p, g, run, cmd, log } = yard('ak'), said = (r: RegExp) => log.some(e => e.t === 'msg' && r.test(e.text)); g.dirt = 80; cmd({ c: 'clean', slot: 0 }); assert.ok(said(/need cloth/)); assert.ok(!p.action);
  p.inv.push(makeItem('cloth', 3)); cmd({ c: 'clean', slot: 0 }); run(2); run(0.2, { mz: 1 }); assert.equal(p.action, null); assert.equal(g.dirt, 80); assert.equal(countOf(p.inv, 'cloth'), 3, 'not wasted');
  run(0.5); cmd({ c: 'clean', slot: 0 }); run(UPKEEP.clean + 0.1); assert.equal(g.dirt, 0); assert.equal(countOf(p.inv, 'cloth'), 2); p.guns[2] = makeGun('revolver'); cmd({ c: 'clean', slot: 2 }); assert.ok(said(/nothing in it can jam/));
});
test('half-empty magazines are combined round by round, and nothing is lost if you stop', () => {
  const { p, run, cmd, log } = yard('carbine'), all = (id: string) => p.inv.filter(i => i.id === id).map(i => i.rounds!).sort((a, b) => b - a), sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  p.inv = [makeItem('pistolMag', 1, 7), makeItem('pistolMag', 1, 6), makeItem('rifleMag', 1, 20), makeItem('rifleMag', 1, 12), makeItem('rifleMag', 1, 9), makeItem('rifleMag')];
  cmd({ c: 'repack' }); run(1); assert.equal(sum(all('rifleMag')), 71); assert.deepEqual(all('pistolMag'), [7, 6], 'the gun in hand first'); assert.equal(all('rifleMag')[1], 23); run(0.1, { fire: true }); assert.equal(p.action, null, 'the trigger stops it');
  run(1); cmd({ c: 'repack' }); run(12); assert.deepEqual(all('rifleMag'), [30, 30, 11]); assert.deepEqual(all('pistolMag'), [13]); assert.equal(p.action, null); assert.equal(nextRound(p.inv), null); assert.ok(log.some(e => e.t === 'msg' && /repacked/.test(e.text)));
  cmd({ c: 'repack' }); assert.equal(p.action, null); p.inv = [makeItem('rifleMag', 1, 10), makeItem('rifleMagX', 1, 30)]; cmd({ c: 'repack' }); run(3.5); assert.deepEqual(p.inv.map(i => [i.id, i.rounds]), [['rifleMagX', 40]]);
});
test('found guns are dirty, a new one is clean, and it all goes over the network', () => {
  const dirt: number[] = []; for (let s = 1; s < 60; s++) for (const i of rareFinds(s, 'gunlocker', rollLoot(new Rng(s), 'gunlocker'))) if (i.gun) dirt.push(i.gun.dirt);
  assert.ok(dirt.length > 20 && Math.min(...dirt) >= 10 && Math.max(...dirt) <= 65); assert.equal(makeGun('pistol').dirt, 0);
  const g = makeGun('ak'); g.dirt = 43.21; g.jam = JAM.double; const q = unpackItem(JSON.parse(JSON.stringify(packItem(gunItem(g))))).gun!; assert.deepEqual([q.dirt, q.jam], [43.21, JAM.double]);
});
test('reloading loads upgraded magazines first, and holding R loads whichever holds the most', () => {
  const { p, g, run } = yard('carbine'), big = (n: number) => makeItem('rifleMagX', 1, n), tap = () => { run(1 / 60, { reload: true }); run(3); }, hold = () => { run(0.6, { reload: true }); run(3); };
  p.inv = [makeItem('rifleMag'), big(60)]; g.mag = 60; g.big = true; tap(); assert.deepEqual([g.big, g.mag], [true, 60], 'a full upgraded one stays in');
  p.inv = [makeItem('rifleMag'), big(31)]; g.mag = 5; g.big = false; tap(); assert.deepEqual([g.big, g.mag], [true, 31]);
  p.inv = [makeItem('rifleMag'), big(30)]; g.mag = 5; g.big = false; tap(); assert.deepEqual([g.big, g.mag], [true, 30], 'half full still goes first');
  p.inv = [makeItem('rifleMag')]; g.mag = 4; g.big = true; tap(); assert.deepEqual([g.big, g.mag], [false, 30], 'the nearly empty one just taken out does not go back in');
  p.inv = [makeItem('rifleMag', 1, 12), big(50), makeItem('rifleMag')]; g.mag = 30; g.big = false; g.chamber = true; tap(); assert.equal(g.big, false, 'full'); hold(); assert.deepEqual([g.big, g.mag], [true, 50]); assert.equal(p.inv.filter(i => i.rounds === 30).length, 2);
  p.inv = [makeItem('rifleMag', 1, 12)]; hold(); assert.equal(g.mag, 50, 'nothing better, nothing done');
  p.inv = [big(35), makeItem('rifleMag')]; g.mag = 0; g.big = false; g.chamber = false; hold(); assert.deepEqual([g.big, g.mag, g.chamber], [true, 34, true]);
});
test('the melee weapon has its own slot: it is worn, swapped, taken off and goes over the network', () => {
  const { sim, p, cmd } = yard('pistol'); assert.equal(p.melee?.id, 'knife'); p.inv = [makeItem('axe')]; const axe = p.inv[0];
  cmd({ c: 'use', uid: axe.uid }); assert.equal(p.melee!.id, 'axe'); assert.deepEqual(p.inv.map(i => i.id), ['knife']);
  const q = JSON.parse(JSON.stringify(packGear(p))); cmd({ c: 'takeOff', what: 'melee' }); assert.equal(p.melee, null); assert.equal(p.inv.length, 2); unpackGear(p, q); assert.equal(p.melee!.id, 'axe');
  p.melee = null; pickUp(sim, p, makeItem('bat')); assert.equal(p.melee!.id, 'bat'); pickUp(sim, p, makeItem('machete')); assert.equal(p.melee!.id, 'bat'); assert.equal(countOf(p.inv, 'machete'), 1);
});

test('unlimited stamina: sprinting and shoving never tire you, and it switches off again', () => {
  const { p, run, cmd, sim } = yard('pistol'), dash = { sprint: true, mz: 1 };
  run(4, dash); assert.ok(p.stamina < 80, `tired after a sprint: ${p.stamina}`);
  cmd({ c: 'dev', op: 'stamina' }); assert.ok(sim.dev.stamina); run(4, dash); assert.equal(p.stamina, 100); assert.ok(!p.winded);
  run(1 / 60, { shove: true }); run(1 / 30); assert.equal(p.stamina, 100);
  cmd({ c: 'dev', op: 'stamina' }); run(4, dash); assert.ok(p.stamina < 80);
});

test('crude guns jam more than service ones, by each gun\'s fault, and the revolver and break-open guns never', () => {
  const at = (id: GunId) => { const g = makeGun(id); g.dirt = 80; return jamChance(g); };
  for (const crude of ['mosin', 'obrez'] as const) for (const good of ['pistol', 'smg', 'ak', 'aksu', 'ak12', 'carbine'] as const) assert.ok(at(crude) > at(good) * 1.5, `${crude} v ${good}`);
  assert.ok(at('ak12') < at('aksu'), 'fault counts'); for (const id of ['sawn', 'dbl', 'revolver'] as const) assert.ok(!canJam(makeGun(id)) && at(id) === 0, id);
  for (const w of WEAPONS) assert.equal(canJam(makeGun(w.id)), !w.cyl, w.id);
});
