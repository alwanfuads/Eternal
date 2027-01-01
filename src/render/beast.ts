import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from './assets.ts';

const GAIT: Record<string, [walk: number, run: number, scale: number]> = { horse: [1.8, 10, 1], stag: [1.9, 10, 1], wolf: [2.2, 11, 1], monitor: [2, 9, 1], lizard: [1.3, 6, 0.9], roc: [2, 9, 1], crane: [1, 1, 0.62] };
/** An animal of the wild. */
export class Beast {
  readonly root = new THREE.Group(); private mixer: THREE.AnimationMixer; private act: Record<string, THREE.AnimationAction> = {}; private g: [number, number, number]; private air = 0;
  static async load(a: Assets, type: string) { const g = await a.model(`companions/${type}`); return new Beast(clone(g.scene), g.animations, type); }
  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], type: string) { this.g = GAIT[type] ?? [2, 9, 1]; model.scale.multiplyScalar(this.g[2]); this.root.add(model); model.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } }); this.mixer = new THREE.AnimationMixer(model); for (const c of clips) { this.act[c.name] = this.mixer.clipAction(c).play(); this.act[c.name].setEffectiveWeight(c.name === 'idle' ? 1 : 0); } }
  update(dt: number, speed: number, flying = false) { const [w, r] = this.g, { idle, walk, run, fly } = this.act, k = THREE.MathUtils.smoothstep(speed, w * 1.6, r * 0.55), g = Math.min(1, speed / 0.8); this.air += (Number(flying) - this.air) * (1 - Math.exp(-dt * 6)); const l = fly ? 1 - this.air : 1; idle?.setEffectiveWeight((1 - g) * l); walk?.setEffectiveWeight(g * (1 - k) * l); run?.setEffectiveWeight(g * k * l); fly?.setEffectiveWeight(1 - l); if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / w, 0.4, 2); if (run) run.timeScale = THREE.MathUtils.clamp(speed / r, 0.55, 1.4); this.mixer.update(dt); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); }); }
}
