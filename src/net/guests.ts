import { RIDES } from '../game/journey.ts';
import { turn, yawToHeading } from '../world/coords.ts';
import type { Movement } from '../managers/PlayerPositionTracker.ts';
import type { Mode } from '../world/movement.ts';
import type { Mate, Pose } from './party.ts';

/** another player as the picture and the maps need it, whichever way they are connected */
export interface Friend { id: string; name: string; hero: string; x: number; y: number; z: number; h: number; mode: Mode; mv: Movement; speed: number; vy: number; ride: string; pet: string; move: string; moveTime: number; speaking?: boolean }
const rideOf = (k: string) => (Object.hasOwn(RIDES, k) ? RIDES[k as keyof typeof RIDES].where : undefined);

/** The players of the same world, glided towards what they send ten times a second. */
export class Guests {
  readonly all = new Map<string, Friend>();
  constructor(private floor: (x: number, z: number) => number) {}

  update(dt: number, mates: readonly Mate[]) {
    for (const id of this.all.keys()) if (!mates.some((m) => m.tab === id && m.here)) this.all.delete(id);
    for (const m of mates) {
      if (!m.here || !m.pose) continue; const p = m.pose; let f = this.all.get(m.tab);
      if (!f) this.all.set(m.tab, (f = { id: m.tab, name: m.name, hero: p.hero, x: p.x, y: p.y, z: p.z, h: yawToHeading(p.yaw), mode: 'foot', mv: 'idle', speed: 0, vy: 0, ride: '', pet: '', move: '', moveTime: 0 }));
      this.follow(dt, f, p, m.relayed); f.hero = p.hero; f.speaking = m.speaking;
    }
  }
  /** glide towards the last known place; jump there after a portal */
  private follow(dt: number, f: Friend, p: Pose, slow: boolean) {
    const k = 1 - Math.exp(-dt * (slow ? 0.9 : 10)), dx = p.x - f.x, dy = p.y - f.y, dz = p.z - f.z, left = Math.hypot(dx, dy, dz), where = rideOf(p.ride), flies = where === 'air';
    if (left > (slow ? 160 : 30)) { f.x = p.x; f.y = p.y; f.z = p.z; f.h = yawToHeading(p.yaw); } else { f.x += dx * k; f.y += dy * k; f.z += dz * k; }
    if (slow && !p.swimming && !flies) f.y = Math.max(f.y, Math.min(this.floor(f.x, f.z), Math.max(p.y, f.y) + 3)); // the way in between is a guess
    f.h += turn(f.h, slow && left > 1 ? yawToHeading(Math.atan2(dx, dz)) : yawToHeading(p.yaw)) * (slow ? 1 - Math.exp(-dt * 5) : k);
    f.speed = slow ? (left > 0.3 ? Math.min(p.ride ? 20 : 7, left * 0.9) : 0) : p.speed; f.vy = slow ? 0 : p.vy; f.ride = where ? p.ride : ''; f.pet = p.pet; f.move = slow ? '' : p.move; f.moveTime = p.moveTime;
    f.mode = flies ? 'fly' : where ? 'ride' : 'foot';
    f.mv = flies ? 'fly' : p.swimming || where === 'water' ? 'swim' : where ? 'ride' : !p.grounded && !slow ? (p.vy > 0 ? 'jump' : 'fall') : f.speed > 4.9 ? 'run' : f.speed > 0.25 ? 'walk' : 'idle';
  }
}
