import * as THREE from 'three';
import { TerrainPool } from '../core/pool.ts';
import type { Quality } from '../core/quality.ts';
import { groundMaterial } from '../render/ground.ts';
import { CHUNK, WORLD_HALF } from '../world/constants.ts';
import { groundHeight, groundSlope } from '../world/elevation.ts';
import { walkHeight } from '../world/query.ts';
import type { TileResult } from '../workers/terrain.worker.ts';
import type { CoordinatesManager } from './CoordinatesManager.ts';

/** quads along one edge of a tile; 64 × 2 m = one chunk at full detail */
const RES = 64, LEVELS = 6, ROOT = CHUNK << LEVELS;
interface Tile { x: number; z: number; size: number; level: number; mesh?: THREE.Mesh; layer: number; state: 'none' | 'wait' | 'ready'; used: number; min: number; max: number; kids?: Tile[] }

/**
 * Terrain of the whole world as a quadtree. The smallest tile is exactly one chunk; distant land is drawn by larger
 * tiles of the same function, so mountains stay visible without loading their chunks.
 */
export class TerrainManager {
  readonly pool: TerrainPool; private roots: Tile[] = []; private group = new THREE.Group(); private material: THREE.Material; private relief: THREE.DataArrayTexture;
  private free: number[] = []; private live = new Set<Tile>(); private frame = 0; private full = 0; private index: THREE.BufferAttribute; private split: number; private eye = { x: 0, y: 0, z: 0 };
  /** tiles shown in the last update */ visible = 0;

  constructor(coords: CoordinatesManager, q: Quality, maps: { color: THREE.Texture; normal: THREE.Texture }, onError: (m: string) => void) {
    this.split = q.split; const N = RES * 2 + 1;
    this.pool = new TerrainPool(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)), onError);
    this.relief = new THREE.DataArrayTexture(new Uint8Array(N * N * 4 * q.tiles), N, N, q.tiles); this.relief.minFilter = this.relief.magFilter = THREE.LinearFilter; this.relief.needsUpdate = true;
    for (let i = q.tiles - 1; i >= 0; i--) this.free.push(i);
    this.material = groundMaterial(maps.color, maps.normal, this.relief, q); this.index = new THREE.BufferAttribute(buildIndex(), 1); coords.root.add(this.group); this.group.name = 'terrain';
    for (let z = -WORLD_HALF; z < WORLD_HALF; z += ROOT) for (let x = -WORLD_HALF; x < WORLD_HALF; x += ROOT) this.roots.push(this.node(x, z, ROOT, LEVELS));
  }
  private node(x: number, z: number, size: number, level: number): Tile { return { x, z, size, level, layer: -1, state: 'none', used: 0, min: -60, max: 900 }; }

  // elevation of the world as everything else should ask for it
  height(x: number, z: number) { return groundHeight(x, z); }
  walk(x: number, z: number) { return walkHeight(x, z); }
  slope(x: number, z: number) { return groundSlope(x, z); }
  get loading() { return this.pool.pending; }
  get loaded() { return this.live.size; }

  /** is the ground at this point drawn as finely as the distance asks for? */
  readyAt(x: number, z: number) { let l = this.roots; for (;;) { const t = l.find((k) => x >= k.x && z >= k.z && x < k.x + k.size && z < k.z + k.size); if (!t) return true; if (t.level === 0 || this.dist(t) >= t.size * this.split) return t.state === 'ready'; if (!t.kids) return false; l = t.kids; } }

  private dist(t: Tile) { const e = this.eye, dx = Math.max(t.x - e.x, 0, e.x - t.x - t.size), dz = Math.max(t.z - e.z, 0, e.z - t.z - t.size), dy = Math.max(0, e.y - t.max, t.min - e.y); return Math.hypot(dx, dz, dy * 0.8); }

  update(x: number, y: number, z: number) {
    this.frame++; this.eye.x = x; this.eye.y = y; this.eye.z = z; this.visible = 0;
    for (const t of this.live) t.mesh!.visible = false;
    for (const r of this.roots) this.visit(r);
    this.ahead(x, z);
    // tiles unseen for a while give their slot back
    if (this.free.length < 24) { const old = [...this.live].filter((t) => t.used < this.frame - 30).sort((a, b) => a.used - b.used); for (const t of old.slice(0, 24 - this.free.length)) this.drop(t); }
    // every slot is in use by the current view: settle for slightly coarser rings instead of leaving gaps
    if (this.free.length) this.full = 0; else if (++this.full > 45) { this.full = 0; this.split = Math.max(1.05, this.split * 0.94); }
  }

  private split4(t: Tile) { const h = t.size / 2; return (t.kids ??= [this.node(t.x, t.z, h, t.level - 1), this.node(t.x + h, t.z, h, t.level - 1), this.node(t.x, t.z + h, h, t.level - 1), this.node(t.x + h, t.z + h, h, t.level - 1)]); }
  /** asks for every level under the player at once instead of one after the other */
  private ahead(x: number, z: number) { let l = this.roots; for (;;) { const t = l.find((k) => x >= k.x && z >= k.z && x < k.x + k.size && z < k.z + k.size); if (!t || t.level === 0 || this.dist(t) >= t.size * this.split) return; l = this.split4(t); for (const k of l) { k.used = this.frame; this.want(k); } } }

  /** shows the tile or its children; a tile stays until all four children can replace it */
  private visit(t: Tile): boolean {
    t.used = this.frame;
    if (t.level > 0 && this.dist(t) < t.size * this.split) {
      let all = true; for (const k of this.split4(t)) { k.used = this.frame; this.want(k); if (k.state !== 'ready' && !this.covered(k)) all = false; }
      if (all) { for (const k of t.kids!) this.visit(k); return true; }
    }
    this.want(t); if (t.state !== 'ready') return false;
    t.mesh!.visible = true; this.visible++; return true;
  }
  private covered(t: Tile): boolean { return t.kids !== undefined && t.level > 0 && this.dist(t) < t.size * this.split && t.kids.every((k) => k.state === 'ready' || this.covered(k)); }

  private want(t: Tile) {
    if (t.state !== 'none') return; if (!this.free.length) return;
    t.state = 'wait'; t.layer = this.free.pop()!;
    this.pool.add({ kind: 'tile', x: t.x, z: t.z, size: t.size, res: RES, layer: t.layer }, () => (t.used < this.frame - 40 ? Infinity : this.dist(t) / t.size), (r) => { if (r) this.finish(t, r as TileResult); else { this.free.push(t.layer); t.state = 'none'; t.layer = -1; } });
  }
  private finish(t: Tile, r: TileResult) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(r.position, 3)); g.setAttribute('cover', new THREE.BufferAttribute(r.cover, 4, true)); g.setAttribute('cover2', new THREE.BufferAttribute(r.cover2, 4, true)); g.setAttribute('tile', new THREE.BufferAttribute(r.tile, 3));
    g.setIndex(r.holes ? cutIndex(this.index, r.holes, r.wall!) : this.index); t.min = r.min; t.max = r.max;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, r.min, 0), new THREE.Vector3(t.size, r.max, t.size)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const n = r.normals.length; (this.relief.image.data as Uint8Array).set(r.normals, t.layer * n); this.relief.addLayerUpdate(t.layer); this.relief.needsUpdate = true;
    const m = new THREE.Mesh(g, this.material); m.position.set(t.x, 0, t.z); m.receiveShadow = true; m.visible = false; m.updateMatrixWorld(); this.group.add(m); t.mesh = m; t.state = 'ready'; this.live.add(t);
  }
  private drop(t: Tile) { t.mesh!.removeFromParent(); const g = t.mesh!.geometry; g.index === this.index && g.setIndex(null); g.dispose(); t.mesh = undefined; t.state = 'none'; this.free.push(t.layer); t.layer = -1; this.live.delete(t); }
}

function buildIndex() {
  const n = RES + 1, out: number[] = [];
  // same diagonal as groundHeight(): from the north-west to the south-east corner of each quad
  for (let z = 0; z < RES; z++) for (let x = 0; x < RES; x++) { const a = z * n + x; out.push(a, a + n + 1, a + 1, a, a + n, a + n + 1); }
  const ring = (k: number, i: number) => (k === 0 ? i : k === 1 ? i * n + n - 1 : k === 2 ? n * n - 1 - i : (n - 1 - i) * n);
  for (let k = 0; k < 4; k++) for (let i = 0; i < RES; i++) { const a = ring(k, i), b = ring(k, i + 1), c = n * n + k * n + i; out.push(a, b, c, b, c + 1, c); }
  return new Uint16Array(out);
}
function cutIndex(index: THREE.BufferAttribute, holes: Uint32Array, wall: Uint16Array) { const s = new Set(holes), src = index.array, out: number[] = []; for (let i = 0; i < src.length; i += 6) { if (i / 6 < RES * RES && s.has(i / 6)) continue; for (let k = 0; k < 6; k++) out.push(src[i + k]); } for (const k of wall) out.push(k); return new THREE.BufferAttribute(new Uint16Array(out), 1); }
