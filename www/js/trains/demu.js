// 12-Car Diesel-Electric Multiple Unit (DEMU): Driving Motor Car (DMC, 23,540 mm) and Trailer Coach (TC, 22,860 mm).
// Modelled from the orthographic reference sheets: raked cab nose with vertical mesh windscreens, amber LED 'DEMU'
// board, oval roof headlight, red beacon, front crew ladder, V-chevron nose, side engine/radiator louvres,
// roof cooling fans and exhaust stack, twin recessed double passenger doors, barred commuter windows and gangways.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, textDecal, decal, sideDecal, FONT, lerp, canvasTex } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell, prismShell } from '../lib/shell.js';
import { bogieICF, bogieBoBo, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

export const DEMU_LIVERIES = {
  bluecream: {
    name: 'Navy Blue & Cream (Classic DEMU)',
    upper: '#1a3a72', lower: '#142d5e', band: '#efe6cc',
    cabUpper: '#d5dbe2', cabLower: '#142d5e', cabAccent: '#f3c116', cabBand: '#efe6cc',
    roof: '#c4cbd1', text: '#f4edd8', zoneHi: 'उ.रे', zoneEn: 'NR', number: '15028',
  },
  creamblue: {
    name: 'Cream & Navy Blue (Western Rly DEMU)',
    upper: '#f2e8c6', lower: '#15346e', band: '#15346e',
    cabUpper: '#f5c518', cabLower: '#15346e', cabAccent: '#f5c518', cabBand: '#f2e8c6',
    roof: '#c4cbd1', text: '#15346e', zoneHi: 'प.रे', zoneEn: 'WR', number: '15042',
  },
};

function demuRows(W2 = 1.60, y0 = 1.15, yTop = 3.89) {
  const rows = [];
  for (let i = 0; i <= 10; i++) rows.push([lerp(y0, 3.22, i / 10), W2]);
  for (let i = 1; i <= 16; i++) {
    const ph = (i / 16) * (PI / 2);
    rows.push([3.22 + (yTop - 3.22) * Math.sin(ph), W2 * Math.cos(ph)]);
  }
  return rows;
}

function demuProfile(W2 = 1.60, y0 = 1.15, yTop = 3.89) {
  const right = [[W2 - 0.04, y0]];
  for (let i = 0; i <= 10; i++) right.push([W2, lerp(y0 + 0.04, 3.22, i / 10)]);
  for (let i = 1; i <= 16; i++) {
    const ph = (i / 16) * (PI / 2);
    right.push([W2 * Math.cos(ph), 3.22 + (yTop - 3.22) * Math.sin(ph)]);
  }
  const left = right.slice(0, -1).map(([z, y]) => [-z, y]);
  return [...left, ...right.slice().reverse()];
}

let TC_SHELL = null;
function getTCShell() {
  if (!TC_SHELL) {
    TC_SHELL = prismShell(demuProfile(), -11.43, 11.43, 1.15, 3.89);
    for (const g of TC_SHELL) g.userData.shared = true;
  }
  return TC_SHELL;
}

function makeFrontCapMat(lv) {
  const tex = canvasTex(512, 512, (g, w, h) => {
    const Y = (y) => (1 - (y - 1.15) / (3.89 - 1.15)) * h;
    // Upper cab silver/yellow down to beltline y = 2.30
    g.fillStyle = lv.cabUpper; g.fillRect(0, 0, w, Y(2.28));
    // Yellow angled side pillars
    g.fillStyle = lv.cabAccent;
    g.fillRect(0, 0, w * 0.11, Y(2.0));
    g.fillRect(w * 0.89, 0, w * 0.11, Y(2.0));
    // Lower cab navy blue
    g.fillStyle = lv.cabLower; g.fillRect(0, Y(2.28), w, h - Y(2.28));
    // Cream & yellow V-chevron on lower front
    const chevron = (yCenter, thick, col) => {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, Y(yCenter + 0.24 + thick));
      g.lineTo(w * 0.5, Y(yCenter - 0.30 + thick));
      g.lineTo(w, Y(yCenter + 0.24 + thick));
      g.lineTo(w, Y(yCenter + 0.24 - thick));
      g.lineTo(w * 0.5, Y(yCenter - 0.30 - thick));
      g.lineTo(0, Y(yCenter + 0.24 - thick));
      g.closePath(); g.fill();
    };
    chevron(1.88, 0.16, lv.cabBand);
    chevron(1.66, 0.14, lv.cabAccent);
    // Thin black belt trim
    g.fillStyle = '#1b1e24'; g.fillRect(0, Y(2.30), w, 6);
  });
  const m = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.4, metalness: 0.08, clearcoat: 0.35, side: THREE.DoubleSide });
  m.userData.own = true;
  return m;
}

export function buildDEMUCar(kind = 'TC', liveryId = 'bluecream', code = 'C1', rearCab = false) {
  return kind === 'DMC' ? buildDMC(liveryId, code, rearCab) : buildTC(liveryId, code);
}

function buildDMC(liveryId, code, rearCab) {
  const lv = DEMU_LIVERIES[liveryId] || DEMU_LIVERIES.bluecream;
  const W2 = 1.60, L2 = 11.77, y0 = 1.15, yTop = 3.89;
  const slope = 0.32, yRake = 2.15;
  const rake = (y) => (y > yRake ? (y - yRake) * slope : 0);
  const { geos, fx } = locoShell({ L2, W2, y0, yTop, r: 0.67, rc: 0.20, rf: 0.18, rake, rakeRear: false, capUV: true, rows: demuRows(W2, y0, yTop), nL: 10 });

  const sideMat = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    const X = (x) => ((x + L2) / (2 * L2)) * w;
    // Base upper & lower body
    bands(g, w, Y, lv.upper, [
      [y0, 2.02, lv.lower],
      [2.02, 2.14, lv.band],
      [2.14, 2.96, lv.upper],
      [3.38, yTop, lv.roof],
    ]);
    // Passenger-section cream band (rear half x: -11.77 .. +2.0)
    g.fillStyle = lv.band;
    g.fillRect(0, Y(2.96), X(2.1), Y(2.14) - Y(2.96));
    // Re-apply thin navy divider inside passenger cream band if cream-upper scheme
    if (liveryId === 'creamblue') {
      g.fillStyle = lv.lower;
      g.fillRect(0, Y(2.14), X(2.1), Y(1.15) - Y(2.14));
      g.fillStyle = lv.upper;
      g.fillRect(0, Y(3.38), w, Y(2.14) - Y(3.38));
    }
    // Engine room dark navy zone (x: +2.1 .. +10.2)
    g.fillStyle = lv.lower;
    g.fillRect(X(2.1), Y(3.38), X(10.35) - X(2.1), Y(y0) - Y(3.38));
    // Cream stripe running through engine room
    g.fillStyle = lv.cabBand;
    g.fillRect(X(2.1), Y(2.14), X(11.77) - X(2.1), Y(1.94) - Y(2.14));
    // Yellow angled cab nose band on the front 1.4 m
    g.fillStyle = lv.cabAccent;
    g.beginPath();
    g.moveTo(X(10.35), Y(3.38)); g.lineTo(w, Y(3.38));
    g.lineTo(w, Y(1.85)); g.lineTo(X(10.05), Y(1.85));
    g.closePath(); g.fill();
  }, { clearcoat: 0.35, rough: 0.42 });

  const capMat = makeFrontCapMat(lv);
  const group = new THREE.Group(), body = new THREE.Group(), H = new THREE.Group();
  group.add(body); body.add(H);

  // Shell (0), Front cap (1), Rear cap (2)
  [sideMat, capMat, sideMat].forEach((m, idx) => {
    const mesh = new THREE.Mesh(geos[idx], m);
    mesh.castShadow = mesh.receiveShadow = true;
    H.add(mesh);
  });

  const b = new Batch();
  // Underframe spine
  b.add(box(23.1, 0.22, 2.9), M.dark, -0.1, 1.04, 0);

  // Side features along both sides
  for (const s of [-1, 1]) {
    const z = s * W2, ry = s > 0 ? 0 : PI;

    // 1. Sloped cab side window (trapezoidal frame) + cab door
    const cw = new THREE.Group();
    b.add(panel(0.86, 0.66, 0.05), M.rubber, 10.32, 2.84, z + s * 0.004, 0, ry);
    b.add(panel(0.78, 0.58, 0.04), M.glass, 10.32, 2.84, z + s * 0.008, 0, ry);
    // Cab door (x = 9.25)
    b.add(box(0.82, 2.02, 0.025), M.dark, 9.25, 2.26, z + s * 0.005);
    b.add(panel(0.46, 0.64, 0.04), M.glass, 9.25, 2.82, z + s * 0.01, 0, ry);
    for (const dx of [8.78, 9.72]) b.rod(new V3(dx, 1.48, z + s * 0.06), new V3(dx, 2.75, z + s * 0.06), 0.014, M.steel, 6);
    for (const y of [0.62, 0.90]) b.add(box(0.68, 0.03, 0.22), M.steel, 9.25, y, s * 1.46);

    // 2. Engine room intake louvre banks (x: 2.3 .. 8.2)
    // Upper large radiator mesh (x: 5.5 .. 8.1)
    b.add(box(2.5, 0.78, 0.03), M.dark, 6.8, 2.86, z + s * 0.008);
    for (let i = 0; i < 22; i++) b.add(box(0.03, 0.72, 0.04), M.grey, 5.65 + i * 0.11, 2.86, z + s * 0.016);
    // Lower double louvre doors (x: 5.6..8.0)
    for (const x of [6.15, 7.35]) {
      b.add(box(1.06, 0.96, 0.03), M.dark, x, 1.88, z + s * 0.008);
      for (let k = 0; k < 10; k++) b.add(box(0.98, 0.035, 0.04), M.grey, x, 1.46 + k * 0.09, z + s * 0.018);
    }
    // Second engine bay louvre pair (x: 2.8..5.1)
    for (const x of [3.4, 4.55]) {
      for (const y of [2.80, 1.88]) {
        b.add(box(0.98, 0.78, 0.03), M.dark, x, y, z + s * 0.008);
        for (let k = 0; k < 8; k++) b.add(box(0.9, 0.035, 0.04), M.grey, x, y - 0.32 + k * 0.09, z + s * 0.018);
      }
    }
    // Cream electrical cabinet panel (x = 1.65)
    b.add(box(0.92, 0.72, 0.03), M.white, 1.65, 2.52, z + s * 0.008);
    b.add(box(0.68, 0.34, 0.03), M.grey, 1.65, 3.05, z + s * 0.008);

    // 3. Passenger half: twin recessed double doors (x = -2.2, -8.2) & barred windows
    for (const dx of [-2.2, -8.2]) {
      b.add(box(1.42, 2.02, 0.03), M.dark, dx, 2.26, z + s * 0.006);
      b.add(box(0.025, 2.02, 0.04), M.black, dx, 2.26, z + s * 0.014);
      for (const dw of [-0.34, 0.34]) b.add(panel(0.42, 0.56, 0.04), M.glassLit, dx + dw, 2.60, z + s * 0.014, 0, ry);
      for (const ex of [dx - 0.74, dx + 0.74]) b.rod(new V3(ex, 1.48, z + s * 0.06), new V3(ex, 2.8, z + s * 0.06), 0.014, M.steel, 6);
      for (const y of [0.62, 0.90]) b.add(box(1.2, 0.03, 0.22), M.steel, dx, y, s * 1.46);
    }
    for (const wx of [0.25, -0.75, -3.7, -4.8, -5.9, -6.9, -9.85, -10.85]) {
      b.add(panel(0.84, 0.62, 0.05), M.rubber, wx, 2.58, z + s * 0.004, 0, ry);
      b.add(panel(0.76, 0.55, 0.04), M.glassLit, wx, 2.58, z + s * 0.008, 0, ry);
      for (let k = 1; k <= 4; k++) b.add(box(0.72, 0.014, 0.012), M.steel, wx, 2.30 + k * 0.11, z + s * 0.016);
    }
    b.add(cyl(0.024, 22.4, 8), M.black, -0.1, 0.98, s * 1.25, 0, 0, PI / 2);
  }

  // Underframe fuel tank, battery & air reservoirs (between bogies)
  b.add(box(3.4, 0.72, 2.3), M.dark, 2.2, 0.72, 0);
  for (const s of [-1, 1]) {
    b.add(cyl(0.32, 2.4, 16), M.grey, -1.6, 0.72, s * 0.75, 0, 0, PI / 2);
  }

  // Roof details (Image 4): twin square radiator fan pods, silencer housing, vertical exhaust stack, passenger roof vents
  for (const x of [6.1, 7.25]) {
    for (const z of [-0.62, 0.62]) {
      b.add(box(0.95, 0.18, 0.95), M.roofGrey, x, yTop - 0.02, z);
      b.add(cyl(0.38, 0.20, 16), M.dark, x, yTop - 0.01, z);
    }
  }
  // Raised engine hatches & exhaust silencer + vertical stack
  for (const z of [-0.6, 0.6]) b.add(box(2.0, 0.18, 0.9), M.roofGrey, 3.6, yTop - 0.02, z);
  b.add(cyl(0.14, 1.5, 12), M.grey, 1.8, yTop + 0.08, -0.25, 0, 0, PI / 2);
  b.add(cyl(0.20, 0.34, 16), M.dark, 1.15, yTop + 0.14, -0.45);
  b.add(cyl(0.24, 0.06, 16), M.steel, 1.15, yTop + 0.32, -0.45);
  // Passenger-section roof ventilators
  for (const x of [-3.5, -7.2]) b.add(cyl(0.18, 0.14, 12, 0.24), M.roofGrey, x, yTop - 0.04, 0);

  // Front Cab Details (Image 3): raked windscreens with vertical grilles & wipers, LED board, oval headlight, beacon, horns, ladder, lower lamps, buffers & pilot
  const a = Math.atan(slope), yc = 3.04, hW = 0.62 / Math.cos(a);
  for (const z of [-0.64, 0.64]) {
    const wg = new THREE.Group(); wg.position.set(fx(yc), yc, z); wg.rotation.z = a; H.add(wg);
    const wb = new Batch();
    wb.add(panel(1.06, hW + 0.06, 0.09), M.rubber, 0.004, 0, 0, 0, PI / 2);
    wb.add(panel(0.98, hW, 0.07), M.glass, 0.008, 0, 0, 0, PI / 2);
    wb.add(frameGeo(1.04, hW + 0.04, 0.08, 0.04, 0.025), M.steel, 0.05, 0, 0, 0, PI / 2);
    for (let i = 0; i < 13; i++) wb.add(box(0.014, hW - 0.02, 0.012), M.steel, 0.065, 0, -0.44 + i * 0.88 / 12);
    wb.rod(new V3(0.02, -hW / 2 + 0.05, z > 0 ? -0.32 : 0.32), new V3(0.02, hW / 2 - 0.10, z > 0 ? -0.08 : 0.08), 0.009, M.black, 6);
    wb.build(wg);
  }
  // LED destination board above windscreens (y = 3.48)
  const xLed = fx(3.48);
  b.add(box(0.08, 0.22, 1.24), M.black, xLed + 0.03, 3.48, 0);
  const dest = textDecal('DEMU', `800 84px ${FONT.bar}`, '#ffb22e', 0.15);
  dest.position.set(xLed + 0.08, 3.48, 0); dest.rotation.y = PI / 2; H.add(dest);

  // Top oval headlight + red flasher beacon + dual air horns
  const xTop = fx(3.72);
  b.add(box(0.12, 0.24, 0.42), M.dark, xTop + 0.04, 3.72, 0);
  for (const dz of [-0.08, 0.08]) b.add(cyl(0.07, 0.03, 18), rearCab ? M.black : M.lens, xTop + 0.10, 3.72, dz, 0, 0, PI / 2);
  b.add(cyl(0.08, 0.18, 12), M.lensRed, 10.45, yTop + 0.08, 0);
  for (const [hz, hx] of [[-0.25, 10.1], [0.22, 10.6]]) b.add(cyl(0.065, 0.28, 12), M.chrome, hx, yTop + 0.04, hz, 0, 0, PI / 2);

  // Stainless steel front crew ladder on right side (z = +0.72)
  for (const z of [0.54, 0.90]) b.rod(new V3(fx(2.15) + 0.06, 2.15, z), new V3(fx(3.52) + 0.06, 3.52, z), 0.015, M.steel, 6);
  for (let k = 0; k < 6; k++) {
    const yl = 2.28 + k * 0.23;
    b.rod(new V3(fx(yl) + 0.06, yl, 0.54), new V3(fx(yl) + 0.06, yl, 0.90), 0.012, M.steel, 6);
  }

  // Lower marker/headlamp clusters, grab rails, buffers, CBC coupler, hoses, cattle-guard pilot
  const xLow = fx(1.78);
  for (const z of [-0.92, 0.92]) {
    b.add(box(0.06, 0.22, 0.38), M.dark, xLow + 0.03, 1.78, z);
    b.add(cyl(0.055, 0.02, 16), rearCab ? M.black : M.lens, xLow + 0.065, 1.78, z - 0.09, 0, 0, PI / 2);
    b.add(cyl(0.055, 0.02, 16), rearCab ? M.lensRed : M.lens, xLow + 0.065, 1.78, z + 0.09, 0, 0, PI / 2);
  }
  b.add(box(0.45, 0.48, 3.04), M.dark, L2 - 0.16, 1.04, 0);
  addBuffers(b, L2 + 0.04, { white: false });
  addCBC(b, L2 + 0.04);
  addHoses(b, L2 + 0.06);
  // Vertical-slat cattle-guard pilot
  b.add(box(0.18, 0.10, 2.76), M.dark, L2 + 0.10, 0.36, 0);
  for (let i = -7; i <= 7; i++) b.add(box(0.10, 0.48, 0.04), M.dark, L2 + 0.12, 0.58, i * 0.18);

  // Rear vestibule gangway, buffers & CBC coupler (x = -L2)
  b.add(box(0.12, 2.25, 1.34), M.dark, -L2 - 0.05, 2.34, 0);
  b.add(box(0.42, 2.02, 1.08), M.black, -L2 - 0.24, 2.34, 0);
  const ebR = new Batch(); addBuffers(ebR, 0, { white: false }); addCBC(ebR, 0, { reach: 0.45 });
  const egR = new THREE.Group(); egR.position.x = -L2; egR.rotation.y = PI; ebR.build(egR); H.add(egR);

  b.build(H);

  // Side decals
  sideDecal(H, textDecal(lv.zoneHi, `800 84px ${FONT.dev}`, lv.text, 0.22), 0.2, 2.75, W2 + 0.008);
  sideDecal(H, textDecal(lv.zoneEn, `800 84px ${FONT.bar}`, lv.text, 0.20), 0.2, 2.42, W2 + 0.008);
  sideDecal(H, textDecal(lv.number, `700 86px ${FONT.bar}`, lv.text, 0.18), -3.2, 3.16, W2 + 0.008);
  sideDecal(H, textDecal(code, `700 90px ${FONT.bar}`, lv.text, 0.22), -5.4, 1.72, W2 + 0.008);
  const fTxt = textDecal('DEMU', `800 95px ${FONT.bar}`, '#f5c518', 0.22);
  fTxt.position.set(L2 + 0.02, 1.48, 0); fTxt.rotation.y = PI / 2; H.add(fTxt);

  const bogies = [{ ...bogieBoBo({ lifeguard: 1 }), x: 8.1 }, { ...bogieICF(), x: -8.1 }];
  const v = makeVehicle({
    group, body, bogies, length: 24.1, mass: 64, kind: 'coach', name: 'DEMU DMC',
    cab: !rearCab ? { x: 10.6, y: 2.95 } : null, height: yTop,
  });
  v.decals = collectDecals(body);
  v.doors = [-8.2, -2.2]; // Passenger doors only. The forward door is for crew.
  v.exhaust = new V3(rearCab ? -1.15 : 1.15, yTop + 0.34, rearCab ? 0.45 : -0.45);
  if (rearCab) { v.orientation = -1; H.rotation.y = PI; v.doors = v.doors.map((d) => -d); }
  return v;
}

function buildTC(liveryId, code) {
  const lv = DEMU_LIVERIES[liveryId] || DEMU_LIVERIES.bluecream;
  const W2 = 1.60, L2 = 11.43, y0 = 1.15, yTop = 3.89;
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const mat = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    if (liveryId === 'creamblue') {
      bands(g, w, Y, lv.upper, [[y0, 2.14, lv.lower], [3.38, yTop, lv.roof]]);
    } else {
      bands(g, w, Y, lv.lower, [[2.14, 2.96, lv.band], [3.38, yTop, lv.roof]]);
    }
  }, { clearcoat: 0.32, rough: 0.45, cache: true });

  for (const g of getTCShell()) { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; body.add(m); }

  const b = new Batch();
  b.add(box(22.6, 0.20, 2.86), M.dark, 0, 1.04, 0);
  for (const s of [-1, 1]) {
    const z = s * W2, ry = s > 0 ? 0 : PI;
    for (const dx of [-5.4, 5.4]) {
      b.add(box(1.42, 2.02, 0.03), M.dark, dx, 2.26, z + s * 0.006);
      b.add(box(0.025, 2.02, 0.04), M.black, dx, 2.26, z + s * 0.014);
      for (const dw of [-0.34, 0.34]) b.add(panel(0.42, 0.56, 0.04), M.glassLit, dx + dw, 2.60, z + s * 0.014, 0, ry);
      for (const ex of [dx - 0.74, dx + 0.74]) b.rod(new V3(ex, 1.48, z + s * 0.06), new V3(ex, 2.8, z + s * 0.06), 0.014, M.steel, 6);
      for (const y of [0.62, 0.90]) b.add(box(1.2, 0.03, 0.22), M.steel, dx, y, s * 1.46);
    }
    const wxList = [-10.0, -8.85, -7.7, -3.5, -2.35, -1.2, 0.0, 1.2, 2.35, 3.5, 7.7, 8.85, 10.0];
    for (const wx of wxList) {
      b.add(panel(0.84, 0.62, 0.05), M.rubber, wx, 2.58, z + s * 0.004, 0, ry);
      b.add(panel(0.76, 0.55, 0.04), M.glassLit, wx, 2.58, z + s * 0.008, 0, ry);
      for (let k = 1; k <= 4; k++) b.add(box(0.72, 0.014, 0.012), M.steel, wx, 2.30 + k * 0.11, z + s * 0.016);
    }
    b.add(cyl(0.024, 21.8, 8), M.black, 0, 0.98, s * 1.25, 0, 0, PI / 2);
  }
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(cyl(0.11, 0.15, 10, 0.16), M.roofGrey, -8.4 + i * 2.4, 3.82, s * 0.8);
  b.add(box(2.2, 0.55, 0.8), M.dark, 0, 0.72, 0.85);
  b.add(cyl(0.32, 1.8, 14), M.grey, -3.0, 0.7, -0.45, 0, 0, PI / 2);

  for (const e of [-1, 1]) {
    const x = e * L2;
    b.add(box(0.12, 2.25, 1.32), M.dark, x + e * 0.05, 2.34, 0);
    b.add(box(0.42, 2.02, 1.06), M.black, x + e * 0.24, 2.34, 0);
    const eb = new Batch(); addBuffers(eb, 0, { white: false }); addCBC(eb, 0, { reach: 0.45 });
    const eg = new THREE.Group(); eg.position.x = x; if (e < 0) eg.rotation.y = PI; eb.build(eg); body.add(eg);
  }
  b.build(body);

  sideDecal(body, textDecal('भारतीय रेल', `800 84px ${FONT.dev}`, lv.text, 0.22), 0, 1.68, W2 + 0.008);
  sideDecal(body, textDecal(code, `700 95px ${FONT.bar}`, lv.text, 0.22), -7.6, 1.68, W2 + 0.008);
  sideDecal(body, textDecal(lv.zoneEn + '  DEMU', `700 72px ${FONT.bar}`, lv.text, 0.16), 7.6, 1.68, W2 + 0.008);

  const bogies = [{ ...bogieICF(), x: 7.5 }, { ...bogieICF(), x: -7.5 }];
  const v = makeVehicle({ group, body, bogies, length: 23.4, mass: 42, kind: 'coach', name: 'DEMU TC', height: yTop });
  v.decals = collectDecals(body);
  v.doors = [-5.4, 5.4];
  return v;
}
