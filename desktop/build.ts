// `npm run pack` (in desktop/): the page, the bundled server and app, then a portable Windows x64 folder and zip in desktop/out.
// Works from Linux or Windows; nothing here needs wine.
import { listPackage } from '@electron/asar';
import { FuseV1Options, FuseVersion, flipFuses } from '@electron/fuses';
import { packager } from '@electron/packager';
import { zipSync, type Zippable } from 'fflate';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { build } from 'rolldown';
import { unshippable } from './src/rules.ts';

// HOLDOUT_TEST_VERSION is for the update test only: a second pack with that version, in a folder of its own.
const TEST = process.env.HOLDOUT_TEST_VERSION;
if (TEST && !/^\d+\.\d+\.\d+$/.test(TEST)) throw new Error('HOLDOUT_TEST_VERSION must look like 9.0.0');
const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '..'), OUT = join(HERE, TEST ? 'out-test' : 'out'), STAGE = join(OUT, 'stage');
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
// The version lives in the game's package.json and nowhere else.
const version: string = TEST || read(join(ROOT, 'package.json')).version, electronVersion: string = read(join(HERE, 'package.json')).devDependencies.electron;

rmSync(OUT, { recursive: true, force: true }); mkdirSync(STAGE, { recursive: true });
execFileSync(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' });
cpSync(join(ROOT, 'dist'), join(STAGE, 'dist'), { recursive: true, filter: from => !unshippable(from) });

// node_modules is not shipped, so each program becomes one file. ws works without its two optional speed-ups.
for (const [input, file] of [[join(ROOT, 'server/main.ts'), 'server.mjs'], [join(HERE, 'src/main.ts'), 'main.mjs']])
  // The app only wants a few constants from the game's protocol: without moduleSideEffects the whole simulation and its physics come along.
  await build({ input, platform: 'node', external: ['electron', 'original-fs', 'bufferutil', 'utf-8-validate'], treeshake: file === 'main.mjs' ? { moduleSideEffects: false } : true, output: { file: join(STAGE, file), format: 'esm' }, logLevel: 'warn' });
for (const f of ['preload.cjs', 'home.html', 'home.js']) cpSync(join(HERE, 'src', f), join(STAGE, f));
writeFileSync(join(STAGE, 'package.json'), JSON.stringify({ name: 'holdout', productName: 'Holdout', version, type: 'module', main: 'main.mjs' }, null, 2));

/** The page's own icon (three planks, see index.html) at one size, as a PNG. */
function png(size: number) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) * 16 / size, v = (y + 0.5) * 16 / size, plank = u > 3 && u < 13 && (v > 4 && v < 6 || v > 7 && v < 9 || v > 10 && v < 12);
    raw.set(plank ? [0xb9, 0x9a, 0x5c, 255] : [0x16, 0x1a, 0x16, 255], y * (size * 4 + 1) + 1 + x * 4);
  }
  const chunk = (type: string, data: Buffer) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, data.length + 8)), data.length + 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function ico(sizes: number[]) {
  const images = sizes.map(png), head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((s, i) => { const e = 6 + 16 * i; head[e] = head[e + 1] = s % 256; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(images[i].length, e + 8); head.writeUInt32LE(at, e + 12); at += images[i].length; });
  return Buffer.concat([head, ...images]);
}
writeFileSync(join(OUT, 'holdout.ico'), ico([16, 24, 32, 48, 64, 128, 256]));

const [made] = await packager({
  dir: STAGE, out: OUT, name: 'Holdout', executableName: 'Holdout', platform: 'win32', arch: 'x64', electronVersion,
  appVersion: version, appCopyright: 'Holdout', icon: join(OUT, 'holdout.ico'), asar: true, prune: false, win32metadata: { CompanyName: 'Holdout', FileDescription: 'Holdout' },
});
// Switch off what the app never uses, so Holdout.exe can't be turned into a general Node or debugger, and only its own checked archive runs.
await flipFuses(join(made, 'Holdout.exe'), {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false, [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false, [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true, [FuseV1Options.OnlyLoadAppFromAsar]: true, [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  [FuseV1Options.EnableCookieEncryption]: true,
});

const files: Zippable = {};
for (const e of readdirSync(made, { recursive: true, withFileTypes: true })) if (e.isFile()) {
  const path = join(e.parentPath, e.name); files[`Holdout/${relative(made, path).split(sep).join('/')}`] = readFileSync(path);
}
// Look at what really came out, inside the archive too, before there is a zip to hand to anyone.
const bad = [...Object.keys(files), ...listPackage(join(made, 'resources', 'app.asar'), { isPack: false })].filter(unshippable);
if (bad.length) throw new Error(`These must not be shipped: ${bad.join(', ')}`);
const name = 'Holdout-windows-x64.zip', zip = zipSync(files, { level: 6 }), sha = createHash('sha256').update(zip).digest('hex');
writeFileSync(join(OUT, name), zip); writeFileSync(join(OUT, `${name}.sha256`), `${sha}  ${name}\n`);
console.log(`\n${join(OUT, name)}\nversion ${version}, ${zip.length} bytes\nsha256 ${sha}`);
