/**
 * Jade Spirit Valley, the earlier 2 × 2 km map, as a part of this world. Its heights are measured, not computed: `tools/valley.ts` packs them
 * without rounding and this module hands them to the elevation function. Inside the square nothing is changed; the land around it gives way.
 *
 * The file has to be there before anybody asks for a height, so importing this module waits for it: in pages, in workers, in Node.
 */
import { noise, smoothstep } from './noise.ts';

interface Line { x: number[]; z: number[] }
export interface Layout {
  /** river surface per metre of z from levelZ0 */ level: number[]; levelZ0: number; fallsZ: number[]; channels: (Line & { w: number[] })[]; /** cx, cz, rx, rz, surface */ lakes: [number, number, number, number, number][];
  /** x, z, rim radius, lava level */ volcano: [number, number, number, number]; /** mouth x, y, z, heading */ cave: [number, number, number, number]; /** cx, cz, fence radius, ground, gate bearing */ village: [number, number, number, number, number];
  /** cx, cz, half width, half depth, ground */ town: [number, number, number, number, number]; /** cx, cz, radius, ground */ medieval: [number, number, number, number]; /** city x, floor, terrace, tree z */ elven: [number, number, number, number, number];
  pavilion: [number, number, number]; tea: [number, number, number]; cove: [number, number, number]; summit: [number, number, number]; spawn: [number, number]; cascades: (Line & { y: number[]; w: number })[]; portals: [string, number, number, number][]; farms: [number, number, number, number, number][]; paths: Line[]; /** x, z, heading, water */ bridges: [number, number, number, number][];
}
/** floor of a model on a grid of half metres, centimetres, -32768 = nothing there */
export interface Deck { x0: number; z0: number; nx: number; nz: number; at: number }

/** where the middle of the old map lies; a multiple of the lattice, so old samples are lattice points */
export const VX = 2048, VZ = 6528;
const N = 1024, M = 512, HALF = 1024, EDGE = HALF - 2;
/** width of the belt in which the old edge turns into the land around it */
export const FALL = 340;

async function fetched(): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof process === 'object' && process.versions?.node) { const fs = 'node:fs', f = '../../public/assets/map/valley.bin', { readFileSync } = (await import(/* @vite-ignore */ fs)) as typeof import('node:fs'); return new Uint8Array(readFileSync(new URL(f, import.meta.url))); }
  const { bytes } = await import('../core/data.ts'), near = './map/valley.bin', url = import.meta.env.DEV ? `${location.origin}/assets/map/valley.bin` : new URL(near, import.meta.url).href;
  // without the map there is no world, so this does not give up
  for (let wait = 500; ; wait = Math.min(8000, wait * 2)) try { return await bytes(url); } catch (e) { console.warn('valley', e); await new Promise((ok) => setTimeout(ok, wait)); }
}
const raw = await new Response(new Blob([await fetched()]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const size = new Uint32Array(raw, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as { layout: Layout; decks: Record<string, Deck>; blade: number[][]; portal: number[] };
export const L = head.layout, decks = head.decks;
let at = 4 + size; const take = (n: number) => { const a = new Uint8Array(raw, at, n); at += n; return a; };
const H = new Uint16Array(N * N); { const p = take(N * N * 2); for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) { const z = p[k] | (p[N * N + k] << 8), d = z & 1 ? -(z + 1) / 2 : z / 2; H[k] = d + (i && j ? H[k - 1] + H[k - N] - H[k - N - 1] : i ? H[k - 1] : j ? H[k - N] : 0); } }
const MASK = take(M * M * 3).slice(), FARM = take(N * N * 2).slice(), FLOOR = new Int16Array(raw.slice(at));
const SCALE = 686 / 65535;

/** metres outside the square, 0 inside; old coordinates */
export const outside = (ox: number, oz: number) => Math.hypot(Math.max(-HALF - ox, 0, ox - EDGE), Math.max(-HALF - oz, 0, oz - EDGE));
/** 1 in the valley, 0 beyond the belt around it; world coordinates */
export function valleyWeight(x: number, z: number): number {
  const d = outside(x - VX, z - VZ); if (d <= 0) return 1; if (d >= FALL + 70) return 0;
  return 1 - smoothstep(0, FALL, d + 70 * noise(x / 170, z / 170, 901) * Math.min(1, d / 120));
}
/** height of the old map, its edge continued outwards; old coordinates */
export function oldHeight(ox: number, oz: number): number {
  const u = Math.min(N - 1.0001, Math.max(0, (ox + HALF) / 2)), v = Math.min(N - 1.0001, Math.max(0, (oz + HALF) / 2)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b) * SCALE - 26;
}
/** smooth value of a mask: 0 path, 1 wetness, 2 forest */
export function mask(c: 0 | 1 | 2, ox: number, oz: number): number {
  const u = Math.min(M - 1.001, Math.max(0, (ox + HALF) / 4 - 0.5)), v = Math.min(M - 1.001, Math.max(0, (oz + HALF) / 4 - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = c * M * M + j * M + i;
  return ((MASK[k] * (1 - a) + MASK[k + 1] * a) * (1 - b) + (MASK[k + M] * (1 - a) + MASK[k + M + 1] * a) * b) / 255;
}
/** 0 standing water, 1 tilled soil */
export function farm(c: 0 | 1, ox: number, oz: number): number { const i = Math.round((ox + HALF) / 2), j = Math.round((oz + HALF) / 2); return i < 0 || j < 0 || i >= N || j >= N ? 0 : FARM[c * N * N + j * N + i] / 255; }
/** surface of the rivers and lakes at a given z */
export function riverLevel(oz: number): number { const t = Math.min(L.level.length - 1.001, Math.max(0, oz - L.levelZ0)), i = t | 0; return L.level[i] + (L.level[i + 1] - L.level[i]) * (t - i); }
/** level of a river or lake whose bed this is, or undefined; the ground may still lie above it */
export function riverAt(ox: number, oz: number): number | undefined {
  if (oz < L.levelZ0 || oz > 905 || ox > 540 || ox < -720) return undefined;
  const i = Math.max(0, ((ox + HALF) / 4) | 0), j = Math.max(0, ((oz + HALF) / 4) | 0); return MASK[M * M + j * M + i] < 12.75 ? undefined : riverLevel(oz);
}

/** floor of a walkable model at a point in its own space */
export function deckFloor(d: Deck, lx: number, lz: number): number {
  const u = (lx - d.x0) * 2, v = (lz - d.z0) * 2; if (u < -0.5 || v < -0.5 || u > d.nx - 0.5 || v > d.nz - 0.5) return -Infinity;
  const i = Math.min(d.nx - 2, Math.max(0, u | 0)), j = Math.min(d.nz - 2, Math.max(0, v | 0)), a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j)), k = d.at + j * d.nx + i, p = FLOOR[k], q = FLOOR[k + 1], r = FLOOR[k + d.nx], s = FLOOR[k + d.nx + 1];
  if (Math.min(p, q, r, s) > -32768 && Math.max(p, q, r, s) - Math.min(p, q, r, s) < 90) return ((p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b) / 100;
  const n = a < 0.5 ? (b < 0.5 ? p : r) : b < 0.5 ? q : s; return n > -32768 ? n / 100 : -Infinity;
}

/** Qingyun Peak: a garden on top of a sword of rock; its local -z looks into the sunset */
export const PEAK = { x: VX - 222, y: 575, z: VZ - 736, yaw: Math.PI + 0.477, blade: head.blade };
const PC = Math.cos(PEAK.yaw), PS = Math.sin(PEAK.yaw);
export const peakPoint = (x: number, y: number, z: number): [x: number, y: number, z: number] => [PEAK.x + x * PC + z * PS, PEAK.y + y, PEAK.z - x * PS + z * PC];
export const PEAK_GATE = peakPoint(head.portal[0], head.portal[1], head.portal[2]);
