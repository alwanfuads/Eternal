/** Builds dist-page/, the game as the files of an artifact page: `npm run page`. */
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const out = join(import.meta.dirname, '../dist-page');
process.env.VITE_PAGE = '1'; await build({ build: { outDir: out, emptyOutDir: true } });
for (const f of readdirSync(out, { recursive: true, encoding: 'utf8' })) if (/\.(glb|ktx2|bin|mp3)$/.test(f)) { const p = join(out, f); writeFileSync(`${p}.json`, JSON.stringify([gzipSync(readFileSync(p), { level: 9 }).toString('base64')])); rmSync(p); }
// an artifact is not installed as a web app
rmSync(join(out, 'manifest.webmanifest')); const html = join(out, 'index.html'); writeFileSync(html, readFileSync(html, 'utf8').replace(/<link rel="manifest"[^>]*>\n/, ''));
