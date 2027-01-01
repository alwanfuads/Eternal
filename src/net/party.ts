import type { Soundscape } from '../core/audio.ts';

/** metres a voice carries when it is not sent to everybody */
export const NEAR = 50;
/** nobody hears you, only players close by do, or everybody does */
export type Mode = 'off' | 'near' | 'party';
export interface Pose { x: number; y: number; z: number; yaw: number; speed: number; vy: number; grounded: boolean; swimming: boolean; hero: string; move: string; moveTime: number; /** '' without one */ ride: string; pet: string }
export interface Meeting { error?: string; code?: string; members?: { tab: string; name: string }[]; mail?: { from: string; data: string }[] }
interface Host {
  ask(q: object): Promise<Meeting>;
  ice(): RTCIceServer[];
  pose(): Pose;
  /** yaw of the orbit camera */
  facing(): number;
  sound: Soundscape;
}
interface Note { turn: string; type: 'offer' | 'answer'; sdp: string }
interface Postcard { type: 'pose'; pose: string }

const PROBLEMS: Record<string, string> = { signed_out: 'Your session has ended. Sign in again.', moved: 'You are playing on another device.' };
/** open to everybody who is online; the next one is used when all seats are taken (see realm_party in supabase/migrations) */
const WORLDS = [...'ABCDEFGHJKLM'].map((c) => `WORLD${c}`);
/** ms without a direct connection until positions go through the account server instead, and the pause between two of them */
const PATIENCE = 14000, RELAY = 2000, LETTERS = 6;
const TICK = 100, REDIAL = 20000, MODES: Mode[] = ['off', 'near', 'party'];
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const near = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** full volume up to 5 m, silent at 50 m */
export const loudness = (metres: number) => Math.max(0, Math.min(1, (NEAR - metres) / (NEAR - 5))) ** 1.6;

/** What another player sends is only trusted as far as it can be drawn. */
export function readPose(data: unknown): { pose: Pose; mode: Mode } | undefined {
  try {
    const v = JSON.parse(String(data).slice(0, 400)) as unknown[], n = v.slice(0, 7) as number[], [x, y, z, yaw, speed, vy, moveTime] = n;
    if (n.length < 7 || !n.every((k) => Number.isFinite(k) && Math.abs(k) < 1e4)) return;
    return { pose: { x, y, z, yaw, speed: Math.min(90, Math.abs(speed)), vy, moveTime, grounded: v[7] === 1, swimming: v[8] === 1, hero: String(v[9]), move: String(v[10]), ride: String(v[12] ?? ''), pet: String(v[13] ?? '') }, mode: MODES[Number(v[11])] ?? 'off' };
  } catch { return; }
}
export const writePose = (p: Pose, mode: Mode) => JSON.stringify([...[p.x, p.y, p.z, p.yaw, p.speed, p.vy, p.moveTime].map((n) => Math.round(n * 100) / 100), +p.grounded, +p.swimming, p.hero, p.move, MODES.indexOf(mode), p.ride, p.pet]);

/** Another player and the direct connection to them. */
export class Mate {
  readonly tab: string;
  readonly name: string;
  pose?: Pose;
  mode: Mode = 'off';
  connected = false;
  /** no direct connection: seen with a delay, not heard */
  relayed = false;
  /** when the last connection details went out; a postcard must not replace them before they are read */
  wrote = -1e9;
  speaking = false;
  muted = false;
  pc?: RTCPeerConnection;
  channel?: RTCDataChannel;
  sender?: RTCRtpSender;
  sending = false;
  turn = '';
  since = 0;
  readonly started = performance.now();
  ears?: { source: MediaStreamAudioSourceNode; gain: GainNode; pan: StereoPannerNode; meter: AnalyserNode; pump: HTMLAudioElement };
  get here() { return this.connected || this.relayed; }
  constructor(tab: string, name: string) { this.tab = tab; this.name = name; }

  hangUp() {
    this.pc?.close(); this.ears?.source.disconnect(); this.ears?.pan.disconnect(); if (this.ears) this.ears.pump.srcObject = null;
    this.pc = this.channel = this.sender = this.ears = undefined; this.connected = this.sending = this.speaking = false; this.mode = 'off';
  }
}

/**
 * Players who see and hear each other: everybody online who fits into the same world. The account server only introduces them;
 * positions and voices then travel directly between the players (WebRTC).
 */
export class Party {
  code = '';
  /** the player is on another device; meeting again there is up to them */
  moved = false;
  mode: Mode = 'off';
  mates: Mate[] = [];
  onChange?: () => void;
  onNotice?: (text: string) => void;
  private host: Host;
  private tab = id();
  private mic?: MediaStreamTrack;
  private outbox: Record<string, string> = {};
  private wake?: () => void;
  private timer?: ReturnType<typeof setInterval>;

  constructor(host: Host) { this.host = host; addEventListener('pagehide', () => this.leave()); }

  /** the first world with a free seat; false when there is none or no connection */
  async join() {
    const tab = this.begin();
    try {
      for (const code of WORLDS) {
        let r = await this.host.ask({ tab, code, again: true });
        if (r.error === 'moved') r = await this.host.ask({ tab, code }); // the seat of an earlier visit
        if (tab !== this.tab) return false;
        if (r.code) { this.settle(r, tab); return true; }
        if (r.error !== 'full') return false;
      }
    } catch { /* tried again later */ }
    return false;
  }

  private begin() { if (this.code) this.leave(); this.moved = false; return (this.tab = id()); }

  private settle(r: Meeting, tab: string) {
    if (tab !== this.tab || !r.code) return;
    this.code = r.code; this.host.sound.background = true; this.host.sound.start();
    this.timer = setInterval(() => this.tick(), TICK);
    this.meet(r); void this.keepMeeting(this.tab);
  }

  leave() {
    if (!this.code) return;
    void this.host.ask({ tab: this.tab, code: this.code, leave: true }).catch(() => undefined);
    this.end();
  }

  /** resolves to what went wrong, or to nothing */
  async speak(mode: Mode): Promise<string | undefined> {
    const { tab } = this;
    if (mode !== 'off' && !this.mic) {
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch { return 'The microphone is blocked. Allow it in the settings of your browser or phone.'; }
      if (!this.code || tab !== this.tab || this.mic) { stream.getTracks().forEach((t) => t.stop()); if (!this.mic) return; }
      else { [this.mic] = stream.getAudioTracks(); this.mic.onended = () => void this.speak('off'); }
    }
    if (mode === 'off') { this.mic?.stop(); this.mic = undefined; }
    this.mode = mode; this.route(); this.onChange?.();
  }

  private end() {
    clearInterval(this.timer); this.mic?.stop(); this.mic = undefined; this.mode = 'off'; this.host.sound.background = false;
    this.mates.forEach((m) => m.hangUp()); this.mates = []; this.code = ''; this.outbox = {}; this.wake?.(); this.onChange?.();
  }

  /** ask often while somebody is still being connected, rarely afterwards */
  private async keepMeeting(tab: string) {
    let failures = 0;
    while (this.code && this.tab === tab) {
      const now = performance.now(), busy = Object.keys(this.outbox).length > 0 || this.mates.some((m) => !m.connected && (m.relayed || now - m.since < 60000));
      if (!Object.keys(this.outbox).length) await new Promise<void>((r) => { const t = setTimeout(r, failures ? 5000 : busy ? RELAY : 6000); this.wake = () => { clearTimeout(t); r(); }; });
      if (!this.code || this.tab !== tab) return;
      this.postcards();
      const all = Object.entries(this.outbox), mail = Object.fromEntries(all.slice(0, LETTERS)); this.outbox = Object.fromEntries(all.slice(LETTERS));
      try {
        const r = await this.host.ask({ tab, code: this.code, again: true, mail });
        if (!this.code || this.tab !== tab) return;
        failures = 0;
        if (r.error && ['full', 'no_party', 'signed_out', 'moved'].includes(r.error)) { this.moved = r.error === 'moved'; this.end(); if (r.error in PROBLEMS) this.onNotice?.(PROBLEMS[r.error]); return; }
        this.meet(r);
      } catch { failures++; this.outbox = { ...mail, ...this.outbox }; await new Promise((r) => setTimeout(r, 3000)); }
    }
  }

  /** whoever cannot be reached directly at least sees where everybody is */
  private postcards() {
    const now = performance.now();
    for (const m of this.mates) if (!m.connected && now - m.started > PATIENCE && now - m.wrote > 3 * RELAY && !this.outbox[m.tab]) this.outbox[m.tab] = JSON.stringify({ type: 'pose', pose: writePose(this.host.pose(), 'off') } satisfies Postcard);
  }

  /** members stand in the order they came; whoever came later calls the ones before */
  private meet({ members, mail = [] }: Meeting) {
    if (!members) return;
    const now = performance.now(), mine = members.findIndex((m) => m.tab === this.tab), had = this.mates;
    this.mates = members.filter((m) => m.tab !== this.tab).map((m) => had.find((o) => o.tab === m.tab) ?? Object.assign(new Mate(m.tab, m.name), { since: now }));
    for (const m of had) if (!this.mates.includes(m)) { if (m.connected) this.mates.push(m); else { m.hangUp(); this.onNotice?.(`${m.name} left`); } }
    for (const m of this.mates) if (!had.includes(m) && members.findIndex((o) => o.tab === m.tab) > mine) this.onNotice?.(`${m.name} joined`);
    for (const { from, data } of mail) { const m = this.mates.find((o) => o.tab === from); if (m) void this.read(m, data).catch((e) => console.warn('party', e)); }
    members.slice(0, mine).forEach(({ tab }) => { const m = this.mates.find((o) => o.tab === tab)!; if (!m.connected && (!m.pc || now - m.since > REDIAL)) void this.call(m).catch((e) => console.warn('party', e)); });
    this.onChange?.();
  }

  private open(m: Mate, turn: string) {
    m.hangUp(); m.turn = turn; m.since = performance.now();
    const pc = (m.pc = new RTCPeerConnection({ iceServers: this.host.ice() }));
    pc.onconnectionstatechange = () => { if (m.pc !== pc) return; if (pc.connectionState === 'failed') { m.hangUp(); this.wake?.(); } this.onChange?.(); };
    pc.ontrack = (e) => { if (m.pc === pc) this.listen(m, e.track); };
    return pc;
  }

  private wire(m: Mate, c: RTCDataChannel) {
    m.channel = c;
    c.onopen = () => { if (m.channel === c) { m.connected = true; m.relayed = false; this.onChange?.(); } };
    c.onclose = () => { if (m.channel === c) { m.hangUp(); this.wake?.(); this.onChange?.(); } };
    c.onmessage = (e) => { const r = readPose(e.data); if (r && m.channel === c) { const changed = r.mode !== m.mode; m.pose = r.pose; m.mode = r.mode; if (changed) this.onChange?.(); } };
  }

  private async call(m: Mate) {
    const pc = this.open(m, id());
    this.wire(m, pc.createDataChannel('pose', { ordered: false, maxRetransmits: 0 }));
    m.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    await this.reply(m, pc);
  }

  private async read(m: Mate, data: string) {
    const n = JSON.parse(data) as Note | Postcard;
    if (n.type === 'pose') { const r = readPose(n.pose); if (r && !m.connected) { m.pose = r.pose; m.relayed = true; this.onChange?.(); } return; }
    if (n.type === 'answer') { if (n.turn === m.turn && m.pc?.signalingState === 'have-local-offer') await m.pc.setRemoteDescription({ type: 'answer', sdp: n.sdp }); return; }
    const pc = this.open(m, n.turn);
    pc.ondatachannel = (e) => this.wire(m, e.channel);
    await pc.setRemoteDescription({ type: 'offer', sdp: n.sdp });
    const [voice] = pc.getTransceivers();
    if (voice) { voice.direction = 'sendrecv'; m.sender = voice.sender; }
    await this.reply(m, pc);
  }

  /** one letter with every address in it, because the server is asked only now and then */
  private async reply(m: Mate, pc: RTCPeerConnection) {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== 'complete') await new Promise<void>((r) => { setTimeout(r, 2500); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') r(); }; });
    if (m.pc !== pc || !pc.localDescription) return;
    const { type, sdp } = pc.localDescription;
    m.wrote = performance.now(); this.outbox[m.tab] = JSON.stringify({ turn: m.turn, type, sdp }); this.wake?.();
  }

  private listen(m: Mate, track: MediaStreamTrack) {
    const { ctx, out } = this.host.sound;
    if (!ctx) return;
    const stream = new MediaStream([track]), pump = new Audio(); // Chrome only delivers a remote stream that an element plays
    pump.muted = true; pump.srcObject = stream; void pump.play().catch(() => undefined);
    const source = new MediaStreamAudioSourceNode(ctx, { mediaStream: stream }), gain = new GainNode(ctx, { gain: 0 }), pan = new StereoPannerNode(ctx), meter = new AnalyserNode(ctx, { fftSize: 512 });
    source.connect(meter).connect(gain).connect(pan).connect(out);
    m.ears = { source, gain, pan, meter, pump };
  }

  private tick() {
    const me = this.host.pose(), text = writePose(me, this.mode), yaw = this.host.facing(), { ctx } = this.host.sound;
    for (const m of this.mates) {
      if (m.channel?.readyState === 'open') m.channel.send(text);
      if (!m.ears || !ctx) continue;
      const { gain, pan, meter } = m.ears, far = m.pose ? near(me, m.pose) : Infinity, close = m.mode === 'near', level = m.muted || m.mode === 'off' ? 0 : close ? loudness(far) : 1;
      gain.gain.setTargetAtTime(level * 1.4, ctx.currentTime, 0.08);
      pan.pan.setTargetAtTime(close && m.pose && far > 1 ? (0.7 * ((m.pose.x - me.x) * Math.cos(yaw) - (m.pose.z - me.z) * Math.sin(yaw))) / far : 0, ctx.currentTime, 0.08);
      meter.getFloatTimeDomainData(wave);
      m.speaking = level > 0 && Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length) > 0.012;
    }
    this.route();
  }

  /** the voice is only sent to those who should hear it, so nobody further away can listen in */
  private route() {
    const me = this.host.pose();
    for (const m of this.mates) {
      const want = !!this.mic && m.connected && (this.mode === 'party' || (this.mode === 'near' && !!m.pose && near(me, m.pose) < NEAR));
      if (want === m.sending || !m.sender) continue;
      m.sending = want; void m.sender.replaceTrack(want ? this.mic! : null).catch(() => { m.sending = false; });
    }
  }
}
const wave = new Float32Array(512);
