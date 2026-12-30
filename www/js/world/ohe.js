// 25 kV overhead equipment as it stands beside Indian tracks: fabricated steel lattice masts with tubular cantilevers on brown insulators,
// all in plain galvanised grey, number plates (kilometre / mast), tensioning weights; and over yards the lattice portals that
// span every track, with a drop arm and a cantilever for each. Local frame of a mast: x along the track, z across it (the track's middle
// at z = 0, the mast at z = MZ), y = 0 at rail level.
import { THREE, V3, PI, Batch, box, cyl, insulatorGeo, tubeAlong, canvasTex, FONT, clamp } from '../lib/util.js';

export const MZ = 3.4, MAST_TOP = 8.05, EARTH = 7.86; // distance from the track, top of the mast, earth wire along the mast tops
const C = (h) => new THREE.Color(h), ZINC = C('#848b8e'), TUBE = C('#92999c'), RUST = C('#7f7a72'), INS = C('#6b3322'), CONC = C('#8f8b81'), VC = new THREE.MeshStandardMaterial({ vertexColors: true });
function merged(fill) { const b = new Batch(), g = new THREE.Group(); fill(b, VC); b.build(g); const q = g.children[0].geometry; q.computeBoundingSphere(); return q; }
const put = (b, m, geo, x, y, z, c, rx = 0, ry = 0, rz = 0) => b.add(geo, m, x, y, z, rx, ry, rz, 1, 1, 1, c);
// insulator lying along the line from a to b, its foot at a
function string(b, m, a, c, len, r, lite) { const d = c.clone().sub(a).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d); b.addM(insulatorGeo(len, lite ? 3 : 7, r * 0.42, r, lite ? 6 : 10), m, new THREE.Matrix4().compose(a, q, new V3(1, 1, 1)), INS); return a.clone().addScaledVector(d, len); }
// the arm of one track: stay and bracket tube to the messenger wire, register tube and steady arm to the contact wire. zm: where it is held
function cantilever(b, m, zm, x = 0, z0 = 0, lite = false) {
  const V = (y, z) => new V3(x, y, z0 + z), s = Math.sign(zm), n = lite ? 4 : 6, top = V(7.02, 0.02 * s), a0 = V(7.32, zm - s * 0.12), b0 = V(5.98, zm - s * 0.12), a1 = string(b, m, a0, top, 0.52, 0.085, lite), b1 = string(b, m, b0, top, 0.56, 0.085, lite);
  b.rod(a1, top, 0.022, m, n, TUBE); b.rod(b1, top, 0.028, m, n, TUBE); const on = (t) => b1.clone().lerp(top, t), r0 = on(0.16), r1 = V(6.02, -0.62 * s); b.rod(r0, r1, 0.021, m, n, TUBE); b.rod(on(0.55), r0.clone().lerp(r1, 0.55), 0.012, m, 4, TUBE); // register tube and its hanger
  b.rod(V(6.0, -0.5 * s), V(5.72, -0.36 * s), 0.013, m, 4, TUBE); b.rod(V(5.72, -0.36 * s), V(5.575, 0.0), 0.013, m, 4, TUBE); put(b, m, box(0.05, 0.05, 0.03), x, 5.57, z0, ZINC); put(b, m, box(0.09, 0.07, 0.07), x, 7.0, z0 + 0.02 * s, ZINC);
  for (const y of [7.32, 5.98]) put(b, m, box(0.16, 0.12, 0.09), x, y, z0 + zm - s * 0.1, ZINC);
}
const KEEP = new Map(), once = (k, f) => { let g = KEEP.get(k); if (!g) { g = f(); g.userData.shared = true; KEEP.set(k, g); } return g; };
// half width of the lattice at height h: a little broader at the foot
const HW = (h) => 0.17 - 0.05 * clamp((h + 0.4) / (MAST_TOP + 0.4), 0, 1);
export const mastGeo = (lite) => once('mast' + !!lite, () => merged((b, m) => {
  // four steel angles on a concrete footing; their lacing is laceGeo
  for (const x of [-1, 1]) for (const q of [-1, 1]) b.rod(new V3(x * HW(-0.4), -0.45, MZ + q * HW(-0.4)), new V3(x * HW(MAST_TOP), MAST_TOP, MZ + q * HW(MAST_TOP)), 0.03, m, 4, ZINC);
  put(b, m, box(0.66, 0.5, 0.66), 0, -0.57, MZ, CONC); put(b, m, box(0.46, 0.03, 0.46), 0, -0.305, MZ, ZINC); for (const h of [0, 2.7, 5.4, MAST_TOP]) for (const s of [-1, 1]) { put(b, m, box(HW(h) * 2, 0.06, 0.012), 0, h, MZ + s * HW(h), ZINC); put(b, m, box(0.012, 0.06, HW(h) * 2), s * HW(h), h, MZ, ZINC); }
  cantilever(b, m, MZ, 0, 0, lite); put(b, m, box(0.1, 0.16, 0.26), 0, EARTH + 0.02, MZ, ZINC); for (const h of [5.98, 7.32]) put(b, m, box(0.3, 0.1, 0.1), 0, h, MZ - 0.1, ZINC);
}));
// the lacing between the angles, on all four sides; drawn near by only
export const laceGeo = () => once('lace', () => merged((b, m) => {
  const n = 19, h0 = -0.15, D = (MAST_TOP - 0.05 - h0) / n; for (let k = 0; k < n; k++) { const u = h0 + k * D, v = u + D, a = HW(u), c = HW(v), f = k % 2 ? 1 : -1; for (const s of [-1, 1]) { b.rod(new V3(-f * a, u, MZ + s * a), new V3(f * c, v, MZ + s * c), 0.013, m, 3, ZINC); b.rod(new V3(s * a, u, MZ + f * a), new V3(s * c, v, MZ - f * c), 0.013, m, 3, ZINC); } }
}));
// tensioning device on every thirtieth mast: pulleys, wire rope and a stack of cast-iron weights in its guides
export const weightsGeo = (lite) => once('atd' + !!lite, () => merged((b, m) => {
  const z = MZ + 0.42, n = lite ? 8 : 16; for (const s of [-0.24, 0.24]) b.rod(new V3(s, 0.3, z), new V3(s, 6.7, z), 0.016, m, 5, ZINC); for (const h of [0.4, 3.4, 6.6]) { put(b, m, box(0.56, 0.05, 0.05), 0, h, z, ZINC); put(b, m, box(0.05, 0.05, 0.4), 0, h, MZ + 0.2, ZINC); }
  for (let k = 0; k < 11; k++) put(b, m, cyl(0.21, 0.085, n), 0, 1.35 + k * 0.1, z, k % 2 ? C('#3a3b3c') : C('#4a4a49')); b.rod(new V3(0, 2.4, z), new V3(0, 6.55, z), 0.012, m, 4, RUST);
  put(b, m, cyl(0.26, 0.07, n), 0, 6.75, z, ZINC, PI / 2); put(b, m, cyl(0.14, 0.09, n), 0.36, 6.95, MZ - 0.05, ZINC, PI / 2); b.rod(new V3(0.2, 6.9, z), new V3(1.6, 6.98, 0.6), 0.01, m, 4, RUST); b.rod(new V3(1.6, 6.98, 0.6), new V3(9, 6.6, 0.1), 0.008, m, 4, RUST);
}));

/* ---- lattice portal ---- */
// ds: { d, arm } every track under it (arm: it has a contact wire); a, z: where the uprights stand. Returns [frame, bracing]: the bracing is only
// drawn near by.
export function portalGeo(ds, a, z, lite, posts = [a, z]) {
  const main = merged((b, m) => {
    const y0 = 8.2, y1 = 8.72, w = 0.24, R = (p, q, r, c = ZINC) => b.rod(new V3(...p), new V3(...q), r, m, 4, c);
    for (const x of [-w, w]) for (const y of [y0, y1]) R([x, y, a - 0.5], [x, y, z + 0.5], 0.031);
    for (const e of posts) { for (const x of [-w, w]) for (const q of [-w, w]) R([x * 1.25, -0.4, e + q * 1.25], [x, y1, e + q], 0.034); put(b, m, box(0.92, 0.6, 0.92), 0, -0.52, e, CONC); put(b, m, box(0.74, 0.03, 0.74), 0, -0.185, e, ZINC); for (const h of [0.2, 2.8, 5.4, 8.2]) for (const s of [-1, 1]) { const q = w * (1.25 - 0.25 * (h + 0.4) / (y1 + 0.4)); put(b, m, box(q * 2, 0.07, 0.014), 0, h, e + s * q, ZINC); put(b, m, box(0.014, 0.07, q * 2), s * q, h, e, ZINC); } }
    for (const { d, arm, side } of ds) { if (!arm) continue; const q = d + side * 2.65; b.rod(new V3(0, y1, q), new V3(0, 5.62, q), 0.085, m, lite ? 5 : 8, ZINC); put(b, m, box(0.56, 0.09, 0.24), 0, y0 - 0.02, q, ZINC); cantilever(b, m, side * 2.65, 0, d, lite); }
  });
  if (lite) return [main, null];
  const brace = merged((b, m) => {
    const y0 = 8.2, y1 = 8.72, w = 0.24, R = (p, q, r = 0.014) => b.rod(new V3(...p), new V3(...q), r, m, 3, ZINC), n = Math.max(4, Math.round((z - a) / 0.9)), D = (z - a) / n;
    for (let i = 0; i < n; i++) { const p = a + i * D, q = p + D, f = i % 2; for (const x of [-w, w]) R([x, f ? y0 : y1, p], [x, f ? y1 : y0, q]); for (const y of [y0, y1]) R([f ? w : -w, y, p], [f ? -w : w, y, q]); if (i) for (const x of [-w, w]) R([x, y0, p], [x, y1, p], 0.011); }
    for (const e of posts) for (let k = 0; k < 13; k++) { const u = 0.2 + k * 0.62, v = u + 0.62, f = k % 2 ? 1 : -1, W = (h) => w * (1.25 - 0.25 * (h + 0.4) / (y1 + 0.4)); for (const s of [-1, 1]) { R([-f * W(u), u, e + s * W(u)], [f * W(v), v, e + s * W(v)]); R([s * W(u), u, e - f * W(u)], [s * W(v), v, e + f * W(v)]); } }
  });
  return [main, brace];
}

/* ---- number plates: kilometre over mast number, black on white, on both sides of the mast ---- */
let PLATE = null;
const plateMat = () => (PLATE ||= new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(512, 64, (g, w, h) => { g.fillStyle = '#efeee8'; g.fillRect(0, 0, w, h); g.fillStyle = '#17181a'; g.font = `800 58px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 10; i++) g.fillText(String(i), (i + 0.5) * w / 12, h * 0.55); }) }));
export function platesMesh(list) { // [matrix of the mast, line position]
  const pos = [], uv = [], nor = [], idx = [], v = new V3(), n = new V3(); const quad = (M, x, y, z, w, h, u0, u1, f) => { const o = pos.length / 3; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(x, y + c * h / 2, z - f * a * w / 2).applyMatrix4(M); pos.push(v.x, v.y, v.z); n.set(f, 0, 0).transformDirection(M); nor.push(n.x, n.y, n.z); uv.push(a < 0 ? u0 : u1, c < 0 ? 0.03 : 0.97); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  for (const [M, s] of list) for (const f of [-1, 1]) { const x = f * 0.18, z = MZ - 0.02; quad(M, x, 2.62, z, 0.34, 0.44, 10.3 / 12, 11.7 / 12, f); for (const [t, y] of [[String(Math.floor(s / 1000)), 2.73], [String(1 + Math.floor((s % 1000) / 45)), 2.51]]) for (let k = 0; k < t.length; k++) quad(M, x + f * 0.006, y, z - f * (k - (t.length - 1) / 2) * 0.095, 0.1, 0.18, (+t[k] + 0.12) / 12, (+t[k] + 0.88) / 12, f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, plateMat()); o.userData.nearOnly = 95; return o;
}
