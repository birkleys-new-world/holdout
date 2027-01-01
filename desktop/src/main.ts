// The desktop app. It shows the home screen, runs the host's server (server/main.ts) in its own process so the world never
// shares a thread with the window, and shows games in a locked-down window. Game pages can come from other people's PCs. It updates itself
// from GitHub releases (update.ts).
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, utilityProcess, type IpcMainInvokeEvent, type UtilityProcess } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as originalFs from 'original-fs'; // Electron's own fs treats app.asar as a folder, which breaks copying and renaming it
import { Lan } from '../../server/lan.ts';
import type { Room } from '../../src/net/room.ts';
import { choosePort, findTunnel, gameUrl, joinLink, mayHave, parseArgs, PORT, softwareDrawing } from './rules.ts';
import { applyUpdate, confirm, describe, fetchUpdate, handOver, logger, makeGate, netGet, parseApply, paths, remove, sources, staged, startup, testFeed, type Env, type NetRequest, type Proc, type State } from './update.ts';

const SMOKE = parseArgs(process.argv).smoke, ROOT = app.getAppPath();
// The home screen has its own address. With file:// pages stripped of their extra powers (see the fuses in build.ts) Electron can't open
// one inside the packed app at all. Only these two files are ever served.
const HOME = 'holdout-app://home/home.html', PAGES: Record<string, [file: string, type: string]> = { [HOME]: ['home.html', 'text/html; charset=utf-8'], 'holdout-app://home/home.js': ['home.js', 'text/javascript; charset=utf-8'] };
protocol.registerSchemesAsPrivileged([{ scheme: 'holdout-app', privileges: { standard: true, secure: true } }]);
const bare = (url: string) => url.split(/[?#]/)[0];
let win: BrowserWindow | null = null, atHome = false, hosting = false, busy = false, quitting = false, notice = '';
let server: UtilityProcess | null = null, stopping: Promise<void> = Promise.resolve(), serverLog = '';
const errors: string[] = [];
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const redact = (s: string) => s.replace(/(#host=)[\w-]+/g, '$1...');

// --- updates ---
// Only the packed app updates. Its folder is the one the exe is in. The log is in the real userData, also for the apply mode below.
const FOLDER = dirname(process.execPath), APPLY = app.isPackaged ? parseApply(process.argv, FOLDER, process.pid) : null, UPDATES = app.isPackaged && !SMOKE && !APPLY;
// Another release feed and the test switches work only together, for tools/updatecheck.ts, and are handed on through a restart.
const FEED = testFeed(process.argv), TEST = FEED ? process.argv.filter(a => a.startsWith('--update-')) : [];
const env: Env = { fs: originalFs, clock: { now: Date.now, setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: t => clearTimeout(t as NodeJS.Timeout) }, log: logger(originalFs, join(app.getPath('userData'), 'update.log')) };
const proc: Proc = {
  alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } },
  spawn(exe, args, cwd) {
    let gone = false; const c = spawn(exe, args, { cwd, detached: true, stdio: 'ignore' });
    c.on('error', e => { gone = true; env.log(`could not start: ${e.message}`); }); c.on('exit', () => { gone = true; }); c.unref();
    return { pid: c.pid, exited: () => gone, kill: () => void c.kill() };
  },
};
const gate = makeGate();
let update: State = { is: 'idle' }, checked = false, loaded = false, clicked = false;
/** Once per start. */
function checkForUpdate() {
  if (checked || !UPDATES) return; checked = true;
  const src = sources(FEED);
  void fetchUpdate(env, { get: netGet(o => net.request(o) as unknown as NetRequest, src.allow), src, target: FOLDER, current: app.getVersion(), gate, on: s => { update = s; } });
}
/** The home screen's first question about updates means it really loaded. */
function homeLoaded() {
  if (loaded || !UPDATES) return; loaded = true;
  if (TEST.includes('--update-test-no-ok') && process.argv.includes('--holdout-updated')) return; // the test's version that never comes up
  env.log(`home screen loaded, version ${app.getVersion()}`);
  void confirm(env, proc, FOLDER, app.getVersion()).catch(e => env.log(`after update: ${e instanceof Error ? e.message : e}`)).then(checkForUpdate);
}
/** 'Restart and update'. The staged files are checked again first. */
async function applyNow() {
  if (!UPDATES || busy || update.is !== 'ready') return; busy = true;
  const version = update.version;
  try {
    await stopServer();
    if (await staged(env, paths(FOLDER), app.getVersion()) && await handOver(env, proc, { target: FOLDER, self: process.pid, args: TEST })) { quitting = true; app.quit(); return; }
    await remove(originalFs, paths(FOLDER).ready); update = { is: 'broken', version };
  } catch (e) { env.log(`apply: ${e instanceof Error ? e.message : e}`); update = { is: 'broken', version }; } finally { if (!quitting) busy = false; }
}

// --- graphics ---
// Laptops with two graphics chips: use the fast one (listed in Electron's command line switches).
app.commandLine.appendSwitch('force_high_performance_gpu');
// Chromium's list of distrusted drivers would draw with the processor instead, which is far too slow. Vsync stays on.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// The CI machine has no graphics card. Only for the self test, which loads nothing but our own pages.
if (SMOKE) app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.enableSandbox();

// --- the server ---
const probe = (port: number) => new Promise<number | null>(done => {
  const s = createServer(); s.once('error', () => done(null));
  s.listen(port, '127.0.0.1', () => { const got = (s.address() as AddressInfo).port; s.close(() => done(got)); });
});
const tunnel = () => findTunnel(process.env, existsSync);

/** Starts the server process. The key goes by environment, never on a command line. */
function fork(port: number, local: boolean): Promise<string> {
  const key = randomBytes(12).toString('base64url').replace(/[-_]/g, 'x');
  const env: Record<string, string | undefined> = { ...process.env, PORT: String(port), HOLDOUT_KEY: key, HOLDOUT_DIST: join(ROOT, 'dist'), HOLDOUT_TUNNEL: tunnel() ?? join(process.resourcesPath, 'none', 'cloudflared.exe') };
  delete env.HOLDOUT_CODE; delete env.NODE_OPTIONS;
  const child = server = utilityProcess.fork(join(ROOT, 'server.mjs'), local ? ['--local'] : [], { env: env as Record<string, string>, stdio: 'pipe', serviceName: 'Holdout server' });
  serverLog = ''; child.stdout?.resume(); child.stderr?.on('data', d => { serverLog = redact((serverLog + d).slice(-4000)); });
  return new Promise((ok, bad) => {
    let up = false;
    const late = setTimeout(() => { child.kill(); bad(new Error('The game server did not start.')); }, 30_000);
    child.on('message', m => { if (m === 'ready') { up = true; clearTimeout(late); ok(key); } });
    child.on('exit', () => {
      clearTimeout(late); if (!up) { if (server === child) server = null; bad(new Error('The game server did not start.')); return; }
      if (server === child) { server = null; void showHome('The game server stopped. Host again to start a new game.'); } // we did not ask it to
    });
  });
}
/** Asks the server to close (it stops the tunnel program), then makes sure. */
function stopServer() {
  const s = server; if (!s) return stopping; server = null; hosting = false;
  return stopping = new Promise<void>(done => {
    const force = setTimeout(() => { s.kill(); done(); }, 1500);
    s.once('exit', () => { clearTimeout(force); done(); }); s.postMessage('stop');
  });
}
async function startServer(local: boolean) {
  await stopServer();
  for (let attempt = 0; ; attempt++) {
    const port = await choosePort(probe, attempt ? 0 : PORT);
    try { return { port, key: await fork(port, local) }; } catch (e) { if (attempt) throw e; } // someone took the port in between
  }
}

// --- windows ---
/** The home screen and games get separate windows: only the home screen has a preload. */
function makeWindow(home: boolean) {
  const old = win, full = old?.isFullScreen() ?? false, big = old?.isMaximized() ?? true;
  const w = win = new BrowserWindow({
    width: 1280, height: 800, ...old?.getNormalBounds(), backgroundColor: '#07090b', title: home ? 'Holdout' : 'Holdout - Ctrl+Shift+Home: home screen, F11: full screen',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, preload: home ? join(ROOT, 'preload.cjs') : undefined },
  });
  atHome = home; gate.set(home); // no downloading while a game is on: lag
  if (full) w.setFullScreen(true); else if (big) w.maximize();
  w.on('page-title-updated', e => e.preventDefault());
  w.on('closed', () => { if (win === w) win = null; });
  old?.destroy();
  return w;
}
async function showHome(why = '') {
  if (quitting) return;
  notice = why; if (SMOKE && why) errors.push(why);
  void stopServer();
  const w = makeWindow(true); await w.loadURL(HOME).catch(e => { if (win === w) { errors.push(`home screen: ${e instanceof Error ? e.message : e}`); console.error(errors.at(-1)); } });
}
function showGame(url: string) {
  lan.close();
  const w = makeWindow(false), lost = () => { if (win === w) void showHome('Could not reach that game. Check the link, and that the host is still running.'); };
  w.webContents.on('did-fail-load', (_e, code, _text, _url, main) => { if (main && code !== -3) lost(); }); // -3: replaced by another load
  w.webContents.on('did-navigate', (_e, _url, status) => { if (status >= 400) lost(); }); // a closed tunnel answers with an error page
  void w.loadURL(url).catch(() => {});
}
async function play(kind: 'host' | 'solo') {
  if (busy) return; busy = true;
  try {
    const local = kind === 'solo' || SMOKE, { port, key } = await startServer(local);
    hosting = kind === 'host';
    showGame(`http://127.0.0.1:${port}/${kind === 'host' ? `#host=${key}` : ''}`);
  } catch (e) { await showHome(e instanceof Error ? e.message : 'Could not start the game.'); } finally { busy = false; }
}
async function leave() {
  if (hosting && win && (await dialog.showMessageBox(win, { type: 'question', message: 'Stop hosting?', detail: 'Your friends will be disconnected.', buttons: ['Stop hosting', 'Keep playing'], defaultId: 1, cancelId: 1 })).response !== 0) return;
  await showHome();
}

// --- the rules every page lives under ---
app.on('web-contents-created', (_e, contents) => {
  const check = (e: { url: string; preventDefault(): void }) => { if (!gameUrl(e.url)) e.preventDefault(); };
  contents.on('will-navigate', check); contents.on('will-frame-navigate', check); contents.on('will-redirect', check);
  contents.on('will-attach-webview', e => e.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-prevent-unload', e => e.preventDefault()); // the game asks before Ctrl+W; without this a new world or closing the window would silently do nothing
  contents.on('console-message', e => { if (e.level === 'error' && errors.length < 50) errors.push(redact(e.message.slice(0, 500))); });
  contents.on('render-process-gone', (_ev, d) => { if (d.reason !== 'clean-exit') { errors.push(`window crashed: ${d.reason}`); if (contents === win?.webContents) void showHome('The game window crashed.'); } });
  contents.on('preload-error', (_ev, _path, e) => { errors.push(`preload: ${e.message}`); });
  contents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') win?.setFullScreen(!win.isFullScreen());
    else if (input.key === 'F5') contents.reload();
    else if (input.key === 'Home' && input.control && input.shift && !atHome) void leave();
    else return;
    e.preventDefault();
  });
});

// --- the home screen's few requests ---
// Games on this wifi: the finder in server/lan.ts, with a room that never hosts anything.
const lan = new Lan({ lan: { on: false, urls: [], note: '' }, setLan() {} } as unknown as Room, 0, () => { throw new Error('the finder does not listen'); });
const games = () => { if (SMOKE) return []; lan.scan(); return lan['finder'].list(); };
function fromHome(e: IpcMainInvokeEvent) {
  const f = e.senderFrame;
  try { return atHome && !!f && e.sender === win?.webContents && f === e.sender.mainFrame && bare(f.url) === HOME; } catch { return false; }
}
function handle(name: string, run: (arg: unknown) => unknown) {
  ipcMain.handle(`home:${name}`, (e, arg) => { if (!fromHome(e)) throw new Error('refused'); return run(arg); });
}
handle('state', renderer => {
  const r = typeof renderer === 'string' ? renderer.slice(0, 300) : '', status = app.getGPUFeatureStatus();
  return { version: app.getVersion(), tunnel: !!tunnel(), notice, software: softwareDrawing(r) || /software|unavailable/.test(String(status.webgl2)) };
});
handle('update', () => {
  homeLoaded();
  if (TEST.includes('--update-click') && update.is === 'ready' && !clicked) { clicked = true; setTimeout(() => void win?.webContents.executeJavaScript('document.getElementById("apply").click()', true), 1500); }
  return { text: describe(update, gate.paused), ready: update.is === 'ready' };
});
handle('apply', () => void applyNow());
handle('games', () => games().map(g => ({ id: `${g.ip}:${g.port}`, name: g.name, info: `${g.players}/${g.max} players, ${g.playing ? 'playing' : 'in the lobby'}` })));
handle('host', () => void play('host'));
handle('solo', () => void play('solo'));
handle('join', text => { const url = joinLink(text); if (!url || busy) return !!url; setImmediate(() => showGame(url)); return true; });
handle('joinFound', id => {
  const g = games().find(g => `${g.ip}:${g.port}` === id), url = g && joinLink(`http://${g.ip}:${g.port}/#join=${g.code}`);
  if (url && !busy) setImmediate(() => showGame(url));
});

// --- the self test (Holdout.exe --smoke) ---
async function smoke() {
  let step = 'start', title = '', renderer = '', done = false; const readouts: Record<string, string> = {}, out = process.env.HOLDOUT_SMOKE_OUT;
  const finish = async (error: string) => {
    if (done) return; done = true;
    const ok = !error && !errors.length, v = process.versions;
    const result = { ok, step, error, versions: { app: app.getVersion(), electron: v.electron, chrome: v.chrome, node: v.node }, gpu: app.getGPUFeatureStatus(), renderer, software: softwareDrawing(renderer), title, readouts, consoleErrors: errors, serverErrors: serverLog };
    try { if (out) writeFileSync(out, JSON.stringify(result, null, 2)); } catch { /* the exit code still says */ }
    setTimeout(() => app.exit(ok ? 0 : 1), 3000); await stopServer(); app.exit(ok ? 0 : 1);
  };
  setTimeout(() => void finish('timed out'), 340_000);
  const shot = async (name: string) => { if (out) writeFileSync(`${out}.${name}.png`, (await win!.webContents.capturePage()).toPNG()); };
  const ask = (js: string) => win!.webContents.executeJavaScript(js, true);
  const until = async (what: string, js: string, ms = 60_000) => { step = what; for (const end = Date.now() + ms; ; await sleep(200)) { if (await ask(js).catch(() => false)) return; if (Date.now() > end || errors.length) throw new Error(`no ${what}`); } };
  try {
    await showHome();
    await until('home screen', 'document.body.dataset.ready === "1"'); renderer = await ask('document.body.dataset.renderer');
    step = 'server'; await play('host');
    await until('game page', '!!window.holdout && navigator.userAgent.includes("HoldoutDesktop/")');
    await until('lobby', 'if (!document.body.matches(".joined")) { document.getElementById("name").value = "Smoke"; document.getElementById("joinbtn").click(); } document.body.matches(".joined.host")');
    title = await ask('document.title'); await shot('lobby');
    // A real match, by day and by night, at the plainest picture and the usual one. A shader that won't build lands in the console errors.
    await ask('document.getElementById("go").click()'); // once: a second start makes a new world
    await until('match', 'if (!window.holdout?.game) dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter" })); !!window.holdout?.game && window.holdout.game.sim.tick > 120', 120_000);
    await ask('holdout.settings.set("fps", true); holdout.settings.set("auto", false)');
    for (const night of [false, true]) {
      if (night) {
        // At the plainest picture: without a graphics card one High frame can take seconds, and nightfall makes new shaders on top.
        await ask('holdout.settings.set("quality", "lowest")'); await until('lowest picture before night', '/· lowest/i.test(document.getElementById("fpsno").textContent)');
        await ask('holdout.game.panels.queue.push({ c: "dev", op: "dusk" })'); await until('night', 'holdout.game.sim.phase === "night"', 120_000);
      }
      for (const q of ['lowest', 'high']) {
        await ask(`holdout.settings.set("quality", "${q}")`); await until(`${q} picture`, `/· ${q}/i.test(document.getElementById("fpsno").textContent)`); await sleep(5000);
        const name = `${night ? 'night' : 'day'}-${q}`; readouts[name] = await ask('document.getElementById("fpsno").textContent'); await shot(name);
        if (errors.length) throw new Error(`errors at ${name}`);
      }
    }
    step = 'done'; await finish('');
  } catch (e) {
    // What the game was doing, if the page still answers.
    const state = 'JSON.stringify((({ sim, rep, p, panels }) => ({ phase: sim.phase, left: sim.phaseT, tick: sim.tick, clock: rep?.clock, ping: rep?.ping, alive: p.alive, waiting: panels.queue.length, fps: document.getElementById("fpsno").textContent }))(holdout.game))';
    readouts.stuck = await Promise.race([ask(state).catch(() => 'no game'), sleep(15_000).then(() => 'the page did not answer in 15 s')]);
    await finish(e instanceof Error ? e.message : String(e));
  }
}

// --- the app ---
if (SMOKE) app.setPath('userData', mkdtempSync(join(tmpdir(), 'holdout-smoke-')));
if (APPLY) {
  // Swapping the new version in: no window, no server, no single instance lock, and a userData of its own.
  app.setPath('userData', mkdtempSync(join(tmpdir(), 'holdout-update-')));
  if ('error' in APPLY) { env.log(APPLY.error); app.exit(1); }
  else void applyUpdate(env, proc, { ...APPLY, self: process.pid, version: app.getVersion(), args: TEST }).then(r => app.exit(r === 'ok' ? 0 : 1), e => { env.log(`apply: ${e instanceof Error ? e.message : e}`); app.exit(1); });
}
else if (!app.requestSingleInstanceLock()) app.exit(SMOKE ? 1 : 0);
else {
  Menu.setApplicationMenu(null);
  app.userAgentFallback = `${app.userAgentFallback} HoldoutDesktop/${app.getVersion()}`;
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', e => { quitting = true; if (server) { e.preventDefault(); void stopServer().then(() => app.quit()); } });
  process.on('exit', () => server?.kill());
  // The server process ends with this one, and on Windows its tunnel program ends with it (Node keeps children in a job that closes).
  process.on('uncaughtException', e => { console.error(redact(String(e.stack ?? e))); server?.kill(); app.exit(1); });
  void app.whenReady().then(async () => {
    if (UPDATES) {
      // A downloaded version is applied before the home screen opens; an interrupted update is finished or left to run.
      const updated = process.argv.includes('--holdout-updated');
      const next = await startup(env, proc, { target: FOLDER, current: app.getVersion(), updated }).catch(e => { env.log(`startup: ${e instanceof Error ? e.message : e}`); return 'run' as const; });
      if (next === 'exit' || (next === 'apply' && await handOver(env, proc, { target: FOLDER, self: process.pid, args: TEST }))) { app.exit(0); return; }
      if (!updated) setTimeout(checkForUpdate, 30_000); // in case the home screen never asks
    }
    protocol.handle('holdout-app', req => { const page = Object.hasOwn(PAGES, bare(req.url)) ? PAGES[bare(req.url)] : null; return page ? new Response(readFileSync(join(ROOT, page[0])), { headers: { 'content-type': page[1] } }) : new Response(null, { status: 404 }); });
    session.defaultSession.setPermissionRequestHandler((_c, permission, done, details) => done(mayHave(permission, details.requestingUrl)));
    session.defaultSession.setPermissionCheckHandler((_c, permission, origin, details) => mayHave(permission, details.requestingUrl ?? origin));
    session.defaultSession.setDevicePermissionHandler(() => false);
    session.defaultSession.on('will-download', e => e.preventDefault());
    if (SMOKE) await smoke(); else await showHome();
  });
}
