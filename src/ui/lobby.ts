import type { Account } from '../core/account.ts';
import type { Kit } from '../heroes/kit.ts';
import { G, glyph } from './icons.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

/** gold for another hero, once an account has one */
export const CHANGE = 100_000;
const gold = (n: number) => `${n.toLocaleString('en')} gold`;

/** what the lobby says about a hero: role, and how they fight */
const ROLE: Record<string, [string, string]> = { elf: ['Spirit Staff', 'Mid-range control with spirit arrays and blossoms'], inosuke: ['Beast Fighter', 'Relentless close-range assault'], phoenix: ['Flame Dancer', 'Area damage with phoenix fire'] };

/** The screen between loading and playing: pick a hero, log in, start. */
export class Lobby {
  onPick?: (hero: number) => void;
  onStart?: () => void;
  onChange?: () => void;
  constructor(private kits: Kit[], private account: Account) {
    $('#heroes').replaceChildren(...kits.map((k, i) => {
      const li = document.createElement('li'), b = document.createElement('button'); b.dataset.hero = k.id; b.setAttribute('aria-label', k.name);
      b.innerHTML = `<span class="crest">${glyph(G[k.gender], 'size-6')}</span><span class="text"><b>${k.name}</b><small>${ROLE[k.id]?.[0] ?? ''}</small></span><span class="lv"></span>`; b.onclick = () => this.onPick?.(i); li.append(b); return li;
    }));
    $('#enter').onclick = () => this.onStart?.();
    $('#change .yes').onclick = () => { $<HTMLDialogElement>('#change').close(); this.onChange?.(); };
  }

  get open() { return document.body.classList.contains('lobby'); }
  show(open: boolean) { document.body.classList.toggle('lobby', open); }
  /** the model of a hero is on its way */
  wait(hero: number, on: boolean) { document.querySelectorAll('#heroes button')[hero]?.classList.toggle('busy', on); }

  /** before an account changes its hero for gold */
  ask(hero: number, own: number) {
    const [to, from] = [this.kits[hero].name, this.kits[own].name];
    $('#change-title').textContent = `Change to ${to}?`; $('#change p').textContent = `This takes ${gold(CHANGE)} and replaces ${from}. Your level, items and quests stay.`; $('#change .no').textContent = `Keep ${from}`; $<HTMLDialogElement>('#change').showModal();
  }

  /** `own`: the hero of this account, -1 before the first choice */
  draw(hero: number, own: number, { lv, gold: purse }: { lv: number; gold: number }) {
    const { account, kits } = this, other = own >= 0 && hero !== own, start = $<HTMLButtonElement>('#enter');
    start.querySelector('span')!.textContent = other ? 'Change Hero' : 'Enter World'; $('#hero-name').textContent = kits[hero].name; $('#hero-style').textContent = ROLE[kits[hero].id]?.[1] ?? ''; start.disabled = other && purse < CHANGE;
    $('#oath').textContent = other ? `${kits[hero].name} costs ${gold(CHANGE)}. You have ${gold(purse)}.${purse < CHANGE ? ` Choose ${kits[own].name} to play.` : ''}` : own < 0 ? `One hero per account. Your first choice is free; changing later costs ${gold(CHANGE)}.` : '';
    document.querySelectorAll<HTMLElement>('#heroes button').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === hero)); b.querySelector('.lv')!.textContent = own >= 0 && i !== own ? gold(CHANGE) : `Lv. ${lv}`; });
    $('#account-name').textContent = account.name ?? 'Guest';
    const online = account.available && navigator.onLine;
    $('#server').textContent = online ? 'Online' : 'Offline'; $('#server').classList.toggle('on', online);
  }
}
