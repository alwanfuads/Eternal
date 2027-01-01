/** Import this first. The world data arrives while a worker's modules are still starting; messages from that time are kept until somebody listens. */
const early: MessageEvent[] = [];
onmessage = (e) => { early.push(e); };
export function listen<T>(fn: (e: MessageEvent<T>) => void) { onmessage = fn; for (const e of early.splice(0)) fn(e); }
