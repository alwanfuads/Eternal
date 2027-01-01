import assert from 'node:assert/strict';
import test from 'node:test';
import { Inventory, ITEMS, loot, SLOTS } from '../src/game/inventory.ts';

const store = (bag) => { const m = new Map(bag === undefined ? [] : [['bag', bag]]); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('items are used up, kept between visits and never negative', () => {
  store(); const a = new Inventory(), n = a.of('scroll');
  for (let i = 0; i < n; i++) assert.ok(a.take('scroll'));
  assert.equal(a.take('scroll'), false); assert.equal(a.of('scroll'), 0);
  a.add('pill'); const b = new Inventory();
  assert.equal(b.of('scroll'), 0); assert.equal(b.of('pill'), a.of('pill'));
});

test('damaged saves do not break the bag', () => {
  for (const bad of ['{', '5', '[]', '{"pill":"x","blossom":-4,"scroll":1e9}']) { store(bad); const i = new Inventory(); for (const s of SLOTS) assert.ok(Number.isInteger(i.of(s)) && i.of(s) >= 0 && i.of(s) <= 99, `${bad} ${s}`); }
});

test('every blossom holds a real item', () => { for (let r = 0; r < 1; r += 0.01) assert.ok(ITEMS[loot(r)]); });
