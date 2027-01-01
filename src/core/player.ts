import type { Movement } from '../managers/PlayerPositionTracker.ts';
import { PLAY_HALF, SKY_LIMIT, type Layer, type Vec3 } from '../world/constants.ts';
import { C, caveSpace } from '../world/caves.ts';
import { headingToYaw } from '../world/coords.ts';
import { fluidAt, groundHeight } from '../world/elevation.ts';
import type { Mode } from '../world/movement.ts';
import { SPEED, WALKABLE } from '../world/path.ts';
import { inDanger, safeSpot, supportAt, walkHeight } from '../world/query.ts';

export interface MoveInput { /** right, -1..1 */ x: number; /** forward, -1..1 */ y: number; run: boolean; jump: boolean; down: boolean }
/** pushes a body out of solid things */
export interface Obstacles { resolve(p: Vec3, radius: number): boolean }

const GRAVITY = 24, JUMP = 9, SWIM = 1.3;

/** The character as a body in the world. `position` is the single source of truth for where the player is. */
export class Player {
  readonly position: Vec3 = { x: 0, y: 0, z: 0 };
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  /** Three.js rotation.y; the model looks along +Z */ yaw = 0;
  mode: Mode = 'foot'; movement: Movement = 'idle'; layer: Layer = 'surface';
  /** height of what carries the player */ floor = 0;
  grounded = true;
  /** set for one frame */ jumped = false; landed = false;
  /** why the body was moved away from danger, read and cleared by the game */ rescued = '';
  private coyote = 0;
  /** multipliers of items and gear, of the mount, and of a move that is being performed */ haste = 1; spring = 1; swift = 1; pace = 1;
  /** water above the feet, negative on dry land */ depth = -1;
  obstacles?: Obstacles;

  /** `y` chooses between floors above one another; without it the open ground is used */
  place(x: number, z: number, y?: number, heading?: number) {
    const p = this.position; p.x = x; p.z = z; p.y = y ?? walkHeight(x, z); const s = supportAt(x, p.y + 0.3, z);
    if (this.mode !== 'fly' || p.y < s.y) p.y = Math.abs(p.y - s.y) < 4 || p.y < s.y ? s.y : p.y;
    this.floor = s.y; this.layer = s.layer; this.velocity.x = this.velocity.y = this.velocity.z = 0; this.grounded = p.y - s.y < 0.1;
    if (heading !== undefined) this.yaw = headingToYaw(heading);
  }

  setMode(m: Mode) { if (m === 'ride' && this.layer === 'underground') return false; this.mode = m; if (m === 'fly') { this.grounded = false; this.velocity.y = Math.max(this.velocity.y, 4); } return true; }

  /** `view`: compass direction of the camera in degrees, `pitch` in degrees above the horizon */
  update(dt: number, input: MoveInput, view: number, pitch: number) {
    const p = this.position, v = this.velocity, a = (view * Math.PI) / 180, sx = Math.sin(a), sz = -Math.cos(a);
    this.jumped = this.landed = false;
    let ix = input.x, iy = input.y; const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
    // forward is where the camera looks, right is 90° clockwise of it
    let dx = sx * iy - sz * ix, dz = sz * iy + sx * ix; const push = Math.min(1, il); if (push > 0.01) { const l = Math.hypot(dx, dz); dx /= l; dz /= l; } else dx = dz = 0;
    const fly = this.mode === 'fly', sink = this.mode === 'ride' ? 0.62 : SWIM, wet = fluidAt(p.x, p.z), deep = wet && wet.fluid === 'water' && wet.depth > SWIM + 0.15 && p.y < wet.level - sink + 0.35 && this.layer === 'surface';
    this.depth = wet && wet.fluid === 'water' && this.layer === 'surface' ? wet.level - p.y : -1;
    let speed = fly ? (input.run ? SPEED.flyFast : SPEED.fly) : deep && this.mode !== 'ride' ? SPEED.swim : this.mode === 'ride' ? (input.run ? SPEED.mount : SPEED.mount * 0.55) : input.run ? SPEED.run : SPEED.walk + (SPEED.run * 0.62 - SPEED.walk) * push;
    speed *= push * (fly ? this.swift : this.mode === 'ride' ? this.swift * this.haste : this.haste * this.pace);
    let climbing = false;
    if (!fly && !deep && push && this.grounded && this.layer === 'surface') {
      const ahead = (walkHeight(p.x + dx * 0.8, p.z + dz * 0.8) - p.y) / 0.8;
      if (ahead > WALKABLE && p.y - groundHeight(p.x, p.z) < 0.5) { if (this.mode === 'ride') speed = 0; else { climbing = true; speed = SPEED.climb / Math.sqrt(1 + ahead * ahead); } }
      else if (ahead > 0.25) speed *= 1 - 0.3 * Math.min(1, ahead);
    }
    const k = 1 - Math.exp(-dt * (climbing ? 30 : fly ? 3.2 : this.grounded ? 12 : 3)); v.x += (dx * speed - v.x) * k; v.z += (dz * speed - v.z) * k;
    if (push) { const want = Math.atan2(dx, dz); let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * (fly ? 5 : 11))); }

    // vertical speed
    if (fly) { const lift = (input.jump ? 1 : 0) - (input.down ? 1 : 0), dive = push && iy > 0.3 ? Math.sin((pitch * Math.PI) / 180) * speed * iy : 0; v.y += (lift * 18 + dive - v.y) * (1 - Math.exp(-dt * 4)); }
    else if (deep) { v.y += ((wet.level - sink - p.y) * 5 - v.y) * (1 - Math.exp(-dt * 9)); if (input.jump) v.y = Math.max(v.y, 2); }
    else { this.coyote = this.grounded ? 0.12 : this.coyote - dt; if (input.jump && this.coyote > 0) { v.y = JUMP * this.spring * (this.mode === 'ride' ? 1.15 : 1); this.grounded = false; this.coyote = 0; this.jumped = true; } else if (!this.grounded) v.y = Math.max(-55, v.y - GRAVITY * dt); }

    // horizontal move in steps short enough not to skip a wall or a ledge
    const n = Math.min(8, Math.max(1, Math.ceil((Math.hypot(v.x, v.z) * dt) / 0.35)));
    for (let i = 0; i < n; i++) this.step((v.x * dt) / n, (v.z * dt) / n);
    p.y += v.y * dt;

    const s = supportAt(p.x, p.y, p.z), was = this.grounded; this.floor = s.y; this.layer = s.layer;
    if (p.y > s.ceiling - 1.9) { p.y = Math.max(s.y, s.ceiling - 1.9); v.y = Math.min(0, v.y); }
    // stay on the ground when it falls away gently
    const snap = was && !fly && !deep && v.y <= 0.01 ? 0.25 + Math.hypot(v.x, v.z) * dt * 1.5 : 0;
    if (p.y <= s.y + snap && v.y <= 0.01 || p.y < s.y) { p.y = s.y; if (!was && v.y < -2) this.landed = true; v.y = Math.max(0, v.y); this.grounded = !fly || !push; if (fly) this.grounded = false; }
    else if (p.y > s.y + 0.02) this.grounded = false;
    if (fly && p.y > SKY_LIMIT) { p.y = SKY_LIMIT; v.y = Math.min(0, v.y); }

    if (this.layer === 'surface' && inDanger(p.x, p.y, p.z)) { const q = safeSpot(p.x, p.z), low = p.y < -85; this.place(q.x, q.z, q.y); this.rescued = low ? 'You fell out of the world and were set back.' : 'The lava throws you back. Cross it in flight or over a bridge.'; }

    const go = Math.hypot(v.x, v.z);
    this.movement = fly ? 'fly' : deep ? 'swim' : climbing ? 'climb' : !this.grounded ? (v.y > 0 ? 'jump' : 'fall') : this.mode === 'ride' ? 'ride' : go < 0.25 ? 'idle' : go > 4.9 ? 'run' : 'walk';
  }

  private step(dx: number, dz: number) {
    const p = this.position, x = p.x, z = p.z;
    p.x += dx; p.z += dz;
    p.x = Math.max(-PLAY_HALF, Math.min(PLAY_HALF, p.x)); p.z = Math.max(-PLAY_HALF, Math.min(PLAY_HALF, p.z));
    if (this.layer === 'underground' && groundHeight(p.x, p.z) > p.y + 1.5) {
      // cave walls: slide along them
      const free = (px: number, pz: number) => caveSpace(px, pz) && C.inside > 0.55 && C.ceiling - p.y > 1.7;
      if (!free(p.x, p.z)) { if (free(p.x, z)) p.z = z; else if (free(x, p.z)) p.x = x; else { p.x = x; p.z = z; if (caveSpace(x, z) && C.inside < 0.7) { p.x += C.nx * 0.1; p.z += C.nz * 0.1; } } }
    }
    this.obstacles?.resolve(p, 0.38);
  }
}
