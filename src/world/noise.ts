/** Deterministic noise: the same numbers in the browser, in workers and on the server. */
export function hash2(x: number, z: number, seed = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const GX = new Float64Array(64), GZ = new Float64Array(64);
// built from algebraic operations only: Math.sin may differ in the last bit between engines
for (let i = 0; i < 64; i++) { const t = ((i % 16) + 0.5) / 16, c = (1 - t * t) / (1 + t * t), s = (2 * t) / (1 + t * t), q = i >> 4; GX[i] = q === 0 ? c : q === 1 ? -s : q === 2 ? -c : s; GZ[i] = q === 0 ? s : q === 1 ? c : q === 2 ? -s : -c; }

const grad = (ix: number, iz: number, seed: number) => {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) & 63;
};

/** gradient noise, about -1..1 */
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = grad(ix, iz, seed), b = grad(ix + 1, iz, seed), c = grad(ix, iz + 1, seed), d = grad(ix + 1, iz + 1, seed);
  const n00 = GX[a] * fx + GZ[a] * fz, n10 = GX[b] * (fx - 1) + GZ[b] * fz, n01 = GX[c] * fx + GZ[c] * (fz - 1), n11 = GX[d] * (fx - 1) + GZ[d] * (fz - 1);
  const t = n00 + (n10 - n00) * u;
  return (t + (n01 + (n11 - n01) * u - t) * v) * 1.5;
}

export function fbm(x: number, z: number, seed: number, octaves: number): number {
  let a = 0.5, s = 0;
  for (let i = 0; i < octaves; i++) { s += noise(x, z, seed + i) * a; const t = x * 1.62 - z * 1.18; z = x * 1.18 + z * 1.62; x = t; a *= 0.5; }
  return s;
}

/** sharp crests, rounded valley floors, 0..1 */
export function ridged(x: number, z: number, seed: number, octaves: number): number {
  let a = 0.55, s = 0, w = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise(x, z, seed + i)); n *= n; n *= w;
    w = Math.min(1, n * 1.9); s += n * a;
    const t = x * 1.62 - z * 1.18; z = x * 1.18 + z * 1.62; x = t; a *= 0.48;
  }
  return s;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
