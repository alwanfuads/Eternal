import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { unpackNav } from '../src/world/navgrid.ts';
import { validateSpaces, validateWorld } from '../src/world/validate.ts';
import { Discovery } from '../src/world/discovery.ts';
import { groundHeight } from '../src/world/elevation.ts';
import { LANDMARKS, landmarkById } from '../src/world/landmarks.ts';
import { compassPoint, normalizeHeading, turn } from '../src/world/coords.ts';
import { placeAt, supportAt } from '../src/world/query.ts';
import { towers } from '../src/world/platforms.ts';
import { Planner } from '../src/world/path.ts';

for (const c of [...validateSpaces(), ...validateWorld()]) test(c.name, () => assert.ok(c.ok, c.detail));

test('examples of the specification', () => {
  const t = landmarkById.get('LANDMARK_WORLD_TREE_001')!; assert.deepEqual([t.x, Math.round(t.y), t.z], [2500, 320, -1800]);
  assert.equal(placeAt(1250, -820).zone, 'Eastern Mountain Valley'); assert.equal(placeAt(1250, -820).region.id, 'celestial');
});
test('headings stay below 360 and the turn takes the short way', () => { assert.equal(normalizeHeading(360), 0); assert.equal(normalizeHeading(-90), 270); assert.equal(normalizeHeading(359.999), 0); assert.equal(turn(350, 10), 20); assert.equal(turn(10, 350), -20); assert.equal(compassPoint(338), 'N'); });
test('elevation does not depend on the order of questions', () => { const P = Array.from({ length: 200 }, (_, i) => [Math.sin(i) * 7000, Math.cos(i * 1.7) * 7000]), a = P.map(([x, z]) => groundHeight(x, z)), b = [...P].reverse().map(([x, z]) => groundHeight(x, z)).reverse(); assert.deepEqual(a, b); });
test('floors above one another are kept apart', () => { const t = towers[0]; for (let f = 1; f < t.floors; f++) { const y = t.y + f * t.rise, s = supportAt(t.x, y + 0.2, t.z); assert.ok(Math.abs(s.y - y) < 0.3, `floor ${f} at ${s.y}`); } assert.ok(Math.abs(supportAt(t.x, t.y + 0.5, t.z).y - t.y) < 0.5); });
test('discovery: secrets, layers and saving', () => {
  const d = new Discovery(), s = LANDMARKS.find((l) => l.secret)!; d.visit(s.x, groundHeight(s.x, s.z), s.z, 'surface'); assert.equal(d.state(s.id), 'unknown', 'a secret is not given away from above');
  d.visit(s.x, s.y, s.z, s.layer); assert.equal(d.state(s.id), 'reached'); const e = new Discovery(); e.load(JSON.parse(JSON.stringify(d.save()))); assert.equal(e.state(s.id), 'reached'); assert.deepEqual([...e.cells], [...d.cells]); assert.equal(d.visit(s.x, s.y, s.z, s.layer), undefined, 'nothing new twice');
});
test('planner avoids water on foot and reports failure', () => {
  const p = new Planner(unpackNav(new Uint8Array(gunzipSync(readFileSync(new URL('../public/assets/map/nav.bin', import.meta.url)))))), a = landmarkById.get('LANDMARK_QINGYUN_TOWN_001')!, b = landmarkById.get('LANDMARK_EASTERN_VALLEY_001')!, r = p.plan(a, b, 'walk', 'x');
  assert.ok(r.ok); const end = r.route.points.at(-1)!; assert.ok(Math.hypot(end.x - b.x, end.z - b.z) < 20); assert.ok(r.route.length > Math.hypot(a.x - b.x, a.z - b.z) * 0.99); const no = p.plan(a, landmarkById.get('LANDMARK_MOONROOT_ISLE_001')!, 'walk', 'x'); assert.ok(!no.ok && no.reason.length > 5);
});
