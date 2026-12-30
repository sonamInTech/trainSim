// What light does on a surface, shared by every material that wants it (High, Ultra and Medium; phones and Low skip the costly parts
// through the uniforms below, so nothing is recompiled when the setting changes):
//   relief()   parallax depth, roughness, hollows and wetness from the packed scans  <name>-x.webp  (R height, G roughness, B hollows)
//   mirrored   planar reflection drawn by game/mirror.js, for water and rain-wet paving
//   rimLight() light grazing round the edge of trains, vehicles and people (Fresnel), strongest against the sun
import { THREE } from '../lib/util.js';
import { photo, ready } from './photo.js';

export const WET = { value: 0 };
export const LAMPS = { value: 0 }; // how much the lamps of a station light the scene now (sky.js): they hang over platforms and trains, open ground stays dark
export const FXU = { relief: { value: 1 }, mir: { value: null }, mirM: { value: new THREE.Matrix4() }, mirY: { value: -999 }, mirK: { value: 0 } };
export const mirrorList = []; // [mesh, weight] of reflecting surfaces drawn since the last look (filled by reportMirror)
export function reportMirror(mat, when = () => true) {
  mat.onBeforeRender = (r, scene, camera, geo, obj) => { if (!camera.userData.mirror && mirrorList.length < 64 && when()) mirrorList.push(obj); }; return mat;
}
export const mirrorUniforms = (sh) => Object.assign(sh.uniforms, { uMir: FXU.mir, uMirM: FXU.mirM, uMirY: FXU.mirY, uMirK: FXU.mirK });
// mirrorAt(world position, ripple): rgb = reflected scene, a = how far this point really lies in the mirrored plane
export const MIRROR_GLSL = `uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirY, uMirK;
vec4 mirrorAt(vec3 wp, vec2 ripple) { float on = uMirK * (1.0 - smoothstep(0.15, 0.7, abs(wp.y - uMirY))); if (on < 0.01) return vec4(0.0);
  vec4 q = uMirM * vec4(wp, 1.0); vec2 uv = q.xy / q.w + ripple; vec2 e = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - uv); return vec4(texture2D(uMir, clamp(uv, 0.002, 0.998)).rgb, on * e.x * e.y); }\n`;

// depth: height of the relief in texture widths (metres x repeats per metre); near/far: metres where it fades out; pave: rain stands on it and mirrors
export function relief(mat, name, { repeat = 1, depth = 0.02, steps = 8, near = 9, far = 22, hollow = 0.9, wet = 0, pave = false } = {}) {
  const tex = photo(name + '-x', { srgb: false, repeat }), prev = mat.onBeforeCompile, had = prev !== THREE.Material.prototype.onBeforeCompile, ck = mat.customProgramCacheKey.bind(mat), base = had ? ck() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (had) prev.call(mat, sh, r); const C = THREE.ShaderChunk; Object.assign(sh.uniforms, { uRel: ready(tex), uRelief: FXU.relief, uWetS: WET }); if (pave) mirrorUniforms(sh);
    sh.fragmentShader = 'uniform sampler2D uRel; uniform float uRelief, uWetS; vec3 rX = vec3(1.0); float rWet = 0.0;\n' + (pave ? MIRROR_GLSL : '') + sh.fragmentShader
      .replace('#include <map_fragment>', `vec2 rUv = vMapUv, rDx = dFdx(vMapUv), rDy = dFdy(vMapUv);
  { float rD = length(vViewPosition), rK = uRelief * (1.0 - smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, rD)); vec3 rN = normalize(vNormal);
    #ifdef DOUBLE_SIDED
      rN *= gl_FrontFacing ? 1.0 : -1.0;
    #endif
    mat3 rT = getTangentFrame(-vViewPosition, rN, vMapUv);
    if (rK > 0.01) { vec3 rV = normalize(vViewPosition) * rT; vec2 st = rV.xy / max(abs(rV.z), 0.36) * (${depth.toFixed(5)} * rK / ${steps.toFixed(1)});
      float lay = 0.0, d = 1.0 - textureGrad(uRel, rUv, rDx, rDy).r, pd = d;
      for (int i = 0; i < ${steps}; i++) { if (lay >= d) break; rUv -= st; lay += ${(1 / steps).toFixed(5)}; pd = d; d = 1.0 - textureGrad(uRel, rUv, rDx, rDy).r; }
      float a = lay - d, b = pd - lay + ${(1 / steps).toFixed(5)}; if (a > 0.0 && a + b > 1e-4) rUv += st * (a / (a + b)); }
    if (uRelief > 0.0) { rX = textureGrad(uRel, rUv, rDx, rDy).rgb; if (rX.g < 0.03) rX = vec3(1.0); }
  }
  ` + C.map_fragment.replace('texture2D( map, vMapUv )', 'textureGrad( map, rUv, rDx, rDy )') + (wet ? `
  { float up = smoothstep(0.75, 0.95, inverseTransformDirection(normalize(vNormal), viewMatrix).y); rWet = uWetS * up * ${wet.toFixed(2)};
    #ifdef USE_FOG
      ${pave ? 'float pn = sin(vFogWorld.x * 0.83 + sin(vFogWorld.z * 1.31) * 1.7) * sin(vFogWorld.z * 0.71 + sin(vFogWorld.x * 0.57) * 2.1) * 0.5 + 0.5; rWet *= 0.45 + 0.55 * smoothstep(0.25, 0.6, pn + (0.75 - rX.r) * 0.5);' : ''}
    #endif
    diffuseColor.rgb *= 1.0 - 0.42 * rWet; }` : ''))
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor * mix(1.0, rX.g * 1.12, uRelief), 0.05, 1.0);${wet ? ` roughnessFactor = mix(roughnessFactor, ${pave ? '0.07' : '0.35'}, rWet);` : ''}`)
      .replace('#include <normal_fragment_maps>', C.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv )', 'textureGrad( normalMap, rUv, rDx, rDy )') + (wet ? '\n  normal = normalize(mix(normal, nonPerturbedNormal, rWet * 0.75));' : ''))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n  { float ao = mix(1.0, rX.b, ${hollow.toFixed(2)} * uRelief); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(1.0, ao, 0.5); reflectedLight.directSpecular *= ao; }`);
    if (pave) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#ifdef USE_FOG
    if (rWet > 0.02) { float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0); vec4 mr = mirrorAt(vFogWorld, (normal - nonPerturbedNormal).xy * 0.05); outgoingLight = mix(outgoingLight, mr.rgb, clamp(mr.a * rWet * fr * 1.5, 0.0, 0.85)); }
  #endif
  #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => ['relief', name, repeat, depth, steps, near, far, hollow, wet, pave].join() + base; return pave ? reportMirror(mat, () => WET.value > 0.25) : mat;
}

// Rim light. The sun behind something draws a bright edge round it; the open sky does the same softly. Shadowed parts get none.
// PAINT[0]: how wet painted steel is. A film of water makes it darker and glossy, so it mirrors sky and trees; dry paint is dusty.
export const PAINT = new Float32Array(2);
if (!THREE.ShaderChunk.__irRim) {
  THREE.ShaderChunk.__irRim = true; const wetPaint = { value: PAINT }; for (const u of [THREE.UniformsLib.lights, ...Object.values(THREE.ShaderLib).map((l) => l.uniforms)]) if (u && u.directionalShadowMap) u.wetPaint = wetPaint;
  THREE.ShaderChunk.lights_pars_begin = '#ifdef USE_RIM\n  uniform vec2 wetPaint;\n#endif\n' + THREE.ShaderChunk.lights_pars_begin;
  THREE.ShaderChunk.roughnessmap_fragment += '\n#ifdef USE_RIM\n  roughnessFactor *= 1.0 - 0.5 * wetPaint.x;\n#endif';
  THREE.ShaderChunk.lights_fragment_end += `
#if defined( USE_RIM ) && NUM_DIR_LIGHTS > 0 && defined( RE_IndirectDiffuse )
  { vec3 rmV = normalize(vViewPosition), rmL = directionalLights[0].direction; float rmF = pow(1.0 - clamp(dot(rmV, normal), 0.0, 1.0), 3.5), rmB = smoothstep(0.45, -0.75, dot(rmL, rmV));
    reflectedLight.directSpecular += directLight.color * rmF * (0.012 + 0.1 * rmB) * smoothstep(-0.55, 0.35, dot(normal, rmL));
    reflectedLight.indirectSpecular += irradiance * rmF * 0.02; }
#endif
#if defined( USE_RIM ) && defined( STANDARD )
  // paint on a train is dusty: seen along its side it must stay red, not turn into a mirror of the bright sky. Glass and bare metal keep their shine
  { float pnt = (1.0 - smoothstep(0.2, 0.5, metalnessFactor)) * smoothstep(0.12, 0.3, roughnessFactor / (1.0 - 0.5 * wetPaint.x)), away = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), hold = pnt * mix(0.6, 0.97, away) * (1.0 - 0.55 * wetPaint.x);
    reflectedLight.directDiffuse *= 1.0 - 0.14 * pnt * wetPaint.x; reflectedLight.indirectDiffuse *= 1.0 - 0.14 * pnt * wetPaint.x;
    reflectedLight.indirectSpecular *= 1.0 - hold; reflectedLight.directSpecular *= 1.0 - 0.92 * hold; reflectedLight.directDiffuse *= 1.0 - 0.42 * pnt; // full sun keeps the colour of the paint instead of running into white
    { float a = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722)), b = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722)), s = 1.0 - 0.06 * pnt; reflectedLight.directDiffuse = max(mix(vec3(a), reflectedLight.directDiffuse, s), 0.0); reflectedLight.indirectDiffuse = max(mix(vec3(b), reflectedLight.indirectDiffuse, s), 0.0); }
    #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= 1.0 - hold; clearcoatSpecularDirect *= 1.0 - 0.92 * hold; material.clearcoat *= 1.0 - 0.95 * hold;
    #endif
  }
#endif`;
}
export function rimLight(m) { if (m && m.isMeshStandardMaterial && !m.transparent && !(m.defines && 'USE_RIM' in m.defines)) { m.defines = { ...(m.defines || {}), USE_RIM: '' }; m.needsUpdate = true; } return m; }
