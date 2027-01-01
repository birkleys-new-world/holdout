// The updater: ask GitHub for a newer release, download and check it, unpack it next to the app, and swap it in, putting the
// old version back if the new one does not come up. No Electron here: files, network, clock and processes are passed in, so
// test/update.test.ts can drive it. The app passes 'original-fs': Electron's own fs treats app.asar as a folder.
//
// Everything lives in <Holdout folder>/.update, so each rename stays on one drive:
//   download.zip.part, download.json  the download so far
//   stage.tmp -> new/Holdout + ready.json (written last)  the unpacked version and the checksum of every file
//   incoming/  a second copy, made while the app is untouched;  backup/  the old items;  trash/
//   journal.json  what a swap is doing, ok  the new version came up, failed.json  a version not to try again
import { createHash } from 'node:crypto';
import type * as NodeFs from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { crc32, createInflateRaw } from 'node:zlib';

export const REPO = 'birkleys-new-world/holdout', ZIP = 'Holdout-windows-x64.zip', EXE = 'Holdout.exe';
export const RELEASES = `github.com/${REPO}/releases`, HINT = 'If Holdout will not start.txt';
export const LIMITS = { zip: 600e6, unpacked: 1.5e9, entries: 5000, stall: 30_000, fails: 5, okWait: 90_000, oldWait: 60_000, tries: 3 };

type Fs = typeof NodeFs;
export type Res = { status: number; headers: Record<string, string>; body: AsyncIterable<Uint8Array> };
export type Get = (url: string, headers: Record<string, string>, signal: AbortSignal) => Promise<Res>;
export type Clock = { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(t: unknown): void };
export type Env = { fs: Fs; clock: Clock; log(line: string): void };
export type Child = { pid?: number; exited(): boolean; kill(): void };
export type Proc = { alive(pid: number): boolean; spawn(exe: string, args: string[], cwd: string): Child };
const sleep = (clock: Clock, ms: number) => new Promise<void>(r => void clock.setTimeout(r, ms));
const why = (e: unknown) => e instanceof Error ? e.message : String(e);

// --- versions, the reply and addresses ---
export function parseVersion(s: unknown): number[] | null {
  const m = typeof s === 'string' ? /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.exec(s) : null;
  return m ? m.slice(1).map(Number) : null;
}
export function newer(a: unknown, than: unknown) {
  const x = parseVersion(a), y = parseVersion(than); if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
export type Release = { version: string; size: number; digest: string };
/** The release in GitHub's reply if it is a full release strictly newer than `current`, else null. Its addresses are never used. */
export function readRelease(reply: unknown, current: string): Release | null {
  const r = reply as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  if (!r || typeof r.tag_name !== 'string' || !r.tag_name.startsWith('v') || r.draft !== false || r.prerelease !== false || !Array.isArray(r.assets)) return null;
  const version = r.tag_name.slice(1); if (!newer(version, current)) return null;
  const asset = (name: string) => (r.assets as { name?: unknown; size?: unknown; digest?: unknown }[]).find(a => a?.name === name);
  const zip = asset(ZIP), size = zip?.size, digest = /^sha256:([0-9a-f]{64})$/.exec(String(zip?.digest ?? ''))?.[1] ?? '';
  return asset(`${ZIP}.sha256`) && typeof size === 'number' && Number.isInteger(size) && size > 0 && size <= LIMITS.zip ? { version, size, digest } : null;
}
/** Another release feed, for the update test only: one explicit argument naming a port on this computer, nothing else. */
export function testFeed(argv: readonly string[]): string | null {
  const given = argv.filter(a => a.startsWith('--update-feed')); if (given.length !== 1) return null;
  const m = /^--update-feed=(http:\/\/127\.0\.0\.1:([1-9]\d{0,4}))$/.exec(given[0]);
  return m && Number(m[2]) <= 65535 ? m[1] : null;
}
export function sources(feed: string | null) {
  return {
    api: `${feed ?? 'https://api.github.com'}/repos/${REPO}/releases/latest`,
    file: (version: string, name: string) => `${feed ?? 'https://github.com'}/${REPO}/releases/download/v${version}/${name}`,
    /** Where a redirect may lead. */
    allow(to: string) {
      let u: URL; try { u = new URL(to); } catch { return false; }
      if (u.username || u.password) return false;
      return feed ? u.origin === feed : u.protocol === 'https:' && !u.port && (u.hostname === 'github.com' || u.hostname.endsWith('.githubusercontent.com'));
    },
  };
}

// --- the network ---
export type NetRequest = {
  setHeader(name: string, value: string): void; followRedirect(): void; abort(): void; end(): void;
  on(event: string, listener: (...args: any[]) => void): unknown;
};
/** Over Electron's net.request, which uses the system's proxy. net.fetch can't check redirects: it only follows all or none. */
export function netGet(request: (options: { url: string; redirect: 'manual'; credentials: 'omit'; cache: 'no-store' }) => NetRequest, allow: (url: string) => boolean): Get {
  return (url, headers, signal) => new Promise((ok, bad) => {
    if (signal.aborted) return bad(signal.reason);
    const req = request({ url, redirect: 'manual', credentials: 'omit', cache: 'no-store' }); let hops = 0;
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    req.on('redirect', (_status: number, _method: string, to: string) => {
      if (++hops <= 5 && allow(to)) return req.followRedirect(); // must be called right here, or the request is cancelled
      bad(new Error(`refused a redirect to ${String(to).split('?')[0].slice(0, 200)}`)); req.abort();
    });
    req.on('response', (res: AsyncIterable<Uint8Array> & { statusCode: number; headers: Record<string, string | string[]>; on(e: 'error', f: () => void): unknown }) => {
      res.on('error', () => {}); // also raised by the reading loop
      ok({ status: res.statusCode, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k.toLowerCase(), String(v)])), body: res });
    });
    req.on('error', bad); req.on('abort', () => bad(new Error('aborted')));
    signal.addEventListener('abort', () => { bad(signal.reason); req.abort(); }, { once: true });
    req.end();
  });
}

/** Holds the download and unpacking while a game is on. */
export function makeGate() {
  const PAUSED = new Error('paused'); let paused = false, waiting: (() => void)[] = [], current: AbortController | null = null;
  return {
    get paused() { return paused; },
    set(on: boolean) { paused = !on; if (paused) current?.abort(PAUSED); else { waiting.forEach(f => f()); waiting = []; } },
    wait: () => paused ? new Promise<void>(r => waiting.push(r)) : Promise.resolve(),
    controller() { current = new AbortController(); if (paused) current.abort(PAUSED); return current; },
    wasPause: (c: AbortController) => c.signal.reason === PAUSED,
  };
}
export type Gate = ReturnType<typeof makeGate>;

/** One request. Fails when nothing arrives for `LIMITS.stall`, however long the whole takes. `start` returns what takes the chunks. */
async function receive(clock: Clock, get: Get, url: string, headers: Record<string, string>, ac: AbortController, start: (res: Res) => Promise<(chunk: Uint8Array) => unknown>) {
  let timer: unknown;
  const dead = new Promise<never>((_, bad) => ac.signal.addEventListener('abort', () => bad(ac.signal.reason), { once: true })); dead.catch(() => {});
  const wait = () => { clock.clearTimeout(timer); timer = clock.setTimeout(() => ac.abort(new Error('stalled')), LIMITS.stall); };
  try {
    wait(); const res = await Promise.race([get(url, headers, ac.signal), dead]), take = await start(res), body = res.body[Symbol.asyncIterator]();
    for (;;) {
      wait(); const next = await Promise.race([body.next(), dead]); if (next.done) break;
      clock.clearTimeout(timer); await take(next.value);
    }
  } finally { clock.clearTimeout(timer); ac.abort(new Error('done')); }
}
/** A small text reply, size capped. */
export async function getText(clock: Clock, get: Get, url: string, cap: number) {
  const parts: Uint8Array[] = []; let size = 0;
  await receive(clock, get, url, { accept: 'application/vnd.github+json, text/plain, */*' }, new AbortController(), async res => {
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    return chunk => { if ((size += chunk.length) > cap) throw new Error('reply too large'); parts.push(chunk); };
  });
  return Buffer.concat(parts).toString('utf8');
}

// --- files ---
export function paths(target: string) {
  const dir = join(target, '.update'), at = (name: string) => join(dir, name);
  return { target, dir, part: at('download.zip.part'), meta: at('download.json'), stage: at('stage.tmp'), next: at('new'), ready: at('ready.json'), incoming: at('incoming'), backup: at('backup'), trash: at('trash'), journal: at('journal.json'), ok: at('ok'), failed: at('failed.json'), hint: join(target, HINT) };
}
export type Paths = ReturnType<typeof paths>;
const stat = async (fs: Fs, path: string) => { try { return await fs.promises.lstat(path); } catch { return null; } };
/** Removes a file or folder. What is in use stays for the next start. */
export async function remove(fs: Fs, path: string): Promise<boolean> {
  const s = await stat(fs, path); if (!s) return true;
  let gone = true;
  try {
    if (!s.isDirectory()) await fs.promises.unlink(path);
    else { for (const name of await fs.promises.readdir(path)) gone = await remove(fs, join(path, name)) && gone; await fs.promises.rmdir(path); }
  } catch { return false; }
  return gone;
}
function readJson<T>(fs: Fs, path: string): T | null { try { return JSON.parse(String(fs.readFileSync(path))) as T; } catch { return null; } }
/** Written whole or not at all, and on the disk before we go on. */
async function writeJson(fs: Fs, path: string, value: unknown) {
  const h = await fs.promises.open(`${path}.tmp`, 'w');
  try { await h.writeFile(JSON.stringify(value)); await h.sync(); } finally { await h.close(); }
  await retry(undefined, () => fs.promises.rename(`${path}.tmp`, path));
}
/** Windows keeps files locked for a moment after a program ends, and virus scanners open new ones. */
async function retry(clock: Clock | undefined, run: () => Promise<unknown>) {
  for (let i = 0; ; i++) {
    try { return await run(); } catch (e) {
      if (i >= 40 || !['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await (clock ? sleep(clock, 500) : new Promise(r => setTimeout(r, 100)));
    }
  }
}
async function hashFile(fs: Fs, path: string, gate?: Gate) {
  const h = await fs.promises.open(path, 'r'), hash = createHash('sha256'), buf = Buffer.alloc(1 << 20);
  try { for (;;) { await gate?.wait(); const { bytesRead } = await h.read(buf, 0, buf.length, null); if (!bytesRead) return hash.digest('hex'); hash.update(buf.subarray(0, bytesRead)); } } finally { await h.close(); }
}
/** The version in a packed app's app.asar, read from the archive's own index. */
export async function asarVersion(fs: Fs, asar: string): Promise<string | null> {
  try {
    const h = await fs.promises.open(asar, 'r');
    try {
      const read = async (at: number, size: number) => { const b = Buffer.alloc(size); if ((await h.read(b, 0, size, at)).bytesRead !== size) throw new Error('short'); return b; };
      const head = await read(0, 16), length = head.readUInt32LE(12); if (length > 20e6) return null;
      const entry = JSON.parse(String(await read(16, length))).files['package.json'];
      if (!(entry.size <= 1e5)) return null;
      const version: unknown = JSON.parse(String(await read(8 + head.readUInt32LE(4) + Number(entry.offset), entry.size))).version;
      return parseVersion(version) ? version as string : null;
    } finally { await h.close(); }
  } catch { return null; }
}
const appVersion = (fs: Fs, folder: string) => asarVersion(fs, join(folder, 'resources', 'app.asar'));

// --- the download ---
/** Fetches into `p.part`, going on from what is there. */
export async function download(env: Env, get: Get, p: Paths, url: string, want: { version: string; size: number; sha: string }, gate: Gate, progress: (done: number) => void = () => {}) {
  const { fs, clock } = env, old = readJson<{ version?: string; sha?: string }>(fs, p.meta);
  if (old?.version !== want.version || old?.sha !== want.sha) { await remove(fs, p.part); await writeJson(fs, p.meta, { version: want.version, sha: want.sha }); }
  for (let fails = 0; ;) {
    await gate.wait();
    let have = (await stat(fs, p.part))?.size ?? 0;
    if (have > want.size) { await remove(fs, p.part); have = 0; }
    if (have === want.size) return;
    const before = have, ac = gate.controller(); let file: NodeFs.promises.FileHandle | null = null, tooBig = false;
    progress(have / want.size);
    try {
      await receive(clock, get, url, have ? { range: `bytes=${have}-` } : {}, ac, async res => {
        const from = /^bytes (\d+)-/.exec(res.headers['content-range'] ?? '');
        if (res.status === 206 && from && Number(from[1]) === have) file = await fs.promises.open(p.part, 'a');
        else if (res.status === 200) { have = 0; file = await fs.promises.open(p.part, 'w'); } // the server ignored the range
        else { if (res.status === 206 || res.status === 416) await remove(fs, p.part); throw new Error(`HTTP ${res.status}`); }
        return async chunk => {
          if (have + chunk.length > want.size) { tooBig = true; throw new Error('more data than the release has'); }
          await file!.writeFile(chunk); have += chunk.length; progress(have / want.size);
        };
      });
    } catch (e) {
      if (gate.wasPause(ac)) continue;
      env.log(`download interrupted at ${have} of ${want.size}: ${why(e)}`);
      if (tooBig) { await (file as NodeFs.promises.FileHandle | null)?.close(); file = null; await remove(fs, p.part); throw e; }
    } finally { await (file as NodeFs.promises.FileHandle | null)?.close(); }
    const now = (await stat(fs, p.part))?.size ?? 0;
    if (now === want.size) return;
    fails = now > before ? 0 : fails + 1;
    if (fails >= LIMITS.fails) throw new Error('the download keeps failing');
    await sleep(clock, 2000 * (fails + 1));
  }
}

// --- unpacking ---
export type Entry = { name: string; method: number; packed: number; size: number; crc: number; at: number };
/** Refuses any name that could land outside Holdout/, or that Windows would read as another one. */
export function safeEntry(name: string) {
  if (!name.startsWith('Holdout/') || /[\\:*?"<>|\x00-\x1f]/.test(name)) return false;
  const parts = name.replace(/\/$/, '').split('/').slice(1);
  return parts.every(s => s !== '' && !/[. ]$/.test(s) && !/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) && parts[0]?.toLowerCase() !== '.update';
}
/** The zip's index, every entry checked before any is written. */
export async function zipEntries(fs: Fs, zip: string): Promise<Entry[]> {
  const h = await fs.promises.open(zip, 'r');
  try {
    const total = (await h.stat()).size;
    const read = async (at: number, size: number) => { const b = Buffer.alloc(size); if (at < 0 || at + size > total || (await h.read(b, 0, size, at)).bytesRead !== size) throw new Error('broken zip'); return b; };
    const tail = await read(Math.max(0, total - 65_557), Math.min(total, 65_557)), end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0 || end + 22 > tail.length) throw new Error('broken zip');
    const count = tail.readUInt16LE(end + 10), length = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (count > LIMITS.entries || length > 4e6) throw new Error('zip has too many entries');
    const dir = await read(start, length), entries: Entry[] = [], seen = new Set<string>(); let at = 0, unpacked = 0;
    for (let i = 0; i < count; i++) {
      if (at + 46 > dir.length || dir.readUInt32LE(at) !== 0x02014b50) throw new Error('broken zip');
      const flags = dir.readUInt16LE(at + 8), method = dir.readUInt16LE(at + 10), crc = dir.readUInt32LE(at + 16), packed = dir.readUInt32LE(at + 20), size = dir.readUInt32LE(at + 24);
      const nameLength = dir.readUInt16LE(at + 28), local = dir.readUInt32LE(at + 42), name = dir.toString('utf8', at + 46, at + 46 + nameLength);
      at += 46 + nameLength + dir.readUInt16LE(at + 30) + dir.readUInt16LE(at + 32);
      if (!safeEntry(name)) throw new Error(`zip entry not allowed: ${JSON.stringify(name.slice(0, 200))}`);
      const key = name.replace(/\/$/, '').toLowerCase(); if (seen.has(key)) throw new Error(`zip entry twice: ${key}`); seen.add(key);
      if ((unpacked += size) > LIMITS.unpacked) throw new Error('zip unpacks to too much');
      if (name.endsWith('/')) continue;
      if (flags & 1 || (method !== 0 && method !== 8)) throw new Error('zip entry of an unknown kind');
      const head = await read(local, 30); if (head.readUInt32LE(0) !== 0x04034b50) throw new Error('broken zip');
      const data = local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28); if (data + packed > start) throw new Error('broken zip');
      entries.push({ name: name.slice('Holdout/'.length), method, packed, size, crc, at: data });
    }
    return entries;
  } finally { await h.close(); }
}
export type Ready = { version: string; tries: number; files: [path: string, size: number, sha: string][] };
/** Unpacks into `dest` (the Holdout folder's contents). zlib inflates off the window's thread, a chunk at a time. */
export async function extract(fs: Fs, zip: string, dest: string, entries: Entry[], gate = makeGate()): Promise<Ready['files']> {
  const input = await fs.promises.open(zip, 'r'), files: Ready['files'] = [];
  try {
    for (const e of entries) {
      const path = join(dest, ...e.name.split('/')); await fs.promises.mkdir(dirname(path), { recursive: true });
      const out = await fs.promises.open(path, 'wx'), hash = createHash('sha256'); let size = 0, crc = 0;
      const source = async function* () {
        for (let done = 0; done < e.packed;) {
          await gate.wait(); const b = Buffer.alloc(Math.min(1 << 18, e.packed - done)), { bytesRead } = await input.read(b, 0, b.length, e.at + done);
          if (!bytesRead) throw new Error('broken zip'); done += bytesRead; yield b.subarray(0, bytesRead);
        }
      };
      const sink = async (chunks: AsyncIterable<Buffer>) => {
        for await (const chunk of chunks) { if ((size += chunk.length) > e.size) throw new Error('zip entry larger than it says'); hash.update(chunk); crc = crc32(chunk, crc); await out.writeFile(chunk); }
      };
      try { await (e.method ? pipeline(Readable.from(source()), createInflateRaw(), sink) : pipeline(Readable.from(source()), sink)); } finally { await out.close(); }
      if (size !== e.size || crc >>> 0 !== e.crc) throw new Error(`zip entry broken: ${e.name}`);
      files.push([e.name, size, hash.digest('hex')]);
    }
  } finally { await input.close(); }
  return files;
}
/** True if every listed file is there under `folder`, whole. */
async function intact(fs: Fs, folder: string, files: Ready['files'], gate?: Gate) {
  for (const [name, size, sha] of files) {
    const path = join(folder, ...name.split('/'));
    if ((await stat(fs, path))?.size !== size || await hashFile(fs, path, gate) !== sha) return false;
  }
  return true;
}
function readReady(fs: Fs, p: Paths): Ready | null {
  const r = readJson<Ready>(fs, p.ready);
  const ok = !!r && !!parseVersion(r.version) && Array.isArray(r.files) && r.files.every(f => Array.isArray(f) && typeof f[0] === 'string' && safeEntry(`Holdout/${f[0]}`)) && [EXE, 'resources/app.asar'].every(n => r.files.some(f => f[0] === n));
  return ok ? r : null;
}
export const failedVersion = (fs: Fs, p: Paths) => readJson<{ version?: string }>(fs, p.failed)?.version ?? '';
async function markFailed(env: Env, p: Paths, version: string) {
  env.log(`version ${version} failed and will not be tried again`);
  try { await writeJson(env.fs, p.failed, { version }); await remove(env.fs, p.ready); } catch (e) { env.log(`could not note it: ${why(e)}`); }
}
/** The unpacked version if it is newer, not a failed one and every file is still as unpacked (it may have been left half done). */
export async function staged(env: Env, p: Paths, current: string, gate?: Gate): Promise<Ready | null> {
  const r = readReady(env.fs, p), folder = join(p.next, 'Holdout');
  if (!r || !newer(r.version, current) || r.version === failedVersion(env.fs, p)) return null;
  return await intact(env.fs, folder, r.files, gate) && await appVersion(env.fs, folder) === r.version ? r : null;
}

// --- check and fetch ---
export type State = { is: 'idle' | 'none' | 'offline' | 'download' | 'unpack' | 'ready' | 'unwritable' | 'space' | 'mismatch' | 'failed' | 'broken'; version?: string; done?: number };
export function describe({ is, version, done }: State, paused: boolean): string {
  if (is === 'download') return paused ? `Download of version ${version} paused` : `Downloading version ${version}: ${Math.floor((done ?? 0) * 100)}%`;
  const byHand = `Download it by hand from ${RELEASES}`;
  return {
    idle: '', none: '', offline: 'Could not check for an update.', unpack: `Preparing version ${version}`, ready: `Version ${version} is ready`,
    unwritable: `Version ${version} is out, but the Holdout folder can't be written to. ${byHand}`,
    space: `Version ${version} is out, but there is not enough free disk space. Free some, or ${byHand.replace('D', 'd')}`,
    mismatch: `The download of version ${version} was damaged. It will be tried again next time.`,
    failed: `Version ${version} did not work on this PC, so you still have the old one. A later version will be tried.`,
    broken: `Version ${version} could not be downloaded or unpacked. It will be tried again next time.`,
  }[is];
}
/** One round, once per start: ask, download, check, unpack. Never throws. */
export async function fetchUpdate(env: Env, o: { get: Get; src: ReturnType<typeof sources>; target: string; current: string; gate: Gate; on(state: State): void }) {
  const { fs, clock } = env, p = paths(o.target); let version = '';
  const say = (is: State['is'], done?: number) => { if (is !== 'download') env.log(`update: ${is} ${version}`); o.on({ is, version, done }); };
  try {
    const rel = readRelease(JSON.parse(await getText(clock, o.get, o.src.api, 1e6)), o.current);
    if (!rel) return say('none');
    version = rel.version;
    if (version === failedVersion(fs, p)) { env.log(`skipping failed version ${version}`); return say('failed'); }
    if ((await staged(env, p, o.current, o.gate))?.version === version) return say('ready');
    try {
      await fs.promises.mkdir(p.dir, { recursive: true });
      await fs.promises.writeFile(`${p.dir}/probe`, 'x'); await fs.promises.rename(`${p.dir}/probe`, `${p.dir}/probe2`); await remove(fs, `${p.dir}/probe2`);
    } catch { return say('unwritable'); }
    for (const old of [p.ready, p.next, p.stage]) await remove(fs, old);
    // the zip, the unpacked folder and the second copy of it that the swap makes
    const free = async () => { try { const s = await fs.promises.statfs(p.dir); return s.bavail * s.bsize; } catch { return Infinity; } };
    const have = (await stat(fs, p.part))?.size ?? 0;
    if (await free() < rel.size * 6 - have) return say('space');
    const listed = /^([0-9a-f]{64})(?:\s+\*?Holdout-windows-x64\.zip)?\s*$/i.exec(await getText(clock, o.get, o.src.file(version, `${ZIP}.sha256`), 1000))?.[1]?.toLowerCase();
    if (!listed) throw new Error('unreadable checksum file');
    if (rel.digest && rel.digest !== listed) return say('mismatch');
    await download(env, o.get, p, o.src.file(version, ZIP), { version, size: rel.size, sha: listed }, o.gate, done => say('download', done));
    say('unpack');
    if (await hashFile(fs, p.part, o.gate) !== listed) { await remove(fs, p.part); await remove(fs, p.meta); return say('mismatch'); }
    const entries = await zipEntries(fs, p.part);
    if (await free() < entries.reduce((n, e) => n + e.size, 0) * 2) return say('space');
    const files = await extract(fs, p.part, join(p.stage, 'Holdout'), entries, o.gate);
    await retry(clock, () => fs.promises.rename(p.stage, p.next));
    await writeJson(fs, p.ready, { version, tries: 0, files } satisfies Ready);
    if (!await staged(env, p, o.current, o.gate)) { await remove(fs, p.ready); throw new Error('the unpacked files are not this version'); }
    await remove(fs, p.part); await remove(fs, p.meta);
    say('ready');
  } catch (e) {
    env.log(`update stopped: ${why(e)}`);
    if ((e as NodeJS.ErrnoException).code === 'ENOSPC') return say('space');
    say(version ? 'broken' : 'offline');
  }
}

// --- the swap ---
type Journal = { phase: 'copying' | 'swapping' | 'started' | 'done'; pid: number; time: number; from: string; to: string; names: string[]; had: string[] };
const readJournal = (fs: Fs, p: Paths) => { const j = readJson<Journal>(fs, p.journal); return j && Array.isArray(j.names) && Array.isArray(j.had) && j.names.every(n => safeEntry(`Holdout/${n}`) && !n.includes('/')) ? j : null; };

/** What the apply arguments ask for: null if this is a normal start. The staged exe works out its folder from where it is. */
export function parseApply(argv: readonly string[], exeDir: string, self: number, win = process.platform === 'win32'): null | { error: string } | { target: string; old: number } {
  const same = (a: string, b: string) => win ? a.toLowerCase() === b.toLowerCase() : a === b;
  const own = resolve(exeDir), next = dirname(own), dir = dirname(next), inside = same(basename(own), 'Holdout') && same(basename(next), 'new') && same(basename(dir), '.update');
  const given = argv.filter(a => /^--holdout-(apply|target|old)\b/.test(a));
  if (!given.length) return inside ? { target: dirname(dir), old: 0 } : null; // run by hand after a power cut
  const value = (key: string) => { const all = given.filter(a => a.startsWith(`--holdout-${key}=`)); return all.length === 1 ? all[0].slice(key.length + 11) : ''; };
  const target = value('target'), old = value('old');
  if (given.length !== 3 || !given.includes('--holdout-apply') || !target || !old) return { error: 'bad apply arguments' };
  if (!inside || !same(resolve(target), dirname(dir)) || !same(resolve(target), target)) return { error: 'apply target is not the folder this update is in' };
  if (!/^[1-9]\d{0,9}$/.test(old) || Number(old) === self) return { error: 'bad process id' };
  return { target: dirname(dir), old: Number(old) };
}

/** Puts the old items back. Safe to run again if it was itself cut off. */
export async function rollback(env: Env, p: Paths, j: { names: string[]; had: string[] }) {
  const { fs, clock } = env; await fs.promises.mkdir(p.trash, { recursive: true }); const trash = await fs.promises.mkdtemp(join(p.trash, 'r')); // a new one each time, so no name is taken
  const move = (from: string, to: string) => retry(clock, () => fs.promises.rename(from, to));
  for (const name of [...j.names].reverse()) {
    const now = join(p.target, name), kept = join(p.backup, name), had = !!await stat(fs, kept);
    if ((had || !j.had.includes(name)) && await stat(fs, now)) await move(now, join(trash, name));
    if (had) await move(kept, now);
  }
}

export type Apply = { target: string; old: number; self: number; version: string; args: string[] };
/** Runs in the new version's own exe, out of .update/new. */
export async function applyUpdate(env: Env, proc: Proc, o: Apply): Promise<'ok' | 'invalid' | 'busy' | 'rolledback' | 'stuck'> {
  const { fs, clock } = env, p = paths(o.target), source = join(p.next, 'Holdout'), exe = join(p.target, EXE);
  const ready = readReady(fs, p), before = readJournal(fs, p), cut = before && (before.phase === 'swapping' || before.phase === 'started') ? before : null;
  const restart = () => proc.spawn(exe, o.args, p.target);
  if (!ready || ready.version !== o.version) { env.log('apply: nothing ready for this version'); return 'invalid'; }
  if (before && before.phase !== 'done' && before.pid !== o.self && proc.alive(before.pid) && clock.now() - before.time < 600_000) { env.log('apply: another update is running'); return 'busy'; }
  let j: Journal = { ...(cut ?? { phase: 'copying', from: '', to: o.version, names: [], had: [] }), pid: o.self, time: clock.now() };
  const note = (next: Partial<Journal>) => writeJson(fs, p.journal, j = { ...j, ...next, time: clock.now() });
  await note({});
  for (const end = clock.now() + LIMITS.oldWait; o.old && proc.alive(o.old);) {
    if (clock.now() > end) { env.log('apply: the old version did not close'); if (!cut) await remove(fs, p.journal); return 'busy'; }
    await sleep(clock, 300);
  }
  let child: Child | null = null;
  try {
    if (cut) { env.log('apply: putting back what an interrupted update moved'); await rollback(env, p, cut); await note({ phase: 'copying', names: [], had: [] }); }
    const from = await appVersion(fs, p.target);
    if (!await stat(fs, exe) || !from || !newer(o.version, from)) { env.log('apply: the target is not an older Holdout'); await remove(fs, p.journal); if (o.old) restart(); return 'invalid'; }
    env.log(`apply: ${from} -> ${o.version}`);
    // The slow part, with the app still whole.
    for (const dir of [p.incoming, p.backup]) { if (!await remove(fs, dir)) throw new Error('could not clear an earlier attempt'); await fs.promises.mkdir(dir, { recursive: true }); }
    for (const [name] of ready.files) {
      const to = join(p.incoming, ...name.split('/')); await fs.promises.mkdir(dirname(to), { recursive: true });
      await fs.promises.copyFile(join(source, ...name.split('/')), to);
      const h = await fs.promises.open(to, 'r+'); try { await h.sync(); } finally { await h.close(); }
    }
    if (!await intact(fs, p.incoming, ready.files)) throw new Error('the copy does not match');
    // The quick part: renames only, of the package's own items. Holdout.exe goes last.
    const names = [...new Set(ready.files.map(f => f[0].split('/')[0]))].sort((a, b) => Number(a === EXE) - Number(b === EXE)), had: string[] = [];
    for (const name of names) if (await stat(fs, join(p.target, name))) had.push(name);
    await fs.promises.writeFile(p.hint, 'Holdout was updating. If Holdout.exe does not open (for example after a power cut):\r\nopen the folder .update, then new, then Holdout, and run Holdout.exe there. It repairs this folder.\r\n');
    await remove(fs, p.ok); await note({ phase: 'swapping', from, names, had });
    for (const name of names) {
      if (had.includes(name)) await retry(clock, () => fs.promises.rename(join(p.target, name), join(p.backup, name)));
      await retry(clock, () => fs.promises.rename(join(p.incoming, name), join(p.target, name)));
    }
    await note({ phase: 'started' });
    child = proc.spawn(exe, ['--holdout-updated', ...o.args], p.target);
    for (const end = clock.now() + LIMITS.okWait; ; await sleep(clock, 500)) {
      if (await stat(fs, p.ok)) break;
      if (child.exited() || clock.now() > end) throw new Error(child.exited() ? 'the new version closed before its home screen' : 'the new version did not show its home screen in time');
    }
    await note({ phase: 'done' }); await remove(fs, p.hint); env.log(`apply: ${o.version} is up`);
    return 'ok';
  } catch (e) {
    env.log(`apply failed: ${why(e)}`);
    try {
      if (child && !child.exited()) { child.kill(); for (let i = 0; i < 50 && !child.exited(); i++) await sleep(clock, 200); }
      if (j.phase === 'swapping' || j.phase === 'started') await rollback(env, p, j);
      await markFailed(env, p, o.version); // only once the old version is back: until then the staged exe may be needed again
      await remove(fs, p.incoming); await remove(fs, p.journal); await remove(fs, p.hint);
      env.log('rolled back'); restart(); return 'rolledback';
    } catch (again) { env.log(`rollback failed, left for the next start: ${why(again)}`); return 'stuck'; }
  }
}

/** Removes what a finished or abandoned update left, keeping a version that is still waiting to be applied. */
export async function cleanup(env: Env, p: Paths, current: string) {
  const { fs } = env, j = readJournal(fs, p); if (j && j.phase !== 'done') return;
  const r = readReady(fs, p), keep = !!r && newer(r.version, current);
  for (const path of [p.incoming, p.backup, p.trash, p.stage, p.journal, p.ok, p.hint, ...(keep ? [] : [p.ready, p.next])]) await remove(fs, path);
  if (failedVersion(fs, p) && !newer(failedVersion(fs, p), current)) await remove(fs, p.failed);
}

/** What a normal start does first: carry on, leave it to a running update, or hand over to the staged exe. */
export async function startup(env: Env, proc: Pick<Proc, 'alive'>, o: { target: string; current: string; updated: boolean }): Promise<'run' | 'exit' | 'apply'> {
  const { fs, clock } = env, p = paths(o.target), j = readJournal(fs, p);
  if (j && j.phase !== 'done') {
    if (proc.alive(j.pid) && clock.now() - j.time < 600_000) return o.updated && j.to === o.current ? 'run' : 'exit';
    if (j.phase === 'copying') { env.log('an update was cut off before anything changed'); await remove(fs, p.journal); }
    else if (j.phase === 'started' && j.to === o.current) return 'run'; // it is all in place: confirm() finishes the job
    else { env.log('an update was cut off part way: handing over to finish it'); return await staged(env, p, '0.0.0') ? 'apply' : 'run'; }
  }
  await cleanup(env, p, o.current);
  const r = await staged(env, p, o.current);
  if (!r) { if (readReady(fs, p)) { await remove(fs, p.ready); await remove(fs, p.next); } return 'run'; }
  if (r.tries >= LIMITS.tries) { await markFailed(env, p, r.version); return 'run'; }
  return 'apply';
}

/** Starts the staged exe in apply mode. True once it has taken over, so this app can quit. */
export async function handOver(env: Env, proc: Proc, o: { target: string; self: number; args: string[] }): Promise<boolean> {
  const { fs, clock } = env, p = paths(o.target), r = readReady(fs, p); if (!r) return false;
  try {
    await writeJson(fs, p.ready, { ...r, tries: r.tries + 1 });
    const folder = join(p.next, 'Holdout');
    const child = proc.spawn(join(folder, EXE), ['--holdout-apply', `--holdout-target=${o.target}`, `--holdout-old=${o.self}`, ...o.args], o.target);
    for (const end = clock.now() + LIMITS.oldWait; clock.now() <= end && !child.exited(); await sleep(clock, 200)) if (readJournal(fs, p)?.pid === child.pid) return true;
    child.kill();
  } catch (e) { env.log(`could not start the update: ${why(e)}`); }
  const j = readJournal(fs, p);
  if (!j || j.phase === 'done' || j.phase === 'copying') await markFailed(env, p, r.version); // with a half swapped folder the staged copy is still needed
  return false;
}

/** The home screen of this version really loaded: say so, then clear up once the applier has gone. */
export async function confirm(env: Env, proc: Pick<Proc, 'alive'>, target: string, current: string) {
  const { fs, clock } = env, p = paths(target), j = readJournal(fs, p);
  if (!j || (j.phase !== 'done' && !(j.phase === 'started' && j.to === current))) return;
  if (j.phase === 'started') await fs.promises.writeFile(p.ok, current);
  for (const end = clock.now() + 30_000; proc.alive(j.pid) && clock.now() < end;) await sleep(clock, 500);
  if (readJournal(fs, p)?.phase === 'started') await writeJson(fs, p.journal, { ...j, phase: 'done' });
  // the applier's own helper processes can hold its files a moment longer
  for (let i = 0; i < 10; i++) { await cleanup(env, p, current); if (!await stat(fs, p.next) && !await stat(fs, p.backup)) break; await sleep(clock, 1000); }
}

/** A short log Birkley can send. Trimmed so it never grows large. */
export function logger(fs: Fs, file: string) {
  return (line: string) => {
    try {
      fs.mkdirSync(dirname(file), { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > 64_000) fs.writeFileSync(file, fs.readFileSync(file).subarray(-32_000));
      fs.appendFileSync(file, `${new Date().toISOString()} ${line.replace(/[\r\n]+/g, ' ').slice(0, 500)}\n`);
    } catch { /* a log must never stop anything */ }
  };
}
