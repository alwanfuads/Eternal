import type { Account } from '../core/account.ts';
import { NEAR, type Mate, type Mode, type Party, type Pose } from '../net/party.ts';
import { CLOSE } from './controls.ts';
import { G, glyph } from './icons.ts';

const OFF = `${G.mic}M4 4l16 16`;
const VOICE: [Mode, string][] = [['off', 'Off'], ['near', `Nearby, ${NEAR} m`], ['party', 'Everybody']];

/** The button for the players online, the microphone button, the panel behind them and the names above the other players. */
export class PartyPanel {
  open = false;
  onToggle?: (open: boolean) => void;
  /** take me to another player */
  onGo?: (m: Mate) => void;
  /** whether to meet everybody online */
  meets = localStorage.getItem('meet') !== 'off';
  private next = 0;
  private button = document.createElement('button');
  private voice = document.createElement('button');
  private panel = document.createElement('div');
  private last: Mode = 'near';
  private busy = false;

  constructor(private party: Party, private account: Account, private where: () => { x: number; y: number; z: number }) {
    const { button: b, voice: v, panel: p } = this, orb = 'orb relative size-12 place-items-center rounded-full small:size-10';
    b.id = 'party-open'; b.className = `${orb} grid`; b.title = 'Players online (L)'; b.setAttribute('aria-label', 'Players online'); b.onclick = () => this.toggle();
    b.innerHTML = `${glyph(G.people)}<i class="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-celadon text-xs font-bold text-jade not-italic empty:hidden"></i>`;
    v.id = 'voice'; v.className = `${orb} grid [&.on]:bg-celadon [&.on]:text-jade`; v.title = 'Microphone (V)'; v.onclick = () => void this.toggleVoice();
    p.id = 'party'; p.className = 'veil z-30 hidden place-items-center [&.open]:grid'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Players online');
    p.innerHTML = `<section class="sheet flex max-h-[96dvh] w-[min(30rem,94vw)] flex-col gap-4 overflow-auto p-5 short:w-[min(44rem,94vw)] short:gap-3 short:px-5 short:py-3">
      <header class="flex items-center justify-between gap-4"><h2 class="text-2xl">Players online</h2>${CLOSE}</header>
      <div class="guest grid gap-3"><p>Log in to meet everybody who is online.</p><div class="flex gap-3"><button class="enter btn-main grow">Log in</button><button class="new btn grow">Register</button></div></div>
      <div class="alone order-1 grid gap-3"><label class="flex min-h-10 items-center gap-3"><input type="checkbox" class="meets size-5 accent-[#4a9ccc]" />Meet everybody who is online</label>
</div>
      <div class="together grid gap-4 short:grid-cols-2 short:gap-x-8">
        <div class="grid content-start gap-4 short:gap-2">
        <ul class="grid gap-2 short:gap-1"></ul></div>
        <div class="grid content-start gap-4"><fieldset><legend class="mb-1.5 text-sm text-mist/80">Who hears your microphone</legend><div class="chip flex rounded-md p-1">${VOICE.map(([m, label]) => `<label class="contents"><input type="radio" name="voice" value="${m}" class="peer sr-only" /><span class="grid min-h-10 grow place-items-center rounded-md px-2 text-center text-sm font-medium text-mist/80 peer-checked:bg-celadon peer-checked:text-jade peer-focus-visible:outline-2 peer-focus-visible:outline-celadon">${label}</span></label>`).join('')}</div></fieldset></div></div>
      <p role="alert" class="order-2 rounded-md bg-cinnabar/25 px-3 py-2 text-sm empty:hidden"></p>
      <p class="hint order-3 text-sm text-mist/70">Players connect to each other directly and can see each other’s IP address. Turn off “Meet everybody” to play alone.</p></section>`;
    const $ = <T extends HTMLElement>(s: string) => p.querySelector<T>(s)!, main = (s: string) => () => document.querySelector<HTMLElement>(s)!.click();
    p.onclick = (e) => { if (e.target === p) this.toggle(false); };
    $('.close').onclick = () => this.toggle(false); $('.enter').onclick = main('#login'); $('.new').onclick = main('#register');
    $<HTMLInputElement>('.meets').onchange = (e) => { this.meets = (e.target as HTMLInputElement).checked; try { localStorage.setItem('meet', this.meets ? 'on' : 'off'); } catch { /* lasts until the page closes */ } if (this.meets) { party.moved = false; this.next = 0; } else party.leave(); this.draw(); };
    p.querySelectorAll<HTMLInputElement>('[name=voice]').forEach((r) => { r.onchange = () => void this.speak(r.value as Mode); });
    addEventListener('keydown', (e) => { if (this.open && e.code === 'Escape' && !document.querySelector('dialog[open]')) { e.stopImmediatePropagation(); this.toggle(false); } }, true);
    document.querySelector('#home')!.before(b); document.querySelector('#side')!.append(v); document.body.append(p); // names stay below the rest of the interface
    party.onChange = () => this.draw();
    this.draw();
  }

  toggle(open = !this.open) {
    if (open === this.open || (open && !this.account.available)) return;
    this.open = open; this.panel.classList.toggle('open', open); this.problem(''); this.draw(); this.onToggle?.(open);
  }

  /** the microphone button: off, or back to who heard you last */
  async toggleVoice() { if (this.party.code) await this.speak(this.party.mode === 'off' ? this.last : 'off'); }

  private async speak(mode: Mode) {
    const problem = await this.party.speak(mode);
    if (mode !== 'off') this.last = mode;
    if (problem && !this.open) this.toggle(true);
    this.problem(problem ?? ''); this.draw();
  }

  /** call while playing: finds the others, and again after a lost connection */
  seek() {
    const { party, account } = this, now = performance.now();
    if (!this.meets || party.code || party.moved || this.busy || !account.available || account.name === undefined || now < this.next) return;
    this.next = now + 15000; this.busy = true;
    void party.join().finally(() => { this.busy = false; this.draw(); });
  }

  private problem(text: string) { this.panel.querySelector('[role=alert]')!.textContent = text; }

  draw() {
    const { party, account, panel } = this, inside = account.name !== undefined, on = party.code !== '', $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
    this.button.hidden = !account.available; this.button.querySelector('i')!.textContent = on ? String(party.mates.length + 1) : '';
    this.voice.hidden = !on; this.voice.classList.toggle('on', party.mode !== 'off'); this.voice.innerHTML = glyph(party.mode === 'off' ? OFF : G.mic); this.voice.setAttribute('aria-label', party.mode === 'off' ? 'Turn microphone on' : 'Turn microphone off');
    $('.guest').hidden = inside; $('.alone').hidden = !inside; $<HTMLInputElement>('.meets').checked = this.meets; $('.together').hidden = !on; $('.hint').hidden = !inside;
    if (!on || !this.open) return;
    panel.querySelectorAll<HTMLInputElement>('[name=voice]').forEach((r) => { r.checked = r.value === party.mode; });
    $('ul').replaceChildren(row(`${account.name} (you)`, ''), ...party.mates.map((m) => {
      const b = document.createElement('button');
      b.className = 'btn min-h-9 px-3 text-sm'; b.textContent = m.muted ? 'Unmute' : 'Mute'; b.setAttribute('aria-label', `${b.textContent} ${m.name}`); b.onclick = () => { m.muted = !m.muted; this.draw(); };
      const go = document.createElement('button'); go.className = 'go btn min-h-9 px-3 text-sm'; go.textContent = 'Go to'; go.setAttribute('aria-label', `Go to ${m.name}`); go.onclick = () => { this.toggle(false); this.onGo?.(m); };
      return row(m.name, this.state(m), ...(m.here && m.pose ? [go] : []), ...(m.connected ? [b] : []));
    }));
  }

  private state(m: Mate) {
    if (m.relayed && m.pose) return `${this.away(m.pose)}, slow connection`;
    if (!m.connected) return performance.now() - m.started > 60000 ? 'Could not connect, still trying' : 'Connecting…';
    return m.pose ? this.away(m.pose) : 'Connected';
  }
  private away({ x, y, z }: Pose) { return `${Math.round(Math.hypot(this.where().x - x, this.where().y - y, this.where().z - z))} m away`; }

  /** distances in the open panel */
  update() { if (this.open) this.party.mates.forEach((m, i) => { const s = this.panel.querySelectorAll('li > span')[i + 1], text = this.state(m); if (s && s.textContent !== text) s.textContent = text; }); }
}

function row(name: string, state: string, ...actions: HTMLElement[]) {
  const li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span');
  li.className = 'flex min-h-9 items-center gap-3'; a.className = 'font-semibold'; a.textContent = name; s.className = 'grow text-sm text-mist/80'; s.textContent = state;
  li.append(a, s, ...actions);
  return li;
}
