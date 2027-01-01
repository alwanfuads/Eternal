import type { Inventory, Material, Stuff } from './inventory.ts';
import type { Journey } from './journey.ts';

export const STATIONS = {
  hand: { name: 'By hand', about: 'Needs nothing but your hands.' },
  campfire: { name: 'Campfire', about: 'Burns charcoal and brews remedies.' },
  workbench: { name: 'Workbench', about: 'For useful items, simple gear and bigger facilities.' },
  furnace: { name: 'Furnace', about: 'Smelts ore into ingots.' },
  smithy: { name: 'Smithy', about: 'Forges weapons, tools and gear out of metal.' },
} as const;
export type Station = keyof typeof STATIONS;

export type Kind = 'axe' | 'pickaxe' | 'sword' | 'boots' | 'ring' | 'necklace';
export type Tiers = Record<Kind, number>;
export interface Recipe {
  id: string; name: string; about: string; station: Station; tab: string; section: string; level: number; exp: number; needs: Partial<Record<Stuff, number>>;
  /** exactly one of these comes out of it */
  makes?: [Stuff, number]; gear?: [Kind, tier: number]; builds?: Station;
}

/** gear by tier; the first is made without metal */
const METALS: { id: string; name: string; bar: Material; level: number }[] = [
  { id: 'stone', name: 'Stone', bar: 'stone', level: 1 }, { id: 'iron', name: 'Iron', bar: 'iron', level: 2 }, { id: 'silver', name: 'Silver', bar: 'silver', level: 3 }, { id: 'gold', name: 'Gold', bar: 'gold', level: 5 }, { id: 'mithril', name: 'Mithril', bar: 'mithril', level: 8 },
];
const forged = (kind: Kind, noun: string, tab: string, section: string, first: Station, about: (tier: number) => string, bars: number, wood: number): Recipe[] => METALS.map((m, i) => ({
  id: `${m.id}-${kind}`, name: `${i || kind !== 'boots' ? m.name : 'Wooden'} ${noun}`, about: about(i + 1), station: i ? 'smithy' : first, tab, section, level: m.level, exp: 10 + i * 15, gear: [kind, i + 1],
  needs: i ? { [m.bar]: bars, wood: wood + i * 2, ...(i > 2 && { crystal: i - 1 }), ...(i > 3 && { spirit: 3 }) } : kind === 'boots' ? { wood: 8, fiber: 8 } : { stone: bars + 1, wood, fiber: 3 },
}));
const smelt = (id: Material, name: string, ore: Material, n: number, level: number): Recipe => ({ id: `smelt-${id}`, name: `${name} Ingot`, about: `Smelted from ${name.toLowerCase()} ore.`, station: 'furnace', tab: 'Smelting', section: 'Ingots', level, exp: 3 + level, needs: { [ore]: n, charcoal: 1 }, makes: [id, 1] });
const part = (n: number, of: number) => `${Math.round(n * of * 100)}%`;

export const LUCK = 0.06, PACE = 0.03, LASTING = 0.25, WISDOM = 0.2;
export const RECIPES: Recipe[] = [
  ...forged('axe', 'Axe', 'Tools', 'Axes', 'hand', (t) => `Brings ${t + 1} wood with every strike at a tree.`, 3, 4),
  ...forged('pickaxe', 'Pickaxe', 'Tools', 'Picks', 'hand', (t) => `Brings ${t + 1} stone with every strike at a rock, and finds ${['iron', 'iron and silver', 'iron, silver and gold', 'every ore', 'every ore, and more of it'][t - 1]}.`, 3, 4),
  { id: 'campfire', name: 'Campfire', about: STATIONS.campfire.about, station: 'hand', tab: 'Facilities', section: 'Facilities', level: 1, exp: 15, needs: { wood: 8, stone: 6 }, builds: 'campfire' },
  { id: 'workbench', name: 'Workbench', about: STATIONS.workbench.about, station: 'hand', tab: 'Facilities', section: 'Facilities', level: 1, exp: 15, needs: { wood: 12, stone: 4, fiber: 4 }, builds: 'workbench' },
  { id: 'charcoal', name: 'Charcoal', about: 'Slowly burnt wood. Feeds the furnace.', station: 'campfire', tab: 'Campfire', section: 'Fuel', level: 1, exp: 2, needs: { wood: 3 }, makes: ['charcoal', 2] },
  { id: 'pill', name: 'Swift Pill', about: 'Run 60% faster for 45 seconds.', station: 'campfire', tab: 'Campfire', section: 'Remedies', level: 1, exp: 6, needs: { blossom: 2, fiber: 2 }, makes: ['pill', 1] },
  { id: 'feather', name: 'Crane Feather', about: 'Jump twice as high for 60 seconds.', station: 'workbench', tab: 'Items', section: 'Items', level: 1, exp: 6, needs: { blossom: 1, fiber: 6 }, makes: ['feather', 1] },
  { id: 'firework', name: 'Phoenix Firework', about: 'Lights up the sky above you. Makes two.', station: 'workbench', tab: 'Items', section: 'Items', level: 2, exp: 6, needs: { charcoal: 2, fiber: 2, stone: 2 }, makes: ['firework', 2] },
  { id: 'scroll', name: 'Return Scroll', about: 'Takes you back to the Qingyun Spirit Gate.', station: 'workbench', tab: 'Items', section: 'Items', level: 2, exp: 8, needs: { fiber: 5, wood: 2, crystal: 1 }, makes: ['scroll', 1] },
  { id: 'furnace', name: 'Furnace', about: STATIONS.furnace.about, station: 'workbench', tab: 'Facilities', section: 'Facilities', level: 2, exp: 30, needs: { stone: 24, wood: 8 }, builds: 'furnace' },
  { id: 'smithy', name: 'Smithy', about: STATIONS.smithy.about, station: 'workbench', tab: 'Facilities', section: 'Facilities', level: 2, exp: 40, needs: { iron: 5, stone: 12, wood: 16 }, builds: 'smithy' },
  smelt('iron', 'Iron', 'ironore', 2, 2), smelt('silver', 'Silver', 'silverore', 2, 3), smelt('gold', 'Gold', 'goldore', 3, 5), smelt('mithril', 'Mithril', 'mithrilore', 3, 8),
  ...forged('sword', 'Sword', 'Weapons', 'Swords', 'workbench', (t) => `Your strikes ${t > 1 ? `shine like ${METALS[t - 1].name.toLowerCase()} and ` : ''}free a Spirit Stone ${part(t, LUCK)} of the time.`, 4, 2),
  ...forged('boots', 'Boots', 'Wear', 'Boots', 'workbench', (t) => `Walk, run and ride ${part(t, PACE)} faster.`, 3, 0),
  { id: 'silver-ring', name: 'Silver Ring', about: `Pills, feathers and blossoms last ${part(1, LASTING)} longer.`, station: 'smithy', tab: 'Wear', section: 'Jewelry', level: 3, exp: 30, needs: { silver: 2, crystal: 1 }, gear: ['ring', 1] },
  { id: 'spirit-ring', name: 'Spirit Ring', about: `Pills, feathers and blossoms last ${part(2, LASTING)} longer.`, station: 'smithy', tab: 'Wear', section: 'Jewelry', level: 5, exp: 60, needs: { gold: 2, spirit: 4, crystal: 2 }, gear: ['ring', 2] },
  { id: 'jade-necklace', name: 'Jade Necklace', about: `${part(1, WISDOM)} more EXP for gathering and crafting.`, station: 'smithy', tab: 'Wear', section: 'Jewelry', level: 3, exp: 40, needs: { silver: 1, spirit: 3 }, gear: ['necklace', 1] },
];

/** what one strike at a tree or a rock brings; `rnd` gives numbers in 0..1 */
export function haul(from: 'tree' | 'rock', t: Tiers, rnd: () => number): [Material, number][] {
  const got: [Material, number][] = from === 'tree' ? [['wood', 1 + t.axe]] : [['stone', 1 + t.pickaxe]];
  if (from === 'tree') { if (rnd() < 0.6) got.push(['fiber', 1 + (t.axe >> 1)]); }
  else {
    (['ironore', 'silverore', 'goldore', 'mithrilore'] as const).forEach((ore, i) => { if (t.pickaxe > i && rnd() < 0.5 - i * 0.1) got.push([ore, 1 + ((t.pickaxe - i - 1) >> 1)]); });
    if (t.pickaxe && rnd() < 0.12) got.push(['crystal', 1]);
  }
  if (rnd() < t.sword * LUCK) got.push(['spirit', 1]);
  return got;
}

/** Turns what lies in the bag into something better. */
export class Workshop {
  private items: Inventory;
  private journey: Journey;
  constructor(items: Inventory, journey: Journey) { this.items = items; this.journey = journey; }

  has(s: Station) { return s === 'hand' || this.journey.made(s); }
  owns(r: Recipe) { return !!(r.gear || r.builds) && this.journey.made(r.id); }
  /** what is still missing besides materials */
  locks(r: Recipe) { return [!this.has(r.station) && `Build a ${STATIONS[r.station].name.toLowerCase()}`, this.journey.stats.lv < r.level && `Level ${r.level}`].filter((s): s is string => !!s); }
  enough(r: Recipe) { return (Object.entries(r.needs) as [Stuff, number][]).every(([k, n]) => this.items.of(k) >= n); }
  can(r: Recipe) { return !this.owns(r) && !this.locks(r).length && this.enough(r); }

  make(r: Recipe) {
    if (!this.can(r)) return false;
    for (const [k, n] of Object.entries(r.needs) as [Stuff, number][]) this.items.add(k, -n);
    if (r.makes) this.items.add(...r.makes); else this.journey.keepsake(r.id);
    this.journey.learn(this.exp(r.exp));
    return true;
  }
  /** EXP with the necklace on */
  exp(n: number) { return Math.round(n * (1 + WISDOM * this.tiers.necklace)); }

  /** the best of every kind is always in use; 0 = none */
  get tiers(): Tiers { const t: Tiers = { axe: 0, pickaxe: 0, sword: 0, boots: 0, ring: 0, necklace: 0 }; for (const { id, gear } of RECIPES) if (gear && this.journey.made(id)) t[gear[0]] = Math.max(t[gear[0]], gear[1]); return t; }
  /** names of what the hero wears, for the bag */
  get worn() { const t = this.tiers; return (['sword', 'boots', t.ring ? 'ring' : 'necklace'] as Kind[]).flatMap((k) => RECIPES.find((r) => r.gear?.[0] === k && r.gear[1] === t[k])?.name ?? []); }
}
