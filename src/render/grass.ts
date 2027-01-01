import * as THREE from 'three';
import type { Quality } from '../core/quality.ts';
import type { BiomeManager } from '../managers/BiomeManager.ts';
import { groundHeight } from '../world/elevation.ts';
import { hash2 } from '../world/noise.ts';
import { patch } from './air.ts';
import { WIND_GLSL } from './assets.ts';

const CELL = 8;

/** Meadow around the player. Cells live in a fixed ring of slots, so walking rewrites only the cells that entered it. */
export class Grass {
  private n: number; private per: number; private radius: number; private slots: Int32Array; private spot: THREE.InstancedBufferAttribute; private tint: THREE.InstancedBufferAttribute; private mesh: THREE.Mesh; private biome: BiomeManager; private todo: [number, number, number][] = []; private at = { cx: 1e9, cz: 1e9 }; private o = new Float32Array(4);

  constructor(root: THREE.Object3D, map: THREE.Texture, q: Quality, biome: BiomeManager) {
    this.biome = biome; [this.radius, this.per] = q.grass; this.n = Math.ceil((this.radius * 2) / CELL) + 2; const cap = this.n * this.n * this.per; this.slots = new Int32Array(this.n * this.n * 2).fill(0x7fffffff);
    const g = new THREE.InstancedBufferGeometry(), P: number[] = [], U: number[] = [], I: number[] = [];
    for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), b = k * 4; P.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s); U.push(0, 1, 1, 1, 1, 0, 0, 0); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); this.tint = new THREE.InstancedBufferAttribute(new Uint8Array(cap * 4), 4, true).setUsage(THREE.DynamicDrawUsage); g.setAttribute('spot', this.spot); g.setAttribute('tint', this.tint); g.instanceCount = cap;
    const m = patch(new THREE.MeshLambertMaterial({ map, alphaTest: 0.32, side: THREE.DoubleSide }), 'meadow', (s) => {
      s.uniforms.uReach = { value: this.radius };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 spot, tint; uniform float uReach; varying vec3 vT;\n${WIND_GLSL}`)
        // the third row of the atlas holds four kinds of grass
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((floor(tint.a * 3.99) + .02 + uv.x * .96) * .25, .5 + (.015 + uv.y * .97) * .25);')
        .replace('#include <begin_vertex>', `vec3 root = (modelMatrix * vec4(spot.xyz, 1.)).xyz; float gone = smoothstep(uReach * .62, uReach, length(root.xz - cameraPosition.xz)), sz = abs(spot.w) * (1. - gone), an = spot.w * 91.; mat2 rt = mat2(cos(an), sin(an), -sin(an), cos(an));
          vec3 transformed = spot.xyz + vec3(rt * position.xz * .62 * sz, position.y * sz).xzy; transformed += windOffset(root, .5 * position.y * position.y * sz); vT = tint.rgb * 2. * mix(.42, 1.05, position.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vT;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; root.add(this.mesh);
  }

  update(x: number, z: number, hidden: boolean) {
    this.mesh.visible = !hidden; if (hidden) return;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), n = this.n, h = n >> 1;
    if (cx !== this.at.cx || cz !== this.at.cz) {
      this.at = { cx, cz }; this.todo = [];
      for (let b = -h; b < n - h; b++) for (let a = -h; a < n - h; a++) { const i = cx + a, j = cz + b, s = ((j % n) + n) % n * n + ((i % n) + n) % n; if (this.slots[s * 2] !== i || this.slots[s * 2 + 1] !== j) this.todo.push([i, j, a * a + b * b]); }
      this.todo.sort((p, q) => q[2] - p[2]);
    }
    // a few cells per frame, nearest first
    for (let k = 0; k < 7 && this.todo.length; k++) { const [i, j] = this.todo.pop()!; this.fill(i, j); }
  }

  private fill(i: number, j: number) {
    const n = this.n, s = ((j % n) + n) % n * n + ((i % n) + n) % n, from = s * this.per, { spot, tint, o } = this; this.slots[s * 2] = i; this.slots[s * 2 + 1] = j;
    this.biome.meadow((i + 0.5) * CELL, (j + 0.5) * CELL, o); const d0 = o[0];
    const corner = new Float32Array(4); for (let c = 0; c < 4; c++) { const t = this.biome.meadow((i + (c & 1)) * CELL, (j + (c >> 1)) * CELL, new Float32Array(4)); corner[c] = t[0]; }
    for (let k = 0; k < this.per; k++) {
      const a = hash2(i, j, k * 3 + 1), b = hash2(i, j, k * 3 + 2), r = hash2(i, j, k * 3 + 3), x = (i + a) * CELL, z = (j + b) * CELL, d = (d0 + (corner[0] * (1 - a) + corner[1] * a) * (1 - b) + (corner[2] * (1 - a) + corner[3] * a) * b) / 2, q = from + k;
      const y = groundHeight(x, z), steep = Math.abs(groundHeight(x + 1, z) - y) + Math.abs(groundHeight(x, z + 1) - y);
      if (r > d * 1.1 || steep > 1.1) { spot.setXYZW(q, x, y - 9, z, 0); continue; }
      spot.setXYZW(q, x, y - 0.05, z, 0.42 + 0.5 * hash2(i, j, k + 900) * (0.5 + d)); const v = 0.85 + 0.3 * r; tint.setXYZW(q, (o[1] * v) / 2, (o[2] * v) / 2, (o[3] * v) / 2, hash2(i, j, k + 700));
    }
    spot.addUpdateRange(from * 4, this.per * 4); spot.needsUpdate = true; tint.addUpdateRange(from * 4, this.per * 4); tint.needsUpdate = true;
  }
}
