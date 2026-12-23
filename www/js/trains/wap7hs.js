// WAP-7HS (CLW / GZB, 160 km/h High-Speed 3-Phase AC Passenger Locomotive, Co-Co, 25 kV AC).
// Built from the supplied WAP-7HS orthographic / 3D reference sheets (30750 / 11577 / P7 30201).
// Dimensions: LOA 20,562 mm, width 3,160 mm, roof height 4,040 mm (panto locked ~4,625 mm), Co-Co 1,850 + 1,850 mm.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, shapeFrom, extrude, textDecal, decal, sideDecal, insulatorGeo, tubeAlong, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieCoCo, makePantograph, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

const L = { L2: 9.54, W2: 1.58, y0: 1.28, yTop: 4.08, r: 0.34, rc: 0.26, rf: 0.06, nS: 24, nL: 14 };
const slopeNose = 0.44, aNose = Math.atan(slopeNose), aLowNose = Math.atan(0.26);
const rake = (y) => {
  if (y <= 1.72) return 0;
  if (y <= 2.16) {
    const t = (y - 1.72) / 0.44;
    return 0.5 * slopeNose * t * t * 0.44;
  }
  if (y <= 3.74) return 0.5 * slopeNose * 0.44 + (y - 2.16) * slopeNose;
  return 0.5 * slopeNose * 0.44 + (3.74 - 2.16) * slopeNose + (y - 3.74) * 1.55;
};

export const WAP7HS_LIVERIES = {
  gzb: {
    name: 'Ghaziabad (GZB) "WAP-7HS 30750"',
    number: '30750', noseSub: '623', shed: 'GZB', zone: 'N.R.', shedHindi: 'गाज़ियाबाद',
    base: '#eceef0', stripe: '#d93326', low: '#363a40', sideBrand: 'INDIAN RAILWAYS', sideFont: 'en',
    crest: true, p7: false, yellowPanto: true, flagCenter: true,
    note: 'Matches the supplied WAP-7HS 30750 orthographic & 3D reference sheet.',
  },
  gzb11577: {
    name: 'Ghaziabad / Howrah "WAP-7HS 11577"',
    number: '11577', noseSub: '', shed: 'GZB', zone: 'N.R.', shedHindi: 'जसनी',
    base: '#e8eaec', stripe: '#d63628', low: '#34383e', sideBrand: 'भारतीय रेल', sideFont: 'dev',
    crest: false, p7: false, yellowPanto: true, flagCenter: true,
    note: 'Matches the supplied 11577 three-quarter reference render.',
  },
  gzbp7: {
    name: 'Ghaziabad "Navkiran P7 30201"',
    number: '30201', noseSub: '', shed: 'GZB', zone: 'NR', shedHindi: 'गाज़ियाबाद',
    base: '#f1f2f0', stripe: '#e04832', low: '#3f434a', sideBrand: 'भारतीय रेल', sideFont: 'dev',
    crest: false, p7: true, yellowPanto: false, flagCenter: false,
    note: 'Matches the supplied GZB 30201 P7 reference render.',
  },
};

function drawIRCrest(c, w, h) {
  const cx = w / 2, cy = h / 2, R = w * 0.43;
  c.fillStyle = '#c82020';
  c.beginPath(); c.arc(cx, cy, R, 0, PI * 2); c.fill();
  c.strokeStyle = '#f5f5f2'; c.lineWidth = w * 0.04;
  c.beginPath(); c.arc(cx, cy, R * 0.86, 0, PI * 2); c.stroke();
  c.strokeStyle = '#ffd24d'; c.lineWidth = w * 0.032;
  c.beginPath(); c.arc(cx, cy, R * 0.54, 0, PI * 2); c.stroke();
  c.fillStyle = '#ffd24d';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.16, cy + Math.sin(a) * R * 0.16);
    c.lineTo(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52);
    c.stroke();
  }
  c.fillStyle = '#ffffff';
  c.font = `800 ${Math.round(w * 0.13)}px ${FONT.bar}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('IR', cx, cy + 1);
}

export function buildWAP7HS(liveryId = 'gzb') {
  const lv = WAP7HS_LIVERIES[liveryId] || WAP7HS_LIVERIES.gzb;
  const rows = [];
  for (let i = 0; i <= 16; i++) {
    const y = 1.28 + (3.74 - 1.28) * (i / 16);
    const hw = y > 2.70 ? 1.58 - ((y - 2.70) / 1.04) * 0.04 : 1.58;
    rows.push([y, hw]);
  }
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, y = 3.74 + t * (L.yTop - 3.74), hw = 1.54 - t * 0.34;
    rows.push([y, hw]);
  }
  const { geos, fx } = locoShell({ ...L, rake, rows });

  const bodyMat = liveryMaterial(L.y0, L.yTop, (g, w, h, Y) => {
    const bandsList = [
      [1.28, 1.74, lv.low],
      [1.74, 1.76, '#23262a'],
      [2.36, 2.385, '#2b2e33'],
      [2.385, 2.66, lv.stripe],
      [2.66, 2.68, '#b5231b'],
      [3.72, 3.745, '#4c5158'],
      [3.745, L.yTop, '#848a92'],
    ];
    bands(g, w, Y, lv.base, bandsList);
    // crisp side panel seam lines & under-roof cantrail shadow line
    g.fillStyle = 'rgba(20, 24, 28, 0.16)';
    for (const xf of [0.16, 0.25, 0.37, 0.50, 0.63, 0.75, 0.84]) {
      g.fillRect(xf * w, Y(3.66), 2, Y(1.76) - Y(3.66));
    }
    g.fillStyle = 'rgba(255, 255, 255, 0.25)';
    g.fillRect(0, Y(3.68), w, 3);
    // subtle recessed louver / maintenance door outlines along lower skirt
    g.strokeStyle = 'rgba(18, 20, 24, 0.45)';
    g.lineWidth = 2;
    for (const xf of [0.22, 0.34, 0.46, 0.58, 0.70]) {
      g.strokeRect(xf * w, Y(1.66), w * 0.075, Y(1.36) - Y(1.66));
    }
  });

  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  for (const geo of geos) {
    const m = new THREE.Mesh(geo, bodyMat);
    m.castShadow = m.receiveShadow = true;
    body.add(m);
  }

  body.add(cabEnd(1, fx, lv), cabEnd(-1, fx, lv));

  const b = new Batch();
  // Heavy main underframe solebar & floor plate
  b.add(box(18.1, 0.18, 3.04), M.dark, 0, 1.25, 0);

  for (const s of [-1, 1]) {
    const zSide = s * L.W2;
    // Lower rub rail & roof cantrail rain gutter
    b.add(box(18.2, 0.055, 0.035), M.dark, 0, 1.30, zSide + s * 0.014);
    b.add(box(17.6, 0.03, 0.045), M.midGrey, 0, 3.68, zSide + s * 0.016);
    b.add(cyl(0.016, 17.5, 8), M.white, 0, 3.665, zSide + s * 0.025, 0, 0, PI / 2);

    // Side body windows (cleanly placed outside the central lettering span)
    for (const x of [3.55, -3.55]) {
      b.add(panel(0.54, 0.64, 0.06), M.rubber, x, 3.16, zSide + s * 0.004, 0, s > 0 ? 0 : PI);
      b.add(panel(0.46, 0.56, 0.05), M.glass, x, 3.16, zSide + s * 0.008, 0, s > 0 ? 0 : PI);
      b.add(box(0.58, 0.04, 0.03), M.midGrey, x, 3.50, zSide + s * 0.014);
    }

    // Main square machine-room intake grille boxes (kept clear of center typography and P7 graphic)
    const grilleXs = lv.p7 ? [-5.65] : [-5.65, 5.65];
    for (const x of grilleXs) {
      b.add(box(1.42, 0.86, 0.05), M.dark, x, 3.24, zSide + s * 0.012);
      b.add(box(1.32, 0.76, 0.04), M.black, x, 3.24, zSide + s * 0.020);
      b.add(box(1.46, 0.045, 0.07), M.midGrey, x, 3.68, zSide + s * 0.024);
      // Fine crosshatch grid + angled louvers
      for (let i = 0; i < 10; i++) b.add(box(1.28, 0.032, 0.035), M.grey, x, 2.91 + i * 0.072, zSide + s * 0.034, s * 0.55);
      for (let j = -2; j <= 2; j++) b.add(box(0.022, 0.74, 0.022), M.dark, x + j * 0.26, 3.24, zSide + s * 0.042);
    }
    // Lower dynamic-brake & converter grille louvers on skirt band
    for (const x of [-2.45, 2.45]) {
      b.add(box(0.86, 0.30, 0.025), M.dark, x, 1.51, zSide + s * 0.008);
      for (let i = 0; i < 4; i++) b.add(box(0.80, 0.024, 0.025), M.grey, x, 1.41 + i * 0.066, zSide + s * 0.016, s * 0.5);
    }

    // Air brake pipe conduit & side underframe step / cable tray
    b.add(cyl(0.026, 17.4, 8), M.black, 0, 1.15, s * 1.40, 0, 0, PI / 2);
    b.add(box(5.8, 0.11, 0.18), M.dark, 0, 1.12, s * 1.24);
  }

  // Underframe: main transformer tank with cooling radiator fin banks & twin main air reservoirs
  b.add(box(2.7, 0.58, 2.18), M.dark, 0, 0.88, 0);
  for (const s of [-1, 1]) {
    b.add(box(2.55, 0.46, 0.42), M.dark, 0, 0.90, s * 1.24);
    for (let i = 0; i < 9; i++) b.add(box(0.035, 0.40, 0.45), M.grey, -1.08 + i * 0.27, 0.90, s * 1.24);
    // Auxiliary battery & converter equipment boxes flanking transformer
    b.add(box(1.15, 0.42, 0.36), M.grey, 2.15, 0.88, s * 1.18);
    b.add(box(1.15, 0.42, 0.36), M.grey, -2.15, 0.88, s * 1.18);
  }
  for (const z of [-0.56, 0.56]) {
    b.add(cyl(0.24, 2.5, 20), M.grey, 0, 0.70, z, 0, 0, PI / 2);
    for (const e of [-1, 1]) b.add(new THREE.SphereGeometry(0.24, 16, 8, 0, PI * 2, 0, PI / 2), M.grey, e * 1.25, 0.70, z, 0, 0, -e * PI / 2);
  }

  // Roof Architecture (matching Top View & Roof Equipment zooms of Image 3)
  // 4 raised roof equipment hatches with stiffener ribs
  for (const x of [-6.5, 6.5, -2.35, 2.35]) {
    const w = Math.abs(x) > 5 ? 1.75 : 1.35;
    b.add(box(w, 0.06, 2.15), M.roofGrey, x, L.yTop + 0.025, 0);
    for (let i = 0; i < 6; i++) b.add(box(0.04, 0.025, 1.98), M.white, x - w / 2 + 0.14 + i * (w - 0.28) / 5, L.yTop + 0.065, 0);
  }
  // Central dynamic-brake resistor grid & cooling fan housing (prominent in Top View)
  b.add(box(2.55, 0.16, 1.88), M.dark, 0, L.yTop + 0.08, 0);
  b.add(box(2.42, 0.04, 1.74), M.black, 0, L.yTop + 0.165, 0);
  for (let i = -5; i <= 5; i++) b.add(box(0.035, 0.03, 1.70), M.midGrey, i * 0.21, L.yTop + 0.185, 0);
  for (let j = -3; j <= 3; j++) b.add(box(2.38, 0.03, 0.03), M.grey, 0, L.yTop + 0.18, j * 0.24);
  for (const x of [-0.62, 0.62]) b.add(cyl(0.42, 0.06, 20), M.steel, x, L.yTop + 0.14, 0);

  // Dual 25 kV copper roof busbars on rows of ribbed brown-red porcelain insulators
  for (const zBus of [-0.52, 0.52]) {
    for (const x of [-3.6, -2.0, 2.0, 3.6]) {
      b.add(insulatorGeo(0.36, 5, 0.034, 0.072), M.insul, x, L.yTop + 0.045, zBus);
    }
    b.add(cyl(0.028, 7.8, 10), M.copper, 0, L.yTop + 0.43, zBus, 0, 0, PI / 2);
  }
  // Braided copper feeder risers to pantograph stations
  for (const e of [-1, 1]) {
    b.add(tubeAlong([new V3(e * 3.9, L.yTop + 0.43, 0.52), new V3(e * 4.3, L.yTop + 0.42, 0.28), new V3(e * 4.65, L.yTop + 0.36, 0.0)], 0.024, 10, 6), M.copper);
    b.add(tubeAlong([new V3(e * 3.9, L.yTop + 0.43, -0.52), new V3(e * 4.3, L.yTop + 0.42, -0.28), new V3(e * 4.65, L.yTop + 0.36, 0.0)], 0.024, 10, 6), M.copper);
  }
  // Vacuum Circuit Breaker (VCB) + Surge Arrester + Earthing switch pedestals
  b.add(box(0.95, 0.12, 0.65), M.grey, 1.55, L.yTop + 0.11, -0.32);
  for (const x of [1.3, 1.8]) {
    b.add(insulatorGeo(0.42, 5, 0.042, 0.082), M.insul, x, L.yTop + 0.17, -0.32);
    b.add(cyl(0.072, 0.18, 14), M.steel, x, L.yTop + 0.67, -0.32);
  }
  b.add(cyl(0.025, 0.52, 8), M.copper, 1.55, L.yTop + 0.74, -0.32, 0, 0, PI / 2);
  b.add(insulatorGeo(0.45, 6, 0.042, 0.078), M.insulGrey, -1.55, L.yTop + 0.06, -0.56);

  // Rooftop safety grab rails flanking pantographs
  for (const s of [-1, 1]) {
    for (const x of [-5.8, -4.0, 4.0, 5.8]) {
      b.rod(new V3(x - 0.55, L.yTop + 0.02, s * 1.12), new V3(x - 0.55, L.yTop + 0.42, s * 1.12), 0.014, M.dark, 6);
      b.rod(new V3(x + 0.55, L.yTop + 0.02, s * 1.12), new V3(x + 0.55, L.yTop + 0.42, s * 1.12), 0.014, M.dark, 6);
      b.rod(new V3(x - 0.55, L.yTop + 0.42, s * 1.12), new V3(x + 0.55, L.yTop + 0.42, s * 1.12), 0.014, M.dark, 6);
    }
  }

  b.build(body);

  // High-resolution side decals cleanly placed in clear body bays
  if (lv.p7) {
    const p7 = decal(1400, 760, (c, w, h) => {
      c.fillStyle = '#33363b'; c.font = `700 880px ${FONT.bar}`; c.textAlign = 'center';
      c.fillText('P', w * 0.24, h * 0.93); c.fillText('7', w * 0.78, h * 0.93);
    }, 1.62);
    sideDecal(body, p7, 5.55, 2.48, L.W2);
    sideDecal(body, textDecal('नवकिरण', `800 110px ${FONT.dev}`, '#33363b', 0.30), 0.15, 2.12, L.W2);
  } else {
    // Large bold unit number centered cleanly on lower white flank (as on 30750 / 11577)
    sideDecal(body, textDecal(lv.number, `800 128px ${FONT.bar}`, '#23262b', 0.38), 0.0, 2.04, L.W2);
  }
  if (lv.sideFont === 'en') {
    sideDecal(body, textDecal(lv.sideBrand, `800 116px ${FONT.bar}`, '#22252a', 0.40), 0.0, 3.04, L.W2);
  } else {
    sideDecal(body, textDecal(lv.sideBrand, `800 118px ${FONT.dev}`, '#2c2f34', 0.36), 0.15, 3.02, L.W2);
  }
  if (lv.crest) {
    sideDecal(body, decal(256, 256, drawIRCrest, 0.58), -4.45, 2.46, L.W2);
  }
  sideDecal(body, textDecal('WAP-7HS', `700 72px ${FONT.bar}`, '#f0f1ef', 0.16), 6.25, 1.50, L.W2);
  sideDecal(body, textDecal(lv.shedHindi, `700 84px ${FONT.dev}`, '#f2f2ef', 0.18), -5.65, 1.50, L.W2);
  sideDecal(body, textDecal(lv.zone, `700 72px ${FONT.bar}`, '#2c2f34', 0.14), -6.90, 2.52, L.W2);
  sideDecal(body, textDecal('CLW', `700 62px ${FONT.bar}`, '#d4b252', 0.09), -7.65, 1.50, L.W2);

  // Dual Single-Arm High-Speed Pantographs (bright yellow on WAP-7HS as in Image 3)
  const pOpts = lv.yellowPanto ? { armMat: M.yellow } : {};
  const pF = makePantograph(L.yTop, pOpts); pF.group.position.x = 4.95; pF.group.rotation.y = PI;
  const pR = makePantograph(L.yTop, pOpts); pR.group.position.x = -4.95; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  // Co-Co High-Speed Bogies with visible yaw-damper struts (160 km/h WAP-7HS feature)
  const makeHSBogie = (lifeguard) => {
    const bg = bogieCoCo({ lifeguard });
    const yb = new Batch();
    for (const s of [-1, 1]) {
      // Hydraulic yaw damper mounted laterally between bogie bolster and underframe bracket
      yb.rod(new V3(-0.65, 0.92, s * 1.24), new V3(0.45, 1.10, s * 1.24), 0.042, M.steel, 8);
      yb.add(cyl(0.056, 0.55, 12), M.black, -0.10, 1.01, s * 1.24, 0, 0, PI / 2 - 0.16);
    }
    yb.build(bg.group);
    return bg;
  };
  const bogies = [{ ...makeHSBogie(1), x: 5.75 }, { ...makeHSBogie(-1), x: -5.75 }];

  const v = makeVehicle({
    group, body, bogies, length: 20.562, mass: 109, kind: 'loco',
    pantos: [pF, pR], name: 'WAP-7HS', cab: { x: 9.25, y: 3.30 },
  });
  v.decals = collectDecals(body);
  return v;
}

function cabEnd(sign, fx, lv) {
  const g = new THREE.Group();
  if (sign < 0) g.rotation.y = PI;
  const b = new Batch(), W = L.W2;
  const yc = 3.26, h = 0.78 / Math.cos(aNose);

  // Twin large raked windshields with molded rubber frames, protective steel grille & V-pantograph wipers
  for (const z of [-0.64, 0.64]) {
    const wg = new THREE.Group();
    wg.position.set(fx(yc) + 0.012, yc, z);
    wg.rotation.z = aNose;
    g.add(wg);
    const wb = new Batch();
    wb.add(panel(1.16, h + 0.08, 0.1), M.rubber, 0.006, 0, 0, 0, PI / 2);
    wb.add(panel(1.06, h, 0.08), M.glass, 0.012, 0, 0, 0, PI / 2);
    wb.add(frameGeo(1.14, h + 0.06, 0.09, 0.045, 0.032), M.dark, 0.055, 0, 0, 0, PI / 2);
    // Fine steel protective grille bars (13 vertical + 3 horizontal wires so dark glass shows cleanly)
    for (let i = 0; i < 13; i++) wb.add(box(0.008, h - 0.02, 0.008), M.black, 0.072, 0, -0.48 + i * 0.96 / 12);
    for (const y of [-0.22, 0.0, 0.22]) wb.add(box(0.010, 0.008, 1.04), M.black, 0.068, y * h / 0.78, 0);
    // Double V-arm pantograph wipers
    const ws = z > 0 ? -1 : 1;
    wb.rod(new V3(0.028, -h / 2 + 0.05, ws * 0.12), new V3(0.028, h / 2 - 0.12, ws * 0.28), 0.009, M.black, 6);
    wb.rod(new V3(0.028, -h / 2 + 0.05, ws * 0.12), new V3(0.028, h / 2 - 0.18, -ws * 0.10), 0.008, M.black, 6);
    wb.build(wg);
  }

  // Horizontal front handrail beneath windshields on sloped cab brow
  const xHand = fx(2.80);
  b.rod(new V3(xHand + 0.055, 2.80, -1.24), new V3(xHand + 0.055, 2.80, 1.24), 0.015, M.steel, 8);
  for (const z of [-1.24, -0.45, 0.45, 1.24]) b.add(cyl(0.013, 0.06, 8), M.steel, xHand + 0.028, 2.80, z, 0, 0, PI / 2);

  // Large centered twin-beam projector headlight housing (flush on sloped nose) + MU socket below
  const hg = new THREE.Group();
  hg.position.set(fx(2.49) + 0.01, 2.49, 0);
  hg.rotation.z = aNose;
  g.add(hg);
  const hb = new Batch();
  hb.add(box(0.075, 0.34, 0.72), M.black, 0.03, 0, 0);
  hb.add(box(0.03, 0.36, 0.75), M.midGrey, 0.008, 0, 0);
  for (const dz of [-0.165, 0.165]) {
    hb.add(cyl(0.132, 0.032, 24), M.chrome, 0.068, 0, dz, 0, 0, PI / 2);
    hb.add(cyl(0.112, 0.02, 24), sign > 0 ? M.lens : M.black, 0.082, 0, dz, 0, 0, PI / 2);
  }
  hb.add(box(0.055, 0.15, 0.18), M.dark, 0.025, -0.25, 0);
  hb.build(hg);

  // Large outer dual LED marker / tail / flasher housings (flush on sloped nose at z = ±1.02)
  for (const z of [-1.02, 1.02]) {
    const mg = new THREE.Group();
    mg.position.set(fx(2.49) + 0.01, 2.49, z);
    mg.rotation.z = aNose;
    g.add(mg);
    const mb = new Batch();
    mb.add(box(0.065, 0.44, 0.24), M.dark, 0.025, 0, 0);
    mb.add(cyl(0.070, 0.024, 18), M.lens, 0.062, 0.095, 0, 0, 0, PI / 2);
    mb.add(cyl(0.068, 0.024, 18), sign > 0 ? M.black : M.lensRed, 0.062, -0.095, 0, 0, 0, PI / 2);
    mb.build(mg);
  }

  // Flush dark charcoal buffer beam + sculpted side cheek skirts (clean clearance ahead of bogie wheel!)
  b.add(box(1.00, 0.64, 3.06), M.dark, 9.04, 0.99, 0);
  b.add(box(0.06, 0.60, 2.94), M.dark, 9.53, 0.99, 0);
  b.add(box(1.04, 0.03, 3.08), M.steel, 9.04, 1.32, 0);
  addBuffers(b, 9.54, { y: 1.06, white: false });
  addCBC(b, 9.54, { y: 0.96 });
  addHoses(b, 9.56, 0.92);

  // Towing lugs & flush recessed door step pockets (no bulky hanging ladder over front wheel)
  for (const s of [-1, 1]) {
    b.add(cyl(0.06, 0.08, 14), M.dark, 9.57, 1.18, s * 0.56, 0, 0, PI / 2);
    b.add(box(0.56, 0.14, 0.06), M.black, 8.06, 1.37, s * (W - 0.01));
    b.add(box(0.54, 0.025, 0.08), M.steel, 8.06, 1.31, s * (W + 0.01));
  }

  // Recessed flush mesh cowcatcher / railguard tucked cleanly under the buffer beam (x = 8.95..9.50)
  b.add(box(0.56, 0.50, 2.86), M.dark, 9.20, 0.43, 0);
  b.add(box(0.05, 0.44, 2.74), M.black, 9.46, 0.43, 0);
  for (const z of [-1.20, -0.96, -0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72, 0.96, 1.20]) {
    b.add(box(0.035, 0.44, 0.032), M.grey, 9.485, 0.43, z);
  }
  for (const y of [0.24, 0.34, 0.44, 0.54, 0.64]) b.add(box(0.04, 0.028, 2.76), M.grey, 9.485, y, 0);
  b.add(box(0.08, 0.06, 2.90), M.dark, 9.47, 0.68, 0);

  // Cab roof flasher beacon & twin air horns seated on chamfered grey roof brow
  b.add(box(0.48, 0.14, 0.76), M.dark, 7.98, L.yTop + 0.04, 0);
  b.add(box(0.20, 0.18, 0.24), M.dark, 8.14, L.yTop + 0.16, 0);
  b.add(cyl(0.075, 0.04, 16), M.yellow, 8.24, L.yTop + 0.16, 0, 0, 0, PI / 2);
  for (const z of [-0.30, 0.30]) {
    b.add(new THREE.LatheGeometry([
      new THREE.Vector2(0.02, 0), new THREE.Vector2(0.03, 0.24),
      new THREE.Vector2(0.058, 0.34), new THREE.Vector2(0.092, 0.40), new THREE.Vector2(0.084, 0.40),
    ], 14), M.dark, 7.90, L.yTop + 0.16, z, 0, 0, -PI / 2);
  }

  // Side cab architecture: hollow-framed dual-pane 24° raked quarter-window (as in fa622734.png), door & grab rails
  const outerWin = shapeFrom([[-0.28, -0.31], [0.27, -0.31], [0.01, 0.31], [-0.28, 0.31]]);
  outerWin.holes.push(shapeFrom([[-0.23, -0.26], [0.21, -0.26], [-0.03, 0.26], [-0.23, 0.26]]));
  const bezelGeo = new THREE.ExtrudeGeometry(outerWin, { depth: 0.028, bevelEnabled: false });
  const glassGeo = new THREE.ShapeGeometry(shapeFrom([[-0.24, -0.27], [0.22, -0.27], [-0.02, 0.27], [-0.24, 0.27]]));

  for (const s of [-1, 1]) {
    const z = s * W, ry = s > 0 ? 0 : PI;
    const zCabWin = s * 1.564;
    b.add(glassGeo, M.glass, 8.76, 3.24, zCabWin + s * 0.008);
    b.add(bezelGeo, M.midGrey, 8.76, 3.24, zCabWin + (s > 0 ? 0.0 : -0.028));
    b.add(box(0.032, 0.56, 0.022), M.midGrey, 8.70, 3.24, zCabWin + s * 0.016); // center vertical Mullion bar

    // Tall recessed cab entry door
    const dx0 = 7.72, dx1 = 8.40, dy0 = 1.48, dy1 = 3.64;
    b.add(box(0.016, dy1 - dy0, 0.012), M.dark, dx0, (dy0 + dy1) / 2, z + s * 0.005);
    b.add(box(0.016, dy1 - dy0, 0.012), M.dark, dx1, (dy0 + dy1) / 2, z + s * 0.005);
    b.add(box(dx1 - dx0, 0.016, 0.012), M.dark, (dx0 + dx1) / 2, dy1, z + s * 0.005);
    b.add(panel(0.44, 0.58, 0.05), M.rubber, 8.06, 3.22, z + s * 0.004, 0, ry);
    b.add(panel(0.38, 0.52, 0.04), M.glass, 8.06, 3.22, z + s * 0.008, 0, ry);
    b.add(box(0.032, 0.16, 0.03), M.chrome, 8.32, 2.30, z + s * 0.02);

    // Twin vertical stainless-steel cab entry grab rails
    for (const x of [7.60, 8.48]) {
      b.rod(new V3(x, 1.56, z + s * 0.07), new V3(x, 3.12, z + s * 0.07), 0.016, M.steel, 8);
      for (const y of [1.56, 3.12]) b.add(cyl(0.012, 0.07, 6), M.steel, x, y, z + s * 0.035, PI / 2);
    }
    // External dual-arm rear-view mirror
    b.rod(new V3(8.78, 3.26, zCabWin), new V3(8.94, 3.26, zCabWin + s * 0.18), 0.012, M.dark, 6);
    b.add(box(0.03, 0.22, 0.15), M.black, 8.94, 3.26, zCabWin + s * 0.20);
  }

  b.build(g);

  // Nose & Cab decals matching ec981e17.jpg & fa622734.png
  const ff = (mesh, y, z, xo = 0.009, rotZ = aNose) => { mesh.position.set(fx(y) + xo, y, z); mesh.rotation.order = 'YXZ'; mesh.rotation.y = PI / 2; mesh.rotation.x = -rotZ; g.add(mesh); };
  ff(textDecal('WAP-7HS', `800 108px ${FONT.bar}`, '#1c1f24', 0.25), 1.98, 0.0, 0.010, aLowNose);
  ff(textDecal(lv.zone, `700 84px ${FONT.bar}`, '#f0f2f0', 0.16), 1.54, 1.06, 0.008, 0);
  ff(textDecal(lv.shed, `700 84px ${FONT.bar}`, '#f0f2f0', 0.16), 1.54, -1.06, 0.008, 0);
  ff(decal(300, 200, flagDraw, 0.28), 2.47, 0.58, 0.011, aNose);

  sideDecal(g, textDecal(lv.number, `700 80px ${FONT.bar}`, '#22252a', 0.11), 8.66, 2.82, W);
  sideDecal(g, textDecal('WAP-7HS', `700 68px ${FONT.bar}`, '#22252a', 0.08), 8.66, 2.71, W);
  sideDecal(g, textDecal('CAB-' + (sign > 0 ? '1' : '2'), `700 60px ${FONT.bar}`, '#f0f0ee', 0.08), 8.06, 1.56, W);

  return g;
}
