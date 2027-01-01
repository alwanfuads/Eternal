/**
 * Paints a piece of the atlas from the same elevation function that builds the 3D terrain.
 * `tools/bake.ts` uses it for the overview that ships with the game, `map.worker.ts` for close-up tiles.
 */
import { S, forestDensity, sampleWorld } from './elevation.ts';
import { clamp, fbm, noise, smoothstep } from './noise.ts';

type RGB = [number, number, number];
const PAPER: RGB = [233, 220, 190], INK: RGB = [38, 40, 42], GOLD: RGB = [176, 132, 58];
/** wash per region, in the order of REGIONS */
const WASH: RGB[] = [[158, 176, 138], [112, 148, 104], [202, 178, 150], [222, 230, 234], [224, 190, 124], [122, 92, 84], [150, 186, 142]];
const SEA_NEAR: RGB = [158, 186, 178], SEA_FAR: RGB = [104, 142, 146], RIVER: RGB = [108, 150, 156], LAVA: RGB = [206, 74, 30], ICE: RGB = [196, 218, 228];

/** (x0, z0) is the north-west corner in world metres, `mpp` metres per pixel; row 0 is the northern edge */
export function paintAtlas(x0: number, z0: number, mpp: number, size: number, out = new Uint8ClampedArray(size * size * 4)): Uint8ClampedArray {
  const n = size + 2, H = new Float32Array(n * n), W = new Float32Array(n * n), R = new Uint8Array(n * n), F = new Uint8Array(n * n), T = new Float32Array(n * n), D = new Float32Array(n * n), C = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i - 0.5) * mpp, z = z0 + (j - 0.5) * mpp, k = j * n + i, h = sampleWorld(x, z);
    H[k] = h; W[k] = h < S.water ? S.water - h : h < 0 ? -h : -1; R[k] = S.region; F[k] = S.fluid === 'lava' ? 2 : S.fluid === 'ice' ? 1 : 0; D[k] = S.roadD;
    let r = 0, g = 0, b = 0; for (let q = 0; q < WASH.length; q++) { const w = S.w[q]; if (w) { r += WASH[q][0] * w; g += WASH[q][1] * w; b += WASH[q][2] * w; } }
    C[k * 3] = r; C[k * 3 + 1] = g; C[k * 3 + 2] = b;
    T[k] = W[k] < 0 ? forestDensity(x, z, h, 0.3) : 0;
  }
  const u = Math.max(mpp, 1.2);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = (j + 1) * n + i + 1, o = (j * size + i) * 4, x = x0 + (i + 0.5) * mpp, z = z0 + (j + 0.5) * mpp;
    const gx = (H[k + 1] - H[k - 1]) / (2 * mpp), gz = (H[k + n] - H[k - n]) / (2 * mpp), slope = Math.hypot(gx, gz), grain = noise(x / (u * 2.1), z / (u * 2.1), 201) * 0.5 + fbm(x / (u * 60), z / (u * 60), 203, 2);
    let r = PAPER[0], g = PAPER[1], b = PAPER[2];
    const mix = (c: RGB | number[], t: number) => { r += (c[0] - r) * t; g += (c[1] - g) * t; b += (c[2] - b) * t; };
    if (W[k] >= 0) {
      const d = W[k], f = F[k];
      if (H[k] < 0 && f === 0) {
        mix(SEA_NEAR, 0.72); mix(SEA_FAR, 0.85 * smoothstep(4, 60, d));
        // ink waves of the open sea
        const wave = Math.sin((z + 14 * u * noise(x / (u * 46), z / (u * 46), 205)) / (u * 2.6)) * noise(x / (u * 18), z / (u * 9), 206); if (wave > 0.32) mix(INK, 0.09);
      } else mix(f === 2 ? LAVA : f === 1 ? ICE : RIVER, f === 2 ? 0.92 : 0.82);
    } else {
      mix([C[k * 3], C[k * 3 + 1], C[k * 3 + 2]], 0.62 + 0.1 * grain);
      // light from the north-west; shade is laid on as ink
      const nl = (-gx * -0.62 + -gz * -0.62 + 0.9) / Math.sqrt(1 + slope * slope) / 1.26, e = Math.min(1, slope * (0.9 + mpp * 0.05)), dark = clamp(0.72 - nl, 0, 1);
      mix([250, 244, 224], clamp(nl - 0.74, 0, 1) * 1.1 * e);
      mix(INK, clamp(dark * 1.05, 0, 0.78));
      // brush strokes that run down the slope
      if (slope > 0.22) { const ux = gx / slope, uz = gz / slope, al = x * ux + z * uz, ac = x * -uz + z * ux, s = noise(ac / (u * 1.7), al / (u * 7), 207) + 0.5 * noise(ac / (u * 3.4), al / (u * 15), 208); if (s > 0.16) mix(INK, clamp((s - 0.16) * 1.5, 0, 0.55) * smoothstep(0.22, 0.95, slope)); }
      // crests get a thin ink line, hollows a little mist
      const lap = (H[k + 1] + H[k - 1] + H[k + n] + H[k - n] - 4 * H[k]) / mpp; if (lap < -0.16) mix(INK, clamp((-lap - 0.16) * 1.1, 0, 0.42)); else if (lap > 0.06) mix(PAPER, clamp(lap * 1.1, 0, 0.35));
      // contour every 100 m (every 20 m close up)
      const st = mpp < 3 ? 20 : 100, c = Math.abs(H[k] / st - Math.round(H[k] / st)) * st; if (c < slope * mpp * 0.5 && slope > 0.05) mix([92, 74, 46], 0.2);
      if (T[k] > 0.25) { const t = noise(x / (u * 1.9), z / (u * 1.9), 209); if (t > 0.5 - T[k] * 0.38) mix(R[k] === 2 ? [188, 96, 108] : [36, 58, 42], 0.16 + 0.3 * T[k]); }
      const rw = Math.max(3.4, mpp * 0.62); if (D[k] < rw) mix([112, 70, 36], (Math.floor((x + z) / (u * 5)) & 1 || mpp < 3 ? 0.72 : 0.35)); else if (D[k] < rw + mpp * 0.9) mix(PAPER, 0.4);
      if (R[k] !== R[k + 1] || R[k] !== R[k + n]) { if ((i + j) % 8 < 5) mix(GOLD, 0.75); }
    }
    // shores
    const wet = W[k] >= 0; if (wet !== W[k + 1] >= 0 || wet !== W[k + n] >= 0 || wet !== W[k - 1] >= 0 || wet !== W[k - n] >= 0) mix(INK, wet ? 0.42 : 0.3);
    const p = 1 + grain * 0.035; out[o] = r * p; out[o + 1] = g * p; out[o + 2] = b * p; out[o + 3] = 255;
  }
  return out;
}
