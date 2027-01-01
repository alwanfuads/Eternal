/**
 * Global coordinate convention. Every system (terrain, physics, map, server) imports it from here.
 *
 * Right-handed, 1 unit = 1 metre.
 *   +X east   -X west   +Y up   +Z south   -Z north
 * X = Z = 0 is the Origin Stele in the Celestial Mountain Realm; Y = 0 is mean sea level.
 */
export const WORLD_HALF = 8192;
export const WORLD_SIZE = WORLD_HALF * 2;
/** edge of a terrain chunk; chunk boundaries lie on multiples of it */
export const CHUNK = 128;
export const CHUNKS = WORLD_SIZE / CHUNK;
/** spacing of the height lattice that is both drawn and walked on */
export const CELL = 2;
/** characters stop here; the sea goes on to the horizon */
export const PLAY_HALF = 8000;
export const SEA = 0;
export const SKY_LIMIT = 2200;
/** flying routes stay below this altitude */
export const FLIGHT_CEILING = 1000;

/** the whole map is open from the start: no mist, every place listed, every spirit gate answers. The server follows the same switch. */
export const OPEN_WORLD: boolean = true;

export type Layer = 'underground' | 'surface' | 'sky';
export interface Vec3 { x: number; y: number; z: number }
