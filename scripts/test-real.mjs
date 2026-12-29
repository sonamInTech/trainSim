// The nine lines from map data: node scripts/test-real.mjs. Layout of tracks and signals at every station, busy traffic without
// overlaps, every station built, map files complete, platforms and footbridges where the map has them, no loose track in any yard.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
const root = new URL('../www/', import.meta.url), lib = (f) => new URL('vendor/three/' + f, root).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
const any = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' ? 20 : k === 'data' ? new Uint8ClampedArray(4 * 512 * 512) : any(), set: () => true, apply: any });
globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: any }) }; globalThis.window = globalThis;
const js = (f) => import(new URL('js/' + f, root).href), { REAL } = await js('data/real/lines.js'), { decodeLine } = await js('world/corridor.js'), { Path, buildLayout } = await js('world/route.js');
const { RailwayNetworkManager } = await js('rail/network.js'), { TrainTrafficManager } = await js('rail/traffic.js'), { buildStation, stationBridges } = await js('world/station.js'), { layRealYards, yardFaults, wallFaults } = await import('./yard-check.mjs');
const { THREE } = await js('lib/util.js');
const read = (f) => JSON.parse(readFileSync(new URL('assets/real/' + f + '.json', root)));
const only = process.argv.slice(2); let stations = 0, yard = 0, sections = 0, walls = 0;
for (const [id, route] of Object.entries(REAL)) {
  if (only.length && !only.includes(id)) continue;
  const raw = read(route.real + '/line'); for (let k = 0; k < raw.n; k++) { const D = read(route.real + '/s' + k); assert.ok(D.net && D.roads && D.sat, id + ' section ' + k); sections++; }
  route.line = decodeLine(route.real, raw.line); const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), rails = layRealYards(route, P, L, net, read(route.real + '/yards'));
  for (let s = 40; s < P.length - 40; s += 20) { const a = P.at(s - 20, {}), b = P.at(s + 20, {}), t = Math.abs(Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h))); assert.ok(t < 40 / 150, `${id}: curve of ${Math.round(40 / t)} m at ${s}`); }
  for (const st of L.stations) {
    assert.ok(st.s0 > 0 && st.s1 < P.length, st.id); assert.ok(st.nLines >= 2, st.id); const [i] = [st.index]; if (i) assert.ok(L.stations[i - 1].s1 < st.s0 - 200, 'stations overlap at ' + st.id);
    const near = L.crossings.find((c) => c.s > st.s0 - 60 && c.s < st.s1 + 60); assert.ok(!near, `gate inside ${st.id}`);
    const g = buildStation(P, st, route.region, i + 1, {}); assert.ok((g.group || g).children.length > 5, st.id); stationBridges(st, route.region); stations++; const runs = rails.runs.get(st.id) || []; yard += runs.length; assert.deepEqual(yardFaults(runs, net), [], `tracks beside ${st.id}`);
  }
  { const [n, hit] = wallFaults(route, P, L, net, rails.yards); assert.deepEqual(hit, [], `${id}: walls on tracks`); assert.ok(n > 100, id); walls += n; }
  for (const at of [0, L.stations.length >> 1]) { // busy traffic for ten minutes, seen from the first station and from the middle
    const st = L.stations[at], ses = { o: { traffic: 'busy' }, service: null, scheduledMode: false, required: [], fromIdx: at, toIdx: L.stations.length - 1, s: st.stop - 1.5, prevS: st.stop - 1.5, clock: 36000, elapsed: 20, departAt: 6,
      attract: false, stopState: new Map(), mustStop: () => false, trainLimit: () => route.lineSpeed, phys: { v: 0 }, consist: { formation: { id: 'lhbmail', name: 'Test' } }, tr: { vmax: 130 }, train: { length: 480 }, flash() {},
      app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } }, world: { route, path: P, layout: L, net: at ? new RailwayNetworkManager(route, P, L) : net, lite: false } };
    const tm = new TrainTrafficManager(ses, { traffic: 'busy', approachIndex: at || undefined }), audit = tm.fastForward(600, 0.25, true); assert.ok(!audit.overlaps && !audit.spads, `${id} from ${st.id}: ${(audit.log || []).slice(0, 4).join('; ')}`);
  }
  console.log(id, L.stations.length, 'stations with', L.stations.reduce((a, q) => a + q.nLines, 0), 'platforms: tracks, signals and traffic in order');
}
console.log(`Checked ${sections} map sections, ${stations} stations, ${yard} sidings and ${walls} panels of wall.`);
