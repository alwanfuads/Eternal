import * as THREE from 'three';
import type { EventBus } from '../core/events.ts';
import { headingOf, turn } from '../world/coords.ts';

export interface CameraState { /** compass direction of the view */ heading: number; /** Three.js yaw, degrees */ yaw: number; /** above (+) or below (-) the horizon, degrees */ pitch: number }
const dir = new THREE.Vector3(), DEG = 180 / Math.PI;

/** Direction of the view, taken from the camera matrix itself. */
export class CameraTracker {
  readonly state: CameraState = { heading: 0, yaw: 0, pitch: 0 };
  private camera: THREE.Camera; private bus: EventBus;
  constructor(camera: THREE.Camera, bus: EventBus) { this.camera = camera; this.bus = bus; }
  update(force = false) {
    this.camera.getWorldDirection(dir);
    const s = this.state, h = headingOf(dir.x, dir.z), p = Math.asin(Math.max(-1, Math.min(1, dir.y))) * DEG;
    if (!force && Math.abs(turn(s.heading, h)) < 0.15 && Math.abs(s.pitch - p) < 0.15) return;
    s.heading = h; s.pitch = p; s.yaw = Math.atan2(-dir.x, -dir.z) * DEG; this.bus.emit('camera', s);
  }
}
