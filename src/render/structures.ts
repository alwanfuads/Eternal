/** Meshes of caves, floating islands, discs, the open tower and bridges, generated from the functions that physics uses. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, caveSpaceOf, caves, type Cave } from '../world/caves.ts';
import { bridges, groundHeight, roadLines } from '../world/elevation.ts';
import { hash2, noise } from '../world/noise.ts';
import { DISC_R, islandTop, platforms, towers } from '../world/platforms.ts';
import type { Assets } from './assets.ts';
import { patch } from './air.ts';

const LOOK: Record<Cave['def']['kind'], { rock: number; light: number; power: number }> = { stone: { rock: 0x77807c, light: 0x9fd8ff, power: 26 }, ice: { rock: 0x9cc6de, light: 0x7fd0ff, power: 34 }, magma: { rock: 0x4a3a36, light: 0xff6a22, power: 46 }, ruin: { rock: 0xa98a5e, light: 0xffb765, power: 40 }, bloom: { rock: 0x7d7a72, light: 0xff9fc4, power: 30 }, crystal: { rock: 0x8d8a80, light: 0x4fe6ff, power: 30 } };

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** world-sized texture coordinates for generated shapes, picked by the dominant axis */
function planar(g: THREE.BufferGeometry) { g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay > ax && ay > az) { u[i * 2] = p.getX(i); u[i * 2 + 1] = p.getZ(i); } else { u[i * 2] = ax > az ? p.getZ(i) : p.getX(i); u[i * 2 + 1] = p.getY(i); } } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; }

export class Structures {
  private cave: { c: Cave; group: THREE.Group; lights: THREE.Vector3[]; color: number; power: number }[] = []; private lamps: THREE.PointLight[] = []; private islands = new THREE.Group();

  constructor(root: THREE.Object3D, a: Assets, leaf: THREE.Material) {
    for (const c of caves) { const e = this.buildCave(c, a); root.add(e.group); this.cave.push(e); }
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 60, 1.6); this.lamps.push(l); root.add(l); }
    this.buildSky(a, leaf); root.add(this.islands); root.add(this.buildBridges(a));
  }

  private buildCave(c: Cave, a: Assets) {
    const look = LOOK[c.def.kind], group = new THREE.Group(), step = 1.25, nx = Math.ceil((c.x1 - c.x0) / step) + 2, nz = Math.ceil((c.z1 - c.z0) / step) + 2, P: number[] = [], F: number[] = [], id = new Int32Array(nx * nz).fill(-1), flo = new Float32Array(nx * nz), cei = new Float32Array(nx * nz);
    const X = (i: number) => c.x0 - step + i * step, Z = (j: number) => c.z0 - step + j * step;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!caveSpaceOf(c, X(i), Z(j))) continue; const k = j * nx + i, w = Math.min(1, C.inside / 3); id[k] = 1; flo[k] = C.floor - 0.02; cei[k] = Math.max(C.floor, C.ceiling + noise(X(i) / 5, Z(j) / 5, 601) * 1.6 * w); }
    // boundary vertices: floor and ceiling meet there
    const near = (i: number, j: number) => { let s = 0, n = 0; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const k = (j + q) * nx + i + p; if (i + p < 0 || j + q < 0 || i + p >= nx || j + q >= nz || id[k] !== 1) continue; s += flo[k]; n++; } return n ? s / n : undefined; };
    const rim: [number, number][] = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (id[j * nx + i] === -1) { const y = near(i, j); if (y !== undefined) rim.push([j * nx + i, y]); }
    for (const [k, y] of rim) { id[k] = 2; flo[k] = y - 0.1; cei[k] = y + 1.2; }
    const [m, e] = c.nodes, L = Math.hypot(e.x - m.x, e.z - m.z), fl: number[] = [], roof = (i: number, j: number) => ((X(i) - m.x) * (e.x - m.x) + (Z(j) - m.z) * (e.z - m.z)) / L > c.roof - 1.5 || Math.hypot(X(i) - m.x, Z(j) - m.z) > L;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const q = [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]; if (q.some((k) => id[k] < 0) || !roof(i, j)) continue; const x = X(i), z = Z(j), s = step; fl.push(x, flo[q[0]], z, x, flo[q[2]], z + s, x + s, flo[q[1]], z, x + s, flo[q[1]], z, x, flo[q[2]], z + s, x + s, flo[q[3]], z + s); P.push(x, cei[q[0]], z, x + s, cei[q[1]], z, x, cei[q[2]], z + s, x + s, cei[q[1]], z, x + s, cei[q[3]], z + s, x, cei[q[2]], z + s); }
    void F;
    const mk = (v: number[], tint: number, rough: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); planar(g); const s = a.materials.stone; return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, color: tint, roughness: rough, side: THREE.DoubleSide })); };
    const ice = c.def.kind === 'ice'; group.add(mk(P, look.rock, ice ? 0.3 : 0.95), mk(fl, new THREE.Color(look.rock).multiplyScalar(0.85).getHex(), ice ? 0.22 : 0.9));
    // what stands in the chambers
    const glow: THREE.BufferGeometry[] = [], lights: THREE.Vector3[] = [], rock: THREE.BufferGeometry[] = [];
    c.nodes.forEach((n, i) => { if (!i) return; lights.push(new THREE.Vector3(n.x, n.y + Math.min(n.h * 0.5, 9), n.z)); const count = Math.round(n.r * 1.1); for (let k = 0; k < count; k++) { const t = hash2(k, i, c.index + 50) * 6.283, d = n.r * (0.62 + 0.3 * hash2(k, i, c.index + 60)), x = n.x + Math.cos(t) * d, z = n.z + Math.sin(t) * d; if (!caveSpaceOf(c, x, z) || C.inside < 0.9 || C.inside > 7) continue; const s = 0.5 + 1.8 * hash2(k, i, c.index + 70), g = c.def.kind === 'bloom' ? new THREE.SphereGeometry(0.16 * s, 7, 5).translate(0, 0.5 * s, 0) : new THREE.ConeGeometry(0.22 * s, 1.6 * s, 5).translate(0, 0.7 * s, 0); g.rotateZ((hash2(k, i, 80) - 0.5) * 0.9).translate(x, C.floor, z); (k % 3 ? glow : rock).push(g); } });
    if (c.def.kind === 'stone') { const n = c.nodes[c.nodes.length - 1]; for (let k = 0; k < 90; k++) { const t = hash2(k, 1, 90) * 6.283, d = 4 + (n.r - 7) * Math.sqrt(hash2(k, 2, 90)), x = n.x + Math.cos(t) * d, z = n.z + Math.sin(t) * d; if (!caveSpaceOf(c, x, z)) continue; const g = mergeGeometries([box(0.14, 2, 0.04, 0, 1, 0), box(0.62, 0.1, 0.12, 0, 2, 0), box(0.09, 0.5, 0.09, 0, 2.3, 0)])!; g.rotateY(t * 3).rotateZ((hash2(k, 3, 90) - 0.5) * 0.35).translate(x, C.floor - 0.3, z); (k % 7 ? rock : glow).push(g); } }
    if (c.def.kind === 'magma') { const n = c.nodes[c.nodes.length - 1]; for (let k = 0; k < 14; k++) { const t = (k / 14) * 6.283; glow.push(new THREE.CylinderGeometry(1.1, 1.5, 0.3, 9).translate(n.x + Math.cos(t) * n.r * 0.5, n.y + 0.05, n.z + Math.sin(t) * n.r * 0.5)); } }
    if (c.def.kind === 'ruin') { const city = c.nodes[3]; for (let k = 0; k < 46; k++) { const t = hash2(k, 5, 91) * 6.283, d = 14 + (city.r - 24) * Math.sqrt(hash2(k, 6, 91)), x = city.x + Math.cos(t) * d, z = city.z + Math.sin(t) * d, w = 3 + 3 * hash2(k, 7, 91), h = 3 + 9 * hash2(k, 8, 91) * (1 - d / city.r); rock.push(box(w, h, w * 0.8, 0, h / 2, 0).rotateY(t).translate(x, city.y, z)); for (let f = 1.6; f < h - 0.8; f += 2.4) glow.push(box(0.6, 0.9, w * 0.8 + 0.12, 0, f, 0).rotateY(t).translate(x, city.y, z)); } }
    const plain = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
    if (glow.length) group.add(new THREE.Mesh(plain(glow), new THREE.MeshStandardMaterial({ color: look.light, emissive: look.light, emissiveIntensity: 1.5, roughness: 0.3 })));
    if (rock.length) group.add(new THREE.Mesh(planar(plain(rock)), new THREE.MeshStandardMaterial({ map: a.materials.stone.map, color: look.rock, roughness: 0.8 })));
    // frame of the entrance
    const ux = (e.x - m.x) / L, uz = (e.z - m.z) / L, at = c.roof + 0.5, fy = groundHeight(m.x + ux * (c.roof - 1.5), m.z + uz * (c.roof - 1.5)), arch: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= 10; k++) { const t = (k / 10) * Math.PI, g = new THREE.DodecahedronGeometry(1.5 + 0.8 * hash2(k, c.index, 95), 0); g.scale(1, 1.1, 1.25).rotateY(k).translate(0, Math.sin(t) * 6.6, Math.cos(t) * 5.9); arch.push(g.rotateY(-Math.atan2(uz, ux)).translate(m.x + ux * at, fy, m.z + uz * at)); }
    group.add(new THREE.Mesh(planar(plain(arch)), new THREE.MeshStandardMaterial({ map: a.materials.stone.map, normalMap: a.materials.stone.normalMap, color: look.rock, roughness: 0.95 })));
    group.visible = false; return { c, group, lights, color: look.light, power: look.power };
  }

  private buildSky(a: Assets, leaf: THREE.Material) {
    const rock = patch(new THREE.MeshStandardMaterial({ map: a.materials.stone.map, normalMap: a.materials.stone.normalMap, color: 0xa7aa9c, roughness: 0.95 }), 'isle-rock', () => {}), top = new THREE.MeshStandardMaterial({ color: 0x6f8f4c, roughness: 1 }), jade = new THREE.MeshStandardMaterial({ color: 0x8fd6bd, emissive: 0x2c9a7c, emissiveIntensity: 0.45, roughness: 0.25 }), tops: THREE.BufferGeometry[] = [], under: THREE.BufferGeometry[] = [];
    for (const p of platforms) {
      if (p.kind !== 'island') continue; const R = 14, A = 44, pos: number[] = [], low: number[] = [], V = (r: number, k: number) => { const t = (k / A) * 6.283, d = (r / R) * p.r, x = p.x + Math.cos(t) * d, z = p.z + Math.sin(t) * d; return [x, islandTop(p, x, z), z]; };
      const B = (r: number, k: number) => { const t = ((k % A) / A) * 6.283, w = 1 - r / 9, d = p.r * Math.pow(w, 0.62) * (1 + 0.13 * noise(Math.cos(t) * 3 + r * 0.4, Math.sin(t) * 3 + p.x, 611)), drop = p.r * 1.25 * Math.pow(r / 9, 1.25) * (1 + 0.3 * noise(Math.cos(t) * 2.5, Math.sin(t) * 2.5 + p.z, 612)); return r === 0 ? V(R, k % A) : [p.x + Math.cos(t) * d, p.y - 1 - drop, p.z + Math.sin(t) * d]; };
      for (let r = 0; r < R; r++) for (let k = 0; k < A; k++) { pos.push(...V(r, k), ...V(r + 1, k + 1), ...V(r + 1, k)); if (r) pos.push(...V(r, k), ...V(r, k + 1), ...V(r + 1, k + 1)); }
      for (let r = 0; r < 9; r++) for (let k = 0; k < A; k++) { low.push(...B(r, k), ...B(r, k + 1), ...B(r + 1, k)); if (r < 8) low.push(...B(r, k + 1), ...B(r + 1, k + 1), ...B(r + 1, k)); }
      for (const [v, l] of [[pos, tops], [low, under]] as const) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); l.push(planar(g)); }
    }
    const T = new THREE.Mesh(mergeGeometries(tops)!, top), U = new THREE.Mesh(mergeGeometries(under)!, rock); T.receiveShadow = true; U.castShadow = true; this.islands.add(T, U);
    void a.parts('models/nature/pine_b_lod1').then((parts) => { const spots: THREE.Matrix4[] = []; for (const p of platforms) if (p.kind === 'island') for (let k = 0; k < p.r * 0.42; k++) { const t = hash2(k, p.x, 620) * 6.283, d = p.r * (0.42 + 0.5 * hash2(k, p.z, 621)), x = p.x + Math.cos(t) * d, z = p.z + Math.sin(t) * d, s = 0.55 + 0.7 * hash2(k, p.x, 622); spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, islandTop(p, x, z) - 0.2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 5), new THREE.Vector3(s, s, s))); } for (const [n, g] of parts) { const m = new THREE.InstancedMesh(g, n === 'leaf' ? leaf : a.materials.bark, spots.length); spots.forEach((s, i) => m.setMatrixAt(i, s)); m.computeBoundingSphere(); this.islands.add(m); } });
    const discs = platforms.filter((p) => p.kind === 'disc'), d = new THREE.InstancedMesh(new THREE.CylinderGeometry(DISC_R, DISC_R * 0.72, 0.34, 14).translate(0, -0.17, 0), jade, discs.length), M = new THREE.Matrix4(); discs.forEach((p, i) => d.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z))); d.computeBoundingSphere(); d.castShadow = d.receiveShadow = true; this.islands.add(d);
    for (const t of towers) {
      const wood: THREE.BufferGeometry[] = [], stone: THREE.BufferGeometry[] = [], roof: THREE.BufferGeometry[] = [], H = (t.floors - 1) * t.rise;
      for (let f = 0; f < t.floors; f++) { stone.push(new THREE.CylinderGeometry(t.r, t.r + (f ? 0 : 1.2), f ? 0.5 : 3, 24).translate(t.x, t.y + f * t.rise - (f ? 0.25 : 1.5), t.z)); if (f) roof.push(new THREE.CylinderGeometry(t.r * 0.72, t.r + 1.1, 0.9, 24, 1, true).translate(t.x, t.y + f * t.rise - 0.9, t.z)); }
      for (let k = 0; k < 8; k++) { const q = (k / 8) * 6.283 + 0.2; wood.push(new THREE.CylinderGeometry(0.32, 0.38, H + 5, 10).translate(t.x + Math.cos(q) * (t.r - 1), t.y + (H + 5) / 2, t.z + Math.sin(q) * (t.r - 1))); }
      roof.push(new THREE.ConeGeometry(t.r + 2.4, 5.5, 24).translate(t.x, t.y + H + 7.4, t.z));
      for (const [l, n] of [[wood, 'woodDark'], [stone, 'stone'], [roof, 'roof']] as const) { const m = new THREE.Mesh(planar(mergeGeometries(l.map((g) => g.toNonIndexed()))!), n === 'roof' ? Object.assign(a.materials.roof.clone(), { side: THREE.DoubleSide }) : a.materials[n]); m.castShadow = m.receiveShadow = true; this.islands.add(m); }
    }
  }

  private buildBridges(a: Assets) {
    const deck: THREE.BufferGeometry[] = [], wood: THREE.BufferGeometry[] = []; void roadLines;
    for (const b of bridges) {
      const dx = b.bx - b.ax, dz = b.bz - b.az, L = Math.hypot(dx, dz), n = Math.ceil(L / 2), yaw = Math.atan2(dx, dz);
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, y = b.ay + (b.by - b.ay) * t + b.arch * 4 * t * (1 - t), s = ((b.by - b.ay) + b.arch * 4 * (1 - 2 * t)) / L, x = b.ax + dx * t, z = b.az + dz * t, len = (L / n) * Math.sqrt(1 + s * s) + 0.12; deck.push(box(b.half * 2, 0.5, len, 0, -0.22, 0).rotateX(-Math.atan(s)).rotateY(yaw).translate(x, y, z)); for (const e of [-1, 1]) { wood.push(box(0.16, 0.14, len, e * (b.half - 0.12), 1.02, 0).rotateX(-Math.atan(s)).rotateY(yaw).translate(x, y, z)); if (i % 2 === 0) wood.push(box(0.2, 1.1, 0.2, e * (b.half - 0.12), 0.5, 0).rotateY(yaw).translate(x, y, z)); } if (i % 6 === 3) { const g = groundHeight(x, z), h = y - g + 1; deck.push(box(b.half * 1.7, h, 1.3, 0, -h / 2 - 0.3, 0).rotateY(yaw).translate(x, y, z)); } }
    }
    const g = new THREE.Group(); for (const [l, m] of [[deck, a.materials.stone], [wood, a.materials.woodDark]] as const) if (l.length) { const k = new THREE.Mesh(planar(mergeGeometries(l.map((q) => q.toNonIndexed()))!), m); k.castShadow = k.receiveShadow = true; g.add(k); } return g;
  }

  update(x: number, y: number, z: number, time: number) {
    let n = 0;
    for (const e of this.cave) {
      const near = Math.hypot(Math.max(e.c.x0 - x, 0, x - e.c.x1), Math.max(e.c.z0 - z, 0, z - e.c.z1)) < 130; e.group.visible = near; if (!near) continue;
      const list = e.lights.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y, p.z - z) })).sort((a, b) => a.d - b.d); for (const { p, d } of list) { if (n >= this.lamps.length || d > 110) break; const l = this.lamps[n++]; l.position.copy(p); l.color.setHex(e.color); l.intensity = e.power * 9 * (0.92 + 0.08 * Math.sin(time * 3 + p.x)); l.distance = 95; }
    }
    for (; n < this.lamps.length; n++) this.lamps[n].intensity = 0;
  }
}
