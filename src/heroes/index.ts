import { elf } from './elf.ts';
import { inosuke } from './inosuke.ts';
import { phoenix } from './phoenix.ts';
import type { Kit } from './kit.ts';

/** every hero that can be played, in the order of the lobby */
export const KITS: Kit[] = [elf, inosuke, phoenix];
export const kitOf = (id: string) => KITS.find((k) => k.id === id) ?? elf;
export const place = (id?: string) => KITS.findIndex((k) => k.id === id);
