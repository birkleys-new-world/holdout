// The desktop app's plain rules: addresses, arguments, port, tunnel program. Nothing here listens or opens a window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { choosePort, findTunnel, gameUrl, joinLink, mayHave, parseArgs, softwareDrawing, unshippable } from '../desktop/src/rules.ts';

test('this computer, private addresses, holdout.local and tunnel links may be opened', () => {
  for (const u of ['http://localhost:5200/#host=abc', 'http://127.0.0.1:5200/', 'http://10.0.0.5:5200/#join=x', 'http://172.16.0.1', 'http://172.31.255.254:1', 'http://192.168.1.20:5200/lan.json',
    'http://holdout.local:5200/', 'HTTP://HOLDOUT.LOCAL:5200/', 'https://two-words-here.trycloudflare.com/#join=a', 'https://a.trycloudflare.com:443/']) assert.ok(gameUrl(u), u);
});

test('everything else is refused, lookalikes included', () => {
  for (const u of [
    'https://trycloudflare.com/', 'https://trycloudflare.com.evil.com/', 'https://a.trycloudflare.com.evil.com/', 'https://eviltrycloudflare.com/', 'https://a.b.trycloudflare.com/', 'https://api.trycloudflare.com/',
    'https://a.trycloudflare.com./', 'https://a.trycloudflare.com:8443/', 'http://a.trycloudflare.com/',
    'https://a.trycloudflare.com@evil.com/', 'https://evil.com@a.trycloudflare.com/', 'http://user:pw@192.168.1.20/', 'http://192.168.1.20@8.8.8.8/',
    'https://evil.com/https://a.trycloudflare.com', 'https://evil.com/?u=a.trycloudflare.com', 'https://evil.com#a.trycloudflare.com', 'https://evil.com\\@a.trycloudflare.com', 'https://evil.com%2f.trycloudflare.com/',
    'http://8.8.8.8/', 'http://172.15.0.1/', 'http://172.32.0.1/', 'http://192.169.0.1/', 'http://11.0.0.1/', 'http://127.0.0.2/', 'http://169.254.1.1/', 'http://100.64.0.1/', 'http://0.0.0.0/',
    'http://192.168.1.20.evil.com/', 'http://10.evil.com/', 'http://010.0.0.1/', 'http://10.1/', 'http://3232235796/', 'http://0xC0A80114/', 'http://192.168.1.256/', 'http://[::1]/', 'http://localhost.evil.com/', 'http://holdout.local.evil.com/', 'http://evil.local/',
    'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://192.168.1.20/', 'ws://192.168.1.20/', 'about:blank', 'chrome://gpu', 'steam://run/1', '//192.168.1.20/', '192.168.1.20',
    'http://localhost:0/', 'http://localhost:99999/', ' http://localhost/', 'http://local\thost/', '']) assert.equal(gameUrl(u), null, JSON.stringify(u));
  for (const u of [undefined, null, 5, {}, 'http://localhost/' + 'a'.repeat(3000)]) assert.equal(gameUrl(u), null);
});

test('pasted links', () => {
  assert.equal(joinLink('  https://a-b.trycloudflare.com/#join=Ab_-9  '), 'https://a-b.trycloudflare.com/#join=Ab_-9');
  assert.equal(joinLink('a-b.trycloudflare.com/#join=x'), 'https://a-b.trycloudflare.com/#join=x');
  assert.equal(joinLink('192.168.1.20:5200'), 'http://192.168.1.20:5200/');
  assert.equal(joinLink('holdout.local:5200'), 'http://holdout.local:5200/');
  for (const s of ['', '   ', 'hello', 'evil.com', 'a.trycloudflare.com.evil.com', 'http://a-b.trycloudflare.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'http://localhost:5200/#host=key',
    'http://192.168.1.20/admin', 'http://192.168.1.20/?x=1', 'http://192.168.1.20/#join=a b', 'x'.repeat(400), 7]) assert.equal(joinLink(s), null, String(s));
});

test('only pointer lock, full screen and clipboard writing, and only for game pages', () => {
  for (const p of ['pointerLock', 'fullscreen', 'clipboard-sanitized-write']) { assert.ok(mayHave(p, 'http://192.168.1.20:5200/')); assert.ok(!mayHave(p, 'https://evil.com/')); }
  for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'midi', 'openExternal', 'fileSystem', 'hid']) assert.ok(!mayHave(p, 'http://localhost:5200/'), p);
});

test('arguments', () => {
  assert.equal(parseArgs(['Holdout.exe']).smoke, false);
  assert.equal(parseArgs(['Holdout.exe', '--smoke']).smoke, true);
  assert.equal(parseArgs(['Holdout.exe', '--smoked', 'x--smoke']).smoke, false);
});

test('port 5200 if it is free, any free one if not', async () => {
  assert.equal(await choosePort(async p => p), 5200);
  const asked: number[] = [];
  assert.equal(await choosePort(async p => { asked.push(p); return p ? null : 50123; }), 50123);
  assert.deepEqual(asked, [5200, 0]);
  await assert.rejects(choosePort(async () => null));
});

test('of the intro songs only music.ogg is shipped, and no preview video', () => {
  for (const p of ['dist/intro/music.m4v', 'dist/intro/music.ogg.m4v', 'dist/intro/music.old.ogg', 'docs/intro/music.ogg.mp4', '/dist/intro/music.mp3', 'C:\\x\\dist\\intro\\Music.OGG', 'Holdout/resources/dist/intro/music.webm', 'docs/intro/cut.mp4', 'docs/intro/old/a.MP4', 'dist/intro-preview.mp4']) assert.ok(unshippable(p), p);
  for (const p of ['dist/intro/music.ogg', '/dist/intro/music.ogg', 'C:\\x\\dist\\intro\\music.ogg', 'dist/intro/shots/20-title.webp', 'dist/intro/fonts/Oswald.ttf', 'dist/intro/README.txt', 'dist/intro', 'dist/assets/shot-abc.mp3', 'dist/assets/music-x.js']) assert.ok(!unshippable(p), p);
});

test('finding cloudflared', () => {
  const env = { Path: 'C:\\Windows;;.;tools;"C:\\My Tools"', ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
  for (const file of ['C:\\My Tools\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe', 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Users\\a\\AppData\\Local\\Microsoft\\WinGet\\Links\\cloudflared.exe'])
    assert.equal(findTunnel(env, p => p === file), file);
  assert.equal(findTunnel(env, () => false), null);
  const tried: string[] = []; findTunnel(env, p => { tried.push(p); return false; });
  assert.ok(tried.every(p => /^C:\\/.test(p)), 'never a relative folder');
});

test('software drawing is recognised', () => {
  for (const r of ['', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)', 'llvmpipe (LLVM 15)']) assert.ok(softwareDrawing(r), r);
  for (const r of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)', 'ANGLE (AMD, AMD Radeon(TM) Graphics)']) assert.ok(!softwareDrawing(r), r);
});
