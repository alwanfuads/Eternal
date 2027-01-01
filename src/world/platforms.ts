/** Everything that can be stood on above the terrain: floating islands, jade discs, tower floors, bridge decks. */
import { bridgeDeck, bridges, groundHeight } from './elevation.ts';
import { SKY_BRIDGES, SKY_ISLANDS, TOWERS } from './geography.ts';
import { noise } from './noise.ts';
import { valleyDecks, type ValleyDeck } from './valleySites.ts';

export type PlatformKind = 'island' | 'disc' | 'floor';
/** round platform; `y` is its walkable top */
export interface Platform { kind: PlatformKind; owner: string; x: number; z: number; r: number; y: number }

/** jump from disc to disc */
const RISE = 1.25, REACH = 5.2;
export const DISC_R = 1.9;
export const platforms: Platform[] = [];
/** centre lines of disc chains, bottom to top: routes for walkers */
export const stairways: { from: string; to: string; path: { x: number; y: number; z: number }[] }[] = [];

/** surface of an island is gently uneven, flat enough to build on */
export const islandTop = (p: Platform, x: number, z: number) => { const d = Math.hypot(x - p.x, z - p.z) / p.r; return p.y + (p.kind === 'island' ? 1.6 * noise(x / 26, z / 26, 301) * Math.min(1, d * 2) * (1 - d) : 0); };

for (const i of SKY_ISLANDS) platforms.push({ kind: 'island', owner: i.id, x: i.x, z: i.z, r: i.r, y: i.y });
const disc = (owner: string, x: number, y: number, z: number) => { platforms.push({ kind: 'disc', owner, x, z, y, r: DISC_R }); return { x, y, z }; };

for (const i of SKY_ISLANDS) {
  if (i.steps == null) continue;
  // helix outside the island, from the ground to the rim
  const R = i.r + 16, da = REACH / R, path: { x: number; y: number; z: number }[] = [];
  let a = (i.steps * Math.PI) / 180, y = i.y;
  for (let k = 0; k < 3; k++) { const r = i.r + 2 + k * 4.6; path.push(disc(i.id, i.x + Math.cos(a) * r, y - 0.3 - k * 0.6, i.z + Math.sin(a) * r)); }
  y -= 1.5;
  for (let k = 0; k < 900; k++) { a += da; y -= RISE; const x = i.x + Math.cos(a) * R, z = i.z + Math.sin(a) * R; if (y < groundHeight(x, z) + 0.5) break; path.push(disc(i.id, x, y, z)); }
  stairways.push({ from: 'ground', to: i.id, path: path.reverse() });
}
for (const [from, to] of SKY_BRIDGES) {
  const a = SKY_ISLANDS.find((i) => i.id === from)!, b = SKY_ISLANDS.find((i) => i.id === to)!, d = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
  const gap = d - a.r - b.r - 4, rise = b.y - a.y, n = Math.ceil(Math.max(gap / REACH, rise / RISE)), path: { x: number; y: number; z: number }[] = [];
  // swing sideways when the climb needs more discs than the gap has room for
  const spare = Math.sqrt(Math.max(0, (n * REACH) ** 2 - gap * gap)) / 2.1;
  for (let k = 0; k <= n; k++) { const t = k / n, s = a.r + 2 + gap * t, off = Math.sin(t * Math.PI) * spare; path.push(disc(from, a.x + ux * s - uz * off, a.y + rise * t + 0.1, a.z + uz * s + ux * off)); }
  stairways.push({ from, to, path });
}
export const towers = TOWERS.map((t) => {
  const y0 = groundHeight(t.x, t.z) + 0.4, path: { x: number; y: number; z: number }[] = [];
  for (let f = 0; f < t.floors; f++) platforms.push({ kind: 'floor', owner: t.id, x: t.x, z: t.z, r: t.r, y: y0 + f * t.rise });
  const n = Math.round(((t.floors - 1) * t.rise) / 1), R = t.r + 1.7;
  for (let k = 0; k <= n; k++) { const a = k * (2.5 / R) + 2.2; path.push(disc(t.id, t.x + Math.cos(a) * R, y0 + 0.1 + (k * (t.floors - 1) * t.rise) / n, t.z + Math.sin(a) * R)); }
  stairways.push({ from: 'ground', to: t.id, path });
  return { ...t, y: y0 };
});

// spatial index
const SIZE = 64, index = new Map<number, Platform[]>();
const key = (ix: number, iz: number) => (iz + 512) * 1024 + ix + 512;
for (const p of platforms) for (let iz = Math.floor((p.z - p.r) / SIZE); iz <= Math.floor((p.z + p.r) / SIZE); iz++) for (let ix = Math.floor((p.x - p.r) / SIZE); ix <= Math.floor((p.x + p.r) / SIZE); ix++) { const k = key(ix, iz), l = index.get(k); if (l) l.push(p); else index.set(k, [p]); }

const deckIndex = new Map<number, ValleyDeck[]>();
for (const p of valleyDecks) for (let iz = Math.floor((p.z - p.r) / SIZE); iz <= Math.floor((p.z + p.r) / SIZE); iz++) for (let ix = Math.floor((p.x - p.r) / SIZE); ix <= Math.floor((p.x + p.r) / SIZE); ix++) { const k = key(ix, iz), l = deckIndex.get(k); if (l) l.push(p); else deckIndex.set(k, [p]); }

/** calls `visit` with every walkable height above the terrain at the point */
export function eachPlatform(x: number, z: number, visit: (y: number, owner: string, kind: PlatformKind | 'bridge') => void): void {
  const k = key(Math.floor(x / SIZE), Math.floor(z / SIZE)), l = index.get(k);
  if (l) for (const p of l) { const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz < p.r * p.r) visit(p.kind === 'island' ? islandTop(p, x, z) : p.y, p.owner, p.kind); }
  const v = deckIndex.get(k); if (v) for (const d of v) { const f = d.floor(x - d.x, z - d.z); if (f > -Infinity) visit(d.y + f, d.owner, 'bridge'); }
  for (const b of bridges) { const y = bridgeDeck(b, x, z); if (y > -Infinity) visit(y, 'bridge', 'bridge'); }
}
