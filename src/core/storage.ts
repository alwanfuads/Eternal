/** localStorage that is allowed to be missing or full */
export function load<T>(key: string): T | undefined { try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : undefined; } catch { return undefined; } }
export function save(key: string, value: unknown): boolean { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
