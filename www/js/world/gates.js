// Level crossings as they stand in India, the same in both worlds: the road runs straight over the rails between concrete panels, on each
// side one yellow and black barrier with a STOP disc comes down across the road, parallel to the track, onto a rest post; short white fences
// lead away from it, and the gatekeeper has a small house beside the road, at least 6 m from every track. Everything is laid out from the
// track (x along it, z across it, 0 in the middle of the main line), never from the road, so nothing can come near a train.
import { THREE, clamp, hash2, canvasTex, FONT } from '../lib/util.js';
import { Kit, civil, CONC, lin, mul } from './civil.js';
import { fence, SHEET } from './walls.js';
import { HALF } from './roads.js';
import { crossRoadY } from './features.js';

export const BOOM = 5, HOUSE = 6; // from the middle of the outermost track to the barrier; least distance of the house from it
const YEL = lin('#d8a312'), BLACK = lin('#1b1a19'), GREY = lin('#7d8385'), IRON = lin('#4a4d4e'), WHITE = lin('#cfcdc4'), AT = {};
const WALL = ['#d8caa4', '#c79a8b', '#d3b768', '#d2d0c6', '#a9bcc0', '#c9b48e'].map(lin), FOOT = ['#6a3128', '#3d5a47', '#33506e', '#54575a', '#7a4a2c'].map(lin), DOOR = ['#2f5d86', '#3a6a50', '#6d3b2c', '#5b6468'].map(lin);

// Where everything of one crossing stands. W: { path, net, yards, land, ground, layout }. w: half width of the road measured along the track;
// at(z): middle of the road at the distance z; lo, hi: the outermost tracks; stop: how far from the main line cars wait, on the left and on the right
export function gatePlan(W, lc) {
  if (lc.plan) return lc.plan; const { path, net, land } = W, h = path.at(lc.s, AT).h, half = land ? HALF[lc.k] || 2.6 : 3.5, rel = land && lc.a !== undefined ? lc.a - h : Math.PI / 2, sn = Math.sin(rel), cot = Math.abs(sn) > 0.3 ? Math.cos(rel) / sn : 0, w = half / Math.max(0.45, Math.abs(sn));
  let lo = 0, hi = 0; for (const u of [-8, 0, 8]) for (const t of net.graph.at(clamp(lc.s + u, 1, path.length - 2))) if (lc.s + u >= t.s0 - 1 && lc.s + u <= t.s1 + 1) { const d = t.d(clamp(lc.s + u, t.s0, t.s1)); if (Math.abs(d) < 60) { lo = Math.min(lo, d); hi = Math.max(hi, d); } }
  const rail = (x, z) => Math.min(net.nearTrack(lc.s + x, z), W.yards ? W.yards.at(lc.s + x, z, 12) : 1e9); for (let i = 0; i < 40 && rail(0, hi + BOOM) < BOOM - 0.6; i++) hi += 0.5; for (let i = 0; i < 40 && rail(0, lo - BOOM) < BOOM - 0.6; i++) lo -= 0.5;
  const at = (z) => z * cot, y0 = path.at(lc.s, AT).y, level = (x, z) => W.ground.height(lc.s + x, z) - y0, world = (x, z) => path.world(lc.s + x, z, 0, new THREE.Vector3()), q = (i) => hash2(Math.round(lc.s) * 3 + 11, i);
  const P = lc.plan = { lc, w, at, lo, hi, cot, level, world, rail, q, house: null, stop: [Math.hypot(BOOM - lo, at(lo - BOOM)) + 1.6, Math.hypot(hi + BOOM, at(hi + BOOM)) + 1.6] };
  // the house: at one of the four corners, where there is room for it
  const signal = (x, z, m) => net.signals.some((g) => Math.abs(g.s - lc.s - x) < m && Math.abs((g.vd ?? 0) - z) < m), room = (x, z) => {
    let a = 1e9, b = -1e9; for (const u of [-2.1, 0, 2.1]) for (const v of [-2, 0, 2.7]) { const X = x + u, Z = z - Math.sign(z) * v; if (rail(X, Z) < HOUSE) return false; const p = world(X, Z); if (land) { if (land.roads.hit(p.x, p.z) < 1.6 || land.wet(p.x, p.z) > 0.1 || Number.isFinite(land.ponds?.at(p.x, p.z)) || land.built(p.x, p.z)) return false; } else if (Math.abs(X - at(Z)) < w + 1.6) return false; const g = level(X, Z); a = Math.min(a, g); b = Math.max(b, g); }
    return b - a < 1.6 && b < 0.6 && a > -3.4 && !signal(x, z, 3.5); };
  find: for (const [dx, dz] of [[6, 10.2], [4.4, 10.2], [8.5, 10.4], [3.4, 11], [6, 13], [12, 10.6], [4, 14.5], [15, 12]]) for (let c = 0; c < 4; c++) { const k = (c + Math.floor(q(1) * 4)) % 4, e = k & 1 ? 1 : -1, f = k & 2 ? 1 : -1, z = e > 0 ? hi + dz : lo - dz, x = at(z) + f * (w + dx + 1.9); if (room(x, z)) { P.house = { x, z, e, f }; break find; } }
  return P;
}
// is this place taken by the crossing? (metres along the line and across it, m: room around it)
export function gateHas(P, s, d, m = 0.6) { const x = s - P.lc.s, z = d, H = P.house; if (Math.abs(x) > 24 || z < P.lo - 18 || z > P.hi + 18) return false; if (H && Math.abs(x - H.x) < 2.1 + m && Math.abs(z - H.z) < 2.8 + m) return true; const out = Math.max(P.lo - z, z - P.hi); return Math.abs(x - P.at(z)) < P.w + 1.8 + m && out < BOOM + 1 + m; }

let MAT = null;
function mats() {
  if (MAT) return MAT; const flat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, polygonOffset: true, ...o });
  const stop = canvasTex(128, 128, (g, w) => { g.fillStyle = '#b3201a'; g.fillRect(0, 0, w, w); g.strokeStyle = '#efeee8'; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, w / 2, 54, 0, 7); g.stroke(); g.fillStyle = '#f4f3ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 46px ' + FONT.bar; g.fillText('STOP', w / 2, w / 2 + 3, 92); });
  const sign = canvasTex(128, 128, (g, w) => { g.clearRect(0, 0, w, w); g.fillStyle = '#b3201a'; g.beginPath(); g.moveTo(64, 6); g.lineTo(124, 112); g.lineTo(4, 112); g.fill(); g.fillStyle = '#f0efe9'; g.beginPath(); g.moveTo(64, 30); g.lineTo(104, 101); g.lineTo(24, 101); g.fill(); g.fillStyle = '#1c1c1c'; g.fillRect(42, 72, 44, 5); g.fillRect(42, 84, 44, 5); for (const x of [44, 54, 64, 74, 82]) g.fillRect(x, 66, 4, 30); });
  MAT = { panel: flat({ roughness: 0.95, polygonOffsetFactor: -2, polygonOffsetUnits: -5 }), rail: flat({ roughness: 0.35, metalness: 0.5, polygonOffsetFactor: -3, polygonOffsetUnits: -9 }), stop: new THREE.MeshStandardMaterial({ map: stop, roughness: 0.6 }), sign: new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6, alphaTest: 0.5, side: THREE.DoubleSide }), lamp: new THREE.MeshStandardMaterial({ color: 0x5a0d08, emissive: 0xff2412, emissiveIntensity: 1.6 }), disc: new THREE.CircleGeometry(0.3, 24), bulb: new THREE.SphereGeometry(0.07, 10, 8), tri: new THREE.PlaneGeometry(0.9, 0.9), board: new THREE.PlaneGeometry(1.5, 0.5) };
  return MAT;
}

export function levelCrossing(W, lc) {
  const { path } = W, P = gatePlan(W, lc), M = mats(), Q = civil(), p = path.at(lc.s, {}), { w, at, lo, hi, q } = P, g = new THREE.Group(), K = new Kit(), D = new Kit(), booms = [], lamps = [];
  const F = new THREE.Matrix4().makeRotationY(-p.h).setPosition(p.x, p.y, p.z), put = (geo, mat, x, y, z, ry = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); if (parent === g) { m.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z).premultiply(F)); } else { m.position.set(x, y, z); m.rotation.y = ry; } parent.add(m); return m; };
  const roadY = (z) => { const y = W.land ? (() => { const a = P.world(at(z), z); return W.land.roads.level(a.x, a.z, null, 1); })() : crossRoadY(path, W.ground, lc.s, z).y; return (y ?? p.y - 0.06 - 0.02 * Math.max(0, Math.abs(z) - 6)) - p.y; }, ground = (x, z) => P.level(x, z);
  /* the rails lie in the road: concrete panels between them and beside them, a groove for the flanges */
  const tracks = W.net.graph.at(lc.s).filter((t) => t.line && lc.s >= t.s0 && lc.s <= t.s1).map((t) => t.d(lc.s)).concat([0]).sort((a, b) => a - b).filter((d, i, L) => !i || d - L[i - 1] > 1.5);
  for (const d of tracks) { K.along(path, lc.s + at(d) - w - 0.15); const L = 2 * w + 0.3, n = Math.max(3, Math.round(L / 1.2)); for (const e of [-0.85, 0.85]) K.run(M.panel, 0, L, -0.12, -0.028, d + e - 0.09, d + e + 0.09, lin('#1f1c19'), 'yxX', 3); for (let i = 0; i < n; i++) { const c = mul(CONC, 0.5 + 0.14 * q(20 + i * 3 + Math.round(d))); for (const [a, b] of [[-1.72, -0.93], [-0.77, 0.77], [0.93, 1.72]]) K.box(M.panel, L * i / n + 0.012, L * (i + 1) / n - 0.012, -0.12, -0.022, d + a, d + b, c, 'y'); } for (const e of [-0.874, 0.874]) K.run(M.rail, -0.4, L + 0.4, -0.02, 0.0035, d + e - 0.034, d + e + 0.034, lin('#a9abac'), 'yxX', 3); }
  for (const e of [-1, 1]) { // one barrier on each side; the machine stands on the left of who comes along the road
    const z = e > 0 ? hi + BOOM : lo - BOOM, c = at(z), y = roadY(z), x0 = c - e * (w + 1), far = 2 * w + 2, L = far + 0.5, foot = Math.min(ground(x0, z), y) - 0.3, H = 1.06, end = c + e * (w + 1); K.at(F); D.at(F);
    K.box(Q.conc, x0 - 0.55, x0 + 0.55, foot, y + 0.12, z - 0.4, z + 0.4, CONC, 'y'); for (const f of [-1, 1]) { K.box(Q.steel, x0 - 0.17, x0 + 0.17, y + 0.12, y + 1.26, z + f * 0.17 - 0.035, z + f * 0.17 + 0.035, GREY, 'y'); K.bar([x0 + e * 0.4, y + 0.12, z + f * 0.17], [x0 + e * 0.08, y + 0.8, z + f * 0.17], 0.05, 0.06, GREY); } K.box(Q.steel, x0 - e * 0.62 - 0.2, x0 - e * 0.62 + 0.2, y + 0.1, y + 0.72, z + e * 0.42 - 0.18, z + e * 0.42 + 0.18, IRON, 'y');
    /* rest post with a fork */ K.box(Q.conc, end - 0.16, end + 0.16, Math.min(ground(end, z), y) - 0.3, y + 0.1, z - 0.16, z + 0.16, CONC, 'y'); for (let i = 0; i < 4; i++) K.box(Q.steel, end - 0.05, end + 0.05, y + 0.1 + i * 0.22, y + 0.1 + (i + 1) * 0.22, z - 0.05, z + 0.05, i & 1 ? YEL : BLACK, i < 3 ? 'yY' : 'y'); for (const f of [-1, 1]) K.bar([end, y + 0.96, z], [end, y + 1.2, z + f * 0.12], 0.05, 0.05, BLACK, { up: [1, 0, 0], ends: true });
    const B = new Kit(), arm = new THREE.Group(); arm.applyMatrix4(new THREE.Matrix4().makeTranslation(x0, y + H, z).premultiply(F)); const n = Math.round(L / 0.3), r = (u) => 0.13 - 0.055 * u; for (let i = 0; i < n; i++) B.bar([e * L * i / n, 0, 0], [e * L * (i + 1) / n, 0, 0], r(i / n), r(i / n), i & 1 ? BLACK : YEL, { ends: i === n - 1 });
    B.bar([0, 0, 0], [-e * 0.85, 0, 0], 0.14, 0.14, IRON); B.box(Q.steel, -e * 0.85 - 0.18, -e * 0.85 + 0.18, -0.28, 0.2, -0.13, 0.13, BLACK); B.rod([0, 0.02, -0.24], [0, 0.02, 0.24], 0.04, IRON, 8); for (const m of B.build(arm)) m.castShadow = true;
    const mid = e * (far / 2); for (const f of [-1, 1]) { const m = put(M.disc, M.stop, mid, 0.02, f * 0.085, f > 0 ? 0 : Math.PI, arm); m.castShadow = false; } const l = put(M.bulb, M.lamp, mid, 0.4, 0, 0, arm); lamps.push(l); B.bar([mid, 0.28, 0], [mid, 0.36, 0], 0.03, 0.03, IRON); B.build(arm, { cast: false }); g.add(arm); booms.push({ arm, e, q: arm.quaternion.clone() });
    /* fences from the barrier to the edge of the railway's land, so that nobody walks round it */
    const paint = q(5) < 0.6 ? WHITE : q(6) < 0.5 ? lin('#7f9db4') : lin('#b9b6aa'); for (const f of [-1, 1]) { const a = c + f * (w + 1.75), b = c + f * Math.max(w + 5.2, 10.4), m = 3; for (let i = 0; i < m; i++) { const u = i / m, v = (i + 1) / m, X = [a + (b - a) * u, a + (b - a) * v], Z = [z + e * 1.8 * u, z + e * 1.8 * v]; let ok = true; for (const j of [0, 1]) { const s = P.world(X[j], Z[j]); if (P.rail(X[j], Z[j]) < 4 || W.land && (W.land.roads.hit(s.x, s.z) < 0.5 || W.land.wet(s.x, s.z) > 0.1 || W.land.built(s.x, s.z))) ok = false; } if (!ok) break;
      const y = [Math.max(ground(X[0], Z[0]), -1.6), Math.max(ground(X[1], Z[1]), -1.6)], T = 1.2; D.quad(fence(), [X[0], y[0] - 0.1, Z[0]], [X[1], y[1] - 0.1, Z[1]], [X[1], y[1] + T, Z[1]], [X[0], y[0] + T, Z[0]], paint, [X[0] / 1.2, X[1] / 1.2, ...SHEET.picket]); for (const j of i ? [1] : [0, 1]) D.box(Q.conc, X[j] - 0.07, X[j] + 0.07, y[j] - 0.4, y[j] + T + 0.1, Z[j] - 0.07, Z[j] + 0.07, paint, 'y'); } }
    /* the sign for the road, on the left before the gate */
    { const zs = z + e * 4.5, xs = at(zs) - e * (w + 1), s = P.world(xs, zs), t = W.land ? W.land.roads.hit(s.x, s.z) : 1; if (t > 0.4 && t < 2.6 && P.rail(xs, zs) > 6 && !(W.land && W.land.built(s.x, s.z))) { const ys = ground(xs, zs); D.rod([xs, ys - 0.3, zs], [xs, ys + 2.55, zs], 0.035, WHITE, 6); const m = put(M.tri, M.sign, xs, ys + 2.3, zs + e * 0.05, e > 0 ? 0 : Math.PI); m.userData.nearOnly = 260; m.userData.nearAt = s; } }
  }
  if (P.house) { // one room with a slab roof that covers the seat in front, doors and windows towards the track
    const { x, z, e } = P.house, col = WALL[Math.floor(q(7) * WALL.length)], dado = FOOT[Math.floor(q(8) * FOOT.length)], door = DOOR[Math.floor(q(9) * DOOR.length)]; let a = 1e9, b = -1e9; for (const u of [-2, 2]) for (const v of [-1.8, 2.7]) { const y = ground(x + u, z - e * v); a = Math.min(a, y); b = Math.max(b, y); } const y = b + 0.28;
    K.at(new THREE.Matrix4().makeRotationY(e > 0 ? Math.PI : 0).setPosition(x, y, z).premultiply(F)); const R = Q.render, wall = (y0, y1, o, c, skip) => K.box(R, -1.7 - o, 1.7 + o, y0, y1, -1.5 - o, 1.5 + o, c, skip);
    K.box(Q.conc, -1.95, 1.95, a - y - 0.4, 0, -1.7, 2.6, mul(CONC, 0.85), 'y'); K.box(Q.conc, -1.25, -0.15, a - y - 0.4, -0.14, 2.6, 2.95, mul(CONC, 0.8), 'yz'); wall(0, 0.85, 0.025, dado, 'y'); wall(0.85, 2.95, 0, col, 'yY'); K.box(Q.conc, -2.05, 2.05, 2.95, 3.08, -1.85, 2.75, mul(CONC, 0.95)); K.box(R, -1.95, 1.95, 3.08, 3.24, -1.75, -1.63, col, 'y');
    for (const f of [-1, 1]) K.box(R, f * 1.75 - 0.1, f * 1.75 + 0.1, 0, 2.95, 2.36, 2.56, col, 'yY'); K.box(R, -1.16, -0.24, 0, 2.06, 1.5, 1.56, mul(WHITE, 0.8), 'yz'); K.box(Q.steel, -1.09, -0.31, 0.02, 1.99, 1.5, 1.585, door, 'yz');
    const window_ = (B) => { B(-0.5, 0.5, 1.0, 1.95, 0, 0.05, mul(WHITE, 0.8)); B(-0.42, 0.42, 1.08, 1.87, 0, 0.065, lin('#20262a')); for (const u of [-0.42, 0]) B(u + 0.02, u + 0.4, 1.09, 1.86, 0, u ? 0.075 : 0.068, u ? door : lin('#262d31')); for (let i = 0; i < 4; i++) B(-0.36 + i * 0.1, -0.345 + i * 0.1, 1.08, 1.87, 0, 0.085, IRON); };
    window_((x0, x1, y0, y1, z0, z1, c) => K.box(R, x0 + 0.78, x1 + 0.78, y0, y1, 1.5 + z0, 1.5 + z1, c, 'z')); for (const f of [-1, 1]) window_((x0, x1, y0, y1, z0, z1, c) => K.box(R, f > 0 ? 1.7 + z0 : -1.7 - z1, f > 0 ? 1.7 + z1 : -1.7 - z0, y0, y1, x0 - 0.1, x1 - 0.1, c, f > 0 ? 'x' : 'X'));
    K.box(Q.conc, 0.35, 1.55, 0, 0.42, 1.62, 2.02, mul(CONC, 0.8), 'yz'); for (const u of [0, 1]) K.box(R, 1.2 - u * 0.3, 1.42 - u * 0.3, 2.2, 2.45, 1.5, 1.72, lin('#a3271f'), 'z'); /* seat, fire buckets */
    const text = String(1 + Math.floor(q(10) * 180)), board = new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(192, 64, (c, W_, H_) => { c.fillStyle = '#d9b01c'; c.fillRect(0, 0, W_, H_); c.strokeStyle = '#1d1c18'; c.lineWidth = 4; c.strokeRect(4, 4, W_ - 8, H_ - 8); c.fillStyle = '#1d1c18'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 24px ' + FONT.dev; c.fillText('समपार फाटक', W_ / 2, 21, 170); c.font = '700 25px ' + FONT.bar; c.fillText('L.C. GATE No. ' + text, W_ / 2, 46, 170); }) }); board.userData.own = true;
    const m = new THREE.Mesh(M.board, board); m.applyMatrix4(K.m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.7, 2.5, 1.52))); m.userData.nearOnly = 200; m.userData.nearAt = P.world(x, z); g.add(m);
  }
  K.build(g); for (const m of D.build(g, { cast: false })) { m.userData.nearOnly = 420; m.userData.nearAt = P.world(0, 0); }
  const api = { group: g, lc, plan: P, stop: P.stop, down: false, angle: 1 }, Z = new THREE.Vector3(0, 0, 1), T = new THREE.Quaternion();
  api.update = (dt, head, tail, other = false) => { api.down = (head > lc.s - 900 && tail < lc.s + 25) || other; const t = api.down ? 0 : 1; if (api.angle === t && api.set === t) return; api.angle += Math.sign(t - api.angle) * Math.min(Math.abs(t - api.angle), dt * 0.16); api.set = api.angle; const k = api.angle * api.angle * (3 - 2 * api.angle); for (const b of booms) b.arm.quaternion.copy(b.q).multiply(T.setFromAxisAngle(Z, b.e * k * 1.42)); for (const l of lamps) l.visible = api.angle < 0.6; };
  api.update(0, -1e9, -1e9); return api;
}
