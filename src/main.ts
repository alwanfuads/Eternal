import './style.css';
import './render/air.ts';
import { isTouch, pickQuality } from './core/quality.ts';
import { load } from './core/storage.ts';
import { LobbyManager } from './managers/LobbyManager.ts';
import type { WorldManager } from './managers/WorldManager.ts';
import { Loading } from './ui/loading.ts';

const params = new URLSearchParams(location.search), dev = import.meta.env.DEV || params.has('dev'), canvas = document.querySelector<HTMLCanvasElement>('#view')!;
/** only an address chosen by the player; the page itself never connects anywhere else */
function server() { const s = params.get('server') ?? load<string>('eternal.server'); if (!s) return undefined; try { const u = new URL(s); return u.protocol === 'ws:' || u.protocol === 'wss:' ? u.href : undefined; } catch { return undefined; } }

/** Two stages that never overlap: the lobby, and the world, whose code and files are only fetched once the lobby is gone. */
async function run() {
  const curtain = new Loading(); let front: LobbyManager, world: WorldManager | undefined, entering = false; document.body.classList.toggle('touch', isTouch);
  try { front = new LobbyManager(canvas, pickQuality()); } catch (e) { console.error(e); curtain.fail('This device cannot run the game: WebGL 2 is missing or disabled.'); return; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); curtain.fail('The graphics device was reset. Reload to continue.'); });
  /** back button of the Android app */
  (window as unknown as { eternalBack: () => boolean }).eternalBack = () => world?.back() ?? false;

  const enter = async (skip = false) => {
    if (entering) return; entering = true; if (!skip) await curtain.show('valley', 'Entering', 'Jade Spirit Valley', 'Leaving the lobby'); front.leave();
    try {
      const { WorldManager } = await import('./managers/WorldManager.ts'), w = new WorldManager(front, dev); w.server = server(); w.onHome = () => curtain.show('realm', 'Returning to', 'The Lobby', 'Saving your progress');
      await w.boot((f, t) => curtain.progress(f, t), (name) => { if (!skip) curtain.rename(name); });
      world = w; if (dev) (window as unknown as { world: WorldManager }).world = w; if (skip) w.adventure.skip(); w.start(); if (!skip) w.adventure.enter(); curtain.hide();
    } catch (e) { console.error(e); curtain.fail(`The world could not be loaded: ${(e as Error).message}.`); }
  };
  if (dev && params.has('go')) { await enter(true); return; }
  front.onEnter = () => void enter();
  try { await front.open((f, t) => curtain.progress(f, t)); curtain.hide(); } catch (e) { console.error(e); curtain.fail(`The lobby could not be loaded: ${(e as Error).message}.`); }
}
void run();
