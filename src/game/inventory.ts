export const ITEMS = {
  blossom: { name: 'Spirit Blossom', about: 'Grows where qi gathers. Run 30% faster for 20 seconds.', color: '#ff9fc6', icon: 'M12 13c-3-1-4-5 0-9 4 4 3 8 0 9zM12 13c-4 1-7-1-8-5 4-1 7 1 8 5zM12 13c4 1 7-1 8-5-4-1-7 1-8 5zM12 13v7M12 20c-2 0-4-1-5-3' },
  pill: { name: 'Swift Pill', about: 'Refined by the elders of Qingyun. Run 60% faster for 45 seconds.', color: '#7ff0c0', icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 10a4 4 0 0 1 3-2.6' },
  feather: { name: 'Crane Feather', about: 'Light as a crane. Jump twice as high for 60 seconds.', color: '#cfe6ff', icon: 'M5 20L16 9M19 4c-7 0-12 4-12 12 7 1 12-4 12-12zM9 13h5M11 10h5' },
  firework: { name: 'Phoenix Firework', about: 'Lights up the sky above you. Best after sunset.', color: '#ffb05c', icon: 'M12 21v-8M12 9V3M12 9l5-4M12 9L7 5M12 9l6 2M12 9l-6 2' },
  scroll: { name: 'Return Scroll', about: 'Takes you back to the Qingyun Spirit Gate.', color: '#f2d48c', icon: 'M7 4h11v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-1h8v1a2 2 0 0 0 3 2M7 4a2 2 0 0 0-2 2v11M10 8h5M10 12h5' },
} as const;
export type Item = keyof typeof ITEMS;
export const SLOTS = Object.keys(ITEMS) as Item[];

export const MATERIALS = {
  wood: { name: 'Wood', about: 'Strike a tree. An axe brings more.' },
  fiber: { name: 'Fiber', about: 'Comes off the bark when you strike a tree.' },
  stone: { name: 'Stone', about: 'Strike a rock. A pickaxe brings more.' },
  charcoal: { name: 'Charcoal', about: 'Burnt from wood at a campfire. Feeds the furnace.' },
  ironore: { name: 'Iron Ore', about: 'Hides in rocks. Needs a pickaxe.' },
  silverore: { name: 'Silver Ore', about: 'Hides in rocks. Needs an iron pickaxe.' },
  goldore: { name: 'Gold Ore', about: 'Hides in rocks. Needs a silver pickaxe.' },
  mithrilore: { name: 'Mithril Ore', about: 'Hides in rocks. Needs a gold pickaxe.' },
  iron: { name: 'Iron Ingot', about: 'Smelted from iron ore.' },
  silver: { name: 'Silver Ingot', about: 'Smelted from silver ore.' },
  gold: { name: 'Gold Ingot', about: 'Smelted from gold ore.' },
  mithril: { name: 'Mithril Ingot', about: 'Light as silk, harder than steel.' },
  crystal: { name: 'Crystal', about: 'Found in rocks now and then. Needs a pickaxe.' },
  spirit: { name: 'Spirit Stone', about: 'Freed from trees and rocks by the strike of a sword.' },
} as const;
export type Material = keyof typeof MATERIALS;
export type Stuff = Item | Material;
const MATTER = Object.keys(MATERIALS) as Material[], ALL: Stuff[] = [...SLOTS, ...MATTER];
export const isItem = (s: Stuff): s is Item => Object.hasOwn(ITEMS, s);
export const about = (s: Stuff): { name: string; about: string } => (isItem(s) ? ITEMS[s] : MATERIALS[s]);

const KEY = 'bag', START: Partial<Record<Stuff, number>> = { blossom: 3, pill: 2, feather: 2, firework: 3, scroll: 1 }, MAX = 99, PILE = 999;

const amount = (v: unknown, i: Stuff) => { const n = Number(v); return Number.isFinite(n) ? Math.min(isItem(i) ? MAX : PILE, Math.max(0, Math.floor(n))) : 0; };

const fill = (from: Partial<Record<Stuff, unknown>>) => Object.fromEntries(ALL.map((i) => [i, amount(from[i] ?? 0, i)])) as Record<Stuff, number>;

/** What the heroes carry. Shared by both and kept between visits. */
export class Inventory {
  private count = fill(START);
  onChange?: () => void;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<Stuff, unknown>> | null;
      if (saved) this.count = fill(saved);
    } catch { /* no storage or a damaged entry: start with the first bag */ }
  }

  of(i: Stuff) { return this.count[i]; }
  add(i: Stuff, n = 1) { this.set(i, this.count[i] + n); }
  /** false when there is none left */
  take(i: Item) { if (this.count[i] < 1) return false; this.set(i, this.count[i] - 1); return true; }

  /** materials there are any of */
  get matter() { return MATTER.filter((m) => this.count[m]); }
  get all(): Record<Stuff, number> { return { ...this.count }; }
  /** everything at once, from an account; without it the first bag */
  restore(from: Partial<Record<string, number>> = START) { this.count = fill(from); this.keep(); }

  private set(i: Stuff, n: number) {
    this.count[i] = amount(n, i);
    this.keep();
  }

  private keep() {
    try { localStorage.setItem(KEY, JSON.stringify(this.count)); } catch { /* lasts until the page closes */ }
    this.onChange?.();
  }
}

/** what a spirit blossom hides, for a random number in 0..1 */
export function loot(r: number): Item { return r < 0.7 ? 'blossom' : r < 0.8 ? 'pill' : r < 0.9 ? 'feather' : r < 0.98 ? 'firework' : 'scroll'; }
