// Diesel-Electric Multiple Unit (DEMU): Driving Motor Car (DMC, 23,540 mm) and Trailer Coach (TC, 22,860 mm).
// Body, doors, windows, roof and front come from the commuter kit (emu.js); drawn after photographs of units at Nizamabad, Jaynagar and Jalna.
import { THREE, V3, PI, Batch, box, cyl, panel, FONT } from '../lib/util.js';
import { M } from '../lib/materials.js';
import { bogieICF, bogieBoBo } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { roofMaterial } from './roof.js';
import { W, Y0, EAVE, TOP, K, windowUnit, doorway, louvres, crewDoor, carBody, carDetails, carEnd, cabFront, lettering } from './emu.js';

const fill = (g, Y, w, list) => { for (const [a, b, c] of list) { g.fillStyle = c; g.fillRect(0, Y(b), w, Y(a) - Y(b)); } };
const vee = (g, U, Y, y, d, t, c) => { g.fillStyle = c; g.beginPath(); for (const [z, q] of [[-W, y + t], [0, y - d + t], [W, y + t], [W, y - t], [0, y - d - t], [-W, y - t]]) g.lineTo(U(z), Y(q)); g.fill(); };
const RED = '#931d27', NAVY = '#222648', WHITE = '#d8d8d2', CREAM = '#d9cda4', BLUE = '#14305f', GOLD = '#cf9f1e';
export const DEMU_LIVERIES = {
  redblue: { name: 'Red, blue and white (classic DEMU)', text: WHITE, frame: '#b3b8b9', zone: 'SCR', number: '15057', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, 1.76, RED], [1.76, 2.06, WHITE], [2.06, 3.04, NAVY], [3.04, EAVE, RED]]), nose: (g, X, Y, w) => { g.fillStyle = RED; g.fillRect(X(9.0), 0, w, Y(2.06)); }, front: (g, U, Y, w, h) => { g.fillStyle = RED; g.fillRect(0, 0, w, h); fill(g, Y, w, [[1.76, 2.06, WHITE]]); }, ink: WHITE },
  bluecream: { name: 'Navy blue and cream', text: CREAM, frame: '#aab0b2', zone: 'NR', number: '15028', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, EAVE, BLUE], [2.12, 3.06, CREAM]]), nose: (g, X, Y, w) => { g.fillStyle = BLUE; g.fillRect(X(3.2), Y(3.06), w, Y(2.12) - Y(3.06)); g.fillStyle = CREAM; g.fillRect(X(3.2), Y(2.12), w, Y(1.96) - Y(2.12)); g.fillStyle = GOLD; g.fillRect(X(10.0), 0, w, Y(1.96)); }, front: (g, U, Y, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); fill(g, Y, w, [[Y0, 2.3, BLUE]]); vee(g, U, Y, 2.1, 0.46, 0.1, CREAM); vee(g, U, Y, 1.84, 0.46, 0.09, GOLD); }, ink: CREAM },
  creamblue: { name: 'Cream and navy blue (Western Railway)', text: BLUE, frame: '#aab0b2', zone: 'WR', number: '15042', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, 2.1, BLUE], [2.1, EAVE, CREAM]]), nose: (g, X, Y, w) => { g.fillStyle = GOLD; g.fillRect(X(9.9), 0, w, Y(2.1)); }, front: (g, U, Y, w, h) => { g.fillStyle = GOLD; g.fillRect(0, 0, w, h); fill(g, Y, w, [[Y0, 2.2, BLUE]]); vee(g, U, Y, 2.0, 0.42, 0.1, CREAM); }, ink: CREAM },
};
const LD = 11.77, LT = 11.43, SLOPE = 0.26, rake = (y) => (y > 2.2 ? (y - 2.2) * SLOPE : 0), specs = new Map(), frames = new Map();
function look(id, driving) {
  const k = id + driving; if (!specs.has(k)) { const lv = DEMU_LIVERIES[id]; specs.set(k, { L: driving ? LD : LT, driving, rake, side: (g, X, Y, w) => { lv.side(g, X, Y, w); if (driving) lv.nose(g, X, Y, w); }, front: lv.front }); if (!frames.has(id)) frames.set(id, new THREE.MeshStandardMaterial({ color: lv.frame, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide })); }
  return [specs.get(k), frames.get(id)];
}

export function buildDEMUCar(kind = 'TC', liveryId = 'redblue', code = 'C1', rearCab = false) {
  const id = DEMU_LIVERIES[liveryId] ? liveryId : 'redblue', lv = DEMU_LIVERIES[id], driving = kind === 'DMC', [spec, frame] = look(id, driving), L = spec.L;
  const group = new THREE.Group(), body = new THREE.Group(), H = new THREE.Group(), b = new Batch(); group.add(body); body.add(H);
  const { fx, form } = carBody(H, spec), doors = driving ? [-8.2, -2.2] : [-5.4, 5.4], roof = roofMaterial(0xb9bdbd);
  const wins = driving ? [-10.95, -9.75, -6.6, -5.45, -4.3, -0.6, 0.55] : [-10.6, -9.45, -8.3, -7.15, -3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6, 7.15, 8.3, 9.45, 10.6];
  carDetails(b, L, form, driving ? { to: 9.9, vents: 7, boxes: [[-4.4, 1.5, 0.56], [-2.4, 1.6, 0.6]] } : {});
  for (const s of [-1, 1]) {
    wins.forEach((x, i) => windowUnit(b, s, x, i, frame)); for (const x of doors) doorway(b, s, x, frame);
    if (!driving) continue;
    // engine room: radiator behind its lattice, louvred doors, crew door in between
    const z = s * W; b.add(box(2.3, 0.98, 0.02), M.rubber, 2.65, 2.56, z + s * 0.004); b.add(box(2.2, 0.88, 0.02), M.black, 2.65, 2.56, z + s * 0.01); for (let i = 0; i <= 22; i++) b.add(box(0.022, 0.88, 0.022), K.box, 1.55 + i * 0.1, 2.56, z + s * 0.022); for (let k = 0; k <= 8; k++) b.add(box(2.2, 0.022, 0.02), K.box, 2.65, 2.12 + k * 0.11, z + s * 0.026);
    crewDoor(b, s, 4.55, frame); for (const x of [5.55, 6.25]) { louvres(b, s, x, 2.62, 0.5, 0.62, 7, M.dark, K.dusty); louvres(b, s, x, 1.52, 0.5, 0.34, 4, M.dark, K.dusty); } louvres(b, s, 7.75, 2.56, 1.5, 0.94, 11, M.dark, K.dusty); louvres(b, s, 7.75, 1.52, 1.5, 0.34, 4, M.dark, K.dusty);
    crewDoor(b, s, 9.45, frame); b.add(panel(0.8, 0.84, 0.1), frame, 10.5, 2.64, z + s * 0.006, 0, s > 0 ? 0 : PI); b.add(panel(0.68, 0.72, 0.07), M.glass, 10.5, 2.64, z + s * 0.013, 0, s > 0 ? 0 : PI); b.add(box(0.7, 0.025, 0.02), frame, 10.5, 2.66, z + s * 0.018);
    b.add(box(3.6, 0.62, 0.9), K.box, 2.4, 0.66, s * 0.92); for (const x of [1.0, 2.4, 3.8]) b.add(box(0.05, 0.66, 0.94), K.dusty, x, 0.66, s * 0.92); b.add(cyl(0.05, 0.08, 10), M.steel, 3.4, 0.92, s * 1.38, PI / 2); // fuel tank
  }
  if (driving) {
    for (const x of [2.0, 3.35]) { // radiator fans under their guards
      b.add(box(1.24, 0.08, 1.34), roof, x, TOP + 0.0, 0); b.add(cyl(0.54, 0.09, 28), K.box, x, TOP + 0.06, 0); b.add(cyl(0.5, 0.02, 28), M.black, x, TOP + 0.105, 0);
      for (let k = 0; k < 6; k++) b.add(box(0.98, 0.014, 0.03), K.wire, x, TOP + 0.125, 0, 0, k * PI / 6); for (const r of [0.2, 0.36, 0.5]) b.add(new THREE.TorusGeometry(r, 0.012, 5, 26), K.wire, x, TOP + 0.13, 0, PI / 2); b.add(cyl(0.09, 0.05, 14), K.box, x, TOP + 0.13, 0);
    }
    b.add(box(0.62, 0.2, 0.34), M.dark, 5.3, TOP + 0.08, 0); b.add(box(0.5, 0.02, 0.22), M.black, 5.3, TOP + 0.19, 0); // exhaust
    b.add(box(1.7, 0.3, 1.3), roof, 7.5, TOP + 0.1, 0); b.add(box(1.78, 0.04, 1.38), roof, 7.5, TOP + 0.26, 0); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.add(box(1.5, 0.025, 0.02), M.dark, 7.5, TOP + 0.03 + k * 0.055, s * 0.655); for (const x of [-3.5, -7.2]) b.add(box(0.8, 0.05, 0.7), roof, x, TOP + 0.01, 0);
    carEnd(b, H, L, -1, form);
    cabFront(b, H, L, fx, SLOPE, rearCab, { screens: [[0, 2.36]], sy: 2.86, sh: 0.8, sign: ['DEMU', 3.52, 1.3, 0.2], lamps: { y: 2.18, z: 0.98 }, head: 'oval', headY: 2.18, frame, text: [[lv.number, 2.36, 0.98, 0.17, lv.ink], ['DEMU', 2.36, -0.98, 0.17, lv.ink]] });
    for (let k = 0; k < 7; k++) b.add(box(0.03, 0.022, 0.78), M.dark, L + 0.012, 1.6 + k * 0.045, 0); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) b.add(box(0.03, 0.022, 0.5), M.dark, L + 0.012, 1.6 + k * 0.045, s * 0.96);
  } else for (const e of [-1, 1]) carEnd(b, H, L, e, form);
  b.build(H);
  lettering(H, driving ? [['भारतीय रेल', FONT.dev, -4.6, 1.5, 0.2, lv.text === BLUE ? CREAM : lv.text], [lv.number, FONT.bar, 0.2, 1.5, 0.2, lv.text === BLUE ? CREAM : lv.text]] : [['भारतीय रेल', FONT.dev, 0, 1.5, 0.2, lv.text === BLUE ? CREAM : lv.text], [code, FONT.bar, -8.2, 1.5, 0.22, lv.text === BLUE ? CREAM : lv.text], [lv.zone + '  DEMU', FONT.bar, 8.2, 1.5, 0.17, lv.text === BLUE ? CREAM : lv.text]]);
  const bogies = driving ? [{ ...bogieBoBo({ lifeguard: 1 }), x: 8.1 }, { ...bogieICF(), x: -8.1 }] : [{ ...bogieICF(), x: 7.5 }, { ...bogieICF(), x: -7.5 }];
  const v = makeVehicle({ group, body, bogies, length: driving ? 24.1 : 23.4, mass: driving ? 64 : 42, kind: 'coach', name: 'DEMU ' + kind, cab: driving && !rearCab ? { x: 10.6, y: 2.95 } : null, height: TOP });
  v.decals = collectDecals(body); v.doors = doors;
  if (driving) v.exhaust = new V3(rearCab ? -5.3 : 5.3, TOP + 0.25, 0);
  if (rearCab) { v.orientation = -1; H.rotation.y = PI; v.doors = v.doors.map((d) => -d); }
  return v;
}
