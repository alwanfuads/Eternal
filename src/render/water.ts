import * as THREE from 'three';
import { groundHeight, lakeDistance, riverLines } from '../world/elevation.ts';
import { LAKES, RIVERS, type Fluid } from '../world/geography.ts';
import { WORLD_SIZE } from '../world/constants.ts';
import { L, VX, VZ, farm, mask, oldHeight, riverLevel } from '../world/valley.ts';
import { G, fogUniforms, AIR } from './air.ts';

/** position, flow direction and speed, depth: one geometry per fluid */
export interface Buf { p: number[]; f: number[]; i: number[] }
const VERT = /* glsl */ `attribute vec4 flow; varying vec4 vFlow; varying vec3 vW; varying vec3 vN; uniform vec2 uOrigin;
#include <fog_pars_vertex>
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vW.xz += uOrigin; vFlow = flow; vN = normal; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const COMMON = /* glsl */ `varying vec4 vFlow; varying vec3 vW; varying vec3 vN; uniform float uTime; uniform vec3 uSky, uZenith, uSunColor;
#include <fog_pars_fragment>
float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
float waves(vec2 p){ return vn(p * .31) * .5 + vn(p * .93 + 7.) * .3 + vn(p * 2.3) * .2; }
/** two copies that take turns, so the pattern never stretches along the current */
float flowed(vec2 p, vec2 v){ float a = fract(uTime * .22), b = fract(a + .5); return mix(waves(p - v * a * 4.5), waves(p - v * b * 4.5 + 31.), abs(a * 2. - 1.)); }`;
const WATER = /* glsl */ `${COMMON}
#ifdef SEA
uniform sampler2D uDepth; uniform float uWorld;
#endif
void main(){ vec3 ray = normalize(vAirRay); float dist = length(vAirRay), depth = vFlow.w; vec2 v = vFlow.xy; float fall = smoothstep(.72, .97, 1. - normalize(vN).y + .5 * step(.9, vFlow.z));
#ifdef SEA
 vec2 mu = (vW.xz + uWorld * .5) / uWorld; depth = (mu.x > 0. && mu.y > 0. && mu.x < 1. && mu.y < 1.) ? -texture2D(uDepth, mu).r : 60.; v = vec2(.5, .3); fall = 0.;
#endif
 float e = .22 + dist * .004, k = 1.35 / (1. + dist * .012); vec2 p = vW.xz; float n0 = flowed(p, v), nx = flowed(p + vec2(e, 0.), v), nz = flowed(p + vec2(0., e), v); vec3 n = normalize(vec3((n0 - nx) / e * k * .42, 1., (n0 - nz) / e * k * .42));
 float fres = .03 + .97 * pow(1. - max(dot(-ray, n), 0.), 5.); vec3 r = reflect(ray, n); r.y = abs(r.y); vec3 sky = mix(uSky, uZenith, pow(min(r.y * 1.2, 1.), .6));
 float murk = 1. - exp(-max(depth, 0.) * .34); vec3 deep = mix(vec3(.10, .33, .33), vec3(.015, .11, .16), smoothstep(1., 16., depth)) * (.25 + .75 * uSunColor.g / 2.6 + .05);
 vec3 c = mix(deep, sky, fres * .92); float glint = pow(max(dot(r, uAirSun.xyz), 0.), 260.); c += uSunColor * glint * .9 * uAirSun.w;
 float foam = smoothstep(.5, .0, depth) * smoothstep(.35, .7, n0) * .5 + smoothstep(.56, .8, n0) * min(length(v) * .09, .3);
 // falling water: white threads that run down
 float th = vn(vec2(dot(p, vec2(-v.y, v.x) / max(length(v), .01)) * 2.3, vW.y * .16 + uTime * 2.6)) * .6 + vn(vec2(dot(p, vec2(-v.y, v.x) / max(length(v), .01)) * 7., vW.y * .5 + uTime * 5.)) * .4; foam = mix(foam, .5 + .5 * th, fall);
 c = mix(c, vec3(.86, .93, .95) * (.2 + .8 * uSunColor.g / 2.9), clamp(foam, 0., 1.)); gl_FragColor = vec4(c, clamp(max(max(murk, fres), foam) * smoothstep(-.05, .25, depth + fall), 0., .97));
 #include <fog_fragment>
  #ifdef SEA
  gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor(normalize(vAirRay), fogColor), smoothstep(4000., 15000., length(vAirRay)));
  #endif
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const LAVA = /* glsl */ `${COMMON}
void main(){ vec2 p = vW.xz * .32, v = vFlow.xy * .32; float a = fract(uTime * .05), b = fract(a + .5), n = mix(waves(p * 1.6 - v * a * 9.), waves(p * 1.6 - v * b * 9. + 9.), abs(a * 2. - 1.)), m = vn(p * .5 - v * uTime * .08) * .5 + n * .6;
 float hot = smoothstep(.46, .74, m + .14 * sin(uTime * .7 + vW.x * .05)), edge = smoothstep(3.5, 0., vFlow.w) * .28; hot = clamp(hot - edge, 0., 1.);
 vec3 c = mix(vec3(.035, .016, .014), vec3(1.9, .26, .02), smoothstep(.0, .55, hot)); c = mix(c, vec3(4.2, 1.9, .34), smoothstep(.55, 1., hot)); gl_FragColor = vec4(c, 1.);
 #include <fog_fragment>
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

/** Rivers, lakes and the sea at the levels of the geography file, so that what looks wet is where physics says water is. */
export class Water {
  private uni = { ...fogUniforms(), uTime: G.uTime, uOrigin: G.uOrigin, uSky: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uSunColor: { value: new THREE.Color() } };
  private sea: THREE.Mesh; private seaU; readonly falls: { x: number; y: number; z: number; r: number }[] = [];

  constructor(root: THREE.Object3D) {
    const bufs: Record<Fluid, Buf> = { water: { p: [], f: [], i: [] }, ice: { p: [], f: [], i: [] }, lava: { p: [], f: [], i: [] } };
    RIVERS.forEach((r, ri) => this.ribbon(bufs[r.fluid], ri)); for (const l of LAKES) this.lake(bufs[l.fluid], l);
    const [vx, vz, vr, lava] = L.volcano; this.lake(bufs.lava, { id: 'valley', name: '', x: VX + vx, z: VZ + vz, r: vr, level: lava, depth: 0, fluid: 'lava', shape: 'ellipse' });
    const mat = (frag: string, o: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ uniforms: this.uni, vertexShader: VERT, fragmentShader: frag, fog: true, ...o });
    const ice = new THREE.MeshStandardMaterial({ color: 0xb4d8ea, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.3 });
    for (const [k, m] of [['water', mat(WATER, { transparent: true })], ['lava', mat(LAVA)], ['ice', ice]] as const) { const mesh = new THREE.Mesh(sheet(bufs[k]), m); if (k === 'water') this.surface = m; mesh.name = k; mesh.renderOrder = k === 'water' ? 2 : 0; mesh.receiveShadow = k === 'ice'; root.add(mesh); }
    root.add(...this.valley().map((g) => { const mesh = new THREE.Mesh(g, this.surface); mesh.name = 'valley'; mesh.renderOrder = 2; return mesh; }));
    this.seaU = { ...this.uni, uDepth: { value: flat() as THREE.Texture }, uWorld: { value: WORLD_SIZE } };
    const g = new THREE.CircleGeometry(30000, 48).rotateX(-Math.PI / 2); g.setAttribute('flow', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
    this.sea = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.seaU, vertexShader: VERT, fragmentShader: WATER, defines: { SEA: '' }, fog: true, transparent: true })); this.sea.frustumCulled = false; this.sea.renderOrder = 1; root.add(this.sea);
  }

  /** material of rivers and ponds */ surface!: THREE.Material;

  /** heights of the planning grid let the sea fade out on the beach */
  setDepth(t: THREE.Texture) { this.seaU.uDepth.value = t; }

  private ribbon(b: Buf, ri: number) {
    const l = riverLines[ri], r = RIVERS[ri]; let run = false;
    for (let i = 0; i < l.n; i++) {
      // long steps near a drop would cut its edge, so steep parts are subdivided
      const next = Math.min(l.n - 1, i + 1), dx = l.x[next] - l.x[Math.max(0, i - 1)], dz = l.z[next] - l.z[Math.max(0, i - 1)], d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, hw = l.b[i] + 5, grade = i < l.n - 1 ? (l.a[i] - l.a[i + 1]) / (l.len[i + 1] - l.len[i]) : 0, sp = Math.min(6, 1 + grade * 22);
      if (l.a[i] <= 0.5) break;
      if (grade > 1.2 && (!this.falls.length || Math.hypot(this.falls[this.falls.length - 1].x - l.x[i + 1], this.falls[this.falls.length - 1].z - l.z[i + 1]) > 30)) this.falls.push({ x: l.x[i + 1], y: l.a[i + 1], z: l.z[i + 1], r: l.b[i] });
      const base = b.p.length / 3; for (let k = -2; k <= 2; k++) { const x = l.x[i] - uz * hw * k * 0.5, z = l.z[i] + ux * hw * k * 0.5; b.p.push(x, l.a[i] + (r.fluid === 'ice' ? 0 : -0.02), z); b.f.push(ux * sp, uz * sp, grade > 0.9 ? 1 : 0, l.a[i] - groundHeight(x, z)); }
      if (run) for (let k = 0; k < 4; k++) { const a = base - 5 + k, c = base + k; b.i.push(a, a + 1, c, a + 1, c + 1, c); } run = true;
    }
  }
  private lake(b: Buf, l: (typeof LAKES)[number]) {
    const R = l.shape === 'heart' ? l.r * 1.25 : Math.max(l.r, l.rz ?? 0) + 14, n = 56, step = (R * 2) / n, cz = l.shape === 'heart' ? l.z - l.r * 0.52 : l.z, id = new Map<number, number>();
    const at = (i: number, j: number) => { const k = j * 1000 + i; let v = id.get(k); if (v === undefined) { const x = l.x - R + i * step, z = cz - R + j * step; v = b.p.length / 3; b.p.push(x, l.level, z); b.f.push(0.25, 0.1, 0, l.level - groundHeight(x, z)); id.set(k, v); } return v; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = l.x - R + (i + 0.5) * step, z = cz - R + (j + 0.5) * step; if (lakeDistance(l, x, z) > step * 0.8 + 3) continue; const a = at(i, j), c = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1); b.i.push(a, d, c, c, d, e); }
  }
  /** waters of Jade Spirit Valley: one sheet at the measured level, the stepped brooks, and the flooded fields */
  private valley(): THREE.BufferGeometry[] {
    const river: Buf = { p: [], f: [], i: [] }, still: Buf = { p: [], f: [], i: [] }, zs: number[] = [], X0 = -720, dx = 4, nx = 315, id = new Map<number, number>();
    for (let z = L.levelZ0; z < 880; z += L.fallsZ.some((f) => Math.abs(z - f) < 6) ? 0.5 : 2) zs.push(z);
    const wet = zs.map((z) => Array.from({ length: nx + 1 }, (_, i) => mask(1, X0 + i * dx, z) > 0.04 && oldHeight(X0 + i * dx, z) < riverLevel(z) + 3));
    const vert = (i: number, j: number) => { const k = j * (nx + 1) + i; let v = id.get(k); if (v === undefined) { const x = X0 + i * dx, z = zs[j], y = riverLevel(z), grade = Math.max(0, riverLevel(z - 0.6) - riverLevel(z + 0.6)) / 1.2; v = river.p.length / 3; river.p.push(VX + x, y, VZ + z); river.f.push(0, z < 0 ? 0.2 : Math.min(6, 0.9 + grade * 5), grade > 0.9 ? 1 : 0, y - oldHeight(x, z)); id.set(k, v); } return v; };
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx; i++) { if (!(wet[j][i] || wet[j][i + 1] || wet[j + 1][i] || wet[j + 1][i + 1])) continue; const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j), d = vert(i + 1, j + 1); river.i.push(a, b, c, c, b, d); }
    for (const f of L.fallsZ) for (const c of L.channels) { const k = c.z.findIndex((z, n) => n > 0 && (z - f) * (c.z[n - 1] - f) <= 0 && Math.abs(z - f) < 20); if (k > 0 && Math.abs(riverLevel(f - 6) - riverLevel(f + 6)) > 4 && oldHeight(c.x[k], f + 4) < riverLevel(f + 4)) this.falls.push({ x: VX + c.x[k], y: riverLevel(f + 7), z: VZ + f + 3, r: c.w[k] }); }
    for (const c of L.cascades) for (let i = 0; i < c.x.length; i++) {
      const a = Math.max(0, i - 1), b = Math.min(c.x.length - 1, i + 1), tx = c.x[b] - c.x[a], tz = c.z[b] - c.z[a], l = Math.hypot(tx, tz) || 1, ux = tx / l, uz = tz / l, grade = Math.max(0, (c.y[a] - c.y[b]) / l), sp = Math.min(5, 1 + grade * 6), n = river.p.length / 3;
      for (let k = -1; k <= 1; k++) { river.p.push(VX + c.x[i] - uz * c.w * k, c.y[i] + 0.04, VZ + c.z[i] + ux * c.w * k); river.f.push(ux * sp, uz * sp, grade > 1 ? 1 : 0, k ? 0.06 : 0.5); } if (i) for (const k of [0, 1]) river.i.push(n - 3 + k, n - 2 + k, n + k, n - 2 + k, n + 1 + k, n + k);
    }
    for (let j = -HALF; j < HALF; j += 2) for (let i = -HALF; i < HALF; i += 2) { if (farm(0, i, j) < 0.4 && farm(0, i + 2, j + 2) < 0.4) continue; const n = still.p.length / 3; for (const [a, b] of [[0, 0], [0, 2], [2, 0], [2, 2]]) { const s = farm(0, i + a, j + b); still.p.push(VX + i + a, oldHeight(i + a, j + b) + 0.05, VZ + j + b); still.f.push(0.08, 0.05, 0, s > 0.4 ? 0.45 : 0); } still.i.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); }
    return [sheet(river), sheet(still)];
  }
  update(x: number, z: number, sky: THREE.Color, top: THREE.Color, sun: THREE.DirectionalLight) { this.sea.position.set(x, 0, z); this.uni.uSky.value.copy(sky); this.uni.uZenith.value.copy(top); this.uni.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity); void AIR; }
}
const HALF = 1020;
export function sheet(b: Buf) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(b.f, 4)); g.setIndex(b.i); g.computeVertexNormals(); return g; }
const flat = () => { const t = new THREE.DataTexture(new Float32Array([-60]), 1, 1, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t; };
