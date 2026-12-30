// Looks for roads in the air or under the grass: every highway beside a line and every road over a gate, on all classic lines and the
// main lines of the All-India network, measured against the ground as it is drawn (straight between the columns of the strip).
//   node scripts/audit-highways.mjs [part/of] [route id …]
import { registerHooks } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
const ctx = () => new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
globalThis.document = { createElement: () => ({ width: 512, height: 512, addEventListener() {}, getContext: ctx }) }; globalThis.window = globalThis;
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(fs.readFileSync(path.join(www, String(u)))) : netFetch(u, o));
const js = (f) => import(url('js/' + f)), { synthesizeCorridorRoute } = await js('game/RoutePlanner.js'), { ROUTES, Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Ground } = await js('world/terrain.js'), { TownLand } = await js('world/townLand.js'), { loadTowns } = await js('world/townMap.js'), { REAL } = await js('data/real/lines.js'), { Yards } = await js('world/yardTracks.js'), { RealLand, loadReal } = await js('world/real.js');
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors, args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1];
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const { crossBend, roadDAt } = await js('world/roadShape.js'), { highwayRows, crossingRows } = await js('world/features.js');
const jobs = [...Object.values(ROUTES), ...CORR.filter((c) => c.stations.length > 2).map((c) => synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations }))].filter((r) => r && (!args.length || args.includes(r.id)));
let roads = 0, bad = 0, top = 0;
for (const [j, route] of jobs.entries()) {
  if (j % part[1] !== part[0]) continue; await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = new Ground(route, P, layout, net); ground.yards = net.yards = new Yards(P, net);
  const land = (s, d) => { const D = ground.colsAt(s); let k = 0; while (D[k + 1] < d) k++; const a = ground.height(s, D[k]); return a + (ground.height(s, D[k + 1]) - a) * (d - D[k]) / (D[k + 1] - D[k]); };
  const look = (name, rows, at) => { roads++; let up = [0], low = [0]; for (const r of rows) { const [s, d] = at(r); if (Math.abs(d) > 615 || Math.abs(d) < 24 || r.deck) continue; const e = r.y - land(s, d); if (!Number.isFinite(e)) { up = [1e9, s, d]; break; } if (e > up[0]) up = [e, s, d]; if (e < low[0]) low = [e, s, d]; }
    top = Math.max(top, up[0]); if (up[0] > 5 || low[0] < -2) { bad++; console.log(route.id, name, up[0] > 5 ? 'IN THE AIR by ' + up.map((v) => v.toFixed(1)).join(' ') : 'UNDER THE LAND by ' + low.map((v) => v.toFixed(1)).join(' ')); } };
  for (const [a, b, d] of route.roads || []) look(`road ${a}-${b}`, highwayRows(P, ground, a, b, d), (r) => [r.s, roadDAt(a, b, d, r.s)]);
  for (const c of route.crossings || []) look('gate ' + c, crossingRows(P, ground, c), (r) => [c + crossBend(r.s), r.s]);
}
console.log(roads, 'roads,', bad, 'in the air or under the land, highest', top.toFixed(1), 'm over it'); process.exit(bad ? 1 : 0);
