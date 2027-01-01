import * as THREE from 'three';
import type { Quality } from '../core/quality.ts';
import type { Air } from '../managers/RegionManager.ts';
import { G } from './air.ts';

const B = 46;
/** Snow, petals, embers, spirit lights and dust in one draw call. All motion happens in the vertex shader, in a box that wraps around the camera. */
export class Particles {
  private points: THREE.Points; private u: Record<string, THREE.IUniform>; private mist?: THREE.Points;
  constructor(scene: THREE.Scene, root: THREE.Object3D, q: Quality, falls: { x: number; y: number; z: number; r: number }[]) {
    const n = q.particles, a = new Float32Array(n * 3), s = new Float32Array(n * 2), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { a.set([Math.random() * B, Math.random() * B, Math.random() * B], i * 3); s.set([Math.random(), Math.random()], i * 2); }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 2));
    this.u = { uTime: G.uTime, uEye: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uCut: { value: [0, 0, 0, 0, 0] }, uNight: { value: 0 }, uPx: { value: 600 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: /* glsl */ `attribute vec2 seed; uniform vec3 uEye, uCam; uniform float uTime, uCut[5], uNight, uPx; varying vec4 vC; varying float vK, vR;
      void main(){ float s = seed.x, t = uTime, b = seed.y * 6.28; int k = s < uCut[0] ? 0 : s < uCut[1] ? 1 : s < uCut[2] ? 2 : s < uCut[3] ? 3 : s < uCut[4] ? 4 : 5; vec3 v = vec3(0.); float size = 0.; vC = vec4(0.);
        if (k == 0) { v = vec3(1.4 * t + sin(t * .7 + b), -1.9 * t * (.7 + .6 * seed.y), .6 * t + cos(t * .6 + b)); size = .07; vC = vec4(1., 1., 1., .9); }
        else if (k == 1) { v = vec3(1.1 * t + sin(t * 1.1 + b) * 1.2, -.75 * t, .5 * t + cos(t * .9 + b) * 1.2); size = .12; vC = vec4(1., .68 + .15 * seed.y, .76, .95); }
        else if (k == 2) { v = vec3(.7 * t + sin(t * 1.7 + b) * .7, 1.5 * t * (.5 + seed.y), .4 * t + cos(t * 1.3 + b) * .7); size = .07; vC = vec4(1., .42 + .25 * seed.y, .1, .6 + .4 * sin(t * 6. + b)); }
        else if (k == 3) { v = vec3(sin(t * .3 + b) * 3., sin(t * .5 + b * 2.) * 1.5, cos(t * .27 + b) * 3.); size = .11; vC = vec4(.62, 1., .72, (.25 + .75 * uNight) * (.5 + .5 * sin(t * 1.3 + b))); }
        else if (k == 4) { v = vec3(4.5 * t, sin(t * .8 + b) * .4, 1.8 * t); size = .05; vC = vec4(.95, .8, .55, .45); }
        vec3 p = mod(position + v - uCam, ${B}.) - ${B / 2}.; float d = length(p); vC.a *= smoothstep(${B / 2}., ${B / 2 - 8}., d) * smoothstep(.6, 2., d); if (k != 3 && k != 2) vC.rgb *= mix(1., .3, uNight);
        vK = float(k); vR = b + t * (1. + seed.y); vec4 mv = viewMatrix * vec4(p + uEye, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = k == 5 ? 0. : max(1.5, size * uPx / -mv.z); }`,
      fragmentShader: `varying vec4 vC; varying float vK, vR; void main(){ vec2 q = gl_PointCoord - .5; if (vK > .5 && vK < 1.5) { float c = cos(vR), s = sin(vR); q = mat2(c, -s, s, c) * q; q.y *= 1.7; } float d = length(q) * 2.; float a = vK > 1.5 && vK < 3.5 ? pow(max(0., 1. - d), 1.5) : smoothstep(1., .7, d); if (a * vC.a < .01) discard; gl_FragColor = vec4(vC.rgb, vC.a * a);\n#include <colorspace_fragment>\n}` });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 20; scene.add(this.points);
    if (falls.length) {
      const k = q.tier === 'low' ? 14 : 30, P: number[] = [], S: number[] = []; for (const f of falls) for (let i = 0; i < k; i++) { P.push(f.x, f.y, f.z); S.push(Math.random(), Math.random(), f.r); }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('seed', new THREE.Float32BufferAttribute(S, 3)); const fm = new THREE.ShaderMaterial({ uniforms: { uTime: G.uTime, uPx: this.u.uPx, uNight: this.u.uNight }, transparent: true, depthWrite: false, vertexShader: `attribute vec3 seed; uniform float uTime, uPx, uNight; varying float vA; void main(){ float l = fract(uTime * (.12 + .08 * seed.y) + seed.x), b = seed.y * 6.28; vec3 p = position + vec3(cos(b) * seed.z * (.6 + l * 1.4), l * l * seed.z * 1.5 + 1., sin(b) * seed.z * (.6 + l * 1.4)); vec4 mv = modelViewMatrix * vec4(p, 1.); float d = -mv.z; vA = sin(l * 3.14) * .16 * smoothstep(1100., 700., d) * smoothstep(3., 20., d) * mix(1., .35, uNight); gl_Position = projectionMatrix * mv; gl_PointSize = vA < .004 ? 0. : min(260., seed.z * (.9 + l) * uPx / max(d, 1.)); }`, fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = vA * pow(max(0., 1. - d), 1.4); if (a < .003) discard; gl_FragColor = vec4(.93, .96, 1., a);\n#include <colorspace_fragment>\n}` });
      this.mist = new THREE.Points(fg, fm); this.mist.frustumCulled = false; this.mist.renderOrder = 19; root.add(this.mist);
    }
  }
  /** `eye`: camera in the scene, `wx, wz`: the same point in the world */
  update(camera: THREE.PerspectiveCamera, wx: number, wz: number, air: Air, night: number, inside: boolean, height: number) {
    const m = (v: number) => ((v % B) + B) % B; (this.u.uEye.value as THREE.Vector3).copy(camera.position); (this.u.uCam.value as THREE.Vector3).set(m(wx), m(camera.position.y), m(wz)); let t = 0; const cut = this.u.uCut.value as number[]; for (let i = 0; i < 5; i++) { t += inside ? (i === 3 ? 0.25 : 0) : air.particles[i]; cut[i] = t; }
    this.u.uNight.value = inside ? 1 : night; this.u.uPx.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360)); this.points.visible = t > 0.01; if (this.mist) this.mist.visible = !inside;
  }
}
