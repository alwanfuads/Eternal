import { load, save } from './storage.ts';
export const isTouch = matchMedia('(pointer: coarse)').matches;
export type Tier = 'high' | 'medium' | 'low';
export interface Quality {
  tier: Tier; /** upper limit of the render scale */ pixelRatio: number; antialias: boolean; shadow: number; shadowRadius: number;
  /** terrain tiles split when closer than size × split */ split: number; /** view distance, m */ far: number; detailNormals: boolean; tiles: number;
  /** tree ranges: full model, simple model, billboard */ trees: [number, number, number]; density: number;
  /** radius of the meadow, tufts per 8 m cell */ grass: [number, number]; particles: number; anisotropy: number; /** minimap and map tiles kept */ mapTiles: number; minimapHz: number;
}
const PRESETS: Record<Tier, Omit<Quality, 'tier'>> = {
  high: { pixelRatio: 2, antialias: true, shadow: 2048, shadowRadius: 90, split: 2.1, far: 16000, detailNormals: true, tiles: 320, trees: [62, 210, 1050], density: 1, grass: [52, 64], particles: 900, anisotropy: 8, mapTiles: 120, minimapHz: 20 },
  medium: { pixelRatio: 1.5, antialias: true, shadow: 1024, shadowRadius: 60, split: 1.7, far: 13000, detailNormals: true, tiles: 256, trees: [34, 140, 750], density: 0.75, grass: [36, 42], particles: 450, anisotropy: 4, mapTiles: 80, minimapHz: 15 },
  low: { pixelRatio: 1, antialias: false, shadow: 0, shadowRadius: 0, split: 1.35, far: 10000, detailNormals: false, tiles: 200, trees: [0, 80, 480], density: 0.5, grass: [20, 22], particles: 150, anisotropy: 2, mapTiles: 48, minimapHz: 10 },
};
export function pickQuality(): Quality {
  const isTier = (v: unknown): v is Tier => typeof v === 'string' && Object.hasOwn(PRESETS, v), coarse = matchMedia('(pointer: coarse)').matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const tier = [new URLSearchParams(location.search).get('q'), load<string>('eternal.quality')].find(isTier) ?? (coarse ? (memory >= 6 ? 'medium' : 'low') : 'high');
  return { tier, ...PRESETS[tier] };
}
export function changeQuality(t: Tier) { save('eternal.quality', t); const u = new URL(location.href); if (!u.searchParams.has('q')) { location.reload(); return; } u.searchParams.delete('q'); location.replace(u); }

/** Lowers the render scale when frames take too long and raises it again slowly. */
export class AdaptiveResolution {
  scale: number; private max: number; private slow = 0; private fast = 0; private apply: (s: number) => void;
  constructor(max: number, apply: (s: number) => void) { this.max = Math.min(max, devicePixelRatio || 1); this.scale = this.max; this.apply = apply; }
  frame(ms: number) {
    if (ms > 250) return; if (ms > 29) { this.slow++; this.fast = 0; } else if (ms < 19) { this.fast++; this.slow = Math.max(0, this.slow - 1); }
    if (this.slow > 40 && this.scale > 0.6) { this.set(Math.max(0.6, this.scale * 0.87)); } else if (this.fast > 600 && this.scale < this.max) this.set(Math.min(this.max, this.scale * 1.1));
  }
  private set(s: number) { this.scale = s; this.slow = this.fast = 0; this.apply(s); }
}
