import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Movement } from '../managers/PlayerPositionTracker.ts';
import type { Assets } from './assets.ts';
import { dress } from './garment.ts';

export const HEROES = ['elf', 'phoenix'] as const;
export type Hero = (typeof HEROES)[number];
const ROBE: Record<Hero, [cloth: number, trim: number]> = { elf: [0x2c5a49, 0xb48a3c], phoenix: [0x6d1a1c, 0xc9973f] };
type Clip = 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'land';
const CLIPS: Clip[] = ['idle', 'walk', 'run', 'jump', 'fall', 'land'];
/** speed at which the feet do not slide */
const WALK = 1.55, RUN = 4.6;
export interface Pose { movement: Movement; speed: number; /** climb rate */ vy: number; jumped?: boolean; landed?: boolean }

/** A hero model with blended locomotion, used for the player, other players and villagers. */
export class Character {
  readonly root = new THREE.Group(); private body = new THREE.Group(); private mixer: THREE.AnimationMixer; private act = {} as Record<Clip, THREE.AnimationAction>; private w: Record<Clip, number> = { idle: 1, walk: 0, run: 0, jump: 0, fall: 0, land: 0 }; private landing = 9; private tilt = 0; private legs: THREE.Object3D[][] = []; private time = Math.random() * 9;

  static async load(a: Assets, name: Hero) { const g = await a.model(`heroes/${name}`); if (!g.scene.userData.dressed) { g.scene.userData.dressed = true; dress(g.scene, ...ROBE[name]); } return new Character(clone(g.scene), g.animations); }
  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root.add(this.body); this.body.add(model); this.mixer = new THREE.AnimationMixer(model);
    model.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; const m = o.material as THREE.MeshStandardMaterial; m.metalness = Math.min(m.metalness, 0.4); } });
    for (const n of CLIPS) { const c = clips.find((q) => q.name === n); if (!c) throw new Error(`clip ${n} is missing`); const a = (this.act[n] = this.mixer.clipAction(c)); if (n === 'jump' || n === 'land') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } a.play().setEffectiveWeight(n === 'idle' ? 1 : 0); }
    this.legs = ['Left', 'Right'].map((s) => [`${s}LegUpper`, `${s}Leg`, `${s}Ankle`].map((b) => model.getObjectByName(`bone_${b}`)).filter((b): b is THREE.Object3D => !!b));
  }

  update(dt: number, p: Pose) {
    const t: Record<Clip, number> = { idle: 0, walk: 0, run: 0, jump: 0, fall: 0, land: 0 }, m = p.movement; this.time += dt;
    if (p.jumped) this.act.jump.reset().play(); if (p.landed) { this.landing = 0; this.act.land.reset().play(); } this.landing += dt;
    if (m === 'swim') { t.walk = Math.min(1, p.speed / 1.5); t.fall = 1 - t.walk; } else if (m === 'climb') t.walk = 1; else if (m === 'fly') { t.fall = Math.min(0.55, 0.2 + p.speed / 50); t.idle = 1 - t.fall; } else if (m === 'jump') t.jump = 1; else if (m === 'fall') t.fall = 1; else if (m === 'ride') t.idle = 1;
    else { const r = THREE.MathUtils.clamp((p.speed - 1.9) / 1.5, 0, 1), g = Math.min(1, p.speed / 0.7), l = p.speed < 3 ? 1 - THREE.MathUtils.smoothstep(this.landing, 0.12, 0.42) : 0; t.idle = (1 - g) * (1 - l); t.walk = g * (1 - r) * (1 - l); t.run = g * r * (1 - l); t.land = l; }
    const { walk, run } = this.act, dw = walk.getClip().duration, dr = run.getClip().duration, rate = m === 'climb' ? 1.1 : m === 'swim' ? 0.7 : THREE.MathUtils.clamp(THREE.MathUtils.lerp(p.speed / WALK / dw, p.speed / RUN / dr, t.run / Math.max(1e-3, t.walk + t.run)), 0.35, 2.3); walk.timeScale = rate * dw; run.timeScale = rate * dr; if (this.w.run > this.w.walk) walk.time = (run.time / dr) * dw; else run.time = (walk.time / dw) * dr;
    const k = 1 - Math.exp(-dt * 10); for (const n of CLIPS) { this.w[n] += (t[n] - this.w[n]) * k; this.act[n].setEffectiveWeight(this.w[n] < 0.003 ? 0 : this.w[n]); } this.mixer.update(dt);
    const lean = m === 'fly' ? Math.min(0.95, p.speed / 38) : m === 'swim' ? Math.min(1, p.speed) * 1.15 : m === 'climb' ? 0.25 : 0; this.tilt += (lean - this.tilt) * (1 - Math.exp(-dt * 5)); this.body.rotation.x = this.tilt; this.body.position.y = (m === 'swim' ? 0.35 : 0) + (m === 'fly' ? Math.sin(this.time * 1.6) * 0.07 : 0);
    if (m === 'ride') this.sit();
  }
  /** thighs forward around the horse */
  private sit() { this.root.updateWorldMatrix(true, true); this.root.getWorldQuaternion(_r); this.legs.forEach((l, i) => { const s = i ? -1 : 1; if (l.length < 3) return; for (const [k, v] of [[s * 0.62, -0.5, 0.6], [s * 0.12, -0.97, -0.2]].entries()) { l[k].getWorldPosition(_a); l[k + 1].getWorldPosition(_b).sub(_a).normalize(); _q.setFromUnitVectors(_b, _a.set(v[0], v[1], v[2]).normalize().applyQuaternion(_r)).multiply(l[k].getWorldQuaternion(_p)); l[k].quaternion.copy(l[k].parent!.getWorldQuaternion(_p).invert().multiply(_q)); l[k].updateWorldMatrix(false, true); } }); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); }); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _r = new THREE.Quaternion();

const GAIT: Record<string, [walk: number, run: number, scale: number]> = { horse: [1.8, 10, 1], stag: [1.9, 10, 1], wolf: [2.2, 11, 1], monitor: [2, 9, 1], lizard: [1.3, 6, 0.9], roc: [2, 9, 1], crane: [1, 1, 0.62] };
export class Beast {
  readonly root = new THREE.Group(); private mixer: THREE.AnimationMixer; private act: Record<string, THREE.AnimationAction> = {}; private g: [number, number, number]; private air = 0;
  static async load(a: Assets, type: string) { const g = await a.model(`companions/${type}`); return new Beast(clone(g.scene), g.animations, type); }
  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], type: string) { this.g = GAIT[type] ?? [2, 9, 1]; model.scale.multiplyScalar(this.g[2]); this.root.add(model); model.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); this.mixer = new THREE.AnimationMixer(model); for (const c of clips) { this.act[c.name] = this.mixer.clipAction(c).play(); this.act[c.name].setEffectiveWeight(c.name === 'idle' ? 1 : 0); } }
  update(dt: number, speed: number, flying = false) { const [w, r] = this.g, { idle, walk, run, fly } = this.act, k = THREE.MathUtils.smoothstep(speed, w * 1.6, r * 0.55), g = Math.min(1, speed / 0.8); this.air += (Number(flying) - this.air) * (1 - Math.exp(-dt * 6)); const l = fly ? 1 - this.air : 1; idle?.setEffectiveWeight((1 - g) * l); walk?.setEffectiveWeight(g * (1 - k) * l); run?.setEffectiveWeight(g * k * l); fly?.setEffectiveWeight(1 - l); if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / w, 0.4, 2); if (run) run.timeScale = THREE.MathUtils.clamp(speed / r, 0.55, 1.4); this.mixer.update(dt); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); }); }
}
/** jade sword to stand on in flight */
export function flyingSword() {
  const plate = (pts: number[][], d: number, c: number, e = 0) => new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: d, bevelEnabled: true, bevelSize: d / 2, bevelThickness: d / 2, bevelSegments: 1 }).translate(0, 0, -d / 2).rotateX(PI2), new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.5, emissive: 0x2fb894, emissiveIntensity: e }));
  const g = new THREE.Group(); g.add(plate([[0, 1.35], [0.17, 1.02], [0.19, -0.62], [-0.19, -0.62], [-0.17, 1.02]], 0.04, 0xcfe9e4, 0.35), plate([[0, 1.2], [0.04, 1], [0.04, -0.6], [-0.04, -0.6], [-0.04, 1]], 0.06, 0x4fc7a6, 0.9), plate([[-0.38, -0.56], [0, -0.66], [0.38, -0.56], [0.3, -0.74], [-0.3, -0.74]], 0.08, 0xd9a441)); g.traverse((o) => { o.castShadow = true; }); return g;
}
const PI2 = Math.PI / 2;
