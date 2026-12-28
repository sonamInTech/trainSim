// Bridges the whole country knows, built as they are: the steel arch over the Chenab and the cable-stayed bridge over the Anji Khad.
import { THREE, V3, Batch, lerp, clamp } from '../lib/util.js';
import { sweep } from './track.js';
import { featureMats } from './features.js';

let MAT = null;
const mats = () => (MAT ||= { steel: new THREE.MeshStandardMaterial({ color: 0x8b9093, roughness: 0.55, metalness: 0.35 }), conc: new THREE.MeshStandardMaterial({ color: 0xb3ada2, roughness: 0.92 }), cable: new THREE.MeshStandardMaterial({ color: 0xe9ebea, roughness: 0.4 }), rail: featureMats().yellow });
function deck(path, a, z, g, M, deep) {
  const add = (prof, m) => { const o = new THREE.Mesh(sweep(path, a, z, prof, { step: 6 }), m); o.castShadow = o.receiveShadow = true; g.add(o); };
  add([[-4.6, -0.4], [4.6, -0.4]].reverse(), M.conc); add([[-4.6, -0.4], [-4.6, -deep], [-3.2, -deep - 0.6], [3.2, -deep - 0.6], [4.6, -deep], [4.6, -0.4]], M.steel);
  for (const s of [-1, 1]) { const d = s * 4.5; add([[d - 0.06, 0.8], [d - 0.06, 0.92], [d + 0.06, 0.92], [d + 0.06, 0.8]], M.rail); }
}
// Digha-Sonpur over the Ganga: spans of 123 m, both tracks inside the lattice, the road on a floor above them and bracing over the road.
// The road itself is one of the roads of the map (roads.js lifts it to DECK_ROAD above the rails); here is the steel and what carries it.
export const DECK_ROAD = 9.35;
function doubleDeck(path, ground, br) {
  const M = mats(), g = new THREE.Group(), b = new Batch(), a = br.s - br.len / 2, z = br.s + br.len / 2, n = Math.max(1, Math.round(br.len / 123)), D0 = -3.7, D1 = 9, FLOOR = DECK_ROAD - 1.3, TOP = 16.4, W = (s, d, y) => path.world(s, d, y, new V3());
  const add = (prof, m, step = 8) => { const o = new THREE.Mesh(sweep(path, a, z, prof, { step }), m); o.castShadow = o.receiveShadow = true; g.add(o); };
  const flat = (M.box ||= new THREE.MeshStandardMaterial({ color: 0x9aa0a3, roughness: 0.6, metalness: 0.2, flatShading: true })), dark = (M.under ||= new THREE.MeshStandardMaterial({ color: 0x74777a, roughness: 0.95, side: THREE.DoubleSide, emissive: 0x1c1e22 }));
  add([[D1 + 0.35, -0.42], [D0 - 0.35, -0.42]], M.conc); add([[D0 - 0.35, -0.42], [D0 - 0.35, -1.7], [D1 + 0.35, -1.7], [D1 + 0.35, -0.42]], flat); add([[D0, FLOOR], [D1, FLOOR]], dark); add([[D1, FLOOR + 0.12], [D0, FLOOR + 0.12]], M.conc);
  for (const d of [-0.6, 2.65, 5.9]) add([[d - 0.18, FLOOR], [d - 0.18, FLOOR - 0.45], [d + 0.18, FLOOR - 0.45], [d + 0.18, FLOOR]], flat); // girders that carry the road
  const chord = (s0, s1, d, y, r) => b.rod(W(s0, d, y), W(s1, d, y), r, flat, 4);
  for (let i = 0; i < n; i++) { const s0 = a + br.len * i / n + 0.5, s1 = a + br.len * (i + 1) / n - 0.5, P = 10, u = (k) => lerp(s0, s1, k / P);
    for (const d of [D0, D1]) { for (const [y, r] of [[-0.3, 0.52], [FLOOR + 0.1, 0.42], [TOP, 0.5]]) chord(s0, s1, d, y, r);
      for (let k = 0; k <= P; k++) b.rod(W(u(k), d, -0.3), W(u(k), d, TOP), k % P ? 0.24 : 0.5, flat, 4);
      for (let k = 0; k < P; k++) { const up = k % 2; b.rod(W(u(k), d, up ? TOP : -0.3), W(u(k + 1), d, up ? -0.3 : TOP), 0.34, flat, 4); } }
    for (let k = 0; k <= P; k++) { b.rod(W(u(k), D0, TOP), W(u(k), D1, TOP), 0.26, flat, 4); b.rod(W(u(k), D0, FLOOR - 0.3), W(u(k), D1, FLOOR - 0.3), 0.38, flat, 4); if (k < P) for (const e of [0, 1]) b.rod(W(u(k), e ? D0 : D1, TOP), W(u(k + 1), e ? D1 : D0, TOP), 0.16, flat, 4); } }
  for (let i = 0; i <= n; i++) { if (i === n && br.more) continue; const s = a + br.len * i / n, c = (D0 + D1) / 2, bot = Math.min(ground.height(s, c), ground.height(s, D0), ground.height(s, D1)) - path.at(s, {}).y - 4, f = W(s, c, -3.4); const h = -3.4 - bot; if (h < 0.6) continue; // a round-nosed pier on a well foundation
    for (const e of [-1, 1]) b.rod(W(s, c + e * 4.6, bot), W(s, c + e * 4.6, -3.4), 1.9, M.conc, 12); const q = path.at(s, {}), m = new THREE.Matrix4().makeRotationY(-q.h).setPosition(f.x, f.y - h / 2, f.z); b.addM(BOX(3.8, h, 9.2), M.conc, m); b.addM(BOX(5, 1.7, 15.4), M.conc, new THREE.Matrix4().makeRotationY(-q.h).setPosition(f.x, f.y + 0.8, f.z)); }
  b.build(g); g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export function buildGreatBridge(path, ground, br) {
  if (br.type === 'doubledeck') return doubleDeck(path, ground, br); if (br.type !== 'chenab' && br.type !== 'anji') return null;
  const M = mats(), g = new THREE.Group(), b = new Batch(), a = br.s - br.len / 2, z = br.s + br.len / 2, W = (s, d, y) => path.world(s, d, y, new V3()), low = (s, d = 0) => ground.height(s, d) - path.at(s, {}).y;
  const pier = (s, top, w0 = 2.2) => { const h = low(s) - 3; if (h > top - 3) return; const n = Math.max(1, Math.round((top - h) / 45)); for (let i = 0; i < n; i++) { const y0 = lerp(h, top, i / n), y1 = lerp(h, top, (i + 1) / n), r = (y) => w0 + (top - y) * 0.022; for (const d of [-1, 1]) b.rod(W(s, d * (2.6 + (top - y0) * 0.012), y0), W(s, d * (2.6 + (top - y1) * 0.012), y1), (r(y0) + r(y1)) / 2 * 0.62, M.conc, 8); b.rod(W(s, -3, y1 - 1), W(s, 3, y1 - 1), 1, M.conc, 6); } };
  if (br.type === 'chenab') {
    let sc = br.s, best = 1e9; for (let s = a + 240; s < z - 240; s += 20) { const h = low(s); if (h < best) { best = h; sc = s; } } const H = 233.5, rise = clamp(-best * 0.42, 70, 132), top = -4.2, N = 26; deck(path, a, z, g, M, 3.4);
    const rib = (u, d, up) => W(sc + u * H, d * (5.4 + 8.5 * u * u), top - 3 - rise * u * u - (up ? 0 : 7.5 + 3 * u * u)); // two ribs leaning together at the crown, each a truss
    for (const d of [-1, 1]) for (let i = 0; i < N; i++) { const u = i / N * 2 - 1, v = (i + 1) / N * 2 - 1; for (const up of [0, 1]) b.rod(rib(u, d, up), rib(v, d, up), 1.05, M.steel, 8); b.rod(rib(u, d, 0), rib(u, d, 1), 0.5, M.steel, 5); b.rod(rib(u, d, i % 2), rib(v, d, (i + 1) % 2), 0.45, M.steel, 5); }
    for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1; b.rod(rib(u, -1, 1), rib(u, 1, 1), 0.4, M.steel, 5); if (i < N) { const v = (i + 1) / N * 2 - 1; b.rod(rib(u, -1, 0), rib(v, 1, 0), 0.35, M.steel, 5); } }
    for (let i = 1; i < 12; i++) { const u = i / 12 * 2 - 1, y = top - 3 - rise * u * u; if (y > top - 6) continue; for (const d of [-1, 1]) b.rod(rib(u, d, 1), W(sc + u * H, d * 3.4, top), 0.75, M.steel, 6); const n = Math.floor((top - y) / 22); for (let k = 0; k < n; k++) b.rod(W(sc + u * H, -4.2, lerp(y, top, (k + 0.5) / n)), W(sc + u * H, 4.2, lerp(y, top, (k + 0.5) / n)), 0.3, M.steel, 5); }
    for (const e of [-1, 1]) { const s = sc + e * H, y = top - 3 - rise; for (const d of [-1, 1]) { const f = low(s, d * 14) - 4; b.rod(W(s, d * 14, Math.min(f, y - 6)), W(s, d * 13.9, y - 2), 5, M.conc, 8); } }
    for (let s = sc - H - 42; s > a + 12; s -= 48) pier(s, top); for (let s = sc + H + 42; s < z - 12; s += 48) pier(s, top); pier(sc - H, top, 2.6); pier(sc + H, top, 2.6);
  } else {
    let sp = a + br.len * 0.42; const top = -3.4, up = 84, foot = low(sp) - 6; deck(path, a, z, g, M, 2.6); // one tall pylon on the slope, ninety-six stays
    for (const d of [-1, 1]) { b.rod(W(sp, d * 17, foot), W(sp, d * 9.2, top - 2), 4.2, M.conc, 10); b.rod(W(sp, d * 9.2, top - 2), W(sp, d * 1.8, up * 0.62), 2.7, M.conc, 10); } b.rod(W(sp, 0, up * 0.6), W(sp, 0, up), 3, M.conc, 12); b.rod(W(sp, -9, top - 3), W(sp, 9, top - 3), 1.8, M.conc, 8);
    for (const e of [-1, 1]) { const reach = Math.min(e < 0 ? sp - a - 6 : z - sp - 6, e < 0 ? 170 : 236); for (let i = 1; i <= 24; i++) { const s = sp + e * reach * i / 24, y = up * (0.64 + 0.34 * i / 24); for (const d of [-1, 1]) b.rod(W(sp, d * 1.4, y), W(s, d * 4.5, 0.2), 0.11, M.cable, 4); } for (let s = sp + e * (reach + 24); s > a + 10 && s < z - 10; s += e * 42) pier(s, top); }
  }
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g;
}
