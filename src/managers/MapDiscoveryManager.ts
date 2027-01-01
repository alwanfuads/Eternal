import type { EventBus } from '../core/events.ts';
import type { PositionState } from './PlayerPositionTracker.ts';
import { Discovery, type Delta, type SavedDiscovery } from '../world/discovery.ts';
import { landmarkById } from '../world/landmarks.ts';
import { load, save } from '../core/storage.ts';

const KEY = 'eternal.discovery';

/**
 * Keeps the exploration record of the player.
 * Offline it applies the rules itself and stores the result on the device. Online the server applies the same rules to
 * positions it has verified; then this class only mirrors what the server sends and ignores its own findings.
 */
export class MapDiscoveryManager {
  readonly known = new Discovery();
  private bus: EventBus; private remote = false; private clock = 0; private dirty = false;

  constructor(bus: EventBus) {
    this.bus = bus;
    const s = load<SavedDiscovery>(KEY); if (s) try { this.known.load(s); } catch (e) { console.warn('saved map is unreadable, starting over', e); }
    bus.on('position', (p) => { if (!this.asleep) this.step(p); });
    addEventListener('pagehide', () => this.store());
  }
  get online() { return this.remote; }

  private step(p: PositionState) { if (this.remote) return; const d = this.known.visit(p.x, p.y, p.z, p.layer); if (d) this.announce(d); }

  /** the whole record as the server has it */
  adopt(s: SavedDiscovery) { this.store(); this.remote = true; this.known.load(s); this.bus.emit('discovery', { cells: [], sighted: [], reached: [] }); }
  /** adds what an account remembers from other devices */
  merge(s: SavedDiscovery) { if (this.remote) return; const d = new Discovery(); try { d.load(s); } catch { return; } const cells: number[] = []; for (let i = 0; i < d.cells.length * 8; i++) if (d.has(i) && !this.known.has(i)) cells.push(i); const delta = { cells, sighted: [...d.sighted], reached: [...d.reached] }; this.known.apply(delta); this.dirty = true; this.bus.emit('discovery', delta); }
  /** connection lost: go back to the record of this device */
  release() { if (!this.remote) return; this.remote = false; const s = load<SavedDiscovery>(KEY); if (s) this.known.load(s); this.bus.emit('discovery', { cells: [], sighted: [], reached: [] }); }
  fromServer(d: Delta) { if (!this.remote) return; this.known.apply(d); this.announce(d); }

  private announce(d: Delta) {
    this.dirty = true;
    for (const id of d.reached) { const l = landmarkById.get(id); if (l) this.bus.emit('landmark', { landmark: l, state: 'reached' }); }
    for (const id of d.sighted) { const l = landmarkById.get(id); if (l && !d.reached.includes(id)) this.bus.emit('landmark', { landmark: l, state: 'sighted' }); }
    this.bus.emit('discovery', d);
  }
  /** nothing is discovered before the game begins */ asleep = true;
  update(dt: number) { this.clock += dt; if (this.clock > 5) { this.clock = 0; this.store(); } }
  private store() { if (this.dirty && !this.remote) { save(KEY, this.known.save()); this.dirty = false; } }
  /** development only */
  revealAll() { const cells: number[] = []; for (let i = 0; i < this.known.cells.length * 8; i++) cells.push(i); this.known.apply({ cells, sighted: [...landmarkById.keys()], reached: [] }); this.bus.emit('discovery', { cells, sighted: [], reached: [] }); }
}
