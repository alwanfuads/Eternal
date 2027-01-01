import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/quality.ts';
import type { ChunkManager, Solid } from '../managers/ChunkManager.ts';
import { S, sampleWorld } from '../world/elevation.ts';
import { hash2 } from '../world/noise.ts';
import { LANDMARKS, landmarkById } from '../world/landmarks.ts';
import { walkHeight } from '../world/query.ts';
import { TREE, puts as VALLEY, lamps as VALLEY_LAMPS, blocks, type Put as Placed } from '../world/valleySites.ts';
import type { Assets } from './assets.ts';
import { coarse, ready as simplifier } from './coarse.ts';

/** model, offset east, offset south, turn, scale, lift above the ground */
type Put = [model: string, dx: number, dz: number, yaw?: number, scale?: number, lift?: number];
const PI = Math.PI;
/** half sizes of solid models: x, z, height; models that are not listed can be walked through */
const BODY: Record<string, [number, number, number]> = { house_a: [4.6, 3.6, 7], house_b: [4.5, 3.7, 9], med_a: [4, 3.4, 10], med_b: [3.4, 3, 7], med_c: [5.6, 4.2, 14], guild: [10, 7, 20], elven_hall: [11, 5.5, 14], elven_tower: [3.6, 3.6, 35], tower: [3, 3, 15], well: [1.2, 1.2, 1.2], fountain: [3.6, 3.6, 1.2], stall: [2.2, 1.1, 2.6], cargo: [2.4, 1, 1.8], qingyun_stele: [0.9, 0.5, 4.8], elven_cathedral: [30, 12, 38], qingyun_lantern: [0.5, 0.5, 2], barn: [4.6, 4.2, 7], wizard_tower: [7, 7, 120], wall: [3, 0.9, 6], fence: [1.5, 0.2, 1.4] };

const row = (m: string, n: number, x0: number, z0: number, dx: number, dz: number, yaw: number): Put[] => Array.from({ length: n }, (_, i): Put => [m, x0 + dx * i, z0 + dz * i, yaw]);
const gate = (yaw = 0): Put[] => [['portal', 0, 0, yaw]];
/** what stands at a landmark; the position of the landmark itself comes from the registry */
const SITES: Record<string, Put[]> = {
  ORIGIN_STELE_001: [['qingyun_stele', 0, -1, 0, 1.5], ['qingyun_lantern', -5, 3, 0], ['qingyun_lantern', 5, 3, 0], ['qingyun_lantern', -5, -5, 0], ['qingyun_lantern', 5, -5, 0]],
  QINGYUN_TOWN_001: [['gate', -46, -34, 2.3, 1.25], ['guild', 22, 42, PI, 1], ['house_b', -28, 34, PI * 0.8], ['house_a', -44, 8, PI / 2], ['house_a', 50, 12, -PI / 2], ['house_b', 46, -24, -2.1], ['house_a', 6, -46, 0], ['med_a', -12, 56, PI], ['pavilion', 0, 0, 0.4, 0.9], ['stall', -14, 18, 2.6], ['stall', -19, 10, 2.2], ['well', 18, -14], ['cargo', 24, -20, 1], ...row('lanternpost', 4, -34, -22, 12, 7, 0.5), ...row('lanternpost', 3, 20, 18, 10, 6, 2)],
  EASTERN_VALLEY_001: [['guild', -24, 22, 2.4], ['house_a', 20, 26, PI], ['house_b', -30, -14, PI / 2], ['stall', 12, 12, 3], ['well', -8, -12], ['tower', 30, -24, 0], ...row('lanternpost', 3, -12, 14, 12, 0, 0)],
  SWORD_MOUNTAIN_001: [], SWORD_TERRACE_001: gate(0.7),
  CLOUDSTEP_ISLE_001: [['qingyun_pavilion', 0, 0, 0.8, 1.4], ['qingyun_lantern', 10, 8], ['qingyun_lantern', -10, 8]],
  WHITE_CRANE_ISLE_001: [['pavilion', 0, 0, 1.2, 1.5], ['qingyun_table', 18, 10], ['qingyun_lantern', 14, -14], ['qingyun_lantern', -14, 14]],
  HEAVENS_GATE_001: [['gate', 0, 0, 0.7, 3], ['qingyun_pavilion', 46, 20, -1, 1.6], ['qingyun_pavilion', -46, -20, 2, 1.6], ['qingyun_lantern', 18, 18, 0, 1.6], ['qingyun_lantern', -18, -18, 0, 1.6], ['portal', 22, 34, 0.4]],
  STARLIT_GARDEN_001: [['elven_plaza', 0, 0, 0, 0.9, 0.1], ['elven_lamp', 14, 0, -1.5], ['elven_lamp', -14, 0, 1.5], ['qingyun_table', 0, 0, 0, 1.2, 0.7]],
  MOONROOT_ISLE_001: [['elven_ring', 0, 0, 0, 2, 4], ['elven_lamp', 12, 10], ['elven_lamp', -12, 10]], AURORA_ISLE_001: [['elven_tower', 0, 0, 0, 1], ['elven_lamp', 14, 0], ['elven_lamp', -14, 0], ['elven_lamp', 0, 14]],
  WORLD_TREE_001: [...Array.from({ length: 10 }, (_, i): Put => ['elven_lamp', Math.cos(i * 0.628) * 96, Math.sin(i * 0.628) * 96, -i * 0.628 - PI / 2, 1.5])],
  LUMINA_VILLAGE_001: [['elven_plaza', 0, 0, 0, 1, 0.15], ['elven_hall', -42, -14, PI / 2], ['elven_hall', 42, 12, -PI / 2], ['elven_hall', 8, -46, 0], ['elven_tower', -32, 34, 0.5], ['elven_tower', 38, -38, 1.1], ['elven_lamp', 15, 15, 3.9], ['elven_lamp', -15, 15, 2.4], ['elven_lamp', 15, -15, -0.8], ['elven_lamp', -15, -15, 0.8], ['fountain', 0, 0, 0, 0.9, 0.5]],
  MOON_MIRROR_LAKE_001: [['qingyun_pavilion', 0, 0, -2.2, 1.3], ['qingyun_lantern', 8, 4]], HEART_LAKE_001: [['qingyun_pavilion', 0, 0, 0, 1.5], ['qingyun_lantern', 9, 5], ['qingyun_lantern', -9, 5], ['qingyun_table', 14, -4]],
  TAOYUAN_VILLAGE_001: [['gate', -6, -52, 0, 1.1], ['house_a', -30, -20, 1.2], ['house_b', 32, -18, -1.2], ['house_a', -36, 16, 1.6], ['house_b', 34, 22, -1.8], ['pavilion', 4, 4, 0.5, 0.9], ['well', -12, 20], ['stall', 16, 24, 3.4], ...row('lanternpost', 4, -18, -30, 11, 2, 0)],
  STRAND_HARBOUR_001: [['house_b', -30, -26, 0.8], ['med_b', 24, -30, -0.4], ['med_c', -46, 8, PI / 2], ['cargo', 10, 10, 0.4], ['cargo', -8, 16, 2], ['stall', 20, 0, -1.4], ['lanternpost', 0, 22], ['lanternpost', 24, 20], ['tower', 44, 6]],
  FROSTGATE_001: [['gatehouse', 0, -36, 0, 1.1], ['med_a', -30, 0, PI / 2], ['med_b', 30, -4, -PI / 2], ['guild', 6, 38, PI], ['cargo', -12, -14, 0.5], ['lanternpost', 10, 16], ['lanternpost', -10, 16], ['tower', -38, -34]],
  FROZEN_PALACE_001: [['elven_cathedral', 0, -30, 0, 1.9, 1], ['elven_plaza', 0, 46, 0, 1.5, 0.2], ['elven_tower', -92, 0, 0, 1.7], ['elven_tower', 92, 0, 0, 1.7], ['elven_tower', -62, 64, 0, 1.25], ['elven_tower', 62, 64, 0, 1.25], ['elven_hall', -96, -62, PI / 2, 1.5], ['elven_hall', 96, -62, -PI / 2, 1.5], ...row('elven_lamp', 5, -20, 84, 10, 0, PI)],
  MOON_OASIS_001: [['med_b', -28, -18, 0.9], ['med_b', 28, -20, -0.9], ['barnless', 0, 0], ['stall', 0, 14, 3.1], ['stall', 8, 16, 3], ['stall', -8, 15, 3.3], ['well', 0, -8], ['cargo', 18, 12, 2], ['tower', -38, 24], ['lanternpost', 12, -4], ['lanternpost', -12, -4]],
  BURIED_GATE_001: [['gatehouse', 0, -20, 0.4, 1], ['qingyun_stele', 10, 8, 0.4, 1.3]], SANDSTONE_CROWN_001: [['tower', 0, 0, 0, 1.5], ['cargo', 10, 6], ['lanternpost', -8, 6]],
  CRYSTAL_MOUNTAIN_001: [['qingyun_stele', 0, 20, 0, 1.3]], PHOENIX_MOUNTAIN_001: [['elven_plaza', 0, 0, 0, 1, 0.15], ['fountain', 0, 0, 0, 1, 0.6], ['gate', 0, 30, 0, 1.5], ['qingyun_lantern', 16, 12, 0, 1.5], ['qingyun_lantern', -16, 12, 0, 1.5]],
  ASHEN_GATE_001: [['gatehouse', 44, -8, PI / 2, 1.3], ['tower', 46, 22], ['tower', 46, -36], ['med_c', -26, 24, 2.4], ['med_a', -30, -20, 1.2], ['guild', 6, 40, PI], ['cargo', 12, -10, 0.6], ['lanternpost', 20, 6], ['lanternpost', -8, 8], ['well', 0, -24]],
  MOUNT_ZHURONG_001: [['qingyun_stele', 0, 0, 0, 1.6]], ELDER_GROVE_001: [['elven_ring', 0, 0, 0, 1.3, 3.6], ['elven_lamp', 9, 9]], EMBER_LAKE_001: [['qingyun_stele', 0, 0, 1, 1.2]],
  ...Object.fromEntries(['QINGYUN', 'EAST', 'TREE', 'HEART', 'FROST', 'DESERT', 'FIRE'].map((n, i) => [`PORTAL_${n}_001`, gate(i * 0.8 + 0.4)])),
};
/** how far a site stays visible */
const RANGE: Record<string, number> = { FROZEN_PALACE_001: 3200, HEAVENS_GATE_001: 2200, AURORA_ISLE_001: 1700, LUMINA_VILLAGE_001: 1100 };
const FLOATING = new Set(['CLOUDSTEP_ISLE_001', 'WHITE_CRANE_ISLE_001', 'HEAVENS_GATE_001', 'STARLIT_GARDEN_001', 'MOONROOT_ISLE_001', 'AURORA_ISLE_001']);

interface Site { id: string; x: number; y: number; z: number; puts: Placed[]; range: number; /** reach of the buildings around the middle */ r: number; group?: THREE.Group; swap?: { m: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[]; state: 'far' | 'loading' | 'here' }
/** buildings of the valley that are seen from far away and load on their own */
const TALL: Record<string, number> = { world_tree: 2600, elven_cathedral: 2000, elven_stair: 1500, elven_throne: 1300, wizard_tower: 2200 };

/** Buildings and monuments. Each settlement is merged to one mesh per material the first time it comes into range. */
export class Sites {
  private sites: Site[] = []; private root: THREE.Object3D; private a: Assets; private q: Quality; private clock = 1; private pillars: { lod: THREE.InstancedMesh[][]; at: { m: THREE.Matrix4; x: number; y: number; z: number; kind: number }[] } | undefined; private lights: { p: THREE.Vector3; c: number; always: boolean; power: number }[] = []; private lamps: THREE.PointLight[] = [];

  constructor(root: THREE.Object3D, a: Assets, q: Quality, chunks: ChunkManager) {
    this.root = root; this.a = a; this.q = q;
    for (const [id, all] of Object.entries(SITES)) {
      const puts = all.filter((p) => p[0] !== 'barnless'), l = landmarkById.get(`LANDMARK_${id}`)!, solids: Solid[] = [];
      for (const [m, dx, dz, yaw = 0, s = 1, lift = 0] of puts) { const b = BODY[m], x = l.x + dx, z = l.z + dz, y = FLOATING.has(id) ? l.y : walkHeight(x, z); if (b) solids.push({ x, z, r: b[0] * s, hz: b[1] * s, yaw, y0: y + lift - 3, y1: y + lift + b[2] * s }); if (/lantern|lamp|portal/.test(m)) this.lights.push({ p: new THREE.Vector3(x, y + lift + 3.2 * s, z), c: m === 'portal' ? 0x58e0ff : 0xffb060, always: m === 'portal', power: 1 }); }
      chunks.addSolids(solids); this.sites.push({ id, x: l.x, y: l.y, z: l.z, puts: puts.map(([model, dx, dz, yaw = 0, scale = 1, lift = 0]) => ({ model, x: l.x + dx, z: l.z + dz, y: (FLOATING.has(id) ? l.y : walkHeight(l.x + dx, l.z + dz)) + lift, yaw, scale })), range: RANGE[id] ?? 850, r: 60, state: 'far' });
    }
    this.valley(chunks);
    const t = landmarkById.get('LANDMARK_WORLD_TREE_001')!, s = landmarkById.get('LANDMARK_SWORD_MOUNTAIN_001')!; chunks.addSolids([{ x: t.x, z: t.z, r: 20, y0: 250, y1: 420 }, { x: s.x, z: s.z, r: 72, hz: 34, yaw: 0.5, y0: s.y - 60, y1: s.y + 330 }]);
    this.pillars = { lod: [], at: this.karst(chunks) };
    for (let i = 0; i < (q.tier === 'low' ? 2 : 5); i++) { const l = new THREE.PointLight(0xffb060, 0, 26, 1.5); this.lamps.push(l); root.add(l); }
  }

  /** the buildings of Jade Spirit Valley, in squares of 128 m */
  private valley(chunks: ChunkManager) {
    const cells = new Map<string, Placed[]>(), solids: Solid[] = [];
    for (const p of VALLEY) {
      const b = BODY[p.model], s = p.scale, c = Math.cos(p.yaw), q = Math.sin(p.yaw);
      if (p.model === 'elven_cathedral') solids.push({ x: p.x, z: p.z - 4, r: 34, hz: 12, yaw: 0, y0: p.y - 3, y1: p.y + 30 }); else if (b) solids.push({ x: p.x, z: p.z, r: b[0] * s, hz: b[1] * s, yaw: p.yaw, y0: p.y - 3, y1: p.y + b[2] * s });
      // gates have a way through
      if (p.model === 'gatehouse') for (const e of [-1, 1]) solids.push({ x: p.x + c * 4.4 * e, z: p.z - q * 4.4 * e, r: 2.3, hz: 3, yaw: p.yaw, y0: p.y - 2, y1: p.y + 20 });
      const k = TALL[p.model] ? p.model : `${Math.floor(p.x / 128)},${Math.floor(p.z / 128)}`, l = cells.get(k); if (l) l.push(p); else cells.set(k, [p]);
    }
    solids.push({ x: TREE.x, z: TREE.z, r: 24, y0: TREE.y - 30, y1: TREE.y + 40 }); for (const b of blocks) solids.push({ x: b.x, z: b.z, r: b.w / 2, hz: b.d / 2, yaw: 0, y0: b.y - 5, y1: b.y + b.h / 2 - 1 }); chunks.addSolids(solids);
    for (const [k, puts] of cells) { const n = puts.length, x = puts.reduce((a, p) => a + p.x, 0) / n, z = puts.reduce((a, p) => a + p.z, 0) / n, far = TALL[k]; this.sites.push({ id: `valley ${k}`, x, y: puts[0].y, z, puts, range: far ?? 800, r: far ? 50 : Math.max(...puts.map((p) => Math.hypot(p.x - x, p.z - z))) + 8, state: 'far' }); }
    for (const l of VALLEY_LAMPS) this.lights.push({ p: new THREE.Vector3(l.x, l.y, l.z), c: l.color, always: !!l.always, power: Math.min(2, l.power / 20) });
  }

  /** karst pillars of the celestial realm, on a seeded grid, away from roads, water and settlements */
  private karst(chunks: ChunkManager) {
    const out: { m: THREE.Matrix4; x: number; y: number; z: number; kind: number }[] = [], solids: Solid[] = [];
    for (let j = -13; j <= 9; j++) for (let i = -14; i <= 13; i++) {
      if (hash2(i, j, 701) > 0.4) continue; const x = (i + hash2(i, j, 702)) * 210, z = (j + hash2(i, j, 703)) * 210, h = sampleWorld(x, z);
      if (S.w[0] < 0.97 || S.roadD < 75 || S.pad > 0.05 || S.riverD < 60 || S.lakeD < 60 || h > 470) continue; if (LANDMARKS.some((l) => Math.hypot(l.x - x, l.z - z) < 110)) continue;
      const k = 0.9 + 1.15 * hash2(i, j, 704), y = Math.min(h, walkHeight(x + 12, z), walkHeight(x - 12, z), walkHeight(x, z + 12), walkHeight(x, z - 12)) - 6; out.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i, j, 705) * 6.28), new THREE.Vector3(k, k * (0.9 + 0.5 * hash2(i, j, 706)), k)), x, y, z, kind: Math.floor(hash2(i, j, 707) * 3) }); solids.push({ x, z, r: 11.5 * k, y0: y, y1: y + 95 * k });
    }
    chunks.addSolids(solids); return out;
  }

  /** landmarks seen across the whole realm and the pillars */
  async build(leaf: THREE.Material) {
    const { root, a, q } = this, tree = landmarkById.get('LANDMARK_WORLD_TREE_001')!, sword = landmarkById.get('LANDMARK_SWORD_MOUNTAIN_001')!, K = 1.7;
    const [bark, clumps, tips, blades, pine] = await Promise.all([a.parts('models/architecture/world_tree'), a.parts('models/nature/bush'), fetch(`${import.meta.env.BASE_URL}assets/models/architecture/world_tree_tips.json`).then((r) => r.json() as Promise<[number, number, number][]>), Promise.all((q.tier === 'low' ? [2] : [1, 2]).map((l) => a.model(`models/karst/sword_lod${l}`))), a.parts('models/nature/pine_b_lod1')]);
    const t = new THREE.Mesh(bark.get('bark')!, a.materials.bark); t.position.set(tree.x, tree.y + 26 * K, tree.z); t.scale.setScalar(K); t.castShadow = t.receiveShadow = true; root.add(t);
    const per = q.tier === 'low' ? 4 : q.tier === 'medium' ? 8 : 13, crown = new THREE.InstancedMesh(clumps.get('leaf')!, leaf, tips.length * per), o = new THREE.Object3D(), c = new THREE.Color();
    tips.forEach((p, i) => { for (let k = 0; k < per; k++) { const r = 17 * Math.cbrt(hash2(i, k, 711)), w = hash2(i, k, 712) * 6.283, u = hash2(i, k, 713) * 2 - 1, s = Math.sqrt(1 - u * u), n = i * per + k; o.position.set(tree.x + (p[0] + Math.cos(w) * s * r) * K, tree.y + (26 + p[1] + u * r * 0.55) * K, tree.z + (p[2] + Math.sin(w) * s * r) * K); o.rotation.set(hash2(i, k, 714) - 0.5, w * 3, hash2(i, k, 715) - 0.5); o.scale.setScalar((8 + 6 * hash2(i, k, 716)) * (q.tier === 'high' ? 1 : 1.35)); o.updateMatrix(); crown.setMatrixAt(n, o.matrix); const v = 0.72 + 0.5 * hash2(i, k, 717); crown.setColorAt(n, c.setRGB(0.72 * v, 1.0 * v, 0.72 * v)); } });
    crown.computeBoundingSphere(); root.add(crown);
    const lod = new THREE.LOD(); blades.forEach((g, i) => { g.scene.traverse((m) => { if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true; }); lod.addLevel(g.scene, i ? 900 : 0); }); lod.position.set(sword.x, sword.y + 322, sword.z); lod.rotation.y = 0.5; lod.scale.setScalar(1.45); root.add(lod); lod.updateMatrixWorld(true);
    // pines rooted on the ledges of the sword
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), spots: THREE.Matrix4[] = [], off = root.position; for (let i = 0; i < 260 && spots.length < 90; i++) { ray.set(new THREE.Vector3(sword.x + (hash2(i, 1, 721) - 0.5) * 170 + off.x, sword.y + 460, sword.z + (hash2(i, 2, 721) - 0.5) * 170 + off.z), down); const h = ray.intersectObject(blades[0].scene, true)[0]; if (!h || h.normal!.y < 0.4 || h.point.y < sword.y + 25) continue; const s = 0.7 + 0.8 * hash2(i, 3, 721); spots.push(new THREE.Matrix4().compose(new THREE.Vector3(h.point.x - off.x, h.point.y - 0.5, h.point.z - off.z), new THREE.Quaternion().setFromAxisAngle(down, i), new THREE.Vector3(s, s, s))); }
    if (spots.length) for (const [n, g] of pine) { const m = new THREE.InstancedMesh(g, n === 'leaf' ? leaf : a.materials.bark, spots.length); spots.forEach((s, i) => m.setMatrixAt(i, s)); m.computeBoundingSphere(); root.add(m); }
    const P = this.pillars!; for (const l of q.tier === 'low' ? [2, 2] : [1, 2]) { const set: THREE.InstancedMesh[] = []; for (const n of 'abc') { const g = await a.model(`models/karst/pillar_${n}_lod${l}`); g.scene.updateMatrixWorld(true); let mesh: THREE.Mesh | undefined; g.scene.traverse((m) => { if (m instanceof THREE.Mesh) mesh = m; }); const im = new THREE.InstancedMesh(mesh!.geometry.clone().applyMatrix4(mesh!.matrixWorld), mesh!.material, P.at.length || 1); im.count = 0; im.frustumCulled = false; im.castShadow = l === 1; im.receiveShadow = true; root.add(im); set.push(im); } P.lod.push(set); }
    this.desert(); this.crown();
  }

  /** ribs and spine in Dragonbone Canyon */
  private desert() {
    const l = landmarkById.get('LANDMARK_DRAGONBONE_CANYON_001')!, g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 17; i++) { const k = Math.sin(((i + 1.5) / 19) * PI), x = l.x - 90 + i * 11, z = l.z + 7 * Math.sin(i * 0.35) + 2, y = walkHeight(x, z); for (const s of [-1, 1]) g.push(new THREE.TorusGeometry(15 * k, 0.75 * k + 0.15, 7, 16, 2.1).rotateZ(-0.25).rotateY(PI / 2).scale(1, 1.25, s).translate(x, y - 1, z)); g.push(new THREE.DodecahedronGeometry(1.7 * k + 0.4, 0).translate(x, y + 17.6 * k, z)); }
    const y = walkHeight(l.x + 104, l.z); g.push(new THREE.SphereGeometry(8, 14, 10).scale(1.5, 0.75, 0.8).translate(l.x + 104, y + 4, l.z), new THREE.ConeGeometry(1.2, 15, 8).rotateZ(-0.9).translate(l.x + 92, y + 13, l.z + 4), new THREE.ConeGeometry(1.2, 15, 8).rotateZ(-0.9).translate(l.x + 92, y + 13, l.z - 4));
    const m = new THREE.Mesh(mergeGeometries(g.map((q) => q.toNonIndexed()))!, new THREE.MeshStandardMaterial({ color: 0xe7dcc2, roughness: 0.75 })); m.castShadow = m.receiveShadow = true; this.root.add(m);
  }
  /** giant crystals of the Crystal Crown */
  private crown() {
    const l = landmarkById.get('LANDMARK_CRYSTAL_MOUNTAIN_001')!, g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 74; i++) { const t = i * 2.4, d = 24 + Math.sqrt(i) * 17, x = l.x + Math.cos(t) * d, z = l.z + Math.sin(t) * d, h = (10 + 46 * hash2(i, 1, 731)) * (1 - d / 300); g.push(new THREE.CylinderGeometry(0.2, h * 0.11, h, 6).translate(0, h * 0.42, 0).rotateZ((hash2(i, 2, 731) - 0.5) * 0.9).rotateX((hash2(i, 3, 731) - 0.5) * 0.9).translate(x, walkHeight(x, z) - 1, z)); }
    const m = new THREE.Mesh(mergeGeometries(g.map((q) => q.toNonIndexed()))!, new THREE.MeshStandardMaterial({ color: 0xa5d8f2, emissive: 0x2f7fb8, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.15, flatShading: true })); m.castShadow = true; this.root.add(m);
  }

  /** number of places close to the point whose buildings are still on their way */
  /** while the world is being entered only what is near is fetched, so that it has the line for itself */
  reach = 500;
  waiting(x: number, z: number, reach = 500) { return this.sites.filter((s) => s.state === 'loading' && Math.hypot(s.x - x, s.z - z) < reach).length; }

  private async load(s: Site) {
    s.state = 'loading'; const by = new Map<string, THREE.BufferGeometry[]>(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    try { await simplifier; for (const { model, x, y, z, yaw, scale: k, swap } of s.puts) { const parts = await this.a.parts(`models/architecture/${model}`); m.compose(new THREE.Vector3(x - s.x, y, z - s.z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(k, k, k)); for (const [src, g] of parts) { const n = swap?.[src] ?? src; for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a); (by.get(n) ?? by.set(n, []).get(n)!).push(g.applyMatrix4(m)); } } } catch (e) { console.warn('site', s.id, e); s.state = 'here'; return; }
    const group = new THREE.Group(); s.swap = []; group.position.set(s.x, 0, s.z); for (const [n, l] of by) { const g = mergeGeometries(l); if (!g) { console.warn('cannot merge', s.id, n); continue; } const mesh = new THREE.Mesh(g, this.a.materials[n === 'stained' ? 'glow_warm' : n] ?? this.a.materials.stone); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); const far = coarse(g); if (far) s.swap.push({ m: mesh, near: g, far }); }
    s.group = group; s.state = 'here'; this.root.add(group);
  }

  update(dt: number, x: number, y: number, z: number, night: number) {
    this.clock += dt; if (this.clock < 0.3) return; this.clock = 0; const k = this.q.tier === 'low' ? 0.6 : 1;
    for (const s of this.sites) { const d = Math.hypot(s.x - x, s.z - z); if (s.state === 'far' && d < Math.min(this.reach, s.range * k)) void this.load(s); else if (s.group) { s.group.visible = d < s.range * k * 1.15; const gap = Math.hypot(Math.max(0, d - s.r), Math.max(0, y - s.y - 40)); for (const w of s.swap!) w.m.geometry = gap > 70 * k ? w.far : w.near; if (d > s.range * 2 + 1500) { s.group.removeFromParent(); s.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); for (const w of s.swap!) { w.near.dispose(); w.far.dispose(); } s.group = undefined; s.state = 'far'; } } }
    const P = this.pillars!; if (P.lod.length) { for (const l of P.lod.flat()) l.count = 0; for (const p of P.at) { const d = Math.hypot(p.x - x, p.y - y, p.z - z); if (d > 4200 * k) continue; const im = P.lod[d < 420 * k ? 0 : 1][p.kind]; im.setMatrixAt(im.count++, p.m); } for (const l of P.lod.flat()) l.instanceMatrix.needsUpdate = true; }
    const near = this.lights.map((l) => ({ l, d: Math.hypot(l.p.x - x, l.p.y - y, l.p.z - z) })).filter((e) => e.d < 90).sort((a, b) => a.d - b.d); this.lamps.forEach((l, i) => { const e = near[i]; l.intensity = e ? (e.l.always ? 24 + 30 * night : 90 * night * e.l.power) * (1 - e.d / 90) : 0; if (e) { l.position.copy(e.l.p); l.color.setHex(e.l.c); } });
  }
}
