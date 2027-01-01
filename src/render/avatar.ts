import * as THREE from 'three';
import type { Motion } from '../heroes/character.ts';
import { Character } from '../heroes/character.ts';
import { kitOf } from '../heroes/index.ts';
import type { Cue, Kit, Stage } from '../heroes/kit.ts';
import { Trail } from '../heroes/trail.ts';
import type { Movement } from '../managers/PlayerPositionTracker.ts';
import type { Mode } from '../world/movement.ts';
import type { Assets } from './assets.ts';
import { Companions, type Owner } from './companions.ts';

export interface Step { mode: Mode; movement: Movement; speed: number; vy: number; jumped?: boolean; landed?: boolean; /** ids of the mount and the pet, '' without one */ ride: string; pet: string }
/** A hero in the world with mount and pet, drawn by the files of the hero exactly as they are. `root` of the scene is measured in world metres. */
export class Avatar {
  c!: Character; kit!: Kit; readonly at = new THREE.Vector3(); yaw = 0; visible = true;
  readonly motion: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };
  private root: THREE.Object3D; private a: Assets; private with: Companions; private owner: Owner = { p: this.at, yaw: 0, speed: 0, ride: '', pet: '' };
  /** moves of other players: what they perform, with its effects */ private trail?: Trail; private clips = new Map<string, { cues: Cue[]; loop: boolean }>(); private move = ''; private moveTime = 0; private cueAt = 0;

  /** `copy`: another body of a hero that may already be in use */
  static async load(a: Assets, hero: string, root: THREE.Object3D, floor: (x: number, z: number) => number, copy = true) { const v = new Avatar(a, root, floor); await v.wear(hero, copy); return v; }
  private constructor(a: Assets, root: THREE.Object3D, floor: (x: number, z: number) => number) { this.a = a; this.root = root; this.with = new Companions(root, a, floor); }
  async wear(hero: string, copy = true) {
    const kit = kitOf(hero), c = await Character.load(this.a, kit.id, copy); this.c?.root.removeFromParent(); this.c?.dispose(); this.trail?.dispose(); this.trail = undefined; this.c = c; this.kit = kit; this.move = ''; this.root.add(c.root);
    this.clips = new Map([...kit.combo, ...kit.arts, ...kit.emotes].map((m) => [m.clip, { cues: m.cues, loop: 'loop' in m && !!m.loop }]));
  }
  get mounted() { return !!this.owner.ride; }
  /** how much higher than on foot the hero sits */ get saddle() { return this.owner.ride ? Math.max(0, this.c.root.position.y - this.at.y) : 0; }

  update(dt: number, s: Step) {
    const m = this.motion, o = this.owner, { c } = this, climbs = s.movement === 'climb'; o.ride = s.mode === 'foot' ? '' : s.ride; o.pet = s.pet; o.yaw = this.yaw; o.speed = s.speed;
    m.jumped = !o.ride && !!s.jumped; m.landed = !o.ride && !!s.landed; m.speed = o.ride ? 0 : climbs ? 1.5 : s.speed; m.vy = o.ride ? 0 : s.vy; m.swimming = !o.ride && s.movement === 'swim'; m.grounded = !!o.ride || (s.movement !== 'jump' && s.movement !== 'fall');
    c.root.position.copy(this.at); c.root.rotation.y = this.yaw; c.root.visible = this.visible; this.with.update(dt, o); this.with.carry(c, o); c.update(dt, m);
  }

  /** what another player performs, started at the same moment of the clip; `stage`: where its effects go */
  act(dt: number, move: string, time: number, stage?: Stage, scene?: THREE.Scene) {
    const { c, clips, kit } = this, clip = clips.get(move); if (!this.trail && scene) this.trail = new Trail(c, kit, scene);
    if (move !== this.move || time < this.moveTime - 0.3) { if (clip && (move !== this.move || !clip.loop)) { const again = move === this.move && c.move === move; if (!again) c.play(move, clip.loop); c.seek(again ? time : 0); this.cueAt = c.moveTime; } else if (!clip && c.move) c.stop(); }
    this.move = move; this.moveTime = time; this.trail?.update(dt, !!c.move && (kit.combo.some((q) => q.clip === c.move) || kit.arts.some((q) => q.clip === c.move)));
    if (!c.move || !clip) return; const t = c.moveTime, from = this.cueAt; this.cueAt = t;
    if (stage) for (const [at, run] of clip.cues) if (t >= from ? at > from && at <= t : at > from || at <= t) run(stage);
  }
  shift(x: number, z: number) { this.trail?.shift(x, z); }
  dispose() { this.with.remove(); this.trail?.dispose(); this.c.root.removeFromParent(); this.c.dispose(); }
}
