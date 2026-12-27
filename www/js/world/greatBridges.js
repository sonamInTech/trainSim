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
export function buildGreatBridge(path, ground, br) {
  if (br.type !== 'chenab' && br.type !== 'anji') return null;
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
