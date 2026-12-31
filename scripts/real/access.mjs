// What access.py must know of the stations of the real lines, as JSON: node scripts/real/access.mjs [line ...] > access.json
// For every station with a yard: the place (lat, lon), the points where its yard opens towards the town and the direction out of it, the
// railway, and the roads the game has round about. With --places only [{ code, lat, lon }], for fetch_india.py.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const root = new URL('../../www/', import.meta.url), lib = (f) => new URL('vendor/three/' + f, root).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
const js = (f) => import(new URL('js/' + f, root).href), { REAL } = await js('data/real/lines.js'), A = process.argv.slice(2), only = A.filter((a) => a[0] !== '-');
const yards = (r) => r.stations; // halts too: they have a small yard and need a road as well
if (A.includes('--places')) { console.log(JSON.stringify((only.length ? only : Object.keys(REAL)).flatMap((id) => yards(REAL[id]).map((s) => ({ code: id + ':' + s.id, lat: s.lat, lon: s.lon }))))); process.exit(); }
const { decodeLine } = await js('world/corridor.js'), { Path, buildLayout } = await js('world/route.js'), { housePlace } = await js('world/stationHouse.js'), { stationDepth } = await js('world/station.js'), out = {};
for (const id of only.length ? only : Object.keys(REAL)) {
  const route = REAL[id], raw = JSON.parse(readFileSync(new URL('assets/real/' + route.real + '/line.json', root))); route.line = decodeLine(route.real, raw.line); const P = new Path(route), L = buildLayout(route, P), roads = [], rail = [];
  for (let k = 0; k < raw.n; k++) { const D = JSON.parse(readFileSync(new URL(`assets/real/${route.real}/s${k}.json`, root))); for (const r of D.roads) if (r[0] < 4) roads.push([r[0], ...r.slice(1).map((v, i) => +(v + D.o[i % 2]).toFixed(1))]); }
  for (let s = 0; s < P.length; s += 20) { const w = P.world(s); rail.push([+w.x.toFixed(1), +w.z.toFixed(1)]); }
  out[id] = { rail, roads, st: L.stations.map((st) => { const h = housePlace(P, st, st.region || 'gangetic'), D = stationDepth(st, 'gangetic'), G = [], O = [], far = h.side > 0 ? st.plats[0].a - 4 : Math.max(st.plats.at(-1).b, st.rightMax || 0) + 4; /* O: the same on the other side of the tracks */ for (const u of [0, -30, 30]) { const p = P.at(st.s + u, {}), w = P.world(st.s + u, h.line + h.side * (D + 26), 0); G.push([+w.x.toFixed(1), +w.z.toFixed(1), +(-Math.sin(p.h) * h.side).toFixed(3), +(Math.cos(p.h) * h.side).toFixed(3)]); const v = P.world(st.s + u, far - h.side * (D + 26), 0); O.push([+v.x.toFixed(1), +v.z.toFixed(1), +(Math.sin(p.h) * h.side).toFixed(3), +(-Math.cos(p.h) * h.side).toFixed(3)]); } return { id: st.id, G, O }; }) };
}
console.log(JSON.stringify(out));
