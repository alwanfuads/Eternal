/** Limits of movement. The client moves inside them, the server rejects what lies outside. */
import { PLAY_HALF, SKY_LIMIT } from './constants.ts';
import { C, caveSpace } from './caves.ts';
import { groundHeight } from './elevation.ts';
import { SPEED } from './path.ts';

export type Mode = 'foot' | 'ride' | 'fly';
export interface MoveSample { x: number; y: number; z: number; mode: Mode }
/** fastest horizontal speed of each mode, m/s */
/** what items and gear can add at most: a pill and mithril boots on foot, the same on the best mount, and the lion in the air */
export const BOOST: Record<Mode, number> = { foot: 1.84, ride: 1.84 * 1.25, fly: 1.27 }, SPRING = Math.SQRT2;
export const MAX_SPEED: Record<Mode, number> = { foot: SPEED.run * BOOST.foot, ride: SPEED.mount * BOOST.ride, fly: SPEED.flyFast * BOOST.fly };
export const MAX_RISE: Record<Mode, number> = { foot: 9.5 * SPRING, ride: 14 * SPRING, fly: 45 };

/**
 * Checks one reported step. `budget` is the time in seconds the player may still spend, so that a burst of delayed
 * packets is accepted but a steady excess is not. Returns the reason of a rejection.
 */
export function rejectMove(a: MoveSample, b: MoveSample, budget: number): string | undefined {
  if (![b.x, b.y, b.z].every(Number.isFinite)) return 'not a number';
  if (Math.abs(b.x) > PLAY_HALF + 1 || Math.abs(b.z) > PLAY_HALF + 1 || b.y > SKY_LIMIT + 5) return 'outside the world';
  const fast = Math.max(MAX_SPEED[a.mode], MAX_SPEED[b.mode]), d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d > fast * budget * 1.08 + 0.6) return 'too fast';
  // climbing adds height on steep ground faster than a jump does, falling is free
  const climb = Math.max(MAX_RISE[a.mode], MAX_RISE[b.mode]);
  if (b.y - a.y > climb * budget + d * 1.3 + 1.6) return 'rises too fast';
  const g = groundHeight(b.x, b.z);
  if (b.y < g - 1.8 && !(caveSpace(b.x, b.z) && b.y > C.floor - 1.5 && b.y < C.ceiling + 1)) return 'inside rock';
  return undefined;
}
