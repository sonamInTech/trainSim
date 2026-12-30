// Does every overhead wire hang on something? Walks along every electric track of all lines and counts the mast positions (every 45 m) where
// neither a mast, a portal, a bridge nor a tunnel holds the wire. Run: node scripts/audit-wires.mjs [part/of] [line ...]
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
// the longest lines first, spread evenly over the parts
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const jobs = [...Object.values(ROUTES), ...Object.values(REAL), ...CORR.filter((c) => c.stations.length > 2).map((c) => synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations }))].filter((r) => r && (!args.length || args.includes(r.id) || args.includes(r.id.split(':').at(-1))));
let bad = 0, all = 0; for (const [j, route] of jobs.entries()) {
  if (j % part[1] !== part[0]) continue; const real = !!route.real, data = real ? await loadReal(route, 0) : null; if (!real) await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = real ? null : new Ground(route, P, layout, net); net.yards = new Yards(P, net); let T = null;
  if (real) { const land = new RealLand(data, route, P, layout, net); for (let k = 0; k < data.n; k++) { for (const _ of land.attach(await data.load(k))); if (k) land.detach(k - 1); } }
  else { ground.yards = net.yards; T = new TownLand({ route, path: P, layout, net, ground, yards: net.yards, lite: false, root: null }); net.noPortal = (s) => T.towns.some((f) => f.zone.flyovers.some((q) => Math.abs(s - q) < 10)); }
  const hung = (s) => (route.tunnels || []).some((t) => s > t.s0 - 2 && s < t.s1 + 2) || route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 2);
  let n = 0, free = 0, masts = 0, portals = 0; const runs = [];
  for (const t of net.graph.sections) { if (!t.line || t.kind === 'siding' || t.turnout) continue; let run = 0; const end = (k) => { if (run > 1) runs.push([run, k * 45 - run * 45, t.line, +t.d(k * 45 - 45).toFixed(1)]); run = 0; };
    for (let k = Math.ceil(Math.max(t.s0, net.lo) / 45); k * 45 <= Math.min(t.s1, net.hi); k++) { const s = k * 45; n++; const po = net.portalAt(k); if (po) { portals++; end(k); } else if (hung(s) || net.mastSide(s, t.d(s), t)) { masts++; end(k); } else { free++; run++; } } end(Math.floor(t.s1 / 45) + 1); }
  all += n; bad += free; runs.sort((a, b) => b[0] - a[0]);
  console.log(route.id.padEnd(22), String(n).padStart(6), 'supports', String(portals).padStart(5), 'on portals', String(free).padStart(5), 'missing', (100 * free / (n || 1)).toFixed(1) + '%', runs.slice(0, 4).map(([r, s, l, d]) => `${l} ${r * 45} m at ${s} (${layout.stations.reduce((b, q) => (Math.abs(q.s - s) < Math.abs(b.s - s) ? q : b)).id}, d ${d})`).join(' | '));
}
console.log(bad, 'of', all, 'mast positions hold nothing up'); if (bad > all * 0.002) process.exitCode = 1;
