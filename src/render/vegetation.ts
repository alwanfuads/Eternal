import * as THREE from 'three';
import type { Quality } from '../core/quality.ts';
import type { Chunk } from '../managers/ChunkManager.ts';
import { PLANT } from '../world/plants.ts';
import { G, patch } from './air.ts';
import { WIND_GLSL, type Assets } from './assets.ts';

const TREES = ['pine_a', 'pine_b', 'bamboo', 'conifer', 'broad', 'maple', 'palm', 'peach'] as const;
const SMALL = ['bush', 'fern', 'rock_a_low', 'rock_b_low', 'rock_c_low', 'crystal'] as const;
type Tree = (typeof TREES)[number];
/** rock tint per region */
const STONE = [0x9fa39a, 0x8b9484, 0xa39a90, 0xc3d0dc, 0xd0a06c, 0x4c423f, 0x94998c].map((c) => new THREE.Color(c));

/** light that passes through leaves, soft normals and the darkness inside a crown */
export function leafMaterial(map: THREE.Texture | null, alphaTest: number, key: string, garden = false) {
  // garden plants carry their own colour; occlusion and sway lie in a separate attribute
  return patch(new THREE.MeshStandardMaterial({ map, alphaTest, side: THREE.DoubleSide, roughness: 0.78, vertexColors: garden }), key, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${garden ? 'attribute vec4 _wind;' : 'attribute vec4 color;'} varying float vOcc;\n${WIND_GLSL}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vOcc = ${garden ? '_wind.w' : 'color.r'};
      #ifdef USE_INSTANCING
        transformed += transpose(mat3(instanceMatrix)) * windOffset((modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz, ${garden ? '_wind.x * .55' : 'color.g'}) / max(.05, dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz));
      ${garden ? '#else\n        transformed += transpose(mat3(modelMatrix)) * windOffset((modelMatrix * vec4(transformed, 1.)).xyz, _wind.x * .55);' : ''}
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOcc;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix(.35, 1., vOcc); reflectedLight.directDiffuse *= mix(.45, 1., vOcc); reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .25;
      #if NUM_DIR_LIGHTS > 0
      { vec3 ld = directionalLights[0].direction; float back = pow(max(dot(-normalize(vViewPosition), ld), 0.), 3.) * .9 + max(dot(-normal, ld), 0.) * .45; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., 1., .55) * directionalLights[0].color * back * mix(.35, 1., vOcc) * .32; }
      #endif`);
  });
}

interface Layer { mesh: THREE.InstancedMesh; cap: number }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _f = new THREE.Frustum(), _b = new THREE.Sphere();

/** Draws the plants of all loaded chunks: full models close by, simple ones further out, billboards in the distance. */
export class Vegetation {
  private near = new Map<Tree, Layer[]>(); private mid = new Map<Tree, Layer[]>(); private small = new Map<string, Layer[]>(); private far!: THREE.Mesh; private farCap: number; private size = new Map<Tree, { h: number; w: number; cx: number }>();
  private at = new THREE.Vector3(1e9, 0, 0); private look = new THREE.Vector3(); private q: Quality; private root: THREE.Object3D; private stale = true;
  count = 0;

  constructor(root: THREE.Object3D, q: Quality) { this.root = root; this.q = q; this.farCap = Math.round(26000 * q.density); }

  async build(a: Assets, r: THREE.WebGLRenderer) {
    const leaf = leafMaterial(a.leafMap, 0.4, 'leaf'), rock = new THREE.MeshStandardMaterial({ map: a.materials.stone.map, normalMap: a.materials.stone.normalMap, roughness: 0.95 }), q = this.q, parts = new Map<Tree, Map<string, THREE.BufferGeometry>>();
    const make = (geo: Map<string, THREE.BufferGeometry>, mat: (n: string) => THREE.Material, cap: number, shadow: boolean): Layer[] => [...geo].map(([n, g]) => { const mesh = new THREE.InstancedMesh(g, mat(n), cap); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.receiveShadow = true; this.root.add(mesh); return { mesh, cap }; });
    await Promise.all(TREES.map(async (t) => {
      const two = t === 'peach' ? [1, 2] : [0, 1], [hi, lo] = await Promise.all(two.map((l) => a.parts(`models/nature/${t}_lod${l}`)));
      let mat = (n: string): THREE.Material => (n === 'bark' ? a.materials.bark : leaf);
      if (t === 'peach') { const g = await a.model('models/nature/peach_lod2'), own = new Map<string, THREE.Material>(); g.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; own.set(m.name, m.name === 'blossom' ? Object.assign(leafMaterial(m.map!, 0.35, 'blossom'), { name: 'blossom' }) : m); } }); mat = (n) => own.get(n)!; }
      if (q.trees[0]) this.near.set(t, make(hi, mat, 220, q.shadow > 0)); this.mid.set(t, make(lo, mat, 1400, false)); parts.set(t, lo);
      const box = new THREE.Box3(); for (const g of lo.values()) { g.computeBoundingBox(); box.union(g.boundingBox!); } this.size.set(t, { h: box.max.y, w: Math.max(box.max.x - box.min.x, 1) / 2, cx: (box.max.x + box.min.x) / 2 });
      this.mats.set(t, mat);
    }));
    await Promise.all(SMALL.map(async (s) => {
      if (s === 'crystal') { const g = new THREE.CylinderGeometry(0.02, 0.34, 1, 6, 1).translate(0, 0.5, 0), b = g.clone().scale(0.6, 0.6, 0.6).rotateZ(0.5).translate(0.25, 0, 0.1); const m = new THREE.MeshStandardMaterial({ color: 0xa9dcf5, emissive: 0x3f8fc4, emissiveIntensity: 0.5, roughness: 0.12, metalness: 0.1, flatShading: true }); this.small.set(s, [...make(new Map([['c', g]]), () => m, 420, true), ...make(new Map([['c', b]]), () => m, 420, false)]); return; }
      const g = await a.parts(`models/nature/${s}`); this.small.set(s, make(g, (n) => (n === 'rock' ? rock : leaf), s === 'bush' || s === 'fern' ? 700 : 500, s.startsWith('rock') && q.shadow > 0));
    }));
    this.far = this.impostors(r, parts); this.root.add(this.far);
  }
  private mats = new Map<Tree, (n: string) => THREE.Material>();

  /** one picture per species, taken from its simple model */
  private impostors(r: THREE.WebGLRenderer, parts: Map<Tree, Map<string, THREE.BufferGeometry>>) {
    const W = 192, H = 384, rt = new THREE.WebGLRenderTarget(W * TREES.length, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -50, 50), old = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), tone = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.setClearColor(0x3a4a2c, 0); r.clear(); r.autoClear = false;
    TREES.forEach((t, i) => {
      const s = this.size.get(t)!; scene.clear();
      for (const [n, g] of parts.get(t)!) { const src = this.mats.get(t)!(n) as THREE.MeshStandardMaterial, m = new THREE.MeshBasicMaterial({ map: src.map, color: n === 'bark' ? 0xb0a090 : 0xffffff, alphaTest: n === 'bark' ? 0 : 0.3, side: THREE.DoubleSide, fog: false });
        m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 color; varying float vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = color.r;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vO;').replace('#include <opaque_fragment>', 'outgoingLight *= mix(.45, 1., vO); diffuseColor.a = 1.;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'impostor-source'; scene.add(new THREE.Mesh(g, m)); }
      cam.left = s.cx - s.w; cam.right = s.cx + s.w; cam.top = s.h; cam.bottom = 0; cam.updateProjectionMatrix(); cam.position.set(0, 0, 0);
      rt.viewport.set(i * W, 0, W, H); rt.scissor.set(i * W, 0, W, H); rt.scissorTest = true; r.setRenderTarget(rt); r.render(scene, cam);
    });
    r.autoClear = true; r.toneMapping = tone; r.setRenderTarget(old); r.setClearColor(clear, alpha);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(this.farCap * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(this.farCap * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    const range = { value: new THREE.Vector2(this.q.trees[1], this.q.trees[2]) };
    const m = patch(new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: 0.38, side: THREE.DoubleSide }), 'impostor', (s) => {
      s.uniforms.uRange = range;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 spot, kind; uniform vec2 uRange; varying vec3 vTint;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = vec2((kind.y + .01 + uv.x * .98) / ${TREES.length}., uv.y);`)
        .replace('#include <beginnormal_vertex>', 'vec3 toEye = cameraPosition - (modelMatrix * vec4(spot.xyz, 1.)).xyz; vec3 objectNormal = normalize(vec3(0., .75, 0.) + normalize(vec3(toEye.x, .01, toEye.z)) * .55 + vec3(toEye.z, 0., -toEye.x) / (length(toEye.xz) + .01) * position.x * .5);')
        .replace('#include <begin_vertex>', `float ed = length(toEye); float keep = smoothstep(uRange.x - 14., uRange.x, ed) * (1. - smoothstep(uRange.y * .86, uRange.y, ed + kind.z * 60.));
          vec2 side = normalize(vec2(toEye.z, -toEye.x)); vec3 transformed = spot.xyz + vec3(side.x, 0., side.y) * position.x * kind.x * keep + vec3(0., position.y * spot.w * keep, 0.); vTint = mix(vec3(.82, .92, .9), vec3(1.12, 1.04, .86), kind.z);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTint * 1.1;');
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
  }

  /** chunks were loaded or unloaded */
  invalidate() { this.stale = true; }

  update(camera: THREE.PerspectiveCamera, ox: number, oz: number, chunks: Iterable<Chunk>) {
    const c = camera.position, x = c.x + ox, z = c.z + oz, dir = camera.getWorldDirection(_s);
    if (!this.stale && Math.hypot(this.at.x - x, this.at.y - c.y, this.at.z - z) < 5 && this.look.dot(dir) > 0.985) return;
    const moved = Math.hypot(this.at.x - x, this.at.z - z) > 30; this.at.set(x, c.y, z); this.look.copy(dir);
    const [r0, r1, r2] = this.q.trees, list = [...chunks], rebuild = this.stale || moved; this.stale = false;
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const l of [...this.near.values(), ...this.mid.values(), ...this.small.values()].flat()) l.mesh.count = 0;
    const put = (layers: Layer[] | undefined, d: Float32Array, i: number, tint: THREE.Color) => { if (!layers) return; _m.compose(_p.set(d[i], d[i + 1], d[i + 2]), _q.setFromEuler(_e.set(d[i + 7], d[i + 5], 0, 'YXZ')), _s.set(d[i + 4], d[i + 3], d[i + 4])); for (const l of layers) { const n = l.mesh.count; if (n >= l.cap) return; l.mesh.setMatrixAt(n, _m); l.mesh.setColorAt(n, tint); l.mesh.count = n + 1; } };
    this.count = 0;
    for (const k of list) {
      const dx = k.x + 64 - x, dz = k.z + 64 - z, d = Math.hypot(dx, dz); if (d > r1 + 92) continue;
      _b.center.set(k.x + 64 - ox, (k.min + k.max) / 2 + 6, k.z + 64 - oz); _b.radius = 100 + (k.max - k.min) / 2; if (d > 130 && !_f.intersectsSphere(_b)) continue;
      for (const s in k.plants) {
        const a = k.plants[s], tree = (TREES as readonly string[]).includes(s), lo = this.mid.get(s as Tree), hi = this.near.get(s as Tree), sm = this.small.get(s);
        for (let i = 0; i < a.length; i += PLANT) {
          const q = Math.hypot(a[i] - x, a[i + 1] - c.y, a[i + 2] - z);
          if (tree) { if (q > r1) continue; const t = a[i + 6]; put(q < r0 ? hi : lo, a, i, t < 0 ? _c.set(0x3b2f2a) : _c.setRGB(0.84 + 0.3 * t, 0.94 + 0.1 * t, 0.9 - 0.14 * t)); }
          else { if (q > (s === 'fern' ? r1 * 0.35 : s === 'bush' ? r1 * 0.6 : r1)) continue; put(sm, a, i, s.startsWith('rock') ? STONE[a[i + 6]] : _c.setRGB(1, 1, 1)); }
          this.count++;
        }
      }
    }
    for (const l of [...this.near.values(), ...this.mid.values(), ...this.small.values()].flat()) { if (!l.mesh.count) continue; const im = l.mesh.instanceMatrix, ic = l.mesh.instanceColor!; im.clearUpdateRanges(); im.addUpdateRange(0, l.mesh.count * 16); im.needsUpdate = true; ic.clearUpdateRanges(); ic.addUpdateRange(0, l.mesh.count * 3); ic.needsUpdate = true; }
    if (!rebuild) return;
    const g = this.far.geometry as THREE.InstancedBufferGeometry, spot = g.attributes.spot as THREE.InstancedBufferAttribute, kind = g.attributes.kind as THREE.InstancedBufferAttribute; let n = 0;
    for (const k of list) { if (Math.hypot(k.x + 64 - x, k.z + 64 - z) > r2 + 90) continue;
      TREES.forEach((t, ti) => { const a = k.plants[t], s = this.size.get(t)!; if (!a) return; for (let i = 0; i < a.length && n < this.farCap; i += PLANT) { if (a[i + 6] < 0) continue; spot.setXYZW(n, a[i], a[i + 1], a[i + 2], s.h * a[i + 3]); kind.setXYZW(n, s.w * a[i + 4], ti, a[i + 6], 0); n++; } }); }
    g.instanceCount = n; for (const b of [spot, kind]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * 4); b.needsUpdate = true; }
  }
}
export { G };
