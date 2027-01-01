import * as THREE from 'three';
import type { ChunkManager } from '../managers/ChunkManager.ts';
import type { Quality } from '../core/quality.ts';
import { headingToYaw } from '../world/coords.ts';
import { NPC_LIST, entityAt, type Entity } from '../world/spawns.ts';
import type { Assets } from './assets.ts';
import { Character, type Motion } from '../heroes/character.ts';
import { Beast } from './beast.ts';

const STILL: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };

export interface Live { e: Entity; x: number; y: number; z: number; heading: number; speed: number }
const GEM: Record<string, number> = { jade: 0x5fd6a4, herb: 0x8fe07a, blossom: 0xff9cc2, crystal: 0x8fd8ff, amber: 0xffb84a, ember: 0xff5a26 };

/** Villagers, animals and resources near the player. Positions come from `entityAt`, the models only follow them. */
export class Entities {
  readonly live = new Map<string, Live>(); private bodies = new Map<string, { kind: Entity['kind']; root: THREE.Object3D; step: (dt: number, l: Live) => void; free: () => void } | 'loading'>(); private root: THREE.Object3D; private a: Assets; private chunks: ChunkManager; private range: number; private clock = 1; taken = new Map<string, number>();
  constructor(root: THREE.Object3D, a: Assets, chunks: ChunkManager, q: Quality) { this.root = root; this.a = a; this.chunks = chunks; this.range = q.tier === 'high' ? 130 : q.tier === 'medium' ? 100 : 70; }

  update(dt: number, time: number, x: number, z: number) {
    this.clock += dt;
    if (this.clock > 0.4) {
      this.clock = 0; const now = performance.now(), want = new Map<string, Entity>();
      for (const e of NPC_LIST) if (Math.hypot(e.x - x, e.z - z) < 400) want.set(e.id, e);
      for (const c of this.chunks.ready()) if (Math.hypot(c.x + 64 - x, c.z + 64 - z) < 420) for (const e of c.entities) { const t = this.taken.get(e.id); if (t === undefined || now - t > 240000) want.set(e.id, e); }
      for (const id of this.live.keys()) if (!want.has(id)) this.live.delete(id);
      for (const e of want.values()) if (!this.live.has(e.id)) this.live.set(e.id, { e, x: e.x, y: 0, z: e.z, heading: 0, speed: 0 });
    }
    for (const l of this.live.values()) { const d = Math.hypot(l.e.x - x, l.e.z - z); if (d < this.range * 1.6 || this.clock === 0) entityAt(l.e, time, l); if (d < this.range && !this.bodies.has(l.e.id)) void this.spawn(l.e); }
    for (const [id, b] of this.bodies) { if (b === 'loading') continue; const l = this.live.get(id); if (!l || Math.hypot(l.x - x, l.z - z) > this.range * 1.25) { b.free(); this.bodies.delete(id); continue; } b.root.position.set(l.x, l.y, l.z); b.root.rotation.y = headingToYaw((l.heading * 180) / Math.PI); b.step(dt, l); }
  }
  private async spawn(e: Entity) {
    this.bodies.set(e.id, 'loading');
    try {
      if (e.kind === 'npc') { const c = await Character.load(this.a, e.type, true); this.root.add(c.root); this.bodies.set(e.id, { kind: e.kind, root: c.root, step: (dt) => c.update(dt, STILL), free: () => { c.root.removeFromParent(); c.dispose(); } }); }
      else if (e.kind === 'monster') { const b = await Beast.load(this.a, e.type); b.root.scale.setScalar(e.scale); this.root.add(b.root); this.bodies.set(e.id, { kind: e.kind, root: b.root, step: (dt, l) => b.update(dt, l.speed), free: () => b.dispose() }); }
      else { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: GEM[e.type], emissive: GEM[e.type], emissiveIntensity: 0.7, roughness: 0.2 }); for (let i = 0; i < 5; i++) { const s = 0.3 + 0.12 * i, k = new THREE.Mesh(e.type === 'herb' || e.type === 'blossom' ? new THREE.SphereGeometry(0.1, 7, 5).translate(0, s * 1.3, 0) : new THREE.ConeGeometry(0.11, s * 1.7, 5).translate(0, s * 0.7, 0), m); k.rotation.set(0.35 * Math.sin(i * 2), i * 1.3, 0.35 * Math.cos(i * 2)); g.add(k); } g.scale.setScalar(e.scale); this.root.add(g); this.bodies.set(e.id, { kind: e.kind, root: g, step: () => {}, free: () => { g.removeFromParent(); m.dispose(); } }); }
    } catch (x) { console.warn('entity', e.id, x); }
  }
  /** closest thing that can be used */
  near(x: number, y: number, z: number, reach: number): Live | undefined { let best: Live | undefined, d = reach; for (const l of this.live.values()) { if (l.e.kind === 'monster') continue; const q = Math.hypot(l.x - x, l.y - y, l.z - z); if (q < d) { d = q; best = l; } } return best; }
  take(id: string) { this.taken.set(id, performance.now()); this.live.delete(id); }
}
