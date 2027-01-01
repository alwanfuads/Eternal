/** Rules of the shared world without any networking, so that tests can drive them directly. */
import { randomBytes, randomUUID } from 'node:crypto';
import { INTEREST, PROTOCOL, type FromClient, type FromServer, type Place, type Shot } from '../src/net/protocol.ts';
import { PLAY_HALF } from '../src/world/constants.ts';
import { worldToChunk } from '../src/world/coords.ts';
import { Discovery, type SavedDiscovery } from '../src/world/discovery.ts';
import { landmarkById, LANDMARKS } from '../src/world/landmarks.ts';
import { MAX_RISE, MAX_SPEED, rejectMove, type Mode } from '../src/world/movement.ts';
import { inDanger, safeSpot, supportAt, walkHeight } from '../src/world/query.ts';
import { chunkSpawns, type Entity } from '../src/world/spawns.ts';

export interface Saved { name: string; hero: string; at: Place; discovery: SavedDiscovery }
/** storage by secret token; the file name must not reveal the token */
export interface Store { load(token: string): Saved | undefined; save(token: string, s: Saved): void }
interface Player { id: string; token: string; name: string; hero: string; at: Place; epoch: number; /** seconds of movement still allowed */ budget: number; last: number; known: Discovery; visited: number; cell: string; sees: Set<string>; send: (m: FromServer) => void; faults: number; dirty: boolean }

const CELL = 256, HEROES = ['elf', 'phoenix', 'inosuke'], MODES = ['foot', 'ride', 'fly'], MOVES = ['idle', 'walk', 'run', 'jump', 'fall', 'climb', 'swim', 'fly', 'ride'], REGROW = 240;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v), word = (v: unknown): v is string => typeof v === 'string' && /^\w{1,24}$/.test(v);
const cellOf = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
export const START = (() => { const g = LANDMARKS.find((l) => l.category === 'portal' && l.region === 'celestial')!, x = g.x + 7, z = g.z + 11; return { x, y: walkHeight(x, z), z }; })();

export class World {
  readonly players = new Map<string, Player>(); private grid = new Map<string, Set<Player>>(); private taken = new Map<string, number>(); private store: Store; private dev: boolean; private now: () => number;
  constructor(store: Store, o: { dev?: boolean; now?: () => number } = {}) { this.store = store; this.dev = !!o.dev; const t0 = Date.now(); this.now = o.now ?? (() => (Date.now() - t0) / 1000 + 1); }

  join(m: Extract<FromClient, { t: 'hello' }>, send: (m: FromServer) => void): Player | undefined {
    if (m.v !== PROTOCOL) { send({ t: 'error', reason: 'This version of the game is out of date.' }); return undefined; }
    const old = typeof m.token === 'string' && /^[0-9a-f]{48}$/.test(m.token) ? this.store.load(m.token) : undefined, token = old ? m.token! : randomBytes(24).toString('hex');
    for (const p of this.players.values()) if (p.token === token) { p.send({ t: 'bye', reason: 'Signed in from another window.' }); this.leave(p); }
    const known = new Discovery(); if (old) known.load(old.discovery);
    const p: Player = { id: randomUUID().slice(0, 8), token, name: String(m.name ?? '').replace(/[^\p{L}\p{N} _'-]/gu, '').trim().slice(0, 20) || 'Traveller', hero: HEROES.includes(m.hero) ? m.hero : 'elf', at: old?.at ?? { ...START, h: 0, mode: 'foot', mv: 'idle' }, epoch: 0, budget: 1, last: this.now(), known, visited: 0, cell: '', sees: new Set(), send, faults: 0, dirty: true };
    this.players.set(p.id, p); this.place(p); const t = this.now(); for (const [id, at] of this.taken) if (t - at > REGROW) this.taken.delete(id);
    send({ t: 'welcome', id: p.id, token, time: t, at: p.at, epoch: 0, discovery: known.save(), dev: this.dev, taken: [...this.taken.keys()] }); this.look(p); return p;
  }
  leave(p: Player) { if (!this.players.delete(p.id)) return; this.grid.get(p.cell)?.delete(p); this.persist(p); for (const q of this.players.values()) if (q.sees.delete(p.id)) q.send({ t: 'gone', id: p.id }); }
  private place(p: Player) { const c = cellOf(p.at.x, p.at.z); if (c === p.cell) return; const old = this.grid.get(p.cell); old?.delete(p); if (old && !old.size) this.grid.delete(p.cell); p.cell = c; (this.grid.get(c) ?? this.grid.set(c, new Set()).get(c)!).add(p); }

  handle(p: Player, m: FromClient) {
    const t = this.now();
    if (m.t === 'move') {
      if (m.epoch !== p.epoch) return; // made before the last correction arrived
      if (!num(m.x) || !num(m.y) || !num(m.z) || !num(m.h) || !MODES.includes(m.mode) || !MOVES.includes(m.mv)) return this.fix(p, 'malformed');
      // time that has really passed, saved up for at most two seconds
      p.budget = Math.min(2, p.budget + (t - p.last)); p.last = t; const why = rejectMove(p.at, m, p.budget); if (why) return this.fix(p, why);
      // every metre costs time; a small debt is allowed for uneven clocks, a growing one is not
      const d = Math.hypot(m.x - p.at.x, m.z - p.at.z), best = (t: Record<Mode, number>) => Math.max(t[m.mode], t[p.at.mode]) * 1.08, cost = Math.max(d / best(MAX_SPEED), (m.y - p.at.y - d * 1.3) / best(MAX_RISE));
      if (p.budget - cost < -0.25) return this.fix(p, 'too fast'); p.budget -= Math.max(0, cost);
      p.at = { x: m.x, y: m.y, z: m.z, h: m.h, mode: m.mode, mv: m.mv, ...(word(m.move) && { move: m.move, moveTime: num(m.moveTime) ? Math.max(0, Math.min(60, m.moveTime!)) : 0 }), ...(word(m.ride) && { ride: m.ride }), ...(word(m.pet) && { pet: m.pet }) }; p.dirty = true; this.place(p); if (t - p.visited > 0.4) { p.visited = t; this.look(p); }
    } else if (m.t === 'portal') {
      const to = landmarkById.get(String(m.to)), from = LANDMARKS.find((l) => l.category === 'portal' && Math.hypot(l.x - p.at.x, l.y - p.at.y, l.z - p.at.z) < l.radius + 6);
      if (!from || !to || to.category !== 'portal' || !p.known.reached.has(to.id)) return p.send({ t: 'error', reason: 'This gate does not answer you yet.' });
      const x = to.x + 5, z = to.z + 9; this.move(p, x, supportAt(x, to.y + 3, z).y, z, to.name);
    } else if (m.t === 'rescue') {
      // the last report may be a few metres above the lava
      if (inDanger(p.at.x, p.at.y, p.at.z, 12)) { const q = safeSpot(p.at.x, p.at.z); this.move(p, q.x, q.y, q.z, 'Rescued'); }
    } else if (m.t === 'take') {
      const e = this.resource(String(m.id)); if (!e || t - (this.taken.get(e.id) ?? -1e9) < REGROW || Math.hypot(e.x - p.at.x, e.z - p.at.z, walkHeight(e.x, e.z) - p.at.y) > 7) return;
      this.taken.set(e.id, t); for (const q of this.players.values()) if (q === p || Math.hypot(q.at.x - e.x, q.at.z - e.z) < INTEREST) q.send({ t: 'taken', id: e.id, by: p.id });
    } else if (m.t === 'teleport') {
      if (!this.dev) return p.send({ t: 'error', reason: 'Teleporting is switched off on this server.' });
      if (num(m.x) && num(m.y) && num(m.z) && Math.abs(m.x) <= PLAY_HALF && Math.abs(m.z) <= PLAY_HALF) this.move(p, m.x, m.y, m.z, 'Developer teleport');
    }
  }
  private resource(id: string): Entity | undefined { const k = /^r(-?\d{1,3})_(-?\d{1,3})$/.exec(id); return k ? chunkSpawns(Number(k[1]), Number(k[2])).find((e) => e.id === id) : undefined; }
  private move(p: Player, x: number, y: number, z: number, reason: string) { p.at = { ...p.at, x, y, z, mv: 'idle' }; p.budget = 1; p.dirty = true; this.place(p); this.look(p); p.send({ t: 'fix', epoch: ++p.epoch, x, y, z, reason }); }
  private fix(p: Player, reason: string) { p.faults++; p.budget = Math.min(p.budget, 0.3); p.send({ t: 'fix', epoch: ++p.epoch, x: p.at.x, y: p.at.y, z: p.at.z, reason }); }
  /** exploration counts only from positions that passed the check above */
  private look(p: Player) { const a = p.at, d = p.known.visit(a.x, a.y, a.z, supportAt(a.x, a.y, a.z).layer); if (d) { p.dirty = true; p.send({ t: 'found', d }); } }

  /** everybody receives the players in the cells around them, not the whole world */
  tick() {
    const t = this.now(), R = Math.ceil(INTEREST / CELL);
    for (const p of this.players.values()) {
      const cx = Math.floor(p.at.x / CELL), cz = Math.floor(p.at.z / CELL), shots: Shot[] = [], now = new Set<string>();
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) for (const q of this.grid.get(`${cx + i},${cz + j}`) ?? []) { if (q === p || Math.hypot(q.at.x - p.at.x, q.at.z - p.at.z) > INTEREST * (p.sees.has(q.id) ? 1.1 : 1)) continue; now.add(q.id); if (!p.sees.has(q.id)) p.send({ t: 'who', id: q.id, name: q.name, hero: q.hero }); shots.push({ id: q.id, ...q.at }); }
      for (const id of p.sees) if (!now.has(id)) p.send({ t: 'gone', id }); p.sees = now; if (shots.length) p.send({ t: 'snap', time: t, p: shots });
    }
  }
  private persist(p: Player) { if (p.dirty) { this.store.save(p.token, { name: p.name, hero: p.hero, at: p.at, discovery: p.known.save() }); p.dirty = false; } }
  saveAll() { for (const p of this.players.values()) this.persist(p); }
  /** chunk ids that hold at least one player, for the status page */
  get busy() { return new Set([...this.players.values()].map((p) => worldToChunk(p.at.x, p.at.z).id)).size; }
}
