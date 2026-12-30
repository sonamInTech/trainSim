// Looks for land no hill has: walls of earth, dams under roads, steps between two pieces of ground. The classic lines and the
// surroundings of every mapped station are measured on the points of the drawn ground, after the streets have shaped it.
//   node scripts/audit-land.mjs [part/of] [CODE or route id …]        WHERE=1 lists the places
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
const { TOWNS } = await import(url('js/data/real/towns.js')), { Yards } = await import(url('js/world/yardTracks.js'));
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors;
const args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1], only = args;
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const jobs = Object.values(ROUTES).filter((r) => !r.real), classic = jobs.length, seen = new Set(jobs.flatMap((r) => r.stations.map((s) => s.code || s.id))), take = (o) => { const r = synthesizeCorridorRoute(o); if (r && r.stations.some((s) => !seen.has(s.id))) { jobs.push(r); for (const s of r.stations) seen.add(s.id); } };
for (const c of CORR) if (!c.stations.every((x) => seen.has(x))) take({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations });
for (const x of Object.keys(TOWNS)) if (!seen.has(x)) take({ fromCode: x, toCode: 'NDLS' }); for (const x of Object.keys(TOWNS)) if (!seen.has(x)) take({ fromCode: 'NDLS', toCode: x });
const owner = new Map(); jobs.forEach((r, j) => r.stations.forEach((s) => { const c = s.code || s.id; if (!owner.has(c)) owner.set(c, j); }));
const units = []; jobs.forEach((r, j) => { const own = r.stations.filter((s) => owner.get(s.code || s.id) === j).map((s) => s.code || s.id); if (own.length) units.push([r, j < classic, own]); });
const MAX = 1.45, STEP = 9; let places = 0, walls = 0, dams = 0, over = 0, high = 0, streets = 0;
for (const [n, [route, whole, own]] of units.entries()) {
  if (n % part[1] !== part[0] || only.length && !only.includes(route.id) && !own.some((c) => only.includes(c))) continue; await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = new Ground(route, P, layout, net), W = { route, path: P, layout, net, ground, yards: (ground.yards = net.yards = new Yards(P, net)), lite: false, root: null }, T = new TownLand(W);
  const mine = T.towns.filter((f) => own.includes(f.st.code || f.st.id) && (!only.length || only.includes(route.id) || only.includes(f.st.code || f.st.id))); for (const f of T.towns) if (f.hills && (whole || mine.includes(f))) for (f.job = T.prepareGen(f); !f.job.next().done;);
  const look = (name, a, b, f) => { places++; const p = {}, bad = []; let prev = null, last = null;
    for (let s = Math.max(a, net.lo); s <= Math.min(b, net.hi); s += 8) { const D = ground.colsAt(s), Y = D.map((d) => ground.height(s, d)), y0 = P.at(s, p).y; const gap = route.tunnels.some((t) => Math.abs(s - t.s0) < 60 || Math.abs(s - t.s1) < 60) || (route.bridges || []).some((q) => Math.abs(s - q.s) < q.len / 2 + 40);
      // the banks of a river and the cutting before a tunnel may be steep; nothing else
      if (!gap) for (let i = 1; i < D.length; i++) { const w = D[i] - D[i - 1], h = Math.abs(Y[i] - Y[i - 1]), e = prev && prev.length === Y.length ? Math.abs(Y[i] - prev[i]) : 0; if (h > STEP && h / w > MAX || e > STEP * 1.35 && e / 8 > MAX) bad.push([Math.max(h, e), s, D[i], Y[i] - y0]); } prev = Y; last = s; }
    let dam = 0, worst = [0]; if (f) for (const R of f.list || []) for (let i = 0; i < R.n; i++) if (!(R.F[i] & 6)) { const up = R.Y[i] - R.G[i]; if (up > 8) dam++; if (up > worst[0]) { const q = T.near(R.X[i], R.Z[i]); worst = [up, Math.round(q.s), Math.round(q.d)]; } }
    let rail = 0; for (const R of f?.list || []) { streets += R.cum[R.n - 1]; for (let i = 1; i < R.n; i++) { const a = T.near(R.X[i - 1], R.Z[i - 1]), s0 = a.s, d0 = a.d, b = T.near(R.X[i], R.Z[i]); if (d0 * b.d < 0 && Math.abs(d0) < 60 && s0 > net.lo && s0 < net.hi && !route.tunnels.some((t) => s0 > t.s0 && s0 < t.s1)) rail++; } } if (rail) over++;
    if (bad.length || dam || rail) { bad.sort((x, y) => y[0] - x[0]); if (bad.length) walls++; if (dam) dams++; high = Math.max(high, bad[0]?.[0] || 0); console.log(name.padEnd(12), bad.length, 'wall cells', bad[0] ? 'worst ' + bad[0][0].toFixed(0) + ' m at ' + bad[0].slice(1, 3).map(Math.round).join(':') : '', dam ? dam + ' points of roads on dams, highest ' + worst[0].toFixed(0) + ' m at ' + worst.slice(1).join(':') : '', rail ? 'A ROAD LIES ACROSS THE RAILS' : ''); if (process.env.WHERE) for (const x of bad.slice(0, +process.env.WHERE > 1 ? +process.env.WHERE : 12)) console.log('    ', x.map((v) => v.toFixed(0)).join(' ')); } };
  if (whole && (!only.length || only.includes(route.id))) look(route.id, 0, P.length, null);
  for (const f of mine) look(f.st.code || f.st.id, f.zone.s0 - 500, f.zone.s1 + 500, f);
}
console.log(places, 'places looked at,', walls, 'with walls of earth, highest', high.toFixed(0), 'm,', dams, 'with roads on dams,', over, 'with a road across the rails,', (streets / 1000).toFixed(1), 'km of streets in the hills'); process.exit(walls || dams || over ? 1 : 0);
