// Measures the ground under every platform of the game, real lines, classic lines and the main lines of the All-India network:
//   does a platform hang in the air (its walls reach down to `foot` metres under the rails), does it stand over the opening of a bridge.
//   node scripts/audit-platforms.mjs [part/of] [route id …]      ALL=1 lists every station, not only the faulty ones
import { registerHooks } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
const ctx = () => new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 512, height: 512, addEventListener() {}, getContext: ctx }) }; globalThis.window = globalThis;
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(fs.readFileSync(path.join(www, String(u)))) : netFetch(u, o));
const js = (f) => import(url('js/' + f)), { synthesizeCorridorRoute } = await js('game/RoutePlanner.js'), { ROUTES, Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Ground } = await js('world/terrain.js'), { dominantRegionAt } = await js('world/route.js'), { loadTowns } = await js('world/townMap.js'), { REAL } = await js('data/real/lines.js'), { Yards } = await js('world/yardTracks.js'), { RealLand, loadReal } = await js('world/real.js'), { dressBridges } = await js('world/bridgeLayout.js');
const { TownLand } = await js('world/townLand.js'), { TOWNS } = await js('data/real/towns.js'), CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors, args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1];
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
// the real lines, the classic ones, then as many trunk lines as it takes to see every station of the network once
const lines = [...Object.values(REAL), ...Object.values(ROUTES).filter((r) => !r.real)], known = new Set(lines.filter((r) => !r.real).flatMap((r) => r.stations.map((s) => s.code || s.id))), take = (o) => { const r = synthesizeCorridorRoute(o); if (r && r.stations.some((s) => !known.has(s.id))) { lines.push(r); for (const s of r.stations) known.add(s.id); } };
for (const c of CORR) if (!c.stations.every((x) => known.has(x))) take({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations });
for (const x of Object.keys(TOWNS)) if (!known.has(x)) take({ fromCode: x, toCode: 'NDLS' }); for (const x of Object.keys(TOWNS)) if (!known.has(x)) take({ fromCode: 'NDLS', toCode: x });
const jobs = lines.filter((r) => !args.length || args.includes(r.id));
let total = 0, bad = 0; const seen = new Set();
function check(route, P, st, height) {
  const id = st.code || st.id; if (!route.real && seen.has(id)) return; if (!route.real) seen.add(id); total++; const F = [], H = {}, lo = st.plats[0].a, hi = st.plats.at(-1).b;
  for (const b of route.bridges) { const a = b.s - b.len / 2, z = b.s + b.len / 2, o = Math.min(st.s1, z) - Math.max(st.s0, a); if (o > 0.5 && !b.plats) F.push(`over the ${b.road ? 'road ' : ''}bridge ${b.kind || b.type} ${b.name || ''} ${a.toFixed(0)}–${z.toFixed(0)}: ${o.toFixed(0)} of ${(z - a).toFixed(0)} m`); }
  let low = 0, at = null, n = 0, m = 0; for (const p of st.plats) for (let s = st.s0; s <= st.s1 + 0.01; s += (st.s1 - st.s0) / Math.round((st.s1 - st.s0) / 2)) for (const [d, open] of [[p.a, p.lo === null], [(p.a + p.b) / 2, s < st.s0 + 1 || s > st.s1 - 1], [p.b, p.hi === null]]) if (open && !route.bridges.some((b) => b.plats && Math.abs(s - b.s) < b.len / 2 + 36)) { n++; const y = height(s, d) - P.at(s, H).y + 1.25; if (y < 0) { m++; if (y < low) { low = y; at = [s, d]; } } }
  if (low < -0.03) F.push(`in the air: ${(-low).toFixed(2)} m at ${at[0].toFixed(0)} (${(at[0] - st.s).toFixed(0)}), ${at[1].toFixed(0)} · ${Math.round(m / n * 100)}% of the open edges`);
  if (F.length) bad++; if (F.length || process.env.ALL) console.log(route.id, id, st.name, `s ${st.s0.toFixed(0)}–${st.s1.toFixed(0)}`, F.join('; ') || 'ok');
}
for (const [j, route] of jobs.entries()) {
  if (j % part[1] !== part[0]) continue; const real = !!route.real, data = real ? await loadReal(route, 0) : await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), yards = net.yards = new Yards(P, net); dressBridges(route, (s) => (route.biomes?.length ? dominantRegionAt(route, s) : route.region));
  if (!real) { const ground = new Ground(route, P, layout, net); ground.yards = yards; let T = null; try { T = new TownLand({ route, path: P, layout, net, ground, yards, lite: false, root: null }); } catch (e) { console.log(route.id, e.message); } for (const st of layout.stations) check(route, P, st, (s, d) => (T ? T.level(s, d) : ground.height(s, d))); continue; }
  const land = new RealLand(data, route, P, layout, net);
  for (let k = 0; k < data.n; k++) { for (const i of [k, k + 1]) if (i < data.n && !land.secs.has(i)) for (const _ of land.attach(await data.load(i))); for (const st of layout.stations) if (st.s >= k * 12000 && (st.s < (k + 1) * 12000 || k === data.n - 1)) check(route, P, st, (s, d) => { const q = P.world(s, d, 0); return land.surface(q.x, q.z); }); if (k) land.detach(k - 1); }
}
console.log(total, 'stations,', bad, 'with a fault'); process.exit(bad ? 1 : 0);
