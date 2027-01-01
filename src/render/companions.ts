import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from './assets.ts';
import type { Character } from '../heroes/character.ts';

export interface Owner { /** where the owner stands, or the feet of the mount */ p: THREE.Vector3; yaw: number; /** m/s */ speed: number; /** '' when on foot */ ride: string; /** '' when sent home */ pet: string }

/** `seat`: hips of the rider, height and distance from the middle; none = stands on it. `walk`, `run`: speed at which the paws do not slide */
interface Beast { seat?: [y: number, z: number]; scale?: number; walk: number; run: number; flies?: boolean }
const BEASTS: Record<string, Beast> = {
  horse: { seat: [1.86, -0.05], walk: 1.8, run: 10 }, stag: { seat: [1.54, -0.15], walk: 1.9, run: 10 }, wolf: { seat: [1.62, -0.25], walk: 2.2, run: 11 }, monitor: { seat: [1.16, -0.1], walk: 2, run: 9 },
  roc: { seat: [2.66, -0.1], walk: 2, run: 9, flies: true }, lion: { seat: [1.64, -0.3], walk: 2, run: 10, flies: true },
  pup: { scale: 0.72, walk: 1.3, run: 6 }, lizard: { scale: 0.62, walk: 1.3, run: 6 }, crane: { scale: 0.62, walk: 1, run: 1, flies: true },
};

type Paint = [geometry: THREE.BufferGeometry, color: number];
/** one mesh out of coloured parts */
const paint = (parts: Paint[]) => mergeGeometries(parts.map(([g, color]) => {
  const f = g.index ? g.toNonIndexed() : g, n = f.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  f.deleteAttribute('uv'); f.setAttribute('color', new THREE.BufferAttribute(a, 3)); return f;
}));
const plate = (points: number[][], thick: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.5, bevelSize: thick * 0.5, bevelSegments: 1 }).translate(0, 0, -thick / 2).rotateX(Math.PI / 2);
const flyingSword = () => new THREE.Mesh(paint([
  [plate([[0, 1.35], [0.15, 1.02], [0.17, -0.62], [-0.17, -0.62], [-0.15, 1.02]], 0.035), 0xcfe9e4], [plate([[0, 1.2], [0.035, 1.0], [0.035, -0.6], [-0.035, -0.6], [-0.035, 1.0]], 0.055), 0x4fc7a6],
  [plate([[-0.36, -0.56], [0, -0.66], [0.36, -0.56], [0.3, -0.74], [-0.3, -0.74]], 0.07), 0xd9a441], [new THREE.CylinderGeometry(0.045, 0.05, 0.42, 12).rotateX(Math.PI / 2).translate(0, 0, -0.94), 0x5b2f22], [new THREE.SphereGeometry(0.075, 12, 8).translate(0, 0, -1.19), 0xd9a441],
]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.55, emissive: 0x2fb894, emissiveIntensity: 0.3 }));

/** An animal with its own body and clips. */
class Animal {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private act: Partial<Record<string, THREE.AnimationAction>> = {};
  private w = 0;
  private back?: THREE.Object3D;
  private seat = new THREE.Vector3();

  static async load(assets: Assets, id: string) { const { scene, animations } = await assets.model(`companions/${id}`); return new Animal(BEASTS[id], clone(scene), animations); }

  private constructor(readonly kind: Beast, body: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.root.rotation.order = 'YXZ'; body.scale.multiplyScalar(kind.scale ?? 1); this.root.add(body);
    body.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } if (/^(body|Spine_02)$/.test(o.name)) this.back = o; });
    this.mixer = new THREE.AnimationMixer(body);
    for (const c of clips) { const a = (this.act[c.name] = this.mixer.clipAction(c)); a.play().setEffectiveWeight(c.name === (kind.flies ? 'fly' : 'idle') ? 1 : 0); }
    this.mixer.update(0); this.root.updateMatrixWorld(true);
    if (kind.seat && this.back) this.back.worldToLocal(this.seat.set(0, ...kind.seat));
  }

  update(dt: number, speed: number, air: boolean) {
    const { idle, walk, run, fly } = this.act, k = this.kind, r = THREE.MathUtils.smoothstep(speed, k.walk * 1.6, k.run * 0.5), g = Math.min(1, speed / 0.8);
    this.w += (Number(air) - this.w) * (1 - Math.exp(-dt * 6));
    const land = fly ? 1 - this.w : 1;
    idle?.setEffectiveWeight((1 - g) * land); walk?.setEffectiveWeight(g * (1 - r) * land); run?.setEffectiveWeight(g * r * land); fly?.setEffectiveWeight(1 - land);
    if (walk) walk.timeScale = THREE.MathUtils.clamp(speed / k.walk, 0.4, 2.2); if (run) run.timeScale = THREE.MathUtils.clamp(speed / k.run, 0.55, 1.15); if (fly) fly.timeScale = 0.8 + Math.min(0.5, speed * 0.03);
    this.mixer.update(dt);
  }

  /** hips of the rider in the world */
  place(out: THREE.Vector3) { this.root.updateMatrixWorld(true); return this.back!.localToWorld(out.copy(this.seat)); }
  dispose() { this.root.removeFromParent(); this.mixer.stopAllAction(); this.root.traverse((o) => { if (o instanceof THREE.SkinnedMesh) o.skeleton.dispose(); }); }
}

/** The mount under a hero and the pet beside it, for the player, other members of the party and the lobby. */
export class Companions {
  private ride?: Animal | THREE.Mesh;
  private pet?: Animal;
  private names = { ride: '', pet: '' };
  private at = new THREE.Vector3();
  private heading = 0;
  private time = Math.random() * 9;
  private pace = 0;

  /** `floor`: height of the ground for a pet that runs along */
  constructor(private scene: THREE.Object3D, private assets: Assets, private floor: (x: number, z: number) => number) {}

  /** models are fetched on first use */
  async want(what: 'ride' | 'pet', id: string) {
    if (this.names[what] === id) return;
    this.names[what] = id; this.drop(what);
    if (id === 'sword') { this.ride = flyingSword(); this.ride.castShadow = true; this.ride.rotation.order = 'YXZ'; this.scene.add(this.ride); return; }
    if (!Object.hasOwn(BEASTS, id)) return;
    const a = await Animal.load(this.assets, id);
    if (this.names[what] !== id) { a.dispose(); return; }
    this[what] = a; this.scene.add(a.root); if (what === 'pet') this.at.set(0, -1e4, 0);
  }

  update(dt: number, o: Owner) {
    this.time += dt;
    for (const w of ['ride', 'pet'] as const) if (this.names[w] !== o[w]) void this.want(w, o[w]).catch((e) => console.warn(w, e));
    if (this.ride) { const r = this.ride instanceof Animal ? this.ride.root : this.ride; r.position.copy(o.p); r.rotation.set(this.ride instanceof Animal && !this.ride.kind.flies ? 0 : lean(o.speed), o.yaw, 0); if (this.ride instanceof Animal) this.ride.update(dt, o.speed, true); }
    if (this.pet) this.follow(dt, this.pet, o);
  }

  /** puts the hero on the mount; false on foot or while the mount is still being fetched */
  carry(c: Character, o: Owner) {
    const seated = this.ride instanceof Animal && this.names.ride === o.ride;
    c.sit = seated;
    if (seated) { this.scene.worldToLocal((this.ride as Animal).place(c.root.position)); c.root.position.y -= c.hips; }
    c.root.rotation.order = 'YXZ'; c.root.rotation.x = o.ride ? lean(o.speed) : 0;
  }

  private follow(dt: number, pet: Animal, o: Owner) {
    const s = Math.sin(o.yaw), c = Math.cos(o.yaw), side = o.ride ? 1.7 : 1.05, flies = !!pet.kind.flies, ground = this.floor(_to.x = o.p.x - c * side - s * 0.35, _to.z = o.p.z + s * side - c * 0.35);
    _to.y = flies ? o.p.y + (o.ride ? 2.6 : 1.75) + 0.08 * Math.sin(this.time * 1.7) : Math.abs(ground - o.p.y) < 1.6 ? ground : o.p.y; // on bridges and floors it stays level with its owner
    if (this.at.distanceTo(_to) > 12) { this.at.copy(_to); this.heading = o.yaw; }
    const dx = _to.x - this.at.x, dz = _to.z - this.at.z, far = Math.hypot(dx, dz), k = far > 0.5 || flies ? 1 - Math.exp(-dt * (2.6 + o.speed * 0.5)) : 0;
    this.at.x += dx * k; this.at.z += dz * k; this.at.y += (_to.y - this.at.y) * (1 - Math.exp(-dt * 12));
    this.pace += ((dt > 0 ? (far * k) / dt : 0) - this.pace) * (1 - Math.exp(-dt * 8));
    const want = this.pace > 0.5 ? Math.atan2(dx, dz) : o.yaw, d = want - this.heading; this.heading += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 6));
    pet.root.position.copy(this.at); pet.root.rotation.y = this.heading; pet.update(dt, this.pace, true);
  }

  remove() { for (const w of ['ride', 'pet'] as const) { this.names[w] = ''; this.drop(w); } }
  private drop(what: 'ride' | 'pet') { const o = this[what]; if (o instanceof Animal) o.dispose(); else if (o) { o.removeFromParent(); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this[what] = undefined; }
}
/** how far a flyer bends forward */
export const lean = (speed: number) => Math.min(0.16, speed * 0.009);
const _to = new THREE.Vector3();
