import type { PlantJob, PlantResult, TileJob, TileResult } from '../workers/terrain.worker.ts';
type Result = TileResult | PlantResult;
type Job = (Omit<TileJob, 'id'> | Omit<PlantJob, 'id'>);

/** Small pool of terrain workers. Jobs wait in a queue ordered by priority, so that what is near the player comes first. */
export class TerrainPool {
  private idle: Worker[] = []; private queue: { job: Job; rank: () => number; done: (r: Result | undefined) => void }[] = []; private running = new Map<number, { w: Worker; done: (r: Result | undefined) => void }>(); private id = 0;
  constructor(size: number, onError: (m: string) => void) {
    for (let i = 0; i < size; i++) { const w = new Worker(new URL('../workers/terrain.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<Result>) => { const r = this.running.get(e.data.id)!; this.running.delete(e.data.id); this.idle.push(w); r.done(e.data); this.pump(); }; w.onerror = (e) => onError(e.message); this.idle.push(w); }
  }
  get pending() { return this.queue.length + this.running.size; }
  /** `rank`: distance now, Infinity when no longer wanted */
  add(job: Job, rank: () => number, done: (r: Result | undefined) => void) { this.queue.push({ job, rank, done }); this.pump(); }
  private pump() {
    while (this.idle.length && this.queue.length) {
      let best = 0, k = Infinity; const gone: number[] = [];
      this.queue.forEach((q, i) => { const r = q.rank(); if (r === Infinity) gone.push(i); else if (r < k) { k = r; best = i; } });
      const next = k === Infinity ? undefined : this.queue[best];
      const dropped = gone.map((i) => this.queue[i]); this.queue = this.queue.filter((q) => q !== next && !dropped.includes(q)); for (const q of dropped) q.done(undefined);
      if (!next) return;
      const w = this.idle.pop()!, id = ++this.id; this.running.set(id, { w, done: next.done }); w.postMessage({ ...next.job, id });
    }
  }
}
