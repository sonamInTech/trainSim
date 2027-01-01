// Small hand-made repairs where a road or a canal of the real lines meets a bridge (1 Jan 2027, found in the picture pack). Changes the sections
// s<k>.json; can be run again at any time, after banks.py always. What belongs there was looked up in the satellite picture.
//   node scripts/real/across.mjs          then `node scripts/audit-roads.mjs` and `node scripts/audit-water.mjs`
import { registerHooks } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
const ctx = () => new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 512, height: 512, addEventListener() {}, getContext: ctx }) }; globalThis.window = globalThis;
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(fs.readFileSync(path.join(www, String(u)))) : netFetch(u, o));
const { REAL } = await import(url('js/data/real/lines.js')), { loadReal } = await import(url('js/world/real.js')), { Path } = await import(url('js/world/route.js'));
// WAYS: a road that bent in the middle of its bridge goes straight across and turns on the bank. Line, chainage, points [metres along the line from
// there, metres beside it (+ = right)]; the first and the last lie on the road as it is.
const WAYS = [
  ['r_punjab', 76519, [[12, -71], [12.4, -60], [13.2, -48], [15.5, -37], [18.2, -30.5], [19, -25], [17.2, -19.8], [13, -16.9], [8, -15.8], [-9, -14.6], [-16, -15], [-24, -16.4]]],
  ['r_mithila', 57554, [[34, 36], [22, 34.4], [2, 33], [-22, 33], [-42, 34.6], [-60, 36.6], [-75, 38]]],
  ['r_gangetic', 103990, [[41, -44], [30, -46.4], [20, -50], [13, -54], [4, -57.5], [-7, -61.5], [-12, -63.6]]],
];
// JOIN: a canal that stops at the bank on both sides, because the map leaves out the culvert: its two ends meet below the track (bridges: spans.py)
const JOIN = [['r_gangetic', 103991], ['r_gangetic', 105466]];
// SLIM: a canal drawn much wider than it is, which grew narrow in steps below its bridge. Line, chainage, true width; it widens again over 150 m
const SLIM = [['r_gangetic', 140425, 24]];
const r1 = (v) => +v.toFixed(1);
for (const id of new Set([...WAYS, ...JOIN, ...SLIM].map((v) => v[0]))) {
  const route = REAL[id]; await loadReal(route, 0); const P = new Path(route), open = new Map(), sec = (s) => { const k = Math.min(Math.ceil(P.length / 12000) - 1, Math.floor(s / 12000)); if (!open.has(k)) { const f = path.join(www, 'assets/real', id, `s${k}.json`); open.set(k, { f, D: JSON.parse(fs.readFileSync(f, 'utf8')) }); } return open.get(k).D; };
  for (const [, s, way] of WAYS.filter((v) => v[0] === id)) {
    const D = sec(s), Q = way.map(([a, d]) => { const w = P.world(s + a, d, 0); return [w.x - D.o[0], w.z - D.o[1]]; }); let best = null;
    D.roads.forEach((R, i) => { const near = (q) => { let m = [1e9, 0]; for (let j = 1; j < R.length; j += 2) { const e = Math.hypot(R[j] - q[0], R[j + 1] - q[1]); if (e < m[0]) m = [e, j]; } return m; }, a = near(Q[0]), b = near(Q.at(-1)); if (a[1] !== b[1] && (!best || a[0] + b[0] < best.e)) best = { e: a[0] + b[0], i, a: a[1], b: b[1] }; });
    if (!best || best.e > 12) { console.log(id, s, 'NO ROAD THERE', best && best.e.toFixed(1)); continue; }
    const R = D.roads[best.i], back = best.a > best.b, [a, b] = back ? [best.b, best.a] : [best.a, best.b]; if (back) Q.reverse(); Q[0] = [R[a], R[a + 1]]; Q[Q.length - 1] = [R[b], R[b + 1]];
    const O = []; for (let i = 0; i < Q.length - 1; i++) { const p0 = Q[i - 1] || (a > 1 ? [R[a - 2], R[a - 1]] : Q[0]), p1 = Q[i], p2 = Q[i + 1], p3 = Q[i + 2] || (b + 2 < R.length ? [R[b + 2], R[b + 3]] : p2), n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
      const T = [p0, p1, p2, p3].reduce((t, p, k, A) => { t.push(k ? t[k - 1] + Math.max(0.01, Math.sqrt(Math.hypot(p[0] - A[k - 1][0], p[1] - A[k - 1][1]))) : 0); return t; }, []), mix = (A, B, t0, t1, t) => [0, 1].map((c) => (A[c] * (t1 - t) + B[c] * (t - t0)) / (t1 - t0));
      for (let e = 1; e <= n; e++) { const t = T[1] + (T[2] - T[1]) * e / n, A1 = mix(p0, p1, T[0], T[1], t), A2 = mix(p1, p2, T[1], T[2], t), A3 = mix(p2, p3, T[2], T[3], t), B1 = mix(A1, A2, T[0], T[2], t), B2 = mix(A2, A3, T[1], T[3], t); O.push(...mix(B1, B2, T[1], T[2], t).map(r1)); } }
    D.roads[best.i] = [...R.slice(0, a + 2), ...O, ...R.slice(b + 2)]; console.log(id, s, 'road', best.i, 'k' + R[0], 'ends met within', best.e.toFixed(1), 'm,', (b - a) / 2, '->', O.length / 2, 'points');
  }
  for (const [, s] of JOIN.filter((v) => v[0] === id)) {
    const D = sec(s), q = P.at(s, {}), C = Math.cos(q.h), E = Math.sin(q.h), cap = [null, null];
    for (const W of D.water) for (const r of W[2]) for (let i = 0; i < r.length; i += 3) { const j = (i + 3) % r.length, mid = (k) => { const x = r[k] + D.o[0] - q.x, z = r[k + 1] + D.o[1] - q.z; return [x * C + z * E, -x * E + z * C]; }, a = mid(i), b = mid(j); if (Math.abs(a[0]) > 24 || Math.abs(b[0]) > 24 || Math.abs(a[0] - b[0]) < 5) continue; let y = 0; for (let k = 0; k < r.length; k += 3) y += mid(k)[1]; const e = y > 0 ? 1 : 0, m = Math.abs(a[1] + b[1]); if (m < 60 && (!cap[e] || m < cap[e].m)) cap[e] = { m, r, v: [[i, a], [j, b]].sort((u, v) => u[1][0] - v[1][0]) }; }
    if (!cap[0] || !cap[1]) { console.log(id, s, 'NO ENDS', cap.map(Boolean)); continue; }
    const gap = (cap[0].m + cap[1].m) / 2; cap[0].v.forEach(([i], n) => { const k = cap[1].v[n][0]; for (let c = 0; c < 3; c++) cap[0].r[i + c] = cap[1].r[k + c]; }); console.log(id, s, 'canal joined, gap was about', gap.toFixed(1), 'm');
  }
  for (const [, s, wide] of SLIM.filter((v) => v[0] === id)) {
    const D = sec(s), q = P.at(s, {}), C = Math.cos(q.h), E = Math.sin(q.h), at = (x, z) => { x += D.o[0] - q.x; z += D.o[1] - q.z; return [x * C + z * E, -x * E + z * C]; }, back = (u, v) => [q.x + u * C - v * E - D.o[0], q.z + u * E + v * C - D.o[1]], L = D.water.flatMap((W) => W[2].map((r, k) => ({ W, k, r, Q: Array.from({ length: r.length / 3 }, (_, i) => [...at(r[i * 3], r[i * 3 + 1]), r[i * 3 + 2]]) }))).filter(({ Q }) => Q.some((p) => Math.hypot(p[0], p[1]) < 260));
    // from shore to shore at the distance v from the track, where u lies in the water
    const shore = (u, v) => { const X = []; for (const { Q } of L) { const Y = []; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; if ((a[1] > v) !== (b[1] > v)) Y.push(a[0] + (v - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } Y.sort((a, b) => a - b); for (let i = 0; i + 1 < Y.length; i += 2) X.push([Y[i], Y[i + 1]]); } return X.sort((a, b) => Math.max(a[0] - u, u - a[1]) - Math.max(b[0] - u, u - b[1]))[0]; }, mid = shore(0, 0.01);
    if (!mid || mid[1] - mid[0] < wide + 4) { console.log(id, s, 'is', mid && (mid[1] - mid[0]).toFixed(1), 'm wide already'); continue; }
    for (const o of L) { const N = [], { Q } = o; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], n = Math.min(Math.abs(a[1]), Math.abs(b[1])) < 170 || a[1] * b[1] < 0 ? Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 12)) : 1; for (let e = 0; e < n; e++) N.push([a[0] + (b[0] - a[0]) * e / n, a[1] + (b[1] - a[1]) * e / n, a[2] + (b[2] - a[2]) * e / n]); }
      o.N = N.map(([u, v, y]) => { const t = Math.min(1, Math.max(0, (Math.abs(v) - 40) / 110)), w = shore(u, v + 0.01); if (t >= 1 || !w || u < w[0] - 3 || u > w[1] + 3) return [u, v, y]; const k = 1 + (Math.min(1, wide / (w[1] - w[0])) - 1) * (1 - t * t * (3 - 2 * t)), c = (w[0] + w[1]) / 2; return [c + (u - c) * k, v, y]; }); }
    for (const o of L) o.W[2][o.k] = o.N.flatMap(([u, v, y]) => { const [x, z] = back(u, v); return [r1(x), r1(z), Math.round(y)]; }); console.log(id, s, 'canal from', (mid[1] - mid[0]).toFixed(1), 'to', wide, 'm');
  }
  for (const { f, D } of open.values()) fs.writeFileSync(f, JSON.stringify(D));
}
process.exit(0);
