/** Authored geography. Everything here is in world metres, see constants.ts for the axes. */

export type RegionId = 'celestial' | 'forest' | 'heart' | 'frozen' | 'desert' | 'fire' | 'jade';
export interface Region { id: RegionId; name: string; han: string; /** centre of influence */ x: number; z: number; /** larger = the border moves away from this centre */ reach: number; /** known from the start */ open?: boolean; ink: string; blurb: string }

/** index in this array is the numeric region id used in tiles, nav data and the network protocol */
export const REGIONS: Region[] = [
  { id: 'celestial', name: 'Celestial Mountain Realm', han: '天山界', x: 0, z: -500, reach: 0, open: true, ink: '#5d7a63', blurb: 'Sword peaks, pine ridges and floating mountains above the cloud sea.' },
  { id: 'forest', name: 'Ancient Spirit Forest', han: '古靈林', x: 4300, z: -2500, reach: 200, ink: '#3f6b4a', blurb: 'The World Tree and the woods that grew from its roots.' },
  { id: 'heart', name: 'Heart Valley', han: '心谷', x: 100, z: 3700, reach: 0, ink: '#a56f7d', blurb: 'A heart-shaped lake between two mountain wings, in bloom all year.' },
  { id: 'frozen', name: 'Frozen Immortal Realm', han: '冰仙域', x: -900, z: -5600, reach: 0, ink: '#8aa3b5', blurb: 'Glaciers, crystal peaks and the palace that never thaws.' },
  { id: 'desert', name: 'Eternal Desert Realm', han: '永漠界', x: -5200, z: 1700, reach: 100, ink: '#b98f4e', blurb: 'Golden dunes over a civilization that went underground.' },
  { id: 'fire', name: 'Infernal Fire Realm', han: '炎獄界', x: 5100, z: 3700, reach: 0, ink: '#8c4434', blurb: 'Black mountains, rivers of lava and the nest of the Phoenix.' },
  // the last one is the measured map of valley.ts; its centre is the middle of that map
  { id: 'jade', name: 'Jade Spirit Valley', han: '翠靈谷', x: 2048, z: 6528, reach: 0, ink: '#3f7f6a', blurb: 'River falls, rice terraces, a city under a great tree and a garden on the tip of a sword.' },
];

/** named places inside a region; the closest one that contains the point wins */
export interface Zone { name: string; x: number; z: number; r: number }
export const ZONES: Zone[] = [
  { name: 'Qingyun Terrace', x: 60, z: 60, r: 420 }, { name: 'Eastern Mountain Valley', x: 1250, z: -820, r: 620 }, { name: 'Sword Peak', x: -900, z: -1700, r: 800 }, { name: 'Cloud Sea Isles', x: -1750, z: -900, r: 700 }, { name: 'Jade Bamboo Slopes', x: 700, z: 900, r: 750 }, { name: 'Pine Wind Ridge', x: 1100, z: -2100, r: 800 }, { name: 'Sunset Pass', x: -2300, z: 500, r: 800 },
  { name: 'World Tree Sanctuary', x: 2500, z: -1800, r: 620 }, { name: 'Moon Mirror Shore', x: 3500, z: -2700, r: 650 }, { name: 'Whispering Roots', x: 4300, z: -1500, r: 800 }, { name: 'Elder Grove', x: 4600, z: -3600, r: 1000 }, { name: 'Silver Delta', x: 6400, z: -2500, r: 1100 },
  { name: 'Lake of Two Hearts', x: 0, z: 3330, r: 620 }, { name: 'West Wing Mountains', x: -950, z: 3400, r: 620 }, { name: 'East Wing Mountains', x: 950, z: 3400, r: 620 }, { name: 'Blossom Lowlands', x: 0, z: 4700, r: 900 }, { name: 'Southern Strand', x: 100, z: 6500, r: 1200 },
  { name: 'Palace Plateau', x: -300, z: -6000, r: 620 }, { name: 'Ice Silk Glacier', x: -2000, z: -4900, r: 900 }, { name: 'Crystal Mountains', x: 1100, z: -5400, r: 900 }, { name: 'Frostgate', x: -500, z: -4000, r: 800 }, { name: 'Northern Ice Coast', x: -1000, z: -7200, r: 1300 },
  { name: 'Golden Dune Sea', x: -5600, z: 2000, r: 1100 }, { name: 'Dragonbone Canyon', x: -5200, z: 3200, r: 800 }, { name: 'Crescent Oasis', x: -3900, z: 900, r: 520 }, { name: 'Sandstone Crowns', x: -6000, z: 200, r: 1000 }, { name: 'Buried Kingdom', x: -5400, z: 1000, r: 520 },
  { name: 'Mount Zhurong', x: 5500, z: 4300, r: 1250 }, { name: 'Phoenix Mountain', x: 4000, z: 5100, r: 850 }, { name: 'Obsidian Cliffs', x: 6300, z: 2700, r: 950 }, { name: 'Ember Fields', x: 4200, z: 2600, r: 800 }, { name: 'Ashen Gate', x: 2800, z: 2600, r: 700 },
  { name: 'World Tree City', x: 2048, z: 6428, r: 170 }, { name: 'Aldermoor', x: 1473, z: 6058, r: 110 }, { name: 'Jade Village', x: 1608, z: 6998, r: 70 }, { name: 'East Bay Harbor', x: 2688, z: 6846, r: 120 }, { name: 'Fire Mountain', x: 1213, z: 5693, r: 190 }, { name: 'Sky Lake', x: 2420, z: 6342, r: 190 }, { name: 'West Lake', x: 1726, z: 6464, r: 110 }, { name: 'Cliff Pavilion', x: 2354, z: 6704, r: 70 }, { name: 'Sansui Cove', x: 2498, z: 6433, r: 60 }, { name: 'Delta Paddies', x: 2248, z: 7218, r: 190 }, { name: 'Qingyun Peak', x: 1826, z: 5792, r: 130 },
];

export type Fluid = 'water' | 'ice' | 'lava';
/** control points: x, z, surface level, half width. Levels never rise downstream. */
export interface River { id: string; name: string; fluid: Fluid; pts: [number, number, number, number][] }
export const RIVERS: River[] = [
  { id: 'jade', name: 'Jade Dragon River', fluid: 'water', pts: [[-620, -2150, 455, 7], [-520, -1800, 410, 9], [-470, -1600, 392, 11], [-462, -1572, 318, 12], [-380, -1200, 272, 14], [-60, -820, 232, 16], [330, -430, 198, 18], [440, 150, 184, 20], [300, 800, 168, 22], [330, 1420, 156, 23], [334, 1450, 122, 24], [260, 2100, 104, 26], [120, 2600, 93, 28], [0, 2980, 90.5, 26], [0, 3090, 90, 26]] },
  { id: 'rose', name: 'Rose Water', fluid: 'water', pts: [[0, 3840, 90, 20], [0, 3920, 89, 22], [90, 4300, 82, 26], [-200, 5100, 56, 30], [-120, 6100, 22, 38], [120, 7000, 1, 60], [160, 7700, 0, 90]] },
  { id: 'westfall', name: 'West Wing Falls', fluid: 'water', pts: [[-1000, 3120, 300, 5], [-720, 3090, 262, 7], [-560, 3080, 244, 8], [-538, 3082, 94, 9], [-400, 3130, 90, 10]] },
  { id: 'eastfall', name: 'East Wing Falls', fluid: 'water', pts: [[1010, 3060, 320, 5], [740, 3070, 276, 7], [560, 3080, 250, 8], [538, 3082, 94, 9], [400, 3130, 90, 10]] },
  { id: 'spirit', name: 'Spirit River', fluid: 'water', pts: [[3760, -2640, 205, 16], [4050, -2300, 176, 18], [4500, -2050, 138, 20], [5200, -2200, 82, 24], [5900, -2150, 40, 32], [6700, -2450, 8, 46], [7300, -2400, 0, 70], [7900, -2500, 0, 95]] },
  { id: 'rootspring', name: 'Root Spring', fluid: 'water', pts: [[2760, -2100, 300, 6], [2960, -2330, 262, 8], [3130, -2500, 220, 9], [3260, -2580, 206, 10]] },
  { id: 'silk', name: 'Ice Silk River', fluid: 'ice', pts: [[-900, -5300, 560, 14], [-1500, -5000, 455, 20], [-2200, -4800, 330, 24], [-3100, -4700, 205, 28], [-4300, -4900, 110, 32], [-5600, -5000, 32, 42], [-6700, -5000, 0, 70], [-7600, -5200, 0, 95]] },
  { id: 'sunset', name: 'Sunset River', fluid: 'water', pts: [[-1250, 150, 262, 8], [-1900, 480, 205, 11], [-2600, 520, 158, 14], [-3250, 700, 118, 16], [-3760, 860, 96, 16]] },
  { id: 'phlegethon', name: 'Molten Serpent', fluid: 'lava', pts: [[5180, 3830, 560, 8], [4900, 3450, 380, 12], [4560, 3080, 250, 16], [4330, 2640, 186, 20], [4220, 2400, 180, 20]] },
  { id: 'searfall', name: 'Searing Descent', fluid: 'lava', pts: [[5820, 4650, 560, 8], [6150, 5050, 330, 13], [6500, 5400, 120, 18], [6820, 5650, 6, 28], [7050, 5850, 1, 40]] },
];

/** `r` is the radius; for the heart it is the overall scale and z is the lower tip, which points south */
export interface Lake { id: string; name: string; x: number; z: number; r: number; rz?: number; level: number; depth: number; fluid: Fluid; shape: 'ellipse' | 'heart' }
export const LAKES: Lake[] = [
  { id: 'heart', name: 'Lake of Two Hearts', x: 0, z: 3880, r: 860, level: 90, depth: 26, fluid: 'water', shape: 'heart' },
  { id: 'moon', name: 'Moon Mirror Lake', x: 3500, z: -2760, r: 300, rz: 230, level: 205, depth: 18, fluid: 'water', shape: 'ellipse' },
  { id: 'oasis', name: 'Crescent Oasis', x: -3930, z: 920, r: 190, rz: 130, level: 95, depth: 9, fluid: 'water', shape: 'ellipse' },
  { id: 'oasis2', name: 'Mirage Pool', x: -6300, z: 1500, r: 110, rz: 85, level: 128, depth: 7, fluid: 'water', shape: 'ellipse' },
  { id: 'cloud', name: 'Cloud Washing Pool', x: -560, z: -1440, r: 110, rz: 90, level: 318, depth: 9, fluid: 'water', shape: 'ellipse' },
  { id: 'glacier', name: 'Silent Mirror', x: 300, z: -5000, r: 330, rz: 220, level: 430, depth: 12, fluid: 'ice', shape: 'ellipse' },
  { id: 'crater', name: 'Heart of Zhurong', x: 5500, z: 4300, r: 170, level: 860, depth: 15, fluid: 'lava', shape: 'ellipse' },
  { id: 'ember', name: 'Ember Lake', x: 4200, z: 2280, r: 170, rz: 140, level: 180, depth: 10, fluid: 'lava', shape: 'ellipse' },
];

/** dry gorge: x, z, floor level, half width */
export const CANYONS: { id: string; name: string; pts: [number, number, number, number][] }[] = [
  { id: 'dragonbone', name: 'Dragonbone Canyon', pts: [[-6500, 2750, 150, 20], [-6050, 3050, 92, 38], [-5600, 3080, 74, 52], [-5150, 3300, 62, 60], [-4700, 3260, 66, 50], [-4250, 3480, 92, 36], [-3900, 3400, 150, 18]] },
];

/** ground levelled for settlements and monuments: full strength inside r, gone after `fall` more metres */
export interface Pad { x: number; z: number; r: number; fall: number; y: number }
export const PADS: Pad[] = [
  { x: 0, z: 0, r: 46, fall: 260, y: 212 }, { x: 120, z: 130, r: 95, fall: 220, y: 212 },
  { x: 1250, z: -820, r: 120, fall: 520, y: 184 }, { x: 2500, z: -1800, r: 250, fall: 900, y: 320 }, { x: -900, z: -1700, r: 120, fall: 500, y: 560 },
  { x: -300, z: -6000, r: 190, fall: 620, y: 640 }, { x: -3640, z: 700, r: 80, fall: 200, y: 101 }, { x: -5400, z: 1000, r: 70, fall: 260, y: 168 },
  { x: 640, z: 3960, r: 95, fall: 260, y: 97 }, { x: 3120, z: -2960, r: 90, fall: 260, y: 214 }, { x: -480, z: -4020, r: 90, fall: 300, y: 330 },
  { x: 2850, z: 2560, r: 85, fall: 260, y: 178 }, { x: 4000, z: 5100, r: 60, fall: 160, y: 760 }, { x: -6150, z: 420, r: 60, fall: 220, y: 236 },
  { x: 120, z: 6650, r: 85, fall: 240, y: 7 }, { x: -1900, z: 250, r: 40, fall: 200, y: 246 }, { x: 1180, z: -5480, r: 60, fall: 200, y: 560 },
];

/** roads are graded into the terrain and bridged over rivers; x, z control points */
export const ROADS: { id: string; name: string; pts: [number, number][] }[] = [
  { id: 'east', name: 'Azure Road', pts: [[120, 130], [260, 40], [560, -120], [860, -480], [1250, -820], [1620, -1150], [2060, -1450], [2420, -1600]] },
  { id: 'forest', name: 'Root Road', pts: [[2420, -1600], [2330, -1900], [2560, -2400], [2860, -2800], [3120, -2960]] },
  { id: 'south', name: 'Blossom Road', pts: [[120, 130], [40, 420], [-60, 900], [60, 1500], [20, 1950], [380, 2350], [760, 2560], [1180, 2900], [1330, 3350], [1050, 3760], [640, 3960]] },
  { id: 'strand', name: 'Petal Road', pts: [[640, 3960], [430, 4380], [330, 4900], [220, 5500], [330, 6100], [120, 6650]] },
  { id: 'ash', name: 'Ash Road', pts: [[760, 2560], [1300, 2420], [1900, 2500], [2400, 2600], [2850, 2560], [3350, 2420], [3800, 2050], [4300, 1950], [4750, 2150], [5050, 2600], [5400, 2950]] },
  { id: 'phoenix', name: 'Feather Path', pts: [[2850, 2560], [3050, 3100], [3250, 3700], [3350, 4300], [3600, 4700], [3820, 4940], [4000, 5100]] },
  { id: 'west', name: 'Sunset Road', pts: [[120, 130], [-250, 200], [-700, 60], [-1200, -60], [-1900, 250], [-2400, 340], [-2950, 420], [-3400, 560], [-3640, 700], [-4150, 640], [-4700, 760], [-5400, 1000], [-5800, 800], [-6150, 420]] },
  { id: 'bone', name: 'Bone Trail', pts: [[-5400, 1000], [-5250, 1500], [-5500, 2100], [-6000, 2500], [-6300, 2820], [-6050, 3050], [-5600, 3080], [-5150, 3300], [-4700, 3260]] },
  { id: 'sword', name: 'Sword Path', pts: [[0, 0], [-160, -380], [-360, -760], [-760, -1040], [-1120, -1300], [-900, -1620]] },
  { id: 'north', name: 'Frost Road', pts: [[860, -480], [820, -1100], [620, -1750], [300, -2400], [60, -3000], [-250, -3550], [-480, -4020], [-260, -4500], [-130, -5050], [-420, -5500], [-300, -5900]] },
  { id: 'jade', name: 'Jade Road', pts: [[330, 6100], [470, 5960], [660, 5930], [840, 5990], [1038, 6056]] },
  { id: 'crystal', name: 'Crystal Path', pts: [[-130, -5050], [260, -5340], [700, -5400], [1180, -5480]] },
];

/** hills that rise from the sea */
export const ISLANDS: { name: string; x: number; z: number; r: number; h: number }[] = [
  { name: 'Turtle Isle', x: 7350, z: 300, r: 520, h: 120 }, { name: 'Twin Pearl Isles', x: -3200, z: 7500, r: 420, h: 80 }, { name: 'Lone Crane Isle', x: 7300, z: -6900, r: 600, h: 190 }, { name: 'Mirage Isle', x: -7750, z: -2200, r: 340, h: 90 }, { name: 'Cinder Isle', x: 7500, z: 7200, r: 430, h: 150 },
];

/** chambers joined by tunnels: dx, dz from the mouth, drop below the mouth, radius, ceiling height */
export interface CaveDef { id: string; name: string; kind: 'stone' | 'ice' | 'magma' | 'ruin' | 'bloom' | 'crystal'; x: number; z: number; nodes: [number, number, number, number, number][] }
export const CAVES: CaveDef[] = [
  { id: 'sword', name: 'Cave of a Thousand Swords', kind: 'stone', x: -230, z: -330, nodes: [[-70, -20, 26, 7, 7], [-150, -50, 46, 24, 16], [-240, -20, 58, 7, 7], [-320, -60, 70, 34, 22]] },
  { id: 'petal', name: 'Hidden Petal Grotto', kind: 'bloom', x: 900, z: 3960, nodes: [[70, 10, 20, 6, 6], [150, -30, 34, 20, 14], [230, 0, 40, 6, 6], [300, 40, 46, 28, 18]] },
  { id: 'ice', name: 'Cavern of Blue Silence', kind: 'ice', x: -560, z: -5170, nodes: [[-70, -40, 28, 7, 7], [-150, -90, 50, 26, 18], [-230, -150, 66, 8, 8], [-310, -220, 84, 36, 26]] },
  { id: 'buried', name: 'Buried Kingdom of Kuluo', kind: 'ruin', x: -5330, z: 1060, nodes: [[70, 30, 30, 8, 8], [150, 70, 62, 14, 12], [260, 130, 84, 70, 42], [380, 190, 88, 12, 12], [470, 240, 92, 48, 30]] },
  { id: 'magma', name: 'Furnace of Zhurong', kind: 'magma', x: 5430, z: 2990, nodes: [[60, 60, 30, 8, 8], [110, 140, 58, 28, 18], [150, 240, 80, 8, 8], [190, 340, 96, 40, 26]] },
  { id: 'jade', name: 'Spirit Crystal Cave', kind: 'crystal', x: 2382, z: 6747, nodes: [[3, -20, 1, 5, 5], [-2, -34, 2, 5, 6], [-6, -51, 3, 12, 9], [-3, -68, 3, 5, 5]] },
];

/** floating islands: y is the walkable top. `steps`: jade discs climb to it from that bearing */
export const SKY_ISLANDS: { id: string; name: string; x: number; z: number; r: number; y: number; steps?: number }[] = [
  { id: 'cloudstep', name: 'Cloudstep Isle', x: -1560, z: -760, r: 62, y: 520, steps: 120 },
  { id: 'crane', name: 'White Crane Isle', x: -1800, z: -960, r: 88, y: 590 },
  { id: 'heaven', name: "Heaven's Gate", x: -2080, z: -1180, r: 120, y: 690 },
  { id: 'starlit', name: 'Starlit Garden', x: -1480, z: -1160, r: 54, y: 640 },
  { id: 'moonroot', name: 'Moonroot Isle', x: 2950, z: -1330, r: 70, y: 560 },
  { id: 'aurora', name: 'Aurora Isle', x: 520, z: -6220, r: 84, y: 880 },
];
/** chains of jade discs between floating islands */
export const SKY_BRIDGES: [string, string][] = [['cloudstep', 'crane'], ['crane', 'heaven'], ['cloudstep', 'starlit']];

/** open towers with several floors above the same ground point */
export const TOWERS: { id: string; name: string; x: number; z: number; r: number; floors: number; rise: number }[] = [
  { id: 'star', name: 'Starwatch Tower', x: 205, z: 95, r: 9, floors: 5, rise: 8 },
];
