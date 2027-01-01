import * as THREE from 'three';
import type { ChunkManager } from '../managers/ChunkManager.ts';
import type { CoordinatesManager } from '../managers/CoordinatesManager.ts';
import type { Player } from '../core/player.ts';
import { C, caveSpace } from '../world/caves.ts';
import { normalizeHeading, turn } from '../world/coords.ts';
import { groundHeight } from '../world/elevation.ts';

const RAD = Math.PI / 180;
/** Third-person camera: orbits the player, is pulled in by ground, cave walls and buildings, never turns the character. */
export class CameraRig {
  /** wanted view: heading and pitch in degrees, pitch < 0 looks down */ heading = 0; pitch = -12; distance = 6.5;
  private reach = 6.5; private eye = { x: 0, y: 0, z: 0 }; private first = true; private last = 0;
  private camera: THREE.PerspectiveCamera; private chunks: ChunkManager; private at = new THREE.Vector3();
  constructor(camera: THREE.PerspectiveCamera, chunks: ChunkManager) { this.camera = camera; this.chunks = chunks; }
  look(dx: number, dy: number) { this.heading = normalizeHeading(this.heading + dx); this.pitch = Math.max(-78, Math.min(62, this.pitch + dy)); if (dx || dy) this.last = 0; }
  zoom(k: number) { this.distance = Math.max(2.2, Math.min(22, this.distance * k)); }
  /** next update jumps instead of gliding */ snap() { this.first = true; }

  private free(x: number, y: number, z: number, under: boolean) {
    if (under) { const g = groundHeight(x, z); return caveSpace(x, z) ? C.inside > 0.5 && y > C.floor + 0.3 && y < C.ceiling - 0.3 : y > g + 0.35; }
    return y > groundHeight(x, z) + 0.35 && !this.chunks.blocked(x, y, z);
  }
  update(dt: number, p: Player, coords: CoordinatesManager) {
    const e = this.eye, q = p.position, up = p.mode === 'ride' ? 2.5 : 1.55, far = Math.hypot(q.x - e.x, q.y + up - e.y, q.z - e.z) > 30;
    if (this.first || far) { e.x = q.x; e.y = q.y + up; e.z = q.z; } else { const k = 1 - Math.exp(-dt * 22), v = 1 - Math.exp(-dt * 11); e.x += (q.x - e.x) * k; e.z += (q.z - e.z) * k; e.y += (q.y + up - e.y) * v; }
    // after a while without input the view swings softly behind a fast traveller
    this.last += dt; const go = Math.hypot(p.velocity.x, p.velocity.z); if (this.last > 2.5 && go > 5) { const h = Math.atan2(p.velocity.x, -p.velocity.z) / RAD, d = turn(this.heading, h); if (Math.abs(d) < 120) this.heading = normalizeHeading(this.heading + d * (1 - Math.exp(-dt * 0.7))); }
    const a = this.heading * RAD, c = Math.cos(this.pitch * RAD), dx = Math.sin(a) * c, dy = Math.sin(this.pitch * RAD), dz = -Math.cos(a) * c, want = this.distance * (p.mode === 'fly' ? 1.35 + Math.min(0.6, go / 90) : p.mode === 'ride' ? 1.3 : 1), under = p.layer === 'underground' && groundHeight(q.x, q.z) > q.y + 1.5;
    let d = want; for (let s = 0.5; s <= want + 0.3; s += 0.3) if (!this.free(e.x - dx * s, e.y - dy * s, e.z - dz * s, under)) { d = Math.max(0.5, s - 0.45); break; }
    this.reach = this.first || d < this.reach ? d : this.reach + (d - this.reach) * (1 - Math.exp(-dt * 3.5)); this.first = false;
    const r = this.reach; this.at.set(dx, dy, dz); coords.toRender({ x: e.x - dx * r, y: e.y - dy * r, z: e.z - dz * r }, this.camera.position); this.camera.lookAt(this.at.add(this.camera.position));
    const fov = 58 + (p.mode === 'fly' ? Math.min(10, go / 6) : 0); if (Math.abs(this.camera.fov - fov) > 0.1) { this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 3)); this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
  }
  /** too close to show the character */ get inside() { return this.reach < 0.9; }
}
