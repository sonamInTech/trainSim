// The way from a yard, a car park or a bus stand to the nearest road. Nothing where cars stand may lie in the open country with no road to it:
// findWay looks for the easiest line over the ground, round water, tracks and houses, and returns it as the drawn line of a side road that
// ends square on the middle of the road it meets. No way: null, and then the place is left out (precinct.js).
import { lerp, clamp } from '../lib/util.js';

const CELL = 32, WIDE = [5.4, 4.2, 3.2, 2.2, 1.5];
const key = (a, b) => (a + 32768) * 65536 + b + 32768;

// the roads one may end on, in squares so that the nearest is found quickly. lines: [{ k, P: [x, z, ...] }]
// The class of a side road: never wider than the road it joins at its end, or its end sticks out beyond that road as a round bulge.
// lines: [{ k, P }], k: its own class. A path across the fields does not make a drive to a station a path as well
export function joinClass(P, lines, k) {
  const x = P.at(-2), z = P.at(-1), D = []; let m = 100, o = k; for (const l of lines) for (let i = 0; i + 3 < l.P.length; i += 2) { const ux = l.P[i + 2] - l.P[i], uz = l.P[i + 3] - l.P[i + 1], t = clamp(((x - l.P[i]) * ux + (z - l.P[i + 1]) * uz) / (ux * ux + uz * uz || 1), 0, 1), d = (l.P[i] + ux * t - x) ** 2 + (l.P[i + 1] + uz * t - z) ** 2; if (d < 100) D.push(d, l.k); if (d < m) { m = d; o = l.k; } } for (let i = 0; i < D.length; i += 2) if (Math.sqrt(D[i]) < Math.sqrt(m) + 1.5) o = Math.min(o, D[i + 1]); /* where several meet the widest counts */ return Math.max(k, Math.min(o, 3));
}
export class RoadMap {
  constructor(lines) { this.H = new Map(); this.q = {}; for (const l of lines) this.add(l); }
  add(l) { const P = l.P; for (let i = 0; i + 3 < P.length; i += 2) { const x0 = Math.min(P[i], P[i + 2]) - CELL, x1 = Math.max(P[i], P[i + 2]) + CELL, z0 = Math.min(P[i + 1], P[i + 3]) - CELL, z1 = Math.max(P[i + 1], P[i + 3]) + CELL; for (let a = Math.floor(x0 / CELL); a <= x1 / CELL; a++) for (let b = Math.floor(z0 / CELL); b <= z1 / CELL; b++) { const k = key(a, b); let L = this.H.get(k); if (!L) this.H.set(k, (L = [])); L.push(l, i); } } }
  // the nearest road within 32 m: e = metres to its edge, x, z = the point on its middle, t = where on the piece i; null when there is none
  near(x, z) {
    const L = this.H.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!L) return null; const o = this.q; o.e = 1e9; for (let j = 0; j < L.length; j += 2) { const l = L[j], i = L[j + 1], P = l.P, ux = P[i + 2] - P[i], uz = P[i + 3] - P[i + 1], n = ux * ux + uz * uz || 1, t = clamp(((x - P[i]) * ux + (z - P[i + 1]) * uz) / n, 0, 1), px = P[i] + ux * t, pz = P[i + 1] + uz * t, e = Math.hypot(x - px, z - pz) - (WIDE[l.k] ?? 2.2); if (e < o.e) { o.e = e; o.l = l; o.i = i; o.t = t; o.x = px; o.z = pz; } }
    return o.e < CELL ? o : null;
  }
}

// takes doubled points and small hooks out of a way, where the straight line is free. Both ends stay
export function tidy(P, free) {
  for (let i = 2; i < P.length - 2 && P.length > 4;) { if (Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]) < 3 || Math.hypot(P.at(-2) - P[i], P.at(-1) - P[i + 1]) < 3) P.splice(i, 2); else i += 2; }
  for (let i = 2, go = 0; i < P.length - 2 && P.length > 4 && go < 200; go++) {
    const ax = P[i] - P[i - 2], az = P[i + 1] - P[i - 1], bx = P[i + 2] - P[i], bz = P[i + 3] - P[i + 1], turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); let ok = turn > 1.2 && Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) < (turn > 1.75 ? 40 : 25);
    if (ok) { const x = ax + bx, z = az + bz, l = Math.hypot(x, z), n = Math.ceil(l / 4); for (let e = 2; e < n - 1 && ok; e++) if (!free(P[i - 2] + x * e / n, P[i - 1] + z * e / n)) ok = false; } if (ok) { P.splice(i, 2); i = Math.max(2, i - 2); } else i += 2;
  }
  return P;
}

// from: [[x, z, nx, nz, extra metres, name], ...] = places on the edge of the yard and the direction out of it. cost(x, z): 1 = easy ground, more =
// metres count for more, 0 = no way. h(x, z): height of the land. reach: longest way in metres. good(x, z, l, i): may one end here?
export function* findWay({ from, roads, cost, h = () => 0, reach = 500, step = 7, w = 2.2, good = null }) {
  if (!from.length) return null; const ask = cost, seen = new Map(); cost = (x, z) => { const k = key(Math.round(x / 2), Math.round(z / 2)); let v = seen.get(k); if (v === undefined) seen.set(k, v = ask(x, z)); return v; }; /* the same ground is asked for many times */
  const G = step, X0 = from[0][0], Z0 = from[0][1], C = new Map(), D = new Map(), heap = []; let work = 0;
  const at = (k) => { let c = C.get(k); if (c) return c; const a = Math.floor(k / 65536) - 32768, b = k % 65536 - 32768, x = X0 + a * G, z = Z0 + b * G; c = { x, z, y: h(x, z), c: spot(x, z) }; C.set(k, c); return c; };
  // the ground under the whole width of the road
  const spot = (x, z) => { const r = roads.near(x, z); if (r && r.e < w + 1.4) return 0; let m = cost(x, z); if (!m) return 0; const u = w + 1; for (const [p, q] of [[u, 0], [-u, 0], [0, u], [0, -u]]) { const c = cost(x + p, z + q); if (!c) return 0; if (c > m) m = c; } return m; };
  const push = (d, k) => { let i = heap.length; heap.push([d, k]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const o = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return o; };
  // a straight piece: its metres, weighted, or Infinity where something is in the way
  const run = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / 3.5)); let s = 0; for (let i = 0; i <= n; i++) { const c = spot(lerp(x0, x1, i / n), lerp(z0, z1, i / n)); if (!c) return Infinity; s += c; } if (l <= 12) return l * s / (n + 1); const a = h(x0, z0), b = h(x1, z1); if (Math.abs(b - a) / l > 0.14) return Infinity; const m = Math.ceil(l / 14); for (let i = 1; i < m; i++) if (Math.abs(h(lerp(x0, x1, i / m), lerp(z0, z1, i / m)) - lerp(a, b, i / m)) > 3) return Infinity; /* nor over a hill or a hollow in between */ return l * s / (n + 1); };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  // first some metres straight out of the gate
  for (const f of from) { const [x, z, nx, nz, more = 0] = f; const direct = roads.near(x + nx * 4, z + nz * 4); if (direct && direct.e < w + 1.6 && direct.e > -1 && (!good || good(direct.x, direct.z, direct.l, direct.i))) return { P: [x, z, direct.x, direct.z], from: f, len: Math.hypot(direct.x - x, direct.z - z), l: direct.l }; /* the road is at the gate */
    const c0 = roads.near(x, z); if (c0 && c0.e < 18) { const m = Math.hypot(c0.x - x, c0.z - z) || 1, ux = (c0.x - x) / m, uz = (c0.z - z) / m, hit = { x: c0.x, z: c0.z, l: c0.l, i: c0.i }; let ok = ux * nx + uz * nz > 0.5 && (!good || good(hit.x, hit.z, hit.l, hit.i)); for (let e = w + 1.5; ok && e < m - 1; e += 2) if (!cost(x + ux * e, z + uz * e)) ok = false; if (ok) return { P: [x, z, hit.x, hit.z], from: f, len: m, l: hit.l }; } /* or straight in front of it */
    for (const out of [w + 5, 3.5]) { const px = x + nx * out, pz = z + nz * out; if (!spot(px, pz)) continue; const a = Math.round((px - X0) / G), b = Math.round((pz - Z0) / G); let ok = 0; for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(a + p, b + q), c = at(k); if (!c.c || (c.x - x) * nx + (c.z - z) * nz < 1.5) continue; const d = out + more + Math.hypot(c.x - px, c.z - pz) * c.c; if (d < (D.get(k)?.d ?? 1e9)) { D.set(k, { d, p: -1, f, x: px, z: pz }); push(d, k); ok++; } } if (ok) break; } }
  let end = null; while (heap.length) {
    const [d, k] = pop(), n = D.get(k); if (n.done || d > n.d) continue; n.done = true; if (d > reach) break; if (++work % 5 === 0) yield; const c = at(k), r = roads.near(c.x, c.z);
    if (r && r.e < w + 2 + G * 1.5) { const x = r.x, z = r.z, l = r.l, i = r.i, m = Math.hypot(c.x - x, c.z - z), y = h(x, z); if ((!good || good(x, z, l, i)) && Math.abs(y - c.y) < 0.16 * m + 0.4) { end = { k, x, z, l }; break; } }
    const a = Math.floor(k / 65536) - 32768, b = k % 65536 - 32768; for (const [p, q] of dirs) { const e = key(a + p, b + q), o = D.get(e); if (o && o.done) continue; const t = at(e); if (!t.c) continue; const m = Math.hypot(p, q) * G, g = Math.abs(t.y - c.y) / m; if (g > 0.13) continue; let v = (t.c + c.c) / 2; if (p * p + q * q > 1.5) { const s = spot((c.x + t.x) / 2, (c.z + t.z) / 2); if (!s) continue; v = Math.max(v, s); } const s = d + m * v * (1 + 5 * g); if (s < (o ? o.d : 1e9) && s < reach) { D.set(e, { d: s, p: k, f: n.f, x: n.x, z: n.z }); push(s, e); } } }
  if (!end) return null;
  // drawn with as few bends as the ground allows
  const L = [], n = D.get(end.k); for (let k = end.k; k !== -1; k = D.get(k).p) { const c = at(k); L.push([c.x, c.z]); } L.push([n.x, n.z]); L.reverse(); yield;
  const O = [L[0]]; let i = 0; while (i < L.length - 1) { let j = L.length - 1, own = 0; for (; j > i + 1; j--) { own = 0; for (let q = i; q < j; q++) own += run(...L[q], ...L[q + 1]); const s = run(...L[i], ...L[j]); if (++work % 5 === 0) yield; if (s < Infinity && s <= own * 1.04 + 1) break; } O.push(L[j]); i = j; }
  const P = [n.f[0], n.f[1]]; for (const [x, z] of O) P.push(x, z); P.push(end.x, end.z);
  tidy(P, cost);
  let len = 0; for (let q = 2; q < P.length; q += 2) len += Math.hypot(P[q] - P[q - 2], P[q + 1] - P[q - 1]); return { P, from: n.f, len, l: end.l };
}
