/**
 * Encodes the source images of AncientLightElf/Three as KTX2 (Basis Universal):
 *   node tools/textures.ts <path to jade-spirit-valley/public/assets/textures> [name of a single picture]
 * Colour uses ETC1S, normal maps and the foliage atlas UASTC. The phone transcodes them to ASTC or ETC2, a quarter of the memory of RGBA.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

const GROUND = ['grass', 'forest', 'sand', 'gravel', 'path', 'soil', 'rock'], BUILD = ['wood', 'woodDark', 'plaster', 'roof', 'roofRed', 'stone', 'thatch', 'bark'];
type Job = { out: string; src: string; size: number; normal: boolean; flip: boolean; alpha?: string };
const only = process.argv[3], jobs: Job[] = [
  // ground layers are addressed by world position, row 0 = north; building maps follow the OpenGL convention of their generator
  ...GROUND.flatMap((n): Job[] => [{ out: `ground_${n}`, src: `${n}_diff`, size: 1024, normal: false, flip: false }, { out: `ground_${n}_n`, src: `${n}_nor`, size: 512, normal: true, flip: false }]),
  ...BUILD.flatMap((n): Job[] => [{ out: n, src: `${n}_diff`, size: 512, normal: false, flip: true }, { out: `${n}_n`, src: `${n}_nor`, size: 512, normal: true, flip: true }]),
  { out: 'qingyun', src: 'qingyun_foliage', alpha: '', size: 1024, normal: false, flip: false },
  { out: 'foliage', src: 'foliage_diff', alpha: 'foliage_alpha', size: 1024, normal: false, flip: false },
].filter((j) => !only || j.out === only);

async function encode(dir: string, j: Job) {
  if (j.alpha === '') { const own = new Uint8Array(await sharp(`${dir}/${j.src}.webp`).resize(j.size, j.size).ensureAlpha().png().toBuffer()); return pack(own, j, true); }
  let img = sharp(`${dir}/${j.src}.webp`).resize(j.size, j.size).removeAlpha(); if (j.flip) img = img.flip();
  const rgb = await img.raw().toBuffer(), a = j.alpha ? await sharp(`${dir}/${j.alpha}.webp`).resize(j.size, j.size).removeAlpha().extractChannel(0).raw().toBuffer() : undefined;
  const px = new Uint8Array(j.size * j.size * 4); for (let i = 0, n = j.size * j.size; i < n; i++) { px[i * 4] = rgb[i * 3]; px[i * 4 + 1] = rgb[i * 3 + 1]; px[i * 4 + 2] = rgb[i * 3 + 2]; px[i * 4 + 3] = a ? a[i] : 255; }
  const uastc = j.normal || !!a;
  const png = new Uint8Array(await sharp(Buffer.from(px.buffer), { raw: { width: j.size, height: j.size, channels: 4 } }).png().toBuffer());
  return pack(png, j, uastc);
}
function pack(png: Uint8Array, j: Job, uastc: boolean) {
  return encodeToKTX2(png, {
    isUASTC: uastc, needSupercompression: uastc, isNormalMap: j.normal, isPerceptual: !j.normal, isSetKTX2SRGBTransferFunc: !j.normal, generateMipmap: true, qualityLevel: 190, compressionLevel: 2, enableDebug: false,
    imageDecoder: async (b: Uint8Array) => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; },
  });
}

if (!isMainThread) {
  const { dir, list, out } = workerData as { dir: string; list: Job[]; out: string };
  for (const j of list) { const d = await encode(dir, j); writeFileSync(`${out}/${j.out}.ktx2`, d); parentPort!.postMessage(`${j.out}  ${(d.length / 1024).toFixed(0)} kB`); }
} else {
  const dir = process.argv[2]; if (!dir) throw new Error('usage: node tools/textures.ts <folder with the source .webp files>');
  const out = new URL('../public/assets/textures', import.meta.url).pathname, cpus = availableParallelism(); mkdirSync(out, { recursive: true });
  await Promise.all(Array.from({ length: cpus }, (_, w) => new Promise<void>((ok, fail) => { const k = new Worker(new URL(import.meta.url), { workerData: { dir, out, list: jobs.filter((_, i) => i % cpus === w) } }); k.on('message', (m) => console.log(m)); k.on('error', fail); k.on('exit', () => ok()); })));
}
