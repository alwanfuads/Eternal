import * as THREE from 'three';
import { G, SCREEN_GLSL } from './air.ts';
import { fluidAt, groundSlope } from '../world/elevation.ts';
import { LANDMARKS } from '../world/landmarks.ts';
import { walkHeight } from '../world/query.ts';

const REACH = 1.5, REGROW = 240;

/** Glowing spirit blossoms to gather, scattered around every place worth visiting. One draw call. */
export class Blossoms {
  readonly spots: { p: THREE.Vector3; back: number }[] = [];
  private at: THREE.InstancedBufferAttribute;

  constructor(root: THREE.Object3D, blocked: (x: number, y: number, z: number) => boolean) {
    const rnd = random(7), homes = LANDMARKS.filter((l) => l.layer === 'surface' && (l.category === 'portal' || l.category === 'settlement' || l.category === 'nature')).map((l) => [l.x, l.z]);
    for (const [x, z] of homes) for (let n = 0, tries = 0; n < 7 && tries < 90; tries++) {
      const a = rnd() * 6.283, r = 7 + rnd() * 48, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const y = walkHeight(px, pz); if (fluidAt(px, pz) || blocked(px, y + 0.5, pz) || groundSlope(px, pz) > 0.6) continue;
      this.spots.push({ p: new THREE.Vector3(px, y, pz), back: 0 }); n++;
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.spots.flatMap(({ p }) => [p.x, p.y, p.z, 1])), 4); g.setAttribute('aP', this.at); g.instanceCount = this.spots.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime, uNight: G.uNight }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aP; uniform float uTime; varying vec2 vU; varying float vS; void main(){ vU = position.xy; vS = fract(aP.x * 7.31 + aP.z * 3.7); vec4 v = modelViewMatrix * vec4(aP.xyz + vec3(0., .55 + .07 * sin(uTime * 1.6 + vS * 20.), 0.), 1.); float far = length(v.xyz);
        if (aP.w < .5 || far > 130.) { gl_Position = vec4(2., 2., 2., 1.); return; } v.xy += position.xy * .46 * smoothstep(130., 90., far); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 vU; varying float vS; uniform float uTime, uNight; void main(){ float r = length(vU); if (r > 1.) discard; float a = atan(vU.x, vU.y) + sin(uTime * .8 + vS * 9.) * .25;
        float o = .50 + .07 * cos(a * 6.), outer = smoothstep(o, o - .05, r * (1.18 - .32 * abs(cos(a * 3.)))), inner = smoothstep(.27, .22, r * (1.2 - .4 * abs(sin(a * 3.)))); vec3 c = mix(vec3(1., .36, .58), vec3(1., .82, .9), smoothstep(.0, .5, r)); c = mix(c, vec3(1., .86, .42), inner);
        float glow = exp(-r * r * 4.5) * (.55 + .2 * sin(uTime * 2.4 + vS * 30.)) * smoothstep(1., .6, r); float g = mix(1., .6, uNight); gl_FragColor = vec4((c * max(outer, inner) * .55 + vec3(1., .42, .66) * glow * .8) * g, max(outer, inner) * .85);\n${SCREEN_GLSL}\n}`,
    }));
    m.frustumCulled = false; m.renderOrder = 5; root.add(m);
  }

  /** picks a blossom near the player; returns where it stood */
  gather(time: number, p: THREE.Vector3, reach = REACH) {
    let got: THREE.Vector3 | undefined;
    this.spots.forEach((s, i) => {
      if (s.back) { if (time > s.back) { s.back = 0; this.show(i, 1); } return; }
      if (!got && Math.abs(s.p.y - p.y) < Math.max(1.6, reach * 0.6) && Math.hypot(s.p.x - p.x, s.p.z - p.z) < reach) { s.back = time + REGROW; this.show(i, 0); got = s.p; }
    });
    return got;
  }

  private show(i: number, on: number) { this.at.setW(i, on); this.at.needsUpdate = true; }
}
const random = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
