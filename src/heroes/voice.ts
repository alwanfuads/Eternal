import type { Soundscape } from '../core/audio.ts';
import { bytes, json } from '../core/data.ts';

export interface Line { id: string; jp: string; ro: string; tr: string; at: number; len: number }

/** Spoken lines from one audio sprite, with a caption for each. Works silently until sound has been unlocked. */
export class Voice {
  private buffer?: AudioBuffer;
  private playing?: AudioBufferSourceNode;
  private until = 0;
  private last = new Map<string, string>();
  private static box?: HTMLElement;
  private static timer?: ReturnType<typeof setTimeout>;

  private constructor(private lines: Map<string, Line>, private url: string, private sound: Soundscape) {
    if (Voice.box) return;
    const box = (Voice.box = document.createElement('div')); box.id = 'caption'; box.setAttribute('role', 'status'); box.innerHTML = '<b lang="ja" class="text-xl font-semibold small:text-lg"></b><i class="text-sm text-celadon not-italic"></i><span></span>';
    box.className = 'chip pointer-events-none fixed bottom-[calc(var(--b)+var(--lift)+64px)] left-1/2 grid w-max max-w-[min(620px,88vw)] -translate-x-1/2 translate-y-2 justify-items-center gap-0.5 rounded-2xl px-5 py-2.5 text-center text-balance opacity-0 transition duration-200 motion-reduce:transition-none touch:narrow:bottom-[calc(var(--b)+240px)] touch:short:max-w-[52vw] [&.show]:translate-y-0 [&.show]:opacity-100';
    document.body.append(box);
  }

  static async load(base: string, sound: Soundscape) {
    return new Voice(new Map(((await json(`${base}lines.json`)) as Line[]).map((l) => [l.id, l])), `${base}voice.mp3`, sound);
  }

  /** after a user gesture: fetch and decode in the background */
  async start() {
    const c = this.sound.ctx;
    if (c && !this.buffer) this.buffer = await bytes(this.url).then((b) => c.decodeAudioData(b.buffer as ArrayBuffer)).catch(() => undefined);
  }

  get ready() { return !!this.buffer; }
  get busy() { return performance.now() < this.until; }

  /** picks one of the lines, never the same twice in a row; returns it, or nothing while she is still speaking */
  say(ids: string[], interrupt = false): Line | undefined {
    if (this.busy && !interrupt) return;
    const key = ids[0], pool = ids.filter((i) => i !== this.last.get(key)), l = this.lines.get((pool.length ? pool : ids)[Math.floor(Math.random() * (pool.length || ids.length))]);
    if (!l) return;
    this.last.set(key, l.id); this.stop(); this.until = performance.now() + l.len * 1000 + 250;
    const c = this.sound.ctx;
    if (this.buffer && c) { const s = (this.playing = new AudioBufferSourceNode(c, { buffer: this.buffer })); s.connect(new GainNode(c, { gain: 1.25 })).connect(this.sound.out); s.start(0, Math.max(0, l.at - 0.02), l.len + 0.08); }
    const box = Voice.box!, [jp, ro, tr] = box.children; jp.textContent = l.jp; ro.textContent = l.ro; tr.textContent = l.tr;
    box.classList.add('show'); clearTimeout(Voice.timer); Voice.timer = setTimeout(() => box.classList.remove('show'), Math.max(1700, l.len * 1000 + 900));
    return l;
  }

  stop() { try { this.playing?.stop(); } catch { /* already ended */ } this.playing = undefined; this.until = 0; }
}
