// The yards of sidings.js as they stand in the world: how high every track lies, how near one is to a place, and the picture of one chunk.
// Everything else asks here before it builds: the ground is levelled under them, streets, houses, walls, masts and trees keep clear.
import { THREE, PI, Batch, box, cyl, clamp, lerp, smooth, hash2 } from '../lib/util.js';
import { TrackGrid } from './sidings.js';
import { TRACK_MAT, GAUGE_C, offMat, sleeperTint } from './track.js';

const P1 = {}, SL = 0.6, WIDE = 2.85; // sleepers every 60 cm; from WIDE apart two tracks have sleepers of their own
export class Yards {
  constructor(path, net) { Object.assign(this, { path, net }); this.grid = new TrackGrid(16); this.sets = new Map(); this.all = []; this.y = 0; this.run = null; }
  covers(s0, s1) { for (const S of this.sets.values()) if (S.s1 > s0 && S.s0 < s1) return true; return false; }
  // distance to the nearest siding, up to r (else Infinity); this.y = level of its rails there
  near(x, z, r) { const G = this.grid, e = G.near(x, z, r); if (e === Infinity) return e; const R = this.run = this.all[G.id], i = G.i, ux = R.X[i + 1] - R.X[i], uz = R.Z[i + 1] - R.Z[i], t = clamp(((x - R.X[i]) * ux + (z - R.Z[i]) * uz) / (ux * ux + uz * uz || 1), 0, 1); this.y = lerp(R.Y[i], R.Y[i + 1], t); this.i = i; this.t = t; return e; }
  at(s, d, r) { const p = this.path.at(s, P1); return this.near(p.x - Math.sin(p.h) * d, p.z + Math.cos(p.h) * d, r); }
  // where an upright at d may stand clear of the sidings: there or up to 9 m further out (null: nowhere)
  clear(s, d, side, free = 2.4) { for (let o = 0; o < 9; o += 0.5) if (this.at(s, d + side * o, free) >= free) return d + side * o; return null; }
  // the ground h of a place, levelled under the tracks
  level(h, x, z, r0 = 4.4, r1 = 14) { const e = this.near(x, z, r1); return e < r1 ? lerp(this.y - 0.67, h, smooth(r0, r1, e)) : h; }

  // runs: what layYard gave for one station; natural(s, d, x, z): level of the land there
  *add(key, runs, natural, road = null) {
    const path = this.path, net = this.net, S = { s0: 1e9, s1: -1e9, runs: [] }; let work = 0;
    const M = runs.map((r) => ({ src: r, on: r.on, e: r.e, k: r.k, n: r.P.length }));
    // never steeper than 1 in 66, or than the running line beside it where that climbs (the classic lines: 1 in 40)
    const real = !!net.route?.real, gentle = (R) => { const y = R.Y, n = R.n; for (let i = 1; i < n; i++) { const m = real ? 0.06 + Math.abs(R.L[i] - R.L[i - 1]) : 0.1; y[i] = clamp(y[i], y[i - 1] - m, y[i - 1] + m); } for (let i = n - 2; i >= 0; i--) { const m = real ? 0.06 + Math.abs(R.L[i] - R.L[i + 1]) : 0.1; y[i] = clamp(y[i], y[i + 1] - m, y[i + 1] + m); } };
    for (const [q, R] of M.entries()) {
      const P = R.src.P, n = R.n; Object.assign(R, { X: new Float32Array(n), Z: new Float32Array(n), Y: new Float32Array(n), U: new Float32Array(n), S: new Float32Array(n), D: new Float32Array(n), G: new Float32Array(n), L: new Float32Array(n), tone: 0.86 + 0.2 * hash2(q, 7 + n) });
      let y = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (++work % 90 === 0) yield; const [s, d] = P[i], p = path.at(s, P1), x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d, py = R.L[i] = p.y, g = net.nearTrack(s, d), w = smooth(9, 80, g); R.X[i] = x; R.Z[i] = z; R.S[i] = s; R.D[i] = d; R.G[i] = g; R.U[i] = i ? R.U[i - 1] + Math.hypot(x - R.X[i - 1], z - R.Z[i - 1]) : 0;
        y[i] = py + (w > 0 ? w * clamp(natural(s, d, x, z) + 0.67 - py, -7, 7) : 0); S.s0 = Math.min(S.s0, s); S.s1 = Math.max(S.s1, s);
      }
      for (let g = 0; g < 3; g++) { const c = y.slice(); for (let i = 0; i < n; i++) { let a = 0, k = 0; for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) { a += c[j]; k++; } y[i] = a / k; } }
      R.Y.set(y); gentle(R);
    }
    // tracks side by side lie at nearly the same height, or the ground of the one lies over the other
    const T = new TrackGrid(16); for (const [q, R] of M.entries()) T.add(q, Array.from(R.X, (x, i) => [x, R.Z[i]]));
    // the tracks others hang on come first; every branch then meets its track at the same height, a hair lower, so no rail lies in another
    const lev = (R, seen = 0) => { if (R.lev !== undefined) return R.lev; if (seen > 12) return 0; let l = 0; for (const e of [0, 1]) if (R.e[e] === 'track' && M[R.on[e]]) l = Math.max(l, lev(M[R.on[e]], seen + 1) + 1); return (R.lev = l); };
    for (const R of M) lev(R); const order = [...M].sort((a, b) => a.lev - b.lev);
    for (let h = real ? 0 : 2; h < 3; h++) {
    if (real) for (let g = 0; g < 4; g++) for (const [q, R] of M.entries()) {
      yield; const n = R.n, y = R.Y.slice(); let on = false; for (let i = 0; i < n; i++) { if (++work % 120 === 0) yield; let was = q, sum = 0, all = 0; for (let v = 0; v < 2; v++) { /* the nearest one and the next, mostly one on each side */ const e = T.near(R.X[i], R.Z[i], 18, (id) => id === q || id === was); if (e === Infinity) break; const w = 1 - smooth(10, 18, e); sum += M[T.id].Y[T.i] * w; all += w; was = T.id; } if (all < 0.01) continue; on = true; y[i] += (sum / all - y[i]) * 0.5 * Math.min(1, all) * smooth(10, 17, R.G[i]); } if (!on) continue;
      for (let i = 0; i < n; i++) { let a = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { a += y[j]; k++; } R.Y[i] = a / k; }
      gentle(R);
    }
    /* where a branch crosses a road on the level the two meet at one height: the bank of the track lay on the road */
    if (road) for (const R of M) { yield; const n = R.n, C = []; for (let i = 0; i < n; i++) { if (R.G[i] < 9) continue; const y = road(R.X[i], R.Z[i]); if (y !== null && Math.abs(y - R.Y[i]) < 4) C.push([R.U[i], y + 0.03]); } for (const [u, y] of C) for (let i = 0; i < n; i++) { const r = Math.abs(R.U[i] - u) * 0.015; R.Y[i] = clamp(R.Y[i], y - r, y + r); } }
    for (const R of order) {
      yield; const n = R.n, half = R.e[0] === 'track' && R.e[1] === 'track' ? n >> 1 : n;
      for (const e of [0, 1]) { const j = e ? n - 1 : 0; let y = null; if (R.e[e] === 'line') y = path.at(R.S[j], P1).y; else if (R.e[e] === 'track' && M[R.on[e]]) { const f = foot(M[R.on[e]], R.X[j], R.Z[j]); if (f) y = lerp(M[R.on[e]].Y[f.i], M[R.on[e]].Y[f.i + 1], f.t); } if (y === null) continue; const dy = y - R.Y[j], m = Math.min(half, 26); for (let i = 0; i < m; i++) R.Y[e ? n - 1 - i : i] += dy * (0.5 + 0.5 * Math.cos(PI * i / m)); }
      R.yo = -0.03 - 0.008 * Math.min(5, R.lev);
    }
    }
    for (const R of order) { yield; this.fit(R, M); }
    for (const R of M) { const Q = []; for (let i = 0; i < R.n; i++) Q.push([R.X[i], R.Z[i]]); R.id = this.all.push(R) - 1; this.grid.add(R.id, Q); S.runs.push(R); delete R.src; delete R.L; } this.sets.set(key, S); if (net._portals) net._portals.clear(); return S;
  }
  // both ends of a track: where its own sleepers begin, the long sleepers of the turnout before that, buffer stop and fouling mark
  fit(R, M) {
    R.a = 0; R.b = R.U[R.n - 1]; R.long = []; R.stops = []; R.marks = [];
    for (const e of [0, 1]) {
      const n = R.n, j = e ? n - 1 : 0, at = (k) => (e ? n - 1 - k : k), kind = R.e[e];
      if (kind === 'stop') { const a = at(0), b = at(Math.min(2, n - 1)), h = Math.atan2(R.Z[a] - R.Z[b], R.X[a] - R.X[b]); R.stops.push({ x: R.X[a], y: R.Y[a] + R.yo, z: R.Z[a], h, s: R.S[a], d: R.D[a] }); continue; }
      if (kind !== 'line' && kind !== 'track') continue; const H = kind === 'track' ? M[R.on[e]] : null; if (kind === 'track' && !H) continue;
      // distance from the track it leaves, point by point
      const off = (k) => { const i = at(k); if (H) { const f = foot(H, R.X[i], R.Z[i]); return f ? f.o : 9; } let b = 1e9, o = 9; for (const t of this.net.graph.at(R.S[i])) if (R.S[i] >= t.s0 && R.S[i] <= t.s1) { const v = R.D[i] - t.d(R.S[i]); if (Math.abs(v) < b) { b = Math.abs(v); o = v; } } return o; };
      let end = R.U[at(Math.min(n - 1, 45))], mark = false, last = 0; for (let k = 0; k < Math.min(n, 46); k++) { const o = off(k), a = Math.abs(o); if (a >= WIDE && last < WIDE) { const t = (WIDE - last) / (a - last || 1); end = lerp(R.U[at(Math.max(0, k - 1))], R.U[at(k)], t); } if (a >= 4.2 && !mark) { mark = true; const i = at(k), i2 = at(Math.min(n - 1, k + 1)), h = Math.atan2(R.Z[i2] - R.Z[i], R.X[i2] - R.X[i]); let x = R.X[i], z = R.Z[i]; if (H) { const f = foot(H, x, z); x = (x + f.x) / 2; z = (z + f.z) / 2; } else { const p = this.path.at(R.S[i], P1), dd = -o / 2; x += -Math.sin(p.h) * dd; z += Math.cos(p.h) * dd; } R.marks.push({ x, y: R.Y[i] - 0.2, z, h, s: R.S[i], d: R.D[i] }); break; } last = a; }
      if (e) R.b = end; else R.a = end;
      // sleepers of the turnout reach across to the branch: a piece from the end of the other track's sleeper to beyond the outer rail
      if (H) { const f = foot(H, R.X[j], R.Z[j]); if (!f) continue; const i2 = at(Math.min(n - 1, 4)), g = foot(H, R.X[i2], R.Z[i2]); if (!g) continue; const dir = Math.sign(g.u - f.u) || 1; let k = 0; for (let q = Math.ceil(f.u / SL * dir) ; q < f.u / SL * dir + 240; q++) { const u = q * SL * dir; if (u < 0 || u > H.U[H.n - 1]) break; const p = along(H, u), nx = -Math.sin(p.h), nz = Math.cos(p.h); while (k < n - 2 && ((R.X[at(k + 1)] - p.x) * nz - (R.Z[at(k + 1)] - p.z) * nx) * dir < 0) k++; const A = at(k), B = at(k + 1), ka = (R.X[A] - p.x) * nz - (R.Z[A] - p.z) * nx, kb = (R.X[B] - p.x) * nz - (R.Z[B] - p.z) * nx, t = clamp(ka / (ka - kb || 1), 0, 1), x = lerp(R.X[A], R.X[B], t), z = lerp(R.Z[A], R.Z[B], t), o = (x - p.x) * nx + (z - p.z) * nz, w = Math.abs(o); if (w > WIDE) break; if (w < 0.12) continue; const c = Math.sign(o) * (1.36 + w / 2); R.long.push([p.x + nx * c, p.y + H.yo, p.z + nz * c, p.h, w, p.s]); } }
      else { const s0 = R.S[j], dir = Math.sign(R.S[at(Math.min(n - 1, 4))] - s0) || 1; let k = 0; for (let q = Math.ceil(s0 / SL * dir); q < s0 / SL * dir + 240; q++) { const s = q * SL * dir; while (k < n - 2 && (R.S[at(k + 1)] - s) * dir < 0) k++; const A = at(k), B = at(k + 1), t = clamp((s - R.S[A]) / (R.S[B] - R.S[A] || 1), 0, 1), d = lerp(R.D[A], R.D[B], t); let td = null; for (const t2 of this.net.graph.at(s)) if (s >= t2.s0 && s <= t2.s1) { const v = t2.d(s); if (td === null || Math.abs(d - v) < Math.abs(d - td)) td = v; } if (td === null) break; const o = d - td, w = Math.abs(o); if (w > WIDE) break; if (w < 0.12) continue; const p = this.path.at(s, P1), c = td + Math.sign(o) * (1.36 + w / 2); R.long.push([p.x - Math.sin(p.h) * c, p.y - 0.02, p.z + Math.cos(p.h) * c, p.h, w, s]); } }
    }
  }
  chunk(...a) { const it = this.chunkGen(...a); let r; while (!(r = it.next()).done); return r.value; }
  // all tracks between s0 and s1: a handful of draw calls, however many there are
  *chunkGen(s0, s1, lite = false) {
    if (!this.covers(s0, s1)) return null; const g = new THREE.Group(); g.name = 'sidings'; const M = TRACK_MAT, bed = buf(), rail = buf(), top = buf(), full = [], plain = [], stops = [], marks = [];
    for (const S of this.sets.values()) if (S.s1 > s0 && S.s0 < s1) for (const R of S.runs) {
      const inside = (s) => s >= s0 && s < s1; for (const q of R.stops) if (inside(q.s)) stops.push(q); for (const q of R.marks) if (inside(q.s)) marks.push(q); for (const q of R.long) if (inside(q[5])) plain.push(q);
      for (let i = 0; i < R.n - 1;) {
        if (!inside((R.S[i] + R.S[i + 1]) / 2)) { i++; continue; } let j = i + 1; while (j < R.n - 1 && inside((R.S[j] + R.S[j + 1]) / 2)) j++; yield;
        let gap = 1e9; for (let k = i; k <= j; k += 2) gap = Math.min(gap, R.G[k]); if (lite && gap > 70) { i = j; continue; } const fine = !lite && gap < 15, close = !lite && gap < 9.5;
        sweep(bed, R, i, j, lite ? BED0 : BED, 0, R.tone, true); yield; for (const s of [-1, 1]) { sweep(rail, R, i, j, fine ? RAIL2 : RAIL1, s * GAUGE_C, 0.75 + 0.3 * hash2(R.id, 3)); if (R.k === 1 || gap < 9 || hash2(R.id, 11) < 0.72) sweep(top, R, i, j, TOP, s * GAUGE_C, 1); }
        const u0 = Math.max(R.U[i], R.a), u1 = Math.min(R.U[j], R.b); for (let u = Math.ceil(u0 / SL) * SL, k = i; u < u1; u += SL) { while (k < j - 1 && R.U[k + 1] < u) k++; const t = (u - R.U[k]) / (R.U[k + 1] - R.U[k] || 1), x = lerp(R.X[k], R.X[k + 1], t), z = lerp(R.Z[k], R.Z[k + 1], t); (close && R.G[k] < 9.5 ? full : plain).push([x, lerp(R.Y[k], R.Y[k + 1], t) + R.yo, z, Math.atan2(R.Z[k + 1] - R.Z[k], R.X[k + 1] - R.X[k]), 2.75, u]); }
        i = j;
      }
    }
    if (!bed.idx.length) return null; yield; let n = 0;
    for (const [b, k, col] of [[bed, 'ballast', 1], [rail, 'rail', 1], [top, 'railTop', 0]]) if (b.idx.length) { const m = new THREE.Mesh(b.done(col), offMat(k, 4)); m.receiveShadow = true; g.add(m); yield; }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), o = new THREE.Vector3(1, 1, 1), tint = new THREE.Color();
    for (const [list, geo] of [[full, M.sleepers[2]], [plain, this.net.route?.real && !lite ? sleeperGeo() : tieGeo()]]) if (list.length) {
      const im = new THREE.InstancedMesh(geo, offMat('sleeper', 4), list.length); for (const [i, [x, y, z, h, w, u]] of list.entries()) { if (++n % 400 === 0) yield; q.setFromEuler(e.set(0, -h, 0)); m4.compose(v.set(x, y - 0.274, z), q, o.set(1, 1, w / 2.75)); im.setMatrixAt(i, m4); sleeperTint(tint, Math.round(u / SL)); im.setColorAt(i, tint.multiplyScalar(0.9)); }
      im.receiveShadow = true; im.userData.tie = list === full; im.userData.nearOnly = lite ? 260 : 490; im.computeBoundingSphere(); g.add(im); yield;
    }
    for (const [list, geo, near] of [[stops, stopGeo(), 700], [marks, markGeo(), 170]]) if (list.length) { const im = new THREE.InstancedMesh(geo, M.mast, list.length); list.forEach((p, i) => { q.setFromEuler(e.set(0, -p.h, 0)); im.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z), q, o.set(1, 1, 1))); }); im.castShadow = near > 500; im.receiveShadow = true; im.name = near > 500 ? 'buffer stops' : 'fouling marks'; im.userData.nearOnly = near; im.computeBoundingSphere(); g.add(im); }
    return g;
  }
}
// foot of a point on a track: piece, share, arc length, distance to the right of it
function foot(R, x, z) { let b = 1e9, r = null; for (let i = 0; i + 1 < R.n; i++) { const ux = R.X[i + 1] - R.X[i], uz = R.Z[i + 1] - R.Z[i], l2 = ux * ux + uz * uz || 1, t = clamp(((x - R.X[i]) * ux + (z - R.Z[i]) * uz) / l2, 0, 1), fx = R.X[i] + ux * t, fz = R.Z[i] + uz * t, d = (x - fx) ** 2 + (z - fz) ** 2; if (d < b) { b = d; const l = Math.sqrt(l2); r = { i, t, x: fx, z: fz, u: R.U[i] + l * t, o: (-(x - fx) * uz + (z - fz) * ux) / l }; } } return r; }
function along(R, u) { let a = 0, b = R.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (R.U[m] <= u) a = m; else b = m; } const t = clamp((u - R.U[a]) / (R.U[b] - R.U[a] || 1), 0, 1); return { x: lerp(R.X[a], R.X[b], t), y: lerp(R.Y[a], R.Y[b], t), z: lerp(R.Z[a], R.Z[b], t), s: lerp(R.S[a], R.S[b], t), h: Math.atan2(R.Z[b] - R.Z[a], R.X[b] - R.X[a]) }; }

/* ---- shapes swept along a track: points [d, y, colour], the normals belong to the faces ---- */
function profile(P, hard) { // hard: every face with its own corners
  const V = [], Q = [], N = P.slice(1).map((b, i) => { const a = P[i], y = b[1] - a[1], d = b[0] - a[0], l = Math.hypot(y, d) || 1; return [-y / l, d / l]; }), put = (p, m) => { const l = Math.hypot(...m) || 1; V.push([p[0], p[1], m[0] / l, m[1] / l, ...p[2]]); };
  if (hard) for (let i = 0; i < N.length; i++) { put(P[i], N[i]); put(P[i + 1], N[i]); Q.push([i * 2, i * 2 + 1]); } else P.forEach((p, i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(N.length - 1, i)]; put(p, [a[0] + b[0], a[1] + b[1]]); if (i) Q.push([i - 1, i]); });
  return { V, Q };
}
const EARTH = [0.56, 0.48, 0.37], DUSTY = [0.72, 0.64, 0.53], STONES = [0.86, 0.79, 0.69], OILY = [0.72, 0.66, 0.58]; // seldom cleaned: earth and dust between the stones, oil under the wagons
const BED = profile([[-3.0, -0.77, EARTH], [-2.1, -0.33, DUSTY], [-1.45, -0.193, STONES], [-0.45, -0.212, OILY], [0.45, -0.212, OILY], [1.45, -0.193, STONES], [2.1, -0.33, DUSTY], [3.0, -0.77, EARTH]]), BED0 = profile([[-3.0, -0.77, EARTH], [-1.45, -0.193, STONES], [1.45, -0.193, STONES], [3.0, -0.77, EARTH]]);
const HEAD = [0.27, 0.205, 0.155], WEB = [0.205, 0.1, 0.055], FOOT = [0.14, 0.075, 0.048]; // rusty all over
const RAIL1 = profile([[-0.036, -0.172, FOOT], [-0.036, 0, HEAD], [0.036, 0, HEAD], [0.036, -0.172, FOOT]], true);
const RAIL2 = profile([[-0.075, -0.165, FOOT], [-0.014, -0.142, FOOT], [-0.01, -0.055, WEB], [-0.036, -0.043, WEB], [-0.036, 0, HEAD], [0.036, 0, HEAD], [0.036, -0.043, WEB], [0.01, -0.055, WEB], [0.014, -0.142, FOOT], [0.075, -0.165, FOOT]], true);
const TOP = profile([[-0.023, 0.0016, [1, 1, 1]], [0.023, 0.0016, [1, 1, 1]]]);
function buf() { return { pos: [], nor: [], uv: [], col: [], idx: [], done(col) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor), 4, true)); G.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); if (col) G.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); G.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1)); return G; } }; }
function sweep(B, R, i0, i1, { V, Q }, off, tone, rough = false) {
  const base = B.pos.length / 3, n = V.length; for (let i = i0; i <= i1; i++) {
    const a = Math.max(0, i - 1), b = Math.min(R.n - 1, i + 1), dx = R.X[b] - R.X[a], dz = R.Z[b] - R.Z[a], l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l, u = R.U[i], y0 = R.Y[i] + R.yo;
    for (const [d, y, nd, ny, r, g, bl] of V) {
      let e = d + off, h = y, k = tone; if (rough) { const w = clamp((Math.abs(d) - 1.3) / 1.2, 0, 1), m = Math.sin(u * 0.83 + d * 4.7 + R.id) * 0.6 + Math.sin(u * 2.3 + d) * 0.4; e += w * 0.2 * m; h += w * 0.035 * m; k *= 0.95 + 0.09 * Math.sin(0.13 * u + d + R.id) + 0.05 * m; }
      B.pos.push(R.X[i] + rx * e, y0 + h, R.Z[i] + rz * e); B.nor.push(Math.round(rx * nd * 127), Math.round(ny * 127), Math.round(rz * nd * 127), 0); if (rough) B.uv.push(u / 4.8, d / 5.1 + 0.5); else B.uv.push(u, d + y); B.col.push(r * k, g * k, bl * k);
    }
    if (i > i0) { const p = base + (i - i0 - 1) * n, q = p + n; for (const [c, f] of Q) B.idx.push(p + c, p + f, q + c, p + f, q + f, q + c); }
  }
}

/* ---- buffer stop as in Indian yards: two frames of old rails, a red and white beam, a red target with its lamp, a hump of earth behind ---- */
const C = (h) => new THREE.Color(h), VC = new THREE.MeshStandardMaterial({ vertexColors: true }), KEEP = new Map(), once = (k, f) => { let g = KEEP.get(k); if (!g) { const b = new Batch(), G = new THREE.Group(); f(b); b.build(G); g = G.children[0].geometry; g.computeBoundingSphere(); g.userData.shared = true; KEEP.set(k, g); } return g; };
export const stopGeo = (hump = true) => once('stop' + hump, (b) => {
  const RED = C('#a02219'), WHITE = C('#d9d6cc'), RAIL = C('#4b3428'), put = (g, x, y, z, c, rx = 0, ry = 0, rz = 0) => b.add(g, VC, x, y, z, rx, ry, rz, 1, 1, 1, c);
  for (const z of [-GAUGE_C, GAUGE_C]) { put(box(0.1, 1.34, 0.075), 0.12, 0.42, z, RAIL); b.rod(new THREE.Vector3(0.14, 1.0, z), new THREE.Vector3(1.75, -0.2, z), 0.055, VC, 5, RAIL); put(box(1.9, 0.09, 0.075), 0.95, -0.14, z, RAIL); }
  for (let k = 0; k < 5; k++) put(box(0.2, 0.36, 0.52), -0.03, 0.92, (k - 2) * 0.52, k % 2 ? WHITE : RED); put(box(0.07, 0.75, 0.07), 0.1, 1.45, 0, RAIL); put(cyl(0.27, 0.035, 18), 0.04, 1.86, 0, WHITE, 0, 0, PI / 2); put(cyl(0.215, 0.04, 18), 0.03, 1.86, 0, RED, 0, 0, PI / 2); put(box(0.16, 0.2, 0.16), 0.12, 2.2, 0, C('#2b2b2a')); put(cyl(0.055, 0.03, 10), 0.03, 2.2, 0, RED, 0, 0, PI / 2);
  if (!hump) { put(box(1.7, 0.42, 2.9), 1.05, -0.16, 0, C('#8f8b82')); return; } // before a cross platform: a block of concrete
  // the hump, in rings
  const ring = [[1.55, 1.0, 0.02], [1.35, 0.82, 0.55], [0.95, 0.5, 0.85], [0.35, 0.2, 0.96]], n = 14, pos = [], idx = []; ring.forEach(([rz, rx, h], k) => { for (let i = 0; i < n; i++) { const a = i / n * PI * 2, w = 1 + 0.09 * Math.sin(i * 2.7 + k * 1.9); pos.push(2.9 + Math.cos(a) * rx * 1.75 * w, -0.72 + h * (1 + 0.12 * Math.sin(i * 1.7 + k)), Math.sin(a) * rz * 1.15 * w); } }); for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const a = k * n + i, c = k * n + (i + 1) % n; idx.push(a, a + n, c, c, a + n, c + n); } for (let i = 1; i < n - 1; i++) idx.push(3 * n, 3 * n + i + 1, 3 * n + i);
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); G.setIndex(idx); const H = G.toNonIndexed(); H.computeVertexNormals(); b.add(H, VC, 0, 0, 0, 0, 0, 0, 1, 1, 1, C('#7a6750'));
});
// a sleeper lying in its stones: only the top and the edges show
// The sleepers of sidings on the real lines: the far form of those of the running line, in the same colours. They stay close to the eye too (aFull):
// the box below has no such mark, so the shader took it out within 45 m, as if NearTies drew it there, and rails lay on bare stones (1 Jan 2027)
const sleeperGeo = () => { let g = KEEP.get('tie1'); if (!g) { g = TRACK_MAT.sleepers[3].clone().translate(0, 0.03, 0); g.setAttribute('aFull', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); g.userData = { shared: true }; KEEP.set('tie1', g); } return g; };
const tieGeo = () => { let g = KEEP.get('tie'); if (!g) { g = new THREE.BoxGeometry(0.22, 0.09, 2.75).translate(0, 0.059, 0); const N = g.attributes.normal, c = []; for (let i = 0; i < N.count; i++) { const k = N.getY(i) > 0.5 ? 1 : 0.74; c.push(k, k * 0.99, k * 0.97); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); const I = [...g.index.array]; I.splice(18, 6); g.setIndex(I); g.userData.shared = true; KEEP.set('tie', g); } return g; };
// fouling mark: a white block between two tracks, there where a wagon still stands clear
const markGeo = () => once('mark', (b) => { b.add(box(0.24, 0.2, 1.05), VC, 0, 0, 0, 0, 0, 0, 1, 1, 1, C('#cfccc2')); b.add(box(0.245, 0.06, 0.4), VC, 0, 0.075, 0, 0, 0, 0, 1, 1, 1, C('#34322f')); });
