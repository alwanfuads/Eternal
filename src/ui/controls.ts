import type { Stats } from '../core/account.ts';
import type { Action } from '../core/input.ts';
import type { Kit } from '../heroes/kit.ts';
import { G, TOOLS, glyph } from './icons.ts';

const el = (tag: string, id: string, look: string, html = '') => { const e = document.createElement(tag); e.id = id; e.className = look; e.innerHTML = html; return e; };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
export const CLOSE = `<button class="close grid size-14 shrink-0 place-items-center rounded-xl bg-linear-to-b from-[#e0584f] to-[#b5322f] text-white ring-2 ring-[#f3a79f]/70 ring-inset hover:brightness-110 small:size-11" aria-label="Close">${glyph(G.close, 'size-8 stroke-3 small:size-6')}</button>`;
export const BEGINNER: Stats = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 };
/** what every player starts with; no rule of the game changes these yet */
export const VITALS = [['HP', 'bg-[#f0604a]', 100], ['MP', 'bg-[#5aa9f5]', 50], ['Hungry', 'bg-gold', 100], ['Thirsty', 'bg-[#5fd8e0]', 100]] as const;
const ORB = 'orb relative grid size-12 place-items-center rounded-full small:size-10';
/** a value as a ring around its picture; `outer`: a second value as an arc outside it */
const ring = (name: string, colour: string, icon: string, fill: string, outer = '') => {
  const of = (n: string) => VITALS.find(([label]) => label === n)![2], arc = (r: number, stroke: string, width: number, share: number) => `<circle cx="28" cy="28" r="${r}" fill="none" stroke="${stroke}" stroke-width="${width}" pathLength="100" stroke-dasharray="${share} 100" transform="rotate(${r > 23 ? 150 : -90} 28 28)"/>`;
  return `<span role="img" aria-label="${[name, outer].filter(Boolean).map((n) => `${n} ${of(n)}`).join(', ')}" class="relative grid size-11 place-items-center small:size-9"><svg class="absolute inset-0" viewBox="0 0 56 56"><circle cx="28" cy="28" r="20" fill="#2b2f33"/>${arc(20, colour, 4.5, 100)}${outer ? arc(25.5, '#4fd6ec', 3.5, 34) : ''}</svg><svg class="relative size-1/2" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true"><path d="${icon}"/></svg></span>`;
};
const LETTERS = ['F', 'H', 'Y', 'U'], SWORD = '<svg class="size-14" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 5l25 19-6 7L9 11z" fill="#f5f7f4"/><path d="M7 5l19 26 3-3.500z" fill="#c9d3d0"/><path d="M36 21l3 3-13 14-3-3z" fill="#e9dfc6"/><path d="M34 31l9 8-4 4-8-9z" fill="#d9705a"/></svg>';

/** Everything on the picture that belongs to the hero: name and level, values, buttons for skills, emotes and panels, timers of items and what was just collected. */
export class Controls {
  private gains = el('div', 'gains', 'pointer-events-none fixed bottom-[calc(var(--b)+118px)] left-1/2 z-10 grid -translate-x-1/2 justify-items-center gap-1 idle:hidden'); private fading = new Map<string, ReturnType<typeof setTimeout>>();
  private timers = el('div', 'buffs', 'pointer-events-none flex flex-wrap gap-1.5 text-xs tabular-nums');

  constructor(private act: (a: Action) => void) {
    const box = el('div', 'self', '', `<section id="stats" class="w-60 bg-black/45 px-3 pt-1 pb-2 small:w-46 small:px-2 small:pb-1.5"><p class="flex items-baseline gap-1.5 text-base leading-snug small:text-sm"><span class="name truncate"></span><span class="lv shrink-0"></span><span class="xp ml-auto shrink-0 text-sm text-[#ffe08a] tabular-nums small:text-[.65rem]"></span></p><span class="exp mt-1 block h-1 bg-white/20" role="progressbar" aria-label="EXP"><i class="block h-full bg-[#ffd257]"></i></span></section>
      <div id="vitals" class="flex gap-1.5">${ring('HP', '#35d07f', G.heart, '#f2584e', 'MP')}${ring('Hungry', '#f5c842', G.meat, '#f0c05a')}${ring('Thirsty', '#35d07f', G.drop, '#5fe0d8')}</div>
      <nav id="tools" class="flex flex-wrap gap-2" aria-label="Panels">${([['quest-open', 'Quests (Q)', glyph(G.quest), 'quest'], ['shop-open', 'Shop (O)', glyph(G.shop), 'shop'], ['craft-open', 'Tools & Equipment (Z)', TOOLS('size-8 small:size-7'), 'craft'], ['info-open', 'Info (K)', glyph(G.info), 'info'], ['home', 'Choose a hero', glyph(G.home), 'home']] as const).map(([id, label, icon, a]) => `<button id="${id}" class="${ORB}" data-act="${a}" aria-label="${label.replace(/ \(.*/, '')}" title="${label}">${icon}</button>`).join('')}</nav>`);
    box.append(this.timers); $('#hud').append(box);
    const side = el('div', 'side', '', `<button id="mood" class="${ORB}" aria-label="Emotes" title="Emotes (1–6)" aria-expanded="false">${glyph(G.faces)}</button><button id="chat" class="${ORB}" data-act="chat" aria-label="Talk" title="Talk (T)">${glyph(G.chat)}</button><div id="moods" class="absolute bottom-0 left-[calc(100%+12px)] z-10 grid w-max grid-cols-2 gap-1.5" hidden></div>`);
    $('#hud').append(side); document.body.append(this.gains); const moods = side.querySelector<HTMLElement>('#moods')!, toggle = side.querySelector<HTMLElement>('#mood')!;
    toggle.onclick = () => { moods.hidden = !moods.hidden; toggle.setAttribute('aria-expanded', String(!moods.hidden)); };
    for (const root of [box, side]) root.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act; if (!a) return; moods.hidden = true; toggle.setAttribute('aria-expanded', 'false'); act(a as Action); });
    for (const [id, icon] of [['a-run', G.run], ['a-ride', G.horse], ['a-fly', G.wing], ['a-pet', G.paw], ['a-jump', G.jump]]) $(`#${id}`).innerHTML = glyph(icon, id === 'a-jump' ? 'size-7' : 'size-6'); $('#a-hit').innerHTML = SWORD;
  }

  /** the buttons of this hero */
  hero(kit: Kit) {
    $('#skills').replaceChildren(...kit.arts.map(({ label, icon }, i) => { const b = document.createElement('button'); b.className = `art art${i}`; b.ariaLabel = label; b.title = `${label} (${LETTERS[i]})`; b.innerHTML = `${glyph(icon ?? G.art, i ? 'size-7' : 'size-8')}<kbd>${LETTERS[i]}</kbd>`; b.onpointerdown = (e) => { e.preventDefault(); this.act(`art${i}` as Action); }; return b; }));
    $('#moods').replaceChildren(...kit.emotes.map(({ label }, i) => { const b = document.createElement('button'); b.className = 'min-h-10 rounded-md bg-[#1d4a52] px-4 text-sm ring-1 ring-[#7fd0dc]/60 ring-inset active:bg-pine'; b.textContent = label; b.dataset.act = `mood${i}`; return b; })); $('#chat').hidden = !kit.talk;
  }

  player(name = 'Guest', { lv }: Stats, [at, of]: [number, number], waiting: number) {
    const s = $('#stats'), bar = s.querySelector<HTMLElement>('.exp')!; s.querySelector('.name')!.textContent = name; s.querySelector('.lv')!.textContent = `Lv.${lv}`; s.querySelector('.xp')!.textContent = `${at}/${of}`; bar.setAttribute('aria-valuenow', String(at)); bar.setAttribute('aria-valuemax', String(of)); (bar.firstElementChild as HTMLElement).style.width = `${(at / of) * 100}%`;
    const quest = $('#quest-open'); quest.querySelector('b')?.remove(); if (waiting) quest.insertAdjacentHTML('beforeend', `<b class="absolute -top-1 -right-1 size-5 rounded-full bg-[#e0584f] text-center text-xs leading-5" aria-label="${waiting} to claim">${waiting}</b>`);
  }

  /** remaining seconds of each active item */
  buffs(list: { name: string; left: number }[]) { const text = list.map((b) => `${b.name} ${Math.ceil(b.left)}s`); if (text.join('') !== this.timers.textContent) this.timers.replaceChildren(...text.map((t) => { const s = document.createElement('span'); s.className = 'chip rounded-full px-3 py-1'; s.textContent = t; return s; })); }

  /** what was just collected, added up while it is on screen */
  gain(id: string, picture: string, name: string, n: number) {
    let row = this.gains.querySelector<HTMLElement>(`[data-id="${id}"]`); if (row) n += Number(row.dataset.n); else { row = document.createElement('div'); row.dataset.id = id; row.className = 'chip flex items-center gap-2 rounded-full py-0.5 pr-3 pl-1.5 text-sm'; this.gains.append(row); }
    row.dataset.n = String(n); row.innerHTML = `${picture}${n ? `+${n} ` : ''}${name}`; clearTimeout(this.fading.get(id)); this.fading.set(id, setTimeout(() => row.remove(), 2600));
  }
}
