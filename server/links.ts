// One friend's socket: joins them to the room, keeps an eye on whether they are still there, and says why they went.
// Takes a plain socket and a clock, so tests can run it with neither. Never logs an address.
import { cleanName, type ToServer } from '../src/net/protocol.ts';
import type { Link, Room, Seat } from '../src/net/room.ts';

const PING_EVERY = 5_000, SILENT_LIMIT = 45_000, HELLO_LIMIT = 10_000;
/** Only big messages are worth squeezing: the first state goes to a tenth, a busy snapshot to a third, in about 0.3 ms off the game loop. */
export const DEFLATE = { threshold: 1024, serverNoContextTakeover: true, clientNoContextTakeover: true, zlibDeflateOptions: { level: 1 } };
/** What we need of a ws socket. */
export interface Sock { readyState: number; bufferedAmount: number; send(d: string | Uint8Array): void; close(): void; terminate(): void; ping(data: string): void; on(event: string, f: (...a: any[]) => void): unknown }
interface Peer { sock: Sock; since: number; heard: number; pinged: number; rtt: number; name: string; in: boolean; why: string; done: boolean }

export class Heartbeat {
  private peers = new Set<Peer>(); private now: () => number; private log: (s: string) => void;
  constructor(now: () => number = () => performance.now(), log: (s: string) => void = console.log) { this.now = now; this.log = log; }

  /** Everyone connected, whichever address they came in by. */
  get size() { return this.peers.size; }

  connect(sock: Sock, room: Room) {
    const t = this.now(), p: Peer = { sock, since: t, heard: t, pinged: t, rtt: -1, name: '', in: false, why: '', done: false }; this.peers.add(p);
    let seat: Seat | null = null;
    const link: Link = {
      send: d => { if (typeof d === 'string' && d.startsWith('{"t":"no"')) p.why ||= `refused: ${JSON.parse(d).why}`; if (sock.readyState === 1) sock.send(d); },
      close: () => sock.close(), backlog: () => sock.bufferedAmount,
    };
    sock.on('pong', (data: unknown) => { p.heard = this.now(); const sent = Number(String(data)); if (sent > 0) p.rtt = p.heard - sent; });
    sock.on('error', (e: NodeJS.ErrnoException) => { p.why ||= `socket error (${e?.code ?? 'unknown'})`; sock.terminate(); }); // the code only: messages can hold addresses
    sock.on('message', (data: unknown, binary: boolean) => {
      p.heard = this.now(); if (binary) return;
      let m: ToServer; try { m = JSON.parse(String(data)); } catch { return; }
      try {
        if (seat) room.message(seat, m);
        else { if (m?.t === 'hello') p.name = cleanName(m.name); seat = room.join(link, m); if (seat) { p.name = seat.name; p.in = true; p.since = this.now(); this.log(`${p.name} joined`); } }
      } catch (e) { console.error('Problem with a message:', e); }
    });
    sock.on('close', (code: number) => { this.gone(p, `closed by browser (code ${code})`); if (seat) room.leave(seat, link); });
  }

  /** Call about once a second. */
  tick() {
    const t = this.now();
    for (const p of this.peers) {
      const silent = t - p.heard;
      if (silent >= SILENT_LIMIT) { p.why ||= `silent for ${Math.round(silent / 1000)} s`; p.sock.terminate(); continue; }
      if (!p.in && !p.why && t - p.since >= HELLO_LIMIT) { p.why = 'refused: no hello'; p.sock.close(); continue; }
      if (t - p.pinged >= PING_EVERY && p.sock.readyState === 1) { p.pinged = t; p.sock.ping(String(t)); }
    }
  }

  private gone(p: Peer, why: string) {
    if (p.done) return; p.done = true; this.peers.delete(p);
    why = p.why || why; if (!p.in && !why.startsWith('refused') && !why.startsWith('socket')) return; // a visitor who never said hello
    const stay = p.in ? ` after ${Math.round((this.now() - p.since) / 1000)} s` : '', rtt = p.rtt < 0 ? 'unknown' : `${Math.round(p.rtt)} ms`;
    this.log(`${p.name || 'Someone'} left${stay}: ${why}, last round trip ${rtt}`);
  }
}
