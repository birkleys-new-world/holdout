// Suppressors, attachments, bigger magazines and the newer guns.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { ATTACH, TIERS, WEAPONS, weapon, type GunId } from '../src/sim/config.ts';
import { vmat } from '../src/view/geo.ts';
import { SHOTS } from '../src/view/gunsounds.ts';
import { HOLDS } from '../src/view/hold.ts';
import { gunModels } from '../src/view/models.ts';
import { NOTE } from '../src/view/pack.ts';
import { moveRound } from '../src/sim/upkeep.ts';
import { countOf, GUN_KG, feeds, fit, gunCap, handling, ITEMS, magCap, makeGun, makeItem, rareFinds, rollLoot, type Item } from '../src/sim/items.ts';
import { emptyInput, type Cmd, type PlayerInput } from '../src/sim/player.ts';
import { packGear, unpackGear, unpackInput } from '../src/net/protocol.ts';
import { Rng } from '../src/sim/rng.ts';
import { Sim } from '../src/sim/sim.ts';
import { cellAt } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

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

test('a suppressed shot is heard from far less away', () => {
  const heard = (quiet: boolean) => {
    const y = yard('carbine'); if (quiet) fit(y.g, makeItem('suppressor'));
    const z = spawnZombie(y.sim, 'walker', y.s.x, y.s.z - 24, false); z.yaw = Math.PI; z.wanderYaw = 99; z.wanderT = 99; const at = { ...y.sim.noiseAt };
    y.tap(0.3); assert.equal(y.shots(), 1); assert.equal(!!y.log.find(e => e.t === 'shot').quiet, quiet); void at;
    return z.alert > 0 || z.aware;
  };
  assert.equal(heard(false), true); assert.equal(heard(true), false);
});
test('a suppressor wears with every shot, gets louder near the end, then burns out', () => {
  const { p, g, tap, log, shots } = yard('rifle'); const it = makeItem('suppressor'); it.dura = 4; fit(g, it); p.inv.push(makeItem('r308', 20));
  assert.ok(handling(g).noise > ATTACH.suppressor.noise * 1.4); tap(1.4); assert.ok(g.can > 2 && g.can < 3); tap(1.4); tap(1.4);
  assert.equal(shots(), 3); assert.ok(!g.att.includes('suppressor')); assert.ok(log.some(e => e.t === 'msg' && /burned out/.test(e.text)));
  const y = yard('pistol'); fit(y.g, makeItem('suppressor')); y.sim.dev.ammo = true; for (let i = 0; i < 10; i++) y.tap(0.3); assert.equal(y.shots(), 10); assert.ok(y.g.can > 95 && y.g.can < 97, 'endless ammo does not save it');
});
test('attachments are fitted from the pack, come off again, and only go where they fit', () => {
  const { p, g, cmd, log } = yard('carbine'); p.guns[2] = makeGun('revolver');
  const sup = makeItem('suppressor'), dot = makeItem('reddot'), dot2 = makeItem('reddot'), grip = makeItem('foregrip'), grip2 = makeItem('foregrip'); sup.dura = 70; p.inv.push(sup, dot, dot2, grip, grip2);
  cmd({ c: 'use', uid: sup.uid }); assert.deepEqual(g.att, ['suppressor']); assert.equal(g.can, 70);
  cmd({ c: 'use', uid: dot.uid }); cmd({ c: 'use', uid: dot2.uid }); assert.ok(g.att.includes('reddot')); assert.deepEqual(p.guns[2]!.att, ['reddot'], 'the second goes on the revolver');
  cmd({ c: 'use', uid: grip.uid }); cmd({ c: 'use', uid: grip2.uid }); assert.equal(countOf(p.inv, 'foregrip'), 1); assert.ok(log.some(e => e.t === 'msg' && /already has/.test(e.text)));
  cmd({ c: 'strip', slot: 0, a: 'suppressor' }); assert.equal(p.inv.find(i => i.id === 'suppressor')!.dura, 70); assert.ok(!g.att.includes('suppressor'));
  const fresh = makeItem('suppressor'); p.inv.push(fresh); cmd({ c: 'use', uid: p.inv.find(i => i.id === 'suppressor' && i !== fresh)!.uid }); cmd({ c: 'use', uid: fresh.uid });
  assert.equal(g.can, 100); assert.equal(p.inv.find(i => i.id === 'suppressor')!.dura, 70, 'the worn one comes back');
});
test('a red dot tightens aimed fire and a foregrip tames recoil', () => {
  const spread = (dot: boolean) => { const y = yard('ak'); if (dot) fit(y.g, makeItem('reddot')); y.run(2, { ads: true }); return y.p.spread; };
  assert.ok(spread(true) < spread(false) * 0.85);
  const climb = (grip: boolean) => { const y = yard('ak'); if (grip) fit(y.g, makeItem('foregrip')); let m = 0; for (let i = 0; i < 60; i++) { y.run(1 / 60, { fire: true, ads: true }); m = Math.max(m, y.p.recoilPitch); } return m; };
  assert.ok(climb(true) < climb(false) * 0.75);
});
test('bigger magazines hold more, and come back out as themselves', () => {
  const { p, g, run } = yard('smg'); p.inv = [makeItem('smgMag'), makeItem('smgMagX')]; g.mag = 3;
  const reload = () => { run(1 / 60, { reload: true }); run(2.6); };
  reload(); assert.equal(g.big, true); assert.equal(g.mag, 50); assert.equal(gunCap(g), 50); assert.deepEqual(p.inv.map(i => [i.id, i.rounds]), [['smgMag', 30], ['smgMag', 3]]);
  g.mag = 20; reload(); assert.equal(g.big, false); assert.equal(g.mag, 30); assert.deepEqual(p.inv.find(i => i.id === 'smgMagX')!.rounds, 20);
});
test('the revolver and double barrel load straight into the chambers and fill up completely', () => {
  for (const [id, ammo, full] of [['revolver', 'r357', 6], ['dbl', 'shells', 2]] as const) {
    const { p, g, run, tap, shots, log } = yard(id); p.inv = [makeItem(ammo, 20)];
    for (let i = 0; i < full + 1; i++) tap(0.4); assert.equal(shots(), full, id); assert.equal(log.filter(e => e.t === 'casing').length, 0, 'spent cases stay in');
    run(1 / 60, { reload: true }); run(4); assert.equal(g.mag! + +g.chamber, full, id); assert.equal(countOf(p.inv, ammo), 20 - full); assert.equal(log.filter(e => e.t === 'casing').length, full);
  }
});
test('the machine gun settles down when you do', () => {
  const climb = (crouch: boolean) => { const y = yard('lmg'); y.run(0.6, { crouch }); let m = 0; for (let i = 0; i < 60; i++) { y.run(1 / 60, { fire: true, ads: true, crouch }); m += y.p.recoilPitch; } assert.ok(y.shots() > 8); return m; };
  assert.ok(climb(true) < climb(false) * 0.5);
});
test('every gun can be fed, and every attachment and magazine belongs to a gun', () => {
  for (const w of WEAPONS) { assert.ok(ITEMS[w.ammo], w.id); if (w.bigMag) { assert.ok(feeds(w, w.bigMag)); assert.equal(magCap(w.bigMag), w.big); } }
  for (const a of ['suppressor', 'reddot', 'foregrip', 'gunlight'] as const) assert.ok(WEAPONS.some(w => w.rails.includes(a)));
  for (const id in ITEMS) if ((ITEMS as any)[id].big) assert.ok(WEAPONS.some(w => w.bigMag === id), id);
});
test('the rarer guns and attachments turn up, the same way for the same seed', () => {
  const found: Record<string, number> = {}; const n = 600;
  for (let i = 0; i < n; i++) {
    const make = () => rareFinds(i * 977, 'gunlocker', rollLoot(new Rng(i), 'gunlocker')), l = make(), key = (x: Item[]) => JSON.stringify(x.map(q => [q.id, q.n, q.rounds, q.gun?.def.id, q.gun?.att]));
    assert.equal(key(l), key(make())); for (const q of l) { const k = q.gun ? q.gun.def.id : q.id; found[k] = (found[k] ?? 0) + 1; }
  }
  for (const k of ['dbl', 'ak', 'lmg', 'suppressor', 'reddot', 'foregrip', 'gunlight', 'akMag', 'lmgBox', 'r357']) assert.ok(found[k] > 0, k);
  assert.ok(found.suppressor / n < 0.15, 'suppressors stay rare'); assert.ok(found.lmg < found.ak);
});
test('what is on a gun survives the trip over the network, and orders are checked', () => {
  const { p, g } = yard('ak'); fit(g, makeItem('suppressor')); fit(g, makeItem('gunlight')); g.can = 43.21; g.big = true;
  const wire = JSON.parse(JSON.stringify(packGear(p))); p.guns = [null, null, null]; unpackGear(p, wire); const q = p.guns[0]!;
  assert.deepEqual([q.def.id, q.att, q.can, q.big], ['ak', ['suppressor', 'gunlight'], 43.21, true]);
  const cmds = (c: any) => unpackInput([1, 0, 0, 0, 0, 0, 0, -1, 0, [c]], false)!.cmds?.length ?? 0;
  assert.equal(cmds({ c: 'strip', slot: 0, a: 'reddot' }), 1); assert.equal(cmds({ c: 'strip', slot: 0, a: 'gun' }), 0); assert.equal(cmds({ c: 'strip', slot: 7, a: 'reddot' }), 0);
});
test('the dev buttons fit and strip the gun in hand', () => {
  const { p, g, cmd } = yard('carbine'), dev = (a: string) => cmd({ c: 'dev', op: 'fit', a });
  dev('all'); assert.equal(g.att.length, 4); assert.equal(g.mag, 60); assert.equal(countOf(p.inv, 'rifleMagX'), 2); dev('none'); assert.equal(g.att.length, 0); assert.equal(g.big, false);
  dev('reddot'); assert.deepEqual(g.att, ['reddot']); dev('reddot'); assert.deepEqual(g.att, []);
});

const NEW = ['sawn', 'mosin', 'obrez', 'svt', 'saiga9', 'saiga', 'auto12', 'aksu', 'ak12', 'rpk', 'svd', 'vss'] as const;
test('every gun has a model, a hold, ammunition, a weight, a sound and help text', () => {
  const models = gunModels(vmat());
  for (const w of WEAPONS) {
    assert.ok(models[w.id] && HOLDS[w.id], w.id); assert.ok(ITEMS[w.ammo] && NOTE[w.ammo], w.id); assert.ok(GUN_KG[w.id] > 0 && w.job && TIERS[w.tier], w.id);
    assert.deepEqual(Object.keys(models[w.id].att).sort(), [...w.rails].sort(), `${w.id}: a mount for each rail`);
    assert.equal(!!models[w.id].mag, w.feed === 'mag', `${w.id}: a magazine that comes out, only if it does`);
    assert.equal(!!HOLDS[w.id].butt, !w.side, `${w.id}: a side arm is held like a handgun`);
    if (w.rails.includes('suppressor')) assert.ok(ATTACH.suppressor.shots[w.id], `${w.id}: suppressor life`);
  }
  for (const id of NEW) assert.ok(SHOTS[id], id);
});
test('guns share their ammunition, with one new kind, four tiers of at least four, and few scopes', () => {
  const fed = (a: string) => WEAPONS.filter(w => w.ammo === a).map(w => w.id).sort();
  assert.deepEqual(fed('rifleMag'), ['ak12', 'aksu', 'carbine', 'rpk']); assert.deepEqual(fed('akMag'), ['ak', 'saiga']); assert.deepEqual(fed('smgMag'), ['saiga9', 'smg']);
  assert.deepEqual(fed('r308'), ['mosin', 'obrez', 'rifle', 'svd', 'svt']); assert.deepEqual(fed('shells'), ['auto12', 'dbl', 'sawn', 'shotgun']); assert.deepEqual(fed('valMag'), ['vss']);
  const old = ['rifleMag', 'akMag', 'smgMag', 'pistolMag', 'lmgBox', 'shells', 'r308', 'r357'];
  assert.deepEqual([...new Set(WEAPONS.map(w => w.ammo).filter(a => !old.includes(a)))], ['valMag']);
  for (const t of [1, 2, 3, 4]) assert.ok(WEAPONS.filter(w => w.tier === t).length >= 4, `tier ${t}`);
  assert.deepEqual(WEAPONS.filter(w => w.scope).map(w => w.id).sort(), ['rifle', 'svd', 'vss']);
});
test('each new gun fires itself dry, reloads and fires again', () => {
  for (const id of NEW) {
    const { p, g, run, tap, shots, log } = yard(id), w = g.def, full = w.capacity + 1, gap = (w.t.pump || 0) + 0.4;
    const dry = (n: number) => { for (let i = 0; i < n + 1; i++) { g.dirt = 0; tap(gap); } };
    dry(full); assert.equal(shots(), full, `${id} fired what it held`);
    if (w.feed === 'mag') p.inv = [makeItem(w.ammo)]; else p.inv = [makeItem(w.ammo, 20)];
    run(1 / 60, { reload: true }); run(12);
    const held = g.mag! + +g.chamber, want = w.feed === 'tube' && w.cyl ? w.capacity + 1 : w.capacity;
    assert.equal(held, want, `${id} reloaded`); if (w.feed === 'tube') assert.equal(countOf(p.inv, w.ammo), 20 - want, id);
    dry(want); assert.equal(shots(), full + want, `${id} fired again`);
    const out = log.filter(e => e.t === 'casing'); if (w.cyl) assert.equal(out.length, w.capacity + 1, `${id}: cases come out on opening`); else assert.ok(out.length && out.every(e => e.shell === (w.ammo === 'shells')), `${id} casings`);
  }
});
test('the VSS is quiet as it is built, and wears nothing out', () => {
  const y = yard('vss'); assert.ok(!y.g.def.rails.includes('suppressor')); y.tap(0.3); const e = y.log.find(e => e.t === 'shot'); assert.equal(e.quiet, true); assert.equal(y.g.can, 0); assert.ok(weapon('vss').noise < 20);
  assert.ok(!y.log.some(e => e.t === 'msg' && /suppressor/.test(e.text)));
});
test('repacking starts with the magazines the gun in hand takes, whichever gun they are named for', () => {
  const inv = [makeItem('pistolMag', 1, 4), makeItem('pistolMag', 1, 5), makeItem('rifleMag', 1, 4), makeItem('rifleMag', 1, 5)];
  assert.ok(moveRound(inv, 'ak12')); assert.deepEqual(inv.map(i => [i.id, i.rounds]), [['pistolMag', 4], ['pistolMag', 5], ['rifleMag', 3], ['rifleMag', 6]]);
});
