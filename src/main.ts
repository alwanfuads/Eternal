import './style.css';
import './render/air.ts';
import { pickQuality } from './core/quality.ts';
import { load } from './core/storage.ts';
import { WorldManager } from './managers/WorldManager.ts';
import type { Hero } from './render/character.ts';
import { $ } from './ui/hud.ts';

const params = new URLSearchParams(location.search), dev = import.meta.env.DEV || params.has('dev');
const bar = $('progress').firstElementChild as HTMLElement, say = (t: string) => { $('status').textContent = t; };
/** only an address chosen by the player; the page itself never connects anywhere else */
function server() { const s = params.get('server') ?? load<string>('eternal.server'); if (!s) return undefined; try { const u = new URL(s); return u.protocol === 'ws:' || u.protocol === 'wss:' ? u.href : undefined; } catch { return undefined; } }

async function run() {
  let w: WorldManager; try { w = new WorldManager($<HTMLCanvasElement>('view'), pickQuality(), dev); } catch (e) { console.error(e); say('This device cannot draw the world: WebGL 2 is missing or switched off.'); return; }
  $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('boot').className = ''; $('choose').hidden = true; say('The graphics chip was reset. Reload the page to continue.'); });
  let top = 0; try { await w.boot((f, t) => { top = Math.max(top, f); bar.style.width = `${top * 100}%`; say(t); }); } catch (e) { console.error(e); say(`The world could not be loaded: ${(e as Error).message}. Check the connection and reload.`); return; }
  if (dev) (window as unknown as { world: WorldManager }).world = w; $('progress').hidden = true; $('status').hidden = true; $('choose').hidden = false; $('boot').classList.add('ready');
  /** back button of the Android app */
  (window as unknown as { eternalBack: () => boolean }).eternalBack = () => w.back();
  const mark = () => document.querySelectorAll<HTMLElement>('[data-hero]').forEach((b) => b.classList.toggle('on', b.dataset.hero === w.hero)); mark(); document.querySelectorAll<HTMLElement>('[data-hero]').forEach((b) => b.addEventListener('click', () => void w.setHero(b.dataset.hero as Hero).then(mark)));
  const go = () => { $('boot').classList.add('gone'); setTimeout(() => { $('boot').hidden = true; }, 800); w.start(server()); }; if (dev && params.has('go')) go(); else $('start').addEventListener('click', go, { once: true });
}
void run();
