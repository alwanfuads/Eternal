import { PAGE } from '../core/data.ts';
import * as THREE from 'three';
import { EventBus } from '../core/events.ts';
import { Input, type Action } from '../core/input.ts';
import { Player } from '../core/player.ts';
import { AdaptiveResolution, changeQuality, type Quality, type Tier } from '../core/quality.ts';
import { load, save } from '../core/storage.ts';
import { Net, type Remote } from '../net/client.ts';
import { G } from '../render/air.ts';
import { Assets } from '../render/assets.ts';
import { Atlas } from '../render/atlas.ts';
import { Avatar } from '../render/avatar.ts';
import { CameraRig } from '../render/cameraRig.ts';
import { HEROES, type Hero } from '../render/character.ts';
import { Entities, type Live } from '../render/entities.ts';
import { Grass } from '../render/grass.ts';
import { Particles } from '../render/particles.ts';
import { RouteView } from '../render/routeView.ts';
import { Sites } from '../render/sites.ts';
import { DAY, Sky } from '../render/sky.ts';
import { Structures } from '../render/structures.ts';
import { leafMaterial, Vegetation } from '../render/vegetation.ts';
import { Water } from '../render/water.ts';
import { $, esc, Hud, toast } from '../ui/hud.ts';
import { metres } from '../ui/markers.ts';
import { bearing, yawToHeading } from '../world/coords.ts';
import type { Landmark } from '../world/landmarks.ts';
import type { Mode } from '../world/movement.ts';
import { NAV_N } from '../world/navgrid.ts';
import { supportAt, walkHeight } from '../world/query.ts';
import { validateNav, validateSpaces, validateWorld, type Check } from '../world/validate.ts';
import { BiomeManager } from './BiomeManager.ts';
import { CameraTracker } from './CameraTracker.ts';
import { ChunkManager } from './ChunkManager.ts';
import { CompassManager } from './CompassManager.ts';
import { CoordinatesManager } from './CoordinatesManager.ts';
import { DirectionTracker } from './DirectionTracker.ts';
import { FogOfWarManager } from './FogOfWarManager.ts';
import { LandmarkRegistry } from './LandmarkRegistry.ts';
import { MapDiscoveryManager } from './MapDiscoveryManager.ts';
import { MinimapManager } from './MinimapManager.ts';
import { NavigationManager } from './NavigationManager.ts';
import { PathfindingManager } from './PathfindingManager.ts';
import { PlayerPositionTracker } from './PlayerPositionTracker.ts';
import { RegionManager } from './RegionManager.ts';
import { TerrainManager } from './TerrainManager.ts';
import { WaypointManager } from './WaypointManager.ts';
import { WorldMapManager } from './WorldMapManager.ts';

interface SavedPlayer { x: number; y: number; z: number; heading: number; mode: Mode; time: number }
const SPOT = 'eternal.player', BAG = 'eternal.satchel', HERO = 'eternal.hero';
type Near = { kind: 'entity'; l: Live } | { kind: 'landmark'; l: Landmark };

/**
 * Owns every other manager, builds them in the right order and decides once per frame who runs when.
 * Frame order: input → player → origin → trackers → streaming → scene → camera → interface.
 */
export class WorldManager {
  readonly bus = new EventBus(); readonly coords = new CoordinatesManager(this.bus); readonly player = new Player(); readonly registry = new LandmarkRegistry(); readonly region = new RegionManager(this.bus); readonly biome = new BiomeManager(); readonly way = new WaypointManager(this.bus); readonly paths = new PathfindingManager(`${import.meta.env.BASE_URL}assets/map/nav.bin`);
  readonly position = new PlayerPositionTracker(this.player, this.bus, this.registry); readonly direction = new DirectionTracker(this.player, this.bus); readonly nav = new NavigationManager(this.bus, this.player, this.way, this.paths);
  readonly mapping: MapDiscoveryManager; readonly fog: FogOfWarManager; readonly atlas: Atlas; readonly camera = new THREE.PerspectiveCamera(58, 1, 0.3, 16000); readonly look: CameraTracker; readonly scene = new THREE.Scene(); readonly renderer: THREE.WebGLRenderer; readonly q: Quality; dev: boolean;
  terrain!: TerrainManager; chunks!: ChunkManager; sky!: Sky; map!: WorldMapManager; minimap!: MinimapManager; compass!: CompassManager; rig!: CameraRig; input!: Input; entities?: Entities; net?: Net;
  private assets: Assets; private veg!: Vegetation; private grass!: Grass; private water!: Water; private structures!: Structures; private sites!: Sites; private particles!: Particles; private route!: RouteView; private avatar?: Avatar; private hud!: Hud; private scaler: AdaptiveResolution; private others = new Map<string, { a?: Avatar; tag: HTMLElement }>(); private near?: Near; private slow = 0; private saving = 0; private fps = 60; private last = 0; private playing = false; private debug = false; private checks: Check[] = []; private draws = { calls: 0, tris: 0, points: 0 }; private bag: Record<string, number> = load(BAG) ?? {}; private loading = true; hero: Hero = 'elf'; private veiled = 0; private clockStart = Date.now();

  constructor(canvas: HTMLCanvasElement, q: Quality, dev: boolean) {
    this.dev = dev; const h = load<Hero>(HERO); if (h && HEROES.includes(h)) this.hero = h;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance', reversedDepthBuffer: true }); const r = this.renderer; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.shadowMap.enabled = q.shadow > 0; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; this.q = { ...q, tiles: Math.min(q.tiles, r.getContext().getParameter((r.getContext() as WebGL2RenderingContext).MAX_ARRAY_TEXTURE_LAYERS) as number) };
    this.mapping = new MapDiscoveryManager(this.bus); this.registry.link(this.mapping); this.fog = new FogOfWarManager(this.bus, this.mapping); this.atlas = new Atlas(q.mapTiles, this.fog); this.atlas.seen = (x, z) => this.mapping.known.isRevealed(x, z); this.look = new CameraTracker(this.camera, this.bus);
    this.assets = new Assets(r, q.anisotropy); this.camera.far = q.far * 1.6; this.scaler = new AdaptiveResolution(q.pixelRatio, (s) => { r.setPixelRatio(s); r.setSize(innerWidth, innerHeight, false); }); this.scene.add(this.coords.root); this.bus.on('rebase', (o) => G.uOrigin.value.set(o.x, o.z));
    const size = () => { r.setPixelRatio(this.scaler.scale); r.setSize(innerWidth, innerHeight, false); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
  }

  /** seconds that drive animals; shared by everybody on a server */
  get time() { return this.net?.online ? this.net.time : Date.now() / 1000; }

  /** loads what the first picture needs, in parallel where nothing depends on it */
  async boot(progress: (f: number, what: string) => void) {
    const a = this.assets; a.onProgress = (f) => progress(f * 0.75, 'Painting the land'); const spot = this.startSpot(), p = this.player; p.place(spot.x, spot.z, spot.y, spot.heading); if (spot.mode === 'fly') p.setMode('fly');
    const [maps, , , nav] = await Promise.all([a.ground(), a.loadMaterials(), this.atlas.load(), this.atlas.heights()]);
    this.coords.follow(p.position.x, p.position.z); const root = this.coords.root, { q, renderer: r, bus } = this; this.terrain = new TerrainManager(this.coords, q, maps, (m) => { console.error('terrain worker', m); toast('Part of the land could not be built. Reload the page.', true); }); this.chunks = new ChunkManager(this.terrain, q); p.obstacles = this.chunks;
    const leaf = leafMaterial(a.leafMap, 0.36, 'leaf'); this.sky = new Sky(this.scene, q, r); this.sky.time = spot.time; this.water = new Water(root); const depth = new THREE.DataTexture(nav.h, NAV_N, NAV_N, THREE.RedFormat, THREE.FloatType); if (r.extensions.has('OES_texture_float_linear')) depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.needsUpdate = true; this.water.setDepth(depth);
    this.structures = new Structures(root, a, leaf); this.sites = new Sites(root, a, q, this.chunks); this.veg = new Vegetation(root, q); this.chunks.onChange = () => this.veg.invalidate(); this.grass = new Grass(root, a.leafMap, q, this.biome); this.particles = new Particles(this.scene, root, q, this.water.falls); this.route = new RouteView(root, this.nav, this.way); this.entities = new Entities(root, a, this.chunks, q); this.rig = new CameraRig(this.camera, this.chunks); this.rig.heading = spot.heading;
    progress(0.8, 'Raising the mountains'); await Promise.all([this.veg.build(a, r), this.sites.build(leaf), this.setHero(this.hero)]);
    const friends = () => this.net?.others.values() ?? [], { position, direction, registry, way, nav: guide, atlas, fog, mapping } = this; this.input = new Input($('view'), $('stick'), this.rig, (x) => this.act(x)); this.hud = new Hud(bus, guide, way, this.look);
    this.minimap = new MinimapManager(document.querySelector('#minimap canvas')!, bus, { position, direction, camera: this.look, registry, way, nav: guide, atlas, entities: () => this.entities, friends }, q.minimapHz); this.compass = new CompassManager(document.querySelector('#compass canvas')!, $('bearing'), bus, { position, direction, camera: this.look, way, nav: guide });
    this.map = new WorldMapManager($('map'), bus, { position, direction, registry, way, nav: guide, atlas, fog, mapping, chunks: this.chunks, entities: () => this.entities, friends, time: () => this.time, dev: () => this.dev, teleport: (at) => this.teleport(at), relief: q.tier === 'high' ? 640 : q.tier === 'medium' ? 448 : 320 }); this.map.onToggle = (o) => { document.body.classList.toggle('mapping', o); this.input.enabled = !o && this.playing; if (o) this.talk(); }; this.buttons();
    // the ground under the player must exist before the curtain opens
    progress(0.9, 'Growing the forests'); this.terrain.update(p.position.x, p.position.y, p.position.z); this.chunks.update(p.position.x, p.position.z); this.sites.update(1, p.position.x, p.position.y, p.position.z, 0); let n = this.terrain.loading; const t0 = performance.now();
    while ((this.terrain.loading > 0 || this.sites.waiting(p.position.x, p.position.z)) && performance.now() - t0 < 25000) { await new Promise((ok) => setTimeout(ok, 60)); this.terrain.update(p.position.x, p.position.y, p.position.z); n = Math.max(n, this.terrain.loading); progress(0.9 + 0.1 * (1 - this.terrain.loading / Math.max(1, n)), 'Growing the forests'); }
    if (a.failed.length) console.warn('missing assets', a.failed); this.position.update(0, true); this.direction.update(true); this.loading = false; this.last = performance.now(); r.setAnimationLoop((t) => this.frame(t));
  }

  private startSpot(): SavedPlayer {
    const u = new URLSearchParams(location.search), at = this.dev ? u.get('at')?.split(',').map(Number) : undefined, time = Number(u.get('time')) || 8.4; if (at && at.length >= 2 && at.every(Number.isFinite)) return { x: at[0], z: at[1], y: at[2] ?? walkHeight(at[0], at[1]), heading: Number(u.get('heading')) || 0, mode: u.has('fly') ? 'fly' : 'foot', time };
    const s = load<SavedPlayer>(SPOT); if (s && [s.x, s.y, s.z, s.heading].every(Number.isFinite)) return { ...s, mode: s.mode === 'fly' ? 'fly' : 'foot', time: Number(s.time) || 8.4 }; const g = this.registry.get('LANDMARK_PORTAL_QINGYUN_001')!, x = g.x + 7, z = g.z + 11; return { x, z, y: walkHeight(x, z), heading: bearing({ x, z }, { x: 120, z: 130 }), mode: 'foot', time };
  }
  async setHero(h: Hero) { this.hero = h; if (this.avatar) await this.avatar.replace(h); else { this.avatar = await Avatar.load(this.assets, h); this.coords.root.add(this.avatar.root); } }

  /** the curtain opens */
  start(server?: string) {
    this.playing = true; this.input.enabled = true; save(HERO, this.hero); document.body.classList.remove('booting'); this.region.current = -1; this.region.zone = ''; this.position.update(0, true); this.minimap.onMode(this.minimap.mode);
    if (server) this.net = new Net(server, { name: load<string>('eternal.name') ?? 'Traveller', hero: this.hero }, {
      welcome: (m) => { this.mapping.adopt(m.discovery); this.dev = m.dev; this.player.mode = m.at.mode === 'fly' ? 'fly' : 'foot'; this.jump(m.at, m.at.h); for (const id of m.taken) this.entities?.take(id); },
      fix: (p, why) => { this.jump(p); if (this.debug) toast(`Server correction: ${why}`, true); }, found: (d) => this.mapping.fromServer(d), taken: (id, mine) => { const l = this.entities?.live.get(id); if (mine && l) this.pocket(l); this.entities?.take(id); }, state: (on, t) => { if (!on) { this.mapping.release(); } toast(t, !on); },
    });
  }

  /** moves the player somewhere else; everything that remembers the old place is told */
  private jump(p: { x: number; y: number; z: number }, heading?: number) { const far = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z) > 60; this.player.place(p.x, p.z, p.y, heading); if (far) { this.veiled = performance.now(); $('veil').classList.add('on'); this.rig.snap(); if (heading !== undefined) this.rig.heading = heading; } this.coords.follow(p.x, p.z); this.position.update(0, true); this.bus.emit('teleported', p); }
  /** development only; on a server the server decides */
  teleport(p: { x: number; y: number; z: number }) { if (!this.dev) return; if (this.net?.online) this.net.teleport(p); else this.jump(p); }

  // ---- interaction
  /** closes what lies on top; false when nothing was open */
  back(): boolean { if (!this.playing) return false; if (this.map.isOpen) this.map.close(); else if (!$('menu').hidden) this.menu(false); else if (!$('talk').hidden) this.talk(); else return false; return true; }
  private act(a: Action) {
    if (a === 'close') { if (!this.back() && this.playing) this.menu(true); return; } if (!this.playing) return;
    if (a === 'map') { this.map.toggle(); return; } if (a === 'dev') { if (this.dev) { this.debug = !this.debug; $('dev').hidden = !this.debug; if (this.debug && !this.checks.length) void this.validate(); } return; } if (!this.input.enabled) return;
    const p = this.player; switch (a) { case 'fly': p.setMode(p.mode === 'fly' ? 'foot' : 'fly'); break; case 'ride': if (!p.setMode(p.mode === 'ride' ? 'foot' : 'ride')) toast('The horse will not go underground.', true); break; case 'run': this.input.running = !this.input.running; break; case 'minimap': this.minimap.cycle(); break; case 'in': this.minimap.zoomBy(-1); break; case 'out': this.minimap.zoomBy(1); break; case 'menu': this.menu(true); break; case 'use': this.use(); }
  }
  private buttons() {
    for (const [id, a] of [['a-fly', 'fly'], ['a-ride', 'ride'], ['a-run', 'run'], ['a-use', 'use'], ['open-map', 'map'], ['open-menu', 'menu'], ['mini-mode', 'minimap'], ['mini-in', 'in'], ['mini-out', 'out']] as [string, Action][]) $(id).addEventListener('click', () => this.act(a)); document.querySelector('#minimap canvas')!.addEventListener('click', () => this.act('map')); this.minimap.onMode = (m) => { $('mini-mode').textContent = { north: 'North up', player: 'Heading up', compass: 'Compass' }[m]; };
    $('menu').addEventListener('click', (e) => { if (e.target === $('menu')) this.menu(false); });
  }
  private look4() {
    const p = this.player.position, e = this.entities!.near(p.x, p.y, p.z, 4.2); let n: Near | undefined = e && { kind: 'entity', l: e }; if (!n) { let d = Infinity; for (const l of this.registry.all) { if (!l.interaction) continue; const q = Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z); if (q < Math.max(10, Math.min(18, l.radius)) && q < d) { d = q; n = { kind: 'landmark', l }; } } }
    this.near = n; const b = $('a-use'); b.hidden = !n; if (n) { const t = n.kind === 'entity' ? (n.l.e.kind === 'npc' ? `Talk to ${n.l.e.name}` : `Gather ${n.l.e.name}`) : n.l.interaction!.kind === 'portal' ? 'Use spirit gate' : n.l.interaction!.kind === 'rest' ? 'Rest' : `Read: ${n.l.name}`; if (b.textContent !== t) b.textContent = t; }
  }
  private talk(html?: string, on?: (data: DOMStringMap) => void) { const el = $('talk'); el.hidden = !html; if (!html) return; el.innerHTML = `${html}<div class="row"><button class="btn" data-x="1">Close</button></div>`; el.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; this.talk(); if (!b.dataset.x) on?.(b.dataset); }; }
  private pocket(l: Live) { this.bag[l.e.name] = (this.bag[l.e.name] ?? 0) + 1; save(BAG, this.bag); toast(`${l.e.name} gathered. You carry ${this.bag[l.e.name]}.`); }
  private use() {
    const n = this.near; if (!n) return; if (!$('talk').hidden) { this.talk(); return; }
    if (n.kind === 'entity') { const e = n.l.e; if (e.kind === 'npc') this.talk(`<h3>${esc(e.name)}</h3><p>${esc(e.line ?? '')}</p>`); else if (this.net?.online) this.net.take(e.id); else { this.pocket(n.l); this.entities!.take(e.id); } return; }
    const l = n.l, i = l.interaction!; if (i.kind === 'lore') this.talk(`<h3>${esc(l.name)}</h3><p>${esc(i.text)}</p>`);
    else if (i.kind === 'rest') { if (this.net?.online) toast('The hours are shared on this server. Nobody can sleep them away.'); else this.talk(`<h3>${esc(l.name)}</h3><p>Rest until</p><div class="row"><button class="btn" data-t="6.6">Dawn</button><button class="btn" data-t="12">Noon</button><button class="btn" data-t="17.8">Sunset</button><button class="btn" data-t="22">Night</button></div>`, (d) => { this.sky.time = Number(d.t); }); }
    else { const G8 = this.registry.all.filter((g) => g.category === 'portal' && g.id !== l.id && this.registry.state(g) === 'reached'); this.talk(`<h3>${esc(l.name)}</h3><p>${G8.length ? 'Where does the gate lead?' : 'The gate is silent. Find another spirit gate and the two will answer each other.'}</p><div class="row">${G8.map((g) => `<button class="btn" data-g="${g.id}">${esc(g.name)}<small>${metres(Math.hypot(g.x - l.x, g.z - l.z))}</small></button>`).join('')}</div>`, (d) => this.gate(d.g!)); }
  }
  private gate(id: string) { if (this.net?.online) { this.net.portal(id); return; } const g = this.registry.get(id); if (!g || this.registry.state(g) !== 'reached') return; const x = g.x + 5, z = g.z + 9; this.player.mode = 'foot'; this.jump({ x, z, y: supportAt(x, g.y + 3, z).y }, bearing({ x, z }, g)); }

  private menu(open: boolean) {
    $('menu').hidden = !open; this.input.enabled = !open && this.playing && !this.map.isOpen; if (!open) return; const bag = Object.entries(this.bag), tier = (['low', 'medium', 'high'] as Tier[]).map((t) => `<button class="btn${t === this.q.tier ? ' on' : ''}" data-q="${t}">${t[0].toUpperCase()}${t.slice(1)}</button>`).join('');
    $('menu-body').innerHTML = `<h2>Eternal Realms</h2><h4>Picture quality</h4><div class="row">${tier}</div><p>Changing it reloads the game. Your place is kept.</p><h4>Traveller</h4><div class="row">${HEROES.map((h) => `<button class="btn${h === this.hero ? ' on' : ''}" data-h="${h}">${h === 'elf' ? 'Fenwillow' : 'Phoenix Dancer'}</button>`).join('')}</div>${PAGE /* an artifact page cannot open sockets */ ? '' : `<h4>Play together</h4><div class="fields"><label>Name<input id="f-name" maxlength="20" value="${esc(load<string>('eternal.name') ?? 'Traveller')}"></label><label>Server<input id="f-server" placeholder="wss://…" value="${esc(load<string>('eternal.server') ?? '')}"></label><button class="btn" data-d="server">Save and reload</button></div><p>${this.net ? (this.net.online ? `Connected, ${this.net.others.size} nearby.` : 'Not connected at the moment.') : 'Leave the server empty to travel alone.'}</p>`}<h4>Satchel</h4><p>${bag.length ? bag.map(([n, c]) => `${esc(n)} ×${c}`).join(', ') : 'Empty. Resources show as green diamonds on the map.'}</p><h4>Keys</h4><table><tr><td>Move, run</td><td>W A S D, Shift</td></tr><tr><td>Look, camera distance</td><td>drag, wheel</td></tr><tr><td>Jump or rise, descend</td><td>Space, C</td></tr><tr><td>Fly, ride, interact</td><td>F, R, E</td></tr><tr><td>World map</td><td>M</td></tr><tr><td>Minimap mode, zoom</td><td>N, − and =</td></tr>${this.dev ? '<tr><td>Developer overlay</td><td>` or F3</td></tr>' : ''}</table><div class="row"><button class="btn main" data-x="1">Continue</button>${this.dev ? '<button class="btn" data-d="reveal">Reveal map (dev)</button><button class="btn" data-d="overlay">Overlay (dev)</button>' : ''}</div><p style="margin-top:12px">3D characters: “FENWILLOW” by 6/Atahan3D and “Phoenix Flame Dancer” by Lucia Eriksen (Sketchfab, CC BY 4.0). Horse by MAXDESIGN-3D (CC BY 4.0). Beasts: xiuxian-clay-models by gaojing-ops (CC BY 4.0). Motions: Mixamo.</p>`;
    $('menu-body').onclick = (e) => { const d = (e.target as HTMLElement).closest('button')?.dataset; if (!d) return; if (d.x) this.menu(false); else if (d.q) { this.store(); changeQuality(d.q as Tier); } else if (d.h) { void this.setHero(d.h as Hero).then(() => { save(HERO, this.hero); this.menu(true); }); } else if (d.d === 'server') { const u = ($('f-server') as HTMLInputElement).value.trim(); if (u && !/^wss?:\/\/[^\s]+$/.test(u)) { toast('A server address starts with wss:// or ws://.', true); return; } save('eternal.server', u); save('eternal.name', ($('f-name') as HTMLInputElement).value.trim() || 'Traveller'); this.store(); location.reload(); } else if (d.d === 'reveal') { if (!this.net?.online) this.mapping.revealAll(); this.menu(false); } else if (d.d === 'overlay') { this.menu(false); this.act('dev'); } };
  }
  private store() { if (this.net?.online) return; const p = this.player; save(SPOT, { ...p.position, heading: yawToHeading(p.yaw), mode: p.mode, time: this.sky.time } satisfies SavedPlayer); }

  // ---- frame
  private frame(now: number) {
    const ms = now - this.last; this.last = now; if (this.loading || ms <= 0) return; const dt = Math.min(0.1, ms / 1000); this.fps += (1000 / ms - this.fps) * 0.06; if (!document.hidden) this.scaler.frame(ms); this.step(dt); this.renderer.info.reset();
    if (this.map.wants3d) this.renderer.render(this.map.relief.scene, this.map.relief.camera); else if (!this.map.isOpen && !this.veiled) this.renderer.render(this.scene, this.camera); const i = this.renderer.info; this.draws = { calls: i.render.calls, tris: i.render.triangles, points: i.memory.geometries };
  }
  step(dt: number) {
    const p = this.player, at = p.position, { look, rig, sky } = this; G.uTime.value += dt;
    // long frames are split, so that nobody falls through a ledge
    const m = this.input.read(), n = Math.ceil(dt / 0.034); let jumped = false, landed = false; if (this.playing) for (let i = 0; i < n; i++) { p.update(dt / n, m, rig.heading, rig.pitch); jumped ||= p.jumped; landed ||= p.landed; } if (p.rescued) { toast(p.rescued, true); p.rescued = ''; this.net?.rescue(); this.bus.emit('teleported', at); }
    this.coords.follow(at.x, at.z); const speed = Math.hypot(p.velocity.x, p.velocity.z), a = this.avatar; if (a) { a.root.position.set(at.x, at.y, at.z); a.root.rotation.y = p.yaw; a.root.visible = !rig.inside; a.update(dt, p.mode, p.movement, speed, p.velocity.y, jumped, landed); }
    if (!this.playing) { rig.heading += dt * 2.2; rig.pitch = -9; rig.distance = 9; } rig.update(dt, p, this.coords); look.update(); this.direction.update(); this.position.update(dt); this.nav.update(dt); this.region.update(dt, at.x, at.z); this.mapping.update(dt);
    const eye = this.camera.position, wx = eye.x + this.coords.origin.x, wz = eye.z + this.coords.origin.z, open = !this.map.isOpen; this.net?.update(dt, { ...at, h: this.direction.state.facing, mode: p.mode, mv: p.movement }); this.friends(dt);
    if (this.net?.online) sky.time = (8 + (this.net.time / DAY) * 24) % 24;
    if (open) {
      const under = p.layer === 'underground', r = this.coords.toRender(at, _v); this.terrain.update(wx, eye.y, wz); this.chunks.update(at.x, at.z); sky.update(dt, r, eye.y, this.position.state.ground, this.region.air, under, this.scene); this.veg.update(this.camera, this.coords.origin.x, this.coords.origin.z, this.chunks.ready()); this.grass.update(at.x, at.z, under || p.position.y - this.position.state.ground > 80); this.water.update(at.x, at.z, sky.horizon, sky.zenith, sky.sun); this.structures.update(at.x, at.y, at.z, G.uTime.value); this.sites.update(dt, at.x, at.y, at.z, sky.night); this.entities!.update(dt, this.time, at.x, at.z); this.route.update(dt, at); this.particles.update(this.camera, wx, wz, this.region.air, sky.night, under, this.renderer.domElement.height);
    }
    // after a long jump the mist clears once the new ground is there
    if (this.veiled) { const age = performance.now() - this.veiled; if (age > 9000 || (age > 350 && this.terrain.readyAt(at.x, at.z) && !this.sites.waiting(at.x, at.z))) { this.veiled = 0; $('veil').classList.remove('on'); } }
    if (this.playing) { this.minimap.update(open ? dt : 0); this.compass.update(dt); this.map.update(dt); this.hud.update(dt); this.slow += dt; if (this.slow > 0.2) { this.slow = 0; if (open) this.look4(); this.toggles(); if (this.debug) this.overlay(); } this.saving += dt; if (this.saving > 4) { this.saving = 0; this.store(); } }
  }
  private toggles() { const m = this.player.mode; $('a-fly').classList.toggle('on', m === 'fly'); $('a-ride').classList.toggle('on', m === 'ride'); $('a-run').classList.toggle('on', this.input.running); $('a-down').hidden = m !== 'fly'; const j = m === 'fly' ? 'Rise' : 'Jump'; if ($('a-jump').textContent !== j) $('a-jump').textContent = j; }

  private friends(dt: number) {
    const live: ReadonlyMap<string, Remote> = this.net?.others ?? _none; for (const [id, o] of this.others) if (!live.has(id)) { o.a?.dispose(); o.tag.remove(); this.others.delete(id); }
    for (const f of live.values()) {
      if (!f.shots.length) continue; let o = this.others.get(f.id); if (!o) { const tag = document.createElement('div'); tag.textContent = f.name; $('tags').append(tag); const n: { a?: Avatar; tag: HTMLElement } = (o = { tag }); this.others.set(f.id, n); void Avatar.load(this.assets, f.hero as Hero).then((a) => { if (this.others.get(f.id) === n) { n.a = a; this.coords.root.add(a.root); } else a.dispose(); }, (e) => console.warn('player model', e)); }
      if (o.a) { o.a.root.position.set(f.x, f.y, f.z); o.a.root.rotation.y = Math.PI - (f.h * Math.PI) / 180; o.a.update(dt, f.mode, f.mv, f.speed, f.vy); } this.coords.toRender({ x: f.x, y: f.y + 2.3, z: f.z }, _v); const d = _v.distanceTo(this.camera.position); _v.project(this.camera); const on = d < 160 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1 && _v.z > -1 && _v.z < 1; o.tag.style.display = on ? '' : 'none'; if (on) o.tag.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px,${((1 - _v.y) / 2) * innerHeight}px) translate(-50%,-100%)`; if (this.way.current?.id === f.id) this.way.move(f.id, f);
    }
  }

  // ---- developer tools
  private async validate() { this.checks = [...validateSpaces(), ...validateWorld()]; await new Promise((r) => setTimeout(r, 30)); try { this.checks.push(...validateNav(await this.atlas.heights())); } catch (e) { this.checks.push({ name: 'nav data', ok: false, detail: (e as Error).message }); } }
  private overlay() {
    const s = this.position.state, h = this.direction.state, c = this.look.state, g = this.nav.guidance, w = this.way.current, k = this.chunks.current(), f = (v: number, n = 1) => v.toFixed(n);
    $('dev').textContent = [`player   X ${f(s.x, 2)}  Y ${f(s.y, 2)}  Z ${f(s.z, 2)}   origin ${this.coords.origin.x}, ${this.coords.origin.z}`, `heading  ${f(h.facing)}° ${h.facingName}   moving ${h.moving === undefined ? '-' : f(h.moving) + '°'}`, `camera   heading ${f(c.heading)}°  yaw ${f(c.yaw)}°  pitch ${f(c.pitch)}°`, `region   ${s.region} / ${s.zone}`, `chunk    ${s.chunk} ${k ? `${k.biome}, ${f(k.min, 0)}–${f(k.max, 0)} m, lod ${k.lod}` : ''}`, `biome    ${s.biome}   layer ${s.layer}   ${s.movement}`, `height   terrain ${f(s.ground)}  above floor ${f(s.above)}`, w ? `target   ${w.name}: ${f(g.distance, 0)} m, bearing ${f(g.bearing)}°, next ${f(g.next)}°, leg ${this.nav.leg}/${this.nav.route?.points.length ?? 0}` : 'target   none', `loaded   ${[...this.chunks.chunks.values()].filter((q) => q.state === 'ready').length}/${this.chunks.chunks.size} chunks, ${this.terrain.loaded} tiles (${this.terrain.visible} drawn), ${this.terrain.loading} jobs`, `scene    ${this.draws.calls} calls, ${(this.draws.tris / 1000).toFixed(0)}k triangles, ${this.entities!.live.size} entities`, `frame    ${f(this.fps, 0)} fps, scale ${f(this.scaler.scale, 2)}, ${this.q.tier}   server ${this.net ? (this.net.online ? `${this.net.others.size} near` : 'offline') : 'none'}`, ...this.checks.map((q) => `${q.ok ? 'ok  ' : 'FAIL'}     ${q.name}: ${q.detail}`)].join('\n');
  }
  /** numbers for automated checks */
  get stats() { return { fps: this.fps, ...this.draws, loading: this.terrain.loading, checks: this.checks, age: Date.now() - this.clockStart }; }
}
const _v = new THREE.Vector3(), _none: ReadonlyMap<string, Remote> = new Map();
