import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../render/assets.ts';
import { Face } from './face.ts';
import { Sway } from './sway.ts';

type Clip = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land';
const NAMES: Clip[] = ['idle', 'walk', 'run', 'jump', 'fall', 'land'];
export interface Motion { speed: number; grounded: boolean; swimming: boolean; vy: number; jumped: boolean; landed: boolean }

/** ground speed (m/s) at which the clip's feet do not slide */
const WALK = 1.55, RUN = 4.6;

export class Character {
  readonly root = new THREE.Group();
  private mixer!: THREE.AnimationMixer;
  /** rides an animal: the legs hold on to it while the arms do as they please */
  sit = false;
  /** height of the hips above the feet */
  hips = 1;
  private seat?: { hips: THREE.Object3D; at: THREE.Vector3; turn: THREE.Quaternion; legs: THREE.Object3D[][] };
  private act = {} as Record<Clip, THREE.AnimationAction>;
  private w: Record<Clip, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0, land: 0 };
  private air = 0;
  private landT = 9;
  /** gestures and forms beyond locomotion; empty when the model has none */
  private moves = new Map<string, THREE.AnimationAction>();
  private cur?: THREE.AnimationAction;
  private old: { a: THREE.AnimationAction; w: number }[] = [];
  private blend = 0;
  face?: Face;
  private own?: THREE.Material;
  private sway?: Sway;

  /** `copy`: another body of a hero that is already in use */
  static async load(assets: Assets, name: string, copy = false) {
    const c = new Character(), { scene: model, animations } = await assets.model(`heroes/${name}`), scene = copy ? clone(model) : model;
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      const m = o.material as THREE.MeshStandardMaterial;
      m.metalness = Math.min(m.metalness, 0.4); m.envMapIntensity = 0.9;
    });
    const face = scene.getObjectByName('Face');
    if (face instanceof THREE.Mesh && copy) c.own = face.material = (face.material as THREE.Material).clone();
    if (face instanceof THREE.Mesh) c.face = new Face(face);
    c.root.add(scene); c.sway = new Sway(c.root);
    c.mixer = new THREE.AnimationMixer(scene);
    for (const n of NAMES) {
      const clip = animations.find((a) => a.name === n);
      if (!clip) throw new Error(`${name}: clip "${n}" missing`);
      const a = (c.act[n] = c.mixer.clipAction(clip));
      if (n === 'jump' || n === 'land') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0);
    }
    for (const clip of animations) if (!(NAMES as string[]).includes(clip.name)) c.moves.set(clip.name, c.mixer.clipAction(clip));
    c.mixer.update(0); c.root.updateMatrixWorld(true);
    const bone = (n: string) => scene.getObjectByName(`bone_${n}`)!, hips = bone('Hips');
    c.seat = { hips, at: hips.position.clone(), turn: hips.quaternion.clone(), legs: ['Left', 'Right'].map((s) => [`${s}LegUpper`, `${s}Leg`, `${s}Ankle`, `${s}Toe`].map(bone)) }; c.hips = hips.getWorldPosition(new THREE.Vector3()).y - 0.09;
    return c;
  }

  /** geometry and textures stay: they are shared by every body of the hero */
  dispose() { this.mixer.stopAllAction(); this.own?.dispose(); this.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); }); }

  can(name: string) { return this.moves.has(name); }
  get move() { return this.cur?.getClip().name; }
  get moveTime() { return this.cur?.time ?? 0; }
  seek(time: number) { if (this.cur) this.cur.time = time; }

  /** play a gesture once (or in a loop) on top of locomotion; it fades out by itself */
  play(name: string, loop = false) {
    const a = this.moves.get(name);
    if (!a) return;
    if (this.cur) this.old.push({ a: this.cur, w: this.blend });
    this.old = this.old.filter((o) => o.a !== a);
    this.cur = a; this.blend = this.old.length ? 0 : this.blend;
    a.reset().setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity).play(); a.clampWhenFinished = true;
  }

  stop() { if (this.cur) { this.old.push({ a: this.cur, w: this.blend }); this.cur = undefined; this.blend = 0; } }

  /** share left for locomotion */
  private layer(dt: number) {
    if (this.cur && this.cur.loop === THREE.LoopOnce && this.cur.time > this.cur.getClip().duration - 0.16) this.stop();
    this.blend = this.cur ? Math.min(1, this.blend + dt * 7) : 0;
    let rest = 1 - ease(this.blend);
    this.cur?.setEffectiveWeight(1 - rest);
    for (const o of this.old) { o.w -= dt * 5; const w = Math.min(rest, ease(Math.max(0, o.w))); o.a.setEffectiveWeight(w); rest -= w; if (o.w <= 0) o.a.stop(); }
    this.old = this.old.filter((o) => o.w > 0);
    return rest;
  }

  update(dt: number, m: Motion) {
    const t: Record<Clip, number> = { idle: 0, walk: 0, run: 0, jump: 0, fall: 0, land: 0 };
    if (m.jumped) this.act.jump.reset().play();
    if (m.landed && this.air > 0.35) { this.landT = 0; this.act.land.reset().play(); }
    this.air = m.grounded || m.swimming ? 0 : this.air + dt;
    this.landT += dt;
    if (m.swimming) { t.walk = Math.min(1, m.speed / 1.2); t.fall = 1 - t.walk; }
    else if (!m.grounded && (this.air > 0.12 || m.vy > 1)) t[m.vy > -1.5 ? 'jump' : 'fall'] = 1;
    else {
      const r = THREE.MathUtils.clamp((m.speed - WALK * 1.25) / (RUN * 0.72 - WALK * 1.25), 0, 1), g = THREE.MathUtils.clamp(m.speed / 0.7, 0, 1);
      t.idle = 1 - g; t.walk = g * (1 - r); t.run = g * r;
      const l = 1 - THREE.MathUtils.smoothstep(this.landT, 0.12, 0.42);
      if (l > 0 && m.speed < 3) { for (const n of NAMES) t[n] *= 1 - l; t.land = l; }
    }
    // keep both gaits in phase
    const walk = this.act.walk, run = this.act.run, dw = walk.getClip().duration, dr = run.getClip().duration;
    const rate = THREE.MathUtils.lerp(m.speed / WALK / dw, m.speed / RUN / dr, t.run / Math.max(1e-3, t.walk + t.run));
    const cyc = THREE.MathUtils.clamp(m.swimming ? 0.7 : rate, 0.35, 2.1);
    walk.timeScale = cyc * dw; run.timeScale = cyc * dr;
    if (this.w.run > this.w.walk) walk.time = (run.time / dr) * dw; else run.time = (walk.time / dw) * dr;
    const k = 1 - Math.exp(-dt * 11), share = this.layer(dt);
    for (const n of NAMES) { this.w[n] += (t[n] - this.w[n]) * k; this.act[n].setEffectiveWeight(this.w[n] < 0.002 ? 0 : this.w[n] * share); }
    this.face?.update(dt);
    this.mixer.update(dt);
    if (this.sit) this.ride();
    this.sway?.update(dt);
  }

  /** thighs around the animal, shins down, toes ahead */
  private ride() {
    const { hips, at, turn, legs } = this.seat!;
    hips.position.copy(at); hips.quaternion.copy(turn); this.root.updateWorldMatrix(true, true); this.root.getWorldQuaternion(_turn);
    legs.forEach((leg, i) => {
      const side = i ? -1 : 1;
      for (const [k, v] of ([[side * 0.62, -0.5, 0.6], [side * 0.12, -0.97, -0.2], [side * 0.2, -0.35, 0.9]] as const).entries()) {
        leg[k].getWorldPosition(_a); leg[k + 1].getWorldPosition(_b).sub(_a).normalize();
        _q.setFromUnitVectors(_b, _a.set(v[0], v[1], v[2]).normalize().applyQuaternion(_turn)).multiply(leg[k].getWorldQuaternion(_p));
        leg[k].quaternion.copy(leg[k].parent!.getWorldQuaternion(_p).invert().multiply(_q)); leg[k].updateWorldMatrix(false, true);
      }
    });
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _turn = new THREE.Quaternion();
const ease = (x: number) => x * x * (3 - 2 * x);
