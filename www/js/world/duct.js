// The water duct of Lonavala (1 Jan 2027). The Tata hydro-electric works lead the water of Valvan Lake to Khopoli in an open channel, and west of
// Lonavala station that channel crosses over the railway. OpenStreetMap knows it as a canal, so the game drew a ditch that ended at the bank of
// the line on both sides. Its course, its width (9 m) and the beams across it are measured from the satellite picture; no photograph or drawing of the
// stone work below was found, so arches, piers and heights are estimated. It is open to the sky and has no fall one could see.
import { THREE, clamp, lerp, smooth } from '../lib/util.js';
import { Kit, civil, STONES, OLDCONC, mul } from './civil.js';
import { archBay } from './railBridge.js';
import { featureMats } from './features.js';

// metres along the track and across it from the point s, seen in the direction of Pune; turn: the line runs the other way; the point over the rails
// lies at least 14 m from a mast of the overhead line
const COURSE = [[-130, 156], [-112, 136], [-80, 116], [-52, 102], [-32, 88], [-18, 72], [-6, 50], [1, 26], [4.8, 0], [4, -18], [-1, -38], [-12, -62], [-26, -82], [-40, -96], [-62, -126], [-80, -150], [-98, -174], [-108, -198], [-109, -210]];
export const DUCTS = { r_ghats: { s: 65680, turn: 1 }, bhor: { s: 29511, turn: -1 } };
const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const WATER = 9.7, DEEP = 2.25, IN = 3.6, OUT = 4.3; // water over the rails, water down to the lowest part of the channel, its walls
// the course as a line of its own: at(s) as on a Path, near(x, z) = metres to its middle. null on every other line
export function ductOf(route, path) {
  const D = DUCTS[route.real]; if (!D) return null; const q = path.at(D.s, {}), C = Math.cos(q.h) * D.turn, S = Math.sin(q.h) * D.turn, raw = []; const P = COURSE.map(([u, v]) => [q.x + u * C - v * S, q.z + u * S + v * C]);
  for (let i = 0; i + 1 < P.length; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < 24; k++) raw.push([catmull(a[0], b[0], c[0], d[0], k / 24), catmull(a[1], b[1], c[1], d[1], k / 24)]); } raw.push(P.at(-1));
  const X = [raw[0][0]], Z = [raw[0][1]]; let rest = 1; for (let i = 1; i < raw.length; i++) { let [x, z] = raw[i - 1]; const [u, v] = raw[i]; let l = Math.hypot(u - x, v - z); while (l >= rest) { x += (u - x) * rest / l; z += (v - z) * rest / l; X.push(x); Z.push(z); l = Math.hypot(u - x, v - z); rest = 1; } rest -= l; }
  const n = X.length, y = q.y + WATER, h = (i) => Math.atan2(Z[Math.min(n - 1, i + 3)] - Z[Math.max(0, i - 3)], X[Math.min(n - 1, i + 3)] - X[Math.max(0, i - 3)]); const H = []; for (let i = 0; i < n; i++) { let a = h(i); if (i) while (a - H[i - 1] > Math.PI) a -= 2 * Math.PI; if (i) while (a - H[i - 1] < -Math.PI) a += 2 * Math.PI; H.push(a); }
  return { s: D.s, length: n - 1, X, Z, y, at(s, o = {}) { const t = clamp(s, 0, n - 1.001), i = Math.floor(t), f = t - i, e = s - t; o.h = lerp(H[i], H[i + 1], f); o.x = lerp(X[i], X[i + 1], f) + Math.cos(o.h) * e; o.z = lerp(Z[i], Z[i + 1], f) + Math.sin(o.h) * e; o.y = y; return o; },
    near(x, z) { let b = 1e9; for (let i = 0; i < n; i += 3) b = Math.min(b, (X[i] - x) ** 2 + (Z[i] - z) ** 2); return Math.sqrt(b); } };
}
// the canal of the map goes where the duct stands now
export const dry = (water, [ox, oz], duct) => water.filter(([kind, , rings]) => { if (kind !== 'c') return true; for (const r of rings) for (let i = 0; i < r.length; i += 3) { const x = r[i] + ox, z = r[i + 1] + oz; for (let k = 18; k < duct.length - 18; k += 4) if ((duct.X[k] - x) ** 2 + (duct.Z[k] - z) ** 2 < 196) return false; } return true; });

// ground(x, z): height of the land; free(x, z): metres to the nearest track or road there
export function* ductGen(duct, ground, free) {
  const g = new THREE.Group(); g.name = 'water duct'; const K = new Kit(), Q = civil(), M = Q.stone, C = mul(STONES.basalt, 1.25), D = mul(STONES.basalt, 1.5), T = mul(OLDCONC, 0.82), q = {}, V = (s, z, y = 0) => { duct.at(s, q); return [q.x - Math.sin(q.h) * z, y, q.z + Math.cos(q.h) * z]; };
  const clear = (s) => { for (const e of [-1.1, 1.1]) for (let z = -OUT - 0.3; z <= OUT + 0.31; z += 1.5) { const p = V(s + e, z); if (free(p[0], p[2]) < 1.2) return false; } return true; }, low = (s) => { let m = 1e9; for (const z of [-OUT, 0, OUT]) { const p = V(s, z); m = Math.min(m, ground(p[0], p[2]) - duct.y); } return m; };
  // no end stands on a road; piers 9.5 m apart, none beside a track or on a road
  const end = (s, e) => { for (let n = 0; n < 50; n++, s -= e) { let ok = true; for (let x = -1; x <= 9 && ok; x += 2) for (let z = -6; z <= 6 && ok; z += 3) { const p = V(s + e * x, z); ok = free(p[0], p[2]) > 0.8; } if (ok) break; } return s; }, S = end(0, -1), L = end(duct.length, 1);
  const cuts = [S]; while (L - cuts.at(-1) > 14) { const a = cuts.at(-1); let best = null; for (let o = 0; o <= 14 && best === null; o += 0.5) for (const e of [1, -1]) { const s = a + 9.5 + o * e; if (best === null && s > a + 6 && s < L - 5 && clear(s)) best = s; } cuts.push(best ?? a + 9.5); } cuts.push(L); yield;
  K.along(duct, 0); const base = -DEEP; K.shade = null;
  // the channel: outer and inner faces of both walls, its floor, its underside, and the beams that hold the walls apart
  for (const e of [-1, 1]) { K.prism(Q.conc, S, L, e < 0 ? [[0.55, -IN], [0.55, -OUT]] : [[0.55, OUT], [0.55, IN]], mul(T, 1.05), { closed: false, step: 4 }); const f = (z, a, b, c, out) => { const P = [[b, z], [a, z]]; K.prism(Q.conc, S, L, out ? P : P.reverse(), c, { closed: false, step: 4 }); }; f(e * OUT, base, 0.55, T, e > 0); f(e * IN, -1.7, 0.55, mul(T, 0.6), e < 0); K.prism(Q.conc, S, L, e < 0 ? [[0.1, -OUT], [0.02, -OUT - 0.16], [-0.14, -OUT - 0.16], [-0.24, -OUT]] : [[-0.24, OUT], [-0.14, OUT + 0.16], [0.02, OUT + 0.16], [0.1, OUT]], mul(T, 1.1), { closed: false, step: 4 }); } yield;
  K.prism(Q.conc, S, L, [[base, -OUT], [base, OUT]], mul(T, 0.5), { closed: false, step: 4 }); for (let s = S + 1.6, i = 0; s < L - 1; s += 3.1, i++) { K.box(Q.conc, s - 0.15, s + 0.15, 0.22, 0.54, -IN, IN, mul(T, 1.02), 'zZ'); if (i % 40 === 39) yield; }
  // what carries it: arches, and where tracks or a road pass a flat span with a beam below each wall
  const crown = base - 0.62; for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], w = b - a, t = 0.85, R = w / 2 - t; let open = w > 12.5; for (let s = a; s <= b && !open; s += 1) for (const z of [-OUT, 0, OUT]) { const p = V(s, z); if (free(p[0], p[2]) < 2.6) { open = true; break; } } const h0 = low(a), h1 = low(b);
    if (open) { for (const e of [-1, 1]) K.run(Q.conc, a + 0.5, b - 0.5, base - 0.02 - clamp(w / 40, 0.05, 0.14), base + 0.3, e * (OUT - 0.42) - 0.42, e * (OUT - 0.42) + 0.42, mul(T, 0.92), 'Y', 4); for (const [x0, x1] of [[a, a + 0.85], [b - 0.85, b]]) K.box(M, x0, x1, crown - Math.min(2.6, R * 0.72), base, -OUT + 0.15, OUT - 0.15, C, 'yY'); }
    else archBay(K, M, a, b, t, base, crown, Math.min(R, 2.6, Math.max(0.8, -Math.min(h0, h1) + crown - 0.6)), -OUT + 0.15, OUT - 0.15, C, { N: 9, ring: 0.5, dress: D });
    if (i) { const y0 = h0 - 1.2, y1 = crown - Math.min(2.6, R * 0.72) + 0.02, top = Math.max(y1, h0 + 0.3); K.shade = (x, y) => lerp(0.6, 1, smooth(h0, h0 + 2.2, y)); K.box(M, a - 0.85, a + 0.85, y0, top, -OUT + 0.15, OUT - 0.15, C, 'yY'); K.box(M, a - 1.1, a + 1.1, y0, h0 + 0.55, -OUT - 0.1, OUT + 0.1, D, 'y'); K.shade = null; K.box(M, a - 1.02, a + 1.02, top - 0.24, top, -OUT - 0.02, OUT + 0.02, D, ''); } if (i % 4 === 3) yield;
  }
  // at both ends the water goes under the ground through a chamber of stone
  for (const [s, e] of [[S, -1], [L, 1]]) { const y = Math.min(low(s), low(s + e * 8)) - 1.4, x0 = e < 0 ? s - 8.5 : s - 0.4, x1 = x0 + 8.9; K.shade = (x, h) => lerp(0.6, 1, smooth(y + 1.4, y + 3.8, h)); K.box(M, x0, x1, y, 1.1, -5.6, 5.6, C, 'y'); K.shade = null; K.box(Q.conc, x0 - 0.25, x1 + 0.25, 1.1, 1.38, -5.85, 5.85, T, ''); } yield;
  K.build(g); yield;
  const n = Math.ceil((L - S) / 4), pos = [], nor = [], uv = [], idx = []; for (let i = 0; i <= n; i++) for (const z of [-IN, IN]) { const p = V(S + (L - S) * i / n, z, duct.y); pos.push(...p); nor.push(0, 1, 0); uv.push(p[0] / 20, p[2] / 20); if (i < n) { const o = i * 2; if (z < 0) idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(idx); const w = new THREE.Mesh(G, featureMats().river); w.receiveShadow = true; g.add(w); return g;
}
