import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality.ts';
import type { ChunkManager } from '../managers/ChunkManager.ts';
import { PEAK, VX, VZ } from '../world/valley.ts';
import { THRONE, TREE, blocks, boats } from '../world/valleySites.ts';
import type { Assets } from './assets.ts';
import { Peak } from './peak.ts';

const rnd = (n: number) => { const v = Math.sin(n * 57.31 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** What moves and grows in Jade Spirit Valley beside its buildings: the crown over the city, boats, the quay, the garden on Qingyun Peak. */
export class Valley {
  private group = new THREE.Group(); private boats: { o: THREE.Object3D; b: (typeof boats)[number]; ph: number }[] = []; private ivy?: THREE.Object3D; private peak?: Peak; private asked = false; private raised = false;

  constructor(root: THREE.Object3D, private a: Assets, private q: Quality, private chunks: ChunkManager, private leaf: THREE.Material) { this.group.visible = false; root.add(this.group); }

  update(time: number, x: number, y: number, z: number) {
    const k = this.q.tier === 'low' ? 0.6 : 1, d = Math.max(0, Math.max(Math.abs(x - VX), Math.abs(z - VZ)) - 1024), up = Math.hypot(x - PEAK.x, z - PEAK.z); this.group.visible = d < 2600 * k;
    if (d < 1500 * k && !this.asked) { this.asked = true; this.build().catch((e) => { this.asked = false; console.warn('valley', e); }); }
    if (up < 1900 * k && !this.raised) { this.raised = true; const p = new Peak(this.group, this.a, this.q, this.chunks); p.build(this.leaf).then(() => { this.peak = p; }, (e) => { this.raised = false; console.warn('peak', e); }); }
    if (!this.group.visible) return; this.peak?.update(time, x, y, z);
    if (this.ivy) this.ivy.visible = Math.hypot(x - THRONE.x, z - THRONE.z) < 700 * k;
    for (const { o, b, ph } of this.boats) {
      o.visible = Math.hypot(x - (b.path?.x ?? b.x), z - (b.path?.z ?? b.z)) < 1100 * k; if (!o.visible) continue;
      if (b.path) { const p = b.path, t = time * p.w + ph, s = Math.sign(p.w); o.position.set(p.x + Math.cos(t) * p.rx, b.y, p.z + Math.sin(t) * p.rz); o.rotation.y = Math.atan2(-Math.sin(t) * p.rx * s, Math.cos(t) * p.rz * s); }
      o.position.y = b.y + Math.sin(time * 0.9 + ph) * 0.13; o.rotation.x = Math.sin(time * 0.7 + ph) * 0.018; o.rotation.z = Math.sin(time * 0.83 + ph * 2) * 0.028;
    }
  }

  private async build() {
    const { a, group, q } = this, [clumps, tips] = await Promise.all([a.parts('models/nature/bush'), fetch(`${import.meta.env.BASE_URL}assets/models/architecture/world_tree_tips.json`).then((r) => r.json() as Promise<[number, number, number][]>)]), clump = clumps.get('leaf')!;
    // overlapping clumps of leaves around every bough
    const per = q.tier === 'low' ? 3 : q.tier === 'medium' ? 6 : 10, m = new THREE.InstancedMesh(clump, this.leaf, tips.length * per), o = new THREE.Object3D(), c = new THREE.Color();
    tips.forEach((p, i) => { for (let k = 0; k < per; k++) {
      const id = k * tips.length + i, r = 16 * Math.cbrt(rnd(id)), t = rnd(id + 0.3) * 6.283, u = rnd(id + 0.6) * 2 - 1, s = Math.sqrt(1 - u * u);
      o.position.set(TREE.x + p[0] + Math.cos(t) * s * r, TREE.y + p[1] + u * r * 0.55 + 1, TREE.z + p[2] + Math.sin(t) * s * r); o.rotation.set(rnd(id + 0.1) - 0.5, rnd(id + 0.2) * 6.283, rnd(id + 0.4) - 0.5); o.scale.setScalar((6.5 + 4.5 * rnd(id + 0.8)) * (per < 4 ? 1.5 : per < 10 ? 1.25 : 1)); o.updateMatrix(); m.setMatrixAt(id, o.matrix); const v = 0.75 + 0.45 * rnd(id + 0.9); m.setColorAt(id, c.setRGB(0.8 * v, v, 0.76 * v));
    } });
    m.computeBoundingSphere(); m.receiveShadow = true; group.add(m);
    // foliage over the boughs of the throne hall and ivy on its trunks
    const hall: [number, number, number, number][] = [];
    for (const [d, n] of [[13, 34], [-4, 34]]) for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * 2 - 1; hall.push([d + (rnd(i + d) - 0.5) * 5, 24.5 - 5.5 * t * t + rnd(i) * 2.5, t * 14 + (rnd(i + 5) - 0.5) * 2, 1.7 + rnd(i + 2) * 1.5]); }
    for (let i = 0; i < 60; i++) { const s = i % 2 ? 1 : -1, t = rnd(i + 9); hall.push([4.5 - 17 * t, 19 + 5 * Math.sin(t * Math.PI) + rnd(i) * 2, s * (13.2 + rnd(i + 3) * 3), 1.6 + rnd(i + 4) * 1.6]); }
    for (let i = 0; i < 50; i++) { const s = i % 2 ? 1 : -1, u = rnd(i + 21); hall.push([-19 - u * 4, 19 + rnd(i + 6) * 8, s * (3 + 11 * rnd(i + 8)), 1.8 + 1.7 * u]); }
    const ivy = new THREE.InstancedMesh(clump, this.leaf, hall.length); hall.forEach(([dx, dy, dz, s], i) => { o.position.set(THRONE.x + dx, THRONE.y + dy, THRONE.z + dz); o.rotation.set(0, rnd(i) * 6.283, 0); o.scale.setScalar(s); o.updateMatrix(); ivy.setMatrixAt(i, o.matrix); }); ivy.computeBoundingSphere(); ivy.receiveShadow = ivy.castShadow = true; this.ivy = ivy; group.add(ivy);
    // stone edge of the quay
    const stone = blocks.map((b) => { const g = new THREE.BoxGeometry(b.w, b.h, b.d), uv = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(b.w, b.d), uv.getY(i) * (i > 7 && i < 16 ? Math.min(b.w, b.d) : b.h)); return g.translate(b.x - VX, b.y, b.z - VZ); }), quay = new THREE.Mesh(mergeGeometries(stone)!, a.materials.stone); quay.position.set(VX, 0, VZ); quay.castShadow = quay.receiveShadow = true; group.add(quay);
    const shapes = new Map<string, Map<string, THREE.BufferGeometry>>(); for (const n of new Set(boats.map((b) => b.model))) shapes.set(n, await a.parts(`models/architecture/${n}`));
    boats.forEach((b, i) => { const g = new THREE.Group(); for (const [n, geo] of shapes.get(b.model)!) { const s = new THREE.Mesh(geo, a.materials[n] ?? a.materials.wood); s.castShadow = s.receiveShadow = true; g.add(s); } g.position.set(b.x, b.y, b.z); g.rotation.order = 'YXZ'; g.rotation.y = b.yaw; group.add(g); this.boats.push({ o: g, b, ph: i * 1.7 }); });
    this.chunks.addSolids(boats.filter((b) => !b.path).map((b) => (b.model === 'ship' ? { x: b.x, z: b.z, r: 4, hz: 14, yaw: b.yaw, y0: -3, y1: 5 } : { x: b.x, z: b.z, r: 1.6, hz: b.model === 'rowboat' ? 2.2 : 4.4, yaw: b.yaw, y0: b.y - 1, y1: b.y + 1 })));
  }
}
