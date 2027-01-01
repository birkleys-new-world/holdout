// Hosts a co-op game from this PC: serves the built page and runs the world, both on one port so one link is enough.
//   npm run host            play with friends over the internet (needs cloudflared, see README)
//   npm run host -- --local only this computer's browsers, no public link
//   npm run host -- --lan   start with 'Play on this wifi' already on (the switch is in the lobby; see server/lan.ts)
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ToServer } from '../src/net/protocol.ts';
import { Room, type Link, type Seat } from '../src/net/room.ts';
import { Lan } from './lan.ts';

const PORT = Number(process.env.PORT) || 5200, LOCAL = process.argv.includes('--local'), DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.webm': 'video/webm', '.wav': 'audio/wav' };
const word = (n: number) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');

await RAPIER.init();
// Fixed keys make restarts painless while testing; normally every run gets new ones.
const room = new Room(process.env.HOLDOUT_CODE || word(6), process.env.HOLDOUT_KEY || word(12));

const files = async (req: IncomingMessage, res: ServerResponse) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname), file = normalize(join(DIST, path === '/' ? 'index.html' : path));
    if (!file.startsWith(normalize(DIST)) || file.includes(sep + '.')) { res.writeHead(404).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); }
};

const clients = new Set<WebSocket>();
const alive = new WeakMap<WebSocket, boolean>();
const connection = (ws: WebSocket) => {
  clients.add(ws); ws.on('close', () => clients.delete(ws));
  if (clients.size > 12) { ws.close(); return; }
  let seat: Seat | null = null;
  const link: Link = { send: d => { if (ws.readyState === ws.OPEN) ws.send(d); }, close: () => ws.close(), backlog: () => ws.bufferedAmount };
  const late = setTimeout(() => { if (!seat) ws.close(); }, 10_000);
  alive.set(ws, true); ws.on('pong', () => alive.set(ws, true)); ws.on('error', () => ws.terminate());
  ws.on('message', (data, binary) => {
    if (binary) return;
    let m: ToServer; try { m = JSON.parse(String(data)); } catch { return; }
    try { if (seat) room.message(seat, m); else { seat = room.join(link, m); if (seat) console.log(`${seat.name} joined`); } } catch (e) { console.error('Problem with a message:', e); }
  });
  ws.on('close', () => { clearTimeout(late); if (seat) { console.log(`${seat.name} left`); room.leave(seat, link); } });
};
/** One listener: 127.0.0.1 always, and one per private address while wifi play is on. */
function serve(): Server {
  const server = createServer((req, res) => { if (!lan.http(req, res)) void files(req, res); });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024, perMessageDeflate: false });
  wss.on('error', () => {}); // ws repeats the server's errors here; they are handled on the server
  wss.on('connection', connection);
  return server;
}
const lan = new Lan(room, PORT, serve), http = serve();
setInterval(() => { for (const ws of clients) { if (!alive.get(ws)) { ws.terminate(); continue; } alive.set(ws, false); ws.ping(); } }, 12_000);

// 60 steps a second on average, catching up after a slow one but never spiralling.
let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now(); owed = Math.min(owed + (now - last) * 0.06, 8); last = now;
  while (owed >= 1) { owed--; try { room.tick(); } catch (e) { console.error('The game hit a problem:', e); } }
}, 4);

let tunnel: ChildProcess | null = null;
function openTunnel() {
  const t = tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let found = false, text = '';
  t.stderr!.on('data', d => {
    if (found) return; text = (text + d).slice(-4000);
    const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text); if (!m || m[0].includes('//api.')) return;
    found = true; const link = `${m[0]}/#join=${room.code}`; room.share(link); console.log(`\n  Send this to your friends:\n  ${link}\n`);
  });
  t.on('error', () => { room.share('missing'); console.log('\n  No public link: the tunnel program is not installed. In a terminal, run:\n  winget install Cloudflare.cloudflared\n  then close this window and start again.\n'); });
  t.on('exit', c => { if (c === null) return; room.share('failed'); console.log('\n  The public link closed. Start again to get a new one.\n'); });
}
const stop = () => { tunnel?.kill(); lan.close(() => process.exit(0)); setTimeout(() => process.exit(0), 500); };
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', () => tunnel?.kill());

http.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken: is the game already being hosted in another window?` : e); process.exit(1); });
http.listen(PORT, '127.0.0.1', () => {
  const mine = `http://localhost:${PORT}/#host=${room.hostKey}`;
  console.log(`\n  Holdout is running. Open this yourself (keep it private, it makes you the host):\n  ${mine}\n`);
  if (process.argv.includes('--lan')) lan.set(true);
  if (process.argv.includes('--open')) spawn('cmd', ['/c', 'start', '""', mine], { stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).on('error', () => {});
  if (LOCAL) { room.share('local'); console.log(`  Local test, no public link. Join from another tab with:\n  http://localhost:${PORT}/#join=${room.code}\n`); } else openTunnel();
});
