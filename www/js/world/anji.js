// The Anji Khad bridge before Reasi, the first cable-stayed railway bridge of India, after photographs on Wikimedia Commons and published figures:
// one tower of concrete, an upside-down Y, on the Reasi side; a main span of 290 m; 96 stays of 82 to 295 m in two planes, 24 on each side of the
// tower in each plane; a service lane of 3.75 m beside the track and a footway of 1.5 m outside each plane of stays. The floor is a slab of concrete
// on two light grey steel trusses. The track lies left of the middle, the lane with the masts on its right.
// Heights count from the rails, x runs along the line from the tower, z across it. Height of the tower over the track, sizes of the steel and of the
// piers are measured in the photographs. The land of the map is lower at the tower than in reality, so its foot reaches deeper.
import { THREE, lerp, smooth } from '../lib/util.js';
import { Kit, civil, lin, mul, CONC, OLDCONC, BAND } from './civil.js';

const TOWER = 75, MID = 2.2; // the tower stands so far beyond the middle of the bridge; middle of the deck, right of the track
const START = -328, SPAN = -290, PIER = 82, BLOCK = 141, TOP = 141, COLLAR = 61, FORK = 45, HEAD = -5.2; // ends of the deck, pier of the side span, block of concrete that holds the last stays; tower: top, step, where the legs meet, seat of the deck
const PLANE = 6.3, EDGE = 7.8, SLAB = -0.62, CHORD = -1.35, FOOT = -4.65, PANEL = 5.25; // stays and edge of the floor from the middle of the deck; top of the slab, chords of the trusses
const STEEL = lin('#8f979b'), UNDER = lin('#5a4f49'), FLOOR = lin('#b3b0a8'), PALE = lin('#c4c1b8'), CAST = lin('#c6c3bb'), STAY = lin('#e9e5d8'), PIPE = lin('#a9adad'), GREEN = lin('#24493d'), WHITE = lin('#cfcdc5');
const SMOOTH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }); SMOOTH.userData.per = 1; // the plastic pipes round the strands
const stays = (e) => Array.from({ length: 24 }, (_, i) => (e < 0 ? -(24 + i * 10.5) : 20 + i * 5.35));
// where concrete lies on the slopes: no tree, no house (RealLand.bare)
export const anjiWorks = (bridges) => { const b = bridges.find((q) => q.type === 'anji'), c = b ? b.s + TOWER : 0; return b ? [[c + SPAN - 8, c + SPAN + 8], [c - 34, c + 18], [c + PIER - 9, c + PIER + 9], [c + BLOCK - 8, c + BLOCK + 40]] : []; };

export function* anjiGen(path, ground, br) {
  const g = new THREE.Group(), K = new Kit(), Q = civil(), S = Q.steel, M = Q.conc, C = br.s + TOWER, xEnd = br.s + br.len / 2 - C, xBeg = br.s - br.len / 2 - C, q0 = {}, land = (x, z) => ground.height(C + x, z) - path.at(C + x, q0).y;
  const low = (xa, xb, za, zb, f = Math.min) => { let h = f === Math.min ? 1e9 : -1e9; for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) h = f(h, land(lerp(xa, xb, i / 3), lerp(za, zb, j / 4))); return h; };
  const done = (o = {}) => { K.along(path, C); const m = K.build(g, o); K.shade = null; return m; }; K.along(path, C);
  const bar = (a, b, w, h, c = STEEL, ends = false) => K.bar(a, b, w, h, c, { band: BAND.plain, ends }), Z = (v) => MID + v;
  const ring = (y, xa, xb, za, zb) => [[xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za]]; // a level rectangle for K.loft
  const flat = (y, xa, xb, za, zb, c, up = true, mat = M) => { const P = [[xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za]], k = mat.userData.per || 1; up ? K.quad(mat, ...P, c, [xa * k, xb * k, -zb * k, -za * k]) : K.quad(mat, P[3], P[2], P[1], P[0], c, [xa * k, xb * k, za * k, zb * k]); };

  /* ---- the floor: slab, two trusses, beams, lane, low walls that hold the ballast, railings ---- */
  { const n = Math.round((BLOCK - START) / PANEL), X = (i) => lerp(START, BLOCK, i / n), two = 68; /* from here on a second track branches off to the right */ let from = 0;
    for (let i = 0; i < n; i++) { const a = X(i), b = X(i + 1), m = (a + b) / 2, t = 1 + 0.035 * Math.sin(i * 5.7), wall = b < two;
      flat(SLAB, a, b, Z(-EDGE), Z(EDGE), mul(FLOOR, 0.86 * t)); flat(CHORD + 0.32, a, b, Z(-EDGE), Z(EDGE), UNDER, false);
      for (const e of [-1, 1]) { const o = (f) => (e > 0 ? f : [f[1], f[0], f[3], f[2]]), z = (v) => Z(e * v);
        K.quad(M, ...o([[a, CHORD + 0.32, z(EDGE)], [b, CHORD + 0.32, z(EDGE)], [b, SLAB + 0.16, z(EDGE)], [a, SLAB + 0.16, z(EDGE)]]), mul(PALE, t)); flat(SLAB + 0.16, a, b, Math.min(z(EDGE), z(EDGE - 0.3)), Math.max(z(EDGE), z(EDGE - 0.3)), PALE);
        bar([a, CHORD, z(5.9)], [b, CHORD, z(5.9)], 0.62, 0.62, mul(STEEL, t)); bar([a, FOOT, z(5.9)], [b, FOOT, z(5.9)], 0.72, 0.56, mul(STEEL, 0.94 * t));
        bar([a, FOOT + 0.2, z(5.9)], [m, CHORD - 0.25, z(5.9)], 0.44, 0.44, STEEL); bar([m, CHORD - 0.25, z(5.9)], [b, FOOT + 0.2, z(5.9)], 0.44, 0.44, STEEL);
        for (const x of [a, m]) bar([x, CHORD + 0.12, z(EDGE - 0.1)], [x, CHORD - 0.24, z(6.1)], 0.16, 0.24, mul(STEEL, 0.9)); }
      bar([a, FOOT, Z(-5.6)], [a, FOOT, Z(5.6)], 0.4, 0.42, mul(STEEL, 0.75)); bar([m, CHORD - 0.12, Z(-5.6)], [m, CHORD - 0.12, Z(5.6)], 0.34, 0.8, mul(STEEL, 0.62)); bar([a, CHORD - 0.12, Z(-5.6)], [a, CHORD - 0.12, Z(5.6)], 0.34, 0.8, mul(STEEL, 0.62)); bar([a, FOOT + 0.08, Z(i & 1 ? -5.6 : 5.6)], [b, FOOT + 0.08, Z(i & 1 ? 5.6 : -5.6)], 0.26, 0.2, mul(STEEL, 0.7));
      K.box(M, a, b, SLAB, 0.02, -3.3, -3.06, mul(WHITE, t), 'xXy'); if (wall) { K.box(M, a, b, SLAB, 0.02, 2.62, 2.86, mul(WHITE, t), 'xXy'); flat(SLAB + 0.3, a, b, 2.86, Z(PLANE - 0.55), mul(FLOOR, 1.04 * t)); K.quad(M, [a, SLAB, Z(PLANE - 0.55)], [b, SLAB, Z(PLANE - 0.55)], [b, SLAB + 0.3, Z(PLANE - 0.55)], [a, SLAB + 0.3, Z(PLANE - 0.55)], FLOOR); }
      if (i - from >= 15 || i === n - 1) { done();
        for (let k = from; k <= i; k++) for (const e of [-1, 1]) { const c = X(k), d = X(k + 1), z = Z(e * (EDGE - 0.15)); for (const y of [-0.1, 0.2, 0.5, 0.82]) bar([c, y, z], [d, y, z], 0.05, 0.06, PIPE); for (const x of [c, (c + d) / 2]) bar([x, SLAB + 0.16, z], [x, 0.86, z], 0.1, 0.1, PIPE); }
        for (const o of done({ cast: false })) { o.userData.nearAt = o.geometry.boundingSphere.center.clone(); o.userData.nearOnly = o.geometry.boundingSphere.radius + 190; } from = i + 1; yield; }
      else if (i % 6 === 5) yield;
    } }

  /* ---- the tower ---- */
  const conc = CAST, dim = mul(CAST, 0.8), foot = low(-9, 9, Z(-14), Z(14), Math.max) + 0.6, k0 = smooth, streak = (x, y, z) => (0.95 + 0.05 * Math.sin(Math.floor(y / 4) * 2.4)) * lerp(0.8, 1, k0(foot, foot + 22, y)); // cast in lifts of 4 m
  { const out = (y) => lerp(11.6, 4.5, (y - HEAD) / (COLLAR - HEAD)), inn = (y) => Math.max(0, 8.1 * (1 - (y - HEAD) / (FORK - HEAD))), deep = (y) => lerp(4.7, 4.1, (y - HEAD) / (COLLAR - HEAD));
    K.shade = streak; const ys = []; for (let y = HEAD; y < FORK; y += 8) ys.push(y); ys.push(FORK);
    for (const e of [-1, 1]) { const r = (y) => { const a = Z(e * out(y)), b = Z(e * inn(y)); return ring(y, -deep(y), deep(y), Math.min(a, b), Math.max(a, b)); }; K.loft(M, ys.map(r), conc, { cap: false }); } done(); yield;
    K.shade = streak; { const R = []; for (let y = FORK; y < COLLAR; y += 8) R.push(y); R.push(COLLAR); K.loft(M, R.map((y) => ring(y, -deep(y), deep(y), Z(-out(y)), Z(out(y)))), conc); } K.box(M, -4.35, 4.35, COLLAR - 1.1, COLLAR + 0.08, Z(-4.75), Z(4.75), mul(conc, 0.93)); /* the step */
    for (const e of [-1, 1]) K.box(M, e * 4.28 - 0.02, e * 4.28 + 0.02, FORK, COLLAR - 1.2, Z(-0.14), Z(0.14), mul(CONC, 0.3), 'yY'); // the joint between the legs
    const w = (y) => lerp(4.4, 3.9, (y - COLLAR) / (TOP - COLLAR)); for (const e of [-1, 1]) { const r = (y) => { const a = Z(e * w(y)), b = Z(e * (w(y) - 1.35)); return ring(y, -3.3, 3.3, Math.min(a, b), Math.max(a, b)); }; const R = []; for (let y = COLLAR; y < TOP; y += 10) R.push(y); R.push(TOP); K.loft(M, R.map(r), conc); }
    K.box(M, -0.8, 0.8, COLLAR, TOP - 4, Z(-3.1), Z(3.1), mul(CONC, 0.34), 'yYzZ'); K.box(M, -3.2, 3.2, TOP - 4, TOP - 0.02, Z(-2.8), Z(2.8), conc, 'zZ'); done(); yield; }
  { // below the deck: two pillars with a wall between them, a head under the bearings, the footing in the slope
    K.shade = streak; const h = foot - 1, R = (y, t) => [y, t]; for (const e of [-1, 1]) { const r = ([y, x]) => { const a = Z(e * 11.6), b = Z(e * 6.4); return ring(y, -x, x, Math.min(a, b), Math.max(a, b)); }; K.loft(M, [R(h, 5.7), R(lerp(h, -10, 0.33), 5.4), R(lerp(h, -10, 0.66), 5.05), R(-10, 4.7)].map(r), conc, { cap: false }); }
    K.box(M, -3.7, 3.7, h, -10, Z(-6.5), Z(6.5), dim, 'yYzZ'); K.loft(M, [ring(-10, -4.7, 4.7, Z(-11.6), Z(11.6)), ring(-8, -5.4, 5.4, Z(-12.3), Z(12.3)), ring(HEAD, -5.4, 5.4, Z(-12.3), Z(12.3))], conc, { floor: true }); for (const e of [-1, 1]) K.box(S, -0.7, 0.7, HEAD, FOOT - 0.26, Z(e * 5.9 - 0.6), Z(e * 5.9 + 0.6), mul(STEEL, 0.5), 'y'); done(); yield;
    // benches of sprayed concrete under the tower, leaning into the slope; the gorge lies towards Katra
    const B = (xa, xb, wide, top, c) => { const y = low(xa - 4, xb, Z(-wide - 5), Z(wide + 5)) - 5, k = (q) => (top - q) * 0.12, rr = (q, o) => ring(q, xa - k(q) - o, xb + o, Z(-wide - k(q) - o), Z(wide + k(q) + o)); K.loft(M, [rr(y, 0), rr(top - 0.6, 0), rr(top - 0.6, 0.14), rr(top, 0.14)], [mul(c, 0.74), c, mul(c, 1.1), mul(c, 1.1)]); };
    B(-9.5, 9.5, 15.5, foot, mul(CAST, 0.8)); B(-18, -8, 18.5, foot - 7, mul(OLDCONC, 0.9)); B(-27, -16, 17, foot - 14, mul(OLDCONC, 0.82)); done(); yield; }

  /* ---- the stays: from the recess of the tower to the edges of the floor, sleeves of steel at both ends ---- */
  for (const e of [-1, 1]) { const L = stays(e); for (let i = 0; i < 24; i++) { const y = COLLAR + 5 + i * 2.98; for (const f of [-1, 1]) {
      const a = [e * 1.5, y, Z(f * 2.25)], b = [L[i], SLAB + 0.1, Z(f * PLANE)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), at = (m) => [0, 1, 2].map((k) => lerp(b[k], a[k], m / l));
      K.rod(b, a, 0.115, STAY, 5, SMOOTH); K.rod(at(0), at(2.7), 0.23, PIPE, 7); K.rod(at(2.5), at(2.8), 0.29, PIPE, 7); K.rod(at(0), at(0.35), 0.36, PIPE, 7); K.rod(at(l - 2.6), at(l), 0.17, PIPE, 5); }
      K.box(S, Math.min(e * 0.8, e * 2.7), Math.max(e * 0.8, e * 2.7), y - 1.05, y - 0.55, Z(-2.75), Z(2.75), GREEN, 'zZ'); if (i % 8 === 7) { done(); yield; } } } // steel floors in the recess, dark green

  /* ---- piers: twin walls below the side span, a wall where the main span begins, blocks at both ends ---- */
  { const p = low(PIER - 3, PIER + 3, Z(-9), Z(9)) - 4; K.shade = (x, y) => lerp(0.76, 1, smooth(p + 4, p + 12, y)); for (const e of [-1, 1]) { const a = Z(e * 7), b = Z(e * 3.6); K.loft(M, [ring(p, PIER - 2.3, PIER + 2.3, Math.min(a, b), Math.max(a, b)), ring(FOOT - 0.9, PIER - 2.1, PIER + 2.1, Math.min(a, b), Math.max(a, b))], conc); K.box(S, PIER - 0.6, PIER + 0.6, FOOT - 0.92, FOOT - 0.26, Z(e * 5.9 - 0.6), Z(e * 5.9 + 0.6), mul(STEEL, 0.5)); }
    K.box(M, PIER - 1.6, PIER + 1.6, FOOT - 3.6, FOOT - 1.3, Z(-3.7), Z(3.7), dim, 'zZ'); done();
    const u = low(SPAN - 3, SPAN + 3, Z(-9), Z(9)) - 4; if (u < FOOT - 1.2) K.box(M, SPAN - 2.2, SPAN + 2.2, u, FOOT - 0.7, Z(-7.4), Z(7.4), conc, 'y'); for (const e of [-1, 1]) K.box(S, SPAN - 0.7, SPAN + 0.7, FOOT - 0.72, FOOT - 0.26, Z(e * 5.9 - 0.6), Z(e * 5.9 + 0.6), mul(STEEL, 0.5));
    const v = low(xBeg, START + 2, Z(-9), Z(9)) - 4; K.box(M, xBeg, START, v, SLAB - 0.02, Z(-EDGE), Z(EDGE), conc, 'y'); K.box(M, START - 1, START + 2, v, FOOT - 0.3, Z(-7.4), Z(7.4), dim, 'y'); yield;
    // the heavy block that holds the last stays, then the walls of the station's bank
    const w = low(BLOCK - 4, BLOCK + 14, Z(-13), Z(13)) - 5; K.box(M, BLOCK, BLOCK + 9, w, SLAB - 0.02, Z(-9.6), Z(9.6), conc, 'y'); K.box(M, BLOCK - 3, BLOCK + 1, w, FOOT - 0.3, Z(-9.6), Z(9.6), dim, 'y');
    for (let x = BLOCK + 9; x < xEnd - 0.1; x += 9) { const e = Math.min(x + 9, xEnd), y = low(x, e, -13, -9) - 4, t = 1 + 0.05 * Math.sin(x); K.box(M, x + 0.03, e, y, -1.02, -9.7, -9.1, mul(CAST, 0.92 * t), 'y'); } // left side: slabs with open joints
    done(); }
  return g;
}
