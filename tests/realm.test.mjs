import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PETS, QUESTS, RIDES } from '../src/game/journey.ts';
import { LANDMARKS } from '../src/world/landmarks.ts';

const sql = readFileSync(new URL('../supabase/migrations/20270101000000_realm.sql', import.meta.url), 'utf8');

test('the database pays what the game promises', () => {
  const rows = new Map([...sql.matchAll(/\('(\w+)', (\d+), (\d+), (\d+), (true|false)\)/g)].map(([, id, ...v]) => [id, v.join()]));
  assert.equal(rows.size, QUESTS.length); for (const q of QUESTS) assert.equal(rows.get(q.id), [q.exp, q.gold, q.point ?? 0, !!q.again].join(), q.id);
});
test('the database knows the price of every mount and pet', () => {
  const rows = new Map([...sql.matchAll(/\('(\w+)', (\d+)\)/g)].map(([, id, gold]) => [id, Number(gold)]));
  for (const [id, v] of Object.entries({ ...RIDES, ...PETS })) assert.equal(rows.get(id) ?? 0, v.price ?? 0, id);
});
test('every place a quest asks for exists', () => { for (const { deed } of QUESTS) if (deed.startsWith('visit ')) assert.ok(LANDMARKS.some((l) => l.name === deed.slice(6)), deed); });
