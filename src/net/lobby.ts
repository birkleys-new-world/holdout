// The browser's end of the connection, and the lobby screen: names, who is here, the link to share, start.
import { PROTOCOL, type Full, type LanState, type SeatInfo, type ToClient, type ToServer } from './protocol.ts';
import { savedLook } from '../view/locker.ts';
import { waitForHost } from './back.ts';
import { copyButton, findGames } from './lan.ts';

const $ = (id: string) => document.getElementById(id)!;
/** Present when the page was opened from a host's or a friend's link. */
export const invite = { host: /[#&]host=([\w-]+)/.exec(location.hash)?.[1], join: /[#&]join=([\w-]+)/.exec(location.hash)?.[1] };
export const isCoop = !!(invite.host || invite.join);
if (!isCoop) findGames();
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
/** This tab's name; a new tab suggests the last one used. */
const myName = () => sessionStorage.getItem('holdout.name') ?? store.get('holdout.name') ?? '';
/** Remembered per tab, so a reload takes you back to your own character and two tabs can be two players. */
function token() { let t = sessionStorage.getItem('holdout.token'); if (!t) { t = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16)).join(''); sessionStorage.setItem('holdout.token', t); } return t; }

export interface Handlers { start(seed: number, id: number, fresh: boolean): void; skip(n: number, of: number, go: boolean): void; full(f: Full): void; snapshot(b: Uint8Array): void; seats(s: SeatInfo[], go: number, playing: boolean): void; lost(text: string): void }
export class Connection {
  host = false; you = 0; seats: SeatInfo[] = []; private ws: WebSocket | null = null; private run = 0; private on: Handlers; private ended = false; private tries = 0; private joined = false; private lanAsked = false; private lanShown = '';
  constructor(on: Handlers) {
    this.on = on; document.body.classList.add('coop');
    const name = $('name') as HTMLInputElement; name.value = myName();
    const enter = () => { if (!name.value.trim()) { name.focus(); return; } store.set('holdout.name', name.value.trim()); sessionStorage.setItem('holdout.name', name.value.trim()); if (this.joined) this.send({ t: 'name', name: name.value }); else { sessionStorage.setItem('holdout.in', '1'); this.open(); } };
    $('joinbtn').addEventListener('click', enter); name.addEventListener('keydown', e => { if (e.key === 'Enter') enter(); });
    $('go').addEventListener('click', () => this.begin(($('coseed') as HTMLInputElement).value));
    copyButton($('copy'), $('sharelink') as HTMLInputElement, 'Copy link');
    $('lanon').addEventListener('change', e => { const on = (e.target as HTMLInputElement).checked; store.set('holdout.lan', on ? '1' : '0'); this.send({ t: 'lan', on }); });
    if (sessionStorage.getItem('holdout.in') && name.value) this.open(); // back after a reload
  }
  /** Ready up in the camp; the host's typed seed rides along for the auto-start. */
  ready(on: boolean) { this.send({ t: 'rdy', on, seed: this.host ? readSeed(($('coseed') as HTMLInputElement).value) : undefined }); }
  begin(seed: string) { this.send({ t: 'start', seed: readSeed(seed) }); }
  send = (m: ToServer) => { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); };
  private status(s: string) { $('costatus').textContent = s; }
  private open() {
    this.status('Connecting'); const ws = this.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws'); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.tries = 0; this.send({ t: 'hello', v: PROTOCOL, code: invite.join ?? '', host: invite.host, token: token(), name: myName(), look: savedLook(), acks: 1 }); };
    ws.onmessage = e => { if (typeof e.data !== 'string') { this.on.snapshot(new Uint8Array(e.data)); return; } this.message(JSON.parse(e.data)); };
    ws.onclose = () => {
      if (this.ended) return;
      if (this.run) { this.ended = true; this.on.lost('Connection lost. Getting back in'); void waitForHost(location.href).then(() => location.reload()); return; } // a fresh page is the surest way back to the true state, once the host answers
      if (++this.tries > 40) { this.status('No answer from the host. Is the game still running?'); this.on.lost('No answer from the host'); return; }
      this.status(this.tries > 2 ? 'No answer from the host yet, still trying' : 'Connecting'); setTimeout(() => this.open(), 1500);
    };
  }
  private message(m: ToClient) {
    switch (m.t) {
      case 'no': this.ended = true; sessionStorage.removeItem('holdout.in'); this.status(m.why); this.on.lost(m.why); break;
      case 'lobby': this.joined = true; this.host = m.host; this.you = m.you; this.seats = m.seats; this.draw(m.link, m.playing); this.drawLan(m.lan); this.on.seats(m.seats, m.go, m.playing); break;
      case 'start':
        if (this.run) { this.ended = true; location.reload(); return; } // a new world: start from a clean page
        this.run = m.run; this.status('Building the world'); setTimeout(() => this.on.start(m.seed, m.you, !!m.fresh), 30); break;
      case 'skip': this.on.skip(m.n, m.of, m.go); break;
      case 'full': this.status(''); this.on.full(m); break;
    }
  }
  private draw(link: string, playing: boolean) {
    document.body.classList.toggle('joined', true); document.body.classList.toggle('host', this.host);
    $('joinbtn').textContent = 'Change name';
    $('seats').replaceChildren(...this.seats.map(s => { const li = document.createElement('li'); li.className = `c${s.id}`; li.textContent = (s.rdy && !playing ? '\u2713 ' : '') + s.name; const n = document.createElement('small'); n.textContent = [s.id === this.you && 'you', s.host && 'host', !s.here && 'away'].filter(Boolean).join(', '); li.append(n); return li; }));
    const ok = link.startsWith('http'); ($('sharelink') as HTMLInputElement).value = ok ? link : ''; $('share').classList.toggle('ready', ok);
    $('sharenote').textContent = ok ? 'Send this link to your friends. It works while you are hosting.' : link === 'missing' ? 'No link yet: the tunnel program is not installed. The host window says how to get it.' : link === 'failed' ? 'The public link closed. Start hosting again to get a new one.' : link === 'local' ? 'Local test: no public link.' : 'Getting a link for your friends';
    if (!playing) this.status(this.host ? 'Everyone ready starts the game, or start it now.' : 'Pick your gear, then ready up. The game starts when everyone is ready.');
  }
  /** The host's 'Play on this wifi' switch. The browser remembers it was on; `--lan` may also have turned it on. */
  private drawLan(lan: LanState | undefined) {
    $('lan').hidden = !lan; if (!lan) return;
    if (!this.lanAsked) { this.lanAsked = true; if (!lan.on && store.get('holdout.lan') === '1') this.send({ t: 'lan', on: true }); }
    ($('lanon') as HTMLInputElement).checked = lan.on;
    const key = JSON.stringify(lan); if (key === this.lanShown) return; this.lanShown = key; // redrawing would undo a selection
    const line = (text: string) => { const p = document.createElement('small'); p.textContent = text; return p; };
    const rows = lan.urls.map(url => { const row = document.createElement('div'), box = document.createElement('input'), copy = document.createElement('button'); row.className = 'row'; box.readOnly = true; box.value = url; copy.className = 'second'; copy.textContent = 'Copy'; copyButton(copy, box, 'Copy'); row.append(box, copy); return row; });
    $('lanbody').replaceChildren(...!lan.on ? [] : lan.note === 'none' ? [line('No wifi address found. Connect this PC to your wifi or router.')] : lan.note === 'failed' ? [line('Could not open the game on this wifi. Turn this off and on again.')] : !rows.length ? [line('Opening')]
      : [line(rows.length > 1 ? 'Friends on the same wifi open one of these, then press Join:' : 'Friends on the same wifi open this, then press Join:'), ...rows, line('If Windows asks, allow Node.js on private networks.')]);
  }
}
/** A typed seed gives a fixed world. Words work too. */
export function readSeed(s: string) { s = s.trim(); if (!s) return 0; if (/^\d{1,9}$/.test(s)) return +s; let h = 7; for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return h % 1e9; }
