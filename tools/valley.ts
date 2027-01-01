/**
 * Packs the map of AncientLightElf/Three for this world:
 *   node tools/valley.ts <path to jade-spirit-valley/public/assets>
 * Writes public/assets/map/valley.bin: heights without any rounding, paths, wetness, forest, fields, the layout, and for models that
 * people walk on (bridges, stairs, terraces) the height of their floor.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';

const src = process.argv[2]; if (!src) throw new Error('usage: node tools/valley.ts <folder public/assets of jade-spirit-valley>');
const out = new URL('../public/assets/', import.meta.url).pathname, read = (f: string) => readFileSync(`${src}/terrain/${f}`), N = 1024, M = 512;

/** triangles of an uncompressed GLB in model space */
function triangles(file: string, only?: string[]): number[] {
  const b = readFileSync(`${src}/models/${file}.glb`), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len).toString()), bin = b.subarray(28 + len), tri: number[] = [], v = new THREE.Vector3();
  const visit = (i: number, parent: THREE.Matrix4) => {
    const n = j.nodes[i], m = n.matrix ? new THREE.Matrix4().fromArray(n.matrix) : new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(n.scale ?? [1, 1, 1]))); m.premultiply(parent);
    if (n.mesh !== undefined) for (const p of j.meshes[n.mesh].primitives) {
      if (only && !only.includes(j.materials[p.material].name)) continue; const a = j.accessors[p.attributes.POSITION], av = j.bufferViews[a.bufferView], x = j.accessors[p.indices], xv = j.bufferViews[x.bufferView], big = x.componentType === 5125; if (a.componentType !== 5126) throw new Error(`${file}: packed positions`);
      for (let k = 0; k < x.count; k++) { const o = (xv.byteOffset ?? 0) + (x.byteOffset ?? 0), q = big ? bin.readUInt32LE(o + k * 4) : bin.readUInt16LE(o + k * 2), s = (av.byteOffset ?? 0) + (a.byteOffset ?? 0) + q * (av.byteStride ?? 12); v.set(bin.readFloatLE(s), bin.readFloatLE(s + 4), bin.readFloatLE(s + 8)).applyMatrix4(m); tri.push(v.x, v.y, v.z); }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  for (const i of j.scenes[j.scene ?? 0].nodes) visit(i, new THREE.Matrix4()); return tri;
}

const STEP = 0.5, VOID = -32768;
/** highest floor below `cap` on a grid of half metres, in centimetres; handrails and posts do not count */
function floor(tri: number[], cap: number) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < tri.length; i += 3) { x0 = Math.min(x0, tri[i]); x1 = Math.max(x1, tri[i]); z0 = Math.min(z0, tri[i + 2]); z1 = Math.max(z1, tri[i + 2]); }
  const nx = Math.ceil((x1 - x0) / STEP) + 1, nz = Math.ceil((z1 - z0) / STEP) + 1, h = new Float32Array(nx * nz).fill(-Infinity);
  for (let t = 0; t < tri.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tri.slice(t, t + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nl = Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), ny, (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)); if (ny / nl < 0.5) continue;
    for (let j = Math.ceil((Math.min(az, bz, cz) - z0) / STEP); j <= (Math.max(az, bz, cz) - z0) / STEP; j++) for (let i = Math.ceil((Math.min(ax, bx, cx) - x0) / STEP); i <= (Math.max(ax, bx, cx) - x0) / STEP; i++) {
      const x = x0 + i * STEP, z = z0 + j * STEP, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * ay + v * by + (1 - u - v) * cy; if (y < cap && y > h[j * nx + i]) h[j * nx + i] = y;
    }
  }
  const o = new Int16Array(nx * nz).fill(VOID);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const y = h[j * nx + i]; if (y === -Infinity) continue; const near: number[] = []; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const q = h[(j + b) * nx + i + a]; if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz && q > -Infinity) near.push(q); } near.sort((a, b) => a - b); if (y < near[near.length >> 1] + 0.62) o[j * nx + i] = Math.round(y * 100); }
  return { x0, z0, nx, nz, d: o };
}

const A = 'architecture/', WALK: [name: string, file: string, cap: number, only?: string[]][] = [['bridge', A, 2.75], ['elven_bridge', A, 2.4], ['elven_stair', A, 99], ['elven_plaza', A, 0.6], ['elven_throne', A, 3], ['dock', A, 9], ['pier', A, 9], ['qingyun_bridge', A, 9], ['pavilion', A, 1.6], ['qingyun_pavilion', A, 1.6], ['qingyun_garden', 'qingyun/', 99, ['ground', 'slab']]];
const decks: Record<string, { x0: number; z0: number; nx: number; nz: number; at: number }> = {}, grids: Int16Array[] = []; let at = 0;
for (const [name, dir, cap, only] of WALK) { const { d, ...g } = floor(triangles(dir + name, only), cap); decks[name] = { ...g, at }; at += d.length; grids.push(d); const v = [...d].filter((q) => q !== VOID); console.log(name.padEnd(18), `${g.nx}×${g.nz}`, 'floor', Math.min(...v) / 100, 'to', Math.max(...v) / 100); }

// the sword under the garden, as boxes for collision
const blade: number[][] = [], t = triangles('qingyun/qingyun_sword_lod1'); { let lo = Infinity; for (let i = 1; i < t.length; i += 3) lo = Math.min(lo, t[i]); for (let y = -12; y > lo; y -= 18) { const b = [y - 18, y, Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < t.length; i += 3) if (t[i + 1] <= y && t[i + 1] >= y - 18) { b[2] = Math.min(b[2], t[i]); b[3] = Math.max(b[3], t[i]); b[4] = Math.min(b[4], t[i + 2]); b[5] = Math.max(b[5], t[i + 2]); } if (b[2] < b[3]) blade.push(b.map((q) => Math.round(q * 10) / 10)); } }

const raw = read('height.bin'), q = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), mask = read('mask.bin'), farm = read('farm.bin'), L = JSON.parse(read('layout.json').toString()), plan = JSON.parse(readFileSync(`${src}/models/qingyun/qingyun.json`, 'utf8'));
const planes = new Uint8Array(N * N * 2); let bad = 0;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, p = i && j ? q[k - 1] + q[k - N] - q[k - N - 1] : i ? q[k - 1] : j ? q[k - N] : 0, d = q[k] - p, z = d >= 0 ? d * 2 : -d * 2 - 1; if (z > 65535) bad++; planes[k] = z & 255; planes[N * N + k] = z >> 8; }
if (bad) throw new Error(`${bad} steps are too high for the code`);
const side = new Uint8Array(M * M * 3 + N * N * 2); for (let c = 0; c < 3; c++) for (let i = 0; i < M * M; i++) side[c * M * M + i] = mask[i * 4 + c]; for (let c = 0; c < 2; c++) for (let i = 0; i < N * N; i++) side[M * M * 3 + c * N * N + i] = farm[i * 2 + c];
for (const k of ['sunSet', 'sunTop', 'arc', 'mist', 'n', 'size', 'spawnYaw']) delete L[k];
const head = new TextEncoder().encode(JSON.stringify({ layout: L, decks, blade, portal: plan.place.portal[0] })), pad = (4 - (head.length % 4)) % 4, all = Buffer.concat([new Uint8Array(new Uint32Array([head.length + pad]).buffer), head, Buffer.alloc(pad, 32), planes, side, ...grids.map((g) => new Uint8Array(g.buffer))]), gz = gzipSync(all, { level: 9 });
mkdirSync(`${out}map`, { recursive: true }); writeFileSync(`${out}map/valley.bin`, gz); console.log(`valley.bin ${(gz.length / 1e6).toFixed(2)} MB`);

// models that this world did not have yet
mkdirSync(`${out}models/qingyun`, { recursive: true });
for (const m of ['barn', 'fence', 'wall', 'wizard_tower', 'rowboat', 'elven_bridge', 'elven_rail', 'elven_throne', 'qingyun_bridge']) copyFileSync(`${src}/models/architecture/${m}.glb`, `${out}models/architecture/${m}.glb`);
for (const m of ['garden', 'plants', 'willow_lod0', 'willow_lod1', 'bodhi_lod0', 'bodhi_lod1', 'bodhi_lod2']) copyFileSync(`${src}/models/qingyun/qingyun_${m}.glb`, `${out}models/qingyun/${m}.glb`);
copyFileSync(`${src}/models/qingyun/qingyun.json`, `${out}models/qingyun/plan.json`);
