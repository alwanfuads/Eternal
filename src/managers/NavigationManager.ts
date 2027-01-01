import type { EventBus } from '../core/events.ts';
import type { Player } from '../core/player.ts';
import { bearing } from '../world/coords.ts';
import type { Plan, Route, TravelMode } from '../world/path.ts';
import type { PathfindingManager, RouteRequest } from './PathfindingManager.ts';
import type { WaypointManager } from './WaypointManager.ts';

export interface Guidance {
  /** straight to the target */ bearing: number; horizontal: number; vertical: number; distance: number;
  /** along the route */ remaining: number; eta: number; /** direction of the next turn */ next: number; nextPoint: { x: number; y: number; z: number };
}

/** Turns a waypoint into routes, follows the progress on the chosen one and plans again when the player leaves it. */
export class NavigationManager {
  routes: { request: RouteRequest; plan: Plan }[] = [];
  route?: Route;
  readonly guidance: Guidance = { bearing: 0, horizontal: 0, vertical: 0, distance: 0, remaining: 0, eta: 0, next: 0, nextPoint: { x: 0, y: 0, z: 0 } };
  /** index of the route point ahead */ leg = 1;
  private rest: number[] = [];
  private bus: EventBus; private player: Player; private way: WaypointManager; private paths: PathfindingManager;
  private token = 0; private clock = 0; private off = 0; private chosen: string | undefined; private planned = { x: 0, z: 0 };

  constructor(bus: EventBus, player: Player, way: WaypointManager, paths: PathfindingManager) {
    this.bus = bus; this.player = player; this.way = way; this.paths = paths;
    bus.on('waypoint', () => { this.chosen = undefined; void this.replan(); });
    bus.on('teleported', () => { if (this.way.current) void this.replan(); });
  }

  /** plans every way of travelling; the one that fits the player is taken unless another was chosen */
  async replan(): Promise<void> {
    const w = this.way.current, token = ++this.token; this.off = 0;
    if (!w) { this.routes = []; this.take(undefined); return; }
    this.planned = { x: w.x, z: w.z };
    const from = { ...this.player.position }, to = { x: w.x, y: w.y, z: w.z }, ask = (mode: TravelMode, label: string, avoidRoads?: boolean): RouteRequest => ({ from, to, mode, label, avoidRoads });
    const list = [ask('walk', 'Roads and paths'), ask('climb', 'Over the ridges', true), ask('mount', 'On horseback'), ask('fly', 'In flight')];
    let plans: Plan[];
    try { plans = await this.paths.plan(list); } catch (e) { if (token === this.token) this.bus.emit('routeFailed', { reason: `Route planning is not available (${(e as Error).message}).` }); return; }
    if (token !== this.token) return;
    this.routes = list.map((request, i) => ({ request, plan: plans[i] }));
    const pick = (label?: string) => this.routes.find((r) => r.plan.ok && r.request.label === label)?.plan;
    const prefer = this.player.mode === 'fly' ? 'In flight' : this.player.mode === 'ride' ? 'On horseback' : 'Roads and paths';
    const p = pick(this.chosen) ?? pick(prefer) ?? pick('Roads and paths') ?? pick('Over the ridges') ?? pick('In flight');
    if (p?.ok) { if (!pick(this.chosen ?? prefer)) this.bus.emit('toast', { text: this.reason(this.chosen ?? prefer), tone: 'warn' }); this.take(p.route); }
    else { this.take(undefined); this.bus.emit('routeFailed', { reason: this.reason(prefer) }); }
  }
  private reason(label: string) { const r = this.routes.find((q) => q.request.label === label)?.plan; return r && !r.ok ? r.reason : 'No route found.'; }

  choose(label: string) { const r = this.routes.find((q) => q.request.label === label); if (r?.plan.ok) { this.chosen = label; this.take(r.plan.route); } }

  private take(route: Route | undefined) {
    this.route = route; this.leg = 1; this.rest = [];
    if (route) { const P = route.points; this.rest = new Array<number>(P.length).fill(0); for (let i = P.length - 2; i >= 0; i--) this.rest[i] = this.rest[i + 1] + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y, P[i + 1].z - P[i].z); }
    this.measure(); this.bus.emit('route', route);
  }

  update(dt: number) {
    this.clock += dt; if (this.clock < 0.1) return; const step = this.clock; this.clock = 0;
    const w = this.way.current; if (!w) return;
    this.measure();
    if (this.guidance.distance < w.radius || (w.kind !== 'landmark' && this.guidance.horizontal < w.radius && Math.abs(this.guidance.vertical) < 6)) { this.bus.emit('arrived', w); this.way.clear(); return; }
    // somebody who moves, such as another player, is followed with a new plan now and then
    if (Math.hypot(w.x - this.planned.x, w.z - this.planned.z) > 40) { void this.replan(); return; }
    if (!this.route) return;
    const limit = this.route.mode === 'fly' ? 160 : 45; this.off = this.drift > limit ? this.off + step : 0;
    if (this.off > 2.5) { this.off = 0; void this.replan(); }
  }

  private drift = 0;
  private measure() {
    const w = this.way.current, g = this.guidance, p = this.player.position; if (!w) return;
    g.bearing = bearing(p, w); g.horizontal = Math.hypot(w.x - p.x, w.z - p.z); g.vertical = w.y - p.y; g.distance = Math.hypot(g.horizontal, g.vertical);
    const r = this.route; if (!r) { g.remaining = g.distance; g.eta = 0; g.next = g.bearing; g.nextPoint = w; return; }
    // progress: the closest leg among the next few, never backwards
    const P = r.points; let best = Infinity, at = this.leg, tt = 0;
    for (let i = this.leg; i < Math.min(P.length, this.leg + 6); i++) { const a = P[i - 1], b = P[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t) + (b.layer !== 'surface' ? Math.abs(a.y + (b.y - a.y) * t - p.y) * 0.7 : 0); if (d < best - 0.01) { best = d; at = i; tt = t; } }
    this.leg = at; this.drift = best;
    const b = P[at], seg = Math.hypot(b.x - P[at - 1].x, b.y - P[at - 1].y, b.z - P[at - 1].z);
    g.remaining = this.rest[at] + seg * (1 - tt); g.eta = r.length > 1 ? (r.time * g.remaining) / r.length : 0;
    const ahead = Math.hypot(b.x - p.x, b.z - p.z) < 6 && at + 1 < P.length ? P[at + 1] : b; g.nextPoint = ahead; g.next = bearing(p, ahead);
  }
}
