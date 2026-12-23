// 3-Phase Mainline Electric Multiple Unit (MEMU) commuter car: Driving Motor Coach (DMC), Motor Coach (MC), Trailer Coach (TC).
// Uses a smooth lofted raked cab end matching the ICF roof curve (no protruding square cab box).
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, textDecal, sideDecal, FONT, lerp } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell, prismShell } from '../lib/shell.js';
import { bogieICF, makePantograph, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

export const MEMU_LIVERIES = {
  nr: { name: '3-Phase Yellow & Blue MEMU', base: '#e9ecef', band: '#f5b81d', acc: '#1a3f8a', skirt: '#2f343a', text: '#1a3f8a', roof: '#c4cbd1' },
  cr: { name: 'Mumbai Suburban Purple & White', base: '#f0eef2', band: '#6c2d7c', acc: '#4f1e5d', skirt: '#30343a', text: '#ffffff', roof: '#c4cbd1' },
};

function memuRows(W2 = 1.625, y0 = 1.15, yTop = 4.0) {
  const rows = [];
  for (let i = 0; i <= 10; i++) rows.push([lerp(y0, 3.25, i / 10), W2]);
  for (let i = 1; i <= 16; i++) {
    const ph = (i / 16) * (PI / 2);
    rows.push([3.25 + (yTop - 3.25) * Math.sin(ph), W2 * Math.cos(ph)]);
  }
  return rows;
}

function memuProfile() {
  const right = [], W2 = 1.625;
  right.push([W2 - 0.04, 1.15]);
  for (let i = 0; i <= 10; i++) right.push([W2, lerp(1.2, 3.25, i / 10)]);
  for (let i = 1; i <= 22; i++) { const ph = i / 22 * PI / 2; right.push([W2 * Math.cos(ph), 3.25 + 0.75 * Math.sin(ph)]); }
  const left = right.slice(0, -1).map(([z, y]) => [-z, y]);
  return [...left, ...right.slice().reverse()];
}

let MEMU_SHELL = null;
function getShell() {
  if (!MEMU_SHELL) {
    MEMU_SHELL = prismShell(memuProfile(), -10.67, 10.67, 1.15, 4.0);
    for (const g of MEMU_SHELL) g.userData.shared = true;
  }
  return MEMU_SHELL;
}

export function buildMEMUCar(kind = 'TC', liveryId = 'nr', code = 'C1', rearCab = false) {
  const lv = MEMU_LIVERIES[liveryId] || MEMU_LIVERIES.nr;
  const W2 = 1.625, L2 = 10.67, y0 = 1.15, yTop = 4.0;
  const group = new THREE.Group(), body = new THREE.Group(), H = new THREE.Group();
  group.add(body); body.add(H);
  const driving = kind === 'DMC';

  const sideMat = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [
      [y0, 1.28, lv.skirt],
      [1.28, 2.02, lv.acc],
      [2.02, 2.18, lv.band],
      [3.12, 3.30, lv.acc],
      [3.38, yTop, lv.roof],
    ]);
  }, { clearcoat: 0.35, rough: 0.42, cache: !driving });

  const b = new Batch();
  b.add(box(21.2, 0.22, 2.9), M.dark, 0, 1.06, 0);

  let fx = () => L2;
  const slope = 0.24, yRake = 2.25;
  if (driving) {
    const rake = (y) => (y > yRake ? (y - yRake) * slope : 0);
    const sh = locoShell({ L2, W2, y0, yTop, r: 0.75, rc: 0.20, rf: 0.18, rake, rakeRear: false, capUV: true, rows: memuRows(W2, y0, yTop), nL: 10 });
    fx = sh.fx;
    const capMat = liveryMaterial(y0, yTop, (g, w, h, Y) => {
      bands(g, w, Y, lv.base, [
        [y0, 1.28, lv.skirt],
        [1.28, 2.15, lv.band],
        [2.15, 3.35, '#1d2229'],
        [3.35, yTop, lv.roof],
      ]);
    }, { clearcoat: 0.35, rough: 0.42 });
    [sideMat, capMat, sideMat].forEach((m, idx) => {
      const mesh = new THREE.Mesh(sh.geos[idx], m);
      mesh.castShadow = mesh.receiveShadow = true;
      H.add(mesh);
    });
  } else {
    for (const g of getShell()) { const m = new THREE.Mesh(g, sideMat); m.castShadow = m.receiveShadow = true; H.add(m); }
  }

  // Double commuter sliding doors & barred windows
  const doorXs = [-7.2, 0, 7.2];
  const winGroups = [[-9.4, -8.3], [-5.8, -1.4], [1.4, 5.8], [8.3, 9.4]];
  for (const s of [-1, 1]) {
    const z = s * W2, ry = s > 0 ? 0 : PI;
    for (const dx of doorXs) {
      if (driving && dx > 7) continue;
      b.add(box(1.5, 1.98, 0.03), M.steel, dx, 2.24, z + s * 0.005);
      b.add(box(0.02, 1.98, 0.04), M.black, dx, 2.24, z + s * 0.012);
      for (const dw of [-0.36, 0.36]) b.add(panel(0.46, 0.62, 0.04), M.glassLit, dx + dw, 2.66, z + s * 0.012, 0, ry);
    }
    for (const [xa, xb] of winGroups) {
      if (driving && xa > 7) continue;
      const n = xb - xa > 3 ? 4 : 1;
      for (let i = 0; i < n; i++) {
        const x = n === 1 ? (xa + xb) / 2 : lerp(xa + 0.4, xb - 0.4, i / (n - 1));
        b.add(panel(0.95, 0.7, 0.05), M.rubber, x, 2.62, z + s * 0.003, 0, ry);
        b.add(panel(0.88, 0.64, 0.04), M.glassLit, x, 2.62, z + s * 0.006, 0, ry);
        for (let k = 1; k <= 4; k++) b.add(box(0.84, 0.014, 0.012), M.steel, x, 2.3 + k * 0.13, z + s * 0.014);
      }
    }
    b.add(cyl(0.022, 20.5, 8), M.black, 0, 0.98, s * 1.25, 0, 0, PI / 2);
  }

  b.add(box(4.2, 0.55, 2.2), M.dark, -1.8, 0.72, 0);
  b.add(box(2.6, 0.50, 2.0), M.grey, 3.2, 0.74, 0);

  if (kind === 'MC' || kind === 'DMC') {
    for (const x of [-4.5, 4.5]) b.add(box(2.4, 0.20, 1.7), M.roofGrey, x, yTop - 0.02, 0);
  } else {
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.add(cyl(0.11, 0.16, 10, 0.16), M.roofGrey, -7.8 + i * 2.2, 3.92, s * 0.85);
  }

  // Smooth raked cab nose details matching the lofted shell
  if (driving) {
    const a = Math.atan(slope), yc = 2.86, hW = 0.64 / Math.cos(a);
    for (const z of [-0.62, 0.62]) {
      const wg = new THREE.Group(); wg.position.set(fx(yc), yc, z); wg.rotation.z = a; H.add(wg);
      const wb = new Batch();
      wb.add(panel(0.92, hW + 0.06, 0.08), M.rubber, 0.004, 0, 0, 0, PI / 2);
      wb.add(panel(0.86, hW, 0.06), M.glass, 0.008, 0, 0, 0, PI / 2);
      wb.add(frameGeo(0.90, hW + 0.04, 0.07, 0.035, 0.025), M.steel, 0.04, 0, 0, 0, PI / 2);
      for (let i = 0; i < 11; i++) wb.add(box(0.012, hW - 0.02, 0.012), M.steel, 0.055, 0, -0.38 + i * 0.76 / 10);
      wb.rod(new V3(0.02, -hW / 2 + 0.05, z > 0 ? -0.3 : 0.3), new V3(0.02, hW / 2 - 0.1, z > 0 ? -0.08 : 0.08), 0.008, M.black, 6);
      wb.build(wg);
    }
    const xLed = fx(3.46);
    b.add(box(0.08, 0.22, 1.24), M.black, xLed + 0.03, 3.46, 0);
    const dest = textDecal('LOCAL  MEMU', `700 72px ${FONT.bar}`, '#ffb22e', 0.14);
    dest.position.set(xLed + 0.08, 3.46, 0); dest.rotation.y = PI / 2; H.add(dest);

    const xTop = fx(3.76);
    b.add(box(0.10, 0.20, 0.36), M.dark, xTop + 0.04, 3.76, 0);
    b.add(cyl(0.07, 0.03, 16), rearCab ? M.black : M.lens, xTop + 0.09, 3.76, 0, 0, 0, PI / 2);
    for (const z of [-0.95, 0.95]) {
      b.add(box(0.06, 0.20, 0.34), M.dark, fx(1.85) + 0.02, 1.85, z);
      b.add(cyl(0.05, 0.02, 14), rearCab ? M.black : M.lens, fx(1.85) + 0.05, 1.85, z - 0.08, 0, 0, PI / 2);
      b.add(cyl(0.05, 0.02, 14), rearCab ? M.lensRed : M.lens, fx(1.85) + 0.05, 1.85, z + 0.08, 0, 0, PI / 2);
    }
    for (const s of [-1, 1]) {
      b.add(panel(0.60, 0.62, 0.05), M.glass, 9.25, 2.84, s * W2 + s * 0.01, 0, s > 0 ? 0 : PI);
    }
    b.add(box(0.45, 0.46, 3.0), M.dark, L2 - 0.16, 1.04, 0);
    const eb = new Batch(); addBuffers(eb, 0, { white: false }); addCBC(eb, 0); addHoses(eb, 0.02);
    const eg = new THREE.Group(); eg.position.x = L2 + 0.04; eb.build(eg); H.add(eg);
    b.add(box(0.16, 0.10, 2.7), M.dark, L2 + 0.08, 0.36, 0);
    for (let i = -7; i <= 7; i++) b.add(box(0.08, 0.46, 0.04), M.dark, L2 + 0.10, 0.58, i * 0.17);
  }

  for (const e of [-1, 1]) {
    if (driving && e > 0) continue;
    const x = e * L2;
    b.add(box(0.14, 2.25, 1.32), M.dark, x + e * 0.06, 2.35, 0);
    b.add(box(0.45, 2.0, 1.05), M.black, x + e * 0.28, 2.35, 0);
  }
  b.build(H);

  sideDecal(H, textDecal('भारतीय रेल   MEMU', `800 86px ${FONT.dev}`, lv.text, 0.24), -3.2, 1.66, W2 + 0.005);
  sideDecal(H, textDecal(code, `700 95px ${FONT.bar}`, lv.text, 0.24), 4.0, 1.66, W2 + 0.005);

  const pantos = [];
  if (kind === 'MC') {
    const p = makePantograph(yTop); p.group.position.x = 0; p.target = 1; p.set(1);
    H.add(p.group); pantos.push(p);
  }

  const bogies = [{ ...bogieICF(), x: 7.39 }, { ...bogieICF(), x: -7.39 }];
  const v = makeVehicle({ group, body, bogies, pantos, length: 22.3, mass: kind === 'DMC' || kind === 'MC' ? 56 : 44, kind: 'coach', name: 'MEMU ' + kind, cab: driving && !rearCab ? { x: 10.0, y: 2.86 } : null });
  v.decals = collectDecals(body);
  v.doors = [-7.2, 0, 7.2];
  if (rearCab) { v.orientation = -1; H.rotation.y = PI; v.doors = v.doors.map((d) => -d); }
  return v;
}
