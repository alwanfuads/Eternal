import { MAX_SPEED } from '../src/world/movement.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World, START, type Saved } from '../server/world.ts';
import { PROTOCOL, type FromServer, type Place } from '../src/net/protocol.ts';
import { fluidAt, groundHeight } from '../src/world/elevation.ts';
import { landmarkById } from '../src/world/landmarks.ts';
import { placeAt, walkHeight } from '../src/world/query.ts';
import { HOME_GATE } from '../src/world/start.ts';

function setup(dev = false) {
  let t = 10; const files = new Map<string, Saved>(), w = new World({ load: (k) => structuredClone(files.get(k)), save: (k, s) => { files.set(k, structuredClone(s)); } }, { dev, now: () => t });
  const join = (token?: string, name = 'A') => { const got: FromServer[] = [], p = w.join({ t: 'hello', v: PROTOCOL, token, name, hero: 'elf' }, (m) => got.push(m))!; return { p, got, last: <K extends FromServer['t']>(k: K) => got.findLast((m) => m.t === k) as Extract<FromServer, { t: K }> | undefined, move: (x: number, z: number, o: Partial<Place> & { epoch?: number } = {}) => w.handle(p, { t: 'move', epoch: p.epoch, h: 0, mode: 'foot', mv: 'run', x, y: Number.isFinite(x + z) ? walkHeight(x, z) : 0, z, ...o }) }; };
  return { w, files, join, wait: (s: number) => { t += s; } };
}
const { x, z } = START;

test('an honest walk is accepted', () => { const s = setup(), a = s.join(); for (let i = 1; i <= 40; i++) { s.wait(0.1); a.move(x - i * 0.65, z); } assert.equal(a.last('fix'), undefined); assert.ok(Math.abs(a.p.at.x - (x - 26)) < 1e-9); });
test('a steady excess of speed is corrected', () => { const s = setup(), a = s.join(); for (let i = 1; i <= 40 && !a.last('fix'); i++) { s.wait(0.1); a.move(x - i * 2.2, z); } const f = a.last('fix'); assert.equal(f?.reason, 'too fast'); assert.equal(f.x, a.p.at.x); });
test('teleporting, flying through rock and nonsense are refused', () => {
  const s = setup(), a = s.join(); s.wait(1); a.move(2500, -1800); assert.equal(a.last('fix')?.reason, 'too fast'); s.wait(1); a.move(x, z, { y: groundHeight(x, z) - 20 }); assert.equal(a.last('fix')?.reason, 'inside rock'); s.wait(1); a.move(NaN, z); assert.equal(a.last('fix')?.reason, 'malformed');
  s.w.handle(a.p, { t: 'teleport', x: 0, y: 212, z: 0 }); assert.match(a.last('error')!.reason, /switched off/); assert.ok(Math.hypot(a.p.at.x - x, a.p.at.z - z) < 1);
});
test('moves made before a correction are ignored', () => { const s = setup(), a = s.join(); s.wait(0.1); a.move(4000, 0); const at = { ...a.p.at }; s.wait(1); a.move(x - 1, z, { epoch: 0 }); assert.deepEqual(a.p.at, at); a.move(x - 1, z); assert.equal(a.p.at.x, x - 1); });
test('exploration is decided by the server and survives a new session', () => {
  const s = setup(true), a = s.join(), id = 'LANDMARK_PHOENIX_MOUNTAIN_001', l = landmarkById.get(id)!; assert.equal(a.p.known.state(id), 'sighted'); s.w.handle(a.p, { t: 'found', d: { cells: [1], sighted: [], reached: [id] } } as never); assert.equal(a.p.known.state(id), 'sighted', 'the client cannot unlock anything');
  s.w.handle(a.p, { t: 'teleport', x: l.x, y: l.y, z: l.z }); assert.equal(a.p.known.state(id), 'reached'); assert.ok(a.last('found')); const token = a.last('welcome')!.token; s.w.leave(a.p); const b = s.join(token); assert.equal(b.p.known.state(id), 'reached'); assert.equal(b.last('welcome')!.at.x, l.x); const c = s.join('f'.repeat(48)); assert.equal(c.p.known.state(id), 'sighted'); assert.notEqual(c.p.token, 'f'.repeat(48));
});
test('every spirit gate answers, but only to somebody who stands at one', () => {
  const s = setup(true), a = s.join(), frost = 'LANDMARK_PORTAL_FROST_001', home = landmarkById.get(HOME_GATE)!, go = (to: string) => s.w.handle(a.p, { t: 'portal', to });
  go(frost); assert.ok(a.last('error')); assert.ok(Math.abs(a.p.at.z - z) < 1, 'too far from a gate'); s.w.handle(a.p, { t: 'teleport', x: home.x + 5, y: walkHeight(home.x + 5, home.z), z: home.z });
  for (const no of ['LANDMARK_PHOENIX_MOUNTAIN_001', 'nowhere']) { go(no); assert.ok(Math.hypot(a.p.at.x - home.x, a.p.at.z - home.z) < 10, no); } go(frost); const l = landmarkById.get(frost)!; assert.ok(Math.hypot(a.p.at.x - l.x, a.p.at.z - l.z) < 40);
});
test('everybody begins on dry, level ground in Jade Spirit Valley, near a gate', () => { const g = landmarkById.get(HOME_GATE)!; assert.equal(placeAt(x, z).region.name, 'Jade Spirit Valley'); assert.equal(fluidAt(x, z), undefined); assert.ok(Math.abs(START.y - walkHeight(x, z)) < 0.5); assert.ok(Math.abs(walkHeight(x + 3, z) - walkHeight(x - 3, z)) < 3); assert.ok(Math.hypot(g.x - x, g.z - z) < 400); });
test('players see only who is near', () => { const s = setup(true), a = s.join(undefined, 'Ann'), b = s.join(undefined, '<b>Ben</b>'); s.w.tick(); assert.equal(a.last('who')?.name, 'bBenb'); assert.equal(a.last('snap')?.p.length, 1); s.w.handle(b.p, { t: 'teleport', x: -4000, y: 200, z: 1500 }); s.w.tick(); assert.equal(a.last('gone')?.id, b.p.id); const n = a.got.length; s.w.tick(); assert.equal(a.got.length, n); });
test('many small steps do not add up to speed', () => { const s = setup(), a = s.join(); for (let i = 1; i <= 150; i++) { s.wait(0.04); a.move(a.p.at.x - 0.9, z); } assert.equal(a.last('fix')?.reason, 'too fast'); assert.ok(x - a.p.at.x < MAX_SPEED.foot * 1.1 * 6 + 20); const b = s.join(); for (let i = 1; i <= 50; i++) { s.wait(0.04); b.move(x, z, { y: b.p.at.y + 1.5, mv: 'jump' }); } assert.ok(b.last('fix')); });
test('rescue works only in danger and leads to dry ground', () => {
  const s = setup(true), a = s.join(), e = { x: 4560, z: 3080 }; s.w.handle(a.p, { t: 'rescue' }); assert.equal(a.last('fix'), undefined); const f = fluidAt(e.x, e.z)!; assert.equal(f.fluid, 'lava'); s.w.handle(a.p, { t: 'teleport', x: e.x, y: f.level + 1, z: e.z }); s.w.handle(a.p, { t: 'rescue' }); assert.equal(a.last('fix')!.reason, 'Rescued'); assert.equal(fluidAt(a.p.at.x, a.p.at.z), undefined);
});
