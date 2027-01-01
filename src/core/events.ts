import type { Landmark } from '../world/landmarks.ts';
import type { Route } from '../world/path.ts';
import type { Delta } from '../world/discovery.ts';
import type { Region } from '../world/geography.ts';
import type { PositionState } from '../managers/PlayerPositionTracker.ts';
import type { HeadingState } from '../managers/DirectionTracker.ts';
import type { CameraState } from '../managers/CameraTracker.ts';
import type { Waypoint } from '../managers/WaypointManager.ts';

/** everything modules tell each other; nobody reaches into another manager's private state */
export interface Events {
  /** at most 10 per second, only after the player really moved */ position: PositionState;
  /** character turned */ heading: HeadingState;
  /** camera turned */ camera: CameraState;
  region: { region: Region; first: boolean }; zone: { zone: string }; chunk: { id: string; cx: number; cz: number };
  waypoint: Waypoint | undefined; route: Route | undefined; routeFailed: { reason: string }; arrived: Waypoint;
  discovery: Delta; landmark: { landmark: Landmark; state: 'sighted' | 'reached' };
  rebase: { x: number; z: number }; toast: { text: string; tone?: 'gold' | 'warn' };
  /** the player was moved by the world: portal, server correction, developer teleport */ teleported: { x: number; y: number; z: number };
}

export class EventBus {
  private map = new Map<keyof Events, Set<(e: never) => void>>();
  on<K extends keyof Events>(type: K, fn: (e: Events[K]) => void): () => void {
    const s = this.map.get(type) ?? this.map.set(type, new Set()).get(type)!; s.add(fn as never);
    return () => s.delete(fn as never);
  }
  emit<K extends keyof Events>(type: K, e: Events[K]): void { this.map.get(type)?.forEach((fn) => (fn as (e: Events[K]) => void)(e)); }
}
