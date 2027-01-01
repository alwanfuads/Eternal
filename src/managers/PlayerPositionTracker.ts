import type { EventBus } from '../core/events.ts';
import type { Player } from '../core/player.ts';
import type { Layer } from '../world/constants.ts';
import { worldToChunk } from '../world/coords.ts';
import { groundHeight } from '../world/elevation.ts';
import type { Landmark } from '../world/landmarks.ts';
import { biomeAt, placeAt } from '../world/query.ts';
import type { LandmarkRegistry } from './LandmarkRegistry.ts';

export type Movement = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'climb' | 'swim' | 'fly' | 'ride';
export interface PositionState {
  x: number; y: number; z: number;
  region: string; regionIndex: number; zone: string; biome: string; chunk: string;
  /** height of the terrain below or above the player */ ground: number;
  /** height over what carries the player; 0 when standing */ above: number;
  layer: Layer; movement: Movement;
  nearest?: { landmark: Landmark; distance: number; bearing: number };
}

/** Reads the transform of the player, never the map, and publishes what it means geographically. */
export class PlayerPositionTracker {
  readonly state: PositionState = { x: 0, y: 0, z: 0, region: '', regionIndex: 0, zone: '', biome: '', chunk: '', ground: 0, above: 0, layer: 'surface', movement: 'idle' };
  private player: Player; private bus: EventBus; private registry: LandmarkRegistry;
  private clock = 0; private place = 0; private far = { x: 1e9, z: 1e9 };

  constructor(player: Player, bus: EventBus, registry: LandmarkRegistry) { this.player = player; this.bus = bus; this.registry = registry; }

  update(dt: number, force = false) {
    this.clock += dt; this.place += dt;
    const p = this.player.position, s = this.state, moved = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) > 0.04 || this.player.movement !== s.movement;
    if (!force && (this.clock < 0.1 || !moved)) return;
    this.clock = 0;
    s.x = p.x; s.y = p.y; s.z = p.z; s.movement = this.player.movement; s.layer = this.player.layer; s.ground = groundHeight(p.x, p.z); s.above = Math.max(0, p.y - this.player.floor);
    const c = worldToChunk(p.x, p.z); if (c.id !== s.chunk) { s.chunk = c.id; this.bus.emit('chunk', c); }
    // names change slowly: twice a second, or at once after a jump across the map
    if (force || this.place > 0.5 || Math.hypot(p.x - this.far.x, p.z - this.far.z) > 40) {
      this.place = 0; this.far = { x: p.x, z: p.z };
      const q = placeAt(p.x, p.z); s.region = q.region.name; s.regionIndex = q.index; s.zone = q.zone; s.biome = biomeAt(p.x, p.y, p.z).name;
      s.nearest = this.registry.nearest(p);
    }
    this.bus.emit('position', s);
  }
}
