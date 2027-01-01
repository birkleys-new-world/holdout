// Same-wifi play. While the host's switch is on: the game also listens on this PC's private addresses, answers to holdout.local (mDNS) and replies to other
// Holdout servers looking for games (UDP broadcast). Always: /lan.json tells this computer's menu what was found. Everything from the network is untrusted.
import { createSocket, type RemoteInfo, type Socket } from 'node:dgram';
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket as Tcp } from 'node:net';
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import { cleanName, MAX_PLAYERS, PROTOCOL, type LanState } from '../src/net/protocol.ts';
import type { Room } from '../src/net/room.ts';

export const FIND_PORT = 5201, MDNS_PORT = 5353, MDNS_GROUP = '224.0.0.251', NAME = 'holdout.local';
const TTL = 10, MAX_PACKET = 600, MAX_GAMES = 16, SCAN_EVERY = 2500, FORGET = 8000, REPLIES_A_SECOND = 30;

// --- addresses ---
const quad = (ip: string) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip); if (!m) return null; const p = m.slice(1).map(Number); return p.every(n => n < 256) ? p : null; };
const int = (ip: string) => quad(ip)!.reduce((a, b) => (a << 8 | b) >>> 0, 0);
const dotted = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255].join('.');
/** A peer address as IPv4 where it is one. */
const plain = (ip = '') => ip.replace(/^::ffff:/i, '');
/** 10/8, 172.16/12, 192.168/16. */
export function isPrivate(ip: string | undefined) { const p = quad(plain(ip)); return !!p && (p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] < 32) || (p[0] === 192 && p[1] === 168)); }
export const isLocal = (ip: string | undefined) => isPrivate(ip) || plain(ip) === '::1' || (quad(plain(ip))?.[0] === 127);

export interface Net { name: string; ip: string; mask: string; virtual: boolean }
export type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;
const VIRTUAL = /vethernet|wsl|virtualbox|vbox|vmware|vmnet|docker|tailscale|zerotier|hamachi|wireguard|vpn|hyper-v|virtual|^(veth|virbr|br-|tun|tap|utun|wg)/i, VIRTUAL_MAC = /^(0a:00:27|00:50:56|00:0c:29|00:15:5d|02:42)/i;
const rank = (n: Net) => (n.virtual ? 100 : 0) + (/wi-?fi|wlan|wireless|^wl/i.test(n.name) ? 0 : 10) + (n.ip.startsWith('192.168.') ? 0 : n.ip.startsWith('10.') ? 1 : 2);
/** This PC's private IPv4 addresses, real adapters before obviously virtual ones. */
export function addresses(ifs: Interfaces): Net[] {
  const out: Net[] = [];
  for (const [name, list] of Object.entries(ifs)) for (const a of list ?? [])
    if (a.family === 'IPv4' && !a.internal && isPrivate(a.address) && quad(a.netmask) && !out.some(o => o.ip === a.address)) out.push({ name, ip: a.address, mask: a.netmask, virtual: VIRTUAL.test(name) || VIRTUAL_MAC.test(a.mac) });
  return out.sort((a, b) => rank(a) - rank(b));
}
/** Our address on the same subnet as theirs. */
const facing = (nets: Net[], ip: string) => isPrivate(ip) ? nets.find(n => ((int(n.ip) ^ int(plain(ip))) & int(n.mask)) === 0) : undefined;
export const broadcastOf = (n: Net) => dotted((int(n.ip) | ~int(n.mask)) >>> 0);

// --- mDNS ---
/** A name at `at`, following compression pointers. Pointers must go backwards, so they can't loop. Null if anything is off. */
function readName(b: Buffer, at: number): { name: string; next: number } | null {
  const labels: string[] = []; let next = -1, floor = at, size = 0;
  for (;;) {
    if (at >= b.length) return null;
    const n = b[at];
    if (n === 0) return { name: labels.join('.').toLowerCase(), next: next < 0 ? at + 1 : next };
    if ((n & 0xc0) === 0xc0) {
      if (at + 1 >= b.length) return null;
      const to = (n & 0x3f) << 8 | b[at + 1];
      if (to >= floor) return null;
      if (next < 0) next = at + 2;
      at = floor = to; continue;
    }
    if (n & 0xc0 || at + 1 + n > b.length || (size += n + 1) > 254) return null;
    labels.push(b.toString('latin1', at + 1, at + 1 + n)); at += 1 + n;
  }
}
export interface Question { name: string; type: number; unicast: boolean }
/** The questions of a query; null for answers and anything malformed. */
export function parseQuery(b: Buffer): { id: number; questions: Question[] } | null {
  if (b.length < 12 || b.length > 9000 || b.readUInt16BE(2) & 0xf800) return null;
  const count = b.readUInt16BE(4), questions: Question[] = []; if (count > 32) return null;
  let at = 12;
  for (let i = 0; i < count; i++) {
    const n = readName(b, at); if (!n || n.next + 4 > b.length) return null;
    const cls = b.readUInt16BE(n.next + 2); at = n.next + 4;
    if ((cls & 0x7fff) === 1 || (cls & 0x7fff) === 255) questions.push({ name: n.name, type: b.readUInt16BE(n.next), unicast: !!(cls & 0x8000) });
  }
  return { id: b.readUInt16BE(0), questions };
}
const wireName = Buffer.from('\x07holdout\x05local\x00', 'latin1');
const u16 = (...v: number[]) => { const b = Buffer.alloc(v.length * 2); v.forEach((n, i) => b.writeUInt16BE(n, i * 2)); return b; };
/** "holdout.local is at ip". `legacy` is for plain DNS askers (not from port 5353): they want their id and question back. */
export function encodeAnswer(ip: string, ttl = TTL, legacy?: { id: number }) {
  const life = Buffer.alloc(4); life.writeUInt32BE(ttl);
  return Buffer.concat([u16(legacy?.id ?? 0, 0x8400, legacy ? 1 : 0, 1, 0, 0), ...(legacy ? [wireName, u16(1, 1)] : []), wireName, u16(1, legacy ? 1 : 0x8001), life, u16(4), Buffer.from(quad(ip)!)]);
}
/** What to send back for one packet, if anything. `via` is the address to send from. */
export function mdnsReply(b: Buffer, from: { address: string; port: number }, nets: Net[]) {
  const q = parseQuery(b), mine = facing(nets, from.address); if (!q || !mine) return null;
  const asked = q.questions.find(x => x.name === NAME && (x.type === 1 || x.type === 255)); if (!asked) return null;
  const legacy = from.port !== MDNS_PORT, direct = legacy || asked.unicast;
  return { data: encodeAnswer(mine.ip, TTL, legacy ? q : undefined), address: direct ? from.address : MDNS_GROUP, port: direct ? from.port : MDNS_PORT, via: mine.ip };
}

// --- discovery ---
export interface Game { name: string; port: number; code: string; players: number; max: number; playing: boolean; protocol: number }
export interface Found extends Game { ip: string }
const gameOf = (room: Room, port: number): Game => {
  const seats = [...room.seats.values()];
  return { name: seats.find(s => s.host)?.name ?? 'Survivor', port, code: room.code, players: seats.filter(s => s.link).length, max: MAX_PLAYERS, playing: !!room.sim, protocol: PROTOCOL };
};
function unpack(b: Buffer, kind: 'find' | 'game'): Record<string, unknown> | null {
  if (b.length > MAX_PACKET) return null;
  try { const m = JSON.parse(b.toString('utf8')); return m && typeof m === 'object' && m.holdout === kind && m.v === 1 && typeof m.id === 'string' && /^\w{8,32}$/.test(m.id) ? m : null; } catch { return null; }
}
const packet = (o: object) => Buffer.from(JSON.stringify({ v: 1, ...o }));
const whole = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** The host's side: the answer to a query from our own subnet, or null. `me` tells servers apart. */
export function findReply(b: Buffer, from: { address: string }, nets: Net[], game: Game, me: string): Buffer | null {
  const m = unpack(b, 'find'); return m && facing(nets, from.address) ? packet({ holdout: 'game', id: m.id, me, ...game }) : null;
}
/** The asker's side: what it has been told. The address is where the packet came from, never one written in it. */
export class Finder {
  private found = new Map<string, Found & { at: number }>(); private ids: string[] = [];
  private me: string; private now: () => number;
  constructor(me: string, now = () => Date.now()) { this.me = me; this.now = now; }
  query() { const id = randomBytes(8).toString('hex'); this.ids = [id, ...this.ids].slice(0, 3); return packet({ holdout: 'find', id }); }
  receive(b: Buffer, from: { address: string }) {
    const m = unpack(b, 'game'), ip = plain(from.address);
    if (!m || !this.ids.includes(m.id as string) || !isPrivate(ip)) return;
    const { me, name, port, code, players, max, playing, protocol } = m;
    if (typeof me !== 'string' || !/^\w{8,32}$/.test(me) || me === this.me) return;
    if (typeof name !== 'string' || name.length > 64 || typeof code !== 'string' || !/^[\w-]{1,64}$/.test(code) || typeof playing !== 'boolean') return;
    if (!whole(port, 1, 65535) || !whole(max, 1, MAX_PLAYERS) || !whole(players, 0, max as number) || !whole(protocol, 0, 1e6)) return;
    this.list(); const old = this.found.get(me);
    if (!old && this.found.size >= MAX_GAMES) return;
    this.found.set(me, { name: cleanName(name), ip: old?.ip ?? ip, port: port as number, code, players: players as number, max: max as number, playing, protocol: protocol as number, at: this.now() });
  }
  list(): Found[] {
    for (const [k, g] of this.found) if (this.now() - g.at > FORGET) this.found.delete(k);
    return [...this.found.values()].map(({ at, ...g }) => g);
  }
}

// --- /lan.json ---
/** It gives out join codes, so only direct visitors from this computer or this network: nothing through a proxy or the tunnel, and no made-up Host names. */
export function mayList(req: Pick<IncomingMessage, 'headers' | 'socket'>, nets: Net[]) {
  if (!isLocal(req.socket.remoteAddress) || Object.keys(req.headers).some(h => h.startsWith('cf-') || h.startsWith('x-forwarded-') || h === 'forwarded')) return false;
  const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  return host === 'localhost' || host === '127.0.0.1' || host === NAME || nets.some(n => n.ip === host);
}

// --- the running thing ---
/** The part of an http server this needs. */
export interface Listener { on(event: string, fn: (...a: any[]) => void): unknown; listen(port: number, host: string, done: () => void): unknown; close(): unknown }
export interface Deps { interfaces(): Interfaces; udp(): Socket; log(text: string): void }
const real: Deps = { interfaces: () => networkInterfaces(), udp: () => createSocket({ type: 'udp4', reuseAddr: true }), log: t => console.log(t) };
const quiet = () => {};
const shut = (s: { close(): unknown }) => { try { s.close(); } catch { /* not open */ } };

export class Lan {
  on = false;
  private room: Room; private port: number; private serve: () => Listener; private deps: Deps; private me = randomBytes(8).toString('hex');
  private open = new Map<string, { server: Listener; sockets: Set<Tcp>; up: boolean }>(); private failed = new Set<string>();
  private mdns: Socket | null = null; private named = false; private joined = new Set<string>(); private answer: Socket | null = null; private ask: Socket | null = null; private asking = false;
  private finder: Finder; private asked = -Infinity; private second = 0; private replies = 0; private timer: ReturnType<typeof setInterval> | null = null; private said = '';
  constructor(room: Room, port: number, serve: () => Listener, deps: Deps = real) {
    this.room = room; this.port = port; this.serve = serve; this.deps = deps; this.finder = new Finder(this.me);
    room.onLan = on => this.set(on); this.tell();
  }
  private nets() { try { return addresses(this.deps.interfaces()); } catch { return []; } }

  /** The switch. `done` runs once everything, goodbye included, has gone out. */
  set(on: boolean, done: () => void = quiet) {
    if (on === this.on) { done(); return; }
    this.on = on;
    if (on) {
      this.failed.clear(); this.startAnswer(); this.startName(); this.sync();
      this.timer = setInterval(() => this.sync(), 5000); this.timer.unref?.(); // wifi joined or changed while hosting
    } else {
      if (this.timer) clearInterval(this.timer); this.timer = null;
      for (const ip of [...this.open.keys()]) this.drop(ip);
      if (this.answer) shut(this.answer); this.answer = null;
      this.goodbye(done); this.said = ''; this.deps.log('Wifi play is off.');
    }
    this.tell();
  }
  close(done: () => void = quiet) { if (this.ask) shut(this.ask); this.ask = null; this.asking = false; this.set(false, done); }

  /** One listener per private address: open the new ones, close the gone ones. */
  sync() {
    if (!this.on) return;
    const nets = this.nets();
    for (const ip of [...this.open.keys()]) if (!nets.some(n => n.ip === ip)) this.drop(ip);
    for (const ip of [...this.joined]) if (!nets.some(n => n.ip === ip)) this.joined.delete(ip);
    for (const { ip } of nets) if (!this.open.has(ip)) this.listen(ip);
    this.join(nets); this.tell();
  }
  private listen(ip: string) {
    const sockets = new Set<Tcp>();
    const fail = () => { if (this.open.get(ip)?.sockets !== sockets) return; this.drop(ip); this.failed.add(ip); this.tell(); };
    try {
      const server = this.serve(), entry = { server, sockets, up: false }; this.open.set(ip, entry);
      server.on('connection', (s: Tcp) => { if (!isPrivate(s.remoteAddress)) { s.destroy(); return; } sockets.add(s); s.on('close', () => sockets.delete(s)); });
      server.on('error', fail);
      server.listen(this.port, ip, () => { if (this.open.get(ip) !== entry) { shut(server); return; } entry.up = true; this.failed.delete(ip); this.tell(); });
    } catch { fail(); this.open.delete(ip); this.failed.add(ip); }
  }
  /** Stops listening and cuts everyone who came in that way (an upgraded WebSocket outlives server.close). */
  private drop(ip: string) {
    const o = this.open.get(ip); if (!o) return; this.open.delete(ip);
    shut(o.server); for (const s of o.sockets) s.destroy(); o.sockets.clear();
  }

  /** What the host's lobby shows. */
  state(): LanState {
    if (!this.on) return { on: false, urls: [], note: '' };
    const nets = this.nets(), up = nets.filter(n => this.open.get(n.ip)?.up), real = up.filter(n => !n.virtual), shown = (real.length ? real : up).slice(0, 2);
    const urls = shown.map(n => `http://${n.ip}:${this.port}`); if (urls.length && this.named) urls.unshift(`http://${NAME}:${this.port}`);
    return { on: true, urls, note: !nets.length ? 'none' : !up.length && nets.every(n => this.failed.has(n.ip)) ? 'failed' : '' };
  }
  private tell() {
    const s = this.state(), k = JSON.stringify(s); if (k === JSON.stringify(this.room.lan)) return;
    this.room.setLan(s);
    const line = s.urls.length ? `Wifi play is on. Friends on this wifi open: ${s.urls.join('  or  ')}\n  If Windows asks, allow Node.js on private networks.` : s.note === 'none' ? 'Wifi play: no wifi address found on this PC.' : s.note === 'failed' ? 'Wifi play: could not open the game on this wifi.' : '';
    if (line && line !== this.said) { this.said = line; this.deps.log(`\n  ${line}\n`); }
  }

  // mDNS: if port 5353 can't be had, friends use the plain address.
  private startName() {
    try {
      const s = this.mdns = this.deps.udp(), gone = () => { if (this.mdns !== s) return; this.mdns = null; this.named = false; shut(s); this.tell(); };
      s.on('error', gone);
      s.on('message', (b: Buffer, from: RemoteInfo) => { try { const r = mdnsReply(b, from, this.nets()); if (r && this.mdns === s) { if (r.address === MDNS_GROUP) s.setMulticastInterface(r.via); s.send(r.data, r.port, r.address, quiet); } } catch { /* a bad packet or a vanished adapter */ } });
      s.bind(MDNS_PORT, () => { if (this.mdns !== s) return; this.named = true; try { s.setMulticastTTL(255); } catch { /* keep the default */ } this.join(this.nets()); this.tell(); });
    } catch { this.mdns = null; }
  }
  private join(nets: Net[]) {
    if (!this.mdns || !this.named) return;
    for (const n of nets) if (!this.joined.has(n.ip)) try { this.mdns.addMembership(MDNS_GROUP, n.ip); this.joined.add(n.ip); } catch { /* that adapter has no multicast */ }
  }
  /** Take the name back, one adapter after another, then close. */
  private goodbye(done: () => void) {
    const s = this.mdns, ips = this.named ? [...this.joined] : []; this.mdns = null; this.named = false; this.joined.clear();
    const next = () => {
      const ip = ips.shift(); if (!ip) { if (s) shut(s); done(); return; }
      try { s!.setMulticastInterface(ip); s!.send(encodeAnswer(ip, 0), MDNS_PORT, MDNS_GROUP, next); } catch { next(); }
    };
    next();
  }

  private startAnswer() {
    try {
      const s = this.answer = this.deps.udp(); s.on('error', () => { if (this.answer === s) this.answer = null; shut(s); });
      s.on('message', (b: Buffer, from: RemoteInfo) => {
        const now = Math.floor(Date.now() / 1000); if (now !== this.second) { this.second = now; this.replies = 0; }
        const r = findReply(b, from, this.nets(), gameOf(this.room, this.port), this.me);
        if (r && this.replies++ < REPLIES_A_SECOND) try { s.send(r, from.port, from.address, quiet); } catch { /* gone */ }
      });
      s.bind(FIND_PORT);
    } catch { this.answer = null; }
  }
  /** Ask the network for games, at most every few seconds. The replies come in later. */
  scan() {
    const now = Date.now(); if (now - this.asked < SCAN_EVERY) return; this.asked = now;
    const send = () => { const q = this.finder.query(); for (const n of this.nets()) try { this.ask!.send(q, FIND_PORT, broadcastOf(n), quiet); } catch { /* that adapter won't */ } };
    if (this.asking) { send(); return; }
    if (this.ask) return; // still opening
    try {
      const s = this.ask = this.deps.udp(); s.on('error', () => { if (this.ask === s) { this.ask = null; this.asking = false; } shut(s); });
      s.on('message', (b: Buffer, from: RemoteInfo) => this.finder.receive(b, from));
      s.bind(0, () => { if (this.ask !== s) return; try { s.setBroadcast(true); this.asking = true; send(); } catch { /* try again later */ this.ask = null; shut(s); } });
    } catch { this.ask = null; }
  }

  /** Handles GET /lan.json; false for everything else. */
  http(req: IncomingMessage, res: ServerResponse): boolean {
    if ((req.url ?? '').split('?')[0] !== '/lan.json' || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    if (!mayList(req, this.nets())) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return true; }
    this.scan();
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ games: this.finder.list(), self: this.on ? gameOf(this.room, this.port) : undefined }));
    return true;
  }
}
