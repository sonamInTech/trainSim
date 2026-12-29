// Lists every pair of neighbouring stations of the all-India network and the classic lines:  node edges.mjs > edges.json
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
globalThis.window = globalThis; globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }) };
const { INDIA_RAIL_GRAPH } = await import(url('js/data/RailwayNetworkGraph.js')), { ROUTES } = await import(url('js/world/route.js')), { TOWNS } = await import(url('js/data/real/towns.js'));
const E = new Map(), add = (a, b, km) => { const k = [a, b].sort().join('-'); if (a !== b && TOWNS[a] && TOWNS[b] && !E.has(k)) E.set(k, [...k.split('-'), km || 0]); };
for (const [a, list] of INDIA_RAIL_GRAPH.adj || INDIA_RAIL_GRAPH.adjacency) for (const e of list) add(a, e.to, e.km);
for (const r of Object.values(ROUTES)) if (!r.real) r.stations.slice(1).forEach((s, i) => add(r.stations[i].code || r.stations[i].id, s.code || s.id));
console.log(JSON.stringify([...E.values()]));
