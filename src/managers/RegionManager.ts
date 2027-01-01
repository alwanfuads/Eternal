import * as THREE from 'three';
import type { EventBus } from '../core/events.ts';
import { regionIndex, regionWeights } from '../world/elevation.ts';
import { REGIONS } from '../world/geography.ts';
import type { PositionState } from './PlayerPositionTracker.ts';

/** air of a region: fog colour by day, its density, and the drift of particles */
export interface Air { fog: THREE.Color; density: number; sun: THREE.Color; particles: [snow: number, petals: number, embers: number, spirits: number, dust: number] }
const AIR: [fog: number, density: number, sun: number, p: Air['particles']][] = [
  [0xb9cbd6, 1, 0xfff1dc, [0, 0, 0, 0.15, 0]], [0xa9c4b4, 1.25, 0xf6f4d8, [0, 0, 0, 1, 0]], [0xe0cfd2, 1, 0xffeada, [0, 1, 0, 0.1, 0]], [0xcddbe8, 1.35, 0xeaf2ff, [1, 0, 0, 0, 0]], [0xe4cda2, 1.2, 0xffe7bd, [0, 0, 0, 0, 1]], [0x8d6a60, 1.7, 0xffc79a, [0, 0, 1, 0, 0]], [0xbdd2cc, 1, 0xfff0d6, [0, 0.25, 0, 0.35, 0]],
];

/** Knows the current region and blends its atmosphere across borders with the weights that also shape the terrain. */
export class RegionManager {
  current = -1; zone = '';
  readonly air: Air = { fog: new THREE.Color(0xb9cbd6), density: 1, sun: new THREE.Color(0xfff1dc), particles: [0, 0, 0, 0, 0] };
  private bus: EventBus; private seen = new Set<number>(); private target: Air = { fog: new THREE.Color(), density: 1, sun: new THREE.Color(), particles: [0, 0, 0, 0, 0] }; private clock = 1;

  constructor(bus: EventBus) { this.bus = bus; bus.on('position', (p) => this.follow(p)); }

  private follow(p: PositionState) {
    if (p.regionIndex !== this.current) { this.current = p.regionIndex; this.bus.emit('region', { region: REGIONS[this.current], first: !this.seen.has(this.current) }); this.seen.add(this.current); }
    if (p.zone !== this.zone) { this.zone = p.zone; this.bus.emit('zone', { zone: p.zone }); }
  }

  update(dt: number, x: number, z: number) {
    this.clock += dt; const t = this.target, a = this.air;
    if (this.clock > 0.5) {
      this.clock = 0; regionIndex(x, z); t.fog.setRGB(0, 0, 0); t.sun.setRGB(0, 0, 0); t.density = 0; t.particles.fill(0);
      for (let i = 0; i < AIR.length; i++) { const w = regionWeights[i]; if (!w) continue; const [f, d, s, p] = AIR[i]; _c.setHex(f); t.fog.r += _c.r * w; t.fog.g += _c.g * w; t.fog.b += _c.b * w; _c.setHex(s); t.sun.r += _c.r * w; t.sun.g += _c.g * w; t.sun.b += _c.b * w; t.density += d * w; for (let k = 0; k < 5; k++) t.particles[k] += p[k] * w; }
    }
    const k = 1 - Math.exp(-dt * 0.8); a.fog.lerp(t.fog, k); a.sun.lerp(t.sun, k); a.density += (t.density - a.density) * k; for (let i = 0; i < 5; i++) a.particles[i] += (t.particles[i] - a.particles[i]) * k;
  }
}
const _c = new THREE.Color();
