// The found story on screen: pages lying in the world, the reader, the journal (J) and the ending cards.
import * as THREE from 'three';
import type { Sim, SimEvent } from '../sim/sim.ts';
import type { Cmd } from '../sim/player.ts';
import { cardsOf, docOf, isOpen, type Doc, type Form, type Note } from '../sim/story.ts';
import { DOCS, ENDINGS } from '../sim/story-data.ts';
import type { SideId } from '../sim/quests.ts';
import { cardsNow, questsHtml } from './questlog.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const FORM: Record<Form, string> = { journal: 'Journal', letter: 'Letter', note: 'Note', tape: 'Tape recording', radio: 'Radio log', photo: 'Photograph', report: 'Report', scrawl: 'Written on the wall' };
const ACTS = ['', 'I. The Thaw', 'II. The Station', 'III. The Choir', 'IV. The Weights'];
const CSS = `
#story-read,#story-book,#story-end{position:fixed;inset:0;display:none;z-index:40;font-family:'Courier New',ui-monospace,monospace}
#story-read.on,#story-book.on,#story-end.on{display:flex}
#story-read{align-items:center;justify-content:center;background:rgba(6,8,10,.55)}
#story-read .pg{max-width:620px;max-height:78vh;overflow:auto;padding:28px 34px;background:#d9d3c4;color:#24211c;box-shadow:0 20px 60px rgba(0,0,0,.6);line-height:1.55;font-size:15px}
#story-read .pg.tape,#story-read .pg.radio{background:#14191b;color:#b9d2cf;border-left:3px solid #4f8f86}
#story-read .k{font-size:11px;letter-spacing:.18em;text-transform:uppercase;opacity:.6}
#story-read h2{margin:.2em 0 .1em;font-size:20px}
#story-read .by{font-style:italic;opacity:.75;margin-bottom:1em}
#story-read .pg p{margin:.7em 0;white-space:pre-wrap;color:inherit;opacity:1;font-size:15px;text-shadow:none}
#story-read .ch{margin-top:1.4em;border-top:1px dashed currentColor;padding-top:1em}
#story-read .ch button{display:block;width:100%;text-align:left;margin:.45em 0;padding:.6em .8em;font:inherit;background:transparent;color:inherit;border:1px solid currentColor;cursor:pointer;opacity:.85}
#story-read .ch button:hover{opacity:1;background:rgba(127,127,127,.15)}
#story-read .did{font-style:italic}
#story-read .x{margin-top:1.2em;font-size:12px;opacity:.55}
#story-book{justify-content:flex-end;pointer-events:none}
#story-book .bk{pointer-events:auto;width:min(420px,92vw);height:100%;overflow:auto;background:rgba(10,12,14,.93);color:#cfc8b8;padding:22px 24px;border-left:1px solid #3a3a36}
#story-book h3{margin:1.2em 0 .4em;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:#8f8a7c}
#story-book .it{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #26262a;color:inherit;font:inherit;padding:.5em 0;cursor:pointer}
#story-book .it:hover{color:#fff}
#story-book .it small{display:block;opacity:.55}
#story-book .lead{color:#c9b27a;padding:.3em 0}
#story-book .q{margin:.6em 0;padding:.5em 0 .5em 10px;border-left:1px solid #3a3a36;line-height:1.4;font-size:13px}
#story-book .q .tag{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#8f8a7c}
#story-book .q .nm{font-size:15px;font-weight:700;color:#e8e2d4}
#story-book .q .goal{opacity:.7}
#story-book .q .now{margin:.35em 0}
#story-book .q em{font-style:normal;text-transform:uppercase;font-size:11px;letter-spacing:.14em;color:#c9b27a}
#story-book .q ul{list-style:none;margin:.3em 0;padding:0}
#story-book .q li.was{opacity:.5}
#story-book .q .where,#story-book .q .pay,#story-book .aside{opacity:.6;font-size:12px}
#story-book .q .warn{color:#e08a72;font-size:12px}
#story-book .q.main{margin:.8em 0 1.6em;padding:12px 14px;border:1px solid #8f3b2c;border-left:5px solid #c04a34;background:rgba(163,41,29,.1)}
#story-book .q.main .tag{color:#e08a72;font-weight:700}
#story-book .q.main .nm{font-size:19px}
#story-book .q.side{border-left:3px dashed #5f9a90;margin-left:10px}
#story-book .q.side .tag{color:#8cc4ba}
#story-book .take{margin-top:.5em;font:inherit;background:none;color:inherit;border:1px solid #5f9a90;padding:.35em .9em;cursor:pointer}
#story-book .take:hover{background:rgba(95,154,144,.18)}
#story-book .fin{margin-top:1.2em;font-size:12px;opacity:.55}
#story-book .fin summary{cursor:pointer}
#story-end{flex-direction:column;align-items:center;justify-content:center;background:#000;color:#e8e2d4;text-align:center;cursor:pointer}
#story-end p{max-width:680px;font-size:20px;line-height:1.6;padding:0 24px;opacity:0;transition:opacity 1.6s}
#story-end p.on{opacity:1}
#story-end .t{font-size:13px;letter-spacing:.3em;text-transform:uppercase;opacity:.6}
#story-read .pic{display:block;width:calc(100% + 68px);margin:-28px -34px 16px;max-height:32vh;object-fit:cover;filter:saturate(.75) contrast(1.03);image-rendering:auto}
#story-end .bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.35;filter:saturate(.7);pointer-events:none}
#story-end .bx{position:relative;display:flex;flex-direction:column;align-items:center}
#story-end button{margin-top:28px;font:inherit;background:none;color:inherit;border:1px solid #777;padding:.6em 1.4em;cursor:pointer;display:none}
`;

export class StoryView {
  private read = document.createElement('div'); private book = document.createElement('div'); private end = document.createElement('div');
  private meshes = new Map<string, THREE.Mesh>(); private open: Doc | null = null;
  private endBg = document.createElement('img'); private endBox = document.createElement('div');
  private cards: string[] = []; private card = -1; private cardT = 0; private bookT = 0; private endTitle = '';
  private send: (c: Cmd) => void; private sim: Sim;
  constructor(scene: THREE.Scene, send: (c: Cmd) => void, sim: Sim) {
    this.send = send; this.sim = sim;
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.read.id = 'story-read'; this.book.id = 'story-book'; this.end.id = 'story-end';
    document.body.append(this.read, this.book, this.end);
    this.endBg.className = 'bg'; this.endBg.alt = ''; this.endBg.onerror = () => { this.endBg.style.display = 'none'; };
    this.endBox.className = 'bx'; this.end.append(this.endBg, this.endBox);
    this.read.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button'); if (b && this.open) { this.send({ c: 'pick', id: this.open.id, k: +b.dataset.k! }); b.parentElement!.innerHTML = '<p class="did">…</p>'; return; }
      if (e.target === this.read) this.close();
    });
    // No focus on a press, or Space would press the button again in the middle of a fight.
    this.book.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button, summary')) e.preventDefault(); });
    this.book.addEventListener('toggle', e => { this.finished = (e.target as HTMLDetailsElement).open; }, true);
    this.book.addEventListener('click', e => { const t = (e.target as HTMLElement).closest('[data-q]') as HTMLElement | null; if (t) this.send({ c: 'quest', id: t.dataset.q as SideId, on: t.dataset.on === '1' }); });
    this.book.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-id]') as HTMLElement | null; if (b) this.show(docOf(this.sim, b.dataset.id!)!); });
    this.end.addEventListener('click', e => { if ((e.target as HTMLElement).tagName === 'BUTTON') { this.end.classList.remove('on'); this.card = -1; } else this.next(); });
    this.scene = scene;
    for (const n of sim.story.notes) this.mesh(n);
  }
  private scene: THREE.Scene;
  /** What the journal shows now, so it is only written again when something changed; and whether Finished is unfolded. */
  private shownBook = ''; private finished = false;
  private paper = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, emissive: 0x8a8068, emissiveIntensity: 0.5, roughness: 0.9 });
  private dark = new THREE.MeshStandardMaterial({ color: 0x23282a, emissive: 0x2f6a62, emissiveIntensity: 0.6, roughness: 0.5 });
  /** A page lying in the world. Side pages arrive as tiles are built, so they get theirs on first sight. */
  private mesh(n: Note) {
    const d = docOf(this.sim, n.id)!, tape = d.form === 'tape' || d.form === 'radio';
    const m = new THREE.Mesh(tape ? new THREE.BoxGeometry(0.16, 0.05, 0.11) : new THREE.BoxGeometry(0.24, 0.015, 0.32), tape ? this.dark : this.paper);
    m.position.set(n.x, tape ? 0.03 : 0.01, n.z); m.rotation.y = (n.x * 7.1 + n.z * 3.3) % 6.28; m.visible = false; this.scene.add(m); this.meshes.set(n.id, m);
    return m;
  }
  get busy() { return this.read.classList.contains('on') || this.end.classList.contains('on'); }
  /** Keys: E/Esc close the page, J the journal; ending cards take any key. */
  key(code: string) {
    if (this.end.classList.contains('on')) { if (code === 'Escape' || this.card >= this.cards.length) { this.end.classList.remove('on'); this.card = -1; } else this.next(); return true; }
    if (this.read.classList.contains('on') && (code === 'Escape' || code === 'KeyE')) { this.close(); return true; }
    if (code === 'KeyJ') { this.toggleBook(); return true; }
    if (code === 'Escape' && this.book.classList.contains('on')) { this.book.classList.remove('on'); return true; }
    return false;
  }
  close() { this.read.classList.remove('on'); this.open = null; }
  show(d: Doc) {
    this.open = d;
    const f = this.sim.story.flags, chosen = 'pick_' + d.id in f ? d.choice!.opts[f['pick_' + d.id]] : null;
    const body = d.text.split(/\n\n+/).map(t => `<p>${esc(t)}</p>`).join('');
    const ch = d.choice ? `<div class="ch"><p><b>${esc(d.choice.q)}</b></p>${chosen ? `<p class="did">${esc(chosen.text)}</p>` : d.choice.opts.map((o, k) => `<button data-k="${k}">${esc(o.label)}</button>`).join('')}</div>` : '';
    this.read.innerHTML = `<div class="pg ${d.form}">${d.img ? `<img class="pic" alt="" src="${esc(d.img)}" onerror="this.remove()">` : ''}<div class="k">${FORM[d.form]}${d.date ? ' · ' + esc(d.date) : ''}</div><h2>${esc(d.title)}</h2><div class="by">${esc(d.by)}</div>${body}${ch}<div class="x">E or Esc to put it down · J for your journal</div></div>`;
    this.read.classList.add('on');
  }
  toggleBook() {
    if (this.book.classList.toggle('on')) { this.shownBook = ''; this.renderBook(); }
  }
  private renderBook() {
    const s = this.sim.story, docs = DOCS.filter(d => s.read.includes(d.id));
    const leadsOf = (l: Note[]) => [...new Set(l.filter(n => { const d = docOf(this.sim, n.id)!; return !d.hidden && isOpen(this.sim, d); }).map(n => this.sim.map.pois[n.poi]?.name))].filter(Boolean);
    const leads = leadsOf(s.notes);
    let h = `<div class="bk"><div class="k" style="letter-spacing:.2em;opacity:.6;font-size:12px">JOURNAL · ${docs.length} of ${DOCS.length} found</div>`;
    h += questsHtml(cardsNow(this.sim), this.finished);
    h += `<h3>Leads</h3>${leads.length ? leads.map(l => `<div class="lead">${esc(l!)}</div>`).join('') : `<div class="lead">${docs.length ? 'Nothing marked. Keep looking' : 'Look in houses and stations for anything written down'}</div>`}`;
    for (let a = 1; a < ACTS.length; a++) {
      const l = docs.filter(d => d.act === a); if (!l.length) continue;
      h += `<h3>${ACTS[a]}</h3>` + l.map(d => `<button class="it" data-id="${d.id}">${esc(d.title)}<small>${FORM[d.form]} · ${esc(d.by)}</small></button>`).join('');
    }
    const side = s.read.map(id => s.docs.get(id)).filter((d): d is Doc => !!d), sideLeads = leadsOf(s.extra);
    if (side.length || sideLeads.length) {
      h += `<h3>Side story pages</h3>` + sideLeads.map(l => `<div class="lead">${esc(l!)}</div>`).join('');
      const groups = new Map<string, Doc[]>(); for (const d of side) { const k = d.side!.q; groups.set(k, [...(groups.get(k) ?? []), d]); }
      for (const [k, l] of groups) h += (k === 'lore' ? '' : `<div class="k" style="margin-top:.8em;opacity:.6;font-size:11px">${esc(l[0].side!.title)}</div>`) + l.map(d => `<button class="it" data-id="${d.id}">${esc(d.title)}<small>${FORM[d.form]} · ${esc(d.by)}</small></button>`).join('');
    }
    if (s.ended) h += `<h3>Ending</h3><div class="lead">${esc(ENDINGS.find(e => e.id === s.ended)?.title ?? '')}</div>`;
    h += '</div>'; if (h === this.shownBook) return;
    const top = this.shownBook ? this.book.firstElementChild?.scrollTop ?? 0 : 0; this.book.innerHTML = this.shownBook = h; this.book.firstElementChild!.scrollTop = top; // stay where the reader was
  }
  onEvent(e: SimEvent, me: number, msg: (s: string) => void) {
    if (e.t === 'story') {
      const d = docOf(this.sim, e.id); if (!d) return;
      if (e.p === me) this.show(d); else msg(`${this.sim.players.get(e.p)?.name ?? 'Someone'} found "${d.title}". J to read it`);
      if (this.book.classList.contains('on')) this.renderBook();
    } else if (e.t === 'pick') { if (this.open?.id === e.id) { this.show(this.open); const pg = this.read.querySelector('.pg'); if (pg) pg.scrollTop = pg.scrollHeight; } }
    else if (e.t === 'ending') {
      const en = ENDINGS.find(x => x.id === e.id); if (!en) return;
      this.close(); this.cards = cardsOf(this.sim, en); this.endTitle = en.title; this.card = -1;
      if (en.img) { this.endBg.style.display = ''; this.endBg.src = en.img; } else { this.endBg.style.display = 'none'; this.endBg.removeAttribute('src'); }
      this.cardT = 0;
      this.end.classList.add('on'); this.next();
    }
  }
  private next() {
    this.card++; this.cardT = 0;
    if (this.card < this.cards.length) this.endBox.innerHTML = `<p>${esc(this.cards[this.card])}</p>`;
    else this.endBox.innerHTML = `<div class="t">Ending</div><p>${esc(this.endTitle)}</p><button>Keep holding out</button>`;
    requestAnimationFrame(() => { this.end.querySelector('p')?.classList.add('on'); const b = this.end.querySelector('button') as HTMLElement | null; if (b) b.style.display = 'inline-block'; });
  }
  update(dt: number, time: number) {
    if (this.book.classList.contains('on') && (this.bookT -= dt) <= 0) { this.bookT = 0.25; this.renderBook(); }
    for (const n of [...this.sim.story.notes, ...this.sim.story.extra]) {
      const m = this.meshes.get(n.id) ?? this.mesh(n), d = docOf(this.sim, n.id)!; m.visible = isOpen(this.sim, d);
      if (m.visible) (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35 + 0.25 * Math.sin(time * 2.2);
    }
    if (this.card >= 0 && this.card < this.cards.length && (this.cardT += dt) > 3.2 + this.cards[this.card].length * 0.045) this.next();
  }
}
