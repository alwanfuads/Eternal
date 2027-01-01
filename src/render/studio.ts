import * as THREE from 'three';
import { Character, type Motion } from '../heroes/character.ts';
import type { Kit } from '../heroes/kit.ts';
import { NOISE_GLSL, SCREEN_GLSL } from './air.ts';
import { BASE, type Assets } from './assets.ts';
import { Companions } from './companions.ts';

const STILL: Motion = { speed: 0, grounded: true, swimming: false, vy: 0, jumped: false, landed: false };

/**
 * The hero on a stage of their own, for the lobby and for the bag. Heroes are fetched when they are shown. The lobby is a
 * terrace above Jade Spirit Valley: one picture that moves, a disc of stone and a few lights, a dozen draw calls in all.
 */
export class Studio {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(20, 1, 1, 400);
  /** the player turns the hero by dragging */ turn = 0; pet = '';
  private time = { value: 0 }; private view = { value: new THREE.Vector4(1, 1, 0, 0) }; private heroes = new Map<number, Character>(); private shown = -1; private with: Companions; private own: { dispose(): void }[] = [];
  private sun = new THREE.DirectionalLight(0xffe6c4, 3.2); private rim = new THREE.DirectionalLight(0x9fd8ff, 2); private sky = new THREE.HemisphereLight(0xdfeaff, 0x6a5a48, 2.2);

  static async build(assets: Assets, kits: Kit[], kind: 'lobby' | 'bag') { const s = new Studio(assets, kits, kind); if (kind === 'lobby') await s.terrace(); else s.wall(); return s; }

  private constructor(private assets: Assets, private kits: Kit[], kind: 'lobby' | 'bag') {
    const { scene, sun, rim, sky } = this, lobby = kind === 'lobby'; this.with = new Companions(scene, assets, () => 0);
    sun.position.set(2.2, 4.5, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 14 });
    rim.position.set(-3, 3, -4); if (lobby) { sun.position.set(-3.2, 4, 4.2); rim.color.set(0xffb878); rim.intensity = 5; rim.position.set(3, 2.6, -4); sky.intensity = 1.9; } else { sky.intensity = 2.6; rim.intensity = 1.5; rim.color.set(0x7a8cff); sun.intensity = 3; }
    scene.add(sun, rim, sky); this.own.push(sun, rim, sky);
  }

  /** hero by its place in the list of kits; the one on stage stays until the next is ready */
  async show(i: number, greet = false) {
    this.shown = i; if (!this.heroes.has(i)) { const c = await Character.load(this.assets, this.kits[i].id, true); if (this.dead) { c.dispose(); return; } this.heroes.set(i, c); }
    if (this.shown !== i) return; this.turn = 0; this.heroes.forEach((h, k) => { if (k === i) this.scene.add(h.root); else this.scene.remove(h.root); }); if (greet) this.heroes.get(i)!.play(this.kits[i].emotes[1].clip);
  }
  private get hero() { for (const h of this.heroes.values()) if (h.root.parent) return h; return undefined; }

  /** `spot`: where on the screen the hero stands, in pixels; without one it is the lobby */
  update(dt: number, width: number, height: number, spot?: DOMRect) {
    const { camera: c, hero, view } = this; this.time.value += dt; view.value.set(width / height, c.aspect, this.turn, height);
    if (hero) { hero.root.rotation.y = this.turn; hero.update(dt, STILL); this.with.update(dt, { p: hero.root.position, yaw: this.turn, speed: 0, ride: '', pet: spot ? '' : this.pet }); }
    const tallScreen = width < height, D = spot ? 7 : 8, tall = spot ? (2.05 * height) / Math.max(1, spot.height) : 1.8 / (tallScreen ? 0.42 : 0.62); c.aspect = width / height; c.fov = (Math.atan(tall / 2 / D) * 360) / Math.PI;
    c.position.set(0, spot ? 1 : 1.5, D); c.lookAt(0, spot ? 0.93 : tallScreen ? 0.72 : 0.86, 0);
    if (spot) c.setViewOffset(width, height, width / 2 - (spot.left + spot.width / 2), height / 2 - (spot.top + spot.height / 2), width, height); else c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  private dead = false;
  /** the models themselves belong to Assets */
  dispose() { this.dead = true; this.with.remove(); for (const h of this.heroes.values()) { h.root.removeFromParent(); h.dispose(); } this.heroes.clear(); this.scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); for (const o of this.own) o.dispose(); this.scene.clear(); }

  private add<T extends THREE.Object3D>(o: T, order = 0) { o.renderOrder = order; this.scene.add(o); return o; }

  private async terrace() {
    const { own, time, view } = this, loader = new THREE.TextureLoader(), [photo, stone, bumps] = await Promise.all([loader.loadAsync(`${BASE}/ui/lobby.webp`), this.assets.texture('stone'), this.assets.texture('stone_n')]);
    photo.generateMipmaps = false; photo.minFilter = THREE.LinearFilter; own.push(photo, stone, bumps); for (const t of [stone, bumps]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1.6); t.anisotropy = 4; t.needsUpdate = true; }
    const img = photo.image as { width: number; height: number };
    // the picture fills the screen whatever its shape and breathes slowly; light shafts and mist drift over it
    const back = this.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uPhoto: { value: photo }, uTime: time, uView: view, uShape: { value: img.width / img.height } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.5, 1.); }',
      fragmentShader: `varying vec2 vU; uniform sampler2D uPhoto; uniform float uTime, uShape; uniform vec4 uView;\n${NOISE_GLSL}
        void main(){ float z = .93 - .03 * sin(uTime * .09), k = uView.x / uShape; vec2 s = k > 1. ? vec2(1., 1. / k) : vec2(k, 1.), q = (vU - .5) * s * z + vec2(.5 + .012 * sin(uTime * .07) - uView.z * .006, .5 + (1. - s.y * z) * .12);
          if (k < 1.) q.x += .06; vec3 c = texture2D(uPhoto, q).rgb; c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.12);
          vec2 sun = vec2(.5 + (SUN_X - .5 - (k < 1. ? .06 : 0.)) / (s.x * z), .5 + (SUN_Y - .5) / (s.y * z)), d = (vU - sun) * vec2(uView.x, 1.); float a = atan(d.y, d.x), r = length(d);
          float ray = jNoise(vec2(a * 7., uTime * .11)) * jNoise(vec2(a * 17. + 4., uTime * .17)); c += vec3(1., .72, .42) * (ray * exp(-r * 1.5) * .55 + exp(-r * 5.) * .30);
          float fog = jFbm(vec2(vU.x * 2.6 * uView.x - uTime * .025, vU.y * 5. + uTime * .008)); c = mix(c, vec3(.96, .80, .66), smoothstep(.34, .0, vU.y) * smoothstep(.30, .78, fog) * .55);
          c *= mix(.52, 1., smoothstep(-.06, .30, vU.y)) * (1. - .42 * smoothstep(.55, 1.1, length((vU - .5) * vec2(1.25, 1.)))); gl_FragColor = vec4(c, 1.); }`.replace('SUN_X', SUN[0].toFixed(3)).replace('SUN_Y', SUN[1].toFixed(3)),
    })), -10); back.frustumCulled = false;
    const rock = new THREE.MeshStandardMaterial({ map: stone, normalMap: bumps, color: 0xb9b4a6, roughness: 0.82 }), brass = new THREE.MeshStandardMaterial({ color: 0xd8a84a, metalness: 0.8, roughness: 0.34, emissive: 0x5a3608, emissiveIntensity: 0.6 });
    for (const [r, h, y] of [[1.5, 0.16, 0], [1.86, 0.2, -0.16]] as const) { const m = this.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.02, h, 72), rock)); m.position.y = y - h / 2; m.receiveShadow = true; } const edge = this.add(new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.016, 8, 96).rotateX(Math.PI / 2), brass)); edge.position.y = -0.004;
    // engraved circles that glow, and the shadow under the feet for devices without real ones
    const seal = this.add(new THREE.Mesh(new THREE.CircleGeometry(1.46, 72).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uTime: time }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'varying vec2 vP; void main(){ vP = position.xz / 1.46; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uTime; float line(float d, float w){ return smoothstep(w, 0., abs(d)); }
        void main(){ float r = length(vP), a = atan(vP.y, vP.x), g = line(r - .92, .012) + line(r - .70, .009) + line(r - .44, .008), t = uTime * .12; float n = abs(fract((a + t) * 24. / 6.2832) - .5); g += step(.74, r) * step(r, .88) * smoothstep(.06, .02, n) * .8; float m = abs(fract((a - t * 1.6) * 8. / 6.2832) - .5); g += step(.48, r) * step(r, .66) * smoothstep(.035, .0, m) * .9;
          vec3 c = vec3(.30, 1., .80) * g * (.55 + .25 * sin(uTime * 1.4 - r * 5.)) + vec3(.10, .5, .42) * exp(-pow((r - .8) * 3.4, 2.)) * .22; gl_FragColor = vec4(c, .55 * exp(-r * r * 22.)); }` })), 1); seal.position.y = 0.006;
    // motes of light rising around the hero
    const n = 70, p = new Float32Array(n * 3), rnd = (i: number) => { const s = Math.sin(i * 127.1 + 3) * 43758.5453; return s - Math.floor(s); }; for (let i = 0; i < n; i++) p.set([(rnd(i) - 0.5) * 9, rnd(i + 0.3) * 4 - 0.6, (rnd(i + 0.6) - 0.5) * 6 - 0.6], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const motes = this.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: time, uView: view }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uTime; uniform vec4 uView; varying float vA; void main(){ vec3 q = position; float s = fract(sin(q.x * 91.7) * 437.); q.y = mod(q.y + .6 + uTime * (.05 + .10 * s), 4.) - .6; q.x += .25 * sin(uTime * (.2 + .3 * s) + q.z * 3.); vA = smoothstep(-.6, .2, q.y) * smoothstep(3.4, 2., q.y) * (.45 + .55 * sin(uTime * (1. + 2. * s) + s * 40.)); vec4 v = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * v; gl_PointSize = (.006 + .012 * s) * uView.w * 2.4; }',
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .82, .5) * (exp(-r * r * 9.) + .25 * exp(-r * r * 2.5)) * max(vA, 0.) * smoothstep(1., .7, r), 1.); }' })), 5); motes.frustumCulled = false;
  }

  /** painted wall behind the hero in the bag */
  private wall() {
    const back = this.add(new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), new THREE.ShaderMaterial({ uniforms: { uTime: this.time }, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 vD; uniform float uTime;\n${NOISE_GLSL}\n${PAINT}` })), -10); back.frustumCulled = false;
    const foot = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.06, 48), new THREE.MeshStandardMaterial({ color: 0x1f6f78, roughness: 0.7 }))); foot.position.y = -0.03; foot.receiveShadow = true;
  }
}
/** place of the sun in public/assets/ui/lobby.webp, from the lower left corner */
const SUN = [0.26, 0.895];

const PAINT = /* glsl */ `
void main(){ vec3 d = normalize(vD); vec2 p = d.xy / max(.25, -d.z);
  vec3 c = mix(vec3(.030, .235, .235), vec3(.022, .115, .245), smoothstep(-.16, .24, p.y + p.x * .45));
  float hill = smoothstep(.02, -.02, p.y + .10 + .05 * sin(p.x * 9.) - .07 * jFbm(p * 9.)), leaves = smoothstep(.52, .60, jFbm(p * vec2(11., 16.) + vec2(uTime * .01, 0.)));
  c = mix(c, c * 1.28, hill * .7) * (1. - .16 * leaves * smoothstep(-.02, .16, p.y));
  gl_FragColor = vec4(c, 1.);\n${SCREEN_GLSL}\n}`;
