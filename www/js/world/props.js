// Prefab geometries (vertex-coloured, merged) for instancing: trees, shrubs, people, animals,
// road vehicles, OHE masts, pylons. Plus shared world materials, including wind-sway foliage.
import { THREE, V3, PI, Batch, box, cyl, rng, tubeAlong, insulatorGeo, canvasTex } from '../lib/util.js';
import { fieldLayout, CROPS, FIELD_PERIOD } from './nature.js';
import { NIGHT } from './life.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const shared = { time: { value: 0 } };
const C = (h) => new THREE.Color(h);
export const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
export const VCmetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 });
export const FOLIAGE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
FOLIAGE.onBeforeCompile = (sh) => {
  sh.uniforms.uTime = shared.time;
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  #else
  vec3 ip = vec3(0.0);
  #endif
  float sway = max(0.0, position.y - 1.6) * 0.025;
  transformed.x += sin(uTime * 1.3 + ip.x * 0.05 + ip.z * 0.07) * sway;
  transformed.z += cos(uTime * 1.07 + ip.x * 0.06) * sway * 0.7;`);
};
FOLIAGE.customProgramCacheKey = () => 'foliage';
for (const m of [VC, VCmetal, FOLIAGE]) m.side = THREE.FrontSide;

function prefab(fill) {
  const b = new Batch(); const tmp = new THREE.Group();
  fill(b, VC);
  b.build(tmp);
  const g = tmp.children[0].geometry; g.userData.shared = true; g.computeBoundingSphere();
  return g;
}
const blob = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
function jitter(geo, amt, seed) { const r = rng(seed), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (r() - 0.5) * amt; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } geo.computeVertexNormals(); return geo; }

export const PREFAB = {};
// phones / Low: OHE insulators with 6 lathe segments and 3 sheds (about 600 triangles per mast instead of 2,100)
export function initPrefabs(lite = false) {
  if (PREFAB.round) { PREFAB.ohe = lite ? (PREFAB._oheLo ||= oheMast(true)) : PREFAB._oheHi; return PREFAB; }
  const bark = C('#5b4632'), pale = C('#b9ab92');
  PREFAB.round = prefab((b, m) => {
    b.add(cyl(0.16, 3.2, 7, 0.24), m, 0, 1.6, 0, 0, 0, 0, 1, 1, 1, bark);
    const greens = ['#3f6a2a', '#4d7a31', '#365e25', '#56843a'];
    [[0, 4.4, 0, 2.1], [1.1, 4.0, 0.5, 1.5], [-1.0, 4.1, -0.4, 1.6], [0.2, 5.3, -0.3, 1.5], [-0.3, 4.0, 1.1, 1.4]].forEach(([x, y, z, r], i) => b.add(jitter(blob(r, 1), 0.25, i + 3), m, x, y, z, 0, 0, 0, 1, 0.8, 1, C(greens[i % 4])));
  });
  PREFAB.tall = prefab((b, m) => {
    b.add(cyl(0.12, 9, 6, 0.2), m, 0, 4.5, 0, 0, 0, 0, 1, 1, 1, pale);
    for (let i = 0; i < 4; i++) b.add(jitter(blob(1.1, 1), 0.3, i + 11), m, (i % 2 - 0.5) * 0.6, 7.2 + i * 1.3, (i % 3 - 1) * 0.4, 0, 0, 0, 0.8, 1.3, 0.8, C(i % 2 ? '#5d7f45' : '#4c6e3a'));
  });
  PREFAB.khejri = prefab((b, m) => {
    b.add(cyl(0.14, 2.4, 6, 0.22), m, 0, 1.2, 0, 0, 0, 0.12, 1, 1, 1, bark);
    b.rod(new V3(0, 2.0, 0), new V3(0.9, 2.8, 0.3), 0.08, m, 5, bark); b.rod(new V3(0, 2.1, 0), new V3(-0.8, 2.7, -0.4), 0.08, m, 5, bark);
    [[0, 3.0, 0, 1.8], [1.0, 2.9, 0.4, 1.2], [-0.9, 2.85, -0.4, 1.3]].forEach(([x, y, z, r], i) => b.add(jitter(blob(r, 1), 0.35, i + 21), m, x, y, z, 0, 0, 0, 1.3, 0.45, 1.3, C(i ? '#7d8a4a' : '#6e7d42')));
  });
  PREFAB.shrub = prefab((b, m) => { b.add(jitter(blob(0.9, 1), 0.35, 31), m, 0, 0.55, 0, 0, 0, 0, 1.2, 0.7, 1.2, C('#5f7339')); b.add(jitter(blob(0.6, 1), 0.3, 32), m, 0.6, 0.45, 0.3, 0, 0, 0, 1, 0.7, 1, C('#6c7f3d')); });
  PREFAB.forest = prefab((b, m) => {
    b.add(cyl(0.25, 6, 7, 0.4), m, 0, 3, 0, 0, 0, 0, 1, 1, 1, C('#4a3a2a'));
    [[0, 7.2, 0, 3.2], [1.6, 6.4, 0.8, 2.3], [-1.5, 6.6, -0.6, 2.4], [0.3, 8.6, -0.4, 2.2]].forEach(([x, y, z, r], i) => b.add(jitter(blob(r, 1), 0.3, i + 41), m, x, y, z, 0, 0, 0, 1, 0.85, 1, C(['#2f5a22', '#3a6b28', '#28501d', '#447530'][i])));
  });
  PREFAB.palm = prefab((b, m) => {
    b.add(tubeAlong([new V3(0, 0, 0), new V3(0.3, 3, 0), new V3(0.9, 6, 0.2), new V3(1.4, 8.5, 0.3)], 0.18, 10, 6), m, 0, 0, 0, 0, 0, 0, 1, 1, 1, C('#7a6a52'));
    for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; b.add(box(3.2, 0.06, 0.55), m, 1.4 + Math.cos(a) * 1.4, 8.2 - 0.5, 0.3 + Math.sin(a) * 1.4, 0, -a, -0.45, 1, 1, 1, C(i % 2 ? '#4f7f2a' : '#5d8f33')); }
    b.add(blob(0.4, 0), m, 1.4, 8.3, 0.3, 0, 0, 0, 1, 1, 1, C('#6b5a2a'));
  });
  PREFAB.haystack = prefab((b, m) => { b.add(cyl(1.6, 1.8, 12, 1.7), m, 0, 0.9, 0, 0, 0, 0, 1, 1, 1, C('#c9a75a')); b.add(new THREE.ConeGeometry(1.75, 1.6, 12), m, 0, 2.6, 0, 0, 0, 0, 1, 1, 1, C('#b8954a')); });
  const person = (shirt, pants, skin = '#8a5a3c', hair = '#1d1a17', saree) => prefab((b, m) => {
    if (saree) b.add(cyl(0.2, 1.0, 8, 0.28), m, 0, 0.5, 0, 0, 0, 0, 1, 1, 1, C(pants));
    else for (const z of [-0.09, 0.09]) b.add(box(0.13, 0.85, 0.14), m, 0, 0.43, z, 0, 0, 0, 1, 1, 1, C(pants));
    b.add(box(0.24, 0.62, 0.38), m, 0, 1.15, 0, 0, 0, 0, 1, 1, 1, C(shirt));
    for (const z of [-0.23, 0.23]) b.add(box(0.11, 0.58, 0.1), m, 0, 1.12, z, 0, 0, 0, 1, 1, 1, C(shirt));
    b.add(new THREE.SphereGeometry(0.12, 8, 6), m, 0, 1.6, 0, 0, 0, 0, 1, 1, 1, C(skin));
    b.add(new THREE.SphereGeometry(0.125, 8, 4, 0, PI * 2, 0, PI / 2), m, -0.01, 1.62, 0, 0, 0, 0, 1, 1, 1, C(hair));
    if (saree) b.add(box(0.26, 0.5, 0.06), m, 0.02, 1.2, 0.2, 0.3, 0, 0, 1, 1, 1, C(pants));
  });
  PREFAB.people = [person('#f2f2ee', '#2b3a55'), person('#c0392b', '#c0392b', '#8a5a3c', '#1d1a17', true), person('#2e6db4', '#3b3b3b'), person('#e6a020', '#7a2f8a', '#7a4e33', '#1d1a17', true), person('#f5f0e0', '#f5f0e0'), person('#3b7d3b', '#2b2b2b')];
  PREFAB.staff = person('#f5f5f5', '#f5f5f5', '#8a5a3c', '#222');
  PREFAB.buffalo = prefab((b, m) => {
    const k = C('#26221f');
    b.add(box(2.0, 0.9, 0.9), m, 0, 1.2, 0, 0, 0, 0, 1, 1, 1, k); b.add(box(0.6, 0.5, 0.45), m, 1.2, 1.25, 0, 0, 0, -0.4, 1, 1, 1, k);
    for (const [x, z] of [[0.7, 0.3], [0.7, -0.3], [-0.7, 0.3], [-0.7, -0.3]]) b.add(box(0.18, 0.8, 0.18), m, x, 0.4, z, 0, 0, 0, 1, 1, 1, k);
    for (const z of [-0.25, 0.25]) b.rod(new V3(1.3, 1.5, z), new V3(1.1, 1.6, z * 2.2), 0.04, m, 5, C('#3a3530'));
  });
  PREFAB.cow = prefab((b, m) => {
    const w = C('#e8e3d8');
    b.add(box(1.7, 0.75, 0.7), m, 0, 1.1, 0, 0, 0, 0, 1, 1, 1, w); b.add(box(0.5, 0.4, 0.36), m, 1.0, 1.2, 0, 0, 0, -0.3, 1, 1, 1, w);
    b.add(box(0.4, 0.3, 0.5), m, 0.25, 1.55, 0, 0, 0, 0, 1, 1, 1, w);
    for (const [x, z] of [[0.6, 0.25], [0.6, -0.25], [-0.6, 0.25], [-0.6, -0.25]]) b.add(box(0.15, 0.75, 0.15), m, x, 0.38, z, 0, 0, 0, 1, 1, 1, w);
  });
  PREFAB.camel = prefab((b, m) => {
    const t = C('#b88a52');
    b.add(box(1.8, 0.9, 0.7), m, 0, 2.0, 0, 0, 0, 0, 1, 1, 1, t); b.add(blob(0.55, 1), m, -0.1, 2.55, 0, 0, 0, 0, 1, 0.9, 0.9, t);
    b.rod(new V3(0.85, 2.1, 0), new V3(1.35, 2.9, 0), 0.16, m, 6, t); b.add(box(0.6, 0.28, 0.26), m, 1.55, 2.95, 0, 0, 0, 0, 1, 1, 1, t);
    for (const [x, z] of [[0.65, 0.22], [0.65, -0.22], [-0.65, 0.22], [-0.65, -0.22]]) b.add(box(0.14, 1.6, 0.14), m, x, 0.8, z, 0, 0, 0, 1, 1, 1, t);
  });
  // vehicles: body (vertex colours) + headlights + tail-lights as material groups, so lights glow at night
  const vehicle = (kind, col) => {
    const b = new Batch(), m = VC, c = C(col), glass = C('#1b232c'), tyre = C('#141414'), chrome = C('#bfc3c7');
    const lights = (fx, fy, fz, bx, by, bz, single = false) => { for (const s of single ? [0] : [-1, 1]) { b.add(box(0.06, 0.16, 0.26), NIGHT.head, fx, fy, s * fz); b.add(box(0.06, 0.12, 0.22), NIGHT.tail, bx, by, s * bz); } };
    const wheels = (xs, r, z) => { for (const x of xs) for (const s of [-1, 1]) b.add(cyl(r, 0.22, 12), m, x, r, s * z, PI / 2, 0, 0, 1, 1, 1, tyre); };
    if (kind === 'car') { b.add(box(3.9, 0.7, 1.7), m, 0, 0.65, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(2.2, 0.55, 1.55), m, -0.2, 1.25, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(2.24, 0.42, 1.58), m, -0.2, 1.25, 0, 0, 0, 0, 1, 1, 1, glass); b.add(box(0.05, 0.12, 1.2), m, 1.96, 0.5, 0, 0, 0, 0, 1, 1, 1, chrome); wheels([-1.2, 1.25], 0.32, 0.8); lights(1.95, 0.72, 0.6, -1.96, 0.78, 0.65); }
    if (kind === 'bike' || kind === 'cycle') { const bike = kind === 'bike'; for (const x of [-0.62, 0.62]) b.add(new THREE.TorusGeometry(bike ? 0.3 : 0.33, bike ? 0.07 : 0.025, 6, 14), m, x, bike ? 0.32 : 0.34, 0, 0, 0, 0, 1, 1, 1, tyre);
      if (bike) { b.add(box(0.9, 0.3, 0.3), m, 0, 0.62, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(0.6, 0.12, 0.28), m, -0.2, 0.83, 0, 0, 0, 0, 1, 1, 1, C('#151515')); b.rod(new V3(0.62, 0.32, 0), new V3(0.5, 1.0, 0), 0.03, m, 5, chrome); b.add(box(0.06, 0.04, 0.7), m, 0.5, 1.02, 0, 0, 0, 0, 1, 1, 1, chrome); lights(0.62, 0.86, 0, -0.62, 0.72, 0, true); }
      else { b.rod(new V3(-0.62, 0.34, 0), new V3(0.05, 0.85, 0), 0.025, m, 5, c); b.rod(new V3(0.05, 0.85, 0), new V3(0.62, 0.34, 0), 0.025, m, 5, c); b.rod(new V3(0.5, 0.95, 0), new V3(0.62, 0.34, 0), 0.025, m, 5, c); b.add(box(0.06, 0.03, 0.55), m, 0.5, 0.97, 0, 0, 0, 0, 1, 1, 1, chrome); }
      // rider
      const shirt = C(['#f2f2ee', '#2e6db4', '#c0392b', '#3b7d3b', '#e6a020'][Math.floor(Math.abs(c.r * 13 + c.g * 7) * 10) % 5]);
      b.add(box(0.28, 0.6, 0.38), m, -0.12, 1.3, 0, 0, 0, -0.25, 1, 1, 1, shirt); b.add(new THREE.SphereGeometry(0.13, 8, 6), m, -0.04, 1.75, 0, 0, 0, 0, 1, 1, 1, bike ? C('#202020') : C('#8a5a3c'));
      for (const z of [-0.12, 0.12]) { b.rod(new V3(-0.15, 0.98, z), new V3(0.15, 0.95, z), 0.07, m, 5, C('#2b3a55')); b.rod(new V3(0.15, 0.95, z), new V3(0.1, 0.45, z * 1.6), 0.06, m, 5, C('#2b3a55')); b.rod(new V3(-0.05, 1.5, z * 2.2), new V3(0.45, 1.05, z * 3.5), 0.045, m, 4, shirt); } }
    if (kind === 'lorry') { const cab = C('#e8701a'); b.add(box(1.9, 2.3, 2.45), m, 3.2, 1.75, 0, 0, 0, 0, 1, 1, 1, cab); b.add(box(0.06, 0.8, 2.1), m, 4.16, 2.2, 0, 0, 0, 0, 1, 1, 1, glass); b.add(box(0.5, 0.6, 2.5), m, 3.3, 3.2, 0, 0, 0, 0, 1, 1, 1, C('#d63b2f'));
      b.add(box(5.8, 2.0, 2.45), m, -0.85, 1.85, 0, 0, 0, 0, 1, 1, 1, c); for (let i = 0; i < 6; i++) b.add(box(5.82, 0.12, 2.47), m, -0.85, 1.0 + i * 0.36, 0, 0, 0, 0, 1, 1, 1, i % 2 ? C('#f1c40f') : C('#27ae60'));
      b.add(new THREE.SphereGeometry(1.25, 10, 6, 0, PI * 2, 0, PI / 2), m, -0.85, 2.85, 0, 0, 0, 0, 2.3, 0.6, 1, C('#d8c8a0')); b.add(box(8, 0.25, 1.6), m, 0.5, 0.8, 0, 0, 0, 0, 1, 1, 1, C('#222')); wheels([-2.8, -1.7, 3.0], 0.5, 1.1); lights(4.2, 1.15, 0.95, -3.76, 1.0, 1.0); }
    if (kind === 'bus') { b.add(box(10.5, 2.4, 2.5), m, 0, 1.75, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(10.55, 0.8, 2.52), m, 0, 2.25, 0, 0, 0, 0, 1, 1, 1, glass); b.add(box(0.1, 1.2, 2.3), m, 5.26, 2.1, 0, 0, 0, 0, 1, 1, 1, glass); b.add(box(10.5, 0.15, 2.52), m, 0, 1.1, 0, 0, 0, 0, 1, 1, 1, C('#f3f3f0')); b.add(box(10.3, 0.35, 2.2), m, 0, 3.12, 0, 0, 0, 0, 1, 1, 1, C('#8a8f96')); wheels([-3.4, 3.5], 0.5, 1.15); lights(5.27, 0.95, 0.95, -5.27, 1.0, 1.0); }
    if (kind === 'truck') { lights(4.22, 1.1, 0.9, -3.62, 1.0, 1.0); b.add(box(2.0, 2.1, 2.4), m, 3.2, 1.6, 0, 0, 0, 0, 1, 1, 1, C('#e8a317')); b.add(box(0.08, 0.8, 2.0), m, 4.21, 2.1, 0, 0, 0, 0, 1, 1, 1, glass); b.add(box(5.6, 2.2, 2.45), m, -0.8, 1.9, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(5.62, 0.3, 2.47), m, -0.8, 2.85, 0, 0, 0, 0, 1, 1, 1, C('#d63b2f')); b.add(box(8, 0.25, 1.6), m, 0.5, 0.8, 0, 0, 0, 0, 1, 1, 1, C('#222')); wheels([-2.8, -1.7, 3.0], 0.5, 1.1); }
    if (kind === 'auto') { lights(1.25, 0.95, 0, -1.22, 0.7, 0.55, true); b.add(box(2.4, 0.9, 1.35), m, 0, 0.75, 0, 0, 0, 0, 1, 1, 1, C('#2f8a3a')); b.add(box(1.9, 0.12, 1.38), m, -0.1, 1.85, 0, 0, 0, 0, 1, 1, 1, C('#f2c21b')); for (const z of [-0.62, 0.62]) b.add(box(0.05, 0.75, 0.05), m, 0.7, 1.45, z, 0, 0, 0, 1, 1, 1, chrome); b.add(box(0.05, 0.6, 1.2), m, 0.82, 1.45, 0, 0, 0, 0, 1, 1, 1, glass); wheels([-0.7], 0.22, 0.6); b.add(cyl(0.22, 0.14, 10), m, 0.95, 0.22, 0, PI / 2, 0, 0, 1, 1, 1, tyre); }
    if (kind === 'tractor') { lights(1.52, 1.25, 0.4, -5.42, 1.1, 0.8); b.add(box(1.8, 0.9, 1.0), m, 0.6, 1.2, 0, 0, 0, 0, 1, 1, 1, c); b.add(box(0.9, 0.3, 1.6), m, -0.6, 1.7, 0, 0, 0, 0, 1, 1, 1, c); b.add(cyl(0.05, 0.8, 6), m, 1.2, 2.0, 0.25, 0, 0, 0, 1, 1, 1, C('#222')); for (const s of [-1, 1]) { b.add(cyl(0.75, 0.4, 14), m, -0.6, 0.75, s * 0.85, PI / 2, 0, 0, 1, 1, 1, tyre); b.add(cyl(0.42, 0.25, 12), m, 1.2, 0.42, s * 0.65, PI / 2, 0, 0, 1, 1, 1, tyre); } b.add(box(4, 0.9, 2.0), m, -3.4, 1.1, 0, 0, 0, 0, 1, 1, 1, C('#5b7d2e')); }
    const tmp = new THREE.Group(); b.build(tmp); const geos = [], mats = [];
    for (const o of tmp.children) { const g = o.geometry; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); if (!g.attributes.color) { const n = g.attributes.position.count, cc = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); } geos.push(g); mats.push(o.material); }
    const geo = mergeGeometries(geos, true); geo.userData.shared = true; geo.computeBoundingSphere();
    return { geo, mats };
  };
  PREFAB.vehicles = [['car', vehicle('car', '#d8d8d4')], ['car', vehicle('car', '#b22d2d')], ['car', vehicle('car', '#2d4f8a')], ['bus', vehicle('bus', '#c43b2c')], ['bus', vehicle('bus', '#2a6db3')], ['truck', vehicle('truck', '#3d7bb5')], ['auto', vehicle('auto', '#2f8a3a')], ['tractor', vehicle('tractor', '#c0392b')], ['bike', vehicle('bike', '#1f1f22')], ['bike', vehicle('bike', '#b82a2a')], ['bike', vehicle('bike', '#2a4f9a')], ['cycle', vehicle('cycle', '#2a2a2a')], ['lorry', vehicle('lorry', '#2e86c1')], ['auto', vehicle('auto', '#2f8a3a')], ['car', vehicle('car', '#f2f2f0')]];
  // OHE mast + cantilever, local frame: x along track, z lateral (right positive), mast at z = 3.4
  PREFAB._oheHi = oheMast(false);
  PREFAB.pylon = prefab((b, m) => {
    const s = C('#8d939a');
    const legs = [[-2, -2], [2, -2], [2, 2], [-2, 2]];
    for (const [x, z] of legs) b.rod(new V3(x, 0, z), new V3(x * 0.25, 30, z * 0.25), 0.12, m, 4, s);
    for (let k = 0; k < 6; k++) { const y0 = k * 5, y1 = y0 + 5, f0 = 1 - y0 / 40, f1 = 1 - y1 / 40; for (let i = 0; i < 4; i++) { const [ax, az] = legs[i], [bx, bz] = legs[(i + 1) % 4]; b.rod(new V3(ax * f0, y0, az * f0), new V3(bx * f1, y1, bz * f1), 0.05, m, 3, s); } }
    for (const y of [22, 27]) b.rod(new V3(0, y, -7), new V3(0, y, 7), 0.12, m, 4, s);
    for (const y of [22, 27]) for (const z of [-6.5, 6.5]) b.add(insulatorGeo(1.2, 8, 0.05, 0.12), m, 0, y - 1.2, z, 0, 0, 0, 1, 1, 1, C('#c8cdd2'));
  });
  PREFAB.ohe = lite ? (PREFAB._oheLo ||= oheMast(true)) : PREFAB._oheHi;
  return PREFAB;
}

function oheMast(lite) {
  return prefab((b, m) => {
    const steel = C('#8a9097'), ins = C('#7b4630'), mz = 3.4;
    const ib = new THREE.Shape([[-0.12, -0.15], [0.12, -0.15], [0.12, -0.13], [0.012, -0.13], [0.012, 0.13], [0.12, 0.13], [0.12, 0.15], [-0.12, 0.15], [-0.12, 0.13], [-0.012, 0.13], [-0.012, -0.13], [-0.12, -0.13]].map(([a, c]) => new THREE.Vector2(a, c)));
    b.add(new THREE.ExtrudeGeometry(ib, { depth: 8.6, bevelEnabled: false }), m, 0, -0.6, mz, -PI / 2, 0, 0, 1, 1, 1, steel);
    b.add(box(0.9, 0.5, 0.9), m, 0, -0.45, mz, 0, 0, 0, 1, 1, 1, C('#a9a7a0'));
    b.rod(new V3(0, 7.25, mz), new V3(0, 7.0, -0.4), 0.035, m, 6, steel);
    b.rod(new V3(0, 6.0, mz), new V3(0, 6.95, -0.2), 0.035, m, 6, steel);
    b.rod(new V3(0, 6.0, 0.6), new V3(0, 6.35, mz - 0.4), 0.03, m, 6, steel);
    b.add((lite ? insulatorGeo(0.5, 3, 0.03, 0.07, 6) : insulatorGeo(0.5, 6, 0.03, 0.07)), m, 0, 7.18, mz - 0.25, PI / 2 * 0.98, 0, 0, 1, 1, 1, ins);
    b.add((lite ? insulatorGeo(0.5, 3, 0.03, 0.07, 6) : insulatorGeo(0.5, 6, 0.03, 0.07)), m, 0, 6.0, mz - 0.25, PI / 2 * 0.98, 0, 0, 1, 1, 1, ins);
    b.rod(new V3(0, 6.3, 0.35), new V3(0.6, 5.58, 0), 0.018, m, 5, steel);
    b.add(box(0.2, 0.18, 0.24), m, 0, 8.1, mz, 0, 0, 0, 1, 1, 1, C('#2b2e32'));
  });
}

// Ground textures per region. u runs along the track (repeat 400 m), v across it (-620..620 m).
export function groundTexture(region) {
  const r = rng(region.length * 977);
  const tex = canvasTex(2048, 2048, (g, w, h) => {
    const V = (d) => (d + 620) / 1240 * h, U = (s) => (s / FIELD_PERIOD) * w;
    if (region === 'punjab' || region === 'gangetic') {
      g.fillStyle = '#7d6a4d'; g.fillRect(0, 0, w, h);
      const F = fieldLayout(region);
      for (const f of F) {
        const x0 = U(f.c0), x1 = U(f.c1), y0 = V(f.side * f.d0), y1 = V(f.side * f.d1), top = Math.min(y0, y1), hh = Math.abs(y1 - y0), ww = x1 - x0;
        const base = new THREE.Color(CROPS[f.crop]);
        // gradient across the field (watering / sowing date) and a slightly different neighbour tone
        const c1 = base.clone().offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.06), c2 = base.clone().offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.08);
        const gr = r() < 0.5 ? g.createLinearGradient(x0, 0, x1, 0) : g.createLinearGradient(0, top, 0, top + hh); gr.addColorStop(0, '#' + c1.getHexString()); gr.addColorStop(1, '#' + c2.getHexString());
        g.fillStyle = gr; g.fillRect(x0, top, ww, hh);
        // patches: thin growth, weeds, wet soil, a cut strip in ripe fields
        for (let k = 0; k < 14 + ww * hh / 900; k++) { const dark = r() < 0.5; g.fillStyle = dark ? `rgba(40,35,20,${0.05 + r() * 0.08})` : `rgba(240,235,190,${0.04 + r() * 0.07})`; g.beginPath(); g.ellipse(x0 + r() * ww, top + r() * hh, 4 + r() * ww * 0.25, 2 + r() * hh * 0.2, r() * PI, 0, PI * 2); g.fill(); }
        if (f.crop === 5) for (let k = 0; k < hh; k += 2) { g.fillStyle = `rgba(${r() < 0.5 ? '60,45,30' : '150,120,90'},0.12)`; g.fillRect(x0, top + k, ww, 1); }
        if (f.crop === 2 && r() < 0.5) { g.fillStyle = 'rgba(110,80,40,0.35)'; g.fillRect(x0 + ww * r() * 0.5, top, ww * 0.25, hh); }
        // bund: a narrow raised earth path round every field
        g.strokeStyle = `rgba(${150 + r() * 20},${132 + r() * 15},${100},0.9)`; g.lineWidth = 1.6; g.strokeRect(x0 + 0.8, top + 0.8, ww - 1.6, hh - 1.6);
      }
      // irrigation channels along some column edges
      for (const f of F) if (f.d0 === 16 && r() < 0.35) { g.fillStyle = 'rgba(70,90,95,0.55)'; const x = U(f.c0); g.fillRect(x - 1, V(f.side > 0 ? 16 : -620), 2.2, Math.abs(V(620) - V(16))); }
      // mud paths: farm tracks run out from the line along some holding edges, worn to bare earth with wheel ruts
      const cols = [...new Set(F.map((f) => f.side + ':' + f.c0))];
      for (const key of cols) { if (r() > 0.32) continue; const [sd, c0] = key.split(':').map(Number), x = U(c0); const len = 120 + r() * 480, y0 = V(sd * 16), y1 = V(sd * (16 + len));
        g.fillStyle = 'rgba(158,128,92,0.95)'; g.fillRect(x - 2.2, Math.min(y0, y1), 4.4, Math.abs(y1 - y0)); g.fillStyle = 'rgba(120,95,65,0.6)'; g.fillRect(x - 1.4, Math.min(y0, y1), 0.8, Math.abs(y1 - y0)); g.fillRect(x + 0.6, Math.min(y0, y1), 0.8, Math.abs(y1 - y0)); }
      g.fillStyle = '#6f7f45'; g.fillRect(0, V(-16), w, V(16) - V(-16));
      for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '40,60,20' : '150,170,90'},.25)`; g.fillRect(r() * w, V(-16) + r() * (V(16) - V(-16)), 2, 2); }
      g.fillStyle = '#8f8676'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
      // encode each field's row direction in alpha for the ground shader
      const img = g.getImageData(0, 0, w, h), D = img.data; for (let i = 3; i < D.length; i += 4) D[i] = 176;
      for (const f of F) { const a = f.rows === 1 ? 255 : f.rows === 2 ? 214 : 176, x0 = Math.ceil(U(f.c0) + 1.5), x1 = Math.floor(U(f.c1) - 1.5), y0 = Math.ceil(Math.min(V(f.side * f.d0), V(f.side * f.d1)) + 1.5), y1 = Math.floor(Math.max(V(f.side * f.d0), V(f.side * f.d1)) - 1.5); for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) D[(y * w + x) * 4 + 3] = a; }
      g.putImageData(img, 0, 0);
    } else if (region === 'rajasthan') {
      g.fillStyle = '#d4b483'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(160,120,70,.16)' : 'rgba(250,230,190,.18)'; g.fillRect(r() * w, r() * h, 2 + r() * 14, 1 + r() * 3); }
      for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${90 + r() * 40},${100 + r() * 30},55,.45)`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(190,150,100,.25)'; g.beginPath(); g.ellipse(r() * w, r() * h, 40 + r() * 120, 10 + r() * 30, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#a89a86'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'konkan') {
      g.fillStyle = '#538237'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 20000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(35,75,25,.2)' : 'rgba(130,175,70,.2)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 5, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(176,78,42,.52)'; g.beginPath(); g.ellipse(r() * w, r() * h, 18 + r() * 70, 8 + r() * 22, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#9a5436'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'himalaya') {
      g.fillStyle = '#40563c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 18000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(26,42,28,.24)' : 'rgba(115,128,118,.22)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 140; i++) { g.fillStyle = 'rgba(128,136,144,.42)'; g.beginPath(); g.ellipse(r() * w, r() * h, 20 + r() * 75, 10 + r() * 24, r() * PI, 0, PI * 2); g.fill(); }
      // crisp alpine frost & snow drifts on upper mountain banks
      for (let i = 0; i < 160; i++) {
        const yy = r() < 0.72 ? (r() < 0.5 ? r() * h * 0.36 : h - r() * h * 0.36) : r() * h;
        g.fillStyle = `rgba(232,240,248,${0.32 + r() * 0.42})`;
        g.beginPath(); g.ellipse(r() * w, yy, 18 + r() * 70, 8 + r() * 26, r() * PI, 0, PI * 2); g.fill();
      }
      g.fillStyle = '#7c8288'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'grand') {
      g.fillStyle = '#e7eae4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 20000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.07)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4.5, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 100; i++) { g.fillStyle = r() > 0.5 ? 'rgba(90,92,86,.08)' : 'rgba(220,218,208,.08)'; g.beginPath(); g.ellipse(r() * w, r() * h, 18 + r() * 75, 8 + r() * 24, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#928e85'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'deccan') {
      g.fillStyle = '#5c7838'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 22000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(110,85,48,.16)' : 'rgba(130,165,70,.2)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 120; i++) { g.fillStyle = 'rgba(124,104,76,.32)'; g.beginPath(); g.ellipse(r() * w, r() * h, 16 + r() * 64, 8 + r() * 22, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#7e664b'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'coalbelt') {
      g.fillStyle = '#5c574b'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 20000; i++) { g.fillStyle = r() > 0.45 ? 'rgba(25,25,28,.28)' : 'rgba(110,104,92,.2)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4.5, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 110; i++) { g.fillStyle = 'rgba(30,30,34,.45)'; g.beginPath(); g.ellipse(r() * w, r() * h, 14 + r() * 55, 7 + r() * 18, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#4e4b47'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else if (region === 'assam') {
      g.fillStyle = '#3f7d2f'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 22000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(32,78,24,.22)' : 'rgba(92,162,56,.24)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4.5, 0, PI * 2); g.fill(); }
      g.fillStyle = '#7e5a42'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    } else {
      g.fillStyle = '#4f8a34'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 24000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(30,70,20,.22)' : 'rgba(120,170,70,.2)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 5, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(150,75,40,.45)'; g.beginPath(); g.ellipse(r() * w, r() * h, 16 + r() * 60, 6 + r() * 18, r() * PI, 0, PI * 2); g.fill(); }
      for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(160,190,80,.3)'; g.beginPath(); g.ellipse(r() * w, r() * h, 40 + r() * 100, 20 + r() * 40, r() * PI, 0, PI * 2); g.fill(); }
      g.fillStyle = '#8a5a3e'; g.fillRect(0, V(-4.5), w, V(4.5) - V(-4.5));
    }
  });
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
export function wallTexture() {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    g.fillStyle = '#2a2e35'; g.fillRect(w * 0.3, h * 0.35, w * 0.4, h * 0.35);
    g.fillStyle = '#6a4a32'; g.fillRect(w * 0.3, h * 0.35, w * 0.4, h * 0.04);
    g.strokeStyle = '#d9d4c8'; g.lineWidth = 6; g.strokeRect(w * 0.3, h * 0.35, w * 0.4, h * 0.35);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
