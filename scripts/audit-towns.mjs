// Builds the surroundings of every mapped station of the classic lines and the all-India network without a browser and looks for
// roads that end nowhere, kink or pinch, tracks that hang on nothing, houses on rails or roads, and stations without surroundings.
//   node scripts/audit-towns.mjs [part/of] [CODE …]      DUMP=<folder> also writes what was built, for a drawing
import { registerHooks } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
const ctx = () => new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: ctx }) }; globalThis.window = globalThis;
const { synthesizeCorridorRoute } = await import(url('js/game/RoutePlanner.js'));
const { ROUTES, Path, buildLayout } = await import(url('js/world/route.js'));
const { RailwayNetworkManager } = await import(url('js/rail/network.js'));
const { Ground } = await import(url('js/world/terrain.js'));
const { TownLand } = await import(url('js/world/townLand.js'));
const { loadTowns } = await import(url('js/world/townMap.js'));
const { TOWNS } = await import(url('js/data/real/towns.js')), { Yards } = await import(url('js/world/yardTracks.js')), { yardFaults, wallFaults } = await import('./yard-check.mjs');
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors;
const args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1], only = args;
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
// the classic lines, then as many trunk lines as it takes to see every station once
const jobs = Object.values(ROUTES).filter((r) => !r.real), seen = new Set(jobs.flatMap((r) => r.stations.map((s) => s.code || s.id))), take = (o) => { const r = synthesizeCorridorRoute(o); if (r && r.stations.some((s) => !seen.has(s.id))) { jobs.push(r); for (const s of r.stations) seen.add(s.id); } };
for (const c of CORR) if (!c.stations.every((x) => seen.has(x))) take({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations });
for (const x of Object.keys(TOWNS)) if (!seen.has(x)) take({ fromCode: x, toCode: 'NDLS' }); for (const x of Object.keys(TOWNS)) if (!seen.has(x)) take({ fromCode: 'NDLS', toCode: x });
const done = new Set(), bad = []; let roads = 0, houses = 0, n = 0;
for (const [ji, route] of jobs.entries()) {
  if (ji % part[1] !== part[0]) continue; if ((only.length && !route.stations.some((s) => only.includes(s.code || s.id)))) continue; await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = new Ground(route, P, layout, net), W = { route, path: P, layout, net, ground, yards: (ground.yards = net.yards = new Yards(P, net)), lite: false, root: null }; let T; try { T = new TownLand(W); } catch (e) { bad.push(route.id + ' ' + e.stack.slice(0, 300)); continue; }
  for (const f of T.towns) {
    const id = f.st.code || f.st.id; if (done.has(id) || (only.length && !only.includes(id))) continue; done.add(id); n++; const t = performance.now(), slow = { max: 0 };
    try { f.job = T.prepareGen(f); for (;;) { const a = performance.now(), r = f.job.next(), e = performance.now() - a; slow.max = Math.max(slow.max, e); if (r.done) break; } } catch (e) { bad.push(id + ' ' + e.stack.slice(0, 400)); continue; }
    const L = f.list || [], H = f.cells.reduce((a, c) => a + c.list.length, 0), z = f.zone, note = [], yards = [f.pre, f.back].filter((Y) => Y && Y.front); roads += L.length; houses += H; let loose = 0, kink = 0, steep = 0, buried = 0, deep = [0, ''];
    for (const R of L) {
      for (const e of [0, R.n - 1]) { const q = T.near(R.X[e], R.Z[e]), ad = Math.abs(q.d); if (ad > 560 || z.flyovers.some((g) => Math.abs(g - q.s) < 12) || yards.some((Y) => Y.front.inside(...Y.inv(R.X[e], R.Z[e])))) continue; /* a street may end in the yard of the station */ if (!L.some((O) => { if (O === R) return false; for (let i = 0; i < O.n - 1; i++) { const ux = O.X[i + 1] - O.X[i], uz = O.Z[i + 1] - O.Z[i], u = Math.max(0, Math.min(1, ((R.X[e] - O.X[i]) * ux + (R.Z[e] - O.Z[i]) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(R.X[e] - O.X[i] - ux * u, R.Z[e] - O.Z[i] - uz * u) < 7) return true; } return false; })) loose++; }
      for (let i = 1; i < R.n - 1; i++) { const ax = R.X[i] - R.X[i - 1], az = R.Z[i] - R.Z[i - 1], bx = R.X[i + 1] - R.X[i], bz = R.Z[i + 1] - R.Z[i], a = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)); if (a > 0.9) kink++; if (Math.abs(R.Y[i + 1] - R.Y[i]) > 0.2 * Math.hypot(bx, bz) + 0.05) steep++; }
    }
    for (const R of L) for (let i = 0; i < R.n; i++) { if (R.F && R.F[i] & 1) continue; for (const u of [-0.8, 0, 0.8]) { const q = T.near(R.X[i] + R.NX[i] * R.W[i] * u, R.Z[i] + R.NZ[i] * R.W[i] * u), up = ground.height(q.s, q.d) - R.Y[i]; if (up > 0.03) { buried++; if (up > deep[0]) deep = [up, Math.round(q.s - f.st.s) + ':' + Math.round(q.d)]; break; } } } if (buried) note.push(buried + ' points of roads under the land, worst ' + deep[0].toFixed(1) + ' m at ' + deep[1]);
    if (loose) note.push(loose + ' loose ends'); if (kink) note.push(kink + ' kinks'); if (steep) note.push(steep + ' steep'); if (H < 12) note.push('few houses'); if (slow.max > 60) note.push('step ' + slow.max.toFixed(0) + ' ms');
    let on = 0; for (const c of f.cells) for (const h of c.list) { const q = T.near(h.x, h.z); if (net.nearTrack(q.s, q.d) < Math.min(h.l, h.w) / 2 + 2 || f.roads.hit(h.x, h.z) < 0) on++; } if (on) note.push(on + ' houses on rails or roads');
    const runs = T.sidings.runs.get(f.st.id) || [], wrong = yardFaults(runs, net); if (wrong.length) { note.push(wrong.length + ' faulty tracks'); bad.push(id + ' ' + wrong.slice(0, 4).join(', ')); }
    const [panels, hit] = wallFaults(route, P, layout, net, net.yards, { townLand: T, ground }, z.s0, z.s1); if (hit.length) { note.push(hit.length + ' walls on tracks'); bad.push(id + ' ' + hit.slice(0, 3).join(', ')); }
    let near = 0; for (const c of f.cells) for (const h of c.list) if (net.yards.near(h.x, h.z, Math.min(h.l, h.w) / 2 + 1.7) < Infinity) near++; if (near) note.push(near + ' houses on sidings');
    console.log(id.padEnd(5), String(L.length).padStart(4), 'roads', String(H).padStart(5), 'of', String(f.D.h.length / 5).padStart(5), 'houses', String(f.cells.reduce((a, c) => a + c.trees.length, 0)).padStart(5), 'trees', z.flyovers.length + '/' + f.D.over.length, 'flyovers', f.water.length, 'water', runs.length, 'tracks beside', panels, 'wall panels', Math.round(z.s1 - z.s0) + ' m', f.hills ? 'hills' : '', Math.round(performance.now() - t) + ' ms', note.length ? '  << ' + note.join(', ') : '');
    if (process.env.DUMP) fs.writeFileSync(path.join(process.env.DUMP, id + '.json'), JSON.stringify({ id, z: [z.s0, z.s1, z.flyovers], st: [f.st.s0, f.st.s1, f.st.side ? 1 : 0, f.st.nLines], roads: L.map((R) => [R.k, ...[...R.X].flatMap((x, i) => { const q = T.near(x, R.Z[i]); return [+q.s.toFixed(1), +q.d.toFixed(1), +R.W[i].toFixed(1)]; })]), h: f.cells.flatMap((c) => c.list.map((h) => { const q = T.near(h.x, h.z); return [+q.s.toFixed(1), +q.d.toFixed(1), h.l, h.w, +(h.a - P.at(q.s, {}).h).toFixed(3)]; })), w: f.water.map((w) => w.L[0]), y: runs.map((r) => r.P.flatMap((p) => [+p[0].toFixed(1), +p[1].toFixed(1)])), p: [f.pre, f.back].filter(Boolean).map((Y) => { const q = (L, X, e) => { const o = T.near(...L.at(X, e)); return [+o.s.toFixed(1), +o.d.toFixed(1)]; }, box = (L, a, b, c, d) => [q(L, a, c), q(L, b, c), q(L, b, d), q(L, a, d)], lot = (L) => [...L.lo.map((v, i) => q(L, L.a + L.step * i, v)), ...L.hi.map((v, i) => q(L, L.a + L.step * i, v)).reverse()]; return { type: Y.type || '-', paving: Y.paving, house: box(Y, -Y.half, Y.half, 0, Y.D), front: Y.front ? lot(Y.front) : null, gates: Y.front ? Y.front.gates.map((X) => q(Y, X, Y.front.top(X))) : [], annex: Y.annex.map((a) => [a.kind, box(Y, a.X - a.w / 2, a.X + a.w / 2, a.e - a.d / 2, a.e + a.d / 2)]), lots: Y.lots.map((L) => [L.kind, lot(L)]), marks: Y.marks.map((m) => { const o = T.near(m.x, m.z); return [m.kind, o.s, o.d]; }), engine: !!Y.engine }; }), t: f.cells.flatMap((c) => c.trees.map((p) => { const q = T.near(p[0], p[2]); return [Math.round(q.s), Math.round(q.d)]; })) }));
  }
}
if (!only.length) for (const c of Object.keys(TOWNS)) if (!seen.has(c)) bad.push(c + ' not reached');
console.log(n, 'stations,', roads, 'roads,', houses, 'houses'); if (bad.length) { console.log('PROBLEMS\n' + bad.join('\n')); process.exitCode = 1; }
