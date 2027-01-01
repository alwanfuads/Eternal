import * as THREE from 'three';
import type { EventBus } from '../core/events.ts';
import { CHUNK } from '../world/constants.ts';
import * as coords from '../world/coords.ts';

/** distance from the render origin at which everything is moved back */
const REBASE = 1024;

/**
 * Converts between spaces and owns the floating render origin.
 *
 * World positions are JavaScript doubles and never change meaning. Only the scene is shifted: `root` holds every
 * object at its world position and is itself moved by -origin, so the numbers that reach the GPU stay small.
 */
export class CoordinatesManager {
  readonly origin = { x: 0, z: 0 };
  /** parent of everything placed in world coordinates */
  readonly root = new THREE.Group();
  private bus: EventBus;
  readonly convert = coords;

  constructor(bus: EventBus) { this.bus = bus; this.root.name = 'world'; }

  /** call with the player position once per frame, before anything is placed */
  follow(x: number, z: number): boolean {
    if (Math.abs(x - this.origin.x) < REBASE && Math.abs(z - this.origin.z) < REBASE) return false;
    this.origin.x = Math.round(x / CHUNK) * CHUNK; this.origin.z = Math.round(z / CHUNK) * CHUNK;
    this.root.position.set(-this.origin.x, 0, -this.origin.z); this.root.updateMatrixWorld(true);
    this.bus.emit('rebase', { ...this.origin });
    return true;
  }

  toRender(p: { x: number; y: number; z: number }, out: THREE.Vector3) { return out.set(p.x - this.origin.x, p.y, p.z - this.origin.z); }
  toWorld(p: THREE.Vector3, out = { x: 0, y: 0, z: 0 }) { out.x = p.x + this.origin.x; out.y = p.y; out.z = p.z + this.origin.z; return out; }
}
