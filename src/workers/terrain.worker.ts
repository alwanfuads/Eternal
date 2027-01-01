/** Builds terrain tiles and plants chunks. Pure arithmetic on the shared elevation function. */
import { listen } from './early.ts';
import { CHUNK } from '../world/constants.ts';
import { C, caveSpace, caves } from '../world/caves.ts';
import { S, elevation, forestDensity, groundCover, groundHeight, groundSlope, sampleWorld } from '../world/elevation.ts';
import { clamp, hash2, noise } from '../world/noise.ts';
import { L, VX, VZ, farm, mask, outside, riverAt } from '../world/valley.ts';
import { cleared, garden } from '../world/valleySites.ts';

export interface TileJob { kind: 'tile'; id: number; x: number; z: number; size: number; res: number; layer: number }
export interface TileResult { kind: 'tile'; id: number; position: Float32Array; cover: Uint8Array; cover2: Uint8Array; tile: Float32Array; normals: Uint8Array; min: number; max: number; /** triangles cut out for cave mouths */ holes?: Uint32Array; /** triangles of the wall that remains above a mouth */ wall?: Uint16Array }
export interface PlantJob { kind: 'plant'; id: number; cx: number; cz: number; density: number }
/** per species: x, y, z, height scale, width scale, turn, tint, lean */
export interface PlantResult { kind: 'plant'; id: number; species: Record<string, Float32Array>; min: number; max: number; biome: number }


const cov = new Float64Array(8);

function tile(j: TileJob): TileResult {
  const { res, size } = j, N = res * 2 + 1, step = size / (N - 1), W = N + 2, H = new Float32Array(W * W), F = new Float32Array(N * N), n = res + 1, skirt = n * 4, V = n * n + skirt;
  const normals = new Uint8Array(N * N * 4);
  let position = new Float32Array(V * 3), cover = new Uint8Array(V * 4), cover2 = new Uint8Array(V * 4), uv = new Float32Array(V * 3);
  const leaf = step <= 1.01;
  let min = Infinity, max = -Infinity;
  for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) {
    const x = j.x + (a - 1) * step, z = j.z + (b - 1) * step, h = elevation(x, z); H[b * W + a] = h;
    const i = a - 1, k = b - 1; if (i < 0 || k < 0 || i >= N || k >= N) continue;
    // the gradient of the finished height needs the neighbours, so density uses a cheap slope
    const sl = Math.hypot(h - (a ? H[b * W + a - 1] : h), h - (b ? H[(b - 1) * W + a] : h)) / step; F[k * N + i] = forestDensity(x, z, h, sl);
    if (i % 2 || k % 2) continue;
    const v = (k / 2) * n + i / 2; position[v * 3] = i * step; position[v * 3 + 1] = h; position[v * 3 + 2] = k * step; min = Math.min(min, h); max = Math.max(max, h);
    groundCover(cov, x, z, h, sl, F[k * N + i]); for (let c = 0; c < 4; c++) { cover[v * 4 + c] = cov[c] * 255; cover2[v * 4 + c] = cov[c + 4] * 255; }
    uv[v * 3] = (i + 0.5) / N; uv[v * 3 + 1] = (k + 0.5) / N; uv[v * 3 + 2] = j.layer;
  }
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
    const o = (k + 1) * W + i + 1, gx = (H[o + 1] - H[o - 1]) / (2 * step), gz = (H[o + W] - H[o - W]) / (2 * step), l = 1 / Math.sqrt(1 + gx * gx + gz * gz), q = (k * N + i) * 4;
    normals[q] = (-gx * l * 0.5 + 0.5) * 255; normals[q + 1] = (-gz * l * 0.5 + 0.5) * 255; normals[q + 2] = F[k * N + i] * 255;
    // hollows receive less sky
    const lap = (H[o + 1] + H[o - 1] + H[o + W] + H[o - W] - 4 * H[o]) / (step * 2); normals[q + 3] = clamp(0.86 - lap * 0.5, 0.35, 1) * 255;
  }
  // skirts hide the seams between tiles of different detail
  let v = n * n; const drop = 1.5 + size * 0.05;
  const edge = (i: number) => { position.set([position[i * 3], position[i * 3 + 1] - drop, position[i * 3 + 2]], v * 3); cover.set(cover.subarray(i * 4, i * 4 + 4), v * 4); cover2.set(cover2.subarray(i * 4, i * 4 + 4), v * 4); uv.set(uv.subarray(i * 3, i * 3 + 3), v * 3); v++; };
  for (let i = 0; i < n; i++) edge(i); for (let i = 0; i < n; i++) edge(i * n + n - 1); for (let i = 0; i < n; i++) edge(n * n - 1 - i); for (let i = 0; i < n; i++) edge((n - 1 - i) * n);

  let holes: Uint32Array | undefined, wall: Uint16Array | undefined;
  if (leaf) for (const c of caves) {
    const m = c.nodes[0], e = c.nodes[1]; if (Math.max(m.x, e.x) + 12 < j.x || Math.min(m.x, e.x) - 12 > j.x + size || Math.max(m.z, e.z) + 12 < j.z || Math.min(m.z, e.z) - 12 > j.z + size) continue;
    const cut: number[] = [], P = (i: number) => position[i * 3 + 1];
    for (let k = 0; k < res; k++) for (let i = 0; i < res; i++) {
      const a = k * n + i, x = j.x + (i + 0.5) * step * 2, z = j.z + (k + 0.5) * step * 2, lo = Math.min(P(a), P(a + 1), P(a + n), P(a + n + 1)), hi = Math.max(P(a), P(a + 1), P(a + n), P(a + n + 1));
      if (hi - lo > 1.8 && caveSpace(x, z) && C.cave === c && C.inside > 0.6 && lo < C.ceiling && hi > C.floor + 1.2) cut.push(k * res + i);
    }
    if (!cut.length) continue; holes = Uint32Array.from(holes ? [...holes, ...cut] : cut);
    // a cell on a cliff is far taller than the mouth: what lies above the arch is put back in small pieces
    const S = 24, grow = <T extends Float32Array | Uint8Array>(a: T, k: number) => { const b = new (a.constructor as new (n: number) => T)(a.length + cut.length * (S + 1) * (S + 1) * k); b.set(a); return b; }, tri: number[] = wall ? [...wall] : [];
    position = grow(position, 3); cover = grow(cover, 4); cover2 = grow(cover2, 4); uv = grow(uv, 3);
    for (const q of cut) {
      const a = Math.floor(q / res) * n + (q % res), from = v;
      for (let t = 0; t <= S; t++) for (let s = 0; s <= S; s++, v++) { const w = [(1 - s / S) * (1 - t / S), (s / S) * (1 - t / S), (1 - s / S) * (t / S), (s / S) * (t / S)], m = [a, a + 1, a + n, a + n + 1]; for (const [l, k] of [[position, 3], [cover, 4], [cover2, 4], [uv, 3]] as const) for (let c = 0; c < k; c++) l[v * k + c] = m.reduce((z, o, e) => z + l[o * k + c] * w[e], 0); }
      for (let t = 0; t < S; t++) for (let s = 0; s < S; s++) { const o = from + t * (S + 1) + s, x = (position[o * 3] + position[(o + S + 2) * 3]) / 2, y = (position[o * 3 + 1] + position[(o + S + 2) * 3 + 1]) / 2, z = (position[o * 3 + 2] + position[(o + S + 2) * 3 + 2]) / 2; if (caveSpace(j.x + x, j.z + z) && C.inside > 0.3 && y < C.ceiling + 0.3 && y > C.floor - 0.3) continue; tri.push(o, o + S + 1, o + 1, o + 1, o + S + 1, o + S + 2); }
    }
    wall = Uint16Array.from(tri);
  }
  return { kind: 'tile', id: j.id, position, cover, cover2, tile: uv, normals, min: min - drop, max, holes, wall };
}

/** what grows in each region: species with their share */
const WOODS: [string, number][][] = [
  [['pine_a', 0.3], ['pine_b', 0.28], ['bamboo', 0.22], ['conifer', 0.2]], [['broad', 0.55], ['conifer', 0.3], ['maple', 0.15]], [['peach', 0.72], ['broad', 0.28]], [['conifer', 1]], [['palm', 1]], [['dead', 1]], [['broad', 0.5], ['conifer', 0.35], ['maple', 0.15]],
];
const old = (x: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const vnoise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (old(i, j, 0) * (1 - u) + old(i + 1, j, 0) * u) * (1 - v) + (old(i, j + 1, 0) * (1 - u) + old(i + 1, j + 1, 0) * u) * v; };
/** species and size at a point of the valley, by the rules that planted the earlier map; old coordinates */
function grove(x: number, z: number, y: number, slope: number, dice: number, dense: number): [string, number] | undefined {
  const forest = mask(2, x, z), n1 = vnoise(x * 0.011, z * 0.011), n2 = vnoise(x * 0.03 + 50, z * 0.03), dv = Math.hypot(x - L.village[0], z - L.village[1]), dc = Math.hypot(x - L.cove[0], z - L.cove[2]), crag = forest > 0.3 && slope > 0.62 && y > 40, city = Math.abs(x - 12) < 150 && Math.abs(z + 78) < 80, shore = y < 7.5; let k: string | undefined;
  if (y < 1.6 || slope > (crag ? 1.75 : 1.5)) return undefined;
  if (city) { if (dice < 0.05) k = dice < 0.012 ? 'maple' : 'broad'; }
  else if (dc < 105) { if (dice < 0.2 && slope < 1.1) k = dice < 0.018 ? 'maple' : (dice * 97) % 1 > 0.5 ? 'pine_a' : 'pine_b'; }
  else if (crag) { if (dice < 0.86) k = n2 > 0.35 ? ((dice * 7) % 1 > 0.5 ? 'pine_a' : 'pine_b') : 'conifer'; }
  else if (shore) { if (dice < 0.07 + 0.16 * Math.max(0, n2 - 0.55) && y > 2.1) k = 'palm'; }
  else if (dice < forest * 0.86) k = dv > L.village[2] && dv < L.village[2] + 40 && n2 > 0.52 ? 'bamboo' : y > 175 || n1 > 0.63 ? 'conifer' : n1 > 0.52 && y > 60 ? ((dice * 7) % 1 > 0.5 ? 'pine_a' : 'pine_b') : n2 > 0.76 ? ((dice * 29) % 1 > 0.35 ? 'maple' : 'broad') : (dice * 13) % 1 > 0.22 ? 'broad' : 'conifer';
  else if (dice > 0.985 && slope < 0.6) k = y > 60 ? (n2 > 0.5 ? 'pine_a' : 'pine_b') : 'broad';
  const fringe = !k && !city && !shore && dc > 105 && forest > 0.1 && forest < 0.62 && slope < 0.9 && dice > 0.6 && dice < 0.76; if (fringe) k = n1 > 0.6 ? 'conifer' : (dice * 31) % 1 > 0.35 ? 'broad' : 'conifer';
  // fewer trees on weak devices, but the same ones
  return k && (old(x, z, 9) < 0.45 + 0.55 * dense || crag) ? [k, (dc < 105 ? 0.62 : crag ? 0.78 : 1) * (y > 230 ? 0.72 : 1) * (fringe ? 0.38 : 1)] : undefined;
}

function plant(j: PlantJob): PlantResult {
  const out: Record<string, number[]> = {}, x0 = j.cx * CHUNK, z0 = j.cz * CHUNK; let min = Infinity, max = -Infinity;
  const add = (s: string, x: number, z: number, y: number, h: number, w: number, r: number, t: number, lean = 0) => (out[s] ??= []).push(x, y, z, h, w, r, t, lean);
  const step = 6.4, n = CHUNK / step;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const gx = j.cx * n + a, gz = j.cz * n + b, r1 = hash2(gx, gz, 1), r2 = hash2(gx, gz, 2), r3 = hash2(gx, gz, 3), r4 = hash2(gx, gz, 4), x = x0 + (a + 0.1 + 0.8 * r1) * step, z = z0 + (b + 0.1 + 0.8 * r2) * step;
    const h = sampleWorld(x, z); if (h < min) min = h; if (h > max) max = h;
    if (h < S.water + 0.8) continue;
    const region = S.region, road = S.roadD, pad = S.pad, wet = S.water, fl = S.fluid, slope = groundSlope(x, z); sampleWorld(x, z); const d = forestDensity(x, z, h, slope);
    if (region === 6 && outside(x - VX, z - VZ) === 0) {
      const ox = x - VX, oz = z - VZ; if (cleared(x, z) || mask(0, ox, oz) > 0.15 || mask(1, ox, oz) > 0.15 || farm(0, ox, oz) + farm(1, ox, oz) > 0.05 || riverAt(ox, oz)! > h - 0.4 || road < 3) continue;
      const t = grove(ox, oz, h, slope, r3, j.density), y = groundHeight(x, z), v = 0.78 + 0.5 * hash2(gx, gz, 5); if (t) { add(t[0], x, z, y - 0.15, t[1] * v * (0.86 + 0.32 * r4), t[1] * v * (0.84 + 0.36 * hash2(gx, gz, 6)), r4 * 40, hash2(gx, gz, 7)); continue; }
      const r5 = hash2(gx, gz, 8); if (pad > 0.8) continue; if (d > 0.12 && r5 < 0.3) add(r5 < 0.13 ? 'fern' : 'bush', x, z, y, 0.8 + r4, 0.8 + r4, r3 * 6.28, hash2(gx, gz, 9)); else if (r5 > (slope > 0.55 ? 0.88 : 0.97)) { const big = Math.pow(hash2(gx, gz, 10), 3) * 3.2 + 0.5; add(`rock_${'abc'[Math.floor(r4 * 3)]}_low`, x, z, y + big * 0.12, big, big, r3 * 6.28, region, 0.5 * (r4 - 0.5)); }
      continue;
    }
    let list = WOODS[region]; const y = groundHeight(x, z);
    // palms only where there is water, dunes stay empty
    const oasis = region === 4 && wet > 5 && h - wet < 9 && fl === 'water', grow = oasis ? 0.5 * (1 - pad * 0.4) : d * 0.82;
    if (r3 < grow * (0.45 + 0.55 * j.density) && road > 5) {
      const warm = noise(x / 90, z / 90, 401); if (region === 0) list = h > 420 ? [['pine_a', 0.35], ['pine_b', 0.3], ['conifer', 0.35]] : warm > 0.1 ? [['bamboo', 1]] : list;
      if (region === 2 && warm < -0.25) list = [['broad', 0.6], ['maple', 0.4]];
      let k = r4, s = list[0][0]; for (const [name, p] of list) { if (k < p) { s = name; break; } k -= p; }
      const big = region === 1 ? 1.35 + 0.9 * Math.max(0, noise(x / 160, z / 160, 402)) : region === 3 ? 0.9 : 1, size = big * (0.72 + 0.62 * hash2(gx, gz, 5));
      if (s !== 'dead') add(s, x, z, y - 0.15, size * (0.88 + 0.28 * hash2(gx, gz, 6)), size, r4 * 6.283 * 7, hash2(gx, gz, 7)); else if (r3 < 0.1) add('conifer', x, z, y - 0.2, 0.55 * size, 0.28 * size, r4 * 40, -1);
      continue;
    }
    if (pad > 0.8 || road < 4) continue;
    const r5 = hash2(gx, gz, 8);
    if (d > 0.12 && r5 < 0.3) { add(r5 < 0.13 ? 'fern' : 'bush', x, z, y, 0.8 + r4, 0.8 + r4, r3 * 6.28, hash2(gx, gz, 9)); continue; }
    const rocky = (slope > 0.55 ? 0.14 : 0.03) + (region === 3 || region === 5 ? 0.03 : 0);
    if (r5 > 1 - rocky) { const big = Math.pow(hash2(gx, gz, 10), 3) * 3.2 + 0.5; add(`rock_${'abc'[Math.floor(r4 * 3)]}_low`, x, z, y + big * 0.12, big, big, r3 * 6.28, region, 0.5 * (r4 - 0.5)); }
    else if (region === 3 && r5 > 0.9 && noise(x / 120, z / 120, 403) > 0.25) add('crystal', x, z, y - 0.4, 1.5 + 5 * r4 * r4, 0.5 + r4, r3 * 6.28, 0, 0.7 * (r1 - 0.5));
  }
  for (const [s, x, z, h, w, r] of garden) if (x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK) add(s, x, z, groundHeight(x, z) - 0.3, h, w, r, 0.5);
  const species: Record<string, Float32Array> = {}; for (const k in out) species[k] = Float32Array.from(out[k]);
  sampleWorld(x0 + CHUNK / 2, z0 + CHUNK / 2);
  return { kind: 'plant', id: j.id, species, min, max, biome: S.region };
}

listen((e: MessageEvent<TileJob | PlantJob>) => {
  const r = e.data.kind === 'tile' ? tile(e.data) : plant(e.data);
  postMessage(r, { transfer: r.kind === 'tile' ? [r.position.buffer, r.cover.buffer, r.cover2.buffer, r.tile.buffer, r.normals.buffer] : Object.values(r.species).map((a) => a.buffer) });
});
