import type { EventBus } from '../core/events.ts';
import type { Player } from '../core/player.ts';
import { compassName, headingOf, turn, yawToHeading } from '../world/coords.ts';

export interface HeadingState { /** where the character faces */ facing: number; facingName: string; /** where it is going; undefined when it stands */ moving?: number }

/** Direction of the character. The camera has its own tracker: turning it must not change these numbers. */
export class DirectionTracker {
  readonly state: HeadingState = { facing: 0, facingName: 'North' };
  private player: Player; private bus: EventBus;
  constructor(player: Player, bus: EventBus) { this.player = player; this.bus = bus; }
  update(force = false) {
    const s = this.state, f = yawToHeading(this.player.yaw), v = this.player.velocity, m = Math.hypot(v.x, v.z) > 0.3 ? headingOf(v.x, v.z) : undefined;
    if (!force && Math.abs(turn(s.facing, f)) < 0.25 && (m === undefined) === (s.moving === undefined) && (m === undefined || Math.abs(turn(s.moving!, m)) < 1)) return;
    s.facing = f; s.facingName = compassName(f); s.moving = m; this.bus.emit('heading', s);
  }
}
