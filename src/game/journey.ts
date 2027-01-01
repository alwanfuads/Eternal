import type { Stats } from '../core/account.ts';
import type { Item } from './inventory.ts';

export type Deed = 'gather' | 'strike' | 'art' | 'ride' | 'firework' | 'harvest' | 'craft' | `visit ${string}`;
export interface Quest { id: string; name: string; about: string; deed: Deed; goal: number; exp: number; gold: number; point?: number; title?: string; item?: [Item, number]; /** can be done again and again */ again?: boolean }

const visit = (id: string, name: string, place: string, about: string, exp: number, gold: number, more: Partial<Quest> = {}): Quest => ({ id, name, about, deed: `visit ${place}`, goal: 1, exp, gold, point: 1, ...more });
export const QUESTS: Quest[] = [
  { id: 'bloom', name: 'First bloom', about: 'Gather the Spirit Blossoms that glow around Qingyun.', deed: 'gather', goal: 3, exp: 40, gold: 60, point: 1 },
  { id: 'drill', name: 'Morning drill', about: 'Strike with your weapon.', deed: 'strike', goal: 15, exp: 40, gold: 40, point: 1, title: 'Disciple' },
  { id: 'ride', name: 'Ride the wind', about: 'Travel on your mount.', deed: 'ride', goal: 400, exp: 60, gold: 80, point: 1 },
  { id: 'harvest', name: 'Wood and stone', about: 'Strike trees and rocks to collect what they are made of.', deed: 'harvest', goal: 12, exp: 50, gold: 60, point: 1 },
  { id: 'craft', name: 'Made by hand', about: 'Craft something under Tools & Equipment.', deed: 'craft', goal: 3, exp: 80, gold: 80, point: 1, title: 'Artisan' },
  visit('pavilion', 'Above the mist', 'Starwatch Tower', 'Climb to the Starwatch Tower.', 80, 100, { item: ['feather', 2] }),
  { id: 'art', name: 'Gather your qi', about: 'Perform the spirit art of your hero.', deed: 'art', goal: 5, exp: 80, gold: 60, point: 1 },
  visit('village', 'Rice and tea', 'Taoyuan Village', 'Visit the farmers of Taoyuan Village.', 100, 120, { item: ['pill', 2] }),
  visit('harbor', 'Where the river ends', 'Petal Harbour', 'Follow the water down to Petal Harbour.', 100, 120, { item: ['firework', 3] }),
  { id: 'sky', name: 'Light up the sky', about: 'Set off Phoenix Fireworks.', deed: 'firework', goal: 2, exp: 60, gold: 80, point: 1 },
  visit('guild', 'The adventurers’ guild', 'Eastern Mountain Valley', 'Follow the road east to the crossroads in the valley.', 120, 160, { title: 'Adventurer' }),
  visit('peak', 'Sword sect of Qingyun', 'Heaven-Splitting Sword', 'Reach the sword that split the heavens.', 200, 300, { point: 3, title: 'Sword Disciple' }),
  { id: 'herbs', name: 'Herbs for the elders', about: 'Gather Spirit Blossoms. The elders always need more.', deed: 'gather', goal: 8, exp: 50, gold: 90, again: true },
];

/** `walk` and `run` in m/s; a hero runs 6.6 and swims 2.8 */
export const RIDES = {
  horse: { where: 'land', name: 'Spirit Horse', about: 'Gallops almost twice as fast as you run.', price: 0, walk: 7, run: 12 },
  stag: { where: 'land', name: 'Sacred Stag', about: 'Quicker than the horse, and sure of foot.', price: 500, walk: 7.5, run: 13.5 },
  wolf: { where: 'land', name: 'Frost Wolf King', about: 'The fastest there is on land.', price: 1200, walk: 8, run: 15 },
  monitor: { where: 'water', name: 'Jade Monitor', about: 'Comes when you ride into deep water. Swims four times as fast as you.', price: 0, walk: 7, run: 11.5 },
  sword: { where: 'air', name: 'Flying Sword', about: 'Glides over land and water. Jump to rise.', price: 0, walk: 9, run: 15 },
  roc: { where: 'air', name: 'Void Roc', about: 'Carries you through the sky on black wings.', price: 800, walk: 10, run: 17 },
  lion: { where: 'air', name: 'Celestial Lion', about: 'Guardian of the summit, and the fastest of all.', price: 1500, walk: 11, run: 19 },
} as const;
export const PETS = {
  pup: { name: 'Frost Pup', about: 'Fetches Spirit Blossoms from up to 5 m away.', price: 0, reach: 5 },
  lizard: { name: 'Flame Lizard', about: 'Fetches Spirit Blossoms from up to 7 m away.', price: 300, reach: 7 },
  crane: { name: 'Spirit Crane', about: 'Flies beside you. Fetches Spirit Blossoms from up to 9 m away.', price: 600, reach: 9 },
} as const;
export const PRICES: Record<Item, number> = { blossom: 15, pill: 40, feather: 40, firework: 30, scroll: 25 };
export type Ride = keyof typeof RIDES;
export type Pet = keyof typeof PETS;
const own = <T extends object>(o: T, k: unknown): k is keyof T => typeof k === 'string' && Object.hasOwn(o, k);

/** EXP at which a level begins: 100 for the second, then 200 more, 300 more, ... */
export const begins = (lv: number) => 50 * lv * (lv - 1);
export const levelAt = (exp: number) => Math.floor((1 + Math.sqrt(1 + exp / 12.5)) / 2);

export interface Saved { exp: number; gold: number; point: number; title: string; done: string[]; count: Record<string, number>; owned: string[]; /** gear and facilities made */ made: string[]; land: Ride; water: Ride; air: Ride; pet: Pet }
const START: Saved = { exp: 0, gold: 0, point: 0, title: '', done: [], count: {}, owned: [], made: [], land: 'horse', water: 'monitor', air: 'sword', pet: 'pup' };
const KEY = 'journey', whole = (v: unknown) => (Number.isFinite(v) ? Math.floor(v as number) : 0), words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Quests, experience, gold, mounts and pets. Kept on the device; what the account holds is added on top. */
export class Journey {
  onChange?: () => void;
  onLevel?: (lv: number) => void;
  private s: Saved = structuredClone(START);
  private base: Stats = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 };

  constructor() { try { this.read(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { /* no storage or a damaged entry: a new journey */ } }

  get all(): Saved { return structuredClone(this.s); }
  restore(from?: Partial<Saved>) { this.read(from ?? null); this.keep(); }
  /** values the owner of the game keeps in the account */
  account(s: Stats = { title: 'Mortal', lv: 1, exp: 0, gold: 0, point: 0 }) { this.base = s; this.onChange?.(); }

  get stats(): Stats {
    const { base: b, s } = this, exp = Math.max(b.exp, begins(b.lv)) + s.exp;
    return { title: s.title || b.title, lv: levelAt(exp), exp, gold: Math.max(0, b.gold + s.gold), point: b.point + s.point };
  }
  /** EXP within the level, and how much the level takes */
  get progress(): [number, number] { const { exp, lv } = this.stats; return [exp - begins(lv), begins(lv + 1) - begins(lv)]; }

  count(q: Quest) { return Math.min(q.goal, Math.floor(this.s.count[q.id] ?? 0)); }
  done(q: Quest) { return this.s.done.includes(q.id); }
  ready(q: Quest) { return !this.done(q) && this.count(q) >= q.goal; }

  /** something a quest may be waiting for; resolves to the quests it completed */
  did(deed: Deed, n = 1): Quest[] {
    const open = QUESTS.filter((q) => q.deed === deed && !this.done(q) && !this.ready(q)), before = open.map((q) => this.count(q));
    for (const q of open) this.s.count[q.id] = (this.s.count[q.id] ?? 0) + n;
    if (open.some((q, i) => this.count(q) !== before[i])) this.keep();
    return open.filter((q) => this.ready(q));
  }

  /** false unless the quest is complete and its reward still waiting */
  claim(q: Quest) {
    if (!this.ready(q)) return false;
    if (q.again) this.s.count[q.id] = 0; else this.s.done.push(q.id);
    this.s.gold += q.gold; this.s.point += q.point ?? 0; if (q.title) this.s.title = q.title;
    this.learn(q.exp);
    return true;
  }

  learn(exp: number) { const { lv } = this.stats; this.s.exp += exp; this.keep(); if (this.stats.lv > lv) this.onLevel?.(this.stats.lv); }

  /** false when there is not enough gold */
  pay(gold: number) { if (this.stats.gold < gold) return false; this.s.gold -= gold; this.keep(); return true; }

  owns(k: Ride | Pet) { return this.s.owned.includes(k) || (own(RIDES, k) ? RIDES[k] : PETS[k as Pet]).price === 0; }
  buy(k: Ride | Pet) { if (this.owns(k) || !this.pay((own(RIDES, k) ? RIDES[k] : PETS[k as Pet]).price)) return false; this.s.owned.push(k); this.choose(k); return true; }
  choose(k: Ride | Pet) { if (!this.owns(k)) return; if (own(RIDES, k)) this.s[RIDES[k].where] = k; else this.s.pet = k as Pet; this.keep(); }
  /** the mount in use for land, water or air */
  ride(where: 'land' | 'water' | 'air') { return this.s[where]; }
  uses(k: Ride | Pet) { return own(RIDES, k) ? this.s[RIDES[k].where] === k : this.s.pet === k; }
  made(id: string) { return this.s.made.includes(id); }
  keepsake(id: string) { if (!this.made(id)) { this.s.made.push(id); this.keep(); } }
  get pet() { return this.s.pet; }

  private read(v: Partial<Saved> | null) {
    const c = v?.count && typeof v.count === 'object' ? v.count : {}, owned = words(v?.owned).filter((k) => own(RIDES, k) || own(PETS, k));
    this.s = { exp: Math.max(0, whole(v?.exp)), gold: whole(v?.gold), point: Math.max(0, whole(v?.point)), title: typeof v?.title === 'string' ? v.title : '', done: words(v?.done), owned, made: words(v?.made), count: Object.fromEntries(QUESTS.map((q) => [q.id, Math.max(0, whole(c[q.id]))])), land: 'horse', water: 'monitor', air: 'sword', pet: 'pup' };
    for (const w of ['land', 'water', 'air'] as const) { const k = v?.[w]; if (own(RIDES, k) && RIDES[k].where === w && this.owns(k)) this.s[w] = k; }
    if (own(PETS, v?.pet) && this.owns(v.pet)) this.s.pet = v.pet;
  }
  private keep() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* lasts until the page closes */ } this.onChange?.(); }
}
