/**
 * Inhabitants and resources. Each one is placed by the world seed and walks a path that depends on the clock only,
 * so every client and the server agree on where it is without sending anything.
 */
import { CHUNK } from './constants.ts';
import { S, forestDensity, groundSlope, sampleWorld } from './elevation.ts';
import { LANDMARKS } from './landmarks.ts';
import { hash2 } from './noise.ts';
import { walkHeight } from './query.ts';

export type EntityKind = 'npc' | 'monster' | 'resource';
export interface Entity { id: string; kind: EntityKind; name: string; /** model or item */ type: string; x: number; z: number; /** roaming radius */ roam: number; speed: number; phase: number; scale: number; line?: string }

const NPCS: [near: string, dx: number, dz: number, name: string, type: string, line: string][] = [
  ['QINGYUN_TOWN_001', -38, -26, 'Gatekeeper Lin', 'elf', 'The east road leads to the World Tree, the west road to the desert. Follow the compass, not the crowd.'],
  ['QINGYUN_TOWN_001', 14, 8, 'Mapmaker Shen', 'phoenix', 'I draw only what I have walked. Open your map and you will see I have not walked much.'],
  ['EASTERN_VALLEY_001', 10, -14, 'Courier Yue', 'phoenix', 'Frost road north, root road east. If you hear bells, you took the wrong one.'],
  ['LUMINA_VILLAGE_001', 8, 12, 'Keeper Sylwen', 'elf', 'The tree has been restless. Roots do not usually move on their own.'],
  ['TAOYUAN_VILLAGE_001', -12, 10, 'Orchardist Tao', 'phoenix', 'They say there is a grotto under the eastern wing. I say nothing.'],
  ['STRAND_HARBOUR_001', 8, -10, 'Harbourmaster Bo', 'phoenix', 'No ships today. No ships most days. Good fishing, though.'],
  ['FROSTGATE_001', 9, 9, 'Warden Xue', 'elf', 'Rivers up here are roads. Just do not stop to admire them.'],
  ['MOON_OASIS_001', 10, 12, 'Caravaner Idris', 'phoenix', 'There is a city below the sand. You can hear it when the wind stops.'],
  ['ASHEN_GATE_001', -10, 8, 'Sentinel Huo', 'phoenix', 'Stay off the red rivers. They are not as solid as they look.'],
  ['JADE_VILLAGE_001', 4, 10, 'Miller Ansu', 'phoenix', 'We had this valley to ourselves, until the mountains moved and there was a road in the west.'],
  ['ALDERMOOR_001', -6, 14, 'Guildmaster Rowan', 'elf', 'Swords left, spells right, complaints in the fountain. Welcome to Aldermoor.'],
  ['EAST_BAY_HARBOR_001', 8, 12, 'Ferrywoman Mei', 'phoenix', 'The big ship sails in circles. Do not tell the captain.'],
  ['WORLD_TREE_CITY_001', 9, 11, 'Archivist Ilen', 'elf', 'Our tree is a cutting of the one in the forest. She has opinions about her mother.'],
];
export const NPC_LIST: Entity[] = NPCS.map(([near, dx, dz, name, type, line], i) => { const l = LANDMARKS.find((m) => m.id === `LANDMARK_${near}`)!; return { id: `npc-${i}`, kind: 'npc', name, type, x: l.x + dx, z: l.z + dz, roam: 0, speed: 0, phase: i * 1.7, scale: 1, line }; });

const BEASTS: Record<number, [type: string, name: string, speed: number][]> = {
  0: [['wolf', 'Ridge Wolf', 1.6], ['stag', 'Jade Stag', 1.4]], 1: [['stag', 'Spirit Stag', 1.4], ['monitor', 'Moss Monitor', 1.2]], 2: [['stag', 'Blossom Stag', 1.4]],
  3: [['wolf', 'Frost Wolf King', 1.8]], 4: [['monitor', 'Dune Monitor', 1.3]], 5: [['lizard', 'Flame Lizard', 1.5]], 6: [['stag', 'Jade Stag', 1.4], ['monitor', 'River Monitor', 1.2], ['wolf', 'Ridge Wolf', 1.6]],
};
const HERBS: Record<number, [type: string, name: string]> = { 0: ['jade', 'Cloud Jade'], 1: ['herb', 'Moonleaf'], 2: ['blossom', 'Heart Blossom'], 3: ['crystal', 'Frost Crystal'], 4: ['amber', 'Sun Amber'], 5: ['ember', 'Ember Stone'], 6: ['herb', 'Spirit Herb'] };

/** wild spawns of one chunk */
export function chunkSpawns(cx: number, cz: number): Entity[] {
  const list: Entity[] = [], roll = hash2(cx, cz, 501);
  const place = (salt: number) => ({ x: (cx + 0.15 + 0.7 * hash2(cx, cz, salt)) * CHUNK, z: (cz + 0.15 + 0.7 * hash2(cx, cz, salt + 1)) * CHUNK });
  const ok = (x: number, z: number, max: number) => { const h = sampleWorld(x, z); return h > S.water + 1.5 && S.roadD > 14 && S.pad < 0.7 && groundSlope(x, z) < max; };
  if (roll < 0.16) { const p = place(510); if (ok(p.x, p.z, 0.5)) { const b = BEASTS[S.region], [type, name, speed] = b[Math.floor(hash2(cx, cz, 512) * b.length)]; list.push({ id: `m${cx}_${cz}`, kind: 'monster', type, name, speed, ...p, roam: 11 + 10 * hash2(cx, cz, 513), phase: hash2(cx, cz, 514) * 100, scale: 0.9 + 0.35 * hash2(cx, cz, 515) }); } }
  if (roll > 0.62) { const p = place(520); if (ok(p.x, p.z, 0.8)) { const [type, name] = HERBS[S.region]; list.push({ id: `r${cx}_${cz}`, kind: 'resource', type, name, speed: 0, ...p, roam: 0, phase: 0, scale: 0.8 + 0.5 * hash2(cx, cz, 523) }); } }
  return list;
}

/** where an entity is at `time` seconds, which way it faces (heading in radians, 0 = north, clockwise) and how fast it walks */
export function entityAt(e: Entity, time: number, out: { x: number; y: number; z: number; heading: number; speed: number }) {
  if (!e.roam) { out.x = e.x; out.z = e.z; out.heading = e.phase; out.speed = 0; }
  else {
    // walks an ellipse, resting during a third of every round
    const round = (6.5 * e.roam) / e.speed, t = ((time / round + e.phase) % 1 + 1) % 1, go = Math.min(1, t / 0.68), a = go * Math.PI * 2 + e.phase;
    out.x = e.x + Math.cos(a) * e.roam; out.z = e.z + Math.sin(a) * e.roam * 0.8; out.speed = t < 0.68 ? e.speed * 1.4 : 0;
    const dx = -Math.sin(a), dz = Math.cos(a) * 0.8; out.heading = Math.atan2(dx, -dz);
  }
  out.y = walkHeight(out.x, out.z);
  return out;
}

/** used by tests and the planner of the forest */
export const densityAt = (x: number, z: number) => { const h = sampleWorld(x, z); return forestDensity(x, z, h, groundSlope(x, z)); };
