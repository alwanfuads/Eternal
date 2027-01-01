import { PAGE } from './data.ts';

/** The Supabase project that keeps accounts and introduces players. Both values are public by design: the database itself only answers the realm_* functions in supabase/migrations. */
const URL_ = 'https://ltgenggqjmpzugqbrxan.supabase.co', KEY = 'sb_publishable_7Xy31FcsvOMW9X6rtO6Ahw_hnKid39-';
/** an artifact page may not reach other hosts */
export const REALM = !PAGE;

export async function ask<T>(what: 'register' | 'login' | 'logout' | 'save' | 'load' | 'party', args: object): Promise<T> {
  const body = JSON.stringify(args), r = await fetch(`${URL_}/rest/v1/rpc/realm_${what}`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body, keepalive: body.length < 60000, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`realm_${what}: HTTP ${r.status}`);
  return (await r.json()) as T;
}
