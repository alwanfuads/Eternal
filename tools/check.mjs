/** Drives the built game in a real browser: `npm run build && npm run check [solo|map|online]`. Needs Playwright on the machine. */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium, devices } = createRequire(import.meta.url)('playwright'), parts = process.argv[2] ? [process.argv[2]] : ['solo', 'map', 'online'], port = 21000 + (process.pid % 9000), data = mkdtempSync(join(tmpdir(), 'eternal-')), root = join(import.meta.dirname, '..');
mkdirSync(join(root, 'shots'), { recursive: true });
const server = spawn(process.execPath, ['server/main.ts', '--port', String(port), '--data', data, '--dev'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((ok) => server.stdout.once('data', ok));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0;
const is = (name, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok && !got ? '' : `  ${typeof got === 'string' ? got : JSON.stringify(got)}`}`); if (!ok) bad++; };
async function open(query, options = { viewport: { width: 640, height: 360 } }) {
  const c = await browser.newContext(options), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || /THREE\.WebGLProgram|missing assets/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await p.goto(`http://127.0.0.1:${port}/?dev&go&q=low&${query}`); await p.waitForFunction(() => globalThis.world?.playing, null, { timeout: 45000 }); return { p, errors, ev: (f, a) => p.evaluate(f, a), close: () => c.close() };
}
const at = () => ({ ...world.position.state, nearest: undefined, facing: world.direction.state.facing, view: world.look.state.heading });

try {
  if (parts.includes('solo')) {
    const g = await open('at=0,60&heading=0'), { p } = g, a = await g.ev(at); is('starts where asked, looking north', Math.abs(a.x) < 1 && Math.abs(a.z - 60) < 1 && (a.view < 2 || a.view > 358), { x: a.x, z: a.z, view: a.view });
    await p.keyboard.down('w'); await p.waitForTimeout(2000); await p.keyboard.up('w'); const b = await g.ev(at); is('W walks north (-Z)', b.z < a.z - 1.5 && Math.abs(b.x - a.x) < 1 && (b.facing < 3 || b.facing > 357), { dz: b.z - a.z, facing: b.facing });
    await p.keyboard.down('d'); await p.waitForTimeout(1800); await p.keyboard.up('d'); const c = await g.ev(at); is('D walks east (+X)', c.x > b.x + 1.5 && Math.abs(c.facing - 90) < 12, { dx: c.x - b.x, facing: c.facing }); await p.waitForTimeout(400);
    const d0 = await g.ev(at); await p.mouse.move(300, 150); await p.mouse.down(); await p.mouse.move(420, 150, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(400); const d = await g.ev(at); is('dragging turns the camera, not the character', Math.abs(d.view - d0.view) > 10 && Math.abs(d.facing - d0.facing) < 1, { view: [d0.view, d.view], facing: d.facing });
    await p.keyboard.press('x'); await p.keyboard.down('Space'); await p.waitForTimeout(1500); await p.keyboard.up('Space'); const f = await g.ev(at); is('flying rises above the ground', f.movement === 'fly' && f.above > 6, { above: f.above }); await p.keyboard.press('x'); await p.waitForFunction(() => world.player.grounded, null, { timeout: 9000 }); is('and lands again', Math.abs((await g.ev(at)).above) < 0.2);
    for (const m of ['player', 'compass', 'north']) { await p.keyboard.press('n'); is(`minimap mode ${m}`, (await g.ev(() => world.minimap.mode)) === m); }
    await p.keyboard.press('Backquote'); await p.waitForFunction(() => world.stats.checks.length > 8, null, { timeout: 25000 }); for (const q of await g.ev(() => world.stats.checks)) is(`validator: ${q.name}`, q.ok, q.detail); await p.waitForTimeout(500); await p.screenshot({ path: join(root, 'shots/overlay.png') });
    const seen = await g.ev(() => world.mapping.known.sighted.size); await p.reload(); await p.waitForFunction(() => globalThis.world?.playing, null, { timeout: 45000 }); is('discoveries survive a reload', (await g.ev(() => world.mapping.known.sighted.size)) >= seen && seen > 0, { seen }); is('no errors', !g.errors.length, g.errors.slice(0, 3)); await g.close();
  }
  if (parts.includes('map')) {
    const g = await open('at=60,70&heading=90', { ...devices['Pixel 5 landscape'], deviceScaleFactor: 1 }), { p } = g; await p.tap('#minimap canvas'); await p.waitForTimeout(700); is('map opens', await p.isVisible('#map'));
    const s = await g.ev(() => { const v = world.map.view, q = world.position.state, t = v.toScreen(q.x, q.z), w = v.toWorld(t.x, t.y); return { on: t.x > 0 && t.x < v.w && t.y > 0 && t.y < v.h, off: Math.hypot(w.x - q.x, w.z - q.z) }; }); is('player marker sits on the live position', s.on && s.off < 1e-6, s);
    await p.evaluate(() => { world.map.setMode('local'); }); await p.waitForTimeout(1500); const want = await g.ev(() => { const l = world.registry.get('LANDMARK_QINGYUN_TOWN_001'); return world.map.view.toScreen(l.x, l.z); }); await p.touchscreen.tap(want.x, want.y); is('tapping a landmark selects it', /Qingyun Town/.test(await p.textContent('#map-card')));
    await p.tap('#map-card [data-do=go]'); await p.waitForFunction(() => world.nav.route, null, { timeout: 15000 }); await p.waitForTimeout(300); const r = await g.ev(() => ({ way: world.way.current.id, routes: world.nav.routes.map((q) => `${q.request.label}:${q.plan.ok}`), compass: world.compass.read().target.bearing, hud: world.nav.guidance.bearing })); is('destination gives several routes', r.routes.filter((q) => q.endsWith('true')).length >= 3, r.routes); is('compass and navigation agree', r.compass === r.hud);
    for (const m of ['global', 'regional', '3d']) { await p.tap(`[data-mode="${m}"]`); await p.waitForTimeout(m === '3d' ? 2500 : 900); await p.screenshot({ path: join(root, `shots/map-${m}.png`) }); } is('3D map is drawn', await g.ev(() => world.map.wants3d && world.stats.tris > 50000)); const pick = await g.ev(() => { const r = world.map.relief, s = r.project(r.x, r.height(r.x, r.z), r.z), w = r.pick(s.x, s.y); return w && Math.hypot(w.x - r.x, w.z - r.z); }); is('3D picking returns to the same point', pick !== undefined && pick < 60, `${pick?.toFixed(1)} m`);
    await p.tap('[data-layer=underground]'); await p.tap('[data-mode=local]'); await p.waitForTimeout(700); await p.tap('#map-close'); is('map closes', !(await p.isVisible('#map'))); await p.waitForTimeout(400); await p.screenshot({ path: join(root, 'shots/phone.png') });
    const z0 = (await g.ev(at)).x, cdp = await p.context().newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); await touch('touchStart', 120, 250); await touch('touchMove', 120, 195); await p.waitForTimeout(1500); await touch('touchEnd'); const z1 = (await g.ev(at)).x; is('the touch stick walks forward', z1 - z0 > 2, `${(z1 - z0).toFixed(1)} m`); is('no errors', !g.errors.length, g.errors.slice(0, 3)); await g.close();
  }
  if (parts.includes('online')) {
    const url = `server=ws://127.0.0.1:${port}`, a = await open(url); await a.p.waitForFunction(() => world.net?.online, null, { timeout: 40000, polling: 250 }); const b = await open(url); await a.p.waitForFunction(() => world.net.others.size === 1, null, { timeout: 40000, polling: 250 }); is('players see each other', true);
    const b0 = await b.ev(at); await b.p.keyboard.down('w'); await b.p.waitForTimeout(3000); await b.p.keyboard.up('w'); await b.p.waitForTimeout(1500); const b1 = await b.ev(at), o = await a.ev(() => { const q = [...world.net.others.values()][0]; return { x: q.x, z: q.z }; }); is('the other one moves here too', Math.hypot(b1.x - b0.x, b1.z - b0.z) > 1 && Math.hypot(o.x - b1.x, o.z - b1.z) < 0.5, { moved: Math.hypot(b1.x - b0.x, b1.z - b0.z), off: Math.hypot(o.x - b1.x, o.z - b1.z) });
    await b.ev(() => { world.player.position.x += 400; }); await b.p.waitForFunction((x) => Math.abs(world.player.position.x - x) < 5, b1.x, { timeout: 8000 }).catch(() => {}); const c = await b.ev(at); is('a cheated position is taken back', Math.hypot(c.x - b1.x, c.z - b1.z) < 1, { off: Math.hypot(c.x - b1.x, c.z - b1.z) });
    await b.ev(() => { world.mapping.revealAll(); }); const n = await a.ev(() => world.mapping.known.reached.size); is('exploration comes from the server', n > 0 && (await a.ev(() => world.mapping.online)), { reached: n }); await a.p.screenshot({ path: join(root, 'shots/online.png') }); is('no errors', !a.errors.length && !b.errors.length, [...a.errors, ...b.errors].slice(0, 3)); await a.close(); await b.close();
  }
} catch (e) { is('run', false, e.message.slice(0, 600)); } finally { await browser.close(); server.kill(); rmSync(data, { recursive: true, force: true }); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
