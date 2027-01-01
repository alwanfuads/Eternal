import { S, elevation, forestDensity, groundCover } from '../world/elevation.ts';
import { VX, VZ, farm } from '../world/valley.ts';
import { biomeAt, type Biome } from '../world/query.ts';

export type Surface = 'grass' | 'leaves' | 'sand' | 'snow' | 'ash' | 'gravel' | 'path' | 'soil';
const KINDS: Surface[] = ['grass', 'leaves', 'sand', 'snow', 'ash', 'gravel', 'path', 'soil'];
const cover = new Float64Array(8);

/** What the ground is made of: names for the HUD, density for the meadow. Same weights as the terrain shader. */
export class BiomeManager {
  at(x: number, y: number, z: number): Biome { return biomeAt(x, y, z); }
  /** how much meadow grows here and what it looks like; fills `out` with density, tint r, g, b */
  meadow(x: number, z: number, out: Float32Array) {
    const h = elevation(x, z), f = forestDensity(x, z, h, 0.2); groundCover(cover, x, z, h, 0.2, f); const w = S.w, wet = h < S.water + 0.3;
    out[0] = wet || S.roadD < 3.4 ? 0 : cover[0] + cover[1] * 0.45 + cover[7] * 0.3 + cover[2] * 0.02; out[0] *= 1 - 0.5 * S.pad;
    // rice stands thick and upright in the fields of the valley
    const rice = w[6] === 1 ? farm(1, x - VX, z - VZ) + farm(0, x - VX, z - VZ) : 0; if (rice > 0.3) { out[0] = 1; out[1] = 0.86; out[2] = 1.16; out[3] = 0.42; return out; }
    out[1] = 0.78 + 0.34 * w[2] + 0.3 * w[4]; out[2] = 0.92 - 0.08 * w[2]; out[3] = 0.6 + 0.28 * w[2] + 0.25 * w[3];
    return out;
  }
  surface(x: number, z: number): Surface { const h = elevation(x, z); groundCover(cover, x, z, h, 0.2, 0); let b = 0; for (let i = 1; i < 8; i++) if (cover[i] > cover[b]) b = i; return KINDS[b]; }
}
