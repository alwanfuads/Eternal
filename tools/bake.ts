/** Writes the overview atlas and the route planning grid: `npm run bake`. Run it again after any change in src/world. */
import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { paintAtlas } from '../src/world/cartography.ts';
import { WORLD_HALF, WORLD_SIZE } from '../src/world/constants.ts';
import '../src/world/caves.ts';
import { NAV_N, measure, packNav } from '../src/world/navgrid.ts';

const size = 2048, mpp = WORLD_SIZE / size, TILE = 512, n = NAV_N * NAV_N, PARTS = 16;

/** a job is an atlas tile (0..15) or a slice of the nav grid (16..31) */
function work(job: number) {
  if (job < 16) return paintAtlas(-WORLD_HALF + (job % 4) * TILE * mpp, -WORLD_HALF + Math.floor(job / 4) * TILE * mpp, mpp, TILE);
  const from = ((job - 16) * n) / PARTS, out = new Float32Array((n / PARTS) * 3);
  for (let i = 0; i < n / PARTS; i++) { const m = measure(from + i); out.set([m.h, m.flags, m.slope], i * 3); }
  return out;
}

if (!isMainThread) { for (const j of workerData as number[]) parentPort!.postMessage([j, work(j)]); }
else {
const dir = new URL('../public/assets/map/', import.meta.url); mkdirSync(dir, { recursive: true });
const t = performance.now(), px = Buffer.alloc(size * size * 4), h = new Float32Array(n), flags = new Uint8Array(n), slope = new Uint8Array(n), cpus = availableParallelism();
await Promise.all(Array.from({ length: cpus }, (_, w) => new Promise<void>((done, fail) => {
  const jobs = Array.from({ length: 32 }, (_, j) => j).filter((j) => j % cpus === w), worker = new Worker(new URL(import.meta.url), { workerData: jobs });
  worker.on('error', fail); worker.on('exit', () => done());
  worker.on('message', ([j, d]: [number, Uint8ClampedArray | Float32Array]) => {
    if (j < 16) for (let r = 0; r < TILE; r++) px.set(d.subarray(r * TILE * 4, (r + 1) * TILE * 4), ((Math.floor(j / 4) * TILE + r) * size + (j % 4) * TILE) * 4);
    else for (let i = 0, o = ((j - 16) * n) / PARTS; i < d.length / 3; i++) { h[o + i] = d[i * 3]; flags[o + i] = d[i * 3 + 1]; slope[o + i] = d[i * 3 + 2]; }
  });
})));
await sharp(px, { raw: { width: size, height: size, channels: 4 } }).removeAlpha().webp({ quality: 84 }).toFile(new URL('atlas.webp', dir).pathname);
// .bin, not .gz: some servers would unpack it on the way
const gz = gzipSync(packNav({ h, flags, slope }), { level: 9 }); writeFileSync(new URL('nav.bin', dir), gz);
console.log(`atlas ${size}², nav ${NAV_N}² (${(gz.length / 1e6).toFixed(2)} MB) in ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
