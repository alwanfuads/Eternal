import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality.ts';
import type { ChunkManager } from '../managers/ChunkManager.ts';
import { landmarkById } from '../world/landmarks.ts';
import { walkHeight } from '../world/query.ts';
import { patch } from './air.ts';
import type { Assets } from './assets.ts';

const CREAM = new THREE.Color(1, 0.96, 0.9);
/** east and south of the gate, yaw, scale; they keep the distances they have on Qingyun Peak */
const COURT: [name: string, x: number, z: number, yaw: number, scale: number][] = [['emperor', -9, -7, 0.55, 1.3], ['fox', -9.95, -5.9, 1.25, 1.12], ['wolf', -7.65, -9.3, 0.8, 1.3]];

/** The Sword Emperor with his nine-tailed fox and horned wolf at the Sword Peak Gate, and the cranes that circle above. */
export class Court {
  readonly sage: THREE.Vector3; private group = new THREE.Group(); private cranes?: THREE.InstancedMesh; private asked = false;
  constructor(private root: THREE.Object3D, private a: Assets, private chunks: ChunkManager, private q: Quality) {
    const l = landmarkById.get('LANDMARK_SWORD_TERRACE_001')!; this.at = { x: l.x, y: l.y, z: l.z }; const [, x, z] = COURT[0]; this.sage = new THREE.Vector3(l.x + x, walkHeight(l.x + x, l.z + z), l.z + z); this.group.visible = false; root.add(this.group);
  }
  private at: { x: number; y: number; z: number };

  update(time: number, x: number, z: number) {
    const d = Math.hypot(x - this.at.x, z - this.at.z); if (d < 900 && !this.asked) { this.asked = true; this.build().catch((e) => { this.asked = false; console.warn('court', e); }); } this.group.visible = d < 500; const c = this.cranes; if (!c) return; c.visible = d < 1600; if (!c.visible) return;
    for (let i = 0; i < c.count; i++) { const a = time * (0.05 + 0.012 * (i % 3)) + 1.1 + i * (i < 4 ? 0.09 : 2), r = 62 + (i % 4) * 7; _p.set(this.at.x + Math.cos(a) * r * 1.2, this.at.y + 28 + i * 2.2 + 2 * Math.sin(time * 0.3 + i), this.at.z + Math.sin(a) * r); _q.setFromEuler(_e.set(0, Math.atan2(-Math.sin(a) * 1.2, Math.cos(a)), 0.22, 'YXZ')); c.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(1.5))); }
    c.instanceMatrix.needsUpdate = true;
  }

  private async build() {
    const low = this.q.tier === 'low';
    for (const [k, x, z, yaw, s] of COURT) {
      const o = (await this.a.model(`models/court/${k}`)).scene.clone(), px = this.at.x + x, pz = this.at.z + z, y = walkHeight(px, pz); o.position.set(px, y, pz); o.rotation.y = yaw; o.scale.multiplyScalar(s);
      o.traverse((c) => { if (c instanceof THREE.Mesh) { const t = (c.material = (c.material as THREE.MeshStandardMaterial).clone()) as THREE.MeshStandardMaterial; if (k === 'wolf') { if (/body|fur/.test(t.name)) t.color.multiplyScalar(2.6); } else t.color.multiply(CREAM); c.castShadow = !low || t.name !== 'fur'; c.receiveShadow = true; } });
      this.group.add(o); this.chunks.addSolids([{ x: px, z: pz, r: 0.75 * s, y0: y - 1, y1: y + 1.4 * s }]);
    }
    const { scene } = await this.a.model('models/court/crane'), list: THREE.BufferGeometry[] = []; scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return; const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld), n = g.getAttribute('position').count, c = (o.material as THREE.MeshStandardMaterial).color, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g);
    });
    const m = new THREE.InstancedMesh(mergeGeometries(list), patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7 }), 'crane', (sh) => {
      if (!sh.vertexShader.includes('uniform float uTime')) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;');
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float t = uTime * 4.2 + float(gl_InstanceID) * 1.7, w = max(abs(position.x) - .08, 0.); transformed.y += (sin(t) * .55 + .12) * w + sin(t - 1.) * .35 * w * w; }');
    }), low ? 3 : 6); m.frustumCulled = false; this.cranes = m; this.root.add(m);
  }
}
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
