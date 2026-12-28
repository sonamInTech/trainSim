// WAG-9 / WAG-9H (CLW / ABB, Co-Co, 25 kV AC heavy freight locomotive).
// Dimensions: LOB 20,562 mm, width 3,152 mm, bogie wheelbase 1,850 + 1,850 mm, wheel 1,092 mm, 123-135 t.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, textDecal, decal, sideDecal, insulatorGeo, tubeAlong, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieCoCo, makePantograph, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals, lowRoof, settle } from './vehicle.js';

const L = { L2: 9.3, W2: 1.576, y0: 1.30, yTop: 4.02, r: 0.34 };
const slope = 0.30, yRake = 3.0;

export const WAG9_LIVERIES = {
  bza: { name: 'Vijayawada (BZA) Green & Yellow', number: '31214', shed: 'BZA', zone: 'SCR', base: '#1e5b36', stripe: '#f2c11d', low: '#34383d', beam: '#c82424' },
  ajj: { name: 'Arakkonam (AJJ) WAG-9H', number: '31688', shed: 'AJJ', zone: 'SR', base: '#1a4f38', stripe: '#f59c1a', low: '#2f343a', beam: '#c82424' },
  kyn: { name: 'Kalyan (KYN) WAG-9HC Heavy', number: '41105', shed: 'KYN', zone: 'CR', base: '#21533b', stripe: '#f4ce24', low: '#2a3038', beam: '#d62b2b' },
};

export function buildWAG9(liveryId = 'bza') {
  const lv = WAG9_LIVERIES[liveryId] || WAG9_LIVERIES.bza;
  const rake = (y) => (y > yRake ? (y - yRake) * slope : 0);
  const { geos, fx } = locoShell({ ...L, rake });
  const bodyMat = liveryMaterial(L.y0, L.yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [
      [1.30, 1.68, lv.low],
      [1.68, 1.71, '#1d1f23'],
      [2.10, 2.52, lv.stripe],
      [2.08, 2.10, '#1a201c'],
      [2.52, 2.54, '#1a201c'],
    ]);
  });
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  for (const geo of geos) { const m = new THREE.Mesh(geo, bodyMat); m.castShadow = m.receiveShadow = true; body.add(m); }
  body.add(cabEnd(1, fx, lv), cabEnd(-1, fx, lv));

  const b = new Batch();
  b.add(box(17.9, 0.16, 3.0), M.grey, 0, 1.27, 0);
  for (const s of [-1, 1]) {
    b.add(box(18.0, 0.05, 0.03), M.dark, 0, 1.31, s * (L.W2 + 0.012));
    b.add(cyl(0.018, 17.4, 8), M.yellow, 0, 3.66, s * (L.W2 + 0.012), 0, 0, PI / 2);
    for (const x of [3.6, -6.1]) {
      b.add(panel(0.5, 0.6, 0.06), M.rubber, x, 3.13, s * (L.W2 + 0.003), 0, s > 0 ? 0 : PI);
      b.add(panel(0.44, 0.54, 0.05), M.glass, x, 3.13, s * (L.W2 + 0.006), 0, s > 0 ? 0 : PI);
    }
    // side traction blower grilles
    for (const x of [-0.6, -2.3, -4.0]) {
      b.add(box(1.4, 0.82, 0.03), M.grey, x, 3.15, s * (L.W2 + 0.012));
      for (let i = 0; i < 11; i++) b.add(box(1.3, 0.05, 0.05), M.dark, x, 2.8 + i * 0.07, s * (L.W2 + 0.035), s * 0.7);
    }
    for (const x of [-7.3, 6.9]) b.add(box(0.012, 1.0, 0.01), M.dark, x, 2.0, s * (L.W2 + 0.004));
    b.add(cyl(0.025, 17.2, 8), M.black, 0, 1.14, s * 1.38, 0, 0, PI / 2);
    b.add(box(5.6, 0.1, 0.18), M.dark, 0, 1.12, s * 1.2);
  }
  // underframe air tanks and heavy transformer/converter boxes
  for (const z of [-0.55, 0.55]) {
    b.add(cyl(0.24, 2.5, 20), M.grey, 0, 0.74, z, 0, 0, PI / 2);
    for (const e of [-1, 1]) b.add(new THREE.SphereGeometry(0.24, 16, 8, 0, PI * 2, 0, PI / 2), M.grey, e * 1.25, 0.74, z, 0, 0, -e * PI / 2);
  }
  for (const s of [-1, 1]) {
    b.add(box(2.5, 0.44, 0.42), M.dark, 0, 0.92, s * 1.22);
    for (let i = 0; i < 6; i++) b.add(box(0.03, 0.38, 0.44), M.grey, -1.0 + i * 0.4, 0.92, s * 1.22);
  }
  // roof: dynamic brake resistors, hatches, 25 kV busbar, VCB, surge arrester
  for (const x of [-6.6, 6.6, -1.9, 1.9]) {
    const w = Math.abs(x) > 5 ? 1.7 : 1.4;
    b.add(box(w, 0.06, 2.2), M.roofGrey, x, L.yTop + 0.025, 0);
    for (let i = 0; i < 6; i++) b.add(box(0.04, 0.03, 2.0), M.dark, x - w / 2 + 0.15 + i * (w - 0.3) / 5, L.yTop + 0.06, 0);
  }
  for (const x of [-3.0, 3.0]) b.add(insulatorGeo(0.36, 4, 0.032, 0.07), M.insul, x, L.yTop + 0.045, 0.35);
  b.add(cyl(0.03, 7.4, 10), M.copper, 0, L.yTop + 0.43, 0.35, 0, 0, PI / 2);
  for (const e of [-1, 1]) b.add(tubeAlong([new V3(e * 3.7, L.yTop + 0.43, 0.35), new V3(e * 3.95, L.yTop + 0.42, 0.2), new V3(e * 4.1, L.yTop + 0.40, 0.0)], 0.025, 10, 6), M.copper);
  b.add(box(0.9, 0.12, 0.6), M.grey, 0.2, L.yTop + 0.1, -0.35);
  for (const x of [-0.05, 0.45]) { b.add(insulatorGeo(0.4, 5, 0.04, 0.08), M.insul, x, L.yTop + 0.16, -0.35); b.add(cyl(0.07, 0.18, 14), M.steel, x, L.yTop + 0.65, -0.35); }
  b.add(cyl(0.025, 0.5, 8), M.copper, 0.2, L.yTop + 0.72, -0.35, 0, 0, PI / 2);
  b.add(insulatorGeo(0.42, 6, 0.04, 0.075), M.insulGrey, -1.4, L.yTop + 0.05, -0.55);
  b.build(body);

  // decals
  sideDecal(body, textDecal('WAG-9', `800 120px ${FONT.bar}`, '#f5c518', 0.32), 5.6, 2.31, L.W2);
  sideDecal(body, textDecal(lv.number, `700 110px ${FONT.bar}`, '#1a1d20', 0.26), 1.65, 2.31, L.W2);
  sideDecal(body, textDecal('भारतीय रेल', `800 110px ${FONT.dev}`, '#f3f4f2', 0.32), 1.65, 2.92, L.W2);
  sideDecal(body, textDecal(lv.shed, `700 90px ${FONT.bar}`, '#f2f2ef', 0.20), 5.2, 1.50, L.W2);
  sideDecal(body, textDecal(lv.zone, `700 80px ${FONT.bar}`, '#f5c518', 0.16), -6.1, 2.75, L.W2);
  sideDecal(body, textDecal('CLW', `700 60px ${FONT.bar}`, '#e5c158', 0.08), -7.6, 1.5, L.W2);

  const low = lowRoof(L.y0, L.yTop), pan = { insulH: 0.17, fold: 0.2 }, pF = makePantograph(low(L.yTop), pan); pF.group.position.x = 4.3; pF.group.rotation.y = PI;
  const pR = makePantograph(low(L.yTop), pan); pR.group.position.x = -4.3; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  const bogies = [{ ...bogieCoCo({ lifeguard: 1 }), x: 6 }, { ...bogieCoCo({ lifeguard: -1 }), x: -6 }];
  const v = makeVehicle({ group, body, bogies, length: 20.562, mass: 123, kind: 'loco', pantos: [pF, pR], name: 'WAG-9', cab: { x: 9.55, y: 3.3 } });
  v.decals = collectDecals(body);
  return settle(v, low);
}

function cabEnd(sign, fx, lv) {
  const g = new THREE.Group(); if (sign < 0) g.rotation.y = PI;
  const b = new Batch(), W = L.W2;
  const beamMat = new THREE.MeshStandardMaterial({ color: lv.beam, roughness: 0.55, metalness: 0.2 }); beamMat.userData.own = true;
  const a = Math.atan(slope), yc = 3.37, h = 0.66 / Math.cos(a);
  for (const z of [-0.6, 0.6]) {
    const wg = new THREE.Group(); wg.position.set(fx(yc), yc, z); wg.rotation.z = a; g.add(wg);
    const wb = new Batch();
    wb.add(panel(1.06, h + 0.06, 0.1), M.rubber, 0.004, 0, 0, 0, PI / 2);
    wb.add(panel(1.0, h, 0.08), M.glass, 0.008, 0, 0, 0, PI / 2);
    wb.add(frameGeo(1.04, h + 0.04, 0.09, 0.045, 0.03), M.yellow, 0.06, 0, 0, 0, PI / 2);
    for (let i = 0; i < 15; i++) wb.add(box(0.014, h - 0.02, 0.012), M.black, 0.075, 0, -0.45 + i * 0.9 / 14);
    for (const y of [-0.2, 0.0, 0.2]) wb.add(box(0.016, 0.014, 0.98), M.black, 0.07, y * h / 0.69, 0);
    wb.rod(new V3(0.02, -h / 2 + 0.05, z > 0 ? -0.35 : 0.35), new V3(0.02, h / 2 - 0.12, z > 0 ? -0.1 : 0.1), 0.008, M.black, 6);
    wb.build(wg);
  }
  const xFace = fx(2.5);
  b.add(box(0.07, 0.24, 0.52), M.black, xFace + 0.03, 2.535, 0);
  for (const z of [-0.13, 0.13]) { b.add(cyl(0.095, 0.03, 24), M.chrome, xFace + 0.07, 2.535, z, 0, 0, PI / 2); b.add(cyl(0.075, 0.02, 24), sign > 0 ? M.lens : M.black, xFace + 0.085, 2.535, z, 0, 0, PI / 2); }
  for (const z of [-1.22, 1.22]) {
    b.add(box(0.06, 0.3, 0.2), M.dark, xFace + 0.02, 2.535, z);
    b.add(cyl(0.05, 0.02, 16), M.lens, xFace + 0.055, 2.60, z, 0, 0, PI / 2);
    b.add(cyl(0.05, 0.02, 16), sign > 0 ? M.black : M.lensRed, xFace + 0.055, 2.47, z, 0, 0, PI / 2);
  }
  for (const s of [-1, 1]) {
    b.rod(new V3(xFace + 0.06, 1.55, s * 1.0), new V3(xFace + 0.06, 2.2, s * 1.0), 0.015, M.yellow, 8);
    for (const y of [1.55, 2.2]) b.add(cyl(0.012, 0.06, 6), M.yellow, xFace + 0.03, y, s * 1.0, 0, 0, PI / 2);
  }
  // red buffer beam + yellow hazard strip
  b.add(box(0.72, 0.62, 3.0), beamMat, 9.26, 1.04, 0);
  b.add(box(0.74, 0.03, 3.02), M.steel, 9.27, 1.365, 0);
  b.add(box(0.04, 0.1, 3.0), M.yellow, 9.635, 1.30, 0);
  addBuffers(b, 9.62); addCBC(b, 9.62); addHoses(b, 9.64);
  for (const s of [-1, 1]) {
    b.add(cyl(0.06, 0.08, 14), M.dark, 9.66, 1.22, s * 0.55, 0, 0, PI / 2);
    for (const y of [0.55, 0.85]) b.add(box(0.5, 0.03, 0.22), M.steel, 8.06, y, s * 1.46);
    b.add(box(0.03, 0.75, 0.2), M.dark, 7.82, 0.86, s * 1.46); b.add(box(0.03, 0.75, 0.2), M.dark, 8.30, 0.86, s * 1.46);
  }
  const pv = new THREE.Shape(); pv.moveTo(9.58, 1.42); pv.lineTo(10.02, 0); pv.lineTo(9.58, -1.42); pv.lineTo(9.52, -1.42); pv.lineTo(9.95, 0); pv.lineTo(9.52, 1.42); pv.closePath();
  b.add(new THREE.ExtrudeGeometry(pv, { depth: 0.56, bevelEnabled: false }), beamMat, 0, 0.13, 0, -PI / 2);
  for (const z of [-0.9, -0.45, 0, 0.45, 0.9]) b.add(box(0.36, 0.5, 0.04), M.yellow, 9.72 + (1.42 - Math.abs(z)) * 0.12, 0.42, z);
  b.add(box(0.5, 0.06, 2.8), M.dark, 9.6, 0.7, 0);
  b.add(box(0.5, 0.1, 0.9), M.roofGrey, 8.42, L.yTop + 0.04, 0);
  b.add(cyl(0.1, 0.16, 18), M.dark, 8.62, L.yTop + 0.18, 0, 0, 0, PI / 2);
  b.add(cyl(0.08, 0.02, 18), sign > 0 ? M.lens : M.black, 8.71, L.yTop + 0.18, 0, 0, 0, PI / 2);
  for (const z of [-0.32, 0.32]) b.add(new THREE.LatheGeometry([new THREE.Vector2(0.02, 0), new THREE.Vector2(0.03, 0.2), new THREE.Vector2(0.05, 0.3), new THREE.Vector2(0.085, 0.36), new THREE.Vector2(0.08, 0.36)], 14), M.chrome, 8.3, L.yTop + 0.16, z, 0, 0, -PI / 2);
  for (const s of [-1, 1]) {
    const z = s * W, ry = s > 0 ? 0 : PI;
    b.add(panel(0.48, 0.66, 0.06), M.rubber, 8.65, 3.27, z + s * 0.003, 0, ry);
    b.add(panel(0.42, 0.60, 0.05), M.glass, 8.65, 3.27, z + s * 0.006, 0, ry);
    const dx0 = 7.72, dx1 = 8.40, dy0 = 1.48, dy1 = 3.62;
    b.add(box(0.014, dy1 - dy0, 0.01), M.dark, dx0, (dy0 + dy1) / 2, z + s * 0.004);
    b.add(box(0.014, dy1 - dy0, 0.01), M.dark, dx1, (dy0 + dy1) / 2, z + s * 0.004);
    b.add(box(dx1 - dx0, 0.014, 0.01), M.dark, (dx0 + dx1) / 2, dy1, z + s * 0.004);
    b.add(panel(0.44, 0.56, 0.05), M.rubber, 8.06, 3.22, z + s * 0.003, 0, ry);
    b.add(panel(0.38, 0.50, 0.04), M.glass, 8.06, 3.22, z + s * 0.006, 0, ry);
    b.add(box(0.03, 0.14, 0.03), M.steel, 8.32, 2.3, z + s * 0.02);
    for (const x of [7.62, 8.50]) { b.rod(new V3(x, 1.62, z + s * 0.07), new V3(x, 3.1, z + s * 0.07), 0.016, M.yellow, 8); for (const y of [1.62, 3.1]) b.add(cyl(0.012, 0.07, 6), M.yellow, x, y, z + s * 0.035, PI / 2); }
    b.rod(new V3(8.9, 3.3, z), new V3(9.05, 3.3, z + s * 0.18), 0.012, M.dark, 6);
    b.add(box(0.03, 0.2, 0.14), M.black, 9.05, 3.3, z + s * 0.2);
  }
  b.build(g);
  const ff = (mesh, y, z, xo = 0.006) => { mesh.position.set(fx(y) + xo, y, z); mesh.rotation.y = PI / 2; g.add(mesh); };
  ff(textDecal('WAG-9', `700 90px ${FONT.bar}`, '#f5c518', 0.17), 2.31, 0.96);
  ff(textDecal(lv.shed, `700 90px ${FONT.bar}`, '#f5c518', 0.17), 2.31, 0.0);
  ff(textDecal(lv.number, `700 90px ${FONT.bar}`, '#f5c518', 0.17), 2.31, -0.96);
  ff(textDecal(lv.zone, `700 90px ${FONT.bar}`, '#f3f4f2', 0.15), 2.80, 0.55);
  ff(decal(300, 200, flagDraw, 0.2), 2.535, 0.56, 0.008);
  sideDecal(g, textDecal(lv.number, `700 80px ${FONT.bar}`, '#f3f4f2', 0.13), 8.65, 2.86, W);
  sideDecal(g, textDecal('WAG-9', `700 70px ${FONT.bar}`, '#f5c518', 0.09), 8.65, 2.74, W);
  sideDecal(g, textDecal('CAB-' + (sign > 0 ? '1' : '2'), `700 60px ${FONT.bar}`, '#f0f0ee', 0.08), 8.06, 1.58, W);
  return g;
}
