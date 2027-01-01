/** What is under, above and around a 3D point. Positions that share X and Z but not Y stay apart here. */
import { PLAY_HALF, SKY_LIMIT, type Layer } from './constants.ts';
import { C, caveSpace } from './caves.ts';
import { fluidAt, forestDensity, groundHeight, groundSlope, regionIndex } from './elevation.ts';
import type { Fluid } from './geography.ts';
import { REGIONS, ZONES, type Region } from './geography.ts';
import { eachPlatform } from './platforms.ts';
import { VX, VZ, farm } from './valley.ts';

export interface Support { y: number; layer: Layer; /** cave, island or tower id, '' on open ground */ owner: string; ceiling: number }
const out: Support = { y: 0, layer: 'surface', owner: '', ceiling: SKY_LIMIT };

/** height that can be stepped over without jumping */
export const STEP = 0.75;

/** ground that carries weight: the terrain, or the ice above it */
export function walkHeight(x: number, z: number): number {
  const g = groundHeight(x, z);
  if (g > 700) return g;
  const f = fluidAt(x, z); return f?.fluid === 'ice' && f.level > g ? f.level : g;
}

/** The floor that carries somebody whose feet are at `y`. The returned object is reused. */
export function supportAt(x: number, y: number, z: number): Support {
  const g = walkHeight(x, z);
  // below the terrain and inside a cave
  if (y < g + 1 && caveSpace(x, z) && g > C.floor + 0.35 && y > C.floor - 6 && (y < g - 1.5 || y < C.floor + 1.3)) { out.y = C.floor; out.layer = 'underground'; out.owner = C.cave!.def.id; out.ceiling = C.ceiling; return out; }
  out.y = g; out.layer = 'surface'; out.owner = ''; out.ceiling = SKY_LIMIT;
  eachPlatform(x, z, (py, owner, kind) => {
    if (py <= y + STEP && py > out.y) { out.y = py; out.owner = owner; out.layer = kind === 'island' || ((kind === 'disc' || owner === 'qingyun') && py > g + 40) ? 'sky' : 'surface'; }
    else if (py > y + STEP && kind !== 'disc') out.ceiling = Math.min(out.ceiling, py - 0.5);
  });
  return out;
}

/** layer of a point in the air or on a floor */
export function layerAt(x: number, y: number, z: number): Layer { return supportAt(x, y, z).layer; }

/** every walkable height at the point, lowest first */
export function floorsAt(x: number, z: number): Support[] {
  const g = walkHeight(x, z), list: Support[] = [{ y: g, layer: 'surface', owner: '', ceiling: SKY_LIMIT }];
  if (caveSpace(x, z) && C.floor < g - 1.5) list.push({ y: C.floor, layer: 'underground', owner: C.cave!.def.id, ceiling: C.ceiling });
  eachPlatform(x, z, (y, owner, kind) => { list.push({ y, owner, layer: kind === 'island' || owner === 'qingyun' ? 'sky' : 'surface', ceiling: SKY_LIMIT }); });
  return list.sort((a, b) => a.y - b.y);
}

const DIRS = ['Northern', 'Northeastern', 'Eastern', 'Southeastern', 'Southern', 'Southwestern', 'Western', 'Northwestern'];
/** region and zone of a point; depends on the position only, never on loaded chunks */
export function placeAt(x: number, z: number): { region: Region; index: number; zone: string } {
  const index = regionIndex(x, z), region = REGIONS[index];
  let zone = '', best = 1;
  for (const q of ZONES) { const d = Math.hypot(x - q.x, z - q.z) / q.r; if (d < best) { best = d; zone = q.name; } }
  if (!zone && region.id === 'jade') zone = region.name;
  if (!zone) { const a = (Math.atan2(x - region.x, -(z - region.z)) * 180) / Math.PI; zone = groundHeight(x, z) < -2 ? 'Open Sea' : `${DIRS[Math.round(((a + 360) % 360) / 45) % 8]} Wilds`; }
  return { region, index, zone };
}

export interface Biome { name: string; fluid?: Fluid }
/** finer than the region: what the ground is like right here */
export function biomeAt(x: number, y: number, z: number): Biome {
  const s = supportAt(x, y, z);
  if (s.layer === 'underground') return { name: 'Cavern' };
  if (s.layer === 'sky') return { name: 'Floating Island' };
  const f = fluidAt(x, z), h = groundHeight(x, z), region = REGIONS[regionIndex(x, z)].id;
  if (f && f.depth > 0.6) return { name: f.fluid === 'lava' ? 'Lava' : f.fluid === 'ice' ? 'Frozen River' : f.level === 0 ? 'Sea' : 'Fresh Water', fluid: f.fluid };
  if (h < 6) return { name: 'Coast' };
  if (region === 'celestial') return { name: h > 620 ? 'Alpine Snow' : h > 400 ? 'Pine Ridge' : 'Bamboo Valley' };
  return { name: { forest: 'Spirit Woods', heart: h > 260 ? 'Wing Mountains' : 'Blossom Meadow', frozen: h > 620 ? 'Ice Peaks' : 'Glacier', desert: h > 190 ? 'Sandstone Mesa' : 'Dune Sea', fire: h > 420 ? 'Volcanic Slopes' : 'Ash Plain', jade: farm(0, x - VX, z - VZ) + farm(1, x - VX, z - VZ) > 0.4 ? 'Rice Terraces' : h > 200 ? 'Jade Highlands' : forestDensity(x, z, h, 0.3) > 0.4 ? 'Jade Woods' : 'River Valley' }[region] };
}

/** closest dry, level ground: where the world puts somebody who fell into lava. Client and server get the same answer. */
export function safeSpot(x: number, z: number): { x: number; y: number; z: number } {
  for (let r = 0; r < 900; r += 6) for (let k = 0; k < (r ? 16 : 1); k++) { const px = x + Math.sin(k * 0.3927) * r, pz = z - Math.cos(k * 0.3927) * r; if (Math.abs(px) > PLAY_HALF || Math.abs(pz) > PLAY_HALF || fluidAt(px, pz) || groundHeight(px, pz) < 1 || groundSlope(px, pz) > 0.8) continue; return { x: px, y: walkHeight(px, pz), z: pz }; }
  return { x: 0, y: walkHeight(0, 0), z: 0 };
}
/** may somebody at this point ask to be rescued? */
export function inDanger(x: number, y: number, z: number, slack = 0.25): boolean { const f = fluidAt(x, z); return y < -85 || (f?.fluid === 'lava' && y < f.level + slack); }
