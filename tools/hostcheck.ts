// Starts the real host on a spare port and joins it like a friend would: files, compression, /lan.json, lobby, a started game, snapshots, leaving.
//   npx vite build && node tools/hostcheck.ts         add --lan to open the wifi side too (Windows may ask about the firewall)
import { spawn } from 'node:child_process';
import { get } from 'node:http';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { PROTOCOL } from '../src/net/protocol.ts';

const PORT = 5300 + Math.floor(Math.random() * 500), LAN = process.argv.includes('--lan'), base = `http://127.0.0.1:${PORT}`;
const host = spawn(process.execPath, ['server/main.ts', '--local', ...(LAN ? ['--lan'] : [])], { env: { ...process.env, PORT: String(PORT), HOLDOUT_CODE: 'checkcode', HOLDOUT_KEY: 'checkkey' }, stdio: ['ignore', 'pipe', 'inherit'] });
let out = ''; host.stdout.on('data', d => { out += d; });
const giveUp = setTimeout(() => { console.error('Took too long\n' + out); host.kill(); process.exit(1); }, 120_000);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(what: string, f: () => unknown, ms = 30_000) { for (const end = Date.now() + ms; !f(); await sleep(20)) if (Date.now() > end || host.exitCode !== null) throw new Error(`No ${what}\n${out}`); }
const ask = (path: string, headers: Record<string, string> = {}) => new Promise<{ status: number; headers: Record<string, any>; size: number; text: string }>((ok, bad) => {
  get(base + path, { headers }, res => { const parts: Buffer[] = []; res.on('data', d => parts.push(d)); res.on('end', () => { const b = Buffer.concat(parts); ok({ status: res.statusCode!, headers: res.headers, size: b.length, text: b.toString('latin1') }); }); }).on('error', bad);
});
function join(name: string, key?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`), me = { ws, name, log: [] as any[], snaps: 0, tick: 0, send: (m: object) => ws.send(JSON.stringify(m)) };
  ws.on('open', () => me.send({ t: 'hello', v: PROTOCOL, code: 'checkcode', host: key, token: `${name}-token-123`, name, acks: 1 }));
  ws.on('message', (d: Buffer, binary: boolean) => {
    if (binary) { me.snaps++; me.tick = new DataView(d.buffer, d.byteOffset).getUint32(1); me.send({ t: 'ack', k: me.tick }); return; } // Writer is big-endian
    const m = JSON.parse(String(d)); me.log.push(m);
    if (m.t === 'start') me.send({ t: 'ready' }); else if (m.t === 'full') me.send({ t: 'ack', k: m.tick });
  });
  return me;
}
try {
  await until('start', () => out.includes('Holdout is running'));
  const page = await ask('/'); assert.equal(page.status, 200); assert.equal((await ask('/', { 'if-none-match': page.headers.etag })).status, 304);
  const js = /assets\/[\w-]+\.js/.exec(page.text)![0], raw = await ask('/' + js); let small = raw;
  for (let i = 0; i < 300 && !small.headers['content-encoding']; i++) { await sleep(100); small = await ask('/' + js, { 'accept-encoding': 'gzip' }); }
  assert.equal(small.headers['content-encoding'], 'gzip'); assert.ok(small.size < raw.size / 2); console.log(`files ok: ${js} ${raw.size} -> ${small.size}`);
  const list = await ask('/lan.json'); assert.equal(list.status, 200); assert.equal(!!JSON.parse(list.text).self, LAN); assert.ok(!list.text.includes('checkkey'));
  assert.equal((await ask('/lan.json', { 'cf-ray': 'x' })).status, 404); assert.equal((await ask('/lan.json', { host: 'evil.example' })).status, 404); console.log('lan.json ok');
  const a = join('Ann', 'checkkey'); await until('lobby', () => a.log.some(m => m.t === 'lobby'));
  const b = join('Bo'); await until('second lobby', () => b.log.some(m => m.t === 'lobby')); assert.match(b.ws.extensions, /permessage-deflate/);
  assert.ok(a.log.at(-1).lan); assert.ok(b.log.every(m => !m.lan), 'guests are not told about the switch');
  a.send({ t: 'start', seed: 4 }); await until('full state', () => [a, b].every(x => x.log.some(m => m.t === 'full')), 60_000);
  // The world's own speed next to what the friend gets tells a slow host from a throttled line.
  const secs: { world: number; snaps: number }[] = [];
  for (let i = 0; i < 25; i++) { const t = performance.now(), k = b.tick, n = b.snaps; await sleep(1000); const dt = (performance.now() - t) / 1000; secs.push({ world: Math.round((b.tick - k) / dt), snaps: Math.round((b.snaps - n) / dt) }); }
  console.log(`world steps a second (60 is full speed): ${secs.map(x => x.world).join(' ')}\nsnapshots a second (20 is full pace):     ${secs.map(x => x.snaps).join(' ')}`);
  const late = secs.slice(-10), mean = (k: 'world' | 'snaps') => late.reduce((n, x) => n + x[k], 0) / late.length;
  assert.ok(mean('world') > 50, 'the host keeps the world at full speed'); assert.ok(mean('snaps') > 16, 'a friend on a good line gets them at full pace');
  if (LAN) { await until('wifi address', () => out.includes('Wifi play is on')); const at = /http:\/\/\d+\.\d+\.\d+\.\d+:\d+/.exec(out)![0]; assert.equal((await fetch(at + '/lan.json')).status, 200); console.log('wifi address answers'); }
  b.ws.close(); await until('goodbye', () => /Bo left after .*closed by browser/.test(out)); a.ws.close(); console.log('hostcheck passed');
} catch (e) { console.error(e); process.exitCode = 1; } finally { clearTimeout(giveUp); host.kill(); }
