import type { EventBus } from '../core/events.ts';
import { load, save } from '../core/storage.ts';
import type { Atlas } from '../render/atlas.ts';
import type { Entities } from '../render/entities.ts';
import { MapView } from '../world/coords.ts';
import { drawIcon, drawPlayer, drawRoute, drawWaypoint, GOLD, INK, JADE, RED, SERIF } from '../ui/markers.ts';
import type { CameraTracker } from './CameraTracker.ts';
import type { DirectionTracker } from './DirectionTracker.ts';
import type { LandmarkRegistry } from './LandmarkRegistry.ts';
import type { NavigationManager } from './NavigationManager.ts';
import type { PlayerPositionTracker } from './PlayerPositionTracker.ts';
import type { WaypointManager } from './WaypointManager.ts';

export type MinimapMode = 'north' | 'player' | 'compass';
export const ZOOMS = [1, 2, 4, 8];
export interface Friend { id: string; name: string; x: number; y: number; z: number }
interface Deps { position: PlayerPositionTracker; direction: DirectionTracker; camera: CameraTracker; registry: LandmarkRegistry; way: WaypointManager; nav: NavigationManager; atlas: Atlas; entities: () => Entities | undefined; friends: () => Iterable<Friend> }

/** Small map drawn in 2D from the atlas pictures. It redraws only when something on it has changed, never the 3D scene. */
export class MinimapManager {
  readonly canvas: HTMLCanvasElement; mode: MinimapMode; zoom: number; readonly view = new MapView(); onMode: (m: MinimapMode) => void = () => {};
  private c: CanvasRenderingContext2D; private d: Deps; private hz: number; private clock = 0; private seen = ''; private soon = true;

  constructor(canvas: HTMLCanvasElement, bus: EventBus, d: Deps, hz: number) {
    this.canvas = canvas; this.c = canvas.getContext('2d')!; this.d = d; this.hz = hz; const s = load<{ mode: MinimapMode; zoom: number }>('eternal.minimap'); this.mode = s?.mode ?? 'north'; this.zoom = ZOOMS.includes(s?.zoom ?? 0) ? s!.zoom : 2;
    for (const e of ['position', 'heading', 'camera', 'waypoint', 'route', 'discovery'] as const) bus.on(e, () => { this.soon = true; });
  }
  setMode(m: MinimapMode) { this.mode = m; this.soon = true; save('eternal.minimap', { mode: m, zoom: this.zoom }); this.onMode(m); }
  cycle() { this.setMode(this.mode === 'north' ? 'player' : this.mode === 'player' ? 'compass' : 'north'); }
  zoomBy(n: number) { this.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(this.zoom) + n))]; this.setMode(this.mode); }

  update(dt: number) {
    this.clock += dt; if (this.clock < 1 / this.hz) return; const mark = `${this.d.atlas.version}`, moving = this.clock > 0.5; if (!this.soon && mark === this.seen && !moving) return;
    this.clock = 0; this.soon = false; this.seen = mark; this.draw();
  }

  private draw() {
    const { c, canvas, view: v, d } = this, dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth; if (!w) return; if (canvas.width !== Math.round(w * dpr)) canvas.width = canvas.height = Math.round(w * dpr);
    const p = d.position.state, face = d.direction.state.facing, cam = d.camera.state.heading; v.w = v.h = w; v.x = p.x; v.z = p.z; v.mpp = this.zoom; v.up = this.mode === 'player' ? face : 0;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.save(); c.beginPath(); c.arc(canvas.width / 2, canvas.width / 2, canvas.width / 2 - 1, 0, 6.3); c.clip();
    if (this.mode === 'compass') { c.fillStyle = 'rgba(239,228,200,.5)'; c.fill(); } else { c.globalAlpha = 0.93; d.atlas.draw(c, v, dpr, p.layer); c.globalAlpha = 1; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); const R = w / 2, inside = (x: number, z: number, pad = 0) => { const s = v.toScreen(x, z), q = Math.hypot(s.x - R, s.y - R); return { ...s, ok: q < R - pad, q }; };
    if (this.mode !== 'compass') {
      if (d.nav.route) drawRoute(c, v, d.nav.route, d.nav.leg, p, 2);
      const E = d.entities(); if (E) for (const l of E.live.values()) { const s = inside(l.x, l.z, 4); if (!s.ok || Math.abs(l.y - p.y) > 60) continue; c.beginPath(); c.arc(s.x, s.y, l.e.kind === 'npc' ? 3 : 2.2, 0, 6.3); c.fillStyle = l.e.kind === 'npc' ? '#f0c04a' : l.e.kind === 'monster' ? RED : JADE; c.strokeStyle = 'rgba(30,26,20,.8)'; c.lineWidth = 0.8; c.fill(); c.stroke(); }
      for (const f of d.friends()) { const s = inside(f.x, f.z, 4); if (!s.ok) continue; c.beginPath(); c.arc(s.x, s.y, 3.4, 0, 6.3); c.fillStyle = '#4f9be0'; c.strokeStyle = '#fff'; c.lineWidth = 1; c.fill(); c.stroke(); }
      for (const l of d.registry.all) { if (!d.registry.visible(l)) continue; const s = inside(l.x, l.z, 9); if (s.ok) drawIcon(c, l.category, s.x, s.y, d.registry.state(l) === 'reached', 0.66); }
    }
    const t = d.way.current; if (t) { const s = inside(t.x, t.z, 10); if (s.ok && this.mode !== 'compass') drawWaypoint(c, s.x, s.y, 0.8); else { const a = Math.atan2(s.y - R, s.x - R); c.save(); c.translate(R + Math.cos(a) * (R - 11), R + Math.sin(a) * (R - 11)); c.rotate(a + Math.PI / 2); c.beginPath(); c.moveTo(0, -7); c.lineTo(5.5, 4); c.lineTo(-5.5, 4); c.closePath(); c.fillStyle = RED; c.strokeStyle = '#fff3d8'; c.lineWidth = 1.2; c.stroke(); c.fill(); c.restore(); } }
    drawPlayer(c, R, R, face - v.up, cam - v.up, this.mode === 'compass' ? 1.5 : 0.95); c.restore(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.beginPath(); c.arc(R, R, R - 1.5, 0, 6.3); c.strokeStyle = 'rgba(168,121,44,.9)'; c.lineWidth = 2; c.stroke(); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [n, h] of (this.mode === 'compass' ? [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]] : [['N', 0]]) as [string, number][]) { const a = ((h - v.up) * Math.PI) / 180, r = R - (this.mode === 'compass' ? 14 : 9), x = R + Math.sin(a) * r, y = R - Math.cos(a) * r; c.font = `700 ${n.length > 1 ? 9 : 12}px ${SERIF}`; if (this.mode !== 'compass') { c.beginPath(); c.arc(x, y, 8, 0, 6.3); c.fillStyle = 'rgba(239,228,200,.95)'; c.fill(); c.strokeStyle = GOLD; c.lineWidth = 1; c.stroke(); } c.fillStyle = n === 'N' ? RED : INK; c.fillText(n, x, y + 0.5); }
  }
}
