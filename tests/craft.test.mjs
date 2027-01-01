import assert from 'node:assert/strict';
import test from 'node:test';
import { haul, RECIPES, STATIONS, Workshop } from '../src/game/craft.ts';
import { about, Inventory, MATERIALS } from '../src/game/inventory.ts';
import { begins, Journey } from '../src/game/journey.ts';

const fresh = () => { const m = new Map(); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; const items = new Inventory(), journey = new Journey(); return { items, journey, shop: new Workshop(items, journey) }; };
const NONE = { axe: 0, pickaxe: 0, sword: 0, boots: 0, ring: 0, necklace: 0 }, recipe = (id) => RECIPES.find((r) => r.id === id);

test('every recipe is complete and makes exactly one thing', () => {
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  for (const r of RECIPES) { assert.ok(STATIONS[r.station], r.id); assert.equal([r.makes, r.gear, r.builds].filter(Boolean).length, 1, r.id); assert.ok(Object.keys(r.needs).length, r.id); for (const [k, n] of Object.entries(r.needs)) assert.ok(about(k).name && n > 0, `${r.id}: ${k}`); }
});

test('everything can be made starting with bare hands', () => {
  const { items, journey, shop } = fresh(); let left = [...RECIPES]; journey.learn(begins(8));
  for (let round = 0; left.length; round++) {
    assert.ok(round < 12, `out of reach: ${left.map((r) => r.id)}`);
    for (const from of ['tree', 'rock']) for (let i = 0; i < 400; i++) for (const [m, n] of haul(from, shop.tiers, Math.random)) items.add(m, n);
    items.add('blossom', 20);
    left = left.filter((r) => !shop.make(r)); for (const r of RECIPES.filter((r) => r.makes)) while (shop.can(r) && items.of(r.makes[0]) < 40) shop.make(r);
  }
  assert.deepEqual(shop.tiers, { axe: 5, pickaxe: 5, sword: 5, boots: 5, ring: 2, necklace: 1 }); assert.deepEqual(shop.worn, ['Mithril Sword', 'Mithril Boots', 'Spirit Ring']);
});

test('crafting takes the materials, once, and only when unlocked', () => {
  const { items, journey, shop } = fresh(), axe = recipe('stone-axe'); assert.equal(shop.make(axe), false);
  for (const [k, n] of Object.entries(axe.needs)) items.add(k, n + 1);
  assert.ok(shop.make(axe)); for (const k of Object.keys(axe.needs)) assert.equal(items.of(k), 1); assert.equal(journey.stats.exp, axe.exp);
  for (const [k, n] of Object.entries(axe.needs)) items.add(k, n); assert.equal(shop.make(axe), false); assert.ok(new Journey().made('stone-axe'));
  assert.deepEqual(shop.locks(recipe('iron-axe')), ['Build a smithy', 'Level 2']);
});

test('better tools bring more, and ore needs the right pickaxe', () => {
  assert.deepEqual(haul('tree', NONE, () => 0.99), [['wood', 1]]); assert.deepEqual(haul('rock', NONE, () => 0), [['stone', 1]]);
  const ores = (t) => haul('rock', { ...NONE, pickaxe: t }, () => 0).map(([m]) => m).filter((m) => m.endsWith('ore'));
  assert.deepEqual([1, 2, 3, 4, 5].map((t) => ores(t).length), [1, 2, 3, 4, 4]); assert.ok(haul('tree', { ...NONE, sword: 1 }, () => 0).some(([m]) => m === 'spirit'));
  assert.ok(Object.keys(MATERIALS).length);
});
