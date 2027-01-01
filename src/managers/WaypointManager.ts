import type { EventBus } from '../core/events.ts';
import type { Landmark } from '../world/landmarks.ts';
import type { Entity } from '../world/spawns.ts';
import { walkHeight } from '../world/query.ts';

export interface Waypoint { kind: 'landmark' | 'custom' | 'npc' | 'resource' | 'player'; id: string; name: string; x: number; y: number; z: number; /** arrival distance */ radius: number }

/** The one selected destination. Everything that shows it listens to the `waypoint` event. */
export class WaypointManager {
  current?: Waypoint;
  private bus: EventBus;
  constructor(bus: EventBus) { this.bus = bus; }
  set(w: Waypoint | undefined) { this.current = w; this.bus.emit('waypoint', w); }
  clear() { this.set(undefined); }
  toLandmark(l: Landmark) { this.set({ kind: 'landmark', id: l.id, name: l.name, x: l.x, y: l.y, z: l.z, radius: Math.max(8, Math.min(60, l.radius * 0.4)) }); }
  /** the elevation always comes from the world; `y` is given for a floor above or below the surface */
  toPoint(x: number, z: number, y?: number) { this.set({ kind: 'custom', id: 'custom', name: 'Marker', x, z, y: y ?? walkHeight(x, z), radius: 8 }); }
  toEntity(e: Entity, p: { x: number; y: number; z: number }) { this.set({ kind: e.kind === 'npc' ? 'npc' : 'resource', id: e.id, name: e.name, x: p.x, y: p.y, z: p.z, radius: 4 }); }
  toPlayer(id: string, name: string, p: { x: number; y: number; z: number }) { this.set({ kind: 'player', id, name, x: p.x, y: p.y, z: p.z, radius: 6 }); }
  /** followed players move */
  move(id: string, p: { x: number; y: number; z: number }) { const c = this.current; if (c?.id === id) { c.x = p.x; c.y = p.y; c.z = p.z; } }
}
