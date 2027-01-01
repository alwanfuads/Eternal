import type { Saved } from '../game/journey.ts';
import type { Meeting } from '../net/party.ts';
import type { SavedDiscovery } from '../world/discovery.ts';
import { ask, REALM } from './realm.ts';

/** what is kept for a player between visits */
export interface State { /** left out by the lobby, which knows no place */ x?: number; y?: number; z?: number; yaw?: number; hero: string; items: Record<string, number>; journey?: Saved; /** names of the places visited */ maps: string[]; discovery?: SavedDiscovery }
/** kept on the device, one set per player */
export type Own = Pick<State, 'hero' | 'items' | 'journey'>;
export interface Stats { title: string; lv: number; exp: number; gold: number; point: number }
export interface Profile { /** the hero this account is bound to, '' before the first choice */ hero?: string; stats: Stats; name: string; at: { x: number; y: number; z: number; yaw: number } | null; unlocked: string[]; equip: string[]; /** progress as the server accepted it; null before the first save */ items?: Record<string, number> | null; journey?: Saved | null; discovery?: SavedDiscovery | null }
interface Kept { token: string; name: string; /** progress the server has not confirmed yet */ unsent?: State; /** a hero chosen on this device that the server has not confirmed yet */ pick?: string }
type Reply = { error?: string; token?: string; player?: Profile };

export interface Details { uname: string; password: string; email?: string; birthday?: string }

const KEY = 'account', EVERY = 60;
const PROBLEMS: Record<string, string> = { taken: 'That username is taken.', wrong: 'Wrong username or password.', wait: 'Too many attempts. Try again in a few minutes.', bad_request: 'Please check what you filled in.' };

/** The password stays on the device. What leaves it is slow to compute, so a leaked key cannot be turned back into a password by guessing quickly. */
async function derive(uname: string, password: string) {
  const text = new TextEncoder(), secret = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode(`xian-xia:${uname.toLowerCase()}`), iterations: 600000 }, secret, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}


/** Account of the player. The game works the same without one, and without a connection. */
export class Account {
  profile?: Profile;
  onChange?: () => void;
  private kept?: Kept;
  /** servers that tell players their public address, and optionally relays for strict networks */
  ice: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  private due = EVERY;
  private sent = '';

  /** one account, one hero: undefined until the first choice. What the server knows counts more than this device. */
  get hero(): string | undefined { try { return this.kept?.pick || this.profile?.hero || localStorage.getItem(this.oath) || undefined; } catch { return; } }
  choose(hero: string) { try { localStorage.setItem(this.oath, hero); } catch { /* lasts as long as the page, or until the server has it */ } if (this.kept) this.keep({ ...this.kept, pick: hero }); }
  private get oath() { return `hero ${this.name?.toLowerCase() ?? ''}`; }
  private shared(s: State) { return { ...s, hero: this.kept?.pick ?? (this.profile && !this.profile.hero ? this.hero : undefined) }; }

  get available() { return REALM; }
  /** undefined when signed out */
  get name() { return this.kept?.name; }
  /** progress of the last visit when the server could not be reached */
  get unsent() { return this.kept?.unsent; }

  /** hero, bag and journey of the player who is logged in */
  get own(): Own | undefined { try { return (JSON.parse(localStorage.getItem(this.shelf) ?? 'null') as Own | null) ?? undefined; } catch { return; } }
  private get shelf() { return `own ${this.name?.toLowerCase()}`; }

  /** resolves when the account has been read, or could not be */
  async open() {
    try { this.kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined; } catch { /* damaged or no storage: signed out */ }
    try { if (this.available && this.kept) await this.load(); } catch (e) { console.warn('account', e); }
  }

  /** resolves to what went wrong, or to nothing */
  async enter(how: 'register' | 'login', { password, ...rest }: Details): Promise<string | undefined> {
    try {
      const r = await ask<Reply>(how, { key: await derive(rest.uname, password), ...rest });
      if (!r.token || !r.player) return PROBLEMS[r.error ?? ''] ?? 'Something went wrong. Please try again.';
      this.profile = r.player; this.keep({ token: r.token, name: r.player.name }); this.onChange?.();
    } catch { return 'The server could not be reached. Check your connection.'; }
  }

  /** see supabase/migrations, `realm_party` */
  async meet(q: object): Promise<Meeting> { return this.kept ? ask<Meeting>('party', { token: this.kept.token, ...q }) : { error: 'signed_out' }; }

  signOut() { if (this.kept && this.available) void ask('logout', { token: this.kept.token }).catch(() => undefined); this.keep(undefined); this.profile = undefined; this.onChange?.(); }

  /** call every frame while playing */
  tick(dt: number, state: () => State) { if (this.kept && (this.due -= dt) < 0) { this.due = EVERY; void this.save(state()); } }

  async save(state: State) {
    const body = JSON.stringify(state);
    if (!this.kept || body === this.sent) return;
    try { localStorage.setItem(this.shelf, JSON.stringify({ hero: state.hero, items: state.items, journey: state.journey } satisfies Own)); } catch { /* storage full or blocked */ }
    this.keep({ ...this.kept, unsent: state });
    if (!this.available) return;
    try {
      const sent = this.shared(state), r = await ask<Reply>('save', { token: this.kept.token, state: sent });
      if (r.error === 'signed_out') this.signOut();
      else if (!r.error) {
        this.sent = body;
        if (sent.hero && this.kept?.pick === sent.hero) { if (this.profile) this.profile.hero = sent.hero; this.keep({ ...this.kept, pick: undefined }); }
        if (this.kept && JSON.stringify(this.kept.unsent) === body) this.keep({ ...this.kept, unsent: undefined });
      }
    } catch { /* offline: sent with the next save or the next visit */ }
  }

  private async load() {
    const { token, unsent } = this.kept!, r = await ask<Reply>('load', { token, state: unsent && this.shared(unsent) });
    if (r.error === 'signed_out') this.signOut();
    else if (r.player) { this.profile = r.player; this.keep({ token, name: r.player.name }); this.onChange?.(); }
  }

  private keep(k?: Kept) {
    this.kept = k;
    try { if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); } catch { /* signed in until the page closes */ }
  }
}
