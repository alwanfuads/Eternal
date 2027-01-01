/** Shrinks model files without removing a triangle: `node tools/pack.mjs public/assets/models write`. Files already packed are skipped.
 *  Needs, outside the project's own packages: @gltf-transform/core, /extensions, /functions and meshoptimizer. */
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { dedup, quantize, reorder, weld, prune } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs'; import { join } from 'node:path'; import { gzipSync } from 'node:zlib';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); const root = process.argv[2], write = process.argv[3] === 'write'; let a = 0, b = 0, skip = [];
for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.glb')).sort()) {
  const p = join(root, f), d = readFileSync(p), j = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12))); if (j.extensionsUsed?.includes('EXT_meshopt_compression')) { skip.push(f); continue; }
  const doc = await io.read(p); await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER }); const o = await io.writeBinary(doc); a += d.length; b += o.length; if (d.length > 400000) console.log(f, d.length, '->', o.length, Object.keys(j.meshes[0].primitives[0].attributes).join(), j.extensionsUsed ?? ''); if (write) writeFileSync(p, o);
}
console.log('total', a, '->', b, 'skipped', skip.length, skip.slice(0, 20).join(' '));
