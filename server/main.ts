/** node server/main.ts [--port 8787] [--dev]  —  game server; also serves ./dist when it exists */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { WebSocketServer } from 'ws';
import { TICK_HZ, type FromClient } from '../src/net/protocol.ts';
import { World, type Saved } from './world.ts';

const { values: o } = parseArgs({ options: { port: { type: 'string', default: process.env.PORT ?? '8787' }, dev: { type: 'boolean', default: false }, data: { type: 'string', default: join(import.meta.dirname, 'data') } } });
mkdirSync(o.data, { recursive: true });
const file = (token: string) => join(o.data, `${createHash('sha256').update(token).digest('hex')}.json`);
const world = new World({
  load: (t) => { try { return JSON.parse(readFileSync(file(t), 'utf8')) as Saved; } catch { return undefined; } },
  save: (t, s) => { const f = file(t); writeFileSync(`${f}.tmp`, JSON.stringify(s)); renameSync(`${f}.tmp`, f); },
}, { dev: o.dev });

const DIST = resolve(import.meta.dirname, '../dist'), TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2' };
const http = createServer((q, r) => {
  let path: string; try { path = decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
  if (path === '/status') { r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ players: world.players.size, chunks: world.busy })); return; }
  const f = resolve(DIST, `.${normalize(`/${path}`)}`, path.endsWith('/') ? 'index.html' : ''); if (!f.startsWith(DIST + sep) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404).end('not found'); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': f.includes(`${sep}assets${sep}`) ? 'public, max-age=86400' : 'no-cache' }); createReadStream(f).pipe(r);
});
const wss = new WebSocketServer({ server: http, maxPayload: 2048 });
wss.on('connection', (ws) => {
  let me: ReturnType<World['join']>, tokens = 40, last = Date.now(), alive = true; const wait = setTimeout(() => { if (!me) ws.close(); }, 25000);
  ws.on('pong', () => { alive = true; }); const beat = setInterval(() => { if (!alive) { ws.terminate(); return; } alive = false; ws.ping(); }, 20000);
  ws.on('message', (raw) => {
    const now = Date.now(); tokens = Math.min(40, tokens + ((now - last) / 1000) * 25); last = now; if (--tokens < 0) { ws.close(1008, 'too many messages'); return; }
    let m: FromClient; try { m = JSON.parse(String(raw)) as FromClient; if (typeof m !== 'object' || !m) return; } catch { return; }
    if (!me) { if (m.t === 'hello') { me = world.join(m, (s) => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 262144) ws.send(JSON.stringify(s)); }); if (!me) ws.close(); } return; }
    if (!world.players.has(me.id)) { ws.close(); return; } world.handle(me, m);
  });
  ws.on('close', () => { clearTimeout(wait); clearInterval(beat); if (me) world.leave(me); }); ws.on('error', () => ws.terminate());
});
setInterval(() => world.tick(), 1000 / TICK_HZ); setInterval(() => world.saveAll(), 20000);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { world.saveAll(); process.exit(0); });
http.listen(Number(o.port), () => console.log(`Eternal Realms server on port ${o.port}${o.dev ? ' (developer mode)' : ''}`));
