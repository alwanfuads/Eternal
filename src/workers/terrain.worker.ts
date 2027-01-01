/** Builds terrain tiles and plants chunks. Pure arithmetic on the shared elevation function. */
import { CHUNK } from '../world/constants.ts';
import { C, caveSpace, caves } from '../world/caves.ts';
import { S, elevation, forestDensity, groundCover, groundHeight, groundSlope, sampleWorld } from '../world/elevation.ts';
import { clamp, hash2, noise } from '../world/noise.ts';

export interface TileJob { kind: 'tile'; id: number; x: number; z: number; size: number; res: number; layer: number }
export interface TileResult { kind: 'tile'; id: number; position: Float32Array; cover: Uint8Array; cover2: Uint8Array; tile: Float32Array; normals: Uint8Array; min: number; max: number; /** triangles cut out for cave mouths */ holes?: Uint32Array }
export interface PlantJob { kind: 'plant'; id: number; cx: number; cz: number; density: number }
/** per species: x, y, z, height scale, width scale, turn, tint, lean */
export interface PlantResult { kind: 'plant'; id: number; species: Record<string, Float32Array>; min: number; max: number; biome: number }


const cov = new Float64Array(8);

function tile(j: TileJob): TileResult {
  const { res, size } = j, N = res * 2 + 1, step = size / (N - 1), W = N + 2, H = new Float32Array(W * W), F = new Float32Array(N * N), n = res + 1, skirt = n * 4, V = n * n + skirt;
  const position = new Float32Array(V * 3), cover = new Uint8Array(V * 4), cover2 = new Uint8Array(V * 4), uv = new Float32Array(V * 3), normals = new Uint8Array(N * N * 4);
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

  let holes: Uint32Array | undefined;
  if (leaf) for (const c of caves) {
    const m = c.nodes[0], e = c.nodes[1]; if (Math.max(m.x, e.x) + 12 < j.x || Math.min(m.x, e.x) - 12 > j.x + size || Math.max(m.z, e.z) + 12 < j.z || Math.min(m.z, e.z) - 12 > j.z + size) continue;
    const cut: number[] = [], P = (i: number) => position[i * 3 + 1];
    for (let k = 0; k < res; k++) for (let i = 0; i < res; i++) {
      const a = k * n + i, x = j.x + (i + 0.5) * step * 2, z = j.z + (k + 0.5) * step * 2, lo = Math.min(P(a), P(a + 1), P(a + n), P(a + n + 1)), hi = Math.max(P(a), P(a + 1), P(a + n), P(a + n + 1));
      if (hi - lo > 1.8 && caveSpace(x, z) && C.cave === c && C.inside > 0.6 && lo < C.ceiling && hi > C.floor + 1.2) cut.push(k * res + i);
    }
    if (cut.length) holes = Uint32Array.from(cut);
  }
  return { kind: 'tile', id: j.id, position, cover, cover2, tile: uv, normals, min: min - drop, max, holes };
}

/** what grows in each region: species with their share */
const WOODS: [string, number][][] = [
  [['pine_a', 0.3], ['pine_b', 0.28], ['bamboo', 0.22], ['conifer', 0.2]], [['broad', 0.55], ['conifer', 0.3], ['maple', 0.15]], [['peach', 0.72], ['broad', 0.28]], [['conifer', 1]], [['palm', 1]], [['dead', 1]],
];
function plant(j: PlantJob): PlantResult {
  const out: Record<string, number[]> = {}, x0 = j.cx * CHUNK, z0 = j.cz * CHUNK; let min = Infinity, max = -Infinity;
  const add = (s: string, x: number, z: number, y: number, h: number, w: number, r: number, t: number, lean = 0) => (out[s] ??= []).push(x, y, z, h, w, r, t, lean);
  const step = 6.4, n = CHUNK / step;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const gx = j.cx * n + a, gz = j.cz * n + b, r1 = hash2(gx, gz, 1), r2 = hash2(gx, gz, 2), r3 = hash2(gx, gz, 3), r4 = hash2(gx, gz, 4), x = x0 + (a + 0.1 + 0.8 * r1) * step, z = z0 + (b + 0.1 + 0.8 * r2) * step;
    const h = sampleWorld(x, z); if (h < min) min = h; if (h > max) max = h;
    if (h < S.water + 0.8) continue;
    const region = S.region, road = S.roadD, pad = S.pad, wet = S.water, fl = S.fluid, slope = groundSlope(x, z); sampleWorld(x, z); const d = forestDensity(x, z, h, slope);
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
  const species: Record<string, Float32Array> = {}; for (const k in out) species[k] = Float32Array.from(out[k]);
  sampleWorld(x0 + CHUNK / 2, z0 + CHUNK / 2);
  return { kind: 'plant', id: j.id, species, min, max, biome: S.region };
}

onmessage = (e: MessageEvent<TileJob | PlantJob>) => {
  const r = e.data.kind === 'tile' ? tile(e.data) : plant(e.data);
  postMessage(r, { transfer: r.kind === 'tile' ? [r.position.buffer, r.cover.buffer, r.cover2.buffer, r.tile.buffer, r.normals.buffer] : Object.values(r.species).map((a) => a.buffer) });
};
