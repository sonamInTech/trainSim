// Commuter trains (MEMU, DEMU): one kit of body, open doorways, framed windows, roof, ends and cab front.
// memu.js and demu.js only say where things are and how the train is painted. +X points to the cab; rail level y = 0.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, tubeAlong, textDecal, sideDecal, insulatorGeo, canvasTex, rng, lerp, FONT } from '../lib/util.js';
import { M, LIT, liveryMaterial, oneSided } from '../lib/materials.js';
import { locoShell, prismShell } from '../lib/shell.js';
import { addBuffers, addCBC, addHoses } from './components.js';
import { roofForm, roofMaterial, endMaterial, warningBoard, wornRoof, grime } from './roof.js';

export const W = 1.625, Y0 = 1.15, EAVE = 3.27, TOP = 4.0;
const sides = [-1, 1], std = (color, roughness = 0.6, metalness = 0.1) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
export const K = { alloy: std(0xaeb3b4, 0.5, 0.25), leaf: oneSided(std(0x8f9696, 0.55, 0.2)), dusty: oneSided(std(0x4b4743, 0.9)), box: oneSided(std(0x57534e, 0.88)), step: oneSided(std(0x625e58, 0.8, 0.2)), porcelain: std(0x3d2620, 0.3), wire: std(0x6d6a63, 0.6, 0.4), amber: std(0xd9851c, 0.3) };

/* What one sees through the windows and doors: rows of seats, the light of the far side, poles. */
let inside;
export function insideMaterial() {
  if (inside) return inside;
  const t = canvasTex(512, 256, (g) => {
    const r = rng(52);
    for (let k = 0; k < 6; k++) {
      const x = (k % 3) * 128, y = k < 3 ? 0 : 128, v = g.createLinearGradient(0, y, 0, y + 128);
      v.addColorStop(0, '#26292a'); v.addColorStop(0.35, '#3a3f3e'); v.addColorStop(1, '#1a1b1c'); g.fillStyle = v; g.fillRect(x, y, 128, 128);
      g.fillStyle = k % 2 ? '#8f9d9c' : '#7c8a8c'; g.fillRect(x + 18 + r() * 14, y + 22, 34, 44); g.fillRect(x + 78 + r() * 10, y + 22, 30, 44); // windows of the far side
      g.fillStyle = '#2d3131'; g.fillRect(x, y + 42, 128, 4);
      g.fillStyle = '#5b5e5d'; g.fillRect(x, y + 10, 128, 5); // luggage rack
      const c = ['#46301f', '#3d2a1d', '#4b3626'][k % 3]; for (const dx of [4, 68]) { g.fillStyle = c; g.fillRect(x + dx, y + 70, 54, 40); g.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 1; i < 5; i++) g.fillRect(x + dx, y + 70 + i * 8, 54, 1.5); g.fillStyle = 'rgba(255,230,190,.16)'; g.fillRect(x + dx, y + 70, 54, 3); }
      if (r() < 0.6) { const hx = x + 30 + r() * 60; g.fillStyle = ['#6a332c', '#3a5560', '#94835c'][Math.floor(r() * 3)]; g.fillRect(hx - 12, y + 66, 24, 40); g.fillStyle = '#4a3024'; g.beginPath(); g.arc(hx, y + 57, 9, 0, 7); g.fill(); g.fillStyle = '#17110d'; g.beginPath(); g.arc(hx, y + 54, 9, PI, 2 * PI); g.fill(); } // a passenger
    }
    // the doorway: floor, partition walls, the open door across, a pole
    const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, '#1f2122'); v.addColorStop(0.7, '#373b3a'); v.addColorStop(1, '#4a4641'); g.fillStyle = v; g.fillRect(384, 0, 128, 256);
    g.fillStyle = '#93a19f'; g.fillRect(418, 44, 58, 168); g.fillStyle = '#6f7d74'; g.fillRect(418, 150, 58, 62); g.fillStyle = '#545856'; g.fillRect(384, 24, 26, 210); g.fillRect(486, 24, 26, 210); g.fillStyle = '#c6cbc9'; g.fillRect(446, 0, 5, 232); g.fillStyle = '#2b2a28'; g.fillRect(384, 236, 128, 20);
  });
  inside = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, emissiveMap: t, emissive: 0xffdfb4, emissiveIntensity: 0 }); inside.userData.litScale = 1.6; LIT.add(inside);
  return inside;
}
const view = (w, h, u, v, du, dv) => { const g = new THREE.PlaneGeometry(w, h), q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, u + q.getX(i) * du, v + q.getY(i) * dv); return g; };

/* A window: aluminium frame, fixed pane above, the lower sash often pushed up behind three bars. */
export function windowUnit(b, s, x, i, frame, { w = 0.92, h = 0.76, y = 2.6 } = {}) {
  const z = s * W, ry = s > 0 ? 0 : PI, open = (i * 5 + (s > 0 ? 1 : 0)) % 7 < 4;
  b.add(panel(w + 0.1, h + 0.1, 0.07), M.rubber, x, y, z + s * 0.004, 0, ry); b.add(frameGeo(w + 0.07, h + 0.07, 0.06, 0.05, 0.022), frame, x, y, z + (s > 0 ? 0.004 : -0.026), 0, 0);
  b.add(view(w, h, (i % 3) / 4 + 0.002, i % 6 < 3 ? 0.5 : 0, 0.246, 0.5), insideMaterial(), x, y, z + s * 0.012, 0, ry);
  b.add(box(w, 0.03, 0.022), frame, x, y + 0.03, z + s * 0.018);
  if (!open) b.add(view(w, h / 2, 0, 0, 1, 1), M.glass, x, y - h / 4, z + s * 0.014, 0, ry); b.add(view(w, h / 2 - 0.02, 0, 0, 1, 1), M.glass, x, y + h / 4 + 0.02, z + s * 0.014, 0, ry);
  for (let k = 1; k <= 3; k++) b.add(box(w, 0.016, 0.016), K.alloy, x, y - h / 2 + k * h / 8, z + s * 0.03);
}
/* A doorway for passengers: one leaf slid half shut, the inside behind it, grab rails, steps below. */
export function doorway(b, s, x, frame, { w = 1.24, leaf = 0.42 } = {}) {
  const z = s * W, ry = s > 0 ? 0 : PI, y1 = 1.3, h = 1.93, y = y1 + h / 2, e = s;
  b.add(box(w + 0.12, h + 0.08, 0.02), M.rubber, x, y, z + s * 0.002); b.add(view(w, h, 0.751, 0, 0.248, 1), insideMaterial(), x, y, z + s * 0.015, 0, ry);
  const lx = x - e * (w / 2 - w * leaf / 2); b.add(box(w * leaf, h, 0.022), K.leaf, lx, y, z + s * 0.016); b.add(panel(w * leaf - 0.16, 0.6, 0.05), M.rubber, lx, 2.62, z + s * 0.03, 0, ry); b.add(panel(w * leaf - 0.2, 0.55, 0.04), M.glass, lx, 2.62, z + s * 0.034, 0, ry); b.add(box(0.02, 0.3, 0.03), M.dark, lx + e * (w * leaf / 2 - 0.05), 2.2, z + s * 0.035);
  for (const c of sides) { b.add(box(0.055, h + 0.1, 0.05), frame, x + c * (w / 2 + 0.03), y, z + s * 0.012); b.rod(new V3(x + c * (w / 2 + 0.12), 1.5, z + s * 0.07), new V3(x + c * (w / 2 + 0.12), 2.75, z + s * 0.07), 0.016, K.alloy, 7); for (const q of [1.5, 2.75]) b.add(cyl(0.012, 0.07, 6), K.alloy, x + c * (w / 2 + 0.12), q, z + s * 0.035, PI / 2); b.add(box(0.035, 0.85, 0.06), K.step, x + c * (w / 2 - 0.1), 0.86, s * 1.5); }
  b.add(box(w + 0.16, 0.05, 0.05), frame, x, y1 + h + 0.03, z + s * 0.012); b.add(box(w + 0.1, 0.035, 0.1), K.step, x, y1 - 0.02, z + s * 0.02); b.add(tubeAlong([[-0.72, -0.01], [-0.5, 0.09], [0, 0.12], [0.5, 0.09], [0.72, -0.01]].map(([dx, dy]) => new V3(x + dx, 3.29 + dy, s * (W - Math.max(0, dy) * 0.32 + 0.014))), 0.014, 16, 5), K.alloy);
  for (const q of [0.46, 0.74, 1.02]) { b.add(box(w - 0.2, 0.03, 0.22), K.step, x, q, s * 1.42); b.add(box(w - 0.2, 0.05, 0.015), K.dusty, x, q, s * 1.53); }
}
export function louvres(b, s, x, y, w, h, n, mat = M.dark, slat = K.box) { b.add(box(w + 0.06, h + 0.06, 0.02), slat, x, y, s * (W + 0.004)); b.add(box(w, h, 0.02), mat, x, y, s * (W + 0.009)); for (let k = 0; k < n; k++) b.add(box(w, h / n * 0.5, 0.03), slat, x, y - h / 2 + (k + 0.5) * h / n, s * (W + 0.02), s * 0.5); }
export function crewDoor(b, s, x, frame, { w = 0.66 } = {}) {
  const z = s * W, ry = s > 0 ? 0 : PI; b.add(frameGeo(w, 1.98, 0.05, 0.016, 0.014), M.rubber, x, 2.26, z + (s > 0 ? 0 : -0.014)); b.add(panel(w - 0.18, 0.72, 0.08), frame, x, 2.64, z + s * 0.006, 0, ry); b.add(panel(w - 0.26, 0.64, 0.06), M.glass, x, 2.64, z + s * 0.012, 0, ry); b.add(box(0.12, 0.03, 0.04), M.dark, x - 0.18, 2.02, z + s * 0.024);
  for (const c of sides) b.rod(new V3(x + c * (w / 2 + 0.1), 1.42, z + s * 0.07), new V3(x + c * (w / 2 + 0.1), 2.85, z + s * 0.07), 0.016, K.alloy, 7);
  for (const q of [0.5, 0.78, 1.04]) b.add(box(0.5, 0.03, 0.2), K.step, x, q, s * 1.44); for (const c of sides) b.add(box(0.03, 0.8, 0.05), K.step, x + c * 0.25, 0.84, s * 1.5);
}

/* The body. spec: { L, driving, side(g, X, Y, w), front(g, U, Y, w), rake, cabRoof, tone }.  Returns { fx, form }. */
const trailers = new Map();
export function carBody(H, spec, key) {
  const { L, driving } = spec, form = roofForm({ L, W, y0: EAVE, rise: TOP - EAVE }), tone = spec.tone || 0xb9bdbd;
  const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; H.add(o); return o; };
  if (!spec.paint) {
    spec.paint = (g, w, h, Y) => { const X = (x) => (x + L) / (2 * L) * w; g.fillStyle = '#8d9294'; g.fillRect(0, 0, w, h); wornRoof(g, w, Y, EAVE, TOP, 21); spec.side(g, X, Y, w); g.fillStyle = '#4c5052'; g.fillRect(0, Y(EAVE + 0.012), w, 3); g.fillStyle = '#25282b'; g.fillRect(0, Y(Y0 + 0.1), w, h); grime(g, w, Y, Y0, EAVE, 1.05, 91); };
  }
  if (!driving) {
    if (!trailers.has(L)) { const half = [[W - 0.04, Y0], [W, Y0 + 0.05], [W, EAVE]], foot = [[W, Y0 + 0.05], [W - 0.04, Y0]], T = [...prismShell(half.map(([z, y]) => [-z, y]), -L, L, Y0, TOP, { caps: false }), ...prismShell([...half].reverse(), -L, L, Y0, TOP, { caps: false }), form.shell(), form.cap(L, foot), form.cap(-L, foot)]; for (const g of T) g.userData.shared = true; trailers.set(L, T); }
    const T = trailers.get(L), paint = liveryMaterial(Y0, TOP, spec.paint, { clearcoat: 0.18, rough: 0.52, cache: true });
    T.forEach((g, i) => add(g, i < 2 ? paint : i === 2 ? roofMaterial(tone) : endMaterial(0x7d8486)));
    return { fx: () => L, form };
  }
  const rows = []; for (let i = 0; i <= 12; i++) rows.push([lerp(Y0, EAVE, i / 12), W]);
  for (let i = 1; i <= 16; i++) { const a = i / 16 * PI / 2, c = Math.cos(a); rows.push([EAVE + (TOP - EAVE) * Math.pow(Math.sin(a), 0.97), W * Math.pow(Math.max(0, c), 0.9)]); }
  const sh = locoShell({ L2: L, W2: W, y0: Y0, yTop: TOP, r: 0.73, rc: 0.24, rf: 0.2, rake: spec.rake, rakeRear: false, capUV: true, rows, nL: 12 });
  const side = liveryMaterial(Y0, TOP, spec.paint, { clearcoat: 0.2, rough: 0.5 }), cap = liveryMaterial(Y0, TOP, (g, w, h, Y) => { spec.front(g, (z) => w * (0.5 + z / (2 * W)), Y, w, h); grime(g, w, Y, Y0, TOP, 0.55, 17); }, { clearcoat: 0.2, rough: 0.5, w: 1024, h: 1024 });
  [side, cap, endMaterial(0x7d8486)].forEach((m, i) => add(sh.geos[i], m));
  return { fx: sh.fx, form };
}

/* Seams, gutters, ventilators, underframe with its boxes and tanks, pipes: the same along every car. */
export function carDetails(b, L, form, { from = -L, to = L, vents = 8, boxes = [[-4.3, 1.5, 0.5], [-2.2, 1.7, 0.62], [0.2, 2.1, 0.56], [2.7, 1.6, 0.6], [4.4, 1.1, 0.45]], tone = 0xb9bdbd } = {}) {
  const roof = roofMaterial(tone);
  b.add(box(2 * L - 0.1, 0.2, 2.94), K.dusty, 0, 1.07, 0);
  for (const s of sides) {
    b.add(box(to - from, 0.04, 0.04), roof, (from + to) / 2, EAVE + 0.004, s * (W + 0.006)); b.add(box(2 * L - 0.1, 0.07, 0.05), K.box, 0, 1.13, s * (W - 0.03));
    for (const z of [0.7, 1.05]) b.add(cyl(0.026, 2 * L - 0.5, 6), K.dusty, 0, 0.95, s * z, 0, 0, PI / 2);
    for (const [x, w, h] of boxes) { const q = x * s, y = 0.98 - h / 2; b.add(box(w, h, 0.74), K.box, q, y, s * 0.98); b.add(box(w - 0.08, h - 0.08, 0.03), K.dusty, q, y, s * 1.355); b.add(box(0.016, h - 0.1, 0.012), M.dark, q, y, s * 1.375); for (const c of sides) { b.add(box(0.09, 0.025, 0.03), K.alloy, q + c * 0.12, y, s * 1.378); b.add(box(0.05, 0.3, 0.05), K.dusty, q + c * w * 0.42, 1.0, s * 1.2); } }
    for (const x of [-5.4, 3.55]) { b.add(cyl(0.22, 0.9, 14), K.dusty, x * s, 0.72, s * 1.0, 0, 0, PI / 2); for (const c of sides) b.add(cyl(0.232, 0.04, 14), K.box, x * s + c * 0.3, 0.72, s * 1.0, 0, 0, PI / 2); }
    for (let i = 0; i < vents; i++) { const x = lerp(from + 1.4, to - 1.4, i / (vents - 1)), z = s * 0.74, y = form.top(x, z); b.add(cyl(0.09, 0.08, 10), roof, x, y + 0.02, z); b.add(cyl(0.08, 0.06, 12, 0.17), roof, x, y + 0.08, z); }
  }
}
/* Closed end with its bellows, buffers or coupler, warning board and steps. */
export function carEnd(b, H, L, e, form) {
  const x = e * L; b.add(form.rim(x - e * 0.01, 0.022), roofMaterial(0xb9bdbd)); b.add(box(0.1, 2.24, 1.4), K.dusty, x + e * 0.05, 2.36, 0);
  for (let k = 0; k < 4; k++) { b.add(box(0.04, 2.12, 1.2), M.rubber, x + e * (0.11 + k * 0.09), 2.34, 0); b.add(box(0.045, 2.04, 1.08), M.black, x + e * (0.155 + k * 0.09), 2.34, 0); }
  for (const z of [-0.58, 0.58]) b.add(box(0.04, 2.14, 0.09), K.box, x + e * 0.49, 2.34, z); b.add(box(0.04, 0.11, 1.24), K.box, x + e * 0.49, 3.38, 0);
  for (const s of sides) { b.add(box(0.04, 2.0, 0.06), K.box, x + e * 0.02, 2.24, s * 1.08); b.add(box(0.03, 0.26, 0.2), M.dark, x + e * 0.03, 1.62, s * 1.32); } for (let k = 0; k < 6; k++) b.add(cyl(0.013, 0.32, 6), K.alloy, x + e * 0.08, 1.5 + k * 0.33, e * 1.32, PI / 2);
  b.add(new THREE.PlaneGeometry(0.28, 0.28), warningBoard(), x + e * 0.02, 2.95, -e * 1.32, 0, e * PI / 2);
  const q = new Batch(), g = new THREE.Group(); addBuffers(q, 0, { white: false }); addCBC(q, 0, { reach: 0.45 }); g.position.x = x; if (e < 0) g.rotation.y = PI; q.build(g); H.add(g);
}

/* Fittings of the front. o: { screens: [[z, w]], sy, sh, bars, sign, lamps: { y, z }, head: 'round' | 'oval', headY, frame, text: [[string, y, z, h, colour]] } */
export function cabFront(b, H, L, fx, slope, rear, o) {
  const a = Math.atan(slope), lens = rear ? M.black : M.lens, tail = rear ? M.lensRed : M.stripe, at = (y, d) => fx(y) + d;
  for (const [z, w] of o.screens) {
    const wg = new THREE.Group(), q = new Batch(), h = o.sh / Math.cos(a); wg.position.set(fx(o.sy), o.sy, z); wg.rotation.z = a; H.add(wg);
    q.add(panel(w + 0.12, h + 0.12, 0.13), M.rubber, 0.006, 0, 0, 0, PI / 2); q.add(panel(w, h, 0.09), M.glass, 0.012, 0, 0, 0, PI / 2);
    if (o.bars) { q.add(frameGeo(w + 0.12, h + 0.12, 0.1, 0.04, 0.025), o.frame, 0.07, 0, 0, 0, PI / 2); const n = Math.round(w / 0.075); for (let i = 1; i < n; i++) q.add(box(0.012, h + 0.04, 0.012), K.alloy, 0.085, 0, -w / 2 + i * w / n); for (const y of [-0.22, 0.22]) q.add(box(0.012, 0.014, w + 0.04), K.alloy, 0.092, y, 0); for (const c of sides) for (const d of sides) q.add(box(0.08, 0.03, 0.03), K.alloy, 0.035, d * h * 0.42, c * (w / 2 + 0.03)); }
    const wipers = w > 1.5 ? [-w * 0.24, w * 0.24] : [z > 0 ? -0.1 : 0.1]; for (const p of wipers) { q.rod(new V3(0.03, -h / 2 - 0.02, p), new V3(0.03, h * 0.06, p + 0.2), 0.011, M.black, 6); q.rod(new V3(0.026, -h * 0.26, p - 0.02), new V3(0.026, h * 0.34, p + 0.36), 0.01, M.rubber, 6); q.add(box(0.05, 0.06, 0.09), M.black, 0.02, -h / 2 - 0.04, p); }
    q.build(wg);
  }
  if (o.sign) { const [t, y, w, h] = o.sign, x = at(y, 0.02), wg = new THREE.Group(); wg.position.set(x, y, 0); wg.rotation.z = a; const q = new Batch(); q.add(panel(w + 0.08, h + 0.08, 0.05), K.alloy, 0.005, 0, 0, 0, PI / 2); q.add(panel(w, h, 0.03), M.black, 0.012, 0, 0, 0, PI / 2); q.build(wg); const d = textDecal(t, `800 80px ${FONT.bar}`, '#ffb22e', h * 0.68); d.position.set(0.02, 0, 0); d.rotation.y = PI / 2; wg.add(d); H.add(wg); }
  // headlight
  const hy = o.headY, hx = at(hy, 0); if (o.head === 'round') { b.add(cyl(0.2, 0.16, 26), o.frame, hx + 0.02, hy, 0, 0, 0, PI / 2); b.add(cyl(0.165, 0.02, 26), M.dark, hx + 0.105, hy, 0, 0, 0, PI / 2); for (const z of [-0.072, 0.072]) { b.add(cyl(0.068, 0.02, 18), M.chrome, hx + 0.112, hy, z, 0, 0, PI / 2); b.add(cyl(0.056, 0.02, 18), lens, hx + 0.12, hy, z, 0, 0, PI / 2); } }
  else { b.add(panel(0.6, 0.3, 0.14), M.dark, hx + 0.03, hy, 0, 0, PI / 2); b.add(frameGeo(0.62, 0.32, 0.15, 0.035, 0.04), K.alloy, hx + 0.02, hy, 0, 0, PI / 2); for (const z of [-0.13, 0.13]) { b.add(cyl(0.115, 0.05, 22), M.chrome, hx + 0.05, hy, z, 0, 0, PI / 2); b.add(cyl(0.095, 0.02, 22), lens, hx + 0.08, hy, z, 0, 0, PI / 2); } }
  for (const s of sides) { // marker and tail lamps
    const { y, z } = o.lamps, x = at(y, 0); b.add(panel(0.42, 0.2, 0.06), M.dark, x + 0.012, y, s * z, 0, PI / 2); b.add(frameGeo(0.44, 0.22, 0.07, 0.025, 0.03), K.alloy, x + 0.005, y, s * z, 0, PI / 2);
    for (const [d, m] of [[0.1, lens], [-0.1, tail]]) { b.add(cyl(0.072, 0.04, 18), M.chrome, x + 0.03, y, s * (z - d), 0, 0, PI / 2); b.add(cyl(0.058, 0.02, 18), m, x + 0.05, y, s * (z - d), 0, 0, PI / 2); }
    b.rod(new V3(x + 0.07, 1.42, s * 1.36), new V3(at(2.35, 0.07), 2.35, s * 1.36), 0.015, K.alloy, 7); for (const q of [1.42, 2.35]) b.rod(new V3(at(q, -0.02), q, s * 1.36), new V3(at(q, 0.07), q, s * 1.36), 0.012, K.alloy, 6);
    // horns on the cab roof, one bell to each side
    const hz = s * 0.42, y1 = TOP + 0.12; b.add(cyl(0.02, 0.16, 8), K.alloy, L - 1.5, TOP + 0.04, hz); b.add(cyl(0.035, 0.36, 12, 0.02), M.dark, L - 1.32, y1, hz, 0, 0, -PI / 2); b.add(cyl(0.1, 0.12, 16, 0.035), M.dark, L - 1.1, y1, hz, 0, 0, -PI / 2); b.add(cyl(0.05, 0.1, 12), M.black, L - 1.52, y1, hz, 0, 0, PI / 2);
  }
  const fy = Math.max(hy, 3.56); b.add(box(0.12, 0.2, 0.2), M.dark, at(fy, 0.0), fy, 0.98); b.add(cyl(0.065, 0.05, 16), K.amber, at(fy, 0.08), fy, 0.98, 0, 0, PI / 2); // amber flasher
  for (const [t, y, z, h, c] of o.text) { const d = textDecal(t, `800 100px ${FONT.bar}`, c, h); d.position.set(at(y, 0.012), y, z); d.rotation.order = 'YXZ'; d.rotation.y = PI / 2; d.rotation.x = -Math.atan(y > 2.25 ? slope : 0); H.add(d); }
  // buffer beam, buffers, coupler, hoses, cattle guard of flat bars
  b.add(box(0.42, 0.42, 3.0), K.dusty, L - 0.15, 1.04, 0); const q = new Batch(), g = new THREE.Group(); addBuffers(q, 0, { white: false }); addCBC(q, 0); addHoses(q, 0.02); g.position.x = L + 0.05; q.build(g); H.add(g);
  b.add(box(0.05, 0.07, 2.7), K.box, L + 0.12, 0.3, 0); b.add(box(0.05, 0.07, 2.7), K.box, L + 0.08, 0.74, 0); for (let i = -9; i <= 9; i++) b.add(box(0.03, 0.46, 0.035), K.box, L + 0.1, 0.52, i * 0.145, 0, 0, 0.06);
  for (const s of sides) { b.add(box(0.5, 0.05, 0.05), K.box, L - 0.12, 0.62, s * 1.1, 0, 0, 0.5); b.add(box(0.03, 0.16, 0.12), M.stripe, L + 0.15, 0.24, s * 0.86); }
}
/* Brown insulators and the high-voltage bar beside a pantograph. */
export function highVoltage(b, x0, x1, z = 0.34) { const ins = insulatorGeo(0.3, 5, 0.04, 0.085, 12); for (let i = 0; i <= 3; i++) { const x = lerp(x0, x1, i / 3); b.add(ins, K.porcelain, x, TOP - 0.02, z); } b.add(cyl(0.018, Math.abs(x1 - x0), 8), M.copper, (x0 + x1) / 2, TOP + 0.3, z, 0, 0, PI / 2); }
export function lettering(H, items) { for (const [t, font, x, y, h, c] of items) sideDecal(H, textDecal(t, `800 90px ${font}`, c, h), x, y, W + 0.008); }
