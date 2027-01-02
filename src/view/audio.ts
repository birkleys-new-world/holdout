// Recorded sounds (CC0: the Free Firearm Sound Library and packs from OpenGameArt), with a few still synthesised.
// Positional: volume, pan and muffling come from where it happened.
import { SHOTS } from './gunsounds.ts';
import { weapon, type GunId } from '../sim/config.ts';
import { flat, level, onto, STOREY } from '../sim/levels.ts';
import { opt } from '../settings.ts';
import type { SimEvent } from '../sim/sim.ts';
import { carries } from '../sim/sirens.ts';
import { DOG_CALLS, warning } from './dogcalls.ts';
import type { DogSound } from '../sim/dog.ts';
export { DOG_CALLS };

/** Footsteps for each GROUND type. */
const STEPS = ['step_leaf', 'step_stone', 'step_dirt', 'step_stone', 'step_wood', 'step_stone', 'step_stone', 'step_leaf', 'step_dirt', 'step_leaf', 'step_dirt', 'step_dirt', 'step_stone'];
const rnd = (a: number, b: number) => a + (b - a) * Math.random();
const files = import.meta.glob<string>('../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' });
type Group = 'guns' | 'zombies' | 'steps' | 'world' | 'alerts';
const GROUPS: Record<Exclude<Group, 'world'>, string> = {
  guns: 'shot explosion impact ricochet magout magin rack pump shell dry jam round click swap shove stab hit pin', zombies: 'groan blood sever bash hurt scream inhale butcher',
  steps: 'step', alerts: 'ping down up died phase plane dusk radio alarm wail',
};
const GROUP = new Map(Object.entries(GROUPS).flatMap(([g, l]) => l.split(' ').map(n => [n, g as Group] as const)));
/** Which volume slider an event goes by. */
const groupOf = (e: SimEvent): Group => e.t === 'dog' ? warning(e.say) ? 'alerts' : 'world' : GROUP.get(e.t === 'sound' ? e.id : e.t) ?? 'world';
interface Out { node: AudioNode; t: number; far: number }

export class Audio {
  ctx: AudioContext | null = null; master!: GainNode; verb!: ConvolverNode; noise!: AudioBuffer;
  px = 0; pz = 0; occluded: (x: number, z: number) => boolean = () => false; private groans = 0; private lastStep = 0;
  /** Recordings by name: `idle` holds idle_1, idle_2 and so on. */
  private bank = new Map<string, AudioBuffer[]>(); private last = new Map<string, number>(); private shots: GainNode[] = [];
  /** What is underfoot, as a GROUND number. */
  surface: (x: number, z: number) => number = () => 0;
  private async load() {
    await Promise.all(Object.entries(files).map(async ([path, url]) => {
      const name = path.split('/').pop()!.replace(/_\d+\.mp3$/, '');
      try { const b = this.trim(await this.ctx!.decodeAudioData(await (await fetch(url)).arrayBuffer())), l = this.bank.get(name); if (l) l.push(b); else this.bank.set(name, [b]); } catch (e) { console.warn('Could not load a sound', name, e); }
    }));
  }
  /** Some browsers leave the MP3 encoder's silence at the start; a gunshot has to be instant. */
  private trim(b: AudioBuffer) {
    const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < 0.01) i++;
    i = Math.max(0, i - 40); if (i < 100 || i > d.length / 2) return b;
    const c = this.ctx!.createBuffer(1, d.length - i, b.sampleRate); c.getChannelData(0).set(d.subarray(i)); return c;
  }
  /** Play a recording, never the same take twice running. False if it hasn't loaded, so a synthesised one can stand in. */
  private play(o: Out | null, name: string, vol: number, rate = 1, delay = 0, vary = 0.06): GainNode | null {
    const l = this.bank.get(name); if (!l) return null; const c = this.ctx!; if (!o) return this.mute ??= c.createGain();
    let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === this.last.get(name)) i = (i + 1) % l.length; this.last.set(name, i);
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = l[i]; s.playbackRate.value = rate * rnd(1 - vary, 1 + vary); g.gain.value = vol; s.connect(g); g.connect(o.node); s.start(o.t + delay); return g;
  }
  private mute: GainNode | null = null;
  /** After the compressor, so turning it down never changes how things sound against each other. */
  private out!: GainNode; /** Everything that hums along: wind, rain, engines, fire. */ private ambient!: GainNode;
  /** Which volume slider the sound being made belongs to. */
  private group: Group = 'world';
  /** Take up the volume settings. */
  levels() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(opt('hush') && !document.hasFocus() ? 0 : (opt('volume') / 100) ** 1.6, t, 0.03); this.ambient.gain.setTargetAtTime((opt('world') / 100) ** 1.6, t, 0.03);
  }
  /** Something to hear while moving a volume slider. */
  sample(id: string) {
    const x = this.px, z = this.pz + 1.5;
    if (id === 'guns') this.onEvent({ t: 'shot', x, z, weapon: 'pistol' } as SimEvent); else if (id === 'zombies') this.onEvent({ t: 'groan', x, z, mood: 'alert', kind: 'walker' } as SimEvent);
    else if (id === 'steps') for (let i = 0; i < 4; i++) setTimeout(() => { this.group = 'steps'; this.footstep(x, z, 6); this.group = 'world'; }, i * 380);
    else if (id === 'world') this.onEvent({ t: 'door', x, z, open: true } as SimEvent); else if (id === 'alerts' || id === 'volume') this.onEvent({ t: 'ping', p: 0, x, z, kind: 'look' } as unknown as SimEvent);
  }
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.out = c.createGain(); comp.connect(this.out); this.out.connect(c.destination); this.ambient = c.createGain(); this.levels();
    this.master = c.createGain(); this.master.gain.value = 0.75; const muffle = this.muffle = c.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.5; this.master.connect(muffle); muffle.connect(comp); this.ambient.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate);
    for (let k = 0; k < 2; k++) { const b = ir.getChannelData(k); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 3.4); }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.28; this.verb.connect(vg); vg.connect(this.master);
    addEventListener('focus', () => this.levels()); addEventListener('blur', () => this.levels());
    void this.load();
    // Night bed: wind.
    const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; const g = c.createGain(); g.gain.value = 0.045;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09; const lg = c.createGain(); lg.gain.value = 0.025; lfo.connect(lg); lg.connect(g.gain); lfo.start(); w.connect(f); f.connect(g); g.connect(this.ambient); w.start();
  }
  /** Metres to a sound, storeys counted. */
  private far(x: number, z: number) { return Math.hypot(flat(x) - flat(this.px), z - this.pz, (level(x) - level(this.px)) * STOREY); }
  /** reach: how far it goes before it has faded much. clear: the dullest that distance and walls may make it (Hz). */
  private at(x: number, z: number, vol: number, wet = 0.3, reach = 6, clear = 0): Out | null {
    const c = this.ctx; if (!c || c.state !== 'running') return null;
    const dx = flat(x) - flat(this.px), d = this.far(x, z), g = vol / (1 + (d / reach) ** 1.7);
    const v = g * (opt(this.group) / 100) ** 1.6; if (g < 0.004 || v < 0.0005) return null;
    const node = c.createGain(); node.gain.value = v;
    const pan = c.createStereoPanner(); pan.pan.value = Math.max(-0.85, Math.min(0.85, dx / 12));
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(clear, Math.max(500, 16000 / (1 + d * 0.16)) * (d > 1.5 && this.occluded(x, z) ? 0.22 : 1));
    node.connect(lp); lp.connect(pan); pan.connect(this.master); const s = c.createGain(); s.gain.value = wet; pan.connect(s); s.connect(this.verb);
    return { node, t: c.currentTime, far: d };
  }
  private nz(o: Out | null, dur: number, type: BiquadFilterType, f0: number, f1: number, vol: number, q = 0.7, delay = 0, attack = 0.001) {
    if (!o) return; const c = this.ctx!, t = o.t + delay, s = c.createBufferSource(); s.buffer = this.noise; s.loop = dur > 2.5; // longer than the recording
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(o.node); s.start(t, rnd(0, 1.4), dur + 0.05);
  }
  private tone(o: Out | null, dur: number, type: OscillatorType, f0: number, f1: number, vol: number, delay = 0, attack = 0.001) {
    if (!o) return; const c = this.ctx!, t = o.t + delay, s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(g); g.connect(o.node); s.start(t); s.stop(t + dur + 0.02);
  }
  private click(o: Out | null, f: number, vol: number, delay = 0) { this.nz(o, 0.035, 'bandpass', f, f * 0.7, vol, 3, delay); this.tone(o, 0.03, 'square', f * 0.45, f * 0.2, vol * 0.16, delay); }
  private groan(x: number, z: number, mood: string, kind: string) {
    if (this.groans > 7) return; const o = this.at(x, z, (mood === 'attack' ? 0.62 : 0.4) * (kind === 'crawler' ? 0.45 : 1), 0.5); if (!o) return; const c = this.ctx!;
    // Slowed down a little, which makes the voices bigger and more ragged. Brutes far more.
    const pitch = (kind === 'butcher' ? 0.5 : kind === 'brute' ? 0.6 : kind === 'runner' ? 1.08 : kind === 'screamer' ? 1.4 : kind === 'crawler' ? 1.2 : kind === 'armored' ? 0.72 : 0.85) * (mood === 'alert' ? 1.06 : 1);
    if (this.play(o, mood === 'attack' ? 'attack' : 'idle', mood === 'idle' ? 0.34 : mood === 'alert' ? 0.5 : 0.55, pitch, 0, 0.1)) { this.groans++; setTimeout(() => this.groans--, 1200); return; }
    this.groans++; const dur = mood === 'attack' ? rnd(0.45, 0.75) : rnd(0.9, 1.9); setTimeout(() => this.groans--, dur * 1000);
    const base = (kind === 'butcher' ? 38 : kind === 'brute' ? 46 : kind === 'runner' ? 135 : 78) * rnd(0.85, 1.2) * (mood === 'attack' ? 1.45 : 1);
    const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(base, o.t); s.frequency.linearRampToValueAtTime(base * rnd(1.1, 1.5), o.t + dur * 0.3); s.frequency.linearRampToValueAtTime(base * 0.7, o.t + dur);
    const vib = c.createOscillator(); vib.frequency.value = rnd(17, 31); const vg = c.createGain(); vg.gain.value = base * 0.16; vib.connect(vg); vg.connect(s.frequency); vib.start(o.t); vib.stop(o.t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, o.t); g.gain.linearRampToValueAtTime(0.5, o.t + dur * 0.2); g.gain.linearRampToValueAtTime(0.0001, o.t + dur);
    for (const [f, q, v] of [[rnd(420, 640), 5, 1.2], [rnd(950, 1250), 7, 0.7], [2400, 5, 0.22]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const k = c.createGain(); k.gain.value = v; s.connect(b); b.connect(k); k.connect(g); }
    g.connect(o.node); s.start(o.t); s.stop(o.t + dur); this.nz(o, dur, 'bandpass', 900, 500, 0.09, 1.5, 0, dur * 0.3);
  }
  /** Heel, then toe. Every step gets its own weight, tone and timing, so a few recordings don't turn into a loop. */
  /** A step in water: a slosh that gets fuller the deeper it is. Made here, no recording. */
  splash(x: number, z: number, loud: number, depth: number) {
    const o = this.at(x, z, (0.05 + loud * 0.02) * rnd(0.8, 1.15), 0.15); if (!o) return;
    this.nz(o, 0.16 + depth * 0.14, 'bandpass', rnd(1500, 2600) - depth * 800, 350, 0.9, 0.8, 0, 0.012);
    this.nz(o, 0.22, 'lowpass', 700, 180, 0.6 * depth + 0.1, 0.7, 0.03, 0.02);
    for (let i = 0; i < 3; i++) this.tone(o, 0.05, 'sine', rnd(500, 1100), rnd(1200, 1900), 0.08, rnd(0.06, 0.24));
  }
  private footstep(x: number, z: number, loud: number) {
    const o = this.at(x, z, (0.018 + loud * 0.0065) * rnd(0.7, 1.15), 0.08); if (!o) return;
    const c = this.ctx!, f = STEPS[this.surface(x, z)] ?? 'step_dirt', wood = f === 'step_wood', soft = Math.min(1, loud / 8); this.foot = !this.foot;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = rnd(1300, 3200) + soft * 1800; lp.connect(o.node);
    const eq = c.createBiquadFilter(); eq.type = 'peaking'; eq.frequency.value = rnd(250, 1400); eq.Q.value = 0.9; eq.gain.value = rnd(-7, 5); eq.connect(lp);
    const to = { ...o, node: eq as AudioNode }, side = this.foot ? 1.04 : 0.95, gap = rnd(0.055, 0.085) + (1 - soft) * 0.05;
    if (!this.play(to, f, wood ? 0.75 : 1, 0.9 * side, 0, 0.13)) { this.nz(o, 0.07, 'lowpass', 700, 160, 1.2); return; }
    this.play(to, f, rnd(0.2, 0.45), 1.18 * side, gap, 0.16);
    this.nz(to, rnd(0.05, 0.08), 'lowpass', rnd(240, 380), 100, rnd(0.3, 0.55)); // the weight landing
    if (Math.random() < 0.45) this.nz(to, rnd(0.05, 0.13), 'bandpass', rnd(1400, 3600), rnd(900, 1800), rnd(0.06, 0.16), 0.8, gap * rnd(0.4, 1), 0.02); // a scuff now and then
    if (Math.random() < 0.3 && !wood) this.play(to, 'step_dirt', rnd(0.1, 0.25), rnd(1.1, 1.4), gap * 0.6); // loose grit
  }
  /** The base dog, one whole bout at a time, from DOG_CALLS. Warnings carry: across a house and the yard, and through walls. */
  private dog(x: number, z: number, say: DogSound) {
    const far = warning(say), o = far ? this.at(x, z, say === 'alarm' ? 1.5 : 1.7, 0.35, 15, 1600) : this.at(x, z, say === 'whine' ? 0.8 : 0.55, 0.3, say === 'whine' || say === 'die' ? 11 : 6, say === 'whine' ? 1300 : 0); if (!o) return;
    const call = DOG_CALLS[say], { dur, f0, f1, vol } = call;
    const throat = this.ctx!.createBiquadFilter(); throat.type = 'peaking'; throat.frequency.value = say === 'alarm' ? 1500 : say === 'bark' ? 520 : 1100; throat.Q.value = 1.1; throat.gain.value = 9; throat.connect(o.node);
    const v = { ...o, node: throat as AudioNode };
    for (const t of call.at) {
      const p = rnd(0.95, 1.05);
      if (far) { // a hard start, a chest note under it and the bite of breath over it
        this.tone(v, dur, 'sawtooth', f0 * p, f1 * p, 0.45 * vol, t, 0.012); this.tone(v, dur, 'triangle', f0 * p * 0.5, f1 * p * 0.5, 0.7 * vol, t, 0.015);
        this.nz(v, dur * 0.7, 'bandpass', f0 * 4.5, f1 * 3, 0.9 * vol, 1.2, t, 0.008);
      } else if (say === 'whine') { this.tone(v, dur * 0.55, 'sine', f0 * p, f1 * p, vol * 0.6, t, 0.09); this.tone(v, dur * 0.6, 'sine', f1 * p, f0 * p * 0.85, vol * 0.6, t + dur * 0.45, 0.06); }
      else if (say === 'die') { const drop = 1 - t * 0.28; this.tone(v, dur, 'triangle', f0 * p * drop, f1 * p * drop, vol * (1 - t * 0.4), t, 0.08); } // each whimper lower and weaker
      else if (say === 'yelp') { this.tone(v, dur, 'sawtooth', f0 * p, f1 * p, vol * 0.5, t, 0.005); this.tone(v, dur, 'sine', f0 * p * 1.5, f1 * p, vol * 0.4, t, 0.005); }
      else { this.tone(v, dur, 'triangle', f0 * p, f1 * p, vol, t, 0.03); this.nz(v, dur * 1.3, 'bandpass', 900, 500, vol * (say === 'hush' ? 1.4 : 0.5), 0.9, t, 0.03); } // a huff, or a soft boof
    }
    if (say === 'alarm') for (let t = 0, end = call.at[call.at.length - 1] + dur; t < end; t += 0.033) this.nz(v, 0.03, 'bandpass', rnd(380, 900), 300, rnd(0.25, 0.6), 2, t, 0.004); // the snarl, right through
    if (say === 'happy') for (let i = 0; i < 7; i++) this.nz(o, 0.1, 'bandpass', i % 2 ? 1500 : 2300, 900, i % 2 ? 0.25 : 0.4, 1, 0.3 + i * 0.16, 0.035); // panting
  }
  /** A small bird somewhere near: two or three thin notes. */
  chirp(x: number, z: number) { const o = this.at(x, z, 0.09, 0.3), f = rnd(2600, 4200); for (let i = 0, n = 2 + (Math.random() * 3 | 0); i < n; i++) this.tone(o, 0.06, 'sine', f * rnd(0.9, 1.15), f * rnd(1.05, 1.35), 0.35, i * rnd(0.09, 0.13), 0.01); }
  /** Something calling far off: a raven by day, something longer and lower by night. */
  farCall(x: number, z: number, night: boolean) {
    const o = this.at(x, z, night ? 0.22 : 0.16, 1);
    if (night) { const f = rnd(290, 370); this.tone(o, 1.1, 'triangle', f, f * 1.5, 0.3, 0, 0.5); this.tone(o, 1.7, 'triangle', f * 1.5, f * 0.8, 0.35, 0.95, 0.2); return; }
    for (let i = 0; i < 3; i++) { this.tone(o, 0.2, 'sawtooth', rnd(620, 700), 430, 0.14, i * 0.4, 0.02); this.nz(o, 0.18, 'bandpass', 1100, 800, 0.2, 3, i * 0.4); }
  }
  /** Stalks brushing past something: dry leaves, hardly there when it creeps. */
  rustle(x: number, z: number, speed: number) {
    this.group = 'steps'; const o = this.at(x, z, Math.min(0.2, 0.022 + speed * 0.034) * rnd(0.75, 1.15), 0.05); this.group = 'world'; if (!o) return; const soft = Math.min(1, speed / 4);
    this.nz(o, rnd(0.16, 0.3), 'bandpass', rnd(2600, 4200) + soft * 900, rnd(1700, 2600), 0.5, 0.6, 0, 0.05); this.nz(o, rnd(0.08, 0.16), 'highpass', rnd(4200, 6000), 3600, 0.16, 0.5, rnd(0.03, 0.12), 0.03);
    if (Math.random() < 0.3 * soft) this.nz(o, 0.03, 'bandpass', rnd(1500, 2400), 1100, 0.6, 2, rnd(0.02, 0.15)); // a stalk snaps
  }
  private foot = false;
  /** The nearest siren that still has its horn. Set by the game. */
  horn: (x: number, z: number) => { x: number; z: number } | null = () => null;
  /** The dusk siren comes from its building, and carries: it fades far more slowly than other sounds and never quite goes. */
  private fromHorn(): Out | null {
    const c = this.ctx; if (!c || c.state !== 'running') return null;
    const h = this.horn(this.px, this.pz), dx = h ? flat(h.x) - flat(this.px) : 0, d = h ? Math.hypot(dx, h.z - this.pz) : null, k = carries(d);
    const node = c.createGain(), lp = c.createBiquadFilter(), pan = c.createStereoPanner(), wet = c.createGain(); node.gain.value = k.vol * (opt('alerts') / 100) ** 1.6; lp.type = 'lowpass'; lp.frequency.value = k.cut;
    pan.pan.value = k.distant ? 0 : Math.max(-0.85, Math.min(0.85, dx / Math.max(12, d!))); node.connect(lp); lp.connect(pan); pan.connect(this.master); pan.connect(wet); wet.connect(this.verb);
    return { node, t: c.currentTime, far: d ?? 1e9 };
  }
  /** Dusk: a hand-cranked air-raid siren winds up once across town and dies away, over a deep drone, with the dead answering it. */
  private siren(o: Out | null) {
    if (!o) return; const c = this.ctx!, t = o.t, len = 8.5, out = c.createGain(), lp = c.createBiquadFilter(), horn = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1500; horn.type = 'peaking'; horn.frequency.value = 720; horn.Q.value = 1.2; horn.gain.value = 7; out.connect(horn); horn.connect(lp); lp.connect(o.node);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.17, t + 1.6); out.gain.setValueAtTime(0.17, t + len - 3.2); out.gain.linearRampToValueAtTime(0.0001, t + len);
    // Two rotors a minor third apart, each slightly out of tune with its own echo off the buildings.
    for (const [k, v, lag] of [[1, 1, 0], [1.19, 0.75, 0], [0.994, 0.45, 0.33], [1.183, 0.3, 0.42]]) {
      const s = c.createOscillator(), g = c.createGain(); s.type = 'sawtooth'; g.gain.value = v; s.connect(g); g.connect(out);
      const f = s.frequency, at = t + lag; f.setValueAtTime(70 * k, at);
      f.exponentialRampToValueAtTime(415 * k, at + 3); f.setValueAtTime(415 * k, at + 4.2); f.exponentialRampToValueAtTime(60 * k, at + len);
      s.start(at); s.stop(t + len + 0.5);
    }
    for (const f of [41, 43.6, 61.5]) this.tone(o, len, 'sawtooth', f, f * 0.94, 0.13, 0, 3);
    this.tone(o, 1.8, 'sine', 62, 27, 1.1); this.nz(o, 1.2, 'lowpass', 260, 50, 0.5);
    for (let i = 0; i < 4; i++) this.play(o, i % 3 ? 'idle' : 'attack', rnd(0.12, 0.24), rnd(0.42, 0.6), 4.6 + i * 1.1, 0.1);
  }
  private motor: { out: GainNode; pan: StereoPannerNode; lp: BiquadFilterNode; key: number } | null = null; private motorT = 0;
  /** The nearest running generator: a single-cylinder engine, muffled by walls and distance. Call every frame. */
  private motorV: { out: GainNode; pan: StereoPannerNode; lp: BiquadFilterNode; tones: [OscillatorNode, number][]; hiss: BiquadFilterNode; skid: GainNode; road: GainNode } | null = null; private carT = 0; private rev = 0.2; private gear = 0;
  /** The nearest running car: its engine through the gears, the tires on the road and any squeal. v: m/s. inside: we sit in it. */
  car(list: { x: number; z: number; v: number; gas: number; skid: number; on: boolean; rough: boolean; sick: boolean; inside: boolean }[]) {
    const c = this.ctx; if (!c || c.state !== 'running' || (!list.length && !this.motorV)) return; const now = c.currentTime; if (now - this.carT < 0.03) return; const dt = Math.min(0.2, now - this.carT); this.carT = now;
    if (!this.motorV) {
      const out = c.createGain(), pan = c.createStereoPanner(), lp = c.createBiquadFilter(), mix = c.createGain(); out.gain.value = 0; lp.type = 'lowpass'; lp.Q.value = 1.1; mix.connect(lp); lp.connect(pan); pan.connect(out); out.connect(this.ambient); const tones: [OscillatorNode, number][] = [];
      for (const [k, v, type] of [[1, 0.5, 'sawtooth'], [2.01, 0.34, 'sawtooth'], [0.5, 0.42, 'triangle'], [3.02, 0.1, 'square']] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = 40 * k; g.gain.value = v; o.connect(g); g.connect(mix); o.start(); tones.push([o, k]); }
      const n = c.createBufferSource(), hiss = c.createBiquadFilter(), ng = c.createGain(), road = c.createGain(), rf = c.createBiquadFilter(), sf = c.createBiquadFilter(), skid = c.createGain(); n.buffer = this.noise; n.loop = true; hiss.type = 'bandpass'; hiss.Q.value = 0.8; ng.gain.value = 0.35; n.connect(hiss); hiss.connect(ng); ng.connect(mix);
      rf.type = 'lowpass'; rf.frequency.value = 420; road.gain.value = 0; n.connect(rf); rf.connect(road); road.connect(pan); sf.type = 'bandpass'; sf.frequency.value = 1050; sf.Q.value = 9; skid.gain.value = 0; n.connect(sf); sf.connect(skid); skid.connect(pan); n.start();
      this.motorV = { out, pan, lp, tones, hiss, skid, road };
    }
    const m = this.motorV; let best: (typeof list)[0] | null = null, bd = 90; for (const o of list) { const d = o.inside ? 0 : this.far(o.x, o.z); if (d < bd) { bd = d; best = o; } }
    if (!best) { m.out.gain.setTargetAtTime(0, now, 0.12); return; }
    // Gears: the revs climb, drop at each change, and climb again.
    const v = Math.abs(best.v), G = [0, 5.2, 9.6, 14.6, 24]; if (v > G[this.gear + 1] * 1.02 && this.gear < 3) this.gear++; else if (this.gear && v < G[this.gear] * 0.86) this.gear--;
    const want = best.on ? 0.17 + Math.min(1, v / G[this.gear + 1]) * 0.62 + best.gas * 0.16 : 0; this.rev += (want - this.rev) * Math.min(1, dt * (want < this.rev ? 9 : 5));
    const f = 24 + this.rev * 92, wall = bd > 2 && this.occluded(best.x, best.z), miss = best.sick && Math.random() < 0.18 ? 0.3 : 1; for (const [o, k] of m.tones) o.frequency.setTargetAtTime(f * k, now, 0.03);
    m.hiss.frequency.setTargetAtTime(500 + this.rev * 1500, now, 0.05); m.lp.frequency.setTargetAtTime((best.inside ? 480 : 700) + this.rev * 1500 + best.gas * 700 - (wall ? 500 : 0), now, 0.06);
    const near = 1 / (1 + (bd / 10) ** 1.6); m.out.gain.setTargetAtTime((best.on ? 0.1 + this.rev * 0.12 + best.gas * 0.05 : 0.12) * near * (wall ? 0.6 : 1) * miss, now, 0.05); for (const [o] of m.tones) if (!best.on) o.frequency.setTargetAtTime(0.01, now, 0.2);
    m.pan.pan.setTargetAtTime(best.inside ? 0 : Math.max(-0.8, Math.min(0.8, (flat(best.x) - flat(this.px)) / 14)), now, 0.08); m.road.gain.setTargetAtTime(Math.min(1, v / 18) * (best.rough ? 2.2 : 1), now, 0.08); m.skid.gain.setTargetAtTime(best.skid > 0.2 ? best.skid * (best.rough ? 0.5 : 3) : 0, now, 0.04);
  }
  engine(builds: Iterable<{ kind: string; on: boolean; x: number; z: number; fuel: number }>) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const now = c.currentTime; if (now - this.motorT < 0.08) return; this.motorT = now;
    let best: { x: number; z: number; fuel: number } | null = null, bd = 60; for (const b of builds) if (b.on) { const d = this.far(b.x, b.z); if (d < bd) { bd = d; best = b; } }
    if (!best && !this.motor) return;
    if (!this.motor) {
      const out = c.createGain(), pan = c.createStereoPanner(), lp = c.createBiquadFilter(), chug = c.createGain(); out.gain.value = 0; lp.type = 'lowpass'; chug.gain.value = 0.55; chug.connect(lp); lp.connect(pan); pan.connect(out); out.connect(this.ambient);
      const beat = c.createOscillator(), bg = c.createGain(); beat.type = 'sawtooth'; beat.frequency.value = 27; bg.gain.value = 0.42; beat.connect(bg); bg.connect(chug.gain); beat.start(); // each firing stroke
      for (const [f, v, type] of [[54, 0.5, 'sawtooth'], [81.4, 0.26, 'square'], [27, 0.5, 'triangle']] as const) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = v; o.connect(g); g.connect(chug); o.start(); }
      const n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); n.buffer = this.noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 950; nf.Q.value = 0.7; ng.gain.value = 0.5; n.connect(nf); nf.connect(ng); ng.connect(chug); n.start();
      this.motor = { out, pan, lp, key: 0 };
    }
    const m = this.motor; if (!best) { m.out.gain.setTargetAtTime(0, now, 0.18); return; }
    const wall = bd > 1.5 && this.occluded(best.x, best.z), cough = best.fuel <= 20 && Math.random() < 0.3 ? 0.25 : 1;
    m.out.gain.setTargetAtTime(0.2 / (1 + (bd / 7) ** 1.6) * (wall ? 0.6 : 1) * cough, now, 0.1); m.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, (flat(best.x) - flat(this.px)) / 12)), now, 0.1); m.lp.frequency.setTargetAtTime((wall ? 420 : 2400) / (1 + bd * 0.04), now, 0.1);
  }
  private hissing: { out: GainNode; pan: StereoPannerNode; f: BiquadFilterNode; o: OscillatorNode; w: GainNode } | null = null; private knock = 0;
  /** Cars and pumps about to blow: steam forcing its way out, rising to a whistle, over metal that knocks faster and faster. Call every frame. */
  fuming(list: { x: number; z: number; k: number }[]) {
    const c = this.ctx; if (!c || c.state !== 'running' || (!list.length && !this.hissing)) return; const now = c.currentTime;
    if (!this.hissing) {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), pan = c.createStereoPanner(), out = c.createGain(), o = c.createOscillator(), w = c.createGain(); s.buffer = this.noise; s.loop = true;
      f.type = 'bandpass'; f.Q.value = 1.6; o.type = 'triangle'; w.gain.value = 0; out.gain.value = 0; s.connect(f); f.connect(pan); o.connect(w); w.connect(pan); pan.connect(out); out.connect(this.ambient); s.start(); o.start(); this.hissing = { out, pan, f, o, w };
    }
    const h = this.hissing; let near: { x: number; z: number; k: number } | null = null, best = 0;
    for (const g of list) { const v = (0.45 + 0.55 * g.k) / (1 + (this.far(g.x, g.z) / 9) ** 1.6); if (v > best) { best = v; near = g; } }
    h.out.gain.setTargetAtTime(near ? best * 0.34 : 0, now, near ? 0.12 : 0.03); if (!near) return;
    const k = near.k; h.pan.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, (flat(near.x) - flat(this.px)) / 12)), now, 0.1);
    h.f.frequency.setTargetAtTime(1300 + 3400 * k, now, 0.1); h.o.frequency.setTargetAtTime(620 + 1250 * k * k, now, 0.1); h.w.gain.setTargetAtTime(0.02 + 0.12 * k * k, now, 0.1);
    if (now > this.knock) { this.knock = now + 0.5 - 0.38 * k + rnd(0, 0.08); const o = this.at(near.x, near.z, 0.5, 0.3); this.nz(o, 0.09, 'bandpass', rnd(380, 620), 240, 0.8, 4); this.tone(o, 0.16, 'triangle', rnd(170, 240), 95, 0.35); }
  }
  private blazing: { out: GainNode; pan: StereoPannerNode } | null = null;
  /** The roar and crackle of whatever is on fire. Call every frame. */
  blaze(glows: { x: number; z: number; k: number }[]) {
    const c = this.ctx; if (!c || c.state !== 'running') return; let v = 0, side = 0, near: { x: number; z: number; k: number } | null = null, best = 0;
    for (const g of glows) if (g.k > 0.02) { const w = g.k / (1 + (this.far(g.x, g.z) / 6) ** 1.6); v += w; side += w * (flat(g.x) - flat(this.px)) / 12; if (w > best) { best = w; near = g; } }
    if (!v && !this.blazing) return;
    if (!this.blazing) {
      const s = c.createBufferSource(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), pan = c.createStereoPanner(), out = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.55;
      lp.type = 'lowpass'; lp.frequency.value = 520; hp.type = 'highpass'; hp.frequency.value = 60; out.gain.value = 0; s.connect(lp); lp.connect(hp); hp.connect(pan); pan.connect(out); out.connect(this.ambient); s.start(); this.blazing = { out, pan };
    }
    this.blazing.out.gain.setTargetAtTime(Math.min(0.13, v * 0.14) * rnd(0.8, 1.2), c.currentTime, 0.15); this.blazing.pan.pan.setTargetAtTime(v ? Math.max(-0.8, Math.min(0.8, side / v)) : 0, c.currentTime, 0.2);
    if (near && Math.random() < 0.05 + near.k * 0.14) { const o = this.at(near.x, near.z, 0.22, 0.2); if (Math.random() < 0.15) this.nz(o, 0.05, 'bandpass', rnd(700, 1300), 400, 0.8, 1.4); else this.click(o, rnd(1400, 4200), rnd(0.15, 0.7)); }
  }
  private scraped = new Map<number, number>();
  /** A body being dragged along: rough scrapes while whoever has it moves. Call every frame. */
  drag(who: number, x: number, z: number, speed: number) {
    const c = this.ctx; if (!c || c.state !== 'running' || speed < 0.25 || c.currentTime < (this.scraped.get(who) ?? 0)) return; this.scraped.set(who, c.currentTime + rnd(0.3, 0.46));
    const o = this.at(x, z, 0.14, 0.1); this.nz(o, rnd(0.24, 0.36), 'bandpass', rnd(420, 680), 230, 0.6, 0.9, 0, 0.09); this.nz(o, 0.2, 'lowpass', 280, 110, 0.5, 0.7, 0.05, 0.05);
  }
  private buzz: { out: GainNode; pan: StereoPannerNode } | null = null;
  /** Flies over what has lain too long: a thin wavering hum, only close by. Call every frame. */
  flies(list: { x: number; z: number; k: number }[]) {
    const c = this.ctx; if (!c || c.state !== 'running') return; let v = 0, side = 0;
    for (const s of list) { const w = s.k / (1 + (this.far(s.x, s.z) / 3) ** 2.4); v += w; side += w * (flat(s.x) - flat(this.px)) / 6; }
    if (!v && !this.buzz) return;
    if (!this.buzz) {
      const f = c.createBiquadFilter(), pan = c.createStereoPanner(), out = c.createGain(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 1.4; out.gain.value = 0; f.connect(pan); pan.connect(out); out.connect(this.ambient);
      for (const [hz, beat] of [[196, 6.3], [233, 8.9]]) { const o = c.createOscillator(), l = c.createOscillator(), d = c.createGain(); o.type = 'sawtooth'; o.frequency.value = hz; l.frequency.value = beat; d.gain.value = hz * 0.09; l.connect(d); d.connect(o.frequency); o.connect(f); o.start(); l.start(); }
      this.buzz = { out, pan };
    }
    this.buzz.out.gain.setTargetAtTime(Math.min(0.02, v * 0.022) * rnd(0.5, 1.2), c.currentTime, 0.12); this.buzz.pan.pan.setTargetAtTime(v ? Math.max(-0.8, Math.min(0.8, side / v)) : 0, c.currentTime, 0.15);
  }
  private rain: { out: GainNode; lp: BiquadFilterNode; wind: GainNode; wf: BiquadFilterNode } | null = null; private muffle!: BiquadFilterNode; private skyT = 0;
  /** Rain and wind, duller under a roof, and the deadened world of falling snow. All 0 to 1. Call every frame. */
  weather(rain: number, wind: number, gust: number, snow: number, inside: boolean) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const now = c.currentTime; if (now - this.skyT < 0.08) return; this.skyT = now;
    if (!this.rain) {
      const s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), out = c.createGain(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.8;
      hp.type = 'highpass'; hp.frequency.value = 350; lp.type = 'lowpass'; lp.frequency.value = 5200; out.gain.value = 0; s.connect(hp); hp.connect(lp); lp.connect(out); out.connect(this.ambient); s.start();
      const ws = c.createBufferSource(), wf = c.createBiquadFilter(), w = c.createGain(); ws.buffer = this.noise; ws.loop = true; ws.playbackRate.value = 0.5; wf.type = 'bandpass'; wf.frequency.value = 300; wf.Q.value = 1.3; w.gain.value = 0; ws.connect(wf); wf.connect(w); w.connect(this.ambient); ws.start(0, 0.7); this.rain = { out, lp, wind: w, wf };
    }
    const r = this.rain, blow = Math.max(0, wind - 0.2) * 1.25;
    r.out.gain.setTargetAtTime(rain * (inside ? 0.05 : 0.042), now, 0.3); r.lp.frequency.setTargetAtTime(inside ? 850 : 5200, now, 0.2);
    r.wind.gain.setTargetAtTime((blow * blow * 0.16 + gust * 0.13) * (inside ? 0.35 : 1), now, 0.5); r.wf.frequency.setTargetAtTime((230 + 260 * wind + 300 * gust + rnd(-40, 40)) * (inside ? 0.55 : 1), now, 0.6);
    const deaf = Math.max(0, snow - 0.2) * 1.25; this.muffle.frequency.setTargetAtTime(Math.min(20000 * Math.pow(0.16, deaf), this.dozing ? 700 : 20000), now, this.dozing ? 0.8 : 0.4);
  }
  /** Asleep: the world comes through dully (weather() sets the filter). */ dozing = false;
  /** Lying down: canvas and a creak. */
  lieDown() { const o = this.at(this.px, this.pz, 0.6, 0.2); if (!this.play(o, 'cloth', 0.6, 0.8)) this.nz(o, 0.3, 'bandpass', 2000, 900, 0.2, 1, 0, 0.1); this.play(o, 'cloth', 0.4, 0.7, 0.5); this.nz(o, 0.25, 'bandpass', 320, 560, 0.5, 9, 0.35, 0.05); this.nz(o, 1.4, 'bandpass', 500, 260, 0.18, 1.2, 0.9, 0.6); }
  /** Waking: a sharp breath in when something woke you, a long one out when it did not. */
  wake(startled: boolean) { this.dozing = false; const o = this.at(this.px, this.pz, 0.6, 0.2); if (startled) { this.nz(o, 0.4, 'bandpass', 600, 2300, 1.1, 1.8, 0, 0.3); this.nz(o, 0.5, 'bandpass', 1300, 500, 0.4, 1.4, 0.48, 0.12); } else this.nz(o, 1, 'bandpass', 900, 420, 0.35, 1.4, 0, 0.4); this.play(o, 'cloth', 0.45, 1.1, 0.15); }
  /** Surgery: steel in a tray, cloth, and somebody breathing through it. */
  surgery() { const o = this.at(this.px, this.pz, 0.6, 0.25); for (const [t, f] of [[0.1, 3100], [0.24, 4200], [1.5, 3600], [3.1, 2700], [3.22, 3900], [5.2, 3300], [6.9, 4100]]) { this.tone(o, 0.09, 'triangle', f, f * 0.96, 0.14, t); this.click(o, f, 0.25, t); } for (const t of [0.6, 2.2, 4.1, 6]) this.play(o, 'cloth', 0.4, 0.9, t); for (const t of [2.6, 5.6]) this.nz(o, 0.7, 'bandpass', 700, 420, 0.3, 1.6, t, 0.25); }
  /** Putting things away: a few things set down on wood, and a lid. */
  stowed() { const o = this.at(this.px, this.pz, 0.6, 0.2); this.play(o, 'cloth', 0.35, 1.3); for (let i = 0; i < 4; i++) { this.nz(o, 0.07, 'lowpass', rnd(900, 1600), 250, 0.7, 0.8, 0.08 + i * 0.11 + rnd(0, 0.03)); this.click(o, rnd(900, 1900), 0.35, 0.09 + i * 0.11); } this.tone(o, 0.14, 'sine', 120, 60, 0.7, 0.55); }
  casing(x: number, z: number, shell: boolean) { this.group = 'guns'; const o = this.at(x, z, 0.14, 0.15); if (shell) this.tone(o, 0.05, 'triangle', 620, 380, 0.5); else { this.tone(o, 0.07, 'sine', rnd(4200, 5400), 4000, 0.4); this.tone(o, 0.05, 'sine', rnd(5200, 6400), 5000, 0.25, 0.07); } this.group = 'world'; }

  onEvent(e: SimEvent) { if (!this.ctx) return; this.group = groupOf(e); this.hear(e); this.group = 'world'; }
  private hear(e: SimEvent) {
    switch (e.t) {
      case 'shot': {
        if (e.quiet) { // a cough and the clack of the action
          const d = weapon(e.weapon as GunId), o = this.at(e.x, e.z, d.quiet ? 0.36 : 0.5, 0.2), low = d.quiet ? 1.35 : d.damage >= 100 ? 0.7 : d.ammo === 'pistolMag' || d.ammo === 'smgMag' ? 1.15 : 0.9;
          this.nz(o, 0.1 / low, 'lowpass', 1900 * low, 260, 1.1); this.nz(o, 0.045, 'bandpass', 3600 * low, 1400, 0.4, 0.8); this.tone(o, 0.07, 'sine', 130 * low, 55, 0.5); this.click(o, 2300, 0.35); break;
        }
        // The guns without recordings of their own borrow the nearest one, pitched to size.
        const [s, rate] = SHOTS[e.weapon] ?? [e.weapon, 1];
        const o = this.at(e.x, e.z, 1.1, 0.75), loud = s === 'shotgun' ? 2.2 : s === 'rifle' ? 2 : s === 'pistol' ? 1.5 : s === 'smg' ? 1.5 : 2;
        if (!o) break;
        // Close by you hear the recording made beside the gun; further off, the one made down the range.
        const far = Math.min(1, Math.max(0, (o.far - 10) / 25)), near = this.play(o, s, loud * (1 - far * 0.85), rate, 0, 0.025);
        if (near) {
          const tail = this.play(o, s + '_far', loud * (0.35 + far * 0.65), rate, 0.004, 0.025); this.tone(o, 0.12, 'sine', 95, 36, 0.5 * loud * (1 - far));
          // Automatic fire: duck the ring of older shots so it stays crisp.
          for (const g of [near, tail]) if (g) this.shots.push(g);
          while (this.shots.length > 10) { const g = this.shots.shift()!; g.gain.setTargetAtTime(0, o.t, 0.08); }
          break;
        }
        const big = s === 'shotgun' ? 1.5 : s === 'rifle' ? 1.7 : s === 'pistol' ? 0.72 : s === 'smg' ? 0.66 : 1;
        this.nz(o, 0.05, 'highpass', 2600, 1200, 0.8); this.nz(o, 0.16 * big, 'lowpass', 5200, 300, 1.25); this.tone(o, 0.17 * big, 'sine', 150 / big, 38, 1.1); this.nz(o, 0.55 * big, 'lowpass', 900, 120, 0.28, 0.5, 0.03); break;
      }
      case 'explosion': { const o = this.at(e.x, e.z, 2.6, 0.9); this.play(o, 'rifle_far', 1, 0.42); this.play(o, 'shotgun', 0.8, 0.5); this.play(o, 'blast', 0.6, 0.6, 0.02); this.play(o, 'fall', 0.3, 0.8, 0.5); this.nz(o, 1.5, 'lowpass', 2600, 45, 1.5); this.tone(o, 0.9, 'sine', 85, 22, 1.6); this.nz(o, 0.12, 'highpass', 1800, 700, 0.7); this.nz(o, 2.2, 'lowpass', 500, 60, 0.4, 0.6, 0.2); break; }
      case 'impact': { const o = this.at(e.x, e.z, 0.32, 0.2); if (this.play(o, e.mat === 'metal' ? 'hitmetal' : e.mat === 'wood' || e.mat === 'siding' ? 'hitwood' : '-', 0.9, 1.15, 0, 0.12)) break; if (e.mat === 'metal') { this.tone(o, 0.22, 'triangle', rnd(900, 1900), 700, 0.6); this.click(o, 3200, 0.9); } else if (e.mat === 'wood') this.nz(o, 0.07, 'bandpass', 900, 300, 1.4, 1.4); else this.nz(o, 0.09, 'bandpass', 2200, 600, 1, 0.8); break; }
      case 'ricochet': this.tone(this.at(e.x, e.z, 0.2, 0.5), 0.35, 'sine', rnd(2600, 3800), 900, 0.5); break;
      case 'blood': if (e.amount > 0.3) { const o = this.at(e.x, e.z, 0.4, 0.1); this.nz(o, 0.09, 'lowpass', 1500, 250, 1.1); this.play(o, 'bite', 0.45, 1.2, 0, 0.15); } break;
      case 'sever': { const o = this.at(e.x, e.z, 0.7, 0.15); this.play(o, 'flesh', 0.7, 0.8); this.play(o, 'breakwood', 0.35, 1.3); this.nz(o, 0.2, 'lowpass', 1900, 160, 1.5); this.nz(o, 0.05, 'bandpass', 2800, 900, 0.8, 2, 0.02); break; }
      case 'glass': { const o = this.at(e.x, e.z, 0.7, 0.4); if (this.play(o, 'glass', 0.9, 0.95)) { this.play(o, 'glass', 0.5, 1.15, 0.09); break; } this.nz(o, 0.35, 'highpass', 4200, 3000, 0.7); for (let i = 0; i < 9; i++) this.tone(o, 0.12, 'sine', rnd(2800, 7500), 2500, 0.13, rnd(0, 0.4)); break; }
      case 'break': { const o = this.at(e.x, e.z, 0.8, 0.35); if (this.play(o, e.mat === 'metal' ? 'breakmetal' : e.mat === 'glass' ? 'glass' : 'breakwood', 0.9)) { this.play(o, 'fall', 0.4, 0.9, 0.12); break; } this.nz(o, 0.3, 'lowpass', 2200, 200, 1.1); this.tone(o, 0.12, 'square', 130, 50, 0.22); for (let i = 0; i < 4; i++) this.nz(o, 0.05, 'bandpass', rnd(500, 1500), 400, 0.6, 2, rnd(0.05, 0.4)); break; }
      case 'blockBreak': if (Math.random() < 0.4) this.nz(this.at(e.b.x, e.b.z, 0.5, 0.3), 0.28, 'lowpass', 1300, 120, 1); break;
      case 'collapse': { const o = this.at(e.x, e.z, 1.1, 0.5); this.play(o, 'breakwood', 0.7, 0.7); this.play(o, 'fall', 0.8, 0.65, 0.1); this.play(o, 'fall', 0.6, 0.8, 0.4); this.nz(o, 1.1, 'lowpass', 700, 70, 1.1, 0.7, 0.1, 0.1); this.tone(o, 0.6, 'sine', 62, 28, 0.9, 0.2); break; }
      case 'bash': { const o = this.at(e.x, e.z, 0.75, 0.5); if (this.play(o, e.mat === 'metal' ? 'bashmetal' : 'bash', 1, 0.85, 0, 0.1)) { this.tone(o, 0.12, 'sine', 110, 50, 0.6); break; } if (e.mat === 'metal') this.tone(o, 0.4, 'triangle', 180, 110, 0.7); this.tone(o, 0.12, 'sine', 125, 55, 1.2); this.nz(o, 0.09, 'lowpass', 900, 200, 0.8); break; }
      case 'door': { const o = this.at(e.x, e.z, 0.4, e.roll ? 0.5 : 0.3); if (e.roll) { for (let i = 0; i < 11; i++) this.click(o, 700 + (i % 3) * 420, 0.4 + (i % 2) * 0.15, i * 0.075); this.tone(o, 0.85, 'sawtooth', e.open ? 70 : 105, e.open ? 110 : 60, 0.05); if (!e.open) this.click(o, 260, 1, 0.86); break; } if (this.play(o, e.open ? 'dooropen' : 'doorclose', 0.8)) break; this.tone(o, 0.28, 'sawtooth', e.open ? 170 : 240, e.open ? 250 : 150, 0.07, 0, 0.1); this.click(o, 900, 0.8, e.open ? 0 : 0.28); break; }
      case 'blockFix': break;
      case 'cans': { const o = this.at(e.x, e.z, 1, 0.3); for (let i = 0; i < 9; i++) { const t = i * 0.085 + rnd(0, 0.06), f = rnd(1500, 2900); this.tone(o, 0.13, 'triangle', f, f * 0.93, 0.34, t); this.tone(o, 0.06, 'square', f * 1.52, f * 1.4, 0.07, t); if (i % 2) this.play(o, 'hitmetal', 0.45, rnd(1.7, 2.3), t); } break; }
      case 'step': { if (e.wet) { this.splash(e.x, e.z, e.loud, e.wet); break; } const now = performance.now(); if (now - this.lastStep < 120) break; this.lastStep = now; this.footstep(e.x, e.z, e.loud); break; }
      case 'dog': this.dog(e.x, e.z, e.say); break;
      case 'flush': { const o = this.at(e.x, e.z, 0.7, 0.3); for (let i = 0; i < e.n * 3; i++) this.nz(o, 0.06, 'bandpass', rnd(500, 1100), 300, 0.7, 1.2, i * 0.055 + rnd(0, 0.03)); for (let i = 0; i < 3; i++) this.tone(o, 0.16, 'sawtooth', rnd(820, 980), 520, 0.16, 0.05 + i * 0.24); break; }
      case 'crashing': { const o = this.at(e.x, e.z, 0.8, 0.25); for (let i = 0; i < 7; i++) { this.nz(o, 0.11, 'bandpass', rnd(1800, 4200), 900, 0.6 - i * 0.06, 0.6, i * 0.13 + rnd(0, 0.04)); if (i % 2 === 0) this.nz(o, 0.05, 'lowpass', 500, 120, 0.9, 0.7, i * 0.13); } break; }
      case 'ping': { const o = this.at(this.px, this.pz, 0.5, 0.3); this.tone(o, 0.12, 'sine', e.kind === 'danger' ? 520 : 780, e.kind === 'danger' ? 500 : 780, 0.35); this.tone(o, 0.18, 'sine', e.kind === 'danger' ? 520 : 1040, e.kind === 'danger' ? 480 : 1040, 0.3, 0.11); break; }
      case 'down': { const o = this.at(this.px, this.pz, 0.6, 0.6); for (let i = 0; i < 2; i++) { this.tone(o, 0.5, 'triangle', 311, 300, 0.5, i * 0.34); this.tone(o, 0.5, 'triangle', 233, 225, 0.4, i * 0.34 + 0.16); } break; }
      case 'up': { const o = this.at(this.px, this.pz, 0.5, 0.4); this.tone(o, 0.25, 'triangle', 294, 294, 0.4); this.tone(o, 0.4, 'triangle', 440, 440, 0.4, 0.16); break; }
      case 'died': { const o = this.at(this.px, this.pz, 0.6, 1); this.tone(o, 2.2, 'sine', 147, 138, 0.5, 0, 0.05); this.tone(o, 2.2, 'sine', 174, 165, 0.35, 0, 0.05); break; }
      case 'groan': this.groan(e.x, e.z, e.mood, e.kind); break;
      case 'hurt': { const o = this.at(this.px, this.pz, 0.6, 0.1); if (this.play(o, 'hurt', 0.55)) { this.nz(o, 0.12, 'lowpass', 900, 180, 0.7); break; } this.nz(o, 0.12, 'lowpass', 900, 180, 1); this.tone(o, 0.22, 'sawtooth', 190, 105, 0.2, 0.03, 0.02); break; }
      case 'bolt': { // thunder follows the flash
        const o = this.at(this.px, this.pz, 0.42, 0.9), d = this.far(e.x, e.z), lag = d / 90, near = Math.max(0, 1 - d / 90);
        this.nz(o, 0.35, 'lowpass', 2600, 300, 0.7 * near, 0.6, lag, 0.01); this.nz(o, 3.4, 'lowpass', 420, 45, 1, 0.6, lag + 0.05, 0.25);
        for (let i = 0; i < 3; i++) this.nz(o, 1.4, 'lowpass', rnd(160, 320), 50, rnd(0.4, 0.8), 0.7, lag + 0.4 + i * rnd(0.4, 0.7), 0.2); break;
      }
      case 'phase': { const o = this.at(this.px, this.pz, 0.5, 1); if (e.phase === 'night') { this.tone(o, 2.6, 'sine', 70, 24, 1.6); this.nz(o, 1.8, 'lowpass', 420, 45, 0.9); for (let i = 0; i < 6; i++) this.play(o, i % 2 ? 'attack' : 'idle', rnd(0.2, 0.4), rnd(0.42, 0.62), 0.5 + i * 0.4, 0.1); for (const f of [55, 58.5, 82]) this.tone(o, 3.4, 'sawtooth', f, f * 0.97, 0.16, 0, 1.2); } else { this.tone(o, 1.8, 'sine', 220, 220, 0.2, 0, 0.4); this.tone(o, 2.2, 'sine', 330, 330, 0.14, 0.35, 0.4); } break; }
      case 'plane': { const o = this.at(this.px, this.pz, 0.6, 0.6); for (const f of [62, 63.7, 124]) this.tone(o, 9, 'sawtooth', f * 1.12, f * 0.86, 0.11, 0, 4); this.nz(o, 9, 'lowpass', 420, 160, 0.5, 0.6, 0, 4); break; }
      case 'crash': { const k = Math.min(1, e.v / 14), o = this.at(e.x, e.z, 0.35 + 0.45 * k, 0.3); this.nz(o, 0.35 + 0.3 * k, 'lowpass', 1500, 140, 1.5); this.tone(o, 0.3, 'sine', 95, 34, 1.6); for (let i = 0; i < 3 + 5 * k; i++) { this.tone(o, rnd(0.1, 0.3), 'triangle', rnd(240, 900), rnd(180, 700), 0.35, rnd(0, 0.16)); this.nz(o, 0.09, 'bandpass', rnd(900, 3200), rnd(500, 1500), 0.7, 3, rnd(0, 0.22)); } break; }
      case 'sound': {
        const all = e.p === 0, o = this.at(all ? this.px : e.x, all ? this.pz : e.z, e.id === 'dusk' ? 0.6 : e.id === 'alarm' ? 0.75 : 0.5, all ? 1 : 0.15);
        switch (e.id) {
          case 'magout': if (this.play(o, 'magout', 0.8)) break; this.click(o, 1500, 0.9); this.nz(o, 0.12, 'bandpass', 1900, 900, 0.35, 2, 0.04); break;
          case 'magin': if (this.play(o, 'magin', 0.8)) break; this.nz(o, 0.08, 'bandpass', 1000, 1600, 0.4, 2); this.click(o, 1150, 1.5, 0.08); this.click(o, 2100, 0.6, 0.11); break;
          case 'rack': if (this.play(o, 'rack', 0.8)) break; this.nz(o, 0.1, 'bandpass', 1500, 2700, 0.8, 2.2); this.click(o, 1900, 1.4, 0.14); this.click(o, 1000, 0.9, 0.16); break;
          case 'pump': if (this.play(o, 'pump', 0.6)) break; this.nz(o, 0.09, 'bandpass', 1100, 700, 1.1, 1.7); this.click(o, 900, 1.2, 0.07); this.nz(o, 0.09, 'bandpass', 800, 1500, 1.1, 1.7, 0.15); this.click(o, 1300, 1.5, 0.22); break;
          case 'shell': if (this.play(o, 'shell', 0.8)) break; this.nz(o, 0.06, 'bandpass', 1300, 800, 0.7, 2); this.click(o, 1700, 1.1, 0.07); break;
          case 'dusk': this.siren(this.fromHorn()); break;
          case 'creak': for (let i = 0; i < 4; i++) this.nz(o, rnd(0.12, 0.26), 'bandpass', rnd(260, 420), rnd(480, 760), 0.9, 9, i * 0.17 + rnd(0, 0.06), 0.04); this.nz(o, 0.9, 'lowpass', 160, 60, 0.8, 0.8, 0.1, 0.2); break;
          case 'thud': this.tone(o, 0.5, 'sine', 70, 28, 2); this.nz(o, 0.5, 'lowpass', 800, 90, 1.6); break;
          case 'radio': this.nz(o, 1.1, 'bandpass', 1900, 1500, 0.5, 1.2, 0, 0.05); for (let i = 0; i < 4; i++) this.tone(o, 0.09, 'square', 880, 880, 0.1, 0.15 + i * 0.16); break;
          case 'dry': if (this.play(o, 'dry', 0.5, 1.3)) break; this.click(o, 2500, 0.8); break;
          case 'jam': this.click(o, 1250, 1.3); this.click(o, 2300, 0.8, 0.05); this.nz(o, 0.07, 'bandpass', 900, 500, 0.4, 2, 0.02); break;
          case 'round': this.click(o, 1900, 0.4); this.nz(o, 0.05, 'bandpass', 1500, 900, 0.18, 2); break;
          case 'click': this.click(o, 2900, 0.45); break;
          case 'cut': this.nz(o, 0.16, 'bandpass', 3400, 1500, 0.4, 0.7, 0, 0.02); this.nz(o, 0.05, 'bandpass', 1900, 1200, 0.5, 2, 0.05); break;
          case 'light': this.click(o, 3200, 0.5); this.nz(o, 0.35, 'bandpass', 900, 1700, 0.3, 0.9, 0.06, 0.05); break;
          case 'ignite': this.nz(o, 0.7, 'lowpass', 300, 1500, 1.1, 0.8, 0, 0.12); this.nz(o, 0.9, 'lowpass', 1200, 180, 0.7, 0.7, 0.3, 0.1); break;
          case 'strain': this.nz(o, 1.9, 'bandpass', 1800, 5200, 0.5, 3, 0, 0.5); for (let i = 0; i < 3; i++) this.tone(o, 0.3, 'sawtooth', rnd(180, 260), rnd(90, 140), 0.12, i * 0.6 + rnd(0, 0.2), 0.05); break;
          case 'hiss': this.nz(o, 0.5, 'highpass', 2600, 5200, 0.22, 0.7, 0, 0.04); break;
          case 'inhale': this.nz(o, 0.95, 'bandpass', 500, 2400, 0.9, 1.6, 0, 0.8); this.play(o, 'idle', 0.35, 1.5); break;
          case 'scream': { // heard far across town, so it falls off slower than other sounds
            const s = this.at(this.px + (onto(e.x, this.px) - this.px) * 0.3, this.pz + (e.z - this.pz) * 0.3, 0.5, 0.9);
            this.play(s, 'attack', 0.7, 1.9, 0, 0.05); this.play(s, 'attack', 0.5, 2.3, 0.18, 0.05);
            for (const [f, v] of [[760, 0.1], [1130, 0.075], [1547, 0.05]]) { this.tone(s, 0.35, 'sawtooth', f * 0.7, f * 1.25, v, 0, 0.05); this.tone(s, 1.1, 'sawtooth', f * 1.25, f * 0.75, v, 0.3, 0.03); }
            this.nz(s, 1.3, 'bandpass', 2600, 1500, 0.5, 2.5, 0.05, 0.1); break;
          }
          case 'wail': { // a hand-cranked siren a long way off: it carries, so it falls off slower than other sounds
            const s = this.at(this.px + (onto(e.x, this.px) - this.px) * 0.35, this.pz + (e.z - this.pz) * 0.35, 0.42, 0.9);
            for (const [k, v] of [[1, 0.1], [1.006, 0.08], [1.5, 0.03]]) { this.tone(s, 3, 'sawtooth', 130 * k, 410 * k, v, 0, 1.2); this.tone(s, 3.2, 'sawtooth', 410 * k, 120 * k, v, 2.3, 0.4); } break;
          }
          case 'butcher': { const s = this.at(this.px + (onto(e.x, this.px) - this.px) * 0.5, this.pz + (e.z - this.pz) * 0.5, 0.6, 0.7); this.play(s, 'attack', 0.8, 0.42); this.play(s, 'attack', 0.5, 0.36, 0.25); this.play(s, 'idle', 0.5, 0.34, 0.7); this.tone(s, 1.6, 'sawtooth', 58, 30, 0.35, 0, 0.12); this.nz(s, 1.5, 'lowpass', 420, 90, 0.7, 0.8, 0.05, 0.15); break; }
          case 'genstart': this.nz(o, 0.28, 'bandpass', 700, 2200, 0.7, 1.4, 0, 0.05); for (let i = 0; i < 4; i++) this.tone(o, 0.09, 'sawtooth', 60 + i * 8, 40, 0.4, 0.22 + i * 0.12); break;
          case 'genstop': for (let i = 0; i < 4; i++) this.tone(o, 0.1, 'sawtooth', 50 - i * 6, 28, 0.4 - i * 0.08, i * (0.1 + i * 0.03)); this.click(o, 700, 0.6); break;
          case 'ignition': for (let i = 0; i < 4; i++) this.nz(o, 0.1, 'bandpass', 420, 300, 0.9, 3, i * 0.13, 0.02); this.tone(o, 0.5, 'sawtooth', 28, 62, 0.4, 0.5, 0.05); this.nz(o, 0.5, 'lowpass', 900, 260, 0.8, 0.8, 0.5, 0.04); break;
          case 'cardoor': this.nz(o, 0.12, 'lowpass', 900, 160, 1.2, 0.9); this.tone(o, 0.12, 'sine', 130, 60, 0.9); this.click(o, 1100, 0.7, 0.03); break;
          case 'horn': for (const f of [392, 494]) this.tone(o, 0.55, 'sawtooth', f, f, 0.32, 0, 0.02); break;
          case 'pop': this.nz(o, 0.09, 'bandpass', 1400, 500, 2, 0.8); this.nz(o, 1.1, 'bandpass', 4200, 2200, 0.5, 1.2, 0.05, 0.05); break;
          case 'thump': this.tone(o, 0.16, 'sine', 110, 42, 1.5); this.nz(o, 0.14, 'lowpass', 900, 200, 1.1); if (Math.random() < 0.5) this.play(o, 'flesh', 0.5, 0.8); break;
          case 'pour': for (let i = 0; i < 9; i++) this.tone(o, 0.12, 'sine', rnd(260, 520), rnd(380, 700), 0.12, 0.1 + i * 0.15 + rnd(0, 0.05), 0.02); this.nz(o, 1.5, 'bandpass', 700, 1100, 0.16, 1.2, 0, 0.2); break;
          case 'swap': this.play(o, 'cloth', 0.35, 1.2); this.nz(o, 0.2, 'bandpass', 600, 1300, 0.35, 0.9, 0, 0.06); this.click(o, 1500, 0.5, 0.25); break;
          case 'shove': this.nz(o, 0.16, 'bandpass', 420, 900, 0.8, 0.8, 0, 0.05); break;
          case 'stab': this.play(o, 'flesh', 0.6, 1.15); this.nz(o, 0.1, 'bandpass', 300, 700, 0.7, 0.8, 0, 0.03); break;
          case 'hit': this.play(o, 'bite', 0.7); this.tone(o, 0.12, 'sine', 170, 60, 1.3); this.nz(o, 0.1, 'lowpass', 1400, 300, 0.9); break;
          case 'pin': this.click(o, 3800, 0.6); this.nz(o, 0.18, 'bandpass', 500, 1100, 0.4, 0.8, 0.12, 0.06); break;
          case 'thud': this.nz(o, 0.35, 'lowpass', 500, 140, 1, 0.8, 0, 0.02); this.nz(o, 0.12, 'bandpass', 900, 600, 0.5, 0.8, 0, 0.01); break;
          case 'vault': this.nz(o, 0.3, 'bandpass', 350, 700, 0.6, 0.8, 0, 0.1); break;
          case 'hammer': if (this.play(o, 'hammer', 0.9)) { this.play(o, 'hammer', 0.9, 1, 0.16); this.play(o, 'hammer', 1, 1, 0.33); break; } for (let i = 0; i < 3; i++) { this.click(o, 1200, 1.5, i * 0.14); this.tone(o, 0.07, 'sine', 240, 110, 0.9, i * 0.14); } break;
          case 'bandage': if (this.play(o, 'cloth', 0.6)) { this.play(o, 'cloth', 0.5, 0.9, 0.7); this.play(o, 'cloth', 0.5, 1.05, 1.4); break; } for (let i = 0; i < 4; i++) this.nz(o, 0.25, 'bandpass', 2600, 1600, 0.14, 1, i * 0.5, 0.1); break;
          case 'loot': if (this.play(o, 'loot', 0.6)) break; this.click(o, 900, 1); this.nz(o, 0.2, 'bandpass', 1200, 2200, 0.4, 1.5, 0.08); break;
          case 'alarm': this.tone(o, 0.22, 'square', 780, 780, 0.28); this.tone(o, 0.22, 'square', 590, 590, 0.28, 0.24); break;
        }
      }
    }
  }
}
