/**
 * What people built in Jade Spirit Valley. Positions, sizes and turns are those of the earlier map (`landmarks.ts` and `elven.ts` there),
 * written down without any drawing code so that physics, the server and the workers know them too.
 */
import { L, PEAK, PEAK_GATE, VX, VZ, decks, deckFloor, farm, oldHeight, peakPoint, riverAt } from './valley.ts';

export interface Put { model: string; x: number; y: number; z: number; yaw: number; scale: number; swap?: Record<string, string> }
export interface Lamp { x: number; y: number; z: number; color: number; power: number; /** also by day */ always?: boolean }
export interface Block { x: number; y: number; z: number; w: number; h: number; d: number }
export interface Boat { model: string; x: number; y: number; z: number; yaw: number; path?: { x: number; z: number; rx: number; rz: number; w: number } }

export const puts: Put[] = [], lamps: Lamp[] = [], blocks: Block[] = [], boats: Boat[] = [];
/** x, z, radius where nothing grows */
export const clear: [number, number, number][] = [];
/** trees that were planted by hand: species, x, z, height scale, width scale, turn */
export const garden: [string, number, number, number, number, number][] = [];

const PI = Math.PI, AMBER = 0xffa04a, y = oldHeight, rnd = (n: number) => { const v = Math.sin(n * 57.31 + 11.7) * 43758.5453; return v - Math.floor(v); };
/** old coordinates in, world coordinates out */
const put = (model: string, x: number, h: number, z: number, yaw = 0, scale = 1, swap?: Put['swap']) => { puts.push({ model, x: VX + x, y: h, z: VZ + z, yaw, scale, swap }); };
const lamp = (x: number, h: number, z: number, power = 18, color = AMBER, always?: boolean) => { lamps.push({ x: VX + x, y: h, z: VZ + z, color, power, always }); };
const free = (x: number, z: number, r: number) => { clear.push([VX + x, VZ + z, r]); };
const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

{ // cliff pavilion, highland summit, tea house by the cove
  const [x, h, z] = L.pavilion; put('pavilion', x, h - 0.05, z, 0.25); for (const [dx, dz] of [[-4, 9], [5, 9]]) { put('lanternpost', x + dx, y(x + dx, z + dz), z + dz, dx < 0 ? 0.6 : -0.6); lamp(x + dx, h + 2.7, z + dz); } lamp(x, h + 3.8, z, 40); free(x, z, 10.5);
  for (const [dx, dz, r, s] of [[-10.5, 7, 0.4, 1], [11, -9, 2.6, 1.15], [-9, -10.5, 5.2, 0.9], [13, 6.5, 1.4, 0.85]]) garden.push([dx < 0 ? 'pine_b' : 'pine_a', VX + x + dx, VZ + z + dz, s, s, r]);
  const [sx, sy, sz] = L.summit; put('lanternpost', sx - 3, sy, sz - 2, 0.8); lamp(sx - 3, sy + 2.7, sz - 2); free(sx, sz, 12);
  const [tx, th, tz] = L.tea; put('pavilion', tx, th - 0.03, tz, -PI / 2 + 0.25, 0.62); lamp(tx, th + 2.4, tz, 30); free(tx, tz, 7); put('lanternpost', tx - 7, y(tx - 7, tz + 5), tz + 5, 1.2); lamp(tx - 7, y(tx - 7, tz + 5) + 2.7, tz + 5);
  for (const d of [0, 7, 14]) free(L.spawn[0] - 1 - d * 0.1, L.spawn[1] + 6 - d, 6.5);
}
{ // Jade Village behind its fence
  const [cx, cz, r, , gate] = L.village, polar = (a: number, d: number) => [cx + Math.cos(a) * d, cz + Math.sin(a) * d] as const, n = Math.round((2 * PI * r) / 2.98);
  for (let i = 0; i < n; i++) { const a = gate + ((i + 0.5) / n) * PI * 2; if (Math.abs(((a - gate + PI * 3) % (PI * 2)) - PI) * r < 5.6) continue; const [x, z] = polar(a, r); put('fence', x, y(x, z), z, PI / 2 - a); }
  const [gx, gz] = polar(gate, r); put('gate', gx, y(gx, gz), gz, PI / 2 - gate);
  for (const a of [gate + 0.27, gate - 0.27, gate + 2.5, gate - 2.4]) { const [x, z] = polar(a, r - 5); put('tower', x, y(x, z), z, face(x, z, cx, cz)); lamp(x, y(x, z) + 11, z, 30); free(x, z, 5); }
  const kinds = ['house_b', 'house_a', 'house_a', 'house_b', 'house_a', 'barn', 'house_a', 'house_b'];
  kinds.forEach((k, i) => { const a = gate + 0.62 + (i / (kinds.length - 1)) * (PI * 2 - 1.24), [x, z] = polar(a, i % 2 ? 26.5 : 28), h = y(x, z), yaw = face(x, z, cx, cz); put(k, x, h, z, yaw); free(x, z, 8); lamp(x + Math.sin(yaw) * 5.4, h + 2.6, z + Math.cos(yaw) * 5.4); });
  put('well', cx + 3.5, y(cx + 3.5, cz + 2), cz + 2, 0.4);
  for (const [a, d] of [[gate, 38], [gate, 22], [gate + 1.6, 13], [gate - 1.6, 13], [gate + 3.1, 14]]) { const [x, z] = polar(a, d), o = d > 20 ? 3.4 : 0; put('lanternpost', x, y(x, z + o), z + o, face(x, z, cx, cz)); lamp(x, y(x, z) + 2.7, z + o); }
  free(cx, cz, 16);
}
{ // Aldermoor: walls, three gates, the guild and the tower of the mages
  const [cx, cz, r] = L.medieval, toMiddle = (x: number, z: number) => face(x, z, cx, cz), n = Math.round((2 * PI * r) / 5.9), gates = [0, PI, PI / 2];
  for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2; if (gates.some((g) => Math.abs(((a - g + PI * 3) % (PI * 2)) - PI) * r < 8.6)) continue; const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; put('wall', x, y(x, z), z, PI / 2 - a); }
  for (const g of gates) { const x = cx + Math.cos(g) * r, z = cz + Math.sin(g) * r; put('gatehouse', x, y(x, z), z, PI / 2 - g); lamp(cx + Math.cos(g) * (r + 4), y(x, z) + 5, cz + Math.sin(g) * (r + 4), 30); free(x, z, 12); }
  put('fountain', cx, y(cx, cz), cz); lamp(cx, y(cx, cz) + 4.6, cz, 22, 0x58e8ff);
  const gx = cx - 30, gz = cz - 25, wx = cx + 34, wz = cz - 33; put('guild', gx, y(gx, gz), gz, toMiddle(gx, gz)); free(gx, gz, 17); lamp(gx + 9, y(gx, gz) + 4.5, gz + 8, 34);
  put('wizard_tower', wx, y(wx, wz), wz, toMiddle(wx, wz)); free(wx, wz, 15); lamp(wx - 9, y(wx, wz) + 5, wz + 9, 34, 0x9a7bff); lamp(wx, y(wx, wz) + 131, wz, 200, 0x6ad8ff);
  const spots: [string, number, number][] = [['med_c', 0.5, 34], ['med_a', 0.95, 35], ['med_b', 1.32, 36], ['med_a', 1.82, 36], ['med_c', 2.25, 35], ['med_a', 2.7, 35]]; for (let i = 0; i < 17; i++) spots.push([['med_a', 'med_b', 'med_c', 'med_a'][i % 4], 0.22 + i * 0.355, 71]);
  for (const [k, a, d] of spots) {
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (Math.abs(z - cz) < 7.5 || Math.abs(x - cx) < 7.5 || Math.hypot(x - gx, z - gz) < 20 || Math.hypot(x - wx, z - wz) < 19 || L.portals.some((p) => Math.hypot(p[1] - x, p[3] - z) < 11)) continue;
    const yaw = toMiddle(x, z); put(k, x, y(x, z), z, yaw); free(x, z, 7.5); lamp(x + Math.sin(yaw) * 5.2, y(x, z) + 2.6, z + Math.cos(yaw) * 5.2, 12);
  }
  for (let i = 0; i < 7; i++) { const a = 0.35 + i * 0.42, x = cx + Math.cos(a) * 15.5, z = cz + Math.sin(a) * 15.5; if (Math.abs(x - cx) > 4) put('stall', x, y(x, z), z, toMiddle(x, z)); }
  for (const [dx, dz, w] of [[-20, -10, 1], [22, 12, 2], [48, -8, 0], [-50, 12, 3]]) put('cargo', cx + dx, y(cx + dx, cz + dz), cz + dz, w);
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.39, x = cx + Math.cos(a) * 22, z = cz + Math.sin(a) * 22; put('lanternpost', x, y(x, z), z, toMiddle(x, z)); lamp(x, y(x, z) + 2.7, z); }
  free(cx, cz, 24);
}
{ // East Bay Harbor
  const [cx, cz, , hd, top] = L.town, quay = cz + hd, block = (x: number, z: number, w: number, d: number) => { blocks.push({ x: VX + x, y: top - 4.42, z: VZ + z, w, h: 9, d }); };
  block(cx - 47, quay, 67, 2.6); block(cx + 47, quay, 67, 2.6); block(cx, quay - 41, 30, 2.6); block(cx - 14.6, quay - 20, 2.6, 41); block(cx + 14.6, quay - 20, 2.6, 41);
  for (const dx of [-52, 46]) for (let i = 0; i < 5; i++) put('dock', cx + dx, 1.75, quay + 5 + i * 10); for (let i = 0; i < 3; i++) put('dock', cx + 39 - i * 10, 1.75, quay + 48, PI / 2);
  const row: [string, number, number, number][] = [['med_c', -62, -30, 0], ['house_b', -44, -31, 0], ['med_a', -27, -31, 0], ['med_c', 27, -32, 0], ['house_b', 45, -31, 0], ['med_a', 62, -31, 0], ['house_a', -66, 6, PI / 2], ['med_b', 68, -8, -PI / 2], ['barn', 67, 14, -PI / 2], ['med_a', -34, 6, PI], ['house_a', 34, 4, PI],
    ['med_a', -14, -36, 0], ['med_b', 12, -38, 0], ['med_b', -56, -6, PI / 2], ['med_a', 54, -8, PI], ['barn', -58, 24, PI / 2], ['med_b', 34, 24, PI], ['house_b', -34, 24, PI], ['med_c', 52, 14, PI], ['med_a', -78, -14, PI / 2], ['med_b', -80, -38, 0.4], ['med_a', 82, -34, -0.3]];
  for (const [k, dx, dz, w] of row) { const x = cx + dx, z = cz + dz; if (L.portals.some((p) => Math.hypot(p[1] - x, p[3] - z) < 13)) continue; put(k, x, y(x, z), z, w); free(x, z, 8); lamp(x + Math.sin(w) * 5, top + 2.6, z + Math.cos(w) * 5, 12); }
  for (const [dx, dz, w] of [[-52, 40, 0.4], [-30, 42, 2], [28, 41, 1], [44, 42, 3], [60, 38, 0], [-8, -8, 1.2]]) put('cargo', cx + dx, y(cx + dx, cz + dz), cz + dz, w);
  for (const [dx, dz] of [[-18, -10], [18, -10], [0, -14]]) put('stall', cx + dx, y(cx + dx, cz + dz), cz + dz);
  for (const dx of [-70, -42, -20, 20, 38, 70]) { put('lanternpost', cx + dx, y(cx + dx, quay - 5), quay - 5); lamp(cx + dx, top + 2.7, quay - 4.4); }
  free(cx, cz, 70);
  const boat = (model: string, x: number, h: number, z: number, yaw: number, path?: Boat['path']) => { boats.push({ model, x: VX + x, y: h, z: VZ + z, yaw, path }); }, round = (model: string, h: number, x: number, z: number, rx: number, rz: number, w: number) => boat(model, x, h, z, 0, { x: VX + x, z: VZ + z, rx, rz, w });
  boat('ship', cx + 56.5, 1.6, quay + 24, 0); boat('fishing_boat', cx - 57, 0.35, quay + 12, 0.05); boat('fishing_boat', cx - 57, 0.35, quay + 26, PI); boat('fishing_boat', cx - 47, 0.35, quay + 34, 0.1); boat('fishing_boat', cx - 5, 0.35, quay - 16, 0.1); boat('rowboat', cx + 7, 0.2, quay - 25, 2.9); boat('rowboat', cx + 40.5, 0.2, quay + 12, 0.1); boat('fishing_boat', cx + 26, 0.35, quay + 43, 1.57);
  round('fishing_boat', 0.35, 470, 965, 90, 42, 0.016); round('fishing_boat', 0.35, 760, 560, 62, 58, -0.02); round('fishing_boat', 0.35, 120, 1010, 130, 24, 0.013); round('ship', 1.6, 1000, 1000, 210, 190, 0.011);
  const [lx, lz, lrx, , ly] = L.lakes[0]; boat('rowboat', lx + lrx * 0.5, ly + 0.2, lz + 40, 1.2);
}
{ // bridges, barns, jetty, lanterns along the roads
  for (const [x, z, h, lv] of L.bridges.filter((b, i, l) => l.findIndex((o) => Math.hypot(o[0] - b[0], o[1] - b[1]) < 20) === i && !(b[1] < -80 && b[0] < 120))) { const e = 12.6; put('bridge', x, Math.max(lv + 1, (y(x + Math.sin(h) * e, z + Math.cos(h) * e) + y(x - Math.sin(h) * e, z - Math.cos(h) * e)) / 2), z, h); free(x, z, 14); }
  for (const [cx, cz, hw, hd] of L.farms) { const x = cx + (cx < 0 ? hw + 9 : -hw - 6), z = cz - hd * 0.45; put('barn', x, y(x, z), z, cx < 0 ? -PI / 2 : PI / 2); free(x, z, 8); }
  const [lx, lz, , , ly] = L.lakes[0], ux = Math.cos(0.5), uz = Math.sin(0.5); let d = 40; while (d < 260 && y(lx + ux * d, lz + uz * d) < ly + 0.35) d++; put('pier', lx + ux * d, ly + 0.55, lz + uz * d, Math.atan2(-ux, -uz) + PI);
  for (const road of [L.paths[3], L.paths[7]]) for (let i = 10; i < road.x.length; i += 9) {
    const x = road.x[i], z = road.z[i], tx = x - road.x[i - 1], tz = z - road.z[i - 1], l = Math.hypot(tx, tz) || 1, px = x - (tz / l) * 3, pz = z + (tx / l) * 3, h = y(px, pz); if (h < 0 || (riverAt(px, pz) ?? -99) > h || farm(0, px, pz) > 0.1 || Math.hypot(px - L.village[0], pz - L.village[1]) < 50) continue;
    put('lanternpost', px, h - 0.05, pz, Math.atan2(x - px, z - pz)); lamp(px, h + 2.7, pz);
  }
  const [mx, my, mz, ma] = L.cave, x = mx - Math.sin(ma) * 4.6 - Math.cos(ma) * 2, z = mz + Math.cos(ma) * 4.6 - Math.sin(ma) * 2; put('lanternpost', x, y(x, z), z, 1); lamp(x, my + 2.7, z); free(mx, mz, 9);
}
/** x, z, scale of the giant trees that carry galleries */
const GALLERY: [number, number, number][] = [[-34, -100, 2.1], [40, -132, 2.0], [46, -56, 1.8], [118, -128, 1.9], [-26, -62, 1.7]];
const [tx, cy, terr, tz] = L.elven;
/** foot of the tree of the city, and the floor of its throne hall */
export const TREE = { x: VX + tx, y: terr + 26, z: VZ + tz }, THRONE = { x: VX - 106, y: cy, z: VZ - 84 };
{ // World Tree City
  const warm = (x: number, h: number, z: number, p = 18) => lamp(x, h, z, p, 0xffb468);
  put('world_tree', tx, terr + 26, tz); put('elven_cathedral', tx, terr + 0.1, tz + 74); put('elven_stair', tx, cy, -150); warm(tx, terr + 5, tz + 84, 60); for (const c of [[tx, tz, 52], [tx, tz + 74, 40], [tx, -190, 18], [tx, -210, 18], [tx, -168, 18]]) free(c[0], c[1], c[2]);
  put('elven_plaza', 0, cy + 0.16, -92); put('elven_throne', -106, cy + 0.12, -84, PI / 2); put('elven_bridge', 92, cy + 0.05, -92, PI / 2); for (const x of [-106, -92, -120]) free(x, -84, 28); for (const [dx, dz] of [[-8, -7], [-8, 7], [8, 0]]) warm(-106 + dx, cy + 8, -84 + dz, 44); free(0, -92, 22); free(92, -92, 20); free(0, -128, 14);
  for (const [x, z, w] of [[-52, -128, PI / 2], [-50, -52, PI / 2], [136, -112, -PI / 2], [138, -70, -PI / 2]]) { put('elven_hall', x, y(x, z) + 0.05, z, w, 1, { plaster: 'paving' }); free(x, z - 8, 12); free(x, z + 8, 12); free(x, z, 12); for (const d of [-7, 7]) warm(x + Math.sign(w) * 7, cy + 3.8, z + d, 26); }
  for (const [x, z] of [[-24, -142], [24, -142], [58, -146], [-74, -152], [112, -140]]) { put('elven_tower', x, y(x, z), z, rnd(x) * 6); free(x, z, 6); }
  const b = L.channels[L.channels.length - 1];
  for (let i = 1; i < b.x.length - 6; i++) { const x = b.x[i], z = b.z[i], dx = b.x[i + 1] - x, dz = b.z[i + 1] - z, l = Math.hypot(dx, dz); if (z < -162 || z > -48) continue; for (const s of [-1, 1]) for (let t = 0; t < l; t += 3) { const px = x + (dx * t) / l - (dz / l) * s * 11, pz = z + (dz * t) / l + (dx / l) * s * 11; if (Math.abs(pz + 92) > 5 && dz > 0) put('elven_rail', px, y(px, pz) - 0.08, pz, Math.atan2(dx, dz) + PI / 2); } }
  for (const [x, z, w] of [[-14, -116, 0], [14, -116, 0], [-21, -80, 1.6], [21, -80, -1.6], [-14, -70, 3], [14, -70, 3], [72, -84, 1.6], [72, -100, 1.6], [112, -84, -1.6], [112, -100, -1.6], [-24, -44, 2.6], [30, -40, 3.4], [-76, -70, 1.6], [-76, -98, 1.6]]) { put('elven_lamp', x, y(x, z), z, w); warm(x + Math.sin(w), y(x, z) + 2.6, z + Math.cos(w)); }
  for (const [x, z, s] of GALLERY) { const h = s * 5.2; put('elven_ring', x, y(x, z) + h, z, rnd(x) * 6); warm(x, y(x, z) + h - 1, z + 4.5, 24); free(x, z, 5); garden.push(['broad', VX + x, VZ + z, s, s, x]); }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) garden.push(['conifer', VX + tx + s * 13.5, VZ - 154 - i * 9, 0.62, 0.36, i]);
  for (let i = 0; i < 12; i++) { const a = (i + 0.5) * 0.5236, x = Math.cos(a) * 24, z = -92 + Math.sin(a) * 24; if (Math.abs(x) > 8) garden.push(['conifer', VX + x, VZ + z, 0.44, 0.3, i]); }
}
// spirit gates; the ninth stands in the garden on Qingyun Peak
for (const [, x, h, z] of L.portals) { put('portal', x, h - 0.1, z); free(x, z, 9); lamp(x, h + 3.2, z + 1.2, 40, 0x4fdcff, true); }
puts.push({ model: 'portal', x: PEAK_GATE[0], y: PEAK_GATE[1] - 0.1, z: PEAK_GATE[2], yaw: PEAK.yaw, scale: 1 }); lamps.push({ x: PEAK_GATE[0], y: PEAK_GATE[1] + 3.2, z: PEAK_GATE[2], color: 0x4fdcff, power: 40, always: true }); clear.push([PEAK.x, PEAK.z, 30]);

const cells = new Map<number, [number, number, number][]>(), cell = (x: number, z: number) => Math.floor(z / 64) * 4096 + Math.floor(x / 64);
for (const c of clear) for (let j = Math.floor((c[1] - c[2]) / 64); j <= Math.floor((c[1] + c[2]) / 64); j++) for (let i = Math.floor((c[0] - c[2]) / 64); i <= Math.floor((c[0] + c[2]) / 64); i++) { const k = j * 4096 + i, l = cells.get(k); if (l) l.push(c); else cells.set(k, [c]); }
/** is the point kept free of plants? */
export const cleared = (x: number, z: number) => !!cells.get(cell(x, z))?.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r);

/** floors above the ground; `top` is the highest one and `r` the reach around x, z */
export interface ValleyDeck { owner: string; x: number; y: number; z: number; r: number; floor: (dx: number, dz: number) => number }
const turned = (yaw: number, k: number, d: (typeof decks)[string]) => { const c = Math.cos(yaw) / k, s = Math.sin(yaw) / k; return (dx: number, dz: number) => deckFloor(d, dx * c - dz * s, dx * s + dz * c) * k; };
const reach = (d: (typeof decks)[string]) => Math.hypot(Math.max(-d.x0, d.x0 + d.nx / 2), Math.max(-d.z0, d.z0 + d.nz / 2));
export const valleyDecks: ValleyDeck[] = [
  ...puts.filter((p) => decks[p.model]).map((p) => ({ owner: 'bridge', x: p.x, y: p.y, z: p.z, r: reach(decks[p.model]) * p.scale, floor: turned(p.yaw, p.scale, decks[p.model]) })),
  ...blocks.map((b) => ({ owner: 'bridge', x: b.x, y: b.y + b.h / 2, z: b.z, r: Math.hypot(b.w, b.d) / 2, floor: (dx: number, dz: number) => (Math.abs(dx) < b.w / 2 && Math.abs(dz) < b.d / 2 ? 0 : -Infinity) })),
  ...([['qingyun_garden', 0, 0, 0, 0], ['qingyun_bridge', 9.1, 0.02, -15, 0], ['qingyun_pavilion', 24.5, 4.28, -14.5, 0]] as const).map(([m, x, h, z, w]) => { const [px, py, pz] = peakPoint(x, h, z); return { owner: 'qingyun', x: px, y: py, z: pz, r: reach(decks[m]), floor: turned(PEAK.yaw + w, 1, decks[m]) }; }),
];
