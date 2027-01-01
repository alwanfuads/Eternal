import * as THREE from 'three';
import { Account } from '../core/account.ts';
import { AdaptiveResolution, type Quality } from '../core/quality.ts';
import { load, save } from '../core/storage.ts';
import { Inventory } from '../game/inventory.ts';
import { Journey } from '../game/journey.ts';
import { KITS, kitOf, place } from '../heroes/index.ts';
import { Assets } from '../render/assets.ts';
import { Studio } from '../render/studio.ts';
import { accountForm } from '../ui/account.ts';
import { CHANGE, Lobby } from '../ui/lobby.ts';

const HERO = 'eternal.hero';

/**
 * Everything before the world: graphics, account, progress and the lobby with one hero in it. Nothing in here imports the
 * world. The lobby gives its memory back before the world is fetched, so the two never exist at the same time.
 */
export class LobbyManager {
  readonly renderer: THREE.WebGLRenderer; readonly assets: Assets; readonly account = new Account(); readonly items = new Inventory(); readonly journey = new Journey();
  /** the hero that enters the world */ hero = kitOf(load<string>(HERO) ?? '').id;
  onEnter: () => void = () => {};
  /** the world listens here while it runs */ onAccount?: () => void;
  private picked = place(this.hero); private studio?: Studio; private lobby: Lobby; private describe: () => void; private opened: Promise<void>; private scaler: AdaptiveResolution; private last = 0; private stop = new AbortController(); private active = true;

  constructor(readonly canvas: HTMLCanvasElement, readonly q: Quality) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.antialias, powerPreference: 'high-performance', reversedDepthBuffer: true })); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.79; r.shadowMap.enabled = q.shadow > 0; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.assets = new Assets(r, q.anisotropy); const { account, journey, items } = this;
    // one hero in front of a picture: even small devices can afford the full resolution here
    const size = () => { r.setPixelRatio(this.scaler.scale); r.setSize(innerWidth, innerHeight, false); }; this.scaler = new AdaptiveResolution(Math.max(1.5, q.pixelRatio), size); size(); addEventListener('resize', size, { signal: this.stop.signal });
    this.lobby = new Lobby(KITS, account); this.lobby.onPick = (i) => void this.pick(i, true); this.lobby.onChange = () => { if (KITS[this.picked].id !== this.hero && journey.pay(CHANGE)) this.bind(this.picked); };
    this.lobby.onStart = () => { const own = place(account.hero); if (own >= 0 && this.picked !== own) { this.lobby.ask(this.picked, own); return; } if (own < 0 || KITS[this.picked].id !== this.hero) this.bind(this.picked); this.onEnter(); };
    this.describe = accountForm(account, () => { void this.keep(); items.restore(); journey.restore(); account.signOut(); });
    account.onChange = () => { this.restore(); this.describe(); this.onAccount?.(); }; this.opened = account.open();
  }

  /** the lobby and the one hero it shows */
  async open(progress: (f: number, what: string) => void) {
    this.assets.onProgress = (f) => progress(0.1 + 0.85 * f, 'Preparing your hero'); void this.assets.model(`heroes/${this.hero}`).catch(() => undefined);
    await Promise.race([this.opened, new Promise((r) => setTimeout(r, 8000))]); this.studio = await Studio.build(this.assets, KITS, 'lobby'); await this.pick(this.picked); this.restore(); this.describe();
    this.studio.pet = (load<boolean>('eternal.pet') ?? true) ? this.journey.pet : ''; this.grip(); this.lobby.show(true); this.last = performance.now(); this.renderer.setAnimationLoop((t) => this.frame(t));
  }
  private frame(now: number) {
    const ms = now - this.last; this.last = now; if (ms <= 0 || !this.studio) return; if (!document.hidden) this.scaler.frame(ms);
    this.studio.update(Math.min(0.1, ms / 1000), innerWidth, innerHeight); this.renderer.info.reset(); this.renderer.render(this.studio.scene, this.studio.camera);
  }
  private grip() {
    const { signal } = this.stop, e = this.canvas; let at: number | undefined; e.addEventListener('pointerdown', (p) => { at = p.clientX; e.setPointerCapture(p.pointerId); }, { signal }); e.addEventListener('pointermove', (p) => { if (at !== undefined && this.studio) { this.studio.turn += (p.clientX - at) * 0.012; at = p.clientX; } }, { signal });
    for (const n of ['pointerup', 'pointercancel'] as const) e.addEventListener(n, () => { at = undefined; }, { signal });
  }

  /** frees what only the lobby needed: its scene, and the heroes that stay behind */
  leave() { this.active = false; this.renderer.setAnimationLoop(null); this.stop.abort(); this.lobby.show(false); this.studio?.dispose(); this.studio = undefined; for (const k of KITS) if (k.id !== this.hero) this.assets.free(`heroes/${k.id}`); this.renderer.renderLists.dispose(); }

  private async pick(i: number, greet = false) { this.picked = i; this.offer(); this.lobby.wait(i, true); try { await this.studio?.show(i, greet); } catch (e) { console.warn('hero', e); } this.lobby.wait(i, false); }
  /** one account, one hero */
  private bind(i: number) { this.account.choose(KITS[i].id); this.choose(i); void this.keep(); this.offer(); }
  private choose(i: number) { this.hero = KITS[i].id; save(HERO, this.hero); }
  private keep() { return this.account.save({ maps: [], ...this.account.unsent, hero: this.hero, items: this.items.all, journey: this.journey.all }); }
  private offer() { this.lobby.draw(this.picked, place(this.account.hero), this.journey.stats); }

  /** continue where the account left off; what the server has counts more than this device */
  private restore() {
    const { profile: was, own, name } = this.account, items = was?.items ?? own?.items, journey = was?.journey ?? own?.journey, h = place(this.account.hero ?? own?.hero);
    if (name !== undefined) { if (items) this.items.restore(items); if (journey) this.journey.restore(journey); } this.journey.account(was?.stats);
    if (this.active && h >= 0) { this.choose(h); if (h !== this.picked) void this.pick(h); } if (this.active) this.offer();
  }
  /** where the account was last */
  get spot() { const { profile: was, unsent } = this.account, at = was ? was.at : unsent; return at && at.x !== undefined && at.y !== undefined && at.z !== undefined && Math.hypot(at.x, at.z) > 1 ? { x: at.x, y: at.y, z: at.z, yaw: at.yaw ?? 0 } : undefined; }
}
