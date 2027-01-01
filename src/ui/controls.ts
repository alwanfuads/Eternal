import type { Stats } from '../core/account.ts';
import type { Action } from '../core/input.ts';
import type { Kit } from '../heroes/kit.ts';
import { toast } from './hud.ts';
import { G, TOOLS, glyph } from './icons.ts';

const el = (tag: string, id: string, look: string, html = '') => { const e = document.createElement(tag); e.id = id; e.className = look; e.innerHTML = html; return e; };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
export const CLOSE = `<button class="close grid size-14 shrink-0 place-items-center rounded-xl bg-linear-to-b from-[#e0584f] to-[#b5322f] text-white ring-2 ring-[#f3a79f]/70 ring-inset hover:brightness-110 small:size-11" aria-label="Close">${glyph(G.close, 'size-8 stroke-3 small:size-6')}</button>`;
export const BEGINNER: Stats = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 };
/** what every player starts with; no rule of the game changes these yet */
export const VITALS = [['HP', 'bg-[#f0604a]', 100], ['MP', 'bg-[#5aa9f5]', 50], ['Hungry', 'bg-gold', 100], ['Thirsty', 'bg-[#5fd8e0]', 100]] as const;
const tile = (id: string, a: string, label: string, icon: string, key = '') => `<button id="${id}" class="tile" data-act="${a}"${key ? ` title="${label} (${key})"` : ''}>${icon}<span>${label}</span></button>`;
const LETTERS = ['F', 'H', 'Y', 'U'], SWORD = '<svg class="size-9" viewBox="0 0 48 48" aria-hidden="true"><path d="M7 5l25 19-6 7L9 11z" fill="#f5f7f4"/><path d="M7 5l19 26 3-3.500z" fill="#c9d3d0"/><path d="M36 21l3 3-13 14-3-3z" fill="#e9dfc6"/><path d="M34 31l9 8-4 4-8-9z" fill="#d9705a"/></svg>';

/** Everything on the picture that belongs to the hero: name and level, values, buttons for skills, emotes and panels, timers of items and what was just collected. */
export class Controls {
  private gains = el('div', 'gains', 'pointer-events-none fixed bottom-[calc(var(--b)+56px)] left-1/2 z-10 grid -translate-x-1/2 justify-items-center gap-1 idle:hidden'); private fading = new Map<string, ReturnType<typeof setTimeout>>();
  private timers = el('div', 'buffs', 'pointer-events-none flex flex-wrap gap-1.5 text-xs tabular-nums');

  constructor(private act: (a: Action) => void) {
    const box = el('div', 'self', '', '<section id="stats"><span class="lv"></span><span class="exp" role="progressbar" aria-label="EXP"><i></i></span></section>'); box.append(this.timers);
    // everything that is not needed while walking lives behind one button
    const more = el('button', 'more', 'soft', glyph('M5 7h14M5 12h14M5 17h14', 'size-5')), tray = el('nav', 'tray', '', tile('open-map', 'map', 'Map', glyph(G.map, 'size-5'), 'M') + tile('quest-open', 'quest', 'Quests', glyph(G.quest, 'size-5'), 'Q') + tile('shop-open', 'shop', 'Shop', glyph(G.shop, 'size-5'), 'O') + tile('craft-open', 'craft', 'Craft', TOOLS('size-5'), 'Z') + tile('info-open', 'info', 'Info', glyph(G.info, 'size-5'), 'K') + tile('a-pet', 'pet', 'Pet', glyph(G.paw, 'size-5'), 'G') + tile('bare', 'bare', 'Hide all', glyph('M3 12c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7zM4 20L20 4', 'size-5')) + tile('home', 'home', 'Heroes', glyph(G.home, 'size-5')) + tile('open-menu', 'menu', 'Settings', glyph(G.gear, 'size-5'), 'P'));
    more.ariaLabel = 'Menu'; more.title = 'Menu'; tray.hidden = true; tray.setAttribute('aria-label', 'Panels');
    const side = el('div', 'side', '', `<button id="mood" class="soft" aria-label="Talk and emotes" title="Talk (T), emotes (1–6)">${glyph(G.faces, 'size-5')}</button><div id="moods" hidden></div>`), moods = side.querySelector<HTMLElement>('#moods')!, mood = side.querySelector<HTMLElement>('#mood')!;
    $('#hud').append(box, more, tray, side); document.body.append(this.gains);
    const fold = (b: HTMLElement, p: HTMLElement, open: boolean) => { p.hidden = !open; b.setAttribute('aria-expanded', String(open)); }, shut = () => { fold(more, tray, false); fold(mood, moods, false); }; shut();
    more.onclick = () => { const open = !!tray.hidden; shut(); fold(more, tray, open); }; mood.onclick = () => { const open = !!moods.hidden; shut(); fold(mood, moods, open); };
    for (const root of [tray, side]) root.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.tile,[data-act]'), a = b?.dataset.act; if (b) shut(); if (!a) return; if (a === 'bare') this.bare(); else act(a as Action); });
    for (const [id, icon, key] of [['a-ride', G.horse, 'R'], ['a-fly', G.wing, 'X'], ['a-jump', G.jump, '']]) $(`#${id}`).innerHTML = glyph(icon, 'size-5') + (key && `<kbd>${key}</kbd>`); $('#a-hit').innerHTML = SWORD;
    // what lies on the picture fades while nobody touches it
    let quiet = 0; const calm = () => document.body.classList.add('calm'), wake = () => { document.body.classList.remove('calm'); clearTimeout(quiet); quiet = window.setTimeout(calm, 4000); }; wake();
    addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).id === 'view') shut(); else wake(); if (e.pointerType === 'touch') document.body.classList.add('touch'); }, true);
  }

  /** only the world; a short tap or Escape brings the buttons back */
  private bare() {
    toast('Tap the picture to bring the buttons back.'); document.body.classList.add('bare'); const stop = new AbortController(), { signal } = stop; let at = 0, x = 0, y = 0;
    const end = () => { document.body.classList.remove('bare'); stop.abort(); }; addEventListener('pointerdown', (e) => { at = e.timeStamp; x = e.clientX; y = e.clientY; }, { signal, capture: true });
    addEventListener('pointerup', (e) => { if (at && e.timeStamp - at < 300 && Math.hypot(e.clientX - x, e.clientY - y) < 10) end(); }, { signal, capture: true }); addEventListener('keydown', (e) => { if (e.code === 'Escape') { e.stopImmediatePropagation(); end(); } }, { signal, capture: true });
  }

  /** the buttons of this hero */
  hero(kit: Kit) {
    $('#skills').replaceChildren(...kit.arts.map(({ label, icon }, i) => { const b = document.createElement('button'); b.className = `art art${i}`; b.ariaLabel = label; b.title = `${label} (${LETTERS[i]})`; b.innerHTML = `${glyph(icon ?? G.art, 'size-5')}<kbd>${LETTERS[i]}</kbd>`; b.onpointerdown = (e) => { e.preventDefault(); this.act(`art${i}` as Action); }; return b; }));
    const talk = document.createElement('button'); talk.textContent = 'Talk'; talk.dataset.act = 'chat';
    $('#moods').replaceChildren(...(kit.talk ? [talk] : []), ...kit.emotes.map(({ label }, i) => { const b = document.createElement('button'); b.textContent = label; b.dataset.act = `mood${i}`; return b; }));
  }

  player({ lv }: Stats, [at, of]: [number, number], waiting: number) {
    const s = $('#stats'), bar = s.querySelector<HTMLElement>('.exp')!; s.querySelector('.lv')!.textContent = `Lv.${lv}`; bar.setAttribute('aria-valuenow', String(at)); bar.setAttribute('aria-valuemax', String(of)); (bar.firstElementChild as HTMLElement).style.width = `${(at / of) * 100}%`;
    for (const id of ['#quest-open', '#more']) $(id).classList.toggle('dot', waiting > 0);
  }

  /** remaining seconds of each active item */
  buffs(list: { name: string; left: number }[]) { const text = list.map((b) => `${b.name} ${Math.ceil(b.left)}s`); if (text.join('') !== this.timers.textContent) this.timers.replaceChildren(...text.map((t) => { const s = document.createElement('span'); s.className = 'chip rounded-full px-2 py-0.5'; s.textContent = t; return s; })); }

  /** what was just collected, added up while it is on screen */
  gain(id: string, picture: string, name: string, n: number) {
    let row = this.gains.querySelector<HTMLElement>(`[data-id="${id}"]`); if (row) n += Number(row.dataset.n); else { row = document.createElement('div'); row.dataset.id = id; row.className = 'chip flex items-center gap-2 rounded-full py-0.5 pr-3 pl-1.5 text-sm'; this.gains.append(row); }
    row.dataset.n = String(n); row.innerHTML = `${picture}${n ? `+${n} ` : ''}${name}`; clearTimeout(this.fading.get(id)); this.fading.set(id, setTimeout(() => row.remove(), 2600));
  }
}
