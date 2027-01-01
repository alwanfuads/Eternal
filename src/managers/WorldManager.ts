import { PAGE } from '../core/data.ts';
import * as THREE from 'three';
import { EventBus } from '../core/events.ts';
import { Input, type Action } from '../core/input.ts';
import { Player } from '../core/player.ts';
import { AdaptiveResolution, changeQuality, type Quality, type Tier } from '../core/quality.ts';
import { load, save } from '../core/storage.ts';
import { Net } from '../net/client.ts';
import type { Friend } from '../net/guests.ts';
import { Stage } from '../heroes/kit.ts';
import { G } from '../render/air.ts';
import type { Assets } from '../render/assets.ts';
import { Atlas } from '../render/atlas.ts';
import { Avatar } from '../render/avatar.ts';
import { CameraRig } from '../render/cameraRig.ts';
import { Entities, type Live } from '../render/entities.ts';
import { Grass } from '../render/grass.ts';
import { Particles } from '../render/particles.ts';
import { RouteView } from '../render/routeView.ts';
import { Sites } from '../render/sites.ts';
import { Valley } from '../render/valley.ts';
import { DAY, Sky } from '../render/sky.ts';
import { Structures } from '../render/structures.ts';
import { leafMaterial, Vegetation } from '../render/vegetation.ts';
import { Water } from '../render/water.ts';
import { $, esc, Hud, toast } from '../ui/hud.ts';
import { metres } from '../ui/markers.ts';
import { bearing, headingToYaw, yawToHeading } from '../world/coords.ts';
import type { Landmark } from '../world/landmarks.ts';
import type { Mode } from '../world/movement.ts';
import { REGIONS } from '../world/geography.ts';
import { NAV_N } from '../world/navgrid.ts';
import { placeAt, supportAt, walkHeight } from '../world/query.ts';
import { HOME_GATE, START } from '../world/start.ts';
import { OPEN_WORLD } from '../world/constants.ts';
import { validateNav, validateSpaces, validateWorld, type Check } from '../world/validate.ts';
import type { LobbyManager } from './LobbyManager.ts';
import { AdventureManager } from './AdventureManager.ts';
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
const SPOT = 'eternal.player', FIRST = 'eternal.first';
interface Other { a?: Avatar; hero: string; tag: HTMLElement; stage: Stage }
type Near = { kind: 'entity'; l: Live } | { kind: 'landmark'; l: Landmark };

/**
 * Owns every other manager, builds them in the right order and decides once per frame who runs when.
 * Frame order: input → player → origin → trackers → streaming → scene → camera → interface.
 */
export class WorldManager {
  readonly bus = new EventBus(); readonly coords = new CoordinatesManager(this.bus); readonly player = new Player(); readonly registry = new LandmarkRegistry(); readonly region = new RegionManager(this.bus); readonly biome = new BiomeManager(); readonly way = new WaypointManager(this.bus); readonly paths = new PathfindingManager(`${import.meta.env.BASE_URL}assets/map/nav.bin`);
  readonly position = new PlayerPositionTracker(this.player, this.bus, this.registry); readonly direction = new DirectionTracker(this.player, this.bus); readonly nav = new NavigationManager(this.bus, this.player, this.way, this.paths);
  readonly mapping: MapDiscoveryManager; readonly fog: FogOfWarManager; readonly atlas: Atlas; readonly camera = new THREE.PerspectiveCamera(58, 1, 0.3, 16000); readonly look: CameraTracker; readonly scene = new THREE.Scene(); readonly renderer: THREE.WebGLRenderer; readonly q: Quality; dev: boolean;
  terrain!: TerrainManager; chunks!: ChunkManager; sky!: Sky; map!: WorldMapManager; minimap!: MinimapManager; compass!: CompassManager; rig!: CameraRig; input!: Input; entities?: Entities; net?: Net; adventure!: AdventureManager; /** address of the game server, when the player chose one */ server?: string;
  readonly assets: Assets; private veg!: Vegetation; private grass!: Grass; private water!: Water; private structures!: Structures; private sites!: Sites; private valley!: Valley; private particles!: Particles; private route!: RouteView; private hud!: Hud; private scaler: AdaptiveResolution; private others = new Map<string, Other>(); private near?: Near; private slow = 0; private saving = 0; private fps = 60; private last = 0; private playing = false; private debug = false; private checks: Check[] = []; private draws = { calls: 0, tris: 0, points: 0 }; private loading = true; private veiled = 0; private clockStart = Date.now();

  /** takes over graphics, account and progress from the lobby, which must have been left */
  constructor(readonly front: LobbyManager, dev: boolean) {
    this.dev = dev; const { q } = front, r = (this.renderer = front.renderer); r.toneMappingExposure = 0.92; this.q = { ...q, tiles: Math.min(q.tiles, r.getContext().getParameter((r.getContext() as WebGL2RenderingContext).MAX_ARRAY_TEXTURE_LAYERS) as number) };
    this.mapping = new MapDiscoveryManager(this.bus); this.registry.link(this.mapping); this.fog = new FogOfWarManager(this.bus, this.mapping); this.atlas = new Atlas(q.mapTiles, this.fog); this.atlas.seen = (x, z) => OPEN_WORLD || this.mapping.known.isRevealed(x, z); this.look = new CameraTracker(this.camera, this.bus);
    this.assets = front.assets; this.camera.far = q.far * 1.6; this.scaler = new AdaptiveResolution(q.pixelRatio, (s) => { r.setPixelRatio(s); r.setSize(innerWidth, innerHeight, false); }); this.scene.add(this.coords.root); this.bus.on('rebase', (o) => G.uOrigin.value.set(o.x, o.z));
    const size = () => { r.setPixelRatio(this.scaler.scale); r.setSize(innerWidth, innerHeight, false); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); }; size(); addEventListener('resize', size);
  }

  /** seconds that drive animals; shared by everybody on a server */
  get time() { return this.net?.online ? this.net.time : Date.now() / 1000; }

  /** loads what the first picture needs, in parallel where nothing depends on it */
  async boot(progress: (f: number, what: string) => void, place: (region: string) => void = () => {}) {
    const a = this.assets; a.begin(); a.onProgress = (f) => progress(0.05 + f * 0.65, 'Streaming terrain and materials'); const spot = this.startSpot(), p = this.player; place(placeAt(spot.x, spot.z).region.name); p.place(spot.x, spot.z, spot.y, spot.heading); if (spot.mode === 'fly') p.setMode('fly');
    const [maps, , , nav] = await Promise.all([a.ground(), a.loadMaterials(), this.atlas.load(), this.atlas.heights()]);
    this.coords.follow(p.position.x, p.position.z); const root = this.coords.root, { q, renderer: r, bus } = this; this.terrain = new TerrainManager(this.coords, q, maps, (m) => { console.error('terrain worker', m); toast('Part of the terrain failed to load. Please reload.', true); }); this.chunks = new ChunkManager(this.terrain, q); p.obstacles = this.chunks;
    const leaf = leafMaterial(a.leafMap, 0.36, 'leaf'); this.sky = new Sky(this.scene, q, r); this.sky.time = spot.time; this.water = new Water(root); const depth = new THREE.DataTexture(nav.h, NAV_N, NAV_N, THREE.RedFormat, THREE.FloatType); if (r.extensions.has('OES_texture_float_linear')) depth.minFilter = depth.magFilter = THREE.LinearFilter; depth.needsUpdate = true; this.water.setDepth(depth);
    this.structures = new Structures(root, a, leaf); this.sites = new Sites(root, a, q, this.chunks); this.valley = new Valley(root, a, q, this.chunks, leaf); this.veg = new Vegetation(root, q); this.chunks.onChange = () => this.veg.invalidate(); this.grass = new Grass(root, a.leafMap, q, this.biome); this.particles = new Particles(this.scene, root, q, this.water.falls); this.route = new RouteView(root, this.nav, this.way); this.entities = new Entities(root, a, this.chunks, q); this.rig = new CameraRig(this.camera, this.chunks); this.rig.heading = spot.heading; this.adventure = new AdventureManager(this);
    progress(0.7, 'Assembling the world'); await Promise.all([this.veg.build(a, r), this.sites.build(leaf), this.adventure.build()]);
    const friends = () => this.everybody(), { position, direction, registry, way, nav: guide, atlas, fog, mapping } = this; this.input = new Input($('view'), $('stick'), this.rig, (x) => this.act(x)); this.hud = new Hud(bus, guide, way, this.look);
    this.minimap = new MinimapManager(document.querySelector('#minimap canvas')!, bus, { position, direction, camera: this.look, registry, way, nav: guide, atlas, entities: () => this.entities, friends }, q.minimapHz); this.compass = new CompassManager(document.querySelector('#compass canvas')!, $('bearing'), bus, { position, direction, camera: this.look, way, nav: guide });
    this.map = new WorldMapManager($('map'), bus, { position, direction, registry, way, nav: guide, atlas, fog, mapping, chunks: this.chunks, entities: () => this.entities, friends, time: () => this.time, dev: () => this.dev, teleport: (at) => this.teleport(at), relief: q.tier === 'high' ? 640 : q.tier === 'medium' ? 448 : 320 }); this.map.onToggle = (o) => { document.body.classList.toggle('mapping', o); this.focus(); if (o) this.talk(); }; this.buttons();
    // the ground under the player must exist before the curtain opens
    progress(0.85, 'Building the land around you'); this.terrain.update(p.position.x, p.position.y, p.position.z); this.chunks.update(p.position.x, p.position.z); this.sites.update(1, p.position.x, p.position.y, p.position.z, 0); let n = this.terrain.loading; const t0 = performance.now(), late = () => performance.now() - t0;
    // what is near must be there; the distance may still sharpen while the player looks around
    while ((this.terrain.loading > 0 && !(late() > 7000 && this.terrain.readyAt(p.position.x, p.position.z)) || this.sites.waiting(p.position.x, p.position.z)) && late() < 25000) { await new Promise((ok) => setTimeout(ok, 60)); this.terrain.update(p.position.x, p.position.y, p.position.z); n = Math.max(n, this.terrain.loading); progress(0.85 + 0.1 * (1 - this.terrain.loading / Math.max(1, n)), 'Building the land around you'); }
    if (a.failed.length) console.warn('missing assets', a.failed); this.position.update(0, true); this.direction.update(true); this.loading = false; this.last = performance.now();
    // shaders are compiled and a few frames drawn behind the curtain, so that the first steps do not stutter
    progress(0.96, 'Compiling shaders'); this.step(0.016); await Promise.race([r.compileAsync(this.scene, this.camera).catch(() => undefined), new Promise((ok) => setTimeout(ok, 6000))]); r.setAnimationLoop((t) => this.frame(t)); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); progress(1, 'Ready');
  }

  private startSpot(): SavedPlayer {
    const u = new URLSearchParams(location.search), at = this.dev ? u.get('at')?.split(',').map(Number) : undefined, time = Number(u.get('time')) || 8.4; if (at && at.length >= 2 && at.every(Number.isFinite)) return { x: at[0], z: at[1], y: at[2] ?? walkHeight(at[0], at[1]), heading: Number(u.get('heading')) || 0, mode: u.has('fly') ? 'fly' : 'foot', time };
    // who played before the valley became the first map starts there once; after that, back to where the account or this device left off
    const s = load<SavedPlayer>(SPOT), first = load<string>(FIRST) !== 'jade', { spot } = this.front; save(FIRST, 'jade'); if (first && s) return this.beginning(time); if (spot) return { x: spot.x, y: spot.y + 0.1, z: spot.z, heading: yawToHeading(spot.yaw), mode: 'foot', time: Number(s?.time) || time }; if (s && [s.x, s.y, s.z, s.heading].every(Number.isFinite)) return { ...s, mode: s.mode === 'fly' ? 'fly' : 'foot', time: Number(s.time) || 8.4 }; return this.beginning(time);
  }
  private beginning(time: number): SavedPlayer { const tree = this.registry.get('LANDMARK_WORLD_TREE_CITY_001')!; return { ...START, heading: bearing(START, tree), mode: 'foot', time }; }
  get falls() { return this.water.falls; }
  /** the keys belong to the walker only while nothing lies over the picture */
  focus() { this.input.enabled = this.playing && !this.map.isOpen && $('menu').hidden && !this.adventure.busy; }

  /** the curtain opens */
  start() {
    this.sites.reach = Infinity;
    if (this.playing) { this.focus(); return; } const { server } = this; this.playing = true; this.mapping.asleep = false; this.focus(); document.body.classList.remove('booting'); document.body.classList.add('playing'); this.region.current = -1; this.region.zone = ''; this.position.update(0, true);
    if (server) this.net = new Net(server, { name: load<string>('eternal.name') ?? 'Traveller', hero: this.adventure.hero }, {
      welcome: (m) => { this.mapping.adopt(m.discovery); this.dev = m.dev; this.player.mode = m.at.mode === 'fly' ? 'fly' : 'foot'; this.jump(m.at, m.at.h); for (const id of m.taken) this.entities?.take(id); },
      fix: (p, why) => { this.jump(p); if (this.debug) toast(`Server correction: ${why}`, true); }, found: (d) => this.mapping.fromServer(d), taken: (id, mine) => { const l = this.entities?.live.get(id); if (mine && l) this.pocket(l); this.entities?.take(id); }, state: (on, t) => { if (!on) { this.mapping.release(); } toast(t, !on); },
    });
  }

  /** moves the player somewhere else; everything that remembers the old place is told */
  jump(p: { x: number; y: number; z: number }, heading?: number) { const far = Math.hypot(p.x - this.player.position.x, p.z - this.player.position.z) > 60; this.player.place(p.x, p.z, p.y, heading); if (far) { this.veiled = performance.now(); $('veil').classList.add('on'); this.rig.snap(); if (heading !== undefined) this.rig.heading = heading; } this.coords.follow(p.x, p.z); this.position.update(0, true); this.bus.emit('teleported', p); }
  /** development only; on a server the server decides */
  teleport(p: { x: number; y: number; z: number }) { if (!this.dev) return; if (this.net?.online) this.net.teleport(p); else this.jump(p); }

  // ---- interaction
  /** closes what lies on top; false when nothing was open */
  back(): boolean { if (!this.playing) return false; if (this.map.isOpen) this.map.close(); else if (!$('menu').hidden) this.menu(false); else if (this.adventure.back()) { /* a panel was closed */ } else if (!$('talk').hidden) this.talk(); else return false; return true; }
  act(a: Action) {
    if (!this.playing || this.leaving) return; if (a === 'close') { if (!this.back()) this.menu(true); return; }
    if (a === 'map') { this.map.toggle(); return; } if (a === 'dev') { if (this.dev) { this.debug = !this.debug; $('dev').hidden = !this.debug; if (this.debug && !this.checks.length) void this.validate(); } return; } if (['bag', 'craft', 'quest', 'shop', 'info', 'party'].includes(a) && !this.map.isOpen && $('menu').hidden) { this.adventure.act(a); return; } if (!this.input.enabled) return;
    const p = this.player; if (this.adventure.act(a)) return; switch (a) { case 'fly': p.setMode(p.mode === 'fly' ? 'foot' : 'fly'); this.adventure.mounted(p.mode === 'fly'); break; case 'ride': if (p.setMode(p.mode === 'ride' ? 'foot' : 'ride')) this.adventure.mounted(p.mode === 'ride'); else toast('Mounts cannot enter caves.', true); break; case 'run': this.input.running = !this.input.running; break; case 'minimap': this.minimap.cycle(); break; case 'in': this.minimap.zoomBy(-1); break; case 'out': this.minimap.zoomBy(1); break; case 'menu': this.menu(true); break; case 'use': this.use(); }
  }
  private buttons() {
    for (const [id, a] of [['a-fly', 'fly'], ['a-ride', 'ride'], ['a-use', 'use']] as [string, Action][]) $(id).addEventListener('click', () => this.act(a)); document.querySelector('#minimap canvas')!.addEventListener('click', () => this.act('map'));
    $('menu').addEventListener('click', (e) => { if (e.target === $('menu')) this.menu(false); });
  }
  private look4() {
    const p = this.player.position, e = this.entities!.near(p.x, p.y, p.z, 4.2); let n: Near | undefined = e && { kind: 'entity', l: e }; if (!n) { let d = Infinity; for (const l of this.registry.all) { if (!l.interaction) continue; const q = Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z); if (q < Math.max(10, Math.min(18, l.radius)) && q < d) { d = q; n = { kind: 'landmark', l }; } } }
    this.near = n; const b = $('a-use'); b.hidden = !n; if (n) { const t = n.kind === 'entity' ? (n.l.e.kind === 'npc' ? `Talk to ${n.l.e.name}` : `Gather ${n.l.e.name}`) : n.l.interaction!.kind === 'portal' ? 'Enter Spirit Gate' : n.l.interaction!.kind === 'rest' ? 'Rest' : 'Read'; if (b.textContent !== t) b.textContent = t; }
  }
  private talk(html?: string, on?: (data: DOMStringMap) => void, look = '') { const el = $('talk'); el.hidden = !html; if (!html) return; el.className = `paper ${look}`; el.scrollTop = 0; el.innerHTML = `${html}<div class="row"><button class="plate" data-x="1">Close</button></div>`; el.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; this.talk(); if (!b.dataset.x) on?.(b.dataset); }; }
  private pocket(l: Live) { this.adventure.gathered(this.coords.toRender(this.player.position, new THREE.Vector3())); toast(`${l.e.name} collected`); }
  private use() {
    const n = this.near; if (!n) return; if (!$('talk').hidden) { this.talk(); return; }
    if (n.kind === 'entity') { const e = n.l.e; if (e.kind === 'npc') this.talk(`<h3>${esc(e.name)}</h3><p>${esc(e.line ?? '')}</p>`); else if (this.net?.online) this.net.take(e.id); else { this.pocket(n.l); this.entities!.take(e.id); } return; }
    const l = n.l, i = l.interaction!; if (i.kind === 'lore') this.talk(`<h3>${esc(l.name)}</h3><p>${esc(i.text)}</p>`);
    else if (i.kind === 'rest') { if (this.net?.online) toast('Time is shared on this server. Resting is disabled.'); else this.talk(`<h3>${esc(l.name)}</h3><p>Rest until:</p><div class="row"><button class="plate" data-t="6.6">Dawn</button><button class="plate" data-t="12">Noon</button><button class="plate" data-t="17.8">Sunset</button><button class="plate" data-t="22">Night</button></div>`, (d) => { this.sky.time = Number(d.t); }); }
    else { const G8 = this.registry.all.filter((g) => g.category === 'portal' && g.id !== l.id && this.registry.open(g)), groups = REGIONS.map((r) => ({ r, all: G8.filter((g) => g.region === r.id).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.all.length).sort((a, b) => Number(b.r.id === l.region) - Number(a.r.id === l.region));
      this.talk(`<h3>${esc(l.name)}</h3><p>${G8.length ? 'Fast travel. Select a destination.' : 'No destination yet. Discover another Spirit Gate to link the two.'}</p><div class="gates">${groups.map(({ r, all }) => `<h4><i style="background:${r.ink}"></i>${esc(r.name)}</h4>${all.map((g) => `<button class="gate" data-g="${g.id}"><b>${esc(g.name)}</b><small>${metres(Math.hypot(g.x - l.x, g.z - l.z))}</small></button>`).join('')}`).join('')}</div>`, (d) => this.gate(d.g!), 'travel'); }
  }
  private gate(id: string) { if (this.net?.online) { this.net.portal(id); return; } const g = this.registry.get(id); if (!g || !this.registry.open(g)) return; const x = g.x + 5, z = g.z + 9; this.player.mode = 'foot'; this.jump({ x, z, y: supportAt(x, g.y + 3, z).y }, bearing({ x, z }, g)); this.adventure.portal(); }
  /** back to the first gate; on a server only its own gates move people */
  recall() { if (this.net?.online) { toast('Teleport scrolls are disabled on this server. Use a Spirit Gate.', true); return false; } const g = this.registry.get(HOME_GATE)!, x = g.x + 5, z = g.z + 9; this.player.mode = 'foot'; this.jump({ x, z, y: supportAt(x, g.y + 3, z).y }, bearing({ x, z }, g)); this.adventure.portal(); return true; }

  private menu(open: boolean) {
    $('menu').hidden = !open; this.focus(); if (!open) return; const tier = (['low', 'medium', 'high'] as Tier[]).map((t) => `<button class="plate${t === this.q.tier ? ' on' : ''}" data-q="${t}">${t[0].toUpperCase()}${t.slice(1)}</button>`).join('');
    $('menu-body').innerHTML = `<h2>Eternal Realms</h2><h4>Graphics Quality</h4><div class="row">${tier}</div><p>Applying a new preset reloads the game. Your position is saved.</p><div class="row"><button class="plate" data-d="mute">${this.adventure.sound.muted ? 'Sound: Off' : 'Sound: On'}</button><button class="plate" data-d="home">Return to Lobby</button><button class="plate" data-d="info">Controls &amp; Profile</button></div><h4>Minimap</h4><div class="row"><button class="plate" data-d="turn">${{ north: 'North Up', player: 'Heading Up', compass: 'Compass' }[this.minimap.mode]}</button><button class="plate" data-d="near" aria-label="Minimap closer">+</button><button class="plate" data-d="far" aria-label="Minimap wider">−</button></div>${PAGE /* an artifact page cannot open sockets */ ? '' : `<h4>Custom Game Server</h4><div class="fields"><label>Name<input id="f-name" maxlength="20" value="${esc(load<string>('eternal.name') ?? 'Traveller')}"></label><label>Server<input id="f-server" placeholder="wss://…" value="${esc(load<string>('eternal.server') ?? '')}"></label><button class="plate" data-d="server">Save &amp; Reload</button></div><p>${this.net ? (this.net.online ? `Connected, ${this.net.others.size} nearby.` : 'Not connected at the moment.') : 'Optional. Without one, signed-in players connect through their accounts.'}</p>`}<div class="row"><button class="plate main" data-x="1">Resume</button><button class="plate" data-d="credits">Licences</button>${this.dev ? '<button class="plate" data-d="reveal">Reveal map (dev)</button><button class="plate" data-d="overlay">Overlay (dev)</button>' : ''}</div>`;
    $('menu-body').onclick = (e) => { const d = (e.target as HTMLElement).closest('button')?.dataset; if (!d) return; if (d.x) this.menu(false); else if (d.q) { this.store(); changeQuality(d.q as Tier); } else if (d.d === 'mute') { this.adventure.act('mute'); this.menu(true); } else if (d.d === 'home' || d.d === 'info') { this.menu(false); this.act(d.d); } else if (d.d === 'turn') { this.minimap.cycle(); this.menu(true); } else if (d.d === 'near' || d.d === 'far') this.minimap.zoomBy(d.d === 'near' ? -1 : 1); else if (d.d === 'credits') $<HTMLDialogElement>('credits').showModal(); else if (d.d === 'server') { const u = ($('f-server') as HTMLInputElement).value.trim(); if (u && !/^wss?:\/\/[^\s]+$/.test(u)) { toast('A server address starts with wss:// or ws://.', true); return; } save('eternal.server', u); save('eternal.name', ($('f-name') as HTMLInputElement).value.trim() || 'Traveller'); this.store(); location.reload(); } else if (d.d === 'reveal') { if (!this.net?.online) this.mapping.revealAll(); this.menu(false); } else if (d.d === 'overlay') { this.menu(false); this.act('dev'); } };
  }
  /** back to the lobby: progress is kept, then the page starts afresh, which frees the whole world at once */
  async home() {
    if (this.leaving) return; this.leaving = true; this.input.enabled = false; this.store(); this.adventure.party.leave(); await Promise.all([this.onHome(), Promise.race([this.adventure.account.save(this.adventure.snapshot()), new Promise((ok) => setTimeout(ok, 2500))])]); this.renderer.setAnimationLoop(null); location.reload();
  }
  /** closes the curtain */ onHome: () => Promise<void> = async () => {}; private leaving = false;
  private store() { if (this.net?.online) return; const p = this.player; save(SPOT, { ...p.position, heading: yawToHeading(p.yaw), mode: p.mode, time: this.sky.time } satisfies SavedPlayer); }

  // ---- frame
  private frame(now: number) {
    const ms = now - this.last; this.last = now; if (this.loading || ms <= 0) return; const dt = Math.min(0.1, ms / 1000); this.fps += (1000 / ms - this.fps) * 0.06; if (!document.hidden) this.scaler.frame(ms); this.step(dt); this.renderer.info.reset();
    if (this.leaving) return; if (this.adventure.showing) this.adventure.drawStudio(dt, this.renderer); else if (this.map.wants3d) this.renderer.render(this.map.relief.scene, this.map.relief.camera); else if (!this.map.isOpen && !this.veiled) this.renderer.render(this.scene, this.camera); const i = this.renderer.info; this.draws = { calls: i.render.calls, tris: i.render.triangles, points: i.memory.geometries };
  }
  step(dt: number) {
    const p = this.player, at = p.position, { look, rig, sky } = this; G.uTime.value += dt;
    // long frames are split, so that nobody falls through a ledge
    const m = this.input.read(), n = Math.ceil(dt / 0.034); let jumped = false, landed = false; this.adventure.prepare(); if (this.playing) for (let i = 0; i < n; i++) { p.update(dt / n, m, rig.heading, rig.pitch); jumped ||= p.jumped; landed ||= p.landed; } if (p.rescued) { toast(p.rescued, true); p.rescued = ''; this.net?.rescue(); this.bus.emit('teleported', at); }
    this.coords.follow(at.x, at.z); this.adventure.update(dt, jumped, landed, m.x !== 0 || m.y !== 0); G.uNight.value = sky.night; rig.saddle = this.adventure.avatar.saddle;
    if (!this.playing) { rig.heading += dt * 2.2; rig.pitch = -9; rig.distance = 9; } rig.update(dt, p, this.coords); look.update(); this.direction.update(); this.position.update(dt); this.nav.update(dt); this.region.update(dt, at.x, at.z); this.mapping.update(dt);
    const eye = this.camera.position, wx = eye.x + this.coords.origin.x, wz = eye.z + this.coords.origin.z, open = !this.map.isOpen; this.net?.update(dt, { ...at, h: this.direction.state.facing, mode: p.mode, mv: p.movement, ...this.adventure.moving, ride: this.adventure.riding, pet: this.adventure.petId }); this.friends(dt);
    if (this.net?.online) sky.time = (8 + (this.net.time / DAY) * 24) % 24;
    if (open) {
      const under = p.layer === 'underground', r = this.coords.toRender(at, _v); this.terrain.update(wx, eye.y, wz); this.chunks.update(at.x, at.z); sky.update(dt, r, eye.y, this.position.state.ground, this.region.air, under, this.scene); this.veg.update(this.camera, this.coords.origin.x, this.coords.origin.z, this.chunks.ready()); this.grass.update(at.x, at.z, under || p.position.y - this.position.state.ground > 80); this.water.update(at.x, at.z, sky.horizon, sky.zenith, sky.sun); this.structures.update(at.x, at.y, at.z, G.uTime.value); this.sites.update(dt, at.x, at.y, at.z, sky.night); this.valley.update(G.uTime.value, at.x, at.y, at.z); this.entities!.update(dt, this.time, at.x, at.z); this.route.update(dt, at); this.particles.update(this.camera, wx, wz, this.region.air, sky.night, under, this.renderer.domElement.height);
    }
    // after a long jump the mist clears once the new ground is there
    if (this.veiled) { const age = performance.now() - this.veiled; if (age > 9000 || (age > 350 && this.terrain.readyAt(at.x, at.z) && !this.sites.waiting(at.x, at.z))) { this.veiled = 0; $('veil').classList.remove('on'); } }
    if (this.playing) { this.minimap.update(open ? dt : 0); this.compass.update(dt); this.map.update(dt); this.hud.update(dt); this.slow += dt; if (this.slow > 0.2) { this.slow = 0; if (open) this.look4(); this.toggles(); if (this.debug) this.overlay(); } this.saving += dt; if (this.saving > 4) { this.saving = 0; this.store(); } }
  }
  private toggles() { const m = this.player.mode; $('a-fly').classList.toggle('on', m === 'fly'); $('a-ride').classList.toggle('on', m === 'ride'); $('a-down').hidden = m !== 'fly'; $('a-pet').classList.toggle('on', !!this.adventure.petId); }

  /** players of the game server, or those met through their accounts */
  private everybody(): Iterable<Friend> { return this.net ? this.net.others.values() : this.adventure.friends; }
  shiftFriends(x: number, z: number) { for (const o of this.others.values()) o.a?.shift(x, z); }
  private friends(dt: number) {
    const live = new Map([...this.everybody()].map((f) => [f.id, f])); for (const [id, o] of this.others) if (!live.has(id)) { o.a?.dispose(); o.tag.remove(); this.others.delete(id); }
    for (const f of live.values()) {
      if ('shots' in f && !(f as { shots: unknown[] }).shots.length) continue; let o = this.others.get(f.id);
      if (!o) { const tag = document.createElement('div'); tag.textContent = f.name; $('tags').append(tag); o = { tag, hero: f.hero, stage: new Stage(this.adventure.spells, this.adventure.sound, () => {}) }; this.others.set(f.id, o); this.dress(o, f, () => Avatar.load(this.assets, f.hero, this.coords.root, (x, z) => supportAt(x, f.y + 1, z).y)); }
      else if (o.a && o.hero !== f.hero) { const { a } = o; o.a = undefined; o.hero = f.hero; this.dress(o, f, () => a.wear(f.hero).then(() => a)); }
      const r = this.coords.toRender(f, _v), d = r.distanceTo(this.camera.position), { a, stage } = o; stage.feet.copy(r); stage.yaw = headingToYaw(f.h);
      if (a) { a.at.set(f.x, f.y, f.z); a.yaw = stage.yaw; a.visible = d < 700; a.update(dt, { mode: f.mode, movement: f.mv, speed: f.speed, vy: f.vy, ride: f.ride, pet: f.pet }); a.act(dt, f.move, f.moveTime, d < 60 ? stage : undefined, this.scene); }
      _v.y += 2.3 + (a?.saddle ?? 0); _v.project(this.camera); const on = d < 160 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1 && _v.z > -1 && _v.z < 1; o.tag.style.display = on ? '' : 'none'; o.tag.classList.toggle('speaking', !!f.speaking); if (on) o.tag.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth}px,${((1 - _v.y) / 2) * innerHeight}px) translate(-50%,-100%)`; if (this.way.current?.id === f.id) this.way.move(f.id, f);
    }
  }
  private dress(o: Other, f: Friend, how: () => Promise<Avatar>) { how().then((a) => { if (this.others.get(f.id) === o) o.a = a; else a.dispose(); }, (e) => console.warn('player model', e)); }

  // ---- developer tools
  private async validate() { this.checks = [...validateSpaces(), ...validateWorld()]; await new Promise((r) => setTimeout(r, 30)); try { this.checks.push(...validateNav(await this.atlas.heights())); } catch (e) { this.checks.push({ name: 'nav data', ok: false, detail: (e as Error).message }); } }
  private overlay() {
    const s = this.position.state, h = this.direction.state, c = this.look.state, g = this.nav.guidance, w = this.way.current, k = this.chunks.current(), f = (v: number, n = 1) => v.toFixed(n);
    $('dev').textContent = [`player   X ${f(s.x, 2)}  Y ${f(s.y, 2)}  Z ${f(s.z, 2)}   origin ${this.coords.origin.x}, ${this.coords.origin.z}`, `heading  ${f(h.facing)}° ${h.facingName}   moving ${h.moving === undefined ? '-' : f(h.moving) + '°'}`, `camera   heading ${f(c.heading)}°  yaw ${f(c.yaw)}°  pitch ${f(c.pitch)}°`, `region   ${s.region} / ${s.zone}`, `chunk    ${s.chunk} ${k ? `${k.biome}, ${f(k.min, 0)}–${f(k.max, 0)} m, lod ${k.lod}` : ''}`, `biome    ${s.biome}   layer ${s.layer}   ${s.movement}`, `height   terrain ${f(s.ground)}  above floor ${f(s.above)}`, w ? `target   ${w.name}: ${f(g.distance, 0)} m, bearing ${f(g.bearing)}°, next ${f(g.next)}°, leg ${this.nav.leg}/${this.nav.route?.points.length ?? 0}` : 'target   none', `loaded   ${[...this.chunks.chunks.values()].filter((q) => q.state === 'ready').length}/${this.chunks.chunks.size} chunks, ${this.terrain.loaded} tiles (${this.terrain.visible} drawn), ${this.terrain.loading} jobs`, `scene    ${this.draws.calls} calls, ${(this.draws.tris / 1000).toFixed(0)}k triangles, ${this.entities!.live.size} entities`, `frame    ${f(this.fps, 0)} fps, scale ${f(this.scaler.scale, 2)}, ${this.q.tier}   server ${this.net ? (this.net.online ? `${this.net.others.size} near` : 'offline') : 'none'}`, ...this.checks.map((q) => `${q.ok ? 'ok  ' : 'FAIL'}     ${q.name}: ${q.detail}`)].join('\n');
  }
  /** numbers for automated checks */
  get stats() { return { fps: this.fps, ...this.draws, loading: this.terrain.loading, checks: this.checks, age: Date.now() - this.clockStart }; }
}
const _v = new THREE.Vector3();
