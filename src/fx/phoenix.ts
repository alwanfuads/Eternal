import * as THREE from 'three';
import { G, NOISE_GLSL, SCREEN_GLSL } from '../render/air.ts';

const BODY = 0, WING = 1, TAIL = 2;

/** A phoenix looking along +Z with a span of two: a body on a bent spine, two wings and five plumes. `aPart`: u, v and the part. */
export function phoenixGeometry() {
  const pos: number[] = [], part: number[] = [], idx: number[] = [];
  const sheet = (n: number, m: number, kind: number, at: (u: number, v: number) => [number, number, number]) => {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { pos.push(...at(i / n, j / m)); part.push(i / n, j / m, kind); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  };
  const spine = new THREE.CatmullRomCurve3([[-0.34, 0], [-0.1, 0], [0.14, 0.02], [0.32, 0.12], [0.44, 0.24], [0.54, 0.28], [0.68, 0.24]].map(([z, y]) => new THREE.Vector3(0, y, z))), thick = [0.02, 0.09, 0.115, 0.07, 0.042, 0.055, 0.002];
  sheet(22, 9, BODY, (u, v) => { const k = u * (thick.length - 1), i = Math.min(thick.length - 2, Math.floor(k)), r = THREE.MathUtils.lerp(thick[i], thick[i + 1], k - i), p = spine.getPoint(u), a = v * Math.PI * 2; return [Math.cos(a) * r, p.y + Math.sin(a) * r, p.z]; });
  for (const s of [-1, 1]) sheet(16, 7, WING, (u, v) => [s * (0.05 + u * 0.95), 0.04 + 0.05 * Math.sin(u * Math.PI), 0.2 + 0.26 * Math.sin(u * 2.5) - 0.3 * u * u - v * (0.62 - 0.08 * u)]);
  for (let i = -2; i <= 2; i++) sheet(16, 2, TAIL, (u, v) => { const a = i * 0.2, w = (v - 0.5) * (0.07 + 0.13 * u), l = 0.28 + u * (1.35 - 0.16 * Math.abs(i)); return [-Math.sin(a) * l + Math.cos(a) * w, -0.03 * Math.abs(i) * u, -Math.cos(a) * l - Math.sin(a) * w + 0.04]; });
  for (let i = -1; i <= 1; i++) sheet(5, 2, TAIL, (u, v) => [i * 0.05 * u + (v - 0.5) * 0.03, 0.31 + 0.17 * u, 0.5 - 0.16 * u - 0.05 * u * u]); // crest
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3)); g.setIndex(idx);
  return g;
}

/** aP: place and size; aQ: turn; aV: velocity and mode (0 flies, 1 only wings, 2 dives upwards and spreads); aT: start, life, beat, seed */
export const phoenixMaterial = (time: { value: number }) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uNow: time, uNight: G.uNight },
  vertexShader: `attribute vec3 aPart; attribute vec4 aP, aQ, aV, aT; uniform float uNow; varying vec3 vPart; varying float vAge, vBeat, vT, vWide; varying vec3 vN, vE;
    vec3 turn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
    void main(){ float s = uNow - aT.x, age = s / aT.y; vPart = aPart; vAge = age; vT = s + aT.w * 9.; float only = step(.5, aV.w) * step(aV.w, 1.5);
      if (age < 0. || age >= 1. || (only > .5 && aPart.z != 1.)) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec3 p = position; float beat = s * aT.z, wide = smoothstep(0., only > .5 ? .22 : .12, age), side = sign(p.x);
      if (aPart.z > .5 && aPart.z < 1.5) { float a = (sin(beat - aPart.x * 1.3) * .62 + .16) * (only > .5 ? .55 : 1.) + (only > .5 ? .35 : 0.); float x = abs(p.x) * mix(.25, 1., wide); p.x = side * x * cos(a); p.y += x * sin(a); if (only > .5) { p.y -= p.z * .75 - .1; p.z = p.z * .55 - .28; } }
      else if (aPart.z > 1.5 && p.z < .2) { p.y += sin(beat * .8 - aPart.x * 4.5 + p.x * 3.) * .16 * aPart.x; p.x += sin(beat * .55 - aPart.x * 3.5) * .10 * aPart.x; }
      else p.y -= sin(beat) * .05;
      vBeat = beat; vWide = wide; vec3 w = aP.xyz + aV.xyz * s + turn(aQ, p) * aP.w * mix(.35, 1., wide);
      vN = turn(aQ, normalize(vec3(p.x, p.y - .06, .0001))); vE = normalize(cameraPosition - w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: `varying vec3 vPart, vN, vE; varying float vAge, vBeat, vT, vWide; uniform float uNight;\n${NOISE_GLSL}
    void main(){ float u = vPart.x, v = vPart.y, a = 1., heat; vec2 q = vPart.z < .5 ? vec2(u * 7., v * 6.) : vPart.z < 1.5 ? vec2(u * 7., v * 3. - vT * 1.6) : vec2(v * 3., u * 7. - vT * 2.4);
      float n = jFbm(q + 3.1), gone = smoothstep(.72, 1., vAge);
      if (vPart.z < .5) heat = .62 + .5 * n + .25 * abs(dot(normalize(vN), normalize(vE)));
      else if (vPart.z < 1.5) { float f = abs(fract(u * 10. + v * .8) - .5) * 2., tip = .66 + .34 * smoothstep(.1, .9, u); a = smoothstep(tip, tip - .16, v + f * f * .2 + (n - .5) * .5) * smoothstep(1.02, .9, u + (n - .5) * .16); heat = 1.05 - v * 1.05 + (n - .45) * .8 + .5 * smoothstep(.16, 0., f) * (1. - v) + .4 * smoothstep(.12, 0., v); }
      else { float x = abs(v - .5) * 2., eye = length(vec2((u - .86) * 5., x * .9)); a = smoothstep(1., .35, x + (n - .5) * .9 - .3 * smoothstep(.7, .86, u)) * smoothstep(1., .93, u); heat = .95 - u * .6 + (n - .5) * .8 + .5 * smoothstep(.2, 0., x); heat = mix(heat, 1.5, smoothstep(.34, .1, eye)); heat -= .8 * smoothstep(.12, 0., abs(eye - .42)); }
      a *= smoothstep(gone * 1.25 - .15, gone * 1.25 + .1, n * .9 + .08) * smoothstep(0., .04, vAge); if (a < .01) discard;
      vec3 c = mix(vec3(.62, .02, .01), vec3(1., .22, .02), smoothstep(.1, .5, heat)); c = mix(c, vec3(1., .62, .12), smoothstep(.45, .9, heat)); c = mix(c, vec3(1., .95, .7), smoothstep(.9, 1.4, heat));
      gl_FragColor = vec4(c * a * mix(1.5, 1.05, uNight), a * .72);\n${SCREEN_GLSL}\n}`,
});
