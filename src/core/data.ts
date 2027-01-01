/** An artifact page does not serve .glb, .ktx2 or .bin: `npm run page` packs those files as JSON, `["<base64 of the gzipped file>"]`, and builds with VITE_PAGE=1. */
export const PAGE = import.meta.env.VITE_PAGE === '1';
export async function gunzip(d: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> { return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
export async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const r = await fetch(PAGE ? `${url}.json` : url); if (!r.ok) throw new Error(`${url.split('/').pop()}: HTTP ${r.status}`);
  if (!PAGE) return new Uint8Array(await r.arrayBuffer());
  const s = atob(((await r.json()) as [string])[0]), d = new Uint8Array(s.length); for (let i = 0; i < d.length; i++) d[i] = s.charCodeAt(i); return gunzip(d);
}
export async function json(url: string): Promise<unknown> { const r = await fetch(url); if (!r.ok) throw new Error(`${url.split('/').pop()}: HTTP ${r.status}`); return r.json(); }
