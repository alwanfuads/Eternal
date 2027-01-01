import type { CameraRig } from '../render/cameraRig.ts';
import type { MoveInput } from './player.ts';

export type Action = 'hit' | 'art0' | 'art1' | 'art2' | 'art3' | 'chat' | 'mood0' | 'mood1' | 'mood2' | 'mood3' | 'mood4' | 'mood5' | 'pet' | 'bag' | 'craft' | 'quest' | 'shop' | 'info' | 'party' | 'voice' | 'mute' | 'home' | 'use' | 'fly' | 'ride' | 'run' | 'map' | 'minimap' | 'in' | 'out' | 'menu' | 'dev' | 'close';
const KEYS: Record<string, Action> = { KeyE: 'use', KeyX: 'fly', KeyR: 'ride', KeyJ: 'hit', KeyF: 'art0', KeyH: 'art1', KeyY: 'art2', KeyU: 'art3', KeyT: 'chat', KeyG: 'pet', KeyB: 'bag', KeyI: 'bag', KeyZ: 'craft', KeyQ: 'quest', KeyO: 'shop', KeyK: 'info', KeyL: 'party', KeyV: 'voice', Digit0: 'mute', Digit1: 'mood0', Digit2: 'mood1', Digit3: 'mood2', Digit4: 'mood3', Digit5: 'mood4', Digit6: 'mood5', KeyM: 'map', KeyN: 'minimap', Equal: 'in', Minus: 'out', Escape: 'close', F3: 'dev', Backquote: 'dev', KeyP: 'menu' };
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');

/** Keyboard, mouse and touch turned into one movement wish. The left part of the screen is a stick that appears under the thumb. */
export class Input {
  readonly move: MoveInput = { x: 0, y: 0, run: false, jump: false, down: false }; enabled = false; /** run button of the touch controls */ running = false;
  private keys = new Set<string>(); private press = { jump: false, down: false, hit: false }; private stick?: { id: number; x: number; y: number; dx: number; dy: number }; private turns = new Map<number, { x: number; y: number }>(); private gap = 0; private moved = 0;
  constructor(view: HTMLElement, pad: HTMLElement, rig: CameraRig, act: (a: Action) => void) {
    addEventListener('keydown', (e) => { if (typing() || document.querySelector('dialog[open]')) return; const a = KEYS[e.code]; if (a && !e.repeat && !e.ctrlKey && !e.metaKey) { if (e.code === 'F3') e.preventDefault(); act(a); } if (e.code === 'Space' || e.code.startsWith('Arrow')) { if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); e.preventDefault(); } this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => this.release());
    const knob = pad.firstElementChild as HTMLElement, drawStick = () => { const s = this.stick; pad.classList.toggle('on', !!s); if (s) { pad.style.transform = `translate(${s.x}px,${s.y}px)`; knob.style.transform = `translate(${s.dx * 44}px,${s.dy * 44}px)`; } };
    view.addEventListener('pointerdown', (e) => { if (!this.enabled) return; view.setPointerCapture(e.pointerId); if (e.pointerType === 'touch' && !this.stick && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.28) { this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; drawStick(); } else this.turns.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.gap = 0; this.moved = 0; if (e.pointerType === 'mouse' && e.button === 2) act('art0'); });
    view.addEventListener('pointermove', (e) => {
      const s = this.stick; if (s?.id === e.pointerId) { let x = (e.clientX - s.x) / 52, y = (e.clientY - s.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } s.dx = x; s.dy = y; drawStick(); return; }
      const t = this.turns.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; this.moved += Math.hypot(dx, dy);
      if (this.turns.size > 1) { const [a, b] = [...this.turns.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.gap) rig.zoom(this.gap / Math.max(20, d)); this.gap = d; } else { const k = e.pointerType === 'touch' ? 0.3 : 0.22; rig.look(dx * k, -dy * k * 0.8); }
    });
    const end = (e: PointerEvent) => { if (this.stick?.id === e.pointerId) { this.stick = undefined; drawStick(); } else if (this.turns.has(e.pointerId) && e.type === 'pointerup' && e.pointerType === 'mouse' && e.button === 0 && this.moved < 6) act('hit'); this.turns.delete(e.pointerId); this.gap = 0; }; view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    view.addEventListener('wheel', (e) => { e.preventDefault(); rig.zoom(Math.exp(Math.sign(e.deltaY) * 0.12)); }, { passive: false }); view.addEventListener('contextmenu', (e) => e.preventDefault());
    document.querySelectorAll<HTMLElement>('[data-hold]').forEach((b) => { const k = b.dataset.hold as 'jump' | 'down' | 'hit'; b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); this.press[k] = true; if (k === 'hit') act('hit'); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { this.press[k] = false; }); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  }
  private release() { this.keys.clear(); this.press.jump = this.press.down = this.press.hit = false; }
  /** attack kept pressed */ get held() { return this.press.hit || this.keys.has('KeyJ'); }
  read(): MoveInput {
    const m = this.move, k = this.keys, on = (...c: string[]) => c.some((x) => k.has(x)); if (!this.enabled) { m.x = m.y = 0; m.run = m.jump = m.down = false; return m; }
    m.x = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0); m.y = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0);
    if (this.stick) { m.x = this.stick.dx; m.y = -this.stick.dy; } m.run = this.stick ? Math.hypot(this.stick.dx, this.stick.dy) > 0.92 : this.running !== on('ShiftLeft', 'ShiftRight'); m.jump = on('Space') || this.press.jump; m.down = on('KeyC', 'ControlLeft') || this.press.down; return m;
  }
}
