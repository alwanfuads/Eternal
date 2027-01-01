import { unpackNav } from '../world/navgrid.ts';
import { Planner } from '../world/path.ts';
import type { RouteRequest } from '../managers/PathfindingManager.ts';

let planner: Promise<Planner> | undefined;
async function load(url: string) {
  const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`nav data: HTTP ${r.status}`);
  return new Planner(unpackNav(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())));
}
let url = '';
onmessage = async (e: MessageEvent<{ url: string } | { id: number; list: RouteRequest[] }>) => {
  if ('url' in e.data) { url = e.data.url; planner = load(url); planner.catch(() => { planner = undefined; }); return; }
  const { id, list } = e.data;
  try { const p = await (planner ??= load(url)); postMessage({ id, plans: list.map((q) => p.plan(q.from, q.to, q.mode, q.label, q.avoidRoads)) }); } catch (x) { postMessage({ id, error: (x as Error).message }); }
};
