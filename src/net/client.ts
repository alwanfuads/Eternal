import { load, save } from '../core/storage.ts';
import { turn } from '../world/coords.ts';
import type { SavedDiscovery, Delta } from '../world/discovery.ts';
import { PROTOCOL, SEND_HZ, type FromClient, type FromServer, type Place, type Shot } from './protocol.ts';

/** others are drawn this far in the past, so that there is always a later sample to move towards */
const DELAY = 130;
export interface Remote extends Place { id: string; name: string; hero: string; speed: number; vy: number; ride: string; pet: string; move: string; moveTime: number; shots: { at: number; s: Shot }[] }
interface Handlers {
  welcome(m: { at: Place; discovery: SavedDiscovery; dev: boolean; taken: string[] }): void;
  fix(p: { x: number; y: number; z: number }, reason: string): void; found(d: Delta): void; taken(id: string, mine: boolean): void; state(on: boolean, text: string): void;
}

/**
 * Connection to the authoritative server. The player moves at once (prediction) and reports where it went; only a
 * `fix` message moves it back. Other players are interpolated between snapshots.
 */
export class Net {
  readonly others = new Map<string, Remote>(); online = false; private ws?: WebSocket; private id = ''; private epoch = 0; private clock = 0; private last = ''; private tries = 0; private over = false; private lag?: number; private serverTime = 0; private localTime = 0;
  private url: string; private me: { name: string; hero: string }; private h: Handlers; private key: string;
  constructor(url: string, me: { name: string; hero: string }, h: Handlers) { this.url = url; this.me = me; this.h = h; this.key = `eternal.session.${url}`; this.open(); }
  /** seconds on the clock of the server: animals walk the same path for everybody */
  get time() { return this.serverTime + (performance.now() - this.localTime) / 1000; }

  private open() {
    const ws = (this.ws = new WebSocket(this.url)); ws.onopen = () => this.send({ t: 'hello', v: PROTOCOL, token: load<string>(this.key), ...this.me });
    ws.onmessage = (e) => { try { this.receive(JSON.parse(e.data as string) as FromServer); } catch (x) { console.warn('message', x); } };
    ws.onclose = () => { const was = this.online; this.online = false; this.others.clear(); this.lag = undefined; if (this.over) return; if (was || !this.tries) this.h.state(false, 'Connection lost. You travel alone until it returns.'); setTimeout(() => this.open(), Math.min(30000, 1500 * 1.7 ** this.tries++)); };
  }
  private send(m: FromClient) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  private receive(m: FromServer) {
    switch (m.t) {
      case 'welcome': this.id = m.id; this.epoch = m.epoch; save(this.key, m.token); this.serverTime = m.time; this.localTime = performance.now(); this.online = true; this.tries = 0; this.h.welcome(m); this.h.state(true, 'Connected.'); break;
      case 'who': this.others.set(m.id, { id: m.id, name: m.name, hero: m.hero, x: 0, y: 0, z: 0, h: 0, mode: 'foot', mv: 'idle', speed: 0, vy: 0, ride: '', pet: '', move: '', moveTime: 0, shots: [] }); break;
      case 'gone': this.others.delete(m.id); break;
      case 'snap': { const now = performance.now(), at = m.time * 1000, lag = now - at; this.lag = this.lag === undefined ? lag : Math.min(lag, this.lag + 0.5); for (const s of m.p) { const o = this.others.get(s.id); if (o) { o.shots.push({ at, s }); if (o.shots.length > 12) o.shots.shift(); } } break; }
      case 'fix': this.epoch = m.epoch; this.h.fix(m, m.reason); break;
      case 'found': this.h.found(m.d); break;
      case 'taken': this.h.taken(m.id, m.by === this.id); break;
      case 'bye': this.over = true; this.online = false; this.h.state(false, m.reason); this.ws?.close(); break;
      case 'error': this.h.state(this.online, m.reason); break;
    }
  }

  update(dt: number, p: Place) {
    if (!this.online) return; this.clock += dt;
    if (this.clock > 1 / SEND_HZ) { this.clock = 0; const r = (v: number) => Math.round(v * 100) / 100, m: FromClient = { t: 'move', epoch: this.epoch, x: r(p.x), y: r(p.y), z: r(p.z), h: Math.round(p.h), mode: p.mode, mv: p.mv, ...(p.move ? { move: p.move, moveTime: r(p.moveTime ?? 0) } : {}), ...(p.ride ? { ride: p.ride } : {}), ...(p.pet ? { pet: p.pet } : {}) }, s = JSON.stringify(m); if (s !== this.last) { this.last = s; this.ws!.send(s); } }
    const at = performance.now() - (this.lag ?? 0) - DELAY;
    for (const o of this.others.values()) {
      const S = o.shots; if (!S.length) continue; while (S.length > 2 && S[1].at < at) S.shift(); const a = S[0], b = S[1] ?? a, k = b === a ? 1 : Math.max(0, Math.min(1.25, (at - a.at) / (b.at - a.at))), far = Math.hypot(b.s.x - a.s.x, b.s.z - a.s.z) > 40, f = far ? 1 : k, L = (u: number, v: number) => u + (v - u) * f, t = Math.max(0.05, (b.at - a.at) / 1000);
      o.x = L(a.s.x, b.s.x); o.y = L(a.s.y, b.s.y); o.z = L(a.s.z, b.s.z); o.h = a.s.h + turn(a.s.h, b.s.h) * Math.min(1, f); o.mode = b.s.mode; o.mv = b.s.mv; o.move = b.s.move ?? ''; o.moveTime = b.s.moveTime ?? 0; o.ride = b.s.ride ?? ''; o.pet = b.s.pet ?? ''; o.speed = far || a === b || k >= 1.25 ? 0 : Math.hypot(b.s.x - a.s.x, b.s.z - a.s.z) / t; o.vy = (b.s.y - a.s.y) / t;
    }
  }
  portal(to: string) { this.send({ t: 'portal', to }); }
  rescue() { this.send({ t: 'rescue' }); }
  take(id: string) { this.send({ t: 'take', id }); }
  teleport(p: { x: number; y: number; z: number }) { this.send({ t: 'teleport', ...p }); }
}
