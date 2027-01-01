import type { Plan, Spot, TravelMode } from '../world/path.ts';

export interface RouteRequest { from: Spot; to: Spot; mode: TravelMode; label: string; avoidRoads?: boolean }

/** Front of `nav.worker.ts`: planning never blocks a frame. */
export class PathfindingManager {
  private worker?: Worker; private id = 0; private waiting = new Map<number, { ok: (p: Plan[]) => void; fail: (e: Error) => void }>();
  private url: string;
  constructor(url: string) { this.url = url; }
  private start() {
    const w = new Worker(new URL('../workers/nav.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; plans?: Plan[]; error?: string }>) => { const q = this.waiting.get(e.data.id); this.waiting.delete(e.data.id); if (e.data.plans) q?.ok(e.data.plans); else q?.fail(new Error(e.data.error)); };
    w.onerror = (e) => { for (const q of this.waiting.values()) q.fail(new Error(e.message)); this.waiting.clear(); };
    w.postMessage({ url: new URL(this.url, document.baseURI).href });
    return w;
  }
  /** one answer per request, in the same order */
  plan(list: RouteRequest[]): Promise<Plan[]> { this.worker ??= this.start(); const id = ++this.id; return new Promise((ok, fail) => { this.waiting.set(id, { ok, fail }); this.worker!.postMessage({ id, list }); }); }
}
