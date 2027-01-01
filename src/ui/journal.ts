import type { Inventory, Item } from '../game/inventory.ts';
import { ITEMS, SLOTS } from '../game/inventory.ts';
import { PETS, PRICES, QUESTS, RIDES, type Journey, type Pet, type Quest, type Ride } from '../game/journey.ts';
import { isTouch } from '../core/quality.ts';
import { CLOSE } from './controls.ts';
import { G, TIER, glyph, picture } from './icons.ts';

export type View = 'quest' | 'shop' | 'info';
const TITLE: Record<View, string> = { quest: 'Quests', shop: 'Shop', info: 'Profile & Controls' };
const HELP: [string, string][] = isTouch
  ? [['Move, sprint', 'Drag on the left; drag further to run'], ['Look around', 'Drag on the right'], ['Zoom', 'Two fingers on the right'], ['Fly higher, lower', 'Jump or Down while flying'], ['Collect wood and stone', 'Strike trees and rocks'], ['World map, waypoint', 'Tap the minimap, then tap a location'], ['Pet, panels, hide interface', 'Menu beside the minimap']]
  : [['Move, sprint', 'W A S D, Shift'], ['Jump, fly higher, lower', 'Space, C'], ['Attack, first skill', 'Click or J, right click or F'], ['Mount, fly, pet', 'R, X, G'], ['Interact: NPCs, gathering, gates', 'E'], ['Emotes, speak', '1–6, T'], ['Bag, map', 'B, M'], ['Tools & Equipment', 'Z'], ['Quests, shop, info', 'Q, O, K'], ['Players online, microphone', 'L, V'], ['More skills', 'H, Y, U'], ['Minimap, menu, sound', 'N, P, 0']];

const div = (look: string, html = '') => { const d = document.createElement('div'); d.className = look; d.innerHTML = html; return d; };
const button = (label: string, look: string, act: () => void, off = false) => { const b = document.createElement('button'); b.className = `${look} min-h-10 min-w-22 shrink-0 px-3 text-sm`; b.textContent = label; b.disabled = off; b.onclick = act; return b; };
const ROW = 'flex items-center gap-3 rounded-md bg-black/25 p-2.5 small:p-2';

/** Quests, shop and info: one panel, one of them at a time. */
export class Journal {
  view?: View;
  onToggle?: (open: boolean) => void;
  onGuide?: (place: string) => void;
  onClaim?: (q: Quest) => void;
  onBuy?: () => void;
  /** places visited, and how many there are */
  places: () => [number, number] = () => [0, 0];
  private panel = div('veil z-30 hidden place-items-center [&.open]:grid');

  constructor(private journey: Journey, private items: Inventory) {
    const p = this.panel;
    p.id = 'journal'; p.setAttribute('role', 'dialog');
    p.innerHTML = `<section class="sheet flex h-[min(40rem,94dvh)] w-[min(46rem,94vw)] flex-col gap-3 p-5 small:p-3"><header class="flex items-center gap-4"><h2 class="grow text-3xl italic small:text-2xl"></h2><span class="gold flex items-center gap-2 text-lg tabular-nums small:text-base"></span>${CLOSE}</header><div class="list grid min-h-0 grow content-start gap-2 overflow-y-auto overscroll-contain [scrollbar-width:thin]"></div></section>`;
    p.onclick = (e) => { if (e.target === p) this.toggle(); };
    p.querySelector<HTMLElement>('.close')!.onclick = () => this.toggle();
    addEventListener('keydown', (e) => { if (this.view && ['Escape', 'KeyQ', 'KeyO', 'KeyK'].includes(e.code)) { e.stopImmediatePropagation(); this.toggle(); } }, true);
    document.body.append(p);
  }

  /** without a view: close */
  toggle(view?: View) {
    if (view === this.view) return;
    const was = this.view; this.view = view; this.panel.classList.toggle('open', !!view); this.draw();
    if (view) this.panel.querySelector('.list')!.scrollTop = 0;
    if (!was !== !view) this.onToggle?.(!!view);
  }

  draw() {
    const { view, panel } = this; if (!view) return;
    panel.setAttribute('aria-label', TITLE[view]); panel.querySelector('h2')!.textContent = TITLE[view];
    panel.querySelector('.gold')!.innerHTML = `<i class="size-4 rounded-full bg-linear-to-b from-[#ffe9a0] to-[#e0a020] ring-2 ring-[#b87a10] ring-inset"></i>${this.journey.stats.gold.toLocaleString('en')} gold`;
    panel.querySelector('.list')!.replaceChildren(...{ quest: () => this.quests(), shop: () => this.shop(), info: () => this.info() }[view]());
  }

  private quests() {
    const j = this.journey, rank = (q: Quest) => (j.ready(q) ? 0 : j.done(q) ? 2 : 1);
    return [...QUESTS].sort((a, b) => rank(a) - rank(b)).map((q) => {
      const n = j.count(q), done = j.done(q), place = q.deed.startsWith('visit ') ? q.deed.slice(6) : '', prize = [`${q.exp} EXP`, `${q.gold} gold`, q.point && `${q.point} point${q.point > 1 ? 's' : ''}`, q.item && `${q.item[1]} ${ITEMS[q.item[0]].name}`, q.title && `title “${q.title}”`].filter(Boolean).join(', ');
      const row = div(`${ROW} ${done ? 'opacity-55' : ''}`, `<div class="min-w-0 grow"><b class="block leading-tight font-semibold">${q.name}</b><p class="text-sm leading-snug text-white/85 small:text-xs">${q.about}</p><p class="text-sm leading-snug text-[#ffdf8a] small:text-xs">${prize}</p></div><span class="shrink-0 text-sm tabular-nums">${done ? 'Completed' : `${n}/${q.goal}${q.deed === 'ride' ? ' m' : ''}`}</span>`);
      row.dataset.quest = q.id;
      if (j.ready(q)) row.append(button('Claim', 'btn-main', () => { if (j.claim(q)) this.onClaim?.(q); this.draw(); })); else if (place && !done) row.append(button('Track', 'btn', () => { this.toggle(); this.onGuide?.(place); }));
      return row;
    });
  }

  private shop() {
    const j = this.journey, { gold } = j.stats, head = (t: string) => div('mt-1 text-sm text-white/75', t);
    const good = (art: string, name: string, about: string, act: HTMLButtonElement, id: string) => { const r = div(ROW, `${art}<div class="min-w-0 grow"><b class="block leading-tight font-semibold">${name}</b><p class="text-sm leading-snug text-white/85 small:text-xs">${about}</p></div>`); r.dataset.good = id; r.append(act); return r; };
    const companion = (k: Ride | Pet, { name, about, price }: { name: string; about: string; price: number }) => good(`<span class="grid size-13 shrink-0 place-items-center rounded-md bg-linear-to-b from-[#2a5a9c] to-[#4a86cc] ring-2 ring-[#94c4f5] ring-inset">${k === 'sword' ? glyph(G.sword, 'size-8') : `<img class="size-12" src="${import.meta.env.BASE_URL}assets/companions/${k}.webp" alt="" />`}</span>`, name, about, j.owns(k) ? button(j.uses(k) ? 'Equipped' : 'Equip', 'btn', () => j.choose(k), j.uses(k)) : button(`${price} gold`, 'btn-main', () => { if (j.buy(k)) this.onBuy?.(); }, gold < price), k);
    return [head('Items'), ...SLOTS.map((i: Item) => good(`<span class="grid size-13 shrink-0 place-items-center rounded-md bg-linear-to-b ring-2 ring-inset ${TIER[i]}">${picture(i)}</span>`, `${ITEMS[i].name} <span class="font-normal text-white/70">×${this.items.of(i)}</span>`, ITEMS[i].about, button(`${PRICES[i]} gold`, 'btn-main', () => { if (j.pay(PRICES[i])) { this.items.add(i); this.onBuy?.(); } }, gold < PRICES[i] || this.items.of(i) > 98), i)),
      ...([['land', 'Ground Mounts'], ['water', 'Water Mounts'], ['air', 'Flying Mounts']] as const).flatMap(([w, title]) => [head(title), ...(Object.keys(RIDES) as Ride[]).filter((k) => RIDES[k].where === w).map((k) => companion(k, RIDES[k]))]), head('Pets'), ...(Object.keys(PETS) as Pet[]).map((k) => companion(k, PETS[k]))];
  }

  private info() {
    const j = this.journey, s = j.stats, [at, of] = j.progress, [seen, all] = this.places(), rows: [string, string][] = [['Level', String(s.lv)], ['Title', s.title], ['EXP to next level', `${of - at}`], ['Points', String(s.point)], ['Locations discovered', `${seen} of ${all}`], ['Quests completed', `${QUESTS.filter((q) => j.done(q)).length} of ${QUESTS.filter((q) => !q.again).length}`]];
    const table = (title: string, list: [string, string][]) => { const d = div('content-start rounded-md bg-black/25 p-3', `<h3 class="mb-1.5 text-lg">${title}</h3><dl class="grid gap-1 text-sm">${list.map(() => '<div class="flex justify-between gap-4"><dt class="text-white/75"></dt><dd class="text-right"></dd></div>').join('')}</dl>`); d.querySelectorAll('dl > div').forEach((r, i) => { r.children[0].textContent = list[i][0]; r.children[1].textContent = list[i][1]; }); return d; };
    const both = div('grid grid-cols-2 gap-3 narrow:grid-cols-1'); both.append(table('Progress', rows), table('Controls', HELP));
    return [both];
  }
}
