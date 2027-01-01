/**
 * The only list of landmarks. The 3D world, the maps, navigation, discovery and the server read positions from here;
 * elevation is taken from the world itself, never typed in twice.
 */
import type { Layer } from './constants.ts';
import { caveHeart, caves } from './caves.ts';
import { SKY_ISLANDS, type RegionId } from './geography.ts';
import { towers } from './platforms.ts';
import { placeAt, walkHeight } from './query.ts';

export type Category = 'sacred' | 'settlement' | 'sect' | 'dungeon' | 'cave' | 'summit' | 'nature' | 'ruin' | 'sky' | 'portal';
export type Interaction = { kind: 'portal' } | { kind: 'lore'; text: string } | { kind: 'rest' };
export interface Landmark {
  id: string; name: string; han: string; region: RegionId; category: Category; layer: Layer;
  x: number; y: number; z: number; description: string;
  /** reached when this close, in 3D */ radius: number;
  /** seen and put on the map from this far */ sight: number;
  /** never announced, drawn or listed before it is reached */ secret: boolean;
  interaction?: Interaction;
}

type Raw = [id: string, name: string, han: string, cat: Category, at: [number, number] | { cave: string } | { sky: string } | { tower: string }, description: string, o?: { radius?: number; sight?: number; secret?: boolean; act?: Interaction }];
const lore = (text: string): Interaction => ({ kind: 'lore', text });
const portal: Interaction = { kind: 'portal' };

const RAW: Raw[] = [
  ['ORIGIN_STELE_001', 'Origin Stele', '元始碑', 'sacred', [0, 0], 'Zero of every map in the world: X 0, Z 0. Heights are counted from the sea.', { sight: 500, act: lore('"Here the first surveyor drove a sword into the rock and called it nowhere, so that everywhere else could have a name."') }],
  ['QINGYUN_TOWN_001', 'Qingyun Town', '青雲鎮', 'settlement', [120, 130], 'Terraced town where new disciples begin.', { radius: 70, sight: 700, act: { kind: 'rest' } }],
  ['PORTAL_QINGYUN_001', 'Qingyun Spirit Gate', '青雲門', 'portal', [78, 62], 'Links every spirit gate you have stood in.', { act: portal }],
  ['STARWATCH_TOWER_001', 'Starwatch Tower', '觀星塔', 'sect', { tower: 'star' }, 'Five open floors above one another. The top one sees the Sword.', { radius: 14, sight: 600, act: lore('The brass ring on the top floor is engraved with four words: north is not up.') }],
  ['SWORD_MOUNTAIN_001', 'Heaven-Splitting Sword', '劈天劍峰', 'sacred', [-930, -1760], 'A mountain shaped like a sword, planted point down. Visible from half the realm.', { radius: 110, sight: 4200, act: lore('The wind over the blade sounds like a name. Nobody agrees on whose.') }],
  ['SWORD_TERRACE_001', 'Sword Peak Gate', '劍峰門', 'portal', [-980, -1650], 'Spirit gate below the sword.', { act: portal }],
  ['EASTERN_VALLEY_001', 'Eastern Mountain Valley', '東山谷', 'settlement', [1250, -820], 'Crossroads between the town, the forest and the frost road.', { radius: 60, sight: 600, act: { kind: 'rest' } }],
  ['PORTAL_EAST_001', 'Crossroads Spirit Gate', '東谷門', 'portal', [1290, -780], 'Spirit gate of the eastern valley.', { act: portal }],
  ['NINE_HEAVENS_FALL_001', 'Nine Heavens Falls', '九天瀑', 'nature', [-420, -1540], 'The Jade Dragon River drops seventy metres in one breath.', { radius: 90, sight: 900 }],
  ['JADE_GORGE_FALL_001', 'Jade Gorge Falls', '玉峽瀑', 'nature', [372, 1450], 'Where the river leaves the mountains.', { radius: 70, sight: 600 }],
  ['THOUSAND_SWORDS_001', 'Cave of a Thousand Swords', '萬劍窟', 'dungeon', { cave: 'sword' }, 'Every blade here was given up willingly.', { radius: 26, sight: 0, act: lore('Blades stand in the floor like reeds. One slot is empty, and it is your width.') }],
  ['CLOUDSTEP_ISLE_001', 'Cloudstep Isle', '步雲島', 'sky', { sky: 'cloudstep' }, 'First of the floating mountains. Jade discs climb to it from the south.', { radius: 50, sight: 1500 }],
  ['WHITE_CRANE_ISLE_001', 'White Crane Isle', '白鶴島', 'sky', { sky: 'crane' }, 'Cranes rest here between seasons.', { radius: 70, sight: 1700 }],
  ['HEAVENS_GATE_001', "Heaven's Gate", '南天門', 'sky', { sky: 'heaven' }, 'The highest island, with a gate that opens onto sky.', { radius: 80, sight: 2600, act: portal }],
  ['STARLIT_GARDEN_001', 'Starlit Garden', '星輝園', 'sky', { sky: 'starlit' }, 'A garden that only blooms above the clouds.', { radius: 46, secret: true, act: lore('Somebody waters this garden. The can is still wet.') }],

  ['WORLD_TREE_001', 'World Tree', '世界樹', 'sacred', [2500, -1800], 'Older than the mountains. Its roots drink from three rivers.', { radius: 150, sight: 5200, act: lore('You put a hand on the bark and feel a pulse, one beat for each of your hundred.') }],
  ['PORTAL_TREE_001', 'Rootgate', '根門', 'portal', [2400, -1625], 'Spirit gate between the roots.', { act: portal }],
  ['MOON_MIRROR_LAKE_001', 'Moon Mirror Lake', '月鏡湖', 'nature', [3235, -2885], 'A sacred lake that shows the moon by day.', { radius: 110, sight: 800 }],
  ['LUMINA_VILLAGE_001', 'Lumina, Lake Village', '月湖村', 'settlement', [3120, -2960], 'Spirit keepers live here in tall white halls.', { radius: 70, sight: 600, act: { kind: 'rest' } }],
  ['ELDER_GROVE_001', 'Elder Grove', '古木林', 'nature', [4600, -3600], 'The oldest trees after the World Tree.', { radius: 80, sight: 500 }],
  ['MOONROOT_ISLE_001', 'Moonroot Isle', '月根島', 'sky', { sky: 'moonroot' }, 'A piece of the forest that let go. Reached only in flight.', { radius: 60, sight: 1600 }],

  ['HEART_LAKE_001', 'Lake of Two Hearts', '雙心湖', 'sacred', [140, 2850], 'Seen from above the shore draws a heart. Two falls feed it, one from each wing.', { radius: 130, sight: 1400 }],
  ['TAOYUAN_VILLAGE_001', 'Taoyuan Village', '桃源村', 'settlement', [640, 3960], 'Peach orchards and slow mornings.', { radius: 70, sight: 700, act: { kind: 'rest' } }],
  ['PORTAL_HEART_001', 'Blossom Gate', '桃花門', 'portal', [590, 3915], 'Spirit gate of Heart Valley.', { act: portal }],
  ['PETAL_GROTTO_001', 'Hidden Petal Grotto', '落花洞', 'cave', { cave: 'petal' }, 'Petals drift in from nowhere.', { radius: 24, sight: 0, secret: true, act: lore('Two names are carved in the wall. The second was added much later.') }],
  ['STRAND_HARBOUR_001', 'Petal Harbour', '花港', 'settlement', [120, 6650], 'The only harbour on the southern strand.', { radius: 70, sight: 800, act: { kind: 'rest' } }],

  ['FROSTGATE_001', 'Frostgate Outpost', '霜關', 'settlement', [-480, -4020], 'Last warm fire before the ice.', { radius: 70, sight: 800, act: { kind: 'rest' } }],
  ['PORTAL_FROST_001', 'Frost Gate', '霜門', 'portal', [-430, -4060], 'Spirit gate of the north.', { act: portal }],
  ['FROZEN_PALACE_001', 'Frozen Heavenly Palace', '冰天宮', 'sacred', [-300, -6060], 'A palace of white stone. No fire has been lit in it for a thousand years.', { radius: 90, sight: 3200, act: lore('The throne faces south, toward everyone who left.') }],
  ['ICE_SILK_GLACIER_001', 'Ice Silk Glacier', '冰綾川', 'nature', [-1500, -4960], 'A river stopped in the middle of a turn.', { radius: 120, sight: 1000 }],
  ['CRYSTAL_MOUNTAIN_001', 'Crystal Crown', '晶冠峰', 'summit', [1180, -5480], 'Crystals as tall as towers.', { radius: 70, sight: 1800 }],
  ['BLUE_SILENCE_001', 'Cavern of Blue Silence', '藍寂窟', 'dungeon', { cave: 'ice' }, 'Sound does not carry here.', { radius: 30, sight: 0, act: lore('You say your own name. It comes back a moment late, in an older voice.') }],
  ['AURORA_ISLE_001', 'Aurora Isle', '極光島', 'sky', { sky: 'aurora' }, 'Floats where the northern lights begin. Reached only in flight.', { radius: 74, sight: 1800 }],

  ['MOON_OASIS_001', 'Crescent Oasis', '月牙泉', 'settlement', [-3640, 700], 'Traders, palms and the last fresh water for a day.', { radius: 70, sight: 900, act: { kind: 'rest' } }],
  ['PORTAL_DESERT_001', 'Dune Gate', '沙門', 'portal', [-3600, 655], 'Spirit gate of the desert.', { act: portal }],
  ['DRAGONBONE_CANYON_001', 'Dragonbone Canyon', '龍骨峽', 'ruin', [-5150, 3300], 'The ribs of something that was once the sky.', { radius: 80, sight: 700, act: lore('The bones are warm at night.') }],
  ['BURIED_GATE_001', 'Gate of Kuluo', '庫洛門', 'ruin', [-5385, 1010], 'Steps that lead down to a city nobody buried.', { radius: 40, sight: 600 }],
  ['BURIED_KINGDOM_001', 'Buried Kingdom of Kuluo', '庫洛地城', 'dungeon', { cave: 'buried' }, 'Streets, halls and lamps that still burn, eighty metres under the dunes.', { radius: 40, sight: 0, act: lore('The census on the wall counts nine thousand citizens, and one visitor.') }],
  ['SANDSTONE_CROWN_001', 'Sandstone Crown', '砂冠', 'summit', [-6150, 420], 'A watchtower on the last mesa before the sea.', { radius: 50, sight: 1300 }],

  ['MOUNT_ZHURONG_001', 'Mount Zhurong', '祝融山', 'summit', [5500, 4035], 'A thousand metres of black rock around a lake of fire.', { radius: 110, sight: 5200 }],
  ['PHOENIX_MOUNTAIN_001', 'Phoenix Mountain', '鳳凰山', 'sacred', [4000, 5100], 'From the air the ridges are two open wings.', { radius: 70, sight: 2600, act: lore('One feather lies on the altar. It is still burning.') }],
  ['ASHEN_GATE_001', 'Ashen Gate', '灰燼關', 'settlement', [2850, 2560], 'Border fort where the blossoms end and the ash begins.', { radius: 70, sight: 800, act: { kind: 'rest' } }],
  ['PORTAL_FIRE_001', 'Ember Spirit Gate', '炎門', 'portal', [2900, 2515], 'Spirit gate of the fire realm.', { act: portal }],
  ['EMBER_LAKE_001', 'Ember Lake', '燼湖', 'nature', [4010, 2110], 'Lava collects here before it sleeps.', { radius: 90, sight: 800 }],
  ['ZHURONG_FURNACE_001', 'Furnace of Zhurong', '祝融爐', 'dungeon', { cave: 'magma' }, 'The heat has a heartbeat.', { radius: 32, sight: 0, act: lore('Tools are laid out beside the fire as if the smith had just stepped outside.') }],
];

export const LANDMARKS: readonly Landmark[] = RAW.map(([id, name, han, category, at, description, o = {}]) => {
  let x: number, y: number, z: number, layer: Layer = 'surface';
  if (Array.isArray(at)) { [x, z] = at; y = walkHeight(x, z); }
  else if ('cave' in at) { const n = caveHeart(at.cave); ({ x, y, z } = n); layer = 'underground'; }
  else if ('sky' in at) { const s = SKY_ISLANDS.find((i) => i.id === at.sky)!; ({ x, y, z } = s); layer = 'sky'; }
  else { const t = towers.find((i) => i.id === at.tower)!; x = t.x; z = t.z; y = t.y; }
  return Object.freeze({ id: `LANDMARK_${id}`, name, han, region: placeAt(x, z).region.id, category, layer, x, y, z, description, radius: o.radius ?? 22, sight: o.sight ?? 260, secret: !!o.secret, interaction: o.act });
});
export const landmarkById = new Map(LANDMARKS.map((l) => [l.id, l]));

/** entrance of a cave as a place on the surface */
export const caveMouths = caves.map((c) => ({ id: c.def.id, name: c.def.name, x: c.nodes[0].x, y: c.nodes[0].y, z: c.nodes[0].z }));
