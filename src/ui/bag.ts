import type { Stats } from '../core/account.ts';
import { SLOTS, about, isItem, type Inventory, type Item, type Stuff } from '../game/inventory.ts';
import { BEGINNER, CLOSE, VITALS } from './controls.ts';
import { G, frame, glyph, image } from './icons.ts';

const CELLS = 30;
/** what a piece of equipment is, judged by its name in the account; the picture is the empty slot */
type Slot = [label: string, match: RegExp, icon: string];
const WEAR: Record<'Apparel' | 'Armor', Slot[]> = {
  Apparel: [['Hat', /hat|crown|hood|hair/i, 'M4 16c5 2.5 11 2.5 16 0M6.5 15.500C6.5 9 8.5 6 12 6s5.5 3 5.5 9.5'], ['Mask', /mask|veil|glasses/i, 'M4 8c5-2 11-2 16 0-.3 6-2.7 8-5 8-1.5 0-2-1.5-3-1.500S10.5 16 9 16c-2.3 0-4.7-2-5-8zM8 11h2M14 11h2'], ['Top', /robe|dress|shirt|coat|jacket|gown|top/i, 'M8 4L3.5 7.5 6 11l1.5-1v10h9V10l1.5 1 2.5-3.500L16 4c-1 2-7 2-8 0z'], ['Cape', /cape|cloak|scarf/i, 'M8 4h8l3 15c-4-2-5 1-7 1s-3-3-7-1z'], ['Bottom', /pants|skirt|trousers|shoe|boots|sock/i, 'M7 4h10l1 16h-4.500L12 10l-1.5 10H6z'], ['Wings', /wing/i, 'M12 18C6 18 3 13 3 6c4 1 7 4 9 8 2-4 5-7 9-8 0 7-3 12-9 12z']],
  Armor: [['Helmet', /helm/i, 'M5 18v-6a7 7 0 0 1 14 0v6h-4.500v-5h-5v5zM12 5v5'], ['Weapon', /sword|blade|staff|spear|bow|dagger|axe|saber|fan/i, 'M20 4l-1 5-9 9-3-3 9-9zM5 13l6 6M7.5 16.500L4 20'], ['Chest', /armou?r|plate|mail|vest/i, 'M7 4c1.5 2 8.5 2 10 0l3 4-2 3v9H6v-9L4 8zM12 8v12'], ['Shield', /shield/i, 'M12 3.500l7.5 2.500c0 7-2.5 11.5-7.5 14.500C7 17.5 4.5 13 4.5 6z'], ['Gloves', /glove|gauntlet|bracer/i, 'M8 20v-6L5.5 11 7 9.5 9 11V5h2v5V4h2v6V5h2v6V7.500h2V14l-1.5 6z'], ['Charm', /ring|amulet|necklace|charm|pendant|jade/i, 'M6 4c0 5 2.5 7 6 7s6-2 6-7M12 11v2M12 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z']],
};
type Tab = keyof typeof WEAR;

/** The bag: everything the hero carries, what the hero wears, and the hero in person. */
export class Bag {
  open = false;
  onToggle?: (open: boolean) => void;
  onUse?: (i: Item) => void;
  onChange?: () => void;
  /** where the hero is drawn */
  readonly stage: HTMLElement;
  private panel = document.createElement('div');
  private picked: Stuff = 'blossom';
  private tab: Tab = 'Apparel';
  private equip: string[] = [];

  constructor(private items: Inventory) {
    const p = this.panel;
    p.id = 'bag'; p.className = 'fixed inset-0 z-10 hidden [&.open]:block'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Bag');
    p.innerHTML = `<section class="bag-grid mx-auto h-full max-w-[84rem] gap-x-5 gap-y-2 pt-(--t) pr-(--r) pb-[calc(max(8px,env(safe-area-inset-bottom))+60px)] pl-(--l) small:gap-x-3 small:pb-[calc(max(8px,env(safe-area-inset-bottom))+48px)]">
      <header class="flex h-14 items-center gap-3 small:h-10">${glyph(G.pack, 'size-8 small:size-7')}<h2 class="text-3xl italic small:text-2xl">Bag</h2><span class="room text-lg text-[#ffdf8a] tabular-nums small:text-base"></span></header>
      <div class="min-h-0 overflow-y-auto overscroll-contain rounded-2xl bg-black/25 p-3 [grid-area:slots] [scrollbar-width:thin] small:p-2"><div class="slots grid grid-cols-5 gap-2.5 small:gap-1.5"></div></div>
      <div class="[grid-area:wear]"><div class="tabs mb-3 flex gap-3 border-b border-white/20 pb-2.5 small:mb-2 small:gap-2 small:pb-2">${(Object.keys(WEAR) as Tab[]).map((t) => `<button class="tab min-h-10 rounded-md px-4 text-lg ring-1 ring-[#7fd0dc]/70 ring-inset small:min-h-8 small:px-3 small:text-sm" data-tab="${t}">${t}</button>`).join('')}</div><div class="wear grid w-fit grid-cols-2 gap-x-6 gap-y-3 short:grid-cols-3 small:gap-x-4 small:gap-y-1.5"></div></div>
      <div class="stage mr-32 min-h-0 small:mr-25 narrow:mr-0 cursor-grab touch-none [grid-area:stage]" aria-hidden="true"></div>
      <dl class="stats grid content-start gap-y-1 self-start justify-self-end rounded-xl bg-black/20 px-3 py-2 text-sm tabular-nums [grid-area:stage] small:gap-y-0 small:px-2 small:py-1.5 small:text-xs narrow:w-full narrow:grid-cols-3 narrow:gap-x-5 narrow:[grid-area:stats]"></dl>
      <div class="card flex min-h-14 items-center gap-3 rounded-xl bg-black/30 px-3 py-2 [grid-area:card] small:min-h-12 small:py-1"><div class="min-w-0 grow"><b class="block font-semibold"></b><p class="text-sm leading-tight text-white/80 small:text-xs"></p></div><button class="use btn-main min-h-10 shrink-0 px-6 small:min-h-9 small:px-4">Use</button></div></section>
      <div class="absolute top-(--t) right-(--r) z-30">${CLOSE}</div>`;
    const $ = <T extends HTMLElement>(s: string) => p.querySelector<T>(s)!;
    this.stage = $('.stage');
    $('.close').onclick = () => this.toggle(false); $('.use').onclick = () => { if (isItem(this.picked)) this.use(this.picked); };
    p.querySelectorAll<HTMLElement>('.tab').forEach((b) => { b.onclick = () => { this.tab = b.dataset.tab as Tab; this.draw(); }; });
    addEventListener('keydown', (e) => { if (this.open && (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.body.append(p);
    items.onChange = () => { this.draw(); this.onChange?.(); };
    this.show();
  }

  /** equipment and values of the account; a guest has those of a beginner */
  show({ equip, stats: s }: { equip: string[]; stats: Stats } = { equip: [], stats: BEGINNER }) {
    this.equip = equip;
    const rows: [string, string | number][] = [['LV', s.lv], ['Title', s.title], ...VITALS.map(([n, , v]): [string, number] => [n, v]), ['EXP', s.exp], ['Gold', s.gold], ['Points', s.point]];
    this.panel.querySelector('.stats')!.replaceChildren(...rows.map(([name, v]) => {
      const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      d.className = 'flex justify-between gap-3'; dt.className = 'text-white/70'; dt.textContent = name; dd.className = 'font-semibold'; dd.textContent = typeof v === 'number' ? v.toLocaleString('en') : v; d.append(dt, dd);
      return d;
    }));
    this.draw();
  }

  toggle(open = !this.open) {
    if (open === this.open) return;
    this.open = open; this.panel.classList.toggle('open', open); document.body.classList.toggle('bagged', open); this.draw(); this.onToggle?.(open);
    if (open) this.panel.querySelector<HTMLElement>('.on')?.focus({ preventScroll: true });
  }

  pick(i: Stuff) { this.picked = i; this.draw(); }

  use(i: Item) { if (this.items.take(i)) { this.toggle(false); this.onUse?.(i); } }

  private draw() {
    const $ = <T extends HTMLElement>(s: string) => this.panel.querySelector<T>(s)!, it = about(this.picked), all: Stuff[] = [...SLOTS, ...this.items.matter];
    $('.room').textContent = `${all.filter((i) => this.items.of(i)).length}/${CELLS}`;
    $('.slots').replaceChildren(...Array.from({ length: CELLS }, (_, k) => {
      const s = document.createElement('button'), i = all[k];
      s.className = 'relative grid aspect-square place-items-center rounded-md bg-white/8 ring-2 ring-white/12 ring-inset [&.none]:opacity-45 [&.on]:outline-3 [&.on]:outline-white';
      if (!i) { s.disabled = true; return s; }
      const c = this.items.of(i);
      s.className += ` bg-linear-to-b ${frame(i)}`;
      s.innerHTML = `${image(i)}<i class="absolute right-1.5 bottom-0.5 text-lg leading-tight text-white not-italic tabular-nums drop-shadow-[0_1px_1px_rgb(0_0_0/.9)] small:right-1 small:bottom-0 small:text-sm">${c}</i>`; s.setAttribute('aria-label', `${about(i).name}, ${c}`);
      s.classList.toggle('on', i === this.picked); s.classList.toggle('none', c === 0);
      s.onclick = () => this.pick(i); s.ondblclick = () => { if (isItem(i)) this.use(i); };
      return s;
    }));
    $('.card b').textContent = it.name; $('.card p').textContent = it.about; const use = $<HTMLButtonElement>('.use'); use.disabled = this.items.of(this.picked) < 1; use.hidden = !isItem(this.picked);
    this.panel.querySelectorAll<HTMLElement>('.tab').forEach((b) => { const on = b.dataset.tab === this.tab; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('btn-on', on); });
    this.dress($('.wear'));
  }

  /** every piece goes to the slot its name fits, anything else to the first free one under Armor */
  private dress(box: HTMLElement) {
    const worn = new Map<Slot, string>(), all = [...WEAR.Apparel, ...WEAR.Armor], left = this.equip.filter((e) => { const s = [...WEAR.Armor.slice(0, 5), ...WEAR.Apparel, WEAR.Armor[5]].find((o) => !worn.has(o) && o[1].test(e)); if (s) worn.set(s, e); return !s; });
    for (const e of left) { const s = [...WEAR.Armor, ...all].find((o) => !worn.has(o)); if (s) worn.set(s, e); }
    box.replaceChildren(...WEAR[this.tab].map((slot) => {
      const [label, , icon] = slot, have = worn.get(slot), d = document.createElement('div');
      d.className = `relative grid size-20 place-items-center rounded-md ring-2 ring-inset small:size-15 ${have ? 'bg-linear-to-b from-[#7a4a86] to-[#a86aa8] text-white ring-[#d59ad6]' : 'bg-black/25 text-white/45 ring-white/15'}`;
      d.title = have ?? `${label}: empty`; d.setAttribute('role', 'img'); d.setAttribute('aria-label', d.title); d.innerHTML = glyph(icon, 'size-3/5');
      if (have) { const n = document.createElement('span'); n.className = 'absolute inset-x-0.5 bottom-0.5 truncate rounded-sm bg-black/60 px-0.5 text-center text-[.6rem] leading-tight'; n.textContent = have; d.append(n); }
      return d;
    }));
  }
}
