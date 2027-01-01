// Collieries of the coal belt (Jharia, Raniganj, Bokaro): a pit with its steel headgear, two winding wheels and the engine house whose ropes
// run up to them, or a coal handling plant with crusher house, conveyor galleries and silos. Each stands on coal-black ground between heaps.
// `planPits` chooses the places once for the whole line (trees, hamlets and cattle keep off them), `pitGen` builds one while driving.
import { THREE, rng } from '../lib/util.js';
import { Kit, civil, lin, mul, blend, BRICK, CONC, OLDCONC, PAINTS, LACE, BAND } from './civil.js';
import { biomeWeightsAt } from './route.js';

const COAL = lin('#1d1d1f'), SOOT = lin('#3a3733'), GLASS = lin('#20262a'), TIN = ['#8b8f8c', '#7f8a90', '#94877a', '#6f7f78'].map(lin), STEEL = [PAINTS.smoke, PAINTS.oxide, PAINTS.green, lin('#8f8f86')];
const HALF = 44, DEEP = 20; // half of the length along the line, half of the depth across it

export function planPits(W) {
  const route = W.route, L = W.path.length, r = rng(Math.round(L) + 77), out = [], X = route.crossings || [];
  if (route.real) return out;
  for (let s = 700; s < L - 400; s += 140) {
    if ((biomeWeightsAt(route, s).coalbelt || 0) < 0.5 || r() > 0.34) continue;
    for (let k = 0; k < 4; k++) {
      const q = s + (r() - 0.5) * 120, d = (r() < 0.5 ? -1 : 1) * (64 + r() * 46); let lo = 1e9, hi = -1e9, bad = X.some((c) => Math.abs(c - q) < HALF + 26) || W.inTown(q, d, 30);
      for (let i = -2; i <= 2 && !bad; i++) for (let j = -1; j <= 1 && !bad; j++) { const a = q + i * HALF / 2, b = d + j * DEEP; bad = W.avoid(a, b) || W.net.nearTrack(a, b) < 30; const y = W.ground.height(a, b); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (bad || hi - lo > 2.6) continue;
      out.push({ s: q, d, y: (lo + hi) / 2, seed: Math.floor(r() * 1e6), plant: r() < 0.36, old: r() < 0.4 }); s += 900 + r() * 2200; break; // the next one is far enough away to be another colliery
    }
  }
  return out;
}
// ground kept free of trees and animals
export const onPit = (pits, s, d, m = 0) => { for (const p of pits) if (Math.abs(s - p.s) < HALF + 4 + m && Math.abs(d - p.d) < DEEP + 5 + m) return true; return false; };

const ring = (x, z, y, R, n, f = () => 1) => Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * R * f(k), y, z - Math.sin(a) * R * f(k)]; });
const box4 = (x, z, a, b, y) => [[x + a, y, z + b], [x + a, y, z - b], [x - a, y, z - b], [x - a, y, z + b]];

export function* pitGen(W, P) {
  const r = rng(P.seed + 5), M = civil(), K = new Kit(), D = new Kit(), g = new THREE.Group(), e = Math.sign(P.d), at = W.path.at(P.s, {}), m = new THREE.Matrix4(), smoke = [];
  const o = W.path.world(P.s, P.d, 0); m.makeRotationY(-at.h + (e < 0 ? Math.PI : 0)).setPosition(o.x, P.y, o.z); K.at(m); D.at(m); /* in this frame +z leads away from the line, the camera on the train looks at the faces towards -z */
  const ground = (x, z) => W.ground.height(P.s + e * x, P.d + e * z) - P.y, low = (x, z, q = 3) => Math.min(ground(x - q, z - q), ground(x + q, z - q), ground(x - q, z + q), ground(x + q, z + q)) - 0.5, tin = TIN[Math.floor(r() * TIN.length)], paint = STEEL[Math.floor(r() * STEEL.length)], flip = r() < 0.5 ? -1 : 1;

  // ---- parts ----
  // a house with a gable roof along x: walls, windows on both long sides, a door, roof of corrugated sheet
  const house = (x, z, w, d, h, { wall = M.brick, col = BRICK, rise = d * 0.2, roof = tin, win = 2.6, tall = 1.7, sill = 1.5, door = true } = {}) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y = low(x, z, w / 2); K.box(M.conc, x0 - 0.15, x1 + 0.15, y, 0.35, z0 - 0.15, z1 + 0.15, mul(OLDCONC, 0.75), 'y'); K.box(wall, x0, x1, 0.35, h, z0, z1, col, 'yY');
    for (const q of [0, 1]) { const X = q ? x1 : x0, T = [[X, h, z0, z0, h], [X, h, z1, z1, h], [X, h + rise, z, z, h + rise]]; K.face(wall, q ? [T[1], T[0], T[2]] : T, col); }
    const t = 0.5, k = rise / (d / 2); for (const f of [-1, 1]) { const Z = z + f * (d / 2 + t), a = [x0 - t, h - t * k, Z], b = [x1 + t, h - t * k, Z], c = [x1 + t, h + rise, z], q = [x0 - t, h + rise, z]; f > 0 ? K.quad(M.tin, a, b, c, q, roof) : K.quad(M.tin, b, a, q, c, roof); }
    const n = Math.max(2, Math.floor((w - 2) / win)), step = w / n; for (const f of [-1, 1]) { const Z = f > 0 ? z1 : z0; for (let i = 0; i < n; i++) { const X = x0 + step * (i + 0.5), here = door && f < 0 && i === Math.floor(n / 2); const y0 = here ? 0.35 : sill, y1 = here ? 3 : sill + tall, q = here ? 1.1 : 0.62; D.box(M.render, X - q - 0.12, X + q + 0.12, y0 - (here ? 0 : 0.12), y1 + 0.14, Z - 0.05, Z + 0.05, mul(CONC, 0.85), f > 0 ? 'z' : 'Z'); D.box(M.steel, X - q, X + q, y0, y1, Z - 0.08, Z + 0.08, here ? lin('#3f4a46') : GLASS, f > 0 ? 'z' : 'Z'); if (!here) for (const u of [-0.2, 0.2]) D.box(M.steel, X + u - 0.03, X + u + 0.03, y0, y1, Z - 0.1, Z + 0.1, mul(PAINTS.smoke, 0.8), f > 0 ? 'z' : 'Z'); } }
  };
  // inclined gallery of a belt conveyor on steel trestles
  const gallery = (a, b, col) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, n = Math.max(1, Math.round(l / 11)); K.bar(a, b, 2.3, 2.4, col, { mat: M.tin, band: [0, 0.5], sides: [0, 0.52], ends: true }); K.bar([a[0], a[1] - 1.35, a[2]], [b[0], b[1] - 1.35, b[2]], 2.5, 0.3, mul(paint, 0.9), { band: BAND.web });
    for (let i = 1; i < n; i++) { const t = i / n, x = a[0] + dx * t, z = a[2] + dz * t, y = a[1] + (b[1] - a[1]) * t - 1.5, y0 = low(x, z, 1.5); if (y < 1.4) continue; const A = (s, Y, k) => [x - uz * s * k, Y, z + ux * s * k], w = 1.1 + y * 0.07; for (const s of [-1, 1]) K.bar(A(s, y0, w), A(s, y, 1), 0.24, 0.24, paint); K.lace(A(-1, 0.3, w), A(-1, y, 1), A(1, y, 1), A(1, 0.3, w), mul(paint, 0.95), LACE.cross, 2.6); D.box(M.conc, x - 1.5, x + 1.5, y0, 0.25, z - 1.5, z + 1.5, mul(OLDCONC, 0.8), 'y'); }
  };
  // bunker on columns, lorries load below it
  const bunker = (x, z, w, d, y0, y1) => { const y = low(x, z, w / 2); for (const u of [-1, 0, 1]) for (const v of [-1, 1]) K.box(M.conc, x + u * (w / 2 - 0.4) - 0.3, x + u * (w / 2 - 0.4) + 0.3, y, y0 + 1.6, z + v * (d / 2 - 0.4) - 0.3, z + v * (d / 2 - 0.4) + 0.3, mul(CONC, 0.72), 'yY');
    K.box(M.conc, x - w / 2, x + w / 2, y0 + 1.5, y0 + 2.1, z - d / 2, z + d / 2, mul(CONC, 0.7)); for (const u of [-1, 1]) K.loft(M.steel, [box4(x + u * w / 4, z, 0.8, 0.8, y0), box4(x + u * w / 4, z, w / 4 - 0.25, d / 2 - 0.5, y0 + 1.5)], mul(paint, 0.6), { cap: false, floor: true });
    K.box(M.tin, x - w / 2, x + w / 2, y0 + 2.1, y1, z - d / 2, z + d / 2, tin, 'yY'); const rise = d * 0.16; for (const q of [0, 1]) { const X = q ? x + w / 2 : x - w / 2, T = [[X, y1, z - d / 2, z - d / 2, y1], [X, y1, z + d / 2, z + d / 2, y1], [X, y1 + rise, z, z, y1 + rise]]; K.face(M.tin, q ? [T[1], T[0], T[2]] : T, tin); }
    for (const f of [-1, 1]) { const a = [x - w / 2 - 0.4, y1 - 0.1, z + f * (d / 2 + 0.4)], b = [x + w / 2 + 0.4, y1 - 0.1, z + f * (d / 2 + 0.4)], c = [x + w / 2 + 0.4, y1 + rise, z], q = [x - w / 2 - 0.4, y1 + rise, z]; f > 0 ? K.quad(M.tin, a, b, c, q, mul(tin, 0.85)) : K.quad(M.tin, b, a, q, c, mul(tin, 0.85)); }
    for (let i = 0; i < 4; i++) D.box(M.steel, x - w / 2 + w * (i + 0.5) / 4 - 0.55, x - w / 2 + w * (i + 0.5) / 4 + 0.55, y1 - 1.9, y1 - 0.9, z - d / 2 - 0.06, z - d / 2 + 0.06, GLASS, 'Z'); };
  // a heap of coal, uneven, tipped from lorries
  const heap = (x, z, R, h) => { const n = 15, q = Array.from({ length: n }, () => 0.84 + r() * 0.3), y = low(x, z, R * 0.7), f = (k) => q[k % n]; K.loft(M.render, [ring(x, z, y, R * 1.05, n, f), ring(x + 0.2, z, h * 0.38, R * 0.74, n, f), ring(x + R * 0.08, z + 0.3, h * 0.8, R * 0.34, n, (k) => 0.7 + f(k) * 0.35), ring(x + R * 0.1, z + 0.3, h, R * 0.1, n)], [mul(COAL, 1.35), COAL, mul(COAL, 0.9), mul(COAL, 1.1)]); };
  const stack = (x, z, h) => { const y = low(x, z, 2), n = 14; K.box(M.brick, x - 2.1, x + 2.1, y, 3.2, z - 2.1, z + 2.1, mul(BRICK, 0.8), 'y'); K.loft(M.brick, [ring(x, z, 3.2, 1.75, n), ring(x, z, h * 0.96, 1.05, n), ring(x, z, h * 0.96, 1.25, n), ring(x, z, h, 1.25, n)], [mul(BRICK, 0.85), mul(BRICK, 0.72), mul(BRICK, 0.6), mul(SOOT, 0.8)]); for (const t of [0.3, 0.55, 0.8]) K.loft(M.steel, [ring(x, z, h * t, 1.79 - 0.72 * t, n), ring(x, z, h * t + 0.18, 1.79 - 0.72 * t, n)], mul(PAINTS.smoke, 0.5)); const p = new THREE.Vector3(x, h + 0.4, z).applyMatrix4(m); smoke.push(p); };
  const mast = (x, z, h) => { const y = low(x, z, 1); K.bar([x, y, z], [x, h, z], 0.22, 0.22, PAINTS.silver); D.bar([x - 1.3, h, z], [x + 1.3, h, z], 0.16, 0.16, PAINTS.silver); for (const u of [-1.1, -0.35, 0.35, 1.1]) D.box(M.steel, x + u - 0.22, x + u + 0.22, h + 0.05, h + 0.45, z - 0.35, z - 0.1, lin('#d7d8d2')); };

  // ---- the headgear: four legs of angle steel with crossed braces, two stays towards the engine house, two wheels on top ----
  if (!P.plant) {
    const H = 21 + r() * 9, X = -flip * 20, Z = 2, b = 3.1, t = 1.5, n = 5, y0 = low(X, Z, 3), w = (y) => b + (t - b) * Math.min(1, y / H), P3 = (u, v, y) => [X + u * w(y), y, Z + v * w(y)];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { K.bar(P3(u, v, 0), P3(u, v, H), 0.34, 0.34, paint); K.box(M.conc, X + u * b - 0.6, X + u * b + 0.6, y0, 0.3, Z + v * b - 0.6, Z + v * b + 0.6, mul(OLDCONC, 0.8), 'y'); }
    for (let i = 0; i < n; i++) { const a = H * i / n + (i ? 0 : 0.3), c = H * (i + 1) / n; for (const [p, q] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) { const A = P3(p[0], p[1], a), B = P3(q[0], q[1], a), C = P3(q[0], q[1], c), E = P3(p[0], p[1], c); K.bar(E, C, 0.2, 0.24, paint); K.rod(A, C, 0.075, paint, 4); K.rod(B, E, 0.075, paint, 4); } } yield;
    const top = H + 0.25; K.box(M.steel, X - 2.5, X + 2.5, H, top, Z - 2.3, Z + 2.3, mul(paint, 0.8)); for (const v of [-2.2, 2.2]) { for (const y of [0.55, 1.05]) D.rod([X - 2.45, top + y, Z + v], [X + 2.45, top + y, Z + v], 0.03, paint, 4); for (let i = 0; i <= 4; i++) D.rod([X - 2.45 + i * 1.225, top, Z + v], [X - 2.45 + i * 1.225, top + 1.05, Z + v], 0.03, paint, 4); }
    // winding wheels: rim, spokes, bearings; above them the beam for lifting them out
    const R = 2.1, cy = top + 0.5 + R * 0.55, N = 20; for (const v of [-0.95, 0.95]) { const q = (k, rr) => [X + Math.cos(k / N * 2 * Math.PI) * rr, cy + Math.sin(k / N * 2 * Math.PI) * rr, Z + v]; for (let k = 0; k < N; k++) { K.bar(q(k, R), q(k + 1, R), 0.2, 0.16, mul(paint, 0.55), { up: [0, 0, 1] }); if (k % 2 === 0) D.rod(q(k, 0.2), q(k, R), 0.035, mul(paint, 0.7), 4); } K.rod([X, cy, Z + v - 0.32], [X, cy, Z + v + 0.32], 0.24, mul(paint, 0.5), 8); for (const u of [-0.4, 0.4]) K.box(M.steel, X - 0.3, X + 0.3, top, cy, Z + v + u - 0.08, Z + v + u + 0.08, mul(paint, 0.75), 'y'); }
    for (const v of [-2, 2]) K.bar([X, top, Z + v], [X, cy + R + 1.2, Z + v], 0.2, 0.2, paint); K.bar([X, cy + R + 1.2, Z - 2.6], [X, cy + R + 1.2, Z + 2.6], 0.2, 0.32, paint, { ends: true });
    const ex = X + flip * (H * 0.62 + 8), sx = X + flip * H * 0.5; for (const v of [-1, 1]) { const A = [sx, 0, Z + v * 4.2], B = [X + flip * t, H - 0.4, Z + v * 1.5]; K.bar(A, B, 0.42, 0.5, paint); K.box(M.conc, sx - 0.9, sx + 0.9, low(sx, Z + v * 4.2, 1), 0.4, Z + v * 4.2 - 0.9, Z + v * 4.2 + 0.9, mul(OLDCONC, 0.8), 'y'); } for (const k of [0.22, 0.45, 0.68]) { const x = sx + (X + flip * t - sx) * k, v = 4.2 - 2.7 * k, y = (H - 0.4) * k; K.bar([x, y, Z - v], [x, y, Z + v], 0.2, 0.26, paint); }
    const eh = 7.2; for (const v of [-0.95, 0.95]) { const E = [ex - flip * 4.6, eh * 0.72, Z + v * 1.1]; D.rod([X + flip * R * 0.45, cy + R * 0.9, Z + v], E, 0.045, lin('#26272a'), 4); D.rod([X + flip * R * 0.6, cy - R * 0.8, Z + v], [E[0], E[1] - 0.5, E[2]], 0.045, lin('#26272a'), 4); D.rod([X - flip * R, cy, Z + v], [X - flip * R * 0.42, 5, Z + v], 0.045, lin('#26272a'), 4); }
    house(ex + flip * 2.6, Z, 15, 10.5, eh, { sill: 1.7, tall: 2.7, win: 2.9, col: blend(mul(BRICK, 0.8), SOOT, 0.25 + r() * 0.2) }); yield;
    // landing at the foot of the tower, conveyor to the bunker
    K.box(M.tin, X - 4.6, X + 4.6, 0.3, 6.2, Z - 4.3, Z + 4.3, tin, 'yY'); K.quad(M.tin, [X - 5, 6, Z + 4.7], [X + 5, 6, Z + 4.7], [X + 5, 6.9, Z - 4.7], [X - 5, 6.9, Z - 4.7], mul(tin, 0.9)); K.box(M.conc, X - 4.8, X + 4.8, y0, 0.3, Z - 4.5, Z + 4.5, mul(OLDCONC, 0.7), 'y'); for (const u of [-2.6, 0, 2.6]) D.box(M.steel, X + u - 0.7, X + u + 0.7, 3.4, 4.8, Z - 4.37, Z - 4.25, GLASS, 'Z');
    const bx = X - flip * 17, bz = Z - 9; bunker(bx, bz, 11, 7, 4.4, 11.6); gallery([X - flip * 4.4, 5, Z - 3], [bx + flip * 4.6, 12, bz + 1], mul(tin, 1.08)); yield;
    if (P.old) stack(ex + flip * 15, Z + 7, 24 + r() * 9); heap(X + flip * 7, Z - 15, 6.5 + r() * 2, 4.2 + r() * 1.4); heap(X + flip * 17, Z - 14, 7.5 + r() * 2, 4.8 + r() * 1.6); heap(bx - flip * 2, bz + 15, 6 + r() * 3, 4 + r() * 1.6);
    house(X + flip * 32, Z - 12.5, 11, 6, 3.3, { wall: M.render, col: lin('#cdbb92'), rise: 1, tall: 1.2, sill: 1.1 });
  } else {
    // ---- coal handling plant: crusher house, two galleries, silos ----
    const X = -flip * 24, Z = 5, h = 15 + r() * 4, sh = 17 + r() * 5, R = 4.6, sx = flip * 17; const y = low(X, Z, 5); K.box(M.conc, X - 5.3, X + 5.3, y, 0.5, Z - 4.8, Z + 4.8, mul(OLDCONC, 0.75), 'y'); K.box(M.brick, X - 5, X + 5, 0.5, h * 0.3, Z - 4.5, Z + 4.5, blend(mul(BRICK, 0.85), SOOT, 0.3), 'yY'); K.box(M.tin, X - 5.1, X + 5.1, h * 0.3, h, Z - 4.6, Z + 4.6, tin, 'yY'); K.quad(M.tin, [X - 5.6, h - 0.1, Z + 5], [X + 5.6, h - 0.1, Z + 5], [X + 5.6, h + 1.1, Z - 5], [X - 5.6, h + 1.1, Z - 5], mul(tin, 0.85));
    for (const Y of [h * 0.42, h * 0.72]) for (const u of [-3.3, 0, 3.3]) D.box(M.steel, X + u - 1, X + u + 1, Y, Y + 1.3, Z - 4.68, Z - 4.55, GLASS, 'Z'); for (const u of [-5.1, 5.1]) for (const v of [-4.6, 4.6]) K.bar([X + u, 0.5, Z + v], [X + u, h, Z + v], 0.3, 0.3, paint); D.box(M.steel, X - 1.6, X + 1.6, 0.5, 3.9, Z - 4.58, Z - 4.45, lin('#3f4a46'), 'Z'); yield;
    for (const u of [-1, 1]) { const x = sx + u * (R + 0.15), y1 = low(x, Z, 4), n = 20; K.loft(M.conc, [ring(x, Z, y1, R, n), ring(x, Z, sh, R, n)], [mul(CONC, 0.62), mul(CONC, 0.9)]); K.loft(M.steel, [ring(x, Z, sh, R + 0.12, n), ring(x, Z, sh + 0.35, R + 0.12, n)], mul(paint, 0.8)); for (let k = 0; k < 7; k++) D.rod([x - 0.3, k * sh / 7, Z - R - 0.22], [x - 0.3, (k + 1) * sh / 7, Z - R - 0.22], 0.03, PAINTS.silver, 4); D.rod([x + 0.3, 0, Z - R - 0.22], [x + 0.3, sh, Z - R - 0.22], 0.03, PAINTS.silver, 4); for (let Y = 1; Y < sh; Y += 1.1) D.rod([x - 0.3, Y, Z - R - 0.22], [x + 0.3, Y, Z - R - 0.22], 0.025, PAINTS.silver, 4); }
    K.box(M.tin, sx - 8, sx + 8, sh + 0.35, sh + 3.6, Z - 2, Z + 2, mul(tin, 1.05), 'y'); gallery([X + flip * 5, h * 0.62, Z], [sx - flip * 8, sh + 1.9, Z], mul(tin, 1.08)); yield; const q = [X - flip * 15, 1.2, Z - 12]; gallery(q, [X - flip * 3, h * 0.55, Z - 4], mul(tin, 0.98)); K.box(M.tin, q[0] - 3, q[0] + 3, low(q[0], q[2], 3), 3.4, q[2] - 2.4, q[2] + 2.4, mul(tin, 0.9), 'y'); yield;
    heap(0, -13, 9 + r() * 2, 5.4 + r() * 1.6); heap(flip * 14, -14, 7.5 + r() * 2, 4.4 + r() * 1.4); heap(-flip * 10, -15, 6.5, 3.8); heap(flip * 33, -6, 7, 4.6); house(flip * 34, 12, 12, 6.5, 3.4, { wall: M.render, col: lin('#c9c2a8'), rise: 1.1, tall: 1.2, sill: 1.1 });
  }
  mast(flip * 3, -6.5, 15); mast(-flip * 37, 9, 15); yield;
  K.build(g); for (const q of D.build(g, { cast: false })) { q.userData.nearOnly = 420; q.userData.nearAt = o; } yield;
  dustGround(g, W, P, HALF + 12, DEEP + 11, blend(lin('#2c2a28'), lin('#4a4238'), 0.25), 0.9, P.seed); // black ground that runs out into the grass
  g.userData.smoke = smoke; return g;
}
// bare ground round a works or a temple, fading out into the grass: hs and hd = half of its length along the line and across it
let DUST = null;
export function dustGround(g, W, P, hs, hd, c, strength, seed) {
  const r = rng(seed + 3), nx = Math.ceil(hs / 1.9), nz = Math.ceil(hd / 1.8), pos = [], col = [], idx = [], rough = Array.from({ length: (nx + 1) * (nz + 1) }, () => r());
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const u = i / nx * 2 - 1, v = j / nz * 2 - 1, s = P.s + u * hs, d = P.d + v * hd, p = W.path.world(s, d, 0), k = i * (nz + 1) + j, E = Math.max(Math.abs(u), Math.abs(v)) * 0.55 + Math.hypot(u, v) * 0.45, a = Math.max(0, Math.min(strength, 2.5 - E * 2.6 + (rough[k] - 0.5) * 0.7)); pos.push(p.x, W.ground.height(s, d) + 0.05, p.z); const q = 0.85 + 0.3 * rough[k]; col.push(c[0] * q, c[1] * q, c[2] * q, i === 0 || j === 0 || i === nx || j === nz ? 0 : a); }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const a = i * (nz + 1) + j, b = a + nz + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); G.setIndex(idx); G.computeVertexNormals(); const f = new THREE.Mesh(G, (DUST ||= new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1 }))); f.receiveShadow = true; f.renderOrder = -1; g.add(f);
}
