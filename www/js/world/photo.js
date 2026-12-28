// Photo surfaces. The scans in assets/tex are public domain (CC0, Poly Haven); see assets/tex/CREDITS.md.
// They stream in after the world has started: until a picture arrives its material simply shows its plain colour.
import { THREE } from '../lib/util.js';

const CACHE = new Map();
export function photo(name, { srgb = true, repeat = 1 } = {}) {
  const key = name + repeat + srgb; if (CACHE.has(key)) return CACHE.get(key);
  // a mid-grey pixel stands in while loading (and for good where images cannot load, as in the tests)
  const t = new THREE.Texture(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = /^(ballast|paver|brick)$/.test(name) ? 4 : 2; t.userData = { photo: true };
  CACHE.set(key, t);
  if (typeof Image !== 'undefined') { const im = new Image(); im.onload = () => { t.image = im; t.needsUpdate = true; }; im.onerror = () => console.warn('texture missing: ' + name); im.src = 'assets/tex/' + name + '.webp'; }
  return t;
}
// The two plant atlases are needed whole before the first tree is built (the far trees are rendered from them), so the
// game waits for these at start-up. Without them the painted versions in foliage.js are used.
const ATLAS = {};
export function preloadPhotos() {
  for (const n of ['turf', 'aerial', 'rock']) photo(n, { srgb: false }); photo('ballast', { repeat: 2 }); // on their way early, not waited for
  return Promise.all(['leaves', 'cover'].map((n) => new Promise((done) => { const im = new Image(); im.onload = () => { ATLAS[n] = im; done(); }; im.onerror = done; im.src = 'assets/tex/' + n + '.webp'; })));
}
export const atlasImage = (n) => ATLAS[n] || null;
export const ready = (t) => ({ get value() { return t; } });
// Weathering for anything painted or rendered: the scan is projected in world space along the main axis of each face,
// so no UVs are needed and neighbouring parts never repeat the same marks. k = strength, scale = repeats per metre,
// streak = rain streaks and dirt gathering downwards on walls, frame = window glass with bars and a dark room behind.
export function weather(mat, { k = 1, scale = 0.45, bump = 0.5, frame = false } = {}) {
  const grain = photo('grain'), prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uGrain = ready(grain);
    sh.vertexShader = 'varying vec3 vPhW, vPhN; varying vec2 vPhU;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 phw = vec4(transformed, 1.0); vec3 phn = objectNormal;
  #ifdef USE_INSTANCING
    phw = instanceMatrix * phw; phn = mat3(instanceMatrix) * phn;
  #endif
  vPhW = (modelMatrix * phw).xyz; vPhN = mat3(modelMatrix) * phn; vPhU = uv; }`);
    sh.fragmentShader = 'uniform sampler2D uGrain; varying vec3 vPhW, vPhN; varying vec2 vPhU; float phGrain = 1.0; float phBar = 0.0;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 an = abs(vPhN); bool flat_ = an.y > max(an.x, an.z); vec2 pu = flat_ ? vPhW.xz : an.x > an.z ? vPhW.zy : vPhW.xy;
    vec3 g1 = texture2D(uGrain, pu * ${scale.toFixed(3)}).rgb * 2.0, g2 = texture2D(uGrain, pu * ${(scale * 0.137).toFixed(4)} + 0.37).rgb * 2.0;
    vec3 gr = g1 * mix(vec3(1.0), g2, 0.9); if (dot(g1, g1) < 0.001) gr = vec3(1.0);
    if (!flat_) { float st = texture2D(uGrain, vec2(pu.x * 0.31, pu.y * 0.012)).g * 2.0; if (st > 0.01) gr *= mix(1.0, st, 0.55); }
    phGrain = gr.g; diffuseColor.rgb *= mix(vec3(1.0), clamp(gr, 0.35, 1.7), ${k.toFixed(2)});
    ${frame ? `vec2 fu = vPhU, fw = fwidth(fu) * 0.75; float bx = min(min(fu.x, 1.0 - fu.x), min(abs(fu.x - 0.3333), abs(fu.x - 0.6667)) + 0.012), by = min(min(fu.y, 1.0 - fu.y), abs(fu.y - 0.64) + 0.006);
    phBar = max(1.0 - smoothstep(0.028 - fw.x, 0.028 + fw.x, bx), 1.0 - smoothstep(0.018 - fw.y, 0.018 + fw.y, by)); if (flat_) phBar = 1.0;
    float cell = fract(sin(dot(floor(vPhW * 0.31), vec3(12.99, 78.23, 37.72))) * 43758.5); // some panes have a blind half down
    vec3 room = mix(vec3(0.012, 0.016, 0.018), vec3(0.2, 0.19, 0.165), step(0.55, cell) * step(1.0 - 0.62 * fract(cell * 7.0), fu.y));
    diffuseColor.rgb = mix(room, vec3(0.42, 0.4, 0.36) * clamp(gr, 0.5, 1.4), phBar);` : ''} }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + (1.0 - phGrain) * 0.5), 0.04, 1.0);${frame ? ' roughnessFactor = mix(roughnessFactor, 0.8, phBar);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  ${bump ? `{ vec3 dpx = dFdx(vViewPosition), dpy = dFdy(vViewPosition); float hx = dFdx(phGrain), hy = dFdy(phGrain), near = 1.0 - smoothstep(6.0, 28.0, length(vViewPosition));
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float dt = dot(dpx, r1); if (abs(dt) > 1e-9) normal = normalize(abs(dt) * normal + sign(dt) * (hx * r1 + hy * r2) * ${(bump * 0.012).toFixed(4)} * near); }` : ''}`);
  };
  const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => ''; const base = prev && prev !== THREE.Material.prototype.onBeforeCompile ? ck() : '';
  mat.customProgramCacheKey = () => 'weather' + [k, scale, bump, frame].join() + base; return mat;
}
