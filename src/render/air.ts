import * as THREE from 'three';

/**
 * Air shared by every material: distance haze, mist that lies in the valleys, and the glow around the sun.
 * The values are plain objects, so cloned uniform tables keep pointing at the same numbers.
 */
type V4 = { x: number; y: number; z: number; w: number };
export const AIR = {
  uAirSun: { value: { x: 0.4, y: 0.6, z: 0.3, w: 1 } as V4 },
  /** horizon colour towards the sun, w = mist density */ uAirGlow: { value: { x: 1, y: 0.8, z: 0.6, w: 1 } as V4 },
  /** x = height of the mist, y = its thickness, z = time, w = underground */ uAirMist: { value: { x: 150, y: 90, z: 0, w: 0 } as V4 },
};
export const AIR_GLSL = /* glsl */ `
uniform vec4 uAirSun, uAirGlow, uAirMist;
/** optical depth of a ray of length d that starts at height h0 and rises dy per metre */
float airDepth(float d, float h0, float dy, float haze){
  float H = uAirMist.y, a = exp(-clamp((h0 - uAirMist.x) / H, -1.5, 30.)), k = dy / H, kd = clamp(k * d, -30., 30.);
  float mist = a * (abs(kd) < .001 ? d : (1. - exp(-kd)) / k);
  return haze * d + min(mist, d * 4.5) * uAirGlow.w * .00042;
}
vec3 airColor(vec3 dir, vec3 base){ float s = max(dot(dir, uAirSun.xyz), 0.); return mix(base, uAirGlow.rgb, (pow(s, 7.) * .62 + pow(s, 48.) * .3) * uAirSun.w); }
`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vAirRay;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vAirRay = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vAirRay;\n${AIR_GLSL}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 { float ad = length(vAirRay); vec3 dir = vAirRay / max(ad, .001); float f = 1. - exp(-airDepth(ad, cameraPosition.y, dir.y, fogDensity)); gl_FragColor.rgb = mix(gl_FragColor.rgb, airColor(dir, fogColor), clamp(f, 0., 1.)); }
#endif`;
for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms && 'fogColor' in s.uniforms) Object.assign(s.uniforms, AIR);
/** uniforms of custom shader materials that take part in the fog */
export const fogUniforms = () => ({ fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2 }, ...AIR });

/** global numbers of patched materials */
export const G = { uTime: { value: 0 }, uOrigin: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector3(0.8, 0.6, 1) }, /** 0 by day, 1 at night */ uNight: { value: 0 } };
export type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
export function patch<T extends THREE.Material>(m: T, key: string, fn: (s: Shader) => void): T { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, G); fn(s); }; m.customProgramCacheKey = () => key; return m; }

/** small noise for effects */
export const NOISE_GLSL = /* glsl */ `
float jHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float jNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(jHash(i), jHash(i+vec2(1,0)), f.x), mix(jHash(i+vec2(0,1)), jHash(i+vec2(1,1)), f.x), f.y); }
float jFbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*jNoise(p); p=p*2.03+17.1; a*=.5; } return s; }`;
/** how custom colours reach the screen: the same curve as every other material */
export const SCREEN_GLSL = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
