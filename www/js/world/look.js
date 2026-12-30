// The camera: how light in the scene becomes a picture. Imported first by the sky, so every material, the sky and the
// post chain share it. It replaces the body of three's ACES curve (the one the renderer is set to), because the old
// curve pushed saturation and contrast up, which made the world look painted.
import { THREE } from '../lib/util.js';

// Film-like response (AgX: bright colours roll off towards white instead of turning neon) with a little contrast and
// colour put back, as a photo lab would.
const CONTRAST = 1.38, SATURATION = 1.17;
if (!THREE.ShaderChunk.__irLook) {
  THREE.ShaderChunk.__irLook = true;
  const src = THREE.ShaderChunk.tonemapping_pars_fragment, a = src.indexOf('vec3 ACESFilmicToneMapping'), b = src.indexOf('const mat3 LINEAR_REC2020_TO_LINEAR_SRGB');
  if (a > 0 && b > a) THREE.ShaderChunk.tonemapping_pars_fragment = src.slice(0, a) + src.slice(b).replace('vec3 CustomToneMapping', `vec3 ACESFilmicToneMapping(vec3 color) {
  const mat3 inset = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 outset = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  color = inset * (LINEAR_SRGB_TO_LINEAR_REC2020 * color * toneMappingExposure);
  color = clamp((log2(max(color, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  color = max(agxDefaultContrastApprox(color), 0.0);
  color = pow(color, vec3(${CONTRAST.toFixed(3)})); float l = dot(color, vec3(0.2126, 0.7152, 0.0722)); color = l + ${SATURATION.toFixed(3)} * (color - l);
  color = pow(max(outset * color, 0.0), vec3(2.2));
  return clamp(LINEAR_REC2020_TO_LINEAR_SRGB * color, 0.0, 1.0);
}
vec3 CustomToneMapping`);
}

// A leaf picture painted with a cold white tint is a branch under snow: white, not olive.
export const SNOWY = `\n#ifdef USE_COLOR\n{ float sn = step(vColor.g, vColor.b) * step(vColor.b * 0.85, vColor.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0) * min(0.92, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 3.6), sn); }\n#endif\n`;

// Leaves and grass reflect little light and far less pure green than one expects: olive, slightly warm, never neon.
export const NATURAL_GREEN = `{ float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), gk = smoothstep(0.0, 0.08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(gl * vec3(1.06, 1.0, 0.48), diffuseColor.rgb, 0.52) * 0.96, gk); }\n`;
