import * as THREE from 'three';
import type { Air } from '../managers/RegionManager.ts';
import type { Quality } from '../core/quality.ts';
import { AIR, AIR_GLSL, G } from './air.ts';

/** a day lasts this many seconds */
export const DAY = 1500;
const C = (h: number) => new THREE.Color(h);
const KEYS: { t: number; top: THREE.Color; low: THREE.Color; sun: THREE.Color; power: number; fill: number }[] = [
  { t: 0, top: C(0x0a1430), low: C(0x1c2b46), sun: C(0x9db8ff), power: 0.55, fill: 0.5 }, { t: 4.8, top: C(0x0f1c40), low: C(0x33415e), sun: C(0x9db8ff), power: 0.45, fill: 0.5 }, { t: 6.2, top: C(0x3e6391), low: C(0xe8a987), sun: C(0xffb070), power: 1.7, fill: 0.75 },
  { t: 8.2, top: C(0x3f7cba), low: C(0xc6d6dd), sun: C(0xffe6c2), power: 3.1, fill: 1 }, { t: 15.5, top: C(0x3a78ba), low: C(0xc9d8df), sun: C(0xfff0d6), power: 3.3, fill: 1 }, { t: 17.6, top: C(0x46669c), low: C(0xefb07a), sun: C(0xffa35c), power: 2.3, fill: 0.8 },
  { t: 18.9, top: C(0x23325e), low: C(0xb06a6a), sun: C(0xff7f55), power: 0.9, fill: 0.6 }, { t: 20, top: C(0x0c1736), low: C(0x232f4e), sun: C(0x9db8ff), power: 0.5, fill: 0.5 }, { t: 24, top: C(0x0a1430), low: C(0x1c2b46), sun: C(0x9db8ff), power: 0.55, fill: 0.5 },
];

/** Time of day, sun, ambient light, haze and the dome. */
export class Sky {
  time = 8.4; readonly sun = new THREE.DirectionalLight(0xffffff, 3); readonly fill = new THREE.HemisphereLight(0xffffff, 0x6b6a58, 1); readonly fog = new THREE.FogExp2(0xffffff, 0.00006); night = 0;
  readonly horizon = new THREE.Color(); private dome: THREE.Mesh; private u; private q: Quality; readonly zenith = new THREE.Color(); private cave = 0; private env?: { pm: THREE.PMREMGenerator; rt?: THREE.WebGLRenderTarget; at: number; scene: THREE.Scene; r: THREE.WebGLRenderer };
  readonly direction = new THREE.Vector3(0.4, 0.7, 0.3);

  constructor(scene: THREE.Scene, q: Quality, r: THREE.WebGLRenderer) {
    this.q = q; scene.fog = this.fog; scene.add(this.sun, this.sun.target, this.fill);
    if (q.shadow) { const s = this.sun.shadow; this.sun.castShadow = true; s.mapSize.setScalar(q.shadow); s.camera.near = 1; s.camera.far = 500; s.bias = -0.0006; s.normalBias = 0.06; const R = q.shadowRadius; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R }); }
    this.u = { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: G.uTime, uClouds: { value: q.tier === 'low' ? 0 : 1 }, uDrift: { value: new THREE.Vector2() }, ...AIR };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww;\n#ifdef USE_REVERSED_DEPTH_BUFFER\n gl_Position.z = 0.;\n#endif\n }',
      fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uTop, uLow; uniform float uNight, uTime, uClouds; uniform vec2 uDrift; ${AIR_GLSL}
        float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
        float fb(vec2 p){ return vn(p) * .5 + vn(p * 2.1 + 3.) * .27 + vn(p * 4.3 + 7.) * .14 + vn(p * 8.9) * .07; }
        void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.);
          vec3 c = mix(uLow, uTop, 1. - pow(1. - min(y * 1.25, 1.), 2.6)); vec3 hz = airColor(d, uLow); c = mix(c, hz, pow(1. - min(y, 1.), 6.));
          float s = max(dot(d, uAirSun.xyz), 0.); c += uAirGlow.rgb * (pow(s, 900.) * 9. + pow(s, 60.) * .28) * mix(1., .3, uNight);
          if (uNight > .05 && y > 0.) { vec2 q = d.xz / (d.y + .35) * 90.; float st = h1(floor(q)); vec2 f = fract(q) - .5; c += vec3(.8, .88, 1.) * step(.984, st) * smoothstep(.22, .0, length(f)) * (.5 + .5 * sin(uTime * 2. + st * 90.)) * uNight * smoothstep(.02, .3, y); }
          if (uClouds > 0. && d.y > .01) { vec2 q = d.xz / (d.y + .12) * 1.15 + uDrift; float n = fb(q), w = smoothstep(.44, .78, n + .1 * vn(q * .3)), lit = clamp((n - fb(q + uAirSun.xz * .14)) * 3.2 + .55, 0., 1.);
            vec3 cl = mix(mix(uTop, uLow, .55) * .82, uAirGlow.rgb * .65 + vec3(.42), lit) * mix(1., .32, uNight); c = mix(c, cl, w * .82 * smoothstep(.02, .2, d.y)); }
          c = mix(c, uLow * .04, uAirMist.w); gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), m); this.dome.frustumCulled = false; this.dome.renderOrder = 5; scene.add(this.dome);
    if (q.tier !== 'low') { const es = new THREE.Scene(); es.add(this.dome.clone()); this.env = { pm: new THREE.PMREMGenerator(r), at: -99, scene: es, r }; }
  }

  /** `render`: player in scene space, `y`: real altitude, `inside`: under ground */
  update(dt: number, render: THREE.Vector3, y: number, ground: number, air: Air, inside: boolean, scene: THREE.Scene) {
    this.time = (this.time + (dt * 24) / DAY) % 24; const t = this.time; let i = 0; while (KEYS[i + 1].t <= t) i++; const a = KEYS[i], b = KEYS[i + 1], k = (t - a.t) / (b.t - a.t);
    // the sun rises in the east (+X), stands in the south (+Z) at noon and sets in the west
    const day = t > 5.4 && t < 19.3, w = day ? ((t - 5.4) / 13.9) * Math.PI : (((t + 24 - 19.3) % 24) / 10.1) * Math.PI, d = this.direction.set(Math.cos(w), Math.sin(w) * 0.92 + 0.06, 0.48).normalize();
    this.night = THREE.MathUtils.lerp(a.power < 0.6 ? 1 : 0, b.power < 0.6 ? 1 : 0, k); this.cave += (Number(inside) - this.cave) * (1 - Math.exp(-dt * 3)); const c = 1 - this.cave, power = THREE.MathUtils.lerp(a.power, b.power, k);
    this.sun.color.copy(a.sun).lerp(b.sun, k).multiply(air.sun); this.sun.intensity = power * c; this.zenith.copy(a.top).lerp(b.top, k); this.horizon.copy(a.low).lerp(b.low, k);
    const bright = 1 - this.night * 0.82; this.horizon.lerp(_c.copy(air.fog).multiplyScalar(bright), 0.42);
    const f = THREE.MathUtils.lerp(a.fill, b.fill, k); this.fill.color.copy(this.zenith).lerp(_c.set(0xffffff), 0.45); this.fill.groundColor.copy(this.horizon).multiplyScalar(0.45); this.fill.intensity = f * (this.env ? 1.05 : 1.9) * c + 0.95 * this.cave; scene.environmentIntensity = 0.55 * f * c + 0.02;
    this.fog.color.copy(this.horizon).multiplyScalar(Math.max(0.03, c)); this.fog.density = THREE.MathUtils.lerp(0.000052 * air.density, 0.006, this.cave);
    Object.assign(AIR.uAirSun.value, { x: d.x, y: d.y, z: d.z, w: c * (day ? 1 : 0.25) }); const g = this.sun.color; Object.assign(AIR.uAirGlow.value, { x: g.r * 1.05, y: g.g * 1.0, z: g.b * 0.95, w: air.density * c * (1 + 0.9 * THREE.MathUtils.smoothstep(Math.abs(t - 7), 3, 0)) });
    const m = AIR.uAirMist.value; m.x += (Math.min(ground, y) - 30 - m.x) * (1 - Math.exp(-dt * 0.25)); m.y = 85; m.z = G.uTime.value; m.w = this.cave;
    this.u.uTop.value.copy(this.zenith); this.u.uLow.value.copy(this.horizon); this.u.uNight.value = this.night; this.u.uDrift.value.x += dt * 0.004;
    // shadow texels must not crawl when the player walks
    const R = this.q.shadowRadius, s = this.q.shadow ? (R * 2) / this.q.shadow : 1; _v.copy(render); _q.setFromUnitVectors(_z, d); _v.applyQuaternion(_i.copy(_q).invert()); _v.x = Math.round(_v.x / s) * s; _v.y = Math.round(_v.y / s) * s; _v.applyQuaternion(_q);
    this.sun.target.position.copy(_v); this.sun.position.copy(_v).addScaledVector(d, 240); this.sun.target.updateMatrixWorld();
    const e = this.env; if (e && Math.abs(e.at - t) > 0.6 && !inside) { e.at = t; const rt = e.pm.fromScene(e.scene, 0, 0.1, 10); e.rt?.dispose(); e.rt = rt; scene.environment = rt.texture; }
  }
}
const _c = new THREE.Color(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _i = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1);
