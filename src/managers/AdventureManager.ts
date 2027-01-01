import * as THREE from 'three';
import { Account, type State } from '../core/account.ts';
import { Soundscape } from '../core/audio.ts';
import type { Action } from '../core/input.ts';
import { load, save } from '../core/storage.ts';
import { Spells, type RGB } from '../fx/spells.ts';
import { haul, LASTING, PACE, Workshop } from '../game/craft.ts';
import { Inventory, ITEMS, loot, MATERIALS, type Item } from '../game/inventory.ts';
import { Journey, PETS, QUESTS, RIDES, type Deed } from '../game/journey.ts';
import { Actor, type Body } from '../heroes/actor.ts';
import { KITS, kitOf, place } from '../heroes/index.ts';
import { Stage } from '../heroes/kit.ts';
import { Voice } from '../heroes/voice.ts';
import { Guests, type Friend } from '../net/guests.ts';
import { Party, type Pose } from '../net/party.ts';
import { Avatar } from '../render/avatar.ts';
import { BASE } from '../render/assets.ts';
import { Blossoms } from '../render/blossoms.ts';
import { Court } from '../render/court.ts';
import { Studio } from '../render/studio.ts';
import { accountForm } from '../ui/account.ts';
import { Bag } from '../ui/bag.ts';
import { Controls } from '../ui/controls.ts';
import { Craft } from '../ui/craft.ts';
import { Hotbar } from '../ui/hotbar.ts';
import { toast } from '../ui/hud.ts';
import { image } from '../ui/icons.ts';
import { CHANGE, Lobby } from '../ui/lobby.ts';
import { Journal, type View } from '../ui/journal.ts';
import { PartyPanel } from '../ui/party.ts';
import { headingToYaw, yawToHeading } from '../world/coords.ts';
import { fluidAt, forestDensity, groundHeight, groundSlope, S, sampleWorld } from '../world/elevation.ts';
import { supportAt, walkHeight } from '../world/query.ts';
import type { Solid } from './ChunkManager.ts';
import type { WorldManager } from './WorldManager.ts';

const HERO = 'eternal.hero', RAD = Math.PI / 180, PINK = [1, 0.45, 0.68] as const;
/** light of a sword by tier; without a metal one the hero's own */
const SHINE: (RGB | undefined)[] = [undefined, undefined, [0.6, 0.72, 0.9], [0.95, 0.97, 1], [1, 0.72, 0.2], [0.25, 0.95, 1]];
const tint = (hex: string) => new THREE.Color(hex).toArray() as [number, number, number];
/** what the heroes say is recorded for the places of the valley they come from; these are the places like them */
const LIKE: Record<string, string> = { 'Petal Harbour': 'East Bay Harbor', 'Mount Zhurong': 'Fire Mountain', 'Taoyuan Village': 'Jade Village', 'Qingyun Town': 'Aldermoor', 'Heaven-Splitting Sword': 'Qingyun Peak' };
const ARTS: Action[] = ['art0', 'art1', 'art2', 'art3'];

/**
 * The hero and everything that belongs to them: moves with their effects and voice, mount, pet, bag, workshop, quests,
 * account, lobby and the other players of the same world. The open world itself is the business of the WorldManager.
 */
export class AdventureManager {
  readonly account = new Account(); readonly items = new Inventory(); readonly journey = new Journey(); readonly shop = new Workshop(this.items, this.journey); readonly sound: Soundscape; readonly spells: Spells; readonly stage: Stage; readonly blossoms: Blossoms; readonly court: Court; readonly guests = new Guests(walkHeight);
  avatar!: Avatar; studio!: Studio; party!: Party; hero = 'elf'; /** the player has entered the world at least once */ entered = false;
  private actor?: Actor; private voices = new Map<string, Voice>(); private controls!: Controls; private journal!: Journal; private bag!: Bag; private craft!: Craft; private hotbar!: Hotbar; private lobby!: Lobby; private company!: PartyPanel; private opened: Promise<void>; private describe: () => void = () => {};
  private picked = 0; private pet = load<boolean>('eternal.pet') ?? true; private buffs: { item: Item; name: string; left: number; haste: number; spring: number }[] = []; private spent = new Map<Solid, { n: number; back: number }>(); private blow = 0; private rode = 0; private beat = 0; private time = 0; private wet = false; private ride = ''; private inside = new Set<string>(); private look = 0; private warned = 0; private origin = { x: 0, z: 0 };
  private body: Body;

  constructor(private w: WorldManager) {
    const { player, scene, coords, chunks, q } = w, render = new THREE.Vector3(), o = coords.origin; this.origin = { ...o };
    this.sound = new Soundscape({ ground: groundHeight, water: (x, z) => { const f = fluidAt(x, z); return f?.fluid === 'water' ? f.level : -Infinity; }, wood: (x, z) => forestDensity(x, z, sampleWorld(x, z), groundSlope(x, z)), hard: (x, z) => { sampleWorld(x, z); return S.roadD < 3 || S.pad > 0.6; }, falls: w.falls, sea: 0 });
    if (load<boolean>('eternal.muted')) this.sound.toggle();
    this.spells = new Spells(scene, q.tier !== 'low', (x, y, z) => supportAt(x + o.x, y, z + o.z).y); this.stage = new Stage(this.spells, this.sound, (k) => w.rig.shake(k)); this.blossoms = new Blossoms(coords.root, (x, y, z) => chunks.blocked(x, y, z)); this.court = new Court(coords.root, w.assets, chunks, q);
    const self = this; this.body = { p: render, v: player.velocity, get yaw() { return player.yaw; }, set yaw(v) { player.yaw = v; }, get motion() { return self.avatar.motion; }, get mount() { return player.mode !== 'foot'; }, get pace() { return player.pace; }, set pace(v) { player.pace = v; }, get depth() { return player.depth; } };
    w.bus.on('rebase', (n) => { const x = n.x - this.origin.x, z = n.z - this.origin.z; this.origin = { ...n }; this.spells.shift(x, z); this.actor?.shift(x, z); w.shiftFriends(x, z); });
    this.opened = this.account.open();
  }

  get lobbyOpen() { return this.lobby.open; }
  /** the picture behind the lobby and the bag, or nothing while the world is shown */
  get showing() { return this.lobby.open || this.bag.open; }
  drawStudio(dt: number, r: THREE.WebGLRenderer) { const was = r.toneMappingExposure; this.studio.update(dt, innerWidth, innerHeight, this.lobby.open ? undefined : this.bag.stage.getBoundingClientRect()); r.toneMappingExposure = 0.79; r.render(this.studio.scene, this.studio.camera); r.toneMappingExposure = was; }
  /** ids of the mount under the hero and of the pet, as other players should see them */
  get riding() { return this.ride; }
  get petId() { return this.pet ? this.journey.pet : ''; }
  get moving(): { move: string; moveTime: number } { return { move: this.avatar.c.move ?? '', moveTime: this.avatar.c.moveTime }; }

  // ---- building
  async build() {
    const { w } = this, saved = load<string>(HERO); this.hero = kitOf(saved ?? '').id; this.picked = place(this.hero); const floor = (x: number, z: number) => supportAt(x, w.player.position.y + 1, z).y;
    await Promise.all([Avatar.load(w.assets, this.hero, w.coords.root, floor, true).then((a) => { this.avatar = a; }), Studio.build(w.assets, KITS).then((s) => { this.studio = s; }), ...KITS.filter((k) => k.talk).map((k) => Voice.load(`${BASE}/heroes/${k.id}_`, this.sound).then((v) => this.voices.set(k.id, v), (e) => console.warn('voice', e)))]);
    this.panels(); this.perform(); this.spells.prime();
  }

  /** the hero of the moment gets an actor of their own */
  private perform() { this.actor?.dispose(); const kit = kitOf(this.hero); this.actor = new Actor(kit, this.avatar.c, this.body, this.stage, this.w.scene, () => this.court.sage.distanceTo(_p.copy(this.w.player.position)) < 9, this.voices.get(kit.id)); this.actor.onStrike = () => { this.blow = 0.24; }; this.controls.hero(kit); this.refresh(); }
  private async become(id: string) { this.hero = kitOf(id).id; save(HERO, this.hero); if (this.avatar.kit.id !== this.hero) { await this.avatar.wear(this.hero, true); } this.perform(); }

  private panels() {
    const { w, items, journey, account } = this; this.controls = new Controls((a) => w.act(a)); this.journal = new Journal(journey, items); this.craft = new Craft(this.shop, items); this.bag = new Bag(items); this.hotbar = new Hotbar(items); this.lobby = new Lobby(KITS, account);
    this.party = new Party({ ask: (r) => account.meet(r), ice: () => account.ice, facing: () => headingToYaw(w.rig.heading) + Math.PI, sound: this.sound, pose: () => this.pose() }); this.company = new PartyPanel(this.party, account, () => w.player.position); this.party.onNotice = (t) => toast(t);
    this.company.onGo = ({ pose: p }) => { if (p) w.jump({ x: p.x + 1.6, y: p.y + 0.3, z: p.z + 1.6 }, yawToHeading(p.yaw)); };
    const pause = () => w.focus(); this.bag.onToggle = this.craft.onToggle = this.journal.onToggle = this.company.onToggle = pause;
    this.bag.onChange = () => { this.hotbar.draw(); this.journal.draw(); this.craft.draw(); }; this.bag.onUse = (i) => this.use(i); this.hotbar.onBag = () => w.act('bag'); this.hotbar.onPick = (i) => { if (this.bag.open) this.bag.pick(i); else if (w.input.enabled) this.bag.use(i); };
    journey.onChange = () => this.refresh(); journey.onLevel = (lv) => { toast(`Level ${lv}`); this.spells.mark('pillar', this.body.p.clone(), { size: 5, life: 1.6, color: [1, 0.8, 0.35] }); };
    this.craft.onMade = (r) => { this.sound.knock(0, 0.8); this.sound.chime(); this.did('craft'); if (r.gear) this.refresh(); };
    this.journal.onClaim = (q) => { if (q.item) items.add(...q.item); this.sound.chime(); }; this.journal.onBuy = () => this.sound.chime(); this.journal.places = () => [w.registry.all.filter((l) => w.registry.state(l) === 'reached').length, w.registry.all.length];
    this.journal.onGuide = (n) => { const l = w.registry.all.find((m) => m.name === n); if (l) w.way.toLandmark(l); };
    this.lobby.onPick = (i) => { this.picked = i; this.studio.show(i, true); this.offer(); }; this.lobby.onChange = () => { if (KITS[this.picked].id !== this.hero && journey.pay(CHANGE)) { this.sound.chime(); void this.bind(this.picked); } };
    this.lobby.onStart = () => { const own = place(account.hero); if (own >= 0 && this.picked !== own) { this.lobby.ask(this.picked, own); return; } if (own < 0 || KITS[this.picked].id !== this.hero) void this.bind(this.picked); this.enter(); };
    let grip: number | undefined; for (const e of [w.renderer.domElement, this.bag.stage]) { e.addEventListener('pointerdown', (p) => { if (this.showing) { grip = p.clientX; e.setPointerCapture(p.pointerId); } }); e.addEventListener('pointermove', (p) => { if (grip !== undefined) { this.studio.turn += (p.clientX - grip) * 0.012; grip = p.clientX; } }); for (const n of ['pointerup', 'pointercancel'] as const) e.addEventListener(n, () => { grip = undefined; }); }
    this.describe = accountForm(account, () => { void account.save(this.snapshot()); items.restore(); journey.restore(); this.party.leave(); account.signOut(); });
    account.onChange = () => { this.restore(!document.body.classList.contains('playing')); this.describe(); if (account.name === undefined) this.party.leave(); this.company.draw(); };
    addEventListener('visibilitychange', () => { if (document.hidden && this.entered) void account.save(this.snapshot()); });
  }

  /** once everything is loaded: wait for the account, then open the lobby */
  async welcome() {
    // the world is drawn once behind the curtain, so that its shaders are ready when the player steps in
    for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 40)).then(() => new Promise(requestAnimationFrame)); await Promise.race([this.opened, new Promise((r) => setTimeout(r, 12000))]); this.restore(true); this.describe(); this.company.draw(); this.lobby.show(true); this.offer(); this.studio.show(this.picked);
  }
  private enter() { this.lobby.show(false); this.sound.start(); const v = this.voices.get(this.hero), greet = () => this.actor?.greet(this.w.sky.time); if (v && !v.ready) void v.start().then(greet, (e) => console.warn('voice', e)); this.entered = true; this.w.start(); }
  /** straight into the world, for developers */
  skip() { this.restore(false); this.lobby.show(false); this.entered = true; }
  private home() { void this.account.save(this.snapshot()); this.picked = place(this.hero); this.studio.show(this.picked); this.lobby.show(true); this.offer(); this.w.focus(); }
  /** one account, one hero */
  private async bind(i: number) { this.account.choose(KITS[i].id); await this.become(KITS[i].id); this.studio.show(i, true); this.offer(); void this.account.save(this.snapshot()); }
  private offer() { this.lobby.draw(this.picked, place(this.account.hero), this.journey.stats); }

  /** closes the panel on top; false when none was open */
  back() { if (this.craft.open) this.craft.toggle(false); else if (this.bag.open) this.bag.toggle(false); else if (this.journal.view) this.journal.toggle(); else if (this.company.open) this.company.toggle(false); else return false; return true; }
  get busy() { return this.lobby.open || this.craft.open || this.bag.open || !!this.journal.view || this.company.open; }

  // ---- progress
  did(deed: Deed, n?: number) { for (const q of this.journey.did(deed, n)) { this.sound.chime(); toast(`Quest complete: ${q.name}. Claim your reward under Quests.`); } }
  private refresh() {
    const { stats } = this.journey, { shop, journey, account } = this; this.controls.player(account.name, stats, journey.progress, QUESTS.filter((q) => journey.ready(q)).length); this.bag.show({ equip: [...(account.profile?.equip ?? []), ...shop.worn], stats }); this.journal.draw(); this.craft.draw(); this.actor?.shine(SHINE[shop.tiers.sword]); this.offer(); this.studio.pet = journey.pet;
  }
  snapshot(): State { const { player: p, registry, mapping } = this.w; return { x: p.position.x, y: p.position.y, z: p.position.z, yaw: p.yaw, hero: this.hero, items: this.items.all, journey: this.journey.all, maps: registry.all.filter((l) => registry.state(l) === 'reached').map((l) => l.name), discovery: this.w.net?.online ? undefined : mapping.known.save() }; }
  /** continue where the account left off; what the server has counts more than this device */
  private restore(move: boolean) {
    const { profile: was, unsent, own, name } = this.account, at = was ? was.at : unsent, items = was?.items ?? own?.items, journey = was?.journey ?? own?.journey, h = place(this.account.hero ?? own?.hero);
    if (name !== undefined) { if (items) this.items.restore(items); if (journey) this.journey.restore(journey); if (was?.discovery) this.w.mapping.merge(was.discovery); }
    this.journey.account(was?.stats); if (move) { if (h >= 0) { this.picked = h; this.studio.show(h); if (KITS[h].id !== this.hero) void this.become(KITS[h].id); } if (at && Math.hypot(at.x, at.z) > 1) this.w.jump({ x: at.x, y: at.y + 0.1, z: at.z }, yawToHeading(at.yaw)); } this.offer();
  }

  // ---- actions
  /** true when the action was one of these */
  act(a: Action): boolean {
    const me = this.actor; if (!me) return false; const art = ARTS.indexOf(a);
    if (a === 'hit') { me.attack(); this.did('strike'); } else if (art >= 0) { if (me.art(art)) this.did('art'); } else if (a === 'chat') me.chat(this.w.sky.time); else if (a.startsWith('mood')) me.express(Number(a.slice(4)));
    else if (a === 'bag') this.bag.toggle(); else if (a === 'craft') this.craft.toggle(); else if (a === 'quest' || a === 'shop' || a === 'info') this.journal.toggle(a as View); else if (a === 'party') this.company.toggle(); else if (a === 'voice') void this.company.toggleVoice(); else if (a === 'home') this.home();
    else if (a === 'pet') { this.pet = !this.pet; save('eternal.pet', this.pet); toast(`${PETS[this.journey.pet].name} is ${this.pet ? 'with you' : 'resting'}.`); } else if (a === 'mute') { const off = this.sound.toggle(); save('eternal.muted', off); toast(off ? 'Sound off' : 'Sound on'); } else return false;
    return true;
  }
  mounted(on: boolean) { this.rode = 0; this.sound.chime(on); this.spells.mark('bloom', this.body.p.clone().setY(this.body.p.y + 0.1), { size: 1.8, life: 0.7, color: [0.4, 1, 0.8] }); }
  portal() { this.actor?.portal(); }

  private buff(item: Item, name: string, left: number, haste: number, spring: number) { const old = this.buffs.findIndex((b) => b.name === name); if (old >= 0) this.buffs.splice(old, 1); this.buffs.push({ item, name, left: left * (1 + LASTING * this.shop.tiers.ring), haste, spring }); }
  private use(i: Item) {
    const s = this.stage, color = tint(ITEMS[i].color); s.yaw = this.w.player.yaw; s.feet.copy(this.body.p); this.sound.chime(); s.mark('pillar', [0, 0, 0], { size: 4, life: 1, color }); s.mark('bloom', [0, 0, 0], { size: 1.8, life: 1.2, color });
    if (i === 'blossom') this.buff(i, 'Swift', 20, 1.3, 1); else if (i === 'pill') this.buff(i, 'Swift', 45, 1.6, 1); else if (i === 'feather') this.buff(i, 'Feather', 60, 1, Math.SQRT2); else if (i === 'firework') { s.yaw = headingToYaw(this.w.rig.heading); fireworks(s); this.did('firework'); } else if (!this.w.recall()) this.items.add(i);
  }
  /** something useful picked up in the wild */
  gathered(at: THREE.Vector3) {
    const item = loot(Math.random()); this.items.add(item); this.journey.learn(this.shop.exp(5)); this.sound.chime(); this.controls.gain(item, image(item, 'size-7'), ITEMS[item].name, 1); this.did('gather');
    this.spells.burst('petal', at.clone().setY(at.y + 0.5), { n: 14, size: 0.06, life: 1.5, color: PINK, speed: 1.8, up: 1.2, gravity: -0.8 }); this.spells.mark('flash', at.clone().setY(at.y + 0.55), { size: 0.8, life: 0.4, color: PINK });
  }

  /** strikes bring wood, stone and ore; a tree or rock gives five times and then rests */
  private harvest() {
    const { w, stage, sound } = this, p = w.player.position, o = w.chunks.within(p, w.player.yaw, this.ride ? 2.6 : 1.5); if (!o?.of) return;
    const s = this.spent.get(o) ?? { n: 0, back: 0 }, tree = o.of === 'tree', color: RGB = tree ? [0.62, 0.42, 0.24] : [1, 0.8, 0.5]; this.spent.set(o, s);
    if (this.time < s.back) { this.controls.gain('spent', '', 'Nothing left here for now', 0); return; } if (++s.n >= 5) { s.n = 0; s.back = this.time + 150; }
    const d = Math.max(0.3, Math.hypot(o.x - p.x, o.z - p.z) - o.r); stage.yaw = Math.atan2(o.x - p.x, o.z - p.z); stage.feet.copy(this.body.p);
    sound.knock(0, tree ? 0.7 : 1); stage.burst(tree ? 'petal' : 'spark', [0, 1.1, d], { n: 12, size: tree ? 0.05 : 0.03, life: tree ? 1 : 0.5, color, speed: tree ? 2.4 : 5, up: 1, gravity: tree ? -4 : -9 }); stage.burst('dust', [0, 0.9, d], { n: 4, size: 0.4, life: 0.8, color: [0.6, 0.55, 0.46], speed: 0.8, up: 0.4 });
    for (const [m, n] of haul(o.of, this.shop.tiers, Math.random)) { this.items.add(m, n); this.controls.gain(m, image(m, 'size-7'), MATERIALS[m].name, n); } this.journey.learn(this.shop.exp(1)); this.did('harvest');
  }

  // ---- every frame
  /** before the player moves: what items, gear and the mount add to the speed */
  prepare() {
    const p = this.w.player, { journey } = this; this.wet = p.movement === 'swim'; this.ride = p.mode === 'fly' ? journey.ride('air') : p.mode === 'ride' ? journey.ride(this.wet ? 'water' : 'land') : '';
    const r = this.ride ? RIDES[this.ride as keyof typeof RIDES] : undefined, base = p.mode === 'fly' ? RIDES.sword.run : RIDES.horse.run; p.swift = r ? r.run / base : 1;
    p.haste = this.buffs.reduce((k, b) => k * b.haste, 1 + PACE * this.shop.tiers.boots); p.spring = this.buffs.reduce((k, b) => k * b.spring, 1);
  }

  update(dt: number, jumped: boolean, landed: boolean, moving: boolean) {
    const { w, avatar: a } = this, p = w.player, at = p.position, speed = Math.hypot(p.velocity.x, p.velocity.z); this.time += dt; w.coords.toRender(at, this.body.p); a.at.set(at.x, at.y, at.z); a.yaw = p.yaw; a.visible = !w.rig.inside;
    if (this.entered && w.input.enabled && w.input.held) this.actor?.hold();
    this.actor?.update(dt, moving, headingToYaw(w.rig.heading) + Math.PI, w.sky.time); a.yaw = p.yaw;
    if (this.blow > 0 && (this.blow -= dt) <= 0) this.harvest(); this.carry(dt); this.spells.update(dt); a.update(dt, { mode: p.mode, movement: p.movement, speed, vy: p.velocity.y, jumped, landed, ride: this.ride, pet: this.petId });
    const shot = p.mode === 'foot' ? this.actor?.shot() : undefined; w.rig.film = shot && { heading: yawToHeading(p.yaw + shot[1] * RAD + Math.PI), distance: shot[2], pitch: -shot[3] };
    if (p.mode !== 'foot' && this.entered && (this.rode += speed * dt) > 10) { this.did('ride', Math.floor(this.rode)); this.rode %= 1; } this.trot(dt, speed);
    if ((this.look += dt) > 0.5) { this.look = 0; this.visit(); } this.court.update(w.time, at.x, at.z); this.sound.update(dt, _p.set(at.x, at.y, at.z), headingToYaw(w.rig.heading) + Math.PI, w.sky.time, this.time, a.motion);
    this.guests.update(dt, this.party.mates); this.company.update(); if (this.entered && !w.net) this.company.seek(); if (w.input.enabled) this.account.tick(dt, () => this.snapshot());
  }

  private carry(dt: number) {
    for (let i = this.buffs.length - 1; i >= 0; i--) { const b = this.buffs[i]; if ((b.left -= dt) <= 0) { this.buffs.splice(i, 1); this.sound.chime(false); } else if (Math.random() < dt * 9) this.stage.burst('glow', [0, 0.5, 0], { n: 1, size: 0.05, life: 1, color: tint(ITEMS[b.item].color), speed: 0.3, up: 2, spread: 0.45, gravity: 0.5 }); } this.controls.buffs(this.buffs);
    if (!this.entered) return; const got = this.blossoms.gather(this.time, _p.copy(this.w.player.position), this.pet ? PETS[this.journey.pet].reach : undefined); if (got) this.gathered(this.w.coords.toRender(got, new THREE.Vector3()));
  }
  /** hoofbeats on land, a bow wave in the water */
  private trot(dt: number, speed: number) {
    const p = this.w.player, s = this.stage; if (p.mode !== 'ride' || (!p.grounded && !this.wet) || (this.beat += speed * dt) < 2.4) return; this.beat = 0; s.yaw = p.yaw; s.feet.copy(this.body.p);
    if (this.wet) { s.mark('ripple', [0, p.depth + 0.03, 0.4], { size: 2.6, life: 1.5, color: [0.28, 0.36, 0.38] }); s.burst('drop', [0, p.depth, 0.9], { n: 9, size: 0.04, life: 0.6, color: [0.8, 0.9, 0.95], speed: 2.8, up: 1.1, gravity: -9, spread: 0.5 }); } else { this.sound.knock(0, 0.22); s.burst('dust', [0, 0.1, -0.5], { n: 3, size: 0.35, life: 0.7, color: [0.62, 0.57, 0.46], speed: 1.2, up: 0.4 }); }
  }
  /** quests and remarks about where the hero is */
  private visit() {
    const { registry, player } = this.w, p = player.position; if (!this.entered) return;
    for (const l of registry.all) { const d = Math.hypot(l.x - p.x, l.y - p.y, l.z - p.z), was = this.inside.has(l.id); if (!was && d < l.radius) { this.inside.add(l.id); this.did(`visit ${l.name}` as Deed); this.actor?.enter(LIKE[l.name] ?? l.name); } else if (was && d > l.radius * 1.3) this.inside.delete(l.id); }
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 7940 && this.time > this.warned) { this.warned = this.time + 30; this.actor?.border(); }
  }
  private pose(): Pose { const p = this.w.player, m = this.avatar.motion, at = p.position; return { x: at.x, y: at.y, z: at.z, yaw: p.yaw, speed: Math.hypot(p.velocity.x, p.velocity.z), vy: m.vy, grounded: m.grounded, swimming: p.movement === 'swim', hero: this.hero, ...this.moving, ride: this.ride, pet: this.petId }; }
  get friends(): Iterable<Friend> { return this.guests.all.values(); }
}
/** three phoenix bursts in the sky ahead */
const fireworks = (s: Stage) => ([[-13, 17, 44, 0], [12, 20, 47, 0.6], [0, 24, 45, 1.25]] as const).forEach(([x, y, z, wait], i) => {
  const color = ([[1, 0.42, 0.1], [1, 0.75, 0.3], [0.3, 1, 0.7]] as const)[i]; s.burst('spark', [0, 1.5, 0.5], { n: 10, size: 0.05, life: 0.8, color, speed: 0.6, push: [x * 1.8, y * 1.8, z * 1.8], drag: 1, delay: wait }); s.mark('flash', [x, y, z], { size: 13, life: 0.9, color, delay: wait + 0.8 });
  s.burst('spark', [x, y, z], { n: 70, size: 0.13, life: 2.2, color, speed: 15, up: 1, gravity: -4, drag: 1.4, delay: wait + 0.8 }); s.burst('glow', [x, y, z], { n: 40, size: 0.4, life: 2.8, color, speed: 9, up: 1, gravity: -2, drag: 1.2, delay: wait + 0.85 });
});
const _p = new THREE.Vector3();
