/**
 * The shape of the world as a pure function of (x, z).
 *
 * Terrain tiles, physics, the map, the minimap, pathfinding and the server all call it, which is why
 * the map cannot drift away from the world. Order of the layers, later ones win:
 * region relief → islands → the measured Jade Spirit Valley → canyons → pads → rivers and lakes → roads → cave mouths.
 */
import { CELL, SEA } from './constants.ts';
import { CANYONS, CAVES, ISLANDS, LAKES, PADS, REGIONS, RIVERS, ROADS, type Fluid, type Lake } from './geography.ts';
import { clamp, fbm, lerp, noise, ridged, smoothstep } from './noise.ts';
import { L as VALLEY_MAP, VX, VZ, farm, mask, oldHeight, riverAt, valleyWeight } from './valley.ts';

// ---------------------------------------------------------------- polylines

/** smoothed polyline; `a` and `b` are two values interpolated along it */
export interface Line { x: Float64Array; z: Float64Array; a: Float64Array; b: Float64Array; len: Float64Array; n: number }

function smoothLine(pts: number[][], step: number): Line {
  const X: number[] = [], Z: number[] = [], A: number[] = [], B: number[] = [], L: number[] = [];
  let run = 0;
  const push = (x: number, z: number, a: number, b: number) => { if (X.length) run += Math.hypot(x - X[X.length - 1], z - Z[Z.length - 1]); X.push(x); Z.push(z); A.push(a); B.push(b); L.push(run); };
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1], d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.round(d / step));
    // centripetal tangents, limited by the neighbour distance so short drops stay straight
    const tan = (k: number) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const t1 = tan(i), t2 = tan(i + 1);
    for (let k = 0; k < n; k++) {
      const t = k / n, t3 = t * t * t, tt = t * t, h1 = 2 * t3 - 3 * tt + 1, h2 = t3 - 2 * tt + t, h3 = -2 * t3 + 3 * tt, h4 = t3 - tt;
      push(h1 * p1[0] + h2 * t1[0] * d + h3 * p2[0] + h4 * t2[0] * d, h1 * p1[1] + h2 * t1[1] * d + h3 * p2[1] + h4 * t2[1] * d, lerp(p1[2] ?? 0, p2[2] ?? 0, t), lerp(p1[3] ?? 0, p2[3] ?? 0, t));
    }
  }
  const e = pts[pts.length - 1]; push(e[0], e[1], e[2] ?? 0, e[3] ?? 0);
  return { x: Float64Array.from(X), z: Float64Array.from(Z), a: Float64Array.from(A), b: Float64Array.from(B), len: Float64Array.from(L), n: X.length };
}

/** nearest point on a set of polylines, found through a coarse grid of segment lists */
class LineIndex {
  readonly lines: Line[];
  private cells = new Map<number, number[]>();
  private reach: number;
  /** result of the last find */
  d = Infinity; a = 0; b = 0; line = -1; seg = 0; t = 0;

  constructor(lines: Line[], reach: number) {
    this.lines = lines; this.reach = reach;
    lines.forEach((l, li) => { for (let i = 0; i < l.n - 1; i++) {
      const x0 = Math.floor((Math.min(l.x[i], l.x[i + 1]) - reach) / 128), x1 = Math.floor((Math.max(l.x[i], l.x[i + 1]) + reach) / 128), z0 = Math.floor((Math.min(l.z[i], l.z[i + 1]) - reach) / 128), z1 = Math.floor((Math.max(l.z[i], l.z[i + 1]) + reach) / 128);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const k = (z + 512) * 1024 + x + 512, c = this.cells.get(k); if (c) c.push(li, i); else this.cells.set(k, [li, i]); }
    } });
  }

  find(x: number, z: number): boolean {
    this.d = Infinity; this.line = -1;
    const c = this.cells.get((Math.floor(z / 128) + 512) * 1024 + Math.floor(x / 128) + 512);
    if (!c) return false;
    let best = Infinity;
    for (let k = 0; k < c.length; k += 2) {
      const l = this.lines[c[k]], i = c[k + 1], ax = l.x[i], az = l.z[i], dx = l.x[i + 1] - ax, dz = l.z[i + 1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; this.line = c[k]; this.seg = i; this.t = t; }
    }
    if (best > this.reach * this.reach) { this.line = -1; return false; }
    const l = this.lines[this.line], i = this.seg;
    this.d = Math.sqrt(best); this.a = lerp(l.a[i], l.a[i + 1], this.t); this.b = lerp(l.b[i], l.b[i + 1], this.t);
    return true;
  }
}

const VALLEY = 520;
export const riverLines = RIVERS.map((r) => smoothLine(r.pts, 22));
const rivers = new LineIndex(riverLines, VALLEY + 100);
const canyons = new LineIndex(CANYONS.map((c) => smoothLine(c.pts, 40)), 330);

// ---------------------------------------------------------------- lakes

/** signed distance to the shore, negative inside */
export function lakeDistance(l: Lake, x: number, z: number): number {
  if (l.shape === 'heart') {
    const px = Math.abs(x - l.x) / l.r, py = (l.z - z) / l.r;
    if (py + px > 1) return (Math.hypot(px - 0.25, py - 0.75) - 0.35355339) * l.r;
    const m = 0.5 * Math.max(px + py, 0);
    return Math.min(Math.hypot(px, py - 1), Math.hypot(px - m, py - m)) * Math.sign(px - py) * l.r;
  }
  const rz = l.rz ?? l.r, k = Math.hypot((x - l.x) / l.r, (z - l.z) / rz), g = Math.hypot((x - l.x) / (l.r * l.r), (z - l.z) / (rz * rz));
  return g < 1e-9 ? -Math.min(l.r, rz) : (k * (k - 1)) / g;
}

// ---------------------------------------------------------------- region relief

const weights = new Float64Array(REGIONS.length);
/** the last region is the measured valley; the others share the world by distance */
const JADE = REGIONS.length - 1;
let jade = 0;

/** fills `weights` (sum 1) and returns the region that owns the point; independent of chunks */
function regionsAt(x: number, z: number): number {
  const wx = x + 1500 * fbm(x / 2300, z / 2300, 11, 3) + 90 * noise(x / 330, z / 330, 12), wz = z + 1500 * fbm(x / 2300, z / 2300, 15, 3) + 90 * noise(x / 330, z / 330, 14);
  let best = 0, min = Infinity;
  for (let i = 0; i < JADE; i++) { const r = REGIONS[i], d = Math.hypot(wx - r.x, wz - r.z) - r.reach; weights[i] = d; if (d < min) { min = d; best = i; } }
  let sum = 0;
  for (let i = 0; i < JADE; i++) { const w = Math.exp((min - weights[i]) / 230); weights[i] = w < 0.012 ? 0 : w - 0.012; sum += weights[i]; }
  jade = valleyWeight(x, z); weights[JADE] = jade;
  for (let i = 0; i < JADE; i++) weights[i] *= (1 - jade) / sum;
  return jade > 0.5 ? JADE : best;
}

/** 1 on the continent, 0 in the open sea */
function landness(x: number, z: number): number {
  const q = Math.pow(Math.pow(Math.abs(x) / 7600, 2.6) + Math.pow(Math.abs(z) / 7500, 2.6), 1 / 2.6) + 0.3 * fbm(x / 2300 + 3.1, z / 2300, 21, 5) * smoothstep(3000, 6500, Math.max(Math.abs(x), Math.abs(z)))
    - 0.3 * smoothstep(2300, 700, Math.hypot(x - 5900, z - 4700));
  return 1 - smoothstep(0.875, 0.985, q);
}

const RELIEF: ((x: number, z: number) => number)[] = [
  // celestial: long ridges, sword-like crests, deep valleys
  (x, z) => { const m = 0.5 + 0.5 * fbm(x / 2100, z / 2100, 31, 2), r = ridged(x / 1150, z / 1150, 33, 5); return 165 + 560 * Math.pow(r, 1.7) * (0.45 + 0.9 * m) + 60 * fbm(x / 260, z / 260, 38, 3); },
  // forest: rolling hills with soft hollows
  (x, z) => 190 + 150 * fbm(x / 900, z / 900, 41, 4) + 200 * Math.pow(ridged(x / 1500, z / 1500, 46, 4), 1.7) - 50,
  // heart: a bowl with a mountain wing on either side
  (x, z) => {
    const s = lakeDistance(LAKES[0], x, z), side = Math.abs(x) / (Math.hypot(x, (z - 3400) * 1.15) + 1), wing = Math.exp(-(((s - 520) / 330) ** 2)) * smoothstep(0.35, 0.8, side);
    return 100 + 70 * fbm(x / 760, z / 760, 51, 4) + 40 * smoothstep(0, 900, s) + 130 * smoothstep(700, 2200, s) * Math.pow(ridged(x / 1300, z / 1300, 56, 4), 1.6) + wing * (200 + 560 * Math.pow(ridged(x / 760, z / 760, 53, 5), 1.3));
  },
  // frozen: massive ranges around smooth glacier basins
  (x, z) => { const m = smoothstep(-0.25, 0.45, fbm(x / 1700, z / 1700, 61, 2)); return 380 + 110 * fbm(x / 1300, z / 1300, 63, 2) + m * 760 * Math.pow(ridged(x / 1300, z / 1300, 65, 5), 1.5); },
  // desert: asymmetric dunes, terraced sandstone to the north
  (x, z) => {
    const w = x * 0.86 + z * 0.5 + 130 * noise(x / 520, z / 520, 71), p = w / 210, f = p - Math.floor(p), dune = f < 0.72 ? f / 0.72 : (1 - f) / 0.28, amp = 15 + 13 * noise(x / 800, z / 800, 72);
    const t = clamp(ridged(x / 900, z / 900, 74, 3) * 1.5 - 0.62 + 0.25 * smoothstep(1700, -400, z), 0, 1) * 5, k = Math.floor(t), mesa = (k + smoothstep(0.55, 0.95, t - k)) * 44;
    return 138 + 34 * fbm(x / 1500, z / 1500, 73, 2) + amp * smoothstep(0, 1, dune) * (1 - smoothstep(20, 60, mesa)) + mesa;
  },
  // fire: broken black rock, the cone of Zhurong, Phoenix Mountain with two spread wings
  (x, z) => {
    let h = 165 + 300 * Math.pow(ridged(x / 820, z / 820, 81, 5), 1.9) + 30 * fbm(x / 210, z / 210, 86, 2);
    const d = Math.hypot(x - 5500, z - 4300);
    if (d < 1750) { const k = 1 - d / 1750, gully = 1 - 0.13 * ridged(x / 330, z / 330, 88, 3) * smoothstep(200, 600, d); h = Math.max(h, 190 + 1060 * Math.pow(k, 1.5) * gully); if (d < 300) h = Math.min(h, lerp(845, 1010, smoothstep(160, 265, d))); }
    const px = x - 4000, pz = z - 5100, body = Math.hypot(px, pz * 1.1), wing = Math.abs(pz + 0.00042 * px * px - 60), span = Math.abs(px);
    h = Math.max(h, 150 + 640 * Math.pow(clamp(1 - body / 720, 0, 1), 1.25), 150 + (430 - span * 0.34) * Math.pow(clamp(1 - wing / 260, 0, 1), 1.3) * smoothstep(1150, 850, span));
    return h;
  },
];

/** region relief and sea floor, without any authored feature */
function relief(x: number, z: number): number {
  if (jade === 1) return oldHeight(x - VX, z - VZ);
  const m = landness(x, z);
  let h = 0;
  if (m > 0) { for (let i = 0; i < RELIEF.length; i++) if (weights[i] > 0) h += weights[i] * RELIEF[i](x, z); h /= 1 - jade; h += 2.2 * noise(x / 37, z / 37, 91) + 0.7 * noise(x / 11, z / 11, 92); }
  let e = lerp(-64 + 10 * noise(x / 600, z / 600, 93), Math.max(h, 6), m * m * (3 - 2 * m) * 0.5 + m * 0.5);
  for (const i of ISLANDS) { const d = Math.hypot(x - i.x, z - i.z); if (d < i.r * 1.3) { const k = clamp(1.15 - d / i.r + 0.3 * fbm(x / 210, z / 210, 95, 3), 0, 1); e = Math.max(e, -64 + (64 + i.h) * smoothstep(0, 1, k) + 30 * k * ridged(x / 240, z / 240, 97, 3) * k); } }
  return jade > 0 ? lerp(e, oldHeight(x - VX, z - VZ), jade) : e;
}

// ---------------------------------------------------------------- composed sample

/** outputs of `sampleWorld`; read them before the next call */
export const S = {
  h: 0, region: 0, w: weights, land: 0,
  /** distance to the middle of the nearest river, road (Infinity when far) */
  riverD: Infinity, riverHalf: 0, roadD: Infinity, /** graded height of that road */ roadY: 0,
  /** level of the closest water body, also a little beyond its banks; the sea elsewhere */
  water: SEA, fluid: 'water' as Fluid,
  /** 0..1 inside settlements */
  pad: 0, canyon: 0, lakeD: Infinity,
};

let roads: LineIndex | undefined;
/** cave mouths that are cut into the slope, filled by caves.ts */
export interface Trench { x: number; z: number; dx: number; dz: number; len: number; y0: number; drop: number; r: number; h: number }
const trenches: Trench[] = [];

/** settlements of the valley: x, z, radius */
const TOWNS: [number, number, number][] = [[VALLEY_MAP.village[0], VALLEY_MAP.village[1], 48], [VALLEY_MAP.medieval[0], VALLEY_MAP.medieval[1], 94], [VALLEY_MAP.town[0], VALLEY_MAP.town[1], 84], [0, -92, 30], [-106, -84, 26], [VALLEY_MAP.elven[0], -240, 34]];

function shape(x: number, z: number, withRoads: boolean): number {
  S.region = regionsAt(x, z);
  let h = relief(x, z);

  S.canyon = 0;
  if (canyons.find(x, z)) { const V = 24 + Math.max(0, h - canyons.a) * 0.42, t = smoothstep(canyons.b, canyons.b + V, canyons.d + 9 * noise(x / 45, z / 45, 101)); S.canyon = 1 - t; h = lerp(canyons.a + 2.5 * noise(x / 30, z / 30, 102), h, t); }

  S.pad = 0;
  for (const p of PADS) { const dx = x - p.x, dz = z - p.z, R = p.r + p.fall; if (dx > R || dx < -R || dz > R || dz < -R) continue; const t = 1 - smoothstep(p.r, R, Math.sqrt(dx * dx + dz * dz)); if (t > 0) { h = lerp(h, p.y, t); S.pad = Math.max(S.pad, t); } }

  S.water = SEA; S.fluid = 'water'; S.riverD = Infinity; S.lakeD = Infinity;
  let near = 30;
  if (rivers.find(x, z)) {
    const d = rivers.d, hw = rivers.b, lv = rivers.a, f = RIVERS[rivers.line].fluid;
    if (lv > 0.5) {
      const bank = lv + 1.6, V = Math.min(VALLEY, 46 + Math.abs(h - bank) * 1.35);
      h = lerp(h > bank ? bank : lerp(h, bank, smoothstep(-30, 0, h)), h, smoothstep(hw, hw + V, d));
    }
    h = lerp(Math.min(h, lv - 1.1 - Math.min(4, hw * 0.16)), h, smoothstep(hw * 0.45, hw + 5, d));
    S.riverD = d; S.riverHalf = hw;
    if (d < hw + 30 && lv > 0.5) { S.water = lv; S.fluid = f; near = d - hw; }
  }
  for (const l of LAKES) {
    const R = l.r * (l.shape === 'heart' ? 1.2 : 1) + VALLEY; if (Math.abs(x - l.x) > R || Math.abs(z - l.z) > R) continue;
    const s = lakeDistance(l, x, z); if (s > VALLEY) continue;
    const bank = l.level + 1.5, V = Math.min(VALLEY, 50 + Math.abs(h - bank) * 1.35);
    if (s > -12 && l.id !== 'crater') h = lerp(Math.min(h, bank), lerp(bank, h, smoothstep(0, V, s)), smoothstep(-12, 4, s));
    if (s < 6) h = Math.min(h, lerp(l.level - 0.6 - l.depth * smoothstep(0, -Math.min(140, l.r * 0.7), s), h, smoothstep(-3, 6, s)));
    S.lakeD = Math.min(S.lakeD, s);
    if (s < near) { near = s; S.water = l.level; S.fluid = l.fluid; }
  }
  if (S.water < SEA) S.water = SEA;
  const ox = x - VX, oz = z - VZ, old = jade === 1; if (old) {
    const lv = riverAt(ox, oz), [vx, vz, vr, lava] = VALLEY_MAP.volcano; if (lv !== undefined) { S.water = Math.max(SEA, lv); S.riverD = S.lakeD = 0; S.riverHalf = 8; }
    if (Math.hypot(ox - vx, oz - vz) < vr + 4) { S.water = lava; S.fluid = 'lava'; }
    for (const t of TOWNS) S.pad = Math.max(S.pad, 1 - smoothstep(t[2], t[2] + 10, Math.hypot(ox - t[0], oz - t[1])));
  }

  S.roadD = Infinity;
  if (withRoads && roads!.find(x, z)) {
    const d = roads!.d, y = roads!.a, wet = roads!.b, cut = 7 + Math.abs(h - y) * 1.25, V = jade > 0 ? lerp(cut, Math.min(cut, 12), jade) : cut;
    S.roadD = d; S.roadY = y;
    // spans over water leave the river bed alone
    if (wet < 0.99) h = lerp(lerp(y, h, smoothstep(3.6, 3.6 + V, d)), h, wet);
  }
  if (old) {
    // the paths of the old map, as if they were roads of this one
    const p = mask(0, ox, oz), d = lerp(8, 1, Math.sqrt(p)); if (p > 0.04 && d < S.roadD) { S.roadD = d; S.roadY = h < S.water ? S.water + 2.2 : h; }
  }
  if (withRoads) for (const t of trenches) {
    const px = x - t.x, pz = z - t.z, along = px * t.dx + pz * t.dz, side = Math.abs(px * t.dz - pz * t.dx);
    if (along < -2 || along > t.len || side > t.r + 4) continue;
    const floor = t.y0 - t.drop * Math.max(0, along);
    if (floor + t.h > h - 0.6) h = Math.min(h, lerp(floor, h, smoothstep(t.r - 1, t.r + 3, side)));
  }
  return h;
}

// ---------------------------------------------------------------- roads: graded profiles

/** part of a road that crosses water, with the height of its deck at either bank */
export interface Bridge { road: number; i0: number; i1: number; ax: number; az: number; ay: number; bx: number; bz: number; by: number; half: number; arch: number }
export const bridges: Bridge[] = [];
export const roadLines: Line[] = ROADS.map((r) => smoothLine(r.pts, 12));

roadLines.forEach((l, ri) => {
  const n = l.n, raw = new Float64Array(n), wet = new Uint8Array(n);
  for (let i = 0; i < n; i++) { raw[i] = shape(l.x[i], l.z[i], false); wet[i] = raw[i] < S.water + 0.4 ? 1 : 0; if (wet[i]) raw[i] = S.water + 4; }
  // widen each crossing by one sample so that the deck starts on dry ground
  const w = wet.slice(); for (let i = 0; i < n; i++) if (wet[i]) { if (i) w[i - 1] = 1; if (i < n - 1) w[i + 1] = 1; }
  let y = raw.slice();
  const pinned = (i: number) => i === 0 || i === n - 1;
  for (let k = 0; k < 60; k++) { const o = y.slice(); for (let i = 1; i < n - 1; i++) { const a = o[Math.max(0, i - 3)], b = o[Math.min(n - 1, i + 3)]; y[i] = lerp(raw[i], (a + b + o[i - 1] + o[i + 1] + o[i]) / 5, 0.93); } }
  // limit the grade to 30 %
  for (let k = 0; k < 400; k++) { let worst = 0; for (let i = 1; i < n; i++) { const g = l.len[i] - l.len[i - 1], e = y[i] - y[i - 1], x = Math.abs(e) - 0.3 * g; if (x <= 0) continue; worst = Math.max(worst, x); const c = (Math.sign(e) * x) / 2; if (!pinned(i - 1)) y[i - 1] += pinned(i) ? c * 2 : c; if (!pinned(i)) y[i] -= pinned(i - 1) ? c * 2 : c; } if (worst < 0.05) break; }
  l.a.set(y); for (let i = 0; i < n; i++) l.b[i] = w[i];
  for (let i = 0; i < n; i++) {
    if (!w[i]) continue;
    let e = i; while (e < n - 1 && w[e + 1]) e++;
    const len = Math.hypot(l.x[e] - l.x[i], l.z[e] - l.z[i]);
    bridges.push({ road: ri, i0: i, i1: e, ax: l.x[i], az: l.z[i], ay: y[i], bx: l.x[e], bz: l.z[e], by: y[e], half: 2.6, arch: Math.min(5, len * 0.07) });
    i = e;
  }
});
roads = new LineIndex(roadLines, 260);

/** height of a bridge deck under or over the point, or -Infinity */
export function bridgeDeck(b: Bridge, x: number, z: number): number {
  const dx = b.bx - b.ax, dz = b.bz - b.az, l2 = dx * dx + dz * dz, t = ((x - b.ax) * dx + (z - b.az) * dz) / l2;
  if (t < -0.02 || t > 1.02) return -Infinity;
  const side = Math.abs((x - b.ax) * dz - (z - b.az) * dx) / Math.sqrt(l2);
  if (side > b.half) return -Infinity;
  const c = clamp(t, 0, 1);
  return lerp(b.ay, b.by, c) + b.arch * 4 * c * (1 - c) + 0.06;
}

// ---------------------------------------------------------------- public queries

/** exact height; fills `S` */
export function sampleWorld(x: number, z: number): number { return (S.h = shape(x, z, true)); }
export const elevation = sampleWorld;

const CACHE = 1 << 14, keyX = new Int32Array(CACHE).fill(0x7fffffff), keyZ = new Int32Array(CACHE), val = new Float64Array(CACHE);
function lattice(ix: number, iz: number): number {
  const k = (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & (CACHE - 1);
  if (keyX[k] === ix && keyZ[k] === iz) return val[k];
  const h = shape(ix * CELL, iz * CELL, true);
  keyX[k] = ix; keyZ[k] = iz; val[k] = h;
  return h;
}

/** Height of the ground that is drawn and walked on: the triangles of the 2 m lattice, diagonal from -x-z to +x+z. */
export function groundHeight(x: number, z: number): number {
  const u = x / CELL, v = z / CELL, ix = Math.floor(u), iz = Math.floor(v), fx = u - ix, fz = v - iz;
  const a = lattice(ix, iz), d = lattice(ix + 1, iz + 1);
  if (fx >= fz) { const b = lattice(ix + 1, iz); return a + (b - a) * fx + (d - b) * fz; }
  const c = lattice(ix, iz + 1); return a + (d - c) * fx + (c - a) * fz;
}

/** rise over run of the ground, measured over 3 m */
export function groundSlope(x: number, z: number): number {
  return Math.hypot(groundHeight(x + 1.5, z) - groundHeight(x - 1.5, z), groundHeight(x, z + 1.5) - groundHeight(x, z - 1.5)) / 3;
}

export function regionIndex(x: number, z: number): number { return regionsAt(x, z); }

/** surface of the fluid at the point if there is any depth to it */
export function fluidAt(x: number, z: number): { level: number; depth: number; fluid: Fluid } | undefined {
  const h = shape(x, z, true), level = S.water, fluid = S.fluid;
  return h < level - 0.05 ? { level, depth: level - h, fluid } : undefined;
}

/** 0..1 density of trees, shared by the planted forest, the ground texture and the map. Call after `sampleWorld`. */
export function forestDensity(x: number, z: number, h: number, slope: number): number {
  const w = S.w, n = fbm(x / 340, z / 340, 111, 3);
  let d = w[0] * smoothstep(-0.28, 0.3, n + 0.05) * (1 - smoothstep(560, 700, h)) + w[1] * smoothstep(-0.5, 0.1, n + 0.25) + w[2] * smoothstep(-0.15, 0.35, n + 0.05) * 0.8 + w[3] * 0.55 * smoothstep(0, 0.4, n) * (1 - smoothstep(430, 560, h)) + w[5] * 0.14 * smoothstep(0.1, 0.4, n);
  d *= 1 - smoothstep(0.75, 1.2, slope);
  // the valley knows where its woods are; they also hold on to its crags
  if (w[6] > 0) d += w[6] * mask(2, x - VX, z - VZ) * (1 - smoothstep(1.3, 1.8, slope)) * 0.95;
  d *= smoothstep(1.5, 5, h - S.water) * smoothstep(5, 12, S.roadD) * (1 - smoothstep(0.55, 0.95, S.pad));
  return clamp(d, 0, 1);
}

/** ground cover weights: grass, forest floor, sand, snow, ash, gravel, path, soil. Call after `sampleWorld`. */
export function groundCover(out: Float64Array | number[], x: number, z: number, h: number, slope: number, forest: number): void {
  const w = S.w, n = noise(x / 23, z / 23, 121);
  let snow = w[3] * (1 - 0.55 * smoothstep(0.7, 1.3, slope)) + (w[0] + w[1] + w[6]) * smoothstep(600, 760, h + 60 * n) * (1 - smoothstep(0.8, 1.3, slope));
  let sand = w[4], ash = w[5], rest = Math.max(0, 1 - snow - sand - ash);
  const over = S.fluid === 'water' ? 1 - smoothstep(0.8, 5 + 2 * n, h - S.water) : 0, beach = over * (1 - w[5]);
  let gravel = 0;
  if (beach > 0) { const g = S.water > 1 ? beach : 0, s = S.water > 1 ? 0 : beach * (1 - w[3]); gravel = g * (1 - sand); sand += s; rest *= 1 - beach; ash *= 1 - s; snow *= 1 - beach; }
  const soil = rest * smoothstep(0.45, 0.8, slope + 0.25 * n) * 0.7, fl = (rest - soil) * smoothstep(0.35, 0.85, forest + 0.2 * n);
  const path = (1 - smoothstep(2.2, 4.6, S.roadD + 0.9 * n)) * (S.roadD < 99 ? 1 : 0), k = 1 - path;
  if (w[6] === 1) { const f = Math.max(farm(0, x - VX, z - VZ), farm(1, x - VX, z - VZ)) * k; for (let i = 0; i < 7; i++) out[i] = 0; out[0] = (rest - soil - fl) * (k - f); out[1] = fl * (k - f); out[2] = sand * (k - f); out[3] = snow * (k - f); out[5] = gravel * (k - f); out[6] = path; out[7] = soil * (k - f) + f; return; }
  out[0] = (rest - soil - fl) * k; out[1] = fl * k; out[2] = sand * k; out[3] = snow * k; out[4] = ash * k; out[5] = gravel * k; out[6] = path; out[7] = soil * k;
}

export function addTrench(t: Trench) { trenches.push(t); keyX.fill(0x7fffffff); }
export const regionWeights = weights;
export { CAVES };
