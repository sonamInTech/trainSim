// The real rivers and canals that cross the railway beside a station of the classic and network lines. The map of the station
// (townMap.js) knows their course; here each one becomes a bridge of the line with that course and width: `br.own` = { C, B, far }, the
// middle of the water (metres from br.s) and half its width every 10 m from -660 to 660 across the line, read by waterways.js.
// `br.town`: it lies inside the town, which goes on behind it. The others end the town, and the water is as wide as in reality.
import { clamp, smooth } from '../lib/util.js';
import { townAxis, hasTown } from './townMap.js';
import { mapReach } from './cityPlan.js';

const HALF = 66, N = 2 * HALF + 1, MOVE = 205;
// what the maps leave out: the true width (the map of a station ends in the middle of the river), the name, steel trusses
const WIDE = { KWR: 1180, NLR: 560, BH: 800, BZA: 1080 };
const NAME = { KWR: 'Koilwar Bridge over the Son', NLR: 'Penna river bridge', BH: 'Narmada river bridge', BZA: 'Krishna river bridge', LKR: 'Kiul river bridge', KIUL: 'Kiul river bridge', MNVL: 'Tawi river bridge', HWH: 'Hooghly river bridge' };
const TRUSS = new Set(['KWR', 'BH', 'BZA', 'LKR', 'KIUL', 'HWH']);
const code = (st) => String(st.code || st.id || '').toUpperCase();
const lap = (q, a, b) => Math.min(q[1], b) - Math.max(q[0], a);

// the waters of a station's map, cut across every 10 m: rows of [from, to, which waters]
function rowsOf(F) {
  const W = F.D.water.map(([t, name, ...R], k) => ({ t, name, k, L: R.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push(F.sd(r[i], r[i + 1])); return o; }) }));
  return Array.from({ length: N }, (_, n) => {
    const d = (n - HALF) * 10 + (n === HALF ? 2.6 : 0.01), all = [];
    for (const w of W) { const X = []; for (const r of w.L) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; if ((p[1] > d) !== (q[1] > d)) X.push(p[0] + (d - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } X.sort((a, b) => a - b); for (let i = 0; i + 1 < X.length; i += 2) all.push([X[i], X[i + 1], w]); }
    all.sort((a, b) => a[0] - b[0]); const out = []; for (const q of all) { const l = out.at(-1); if (l && q[0] < l[1] + 8) { l[1] = Math.max(l[1], q[1]); l[2].add(q[2]); } else out.push([q[0], q[1], new Set([q[2]])]); } return out;
  });
}
// follows one water from the track outwards on both sides; null where it only touches the railway
function follow(R, q) {
  const C = new Float32Array(N), B = new Float32Array(N), used = new Set(q[2]), seen = [0, 0]; C[HALF] = (q[0] + q[1]) / 2; B[HALF] = (q[1] - q[0]) / 2;
  for (const g of [-1, 1]) {
    let c = C[HALF], w = q[1] - q[0], v = 0, lost = 0, run = true;
    for (let i = HALF + g; i >= 0 && i < N; i += g) {
      const a = c + v - w / 2, b = c + v + w / 2, k = R[i].filter((x) => lap(x, a - 8 - lost, b + 8 + lost) > 0).sort((x, y) => lap(y, a, b) - lap(x, a, b))[0]; let m = c + v, l = w;
      if (k) { const lim = Math.max(w * 1.9, w + 24); l = Math.min(k[1] - k[0], lim); m = l < k[1] - k[0] ? clamp(c + v, k[0] + l / 2, k[1] - l / 2) : (k[0] + k[1]) / 2; lost = 0; if (run) seen[g > 0 ? 1 : 0] = Math.abs(i - HALF) * 10; for (const x of k[2]) if (l >= (k[1] - k[0]) * 0.6) used.add(x); } else { lost = Math.min(30, lost + 6); if (lost > 12) run = false; }
      const n = clamp(m - c, -34, 34); v = k ? v * 0.5 + n * 0.5 : v * 0.86; c += n; w += (l - w) * (k ? 0.5 : 0); C[i] = c; B[i] = w / 2;
    }
  }
  return Math.min(...seen) < 60 ? null : { C, B, used };
}
// no steeper bend than the mesh of the land can follow: it never runs along the line for long
const tame = (A) => { const o = A.slice(); for (const g of [-1, 1]) for (let i = HALF + g; i >= 0 && i < N; i += g) o[i] = o[i - g] + clamp(A[i] - A[i - g], -13, 13); return o; };
const title = (n) => { n = n.replace(/\b[a-z]/g, (c) => c.toUpperCase()); return /bridge/i.test(n) ? n : /creek|canal/i.test(n) ? n + ' bridge' : n.replace(/ river$/i, '') + ' river bridge'; };
const soft = (A) => { const o = A.slice(); for (let i = 1; i < N - 1; i++) o[i] = (A[i - 1] + 2 * A[i] + A[i + 1]) / 4; return o; };

// Adds them to route.bridges. What was invented (route._dry) stays as it is, but gives way: a made-up river between two stations where the
// real one is known, and every bridge that would stand too close.
export function townRivers(route, stations, length) {
  const key = stations.map((st) => [st.s, st.platLen, st.nLines, st.dead, hasTown(st)]).join(), R = route._rivers; if (R && R.key === key) { route.bridges = R.bridges; route.limits = R.limits; stations.forEach((st, i) => { [st.rivers, st.drains] = R.at[i]; }); return; } // the same bridges each time the line is laid out
  lay(route, stations, length); route._rivers = { key, bridges: route.bridges, limits: route.limits, at: stations.map((st) => [st.rivers, st.drains]) };
}
function lay(route, stations, length) {
  for (const st of stations) { st.rivers = null; st.drains = null; } const made = route._dry.bridges, limits = route._dry.limits.map((l) => ({ ...l })), own = [];
  const lo = (st) => st.s0 - 95 - st.yardLead - st.ladder - 12, hi = (st) => st.s1 + 110 + st.ladder + 12;
  stations.forEach((st, i) => {
    if (!hasTown(st)) return; const F = townAxis(st, route); if (!F.D.water?.length) return; const R = rowsOf(F), id = code(st), done = [];
    for (const q of R[HALF]) {
      if (q[1] - q[0] < 5 || ![...q[2]].some((w) => w.t === 'r' || w.t === 'c') || [...q[2]].some((w) => w.t === 'o')) continue;
      const dir = (q[0] + q[1]) / 2 < st.s ? -1 : 1; if (st.dead && dir === st.dead) continue; const T = follow(R, q); if (!T) continue;
      const reach = mapReach(stations, i, dir, length), flat = id !== 'BZA' && id !== 'KLK' && id !== 'GMO' && F.hills; let [a, b] = q; const w0 = b - a;
      if (flat && w0 < 60) continue; /* a brook in the hills: it stays what it was, it runs steeply down */
      // clear of the points: it moves outwards, a small one that would have to go too far runs on below the yard in a pipe (`drains`)
      const move = dir > 0 ? Math.max(0, hi(st) + 6 - a) : Math.min(0, lo(st) - 6 - b); if (Math.abs(move) > MOVE && w0 < 60) { (st.drains ||= []).push([(a + b) / 2, w0]); continue; }
      const near = (dir > 0 ? a : -b) + dir * move - dir * st.s; if (near > reach - 30) continue;
      if (done.some((o) => Math.abs(o - (a + b) / 2) < w0 / 2 + 90)) { for (const w of T.used) (st.rivers.at(-1).skip).add(w.k); continue; } done.push((a + b) / 2);
      // wider than its map, or the town ends with it
      const cut = (dir > 0 ? b - st.s : st.s - a) > F.U - 14, big = w0 > 150 || cut || near + w0 > reach - 70; let { C, B } = T; if (cut) { const W = WIDE[id] || w0 * 1.15; for (let k = 0; k < N; k++) { const e = C[k] - dir * B[k]; B[k] = W / 2; C[k] = e + dir * W / 2; } }
      C = tame(soft(soft(C))); B = soft(soft(B)); const c0 = C[HALF], m = Math.abs(C[HALF + 4] - C[HALF - 4]) / 80, sq = smooth(0.35, 0.9, m), far = big ? 230 : 400;
      for (let k = 0; k < N; k++) { const d = Math.abs(k - HALF) * 10, e = (C[k] - c0) * (1 - sq * (1 - smooth(14, 120, d))); C[k] = far * Math.tanh(e / far); B[k] = clamp(B[k], 5.5, Math.max(B[HALF] * 1.35, B[HALF] + 14)); } // it passes below the rails squarely enough, and does not wander off along the line
      let x0 = 1e9, x1 = -1e9; for (let d = -14; d <= 20; d += 2) { const u = d / 10 + HALF, k = Math.floor(u), t = u - k, c = C[k] + (C[k + 1] - C[k]) * t, h = B[k] + (B[k + 1] - B[k]) * t; x0 = Math.min(x0, c - h); x1 = Math.max(x1, c + h); }
      const name = NAME[id] && (w0 > 60 || cut) ? NAME[id] : [...q[2]].map((w) => w.name).find((n) => n && /^[\x20-\x7eāīūṅṇśṣ]+$/.test(n)), w = x1 - x0, type = TRUSS.has(id) && w > 150 ? 'truss' : w < 42 ? 'canal' : 'girder';
      const br = { s: 0, len: type === 'truss' ? Math.ceil((w + 44) / 61) * 61 : Math.round(w + (type === 'canal' ? 21 : 34)), type, depth: type === 'truss' ? 13 : type === 'canal' ? 5 : big ? 8.5 : 6.5, name: name && type !== 'canal' ? (name === NAME[id] ? name : title(name)) : undefined, at: id };
      const mid = (x0 + x1) / 2, s = Math.round(c0 + move + mid); for (let k = 0; k < N; k++) C[k] += c0 + move - s; let wide = 0; for (let k = 0; k < N; k++) wide = Math.max(wide, Math.abs(C[k]) + B[k]); Object.assign(br, { s: s + dir * Math.max(0, Math.ceil(dir > 0 ? hi(st) - s + br.len / 2 : s + br.len / 2 - lo(st))), own: { C, B, far: wide } }); // no end of the bridge in the points if (!big) br.town = true;
      const r = { br, dir, i, skip: new Set([...T.used].map((x) => x.k)) }; (st.rivers ||= []).push(r); own.push(r);
    }
  });
  if (!own.length) { route.bridges = made; route.limits = limits; return; }
  // room between two stations for the ones that end a town: the same river is seen from both sides, and it may not reach the next points
  for (const r of own) { if (r.br.town || r.off) continue; const a = r.dir > 0 ? r.i : r.i - 1, A = stations[a], Z = stations[a + 1], x0 = A ? hi(A) + 8 : 40, x1 = Z ? lo(Z) - 8 : length - 40; for (const o of own) if (o !== r && !o.br.town && (o.dir > 0 ? o.i : o.i - 1) === a) { o.off = o.br.s; if (o.br.len < r.br.len) o.br = r.br; else { const b = o.br; r.br = b; o.br = b; } }
    const b = r.br, room = x1 - x0; if (b.len > room * 0.86) { const k = room * 0.86 / b.len; for (let n = 0; n < N; n++) { b.own.C[n] *= k; b.own.B[n] *= k; } b.own.far *= k; b.len = Math.floor(b.len * k); } b.s = Math.round(clamp(b.s, x0 + b.len / 2, x1 - b.len / 2)); }
  const real = [...new Set(own.map((r) => r.br))], gap = (s) => { let k = -1; while (k + 1 < stations.length && stations[k + 1].s < s) k++; return k; }, keep = [];
  for (const b of made) {
    const g = gap(b.s), great = b.type !== 'canal' && !/viaduct/.test(b.type), same = great && real.find((r) => !r.town && r.own.B[HALF] > 75 && gap(r.s) === g); /* a made-up river gives way to a real great one, not to a brook */
    if (same) { const d = same.s - b.s; if (b.name && !NAME[same.at]) same.name = b.name; for (const l of limits) if (l.s0 < b.s && l.s1 > b.s) { const h = Math.max((l.s1 - l.s0) / 2, same.len / 2 + 60); l.s0 = Math.round(b.s + d - h); l.s1 = Math.round(b.s + d + h); } continue; }
    if (real.some((r) => Math.abs(r.s - b.s) < Math.max(r.len / 2, r.own.far) + b.len / 2 + 190)) { for (let k = limits.length - 1; k >= 0; k--) if (great && limits[k].s0 < b.s && limits[k].s1 > b.s) limits.splice(k, 1); continue; }
    keep.push(b);
  }
  // two of them side by side: the greater one leaves the other its banks
  real.sort((a, b) => a.s - b.s); for (let i = 1; i < real.length; i++) { const a = real[i - 1], b = real[i], A = a.own, Z = b.own; if (b.s - a.s > A.far + Z.far + 40) continue; const g = A.B[HALF] > Z.B[HALF] ? A : Z, G = g === A ? a : b, over = new Float32Array(N); for (let k = 0; k < N; k++) over[k] = Math.max(0, a.s + A.C[k] + A.B[k] + 30 + (G.town ? 12 : Math.min(55, G.len * 0.17) + 48 * smooth(70, 260, Math.abs(k - HALF) * 10)) - (b.s + Z.C[k] - Z.B[k])); const w = soft(soft(soft(over))); for (let k = 0; k < N; k++) { const e = Math.min(Math.max(w[k], over[k]), 2 * g.B[k] - 24); if (e <= 0) continue; g.B[k] -= e / 2; g.C[k] += (g === A ? -1 : 1) * e / 2; } }
  for (const { own: { C, B }, own } of real) own.edge = [-1, 1].map((e) => { let a = 1e9, b = -1e9; for (let k = 4; k < N - 4; k++) { a = Math.min(a, C[k] + e * B[k]); b = Math.max(b, C[k] + e * B[k]); } return [a - 18, b + 18]; }); // where its shores lie along the line: the land has closer points there
  route.bridges = [...keep, ...real].sort((a, b) => a.s - b.s); route.limits = limits;
}
