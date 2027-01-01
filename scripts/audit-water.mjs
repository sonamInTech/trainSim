// Real lines: wherever a canal, a stream or a river of the map crosses the track, a railway bridge must stand over it, and over the middle of it.
// Water under the track is asked every metre (RealLand.drowned). Ponds that only touch the bank are listed in BESIDE: no bridge belongs there.
//   node scripts/audit-water.mjs [line …]      ALL=1 lists every water, not only the faulty ones
// What it finds is mended in scripts/real/spans.py, after a look at the satellite picture.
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
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors, args = process.argv.slice(2);
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const jobs = Object.values(REAL).filter((r) => !args.length || args.includes(r.id) || args.includes(r.real));
const BESIDE = { r_mithila: [[36630, 36790]], r_tirhut: [[102920, 102985], [107660, 107955]] }; // ponds at Darbhanga and Hajipur
const DRY = {}; // ponds that lie across from each other, no canal
let waters = 0, bad = 0;
for (const route of jobs) {
  const data = await loadReal(route, 0), P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout); net.yards = new Yards(P, net);
  const land = new RealLand(data, route, P, layout, net), mid = route.double ? 2.65 : 0, runs = [], near = [[], []]; let cur = null;
  for (let k = 0; k < data.n; k++) { for (const i of [k, k + 1]) if (i < data.n && !land.secs.has(i)) for (const _ of land.attach(await data.load(i)));
    for (let s = k * 12000; s < (k === data.n - 1 ? P.length - 5 : (k + 1) * 12000); s++) { const w = P.world(s, mid, 0); if (land.drowned(w.x, w.z)) { if (!cur || s - cur.b > 4) runs.push(cur = { a: s, b: s, y: land.waterTop - P.at(s, {}).y }); cur.b = s; }
      for (const e of [0, 1]) { const q = P.world(s, mid + (e ? 13 : -13), 0); if (land.drowned(q.x, q.z)) { const o = near[e].at(-1); if (o && s - o.b < 5) o.b = s; else near[e].push({ a: s, b: s }); } } }
    if (k) land.detach(k - 1); }
  // spans that stand end to end are one bridge
  const B = []; for (const b of [...route.bridges].sort((a, b) => a.s - b.s)) { const a = b.s - b.len / 2, z = b.s + b.len / 2; if (B.length && a - B.at(-1)[1] < 2) B.at(-1)[1] = Math.max(z, B.at(-1)[1]); else B.push([a, z]); }
  for (const r of runs) { const w = r.b - r.a, m = (r.a + r.b) / 2; if (w < 3 || (route.tunnels || []).some((t) => m > t.s0 - 5 && m < t.s1 + 5) || (BESIDE[route.id] || []).some(([a, z]) => m > a && m < z)) continue; waters++;
    let best = null, ov = -1e9; for (const b of B) { const o = Math.min(b[1], r.b) - Math.max(b[0], r.a); if (o > ov) { ov = o; best = b; } }
    const F = ov <= 0 ? 'NO BRIDGE, the next one ' + Math.round(-ov) + ' m away' : ov < 0.6 * Math.min(w, best[1] - best[0]) ? `BESIDE THE WATER: the bridge stands from ${best[0]} to ${best[1]}` : ''; if (F) bad++;
    if (F || process.env.ALL) console.log(route.id, `water from ${r.a} to ${r.b}, ${(-r.y).toFixed(1)} m below the rails`, F || 'ok'); }
  // a canal that stops on both sides of the bank: the map leaves it out where it runs through a culvert
  for (const l of near[0]) for (const r of near[1]) { const a = Math.min(l.a, r.a), b = Math.max(l.b, r.b); if (Math.max(l.a, r.a) - Math.min(l.b, r.b) > 14 || Math.max(l.b - l.a, r.b - r.a) > 60) continue;
    if (B.some((v) => v[1] > a && v[0] < b) || (DRY[route.id] || []).some((v) => v > a - 9 && v < b + 9) || (route.tunnels || []).some((t) => b > t.s0 - 5 && a < t.s1 + 5)) continue; bad++; console.log(route.id, `water on both sides from ${a} to ${b}`, 'ENDS AT THE BANK'); }
}
console.log(waters, 'waters under the track,', bad, 'without a right bridge'); process.exit(bad ? 1 : 0);
