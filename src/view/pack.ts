// What the inventory shows: worn gear, the pack in sections or what you can build, and a window for the box you are searching.
// Only builds the page as text; panels.ts puts it on screen and turns clicks into commands.
import { TIERS } from '../sim/config.ts';
import { CAR, JOBS, type Car, type CarJob } from '../sim/cars.ts';
import { benchAt, GROUPS_OF, isPlaceable, RECIPES, recipesFor, type BuildGroup, type Recipe } from '../sim/builds.ts';
import { holds, isStore, KITS, missing, storesAt, tierAt, type Kit } from '../sim/base.ts';
import { weapon } from '../sim/config.ts';
import { CONTAINERS, countOf, hasAtt, ITEMS, itemKg, itemName, magCap, MELEE, PACKS, VESTS, weightOf, type Gun, type Item, type ItemId } from '../sim/items.ts';
import { usesLeft } from '../sim/injuries.ts';
import { capacityOf, type Player } from '../sim/player.ts';
import type { Container, Sim } from '../sim/sim.ts';
import { canJam, nextRound } from '../sim/upkeep.ts';
import { icon, svg } from './icons.ts';

export type Section = 'med' | 'ammo' | 'att' | 'throw' | 'build' | 'mat' | 'gear';
export const SECTIONS: [Section, string, ItemId][] = [['med', 'Medical', 'medkit'], ['ammo', 'Ammo', 'pistolMag'], ['att', 'Attachments', 'reddot'], ['throw', 'Throwables', 'frag'], ['build', 'Building', 'sandbag'], ['mat', 'Materials', 'nails'], ['gear', 'Guns and gear', 'vest1']];
export const sectionOf = (id: ItemId): Section => {
  const k = ITEMS[id].kind; if (id === 'frag' || id === 'bottle' || id === 'molotov') return 'throw'; if (id === 'plank' || id === 'plate') return 'mat';
  return k === 'gun' || k === 'gear' || MELEE[id] ? 'gear' : k === 'tool' ? 'mat' : k;
};
/** One line on what each thing is for. */
export const NOTE: Record<ItemId, string> = {
  bandage: 'Stops bleeding and closes light wounds.', medkit: 'Heals you and sets a broken bone.', splint: 'Sets a broken arm or leg.', pills: 'Dulls the pain for a while.',
  pistolMag: 'For the Grach.', smgMag: 'For the Vityaz and the Saiga-9.', rifleMag: 'For the AK-74M, AKS-74U, AK-12 and RPK-74.', akMag: 'For the AKM and the Saiga carbine.', lmgBox: 'For the PKM.', pistolMagX: 'For the Grach. Loaded before ordinary ones.', smgMagX: 'For the Vityaz and the Saiga-9. Loaded before ordinary ones.', rifleMagX: 'For the AK-74M, AKS-74U, AK-12 and RPK-74. Loaded before ordinary ones.', akMagX: 'For the AKM and the Saiga carbine. Loaded before ordinary ones.',
  shells: 'For every shotgun.', r308: 'For the Hunting Rifle, both Mosins, the SVT-40 and the SVD.', r357: 'For the revolver.',
  suppressor: 'Far quieter, but it burns out and dirties the gun faster.', reddot: 'Quicker, steadier aim.', foregrip: 'Less recoil and sway.', gunlight: 'A light on the gun.',
  molotov: 'Sets the ground and anything wooden alight. Throw with G.',
  frag: 'Loud, and hurts everyone near it. Throw with G.', bottle: 'Breaks loudly and draws them to it. Throw with G or U.',
  benchkit: 'Put it in a house to make that your base.', sandbag: 'Cover to shoot over.', wire: 'Slows them to a crawl.', spikes: 'Tears up legs, wears out.', cans: 'Rattles when they cross it.', generator: 'Runs 4 floodlights. Loud, needs fuel.', flood: 'Lights up the ground, needs power. Reaches further from a roof.', rope: 'Tie it at an upstairs window or a ledge to climb down, and back up.',
  closet: 'Put it down in your base: holds a lot of anything.', shelving: 'Room for materials.', gunrack: 'Keeps long guns, and the loadouts you save.', ammochest: 'Keeps ammo and things to throw.', medchest: 'Keeps medicine where the stretcher can use it.',
  barrier: 'Longer and tougher than sandbags.', hesco: 'Takes a brute a long while.', toolwall: 'Near the bench it makes this a workshop.', machines: 'With a tool wall: the best there is to build.', stretcher: 'Hold E at it to operate: sets every injury right.', hammock: 'Somewhere to sleep.', bed: 'Better sleep than a hammock.', heater: 'Warm and dry: you sleep better.', lamp: 'Light indoors, needs power.', radioset: 'Hear the forecast at home.', muffler: 'Beside a generator: far quieter.',
  plank: 'For boarding up and building.', nails: 'For boarding up and building.', scrap: 'For plates, traps and lights.', cloth: 'For bandages, splints and cleaning guns.', plate: 'Bolts over planks, far stronger.', fuel: 'Runs a generator, and fills molotovs.',
  keys: 'Opens locked flats quietly, unless somebody changed the lock.',
  flatkey: 'Opens that one door, quietly.',
  valMag: 'For the VSS.',
  surgkit: 'Does all a medkit does, faster and to full health, three times over.', antibiotics: 'Heals you slowly for four minutes.', morphine: 'Eight minutes with next to no pain. Far stronger than pills.',
  battery: 'Gets a car going again.', tire: 'Fits any car. Heavy.',
  knife: 'Kills quietly from behind.', bat: 'Rocks them back.', machete: 'A heavy blade.', axe: 'The hardest hit, and the most tiring.',
  vest1: 'Light armour.', vest2: 'Heavy armour.', pack1: 'Carries 15 kg.', pack2: 'Carries 22 kg.', pack3: 'Carries 32 kg.', gun: 'A gun.',
};
const ORDER = Object.keys(ITEMS) as ItemId[];
const sorted = (l: Item[]) => [...l].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id) || (b.rounds ?? 0) - (a.rounds ?? 0) || a.uid - b.uid);
const kgs = (n: number) => `${n.toFixed(1)} kg`;
/** How good a gun is and what it is for. */
const about = (g: Gun) => `${TIERS[g.def.tier]}: ${g.def.job.toLowerCase()}.`;
const loaded = (g: Gun) => g.mag === null ? 'No magazine' : g.def.cyl ? `${g.mag + +g.chamber} loaded` : `${g.mag}+${+g.chamber} loaded`;
const dirty = (g: Gun) => g.dirt < 1 ? '' : `<span${g.dirt >= 50 ? ' class="bad"' : ''}>${Math.round(g.dirt)}% dirty</span>`;
const detail = (i: Item) => i.id === 'surgkit' ? `${usesLeft(i)} uses` : i.id === 'suppressor' ? `${Math.ceil(i.dura!)}%` : i.gun ? loaded(i.gun) : VESTS[i.id] ? `${Math.round(i.dura! / VESTS[i.id]!.dura * 100)}%` : i.n > 1 ? `×${i.n}` : '';

/** act: what a click does, 'mine' for your own things and 'take' for a box's. */
function groups(list: Item[], act: 'mine' | 'take', only: Section | 'all', extra = '') {
  const out = SECTIONS.filter(([s]) => only === 'all' || only === s).map(([s, name]) => {
    const l = sorted(list).filter(i => sectionOf(i.id) === s); if (!l.length) return '';
    const mags = [...new Set(l.filter(i => ITEMS[i.id].mag).map(i => i.id))].map(id => {
      const q = l.filter(i => i.id === id), c = magCap(id), same = (i: Item) => q.filter(o => o.rounds === i.rounds).length; // four or more alike share a chip
      return `<div class="mags${ITEMS[id].big ? ' up' : ''}">${icon(q[0])}<span>${ITEMS[id].name}${q.length > 1 ? id === 'lmgBox' ? 'es' : 's' : ''}</span>${q.filter((i, k) => k === 0 || q[k - 1].rounds !== i.rounds || same(i) < 4).map(i => `<button class="m${same(i) < 4 ? '' : ' many'}" data-act="${act}" data-uid="${i.uid}" data-id="${id}"><i style="height:${i.rounds! / c * 100}%"></i><b>${i.rounds}${same(i) < 4 ? '' : ` ×${same(i)}`}</b></button>`).join('')}</div>`;
    }).join('');
    const rows = l.filter(i => !ITEMS[i.id].mag).map(i => `<button class="r" data-act="${act}" data-uid="${i.uid}" data-id="${i.id}">${icon(i)}<span>${itemName(i)}${i.gun?.att.length ? ` +${i.gun.att.length}` : ''}</span><em>${detail(i)}</em></button>`).join('');
    return `<div class="group"><h3>${name}${s === 'ammo' ? extra : ''}<small>${kgs(weightOf(l))}</small></h3><div class="grid">${mags}${rows}</div></div>`;
  }).join('');
  return out || `<p class="none">${only === 'all' ? 'Empty' : 'Nothing here'}</p>`;
}
const card = (act: string, slot: number, ic: string, name: string, key: string, sub: string, chips = '', on = false) =>
  `<div class="card${on ? ' cur' : ''}" data-act="${act}" data-slot="${slot}"><header>${ic}<b>${name}</b>${key ? `<kbd>${key}</kbd>` : ''}</header><div class="sub">${sub}</div>${chips ? `<div class="chips">${chips}</div>` : ''}</div>`;
const blank = (name: string, key: string) => `<div class="card blank"><header><b>${name}</b>${key ? `<kbd>${key}</kbd>` : ''}</header></div>`;

function gear(p: Player) {
  const parts = p.inv.filter(i => ITEMS[i.id].kind === 'att');
  const guns = p.guns.map((g, s) => {
    if (!g) return blank(s === 2 ? 'No sidearm' : 'No long gun', String(s + 1));
    const on = g.att.map(a => `<button data-act="part" data-slot="${s}" data-id="${a}">${ITEMS[a].name.replace(' sight', '')}${a === 'suppressor' ? ` ${Math.ceil(g.can)}%` : ''}</button>`);
    const off = g.def.rails.filter(a => !hasAtt(g, a)).flatMap(a => { const i = parts.filter(q => q.id === a).sort((x, y) => (y.dura ?? 0) - (x.dura ?? 0))[0]; return i ? `<button class="add" data-act="fit" data-slot="${s}" data-uid="${i.uid}" data-id="${a}">+ ${ITEMS[a].name.replace(' sight', '')}</button>` : []; });
    const clean = canJam(g) && g.dirt >= 1 ? [`<button class="add${g.dirt >= 50 ? ' bad' : ''}" data-act="clean" data-slot="${s}">Clean gun</button>`] : [];
    return card('gun', s, icon({ uid: 0, id: 'gun', n: 1, gun: g }), g.def.name, String(s + 1), `${loaded(g)} ${dirty(g)}`, [...on, ...off, ...clean].join(''), s === p.cur);
  }).join('');
  const m = p.melee, v = p.vest, k = p.pack;
  return guns + (m ? card('melee', -1, icon(m), ITEMS[m.id].name, 'V', `${MELEE[m.id]!.dmg} damage`) : blank('No melee weapon', 'V'))
    + (v ? card('vest', -1, icon(v), ITEMS[v.id].name, '', detail(v)) : blank('No armour', ''))
    + (k ? card('pack', -1, icon(k), ITEMS[k.id].name, '', p.mule ? 'No limit' : `${PACKS[k.id]} kg`) : blank('No backpack', ''));
}
/** How good the workshop is here. Standing at a bench counts as one, whatever else. */
const workshop = (sim: Sim, p: Player) => Math.max(tierAt(sim, p.x, p.z), benchAt(sim, p) ? 1 : 0);
/** What a recipe is waiting for, or null. */
const needs = (r: Recipe, tier: number, bench: boolean) => !r.bench ? null : !bench ? 'Needs a workbench' : tier >= (r.tier ?? 1) ? null : r.tier === 2 ? 'Needs a tool wall' : tier < 2 ? 'Needs a tool wall and a machine shop' : 'Needs a machine shop';
const NEXT = ['Stand at your workbench, or make a workbench kit and put it down indoors', 'Next: a tool wall near the bench', 'Next: a machine shop near the bench', 'Everything can be made here'];
const costs = (r: Recipe, have: (id: ItemId) => number) => (Object.entries(r.cost) as [ItemId, number][]).map(([id, n]) => `<u class="${have(id) < n ? 'no' : ''}">${n} ${id === 'plank' ? n > 1 ? 'planks' : 'plank' : ITEMS[id].name.toLowerCase().replace(' metal', '')}</u>`).join('');
/** The build menu: where the workshop stands, a tab for each group, and the list. */
function recipes(sim: Sim, p: Player, group: BuildGroup | 'all') {
  const bench = benchAt(sim, p), tier = workshop(sim, p), boxes = bench ? [...new Set([bench, ...storesAt(sim, p)])] : [];
  const have = (id: ItemId) => boxes.reduce((n, c) => n + countOf(c.items, id), countOf(p.inv, id));
  const row = (r: Recipe) => { const no = needs(r, tier, !!bench), own = have(r.id); return `<button class="r make${no ? ' locked' : ''}" data-act="${no ? 'locked' : 'craft'}" data-id="${r.id}">${icon({ uid: 0, id: r.id, n: 1 })}<span>${ITEMS[r.id].name}${r.n > 1 ? ` ×${r.n}` : ''}</span><small>${own ? `have ${own}` : ''}</small><em>${no ? `<b>${no}</b>` : ''}${costs(r, have)}</em></button>`; };
  const tabs = ([['all', 'All'], ...GROUPS_OF] as [string, string][]).map(([id, name]) => `<button data-act="group" data-id="${id}" class="${group === id ? 'on' : ''}">${name}</button>`).join('');
  const list = GROUPS_OF.filter(([g]) => group === 'all' || g === group).map(([g, name]) => `<h3>${name}</h3><div class="grid makes">${recipesFor(sim).filter(r => r.group === g).map(row).join('')}</div>`).join('');
  return { head: `<p class="shop"><b>${tier ? `Workshop level ${tier} of 3` : 'No workbench'}</b>${NEXT[tier]}</p><div class="tabs groups">${tabs}</div>`, list: `${list}<p class="none">${bench ? 'Uses what you carry, then what is stored at your base.' : 'Away from a workbench only your pack counts.'}</p>` };
}
export interface PackView { tab: Section | 'all'; /** Showing what you can build instead of what you carry. */ make: boolean; group?: BuildGroup | 'all' }
export function packPage(sim: Sim, p: Player, v: PackView) {
  const kg = weightOf(p.inv), cap = capacityOf(p), tab = v.make ? '' : v.tab, make = v.make ? recipes(sim, p, v.group ?? 'all') : null;
  const tabs = `<button data-act="tab" data-id="all" class="${tab === 'all' ? 'on' : ''}">All</button>` + SECTIONS.map(([s, name, ic]) => `<button data-act="tab" data-id="${s}" title="${name}" class="${tab === s ? 'on' : ''}">${svg(ic)}</button>`).join('') + `<button data-act="make" class="end${v.make ? ' on' : ''}">Build</button>`;
  return `<section class="worn">${gear(p)}</section><section class="mine"><div class="head"><h2>Your pack</h2><div class="kg"><b>${kg.toFixed(1)}</b>${p.mule ? '' : ` / ${cap}`} kg<i><u style="width:${Math.min(100, kg / cap * 100)}%${kg > cap ? ';background:var(--red)' : ''}"></u></i></div></div><div class="tabs">${tabs}</div>${make?.head ?? ''}<div class="scroll">${make ? make.list : groups(p.inv, 'mine', v.tab, nextRound(p.inv) ? '<button class="quiet" data-act="repack">Repack half-empty (L)</button>' : '')}</div></section>`;
}
const WHEEL = ['Front left', 'Front right', 'Rear left', 'Rear right'];
/** The state of a car, with a button for everything that can be done about it. A button that can't be used says why. */
function carPage(sim: Sim, p: Player, c: Car) {
  const G = sim.garage, busy = p.action?.kind === 'car' ? p.action : null, word = (v: number) => v >= 75 ? 'Good' : v >= 40 ? 'Worn' : v >= CAR.runs ? 'Bad' : 'Dead', tone = (v: number) => v >= 60 ? '' : v >= 25 ? 'warn' : 'bad';
  const btn = (job: CarJob, text: string, n = 0, needs = '') => { const no = busy ? 'Busy' : G.no(p, c, job, n); return `<button data-act="car" data-job="${job}" data-n="${n}"${no ? ' disabled' : ''} title="${no ?? ''}">${text}${needs ? `<small>${needs}</small>` : ''}</button>`; };
  const row = (name: string, state: string, cls: string, buttons = '') => `<div class="cr"><b>${name}</b><em class="${cls}">${state}</em><span>${buttons}</span></div>`, fuel = G.fuel(c), fault = G.fault(c);
  const rows = [
    row('Engine', c.dead ? 'Beyond repair' : `${word(c.engine)}, ${Math.round(c.engine)}%`, tone(c.engine), c.dead || c.engine >= 100 ? '' : btn('engine', 'Repair', 0, `${JOBS.engine.cost!.scrap} scrap`)),
    row('Battery', c.battery ? 'Fitted' : 'Missing', c.battery ? '' : 'bad', c.battery ? btn('unbattery', 'Take out') : c.dead ? '' : btn('battery', 'Fit battery')),
    row('Fuel', fuel > 0 && fuel < 0.1 ? 'Fumes' : `${fuel.toFixed(1)} of ${CAR.tank} cans`, fuel <= 0 ? 'bad' : fuel < 0.7 ? 'warn' : '', (fuel >= 0.95 ? btn('siphon', 'Siphon') : '') + (c.dead ? '' : btn('fill', 'Add can'))),
    row('Body', `${Math.round(c.hull)}%${c.glass > 0 ? '' : ', no glass'}`, tone(c.hull), c.dead ? c.bare ? '' : btn('strip', 'Strip for scrap') : c.plates < CAR.plates ? btn('plate', `Weld plate ${c.plates + 1} of ${CAR.plates}`, 0, '+ 1 scrap') : 'Fully plated'),
    `<div class="tires">${WHEEL.map((w, i) => { const t = c.tires[i]; return `<div><b>${w}</b><em class="${t === 2 ? '' : t ? 'warn' : 'bad'}">${t === 2 ? 'Good' : t ? 'Flat' : 'Missing'}</em>${t === 2 ? btn('untire', 'Take', i) : c.dead ? '' : btn('tire', 'Fit', i)}</div>`; }).join('')}</div>`,
  ];
  return `<h2>Car</h2><p class="cs ${fault ? c.dead ? 'bad' : 'warn' : 'ok'}">${busy ? JOBS[busy.note as CarJob]?.doing ?? '' : fault ? c.dead ? 'Will never run again, but it has parts' : fault : 'Ready to drive. Close this and tap E to get in'}</p><i class="cb"><u></u></i><div class="car">${rows.join('')}</div>`;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const heft = (c: Container) => { const max = holds(c), used = weightOf(c.items); return max === Infinity ? '' : `<div class="kg held"><b>${used.toFixed(1)}</b> / ${max} kg<i><u style="width:${Math.min(100, used / max * 100)}%${used > max - 0.05 ? ';background:var(--red)' : ''}"></u></i></div>`; };
/** What a saved loadout holds, in a line or two. */
const contents = (k: Kit) => [...k.guns.flatMap(g => g ? `<b>${weapon(g.id).name}${g.att.length ? ` +${g.att.length}` : ''}</b>` : []), ...[k.melee, k.vest, k.pack].flatMap(id => id ? ITEMS[id].name : []), ...k.items.map(([id, n]) => `${n}× ${ITEMS[id].name}`)].join(' · ') || 'Nothing at all';
/** The three loadouts, at a gun rack. One click wears one. */
function loadouts(sim: Sim, p: Player) {
  const btn = (op: string, n: number, text: string) => `<button data-act="kit" data-op="${op}" data-slot="${n}">${text}</button>`;
  return Array.from({ length: KITS }, (_, n) => {
    const k = p.kits[n]; if (!k) return `<div class="kit blank"><header><b>Loadout ${n + 1}</b>${btn('save', n, 'Save')}</header><p>Empty. Save keeps what you carry now.</p></div>`;
    const gone = missing(sim, p, k);
    return `<div class="kit"><header><b>${esc(k.name || `Loadout ${n + 1}`)}</b>${btn('wear', n, 'Wear')}${btn('save', n, 'Save')}${btn('clear', n, 'Clear')}</header><p>${contents(k)}</p>${gone.length ? `<p class="warn">Missing: ${esc(gone.join(', '))}</p>` : ''}</div>`;
  }).join('');
}
/** The window beside whatever you are searching, or nothing. */
export function lootPage(sim: Sim, p: Player) {
  const box = p.open >= 0 ? sim.containers[p.open] : null; if (!box) return '';
  const car = sim.garage.carOf(box.id); if (car) return `<div class="two"><div>${carPage(sim, p, car)}</div><div class="boot"><h2>Trunk</h2>${heft(box)}<div class="scroll">${box.items.length ? groups(box.items, 'take', 'all') : '<p class="none">Empty</p>'}</div>${box.items.length ? '<button class="go" data-act="all">Take everything</button>' : ''}</div></div>`;
  const home = box.kind === 'bench' || isStore(box.kind) && storesAt(sim, p).includes(box);
  const held = `<h2>${CONTAINERS[box.kind].name}</h2>${heft(box)}<div class="scroll">${groups(box.items, 'take', 'all')}</div>${box.items.length ? '<button class="go" data-act="all">Take everything</button>' : ''}${home ? '<button class="go put" data-act="stash">Put everything away</button>' : ''}`;
  return box.kind === 'gunrack' ? `<div class="two racks"><div class="boot"><h2>Loadouts</h2><div class="scroll">${loadouts(sim, p)}</div></div><div class="boot">${held}</div></div>` : held;
}

/** What the mouse is over: the data on the button. */
export interface Over { act?: string; uid?: string; slot?: string; id?: string; op?: string }
/** The line along the bottom: what it is, and what each click does. */
export function packInfo(sim: Sim, p: Player, o: Over | null) {
  const box = p.open >= 0 ? sim.containers[p.open] : null, line = (ic: string, name: string, note: string, keys: [string, string][]) => `${ic}<p><b>${name}</b>${note}</p>${keys.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}`;
  const idle = '<p>Point at anything to see what it does.</p><span><kbd>Tab</kbd>Close</span>'; if (!o?.act) return idle;
  const id = o.id as ItemId, g = p.guns[Number(o.slot)], put = box ? `Put in ${CONTAINERS[box.kind].name.toLowerCase()}` : '';
  switch (o.act) {
    case 'mine': case 'take': {
      const i = (o.act === 'mine' ? p.inv : box?.items ?? []).find(q => q.uid === Number(o.uid)); if (!i) return idle;
      const s = sectionOf(i.id), use = s === 'med' ? 'Use' : s === 'att' ? 'Fit to a gun' : s === 'gear' ? i.gun ? 'Equip' : MELEE[i.id] ? 'Swap to it' : 'Wear' : isPlaceable(i.id) ? 'Place' : '';
      const note = i.tag ? `The tag says “${i.tag}”. ${NOTE[i.id]}` : i.gun ? `${about(i.gun)} ${loaded(i.gun)} ${dirty(i.gun)}` : i.rounds !== undefined ? `${i.rounds} of ${magCap(i.id)} rounds. ${NOTE[i.id]}` : MELEE[i.id] ? `${MELEE[i.id]!.dmg} damage. ${NOTE[i.id]}` : VESTS[i.id] ? `Blocks ${Math.round(VESTS[i.id]!.block * 100)}%, ${detail(i)} left.` : NOTE[i.id];
      const keys: [string, string][] = o.act === 'take' ? [['Click', 'Take']] : [...(put ? [['Click', put]] : use ? [['Click', use]] : []) as [string, string][], ...(put && use && use !== 'Place' ? [['Shift', use]] : []) as [string, string][], ['Right click', 'Drop']];
      return line(icon(i), itemName(i), `${note} ${kgs(itemKg(i))}.`, keys);
    }
    case 'gun': return g ? line(icon({ uid: 0, id: 'gun', n: 1, gun: g }), g.def.name, `${about(g)} ${loaded(g)} ${dirty(g)}`, [['Click', put || 'Put in pack'], ['Right click', 'Drop']]) : idle;
    case 'part': return line(svg(id), ITEMS[id].name, NOTE[id], [['Click', 'Take off']]);
    case 'fit': return g ? line(svg(id), ITEMS[id].name, NOTE[id], [['Click', `Fit to the ${g.def.name}`]]) : idle;
    case 'clean': return g ? line(svg('cloth'), `Clean the ${g.def.name}`, `Takes 1 cloth and a few seconds standing still. You have ${countOf(p.inv, 'cloth')}.`, [['Click', 'Clean']]) : idle;
    case 'melee': case 'vest': case 'pack': { const i = p[o.act]; return i ? line(icon(i), ITEMS[i.id].name, `${NOTE[i.id]}${VESTS[i.id] ? ` Blocks ${Math.round(VESTS[i.id]!.block * 100)}%, ${detail(i)} left.` : ''}`, [['Click', 'Take off']]) : idle; }
    case 'craft': { const r = RECIPES.find(q => q.id === id); return r ? line(svg(id), ITEMS[id].name, `${r.note}.`, [['Click', r.n > 1 ? `Make ${r.n}` : 'Make one']]) : idle; }
    case 'locked': { const r = RECIPES.find(q => q.id === id); return r ? line(svg(id), ITEMS[id].name, `${r.note}. ${needs(r, workshop(sim, p), !!benchAt(sim, p)) ?? ''}.`, []) : idle; }
    case 'group': return line(svg('benchkit'), GROUPS_OF.find(g => g[0] === o.id)?.[1] ?? 'Everything', 'What there is to make.', []);
    case 'stash': return line(svg('closet'), 'Put everything away', 'What you are not wearing or keeping for your loadout, each to the store that suits it.', [['Click', 'Put away']]);
    case 'kit': return o.op === 'wear' ? line(svg('gunrack'), 'Wear this loadout', 'Puts away what is not in it and takes what is from the base.', [['Click', 'Wear']]) : o.op === 'save' ? line(svg('gunrack'), 'Save', 'Keeps what you carry now as this loadout.', [['Click', 'Save']]) : line(svg('gunrack'), 'Clear', 'Forgets this loadout. Nothing is moved.', [['Click', 'Clear']]);
    case 'repack': return line(svg('pistolMag'), 'Repack magazines', 'Fills your fullest magazines from the emptiest, one round at a time.', [['Click', 'Start']]);
    case 'make': return line(svg('benchkit'), 'Build', 'What you can make here.', []);
    case 'all': return line(svg('pack1'), 'Take everything', 'Lightest first, until your pack is full.', []);
    case 'tab': return id as string === 'all' ? idle : line(svg(SECTIONS.find(s => s[0] === o.id)![2]), SECTIONS.find(s => s[0] === o.id)![1], 'Show only this section.', []);
  }
  return idle;
}
