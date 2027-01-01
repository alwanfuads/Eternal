import * as THREE from 'three';
import type { Soundscape } from '../core/audio.ts';
import type { Mark, MarkOptions, Mote, MoteOptions, RGB, Spells } from '../fx/spells.ts';
import type { Eyes, Mouth } from './face.ts';

type Vec = readonly [number, number, number];

/** What a hero can do to the world around it. Positions are relative: metres to its left, up and forward. */
export class Stage {
  yaw = 0;
  readonly feet = new THREE.Vector3();
  constructor(readonly fx: Spells, readonly sound: Soundscape, private kick: (power: number) => void) {}

  at([left, up, ahead]: Vec, out = new THREE.Vector3()) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return out.set(this.feet.x + c * left + s * ahead, this.feet.y + up, this.feet.z - s * left + c * ahead);
  }

  /** `tilt`: pitch and roll in degrees of a slash that otherwise sweeps level around the hero */
  mark(kind: Mark, at: Vec, o: Omit<MarkOptions, 'turn'> & { tilt?: readonly [number, number] }) {
    const [pitch, roll] = o.tilt ?? [0, 0], d = Math.PI / 180;
    this.fx.mark(kind, this.at(at, _p), { ...o, turn: _q.setFromEuler(_e.set(pitch * d, this.yaw, roll * d, 'YXZ')) });
  }

  burst(kind: Mote, at: Vec, o: Omit<MoteOptions, 'push'> & { push?: Vec }) {
    const p = this.at(at, new THREE.Vector3());
    this.fx.burst(kind, p, { ...o, push: o.push && this.at(o.push, _p).sub(this.feet) });
  }

  /** a phoenix that leaves this place; `push` in metres per second to the left, up and forward, `pitch` in degrees upwards */
  bird(at: Vec, o: { size: number; life: number; push?: Vec; pitch?: number; beat?: number; wings?: boolean }) {
    this.fx.bird(this.at(at, new THREE.Vector3()), { ...o, turn: _q.setFromEuler(_e.set((-(o.pitch ?? 0) * Math.PI) / 180, this.yaw, 0, 'YXZ')), push: o.push && this.at(o.push, _p).sub(this.feet) });
  }

  shake(power: number) { this.kick(power); }
}

/** an effect at a moment of a clip, in seconds */
export type Cue = readonly [at: number, run: (s: Stage) => void];
export interface Strike { clip: string; next: number; swing: number[]; knock: number[]; push: readonly [from: number, to: number, speed: number]; cues: Cue[]; /** as the last strike: goes back [from, to] these seconds as long as the player strikes */ again?: readonly [from: number, to: number] }
/** where the camera is at a moment of an art: degrees around the hero with 0 in front, metres away, degrees above */
export type Shot = readonly [at: number, around: number, away: number, above: number];
export interface Art { label: string; /** path of its button */ icon?: string; clip: string; swing: number[]; cues: Cue[]; line?: string; shots?: readonly Shot[] }
export interface Emote { label: string; clip: string; loop?: boolean; cues: Cue[]; eyes?: Eyes; mouth?: Mouth; lines?: string[]; /** when the line is spoken */ at?: number }

/** Line ids for the moments a hero comments on. */
export interface Talk {
  strike: string[];
  win: string[];
  idle: string[];
  chat: string[][];
  places: Record<string, string>;
  /** next to the resident of Qingyun Peak */
  sage: string;
  /** emotes that show boredom, by their place in the list */
  fidgets: number[];
}

/** Everything that makes a hero different. One file per hero, see elf.ts and inosuke.ts. */
export interface Kit {
  id: string;
  name: string;
  gender: 'female' | 'male';
  color: RGB;
  /** light ribbons drawn while striking: a bone and the inner and outer edge of the ribbon in its space */
  ribbons: { bone: string; from: Vec; to: Vec }[];
  combo: Strike[];
  /** the first one has the big button */
  arts: Art[];
  emotes: Emote[];
  step(s: Stage, foot: number, running: boolean): void;
  leap(s: Stage): void;
  land(s: Stage, force: number): void;
  talk?: Talk;
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
