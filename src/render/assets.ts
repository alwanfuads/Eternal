import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bytes } from '../core/data.ts';
import { G, patch } from './air.ts';

export const BASE = `${import.meta.env.BASE_URL}assets`;
/** order of the layers in the ground arrays, metres per repeat */
export const GROUND: [name: string, size: number][] = [['grass', 4], ['forest', 4], ['sand', 4], ['gravel', 4], ['path', 4], ['soil', 4], ['rock', 8]];
/** building materials: metres per repeat, wood grain runs along U in the picture */
const BUILD: Record<string, { size: number; turn?: boolean; rough: number; from?: string; tint?: number }> = {
  wood: { size: 1.5, turn: true, rough: 0.72 }, woodDark: { size: 1.5, turn: true, rough: 0.68 }, plaster: { size: 3, rough: 0.9 }, roof: { size: 2.2, rough: 0.6 }, roofRed: { size: 2.6, rough: 0.75 }, stone: { size: 2.6, rough: 0.85 }, thatch: { size: 2, rough: 0.95 }, bark: { size: 1.4, rough: 0.95 }, paving: { size: 3.6, rough: 0.9, from: 'stone', tint: 0xd8cdb8 },
};

/** model files hold small integers (`tools/pack.mjs`); the world merges, bends and measures plain numbers */
function floats(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(); if (g.index) out.setIndex(g.index.clone());
  for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize, d = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) d[i * n + k] = a.getComponent(i, k); out.setAttribute(name, new THREE.BufferAttribute(d, n)); }
  return out;
}

export class Assets {
  readonly materials: Record<string, THREE.MeshStandardMaterial> = {};
  readonly failed: string[] = [];
  private ktx: KTX2Loader; private gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); private models = new Map<string, Promise<GLTF>>(); private aniso: number;
  private done = 0; private total = 0; onProgress: (f: number) => void = () => {};

  constructor(r: THREE.WebGLRenderer, aniso: number) { this.ktx = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(r); this.aniso = Math.min(aniso, r.capabilities.getMaxAnisotropy()); this.gltf.setKTX2Loader(this.ktx); }

  private async track<T>(name: string, p: Promise<T>): Promise<T> { this.total++; try { return await p; } catch (e) { this.failed.push(name); throw e; } finally { this.onProgress(++this.done / this.total); } }
  texture(name: string): Promise<THREE.CompressedTexture> { return this.track(name, bytes(`${BASE}/textures/${name}.ktx2`).then((d) => new Promise<THREE.CompressedTexture>((ok, no) => this.ktx.parse(d.buffer, ok, no)))); }
  model(path: string): Promise<GLTF> { let m = this.models.get(path); if (!m) this.models.set(path, (m = this.track(path, bytes(`${BASE}/${path}.glb`).then((d) => this.gltf.parseAsync(d.buffer, ''))))); return m; }

  /** starts the count of `onProgress` again */
  begin() { this.done = this.total = 0; }
  /** gives back the memory of a model nobody shows any more; it can be loaded again */
  free(path: string) {
    const m = this.models.get(path); if (!m) return; this.models.delete(path);
    void m.then(({ scene }) => scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; (o.geometry as THREE.BufferGeometry).dispose(); for (const mat of [o.material].flat() as THREE.Material[]) { for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose(); mat.dispose(); } }), () => undefined);
  }

  /** material name → geometry in model space */
  async parts(path: string): Promise<Map<string, THREE.BufferGeometry>> {
    const out = new Map<string, THREE.BufferGeometry>(), { scene } = await this.model(path); scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (o instanceof THREE.Mesh) out.set((o.material as THREE.Material).name, floats(o.geometry as THREE.BufferGeometry).applyMatrix4(o.matrixWorld)); });
    return out;
  }

  /** seven transcoded pictures become one array texture that stays compressed on the GPU */
  private async array(suffix: string): Promise<THREE.CompressedArrayTexture> {
    const t = await Promise.all(GROUND.map(([n]) => this.texture(`ground_${n}${suffix}`))), first = t[0];
    const mips = first.mipmaps!.map((m, l) => { const size = m.data.byteLength, d = new Uint8Array(size * t.length); t.forEach((x, i) => { const s = x.mipmaps![l].data; d.set(new Uint8Array(s.buffer, s.byteOffset, s.byteLength), size * i); }); return { data: d, width: m.width, height: m.height }; });
    const a = new THREE.CompressedArrayTexture(mips as unknown as ImageData[], mips[0].width, mips[0].height, t.length, first.format as THREE.CompressedPixelFormat, first.type);
    a.wrapS = a.wrapT = THREE.RepeatWrapping; a.minFilter = THREE.LinearMipmapLinearFilter; a.magFilter = THREE.LinearFilter; a.anisotropy = this.aniso; a.colorSpace = first.colorSpace; a.needsUpdate = true; t.forEach((x) => x.dispose());
    return a;
  }
  private floor?: Promise<{ color: THREE.CompressedArrayTexture; normal: THREE.CompressedArrayTexture }>;
  ground() { return (this.floor ??= this.layers()); }
  private async layers() { const [color, normal] = await Promise.all([this.array(''), this.array('_n')]); return { color, normal }; }

  async loadMaterials() {
    const set = (t: THREE.Texture, p: { size: number; turn?: boolean }) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.setScalar(1 / p.size); if (p.turn) c.rotation = Math.PI / 2; c.anisotropy = this.aniso; c.needsUpdate = true; return c; };
    await Promise.all(Object.entries(BUILD).map(async ([name, p]) => { const [d, n] = await Promise.all([this.texture(p.from ?? name), this.texture(`${p.from ?? name}_n`)]); this.materials[name] = new THREE.MeshStandardMaterial({ name, color: p.tint ?? 0xffffff, map: set(d, p), normalMap: set(n, p), roughness: p.rough }); }));
    const flat = (name: string, o: THREE.MeshStandardMaterialParameters) => (this.materials[name] = new THREE.MeshStandardMaterial({ name, ...o }));
    flat('gold', { color: 0xc9973f, metalness: 0.85, roughness: 0.38 }); flat('iron', { color: 0x3a3b3e, metalness: 0.7, roughness: 0.55 }); flat('cloth', { color: 0x7d1c1a, roughness: 0.9, side: THREE.DoubleSide }); flat('banner', { color: 0x12402a, roughness: 0.85, side: THREE.DoubleSide }); flat('canvas', { color: 0xd9cdb0, roughness: 0.95, side: THREE.DoubleSide });
    for (const [n, c, e, i] of [['paper', 0xb98d55, 0xff9a40, 0.5], ['glow_warm', 0xe8b26a, 0xffab4e, 1.4], ['glow', 0x2a7f86, 0x35e6ff, 1.8]] as const) flat(n, { color: c, emissive: e, emissiveIntensity: i, roughness: 0.6 });
    this.materials.rock = patch(new THREE.MeshStandardMaterial({ name: 'rock', color: 0x9a9a94, roughness: 0.95, vertexColors: false }), 'rock', () => {});
    const leafMap = await this.texture('foliage'); leafMap.anisotropy = this.aniso; leafMap.needsUpdate = true;
    this.leafMap = leafMap;
  }
  leafMap!: THREE.Texture;
}

/** sway shared by trees and grass; `k` is how far a vertex may move, in metres */
export const WIND_GLSL = /* glsl */ `
uniform float uTime; uniform vec3 uWind; uniform vec2 uOrigin;
vec3 windOffset(vec3 w, float k){
  w.xz += uOrigin; float along = dot(w.xz, uWind.xy), side = dot(w.xz, vec2(-uWind.y, uWind.x));
  float gust = smoothstep(-.35, 1., sin(along * .06 - uTime * 1.05 + sin(side * .035) * 1.6) * .65 + sin(along * .021 - uTime * .42) * .55), flut = sin(uTime * 4.3 + w.x * 1.9 + w.y * 2.3) * .5 + sin(uTime * 6.1 + w.z * 2.7) * .5;
  return (vec3(uWind.x, -.16, uWind.y) * (gust * .8 + sin(uTime * 1.7 + along * .35) * .14) + vec3(-uWind.y, .25, uWind.x) * flut * (.05 + .13 * gust)) * k * uWind.z * .42;
}`;
export { G };
