// The tutorial, as data. n() says how far you have got, read from the player's real state and the tick's events.
import { makeItem, makeGun, countOf, type ItemId } from './items.ts';
import type { Signal } from './practice.ts';
import { FENCE, FIRING, SHED } from './practice-yard.ts';
import type { Player, PlayerInput } from './player.ts';
import type { SimEvent } from './sim.ts';
import { JAM, nextRound } from './upkeep.ts';

export interface Dummy { x: number; z: number; yaw: number }
export interface Now {
  p: Player; i: PlayerInput; events: SimEvent[];
  /** Scratch for this lesson, emptied when it starts. */ s: Record<string, number>;
  /** Signals from the screen since it started. */ got: Set<Signal>;
  /** Hits landed this tick: shouldered ones, and head shots. */ hits: number; aimed: number; heads: number;
  boards: number; builds: number; searched: boolean;
  /** The dead put down for this lesson: any of them alight, or burnt up. */ burning: boolean;
}
export interface Lesson {
  id: string; title: string; text: string; of?: number;
  goal?: (s: Record<string, number>) => { x: number; z: number };
  /** Changes to the standard kit. */ setup?: (p: Player) => void;
  /** Extra targets for this lesson. */ dummies?: Dummy[];
  /** Dead ones already lying about. */ bodies?: { x: number; z: number }[];
  /** Things that get topped up when they run out. */ need?: [ItemId, number][];
  n: (t: Now) => number;
}

const moved = (p: Player) => Math.hypot(p.x - p.px, p.z - p.pz);
const add = (t: Now, k: string, v: number) => t.s[k] = (t.s[k] ?? 0) + v;
const mine = (t: Now, id: string) => t.events.some(e => e.t === 'sound' && e.id === id && e.p === t.p.id);
const at = (x: number, z: number) => () => ({ x, z });
const line = at(12, FIRING);
const give = (p: Player, ...l: [ItemId, number?][]) => { for (const [id, n] of l) p.inv.push(makeItem(id, n ?? 1)); };
const bits = (v: number) => (v & 1) + (v >> 1 & 1);

/** Reload lessons: a part-used magazine, and back to one if it was done the other way. */
const partUsed = (p: Player) => { p.guns[0]!.mag = 12; };
const reload = (t: Now, fast: boolean) => {
  const p = t.p, g = p.guns[0]; if (!g || p.cur !== 0) return 0;
  if (t.events.some(e => e.t === 'msg' && e.text === 'Speed reload')) t.s.fast = 1;
  if (p.reload) { t.s.going = 1; return 0; }
  if (t.s.going && g.mag! > 12 && !!t.s.fast === fast) return 1;
  if (g.mag! > 12) g.mag = 12;
  t.s.going = t.s.fast = 0; return 0;
};

export const CHAPTERS: { name: string; lessons: Lesson[] }[] = [
  { name: 'Moving', lessons: [
    { id: 'walk', title: 'Walk', text: 'Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>, and look with the mouse. Walk over to the marker.', goal: at(-3, 15),
      n: t => +(moved(t.p) > 0 && Math.hypot(t.p.x + 3, t.p.z - 15) < 1.5) },
    { id: 'sprint', title: 'Sprint', text: 'Hold <kbd>Shift</kbd> while you run the way you are looking. It tires you, so let it come back now and then.', of: 8,
      n: t => Math.floor(add(t, 'm', t.i.sprint && t.p.speed > 3.5 ? moved(t.p) : 0)) },
    { id: 'low', title: 'Get low', text: 'Press <kbd>C</kbd> to crouch and move a little. Then <kbd>Z</kbd> to lie flat and crawl. Press again to get up.', of: 2,
      n: t => { if (t.p.crouch > 0.9 && t.p.prone < 0.1 && add(t, 'c', moved(t.p)) > 1.5) t.s.a = 1; if (t.p.prone > 0.9 && add(t, 'p', moved(t.p)) > 0.8) t.s.b = 1; return (t.s.a ?? 0) + (t.s.b ?? 0); } },
    { id: 'slow', title: 'Slow walk', text: '<kbd>X</kbd> switches a careful, quiet walk on and off. Take a few soft steps.', of: 3,
      n: t => Math.floor(add(t, 'm', t.i.slow && t.p.speed > 0.3 && t.p.speed < 1.5 ? moved(t.p) : 0)) },
    { id: 'lean', title: 'Lean', text: 'Hold <kbd>Alt</kbd> and press <kbd>A</kbd>, then <kbd>D</kbd>, to lean out each way. Your feet stay put.', of: 2,
      n: t => bits(t.s.v = (t.s.v ?? 0) | (t.p.lean < -0.25 ? 1 : 0) | (t.p.lean > 0.25 ? 2 : 0)) },
    { id: 'vault', title: 'Vault', text: 'Face the low fence and press <kbd>Space</kbd>. Then do the same at the open window of the shed.', of: 2,
      goal: s => s.a ? { x: -17.25, z: SHED.z1 + 0.6 } : { x: -21, z: FENCE.z + 1 },
      n: t => { const c = t.p.climb; if (c && mine(t, 'vault')) { const z = (c.z0 + c.z1) / 2; if (Math.abs(z - FENCE.z) < 1) t.s.a = 1; else if (Math.abs(z - SHED.z1) < 1) t.s.b = 1; } return (t.s.a ?? 0) + (t.s.b ?? 0); } },
  ] },
  { name: 'Shooting', lessons: [
    { id: 'shoot', title: 'Aim and fire', text: 'Hold <kbd>RMB</kbd> to shoulder your gun and click <kbd>LMB</kbd> to fire. Land three shots on the targets.', of: 3, goal: line,
      n: t => add(t, 'h', t.aimed) },
    { id: 'head', title: 'Head shots', text: 'Put the cursor on a target’s head and shoot. It is the quickest way to drop one.', goal: line,
      n: t => add(t, 'h', t.heads) },
    { id: 'reload', title: 'Reload', text: 'Press <kbd>R</kbd> once. You keep the part-used magazine for later.', setup: partUsed, n: t => reload(t, false) },
    { id: 'speed', title: 'Speed reload', text: 'Tap <kbd>R</kbd> twice, <kbd>R</kbd><kbd>R</kbd>, to drop the magazine and load faster. Walk over it to pick it back up.', setup: partUsed, n: t => reload(t, true) },
    { id: 'checks', title: 'Know your gun', text: 'Press <kbd>T</kbd> to check how full the magazine is. Press <kbd>B</kbd> to change between single shots and automatic.', of: 2,
      setup: p => { p.known = 0; },
      n: t => { if (t.p.known > 4) t.s.a = 1; if ((t.p.guns[t.p.cur]?.mode ?? 0) > 0) t.s.b = 1; return (t.s.a ?? 0) + (t.s.b ?? 0); } },
    { id: 'switch', title: 'Change weapons', text: 'You carry two long guns and a sidearm. Press <kbd>2</kbd>, then <kbd>3</kbd>, then <kbd>1</kbd>.', of: 3,
      setup: p => { p.guns[1] = makeGun('shotgun'); give(p, ['shells', 24]); },
      n: t => { if (t.s.was !== undefined && t.s.was !== t.p.cur) t.s.v = (t.s.v ?? 0) | 1 << t.p.cur; t.s.was = t.p.cur; const v = t.s.v ?? 0; return bits(v) + (v >> 2 & 1); } },
    { id: 'down', title: 'Aim down', text: 'Click <kbd>MMB</kbd> to aim at the ground, for things lying low or below you. Click it again to stop.', n: t => +t.got.has('low') },
    { id: 'jam', title: 'Clear a jam', text: 'Your rifle has jammed. Press <kbd>R</kbd> to clear it. Cleaning a gun from your pack makes this rarer.',
      setup: p => { p.guns[0]!.jam = JAM.stuck; }, n: t => { const g = t.p.guns[0]; if (!g) return 0; return +(g.jam === JAM.none); } },
    { id: 'scope', title: 'Rifle scope', text: 'With the hunting rifle out, press <kbd>Y</kbd> to look through its scope. <kbd>Wheel</kbd> changes the zoom.', goal: at(24, FIRING),
      setup: p => { p.guns[0] = makeGun('rifle'); give(p, ['r308', 20]); }, n: t => +t.got.has('scope') },
  ] },
  { name: 'Up close and thrown', lessons: [
    { id: 'shove', title: 'Shove or strike', text: 'Step up to the target and press <kbd>V</kbd> to strike with your knife. With empty hands it shoves them back.', goal: at(0, 4),
      dummies: [{ x: 0, z: 2.8, yaw: 0 }], n: t => add(t, 'n', mine(t, 'stab') ? 1 : 0) },
    { id: 'takedown', title: 'Silent takedown', text: 'This one has its back to you. Walk up behind it and press <kbd>V</kbd>. Nothing else will hear.', goal: at(0, -6.8),
      dummies: [{ x: 0, z: -8, yaw: Math.PI }], n: t => add(t, 'n', t.events.some(e => e.t === 'msg' && e.text === 'Silent takedown') ? 1 : 0) },
    { id: 'grenade', title: 'Grenade', text: 'Aim at the group and press <kbd>G</kbd>. It lands near the cursor, so give it some room.', goal: at(-5, -7),
      dummies: [{ x: -5, z: -17, yaw: 0 }, { x: -6.2, z: -18, yaw: 0 }, { x: -3.8, z: -18, yaw: 0 }], need: [['frag', 3]],
      n: t => add(t, 'n', t.events.some(e => e.t === 'explosion') ? 1 : 0) },
    { id: 'bottle', title: 'Lure and choose', text: 'Hold <kbd>G</kbd> to see what you can throw. Press <kbd>U</kbd> to toss a bottle: the dead go to the noise.', of: 2, need: [['bottle', 3], ['frag', 1]],
      n: t => { if (t.got.has('throwwheel')) t.s.a = 1; if (t.events.some(e => e.t === 'break' && e.mat === 'glass')) t.s.b = 1; return (t.s.a ?? 0) + (t.s.b ?? 0); } },
  ] },
  { name: 'The dead', lessons: [
    { id: 'bodies', title: 'Bodies draw more', text: 'Blood and bodies smell, and others come to it. Tap <kbd>E</kbd> at the body to drag it off, and <kbd>E</kbd> again to let go. Then hold <kbd>E</kbd> on it to burn it with a fuel can.', of: 2,
      goal: at(-3, 10), bodies: [{ x: -3, z: 10 }], need: [['fuel', 1]],
      n: t => { if (t.p.haul) t.s.held = 1; else if (t.s.held) t.s.a = 1; if (t.burning) t.s.b = 1; return (t.s.a ?? 0) + (t.s.b ?? 0); } },
  ] },
  { name: 'Hands and healing', lessons: [
    { id: 'search', title: 'Search and carry', text: 'Press <kbd>E</kbd> at the toolbox and wait while you search it. Then <kbd>Tab</kbd> opens your backpack.', of: 2, goal: at(-8, 13),
      n: t => { if (t.searched) t.s.a = 1; if (t.got.has('pack') && t.s.a) t.s.b = 1; return (t.s.a ?? 0) + (t.s.b ?? 0); } },
    { id: 'bandage', title: 'Bandage', text: 'You have a scratch that is bleeding. Press <kbd>H</kbd> and let the bandage go on.',
      setup: p => { p.hp = 75; p.bleed = 0.3; }, need: [['bandage', 2]],
      n: t => { if (t.p.action?.kind === 'bandage') t.s.a = 1; if (t.p.bleed) return 0; if (t.s.a) return 1; t.p.bleed = 0.3; return 0; } },
    { id: 'pills', title: 'Painkillers', text: 'Pain shakes your aim. Press <kbd>K</kbd> to take something for it.',
      setup: p => { p.pain = 1; p.hp = 80; }, need: [['pills', 2]], n: t => +(t.p.numb > 0) },
    { id: 'wheel', title: 'Item wheel', text: 'Hold <kbd>Q</kbd> for medicine and defences. Pick with the mouse or <kbd>Wheel</kbd>, or let go in the middle to close it.',
      setup: p => give(p, ['pills', 2], ['sandbag', 1]), n: t => +t.got.has('wheel') },
    { id: 'repack', title: 'Repack magazines', text: 'You have two half-empty magazines. Press <kbd>L</kbd> and stand still while you fill one from the other.',
      setup: p => { p.inv.push(makeItem('pistolMag', 1, 6), makeItem('pistolMag', 1, 5)); }, n: t => { if (t.p.action?.kind === 'repack') t.s.a = 1; return +(!!t.s.a && !nextRound(t.p.inv)); } },
    { id: 'light', title: 'Flashlight', text: 'Press <kbd>F</kbd> for your flashlight. You need it after dark, but its light brings the dead, and at night they are faster and hit harder.', n: t => +t.p.light },
  ] },
  { name: 'Building', lessons: [
    { id: 'board', title: 'Board up a window', text: 'At the shed’s side window, hold <kbd>E</kbd> to nail up a plank. Put up two.', of: 2, goal: at(SHED.x1 + 0.8, -5.25),
      need: [['plank', 6], ['nails', 8]], n: t => t.boards },
    { id: 'craft', title: 'Make something', text: 'Stand at the workbench in the shed, press <kbd>Tab</kbd> and make a sandbag or a bandage.', goal: at(-21.5, -6.5),
      need: [['cloth', 6]], n: t => add(t, 'n', t.i.cmds?.some(c => c.c === 'craft') && t.events.some(e => e.t === 'sound' && e.id === 'hammer') ? 1 : 0) },
    { id: 'place', title: 'Place a defence', text: 'Press <kbd>N</kbd> to hold a sandbag, turn it with <kbd>R</kbd>, and click to set it down near the shed.', goal: at(-10, -4),
      setup: p => { if (!countOf(p.inv, 'sandbag')) give(p, ['sandbag', 1]); }, need: [['sandbag', 1]], n: t => +(t.builds > 0) },
  ] },
  { name: 'Screens', lessons: [
    { id: 'map', title: 'Map and journal', text: 'Press <kbd>M</kbd> for the map and <kbd>J</kbd> for your journal. In co-op, <kbd>4</kbd> pings a spot for your team.', of: 2,
      n: t => +t.got.has('map') + +t.got.has('journal') },
    { id: 'zoom', title: 'Zoom', text: 'Roll the <kbd>Wheel</kbd> to pull the camera in or out. That is everything; stay and play as long as you like.', n: t => +t.got.has('zoom') },
  ] },
];
