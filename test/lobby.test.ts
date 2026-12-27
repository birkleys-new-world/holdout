// Camp lobby: the gear catalog, every item building as geometry, and ready-up starting the game through a real Room.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { CAMO, camoOf, DEFAULT_LOOK, PRESETS, PRIMARY, sanitizeLook, SLOTS, TAGS } from '../src/sim/cosmetics.ts';
import { outfit, type Gear } from '../src/view/people.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';
import { Room } from '../src/net/room.ts';

await RAPIER.init();

test('catalog: unique ids, known tags, every nation has gear in the main slots, kits are valid', () => {
  for (const s of SLOTS) {
    const ids = s.items.map(i => i.id); assert.equal(new Set(ids).size, ids.length, s.id);
    for (const i of s.items) { assert.ok(TAGS.includes(i.tag), `${s.id}/${i.id}`); if (i.camo) assert.ok(camoOf(i.camo), `${s.id}/${i.id} camo ${i.camo}`); }
  }
  for (const slot of ['head', 'face', 'top', 'vest', 'pack']) for (const t of ['USSR', 'RU', 'US', 'UK'] as const) assert.ok(SLOTS.find(s => s.id === slot)!.items.some(i => i.tag === t), `${slot} has ${t}`);
  assert.equal(new Set(CAMO.map(c => c.id)).size, CAMO.length);
  for (const p of PRESETS) assert.deepEqual(sanitizeLook({ ...DEFAULT_LOOK, ...p.look }), { ...DEFAULT_LOOK, ...p.look }, p.id);
  const n = SLOTS.reduce((a, s) => a + s.items.length, 0); assert.ok(n > 150, `${n} items`);
});

test('sanitizeLook keeps known ids and drops the rest', () => {
  assert.deepEqual(sanitizeLook({ head: 'altyn', face: '<img>', vest: 42, primary: 'rpg', extra: 'x' }), { ...DEFAULT_LOOK, head: 'altyn' });
  assert.deepEqual(sanitizeLook('nope'), DEFAULT_LOOK);
  assert.equal(sanitizeLook({ primary: 'shotgun' }).primary, 'shotgun');
  assert.ok(PRIMARY.every(p => sanitizeLook({ primary: p.id }).primary === p.id));
});

test('armour and packs found in the game change the outline of every outfit', () => {
  const size = (look: Record<string, string>, gear?: Gear) => { let front = 0, back = 0; for (const { geo } of outfit(look, gear)) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (!Number.isFinite(y + z)) assert.fail('bad vertex'); if (y > 1.1 && y < 1.42 && Math.abs(p.getX(i)) < 0.15) { front = Math.max(front, z); back = Math.max(back, -z); } } geo.dispose(); } return { front, back }; };
  for (const v of SLOTS.find(s => s.id === 'vest')!.items) {
    const look = { ...DEFAULT_LOOK, vest: v.id }, bare = size(look, { vest: null, pack: null }), plates = size(look, { vest: 'vest2', pack: null }), stab = size(look, { vest: 'vest1', pack: null }), packs = ['pack1', 'pack2', 'pack3'].map(pack => size(look, { vest: null, pack }).back);
    assert.ok(plates.front > bare.front, `${v.id}: ${plates.front} ${bare.front}`); assert.ok(plates.front > stab.front, v.id); assert.ok(packs[0] > bare.back + 0.05 && packs[1] > packs[0] && packs[2] > packs[1], `${v.id}: ${bare.back} ${packs}`);
  }
});

test('room: looks travel to everyone, all ready counts down and starts, un-ready cancels', () => {
  const room = new Room('code', 'key');
  const join = (name: string, host: boolean, look: unknown) => {
    const log: ToClient[] = [];
    const seat = room.join({ send: d => { if (typeof d === 'string') log.push(JSON.parse(d)); }, close() {}, backlog: () => 0 }, { t: 'hello', v: PROTOCOL, code: 'code', host: host ? 'key' : undefined, token: name + '-token', name, look })!;
    return { seat, log, lobby: () => log.filter(m => m.t === 'lobby').at(-1) as Extract<ToClient, { t: 'lobby' }> };
  };
  const a = join('Ann', true, { head: 'ushanka', vest: 'bogus' }), b = join('Bob', false, undefined);
  const annSeen = () => b.lobby().seats.find(s => s.id === a.seat.id)!;
  assert.equal(annSeen().look.head, 'ushanka'); assert.equal(annSeen().look.vest, DEFAULT_LOOK.vest);
  room.message(a.seat, { t: 'look', look: { ...DEFAULT_LOOK, top: 'ttsko' } }); assert.equal(annSeen().look.top, 'ttsko');
  room.message(a.seat, { t: 'rdy', on: true, seed: 4242 });
  for (let i = 0; i < 400; i++) room.tick();
  assert.equal(room.sim, null, 'one of two ready: no start'); assert.equal(annSeen().rdy, true);
  room.message(b.seat, { t: 'rdy', on: true }); room.tick(); assert.ok(b.lobby().go > 0, 'countdown');
  room.message(b.seat, { t: 'rdy', on: false }); room.tick(); assert.equal(b.lobby().go, 0, 'cancelled');
  room.message(b.seat, { t: 'rdy', on: true });
  for (let i = 0; i < 200 && !room.sim; i++) room.tick();
  assert.ok(room.sim, 'started');
  for (const p of [a, b]) { const s = p.log.find(m => m.t === 'start') as Extract<ToClient, { t: 'start' }>; assert.equal(s.seed, 4242); }
  assert.ok(b.lobby().seats.every(s => !s.rdy));
  room.message(a.seat, { t: 'rdy', on: true }); assert.equal(b.lobby().seats.find(s => s.id === a.seat.id)!.rdy, false, 'ready is lobby-only');
});
