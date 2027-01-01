import type { Obstacles } from '../core/player.ts';
import type { Quality } from '../core/quality.ts';
import { CHUNK, type Vec3 } from '../world/constants.ts';
import { chunkId, chunkInWorld, worldToChunk } from '../world/coords.ts';
import { groundHeight, regionIndex } from '../world/elevation.ts';
import { REGIONS, type RegionId } from '../world/geography.ts';
import { PLANT } from '../world/plants.ts';
import { chunkSpawns, type Entity } from '../world/spawns.ts';
import type { PlantResult } from '../workers/terrain.worker.ts';
import type { TerrainManager } from './TerrainManager.ts';

export interface Solid { x: number; z: number; /** circle radius, or half size of a box */ r: number; hz?: number; yaw?: number; y0: number; y1: number; /** what strikes bring out of it */ of?: 'tree' | 'rock' }
export interface Chunk {
  id: string; cx: number; cz: number; /** north-west corner in the world */ x: number; z: number;
  region: RegionId; biome: string; /** lowest and highest ground */ min: number; max: number;
  plants: Record<string, Float32Array>; entities: Entity[]; solids: Solid[];
  /** 0 = full models, 1 = simple models, 2 = billboards */ lod: 0 | 1 | 2; state: 'loading' | 'ready';
}
/** trunk radius and height used for collision, for a plant of scale 1 */
const TRUNK: Record<string, [number, number]> = { pine_a: [0.35, 8], pine_b: [0.35, 7], conifer: [0.4, 12], broad: [0.5, 8], maple: [0.4, 6], palm: [0.25, 8], peach: [0.35, 4], rock_a_low: [0.95, 0.8], rock_b_low: [0.85, 1.2], rock_c_low: [1.1, 0.5], crystal: [0.34, 1] };
const SUFFIX = ['Meadow', 'Woods', 'Highlands', 'Coast'];

/** Loads what stands on the terrain around the player, chunk by chunk, and answers collision questions about it. */
export class ChunkManager implements Obstacles {
  readonly chunks = new Map<string, Chunk>(); /** buildings and monuments, registered by the sites that own them */ private built = new Map<string, Solid[]>();
  onChange: () => void = () => {};
  private terrain: TerrainManager; private q: Quality; private reach: number; private center = { cx: 1e9, cz: 1e9 }; private eye = { x: 0, z: 0 };

  constructor(terrain: TerrainManager, q: Quality) { this.terrain = terrain; this.q = q; this.reach = Math.ceil(q.trees[2] / CHUNK); }

  current(): Chunk | undefined { return this.chunks.get(chunkId(this.center.cx, this.center.cz)); }
  at(x: number, z: number): Chunk | undefined { return this.chunks.get(worldToChunk(x, z).id); }
  /** all ready chunks */
  *ready(): Generator<Chunk> { for (const c of this.chunks.values()) if (c.state === 'ready') yield c; }

  update(x: number, z: number) {
    this.eye.x = x; this.eye.z = z; const { cx, cz } = worldToChunk(x, z); if (cx === this.center.cx && cz === this.center.cz) return;
    this.center = { cx, cz }; const R = this.reach; let changed = false;
    // one extra ring before unloading, so that walking along a border does not load the same chunk twice
    for (const c of this.chunks.values()) { const d = Math.hypot(c.cx - cx, c.cz - cz); if (d > R + 1.5) { this.chunks.delete(c.id); changed = true; } else c.lod = d < 2 ? 0 : d < 3.5 ? 1 : 2; }
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { if (Math.hypot(a, b) > R + 0.5 || !chunkInWorld(cx + a, cz + b)) continue; const id = chunkId(cx + a, cz + b); if (!this.chunks.has(id)) this.load(id, cx + a, cz + b); }
    if (changed) this.onChange();
  }

  private load(id: string, cx: number, cz: number) {
    const x = cx * CHUNK, z = cz * CHUNK, mx = x + CHUNK / 2, mz = z + CHUNK / 2, y = groundHeight(mx, mz), region = REGIONS[regionIndex(mx, mz)], d = Math.hypot(cx - this.center.cx, cz - this.center.cz);
    const c: Chunk = { id, cx, cz, x, z, region: region.id, biome: `${region.name.split(' ')[0]} ${SUFFIX[y < 6 ? 3 : y > 420 ? 2 : 1]}`, min: y, max: y, plants: {}, entities: [], solids: [], lod: d < 2 ? 0 : d < 3.5 ? 1 : 2, state: 'loading' };
    this.chunks.set(id, c);
    this.terrain.pool.add({ kind: 'plant', cx, cz, density: this.q.density }, () => (this.chunks.get(id) === c ? 1 + Math.hypot(mx - this.eye.x, mz - this.eye.z) / CHUNK : Infinity), (r) => {
      if (!r || this.chunks.get(id) !== c) return; const p = r as PlantResult; c.plants = p.species; c.min = p.min; c.max = p.max; c.entities = chunkSpawns(cx, cz);
      for (const s in p.species) { const t = TRUNK[s]; if (!t) continue; const a = p.species[s]; for (let i = 0; i < a.length; i += PLANT) if (a[i + 4] > 0.5 || !s.startsWith('rock')) c.solids.push({ x: a[i], z: a[i + 2], r: t[0] * a[i + 4], y0: a[i + 1] - 2, y1: a[i + 1] + t[1] * a[i + 3], of: s.startsWith('rock') ? 'rock' : 'tree' }); }
      c.state = 'ready'; this.onChange();
    });
  }

  addSolids(list: Solid[]) { for (const s of list) { const R = Math.hypot(s.r, s.hz ?? 0), a = worldToChunk(s.x - R, s.z - R), b = worldToChunk(s.x + R, s.z + R); for (let j = a.cz; j <= b.cz; j++) for (let i = a.cx; i <= b.cx; i++) { const k = chunkId(i, j), l = this.built.get(k); if (l) l.push(s); else this.built.set(k, [s]); } } }

  /** every building footprint inside a rectangle, for the map */
  footprints(x0: number, z0: number, x1: number, z1: number): Set<Solid> { const out = new Set<Solid>(), a = worldToChunk(x0, z0), b = worldToChunk(x1, z1); for (let j = a.cz; j <= b.cz; j++) for (let i = a.cx; i <= b.cx; i++) this.built.get(chunkId(i, j))?.forEach((s) => out.add(s)); return out; }
  /** is the point inside a building? */
  blocked(x: number, y: number, z: number): boolean {
    for (const s of this.built.get(worldToChunk(x, z).id) ?? []) { if (y > s.y1 || y < s.y0) continue; const dx = x - s.x, dz = z - s.z; if (s.hz === undefined) { if (Math.hypot(dx, dz) < s.r) return true; continue; } const c = Math.cos(s.yaw!), q = Math.sin(s.yaw!); if (Math.abs(dx * c - dz * q) < s.r && Math.abs(dx * q + dz * c) < s.hz) return true; }
    return false;
  }

  /** the tree or rock in front of somebody who looks along `yaw` */
  within(p: Vec3, yaw: number, reach: number): Solid | undefined {
    const { cx, cz } = worldToChunk(p.x, p.z), s = Math.sin(yaw), c = Math.cos(yaw); let best: Solid | undefined, near = reach;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const o of this.chunks.get(chunkId(cx + i, cz + j))?.solids ?? []) { if (!o.of || p.y > o.y1 || p.y + 1.7 < o.y0) continue; const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), gap = d - o.r; if (gap < near && (dx * s + dz * c > d * 0.35 || gap < 0.3)) { near = gap; best = o; } }
    return best;
  }

  resolve(p: Vec3, radius: number): boolean {
    let hit = false; const { cx, cz, lx, lz } = worldToChunk(p.x, p.z);
    const test = (s: Solid) => {
      if (p.y > s.y1 - 0.3 || p.y + 1.7 < s.y0) return; const dx = p.x - s.x, dz = p.z - s.z;
      if (s.hz === undefined) { const R = s.r + radius, d = dx * dx + dz * dz; if (d >= R * R) return; const l = Math.sqrt(d) || 1e-3; p.x = s.x + (dx / l) * R; p.z = s.z + (dz / l) * R; hit = true; return; }
      const c = Math.cos(s.yaw!), q = Math.sin(s.yaw!), u = dx * c - dz * q, v = dx * q + dz * c, ox = s.r + radius - Math.abs(u), oz = s.hz + radius - Math.abs(v); if (ox <= 0 || oz <= 0) return;
      const nu = ox < oz ? Math.sign(u) * (s.r + radius) : u, nv = ox < oz ? v : Math.sign(v) * (s.hz + radius); p.x = s.x + nu * c + nv * q; p.z = s.z - nu * q + nv * c; hit = true;
    };
    for (let j = lz < 2 ? -1 : 0; j <= (lz > CHUNK - 2 ? 1 : 0); j++) for (let i = lx < 2 ? -1 : 0; i <= (lx > CHUNK - 2 ? 1 : 0); i++) { const k = chunkId(cx + i, cz + j); this.chunks.get(k)?.solids.forEach(test); this.built.get(k)?.forEach(test); }
    return hit;
  }
}
