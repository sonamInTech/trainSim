// Looks at the water of every bridge of the invented lines (classic and All-India network): does land lie over it, does it stand over its
// banks, does it run on over the sea?
//   node scripts/audit-streams.mjs [part/of] [route id …]      WHERE=1 lists the places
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
const { crossing, streamLevel } = await js('world/waterways.js'), { dressBridges } = await js('world/bridgeLayout.js'), { coastalShoreDist } = await js('world/terrain.js'), { dominantRegionAt } = await js('world/route.js');
const LONG = ['MAO-BBS', 'GOY-TVC', 'SSPN-GLPT', 'MYS-GIMB', 'LTT-HYB', 'SMVB-LJN']; // long journeys along the coasts and through the south
const jobs = [...Object.values(ROUTES), ...CORR.filter((c) => c.stations.length > 2).map((c) => synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations })), ...LONG.map((q) => { const [fromCode, toCode] = q.split('-'), r = synthesizeCorridorRoute({ fromCode, toCode }); r.id = q; return r; })].filter((r) => r && (!args.length || args.includes(r.id)));
let waters = 0, bad = 0, seas = 0;
for (const [j, route] of jobs.entries()) {
  if (j % part[1] !== part[0]) continue; await loadTowns(route, reader);
  const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = new Ground(route, P, layout, net); ground.yards = net.yards = new Yards(P, net);
  dressBridges(route, (s) => (route.biomes?.length ? dominantRegionAt(route, s) : route.region));
  const land = (s, d) => { const D = ground.colsAt(s); let k = 0; while (D[k + 1] < d) k++; const a = ground.height(s, D[k]); return a + (ground.height(s, D[k + 1]) - a) * (d - D[k]) / (D[k + 1] - D[k]); };
  for (const br of route.bridges || []) {
    waters++; if ((br.type !== 'canal' || br.own) && !br.fall) ground.fall(br); const cover = [], open = [], sea = [];
    for (let d = -610; d <= 610; d += 10) {
      const { center: c, width: w } = crossing(br, d), y = streamLevel(br, d, P), sd = coastalShoreDist(route, route.region, c, d, layout.stations); if (y === null) continue;
      if (sd > 22) { sea.push(d); continue; } if (sd > -6) continue;
      if (land(c, d) > y - 0.15) cover.push(d); for (const e of [-1, 1]) if (coastalShoreDist(route, route.region, c + e * (w + 7.5), d, layout.stations) < -45 && land(c + e * (w + 7.5), d) < y + 0.02) open.push(d);
    }
    const r = (L) => (L.length ? `${L.length} from ${Math.min(...L)} to ${Math.max(...L)}` : '-'); if (sea.length) seas++;
    if (cover.length || open.length > 2 || sea.length) { bad++; if (process.env.WHERE) console.log(route.id, br.s, br.type, br.len, br.depth, '| under the land', r(cover), '| no bank', r(open), '| over the sea', r(sea)); }
  }
}
console.log(waters, 'waters,', bad, 'with a fault,', seas, 'run on over the sea'); process.exit(bad ? 1 : 0);
