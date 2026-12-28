// Mainline Electric Multiple Unit (MEMU): Driving Motor Coach (DMC), Motor Coach (MC), Trailer Coach (TC).
// Body, doors, windows, roof and front come from the commuter kit (emu.js); drawn after photographs of units at Marripalem, Paravur and Kolkata.
import { THREE, PI, Batch, box, cyl, panel, FONT } from '../lib/util.js';
import { M } from '../lib/materials.js';
import { bogieICF, makePantograph } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { roofMaterial } from './roof.js';
import { W, Y0, EAVE, TOP, K, windowUnit, doorway, louvres, crewDoor, carBody, carDetails, carEnd, cabFront, highVoltage, lettering } from './emu.js';

const fill = (g, Y, w, list) => { for (const [a, b, c] of list) { g.fillStyle = c; g.fillRect(0, Y(b), w, Y(a) - Y(b)); } };
const vee = (g, U, Y, top, tip, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(U(-W), Y(top)); g.lineTo(U(0), Y(tip)); g.lineTo(U(W), Y(top)); g.lineTo(U(W), Y(Y0)); g.lineTo(U(-W), Y(Y0)); g.fill(); };
const CREAM = '#cfc194', GREEN = '#1a4a37';
export const MEMU_LIVERIES = {
  green: { name: 'Green and cream (classic MEMU)', text: '#ece6cf', frame: '#a9aeae', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, 2.98, GREEN], [2.98, EAVE, CREAM]]), nose: (g, X, Y, w) => { g.fillStyle = CREAM; g.fillRect(X(9.15), 0, w, Y(2.98)); }, front: (g, U, Y, w, h) => { g.fillStyle = CREAM; g.fillRect(0, 0, w, h); vee(g, U, Y, 2.98, 1.62, GREEN); } },
  nr: { name: 'Silver, blue and yellow (three-phase)', text: '#1a3f8a', frame: '#b7bcbd', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, EAVE, '#a3aaae'], [Y0, 1.98, '#1b3d8c'], [3.12, 3.22, '#24458c']]), nose: (g, X, Y, w) => { g.fillStyle = '#a3aaae'; g.fillRect(X(9.3), 0, w, Y(EAVE)); g.fillStyle = '#c99e1c'; g.fillRect(X(10.35), 0, w, Y(1.98)); }, front: (g, U, Y, w, h) => { g.fillStyle = '#c99e1c'; g.fillRect(0, 0, w, h); fill(g, Y, w, [[1.98, 2.24, '#2b2e30'], [Y0, 1.6, '#1b3d8c']]); } },
  cr: { name: 'White and purple (Mumbai)', text: '#ffffff', frame: '#b4b6ba', side: (g, X, Y, w) => fill(g, Y, w, [[Y0, EAVE, '#cfcdd2'], [Y0, 2.02, '#57225f'], [2.02, 2.1, '#8d4a9a'], [3.1, EAVE, '#57225f']]), nose: (g, X, Y, w) => { g.fillStyle = '#57225f'; g.fillRect(X(9.6), 0, w, Y(EAVE)); }, front: (g, U, Y, w, h) => { g.fillStyle = '#cfcdd2'; g.fillRect(0, 0, w, h); vee(g, U, Y, 2.9, 1.7, '#57225f'); fill(g, Y, w, [[3.45, TOP, '#57225f']]); } },
};
const L = 10.67, SLOPE = 0.2, rake = (y) => (y > 2.25 ? (y - 2.25) * SLOPE : 0), specs = new Map(), frames = new Map();
function look(id, driving) {
  const k = id + driving; if (!specs.has(k)) { const lv = MEMU_LIVERIES[id]; specs.set(k, { L, driving, rake, side: (g, X, Y, w) => { lv.side(g, X, Y, w); if (driving) lv.nose(g, X, Y, w); }, front: lv.front }); if (!frames.has(id)) frames.set(id, new THREE.MeshStandardMaterial({ color: lv.frame, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide })); }
  return [specs.get(k), frames.get(id)];
}

export function buildMEMUCar(kind = 'TC', liveryId = 'green', code = 'C1', rearCab = false) {
  const id = MEMU_LIVERIES[liveryId] ? liveryId : 'green', lv = MEMU_LIVERIES[id], driving = kind === 'DMC', motor = driving || kind === 'MC', [spec, frame] = look(id, driving);
  const group = new THREE.Group(), body = new THREE.Group(), H = new THREE.Group(), b = new Batch(), pantos = []; group.add(body); body.add(H);
  const { fx, form } = carBody(H, spec), doors = driving ? [-7.2, -0.9, 4.1] : [-7.2, 0, 7.2];
  const wins = driving ? [-10.0, -8.9, -5.75, -4.7, -3.65, -2.6, 0.6, 1.65, 2.7] : [-9.95, -8.85, -5.7, -4.6, -3.5, -2.4, -1.3, 1.3, 2.4, 3.5, 4.6, 5.7, 8.85, 9.95];
  carDetails(b, L, form, driving ? { to: 9.1, boxes: [[-4.2, 1.6, 0.56], [-2.1, 2.0, 0.66], [0.4, 2.3, 0.62], [3.0, 1.9, 0.66], [4.75, 1.0, 0.5]] } : {});
  for (const s of [-1, 1]) {
    wins.forEach((x, i) => windowUnit(b, s, x, i, frame)); for (const x of doors) doorway(b, s, x, frame);
    if (driving) { louvres(b, s, 6.35, 2.62, 1.7, 0.84, 9); louvres(b, s, 6.35, 1.72, 1.7, 0.5, 5); crewDoor(b, s, 8.15, frame); b.add(panel(0.78, 0.82, 0.1), frame, 9.35, 2.62, s * (W + 0.006), 0, s > 0 ? 0 : PI); b.add(panel(0.66, 0.7, 0.07), M.glass, 9.35, 2.62, s * (W + 0.013), 0, s > 0 ? 0 : PI); b.add(box(0.02, 0.7, 0.02), frame, 9.35, 2.62, s * (W + 0.018)); }
  }
  const roof = roofMaterial(0xb9bdbd);
  if (kind === 'MC') {
    b.add(box(2.4, 0.22, 1.5), roof, -3.2, TOP + 0.02, 0); b.add(box(2.46, 0.03, 1.56), roof, -3.2, TOP + 0.14, 0); for (let i = -4; i <= 4; i++) b.add(box(0.03, 0.1, 1.52), M.dark, -3.2 + i * 0.25, TOP + 0.04, 0); // resistors under a cover
    highVoltage(b, -1.7, 1.0, 0.62); b.add(cyl(0.12, 0.34, 14), K.porcelain, 1.5, TOP + 0.14, 0.62); b.add(box(3.0, 0.03, 1.3), roof, 0, TOP + 0.0, 0);
    const p = makePantograph(TOP, { armMat: K.wire, headMat: K.wire, hornMat: K.wire, insulMat: K.porcelain }); p.target = 1; p.set(1); H.add(p.group); pantos.push(p);
  } else if (driving) for (const x of [2.0, 5.6]) { b.add(box(1.7, 0.18, 1.3), roof, x, TOP + 0.02, 0); b.add(box(1.76, 0.03, 1.36), roof, x, TOP + 0.12, 0); for (let i = -3; i <= 3; i++) b.add(box(0.03, 0.08, 1.32), M.dark, x + i * 0.22, TOP + 0.04, 0); }
  carEnd(b, H, L, -1, form); if (!driving) carEnd(b, H, L, 1, form);
  else {
    cabFront(b, H, L, fx, SLOPE, rearCab, { screens: [[-0.66, 1.06], [0.66, 1.06]], sy: 2.82, sh: 0.76, bars: true, sign: ['MEMU', 3.36, 0.9, 0.14], lamps: { y: 1.98, z: 1.12 }, head: 'round', headY: 3.66, frame, text: [[code === 'C1' ? 'MC' : 'MC', 1.72, 0.62, 0.24, id === 'nr' ? '#f3e7b8' : '#f1ecd9'], ['23', 1.72, -0.62, 0.24, id === 'nr' ? '#f3e7b8' : '#f1ecd9']] });
    b.add(cyl(0.1, 0.05, 20), M.lensRed, L + 0.02, 2.02, 0, 0, 0, PI / 2); b.add(cyl(0.16, 0.02, 26), M.yellow, L + 0.012, 1.66, 0, 0, 0, PI / 2); b.add(cyl(0.115, 0.03, 26), M.stripe, L + 0.016, 1.66, 0, 0, 0, PI / 2); b.add(cyl(0.06, 0.04, 20), M.white, L + 0.02, 1.66, 0, 0, 0, PI / 2);
  }
  b.build(H);
  lettering(H, [['भारतीय रेल', FONT.dev, driving ? -3.9 : -3.5, 1.72, 0.2, lv.text], [code, FONT.bar, driving ? 1.7 : 3.5, 1.72, 0.24, lv.text]]);
  const bogies = [{ ...bogieICF(), x: 7.39 }, { ...bogieICF(), x: -7.39 }];
  const v = makeVehicle({ group, body, bogies, pantos, length: 22.3, mass: motor ? 56 : 44, kind: 'coach', name: 'MEMU ' + kind, cab: driving && !rearCab ? { x: 10.0, y: 2.86 } : null });
  v.decals = collectDecals(body); v.doors = doors;
  if (rearCab) { v.orientation = -1; H.rotation.y = PI; v.doors = v.doors.map((d) => -d); }
  return v;
}
