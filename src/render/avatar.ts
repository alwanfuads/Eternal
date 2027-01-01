import * as THREE from 'three';
import type { Movement } from '../managers/PlayerPositionTracker.ts';
import type { Mode } from '../world/movement.ts';
import type { Assets } from './assets.ts';
import { Beast, Character, flyingSword, type Hero } from './character.ts';

const SEAT = 1.28;
/** A traveller as others see it: hero, and the horse or sword that carries them. Used for the player and for everyone online. */
export class Avatar {
  readonly root = new THREE.Group(); private who: Character; private sword = flyingSword(); private horse?: Beast | 'loading'; private a: Assets;
  static async load(a: Assets, hero: Hero) { return new Avatar(a, await Character.load(a, hero)); }
  private constructor(a: Assets, who: Character) { this.a = a; this.who = who; this.sword.visible = false; this.root.add(who.root, this.sword); }
  async replace(hero: Hero) { const n = await Character.load(this.a, hero); this.who.dispose(); this.who = n; this.root.add(n.root); }
  update(dt: number, mode: Mode, movement: Movement, speed: number, vy: number, jumped = false, landed = false) {
    const ride = mode === 'ride' && movement !== 'swim'; if (ride && !this.horse) { this.horse = 'loading'; void Beast.load(this.a, 'horse').then((b) => { this.horse = b; this.root.add(b.root); }, () => { this.horse = undefined; }); }
    const h = this.horse instanceof Beast ? this.horse : undefined; if (h) { h.root.visible = ride; if (ride) h.update(dt, speed); } this.sword.visible = mode === 'fly'; this.who.root.position.y = ride && h ? SEAT : mode === 'fly' ? 0.06 : 0;
    this.who.update(dt, { movement: ride ? 'ride' : movement, speed, vy, jumped, landed });
  }
  dispose() { this.who.dispose(); if (this.horse instanceof Beast) this.horse.dispose(); this.root.removeFromParent(); }
}
