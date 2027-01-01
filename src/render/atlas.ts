import type { FogOfWarManager } from '../managers/FogOfWarManager.ts';
import { C, caveSpaceOf, caves } from '../world/caves.ts';
import { WORLD_HALF, WORLD_SIZE, type Layer } from '../world/constants.ts';
import type { MapView } from '../world/coords.ts';
import { unpackNav, type NavGrid } from '../world/navgrid.ts';
import { platforms } from '../world/platforms.ts';
import { BASE } from './assets.ts';

const SIZE = 256;
/** pictures of the atlas and of close-up tiles; both maps draw through this class and a MapView */
export class Atlas {
  overview?: ImageBitmap; private tiles = new Map<string, { bitmap?: ImageBitmap; used: number }>(); private queue: string[] = []; private busy = false; private worker?: Worker; private limit: number; private fog: FogOfWarManager; private tick = 0; private cavePics = new Map<string, HTMLCanvasElement>();
  /** grows whenever there is something new to draw */ version = 0;
  private nav?: Promise<NavGrid>;
  constructor(limit: number, fog: FogOfWarManager) { this.limit = limit; this.fog = fog; }
  async load() { const r = await fetch(`${BASE}/map/atlas.webp`); if (!r.ok) throw new Error(`atlas: HTTP ${r.status}`); this.overview = await createImageBitmap(await r.blob()); this.version++; }
  /** coarse heights of the world, for the 3D map and the shore */
  heights(): Promise<NavGrid> { return (this.nav ??= fetch(`${BASE}/map/nav.bin`).then(async (r) => { if (!r.ok || !r.body) throw new Error(`nav data: HTTP ${r.status}`); return unpackNav(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); })); }

  /** terrain and mist; the caller draws markers on top */
  draw(c: CanvasRenderingContext2D, v: MapView, dpr: number, layer: Layer, detail = true) {
    v.apply(c, dpr); c.imageSmoothingEnabled = true; if (this.overview) c.drawImage(this.overview, -WORLD_HALF, -WORLD_HALF, WORLD_SIZE, WORLD_SIZE);
    // tiles of the next finer level, only where there is no mist
    const need = v.mpp / dpr; if (detail && need < 5.6) {
      const mpp = need < 1.4 ? 1 : need < 2.8 ? 2 : 4, T = mpp * SIZE, R = (Math.hypot(v.w, v.h) * v.mpp) / 2, x0 = Math.floor((v.x - R) / T), x1 = Math.floor((v.x + R) / T), z0 = Math.floor((v.z - R) / T), z1 = Math.floor((v.z + R) / T); this.tick++; const want: [number, string][] = [];
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const s = v.toScreen((i + 0.5) * T, (j + 0.5) * T), pad = (T / v.mpp) * 0.75; if (s.x < -pad || s.y < -pad || s.x > v.w + pad || s.y > v.h + pad || Math.abs((i + 0.5) * T) > WORLD_HALF || Math.abs((j + 0.5) * T) > WORLD_HALF) continue; const key = `${mpp}:${i}:${j}`, t = this.tiles.get(key); if (t?.bitmap) { t.used = this.tick; c.drawImage(t.bitmap, i * T, j * T, T * 1.002, T * 1.002); } else want.push([Math.hypot(s.x - v.w / 2, s.y - v.h / 2), key]); }
      this.queue = want.sort((a, b) => a[0] - b[0]).map((w) => w[1]); this.next();
    }
    this.fog.draw(c);
    if (layer === 'underground') this.caves(c); else this.islands(c, layer === 'sky');
  }
  private next() {
    if (this.busy) return; const key = this.queue.shift(); if (!key) return; if (this.tiles.has(key)) { this.next(); return; }
    if (!this.worker) { this.worker = new Worker(new URL('../workers/map.worker.ts', import.meta.url), { type: 'module' }); this.worker.onmessage = (e: MessageEvent<{ key: string; bitmap: ImageBitmap }>) => { this.busy = false; this.tiles.set(e.data.key, { bitmap: e.data.bitmap, used: this.tick }); this.version++; this.trim(); this.next(); }; this.worker.onerror = (e) => { console.warn('map tiles', e.message); this.busy = true; }; }
    const [mpp, i, j] = key.split(':').map(Number); this.busy = true; this.worker.postMessage({ key, x: i * mpp * SIZE, z: j * mpp * SIZE, mpp, size: SIZE });
  }
  private trim() { if (this.tiles.size <= this.limit) return; const old = [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - this.limit); for (const [k, t] of old) { t.bitmap?.close(); this.tiles.delete(k); } }

  private islands(c: CanvasRenderingContext2D, strong: boolean) {
    if (strong) { c.fillStyle = 'rgba(236,228,206,.62)'; c.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_SIZE, WORLD_SIZE); }
    for (const p of platforms) { if (this.fog.enabled && !this.seen(p.x, p.z)) continue; if (p.kind === 'disc' && !strong && p.owner !== 'star') continue; c.beginPath(); c.arc(p.x, p.z, p.r, 0, 6.3); c.fillStyle = p.kind === 'island' ? (strong ? 'rgba(122,150,104,.95)' : 'rgba(122,150,104,.5)') : 'rgba(70,150,125,.8)'; c.fill(); if (p.kind === 'island') { c.strokeStyle = 'rgba(40,42,40,.7)'; c.lineWidth = 3; c.stroke(); } }
  }
  seen: (x: number, z: number) => boolean = () => true;
  /** ink plan of each cave, sampled from the same function that carries the player */
  private caves(c: CanvasRenderingContext2D) {
    c.fillStyle = 'rgba(30,28,30,.72)'; c.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_SIZE, WORLD_SIZE);
    for (const k of caves) { if (this.fog.enabled && !this.seen(k.nodes[0].x, k.nodes[0].z)) continue; let p = this.cavePics.get(k.def.id); const w = Math.ceil(k.x1 - k.x0) + 4, h = Math.ceil(k.z1 - k.z0) + 4; if (!p) { p = document.createElement('canvas'); p.width = w; p.height = h; const x = p.getContext('2d')!, im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (caveSpaceOf(k, k.x0 - 2 + i, k.z0 - 2 + j)) { const e = C.inside < 1.6, n = e ? 0.3 : 0.72 + 0.28 * Math.min(1, C.inside / 20); im.data.set([222 * n, 204 * n, 168 * n, 255], (j * w + i) * 4); } x.putImageData(im, 0, 0); this.cavePics.set(k.def.id, p); } c.drawImage(p, k.x0 - 2, k.z0 - 2); }
  }
}
