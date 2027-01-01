// The update test for CI: a real old-to-new update of the packed Windows app, with a release feed served from this computer.
//   node tools/updatecheck.ts <old zip> <new zip> <new version>
// It runs the real Holdout.exe and ends every Holdout.exe between cases, so it is for a test machine only.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asarVersion, extract, paths, REPO, zipEntries, ZIP } from '../desktop/src/update.ts';

const [oldZip, newZip, newVersion] = process.argv.slice(2);
if (process.platform !== 'win32' || !newVersion) { console.error('on Windows: node tools/updatecheck.ts <old zip> <new zip> <new version>'); process.exit(1); }
const oldVersion: string = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const data = fs.readFileSync(newZip), sha = createHash('sha256').update(data).digest('hex');
const userData = join(process.env.APPDATA!, 'Holdout'), log = join(userData, 'update.log'), out = process.env.RUNNER_TEMP ?? tmpdir();
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const readLog = () => fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
const running = () => /Holdout\.exe/i.test(String(spawnSync('tasklist', ['/FI', 'IMAGENAME eq Holdout.exe', '/NH']).stdout));
async function kill() { for (let i = 0; i < 40 && running(); i++) { spawnSync('taskkill', ['/F', '/T', '/IM', 'Holdout.exe']); await sleep(500); } assert.ok(!running(), 'Holdout.exe would not end'); }

type Feed = { sha?: string; foreign?: boolean; cut?: boolean };
/** GitHub's three addresses. The files are behind a redirect, as on GitHub, and answer Range. */
function feed(o: Feed) {
  const asked: string[] = []; let cut = !!o.cut;
  const server: Server = createServer((req, res) => {
    const url = req.url ?? '', port = (server.address() as AddressInfo).port, range = /^bytes=(\d+)-$/.exec(req.headers.range ?? '');
    asked.push(`${req.headers.host} ${url}${range ? ` from ${range[1]}` : ''}`);
    if (url === `/repos/${REPO}/releases/latest`) return void res.end(JSON.stringify({ tag_name: `v${newVersion}`, draft: false, prerelease: false, assets: [{ name: ZIP, size: data.length, ...(o.sha ? {} : { digest: `sha256:${sha}` }) }, { name: `${ZIP}.sha256`, size: 90 }] }));
    const at = `/${REPO}/releases/download/v${newVersion}/`;
    if (url.startsWith(at)) return void res.writeHead(302, { location: `http://${o.foreign ? 'localhost' : '127.0.0.1'}:${port}/cdn/${url.slice(at.length)}` }).end();
    if (url === `/cdn/${ZIP}.sha256`) return void res.end(`${o.sha ?? sha}  ${ZIP}\n`);
    if (url !== `/cdn/${ZIP}`) return void res.writeHead(404).end();
    const from = range ? Number(range[1]) : 0;
    res.writeHead(range ? 206 : 200, { 'content-length': data.length - from, ...(range ? { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` } : {}) });
    if (cut) { cut = false; res.write(data.subarray(from, from + (data.length >> 1)), () => setTimeout(() => res.destroy(), 1000)); return; } // the line drops half way
    res.end(data.subarray(from));
  });
  return new Promise<{ url: string; asked: string[]; close(): void }>(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked, close: () => { server.closeAllConnections(); server.close(); } })));
}

async function until(what: string, done: () => unknown, ms = 240_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) if (await done()) return;
  throw new Error(`timed out waiting for ${what}`);
}
type Ctx = { target: string; url: string; asked: string[]; start(...flags: string[]): void };
const p = (c: Ctx) => paths(c.target);
const version = (c: Ctx) => asarVersion(fs, join(c.target, 'resources', 'app.asar'));
const userFiles = (c: Ctx) => { assert.equal(fs.readFileSync(join(c.target, 'my notes.txt'), 'utf8'), 'keep me'); assert.equal(fs.readFileSync(join(userData, 'ci-keep.txt'), 'utf8'), 'settings'); };
async function updated(c: Ctx) {
  await until('the new version and its home screen', async () => await version(c) === newVersion && readLog().includes(`home screen loaded, version ${newVersion}`), 300_000);
  await until('backup and staging to go', () => [p(c).journal, p(c).next, p(c).incoming, p(c).backup, p(c).trash, p(c).ready, p(c).part].every(f => !fs.existsSync(f)), 90_000);
  assert.ok(running(), 'the new version is not running'); userFiles(c);
}
async function unchanged(c: Ctx) { assert.equal(await version(c), oldVersion); userFiles(c); }

const cases: [name: string, feed: Feed, run: (c: Ctx) => Promise<void>][] = [
  ['good update by the button, with a dropped connection', { cut: true }, async c => {
    c.start('--update-click');
    await updated(c);
    assert.ok(c.asked.some(a => /\/cdn\/.* from [1-9]/.test(a)), 'the download was not resumed');
  }],
  ['good update applied at the next start', {}, async c => {
    c.start();
    await until('the update to be ready', () => readLog().includes(`update: ready ${newVersion}`));
    assert.equal(await version(c), oldVersion, 'it restarted by itself');
    await kill(); c.start();
    await updated(c);
  }],
  ['bad checksum', { sha: '0'.repeat(64) }, async c => {
    c.start('--update-click');
    await until('the mismatch', () => readLog().includes('update: mismatch'));
    await sleep(5000);
    await unchanged(c); assert.ok(!fs.existsSync(p(c).part) && !fs.existsSync(p(c).ready));
  }],
  ['redirect to another address', { foreign: true }, async c => {
    c.start('--update-click');
    await until('the refusal', () => readLog().includes('refused a redirect'), 90_000);
    await sleep(3000);
    await unchanged(c); assert.ok(!c.asked.some(a => a.startsWith('localhost')), 'it was followed');
  }],
  ['new version that never comes up', {}, async c => {
    c.start('--update-click', '--update-test-no-ok');
    await until('the rollback', () => readLog().includes('rolled back'), 420_000);
    await until('the old version to skip it', () => readLog().includes(`skipping failed version ${newVersion}`), 90_000);
    await sleep(5000);
    await unchanged(c); assert.ok(running(), 'the old version is not running');
    assert.equal(JSON.parse(fs.readFileSync(p(c).failed, 'utf8')).version, newVersion);
    assert.equal(c.asked.filter(a => a.endsWith(`/cdn/${ZIP}`)).length, 1, 'downloaded again');
  }],
];

assert.ok(!running(), 'close Holdout first');
fs.mkdirSync(userData, { recursive: true }); fs.writeFileSync(join(userData, 'ci-keep.txt'), 'settings');
const entries = await zipEntries(fs, oldZip); let failures = 0;
for (const [i, [name, options, run]] of cases.entries()) {
  console.log(`\n--- ${name}`);
  const began = Date.now(), target = join(fs.mkdtempSync(join(out, 'holdout case ')), 'Holdout'), hub = await feed(options); // a space in the path, as user names have
  fs.rmSync(log, { force: true });
  try {
    await extract(fs, oldZip, target, entries); fs.writeFileSync(join(target, 'my notes.txt'), 'keep me');
    await run({ target, url: hub.url, asked: hub.asked, start: (...flags) => spawn(join(target, 'Holdout.exe'), [`--update-feed=${hub.url}`, ...flags], { cwd: target, detached: true, stdio: 'ignore' }).on('error', e => console.log(e.message)).unref() });
    console.log(`ok in ${Math.round((Date.now() - began) / 1000)} s`);
  } catch (e) {
    failures++; console.log(`FAILED: ${e instanceof Error ? e.stack : e}`);
    console.log(`requests:\n${hub.asked.join('\n')}`);
    const dir = paths(target).dir; console.log(`.update: ${fs.existsSync(dir) ? fs.readdirSync(dir).join(', ') : 'none'}`);
  } finally {
    console.log(`update log:\n${readLog()}`);
    fs.writeFileSync(join(out, `update-case-${i + 1}.log`), readLog());
    await kill(); hub.close();
  }
}
console.log(`\n${cases.length - failures} of ${cases.length} update cases passed`);
process.exit(failures ? 1 : 0);
