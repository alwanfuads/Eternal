/** Underground spaces: chains of chambers whose floor and ceiling are functions of (x, z), like the terrain above them. */
import { addTrench, groundHeight } from './elevation.ts';
import { CAVES, type CaveDef } from './geography.ts';
import { clamp, lerp } from './noise.ts';

export interface CaveNode { x: number; z: number; y: number; r: number; h: number }
export interface Cave { def: CaveDef; index: number; nodes: CaveNode[]; x0: number; x1: number; z0: number; z1: number; /** distance along the first tunnel where the roof closes */ roof: number }

/** passage at the mouth */
const MOUTH_R = 5, MOUTH_H = 6;

export const caves: Cave[] = CAVES.map((def, index) => {
  const y0 = groundHeight(def.x, def.z), nodes: CaveNode[] = [{ x: def.x, z: def.z, y: y0, r: MOUTH_R, h: MOUTH_H }];
  for (const [dx, dz, drop, r, h] of def.nodes) {
    // keep at least 7 m of rock above every ceiling
    let roof = Infinity; for (let a = 0; a < 16; a++) for (const k of [0, 0.5, 1]) roof = Math.min(roof, groundHeight(def.x + dx + Math.cos(a * 0.3927) * r * k, def.z + dz + Math.sin(a * 0.3927) * r * k));
    nodes.push({ x: def.x + dx, z: def.z + dz, y: Math.min(y0 - drop, roof - h - 7), r, h });
  }
  return { def, index, nodes, roof: 0, x0: Math.min(...nodes.map((n) => n.x - n.r)), x1: Math.max(...nodes.map((n) => n.x + n.r)), z0: Math.min(...nodes.map((n) => n.z - n.r)), z1: Math.max(...nodes.map((n) => n.z + n.r)) };
});
// the mouth is an open ramp until there is room for a roof
for (const c of caves) {
  const [a, b] = c.nodes, len = Math.hypot(b.x - a.x, b.z - a.z), drop = (a.y - b.y) / len;
  addTrench({ x: a.x, z: a.z, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len, y0: a.y, drop, r: MOUTH_R, h: MOUTH_H });
  c.roof = len;
  for (let t = 0; t < len; t += 0.5) if (groundHeight(a.x + ((b.x - a.x) * t) / len, a.z + ((b.z - a.z) * t) / len) > a.y - drop * t + 3) { c.roof = t; break; }
}

/** result of `caveSpace` */
export const C = { floor: 0, ceiling: 0, /** distance to the wall */ inside: 0, /** unit vector away from the wall */ nx: 0, nz: 0, cave: undefined as Cave | undefined };

export function caveSpaceOf(c: Cave, x: number, z: number): boolean {
  if (x < c.x0 || x > c.x1 || z < c.z0 || z > c.z1) return false;
  let sum = 0, floor = 0, ceil = 0, best = 0;
  const N = c.nodes;
  for (let i = 0; i < N.length - 1; i++) {
    const a = N[i], b = N[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    // chambers are round: their width is reached only near the node
    const L = Math.hypot(dx, dz), ta = t * L, tb = (1 - t) * L, ra = ta < a.r ? Math.sqrt(a.r * a.r - ta * ta) : 0, rb = tb < b.r ? Math.sqrt(b.r * b.r - tb * tb) : 0, neck = Math.min(a.r, b.r, 7);
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t), r = Math.max(neck, ra, rb), h = Math.max(MOUTH_H, ra ? a.h * (ra / a.r) : 0, rb ? b.h * (rb / b.r) : 0);
    if (i === N.length - 2 && t === 1 && d > b.r) continue;
    const rr = t === 0 ? Math.max(neck, a.r) : t === 1 ? Math.max(neck, b.r) : r, q = rr - d;
    if (q <= 0) continue;
    const w = q * q, f = lerp(a.y, b.y, t), cy = f + h * Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
    sum += w; floor += f * w; ceil += cy * w; if (q > best) { best = q; const l = d || 1; C.nx = (a.x + dx * t - x) / l; C.nz = (a.z + dz * t - z) / l; }
  }
  if (!sum) return false;
  C.floor = floor / sum; C.ceiling = ceil / sum; C.inside = best; C.cave = c;
  return true;
}

/** is there a cave under the point? fills `C` */
export function caveSpace(x: number, z: number): boolean { for (const c of caves) if (caveSpaceOf(c, x, z)) return true; C.cave = undefined; return false; }

/** centre of the last chamber */
export const caveHeart = (id: string) => { const c = caves.find((v) => v.def.id === id)!; return c.nodes[c.nodes.length - 1]; };
