// The land of a real line round one station, built in node as the game builds it: await landAt('r_konkan', 'NIV')  → { land, st, yard, lines }
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import path from 'node:path';
const www = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'www'), js = (f) => import(pathToFileURL(path.join(www, 'js', f)).href), lib = (f) => pathToFileURL(path.join(www, 'vendor/three', f)).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
const netFetch = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(readFileSync(path.join(www, String(u)))) : netFetch(u, o));
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
globalThis.window = globalThis; globalThis.document ||= { createElement: () => ({ width: 512, height: 512, getContext: () => new Proxy({ getImageData: (x, y, w = 512, h = 512) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) }, { get: (t, k) => t[k] || (() => {}), set: () => true }) }) };
const { Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Yards } = await js('world/yardTracks.js'), { loadReal, RealLand } = await js('world/real.js');
export const { REAL } = await js('data/real/lines.js');
export async function landAt(line, id) {
  const route = REAL[line], data = await loadReal(route, route.stations.find((s) => s.id === id).s), P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout); net.yards = new Yards(P, net); const land = new RealLand(data, route, P, layout, net), st = layout.stations.find((s) => s.id === id), k = Math.min(data.n - 1, Math.floor(st.s / 12000));
  for (const j of [k - 1, k + 1, k]) if (j >= 0 && j < data.n && !land.secs.has(j)) { const D = await data.load(j); for (const _ of land.attach(D)); } for (const _ of land.layYards()); return { land, st, yard: land.yard(st), lines: land.lines(st, 1500, 3) };
}
