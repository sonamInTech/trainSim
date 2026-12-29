// What the road builder must know of the game's railway, as JSON: node scripts/real/frame.mjs <line> > frame.json
// rail: x, z every 10 m as the game lays it; edge: outermost tracks there; stations with the ground the railway keeps for itself.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const root = new URL('../../www/', import.meta.url), lib = (f) => new URL('vendor/three/' + f, root).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
const js = (f) => import(new URL('js/' + f, root).href), { REAL } = await js('data/real/lines.js'), { decodeLine } = await js('world/corridor.js'), { Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { stationLand } = await js('world/station.js');
const route = REAL[process.argv[2]], raw = JSON.parse(readFileSync(new URL('assets/real/' + route.real + '/line.json', root))); route.line = decodeLine(route.real, raw.line);
const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), rail = [], edge = [];
for (let s = 0; s < P.length; s += 10) { const w = P.world(s); let a = 0, b = 0; for (const q of net.graph.at(s)) if (s >= q.s0 && s <= q.s1) { a = Math.min(a, q.d(s)); b = Math.max(b, q.d(s)); } rail.push([+w.x.toFixed(2), +w.z.toFixed(2)]); edge.push([+a.toFixed(1), +b.toFixed(1)]); }
console.log(JSON.stringify({ rail, edge, n: raw.n, crossings: L.crossings.map((c) => c.s), bridges: route.bridges.map((b) => [b.s, b.len, b.type || '']), tunnels: route.tunnels.map((t) => [t.s0, t.s1]), stations: L.stations.map((st) => ({ id: st.id, s: st.s, s0: st.s0, s1: st.s1, size: st.size, land: stationLand(st) })) }));
