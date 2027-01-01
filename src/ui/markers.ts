import type { Category } from '../world/landmarks.ts';
import type { Route } from '../world/path.ts';
import type { MapView } from '../world/coords.ts';

export const INK = '#26241f', GOLD = '#a8792c', PAPER = '#efe4c8', RED = '#b23a2a', JADE = '#2f7d64';
export const SERIF = '"Noto Serif SC","Songti SC","Noto Serif CJK SC",Georgia,serif';
const ICON: Record<Category, (c: CanvasRenderingContext2D) => void> = {
  sacred: (c) => { c.moveTo(0, -8); c.lineTo(2.4, -2.4); c.lineTo(8, 0); c.lineTo(2.4, 2.4); c.lineTo(0, 8); c.lineTo(-2.4, 2.4); c.lineTo(-8, 0); c.lineTo(-2.4, -2.4); },
  settlement: (c) => { c.moveTo(-8, -1); c.quadraticCurveTo(-3, -3, 0, -8); c.quadraticCurveTo(3, -3, 8, -1); c.lineTo(5, -1); c.lineTo(5, 6); c.lineTo(-5, 6); c.lineTo(-5, -1); },
  sect: (c) => { c.moveTo(-3, 7); c.lineTo(-3, -1); c.lineTo(-6, -1); c.lineTo(0, -8); c.lineTo(6, -1); c.lineTo(3, -1); c.lineTo(3, 7); },
  dungeon: (c) => { c.moveTo(-6, 7); c.lineTo(-6, -1); c.arc(0, -1, 6, Math.PI, 0); c.lineTo(6, 7); c.lineTo(3, 7); c.lineTo(3, 0); c.arc(0, 0, 3, 0, Math.PI, true); c.lineTo(-3, 7); },
  cave: (c) => { c.moveTo(-7, 6); c.quadraticCurveTo(-6, -7, 0, -7); c.quadraticCurveTo(6, -7, 7, 6); c.lineTo(3, 6); c.quadraticCurveTo(3, -1, 0, -1); c.quadraticCurveTo(-3, -1, -3, 6); },
  summit: (c) => { c.moveTo(-8, 6); c.lineTo(-2, -7); c.lineTo(1, -1); c.lineTo(3, -4); c.lineTo(8, 6); },
  nature: (c) => { c.moveTo(0, -8); c.quadraticCurveTo(7, 1, 4, 5); c.quadraticCurveTo(0, 9, -4, 5); c.quadraticCurveTo(-7, 1, 0, -8); },
  ruin: (c) => { c.rect(-7, -5, 3.4, 11); c.rect(-1.7, -7, 3.4, 13); c.rect(3.6, -2, 3.4, 8); },
  sky: (c) => { c.moveTo(-8, -2); c.quadraticCurveTo(0, -6, 8, -2); c.quadraticCurveTo(3, 1, 0, 8); c.quadraticCurveTo(-3, 1, -8, -2); },
  portal: (c) => { c.arc(0, 0, 7, 0, 6.3); c.moveTo(4, 0); c.arc(0, 0, 4, 0, 6.3, true); },
};
/** seal-like symbol: filled when reached, outlined when only seen */
export function drawIcon(c: CanvasRenderingContext2D, cat: Category, x: number, y: number, reached: boolean, k = 1, on = false) {
  c.save(); c.translate(x, y); c.scale(k, k); c.beginPath(); c.arc(0, 0, 11.5, 0, 6.3); c.fillStyle = on ? RED : reached ? 'rgba(239,228,200,.94)' : 'rgba(239,228,200,.6)'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = on ? '#fff3d8' : GOLD; c.stroke(); c.beginPath(); ICON[cat](c); c.closePath(); if (reached || on) { c.fillStyle = on ? '#fff3d8' : INK; c.fill('evenodd'); } else { c.strokeStyle = INK; c.stroke(); } c.restore();
}
/** `heading` relative to the top of the map, degrees */
export function drawPlayer(c: CanvasRenderingContext2D, x: number, y: number, heading: number, view: number, k = 1) {
  c.save(); c.translate(x, y); c.save(); c.rotate((view * Math.PI) / 180); const g = c.createRadialGradient(0, 0, 0, 0, 0, 34 * k); g.addColorStop(0, 'rgba(178,58,42,.42)'); g.addColorStop(1, 'rgba(178,58,42,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 34 * k, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); c.fill(); c.restore();
  c.rotate((heading * Math.PI) / 180); c.scale(k, k); c.beginPath(); c.moveTo(0, -10); c.lineTo(6.5, 7.5); c.lineTo(0, 4); c.lineTo(-6.5, 7.5); c.closePath(); c.fillStyle = RED; c.strokeStyle = '#fff6e0'; c.lineWidth = 1.8; c.stroke(); c.fill(); c.restore();
}
export function drawWaypoint(c: CanvasRenderingContext2D, x: number, y: number, k = 1) { c.save(); c.translate(x, y); c.scale(k, k); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-3, -7, -8, -9, -8, -15); c.arc(0, -15, 8, Math.PI, 0); c.bezierCurveTo(8, -9, 3, -7, 0, 0); c.fillStyle = RED; c.strokeStyle = '#fff3d8'; c.lineWidth = 1.5; c.stroke(); c.fill(); c.beginPath(); c.arc(0, -15, 3, 0, 6.3); c.fillStyle = '#fff3d8'; c.fill(); c.restore(); }
/** the rest of the route, from the player onwards */
export function drawRoute(c: CanvasRenderingContext2D, v: MapView, r: Route, leg: number, from: { x: number; z: number }, width = 3) {
  c.beginPath(); const s = v.toScreen(from.x, from.z); c.moveTo(s.x, s.y); for (let i = leg; i < r.points.length; i++) { const p = v.toScreen(r.points[i].x, r.points[i].z); c.lineTo(p.x, p.y); } c.lineJoin = c.lineCap = 'round'; c.strokeStyle = 'rgba(255,246,224,.85)'; c.lineWidth = width + 2.5; c.stroke(); c.strokeStyle = r.mode === 'fly' ? '#2b6f9a' : RED; c.lineWidth = width; c.setLineDash(r.mode === 'fly' ? [7, 6] : []); c.stroke(); c.setLineDash([]);
}
export const metres = (d: number) => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(d < 10000 ? 2 : 1)} km`);
export const clock = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
export const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))} m`;
