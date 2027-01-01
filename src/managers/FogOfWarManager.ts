import type { EventBus } from '../core/events.ts';
import { CHUNKS, OPEN_WORLD, WORLD_HALF, WORLD_SIZE } from '../world/constants.ts';
import { hash2 } from '../world/noise.ts';
import type { MapDiscoveryManager } from './MapDiscoveryManager.ts';

/** Mist over the unexplored part of every map: one texel per chunk, drawn through the same transform as the terrain. */
export class FogOfWarManager {
  readonly canvas = document.createElement('canvas');
  version = 0;
  private cx: CanvasRenderingContext2D; private img: ImageData; private mapping: MapDiscoveryManager;
  /** developer switch */
  enabled = !OPEN_WORLD;

  constructor(bus: EventBus, mapping: MapDiscoveryManager) {
    this.mapping = mapping; this.canvas.width = this.canvas.height = CHUNKS; this.cx = this.canvas.getContext('2d')!; this.img = this.cx.createImageData(CHUNKS, CHUNKS);
    for (let i = 0; i < CHUNKS * CHUNKS; i++) { const n = 10 * hash2(i % CHUNKS, Math.floor(i / CHUNKS), 7); this.img.data.set([214 + n, 205 + n, 182 + n, 255], i * 4); }
    this.redraw(); bus.on('discovery', () => this.redraw());
  }

  /** revealed cells are clear, their neighbours half clear, so that the edge looks like drifting mist */
  private redraw() {
    const k = this.mapping.known, d = this.img.data;
    for (let j = 0; j < CHUNKS; j++) for (let i = 0; i < CHUNKS; i++) {
      const c = j * CHUNKS + i; let a = 250;
      if (k.has(c)) a = 0; else { let n = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const p = i + x, q = j + y; if (p >= 0 && q >= 0 && p < CHUNKS && q < CHUNKS && k.has(q * CHUNKS + p)) n++; } a -= Math.min(4, n) * 26; }
      d[c * 4 + 3] = a;
    }
    this.cx.putImageData(this.img, 0, 0); this.version++;
  }

  /** the context must already carry a MapView transform */
  draw(c: CanvasRenderingContext2D) { if (!this.enabled) return; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(this.canvas, -WORLD_HALF, -WORLD_HALF, WORLD_SIZE, WORLD_SIZE); }
}
