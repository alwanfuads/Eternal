import * as THREE from 'three';
import { G, NOISE_GLSL, SCREEN_GLSL } from '../render/air.ts';
import { phoenixGeometry, phoenixMaterial } from './phoenix.ts';

export type RGB = readonly [number, number, number];
/** the first four lie on the ground and follow its shape; the others float */
const MARKS = ['ring', 'array', 'crack', 'bloom', 'slash', 'claws', 'flash', 'pillar', 'ripple'] as const;
const MOTES = ['spark', 'dust', 'petal', 'glow', 'drop'] as const;
export type Mark = (typeof MARKS)[number];
export type Mote = (typeof MOTES)[number];

export interface MarkOptions { size: number; life: number; color: RGB; delay?: number; turn?: THREE.Quaternion; /** sweep direction of a slash, spin of an array */ dir?: number }
export interface MoteOptions { n: number; size: number; life: number; color: RGB; delay?: number; speed?: number; up?: number; spread?: number; gravity?: number; drag?: number; push?: THREE.Vector3 }

/** a bird of flame. `beat`: speed of its wings; `wings`: nothing but the wings, on somebody's back */
export interface BirdOptions { size: number; life: number; turn: THREE.Quaternion; push?: THREE.Vector3; beat?: number; wings?: boolean }

const FRAGMENT = `varying vec2 vU; varying vec4 vC, vT; varying float vAge; uniform float uNow, uNight;\n${NOISE_GLSL}
        float line(float x, float at, float w){ return smoothstep(w, 0., abs(x - at)); }
        void main(){ vec2 u = vU; float k = vC.w, t = vAge, fade = 1., I = 0., core = 0.;
          float r = length(u), a = atan(u.x, u.y); if (r > 1.) discard;
          if (k < .5) { float R = 1. - pow(1. - t, 3.); I = (smoothstep(R - .30, R, r) * smoothstep(R + .015, R - .01, r) + line(r, R * .7, .03) * .5) * (1. - t); I *= .7 + .6 * jNoise(vec2(a * 3., r * 5. - t * 4.)); core = line(r, R, .03) * (1. - t); }
          else if (k < 1.5) { float s = smoothstep(0., .18, t), out1 = smoothstep(1., .72, t), q = a + vT.z * uNow, g = r / max(s, .01); if (g > 1.) discard;
            I = line(g, .97, .018) + line(g, .90, .010) + line(g, .60, .012) + line(g, .30, .014);
            float n = 8., c = (fract(q / 6.2832 * n) - .5) * 6.2832 / n * g, id = floor(q / 6.2832 * n), bar = 0.;                                    // eight trigrams
            for (int i = 0; i < 3; i++) { float y = .68 + float(i) * .07, solid = step(.5, fract(id * .5 * (1. + float(i)) + .25 * float(i))); bar = max(bar, smoothstep(.022, .014, abs(g - y)) * smoothstep(.13, .12, abs(c)) * max(solid, smoothstep(.016, .024, abs(c)))); }
            float q2 = -q * 1.; vec2 w = vec2(sin(q2), cos(q2)) * g / .27; float yin = step(0., w.x); yin = length(w - vec2(0., .5)) < .5 ? 0. : length(w + vec2(0., .5)) < .5 ? 1. : yin; yin = length(w - vec2(0., .5)) < .14 ? 1. : length(w + vec2(0., .5)) < .14 ? 0. : yin;
            I += bar + (g < .27 ? yin * .8 : 0.) + .10 * smoothstep(1., .2, g); I *= out1 * (.85 + .15 * sin(uNow * 9.)); core = bar * out1 * .4; }
          else if (k < 2.5) { float R = 1. - pow(1. - min(t * 3., 1.), 3.), q = a / 6.2832 * 11. + vT.w * 9., id = floor(q), len = R * (.5 + .5 * fract(sin(id * 91.7 + vT.w * 60.) * 437.5));       // jagged, each with a bend of its own
            float bend = (jNoise(vec2(r * 7., id * 5.3)) - .5) * .8 + (jNoise(vec2(r * 26., id * 9.1)) - .5) * .35, d = abs(fract(q) - .5 + bend * smoothstep(0., .4, r)) * r, w = .034 * (1. - r / max(len, .01));
            float c = r < len ? smoothstep(w, w * .3, d) : 0., heat = pow(1. - t, 2.); I = c * smoothstep(1., .25, t) + (r < len ? smoothstep(w * 5., 0., d) * .35 * heat : 0.) + smoothstep(.55, 0., r) * .3 * pow(1. - t, 3.); core = c * heat * heat * smoothstep(w, 0., d) * .6; }
          else if (k < 3.5) { float s = smoothstep(0., .25, t), q = a + vT.w * 6.; float petal = .55 + .35 * abs(cos(q * 2.5)); float g = r / max(s, .01); I = (line(g, petal, .08) + smoothstep(petal, 0., g) * .45 + smoothstep(.22, .0, g)) * smoothstep(1., .3, t); }
          else if (k < 5.5) { float d = vT.z < 0. ? -a : a, s = 1. - pow(1. - min(t * 1.9, 1.), 2.4), head = mix(-1.9, 1.75, s), behind = head - d; if (behind < 0.) discard;
            float tail = exp(-behind * (1.1 + t * 1.6)), taper = smoothstep(0., .22, behind);
            if (k < 4.5) { float in1 = .97 - .46 * taper * tail; I = smoothstep(in1, .97, r) * smoothstep(1., .965, r) * tail; I *= .65 + .7 * jNoise(vec2(d * 2.5, r * 16.)); core = smoothstep(.88, .96, r) * smoothstep(1., .965, r) * tail; }
            else for (int i = 0; i < 4; i++) { float at = .97 - .12 * float(i), l = smoothstep(.056 * taper * tail + .004, 0., abs(r - at + .012 * jNoise(vec2(d * 4., float(i) * 7.)))); I += l * tail; core = max(core, l * tail * step(.5, tail)); }
            fade *= smoothstep(1., .45, t); }
          else if (k < 6.5) { float g = r / (.35 + .65 * sqrt(t)); I = (exp(-g * g * 5.) + .8 * exp(-abs(u.x) * 26. - abs(u.y) * 3.5) + .8 * exp(-abs(u.y) * 26. - abs(u.x) * 3.5)) * smoothstep(1., .55, r) * pow(1. - t, 1.6); core = exp(-g * g * 22.) * (1. - t); }
          else if (k < 7.5) { float y = u.y * .5 + .5, w = (.30 + .5 * smoothstep(.25, 0., t)) * (1. - t); I = exp(-u.x * u.x / (w * w + .002) * 2.) * smoothstep(1., .1, y) * (.6 + .6 * jNoise(vec2(u.x * 5., y * 6. - uNow * 5.))) * smoothstep(0., .08, t) * (1. - t); core = exp(-u.x * u.x / (w * w * .06 + .0005)) * smoothstep(.9, .1, y) * (1. - t) * .7; I *= smoothstep(1., .75, r); }
          else { float R = .15 + .8 * sqrt(t); I = (line(r, R, .05) + line(r, R * .72, .04) * .6 + line(r, R * .45, .04) * .35) * (1. - t); }
          vec3 c = (vC.rgb * I * 1.5 + (vC.rgb * .35 + .65) * core * 1.7) * fade * mix(1., .55, uNight); gl_FragColor = vec4(c, clamp(I * .22 * fade, 0., .4));\n${SCREEN_GLSL}\n}`;

const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); return g.setIndex([0, 1, 2, 0, 2, 3]); };

class Pool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private data: Record<string, THREE.InstancedBufferAttribute> = {};
  private next = 0;
  private dirty = false;
  private busy = 0;

  constructor(private size: number, names: string[], material: THREE.ShaderMaterial, g = quad()) {
    for (const n of names) g.setAttribute(n, (this.data[n] = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage)));
    for (let i = 0; i < size; i++) this.data.aT.array.set([-1e4, 1], i * 4); // all over long ago
    g.instanceCount = size;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 21;
  }

  put(until: number, values: Record<string, readonly [number, number, number, number]>) {
    for (const [n, v] of Object.entries(values)) this.data[n].array.set(v, this.next * 4);
    this.next = (this.next + 1) % this.size; this.dirty = true; this.busy = Math.max(this.busy, until);
  }

  /** the origin of the picture has moved */
  shift(x: number, z: number) { const a = this.data.aP.array; for (let i = 0; i < a.length; i += 4) { a[i] -= x; a[i + 2] -= z; } this.dirty = true; }

  update(now: number) {
    this.mesh.visible = now < this.busy;
    if (!this.dirty) return;
    this.dirty = false;
    for (const a of Object.values(this.data)) a.needsUpdate = true;
  }
}

const GRID = 12, LYING = 20, V = (GRID + 1) ** 2;
/** Marks that lie on the ground: patches of a grid that take the shape of the ground when they are laid. */
class Carpet {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private data: Record<'position' | 'aC' | 'aT', THREE.BufferAttribute>;
  private next = 0;
  private busy = 0;
  private dirty = false;

  constructor(material: THREE.ShaderMaterial, private floor: (x: number, y: number, z: number) => number) {
    const g = new THREE.BufferGeometry(), at = (n: number) => new THREE.BufferAttribute(new Float32Array(LYING * V * n), n).setUsage(THREE.DynamicDrawUsage), u = new Float32Array(LYING * V * 2), idx: number[] = [];
    this.data = { position: at(3), aC: at(4), aT: at(4) };
    for (let s = 0; s < LYING; s++) for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
      const v = s * V + j * (GRID + 1) + i; u.set([(i / GRID) * 2 - 1, (j / GRID) * 2 - 1], v * 2); this.data.aT.array.set([-1e4, 1], v * 4);
      if (i < GRID && j < GRID) idx.push(v, v + GRID + 1, v + 1, v + 1, v + GRID + 1, v + GRID + 2);
    }
    for (const [n, a] of Object.entries(this.data)) g.setAttribute(n, a); g.setAttribute('aU', new THREE.BufferAttribute(u, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }

  lay(until: number, p: THREE.Vector3, size: number, color: readonly number[], times: readonly number[]) {
    const s = this.next * V, step = size < 0.9 ? GRID : size < 2.5 ? GRID / 3 : size < 5 ? 2 : 1, n = GRID / step + 1, h = new Float32Array(n * n), R = size, { position, aC, aT } = this.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = p.x + ((i * 2) / (n - 1) - 1) * R, z = p.z + ((j * 2) / (n - 1) - 1) * R, y = this.floor(x, p.y + 0.6, z); h[j * n + i] = Math.abs(y - p.y) < 0.6 + R * 0.9 ? y : p.y; } // over an edge it stays level
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
      const v = s + j * (GRID + 1) + i, a = Math.min(n - 2, Math.floor(i / step)), b = Math.min(n - 2, Math.floor(j / step)), fx = i / step - a, fz = j / step - b, k = b * n + a;
      position.setXYZ(v, p.x + ((i * 2) / GRID - 1) * R, (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz + 0.03, p.z + ((j * 2) / GRID - 1) * R);
      aC.array.set(color, v * 4); aT.array.set(times, v * 4);
    }
    this.next = (this.next + 1) % LYING; this.busy = Math.max(this.busy, until); this.dirty = true;
  }
  shift(x: number, z: number) { const a = this.data.position.array; for (let i = 0; i < a.length; i += 3) { a[i] -= x; a[i + 2] -= z; } this.dirty = true; }
  update(now: number) { this.mesh.visible = now < this.busy; if (this.dirty) { this.dirty = false; for (const a of Object.values(this.data)) a.needsUpdate = true; } }
}

/** Every magical and physical effect around the heroes, in four draw calls that cost nothing while nothing happens. */
export class Spells {
  private now = 0;
  private marks: Pool;
  private carpet: Carpet;
  private motes: Pool;
  private birds: Pool;
  private time = { value: 0 };

  constructor(scene: THREE.Scene, private rich: boolean, floor: (x: number, y: number, z: number) => number) {
    // premultiplied: alpha 0 adds light, alpha 1 covers
    const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const marks = { ...blend, uniforms: { uNow: this.time, uNight: G.uNight }, fragmentShader: FRAGMENT };
    this.marks = new Pool(40, ['aP', 'aQ', 'aC', 'aT'], new THREE.ShaderMaterial({
      ...marks,
      vertexShader: `attribute vec4 aP, aQ, aC, aT; uniform float uNow; varying vec2 vU; varying vec4 vC, vT; varying float vAge;
        vec3 turn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        void main(){ float age = (uNow - aT.x) / aT.y; vAge = age; vC = aC; vT = aT; vU = position.xy;
          if (age < 0. || age >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          mat3 cam = transpose(mat3(viewMatrix));
          vec3 p = aP.xyz;
          if (aC.w < 5.5 || aC.w > 7.5) p += turn(aQ, vec3(position.x, 0., position.y)) * aP.w;
          else if (aC.w < 6.5) p += cam * vec3(position.xy, 0.) * aP.w;
          else { vec3 r = normalize(vec3(cam[0].x, 0., cam[0].z)); p += r * position.x * aP.w * .22 + vec3(0., (position.y * .5 + .5) * aP.w, 0.); }
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    }));
    this.carpet = new Carpet(new THREE.ShaderMaterial({ ...marks, vertexShader: `attribute vec2 aU; attribute vec4 aC, aT; uniform float uNow; varying vec2 vU; varying vec4 vC, vT; varying float vAge;
      void main(){ float age = (uNow - aT.x) / aT.y; vAge = age; vC = aC; vT = aT; vU = aU; if (age < 0. || age >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec4 v = viewMatrix * vec4(position, 1.); v.xyz *= 1. - .10 / max(length(v.xyz), .4); gl_Position = projectionMatrix * v; }` }), floor);
    this.motes = new Pool(rich ? 640 : 320, ['aP', 'aV', 'aC', 'aT'], new THREE.ShaderMaterial({
      ...blend, uniforms: { ...G, uNow: this.time },
      vertexShader: `attribute vec4 aP, aV, aC, aT; uniform float uNow; uniform vec3 uWind; varying vec2 vU; varying vec4 vC; varying float vAge, vS; varying vec3 vP;
        void main(){ float s = uNow - aT.x, t = s / aT.y; vAge = t; vC = aC; vU = position.xy; vS = aT.z; if (t < 0. || t >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float k = max(aT.w, .01), e = exp(-k * s); vec3 p = aP.xyz + aV.xyz * (1. - e) / k + vec3(0., aV.w * s * s * .5, 0.); vec3 vel = aV.xyz * e + vec3(0., aV.w * s, 0.); float z = aP.w;
          if (aC.w > 1.5 && aC.w < 3.5) p += vec3(sin(s * 2.7 + aT.z * 40.), sin(s * 3.3 + aT.z * 70.) * .5, cos(s * 2.3 + aT.z * 90.)) * .16 * min(s, 1.5) + vec3(uWind.x, 0., uWind.y) * s * .25;
          vec4 v = viewMatrix * vec4(p, 1.); vP = p;
          if (aC.w < .5 || aC.w > 3.5) { vec2 d = (viewMatrix * vec4(vel, 0.)).xy; float l = length(d); d = l > .001 ? d / l : vec2(0., 1.); v.xy += (d * position.y * (1. + min(l * .55, 7.)) + vec2(d.y, -d.x) * position.x) * z * (1. - t * .5); }
          else if (aC.w < 1.5) { float a = aT.z * 6.28 + s; v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * z * (.45 + 1.1 * sqrt(t)); }
          else if (aC.w < 2.5) { float a = aT.z * 6.28 + s * (2. + aT.z * 3.); v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * vec2(.55 * cos(s * 4. + aT.z * 20.), 1.)) * z; }
          else v.xy += position.xy * z * (.8 + .3 * sin(s * 9. + aT.z * 30.));
          gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vAge, vS; varying vec3 vP; uniform float uTime, uNight;\n${NOISE_GLSL}
        #define LIGHT mix(vec3(.95, .93, .88), vec3(.10, .13, .2), uNight)
        void paint(){ float r = length(vU), k = vC.w, out1 = 1. - vAge, g = mix(1., .55, uNight);
          if (k < .5) { float i = smoothstep(1., 0., abs(vU.x)) * smoothstep(1., .1, abs(vU.y)) * out1; gl_FragColor = vec4((vC.rgb * 1.7 + i * i) * i * g, i * .2); return; }
          if (r > 1.) discard;
          if (k < 1.5) { float a = smoothstep(1., .1, r + (jFbm(vU * 1.6 + vS * 40.) - .5) * .9) * out1 * out1 * smoothstep(0., .06, vAge) * .55; vec3 c = vC.rgb * LIGHT; gl_FragColor = vec4(c * a, a); return; }
          if (k < 2.5) { float a = smoothstep(1., .86, abs(vU.x) / max(1. - vU.y * vU.y * .8, .05)) * smoothstep(0., .1, vAge) * smoothstep(1., .75, vAge); if (a < .02) discard; vec3 c = vC.rgb * LIGHT * (.75 + .35 * vU.y); gl_FragColor = vec4((c + vC.rgb * .25 * g) * a, a); return; }
          if (k < 3.5) { float i = (exp(-r * r * 7.) + exp(-r * r * 60.) * 1.6) * smoothstep(1., .6, r) * out1 * smoothstep(0., .12, vAge); gl_FragColor = vec4(mix(vC.rgb, vec3(1.), exp(-r * r * 40.) * .7) * i * 1.5 * g, 0.); return; }
          float a = smoothstep(1., .3, r) * out1 * .7; gl_FragColor = vec4(vC.rgb * LIGHT * a, a * .6); }
        void main(){ paint();\n${SCREEN_GLSL}\n}`,
    }));
    this.birds = new Pool(6, ['aP', 'aQ', 'aV', 'aT'], phoenixMaterial(this.time), phoenixGeometry());
    scene.add(this.carpet.mesh, this.marks.mesh, this.motes.mesh, this.birds.mesh);
  }

  mark(kind: Mark, p: THREE.Vector3, o: MarkOptions) {
    const q = o.turn ?? _q.identity(), t = this.now + (o.delay ?? 0);
    if (MARKS.indexOf(kind) < 4) { this.carpet.lay(t + o.life, p, o.size, [...o.color, MARKS.indexOf(kind)], [t, o.life, o.dir ?? 1, Math.random()]); return; }
    this.marks.put(t + o.life, { aP: [p.x, p.y, p.z, o.size], aQ: [q.x, q.y, q.z, q.w], aC: [...o.color, MARKS.indexOf(kind)], aT: [t, o.life, o.dir ?? 1, Math.random()] });
  }

  bird(p: THREE.Vector3, { size, life, turn: q, push: v, beat = 9, wings }: BirdOptions) {
    this.birds.put(this.now + life, { aP: [p.x, p.y, p.z, size], aQ: [q.x, q.y, q.z, q.w], aV: [v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, wings ? 1 : 0], aT: [this.now, life, beat, Math.random()] });
  }

  burst(kind: Mote, p: THREE.Vector3, o: MoteOptions) {
    const n = this.rich ? o.n : Math.ceil(o.n * 0.5), { speed = 1, up = 0.5, spread = 0.1, push } = o, grey = kind === 'dust' ? 0.12 : 0.05;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, y = Math.random() * 2 - 1, h = Math.sqrt(1 - y * y), v = speed * (0.35 + 0.65 * Math.random()), t = this.now + (o.delay ?? 0) + Math.random() * 0.05, life = o.life * (0.6 + 0.4 * Math.random()), s = 1 + (Math.random() - 0.5) * 2 * grey;
      this.motes.put(t + life, {
        aP: [p.x + Math.cos(a) * h * spread, p.y + y * spread * 0.6, p.z + Math.sin(a) * h * spread, o.size * (0.6 + 0.8 * Math.random())],
        aV: [Math.cos(a) * h * v + (push?.x ?? 0), (y * 0.5 + 0.5) * v * up * 2 + (push?.y ?? 0), Math.sin(a) * h * v + (push?.z ?? 0), o.gravity ?? 0],
        aC: [o.color[0] * s, o.color[1] * s, o.color[2] * s, MOTES.indexOf(kind)], aT: [t, life, Math.random(), o.drag ?? 1.5],
      });
    }
  }

  /** the origin of the picture has moved by this much */
  shift(x: number, z: number) { for (const p of [this.carpet, this.marks, this.motes, this.birds]) p.shift(x, z); }

  update(dt: number) { this.now += dt; this.time.value = this.now; this.carpet.update(this.now); this.marks.update(this.now); this.motes.update(this.now); this.birds.update(this.now); }

  /** one of each far below the world, so that the shaders are compiled before they are needed */
  prime() { const p = new THREE.Vector3(0, -900, 0); this.mark('ring', p, { size: 0.1, life: 0.01, color: [1, 1, 1] }); this.carpet.update(this.now); this.mark('flash', p, { size: 1, life: 0.01, color: [1, 1, 1] }); this.burst('glow', p, { n: 1, size: 0.1, life: 0.01, color: [1, 1, 1] }); this.bird(p, { size: 1, life: 0.01, turn: _q.identity() }); this.marks.update(this.now); this.motes.update(this.now); this.birds.update(this.now); }
}
const _q = new THREE.Quaternion();
