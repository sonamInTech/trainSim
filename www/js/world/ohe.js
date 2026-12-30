// 25 kV overhead equipment as it stands beside Indian tracks (after photographs of Visakhapatnam, Vijayawada, Raipur and Ghaziabad): masts of two
// steel channels joined by flat battens, on other stretches plain rolled joists; tubular cantilevers on dark brown porcelain, the bracket tube
// running on past the stay, a long register tube with the steady arm under it; all in plain galvanised grey. Number plates (kilometre / mast),
// tensioning weights with their guys; over yards the lattice portals that span every track, with a drop arm and a cantilever for each.
// Local frame of a mast: x along the track, z across it (the track's middle at z = 0, the mast at z = MZ), y = 0 at rail level.
import { THREE, V3, PI, Batch, box, cyl, canvasTex, FONT } from '../lib/util.js';

export const MZ = 3.4, MAST_TOP = 8.05, EARTH = 7.84, EZ = MZ + 0.36, ZIG = 0.2; // distance from the track, top of the mast, height and place of the earth wire, zigzag of the wire
const C = (h) => new THREE.Color(h), ZINC = C('#848b8e'), TUBE = C('#92999c'), RUST = C('#7f7a72'), INS = C('#47271c'), CONC = C('#8f8b81'), IRON = C('#a2a6a7'), VC = new THREE.MeshStandardMaterial({ vertexColors: true });
function merged(fill) { const b = new Batch(), g = new THREE.Group(); fill(b, VC); b.build(g); const q = g.children[0].geometry; q.computeBoundingSphere(); return q; }
const put = (b, m, geo, x, y, z, c, rx = 0, ry = 0, rz = 0) => b.add(geo, m, x, y, z, rx, ry, rz, 1, 1, 1, c);
// porcelain: sheds as a plain zigzag, as hundreds of them stand in a yard
const POT = new Map(); function porcelain(len, n, r, seg) { const k = [len, n, r, seg].join(); let g = POT.get(k); if (!g) { const P = [new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.5, 0)]; for (let i = 0; i < n; i++) P.push(new THREE.Vector2(r, (i + 0.42) * len / n), new THREE.Vector2(r * 0.5, (i + 0.94) * len / n)); P.push(new THREE.Vector2(0, len)); POT.set(k, g = new THREE.LatheGeometry(P, seg)); } return g; }
// insulator with its metal caps, lying along the line from a to b, its foot at a
function string(b, m, a, c, len, r, lite) { const d = c.clone().sub(a).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d), at = (t) => a.clone().addScaledVector(d, t); b.addM(porcelain(len, lite ? 4 : 8, r, lite ? 5 : 8), m, new THREE.Matrix4().compose(a, q, new V3(1, 1, 1)), INS); if (!lite) for (const t of [-0.05, len - 0.02]) b.rod(at(t), at(t + 0.07), 0.046, m, 6, ZINC); return at(len); }
// the arm of one track. zm: the middle of the post that holds it, f: half its depth, st: where the wire runs at this support
function cantilever(b, m, zm, x = 0, z0 = 0, lite = false, st = 0, f = 0.15) {
  const s = Math.sign(zm), n = lite ? 4 : 6, u0 = Math.abs(zm) - f, w = st * s, V = (y, u) => new V3(x, y, z0 + s * u), a0 = V(7.36, u0 - 0.1), b0 = V(5.86, u0 - 0.1), hold = V(7.07, w), dir = hold.clone().sub(b0).normalize(), on = (d) => b0.clone().addScaledVector(dir, d), L = hold.distanceTo(b0);
  const b1 = string(b, m, b0, hold, 0.6, 0.09, lite), a1 = string(b, m, a0, on(L - 0.17), 0.56, 0.088, lite); b.rod(b1, on(L + 0.36), 0.027, m, n, TUBE); b.rod(a1, on(L - 0.17), 0.02, m, n, TUBE); // bracket tube, stay tube
  const over = w < 0 ? -0.98 : -0.4, clip = w < 0 ? -0.86 : 0.86, r0 = on(0.6 + (L - 0.6) * 0.2), r1 = V(5.95, w + over), reg = (u) => r0.clone().lerp(r1, (r0.z * s - z0 * s - w - u) / (r0.z * s - z0 * s - w - over)), h = reg(clip); // the steady arm always pulls: from the far side, or from the side of the mast
  b.rod(r0, r1, 0.019, m, n, TUBE); b.rod(h, V(h.y - 0.13, w + clip), 0.014, m, 4, ZINC); b.rod(V(h.y - 0.13, w + clip), V(5.7, w + clip * 0.3), 0.014, m, 4, TUBE); b.rod(V(5.7, w + clip * 0.3), V(5.575, w), 0.014, m, 4, TUBE); b.rod(V(6.98, w - 0.14), reg(-0.16), 0.005, m, 3, RUST);
  put(b, m, box(0.06, 0.05, 0.03), x, 5.57, z0 + st, ZINC); put(b, m, box(0.07, 0.15, 0.05), x, 7.005, z0 + st, ZINC); b.rod(on(L - 0.24), on(L - 0.1), 0.038, m, n, ZINC); if (!lite) b.rod(on(L + 0.34), on(L + 0.37), 0.034, m, n, ZINC);
  for (const y of [7.36, 5.86]) { put(b, m, box(0.24, 0.13, 0.03), x, y, z0 + s * (u0 - 0.015), ZINC); put(b, m, box(0.05, 0.09, 0.09), x, y, z0 + s * (u0 - 0.07), ZINC); }
}
const KEEP = new Map(), once = (k, f) => { let g = KEEP.get(k); if (!g) { g = f(); g.userData.shared = true; KEEP.set(k, g); } return g; };
// two channels, their backs outside, joined by battens on both faces: middle at z, w wide along the track, d half their distance
function ladder(b, m, z, y0, y1, w, d, step, bh = 0.16) {
  const H = y1 - y0, y = (y0 + y1) / 2, fl = Math.min(0.07, d * 0.5); for (const q of [-1, 1]) { put(b, m, box(w, H, 0.012), 0, y, z + q * (d - 0.006), ZINC); for (const x of [-1, 1]) put(b, m, box(0.012, H, fl), x * (w / 2 - 0.006), y, z + q * (d - 0.012 - fl / 2), ZINC); }
  const n = Math.max(1, Math.round((H - bh) / step)), P = new THREE.PlaneGeometry(d * 2 - 0.01, bh); for (let k = 0; k <= n; k++) for (const x of [-1, 1]) for (const e of [0, 1]) put(b, m, P, x * (w / 2 + (e ? -0.0135 : 0.0015)), y0 + bh / 2 + k * (H - bh) / n, z, ZINC, 0, x * (e ? -1 : 1) * PI / 2);
}
// concrete footing: a block in the ground, its head sloping off
const footing = (b, m, z, a) => { put(b, m, box(a, 0.5, a), 0, -0.6, z, CONC); put(b, m, cyl(a * 0.44, 0.17, 4, a * 0.7), 0, -0.265, z, CONC, 0, PI / 4); };
export const DEPTH = [0.15, 0.1]; // half depth of the two kinds of mast: 0 = battened channels, 1 = rolled joist
// k: kind, far: the wire lies on the far side of the track's middle (seen from the mast)
export const mastGeo = (lite, k = 0, far = false) => once('mast' + !!lite + k + far, () => merged((b, m) => {
  footing(b, m, MZ, 0.62); if (k) { const H = MAST_TOP + 0.4, y = (MAST_TOP - 0.4) / 2; put(b, m, box(0.01, H, 0.18), 0, y, MZ, ZINC); for (const q of [-1, 1]) put(b, m, box(0.152, H, 0.013), 0, y, MZ + q * 0.0935, ZINC); } else ladder(b, m, MZ, -0.4, MAST_TOP, 0.175, 0.15, lite ? 1.4 : 0.7);
  cantilever(b, m, MZ, 0, 0, lite, far ? -ZIG : ZIG, DEPTH[k]); put(b, m, box(0.05, 0.05, 0.44), 0, EARTH + 0.05, MZ + 0.2, ZINC); put(b, m, box(0.05, 0.07, 0.04), 0, EARTH + 0.005, EZ, ZINC); // bracket of the earth wire
}));
// tensioning device on every thirtieth mast: pulley, wire rope, a stack of cast-iron weights between its guides, and towards the track the insulator that
// carries the pull of both wires (WIRE_ON: where they begin; track.js draws them to the next support)
export const WIRE_ON = [1.86, 7.22, 6.82];
export const weightsGeo = (lite) => once('atd' + !!lite, () => merged((b, m) => {
  const n = lite ? 8 : 14, x = -0.5, y0 = 1.3, h = 0.155; for (let k = 0; k < 12; k++) put(b, m, cyl(0.225, h - 0.028, n), x, y0 + (k + 0.5) * h, MZ, IRON); put(b, m, cyl(0.19, 12 * h - 0.05, 8, 0.19, true), x, y0 + 6 * h, MZ, RUST);
  for (const q of [-1, 1]) b.rod(new V3(x, 0.15, MZ + q * 0.29), new V3(x, 6.3, MZ + q * 0.29), 0.018, m, 5, ZINC); for (const y of [0.3, 3.6, 6.2]) { put(b, m, box(0.04, 0.05, 0.62), x, y, MZ, ZINC); for (const q of [-1, 1]) put(b, m, box(0.44, 0.05, 0.03), x + 0.22, y, MZ + q * 0.17, ZINC); }
  b.rod(new V3(x, 3.1, MZ), new V3(x, 6.95, MZ), 0.012, m, 4, RUST); put(b, m, cyl(0.2, 0.06, n), -0.3, 6.95, MZ, ZINC, PI / 2); put(b, m, cyl(0.07, 0.14, n), -0.3, 6.95, MZ, ZINC, PI / 2); for (const q of [-1, 1]) put(b, m, box(0.44, 0.1, 0.02), -0.2, 6.95, MZ + q * 0.09, ZINC);
  b.rod(new V3(-0.3, 7.15, MZ), new V3(1.0, 7.06, MZ), 0.011, m, 4, RUST); string(b, m, new V3(1.05, 7.057, MZ), new V3(1.8, 7.02, MZ), 0.62, 0.085, lite); b.rod(new V3(1.66, 7.027, MZ), new V3(1.84, 7.02, MZ), 0.018, m, 4, ZINC); put(b, m, box(0.05, 0.5, 0.018), 1.85, 7.02, MZ, ZINC);
}));
// two guys hold such a mast against the pull; where there is open ground
export const guyGeo = () => once('guy', () => merged((b, m) => { for (const q of [-0.13, 0.13]) { b.rod(new V3(-0.06, 7.0, MZ + q), new V3(-4.3, -0.35, MZ + q * 4 + 0.3), 0.012, m, 4, RUST); put(b, m, box(0.5, 0.4, 0.5), -4.35, -0.47, MZ + q * 4 + 0.3, CONC); } }));

/* ---- lattice portal ---- */
// ds: { d, arm } every track under it (arm: it has a contact wire); a, z: where the uprights stand, st: place of the wires at this support. Returns [frame, bracing]:
// the bracing is only drawn near by. A short portal stands on battened channels, a wide one on lattice uprights.
export function portalGeo(ds, a, z, lite, posts = [a, z], st = 0) {
  const y0 = 8.2, y1 = 8.68, w = 0.23, slim = z - a < 26;
  const main = merged((b, m) => {
    const R = (p, q, r, c = ZINC) => b.rod(new V3(...p), new V3(...q), r, m, 4, c);
    for (const x of [-w, w]) for (const y of [y0, y1]) R([x, y, a - (slim ? 0.22 : 0.5)], [x, y, z + (slim ? 0.22 : 0.5)], 0.036);
    for (const e of posts) {
      footing(b, m, e, slim ? 0.8 : 1.0); for (const q of [-1, 1]) if (e + q > a - 0.1 && e + q < z + 0.1) for (const x of [-1, 1]) R([x * (slim ? 0.12 : w), 7.35, e + q * 0.18], [x * w, y0, e + q * 0.95], 0.026);
      if (slim) { ladder(b, m, e, -0.4, y1, 0.25, 0.2, lite ? 1.4 : 0.7, 0.18); put(b, m, box(0.6, 0.07, 0.5), 0, y0 - 0.06, e, ZINC); continue; }
      for (const x of [-w, w]) for (const q of [-w, w]) R([x * 1.25, -0.4, e + q * 1.25], [x, y1, e + q], 0.038); for (const h of [0.2, 2.8, 5.4, 8.2]) for (const s of [-1, 1]) { const q = w * (1.25 - 0.25 * (h + 0.4) / (y1 + 0.4)); put(b, m, box(q * 2, 0.08, 0.014), 0, h, e + s * q, ZINC); put(b, m, box(0.014, 0.08, q * 2), s * q, h, e, ZINC); }
    }
    for (const { d, arm, side } of ds) { if (!arm) continue; const q = d + side * 2.65; ladder(b, m, q, 5.55, y0 - 0.08, 0.15, 0.09, lite ? 1.2 : 0.52, 0.09); put(b, m, box(0.62, 0.09, 1.15), 0, y0 - 0.075, q, ZINC); for (const e of [-1, 1]) R([0, y0 - 0.1, q + e * 0.54], [0, y0 - 0.62, q + e * 0.08], 0.028); cantilever(b, m, side * 2.65, 0, d, lite, st, 0.09); }
  });
  if (lite) return [main, null];
  const brace = merged((b, m) => {
    const R = (p, q, r = 0.017) => b.rod(new V3(...p), new V3(...q), r, m, 3, ZINC), n = Math.max(4, Math.round((z - a) / 0.8)), D = (z - a) / n;
    for (let i = 0; i < n; i++) { const p = a + i * D, q = p + D, f = i % 2; for (const x of [-w, w]) R([x, f ? y0 : y1, p], [x, f ? y1 : y0, q]); for (const y of [y0, y1]) R([f ? w : -w, y, p], [f ? -w : w, y, q]); }
    if (!slim) for (const e of posts) for (let k = 0; k < 15; k++) { const u = 0.2 + k * 0.535, v = u + 0.535, f = k % 2 ? 1 : -1, W = (h) => w * (1.25 - 0.25 * (h + 0.4) / (y1 + 0.4)); for (const s of [-1, 1]) { R([-f * W(u), u, e + s * W(u)], [f * W(v), v, e + s * W(v)]); R([s * W(u), u, e - f * W(u)], [s * W(v), v, e + f * W(v)]); } }
  });
  return [main, brace];
}

/* ---- number plates: kilometre over mast number, black on white, on both sides of the mast ---- */
let PLATE = null;
const plateMat = () => (PLATE ||= new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#efeee8'; g.fillRect(0, 0, w, h); g.fillStyle = '#17181a'; g.font = `800 58px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 10; i++) g.fillText(String(i), (i + 0.5) * w / 12, h * 0.55); }) }));
export function platesMesh(list) { // [matrix of the mast, line position]
  const pos = [], uv = [], nor = [], idx = [], v = new V3(), n = new V3(); const quad = (M, x, y, z, w, h, u0, u1, f) => { const o = pos.length / 3; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x, y + c * h / 2, z - f * a * w / 2).applyMatrix4(M); pos.push(v.x, v.y, v.z); n.set(f, 0, 0).transformDirection(M); nor.push(n.x, n.y, n.z); uv.push(a < 0 ? u0 : u1, c < 0 ? 0.03 : 0.97); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const [M, s] of list) for (const f of [-1, 1]) { const x = f * 0.1, z = MZ; quad(M, x, 2.62, z, 0.34, 0.44, 10.3 / 12, 11.7 / 12, f); for (const [t, y] of [[String(Math.floor(s / 1000)), 2.73], [String(1 + Math.floor((s % 1000) / 45)), 2.51]]) for (let k = 0; k < t.length; k++) quad(M, x + f * 0.006, y, z - f * (k - (t.length - 1) / 2) * 0.095, 0.1, 0.18, (+t[k] + 0.12) / 12, (+t[k] + 0.88) / 12, f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, plateMat()); o.userData.nearOnly = 95; return o;
}
