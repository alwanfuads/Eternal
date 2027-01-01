import { isItem, type Item, type Material, type Stuff } from '../game/inventory.ts';
import type { Recipe, Station } from '../game/craft.ts';

export const glyph = (d: string, size = 'size-6', look = 'icon') => `<svg class="${look} ${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const G = {
  pack: 'M10 4.5V4a2 2 0 0 1 4 0v.5M6 10a5.5 5.5 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM6 10c2.5 2.6 9.5 2.6 12 0M12 11v3M8.5 21v-4h7v4',
  map: 'M9 4L3.5 6.500v13L9 17l6 3 5.5-2.500v-13L15 7zM9 4v13M15 7v13',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.500a3.5 3.5 0 0 1 0 6.200M18 14.500a6.5 6.5 0 0 1 3.5 5.5',
  home: 'M3.5 11.500L12 4l8.5 7.500M6 10v10h12V10M10 20v-5.500h4V20',
  gear: 'M12 8.700a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.600zM10.3 3h3.400l.5 2.6 1.8 1 2.5-.9 1.7 3-2 1.700v2.100l2 1.7-1.7 3-2.5-.9-1.8 1-.5 2.700h-3.400l-.5-2.7-1.8-1-2.5.9-1.7-3 2-1.700v-2.100l-2-1.7 1.7-3 2.5.9 1.8-1z',
  chat: 'M12 4.500c5 0 8.5 3 8.5 6.800S17 18 12 18c-.9 0-1.8-.1-2.6-.3L5 20l.8-3.700C4.4 15 3.5 13.3 3.5 11.3 3.5 7.5 7 4.5 12 4.500z',
  faces: 'M12 21a9 9 0 1 1 9-9 9 9 0 0 1-9 9zM8 14c1 2 2.4 3 4 3s3-1 4-3M8.5 9.500v.5M15.5 9.500v.5',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.500V21',
  jump: 'M6 12l6-6 6 6M6 18l6-6 6 6',
  art: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9M12 7.400v.2M12 16.400v.2',
  close: 'M6 6l12 12M18 6L6 18',
  save: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.500M5 20h14',
  female: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 14v7M9 18h6',
  male: 'M10 20a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM14 10.500L20 4M15 4h5v5',
  heart: 'M12 20C5 15 3.5 12 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 3-1.5 6-8.5 11z',
  meat: 'M13.5 4.500c4-1 7 2 6 6-1 4.5-5.5 6-9 5.500L8 18.500a2 2 0 1 1-2.5 1 2 2 0 1 1 1-2.500L9 14c-.7-3.5 0-8.3 4.5-9.500z',
  quest: 'M6 3.5h9l3.5 3.5v13.5h-12.5zM14.5 3.5V7.5h4M9 11.5h6M9 15h6',
  shop: 'M4.5 9.5L6 4.5h12l1.5 5a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0zM5.5 12v8h13v-8M10 20v-5h4v5',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.5v.2',
  run: 'M14.5 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM7 10l3.5-2.5L14 8l-2.5 5.5L15 16v5M11.5 13.5L9.5 17 5 18M14 8l2 3h3',
  sword: 'M20 4l-1.5 5.5-8 8-4-4 8-8zM5 12.5l6.5 6.5M7.5 16.5L4 20',
  horse: 'M7 21c0-5 1-7 3-8.5-2 0-3.5 1.2-5 .7L4 11.5 8.5 6 9 3.500l2 1.500c5 0 8 4 8 9.500V21M10.5 8.500v.2',
  wing: 'M3 7c5 1 8 0 11-2 3 0 6 2 7 5-3-1-4 0-5 1 0 3-2 5.5-5 6 .5-1 .5-2 0-2.5-2 1-4 .5-5-.5 1-.2 1.8-.8 2-1.5-2 0-4-2-5-5.500z',
  paw: 'M12 12c-3 0-5 2.5-5 5 0 2 1.5 3 3 2.500a6 6 0 0 1 4 0c1.5.5 3-.5 3-2.5 0-2.5-2-5-5-5zM8 9.500a1.5 2 0 1 0 0-4 1.5 2 0 0 0 0 4zM16 9.500a1.5 2 0 1 0 0-4 1.5 2 0 0 0 0 4zM4.5 13.500a1.3 1.8 0 1 0 0-3.5 1.3 1.8 0 0 0 0 3.500zM19.5 13.500a1.3 1.8 0 1 0 0-3.5 1.3 1.8 0 0 0 0 3.500z',
  drop: 'M12 3.500c4 5 6 7.7 6 10.800a6 6 0 0 1-12 0C6 11.2 8 8.5 12 3.500z',
};

/** drawn for this game: flat paint with one light and one shade */
const PICTURES: Record<Item, string> = {
  blossom: '<g transform="translate(24 24)"><g id="p"><path d="M0-3C-9-8-9-19 0-22 9-19 9-8 0-3z" fill="#ff8fc0"/><path d="M0-3C-4-9-4-17 0-22-9-19-9-8 0-3z" fill="#ffc1dd"/></g>' + [72, 144, 216, 288].map((a) => `<g transform="rotate(${a})"><path d="M0-3C-9-8-9-19 0-22 9-19 9-8 0-3z" fill="#ff8fc0"/><path d="M0-3C-4-9-4-17 0-22-9-19-9-8 0-3z" fill="#ffb3d5"/></g>`).join('') + '<circle r="5.5" fill="#e0457f"/><circle r="3" cx="-.8" cy="-.8" fill="#ffd86b"/></g>',
  pill: '<ellipse cx="24" cy="40" rx="14" ry="3" fill="#0004"/><circle cx="24" cy="24" r="16" fill="#1c9c6b"/><path d="M24 8a16 16 0 0 0-11 27.600C28 36 37 26 36 13.500A16 16 0 0 0 24 8z" fill="#45d79c"/><path d="M14 27c4-9 10-3 14-9s8-2 8-2" fill="none" stroke="#c9ffe6" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="18" cy="15.5" rx="5" ry="3" transform="rotate(-35 18 15.5)" fill="#f2fff9"/>',
  feather: '<path d="M8 41C10 20 22 6 41 6c1 17-9 30-27 30z" fill="#7fb6ee"/><path d="M8 41C12 25 24 12 41 6 22 6 10 20 8 41z" fill="#e9f6ff"/><path d="M29 27l-7 1M33 20l-7 1M24 33l-6 .5M18 15l1 6M25 10l1 6" stroke="#3c78b8" stroke-width="1.6" stroke-linecap="round"/><path d="M6 43C12 28 22 17 36 10" fill="none" stroke="#3c78b8" stroke-width="2" stroke-linecap="round"/><path d="M36 6.300L41 6l-.3 6z" fill="#e8513f"/>',
  firework: '<g transform="rotate(32 24 24)"><path d="M23 38h2v9h-2z" fill="#9a6a3a"/><path d="M17 16h14v23H17z" fill="#c9302c"/><path d="M17 16h5v23h-5z" fill="#ef5b48"/><path d="M17 20h14v3H17zM17 33h14v3H17z" fill="#ffd257"/><path d="M24 2l10 14H14z" fill="#f0a52b"/><path d="M24 2v14H14z" fill="#ffd86b"/></g><path d="M9 8l1.5 4L15 13l-4.5 1.500L9 19l-1.5-4.500L3 13l4.5-1zM38 33l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#ffe9a3"/>',
  scroll: '<path d="M11 9h25v28H11z" fill="#f3dfae"/><path d="M11 9h8v28h-8z" fill="#fff3d0"/><path d="M8 5h31a3 3 0 0 1 0 7H8a3 3 0 0 1 0-7zM8 35h31a3 3 0 0 1 0 7H8a3 3 0 0 1 0-7z" fill="#a4642e"/><path d="M8 5h31a3 3 0 0 1 2.5 2h-36A3 3 0 0 1 8 5zM8 35h31a3 3 0 0 1 2.5 2h-36a3 3 0 0 1 2.5-2z" fill="#d1934f"/><circle cx="24" cy="23.5" r="7.5" fill="none" stroke="#c9372e" stroke-width="2"/><path d="M24 18.500v10M19.5 23.500h9" stroke="#c9372e" stroke-width="2"/>',
};
export const picture = (i: Item, size = 'size-4/5') => `<svg class="${size}" viewBox="0 0 48 48" aria-hidden="true">${PICTURES[i].replace('<g id="p">', '<g>')}</svg>`;

/** frame colours by how precious a thing is */
export const TIER: Record<Item, string> = {
  blossom: 'from-[#7a4a86] to-[#a86aa8] ring-[#d59ad6]', pill: 'from-[#1f7a5c] to-[#3aa578] ring-[#7fe0b4]', feather: 'from-[#2a5a9c] to-[#4a86cc] ring-[#94c4f5]', firework: 'from-[#9a6420] to-[#cc9440] ring-[#f5cf80]', scroll: 'from-[#7a4a86] to-[#a86aa8] ring-[#d59ad6]',
};

/** place in the sheet of crafting pictures, 16 across and 15 down */
const SHEET: Record<Material | Exclude<Station, 'hand'>, number> = { wood: 0, fiber: 3, stone: 5, charcoal: 10, ironore: 25, silverore: 26, goldore: 27, mithrilore: 28, iron: 35, silver: 36, gold: 37, mithril: 38, crystal: 32, spirit: 42, campfire: 189, workbench: 190, furnace: 195, smithy: 192 };
const GEAR: Record<string, number[]> = { axe: [75, 81, 89, 97, 105], pickaxe: [76, 82, 90, 98, 106], sword: [77, 80, 88, 96, 104], boots: [140, 150, 155, 160, 165], ring: [186, 187], necklace: [185] };
const cut = (n: number, size: string) => `<i class="block shrink-0 bg-no-repeat ${size}" style="background-image:url(${import.meta.env.BASE_URL}assets/ui/crafting.webp);background-size:1600% 1500%;background-position:${((n % 16) / 15) * 100}% ${(Math.floor(n / 16) / 14) * 100}%"></i>`;
export const image = (s: Stuff, size = 'size-4/5') => (isItem(s) ? picture(s, size) : cut(SHEET[s], size));
export const frame = (s: Stuff) => (isItem(s) ? TIER[s] : s === 'spirit' || s === 'mithril' || s === 'mithrilore' ? TIER.blossom : s === 'crystal' || s === 'silver' || s === 'silverore' ? TIER.feather : s === 'gold' || s === 'goldore' ? TIER.firework : 'from-[#2c6a5c] to-[#4a9480] ring-[#8fcab4]');
export const product = (r: Recipe, size = 'size-3/4') => (r.makes ? image(r.makes[0], size) : cut(r.gear ? GEAR[r.gear[0]][r.gear[1] - 1] : SHEET[r.builds as Exclude<Station, 'hand'>], size));
export const station = (s: Station, size: string) => (s === 'hand' ? `<svg class="${size}" viewBox="0 0 48 48" aria-hidden="true"><path fill="#eef7f5" d="M9 25c-2-3 2-6 5-3l4 4V11c0-4 5-4 5 0v9l1-12c.3-4 5.3-3.6 5 .400L28.5 21l3-10.500c1-3.6 5.7-2.3 4.9 1.300L34 23l2.6-6c1.5-3.3 5.7-1.5 4.5 1.800L37 32c-2 7-6 11-13 11-6 0-9-4-15-18z"/></svg>` : cut(SHEET[s], size));
/** hammer and screwdriver */
export const TOOLS = (size: string) => `<svg class="${size}" viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate(45 24 24)"><path d="M22 3.500h4v17h-4z" fill="#dfe8ec"/><path d="M24 3.500h2v17h-2z" fill="#a9b8c0"/><path d="M21 19h6l1.5 4h-9z" fill="#8a5a12"/><path d="M19.5 23h9v17a4.5 4.5 0 0 1-9 0z" fill="#ffc53d"/><path d="M24 23h4.500v17a4.5 4.5 0 0 1-4.5 4.500z" fill="#e09a1c"/></g><g transform="rotate(-45 24 24)"><path d="M21.5 14h5v30h-5z" fill="#c98a4e"/><path d="M24 14h2.500v30H24z" fill="#9c6330"/><path d="M13 5h20c3 0 5 2 6 6l-7-1.500V15H13z" fill="#dfe8ec"/><path d="M13 10h19v5H13z" fill="#a9b8c0"/><path d="M11 4h4v12h-4z" fill="#8797a1"/></g></svg>`;
