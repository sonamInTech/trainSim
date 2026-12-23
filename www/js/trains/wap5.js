// WAP-5 (ABB / CLW "Lok 2000" family, Bo-Bo, 160 km/h High-Speed Electric Locomotive).
// Modelled from the supplied 30012 NAVJAGRAN and 30033 WAP-5 reference renders.
// Dimensions: LOB 18,162 mm, over headstocks 16,880 mm, width 3,152 mm, Bo-Bo 2,800 mm.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, shapeFrom, textDecal, decal, sideDecal, insulatorGeo, tubeAlong, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieBoBo, makePantograph, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

const L = { L2: 8.56, W2: 1.576, y0: 1.32, yTop: 4.08, r: 0.34, rc: 0.34, rf: 0.08, nS: 24, nL: 14 };
const slopeNose = 0.52, aNose = Math.atan(slopeNose);
const rake = (y) => {
  if (y <= 1.66) return 0;
  if (y <= 2.12) {
    const t = (y - 1.66) / 0.46;
    return 0.5 * slopeNose * t * t * 0.46;
  }
  if (y <= 3.72) return 0.5 * slopeNose * 0.46 + (y - 2.12) * slopeNose;
  return 0.5 * slopeNose * 0.46 + (3.72 - 2.12) * slopeNose + (y - 3.72) * 1.48;
};

export const WAP5_LIVERIES = {
  gzb: {
    name: 'Ghaziabad (GZB) "30012 NAVJAGRAN"',
    number: '30012', shed: 'GZB', zone: 'NR', brand: 'INDIAN RAILWAYS', brandFont: 'en',
    named: 'NAVJAGRAN', namedFont: 'en', base: '#f2f3f0', red: '#cc242b', p5: false, pantoMat: 'red',
    note: 'Matches the supplied 30012 NAVJAGRAN WAP-5 reference image.',
  },
  std: {
    name: 'Ghaziabad (GZB) "30033 भारतीय रेल"',
    number: '30033', shed: 'GZB', zone: 'NR', brand: 'भारतीय रेल', brandFont: 'dev',
    named: '', base: '#f0efe9', red: '#c82b2e', p5: false, pantoMat: 'yellow',
    note: 'Matches the supplied 30033 WAP-5 side and 3/4 reference renders.',
  },
  gzbp5: {
    name: 'Ghaziabad (GZB) "P-5 Navjagaran"',
    number: '30012', shed: 'GZB', zone: 'NR', brand: 'भारतीय रेल', brandFont: 'dev',
    named: 'नवजागरण', namedFont: 'dev', base: '#f3f3f0', red: '#cc242b', p5: true, pantoMat: 'red',
    note: 'Classic GZB "P-5" graphic variant.',
  },
};

export function buildWAP5(liveryId = 'gzb') {
  const lv = WAP5_LIVERIES[liveryId] || WAP5_LIVERIES.gzb;
  const rows = [];
  for (let i = 0; i <= 16; i++) {
    const y = 1.32 + (3.72 - 1.32) * (i / 16);
    const hw = y > 2.75 ? L.W2 - ((y - 2.75) / 0.97) * 0.04 : L.W2;
    rows.push([y, hw]);
  }
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, y = 3.72 + t * (L.yTop - 3.72), hw = (L.W2 - 0.04) - t * 0.34;
    rows.push([y, hw]);
  }
  const { geos, fx } = locoShell({ ...L, rake, rows });

  const bodyMat = liveryMaterial(L.y0, L.yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [
      [1.32, 1.66, '#363a40'],
      [1.66, 1.68, '#23262a'],
      [1.90, 2.18, lv.red],
      [2.18, 2.29, lv.base],
      [2.29, 2.52, lv.red],
      [3.70, 3.725, '#4c5158'],
      [3.725, L.yTop, '#848a92'],
    ]);
    g.fillStyle = 'rgba(20, 24, 28, 0.14)';
    for (const xf of [0.18, 0.30, 0.44, 0.56, 0.70, 0.82]) g.fillRect(xf * w, Y(3.66), 2, Y(1.68) - Y(3.66));
    g.fillStyle = 'rgba(255, 255, 255, 0.25)';
    g.fillRect(0, Y(3.68), w, 3);
  });

  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  for (const geo of geos) {
    const m = new THREE.Mesh(geo, bodyMat);
    m.castShadow = m.receiveShadow = true;
    body.add(m);
  }

  for (const sign of [1, -1]) body.add(cab(sign, fx, lv));

  const b = new Batch();
  b.add(box(16.4, 0.18, 3.0), M.dark, 0, 1.25, 0);

  for (const s of [-1, 1]) {
    const z = s * L.W2;
    b.add(box(15.8, 0.045, 0.03), M.dark, 0, 1.32, z + s * 0.012);
    b.add(box(14.8, 0.03, 0.04), M.midGrey, 0, 3.68, z + s * 0.014);

    // Tall narrow mid-body louver / vent window (cleanly left of center typography, as in 30012 & 30033)
    b.add(box(0.56, 0.94, 0.04), M.dark, 2.65, 3.16, z + s * 0.008);
    b.add(box(0.46, 0.84, 0.035), M.black, 2.65, 3.16, z + s * 0.016);
    for (let k = 0; k < 10; k++) b.add(box(0.42, 0.03, 0.03), M.grey, 2.65, 2.79 + k * 0.08, z + s * 0.025, s * 0.55);

    // Large 4-quadrant square machine-room intake grille near Cab 2 (as in eb85207f.jpg & c6628b76.jpg)
    b.add(box(1.42, 0.88, 0.045), M.dark, -4.45, 3.18, z + s * 0.010);
    b.add(box(1.32, 0.78, 0.04), M.black, -4.45, 3.18, z + s * 0.018);
    for (let k = 0; k < 10; k++) b.add(box(1.28, 0.032, 0.03), M.grey, -4.45, 2.83 + k * 0.076, z + s * 0.028, s * 0.55);
    b.add(box(0.04, 0.80, 0.03), M.midGrey, -4.45, 3.18, z + s * 0.034);
    b.add(box(1.34, 0.04, 0.03), M.midGrey, -4.45, 3.18, z + s * 0.034);

    // Side air conduit & underframe radiator skirts
    b.add(cyl(0.024, 15.2, 8), M.black, 0, 1.14, s * 1.38, 0, 0, PI / 2);
    b.add(box(2.4, 0.46, 0.38), M.dark, 0, 0.90, s * 1.24);
    for (let i = 0; i < 7; i++) b.add(box(0.03, 0.40, 0.40), M.grey, -1.05 + i * 0.35, 0.90, s * 1.24);
    b.add(box(1.25, 0.44, 0.34), M.grey, -2.05, 0.88, s * 1.18);
    b.add(box(1.25, 0.44, 0.34), M.grey, 2.05, 0.88, s * 1.18);
  }

  // Central main transformer tank & twin main air reservoir cylinders between Bo-Bo bogies
  b.add(box(2.3, 0.58, 2.15), M.dark, 0, 0.86, 0);
  for (const zR of [-0.52, 0.52]) {
    b.add(cyl(0.22, 2.5, 18), M.grey, 0, 0.72, zR, 0, 0, PI / 2);
    for (const e of [-1, 1]) b.add(new THREE.SphereGeometry(0.22, 14, 8, 0, PI * 2, 0, PI / 2), M.grey, e * 1.25, 0.72, zR, 0, 0, -e * PI / 2);
  }

  // Roof equipment: central dynamic-brake / cooling shroud, dual busbars, VCB, porcelain insulators
  b.add(box(5.0, 0.14, 1.82), M.roofGrey, 0, L.yTop + 0.05, 0);
  b.add(box(1.45, 0.16, 1.45), M.dark, -1.1, L.yTop + 0.14, 0);
  for (let i = -3; i <= 3; i++) b.add(box(0.03, 0.03, 1.38), M.midGrey, -1.1 + i * 0.2, L.yTop + 0.23, 0);

  for (const zBus of [-0.46, 0.46]) {
    for (const x of [-2.4, -0.8, 0.8, 2.4]) b.add(insulatorGeo(0.34, 4, 0.032, 0.068), M.insul, x, L.yTop + 0.11, zBus);
    b.add(cyl(0.026, 6.4, 10), M.copper, 0, L.yTop + 0.47, zBus, 0, 0, PI / 2);
  }
  for (const e of [-1, 1]) {
    b.add(tubeAlong([new V3(e * 3.1, L.yTop + 0.47, 0.46), new V3(e * 3.45, L.yTop + 0.44, 0.22), new V3(e * 3.7, L.yTop + 0.36, 0)], 0.022, 10, 6), M.copper);
  }
  b.add(box(0.85, 0.14, 0.55), M.grey, 0.9, L.yTop + 0.18, 0.35);
  for (const x of [0.68, 1.12]) {
    b.add(insulatorGeo(0.38, 5, 0.038, 0.075), M.insul, x, L.yTop + 0.25, 0.35);
    b.add(cyl(0.068, 0.16, 12), M.steel, x, L.yTop + 0.72, 0.35);
  }
  b.add(cyl(0.024, 0.44, 8), M.copper, 0.9, L.yTop + 0.78, 0.35, 0, 0, PI / 2);
  b.add(insulatorGeo(0.42, 6, 0.038, 0.074), M.insulGrey, -2.0, L.yTop + 0.10, -0.5);

  b.build(body);

  // Side typography cleanly placed in unobstructed bays
  if (lv.p5) {
    const p5 = decal(1500, 700, (c, w, h) => {
      c.fillStyle = '#33363b'; c.font = `700 760px ${FONT.bar}`; c.textAlign = 'center';
      c.fillText('P-5', w / 2, h * 0.9);
    }, 1.25);
    sideDecal(body, p5, 0.1, 2.25, L.W2);
    sideDecal(body, textDecal(lv.named, `800 100px ${FONT.dev}`, '#c8202a', 0.24), -2.4, 1.85, L.W2);
  } else {
    sideDecal(body, textDecal(lv.number, `800 90px ${FONT.bar}`, '#22252a', 0.16), -0.6, 2.235, L.W2);
    if (lv.named) sideDecal(body, textDecal(lv.named, `800 94px ${FONT.bar}`, '#f5f6f4', 0.20), -0.6, 2.02, L.W2);
  }
  if (lv.brandFont === 'en') {
    sideDecal(body, textDecal(lv.brand, `800 118px ${FONT.bar}`, '#22252a', 0.40), -0.6, 3.04, L.W2);
  } else {
    sideDecal(body, textDecal(lv.brand, `800 116px ${FONT.dev}`, '#2c2f34', 0.36), -0.6, 3.02, L.W2);
  }
  sideDecal(body, textDecal('GZB WAP5', `700 60px ${FONT.bar}`, '#e8eae6', 0.11), -0.6, 1.50, L.W2);
  sideDecal(body, textDecal('WAP-5  ' + lv.number, `700 68px ${FONT.bar}`, '#2c2f34', 0.11), -4.45, 2.66, L.W2);

  // Dual Single-Arm Pantographs (red-arm on 30012, yellow-gold on 30033)
  const armMat = lv.pantoMat === 'yellow' ? M.yellow : M.stripe;
  const pF = makePantograph(L.yTop, { armMat }); pF.group.position.x = 3.85; pF.group.rotation.y = PI;
  const pR = makePantograph(L.yTop, { armMat }); pR.group.position.x = -3.85; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  const bogies = [{ ...bogieBoBo({ lifeguard: 1 }), x: 5.1 }, { ...bogieBoBo({ lifeguard: -1 }), x: -5.1 }];
  const v = makeVehicle({ group, body, bogies, length: 18.162, mass: 78, kind: 'loco', pantos: [pF, pR], name: 'WAP-5', cab: { x: 8.10, y: 3.20 } });
  v.decals = collectDecals(body);
  return v;
}

function cab(sign, fx, lv) {
  const g = new THREE.Group();
  if (sign < 0) g.rotation.y = PI;
  const b = new Batch(), W = L.W2;
  const yc = 3.20, h = 0.84 / Math.cos(aNose);

  // Twin huge raked windshields with protective wire-mesh rock guards & wipers (matching c6628b76 & e381299a)
  for (const z of [-0.60, 0.60]) {
    const wg = new THREE.Group();
    wg.position.set(fx(yc) + 0.012, yc, z);
    wg.rotation.z = aNose;
    g.add(wg);
    const wb = new Batch();
    wb.add(panel(1.08, h + 0.08, 0.12), M.rubber, 0.006, 0, 0, 0, PI / 2);
    wb.add(panel(0.98, h, 0.10), M.glass, 0.012, 0, 0, 0, PI / 2);
    wb.add(frameGeo(1.06, h + 0.06, 0.11, 0.042, 0.032), M.dark, 0.055, 0, 0, 0, PI / 2);
    for (let i = 0; i < 12; i++) wb.add(box(0.008, h - 0.02, 0.008), M.black, 0.072, 0, -0.44 + i * 0.88 / 11);
    for (const y of [-0.22, 0.0, 0.22]) wb.add(box(0.010, 0.008, 0.96), M.black, 0.068, y * h / 0.84, 0);
    const ws = z > 0 ? -1 : 1;
    wb.rod(new V3(0.028, -h / 2 + 0.06, ws * 0.10), new V3(0.028, h / 2 - 0.14, ws * 0.26), 0.009, M.black, 6);
    wb.rod(new V3(0.028, -h / 2 + 0.06, ws * 0.10), new V3(0.028, h / 2 - 0.18, -ws * 0.10), 0.008, M.black, 6);
    wb.build(wg);
  }

  // Centered twin-beam headlight unit seated flush on sloped nose (y = 2.24 in middle white gap) + marker lights
  const hg = new THREE.Group();
  hg.position.set(fx(2.24) + 0.01, 2.24, 0);
  hg.rotation.z = aNose;
  g.add(hg);
  const hb = new Batch();
  hb.add(box(0.07, 0.24, 0.48), M.black, 0.025, 0, 0);
  hb.add(box(0.025, 0.26, 0.50), M.midGrey, 0.006, 0, 0);
  for (const dz of [-0.115, 0.115]) {
    hb.add(cyl(0.088, 0.03, 22), M.chrome, 0.06, 0, dz, 0, 0, PI / 2);
    hb.add(cyl(0.072, 0.02, 22), sign > 0 ? M.lens : M.black, 0.074, 0, dz, 0, 0, PI / 2);
  }
  hb.build(hg);

  // Outer dual marker / tail light housings at nose corners
  for (const z of [-1.02, 1.02]) {
    const mg = new THREE.Group();
    mg.position.set(fx(2.26) + 0.01, 2.26, z);
    mg.rotation.z = aNose;
    g.add(mg);
    const mb = new Batch();
    mb.add(box(0.06, 0.42, 0.20), M.dark, 0.022, 0, 0);
    mb.add(cyl(0.060, 0.022, 16), M.lens, 0.056, 0.095, 0, 0, 0, PI / 2);
    mb.add(cyl(0.058, 0.022, 16), sign > 0 ? M.black : M.lensRed, 0.056, -0.095, 0, 0, 0, PI / 2);
    mb.build(mg);
  }

  // Nose lower MU socket brackets (characteristic on 30012)
  for (const z of [-0.46, 0.46]) {
    b.add(box(0.10, 0.18, 0.14), M.dark, fx(1.78) + 0.03, 1.78, z);
    b.add(cyl(0.04, 0.04, 10), M.midGrey, fx(1.78) + 0.08, 1.76, z, 0, 0, PI / 2);
  }

  // Center roof brow hooded headlight pod & twin air horns
  b.add(box(0.40, 0.18, 0.36), M.dark, fx(4.06) + 0.12, 4.10, 0);
  b.add(cyl(0.082, 0.035, 18), M.chrome, fx(4.06) + 0.32, 4.10, 0, 0, 0, PI / 2);
  b.add(cyl(0.066, 0.02, 18), sign > 0 ? M.lens : M.black, fx(4.06) + 0.335, 4.10, 0, 0, 0, PI / 2);
  for (const z of [-0.34, 0.34]) {
    b.add(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.03, 0.22),
      new THREE.Vector2(0.055, 0.32), new THREE.Vector2(0.088, 0.38), new THREE.Vector2(0.080, 0.38),
    ], 14), M.dark, fx(4.06) - 0.18, 4.16, z, 0, 0, -PI / 2);
  }

  // Flush headstock, black gunmetal buffers, CBC coupler, hoses & curved gridded cowcatcher
  b.add(box(1.06, 0.60, 3.04), M.dark, 8.04, 1.02, 0);
  b.add(box(0.06, 0.56, 2.92), M.dark, 8.55, 1.02, 0);
  b.add(box(1.08, 0.03, 3.06), M.steel, 8.04, 1.32, 0);
  addBuffers(b, 8.56, { y: 1.06, white: false });
  addCBC(b, 8.56, { y: 0.96 });
  addHoses(b, 8.58, 0.92);

  // Gridded steel cattle-guard cowcatcher tucked flush under buffer beam (clear of Bo-Bo bogie at x = 5.1+1.4 = 6.5)
  b.add(box(0.50, 0.50, 2.82), M.dark, 8.22, 0.43, 0);
  b.add(box(0.05, 0.44, 2.70), M.black, 8.48, 0.43, 0);
  for (const z of [-1.18, -0.94, -0.70, -0.46, -0.22, 0, 0.22, 0.46, 0.70, 0.94, 1.18]) {
    b.add(box(0.035, 0.44, 0.03), M.grey, 8.505, 0.43, z);
  }
  for (const y of [0.24, 0.34, 0.44, 0.54, 0.64]) b.add(box(0.04, 0.028, 2.72), M.grey, 8.505, y, 0);
  b.add(box(0.08, 0.06, 2.86), M.dark, 8.49, 0.68, 0);

  // Hollow-framed dual-pane 28° raked cab quarter-window, tall door, grab rails & stepwell pocket
  const outerWin = shapeFrom([[-0.26, -0.30], [0.24, -0.30], [-0.06, 0.30], [-0.26, 0.30]]);
  outerWin.holes.push(shapeFrom([[-0.21, -0.25], [0.18, -0.25], [-0.10, 0.25], [-0.21, 0.25]]));
  const bezelGeo = new THREE.ExtrudeGeometry(outerWin, { depth: 0.028, bevelEnabled: false });
  const glassGeo = new THREE.ShapeGeometry(shapeFrom([[-0.22, -0.26], [0.19, -0.26], [-0.09, 0.26], [-0.22, 0.26]]));

  for (const s of [-1, 1]) {
    const z = s * W, ry = s > 0 ? 0 : PI;
    const zCabWin = s * 1.558;
    b.add(glassGeo, M.glass, 7.22, 3.22, zCabWin + s * 0.008);
    b.add(bezelGeo, M.midGrey, 7.22, 3.22, zCabWin + (s > 0 ? 0.0 : -0.028));
    b.add(box(0.030, 0.54, 0.022), M.midGrey, 7.18, 3.22, zCabWin + s * 0.016);

    const dx0 = 6.20, dx1 = 6.86, dy0 = 1.48, dy1 = 3.64;
    b.add(box(0.016, dy1 - dy0, 0.012), M.dark, dx0, (dy0 + dy1) / 2, z + s * 0.005);
    b.add(box(0.016, dy1 - dy0, 0.012), M.dark, dx1, (dy0 + dy1) / 2, z + s * 0.005);
    b.add(box(dx1 - dx0, 0.016, 0.012), M.dark, (dx0 + dx1) / 2, dy1, z + s * 0.005);
    b.add(panel(0.42, 0.54, 0.05), M.rubber, 6.53, 3.22, z + s * 0.004, 0, ry);
    b.add(panel(0.36, 0.48, 0.04), M.glass, 6.53, 3.22, z + s * 0.008, 0, ry);
    b.add(box(0.032, 0.16, 0.03), M.chrome, 6.78, 2.30, z + s * 0.02);
    // Door sill step pocket
    b.add(box(0.54, 0.13, 0.06), M.black, 6.53, 1.38, z - s * 0.01);
    b.add(box(0.52, 0.025, 0.08), M.steel, 6.53, 1.33, z + s * 0.01);

    for (const x of [6.10, 6.94]) {
      b.rod(new V3(x, 1.56, z + s * 0.07), new V3(x, 3.12, z + s * 0.07), 0.015, M.steel, 8);
      for (const y of [1.56, 3.12]) b.add(cyl(0.012, 0.07, 6), M.steel, x, y, z + s * 0.035, PI / 2);
    }
    b.rod(new V3(7.32, 3.24, zCabWin), new V3(7.46, 3.24, zCabWin + s * 0.17), 0.012, M.dark, 6);
    b.add(box(0.03, 0.20, 0.14), M.black, 7.46, 3.24, zCabWin + s * 0.19);
  }

  b.build(g);

  // Front nose typography matching 30012 (c6628b76) & 30033 (e381299a)
  const ff = (mesh, y, z, xo = 0.009, rotZ = aNose) => {
    mesh.position.set(fx(y) + xo, y, z);
    mesh.rotation.order = 'YXZ'; mesh.rotation.y = PI / 2; mesh.rotation.x = -rotZ;
    g.add(mesh);
  };
  ff(textDecal('WAP 5', `800 84px ${FONT.bar}`, '#f5f6f4', 0.15), 2.40, 0.62);
  ff(textDecal(lv.number, `800 84px ${FONT.bar}`, '#f5f6f4', 0.15), 2.40, -0.62);
  ff(decal(300, 200, flagDraw, 0.17), 2.04, 0.0);
  ff(textDecal(lv.zone, `700 76px ${FONT.bar}`, '#f0f2f0', 0.13), 1.50, 0.36, 0.008, 0);
  ff(textDecal(lv.shed, `700 76px ${FONT.bar}`, '#f0f2f0', 0.13), 1.50, -0.36, 0.008, 0);
  sideDecal(g, textDecal('CAB' + (sign > 0 ? '1' : '2'), `700 58px ${FONT.bar}`, '#f0f0ee', 0.075), 6.53, 1.54, W);

  return g;
}
