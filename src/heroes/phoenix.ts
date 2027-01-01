import type { RGB } from '../fx/spells.ts';
import type { Cue, Kit, Stage } from './kit.ts';

const FLAME: RGB = [1, 0.34, 0.05], GOLD: RGB = [1, 0.7, 0.2], CRIMSON: RGB = [1, 0.1, 0.06], SUN: RGB = [1, 0.86, 0.5], ASH: RGB = [0.34, 0.26, 0.22];
type At = readonly [number, number, number];

const fire = (s: Stage, at: At, n: number, spread = 0.2, up = 1.4) => { s.burst('glow', at, { n, size: 0.12, life: 0.9, color: FLAME, speed: 0.9, up, gravity: 1.8, spread }); s.burst('glow', at, { n: Math.ceil(n / 2), size: 0.06, life: 1.2, color: GOLD, speed: 1.4, up, gravity: 1.4, spread }); };
const sparks = (s: Stage, at: At, n: number, speed = 5) => s.burst('spark', at, { n, size: 0.03, life: 0.55, color: GOLD, speed, up: 0.9, gravity: -7 });
const plumes = (s: Stage, n: number, up = 1.4) => s.burst('petal', [0, 1.1, 0], { n, size: 0.08, life: 2.4, color: FLAME, speed: 2.4, up, spread: 0.6, gravity: -0.4, drag: 1.6 });
const smoke = (s: Stage, ahead: number, n: number, speed = 3) => s.burst('dust', [0, 0.1, ahead], { n, size: 0.5, life: 1, color: ASH, speed, up: 0.4, spread: 0.4 });
const blow = (at: number, to: At, size = 0.9): Cue => [at, (s) => { s.mark('flash', to, { size, life: 0.28, color: FLAME }); sparks(s, to, 10); fire(s, to, 5, 0.1); }];
/** a ring of fires around the hero */
const circle = (s: Stage, n: number, r: number, delay = 0) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; s.mark('pillar', [Math.sin(a) * r, 0, Math.cos(a) * r], { size: 2.6, life: 0.9, color: i % 2 ? GOLD : FLAME, delay: delay + i * 0.03 }); } };

/** the flurry of the Unlimited Kick: heights of the foot, one kick every BEAT seconds */
const HEIGHTS = [1.12, 0.76, 1.4, 0.94, 0.55, 1.26, 0.86], FIRST = 0.24, BEAT = 0.13, KICKS = 14, WHEEL = FIRST + (KICKS - 1) * BEAT;
const flurry = Array.from({ length: KICKS }, (_, i): Cue => [FIRST + i * BEAT + 0.05, (s) => {
  const to: At = [0.05 - (i % 3) * 0.06, HEIGHTS[i % 7], 1.05];
  s.sound.swing(0.55 + (i % 3) * 0.12); s.mark('flash', to, { size: 0.75, life: 0.22, color: i % 2 ? GOLD : FLAME });
  s.burst('spark', to, { n: 6, size: 0.035, life: 0.35, color: i % 2 ? SUN : FLAME, speed: 1.6, push: [0, 0.4, 7], drag: 3 }); if (i % 2) fire(s, to, 3, 0.08); if (i % 4 === 3) s.shake(0.12);
}]);

/** where the meteors come down: left, ahead, seconds */
const STARS: At[] = [[0, 4.5, 1.8], [-2.6, 6, 1.95], [2.4, 5.4, 2.08], [-1.1, 8, 2.2], [3.6, 7.8, 2.32], [-4, 8.6, 2.42], [1.2, 6.6, 2.55], [-2.2, 4.2, 2.68], [0.4, 9.4, 2.85]], FALL = 0.55;

/** A dancer who carries the fire of the phoenix: fists and feet up close, fire magic for everything else. */
export const phoenix: Kit = {
  id: 'phoenix', name: 'Phoenix', gender: 'female',
  color: FLAME,
  ribbons: [{ bone: 'bone_RightToe', from: [0, 0, 0], to: [0, 0.02, 0.16] }, { bone: 'bone_LeftHand', from: [0, 0, 0], to: [0, -0.16, 0.02] }],
  combo: [
    { clip: 'hit1', next: 0.44, swing: [0.06, 0.24], knock: [], push: [0.2, 0.36, 2.6], cues: [blow(0.1, [0.05, 1.33, 0.75], 0.6), blow(0.33, [0, 1.32, 0.95])] },
    { clip: 'hit2', next: 0.46, swing: [0.16], knock: [], push: [0.16, 0.32, 2.4], cues: [
      [0.2, (s) => s.mark('slash', [0, 1.0, 0.1], { size: 1.35, life: 0.42, color: FLAME, dir: -1, tilt: [0, 88] })], blow(0.29, [0, 1.6, 0.9])] },
    { clip: 'hit3', next: 0.72, swing: [0.24, 0.42], knock: [], push: [0.24, 0.6, 1.6], cues: [
      [0.3, (s) => { s.mark('slash', [0, 0.16, 0], { size: 1.5, life: 0.5, color: FLAME }); smoke(s, 0, 6); }], [0.48, (s) => { s.mark('slash', [0, 0.2, 0], { size: 1.7, life: 0.5, color: GOLD }); s.mark('ring', [0, 0, 0], { size: 2.2, life: 0.5, color: FLAME }); fire(s, [0, 0.15, 0], 14, 1.1, 0.8); }]] },
    { clip: 'hit4', next: 1.02, swing: [0.3, 0.5], knock: [0.86], push: [0.3, 0.8, -1.2], cues: [
      [0.26, (s) => { s.mark('ring', [0, 0, 0], { size: 1.8, life: 0.45, color: FLAME }); smoke(s, 0, 6); }],
      [0.36, (s) => { s.mark('slash', [0, 1.5, 0.1], { size: 1.5, life: 0.5, color: FLAME, dir: -1, tilt: [0, 90] }); fire(s, [0, 1.7, 0.7], 10); }], [0.46, (s) => s.mark('slash', [0, 1.6, 0], { size: 1.4, life: 0.45, color: GOLD, dir: -1, tilt: [0, 84] })],
      [0.86, (s) => { s.shake(0.3); s.mark('ring', [0, 0, 0], { size: 3, life: 0.6, color: FLAME }); smoke(s, 0, 8); fire(s, [0, 0.15, 0], 10, 0.8); }]] },
    { clip: 'hit5', next: WHEEL, again: [WHEEL, FIRST], swing: [2.12], knock: [], push: [FIRST, WHEEL, 0.7], cues: [
      [0.16, (s) => s.mark('bloom', [0, 0, 0], { size: 1.6, life: 1.8, color: FLAME })], ...flurry,
      [2.2, (s) => s.mark('slash', [0, 1.15, 0], { size: 1.7, life: 0.55, color: GOLD, tilt: [0, -14] })],
      [2.34, (s) => { s.shake(0.55); s.mark('slash', [0, 1.2, 0], { size: 2, life: 0.55, color: FLAME, tilt: [0, -10] }); s.mark('ring', [0, 0, 0.6], { size: 4.5, life: 0.8, color: FLAME }); s.mark('flash', [0, 1.1, 1.1], { size: 1.2, life: 0.35, color: SUN }); fire(s, [0, 1.1, 1], 20, 0.5); plumes(s, 16); s.sound.flame(1); }]] },
  ],
  arts: [
    { label: 'Phoenix Dance', icon: 'M12 21c-3-2-4-5-3-8-3 0-5.5-2-6-6 3 1 5 1.5 7 4C9.500 7.500 11 5 12 3c1 2 2.500 4.500 2 8 2-2.500 4-3 7-4-.5 4-3 6-6 6 1 3 0 6-3 8z', clip: 'form', line: 'form', swing: [0.7, 1.45, 1.7, 3.1, 3.45, 3.75, 4.55, 7.4],
      shots: [[0, 150, 4.6, 12], [1.3, 40, 4, 8], [2.9, -20, 4.4, 8], [4.2, -70, 4.8, 10], [5.3, -10, 4.2, 8], [6.3, 10, 5.2, 4], [7.3, 40, 5.4, 6], [8, 150, 6.4, 12], [8.6, 180, 6, 14]], cues: [
        [0.1, (s) => s.mark('array', [0, 0, 0], { size: 4, life: 8, color: CRIMSON, dir: 0.4 })],
        [0.6, (s) => { s.mark('slash', [0, 1.1, 0.2], { size: 1.4, life: 0.6, color: FLAME, tilt: [0, 24] }); plumes(s, 10); }],
        ...[1.4, 1.62, 1.84].map((t, i): Cue => [t, (s) => { s.mark('slash', [0, 0.7 + i * 0.4, 0], { size: 1.5 + i * 0.15, life: 0.6, color: i % 2 ? GOLD : FLAME, tilt: [i * 5 - 5, 6] }); fire(s, [0, 0.8, 0], 8, 0.9); }]),
        [2.4, (s) => { s.mark('bloom', [0, 0, 0], { size: 3, life: 1.6, color: FLAME }); plumes(s, 14); }],
        ...[3.05, 3.3, 3.55, 3.8].map((t, i): Cue => [t, (s) => { s.mark('slash', [0, 0.4 + i * 0.5, 0], { size: 2 - i * 0.2, life: 0.7, color: i % 2 ? GOLD : FLAME, tilt: [0, i % 2 ? 8 : -8] }); fire(s, [0, 0.3 + i * 0.4, 0], 9, 1.1); }]),
        [4.55, (s) => { s.sound.flame(0.8); s.mark('ring', [0, 0, 0], { size: 3.4, life: 0.7, color: GOLD }); circle(s, 8, 2.4); smoke(s, 0, 8); }], [4.9, (s) => s.mark('slash', [0, 1.7, 0], { size: 1.8, life: 0.6, color: GOLD, tilt: [0, 12] })],
        [5.38, (s) => { s.shake(0.35); s.mark('ring', [0, 0, 0], { size: 4.6, life: 0.9, color: FLAME }); fire(s, [0, 0.1, 0], 18, 1.4); }],
        [6.1, (s) => { s.sound.flame(1); s.mark('pillar', [0, 0, 0], { size: 6, life: 1.4, color: FLAME }); }], [6.25, (s) => { s.bird([0, 1.3, -0.12], { size: 1.9, life: 1.5, wings: true, beat: 7 }); plumes(s, 24, 2); }], [6.8, (s) => fire(s, [0, 0.9, 0], 16, 1.2)],
        [7.55, (s) => { s.shake(0.6); s.sound.flame(1.2); s.bird([0, 1.5, 0.9], { size: 1.7, life: 1.6, push: [0, 2.4, 11], pitch: 10, beat: 11 }); s.mark('ring', [0, 0, 0.6], { size: 6.5, life: 1.1, color: FLAME }); s.mark('ring', [0, 0, 0.6], { size: 4.4, life: 0.9, color: GOLD, delay: 0.12 }); circle(s, 10, 3.2); sparks(s, [0, 1.3, 1], 26, 7); plumes(s, 30, 2.2); }]] },
    { label: 'Flame Phoenix', icon: 'M3 6c4 0 6.500 1.500 8 4 .5-2.500 2-4 4.500-4.500l2.500 1-2 1c.5 1.500 0 3-1 4 2.500 0 4.500-1 6-3-.5 5-4 8-8 8-1.500 2-3.500 3.500-6 4 1-1.500 1.500-3 1.500-4.500C5.500 14.500 3.500 11 3 6z', clip: 'phoenix', line: 'phoenix', swing: [0.3, 1.05, 1.25],
      shots: [[0, 130, 4.4, 10], [0.9, 45, 3.8, 6], [1.45, 120, 5, 10], [1.8, 168, 7, 14], [2.6, 176, 7.5, 15], [3.1, 180, 6.4, 14]], cues: [
        [0.2, (s) => { s.mark('array', [0, 0, 0], { size: 3.2, life: 2.6, color: CRIMSON, dir: 0.9 }); s.sound.flame(0.5); }],
        ...[0.4, 0.55, 0.7, 0.85].map((t, i): Cue => [t, (s) => { s.mark('flash', [-0.25, 1, 0], { size: 0.5 + i * 0.22, life: 0.35, color: i % 2 ? GOLD : FLAME }); fire(s, [-0.25, 1, 0], 8, 0.25); }]),
        [1.12, (s) => s.mark('slash', [0, 1.1, 0], { size: 1.7, life: 0.5, color: FLAME, tilt: [6, 10] })], [1.32, (s) => { s.mark('slash', [0, 1.6, 0], { size: 1.6, life: 0.5, color: GOLD }); circle(s, 8, 1.8); }],
        [1.55, (s) => { s.shake(0.9); s.sound.flame(1.6); s.sound.knock(0, 1); s.bird([0, 1.7, 1.4], { size: 3.1, life: 2.3, push: [0, 1.7, 13], pitch: 6, beat: 8 }); s.mark('flash', [0, 1.3, 1.2], { size: 3, life: 0.45, color: SUN }); s.mark('ring', [0, 0, 1], { size: 6, life: 0.9, color: FLAME }); s.mark('crack', [0, 0, 1.4], { size: 3.6, life: 2.6, color: FLAME }); smoke(s, 0.4, 16, 5); sparks(s, [0, 1.3, 1.3], 30, 8); }],
        ...[1, 2, 3, 4, 5, 6].map((i): Cue => [1.55 + i * 0.16, (s) => { const z = 1.4 + i * 2.1, y = 1.7 + i * 0.27; s.mark('ring', [0, 0, z], { size: 2.4, life: 0.6, color: i % 2 ? GOLD : FLAME }); s.burst('glow', [0, y, z], { n: 12, size: 0.16, life: 1.2, color: FLAME, speed: 1.4, up: 0.7, gravity: 1.2, spread: 1.2 }); s.burst('petal', [0, y, z], { n: 4, size: 0.1, life: 2, color: GOLD, speed: 1, up: 0.6, gravity: -0.8, spread: 1 }); }])] },
    { label: 'Fire Lotus', icon: 'M12 5c2.500 2.500 3.500 5.500 0 11-3.500-5.500-2.500-8.500 0-11zM12 16c-4 .5-6.500-1.500-7-6 2.500 0 4.500 1 5.500 2.500M12 16c4 .5 6.500-1.500 7-6-2.500 0-4.500 1-5.500 2.500M12 16c-3 2.500-6 2.500-9.500 0 1-1 2-1.500 3.500-1.500M12 16c3 2.500 6 2.500 9.500 0-1-1-2-1.500-3.500-1.500', clip: 'lotus', line: 'lotus', swing: [0.18, 0.46, 0.84, 1.2],
      shots: [[0, 110, 4.6, 10], [0.9, 60, 4.8, 12], [1.4, 30, 5.6, 24], [2.3, 70, 6.6, 30], [3.2, 178, 6, 16]], cues: [
        blow(0.26, [0, 1.32, 0.95]), blow(0.54, [0, 1.34, 0.95]),
        [0.92, (s) => { s.mark('slash', [0, 1.15, 0], { size: 1.8, life: 0.55, color: FLAME, tilt: [0, -12] }); fire(s, [0, 1.1, 0], 12, 1); }],
        [1.42, (s) => { s.shake(0.8); s.sound.knock(0, 1.2); s.sound.flame(1.4); s.mark('crack', [0, 0, 0.4], { size: 4.6, life: 2.8, color: FLAME }); s.mark('bloom', [0, 0, 0.4], { size: 4.6, life: 2.4, color: FLAME }); s.mark('bloom', [0, 0, 0.4], { size: 2.8, life: 2.2, color: GOLD, delay: 0.1 }); s.mark('ring', [0, 0, 0.4], { size: 6, life: 1, color: FLAME }); smoke(s, 0.4, 14, 5); }],
        [1.5, (s) => circle(s, 8, 1.7)], [1.68, (s) => { circle(s, 12, 3); s.mark('pillar', [0, 0, 0.4], { size: 6.5, life: 1.2, color: FLAME }); }], [1.9, (s) => { circle(s, 14, 4.3); fire(s, [0, 0.3, 0.4], 26, 3, 2); plumes(s, 26, 2.4); }]] },
    { label: 'Meteor Rain', icon: 'M9.500 20a5 5 0 1 0-5-5 5 5 0 0 0 5 5zM13 11l8-8M10 8l6-5M16 14l5-6M8 15a1.500 1.500 0 1 0 0-.1', clip: 'meteor', line: 'meteor', swing: [0.5, 1.55],
      shots: [[0, 40, 4.6, 8], [1.3, 20, 5.6, 8], [1.75, 150, 8, 18], [2.9, 172, 8.8, 20], [3.5, 180, 6.4, 14]], cues: [
        [0.3, (s) => { s.mark('array', [0, 0, 0], { size: 3.4, life: 3, color: CRIMSON, dir: 0.8 }); s.sound.flame(0.5); }], [0.95, (s) => { s.mark('pillar', [0, 0, 0], { size: 7, life: 1.2, color: FLAME }); fire(s, [0, 1.6, 0], 16, 0.7, 2); }],
        [1.4, (s) => { s.mark('array', [0, 0, 6.4], { size: 6, life: 2, color: FLAME, dir: -0.8 }); s.mark('flash', [0, 13, 7], { size: 6, life: 0.7, color: GOLD }); }],
        ...STARS.flatMap(([x, z, t], i): Cue[] => [
          [t - FALL, (s) => { const push: At = [-3, -22, 4]; s.burst('spark', [x + 3 * FALL, 22 * FALL, z - 4 * FALL], { n: 1, size: 0.34, life: 1.7, color: SUN, speed: 0, spread: 0, push, drag: 0.01 }); s.burst('glow', [x + 3 * FALL, 22 * FALL, z - 4 * FALL], { n: 1, size: 1.1, life: 1.7, color: GOLD, speed: 0, spread: 0, push, drag: 0.01 }); s.burst('spark', [x + 3 * FALL, 22 * FALL + 0.7, z - 4 * FALL], { n: 4, size: 0.2, life: 1.6, color: FLAME, speed: 0.8, spread: 0.35, push, drag: 0.01 }); }],
          [t, (s) => { s.shake(0.32); s.sound.knock(0, 0.8); if (i % 2 === 0) s.sound.flame(0.8); s.mark('ring', [x, 0, z], { size: 3, life: 0.7, color: FLAME }); s.mark('crack', [x, 0, z], { size: 2, life: 1.8, color: FLAME }); s.mark('flash', [x, 0.5, z], { size: 2.2, life: 0.4, color: GOLD }); fire(s, [x, 0.2, z], 8, 0.5, 2.2); sparks(s, [x, 0.2, z], 10, 7); }]])] },
  ],
  emotes: [
    { label: 'Dance', clip: 'dance', loop: true, eyes: 'soft', mouth: 'smile', lines: ['dance1', 'dance2'], at: 0.5, cues: [
      [0.1, (s) => s.mark('bloom', [0, 0, 0], { size: 2.4, life: 2.4, color: FLAME })], ...[0.8, 1.6, 2.1, 2.5, 3.2, 4].map((t): Cue => [t, (s) => { plumes(s, 5, 1.2); fire(s, [0, 0.9, 0], 5, 0.9, 1); }]), [2.3, (s) => s.mark('slash', [0, 1, 0], { size: 1.4, life: 0.7, color: GOLD, tilt: [0, 8] })]] },
    { label: 'Salute', clip: 'salute', eyes: 'soft', mouth: 'smile', lines: ['salute1', 'salute2'], at: 0.4, cues: [[0.5, (s) => s.mark('bloom', [0, 0, 0], { size: 1.8, life: 1.6, color: GOLD })]] },
    { label: 'Victory', clip: 'victory', eyes: 'happy', mouth: 'smile', lines: ['victory1', 'victory2'], at: 0.85, cues: [[0.6, (s) => s.mark('slash', [0, 1, 0], { size: 1.4, life: 0.6, color: FLAME })], [0.95, (s) => { s.mark('pillar', [-0.2, 0, 0], { size: 5, life: 1.2, color: FLAME }); s.burst('glow', [-0.2, 1.95, 0], { n: 24, size: 0.07, life: 1.6, color: GOLD, speed: 2.4, up: 0.8 }); plumes(s, 16); }]] },
    { label: 'Taunt', clip: 'taunt', eyes: 'tease', mouth: 'smirk', lines: ['taunt1', 'taunt2'], at: 0.35, cues: [0.62, 1.04, 1.46].map((t): Cue => [t, (s) => { fire(s, [0.16, 1.3, 0.5], 5, 0.06); sparks(s, [0.16, 1.3, 0.5], 4, 2); }]) },
  ],
  step(s, foot, running) {
    s.mark('bloom', [foot * 0.1, 0, 0.1], { size: running ? 0.42 : 0.28, life: 0.8, color: FLAME });
    if (running) s.burst('glow', [foot * 0.12, 0.08, -0.1], { n: 4, size: 0.06, life: 0.8, color: FLAME, speed: 0.6, up: 1.4, gravity: 1.2 });
  },
  leap(s) { s.mark('ring', [0, 0, 0], { size: 1.8, life: 0.5, color: FLAME }); fire(s, [0, 0.1, 0], 10, 0.3); plumes(s, 5); },
  land(s, force) { s.mark('ring', [0, 0, 0], { size: 1.4 + force * 2.4, life: 0.6, color: GOLD }); if (force > 0.5) { circle(s, 6, 1.2 + force); s.shake(force * 0.4); } },
  talk: {
    strike: ['hit1', 'hit2', 'hit3', 'hit4', 'hit5'], win: ['win1', 'win2', 'win3'], idle: ['idle1', 'idle2', 'idle3'], chat: [['chat1', 'chat2'], ['idle1', 'idle2', 'idle3'], ['day', 'win2']],
    places: { 'East Bay Harbor': 'sea', 'Fire Mountain': 'volcano', 'Jade Village': 'village', Aldermoor: 'village', 'Qingyun Peak': 'peak' }, sage: 'emperor', fidgets: [0, 1, 3],
  },
};
