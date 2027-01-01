/** Every conversion between coordinate spaces, as plain functions. CoordinatesManager adds the floating render origin. */
import { CHUNK, CHUNKS, WORLD_HALF, WORLD_SIZE } from './constants.ts';
import { groundHeight, regionIndex } from './elevation.ts';
import { REGIONS, type RegionId } from './geography.ts';

export interface XZ { x: number; z: number }
const DEG = 180 / Math.PI;

// ---- angles: 0 north, 90 east, 180 south, 270 west
/** 0 ≤ result < 360, also for values that would round up to 360.00 */
export const normalizeHeading = (d: number) => { const h = ((d % 360) + 360) % 360; return h >= 359.995 ? 0 : h; };
/** heading of a direction in the world: north is -Z, east is +X */
export const headingOf = (dx: number, dz: number) => normalizeHeading(Math.atan2(dx, -dz) * DEG);
/** Three.js rotation.y of a model that looks along +Z ↔ heading */
export const yawToHeading = (yaw: number) => normalizeHeading(180 - yaw * DEG);
export const headingToYaw = (heading: number) => (180 - heading) / DEG;
export const bearing = (from: XZ, to: XZ) => headingOf(to.x - from.x, to.z - from.z);
/** signed turn from a to b, -180..180, positive = clockwise */
export const turn = (a: number, b: number) => { const d = (((b - a) % 360) + 540) % 360 - 180; return d === -180 ? 180 : d; };
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], NAMES = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
export const compassPoint = (h: number) => POINTS[Math.round(h / 45) % 8];
export const compassName = (h: number) => NAMES[Math.round(h / 45) % 8];

// ---- regions: local origin is the centre of the region
export const worldToRegion = (x: number, z: number) => { const i = regionIndex(x, z), r = REGIONS[i]; return { region: r.id, index: i, x: x - r.x, z: z - r.z }; };
export const regionToWorld = (id: RegionId, x: number, z: number): XZ => { const r = REGIONS.find((q) => q.id === id)!; return { x: x + r.x, z: z + r.z }; };

// ---- chunks
export const worldToChunk = (x: number, z: number) => { const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK); return { cx, cz, id: chunkId(cx, cz), lx: x - cx * CHUNK, lz: z - cz * CHUNK }; };
export const chunkToWorld = (cx: number, cz: number, lx = 0, lz = 0): XZ => ({ x: cx * CHUNK + lx, z: cz * CHUNK + lz });
const sgn = (v: number, neg: string, pos: string) => (v < 0 ? neg + String(-v).padStart(2, '0') : pos + String(v).padStart(2, '0'));
/** e.g. E09_N07: nine chunks east, seven chunks north of the origin */
export const chunkId = (cx: number, cz: number) => `${sgn(cx, 'W', 'E')}_${sgn(cz, 'N', 'S')}`;
export const chunkInWorld = (cx: number, cz: number) => cx >= -CHUNKS / 2 && cz >= -CHUNKS / 2 && cx < CHUNKS / 2 && cz < CHUNKS / 2;

// ---- world map: u and v run 0..1 from the north-west corner
export const worldToMap = (x: number, z: number) => ({ u: (x + WORLD_HALF) / WORLD_SIZE, v: (z + WORLD_HALF) / WORLD_SIZE });
export const mapToWorld = (u: number, v: number): XZ => ({ x: u * WORLD_SIZE - WORLD_HALF, z: v * WORLD_SIZE - WORLD_HALF });

export const elevationAt = (x: number, z: number) => groundHeight(x, z);

/**
 * A window on the map: the world map and the minimap are both drawn through one of these, so a marker and the
 * terrain below it always go through the same matrix. `up` is the heading at the top of the screen.
 */
export class MapView {
  x = 0; z = 0; /** metres per pixel */ mpp = 8; up = 0; w = 1; h = 1;
  toScreen(x: number, z: number) { const a = this.up / DEG, c = Math.cos(a), s = Math.sin(a), dx = (x - this.x) / this.mpp, dz = (z - this.z) / this.mpp; return { x: this.w / 2 + dx * c + dz * s, y: this.h / 2 - dx * s + dz * c }; }
  toWorld(px: number, py: number): XZ { const a = this.up / DEG, c = Math.cos(a), s = Math.sin(a), ex = (px - this.w / 2) * this.mpp, ey = (py - this.h / 2) * this.mpp; return { x: this.x + ex * c - ey * s, z: this.z + ex * s + ey * c }; }
  /** canvas transform from world metres to pixels; `dpr` scales to device pixels */
  apply(c: CanvasRenderingContext2D, dpr: number) { const a = this.up / DEG, k = dpr / this.mpp, co = Math.cos(a) * k, s = Math.sin(a) * k, tx = (this.w / 2) * dpr, ty = (this.h / 2) * dpr; c.setTransform(co, -s, s, co, tx - this.x * co - this.z * s, ty + this.x * s - this.z * co); }
}
