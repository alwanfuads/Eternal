import type { EventBus } from '../core/events.ts';
import { compassName, compassPoint, turn } from '../world/coords.ts';
import { metres, signed, GOLD, RED, SERIF } from '../ui/markers.ts';
import type { CameraTracker } from './CameraTracker.ts';
import type { DirectionTracker } from './DirectionTracker.ts';
import type { NavigationManager } from './NavigationManager.ts';
import type { PlayerPositionTracker } from './PlayerPositionTracker.ts';
import type { WaypointManager } from './WaypointManager.ts';

const NAMES: [number, string][] = [[0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW']];
interface Deps { position: PlayerPositionTracker; direction: DirectionTracker; camera: CameraTracker; way: WaypointManager; nav: NavigationManager }

/** Strip at the top of the screen. It shows the direction of the view; the character has its own mark. All angles come from coords.ts. */
export class CompassManager {
  private canvas: HTMLCanvasElement; private text: HTMLElement; private c: CanvasRenderingContext2D; private d: Deps; private soon = true; private clock = 0;
  constructor(canvas: HTMLCanvasElement, text: HTMLElement, bus: EventBus, d: Deps) { this.canvas = canvas; this.text = text; this.c = canvas.getContext('2d')!; this.d = d; for (const e of ['camera', 'heading', 'position', 'waypoint', 'route'] as const) bus.on(e, () => { this.soon = true; }); addEventListener('resize', () => { this.soon = true; }); }
  /** the numbers behind the strip, also for the developer overlay and tests */
  read() { const t = this.d.way.current, g = this.d.nav.guidance; return { view: this.d.camera.state.heading, viewName: compassName(this.d.camera.state.heading), facing: this.d.direction.state.facing, target: t && { name: t.name, bearing: g.bearing, distance: g.distance, vertical: g.vertical } }; }

  update(dt: number) {
    this.clock += dt; if (!this.soon || this.clock < 0.03) return; this.soon = false; this.clock = 0; const { c, canvas } = this, dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return; if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const r = this.read(), span = 150, X = (deg: number) => w / 2 + (turn(r.view, deg) / span) * w; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 4;
    const fade = (x: number) => Math.max(0, 1 - Math.pow(Math.abs(x - w / 2) / (w / 2), 4));
    for (let a = 0; a < 360; a += 15) { const x = X(a); if (x < 0 || x > w || a % 45 === 0) continue; c.globalAlpha = 0.6 * fade(x); c.fillStyle = '#f3e7c9'; c.fillRect(x - 0.5, 11, 1, 6); }
    for (const [a, n] of NAMES) { const x = X(a); if (x < -12 || x > w + 12) continue; c.globalAlpha = fade(x); c.fillStyle = n === 'N' ? '#ff8f74' : '#fbf1d8'; c.font = `700 ${n.length === 1 ? 16 : 11}px ${SERIF}`; c.fillText(n, x, 14); }
    const near = this.d.position.state.nearest; if (near && near.distance < 1500 && near.landmark.id !== this.d.way.current?.id) { const x = X(near.bearing); if (x > 6 && x < w - 6) { c.globalAlpha = 0.95 * fade(x); c.fillStyle = '#e2b765'; c.save(); c.translate(x, 28); c.rotate(Math.PI / 4); c.fillRect(-3, -3, 6, 6); c.restore(); } }
    if (r.target) { const x = Math.max(8, Math.min(w - 8, X(r.target.bearing))); c.globalAlpha = 1; c.fillStyle = RED; c.strokeStyle = '#fff3d8'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, 28, 4.5, 0, 6.3); c.fill(); c.stroke(); }
    // where the character faces
    const f = X(r.facing); if (f > 4 && f < w - 4) { c.globalAlpha = fade(f); c.strokeStyle = '#fbf1d8'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(f - 4, 25); c.lineTo(f, 21); c.lineTo(f + 4, 25); c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = GOLD; c.beginPath(); c.moveTo(w / 2 - 5, 0); c.lineTo(w / 2 + 5, 0); c.lineTo(w / 2, 6); c.fill(); c.shadowBlur = 0;
    const tight = w < 400, near2 = near && !r.target && !tight ? ` · ${near.landmark.name} ${metres(near.distance)} ${compassPoint(near.bearing)}` : '';
    this.text.textContent = `${Math.round(r.view) % 360}° ${r.viewName}` + (r.target ? ` · ${tight ? '' : `${r.target.name}: `}${Math.round(r.target.bearing) % 360}°, ${metres(r.target.distance)}, ${signed(r.target.vertical)}` : near2);
  }
}
