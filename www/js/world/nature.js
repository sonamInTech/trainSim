// Nature layer: detailed ground shading (multi-scale detail, crop rows, drifting cloud shadows),
// leaf-card trees with soft spherical normals and wind, and the near-camera detail scatter
// (wind-swept grass, wildflowers, crops that match the painted fields, rocks).
import { THREE, V3, PI, rng, lerp, clamp, smooth, noise2 } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shared } from './props.js';
import { dominantRegionAt } from './route.js';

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
export function upgradeGround(mat, region) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTex() }; sh.uniforms.uTime = shared.time; sh.uniforms.uCloud = cloudShade; sh.uniforms.uWet = WET; sh.uniforms.uStraw=strawTone;
    sh.vertexShader = 'attribute float aBeach; varying float vBeach; varying vec3 vWPos;\nvarying vec2 vGUv;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vGUv = uv; vBeach=aBeach;');
    sh.fragmentShader = 'varying float vBeach; uniform sampler2D uNoise; uniform float uTime, uCloud, uWet, uStraw;\nvarying vec3 vWPos;\nvarying vec2 vGUv;\nfloat gPuddle = 0.0;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, mix(0.55, 0.04, gPuddle), uWet);`).replace('#include <map_fragment>', `#include <map_fragment>
  vec2 wp = vWPos.xz;
  vec4 n0 = texture2D(uNoise, wp * 1.9), n1 = texture2D(uNoise, wp * 0.29), n2 = texture2D(uNoise, wp * 0.041), n3 = texture2D(uNoise, wp * 0.0057);
  float det = n1.r * 0.42 + n2.g * 0.36 + n3.b * 0.22;
  diffuseColor.rgb *= (0.74 + 0.52 * det) * (0.86 + 0.28 * n0.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 1.02, 0.9), smoothstep(0.55, 0.8, n3.b));
  // Break up the broad turf with fine gravel, straw and irregular exposed soil.
  float nearDetail = 1.0 - smoothstep(22.0, 105.0, length(cameraPosition - vWPos));
  float fleck = smoothstep(0.54,0.76,n0.g*.55+n1.a*.45);
  float thin = smoothstep(.47,.74,n2.r*.52+n3.g*.32+n1.b*.16);
  diffuseColor.rgb *= mix(vec3(1.), vec3(1.14,.93,.78), thin);
  diffuseColor.rgb *= 1.0 + nearDetail * (fleck*.24-.07);
  float dd = (1.0 - vGUv.y) * 1240.0 - 620.0, ad = abs(dd);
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
  vec3 dune=vec3(.57,.45,.27)*(.8+n1.r*.35+n0.r*.08)*(1.-.31*uWet);
  diffuseColor.rgb = mix(diffuseColor.rgb,dune,vBeach);
  // exposed rock on steep slopes: dark layered Deccan basalt in the Ghats, red laterite in Konkan, slate in Himalaya, sandstone in Rajasthan
  #if ${region === 'punjab' || region === 'gangetic' ? 0 : 1}
  { vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix); float slope = 1.0 - wn.y;
    float rk = smoothstep(${region === 'ghats' || region === 'himalaya' ? '0.012, 0.035' : region === 'grand' || region === 'foothill' ? '0.03, 0.075' : '0.01, 0.03'}, slope + (n2.g - 0.5) * 0.015) * smoothstep(0.38, 0.6, n3.b * 0.6 + n2.r * 0.4);
    float strata = 0.92 + 0.08 * sin(vWPos.y * ${region === 'ghats' || region === 'himalaya' ? '1.1' : '0.9'} + n2.g * 6.0) + 0.16 * (n1.r - 0.5);
    vec3 rockC = ${region === 'ghats' ? 'vec3(0.2, 0.19, 0.17)' : region === 'konkan' ? 'vec3(0.48, 0.22, 0.14)' : region === 'himalaya' ? 'vec3(0.30, 0.33, 0.38)' : region === 'grand' ? 'vec3(0.36, 0.37, 0.38)' : region === 'foothill' ? 'vec3(0.36, 0.36, 0.32)' : 'vec3(0.6, 0.42, 0.29)'} * (0.8 + 0.4 * n0.r) * strata;
    diffuseColor.rgb = mix(diffuseColor.rgb, rockC * mix(1.0, 0.6, uWet), rk * 0.85);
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
`);
  };
  mat.customProgramCacheKey = () => 'ground-' + region;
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

/* ---------------- leaf atlas (2x2 tiles + an opaque corner for trunks) ---------------- */
let LEAF = null;
function leafAtlas() {
  if (LEAF) return LEAF;
  const S = 1024, cv = document.createElement('canvas'); cv.width = S * 2; cv.height = S; const g = cv.getContext('2d'), r = rng(5);
  const leaf = (x, y, len, wid, a, col) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -wid, len, 0); g.quadraticCurveTo(len * 0.5, wid, 0, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke(); g.restore(); };
  const shade = () => { const v = 150 + r() * 105; return `rgb(${v * 0.82 | 0},${v | 0},${v * 0.72 | 0})`; };
  // tile 0: broad leaf cluster (neem, mango, forest)
  for (let i = 0; i < 700; i++) { const a = r() * PI * 2, rr = Math.sqrt(r()) * 232; leaf(256 + Math.cos(a) * rr, 256 + Math.sin(a) * rr, 26 + r() * 22, 8 + r() * 6, r() * PI * 2, shade()); }
  // tile 1: fine pinnate leaves (khejri, babool, shisham)
  for (let k = 0; k < 110; k++) { const a0 = r() * PI * 2, cx = 768 + Math.cos(a0) * Math.sqrt(r()) * 190, cy = 256 + Math.sin(a0) * Math.sqrt(r()) * 190, a = r() * PI * 2; g.strokeStyle = 'rgba(80,70,40,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 70, cy + Math.sin(a) * 70); g.stroke(); for (let j = 1; j < 12; j++) for (const sd of [-1, 1]) leaf(cx + Math.cos(a) * j * 6, cy + Math.sin(a) * j * 6, 15, 5, a + sd * 1.1, shade()); }
  // tile 2: palm frond (rib along x, leaflets angled back)
  g.strokeStyle = 'rgb(150,150,110)'; g.lineWidth = 6; g.beginPath(); g.moveTo(16, 768); g.lineTo(500, 768); g.stroke();
  for (let x = 24; x < 500; x += 9) for (const sd of [-1, 1]) { const L = 150 * Math.sin(Math.min(1, x / 480) * PI * 0.92) + 20; leaf(x, 768, L, 7, sd * (0.95 + 0.25 * (x / 500)), shade()); }
  // tile 3: long grassy leaves (bamboo, sugarcane)
  for (let i = 0; i < 260; i++) { const x = 560 + r() * 400, y = 560 + r() * 400; leaf(x, y, 60 + r() * 50, 6 + r() * 3, -PI / 2 + (r() - 0.5) * 1.6, shade()); }
  // opaque corner used by trunks so alpha-tested shadows stay solid
  g.fillStyle = '#b4a890'; g.fillRect(S - 24, S - 24, 24, 24);
  // right half: bark (light neutral so vertex colours tint it per species): fissures, plates, lichen
  { const x0 = S; g.fillStyle = '#c9c1b4'; g.fillRect(x0, 0, S, S);
    for (let i = 0; i < 900; i++) { const x = x0 + r() * S, y = r() * S, h = 20 + r() * 120; g.fillStyle = `rgba(${r() < 0.5 ? '40,32,24' : '235,228,215'},${0.1 + r() * 0.25})`; g.fillRect(x, y, 1 + r() * 3, h); }
    for (let i = 0; i < 260; i++) { const x = x0 + r() * S, y = r() * S; g.strokeStyle = `rgba(30,24,18,${0.25 + r() * 0.35})`; g.lineWidth = 1 + r() * 2.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x + (r() - 0.5) * 8, y + k * (8 + r() * 14)); g.stroke(); }
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(${150 + r() * 40},${160 + r() * 30},${120},0.18)`; g.beginPath(); g.ellipse(x0 + r() * S, r() * S, 4 + r() * 14, 3 + r() * 8, 0, 0, PI * 2); g.fill(); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  LEAF = t; return t;
}
const TILE = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];
const TRUNK_UV = [1 - 10 / 1024, 10 / 1024];

let MATS = null;
export const NIGHT_U = { value: 0 };
function windify(m, key, amp, hMin) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  #else
  vec3 ip = vec3(0.0);
  #endif
  float sw = max(0.0, position.y - ${hMin.toFixed(2)}) * ${amp.toFixed(4)};
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + ip.x * 0.004);
  transformed.x += (sin(uTime * 1.6 + ip.x * 0.08 + ip.z * 0.05 + position.z * 0.8) * 0.7 + sin(uTime * 3.1 + position.x * 2.0) * 0.3) * sw * gust;
  transformed.z += cos(uTime * 1.3 + ip.z * 0.07 + position.x * 0.7) * sw * 0.6 * gust;`);
  };
  m.customProgramCacheKey = () => key;
}
function mats() {
  if (MATS) return MATS;
  const atlas = leafAtlas();
  const leaf = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.36, side: THREE.DoubleSide, vertexColors: true, roughness: 0.82, metalness: 0 });
  windify(leaf, 'leaf', 0.022, 1.2);
  // light passing through the leaves: canopies are never black inside, and glow a little against the sun
  { const ob = leaf.onBeforeCompile; leaf.onBeforeCompile = (sh) => { ob(sh); sh.uniforms.uNightL = NIGHT_U; sh.fragmentShader = 'uniform float uNightL;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.22 * (1.0 - uNightL) * step(0.2, 1.0 - vColor.r + vColor.g);'); }; leaf.customProgramCacheKey = () => 'leaf2'; }
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  const depth = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.36, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  windify(grass, 'grass', 0.16, 0.02);
  const crop = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  windify(crop, 'crop', 0.11, 0.15);
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
  MATS = { leaf, bark, depth, grass, crop, rock };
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
  const geo = mergeGeometries([...barks, ...leaves].map(strip)); geo.userData.shared = true; geo.computeBoundingSphere();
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
    const g = new THREE.PlaneGeometry(sz, sz); g.rotateX(-PI / 2 + (r() - 0.5) * 1.7); g.rotateY(r() * PI * 2); g.rotateZ((r() - 0.5) * 0.9); g.translate(px, py, pz);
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
    const L = limbTo(p0, dir, len, rad, rad * S.taper, level === 0 ? S.trunk.crook : 0.35, level === 0 ? 6 : level === 1 ? 4 : 3);
    bark.push(tube(L.pts, L.radii, level === 0 ? 7 : level === 1 ? 5 : 3, S.bark));
    if (level >= S.levels) { tips.push(L.end); return; }
    const kids = level === 0 ? S.scaffold[0] + Math.floor(r() * (S.scaffold[1] - S.scaffold[0] + 1)) : 2 + Math.floor(r() * 2);
    let az = r() * PI * 2;
    for (let k = 0; k < kids; k++) {
      az += 2.39996; const t = level === 0 ? 1 : 0.45 + 0.55 * ((k + 1) / kids), at = Math.floor(t * (L.pts.length - 1));
      const spread = (level === 0 ? S.spread : S.spread * 0.8) * (0.75 + r() * 0.5);
      const axis = L.dir.clone(), side = new V3(Math.cos(az), 0, Math.sin(az));
      const nd = axis.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side.sub(axis.clone().multiplyScalar(side.dot(axis))).normalize(), Math.sin(spread)).normalize();
      branch(L.pts[at], nd, len * S.ratio[Math.min(level, S.ratio.length - 1)] * (0.8 + r() * 0.4), L.radii[at] * 0.62, level + 1);
    }
    if (level >= 1 && r() < 0.6) tips.push(L.pts[Math.floor(L.pts.length * 0.6)]);
  };
  const lean = new V3((r() - 0.5) * S.trunk.lean, 1, (r() - 0.5) * S.trunk.lean).normalize();
  const trunks = S.trunks || 1;
  for (let t = 0; t < trunks; t++) { const base = t ? new V3((r() - 0.5) * 2.5, 0, (r() - 0.5) * 2.5) : new V3(); branch(base, t ? new V3(-base.x * 0.15, 1, -base.z * 0.15).normalize() : lean, S.trunk.h * (t ? 0.85 : 1), S.trunk.r * (t ? 0.6 : 1), 0); }
  // leaves on every tip
  const lf = S.leaf;
  const lq = Math.max(0.5, Math.min(1, ((window.__gfx && window.__gfx.veg) || 1))), per = Math.max(6, Math.round(lf.per * 0.7 * lq)), lsz = lf.size * (1.12 + (1 - lq) * 0.25);
  for (const tp of tips) leafCluster(leaves, tp, lf.rad * (0.8 + r() * 0.5), per, lsz, lf.tile, lf.tint, crownC, crownR, r);
  // banyan aerial roots
  if (S.roots) for (let k = 0; k < S.roots; k++) { const tp = tips[Math.floor(r() * tips.length)]; if (!tp || tp.y < 2.5) continue; bark.push(tube([tp.clone(), new V3(tp.x, tp.y * 0.5, tp.z), new V3(tp.x + (r() - 0.5) * 0.3, 0, tp.z + (r() - 0.5) * 0.3)], [0.03, 0.05, 0.09], 4, S.bark)); }
  return assemble(bark, leaves);
}
const SPECIES = {
  neem: { trunk: { h: 2.8, r: 0.3, lean: 0.25, crook: 0.18 }, scaffold: [3, 5], spread: 0.75, up: 0.25, ratio: [0.62, 0.55], taper: 0.55, levels: 2, leaf: { size: 0.95, tile: 0, per: 18, rad: 1.0, tint: C('#7aa852') }, bark: C('#5a4634'), crown: { y: 5.0, rx: 3.6, ry: 2.4 } },
  mango: { trunk: { h: 2.3, r: 0.38, lean: 0.15, crook: 0.12 }, scaffold: [4, 6], spread: 0.95, up: 0.2, ratio: [0.7, 0.55], taper: 0.55, levels: 2, leaf: { size: 1.0, tile: 0, per: 24, rad: 1.15, tint: C('#4d7d36') }, bark: C('#3e3226'), crown: { y: 4.4, rx: 4.0, ry: 2.8 } },
  tall: { trunk: { h: 7.5, r: 0.22, lean: 0.12, crook: 0.06 }, scaffold: [4, 6], spread: 0.45, up: 0.55, ratio: [0.38, 0.5], taper: 0.45, levels: 2, leaf: { size: 0.8, tile: 0, per: 12, rad: 0.85, tint: C('#94b468') }, bark: C('#d0c4ad'), crown: { y: 9.0, rx: 2.0, ry: 3.4 } },
  banyan: { trunk: { h: 3.6, r: 0.75, lean: 0.1, crook: 0.1 }, trunks: 3, scaffold: [5, 7], spread: 1.2, up: 0.05, ratio: [1.0, 0.55], taper: 0.5, levels: 2, roots: 14, leaf: { size: 1.2, tile: 0, per: 22, rad: 1.4, tint: C('#5a8c3e') }, bark: C('#6a5c4a'), crown: { y: 6.0, rx: 7.0, ry: 2.8 } },
  khejri: { trunk: { h: 2.6, r: 0.2, lean: 0.5, crook: 0.4 }, scaffold: [3, 4], spread: 1.05, up: 0.1, ratio: [0.7, 0.6], taper: 0.5, levels: 2, leaf: { size: 0.9, tile: 1, per: 14, rad: 0.9, tint: C('#98a55e') }, bark: C('#5a4634'), crown: { y: 3.4, rx: 2.8, ry: 1.0 } },
  babool: { trunk: { h: 2.2, r: 0.18, lean: 0.4, crook: 0.3 }, scaffold: [3, 5], spread: 1.2, up: 0.02, ratio: [0.85, 0.6], taper: 0.5, levels: 2, leaf: { size: 0.9, tile: 1, per: 13, rad: 0.85, tint: C('#6e8a46') }, bark: C('#3e3226'), crown: { y: 3.0, rx: 3.2, ry: 0.8 } },
  forest: { trunk: { h: 6.5, r: 0.42, lean: 0.12, crook: 0.08 }, scaffold: [4, 6], spread: 0.8, up: 0.3, ratio: [0.55, 0.55], taper: 0.5, levels: 2, leaf: { size: 1.3, tile: 0, per: 22, rad: 1.4, tint: C('#548a3c') }, bark: C('#4a3a2a'), crown: { y: 9.0, rx: 4.4, ry: 3.4 } },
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
  const barkC = C('#5a4634'), pale = C('#c9bba2'), dark = C('#3e3226');
  const v = (x, y, z) => new V3(x, y, z);
  // neem / round shade tree
  {
    const b = [limb(v(0, 0, 0), v(0.1, 2.6, 0), 0.32, 0.24, barkC)], l = [];
    for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; b.push(limb(v(0.1, 2.4, 0), v(Math.cos(a) * 1.8, 4.2 + (k % 2) * 0.6, Math.sin(a) * 1.8), 0.16, 0.07, barkC, 5)); }
    l.push(...canopy(0, 5.0, 0, 3.3, 2.3, 3.3, 120, 1.6, 0, C('#6e9a48'), 1));
    l.push(...canopy(1.2, 4.5, 0.8, 1.8, 1.4, 1.8, 30, 1.4, 0, C('#5f8c3e'), 2));
    TREES.neem = assemble(b, l);
  }
  // mango: dense dark dome
  {
    const b = [limb(v(0, 0, 0), v(0, 2.2, 0), 0.36, 0.28, dark)], l = [];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2 + 0.3; b.push(limb(v(0, 2.0, 0), v(Math.cos(a) * 2.2, 3.6, Math.sin(a) * 2.2), 0.18, 0.08, dark, 5)); }
    l.push(...canopy(0, 4.4, 0, 3.8, 2.8, 3.8, 160, 1.6, 0, C('#3f6f2c'), 3));
    TREES.mango = assemble(b, l);
  }
  // eucalyptus / poplar rows: tall pale trunk, narrow light canopy
  {
    const b = [limb(v(0, 0, 0), v(0.25, 10.5, 0.1), 0.2, 0.08, pale)], l = [];
    for (let k = 0; k < 4; k++) b.push(limb(v(0.15, 6 + k * 1.1, 0), v(Math.cos(k * 2) * 1.0, 7.4 + k * 1.1, Math.sin(k * 2) * 1.0), 0.06, 0.03, pale, 4));
    l.push(...canopy(0.2, 9.3, 0, 1.8, 3.4, 1.8, 120, 1.5, 0, C('#86a85c'), 4));
    TREES.tall = assemble(b, l);
  }
  // banyan: huge spreading crown on several trunks with aerial roots
  {
    const b = [], l = [];
    for (const [x, z, r0] of [[0, 0, 0.7], [1.6, 0.8, 0.35], [-1.4, 1.2, 0.3], [0.6, -1.7, 0.32]]) b.push(limb(v(x, 0, z), v(x * 0.6, 4.2, z * 0.6), r0, r0 * 0.6, barkC));
    for (let k = 0; k < 7; k++) { const a = (k / 7) * PI * 2; b.push(limb(v(0, 3.8, 0), v(Math.cos(a) * 5.5, 5.4, Math.sin(a) * 5.5), 0.24, 0.1, barkC, 5)); if (k % 2 === 0) b.push(limb(v(Math.cos(a) * 4.5, 5.0, Math.sin(a) * 4.5), v(Math.cos(a) * 4.6, 0, Math.sin(a) * 4.6), 0.05, 0.08, barkC, 4)); }
    l.push(...canopy(0, 6.4, 0, 7.0, 2.6, 7.0, 260, 2.0, 0, C('#4e7e35'), 5, { flat: 0.2 }));
    TREES.banyan = assemble(b, l);
  }
  // khejri: crooked trunk, open umbrella of fine olive leaves
  {
    const b = [limb(v(0, 0, 0), v(0.3, 1.6, 0.1), 0.2, 0.16, barkC), limb(v(0.3, 1.5, 0.1), v(-0.2, 2.8, 0.2), 0.15, 0.1, barkC)], l = [];
    for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; b.push(limb(v(-0.1, 2.6, 0.2), v(Math.cos(a) * 1.9, 3.3, Math.sin(a) * 1.9), 0.08, 0.04, barkC, 4)); }
    l.push(...canopy(0, 3.4, 0, 2.6, 0.9, 2.6, 70, 1.2, 1, C('#8a9752'), 6, { flat: 0.3, droop: 0.06 }));
    TREES.khejri = assemble(b, l);
  }
  // babool (acacia): darker, flatter, wider
  {
    const b = [limb(v(0, 0, 0), v(-0.2, 2.3, 0), 0.18, 0.12, dark)], l = [];
    for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2 + 0.4; b.push(limb(v(-0.2, 2.2, 0), v(Math.cos(a) * 2.2, 3.0, Math.sin(a) * 2.2), 0.08, 0.04, dark, 4)); }
    l.push(...canopy(0, 3.1, 0, 3.0, 0.7, 3.0, 70, 1.2, 1, C('#5f7a3c'), 7, { flat: 0.4 }));
    TREES.babool = assemble(b, l);
  }
  // coconut palm: curved ringed trunk, drooping fronds, coconuts
  {
    const b = [], l = [], pts = [v(0, 0, 0), v(0.35, 3, 0), v(1.0, 6.2, 0.2), v(1.5, 9.0, 0.3)];
    for (let i = 0; i < 3; i++) b.push(limb(pts[i], pts[i + 1], 0.24 - i * 0.03, 0.21 - i * 0.03, C('#8a7a5e'), 8));
    const top = pts[3];
    for (let k = 0; k < 12; k++) l.push(frond(top, (k / 12) * PI * 2, 3.6 + (k % 3) * 0.4, 1.1 + (k % 2) * 0.5, C(k % 2 ? '#7aa046' : '#6a9440'), 40 + k));
    for (let k = 0; k < 5; k++) { const a = k * 1.3; const g = paint(new THREE.SphereGeometry(0.16, 6, 4), C('#6b5a22')); g.translate(top.x + Math.cos(a) * 0.3, top.y - 0.3, top.z + Math.sin(a) * 0.3); b.push(trunkUV(g.toNonIndexed())); }
    TREES.palm = assemble(b, l);
  }
  // jungle / teak: tall trunk, big layered crown
  {
    const b = [limb(v(0, 0, 0), v(0.2, 7, 0), 0.42, 0.26, C('#4a3a2a'))], l = [];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; b.push(limb(v(0.2, 5 + (k % 2), 0), v(Math.cos(a) * 3, 7.5 + (k % 3) * 0.6, Math.sin(a) * 3), 0.16, 0.06, C('#4a3a2a'), 5)); }
    l.push(...canopy(0, 8.4, 0, 4.4, 3.2, 4.4, 180, 2.0, 0, C('#467a32'), 8));
    l.push(...canopy(0.5, 10.6, -0.4, 2.6, 1.8, 2.6, 50, 1.8, 0, C('#55893a'), 9));
    TREES.forest = assemble(b, l);
  }
  // bamboo clump: arching culms with long leaves near the tops
  {
    const b = [], l = [], r = rng(12);
    for (let k = 0; k < 16; k++) { const a = r() * PI * 2, lean = 0.08 + r() * 0.18, h = 7 + r() * 4; const base = v(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), tip = v(Math.cos(a) * (0.5 + h * lean * 1.8), h, Math.sin(a) * (0.5 + h * lean * 1.8)); const mid = base.clone().lerp(tip, 0.5).add(v(0, 0.4, 0)); b.push(limb(base, mid, 0.06, 0.05, C('#8a9a4a'), 5), limb(mid, tip, 0.05, 0.025, C('#8a9a4a'), 5)); l.push(...canopy(tip.x * 0.9, h * 0.85, tip.z * 0.9, 1.4, 1.6, 1.4, 12, 1.4, 3, C('#7fa04a'), 60 + k)); }
    TREES.bamboo = assemble(b, l);
  }
  // Himalayan deodar & snow-dusted alpine cedar: straight furrowed trunk + tiered downward-draped conical needle whorls
  const deodar = (seed, snowy) => {
    const r2 = rng(seed), H = 10.5 + r2() * 2.5, b = [limb(v(0, 0, 0), v((r2() - 0.5) * 0.25, H, (r2() - 0.5) * 0.25), 0.32, 0.06, C('#4a3525'), 8)], l = [];
    const tiers = 7, snowC = C('#edf4fb'), greenC = C('#1f482b'), deepC = C('#183a22');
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
  // shrubs: a few stems with leaf clumps (two variants each)
  const bush = (tint, tile, seed, h) => { const r = rng(seed), b = [], l = []; for (let k = 0; k < 5; k++) { const a2 = r() * PI * 2, t = v(Math.cos(a2) * 0.5 * r(), h * (0.6 + r() * 0.5), Math.sin(a2) * 0.5 * r()); b.push(tube([v(0, 0, 0), v(t.x * 0.5, t.y * 0.5, t.z * 0.5), t], [0.05, 0.035, 0.02], 4, barkC)); leafCluster(l, t, 0.55 + r() * 0.3, 10, 0.75, tile, tint, v(0, h * 0.7, 0), v(1.2, h * 0.6, 1.2), r); } return assemble(b, l); };
  TREES.shrub = [bush(C('#5f8a3c'), 0, 10, 1.1), bush(C('#4f7a34'), 0, 13, 0.9)];
  TREES.dryshrub = [bush(C('#8c8a52'), 1, 11, 0.9), bush(C('#7a7a48'), 1, 14, 0.7)];
  // branching species replace the old single-canopy builds; palm and bamboo keep their dedicated builders
  for (const k of Object.keys(SPECIES)) TREES[k] = Array.from({ length: VARIANTS }, (_, i) => speciesVariant(k, i));
  for (const k of Object.keys(TREES)) if (!Array.isArray(TREES[k])) TREES[k] = [TREES[k]];
  return TREES;
}
export function treeMesh(kind, count, variant = 0) {
  const vs = TREES[kind], M = mats(), im = new THREE.InstancedMesh(vs[variant % vs.length], M.leaf, count);
  im.customDepthMaterial = M.depth; im.castShadow = true; im.receiveShadow = true;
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
  IMP = { mat: new THREE.MeshStandardMaterial({ map: rt.texture, color: 0xffffff, alphaTest: 0.42, side: THREE.FrontSide, roughness: 0.85, emissive: 0x0b1206 }), rt, geo: {} };
  cells.forEach(([k, v, g], i) => {
    g.computeBoundingBox(); const bb = g.boundingBox, w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 1.04, h = bb.max.y * 1.03;
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, -50, 50); cam.position.set(0, 0, 20); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const m = new THREE.Mesh(g, mat); scene.add(m);
    const cx = (i % cols) * C0, cy = Math.floor(i / cols) * C0; // cell viewport on the render target itself: renderer.setViewport() would be scaled by the screen pixel ratio
    rt.viewport.set(cx, cy, C0, C0); rt.scissor.set(cx, cy, C0, C0); rt.scissorTest = true; RENDERER.setRenderTarget(rt); RENDERER.render(scene, cam); scene.remove(m);
    // two crossed quads, normals tilted up so the far canopy shades softly
    const u0 = cx / W, u1 = (cx + C0) / W, v0 = cy / H, v1 = (cy + C0) / H, parts = [];
    for (const ry of [0, PI / 2, PI, PI * 1.5]) { const q = new THREE.PlaneGeometry(w, h); q.translate(0, h / 2, 0); const uv = q.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) ? u1 : u0, uv.getY(j) ? v1 : v0); const nm = q.attributes.normal; for (let j = 0; j < nm.count; j++) nm.setXYZ(j, 0, 0.88, 0.47); q.rotateY(ry); parts.push(q); }
    const geo = mergeGeometries(parts); geo.userData.shared = true; geo.computeBoundingSphere(); (IMP.geo[k] ||= [])[v] = geo;
  });
  rt.scissorTest = false; rt.viewport.set(0, 0, W, H); RENDERER.setScissorTest(prevSc); RENDERER.setRenderTarget(prevRT); RENDERER.setClearColor(prevCol, prevA); RENDERER.setViewport(0, 0, RENDERER.domElement.width / RENDERER.getPixelRatio(), RENDERER.domElement.height / RENDERER.getPixelRatio());
  IMP.mat.color.setScalar(1.25); mat.dispose(); return IMP;
}
export function treeImpostor(kind, count, variant = 0) {
  const A = impostorAtlas(); if (!A || !A.geo[kind]) return null;
  const im = new THREE.InstancedMesh(A.geo[kind][variant % A.geo[kind].length], A.mat, count); im.castShadow = false; im.receiveShadow = false; return im;
}

/* ---------------- near detail: grass, flowers, crops, rocks ---------------- */
let DG = null;
function detailGeos() {
  if (DG) return DG;
  const blades = (n, h, w, bend, cols, seed, spread = 0.35) => {
    const r = rng(seed), pos = [], col = [], nor = [];
    for (let i = 0; i < n; i++) {
      const a = r() * PI * 2, rr = Math.sqrt(r()) * spread, x = Math.cos(a) * rr, z = Math.sin(a) * rr, hh = h * (0.6 + r() * 0.6), ww = w * (0.7 + r() * 0.6), ba = r() * PI * 2, lean = (r() - 0.3) * bend;
      const dx = Math.cos(ba) * ww / 2, dz = Math.sin(ba) * ww / 2, tx = x + Math.cos(a) * lean * hh, tz = z + Math.sin(a) * lean * hh;
      const mx = x + Math.cos(a) * lean * hh * 0.35, mz = z + Math.sin(a) * lean * hh * 0.35;
      const c0 = cols[0], c1 = cols[1 + Math.floor(r() * (cols.length - 1))];
      // two-segment blade: base quad + tip triangle
      const P = [[x - dx, 0, z - dz], [x + dx, 0, z + dz], [mx + dx * 0.7, hh * 0.55, mz + dz * 0.7], [mx - dx * 0.7, hh * 0.55, mz - dz * 0.7], [tx, hh, tz]];
      const K = [c0, c0, c1, c1, c1.clone().multiplyScalar(1.15)];
      for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3], [3, 2, 4]]) for (const q of [i0, i1, i2]) { pos.push(...P[q]); col.push(K[q].r * (q < 2 ? 0.74 : 1), K[q].g * (q < 2 ? 0.74 : 1), K[q].b * (q < 2 ? 0.74 : 1)); nor.push(0, 1, 0); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.computeBoundingSphere(); g.userData.shared = true; return g;
  };
  const withHeads = (g, n, h, col, seed, size = 0.05) => { // add little flower/seed heads on top
    const r = rng(seed), ex = []; for (let i = 0; i < n; i++) { const s = paint(new THREE.TetrahedronGeometry(size * 1.3, 0), col); if (s.attributes.uv) s.deleteAttribute('uv'); s.translate((r() - 0.5) * 0.6, h * (0.75 + r() * 0.35), (r() - 0.5) * 0.6); const nn = s.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, 0, 1, 0); ex.push(s); }
    const m = mergeGeometries([g, ...ex]); m.userData.shared = true; return m;
  };
  DG = {
    lush: blades(19, 0.4, 0.05, 0.55, [C('#4a6e2a'), C('#77a346'), C('#8cb553'), C('#6b9a3c')], 1),
    meadow: blades(17, 0.32, 0.045, 0.62, [C('#5b7a33'), C('#8aa94e'), C('#a3b85c'), C('#7d9a45')], 2),
    dry: blades(13, 0.36, 0.04, 0.7, [C('#8b7b4a'), C('#c4ab6a'), C('#d6c084'), C('#a99a5c')], 3, 0.3),
    tall: blades(14, 0.68, 0.045, 0.45, [C('#55703a'), C('#8ea35a'), C('#a9b06a')], 4),
    wheat: withHeads(blades(12, 0.85, 0.06, 0.15, [C('#5f8436'), C('#86ab4a'), C('#93b552')], 5, 0.5), 6, 0.85, C('#a8b85a'), 6, 0.04),
    wheatGold: withHeads(blades(12, 0.9, 0.06, 0.15, [C('#9c8740'), C('#d6b75a'), C('#e2c66c')], 7, 0.5), 7, 0.9, C('#e4c56a'), 8, 0.045),
    mustard: withHeads(blades(9, 0.95, 0.06, 0.2, [C('#4f7a2e'), C('#7aa040')], 9, 0.45), 12, 1.0, C('#f2cf1d'), 10, 0.08),
    carpet: blades(10, 0.2, 0.05, 0.7, [C('#557a2e'), C('#7ea445'), C('#93b752'), C('#6f9a3c')], 13, 0.5),
    carpetDry: blades(7, 0.22, 0.05, 0.8, [C('#8f7d4c'), C('#b9a467'), C('#cdb87c')], 14, 0.45),
    young: blades(10, 0.28, 0.06, 0.4, [C('#5d8a34'), C('#86b04c'), C('#94bd56')], 11, 0.5),
    cane: blades(7, 2.6, 0.1, 0.35, [C('#4f7a2e'), C('#6f9a3a'), C('#86ad48')], 12, 0.35),
  };
  const fl = (col, seed) => withHeads(blades(6, 0.34, 0.045, 0.4, [C('#4a6e2a'), C('#77a346')], seed), 7, 0.36, C(col), seed + 1, 0.038);
  DG.flowersY = fl('#f3d23a', 21); DG.flowersW = fl('#f4f1e6', 23); DG.flowersP = fl('#b86bd1', 25); DG.flowersR = fl('#e2552f', 27);
  const rock = (seed) => { const r = rng(seed), g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * noise2(x * 1.7 + seed, z * 1.7 + y * 2.3); p.setXYZ(i, x * k * 1.2, Math.max(-0.15, y * k * 0.62), z * k); } g.computeVertexNormals(); const c = paint(g, C('#ffffff')); const cc = c.attributes.color; for (let i = 0; i < cc.count; i++) { const v = 0.75 + r() * 0.25; cc.setXYZ(i, v, v, v); } c.userData.shared = true; return c; };
  DG.rock = rock(31);
  return DG;
}
const REG_DETAIL = {
  punjab: { carpet: ['carpet', 2.2], grass: [['meadow', 1.0], ['lush', 0.35], ['tall', 0.06]], flowers: [['flowersY', 0.06], ['flowersW', 0.05]], rockCol: '#8f8a7e', rocks: 0.001 },
  rajasthan: { carpet: ['carpetDry', 1.1], grass: [['dry', 0.7], ['meadow', 0.08]], flowers: [['flowersY', 0.01]], rockCol: '#b08a62', rocks: 0.004 },
  foothill: { carpet: ['carpet', 2.0], grass: [['meadow', 0.9], ['lush', 0.7], ['tall', 0.14]], flowers: [['flowersW', 0.05], ['flowersY', 0.04], ['flowersP', 0.03]], rockCol: '#7b7c74', rocks: 0.005 },
  ghats: { carpet: ['carpet', 2.4], grass: [['lush', 1.1], ['tall', 0.22], ['meadow', 0.3]], flowers: [['flowersW', 0.05], ['flowersP', 0.04], ['flowersR', 0.03]], rockCol: '#77736a', rocks: 0.005 },
  konkan: { carpet: ['carpet', 2.4], grass: [['lush', 1.2], ['tall', 0.26], ['meadow', 0.3]], flowers: [['flowersW', 0.05], ['flowersR', 0.04], ['flowersY', 0.04]], rockCol: '#8e4d35', rocks: 0.005 },
  kerala: { carpet: ['carpet', 2.6], grass: [['lush', 1.35], ['tall', 0.25], ['meadow', 0.35]], flowers: [['flowersW', 0.06], ['flowersR', 0.05], ['flowersY', 0.04]], rockCol: '#8c5a3e', rocks: 0.002 },
  coastal_tn: { carpet: ['carpet', 2.0], grass: [['meadow', 0.9], ['lush', 0.55], ['dry', 0.2]], flowers: [['flowersY', 0.05], ['flowersR', 0.04]], rockCol: '#8e7c66', rocks: 0.003 },
  coastal_ap: { carpet: ['carpet', 2.2], grass: [['lush', 0.9], ['meadow', 0.75], ['tall', 0.14]], flowers: [['flowersY', 0.05], ['flowersW', 0.04]], rockCol: '#8d6448', rocks: 0.003 },
  deccan: { carpet: ['carpet', 1.85], grass: [['meadow', 0.9], ['lush', 0.45], ['dry', 0.25], ['tall', 0.1]], flowers: [['flowersY', 0.03], ['flowersW', 0.02]], rockCol: '#7c766f', rocks: 0.004 },
  bengal: { carpet: ['carpet', 2.5], grass: [['lush', 1.15], ['meadow', 0.65], ['tall', 0.18]], flowers: [['flowersW', 0.06], ['flowersY', 0.05]], rockCol: '#787368', rocks: 0.001 },
  coalbelt: { carpet: ['carpetDry', 1.2], grass: [['dry', 0.55], ['meadow', 0.35]], flowers: [['flowersY', 0.01]], rockCol: '#454341', rocks: 0.007 },
  assam: { carpet: ['carpet', 2.7], grass: [['lush', 1.35], ['tall', 0.28], ['meadow', 0.45]], flowers: [['flowersW', 0.06], ['flowersP', 0.05], ['flowersY', 0.04]], rockCol: '#6f736b', rocks: 0.003 },
  himalaya: { carpet: ['carpet', 1.4], grass: [['meadow', 0.65], ['dry', 0.45], ['lush', 0.25]], flowers: [['flowersW', 0.04], ['flowersP', 0.03]], rockCol: '#6f767c', rocks: 0.012 },
  gangetic: { carpet: ['carpet', 2.1], grass: [['meadow', 0.95], ['lush', 0.35], ['tall', 0.08]], flowers: [['flowersY', 0.05], ['flowersW', 0.04]], rockCol: '#9a9280', rocks: 0.001 },
};
const CROP_GEO = ['wheat', 'young', 'wheatGold', 'mustard', 'cane', null, 'wheat'];
// Builds the near-camera detail for one chunk. avoidNear(s,d) excludes track bed, platforms, roads, water.
export function* detailChunk(path, ground, region, s0, s1, seed, avoidNear, quality = 'high', out = new THREE.Group()) {
  const regEff = ground.route?.biomes ? dominantRegionAt(ground.route, (s0 + s1) / 2) : region;
  const G = detailGeos(), M = mats(), cfg = REG_DETAIL[regEff] || REG_DETAIL.punjab, r = rng(seed);
  const q = typeof quality === 'number' ? quality : quality === 'high' ? 1 : quality === 'medium' ? 0.45 : 0.16;
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v = new V3(), sc = new V3(), p = {};
  const lists = new Map(); const push = (key, s, d, k, yaw = r() * PI * 2, sy = k) => {
    const y = ground.height(s, d); path.at(s, p); const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d;
    eu.set(0, yaw, 0); qt.setFromEuler(eu); m4.compose(v.set(x, y - 0.03, z), qt, sc.set(k, sy, k));
    if (!lists.has(key)) lists.set(key, []); lists.get(key).push(m4.clone());
  };
  const len = s1 - s0, area = (dmax) => len * dmax;
  // grass: dense along the line-side strip, thinning outward
  for (const [kind, dens] of cfg.grass) {
    const n = Math.round(area(85) * 2 * dens * 0.11 * q);
    for (let i = 0; i < n; i++) {
      if ((i & 2047) === 2047) yield;
      const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (4.9 + Math.pow(r(), 1.7) * 85);
      if (avoidNear(s, d)) continue;
      if ((regEff === 'punjab' || regEff === 'gangetic') && Math.abs(d) > 17 && r() < 0.85) { const f = fieldAt(regEff, s, d); if (f && CROP_GEO[f.crop]) continue; }
      push(kind, s, d, 0.53 + r() * 0.46,r()*PI*2,.41+r()*.34);
    }
  }
  yield;
  { const [kind, dens] = cfg.carpet, n = Math.round(len * 38 * 2 * dens * 0.11 * q);
    for (let i = 0; i < n; i++) { if ((i & 2047) === 2047) yield; const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (4.85 + Math.pow(r(), 1.3) * 38); if (avoidNear(s, d)) continue; if ((regEff === 'punjab' || regEff === 'gangetic') && Math.abs(d) > 17) { const f = fieldAt(regEff, s, d); if (f && CROP_GEO[f.crop]) continue; } push(kind, s, d, .84+r()*.42,r()*PI*2,.55+r()*.34); } }
  for (const [kind, dens] of cfg.flowers) { const n = Math.round(area(60) * 2 * dens * 0.11 * q); for (let i = 0; i < n; i++) { const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (5.2 + Math.pow(r(), 1.5) * 60); if (!avoidNear(s, d)) push(kind, s, d, 0.8 + r() * 0.5); } }
  yield;
  // crops in rows, matching the painted fields (Punjab & Gangetic plains)
  if ((regEff === 'punjab' || regEff === 'gangetic') && q > 0.15) {
    const dmax = q >= 0.9 ? 44 : 32, stepS = 1.55, stepD = 1.15;
    let rows = 0;
    for (const side of [-1, 1]) for (let s = Math.ceil(s0 / stepS) * stepS; s < s1; s += stepS) {
      if ((++rows % 30) === 0) yield;
      if (region === 'grand') { const rs = dominantRegionAt(ground.route, s); if (rs !== 'punjab' && rs !== 'gangetic') continue; }
      for (let ad = 17.5; ad < dmax; ad += stepD) {
        const d = side * ad, f = fieldAt(regEff, s, d);
        if (!f || !CROP_GEO[f.crop] || ad < f.d0 + 0.9 || ad > f.d1 - 0.9) continue;
        if (s < f.s0 + 1.0 || s > f.s1 - 1.0) continue;
        if (avoidNear(s, d)) continue;
        if (r() > q * (f.crop === 4 ? 0.8 : 1)) continue;
        push(CROP_GEO[f.crop], s + (r() - 0.5) * 0.4, d + (r() - 0.5) * 0.15, 0.85 + r() * 0.3, r() * PI * 2);
      }
    }
  }
  yield;
  // rocks and pebbles
  const nr = Math.round(area(200) * 2 * cfg.rocks * q);
  for (let i = 0; i < nr; i++) { const s = s0 + r() * len, d = (r() < 0.5 ? -1 : 1) * (6 + r() * 200); if (!avoidNear(s, d)) { const k = 0.25 + Math.pow(r(), 3) * 2.2; push('rock', s, d, k, r() * PI * 2, k * (0.7 + r() * 0.5)); } }
  for (const [key, list] of lists) {
    const isRock = key === 'rock', isCrop = ['wheat', 'young', 'wheatGold', 'mustard', 'cane'].includes(key);
    const im = new THREE.InstancedMesh(G[key], isRock ? M.rock : isCrop ? M.crop : M.grass, list.length);
    list.forEach((mm, i) => im.setMatrixAt(i, mm));
    if (isRock) { const c = C(cfg.rockCol); for (let i = 0; i < list.length; i++) im.setColorAt(i, c.clone().multiplyScalar(0.85 + r() * 0.3)); im.castShadow = true; }
    im.receiveShadow = true; im.computeBoundingSphere();
    out.add(im);
    yield;
  }
  return out;
}

/* ---------------- surfaces: wetness, water, grime ---------------- */
export const WET = { value: 0 };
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
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.time;
    sh.vertexShader = 'varying vec3 vWW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTime; varying vec3 vWW;\n' + sh.fragmentShader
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
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'water-' + scale + flow.join();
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
