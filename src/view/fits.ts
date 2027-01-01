// The locker's rules without the DOM: what order things are listed in, what the dice rolls, what a look hides, and saved fits.
import { DEFAULT_LOOK, PERSON, PRESETS, PRIMARY, sanitizeLook, SLOTS, TAG_NAME, TAGS, type Look, type Tag } from '../sim/cosmetics.ts';

/** The region the player wants listed first, '' for none. It only orders things and steers the dice; it never removes anything. */
export type First = Tag | '';
export const regionOrder = (first: First): Tag[] => first ? [first, ...TAGS.filter(t => t !== first)] : TAGS;

export interface Choice { id: string; name: string; tag: Tag; era: string }
export interface Group { name: string; items: Choice[] }
export const choices = (slot: string): Choice[] => slot === 'primary' ? PRIMARY.map(p => ({ ...p, tag: 'CIV' as Tag, era: '' })) : SLOTS.find(s => s.id === slot)!.items;
/** A slot's dropdown, top to bottom: 'none' on top, then each region that has something. */
export function groups(slot: string, first: First): Group[] {
  const all = choices(slot);
  if (slot === 'primary' || PERSON.includes(slot)) return [{ name: '', items: all }];
  const out = [{ name: '', items: all.filter(i => i.id === 'none') }, ...regionOrder(first).map(t => ({ name: TAG_NAME[t], items: all.filter(i => i.tag === t && i.id !== 'none') }))];
  return out.filter(g => g.items.length);
}
/** The arrows walk the same list, in the same order, as the dropdown shows. */
export function step(slot: string, current: string, d: number, first: First): string {
  const list = groups(slot, first).flatMap(g => g.items), i = list.findIndex(x => x.id === current);
  return list[i < 0 ? 0 : (i + d + list.length) % list.length].id;
}
/** Random gear, from the chosen region where it has something for the slot and from everything where it does not. The person and the gun stay. */
export function dice(look: Look, first: First, rnd: () => number = Math.random): Look {
  const l: Look = { ...look };
  for (const s of SLOTS) {
    if (PERSON.includes(s.id)) continue;
    const own = first ? s.items.filter(i => i.tag === first && i.id !== 'none') : [];
    const pool = own.length ? [...own, ...s.items.filter(i => i.id === 'none')] : s.items;
    const list = pool.filter(i => i.id !== 'none' || rnd() < 0.35);
    if (list.length) l[s.id] = list[Math.floor(rnd() * list.length)].id;
  }
  if (rnd() < 0.6 && choices('pants').some(i => i.id === l.top)) l.pants = l.top; // a matched uniform more often than not
  return sanitizeLook(l);
}

// What is drawn over what, from head() in gear.ts and outfit() in people.ts: by item shape, so new items are covered too.
const FULL_MASK = ['gp5', 'pmk', 'm17', 'm50', 's10', 's6'], HOODS = ['balaclava', 'gp5', 's6'], HOOD_HATS = ['hoodfur', 'hoodhelm', 'hoodsmock', 'ghilliehood'], FLAT_EYEWEAR = ['shades', 'wrap', 'glacier'];
/** A line for a slot's row when the rest of the look hides what is picked there, so a pick never seems to do nothing. */
export function hiddenNote(look: Look, slot: string): string {
  const of = (s: string) => SLOTS.find(x => x.id === s)!.items.find(i => i.id === look[s])!;
  const head = of('head'), face = of('face'), eyes = of('eyes'), hair = of('hair'), visor = head.shape === 'altyn';
  if (slot === 'eyes') {
    if (visor && [...FLAT_EYEWEAR, 'goggles', 'roundgog'].includes(eyes.shape)) return `Hidden behind the visor of ${head.name}`;
    if (FULL_MASK.includes(face.shape) && FLAT_EYEWEAR.includes(eyes.shape)) return `Hidden under ${face.name}`;
  }
  if (slot === 'face' && visor && ['stubble', 'paint', 'bandana', 'skull', 'balaclava'].includes(face.shape)) return `Mostly hidden behind the visor of ${head.name}`;
  if (slot === 'hair') {
    if (hair.shape === 'none') return '';
    if (HOODS.includes(face.shape)) return `Hidden under ${face.name}`;
    if (HOOD_HATS.includes(head.shape)) return `Hidden under ${head.name}`;
    if (!['none', 'headwrap'].includes(head.shape) && ['short', 'side', 'messy', 'curly', 'mohawk'].includes(hair.shape)) return `${head.name} covers most of it`;
  }
  if (slot === 'ears' && of('ears').shape !== 'none' && HOOD_HATS.includes(head.shape)) return `Hidden under ${head.name}`;
  if (slot === 'haircol' && HOODS.includes(face.shape)) return `Hidden under ${face.name}`;
  return '';
}

// --- saved fits. Both tabs of a browser share the storage, so every change starts from what is there now.
export const FITS_KEY = 'holdout.fits', WORN_KEY = 'holdout.fits.worn', MAX_FITS = 24, MAX_NAME = 24;
export interface Fit { id: string; name: string; look: Look }
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export type Result = { ok: true; fit: Fit; index: number } | { ok: false; why: string };

export const cleanName = (s: unknown) => typeof s === 'string' ? [...s.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim() : '';
export const sameLook = (a: Look, b: Look) => Object.keys(DEFAULT_LOOK).every(k => a[k] === b[k]);
/** The kit's name when the look is exactly a kit, else 'Fit 1', 'Fit 2', ... never one already in the list. */
export function defaultName(look: Look, fits: Fit[]): string {
  const taken = new Set(fits.map(f => f.name)), kit = PRESETS.find(p => Object.entries(p.look).every(([k, v]) => look[k] === v));
  if (kit && !taken.has(cleanName(kit.name))) return cleanName(kit.name);
  let n = 1; while (taken.has(`Fit ${n}`)) n++; return `Fit ${n}`;
}
/** The fit to mark: the one last worn or saved if the look still matches it, else any that matches, else that last one, marked changed. */
export function wornFit(fits: Fit[], look: Look, last: string): { id: string; changed: boolean } | null {
  const mine = fits.find(f => f.id === last), same = mine && sameLook(mine.look, look) ? mine : fits.find(f => sameLook(f.look, look));
  return same ? { id: same.id, changed: false } : mine ? { id: mine.id, changed: true } : null;
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NOT_SAVED = 'Could not save: browser storage is full or blocked', GONE = 'That fit was deleted in another tab', FULL = `No room: ${MAX_FITS} fits at most. Delete one first`;
export class FitStore {
  private store: Store;
  constructor(store: Store) { this.store = store; }
  /** locked: why the list must not be written over, '' when it is safe to. */
  private load(): { fits: Fit[]; locked: string; broken: string } {
    let raw: string | null;
    try { raw = this.store.getItem(FITS_KEY); } catch { return { fits: [], locked: NOT_SAVED, broken: '' }; }
    if (raw === null) return { fits: [], locked: '', broken: '' };
    let data: { v?: unknown; fits?: unknown } | null = null;
    try { data = JSON.parse(raw); } catch { /* handled below */ }
    if (typeof data?.v === 'number' && data.v > 1) return { fits: [], locked: 'Saved fits come from a newer version of the game. Reload the page', broken: '' };
    if (data?.v !== 1 || !Array.isArray(data.fits)) return { fits: [], locked: '', broken: raw };
    const fits: Fit[] = [];
    for (const f of data.fits as Partial<Fit>[]) {
      if (fits.length === MAX_FITS) break;
      if (!f || typeof f.id !== 'string' || !/^[\w-]{1,40}$/.test(f.id) || fits.some(x => x.id === f.id) || !f.look || typeof f.look !== 'object') continue;
      fits.push({ id: f.id, name: cleanName(f.name) || 'Fit', look: sanitizeLook(f.look) });
    }
    return { fits, locked: '', broken: '' };
  }
  list(): Fit[] { return this.load().fits; }
  get worn(): string { try { return this.store.getItem(WORN_KEY) ?? ''; } catch { return ''; } }
  set worn(id: string) { try { this.store.setItem(WORN_KEY, id); } catch { /* only the marker is lost */ } }
  private change(edit: (fits: Fit[]) => Result): Result {
    const { fits, locked, broken } = this.load();
    if (locked) return { ok: false, why: locked };
    const done = edit(fits); if (!done.ok) return done;
    try {
      if (broken) this.store.setItem(FITS_KEY + '.broken', broken); // keep what we could not read
      this.store.setItem(FITS_KEY, JSON.stringify({ v: 1, fits }));
    } catch { return { ok: false, why: NOT_SAVED }; }
    return done;
  }
  private edit(id: string, f: (fit: Fit) => Fit): Result {
    return this.change(fits => { const i = fits.findIndex(x => x.id === id); if (i < 0) return { ok: false, why: GONE }; const before = fits[i]; fits[i] = f(before); return { ok: true, fit: before, index: i }; });
  }
  /** A new fit at the end. */
  save(name: string, look: Look): Result {
    return this.change(fits => { if (fits.length >= MAX_FITS) return { ok: false, why: FULL }; const fit = { id: newId(), name: cleanName(name) || defaultName(look, fits), look: sanitizeLook(look) }; fits.push(fit); return { ok: true, fit, index: fits.length - 1 }; });
  }
  // The three below answer with the fit as it was, which is what restore() needs to undo them.
  overwrite(id: string, look: Look) { return this.edit(id, f => ({ ...f, look: sanitizeLook(look) })); }
  rename(id: string, name: string) { return this.edit(id, f => ({ ...f, name: cleanName(name) || f.name })); }
  remove(id: string): Result {
    return this.change(fits => { const i = fits.findIndex(x => x.id === id); return i < 0 ? { ok: false, why: GONE } : { ok: true, fit: fits.splice(i, 1)[0], index: i }; });
  }
  /** Undo: put a fit back as it was, where it was if it is gone. */
  restore(fit: Fit, index: number): Result {
    return this.change(fits => {
      const i = fits.findIndex(x => x.id === fit.id);
      if (i >= 0) fits[i] = fit; else if (fits.length >= MAX_FITS) return { ok: false, why: FULL }; else fits.splice(index, 0, fit);
      return { ok: true, fit, index };
    });
  }
}

// --- one fit as text, to send to a friend.
const CODE = 'HO1.';
export const toCode = (f: { name: string; look: Look }) => CODE + btoa(encodeURIComponent(JSON.stringify({ n: f.name, l: f.look })));
export function fromCode(text: string): { name: string; look: Look } | null {
  const s = text.trim(); if (!s.startsWith(CODE) || s.length > 4000) return null;
  try {
    const d = JSON.parse(decodeURIComponent(atob(s.slice(CODE.length))));
    if (!d?.l || typeof d.l !== 'object' || !Object.keys(DEFAULT_LOOK).some(k => k in d.l)) return null;
    return { name: cleanName(d.n), look: sanitizeLook(d.l) };
  } catch { return null; }
}
