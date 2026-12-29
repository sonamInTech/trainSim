// Nature layer: detailed ground shading (multi-scale detail, crop rows, drifting cloud shadows),
// leaf-card trees with soft spherical normals and wind, and the near-camera detail scatter
// (wind-swept grass, wildflowers, crops that match the painted fields, rocks).
import { THREE, V3, PI, rng, lerp, clamp, smooth, noise2 } from '../lib/util.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './props.js';
import { NATURAL_GREEN } from './look.js';
import { photo, ready } from './photo.js';
import { WET, LAMPS, FXU, MIRROR_GLSL, mirrorUniforms, reportMirror } from './surface.js';
import { dominantRegionAt } from './route.js';
import { sunThrough, selfGlow, LEAF_SHINE, leafAtlas, coverMaterial, coverFan, COVER_KIND, foliageMaterial, NOISE_U, TREE_LOD, WOOD_LOD, COVER_K, DITHER } from './foliage.js';

const C = (h) => new THREE.Color(h);

/* ---------------- shared noise texture: r fine grain, g mid blotches, b large patches, a cloud fbm (all tileable) ---------------- */
let NOISE = null;
export function noiseTex() {
  if (NOISE) return NOISE;
  const N = 256, data = new Uint8Array(N * N * 4);
  const lattice = (seed, p) => { const r = rng(seed), g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = r(); return g; };
  const sample = (g, p, x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const a = g[((yi % p) * p + (xi % p))], b = g[((yi % p) * p + ((xi + 1) % p))], c = g[(((yi + 1) % p) * p + (xi % p))], d = g[(((yi + 1) % p) * p + ((xi + 1) % p))]; return lerp(lerp(a, b, sx), lerp(c, d, sx), sy); };
  const oct = (seed, base, octs) => { const ls = []; for (let o = 0; o < octs; o++) ls.push([lattice(seed + o * 101, base << o), base << o]); return (x, y) => { let s = 0, a = 0.5, t = 0; for (const [g, p] of ls) { s += a * sample(g, p, (x / N) * p, (y / N) * p); t += a; a *= 0.5; } return s / t; }; };
  const fr = oct(3, 32, 3), fg = oct(7, 8, 4), fb = oct(11, 4, 4), fa = oct(17, 4, 5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; data[i] = fr(x, y) * 255; data[i + 1] = fg(x, y) * 255; data[i + 2] = fb(x, y) * 255; data[i + 3] = fa(x, y) * 255; }
  NOISE = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping; NOISE.magFilter = THREE.LinearFilter; NOISE.minFilter = THREE.LinearMipmapLinearFilter; NOISE.generateMipmaps = true; NOISE.needsUpdate = true;
  return NOISE;
}
export const cloudShade = { value: 0.3 };

/* ---------------- ground material: detail + crop rows + cloud shadows ---------------- */
export const strawTone={value:0};
// the earth of each region, from scans (assets/tex): what shows wherever no grass grows
const EARTH = { rajasthan: 'sand', konkan: 'laterite', kerala: 'laterite', ghats: 'stony', deccan: 'stony', himalaya: 'stony', foothill: 'stony' };
const EARTH_HUE = { earth: '1.25, 0.95, 0.59', sand: '1.55, 0.83, 0.41', laterite: '1.83, 0.69, 0.39', stony: '1.25, 0.94, 0.63' }; // their own colour at brightness 1
// region: whose painted map lies below; land: where it really is (real lines paint with one map and take earth and rock of their own region)
export function upgradeGround(mat, region, land = region) {
  const earth = EARTH[land] || 'earth';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTex() }; sh.uniforms.uTime = shared.time; sh.uniforms.uCloud = cloudShade; sh.uniforms.uWet = WET; sh.uniforms.uLamps = LAMPS; sh.uniforms.uStraw=strawTone; sh.uniforms.uTurf = ready(photo('turf', { srgb: false })); sh.uniforms.uSoil = ready(photo(earth, { srgb: false })); sh.uniforms.uSoilD = ready(photo(earth + '-d', { srgb: false })); sh.uniforms.uAerial = ready(photo('aerial', { srgb: false })); sh.uniforms.uLitter = ready(photo('litter', { srgb: false })); sh.uniforms.uTurfD = ready(photo('turf-d', { srgb: false })); sh.uniforms.uRelief = FXU.relief;
    sh.vertexShader = 'attribute float aBeach; attribute vec4 aTown; varying vec4 vTown; varying float vBeach; varying vec3 vWPos;\nvarying vec2 vGUv;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGUv = uv; vBeach=aBeach; vTown = aTown;');
    sh.fragmentShader = `uniform float uLamps; varying vec4 vTown; varying float vBeach; uniform sampler2D uNoise, uTurf, uSoil, uSoilD, uTurfD, uAerial, uLitter; vec3 gPhoto = vec3(1.0), gHue = vec3(${EARTH_HUE[earth]}); float gBare = 0.0, gFall = ${earth === 'sand' ? '0.0' : '0.75'}, gLight = ${{ sand: '0.23', laterite: '0.085', stony: '0.1' }[earth] || '0.1'}; uniform float uTime, uCloud, uWet, uStraw, uRelief; vec3 gBump = vec3(0.0); float gHollow = 1.0;
vec3 rel(vec3 c) { return dot(c, c) < 1e-4 ? vec3(1.0) : c * 2.0; } // a photo divided by its own average

varying vec3 vWPos;
varying vec2 vGUv;
float gPuddle = 0.0;
` + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, mix(0.55, 0.04, gPuddle), uWet);`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uRelief > 0.0) normal = normalize(normal + mat3(viewMatrix) * gBump * (1.0 - 0.7 * uWet) * (1.0 - gPuddle * uWet));`).replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb = mix(vTown.rgb, diffuseColor.rgb, clamp(vTown.a, 0.0, 1.0)); // round a mapped station: the ground as it was seen from space (a mesh without it has a = 1)
  vec2 wp = vWPos.xz; float gTurf = 0.0, gEarth = 0.0; vec3 gSoil;
  vec4 n0 = texture2D(uNoise, wp * 1.9), n1 = texture2D(uNoise, wp * 0.29), n2 = texture2D(uNoise, wp * 0.041), n3 = texture2D(uNoise, wp * 0.0057);
  float det = n1.r * 0.42 + n2.g * 0.36 + n3.b * 0.22;
  diffuseColor.rgb *= (0.74 + 0.52 * det) * (0.86 + 0.28 * n0.r);
  // living turf is never one green: olive and straw patches, darker damp hollows, less saturated overall
  { float isTurf = smoothstep(0.0, 0.028, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)), lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    float big = smoothstep(0.38, 0.66, n3.b * 0.6 + n3.g * 0.4), mid = smoothstep(0.42, 0.66, n2.g * 0.6 + n1.b * 0.4);
    vec3 turfC = mix(vec3(lum), diffuseColor.rgb, 0.74) * vec3(1.1, 1.0, 0.92);
    turfC = mix(turfC, lum * vec3(1.38, 1.12, 0.56), 0.55 * mid + 0.2 * big); turfC = mix(turfC, turfC * vec3(0.66, 0.78, 0.62), (1.0 - mid) * (0.35 + 0.4 * big));
    turfC *= 1.32; float tl = dot(turfC, vec3(0.3, 0.59, 0.11)); // real grass reflects little light: hold bright maps to that, and keep them green, not mint
    turfC = mix(turfC, tl * vec3(1.0, 1.16, 0.44), smoothstep(0.12, 0.3, tl) * 0.7); turfC *= (0.13 + 0.3 * max(0.0, tl - 0.13)) / max(0.13, tl);
    turfC *= max(1.0, 0.105 / max(0.02, dot(turfC, vec3(0.3, 0.59, 0.11)))); // as light as the grass that stands on it
    diffuseColor.rgb = mix(diffuseColor.rgb, turfC, isTurf); gTurf = isTurf; }
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.02, 0.9), smoothstep(0.55, 0.8, n3.b));
  // Break up the broad turf with fine gravel, straw and irregular exposed soil.
  float nearDetail = 1.0 - smoothstep(22.0, 105.0, length(cameraPosition - vWPos));
  float fleck = smoothstep(0.54,0.76,n0.g*.55+n1.a*.45);
  float thin = smoothstep(.47,.74,n2.r*.52+n3.g*.32+n1.b*.16);
  diffuseColor.rgb *= mix(vec3(1.), vec3(1.14,.93,.78), thin);
  diffuseColor.rgb *= 1.0 + nearDetail * (fleck*.24-.07);
  float dd = (1.0 - vGUv.y) * 1240.0 - 620.0, ad = abs(dd);
  // the cess: ballast dust, trodden earth and stray stones fading unevenly into the turf
  { float edge = smoothstep(9.5, 5.0, ad + (n1.g - 0.5) * 7.0 + (n2.r - 0.5) * 5.0), stone = smoothstep(0.62, 0.74, n0.r) * nearDetail; vec3 earth = vec3(0.235, 0.185, 0.125) * (0.7 + 0.6 * n1.r) * (0.85 + 0.3 * n0.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(earth, vec3(0.33, 0.3, 0.26), stone * 0.6), edge * 0.8); gEarth = edge; }
  // small bare scrapes of soil through the grass
  { float bare = smoothstep(0.66, 0.78, n1.a * 0.55 + n2.a * 0.45); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.12, 0.092, 0.058) * (0.7 + 0.6 * n0.r), bare * 0.7); gEarth = max(gEarth, bare); }
  // real turf and soil: two sizes of each photo, turned against each other so the repeat never shows
  { vec2 wr = vec2(wp.x * 0.8 - wp.y * 0.6, wp.x * 0.6 + wp.y * 0.8); vec3 tA = rel(texture2D(uTurf, wp * 0.42).rgb), tB = rel(texture2D(uTurf, wr * 0.093).rgb), fn = normalize(cross(dFdx(vWPos), dFdy(vWPos))), an = abs(fn);
    float steep = smoothstep(0.86, 0.66, an.y); vec2 su = an.y > 0.76 ? wr : an.x > an.z ? vWPos.zy : vWPos.xy; vec3 sA = rel(texture2D(uSoil, su * 0.47).rgb); gSoil = sA; // cuttings: the photo lies on the face, not stretched down it
    float patchy = smoothstep(0.44, 0.6, n2.r * 0.55 + n1.g * 0.2 + n3.g * 0.25), soil = clamp(max(gEarth, (1.0 - gTurf * ${{ rajasthan: '0.2', konkan: '0.15', ghats: '0.6', deccan: '0.5', himalaya: '0.7', punjab: '0.8', gangetic: '0.75' }[land] || '1.0'}) * (1.0 - ${land === 'rajasthan' ? '0.3' : '0.85'} * patchy)), 0.0, 1.0); // dry grass spreads over bare earth in patches
    float dc = length(cameraPosition - vWPos); vec3 aA = rel(texture2D(uAerial, wp * 0.047).rgb), aB = rel(texture2D(uAerial, wr * 0.0113).rgb), wide = mix(vec3(1.0), aA * mix(vec3(1.0), aA, 0.5), 0.85) * mix(vec3(1.0), aB, 0.6 * smoothstep(20.0, 90.0, dc)); // the same land from the air, for what lies further off
    // scanned relief of the same two photos: clods and tufts catch the light, hollows stay dark (gBump lies in the plane of the ground)
    float gK = uRelief * (1.0 - smoothstep(14.0, 60.0, length(cameraPosition - vWPos))) * (1.0 - steep);
    if (gK > 0.01) { vec3 dS = texture2D(uSoilD, wr * 0.47).rgb, dT = texture2D(uTurfD, wp * 0.42).rgb; if (dS.b + dT.b > 0.01) { vec2 bS = dS.xy * 2.0 - 1.0; bS = vec2(bS.x * 0.8 + bS.y * 0.6, -bS.x * 0.6 + bS.y * 0.8); vec2 bb = mix((dT.xy * 2.0 - 1.0) * 1.1, bS * 1.5, soil); gBump = vec3(bb.x, 0.0, bb.y) * gK; float gh = mix(dT.b, dS.b, soil); gHollow = mix(1.0, 0.72 + 0.5 * gh, gK); } }
    diffuseColor.rgb *= gHollow; diffuseColor.rgb *= mix(tA * tA * mix(vec3(1.0), tB, 0.8), sA * mix(vec3(0.7 + 0.6 * n1.b), sA * vec3(0.66, 0.53, 0.44), steep), soil);
    gPhoto = mix(tA * tA * mix(vec3(1.0), tB, 0.8), sA * sA * mix(vec3(1.0), sA, 0.5), soil) * wide * gHollow; gBare = soil; diffuseColor.rgb *= mix(vec3(1.0), wide, 0.7 * (1.0 - steep)); }
  #if ${region === 'punjab' || region === 'gangetic' ? 1 : 0}
    // the painted map's alpha tells each field's row direction (1.0 along the line, ~0.84 across, ~0.69 none)
    float code = diffuseColor.a; diffuseColor.a = 1.0;
    float sc = vGUv.x * ${FIELD_PERIOD}.0, coord = code > 0.92 ? dd : sc, hasRows = step(0.76, code) * step(17.0, ad);
    float rowFade = clamp(1.0 - fwidth(coord) * 2.2, 0.0, 1.0);
    float row = smoothstep(-0.35, 0.85, sin(coord * 7.3 + n1.g * 2.2 + n2.r * 3.0));
    diffuseColor.rgb *= mix(1.0, 0.8 + 0.2 * row, hasRows * rowFade);
    // uneven growth inside each field, damp irrigated corners, dust on the bunds
    diffuseColor.rgb *= 0.88 + 0.24 * smoothstep(0.25, 0.75, n2.b * 0.7 + n1.a * 0.3);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 0.86, 0.8), smoothstep(0.62, 0.78, n3.g) * 0.6);
  #endif
  #if ${region === 'ghats' || region === 'konkan' || region === 'himalaya' || region === 'foothill' || region === 'grand' ? 1 : 0}
    diffuseColor.rgb *= 0.9 + 0.2 * smoothstep(0.3, 0.7, n1.r);
  #endif
  // rain: darker soil, and puddles in the low spots of the noise field
  gPuddle = smoothstep(0.36, 0.3, n2.g) * smoothstep(0.62, 0.4, n1.r) * uWet;
  float turf=smoothstep(.01,.18,diffuseColor.g-diffuseColor.r);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.8,.91,.68),uStraw*turf);
  diffuseColor.rgb *= mix(1.0, 0.62, uWet) * mix(1.0, 0.55, gPuddle);
  float cs = texture2D(uNoise, wp * 0.0019 + uTime * vec2(0.0016, 0.0007)).a;
  diffuseColor.rgb *= 1.0 - uCloud * smoothstep(0.48, 0.66, cs) * 0.38;`).replace('#include <color_fragment>', `#include <color_fragment>
  #if ${region === 'grand' ? 1 : 0}
  { // the all-India route paints its greens per vertex, so the turf correction has to run after them
    float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), gt = smoothstep(0.02, 0.2, (diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) / max(0.02, gl));
    vec3 gc = gl * mix(vec3(0.88, 1.16, 0.46), vec3(1.18, 1.08, 0.5), smoothstep(0.4, 0.66, n2.g * 0.6 + n1.b * 0.4)) * (0.13 + 0.3 * max(0.0, gl - 0.13)) / max(0.13, gl);
    diffuseColor.rgb = mix(diffuseColor.rgb, gc, gt * 0.85); }
  #endif
  vec3 dune=vec3(.57,.45,.27)*(.8+n1.r*.35+n0.r*.08)*(1.-.31*uWet);
  diffuseColor.rgb = mix(diffuseColor.rgb,dune,vBeach);
  // exposed rock on steep slopes: dark layered Deccan basalt in the Ghats, red laterite in Konkan, slate in Himalaya, sandstone in Rajasthan
  #if ${land === 'punjab' || land === 'gangetic' ? 0 : 1}
  { vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix); float slope = 1.0 - wn.y;
    float rk = smoothstep(${land === 'ghats' || land === 'himalaya' ? '0.012, 0.035' : land === 'grand' || land === 'foothill' ? '0.03, 0.075' : '0.01, 0.03'}, slope + (n2.g - 0.5) * 0.015) * smoothstep(0.38, 0.6, n3.b * 0.6 + n2.r * 0.4);
    float strata = 0.92 + 0.08 * sin(vWPos.y * ${land === 'ghats' || land === 'himalaya' ? '1.1' : '0.9'} + n2.g * 6.0) + 0.16 * (n1.r - 0.5);
    vec3 rockC = ${land === 'ghats' ? 'vec3(0.2, 0.19, 0.17)' : land === 'konkan' ? 'vec3(0.48, 0.22, 0.14)' : land === 'himalaya' ? 'vec3(0.21, 0.205, 0.195)' : land === 'grand' ? 'vec3(0.36, 0.37, 0.38)' : land === 'foothill' ? 'vec3(0.36, 0.36, 0.32)' : 'vec3(0.6, 0.42, 0.29)'} * (0.8 + 0.4 * n0.r) * strata;
    diffuseColor.rgb = mix(diffuseColor.rgb, rockC * gSoil * mix(gSoil, vec3(1.0), 0.35) * mix(0.72, 0.5, uWet), rk * 0.85);
    #if ${region === 'himalaya' || region === 'grand' ? 1 : 0}
      // Alpine snow blankets upward-facing high cold ridges & cold gullies, while vertical granite cliffs shed snow
      float snowSlope = smoothstep(0.60, 0.84, wn.y + (n1.r - 0.5) * 0.14);
      float highBand = 0.0;
      #ifdef USE_COLOR
        highBand = ${region === 'grand' ? 'smoothstep(0.76, 0.92, min(vColor.r, vColor.b))' : 'max(smoothstep(0.28, 0.54, (diffuseColor.r + diffuseColor.b) * 0.5 + (n2.g - 0.45) * 0.22), smoothstep(0.72, 0.90, vColor.b))'};
      #endif
      float snowCover = clamp(snowSlope * highBand, 0.0, 1.0);
      vec3 snowC = vec3(0.95, 0.97, 1.0) * (0.94 + 0.06 * n0.r);
      diffuseColor.rgb = mix(diffuseColor.rgb, snowC, snowCover * 0.94);
    #endif
  }
  #endif
  diffuseColor.rgb *= 1.0 - 0.66 * uLamps;
`);
  };
  mat.customProgramCacheKey = () => 'ground4-' + region + '-' + land;
  mat.needsUpdate = true;
  return mat;
}

/* ---------------- Punjab field layout, shared by the painted ground texture and the crop scatter ---------------- */
// crop index: 0 wheat, 1 young wheat / berseem, 2 straw stubble, 3 mustard, 4 sugarcane, 5 ploughed soil, 6 late wheat
export const CROPS = ['#6f9a3a', '#86ad48', '#c9a64a', '#e3c12c', '#5e8a33', '#7a5f43', '#69904a'];
export const FIELD_PERIOD = 1200;
const FIELDS = {};
// irregular holdings: columns of 45-115 m along the line, each split across into fields of 30-90 m;
// rows run along or across the field (or none for broadcast crops / bare soil), stored per field.
export function fieldLayout(region) {
  if (FIELDS[region]) return FIELDS[region];
  const r = rng(region.length * 977), out = [];
  for (const side of [-1, 1]) { let c0 = 0; while (c0 < FIELD_PERIOD - 20) { let w = 45 + r() * 70; if (c0 + w > FIELD_PERIOD - 30) w = FIELD_PERIOD - c0; let d = 16; while (d < 620) { const wd = 30 + r() * 60, x = r(), crop = x < 0.22 ? 0 : x < 0.36 ? 1 : x < 0.48 ? 2 : x < 0.58 ? 3 : x < 0.68 ? 4 : x < 0.88 ? 5 : 6; out.push({ c0, c1: c0 + w, side, d0: d, d1: d + wd, crop, rows: crop === 3 || crop === 2 ? 0 : r() < 0.55 ? 1 : 2 }); d += wd; } c0 += w; } }
  FIELDS[region] = out; return out;
}
export function fieldAt(region, s, d) {
  const sl = ((s % FIELD_PERIOD) + FIELD_PERIOD) % FIELD_PERIOD, side = d < 0 ? -1 : 1, ad = Math.abs(d);
  for (const f of fieldLayout(region)) if (f.side === side && sl >= f.c0 && sl < f.c1 && ad >= f.d0 && ad < f.d1) return { ...f, s0: s - sl + f.c0, s1: s - sl + f.c1 };
  return null;
}

/* ---------------- foliage materials (textures and shading live in foliage.js) ---------------- */
const TILE = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];
const TRUNK_UV = [1 - 10 / 1024, 10 / 1024];

let MATS = null;
export const NIGHT_U = { value: 0 };
function mats() {
  if (MATS) return MATS;
  NOISE_U.value = noiseTex();
  const atlas = leafAtlas();
  const leaf = foliageMaterial('leaf', { map: atlas, alphaTest: 0.4, roughness: 0.8 }, { amp: 0.013, hMin: 1.2, trans: 0.36, glow: 0.05, keep: 0.2, night: NIGHT_U });
  const depth = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.4, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const leafLod = foliageMaterial('leaf', { map: atlas, alphaTest: 0.4, roughness: 0.8 }, { amp: 0.013, hMin: 1.2, trans: 0.36, glow: 0.05, keep: 0.2, lod: true, night: NIGHT_U });
  const cover = coverMaterial(NIGHT_U);
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  rock.onBeforeCompile = (sh) => { // weathered stone: grain, cracks and lichen from the shared noise, projected in world space
    sh.uniforms.uNoise = { value: noiseTex() }; sh.uniforms.uRock = ready(photo('rock', { srgb: false }));
    sh.vertexShader = 'varying vec3 vRk;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n #ifdef USE_INSTANCING\n vRk = (instanceMatrix * vec4(transformed, 1.0)).xyz;\n #else\n vRk = transformed;\n #endif');
    sh.fragmentShader = 'uniform sampler2D uNoise, uRock; varying vec3 vRk;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  vec2 ra = vRk.xz * 0.55 + vRk.y * 0.31, rb = vec2(vRk.x + vRk.z, vRk.y * 1.6) * 0.42; vec4 k0 = texture2D(uNoise, ra * 2.7), k1 = texture2D(uNoise, rb), k2 = texture2D(uNoise, ra * 0.33);
  { vec3 ph = texture2D(uRock, ra * 0.9).rgb * texture2D(uRock, rb * 0.5).rgb * 4.0; if (ph.g > 0.01) diffuseColor.rgb *= ph * ph; }
  diffuseColor.rgb *= (0.5 + 0.55 * k0.r + 0.45 * k1.g); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(0.44, 0.38, k1.r) ; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.32, 0.2), 0.45 * smoothstep(0.52, 0.66, k2.g * 0.5 + k1.b * 0.5));`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { float hb = texture2D(uNoise, vRk.xz * 1.1 + vRk.y * 0.6).r * 0.05 + texture2D(uNoise, vec2(vRk.x + vRk.z, vRk.y) * 0.4).g * 0.12; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1); normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(hb) * r1 + dFdy(hb) * r2)); }');
  }; rock.customProgramCacheKey = () => 'rock2';
  MATS = { leaf, leafLod, depth, cover, rock };
  return MATS;
}

/* ---------------- tree builders ---------------- */
function paint(geo, col) { const n = geo.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); return geo; }
function trunkUV(geo) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, TRUNK_UV[0], TRUNK_UV[1]); return geo; }
function limb(a, b, r0, r1, col, seg = 7) { // tapered branch from a to b
  const d = new V3().subVectors(b, a), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z);
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.25 * Math.min(1, p.getY(i) / 4); c[i * 3] = col.r * k; c[i * 3 + 1] = col.g * k; c[i * 3 + 2] = col.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return trunkUV(g.toNonIndexed());
}
// Canopy of alpha-tested leaf cards inside an ellipsoid. Normals point out of the ellipsoid (soft, volumetric
// shading); colours darken toward the inside and the bottom (cheap ambient occlusion).
function canopy(cx, cy, cz, rx, ry, rz, n, size, tile, tint, seed, { flat = 0, droop = 0 } = {}) {
  const r = rng(seed), out = [], [tu, tv] = TILE[tile];
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, th = r() * PI * 2, rad = Math.pow(r(), 0.35), sq = Math.sqrt(1 - u * u);
    let x = Math.cos(th) * sq * rad, y = u * rad * (1 - flat), z = Math.sin(th) * sq * rad;
    const g = new THREE.PlaneGeometry(size * (0.75 + r() * 0.5), size * (0.75 + r() * 0.5));
    g.rotateX(-PI / 2 + (r() - 0.5) * 1.6); g.rotateY(r() * PI * 2); g.rotateZ((r() - 0.5) * 0.9);
    const px = cx + x * rx, py = cy + y * ry - droop * (x * x + z * z), pz = cz + z * rz;
    g.translate(px, py, pz);
    const p = g.attributes.position, nm = g.attributes.normal, uv = g.attributes.uv, col = new Float32Array(p.count * 3);
    const ao = 0.5 + 0.5 * (0.55 * rad + 0.45 * (y * 0.5 + 0.5)), jit = 0.88 + r() * 0.24;
    for (let k = 0; k < p.count; k++) {
      const nx = (p.getX(k) - cx) / rx, ny = (p.getY(k) - cy) / ry + 0.25, nz = (p.getZ(k) - cz) / rz, l = Math.hypot(nx, ny, nz) || 1;
      nm.setXYZ(k, nx / l, ny / l, nz / l);
      uv.setXY(k, tu + uv.getX(k) * 0.5, tv + uv.getY(k) * 0.5);
      col[k * 3] = tint.r * ao * jit; col[k * 3 + 1] = tint.g * ao * jit; col[k * 3 + 2] = tint.b * ao * jit;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.push(g.toNonIndexed());
  }
  return out;
}
function frond(base, a, len, droop, tint, seed) { // a bent palm frond strip
  const g = new THREE.PlaneGeometry(len, len * 0.36, 6, 1), p = g.attributes.position, uv = g.attributes.uv, r = rng(seed);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + len / 2, t = x / len; p.setXYZ(i, x, -droop * t * t * len * 0.5 + p.getY(i) * 0.0, p.getY(i)); uv.setXY(i, TILE[2][0] + uv.getX(i) * 0.5, TILE[2][1] + uv.getY(i) * 0.5); }
  g.rotateZ(0.35 - r() * 0.2); g.rotateY(a); g.translate(base.x, base.y, base.z); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { n.setY(i, Math.abs(n.getY(i)) + 0.6); const v = new V3(n.getX(i), n.getY(i), n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  paint(g, tint);
  return g.toNonIndexed();
}
function assemble(barks, leaves) {
  // one geometry, one material: legacy parts address the left (leaf) half of the 2:1 atlas, new tubes the bark half
  const strip = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); if (!g.userData.atlas2) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5); } return g.index ? g.toNonIndexed() : g; };
  // behind the tree itself lies a light copy that only the shadow pass draws: stem and main limbs, and every third
  // leaf card enlarged to close the gaps. It throws the same soft shade for a third of the work.
  const B = barks.map(strip), L = leaves.map(strip), full = [...B, ...L].reduce((n, g) => n + g.attributes.position.count, 0), shade = B.filter((g) => barks.length < 12 || g.attributes.position.count >= 120);
  let q = 0; for (const g of L) { if (g.attributes.position.count !== 6) { shade.push(g); continue; } if (q++ % 3) continue; const c = g.clone(), p = c.attributes.position; let x = 0, y = 0, z = 0; for (let i = 0; i < 6; i++) { x += p.getX(i) / 6; y += p.getY(i) / 6; z += p.getZ(i) / 6; } c.translate(-x, -y, -z).scale(1.6, 1.6, 1.6).translate(x, y, z); shade.push(c); }
  const geo = mergeGeometries([...B, ...L, ...shade]); geo.userData.shared = true; geo.computeBoundingSphere(); geo.setDrawRange(0, full); geo.userData.shade = [full, geo.attributes.position.count - full, full];
  return geo;
}
/* ---------------- procedural branching trees ----------------
   A recursive skeleton: a gently bending trunk splits into scaffold limbs (phyllotactic 137.5 deg spacing),
   which split again into branches and twigs. Every limb is a continuous tapered tube with bark UVs; leaf
   clusters of alpha-tested cards sit on the twigs, their normals bent out of the crown for soft volumetric
   shading and their colour darkened toward the inside (cheap ambient occlusion). */
function tube(pts, radii, n, col) {
  const pos = [], nrm = [], uv = [], cl = [], N = pts.length, T = new V3(), Nv = new V3(), B = new V3();
  let prevN = null;
  for (let i = 0; i < N; i++) {
    T.subVectors(pts[Math.min(i + 1, N - 1)], pts[Math.max(i - 1, 0)]).normalize();
    if (!prevN) { prevN = Math.abs(T.y) < 0.9 ? new V3(0, 1, 0).cross(T).normalize() : new V3(1, 0, 0).cross(T).normalize(); }
    else { prevN.sub(T.clone().multiplyScalar(prevN.dot(T))).normalize(); }
    Nv.copy(prevN); B.crossVectors(T, Nv);
    for (let j = 0; j <= n; j++) { const a = (j / n) * PI * 2, cs = Math.cos(a), sn = Math.sin(a), d = new V3().addScaledVector(Nv, cs).addScaledVector(B, sn);
      pos.push(pts[i].x + d.x * radii[i], pts[i].y + d.y * radii[i], pts[i].z + d.z * radii[i]); nrm.push(d.x, d.y, d.z);
      uv.push(0.5 + 0.5 * (j / n) * Math.min(1, radii[i] * 6), clamp(pts[i].y / 16, 0.001, 0.999)); const k = 0.72 + 0.28 * Math.min(1, pts[i].y / 3); cl.push(col.r * k, col.g * k, col.b * k); }
  }
  const idx = []; for (let i = 0; i < N - 1; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(idx);
  g.userData.atlas2 = true; return g;
}
function leafCluster(out, c, rad, n, size, tile, tint, crownC, crownR, r) {
  const [tu, tv] = TILE[tile];
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, th = r() * PI * 2, rr = Math.cbrt(r()) * rad, sq = Math.sqrt(1 - u * u);
    const px = c.x + Math.cos(th) * sq * rr, py = c.y + u * rr * 0.75, pz = c.z + Math.sin(th) * sq * rr, sz = size * (0.7 + r() * 0.6);
    const g = new THREE.PlaneGeometry(sz, sz); g.rotateX(-PI / 2 + (r() - 0.5) * 2.7); g.rotateY(r() * PI * 2); g.rotateZ((r() - 0.5) * 0.9); g.translate(px, py, pz);
    const p = g.attributes.position, nm = g.attributes.normal, uvA = g.attributes.uv, col = new Float32Array(p.count * 3);
    const dx = px - crownC.x, dy = py - crownC.y, dz = pz - crownC.z, ext = Math.min(1, Math.hypot(dx / crownR.x, dy / crownR.y, dz / crownR.z));
    const ao = 0.48 + 0.52 * (0.6 * ext + 0.4 * clamp(0.5 + dy / (crownR.y * 2), 0, 1)), jit = 0.86 + r() * 0.28, hue = (r() - 0.5) * 0.06;
    for (let k = 0; k < p.count; k++) {
      const nx = (p.getX(k) - crownC.x) / crownR.x, ny = (p.getY(k) - crownC.y) / crownR.y + 0.3, nz = (p.getZ(k) - crownC.z) / crownR.z, l = Math.hypot(nx, ny, nz) || 1;
      nm.setXYZ(k, nx / l, ny / l, nz / l); uvA.setXY(k, tu + uvA.getX(k) * 0.5, tv + uvA.getY(k) * 0.5);
      col[k * 3] = tint.r * ao * jit * (1 + hue); col[k * 3 + 1] = tint.g * ao * jit; col[k * 3 + 2] = tint.b * ao * jit * (1 - hue);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); out.push(g.toNonIndexed());
  }
}
// spec: trunk {h, r, lean, crook}, split height, scaffold count, spread (rad from vertical), up (tropism),
// length ratios, levels, leaf {size, tile, per, rad, tint}, bark colour, crown {y, rx, ry}
function growTree(spec, seed) {
  const r = rng(seed), bark = [], leaves = [], tips = [];
  const S = spec, crownC = new V3(0, S.crown.y, 0), crownR = new V3(S.crown.rx, S.crown.ry, S.crown.rx);
  const limbTo = (p0, dir, len, r0, r1, bend, steps) => { const pts = [p0.clone()], radii = [r0], d = dir.clone(); let p = p0.clone();
    for (let i = 1; i <= steps; i++) { d.x += (r() - 0.5) * bend; d.z += (r() - 0.5) * bend; d.y += S.up * 0.08 - (S.droop || 0) * 0.06 * (i / steps); d.normalize(); p = p.clone().addScaledVector(d, len / steps); pts.push(p); radii.push(r0 + (r1 - r0) * (i / steps)); }
    return { pts, radii, end: p, dir: d }; };
  const branch = (p0, dir, len, rad, level) => {
    const L = limbTo(p0, dir, len, rad, rad * S.taper, level === 0 ? S.trunk.crook : 0.35, level === 0 ? (S.along ? 9 : 6) : level === 1 ? 4 : 3);
    bark.push(tube(L.pts, L.radii, level === 0 ? 7 : level === 1 ? 5 : 3, S.bark));
    if (level >= S.levels) { tips.push(L.end); return; }
    const kids = level === 0 ? S.scaffold[0] + Math.floor(r() * (S.scaffold[1] - S.scaffold[0] + 1)) : 2 + Math.floor(r() * 2);
    let az = r() * PI * 2;
    for (let k = 0; k < kids; k++) {
      az += 2.39996; const f = kids > 1 ? k / (kids - 1) : 1, t = level === 0 ? (S.along ? lerp(S.along, 1, f) : 1) : 0.45 + 0.55 * ((k + 1) / kids), cone = level === 0 && S.along ? 1.3 - 0.75 * Math.abs(f - (S.belly ?? 0.3)) * 1.4 : 1, at = Math.floor(t * (L.pts.length - 1));
      const spread = (level === 0 ? S.spread : S.spread * 0.8) * (0.75 + r() * 0.5);
      const axis = L.dir.clone(), side = new V3(Math.cos(az), 0, Math.sin(az));
      const nd = axis.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side.sub(axis.clone().multiplyScalar(side.dot(axis))).normalize(), Math.sin(spread)).normalize();
      branch(L.pts[at], nd, len * cone * S.ratio[Math.min(level, S.ratio.length - 1)] * (0.8 + r() * 0.4), L.radii[at] * 0.62, level + 1);
    }
    if (level >= 1) tips.push(L.pts[Math.floor(L.pts.length * (0.45 + r() * 0.3))]);
  };
  const lean = new V3((r() - 0.5) * S.trunk.lean, 1, (r() - 0.5) * S.trunk.lean).normalize();
  const trunks = S.trunks || 1;
  for (let t = 0; t < trunks; t++) { const base = t ? new V3((r() - 0.5) * 2.5, 0, (r() - 0.5) * 2.5) : new V3(); branch(base, t ? new V3(-base.x * 0.15, 1, -base.z * 0.15).normalize() : lean, S.trunk.h * (t ? 0.85 : 1), S.trunk.r * (t ? 0.6 : 1), 0); }
  // leaves on every tip
  const lf = S.leaf;
  const lq = Math.max(0.5, Math.min(1, ((window.__gfx && window.__gfx.veg) || 1))), per = Math.max(5, Math.round(lf.per * lq)), lsz = lf.size * (1 + (1 - lq) * 0.3);
  // fit the crown to where the branches really went, so its shading and outer shell follow the tree
  { const lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9); for (const t of tips) { lo.min(t); hi.max(t); } crownC.addVectors(lo, hi).multiplyScalar(0.5); crownR.subVectors(hi, lo).multiplyScalar(0.5).addScalar(lf.rad * 0.8); crownR.y = Math.max(crownR.y, 0.8); }
  for (const tp of tips) { const bl = S.bloom && r() < S.bloom.frac && tp.y > crownC.y - crownR.y * 0.2; leafCluster(leaves, tp, lf.rad * (0.8 + r() * 0.5), per, lsz, lf.tile, lf.tint, crownC, crownR, r); if (bl) leafCluster(leaves, tp, lf.rad * 1.15, Math.ceil(per * 0.8), lsz * 0.8, lf.tile, S.bloom.tint, crownC, crownR, r); }
  // loose outer foliage closes the gaps between limbs, denser on top and broken up by noise so the outline stays uneven
  for (let k = 0, n = Math.round((S.shell || 0) * lq); k < n; k++) { const u = lerp(-0.45, 1, Math.pow(r(), 0.8)), th = r() * PI * 2, sq = Math.sqrt(1 - u * u), rr = 0.62 + 0.26 * r() + 0.16 * Math.sin(th * 3 + u * 4 + seed); leafCluster(leaves, new V3(crownC.x + Math.cos(th) * sq * crownR.x * rr, crownC.y + u * crownR.y * rr, crownC.z + Math.sin(th) * sq * crownR.z * rr), lf.rad * 0.5, 3, lsz, lf.tile, lf.tint, crownC, crownR, r); }
  // banyan aerial roots
  if (S.roots) for (let k = 0; k < S.roots; k++) { const tp = tips[Math.floor(r() * tips.length)]; if (!tp || tp.y < 2.5) continue; bark.push(tube([tp.clone(), new V3(tp.x, tp.y * 0.5, tp.z), new V3(tp.x + (r() - 0.5) * 0.3, 0, tp.z + (r() - 0.5) * 0.3)], [0.03, 0.05, 0.09], 4, S.bark)); }
  return assemble(bark, leaves);
}
const SPECIES = {
  neem: { trunk: { h: 3.4, r: 0.3, lean: 0.25, crook: 0.2 }, along: 0.62, belly: 0.5, scaffold: [5, 6], spread: 0.85, up: 0.25, ratio: [0.72, 0.58], taper: 0.55, levels: 2, shell: 26, leaf: { size: 1.35, tile: 0, per: 7, rad: 0.95, tint: C('#8bb558') }, bark: C('#6a5542'), crown: { y: 5.0, rx: 3.6, ry: 2.4 } },
  mango: { trunk: { h: 2.6, r: 0.4, lean: 0.15, crook: 0.12 }, along: 0.6, belly: 0.4, scaffold: [5, 7], spread: 0.95, up: 0.22, ratio: [0.9, 0.55], taper: 0.55, levels: 2, shell: 44, leaf: { size: 1.45, tile: 0, per: 8, rad: 1.05, tint: C('#7d9a4c') }, bark: C('#4f4234'), crown: { y: 4.4, rx: 4.0, ry: 2.8 } },
  // poplar / eucalyptus: branches all the way up a tall pale stem
  tall: { trunk: { h: 11.5, r: 0.2, lean: 0.07, crook: 0.05 }, along: 0.3, belly: 0.35, scaffold: [12, 14], spread: 0.55, up: 0.75, ratio: [0.19, 0.55], taper: 0.3, levels: 2, shell: 18, leaf: { size: 1.25, tile: 0, per: 3, rad: 0.7, tint: C('#97b868') }, bark: C('#d6ccb8'), crown: { y: 9.0, rx: 2.0, ry: 3.4 } },
  banyan: { trunk: { h: 3.6, r: 0.75, lean: 0.1, crook: 0.1 }, trunks: 3, scaffold: [5, 7], spread: 1.2, up: 0.05, ratio: [1.0, 0.55], taper: 0.5, levels: 2, roots: 18, shell: 60, leaf: { size: 1.7, tile: 0, per: 8, rad: 1.3, tint: C('#84a254') }, bark: C('#7d6e5a'), crown: { y: 6.0, rx: 7.0, ry: 2.8 } },
  khejri: { trunk: { h: 2.6, r: 0.2, lean: 0.5, crook: 0.4 }, scaffold: [3, 5], spread: 1.0, up: 0.12, ratio: [0.7, 0.6], taper: 0.5, levels: 2, shell: 12, leaf: { size: 1.35, tile: 1, per: 7, rad: 0.85, tint: C('#a9b26c') }, bark: C('#5a4634'), crown: { y: 3.4, rx: 2.8, ry: 1.0 } },
  babool: { trunk: { h: 2.2, r: 0.18, lean: 0.4, crook: 0.3 }, scaffold: [4, 5], spread: 1.1, up: 0.06, ratio: [0.85, 0.6], taper: 0.5, levels: 2, shell: 16, leaf: { size: 1.35, tile: 1, per: 7, rad: 0.85, tint: C('#8ea05c') }, bark: C('#3e3226'), crown: { y: 3.0, rx: 3.2, ry: 0.8 } },
  forest: { trunk: { h: 8.5, r: 0.4, lean: 0.12, crook: 0.1 }, along: 0.55, belly: 0.55, scaffold: [6, 8], spread: 0.85, up: 0.3, ratio: [0.4, 0.55], taper: 0.45, levels: 2, shell: 40, leaf: { size: 1.75, tile: 0, per: 7, rad: 1.25, tint: C('#83a552') }, bark: C('#6a5a48'), crown: { y: 9.0, rx: 4.4, ry: 3.4 } },
  // sal: tall clean stem, dense dark oval crown; the forest tree of the foothills and Chota Nagpur
  sal: { trunk: { h: 11.5, r: 0.3, lean: 0.06, crook: 0.06 }, along: 0.5, belly: 0.4, scaffold: [6, 7], spread: 0.68, up: 0.45, ratio: [0.27, 0.55], taper: 0.4, levels: 2, shell: 26, leaf: { size: 1.7, tile: 0, per: 5, rad: 1.1, tint: C('#7a9a4a') }, bark: C('#5b4a3c'), crown: { y: 10, rx: 3, ry: 3.6 } },
  // teak: pale straight stem, open crown of very large leaves, yellowing in the dry months
  teak: { trunk: { h: 10, r: 0.23, lean: 0.12, crook: 0.1 }, along: 0.55, belly: 0.5, scaffold: [5, 6], spread: 0.72, up: 0.35, ratio: [0.3, 0.52], taper: 0.42, levels: 2, shell: 14, leaf: { size: 1.95, tile: 0, per: 4, rad: 1.15, tint: C('#93ab50') }, bark: C('#a39278'), crown: { y: 9, rx: 3, ry: 3 } },
  // rainforest giant: buttress-thick pale trunk under a broad, layered dark crown
  jungle: { trunk: { h: 13, r: 0.5, lean: 0.08, crook: 0.08 }, along: 0.6, belly: 0.55, scaffold: [6, 8], spread: 0.98, up: 0.22, ratio: [0.38, 0.55], taper: 0.45, levels: 2, shell: 44, leaf: { size: 2.1, tile: 0, per: 5, rad: 1.5, tint: C('#668f42') }, bark: C('#8d8272'), crown: { y: 13, rx: 5.4, ry: 3.6 } },
  sheesham: { trunk: { h: 5.8, r: 0.25, lean: 0.25, crook: 0.2 }, along: 0.45, belly: 0.4, scaffold: [6, 7], spread: 0.78, up: 0.35, ratio: [0.48, 0.55], taper: 0.45, levels: 2, shell: 18, leaf: { size: 1.5, tile: 1, per: 6, rad: 0.95, tint: C('#89af52') }, bark: C('#5d4c3b'), crown: { y: 6, rx: 3, ry: 2.6 } },
  rubber: { trunk: { h: 9.5, r: 0.15, lean: 0.1, crook: 0.07 }, along: 0.6, belly: 0.4, scaffold: [5, 6], spread: 0.6, up: 0.55, ratio: [0.3, 0.5], taper: 0.4, levels: 2, shell: 12, leaf: { size: 1.6, tile: 0, per: 5, rad: 1.0, tint: C('#86ae50') }, bark: C('#b9ac96'), crown: { y: 9, rx: 2.4, ry: 2.8 } },
  // palash, the flame of the forest: crooked, few leaves, orange blossom
  palash: { trunk: { h: 3.8, r: 0.24, lean: 0.5, crook: 0.42 }, along: 0.55, belly: 0.5, scaffold: [4, 5], spread: 0.88, up: 0.2, ratio: [0.62, 0.55], taper: 0.5, levels: 2, shell: 8, bloom: { frac: 0.6, tint: C('#ff5a1c') }, leaf: { size: 1.4, tile: 0, per: 5, rad: 0.9, tint: C('#95a458') }, bark: C('#6f6252'), crown: { y: 4.4, rx: 2.8, ry: 1.8 } },
  oak: { trunk: { h: 5.2, r: 0.36, lean: 0.3, crook: 0.28 }, along: 0.5, belly: 0.45, scaffold: [6, 7], spread: 0.95, up: 0.2, ratio: [0.6, 0.55], taper: 0.5, levels: 2, shell: 34, leaf: { size: 1.45, tile: 0, per: 6, rad: 1.05, tint: C('#6c8248') }, bark: C('#57493b'), crown: { y: 6, rx: 3.6, ry: 2.6 } },
  rhodo: { trunk: { h: 3.8, r: 0.24, lean: 0.4, crook: 0.35 }, along: 0.5, belly: 0.4, scaffold: [5, 6], spread: 0.85, up: 0.2, ratio: [0.55, 0.55], taper: 0.5, levels: 2, shell: 18, bloom: { frac: 0.4, tint: C('#e0203c') }, leaf: { size: 1.3, tile: 0, per: 6, rad: 0.9, tint: C('#5f7e44') }, bark: C('#6a4c3c'), crown: { y: 4.2, rx: 2.4, ry: 1.8 } },
  // casuarina: feathery grey-green spire of the coastal shelter belts
  casuarina: { trunk: { h: 12, r: 0.16, lean: 0.06, crook: 0.05 }, along: 0.2, belly: 0.2, scaffold: [12, 14], spread: 0.75, up: 0.3, ratio: [0.17, 0.5], taper: 0.25, levels: 2, shell: 14, leaf: { size: 1.35, tile: 3, per: 4, rad: 0.75, tint: C('#8b9f70') }, bark: C('#6b5a4c'), crown: { y: 8, rx: 1.9, ry: 4.4 } },
  // chir pine: tall reddish stem, bare below, tufts of long needles above
  chir: { trunk: { h: 14, r: 0.28, lean: 0.08, crook: 0.06 }, along: 0.52, belly: 0.25, scaffold: [11, 13], spread: 1.02, up: 0.28, ratio: [0.18, 0.5], taper: 0.3, levels: 2, shell: 8, leaf: { size: 1.35, tile: 3, per: 6, rad: 0.65, tint: C('#7d9a5c') }, bark: C('#75594a'), crown: { y: 11, rx: 2.6, ry: 3.8 } },
  // false ashoka: the slender dark green spire planted in rows at stations, schools and offices
  ashoka: { trunk: { h: 8.2, r: 0.12, lean: 0.03, crook: 0.03 }, along: 0.1, belly: 0.12, scaffold: [17, 19], spread: 1.2, up: -0.1, droop: 0.8, ratio: [0.095, 0.5], taper: 0.25, levels: 1, shell: 14, leaf: { size: 0.95, tile: 0, per: 5, rad: 0.5, tint: C('#6d9248') }, bark: C('#6a5a48'), crown: { y: 4.6, rx: 0.9, ry: 3.9 } },
  // flame tree: flat feathery umbrella with orange-red bloom on the upper boughs
  gulmohar: { trunk: { h: 2.9, r: 0.27, lean: 0.35, crook: 0.25 }, scaffold: [5, 6], spread: 1.08, up: 0.12, ratio: [0.95, 0.6], taper: 0.5, levels: 2, shell: 24, bloom: { frac: 0.42, tint: C('#ff6a2c') }, leaf: { size: 1.45, tile: 1, per: 7, rad: 0.95, tint: C('#93c15c') }, bark: C('#8a7a66'), crown: { y: 4.4, rx: 4.0, ry: 1.4 } },
};
const VARIANTS = 2;
// a pool of seeds so every variant differs in skeleton, size and colour
function speciesVariant(kind, v) {
  const sp = SPECIES[kind], r = rng(kind.length * 131 + v * 977), k = 0.85 + r() * 0.3;
  const spec = { ...sp, trunk: { ...sp.trunk, h: sp.trunk.h * k }, leaf: { ...sp.leaf, tint: sp.leaf.tint.clone().offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.08, (r() - 0.5) * 0.06) } };
  return growTree(spec, kind.length * 7 + v * 101 + 3);
}
export const TREES = {};
export function initTrees() {
  if (TREES.neem) return TREES;
  const barkC = C('#5a4634');
  const v = (x, y, z) => new V3(x, y, z);
  // coconut palm: curved ringed trunk, drooping fronds, coconuts
  {
    const b = [], l = [], pts = [v(0, 0, 0), v(0.35, 3, 0), v(1.0, 6.2, 0.2), v(1.5, 9.0, 0.3)];
    for (let i = 0; i < 3; i++) b.push(limb(pts[i], pts[i + 1], 0.24 - i * 0.03, 0.21 - i * 0.03, C('#8a7a5e'), 8));
    const top = pts[3];
    for (let k = 0; k < 18; k++) { const old = k % 3 === 0; l.push(frond(top, (k / 18) * PI * 2 + (k % 2) * 0.2, 3.5 + (k % 4) * 0.35, old ? 2.3 : 0.7 + (k % 2) * 0.6, C(old ? '#a8a45c' : k % 2 ? '#a2bd62' : '#8fae54'), 40 + k)); }
    for (let k = 0; k < 5; k++) { const a = k * 1.3; const g = paint(new THREE.SphereGeometry(0.16, 6, 4), C('#6b5a22')); g.translate(top.x + Math.cos(a) * 0.3, top.y - 0.3, top.z + Math.sin(a) * 0.3); b.push(trunkUV(g.toNonIndexed())); }
    TREES.palm = assemble(b, l);
  }
  // areca: a dozen metres of stem no thicker than an arm, with a small tuft on top
  TREES.areca = [0, 1].map((n) => { const b = [], l = [], lean = 0.25 + n * 0.3, top = v(lean, 10.5 + n * 1.8, 0.1); b.push(limb(v(0, 0, 0), v(lean * 0.4, top.y * 0.5, 0), 0.1, 0.085, C('#a49a7e'), 6), limb(v(lean * 0.4, top.y * 0.5, 0), top, 0.085, 0.075, C('#9aa06c'), 6), limb(top, v(top.x, top.y + 0.8, top.z), 0.1, 0.07, C('#7f9a4a'), 6));
    for (let k = 0; k < 9; k++) l.push(frond(v(top.x, top.y + 0.7, top.z), (k / 9) * PI * 2 + n, 1.9 + (k % 3) * 0.2, k % 3 === 0 ? 1.7 : 0.6 + (k % 2) * 0.5, C(k % 2 ? '#8fae54' : '#7f9f4a'), 90 + k + n * 20)); return assemble(b, l); });
  // palmyra (toddy) palm: thick dark column, stiff round head of fan leaves over a skirt of dead ones
  TREES.palmyra = [0, 1].map((n) => { const b = [], l = [], H = 9 + n * 2.2, top = v(0.2, H, 0); b.push(limb(v(0, 0, 0), v(0.05, 1.2, 0), 0.42, 0.29, C('#4c443a'), 8), limb(v(0.05, 1.2, 0), top, 0.29, 0.25, C('#5d5447'), 8));
    for (let k = 0; k < 26; k++) { const f = k / 25, dead = k < 6; l.push(frond(v(top.x, H + 0.15 + f * 0.35, 0), k * 2.4, 1.75 + (k % 3) * 0.15, lerp(2.6, -1.5, f), C(dead ? '#a08a5a' : k % 2 ? '#7e9a52' : '#8ca85c'), 140 + k + n * 40)); } return assemble(b, l); });
  // bamboo clump: arching culms with long leaves near the tops
  {
    const b = [], l = [], r = rng(12);
    for (let k = 0; k < 16; k++) { const a = r() * PI * 2, lean = 0.08 + r() * 0.18, h = 7 + r() * 4; const base = v(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), tip = v(Math.cos(a) * (0.5 + h * lean * 1.8), h, Math.sin(a) * (0.5 + h * lean * 1.8)); const mid = base.clone().lerp(tip, 0.5).add(v(0, 0.4, 0)); b.push(limb(base, mid, 0.06, 0.05, C('#8a9a4a'), 5), limb(mid, tip, 0.05, 0.025, C('#8a9a4a'), 5)); l.push(...canopy(tip.x * 0.92, h * 0.78, tip.z * 0.92, 1.25, 2.3, 1.25, 13, 1.7, 3, C('#a9bd64'), 60 + k)); }
    TREES.bamboo = assemble(b, l);
  }
  // Himalayan deodar & snow-dusted alpine cedar: straight furrowed trunk + tiered downward-draped conical needle whorls
  const deodar = (seed, snowy) => {
    const r2 = rng(seed), H = 10.5 + r2() * 2.5, b = [limb(v(0, 0, 0), v((r2() - 0.5) * 0.25, H, (r2() - 0.5) * 0.25), 0.32, 0.06, C('#4a3525'), 8)], l = [];
    const tiers = 7, snowC = C('#edf4fb'), greenC = C('#4e7a4c'), deepC = C('#3f6942');
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1), y = lerp(2.8, H - 0.6, f), rad = lerp(2.7, 0.55, Math.pow(f, 0.88));
      const branches = Math.max(4, Math.round(lerp(7, 4, f)));
      for (let k = 0; k < branches; k++) {
        const a = (k / branches) * PI * 2 + t * 0.7;
        b.push(limb(v(0, y, 0), v(Math.cos(a) * rad * 0.85, y - 0.45 * (1 - f * 0.6), Math.sin(a) * rad * 0.85), 0.08 * (1 - f * 0.5), 0.025, C('#4a3525'), 4));
      }
      l.push(...canopy(0, y - 0.15, 0, rad, 0.75 * (1 - f * 0.35), rad, Math.round(lerp(68, 22, f)), lerp(1.05, 0.68, f), 3, t % 2 ? greenC : deepC, seed * 31 + t, { flat: 0.45, droop: 0.28 }));
      if (snowy) l.push(...canopy(0, y + 0.12, 0, rad * 0.88, 0.42 * (1 - f * 0.3), rad * 0.88, Math.round(lerp(42, 16, f)), lerp(0.95, 0.62, f), 3, snowC, seed * 53 + t + 7, { flat: 0.6, droop: 0.22 }));
    }
    if (snowy) l.push(...canopy(0, H + 0.35, 0, 0.42, 0.75, 0.42, 14, 0.62, 3, snowC, seed * 71));
    return assemble(b, l);
  };
  TREES.pine = [deodar(101, false), deodar(203, false)];
  TREES.snowpine = [deodar(307, true), deodar(409, true)];
  // banana clump: soft green stems with big arching blades, near homes and wet corners
  const banana = (seed) => { const r = rng(seed), b = [], l = []; for (let k = 0; k < 4; k++) { const a0 = r() * PI * 2, bx = Math.cos(a0) * (k ? 0.9 : 0), bz = Math.sin(a0) * (k ? 0.9 : 0), h = 1.5 + r() * 1.3; b.push(limb(v(bx, 0, bz), v(bx + (r() - 0.5) * 0.3, h, bz + (r() - 0.5) * 0.3), 0.14, 0.08, C('#a3ab6a'), 6));
    for (let j = 0; j < 7; j++) { const a = j * 2.4 + r(), L = 1.7 + r() * 0.9, up = 0.9 + r() * 0.5, g = new THREE.PlaneGeometry(L, 0.55, 5, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + L / 2, t = x / L, w = p.getY(i) * Math.sin(Math.min(1, t * 1.02 + 0.04) * PI) * 1.25; p.setXYZ(i, x * 0.86, up * t * 1.6 - 1.9 * t * t + Math.abs(w) * 0.35, w); } g.rotateY(a); g.translate(bx, h - 0.1, bz); g.computeVertexNormals(); const nm = g.attributes.normal; for (let i = 0; i < nm.count; i++) if (nm.getY(i) < 0) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i)); const c = C(j % 5 === 4 ? '#c9bf74' : '#a8d46a').multiplyScalar(0.85 + r() * 0.3); l.push(trunkUV(paint(g, c).toNonIndexed())); } } return assemble(b, l); };
  TREES.banana = [banana(71), banana(74)];
  // shrubs: a few stems with leaf clumps (two variants each)
  const bush = (tint, tile, seed, h, bloom) => { const r = rng(seed), b = [], l = []; for (let k = 0; k < 5; k++) { const a2 = r() * PI * 2, t = v(Math.cos(a2) * 0.5 * r(), h * (0.6 + r() * 0.5), Math.sin(a2) * 0.5 * r()); b.push(tube([v(0, 0, 0), v(t.x * 0.5, t.y * 0.5, t.z * 0.5), t], [0.05, 0.035, 0.02], 4, barkC)); leafCluster(l, t, 0.6 + r() * 0.3, 8, 1.0, tile, tint, v(0, h * 0.7, 0), v(1.2, h * 0.6, 1.2), r); if (bloom) leafCluster(l, t, 0.8, 6, 0.8, tile, bloom, v(0, h * 0.7, 0), v(1.2, h * 0.6, 1.2), r); } return assemble(b, l); };
  TREES.shrub = [bush(C('#93b45c'), 0, 10, 1.15), bush(C('#7f9f50'), 0, 13, 0.95)];
  TREES.dryshrub = [bush(C('#b0ab70'), 1, 11, 0.95), bush(C('#9c9862'), 1, 14, 0.75)];
  // bougainvillea and lantana: colour along fences, stations and road edges all year round
  TREES.bougain = [bush(C('#8fae5a'), 0, 17, 1.5, C('#f0469c')), bush(C('#8fae5a'), 0, 19, 1.3, C('#ff8a4a'))];
  // branching species replace the old single-canopy builds; palm and bamboo keep their dedicated builders
  for (const k of Object.keys(SPECIES)) TREES[k] = Array.from({ length: VARIANTS }, (_, i) => speciesVariant(k, i));
  for (const k of Object.keys(TREES)) if (!Array.isArray(TREES[k])) TREES[k] = [TREES[k]];
  return TREES;
}
const shadeOnly = (r, o, c, sc, g) => { const s = g.userData.shade, u = o.userData; if (s) g.setDrawRange(s[0], s[1]); if (u.shadeN !== undefined) { u.allN = o.count; o.count = Math.min(o.count, u.shadeN); } };
const treeOnly = (r, o, c, sc, g) => { const s = g.userData.shade, u = o.userData; if (s) g.setDrawRange(0, s[2]); if (u.allN !== undefined) { o.count = u.allN; u.allN = undefined; } };
export function treeMesh(kind, count, variant = 0, lod = false) {
  const vs = TREES[kind], M = mats(), im = new THREE.InstancedMesh(vs[variant % vs.length], lod ? M.leafLod : M.leaf, count);
  im.customDepthMaterial = M.depth; im.castShadow = true; im.receiveShadow = true;
  im.onBeforeShadow = shadeOnly; im.onAfterShadow = treeOnly;
  return im;
}
export function treeVariants(kind) { return (TREES[kind] || []).length; }
/* ---------------- far LOD: crossed-billboard impostors rendered from the real trees ---------------- */
let RENDERER = null, IMP = null;
export function setTreeRenderer(r) { RENDERER = r; }
function impostorAtlas() {
  if (IMP || !RENDERER) return IMP;
  initTrees();
  const cells = []; for (const k of Object.keys(TREES)) TREES[k].forEach((g, v) => cells.push([k, v, g]));
  const C0 = 256, cols = 8, rows = Math.ceil(cells.length / cols), W = C0 * cols, H = C0 * rows;
  const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true });
  rt.texture.generateMipmaps = true; rt.texture.minFilter = THREE.LinearMipmapLinearFilter; rt.texture.magFilter = THREE.LinearFilter;
  const scene = new THREE.Scene(), mat = new THREE.MeshBasicMaterial({ map: leafAtlas(), vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide });
  const prevRT = RENDERER.getRenderTarget(), prevCol = RENDERER.getClearColor(new THREE.Color()), prevA = RENDERER.getClearAlpha(), prevSc = RENDERER.getScissorTest();
  rt.viewport.set(0, 0, W, H); rt.scissor.set(0, 0, W, H); rt.scissorTest = false; RENDERER.setRenderTarget(rt); RENDERER.setClearColor(0x2e3d22, 0); RENDERER.clear();
  IMP = { mat: new THREE.MeshStandardMaterial({ map: rt.texture, color: 0xffffff, alphaTest: 0.34, side: THREE.FrontSide, roughness: 0.85, emissive: 0x070b04 }), rt, geo: {}, cell: {} };
  cells.forEach(([k, v, g], i) => {
    g.computeBoundingBox(); const bb = g.boundingBox, w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 1.04, h = bb.max.y * 1.03;
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -50, 50); cam.position.set(0, 0, 20); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const m = new THREE.Mesh(g, mat); scene.add(m);
    const cx = (i % cols) * C0, cy = Math.floor(i / cols) * C0; // cell viewport on the render target itself: renderer.setViewport() would be scaled by the screen pixel ratio
    rt.viewport.set(cx, cy, C0, C0); rt.scissor.set(cx, cy, C0, C0); rt.scissorTest = true; RENDERER.setRenderTarget(rt); RENDERER.render(scene, cam); scene.remove(m);
    // two crossed quads, normals tilted up so the far canopy shades softly
    const u0 = cx / W, u1 = (cx + C0) / W, v0 = cy / H, v1 = (cy + C0) / H, parts = [];
    for (const ry of [0, PI / 2, PI, PI * 1.5]) { const q = new THREE.PlaneGeometry(w, h); q.translate(0, h / 2, 0); const uv = q.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) ? u1 : u0, uv.getY(j) ? v1 : v0); const nm = q.attributes.normal; for (let j = 0; j < nm.count; j++) nm.setXYZ(j, 0, 0.985, 0.17); q.rotateY(ry); parts.push(q); }
    const geo = mergeGeometries(parts); geo.userData.shared = true; geo.computeBoundingSphere(); (IMP.geo[k] ||= [])[v] = geo; (IMP.cell[k] ||= [])[v] = [u0, v0, u1 - u0, v1 - v0, w, h];
  });
  { const gl = RENDERER.getContext(), P = RENDERER.properties.get(rt); if (P.__webglDepthbuffer && !Array.isArray(P.__webglDepthbuffer)) { gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null); gl.deleteRenderbuffer(P.__webglDepthbuffer); P.__webglDepthbuffer = undefined; rt.depthBuffer = false; } }
  rt.scissorTest = false; rt.viewport.set(0, 0, W, H); RENDERER.setScissorTest(prevSc); RENDERER.setRenderTarget(prevRT); RENDERER.setClearColor(prevCol, prevA); RENDERER.setViewport(0, 0, RENDERER.domElement.width / RENDERER.getPixelRatio(), RENDERER.domElement.height / RENDERER.getPixelRatio());
  IMP.mat.color.setScalar(1.1); IMP.mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + NATURAL_GREEN); }; IMP.mat.customProgramCacheKey = () => 'imp'; mat.dispose();
  // one shared unit cross for mixed woods: each instance picks its own atlas cell, so a whole chunk of forest is one draw
  { const parts = []; for (const ry of [0, PI / 2, PI, PI * 1.5]) { const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0); const nm = q.attributes.normal; for (let j = 0; j < nm.count; j++) nm.setXYZ(j, 0, 0.985, 0.17); q.rotateY(ry); parts.push(q); } IMP.unit = mergeGeometries(parts);
    IMP.woods = IMP.mat.clone(); IMP.woods.onBeforeCompile = (sh) => { // aNear 1: stands in for a real tree and dissolves out as that tree dissolves in
      sh.uniforms.uTreeLod = TREE_LOD; sh.uniforms.uNightL = NIGHT_U;
      sh.vertexShader = 'attribute vec4 aCell; attribute float aNear; uniform vec3 uTreeLod; varying float vLod, vEdge;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = aCell.xy + uv * aCell.zw;')
        // lit as the round crown it stands for: bright on the sun's side, dark against the light, same as the real tree
        .replace('#include <defaultnormal_vertex>', `vec3 bc = instanceMatrix[3].xyz; vec2 toCam = normalize(cameraPosition.xz - bc.xz + 1e-4); vec3 across = mat3(instanceMatrix) * vec3(position.x, 0.0, position.z);
  vec3 crown = vec3(toCam.x, 0.0, toCam.y) * 0.34 + normalize(across) * 0.7 + vec3(0.0, position.y * 1.5 - 0.42, 0.0); vec3 transformedNormal = normalMatrix * crown;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n float td = distance(instanceMatrix[3].xz, cameraPosition.xz); float wr = aNear > 1.5 ? ${WOOD_LOD.toFixed(2)} : 1.0; vLod = min(aNear, 1.0) * (1.0 - smoothstep(uTreeLod.x * wr, uTreeLod.y * wr, td)); vEdge = 1.0 - smoothstep(uTreeLod.z * 0.86, uTreeLod.z, td); if (vLod >= 1.0 || vEdge <= 0.0) transformed *= 0.0;`);
      sh.fragmentShader = 'varying float vLod, vEdge;\n' + DITHER + sh.fragmentShader.replace('#include <map_fragment>', 'float dz = ign(gl_FragCoord.xy); if (dz < vLod || dz >= vEdge) discard;\n#include <map_fragment>').replace('#include <color_fragment>', '#include <color_fragment>\n' + NATURAL_GREEN)
        .replace('#include <lights_fragment_end>', sunThrough(0.22) + LEAF_SHINE).replace('#include <emissivemap_fragment>', selfGlow(0.03)); sh.fragmentShader = 'uniform float uNightL;\n' + sh.fragmentShader; }; IMP.woods.customProgramCacheKey = () => 'woods3'; }
  return IMP;
}
// items: [kind, variant, Matrix4, near] (near: a real tree takes over close to the camera)
export function woodsMesh(items) {
  const A = impostorAtlas(); if (!A || !items.length) return null;
  const g = A.unit.clone(), cells = new Float32Array(items.length * 4), near = new Float32Array(items.length), im = new THREE.InstancedMesh(g, A.woods, items.length), sc = new THREE.Matrix4(), m = new THREE.Matrix4();
  items.forEach(([k, v, mm, nr], i) => { near[i] = +nr || 0; const c = A.cell[k][v % A.cell[k].length]; cells.set(c.slice(0, 4), i * 4); im.setMatrixAt(i, m.multiplyMatrices(mm, sc.makeScale(c[4], c[5], c[4]))); });
  g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 4)); g.setAttribute('aNear', new THREE.InstancedBufferAttribute(near, 1)); im.castShadow = false; im.receiveShadow = false; return im;
}
// Trees standing singly in towns, yards and villages: real ones near the camera, stand-ins that dissolve over farther out,
// and one draw for all of the stand-ins. list: [x, y, z, kind, scale, turn]. Leaves the near sets in g.userData.lods.
export function plantTrees(g, list, tint) {
  initTrees(); const by = new Map(), far = [], cols = [], q = new THREE.Quaternion(), up = new V3(0, 1, 0), lods = (g.userData.lods ||= []);
  list.forEach(([x, y, z, kind, k, turn], i) => { const nv = treeVariants(kind), v = i % nv, m = new THREE.Matrix4().compose(new V3(x, y - 0.1, z), q.setFromAxisAngle(up, turn ?? i * 2.4), new V3(k, k, k)), c = tint ? tint(i, kind).clone() : new THREE.Color(1, 1, 1), key = kind + ':' + v; if (!by.has(key)) by.set(key, [kind, v, [], []]); const b = by.get(key); b[2].push(m); b[3].push(c); far.push([kind, v, m, 1]); cols.push(c); });
  for (const [kind, v, mm, cc] of by.values()) { const s = new NearSet(treeMesh(kind, mm.length, v, true), mm, cc); lods.push(s); g.add(s.im); }
  const im = woodsMesh(far); if (im) { cols.forEach((c, i) => im.setColorAt(i, c)); im.computeBoundingSphere(); g.add(im); }
}
/* ---------------- per-instance level of detail ---------------- */
// A set of instances of which only those within reach are drawn. The list is refreshed on the CPU as the camera moves,
// so a tree or rock costs its full geometry only while it can be seen at full detail.
export class NearSet {
  // mats: Matrix4[], cols: Color[], reach(i): metres added to the shared range for item i; inside false = draw those beyond
  constructor(im, mats, cols, reach = null, inside = true, max = null, scale = null) {
    this.scale = scale; // share of the range for item i
    const n = mats.length; this.im = im; this.n = n; this.m = new Float32Array(n * 16); this.c = new Float32Array(n * 3); this.reach = reach; this.inside = inside; this.max = max; this.sel = new Int32Array(n); this.k = -1; this.r = im.geometry.boundingSphere ? im.geometry.boundingSphere.radius + im.geometry.boundingSphere.center.length() : 8;
    mats.forEach((mm, i) => { mm.toArray(this.m, i * 16); cols[i].toArray(this.c, i * 3); }); im.setColorAt(0, cols[0]); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; im.boundingSphere = new THREE.Sphere(); im.userData.lodSet = this;
  }
  // H: the panorama of cull.js; trees behind houses and ridges are left out, near ones stay for their shadow
  update(x, z, range, H = null) {
    const { m, n, sel, im } = this; let k = 0, changed = false; if (H && !this.hh) { const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; this.hh = b.max.y; this.hw = Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z)); }
    for (let i = 0; i < n; i++) { const dx = m[i * 16 + 12] - x, dz = m[i * 16 + 14] - z, d2 = dx * dx + dz * dz, R = (range + (this.reach ? this.reach[i] : 0)) * (this.scale ? this.scale[i] : 1); if ((d2 < R * R) !== this.inside || (this.max && d2 > this.max[i] * this.max[i])) continue; if (H && d2 > 22500) { const a = i * 16, s = Math.hypot(m[a], m[a + 1], m[a + 2]), t = Math.hypot(m[a + 4], m[a + 5], m[a + 6]); if (H.ball(m[a + 12], m[a + 14], this.hw * s, m[a + 13] + this.hh * t)) continue; } if (sel[k] !== i) { sel[k] = i; changed = true; } k++; }
    if (!changed && k === this.k) return; this.k = k; im.count = k; im.visible = k > 0; if (!k) return;
    // nearest first: whatever stands behind is then rejected by depth instead of being shaded and painted over
    const ord = (this.ord ||= []); ord.length = 0; for (let j = 0; j < k; j++) ord.push(sel[j]); const away = (i) => (m[i * 16 + 12] - x) ** 2 + (m[i * 16 + 14] - z) ** 2; ord.sort((p, q) => away(p) - away(q));
    const M = im.instanceMatrix.array, C1 = im.instanceColor.array; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, sm = 0;
    for (let j = 0; j < k; j++) { const a = ord[j] * 16, c = ord[j] * 3; for (let q = 0; q < 16; q++) M[j * 16 + q] = m[a + q]; C1[j * 3] = this.c[c]; C1[j * 3 + 1] = this.c[c + 1]; C1[j * 3 + 2] = this.c[c + 2]; const X = m[a + 12], Y = m[a + 13], Z = m[a + 14]; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; sm = Math.max(sm, Math.hypot(m[a], m[a + 1], m[a + 2]), Math.hypot(m[a + 4], m[a + 5], m[a + 6])); }
    // trees deep in a wood only shade other trees: they throw a shadow close by, those at its edge always
    im.userData.shadeN = k; if (this.deep) { let j = k; while (j > 0 && this.deep[ord[j - 1]] && away(ord[j - 1]) > 4900) j--; im.userData.shadeN = j; }
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.boundingSphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); im.boundingSphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + this.r * sm; im.userData.wsph = null; // moved bounds: the shadow pass measures again
  }
}
// draws only the plants of a stretch that are close enough to show: they are stored furthest-seen first
export function updateCover(cells, cam, k) {
  for (const c of cells) { const dx = cam.x - c.x, dz = cam.z - c.z, a = Math.max(0, Math.abs(dx * c.ch + dz * c.sh) - c.hl), b = Math.max(0, Math.abs(dz * c.ch - dx * c.sh) - c.hw), d = Math.sqrt(a * a + b * b) * k; let lo = 0, hi = c.far.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (c.far[mid] > d) lo = mid + 1; else hi = mid; } c.im.count = lo; c.im.visible = lo > 0; }
}
export function treeImpostor(kind, count, variant = 0) {
  const A = impostorAtlas(); if (!A || !A.geo[kind]) return null;
  const im = new THREE.InstancedMesh(A.geo[kind][variant % A.geo[kind].length], A.mat, count); im.castShadow = false; im.receiveShadow = false; return im;
}

/* ---------------- near detail: grass, flowers, crops, rocks ---------------- */
let DG = null;
function detailGeos() {
  if (DG) return DG;
  DG = {};
  const rock = (seed, detail) => { const r = rng(seed), g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal'); const g = mergeVertices(g0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.34 * noise2(x * 1.3 + seed, z * 1.3 + y * 1.9) + 0.12 * noise2(x * 4.1 + z * 2 + seed, y * 4.3 - z); p.setXYZ(i, x * k * 1.25, y * k * 0.72 - 0.12, z * k); } g.computeVertexNormals(); const c = paint(g, C('#ffffff')); const cc = c.attributes.color; for (let i = 0; i < cc.count; i++) { const y = p.getY(i), v = (0.62 + 0.38 * clamp(y * 1.4 + 0.45, 0, 1)) * (0.86 + 0.2 * noise2(p.getX(i) * 5, p.getZ(i) * 5) + r() * 0.08), moss = clamp(y * 1.2 - 0.15, 0, 0.3) * (0.5 + 0.5 * noise2(p.getX(i) * 2 + 4, p.getZ(i) * 2)); cc.setXYZ(i, v * (1 - moss * 0.4), v, v * (1 - moss * 0.7)); } c.userData.shared = true; return c; };
  DG.rock = rock(31, 3); DG.rockFar = rock(31, 1); for (const g of [DG.rock, DG.rockFar]) { g.computeBoundingSphere(); g.userData.shared = true; }
  return DG;
}
const REG_DETAIL = {
  punjab: { carpet: ['carpet', 2.2], grass: [['lush', 0.85], ['meadow', 0.4], ['tall', 0.06], ['weeds', 0.16], ['kans', 0.02]], flowers: [['flowersY', 0.06], ['flowersW', 0.05]], rockCol: '#8f8a7e', rocks: 0.001 },
  rajasthan: { carpet: ['carpetDry', 1.1], grass: [['dry', 0.7], ['meadow', 0.08], ['kans', 0.012]], flowers: [['flowersY', 0.01]], rockCol: '#b08a62', rocks: 0.004 },
  foothill: { carpet: ['carpet', 2.0], grass: [['lush', 1.0], ['meadow', 0.35], ['tall', 0.1], ['weeds', 0.22], ['kans', 0.03]], flowers: [['flowersW', 0.05], ['flowersY', 0.04], ['flowersP', 0.03]], rockCol: '#7b7c74', rocks: 0.005 },
  ghats: { carpet: ['carpet', 2.4], grass: [['lush', 1.3], ['tall', 0.14], ['meadow', 0.12], ['weeds', 0.4], ['kans', 0.014]], flowers: [['flowersW', 0.05], ['flowersP', 0.04], ['flowersR', 0.03]], rockCol: '#77736a', rocks: 0.005 },
  konkan: { carpet: ['carpet', 2.4], grass: [['lush', 1.35], ['tall', 0.16], ['meadow', 0.12], ['weeds', 0.4], ['kans', 0.012]], flowers: [['flowersW', 0.05], ['flowersR', 0.04], ['flowersY', 0.04]], rockCol: '#8f6552', rocks: 0.005 },
  kerala: { carpet: ['carpet', 2.6], grass: [['lush', 1.5], ['tall', 0.12], ['meadow', 0.12], ['weeds', 0.5], ['kans', 0.01]], flowers: [['flowersW', 0.06], ['flowersR', 0.05], ['flowersY', 0.04]], rockCol: '#8c6b58', rocks: 0.002 },
  coastal_tn: { carpet: ['carpet', 2.0], grass: [['meadow', 0.9], ['lush', 0.55], ['dry', 0.2], ['weeds', 0.2], ['kans', 0.02]], flowers: [['flowersY', 0.05], ['flowersR', 0.04]], rockCol: '#8e7c66', rocks: 0.003 },
  coastal_ap: { carpet: ['carpet', 2.2], grass: [['lush', 0.9], ['meadow', 0.75], ['tall', 0.14], ['weeds', 0.24], ['kans', 0.026]], flowers: [['flowersY', 0.05], ['flowersW', 0.04]], rockCol: '#8d7260', rocks: 0.003 },
  deccan: { carpet: ['carpet', 1.85], grass: [['meadow', 0.9], ['lush', 0.45], ['dry', 0.25], ['tall', 0.1], ['weeds', 0.16], ['kans', 0.024]], flowers: [['flowersY', 0.03], ['flowersW', 0.02]], rockCol: '#7c766f', rocks: 0.004 },
  bengal: { carpet: ['carpet', 2.5], grass: [['lush', 1.15], ['meadow', 0.65], ['tall', 0.18], ['weeds', 0.34], ['kans', 0.04]], flowers: [['flowersW', 0.06], ['flowersY', 0.05]], rockCol: '#787368', rocks: 0.001 },
  coalbelt: { carpet: ['carpetDry', 1.2], grass: [['dry', 0.55], ['meadow', 0.35], ['weeds', 0.1], ['kans', 0.022]], flowers: [['flowersY', 0.01]], rockCol: '#454341', rocks: 0.007 },
  assam: { carpet: ['carpet', 2.7], grass: [['lush', 1.35], ['tall', 0.28], ['meadow', 0.45], ['weeds', 0.45], ['kans', 0.045]], flowers: [['flowersW', 0.06], ['flowersP', 0.05], ['flowersY', 0.04]], rockCol: '#6f736b', rocks: 0.003 },
  himalaya: { carpet: ['carpet', 1.4], grass: [['lush', 0.55], ['dry', 0.35], ['meadow', 0.15], ['weeds', 0.12]], flowers: [['flowersW', 0.04], ['flowersP', 0.03]], rockCol: '#6f767c', rocks: 0.012 },
  gangetic: { carpet: ['carpet', 2.1], grass: [['lush', 0.8], ['meadow', 0.42], ['tall', 0.08], ['weeds', 0.18], ['kans', 0.034]], flowers: [['flowersY', 0.05], ['flowersW', 0.04]], rockCol: '#9a9280', rocks: 0.001 },
};
// ground cover follows the local soil and season
const COVER_TINT = { himalaya: [0.6, 0.72, 0.72], ghats: [0.84, 0.94, 0.84], konkan: [0.88, 0.96, 0.86], kerala: [0.8, 0.94, 0.8], assam: [0.8, 0.94, 0.8], coalbelt: [0.8, 0.78, 0.76], foothill: [0.85, 0.92, 0.86] };
const CROP_GEO = ['wheat', 'young', 'wheatGold', 'mustard', 'cane', null, 'wheat'];
// metres at which the last grass and the last crops have dissolved
const COVER_RANGE = { mobile: [110, 230], low: [100, 200], medium: [185, 350], high: [240, 520], ultra: [320, 540] };
// Builds the near-camera detail for one chunk. avoidNear(s,d) excludes track bed, platforms, roads, water.
export function* detailChunk(path, ground, region, s0, s1, seed, avoidNear, quality = 'high', out = new THREE.Group()) {
  const regEff = ground.route?.biomes ? dominantRegionAt(ground.route, (s0 + s1) / 2) : region;
  const G = detailGeos(), M = mats(), cfg = REG_DETAIL[regEff] || REG_DETAIL.punjab, r = rng(seed);
  const q = typeof quality === 'number' ? quality : quality === 'high' ? 1 : quality === 'medium' ? 0.45 : 0.16;
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v = new V3(), sc = new V3(), p = {};
  // every plant gets its own vanishing distance: the stand thins out gradually over a long stretch instead of ending at a line
  const land = ground.route && ground.route.land; // real country: the crops stand where the satellite saw them
  const RG = COVER_RANGE[(window.__gfx || {}).preset] || COVER_RANGE.high, CL = 40, nc = Math.max(1, Math.round((s1 - s0) / CL)), cells = Array.from({ length: nc }, () => ({ low: [], crop: [], tall: [] })), rocks = [], tintC = COVER_TINT[regEff] || [1, 1, 1];
  const place = (s, d) => { const y = ground.height(s, d); path.at(s, p); return v.set(p.x - Math.sin(p.h) * d, y - 0.03, p.z + Math.cos(p.h) * d); };
  const push = (key, s, d, k, yaw = r() * PI * 2, sy = k) => {
    place(s, d); eu.set(0, yaw, 0); qt.setFromEuler(eu); const K = COVER_KIND[key], crop = K.amp < 0;
    const range = crop ? RG[1] : RG[0] * (key.startsWith('carpet') ? 0.72 : key === 'kans' ? 1.5 : key === 'tall' ? 1.2 : 1), far = range * (0.42 + 0.58 * Math.pow(r(), 0.8)), w = r() - 0.5, b = 0.86 + r() * 0.26, rt = crop ? [1, 1, 1] : tintC;
    cells[clamp(Math.floor((s - s0) / (s1 - s0) * nc), 0, nc - 1)][K.geo].push({ m: m4.compose(v, qt, sc.set(k * K.w, sy * K.h, k * K.w)).toArray(), far, K, c: [b * (1 + w * 0.16) * rt[0] * K.tint[0], b * rt[1] * K.tint[1], b * (1 - w * 0.2) * rt[2] * K.tint[2]] });
  };
  const len = s1 - s0, area = (dmax) => len * dmax;
  // grass: dense along the line-side strip, thinning outward
  for (const [kind, dens] of cfg.grass) {
    const n = Math.round(area(85) * 2 * dens * 0.13 * q), clump = kind === 'kans' || kind === 'weeds' || kind === 'tall';
    for (let i = 0; i < n; i++) {
      if ((i & 191) === 191) yield;
      const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (4.9 + Math.pow(r(), 1.7) * 85);
      if (clump && noise2(s / 9 + dens * 7, d / 7) < 0.12) continue; // these grow in stands, not as an even sprinkle
      if (kind === 'kans' && Math.abs(d) < 7.5) continue;
      if (avoidNear(s, d)) continue;
      if (!land && (regEff === 'punjab' || regEff === 'gangetic') && Math.abs(d) > 17 && (kind === 'kans' || r() < 0.85)) { const f = ground.field(regEff, s, d); if (f && CROP_GEO[f.crop]) continue; }
      { const near = 1 - 0.3 * smooth(9, 5, Math.abs(d)); push(kind, s, d, (0.8 + r() * 0.55) * near, r() * PI * 2, (0.6 + r() * 0.6) * near); }
    }
  }
  yield;
  { const [kind, dens] = cfg.carpet, n = Math.round(len * 38 * 2 * dens * 0.17 * q);
    for (let i = 0; i < n; i++) { if ((i & 191) === 191) yield; const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (4.85 + Math.pow(r(), 1.3) * 38); if (avoidNear(s, d)) continue; if (!land && (regEff === 'punjab' || regEff === 'gangetic') && Math.abs(d) > 17) { const f = ground.field(regEff, s, d); if (f && CROP_GEO[f.crop]) continue; } push(kind, s, d, .9+r()*.5,r()*PI*2,.6+r()*.6); } }
  for (const [kind, dens] of cfg.flowers) { const n = Math.round(area(60) * 2 * dens * 0.11 * q); yield; for (let i = 0; i < n; i++) { const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (5.2 + Math.pow(r(), 1.5) * 60); if (!avoidNear(s, d)) push(kind, s, d, 0.8 + r() * 0.5); } }
  yield;
  if (land && q > 0.15) { const dmax = q >= 0.9 ? 62 : 40; let n = 0;
    for (const side of [-1, 1]) for (let s = Math.ceil(s0 / 1.55) * 1.55; s < s1; s += 1.55) { if ((++n % 10) === 0) yield;
      for (let ad = 17.5; ad < dmax; ad += 1.15) { const d = side * ad, w = path.world(s, d, 0), c = land.crop(w.x, w.z); if (typeof c !== 'string' || land.taking(s, d, w.x, w.z)) continue; if (r() > q * (c === 'cane' ? 0.8 : c === 'wheatGold' ? 0.5 : 1)) continue; const ky = 0.85 + r() * 0.3; push(c, s + (r() - 0.5) * 0.7, d + (r() - 0.5) * 0.5, ky * clamp(1 / Math.sqrt(q), 1, 1.6), r() * PI * 2, ky); } } }
  // crops in rows, matching the painted fields (Punjab & Gangetic plains)
  if (!land && (regEff === 'punjab' || regEff === 'gangetic') && q > 0.15) {
    const dmax = q >= 0.9 ? 62 : 40, stepS = 1.55, stepD = 1.15;
    let rows = 0;
    for (const side of [-1, 1]) for (let s = Math.ceil(s0 / stepS) * stepS; s < s1; s += stepS) {
      if ((++rows % 14) === 0) yield;
      if (region === 'grand') { const rs = dominantRegionAt(ground.route, s); if (rs !== 'punjab' && rs !== 'gangetic') continue; }
      for (let ad = 17.5; ad < dmax; ad += stepD) {
        const d = side * ad, f = ground.field(regEff, s, d);
        if (!f || !CROP_GEO[f.crop] || ad < f.d0 + 0.9 || ad > f.d1 - 0.9) continue;
        if (s < f.s0 + 1.0 || s > f.s1 - 1.0) continue;
        if (avoidNear(s, d)) continue;
        if (r() > q * (f.crop === 4 ? 0.8 : 1)) continue;
        const ky = 0.85 + r() * 0.3; push(CROP_GEO[f.crop], s + (r() - 0.5) * 0.7, d + (r() - 0.5) * 0.5, ky * clamp(1 / Math.sqrt(q), 1, 1.6), r() * PI * 2, ky); // thinner sowing on light presets: wider clumps close the gaps
      }
    }
  }
  yield;
  // rocks and pebbles
  const nr = Math.round(area(200) * 2 * cfg.rocks * q);
  for (let i = 0; i < nr; i++) { if ((i & 191) === 191) yield; const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (6 + r() * 200); if (!avoidNear(s, d)) { const k = 0.25 + Math.pow(r(), 3) * 2.2; place(s, d); eu.set(0, r() * PI * 2, 0); rocks.push(new THREE.Matrix4().compose(v, qt.setFromEuler(eu), sc.set(k, k * (0.7 + r() * 0.5), k))); } }
  if (rocks.length) { // small stones stop being drawn once they are a pixel or two; only close ones use the fine mesh
    const c = C(cfg.rockCol), cols = rocks.map(() => c.clone().multiplyScalar(0.85 + r() * 0.3)), size = rocks.map((m) => Math.hypot(m.elements[0], m.elements[2])), reach = size.map((k) => k * 26), max = size.map((k) => 40 + k * 380);
    out.userData.rocks = [[G.rock, true], [G.rockFar, false]].map(([g, near]) => { const im = new THREE.InstancedMesh(g, M.rock, rocks.length); im.castShadow = near; im.receiveShadow = true; out.add(im); return new NearSet(im, rocks, cols, reach, near, max); });
    yield;
  }
  out.userData.cells ||= [];
  for (let ci = 0; ci < nc; ci++) for (const geo of ['low', 'crop', 'tall']) {
    const list = cells[ci][geo]; if (!list.length) continue; list.sort((a, b) => b.far - a.far);
    const n = list.length, g = coverFan(geo), cov = new Float32Array(n * 4), far = new Float32Array(n), im = new THREE.InstancedMesh(g, M.cover, n), col = new Float32Array(n * 3); let hw = 0;
    path.at(s0 + (ci + 0.5) * (s1 - s0) / nc, p); const cx = p.x, cz = p.z, ch = Math.cos(p.h), sh = Math.sin(p.h);
    list.forEach((o, i) => { im.instanceMatrix.array.set(o.m, i * 16); col.set(o.c, i * 3); cov[i * 4] = o.K.tile; cov[i * 4 + 1] = far[i] = o.far; cov[i * 4 + 2] = o.K.amp; cov[i * 4 + 3] = o.K.base; hw = Math.max(hw, Math.abs((o.m[14] - cz) * ch - (o.m[12] - cx) * sh)); });
    g.setAttribute('aCov', new THREE.InstancedBufferAttribute(cov, 4)); im.instanceColor = new THREE.InstancedBufferAttribute(col, 3); im.receiveShadow = true; im.computeBoundingSphere(); im.boundingSphere.radius += 1; im.count = 0; im.visible = false; out.add(im);
    out.userData.cells.push({ im, far, x: cx, z: cz, ch, sh, hl: (s1 - s0) / nc / 2 + 2, hw });
    if (ci & 1) yield;
  }
  return out;
}

/* ---------------- surfaces: wetness, water, grime ---------------- */
export { WET };
let WNORM = null;
// tileable normal map derived from the noise texture's fine channels (for water ripples and puddles)
export function waterNormals() {
  if (WNORM) return WNORM;
  const src = noiseTex().image, N = src.width, d = src.data, out = new Uint8Array(N * N * 4);
  const h = (x, y) => { x = (x + N) % N; y = (y + N) % N; const i = (y * N + x) * 4; return d[i] * 0.6 + d[i + 1] * 0.4; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) / 255, dy = (h(x, y + 1) - h(x, y - 1)) / 255, k = 3.2;
    const nx = -dx * k, ny = -dy * k, nz = 1, l = Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
    out[i] = (nx / l * 0.5 + 0.5) * 255; out[i + 1] = (ny / l * 0.5 + 0.5) * 255; out[i + 2] = (nz / l * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  WNORM = new THREE.DataTexture(out, N, N, THREE.RGBAFormat); WNORM.wrapS = WNORM.wrapT = THREE.RepeatWrapping; WNORM.minFilter = THREE.LinearMipmapLinearFilter; WNORM.magFilter = THREE.LinearFilter; WNORM.generateMipmaps = true; WNORM.needsUpdate = true;
  return WNORM;
}
// Water: deep tinted base, two scrolling ripple normal layers, sky reflections from the environment map and a
// Fresnel-weighted sheen; murky river/pond water rather than a swimming pool.
export function waterMaterial(color = 0x2f5a5c, { opacity = 0.94, scale = 0.18, flow = [0.02, 0.01] } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.08, transparent: opacity < 1, opacity, normalMap: waterNormals(), normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.25 });
  reportMirror(m); m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.time; mirrorUniforms(sh);
    sh.vertexShader = 'varying vec3 vWW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTime; varying vec3 vWW;\n' + MIRROR_GLSL + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `vec2 wuv = vWW.xz * ${scale.toFixed(3)};
  vec3 n1 = texture2D(normalMap, wuv + uTime * vec2(${flow[0].toFixed(3)}, ${flow[1].toFixed(3)})).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(normalMap, wuv * 2.3 - uTime * vec2(${(flow[1] * 1.3).toFixed(3)}, ${(flow[0] * 0.8).toFixed(3)})).xyz * 2.0 - 1.0;
  vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale, 1.0));
  normal = normalize(tbn * mapN);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // natural colour variation: silty patches, darker deep water, a greener margin of algae
  float mn = sin(vWW.x * 0.071 + sin(vWW.z * 0.043) * 2.0) * sin(vWW.z * 0.057 + vWW.x * 0.013) * 0.5 + 0.5;
  diffuseColor.rgb *= 0.62 + 0.28 * mn; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 1.0, 0.82), smoothstep(0.6, 0.9, mn) * 0.6);`)
      .replace('#include <opaque_fragment>', `// Fresnel: grazing views mirror the sky, steep views see into the water
  float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
  outgoingLight = mix(outgoingLight, outgoingLight * 0.55, (1.0 - fres) * 0.4);
  #ifdef USE_FOG
    outgoingLight = mix(outgoingLight, fogColor * (.64 + .2 * mapN.z), fres * .68);
  #endif
  { // the banks, bridge and sky really standing in it (planar reflection), broken by the ripples
    vec4 mr = mirrorAt(vWW, mapN.xy * vec2(0.035, 0.06)); float ff = 0.05 + 0.95 * pow(1.0 - clamp(dot(normalize(vViewPosition), normalize(mix(nonPerturbedNormal, normal, 0.35))), 0.0, 1.0), 3.0); outgoingLight = mix(outgoingLight, mr.rgb * 0.94, mr.a * clamp(ff * 1.25, 0.12, 0.92)); }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'water2-' + scale + flow.join();
  return m;
}
// Fine grime / roughness variation for painted and metal train surfaces (kills the uniform plastic look).
let GRIME = null;
export function grimeMaps() {
  if (GRIME) return GRIME;
  const N = 256, a = new Uint8Array(N * N * 4), src = noiseTex().image.data;
  for (let i = 0; i < N * N; i++) { const v = 0.55 + 0.25 * (src[i * 4] / 255) + 0.2 * (src[i * 4 + 1] / 255); a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = Math.min(255, v * 255); a[i * 4 + 3] = 255; }
  const rough = new THREE.DataTexture(a, N, N, THREE.RGBAFormat); rough.wrapS = rough.wrapT = THREE.RepeatWrapping; rough.minFilter = THREE.LinearMipmapLinearFilter; rough.generateMipmaps = true; rough.needsUpdate = true;
  GRIME = { rough }; return GRIME;
}
