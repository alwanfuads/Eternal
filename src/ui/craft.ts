import { RECIPES, STATIONS, type Recipe, type Station, type Workshop } from '../game/craft.ts';
import { about, type Inventory, type Stuff } from '../game/inventory.ts';
import { CLOSE } from './controls.ts';
import { frame, glyph, image, product, station } from './icons.ts';

const LOCK = 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13zM12 14.5v2', DONE = 'M5 12.5l4.500 4.500L19 7.500';
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, look: string, html = '') => { const e = document.createElement(tag); e.className = look; e.innerHTML = html; return e; };

/** Tools & Equipment: where, what, and out of which materials. */
export class Craft {
  open = false;
  onToggle?: (open: boolean) => void;
  onMade?: (r: Recipe) => void;
  private panel = make('div', 'fixed inset-0 z-30 hidden bg-linear-to-br from-[#123c6b] via-[#175a78] to-[#1c6a5e] [&.open]:grid craft-grid');
  private at: Station = 'hand';
  private tab = '';
  private picked: Recipe = RECIPES[0];

  constructor(private shop: Workshop, private items: Inventory) {
    const p = this.panel;
    p.id = 'craft'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Tools & Equipment');
    p.innerHTML = `<nav class="rail flex flex-col items-center gap-2 overflow-y-auto bg-black/15 px-3 pt-(--t) pb-3 pl-(--l) [grid-area:rail] [scrollbar-width:none] small:gap-1 small:px-1.5" aria-label="Facilities"></nav>
      <section class="flex min-h-0 flex-col gap-3 px-3 pt-(--t) [grid-area:list] small:gap-2"><div class="tabs flex shrink-0 gap-3 border-b border-white/35 pb-2.5 small:pb-1.5 narrow:pr-14"></div><div class="list min-h-0 grow overflow-y-auto overscroll-contain px-1 pt-1 pb-4 [scrollbar-width:thin]"></div></section>
      <section class="detail flex min-h-0 flex-col items-center gap-3 overflow-y-auto px-6 pt-[calc(var(--t)+76px)] pr-(--r) pb-[max(14px,env(safe-area-inset-bottom))] [grid-area:detail] small:gap-2 small:px-3 small:pt-[calc(var(--t)+52px)] narrow:bg-black/20 narrow:pt-3" aria-live="polite"></section>
      <div class="absolute top-(--t) right-(--r) z-10">${CLOSE}</div>`;
    p.querySelector<HTMLElement>('.close')!.onclick = () => this.toggle(false);
    addEventListener('keydown', (e) => { if (this.open && (e.code === 'Escape' || e.code === 'KeyZ')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.body.append(p);
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open; this.panel.classList.toggle('open', open); document.body.classList.toggle('crafting', open); this.draw(); this.onToggle?.(open);
  }

  draw() {
    if (!this.open) return;
    const $ = (s: string) => this.panel.querySelector<HTMLElement>(s)!, here = RECIPES.filter((r) => r.station === this.at), tabs = [...new Set(here.map((r) => r.tab))];
    if (!tabs.includes(this.tab)) this.tab = tabs[0];
    const shown = here.filter((r) => r.tab === this.tab);
    if (!shown.includes(this.picked)) this.picked = shown[0];
    $('.rail').replaceChildren(...(Object.keys(STATIONS) as Station[]).map((s) => {
      const has = this.shop.has(s), b = make('button', `bracket relative grid size-16 shrink-0 place-items-center small:size-13 ${s === this.at ? 'on' : ''}`, `<span class="${has ? '' : 'opacity-45'}">${station(s, 'size-13 small:size-10')}</span>${has ? '' : `<span class="absolute right-1 bottom-1">${glyph(LOCK, 'size-4', 'icon text-white')}</span>`}`);
      b.dataset.station = s; b.title = STATIONS[s].name; b.setAttribute('aria-label', has ? b.title : `${b.title}, not built yet`); b.setAttribute('aria-pressed', String(s === this.at));
      b.onclick = () => { this.at = s; this.draw(); $('.list').scrollTop = 0; };
      return b;
    }));
    $('.tabs').replaceChildren(...tabs.map((t) => {
      const b = make('button', `grid size-16 place-items-center rounded-full text-sm leading-tight small:size-13 small:text-[.65rem] ${t === this.tab ? 'bg-linear-to-b from-[#66b6de] to-[#2f78b8] ring-2 ring-[#b4e2f5] ring-inset' : 'bg-black/45 text-white/75'}`);
      b.textContent = t; b.setAttribute('aria-pressed', String(t === this.tab)); b.onclick = () => { this.tab = t; this.draw(); $('.list').scrollTop = 0; };
      return b;
    }));
    const list = $('.list'), top = list.scrollTop;
    list.replaceChildren(...[...new Set(shown.map((r) => r.section))].flatMap((s) => {
      const grid = make('div', 'mb-4 grid grid-cols-5 gap-3 small:mb-2.5 small:gap-2'); grid.append(...shown.filter((r) => r.section === s).map((r) => this.tile(r)));
      return [make('h3', 'mb-3 border-b border-white/50 pb-1 text-xl small:mb-2 small:text-base', s), grid];
    })); list.scrollTop = top;
    $('.detail').replaceChildren(...this.detail(this.picked));
  }

  private tile(r: Recipe) {
    const locked = this.shop.locks(r).length > 0, owned = this.shop.owns(r), b = make('button', `relative grid aspect-square place-items-center rounded-full ring-3 ${r === this.picked ? 'ring-[#ffd75e] shadow-[0_0_12px_#ffd75e]' : 'ring-[#8a7448]'} ${locked && !owned ? 'bg-[#14161a]' : 'bg-[#4a443c]'}`,
      `<span class="grid size-full place-items-center ${locked && !owned ? 'opacity-45' : ''}">${product(r)}</span>${owned ? `<span class="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-[#2f9e6a] small:size-5">${glyph(DONE, 'size-4', 'icon text-white')}</span>` : locked ? `<span class="absolute">${glyph(LOCK, 'size-8 small:size-6', 'icon text-[#e8e2d4]')}</span>` : ''}`);
    b.dataset.recipe = r.id; b.title = r.name; b.setAttribute('aria-label', `${r.name}${owned ? ', made' : locked ? ', locked' : ''}`); b.setAttribute('aria-pressed', String(r === this.picked));
    b.onclick = () => { this.picked = r; this.draw(); };
    return b;
  }

  private detail(r: Recipe) {
    const locks = this.shop.locks(r), owned = this.shop.owns(r), head = make('div', 'flex w-full max-w-md items-center gap-4 small:gap-3', `<span class="grid size-24 shrink-0 place-items-center rounded-full bg-[radial-gradient(#7a6a3c,#3b362c)] small:size-16">${product(r)}</span><div class="min-w-0"><h2 class="text-2xl leading-tight text-[#ffe05c] small:text-lg">${r.name}${r.makes && r.makes[1] > 1 ? ` ×${r.makes[1]}` : ''}</h2><p class="leading-snug small:text-sm">${r.about}</p></div>`);
    const needs = make('ul', 'flex flex-wrap justify-center gap-4 small:gap-2.5', (Object.entries(r.needs) as [Stuff, number][]).map(([k, n]) => {
      const have = this.items.of(k);
      return `<li class="w-18 text-center text-sm leading-tight small:w-15 small:text-xs"><span class="mx-auto grid size-15 place-items-center rounded-md bg-linear-to-b ring-2 ring-inset small:size-12 ${frame(k)}">${image(k)}</span><b class="mt-1 block font-semibold tabular-nums ${have < n ? 'text-[#ff8a78]' : 'text-[#9df0b4]'}">${have}/${n}</b>${about(k).name}</li>`;
    }).join(''));
    const out: HTMLElement[] = [head, needs];
    if (owned) out.push(make('p', 'text-[#9df0b4]', r.gear ? 'Made. The best of each kind is always in use.' : 'Built. It goes wherever you go.'));
    else if (locks.length) out.push(make('p', 'text-center text-[#ff9a88] small:text-sm', `Meet the following criteria to unlock<span class="mt-1 block text-[#ffe9a0]">${locks.join('<br>')}</span>`));
    else {
      const b = make('button', 'make btn-main min-w-36 text-lg small:min-h-11 small:text-base'); b.textContent = r.builds ? 'Build' : 'Craft'; b.disabled = !this.shop.enough(r);
      b.onclick = () => { if (this.shop.make(r)) { this.onMade?.(r); this.draw(); this.panel.querySelector<HTMLElement>('.make')?.focus({ preventScroll: true }); } };
      out.push(b); if (b.disabled) out.push(make('p', 'text-center text-sm text-white/80', this.hint(r)));
    }
    return out;
  }

  /** where to find the first thing that is missing */
  private hint(r: Recipe) { const k = (Object.entries(r.needs) as [Stuff, number][]).find(([s, n]) => this.items.of(s) < n); return k ? `${about(k[0]).name}: ${about(k[0]).about}` : ''; }
}
