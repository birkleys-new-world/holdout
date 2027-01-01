// The locker: every item stays pickable, and saved fits survive whatever storage does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOOK, PRESETS, PRIMARY, sanitizeLook, SLOTS, TAGS, type Look } from '../src/sim/cosmetics.ts';
import { defaultName, dice, FITS_KEY, FitStore, fromCode, groups, hiddenNote, MAX_FITS, MAX_NAME, step, toCode, wornFit, type Result } from '../src/view/fits.ts';
import { Locker } from '../src/view/locker.ts';

function fakeStore() {
  const map = new Map<string, string>();
  return { map, full: false, getItem: (k: string) => map.get(k) ?? null, setItem(k: string, v: string) { if (this.full) throw new Error('QuotaExceededError'); map.set(k, v); } };
}
/** Just enough of the panel element for render() and the delegated events. */
function fakeLocker() {
  Object.defineProperty(globalThis, 'localStorage', { value: fakeStore(), configurable: true });
  const on: Record<string, (e: unknown) => void> = {}, body = { innerHTML: '', scrollTop: 0 };
  const el = { innerHTML: '', addEventListener: (t: string, f: (e: unknown) => void) => { on[t] = f; }, querySelector: (s: string) => s === '.lk-body' ? body : null, querySelectorAll: () => [], contains: () => false };
  const locker = new Locker(el as unknown as HTMLElement, () => {}, () => {});
  const click = (dataset: Record<string, string>) => on.click({ target: { closest: () => ({ dataset, classList: { contains: () => false } }) } });
  const change = (dataset: Record<string, string>, value: string) => on.change({ target: { dataset, value, blur() {} } });
  return { locker, body, on, click, change };
}
const options = (html: string, slot: string) => [...(new RegExp(`<select data-slot="${slot}"[^>]*>(.*?)</select>`, 's').exec(html)?.[1] ?? '').matchAll(/<option value="([^"]*)"/g)].map(m => m[1]);
const REGIONS = ['', ...TAGS] as const;
const fitOf = (r: Result) => { assert.ok(r.ok, r.ok ? '' : r.why); return r.fit; };
const look = (o: Partial<Look>) => sanitizeLook({ ...DEFAULT_LOOK, ...o });

// Against the old filter buttons this failed: picking Soviet left only 'None' under Headset.
test('every item of every slot is offered whatever the region choice', () => {
  const { body, click, change } = fakeLocker();
  for (const region of REGIONS) {
    click({ tab: 'look' }); change({ first: '' }, region);
    for (const s of SLOTS) assert.deepEqual(options(body.innerHTML, s.id).sort(), s.items.map(i => i.id).sort(), `${s.id} with ${region || 'no'} region`);
    click({ tab: 'loadout' });
    assert.deepEqual(options(body.innerHTML, 'primary').sort(), PRIMARY.map(p => p.id).sort());
  }
});

test('arrows visit every item once, in dropdown order, both ways', () => {
  for (const first of REGIONS) for (const slot of [...SLOTS.map(s => s.id), 'primary']) {
    const order = groups(slot, first).flatMap(g => g.items.map(i => i.id));
    for (const d of [1, -1]) {
      let id = order[0]; const seen = [id];
      for (let i = 1; i < order.length; i++) seen.push(id = step(slot, id, d, first));
      assert.deepEqual(seen, d > 0 ? order : [order[0], ...order.slice(1).reverse()], `${slot} ${first}`);
      assert.equal(step(slot, id, d, first), order[0]);
    }
    assert.equal(step(slot, 'no-such-item', 1, first), order[0]);
  }
  assert.equal(groups('head', 'UK')[1].name, 'Britain', 'the chosen region follows none');
  assert.ok(REGIONS.every(r => groups('ears', r).every(g => g.items.length)), 'no empty groups');
});

test('dice: always a valid look, the region where it has gear, everything where it has none, the person kept', () => {
  let seed = 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const me = look({ skin: 's4', build: 'female', primary: 'rifle' });
  for (const first of REGIONS) for (let n = 0; n < 60; n++) {
    const got = dice(me, first, rnd);
    assert.deepEqual(got, sanitizeLook(got));
    assert.deepEqual([got.skin, got.build, got.hair, got.haircol, got.primary], [me.skin, me.build, me.hair, me.haircol, 'rifle']);
    // trousers are left out: they may be matched to the jacket
    for (const s of SLOTS) if (first && !['pants', 'skin', 'build', 'hair', 'haircol'].includes(s.id) && s.items.some(i => i.tag === first && i.id !== 'none')) {
      const item = s.items.find(i => i.id === got[s.id])!; assert.ok(item.tag === first || item.id === 'none', `${s.id} ${item.id} for ${first}`);
    }
  }
  const ears = new Set(Array.from({ length: 300 }, () => dice(me, 'USSR', rnd).ears)); assert.ok(ears.size > 1, 'no Soviet headset: any will do');
});

test('a pick that the rest of the look covers says so', () => {
  assert.match(hiddenNote(look({ face: 's10', eyes: 'aviators' }), 'eyes'), /Hidden under S10/);
  assert.equal(hiddenNote(look({ face: 's10', eyes: 'pvs31' }), 'eyes'), '', 'night vision sticks out');
  assert.match(hiddenNote(look({ head: 'altyn', eyes: 'goggles' }), 'eyes'), /visor/);
  assert.match(hiddenNote(look({ head: 'altyn', face: 'paint' }), 'face'), /visor/);
  assert.match(hiddenNote(look({ face: 'balablk' }), 'hair'), /Hidden under/);
  assert.match(hiddenNote(look({ face: 'balablk' }), 'haircol'), /Hidden under/);
  assert.match(hiddenNote(look({ head: 'mich', face: 'none', hair: 'mohawk' }), 'hair'), /covers/);
  assert.equal(hiddenNote(look({ head: 'mich', face: 'none', hair: 'tail' }), 'hair'), '');
  assert.equal(hiddenNote(look({ head: 'none', face: 'none', hair: 'mohawk', eyes: 'aviators' }), 'hair'), '');
});

test('save, overwrite, rename, delete, undo, and what is being worn', () => {
  const store = fakeStore(), fits = new FitStore(store), a = look({ skin: 's4', hair: 'bun', haircol: 'red', primary: 'smg' }), b = look({ head: 'altyn' });
  const one = fitOf(fits.save('  My   first fit with a very long name indeed ', a));
  assert.ok([...one.name].length <= MAX_NAME); assert.ok(one.name.startsWith('My first fit'));
  assert.deepEqual(new FitStore(store).list(), [one], 'the whole look comes back, person and gun');
  assert.deepEqual(wornFit(fits.list(), a, one.id), { id: one.id, changed: false });
  assert.deepEqual(wornFit(fits.list(), b, one.id), { id: one.id, changed: true });
  assert.equal(wornFit(fits.list(), b, ''), null);
  const old = fits.overwrite(one.id, b); assert.deepEqual(fits.list()[0].look, b);
  assert.ok(old.ok); fits.restore(old.fit, old.index); assert.deepEqual(fits.list()[0].look, a);
  fits.rename(one.id, 'Night'); assert.equal(fits.list()[0].name, 'Night');
  fits.rename(one.id, '   '); assert.equal(fits.list()[0].name, 'Night', 'an empty name changes nothing');
  const two = fitOf(fits.save('', b)); assert.equal(two.name, 'Fit 1');
  const gone = fits.remove(one.id); assert.deepEqual(fits.list().map(f => f.id), [two.id]);
  assert.ok(gone.ok); fits.restore(gone.fit, gone.index); assert.deepEqual(fits.list().map(f => f.name), ['Night', 'Fit 1']);
  assert.equal(fits.rename('nope', 'x').ok, false);
  const kit = PRESETS[0]; assert.equal(defaultName(look(kit.look), []), kit.name.slice(0, MAX_NAME).trim());
  fits.worn = two.id; assert.equal(new FitStore(store).worn, two.id);
});

test('saved fits: the limit, broken and full storage, another tab, a newer version', () => {
  const store = fakeStore(), fits = new FitStore(store), other = new FitStore(store);
  fits.save('mine', DEFAULT_LOOK); other.save('theirs', DEFAULT_LOOK); fits.save('mine too', DEFAULT_LOOK);
  assert.deepEqual(fits.list().map(f => f.name), ['mine', 'theirs', 'mine too'], 'a write keeps what the other tab added');
  while (fits.list().length < MAX_FITS) fitOf(fits.save('', DEFAULT_LOOK));
  assert.equal(fits.save('one more', DEFAULT_LOOK).ok, false); assert.equal(fits.list().length, MAX_FITS);
  store.full = true;
  const r = fits.rename(fits.list()[0].id, 'x'); assert.ok(!r.ok && /Could not save/.test(r.why)); assert.equal(fits.list()[0].name, 'mine'); fits.worn = 'x';
  store.full = false;
  for (const raw of ['{not json', 'null', '[]', '{"v":1,"fits":5}']) { store.map.set(FITS_KEY, raw); assert.deepEqual(fits.list(), [], raw); fitOf(fits.save('again', DEFAULT_LOOK)); assert.equal(store.map.get(FITS_KEY + '.broken'), raw); }
  store.map.set(FITS_KEY, JSON.stringify({ v: 1, fits: [null, 7, { id: 'a"><img>', look: {} }, { id: 'ok', name: 42, look: { head: '<img>' } }, { id: 'ok', look: {} }] }));
  assert.deepEqual(fits.list(), [{ id: 'ok', name: 'Fit', look: sanitizeLook({}) }]);
  const newer = '{"v":2,"fits":[]}'; store.map.set(FITS_KEY, newer);
  assert.equal(fits.save('x', DEFAULT_LOOK).ok, false); assert.equal(store.map.get(FITS_KEY), newer);
  const blocked = new FitStore({ getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } });
  assert.deepEqual(blocked.list(), []); assert.equal(blocked.worn, ''); assert.equal(blocked.save('x', DEFAULT_LOOK).ok, false);
});

test('a fit travels as a code and junk is refused', () => {
  const f = { name: 'Ünï <b>', look: look({ head: 'altyn', skin: 's3' }) };
  assert.deepEqual(fromCode(`  ${toCode(f)}\n`), f);
  for (const junk of ['', 'hello', 'HO1.!!!', 'HO1.' + btoa('{}'), 'HO1.' + btoa('{"l":{"x":1}}')]) assert.equal(fromCode(junk), null, junk);
});

test('panel: save with Enter, escape names, wear, delete and undo, keys stay in the box', () => {
  const { locker, body, on, click, change } = fakeLocker();
  let stopped = 0;
  const key = (k: string) => on.keydown({ key: k, target: { tagName: 'INPUT' }, stopPropagation: () => { stopped++; }, preventDefault() {} });
  click({ fit: 'new' }); on.input({ target: { dataset: { box: '' }, value: '<i>"x' } }); key('Enter');
  assert.match(body.innerHTML, /&lt;i&gt;&quot;x/); assert.doesNotMatch(body.innerHTML, /<i>/); assert.match(body.innerHTML, /wearing/);
  const id = /data-fit="wear" data-id="([\w-]+)"/.exec(body.innerHTML)![1], saved = { ...locker.look };
  change({ slot: 'head' }, 'altyn'); assert.match(body.innerHTML, /changed/);
  click({ fit: 'wear', id }); assert.deepEqual(locker.look, saved);
  click({ fit: 'delete', id }); assert.doesNotMatch(body.innerHTML, /data-fit="wear"/);
  click({ fit: 'undo' }); assert.match(body.innerHTML, /data-fit="wear"/);
  click({ fit: 'new' }); key('Escape'); assert.doesNotMatch(body.innerHTML, /data-box/);
  assert.equal(stopped, 2);
});
