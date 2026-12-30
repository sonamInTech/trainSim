// Checks every level crossing and every road under a bridge, real lines and classic ones. Run: node scripts/audit-gates.mjs [line ...]
// The road has to be straight and nearly square to the track as far as the barriers, no mast or signal may stand on it, the barrier has to
// lie across the whole road, and the guard house keeps 6 m from every track and stays off the road.
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import path from 'node:path';
const www = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'www'), js = (f) => import(pathToFileURL(path.join(www, 'js', f)).href), lib = (f) => pathToFileURL(path.join(www, 'vendor/three', f)).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(readFileSync(path.join(www, String(u)))) : netFetch(u, o));
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
globalThis.document ||= { createElement: () => ({ width: 0, height: 0, addEventListener() {}, getContext: () => new Proxy({ getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (t, k) => t[k] || (() => {}), set: () => true }) }) };
const { REAL } = await js('data/real/lines.js'), { loadReal, RealLand } = await js('world/real.js'), { ROUTES, Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Yards } = await js('world/yardTracks.js'), { THREE } = await js('lib/util.js');
const { levelCrossing, gatePlan, gateHas, BOOM, HOUSE } = await js('world/gates.js'), { Ground } = await js('world/terrain.js'), { SPAN } = await js('world/track.js');
let faults = 0; const say = (...a) => { faults++; console.log('  FAULT', ...a); }, box = new THREE.Box3(), v = new THREE.Vector3();
// one crossing, built as in the game: W as gates.js asks for it
function check(id, W, lc, sum) {
  const P = gatePlan(W, lc), api = levelCrossing(W, lc), h = W.path.at(lc.s, {}).h, o = W.path.world(lc.s, 0, 0), name = `${id} ${lc.s}`; sum.gates++; const local = (q) => [(q.x - o.x) * Math.cos(h) + (q.z - o.z) * Math.sin(h), (q.z - o.z) * Math.cos(h) - (q.x - o.x) * Math.sin(h)];
  const slant = Math.atan(Math.abs(P.cot)) * 57.3; if (slant > 12) { sum.slant++; if (slant > 40) say(name, 'slant', slant.toFixed(0)); }
  if (!P.house) sum.noHouse++; else { let m = 1e9, road = 1e9; for (const u of [-2, 0, 2]) for (const w of [-1.8, 0, 2.7]) { const x = P.house.x + u, z = P.house.z - P.house.e * w; m = Math.min(m, W.net.nearTrack(lc.s + x, z), W.yards ? W.yards.at(lc.s + x, z, 12) : 1e9); const q = P.world(x, z); road = Math.min(road, W.land ? W.land.roads.hit(q.x, q.z) : Math.abs(x - P.at(z)) - P.w); } sum.near = Math.min(sum.near, +m.toFixed(1)); if (m < HOUSE - 0.1) say(name, 'guard house', m.toFixed(1), 'm from a track'); if (road < 1) say(name, 'guard house on the road', road.toFixed(1)); }
  // the barriers, closed: across the whole road, clear of every track. The road under them: straight, where the plan thinks it is
  api.update(99, lc.s, lc.s); api.update(99, lc.s, lc.s); api.group.updateMatrixWorld(true);
  const arms = api.group.children.filter((c) => c.isGroup); if (arms.length !== 2) say(name, 'barriers', arms.length);
  arms.forEach((arm, i) => { const e = i ? 1 : -1, z = e > 0 ? P.hi + BOOM : P.lo - BOOM; let a = 1e9, b = -1e9, off = 0, low = 1e9; arm.traverse((m) => { if (!m.isMesh) return; const pos = m.geometry.attributes.position; for (let k = 0; k < pos.count; k++) { const [x, d] = local(v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld)); a = Math.min(a, x); b = Math.max(b, x); off = Math.max(off, Math.abs(d - z)); low = Math.min(low, W.net.nearTrack(lc.s + x, d)); } });
    if (off > 0.4) say(name, 'barrier slants', off.toFixed(2)); if (low < 3.4) say(name, 'barrier', low.toFixed(1), 'm from a track'); if (a > P.at(z) - P.w - 0.3 || b < P.at(z) + P.w + 0.3) say(name, 'barrier does not span the road', a.toFixed(1), b.toFixed(1), 'road', (P.at(z) - P.w).toFixed(1), (P.at(z) + P.w).toFixed(1)); });
  if (W.land) for (let z = P.lo - BOOM - 1; z <= P.hi + BOOM + 1; z += 1) { const q = P.world(P.at(z), z), e = W.land.roads.hit(q.x, q.z), half = P.w * Math.abs(Math.cos(Math.atan(P.cot))); if (e > -half + 0.7) { say(name, 'road not where the gate is:', (e + half).toFixed(1), 'm at', z.toFixed(0)); break; } }
  const m = Math.round(lc.s / SPAN) * SPAN, posts = W.net.graph.at(m).filter((t) => t.line && m >= t.s0 && m <= t.s1).map((t) => [m, t.d(m) + W.net.mastSide(m, t.d(m), t) * 3.4, 'mast']);
  for (const [s, d, what] of [...posts, ...W.net.signals.map((g) => [g.s, g.vd ?? 0, 'signal'])]) if (Math.abs(s - lc.s) < 20 && Math.abs(s - lc.s - P.at(d)) < P.w + 0.35) say(name, what, 'on the road', (s - lc.s).toFixed(1), d.toFixed(1));
}
const args = process.argv.slice(2);
for (const [id, R] of [...Object.entries(REAL), ...Object.entries(ROUTES)].filter(([id]) => !args.length || args.includes(id))) {
  const real = !!R.real, data = real ? await loadReal(R, 0) : null, P = new Path(R), layout = buildLayout(R, P), net = new RailwayNetworkManager(R, P, layout), sum = { gates: 0, slant: 0, noHouse: 0, near: 99, under: 0, crooked: 0 }, yards = net.yards = new Yards(P, net);
  if (!real) { const W = { path: P, net, yards, layout, ground: new Ground(R, P, layout, net), land: null }; for (const lc of layout.crossings) check(id, W, lc, sum); console.log(id, JSON.stringify(sum)); continue; }
  const near = [...layout.crossings.map((c) => c.s), ...(R.bridges || []).filter((b) => b.road).map((b) => b.s)], land = new RealLand(data, R, P, layout, net);
  for (let k = 0; k < data.n; k++) {
    const D = await data.load(k); for (const _ of land.attach(D)); for (const [e, s] of [[-1, k * 12000], [1, k * 12000 + 12000]]) if (k + e >= 0 && k + e < data.n && near.some((c) => Math.abs(c - s) < 150)) for (const _ of land.attach(await data.load(k + e))); /* a road may run on in the next file */ const W = { path: P, net, yards, layout, land, ground: { height: (s, d) => { const q = P.world(s, d, 0); return land.surface(q.x, q.z); } } };
    for (const lc of layout.crossings) if (lc.s >= k * 12000 && lc.s < (k + 1) * 12000) check(id, W, lc, sum);
    // a road under a bridge: how much it turns within 8 m of the track
    for (const c of D.cross) if (c[2] === 1) { const x = c[3] + D.o[0], z = c[4] + D.o[1]; for (const S of land.secs.values()) for (const Q of S.roads) { if (Q.k !== c[1]) continue; let b = -1, m = 9; for (let i = 0; i < Q.n; i++) { const e = (Q.X[i] - x) ** 2 + (Q.Z[i] - z) ** 2; if (e < m) { m = e; b = i; } } if (b < 0) continue; let i = b, j = b; while (i > 0 && Q.cum[b] - Q.cum[i] < 8) i--; while (j < Q.n - 1 && Q.cum[j] - Q.cum[b] < 8) j++; const w = Math.hypot(Q.X[j] - Q.X[i], Q.Z[j] - Q.Z[i]), len = Q.cum[j] - Q.cum[i]; sum.under++; if (len - w > 0.25) { sum.crooked++; console.log('  crooked under a bridge', id, c[0], (len - w).toFixed(2)); } } }
    if (k) land.detach(k - 1); }
  console.log(id, JSON.stringify(sum));
}
if (faults) process.exitCode = 1; console.log(faults ? faults + ' faults' : 'all gates in order');
