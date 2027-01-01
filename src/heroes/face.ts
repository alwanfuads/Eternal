import * as THREE from 'three';
import { patch } from '../render/air.ts';

const EYES = ['blink', 'angry', 'shy', 'tease', 'yandere', 'happy', 'soft', 'pain'] as const, MOUTHS = ['talk', 'open', 'smile', 'smirk', 'pout', 'shout', 'grin', 'oh'] as const;
export type Eyes = (typeof EYES)[number];
export type Mouth = (typeof MOUTHS)[number];

/** Painted expressions laid over the neutral face; the eye and mouth tiles of the atlas change independently. */
export class Face {
  private u = { uFace: { value: new THREE.Vector4() }, uShow: { value: new THREE.Vector2() } };
  private mood?: { eyes?: Eyes; mouth?: Mouth };
  private left = 0;
  private speech = 0;
  private syllable = 0;
  private open: Mouth | undefined = undefined;
  private blink = 2;

  constructor(private mesh: THREE.Mesh) {
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -2; m.depthWrite = false;
    mesh.castShadow = false; mesh.visible = false;
    patch(m, 'elf-face', (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uFace; uniform vec2 uShow;').replace('#include <map_fragment>', `
        bool upper = vMapUv.y < .5996; vec2 cell = upper ? uFace.xy : uFace.zw;
        vec2 at = vec2((cell.x + clamp(vMapUv.x, .004, .996)) * .25, upper ? (cell.y * 307. + clamp(vMapUv.y / .5996, .003, .997) * 307.) / 1024. : (614. + cell.y * 205. + clamp((vMapUv.y - .5996) / .4004, .004, .996) * 205.) / 1024.);
        vec2 k = vec2(.25, .5); vec4 ink = textureGrad(map, at, dFdx(vMapUv) * k, dFdy(vMapUv) * k); diffuseColor = vec4(ink.rgb, ink.a * (upper ? uShow.x : uShow.y));`);
    });
  }

  set(eyes?: Eyes, mouth?: Mouth, seconds = 2) { this.mood = { eyes, mouth }; this.left = seconds; }
  talk(seconds: number) { this.speech = seconds; this.syllable = 0; }
  hush() { this.speech = 0; }

  update(dt: number) {
    if ((this.left -= dt) < 0) this.mood = undefined;
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 3.6;
    this.speech -= dt;
    if (this.speech <= 0) this.open = undefined;
    else if ((this.syllable -= dt) < 0) { const r = Math.random(); this.open = r < 0.42 ? 'talk' : r < 0.68 ? 'open' : r < 0.82 ? 'oh' : undefined; this.syllable = 0.07 + Math.random() * 0.06; }
    const shut = this.blink < 0 && !['tease', 'happy', 'pain', 'blink'].includes(this.mood?.eyes ?? ''), eyes = shut ? 'blink' : this.mood?.eyes;
    const shout = this.open && this.mood?.mouth === 'shout' ? 'shout' : this.open, mouth = shout ?? this.mood?.mouth;
    const k = 1 - Math.exp(-dt * 26), { uFace: { value: f }, uShow: { value: s } } = this.u;
    if (eyes) { const i = EYES.indexOf(eyes); f.x = i % 4; f.y = i >> 2; }
    if (mouth) { const i = MOUTHS.indexOf(mouth); f.z = i % 4; f.w = i >> 2; }
    s.x += ((eyes ? 1 : 0) - s.x) * k; s.y += ((mouth ? 1 : 0) - s.y) * k;
    this.mesh.visible = s.x > 0.01 || s.y > 0.01;
  }
}
