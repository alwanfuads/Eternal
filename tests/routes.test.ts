import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { unpackNav } from '../src/world/navgrid.ts';
import { validateNav } from '../src/world/validate.ts';
for (const c of validateNav(unpackNav(new Uint8Array(gunzipSync(readFileSync(new URL('../public/assets/map/nav.bin', import.meta.url))))))) test(c.name, () => assert.ok(c.ok, c.detail));
