import * as THREE from 'three';
// @ts-expect-error three ships this module without types
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

interface Simplifier { ready: Promise<void>; simplify(i: Uint32Array, p: Float32Array, stride: number, target: number, error: number): [Uint32Array, number]; simplifySloppy(i: Uint32Array, p: Float32Array, stride: number, lock: null, target: number, error: number): [Uint32Array, number] }
const S = MeshoptSimplifier as Simplifier;
export const ready = S.ready;
/** the same vertices with about a sixth of the triangles, for buildings in the distance */
export function coarse(g: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  const index = g.index?.array, pos = g.getAttribute('position').array as Float32Array; if (!index || index.length < 1800) return undefined;
  const src = new Uint32Array(index), target = Math.floor(index.length / 18) * 3; let [out] = S.simplify(src, pos, 3, target, 0.012);
  if (out.length > index.length * 0.45) [out] = S.simplifySloppy(src, pos, 3, null, target, 0.02); if (!out.length || out.length > index.length * 0.8) return undefined;
  const f = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) f.setAttribute(k, g.getAttribute(k)); f.setIndex(new THREE.BufferAttribute(out, 1)); g.computeBoundingSphere(); f.boundingSphere = g.boundingSphere; return f;
}
