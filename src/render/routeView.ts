import * as THREE from 'three';
import type { NavigationManager } from '../managers/NavigationManager.ts';
import type { WaypointManager } from '../managers/WaypointManager.ts';
import { supportAt } from '../world/query.ts';
import { G } from './air.ts';

const N = 26, GAP = 3.2;
/** Guidance in the world itself: a trail of lights along the next stretch of the route and a beam over the destination. */
export class RouteView {
  private dots: THREE.InstancedMesh; private beam: THREE.Mesh; private ring: THREE.Mesh; private nav: NavigationManager; private way: WaypointManager; private clock = 1; private u = { uTime: G.uTime, uFade: { value: 1 } };
  constructor(root: THREE.Object3D, nav: NavigationManager, way: WaypointManager) {
    this.nav = nav; this.way = way; const glow = (frag: string) => new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; varying float vI; void main(){ vU = uv; vI = 0.; vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\n vI = float(gl_InstanceID); p = instanceMatrix * p;\n#endif\n gl_Position = projectionMatrix * modelViewMatrix * p; }', fragmentShader: `varying vec2 vU; varying float vI; uniform float uTime, uFade; void main(){ ${frag}\n#include <colorspace_fragment>\n}` });
    this.dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), glow(`float d = length(vU - .5) * 2., a = pow(max(0., 1. - d), 1.3) * (.55 + .45 * sin(vI * .55 - uTime * 5.)) * (1. - vI / ${N}.); gl_FragColor = vec4(1., .78, .32, a * 1.4);`), N); this.dots.frustumCulled = false; this.dots.renderOrder = 12;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0), glow('gl_FragColor = vec4(1., .55, .25, pow(1. - vU.y, 2.) * .5 * uFade);')); this.beam.renderOrder = 13; this.beam.frustumCulled = false;
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow('float d = length(vU - .5) * 2., w = fract(uTime * .5); gl_FragColor = vec4(1., .6, .28, (smoothstep(.06, 0., abs(d - w)) * (1. - w) + smoothstep(.05, 0., abs(d - .9)) * .8) * step(d, 1.));')); this.ring.renderOrder = 12;
    root.add(this.dots, this.beam, this.ring);
  }
  update(dt: number, p: { x: number; y: number; z: number }) {
    const w = this.way.current; this.beam.visible = this.ring.visible = !!w; if (w) { const d = Math.hypot(w.x - p.x, w.y - p.y, w.z - p.z), r = Math.max(0.5, d * 0.004); this.beam.position.set(w.x, w.y, w.z); this.beam.scale.set(r, 60 + d * 0.25, r); this.u.uFade.value = Math.min(1, d / 30); this.ring.position.set(w.x, w.y + 0.25, w.z); this.ring.scale.setScalar(Math.min(10, w.radius)); }
    this.clock += dt; if (this.clock < 0.12) return; this.clock = 0; const r = this.nav.route; if (!r || !w) { this.dots.count = 0; return; }
    // start at the closest point of the current leg, then walk along the route
    const P = r.points; let i = Math.min(this.nav.leg, P.length - 1), a = P[i - 1] ?? P[0], b = P[i], n = 0; const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1, t0 = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / l2)), air = r.mode === 'fly'; let x = a.x + (b.x - a.x) * t0, y = a.y + (b.y - a.y) * t0, z = a.z + (b.z - a.z) * t0, left = GAP;
    while (n < N && i < P.length) { b = P[i]; const d = Math.hypot(b.x - x, b.y - y, b.z - z); if (d < left) { left -= d; x = b.x; y = b.y; z = b.z; i++; continue; } const k = left / d; x += (b.x - x) * k; y += (b.y - y) * k; z += (b.z - z) * k; left = GAP * (air ? 2.5 : 1); const g = air ? y : supportAt(x, y + 1.5, z).y; _m.makeTranslation(x, (Math.abs(g - y) < 12 ? g : y) + 0.22, z); this.dots.setMatrixAt(n++, _m); }
    this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
  }
}
const _m = new THREE.Matrix4();
