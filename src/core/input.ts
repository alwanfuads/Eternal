import type { CameraRig } from '../render/cameraRig.ts';
import type { MoveInput } from './player.ts';

export type Action = 'use' | 'fly' | 'ride' | 'run' | 'map' | 'minimap' | 'in' | 'out' | 'menu' | 'dev' | 'close';
const KEYS: Record<string, Action> = { KeyE: 'use', KeyF: 'fly', KeyR: 'ride', KeyM: 'map', KeyN: 'minimap', Equal: 'in', Minus: 'out', Escape: 'close', F3: 'dev', Backquote: 'dev', KeyP: 'menu' };
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');

/** Keyboard, mouse and touch turned into one movement wish. The left part of the screen is a stick that appears under the thumb. */
export class Input {
  readonly move: MoveInput = { x: 0, y: 0, run: false, jump: false, down: false }; enabled = false; /** run button of the touch controls */ running = false;
  private keys = new Set<string>(); private held = { jump: false, down: false }; private stick?: { id: number; x: number; y: number; dx: number; dy: number }; private turns = new Map<number, { x: number; y: number }>(); private gap = 0;
  constructor(view: HTMLElement, pad: HTMLElement, rig: CameraRig, act: (a: Action) => void) {
    addEventListener('keydown', (e) => { if (typing()) return; const a = KEYS[e.code]; if (a && !e.repeat && !e.ctrlKey && !e.metaKey) { if (e.code === 'F3') e.preventDefault(); act(a); } if (e.code === 'Space' || e.code.startsWith('Arrow')) { if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); e.preventDefault(); } this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => this.release());
    const knob = pad.firstElementChild as HTMLElement, drawStick = () => { const s = this.stick; pad.classList.toggle('on', !!s); if (s) { pad.style.transform = `translate(${s.x}px,${s.y}px)`; knob.style.transform = `translate(${s.dx * 44}px,${s.dy * 44}px)`; } };
    view.addEventListener('pointerdown', (e) => { if (!this.enabled) return; view.setPointerCapture(e.pointerId); if (e.pointerType === 'touch' && !this.stick && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.28) { this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; drawStick(); } else this.turns.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.gap = 0; });
    view.addEventListener('pointermove', (e) => {
      const s = this.stick; if (s?.id === e.pointerId) { let x = (e.clientX - s.x) / 52, y = (e.clientY - s.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } s.dx = x; s.dy = y; drawStick(); return; }
      const t = this.turns.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
      if (this.turns.size > 1) { const [a, b] = [...this.turns.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.gap) rig.zoom(this.gap / Math.max(20, d)); this.gap = d; } else { const k = e.pointerType === 'touch' ? 0.3 : 0.22; rig.look(dx * k, -dy * k * 0.8); }
    });
    const end = (e: PointerEvent) => { if (this.stick?.id === e.pointerId) { this.stick = undefined; drawStick(); } this.turns.delete(e.pointerId); this.gap = 0; }; view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    view.addEventListener('wheel', (e) => { e.preventDefault(); rig.zoom(Math.exp(Math.sign(e.deltaY) * 0.12)); }, { passive: false }); view.addEventListener('contextmenu', (e) => e.preventDefault());
    document.querySelectorAll<HTMLElement>('[data-hold]').forEach((b) => { const k = b.dataset.hold as 'jump' | 'down'; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); this.held[k] = true; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { this.held[k] = false; }); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  }
  private release() { this.keys.clear(); this.held.jump = this.held.down = false; }
  read(): MoveInput {
    const m = this.move, k = this.keys, on = (...c: string[]) => c.some((x) => k.has(x)); if (!this.enabled) { m.x = m.y = 0; m.run = m.jump = m.down = false; return m; }
    m.x = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0); m.y = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0);
    if (this.stick) { m.x = this.stick.dx; m.y = -this.stick.dy; } m.run = this.running !== on('ShiftLeft', 'ShiftRight'); m.jump = on('Space') || this.held.jump; m.down = on('KeyC', 'ControlLeft') || this.held.down; return m;
  }
}
