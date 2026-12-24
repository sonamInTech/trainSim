// WAP-7 / WAP-7HS driving cab, inside, after the supplied drawing: grey painted steel, two raked windscreens behind their cage
// bars, roller blinds, the straight desk with three instrument boxes on the driver's side (four pressure gauges; meters, lamps,
// switches and emergency push; fault display with speaker), speed indicator on the pillar, brake handles, throttle, wiper motor and
// the assistant's box on the right, two fans, two seats. Everything is live and worked by touch like the Vande Bharat desk.
// Same axes as the locomotive body: x forward, y up, z right; the driver sits on the left. Shared parts: cabKit.js.
import { THREE, V3, PI, Batch, box, cyl, FONT, canvasTex, frameGeo, shapeFrom, rrect, extrude, clamp, lerp } from '../lib/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cabKit, C, INK, RED, YEL, GRN, BLU, WHT } from './cabKit.js';

const FLOOR = 1.92, DESK = 2.66, FRONT = 8.72, BANKX = 9.1, CEIL = 3.82, REAR = 6.95, SIDE = 1.5, EAVE = 3.6, MID = 3.27, ZW = 0.615;
const GREY = C('#92979a'), PALE = C('#a3a8aa'), SHADE = C('#7a7f82'), STEEL = C('#8d9294'), BLACK = '#1c1e21';

// fx(y): foremost point of the outer skin at height y; slope: lean of the front (metres back per metre up)
export function buildWAPCab({ fx, slope }) {
  const kit = cabKit('wapCab', BLACK), { root, b, live, std, MAT, surf, mesh, frame, use, put, at, print, say, plate, face, push, mushroom, gauge, screenAt, lever, spin, hit, rainGlass } = kit;
  const wallX = (y) => fx(2.2) - slope * Math.max(0, y - 2.2) - 0.075, lean = Math.atan(slope), P = MAT.plain;
  const slab = (w, h, d, x, y, z, c = GREY, rx = 0, ry = 0, rz = 0) => b.add(box(w, h, d), P, x, y, z, rx, ry, rz, 1, 1, 1, c), bolt = (x, y, z, rx = 0, rz = 0) => b.add(cyl(0.007, 0.006, 6), MAT.metal, x, y, z, rx, 0, rz);
  const hole = (w, h, r, x, y) => new THREE.Path(rrect(w, h, r).getPoints(6).map((p) => new THREE.Vector2(p.x + x, p.y + y)));

  /* ------------------------------------------------ steel shell ------------------------------------------------ */
  const WALL = frame(wallX(MID), MID, 0, 0, 1, PI / 2 + lean), k = Math.cos(lean), GW = 0.97, GH = 0.71; use(WALL);
  { const sh = shapeFrom([[-SIDE, (2.5 - MID) / k], [SIDE, (2.5 - MID) / k], [SIDE, (CEIL + 0.03 - MID) / k], [-SIDE, (CEIL + 0.03 - MID) / k]]); for (const s of [-1, 1]) sh.holes.push(hole(GW, GH, 0.1, s * ZW, 0)); put(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }), P, 0, 0, -0.05, GREY); }
  for (const s of [-1, 1]) { // seal, cage outside, blind
    put(frameGeo(GW + 0.05, GH + 0.05, 0.12, 0.03, 0.02), P, s * ZW, 0, -0.004, INK); put(frameGeo(GW + 0.13, GH + 0.13, 0.16, 0.04, 0.012), P, s * ZW, 0, -0.004, PALE);
    for (let i = 1; i < 17; i++) put(box(0.006, 0.8, 0.006), P, s * ZW - 0.565 + (i * 1.13) / 17, 0, -0.15, C('#3b3e42')); for (const y of [-0.27, 0.27]) put(box(1.13, 0.009, 0.009), P, s * ZW, y, -0.158, C('#3b3e42'));
    put(box(0.98, 0.045, 0.06), P, s * ZW, 0.385, 0.045, PALE); for (const e of [-1, 1]) put(box(0.022, 0.06, 0.075), MAT.metal, s * ZW + e * 0.5, 0.385, 0.04, null); put(box(0.93, 0.1, 0.004), P, s * ZW, 0.315, 0.034, C('#5d5f64')); put(cyl(0.0085, 0.95, 8), P, s * ZW, 0.262, 0.035, C('#77797d'), 0, 0, PI / 2); put(new THREE.TorusGeometry(0.011, 0.0025, 6, 14), MAT.metal, s * ZW, 0.238, 0.035, null);
    for (const x of [-0.47, 0.47]) for (const y of [-0.42]) put(cyl(0.007, 0.006, 6), MAT.metal, s * ZW + x, y, 0.002, null, PI / 2);
  }
  // pillar between the windscreens, wider under the roof, with the speed indicator
  put(box(0.2, 0.86, 0.035), P, 0, -0.27, 0.016, PALE); put(extrude([[-0.1, 0], [0.1, 0], [0.14, 0.3], [-0.14, 0.3]], 0.1, 0.004), P, 0, 0.27, 0.0, PALE);
  slab(0.03, 0.66, 2 * SIDE, 9.44, FLOOR + 0.3, 0, SHADE);
  for (const s of [-1, 1]) {
    const X0 = 8.55, dy = 3.14, sh = shapeFrom([[REAR, FLOOR - 0.03], [wallX(2.2), FLOOR - 0.03], [wallX(2.2), 2.2], [wallX(EAVE), EAVE], [REAR, EAVE]]), panes = [[[-0.43, -0.31], [-0.06, -0.31], [-0.06, 0.31], [-0.43, 0.31]], [[0.0, -0.31], [0.385, -0.31], [0.22, 0.31], [0.0, 0.31]]];
    for (const p of panes) sh.holes.push(new THREE.Path(p.map(([x, y]) => new THREE.Vector2(X0 + x, dy + y)))); sh.holes.push(hole(0.44, 0.62, 0.05, 7.45, dy)); b.add(new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: false }), P, 0, 0, s > 0 ? SIDE : -SIDE - 0.045, 0, 0, 0, 1, 1, 1, GREY);
    const zi = s * (SIDE - 0.008); for (const p of panes) for (let i = 0; i < 4; i++) { const a = p[i], c = p[(i + 1) % 4]; b.rod(new V3(X0 + a[0], dy + a[1], zi), new V3(X0 + c[0], dy + c[1], zi), 0.013, P, 6, INK); }
    for (let i = 0; i < 9; i++) { const x = -0.38 + i * 0.09, top = x > 0.22 ? 0.31 - (x - 0.22) * 3.75 : 0.31; b.rod(new V3(X0 + x, dy - 0.31, s * (SIDE + 0.09)), new V3(X0 + x, dy + top, s * (SIDE + 0.09)), 0.0045, P, 5, C('#3b3e42')); }
    slab(0.025, 0.1, 0.03, X0 - 0.03, dy - 0.03, s * (SIDE - 0.025), INK); slab(0.012, 0.035, 0.05, X0 - 0.03, dy - 0.03, s * (SIDE - 0.045), INK);
    // door, its window and handle, seams and screws of the panelling
    const zd = s * (SIDE - 0.006); for (const x of [7.1, 7.8]) slab(0.012, 1.66, 0.012, x, FLOOR + 0.83, zd, SHADE); slab(0.71, 0.012, 0.012, 7.45, FLOOR + 1.66, zd, SHADE); b.add(frameGeo(0.5, 0.68, 0.07, 0.035, 0.014), P, 7.45, dy, s > 0 ? SIDE - 0.013 : -SIDE - 0.001, 0, 0, 0, 1, 1, 1, INK); b.add(box(0.14, 0.02, 0.03), MAT.metal, 7.66, FLOOR + 0.78, s * (SIDE - 0.03)); b.add(cyl(0.014, 0.05, 10), MAT.metal, 7.71, FLOOR + 0.78, s * (SIDE - 0.02), PI / 2); b.rod(new V3(7.9, FLOOR + 0.5, s * (SIDE - 0.06)), new V3(7.9, FLOOR + 1.35, s * (SIDE - 0.06)), 0.013, MAT.metal, 8);
    slab(1.62, 0.01, 0.008, 8.72, 2.62, zd, SHADE); slab(0.01, 0.7, 0.008, 8.3, FLOOR + 0.35, zd, SHADE); for (let i = 0; i < 6; i++) { bolt(8.0 + i * 0.25, 2.6, zd, PI / 2); bolt(8.0 + i * 0.25, FLOOR + 0.12, zd, PI / 2); }
    slab(wallX(EAVE) - REAR + 0.02, 0.022, 0.375, (REAR + wallX(EAVE)) / 2 - 0.03, (EAVE + CEIL) / 2, s * 1.35, PALE, s * 0.63);
    b.rod(new V3(7.0, 3.64, s * 1.4), new V3(8.8, 3.64, s * 1.4), 0.011, MAT.metal, 7); b.rod(new V3(8.86, 3.6, s * 1.38), new V3(9.02, 3.2, s * 1.46), 0.011, MAT.metal, 7); b.rod(new V3(9.02, 3.2, s * 1.46), new V3(9.2, 2.72, s * 1.46), 0.011, MAT.metal, 7);
  }
  slab(wallX(CEIL) - REAR + 0.02, 0.025, 2.46, (wallX(CEIL) + REAR) / 2, CEIL + 0.005, 0, PALE); for (const x of [7.6, 8.25]) slab(0.012, 0.006, 2.4, x, CEIL - 0.01, 0, SHADE); for (const z of [-0.95, 0, 0.95]) for (let i = 0; i < 4; i++) bolt(7.3 + i * 0.42, CEIL - 0.011, z);
  b.rod(new V3(8.84, 3.76, -1.2), new V3(8.84, 3.76, 1.2), 0.01, MAT.metal, 7); for (const z of [-0.9, -0.3, 0.3, 0.9]) slab(0.03, 0.03, 0.02, 8.84, 3.775, z, STEEL); slab(0.08, 0.045, 0.16, 8.84, 3.76, 0.68, STEEL);
  // floor: black ribbed rubber
  { const t = canvasTex(64, 64, (g) => { g.fillStyle = '#2c2e31'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#3d4044'; for (const [x, y, r] of [[16, 16, 0.6], [48, 48, 0.6], [48, 16, -0.6], [16, 48, -0.6]]) { g.save(); g.translate(x, y); g.rotate(r); g.fillRect(-10, -2.5, 20, 5); g.restore(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 48); const m = std({ map: t, roughness: 0.85 }), o = mesh(new THREE.PlaneGeometry(2.6, 3.05), m); o.rotation.x = -PI / 2; o.position.set(8.24, FLOOR, 0); }
  // partition: door to the machine room, cubicles, extinguisher, card holder
  slab(0.05, 1.95, 3.05, REAR, FLOOR + 0.95, 0, GREY); slab(0.03, 1.72, 0.62, REAR + 0.035, FLOOR + 0.88, 0, PALE); for (const s of [-1, 1]) slab(0.02, 1.74, 0.02, REAR + 0.045, FLOOR + 0.88, s * 0.32, SHADE); b.add(box(0.02, 0.34, 0.3), MAT.gloss, REAR + 0.045, FLOOR + 1.36, 0, 0, 0, 0, 1, 1, 1, C('#22282d')); b.add(box(0.05, 0.02, 0.12), MAT.metal, REAR + 0.07, FLOOR + 0.86, 0.22);
  for (const s of [-1, 1]) { slab(0.3, 1.6, 0.66, REAR + 0.17, FLOOR + 0.8, s * 1.06, GREY); for (const y of [0.42, 1.18]) { slab(0.01, 0.7, 0.58, REAR + 0.325, FLOOR + y, s * 1.06, PALE); b.add(box(0.02, 0.08, 0.025), MAT.metal, REAR + 0.335, FLOOR + y, s * 0.83); } }
  b.add(cyl(0.06, 0.38, 14), MAT.gloss, 7.42, FLOOR + 0.24, 0.62, 0, 0, 0, 1, 1, 1, C(RED)); b.add(cyl(0.022, 0.07, 8), P, 7.42, FLOOR + 0.46, 0.62, 0, 0, 0, 1, 1, 1, INK);

  // tube lights and fans
  for (const z of [-ZW, ZW]) { const m = new THREE.MeshBasicMaterial({ color: 0xfff4dc }); m.userData.own = true; const l = mesh(new THREE.BoxGeometry(0.05, 0.018, 0.4), m); l.position.set(8.5, CEIL - 0.035, z); live.push((s) => m.color.setRGB(...(s.night ? [0.3, 0.27, 0.22] : [0.98, 0.93, 0.82]))); slab(0.1, 0.022, 0.5, 8.5, CEIL - 0.018, z, STEEL); for (const e of [-1, 1]) slab(0.075, 0.035, 0.04, 8.5, CEIL - 0.03, z + e * 0.22, SHADE); }
  for (const s of [-1, 1]) {
    const o = new THREE.Vector3(8.72, 3.55, s * 1.16), M4 = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.35, -PI / 2 - s * 0.45, 0, 'YXZ')).setPosition(o), pt = (x, y, z) => new V3(x, y, z).applyMatrix4(M4), ring = (r, z, t = 0.0022) => b.addM(new THREE.TorusGeometry(r, t, 5, 28), MAT.metal, new THREE.Matrix4().multiplyMatrices(M4, new THREE.Matrix4().makeTranslation(0, 0, z)));
    ring(0.115, 0, 0.0035); ring(0.1, 0.034); ring(0.066, 0.048); ring(0.1, -0.034); ring(0.066, -0.045); for (let i = 0; i < 18; i++) { const a = (i / 18) * PI * 2, c = Math.cos(a), n = Math.sin(a); for (const z of [1, -1]) { b.rod(pt(c * 0.115, n * 0.115, 0), pt(c * 0.1, n * 0.1, 0.034 * z), 0.0016, MAT.metal, 4); b.rod(pt(c * 0.1, n * 0.1, 0.034 * z), pt(c * 0.025, n * 0.025, 0.05 * z), 0.0016, MAT.metal, 4); } }
    b.addM(cyl(0.027, 0.012, 16), MAT.gloss, new THREE.Matrix4().multiplyMatrices(M4, new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, 0, 0.052)), C('#d9dadb')); b.addM(cyl(0.035, 0.07, 14), P, new THREE.Matrix4().multiplyMatrices(M4, new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, 0, -0.075)), C('#4a4d50')); b.rod(pt(0, 0, -0.08), new V3(o.x + 0.05, 3.72, o.z), 0.012, P, 8, C('#4a4d50')); slab(0.1, 0.02, 0.12, o.x + 0.05, 3.715, o.z, STEEL, s * 0.63);
    const g = new THREE.Group(), fb = new Batch(); for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; fb.add(new THREE.BoxGeometry(0.07, 0.055, 0.003), P, Math.cos(a) * 0.055, Math.sin(a) * 0.055, 0, 0.4 * Math.cos(a), 0.4 * Math.sin(a), a, 1, 1, 1, C('#6d7276')); } fb.build(g, { cast: false, receive: false }); g.applyMatrix4(M4); root.add(g); const q0 = g.quaternion.clone(), tw = new THREE.Quaternion(), Z = new V3(0, 0, 1); live.push((st) => g.quaternion.copy(q0).multiply(tw.setFromAxisAngle(Z, (st.t * 23) % (PI * 2))));
  }

  /* ------------------------------------------------ desk ------------------------------------------------ */
  slab(0.74, 0.03, 2.97, FRONT + 0.37, DESK - 0.015, 0, C('#7f8486')); slab(0.03, 0.1, 2.97, FRONT + 0.005, DESK - 0.052, 0, GREY); for (let i = 0; i < 8; i++) bolt(FRONT - 0.012, DESK - 0.085, -1.3 + i * 0.37, 0, PI / 2);
  slab(0.64, 0.74, 0.62, 9.1, FLOOR + 0.35, -0.02, GREY); slab(0.03, 0.05, 0.64, 8.775, FLOOR + 0.03, -0.02, SHADE); for (const s of [-1, 1]) b.add(extrude([[0, 0], [0, -0.16], [s * 0.16, 0]].map(([z, y]) => [z, y]), 0.02, 0), P, 8.8, DESK - 0.1, -0.02 + s * 0.31, 0, -PI / 2, 0, 1, 1, 1, PALE);
  use(frame(8.778, FLOOR, 0, 0, 1, PI / 2)); put(box(0.46, 0.2, 0.012), P, -0.02, 0.5, -0.002, C('#26282a')); put(frameGeo(0.48, 0.44, 0.012, 0.014, 0.014), P, -0.02, 0.4, 0, SHADE); put(box(0.45, 0.22, 0.012), P, -0.02, 0.29, 0.002, PALE); for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) put(box(0.028, 0.035, 0.014), P, -0.21 + i * 0.034, 0.44 + j * 0.045, 0.008, C('#a9b0ad')); put(box(0.21, 0.09, 0.02), P, 0.1, 0.46, 0.01, C('#1f2226')); for (let i = 0; i < 4; i++) put(box(0.21, 0.008, 0.006), P, -0.02, 0.24 + i * 0.022, 0.009, C('#606467'));
  use(frame(9.42, FLOOR, 0, 0, 1, PI / 2)); for (const x of [-0.72, -0.59, -0.46]) { put(box(0.07, 0.09, 0.012), MAT.metal, x, 0.3, 0.006, null); put(cyl(0.017, 0.014, 14), P, x, 0.285, 0.016, INK, PI / 2); }

  // instrument boxes: grey steel round a black panel
  const BANK = frame(BANKX, DESK, 0, 0, 1, 76 * PI / 180), TURN = 0.2, CBOX = frame(BANKX, DESK, -0.375, -Math.sin(TURN), Math.cos(TURN), 76 * PI / 180);
  const housing = (x, w) => { put(new RoundedBoxGeometry(w, 0.31, 0.19, 2, 0.006), P, x, 0.135, -0.093, PALE); plate(x, 0.142, w - 0.03, 0.252, C(BLACK), 0.01); };
  const labels = (x, w, list, lines) => face(print(w, 0.236, 1500, (g, W1, H1) => { const X = (v) => ((v - x) / w + 0.5) * W1, Y = (v) => (0.5 - (v - 0.142) / 0.236) * H1; list.forEach(([t, a, c, z = 10.5]) => t.split('|').forEach((q, i) => say(g, q, X(a), Y(c) + i * z, z))); if (lines) lines(g, X, Y); }), x, 0.142, 0.0085);
  // switch: a black bat lever on a small plate; on(state) flips it
  const flick = (x, y, on, up = true) => { put(box(0.021, 0.044, 0.004), P, x, y, 0.009, C('#0c0d0f')); put(cyl(0.0068, 0.008, 10), MAT.metal, x, y, 0.013, null, PI / 2); const bat = (l) => { l.add(new RoundedBoxGeometry(0.0085, 0.0085, 0.026, 2, 0.003), MAT.gloss, 0, 0, 0.016, 0, 0, 0, 1, 1, 1, C('#2b2e32')); }; if (on) { const o = lever(x, y, bat, (s) => (on(s) ? -0.55 : 0.55)); return o; } put(new RoundedBoxGeometry(0.0085, 0.0085, 0.028, 2, 0.003), MAT.gloss, x, y + (up ? 0.007 : -0.007), 0.024, C('#2b2e32'), up ? -0.5 : 0.5); };

  use(BANK);
  // left: the four pressure gauges
  housing(-1.135, 0.285); labels(-1.135, 0.24, []); const dial = (x, y, name, val) => gauge(x, y, 0.047, { bg: '#111316', fg: '#eef0f0', n: 5, max: 10, unit: 'kg/cm²', name, nc: '#ffffff' }, val);
  dial(-1.194, 0.2, 'BC', (s) => 0.38 * s.brake); dial(-1.076, 0.2, 'BP', (s) => (s.eb ? 0 : 0.5 - 0.16 * s.brake)); dial(-1.194, 0.083, 'MR', (s) => 0.92 + 0.02 * Math.sin(s.t * 0.05)); dial(-1.076, 0.083, 'FP', () => 0.6);
  // middle: meters, lamps, switches, emergency push
  const xb = -0.685; housing(xb, 0.6);
  labels(xb, 0.556, [['HORN', -0.93, 0.058], ['HEAD|LIGHT', -0.876, 0.052, 9.5], ['MARKER', -0.83, 0.052, 9.5], ['CAB', -0.79, 0.052, 9.5], ['PANTO', -0.75, 0.052, 9.5], ['VCB', -0.71, 0.052, 9.5], ['COMP', -0.67, 0.052, 9.5], ['WSP', -0.63, 0.073, 9.5], ['VCB OFF', -0.582, 0.073, 9.5], ['CRUISE', -0.534, 0.073, 9.5], ['LSAF', -0.655, 0.207, 9.5], ['LSCE', -0.613, 0.207, 9.5], ['LSVW', -0.571, 0.207, 9.5], ['LSB', -0.529, 0.207, 9.5], ['ALARM', -0.531, 0.145, 9.5], ['KEY', -0.462, 0.217, 9.5], ['EMERGENCY STOP', -0.462, 0.05, 11]]);
  const meter = (x, w, h, y, art) => { put(new RoundedBoxGeometry(w + 0.01, h + 0.01, 0.012, 2, 0.003), P, x, y, 0.012, C('#c9cbcb')); face(print(w, h, 1800, art, '#f1f1ea'), x, y, 0.0185); };
  meter(-0.915, 0.066, 0.066, 0.212, (g, w, h) => { g.strokeStyle = '#222'; g.lineWidth = 2; g.beginPath(); g.arc(w * 0.18, h * 0.82, w * 0.62, -PI / 2, 0); g.stroke(); for (let i = 0; i <= 8; i++) { const a = -PI / 2 + (i / 8) * PI / 2; g.beginPath(); g.moveTo(w * 0.18 + Math.cos(a) * w * 0.62, h * 0.82 + Math.sin(a) * w * 0.62); g.lineTo(w * 0.18 + Math.cos(a) * w * (i % 4 ? 0.55 : 0.48), h * 0.82 + Math.sin(a) * w * (i % 4 ? 0.55 : 0.48)); g.stroke(); } say(g, 'V', w * 0.8, h * 0.24, 18, '#222'); say(g, 'UBA', w * 0.72, h * 0.9, 12, '#222'); });
  { const o = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.036, 0.0015), new THREE.MeshBasicMaterial({ color: 0xb01818 })); m.material.userData.own = true; m.position.y = 0.018; o.add(m); at(o, -0.936, 0.191, 0.0205); spin(o, (s) => (s.pantos ? -0.95 : 0)); }
  for (const [x, top, unit, val] of [[-0.843, 30, 'kV', (s) => (s.pantos ? 0.83 + 0.01 * Math.sin(s.t * 0.7) : 0)], [-0.79, 400, 'kN TE', (s) => s.throttle * 0.8 * Math.min(1, 60 / Math.max(60, s.kmh))], [-0.737, 200, 'kN BE', (s) => s.brake * 0.8 * Math.min(1, s.kmh / 20)]]) {
    meter(x, 0.04, 0.09, 0.203, (g, w, h) => { g.strokeStyle = '#222'; for (let i = 0; i <= 10; i++) { const y = h * (0.86 - i * 0.072); g.lineWidth = i % 5 ? 1.2 : 2.4; g.beginPath(); g.moveTo(w * 0.62, y); g.lineTo(w * (i % 5 ? 0.78 : 0.9), y); g.stroke(); if (i % 5 === 0) say(g, String(top * i / 10), w * 0.32, y, 16, '#222'); } say(g, unit, w / 2, h * 0.94, 13, '#222'); });
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0024, 0.0015), new THREE.MeshBasicMaterial({ color: 0xc01a1a })); p.material.userData.own = true; at(p, x + 0.009, 0.17, 0.0205); const base = p.position.clone(), up = new V3().setFromMatrixColumn(BANK, 1); let cur = 0; live.push((s, dt) => { cur += (clamp(val(s), 0, 1) - cur) * Math.min(1, dt * 4); p.position.copy(base).addScaledVector(up, cur * 0.065); });
  }
  push(-0.655, 0.235, RED, (s) => s.eb, 0.0115); push(-0.613, 0.235, YEL, (s) => s.doors, 0.0115); push(-0.571, 0.235, YEL, (s) => s.throttle > 0.9 && s.kmh < 8, 0.0115); push(-0.529, 0.235, RED, (s) => !s.pantos, 0.0115); push(-0.531, 0.172, YEL, (s) => s.overspeed && s.blink, 0.0115); push(-0.63, 0.105, '#38c79a', (s) => s.moving, 0.0115); push(-0.582, 0.105, '#ff6a5c', (s) => !s.pantos, 0.0115); push(-0.534, 0.105, '#ff8a4a', (s) => s.cruise, 0.0115);
  push(-0.93, 0.09, YEL, null, 0.0155); flick(-0.876, 0.09, (s) => s.lights); for (const [x, u] of [[-0.83, true], [-0.79, false], [-0.75, true], [-0.71, true], [-0.67, true]]) flick(x, 0.09, null, u);
  put(box(0.04, 0.016, 0.006), P, -0.462, 0.24, 0.01, C('#0b0c0d')); put(box(0.02, 0.005, 0.01), MAT.metal, -0.462, 0.24, 0.013, null); put(cyl(0.041, 0.006, 28), MAT.gloss, -0.462, 0.128, 0.011, C(YEL), PI / 2); put(cyl(0.02, 0.03, 18), P, -0.462, 0.128, 0.025, C('#c9b21a'), PI / 2); put(cyl(0.0265, 0.018, 24, 0.024), MAT.gloss, -0.462, 0.128, 0.046, C(RED), PI / 2);
  hit(-0.96, -0.9, 0.055, 0.125, 0.06, 'horn'); hit(-0.9, -0.853, 0.05, 0.125, 0.06, 'lights'); hit(-0.51, -0.415, 0.08, 0.176, 0.08, 'eb');

  // right of the driver, turned towards the seat: fault display, buttons, switches, speaker
  use(CBOX); housing(0.31, 0.62);
  labels(0.31, 0.576, [['DDU', 0.06, 0.252, 12], ['ALARM', 0.262, 0.098, 9.5], ['ACK', 0.262, 0.042, 9.5], ['FAN', 0.322, 0.226, 9.5], ['LAMP', 0.36, 0.226, 9.5], ['HEATER', 0.4, 0.226, 9.5], ['WIPER', 0.326, 0.047, 10.5], ['FOR   0   REV', 0.388, 0.047, 10.5], ['SAND', 0.45, 0.047, 10.5], ['SPEAKER', 0.51, 0.112, 9.5], ['VIGILANCE', 0.53, 0.042, 9.5]]);
  put(new RoundedBoxGeometry(0.222, 0.2, 0.014, 2, 0.004), P, 0.13, 0.142, 0.01, C('#26292d')); screenAt(0.128, 0.185, 0.186, 0.072, 420, 0.0176, drawDDU, 0.25);
  for (const [x, y] of [[0.075, 0.102], [0.075, 0.066], [0.057, 0.084], [0.093, 0.084]]) put(box(0.013, 0.013, 0.005), P, x, y, 0.018, C('#d3d5d4')); for (const [x, y] of [[0.2, 0.11], [0.2, 0.085], [0.2, 0.06]]) put(box(0.018, 0.012, 0.005), P, x, y, 0.018, C('#d3d5d4'));
  push(0.262, 0.128, RED, (s) => s.eb || s.overspeed, 0.0125); push(0.262, 0.07, WHT, null, 0.0125); for (const [x, u] of [[0.322, true], [0.36, false], [0.4, false]]) flick(x, 0.196, null, u); for (const [x, u] of [[0.322, true], [0.36, true], [0.4, false]]) flick(x, 0.145, null, u); flick(0.326, 0.082, (s) => s.wiper); flick(0.45, 0.082, null, false);
  put(cyl(0.019, 0.008, 20), MAT.metal, 0.388, 0.085, 0.011, null, PI / 2); { const o = new THREE.Group(), kb = new Batch(); kb.add(cyl(0.015, 0.012, 18), P, 0, 0, 0, PI / 2, 0, 0, 1, 1, 1, INK); kb.add(new RoundedBoxGeometry(0.009, 0.036, 0.016, 2, 0.003), MAT.gloss, 0, 0, 0.009, 0, 0, 0, 1, 1, 1, C('#2b2e32')); kb.add(box(0.002, 0.012, 0.001), P, 0, 0.011, 0.0175, 0, 0, 0, 1, 1, 1, C('#ffffff')); kb.build(o, { cast: false, receive: false }); at(o, 0.388, 0.085, 0.02); spin(o, (s) => (s.reverser < 0 ? -0.8 : s.reverser > 0 ? 0.8 : 0), 10); }
  put(cyl(0.046, 0.008, 30), P, 0.51, 0.175, 0.01, C('#34373b'), PI / 2); for (let r = 0; r < 5; r++) for (let i = 0; i < Math.max(1, r * 6); i++) { const a = (i / Math.max(1, r * 6)) * PI * 2; put(cyl(0.0028, 0.002, 6), P, 0.51 + Math.cos(a) * r * 0.0088, 0.175 + Math.sin(a) * r * 0.0088, 0.0145, C('#050506'), PI / 2); } push(0.53, 0.07, '#ff8a24', (s) => s.vigil && s.blink, 0.0125);
  hit(0.3, 0.352, 0.045, 0.115, 0.06, 'wiper'); hit(0.358, 0.42, 0.05, 0.12, 0.06, 'rev');

  // speed indicator on the pillar
  use(WALL); put(new RoundedBoxGeometry(0.225, 0.27, 0.09, 3, 0.008), P, 0, -0.115, 0.06, PALE); put(box(0.19, 0.055, 0.05), P, 0, 0.05, 0.05, PALE); for (let i = 0; i < 9; i++) put(box(0.01, 0.034, 0.004), P, -0.07 + i * 0.0175, 0.05, 0.075, C('#54575a')); put(new RoundedBoxGeometry(0.2, 0.24, 0.012, 2, 0.004), P, 0, -0.115, 0.106, C('#24272a'));
  { const DIAL = new THREE.Matrix4().multiplyMatrices(WALL, new THREE.Matrix4().makeTranslation(0, 0, 0.1)); use(DIAL); gauge(0, -0.08, 0.08, { bg: '#f3f4ef', fg: '#1b1e22', n: 9, max: 180, unit: 'km/h', fs: 0.17, nc: '#15171a' }, (s) => s.kmh / 180); put(box(0.18, 0.055, 0.01), P, 0, -0.203, 0.012, C('#8f9396')); screenAt(-0.03, -0.203, 0.088, 0.03, 176, 0.0178, (g, w, h, s) => { g.fillStyle = '#6f8a3a'; g.fillRect(0, 0, w, h); say(g, String(Math.round(s.kmh)).padStart(3, '0'), w * 0.3, h * 0.56, h * 0.86, '#10200a', 'center', 800); say(g, 'LIM ' + (s.limit || '--'), w * 0.76, h * 0.56, h * 0.46, '#10200a'); }, 0.2); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) put(box(0.011, 0.0095, 0.004), P, 0.038 + i * 0.0155, -0.188 - j * 0.0145, 0.018, C('#dcdedd')); }

  /* ------------------------------------------------ handles on the desk ------------------------------------------------ */
  const TOP = frame(FRONT, DESK, 0, 0, 1, 0); use(TOP);
  const tee = (l) => { l.add(cyl(0.009, 0.1, 12), MAT.metal, 0, 0, 0.055, PI / 2); l.add(cyl(0.017, 0.03, 16, 0.013), P, 0, 0, 0.105, PI / 2, 0, 0, 1, 1, 1, INK); l.add(cyl(0.0165, 0.12, 16), MAT.gloss, 0, 0, 0.125, 0, 0, PI / 2, 1, 1, 1, INK); for (const e of [-1, 1]) l.add(new THREE.SphereGeometry(0.0165, 12, 8), MAT.gloss, e * 0.06, 0, 0.125, 0, 0, 0, 1, 1, 1, INK); };
  const seatPlate = (x, y, w, h, c, name) => { put(new RoundedBoxGeometry(w, h, 0.012, 2, 0.004), c ? P : MAT.metal, x, y, 0.005, c); for (const a of [-1, 1]) for (const d of [-1, 1]) put(cyl(0.005, 0.004, 8), MAT.metal, x + a * (w / 2 - 0.012), y + d * (h / 2 - 0.012), 0.012, null, PI / 2); if (name) face(print(w * 0.8, 0.013, 1500, (g, W1, H1) => say(g, name, W1 / 2, H1 / 2, 14, '#f2f3f3')), x, y - h / 2 - 0.013, 0.003); };
  seatPlate(-1.07, 0.2, 0.1, 0.1, null, 'TRAIN BRAKE'); put(cyl(0.026, 0.018, 18), P, -1.07, 0.2, 0.018, INK, PI / 2); lever(-1.07, 0.2, tee, (s) => 0.34 - 0.7 * s.brakeCmd);
  seatPlate(-0.915, 0.18, 0.09, 0.09, null, 'LOCO BRAKE'); put(cyl(0.024, 0.016, 18), P, -0.915, 0.18, 0.016, INK, PI / 2); lever(-0.915, 0.18, tee, (s) => 0.3 - 0.42 * s.brakeCmd);
  seatPlate(-0.36, 0.19, 0.17, 0.19, C(BLACK), 'TRACTION  /  BRAKING'); put(box(0.022, 0.14, 0.004), P, -0.36, 0.19, 0.0115, C('#050506')); for (let i = 0; i <= 10; i++) put(box(i % 5 ? 0.01 : 0.018, 0.002, 0.001), P, -0.33 + (i % 5 ? 0 : 0.004), 0.128 + i * 0.0124, 0.0115, C('#e6e8e8'));
  lever(-0.36, 0.19, (l) => { l.add(cyl(0.007, 0.1, 12, 0.011), MAT.gloss, 0, 0, 0.055, PI / 2, 0, 0, 1, 1, 1, INK); l.add(new THREE.SphereGeometry(0.026, 18, 14), MAT.gloss, 0, 0, 0.122, 0, 0, 0, 1, 1, 1, INK); }, (s) => 0.42 - 0.9 * s.throttle);
  hit(-1.145, -0.995, 0.12, 0.28, 0.15, 'brake'); hit(-0.99, -0.84, 0.1, 0.25, 0.15, 'brake'); hit(-0.44, -0.28, 0.04, 0.35, 0.17, 'power');
  // cup in the desk, wiper motor with its blue air hose, assistant's box
  put(cyl(0.035, 0.006, 22), MAT.metal, 0.33, 0.13, 0.002, null, PI / 2); put(cyl(0.024, 0.004, 18), P, 0.33, 0.13, 0.005, C('#3c3f42'), PI / 2);
  { const X = 9.22, Y = DESK + 0.1; b.add(cyl(0.05, 0.2, 16), MAT.metal, X, Y, 0.56, PI / 2); b.add(cyl(0.062, 0.03, 16), MAT.metal, X, Y, 0.45, PI / 2); b.add(cyl(0.062, 0.03, 16), MAT.metal, X, Y, 0.64, PI / 2); b.add(box(0.1, 0.09, 0.06), MAT.metal, X, Y + 0.06, 0.49); b.add(cyl(0.016, 0.07, 10), MAT.metal, X, Y + 0.12, 0.49); b.add(cyl(0.013, 0.2, 10), MAT.metal, X, Y + 0.02, 0.72, PI / 2); for (const z of [0.46, 0.65]) b.add(cyl(0.02, 0.1, 10), MAT.metal, X - 0.03, DESK + 0.05, z); for (const z of [0.46, 0.65]) b.add(cyl(0.032, 0.012, 12), MAT.metal, X - 0.03, DESK + 0.006, z);
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.12, 0.6], [-0.02, 0.2, 0.57], [-0.03, 0.25, 0.64], [-0.02, 0.19, 0.74], [-0.03, 0.1, 0.7], [-0.02, 0.17, 0.6], [0, 0.26, 0.68], [0.01, 0.22, 0.88]].map(([x, y, z]) => new V3(X + x, DESK + y, z))), 60, 0.007, 7), MAT.gloss, 0, 0, 0, 0, 0, 0, 1, 1, 1, C('#1f6fc2')); }
  use(BANK); housing(1.12, 0.26); labels(1.12, 0.216, [['BUZZER', 1.05, 0.085, 10], ['WIPER', 1.12, 0.075, 10], ['LAMP', 1.185, 0.085, 10], ["ASSISTANT'S PANEL", 1.12, 0.242, 11]]); flick(1.07, 0.195, null, true); flick(1.17, 0.195, null, false); push(1.05, 0.118, GRN, (s) => s.lights, 0.0125); put(cyl(0.0265, 0.008, 22), MAT.metal, 1.12, 0.125, 0.011, null, PI / 2); put(cyl(0.021, 0.026, 20, 0.023), MAT.gloss, 1.12, 0.125, 0.024, C(BLU), PI / 2); put(box(0.003, 0.018, 0.002), P, 1.12, 0.135, 0.0375, C('#ffffff')); flick(1.185, 0.125, null, true); hit(1.085, 1.155, 0.085, 0.165, 0.08, 'wiper');

  /* ------------------------------------------------ seats ------------------------------------------------ */
  const blk = C('#17191c'), blk2 = C('#222529'), rb = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r);
  const seat = (x, z, own) => { const y = FLOOR; slab(0.26, 0.014, 0.26, x, y + 0.008, z, STEEL); for (const a of [-1, 1]) for (const d of [-1, 1]) b.add(cyl(0.013, 0.014, 6), MAT.metal, x + a * 0.1, y + 0.02, z + d * 0.1); slab(0.1, 0.3, 0.1, x, y + 0.16, z, STEEL); slab(0.3, 0.03, 0.34, x, y + 0.32, z, SHADE); b.add(rb(0.46, 0.11, 0.46, 0.045), MAT.leather, x + 0.03, y + 0.39, z, 0, 0, 0.05, 1, 1, 1, blk); if (own) return; for (const s of [-1, 1]) b.add(box(0.03, 0.34, 0.016), MAT.metal, x - 0.2, y + 0.45, z + s * 0.24, 0, 0, 0.12); b.add(rb(0.1, 0.58, 0.47, 0.045), MAT.leather, x - 0.24, y + 0.74, z, 0, 0, 0.12, 1, 1, 1, blk); b.add(rb(0.03, 0.5, 0.39, 0.012), MAT.leather, x - 0.193, y + 0.74, z, 0, 0, 0.12, 1, 1, 1, blk2); };
  seat(8.14, -0.78, true); seat(8.14, 0.92, false);

  /* ------------------------------------------------ glass, wipers ------------------------------------------------ */
  const glass = rainGlass([0.5 - ZW / 2.3, 0.5 + ZW / 2.3, 3.5, 1.08]); { const o = mesh(surf(1, 1, (u, v) => [new V3((u - 0.5) * 2.3, (v - 0.5) * 0.74, -0.035).applyMatrix4(WALL), u, v]), glass); o.renderOrder = 4; }
  use(WALL); const wipers = [-1, 1].map((s) => { const g = new THREE.Group(), wb = new Batch(); wb.add(box(0.014, 0.4, 0.01), P, 0, 0.2, 0, 0, 0, 0, 1, 1, 1, INK); wb.add(box(0.009, 0.36, 0.008), P, 0.022, 0.19, 0, 0, 0, 0, 1, 1, 1, INK); wb.add(box(0.016, 0.5, 0.016), P, 0, 0.42, 0.012, 0, 0, 0, 1, 1, 1, INK); wb.add(cyl(0.024, 0.03, 12), P, 0, 0, 0, PI / 2, 0, 0, 1, 1, 1, INK); wb.build(g, { cast: false, receive: false }); at(g, s * ZW, -0.385, -0.085); return { g, angle: (k) => lerp(-0.86, 0.8, k) }; });

  return kit.finish({ glass, wipers });

  // driver's display: green liquid crystal, four lines
  function drawDDU(g, w, h, s) {
    g.fillStyle = s.night ? '#5d7a2a' : '#74913a'; g.fillRect(0, 0, w, h); const k = '#0f1d08', L = (t, x, i, al = 'left', z = 30) => say(g, t, x, h * (0.15 + i * 0.235), z, k, al, 700), kn = Math.round(s.throttle * 322 * Math.min(1, 60 / Math.max(60, s.kmh)));
    L((s.train || 'WAP-7').slice(0, 27), 10, 0, 'left', 27); L(s.clock || '', w - 10, 0, 'right', 27); L(`TE ${kn} kN`, 10, 1); L(`${s.pantos ? '25.1' : '0.0'} kV`, w * 0.46, 1); L(s.eb ? 'EMERG' : s.brakeCmd > 0.02 ? 'BRAKE' : s.throttle > 0 ? 'POWER' : 'COAST', w - 10, 1, 'right');
    L(s.signal ? `SIG ${s.signal.number}  ${({ R: 'STOP', Y: 'CAUTION', G: 'CLEAR' })[s.signal.aspect] || 'ATTENTION'}  ${Math.max(0, Math.round(s.signal.d))} m` : 'NO SIGNAL IN SIGHT', 10, 2); L(s.overspeed && s.blink ? '*** OVERSPEED ***' : s.next ? `${s.next.stop ? 'STOP' : 'PASS'} ${s.next.name.toUpperCase()}` : 'FAULTS: NIL', 10, 3, 'left', 28); if (s.next) L(s.next.txt, w - 10, 3, 'right', 28);
    g.strokeStyle = 'rgba(20,34,10,.35)'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
  }
}
