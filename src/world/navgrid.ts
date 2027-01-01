/** Coarse description of the whole world for route planning, written by `tools/bake.ts`. */
import { WORLD_HALF } from './constants.ts';
import { S, groundSlope, sampleWorld } from './elevation.ts';

export const NAV_N = 1024;
export const NAV_CELL = (WORLD_HALF * 2) / NAV_N;
export const WATER = 1, LAVA = 2, ICE = 4, ROAD = 8, BRIDGE = 16;
export interface NavGrid { /** metres */ h: Float32Array; flags: Uint8Array; /** mean slope × 64 */ slope: Uint8Array }

export const navCell = (x: number, z: number) => { const i = Math.max(0, Math.min(NAV_N - 1, Math.floor((x + WORLD_HALF) / NAV_CELL))), j = Math.max(0, Math.min(NAV_N - 1, Math.floor((z + WORLD_HALF) / NAV_CELL))); return j * NAV_N + i; };
export const cellX = (c: number) => ((c % NAV_N) + 0.5) * NAV_CELL - WORLD_HALF;
export const cellZ = (c: number) => (Math.floor(c / NAV_N) + 0.5) * NAV_CELL - WORLD_HALF;

/** one cell straight from the elevation function; the bake runs it for all of them, a test for a random few */
export function measure(c: number): { h: number; flags: number; slope: number } {
  const x = cellX(c), z = cellZ(c); let slope = 0, wet = false;
  for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) slope += groundSlope(x + dx, z + dz) / 4;
  let h = sampleWorld(x, z), flags = 0;
  const lvl = S.water, road = S.roadD < 9, roadY = S.roadY, near = S.roadD < 15;
  if (h < lvl - 0.9) { wet = true; flags |= S.fluid === 'lava' ? LAVA : S.fluid === 'ice' ? ICE : WATER; h = lvl; }
  if (wet && near) { flags |= ROAD | BRIDGE; h = roadY; } else if (road) { flags |= ROAD; h = roadY; }
  if (flags & ICE) slope = 0;
  return { h, flags, slope: Math.min(255, Math.round(slope * 64)) };
}

/** heights in centimetres above -100 m do not fit 16 bits, so decimetres */
export function packNav(g: { h: ArrayLike<number>; flags: Uint8Array; slope: Uint8Array }): Uint8Array {
  const n = NAV_N * NAV_N, out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const v = Math.round((g.h[i] + 100) * 10), p = i % NAV_N ? Math.round((g.h[i - 1] + 100) * 10) : 0, d = (v - p) & 0xffff; out[i] = d & 255; out[n + i] = d >> 8; }
  out.set(g.flags, n * 2); out.set(g.slope, n * 3);
  return out;
}
export function unpackNav(b: Uint8Array): NavGrid {
  const n = NAV_N * NAV_N, h = new Float32Array(n); if (b.length !== n * 4) throw new Error(`nav data has ${b.length} bytes, expected ${n * 4}`);
  let v = 0; for (let i = 0; i < n; i++) { const d = b[i] | (b[n + i] << 8); v = i % NAV_N ? (v + d) & 0xffff : d; h[i] = v / 10 - 100; }
  return { h, flags: b.slice(n * 2, n * 3), slope: b.slice(n * 3) };
}
