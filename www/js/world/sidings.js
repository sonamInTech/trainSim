// The tracks beside the running lines at a station: yards, carriage sidings, sheds and the lines that part for another place, as they lie
// on the map (scripts/real/yards.py). The game's own tracks stand a little differently from the real ones, so whatever comes too near is
// moved or cut there - and every end left over is then led back into a track by a turnout, ends at a buffer stop or runs off out of sight.
// Nothing here is known to the dispatcher: no train of the game ever runs on these tracks.
import { clamp } from '../lib/util.js';

export const STEP = 4;                // metres between two points of a track
const CLOSE = 2.6, BESIDE = 6.2;      // nearer than CLOSE it is the running line itself; else it keeps BESIDE from it, so that a mast fits between
const APART = 4.1, RMIN = 185;        // least distance of two tracks, least radius of a turnout curve
export const FREE = 0, LINE = 1, LAND = 2, END = 3, SIDE = 4, BLOCK = 5; // what stands in the way of a track

const seg = (px, pz, ax, az, bx, bz) => { const ux = bx - ax, uz = bz - az, t = clamp(((px - ax) * ux + (pz - az) * uz) / (ux * ux + uz * uz || 1), 0, 1); return Math.hypot(px - ax - ux * t, pz - az - uz * t); };
// pieces of track by squares, to ask quickly how near the next one is
export class TrackGrid {
  constructor(size = 24) { this.k = size; this.m = new Map(); }
  add(id, P) { const k = this.k; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], x0 = Math.floor(Math.min(a[0], b[0]) / k), x1 = Math.floor(Math.max(a[0], b[0]) / k), z0 = Math.floor(Math.min(a[1], b[1]) / k), z1 = Math.floor(Math.max(a[1], b[1]) / k); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const c = x * 65536 + z; let l = this.m.get(c); if (!l) this.m.set(c, l = []); l.push([id, a[0], a[1], b[0], b[1], i]); } } }
  remove(id) { for (const [c, l] of this.m) { const n = l.filter((q) => q[0] !== id); if (n.length !== l.length) this.m.set(c, n); } }
  // least distance up to r; skip(id, i): pieces that do not count
  near(x, z, r, skip = null) { const k = this.k; let b = Infinity; this.id = -1; for (let i = Math.floor((x - r) / k), e = Math.floor((x + r) / k); i <= e; i++) for (let j = Math.floor((z - r) / k), f = Math.floor((z + r) / k); j <= f; j++) { const l = this.m.get(i * 65536 + j); if (l) for (const q of l) { if (skip && skip(q[0], q[5])) continue; const d = seg(x, z, q[1], q[2], q[3], q[4]); if (d < b) { b = d; this.id = q[0]; this.i = q[5]; } } } return b <= r ? b : Infinity; }
}

const resample = (P, step) => { const o = []; let l = 0; const c = [0]; for (let i = 1; i < P.length; i++) c.push(l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const n = Math.max(1, Math.round(l / step)); for (let k = 0, i = 0; k <= n; k++) { const s = l * k / n; while (i < P.length - 2 && c[i + 1] < s) i++; const t = c[i + 1] > c[i] ? (s - c[i]) / (c[i + 1] - c[i]) : 0; o.push([P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t]); } return o; };
const long = (P) => { let l = 0; for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return l; };

// list: tracks of the map [[s, d], ...] with ends a, b (number of the track joined, -1 stops, -2 leaves) and kind k.
// env: lo(s), hi(s) the outermost running lines, bar(s, d) what stands in the way apart from the running lines, posts [[s, d]].
// Gives [{ P, e: [end, end], k }], an end being 'line' | 'track' | 'stop' | 'away'.
export function* layYard(list, env) {
  const R = [], G = new TrackGrid(); let n = 0;
  /* 1. what is free of the running lines. Beside them the tracks keep to an even border, which steps aside in good time where a line is added */
  const nb = Math.ceil((env.s1 - env.s0) / STEP) + 1, border = [1, -1].map((sg) => { const W = 11, raw = new Float32Array(nb).fill(-1e4), top = new Float32Array(nb); let v = -1e4; for (let i = 0; i < nb; i++) { const s = env.s0 + i * STEP, q = sg > 0 ? env.hi(s) : env.lo(s); if (q !== null) v = q * sg + BESIDE; raw[i] = v; } for (let i = nb - 2; i >= 0; i--) if (raw[i] < -9e3) raw[i] = raw[i + 1];
    for (let i = 0; i < nb; i++) { let m = -1e9; for (let j = Math.max(0, i - W); j <= Math.min(nb - 1, i + W); j++) m = Math.max(m, raw[j]); top[i] = m; } for (let g = 0; g < 2; g++) { const w = g ? 5 : 6, c = top.slice(); for (let i = 0; i < nb; i++) { let a = 0, k = 0; for (let j = i - w; j <= i + w; j++) { a += c[clamp(j, 0, nb - 1)]; k++; } top[i] = a / k; } } return top; });
  const beside = (s, d, sg) => { const u = clamp((s - env.s0) / STEP, 0, nb - 1.001), i = Math.floor(u), B = border[sg > 0 ? 0 : 1], b = B[i] + (B[i + 1] - B[i]) * (u - i), x = d * sg - b; return x > 40 ? d : sg * (b + (x + Math.sqrt(x * x + 9)) / 2); };
  for (const [src, t] of list.entries()) {
    if (++n % 8 === 0) yield; const P = resample(t.P, STEP); let run = null, last = 0, side = 0; const N = P.length;
    const close = (why) => { if (run && run.P.length > 3) { run.e[1] = why; R.push(run); } run = null; };
    for (let i = 0; i < N; i++) {
      let [s, d] = P[i]; const lo = env.lo(s), hi = env.hi(s); let why = env.bar(s, d), sg = 0;
      if (!why && lo !== null) { if (d > hi + CLOSE) { sg = 1; d = beside(s, d, 1); } else if (d < lo - CLOSE) { sg = -1; d = beside(s, d, -1); } else why = LINE; if (!why && env.again && Math.abs(d - P[i][1]) > 1.2) why = env.bar(s, d); /* moved aside it may stand on something else */ }
      if (why || run && sg && run.sg && sg !== run.sg) { close(why || LINE); last = why || LINE; if (why) continue; }
      if (!run) run = { src, k: t.k, P: [], e: [i === 0 ? (t.a >= 0 ? { to: t.a } : t.a === -1 ? 'stop' : 'leave') : last, null], sg: 0 }; run.sg ||= sg; run.P.push([s, d]);
    }
    if (run) close(t.b >= 0 ? { to: t.b } : t.b === -1 ? 'stop' : 'leave');
  }
  /* small unevenness left by the cutting; a kink at a dead end goes with the end */
  for (const r of R) {
    const P = r.P, N = P.length; for (let g = 0; g < 5; g++) for (let i = 2; i < N - 2; i++) P[i][1] = (P[i - 2][1] + 2 * P[i - 1][1] + 2 * P[i][1] + 2 * P[i + 1][1] + P[i + 2][1]) / 8;
    const turn = (i) => { const [a, b] = P[i - 2], [c, d] = P[i], [e, f] = P[i + 2], w = Math.atan2(f - d, e - c) - Math.atan2(d - b, c - a); return Math.abs(Math.atan2(Math.sin(w), Math.cos(w))); };
    for (const e of [0, 1]) if (r.e[e] === 'stop' || typeof r.e[e] === 'number') { let k = 0; for (let i = 2; i < Math.min(14, P.length - 14); i++) if (turn(e ? P.length - 1 - i : i) > 8 / 110) k = i + 1; if (k) { if (e) P.length -= k; else P.splice(0, k); } }
    if (++n % 5 === 0) yield;
  }
  yield; R.forEach((r, i) => { r.id = i; G.add(i, r.P); });
  /* 2. ends that lay on another track of the map: is that one still there? */
  for (const r of R) for (const e of [0, 1]) { const q = r.e[e]; if (!q || q.to === undefined) continue; const p = r.P[e ? r.P.length - 1 : 0]; let best = null, bd = 4; for (const o of R) if (o.src === q.to && o !== r) for (let i = 0; i + 1 < o.P.length; i++) { const d = seg(p[0], p[1], ...o.P[i], ...o.P[i + 1]); if (d < bd) { bd = d; best = o; } } r.e[e] = best ? { on: best } : LINE; }
  /* two tracks pushed together: the outer, shorter one gives way */
  const joined = (r, o, p, far = 110) => { for (const [a, b] of [[r, o], [o, r]]) for (const e of [0, 1]) if (a.e[e] && a.e[e].on === b) { const q = a.P[e ? a.P.length - 1 : 0]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) < far) return true; } return false; };
  const drop = (r) => { r.gone = true; G.remove(r.id); for (const o of R) if (!o.gone) for (const e of [0, 1]) if (o.e[e] && o.e[e].on === r) o.e[e] = LINE; };
  for (const r of [...R].sort((a, b) => long(a.P) - long(b.P))) {
    if (r.gone) continue; if (++n % 6 === 0) yield; let bad = 0, a = -1, b = -1; for (let i = 0; i < r.P.length; i++) { const p = r.P[i], d = G.near(p[0], p[1], 3.4, (id) => id === r.id || joined(r, R[id], p)); if (d < 3.4) { bad++; if (a < 0) a = i; b = i; } }
    if (bad < 4) continue; const head = r.P.slice(0, Math.max(0, a - 2)), tail = r.P.slice(b + 3); G.remove(r.id);
    const keep = head.length >= tail.length ? [head, 1] : [tail, 0]; if (keep[0].length * STEP < 70) { drop(r); continue; } r.P = keep[0]; r.e[keep[1]] = LINE; G.add(r.id, r.P);
  }
  /* a joint that the pushing has pulled a little apart is closed again, one that is far apart is loose */
  for (const r of R) if (!r.gone) for (const e of [0, 1]) if (r.e[e] && r.e[e].on) {
    const P = r.P, n = P.length, p = P[e ? n - 1 : 0], O = r.e[e].on.P; let b = 1e9, q = null; for (let i = 0; i + 1 < O.length; i++) { const [ax, az] = O[i], ux = O[i + 1][0] - ax, uz = O[i + 1][1] - az, t = clamp(((p[0] - ax) * ux + (p[1] - az) * uz) / (ux * ux + uz * uz || 1), 0, 1), x = ax + ux * t, z = az + uz * t, l = Math.hypot(p[0] - x, p[1] - z); if (l < b) { b = l; q = [x, z]; } }
    if (b > 1.6 || n < 14) { if (b > 0.3) r.e[e] = LINE; continue; } const m = Math.min(n - 3, 16), dx = q[0] - p[0], dz = q[1] - p[1]; G.remove(r.id); for (let i = 0; i < m; i++) { const w = 0.5 + 0.5 * Math.cos(Math.PI * i / m), c = P[e ? n - 1 - i : i]; c[0] += dx * w; c[1] += dz * w; } G.add(r.id, P);
  }
  /* 3. every loose end is led into the nearest running line, or into a track that already is */
  const E = (s, sg) => (sg > 0 ? env.hi(s) : env.lo(s)), slope = (f, s) => (f(s + 2) - f(s - 2)) / 4;
  const along = (o) => { const P = o.P, up = P.at(-1)[0] > P[0][0]; return (s) => { let a = 0, b = P.length - 1; if (up ? s < P[0][0] || s > P[b][0] : s > P[0][0] || s < P[b][0]) return null; while (b - a > 1) { const m = (a + b) >> 1; if (up ? P[m][0] <= s : P[m][0] >= s) a = m; else b = m; } const t = (s - P[a][0]) / (P[b][0] - P[a][0] || 1); return P[a][1] + (P[b][1] - P[a][1]) * t; }; };
  const even = (o) => { if (o.mono === undefined || o.monoN !== o.P.length) { const up = Math.sign(o.P.at(-1)[0] - o.P[0][0]); o.mono = o.P.every((p, i) => !i || (p[0] - o.P[i - 1][0]) * up > STEP * 0.5); o.monoN = o.P.length; } return o.mono; };
  let strict = true; // at first a track is led only into one whose own end is settled, so that two loose ends never hold on to each other
  const tie = (r, e, into) => { // into: null = running line, else a track; gives the new points of the track with its end moved, or the track that is in the way
    const Q = e ? r.P : [...r.P].reverse(), f = into ? along(into) : null; let block = null;
    if (into) { /* its own end ahead must be settled, and not on this very track */ const up = into.P.at(-1)[0] > into.P[0][0], fwd = Q.at(-1)[0] > Q[Math.max(0, Q.length - 6)][0]; let o = into, k = up === fwd ? 1 : 0; for (let q = 0; q < 12; q++) { const z = o.e[k]; if (typeof z === 'number' || z === 'leave') { if (strict) return { block: null }; break; } if (!z.on) break; if (z.on === r) return { block: null }; const n = z.on, u = n.P.at(-1)[0] > n.P[0][0]; o = n; k = u === fwd ? 1 : 0; } }
    for (const cut of [0, 2, 4, 7, 11, 16, 23, 31, 42, 56, 74, 94, 118, 146]) {
      const m = Q.length - 1 - cut; if (m < 5) break; const [s0, d0] = Q[m], [a, b] = Q[m - 4], ds = s0 - a, dir = Math.sign(ds); if (Math.abs(ds) < 0.72 * Math.hypot(ds, d0 - b)) continue; const m0 = (d0 - b) / Math.abs(ds), lo = env.lo(s0); if (lo === null && !into) continue;
      const sg = lo === null ? 0 : d0 > env.hi(s0) ? 1 : -1, F = into ? f : (s) => E(s, sg);
      for (let L = 36; L <= 260; L += 14) {
        const s1 = s0 + dir * L, d1 = F(s1), back = F(s1 - 2), on = F(s1 + 2); if (d1 === null || back === null || on === null || into && F(s1 + dir * 9) === null) continue; const m1 = (on - back) / 4 * dir, h = d1 - d0; if (Math.abs(m1) > 0.5) continue;
        const k0 = (6 * h - L * (4 * m0 + 2 * m1)) / (L * L), k1 = (-6 * h + L * (2 * m0 + 4 * m1)) / (L * L); if (Math.max(Math.abs(k0), Math.abs(k1)) > 1 / RMIN) continue;
        const K = Math.ceil(L / STEP), N = []; let ok = true, was = Math.abs(d0 - (F(s0) ?? d1)), way = Math.sign(d0 - (F(s0) ?? d1)) || 1;
        for (let i = 1; i <= K && ok; i++) { const t = i / K, t2 = t * t, t3 = t2 * t, s = s0 + dir * L * t, d = (2 * t3 - 3 * t2 + 1) * d0 + (t3 - 2 * t2 + t) * L * m0 + (3 * t2 - 2 * t3) * d1 + (t3 - t2) * L * m1, T = F(s); if (T === null) { ok = false; break; } const off = (d - T) * way;
          if (off < -0.03 || off > was + 0.4 || env.bar(s, d) && !(env.bar(s, d) === LINE)) { ok = false; break; } was = Math.min(was, off); if (into && env.lo(s) !== null && d > env.lo(s) - 4 && d < env.hi(s) + 4) { ok = false; break; }
          const c = G.near(s, d, APART, (id, q) => id === r.id || into && id === into.id || R[id].e.some((x) => x && x.on === (into || 0)) && off < 3 || !into && R[id].e.includes('line') && off < 3.4); if (c < APART && !(into && off < 1)) { block ||= R[G.id]; ok = false; break; }
          if (env.posts.some((p) => Math.abs(p[0] - s) < 7 && Math.abs(p[1] - d) < 2.3)) { ok = false; break; } N.push([s, d]); }
        if (ok) { const P = [...Q.slice(0, m + 1), ...N]; return { P: e ? P : P.reverse() }; }
      }
    }
    return { block };
  };
  // out of sight: a wide bend away from the line, then straight on
  const leave = (r, e) => {
    const Q = e ? r.P : [...r.P].reverse(); for (const cut of [0, 12, 25, 40, 60, 80, 100, 120, 140]) for (const rad of [420, 340, 280]) {
      const m = Q.length - 1 - cut; if (m < 12) break; let [s, d] = Q[m], h = Math.atan2(d - Q[m - 4][1], s - Q[m - 4][0]); const sg = Math.sign(d - (env.lo(s) ?? 0)) || 1, fwd = Math.cos(h) >= 0 ? 1 : -1, goal = fwd > 0 ? sg * 1.13 : Math.PI - sg * 1.13, N = []; let ok = true; const turn = Math.sign(Math.atan2(Math.sin(goal - h), Math.cos(goal - h)));
      for (let i = 0; i < 260 && Math.abs(d) < 618; i++) { const rest = Math.atan2(Math.sin(goal - h), Math.cos(goal - h)); if (rest * turn > 0) h += turn * Math.min(Math.abs(rest), STEP / rad); s += Math.cos(h) * STEP; d += Math.sin(h) * STEP; const q = env.bar(s, d); if (q && q !== SIDE || G.near(s, d, APART, (id) => id === r.id) < APART) { ok = false; break; } N.push([s, d]); }
      if (ok && N.length && Math.abs(N.at(-1)[1]) >= 600) { const P = [...Q.slice(0, m + 1), ...N]; return e ? P : P.reverse(); }
    } return null;
  };
  const touch = (p, P) => { let b = 1e9; for (let i = 0; i + 1 < P.length; i++) b = Math.min(b, seg(p[0], p[1], P[i][0], P[i][1], P[i + 1][0], P[i + 1][1])); return b; };
  const set = (r, e, P, end) => { G.remove(r.id); r.P = P; r.e[e] = end; G.add(r.id, P); for (const o of R) if (!o.gone && o !== r) for (const k of [0, 1]) if (o.e[k] && o.e[k].on === r && touch(o.P[k ? o.P.length - 1 : 0], P) > 0.6) o.e[k] = LINE; }; // whoever met it on the part that has moved is loose again
  const gap = (r, e) => { const p = r.P[e ? r.P.length - 1 : 0], lo = env.lo(p[0]); return lo === null ? 999 : Math.max(lo - p[1], p[1] - env.hi(p[0]), 0); };
  const fix = function* (want, again = false) {
    const todo = []; for (const r of R) if (!r.gone) for (const e of [0, 1]) if (want(r, e)) { const g = gap(r, e), far = (r.e[e] === END || r.e[e] === 'leave') && (r.k === 1 && g > 45 || g > 95); todo.push([far ? -g : g, r, e, far]); } todo.sort((a, b) => a[0] - b[0]); // the lines to other places first, from the outside inwards, then the sidings from the running line outwards
    for (const go of [0, 1]) for (const [, r, e, far] of todo) {
      strict = !go; if (r.gone || typeof r.e[e] !== 'number' && r.e[e] !== 'leave' && !(r.e[e] === 'stop' && again)) continue; yield; const why = r.e[e], p = r.P[e ? r.P.length - 1 : 0]; if ((why === 'leave' || why === SIDE) && Math.abs(p[1]) > 560) { r.e[e] = 'away'; continue; }
      const off = why === END || why === 'leave', lead = () => { // into the running line, or into the track that lies between
        const g = gap(r, e), seen = new Set([r]), Q = e ? r.P : [...r.P].reverse(), N = Q.length; let t = g < 48 ? tie(r, e, null) : { block: null }; if (t.P) { set(r, e, t.P, 'line'); return true; }
        const beside = []; for (const o of R) if (!o.gone && o !== r && even(o)) { const f = along(o); let b = 1e9; for (const c of [1, 14, 30, 60, 100]) if (N > c) { const v = f(Q[N - c][0]); if (v !== null) b = Math.min(b, Math.abs(v - Q[N - c][1])); } if (b < 46) beside.push([b, o]); } beside.sort((a, b) => a[0] - b[0]); const row = beside.slice(0, 6).map((b) => b[1]); if (t.block) row.unshift(t.block);
        for (const o of row) { if (seen.has(o) || !even(o)) continue; seen.add(o); const u = tie(r, e, o); if (u.P) { set(r, e, u.P, { on: o }); return true; } } return false;
      }, part = () => { const P = leave(r, e); if (P) set(r, e, P, 'away'); return !!P; };
      if (far ? !go && part() || lead() : lead() || !go && off && part()) continue; if (!go) continue;
      r.e[e] = 'stop'; r.cut = r.cut || {}; r.cut[e] = why; /* for the test: an end that could not be joined */
    }
  };
  yield* fix((r, e) => typeof r.e[e] === 'number' || r.e[e] === 'leave');
  /* 4. what hangs on nothing goes, unless one of its ends can be led in after all */
  for (let go = 0; go < 10; go++) {
    /* a group of tracks counts when it meets the running line, or is a line of its own from one side of the land to the other */
    const ok = new Set(), group = new Map(); for (const r of R) if (!r.gone && !group.has(r)) { const g = [r]; group.set(r, g); for (let i = 0; i < g.length; i++) for (const o of R) if (!o.gone && !group.has(o) && (g[i].e.some((e) => e && e.on === o) || o.e.some((e) => e && e.on === g[i]))) { g.push(o); group.set(o, g); } let line = false, away = 0, cut = false; for (const o of g) o.e.forEach((e, i) => { if (e === 'line') line = true; if (e === 'away') away++; if (o.cut && o.cut[i] === LINE && e === 'stop') cut = true; }); if (line || away > 1 && !cut) for (const o of g) ok.add(o); }
    const loose = R.filter((r) => !r.gone && !ok.has(r)), short = R.filter((r) => !r.gone && ok.has(r) && (r.e.includes('stop') || r.e.some((e) => typeof e === 'number')) && long(r.P) < 60); if (!loose.length && !short.length && !R.some((r) => !r.gone && r.e.some((e) => typeof e === 'number'))) break;
    if (go < 2 && loose.length) { const t = new Set(loose); yield* fix((r, e) => t.has(r) && r.e[e] === 'stop' && !r.tried, true); for (const r of loose) if (go) r.tried = true; } else for (const r of loose) drop(r); for (const r of short) if (!r.gone && !R.some((o) => !o.gone && o.e.some((e) => e && e.on === r))) drop(r);
    yield* fix((r, e) => typeof r.e[e] === 'number');
  }
  const out = R.filter((r) => !r.gone); return out.map((r) => ({ P: r.P, k: r.k, e: r.e.map((e) => (e && e.on ? 'track' : typeof e === 'number' ? 'stop' : e)), on: r.e.map((e) => (e && e.on ? out.indexOf(e.on) : -1)), cut: r.cut }));
}

// Tracks [a, b, k, x, z, ...] of the map, in tenths of a metre round the point [ox, oz], brought into the frame of the line between a and b
export function* onLine(path, list, [ox, oz], a, b) {
  const out = [], p = {}, len = path.length; let n = 0; for (const w of list) {
    const P = []; let s = -1; for (let j = 3; j < w.length; j += 2) {
      const x = ox + w[j] / 10, z = oz + w[j + 1] / 10; if (++n % 60 === 0) yield; if (s < 0) { let bd = 1e12; for (let q = Math.max(0, a - 600); q < Math.min(len - 1, b + 600); q += 15) { path.at(q, p); const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < bd) { bd = e; s = q; } } }
      for (let g = 0; g < 8; g++) { path.at(s, p); const e = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h); s = clamp(s + clamp(e, -60, 60), 0, len - 1.01); if (Math.abs(e) < 0.02) break; } path.at(s, p); const e = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h); P.push([s + (Math.abs(e) > 1 ? e : 0), (z - p.z) * Math.cos(p.h) - (x - p.x) * Math.sin(p.h)]); // beyond the end of the line it goes straight on
    } out.push({ P, a: w[0], b: w[1], k: w[2] }); }
  return out;
}

// The yard of one station. list: tracks { P: [[s, d], ...], a, b, k } already in the frame of the line; z: { s0, s1 } the stretch it may
// use; land: [left, right] the station's own ground beside the platforms; bar(s, d): further things in the way.
export function* yardOf({ net, route, path }, st, list, z, land, bar) {
  const G = net.graph, memo = new Map(), at = (s) => { const k = Math.round(s); let r = memo.get(k); if (r) return r; let lo = Infinity, hi = -Infinity; for (const t of G.at(k)) if (k >= t.s0 - 1 && k <= t.s1 + 1 && t.kind !== 'branch') { const d = t.d(k); lo = Math.min(lo, d); hi = Math.max(hi, d); } memo.set(k, r = lo === Infinity ? [null, null] : [lo, hi]); return r; };
  const mix = (s, i) => { const k = Math.floor(s), a = at(k)[i], b = at(k + 1)[i]; return a === null || b === null ? a : a + (b - a) * (s - k); }, B = route.bridges || [], T = route.tunnels || [], end = path.length - 30;
  const env = { again: !!route.real, s0: z.s0, s1: z.s1, lo: (s) => mix(s, 0), hi: (s) => mix(s, 1), posts: net.signals.filter((g) => g.s > z.s0 - 20 && g.s < z.s1 + 20).map((g) => [g.s, g.vd]),
    bar(s, d) {
      if (s < z.s0 + 14 || s > z.s1 - 14 || s < 30 || s > end) return END; if (Math.abs(d) > 618) return SIDE; if (s > st.s0 - 24 && s < st.s1 + 24 && d > land[0] && d < land[1]) return LAND;
      for (const b of B) if (Math.abs(s - b.s) < b.len / 2 + (route.real ? 15 : 9)) return BLOCK; /* beyond the end walls and the slope of the bank there */ for (const t of T) if (s > t.s0 - 25 && s < t.s1 + 25) return BLOCK;
      for (const t of G.at(s)) if (t.kind === 'branch' && s >= t.s0 && s <= t.s1 && Math.abs(t.d(s) - d) < 5) return BLOCK; return bar ? bar(s, d) : 0;
    } };
  return yield* layYard(list, env);
}
