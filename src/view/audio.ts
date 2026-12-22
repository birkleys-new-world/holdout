// Every sound is synthesised. Positional: volume, pan and muffling come from where it happened.
import type { SimEvent } from '../sim/sim.ts';

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
interface Out { node: GainNode; t: number; far: number }

export class Audio {
  ctx: AudioContext | null = null; master!: GainNode; verb!: ConvolverNode; noise!: AudioBuffer;
  px = 0; pz = 0; occluded: (x: number, z: number) => boolean = () => false; private groans = 0; private lastStep = 0;
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = 0.75; this.master.connect(comp);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate);
    for (let k = 0; k < 2; k++) { const b = ir.getChannelData(k); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 3.4); }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.28; this.verb.connect(vg); vg.connect(this.master);
    // Night bed: wind.
    const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; const g = c.createGain(); g.gain.value = 0.045;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09; const lg = c.createGain(); lg.gain.value = 0.025; lfo.connect(lg); lg.connect(g.gain); lfo.start(); w.connect(f); f.connect(g); g.connect(this.master); w.start();
  }
  private at(x: number, z: number, vol: number, wet = 0.3): Out | null {
    const c = this.ctx; if (!c || c.state !== 'running') return null;
    const dx = x - this.px, d = Math.hypot(dx, z - this.pz), g = vol / (1 + (d / 6) ** 1.7);
    if (g < 0.004) return null;
    const node = c.createGain(); node.gain.value = g;
    const pan = c.createStereoPanner(); pan.pan.value = Math.max(-0.85, Math.min(0.85, dx / 12));
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(500, 16000 / (1 + d * 0.16)) * (d > 1.5 && this.occluded(x, z) ? 0.22 : 1);
    node.connect(lp); lp.connect(pan); pan.connect(this.master); const s = c.createGain(); s.gain.value = wet; pan.connect(s); s.connect(this.verb);
    return { node, t: c.currentTime, far: d };
  }
  private nz(o: Out | null, dur: number, type: BiquadFilterType, f0: number, f1: number, vol: number, q = 0.7, delay = 0, attack = 0.001) {
    if (!o) return; const c = this.ctx!, t = o.t + delay, s = c.createBufferSource(); s.buffer = this.noise;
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
    if (this.groans > 7) return; const o = this.at(x, z, mood === 'attack' ? 0.62 : 0.4, 0.5); if (!o) return; const c = this.ctx!;
    this.groans++; const dur = mood === 'attack' ? rnd(0.45, 0.75) : rnd(0.9, 1.9); setTimeout(() => this.groans--, dur * 1000);
    const base = (kind === 'brute' ? 46 : kind === 'runner' ? 135 : 78) * rnd(0.85, 1.2) * (mood === 'attack' ? 1.45 : 1);
    const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(base, o.t); s.frequency.linearRampToValueAtTime(base * rnd(1.1, 1.5), o.t + dur * 0.3); s.frequency.linearRampToValueAtTime(base * 0.7, o.t + dur);
    const vib = c.createOscillator(); vib.frequency.value = rnd(17, 31); const vg = c.createGain(); vg.gain.value = base * 0.16; vib.connect(vg); vg.connect(s.frequency); vib.start(o.t); vib.stop(o.t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, o.t); g.gain.linearRampToValueAtTime(0.5, o.t + dur * 0.2); g.gain.linearRampToValueAtTime(0.0001, o.t + dur);
    for (const [f, q, v] of [[rnd(420, 640), 5, 1.2], [rnd(950, 1250), 7, 0.7], [2400, 5, 0.22]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const k = c.createGain(); k.gain.value = v; s.connect(b); b.connect(k); k.connect(g); }
    g.connect(o.node); s.start(o.t); s.stop(o.t + dur); this.nz(o, dur, 'bandpass', 900, 500, 0.09, 1.5, 0, dur * 0.3);
  }
  casing(x: number, z: number, shell: boolean) { const o = this.at(x, z, 0.14, 0.15); if (shell) this.tone(o, 0.05, 'triangle', 620, 380, 0.5); else { this.tone(o, 0.07, 'sine', rnd(4200, 5400), 4000, 0.4); this.tone(o, 0.05, 'sine', rnd(5200, 6400), 5000, 0.25, 0.07); } }

  onEvent(e: SimEvent) {
    if (!this.ctx) return;
    switch (e.t) {
      case 'shot': {
        const o = this.at(e.x, e.z, 1.1, 0.75), s = e.weapon;
        const big = s === 'shotgun' ? 1.5 : s === 'rifle' ? 1.7 : s === 'pistol' ? 0.72 : s === 'smg' ? 0.66 : 1;
        this.nz(o, 0.05, 'highpass', 2600, 1200, 0.8); this.nz(o, 0.16 * big, 'lowpass', 5200, 300, 1.25); this.tone(o, 0.17 * big, 'sine', 150 / big, 38, 1.1); this.nz(o, 0.55 * big, 'lowpass', 900, 120, 0.28, 0.5, 0.03); break;
      }
      case 'explosion': { const o = this.at(e.x, e.z, 2.6, 0.9); this.nz(o, 1.5, 'lowpass', 2600, 45, 1.5); this.tone(o, 0.9, 'sine', 85, 22, 1.6); this.nz(o, 0.12, 'highpass', 1800, 700, 0.7); this.nz(o, 2.2, 'lowpass', 500, 60, 0.4, 0.6, 0.2); break; }
      case 'impact': { const o = this.at(e.x, e.z, 0.32, 0.2); if (e.mat === 'metal') { this.tone(o, 0.22, 'triangle', rnd(900, 1900), 700, 0.6); this.click(o, 3200, 0.9); } else if (e.mat === 'wood') this.nz(o, 0.07, 'bandpass', 900, 300, 1.4, 1.4); else this.nz(o, 0.09, 'bandpass', 2200, 600, 1, 0.8); break; }
      case 'ricochet': this.tone(this.at(e.x, e.z, 0.2, 0.5), 0.35, 'sine', rnd(2600, 3800), 900, 0.5); break;
      case 'blood': if (e.amount > 0.3) this.nz(this.at(e.x, e.z, 0.4, 0.1), 0.09, 'lowpass', 1500, 250, 1.1); break;
      case 'sever': { const o = this.at(e.x, e.z, 0.7, 0.15); this.nz(o, 0.2, 'lowpass', 1900, 160, 1.5); this.nz(o, 0.05, 'bandpass', 2800, 900, 0.8, 2, 0.02); break; }
      case 'glass': { const o = this.at(e.x, e.z, 0.7, 0.4); this.nz(o, 0.35, 'highpass', 4200, 3000, 0.7); for (let i = 0; i < 9; i++) this.tone(o, 0.12, 'sine', rnd(2800, 7500), 2500, 0.13, rnd(0, 0.4)); break; }
      case 'break': { const o = this.at(e.x, e.z, 0.8, 0.35); this.nz(o, 0.3, 'lowpass', 2200, 200, 1.1); this.tone(o, 0.12, 'square', 130, 50, 0.22); for (let i = 0; i < 4; i++) this.nz(o, 0.05, 'bandpass', rnd(500, 1500), 400, 0.6, 2, rnd(0.05, 0.4)); break; }
      case 'blockBreak': if (Math.random() < 0.4) this.nz(this.at(e.b.x, e.b.z, 0.5, 0.3), 0.28, 'lowpass', 1300, 120, 1); break;
      case 'collapse': { const o = this.at(e.x, e.z, 1.1, 0.5); this.nz(o, 1.1, 'lowpass', 700, 70, 1.1, 0.7, 0.1, 0.1); this.tone(o, 0.6, 'sine', 62, 28, 0.9, 0.2); break; }
      case 'bash': { const o = this.at(e.x, e.z, 0.75, 0.5); if (e.mat === 'metal') this.tone(o, 0.4, 'triangle', 180, 110, 0.7); this.tone(o, 0.12, 'sine', 125, 55, 1.2); this.nz(o, 0.09, 'lowpass', 900, 200, 0.8); break; }
      case 'door': { const o = this.at(e.x, e.z, 0.4, 0.3); this.tone(o, 0.28, 'sawtooth', e.open ? 170 : 240, e.open ? 250 : 150, 0.07, 0, 0.1); this.click(o, 900, 0.8, e.open ? 0 : 0.28); break; }
      case 'step': { const now = performance.now(); if (now - this.lastStep < 120) break; this.lastStep = now; const o = this.at(e.x, e.z, 0.05 + e.loud * 0.016, 0.1); this.nz(o, 0.07, 'lowpass', 700, 160, 1.2); this.nz(o, 0.04, 'bandpass', 2400, 1600, 0.16, 1, 0.02); break; }
      case 'ping': { const o = this.at(this.px, this.pz, 0.5, 0.3); this.tone(o, 0.12, 'sine', e.kind === 'danger' ? 520 : 780, e.kind === 'danger' ? 500 : 780, 0.35); this.tone(o, 0.18, 'sine', e.kind === 'danger' ? 520 : 1040, e.kind === 'danger' ? 480 : 1040, 0.3, 0.11); break; }
      case 'down': { const o = this.at(this.px, this.pz, 0.6, 0.6); for (let i = 0; i < 2; i++) { this.tone(o, 0.5, 'triangle', 311, 300, 0.5, i * 0.34); this.tone(o, 0.5, 'triangle', 233, 225, 0.4, i * 0.34 + 0.16); } break; }
      case 'up': { const o = this.at(this.px, this.pz, 0.5, 0.4); this.tone(o, 0.25, 'triangle', 294, 294, 0.4); this.tone(o, 0.4, 'triangle', 440, 440, 0.4, 0.16); break; }
      case 'died': { const o = this.at(this.px, this.pz, 0.6, 1); this.tone(o, 2.2, 'sine', 147, 138, 0.5, 0, 0.05); this.tone(o, 2.2, 'sine', 174, 165, 0.35, 0, 0.05); break; }
      case 'groan': this.groan(e.x, e.z, e.mood, e.kind); break;
      case 'hurt': { const o = this.at(this.px, this.pz, 0.6, 0.1); this.nz(o, 0.12, 'lowpass', 900, 180, 1); this.tone(o, 0.22, 'sawtooth', 190, 105, 0.2, 0.03, 0.02); break; }
      case 'phase': { const o = this.at(this.px, this.pz, 0.5, 1); if (e.phase === 'night') { for (const f of [55, 58.5, 82]) this.tone(o, 3.4, 'sawtooth', f, f * 0.97, 0.16, 0, 1.2); } else { this.tone(o, 1.8, 'sine', 220, 220, 0.2, 0, 0.4); this.tone(o, 2.2, 'sine', 330, 330, 0.14, 0.35, 0.4); } break; }
      case 'plane': { const o = this.at(this.px, this.pz, 0.6, 0.6); for (const f of [62, 63.7, 124]) this.tone(o, 9, 'sawtooth', f * 1.12, f * 0.86, 0.11, 0, 4); this.nz(o, 9, 'lowpass', 420, 160, 0.5, 0.6, 0, 4); break; }
      case 'sound': {
        const all = e.p === 0, o = this.at(all ? this.px : e.x, all ? this.pz : e.z, e.id === 'alarm' ? 0.75 : 0.5, all ? 1 : 0.15);
        switch (e.id) {
          case 'magout': this.click(o, 1500, 0.9); this.nz(o, 0.12, 'bandpass', 1900, 900, 0.35, 2, 0.04); break;
          case 'magin': this.nz(o, 0.08, 'bandpass', 1000, 1600, 0.4, 2); this.click(o, 1150, 1.5, 0.08); this.click(o, 2100, 0.6, 0.11); break;
          case 'rack': this.nz(o, 0.1, 'bandpass', 1500, 2700, 0.8, 2.2); this.click(o, 1900, 1.4, 0.14); this.click(o, 1000, 0.9, 0.16); break;
          case 'pump': this.nz(o, 0.09, 'bandpass', 1100, 700, 1.1, 1.7); this.click(o, 900, 1.2, 0.07); this.nz(o, 0.09, 'bandpass', 800, 1500, 1.1, 1.7, 0.15); this.click(o, 1300, 1.5, 0.22); break;
          case 'shell': this.nz(o, 0.06, 'bandpass', 1300, 800, 0.7, 2); this.click(o, 1700, 1.1, 0.07); break;
          case 'dusk': for (let i = 0; i < 3; i++) { this.tone(o, 2.2, 'sine', 196, 194, 0.3, i * 1.5, 0.03); this.tone(o, 1.6, 'sine', 392.6, 390, 0.12, i * 1.5, 0.02); } break;
          case 'howl': for (let i = 0; i < 3; i++) this.tone(o, 2.6, 'sawtooth', rnd(85, 130), rnd(60, 80), 0.1, i * 0.35, 0.9); this.nz(o, 2.8, 'bandpass', 700, 380, 0.5, 3, 0, 0.9); break;
          case 'thud': this.tone(o, 0.5, 'sine', 70, 28, 2); this.nz(o, 0.5, 'lowpass', 800, 90, 1.6); break;
          case 'radio': this.nz(o, 1.1, 'bandpass', 1900, 1500, 0.5, 1.2, 0, 0.05); for (let i = 0; i < 4; i++) this.tone(o, 0.09, 'square', 880, 880, 0.1, 0.15 + i * 0.16); break;
          case 'dry': this.click(o, 2500, 0.8); break;
          case 'click': this.click(o, 2900, 0.45); break;
          case 'swap': this.nz(o, 0.2, 'bandpass', 600, 1300, 0.35, 0.9, 0, 0.06); this.click(o, 1500, 0.5, 0.25); break;
          case 'shove': this.nz(o, 0.16, 'bandpass', 420, 900, 0.8, 0.8, 0, 0.05); break;
          case 'hit': this.tone(o, 0.12, 'sine', 170, 60, 1.3); this.nz(o, 0.1, 'lowpass', 1400, 300, 0.9); break;
          case 'pin': this.click(o, 3800, 0.6); this.nz(o, 0.18, 'bandpass', 500, 1100, 0.4, 0.8, 0.12, 0.06); break;
          case 'thud': this.nz(o, 0.35, 'lowpass', 500, 140, 1, 0.8, 0, 0.02); this.nz(o, 0.12, 'bandpass', 900, 600, 0.5, 0.8, 0, 0.01); break;
          case 'vault': this.nz(o, 0.3, 'bandpass', 350, 700, 0.6, 0.8, 0, 0.1); break;
          case 'hammer': for (let i = 0; i < 3; i++) { this.click(o, 1200, 1.5, i * 0.14); this.tone(o, 0.07, 'sine', 240, 110, 0.9, i * 0.14); } break;
          case 'bandage': for (let i = 0; i < 4; i++) this.nz(o, 0.25, 'bandpass', 2600, 1600, 0.14, 1, i * 0.5, 0.1); break;
          case 'loot': this.click(o, 900, 1); this.nz(o, 0.2, 'bandpass', 1200, 2200, 0.4, 1.5, 0.08); break;
          case 'alarm': this.tone(o, 0.22, 'square', 780, 780, 0.28); this.tone(o, 0.22, 'square', 590, 590, 0.28, 0.24); break;
        }
      }
    }
  }
}
