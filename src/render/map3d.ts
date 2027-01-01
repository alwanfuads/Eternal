import * as THREE from 'three';
import { WORLD_HALF, WORLD_SIZE } from '../world/constants.ts';
import { NAV_CELL, NAV_N, type NavGrid } from '../world/navgrid.ts';
import { platforms } from '../world/platforms.ts';
import type { Atlas } from './atlas.ts';
import type { FogOfWarManager } from '../managers/FogOfWarManager.ts';

/** heights on the 3D map are drawn taller than they are; the map says so */
export const TALLER = 1.8;
const RAD = Math.PI / 180;

/** Relief model of the whole world, built from the heights of the navigation grid and the painted atlas. Drawn by the renderer of the game while the map is open. */
export class Map3D {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(42, 1, 20, 60000); /** point looked at */ x = 0; z = 0; dist = 9000; /** heading at the top */ up = 0; /** 90 = straight down */ tilt = 42;
  private grid?: NavGrid; private canvas = document.createElement('canvas'); private tex: THREE.CanvasTexture; private fog: FogOfWarManager; private atlas: Atlas; private seen = ''; private sky = new THREE.Group(); private v = new THREE.Vector3(); w = 1; h = 1;
  constructor(atlas: Atlas, fog: FogOfWarManager) { this.atlas = atlas; this.fog = fog; this.canvas.width = this.canvas.height = 2048; this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4; this.scene.background = new THREE.Color(0xcfc6ae); }

  async build(n: number) {
    if (this.grid) return; this.grid = await this.atlas.heights(); const N = n + 1, pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), idx = new Uint32Array(n * n * 6); let k = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i / n) * WORLD_SIZE - WORLD_HALF, z = (j / n) * WORLD_SIZE - WORLD_HALF, q = j * N + i; pos.set([x, this.height(x, z) * TALLER, z], q * 3); uv.set([i / n, 1 - j / n], q * 2); if (i < n && j < n) { idx.set([q, q + N, q + 1, q + 1, q + N, q + N + 1], k); k += 6; } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })), this.sky);
    const wall: number[] = [], e = WORLD_HALF; for (const [x0, z0, x1, z1] of [[-e, e, e, e], [e, e, e, -e], [e, -e, -e, -e], [-e, -e, -e, e]]) wall.push(x0, 0, z0, x0, -700, z0, x1, 0, z1, x1, 0, z1, x0, -700, z0, x1, -700, z1); const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3)); this.scene.add(new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0x4b3a29, side: THREE.DoubleSide, toneMapped: false })));
    const top = new THREE.MeshBasicMaterial({ color: 0x7f9a6c, toneMapped: false }), low = new THREE.MeshBasicMaterial({ color: 0x6f6a5c, toneMapped: false }); for (const p of platforms) if (p.kind === 'island') { const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.9, 10, 20), top), c = new THREE.Mesh(new THREE.ConeGeometry(p.r * 0.9, p.r * 1.3, 14).rotateX(Math.PI).translate(0, -p.r * 0.66 - 4, 0), low), o = new THREE.Group(); o.add(m, c); o.position.set(p.x, p.y * TALLER, p.z); this.sky.add(o); }
  }
  get ready() { return !!this.grid; }
  /** from the baked grid: good to a few metres, used only to draw */
  height(x: number, z: number) { const g = this.grid!.h, u = Math.max(0, Math.min(NAV_N - 1.001, (x + WORLD_HALF) / NAV_CELL - 0.5)), v = Math.max(0, Math.min(NAV_N - 1.001, (z + WORLD_HALF) / NAV_CELL - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = j * NAV_N + i; return Math.max(0, (g[q] * (1 - a) + g[q + 1] * a) * (1 - b) + (g[q + NAV_N] * (1 - a) + g[q + NAV_N + 1] * a) * b); }

  update(w: number, h: number, seen: (x: number, z: number) => boolean) {
    const s = `${this.fog.version}${this.fog.enabled}${!!this.atlas.overview}`; if (s !== this.seen) { this.seen = s; const c = this.canvas.getContext('2d')!; if (this.atlas.overview) c.drawImage(this.atlas.overview, 0, 0, 2048, 2048); c.setTransform(2048 / WORLD_SIZE, 0, 0, 2048 / WORLD_SIZE, 1024, 1024); this.fog.draw(c); c.setTransform(1, 0, 0, 1, 0, 0); this.tex.needsUpdate = true; for (const o of this.sky.children) o.visible = !this.fog.enabled || seen(o.position.x, o.position.z); }
    this.w = w; this.h = h; this.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.x)); this.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.z)); this.dist = Math.max(900, Math.min(24000, this.dist)); this.tilt = Math.max(14, Math.min(89, this.tilt));
    const a = this.up * RAD, t = this.tilt * RAD, y = this.ready ? this.height(this.x, this.z) * TALLER : 0, c = this.camera; c.position.set(this.x - Math.sin(a) * Math.cos(t) * this.dist, y + Math.sin(t) * this.dist, this.z + Math.cos(a) * Math.cos(t) * this.dist); if (this.ready) c.position.y = Math.max(c.position.y, this.height(c.position.x, c.position.z) * TALLER + 120);
    c.up.set(Math.sin(a), 0.001 + Math.cos(t), -Math.cos(a)); if (this.tilt < 80) c.up.set(0, 1, 0); c.aspect = w / h; c.near = Math.max(20, this.dist * 0.04); c.updateProjectionMatrix(); c.lookAt(this.x, y, this.z); c.updateMatrixWorld();
  }
  project(x: number, y: number, z: number) { const v = this.v.set(x, y * TALLER, z).project(this.camera); return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, ok: v.z < 1 && v.z > -1 }; }
  /** first point of the relief under a pixel */
  pick(px: number, py: number): { x: number; z: number } | undefined {
    if (!this.ready) return undefined; const o = this.camera.position, d = this.v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.camera).sub(o).normalize(); let t = 0, last = 0;
    while (t < 60000) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, inside = Math.abs(x) < WORLD_HALF && Math.abs(z) < WORLD_HALF, gap = inside ? y - this.height(x, z) * TALLER : 200; if (gap < 0) { let a = last, b = t; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (o.y + d.y * m < this.height(o.x + d.x * m, o.z + d.z * m) * TALLER) b = m; else a = m; } return { x: o.x + d.x * b, z: o.z + d.z * b }; } last = t; t += Math.max(12, Math.min(200, gap * 0.35)); if (y < -800) return undefined; }
    return undefined;
  }
}
