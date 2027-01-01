import type { EventBus } from '../core/events.ts';
import type { Atlas } from '../render/atlas.ts';
import type { Entities } from '../render/entities.ts';
import { Map3D, TALLER } from '../render/map3d.ts';
import { clock, drawIcon, drawPlayer, drawRoute, drawWaypoint, INK, JADE, metres, RED, SERIF, signed } from '../ui/markers.ts';
import { CHUNK, WORLD_HALF, WORLD_SIZE, type Layer } from '../world/constants.ts';
import { bearing, chunkInWorld, compassName, compassPoint, MapView, worldToChunk, worldToRegion } from '../world/coords.ts';
import { LAKES, REGIONS, RIVERS } from '../world/geography.ts';
import type { Category, Landmark } from '../world/landmarks.ts';
import { biomeAt, floorsAt, placeAt } from '../world/query.ts';
import { chunkSpawns, entityAt, NPC_LIST, type Entity } from '../world/spawns.ts';
import type { ChunkManager } from './ChunkManager.ts';
import type { DirectionTracker } from './DirectionTracker.ts';
import type { FogOfWarManager } from './FogOfWarManager.ts';
import type { LandmarkRegistry } from './LandmarkRegistry.ts';
import type { MapDiscoveryManager } from './MapDiscoveryManager.ts';
import type { Friend } from './MinimapManager.ts';
import type { NavigationManager } from './NavigationManager.ts';
import type { PlayerPositionTracker } from './PlayerPositionTracker.ts';
import type { WaypointManager } from './WaypointManager.ts';

export type MapMode = 'global' | 'regional' | 'local' | '3d';
interface Deps { position: PlayerPositionTracker; direction: DirectionTracker; registry: LandmarkRegistry; way: WaypointManager; nav: NavigationManager; atlas: Atlas; fog: FogOfWarManager; mapping: MapDiscoveryManager; chunks: ChunkManager; entities: () => Entities | undefined; friends: () => Iterable<Friend>; time: () => number; dev: () => boolean; teleport: (p: { x: number; y: number; z: number }) => void; relief: number }
type Pick = { kind: 'landmark'; l: Landmark } | { kind: 'entity'; e: Entity } | { kind: 'player'; f: Friend } | { kind: 'point'; x: number; z: number };
type Filter = 'landmarks' | 'settlements' | 'dungeons' | 'gates' | 'buildings' | 'npcs' | 'monsters' | 'resources' | 'travellers';
const FILTERS: [Filter, string][] = [['landmarks', 'Landmarks'], ['settlements', 'Towns & Sects'], ['dungeons', 'Caves & Dungeons'], ['gates', 'Spirit Gates'], ['buildings', 'Buildings'], ['npcs', 'NPCs'], ['monsters', 'Creatures'], ['resources', 'Resources'], ['travellers', 'Players']];
const KIND: Record<Category, string> = { sacred: 'Sacred Site', nature: 'Natural Wonder', summit: 'Summit', ruin: 'Ruins', sky: 'Sky Island', settlement: 'Settlement', sect: 'Sect', dungeon: 'Dungeon', cave: 'Cave', portal: 'Spirit Gate' };
const GROUP: Record<Category, Filter> = { sacred: 'landmarks', nature: 'landmarks', summit: 'landmarks', ruin: 'landmarks', sky: 'landmarks', settlement: 'settlements', sect: 'settlements', dungeon: 'dungeons', cave: 'dungeons', portal: 'gates' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), f1 = (v: number) => v.toFixed(1);

/** The large map. Flat modes are windows on the atlas, the 3D mode is a relief model; both take every marker from the live world. */
export class WorldMapManager {
  isOpen = false; mode: MapMode = 'regional'; layer: Layer = 'surface'; readonly view = new MapView(); readonly relief: Map3D; onToggle: (open: boolean) => void = () => {};
  private root: HTMLElement; private canvas: HTMLCanvasElement; private c: CanvasRenderingContext2D; private d: Deps; private dirty = true; private goal?: { x: number; z: number; mpp: number }; private filters = new Set<Filter>(FILTERS.map((f) => f[0])); private picked?: Pick; private side: '' | 'list' | 'filter' = ''; private hits: { x: number; y: number; r: number; p: Pick }[] = []; private spawned = new Map<string, Entity[]>(); private atlasSeen = 0; private clock = 0;
  private el = (id: string) => document.getElementById(id)!;

  constructor(root: HTMLElement, bus: EventBus, d: Deps) {
    this.root = root; this.canvas = root.querySelector('canvas')!; this.c = this.canvas.getContext('2d')!; this.d = d; this.relief = new Map3D(d.atlas, d.fog);
    for (const e of ['position', 'heading', 'discovery'] as const) bus.on(e, () => { this.dirty = true; }); for (const e of ['waypoint', 'route', 'routeFailed'] as const) bus.on(e, () => { this.dirty = true; if (this.isOpen) this.card(); });
    root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.mode as MapMode))); root.querySelectorAll<HTMLElement>('[data-layer]').forEach((b) => b.addEventListener('click', () => { this.layer = b.dataset.layer as Layer; this.refresh(); }));
    this.el('map-close').onclick = () => this.close(); this.el('map-in').onclick = () => this.zoomBy(1 / 1.7); this.el('map-out').onclick = () => this.zoomBy(1.7); this.el('map-here').onclick = () => this.centre(); this.el('map-list').onclick = () => this.panel('list'); this.el('map-filter').onclick = () => this.panel('filter'); this.gestures(); addEventListener('resize', () => { this.dirty = true; });
  }
  private get fit() { return WORLD_SIZE / Math.min(this.view.w, this.view.h); }

  open() { if (this.isOpen) return; this.isOpen = true; this.root.hidden = false; const p = this.d.position.state; this.layer = p.layer; this.size(); if (this.mode !== '3d') { this.view.x = p.x; this.view.z = p.z; if (this.view.mpp < 0.5 || this.view.mpp === 8) this.view.mpp = 6; } else { this.relief.x = p.x; this.relief.z = p.z; } this.picked = undefined; this.goal = undefined; this.onToggle(true); this.refresh(); }
  close() { if (!this.isOpen) return; this.isOpen = false; this.root.hidden = true; this.onToggle(false); }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  setMode(m: MapMode) {
    const was = this.mode, p = this.d.position.state; this.mode = m;
    if (m === '3d') { if (was !== '3d') { this.relief.x = this.view.x; this.relief.z = this.view.z; this.relief.dist = Math.max(2500, Math.min(17000, this.view.mpp * this.view.h * 1.3)); } void this.relief.build(this.d.relief).then(() => { this.dirty = true; }, (e: Error) => { this.el('map-info').textContent = `The 3D map could not be loaded (${e.message}).`; }); }
    else { if (was === '3d') { this.view.x = this.relief.x; this.view.z = this.relief.z; } const r = REGIONS[p.regionIndex]; const h = this.view.h, full = (this.fit * 1.02 * h) / Math.max(h * 0.6, h - 40); this.goal = m === 'global' ? { x: 0, z: 20 * full, mpp: full } : m === 'regional' ? { x: (p.x + r.x) / 2, z: (p.z + r.z) / 2, mpp: 5200 / Math.min(this.view.w, this.view.h) } : { x: p.x, z: p.z, mpp: 1.5 }; }
    this.refresh();
  }
  private zoomBy(k: number) { if (this.mode === '3d') { this.relief.dist *= k; this.dirty = true; } else { const g = this.goal ?? { x: this.view.x, z: this.view.z, mpp: this.view.mpp }; this.goal = { ...g, mpp: this.clampZoom(g.mpp * k) }; } }
  private clampZoom(m: number) { return Math.max(0.5, Math.min(this.fit * 1.35, m)); }
  private centre() { const p = this.d.position.state; this.layer = p.layer; if (this.mode === '3d') { this.relief.x = p.x; this.relief.z = p.z; } else this.goal = { x: p.x, z: p.z, mpp: Math.min(this.view.mpp, 6) }; this.refresh(); }
  /** from a list: bring it into view and select it */
  show(p: Pick) { const at = this.at(p); if (this.mode === '3d') { this.relief.x = at.x; this.relief.z = at.z; this.relief.dist = Math.min(this.relief.dist, 5000); } else this.goal = { x: at.x, z: at.z, mpp: Math.min(this.view.mpp, 4) }; if (p.kind === 'landmark') this.layer = p.l.layer; this.picked = p; this.refresh(); }

  private size() { const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); this.view.w = r.width || innerWidth; this.view.h = r.height || innerHeight; const w = Math.round(this.view.w * dpr), h = Math.round(this.view.h * dpr); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } return dpr; }
  private refresh() { this.dirty = true; this.root.classList.toggle('solid3d', this.mode === '3d'); this.tabs(); this.card(); this.sidebar(); }
  private tabs() { this.root.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === this.mode)); this.root.querySelectorAll<HTMLElement>('[data-layer]').forEach((b) => b.classList.toggle('on', b.dataset.layer === this.layer)); }

  // ---- input
  private gestures() {
    const P = new Map<number, { x: number; y: number }>(), cv = this.canvas; let moved = 0, gap = 0, mid = { x: 0, y: 0 }, ang = 0;
    const pair = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x) }; };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size === 1) moved = 0; else { moved = 99; const q = pair(); gap = q.d; mid = q; ang = q.a; } this.goal = undefined; });
    cv.addEventListener('pointermove', (e) => {
      const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.hypot(dx, dy); this.dirty = true;
      if (P.size > 1) { const q = pair(), k = gap / Math.max(20, q.d); if (this.mode === '3d') { this.relief.dist *= k; let t = ((q.a - ang) * 180) / Math.PI; if (t > 180) t -= 360; if (t < -180) t += 360; this.relief.up -= t; this.pan3d(q.x - mid.x, q.y - mid.y); } else { this.zoomAt(q.x, q.y, k); this.panBy(q.x - mid.x, q.y - mid.y); } gap = q.d; mid = q; ang = q.a; }
      else if (moved < 6) return; else if (this.mode === '3d') { if (e.buttons & 2 || e.shiftKey) this.pan3d(dx, dy); else { this.relief.up -= dx * 0.35; this.relief.tilt += dy * 0.3; } } else this.panBy(dx, dy);
    });
    const up = (e: PointerEvent) => { const had = P.delete(e.pointerId); if (had && e.type === 'pointerup' && !P.size && moved < 8) this.tap(e.clientX, e.clientY); else if (P.size === 1) moved = 99; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const k = Math.exp(Math.max(-1, Math.min(1, e.deltaY / 100)) * 0.22); this.goal = undefined; if (this.mode === '3d') this.relief.dist *= k; else this.zoomAt(e.clientX, e.clientY, k); this.dirty = true; }, { passive: false });
  }
  private panBy(dx: number, dy: number) { const v = this.view; v.x -= dx * v.mpp; v.z -= dy * v.mpp; v.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.x)); v.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.z)); }
  private pan3d(dx: number, dy: number) { const r = this.relief, k = (r.dist * 0.77) / r.h, a = (r.up * Math.PI) / 180, v = dy / Math.max(0.35, Math.sin((r.tilt * Math.PI) / 180)); r.x -= (Math.cos(a) * dx - Math.sin(a) * v) * k; r.z -= (Math.sin(a) * dx + Math.cos(a) * v) * k; }
  private zoomAt(px: number, py: number, k: number) { const v = this.view, a = v.toWorld(px, py); v.mpp = this.clampZoom(v.mpp * k); const b = v.toWorld(px, py); v.x += a.x - b.x; v.z += a.z - b.z; this.auto(); }
  /** the tab follows the zoom */
  private auto() { const m = this.view.mpp, n: MapMode = m > this.fit * 0.6 ? 'global' : m > 3 ? 'regional' : 'local'; if (n !== this.mode) { this.mode = n; this.tabs(); } }
  private tap(x: number, y: number) { let best: (typeof this.hits)[number] | undefined, d = 1; for (const h of this.hits) { const q = Math.hypot(h.x - x, h.y - y) / Math.max(16, h.r); if (q < d) { d = q; best = h; } } if (best) this.picked = best.p; else { const p = this.mode === '3d' ? this.relief.pick(x, y) : this.view.toWorld(x, y); this.picked = p && Math.abs(p.x) < WORLD_HALF && Math.abs(p.z) < WORLD_HALF ? { kind: 'point', ...p } : undefined; } this.card(); this.dirty = true; }

  // ---- panels
  private seen(x: number, z: number) { return !this.d.fog.enabled || this.d.mapping.known.isRevealed(x, z); }
  private at(p: Pick): { x: number; y: number; z: number } {
    if (p.kind === 'landmark') return p.l; if (p.kind === 'player') return p.f; if (p.kind === 'entity') { const o = { x: 0, y: 0, z: 0, heading: 0, speed: 0 }; return entityAt(p.e, this.d.time(), o); }
    const F = floorsAt(p.x, p.z), want = F.filter((s) => s.layer === this.layer), s = want.length ? want[want.length - 1] : F.find((q) => q.layer === 'surface')!; return { x: p.x, y: s.y, z: p.z };
  }
  private card() {
    const el = this.el('map-card'), p = this.picked; el.hidden = !p; if (!p) return; const at = this.at(p), me = this.d.position.state, place = placeAt(at.x, at.z), seen = this.seen(at.x, at.z), dist = Math.hypot(at.x - me.x, at.y - me.y, at.z - me.z), dir = bearing(me, at), dev = this.d.dev(), w = this.d.way.current;
    const name = p.kind === 'landmark' ? p.l.name : p.kind === 'entity' ? p.e.name : p.kind === 'player' ? p.f.name : seen ? place.zone : 'Unexplored', sub = p.kind === 'landmark' ? `${KIND[p.l.category]} · ${this.d.registry.state(p.l) === 'reached' ? 'Discovered' : 'Not visited yet'}` : p.kind === 'entity' ? { npc: 'NPC', monster: 'Creature', resource: 'Resource' }[p.e.kind] : p.kind === 'player' ? 'Player' : 'Custom Marker';
    let h = `<button class="x" data-do="x" aria-label="Close">×</button><h3>${esc(name)}</h3><div class="kind">${esc(sub)}</div>${p.kind === 'landmark' ? `<p>${esc(p.l.description)}</p>` : ''}<dl>${seen || p.kind === 'landmark' ? `<dt>Region</dt><dd>${esc(place.region.name)}</dd><dt>Elevation</dt><dd>${f1(at.y)} m (${signed(at.y - me.y)})</dd>` : ''}<dt>Position</dt><dd>X ${f1(at.x)}, Z ${f1(at.z)}</dd><dt>Distance</dt><dd>${metres(dist)} ${compassPoint(dir)} (${Math.round(dir) % 360}°)</dd></dl>`;
    if (dev && p.kind === 'point') { const c = worldToChunk(at.x, at.z), r = worldToRegion(at.x, at.z); h += `<dl><dt>World</dt><dd>${at.x.toFixed(2)}, ${at.y.toFixed(2)}, ${at.z.toFixed(2)}</dd><dt>In region</dt><dd>${r.region} ${f1(r.x)}, ${f1(r.z)}</dd><dt>Chunk</dt><dd>${c.id} (${f1(c.lx)}, ${f1(c.lz)})</dd><dt>Biome</dt><dd>${esc(biomeAt(at.x, at.y, at.z).name)}</dd><dt>Floors</dt><dd>${floorsAt(at.x, at.z).map((s) => `${s.layer} ${f1(s.y)}`).join('<br>')}</dd></dl>`; }
    const same = w && (p.kind === 'landmark' ? w.id === p.l.id : p.kind === 'entity' ? w.id === p.e.id : p.kind === 'player' ? w.id === p.f.id : w.kind === 'custom' && Math.hypot(w.x - at.x, w.z - at.z) < 1);
    h += `<div class="row"><button class="plate main" data-do="${same ? 'clear' : 'go'}">${same ? 'Clear Destination' : p.kind === 'point' ? 'Set Waypoint' : 'Navigate'}</button>${dev ? '<button class="plate" data-do="tp">Teleport (dev)</button>' : ''}</div>`; if (same) h += this.routeList();
    el.innerHTML = h; el.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do],[data-route]'); if (!b) return; if (b.dataset.route) { this.d.nav.choose(b.dataset.route); return; } switch (b.dataset.do) { case 'x': this.picked = undefined; this.refresh(); break; case 'clear': this.d.way.clear(); break; case 'tp': this.d.teleport(at); this.close(); break; case 'go': if (p.kind === 'landmark') this.d.way.toLandmark(p.l); else if (p.kind === 'entity') this.d.way.toEntity(p.e, at); else if (p.kind === 'player') this.d.way.toPlayer(p.f.id, p.f.name, at); else this.d.way.toPoint(at.x, at.z, at.y); } };
  }
  private routeList() {
    const R = this.d.nav.routes, cur = this.d.nav.route; if (!R.length) return '<p>Calculating routes…</p>';
    return `<div class="row" style="flex-direction:column">${R.map(({ request: q, plan }) => (plan.ok ? `<button class="plate${plan.route === cur ? ' on' : ''}" data-route="${q.label}">${q.label}: ${metres(plan.route.length)}, ${clock(plan.route.time)}<small>${[`climbs ${Math.round(plan.route.ascent)} m`, plan.route.length > 0 && plan.route.roads > 0 ? `${Math.round((100 * plan.route.roads) / plan.route.length)} % road` : '', plan.route.swims ? 'swimming' : '', plan.route.climbs ? 'rock climbing' : '', plan.route.bridges ? 'bridge' : ''].filter(Boolean).join(', ')}</small></button>` : `<button class="plate" disabled>${q.label}<small>${esc(plan.reason)}</small></button>`)).join('')}</div>`;
  }
  private panel(s: 'list' | 'filter') { this.side = this.side === s ? '' : s; this.sidebar(); }
  private sidebar() {
    const el = this.el('map-side'); this.el('map-list').classList.toggle('on', this.side === 'list'); this.el('map-filter').classList.toggle('on', this.side === 'filter'); el.hidden = !this.side; if (!this.side) return; const K = this.d.mapping.known;
    if (this.side === 'filter') { el.innerHTML = `<h3>Map Filters</h3>${FILTERS.map(([k, n]) => `<label><input type="checkbox" data-f="${k}" ${this.filters.has(k) ? 'checked' : ''}>${n}</label>`).join('')}${this.d.dev() ? `<label><input type="checkbox" data-f="mist" ${this.d.fog.enabled ? 'checked' : ''}>Mist (dev)</label>` : ''}<p style="font-size:13px;margin-top:8px">NPCs, creatures and resources appear when you zoom in.</p>`; el.onchange = (e) => { const i = e.target as HTMLInputElement, k = i.dataset.f!; if (k === 'mist') { this.d.fog.enabled = i.checked; this.d.fog.version++; } else if (i.checked) this.filters.add(k as Filter); else this.filters.delete(k as Filter); this.dirty = true; }; el.onclick = null; return; }
    const prog = K.progress(), me = this.d.position.state; let h = '<h3>Locations</h3>';
    REGIONS.forEach((r, i) => { const st = K.regionState(prog[i]), L = this.d.registry.known.filter((l) => l.region === r.id).sort((a, b) => a.name.localeCompare(b.name)); h += `<h4>${st === 'undiscovered' && !L.length ? 'Undiscovered Region' : esc(r.name)}<small>${Math.round(prog[i] * 100)}% explored</small></h4><div class="gauge"><i style="width:${(prog[i] * 100).toFixed(1)}%"></i></div>${L.map((l) => `<button class="go" data-l="${l.id}">${esc(l.name)}<span>${metres(Math.hypot(l.x - me.x, l.y - me.y, l.z - me.z))}</span></button>`).join('')}`; });
    el.innerHTML = h; el.onchange = null; el.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'), l = b && this.d.registry.get(b.dataset.l!); if (l) { if (innerWidth < 760) this.side = ''; this.show({ kind: 'landmark', l }); } };
  }

  // ---- drawing
  /** true while the 3D relief should be drawn instead of the world */
  get wants3d() { return this.isOpen && this.mode === '3d' && this.relief.ready; }

  update(dt: number) {
    if (!this.isOpen) return; this.clock += dt; const v = this.view, g = this.goal;
    if (g) { const k = 1 - Math.exp(-dt * 9); v.x += (g.x - v.x) * k; v.z += (g.z - v.z) * k; v.mpp *= Math.pow(g.mpp / v.mpp, k); this.dirty = true; if (Math.abs(g.mpp / v.mpp - 1) < 0.005 && Math.hypot(g.x - v.x, g.z - v.z) < v.mpp) { Object.assign(v, g); this.goal = undefined; this.auto(); } }
    if (this.atlasSeen !== this.d.atlas.version) { this.atlasSeen = this.d.atlas.version; this.dirty = true; } if (this.clock > 0.25) this.dirty = true; if (!this.dirty && this.mode !== '3d') return; this.dirty = false; this.clock = 0; this.draw();
  }

  private draw() {
    const { c, view: v, d } = this, dpr = this.size(), three = this.mode === '3d', p = d.position.state; this.hits = []; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height); let to: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean };
    if (three) { this.relief.update(v.w, v.h, (x, z) => this.seen(x, z)); if (!this.relief.ready) { c.fillStyle = '#cfc6ae'; c.fillRect(0, 0, 9999, 9999); } to = (x, y, z) => this.relief.project(x, y, z); }
    else { v.up = 0; c.fillStyle = '#d6cdb6'; c.fillRect(0, 0, this.canvas.width, this.canvas.height); d.atlas.draw(c, v, dpr, this.layer); to = (x, _y, z) => ({ ...v.toScreen(x, z), ok: true }); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const mpp = three ? (this.relief.dist * 0.77) / v.h : v.mpp, on = (s: { x: number; y: number; ok: boolean }, m = 20) => s.ok && s.x > -m && s.y > -m && s.x < v.w + m && s.y < v.h + m, boxes: [number, number, number, number][] = [];
    const label = (t: string, x: number, y: number, size: number, color = INK, force = false) => { c.font = `600 ${size}px ${SERIF}`; const w = c.measureText(t).width / 2 + 3, b: [number, number, number, number] = [x - w, y - size * 0.7, x + w, y + size * 0.7]; if (!force && boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return false; boxes.push(b); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(242,233,208,.88)'; c.strokeText(t, x, y); c.fillStyle = color; c.fillText(t, x, y); return true; };
    if (!three && mpp < 4 && this.filters.has('buildings') && this.layer === 'surface') this.buildings(dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // names of the land: first to keep their place free, and again above the symbols
    const prog = this.d.mapping.known.progress(); const names = () => { if (mpp > 5) REGIONS.forEach((r, i) => { const open = !d.fog.enabled || d.mapping.known.regionState(prog[i]) !== 'undiscovered', s = to(r.x, 500, r.z + 350); if (!on(s, 90)) return; if (open) { const size = Math.max(10, Math.min(15, v.h / 30)), words = r.name.split(' '), cut = Math.ceil(words.length / 2); label(words.slice(0, cut).join(' '), s.x, s.y - size * 0.55, size, r.ink, true); label(words.slice(cut).join(' '), s.x, s.y + size * 0.55, size, r.ink, true); } else label('Undiscovered', s.x, s.y, 14, '#8b806a', true); }); }; names();
    if (mpp < 9 && !three) { for (const l of LAKES) { const s = to(l.x, 0, l.z); if (on(s) && this.seen(l.x, l.z) && l.r / mpp > 24) label(l.name, s.x, s.y, 12, l.fluid === 'lava' ? '#8c2f16' : '#2d5a72'); } for (const r of RIVERS) { const q = r.pts[Math.floor(r.pts.length / 2)], s = to(q[0], 0, q[1]); if (on(s) && this.seen(q[0], q[1])) label(r.name, s.x, s.y, 12, r.fluid === 'lava' ? '#8c2f16' : '#2d5a72'); } }
    if (d.nav.route) { if (!three) drawRoute(c, v, d.nav.route, d.nav.leg, p); else this.route3d(to); }
    if (mpp < 5) this.small(to, on, mpp);
    for (const f of d.friends()) { const s = to(f.x, f.y, f.z); if (!this.filters.has('travellers') || !on(s)) continue; c.beginPath(); c.arc(s.x, s.y, 5, 0, 6.3); c.fillStyle = '#4f9be0'; c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.fill(); c.stroke(); label(f.name, s.x, s.y + 14, 12); this.hits.push({ ...s, r: 12, p: { kind: 'player', f } }); }
    // landmarks: closest to the chosen layer on top
    const L = d.registry.all.filter((l) => (d.registry.visible(l) || !d.fog.enabled) && this.filters.has(GROUP[l.category])).sort((a, b) => Number(a.layer === this.layer) - Number(b.layer === this.layer));
    for (const l of L) { const s = to(l.x, l.y, l.z); if (!on(s)) continue; const sel = this.picked?.kind === 'landmark' && this.picked.l === l; if (three) { const g = to(l.x, this.relief.height(l.x, l.z), l.z); c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(g.x, g.y); c.lineTo(g.x, g.y - 14); c.strokeStyle = 'rgba(38,36,31,.6)'; c.lineWidth = 1; c.stroke(); } c.globalAlpha = l.layer === this.layer || three || sel ? 1 : 0.45; drawIcon(c, l.category, s.x, s.y - (three ? 14 : 0), d.registry.state(l) === 'reached', mpp > 10 ? 0.72 : 1, sel); this.hits.push({ x: s.x, y: s.y - (three ? 14 : 0), r: 13, p: { kind: 'landmark', l } }); c.globalAlpha = 1; }
    for (const l of [...L].reverse()) { if (mpp > 14 && l.category !== 'settlement' && l.category !== 'sacred') continue; const s = to(l.x, l.y, l.z); if (on(s) && (l.layer === this.layer || three)) label(l.name, s.x, s.y + (three ? 6 : mpp > 10 ? 15 : 19), mpp > 10 ? 11 : 13); }
    names();
    const k = this.picked; if (k?.kind === 'point') { const a = this.at(k), s = to(a.x, a.y, a.z); c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.arc(s.x, s.y, 8, 0, 6.3); c.moveTo(s.x - 13, s.y); c.lineTo(s.x + 13, s.y); c.moveTo(s.x, s.y - 13); c.lineTo(s.x, s.y + 13); c.stroke(); }
    const w = d.way.current; if (w) { const s = to(w.x, w.y, w.z); if (s.ok) { drawWaypoint(c, s.x, s.y, 1.15); } }
    const s = to(p.x, p.y, p.z), up = three ? this.relief.up : 0; if (s.ok) drawPlayer(c, s.x, s.y, d.direction.state.facing - up, d.direction.state.facing - up, 1.25);
    if (!three) this.scale(mpp); else { c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `13px ${SERIF}`; c.fillStyle = INK; c.fillText(`Heights ×${TALLER}. North is ${Math.round((360 - (((up % 360) + 360) % 360)) % 360)}° from the top.`, 14, v.h - 46); } this.info();
  }
  private info() { const p = this.d.position.state, h = this.d.direction.state, g = this.d.nav.guidance, w = this.d.way.current; this.el('map-info').textContent = `${p.region}, ${p.zone} · X ${f1(p.x)}  Y ${f1(p.y)}  Z ${f1(p.z)} · facing ${Math.round(h.facing) % 360}° ${compassName(h.facing)} · elevation ${f1(p.y)} m · ${p.layer}${w ? ` · to ${w.name}: ${metres(g.distance)} straight, ${metres(g.remaining)} by route` : ''}`; }
  private route3d(to: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean }) { const r = this.d.nav.route!, c = this.c, p = this.d.position.state; c.beginPath(); let pen = false; for (const q of [p, ...r.points.slice(this.d.nav.leg)]) { const s = to(q.x, q.y + 6, q.z); if (!s.ok) { pen = false; continue; } if (pen) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); pen = true; } c.lineJoin = 'round'; c.strokeStyle = 'rgba(255,246,224,.85)'; c.lineWidth = 5; c.stroke(); c.strokeStyle = RED; c.lineWidth = 2.5; c.stroke(); }
  private buildings(dpr: number) { const { c, view: v } = this, R = (Math.hypot(v.w, v.h) * v.mpp) / 2; v.apply(c, dpr); c.lineWidth = Math.max(0.5, v.mpp); for (const s of this.d.chunks.footprints(v.x - R, v.z - R, v.x + R, v.z + R)) { if (!this.seen(s.x, s.z)) continue; c.save(); c.translate(s.x, s.z); c.beginPath(); if (s.hz === undefined) c.arc(0, 0, s.r, 0, 6.3); else { c.rotate(-s.yaw!); c.rect(-s.r, -s.hz, s.r * 2, s.hz * 2); } c.fillStyle = s.hz === undefined ? '#8d877b' : '#8a4b34'; c.strokeStyle = INK; c.fill(); c.stroke(); if (s.hz !== undefined) { c.beginPath(); c.moveTo(-s.r, 0); c.lineTo(s.r, 0); c.stroke(); } c.restore(); } }
  /** people, beasts and resources: the same spawn table that fills the world */
  private small(to: (x: number, y: number, z: number) => { x: number; y: number; ok: boolean }, on: (s: { x: number; y: number; ok: boolean }, m?: number) => boolean, mpp: number) {
    const { c, view: v, d } = this, t = d.time(), o = { x: 0, y: 0, z: 0, heading: 0, speed: 0 }, three = this.mode === '3d', cx = three ? this.relief.x : v.x, cz = three ? this.relief.z : v.z, E: Entity[] = this.filters.has('npcs') ? NPC_LIST.filter((e) => this.seen(e.x, e.z)) : [];
    if (mpp < 4 && this.layer === 'surface' && (this.filters.has('monsters') || this.filters.has('resources'))) { const rx = Math.min(2200, (v.w / 2) * mpp), rz = Math.min(2200, (v.h / 2) * mpp), a = worldToChunk(cx - rx, cz - rz), b = worldToChunk(cx + rx, cz + rz), taken = d.entities()?.taken, now = performance.now(); let fresh = 0; for (let j = a.cz; j <= b.cz; j++) for (let i = a.cx; i <= b.cx; i++) { if (!chunkInWorld(i, j) || !this.seen((i + 0.5) * CHUNK, (j + 0.5) * CHUNK)) continue; const k = `${i},${j}`; let s = this.spawned.get(k); if (!s) { if (fresh++ > 60) { this.dirty = true; continue; } this.spawned.set(k, (s = chunkSpawns(i, j))); } for (const e of s) if (this.filters.has(e.kind === 'monster' ? 'monsters' : 'resources') && !(now - (taken?.get(e.id) ?? -1e9) < 240000)) E.push(e); } }
    for (const e of E) { entityAt(e, t, o); const s = to(o.x, o.y, o.z); if (!on(s)) continue; const r = e.kind === 'npc' ? 5 : 4; c.beginPath(); if (e.kind === 'resource') { c.moveTo(s.x, s.y - r); c.lineTo(s.x + r, s.y); c.lineTo(s.x, s.y + r); c.lineTo(s.x - r, s.y); c.closePath(); } else c.arc(s.x, s.y, r, 0, 6.3); c.fillStyle = e.kind === 'npc' ? '#e0ab2e' : e.kind === 'monster' ? RED : JADE; c.strokeStyle = this.picked?.kind === 'entity' && this.picked.e.id === e.id ? INK : '#fff6e0'; c.lineWidth = 1.5; c.fill(); c.stroke(); this.hits.push({ x: s.x, y: s.y, r: 10, p: { kind: 'entity', e } }); }
  }
  private scale(mpp: number) { const { c, view: v } = this, n = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].findLast((q) => q / mpp < 150) ?? 10, w = n / mpp, x = 14, y = v.h - 46; c.fillStyle = INK; c.fillRect(x, y, w, 2); c.fillRect(x, y - 5, 1.5, 7); c.fillRect(x + w, y - 5, 1.5, 7); c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `13px ${SERIF}`; c.fillText(metres(n), x + 5, y - 5); c.textAlign = 'center'; c.fillStyle = RED; c.fillText('N', x + w + 24, y - 9); c.beginPath(); c.moveTo(x + w + 24, y - 34); c.lineTo(x + w + 29, y - 20); c.lineTo(x + w + 24, y - 23); c.lineTo(x + w + 19, y - 20); c.fill(); }
}
