import * as THREE from 'three';
import { patch } from './air.ts';
import type { Quality } from '../core/quality.ts';

/** Ground of the whole world: one material, one program. Cover weights come from the vertices, relief from the tile's slice of `uRelief`. */
export function groundMaterial(color: THREE.Texture, normal: THREE.Texture, relief: THREE.DataArrayTexture, q: Quality) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  return patch(m, `ground-${q.detailNormals}`, (s) => {
    Object.assign(s.uniforms, { uColor: { value: color }, uNormal: { value: normal }, uRelief: { value: relief } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 cover, cover2; attribute vec3 tile; varying vec4 vC1, vC2; varying vec3 vTile; varying vec3 vW; uniform vec2 uOrigin;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vC1 = cover; vC2 = cover2; vTile = tile; vec4 gw = modelMatrix * vec4(position, 1.); vW = gw.xyz; vW.xz += uOrigin;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray uColor, uNormal, uRelief; uniform float uTime; varying vec4 vC1, vC2; varying vec3 vTile; varying vec3 vW;
      vec3 gN; float gRough, gAO;
      vec2 hash22(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash22(i).x, hash22(i + vec2(1, 0)).x, f.x), mix(hash22(i + vec2(0, 1)).x, hash22(i + 1.).x, f.x), f.y); }`)
      .replace('#include <map_fragment>', /* glsl */ `
      float dist = length(vViewPosition);
      vec4 rel = texture(uRelief, vTile); vec2 nxz = rel.xy * 2. - 1.; gN = normalize(vec3(nxz.x, sqrt(max(.02, 1. - dot(nxz, nxz))), nxz.y)); gAO = rel.w;
      vec2 p = vW.xz; float macro = vn(p / 47.) * .6 + vn(p / 13.) * .4, big = vn(p / 310.);
      // far away the small picture repeats, so a larger copy takes over
      float farMix = smoothstep(40., 260., dist);
      vec2 dx = dFdx(p), dy = dFdy(p); vec3 col = vec3(0.), nd = vec3(0., 0., 1.); vec2 tn = vec2(0.); gRough = .94;
      #define LAYER(w, id, size, tint) if (w > .012) { vec2 u = p / size; vec3 c = textureGrad(uColor, vec3(u, id), dx / size, dy / size).rgb; if (farMix > 0.) c = mix(c, textureGrad(uColor, vec3(p / (size * 9.) + .37, id), dx / (size * 9.), dy / (size * 9.)).rgb, farMix * .6); col += c * (tint) * w; ${q.detailNormals ? 'if (farMix < 1.) tn += (textureGrad(uNormal, vec3(u, id), dx / size, dy / size).xy * 2. - 1.) * w;' : ''} }
      vec4 a = vC1 / max(.001, dot(vC1, vec4(1.)) + dot(vC2, vec4(1.))), b = vC2 / max(.001, dot(vC1, vec4(1.)) + dot(vC2, vec4(1.)));
      vec3 meadow = mix(vec3(.74, .92, .6), vec3(1.16, 1.14, .74), macro) * mix(.86, 1.14, big);
      LAYER(a.x, 0., 4., meadow)
      LAYER(a.y, 1., 4., mix(vec3(.62, .8, .5), vec3(.95, 1., .7), macro))
      LAYER(a.z, 2., 4., mix(vec3(1.02, .93, .8), vec3(1.2, 1.06, .84), macro))
      LAYER(a.w, 2., 7., vec3(.0))
      LAYER(b.x, 3., 4., mix(vec3(.24, .2, .2), vec3(.44, .36, .33), macro))
      LAYER(b.y, 3., 4., vec3(.95))
      LAYER(b.z, 4., 4., vec3(1.02, .96, .88))
      LAYER(b.w, 5., 4., mix(vec3(.9), vec3(1.25, 1.15, 1.), macro))
      col += a.w * mix(vec3(.78, .85, .95), vec3(.94, .96, 1.), macro * .6 + .4);
      // bare rock where it is too steep for anything else
      float steep = 1. - gN.y, rock = smoothstep(.24, .42, steep + (macro - .5) * .16) * (1. - b.z);
      rock = max(rock, a.w * smoothstep(.34, .5, steep + (macro - .5) * .2)); rock *= 1. - a.w * (1. - smoothstep(.3, .5, steep));
      if (rock > .01) {
        vec3 w = abs(gN); bool xx = w.x > w.z; vec2 rp = xx ? vW.zy : vW.xy; rp.y *= -1.; vec2 rx = dFdx(rp), ry = dFdy(rp);
        vec3 r = textureGrad(uColor, vec3(rp / 9., 6.), rx / 9., ry / 9.).rgb * .62 + textureGrad(uColor, vec3(rp / 61. + .2, 6.), rx / 61., ry / 61.).rgb * .5;
        // strata, slightly warped
        float band = vn(vec2(vW.y * .16 + vn(p / 60.) * 4., 3.)) * .6 + vn(vec2(vW.y * .6, 9.)) * .4; r *= .74 + .5 * band;
        vec3 tint = vec3(.95, .97, .93) * (1. - a.z - b.x) + a.z * vec3(1.5, 1.08, .72) + b.x * vec3(.42, .36, .36) + a.w * vec3(.1, .14, .2);
        col = mix(col, r * tint, rock); gRough = mix(gRough, .88, rock);
        ${q.detailNormals ? 'if (farMix < 1.) tn = mix(tn, (textureGrad(uNormal, vec3(rp / 9., 6.), rx / 9., ry / 9.).xy * 2. - 1.) * 1.3, rock);' : ''}
      }
      // crowns of distant trees darken the slopes they cover
      col = mix(col, mix(vec3(.05, .1, .045), vec3(.1, .155, .06), macro) * mix(vec3(1.), vec3(3.4, 1.7, 2.2), smoothstep(.15, .6, a.x) * 0.), rel.z * smoothstep(300., 900., dist) * .62 * (1. - rock) * (1. - a.w));
      gRough = mix(gRough, .62, a.w * (1. - rock));
      gN = normalize(gN + vec3(tn.x, 0., -tn.y) * (1. - farMix) * .75);
      diffuseColor.rgb = col;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO * .6;');
  });
}
