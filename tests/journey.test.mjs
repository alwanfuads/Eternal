import assert from 'node:assert/strict';
import test from 'node:test';
import { begins, Journey, levelAt, QUESTS } from '../src/game/journey.ts';

const store = (v) => { const m = new Map(v === undefined ? [] : [['journey', v]]); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, String(x)) }; };
const quest = (id) => QUESTS.find((q) => q.id === id);

test('levels begin where they should', () => { for (let lv = 1; lv < 200; lv++) { assert.equal(levelAt(begins(lv)), lv); assert.equal(levelAt(begins(lv + 1) - 1), lv); } });

test('a quest pays once, a repeated one every time', () => {
  store(); const j = new Journey(), q = quest('bloom'), h = quest('herbs');
  assert.equal(j.claim(q), false); assert.deepEqual(j.did('gather', 2), []); assert.deepEqual(j.did('gather'), [q]);
  assert.ok(j.claim(q)); assert.equal(j.claim(q), false); assert.equal(j.stats.gold, q.gold);
  j.did('gather', 9); assert.ok(j.claim(h)); assert.equal(j.count(h), 0); j.did('gather', 8); assert.ok(j.claim(h));
  assert.equal(new Journey().stats.gold, q.gold + 2 * h.gold);
});

test('gold cannot be overspent and things are bought once', () => {
  store(); const j = new Journey();
  assert.equal(j.buy('stag'), false); assert.equal(j.ride('land'), 'horse'); j.account({ title: 'Elder', lv: 4, exp: 0, gold: 700, point: 2 });
  assert.equal(j.stats.lv, 4); assert.ok(j.buy('stag')); assert.equal(j.ride('land'), 'stag'); assert.equal(j.ride('air'), 'sword'); assert.equal(j.stats.gold, 200); assert.equal(j.buy('stag'), false); assert.equal(j.pay(201), false);
});

test('damaged saves start a new journey', () => {
  for (const bad of ['{', '5', '[]', '{"exp":"x","owned":[1,"moon"],"land":"stag","air":"horse","pet":"__proto__","count":7,"done":{}}']) { store(bad); const j = new Journey(); assert.equal(j.stats.lv, 1, bad); assert.equal(j.ride('land'), 'horse'); assert.equal(j.ride('air'), 'sword'); assert.equal(j.pet, 'pup'); }
});
