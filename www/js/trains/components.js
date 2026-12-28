// Reusable rolling-stock components: wheelsets, bogies, pantograph, buffers and couplers.
import { THREE, V3, V2, PI, Batch, box, cyl, extrude, springGeo, insulatorGeo, tubeAlong, lerp, clamp, smooth, canvasTex } from '../lib/util.js';
import { M } from '../lib/materials.js';

/* ---------- wheels ---------- */
const wheelCache = new Map();
export function wheelGeo(R) {
  if (wheelCache.has(R)) return wheelCache.get(R);
  const p = [[0.10, -0.10], [0.17, -0.10], [0.20, -0.035], [R - 0.07, -0.03], [R - 0.05, -0.07], [R + 0.028, -0.07], [R + 0.03, -0.058], [R + 0.006, -0.032], [R, -0.022], [R - 0.006, 0.066], [R - 0.05, 0.066], [R - 0.07, 0.03], [0.20, 0.035], [0.17, 0.10], [0.10, 0.10], [0.10, -0.10]].map(([r, a]) => new V2(r, a));
  const g = new THREE.LatheGeometry(p, 48);
  wheelCache.set(R, g); return g;
}
// Wheelset: two profiled wheels (flange inboard), axle, bolts, optional axle discs or wheel-web discs.
export function makeWheelset(R, { discs = 0, webDisc = false, gearCase = false } = {}) {
  const g = new THREE.Group(), b = new Batch(), wg = wheelGeo(R);
  for (const s of [-1, 1]) {
    const z = s * 0.85;
    b.add(wg, M.wheel, 0, 0, z, s > 0 ? PI / 2 : -PI / 2);
    b.add(cyl(R + 0.0015, 0.088, 48, R + 0.0015, true), M.tread, 0, 0, z + s * 0.022, PI / 2);
    if (webDisc) {
      for (const f of [-1, 1]) b.add(cyl(R - 0.1, 0.03, 40), M.disc, 0, 0, z + f * 0.055, PI / 2);
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; b.add(cyl(0.022, 0.03, 8), M.steel, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, z + s * 0.075, PI / 2); }
    } else {
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; b.add(cyl(0.024, 0.03, 8), M.steel, Math.cos(a) * R * 0.56, Math.sin(a) * R * 0.56, z + s * 0.045, PI / 2); }
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2 + 0.5; b.add(cyl(0.045, 0.02, 12), M.black, Math.cos(a) * R * 0.75, Math.sin(a) * R * 0.75, z + s * 0.04, PI / 2); }
    }
    b.add(cyl(0.11, 0.05, 18), M.steel, 0, 0, z + s * 0.11, PI / 2);
  }
  if (discs) for (const s of discs === 2 ? [-1, 1] : [0]) {
    b.add(cyl(0.30, 0.045, 36), M.disc, 0, 0, s * 0.42, PI / 2);
    for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; b.add(box(0.12, 0.02, 0.05), M.dark, Math.cos(a) * 0.19, Math.sin(a) * 0.19, s * 0.42, 0, 0, a); }
  }
  if (gearCase) b.add(cyl(0.36, 0.14, 28), M.dark, 0, 0, 0.62, PI / 2);
  b.add(cyl(0.085, 1.95, 18), M.steel, 0, 0, 0, PI / 2);
  b.build(g);
  g.position.y = R;
  return g;
}
export function finishBogie(g, b, axles, R, wopts) {
  b.build(g);
  const ws = axles.map((ax) => { const w = makeWheelset(R, wopts); w.position.x = ax; g.add(w); return { obj: w, R }; });
  return { group: g, wheelsets: ws, R };
}

/* ---------- WAP-7 / WAG-9 family: Co-Co fabricated flexicoil Mk IV (axles 1850 + 1850 mm) ---------- */
// paint: colour of the frames, boxes and motors (default: black and grey)
export function bogieCoCo({ lifeguard = 0, A = 1.85, paint = null } = {}) {
  const D = paint || M.dark, G = paint || M.grey;
  const g = new THREE.Group(), b = new Batch(), R = 0.546, axles = [-A, 0, A];
  const pts = [[-2.65, 0.82], [-2.45, 1.0], [2.45, 1.0], [2.65, 0.82], [2.65, 0.70]];
  for (const ax of [A, 0, -A]) pts.push([ax + 0.30, 0.70], [ax + 0.25, 0.88], [ax - 0.25, 0.88], [ax - 0.30, 0.70]);
  pts.push([-2.65, 0.70]);
  const side = extrude(pts, 0.14);
  for (const s of [-1, 1]) {
    b.add(side, D, 0, 0, s * 1.10 - 0.07);
    for (const x of [-0.93, 0.93]) {
      b.add(box(0.42, 0.05, 0.34), D, x, 0.79, s * 1.28);
      b.add(box(0.06, 0.2, 0.28), D, x, 0.70, s * 1.24);
      b.add(springGeo(0.125, 0.40, 4.5, 0.026), M.spring, x, 1.0, s * 1.28);
      b.add(cyl(0.15, 0.03, 18), D, x, 1.21, s * 1.28);
      b.rod(new V3(x + 0.32, 0.82, s * 1.27), new V3(x + 0.32, 1.2, s * 1.27), 0.04, M.black);
    }
    for (const ax of axles) {
      b.add(box(0.34, 0.27, 0.24), D, ax, R, s * 1.08);
      b.add(cyl(0.12, 0.07, 20), G, ax, R, s * 1.22, PI / 2);
      b.add(cyl(0.07, 0.03, 14), M.steel, ax, R, s * 1.27, PI / 2);
      b.add(box(0.66, 0.05, 0.22), D, ax, 0.70, s * 1.08);
      for (const dx of [-0.25, 0.25]) b.add(springGeo(0.066, 0.17, 3.5, 0.015), M.spring, ax + dx, 0.81, s * 1.08);
      for (const dx of [-1, 1]) {
        if (Math.abs(ax + dx * (R + 0.06)) > 2.55) continue;
        b.add(box(0.07, 0.34, 0.12), M.black, ax + dx * (R + 0.05), R, s * 0.86, 0, 0, dx * 0.1);
        b.rod(new V3(ax + dx * (R + 0.05), R + 0.14, s * 0.86), new V3(ax + dx * (R + 0.02), 0.95, s * 0.95), 0.018, D, 6);
      }
    }
    for (const x of [-0.95, 0.95]) b.add(cyl(0.085, 0.2, 14), G, x, 0.62, s * 0.98, PI / 2);
    for (const e of [-1, 1]) {
      b.add(box(0.30, 0.34, 0.26), G, e * 2.42, 0.98, s * 1.10);
      b.add(box(0.32, 0.04, 0.28), D, e * 2.42, 1.16, s * 1.10);
      b.add(tubeAlong([new V3(e * 2.42, 0.82, s * 1.0), new V3(e * 2.46, 0.5, s * 0.92), new V3(e * 2.46, 0.16, s * 0.86)], 0.018, 12, 6), M.black);
    }
  }
  for (const x of [-0.93, 0.93]) b.add(box(0.36, 0.22, 2.1), D, x, 0.86, 0);
  for (const x of [-2.55, 2.55]) b.add(box(0.14, 0.16, 2.2), D, x, 0.78, 0);
  axles.forEach((ax, i) => {
    const dx = i === 1 ? -0.5 : (ax > 0 ? -0.5 : 0.5);
    b.add(cyl(0.30, 1.05, 20), G, ax + dx, 0.58, 0, PI / 2);
    b.add(box(0.9, 0.5, 0.12), D, ax + dx * 0.4, 0.52, 0.66);
  });
  b.add(box(0.5, 0.25, 0.7), G, 0, 1.08, 0);
  b.rod(new V3(-0.4, 0.92, 0.75), new V3(0.4, 1.12, 0.75), 0.035, M.black);
  if (lifeguard) { const x = lifeguard * 2.76; b.add(box(0.05, 0.34, 1.9), D, x, 0.30, 0); for (const s of [-1, 1]) b.add(box(0.12, 0.5, 0.06), D, x - lifeguard * 0.06, 0.56, s * 0.9); }
  return finishBogie(g, b, axles, R);
}

/* ---------- WAP-5: Bo-Bo Henschel "Flexifloat" (wheelbase 2800 mm), wheel-mounted discs ---------- */
export function bogieBoBo({ lifeguard = 0 } = {}) {
  const g = new THREE.Group(), b = new Batch(), R = 0.546, axles = [-1.4, 1.4];
  const pts = [[-2.05, 0.74], [-1.9, 0.98], [-0.6, 1.02], [0.6, 1.02], [1.9, 0.98], [2.05, 0.74], [2.05, 0.66], [1.72, 0.66], [1.66, 0.86], [1.14, 0.86], [1.08, 0.66], [-1.08, 0.66], [-1.14, 0.86], [-1.66, 0.86], [-1.72, 0.66], [-2.05, 0.66]];
  const side = extrude(pts, 0.16, 0.02);
  for (const s of [-1, 1]) {
    b.add(side, M.dark, 0, 0, s * 1.1 - 0.08);
    for (const ax of axles) {
      b.add(box(0.36, 0.26, 0.26), M.dark, ax, R, s * 1.08);
      b.add(cyl(0.12, 0.08, 20), M.grey, ax, R, s * 1.24, PI / 2);
      for (const dx of [-0.24, 0.24]) b.add(springGeo(0.075, 0.2, 3.5, 0.017), M.spring, ax + dx, 0.79, s * 1.1);
      b.add(box(0.7, 0.05, 0.24), M.dark, ax, 0.68, s * 1.08);
      b.rod(new V3(ax - Math.sign(ax) * 0.4, 0.5, s * 1.2), new V3(ax - Math.sign(ax) * 0.35, 0.95, s * 1.2), 0.035, M.black);
      b.add(box(0.16, 0.2, 0.14), M.black, ax + Math.sign(ax) * -0.0, R + 0.38, s * 0.85);
    }
    for (const x of [-0.42, 0.42]) {
      b.add(springGeo(0.13, 0.36, 4, 0.027), M.spring, x, 1.2, s * 1.1);
      b.add(cyl(0.16, 0.03, 18), M.dark, x, 1.39, s * 1.1);
    }
    b.rod(new V3(-0.9, 0.7, s * 0.65), new V3(-0.1, 1.12, s * 0.7), 0.03, M.yellow, 8);
  }
  for (const x of [-0.75, 0.75]) b.add(box(0.3, 0.24, 2.1), M.dark, x, 0.86, 0);
  for (const x of [-1.98, 1.98]) b.add(box(0.12, 0.16, 2.2), M.dark, x, 0.76, 0);
  for (const ax of axles) b.add(cyl(0.3, 1.0, 20), M.grey, ax - Math.sign(ax) * 0.55, 0.62, 0, PI / 2);
  b.add(box(0.6, 0.2, 0.8), M.grey, 0, 1.06, 0);
  if (lifeguard) { const x = lifeguard * 2.15; b.add(box(0.05, 0.34, 1.9), M.dark, x, 0.3, 0); }
  return finishBogie(g, b, axles, R, { webDisc: true });
}

/* ---------- ALCO asymmetric cast trimount Co-Co (WDM-2/3A family) ---------- */
export function bogieTrimount({ lifeguard = 0 } = {}) {
  const g = new THREE.Group(), b = new Batch(), R = 0.508, axles = [-1.83, 0.12, 1.83];
  const pts = [[-2.4, 0.66], [-2.3, 0.88], [-1.4, 0.98], [-1.2, 1.06], [1.2, 1.06], [1.4, 0.98], [2.3, 0.88], [2.4, 0.66], [2.12, 0.66], [2.08, 0.82], [1.58, 0.82], [1.52, 0.6], [0.48, 0.66], [0.38, 0.82], [-0.14, 0.82], [-0.24, 0.66], [-1.52, 0.6], [-1.58, 0.82], [-2.08, 0.82], [-2.12, 0.66]];
  const side = extrude(pts, 0.2, 0.03);
  for (const s of [-1, 1]) {
    b.add(side, M.hood, 0, 0, s * 1.08 - 0.1);
    for (const ax of axles) {
      b.add(box(0.36, 0.3, 0.26), M.hood, ax, R, s * 1.08);
      b.add(cyl(0.12, 0.1, 18), M.grey, ax, R, s * 1.25, PI / 2);
      b.add(springGeo(0.085, 0.2, 4, 0.02), M.spring, ax, 0.78, s * 1.2);
      for (const dx of [-1, 1]) {
        const x = ax + dx * (R + 0.05);
        if (Math.abs(x) > 2.35) continue;
        b.add(box(0.07, 0.32, 0.12), M.black, x, R, s * 0.86, 0, 0, dx * 0.12);
        b.rod(new V3(x, R + 0.15, s * 0.9), new V3(x - dx * 0.05, 0.98, s * 1.02), 0.02, M.dark, 6);
      }
    }
    b.rod(new V3(-1.9, 0.62, s * 1.02), new V3(1.9, 0.62, s * 1.02), 0.025, M.dark, 6);
    for (const x of [-1.0, 0.95]) b.add(cyl(0.11, 0.26, 16), M.grey, x, 0.92, s * 0.95, PI / 2);
    b.add(box(0.5, 0.12, 0.34), M.hood, 0.12, 1.1, s * 1.05);
    for (const e of [-1, 1]) {
      b.add(box(0.28, 0.36, 0.24), M.grey, e * 2.2, 1.0, s * 1.05);
      b.add(tubeAlong([new V3(e * 2.2, 0.82, s * 0.98), new V3(e * 2.32, 0.4, s * 0.9), new V3(e * 2.36, 0.14, s * 0.85)], 0.018, 12, 6), M.black);
    }
  }
  for (const x of [-0.95, 0.85]) b.add(box(0.32, 0.22, 2.0), M.hood, x, 0.92, 0);
  axles.forEach((ax, i) => b.add(cyl(0.29, 1.0, 20), M.grey, ax + (i === 2 ? -0.5 : 0.5), 0.56, 0, PI / 2));
  b.add(cyl(0.3, 0.14, 24), M.grey, 0.12, 1.16, 0);
  if (lifeguard) { const x = lifeguard * 2.5; b.add(box(0.05, 0.3, 1.8), M.dark, x, 0.28, 0); }
  return finishBogie(g, b, axles, R, { gearCase: true });
}

/* ---------- LHB FIAT coach bogie (wheelbase 2560 mm, axle discs) ---------- */
export function bogieFIAT({ motor = false, dir = 1 } = {}) {
  const g = new THREE.Group(), b = new Batch(), R = 0.4575, axles = [-1.28, 1.28];
  const pts = [[-1.75, 0.62], [-1.55, 0.78], [-0.55, 0.80], [-0.45, 0.70], [0.45, 0.70], [0.55, 0.80], [1.55, 0.78], [1.75, 0.62], [1.75, 0.54], [1.5, 0.54], [1.0, 0.64], [-1.0, 0.64], [-1.5, 0.54], [-1.75, 0.54]];
  const side = extrude(pts, 0.16);
  for (const s of [-1, 1]) {
    b.add(side, M.dark, 0, 0, s * 1.0 - 0.08);
    for (const ax of axles) {
      b.add(box(0.3, 0.24, 0.22), M.dark, ax, R, s * 1.0);
      b.add(cyl(0.1, 0.06, 18), M.grey, ax, R, s * 1.13, PI / 2);
      b.add(box(0.7, 0.04, 0.24), M.dark, ax, 0.42, s * 1.0);
      for (const dx of [-0.3, 0.3]) b.add(springGeo(0.085, 0.22, 4, 0.018), M.spring, ax + dx, 0.55, s * 1.0);
      b.rod(new V3(ax + 0.42 * Math.sign(ax), 0.36, s * 1.06), new V3(ax + 0.52 * Math.sign(ax), 0.74, s * 1.06), 0.03, M.black, 8);
      for (const dz of [-0.42, 0.42]) b.add(box(0.14, 0.2, 0.12), M.black, ax - Math.sign(ax) * 0.32, R + 0.05, dz);
    }
    for (const dx of [-0.28, 0.28]) { b.add(springGeo(0.16, 0.32, 3.5, 0.03), M.spring, dx, 0.88, s * 1.0); b.add(springGeo(0.09, 0.32, 4.5, 0.02), M.spring, dx, 0.88, s * 1.0); }
    b.add(box(0.9, 0.06, 0.4), M.dark, 0, 1.06, s * 1.0);
    b.rod(new V3(dir * 0.9, 0.76, s * 1.2), new V3(dir * 2.1, 0.98, s * 1.24), 0.045, M.yellow, 10);
    b.rod(new V3(-0.25, 0.70, s * 1.18), new V3(-0.5, 1.05, s * 1.2), 0.035, M.black, 8);
  }
  b.add(box(0.36, 0.2, 2.1), M.dark, -0.62, 0.66, 0);
  b.add(box(0.36, 0.2, 2.1), M.dark, 0.62, 0.66, 0);
  b.add(box(1.2, 0.16, 2.3), M.grey, 0, 1.02, 0);
  if (motor) for (const ax of axles) b.add(cyl(0.26, 0.9, 18), M.grey, ax - Math.sign(ax) * 0.6, 0.55, 0, PI / 2);
  return finishBogie(g, b, axles, R, { discs: motor ? 1 : 2 });
}

/* ---------- ICF all-coil bogie (wheelbase 2896 mm, tread brakes, dashpots) ---------- */
export function bogieICF() {
  const g = new THREE.Group(), b = new Batch(), R = 0.4575, axles = [-1.448, 1.448];
  for (const s of [-1, 1]) {
    b.add(box(3.6, 0.2, 0.14), M.dark, 0, 0.74, s * 1.0);
    for (const ax of axles) {
      b.add(box(0.28, 0.26, 0.2), M.dark, ax, R, s * 1.0);
      b.add(cyl(0.1, 0.06, 16), M.grey, ax, R, s * 1.12, PI / 2);
      b.add(springGeo(0.09, 0.2, 4, 0.02), M.spring, ax, 0.62 + 0.0, s * 1.0);
      b.add(cyl(0.05, 0.22, 10), M.black, ax, 0.62, s * 1.0);
      for (const dx of [-1, 1]) b.add(box(0.07, 0.28, 0.1), M.black, ax + dx * (R + 0.04), R, s * 0.86);
    }
    b.add(box(0.6, 0.16, 0.3), M.dark, 0, 0.9, s * 0.98);
    for (const dx of [-0.2, 0.2]) b.add(springGeo(0.13, 0.28, 3.5, 0.026), M.spring, dx, 0.72, s * 0.95);
    b.rod(new V3(-1.2, 0.5, s * 1.08), new V3(1.2, 0.5, s * 1.08), 0.02, M.dark, 6);
  }
  for (const x of [-0.75, 0.75]) b.add(box(0.2, 0.18, 2.1), M.dark, x, 0.72, 0);
  b.add(box(0.5, 0.18, 2.4), M.grey, 0, 0.98, 0);
  for (const ax of axles) b.add(box(0.08, 0.08, 1.8), M.dark, ax - Math.sign(ax) * (R + 0.04), R, 0);
  return finishBogie(g, b, axles, R);
}

/* ---------- CASNUB three-piece freight bogie (wheelbase 2000 mm, 1000 mm wheels) ---------- */
const WAGON = new THREE.MeshStandardMaterial({ color: 0x4d4038, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide }); // wagon bogies go brown-grey with brake dust
export function bogieCasnub() {
  const g = new THREE.Group(), b = new Batch(), R = 0.5, axles = [-1.0, 1.0];
  const pts = [[-1.25, 0.62], [-0.9, 0.62], [-0.45, 0.92], [0.45, 0.92], [0.9, 0.62], [1.25, 0.62], [1.25, 0.46], [0.95, 0.46], [0.4, 0.3], [-0.4, 0.3], [-0.95, 0.46], [-1.25, 0.46]];
  const sf = extrude(pts, 0.14, 0.02);
  for (const s of [-1, 1]) {
    b.add(sf, WAGON, 0, 0, s * 1.06 - 0.07);
    for (const dx of [-0.2, 0, 0.2]) b.add(springGeo(0.07, 0.24, 4, 0.018), M.spring, dx, 0.5, s * 1.06);
    for (const ax of axles) { b.add(box(0.26, 0.22, 0.2), WAGON, ax, R, s * 1.06); b.add(cyl(0.09, 0.06, 14), M.dark, ax, R, s * 1.18, PI / 2); }
  }
  b.add(box(0.36, 0.26, 2.3), WAGON, 0, 0.72, 0);
  for (const ax of axles) b.add(box(0.08, 0.1, 1.9), M.dark, ax - Math.sign(ax) * (R + 0.05), R, 0);
  return finishBogie(g, b, axles, R);
}

/* ---------- pantograph (single-arm, solved with 2-link IK) ---------- */
export function makePantograph(roofY, { insulH = 0.30, fold = 0.28, wireY = 5.55, armMat = M.steel, headMat = M.steel, hornMat = M.steel, insulMat = M.insul, insulR = 0.075, stripMat = M.carbon } = {}) {
  const g = new THREE.Group(); g.position.y = roofY;
  const b = new Batch();
  for (const x of [-0.6, 0.6]) for (const z of [-0.45, 0.45]) b.add(insulatorGeo(insulH, 4, insulR * 0.47, insulR), insulMat, x, 0, z);
  const by = insulH + 0.04;
  for (const z of [-0.45, 0.45]) b.add(box(1.5, 0.07, 0.08), armMat, 0, by, z);
  for (const x of [-0.6, 0.6]) b.add(box(0.08, 0.07, 1.0), armMat, x, by, 0);
  b.add(box(0.36, 0.14, 0.3), M.grey, 0.15, by + 0.09, 0);
  b.add(cyl(0.06, 0.5, 12), M.steel, 0.42, by + 0.09, 0, 0, 0, PI / 2);
  for (const z of [-0.2, 0.2]) b.add(box(0.16, 0.18, 0.06), armMat, -0.8, by + 0.08, z);
  b.build(g);
  const mk = (r, m) => { const mesh = new THREE.Mesh(cyl(r, 1, 8), m); mesh.castShadow = true; g.add(mesh); return mesh; };
  const lower = mk(0.05, armMat), lower2 = mk(0.018, armMat), up1 = mk(0.03, armMat), up2 = mk(0.03, armMat), guide = mk(0.012, armMat);
  const knee = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 6), M.grey); g.add(knee);
  const head = new THREE.Group(); g.add(head);
  const hb = new Batch();
  hb.add(box(0.08, 0.06, 1.0), headMat);
  for (const x of [-0.12, 0.12]) {
    hb.add(box(0.06, 0.035, 1.25), headMat, x, 0.07, 0);
    hb.add(box(0.045, 0.03, 1.2), stripMat, x, 0.10, 0);
    for (const z of [-0.45, 0.45]) hb.add(springGeo(0.025, 0.06, 4, 0.006), M.spring, x, 0.035, z);
    for (const s of [-1, 1]) hb.add(tubeAlong([new V3(x, 0.09, s * 0.62), new V3(x, 0.1, s * 0.78), new V3(x, 0.03, s * 0.9), new V3(x, -0.08, s * 0.95)], hornMat === M.steel ? 0.014 : 0.02, 10, 6), hornMat);
  }
  hb.build(head);
  const B = new V2(-0.8, by + 0.11), L1 = 1.5, L2 = 1.45;
  const hRaised = wireY - roofY - 0.13;
  const place = (mesh, a, c) => { const d = new V3().subVectors(c, a); const len = d.length(); mesh.position.copy(a).add(c).multiplyScalar(0.5); mesh.scale.set(1, len, 1); mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize()); };
  const api = { group: g, h: 0, target: 0 };
  api.set = (h) => {
    api.h = h;
    const H = new V2(-0.75, lerp(by + fold, hRaised, h));
    const D = H.clone().sub(B), d = D.length();
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hk = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const dir = D.clone().divideScalar(d), P2 = B.clone().addScaledVector(dir, a), perp = new V2(-dir.y, dir.x);
    const k1 = P2.clone().addScaledVector(perp, hk), k2 = P2.clone().addScaledVector(perp, -hk);
    const K = k1.x > k2.x ? k1 : k2;
    const b3 = new V3(B.x, B.y, 0), k3 = new V3(K.x, K.y, 0);
    place(lower, b3, k3);
    place(lower2, new V3(B.x + 0.12, B.y - 0.04, 0.12), new V3(K.x - 0.1, K.y - 0.05, 0.12));
    place(up1, k3, new V3(H.x, H.y, 0.3)); place(up2, k3, new V3(H.x, H.y, -0.3));
    place(guide, new V3(B.x + 0.05, B.y + 0.08, -0.08), new V3(lerp(K.x, H.x, 0.9), lerp(K.y, H.y, 0.9) - 0.04, -0.05));
    knee.position.copy(k3); head.position.set(H.x, H.y, 0);
  };
  api.update = (dt) => { if (Math.abs(api.h - api.target) > 1e-3) api.set(api.h + Math.sign(api.target - api.h) * Math.min(Math.abs(api.target - api.h), dt * 0.6)); };
  api.set(0);
  return api;
}

/* ---------- buffers, CBC coupler, hoses (added to a batch, local front at +x = xFace) ---------- */
export function addBuffers(b, xFace, { y = 1.105, white = true } = {}) {
  for (const s of [-1, 1]) {
    const z = s * 0.978;
    b.add(box(0.04, 0.42, 0.42), M.dark, xFace + 0.02, y, z);
    b.add(cyl(0.17, 0.36, 20), M.grey, xFace + 0.2, y, z, 0, 0, PI / 2);
    b.add(cyl(0.12, 0.18, 16), M.chrome, xFace + 0.45, y, z, 0, 0, PI / 2);
    b.add(cyl(0.225, 0.05, 28), white ? M.white : M.dark, xFace + 0.56, y, z, 0, 0, PI / 2);
  }
}
export function addCBC(b, xFace, { y = 1.0, reach = 0.55 } = {}) {
  b.add(box(reach, 0.2, 0.24), M.dark, xFace + reach / 2, y, 0);
  b.add(box(0.28, 0.3, 0.38), M.dark, xFace + reach + 0.1, y, 0);
  b.add(cyl(0.09, 0.3, 14), M.dark, xFace + reach + 0.18, y, 0.1);
}
export function addHoses(b, xFace, y = 0.95) {
  for (const s of [-1, 1]) for (const hz of [0.28, 0.5]) {
    b.add(tubeAlong([new V3(xFace, y, s * hz), new V3(xFace + 0.14, y - 0.15, s * hz), new V3(xFace + 0.22, y - 0.35, s * (hz + 0.04)), new V3(xFace + 0.16, y - 0.45, s * (hz + 0.06))], 0.028, 12, 8), M.rubber);
    b.add(box(0.06, 0.08, 0.1), M.brass, xFace + 0.16, y - 0.47, s * (hz + 0.06));
    b.add(cyl(0.025, 0.1, 8), hz < 0.4 ? M.yellow : M.stripe, xFace + 0.03, y + 0.03, s * hz, 0, 0, PI / 2);
  }
}

/* ---------- locomotive details ---------- */
// Materials the detailed locomotives share, made once: fine wire mesh and louvres (drawn, not modelled), worn buffer faces, paint shades.
let OWN = null;
export function locoMats() {
  if (OWN) return OWN;
  const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const rep = (t, u, v) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(u, v); t.anisotropy = 4; return t; };
  const mesh = canvasTex(64, 64, (g, w) => { g.fillStyle = '#23211f'; g.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) { g.fillStyle = '#6d6962'; g.fillRect(0, i * 16, w, 6); g.fillStyle = '#85817a'; g.fillRect(i * 16, 0, 5, w); } });
  const slats = canvasTex(32, 128, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = g.createLinearGradient(0, i * 16, 0, i * 16 + 16); v.addColorStop(0, '#8b8f92'); v.addColorStop(0.5, '#4c4f52'); v.addColorStop(1, '#17181a'); g.fillStyle = v; g.fillRect(0, i * 16, w, 16); } });
  const buffer = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#c9cbcc'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(110,104,96,.25)'; for (let i = 0; i < 60; i++) { const a = i * 2.4, r = 30 + (i * 37) % 95; g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, 2 + (i * 7) % 6, 0, 7); g.fill(); }
    const patch = (c, rx, ry, ox, oy, ph) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 180; i++) { const a = (i / 180) * PI * 2, k = 1 + 0.06 * Math.sin(a * 3 + ph) + 0.05 * Math.sin(a * 7 + ph * 2) + 0.035 * Math.sin(a * 13 + ph * 3) + 0.03 * Math.sin(a * 29) + 0.02 * Math.sin(a * 47 + ph), x = w / 2 + ox + Math.cos(a) * rx * k, y = w / 2 + oy + Math.sin(a) * ry * k; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.fill(); };
    patch('#5b4a40', 86, 45, 0, 0, 1); patch('#2b2c2f', 80, 39, -2, 1, 2.2); patch('#6a4a3a', 20, 9, 34, -14, 0.6); patch('#55524f', 26, 10, -20, 6, 3.1);
  });
  OWN = {
    mesh: std({ map: rep(mesh, 1, 1), roughness: 0.7, metalness: 0.35 }), slats: std({ map: rep(slats, 1, 1), roughness: 0.6, metalness: 0.3 }), buffer: std({ map: buffer, roughness: 0.55, metalness: 0.35 }),
    brow: std({ color: 0x9aa1ab, roughness: 0.42, metalness: 0.3 }), deck: std({ color: 0xc9cccd, roughness: 0.6, metalness: 0.12 }), alloy: std({ color: 0xa4a7a8, roughness: 0.5, metalness: 0.4 }), navy: std({ color: 0x333946, roughness: 0.5, metalness: 0.2 }),
    red: std({ color: 0xd61f22, roughness: 0.4 }), redLens: std({ color: 0x9c1418, roughness: 0.12, metalness: 0.1 }), clear: std({ color: 0xb9c0c4, roughness: 0.12, metalness: 0.55 }), orange: std({ color: 0xb5562a, roughness: 0.8 }), porcelain: std({ color: 0x412721, roughness: 0.22 }),
  };
  return OWN;
}
// flat sheet with a drawn pattern repeated every `tile` metres; w along x, h along y, facing +z
export const sheet = (w, h, tu, tv = tu) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tu, uv.getY(i) * h / tv); return g; };

// Depth for painted running gear (materials with vertex colours): parts high under the body and far in lie in shadow, low ones carry brown brake dust.
export function soil(root, mats, dust, end = 8.6) {
  root.updateMatrixWorld(true); const p = new V3(), low = new THREE.Color(...dust);
  root.traverse((o) => {
    if (!o.isMesh || !mats.includes(o.material) || !o.geometry.attributes.color) return; const g = o.geometry, a = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); const under = Math.abs(p.x) < end && p.y < 1.29, ny = n.getY(i);
      let k = 1; if (under) { k = 1 - 0.3 * smooth(0.95, 1.24, p.y); k *= lerp(0.5, 1, smooth(0.75, 1.24, Math.abs(p.z))); if (ny < -0.5) k *= 0.55; else if (ny > 0.5) k *= 1.08; }
      const d = clamp(0.75 * (1 - smooth(0.25, 0.95, p.y)) + 0.12 * Math.sin(p.x * 5.1 + p.z * 3.7) * Math.sin(p.x * 11.3), 0, 0.8); c.setXYZ(i, k * lerp(1, low.r, d), k * lerp(1, low.g, d), k * lerp(1, low.b, d));
    } c.needsUpdate = true;
  });
}
