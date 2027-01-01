/** Builds dist-site/, what the public address serves: the page from site/, the app, and the game as a patch for the app (`npm run build && npm run site`).
 *  patch/release.txt lists every file with its hash; patch/files/ holds the content, gzipped, under that hash. The app compares and fetches only what differs. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** the oldest app that can run this release; equals versionCode in android/app/build.gradle. Raising it asks every player to install the app again. */
export const SHELL = 1;
const SKIP = /^(manifest\.webmanifest|icons\/)/;

export function release(from: string, to: string, version: string) {
  const files = join(to, 'files'), seen = new Set<string>(), lines = ['eternal 1', `version ${version}`, `shell ${SHELL}`]; let size = 0; mkdirSync(files, { recursive: true });
  for (const path of readdirSync(from, { recursive: true, encoding: 'utf8' }).map((p) => p.replaceAll('\\', '/')).sort()) {
    if (SKIP.test(path) || !statSync(join(from, path)).isFile()) continue; const d = readFileSync(join(from, path)), hash = createHash('sha256').update(d).digest('hex'), z = gzipSync(d, { level: 9 });
    if (!seen.has(hash)) { seen.add(hash); size += z.length; writeFileSync(join(files, hash), z); } lines.push(`file ${hash} ${d.length} ${z.length} ${path}`);
  }
  writeFileSync(join(to, 'release.txt'), `${lines.join('\n')}\n`); return { files: seen.size, size };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..'), out = join(root, 'dist-site'), version = `0.2.${process.env.GITHUB_RUN_NUMBER ?? '0'}`, apk = join(root, 'site/download/eternal-realms.apk');
  if (!existsSync(join(root, 'dist/index.html'))) throw new Error('Run `npm run build` first'); rmSync(out, { recursive: true, force: true }); cpSync(join(root, 'site'), out, { recursive: true });
  const r = release(join(root, 'dist'), join(out, 'patch'), version), mb = (n: number) => `${Math.max(1, Math.round(n / 1e6))} MB`, page = join(out, 'index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replaceAll('{{version}}', version).replaceAll('{{game}}', mb(r.size)).replaceAll('{{app}}', existsSync(apk) ? mb(statSync(apk).size) : '?'));
  if (!existsSync(apk)) console.warn('site/download/eternal-realms.apk is missing: the download button leads nowhere'); console.log(`${version}: ${r.files} files, ${mb(r.size)} to download`);
}
