/** the updater of the Android app (Patch.java, plain Java) against releases made by tools/site.ts; skipped without a JDK */
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { release } from '../tools/site.ts';

const root = join(import.meta.dirname, '..'), jdk = spawnSync('javac', ['-version']).status === 0;
test('the app fetches only what changed and survives broken downloads', { skip: !jdk && 'no JDK' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'patch-')), web = join(dir, 'web'), game = join(dir, 'game'), phone = join(dir, 'phone'), classes = join(dir, 'classes'); let asked: string[] = [], spoil: (path: string, d: Buffer) => Buffer | undefined = (_p, d) => d;
  const made = spawnSync('javac', ['-d', classes, join(root, 'android/app/src/main/java/io/github/alwanfuads/eternalrealms/Patch.java'), join(root, 'tests/java/PatchRun.java')], { encoding: 'utf8' }); assert.equal(made.status, 0, made.stderr);
  const server = createServer((q, s) => { asked.push(q.url!); let d: Buffer | undefined; try { d = spoil(q.url!, readFileSync(join(web, q.url!))); } catch { /* 404 */ } if (d) s.end(d); else { s.statusCode = 404; s.end(); } }); await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const put = (v: string, files: Record<string, string>) => { rmSync(game, { recursive: true, force: true }); rmSync(web, { recursive: true, force: true }); for (const [p, t] of Object.entries(files)) { mkdirSync(join(game, p, '..'), { recursive: true }); writeFileSync(join(game, p), t); } release(game, web, v); };
  const run = () => new Promise<string>((ok, no) => { asked = []; execFile('java', ['-cp', classes, 'io.github.alwanfuads.eternalrealms.PatchRun', phone, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`], (e, out) => (e ? no(e) : ok(out))); });
  try {
    mkdirSync(phone); put('1', { 'index.html': 'one', 'assets/a b.bin': 'x'.repeat(70000), 'same.txt': 'one' });
    let out = await run(); assert.match(out, /need 2\n/, 'equal files are fetched once'); assert.match(out, /playable true\nversion 1\nindex one\nstray false/); const [, done, total] = /bytes (\d+) (\d+)/.exec(out)!; assert.equal(done, total);
    out = await run(); assert.match(out, /need 0/); assert.deepEqual(asked, ['/release.txt'], 'nothing but the list when up to date');
    put('2', { 'index.html': 'two', 'assets/a b.bin': 'x'.repeat(70000) }); spoil = (p, d) => (p.startsWith('/files/') ? Buffer.concat([d.subarray(0, d.length - 9), Buffer.from('damaged!!')]) : d);
    out = await run(); assert.match(out, /error/); assert.match(out, /playable true\nversion 1\nindex one/, 'a damaged update leaves the old game alone');
    let first = true; spoil = (p, d) => { if (p.startsWith('/files/') && first) { first = false; return undefined; } return d; };
    out = await run(); assert.match(out, /need 1\n/); assert.match(out, /version 2\nindex two/, 'one failure is tried again'); assert.equal(asked.length, 3); assert.equal(readdirSync(join(phone, 'store')).length, 2, 'old files are swept away');
    spoil = () => undefined; out = await run(); assert.match(out, /error Server answered 404\nplayable true\nversion 2/, 'playable without a connection');
    spoil = (_p, d) => d; writeFileSync(join(web, 'release.txt'), 'eternal 1\nfile ../../x 1 1 index.html\n'); out = await run(); assert.match(out, /error Damaged release list/, 'a hash cannot be a path');
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});
