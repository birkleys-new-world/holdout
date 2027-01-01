// Hosts a co-op game from this PC: serves the built page and runs the world, both on one port so one link is enough.
//   npm run host            play with friends over the internet (needs cloudflared, see README)
//   npm run host -- --local only this computer's browsers, no public link
//   npm run host -- --lan   start with 'Play on this wifi' already on (the switch is in the lobby; see server/lan.ts)
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { WebSocketServer } from 'ws';
import { Room } from '../src/net/room.ts';
import { Lan } from './lan.ts';
import { DEFLATE, Heartbeat } from './links.ts';
import { serveFile } from './web.ts';

const PORT = Number(process.env.PORT) || 5200, LOCAL = process.argv.includes('--local'), DIST = process.env.HOLDOUT_DIST || fileURLToPath(new URL('../dist/', import.meta.url));
// Inside the desktop app (desktop/) this runs as Electron's utility process, which gives it a port to the app.
const app = (process as unknown as { parentPort?: { postMessage(m: unknown): void; on(event: 'message', f: (e: { data: unknown }) => void): void } }).parentPort;
const TUNNEL = process.env.HOLDOUT_TUNNEL || 'cloudflared'; // the app passes the full path it found
const word = (n: number) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');

await RAPIER.init();
// Fixed keys make restarts painless while testing; normally every run gets new ones.
const room = new Room(process.env.HOLDOUT_CODE || word(6), process.env.HOLDOUT_KEY || word(12));
if (app) delete process.env.HOLDOUT_KEY; // not for the tunnel program to inherit

const files = serveFile(DIST), beat = new Heartbeat();
/** One listener, page and game socket on the same port: 127.0.0.1 always, and one per private address while wifi play is on. */
function serve(): Server {
  const server = createServer((req, res) => { if (!lan.http(req, res)) files(req, res); }), wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024, perMessageDeflate: DEFLATE });
  wss.on('error', () => {}); // ws repeats the server's errors here; they are handled on the server
  wss.on('connection', ws => { if (beat.size >= 12) { console.log('Someone left: refused: too many connections'); ws.close(); return; } beat.connect(ws, room); });
  return server;
}
const lan = new Lan(room, PORT, serve), http = serve();
setInterval(() => beat.tick(), 1000);

// 60 steps a second on average, catching up after a slow one but never spiralling.
let last = performance.now(), owed = 0;
setInterval(() => {
  const now = performance.now(); owed = Math.min(owed + (now - last) * 0.06, 8); last = now;
  while (owed >= 1) { owed--; try { room.tick(); } catch (e) { console.error('The game hit a problem:', e); } }
}, 4);

let tunnel: ChildProcess | null = null;
function openTunnel() {
  const t = tunnel = spawn(TUNNEL, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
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
app?.on('message', e => { if (e.data === 'stop') stop(); });

http.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken: is the game already being hosted in another window?` : e); process.exit(1); });
http.listen(PORT, '127.0.0.1', () => {
  const mine = `http://localhost:${PORT}/#host=${room.hostKey}`;
  if (app) app.postMessage('ready'); // the app made the key and opens the page itself: never print it
  else console.log(`\n  Holdout is running. Open this yourself (keep it private, it makes you the host):\n  ${mine}\n`);
  if (process.argv.includes('--lan')) lan.set(true);
  if (process.argv.includes('--open')) spawn('cmd', ['/c', 'start', '""', mine], { stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).on('error', () => {});
  if (LOCAL) { room.share('local'); console.log(`  Local test, no public link. Join from another tab with:\n  http://localhost:${PORT}/#join=${room.code}\n`); } else openTunnel();
});
