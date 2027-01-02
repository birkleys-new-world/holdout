import { flat, level, OFF } from '../sim/levels.ts';
import { apart, up } from './storeys.ts';
import { docOf, readyEnding } from '../sim/story.ts';
import * as THREE from 'three';
import { BUILDS, isPlaceable, POWER, strippable, BAR_COST, STAIR_COST, WALL_COST, type Built } from '../sim/builds.ts';
import { waysIn, weary } from '../sim/sleep.ts';
import { lampOn } from './builds.ts';
import { faster, sleepers } from './sleep.ts';
import { canCarry, legsBroken, partner } from '../sim/carry.ts';
import { CARE, careFor, complaint, INJURY, PART, WOUNDS, worstBreak, type Care } from '../sim/injuries.ts';
import { opensWith } from '../sim/structures.ts';
import { CONTAINERS, countOf, feeds, gunCap, magCap, ITEMS, itemName, type ItemId } from '../sim/items.ts';
import { CAR } from '../sim/cars.ts';
import { ZOMBIES } from '../sim/config.ts';
import { eyeY, gunOf, stock, type Player } from '../sim/player.ts';
import { CALL, lost } from '../sim/rescue.ts';
import { MISSION, MISSIONS } from '../sim/missions.ts';
import type { PropKind, Sim, SimEvent } from '../sim/sim.ts';
import type { DrawnEvent } from '../sim/gore.ts';
import { opt, settings } from '../settings.ts';
import { TEAM } from './team.ts';
import { cardsNow, hudQuests, SITE_DOING, siteTip } from './questlog.ts';
import type { Radio } from '../sim/rescue.ts';

import { JAM } from '../sim/upkeep.ts';
const $ = (id: string) => document.getElementById(id)!;
const v = new THREE.Vector3();
const STEP: Record<string, string> = { out: 'Removing magazine', drop: 'Dropping magazine', stow: 'Stowing magazine', in: 'Seating magazine', rack: 'Racking', open: 'Opening loading port', shell: 'Loading round', unseat: 'Pulling the magazine', clear: 'Clearing the jam', reseat: 'Seating magazine', most: 'Seating your fullest magazine' };
const WEAR = ['', 'cracked', 'splintering', 'about to break'];
const DOING: Record<string, string> = { surgery: 'Operating', operate: 'Operating', sleep: 'Lying down', lie: 'Lying down', rest: 'Lying down', ...Object.fromEntries(Object.entries(CARE).map(([k, c]) => [k, c.doing])), board: 'Boarding up', brace: 'Nailing the door shut', repair: 'Hammering it back together', pry: 'Prying a plank off', force: 'Forcing the lock', loot: 'Searching', revive: 'Helping them up', radio: 'Finding the channel', read: 'Reading', clean: 'Cleaning the gun', repack: 'Repacking magazines', salvage: 'Breaking it up', plate: 'Bolting a plate on', mend: 'Mending the wall', bar: 'Barricading the stairs', task: '', unbar: 'Taking the barricade down', steps: 'Rebuilding the stairs', fix: 'Repairing', pickup: 'Taking it down', place: 'Setting it up', crank: 'Pulling the starter cord', refuel: 'Filling the tank', siphon: 'Siphoning fuel', beat: 'Beating out the flames', boot: 'Opening it up', car: 'Working on it', burn: 'Pouring fuel' };
const TASK: Record<string, string> = { strongbox: 'Breaking the lock', relay: 'Starting the relay', siren: 'Pulling the wiring', lift: 'Lifting', share: 'Taking the other end', put: 'Putting it down', load: 'Loading the car', unload: 'Unloading' };
const NAMES: Partial<Record<PropKind, string>> = { dbed: 'bed', basin: 'washbasin', bath: 'bathtub', coffee: 'coffee table', plant: 'potted plant', hay: 'hay bale', hbed: 'hospital bed', gurney: 'stretcher', ivstand: 'drip stand', divider: 'curtain screen', optable: 'operating table', seats: 'row of seats', labbench: 'lab bench', coldroom: 'morgue drawers', vent: 'roof vent', bike: 'bicycle', schooldesk: 'school desk', lockers: 'lockers', lunchtable: 'lunch table', campcot: 'camp bed', bleacher: 'benches', hoop: 'basketball hoop', hoserack: 'hose rack', trolley: 'shopping cart', mallbench: 'bench', kiosk: 'stall', arcade: 'arcade machine', screen: 'cinema screen' };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const COMPASS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
const E1 = '<kbd>E</kbd>';
/** Why they are coming, in plain words. n: how many. */
const WHY: Record<DrawnEvent['why'], (n: number) => string> = {
  gore: n => `The smell of blood is drawing ${n === 1 ? 'one' : n} of them`, noise: n => `The noise is bringing ${n === 1 ? 'one' : n} of them`, wound: n => n === 1 ? 'One of them can smell your wound' : `${n} of them can smell your wound`,
  trail: n => n === 1 ? 'Something has found your trail' : `${n} of them have found your trail`, cry: n => n === 1 ? 'Its cry has called another' : `Its cry has called ${n} others`,
};
/** The two lines above your state: why they are coming, and how bad it smells here. */
const SCENT_HUD = '<div id="why" style="opacity:0;transition:opacity .5s;color:var(--ink);font-size:14.5px"></div><div id="smell" style="display:none;align-items:center;gap:8px;font-size:14px;color:var(--ink)"><span id="smellname"></span><i style="width:54px;height:4px;background:#000a"><u id="smellbar" style="display:block;height:100%;background:#b0402f"></u></i><svg id="smellarrow" viewBox="0 0 16 16" style="width:12px;height:12px;fill:var(--ink);opacity:0"><title>Your scent rides this way</title><path d="M8 1 13 8H9.600V15H6.400V8H3z"/></svg></div>';
/** Small outline icons for the weather, on a 16 by 16 grid. */
const CLOUD = 'M4 9a2.5 2.5 0 0 1 .3-5A3.6 3.6 0 0 1 11 3.6 2.8 2.8 0 0 1 12 9z';
const SKY = {
  Clear: 'M8 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.600 11.600 13 13M13 3l-1.400 1.400M4.400 11.600 3 13',
  Rain: CLOUD + 'M5 11l-1 3M8.500 11l-1 3M12 11l-1 3', Storm: CLOUD + 'M8.500 9 6.500 12.500h2.500L7.500 15.500', Fog: 'M2 4h12M4 7h11M1 10h11M3 13h11',
  Wind: 'M1 6h9a2 2 0 1 0-2-2M1 9h12a2 2 0 1 1-2 2M1 12h6', Snow: CLOUD + 'M5 11.500v.5M8 14v.5M11 11.500v.5', Blizzard: 'M8 1v14M2 4.500l12 7M14 4.500l-12 7M6 2l2 2 2-2M6 14l2-2 2 2',
};
type Sky = keyof typeof SKY;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export class Hud {
  cv = $('overlay') as HTMLCanvasElement; g = this.cv.getContext('2d')!; pings: { x: number; z: number; t: number; loud: number }[] = []; hits: { a: number; t: number }[] = []; msgT = 0; bannerT = 0; kills: number = 0; marker = 0; marks: { p: number; x: number; z: number; kind: string; t: number }[] = [];
  /** What drew them, while the line about it is up. */ private why: { x: number; z: number; t: number } | null = null;
  /** The wind your scent rides on (main.ts), which way the screen's top faces, and when to sniff again. */ scentX = 0; scentZ = 0; private yaw = Math.PI; private smellT = 0;
  constructor() { if (!$('why')) $('cond').insertAdjacentHTML('beforebegin', SCENT_HUD); }
  /** The smell gauge, a few times a second. */
  private sniff(sim: Sim, eye: Player, dt: number) {
    if ((this.smellT -= dt) > 0) return; this.smellT = 0.25;
    const r = eye.alive && !sim.over ? sim.gore.reek(eye.x, eye.z) : null; this.style('smell', 'display', r ? 'flex' : 'none'); if (!r) return;
    const { scentX: x, scentZ: z, yaw } = this;
    this.set('smellname', r.str < 0.34 ? 'Faint blood' : r.str < 0.67 ? 'Blood in the air' : 'Reeks of blood'); this.style('smellbar', 'width', `${Math.round(Math.max(0.08, Math.min(1, r.str)) * 100)}%`);
    this.style('smellarrow', 'opacity', Math.hypot(x, z) > 0.35 ? '1' : '0'); this.style('smellarrow', 'transform', `rotate(${Math.round(Math.atan2(z * Math.sin(yaw) - x * Math.cos(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)) * 36 / Math.PI) * 5}deg)`);
  }
  /** What is being placed, and why it can't go there. */
  /** aiming down at the ground */ low = false; placing: { name: string; why: string | null; left: number } | null = null;
  private cache = new Map<string, string>();
  private set(id: string, s: string) { if (this.cache.get(id) !== s) { this.cache.set(id, s); $(id).innerHTML = settings.tags(s); } }
  /** Keys changed: write everything again. */
  fresh() { this.cache.clear(); }
  /** What a radio is good for when nobody needs rescuing. */
  private onAir(sim: Sim, r: Radio) {
    const M = sim.missions, o = M.offer; if (o) return `${E1}Take it on: ${MISSIONS[o.kind].name}<br><small>Pays: ${MISSIONS[o.kind].pay}. Until nightfall tomorrow</small>`;
    return M.cur ? `${E1}Hear the call again` : M.onAir() === 'new' ? `${E1}Listen to the radio` : sim.quests.onAir(r) ? `${E1}Listen: there’s something on the air` : MISSION.on ? 'Radio: nothing but static today' : 'Radio: nothing but static. Call for help here if you lose someone';
  }
  private style(id: string, k: string, s: string) { const c = id + k; if (this.cache.get(c) !== s) { this.cache.set(c, s); $(id).style.setProperty(k, s); } }
  resize(w: number, h: number) { const r = Math.min(devicePixelRatio, opt('simple') ? 1 : 2); this.cv.width = w * r; this.cv.height = h * r; this.g.setTransform(r, 0, 0, r, 0, 0); }
  message(s: string) { this.set('msg', settings.words(s)); this.style('msg', 'opacity', '1'); this.msgT = 2.6; }
  /** The dashboard, for whoever sits in a car. */
  private dash(sim: Sim, p: Player, playing: boolean) {
    const c = sim.cars[p.car], on = !!c && p.alive && playing; this.style('dash', 'display', on ? 'block' : 'none'); if (!on) return; const G = sim.garage, fuel = G.fuel(c), why = G.fault(c), flats = c.tires.filter(t => t !== 2).length;
    const bar = (name: string, v: number, low: number) => `<div><span>${name}</span><i><u style="width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%${v < low ? ';background:var(--red)' : ''}"></u></i></div>`;
    const note = [why ?? '', c.hull < CAR.smokes ? 'Badly damaged' : '', flats ? `${flats} bad ${flats > 1 ? 'wheels' : 'wheel'}` : '', c.glass <= 0 ? 'No glass' : ''].filter(Boolean).slice(0, 2).join(' · ');
    this.set('dash', `<strong>${Math.round(G.speed(c) * 3.6)}<small>km/h</small></strong>${bar('Fuel', fuel / CAR.tank, 0.18)}${bar('Engine', c.engine / 100, 0.3)}${bar('Body', c.hull / 100, 0.3)}<p class="${why ? 'bad' : ''}">${note || (c.lights ? 'Lights on' : '&nbsp;')}</p>`); this.style('dash', 'bottom', '150px');
  }
  /** The quests in hand, and under MISSION.on the radio mission above them. */
  private job(sim: Sim, eye: Player) {
    return (MISSION.on ? this.mission(sim, eye) : '') + (opt('questhud') ? hudQuests(cardsNow(sim), eye) : '');
  }
  /** The mission: what to do, how far off, how it is going and how long there is. */
  private mission(sim: Sim, eye: Player) {
    const m = sim.missions.cur; if (!m) return ''; const d = MISSIONS[m.kind], g = sim.missions.goal(m), far = Math.round(apart(g.x, g.z, eye.x, eye.z)), left = Math.max(0, Math.ceil(m.need - m.t));
    const what = m.kind === 'relay' && m.on ? m.alone > 0 ? `<b class="c1">Get back to the relay: ${Math.ceil(MISSION.alone - m.alone)} s</b>` : `Guard the relay: ${left} s` : m.kind === 'nest' ? `Clear out the nest: ${left} left` : m.kind === 'haul' && (m.by || m.car >= 0) ? 'Take the medicine to the radio' : d.goal;
    const some = m.t > 0 && m.kind !== 'haul' && m.kind !== 'butcher' && !(m.kind === 'relay' && !m.on), hurt = m.kind === 'butcher' && m.hp < ZOMBIES.butcher.hp, bar = some ? m.t / m.need : hurt ? 1 - m.hp / ZOMBIES.butcher.hp : 0;
    const last = sim.day >= m.due, night = sim.phase === 'night'; return `<b>${d.name}</b><span>${what}</span>${bar ? `<i><u style="width:${Math.round(Math.min(1, bar) * 100)}%"></u></i>` : ''}<small${last ? ' class="warn"' : ''}>${far > 8 ? `${far} m · ` : ''}${m.kind === 'relay' && m.on ? 'hold on' : last ? 'before nightfall today' : night ? 'before next nightfall' : 'before nightfall tomorrow'}</small>`;
  }
  /** What G throws. */
  throws: ItemId = 'frag';
  private skyT = 0;
  /** The weather in a word, and which way the wind blows on screen. yaw: the way the screen's top faces on the map. */
  sky(a: { rain: number; snow: number; fog: number; wind: number; gust: number; dx: number; dz: number }, yaw: number, dt: number) {
    this.yaw = yaw; if ((this.skyT -= dt) > 0) return; this.skyT = 0.2;
    const k: Sky = a.snow > 0.5 && a.wind > 0.6 ? 'Blizzard' : a.rain > 0.5 && a.wind > 0.6 ? 'Storm' : a.snow > 0.1 ? 'Snow' : a.rain > 0.1 ? 'Rain' : a.fog > 0.3 ? 'Fog' : a.wind > 0.55 ? 'Wind' : 'Clear';
    const turn = Math.round(Math.atan2(a.dz * Math.sin(yaw) - a.dx * Math.cos(yaw), a.dx * Math.sin(yaw) + a.dz * Math.cos(yaw)) * 36 / Math.PI) * 5;
    this.set('skyname', `<svg viewBox="0 0 16 16"><path d="${SKY[k]}"/></svg>${k}`); this.style('skyarrow', 'transform', `rotate(${turn}deg)`);
    this.style('skyarrow', 'opacity', a.wind > 0.15 ? '1' : '.4'); this.style('sky', 'opacity', k === 'Clear' && a.wind < 0.3 ? '.4' : '1');
  }
  /** How far sounds carry to you: less in the rain. */
  deaf = 1;
  /** White ground behind the writing: give its grey a darker edge. */
  glare(on: boolean) { $('hud').classList.toggle('glare', on); }
  banner(a: string, b: string) { this.set('banner', `<b>${a}</b><span>${b}</span>`); this.style('banner', 'opacity', '1'); this.bannerT = Math.max(4, b.length * 0.08); }

  /** Do plants cover you? Asked a few times a second. */
  private cover(sim: Sim, p: Player) { const n = Math.floor(sim.time * 5); if (n !== this.asked) { this.asked = n; this.covered = p.alive && sim.plants.hidden(p, eyeY(p)); } return this.covered; }
  private asked = -1; private covered = false;
  onEvent(e: SimEvent, p: Player, visible: (x: number, z: number) => boolean) {
    if (e.t === 'msg' && e.p === p.id) this.message(e.text);
    else if (e.t === 'drawn') { if (e.p === p.id && p.alive && opt('why')) { this.why = { x: e.x, z: e.z, t: 4 }; this.set('why', WHY[e.why](e.n)); } } // the newest takes the line
    else if (e.t === 'banner') this.banner(e.big, e.small);
    else if (e.t === 'hurt' && e.p === p.id) this.hits.push({ a: Math.atan2(-e.dx, -e.dz), t: 1 });
    else if (e.t === 'kill') { if (e.p === p.id) this.marker = 0.22; }
    else if (e.t === 'ping') this.marks.push({ p: e.p, x: e.x, z: e.z, kind: e.kind, t: 9 });
    else if (e.t === 'cans') {
      const d = apart(e.x, e.z, p.x, p.z); if (d > 60 || !p.alive) return;
      this.pings.push({ x: e.x, z: e.z, t: 1, loud: 2.6 }); this.message(d < 4 ? 'Your cans are rattling right here' : `Your cans are rattling to the ${COMPASS[(Math.round(Math.atan2(flat(e.x) - flat(p.x), e.z - p.z) / (Math.PI / 4)) + 8) % 8]}`);
    } else if (e.t === 'sound' && e.id === 'scream') {
      const d = apart(e.x, e.z, p.x, p.z); if (d > 60 || !p.alive) return;
      this.pings.push({ x: e.x, z: e.z, t: 1, loud: 2.6 }); this.message('A screamer is calling the others');
    } else if ((e.t === 'groan' || e.t === 'bash' || e.t === 'glass') && this.pings.length < 24) {
      const d = apart(e.x, e.z, p.x, p.z), range = (e.t === 'groan' ? 15 : 26) * this.deaf; // you hear what you can't see
      if (d < range && !visible(e.x, e.z)) this.pings.push({ x: e.x, z: e.z, t: 1, loud: e.t === 'groan' ? 1 : 1.7 });
    }
  }
  /** What there is to say at a bed: who is in it, or how safe it would be to sleep. Looking for ways in costs, so once a second. */
  private bed = { id: -1, at: 0, ways: '' };
  private bedTip(sim: Sim, p: Player, u: Built) {
    const taken = [...sim.players.values()].find(q => q !== p && q.sleep === u.id); if (taken) return `${esc(taken.name)} is asleep here`;
    const now = performance.now(), c = this.bed;
    if (c.id !== u.id || now - c.at > 1000) { const l = waysIn(sim, u.x, u.z); c.id = u.id; c.at = now; c.ways = l.length ? `<span style="color:#ff8a74">Ways in: ${esc(l.join(', '))}</span>` : 'Nothing can walk in'; }
    return `${E1}Hold to sleep<br><small>${c.ways}</small>`;
  }
  /** One quiet line over your health: only once you are tired or well rested, or while a friend sleeps. */
  private tired(sim: Sim, p: Player) {
    const w = weary(p), who = sleepers(sim, p), fast = faster(sim);
    const mine = !p.alive ? '' : w > 0 ? w > 0.7 ? 'Worn out' : w > 0.35 ? 'Tired' : 'Getting tired' : p.rested > 0 ? '<i>Well rested</i>' : '';
    this.set('tired', [mine, esc(who), who ? fast : ''].filter(Boolean).join(' · '));
  }

  update(sim: Sim, p: Player, dt: number, cam: THREE.PerspectiveCamera, mouse: { x: number; y: number }, w: number, h: number, playing: boolean, eye: Player = p) {
    const team = sim.players.size > 1, out = team ? lost(sim) : [];
    const g = this.g, gun = gunOf(p), d = gun.def, hands = d.id === 'hands';
    if ((this.msgT -= dt) < 0) this.style('msg', 'opacity', '0');
    if ((this.bannerT -= dt) < 0) this.style('banner', 'opacity', '0');
    this.style('hp', 'width', `${Math.max(0, p.hp).toFixed(0)}%`); this.style('hp', 'background', p.hp < 35 ? '#c8402f' : p.hp < 65 ? '#c99a3c' : '#a9b59a');
    this.style('st', 'width', `${p.stamina.toFixed(0)}%`); this.style('st', 'opacity', p.winded ? '.35' : '.8');
    const mine = p.alive ? '' : 'hidden'; this.style('body', 'visibility', mine); this.style('weapon', 'visibility', mine); this.dash(sim, p, playing);
    if (p.down > 0) { this.style('hp', 'width', `${Math.min(100, p.down / 45 * 100).toFixed(0)}%`); this.style('hp', 'background', '#d4513d'); }
    this.set('team', [...sim.players.values()].filter(q => q !== p).map(q => {
      const note = q.away ? ['away'] : !q.alive ? ['out', 1] : q.down > 0 ? [q.helped ? 'being helped' : `down ${Math.ceil(q.down)}`, 1] : q.air > 0 ? ['dropping in'] : q.fire > 0 ? ['on fire', 1] : q.sleep > 0 ? ['asleep'] : [`${q.bleed ? 'bleeding · ' : worstBreak(q) ? `broken ${PART[worstBreak(q)!].short} · ` : ''}${Math.round(apart(q.x, q.z, eye.x, eye.z))} m`];
      return `<div class="c${q.id}"><b>${esc(q.name)}</b><span class="${note[1] ? 'bad' : ''}">${note[0]}</span><i><u style="width:${q.down > 0 ? Math.min(100, q.down / 45 * 100) : Math.max(0, q.hp)}%"></u></i></div>`;
    }).join(''));
    this.set('job', this.job(sim, eye));
    if (this.why && ((this.why.t -= dt) <= 0 || !p.alive || !opt('why'))) this.why = null;
    this.style('why', 'opacity', this.why && this.why.t > 0.5 ? '1' : '0'); this.sniff(sim, eye, dt);
    const call = sim.call, left0 = call ? Math.max(0, Math.ceil(CALL.time - call.t)) : 0;
    this.set('watching', p.alive ? (p.down > 0 ? (p.helped ? 'Hold still, they’ve got you' : `You are down<small>Crawl to safety. A friend can help you up within ${Math.ceil(p.down)} seconds</small>`) : call ? (call.alone > 0 ? '<b class="c1">Get back to the radio</b>' : `Hold the radio: ${left0} s`) : '')
      : sim.over ? '' : `Watching <b class="c${eye.id}">${esc(eye.name)}</b><small>${call ? `Help is on its way: ${left0} s` : 'Your squad can bring you back by calling for help on a radio. Click to watch someone else'}</small>`);
    const pal = partner(sim, p), state = [pal ? sim.missions.hauling(p) ? `Carrying it with ${esc(pal.name)}` : p.carry > 0 ? `${legsBroken(pal) > 1 ? 'Dragging' : 'Helping'} ${esc(pal.name)}` : `${esc(pal.name)} has you` : '', p.fallen > 0 ? 'Knocked down' : p.stumble > 0 ? 'Stumbling' : p.prone > 0.5 ? 'Prone' : p.car >= 0 ? p.seat ? 'Passenger' : 'Driving' : p.crouch > 0.5 ? 'Crouched' : '', this.cover(sim, p) ? 'Hidden' : '', this.low && p.alive ? 'Aiming down' : '', p.last.slow && p.prone < 0.5 ? 'Slow walk' : '', Math.abs(p.lean) > 0.05 ? 'Leaning' : '', p.winded ? 'Winded' : '', p.numb > 0 ? `Painkillers ${clock(p.numb)}` : '', p.kg > 22 ? `Heavy load, ${Math.round(p.kg)} kg` : ''].filter(Boolean).join(' · ');
    this.tired(sim, p);
    const wrong = complaint(p);
    this.set('cond', settings.words(!p.alive || p.down ? '' : p.fire > 0 ? '<em>On fire: get clear and lie down (Z)</em>' : p.bleed ? `<em>Bleeding${p.bleed > 1 ? ' ×' + p.bleed : ''}: press H</em>` : wrong ? `<em${p.numb > 0 ? ' style="opacity:.6"' : ''}>${wrong}${worstBreak(p) ? countOf(p.inv, 'splint') || countOf(p.inv, 'medkit') || countOf(p.inv, 'surgkit') ? ': press H' : ': needs a splint' : ''}</em>${p.numb > 0 ? ` · ${p.dope > 0 ? 'Morphine' : 'Painkillers'} ${clock(p.numb)}` : ''}${p.mend > 0 ? ` · Antibiotics ${clock(p.mend)}` : ''}` : p.mend > 0 ? `Antibiotics ${clock(p.mend)}` : state));
    this.style('man', 'opacity', p.alive && !p.down && (wrong || p.numb > 0) ? '1' : '0');
    for (const w of WOUNDS) this.style('m' + w.slice(1), 'fill', p[w] >= INJURY.broken ? '#c8402f' : p[w] >= INJURY.hurt ? '#d09a3a' : '#a9b59a66');
    const hh = Math.floor(sim.hour), mm = Math.floor(sim.hour % 1 * 60), night = sim.phase === 'night';
    const note = `${night ? 'Dawn' : 'Night'} in ${clock(sim.phaseT)}`;
    this.set('clock', `<b>${night ? 'Night' : 'Day'} ${sim.day}<s>${String(hh).padStart(2, '0')}:${String(mm - mm % 10).padStart(2, '0')}</s></b><span class="${!night && sim.phaseT < 45 ? 'warn' : ''}">${note}</span>`);

    // You only know the exact count after checking or reloading. Otherwise you go by weight.
    const total = (gun.mag ?? 0) + (gun.chamber ? 1 : 0), f = (gun.mag ?? 0) / (gunCap(gun) || 1);
    const guess = hands ? 'Unarmed' : gun.mag === null ? 'No magazine' : total === 0 ? 'Empty' : f > 0.85 ? 'Full' : f > 0.55 ? 'Over half' : f > 0.25 ? 'Under half' : 'Nearly empty';
    const q = gun.mag === null ? 0 : p.known > 0 ? f : f > 0.85 ? 1 : f > 0.55 ? 0.7 : f > 0.25 ? 0.4 : total ? 0.14 : 0;
    this.set('ammo', `<strong${gun.jam > 0 ? ' style="color:var(--red)"' : ''}>${gun.jam > 0 ? gun.jam === JAM.dud ? 'Misfire' : gun.jam === JAM.double ? 'Double feed' : 'Jammed' : p.known > 0 && gun.mag !== null ? `${gun.mag}<small>${gun.chamber ? '+1' : '+0'}</small>` : guess}</strong>`);
    this.set('gun', `${d.name}${hands ? '' : `<u>${d.modes[gun.mode]}</u>${gun.att.includes('suppressor') ? `<u style="color:${gun.can < 20 ? 'var(--red)' : 'var(--dim)'}">${gun.can < 20 ? 'Suppressor failing' : 'Suppressor'} ${Math.ceil(gun.can)}%</u>` : ''}${gun.dirt >= 50 ? `<u style="color:${gun.dirt >= 80 ? 'var(--red)' : 'var(--dim)'}">${gun.dirt >= 80 ? 'Filthy' : 'Dirty'}</u>` : ''}`}`);
    const mags = p.inv.filter(i => feeds(d, i.id)).sort((a, b) => (b.rounds ?? 0) - (a.rounds ?? 0)).map(i => (i.rounds ?? 0) / (magCap(i.id) || 1));
    this.set('mags', hands ? '' : d.feed === 'tube' ? `${countOf(p.inv, d.ammo)} ${d.ammo === 'shells' ? 'shells' : 'rounds'}` : mags.length ? mags.slice(0, 12).map(m => `<i><b style="height:${Math.round(m * 100)}%"></b></i>`).join('') + (mags.length > 12 ? ` +${mags.length - 12}` : '') : 'No spare magazines');
    this.set('slots', p.guns.map((g, i) => `<span class="${i === p.cur ? 'on' : ''}">${i + 1} ${g ? g.def.name.replace(' Carbine', '').replace(' Shotgun', '').replace(' Pistol', '').replace(' Machine Gun', '').replace(' Hunting Carbine', '') : 'empty'}</span>`).join(''));
    this.style('magfill', 'height', `${q * 100}%`); this.style('magfill', 'background', q < 0.3 ? '#c8402f' : '#d8d4c4');
    const med = countOf(p.inv, 'bandage'), kit = countOf(p.inv, 'medkit') + countOf(p.inv, 'surgkit');
    const gen = [...sim.builds.list.values()].find(b => b.on && Math.hypot(b.x - p.x, b.z - p.z) < POWER.apart);
    const mw = p.melee?.id;
    this.set('kit', p.car >= 0 && p.seat === 0 ? `<span${gun.def.side ? '' : ' style="opacity:.45"'}><kbd>RMB</kbd>Lean out${gun.def.side ? '' : ' (sidearm only)'}</span><span><kbd>Space</kbd>Handbrake</span><span><kbd>F</kbd>Headlights</span><span><kbd>V</kbd>Horn</span><span><kbd>E</kbd>Get out</span>` : `<span><kbd>V</kbd>${mw ? ITEMS[mw].name : 'Shove'}</span><span><kbd>G</kbd>${ITEMS[this.throws].name.replace(' grenade', '').replace('Empty b', 'B')} ${countOf(p.inv, this.throws)}</span><span><kbd>Q</kbd>Items</span><span><kbd>H</kbd>Heal ${med}${kit ? ` + ${kit} kit` : ''}</span><span>Planks ${countOf(p.inv, 'plank')}</span>${p.inv.some(i => isPlaceable(i.id)) ? '<span><kbd>N</kbd>Place</span>' : ''}<span><kbd>F</kbd>Light ${p.light ? 'on' : 'off'}</span>${gen ? `<span${gen.fuel <= 30 ? ' style="color:#ff8a74"' : ''}>Generator ${clock(Math.ceil(gen.fuel / 10) * 10)}</span>` : ''}`);
    this.style('vest', 'width', p.vest ? `${Math.min(100, p.vest.dura! / (p.vest.id === 'vest2' ? 260 : 120) * 100).toFixed(0)}%` : '0%');
    const it = p.interact, st = p.reload?.steps[p.reload.i];
    const corpse = it?.kind === 'body';
    const E = '<kbd>E</kbd>', planks = countOf(p.inv, 'plank'), plates = countOf(p.inv, 'plate'); let tip = '';
    if (it?.kind === 'flame') tip = `${E}Hold to beat out the flames`;
    else if (it?.kind === 'door') tip = it.d.target ? `${E}${it.d.roll ? 'Pull the shutter down (loud)' : 'Close door'}` : it.d.lock === 1 && !it.d.braces ? opensWith(p.inv, it.d) ? `${E}Unlock` : it.d.flat?.own && countOf(p.inv, 'keys') ? `${E}The caretaker’s keys don’t fit, the lock was changed: hold to force it (${it.d.flat.own === 'vault' ? 'slow and very loud' : 'loud'})` : `${E}Locked: hold to force it (${it.d.flat?.own === 'vault' ? 'slow and very loud' : 'loud'})` : it.d.braces ? `${E}Tap to pry a plank off${planks && it.d.braces < 4 ? `, hold to add one (${it.d.braces}/4)` : plates && it.d.plates < it.d.braces ? ', hold to bolt a plate on' : it.d.wear ? `, hold to repair (${WEAR[it.d.wear]})` : ''}` : `${E}${it.d.roll ? 'Push the shutter up (loud)' : 'Open door'}${planks ? ', hold to nail it shut' : it.d.wear ? ', hold to repair' : ''}`;
    else if (it?.kind === 'loot' && it.c.kind === 'bench') tip = `${E}Use workbench${strippable(it.c) ? ', hold to break it up' : ''}`;
    else if (it?.kind === 'loot' && strippable(it.c)) tip = `${E}Hold to break up the empty ${CONTAINERS[it.c.kind].name.toLowerCase()}`;
    else if (it?.kind === 'prop') tip = `${E}Hold to break up the ${NAMES[it.p.kind] ?? it.p.kind}${it.p.kind === 'wreck' ? ' for scrap' : ''}`;
    else if (it?.kind === 'wall') tip = `${E}Hold to mend the wall (2 planks, 4 nails)`;
    else if (it?.kind === 'pole') tip = `${E}Slide down the pole`; else if (it?.kind === 'rope') tip = it.up ? `${E}Climb the rope` : `${E}Climb down the rope, hold to take it`;
    else if (it?.kind === 'stairs') tip = it.broken ? `${E}Hold to rebuild the stairs (${STAIR_COST.plank} planks, ${STAIR_COST.nails} nails)` : it.bar ? `${E}${it.worn ? `Hold to repair the barricade (${WALL_COST.plank} planks, ${WALL_COST.nails} nails), tap` : 'Tap'} to take it down` : `${E}Hold to barricade the stairs (${BAR_COST.plank} planks, ${BAR_COST.nails} nails)`;
    else if (it?.kind === 'tank') tip = it.k.left ? `${E}Hold to siphon fuel` : 'This pump is dry';
    else if (it?.kind === 'car') { const why = sim.garage.fault(it.c), full = sim.garage.riders(it.c).length; tip = full ? `${E}Get in` : why ? it.c.dead ? `${E}Open the car (it will never run again)` : `${E}Work on the car: ${why[0].toLowerCase()}${why.slice(1)}` : `${E}Get in, hold to open the trunk`; }
    else if (it?.kind === 'built' && it.u.kind === 'generator') {
      const u = it.u, cans = countOf(p.inv, 'fuel'), room = u.fuel <= POWER.tank - POWER.can * 0.5, lamps = sim.builds.cables.filter(c => c.g === u).length;
      tip = `${u.on ? `${E}Switch off generator` : u.fuel > 0 ? `${E}Start generator` : 'Generator is out of fuel'} (${u.fuel > 0 ? `${clock(Math.ceil(u.fuel / 10) * 10)} of fuel, ` : ''}${lamps} of ${POWER.lamps} lights)${room && cans ? `, hold ${u.fuel > 0 ? '' : E}to add fuel (${cans})` : u.wear && countOf(p.inv, 'scrap') ? ', hold to repair' : !u.on ? ', hold to pack it up' : ''}`;
    }
    else if (it?.kind === 'built' && it.u.kind === 'flood' && !it.u.wear) { const s = sim.builds.source(it.u); tip = `${E}Take down floodlight${s ? s.on ? '' : ' (generator is off)' : ` (no power: needs a generator within ${POWER.cable} m)`}`; }
    else if (it?.kind === 'built' && (it.u.kind === 'bed' || it.u.kind === 'hammock')) tip = this.bedTip(sim, p, it.u);
    else if (it?.kind === 'built' && it.u.kind === 'stretcher') tip = `${E}Hold to operate`;
    else if (it?.kind === 'built' && it.u.kind === 'radioset') tip = `${E}Use the radio set`;
    else if (it?.kind === 'built' && it.u.kind === 'lamp' && !it.u.wear) tip = `${E}Take down lamp${lampOn(sim, it.u) ? '' : ` (no power: needs a running generator within ${POWER.cable} m)`}`;
    else if (it?.kind === 'built') tip = `${E}${it.u.wear ? `Hold to repair ${ITEMS[it.u.kind].name.toLowerCase()} (1 ${ITEMS[BUILDS[it.u.kind].fix].name.toLowerCase().replace(/s$/, '')}), tap to take down` : `Take down ${ITEMS[it.u.kind].name.toLowerCase()}`}`;
    else if (it?.kind === 'loot') tip = it.c.searched ? it.c.items.length ? `${E}Open ${CONTAINERS[it.c.kind].name.toLowerCase()}` : `${CONTAINERS[it.c.kind].name} is empty` : `${E}Search ${CONTAINERS[it.c.kind].name.toLowerCase()}`;
    else if (it?.kind === 'item') tip = `${E}Take ${it.g.item.gun ? itemName(it.g.item) : itemName(it.g.item).toLowerCase()}`;
    else if (it?.kind === 'board') { const n = sim.st.boardCount(it.w), worn = sim.st.wornBoard(it.w); tip = n < 4 && planks ? `${E}Hold to board window (${n}/4)${n ? ', tap to pry' : ''}` : plates && sim.st.plainBoard(it.w) ? `${E}Hold to bolt a plate on, tap to pry` : worn ? `${E}Hold to repair (${WEAR[worn.wear]}), tap to pry` : `${E}Tap to pry a plank off`; }
    else if (it?.kind === 'revive') tip = `${E}Hold to help ${esc(it.q.name)} up`;
    else if (it?.kind === 'treat') { const c = careFor(p.inv, it.q); const n = esc(it.q.name), lift = canCarry(p, it.q) ? legsBroken(it.q) > 1 ? `Drag ${n}` : `Help ${n} walk` : canCarry(it.q, p) ? legsBroken(p) > 1 ? `Have ${n} drag you` : `Put an arm round ${n}` : ''; tip = lift ? `${E}${lift}${c ? `, hold to treat (${ITEMS[c].name.toLowerCase()})` : ''}` : c ? `${E}Hold to treat ${n} (${ITEMS[c].name.toLowerCase()})` : ''; }
    else if (it?.kind === 'radio') tip = sim.call ? 'Holding the channel' : !out.length && readyEnding(sim) ? `${E}Answer the signal` : out.length ? `${E}Call for help to bring back ${esc(out.map(q => q.name).join(' and '))}` : this.onAir(sim, it.r);
    else if (it?.kind === 'task') { const m = sim.missions.cur; tip = it.k.act === 'share' ? `${E}Take the other end: faster with two` : it.k.act === 'put' ? `${E}Put the crate down` : it.k.act === 'load' ? `${E}Hold to put the crate in the car, <kbd>Space</kbd>to put it down` : it.k.act === 'unload' ? `${E}Hold to take the crate out of the car` : it.k.act === 'lift' ? `${E}Hold to pick up the medicine crate` : m?.kind === 'strongbox' ? `${E}Hold to break it open${m.on ? '' : ' (it has an alarm)'}` : m?.kind === 'relay' ? `${E}Hold to start the relay (they will hear it)` : `${E}Hold to shut off the siren`; }
    else if (it?.kind === 'site') tip = `${it.s.kind === 'mast' && sim.quests.used(it.s) ? '' : E}${siteTip(it.s.kind, sim.quests.used(it.s), countOf(p.inv, 'battery'), countOf(p.inv, 'scrap'))}`;
    else if (it?.kind === 'dog') tip = it.dog.state === 'stray' ? `${E}Take ${esc(it.dog.name)} on the rope` : it.dog.state === 'lead' ? `${E}Let go of the rope` : it.dog.state === 'home' ? `${E}Hush, hold to take to a new base` : '';
    else if (it?.kind === 'note') tip = `${E}Read: ${esc(docOf(sim, it.n.id)?.title ?? '')}`;
    if (corpse) tip = `${E}Drag the body${countOf(p.inv, 'fuel') ? ', hold to burn it (fuel can)' : countOf(p.inv, 'molotov') ? ', hold to burn it (molotov)' : ''}`;
    if (it?.kind === 'door' && it.d.flat) tip = `<i>${esc(it.d.flat.plate)}</i><br>${tip}`; // the name plate
    if (p.car >= 0) tip = p.seat && !p.ads ? `<kbd>RMB</kbd>Lean out to shoot &nbsp; ${E}Get out` : '';
    if (p.rope && p.rope < 1e6) tip = '<kbd>Space</kbd>Let go';
    if (p.carry && !tip) tip = `<kbd>Space</kbd>Let go of ${sim.missions.helping(p) ? 'the crate' : esc(partner(sim, p)?.name ?? '')}`;
    if (p.haul && (!tip || corpse)) tip = '<kbd>Space</kbd>Let go';
    if (gun.jam > 0) tip = '<kbd>R</kbd>Clear the jam';
    if (p.canTD) tip = `<kbd>V</kbd>Stealth takedown${tip ? ` &nbsp; ${tip}` : ''}`; // the chance won't wait
    this.set('prompt', !playing || !p.alive || p.open >= 0 ? '' : p.action ? p.action.kind === 'treat' ? CARE[p.action.note as Care]?.doing ?? '' : p.action.kind === 'task' ? TASK[p.action.note === 'work' ? sim.missions.cur?.kind ?? '' : p.action.note ?? ''] ?? '' : p.action.kind === 'site' ? it?.kind === 'site' ? SITE_DOING[it.s.kind] : 'Looking it over' : DOING[p.action.kind] ?? '' : this.placing ? `${this.placing.name} (${this.placing.left})${this.placing.why ? `: <span style="color:#ff8a74">${this.placing.why.toLowerCase()}</span>` : ''}<br><kbd>LMB</kbd>Place &nbsp; <kbd>R</kbd>Turn &nbsp; <kbd>N</kbd>Next &nbsp; <kbd>RMB</kbd>Done` : st ? STEP[st.name] : tip);
    const work = p.action?.kind === 'task' && p.action.note === 'work' ? sim.missions.cur : null; // a second at a time, shown as one long job
    const prog = work ? Math.min(1, (work.t + p.action!.t) / (work.kind === 'relay' ? 2 : work.need)) : p.action ? p.action.t / p.action.dur : p.reload && st ? p.reload.t / st.dur : 0; this.style('prog', 'width', `${(prog * 100).toFixed(0)}%`);

    g.clearRect(0, 0, w, h);
    const scr = (x: number, y: number, z: number) => { v.set(flat(x), y + up(x, z), z).project(cam); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; };
    const rise = up(p.x, p.z) + p.high, own = (x: number, y: number, z: number) => { v.set(x - level(p.x) * OFF, y + rise, z).project(cam); return [(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]; }; // as measured from where we stand
    for (const s of this.pings) {
      s.t -= dt * 0.9; if (s.t <= 0) continue; const [x, y] = scr(s.x, 0.8, s.z), r = (1 - s.t) * 34 * s.loud + 5;
      g.strokeStyle = `rgba(226,214,184,${s.t * 0.55})`; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, r, 0, 6.29); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.5, 0, 6.29); g.stroke();
    }
    this.pings = this.pings.filter(s => s.t > 0);
    const onScreen = (x: number, y: number) => x > 30 && y > 30 && x < w - 30 && y < h - 30;
    const write = (t: string, x: number, y: number, c: string, size = 14) => { g.font = `600 ${size}px Bahnschrift, "Roboto Condensed", sans-serif`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(10,11,8,.75)'; g.strokeText(t, x, y); g.fillStyle = c; g.fillText(t, x, y); };
    // An arrow at the edge of the screen with the distance.
    const point = (m: { x: number; z: number }, c: string, name = '', far = true) => {
      const dx = flat(m.x) - flat(eye.x), dz = m.z - eye.z, dd = Math.hypot(dx, dz); if (dd < 6) return;
      const a = Math.atan2(dz, dx), R = Math.min(w, h) * 0.36, x = w / 2 + Math.cos(a) * R * Math.min(1.5, w / h), y = h / 2 + Math.sin(a) * R;
      g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(11, 0); g.lineTo(-5, 6); g.lineTo(-2, 0); g.lineTo(-5, -6); g.closePath(); g.fill(); g.restore();
      if (far) write(`${name ? name + ' ' : ''}${Math.round(dd)} m`, x - Math.cos(a) * 24, y - Math.sin(a) * 18 + 5, c, 13);
    };
    if (this.why) { // what drew them, never where they are
      const [x, y] = scr(this.why.x, 0.2, this.why.z), c = `rgba(226,214,184,${Math.min(1, this.why.t) * 0.75})`;
      if (!onScreen(x, y)) point(this.why, c, '', false);
      else { g.strokeStyle = c; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, 12 + Math.sin(this.why.t * 7) * 2, 0, 6.29); g.stroke(); g.beginPath(); g.arc(x, y, 3, 0, 6.29); g.stroke(); }
    }
    for (const q of sim.players.values()) {
      if (q === p || !q.alive) continue; const c = TEAM[q.id]?.ink ?? '#fff', [x, y] = scr(q.x, (q.down > 0 ? 0.6 : 1.9) + q.air * 1.5 + q.high, q.z);
      if (!onScreen(x, y)) { if (q !== eye) point(q, q.down > 0 && sim.time % 1 < 0.5 ? '#ff5a44' : c, q.name); continue; }
      write(q.name, x, y - 12, c); if (q.down > 0) write(q.helped ? 'Being helped' : `Down: ${Math.ceil(q.down)}`, x, y - 28, '#ff6a52');
    }
    for (const m of this.marks) {
      m.t -= dt; const c = TEAM[m.p]?.ink ?? '#fff', [x, y] = scr(m.x, 0.1, m.z); if (!onScreen(x, y)) { point(m, c, m.kind === 'danger' ? '!' : ''); continue; }
      const k = m.t % 1.2 / 1.2; g.globalAlpha = Math.min(1, m.t); g.strokeStyle = m.kind === 'danger' ? '#ff5a44' : c; g.lineWidth = 2.5; g.beginPath(); g.ellipse(x, y, 9 + (1 - k) * 16, (9 + (1 - k) * 16) * 0.87, 0, 0, 6.29); g.stroke();
      g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6, y - 13); g.lineTo(x + 6, y - 13); g.closePath(); g.fill();
      write(`${m.kind === 'danger' ? 'Danger' : m.kind === 'loot' ? 'Loot' : 'Here'}, ${Math.round(apart(m.x, m.z, eye.x, eye.z))} m`, x, y - 20, m.kind === 'danger' ? '#ff8a74' : c, 13); g.globalAlpha = 1;
    }
    this.marks = this.marks.filter(m => m.t > 0);
    if (out.length && !call && !sim.over && sim.radios.length) point(sim.radios.reduce((a, b) => apart(b.x, b.z, eye.x, eye.z) < apart(a.x, a.z, eye.x, eye.z) ? b : a), '#ffffff', 'Radio');
    if (call?.alone) point(sim.radios[call.r], '#ffffff', 'Radio');
    if (!playing || !p.alive || p.down > 0 || p.air > 0) return;
    const [cx, cy] = own(p.x, 1, p.z);
    for (const k of this.hits) { k.t -= dt * 1.3; const a = Math.atan2(Math.cos(k.a) * 0.87, Math.sin(k.a)); g.strokeStyle = `rgba(200,50,35,${Math.max(0, k.t)})`; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, 92, a - 0.4, a + 0.4); g.stroke(); }
    this.hits = this.hits.filter(k => k.t > 0);

    if (sim.dropMark && !sim.containers.some(c => c.kind === 'airdrop' && c.searched && c.x === sim.dropMark!.x)) point(sim.dropMark, '#ff8a5a');
    if (document.body.classList.contains('mouse') || (p.car >= 0 && p.seat === 0 && p.ads < 0.05)) return;

    // Crosshair: the ring is the real shot cone at that range; the dot is where the barrel points now.
    const back = stock(gunOf(p)), fx = p.muzzle.x - Math.sin(p.yaw) * back, fz = p.muzzle.z - Math.cos(p.yaw) * back, dist = Math.max(0.3, Math.hypot(p.last.ax - fx, p.last.az - fz)), sp = d.pellets > 1 ? d.spread + p.spread * 0.4 : p.spread;
    const gy = p.muzzle.y, ax = fx + Math.sin(p.gunYaw) * dist, az = fz + Math.cos(p.gunYaw) * dist, ay = gy + Math.tan(p.gunPitch) * dist;
    const [bx, by] = own(ax, ay, az), [ex, ey] = own(ax + Math.cos(p.gunYaw) * sp * dist, ay, az - Math.sin(p.gunYaw) * sp * dist);
    const r = Math.max(5, Math.hypot(ex - bx, ey - by)), ok = p.blocked < 0.5 && p.ready > 0.85 && !p.reload && !p.action && p.swap <= 0;
    if (!document.body.classList.contains('scoped')) { // the scope has its own reticle
      g.strokeStyle = ok ? 'rgba(235,230,214,.85)' : 'rgba(235,230,214,.28)'; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(mouse.x, mouse.y, r, i * Math.PI / 2 + 0.3, i * Math.PI / 2 + Math.PI / 2 - 0.3); g.stroke(); }
      g.fillStyle = ok ? '#f0b35a' : 'rgba(240,179,90,.35)'; g.beginPath(); g.arc(bx, by, 2.4, 0, 6.29); g.fill();
    }
    if (p.blocked >= 0.5) { g.strokeStyle = '#c8402f'; g.lineWidth = 2; g.beginPath(); g.moveTo(mouse.x - 6, mouse.y - 6); g.lineTo(mouse.x + 6, mouse.y + 6); g.moveTo(mouse.x + 6, mouse.y - 6); g.lineTo(mouse.x - 6, mouse.y + 6); g.stroke(); }
    if ((this.marker -= dt) > 0) { g.strokeStyle = `rgba(214,70,50,${this.marker / 0.22})`; g.lineWidth = 2; for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; g.beginPath(); g.moveTo(mouse.x + Math.cos(a) * (r + 4), mouse.y + Math.sin(a) * (r + 4)); g.lineTo(mouse.x + Math.cos(a) * (r + 11), mouse.y + Math.sin(a) * (r + 11)); g.stroke(); } }
  }
}
