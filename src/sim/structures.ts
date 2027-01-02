// Destructible buildings. Walls are grids of blocks with structural support: cut the base and the top falls.
import RAPIER from '@dimforge/rapier3d-compat';
import { CELL, GROUPS, MATERIALS, ROWS, ROW_H, SH, STRIDE, type Mat } from './config.ts';
import type { Sim } from './sim.ts';

export type Axis = 'x' | 'z' | '+';
export interface Block {
  id: number; sid: number; cell: number; row: number; axis: Axis; mat: Mat; hp: number; maxHp: number;
  x: number; y: number; z: number; hx: number; hy: number; hz: number;
  col: RAPIER.Collider | null; alive: boolean;
}
/** `wear` runs from 0 (sound) to 3 (about to go). It is what players see, and all that co-op clients are told. */
export interface Board { hp: number; wear: number; alive: boolean; metal: boolean; col: RAPIER.Collider | null; y: number; tilt: number }
export interface Window { id: number; cells: number[]; axis: 'x' | 'z'; x: number; z: number; len: number; glass: boolean; glassCol: RAPIER.Collider | null; boards: Board[]; active: boolean }
export interface Door {
  id: number; cells: number[]; axis: 'x' | 'z'; hx: number; hz: number; // hinge
  open: number; target: number; hp: number; maxHp: number; alive: boolean; body: RAPIER.RigidBody | null; col: RAPIER.Collider | null; mat: Mat;
  braces: number; // planks nailed across it
  plates: number; // how many of those carry a metal plate
  lock: 0 | 1 | 2; // never had one, locked, or unlocked since
  wear: number;
  roll: boolean; // a shutter: it goes up into the wall, and open runs from 0 to 1
  /** The front door of a flat. It comes from the plan, so every copy has it. */
  flat?: FlatDoor;
}
/** own: this flat changed its lock, and only its own key opens it. */
export interface FlatDoor { no: number; owner: string; plate: string; own?: 'vault' | 'nurse' }
/** What it takes to force a locked door: seconds of work (half with an axe), how far off it is heard in metres, and how often it is heard while you are still at it (seconds, 0: only when it gives).
 *  vault: the steel door of a flat full of guns, which also takes this much damage to break. */
export const LOCKS: Record<'wood' | 'metal' | 'vault', { time: number; heard: number; every: number; hp?: number }> = {
  wood: { time: 2.6, heard: 17, every: 0 }, metal: { time: 5, heard: 17, every: 0 }, vault: { time: 18, heard: 45, every: 1.5, hp: 1600 },
};
export const lockOf = (d: Door) => LOCKS[d.flat?.own === 'vault' ? 'vault' : d.mat === 'metal' ? 'metal' : 'wood'];
/** What you carry that opens a lock: its own key, or the caretaker's ring for any flat that kept the old one. */
export const opensWith = (inv: { id: string; door?: number }[], d: Door): 'own' | 'ring' | null => inv.some(i => i.id === 'flatkey' && i.door === d.cells[0]) ? 'own' : !d.flat?.own && inv.some(i => i.id === 'keys') ? 'ring' : null;
export interface Roof { x0: number; z0: number; x1: number; z1: number; kind: 'gable' | 'flat'; color: number; total: number; gone: boolean; /** it is really the floor of the storey above (floors.ts) */ slab?: boolean }
export interface Structure { id: number; cells: number[]; tint: number; roof: Roof | null; ring: number; dirty: boolean }
export type WallSpec = Map<number, { mat: Mat; x: boolean; z: boolean; rows: boolean[]; ext?: boolean }>;
export const MAX_BOARDS = 4;
export const DOOR_H = 1.92;
export const BOARD_HP = 900;
export const BRACE_HP = 1000;
/** A plated plank on a window, and what a plate adds to one on a door. */
export const PLATE_HP = 2200, PLATE_ADD = 1300;
/** What one round of hammering puts back. */
export const REPAIR_HP = 220;
const full = (b: Board) => b.metal ? PLATE_HP : BOARD_HP;
/** Strength of the outermost plank on a door: plated ones take the beating first. */
const outer = (d: Door) => BRACE_HP + (d.plates ? PLATE_ADD : 0);
const wearOf = (k: number) => k > 0.8 ? 0 : k > 0.55 ? 1 : k > 0.28 ? 2 : 3;

export const cellAt = (x: number, z: number) => {
  const cx = Math.floor(x / CELL) + SH, cz = Math.floor(z / CELL) + SH;
  return cx < 0 || cz < 0 || cx >= STRIDE || cz >= STRIDE ? -1 : cz * STRIDE + cx;
};
export const cellX = (c: number) => ((c % STRIDE) - SH + 0.5) * CELL;
export const cellZ = (c: number) => (Math.floor(c / STRIDE) - SH + 0.5) * CELL;
export const idx = (cx: number, cz: number) => (cz + SH) * STRIDE + cx + SH;

export class Structures {
  sim: Sim;
  blocks: Block[] = [];
  cells = new Map<number, (Block | null)[]>();
  /** Every block a cell was built with, standing or not, so walls can be mended. */
  plan = new Map<number, Block[]>();
  windows: Window[] = [];
  doors: Door[] = [];
  windowAt = new Map<number, Window>();
  doorAt = new Map<number, Door>();
  solid = new Set<number>();
  structures: Structure[] = [];
  dirty: Structure[] = [];
  lastBreak = { x: 0, z: 0 };
  /** Changed since the server last told its clients. */
  moved = { doors: new Set<number>(), windows: new Set<number>() };

  constructor(sim: Sim) { this.sim = sim; }

  /** Register a structure's walls as data. Colliders appear when a player comes near (see stream.ts). */
  build(spec: WallSpec, tint = 0xffffff, roof: Roof | null = null): Structure {
    const st: Structure = { id: this.structures.length, cells: [], tint, roof, ring: 0, dirty: false };
    this.structures.push(st);
    for (const [cell, s] of spec) {
      if (this.cells.has(cell)) continue;
      const axis: Axis = s.x && s.z ? '+' : s.x ? 'x' : 'z';
      const col: (Block | null)[] = new Array(ROWS).fill(null);
      const thin = s.mat === 'wood' ? 0.06 : s.mat === 'siding' ? 0.09 : s.mat === 'drywall' ? 0.08 : s.mat === 'sandbag' ? 0.2 : 0.13;
      const full = axis === '+' && s.mat !== 'wood' && s.mat !== 'drywall';
      const hx = axis === 'z' && !full ? thin : 0.25, hz = axis === 'x' && !full ? thin : 0.25;
      for (let r = 0; r < ROWS; r++) {
        if (!s.rows[r]) continue;
        const b: Block = {
          id: this.blocks.length, sid: st.id, cell, row: r, axis, mat: s.mat, hp: MATERIALS[s.mat].hp, maxHp: MATERIALS[s.mat].hp,
          x: cellX(cell), y: (r + 0.5) * ROW_H, z: cellZ(cell), hx, hy: ROW_H / 2, hz, col: null, alive: true,
        };
        this.blocks.push(b);
        col[r] = b;
        if (s.ext) st.ring++;
      }
      this.cells.set(cell, col); this.plan.set(cell, col.filter(b => b !== null)); st.cells.push(cell);
    }
    if (roof) roof.total = st.ring;
    return st;
  }
  setBlockActive(b: Block, on: boolean) {
    if (on === !!b.col || !b.alive) return;
    if (!on) { this.sim.untag(b.col!); b.col = null; return; }
    b.col = this.sim.world.createCollider(
      RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz).setTranslation(b.x, b.y, b.z).setCollisionGroups(GROUPS.wall).setFriction(0.5));
    this.sim.tag(b.col, { kind: 'block', mat: b.mat, b });
  }
  blocksNear(x: number, z: number, r: number): Block[] {
    const out: Block[] = [], n = Math.ceil(r / CELL), c = cellAt(x, z);
    if (c < 0) return out;
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) { const col = this.cells.get(c + dx + dz * STRIDE); if (col) for (const b of col) if (b) out.push(b); }
    return out;
  }

  addWindow(cells: number[], axis: 'x' | 'z') {
    const len = cells.length * CELL;
    const x = cells.reduce((a, c) => a + cellX(c), 0) / cells.length, z = cells.reduce((a, c) => a + cellZ(c), 0) / cells.length;
    const w: Window = { id: this.windows.length, cells, axis, x, z, len, glass: true, glassCol: null, boards: [], active: false };
    this.windows.push(w);
    for (const c of cells) this.windowAt.set(c, w);
    return w;
  }

  setWindowActive(w: Window, on: boolean) {
    if (w.active === on) return;
    w.active = on;
    const ax = w.axis === 'x';
    if (on && w.glass) {
      w.glassCol = this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(ax ? w.len / 2 : 0.015, ROW_H, ax ? 0.015 : w.len / 2).setTranslation(w.x, ROW_H * 3, w.z).setCollisionGroups(GROUPS.world));
      this.sim.tag(w.glassCol, { kind: 'glass', mat: 'glass', w });
    } else if (w.glassCol) { this.sim.untag(w.glassCol); w.glassCol = null; }
    for (const b of w.boards) this.boardCollider(w, b);
  }
  private boardCollider(w: Window, b: Board) {
    const want = w.active && b.alive, ax = w.axis === 'x';
    if (want && !b.col) {
      b.col = this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(ax ? w.len / 2 + 0.15 : 0.025, 0.09, ax ? 0.025 : w.len / 2 + 0.15).setTranslation(w.x, b.y, w.z).setCollisionGroups(GROUPS.world));
      this.sim.tag(b.col, { kind: 'board', mat: b.metal ? 'metal' : 'wood', w, board: b });
    } else if (!want && b.col) { this.sim.untag(b.col); b.col = null; }
  }
  /** Boards that were up before you came. */
  boarded(w: Window, n: number) { for (let i = 0; i < n; i++) w.boards.push({ hp: BOARD_HP, wear: 0, alive: true, metal: false, col: null, y: 1.08 + i * 0.235, tilt: ((w.cells[0] * 7 + i * 5) % 11 - 5) * 0.011 }); }
  addBoard(w: Window) {
    let slot = w.boards.findIndex(b => !b.alive); // fill the lowest missing slot
    if (slot < 0) { if (w.boards.length >= MAX_BOARDS) return false; slot = w.boards.length; }
    const b: Board = { hp: BOARD_HP, wear: 0, alive: true, metal: false, col: null, y: 1.08 + slot * 0.235, tilt: this.sim.rng.range(-0.06, 0.06) };
    w.boards[slot] = b;
    this.boardCollider(w, b);
    this.sim.nav.touch(w.cells); this.moved.windows.add(w.id);
    this.sim.emit({ t: 'window', w });
    return true;
  }
  /** Take one plank back off. Returns 0 for nothing, 1 for a plank, 2 when a plate comes with it. */
  pryBoard(w: Window) {
    for (let i = w.boards.length - 1; i >= 0; i--) if (w.boards[i].alive) {
      w.boards[i].alive = false; this.boardCollider(w, w.boards[i]);
      this.sim.nav.touch(w.cells); this.moved.windows.add(w.id); this.sim.emit({ t: 'window', w });
      return w.boards[i].metal ? 2 : 1;
    }
    return 0;
  }
  /** The plank most in need of a plate. */
  plainBoard(w: Window) { let m: Board | null = null; for (const b of w.boards) if (b.alive && !b.metal && (!m || b.hp < m.hp)) m = b; return m; }
  plateBoard(w: Window) {
    const b = this.plainBoard(w); if (!b) return false;
    b.metal = true; b.hp = PLATE_HP; b.wear = 0; this.recover(w, b);
    this.sim.nav.touch(w.cells); this.moved.windows.add(w.id); this.sim.emit({ t: 'window', w }); return true;
  }
  private recover(w: Window, b: Board) { if (b.col) { this.sim.untag(b.col); b.col = null; } this.boardCollider(w, b); }
  boardCount(w: Window) { let n = 0; for (const b of w.boards) if (b.alive) n++; return n; }

  damageBoard(w: Window, b: Board, dmg: number, dx: number, dz: number) {
    if (!b.alive) return;
    b.hp -= dmg;
    if (b.hp > 0) { this.wearBoard(w, b); return; }
    b.alive = false; this.boardCollider(w, b);
    for (let i = -1; i <= 1; i += 2)
      this.sim.spawnDebris(w.x + (w.axis === 'x' ? i * 0.35 : 0), b.y, w.z + (w.axis === 'z' ? i * 0.35 : 0),
        w.axis === 'x' ? 0.33 : 0.025, 0.08, w.axis === 'x' ? 0.025 : 0.33, b.metal ? 'metal' : 'wood', dx * 2.5, 1, dz * 2.5);
    this.sim.nav.touch(w.cells); this.moved.windows.add(w.id);
    this.sim.emit({ t: 'window', w });
    this.sim.emit({ t: 'break', x: w.x, y: b.y, z: w.z, mat: b.metal ? 'metal' : 'wood', size: 0.7 });
  }
  private wearBoard(w: Window, b: Board) {
    const k = wearOf(b.hp / full(b)); if (k === b.wear) return;
    b.wear = k; this.moved.windows.add(w.id); this.sim.emit({ t: 'window', w });
  }
  private wearDoor(d: Door) {
    const k = wearOf(d.braces ? (d.hp - d.maxHp + outer(d)) / outer(d) : d.hp / d.maxHp); if (k === d.wear) return;
    d.wear = k; this.moved.doors.add(d.id); this.sim.emit({ t: 'brace', d });
  }
  wornBoard(w: Window) { let m: Board | null = null; for (const b of w.boards) if (b.alive && b.wear && (!m || b.wear > m.wear)) m = b; return m; }
  /** Hammer the worst plank back into shape. Costs nothing but time at the window. */
  repairBoard(w: Window) {
    const b = this.wornBoard(w); if (!b) return false;
    b.hp = Math.min(full(b), b.hp + REPAIR_HP); this.wearBoard(w, b); return true;
  }
  repairDoor(d: Door) {
    if (!d.alive || !d.wear) return false;
    d.hp = Math.min(d.maxHp, d.hp + REPAIR_HP); this.wearDoor(d); return true;
  }
  breakGlass(w: Window, dx = 0, dz = 0) {
    if (!w.glass) return;
    w.glass = false; this.moved.windows.add(w.id);
    if (w.glassCol) { this.sim.untag(w.glassCol); w.glassCol = null; }
    this.sim.emit({ t: 'window', w });
    this.sim.emit({ t: 'glass', x: w.x, y: ROW_H * 3, z: w.z, axis: w.axis, len: w.len, dx, dz });
    this.sim.noise(w.x, w.z, 14);
  }

  /** nails: planks somebody put across it before you came. */
  addDoor(cells: number[], axis: 'x' | 'z', mat: Mat = 'wood', lock = false, nails = 0, roll = false, up = false, flat?: FlatDoor) {
    const first = cells[0];
    const hx = cellX(first) - (axis === 'x' ? CELL / 2 : 0), hz = cellZ(first) - (axis === 'z' ? CELL / 2 : 0);
    const hp = (flat?.own === 'vault' ? LOCKS.vault.hp! : roll ? 1100 : mat === 'metal' ? 420 : 190) + nails * BRACE_HP;
    const d: Door = { id: this.doors.length, cells, axis, hx, hz, open: +up, target: +up, hp, maxHp: hp, alive: true, body: null, col: null, mat, braces: nails, plates: 0, wear: 0, lock: lock ? 1 : 0, roll, ...(flat ? { flat } : {}) };
    this.doors.push(d);
    for (const c of cells) this.doorAt.set(c, d);
    return d;
  }
  setDoorActive(d: Door, on: boolean) {
    if (on === !!d.body || !d.alive) return;
    if (!on) { this.sim.untag(d.col!); this.sim.world.removeRigidBody(d.body!); d.body = d.col = null; return; }
    const half = (d.cells.length * CELL) / 2;
    d.body = this.sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(d.hx, DOOR_H / 2, d.hz));
    d.col = this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(half, DOOR_H / 2, 0.035).setTranslation(half, 0, 0)
      .setCollisionGroups(d.target === 0 ? GROUPS.wall : GROUPS.doorOpen), d.body);
    this.sim.tag(d.col, { kind: 'door', mat: d.mat, d });
    this.setDoorRot(d);
  }
  /** Nail a plank across a closed door. */
  brace(d: Door) {
    if (!d.alive || d.target !== 0 || d.braces >= MAX_BOARDS) return false;
    d.braces++; d.hp += BRACE_HP; d.maxHp += BRACE_HP; this.moved.doors.add(d.id); this.wearDoor(d);
    this.sim.nav.touch(d.cells); this.sim.emit({ t: 'brace', d });
    return true;
  }
  unbrace(d: Door) {
    if (d.braces <= 0) return 0;
    const top = outer(d), got = d.plates ? 2 : 1; this.moved.doors.add(d.id); d.braces--; if (d.plates) d.plates--; d.maxHp -= top; d.hp = Math.max(20, Math.min(d.hp, d.maxHp)); this.wearDoor(d);
    this.sim.nav.touch(d.cells); this.sim.emit({ t: 'brace', d });
    return got;
  }
  plateDoor(d: Door) {
    if (!d.alive || d.plates >= d.braces) return false;
    d.plates++; d.maxHp += PLATE_ADD; d.hp = Math.min(d.maxHp, d.hp + PLATE_ADD + REPAIR_HP); this.moved.doors.add(d.id); this.wearDoor(d);
    this.sim.nav.touch(d.cells); this.sim.emit({ t: 'brace', d }); return true;
  }
  doorYaw(d: Door) { return (d.axis === 'x' ? 0 : -Math.PI / 2) + (d.roll ? 0 : d.open); }
  setDoorRot(d: Door) {
    const a = this.doorYaw(d) / 2; if (d.roll) d.body?.setTranslation({ x: d.hx, y: DOOR_H * (0.5 + d.open), z: d.hz }, false);
    d.body?.setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }, false);
  }
  /** With a key, or with a boot. */
  unlock(d: Door) { if (d.lock !== 1) return false; d.lock = 2; this.moved.doors.add(d.id); return true; }
  toggleDoor(d: Door, px: number, pz: number) {
    if (!d.alive || d.braces || d.lock === 1) return;
    const closing = d.target !== 0;
    if (d.roll) {
      const n = d.cells.length * CELL, off = (x: number, z: number) => Math.hypot(d.axis === 'x' ? Math.max(0, d.hx - x, x - d.hx - n) : x - d.hx, d.axis === 'z' ? Math.max(0, d.hz - z, z - d.hz - n) : z - d.hz);
      if (closing && ([...this.sim.zombies].some(z => off(z.x, z.z) < 0.5) || [...this.sim.players.values()].some(p => p.alive && off(p.x, p.z) < 0.4) || d.cells.some(c => this.sim.cars.some(q => !this.sim.garage.gone(q) && this.sim.garage.side(q, cellX(c), cellZ(c)) < 0.3)))) return;
      d.target = closing ? 0 : 1;
    } else if (closing) {
      // Don't close through somebody standing in the frame.
      const bx = cellX(d.cells[0]) / 2 + cellX(d.cells[d.cells.length - 1]) / 2, bz = cellZ(d.cells[0]) / 2 + cellZ(d.cells[d.cells.length - 1]) / 2;
      for (const z of this.sim.zombies) if (Math.hypot(z.x - bx, z.z - bz) < 0.6) return;
      for (const p of this.sim.players.values()) if (p.alive && Math.hypot(p.x - bx, p.z - bz) < 0.5) return;
      d.target = 0;
    } else {
      const side = d.axis === 'x' ? pz - d.hz : px - d.hx;
      d.target = (d.axis === 'x' ? Math.sign(side || 1) : -Math.sign(side || 1)) * 1.65;
    }
    d.col?.setCollisionGroups(d.target === 0 ? GROUPS.wall : GROUPS.doorOpen);
    this.sim.nav.touch(d.cells); this.moved.doors.add(d.id);
    this.sim.emit({ t: 'door', x: d.roll ? (d.hx + cellX(d.cells[d.cells.length - 1])) / 2 : d.hx, z: d.roll ? (d.hz + cellZ(d.cells[d.cells.length - 1])) / 2 : d.hz, open: !closing, roll: d.roll || undefined });
    this.sim.noise(d.hx, d.hz, d.roll ? 16 : 5);
  }
  damageDoor(d: Door, dmg: number, dx: number, dz: number) {
    if (!d.alive) return;
    d.hp -= dmg;
    // Planks splinter off one by one as the door weakens.
    while (d.braces > 0 && d.hp < d.maxHp - outer(d)) {
      const mat: Mat = d.plates ? 'metal' : 'wood'; d.maxHp -= outer(d); d.braces--; if (d.plates) d.plates--; this.moved.doors.add(d.id);
      const e = d.cells[d.cells.length - 1], cx = (cellX(d.cells[0]) + cellX(e)) / 2, cz = (cellZ(d.cells[0]) + cellZ(e)) / 2;
      this.sim.spawnDebris(cx, 1.2, cz, d.axis === 'x' ? 0.5 : 0.03, 0.08, d.axis === 'x' ? 0.03 : 0.5, mat, dx * 2, 1, dz * 2);
      this.sim.emit({ t: 'break', x: cx, y: 1.2, z: cz, mat, size: 0.6 }); this.sim.emit({ t: 'brace', d });
      this.sim.nav.touch(d.cells);
    }
    if (d.hp > 0) { this.wearDoor(d); return; }
    d.alive = false; this.moved.doors.add(d.id);
    const yaw = this.doorYaw(d);
    for (let i = 0; i < 6; i++) {
      const u = (i % 2 ? 0.75 : 0.25) * d.cells.length * CELL, y = 0.32 + Math.floor(i / 2) * 0.64;
      this.sim.spawnDebris(d.hx + Math.cos(yaw) * u, y, d.hz - Math.sin(yaw) * u, 0.23, 0.3, 0.03, d.mat, dx * 3, 0.8, dz * 3, yaw);
    }
    this.dropDoor(d);
    this.sim.emit({ t: 'break', x: d.hx, y: 1, z: d.hz, mat: d.mat, size: 1.6 });
    this.sim.noise(d.hx, d.hz, 14);
  }

  private dropDoor(d: Door) {
    if (d.col) { this.sim.untag(d.col); this.sim.world.removeRigidBody(d.body!); d.col = d.body = null; }
    this.sim.nav.touch(d.cells);
  }
  // --- what the server says happened, applied to a client's copy ---
  setDoor(d: Door, target: number, braces: number, alive: boolean, wear = 0, plates = 0, lock = 0) {
    if (d.target !== target) { d.target = target; d.col?.setCollisionGroups(target === 0 ? GROUPS.wall : GROUPS.doorOpen); }
    d.braces = braces; d.wear = wear; d.plates = plates; d.lock = lock as Door['lock'];
    if (d.alive && !alive) { d.alive = false; this.dropDoor(d); } else this.sim.nav.touch(d.cells);
    this.sim.emit({ t: 'brace', d });
  }
  setWindow(w: Window, glass: boolean, boards: (0 | [number, number, number, number])[]) {
    if (w.glass && !glass) { w.glass = false; if (w.glassCol) { this.sim.untag(w.glassCol); w.glassCol = null; } }
    boards.forEach((b, i) => {
      const o = w.boards[i] ??= { hp: BOARD_HP, wear: 0, alive: false, metal: false, col: null, y: 0, tilt: 0 };
      o.alive = !!b; if (b) { o.y = b[0]; o.tilt = b[1]; o.wear = b[2]; }
      if (b && o.metal !== !!b[3]) { o.metal = !!b[3]; this.recover(w, o); } else this.boardCollider(w, o);
    });
    this.sim.nav.touch(w.cells); this.sim.emit({ t: 'window', w });
  }
  /** Take a block out of the world, with no consequences. */
  dropBlock(b: Block) {
    b.alive = false;
    if (b.col) { this.sim.untag(b.col); b.col = null; }
    this.cells.get(b.cell)![b.row] = null; this.sim.nav.touch([b.cell]);
  }

  /** Is there damage in this bit of wall worth mending? Only where it stands on the ground. */
  holed(c: number) { const l = this.plan.get(c); return !!l && !this.sim.floors.bars.has(c) && l[0]?.row === 0 && l.some(b => !b.alive || b.hp < b.maxHp * 0.7); }
  /** Put a column of wall back as it was. */
  mend(c: number) {
    const l = this.plan.get(c); if (!l) return;
    for (const b of l) {
      b.hp = b.maxHp; if (b.alive) continue;
      b.alive = true; this.cells.get(c)![b.row] = b; if (this.sim.stream.at(b.x, b.z).active) this.setBlockActive(b, true);
      const s = this.structures[b.sid]; if (s.roof && !s.roof.gone) s.ring++;
    }
    this.sim.nav.touch([c]); this.sim.emit({ t: 'blockFix', c });
  }
  damageBlock(b: Block, dmg: number, dx = 0, dz = 0) {
    if (!b.alive) return;
    b.hp -= dmg;
    if (b.hp <= 0) this.breakBlock(b, dx, dz, false);
    else this.sim.emit({ t: 'blockHurt', b });
  }
  breakBlock(b: Block, dx: number, dz: number, collapse: boolean) {
    if (!b.alive) return;
    this.dropBlock(b); this.lastBreak = b;
    const str = this.structures[b.sid];
    if (!str.dirty) { str.dirty = true; this.dirty.push(str); }
    if (str.roof && !str.roof.gone && --str.ring < str.roof.total * 0.62) { str.roof.gone = true; this.sim.emit({ t: 'roof', s: str }); this.sim.floors.collapse(str); }
    if (this.sim.auth) this.sim.floors.strain(str);
    const r = this.sim.rng;
    if (this.sim.headless) { /* clients throw their own rubble */ } else if (collapse) {
      this.sim.spawnDebris(b.x, b.y, b.z, b.hx * 0.96, b.hy * 0.96, b.hz * 0.96, b.mat, r.range(-0.4, 0.4), 0, r.range(-0.4, 0.4));
    } else {
      const along = b.hx >= b.hz;
      for (let i = 0; i < 3; i++) {
        const o = (i - 1) * 0.16;
        this.sim.spawnDebris(b.x + (along ? o : 0), b.y + r.range(-0.1, 0.1), b.z + (along ? 0 : o),
          (along ? 0.075 : b.hx) * r.range(0.6, 1), b.hy * r.range(0.35, 0.75), (along ? b.hz : 0.075) * r.range(0.6, 1),
          b.mat, dx * r.range(1.5, 4) + r.range(-0.7, 0.7), r.range(0, 1.8), dz * r.range(1.5, 4) + r.range(-0.7, 0.7));
      }
    }
    const w = this.windowAt.get(b.cell);
    if (w) { // Losing the frame takes the pane and planks with it.
      this.breakGlass(w, dx, dz);
      for (const bd of w.boards) this.damageBoard(w, bd, 1e9, dx, dz);
    }
    this.sim.emit({ t: 'blockBreak', b, collapse, dx, dz });
  }

  /** Blocks hold if they connect to the ground with at most 3 cells of sideways span. */
  updateSupport() {
    if (!this.sim.auth) { for (const s of this.dirty) s.dirty = false; this.dirty.length = 0; return; } // the server says what falls
    if (!this.dirty.length) return;
    const list = this.dirty; this.dirty = [];
    for (const s of list) this.settle(s);
  }
  private settle(s: Structure) {
    const best = new Map<Block, number>();
    const levels: Block[][] = [[], [], [], []];
    for (const id of s.cells) { const c = this.cells.get(id)!; if (c[0]) { levels[0].push(c[0]); best.set(c[0], 0); } }
    for (let d = 0; d < 4; d++) {
      const q = levels[d];
      for (let i = 0; i < q.length; i++) {
        const b = q[i];
        if (best.get(b)! < d) continue;
        const visit = (cell: number, row: number, nd: number) => {
          if (nd > 3) return;
          const n = this.cells.get(cell)?.[row];
          if (!n || n.sid !== s.id) return;
          const o = best.get(n);
          if (o === undefined || o > nd) { best.set(n, nd); levels[nd].push(n); }
        };
        visit(b.cell, b.row + 1, d);
        visit(b.cell, b.row - 1, d + 1);
        visit(b.cell + 1, b.row, d + 1); visit(b.cell - 1, b.row, d + 1);
        visit(b.cell + STRIDE, b.row, d + 1); visit(b.cell - STRIDE, b.row, d + 1);
      }
    }
    let n = 0;
    for (const id of s.cells) for (const b of [...this.cells.get(id)!]) if (b && !best.has(b)) { this.breakBlock(b, 0, 0, true); n++; }
    if (n) { const f = this.lastBreak; this.sim.emit({ t: 'collapse', n, x: f.x, z: f.z }); }
    this.dirty = this.dirty.filter(d => d !== s); s.dirty = false;
  }

  update(dt: number) {
    for (const d of this.doors) {
      if (!d.alive || d.open === d.target) continue;
      const step = (d.roll ? 1.5 : 5) * dt;
      d.open = d.open < d.target ? Math.min(d.target, d.open + step) : Math.max(d.target, d.open - step);
      this.setDoorRot(d);
    }
    this.updateSupport();
  }

  /** Which way a low wall runs. */
  vaultAxis(c: number): Axis { const b = this.sim.builds.bag(c); return b ? (b.turn ? 'z' : 'x') : this.cells.get(c)!.find(Boolean)!.axis; }
  /** What stands in this cell, from a walker's point of view. */
  obstacle(c: number): 'free' | 'solid' | 'wall' | 'vault' | 'door' | 'boards' {
    if (this.solid.has(c)) return 'solid';
    const d = this.doorAt.get(c);
    if (d && d.alive && d.target === 0) return 'door';
    if (this.sim.builds.bag(c)) return 'vault';
    const col = this.cells.get(c);
    const w = this.windowAt.get(c);
    if (w && this.boardCount(w) > 0) return 'boards';
    if (!col) return 'free';
    if (col[2] || col[3]) return 'wall';
    if (col[0] || col[1]) { const b = (col[0] || col[1])!; return b.axis === '+' ? 'wall' : 'vault'; }
    return 'free';
  }
}
