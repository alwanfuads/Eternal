import type * as THREE from 'three';
import type { Character, Motion } from './character.ts';
import type { Eyes, Mouth } from './face.ts';

import type { Voice } from './voice.ts';
import type { Art, Cue, Emote, Kit, Shot, Stage } from './kit.ts';
import { Trail } from './trail.ts';

/** the body the kit is performed with: where it stands in the picture, which way it looks and how it moves. `v` and `yaw` may be changed by a move */
export interface Body { p: THREE.Vector3; v: { x: number; z: number }; yaw: number; motion: Motion; mount: boolean; /** share of the walking speed left while a move is performed */ pace: number; /** water above the feet, negative on dry land */ depth: number }

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** Plays a hero's kit: combo, spirit art, gestures, the effects on every move, and what the hero says about it. */
export class Actor {
  onStrike?: () => void;
  private trail: Trail;
  private combo = -1;
  private queued = false;
  private emote?: { e: Emote; said: boolean };
  private cues: Cue[] = [];
  private cueAt = 0;
  private clock = 0;
  private calm = 0;
  private fidget = 16;
  private air = 0;
  private fall = 0;
  private stride = 0;
  private foot = 1;
  private ripple = 0;
  private swam = false;
  private said = new Map<string, number>();
  private hour = -1;

  constructor(readonly kit: Kit, readonly c: Character, private p: Body, private stage: Stage, scene: THREE.Scene, private bySage: () => boolean, private voice?: Voice) { this.trail = new Trail(c, kit, scene); }

  /** colour of the weapon's trail; without one that of the hero */
  shine(c: readonly [number, number, number] = this.kit.color) { this.trail.tint(c); }

  shift(x: number, z: number) { this.trail.shift(x, z); }
  dispose() { this.trail.dispose(); }

  get active() { return this.c.root.parent !== null; }

  attack() {
    if (!this.ready()) return;
    if (this.combo >= 0) { this.queued = true; return; }
    this.strike(0);
  }

  /** the attack is held down */
  hold() { if (this.combo >= 0 && this.kit.combo[this.combo].again) this.queued = true; }

  art(i = 0) {
    const art = this.kit.arts[i];
    if (!art || !this.ready() || this.casting) return false;
    this.reset(); this.play(art.clip, art.cues); this.c.face?.set('soft', undefined, 6.4); art.swing.forEach((t) => this.stage.sound.swing(0.7, t));
    if (art.line) this.speak([art.line], 'soft', undefined, true);
    return true;
  }

  private get casting(): Art | undefined { return this.kit.arts.find((a) => a.clip === this.c.move); }

  /** where the camera should be while an art is performed */
  shot(): Shot | undefined {
    const shots = this.active ? this.casting?.shots : undefined, t = this.c.moveTime;
    if (!shots) return;
    const i = shots.findIndex((s) => s[0] > t); if (i < 1) return i ? undefined : shots[0];
    const [a, b] = [shots[i - 1], shots[i]], k = (t - a[0]) / (b[0] - a[0]), e = k * k * (3 - 2 * k), mix = (n: 1 | 2 | 3) => a[n] + (b[n] - a[n]) * e;
    return [t, mix(1), mix(2), mix(3)];
  }

  express(i: number) {
    const e = this.kit.emotes[i];
    if (!e || !this.ready()) return;
    if (e.loop && this.emote?.e === e) { this.reset(); this.c.stop(); return; }
    this.reset(); this.play(e.clip, e.cues, e.loop); this.emote = { e, said: false }; this.calm = 0;
  }

  /** small talk that fits where and when the hero is */
  chat(hours: number) {
    const { talk } = this.kit;
    if (!talk || !this.ready()) return;
    this.calm = 0;
    if (this.bySage()) return void this.speak([talk.sage], 'soft');
    this.speak(pick([[daytime(hours)], ...talk.chat]), pick<Eyes>(['happy', 'soft', 'tease']), 'smile');
  }

  enter(place: string) { const l = this.kit.talk?.places[place]; if (l && this.active) this.once(l, 150, l === 'volcano' ? 'pain' : 'happy', 'smile'); }
  border() { if (this.active) this.once('border', 40, 'soft'); }
  portal() { if (this.active) this.once('portal', 12, 'soft', 'smile'); }
  greet(hours: number) { if (this.active) { this.speak([daytime(hours)], 'happy', 'smile'); this.hour = Math.floor(hours); } }

  private play(clip: string, cues: Cue[], loop = false) { this.c.play(clip, loop); this.cues = cues; this.cueAt = 0; }

  /** seconds between repeats keep them from chattering */
  private once(id: string, gap: number, eyes?: Eyes, mouth?: Mouth) { if (this.clock < (this.said.get(id) ?? -1)) return; if (this.speak([id], eyes, mouth)) this.said.set(id, this.clock + gap); }

  private speak(ids: string[], eyes?: Eyes, mouth?: Mouth, interrupt = false) {
    const l = this.voice?.say(ids, interrupt);
    if (l) { this.c.face?.talk(l.len); if (eyes || mouth) this.c.face?.set(eyes, mouth, l.len + 0.7); }
    return l;
  }

  private ready() { return this.active && this.p.motion.grounded && !this.p.motion.swimming; }
  private reset() { this.combo = -1; this.queued = false; this.emote = undefined; this.cues = []; }

  private strike(i: number) {
    const s = this.kit.combo[i], { sound } = this.stage, last = i === this.kit.combo.length - 1;
    this.emote = undefined; this.combo = i; this.queued = false; this.calm = 0; this.play(s.clip, s.cues); this.onStrike?.();
    s.swing.forEach((t, k) => sound.swing(0.8 + 0.1 * i + 0.05 * k, t)); s.knock.forEach((t) => sound.knock(t, 1.2));
    if (this.kit.talk) this.speak([this.kit.talk.strike[i]], 'angry', 'shout', true);
    this.c.face?.set('angry', 'shout', last ? 1.3 : 0.7);
  }

  update(dt: number, moving: boolean, facing: number, hours: number) {
    const { c, p, kit, stage } = this, m = p.motion, move = c.move;
    this.clock += dt;
    if (!this.active) { this.reset(); if (move) c.stop(); this.trail.update(dt, false); return; }
    stage.yaw = p.yaw; stage.feet.copy(p.p);
    // anything but a strike yields to walking; everything yields to the air and the water
    if (move && (!m.grounded || m.swimming || (moving && this.combo < 0 && !p.mount))) { c.stop(); this.reset(); }
    p.pace = this.combo >= 0 ? 0.16 : 1;
    if (this.combo >= 0) {
      const s = kit.combo[this.combo], t = c.moveTime, [a, b, v] = s.push, last = this.combo === kit.combo.length - 1;
      if (t > a && t < b && !p.mount) { p.v.x = Math.sin(p.yaw) * v; p.v.z = Math.cos(p.yaw) * v; }
      if (this.queued && t > s.next) { if (!last) this.strike(this.combo + 1); else { this.queued = false; if (s.again && t < s.next + 0.2) { this.cueAt = s.again[1] + t - s.again[0]; c.seek(this.cueAt); this.calm = 0; this.onStrike?.(); } } }
      else if (!c.move) { this.reset(); if (last && kit.talk) this.speak(kit.talk.win, 'happy', 'smile'); }
    } else if (this.emote) {
      const { e, said } = this.emote;
      if (!c.move) this.emote = undefined;
      else {
        let d = facing - p.yaw; d = p.mount ? 0 : Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * (1 - Math.exp(-dt * 7));
        c.face?.set(e.eyes, e.mouth, 0.3);
        if (!said && e.lines && c.moveTime > (e.at ?? 0)) { this.emote.said = true; const l = this.voice?.say(e.lines, true); if (l) c.face?.talk(l.len); }
      }
    }
    this.perform();
    this.travel(dt);
    this.trail.update(dt, !!c.move && (this.combo >= 0 || !!this.casting || !!this.emote?.e.loop));

    if (m.landed && this.air > 1.05) { this.speak(['land'], 'pain', 'oh', true); c.face?.set('pain', 'oh', 1.4); }
    this.air = m.grounded || m.swimming ? 0 : this.air + dt;
    if (m.swimming && !this.swam) this.once('swim', 45, 'pain', 'oh');
    this.swam = m.swimming;
    const h = Math.floor(hours);
    if (h !== this.hour) { if (this.hour >= 0 && (h === 6 || h === 17 || h === 20)) this.once(daytime(hours), 60, 'soft', 'smile'); this.hour = h; }
    this.calm = moving || p.mount || c.move || m.swimming ? 0 : this.calm + dt;
    if (kit.talk && this.calm > this.fidget) { this.calm = 0; this.fidget = 18 + Math.random() * 16; if (Math.random() < 0.4) this.express(pick(kit.talk.fidgets)); else this.speak(kit.talk.idle, pick<Eyes>(['soft', 'happy']), 'smile'); }
  }

  /** run the effects the clip has passed since the last step; a loop starts over */
  private perform() {
    if (!this.c.move) return;
    const t = this.c.moveTime, from = this.cueAt;
    this.cueAt = t;
    for (const [at, run] of this.cues) if (t >= from ? at > from && at <= t : at > from || at <= t) run(this.stage);
  }

  /** footsteps, jumps, landings and strokes */
  private travel(dt: number) {
    const { p, kit, stage } = this, m = p.motion, wet = p.depth;
    if (m.jumped) { kit.leap(stage); stage.sound.swing(0.45); }
    if (m.landed && this.fall < -3) {
      const force = Math.min(1, (-this.fall - 3) / 16);
      if (wet > 0.05) splash(stage, wet, 14); else { kit.land(stage, force); stage.burst('dust', [0, 0.08, 0], { n: 5 + Math.round(force * 14), size: 0.4, life: 0.8, color: [0.62, 0.57, 0.46], speed: 1.6 + force * 3, up: 0.3 }); }
    }
    this.fall = m.grounded ? 0 : m.vy;
    if (m.swimming || (wet > 0.1 && m.speed > 0.4)) {
      if ((this.ripple -= dt * (0.6 + m.speed)) < 0) { this.ripple = 1.1; stage.mark('ripple', [0, wet + 0.03, 0.1], { size: 1.5, life: 1.6, color: [0.28, 0.36, 0.38] }); if (m.speed > 1) splash(stage, wet, 5); }
    }
    if (!m.grounded || m.swimming || m.speed < 0.6 || this.c.move) { this.stride = 0.5; return; }
    this.stride += (m.speed * dt) / (m.speed > 4.5 ? 1.55 : 0.82);
    if (this.stride < 1) return;
    this.stride -= 1; this.foot = -this.foot;
    if (wet > 0.05) splash(stage, wet, 6); else kit.step(stage, this.foot, m.speed > 4.5);
  }
}

const splash = (s: Stage, depth: number, n: number) => s.burst('drop', [0, depth, 0], { n, size: 0.035, life: 0.6, color: [0.8, 0.9, 0.95], speed: 2.4, up: 1.1, gravity: -9, spread: 0.25 });
const daytime = (h: number) => (h < 5 || h >= 19.5 ? 'night' : h < 10 ? 'morning' : h < 16.5 ? 'day' : 'evening');
