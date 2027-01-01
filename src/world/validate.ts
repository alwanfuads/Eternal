/** Checks of the world against itself. The developer overlay, the tests and the build all run this same list. */
import { caves } from './caves.ts';
import { CELL, CHUNK, CHUNKS, PLAY_HALF } from './constants.ts';
import { bearing, chunkToWorld, headingToYaw, MapView, mapToWorld, normalizeHeading, regionToWorld, turn, worldToChunk, worldToMap, worldToRegion, yawToHeading } from './coords.ts';
import { groundHeight, groundSlope } from './elevation.ts';
import { LANDMARKS } from './landmarks.ts';
import { hash2 } from './noise.ts';
import { cellX, cellZ, measure, NAV_N, type NavGrid } from './navgrid.ts';
import { Planner, WALKABLE } from './path.ts';
import { floorsAt, supportAt, walkHeight } from './query.ts';

export interface Check { name: string; ok: boolean; detail: string }
const test = (name: string, run: () => string[], good: string): Check => { let bad: string[]; try { bad = run(); } catch (e) { bad = [(e as Error).message]; } return { name, ok: !bad.length, detail: bad.length ? `${bad.length}: ${bad.slice(0, 4).join('; ')}` : good }; };
/** repeatable points all over the playable world */
const point = (i: number) => ({ x: (hash2(i, 1, 9001) * 2 - 1) * PLAY_HALF, z: (hash2(i, 2, 9001) * 2 - 1) * PLAY_HALF });

export function validateSpaces(): Check[] {
  const N = 2000, off = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  return [
    test('angles', () => { const bad: string[] = []; for (const [dx, dz, h] of [[0, -1, 0], [1, 0, 90], [0, 1, 180], [-1, 0, 270], [1, -1, 45]]) { const b = bearing({ x: 0, z: 0 }, { x: dx, z: dz }); if (Math.abs(turn(b, h)) > 1e-9) bad.push(`(${dx},${dz}) gives ${b}`); } for (let i = 0; i < 720; i++) { const h = i / 2; if (Math.abs(turn(h, yawToHeading(headingToYaw(h)))) > 0.006) bad.push(`yaw of ${h}`); const n = normalizeHeading(h * 7 - 2000); if (!(n >= 0 && n < 360)) bad.push(`range ${n}`); } return bad; }, 'north 0, east 90, south 180, west 270'),
    test('world ↔ region ↔ chunk ↔ map', () => { const bad: string[] = []; for (let i = 0; i < N; i++) { const p = point(i), r = worldToRegion(p.x, p.z), c = worldToChunk(p.x, p.z), m = worldToMap(p.x, p.z), e = Math.max(off(p, regionToWorld(r.region, r.x, r.z)), off(p, chunkToWorld(c.cx, c.cz, c.lx, c.lz)), off(p, mapToWorld(m.u, m.v))); if (e > 1e-6 || c.lx < 0 || c.lx >= CHUNK || c.lz < 0 || c.lz >= CHUNK) bad.push(`${p.x.toFixed(1)},${p.z.toFixed(1)} off by ${e}`); } return bad; }, `${N} points return to where they started`),
    test('map projection', () => { const bad: string[] = [], v = new MapView(); for (let i = 0; i < N; i++) { const p = point(i); v.x = point(i + 1).x; v.z = point(i + 1).z; v.mpp = 0.5 + 19 * hash2(i, 3, 9001); v.up = 360 * hash2(i, 4, 9001); v.w = 200 + 900 * hash2(i, 5, 9001); v.h = 300; const s = v.toScreen(p.x, p.z), e = off(p, v.toWorld(s.x, s.y)), up = v.toScreen(v.x + Math.sin((v.up * Math.PI) / 180) * 50, v.z - Math.cos((v.up * Math.PI) / 180) * 50); if (e > 1e-6 || Math.abs(up.x - v.w / 2) > 1e-6 || up.y > v.h / 2) bad.push(`view ${i} off by ${e}`); } return bad; }, `${N} random views, rotated and zoomed`),
  ];
}

export function validateWorld(): Check[] {
  return [
    test('chunk borders', () => { const bad: string[] = []; for (let i = 0; i < 600; i++) { const cx = Math.floor((hash2(i, 6, 9001) - 0.5) * (CHUNKS - 2)), cz = Math.floor((hash2(i, 7, 9001) - 0.5) * (CHUNKS - 2)), k = Math.floor(hash2(i, 8, 9001) * (CHUNK / CELL)) * CELL, a = chunkToWorld(cx, cz, CHUNK, k), b = chunkToWorld(cx + 1, cz, 0, k), e = Math.abs(groundHeight(a.x, a.z) - groundHeight(b.x, b.z)), s = Math.abs(groundHeight(a.x - 0.01, a.z) - groundHeight(b.x + 0.01, b.z)); if (e > 1e-9 || s > 0.4) bad.push(`chunk ${cx},${cz} step ${Math.max(e, s).toFixed(2)} m`); } return bad; }, '600 borders without a step'),
    test('landmarks', () => { const bad: string[] = [], ids = new Set<string>(); for (const l of LANDMARKS) { if (ids.has(l.id)) bad.push(`${l.id} twice`); ids.add(l.id); if (Math.abs(l.x) > PLAY_HALF || Math.abs(l.z) > PLAY_HALF) bad.push(`${l.name} outside`); const f = floorsAt(l.x, l.z).some((s) => Math.abs(s.y - l.y) < 2.5); if (!f) bad.push(`${l.name} floats at ${l.y.toFixed(1)}`); if (l.layer === 'surface' && l.category !== 'summit' && groundSlope(l.x, l.z) > WALKABLE) bad.push(`${l.name} on a slope`); } return bad; }, `${LANDMARKS.length} landmarks stand on a floor`),
    test('elevation', () => { const bad: string[] = []; for (let i = 0; i < 1500; i++) { const p = point(i), h = groundHeight(p.x, p.z); if (!Number.isFinite(h) || h < -130 || h > 1100) bad.push(`${h} at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); if (Math.abs(supportAt(p.x, walkHeight(p.x, p.z) + 0.2, p.z).y - walkHeight(p.x, p.z)) > 0.01) bad.push(`floor differs at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); } return bad; }, '1500 samples in range'),
    test('caves', () => { const bad: string[] = []; for (const c of caves) for (const n of c.nodes.slice(1)) { const s = supportAt(n.x, n.y + 0.5, n.z), roof = groundHeight(n.x, n.z); if (s.layer !== 'underground') bad.push(`${c.def.name} has no floor at ${n.x.toFixed(0)},${n.z.toFixed(0)}`); else if (roof < s.ceiling) bad.push(`${c.def.name} breaks the surface by ${(s.ceiling - roof).toFixed(1)} m`); } return bad; }, `${caves.length} caves with floor and roof`),
  ];
}

export function validateNav(g: NavGrid): Check[] {
  const plan = new Planner(g), town = LANDMARKS.find((l) => l.category === 'settlement')!, flying = new Set(['LANDMARK_MOONROOT_ISLE_001', 'LANDMARK_AURORA_ISLE_001']);
  return [
    test('baked data', () => { const bad: string[] = []; for (let i = 0; i < 400; i++) { const c = Math.floor(hash2(i, 9, 9001) * NAV_N * NAV_N), e = Math.abs(measure(c).h - g.h[c]); if (e > 0.6) bad.push(`${cellX(c)},${cellZ(c)} differs by ${e.toFixed(1)} m`); } return bad; }, 'matches the world (else: npm run bake)'),
    test('routes', () => { const bad: string[] = []; for (const l of LANDMARKS) { if (l === town) continue; const air = plan.plan(town, l, 'fly', ''); if (!air.ok) bad.push(`${l.name} by air: ${air.reason}`); if (flying.has(l.id) || l.layer === 'sky') continue; const p = plan.plan(town, l, 'walk', ''); if (!p.ok) { const q = plan.plan(town, l, 'climb', ''); if (!q.ok) bad.push(`${l.name}: ${q.reason}`); } } return bad; }, 'every landmark can be reached from Qingyun Town'),
  ];
}
