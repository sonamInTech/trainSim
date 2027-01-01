// Measures every railway bridge of the game, real lines, classic lines and the main lines of the All-India network:
//   does the ground (or a road) reach up into the steel or concrete, does a pier or an end wall stand on a road.
//   node scripts/audit-bridges.mjs [part/of] [route id …]      ALL=1 lists every bridge, not only the faulty ones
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
const js = (f) => import(url('js/' + f)), { synthesizeCorridorRoute } = await js('game/RoutePlanner.js'), { ROUTES, Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Ground } = await js('world/terrain.js'), { dominantRegionAt } = await js('world/route.js'), { loadTowns } = await js('world/townMap.js'), { REAL } = await js('data/real/lines.js'), { Yards } = await js('world/yardTracks.js'), { RealLand, loadReal } = await js('world/real.js'), { dressBridges } = await js('world/bridgeLayout.js'), { bridgePlan } = await js('world/railBridge.js');
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors, args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1];
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const jobs = [...Object.values(REAL), ...Object.values(ROUTES), ...CORR.filter((c) => c.stations.length > 2).map((c) => synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations }))].filter((r) => r && (!args.length || args.includes(r.id)));
let total = 0, bad = 0;
function check(route, P, net, ground, br, k, roads) {
  if (!br.kind) return; total++; const plan = bridgePlan(P, ground, br, { net, roads }), F = [], H = {};
  for (const q of plan.spans) { let top = -99, at = 0, room = 99, ra = 0; for (let s = q.s0 + 2.5; s < q.s1 - 2.4; s += 2) for (let d = plan.W0; d <= plan.W1 + 0.01; d += 2) { const y = ground.height(s, d) - P.at(s, H).y; if (roads) { const w = P.world(s, d, 0); if (roads.hit(w.x, w.z, false) < 0) { if (-y - q.deep < room) { room = -y - q.deep; ra = s; } continue; } } if (y > top) { top = y; at = s; } }
    if (top > -q.deep) F.push(`ground ${(top + q.deep).toFixed(1)} m into the ${q.kind} at ${at.toFixed(0)}`); if (room < 3.4) F.push(`only ${room.toFixed(1)} m over the road under the ${q.kind} at ${ra.toFixed(0)}`); }
  if (roads) for (const s of plan.piers) for (let d = plan.W0; d <= plan.W1 + 0.01; d += 1.5) { const w = P.world(s, d, 0); if (roads.hit(w.x, w.z, false) < 0.3) { F.push('pier on a road at ' + s.toFixed(0)); break; } }
  if (roads) for (const [e, o] of [[plan.a, -0.7], [plan.z, 0.7]]) for (let d = plan.W0; d <= plan.W1 + 0.01; d += 1.5) { const w = P.world(e + o, d, 0); if (roads.hit(w.x, w.z, false) < 0) { F.push('end wall on a road at ' + e.toFixed(0)); break; } }
  if (F.length) bad++; if (F.length || process.env.ALL) console.log(route.id, k, br.name || '', br.kind, `s ${br.s} len ${br.len} depth ${br.depth} spans ${plan.spans.length}`, F.join('; ') || 'ok');
}
for (const [j, route] of jobs.entries()) {
  if (j % part[1] !== part[0]) continue; const real = !!route.real, data = real ? await loadReal(route, 0) : await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), yards = net.yards = new Yards(P, net); dressBridges(route, (s) => (route.biomes?.length ? dominantRegionAt(route, s) : route.region));
  if (!real) { const ground = new Ground(route, P, layout, net); ground.yards = yards; route.bridges.forEach((br, k) => { if ((br.type !== 'canal' || br.own) && !br.fall) ground.fall(br); check(route, P, net, ground, br, k, null); }); continue; }
  const land = new RealLand(data, route, P, layout, net), g = { height: (s, d) => { const q = P.world(s, d, 0); return land.surface(q.x, q.z); } };
  for (let k = 0; k < data.n; k++) { if (!route.bridges.some((b) => b.s + b.len / 2 + 200 > k * 12000 && (b.s - b.len / 2 - 200 < (k + 1) * 12000 || k === data.n - 1))) continue;
    for (const i of [k, k + 1]) if (i < data.n && !land.secs.has(i)) for (const _ of land.attach(await data.load(i))); route.bridges.forEach((br, n) => { if (br.s >= k * 12000 && (br.s < (k + 1) * 12000 || k === data.n - 1)) check(route, P, net, g, br, n, land.roads); }); if (k) land.detach(k - 1); }
}
console.log(total, 'bridges,', bad, 'with a fault'); process.exit(bad ? 1 : 0);
