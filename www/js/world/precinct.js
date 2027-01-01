// The ground in front of a station and beside it, laid out after the map of that very place (town_map.py, PLACES): where the building
// stands, how far its yard reaches before a street or a house ends it, and what lies there: car parks, bus and scooter stands, gardens,
// water towers, statues, an old engine where one is really on show. What the map does not say is filled in the way the country does it:
// a drop-off lane under the porch, auto rickshaws in a row, old trees with a round seat, hawkers at the gate. No two yards are alike.
//
// Frame of a yard: X along the front of the building, e metres outwards from its wall on platform 1. Everything is planned in this
// frame before the streets and houses are laid (they keep off what `core` claims and may lead into the yard); precinctBuild.js draws it.
import { clamp, lerp, rng } from '../lib/util.js';
import { stationHalf, stationDepth, stationBridges, turnShift } from './station.js';
import { housePlace } from './stationHouse.js';
import { headEdge } from './terminus.js';
import { findWay } from './way.js';

const COL = 3; export const HALF = [5.4, 4.2, 3.2, 2.2, 1.5];
export const rankOf = (st) => (st.size === 'halt' || st.category === 'rural_halt' ? 0 : st.size === 'major' || st.category === 'major_terminal' || st.category === 'major_junction' ? 3 : st.size === 'medium' || st.category === 'suburban' ? 2 : 1);
// Steam engines really on show at a station: gauge and colour. From the map (JAM, KIR, VZM, NTSK, PNBE, SGUJ) and from reports of railway
// fans and the railway itself; everywhere else no engine stands.
export const PLINTH = {
  NGP: ['ng', '#1d4a34'], GWL: ['ng', '#23262b'], TPJ: ['mg', '#23262b'], MYS: ['mg', '#23262b'], HWH: ['ng', '#7a2320'], VSKP: ['ng', '#1f3f63'], LKO: ['bg', '#23262b'], TDL: ['ng', '#23262b'], PRYJ: ['bg', '#23262b'],
  TNA: ['ng', '#23262b'], INDB: ['mg', '#23262b'], JAM: ['mg', '#23262b'], KIR: ['mg', '#23262b'], VZM: ['ng', '#1d4a34'], NTSK: ['mg', '#23262b'], PNBE: ['bg', '#23262b'], SGUJ: ['ng', '#1f4f7a'],
};
export const near = (P, x, z) => { let b = 1e9; for (let i = 0; i + 3 < P.length; i += 2) { const ux = P[i + 2] - P[i], uz = P[i + 3] - P[i + 1], t = clamp(((x - P[i]) * ux + (z - P[i + 1]) * uz) / (ux * ux + uz * uz || 1), 0, 1), d = Math.hypot(x - P[i] - ux * t, z - P[i + 1] - uz * t); if (d < b) b = d; } return b; };
const area = (F) => { let a = 0; for (let i = 0; i < F.length; i++) { const p = F[i], q = F[(i + 1) % F.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
export const pickW = (r, o) => { let t = 0; for (const k in o) t += o[k]; t *= r(); for (const k in o) if ((t -= o[k]) <= 0) return k; return Object.keys(o)[0]; };

// the ground before the building of a large station, which no siding may cross: asked before the yard itself is planned
export function frontZone(st, region) {
  if (st.head) { const e = headEdge(st); return (s) => (s - e) * st.dead > -8; } // nothing of the yard beyond the buffers
  const K = rankOf(st); if (K < 2) return () => false; const side = st.side ? 1 : -1, line = side > 0 ? turnShift(st) + 12 : -12, c = st.s + (st.bx || 0), h = stationHalf(st, region) + (K > 2 ? 16 : 8), D = stationDepth(st, region) + (K > 2 ? 46 : 30); return (s, d) => { const e = side * (d - line); return Math.abs(s - c) < h && e > -2 && e < D; };
}
// open: narrow peaks go, then the edge is evened out
const even = (P0, P1) => { const n = P1.length, R = 2, f = (A, g) => A.map((_, i) => g(...A.slice(Math.max(0, i - R), i + R + 1))), O = f(f(P1, Math.min), Math.max).map((v, i) => Math.min(v, P1[i])), S = O.map((_, i) => { const q = O.slice(Math.max(0, i - 2), i + 3); return Math.min(O[i], q.reduce((a, b) => a + b, 0) / q.length); }); for (let i = 1; i < n; i++) S[i] = Math.min(S[i], S[i - 1] + COL * 1.4); for (let i = n - 2; i >= 0; i--) S[i] = Math.min(S[i], S[i + 1] + COL * 1.4); return S.map((v, i) => Math.max(v, P0[i])); };

// a piece of ground: columns along X, each from lo to hi
export class Lot {
  constructor(kind, o, t, a, step, lo, hi) { Object.assign(this, { kind, o, t, a, step, lo, hi, n: [-t[1], t[0]], claims: [], gates: [] }); this.ang = Math.atan2(this.n[0], this.n[1]); this.b = a + step * (lo.length - 1); this.deep = Math.max(...hi.map((v, i) => v - lo[i])); }
  at(X, e) { return [this.o[0] + this.t[0] * X + this.n[0] * e, this.o[1] + this.t[1] * X + this.n[1] * e]; }
  inv(x, z) { const a = x - this.o[0], b = z - this.o[1]; return [a * this.t[0] + b * this.t[1], a * this.n[0] + b * this.n[1]]; }
  _(A, X) { const u = clamp((X - this.a) / this.step, 0, A.length - 1), i = Math.min(A.length - 2, Math.floor(u)); return lerp(A[i], A[i + 1], u - i); }
  top(X) { return this._(this.hi, X); } foot(X) { return this._(this.lo, X); }
  inside(X, e, m = 0) { if (X < this.a + m || X > this.b - m) return false; for (const u of m ? [X - m, X, X + m] : [X]) if (e < this.foot(u) + m || e > this.top(u) - m) return false; return true; }
  // a place for something w wide and d deep; m: air round it
  claim(X, e, w, d, m = 0.3) { for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (!this.inside(X + u * w / 2, e + v * d / 2)) return false; for (const c of this.claims) if (Math.abs(X - c[0]) < (w + c[2]) / 2 + m && Math.abs(e - c[1]) < (d + c[3]) / 2 + m) return false; this.claims.push([X, e, w, d]); return true; }
  get size() { let s = 0; for (let i = 0; i + 1 < this.lo.length; i++) s += (this.hi[i] - this.lo[i] + this.hi[i + 1] - this.lo[i + 1]) / 2 * this.step; return s; }
  static rect(kind, x, z, ang, w, d) { const n = Math.max(1, Math.round(w / COL)); return new Lot(kind, [x, z], [Math.cos(ang), Math.sin(ang)], -w / 2, w / n, Array(n + 1).fill(-d / 2), Array(n + 1).fill(d / 2)); }
  // a mapped outline [x, z, ...], seen along its longest side
  static ring(kind, q) {
    const P = []; for (let i = 0; i < q.length; i += 2) P.push([q[i], q[i + 1]]); let best = null; for (let i = 0; i < P.length; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length], l = Math.hypot(bx - ax, bz - az); if (l < 4) continue; const t = [(bx - ax) / l, (bz - az) / l], X = P.map(([x, z]) => x * t[0] + z * t[1]), E = P.map(([x, z]) => -x * t[1] + z * t[0]), w = Math.max(...X) - Math.min(...X), d = Math.max(...E) - Math.min(...E); if (!best || w * d < best[0]) best = [w * d, w >= d ? t : [-t[1], t[0]]]; }
    if (!best) return null; const t = best[1], o = [0, 1].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length), F = P.map(([x, z]) => [(x - o[0]) * t[0] + (z - o[1]) * t[1], -(x - o[0]) * t[1] + (z - o[1]) * t[0]]), a = Math.min(...F.map((p) => p[0])), b = Math.max(...F.map((p) => p[0])); if (b - a < 5) return null;
    const n = Math.max(2, Math.round((b - a) / COL)), lo = [], hi = []; for (let i = 0; i <= n; i++) { const X = clamp(a + (b - a) * i / n, a + 0.05, b - 0.05), C = []; F.forEach((p, k) => { const s = F[(k + 1) % F.length]; if ((p[0] > X) !== (s[0] > X)) C.push(p[1] + (X - p[0]) / (s[0] - p[0]) * (s[1] - p[1])); }); C.sort((x, y) => x - y); let g = [0, 0]; for (let k = 0; k + 1 < C.length; k += 2) if (C[k + 1] - C[k] > g[1] - g[0]) g = [C[k], C[k + 1]]; lo.push(g[0]); hi.push(g[1]); }
    return new Lot(kind, o, t, a, (b - a) / n, lo, hi);
  }
}

// G: what is known about the ground before anything is built: { path, level(x, z), wet(x, z), rail(x, z): metres to the nearest track or siding, hut(x, z): a house of the map }
// places: [kind, name, more, [x, z, ...]] in world metres; lanes: [{ k, P: [x, z, ...] }]. rear: the second entrance on the far side { ds, half, D }
export class Precinct {
  constructor({ st, region, ground, places = [], lanes = [], code = '', rear = null, own = null, main = null }) { // own: a building drawn after pictures { half, D, line, ds, front: { half, e0, e1, y } = the ground its builder paves itself }. main: { st, path } when st is only the head of a terminus (terminus.js)
    this.main = main;
    Object.assign(this, { st, region, G: ground, lanes, rear, own, code: String(code || st.code || st.id || '').toUpperCase() }); const r = this.r = rng(st.index * 911 + 77 + [...this.code].reduce((a, c) => a * 7 + c.charCodeAt(0), rear ? 91 : 3) % 9973);
    this.rank = rear ? Math.min(2, rankOf(st)) : rankOf(st); const path = ground.path, side = st.side ? 1 : -1, k = st.side ? turnShift(st) : 0; this.side = rear ? -side : side; this.half = (rear || own)?.half ?? stationHalf(st, region); this.D = (rear || own)?.D ?? stationDepth(st, region);
    const s = this.s = st.s + (rear ? rear.ds : own ? own.ds : st.bx || 0), line = this.line = !rear ? (own ? own.line : housePlace(path, st, region).line) : side > 0 ? st.plats[0].a - 3.6 : Math.max(st.plats.at(-1).b, st.rightMax || 0) + 3.6, p = path.at(s, {}), w = path.world(s, line, 0);
    this.rail = p.y; this.n = [-Math.sin(p.h) * this.side, Math.cos(p.h) * this.side]; this.t = [this.n[1], -this.n[0]]; this.o = [w.x, w.z]; this.ang = Math.atan2(this.n[0], this.n[1]); this.e0 = this.D + 6.4; this.annex = []; this.lots = []; this.marks = []; this.front = null;
    this.places = places.map(([kind, name, more, q]) => { const F = []; for (let i = 0; i < q.length; i += 2) F.push(this.inv(q[i], q[i + 1])); let X = 0, e = 0; for (const [a, b] of F) { X += a / F.length; e += b / F.length; } return { kind, name: name || '', more, q, F, X, e, area: area(F) }; });
    // a street right behind the building: the steps end where it begins
    for (const l of lanes) for (let i = 0; i + 3 < l.P.length; i += 2) { const u = this.inv(l.P[i], l.P[i + 1]), v = this.inv(l.P[i + 2], l.P[i + 3]); if (Math.max(u[0], v[0]) < -this.half || Math.min(u[0], v[0]) > this.half || Math.abs(v[0] - u[0]) < Math.abs(v[1] - u[1])) continue; const e = Math.min(u[1], v[1]) - (HALF[l.k] ?? 2.2) - 1.3; if (e > this.D + 1.6 && e < this.e0) this.e0 = e; }
    // the street steps of the footbridges come down beside the building: 20 m along the platform, always towards the start of the line (footbridge.js)
    this.stairs = stationBridges(st, region).map((q) => [this.side * (q - 1.5 - s), this.side * (q - 21.5 - s)].sort((a, b) => a - b));
    if (this.rank && !rear) this.offices(); if (own?.front) this.given(own.front); else this.plan(); /* a halt has a small yard of beaten earth and a path to it */ if (!rear) this.around();
  }
  at(X, e) { return [this.o[0] + this.t[0] * X + this.n[0] * e, this.o[1] + this.t[1] * X + this.n[1] * e]; }
  inv(x, z) { const a = x - this.o[0], b = z - this.o[1]; return [a * this.t[0] + b * this.t[1], a * this.n[0] + b * this.n[1]]; }
  get kind() { return this.rank ? 2 : 3; } // class of the road that leads here: two lanes of tar, one lane to a halt; never a mere path
  level(X, e) { return this.G.level(...this.at(X, e)); }
  free(X, e, m = 2) { const [x, z] = this.at(X, e), G = this.G; return !G.hut(x, z) && G.wet(x, z) < 0.15 && G.rail(x, z) > 5.5 && Math.abs(G.level(x, z) - this.rail + 0.64) < 2 && !this.lanes.some((l) => { const P = l.P, i = P.length >> 2 << 1; return Math.abs(P[i] - x) + Math.abs(P[i + 1] - z) < 900 && near(P, x, z) < (HALF[l.k] ?? 2) + m; }); }

  // small railway offices in a row with the building, along platform 1
  offices() {
    const { r, rank: K, st } = this, kinds = K === 3 ? ['parcel', 'res', 'rpf', 'toilet', 'running'] : K === 2 ? ['parcel', 'relay', 'toilet', 'rpf'] : ['relay', 'toilet', 'gang'], most = K === 3 ? 2 + Math.floor(r() * 3) : K === 2 ? 1 + Math.floor(r() * 2) : r() < 0.75 ? 1 : 2, size = { parcel: [24 + 14 * r(), 11, 8], res: [22, 12, 4], rpf: [14 + 3 * r(), 9, 3], toilet: [9, 6, 2], running: [24, 10, 3], relay: [9 + 5 * r(), 7, 2], gang: [8, 6, 3] }, off = this.s - st.s, lim = st.platLen / 2 - 10; let a = -this.half - 2, b = this.half + 2;
    for (const kind of kinds) { if (this.annex.length >= most) break; if (r() < 0.25) continue; const [w, d, apron] = size[kind], q0 = r() < 0.5 ? -1 : 1; for (const q of [q0, -q0]) { const X = (q < 0 ? a : b) + q * (1.5 + r() * (K === 3 ? 12 : 20) + w / 2); if (Math.abs(this.side * X + off) + w / 2 > lim || this.stairs.some(([u, v]) => X + w / 2 > u - 1 && X - w / 2 < v + 1)) continue; const e = -0.6 + d / 2; if (![-w / 2, 0, w / 2].every((u) => [1, d + apron].every((v) => this.free(X + u, v, 1)))) continue; this.annex.push({ kind, X, e, w, d, apron }); if (q < 0) a = X - w / 2; else b = X + w / 2; break; } }
  }
  // how wide and deep the yard is, and what kind
  plan() {
    const { rank: K, r, D, half, places, G, e0 } = this, all = places.filter((p) => 'PMZGB'.includes(p.kind) && p.area > 90 && p.area < 9000 && Math.abs(p.X) < half + 70 && p.e > D - 4 && p.e < D + 95); let W = !K ? 2 * half + 5 + 7 * r() : [0, 2 * half * 0.8 + 20 + 16 * r(), 2 * half * (0.8 + 0.3 * r()) + 20, 2 * half * (0.85 + 0.3 * r()) + 8][K], M = !K ? 7 + 5 * r() : [0, 13 + 12 * r(), 24 + 18 * r(), 36 + 26 * r()][K]; if (this.rear) { W = 2 * half + 14 + 20 * r(); M = 12 + 14 * r(); } W = clamp(W, K ? 28 : 14, 200);
    let a = -W / 2 + (r() - 0.5) * W * 0.2, b = a + W; const far = all.map((p) => { let u = 1e9, v = -1e9, m = 0; for (const [X, e] of p.F) { u = Math.min(u, X); v = Math.max(v, X); if (e < D + 96) m = Math.max(m, Math.min(e + 2 - e0, 80)); if (Math.abs(X) < half + 62) { a = Math.min(a, X - 2); b = Math.max(b, X + 2); } } return [u - 5, v + 5, m]; }), reach = (X) => { let m = M; for (const [u, v, h] of far) if (X > u && X < v) m = Math.max(m, h); return e0 + m; }; a = Math.max(a, -half - 64); b = Math.min(b, half + 64); const lim = this.st.platLen / 2 + 14, off = this.s - this.st.s; a = Math.max(a, this.side > 0 ? -lim - off : off - lim); b = Math.min(b, this.side > 0 ? lim - off : lim + off);
    const n = Math.max(6, Math.round((b - a) / COL)), step = (b - a) / n, y0 = this.level(0, D + 4), foot = (X) => { if (Math.abs(X) < half + 2.6) return e0; for (const q of this.annex) if (Math.abs(X - q.X) < q.w / 2 + 2) return q.e + q.d / 2 + q.apron; return 3.6; };
    // streets that run past the front end the yard, those that come towards it lead into it
    const past = [], P0 = [], P1 = []; for (const l of this.lanes) for (let i = 0; i + 3 < l.P.length; i += 2) { const u = this.inv(l.P[i], l.P[i + 1]), v = this.inv(l.P[i + 2], l.P[i + 3]); if (Math.max(u[1], v[1]) < 2 || Math.min(u[1], v[1]) > e0 + Math.max(M, ...far.map((q) => q[2])) + 14 || Math.max(u[0], v[0]) < a - 9 || Math.min(u[0], v[0]) > b + 9) continue; if (Math.abs(v[0] - u[0]) > 0.62 * Math.abs(v[1] - u[1])) past.push([u[0], u[1], v[0], v[1], HALF[l.k] ?? 2.2, l]); }
    const thin = K ? 6 : 4, m = clamp(Math.round(-a / step), 0, n); let hi, i0, i1, room;
    // again: no room was found the first time. Then a street that runs close past the door of a bigger station goes through the yard (core cuts it there), a small stream runs
    // on in a pipe below it, and beside the building, where a track lies close to the platform, the yard begins only in line with the front
    const look = (again) => {
      P0.length = P1.length = 0; const through = new Set(again && K > 1 ? past.filter((q) => q[4] < 5 && Math.min(q[1], q[3]) < e0 + 11 && Math.max(q[0], q[2]) > -half && Math.min(q[0], q[2]) < half).map((q) => q[5]) : []), by = past.filter((q) => !through.has(q[5])), pipe = [];
      if (again && K > 1) { const wet = []; for (let i = 0; i <= n; i++) { const W = []; for (let e = 1; e < 50; e += 3) W.push(G.wet(...this.at(a + step * i, e0 + e)) > 0.2); wet.push(W); if (W.filter(Boolean).length < 16 && !W.at(-1)) pipe[i] = true; /* a pond along the line, up to 45 m wide: the yard is a dam through it */ } for (let i = 0; i <= n; i++) if (wet[i].some(Boolean)) { let j = i; while (j < n && wet[j + 1].some(Boolean)) j++; if ((j - i) * step < 42) for (let u = i; u <= j; u++) pipe[u] = true; i = j; } }
      for (let i = 0; i <= n; i++) { const X = a + step * i, f = foot(X), to = reach(X), stop = (e) => { const [x, z] = this.at(X, e); return !pipe[i] && G.wet(x, z) > 0.2 || G.rail(x, z) < 6.5 || Math.abs(G.level(x, z) - y0) > 2.6 || e > (K > 1 ? e0 + 13 : e0 + 7) && G.hut(x, z) || by.some((q) => near(q, X, e) < q[4] + 1.6); }; let e = again && f < e0 && stop(f) ? e0 : f; P0.push(e); for (; e < to; e += 1.5) if (stop(e)) break; P1.push(e); }
      hi = even(P0, P1); i0 = 0; i1 = n; while (i0 < m && hi[i0] - P0[i0] < thin) i0++; while (i1 > m && hi[i1] - P0[i1] < thin) i1--; for (let i = i0; i <= i1; i++) hi[i] = Math.max(hi[i], P0[i] + 0.5); room = Math.max(...hi.slice(Math.max(i0, m - 3), Math.min(i1, m + 3) + 1)) - e0; this.past = by.length > 0; return i1 - i0 >= 4 && room >= (K ? 5.5 : 3.8);
    };
    if (!look() && (this.rear || !look(true))) { look(); { const n = Math.max(2, Math.round((2 * half + 2) / COL)); this.apron = new Lot('apron', this.o, this.t, -half - 1, (2 * half + 2) / n, Array(n + 1).fill(D - 0.4), Array(n + 1).fill(e0 + clamp(room, 0, 5))); } return; } // no room: the door opens on the street
    for (let i = i0; i <= i1; i++) if (Math.abs(a + step * i) < half + 2.6) P0[i] = D - 0.4; // paved up to the steps of the building
    this.front = new Lot('front', this.o, this.t, a + step * i0, step, P0.slice(i0, i1 + 1), hi.slice(i0, i1 + 1)); this.front.claims.push([0, (D - 0.4 + e0) / 2, 2 * half + 5.2, e0 - D + 0.4]); const has = (k, m) => places.some((p) => k.includes(p.kind) && (p.area > m || p.F.length < 3 && m < 200) && Math.abs(p.X) < half + 24 && p.e > D && p.e < D + 80);
    for (const [u, v] of this.stairs) { const X = this.side < 0 ? v - 1.5 : u + 1.5; this.front.claims.push([(u + v) / 2, 3.4, v - u, 4.2], [X, 7, 4, 7]); }
    this.type = this.rear ? pickW(r, { trees: 2, paved: 1, cars: 1 }) : has('P', 150) ? 'cars' : has('G', 150) ? 'garden' : has('Z', 150) ? 'paved' : !K ? pickW(r, { trees: 3, open: 2 }) : K === 1 ? pickW(r, { trees: 5, garden: 1.3, open: 2 }) : pickW(r, K === 3 ? { cars: 3, garden: 2, paved: 1.6, trees: 1.4 } : { cars: 1.6, garden: 1.8, trees: 3, paved: 1 });
    this.paving = !K ? pickW(r, { earth: 5, slab: 1, block: 1 }) : K === 1 ? pickW(r, { earth: 5, tar: 2.2, slab: 1, block: 1.4 }) : this.type === 'paved' ? 'block' : pickW(r, { tar: 5, slab: 1.6, block: 2.6 });
  }
  // the ground in front of a building that was drawn after pictures: its own builder paves it (biharForecourt.js), here it is only kept free
  given({ half, e0, e1, y }) { this.e0 = e0; const n = Math.round(2 * half / COL); this.front = new Lot('front', this.o, this.t, -half, 2 * half / n, Array(n + 1).fill(e0), Array(n + 1).fill(e1)); this.front.claims.push([0, (e0 + e1) / 2, 4 * half, 4 * e1]); this.drawn = true; this.type = this.paving = 'block'; this.plane = [y, 0, 0]; }
  // what else the map knows round the station
  around() {
    const { G } = this, small = { P: [30, 15], M: [13, 6.4], C: [10, 5], B: [24, 14], E: [15, 6], K: [28, 8] }; for (const p of this.places) {
      if (this.front && p.F.length > 2 && Math.abs(p.X) < this.half + 60 && this.front.inside(clamp(p.X, this.front.a, this.front.b), p.e)) { p.front = true; continue; }
      if (p.F.length > 2) { if ('PMCBGgQYZ'.includes(p.kind) && p.area > 60 && p.area < 60000 && this.clearOf(p.X, p.e)) { const l = this.trim(Lot.ring(p.kind, p.q)); if (l) { l.name = p.name; this.lots.push(l); } } continue; }
      if (small[p.kind]) { let done = false; for (const [w, d] of [small[p.kind], [small[p.kind][0] * 0.6, small[p.kind][1] * 0.75]]) for (const [u, v] of [[0, 0], [6, 0], [-6, 0], [0, 7], [0, -7], [12, 5], [-12, 5]]) { if (done) break; const X = p.X + u, e = p.e + v; if (![-1, 0, 1].every((i) => [-1, 0, 1].every((j) => this.clearOf(X + i * w / 2, e + j * d / 2) && this.free(X + i * w / 2, e + j * d / 2, 0.8)))) continue; const [x, z] = this.at(X, e), l = Lot.rect(p.kind, x, z, Math.atan2(this.t[1], this.t[0]), w, d); l.name = p.name; this.lots.push(l); done = true; } continue; }
      if ('WTAFL'.includes(p.kind) && this.clearOf(p.X, p.e)) { const [x, z] = p.q, big = p.kind === 'W' ? 7 : 3.2; if (G.rail(x, z) > big + 2 && !G.hut(x, z)) this.marks.push({ kind: p.kind, x, z, name: p.name, r: big }); }
    }
    const E = PLINTH[this.code], l = this.lots.find((q) => q.kind === 'E'); if (!E) this.lots = this.lots.filter((q) => q.kind !== 'E'); else if (l) l.engine = E; else this.engine = E;
  }
  // a mapped piece of ground without what lies on tracks, platforms, water and houses
  trim(L) {
    if (!L) return null; const G = this.G, n = L.lo.length, ok = (x, z) => { const [X, e] = this.inv(x, z); return this.clearOf(X, e) && G.rail(x, z) > 6.5 && G.wet(x, z) < 0.2 && !G.hut(x, z); }; for (let i = 0; i < n; i++) { const X = clamp(L.a + L.step * i, L.a + 0.3, L.b - 0.3), m = Math.max(1, Math.ceil((L.hi[i] - L.lo[i]) / 1.6)); let best = [0, 0], a = null; for (let j = 0; j <= m; j++) { const e = lerp(L.lo[i], L.hi[i], j / m); if (ok(...L.at(X, e))) { a ??= e; if (e - a > best[1] - best[0]) best = [a, e]; } else a = null; } if (best[1] - best[0] < 3) best = [0, 0]; L.lo[i] = best[0]; L.hi[i] = best[1]; }
    let c = [0, -1], s = null; for (let i = 0; i <= n; i++) if (i < n && L.hi[i] - L.lo[i] > 3 && (s === null || Math.min(L.hi[i], L.hi[i - 1]) - Math.max(L.lo[i], L.lo[i - 1]) > 2)) s ??= i; else { if (s !== null && i - 1 - s > c[1] - c[0]) c = [s, i - 1]; s = i < n && L.hi[i] - L.lo[i] > 3 ? i : null; } if (c[1] - c[0] < 2) return null; const cut = (A) => A.slice(c[0], c[1] + 1), l = new Lot(L.kind, L.o, L.t, L.a + L.step * c[0], L.step, cut(L.lo), cut(L.hi)); return l.size > 50 ? l : null;
  }
  clearOf(X, e) { if (this.main && this.G.railway(...this.at(X, e))) return false; const st = this.st, F = this.front, s = this.s + this.side * X, d = this.line + this.side * e; if (s > st.s0 - 20 && s < st.s1 + 20 && d > st.plats[0].a - 3 && d < Math.max(st.plats.at(-1).b, st.rightMax || 0) + 3) return false; return !(Math.abs(X) < this.half + 3 && e > -4 && e < this.e0 + 1) && !(F && X > F.a - 1 && X < F.b + 1 && e > F.foot(X) - 1 && e < F.top(X) + 1) && !this.annex.some((q) => Math.abs(X - q.X) < q.w / 2 + 2 && Math.abs(e - q.e) < q.d / 2 + q.apron + 1); }

  // land that belongs to the station itself: nothing of the town stands or runs here. w: what the thing takes sideways
  core(s, d, w = 0) {
    const st = this.main?.st || this.st, lo = st.plats[0].a - 3.2, hi = Math.max(st.plats.at(-1).b, st.rightMax || 0) + 3.2; if (s > st.s0 - 24 - w && s < st.s1 + 24 + w && d > lo - w && d < hi + w) return true;
    if (this.main ? Math.abs(s - headEdge(st)) > 260 : Math.abs(s - this.s) > this.half + 210) return false; const p = (this.main?.path || this.G.path).world(s, d, 0); return this.claimed(p.x, p.z, w);
  }
  // metres from (x, z) to the ground this yard takes, 0 on it
  beyond(X, e) {
    const f = (a, b, t) => Math.max(0, a - X, X - b, e - t); let m = f(-this.half - 2, this.half + 2, this.e0 + 0.5); for (const q of this.annex) m = Math.min(m, f(q.X - q.w / 2 - 1.5, q.X + q.w / 2 + 1.5, q.e + q.d / 2 + q.apron));
    const F = this.front; if (F) { const c = clamp(X, F.a, F.b); m = Math.min(m, Math.max(Math.abs(X - c), e - F.top(c), F.foot(c) - 2 - e, 0)); } return m;
  }
  // The yard is levelled: one even, slightly sloping plane laid through the land it takes, running out into the land round it
  flatten() {
    if (this.drawn) return;
    const S = [0, 0, 0, 0, 0, 0, 0, 0, 0]; const F = this.front, a = F ? Math.min(F.a, -this.half) : -this.half, b = F ? Math.max(F.b, this.half) : this.half; for (let i = 0; i <= 14; i++) for (let j = 0; j <= 8; j++) { const X = a + (b - a) * i / 14, e = 3 + (F && F.top(clamp(X, F.a, F.b)) > this.e0 ? F.top(clamp(X, F.a, F.b)) - 3 : this.e0 - 3) * j / 8, y = this.level(X, e); if (this.beyond(X, e) > 0 || this.G.wet(...this.at(X, e)) > 0.2) /* the bed of a pond that the yard fills says nothing about its level */ continue; S[0]++; S[1] += X; S[2] += e; S[3] += X * X; S[4] += X * e; S[5] += e * e; S[6] += y; S[7] += X * y; S[8] += e * y; }
    const n = S[0]; if (n < 6) return; const mX = S[1] / n, me = S[2] / n, my = S[6] / n, xx = S[3] / n - mX * mX + 1, xe = S[4] / n - mX * me, ee = S[5] / n - me * me + 1, xy = S[7] / n - mX * my, ey = S[8] / n - me * my, D = xx * ee - xe * xe, p = clamp((xy * ee - ey * xe) / D, -0.02, 0.02), q = clamp((ey * xx - xy * xe) / D, -0.03, 0.03); this.plane = [my - p * mX - q * me, p, q];
  }
  // height of the land h at (x, z) once the yard is laid
  lay(h, x, z) { const A = this.plane; if (!A) return h; const [X, e] = this.inv(x, z); if (e < -1 || Math.abs(X) > this.half + 230 || e > this.D + 150) return h; const m = this.beyond(X, e); const N = this.room || 8; if (m > N + 11) return h; const t = 1 - Math.max(0, m - N) / 11; /* level for 8 m more (12 in the classic towns, room): the points of the land mesh lie that far apart, and one high point outside would draw grass over the yard */ return h + (A[0] + A[1] * X + A[2] * e - h) * Math.min(1, (e + 1) / 3) * t * t * (3 - 2 * t); }
  // car parks are levelled too, each on a plane of its own (classic towns)
  flattenLots() {
    const flats = []; for (const l of this.lots) { if (!'PMCB'.includes(l.kind)) continue; const S = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i <= 10; i++) for (let j = 0; j <= 6; j++) { const X = lerp(l.a, l.b, i / 10), e = lerp(l.foot(X), l.top(X), j / 6), y = this.G.level(...l.at(X, e)); S[0]++; S[1] += X; S[2] += e; S[3] += X * X; S[4] += X * e; S[5] += e * e; S[6] += y; S[7] += X * y; S[8] += e * y; }
      const n = S[0], mX = S[1] / n, me = S[2] / n, my = S[6] / n, xx = S[3] / n - mX * mX + 1, xe = S[4] / n - mX * me, ee = S[5] / n - me * me + 1, xy = S[7] / n - mX * my, ey = S[8] / n - me * my, D = xx * ee - xe * xe, p = clamp((xy * ee - ey * xe) / D, -0.03, 0.03), q = clamp((ey * xx - xy * xe) / D, -0.03, 0.03); flats.push([l, my - p * mX - q * me, p, q]); }
    if (flats.length) this.flats = flats;
  }
  // height of the land h with the car parks laid into it; where two lie side by side the nearer one counts more
  layLots(h, x, z) {
    let W = 0, Y = 0, M = 0; for (const [l, y, p, q] of this.flats) { const [X, e] = l.inv(x, z); if (X < l.a - 23 || X > l.b + 23) continue; const c = clamp(X, l.a, l.b), m = Math.max(Math.abs(X - c), e - l.top(c), l.foot(c) - e, 0); if (m > 23) continue; const t = 1 - Math.max(0, m - 12) / 11, w = t * t * (3 - 2 * t), v = w / (0.05 + m * m); W += v; Y += v * (y + p * X + q * e); M = Math.max(M, w); }
    return W ? h + (Y / W - h) * M : h;
  }
  // how much the level of the yard and its car parks counts at (x, z) against the bank of a road: all of it on their own ground, less towards a road outside. hit(x, z): metres to the edge of the nearest road
  hold(x, z, hit) {
    const [X, e] = this.inv(x, z); let m = 99; if (this.plane && e > -1 && Math.abs(X) < this.half + 230 && e < this.D + 150) m = this.beyond(X, e); if (this.flats && m > 0) for (const [l] of this.flats) { const [u, v] = l.inv(x, z); if (u < l.a - 23 || u > l.b + 23) continue; const c = clamp(u, l.a, l.b); m = Math.min(m, Math.max(Math.abs(u - c), v - l.top(c), l.foot(c) - v, 0)); }
    if (m > 23) return 0; const s = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }; return s(23, 12, m) * (m > 0 ? 1 - s(1, 7, m) * (1 - s(0.5, 7, hit(x, z))) : 1);
  }
  claimed(x, z, w = 0) {
    const [X, e] = this.inv(x, z); if (e < -3 || e > this.D + 130) return false; if (Math.abs(X) < this.half + 2 + w && e < this.e0 + 0.5 + w) return true; for (const q of this.annex) if (Math.abs(X - q.X) < q.w / 2 + 1.5 + w && e < q.e + q.d / 2 + q.apron + w) return true;
    const F = this.front; if (!F) return false; const c = clamp(X, F.a, F.b), o = Math.abs(X - c); return o < w + 0.4 && e > F.foot(c) - 2 - w && e < F.top(c) + w + 0.4;
  }
  // the fence behind the platform leaves the building and the offices open. s: metres along the line
  gap(s) { if (this.main) return false; const X = this.side * (s - this.s); return Math.abs(X) < (this.rear ? 4 : this.half + 1.5) || this.annex.some((q) => Math.abs(X - q.X) < q.w / 2 + 0.8); }
  // may a street end here? Yes, where it runs into the yard
  open(x, z) { const F = this.front; if (!F) return false; const [X, e] = this.inv(x, z), c = clamp(X, F.a, F.b); return Math.abs(X - c) < 8 && e < F.top(c) + 9 && e > F.foot(c); }
  // the point just inside the yard where such a street meets it
  meet(x, z) { const F = this.front, [X, e] = this.inv(x, z), c = clamp(X, F.a + 2.5, F.b - 2.5), t = F.top(c); return this.at(c, clamp(e, F.foot(c) + 3, t - 1.4)); }
  // the ways in: where streets reach the yard. If none does, one is laid to the nearest street, square out of the yard and round into the road
  link(list, free) {
    const F = this.front; if (!F) return null; const G = []; let by = null; /* the street that passes nearest: X, middle of it, bare metres between its edge and the yard */ for (const l of list) { for (const i of [0, l.P.length - 2]) { const [X, e] = this.inv(l.P[i], l.P[i + 1]); if (X > F.a - 8 && X < F.b + 8 && e > F.foot(X) && e < F.top(X) + 9) { G.push(clamp(X, F.a + 4, F.b - 4)); by = [0, 0, -9]; } } for (let i = 0; i + 3 < l.P.length; i += 2) for (const t of [0, 0.5]) { const [X, e] = this.inv(lerp(l.P[i], l.P[i + 2], t), lerp(l.P[i + 1], l.P[i + 3], t)); if (X > F.a + 5 && X < F.b - 5 && Math.abs(e - F.top(X)) < HALF[l.k] + 4) { G.push(X); const gap = e - F.top(X) - HALF[l.k]; if (!by || gap < by[2]) by = [X, e, gap, l]; } } }
    this.linked = true; G.sort((p, q) => p - q); if (G.length) { const lo = G[0], hi = G.at(-1); F.gates = hi - lo > 30 ? [lerp(lo, hi, 0.1), lerp(lo, hi, 0.9)] : [(lo + hi) / 2]; if (by && by[2] > 0.6) { F.gates = [by[0]]; return { k: this.kind, P: [...this.at(by[0], F.top(by[0]) - 1.4), ...this.at(by[0], by[1])] }; } return null; }
    const C = []; for (const u of this.drawn ? [0.5] : [0.5, 0.3, 0.7, 0.12, 0.88]) { const X = lerp(F.a, F.b, u), e = F.top(X); if (e < F.foot(X) + 5) continue; const [x, z] = this.at(X, e); for (const l of list) if (l.k < 4) for (let i = 0; i + 1 < l.P.length; i += 2) { const d = Math.hypot(l.P[i] - x, l.P[i + 1] - z) * (1 + Math.abs(u - 0.5) * 0.3), [, f] = this.inv(l.P[i], l.P[i + 1]); if (d < 230 && f > e - 12) C.push([d, X, e, l.P[i], l.P[i + 1]]); } }
    C.sort((p, q) => p[0] - q[0]); let last = null, n = 0; for (const [, X, e, x1, z1] of C) { if (last && Math.hypot(last[0] - x1, last[1] - z1) < 9 && last[2] === X) continue; last = [x1, z1, X]; if (++n > 60) break; const A = this.at(X, e - 1.4), B = this.at(X, e + 6), h = Math.min(60, Math.hypot(x1 - B[0], z1 - B[1]) * 0.45), T = [B[0] + this.n[0] * h, B[1] + this.n[1] * h], m = Math.max(3, Math.round(Math.hypot(x1 - B[0], z1 - B[1]) / 6)), O = [...A];
      for (let i = 0; i <= m; i++) { const t = i / m, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; O.push(a * B[0] + b * T[0] + c * x1, a * B[1] + b * T[1] + c * z1); } let ok = true; for (let i = 2; ok && i < O.length - 2; i += 2) { const [q, f] = this.inv(O[i], O[i + 1]); if (free && !free(O[i], O[i + 1]) && !(Math.abs(q - X) < 4 && f < e + 8) || i > 3 && F.inside(q, f)) ok = false; } if (ok) { F.gates = [X]; return { k: this.kind, P: O }; } }
    F.gates = [lerp(F.a, F.b, 0.5)]; this.linked = false; return null;
  }
  // no street close by: the way to the nearest road, round everything that stands between (way.js). roads: RoadMap
  *way(roads, cost, o = {}) {
    const F = this.front || this.apron; if (!F) return null; const w = HALF[this.kind], from = []; for (const u of this.drawn ? [0.5] : this.front ? [0.5, 0.3, 0.7, 0.12, 0.88] : [0.5]) { const X = lerp(F.a, F.b, u), e = F.top(X); if (this.front && e < F.foot(X) + 5) continue; const [x, z] = this.at(X, e), r = roads.near(x, z); if (!this.front && r && r.e < 4) return null; /* the door opens on a street */ from.push([x, z, ...this.n, Math.abs(u - 0.5) * 30, X]); }
    if (this.front && !this.drawn) for (const [X, q] of [[F.a, -1], [F.b, 1]]) { const e = F.top(X + -q * 3) - 5; if (e > F.foot(X) + 4) from.push([...this.at(X, e), this.t[0] * q, this.t[1] * q, 25, X - q * 4, e]); } // or out at the side
    this.far = Infinity; const W = yield* findWay({ from, roads, cost, w, ...o }); if (!W) return null; this.far = W.len; const X = W.from[5], P = W.P; if (this.front) { const e = W.from[6]; F.gates = e ? [] : [X]; if (e) F.claims.push([X, e, 14, 8]); const [x, z] = this.at(X, e ?? F.top(X) - 1.4); P[0] = x; P[1] = z; } this.linked = true; this.found = P; return { k: this.kind, P };
  }
  // every place on the map where vehicles stand is joined to a road, or it is not there. Returns the new side roads
  *join(roads, cost, o = {}) {
    const out = [], keep = [], F = this.linked && this.front; for (const l of this.lots) {
      if (!'PMCB'.includes(l.kind)) { keep.push(l); continue; } yield; let ok = false; const m = (l.a + l.b) / 2, E = [], far = l.b - l.a > 40 ? [0.5, 0.15, 0.85] : [0.5]; for (const u of far) { const X = lerp(l.a, l.b, u); E.push([...l.at(X, l.top(X)), l.n[0], l.n[1]], [...l.at(X, l.foot(X)), -l.n[0], -l.n[1]]); } for (const [X, q] of [[l.a, -1], [l.b, 1]]) E.push([...l.at(X, (l.foot(X) + l.top(X)) / 2), l.t[0] * q, l.t[1] * q]);
      const edge = []; for (let X = l.a; X <= l.b + 0.1; X += 2.5) edge.push(l.at(X, l.top(X)), l.at(X, l.foot(X))); for (const X of [l.a, l.b]) for (let e = l.foot(X); e < l.top(X); e += 2.5) edge.push(l.at(X, e));
      for (const [x, z] of edge) { const r = roads.near(x, z); if (r && r.e < 0.5) { ok = true; break; } if (F) { const [X, e] = F.inv(x, z); if (F.inside(X, e, -1.5) && e > this.e0) { ok = true; break; } } }
      if (!ok) { const other = (x, z) => (this.lots.some((q) => { const [X, e] = q.inv(x, z); return X > q.a - 0.5 && X < q.b + 0.5 && e > q.foot(X) - 0.5 && e < q.top(X) + 0.5; }) ? 0 : cost(x, z)), W = yield* findWay({ from: E, roads, cost: other, reach: 150, ...o }); if (W) { ok = true; const [x, z, nx, nz] = W.from; W.P[0] = x - nx * 1.2; W.P[1] = z - nz * 1.2; const r = { k: 3, P: W.P }; roads.add(r); out.push(r); } }
      if (ok) keep.push(l);
    }
    this.lost = this.lots.length - keep.length; this.lots = keep; return out;
  }
}
