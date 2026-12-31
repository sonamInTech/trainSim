// Bridges the whole country knows, built as they are: Chenab and Anji Khad (files of their own), Howrah, Digha - Sonpur.
import { chenabGen } from './chenab.js';
import { anjiGen } from './anji.js';
import { THREE, V3, Batch, lerp, clamp } from '../lib/util.js';
import { sweep } from './track.js';
import { featureMats } from './features.js';

let MAT = null;
const mats = () => (MAT ||= { steel: new THREE.MeshStandardMaterial({ color: 0x8b9093, roughness: 0.55, metalness: 0.35 }), conc: new THREE.MeshStandardMaterial({ color: 0xb3ada2, roughness: 0.92 }), rail: featureMats().yellow });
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
// Howrah Bridge: two steel towers on the banks, arms reaching out over the river, a lighter span hung between them; the deck hangs from
// the trusses, with a footway outside each. at(s) = [x, y, z, normal x, normal z, half width] of the road, s from the middle of the river.
export function howrahBridge(at, river, ground) {
  const M = mats(), g = new THREE.Group(), b = new Batch(), m = (M.howrah ||= new THREE.MeshStandardMaterial({ color: 0x9da3a6, roughness: 0.6, metalness: 0.2, flatShading: true })), T = river / 2 + 8, E = T + 86, H = 74, SU = T * 0.37;
  const wide = at(0)[5] + 1.5, W = (s, d, y) => { const p = at(s); return new V3(p[0] + p[3] * d, p[1] + y, p[2] + p[4] * d); };
  const top = (s) => { s = Math.abs(s); if (s > T) return lerp(H, 21, ((s - T) / (E - T)) ** 0.8); const u = s <= SU ? 0 : (s - SU) / (T - SU); return 27 + (H - 27) * u ** 1.7 + 4 * (1 - Math.min(1, s / SU) ** 2); }, low = (s) => { s = Math.abs(s); return s > T ? lerp(6.8, 7.6, (s - T) / (E - T)) : 6.8 + 5 * (1 - (s / T) ** 2); };
  const S = []; const cut = (a, z, n) => { for (let i = 0; i < n; i++) S.push(lerp(a, z, i / n)); }; cut(-E, -T, 6); cut(-T, T, 28); cut(T, E, 6); S.push(E);
  for (const e of [-1, 1]) for (let i = 0; i < S.length; i++) { const s = S[i], d = e * wide, y0 = low(s), y1 = top(s), tower = Math.abs(Math.abs(s) - T) < 0.01, mid = (y0 + y1) / 2;
    b.rod(W(s, d, tower ? -6 : y0), W(s, d, y1), tower ? 1.25 : 0.42, m, 4); b.rod(W(s, d, -0.9), W(s, d, y0), 0.16, m, 4);
    if (i + 1 < S.length) { const t = S[i + 1]; b.rod(W(s, d, y0), W(t, d, low(t)), 0.72, m, 4); b.rod(W(s, d, y1), W(t, d, top(t)), 0.72, m, 4); const c = (low(t) + top(t)) / 2, out = Math.abs(t) > Math.abs(s); // the K of the web opens towards the tower
      if (out) { b.rod(W(s, d, mid), W(t, d, top(t)), 0.36, m, 4); b.rod(W(s, d, mid), W(t, d, low(t)), 0.36, m, 4); } else { b.rod(W(t, d, c), W(s, d, y1), 0.36, m, 4); b.rod(W(t, d, c), W(s, d, y0), 0.36, m, 4); }
      for (const [o, y, r] of [[0.35, -0.55, 0.42], [5, -0.3, 0.16], [5, 0.85, 0.05], [5, 0.45, 0.035]]) b.rod(W(s, d + e * o, y), W(t, d + e * o, y), r, m, 4); } }
  for (let i = 0; i < S.length; i++) { const s = S[i], t = S[i + 1]; b.rod(W(s, -wide, top(s)), W(s, wide, top(s)), 0.4, m, 4); b.rod(W(s, -wide - 5, -1.1), W(s, wide + 5, -1.1), 0.42, m, 4); if (t !== undefined) for (const e of [-1, 1]) b.rod(W(s, e * wide, top(s)), W(t, -e * wide, top(t)), 0.2, m, 4); if (i % 2 === 0) b.rod(W(s, -wide, low(s) + 0.4), W(s, wide, low(s) + 0.4), 0.3, m, 4); }
  for (const s of [-T, T]) { for (const y of [16, 32, 47, 61]) { b.rod(W(s, -wide, y), W(s, wide, y), 0.5, m, 4); for (const e of [-1, 1]) b.rod(W(s, e * wide, y), W(s, -e * wide, Math.min(H, y + 14)), 0.26, m, 4); } for (const e of [-1, 1]) { const f = W(s, e * wide, 0), w = ground(f.x, f.z) - f.y - 5; b.rod(W(s, e * wide, Math.min(w, -6)), W(s, e * wide, -2.4), 3.6, M.conc, 12); } }
  const pos = [], idx = []; for (const e of [-1, 1]) { const o = pos.length / 3; for (let i = 0; i <= 60; i++) { const s = lerp(-E, E, i / 60); for (const w of [0.4, 5]) { const p = W(s, e * (wide + w), -0.05); pos.push(p.x, p.y, p.z); } if (i) { const k = o + i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); } } }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; G.setAttribute('normal', new THREE.BufferAttribute(n, 3)); G.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.add(new THREE.Mesh(G, M.walk ||= new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.95, side: THREE.DoubleSide })));
  b.build(g); g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return g;
}
const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export function* greatBridgeGen(path, ground, br) { return br.type === 'chenab' ? yield* chenabGen(path, ground, br) : br.type === 'anji' ? yield* anjiGen(path, ground, br) : br.type === 'doubledeck' ? doubleDeck(path, ground, br) : null; }
