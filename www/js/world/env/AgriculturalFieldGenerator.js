// AgriculturalFieldGenerator.js: Assam contoured tea garden bushes & shade canopies,
// plus re-exported crop/canal field layout helpers from nature.js / features.js.
import { THREE, V3, rng, clamp } from '../../lib/util.js';
import { biomeWeightsAt } from '../route.js';
import { NIGHT_U } from '../nature.js';
import { SPRAY, leafAtlas, foliageMaterial } from '../foliage.js';
export { CROPS, FIELD_PERIOD, fieldLayout, fieldAt } from '../nature.js';
export { canalChunk } from '../features.js';

/* ---------------- tea gardens of the plains of Assam ----------------
   Tea is kept as a low table of bushes: waist high, plucked flat on top, one bush against the next, a narrow furrow between two rows.
   A piece of row is a rounded body covered with small leaves; the rows next to the train carry sprays of leaves on it as well. */
const ROW = 1.5, LONG = 3.2;
let TEA = null, TEA_MAT = null;

function teaBody(near, seed) {
  const r = rng(seed), p = [], n = [], t = [], c = [], id = [], S = SPRAY.compound;
  // across the row: [z, y, how light]
  const rim = near ? [[-0.56, -0.25, 0.2], [-0.66, 0.34, 0.46], [-0.5, 0.68, 0.86], [-0.18, 0.79, 1], [0.18, 0.8, 1], [0.5, 0.68, 0.86], [0.66, 0.34, 0.46], [0.56, -0.25, 0.2]] : [[-0.56, -0.25, 0.2], [-0.64, 0.45, 0.55], [-0.36, 0.77, 0.95], [0.36, 0.77, 0.95], [0.64, 0.45, 0.55], [0.56, -0.25, 0.2]];
  // along the row: two bushes that touch
  const ring = near ? [[-1.7, 0.8], [-1.25, 1], [-0.4, 1.02], [0, 0.82], [0.4, 1], [1.25, 1.02], [1.7, 0.8]] : [[-1.7, 0.86], [-0.8, 1], [0, 0.88], [0.8, 1], [1.7, 0.86]], W = rim.length;
  const put = (x, y, z, nx, ny, nz, u, v, k, hue = 0) => { const l = Math.hypot(nx, ny, nz) || 1; p.push(x, y, z); n.push(nx / l, ny / l, nz / l); t.push(S[0] + S[2] * u, S[1] + S[3] * v); c.push(k * (1 + hue), k, k * (1 - hue)); };
  ring.forEach(([x, w], i) => rim.forEach(([z, y, k], j) => {
    const top = y > 0.5, q = (r() - 0.5) * (top ? 0.07 : 0.04), a = (j + 0.5) / W * 2 - 1; // the picture lies on the body without being stretched, mirrored in the middle
    put(x, y * (top ? 0.9 + 0.1 * w : 1) + q, z * w, 0, 0.55 + y, z * 1.3, 0.77 - 0.54 * Math.abs(x) / 1.7, 0.16 + 0.68 * j / (W - 1), k * (w < 0.9 ? 0.72 : 1) * (0.94 + 0.12 * r()), a * 0.02); }));
  for (let i = 0; i < ring.length - 1; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; id.push(a, a + 1, a + W, a + W, a + 1, a + W + 1); }
  // sprays on shoulders and top, so the outline is made of leaves and not of an edge
  if (near) for (let i = 0; i < 9; i++) {
    const side = i < 6 ? (i % 2 ? 1 : -1) : 0, x = (((i >> 1) + 0.5) / 3 - 0.5) * LONG * (side ? 1 : 0) + (side ? 0 : (i - 7) * 1.05) + (r() - 0.5) * 0.35, lean = side ? side * (0.75 + 0.35 * r()) : (r() - 0.5) * 0.7, z = side * (0.5 + 0.06 * r()), y = side ? 0.52 : 0.78, w = 0.72 + 0.2 * r(), h = side ? 0.42 : 0.4;
    const cs = Math.cos(lean), sn = Math.sin(lean), turn = (r() - 0.5) * 0.6, o = p.length / 3;
    for (const e of [-1, 1]) for (const g of [-1, 1]) { const gx = g * w * Math.cos(turn) - e * h * Math.sin(turn), ge = g * w * Math.sin(turn) + e * h * Math.cos(turn); const Y = y - ge * sn * (side ? 1 : 0.4) + (side ? 0 : 0.03); put(x + gx, Y, z + ge * cs, 0.1 * g, 0.9, side * 0.75, 0.5 + 0.46 * g, 0.5 + 0.46 * e, clamp(0.55 + Y * 0.62, 0.4, 1.08), 0.03); }
    id.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); G.setIndex(id); G.userData.shared = true; return G;
}
function teaAssets() {
  TEA ||= { near: teaBody(true, 11), far: teaBody(false, 12) };
  TEA_MAT ||= foliageMaterial('tea', { map: leafAtlas(), alphaTest: 0.36, roughness: 0.85 }, { amp: 0.004, hMin: 0.5, trans: 0.2, glow: 0.04, keep: 0.2, edge: false, night: NIGHT_U });
  return TEA;
}

// One garden on each side of the line in most pieces of Assam: blocks of rows along the track, a path between two blocks
export function buildTeaEstateChunk(path, ground, region, s0, s1, seed, avoid) {
  const midS = (s0 + s1) / 2, bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, midS) : { [region]: 1 };
  if ((bw.assam || 0) < 0.28) return null;
  const r = rng(seed + 193), lists = { near: [], far: [] }, m = new THREE.Matrix4(), X = new V3(), Y = new V3(), Z = new V3(), a = new V3(), b = new V3(), col = new THREE.Color();
  for (const side of [-1, 1]) {
    if (r() > 0.72) continue;
    const from = s0 + 18 + r() * 45, to = Math.min(s1 - 12, from + 90 + r() * 70), d0 = side * (28 + r() * 24), rows = 12 + Math.floor(r() * 10), gap = from + (to - from) * (0.4 + 0.2 * r()), N = Math.max(1, Math.floor((to - from) / LONG)), step = (to - from) / N;
    for (let row = 0; row < rows; row++) {
      const d = d0 + side * (row * ROW + Math.floor(row / 8) * 1.6), line = []; // a walk of its own after every eighth row
      for (let i = 0; i <= N; i++) { const s = from + i * step; line.push(path.world(s, d, 0, new V3()).setY(ground.height(s, d))); }
      for (let i = 0; i < N; i++) {
        const s = from + (i + 0.5) * step; if (Math.abs(s - gap) < 2.2 || avoid(s, d)) continue;
        a.copy(line[i]); b.copy(line[i + 1]); X.subVectors(b, a); const k = X.length() / LONG; X.normalize(); if (Math.abs(X.y) > 0.35) continue;
        Z.set(-X.z, 0, X.x).normalize(); Y.crossVectors(Z, X); const turn = r() < 0.5 ? -1 : 1; // half of the pieces stand the other way round
        m.makeBasis(X.multiplyScalar(k * turn), Y.multiplyScalar(0.93 + 0.14 * r()), Z.multiplyScalar(turn * (0.97 + 0.08 * r()))).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        const g = 0.9 + 0.2 * r(); col.setRGB(0.82 * g, 0.92 * g, 0.7 * g); (row < 4 ? lists.near : lists.far).push([m.clone(), col.clone()]);
      }
    }
  }
  if (!lists.near.length && !lists.far.length) return null;
  const g = new THREE.Group(), T = teaAssets(); g.name = 'Tea garden';
  for (const k of ['near', 'far']) {
    const L = lists[k]; if (!L.length) continue;
    const im = new THREE.InstancedMesh(T[k], TEA_MAT, L.length); L.forEach(([mm, cc], i) => { im.setMatrixAt(i, mm); im.setColorAt(i, cc); });
    im.castShadow = k === 'near'; im.receiveShadow = true; im.userData.shadeTo = 0; im.computeBoundingSphere(); g.add(im);
  }
  return g;
}
