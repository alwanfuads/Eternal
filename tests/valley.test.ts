import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { elevation } from '../src/world/elevation.ts';
import { LANDMARKS, landmarkById } from '../src/world/landmarks.ts';
import { unpackNav } from '../src/world/navgrid.ts';
import { Planner } from '../src/world/path.ts';
import { inDanger, placeAt, supportAt } from '../src/world/query.ts';
import { PEAK_GATE, VX, VZ, oldHeight } from '../src/world/valley.ts';
import { puts } from '../src/world/valleySites.ts';

test('the ground of Jade Spirit Valley is the ground of its own map', () => {
  for (let z = -1000; z <= 1000; z += 40) for (let x = -1000; x <= 1000; x += 40) {
    // the road from Petal Road is cut into the western slope, the cave into its cliff
    if (x < -900 && z < -400 || Math.hypot(x - 334, z - 200) < 40) continue;
    assert.ok(Math.abs(elevation(VX + x, VZ + z) - oldHeight(x, z)) < 0.01, `${x}, ${z}`);
  }
});

test('bridges of the valley have a floor from end to end', () => {
  const all = puts.filter((p) => p.model === 'bridge' || p.model === 'elven_bridge'); assert.equal(all.length, 6);
  for (const b of all) for (let t = -12; t <= 12; t++) { const s = supportAt(b.x + Math.sin(b.yaw) * t, b.y + 3, b.z + Math.cos(b.yaw) * t); assert.ok(s.y > b.y - 0.4, `${b.model} ${b.x}, ${b.z} at ${t}: ${s.y}`); }
});

test('every gate of the valley sets travellers down on safe ground', () => {
  const gates = LANDMARKS.filter((l) => l.region === 'jade' && l.category === 'portal'); assert.equal(gates.length, 9);
  for (const g of gates) { const x = g.x + 5, z = g.z + 9, s = supportAt(x, g.y + 3, z); assert.ok(Math.abs(s.y - g.y) < 10, `${g.name}: ${s.y} against ${g.y}`); assert.ok(!inDanger(x, s.y, z), g.name); }
  assert.equal(supportAt(PEAK_GATE[0] + 5, PEAK_GATE[1] + 3, PEAK_GATE[2] + 9).layer, 'sky');
});

test('the valley can be reached on foot, its peak only by gate or in flight', () => {
  const p = new Planner(unpackNav(new Uint8Array(gunzipSync(readFileSync(new URL('../public/assets/map/nav.bin', import.meta.url)))))), id = (n: string) => LANDMARKS.find((l) => l.name === n)!, a = landmarkById.get('LANDMARK_QINGYUN_TOWN_001')!;
  for (const n of ['Aldermoor', 'World Tree City', 'Jade Village', 'East Bay Harbor']) { const r = p.plan(a, id(n), 'walk', n); assert.ok(r.ok, n); const e = r.route.points.at(-1)!; assert.equal(placeAt(e.x, e.z).region.id, 'jade'); }
  assert.ok(!p.plan(a, id('Qingyun Peak'), 'walk', 'x').ok); assert.ok(p.plan(a, id('Qingyun Peak'), 'fly', 'x').ok);
});
