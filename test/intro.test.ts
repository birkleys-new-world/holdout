// Co-op intro: the room starts a fresh world with the intro, and only ends it once every player watching pressed Enter.
import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';
import { Room, type Link } from '../src/net/room.ts';

type Skip = Extract<ToClient, { t: 'skip' }>;
test('the intro skips for everyone only when all players pressed Enter', async () => {
  await RAPIER.init();
  const room = new Room('code', 'key'), logs: ToClient[][] = [];
  const seats = [0, 1, 2].map(i => {
    const log: ToClient[] = []; logs.push(log);
    const link = { close() {}, backlog: () => 0, send: (d: unknown) => { if (typeof d === 'string') log.push(JSON.parse(d)); } } as unknown as Link;
    return room.join(link, { t: 'hello', v: PROTOCOL, code: 'code', host: i === 0 ? 'key' : undefined, token: `token-${i}-abcdef`, name: `p${i}` })!;
  });
  room.message(seats[1], { t: 'start', seed: 5 }); // not the host: ignored
  assert.equal(room.sim, null);
  room.message(seats[0], { t: 'start', seed: 5 });
  assert.ok(logs.every(l => l.some(m => m.t === 'start' && m.fresh)), 'everyone is told to play the intro');
  const last = (l: ToClient[]) => l.filter((m): m is Skip => m.t === 'skip').at(-1);
  room.message(seats[0], { t: 'skip' }); room.message(seats[0], { t: 'skip' }); room.message(seats[1], { t: 'skip' });
  assert.deepEqual(last(logs[2]), { t: 'skip', n: 2, of: 3, go: false }, 'a repeated Enter counts once');
  assert.equal(room.live, false, 'the world waits while everyone watches');
  room.message(seats[2], { t: 'skip' });
  assert.ok(logs.every(l => last(l)?.go), 'the third Enter ends it for all');
  // A late joiner goes straight in, without the intro.
  const log: ToClient[] = [];
  room.join({ close() {}, backlog: () => 0, send: (d: unknown) => { if (typeof d === 'string') log.push(JSON.parse(d)); } } as unknown as Link, { t: 'hello', v: PROTOCOL, code: 'code', token: 'token-late-abcdef', name: 'late' });
  assert.ok(log.some(m => m.t === 'start' && !m.fresh));
});

test('players already in the game do not hold up a skip', async () => {
  await RAPIER.init();
  const room = new Room('code', 'key');
  const link = () => ({ close() {}, backlog: () => 0, send() {} }) as unknown as Link;
  const a = room.join(link(), { t: 'hello', v: PROTOCOL, code: 'code', host: 'key', token: 'token-a-abcdef', name: 'a' })!;
  const b = room.join(link(), { t: 'hello', v: PROTOCOL, code: 'code', token: 'token-b-abcdef', name: 'b' })!;
  room.message(a, { t: 'start', seed: 7 });
  room.message(a, { t: 'ready' }); // a's intro ran out
  let told: ToClient | undefined; b.link = { close() {}, backlog: () => 0, send: (d: unknown) => { if (typeof d === 'string') told = JSON.parse(d); } } as unknown as Link;
  room.message(b, { t: 'skip' });
  assert.deepEqual(told, { t: 'skip', n: 1, of: 1, go: true });
});
