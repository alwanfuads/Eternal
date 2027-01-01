import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket from 'ws';
import { PROTOCOL, type FromServer } from '../src/net/protocol.ts';

/** the real server process with real sockets */
test('two clients meet over the network', { timeout: 20000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'eternal-')), port = 20000 + (process.pid % 20000), proc = spawn(process.execPath, ['server/main.ts', '--port', String(port), '--data', dir], { cwd: join(import.meta.dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise<void>((ok) => proc.stdout.on('data', (d) => String(d).includes('port') && ok()));
    const join1 = (name: string) => new Promise<{ ws: WebSocket; got: FromServer[] }>((ok) => { const ws = new WebSocket(`ws://127.0.0.1:${port}`), got: FromServer[] = []; ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, name, hero: 'phoenix' }))); ws.on('message', (m) => { got.push(JSON.parse(String(m)) as FromServer); if (got.length === 1) ok({ ws, got }); }); });
    const a = await join1('Ann'), b = await join1('Ben'); b.ws.send('not json'); b.ws.send('null'); b.ws.send('{"t":"move"}'); await new Promise((r) => setTimeout(r, 500));
    assert.ok(a.got.some((m) => m.t === 'who' && m.name === 'Ben')); assert.ok(a.got.some((m) => m.t === 'snap')); const s = (await (await fetch(`http://127.0.0.1:${port}/status`)).json()) as { players: number }; assert.equal(s.players, 2); assert.equal((await fetch(`http://127.0.0.1:${port}/..%2f..%2fpackage.json`)).status, 404);
    b.ws.close(); await new Promise((r) => setTimeout(r, 400)); assert.ok(a.got.some((m) => m.t === 'gone')); const w = a.got[0] as Extract<FromServer, { t: 'welcome' }>; a.ws.close(); await new Promise((r) => setTimeout(r, 200)); const files = readdirSync(dir); assert.equal(files.length, 2); assert.ok(files.every((f) => !f.includes(w.token)), 'tokens are not written in file names');
  } finally { proc.kill(); rmSync(dir, { recursive: true, force: true }); }
});
