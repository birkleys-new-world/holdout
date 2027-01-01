// The desktop updater (desktop/src/update.ts) on temp folders with a fake release, network, clock and processes. Nothing listens or starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { EventEmitter } from 'node:events';
import { crc32, deflateRawSync } from 'node:zlib';
import {
  applyUpdate, asarVersion, cleanup, confirm, describe, download, fetchUpdate, handOver, LIMITS, logger, makeGate, netGet, newer, parseApply, parseVersion, paths, readRelease,
  REPO, safeEntry, sources, staged, startup, testFeed, zipEntries, extract, ZIP, EXE, HINT, type Env, type Get, type Proc, type State,
} from '../desktop/src/update.ts';

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const temp = () => fs.mkdtempSync(join(tmpdir(), 'holdout-update-test-'));
const put = (root: string, name: string, data: Buffer | string) => { const p = join(root, ...name.split('/')); fs.mkdirSync(join(p, '..'), { recursive: true }); fs.writeFileSync(p, data); };
const tree = (root: string, skip = '.update') => Object.fromEntries(fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile())
  .map(e => [relative(root, join(e.parentPath, e.name)).split(sep).join('/'), sha(fs.readFileSync(join(e.parentPath, e.name)))] as const).filter(([n]) => !skip || !n.startsWith(skip)).sort());

/** An app.asar holding only package.json, laid out as @electron/asar writes it. */
function asar(version: string) {
  const file = Buffer.from(JSON.stringify({ name: 'holdout', version })), json = Buffer.from(JSON.stringify({ files: { 'package.json': { size: file.length, offset: '0' } } }));
  const pad = (4 - json.length % 4) % 4, head = Buffer.alloc(16); head.writeUInt32LE(4, 0); head.writeUInt32LE(8 + json.length + pad, 4); head.writeUInt32LE(4 + json.length + pad, 8); head.writeUInt32LE(json.length, 12);
  return Buffer.concat([head, json, Buffer.alloc(pad), file]);
}
function zip(files: [string, Buffer | string][], lie: { size?: number; store?: boolean } = {}) {
  const local: Buffer[] = [], central: Buffer[] = []; let at = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content), packed = lie.store ? data : deflateRawSync(data), n = Buffer.from(name);
    const common = Buffer.alloc(26); common.writeUInt16LE(20, 0); common.writeUInt16LE(lie.store ? 0 : 8, 4); common.writeUInt32LE(crc32(data), 10); common.writeUInt32LE(packed.length, 14); common.writeUInt32LE(lie.size ?? data.length, 18); common.writeUInt16LE(n.length, 22);
    local.push(Buffer.from('PK\x03\x04'), common, n, packed);
    const c = Buffer.alloc(46); c.write('PK\x01\x02'); common.copy(c, 6, 0, 26); c.writeUInt32LE(at, 42); central.push(c, n);
    at += 30 + n.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22); end.write('PK\x05\x06'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, dir, end]);
}
const packageFiles = (v: string): [string, Buffer | string][] => [[EXE, `exe ${v}`], ['resources/app.asar', asar(v)], ['locales/en-US.pak', `pak ${v}`], ['ffmpeg.dll', `dll ${v}`], ...(v === '0.2.0' ? [] : [['new-in-this.dll', v] as [string, string]])];
const release = (v: string) => zip(packageFiles(v).map(([n, d]) => [`Holdout/${n}`, d]));
/** A Holdout folder at 0.2.0 with the user's own things in it. */
function install() {
  const target = join(temp(), 'Holdout');
  for (const [n, d] of packageFiles('0.2.0')) put(target, n, d);
  put(target, 'my notes.txt', 'keep me'); put(target, 'saves of mine/a.txt', 'and me');
  return target;
}

/** Virtual time: a wait passes at once. */
function virtual() { let t = 1_000_000; return { now: () => t, setTimeout: (f: () => void, ms: number) => { if (ms === LIMITS.stall) return null; t += ms; return setImmediate(f); }, clearTimeout: (h: unknown) => clearImmediate(h as NodeJS.Immediate) }; } // stall timers never fire
/** Real time, shortened, for the network: a stall is 40 ms. */
const quick = { now: Date.now, setTimeout: (f: () => void, ms: number) => setTimeout(f, Math.min(ms, 40)), clearTimeout: (h: unknown) => clearTimeout(h as NodeJS.Timeout) };
const env = (clock: Env['clock'] = virtual(), f: typeof fs = fs, lines: string[] = []): Env & { lines: string[] } => ({ fs: f, clock, lines, log: l => void lines.push(l) });

const chunks = async function* (b: Buffer, size = 100) { for (let i = 0; i < b.length; i += size) yield b.subarray(i, i + size); };
type Serve = (url: string, range: number | null) => { status: number; body?: AsyncIterable<Uint8Array>; headers?: Record<string, string> };
const server = (serve: Serve) => {
  const asked: { url: string; range: number | null }[] = [];
  const get: Get = async (url, headers) => {
    const range = headers.range ? Number(/^bytes=(\d+)-$/.exec(headers.range)![1]) : null; asked.push({ url, range });
    const r = serve(url, range); return { status: r.status, headers: r.headers ?? {}, body: r.body ?? chunks(Buffer.alloc(0)) };
  };
  return { get, asked };
};
const ranged = (data: Buffer) => (_url: string, range: number | null) => range === null ? { status: 200, body: chunks(data) } : { status: 206, headers: { 'content-range': `bytes ${range}-${data.length - 1}/${data.length}` }, body: chunks(data.subarray(range)) };
/** GitHub with one release. */
function github(version: string, over: { sha?: string; digest?: string; data?: Buffer; reply?: object } = {}) {
  const data = over.data ?? release(version);
  const reply = { tag_name: `v${version}`, draft: false, prerelease: false, assets: [{ name: ZIP, size: data.length, digest: over.digest ?? `sha256:${sha(data)}`, browser_download_url: 'https://evil.com/x' }, { name: `${ZIP}.sha256`, size: 90 }], ...over.reply };
  return server((url, range) => url.endsWith('/latest') ? { status: 200, body: chunks(Buffer.from(JSON.stringify(reply))) }
    : url.endsWith('.sha256') ? { status: 200, body: chunks(Buffer.from(`${over.sha ?? sha(data)}  ${ZIP}\n`)) } : ranged(data)(url, range));
}
async function fetch1(target: string, hub: ReturnType<typeof github>, e = env(), current = '0.2.0') {
  const states: State[] = [], gate = makeGate();
  await fetchUpdate(e, { get: hub.get, src: sources(null), target, current, gate, on: s => states.push(s) });
  return { last: states.at(-1)!, states, e };
}
/** A target with 9.0.0 downloaded and unpacked. */
async function ready(v = '9.0.0') { const target = install(); const r = await fetch1(target, github(v)); assert.equal(r.last.is, 'ready', r.e.lines.join('\n')); return target; }

/** Processes: the applier is pid 50. `newApp` says what the started new version does. */
function procs(target: string, newApp: 'ok' | 'dies' | 'hangs' = 'ok', alive: number[] = []) {
  const started: { exe: string; args: string[]; version: string | null; killed: boolean }[] = [], living = new Set(alive);
  const proc: Proc = {
    alive: pid => living.has(pid),
    spawn(exe, args) {
      let gone = false; const s = { exe, args, version: null as string | null, killed: false }; started.push(s);
      void asarVersion(fs, join(exe, '..', 'resources', 'app.asar')).then(v => { s.version = v; });
      if (args.includes('--holdout-updated')) { if (newApp === 'ok') fs.writeFileSync(paths(target).ok, 'x'); else if (newApp === 'dies') gone = true; }
      return { pid: 99, exited: () => gone, kill: () => { s.killed = true; gone = true; } };
    },
  };
  return { proc, started, living };
}
const apply = (target: string, p: Proc, e: Env = env(), version = '9.0.0', old = 7) => applyUpdate(e, p, { target, old, self: 50, version, args: ['--update-x'] });
const versionOf = (target: string) => asarVersion(fs, join(target, 'resources', 'app.asar'));
const isOld = async (target: string, before: Record<string, string>) => { assert.equal(await versionOf(target), '0.2.0'); const now = tree(target); delete now[HINT]; assert.deepEqual(now, before); };
const isNew = async (target: string) => {
  assert.equal(await versionOf(target), '9.0.0');
  for (const [n, d] of packageFiles('9.0.0')) assert.equal(tree(target)[n], sha(Buffer.from(d)), n);
  assert.equal(fs.readFileSync(join(target, 'my notes.txt'), 'utf8'), 'keep me'); assert.equal(fs.readFileSync(join(target, 'saves of mine', 'a.txt'), 'utf8'), 'and me');
};

test('versions compare by number, and only plain x.y.z', () => {
  assert.deepEqual(parseVersion('10.0.3'), [10, 0, 3]);
  for (const s of ['1.2', 'v1.2.3', '1.2.3-beta', '01.2.3', '1.2.3 ', '1.2.3.4', '', 5, null, '1.2.1e3']) assert.equal(parseVersion(s), null, String(s));
  for (const [a, b] of [['0.10.0', '0.9.9'], ['1.0.0', '0.99.99'], ['0.2.1', '0.2.0'], ['0.2.10', '0.2.9']]) { assert.ok(newer(a, b), `${a} > ${b}`); assert.ok(!newer(b, a)); }
  assert.ok(!newer('0.2.0', '0.2.0')); assert.ok(!newer('junk', '0.2.0')); assert.ok(!newer('9.0.0', 'junk'));
});

test('only a full, strictly newer release with both files counts', () => {
  const asset = { name: ZIP, size: 1000, digest: `sha256:${'a'.repeat(64)}` }, good = { tag_name: 'v0.3.0', draft: false, prerelease: false, assets: [asset, { name: `${ZIP}.sha256` }] };
  assert.deepEqual(readRelease(good, '0.2.0'), { version: '0.3.0', size: 1000, digest: 'a'.repeat(64) });
  assert.equal(readRelease({ ...good, assets: [{ name: ZIP, size: 1000 }, good.assets[1]] }, '0.2.0')?.digest, '');
  for (const bad of [null, 'x', {}, { ...good, draft: true }, { ...good, prerelease: true }, { ...good, draft: undefined }, { ...good, tag_name: '0.3.0' }, { ...good, tag_name: 'v0.3.0-rc1' }, { ...good, tag_name: 'v0.3.0/../..' },
    { ...good, tag_name: 'v0.2.0' }, { ...good, tag_name: 'v0.1.9' }, { ...good, assets: [asset] }, { ...good, assets: [good.assets[1]] }, { ...good, assets: 'no' },
    ...[0, -1, 1.5, '1000', LIMITS.zip + 1].map(size => ({ ...good, assets: [{ ...asset, size }, good.assets[1]] }))]) assert.equal(readRelease(bad, '0.2.0'), null, JSON.stringify(bad));
});

test('addresses are built here, and redirects stay on GitHub', () => {
  const s = sources(null);
  assert.equal(s.api, `https://api.github.com/repos/${REPO}/releases/latest`);
  assert.equal(s.file('1.2.3', ZIP), `https://github.com/${REPO}/releases/download/v1.2.3/${ZIP}`);
  for (const u of ['https://github.com/a', 'https://objects.githubusercontent.com/x?sig=1', 'https://release-assets.githubusercontent.com/x']) assert.ok(s.allow(u), u);
  for (const u of ['http://github.com/a', 'https://github.com.evil.com/', 'https://evilgithubusercontent.com/', 'https://githubusercontent.com.evil.com/', 'https://evil.com/?x=github.com', 'https://github.com:8443/', 'https://user@github.com/', 'https://api.github.com/x', 'file:///c:/x', 'http://127.0.0.1:80/', 'nonsense'])
    assert.ok(!s.allow(u), u);
});

test('another feed only by its own argument and only on this computer', () => {
  assert.equal(testFeed(['x.exe', '--update-feed=http://127.0.0.1:5123']), 'http://127.0.0.1:5123');
  for (const a of ['--update-feed=https://127.0.0.1:5', '--update-feed=http://localhost:5', '--update-feed=http://127.0.0.1', '--update-feed=http://127.0.0.1:0', '--update-feed=http://127.0.0.1:70000', '--update-feed=http://127.0.0.1:5/', '--update-feed=http://127.0.0.1:5@evil.com',
    '--update-feed=http://127.0.0.1.evil.com:5', '--update-feed=http://192.168.1.2:5', '--update-feed', 'http://127.0.0.1:5']) assert.equal(testFeed(['x.exe', a]), null, a);
  assert.equal(testFeed(['--update-feed=http://127.0.0.1:1', '--update-feed=http://127.0.0.1:2']), null);
  assert.equal(testFeed(['x.exe']), null);
  const s = sources('http://127.0.0.1:5123');
  assert.equal(s.api, `http://127.0.0.1:5123/repos/${REPO}/releases/latest`); assert.ok(s.file('1.0.0', ZIP).startsWith('http://127.0.0.1:5123/'));
  assert.ok(s.allow('http://127.0.0.1:5123/cdn')); for (const u of ['http://127.0.0.1:5124/', 'http://localhost:5123/', 'https://github.com/']) assert.ok(!s.allow(u), u);
});

/** Electron's request object, with a script of redirects. Like the real one, a redirect not followed during the event fails. */
function fakeRequest(redirects: string[]) {
  const seen = { followed: [] as string[], headers: {} as Record<string, string>, options: {} as Record<string, unknown>, aborted: false };
  const request = (options: object) => {
    seen.options = options as Record<string, unknown>; const e = new EventEmitter(); let follow = false;
    return Object.assign(e, {
      setHeader: (k: string, v: string) => { seen.headers[k] = v; }, followRedirect: () => { follow = true; }, abort: () => { seen.aborted = true; },
      end: () => void setImmediate(() => {
        for (const to of redirects) { follow = false; e.emit('redirect', 302, 'GET', to); if (seen.aborted) return; if (!follow) return void e.emit('error', new Error('Redirect was cancelled')); seen.followed.push(to); }
        e.emit('response', Object.assign(chunks(Buffer.from('hi')), { statusCode: 206, headers: { 'Content-Range': 'bytes 5-6/7' }, on() {} }));
      }),
    });
  };
  return { request, seen };
}
test('the network call follows only allowed redirects', async () => {
  const src = sources(null), good = fakeRequest(['https://objects.githubusercontent.com/a']);
  const res = await netGet(good.request, src.allow)('https://github.com/x', { range: 'bytes=5-' }, new AbortController().signal);
  assert.equal(res.status, 206); assert.equal(res.headers['content-range'], 'bytes 5-6/7'); assert.equal(good.seen.options.redirect, 'manual'); assert.equal(good.seen.headers.range, 'bytes=5-'); assert.equal(good.seen.followed.length, 1);
  for (const to of [['https://evil.com/a?token=1'], ['https://objects.githubusercontent.com/a', 'http://github.com/x'], Array(6).fill('https://github.com/loop')]) {
    const bad = fakeRequest(to);
    await assert.rejects(netGet(bad.request, src.allow)('https://github.com/x', {}, new AbortController().signal), /refused a redirect/); assert.ok(bad.seen.aborted); assert.ok(bad.seen.followed.length < to.length);
  }
});

const DATA = Buffer.from(Array.from({ length: 5000 }, (_, i) => i * 7 % 251)), want = { version: '9.0.0', size: DATA.length, sha: sha(DATA) };
function partial(bytes: number) { const p = paths(temp()); fs.mkdirSync(p.dir); if (bytes) { fs.writeFileSync(p.part, DATA.subarray(0, bytes)); fs.writeFileSync(p.meta, JSON.stringify({ version: want.version, sha: want.sha })); } return p; }

test('a download goes on where it stopped', async () => {
  const p = partial(1234), hub = server(ranged(DATA));
  await download(env(quick), hub.get, p, 'u', want, makeGate());
  assert.deepEqual(hub.asked, [{ url: 'u', range: 1234 }]); assert.equal(sha(fs.readFileSync(p.part)), want.sha);
});
test('a server that ignores Range, or answers another one, is not appended to', async () => {
  const p = partial(1234);
  await download(env(quick), server(() => ({ status: 200, body: chunks(DATA) })).get, p, 'u', want, makeGate());
  assert.equal(sha(fs.readFileSync(p.part)), want.sha);
  const q = partial(1234); let n = 0;
  await download(env(quick), server((u, range) => n++ ? ranged(DATA)(u, range) : { status: 206, headers: { 'content-range': 'bytes 0-4999/5000' }, body: chunks(DATA) }).get, q, 'u', want, makeGate());
  assert.equal(sha(fs.readFileSync(q.part)), want.sha);
});
test('a part of another release is thrown away', async () => {
  const p = partial(1234); fs.writeFileSync(p.meta, JSON.stringify({ version: '8.0.0', sha: 'x' }));
  const hub = server(ranged(DATA)); await download(env(quick), hub.get, p, 'u', want, makeGate());
  assert.equal(hub.asked[0].range, null); assert.equal(sha(fs.readFileSync(p.part)), want.sha);
});
test('a stall is given up and resumed, a dead line ends after a few tries', async () => {
  const p = partial(0), stop = () => new Promise<never>(() => {}); let n = 0;
  const hub = server((u, range) => n++ ? ranged(DATA)(u, range) : { status: 200, body: (async function* () { yield DATA.subarray(0, 300); await stop(); })() });
  await download(env(quick), hub.get, p, 'u', want, makeGate());
  assert.deepEqual(hub.asked.map(a => a.range), [null, 300]); assert.equal(sha(fs.readFileSync(p.part)), want.sha);
  const dead = server(() => ({ status: 206, headers: { 'content-range': 'bytes 100-4999/5000' }, body: (async function* () { await stop(); })() })), q = partial(100);
  await assert.rejects(download(env(quick), dead.get, q, 'u', want, makeGate()), /keeps failing/);
  assert.equal(dead.asked.length, LIMITS.fails); assert.equal(fs.statSync(q.part).size, 100, 'kept for the next start');
});
test('a slow download that keeps moving is not a stall', async () => {
  const p = partial(0), hub = server(() => ({ status: 200, body: (async function* () { for (let i = 0; i < DATA.length; i += 500) { await new Promise(r => setTimeout(r, 12)); yield DATA.subarray(i, i + 500); } })() }));
  await download(env(quick), hub.get, p, 'u', want, makeGate());
  assert.equal(hub.asked.length, 1);
});
test('more data than the release has is refused', async () => {
  const p = partial(0);
  await assert.rejects(download(env(quick), server(() => ({ status: 200, body: chunks(Buffer.concat([DATA, DATA])) })).get, p, 'u', want, makeGate()), /more data/);
  assert.ok(!fs.existsSync(p.part));
});
test('a game pauses the download and leaving it resumes', async () => {
  const p = partial(0), gate = makeGate(); let seen = 0;
  const hub = server((u, range) => ({ ...ranged(DATA)(u, range), body: (async function* () { for await (const c of chunks(DATA.subarray(range ?? 0))) { yield c; if (++seen === 5) gate.set(false); } })() }));
  const done = download(env(quick), hub.get, p, 'u', want, gate);
  await new Promise(r => setTimeout(r, 150));
  assert.equal(hub.asked.length, 1); assert.ok(fs.statSync(p.part).size < DATA.length, 'nothing more while playing');
  gate.set(true); await done;
  assert.equal(hub.asked.length, 2); assert.ok(hub.asked[1].range! > 0); assert.equal(sha(fs.readFileSync(p.part)), want.sha);
  assert.equal(describe({ is: 'download', version: '9.0.0', done: .5 }, true), 'Download of version 9.0.0 paused');
});

test('zip names that could escape or collide are refused', async () => {
  for (const n of ['Holdout/a.dll', 'Holdout/resources/app.asar', 'Holdout/x y/z.txt', 'Holdout/dir/']) assert.ok(safeEntry(n), n);
  const bad = ['a.dll', 'holdout/a', '/Holdout/a', 'Holdout/../a', 'Holdout/a/../../b', 'Holdout/./a', 'Holdout//a', 'Holdout/a\\..\\b', 'Holdout\\a', 'C:/Holdout/a', 'Holdout/C:/a', 'Holdout/a:stream', 'Holdout/..', 'Holdout/a./b', 'Holdout/a ', 'Holdout/nul', 'Holdout/x/COM1.txt', 'Holdout/.update/ready.json', 'Holdout/.UPDATE/x', 'Holdout/a\0b', 'Other/a'];
  const dir = temp(), z = join(dir, 'z.zip');
  for (const n of bad) { fs.writeFileSync(z, zip([['Holdout/ok', 'x'], [n, 'evil']])); await assert.rejects(zipEntries(fs, z), /not allowed/, JSON.stringify(n)); }
  fs.writeFileSync(z, zip([['Holdout/a', '1'], ['Holdout/A', '2']])); await assert.rejects(zipEntries(fs, z), /twice/);
  fs.writeFileSync(z, zip([['Holdout/a', '1']], { size: LIMITS.unpacked + 1 })); await assert.rejects(zipEntries(fs, z), /too much/);
  fs.writeFileSync(z, 'not a zip at all, sorry'); await assert.rejects(zipEntries(fs, z), /broken zip/);
  fs.writeFileSync(z, zip([['Holdout/a', 'x'.repeat(5000)]], { size: 10 })); await assert.rejects(extract(fs, z, join(dir, 'out'), await zipEntries(fs, z)), /larger than it says/);
  fs.writeFileSync(z, zip([['Holdout/s', 'stored']], { store: true })); await extract(fs, z, join(dir, 'out2'), await zipEntries(fs, z)); assert.equal(fs.readFileSync(join(dir, 'out2', 's'), 'utf8'), 'stored');
});

test('a newer release ends up unpacked and checked, with the app untouched', async () => {
  const target = install(), before = tree(target), hub = github('9.0.0'), { last, states } = await fetch1(target, hub);
  assert.deepEqual(last, { is: 'ready', version: '9.0.0', done: undefined });
  assert.ok(states.some(s => s.is === 'download')); assert.deepEqual(tree(target), before);
  assert.ok(hub.asked.every(a => a.url.startsWith('https://api.github.com/') || a.url.startsWith(`https://github.com/${REPO}/`)), 'never the reply\'s own addresses');
  const p = paths(target); assert.ok(!fs.existsSync(p.part));
  assert.equal((await staged(env(), p, '0.2.0'))?.version, '9.0.0');
  assert.equal(await staged(env(), p, '9.0.0'), null, 'never the same or an older one');
  const again = github('9.0.0'); assert.equal((await fetch1(target, again)).last.is, 'ready'); assert.equal(again.asked.length, 1);
  fs.appendFileSync(join(p.next, 'Holdout', 'ffmpeg.dll'), '!'); assert.equal(await staged(env(), p, '0.2.0'), null, 'changed since unpacking');
  fs.rmSync(join(p.next, 'Holdout', 'ffmpeg.dll')); assert.equal(await staged(env(), p, '0.2.0'), null, 'half there');
});
test('a wrong checksum deletes the download', async () => {
  for (const over of [{ sha: 'b'.repeat(64), digest: `sha256:${'b'.repeat(64)}` }, { digest: `sha256:${'c'.repeat(64)}` }]) {
    const target = install(), hub = github('9.0.0', over), { last } = await fetch1(target, hub), p = paths(target);
    assert.equal(last.is, 'mismatch'); assert.ok(!fs.existsSync(p.part) && !fs.existsSync(p.ready) && !fs.existsSync(p.next));
    assert.ok(hub.asked.filter(a => a.url.endsWith('.zip')).length <= 1, 'not again before the next start');
  }
});
test('offline, rate limited or nonsense: a small line and nothing else', async () => {
  for (const get of [async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); }, server(() => ({ status: 403 })).get, server(() => ({ status: 200, body: chunks(Buffer.from('<html>')) })).get, server(() => ({ status: 200, body: chunks(Buffer.alloc(2e6), 65536) })).get] as Get[]) {
    const target = install(), before = tree(target, ''), states: State[] = [];
    await fetchUpdate(env(), { get, src: sources(null), target, current: '0.2.0', gate: makeGate(), on: s => states.push(s) });
    assert.equal(states.at(-1)?.is, 'offline'); assert.deepEqual(tree(target, ''), before);
  }
});
test('a folder that cannot be written to, or a full disk, is said plainly', async () => {
  const target = install(); fs.writeFileSync(join(target, '.update'), 'in the way');
  const a = await fetch1(target, github('9.0.0')); assert.equal(a.last.is, 'unwritable'); assert.match(describe(a.last, false), /by hand from github\.com/);
  const full = { ...fs, promises: { ...fs.promises, statfs: async () => ({ bavail: 1, bsize: 10 }) } } as unknown as typeof fs;
  const hub = github('9.0.0'), b = await fetch1(install(), hub, env(virtual(), full));
  assert.equal(b.last.is, 'space'); assert.equal(hub.asked.length, 1);
});

test('the swap takes the new version and keeps what is the user\'s', async () => {
  const target = await ready(), { proc, started } = procs(target, 'ok'), p = paths(target);
  assert.equal(await apply(target, proc), 'ok'); await isNew(target);
  assert.equal(started.length, 1); assert.equal(started[0].exe, join(target, EXE)); assert.deepEqual(started[0].args, ['--holdout-updated', '--update-x']);
  assert.ok(!fs.existsSync(p.hint));
  await confirm(env(), proc, target, '9.0.0');
  assert.deepEqual(fs.readdirSync(p.dir), [], 'backup and staging are gone');
});
for (const how of ['dies', 'hangs'] as const) test(`a new version that ${how === 'dies' ? 'closes' : 'never shows its home screen'} is rolled back and not tried again`, async () => {
  const target = await ready(), before = tree(target), { proc, started } = procs(target, how), p = paths(target), e = env();
  assert.equal(await apply(target, proc, e), 'rolledback'); await isOld(target, before);
  assert.equal(started.length, 2); assert.equal(started[0].killed, how === 'hangs'); assert.deepEqual(started[1].args, ['--update-x']); assert.ok(e.lines.includes('rolled back'));
  assert.equal(await startup(env(), proc, { target, current: '0.2.0', updated: false }), 'run');
  assert.ok(!fs.existsSync(p.next) && !fs.existsSync(p.backup) && !fs.existsSync(p.trash));
  const hub = github('9.0.0'), again = await fetch1(target, hub); assert.equal(again.last.is, 'failed'); assert.equal(hub.asked.length, 1);
  assert.equal((await fetch1(target, github('9.0.1'))).last.is, 'ready', 'a newer one is tried');
});
test('a failed copy leaves the old version and starts it', async () => {
  const target = await ready(), before = tree(target), { proc, started } = procs(target);
  const broken = { ...fs, promises: { ...fs.promises, copyFile: async () => { throw Object.assign(new Error('disk full'), { code: 'ENOSPC' }); } } } as unknown as typeof fs;
  assert.equal(await apply(target, proc, env(virtual(), broken)), 'rolledback'); await isOld(target, before);
  assert.equal(started.length, 1); assert.equal((await startup(env(), proc, { target, current: '0.2.0', updated: false })), 'run');
});
test('a file that stays locked is waited for, then everything is put back', async () => {
  for (const [times, result] of [[5, 'ok'], [1000, 'rolledback']] as const) {
    const target = await ready(), before = tree(target), { proc } = procs(target); let n = 0;
    const locked = { ...fs, promises: { ...fs.promises, rename: async (a: string, b: string) => { if (a === join(target, 'resources') && n++ < times) throw Object.assign(new Error('locked'), { code: 'EPERM' }); return fs.promises.rename(a, b); } } } as unknown as typeof fs;
    assert.equal(await apply(target, proc, env(virtual(), locked)), result);
    if (result === 'ok') await isNew(target); else await isOld(target, before);
  }
});
test('nothing moves while the old version is still open', async () => {
  const target = await ready(), before = tree(target), { proc, started } = procs(target, 'ok', [7]);
  assert.equal(await apply(target, proc), 'busy'); await isOld(target, before); assert.equal(started.length, 0); assert.ok(!fs.existsSync(paths(target).journal));
});
test('only an older Holdout is written over, and only by the staged version', async () => {
  const target = await ready(), { proc } = procs(target);
  assert.equal(await apply(target, proc, env(), '8.0.0'), 'invalid');
  fs.writeFileSync(join(target, 'resources', 'app.asar'), asar('9.0.1')); const before = tree(target);
  assert.equal(await apply(target, proc), 'invalid'); assert.deepEqual(tree(target), before);
});

/** The disk as a power cut leaves it: rename number `k` never happens, nor anything after it. */
function cutAt(k: number) {
  let n = 0, dead = false;
  const promises = Object.fromEntries(Object.entries(fs.promises).filter(([, f]) => typeof f === 'function').map(([name, f]) => [name, async (...a: unknown[]) => {
    if (name === 'rename' && ++n === k) dead = true;
    if (dead) throw new Error('power cut');
    return (f as (...a: unknown[]) => unknown)(...a);
  }]));
  return { fs: { ...fs, promises } as unknown as typeof fs, happened: () => dead };
}
test('a power cut at any rename is finished or undone by whichever exe starts next', async () => {
  const seen = new Set<string>(); let k = 1;
  for (; k < 60; k++) for (const second of ['ok', 'dies'] as const) {
    const target = await ready(), before = tree(target), disk = cutAt(k), p = paths(target);
    const first = await apply(target, procs(target).proc, env(virtual(), disk.fs)).catch(() => 'died');
    if (!disk.happened()) { assert.equal(first, 'ok'); assert.ok(k > 10); assert.ok(seen.has('apply') && seen.has('run'), [...seen].join()); return; }
    // 'next start': what the installed exe does, and the staged exe run by hand does the same through applyUpdate
    const { proc } = procs(target, second), action = await startup(env(), proc, { target, current: await versionOf(target) ?? '0.2.0', updated: false });
    seen.add(action);
    if (action === 'apply') {
      const result = await apply(target, proc, env(), '9.0.0', 0);
      if (second === 'ok') { assert.equal(result, 'ok', `cut ${k}`); await isNew(target); } else { assert.equal(result, 'rolledback', `cut ${k}`); await isOld(target, before); }
    } else if (await versionOf(target) === '9.0.0') { await isNew(target); await confirm(env(), proc, target, '9.0.0'); assert.deepEqual(fs.readdirSync(p.dir), [], `cut ${k}`); }
    else await isOld(target, before);
  }
  assert.fail('never finished');
});
test('while an update is running, another start steps aside; the one it started goes on', async () => {
  const target = await ready(), p = paths(target);
  fs.writeFileSync(p.journal, JSON.stringify({ phase: 'started', pid: 50, time: 1_000_000, from: '0.2.0', to: '9.0.0', names: [], had: [] }));
  const { proc } = procs(target, 'ok', [50]);
  assert.equal(await startup(env(), proc, { target, current: '0.2.0', updated: false }), 'exit');
  assert.equal(await startup(env(), proc, { target, current: '9.0.0', updated: false }), 'exit');
  assert.equal(await startup(env(), proc, { target, current: '9.0.0', updated: true }), 'run');
  assert.equal(await apply(target, proc, env(), '9.0.0', 0).then(r => r), 'ok', 'its own pid is not another update');
});
test('a ready update is applied at the next start, but not for ever', async () => {
  const target = await ready(), { proc } = procs(target), p = paths(target);
  for (let i = 0; i < LIMITS.tries; i++) {
    assert.equal(await startup(env(), proc, { target, current: '0.2.0', updated: false }), 'apply', `start ${i}`);
    const r = JSON.parse(fs.readFileSync(p.ready, 'utf8')); fs.writeFileSync(p.ready, JSON.stringify({ ...r, tries: r.tries + 1 }));
  }
  assert.equal(await startup(env(), proc, { target, current: '0.2.0', updated: false }), 'run');
  assert.equal(JSON.parse(fs.readFileSync(p.failed, 'utf8')).version, '9.0.0');
  await cleanup(env(), p, '9.0.1'); assert.ok(!fs.existsSync(p.failed), 'forgotten once past it');
});
test('handing over waits for the staged exe to take charge, and gives up on one that does not', async () => {
  const target = await ready(), p = paths(target); let args: string[] = [], exe = '';
  const takes: Proc = { alive: () => true, spawn: (x, a) => { exe = x; args = a; fs.writeFileSync(p.journal, JSON.stringify({ phase: 'copying', pid: 61, time: 0, from: '', to: '9.0.0', names: [], had: [] })); return { pid: 61, exited: () => false, kill() {} }; } };
  assert.equal(await handOver(env(), takes, { target, self: 7, args: ['--update-x'] }), true);
  assert.equal(exe, join(p.next, 'Holdout', EXE)); assert.deepEqual(args, ['--holdout-apply', `--holdout-target=${target}`, '--holdout-old=7', '--update-x']);
  assert.deepEqual(parseApply([exe, ...args], join(p.next, 'Holdout'), 61), { target, old: 7 });
  fs.rmSync(p.journal);
  assert.equal(await handOver(env(), { alive: () => false, spawn: () => ({ pid: 62, exited: () => true, kill() {} }) }, { target, self: 7, args: [] }), false);
  assert.equal(JSON.parse(fs.readFileSync(p.failed, 'utf8')).version, '9.0.0'); assert.ok(!fs.existsSync(p.ready));
});

test('apply arguments are checked against where the exe really is', () => {
  const target = join(tmpdir(), 'Games', 'Holdout'), dir = join(target, '.update', 'new', 'Holdout');
  const args = (t = target, old = '123') => ['x', '--holdout-apply', `--holdout-target=${t}`, `--holdout-old=${old}`];
  assert.deepEqual(parseApply(args(), dir, 5), { target, old: 123 });
  assert.equal(parseApply(['x'], target, 5), null); assert.equal(parseApply(['x', '--smoke'], target, 5), null);
  assert.deepEqual(parseApply(['x'], dir, 5), { target, old: 0 }, 'run by hand');
  for (const a of [args(join(target, '..')), args(tmpdir()), args(`${target}${sep}.`), args('Holdout'), args(target, '0'), args(target, '5'), args(target, '-1'), args(target, '12x'), args(target, ''), ['x', '--holdout-apply'], args().slice(0, 3), [...args(), `--holdout-old=9`], ['x', `--holdout-target=${target}`, '--holdout-old=9', '--holdout-applyx']])
    assert.ok('error' in parseApply(a, dir, 5)!, a.join(' '));
  assert.ok('error' in parseApply(args(), target, 5)!, 'not from a staged copy');
  assert.deepEqual(parseApply(args(target.toUpperCase()), dir, 5, true), { target, old: 123 }, 'Windows ignores case');
});

test('the version comes from the packed archive itself', async () => {
  const f = join(temp(), 'app.asar'); fs.writeFileSync(f, asar('1.2.3')); assert.equal(await asarVersion(fs, f), '1.2.3');
  for (const bad of ['', 'xxxxxxxxxxxxxxxxxxxxxxxx', asar('latest')]) { fs.writeFileSync(f, bad); assert.equal(await asarVersion(fs, f), null); }
});

test('the log stays small', () => {
  const file = join(temp(), 'sub', 'update.log'), log = logger(fs, file);
  for (let i = 0; i < 3000; i++) log(`line ${i} ${'x'.repeat(60)}\nsecond`);
  assert.ok(fs.statSync(file).size < 70_000); assert.match(fs.readFileSync(file, 'utf8'), /line 2999/);
});
