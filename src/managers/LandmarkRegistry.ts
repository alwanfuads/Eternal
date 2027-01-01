import { bearing } from '../world/coords.ts';
import { OPEN_WORLD } from '../world/constants.ts';
import type { Landmark } from '../world/landmarks.ts';
import { LANDMARKS, caveMouths, landmarkById } from '../world/landmarks.ts';
import type { LandmarkState } from '../world/discovery.ts';
import type { MapDiscoveryManager } from './MapDiscoveryManager.ts';

/** Access to the landmark database together with what this player knows about it. */
export class LandmarkRegistry {
  readonly all = LANDMARKS;
  readonly mouths = caveMouths;
  private discovery?: MapDiscoveryManager;
  link(d: MapDiscoveryManager) { this.discovery = d; }
  get(id: string) { return landmarkById.get(id); }
  state(l: Landmark): LandmarkState { return this.discovery?.known.state(l.id) ?? 'unknown'; }
  /** may be drawn on a map or chosen as a destination */
  visible(l: Landmark) { return OPEN_WORLD || this.state(l) !== 'unknown'; }
  /** a spirit gate that answers */
  open(l: Landmark) { return OPEN_WORLD || this.state(l) === 'reached'; }
  get known() { return LANDMARKS.filter((l) => this.visible(l)); }
  nearest(p: { x: number; y: number; z: number }) {
    let best: Landmark | undefined, d = Infinity;
    for (const l of LANDMARKS) { if (!this.visible(l)) continue; const q = Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z); if (q < d) { d = q; best = l; } }
    return best && { landmark: best, distance: d, bearing: bearing(p, best) };
  }
}
