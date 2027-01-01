/** Messages between client and server: JSON over one WebSocket. The client states wishes, the server states facts. */
import type { Delta, SavedDiscovery } from '../world/discovery.ts';
import type { Movement } from '../managers/PlayerPositionTracker.ts';
import type { Mode } from '../world/movement.ts';

export const PROTOCOL = 1;
/** moves per second, client → server */ export const SEND_HZ = 10;
/** snapshots per second, server → client */ export const TICK_HZ = 10;
/** other players are sent within this distance, m */ export const INTEREST = 640;

export interface Place { x: number; y: number; z: number; /** facing, degrees */ h: number; mode: Mode; mv: Movement; /** clip that is being performed and how far into it, s */ move?: string; moveTime?: number; /** ids of mount and pet */ ride?: string; pet?: string }
export type FromClient =
  | { t: 'hello'; v: number; token?: string; name: string; hero: string }
  /** `epoch`: number of the last correction seen; moves made before it are ignored */
  | ({ t: 'move'; epoch: number } & Place)
  | { t: 'portal'; to: string } | { t: 'take'; id: string } /** fell into lava */ | { t: 'rescue' } | { t: 'teleport'; x: number; y: number; z: number };
export interface Shot extends Place { id: string }
export type FromServer =
  | { t: 'welcome'; id: string; token: string; time: number; at: Place; epoch: number; discovery: SavedDiscovery; dev: boolean; taken: string[] }
  | { t: 'snap'; time: number; p: Shot[] } | { t: 'who'; id: string; name: string; hero: string } | { t: 'gone'; id: string }
  /** the only message that moves the player */ | { t: 'fix'; epoch: number; x: number; y: number; z: number; reason: string }
  | { t: 'found'; d: Delta } | { t: 'taken'; id: string; by: string } | { t: 'error'; reason: string } /** signed in elsewhere: do not reconnect */ | { t: 'bye'; reason: string };
