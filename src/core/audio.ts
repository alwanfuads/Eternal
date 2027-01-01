import * as THREE from 'three';

/** what there is to hear around a place in the world; distances in metres */
export interface Ears { ground(x: number, z: number): number; /** level of water or lava, -Infinity without any */ water(x: number, z: number): number; /** density of the forest, 0..1 */ wood(x: number, z: number): number; /** paved or rocky */ hard(x: number, z: number): boolean; falls: { x: number; y: number; z: number }[]; /** level of the sea */ sea: number }

/** Procedural soundscape: every voice is synthesised, levels follow position, wind and time of day. */
export class Soundscape {
  ctx?: AudioContext;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private bus: Record<'wind' | 'leaves' | 'river' | 'fall' | 'sea' | 'night', { gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode }> = {} as never;
  private falls: THREE.Vector3[] = [];
  private stride = 0;
  private bird = 3;
  private tick = 0;
  muted = false;
  /** keep playing while the page is hidden, for voices of the party */
  background = false;

  /** nearest water found so far; a few directions are probed at a time */
  private river = { d: 1e3, x: 0, z: 0 };
  private probe = 0;

  constructor(private ears: Ears) { this.falls = ears.falls.map((f) => new THREE.Vector3(f.x, f.y, f.z)); }

  private listen(p: THREE.Vector3) {
    const r = this.river; r.d = Math.min(1e3, Math.hypot(r.x - p.x, r.z - p.z) + 0.6);
    for (let i = 0; i < 5; i++) { const a = this.probe++ * 2.4, d = (this.probe * 7.3) % 46, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d; if (d < r.d && this.ears.water(x, z) > this.ears.ground(x, z)) { r.d = d; r.x = x; r.z = z; } }
    return { d: r.d, v: new THREE.Vector3(r.x, p.y, r.z) };
  }

  /** must be called from a user gesture */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    document.addEventListener('visibilitychange', () => void (document.hidden && !this.background ? this.ctx?.suspend() : this.ctx?.resume()));
    const c = (this.ctx = new AudioContext()), len = c.sampleRate * 4;
    this.master = new GainNode(c, { gain: 0 }); this.master.connect(new DynamicsCompressorNode(c)).connect(c.destination);
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, c.currentTime, 1.2);
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 2.4 + w * 0.12; }
    for (let i = 0; i < 4000; i++) { const t = i / 4000; d[i] = d[i] * t + d[len - 4000 + i] * (1 - t); }
    const voice = (type: BiquadFilterType, frequency: number, Q: number, rate: number) => {
      const s = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true, playbackRate: rate, loopEnd: 4 - 4000 / c.sampleRate }), filter = new BiquadFilterNode(c, { type, frequency, Q }), gain = new GainNode(c, { gain: 0 }), pan = new StereoPannerNode(c);
      s.connect(filter).connect(gain).connect(pan).connect(this.master); s.start(0, Math.random() * 3);
      return { gain, pan, filter };
    };
    this.bus = { wind: voice('bandpass', 260, 0.6, 0.8), leaves: voice('highpass', 2600, 0.3, 1.5), river: voice('bandpass', 900, 0.5, 1.3), fall: voice('lowpass', 1500, 0.2, 1), sea: voice('lowpass', 620, 0.3, 0.7), night: voice('bandpass', 4300, 22, 1) };
    const lfo = new OscillatorNode(c, { frequency: 15 }), depth = new GainNode(c, { gain: 0.012 }); lfo.connect(depth).connect(this.bus.night.gain.gain); lfo.start();
  }

  toggle() { this.muted = !this.muted; if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.7, this.ctx.currentTime, 0.15); return this.muted; }

  update(dt: number, p: THREE.Vector3, yaw: number, hours: number, time: number, m: { speed: number; grounded: boolean }) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    this.steps(dt, p, m);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.12;
    const near = (list: THREE.Vector3[]) => { let d = 1e9, q = list[0] ?? p; for (const v of list) { const e = v.distanceToSquared(p); if (e < d) { d = e; q = v; } } return { d: Math.sqrt(d), pan: Math.sin(Math.atan2(q.x - p.x, q.z - p.z) - yaw - Math.PI) * -Math.min(1, Math.sqrt(d) / 14) * 0.75 }; };
    const set = (k: keyof typeof this.bus, v: number, pan = 0) => { this.bus[k].gain.gain.setTargetAtTime(v, c.currentTime, 0.35); this.bus[k].pan.pan.setTargetAtTime(pan, c.currentTime, 0.2); };
    const gust = 0.5 + 0.35 * Math.sin(time * 0.42) + 0.15 * Math.sin(time * 1.05), wood = this.ears.wood(p.x, p.z), high = THREE.MathUtils.smoothstep(p.y, 420, 1400), night = 1 - THREE.MathUtils.smoothstep(hours, 5, 6.5) + THREE.MathUtils.smoothstep(hours, 18.3, 19.6);
    const f = near(this.falls), at = this.listen(p), w = near([at.v]), sea = THREE.MathUtils.clamp(1 - (this.ears.ground(p.x, p.z) + p.y - 2 * this.ears.sea) / 26, 0, 1);
    set('wind', (0.05 + 0.20 * high) * (0.35 + gust)); this.bus.wind.filter.frequency.setTargetAtTime(210 + 190 * gust, c.currentTime, 0.6);
    set('leaves', (0.02 + 0.14 * wood) * gust * gust);
    set('river', 0.30 / (1 + (w.d / 11) ** 2), w.pan); set('fall', 0.95 / (1 + (f.d / 24) ** 2), f.pan); this.bus.fall.filter.frequency.setTargetAtTime(500 + 3200 / (1 + f.d / 22), c.currentTime, 0.4);
    set('sea', sea * (0.20 + 0.20 * Math.sin(time * 0.55) ** 2)); set('night', night * 0.018 * (1 - high));
    if ((this.bird -= 0.12) < 0) { this.bird = 1.5 + Math.random() * 6; if (night < 0.2 && p.y < 1200) this.chirp(0.05 + 0.10 * wood); else if (night > 0.8 && wood > 0.3 && Math.random() < 0.25) this.tone(390, 330, 0.5, 0.05, 0.6); }
  }

  private steps(dt: number, p: THREE.Vector3, m: { speed: number; grounded: boolean }) {
    if (!m.grounded || m.speed < 0.6) { this.stride = 0.6; return; }
    this.stride += (m.speed * dt) / (m.speed > 4.5 ? 1.55 : 0.82);
    if (this.stride < 1) return;
    this.stride -= 1;
    const c = this.ctx!, wet = this.ears.water(p.x, p.z) > p.y + 0.05, hard = this.ears.hard(p.x, p.z) || p.y > this.ears.ground(p.x, p.z) + 0.2, t = c.currentTime;
    const s = new AudioBufferSourceNode(c, { buffer: this.noise, playbackRate: 0.9 + Math.random() * 0.35 }), f = new BiquadFilterNode(c, { type: 'bandpass', frequency: wet ? 1100 : hard ? 420 : 1900, Q: wet ? 0.6 : 0.8 }), g = new GainNode(c, { gain: 0 }), len = wet ? 0.28 : hard ? 0.09 : 0.14;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((hard ? 0.5 : 0.22) * (0.8 + Math.random() * 0.4), t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3, len + 0.05);
  }

  get out(): AudioNode { return this.master; }

  /** staff cutting the air */
  swing(power = 1, at = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, s = new AudioBufferSourceNode(c, { buffer: this.noise, playbackRate: 1.3 }), f = new BiquadFilterNode(c, { type: 'bandpass', frequency: 380, Q: 1.6 }), g = new GainNode(c, { gain: 0 });
    f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(1500 * power, t + 0.10); f.frequency.exponentialRampToValueAtTime(320, t + 0.28);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * power, t + 0.09); g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3, 0.34);
  }

  /** wood on the ground */
  knock(at = 0, power = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + at, o = new OscillatorNode(c, { type: 'triangle', frequency: 190 }), g = new GainNode(c, { gain: 0 });
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.14); g.gain.setValueAtTime(0.7 * power, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.25);
  }

  /** a breath of fire */
  flame(power = 1) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, len = 0.7 + 0.5 * power, s = new AudioBufferSourceNode(c, { buffer: this.noise, playbackRate: 0.6 }), f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 180, Q: 0.7 }), g = new GainNode(c, { gain: 0 });
    f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(900 + 500 * power, t + 0.14); f.frequency.exponentialRampToValueAtTime(140, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Math.min(1.1, 0.8 * power), t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 2, len + 0.05);
  }

  private tone(f0: number, f1: number, len: number, vol: number, pan: number, at = 0) {
    const c = this.ctx!, t = c.currentTime + at, o = new OscillatorNode(c, { frequency: f0 }), g = new GainNode(c, { gain: 0 });
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + len * 0.2); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g).connect(new StereoPannerNode(c, { pan })).connect(this.master); o.start(t); o.stop(t + len + 0.02);
  }

  /** something found or used */
  chime(up = true) { if (this.ctx) (up ? [659, 880, 1319] : [880, 659]).forEach((f, i) => this.tone(f, f, 0.32, 0.12, 0, i * 0.07)); }

  private chirp(vol: number) {
    const pan = Math.random() * 1.6 - 0.8, base = 2200 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 5), up = Math.random() > 0.5 ? 1.28 : 0.78;
    for (let i = 0; i < n; i++) this.tone(base * (1 + 0.06 * Math.random()), base * up, 0.07 + Math.random() * 0.06, vol * (0.6 + 0.4 * Math.random()), pan, i * (0.11 + Math.random() * 0.04));
  }
}
