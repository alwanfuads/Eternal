/** Route planning over the baked grid, caves, disc chains and the open sky. Runs in `nav.worker.ts`, in tests and on the server. */
import { FLIGHT_CEILING, WORLD_HALF, type Layer } from './constants.ts';
import { caves } from './caves.ts';
import { lerp } from './noise.ts';
import { BRIDGE, ICE, LAVA, NAV_CELL, NAV_N, ROAD, WATER, cellX, cellZ, navCell, type NavGrid } from './navgrid.ts';
import { stairways } from './platforms.ts';
import { supportAt, walkHeight } from './query.ts';

export type TravelMode = 'walk' | 'climb' | 'mount' | 'fly';
export interface RoutePoint { x: number; y: number; z: number; layer: Layer }
export interface Spot { x: number; y: number; z: number }
export interface Route { mode: TravelMode; label: string; points: RoutePoint[]; /** metres along the route */ length: number; ascent: number; /** seconds at travelling speed */ time: number; roads: number; swims: number; climbs: number; bridges: number; /** cost of planning in ms */ took: number }
export type Plan = { ok: true; route: Route } | { ok: false; reason: string };

export const SPEED: Record<'walk' | 'run' | 'climb' | 'swim' | 'mount' | 'fly' | 'flyFast', number> = { walk: 2.2, run: 7, climb: 2.4, swim: 3, mount: 14, fly: 26, flyFast: 60 };
/** steepest ground that can be walked, rise over run */
export const WALKABLE = 1.05;
const CLEARANCE = 30;

const N = NAV_N * NAV_N, DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];

export class Planner {
  private grid: NavGrid;
  private g = new Float32Array(N);
  private from = new Int8Array(N);
  private stamp = new Uint16Array(N);
  private run = 0;
  private heapK = new Float32Array(1 << 21);
  private heapV = new Int32Array(1 << 21);
  private size = 0;
  constructor(grid: NavGrid) { this.grid = grid; }

  /** cost of stepping from cell a to its neighbour b, Infinity when impossible */
  private step(a: number, b: number, dist: number, mode: TravelMode, avoidRoads: boolean): number {
    const { h, flags, slope } = this.grid, f = flags[b], ha = h[a], hb = h[b];
    if (mode === 'fly') { const up = Math.max(0, hb - ha); return hb + CLEARANCE > FLIGHT_CEILING ? Infinity : dist + up * 1.4; }
    const road = (f & ROAD) !== 0;
    if (f & LAVA && !(f & BRIDGE)) return Infinity;
    const wet = (f & WATER) !== 0 && !(f & BRIDGE), grade = Math.abs(hb - ha) / dist, s = slope[b] / 64;
    if (road) return dist * (avoidRoads ? 1 : 0.5) * (1 + grade);
    if (wet) return mode === 'mount' ? Infinity : dist * 2.6;
    if (f & ICE) return dist * 1.1;
    const steep = Math.max(grade, s * 0.85), limit = mode === 'mount' ? 0.75 : WALKABLE;
    if (steep > limit) return mode === 'climb' && steep < 4 ? dist * (5 + steep * 3) : Infinity;
    return dist * (1 + steep * 1.5);
  }

  private push(v: number, k: number) { let i = this.size++; const K = this.heapK, V = this.heapV; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  private pop(): number { const K = this.heapK, V = this.heapV, top = V[0], n = --this.size, k = K[n], v = V[n]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; return top; }

  /** closest cell that can be stood on, so that a goal on a steep spot is still reachable */
  private settle(c: number, mode: TravelMode): number {
    const open = (k: number) => { const f = this.grid.flags[k]; return mode === 'fly' ? this.grid.h[k] + CLEARANCE <= FLIGHT_CEILING : (f & ROAD) !== 0 || (!(f & LAVA) && (this.grid.slope[k] / 64) * 0.85 <= (mode === 'mount' ? 0.75 : WALKABLE) && !(mode === 'mount' && f & WATER)); };
    const ci = c % NAV_N, cj = Math.floor(c / NAV_N);
    for (let r = 0; r < 14; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const x = ci + i, z = cj + j; if (x < 0 || z < 0 || x >= NAV_N || z >= NAV_N) continue; if (open(z * NAV_N + x)) return z * NAV_N + x; }
    return c;
  }

  private surface(ax: number, az: number, bx: number, bz: number, mode: TravelMode, avoidRoads: boolean): number[] | undefined {
    const start = this.settle(navCell(ax, az), mode), goal = this.settle(navCell(bx, bz), mode);
    if (++this.run > 65000) { this.stamp.fill(0); this.run = 1; }
    const { g, from, stamp, run } = this, gi = goal % NAV_N, gj = Math.floor(goal / NAV_N), least = (mode === 'fly' || avoidRoads ? 1 : 0.5) * 1.15;
    const est = (c: number) => { const dx = Math.abs((c % NAV_N) - gi), dz = Math.abs(Math.floor(c / NAV_N) - gj); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * NAV_CELL * least; };
    this.size = 0; g[start] = 0; from[start] = -1; stamp[start] = run; this.push(start, est(start));
    while (this.size) {
      const key = this.heapK[0], c = this.pop();
      if (c === goal) { const out = [c]; let k = c; while (from[k] >= 0) { const d = from[k]; k -= DJ[d] * NAV_N + DI[d]; out.push(k); } return out.reverse(); }
      if (key > g[c] + est(c) + 0.5) continue;
      const i = c % NAV_N, j = Math.floor(c / NAV_N);
      for (let d = 0; d < 8; d++) {
        const ni = i + DI[d], nj = j + DJ[d]; if (ni < 0 || nj < 0 || ni >= NAV_N || nj >= NAV_N) continue;
        const b = nj * NAV_N + ni, k = this.step(c, b, d < 4 ? NAV_CELL : NAV_CELL * 1.41421, mode, avoidRoads); if (k === Infinity) continue;
        const q = g[c] + k; if (stamp[b] === run && q >= g[b]) continue;
        if (this.size >= this.heapK.length - 1) return undefined;
        g[b] = q; stamp[b] = run; from[b] = d; this.push(b, q + est(b));
      }
    }
    return undefined;
  }

  /** replace staircases of grid steps by straight legs wherever that is not more expensive */
  private pull(cells: number[], mode: TravelMode, avoidRoads: boolean): number[] {
    const out = [cells[0]], acc = [0];
    for (let i = 1; i < cells.length; i++) acc.push(acc[i - 1] + this.step(cells[i - 1], cells[i], Math.hypot(cellX(cells[i]) - cellX(cells[i - 1]), cellZ(cells[i]) - cellZ(cells[i - 1])), mode, avoidRoads));
    const line = (a: number, b: number, limit: number) => {
      const ax = cellX(a), az = cellZ(a), bx = cellX(b), bz = cellZ(b), d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (NAV_CELL * 0.7)); let p = a, sum = 0, last = 0;
      for (let k = 1; k <= n; k++) { const c = navCell(lerp(ax, bx, k / n), lerp(az, bz, k / n)); if (c === p) continue; sum += this.step(p, c, ((k - last) * d) / n, mode, avoidRoads); last = k; p = c; if (sum > limit) return false; }
      return true;
    };
    let i = 0;
    while (i < cells.length - 1) { let j = Math.min(cells.length - 1, i + 40); while (j > i + 1 && !line(cells[i], cells[j], (acc[j] - acc[i]) * 1.02 + 0.5)) j -= j - i > 8 ? 3 : 1; out.push(cells[j]); i = j; }
    return out;
  }

  plan(a: Spot, b: Spot, mode: TravelMode, label: string, avoidRoads = false): Plan {
    const t0 = performance.now(), fly = mode === 'fly';
    for (const s of [a, b]) if (Math.abs(s.x) > WORLD_HALF || Math.abs(s.z) > WORLD_HALF) return { ok: false, reason: 'That place is outside the world.' };
    const sa = { ...supportAt(a.x, a.y, a.z) }, sb = { ...supportAt(b.x, b.y, b.z) }, head: RoutePoint[] = [], tail: RoutePoint[] = [];
    let sx = a.x, sz = a.z, gx = b.x, gz = b.z;
    // caves: along the chain of chambers, out of or down to the mouth
    const inside = (id: string, s: Spot): RoutePoint[] => { const c = caves.find((v) => v.def.id === id)!; let k = 0, best = Infinity; c.nodes.forEach((n, i) => { const d = Math.hypot(n.x - s.x, n.z - s.z, n.y - s.y); if (d < best) { best = d; k = i; } }); return c.nodes.slice(0, k + 1).map((n) => ({ x: n.x, y: n.y, z: n.z, layer: 'underground' })); };
    if (sa.layer === 'underground' && sa.owner === sb.owner) {
      const na = inside(sa.owner, a), nb = inside(sb.owner, b), lo = Math.min(na.length, nb.length), mid = na.length > nb.length ? na.slice(lo - 1).reverse() : nb.slice(lo - 1);
      return { ok: true, route: this.finish([{ ...a, layer: 'underground' }, ...mid, { ...b, layer: 'underground' }], mode, label, t0) };
    }
    if (sa.layer === 'underground') { const p = inside(sa.owner, a).reverse(); head.push({ ...a, layer: 'underground' }, ...p); sx = p[p.length - 1].x; sz = p[p.length - 1].z; }
    if (sb.layer === 'underground') { const p = inside(sb.owner, b); tail.push(...p, { ...b, layer: 'underground' }); sx = head.length ? sx : a.x; gx = p[0].x; gz = p[0].z; }
    // islands and towers: chains of discs for walkers, straight up for flyers
    const high = (s: { owner: string; layer: Layer }) => s.owner !== '' && s.owner !== 'bridge' && s.layer !== 'underground';
    if (!fly && (high(sa) || high(sb)) && !(high(sa) && sa.owner === sb.owner)) {
      const climb = (to: string): RoutePoint[] | undefined => { const s = stairways.find((v) => v.to === to); if (!s) return undefined; const own = s.path.map((p): RoutePoint => ({ ...p, layer: 'sky' })); if (s.from === 'ground') return own; const below = climb(s.from); return below && [...below, ...own]; };
      if (high(sb)) { const p = climb(sb.owner); if (!p) return { ok: false, reason: 'No path leads up there. It can only be reached in flight.' }; tail.unshift(...p); tail.push({ ...b, layer: sb.layer }); gx = p[0].x; gz = p[0].z; }
      if (high(sa)) { const p = climb(sa.owner); if (!p) return { ok: false, reason: 'No path leads down from here. Fly, or glide to the ground.' }; p.reverse(); head.push({ ...a, layer: sa.layer }, ...p); sx = p[p.length - 1].x; sz = p[p.length - 1].z; }
    } else if (!fly && high(sa) && sa.owner === sb.owner) return { ok: true, route: this.finish([{ ...a, layer: sa.layer }, { ...b, layer: sb.layer }], mode, label, t0) };
    const mid: RoutePoint[] = [];
    if (Math.hypot(gx - sx, gz - sz) > NAV_CELL * 1.5) {
      const raw = this.surface(sx, sz, gx, gz, mode, avoidRoads);
      if (!raw) return { ok: false, reason: mode === 'fly' ? 'The peaks in between rise above the flight ceiling.' : mode === 'mount' ? 'No path for a mount. Try on foot or in flight.' : 'Cliffs, lava or water bar every way on foot.' };
      for (const c of this.pull(raw, mode, avoidRoads)) { const x = cellX(c), z = cellZ(c); mid.push({ x, y: fly ? this.grid.h[c] + CLEARANCE : walkHeight(x, z), z, layer: 'surface' }); }
      // the ends are the real positions, not the centres of their cells
      mid.shift(); mid.pop();
      if (fly) this.cruise(mid, { x: sx, y: a.y, z: sz }, { x: gx, y: b.y, z: gz });
    }
    if (!head.length) head.push({ ...a, layer: sa.layer });
    if (!tail.length) tail.push({ ...b, layer: sb.layer });
    return { ok: true, route: this.finish([...head, ...mid, ...tail], mode, label, t0) };
  }

  /** altitude between two flight points must clear the ground in between */
  private cruise(pts: RoutePoint[], a: Spot, b: Spot) {
    const all = [a, ...pts, b];
    for (let i = 0; i < all.length - 1; i++) { const p = all[i], q = all[i + 1], n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 32); for (let k = 1; k < n; k++) { const t = k / n, need = this.grid.h[navCell(lerp(p.x, q.x, t), lerp(p.z, q.z, t))] + CLEARANCE, lack = need - lerp(p.y, q.y, t); if (lack > 0) { if (p !== a) p.y += lack; if (q !== b) q.y += lack; } } }
    for (const p of pts) p.y = Math.min(p.y, FLIGHT_CEILING + 200);
  }

  private finish(points: RoutePoint[], mode: TravelMode, label: string, t0: number): Route {
    const r: Route = { mode, label, points, length: 0, ascent: 0, time: 0, roads: 0, swims: 0, climbs: 0, bridges: 0, took: 0 };
    let bridge = false;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], flat = Math.hypot(b.x - a.x, b.z - a.z), free = mode === 'fly' || a.layer !== 'surface' || b.layer !== 'surface', n = free ? 1 : Math.max(1, Math.ceil(flat / 14));
      let y = a.y;
      for (let k = 1; k <= n; k++) {
        const t = k / n, c = navCell(lerp(a.x, b.x, t), lerp(a.z, b.z, t)), f = this.grid.flags[c], yn = k === n ? b.y : this.grid.h[c], dy = yn - y, d = Math.hypot(flat / n, dy); y = yn;
        r.length += d; r.ascent += Math.max(0, dy);
        if (free) { r.time += d / (mode === 'fly' ? SPEED.fly : SPEED.run); continue; }
        const wet = f & WATER && !(f & BRIDGE), steep = Math.abs(dy) / (flat / n || 1) > WALKABLE;
        if (f & BRIDGE) { if (!bridge) r.bridges++; bridge = true; } else bridge = false;
        if (wet) r.swims += d; else if (steep && !(f & ROAD)) r.climbs += d; if (f & ROAD) r.roads += d;
        r.time += d / (wet ? SPEED.swim : steep && !(f & ROAD) ? SPEED.climb : mode === 'mount' ? SPEED.mount : SPEED.run);
      }
    }
    r.took = performance.now() - t0;
    return r;
  }
}
