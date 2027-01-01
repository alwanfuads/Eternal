const $ = (id: string) => document.getElementById(id)!;
const TIPS = ['Spirit Gates link every region. Step up to one and choose a destination.', 'Open the map and tap any location to plot a route.', 'Mounts run faster on roads. Flying mounts ignore them.', 'Glowing Spirit Blossoms hide rare items.', 'Every region has its own weather, light and wildlife.', 'Strike trees and rocks to gather crafting materials.', 'Emotes and voice lines are one tap away, bottom left.'];
/** each letter rises on its own; a screen reader gets the whole word */
const letters = (t: string) => { let n = 0; return t.split(' ').map((w) => `<span class="word" aria-hidden="true">${[...w].map((c) => `<b style="--i:${n++}">${c}</b>`).join('')}</span>`).join(' '); };

/**
 * The cinematic curtain in front of everything that takes time. All of its motion is transform and opacity, which the
 * compositor of the browser animates by itself, so it keeps moving while the world is being built.
 */
export class Loading {
  private root = $('boot'); private top = 0; private tip = Math.floor(Math.random() * TIPS.length); private timer = 0;
  constructor() { this.cycle(); }

  /** resolves once the curtain is closed */
  show(scene: 'realm' | 'valley', over: string, title: string, status: string) {
    const r = this.root; r.hidden = false; r.dataset.scene = scene; $('over').textContent = over; const h = $('boot-title'); h.setAttribute('aria-label', title); h.innerHTML = letters(title);
    this.top = 0; this.progress(0, status); void r.offsetWidth; r.classList.remove('gone'); this.cycle(); return new Promise<void>((ok) => { setTimeout(ok, 650); });
  }
  /** another place than announced */
  rename(title: string) { const h = $('boot-title'); if (h.getAttribute('aria-label') === title) return; h.setAttribute('aria-label', title); h.innerHTML = letters(title); }
  /** never runs backwards */
  progress(f: number, status?: string) { this.top = Math.max(this.top, Math.min(1, f)); ($('progress').firstElementChild as HTMLElement).style.transform = `scaleX(${this.top})`; $('percent').textContent = `${Math.round(this.top * 100)}%`; if (status) $('status').textContent = status; }
  fail(text: string) { this.root.classList.remove('gone'); this.root.hidden = false; $('status').textContent = text; $('retry').hidden = false; $('retry').onclick = () => location.reload(); }
  hide() { this.progress(1); this.root.classList.add('gone'); clearInterval(this.timer); setTimeout(() => { if (this.root.classList.contains('gone')) this.root.hidden = true; }, 1100); }

  private cycle() { clearInterval(this.timer); const el = $('tip'), next = () => { el.textContent = TIPS[this.tip++ % TIPS.length]; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }; next(); this.timer = window.setInterval(next, 5200); }
}
