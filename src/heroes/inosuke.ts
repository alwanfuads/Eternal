import type { RGB } from '../fx/spells.ts';
import type { Cue, Kit, Stage } from './kit.ts';

const EMBER: RGB = [1, 0.36, 0.06], BLOOD: RGB = [1, 0.12, 0.08], STEEL: RGB = [0.5, 0.78, 1], EARTH: RGB = [0.52, 0.42, 0.3], FUR: RGB = [0.62, 0.42, 0.24];

const dust = (s: Stage, ahead: number, n: number, speed = 3) => s.burst('dust', [0, 0.1, ahead], { n, size: 0.5, life: 0.95, color: EARTH, speed, up: 0.4, spread: 0.3 });
const sparks = (s: Stage, at: readonly [number, number, number], n: number, color = EMBER) => s.burst('spark', at, { n, size: 0.032, life: 0.5, color, speed: 6, up: 0.9, gravity: -9 });

/** Bare claws of the mountain boar: embers, torn earth and brute force. */
export const inosuke: Kit = {
  id: 'inosuke', name: 'Inosuke', gender: 'male',
  color: EMBER,
  ribbons: [{ bone: 'bone_Left_Finger21', from: [0, 0, 0], to: [0, 0.16, 0] }, { bone: 'bone_Right_Finger21', from: [0, 0, 0], to: [0, 0.16, 0] }],
  combo: [
    { clip: 'hit1', next: 0.44, swing: [0.18], knock: [], push: [0.15, 0.34, 3], cues: [
      [0.18, (s) => s.mark('claws', [0, 1.15, 0.3], { size: 1.5, life: 0.42, color: EMBER, dir: -1, tilt: [18, -52] })], [0.28, (s) => sparks(s, [0.1, 0.9, 1], 14)]] },
    { clip: 'hit2', next: 0.46, swing: [0.2], knock: [], push: [0.16, 0.36, 2.6], cues: [
      [0.2, (s) => s.mark('claws', [0, 1.15, 0.3], { size: 1.6, life: 0.42, color: STEEL, tilt: [-14, -48] })], [0.3, (s) => sparks(s, [0, 1.3, 1], 14, STEEL)]] },
    { clip: 'hit3', next: 0.58, swing: [0.2, 0.44], knock: [], push: [0.2, 0.4, 6], cues: [
      [0.2, (s) => dust(s, -0.3, 8)], [0.3, (s) => { s.shake(0.2); s.mark('flash', [0, 1.15, 1.2], { size: 1.2, life: 0.35, color: EMBER }); s.mark('ring', [0, 0, 1.1], { size: 2.2, life: 0.5, color: EMBER }); }],
      [0.46, (s) => { s.mark('claws', [0, 1.2, 0.5], { size: 1.5, life: 0.4, color: EMBER, tilt: [0, 32] }); s.mark('claws', [0, 1.2, 0.5], { size: 1.5, life: 0.4, color: STEEL, dir: -1, tilt: [0, -32] }); sparks(s, [0, 1.2, 1.2], 18); }]] },
    { clip: 'hit4', next: 1.3, swing: [0.3, 0.5, 0.74], knock: [0.86, 0.9], push: [0.2, 0.84, 2.4], cues: [
      [0.2, (s) => { s.mark('ring', [0, 0, 0], { size: 1.8, life: 0.45, color: EMBER }); dust(s, 0, 10); }], [0.4, (s) => s.mark('claws', [0, 1.6, 0], { size: 1.7, life: 0.45, color: STEEL })], [0.6, (s) => s.mark('claws', [0, 1.7, 0.1], { size: 1.7, life: 0.45, color: EMBER, tilt: [0, 80] })],
      [0.86, (s) => { s.shake(0.9); s.mark('crack', [0, 0, 0.8], { size: 4.2, life: 2.6, color: EMBER }); s.mark('ring', [0, 0, 0.8], { size: 5, life: 0.8, color: BLOOD }); s.mark('flash', [0, 0.3, 0.9], { size: 2, life: 0.35, color: EMBER }); dust(s, 0.8, 22, 5); sparks(s, [0, 0.2, 0.8], 34); s.burst('petal', [0, 0.2, 0.8], { n: 14, size: 0.07, life: 1.3, color: EARTH, speed: 5, up: 1.5, gravity: -9 }); }]] },
  ],
  arts: [{ label: 'Wild Rampage', clip: 'form', swing: [0.5, 0.7, 0.9, 1.1, 1.3, 1.8, 2.1, 2.4], cues: [
    [0.3, (s) => { s.mark('ring', [0, 0, 0], { size: 2.4, life: 0.6, color: BLOOD }); dust(s, 0, 10); }],
    ...[0.5, 0.7, 0.9, 1.1].map((t, i): Cue => [t, (s) => { s.mark('claws', [0, 1.1 + (i % 2) * 0.15, 0.45], { size: 1.5 + i * 0.1, life: 0.38, color: i % 2 ? STEEL : EMBER, dir: i % 2 ? 1 : -1, tilt: [i > 1 ? -12 : 14, i % 2 ? -46 : 46] }); sparks(s, [0, 1.1, 1.1], 10, i % 2 ? STEEL : EMBER); }]),
    [1.36, (s) => { s.shake(0.3); s.mark('flash', [0, 1.1, 1.2], { size: 1.6, life: 0.35, color: EMBER }); s.mark('ring', [0, 0, 1.1], { size: 3, life: 0.6, color: EMBER }); }],
    ...[1.8, 2, 2.2, 2.4].map((t, i): Cue => [t, (s) => { s.mark('claws', [0, 1.3, 0], { size: 1.9 + i * 0.15, life: 0.45, color: i % 2 ? STEEL : EMBER, tilt: [i * 5 - 8, i * 6 - 9] }); dust(s, 0, 5, 4); }]),
    [3, (s) => { s.shake(0.8); s.mark('crack', [0, 0, 0], { size: 5, life: 2.4, color: EMBER }); s.mark('pillar', [0, 0, 0], { size: 7, life: 1, color: BLOOD }); [0, 0.15, 0.3].forEach((d) => s.mark('ring', [0, 0, 0], { size: 6.5, life: 0.9, color: d ? EMBER : BLOOD, delay: d })); dust(s, 0, 20, 6); sparks(s, [0, 0.6, 0], 36); }]] }],
  emotes: [
    { label: 'Roar', clip: 'roar', cues: [[0.72, (s) => { s.shake(0.45); s.sound.knock(0, 1); [0, 0.18, 0.36, 0.54].forEach((d) => s.mark('ring', [0, 0, 0], { size: 5, life: 0.8, color: EMBER, delay: d })); dust(s, 0, 14, 4); }]] },
    { label: 'Victory', clip: 'victory', cues: [[0.75, (s) => { s.mark('pillar', [-0.3, 0, 0], { size: 5, life: 1.2, color: EMBER }); s.burst('glow', [-0.3, 1.9, 0], { n: 24, size: 0.06, life: 1.6, color: EMBER, speed: 2.4, up: 0.8 }); }]] },
    { label: 'Taunt', clip: 'taunt', cues: [0.65, 1.05, 1.45].map((t): Cue => [t, (s) => sparks(s, [0.3, 1.3, 0.5], 6)]) },
  ],
  step(s, foot, running) {
    s.burst('dust', [foot * 0.18, 0.06, 0], { n: running ? 3 : 1, size: running ? 0.34 : 0.2, life: 0.7, color: EARTH, speed: running ? 1.2 : 0.4, up: 0.5 });
    if (running) { s.mark('crack', [foot * 0.18, 0, 0.1], { size: 0.5, life: 0.6, color: EMBER }); s.burst('spark', [foot * 0.18, 0.1, 0], { n: 3, size: 0.02, life: 0.35, color: EMBER, speed: 2.6, gravity: -8 }); }
  },
  leap(s) { s.mark('crack', [0, 0, 0], { size: 1.6, life: 0.9, color: EMBER }); dust(s, 0, 9, 2.6); s.burst('petal', [0, 0.9, 0], { n: 5, size: 0.05, life: 1.2, color: FUR, speed: 1.4, up: 0.8, gravity: -2 }); },
  land(s, force) { s.mark('crack', [0, 0, 0], { size: 1.2 + force * 2.4, life: 1 + force, color: EMBER }); s.mark('ring', [0, 0, 0], { size: 1.4 + force * 2, life: 0.5, color: EMBER }); if (force > 0.5) s.shake(force * 0.5); },
};
