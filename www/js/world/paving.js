// What people walk and drive on at an Indian station: asphalt, interlocking blocks, Kota stone, chequered cement tiles, granite, bare
// earth and lawn. The pictures are mid-grey on average (scripts/ground/paving.py), so the colour comes from the vertices. Rain stands on
// all of them and mirrors the lamps, as on the platforms before.
import { THREE } from '../lib/util.js';
import { photo, weather } from './photo.js';
import { WET, MIRROR_GLSL, mirrorUniforms, reportMirror } from './surface.js';
import { lin } from './civil.js';

export const TAR = lin('#5a5a59'), OLDTAR = lin('#6b6964'), KOTA = lin('#77786f'), GRANITE = lin('#8d8c88'), TILE = { red: lin('#8a4a3c'), yellow: lin('#b8912f'), grey: lin('#8b8880'), cream: lin('#b3a78e') };
export const BLOCKS = { red: lin('#87503f'), grey: lin('#858179'), yellow: lin('#9a8762'), dark: lin('#5d5a56') }, WHITEWASH = lin('#cfccc2'), KERB = [lin('#25262a'), lin('#c9a02f')], EARTH = { laterite: lin('#8b5a3f'), sand: lin('#a88c66'), clay: lin('#84715a'), grey: lin('#7d7466') };
export const LAWN = lin('#5c6c34'), DRYLAWN = lin('#7f7a45');

// wet: darker, smooth, with a picture of what stands on it
function rainy(mat, k = 1) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWetS = WET; mirrorUniforms(sh);
    sh.fragmentShader = 'uniform float uWetS; float rWet = 0.0;\n' + MIRROR_GLSL + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  { float up = smoothstep(0.75, 0.95, inverseTransformDirection(normalize(vNormal), viewMatrix).y), lum = dot(diffuseColor.rgb, vec3(0.333)); rWet = uWetS * up * ${k.toFixed(2)};
    #ifdef USE_FOG
      float pn = sin(vFogWorld.x * 0.83 + sin(vFogWorld.z * 1.31) * 1.7) * sin(vFogWorld.z * 0.71 + sin(vFogWorld.x * 0.57) * 2.1) * 0.5 + 0.5; rWet *= 0.45 + 0.55 * smoothstep(0.25, 0.6, pn + 0.12 - lum * 0.3);
    #endif
    diffuseColor.rgb *= 1.0 - 0.42 * rWet; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.07, rWet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, rWet * 0.75));')
      .replace('#include <opaque_fragment>', `#ifdef USE_FOG
    if (rWet > 0.02) { float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0); vec4 mr = mirrorAt(vFogWorld, (normal - nonPerturbedNormal).xy * 0.05); outgoingLight = mix(outgoingLight, mr.rgb, clamp(mr.a * rWet * fr * 1.5, 0.0, 0.85)); }
  #endif
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'rainy' + k; return reportMirror(mat, () => WET.value > 0.25);
}
let PM = null;
export function paving() {
  if (PM) return PM; const make = (name, per, rough, bump, k, wet = 1) => { const t = photo(name); t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, bumpMap: bump ? t : null, bumpScale: bump, vertexColors: true, roughness: rough }); m.color.setRGB(4.67, 4.67, 4.67); m.userData.per = 1 / per; weather(rainy(m, wet), { k, scale: 0.11, bump: 0 }); return m; };
  PM = { tar: make('tar', 3, 0.95, 0.02, 0.7, 0.8), block: make('block', 2.4, 0.92, 0.035, 0.6, 0.7), kota: make('kota', 3.6, 0.72, 0.02, 0.55), chequer: make('chequer', 1.2, 0.85, 0.014, 0.55, 0.8), granite: make('granite', 2.4, 0.55, 0.012, 0.4), earth: make('earth', 2.6, 1, 0.04, 0.8, 0.5) };
  const lawn = new THREE.MeshStandardMaterial({ map: photo('turf'), vertexColors: true, roughness: 1 }); lawn.color.setRGB(4.67, 4.67, 4.67); lawn.userData.per = 1 / 2.2; PM.lawn = weather(lawn, { k: 0.75, scale: 0.09, bump: 0 }); return PM;
}
