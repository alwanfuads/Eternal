import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality.ts';
import type { ChunkManager, Solid } from '../managers/ChunkManager.ts';
import { PEAK } from '../world/valley.ts';
import { NOISE_GLSL, SCREEN_GLSL, G, patch } from './air.ts';
import type { Assets } from './assets.ts';
import { leafMaterial } from './vegetation.ts';
import { sheet, type Buf } from './water.ts';

type Spot = [x: number, y: number, z: number, yaw: number, scale: number];
interface Plan { level: number; spill: [number, number]; place: Record<string, Spot[]>; water: { p: number[]; i: number[] } }
const DIR = 'models/qingyun', UP = new THREE.Vector3(0, 1, 0);
const BASE = new THREE.Matrix4().compose(new THREE.Vector3(PEAK.x, PEAK.y, PEAK.z), new THREE.Quaternion().setFromAxisAngle(UP, PEAK.yaw), new THREE.Vector3(1, 1, 1));
/** the rock ends below the bed of the pond */
const BLADE = new THREE.Matrix4().makeTranslation(0, -0.95, 0).premultiply(BASE);
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(BASE);
const hash = (i: number) => { const v = Math.sin(i * 91.7 + 1.3) * 43758.5453; return v - Math.floor(v); };

/** Qingyun Peak: a cliff shaped like a sword that carries a garden with a pond, a golden bodhi tree, willows and bamboo. */
export class Peak {
  private near = new THREE.Group(); private mid = new THREE.Group(); private koi: THREE.InstancedMesh[] = []; private plan!: Plan; private low: boolean;
  constructor(root: THREE.Object3D, private a: Assets, private q: Quality, private chunks: ChunkManager) { this.low = q.tier === 'low'; root.add(this.near, this.mid); this.near.visible = false; }

  async build(leaf: THREE.Material) {
    const r = await fetch(`${import.meta.env.BASE_URL}assets/${DIR}/plan.json`); if (!r.ok) throw new Error(`plan: HTTP ${r.status}`); this.plan = (await r.json()) as Plan;
    const map = await this.a.texture('qingyun'); map.anisotropy = this.q.anisotropy; map.needsUpdate = true; const green = leafMaterial(map, 0.4, 'garden', true);
    await Promise.all([this.blade(leaf), this.garden(), this.trees(leaf, green), this.plants(green, map), this.buildings()]); this.waters(); this.solids();
  }

  private matrices(kind: string, share = 1) { const l = this.plan.place[kind], o = new THREE.Object3D(); return l.slice(0, Math.round(l.length * share)).map(([x, y, z, yaw, s]) => { o.position.set(x, y, z); o.rotation.y = yaw; o.scale.setScalar(s); o.updateMatrix(); return new THREE.Matrix4().multiplyMatrices(BASE, o.matrix); }); }
  private many(g: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], group: THREE.Object3D, shadow: boolean) { const m = new THREE.InstancedMesh(g, mat, list.length); list.forEach((v, i) => m.setMatrixAt(i, v)); m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m); return m; }
  private lod(levels: THREE.Object3D[], dist: number[], m: THREE.Matrix4, group: THREE.Object3D) { const o = new THREE.LOD(), k = this.low ? 0.6 : 1; levels.forEach((l, i) => o.addLevel(l, dist[i] * k, 0.05)); o.applyMatrix4(m); group.add(o); return o; }

  /** the cliff, with pines rooted in its cracks */
  private async blade(leaf: THREE.Material) {
    const models = await Promise.all((this.low ? [2] : [1, 2]).map((l) => this.a.model(`models/karst/sword_lod${l}`))), root = this.mid.parent!, tall = new THREE.Group(); root.add(tall);
    const levels = models.map((g) => { const o = g.scene.clone(); o.traverse((c) => { if (c instanceof THREE.Mesh) c.castShadow = c.receiveShadow = true; }); return o; }); this.lod(levels, [0, 600], BLADE, tall);
    const probe = levels[0].clone(); probe.applyMatrix4(BLADE); probe.updateMatrixWorld(true); const [pine, bush] = await Promise.all([this.a.parts('models/nature/pine_b_lod1'), this.a.parts('models/nature/bush')]), ray = new THREE.Raycaster(), d = new THREE.Vector3(), trees: THREE.Matrix4[] = [], shrubs: THREE.Matrix4[] = [];
    for (let i = 0; i < 420 && trees.length + shrubs.length < (this.low ? 40 : 96); i++) {
      const a = hash(i) * 6.283, h = -12 - 190 * hash(i + 0.31) ** 1.2; d.set(-Math.cos(a), 0, -Math.sin(a)); ray.set(at(Math.cos(a) * 90, h, 7 + Math.sin(a) * 70), d.transformDirection(BASE)); const hit = ray.intersectObject(probe, true)[0]; if (!hit) continue;
      const n = hit.normal!.clone().transformDirection(hit.object.matrixWorld); if (n.y < -0.25) continue; const tree = hash(i + 0.6) < 0.42 && n.y > -0.05, s = tree ? 0.26 + 0.34 * hash(i + 0.2) : 0.9 + 1.5 * hash(i + 0.2);
      (tree ? trees : shrubs).push(new THREE.Matrix4().compose(hit.point, new THREE.Quaternion().setFromUnitVectors(UP, n.multiplyScalar(tree ? 0.45 : 0.8).add(UP).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, hash(i + 0.8) * 6.28)), new THREE.Vector3(s, s, s)));
    }
    for (const [parts, list] of [[pine, trees], [bush, shrubs]] as const) if (list.length) for (const [k, g] of parts) this.many(g, k === 'leaf' ? leaf : this.a.materials.bark, list, this.mid, !this.low);
  }

  private async garden() {
    const g = await this.a.parts(`${DIR}/garden`), { color } = await this.a.ground(), low = this.low, add = (k: string, mat: THREE.Material, group: THREE.Object3D, shadow: boolean) => { const m = new THREE.Mesh(g.get(k)!.applyMatrix4(BASE), mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); };
    add('ground', soil(color), this.mid, false); add('slab', masonry(color), this.mid, !low); add('lotus', new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5 }), this.near, false);
    const ghost = (k: string, mat: THREE.Material, m: THREE.Matrix4) => { const o = new THREE.Mesh(g.get(k)!.applyMatrix4(m), mat); o.renderOrder = 4; this.near.add(o); }; ghost('spirit', spirit(), this.matrices('dragon')[0]); ghost('qi', stream(), BASE);
    const rocks = await Promise.all(['a', 'b', 'c'].map(async (n) => (await this.a.parts(`models/nature/rock_${n}_low`)).get('rock')!)), stone = new THREE.MeshStandardMaterial({ map: this.a.materials.stone.map, normalMap: this.a.materials.stone.normalMap, color: 0xaaa798, roughness: 0.95 }), all = this.matrices('rock'); rocks.forEach((r, i) => this.many(r, stone, all.filter((_, j) => j % 3 === i), this.mid, !low));
    ['koi_a', 'koi_b', 'koi_c', 'koi_a'].forEach((k, i) => { const m = new THREE.InstancedMesh(g.get(k)!, fish(), low ? 2 : [5, 3, 3, 4][i]); m.frustumCulled = false; m.userData.seed = i * 7; this.near.add(m); this.koi.push(m); });
  }

  private async trees(leaf: THREE.Material, green: THREE.Material) {
    const { a, low } = this, bark = a.materials.bark.clone(); bark.color.setRGB(1.5, 1.35, 1.1); const dress = async (path: string, shadow: boolean) => { const o = new THREE.Group(); for (const [k, g] of await a.parts(path)) { const m = new THREE.Mesh(g, k === 'bark' ? bark : green); m.castShadow = shadow; m.receiveShadow = true; o.add(m); } return o; };
    this.lod(await Promise.all((low ? [1, 2] : [0, 1, 2]).map((l) => dress(`${DIR}/bodhi_lod${l}`, true))), low ? [0, 160] : [0, 75, 260], this.matrices('bodhi')[0], this.mid);
    for (const m of this.matrices('willow')) this.lod(await Promise.all((low ? [1] : [0, 1]).map((l) => dress(`${DIR}/willow_lod${l}`, true))), [0, 45], m, this.mid);
    const peach = await a.model('models/nature/peach_lod2'), own = new Map<string, THREE.Material>(); peach.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.MeshStandardMaterial; own.set(m.name, m.name === 'blossom' ? leafMaterial(m.map!, 0.35, 'blossom') : m); } });
    for (const [kind, path, mat] of [['peach', 'peach_lod2', (n: string) => own.get(n)!], ['pine', 'pine_b_lod1', (n: string) => (n === 'leaf' ? leaf : a.materials.bark)], ['bamboo', 'bamboo_lod1', (n: string) => (n === 'leaf' ? leaf : a.materials.bark)]] as const) for (const [n, g] of await a.parts(`models/nature/${path}`)) this.many(g, mat(n), this.matrices(kind), this.mid, !low);
  }

  private async plants(green: THREE.Material, map: THREE.Texture) {
    const g = await this.a.parts(`${DIR}/plants`), { low } = this, k = low ? 0.5 : 1; for (const n of ['lily', 'azalea', 'hosta', 'reed', 'shrub']) this.many(g.get(n)!, green, this.matrices(n, n === 'lily' ? 1 : k), this.near, false);
    this.many(g.get('tuft')!, leafMaterial(null, 0, 'tuft', true), this.matrices('tuft', low ? 0.22 : this.q.tier === 'medium' ? 0.6 : 1), this.near, false);
    // gold leaves rest on stone and water
    const q = new THREE.PlaneGeometry(0.17, 0.17).rotateX(-Math.PI / 2), uv = q.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < 4; i++) uv.setXY(i, (2 + uv.getX(i)) / 4, (3 + uv.getY(i)) / 4); this.many(q, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }), this.matrices('fallen', low ? 0.4 : 1), this.near, false);
  }

  private async buildings() {
    const by = new Map<string, THREE.BufferGeometry[]>(); for (const [kind, model] of [['pavilion', 'qingyun_pavilion'], ['bridge', 'qingyun_bridge'], ['house', 'house_b'], ['stele', 'qingyun_stele'], ['table', 'qingyun_table'], ['lantern', 'qingyun_lantern'], ['sword', 'qingyun_blade']]) { const parts = await this.a.parts(`models/architecture/${model}`); for (const m of this.matrices(kind)) for (const [n, g] of parts) { const c = g.clone().applyMatrix4(m); for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') c.deleteAttribute(k); (by.get(n) ?? by.set(n, []).get(n)!).push(c); } }
    for (const [n, l] of by) { const m = new THREE.Mesh(mergeGeometries(l)!, this.a.materials[n] ?? this.a.materials.stone); m.castShadow = m.receiveShadow = true; this.mid.add(m); }
  }

  private waters() {
    const { level, spill: [sx, sw], water: { p, i } } = this.plan, pond: Buf = { p: [], f: [], i }, fall: Buf = { p: [], f: [], i: [] }; for (let k = 0; k < p.length; k += 3) { pond.p.push(...at(p[k], level, p[k + 1]).toArray()); pond.f.push(0.06, 0.1, 0, Math.max(0, level - p[k + 2]) * 1.6); }
    // over the rim and from the crag of the pavilion into the clouds
    for (const [x, y, z, dx, dz, w, drop] of [[sx, level, -26.6, 0, -1, sw * 2, 124], [33.5, 0.2, -20.4, 0.72, -0.69, 3.2, 122]]) { const base = fall.p.length / 3, nx = 6, ny = 26, f = new THREE.Vector3(dx, 0, dz).transformDirection(BASE); for (let j = 0; j <= ny; j++) for (let k = 0; k <= nx; k++) { const v = j / ny, u = k / nx - 0.5, out = 5.5 * Math.sqrt(v) + 0.2 * Math.sin(k * 1.9), ww = w * (1 + 0.5 * v); fall.p.push(...at(x + dx * out - dz * u * ww, y + 0.04 - drop * v ** 1.6, z + dz * out + dx * u * ww).toArray()); fall.f.push(f.x * 3, f.z * 3, 1, (1 - v) * 0.6 * (1 - Math.abs(u) * 1.2)); } for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) { const c = base + j * (nx + 1) + k; fall.i.push(c, c + nx + 1, c + 1, c + 1, c + nx + 1, c + nx + 2); } }
    let src: THREE.Material | undefined; this.mid.parent!.parent!.traverse((o) => { if (o.name === 'water' && o instanceof THREE.Mesh) src = o.material as THREE.Material; }); if (!src) return; const both = src.clone() as THREE.ShaderMaterial; both.uniforms = (src as THREE.ShaderMaterial).uniforms; both.side = THREE.DoubleSide;
    for (const b of [pond, fall]) { const g = sheet(b), n = g.getAttribute('normal') as THREE.BufferAttribute; if (b === pond) for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); const m = new THREE.Mesh(g, both); m.renderOrder = 2; this.mid.add(m); }
  }

  private solids() {
    const s: Solid[] = [], P = this.plan.place, c = Math.cos(PEAK.yaw), q = Math.sin(PEAK.yaw); for (const [y0, y1, x0, x1, z0, z1] of PEAK.blade) { const x = (x0 + x1) / 2, z = (z0 + z1) / 2; s.push({ x: PEAK.x + x * c + z * q, z: PEAK.z - x * q + z * c, r: ((x1 - x0) / 2) * 0.86, hz: ((z1 - z0) / 2) * 0.86, yaw: PEAK.yaw, y0: PEAK.y + y0, y1: PEAK.y + y1 }); }
    const post = (kind: string, r: number, h: number, grow = false) => { for (const [x, y, z, , k] of P[kind]) { const p = at(x, y, z); s.push({ x: p.x, z: p.z, r: grow ? r * k : r, y0: p.y - 1, y1: p.y + h }); } }; post('bodhi', 1.75, 8); post('willow', 0.45, 5, true); post('pine', 0.6, 4, true); post('peach', 0.42, 2.4, true); post('bamboo', 0.35, 4); post('lantern', 0.5, 2, true); post('stele', 0.9, 4.8); post('table', 1, 0.9);
    for (const [x, y, z, , k] of P.rock) if (k > 0.7) { const p = at(x, y, z); s.push({ x: p.x, z: p.z, r: 0.85 * k, y0: p.y - 1, y1: p.y + 0.9 * k }); } const [hx, hy, hz, hw, hk] = P.house[0], h = at(hx, hy, hz); s.push({ x: h.x, z: h.z, r: 4.5 * hk, hz: 3.7 * hk, yaw: hw + PEAK.yaw, y0: h.y - 2, y1: h.y + 8 }); this.chunks.addSolids(s);
  }

  update(time: number, x: number, y: number, z: number) {
    const d = Math.hypot(x - PEAK.x, y - PEAK.y, z - PEAK.z), k = this.low ? 0.6 : 1; this.near.visible = d < 150 * k; this.mid.visible = d < 900 * k; if (!this.near.visible) return;
    // koi patrol on slow ellipses
    for (const m of this.koi) { for (let i = 0; i < m.count; i++) { const s = m.userData.seed + i, w = (0.05 + 0.05 * hash(s)) * (hash(s + 0.4) > 0.5 ? 1 : -1), a = time * w + hash(s + 0.2) * 6.28, rx = 2.2 + 3.4 * hash(s + 0.6), rz = 1.8 + 2.8 * hash(s + 0.7); _p.set(4 + 5 * hash(s + 0.8) + Math.cos(a) * rx, this.plan.level - 0.12 - 0.12 * hash(s + 0.3), 4.5 + 4 * hash(s + 0.9) + Math.sin(a) * rz); _q.setFromAxisAngle(UP, Math.atan2(Math.sin(a) * rx * w, -Math.cos(a) * rz * w)); m.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(1 + 0.55 * hash(s + 0.5))).premultiply(BASE)); } m.instanceMatrix.needsUpdate = true; }
  }
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();

/** ground pictures laid over the garden by world position; the vertex colours say what lies where */
const layered = (color: THREE.Texture, key: string, body: string) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }), key, (s) => {
  s.uniforms.uColor = { value: color };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uOrigin; varying vec3 vW, vWN;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz; vW.xz += uOrigin; vWN = objectNormal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray; uniform sampler2DArray uColor; varying vec3 vW, vWN;\n${NOISE_GLSL}
    vec3 flat3(float l, float size){ return texture(uColor, vec3(vW.xz / size, l)).rgb; }
    vec3 tri(float l, float size){ vec3 w = pow(abs(normalize(vWN)), vec3(4.)); w /= w.x + w.y + w.z; return texture(uColor, vec3(vW.zy / size, l)).rgb * w.x + texture(uColor, vec3(vW.xz / size, l)).rgb * w.y + texture(uColor, vec3(vW.xy / size, l)).rgb * w.z; }`)
    .replace('#include <map_fragment>', `float macro = jFbm(vW.xz * .16); vec3 moss = mix(vec3(.085, .14, .025), vec3(.26, .32, .06), jNoise(vW.xz * 5. + vW.y * 3.) * .7 + .3 * macro); vec3 tN = normalize(vWN);\n${body}`).replace('#include <color_fragment>', '');
});
const soil = (t: THREE.Texture) => layered(t, 'peak-soil', `vec3 c = flat3(0., 4.) * mix(vec3(.9, 1.2, .62), vec3(1.4, 1.5, .85), macro); c = mix(c, moss * (.7 + dot(flat3(1., 2.), vec3(1.2))), clamp(vColor.g * 1.1 + macro - .55, 0., 1.));
  c = mix(c, mix(flat3(4., 4.) * vec3(1., .92, .76), moss, smoothstep(.4, .62, macro + (1. - vColor.r) * .3) * .75), vColor.r); float deep = ${(PEAK.y - 0.3).toFixed(2)} - vW.y, rk = max(vColor.b, smoothstep(0., .4, deep)); c = mix(c, mix(moss, tri(6., 3.) * mix(vec3(.7, .66, .58), vec3(1.15, 1.05, .9), macro), smoothstep(.2, 1.6, deep + macro * 2. - .6)), rk); diffuseColor.rgb = c;`);
const masonry = (t: THREE.Texture) => layered(t, 'peak-stone', `vec3 c = vColor.rgb * clamp(dot(tri(6., 2.6), vec3(.333)) * 5.6, .6, 1.6); c = mix(c, moss, smoothstep(.36, .66, jFbm(vW.xz * .9 + vW.y * 1.3) + (1. - tN.y) * .32 - .06) * .85); diffuseColor.rgb = c * (1. - .4 * smoothstep(.16, -.02, vW.y - ${(PEAK.y - 0.22).toFixed(2)}));`);
const fish = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.35 }), 'peak-koi', (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _wind; uniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(uTime * 5. + float(gl_InstanceID) * 2. - position.z * 6.) * .11 * _wind.x * _wind.x;'); });
const GHOST = (move: string) => `varying vec3 vP, vN; varying vec4 vI; attribute vec4 _wind; uniform float uTime; void main(){ vI = _wind; vec4 p = modelMatrix * vec4(position + ${move}, 1.); vP = p.xyz; vN = normal; gl_Position = projectionMatrix * viewMatrix * p; }`, LIGHT = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
/** a dragon of light above the pond */
const spirit = () => new THREE.ShaderMaterial({ uniforms: { uTime: G.uTime, uNight: G.uNight }, ...LIGHT, vertexShader: GHOST('vec3(0., 1., .6) * sin(position.x * 2.6 - uTime * 1.4 + _wind.y * 6.) * .06 * (1. + _wind.x)'),
  fragmentShader: `varying vec3 vP, vN; varying vec4 vI; uniform float uTime, uNight;\n${NOISE_GLSL}\nvoid main(){ vec3 V = normalize(cameraPosition - vP); float rim = pow(1. - abs(dot(normalize(vN), V)), 1.6), n = jFbm(vP.xy * 1.6 + vec2(-uTime * .5, vI.y * 9.)); float a = (.10 + rim * .75) * (.55 + .9 * n) * smoothstep(0., .1, vI.x + .05) * (vI.w < .9 ? smoothstep(1., .25, vI.x) : 1.); gl_FragColor = vec4(mix(vec3(1., .86, .62), vec3(.85, .97, 1.), n) * a * mix(.5, .42, uNight), 1.);\n${SCREEN_GLSL}\n}` });
const stream = () => new THREE.ShaderMaterial({ uniforms: { uTime: G.uTime }, ...LIGHT, vertexShader: GHOST('vec3(0.)'),
  fragmentShader: `varying vec3 vP, vN; varying vec4 vI; uniform float uTime;\n${NOISE_GLSL}\nvoid main(){ float u = vI.y * 2. - 1., k = vI.x, l = 0.; for (int i = 0; i < 4; i++) { float f = float(i), c = .55 * sin(k * (9. + f * 2.) - uTime * (.9 + f * .2) + f * 1.9); l += .035 / (abs(u - c) + .045); } l *= (1. - u * u) * smoothstep(0., .12, k) * smoothstep(1., .75, k) * (.6 + .6 * jNoise(vec2(k * 14. - uTime * 1.4, u))); gl_FragColor = vec4(vec3(.16, .95, .90) * l * .5 + vec3(.5, 1., 1.) * pow(l, 3.) * .07, 1.);\n${SCREEN_GLSL}\n}` });
