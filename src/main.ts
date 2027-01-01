import './style.css';
import './render/air.ts';
import { isTouch, pickQuality } from './core/quality.ts';
import { load } from './core/storage.ts';
import { WorldManager } from './managers/WorldManager.ts';
import { $ } from './ui/hud.ts';

const params = new URLSearchParams(location.search), dev = import.meta.env.DEV || params.has('dev');
const bar = $('progress').firstElementChild as HTMLElement, say = (t: string) => { $('status').textContent = t; };
/** only an address chosen by the player; the page itself never connects anywhere else */
function server() { const s = params.get('server') ?? load<string>('eternal.server'); if (!s) return undefined; try { const u = new URL(s); return u.protocol === 'ws:' || u.protocol === 'wss:' ? u.href : undefined; } catch { return undefined; } }

async function run() {
  let w: WorldManager; try { w = new WorldManager($<HTMLCanvasElement>('view'), pickQuality(), dev); } catch (e) { console.error(e); say('This device cannot draw the world: WebGL 2 is missing or switched off.'); return; }
  $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('boot').className = ''; say('The graphics chip was reset. Reload the page to continue.'); });
  let top = 0; try { await w.boot((f, t) => { top = Math.max(top, f); bar.style.width = `${top * 100}%`; say(t); }); } catch (e) { console.error(e); say(`The world could not be loaded: ${(e as Error).message}. Check the connection and reload.`); return; }
  if (dev) (window as unknown as { world: WorldManager }).world = w; document.body.classList.toggle('touch', isTouch); w.server = server();
  /** back button of the Android app */
  (window as unknown as { eternalBack: () => boolean }).eternalBack = () => w.back();
  const open = () => { $('boot').classList.add('gone'); setTimeout(() => { $('boot').hidden = true; }, 800); };
  if (dev && params.has('go')) { w.adventure.skip(); open(); w.start(); } else { await w.adventure.welcome(); open(); }
}
void run();
