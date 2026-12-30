// Checks every road of the real lines as it is drawn. Run: node scripts/audit-roads.mjs [line ...] [--dump file.json]
// Counts what looks wrong from the train: loose ends, stubs, pinched or folded ribbons, corners tighter than the road is wide, steep steps, land that covers the road.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import path from 'node:path';
const www = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'www'), js = (f) => import(pathToFileURL(path.join(www, 'js', f)).href);
const lib = (f) => pathToFileURL(path.join(www, 'vendor/three', f)).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
// the map loader wants a browser: files from the disk, and pictures of plain earth (the colours do not matter for the roads)
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(readFileSync(path.join(www, String(u)))) : netFetch(u, o));
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
globalThis.document ||= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({ getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (t, k) => t[k] || (() => {}), set: () => true }) }) };
const { REAL } = await js('data/real/lines.js'), { loadReal, RealLand } = await js('world/real.js'), { HALF } = await js('world/roads.js');
const { Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Yards } = await js('world/yardTracks.js');
const args = process.argv.slice(2), at = args.indexOf('--dump'), dump = at >= 0 ? args.splice(at, 2)[1] : null, out = {}, NEAR = 600; let bad = 0;
for (const id of args.length ? args : Object.keys(REAL)) {
  const route = REAL[id], data = await loadReal(route, 0), P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), sum = { km: 0, roads: 0, loose: 0, stub: 0, pinch: 0, fold: 0, corner: 0, steep: 0, buried: 0, alone: 0 }, spots = [], plan = [], bare = []; net.yards = new Yards(P, net);
  for (let k = 0; k < data.n; k++) {
    const D = await data.load(k), land = new RealLand(data, route, P, layout, net); for (const _ of land.attach(D)); const S = land.secs.get(k), T = land.roads; T.X = D.cross.map(([s, , how]) => ({ s, how }));
    const own = (x, z) => { const q = land.near(x, z); return q && q.s > 60 && q.s < P.length - 60 && q.s >= k * 12000 && q.s < (k + 1) * 12000 && Math.abs(q.d) < NEAR ? { s: q.s, d: q.d } : null; };
    for (const R of S.roads) {
      let on = false, a = 0; while (a < R.n - 1) { if ((R.F[a] | R.F[a + 1]) & 1) { a++; continue; } let b = a + 1; while (b < R.n - 1 && !((R.F[b] | R.F[b + 1]) & 1)) b++;
        const run = R.cum[b] - R.cum[a]; let inside = 0;
        for (let i = a; i <= b; i++) { const q = own(R.X[i], R.Z[i]); if (!q) continue; inside++; on = true; const note = (what, more = '') => { sum[what]++; spots.push([what, id, Math.round(q.s), Math.round(q.d), 'k' + R.k, more, Math.round(R.X[i]), Math.round(R.Z[i])]); };
          if (i > a) { const l = R.cum[i] - R.cum[i - 1]; sum.km += l / 1000; if (Math.abs(R.Y[i] - R.Y[i - 1]) > 0.17 * l + 0.03) note('steep', ((R.Y[i] - R.Y[i - 1]) / l).toFixed(2)); for (const sd of [-1, 1]) { const dx = R.X[i] - R.X[i - 1], dz = R.Z[i] - R.Z[i - 1], ex = dx + sd * (R.NX[i] * R.W[i] - R.NX[i - 1] * R.W[i - 1]), ez = dz + sd * (R.NZ[i] * R.W[i] - R.NZ[i - 1] * R.W[i - 1]); if (ex * dx + ez * dz <= 0) { note('fold'); break; } } }
          { let up = 0; for (const u of [-0.8, 0, 0.8]) up = Math.max(up, land.surface(R.X[i] + R.NX[i] * R.W[i] * u, R.Z[i] + R.NZ[i] * R.W[i] * u, 3) - R.Y[i]); if (up > 0.02) note('buried', up.toFixed(1)); } // land on top of the road
          if (R.W[i] < HALF[R.k] * 0.62) note('pinch', R.W[i].toFixed(1));
          if (i > a && i < b) { // turn within one road width
            let p = i, n = i; while (p > a && R.cum[i] - R.cum[p] < 4) p--; while (n < b && R.cum[n] - R.cum[i] < 4) n++; const ux = R.X[i] - R.X[p], uz = R.Z[i] - R.Z[p], vx = R.X[n] - R.X[i], vz = R.Z[n] - R.Z[i], turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)), len = (R.cum[n] - R.cum[p]) / 2; if (len / (turn || 1e-9) < HALF[R.k] + 1.2) note('corner', (len / turn).toFixed(1)); }
          if ((i === a || i === b) && !(Math.abs(q.s - k * 12000) < 90 && k || Math.abs(q.s - k * 12000 - 12000) < 90) && !T.meets(R, i) && !(R.drive && (i === 0 || i === R.n - 1 && Math.abs(q.d) > 240)) /* the way to a station begins in its yard and may end out of sight */ && !(a === 0 && b === R.n - 1 && Math.hypot(R.X[a] - R.X[b], R.Z[a] - R.Z[b]) < 1)) { let e = 0; while (e < 40 && !T.meets(R, i, e)) e++; note('loose', run.toFixed(0) + (i && i < R.n - 1 ? ' cut' : ' end') + ' ' + e + 'm' + (T.X || []).filter((c) => Math.abs(c.s - q.s) < 60).map((c) => ' x' + c.s + ':' + c.how).join('')); } }
        if (inside && run < 22 && !R.drive) sum.stub++; a = b; }
      if (on) { sum.roads++; if (dump) plan.push({ k: R.k, id: k + '.' + R.id, X: [...R.X].map((v) => +v.toFixed(1)), Z: [...R.Z].map((v) => +v.toFixed(1)), W: [...R.W].map((v) => +v.toFixed(2)), F: [...R.F], NX: [...R.NX].map((v) => +v.toFixed(3)), NZ: [...R.NZ].map((v) => +v.toFixed(3)) }); } }
    // every yard in front of a station is joined to a road, or nothing stands parked in it
    for (const st of layout.stations) { if (Math.min(data.n - 1, Math.floor(st.s / 12000)) !== k || st.size === 'halt' || st.category === 'rural_halt') continue; const Q = land.yard(st), F = Q && (Q.front || Q.apron); if (!F) continue; if (F.bare) { bare.push(st.id); continue; }
      let ok = false; for (let X = F.a; X <= F.b + 0.1 && !ok; X += 1.5) ok = T.hit(...Q.at(X, F.top(X) + 0.4)) < 1.4; for (const X of [F.a - 0.4, F.b + 0.4]) for (let e = F.foot(X); e < F.top(X) && !ok; e += 1.5) ok = T.hit(...Q.at(X, e)) < 1.4; if (!ok) { sum.alone++; spots.push(['alone', id, Math.round(st.s), 0, st.id]); } }
    land.detach(k); }
  sum.km = +sum.km.toFixed(1); bad += sum.loose + sum.stub + sum.pinch + sum.fold + sum.corner + sum.steep + sum.buried + sum.alone; console.log(id, JSON.stringify(sum), bare.length ? 'yards without cars: ' + bare.join(' ') : ''); if (dump) { const rail = []; for (let s = 0; s < P.length; s += 20) { const w = P.world(s); rail.push([+w.x.toFixed(1), +w.z.toFixed(1)]); } out[id] = { sum, spots, plan, rail }; } }
if (dump) writeFileSync(dump, JSON.stringify(out)); if (!dump) process.exitCode = 0;
