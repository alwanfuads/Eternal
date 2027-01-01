/** Exploration record. The server owns one per player; offline the client keeps its own. Same rules in both places. */
import { CHUNK, CHUNKS, WORLD_HALF, type Layer } from './constants.ts';
import { groundHeight, regionIndex } from './elevation.ts';
import { REGIONS } from './geography.ts';
import { LANDMARKS, landmarkById } from './landmarks.ts';

export interface Delta { cells: number[]; sighted: string[]; reached: string[] }
export type LandmarkState = 'unknown' | 'sighted' | 'reached';
export interface SavedDiscovery { v: 1; cells: string; sighted: string[]; reached: string[] }

const clampCell = (v: number) => Math.max(0, Math.min(CHUNKS - 1, Math.floor((v + WORLD_HALF) / CHUNK)));
export const cellIndex = (x: number, z: number) => clampCell(z) * CHUNKS + clampCell(x);

let totals: Uint32Array | undefined, owner: Uint8Array | undefined;
/** land cells of each region; 255 = open sea */
function census() {
  if (!totals) {
    totals = new Uint32Array(REGIONS.length); owner = new Uint8Array(CHUNKS * CHUNKS);
    for (let j = 0; j < CHUNKS; j++) for (let i = 0; i < CHUNKS; i++) { const x = (i + 0.5) * CHUNK - WORLD_HALF, z = (j + 0.5) * CHUNK - WORLD_HALF, r = groundHeight(x, z) > 0 ? regionIndex(x, z) : 255; owner[j * CHUNKS + i] = r; if (r < 255) totals[r]++; }
  }
  return { totals, owner: owner! };
}

export class Discovery {
  readonly cells = new Uint8Array((CHUNKS * CHUNKS) / 8);
  readonly sighted = new Set<string>();
  readonly reached = new Set<string>();

  has(cell: number) { return (this.cells[cell >> 3] & (1 << (cell & 7))) !== 0; }
  isRevealed(x: number, z: number) { return this.has(cellIndex(x, z)); }
  state(id: string): LandmarkState { return this.reached.has(id) ? 'reached' : this.sighted.has(id) ? 'sighted' : 'unknown'; }

  /** somebody stands at this point; returns what is new, or undefined */
  visit(x: number, y: number, z: number, layer: Layer): Delta | undefined {
    const d: Delta = { cells: [], sighted: [], reached: [] };
    if (layer !== 'underground') {
      // the higher the eye, the wider the view
      const r = 250 + Math.min(650, Math.max(0, y - groundHeight(x, z)) * 1.6), x0 = clampCell(x - r), x1 = clampCell(x + r), z0 = clampCell(z - r), z1 = clampCell(z + r);
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const c = j * CHUNKS + i; if (this.has(c)) continue;
        if (Math.hypot((i + 0.5) * CHUNK - WORLD_HALF - x, (j + 0.5) * CHUNK - WORLD_HALF - z) < r + CHUNK * 0.5) d.cells.push(c);
      }
    }
    for (const l of LANDMARKS) {
      if (this.reached.has(l.id)) continue;
      const q = Math.hypot(l.x - x, l.y - y, l.z - z);
      if (q < l.radius && (l.layer === layer || l.layer === 'surface')) d.reached.push(l.id);
      else if (!l.secret && layer !== 'underground' && l.layer !== 'underground' && q < l.sight && !this.sighted.has(l.id)) d.sighted.push(l.id);
    }
    if (!d.cells.length && !d.sighted.length && !d.reached.length) return undefined;
    this.apply(d); return d;
  }

  apply(d: Delta) {
    for (const c of d.cells) if (c >= 0 && c < CHUNKS * CHUNKS) this.cells[c >> 3] |= 1 << (c & 7);
    for (const id of d.sighted) if (landmarkById.has(id)) this.sighted.add(id);
    for (const id of d.reached) if (landmarkById.has(id)) { this.reached.add(id); this.sighted.add(id); }
  }

  /** share of the land seen in every region, 0..1 */
  progress(): number[] {
    const { totals, owner } = census(), n = new Array<number>(REGIONS.length).fill(0);
    for (let c = 0; c < owner.length; c++) if (owner[c] < 255 && this.has(c)) n[owner[c]]++;
    return n.map((v, i) => v / Math.max(1, totals[i]));
  }

  /** a region keeps its name hidden until the player has seen some of it */
  regionState(progress: number): 'undiscovered' | 'discovered' | 'explored' { return progress <= 0 ? 'undiscovered' : progress < 0.9 ? 'discovered' : 'explored'; }

  save(): SavedDiscovery { let s = ''; for (const b of this.cells) s += String.fromCharCode(b); return { v: 1, cells: btoa(s), sighted: [...this.sighted], reached: [...this.reached] }; }
  load(d: SavedDiscovery) {
    if (d?.v !== 1) return;
    const s = atob(d.cells); this.cells.fill(0); for (let i = 0; i < Math.min(s.length, this.cells.length); i++) this.cells[i] = s.charCodeAt(i);
    this.sighted.clear(); this.reached.clear(); this.apply({ cells: [], sighted: d.sighted, reached: d.reached });
  }
}
