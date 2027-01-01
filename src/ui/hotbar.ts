import { ITEMS, SLOTS, type Inventory, type Item } from '../game/inventory.ts';
import { G, TIER, glyph, picture } from './icons.ts';

const CELLS = 8;

/** The round slots at the bottom: a tap uses the item, or picks it while the bag is open. Then the bag. */
export class Hotbar {
  onPick?: (i: Item) => void;
  onBag?: () => void;
  private bar = document.createElement('nav');
  private cells: HTMLElement[] = [];

  constructor(private items: Inventory) {
    const b = this.bar, round = 'relative grid size-13 shrink-0 place-items-center rounded-full small:size-10';
    b.id = 'hotbar'; b.setAttribute('aria-label', 'Quick items');
    b.className = 'fixed bottom-[max(8px,env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 gap-2 off:invisible small:gap-1.5';
    b.innerHTML = Array.from({ length: CELLS }, (_, k) => `<button class="cell ${round} bg-black/50 ring-2 ring-white/25 ring-inset disabled:cursor-default ${k >= SLOTS.length ? 'narrow:hidden' : ''}"></button>`).join('')
      + `<button id="bag-open" class="orb ${round} ring-[#e8584a]" aria-label="Bag" title="Bag (B)">${glyph(G.pack)}</button>`;
    this.cells = [...b.querySelectorAll<HTMLElement>('.cell')];
    this.cells.forEach((c, k) => { if (SLOTS[k]) c.onclick = () => this.onPick?.(SLOTS[k]); else (c as HTMLButtonElement).disabled = true; });
    b.querySelector<HTMLElement>('#bag-open')!.onclick = () => this.onBag?.();
    document.body.append(b); this.draw();
  }

  draw() {
    this.cells.forEach((c, k) => {
      const i = SLOTS[k]; if (!i) return;
      const n = this.items.of(i);
      c.className = c.className.replace(/ (from|to|ring)-\[#\w+\]| bg-linear-to-b/g, '') + ` bg-linear-to-b ${TIER[i]}`;
      c.style.opacity = n ? '' : '0.45'; c.setAttribute('aria-label', `${ITEMS[i].name}, ${n}`); c.title = ITEMS[i].name;
      c.innerHTML = `${picture(i, 'size-3/5')}<i class="absolute -top-1 -right-1 min-w-5 rounded-full bg-black/80 px-1 text-center text-xs leading-5 text-white not-italic tabular-nums small:min-w-4 small:text-[.65rem] small:leading-4">${n}</i>`;
    });
  }
}
