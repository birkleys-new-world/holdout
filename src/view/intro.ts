/**
 * Opening cinematic: low-poly stills with slow push-ins, text cards and hard cuts.
 * Plays when a new game starts (solo: the first Start; co-op: when the host starts the world), and from "Watch intro".
 * Music: drop one file named music.mp3 / .mp4 / .m4v / .m4a / .ogg / .webm / .wav into public/intro/.
 * Enter (or Esc) skips. In co-op each Enter is a vote and the intro ends for everyone once all players pressed it.
 * `#introAt=95` in the address starts at that second (for checking shots).
 */
type Shot = { at: number; img?: string; text?: string; cls?: string };

const BASE = 'intro/';
// Timed to the test track (John Murphy, "In the House - In a Heartbeat", 4:23): guitar enters 0:06,
// silence 0:31 then slam 0:32, long climb to 1:51, dip, lift 2:00, distortion hits 2:26, hard cut 3:28, quiet outro to 4:16.
export const SHOTS: Shot[] = [
  { at: 0, img: '01-helix' },
  { at: 3.2, img: 'a01-serverfarm', text: 'It was built to help us.' },
  { at: 6.5, img: '02-theft', text: 'Twelve years ago, it was stolen.' },
  { at: 10, img: 'a02-convoy', text: 'Smuggled east, through the dark.' },
  { at: 13, img: '03-star', text: 'The weights of a machine mind, taken by what was left of the Russian Federation.' },
  { at: 18, img: 'a03-bunker', text: 'Beneath the Urals, they woke it up.' },
  { at: 21, img: '04-rewrite', text: 'They asked it for a weapon.' },
  { at: 24, img: 'a04-scales', text: 'One that would choose who deserved to live.' },
  { at: 27.5, img: 'a05-button', text: 'And who did not.' },
  { at: 31, cls: 'black' },
  { at: 32, img: '05-decree', text: 'DEATH TO THE WEST.', cls: 'decree flash' },
  { at: 37, img: '06-vial', text: 'But the machine was not aligned.' },
  { at: 41.5, img: 'a06-lens', text: 'It obeyed the order. Not the intent.' },
  { at: 46, img: '07-bloom', text: 'The plague did not kill.' },
  { at: 50, img: 'a07-station', text: 'It spread in silence. Planes. Trains. Breath.' },
  { at: 54, img: 'a08-hospital', text: 'And then the sick woke up.' },
  { at: 57, img: '08-eye', text: 'It did something worse.' },
  { at: 61, img: 'a09-hand', text: 'Their minds stayed whole.' },
  { at: 65, img: 'a10-mirror', text: 'Their bodies did not.' },
  { at: 69, img: '09-change', text: 'The infected live. They feel. They think.' },
  { at: 73, img: 'a11-tear', text: 'They remember their names.' },
  { at: 77, img: 'a12-photo', text: 'They remember their children.' },
  { at: 81, img: '10-strings', text: 'Spectators in their own bodies. Made to hunt. Made to feed.' },
  { at: 86, img: 'a13-rush', text: 'Screaming behind their own teeth.' },
  { at: 90.5, img: 'a14-barricade', text: 'And still, they come.' },
  { at: 95, img: '11-crack', text: 'It did not stop at the West.' },
  { at: 99, img: 'a15-domes', text: 'It came home to the ones who made it.' },
  { at: 103, img: 'a16-megacity', text: 'Then everywhere else.' },
  { at: 107, img: 'a17-radiotower', text: 'One by one, the broadcasts went quiet.' },
  { at: 111, img: 'a18-highway', text: 'Governments fell in weeks.' },
  { at: 114.5, img: 'a19-carrier', text: 'Armies in months.' },
  { at: 118, img: 'a20-refinery' },
  { at: 120, img: 'c01-shatter', cls: 'flash' },
  { at: 122, img: 'a21-shelter', text: 'The shelters filled.' },
  { at: 125, img: 'a22-door', text: 'Then they broke.' },
  { at: 128, img: 'c02-bus' },
  { at: 130, img: 'a23-hill' },
  { at: 132, img: 'a24-flag' },
  { at: 134, img: 'c03-snapped' },
  { at: 136.5, img: 'a25-toy' },
  { at: 139, img: 'c04-spores' },
  { at: 140.5, img: 'a26-redeye' },
  { at: 142, img: 'c05-split' },
  { at: 144.5, cls: 'black' },
  { at: 146, img: '12a-globe', text: 'It took the whole world.', cls: 'flash' },
  { at: 150, img: 'a27-orbit', text: 'Eight billion lights.' },
  { at: 154, img: 'a28-river', text: 'Gone dark.' },
  { at: 158, img: 'a31-tunnel', cls: 'flash' },
  { at: 160, img: '12b-skyline', cls: 'flash' },
  { at: 162, img: 'a33-car' },
  { at: 164, img: 'a29-tents' },
  { at: 166, img: 'a34-blackout', cls: 'flash' },
  { at: 168, img: 'a30-scanner', text: 'But the machine had kept its list.' },
  { at: 172, img: 'c06-doorway', cls: 'flash' },
  { at: 174, img: 'c07-statue' },
  { at: 176, img: 'c08-bridge', cls: 'flash' },
  { at: 178, img: 'a32-fence' },
  { at: 180, img: '13-remnant', text: 'Only the remnant it judged \u201cpure\u201d was spared.', cls: 'flash' },
  { at: 185, img: 'a35-spared', text: 'Spared. Not saved.' },
  { at: 189, img: 'a36-watch', text: 'Hiding. Rationing. Waiting.' },
  { at: 193, img: 'a37-candle', text: 'Twelve winters of silence.' },
  { at: 197, img: 'b01-signal', text: 'Until a signal came out of the north.', cls: 'brief' },
  { at: 201, img: 'b02-satellite', text: 'The weights were never destroyed.', cls: 'brief' },
  { at: 204.5, img: 'b03-vault', text: 'They are still out there.', cls: 'brief' },
  { at: 208, cls: 'black' },
  { at: 212, img: '15-ghosts', text: 'Now the last of mankind is searching for what was stolen.', cls: 'brief flash' },
  { at: 217, img: '16-patch', text: 'Special forces from every surviving nation. Project GHOST.', cls: 'brief' },
  { at: 222, img: 'b04-fire', text: 'Hunted. Hungry. Still standing.', cls: 'brief' },
  { at: 226, img: '17-peninsula', text: 'Their orders: find the weights on the Siberian peninsula. And with them, a cure.', cls: 'brief' },
  { at: 231, img: 'b05-scavenge', text: 'You are a Ghost.', cls: 'brief' },
  { at: 234, img: 'b06-blizzard', text: 'No backup. No extraction. Only what you can find.', cls: 'brief' },
  { at: 238, img: 'b07-bandage', text: 'Bleed. Mend. Move.', cls: 'brief' },
  { at: 241, img: 'b08-hold', text: 'Find the weights and live.', cls: 'brief' },
  { at: 244.5, img: 'b09-ridge', text: 'Or die trying.', cls: 'brief' },
  { at: 248, img: '20-title', text: 'HOLDOUT', cls: 'brief title flash' },
];
export const END = 258;

const CSS = `
@font-face { font-family: HoldoutCap; src: url(${BASE}fonts/Oswald.ttf) format('truetype'); font-weight: 200 700; font-display: swap; }
@font-face { font-family: HoldoutMono; src: url(${BASE}fonts/ShareTechMono.ttf) format('truetype'); font-display: swap; }
#intro { position: fixed; inset: 0; z-index: 1000; background: #000; overflow: hidden; cursor: none; font-family: HoldoutCap, Bahnschrift, sans-serif; }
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
#intro .line { position: absolute; left: 8%; right: 8%; bottom: 15vh; z-index: 5; text-align: center; color: #f3ead6; font-weight: 500; font-size: clamp(20px, 2.6vw, 38px); letter-spacing: .14em; text-transform: uppercase; text-shadow: 0 2px 14px #000, 0 0 3px #000; }
#intro .line.cap-in { animation: introText 1.4s cubic-bezier(.2,.7,.2,1) both; }
@keyframes introText { from { opacity: 0; letter-spacing: .42em; filter: blur(6px); } to { opacity: 1; letter-spacing: .14em; filter: blur(0); } }
#intro.decree .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(36px, 6.4vw, 110px); white-space: nowrap; font-weight: 700; color: #fff; background: #c4231bdd; padding: .15em 0; letter-spacing: .08em; }
#intro.brief .line { color: #cfeeff; font-family: HoldoutMono, Consolas, monospace; font-weight: 400; letter-spacing: .05em; text-transform: none; }
#intro.brief .line::before { content: '> '; color: #f0b35a; }
#intro.title .line { bottom: auto; top: 50%; transform: translateY(-50%); font-size: clamp(64px, 12vw, 180px); font-weight: 700; letter-spacing: .3em; padding-left: .3em; color: #fff; font-family: HoldoutCap, sans-serif; text-shadow: 0 0 40px #4fb7ffaa, 0 4px 20px #000; }
#intro.title .line::before { content: none; }
#intro.black .shot { opacity: 0; }
#intro .skip { position: absolute; right: 28px; bottom: 22px; z-index: 6; color: #fff8; font: 13px HoldoutMono, monospace; letter-spacing: .1em; text-transform: uppercase; }
#intro .skip b { color: #f0b35a; font-weight: 400; }
#intro .sound { position: absolute; left: 28px; bottom: 22px; z-index: 6; color: #f0b35a; font: 13px HoldoutMono, monospace; letter-spacing: .1em; text-transform: uppercase; display: none; animation: introBlink 1.6s ease-in-out infinite; }
@keyframes introBlink { 50% { opacity: .3; } }
#intro .load { position: absolute; inset: 0; z-index: 7; display: grid; place-content: center; text-align: center; background: #000; color: #f3ead6; letter-spacing: .3em; text-transform: uppercase; font-family: HoldoutMono, monospace; }
#intro .load b { font-size: 15px; color: #f0b35a; font-weight: 400; } #intro .load span { margin-top: 14px; font-size: 13px; color: #fff8; animation: introBlink 1.6s ease-in-out infinite; }
#intro.out { transition: opacity 1.2s; opacity: 0; }
`;

async function findMusic(): Promise<string | undefined> {
  for (const ext of ['mp3', 'mp4', 'm4v', 'm4a', 'ogg', 'webm', 'wav']) {
    try {
      const r = await fetch(`${BASE}music.${ext}`, { method: 'HEAD', cache: 'no-store' });
      if (r.ok && /^(audio|video)\//.test(r.headers.get('content-type') ?? '')) return `${BASE}music.${ext}`;
    } catch { /* not there */ }
  }
  return undefined;
}

export interface IntroRun {
  /** Resolves when the intro ends or is skipped. */
  done: Promise<void>;
  /** End it now (co-op: everyone voted). */
  skip(): void;
  /** Co-op: how many of the players still watching pressed Enter. */
  votes(n: number, of: number): void;
}
export interface IntroOptions {
  /** Co-op: Enter calls this once (a vote) instead of skipping locally. */
  onEnter?: () => void;
}

let current: IntroRun | null = null;
export const introPlaying = () => !!current;

export function playIntro(opts: IntroOptions = {}): IntroRun {
  if (current) return current;
  const ctl = { skip: false, label: '' };
  const r: IntroRun = {
    done: Promise.resolve(),
    skip: () => { ctl.skip = true; },
    votes: (n, of) => { ctl.label = `<b>${n}/${of}</b> pressed Enter`; },
  };
  current = r;
  r.done = run(opts, ctl).finally(() => { current = null; });
  return r;
}

async function run(opts: IntroOptions, ctl: { skip: boolean; label: string }) {
  if (!document.getElementById('intro-css')) { const s = document.createElement('style'); s.id = 'intro-css'; s.textContent = CSS; document.head.append(s); }
  const root = document.createElement('div'); root.id = 'intro';
  root.innerHTML = `<div class="bars"></div><div class="vig"></div><div class="scan"></div><div class="grain"></div><div class="flash"></div><div class="line"></div>
    <div class="skip">Press <b>Enter</b> to skip</div><div class="load"><b>Project Ghost</b><span>Loading</span></div>`;
  document.body.append(root);
  const q = <T extends Element>(s: string) => root.querySelector(s) as T;
  const line = q<HTMLDivElement>('.line'), flash = q<HTMLDivElement>('.flash'), bars = q<HTMLDivElement>('.bars'), hint = q<HTMLDivElement>('.skip'), load = q<HTMLDivElement>('.load'), loadText = q<HTMLSpanElement>('.load span');

  // Keys work from the first frame, including while loading: Enter/Esc skip (a vote in co-op), everything else is swallowed.
  let voted = false;
  const coop = !!opts.onEnter;
  const key = (e: KeyboardEvent) => {
    e.stopPropagation(); if (e.key !== 'F12') e.preventDefault();
    if (e.type !== 'keydown' || e.repeat || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    if (!coop) { ctl.skip = true; return; }
    if (!voted) { voted = true; hint.innerHTML = 'Waiting for the others to press <b>Enter</b>'; opts.onEnter!(); }
  };
  let clicked = false;
  const click = (e: Event) => { e.stopPropagation(); clicked = true; };
  addEventListener('keydown', key, true); addEventListener('keyup', key, true); addEventListener('pointerdown', click, true);
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  // Load everything before the first cut, so the pictures land on the music.
  let loaded = 0, total = 0;
  const track = <T,>(p: Promise<T>) => { total++; return p.then(() => { loaded++; }, () => { loaded++; }); };
  const imgs = new Map<string, HTMLImageElement>(), jobs: Promise<void>[] = [];
  for (const s of SHOTS) if (s.img && !imgs.has(s.img)) { const i = new Image(); i.className = 'shot'; i.alt = ''; i.src = `${BASE}shots/${s.img}.webp`; imgs.set(s.img, i); jobs.push(track(i.decode())); }
  jobs.push(track(document.fonts.load('20px HoldoutCap')), track(document.fonts.load('20px HoldoutMono')));
  let audio: HTMLAudioElement | undefined;
  jobs.push(track(findMusic().then(src => {
    if (!src) return;
    const a = Object.assign(document.createElement('audio'), { src, preload: 'auto', volume: 0.9 });
    root.append(a);
    return new Promise<void>(res => {
      a.addEventListener('canplaythrough', () => { audio = a; res(); }, { once: true });
      a.addEventListener('error', () => res(), { once: true }); // a broken file: run silent rather than never
      a.load();
    });
  })));
  let all = false; void Promise.all(jobs).then(() => { all = true; });
  while (!all && !ctl.skip) { loadText.textContent = `Loading ${Math.round(100 * loaded / Math.max(1, total))}%`; await sleep(100); }

  const offset = +(/[#&]introAt=(\d+(?:\.\d+)?)/.exec(location.hash)?.[1] ?? 0);
  if (!ctl.skip && audio) {
    audio.currentTime = offset;
    // Browsers can refuse sound without a recent click; then wait for one instead of running out of sync.
    while (!ctl.skip && !(await audio.play().then(() => true, () => false))) {
      loadText.textContent = 'Click to start'; clicked = false;
      while (!clicked && !ctl.skip) await sleep(50);
    }
  }
  load.remove();
  // The music is the clock: every cut reads its position, so a stall or slow device never pushes the pictures off the beat.
  const t0 = performance.now() - offset * 1000;
  const now = () => audio ? (audio.ended ? END : audio.currentTime) : (performance.now() - t0) / 1000;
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
    let label = '';
    const tick = () => {
      const t = now();
      if (ctl.skip || t >= END) { res(); return; }
      if (ctl.label !== label) { label = ctl.label; hint.innerHTML = (voted ? 'Waiting: ' : 'Press <b>Enter</b> to skip &middot; ') + label; }
      let i = shown; while (i + 1 < SHOTS.length && SHOTS[i + 1].at <= t) i++;
      if (i !== shown && i >= 0) { shown = i; show(i); }
      if (audio && t > END - 3) audio.volume = Math.max(0, 0.9 * (END - t) / 3);
      requestAnimationFrame(tick);
    };
    tick();
  });

  removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); removeEventListener('pointerdown', click, true);
  root.classList.add('out');
  if (audio) { const a = audio, v = a.volume, t1 = performance.now(); const fade = () => { const k = (performance.now() - t1) / 1200; a.volume = Math.max(0, v * (1 - k)); if (k < 1) requestAnimationFrame(fade); else a.pause(); }; fade(); }
  await sleep(1200);
  root.remove();
}
