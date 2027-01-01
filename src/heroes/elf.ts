import type { RGB } from '../fx/spells.ts';
import type { Cue, Kit, Stage } from './kit.ts';

const JADE: RGB = [0.16, 1, 0.62], MOON: RGB = [0.62, 1, 0.9], GOLD: RGB = [1, 0.74, 0.28], PINK: RGB = [1, 0.5, 0.66], RED: RGB = [1, 0.1, 0.16], PETAL: RGB = [1, 0.66, 0.76], LEAF: RGB = [0.5, 0.82, 0.38];

const petals = (n: number, color = PETAL, up = 1.2) => (s: Stage) => s.burst('petal', [0, 1, 0], { n, size: 0.075, life: 2.6, color, speed: 2.2, up, spread: 0.6, gravity: -0.5, drag: 1.6 });
const thrust: Cue[] = [0, 1, 2].map((i) => [0.30 + i * 0.05, (s) => s.mark('ring', [0, 0, 1.4 + i * 0.9], { size: 0.9 + i * 0.3, life: 0.45, color: i ? MOON : JADE })]);

/** Staff of the Qingyun sect: jade light, blossoms and the array of eight trigrams. */
export const elf: Kit = {
  id: 'elf', name: 'Elf', gender: 'female',
  color: JADE,
  ribbons: [{ bone: 'bone_Staff', from: [0, 0.06, 0], to: [0, 0.4, 0] }, { bone: 'bone_Staff', from: [0, -1.01, 0], to: [0, -1.35, 0] }],
  combo: [
    { clip: 'hit1', next: 0.52, swing: [0.24], knock: [], push: [0.2, 0.38, 2.2], cues: [
      [0.24, (s) => s.mark('slash', [0, 1.15, 0.35], { size: 1.7, life: 0.42, color: JADE, tilt: [0, 88] })],
      [0.34, (s) => { s.mark('ring', [0, 0, 1.5], { size: 1.7, life: 0.5, color: JADE }); s.burst('spark', [0, 0.7, 1.5], { n: 14, size: 0.03, life: 0.45, color: JADE, speed: 4.5, gravity: -7 }); }]] },
    { clip: 'hit2', next: 0.62, swing: [0.24], knock: [], push: [0.22, 0.42, 1.2], cues: [
      [0.26, (s) => s.mark('slash', [0, 1.05, 0.15], { size: 2.1, life: 0.5, color: MOON, tilt: [4, 6] })],
      [0.38, petals(12)]] },
    { clip: 'hit3', next: 0.54, swing: [0.22], knock: [], push: [0.2, 0.36, 3.2], cues: [...thrust,
      [0.28, (s) => { s.mark('flash', [0, 1.15, 1.7], { size: 1, life: 0.32, color: JADE }); s.burst('spark', [0, 1.15, 1.6], { n: 18, size: 0.028, life: 0.4, color: MOON, speed: 2.4, push: [0, 0.3, 7], drag: 3 }); }]] },
    { clip: 'hit4', next: 1.3, swing: [0.3, 0.5, 0.68, 0.94], knock: [1.05], push: [0.3, 0.9, 1.1], cues: [
      [0.18, (s) => s.mark('array', [0, 0, 0], { size: 3.1, life: 2.1, color: JADE, dir: 0.7 })],
      [0.34, (s) => s.mark('slash', [0, 1.95, 0], { size: 1.6, life: 0.45, color: MOON })],
      [0.6, (s) => s.mark('slash', [0, 1.95, 0], { size: 1.8, life: 0.45, color: JADE, tilt: [0, 8] })],
      [1.05, (s) => { s.shake(0.5); s.mark('ring', [0, 0, 1.2], { size: 5, life: 0.9, color: JADE }); s.mark('ring', [0, 0, 1.2], { size: 3, life: 0.7, color: GOLD, delay: 0.1 }); s.mark('pillar', [0, 0, 1.4], { size: 6, life: 0.8, color: JADE }); s.burst('dust', [0, 0.1, 1.2], { n: 14, size: 0.5, life: 1, color: [0.6, 0.56, 0.46], speed: 3.5, up: 0.3 }); s.burst('glow', [0, 0.3, 1.2], { n: 26, size: 0.07, life: 1.6, color: JADE, speed: 3.6, up: 1.4, gravity: 0.8 }); }],
      [1.1, petals(26, PETAL, 2)]] },
  ],
  arts: [{ label: 'Spirit Art', clip: 'form', swing: [0.6, 0.9, 1.2, 1.5, 1.9, 2.4, 3.5, 4.8, 5.1], cues: [
    [0.15, (s) => s.mark('array', [0, 0, 0], { size: 4.2, life: 7, color: JADE, dir: 0.45 })],
    ...[0.65, 0.95, 1.25, 1.55].map((t, i): Cue => [t, (s) => s.mark('slash', [0, 1.2, 0.35], { size: 1.35, life: 0.45, color: i % 2 ? MOON : JADE, dir: i % 2 ? -1 : 1, tilt: [0, i % 2 ? -70 : 70] })]),
    [2, (s) => { s.mark('slash', [0, 1.6, 0], { size: 2, life: 0.7, color: MOON }); petals(24)(s); }],
    [2.7, (s) => { s.mark('pillar', [0, 0, 0], { size: 5, life: 1.2, color: MOON }); s.burst('glow', [0, 0.4, 0], { n: 30, size: 0.06, life: 2, color: JADE, speed: 1.4, up: 2, gravity: 0.7, spread: 1.4 }); }],
    [3.7, (s) => { s.shake(0.25); s.mark('slash', [0, 0.25, 0], { size: 2.7, life: 0.6, color: JADE }); s.mark('ring', [0, 0, 0], { size: 4, life: 0.8, color: JADE }); s.burst('dust', [0, 0.1, 0], { n: 12, size: 0.45, life: 0.9, color: [0.6, 0.56, 0.46], speed: 3, up: 0.25, spread: 0.8 }); }],
    [4.8, (s) => s.mark('slash', [0, 1.9, 0], { size: 1.9, life: 0.5, color: GOLD })],
    [5.15, (s) => s.mark('slash', [0, 1.9, 0], { size: 2.2, life: 0.5, color: JADE })],
    [5.45, (s) => { s.shake(0.4); s.mark('ring', [0, 0, 0], { size: 7, life: 1.2, color: GOLD }); s.mark('pillar', [0, 0, 0], { size: 9, life: 1.1, color: JADE }); petals(40, PETAL, 2.4)(s); }]] }],
  emotes: [
    { label: 'Dance', clip: 'dance', loop: true, eyes: 'soft', mouth: 'smile', lines: ['dance1', 'dance2', 'dance3'], at: 0.5, cues: [
      [0.1, (s) => s.mark('bloom', [0, 0, 0], { size: 2.4, life: 2.4, color: PINK })], ...[0.7, 1.5, 2.3, 3.1, 3.9].map((t): Cue => [t, petals(9, PETAL, 1.6)]), [2.5, (s) => s.mark('bloom', [0, 0, 0], { size: 2.6, life: 2.3, color: MOON })]] },
    { label: 'Hair Flip', clip: 'hair', eyes: 'tease', mouth: 'smirk', lines: ['hair1', 'hair2', 'hair3'], at: 0.95, cues: [[1, (s) => s.burst('glow', [-0.1, 1.5, -0.25], { n: 22, size: 0.035, life: 1.3, color: GOLD, speed: 1.6, up: 0.6, spread: 0.2 })]] },
    { label: 'Angry', clip: 'angry', eyes: 'angry', mouth: 'shout', lines: ['angry1', 'angry2', 'angry3', 'angry4'], at: 0.42, cues: [[0.42, (s) => { s.shake(0.35); s.sound.knock(0, 0.8); s.mark('crack', [-0.2, 0, 0.3], { size: 1.9, life: 1.8, color: RED }); s.burst('spark', [0, 1.75, 0], { n: 14, size: 0.03, life: 0.6, color: [1, 0.35, 0.1], speed: 2.4, up: 1.2 }); }]] },
    { label: 'Shy', clip: 'shy', eyes: 'shy', mouth: 'pout', lines: ['shy1', 'shy2', 'shy3', 'shy4'], at: 0.5, cues: [0.5, 1.3, 2.1].map((t): Cue => [t, petals(6, PINK, 0.6)]) },
    { label: 'Charm', clip: 'tease', eyes: 'tease', mouth: 'smirk', lines: ['tease1', 'tease2', 'tease3', 'tease4'], at: 0.4, cues: [0.6, 1.9].map((t): Cue => [t, (s) => s.burst('glow', [0.1, 1.5, 0.3], { n: 10, size: 0.05, life: 1.6, color: PINK, speed: 0.7, up: 1.2, spread: 0.3 })]) },
    { label: 'Yandere', clip: 'yandere', eyes: 'yandere', mouth: 'grin', lines: ['yan1', 'yan2', 'yan3', 'yan4'], at: 1.2, cues: [[0.7, (s) => s.mark('array', [0, 0, 0], { size: 2.2, life: 3, color: RED, dir: -0.4 })], ...[0.9, 1.6, 2.3].map((t): Cue => [t, (s) => s.burst('glow', [0, 0.3, 0], { n: 12, size: 0.06, life: 1.5, color: RED, speed: 0.6, up: 1.6, gravity: 0.8, spread: 0.8 })])] },
  ],
  step(s, foot, running) {
    s.mark('bloom', [foot * 0.11, 0, 0.1], { size: running ? 0.42 : 0.3, life: running ? 0.7 : 0.9, color: JADE });
    if (running) s.burst('petal', [foot * 0.15, 0.25, -0.1], { n: 2, size: 0.05, life: 1.3, color: LEAF, speed: 0.9, up: 1.2, gravity: -0.6 });
  },
  leap(s) { s.mark('ring', [0, 0, 0], { size: 1.7, life: 0.5, color: JADE }); s.burst('petal', [0, 0.2, 0], { n: 10, size: 0.06, life: 1.6, color: LEAF, speed: 2, up: 1.2, gravity: -0.8 }); s.burst('glow', [0, 0.1, 0], { n: 8, size: 0.05, life: 0.9, color: JADE, speed: 1.4, up: 1.4 }); },
  land(s, force) { s.mark('ring', [0, 0, 0], { size: 1.4 + force * 2.4, life: 0.6, color: MOON }); if (force > 0.6) s.mark('array', [0, 0, 0], { size: 2.4, life: 1.1, color: JADE, dir: 1.2 }); },
  talk: {
    strike: ['hit1', 'hit2', 'hit3', 'hit4'], win: ['win1', 'win2', 'win3'], idle: ['idle1', 'idle2', 'idle3'], chat: [['idle1', 'idle2', 'idle3'], ['hair1', 'shy3', 'tease3'], ['day', 'win3']],
    places: { 'East Bay Harbor': 'sea', 'Fire Mountain': 'volcano', 'Jade Village': 'village', Aldermoor: 'village', 'Qingyun Peak': 'peak' }, sage: 'emperor', fidgets: [1, 3, 4],
  },
};
