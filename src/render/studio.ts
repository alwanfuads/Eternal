import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from './assets.ts';
import type { Kit } from '../heroes/kit.ts';
import { Character, type Motion } from '../heroes/character.ts';
import { Companions } from './companions.ts';
import { NOISE_GLSL, SCREEN_GLSL } from './air.ts';

const STILL: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };
const rand = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

/** The stage behind the menus: the hero among the stars in the lobby, and in front of a painted backdrop in the bag. No fog here, so the light of the valley does not reach it. */
export class Studio {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300);
  /** turned by dragging */
  turn = 0;
  /** beside the hero in the lobby */
  pet = '';
  private with: Companions;
  private space = new THREE.Group();
  private backdrop: THREE.Mesh;
  private pedestal: THREE.Mesh;
  private time = { value: 0 };
  private floating: { o: THREE.Object3D; y: number; k: number }[] = [];
  private shown = 0;
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private rim = new THREE.DirectionalLight(0x7a8cff, 3);
  private sky = new THREE.HemisphereLight(0xbfd4ff, 0x35408a, 1.6);

  static async build(assets: Assets, kits: Kit[]) { return new Studio(assets, kits, await Promise.all(kits.map((k) => Character.load(assets, k.id, true)))); }

  private constructor(assets: Assets, private kits: Kit[], private heroes: Character[]) {
    const { scene, space, sun } = this;
    this.with = new Companions(scene, assets, () => 0);
    sun.position.set(2.2, 4.5, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 14 });
    this.rim.position.set(-3, 3, -4);
    scene.add(sun, this.rim, this.sky, space);
    this.backdrop = this.dome(PAINT); this.pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.06, 48), new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.7 }));
    this.pedestal.position.y = -0.03; this.pedestal.receiveShadow = true;
    scene.add(this.backdrop, this.pedestal);
    space.add(this.dome(SPACE), this.dragon());
    this.ground(assets);
    this.show(0);
  }

  /** hero by its place in the list of kits */
  show(i: number, greet = false) {
    this.heroes.forEach((h, k) => (k === i ? this.scene.add(h.root) : this.scene.remove(h.root)));
    if (i !== this.shown) this.turn = 0;
    this.shown = i;
    if (greet) this.heroes[i].play(this.kits[i].emotes[1].clip);
  }

  /** `spot`: where on the screen the hero stands, in pixels; without one it is the lobby */
  update(dt: number, width: number, height: number, spot?: DOMRect) {
    const { camera: c, space } = this, lobby = !spot, hero = this.heroes[this.shown];
    this.time.value += dt;
    space.visible = lobby; this.backdrop.visible = this.pedestal.visible = !lobby;
    this.sky.intensity = lobby ? 1.5 : 2.6; this.rim.intensity = lobby ? 4 : 1.5; this.sun.intensity = lobby ? 3.4 : 3;
    hero.root.rotation.y = this.turn; hero.update(dt, STILL);
    this.with.update(dt, { p: hero.root.position, yaw: this.turn, speed: 0, ride: '', pet: lobby ? this.pet : '' });
    for (const f of this.floating) { f.o.position.y = f.y + Math.sin(this.time.value * 0.5 + f.k) * 0.16; f.o.rotation.y += dt * 0.05; }
    const D = lobby ? 8 : 7, tall = lobby ? 1.8 / (width < height ? 0.34 : 0.47) : (2.05 * height) / Math.max(1, spot.height);
    c.aspect = width / height; c.fov = (Math.atan(tall / 2 / D) * 360) / Math.PI;
    c.position.set(0, lobby ? 1.5 : 1, D); c.lookAt(0, lobby ? 1.12 : 0.93, 0);
    if (spot) c.setViewOffset(width, height, width / 2 - (spot.left + spot.width / 2), height / 2 - (spot.top + spot.height / 2), width, height); else c.clearViewOffset();
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  private dome(fragment: string) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), new THREE.ShaderMaterial({ uniforms: { uTime: this.time }, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 vD; uniform float uTime;\n${NOISE_GLSL}\n${fragment}` }));
    m.renderOrder = -10; m.frustumCulled = false;
    return m;
  }

  private ground(assets: Assets) {
    const { plaster: stone } = assets.materials, { space } = this;
    const blue = new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normalMap, color: 0x2a5ad0, roughness: 0.8 }), slab = (w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) => {
      const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1), uv = g.attributes.uv, n = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? d : w), uv.getY(i) * (Math.abs(n.getY(i)) > 0.5 ? d : h));
      const m = new THREE.Mesh(g, blue); m.position.set(x, y - h / 2, z); m.rotation.y = turn; m.receiveShadow = m.castShadow = true; space.add(m);
    };
    slab(5.2, 0.9, 7, 0, 0, 0.8); slab(7.4, 0.5, 8.4, 0, -0.3, 1.2); slab(30, 0.5, 12, 0, -0.62, 2);
    for (const s of [-1, 1]) { slab(2.4, 0.9, 1.6, s * 4.1, 0.55, -2.4, s * 0.12); slab(1.5, 0.5, 1.2, s * 3.6, 0.85, -2.7, s * 0.12); slab(2.9, 1.3, 1.8, s * 6.9, 0.9, -3.6, s * 0.2); slab(1.7, 0.7, 1.4, s * 6.2, 1.5, -4, s * 0.2); }

    const rock = (r: number, seed: number) => {
      const g = new THREE.IcosahedronGeometry(r, 3), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const u = v.clone().divideScalar(r); let k = 1; for (let j = 0; j < 9; j++) { const n = new THREE.Vector3(rand(seed + j) - 0.5, rand(seed + j + 0.3) - 0.5, rand(seed + j + 0.6) - 0.5).normalize(), cut = 0.62 + 0.25 * rand(seed + j + 0.8), d = u.dot(n) * k; if (d > cut) k *= cut / d; } p.setXYZ(i, v.x * k, v.y * k * 1.35, v.z * k); }
      g.computeVertexNormals(); return g;
    };
    const moss = new THREE.MeshStandardMaterial({ map: stone.map, normalMap: stone.normalMap, color: 0x2f6a62, roughness: 0.95, flatShading: true });
    ([[-4.1, 2.35, -5, 1.05], [-2.55, 1.3, -7, 0.32], [3.3, 2.35, -4.6, 0.46], [6.2, 3.6, -5.5, 0.85], [-6.6, 3.6, -8, 0.6], [1.3, 1.5, -8, 0.3]] as const).forEach(([x, y, z, r], i) => { const m = new THREE.Mesh(rock(r, i * 17 + 5), moss); m.position.set(x, y, z); m.rotation.set(rand(i) * 0.6, rand(i + 9) * 6, rand(i + 4) * 0.6); space.add(m); this.floating.push({ o: m, y, k: i * 1.7 }); });

    const coral = (seed: number, size: number) => {
      const parts: THREE.BufferGeometry[] = [], grow = (at: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, level: number) => {
        const mid = at.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(rand(seed + parts.length) - 0.5, 0, rand(seed + parts.length + 0.5) - 0.5).multiplyScalar(len * 0.3)), end = at.clone().addScaledVector(dir, len);
        parts.push(taper(new THREE.QuadraticBezierCurve3(at, mid, end), 6, 6, (t) => r * (1 - 0.42 * t)));
        if (level) for (let i = 0; i < 3; i++) { const q = seed + parts.length * 3.1 + i; grow(end, dir.clone().add(new THREE.Vector3((rand(q) - 0.5) * 1.7, 0.25, (rand(q + 0.4) - 0.5) * 1.7)).normalize(), len * (0.6 + 0.25 * rand(q + 0.7)), r * 0.6, level - 1); }
      };
      grow(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), size, size * 0.13, 3);
      return mergeGeometries(parts);
    };
    const tone = (color: number, emissive: number) => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.35, roughness: 0.6 }), violet = tone(0x7a3cf0, 0x3a10a8), red = tone(0x8c3b3a, 0x3a0f1a);
    ([[3.7, -0.3, 0.9, 0.42, violet], [4.4, -0.3, 1.7, 0.36, violet], [3.9, 0.85, -2.6, 0.3, violet], [5.2, -0.6, 0.6, 0.5, violet], [-2.95, -0.3, 0.7, 0.26, red], [-3.1, 0.85, -2.7, 0.26, violet]] as const).forEach(([x, y, z, s, m], i) => { const o = new THREE.Mesh(coral(i * 31 + 2, s), m); o.position.set(x, y, z); o.rotation.y = i * 2; o.castShadow = true; space.add(o); });

    const blade = new THREE.ConeGeometry(0.028, 1, 4).translate(0, 0.5, 0), reeds = new THREE.InstancedMesh(blade, tone(0xd77ab8, 0x8a2f86), 420), t = new THREE.Object3D();
    for (let i = 0; i < reeds.count; i++) { const far = i > 300; t.position.set(far ? -4.9 + 2 * rand(i) : -5.6 + 2.6 * rand(i), far ? 0.52 : -0.62, far ? -2.2 + 0.5 * rand(i + 0.5) : 0.6 + 2.4 * rand(i + 0.5)); t.rotation.set((rand(i + 0.2) - 0.5) * 0.5, 0, (rand(i + 0.8) - 0.5) * 0.7); t.scale.setScalar(far ? 0.3 : 0.7 + 0.6 * rand(i + 0.1)); t.updateMatrix(); reeds.setMatrixAt(i, t.matrix); }
    reeds.frustumCulled = false; space.add(reeds);

    const cap = new THREE.LatheGeometry([[0, 0.24], [0.2, 0.22], [0.42, 0.13], [0.55, 0], [0.5, -0.03], [0.1, 0.02], [0.08, 0.02], [0.1, -0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 28), shroom = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: 0xc23a34, roughness: 0.5, side: THREE.DoubleSide }));
    shroom.position.set(-2.75, 1.2, -2.6); space.add(shroom);
  }

  /** a sky dragon coiling through the stars, far enough away to stay a silhouette with scales */
  private dragon() {
    const g = new THREE.Group(), skin = (scales: number) => new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uScales: { value: new THREE.Vector2(scales, 20) } }, transparent: true, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vU; varying vec3 vN, vP; void main(){ vU = uv; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); vP = p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec2 vU; varying vec3 vN, vP; uniform vec2 uScales; uniform float uTime;\n${NOISE_GLSL}
        void main(){ vec3 n = normalize(vN), v = normalize(-vP); if (dot(n, v) < 0.) n = -n;
          float plate = 1.; if (uScales.x > 0.) { vec2 q = vU * uScales; q.y += .5 * mod(floor(q.x), 2.); vec2 f = fract(q) - vec2(0., .5); float r = length(vec2(f.x * .92, f.y * 1.25)); plate = smoothstep(.02, .5, r) * (1. - .75 * smoothstep(.56, .66, r)) + .22; }
          else plate = .55 + .6 * jFbm(vU * vec2(14., 9.));
          float rim = pow(1. - max(dot(n, v), 0.), 2.2), key = max(dot(n, normalize(vec3(.35, .8, .5))), 0.);
          vec3 c = mix(vec3(.035, .045, .26), vec3(.16, .20, .78), key * plate) + vec3(.38, .22, .85) * rim * .55 + vec3(.05, .16, .42) * plate * .35;
          gl_FragColor = vec4(c * vec3(.30, .34, .40), .94);\n${SCREEN_GLSL}\n}`,
    });
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), body = new THREE.CatmullRomCurve3([v(0.6, 5.05, -17), v(2.2, 5.5, -17.6), v(4.6, 5.0, -17.4), v(8, 4.2, -16), v(12, 4.6, -15), v(17, 5.4, -15), v(24, 4, -16)]);
    g.add(new THREE.Mesh(taper(body, 120, 36, (t) => 0.62 + 1.5 * Math.min(1, t * 1.7) ** 0.8), skin(64)));
    // fins along the back
    const fins: THREE.BufferGeometry[] = [];
    for (let i = 2; i < 40; i++) { const t = i / 42, p = body.getPointAt(t), d = body.getTangentAt(t), r = 0.62 + 1.5 * Math.min(1, t * 1.7) ** 0.8, h = 0.5 + 0.5 * Math.min(1, t * 2), at = p.clone().add(v(0, r * 0.93, 0)); fins.push(taper(new THREE.QuadraticBezierCurve3(at, at.clone().add(v(0, h * 0.7, 0)).addScaledVector(d, 0.1), at.clone().add(v(0, h, 0)).addScaledVector(d, 0.75 * h + 0.3)), 5, 5, (k) => 0.2 * (1 - k) + 0.004)); }
    const hide = skin(0), head = new THREE.Group(), add = (geo: THREE.BufferGeometry) => head.add(new THREE.Mesh(geo, hide)), tube = (pts: number[][], r0: number, r1: number, bulge = 0) => add(taper(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => v(x, y, z))), 18, 10, (t) => r0 + (r1 - r0) * t + bulge * Math.sin(Math.PI * t)));
    g.add(new THREE.Mesh(mergeGeometries(fins), hide));
    const lump = (x: number, y: number, z: number, sx: number, sy: number, sz: number, tilt = 0) => add(new THREE.SphereGeometry(1, 20, 14).applyMatrix4(new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)), v(sx, sy, sz))));
    // looks to the left; one unit is the length of the skull
    lump(0, 0, 0, 0.85, 0.62, 0.62); lump(-0.95, -0.02, 0, 0.85, 0.34, 0.42, 0.1); lump(-1.62, -0.02, 0, 0.32, 0.30, 0.40); // skull, muzzle, nose
    lump(-0.8, -0.72, 0, 0.85, 0.15, 0.34, 0.34); lump(-0.05, -0.42, 0, 0.5, 0.35, 0.5); lump(-1.7, 0.2, 0.2, 0.13, 0.12, 0.12); lump(-1.7, 0.2, -0.2, 0.13, 0.12, 0.12); // jaw, cheek, nostrils
    for (const s of [-1, 1]) {
      lump(-0.42, 0.42, s * 0.36, 0.42, 0.13, 0.16, -0.32); // brow
      tube([[0.05, 0.45, s * 0.3], [0.7, 1.0, s * 0.55], [1.5, 1.15, s * 0.6], [2.35, 1.65, s * 0.7]], 0.17, 0.015); tube([[0.95, 1.1, s * 0.57], [1.35, 1.5, s * 0.75], [1.5, 1.95, s * 0.85]], 0.1, 0.01); // antlers
      tube([[-1.7, -0.1, s * 0.3], [-2.2, -0.35, s * 0.6], [-2.5, -1.0, s * 0.8], [-2.1, -1.7, s * 0.9], [-1.3, -2.0, s * 0.9]], 0.05, 0.006); // whiskers
      for (let i = 0; i < 9; i++) { const a = -1.15 + i * 0.27, l = 1.15 + 0.5 * rand(i * 3 + s); tube([[0.25, Math.sin(a) * 0.45, s * 0.42], [0.25 + Math.cos(a) * l * 0.6, Math.sin(a) * (0.5 + l * 0.45), s * 0.75], [0.35 + l * 1.25, Math.sin(a) * (0.45 + l * 0.75) + 0.1, s * 0.7]], 0.16, 0.006, 0.03); } // mane
      for (let i = 0; i < 7; i++) { const x = -1.72 + i * 0.2, h = i === 1 ? 0.34 : 0.17; tube([[x, -0.2, s * (0.24 + i * 0.012)], [x + 0.03, -0.2 - h, s * (0.25 + i * 0.012)]], 0.045, 0.004); if (i) tube([[x + 0.12, -0.86 + i * 0.07, s * 0.24], [x + 0.1, -0.7 + i * 0.07, s * 0.25]], 0.035, 0.004); } // teeth
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.9, 3) })); eye.position.set(-0.58, 0.24, s * 0.42); eye.scale.set(1.4, 0.7, 0.6); head.add(eye);
    }
    head.position.set(-0.15, 4.95, -16.9); head.rotation.set(0.05, 0.32, 0.06); head.scale.setScalar(1.28); g.add(head); g.position.y = -0.95;
    return g;
  }
}

/** a tube whose radius depends on how far along it is */
function taper(curve: THREE.Curve<THREE.Vector3>, along: number, around: number, radius: (t: number) => number) {
  const g = new THREE.TubeGeometry(curve, along, 1, around, false), p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= along; i++) { curve.getPointAt(i / along, c); const r = radius(i / along); for (let j = 0; j <= around; j++) { const k = i * (around + 1) + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c); p.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals();
  return g;
}

const SPACE = /* glsl */ `
float star(vec2 p, float n, float cut){ vec2 q = p * n, i = floor(q); float h = jHash(i); if (h < cut) return 0.; vec2 o = vec2(jHash(i + 7.1), jHash(i + 3.3)) * .7 + .15; float d = length(fract(q) - o); return smoothstep(.10, 0., d) * (.35 + .65 * jHash(i + 9.)) * (.7 + .3 * sin(uTime * 1.5 + h * 90.)); }
void main(){ vec3 d = normalize(vD); vec2 p = d.xy / max(.25, -d.z);
  float a = jFbm(p * 2.2 + 4.), b = jFbm(p * 4.6 + a * 2.6 + 11.), band = exp(-pow((p.y - .30 - .38 * (p.x - .35) + .28 * (a - .5)) * 3.2, 2.));
  vec3 c = mix(vec3(.004, .006, .045), vec3(.012, .03, .19), smoothstep(-.3, .7, p.y + a * .5));
  c += vec3(.03, .10, .55) * pow(b, 2.) * 1.3 + vec3(.24, .08, .62) * band * b * 1.25 + vec3(.55, .62, 1.) * pow(band * b, 3.) * 1.6; c = pow(c, vec3(1.25)) * vec3(.36, .38, .46);
  vec2 q = mat2(.82, .57, -.57, .82) * (p - vec2(.60, .34)); q.y *= 2.7; float r = length(q), arm = .5 + .5 * cos(atan(q.y, q.x) * 2. - log(r + .02) * 5.5 - uTime * .05);
  c += vec3(.55, .6, 1.2) * exp(-r * 15.) * 2.2 + vec3(.35, .3, .95) * exp(-r * 8.) * (.25 + arm) * .8; // a galaxy on the right
  c += (star(p, 42., .93) * 1.8 + star(p + 3., 90., .92) * .8 + star(p + 7., 17., .965) * 3.) * vec3(.8, .88, 1.);
  gl_FragColor = vec4(c, 1.);\n${SCREEN_GLSL}\n}`;

const PAINT = /* glsl */ `
void main(){ vec3 d = normalize(vD); vec2 p = d.xy / max(.25, -d.z);
  vec3 c = mix(vec3(.030, .235, .235), vec3(.022, .115, .245), smoothstep(-.16, .24, p.y + p.x * .45));
  float hill = smoothstep(.02, -.02, p.y + .10 + .05 * sin(p.x * 9.) - .07 * jFbm(p * 9.)), leaves = smoothstep(.52, .60, jFbm(p * vec2(11., 16.) + vec2(uTime * .01, 0.)));
  c = mix(c, c * 1.28, hill * .7) * (1. - .16 * leaves * smoothstep(-.02, .16, p.y));
  gl_FragColor = vec4(c, 1.);\n${SCREEN_GLSL}\n}`;
