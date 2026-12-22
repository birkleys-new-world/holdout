/**
 * Opening cinematic: low-poly stills with slow push-ins, text cards and hard cuts.
 * Shots and script follow docs/intro/STORYBOARD.md. Music is optional: drop a file named
 * music.mp3 / .mp4 / .m4a / .ogg / .webm / .wav into public/intro/ and it plays under the intro.
 * Hold any key or mouse button to skip. `#introAt=95` in the address starts at that second (for checking shots).
 */
type Shot = { at: number; img?: string; text?: string; cls?: string };

const BASE = 'intro/';
// Timed to the test track (John Murphy, "In the House - In a Heartbeat", 4:23): guitar enters 0:06,
// silence 0:31 then slam 0:32, long climb to 1:51, dip, lift 2:00, distortion hits 2:26, hard cut 3:28, quiet outro to 4:16.
const SHOTS: Shot[] = [
  { at: 0, img: '01-helix' },
  { at: 6.5, img: '02-theft', text: 'Twelve years ago, it was stolen.' },
  { at: 13, img: '03-star', text: 'The weights of a machine mind, taken by what was left of the Russian Federation.' },
  { at: 21, img: '04-rewrite', text: 'They asked it for a weapon. One that would choose who deserved to live.' },
  { at: 31, cls: 'black' },
  { at: 32, img: '05-decree', text: 'DEATH TO THE WEST.', cls: 'decree flash' },
  { at: 37, img: '06-vial', text: 'But the machine was not aligned.' },
  { at: 46, img: '07-bloom', text: 'The plague did not kill.' },
  { at: 57, img: '08-eye', text: 'It did something worse.' },
  { at: 69, img: '09-change', text: 'The infected live. They feel. They think.' },
  { at: 81, img: '10-strings', text: 'Spectators in their own bodies. Made to hunt. Made to feed.' },
  { at: 95, img: '11-crack', text: 'It did not stop at the West.' },
  { at: 111, img: '08-eye' },
  { at: 120, img: '03-star', cls: 'flash' },
  { at: 128, img: '09-change' },
  { at: 134, img: '10-strings' },
  { at: 139, img: '07-bloom' },
  { at: 142, img: '11-crack' },
  { at: 144.5, cls: 'black' },
  { at: 146, img: '12a-globe', text: 'It took the whole world.', cls: 'flash' },
  { at: 160, img: '12b-skyline', cls: 'flash' },
  { at: 170, img: '09-change', cls: 'flash' },
  { at: 172, img: '05-decree' },
  { at: 174, img: '11-crack', cls: 'flash' },
  { at: 176, img: '12b-skyline' },
  { at: 180, img: '13-remnant', text: 'Only the remnant it judged \u201cpure\u201d was spared.', cls: 'flash' },
  { at: 208, cls: 'black' },
  { at: 212, img: '15-ghosts', text: 'Now the last of mankind is searching for what was stolen.', cls: 'brief' },
  { at: 219, img: '16-patch', text: 'Special forces from every surviving nation. Project GHOST.', cls: 'brief' },
  { at: 226, img: '17-peninsula', text: 'Their orders: find the weights on the Siberian peninsula. And with them, a cure.', cls: 'brief' },
  { at: 233, img: '18-jump', text: 'You are a Ghost. No backup. No extraction. Only what you can find.', cls: 'brief' },
  { at: 240, img: '19-freefall', text: 'Find the weights and live. Or die trying.', cls: 'brief' },
  { at: 248, img: '20-title', text: 'HOLDOUT', cls: 'brief title flash' },
];
const END = 258;
const HOLD = 0.8; // seconds of holding to skip
const SEEN = 'holdout.introSeen';

const CSS = `
#intro { position: fixed; inset: 0; z-index: 100; background: #000; overflow: hidden; cursor: default; font-family: Bahnschrift, "DIN Alternate", "Roboto Condensed", sans-serif; }
#intro .shot { position: absolute; inset: -2%; width: 104%; height: 104%; object-fit: cover; animation: introKb var(--d) linear forwards; }
#intro .shot.alt { transform-origin: 30% 60%; animation-name: introKb2; }
@keyframes introKb { from { transform: scale(1.02); } to { transform: scale(1.14); } }
@keyframes introKb2 { from { transform: scale(1.14) translateX(1.5%); } to { transform: scale(1.03) translateX(-1%); } }
#intro .bars::before, #intro .bars::after { content: ''; position: absolute; left: 0; right: 0; height: 9vh; background: #000; z-index: 3; }
#intro .bars::before { top: 0; } #intro .bars::after { bottom: 0; }
#intro .grain { position: absolute; inset: -50%; z-index: 2; opacity: .13; pointer-events: none; animation: introGrain .5s steps(4) infinite;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
@keyframes introGrain { 0% { transform: translate(0,0); } 25% { transform: translate(-3%,2%); } 50% { transform: translate(2%,-3%); } 75% { transform: translate(-2%,-1%); } }
#intro .vig { position: absolute; inset: 0; z-index: 2; background: radial-gradient(ellipse at center, transparent 45%, #000c 100%); }
#intro .scan { position: absolute; inset: 0; z-index: 2; opacity: 0; background: repeating-linear-gradient(0deg, #8fd4ff10 0 1px, transparent 1px 3px); transition: opacity .6s; }
#intro.brief .scan { opacity: 1; }
#intro .flash { position: absolute; inset: 0; z-index: 4; background: #fff; opacity: 0; pointer-events: none; }
#intro .flash.go { animation: introFlash .45s ease-out; }
@keyframes introFlash { from { opacity: .9; } to { opacity: 0; } }
#intro .line { position: absolute; left: 8%; right: 8%; bottom: 15vh; z-index: 5; text-align: center; color: #f3ead6; font-size: clamp(18px, 2.4vw, 34px); letter-spacing: .12em; text-transform: uppercase; text-shadow: 0 2px 14px #000, 0 0 3px #000; }
#intro .line.cap-in { animation: introText 1.4s cubic-bezier(.2,.7,.2,1) both; }
@keyframes introText { from { opacity: 0; letter-spacing: .4em; filter: blur(6px); } to { opacity: 1; letter-spacing: .12em; filter: blur(0); } }
#intro.decree .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(36px, 6.4vw, 110px); white-space: nowrap; font-weight: 700; color: #fff; background: #c4231bdd; padding: .2em 0; letter-spacing: .08em; }
#intro.brief .line { color: #cfeeff; font-family: Consolas, "Roboto Mono", monospace; letter-spacing: .06em; text-transform: none; }
#intro.brief .line::before { content: '> '; color: #f0b35a; }
#intro.title .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(64px, 12vw, 180px); font-weight: 700; letter-spacing: .3em; padding-left: .3em; color: #fff; font-family: Bahnschrift, "DIN Alternate", sans-serif; text-shadow: 0 0 40px #4fb7ffaa, 0 4px 20px #000; }
#intro.title .line::before { content: none; }
#intro.black .shot { opacity: 0; }
#intro .skip { position: absolute; right: 28px; bottom: 22px; z-index: 6; display: flex; gap: 10px; align-items: center; color: #fff8; font-size: 13px; letter-spacing: .1em; text-transform: uppercase; }
#intro .skip svg { width: 26px; height: 26px; transform: rotate(-90deg); } #intro .skip circle { fill: none; stroke-width: 3; } #intro .skip .ring { stroke: #f0b35a; stroke-dasharray: 69.1; stroke-dashoffset: 69.1; }
#intro .gate { position: absolute; inset: 0; z-index: 7; display: grid; place-content: center; text-align: center; background: #000; color: #f3ead6; letter-spacing: .3em; text-transform: uppercase; cursor: pointer; }
#intro .gate b { font-size: 15px; color: #f0b35a; font-weight: 600; } #intro .gate span { margin-top: 14px; font-size: 13px; color: #fff8; animation: introBlink 1.6s ease-in-out infinite; }
@keyframes introBlink { 50% { opacity: .3; } }
#intro.out { transition: opacity 1.2s; opacity: 0; }
`;

export const introSeen = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } };

async function findMusic(): Promise<string | undefined> {
  for (const ext of ['mp3', 'mp4', 'm4v', 'm4a', 'ogg', 'webm', 'wav']) {
    try {
      const r = await fetch(`${BASE}music.${ext}`, { method: 'HEAD', cache: 'no-store' });
      if (r.ok && /^(audio|video)\//.test(r.headers.get('content-type') ?? '')) return `${BASE}music.${ext}`;
    } catch { /* not there */ }
  }
  return undefined;
}

let running: Promise<void> | null = null;

/** Plays the intro over everything. Resolves when it ends or is skipped. */
export function playIntro(): Promise<void> {
  return running ??= run().finally(() => { running = null; });
}

async function run() {
  if (!document.getElementById('intro-css')) { const s = document.createElement('style'); s.id = 'intro-css'; s.textContent = CSS; document.head.append(s); }
  const root = document.createElement('div'); root.id = 'intro';
  root.innerHTML = `<div class="bars"></div><div class="vig"></div><div class="scan"></div><div class="grain"></div><div class="flash"></div><div class="line"></div>
    <div class="skip"><svg viewBox="0 0 26 26"><circle cx="13" cy="13" r="11" stroke="#fff3"/><circle class="ring" cx="13" cy="13" r="11"/></svg>Hold to skip</div>
    <div class="gate"><b>Project Ghost</b><span>Click to begin</span></div>`;
  document.body.append(root);
  const q = <T extends Element>(s: string) => root.querySelector(s) as T;
  const line = q<HTMLDivElement>('.line'), flash = q<HTMLDivElement>('.flash'), ring = q<SVGCircleElement>('.ring'), bars = q<HTMLDivElement>('.bars');
  // Preload every still while the gate is up.
  const imgs = new Map<string, HTMLImageElement>();
  for (const s of SHOTS) if (s.img && !imgs.has(s.img)) { const i = new Image(); i.src = `${BASE}shots/${s.img}.webp`; i.className = 'shot'; i.alt = ''; imgs.set(s.img, i); }
  const music = findMusic();

  // Browsers only allow sound after a click, so the gate doubles as that click.
  let holding = 0, done = false;
  const stopKeys = (e: Event) => { e.stopPropagation(); if (e instanceof KeyboardEvent && e.key !== 'F12') e.preventDefault(); };
  const down = (e: Event) => { stopKeys(e); if (!(e instanceof KeyboardEvent && e.repeat)) holding ||= performance.now(); };
  const up = (e: Event) => { stopKeys(e); holding = 0; };
  await new Promise<void>(res => q<HTMLDivElement>('.gate').addEventListener('click', e => { e.stopPropagation(); res(); }, { once: true }));
  q<HTMLDivElement>('.gate').remove();
  for (const [t, f] of [['keydown', down], ['keyup', up], ['pointerdown', down], ['pointerup', up]] as const) addEventListener(t, f, true);

  const src = await music;
  const audio = src ? Object.assign(document.createElement('audio'), { src, volume: 0.9 }) : undefined;
  const offset = +(/[#&]introAt=(\d+(?:\.\d+)?)/.exec(location.hash)?.[1] ?? 0);
  if (audio) { audio.currentTime = offset; audio.play().catch(() => { /* no sound, the intro still runs */ }); }
  const t0 = performance.now() - offset * 1000;
  let shown = -1;

  const show = (i: number) => {
    const s = SHOTS[i], next = SHOTS[i + 1]?.at ?? END;
    root.className = s.cls?.replace('flash', '').trim() ?? '';
    root.querySelector('.shot')?.remove();
    if (s.img) { const img = imgs.get(s.img)!; img.classList.toggle('alt', i % 2 === 1); img.style.setProperty('--d', `${next - s.at + 1}s`); img.style.animation = 'none'; void img.offsetWidth; img.style.animation = ''; bars.before(img); }
    line.textContent = s.text ?? ''; line.classList.remove('cap-in'); void line.offsetWidth; if (s.text) line.classList.add('cap-in'); // not 'in': index.html hides .in outside co-op
    if (s.cls?.includes('flash')) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
  };

  await new Promise<void>(res => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const held = holding ? (performance.now() - holding) / 1000 : 0;
      ring.style.strokeDashoffset = String(69.1 * (1 - Math.min(1, held / HOLD)));
      if (held >= HOLD || t >= END) { done = true; res(); return; }
      let i = shown; while (i + 1 < SHOTS.length && SHOTS[i + 1].at <= t) i++;
      if (i !== shown && i >= 0) { shown = i; show(i); }
      if (audio && t > END - 3) audio.volume = Math.max(0, 0.9 * (END - t) / 3);
      requestAnimationFrame(tick);
    };
    tick();
  });

  for (const [t, f] of [['keydown', down], ['keyup', up], ['pointerdown', down], ['pointerup', up]] as const) removeEventListener(t, f, true);
  try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
  root.classList.add('out');
  if (audio) { const v = audio.volume; const t1 = performance.now(); const fade = () => { const k = (performance.now() - t1) / 1200; audio.volume = Math.max(0, v * (1 - k)); if (k < 1) requestAnimationFrame(fade); else audio.pause(); }; fade(); }
  await new Promise(r => setTimeout(r, done ? 1200 : 0));
  root.remove();
}
