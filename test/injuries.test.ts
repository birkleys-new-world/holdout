// Injuries by body part: where hits land, what they do, and how they are treated.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { hold } from '../src/sim/carry.ts';
import { careFor, complaint, effects, INJURY, lightWound, treat, WOUNDS, worstBreak } from '../src/sim/injuries.ts';
import { countOf, makeGun, makeItem } from '../src/sim/items.ts';
import { emptyInput, type Cmd, type Player, type PlayerInput } from '../src/sim/player.ts';
import { Sim } from '../src/sim/sim.ts';
import { GROUPS } from '../src/sim/config.ts';
import { cellAt, cellX, cellZ } from '../src/sim/structures.ts';
import { spawnZombie } from '../src/sim/zombies.ts';

await RAPIER.init();

/** Open ground by day, alone or with a friend a step away. */
function yard(friend = false) {
  const sim = new Sim(4), p = sim.addPlayer(1), log: any[] = []; sim.phaseT = 1e6; let s = { x: 0, z: 0 };
  find: for (let z = -200; z < 200; z += 5) for (let x = -200; x < 200; x += 5) {
    let ok = !sim.indoors(x, z); for (let a = -14; a <= 14 && ok; a++) for (let b = -14; b <= 14 && ok; b++) ok = sim.nav.cost.at(cellAt(x + a, z + b)) === 1;
    if (ok) { s = { x, z }; break find; }
  }
  const q = friend ? sim.addPlayer(2) : p; if (friend) sim.teleport(q, s.x, s.z + 1.2);
  sim.teleport(p, s.x, s.z); for (const c of sim.stream.chunks.values()) c.pop = []; for (const z of [...sim.zombies]) sim.removeZombie(z);
  p.inv = []; p.pack = makeItem('pack3');
  const run = (secs: number, inp: Partial<PlayerInput> = {}) => { for (let i = 0; i < Math.round(secs * 60); i++) {
    const m = new Map([[1, { ...emptyInput(), ax: p.x, az: p.z + 8, ...inp, cmds: i ? undefined : inp.cmds }]]); if (friend) m.set(2, { ...emptyInput(), ax: q.x, az: q.z + 8 });
    sim.step(m); log.push(...sim.events.splice(0));
  } };
  run(0.3); return { sim, p, q, run, log, cmd: (...cmds: Cmd[]) => run(1 / 60, { cmds }), said: (r: RegExp) => log.some(e => e.t === 'msg' && r.test(e.text)) };
}

test('hits land on different parts, and crawlers go for the legs', () => {
  const { sim, p } = yard(), n: Record<string, number> = {};
  const hit = (where?: any) => { for (const w of WOUNDS) p[w] = 0; p.hp = 100; sim.hurtPlayer(p, 11, 0, 0, 1, where); return WOUNDS.filter(w => p[w] > 0); };
  for (let i = 0; i < 400; i++) { const w = hit(); assert.equal(w.length, 1); n[w[0]] = (n[w[0]] ?? 0) + 1; }
  assert.equal(Object.keys(n).length, 6); assert.ok(n.wBody > n.wHead && n.wArmL + n.wArmR > n.wLegL + n.wLegR);
  let legs = 0; for (let i = 0; i < 200; i++) if (hit('low')[0].startsWith('wLeg')) legs++; assert.ok(legs > 150);
  assert.deepEqual(hit('wHead'), ['wHead']);
  const g = yard(); const z = spawnZombie(g.sim, 'crawler', g.p.x, g.p.z + 0.9, false); z.yaw = Math.PI; z.aware = true; g.run(2.5); assert.ok(g.p.hp < 100 && WOUNDS.some(w => g.p[w] > 0));
});
test('one bite is a scratch that heals by itself; more of them hurt, then break the limb', () => {
  const { sim, p, run, said } = yard(); sim.hurtPlayer(p, 10, 0, 0, 0, 'wLegL'); assert.equal(effects(p).leg, 0); run(5); assert.ok(p.wLegL < 19);
  p.hp = 100; sim.hurtPlayer(p, 10, 0, 0, 0, 'wLegL'); assert.ok(effects(p).leg > 0 && !worstBreak(p)); assert.equal(complaint(p), 'Hurt left leg');
  const was = p.wLegL; run(5); assert.equal(p.wLegL, was, 'a hurt leg does not mend alone');
  p.hp = 100; sim.hurtPlayer(p, 15, 0, 0, 0, 'wLegL'); run(1 / 60); assert.equal(worstBreak(p), 'wLegL'); assert.ok(said(/left leg is broken/));
});
test('a bad leg slows you, and a broken one stops you sprinting, but never makes you stagger', () => {
  const pace = (leg: number, numb = 0) => { const y = yard(); y.p.wLegR = leg; y.p.numb = numb; y.p.guns = [null, null, null]; y.run(1.5, { mz: 1, sprint: true }); assert.equal(y.p.stumble + y.p.fallen, 0); return y.p.speed; };
  const fine = pace(0), hurt = pace(40), broken = pace(80), dulled = pace(80, 100);
  assert.ok(hurt < fine * 0.9 && hurt > 3.3, `${hurt}`); assert.ok(broken < 2.6 && broken > 1.6, `${broken}`); assert.ok(dulled > fine * 0.9);
  const y = yard(); y.p.wLegL = y.p.wLegR = 85; y.p.guns = [null, null, null]; y.run(1.5, { mz: 1 }); assert.ok(y.p.speed < broken * 0.7 && y.p.speed > 0.6, `${y.p.speed}`);
});
test('a bad arm shakes your aim and slows your hands', () => {
  const y = yard(), z = yard(); z.p.wArmR = 80; for (const { p, run } of [y, z]) { p.guns[2] = makeGun('pistol'); p.cur = 2; run(1.5, { ads: true }); }
  assert.ok(z.p.spread > y.p.spread + 0.08, `${z.p.spread}`);
  const kick = (o: typeof y) => { o.p.recoilPitch = 0; o.run(1 / 60, { ads: true, fire: true }); const k = o.p.recoilPitch; o.run(0.5, { ads: true }); return k; }; assert.ok(kick(z) > kick(y) * 2.2);
  z.p.numb = 100; z.run(0.5, { ads: true }); assert.ok(z.p.spread > y.p.spread + 0.04, 'painkillers do not mend it'); z.p.numb = 0;
  const time = (o: typeof y) => { const g = o.p.guns[2]!; g.mag = 3; o.p.inv = [makeItem('pistolMag')]; o.run(1 / 60, { reload: true }); let t = 0; while (o.p.reload && t < 6) { o.run(1 / 60); t += 1 / 60; } assert.equal(g.mag, 15); return t; };
  assert.ok(time(z) > time(y) * 1.3);
});
test('a hurt body tires you; a blow to the head clears with time', () => {
  const left = (body: number) => { const y = yard(); y.p.wBody = body; y.run(2, { mz: 1, sprint: true }); return y.p.stamina; };
  assert.ok(left(90) < left(0) - 10);
  const { p, run } = yard(); p.wHead = 70; assert.ok(effects(p).head > 0.5); run(35); assert.equal(effects(p).head, 0);
});
test('bandages for light wounds, splints for breaks, a medkit for everything', () => {
  const { p, run, said, cmd } = yard(), press = (t = 5) => { run(1 / 60, { bandage: true }); run(t); };
  p.wArmL = 45; p.wLegR = 80; press(0.1); assert.ok(said(/need a splint/)); assert.ok(!p.action); p.inv.push(makeItem('bandage', 3), makeItem('splint', 2)); press();
  assert.equal(p.wLegR, 0, 'the break comes first'); assert.equal(p.wArmL, 45); assert.equal(countOf(p.inv, 'splint'), 1); press(); assert.equal(p.wArmL, 0); assert.equal(countOf(p.inv, 'bandage'), 2);
  p.wLegL = 90; p.inv = [makeItem('bandage')]; press(0.1); assert.ok(said(/need a splint/)); assert.ok(!p.action); assert.equal(countOf(p.inv, 'bandage'), 1, 'not wasted');
  p.inv = [makeItem('medkit')]; p.wBody = 50; p.wHead = 60; p.bleed = 1; press(); assert.ok(WOUNDS.every(w => p[w] === 0) && !p.bleed);
  p.wLegL = 90; p.inv = [makeItem('plank', 1), makeItem('cloth', 2)]; cmd({ c: 'craft', id: 'splint' }); assert.equal(countOf(p.inv, 'splint'), 1); press(); assert.equal(p.wLegL, 0);
});
test('painkillers dull it all for a while, then it comes back', () => {
  const { p, run, cmd } = yard(); p.wLegL = 80; p.wArmL = 80; const before = effects(p).leg; p.inv = [makeItem('pills', 2)]; cmd({ c: 'use', uid: p.inv[0].uid }); run(1.2);
  assert.equal(countOf(p.inv, 'pills'), 1); assert.ok(p.numb > INJURY.numb - 2 && effects(p).leg < before * 0.2); assert.equal(worstBreak(p) !== null, true);
  cmd({ c: 'use', uid: p.inv[0].uid }); run(1.2); assert.equal(countOf(p.inv, 'pills'), 1, 'no doubling up'); p.numb = 0.05; run(0.2); assert.equal(effects(p).leg, before);
});
test('a friend can treat you, faster than you could yourself', () => {
  const { p, q, run, log } = yard(true); q.wArmL = 80; run(0.5, { use: true }); assert.equal(p.interact?.kind, undefined, 'nothing to treat with'); run(0.1);
  p.inv = [makeItem('splint'), makeItem('bandage', 2)]; let t = 0; while (q.wArmL > 0 && t < 6) { run(1 / 60, { use: true }); t += 1 / 60; }
  assert.ok(t < 3.2 * 0.75, `${t}`); assert.equal(countOf(p.inv, 'splint'), 0); assert.ok(log.some(e => e.t === 'msg' && e.p === 2 && /patched you up/.test(e.text)));
  run(0.1); q.bleed = 1; q.hp = 60; run(0.6, { use: true }); assert.equal(p.action?.kind, 'treat'); run(0.1); assert.equal(p.action, null, 'letting go stops it'); assert.ok(q.bleed > 0);
  run(2.2, { use: true }); assert.equal(q.bleed, 0); assert.ok(q.hp > 80);
});
test('being helped up leaves no broken bones; the dev buttons cycle and clear', () => {
  const { sim, p, q, run, cmd } = yard(true); q.wLegL = 95; sim.hurtPlayer(q, 500, 0, 0, 0); assert.ok(q.down > 0); run(4.6, { use: true }); assert.equal(q.down, 0); assert.ok(!worstBreak(q) && lightWound(q));
  const dev = (op: any, a?: string) => cmd({ c: 'dev', op, a }); p.wArmL = 0; dev('injure', 'wArmL'); assert.equal(p.wArmL, 45); dev('injure', 'wArmL'); assert.equal(worstBreak(p), 'wArmL'); dev('injure', 'wArmL'); assert.equal(p.wArmL, 0);
  dev('injure', 'wHead'); dev('injure', 'hp'); assert.equal(p.hp, 100); dev('heal'); assert.ok(WOUNDS.every(w => p[w] === 0)); dev('meds'); assert.ok(careFor(p.inv, p) === null && countOf(p.inv, 'pills') === 4);
  p.wLegL = 90; treat(p, 'bandage'); assert.equal(p.wLegL, 90);
});

const tapE = (y: ReturnType<typeof yard>) => { y.run(0.1, { use: true }); y.run(0.05); };
test('a friend with a broken leg can be helped along, faster than they could limp; both legs is a slow drag', () => {
  const go = (legs: number) => {
    const y = yard(true), { p, q, run } = y; q.wLegL = 85; if (legs > 1) q.wLegR = 85; tapE(y); assert.equal(p.carry, 2); assert.equal(q.carry, -1);
    run(1, { mz: 1, sprint: true }); const z0 = q.z; run(2, { mz: 1, sprint: true }); const v = (q.z - z0) / 2; assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1);
    run(0.5, { fire: true }); if (legs > 1) assert.ok(p.guns[2]!.mag === 15 && q.crouch === 1, 'hands full'); else assert.ok(p.guns[2]!.mag! < 15);
    run(0.1, { vault: true }); assert.equal(p.carry + q.carry, 0); return v;
  };
  const alone = (r: number) => { const { p, run } = yard(); p.wLegL = 85; p.wLegR = r; run(1.5, { mz: 1, sprint: true }); return p.speed; };
  const walk = go(1), drag = go(2); assert.ok(walk > alone(0) * 1.2, `${walk} ${alone(0)}`); assert.ok(drag > alone(85) * 1.15 && drag < walk * 0.65, `${drag} ${alone(85)}`);
});
test('holding on ends when it should, and the hurt one can ask for help too', () => {
  const y = yard(true), { sim, p, q, run } = y; tapE(y); assert.equal(p.carry, 0, 'nobody is hurt');
  p.wLegR = 85; tapE(y); assert.equal(q.carry, 1); assert.equal(p.carry, -2); assert.ok(p.spread > 0); run(1, { mz: 1 }); assert.ok(p.speed < 0.2, 'the helper leads');
  p.wLegR = 0; run(0.05); assert.equal(p.carry + q.carry, 0, 'splinted'); assert.equal(q.carry, 0);
  p.wLegR = 85; tapE(y); assert.equal(p.carry, -2); sim.hurtPlayer(q, 500, 0, 0, 0); run(0.05); assert.ok(q.down > 0 && !p.carry && !q.carry);
  q.down = 0; q.hp = 100; for (const w of WOUNDS) q[w] = 0; tapE(y); assert.equal(p.carry, -2); sim.teleport(q, p.x + 10, p.z); run(0.05); assert.equal(p.carry, 0);
});
test('a helped friend squeezes through a doorway behind you', () => {
  const y = yard(true), { sim, p, q, run } = y; q.wLegL = 85; tapE(y); assert.equal(p.carry, 2);
  // Walls either side of a gap one metre wide, straight ahead.
  for (const s of [-1, 1]) sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 1.2, 0.15).setTranslation(p.x + s * 2, 1.2, p.z + 3).setCollisionGroups(GROUPS.wall));
  const z0 = p.z; for (let i = 0; i < 4; i++) run(1, { mz: 1, ax: p.x, az: p.z + 20 }); assert.ok(p.z > z0 + 5); assert.equal(p.carry, 2, 'still holding on'); assert.ok(q.z > z0 + 4);
});
test('a helped friend is never left behind, round corners, through zombies and with no word from their browser', () => {
  for (const both of [0, 85]) {
    const sim = new Sim(4), h = sim.addPlayer(1), q = sim.addPlayer(2); sim.phaseT = 1e6; sim.dev.god = true; const d = sim.st.doors[0], s = sim.openNear(cellX(d.cells[0]), cellZ(d.cells[0])); sim.teleport(h, s.x, s.z); sim.teleport(q, s.x, s.z);
    q.wLegL = 85; q.wLegR = both; hold(sim, h, q); let worst = 0, dir = 0;
    for (let i = 0; i < 60 * 25; i++) {
      if (i % 50 === 0) dir += 0.9 + (i % 7) * 0.4; if (i % 200 === 0) spawnZombie(sim, 'walker', h.x + 1.5, h.z + 1, true);
      sim.step(new Map([[1, { ...emptyInput(), mx: Math.sin(dir), mz: Math.cos(dir), ax: h.x + Math.sin(dir) * 5, az: h.z + Math.cos(dir) * 5 }]])); sim.events.length = 0;
      worst = Math.max(worst, Math.hypot(h.x - q.x, h.z - q.z)); assert.equal(h.carry, 2, `let go after ${i / 60} s`);
    }
    assert.ok(worst < 2, `${worst}`);
  }
});
test('the test friend from the dev tools: hurt, helping, and gone again', () => {
  const { sim, p, run, cmd } = yard(), dev = (a: string) => { cmd({ c: 'dev', op: 'friend', a }); run(0.05); };
  dev('legs'); const q = sim.players.get(2)!; assert.ok(q.wLegL > 60 && q.wLegR > 60 && Math.hypot(q.x - p.x, q.z - p.z) < 1.9);
  dev('helper'); assert.equal(q.carry, 1); assert.ok(worstBreak(p)); const z0 = p.z; run(2, { mz: 1 }); assert.ok(p.z > z0 + 3.5, 'they walk where you steer');
  dev('none'); assert.equal(sim.players.size, 1); assert.equal(p.carry, 0); run(0.2);
  dev('leg'); sim.hurtPlayer(p, 900, 0, 0, 0); assert.ok(sim.over, 'a stand-in does not save you');
});
