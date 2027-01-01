import type { EventBus } from '../core/events.ts';
import type { PositionState } from '../managers/PlayerPositionTracker.ts';
import type { NavigationManager } from '../managers/NavigationManager.ts';
import type { WaypointManager } from '../managers/WaypointManager.ts';
import type { CameraTracker } from '../managers/CameraTracker.ts';
import { compassName, turn } from '../world/coords.ts';
import { REGIONS } from '../world/geography.ts';
import { clock, metres, signed } from './markers.ts';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const MOVES: Record<string, string> = { idle: 'Standing', walk: 'Walking', run: 'Running', jump: 'Jumping', fall: 'Falling', climb: 'Climbing', swim: 'Swimming', fly: 'Flying', ride: 'Riding' };
const LAYERS: Record<string, string> = { surface: 'Surface', underground: 'Underground', sky: 'Sky island' };
const set = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };

export function toast(text: string, warn = false) { const d = document.createElement('div'); d.textContent = text; if (warn) d.className = 'warn'; const box = $('toasts'); for (const c of box.children) if (c.textContent === text) c.remove(); box.append(d); while (box.children.length > 3) box.firstChild!.remove(); setTimeout(() => d.remove(), 4200); }

/** Writes the state of the trackers into the page. It never computes positions or directions itself. */
export class Hud {
  private titleEnd = 0; private cam: CameraTracker; private nav: NavigationManager; private way: WaypointManager; private clock = 0; private facing = 0;
  constructor(bus: EventBus, nav: NavigationManager, way: WaypointManager, cam: CameraTracker) {
    this.nav = nav; this.way = way; this.cam = cam;
    bus.on('position', (p) => this.place(p)); bus.on('heading', (h) => { this.facing = h.facing; }); bus.on('toast', (t) => toast(t.text, t.tone === 'warn')); bus.on('routeFailed', (r) => toast(r.reason, true)); bus.on('arrived', (w) => toast(`You have arrived: ${w.name}.`));
    bus.on('region', ({ region: r, first }) => { $('han').textContent = r.han[0]; $('han').style.background = r.ink; this.title(r.han, r.name, first ? r.blurb : ''); }); bus.on('landmark', ({ landmark: l, state }) => { if (state === 'reached') this.title(l.han, l.name, l.description); else toast(`Seen from afar: ${l.name}. Marked on your map.`); });
    bus.on('waypoint', () => this.target(true)); bus.on('route', () => this.target(true)); $('place').onclick = () => { $('detail').hidden = !$('detail').hidden; };
    $('target').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (b?.dataset.do === 'x') way.clear(); else if (b) this.next(); });
    const short = () => document.body.classList.toggle('short', innerHeight < 620 && innerWidth > innerHeight); short(); addEventListener('resize', short);
  }
  title(han: string, name: string, text: string) { const t = $('title'); t.innerHTML = `<b>${esc(han)}</b><span>${esc(name)}</span>${text ? `<p>${esc(text)}</p>` : ''}`; t.classList.add('on'); this.titleEnd = performance.now() + (text ? 5200 : 3200); }
  private next() { const ok = this.nav.routes.filter((r) => r.plan.ok), i = ok.findIndex((r) => r.plan.ok && r.plan.route === this.nav.route); if (ok.length > 1) this.nav.choose(ok[(i + 1) % ok.length].request.label); }
  private place(p: PositionState) {
    set($('region'), p.region); set($('zone'), p.zone); set($('coords'), `X ${p.x.toFixed(1)}  Y ${p.y.toFixed(1)}  Z ${p.z.toFixed(1)}`);
    if (!$('detail').hidden) $('detail').innerHTML = `<dl><dt>Region</dt><dd>${esc(REGIONS[p.regionIndex].name)}</dd><dt>Biome</dt><dd>${esc(p.biome)}</dd><dt>Layer</dt><dd>${LAYERS[p.layer]}</dd><dt>Elevation</dt><dd>${p.y.toFixed(1)} m</dd><dt>Terrain here</dt><dd>${p.ground.toFixed(1)} m</dd><dt>Above ground</dt><dd>${p.above.toFixed(1)} m</dd><dt>Facing</dt><dd>${Math.round(this.facing) % 360}° ${compassName(this.facing)}</dd><dt>Movement</dt><dd>${MOVES[p.movement]}</dd><dt>Chunk</dt><dd>${p.chunk}</dd>${p.nearest ? `<dt>Nearest place</dt><dd>${esc(p.nearest.landmark.name)}<br>${metres(p.nearest.distance)}</dd>` : ''}</dl>`;
  }
  private target(full = false) {
    const w = this.way.current, el = $('target'), g = this.nav.guidance, r = this.nav.route; el.hidden = !w; if (!w) return;
    if (full || !el.firstChild) el.innerHTML = `<button class="x" data-do="x">Stop</button><h3>${esc(w.name)}</h3><div class="turn"><i></i><span></span></div><div class="num"></div>${this.nav.routes.filter((q) => q.plan.ok).length > 1 ? '<div class="row"><button class="plate" data-do="next"></button></div>' : ''}`;
    const a = el.querySelector<HTMLElement>('.turn i')!, d = turn(this.cam.state.heading, g.next); a.style.transform = `rotate(${d.toFixed(0)}deg)`; set(el.querySelector('.turn span')!, `${metres(g.distance)}, ${Math.abs(g.vertical) < 3 ? 'level' : signed(g.vertical)}`);
    set(el.querySelector('.turn + .num')!, r ? `${metres(g.remaining)} by route, about ${clock(g.eta)}` : 'No route, direction only'); const b = el.querySelector('[data-do=next]'); if (b && r) set(b as HTMLElement, `Route: ${r.label}`);
  }
  update(dt: number) { this.clock += dt; if (this.titleEnd && performance.now() > this.titleEnd) { this.titleEnd = 0; $('title').classList.remove('on'); } if (this.clock > 0.15) { this.clock = 0; if (this.way.current) this.target(); } }
}
