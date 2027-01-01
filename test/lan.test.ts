// Same-wifi play, with fake sockets throughout: nothing here listens or sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { addresses, broadcastOf, encodeAnswer, FIND_PORT, Finder, findReply, isLocal, isPrivate, Lan, mayList, MDNS_GROUP, mdnsReply, parseQuery, type Game, type Interfaces } from '../server/lan.ts';
import { PROTOCOL, type ToClient } from '../src/net/protocol.ts';
import { Room } from '../src/net/room.ts';
import { rows } from '../src/net/lan.ts';

const nic = (address: string, netmask = '255.255.255.0', mac = '3c:52:82:00:00:01', internal = false) => ({ address, netmask, mac, internal, family: 'IPv4' as const, cidr: null });
const IFS: Interfaces = {
  'vEthernet (WSL)': [nic('172.29.0.1', '255.255.240.0')], 'Ethernet 2': [nic('192.168.56.1', '255.255.255.0', '0a:00:27:00:00:05')],
  'Wi-Fi': [nic('192.168.1.20'), { ...nic('192.168.1.20'), family: 'IPv6' as any, address: 'fe80::1' }], Loopback: [nic('127.0.0.1', '255.0.0.0', '00:00:00:00:00:00', true)],
  Tailscale: [nic('100.101.1.2')], Public: [nic('8.8.8.8')], Lan: [nic('10.0.0.5', '255.0.0.0')],
};
const NETS = addresses(IFS);

test('private addresses, and real adapters ranked before virtual ones', () => {
  for (const ip of ['10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.0.1', '::ffff:192.168.1.9']) assert.ok(isPrivate(ip), ip);
  for (const ip of ['172.15.0.1', '172.32.0.1', '192.169.0.1', '11.0.0.1', '127.0.0.1', '8.8.8.8', '100.64.0.1', '169.254.1.1', '300.168.1.1', '10.0.0', 'fe80::1', '', undefined]) assert.ok(!isPrivate(ip), String(ip));
  assert.ok(isLocal('127.0.0.1') && isLocal('::1') && isLocal('::ffff:127.0.0.1') && !isLocal('1.2.3.4'));
  assert.deepEqual(NETS.map(n => [n.ip, n.virtual]), [['192.168.1.20', false], ['10.0.0.5', false], ['192.168.56.1', true], ['172.29.0.1', true]]);
  assert.equal(broadcastOf(NETS[0]), '192.168.1.255'); assert.equal(broadcastOf(NETS[1]), '10.255.255.255');
});

// --- mDNS ---
const head = (qd: number, flags = 0, id = 0) => { const b = Buffer.alloc(12); b.writeUInt16BE(id, 0); b.writeUInt16BE(flags, 2); b.writeUInt16BE(qd, 4); return b; };
const dns = (name: string) => Buffer.concat([...name.split('.').map(l => Buffer.from([l.length, ...Buffer.from(l)])), Buffer.from([0])]);
const q = (type = 1, cls = 1) => Buffer.from([0, type, cls >> 8, cls & 255]);
const query = (name = 'holdout.local', type = 1, cls = 1, id = 0) => Buffer.concat([head(1, 0, id), dns(name), q(type, cls)]);
const peer = { address: '192.168.1.77', port: 5353 };

test('mDNS: answers A questions with the address on the asker\'s subnet', () => {
  assert.deepEqual(parseQuery(query('Holdout.LOCAL', 1, 0x8001))!.questions, [{ name: 'holdout.local', type: 1, unicast: true }]);
  const r = mdnsReply(query(), peer, NETS)!;
  assert.deepEqual([r.address, r.port, r.via], [MDNS_GROUP, 5353, '192.168.1.20']);
  const a = r.data; assert.equal(a.readUInt16BE(2), 0x8400); assert.equal(a.readUInt16BE(4), 0); assert.equal(a.readUInt16BE(6), 1);
  assert.deepEqual([...a.subarray(-4)], [192, 168, 1, 20]); assert.equal(a.readUInt16BE(a.length - 12), 0x8001, 'cache flush'); assert.equal(a.readUInt32BE(a.length - 10), 10);
  assert.deepEqual([...mdnsReply(query(), { address: '10.9.9.9', port: 5353 }, NETS)!.data.subarray(-4)], [10, 0, 0, 5]);
  const direct = mdnsReply(query('holdout.local', 1, 0x8001), peer, NETS)!; assert.deepEqual([direct.address, direct.port], ['192.168.1.77', 5353]);
  const old = mdnsReply(query('holdout.local', 1, 1, 4242), { address: '192.168.1.77', port: 50000 }, NETS)!; // a plain DNS asker
  assert.deepEqual([old.address, old.port, old.data.readUInt16BE(0), old.data.readUInt16BE(4)], ['192.168.1.77', 50000, 4242, 1]);
  assert.equal(encodeAnswer('192.168.1.20', 0).readUInt32BE(encodeAnswer('192.168.1.20', 0).length - 10), 0, 'goodbye');
  assert.equal(mdnsReply(query('printer.local'), peer, NETS), null);
  assert.equal(mdnsReply(query('holdout.local', 28), peer, NETS), null, 'AAAA');
  assert.equal(mdnsReply(query(), { address: '8.8.8.8', port: 5353 }, NETS), null);
  assert.equal(mdnsReply(query(), { address: '192.168.9.9', port: 5353 }, NETS), null, 'not on a subnet of ours');
  assert.equal(mdnsReply(r.data, peer, NETS), null, 'an answer is not a question');
});

test('mDNS: malformed packets and pointer loops give null, never an error', () => {
  const two = Buffer.concat([head(2), dns('holdout.local'), q(), Buffer.from([0xc0, 12]), q()]);
  assert.equal(parseQuery(two)!.questions[1].name, 'holdout.local', 'a proper backwards pointer');
  const bad = [
    Buffer.alloc(0), Buffer.alloc(11), head(1), head(60000),
    Buffer.concat([head(1), Buffer.from([0xc0, 12]), q()]), // points at itself
    Buffer.concat([head(1), Buffer.from([0xc0, 14, 0xc0, 12]), q()]), // two that point at each other
    Buffer.concat([head(1), Buffer.from([1, 97, 0xc0, 12]), q()]), // a loop with a label in it
    Buffer.concat([head(1), Buffer.from([0xc0, 200]), q()]), Buffer.concat([head(1), Buffer.from([0xc0])]),
    Buffer.concat([head(1), Buffer.from([63, 97])]), Buffer.concat([head(1), Buffer.from([0x40, 0]), q()]),
    Buffer.concat([head(1), dns('holdout.local')]), // cut before type and class
    Buffer.concat([head(1), ...Array.from({ length: 200 }, () => Buffer.from([1, 97])), Buffer.from([0]), q()]), // endless name
  ];
  for (const b of bad) assert.equal(parseQuery(b), null, b.toString('hex').slice(0, 60));
  let seed = 7; const rnd = () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) & 255;
  for (let i = 0; i < 4000; i++) { const b = Buffer.from(Array.from({ length: rnd() % 60 }, rnd)); if (b.length > 5) b.writeUInt16BE(0, 2), b.writeUInt16BE(1 + rnd() % 4, 4); assert.doesNotThrow(() => mdnsReply(b, peer, NETS)); }
});

// --- discovery ---
const GAME: Game = { name: 'Ann', port: 5200, code: 'abc_123', players: 1, max: 4, playing: false, protocol: PROTOCOL };
const HOST = { address: '192.168.1.20' };

test('discovery: query and reply, with every field checked', () => {
  let t = 0; const asker = new Finder('asker0000', () => t), ask = asker.query();
  const reply = findReply(ask, peer, NETS, GAME, 'host00000')!; assert.ok(reply);
  assert.equal(findReply(ask, { address: '8.8.8.8' }, NETS, GAME, 'h'), null); assert.equal(findReply(ask, { address: '192.168.7.7' }, NETS, GAME, 'h'), null);
  for (const junk of ['', 'x', 'null', '[]', '{"holdout":"find","v":2,"id":"aaaaaaaaaa"}', '{"holdout":"find","v":1,"id":5}', JSON.stringify({ holdout: 'find', v: 1, id: 'a'.repeat(900) })]) assert.equal(findReply(Buffer.from(junk), peer, NETS, GAME, 'h'), null, junk.slice(0, 40));
  const msg = JSON.parse(String(reply)), send = (over: object, from = HOST) => { asker.receive(Buffer.from(JSON.stringify({ ...msg, ...over })), from); return asker.list(); };
  for (const over of [{ id: 'notasked00' }, { me: 'asker0000' }, { me: 5 }, { code: 'a b' }, { code: '"><x' }, { port: 0 }, { port: 70000 }, { port: '5200' }, { players: 5 }, { players: -1 }, { max: 9 }, { playing: 'no' }, { protocol: 1.5 }, { name: 7 }, { name: 'n'.repeat(70) }, { holdout: 'find' }, { pad: 'p'.repeat(700) }])
    assert.deepEqual(send(over), [], JSON.stringify(over).slice(0, 40));
  assert.deepEqual(send({}, { address: '8.8.8.8' }), []);
  assert.deepEqual(send({ name: '<b>Ann</b>', ip: '1.2.3.4', address: '1.2.3.4' }), [{ name: 'bAnnb', ip: '192.168.1.20', port: 5200, code: 'abc_123', players: 1, max: 4, playing: false, protocol: PROTOCOL }]);
  assert.equal(send({ players: 2 }, { address: '10.0.0.5' }).length, 1, 'the same server on a second adapter');
  for (let i = 0; i < 40; i++) send({ me: `other${1000 + i}` });
  assert.equal(asker.list().length, 16, 'capped');
  t = 9000; assert.deepEqual(asker.list(), [], 'expired');
});

// --- /lan.json ---
const req = (over: { remote?: string; headers?: Record<string, string>; url?: string; method?: string } = {}) => ({ url: over.url ?? '/lan.json', method: over.method ?? 'GET', headers: { host: 'localhost:5200', ...over.headers }, socket: { remoteAddress: over.remote ?? '127.0.0.1' } }) as any;
const res = () => { const r = { code: 0, headers: {} as Record<string, string>, body: '', writeHead(c: number, h: Record<string, string> = {}) { r.code = c; r.headers = h; return r; }, end(b = '') { r.body = b; return r; } }; return r as typeof r & any; };

test('lan.json: direct local and private visitors only', () => {
  for (const host of ['localhost:5200', '127.0.0.1:5200', 'holdout.local:5200', 'HOLDOUT.local', '192.168.1.20:5200', '10.0.0.5']) assert.ok(mayList(req({ headers: { host } }), NETS), host);
  assert.ok(mayList(req({ remote: '::ffff:192.168.1.77', headers: { host: '192.168.1.20:5200' } }), NETS));
  for (const remote of ['8.8.8.8', '100.64.0.2', '2001:db8::1']) assert.ok(!mayList(req({ remote }), NETS), remote);
  for (const host of ['evil.example:5200', 'x.trycloudflare.com', '192.168.1.99:5200', 'localhost.evil.com', '']) assert.ok(!mayList(req({ headers: { host } }), NETS), host);
  for (const h of ['cf-connecting-ip', 'cf-ray', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'forwarded']) assert.ok(!mayList(req({ headers: { [h]: '1' } }), NETS), h);
});

// --- the running thing ---
function fakes(ifs: Interfaces = IFS, refuse: string[] = []) {
  const servers: any[] = [], socks: any[] = [];
  const serve = () => { const s: any = new EventEmitter(); s.listen = (port: number, host: string, done: () => void) => { s.port = port; s.host = host; if (refuse.includes(host)) s.emit('error', new Error('EADDRNOTAVAIL')); else done(); }; s.close = () => { s.closed = true; }; servers.push(s); return s; };
  const udp = () => { const s: any = new EventEmitter(); s.sent = []; s.groups = []; s.bind = (port: number, done?: () => void) => { s.port = port; done?.(); }; s.addMembership = (_: string, ip: string) => s.groups.push(ip); s.setMulticastInterface = (ip: string) => { s.via = ip; }; s.setMulticastTTL = s.setBroadcast = () => {};
    s.send = (data: Buffer, port: number, address: string, done?: () => void) => { s.sent.push({ data, port, address, via: s.via }); done?.(); }; s.close = () => { s.closed = true; }; socks.push(s); return s; };
  return { servers, socks, serve, deps: { interfaces: () => ifs, udp, log: () => {} } };
}
const join = (room: Room, name: string, host: boolean) => {
  const log: ToClient[] = [], raw: string[] = [];
  const seat = room.join({ send: d => { if (typeof d === 'string') { raw.push(d); log.push(JSON.parse(d)); } }, close() {}, backlog: () => 0 }, { t: 'hello', v: PROTOCOL, code: room.code, host: host ? room.hostKey : undefined, token: name + '-token', name })!;
  return { seat, raw, lobby: () => log.filter(m => m.t === 'lobby').at(-1) as Extract<ToClient, { t: 'lobby' }> };
};

test('only the host can flip the switch, and it opens and closes the private addresses', () => {
  const room = new Room('joincode', 'SECRETHOSTKEY'), f = fakes(), lan = new Lan(room, 5200, f.serve, f.deps), ann = join(room, 'Ann', true), bob = join(room, 'Bob', false);
  assert.deepEqual(ann.lobby().lan, { on: false, urls: [], note: '' }); assert.equal(f.servers.length, 0, 'off by default');
  room.message(bob.seat, { t: 'lan', on: true }); room.message(ann.seat, { t: 'lan', on: 'yes' as any }); assert.equal(lan.on, false);
  room.message(ann.seat, { t: 'lan', on: true });
  assert.deepEqual(f.servers.map(s => s.host).sort(), ['10.0.0.5', '172.29.0.1', '192.168.1.20', '192.168.56.1']);
  assert.deepEqual(ann.lobby().lan, { on: true, urls: ['http://holdout.local:5200', 'http://192.168.1.20:5200', 'http://10.0.0.5:5200'], note: '' });
  assert.equal(bob.lobby().lan, undefined, 'guests are not told');
  const sock = (ip: string) => { const s: any = new EventEmitter(); s.remoteAddress = ip; s.destroy = () => { s.dead = true; }; f.servers[0].emit('connection', s); return s; };
  const near = sock('192.168.1.77'), far = sock('203.0.113.9'); assert.ok(far.dead && !near.dead);
  room.message(bob.seat, { t: 'lan', on: false }); assert.equal(lan.on, true);
  room.message(ann.seat, { t: 'lan', on: false });
  assert.ok(near.dead && f.servers.every(s => s.closed) && f.socks.every(s => s.closed), 'all closed, LAN sockets cut');
  const bye = f.socks.flatMap(s => s.sent); assert.deepEqual(bye.map(m => m.via).sort(), ['10.0.0.5', '172.29.0.1', '192.168.1.20', '192.168.56.1']);
  assert.ok(bye.every(m => m.address === MDNS_GROUP && m.data.readUInt32BE(m.data.length - 10) === 0), 'goodbye');
  assert.deepEqual(ann.lobby().lan, { on: false, urls: [], note: '' });
});

test('one address failing leaves the others; none at all is said plainly', () => {
  const run = (ifs: Interfaces, refuse: string[] = []) => { const room = new Room('c', 'k'), f = fakes(ifs, refuse), lan = new Lan(room, 5200, f.serve, f.deps); lan.set(true); const s = room.lan!; lan.close(); return s; };
  assert.deepEqual(run(IFS, ['192.168.1.20']).urls, ['http://holdout.local:5200', 'http://10.0.0.5:5200']);
  assert.deepEqual(run(IFS, NETS.map(n => n.ip)), { on: true, urls: [], note: 'failed' });
  assert.deepEqual(run({ Loopback: IFS.Loopback }), { on: true, urls: [], note: 'none' });
  const room = new Room('c', 'k'), f = fakes(), lan = new Lan(room, 5200, () => { throw new Error('no'); }, { ...f.deps, udp: () => { throw new Error('no udp'); } });
  assert.doesNotThrow(() => lan.set(true)); assert.equal(room.lan!.note, 'failed'); lan.close();
});

test('lan.json and discovery carry the join code and never the host key', () => {
  const room = new Room('joincode', 'SECRETHOSTKEY'), f = fakes(), lan = new Lan(room, 5200, f.serve, f.deps), ann = join(room, 'Ann', true), bob = join(room, 'Bob', false);
  const get = (over = {}) => { const r = res(); assert.equal(lan.http(req(over), r), true); return r; };
  assert.equal(get().body, '{"games":[]}', 'own game only with the switch on');
  assert.equal(lan.http(req({ url: '/index.html' }), res()), false); assert.equal(lan.http(req({ method: 'POST' }), res()), false);
  room.message(ann.seat, { t: 'lan', on: true });
  const r = get({ remote: '192.168.1.77', headers: { host: 'holdout.local:5200' } });
  assert.equal(r.headers['cache-control'], 'no-store'); assert.ok(!Object.keys(r.headers).some(h => h.startsWith('access-control')));
  assert.deepEqual(JSON.parse(r.body).self, { name: 'Ann', port: 5200, code: 'joincode', players: 2, max: 4, playing: false, protocol: PROTOCOL });
  const denied = get({ headers: { 'cf-connecting-ip': '1.2.3.4' } }); assert.equal(denied.code, 404); assert.ok(!denied.body.includes('joincode'));
  const answer = f.socks.find(s => s.port === FIND_PORT);
  answer.emit('message', new Finder('someoneelse').query(), { address: '192.168.1.77', port: 40000 });
  const sent = answer.sent.at(-1); assert.deepEqual([sent.address, sent.port], ['192.168.1.77', 40000]);
  const out = [r.body, ...bob.raw, ...ann.raw, ...f.socks.flatMap(s => s.sent.map((m: any) => String(m.data)))];
  assert.ok(out.some(s => s.includes('joincode'))); assert.ok(!out.some(s => s.includes('SECRETHOSTKEY')));
  const ask = f.socks.find(s => s.port === 0); // lan.json started a scan
  assert.deepEqual([...new Set(ask.sent.map((m: any) => m.address))].sort(), ['10.255.255.255', '172.29.15.255', '192.168.1.255', '192.168.56.255']);
  const before = ask.sent.length; get(); get(); assert.equal(ask.sent.length, before, 'scans are rate limited');
  ask.emit('message', Buffer.from(String(ask.sent[0].data).replace('"find"', '"game"')), { address: '192.168.1.77' });
  lan.close();
});

test('menu rows: own game joins here, others by address, other versions cannot be joined', () => {
  const g = { name: '<i>x</i>', port: 5200, code: 'c1', players: 2, max: 4, playing: true, protocol: PROTOCOL };
  assert.deepEqual(rows({ self: g, games: [{ ...g, ip: '192.168.1.9', playing: false }, { ...g, protocol: PROTOCOL - 1 }] }).map(r => [r.to, r.info]),
    [['/#join=c1', '2/4 players, playing'], ['http://192.168.1.9:5200/#join=c1', '2/4 players, in the lobby'], [null, '2/4 players, playing']]);
});
