// The camera: how light in the scene becomes a picture. Imported first by the sky, so every material, the sky and the
// post chain share it. It takes the place of three's ACES curve (the one the renderer is set to).
import { THREE } from '../lib/util.js';

// The film curve of the ACES standard (fit by Stephen Hill, as three has it: into the film's own colour space, curve, back to sRGB) with a softer
// contrast, taken in the light of the scene before the curve and turning about middle grey: plain ACES makes shade black and greens neon.
// GAIN and CONTRAST are chosen so that greys keep the brightness of the calm curve the game had before (scripts/tone.py prints both).
const GAIN = 1.06, CONTRAST = 0.76, SATURATION = 1.12, BLACK = 0.003, GREY = 0.18;
if (!THREE.ShaderChunk.__irLook) {
  THREE.ShaderChunk.__irLook = true;
  const src = THREE.ShaderChunk.tonemapping_pars_fragment, a = src.indexOf('vec3 ACESFilmicToneMapping'), b = src.indexOf('const mat3 LINEAR_REC2020_TO_LINEAR_SRGB');
  if (a > 0 && b > a) THREE.ShaderChunk.tonemapping_pars_fragment = src.slice(0, a) + `vec3 ACESFilmicToneMapping(vec3 color) {
  const mat3 into = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 back = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color = max(into * (color * toneMappingExposure), 1e-6);
  color = ${(GAIN * GREY).toFixed(5)} * pow(color * ${(1 / GREY).toFixed(5)}, vec3(${CONTRAST.toFixed(3)}));
  color = back * max(RRTAndODTFit(color), 0.0);
  float l = dot(color, vec3(0.2126, 0.7152, 0.0722)); color = l + ${SATURATION.toFixed(3)} * (color - l);
  return clamp((color - ${BLACK.toFixed(4)}) * ${(1 / (1 - BLACK)).toFixed(5)}, 0.0, 1.0);
}
` + src.slice(b);
}

// A leaf picture painted with a cold white tint is a branch under snow: white, not olive.
export const SNOWY = `\n#ifdef USE_COLOR\n{ float sn = step(vColor.g, vColor.b) * step(vColor.b * 0.85, vColor.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0) * min(0.92, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 3.6), sn); }\n#endif\n`;

// Leaves and grass reflect little light and far less pure green than one expects: olive, slightly warm, never neon.
export const NATURAL_GREEN = `{ float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), gk = smoothstep(0.0, 0.08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(gl * vec3(1.06, 1.0, 0.48), diffuseColor.rgb, 0.52) * 0.96, gk); }\n`;
