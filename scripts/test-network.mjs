// Automated verification suite for the India-wide Railway Network Simulator.
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wwwDir = path.resolve(__dirname, '../www');
// The checks run in four processes at the same time (TEST_PART = 0 ... 3 runs one of them alone); TEST_PART=all runs everything in one.
const PART = process.env.TEST_PART === 'all' ? undefined : process.env.TEST_PART, mine = (k) => PART === undefined || +PART === k;
if (process.env.TEST_PART === undefined) {
  const { spawn } = await import('node:child_process');
  const runs = await Promise.all([0, 1, 2, 3].map((k) => new Promise((done) => { let out = ''; const c = spawn(process.execPath, [...process.execArgv, '--no-warnings', fileURLToPath(import.meta.url)], { env: { ...process.env, TEST_PART: String(k) } }); c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => done({ code, out })); })));
  for (const r of runs) process.stdout.write(r.out); if (runs.some((r) => r.code !== 0)) { console.error('TESTS FAILED'); process.exit(1); }
  console.log('ALL TESTS PASSED!'); process.exit(0);
}
const threeUrl = pathToFileURL(path.join(wwwDir, 'vendor/three/build/three.module.js')).href;
const addonsBase = pathToFileURL(path.join(wwwDir, 'vendor/three/examples/jsm')).href + '/';

registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === 'three') return { shortCircuit: true, url: threeUrl };
    if (specifier.startsWith('three/addons/')) return { shortCircuit: true, url: addonsBase + specifier.slice('three/addons/'.length) };
    return next(specifier, ctx);
  },
});

const mkCtx = () => new Proxy({
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  arc() {}, ellipse() {}, fill() {}, stroke() {}, closePath() {}, save() {}, restore() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, quadraticCurveTo() {},
  bezierCurveTo() {}, roundRect() {}, measureText: () => ({ width: 20 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
}, { get(t, k) { return k in t ? t[k] : (() => {}); } });

globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: mkCtx }) };
globalThis.window = globalThis;

const { THREE } = await import(pathToFileURL(path.join(wwwDir, 'js/lib/util.js')).href);
const { STATIONS, STATION_MAP } = await import(pathToFileURL(path.join(wwwDir, 'js/data/StationDatabase.js')).href);
const { TRAIN_SERVICES } = await import(pathToFileURL(path.join(wwwDir, 'js/data/TrainServiceDatabase.js')).href);
const { INDIA_RAIL_GRAPH } = await import(pathToFileURL(path.join(wwwDir, 'js/data/RailwayNetworkGraph.js')).href);
const { planJourney, synthesizeCorridorRoute } = await import(pathToFileURL(path.join(wwwDir, 'js/game/RoutePlanner.js')).href);
const { AnnouncementManager } = await import(pathToFileURL(path.join(wwwDir, 'js/game/AnnouncementManager.js')).href);
const { Path, buildLayout } = await import(pathToFileURL(path.join(wwwDir, 'js/world/route.js')).href);
const { RailwayNetworkManager } = await import(pathToFileURL(path.join(wwwDir, 'js/rail/network.js')).href);
const { TrainTrafficManager } = await import(pathToFileURL(path.join(wwwDir, 'js/rail/traffic.js')).href);
const { buildStation } = await import(pathToFileURL(path.join(wwwDir, 'js/world/station.js')).href);

if (mine(0)) console.log(`1. StationDatabase: ${STATIONS.length} stations loaded, connected components = ${INDIA_RAIL_GRAPH.connectedComponentsCount()}`);
if (INDIA_RAIL_GRAPH.connectedComponentsCount() !== 1) throw new Error('Rail network graph is disconnected');

const required = ['NDLS','NZM','ANVT','SINA','JAT','SVDK','CDG','ASR','LKO','CNB','AGC','JP','PRYJ','SDAH','HWH','KOAA','PNBE','DNR','GAYA','DHN','ASN','DGR','RNC','BBS','CSMT','MMCT','LTT','BVI','PUNE','ST','BH','BRC','ADI','GNC','RJT','NGP','KOTA','GHY','KYQ','RNY','NBQ','NJP','SGUJ','DBRG','KIR','MAS','MS','SBC','MYS','HYB','SC','BZA','VSKP','CBE','MDU','TVC'];
for (const c of required) if (!STATION_MAP.has(c)) throw new Error('Missing required station: ' + c);
if (mine(0)) console.log(`2. Verified all ${required.length} named Indian railway hubs.`);

if (mine(0)) for (const [a, b, expectDirect] of [['NDLS', 'SDAH', true], ['MMCT', 'ADI', true], ['GHY', 'ADI', true], ['SINA', 'MAS', false], ['MMCT', 'NDLS', true], ['HWH', 'PNBE', true]]) {
  const j = planJourney(a, b);
  if (expectDirect && !j.direct.length) throw new Error(`Expected direct train for ${a}->${b}`);
  if (!expectDirect && !j.connecting.length) throw new Error(`Expected connecting journey for ${a}->${b}`);
}
if (mine(0)) console.log('3. Verified direct & multi-leg connecting Journey Planner queries (NDLS-SDAH, MMCT-ADI, GHY-ADI, SINA-MAS, MMCT-NDLS, HWH-PNBE).');

if (mine(0)) for (const num of ['12314', '82901', '26401', '12951', '22347']) {
  const s = TRAIN_SERVICES.find((x) => x.number === num);
  const route = synthesizeCorridorRoute({ serviceNumber: num });
  const path = new Path(route);
  const layout = buildLayout(route, path);
  const net = new RailwayNetworkManager(route, path, layout);
  const fakeSession = {
    o: { traffic: 'busy', service: s }, service: s, scheduledMode: true,
    required: route.scheduledStopIndices, fromIdx: 0, toIdx: route.stations.length - 1,
    s: layout.stations[0].stop - 1.5, prevS: layout.stations[0].stop - 1.5, clock: 36000, elapsed: 20, departAt: 6,
    attract: false, stopState: new Map(), mustStop(i) { return this.required.includes(i) || i === 0; },
    trainLimit() { return route.lineSpeed; }, phys: { v: 0 }, consist: { formation: { id: s.formation, name: s.name } },
    tr: { vmax: s.vmax }, train: { length: 480 },
    app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } },
    world: { route, path, layout, net, lite: false },
  };
  const tm = new TrainTrafficManager(fakeSession, { traffic: 'busy', service: s });
  const audit = tm.fastForward(1200, 0.25, true);
  if (audit.overlaps || audit.spads) throw new Error(`Safety failure on ${num}: ${audit.log.join('; ')}`);
}
if (mine(0)) console.log('4. Passed dispatcher safety audits (0 overlaps, 0 SPADs) on 5 real trunk corridors.');

// The termini: the rails stop at the buffers, no train ever stands beyond them, and a train that comes in gets a platform.
const HEADS_AT = [['ASN', 'HWH'], ['NJP', 'SDAH'], ['PUNE', 'CSMT'], ['ST', 'MMCT'], ['NK', 'LTT'], ['ADI', 'BDTS'], ['SBC', 'MAS'], ['BZA', 'HYB'], ['KLK', 'SML'], ['RJT', 'OKHA']];
for (const [i, [from, head]] of HEADS_AT.entries()) if (mine(i % 4)) for (const out of [false, true]) {
  const route = synthesizeCorridorRoute(out ? { fromCode: head, toCode: from } : { fromCode: from, toCode: head }), path = new Path(route), layout = buildLayout(route, path), net = new RailwayNetworkManager(route, path, layout), last = layout.stations.length - 1, st = layout.stations[out ? 0 : last];
  if (st.dead !== (out ? -1 : 1) || (out ? net.lo !== st.s0 - 4 : net.hi !== st.s1 + 4)) throw Error('No buffers at ' + head);
  for (const sec of net.graph.sections) if (sec.s0 < net.lo - 0.01 || sec.s1 > net.hi + 0.01) throw Error('Rails run on beyond the buffers of ' + head);
  const s = out ? st.stop : Math.max(st.homeS - 1500, layout.stations[last - 1].stop), camera = { position: new THREE.Vector3() }, look = (q) => { const p = path.world(q, 0, 0); camera.position.set(p.x, p.y, p.z); }; look(s);
  const S = { o: { traffic: 'busy' }, required: [0, last], fromIdx: 0, toIdx: last, s, prevS: s, clock: 36000, elapsed: 20, departAt: 6, attract: false, stopState: new Map(), mustStop(k) { return k === 0 || k === last; }, trainLimit() { return route.lineSpeed; }, phys: { v: 0 }, consist: { formation: { id: 'rajdhani', name: 'x' } }, tr: { vmax: 130 }, train: { length: 480 }, app: { camera, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } }, world: { route, path, layout, net, lite: false } };
  const tm = new TrainTrafficManager(S, { traffic: 'busy' });
  for (let k = 0; k < 15; k++) {
    const audit = tm.fastForward(60, 0.25, true); if (audit.overlaps || audit.spads) throw Error(`Safety failure at the terminus ${head}: ${audit.log.join('; ')}`); look(Math.min(S.s, path.length - 2));
    if (out) for (const t of tm.ai) if (Math.min(t.head, t.tail) < net.lo - 0.5) throw Error(t.no + ' stands beyond the buffers of ' + head);
    if (!out) for (const t of tm.ai) if (Math.max(t.head, t.tail) > net.hi + 0.5) throw Error(t.no + ' stands beyond the buffers of ' + head);
  }
  if (out ? S.s < st.s1 + 1000 : S.s < st.stop - 1) throw Error(`The train of the player got only to ${Math.round(S.s)} at ${head}`);
  // nor does one that is already there when the drive begins, at any hour (1 Jan 2027: a Rajdhani stood through the building of Mumbai Central)
  for (let c = 0; c < 24; c++) { S.clock = c * 3600 + 700; S.s = s; const n2 = S.world.net = new RailwayNetworkManager(route, path, layout), t2 = new TrainTrafficManager(S, { traffic: 'busy' }); for (const t of t2.ai) if (Math.min(t.head, t.tail) < n2.lo - 0.5 || Math.max(t.head, t.tail) > n2.hi + 0.5) throw Error(`${t.no} begins beyond the buffers of ${head} at ${c} h: ${Math.round(t.head)} ${Math.round(t.tail)}`); }
}
if (mine(0)) console.log(`4b. ${HEADS_AT.length} termini: tracks end at buffers, trains arrive and leave in both directions.`);

const am = new AnnouncementManager(null);
const msg = am.compose('arrive', { number: '12314', name: 'Sealdah Rajdhani Express', category: 'Rajdhani Express', platform: 3, station: 'Sealdah', stationHi: 'सियालदह' });
if (!msg.en.includes('1 2 3 1 4') || !msg.hi.includes('सियालदह')) throw new Error('Announcement composition failed');
if (mine(0)) {
  const { existsSync } = await import('node:fs');
  const { serviceVoice } = await import('../www/js/game/paServices.js');
  const checkClips = (kind, data) => {
    // Inspect queued clips without starting browser playback in Node.
    const manager = new AnnouncementManager(null);
    manager._pump = () => {};
    const caption = manager.announce(kind, data);
    const { clips, freight } = manager.queue[0];
    for (const id of clips) for (const lang of ['hi', 'en']) {
      if (!id) throw Error('Missing PA take for ' + JSON.stringify(data));
      const take = freight && lang === 'en' ? id.replace('boarding', 'standing') : id;
      if (!existsSync(path.join(wwwDir, 'audio', 'pa', lang + '-' + take + '.ogg')))
        throw Error('Missing announcement clip ' + lang + '-' + take);
    }
    return caption;
  };
  for (const service of TRAIN_SERVICES) {
    const voice = serviceVoice(service);
    if (!voice.freight && !voice.digits) throw Error('Missing train number for ' + service.name);
    checkClips('arrive', service);
  }
  for (let pf = 1; pf <= 12; pf++) {
    for (const kind of ['arrive','depart','pass','boarding','platform_change'])
      checkClips(kind, { number: '12314', platform: pf, newPlatform: pf });
    const goods = checkClips('boarding', { number: 'Special', name: 'Coal freight (BOXN)', platform: pf });
    if (/boarding|Special|BOXN/.test(goods.en) || /[A-Za-z]/.test(goods.hi)) throw Error('Incorrect goods announcement');
  }
  for (const kind of ['delay','cancelled','diverted','safety']) checkClips(kind, { number: '22347' });
}
if (mine(0)) console.log('5. Verified bilingual announcements, offline service clips and platforms 1–12.');

const hubRoute = synthesizeCorridorRoute({ stopCodes: ['NDLS', 'SDAH', 'HWH', 'PNBE', 'CSMT', 'MMCT', 'MAS', 'GHY', 'ADI', 'LKO', 'JP', 'SINA', 'SBC', 'BZA', 'BBS', 'CNB'] });
const hp = new Path(hubRoute), hlay = buildLayout(hubRoute, hp);
const { MAJOR_STATION_CODES, getStationIdentity } = await import(pathToFileURL(path.join(wwwDir, 'js/world/StationIdentityManager.js')).href);
const { HOUSES } = await import(pathToFileURL(path.join(wwwDir, 'js/world/stationHouse.js')).href);
for (const code of MAJOR_STATION_CODES) {
  const stRec = STATION_MAP.get(code);
  const ident = getStationIdentity(stRec);
  if (!stRec || !HOUSES[code] || !ident || ident.code !== code) {
    throw new Error('Missing or generic major station identity for ' + code);
  }
}
for (const st of hlay.stations) if (mine(st.index % 4 === 3 ? 1 : st.index % 4)) buildStation(hp, st, st.region, st.index + 1, {});
if (mine(0)) console.log(`6. Built distinct 3D meshes & identities for all ${MAJOR_STATION_CODES.length} major hubs.`);

const { listBiomeProfiles } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/RegionalBiomeManager.js')).href);
const { Ground, terrainChunk } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/TerrainGenerator.js')).href);
const { buildCoastalChunk } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/CoastalEnvironmentGenerator.js')).href);
const { buildTeaEstateChunk } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/AgriculturalFieldGenerator.js')).href);
const { buildPlateauTorsChunk } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/MountainEnvironmentGenerator.js')).href);
const { planPits, pitGen } = await import(pathToFileURL(path.join(wwwDir, 'js/world/colliery.js')).href);
const { planSights, sightGen } = await import(pathToFileURL(path.join(wwwDir, 'js/world/sights.js')).href);
const { biomeWeightsAt } = await import(pathToFileURL(path.join(wwwDir, 'js/world/route.js')).href);
const { SkySystem } = await import(pathToFileURL(path.join(wwwDir, 'js/world/env/WeatherManager.js')).href);

const profiles = listBiomeProfiles();
if (profiles.length < 14) throw new Error('Expected at least 14 regional biome profiles');

if (mine(0)) for (const [label, from, to, expectRegions] of [
  ['JAT->SINA', 'JAT', 'SINA', ['foothill', 'himalaya']],
  ['NDLS->SDAH', 'NDLS', 'SDAH', ['gangetic', 'coalbelt', 'bengal']],
  ['CSMT->MAO', 'CSMT', 'MAO', ['konkan']],
  ['GHY->NJP', 'GHY', 'NJP', ['assam']],
  ['SBC->MYS', 'SBC', 'MYS', ['deccan']],
  ['ERS->TVC', 'ERS', 'TVC', ['kerala']],
  ['MAS->VSKP', 'MAS', 'VSKP', ['coastal_tn', 'coastal_ap']],
]) {
  const r = synthesizeCorridorRoute({ fromCode: from, toCode: to });
  const regs = new Set((r.biomes && r.biomes.length) ? r.biomes.map((b) => b.region) : [r.region]);
  for (const er of expectRegions) if (!regs.has(er)) throw new Error(`${label} missing biome ${er}; got ${[...regs]}`);
  const p = new Path(r), lay = buildLayout(r, p), gr = new Ground(r, p, lay);
  const mid = terrainChunk(gr, 0, 200, new THREE.MeshStandardMaterial({ vertexColors: true }));
  if (!mid.geometry.attributes.position.count) throw new Error(`Empty terrainChunk for ${label}`);
  if ((r.biomes || []).length >= 2) {
    const transS = r.biomes[1].s + 600;
    const bw = biomeWeightsAt(r, transS);
    if (Object.keys(bw).length < 2) throw new Error(`${label} expected blended transition weights at s=${transS}`);
  }
}
if (mine(0)) console.log('7. Verified all 14 regional biome profiles, Ground terrain chunks & multi-biome smooth transitions.');

// 21. The railway's own space stays free of trees: no crown over a track, a signal or the wires, and thick forest beyond it
if (mine(0)) { let trees = 0; const { vegetationChunk } = await import('../www/js/world/features.js'), { ROUTES } = await import('../www/js/world/route.js'); for (const [r, at] of [[ROUTES.ghats, [8400, 15800, 16800]], [ROUTES.konkan, [3000, 9000]], [synthesizeCorridorRoute({ fromCode: 'ERS', toCode: 'QLN' }), [9000, 16000]], [ROUTES.gangetic, [4000]]]) {
  const p = new Path(r), lay = buildLayout(r, p), net = new RailwayNetworkManager(r, p, lay), gr = new Ground(r, p, lay, net);
  for (const s0 of at) for (const set of vegetationChunk(p, gr, r.region, s0, s0 + 200, s0 + 13, (s, d) => Math.abs(d) < 14 || net.nearTrack(s, d) < 14, 1).userData.lods) {
    const g = set.im.geometry; g.computeBoundingBox(); const b = g.boundingBox, w = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z);
    for (let i = 0; i < set.n; i++) { const o = i * 16, x = set.m[o + 12], z = set.m[o + 14], k = Math.hypot(set.m[o], set.m[o + 1], set.m[o + 2]); let e = 1e18, at = 0; for (let s = s0 - 40; s < s0 + 240; s += 2) { const q = p.world(s, 0, 0), v = (q.x - x) ** 2 + (q.z - z) ** 2; if (v < e) { e = v; at = s; } } if ((r.tunnels || []).some((u) => at > u.s0 && at < u.s1)) continue; const f = p.at(at, {}), m = net.nearTrack(at, -(x - f.x) * Math.sin(f.h) + (z - f.z) * Math.cos(f.h)); trees++; if (m < w * k + 3.4) throw new Error(`A crown hangs over the track of ${r.id} at ${s0}: ${m.toFixed(1)} m away, ${(w * k).toFixed(1)} m wide`); }
  } } if (trees < 1500) throw new Error('Thin forest: ' + trees); console.log(`21. ${trees} trees and bushes near the line keep their branches off tracks, signals and wires.`); }

// Verify coastal oceans, Kerala backwaters, Assam tea gardens, Dhanbad-Asansol coal belt & Deccan tors
const testFeature = (fromCode, toCode, fn, tag) => {
  const r = synthesizeCorridorRoute({ fromCode, toCode });
  const p = new Path(r), lay = buildLayout(r, p), gr = new Ground(r, p, lay);
  let hits = 0;
  for (let s = 200; s < p.length - 400; s += 200) {
    const out = fn(p, gr, r.region, s, s + 200, s + 17, () => false);
    if (out && out.children.length) hits++;
  }
  if (!hits) throw new Error(`Feature generator ${tag} produced 0 chunks on ${fromCode}->${toCode}`);
};
if (mine(0)) testFeature('RN', 'MAO', buildCoastalChunk, 'Konkan Arabian Sea Coast');
if (mine(0)) testFeature('ERS', 'TVC', buildCoastalChunk, 'Kerala Backwaters');
if (mine(0)) testFeature('GHY', 'NJP', buildTeaEstateChunk, 'Assam Tea Estates');
if (mine(0)) { // the collieries of the coal belt stand apart from each other, clear of the track, and no face of them is broken
  const r = synthesizeCorridorRoute({ fromCode: 'GAYA', toCode: 'ASN' }), p = new Path(r), lay = buildLayout(r, p), net = new RailwayNetworkManager(r, p, lay), W = { route: r, path: p, layout: lay, net, ground: new Ground(r, p, lay, net), avoid: (s, d) => net.nearTrack(s, d) < 14, inTown: () => false }, pits = planPits(W);
  if (pits.length < 3) throw new Error('Only ' + pits.length + ' collieries in the coal belt'); pits.forEach((q, i) => { if (i && q.s - pits[i - 1].s < 700) throw new Error('Two collieries side by side at ' + Math.round(q.s)); });
  for (const plant of [false, true]) { const it = pitGen(W, { ...pits[0], plant, old: !plant }); let o; while (!(o = it.next()).done); let n = 0; o.value.traverse((m) => { if (!m.isMesh) return; const P = m.geometry.attributes.position, N = m.geometry.attributes.normal; n += m.geometry.index.count / 3; for (let i = 0; i < P.count; i++) if (!Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i)) || Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < 0.5) throw new Error('A broken point in a colliery'); }); if (n < 800 || n > 9000) throw new Error('A colliery of ' + n + ' triangles'); }
}
if (mine(0)) { // the sights of the classic lines and of one network line: all there, each on level ground clear of every track, no face broken
  const { ROUTES } = await import('../www/js/world/route.js'), { initTrees } = await import('../www/js/world/nature.js'), seen = new Set(); initTrees();
  for (const r of [...Object.values(ROUTES).filter((q) => q.id !== 'grand'), synthesizeCorridorRoute({ fromCode: 'MAS', toCode: 'VSKP' })]) {
    const p = new Path(r), lay = buildLayout(r, p), net = new RailwayNetworkManager(r, p, lay), ground = new Ground(r, p, lay, net), W = { route: r, path: p, layout: lay, net, ground, region: r.region, lite: false, avoid: (s, d) => net.nearTrack(s, d) < 14, inTown: () => false }, L = planSights(W);
    const want = r.landmarks.filter((l) => !['pylons', 'waterfall', 'windmills'].includes(l.type)).length; if (L.length < want * 0.8) throw new Error(r.id + ': only ' + L.length + ' of ' + want + ' sights');
    for (const q of L) { if (net.nearTrack(q.s, q.d) < q.hd + 10 && q.type !== 'ghatsteps') throw new Error(r.id + ': a ' + q.type + ' too near to the track at ' + Math.round(q.s));
      if (ground.pads.some((a) => a.s === q.s && a.d === q.d)) { let lo = 1e9, hi = -1e9; for (const u of [-0.8, 0, 0.8]) for (const v of [-0.8, 0, 0.8]) { const y = ground.height(q.s + u * q.hw, q.d + v * q.hd); lo = Math.min(lo, y); hi = Math.max(hi, y); } if (hi - lo > 0.8) throw new Error(r.id + ': a ' + q.type + ' on uneven ground at ' + Math.round(q.s) + ', ' + (hi - lo).toFixed(1) + ' m'); }
      if (seen.has(q.type + q.look)) continue; seen.add(q.type + q.look); const it = sightGen(W, q); let o, n = 0; while (!(o = it.next()).done); o.value.traverse((m) => { if (!m.isMesh || m.isInstancedMesh) return; const P = m.geometry.attributes.position, N = m.geometry.attributes.normal; n += m.geometry.index ? m.geometry.index.count / 3 : 0; for (let i = 0; i < P.count; i++) if (!Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i)) || Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) < 0.5) throw new Error('A broken point in a ' + q.type); }); if (n < 200 || n > 13000) throw new Error('A ' + q.type + ' of ' + n + ' triangles'); }
  }
  for (const t of ['temple', 'gurdwara', 'kiln', 'watertower', 'fort', 'chhatri', 'monastery', 'lighthouse', 'coastfort', 'ghatsteps']) if (![...seen].some((k) => k.startsWith(t))) throw new Error('No ' + t + ' anywhere');
}
if (mine(0)) testFeature('SBC', 'MYS', buildPlateauTorsChunk, 'Deccan Granite Tors');
if (!SkySystem) throw new Error('WeatherManager SkySystem missing');
if (mine(0)) console.log('8. Verified Coast/Ocean, Kerala Backwaters, Assam Tea Estates, Coal Industry & Deccan Tor generators.');

// Verify live Red Signal Clearance Timer (clearEta) + AI deadlock auto-recovery
if (mine(0)) {
  const r = synthesizeCorridorRoute({ fromCode: 'VSKP', toCode: 'HWH' });
  const p = new Path(r), lay = buildLayout(r, p), net = new RailwayNetworkManager(r, p, lay);
  const s0 = lay.stations[0];
  const fakeSes = {
    o: { traffic: 'normal' }, service: null, scheduledMode: false,
    required: [], fromIdx: 0, toIdx: lay.stations.length - 1,
    s: s0.stop - 1.5, prevS: s0.stop - 1.5, clock: 36000, elapsed: 10, departAt: 6,
    attract: false, stopState: new Map(), mustStop: () => false,
    trainLimit: () => r.lineSpeed, phys: { v: 0 }, consist: { formation: { id: 'rajdhani', name: 'Test Train' } },
    tr: { vmax: 130 }, train: { length: 480 }, flashes: [],
    flash(msg) { this.flashes.push(msg); },
    app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } },
    world: { route: r, path: p, layout: lay, net, lite: false },
  };
  const tm = new TrainTrafficManager(fakeSes, { traffic: 'normal' });
  // Place a slow freight train right inside the starter block ahead of player and verify live ETA countdown
  const blocker = tm.spawner.placeOnLine({ no: 'TEST-1', title: 'Test Blocker', cat: 'freight', dir: 1, stops: new Set(), entry: 'start', exit: 'end' }, s0.stop + 900);
  // Bypass initial start buffer using direct addAI if placeOnLine rejected due to buffer
  let bTrain = tm.ai.find((x) => x.no === 'TEST-1');
  if (!bTrain) {
    const secs = net.graph.sections.filter((sec) => sec.line === 'L1' && sec.s1 > s0.stop + 400 && sec.s0 < s0.stop + 950).sort((a, b) => a.s0 - b.s0);
    bTrain = tm.addAI({ no: 'TEST-1', title: 'Test Blocker', cat: 'freight', dir: 1, stops: new Set(), entry: 'start', exit: 'end' }, s0.stop + 900, 1, secs, 0);
  }
  tm.fastForward(1, 0.25, false);
  const info1 = tm.info();
  const ns1 = tm.player.nextSignal();
  if (!ns1 || ns1.sig.aspect !== 'R' || !(info1.clearEta > 0 && info1.clearEta <= 60) || !info1.clearLabel) {
    throw new Error(`Expected live clearEta (1..60s) on blocked red signal, got aspect=${ns1?.sig?.aspect}, clearEta=${info1.clearEta}, label=${info1.clearLabel}`);
  }
  // Freeze blocker velocity at 0 (simulating a stalled/deadlocked AI train) and verify auto-recovery clears route within 60s
  bTrain.cat = { ...bTrain.cat, acc: 0, vmax: 0 }; bTrain.v = 0;
  for (let i = 0; i < 240; i++) { bTrain.v = 0; tm.fastForward(0.25, 0.25, false); }
  const ns2 = tm.player.nextSignal();
  if (!ns2 || ns2.sig.aspect === 'R') {
    throw new Error(`Expected blocked route to clear within 60s, but signal remained ${ns2?.sig?.aspect}`);
  }
  console.log(`9. Verified Red Signal Clearance Timer (initial ETA ~${info1.clearEta}s <= 60s: "${info1.clearLabel}") & <=60s route clearance (-> aspect ${ns2.sig.aspect}).`);
}
// Scenery in alignment coordinates. Sample adjacent 200 m chunks independently.
if (mine(0)) {
  const { ROUTES } = await import('../www/js/world/route.js');
  const { canalChunk, featureMats } = await import('../www/js/world/features.js');
  const { riverChunk, riverSection, nearWater, crossing } = await import('../www/js/world/waterways.js');
  const route = ROUTES.punjab, p = new Path(route), ground = new Ground(route,p,buildLayout(route,p));
  const canal = {a:4525,b:7100,d:-38,gaps:[[5500,5530]]};
  const reach = {a:4633,b:7270,side:1};
  ground.canals = [canal]; ground.rivers = [reach];
  const water = featureMats().river;
  const seam = (a,b,cols) => {
    const first=a.geometry.attributes.position.array, second=b.geometry.attributes.position.array;
    if (!first.every(Number.isFinite) || !second.every(Number.isFinite) ||
        !first.slice(-3*cols).every((v,i) => v===second[i])) throw Error('Open water seam');
    if (!a.geometry.attributes.uv || !b.geometry.attributes.uv) throw Error('Missing water UVs');
  };
  const channel = s => canalChunk(p,ground,s,s+200,canal).children.find(m=>m.material===water);
  seam(channel(4800),channel(5000),2);
  seam(riverChunk(p,reach,4800,5000,water),riverChunk(p,reach,5000,5200,water),5);
  for(let s=4800;s<5350;s+=8) {
    const {center,width}=riverSection(reach,s);
    if (center-width<20 || !nearWater(ground,s,center) || ground.height(s,center)>=p.at(s,{}).y-1.46)
      throw Error('River bed or vegetation clearance at '+s);
    if (ground.height(s,canal.d)>=p.at(s,{}).y-.96) throw Error('Canal bed above water');
  }
  for(const br of route.bridges) for(const d of [-280,-90,0,90,280]) {
    if (ground.height(crossing(br,d).center,d)>=p.at(br.s,{}).y-br.depth+1.3) throw Error('Blocked bridge waterway');
  }
  const mountain=ROUTES.himalaya, pathM=new Path(mountain);
  const hills=new Ground(mountain,pathM,buildLayout(mountain,pathM));
  // a viaduct in the hills crosses a ravine with a narrow stream, never a lake (Sona, 1 Jan 2027, Barog gallery)
  for(const br of mountain.bridges) {
    hills.fall(br); const u=crossing(br,0), low=pathM.at(br.s,{}).y-br.depth, at=(k) => hills.height(br.s+br.len*k,12);
    if (!br.gorge || u.width>14) throw Error(`${br.name} stands over water ${Math.round(u.width*2)} m wide`);
    if (!(at(0)<low+1 && at(.25)>low+4 && at(.4)>at(.25) && at(-.4)>at(-.25) && at(-.25)>low+4)) throw Error(`${br.name}: no ravine below it`);
  }
  for(const bench of hills.benches) for(const side of [-1,1]) {
    for(let d=46;d<=92;d+=2) {
      const rise=hills.height(bench.s,side*d)-hills.height(bench.s,side*(d-2));
      if (Math.abs(rise)>.2) throw Error('Steep hill town road at '+bench.s);
    }
  }
  console.log('10. Verified water seams, river clearance, channel beds and hill streets.');
}
if (mine(0)) {
  const { buildWDG4, WDG4_LIVERIES } = await import('../www/js/trains/wdg4.js');
  for (const livery of Object.keys(WDG4_LIVERIES)) {
    const loco = buildWDG4(livery);
    if (loco.bogies.length !== 2 || loco.bogies.some(b => b.wheelsets.length !== 3))
      throw Error('WDG-4 Co-Co running gear missing for ' + livery);
    loco.updateInstruments({ v: -60 / 3.6, notch: 8, brakeApplied: 0 });
    for (const [name, expected] of [['speed', 0], ['power', 0.75 * Math.PI], ['brake', -0.75 * Math.PI]]) {
      const needle = loco.body.getObjectByName(name + 'Needle');
      if (!needle || !(Math.abs(needle.rotation.x - expected) < 1e-6))
        throw Error('WDG-4 ' + name + ' gauge reading for ' + livery);
    }
  }
  console.log('11. Verified WDG-4 bogies and live cab instruments for all liveries.');
}
if (mine(0)) {
  const { TRAINS } = await import('../www/js/trains/database.js');
  const type = TRAINS.wdm3a;
  if (type.liveries[type.defaultLivery].number !== '16556') throw Error('Unexpected WDM-3A livery');
  for (const id of Object.keys(type.liveries)) {
    const loco = type.builder(id);
    if (loco.bogies.length !== 2 || loco.bogies.some(bg => bg.wheelsets.length !== 3))
      throw Error('WDM-3A trimount axles ' + id);
    loco.updateInstruments({ v: -60 / 3.6, notch: 4, brakeApplied: 0.5 });
    for (const key of ['speed', 'power', 'brake']) {
      const needle = loco.body.getObjectByName(key + 'Needle');
      if (!needle || !(Math.abs(needle.rotation.x) < 1e-6)) throw Error('WDM-3A instrument ' + key);
    }
    const box = new THREE.Box3().setFromObject(loco.group, true);
    if (!(box.min.x >= -loco.length/2 - 0.001 && box.max.x <= loco.length/2 + 0.001 &&
          box.min.y > -0.05 && box.max.y <= loco.height))
      throw Error('WDM-3A model exceeds coupling or rail clearance ' + id);
    if (!loco.cab.hood.visible || loco.cab.x >= loco.headlight.x || !loco.exhaust)
      throw Error('WDM-3A hood, cab or exhaust placement ' + id);
  }
  console.log('12. Verified WDM-3A liveries, six axles, cab gauges and clearance.');
}

if (mine(0)) {
  const { default: assert } = await import('node:assert/strict');
  const { ROUTES } = await import('../www/js/world/route.js');
  const codes = route => route.stations.map(st => st.code);
  const stops = route => route.stations.filter(st => st.scheduled).map(st => st.code);
  for (const svc of TRAIN_SERVICES) {
    const route = synthesizeCorridorRoute({ serviceNumber: svc.number });
    assert.deepEqual(stops(route), svc.stopCodes, svc.number);
    assert.equal(new Set(codes(route)).size, route.stations.length, 'Backtracking on ' + svc.number);
    assert.ok(route.stations.every((st, i) => !i || st.realKm >= route.stations[i - 1].realKm), svc.number);
  }
  const mumbai = { fromCode: 'MMCT', toCode: 'NDLS' };
  const fast = synthesizeCorridorRoute({ ...mumbai, formation: 'rajdhani' });
  const local = synthesizeCorridorRoute({ ...mumbai, formation: 'passenger' });
  assert.deepEqual(stops(fast), 'MMCT BVI ST BRC RTM NAD KOTA NDLS'.split(' '));
  assert.equal(fast.realDistanceKm, 1384);
  assert.deepEqual(stops(local), codes(fast));
  assert.ok(codes(fast).includes('MTJ') && !stops(fast).includes('MTJ'));
  assert.deepEqual(codes(synthesizeCorridorRoute({ serviceNumber: '12952' })), codes(fast).reverse());
  assert.deepEqual(stops(synthesizeCorridorRoute({serviceNumber:'12426'})), ['JAT','MSKT','PTKC','LDH','NDLS']);
  assert.ok(codes(synthesizeCorridorRoute({serviceNumber:'22221'})).includes('ET'));
  assert.deepEqual(codes(ROUTES.grand), codes(synthesizeCorridorRoute({serviceNumber:'12314'})));
  assert.ok(!codes(ROUTES.grand).includes('SML'));
  assert.deepEqual(planJourney('SML','NDLS').connecting[0].transfers,['KLK']);
  assert.deepEqual(planJourney('SML','CNB').physicalPath.stations.slice(0,4), ['SML','SHZ','JTO','TVI']);
  assert.deepEqual(planJourney('JAT','CNB').physicalPath.stations.slice(0,4), ['JAT','VJPJ','SMBX','HRNR']);
  console.log('13. Checked every service for ordered calls and backtracking, both Mumbai corridors and northern connections.');
}
if (mine(0)) {
  const { default: assert } = await import('node:assert/strict');
  // Run two real controllers through the Godhra turnout and back onto the main.
  const r = synthesizeCorridorRoute({serviceNumber:'12951'}), p = new Path(r);
  const lay = buildLayout(r,p), net = new RailwayNetworkManager(r,p,lay);
  const S = {
    s:lay.stations[0].stop, elapsed:10, clock:30000, fromIdx:0, toIdx:lay.stations.length-1,
    departAt:6, stopState:new Map(), mustStop:()=>false, phys:{v:0},
    consist:{formation:{id:'passenger',name:'Passenger'}}, tr:{vmax:90}, train:{length:350},
    app:{camera:{position:new THREE.Vector3()},scene:new THREE.Scene(),save:{settings:{}},audio:{announce(){}}},
    world:{route:r,path:p,layout:lay,net,lite:false}
  };
  const tm = new TrainTrafficManager(S,{traffic:'low'});
  for (const t of [...tm.ai]) tm.removeAI(t);
  tm.timetable.list = [];
  const rec = net.stations.find(r => r.st.code === 'GDA'), i = rec.index;
  function train(cat,head,stops,v) {
    const path = net.graph.sections.filter(x => x.line === 'L1' && x.s1 > head-tm.lengthOf(cat)-1 && x.s0 < head+1).sort((a,b)=>a.s0-b.s0);
    return tm.addAI({no:cat,title:cat,cat,dir:1,stops:new Set(stops),entry:'start',exit:'end'},head,1,path,v);
  }
  // the fast train starts in the signal section behind the slow one; the sections of the open line are of different length
  const slow = train('passenger',rec.a0-1450,[i],16), behind = Math.min(...[...slow.occ].map(x => x.s0)), fast = train('rajdhani',Math.min(rec.a0-3100,behind-1000),[],27);
  const until = (ok, most, what) => { let k = 0; while (!ok() && k++ < most) tm.fastForward(1); assert.ok(ok(), what); };
  until(() => slow.line && slow.line !== 'L1', 160, 'the slow train reaches a loop');
  const loop = slow.line; assert.ok(loop !== 'L1' && rec.dnLines.includes(loop), 'the slow train waits on a loop: ' + loop);
  assert.equal(slow.holdFor.until, null, 'Timer started during approach');
  until(() => slow.holdFor?.until != null, 160, 'it waits for the fast one'); // Godhra has its seven real lines: long points, slow running
  assert.equal(slow.holdsTaken,1);
  assert.equal(slow.holdFor.train,fast);
  assert.ok(slow.holdFor.until > S.elapsed && slow.holdFor.until <= S.elapsed+90);
  until(() => slow.holdFor == null, 90, 'the hold ends within 90 seconds');
  // the hold ends after 52 seconds at the latest (halts stay under a minute); at a station with long points the fast one is just passing then
  assert.ok(fast.head > slow.head && tm.has(fast) && tm.has(slow), 'the fast train is past or passing');
  until(() => slow.line === 'L1', 160, 'back on the main line'); assert.ok(fast.tail > slow.head && tm.has(fast), 'behind the fast train');
  assert.equal(tm.audit.overlaps + tm.audit.spads,0);

  // Isolate the player's hold budget from ordinary signal protection.
  const pl = tm.player;
  pl.categoryKey = 'vb'; pl.pri = 9; pl.v = 12; pl.head = rec.a0-1450;
  fast.head = pl.head-1100; fast.v = 25;
  assert.equal(tm.dispatcher.shouldLoop(pl,rec,true),fast);
  pl.loopFor = fast;
  tm.dispatcher.afterSet(pl,{kind:'home',station:i},{line:loop,platform:rec.st.lines.pf[loop]});
  pl.head = rec.st.stop; pl.v = 0;
  tm.dispatcher.updateHold(pl);
  assert.equal(pl.holdFor.until,S.elapsed+30);
  S.elapsed += 30;
  tm.dispatcher.updateHold(pl);
  assert.equal(pl.holdFor,null);
  assert.equal(tm.dispatcher.shouldLoop(pl,rec,true),null);
  pl.categoryKey = 'rajdhani'; pl.holdsTaken = 0;
  assert.equal(tm.dispatcher.shouldLoop(pl,rec,true),null);
  console.log('14. Verified a live main–loop–main overtake, release, timeout, Vande Bharat cap and Rajdhani priority.');
}
if (mine(0)) {
  const { default: assert } = await import('node:assert/strict');
  const { buildLHB, buildICF } = await import('../www/js/trains/coaches.js');
  const { setDestination, disposeDestination } = await import('../www/js/trains/coachBoards.js');
  const { cloneConsist, mergeStatic } = await import('../www/js/game/train.js');
  const { FORMATIONS } = await import('../www/js/trains/database.js');
  const cars = FORMATIONS.lhbmail.cars;
  const kinds = ['AC1','AC2','AC3','SL','GEN','PC','EOG','SLR'];
  const vehicles = kinds.map(kind => {
    const car = cars.find(c => c.kind === kind);
    return buildLHB(kind, 'rajdhani', car.code, car.n, {tail: kind === 'SLR'});
  });
  vehicles.push(buildICF('GS'), buildICF('AC'), buildICF('SL'));
  for (const v of vehicles) {
    mergeStatic(v);
    assert.equal(v.boards.length, 2);
    assert.equal(v.wheelsets.length, 4);
    assert.equal(v.doors.length, ['LHB AC1','LHB PC','LHB EOG','LHB SLR'].includes(v.name) ? 1 : 2);
    for (const mesh of v.boards) {
      assert.ok(v.decals.includes(mesh) && mesh.parent);
      assert.ok(mesh.position.z * Math.cos(mesh.rotation.y) > 1.62);
    }
    const bounds = new THREE.Box3().setFromObject(v.group);
    assert.ok(bounds.min.y > -.06 && bounds.max.y < 4.35 && bounds.max.z < 1.8, v.name);
  }
  const a = setDestination(vehicles,STATION_MAP.get('MMCT'),STATION_MAP.get('NDLS'));
  const other = cloneConsist({vehicles}).vehicles;
  const b = setDestination(other,STATION_MAP.get('NDLS'),STATION_MAP.get('MMCT'));
  const leg = synthesizeCorridorRoute({ serviceNumber:'12951',fromCode:'ST',toCode:'KOTA' });
  const c = setDestination(vehicles,leg.stations[0],leg.stations.at(-1));
  assert.deepEqual(a.userData.journey,['MMCT','NDLS']);
  assert.deepEqual(b.userData.journey,['NDLS','MMCT']);
  assert.deepEqual(c.userData.journey,['ST','KOTA']);
  assert.notEqual(a.map,b.map);
  assert.ok(other.every(v=>v.boards.every(m=>m.material===b)));
  assert.ok(vehicles.every(v=>v.boards.every(m=>m.material===c)));
  [a,b,c].forEach(disposeDestination);
  console.log('15. Verified LHB and ICF coach clearance, door layout, route plates, reversed AI clones and partial journeys.');
}
if (mine(1)) {
  const {default:assert} = await import('node:assert/strict');
  const {buildConsist, FORMATIONS} = await import('../www/js/trains/database.js');
  const {planStop, readFormation, evaluateStop, platformFace, approach, formationChanged, STOP_CONFIG} = await import('../www/js/game/stopping.js');
  const {platSpecs} = await import('../www/js/world/route.js');
  const {soundVehicles} = await import('../www/js/game/railSound.js');
  const {TrackGuide} = await import('../www/js/game/trackGuide.js');
  const {TrainPhysics} = await import('../www/js/game/train.js');
  const station = {s0:1000,s1:1640,stop:1622,plats:platSpecs(4)};
  const face = platformFace(station,3), lat = () => face.line;
  const close = (a,b) => assert.ok(Math.abs(a-b)<1e-6, a+' versus '+b);
  const shortSet = {trainset:'memu', cars:[...FORMATIONS.memu.cars.slice(0,3),FORMATIONS.memu.cars.at(-1)]};
  const scene = new THREE.Scene();
  const guide = new TrackGuide(scene,{world:(s,d,y)=>({x:s,y,z:d,h:0})});
  const cases = [
    ['rajdhani',{loco:'wap7'}], ['lhbmail',{loco:'wap7'}], ['passenger',{loco:'wdm3a'}],
    ['vb',{}], ['b28',{}], ['memu',{custom:shortSet}], ['superfreight',{}],
    ['demu',{}], ['passenger',{loco:'wdg4',maxCars:6}], ['shatabdi',{loco:'wap5'}],
    ['tejas',{}], ['duronto',{}], ['humsafar',{}],
  ];
  for (const [id,opts] of cases) {
    const built = buildConsist(id,opts);
    for (const dir of [1,-1]) {
      const f = readFormation(built.vehicles,dir);
      close(f.length,built.length);
      const cars = soundVehicles({...built, offsets:f.cars.map(c=>c.offset)},built.traction.id);
      assert.equal(cars.length, built.vehicles.length);
      for (const [i,car] of cars.entries()) {
        const c=f.cars[i];
        assert.ok(car.axles.length>=4, id+' missing wheelsets on '+i);
        assert.ok(car.axles.every(x=>Math.abs(x-c.offset)<c.length/2), id+' axle outside car '+i);
      }
      assert.equal(cars.at(-1).type, id==='superfreight' ? 'freight' :
        id==='vb'||id==='b28' ? 'ts' : id==='memu'||id==='demu' ? 'commuter' : built.vehicles.at(-1).car.type);
      const plan = planStop(station,f);
      const check = (error,v=0,track=lat) => evaluateStop(plan,plan.target+error*dir,v,face,track);
      assert.equal(formationChanged(f,{vehicles:built.vehicles,dir}),false);
      assert.equal(f.coaches,opts.custom?.cars.length || opts.maxCars || FORMATIONS[id].cars.length);
      assert.equal(plan.positions.length,built.vehicles.length);
      for (const [j,p] of plan.positions.entries()) {
        assert.equal(p.position,j+1);
        if (j) close((plan.positions[j-1].centre-p.centre)*dir,(p.length+plan.positions[j-1].length)/2);
        if (p.role !== 'Passenger') assert.equal(p.doors.length,0);
        else p.doors.forEach((s,k)=>close(s,p.centre+dir*built.vehicles[j].doors[k]));
      }
      if (id==='superfreight') {
        assert.equal(f.cars[1].orientation,-dir);
        assert.ok(plan.short && !check(0).fits && !check(0).board && check(0).operational);
        assert.equal(check(0).points,0);
        assert.ok(plan.positions.at(-1).outside);
        continue;
      }
      if (id==='vb'||id==='b28'||id==='memu'||id==='demu') assert.equal(f.cars.at(-1).orientation,-dir);
      assert.ok(check(0).board,id);
      assert.equal(check(.5).grade,'Perfect stop');
      assert.equal(check(-1.5).grade,'Good stop');
      assert.equal(check(3).grade,'Acceptable stop');
      assert.equal(check(3.01).grade,'Overshoot');
      assert.ok(!check(-3.01).board && !check(4).board && !check(.1,.01).board);
      const door = plan.positions.find(p=>p.doors.length).doors[0];
      assert.ok(!check(0,0,s=>s===door?0:lat()).board);
      const ph = new TrainPhysics(built.traction,built.mass);
      const advice = (gap,v=0,g=0,adhesion=1) => {
        ph.v=v;
        return approach(plan,check(-gap,v),ph,g,adhesion,130);
      };
      assert.equal(advice(0).color,'green');
      assert.equal(advice(-5).color,'red');
      assert.equal(advice(50,2).color,'yellow');
      assert.ok(advice(100,36).range > advice(100,4).range);
      assert.ok(advice(100,10,-.01*dir,.65).recommended < advice(100,10).recommended);
      const special = planStop({...station,stopMarkers:[{s:1420,dir,service:'local',maxLength:120}]},f,{category:'local'});
      if (id==='memu') {
        const tight = planStop({...station,s1:station.s0+f.length,stop:station.s0+f.length-2},f);
        assert.ok(evaluateStop(tight,tight.target,0,face,lat).board);
        assert.ok(!evaluateStop(tight,tight.target+dir*.1,0,face,lat).board);
        assert.ok(!evaluateStop(plan,plan.target,0,null,lat).board);
        const pending = approach(plan,check(-50,4),ph,0,1,110,{aspect:'R',dist:8});
        assert.equal(pending.recommended,0);
        assert.equal(pending.status,'Signal ahead');
        assert.equal(approach(plan,check(-2,1),ph,0,1,110).recommended,0);
        close(special.target,1420);
        const anchored = planStop({...station,stopMarkers:[{s:1300,coach:'C2',coaches:4}]},f);
        close(anchored.positions[1].centre,1300);
        assert.notEqual(plan.target,special.target);
        assert.ok(!evaluateStop(planStop(station,f,{}, {...STOP_CONFIG,acceptable:2}),plan.target+2.1,0,face,lat).board);
      }
      guide.update({plan,face,color:'yellow'});
      assert.equal(scene.children.length,1);
      assert.equal(guide.group.children.at(-1).geometry.attributes.position.count,12*(f.cars.length+1));
    }
  }
  const mix = buildConsist('lhbmail',{custom:{locos:[{id:'wap7'}],cars:FORMATIONS.lhbmail.cars.slice(0,6),rearLocos:[{id:'wdm3a'}]}});
  const f = readFormation(mix.vehicles);
  assert.equal(f.cars.at(-1).role,'Locomotive');
  const first=planStop(station,f);
  mix.vehicles.splice(1,1);
  assert.ok(formationChanged(f,{vehicles:mix.vehicles,dir:1}));
  const second=planStop(station,readFormation(mix.vehicles));
  assert.notEqual(second.target,first.target);
  guide.clear();
  assert.equal(scene.children.length,0);
  console.log('16. Verified live vehicle order, physical markers, door alignment, short platforms, approach speeds and accuracy in both directions across 12 consists.');
}
if (mine(1)) {
  const {default:assert} = await import('node:assert/strict');
  const {prepareTrack,railBridges,contacts,wheelEnvironment,makeRailHit} = await import('../www/js/game/railSound.js');
  const track = prepareTrack({
    bridges:railBridges([{s:1000,len:90,type:'truss'}]),
    switches:[962,954,954], irj:[975], joints:[[870,910]],
  });
  assert.deepEqual(track.bridgeEnds.map(b=>b.s),[955,985,1015,1045]);
  function cross(points) {
    const hits=[];
    for(let i=1;i<points.length;i++) contacts(track,points[i-1],points[i],(type,s,t)=>{
      assert.ok(t>0 && t<=1);
      hits.push([type,s]);
    });
    return hits;
  }
  const path=[899,954,955,955,985,1015,1045,1050];
  const hits=cross(path);
  const deck=list=>list.filter(([type])=>type==='deck-truss').map(([,s])=>s);
  assert.deepEqual(deck(hits),[955,985,1015,1045]);
  assert.deepEqual(deck(cross(path.reverse())),[1045,1015,985,955]);
  assert.deepEqual(hits.filter(([type])=>type==='cross'),[['cross',954],['cross',962]]);
  assert.ok(hits.some(([type,s])=>type==='joint' && s===910));
  assert.ok(hits.some(([type,s])=>type==='weld' && s===936));
  const axles=[{off:3},{off:26}];
  for(const dir of [1,-1]) {
    const d=wheelEnvironment(axles,track,1000+dir*50,1000+dir*40,dir);
    assert.ok(d.type==='truss' && d.amount>0 && d.amount<1);
    assert.equal(wheelEnvironment(axles,track,1100,1100,dir).amount,0);
    assert.equal(wheelEnvironment(axles,track,1000,1000,dir).amount,1);
  }
  const ctx={sampleRate:22050,createBuffer:(_,n)=>{
    const data=new Float32Array(n);
    return {getChannelData:()=>data};
  }};
  const samples=type=>makeRailHit(ctx,type).getChannelData(0);
  for(const type of [null,'canal','truss','archviaduct','viaduct','girder','bowstring']) {
    const data=samples(type);
    assert.ok(data.every(x=>Number.isFinite(x) && Math.abs(x)<=1));
    assert.ok(data.some(x=>Math.abs(x)>.95));
  }
  assert.ok(samples('truss').length>samples('canal').length);
  console.log('17. Verified axle contacts, turnouts, bridge timing and resonance in both directions.');
}
if (mine(1)) {
  const {default:assert} = await import('node:assert/strict');
  const {Session} = await import('../www/js/game/session.js');
  const {ROUTES} = await import('../www/js/world/route.js');
  for (const route of [ROUTES.konkan,synthesizeCorridorRoute({serviceNumber:'12951'})]) {
    const path = new Path(route), layout = buildLayout(route,path);
    const stations = layout.stations, toIdx = stations.length-1;
    const net = new RailwayNetworkManager(route,path,layout);
    const required = route.scheduledStopIndices?.filter(i=>i>0) || [1,toIdx];
    const s = Object.assign(Object.create(Session.prototype),{
      world:{route,path,layout,net,ground:{net},stations:new Map(),signals:new Map(),recentre:()=>null,preload(){},setTime(){}},
      stations,layout,required,fromIdx:0,toIdx,scheduledMode:true,stopState:new Map(),
      skipped:new Set(),jumpCount:0,toast:[],violations:[],o:{traffic:'busy'},extraLimits:[],
      s:stations[0].stop,clock:36000,elapsed:5,departAt:6,controls:{throttle:1,horn:true,eb:true},
      phys:{v:14,massT:750},tr:{sound:'electric',vmax:130},consist:{formation:{id:'vb'}},
      train:{length:410,vehicles:[{group:new THREE.Group()}],place(){},setLights(){}},
      guide:{clear(){}},rig:{},audioSetup(){},updateCamera(){},
      app:{camera:{position:new THREE.Vector3()},scene:new THREE.Scene(),save:{settings:{}},audio:{silence(){},announce(){}}},
    });
    if (!route.double) s.mission = {optional:[], timeLimit:600, timetable:true};
    s.schedule = s.makeSchedule();
    s.traffic = new TrainTrafficManager(s,s.o);
    s.traffic.player.holdsTaken = 1;
    assert.equal(s.skipToStation(0),false);
    assert.equal(s.skipToStation(toIdx+1),false);
    const options=s.skipOptions();
    assert.equal(options.at(-1).i,toIdx);
    if(route.double) assert.ok(options.some(o=>!o.call));
    const first=options[0].i;
    assert.ok(s.skipToStation(first));
    assert.ok(!s.skipToStation(first));
    assert.equal(s.controls.horn,false);
    assert.equal(s.controls.eb,false);
    assert.equal(s.controls.throttle,0);
    assert.equal(s.phys.v,0);
    assert.ok(s.phys.brakeApplied>.5);
    assert.equal(s.prevS,s.s);
    assert.ok(s.s<stations[first].homeS && s.clock>36000);
    assert.equal(s.traffic.player.holdsTaken,1);
    assert.ok(s.traffic.player.occ.size);
    if(!route.double) assert.ok(s.traffic.player.tokens.size);
    const audit=s.traffic.fastForward(10);
    assert.equal(audit.overlaps+audit.spads,0);
    s.stopState.set(first,{arrived:true,points:70,done:false,dwell:10});
    s.s=stations[first].stop;
    assert.ok(s.skipToStation(toIdx));
    assert.equal(s.stopState.get(first).done,true);
    assert.equal(s.stopState.get(first).points,70);
    assert.ok(!s.skipped.has(first) && !s.skipped.has(toIdx));
    assert.ok(!s.stopState.has(toIdx));
    assert.equal(s.skipOptions().length,0);
    assert.equal(s.hud().next.name,stations[toIdx].name);
    assert.equal(s.hud().due.name,stations[toIdx].name);
    assert.equal(s.hud().dwell,null);
    assert.equal(s.hud().timeLeft,null);
    assert.equal(s.result().practice,!!s.mission);
    assert.ok(s.skipped.size===toIdx-2);
    assert.ok(!s.violations.length);
    assert.ok(s.hud().objectives.every(o=>!o.skipped || !o.done));
    const arrival=s.traffic.fastForward(45,.25,true);
    assert.equal(arrival.overlaps+arrival.spads,0);
    s.traffic.dispose();
  }
  console.log('18. Verified repeated station jumps, single-line tokens, dwell, schedule and traffic on final approach.');
}
// real lines from map data: track, stations, bridges and an hour of traffic on every one of them
if (mine(2)) {
  const { readFileSync } = await import('node:fs'), { REAL } = await import(pathToFileURL(path.join(wwwDir, 'js/data/real/lines.js')).href);
  const { decodeLine } = await import('../www/js/world/corridor.js');
  let trains = 0; for (const route of Object.values(REAL)) {
    const L = JSON.parse(readFileSync(path.join(wwwDir, 'assets/real', route.real, 'line.json'), 'utf8')).line;
    route.line = decodeLine(route.real,L);
    const line = new Path(route), layout = buildLayout(route, line), net = new RailwayNetworkManager(route, line, layout), st = layout.stations;
    for (let i = 1; i < st.length; i++) if (st[i].s0 - st[i - 1].s1 < 200) throw new Error(`${route.id}: ${st[i - 1].name} and ${st[i].name} overlap`);
    if (new Set(route.stations.map((q) => q.id)).size !== route.stations.length) throw new Error(`${route.id}: a station code is used twice`);
    if (route.bridges.some((b, i) => i && b.s - b.len / 2 < route.bridges[i - 1].s + route.bridges[i - 1].len / 2 - 1)) throw new Error(`${route.id}: two bridges overlap`);
    const ses = { o: { traffic: 'busy' }, required: [0, st.length - 1], fromIdx: 0, toIdx: st.length - 1, s: st[0].stop - 1.5, prevS: st[0].stop - 1.5, clock: 36000, elapsed: 20, departAt: 6, attract: false, stopState: new Map(), mustStop: (i) => i === 0, trainLimit: () => route.lineSpeed, phys: { v: 0 }, consist: { formation: { id: 'passenger', name: 'Passenger' } }, tr: { vmax: 110 }, train: { length: 300 }, app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } }, world: { route, path: line, layout, net, lite: false } };
    const tm = new TrainTrafficManager(ses, { traffic: 'busy' }), seen = new Set(); let audit;
    for (let k = 0; k < 12; k++) { audit = tm.fastForward(300, 0.5, true); for (const t of tm.ai) seen.add(t.id ?? t); }
    if (seen.size < 2) throw new Error(`${route.id}: only ${seen.size} trains ran, the check says nothing`); trains += seen.size;
    if (audit.overlaps || audit.spads) throw new Error(`Safety failure on ${route.id}: ${audit.log.join('; ')}`);
  }
  console.log(`19. Verified ${Object.keys(REAL).length} real lines: stations, bridges and an hour of busy traffic without a conflict (${trains} trains besides the player's).`);
}
// Route indication, signal orientation and track assembly regression checks.
if (mine(2)) {
  const assert = (await import('node:assert/strict')).default;
  const { buildSignal } = await import('../www/js/world/features.js');
  const { initTrackMaterials,trackChunk,netTrackChunk } = await import('../www/js/world/track.js');
  const path={at:(s,p)=>Object.assign(p,{x:s,y:0,z:0,h:0})};
  for (const kind of ['home','starter','auto']) for(const dir of [1,-1]) {
    const sig={kind,dir,s:15,vd:-2.9*dir,aspect:'R',number:'S101',route:{path:[{turnout:true,d0:5,d1:0}]}};
    const signal=buildSignal(path,sig),group=signal.group;
    assert.equal(signal.aspect,'R');
    assert.equal(!!group.getObjectByName('Automatic marker'),kind==='auto');
    const lens=group.getObjectByName('Active lens'), arm=group.getObjectByName('Route lights');
    assert.ok(lens.getWorldDirection(new THREE.Vector3()).x*dir<-.999);
    assert.ok(group.getObjectByName('Signal number').position.x<-.12);
    const mats=new Set();
    for (const [aspect,level] of [['Y',5.53],['G',5.97],['R',5.09]]) {
      signal.set(aspect,true);
      mats.add(lens.material);
      assert.equal(lens.position.y,level);
      assert.equal(signal.feather,kind!=='auto' && aspect!=='R');
      if(arm) {
        assert.equal(arm.visible,signal.feather);
        if(arm.visible) assert.equal(arm.scale.z,-1);
      }
    }
    assert.equal(mats.size,3);
    signal.set('G',false);assert.equal(signal.feather,false);
    signal.set(undefined,true);assert.equal(signal.aspect,'R');
    assert.equal(signal.feather,false);
  }
  const straight={path:[]}, left={path:[{turnout:true,d0:5.3,d1:0}]};
  const right={path:[{turnout:true,d0:0,d1:5.3}]};
  const sg={kind:'home',s:54,dir:1,aspect:'Y',feather:true,number:'H106',route:left};
  const junction=buildSignal(path,sg,{candidates:()=>[straight,left,right]});
  const arms=junction.group.children.filter(m=>m.name==='Route lights');
  assert.deepEqual(arms.map(m=>m.visible),[true,false]);
  sg.route=right; junction.set('Y',true);
  assert.deepEqual(arms.map(m=>m.visible),[false,true]);
  junction.set('R',true);
  assert.ok(arms.every(m=>!m.visible));
  assert.ok(!buildSignal(path,sg,{candidates:()=>[straight]}).group.getObjectByName('Route lights'));
  for (const lite of [false,true]) {
    const M=initTrackMaterials(lite), opts={electrified:false};
    const first=trackChunk(path,0,24,opts), second=trackChunk(path,24,48,opts);
    const bed=g=>g.children.find(m=>m.material===M.ballast).geometry.attributes.position;
    const a=bed(first),b=bed(second);
    assert.deepEqual(a.array.slice(-36),b.array.slice(0,36));
    assert.equal(first.children.some(o=>o.name==='Loose ballast'),!lite);
    const rails=first.children.filter(m=>m.material===M.rail);
    assert.equal(rails.length,2);
    const head=rails.map(m=>{
      const p=m.geometry.attributes.position;
      return Array.from({length:p.count},(_,i)=>i).filter(i=>p.getY(i)>-.046).map(i=>p.getZ(i));
    });
    assert.ok(Math.abs(Math.min(...head[1])-Math.max(...head[0])-1.676)<.0001);
    const ties=first.children.find(m=>m.material===M.sleeper);
    assert.equal(ties.count,40);
    // A 200 m chunk boundary is not a multiple of sleeper spacing. Match
    // the distant bands to instance centres on both sides of the seam.
    const centres=[];
    for(const span of [trackChunk(path,199,200,opts),trackChunk(path,200,202,opts)]) {
      const {position,uv}=span.children.find(m=>m.material===M.ballast).geometry.attributes;
      const instances=span.children.find(m=>m.material===M.sleeper);
      const end=position.count-1;
      for(let i=0;i<instances.count;i++) {
        const x=instances.instanceMatrix.array[16*i+12];
        const t=(x-position.getX(0))/(position.getX(end)-position.getX(0));
        const band=(uv.getX(0)*(1-t)+uv.getX(end)*t)*M.ballast.map.repeat.x*4;
        assert.ok(Math.abs(band-Math.round(band))<.0001);
        centres.push(Math.round(band));
      }
    }
    assert.deepEqual(centres,[332,333,334,335,336]);
    // A multi-track batch must never cull one line's clips with another.
    const sections=[5.3,10.6].map((d,i)=>({line:'L'+(i+2),kind:'main',s0:0,s1:91,d0:d,d1:d,d:()=>d}));
    const yard=netTrackChunk(path,0,91,{graph:{sections}},opts);
    const groups=yard.children.filter(o=>o.geometry===M.clipGeo);
    assert.equal(groups.reduce((n,o)=>n+o.count,0),lite ? 0 : 2*152*4);
    for(const o of groups){
      const {nearAt,nearOnly}=o.userData, m=o.instanceMatrix.array;
      for(let j=0;j<o.count;j++) {
        const r=Math.hypot(m[16*j+12]-nearAt.x,m[16*j+14]-nearAt.z);
        assert.ok(r<=nearOnly+1e-5 && nearOnly<21, 'clip should stay within its own track group');
      }
    }
    const bridge=trackChunk(path,0,24,{...opts,bridges:[{s:12,len:28}]});
    assert.ok(!bridge.children.some(m=>m.material===M.ballast || m.name==='Loose ballast'));
    for (const m of first.children) {
      assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
      if(m.isInstancedMesh) assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    }
  }
  initTrackMaterials(false);
  console.log('Verified signal aspects and direction, route lights, 1676 mm gauge, bed seams and bridge clearance.');
}

// Regression checks for open platform ends and folded roads. Use the actual
// station cross sections and classic highway cut points, including curves.
if (mine(3)) {
  const assert = (await import('node:assert/strict')).default;
  const { ROUTES } = await import('../www/js/world/route.js');
  const { Ground } = await import('../www/js/world/terrain.js');
  const { highwayRows, roadChunk } = await import('../www/js/world/features.js');
  const { deckFaults } = await import('./deck-check.mjs');
  const { LINE_DS } = await import('../www/js/world/route.js');
  const { Roads } = await import('../www/js/world/roads.js');
  const { levelProfile } = await import('../www/js/world/roadShape.js');
  // Stream a short piece inside the slip road and another on the elevated deck.
  const { buildRaised } = await import('../www/js/world/flyover.js');
  const { Builder } = await import('../www/js/world/buildings.js');
  const { Group } = await import('three');
  const testWorld = { path:{at:s=>({x:s,y:0,z:0,h:0})}, ground:{height:()=>0} };
  let lastEdge;
  for (const [a,b] of [[0,52],[52,54],[54,363],[363,655],[655,657],[657,700]]) {
    const g = new Group();
    for (const _ of buildRaised(new Builder(),g,testWorld,{elevated:[0,700]},a,b)) {}
    const {position,uv} = g.children[0].geometry.attributes;
    const edge = i => [2,3].flatMap(k=>[position.getX(i+k),position.getY(i+k),position.getZ(i+k),uv.getY(i+k)]);
    if (lastEdge) assert.deepEqual(edge(0),lastEdge,'raised road must join its ramp');
    lastEdge = edge(position.count-6);
  }
  const grades = [4,-12,6,14,4.2], distances=[0,2,2.6,10,20];
  levelProfile(grades,distances,.1,[4,-50,-50,-50,4.2],[4,50,50,50,4.2]);
  assert.equal(grades[0],4);
  assert.equal(grades.at(-1),4.2);
  for (let i=1;i<grades.length;i++)
    assert.ok(Math.abs(grades[i]-grades[i-1]) <= .1*(distances[i]-distances[i-1])+.0001);
  const roads = new Roads({route:{bridges:[]}});
  // A lane approaching Pandaul already clears the railway bridge. The
  // previous bridge offset added 4.7 m, including 0.9 m per short arc sample.
  const bridge = new Roads({
    route:{bridges:[{s:140,len:130}]}, path:{at:()=>({h:0})}, near:(x,z)=>({s:x,d:z})
  });
  const lane=[0,15,40,15,61,15,61.7,15,62.4,15,100,15,180,15,250,15,300,15];
  const clear=lane.slice();
  bridge.aside(clear,3);
  assert.deepEqual(clear,lane);
  const tight=lane.map((v,i)=>i%2 ? 6 : v);
  bridge.aside(tight,3);
  assert.ok(tight[11]>=9.69);
  for(let i=3;i<tight.length;i+=2)
    assert.ok(Math.abs(tight[i]-tight[i-2])<=.18*(tight[i-1]-tight[i-3]));
  // A lane crossing a large house between the old nine sample points.
  const laneIndex=new Roads();
  laneIndex.indexRibbon([-50,50].map(z=>({x:10,z,nx:1,nz:0,w:2})));
  assert.ok(laneIndex.houseGap(0,0,44,16,0)<0);
  assert.ok(laneIndex.houseGap(0,0,8,22,Math.PI/2)<0);
  assert.ok(laneIndex.houseGap(-15,0,12,8,Math.PI/4)>1.15);
  const surface=Roads.mats().top[3];
  assert.ok(surface.normalMap && surface.roughnessMap);
  assert.equal(surface.normalMap.colorSpace,'');
  assert.equal(surface.map.colorSpace,'srgb');
  const bend = roads.make([0,0,8,0,8,0,8,3,6,3,6,14,6,14],1,0);
  for (let i=1;i<bend.n;i++) {
    const {X,Z,W,NX,NZ}=bend;
    const dx=X[i]-X[i-1], dz=Z[i]-Z[i-1];
    for (const side of [-1,1]) {
      const ex=dx+side*(NX[i]*W[i]-NX[i-1]*W[i-1]);
      const ez=dz+side*(NZ[i]*W[i]-NZ[i-1]*W[i-1]);
      assert.ok(ex*dx+ez*dz>0,'inside edge doubles back');
    }
  }
  let decks=0, roadsChecked=0;
  for (const route of Object.values(ROUTES)) {
    if (route.real || !route.segs) continue;
    const path=new Path(route),layout=buildLayout(route,path);
    const ground=new Ground(route,path,layout,new RailwayNetworkManager(route,path,layout));
    for (const [a,b,d] of route.roads) {
      const rows=highwayRows(path,ground,a,b,d);
      assert.ok(rows.every(p=>Number.isFinite(p.y+p.nx+p.nz+p.v) && p.w>0));
      const mid=(a+b)/2+1.5;
      const A=roadChunk(path,ground,a,mid,d,a,b),B=roadChunk(path,ground,mid,b,d,a,b);
      for (const key of ['position','uv']) {
        const attr=A.geometry.attributes[key],len=attr.itemSize*6;
        assert.deepEqual(attr.array.slice(-len),B.geometry.attributes[key].array.slice(0,len));
      }
      roadsChecked++;
    }
    for (const st of layout.stations) {
      const deck=buildStation(path,st,st.region||route.region,st.index+1,{lineD:LINE_DS}).group.userData.near[0];
      assert.deepEqual(deckFaults(path,st,deck),[],'platforms of '+st.id);
      decks+=st.plats.length;
    }
  }
  assert.ok(decks && roadsChecked);
  console.log('Verified',decks,'classic platforms, their floors and faces, and',roadsChecked,'continuous highway meshes.');
}
// Build every Bihar station with the same platform layout as the drive.
if (mine(2)) {
  const { REAL } = await import('../www/js/data/real/lines.js');
  const { stationBridges, stationMaterials, turnShift, frameAt } = await import('../www/js/world/station.js');
  const { turnedPath } = await import('../www/js/rail/network.js');
  const { CameraRig } = await import('../www/js/game/camera.js');
  const { forecourt } = await import('../www/js/world/biharForecourt.js');
  const { decodeLine } = await import('../www/js/world/corridor.js');
  const { shelterRuns } = await import('../www/js/world/biharStations.js');
  const { bridgeGap } = await import('../www/js/world/footbridge.js');
  const { getStationIdentity } = await import('../www/js/world/StationIdentityManager.js');
  const { readFileSync } = await import('node:fs');
  const assert = (await import('node:assert/strict')).default;
  const { layRealYards, yardFaults, wallFaults } = await import('./yard-check.mjs');
  const { locationAt } = await import('../www/js/world/corridor.js');
  const junction = [];
  let count = 0;
  for (const r of [REAL.r_mithila, REAL.r_tirhut]) {
    const { line: raw } = JSON.parse(readFileSync(path.join(wwwDir,'assets/real',r.real,'line.json')));
    const route = { ...r, line: decodeLine(r.real, raw) };
    const line = new Path(route);
    const layout = buildLayout(route,line);
    const net = new RailwayNetworkManager(route,line,layout);
    const sidings = layRealYards(route,line,layout,net,JSON.parse(readFileSync(path.join(wwwDir,'assets/real',r.real,'yards.json'))));
    assert.ok(sidings.runs.get('SPJ').length>5);
    { const [n,bad] = wallFaults(route,line,layout,net,sidings.yards); assert.ok(n>200); assert.deepEqual(bad,[],'walls of '+r.real); }
    for (const [id,runs] of sidings.runs) {
      assert.deepEqual(yardFaults(runs,net),[],'tracks beside '+id);
      for (const run of runs) for (const [s,d] of run.P) {
        const p = line.at(s,{}), x = p.x-Math.sin(p.h)*d, z = p.z+Math.cos(p.h)*d;
        assert.ok(sidings.close(x,z));
      }
    }
    for (const st of layout.stations) {
      if (['MBI','SPJ','PNBE'].includes(st.id)) {
        const path = st.side ? turnedPath(line,st.s,turnShift(st)) : line;
        const frame = frameAt(path,st.s,0,-.39), cars = [];
        forecourt(frame,st.id,stationMaterials(),cars,false);
        assert.ok(cars.some(v => v.type==='auto'));
        for (const car of cars) {
          const local = frame.worldToLocal(new THREE.Vector3(car.x,car.y,car.z));
          assert.ok(local.z < -30 && local.z > -45 && Math.abs(local.y)<.01,st.id);
        }
        const cam = new THREE.PerspectiveCamera();
        const rig = new CameraRig(cam,{style:{},addEventListener(){},removeEventListener(){}});
        const train = {length:100,vehicles:[{}],headWorld:v=>line.world(st.s,0,2,v)};
        rig.setMode('entrance');
        rig.update(.1,{path:line,train,sHead:st.s,heading:line.at(st.s,{}).h,platforms:[st]});
        assert.ok(frame.worldToLocal(cam.position.clone()).z < -45,'street side at '+st.id);
        assert.ok(rig.look.distanceTo(path.world(st.s,-28,4.2))<.01,'entrance focus at '+st.id);
        rig.dispose();
      }
      if (st.id==='SPJ') {
        const sign = st.side ? -1 : 1;
        junction.push([-240,0,240].flatMap(s => [0,28.6,57.2].map(d => {
          const a = line.world(st.s+sign*s,st.side ? 57.2-d : d);
          return locationAt(route.real,a.x,a.z);
        })));
      }
      for (const [a,b,c,d] of st.bihar?.lots || []) {
        assert.ok(a<b && c<d && c>st.plats.at(-1).b,st.id);
      }
      const scene = buildStation(line,st,route.region,st.index+1);
      assert.ok(scene.group.children.length > 0);
      count++;
      if (!st.bihar) continue;
      const bridges = stationBridges(st,route.region), gap = bridgeGap(getStationIdentity(st),0.8);
      assert.equal(new Set(bridges).size, st.bihar.bridges.length, st.id);
      for (const platform of st.plats) {
        const runs = shelterRuns(st,platform,bridges,gap);
        assert.ok(runs.length, st.id);
        for (const [a,b] of runs) {
          assert.ok(a >= st.s0 && b <= st.s1 && b > a, st.id);
          assert.ok(bridges.every(s => a >= s+gap || b <= s-gap),st.id);
        }
      }
    }
  }
  assert.equal(junction.length,2);
  for (let i=0;i<junction[0].length;i++) {
    const [lat,lon]=junction[0][i], [lat2,lon2]=junction[1][i];
    assert.ok(Math.hypot((lat2-lat)*110650,(lon2-lon)*100000)<.65,'SPJ tracks must coincide');
  }
  console.log('Verified',count,'Bihar station builds, yard clearance and both directions at Samastipur.');
}
// What is announced as passing passes: where the train is not booked to call, the voice says "will pass" only when the road through the
// station is promised, and then no signal may stop the train there any more (Session.watchSignalStop, TrainTrafficManager.through).
if (mine(1)) {
  const { readFileSync } = await import('node:fs'), { REAL } = await import(pathToFileURL(path.join(wwwDir, 'js/data/real/lines.js')).href), { decodeLine } = await import('../www/js/world/corridor.js'), { Session } = await import('../www/js/game/session.js');
  let said = 0, called = 0; for (const [id, traffic] of [['r_mithila', 'normal'], ['r_mithila', 'busy'], ['r_tirhut', 'busy']]) {
    const route = REAL[id]; route.line = decodeLine(route.real, JSON.parse(readFileSync(path.join(wwwDir, 'assets/real', route.real, 'line.json'), 'utf8')).line); const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), S = L.stations, to = S.length - 1;
    const ses = Object.assign(Object.create(Session.prototype), { skipped: new Set(), o: { traffic }, service: null, scheduledMode: false, required: [to], fromIdx: 0, toIdx: to, s: Math.max(485, S[0].stop), prevS: S[0].stop, clock: 36000, elapsed: 0, departAt: 6, stations: S, attract: false, stopState: new Map(), mustStop: () => false, phys: { v: 0 }, consist: { formation: { id: 'lhbmail', name: 'Test' } }, tr: { vmax: 130 }, train: { length: 480 }, flash() {}, app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } }, world: { route, path: P, layout: L, net, lite: false } });
    let tm; Object.defineProperty(ses, 'traffic', { get: () => tm }); ses.trainLimit = () => Math.min(route.lineSpeed, 130, tm ? tm.player.secLimitAt(ses.s) : 130, ...L.limits.filter((l) => l.s1 > ses.s - 480 && l.s0 < ses.s).map((l) => l.v)); tm = new TrainTrafficManager(ses, { traffic });
    const word = new Map(); for (let t = 0; t < 1500; t += 0.5) { tm.fastForward(0.5, 0.25, true); const i = S.findIndex((q, j) => j > 0 && j < to && ses.s > q.s0 - 900 && ses.s < q.s1 + 60); if (i < 0) continue; ses.watchSignalStop(); if (!word.has(i) && (ses.signalStop === i || tm.through(i))) { word.set(i, ses.signalStop === i ? 'stop' : 'pass'); word.get(i) === 'pass' ? said++ : called++; } if (tm.pv < 0.3 && word.get(i) === 'pass') throw new Error(`${id} (${traffic}): announced as passing ${S[i].name}, but the train stands there (${tm.player.reason || 'no reason'})`); }
  }
  if (said < 12) throw new Error('only ' + said + ' stations were announced as passed, the check says nothing'); console.log(`20. ${said} stations announced as passed were passed without a stop, ${called} signal stops were announced as such.`);
}
// A booked stop off the mark: past the board, short of it, or run through to the starter. The halt must count, the starter must open
// within a minute of standing, and the time shown beside the red signal must run down, never stand still (Sona waited at "~0:50" for ever).
if (mine(3)) {
  const { ROUTES } = await import('../www/js/world/route.js'), { Session } = await import('../www/js/game/session.js'), { planStop, readFormation, STOP_CONFIG } = await import('../www/js/game/stopping.js'), { buildConsist } = await import('../www/js/trains/database.js'), sets = ['vb', 'memu'].map((id) => { const b = buildConsist(id); return [b, readFormation(b.vehicles)]; }); let n = 0, lost = 0, longest = 0;
  for (const route of [ROUTES.konkan, ROUTES.punjab, synthesizeCorridorRoute({ fromCode: 'SVDK', toCode: 'SINA', stopCodes: ['SVDK', 'REAI', 'BAHL', 'SINA'] })]) for (const [how, off] of [['past', 11.4], ['short', -25], ['reverse', 11.4], ['missed', 1e4], ['good', 0]]) for (const traffic of ['off', 'busy']) {
    const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), at = 1, said = [], [built, f] = sets[how === 'missed' ? 1 : 0]; // only a short train can leave the board far behind and still stand before the starter
    const S = L.stations.map((st) => { const plan = planStop(st, f); return { ...st, plan, stop: plan.target }; }), to = S.length - 1, st = S[at]; if (how === 'past' && st.stop + 12 > st.s1) continue;
    const ses = Object.assign(Object.create(Session.prototype), { skipped: new Set(), o: { traffic }, service: null, scheduledMode: true, required: [at, to], fromIdx: 0, toIdx: to, s: S[0].stop, prevS: S[0].stop, clock: 36000, elapsed: 0, departAt: 6, stations: S, layout: L, stopConfig: STOP_CONFIG, attract: false, stopState: new Map(), toast: [], violations: [], controls: { throttle: 0, reverser: how === 'reverse' ? -1 : 1, eb: how === 'past' },
      phys: { v: 0, tr: built.traction, brakeApplied: 1 }, consist: { formation: { id: 'vb', name: 'Test' } }, tr: { vmax: 130 }, train: { length: f.length, lat: () => 0, vehicles: built.vehicles }, guide: { update() {}, clear() {} }, flash(t) { said.push(t); this.toast.push({ text: t }); }, app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {}, data: { settings: {} } }, audio: { announce() {}, whistle() {} } }, world: { route, path: P, layout: L, net, lite: false, stations: new Map() } });
    const tm = ses.traffic = new TrainTrafficManager(ses, { traffic }); ses.train.lat = (s) => tm.player.latAt(s); ses.trainLimit = () => Math.min(route.lineSpeed, 110);
    const goal = Math.min(st.stop + off, st.s1 + 14); let stood = -1, seen = null, still = 0, open = -1;
    for (let t = 0; t < 1800 && open < 0; t += 0.25) {
      const ns = tm.player.nextSignal(), red = ns && (ns.sig.aspect === 'R' ? ns.dist : ns.sig.aspect === 'Y' ? ns.dist + 500 : 1e9), rest = Math.min(goal - ses.s, (red ?? 1e9) - 12), v = Math.min(ses.trainLimit() / 3.6, ses.phys.v + 0.12, Math.sqrt(Math.max(0, 0.9 * rest)));
      ses.phys.v = rest < 0.02 ? 0 : v; ses.prevS = ses.s; ses.s += Math.min(ses.phys.v * 0.25, Math.max(0, rest)); tm.fastForward(0.25, 0.25); ses.updateGuidance(0.25, 0, 1, 110); ses.watchMissed(st, at);
      if (stood < 0 && ses.phys.v === 0 && goal - ses.s < 0.05) stood = t; if (stood < 0) continue;
      const sg = tm.player.nextSignal()?.sig; if (!sg || sg.aspect !== 'R') { open = t - stood; break; }
      const eta = tm.info().clearEta ?? null; still = eta !== null && eta === seen ? still + 0.25 : 0; seen = eta; if (still > 3) throw new Error(`${route.id} ${how}: the time beside the red signal stands still at ${eta} s`);
      if (t - stood > 75) break;
    }
    const lim = how === 'reverse' ? 72 : 60; if (stood < 0 || open < 0 || open > lim) throw new Error(`${route.id} ${how} ${traffic}: starter ${stood < 0 ? 'never reached' : 'still red ' + (open < 0 ? 'after 75' : open) + ' s after the stop'} · ${said.join(' | ')}`);
    const ss = ses.stopState.get(at); const gone = how === 'missed' && !ss; if (gone) lost++; if (gone ? ses.violations.length !== 1 : !ss?.done || (how === 'good' && !st.plan.short) !== ss.points > 0 || ses.violations.length) throw new Error(`${route.id} ${how}: wrong account of the stop ${JSON.stringify(ss)} ${ses.violations.length}`);
    n++; longest = Math.max(longest, open); tm.dispose();
  }
  if (!lost) throw new Error('no stop was missed, the check says nothing'); console.log(`22. ${n} booked stops off the board: ${n - lost} halts counted, ${lost} missed, every starter opened, after ${longest} s at the most.`);
}
// 23. Something holds every wire: a mast, a portal, a bridge or a tunnel, on all classic lines and up to Shimla (Sona found places without a pole).
// Every yard of all lines is checked by audit-wires.mjs
if (mine(2)) {
  const { ROUTES } = await import(pathToFileURL(path.join(wwwDir, 'js/world/route.js')).href); let all = 0, bad = 0;
  for (const route of [...Object.values(ROUTES), ...[['KLK', 'SML'], ['NDLS', 'KLK'], ['ASR', 'NDLS']].map(([fromCode, toCode]) => synthesizeCorridorRoute({ fromCode, toCode }))]) {
    const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout); if (!net.wire) throw new Error(`${route.id}: no overhead line`); let n = 0, free = 0, posts = 0;
    const held = (s) => (route.tunnels || []).some((t) => s > t.s0 - 2 && s < t.s1 + 2) || route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 2);
    for (const t of net.graph.sections) if (t.line && t.kind !== 'siding' && !t.turnout) for (let k = Math.ceil(Math.max(t.s0, net.lo) / 45); k * 45 <= Math.min(t.s1, net.hi); k++) { const s = k * 45; n++; if (!net.portalAt(k) && !held(s) && !net.mastSide(s, t.d(s), t)) free++; }
    for (const st of layout.stations) for (const [s, d] of net.platformPosts(st)) { posts++; for (const t of net.graph.at(s)) if (s >= t.s0 && s <= t.s1 && Math.abs(t.d(s) - d) < 2.5) throw new Error(`${route.id} ${st.id}: a mast stands in the track at ${s | 0}, ${d}`); }
    all += n; bad += free; if (!n || free > n * 0.002) throw new Error(`${route.id}: ${free} of ${n} supports of the overhead line are missing`);
  }
  console.log(`23. ${all - bad} of ${all} supports of the overhead line stand, none of them in a track.`);
}
// 24. No road hangs in the air or lies under the grass: highways beside the line and roads over gates of the classic lines (Sona saw one in the sky at Koti).
// All other lines: node scripts/audit-highways.mjs
if (mine(0)) {
  const { spawnSync } = await import('node:child_process'), { ROUTES } = await import(pathToFileURL(path.join(wwwDir, 'js/world/route.js')).href);
  const r = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('./audit-highways.mjs', import.meta.url)), ...Object.keys(ROUTES)], { encoding: 'utf8' }); if (r.status !== 0) throw new Error('a road is not on the land: ' + r.stdout + r.stderr);
  console.log('24. ' + r.stdout.trim().split('\n').at(-1) + '.');
}
// 25. No signal, no points and no station in a tunnel (Sona, 31 Dec 2026), on every line; a long bridge in lengths has no gap; the Chenab bridge stands on both slopes
if (mine(1)) {
  const { ROUTES } = await import('../www/js/world/route.js'), { REAL } = await import('../www/js/data/real/lines.js'), { chenabWorks } = await import('../www/js/world/chenab.js'); let holes = 0, checked = 0;
  const made = [['NDLS', 'SINA'], ['CSMT', 'PUNE'], ['KLK', 'SML']].map(([a, b]) => { const c = planJourney(a, b); return synthesizeCorridorRoute({ fromCode: a, toCode: b, stopCodes: c?.stops?.map?.((q) => q.code || q) || [a, b] }); }).filter(Boolean);
  for (const route of [...Object.values(REAL), ...Object.values(ROUTES).filter((r) => !r.real), ...made]) { if (!route.tunnels?.length) continue; const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L); holes += route.tunnels.length;
    for (const g of [...net.signals, ...L.signals]) { checked++; const t = route.tunnels.find((t) => g.s > t.s0 - 14 && g.s < t.s1 + 14); if (t) throw new Error(`${route.id}: signal at ${Math.round(g.s)} in the tunnel ${Math.round(t.s0)} to ${Math.round(t.s1)}`); }
    for (const r of net.stations) for (const t of route.tunnels) if (t.s1 > r.st.s0 && t.s0 < r.st.s1) throw new Error(`${route.id}: ${r.st.name} lies in a tunnel`); }
  for (const route of Object.values(REAL)) route.bridges.forEach((b, i) => { const n = route.bridges[i + 1]; if (b.more && Math.abs(b.s + b.len / 2 - n.s + n.len / 2) > 0.6) throw new Error(`${route.id}: gap in the bridge at ${b.s}`); });
  const c = REAL.r_kashmir.bridges.find((b) => b.type === 'chenab'); if (!c || c.arch - 412 < c.s - c.len / 2 - 6 || c.arch + 412 > c.s + c.len / 2 || chenabWorks(REAL.r_kashmir.bridges).length !== 2) throw new Error('the Chenab bridge has lost its arch');
  { const { anjiWorks } = await import('../www/js/world/anji.js'), R = REAL.r_kashmir, a = R.bridges.find((b) => b.type === 'anji'), P = new Path(R), L = buildLayout(R, P), net = new RailwayNetworkManager(R, P, L); if (!a) throw new Error('the Anji Khad bridge is gone'); for (const [x, y] of anjiWorks(R.bridges)) if (x < a.s - a.len / 2 - 12 || y > a.s + a.len / 2 + 12) throw new Error('concrete of the Anji Khad bridge stands beside the bridge'); for (const t of net.graph.sections) if (Math.min(t.s1, a.s + 100) > Math.max(t.s0, a.s - a.len / 2)) for (let s = Math.max(t.s0, a.s - a.len / 2); s <= Math.min(t.s1, a.s + 100); s += 5) if (t.d(s) > 2 || t.d(s) < -1) throw new Error(`a second track runs through the tower of the Anji Khad bridge at ${s | 0}`); }
  if (holes < 100 || checked < 300) throw new Error('too few tunnels looked at'); console.log(`25. ${holes} tunnels, ${checked} signals: none of them stands in a tunnel.`);
}
// 26. The B28 test train (Sona, 31 Dec 2026): 500 km/h within 12 seconds, a full brake or E-STOP stands it still at once, and at that
// speed it meets no signal at danger, no other train and no gap in its road, on lines of every kind
if (mine(3)) {
  const { TrainPhysics } = await import('../www/js/game/train.js'), { buildConsist } = await import('../www/js/trains/database.js'), { ROUTES } = await import('../www/js/world/route.js'), { REAL } = await import('../www/js/data/real/lines.js'), { Session } = await import('../www/js/game/session.js'), { readFileSync } = await import('node:fs'), { decodeLine } = await import('../www/js/world/corridor.js');
  const set = buildConsist('b28', {}); if (set.vehicles.length !== 8 || !set.traction.test || Math.abs(set.length - 202) > 3) throw new Error('the B28 has not its eight cars of 202 m');
  const ph = new TrainPhysics(set.traction, set.mass); let t = 0; ph.throttle = 1; while (ph.v * 3.6 < 499.5 && t < 30) { ph.step(1 / 60, 0.027, 0.5); t += 1 / 60; } if (t > 12 || ph.v * 3.6 > 500.01) throw new Error(`the B28 needs ${t.toFixed(1)} s to 500 km/h`);
  for (const how of ['brake', 'eb']) { ph.v = 138; ph.brake = how === 'brake' ? 1 : 0; ph.eb = how === 'eb'; ph.step(1 / 60, -0.027, 0.5); if (ph.v !== 0) throw new Error('no instant stop with ' + how); } ph.brake = 0; ph.eb = false; ph.throttle = 0.2; for (let i = 0; i < 300; i++) ph.step(1 / 60, 0, 1); if (Math.abs(ph.v * 3.6 - 100) > 0.5) throw new Error('a fifth of the power lever is not 100 km/h');
  const usual = new TrainPhysics(buildConsist('lhbmail', { loco: 'wap7' }).traction, 1100); usual.v = 30; usual.eb = true; usual.step(1 / 60, 0, 1); if (usual.v < 29) throw new Error('the instant stop has reached the other trains');
  const net0 = planJourney('NDLS', 'LKO'), made = synthesizeCorridorRoute({ fromCode: 'NDLS', toCode: 'LKO', stopCodes: net0?.stops?.map?.((q) => q.code || q) || ['NDLS', 'LKO'] }), kashmir = REAL.r_kashmir; kashmir.line = decodeLine(kashmir.real, JSON.parse(readFileSync(path.join(wwwDir, 'assets/real', kashmir.real, 'line.json'), 'utf8')).line);
  let km = 0, met = 0; for (const [route, traffic] of [[ROUTES.punjab, 'busy'], [ROUTES.konkan || Object.values(ROUTES)[2], 'busy'], [kashmir, 'normal'], [made, 'busy']]) {
    const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), S = L.stations, to = S.length - 1, len = 202;
    const ses = Object.assign(Object.create(Session.prototype), { test: true, skipped: new Set(), o: { traffic }, service: null, scheduledMode: false, required: [to], fromIdx: 0, toIdx: to, s: Math.max(len + 5, S[0].stop), prevS: S[0].stop, clock: 36000, elapsed: 0, departAt: 0, stations: S, attract: false, stopState: new Map(), mustStop: () => false, phys: { v: 0 }, consist: { formation: { id: 'b28', name: 'Test' } }, tr: set.traction, train: { length: len }, flash() {}, app: { camera: { position: new THREE.Vector3() }, scene: new THREE.Scene(), save: { settings: {} }, audio: { announce() {} } }, world: { route, path: P, layout: L, net, lite: false } });
    let tm; Object.defineProperty(ses, 'traffic', { get: () => tm }); tm = new TrainTrafficManager(ses, { traffic }); const pl = tm.player, s0 = ses.s, end = Math.min(S[to].stop - 300, s0 + 60000), h = 1 / 10; let v = 0; for (let i = 0; i < 4; i++) { ses.elapsed += h; tm.update(h); }
    for (let t = 0; ses.s < end; t += h) {
      v = Math.min(500 / 3.6, v + 16 * h); ses.phys.v = v; const a = ses.s; ses.prevS = a; ses.s = Math.min(end, a + v * h); ses.elapsed += h; ses.clock += h; const over = tm.update(h);
      for (const g of over || []) if (g.passAspect === 'R') throw new Error(`${route.id}: the B28 ran past signal ${g.number} at danger at ${Math.round(ses.s)}`);
      for (const x of tm.ai) if (x !== pl && pl.path.some((c) => c.occ.has(x.id)) && pl.path.slice(0, 3).some((c) => c.occ.has(x.id) && c.occ.has(pl.id))) met++;
      if (met) throw new Error(`${route.id}: another train on the road of the B28 at ${Math.round(ses.s)}`); if ((pl.pathEndS() - pl.head) < 400 && end - ses.s > 700) throw new Error(`${route.id}: only ${Math.round(pl.pathEndS() - pl.head)} m of road before the B28 at ${Math.round(ses.s)} (${pl.reason || 'no reason'})`);
    } km += (end - s0) / 1000; tm.dispose?.();
  }
  console.log(`26. The B28 reaches 500 km/h in ${t.toFixed(1)} s, stops at once, and had a clear road for ${km.toFixed(0)} km on four lines.`);
}
// 27. The people of the character pack: the baked files belong to the present pack, their shapes are whole, and they move like the originals
if (mine(2)) { const { checkPeople } = await import('./people/check.mjs'); console.log('27. ' + await checkPeople()); }
// 28. The mapped towns of the classic lines and the network are really built, streets and all (31 Dec 2026: a call only the real lines had stopped every classic drive).
// All 392 stations: node scripts/audit-towns.mjs
if (mine(1)) {
  const { spawnSync } = await import('node:child_process'), r = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('./audit-towns.mjs', import.meta.url)), 'LNL', 'MAO', 'UMB', 'SML', 'HWH'], { encoding: 'utf8' });
  if (r.status !== 0 || !/^5 stations/m.test(r.stdout)) throw new Error('a town cannot be built: ' + r.stdout.slice(-1500) + r.stderr); console.log('28. ' + r.stdout.match(/^5 stations.*?houses/m)[0] + ' of mapped towns built.');
}
// 29. The daily challenge of the main menu is whole on every day (1 Jan 2027: a negative number gave no weather, and the menu did not open)
if (mine(1)) {
  const { dailyChallenge } = await import('../www/js/game/missions.js'), { WEATHER } = await import('../www/js/world/sky.js'), { ROUTES } = await import('../www/js/world/route.js'), seen = new Set(); let days = 0;
  for (let i = 0; i < 366 * 12; i++) { const d = new Date(2026, 0, 1 + i, 12); for (const rank of [0, 1, 2, 3, 4, 5]) { const c = dailyChallenge({ rank }, d); if (!WEATHER[c.weather] || !c.mission?.title || !ROUTES[c.mission.route]) throw new Error('no daily challenge on ' + c.key + ' for rank ' + rank); seen.add(c.weather); } days++; }
  if (seen.size < 4) throw new Error('some weather never comes'); console.log(`29. The daily challenge is whole on all of ${days} days.`);
}
// 30. Far from where a line begins the track is as exact as at its start (1 Jan 2027: at Howrah, 490 km down the line, the wires were black and the sleepers bent):
// the zero point can be moved along the line, and the land stays the same. Wires have sound normals even where they have no breadth
if (mine(1)) {
  const { tuber, wireGeo } = await import('../www/js/world/track.js'), { Ground } = await import('../www/js/world/terrain.js'), route = synthesizeCorridorRoute({ fromCode: 'NDLS', toCode: 'HWH' }), A = new Path(route), B = new Path(route), G = [A, B].map((p) => { const L = buildLayout(route, p); return new Ground(route, p, L, new RailwayNetworkManager(route, p, L)); }); let n = 0;
  for (const f of [0.999, 0.5, 0.2]) { const at = A.length * f; B.centre(at); const q = B.at(at, {}); if (Math.hypot(q.x, q.z) > 3500) throw new Error('the zero point did not come along'); for (let k = 0; k < 40; k++) { const s = Math.max(10, at - 900 + k * 37), d = (k % 9 - 4) * 61 + 7, a = A.world(s, d, 0), b = B.world(s, d, 0), h = G[0].height(s, d) - G[1].height(s, d); if (Math.hypot(a.x - b.x - B.ox, a.z - b.z - B.oz) > 1e-5 || Math.abs(h) > 1e-3) throw new Error(`the land changes with the zero point at ${Math.round(s)}: ${h}`); n++; } }
  const P = A.world(A.length - 50, 0, 7), o = { pos: [], idx: [] }; tuber(o)([new THREE.Vector3(P.x, P.y, P.z), new THREE.Vector3(P.x + 0.3, P.y, P.z + 5)], 0.005, [0, 1]); const N = wireGeo(o).attributes.normal; for (let i = 0; i < N.count; i++) if (!(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) > 0.9)) throw new Error('a wire without a normal');
  console.log(`30. The zero point goes along the line, the land stays the same at ${n} places; wires are sound ${(Math.hypot(P.x, P.z) / 1000).toFixed(0)} km from it.`);
}
// 31. Real rivers and canals pass below the railway beside the mapped stations (1 Jan 2027: at 75 stations the water stopped at the track, without a bridge):
// each has its bridge clear of the points, open water on both sides, and the same place each time the line is laid out. All lines: node scripts/audit-streams.mjs
if (mine(3)) {
  const { readFileSync } = await import('node:fs'), { loadTowns } = await import('../www/js/world/townMap.js'), { Ground } = await import('../www/js/world/terrain.js'), { Yards } = await import('../www/js/world/yardTracks.js'), { crossing, streamLevel } = await import('../www/js/world/waterways.js'), { dressBridges } = await import('../www/js/world/bridgeLayout.js'), read = async (n) => JSON.parse(readFileSync(path.join(wwwDir, 'assets/real/towns', n + '.json'), 'utf8')); let n = 0;
  for (const [route, want] of [[synthesizeCorridorRoute({ fromCode: 'DDU', toCode: 'KIUL' }), 'BXR ARA KWR LKR'], [synthesizeCorridorRoute({ fromCode: 'BZA', toCode: 'MAS' }), 'BZA NLR'], [(await import('../www/js/world/route.js')).ROUTES.konkan, 'KKW']]) {
    await loadTowns(route, read); const P = new Path(route), L = buildLayout(route, P), net = new RailwayNetworkManager(route, P, L), own = route.bridges.filter((b) => b.own), ground = new Ground(route, P, L, net); ground.yards = net.yards = new Yards(P, net);
    for (const c of want.split(' ')) if (!own.some((b) => b.at === c)) throw new Error('no bridge over the river at ' + c); dressBridges(route, () => route.region);
    for (const b of own) { n++;
      for (const st of L.stations) if (b.s + b.len / 2 > st.s0 - 95 - st.yardLead - st.ladder && b.s - b.len / 2 < st.s1 + 110 + st.ladder) throw new Error(`the bridge at ${b.at} lies in the points of ${st.name}`);
      for (const o of route.bridges) if (o !== b && Math.abs(o.s - b.s) < (o.len + b.len) / 2 + 20) throw new Error('two bridges in one place at ' + b.at);
      ground.fall(b); for (const d of [-300, -120, -30, 30, 120, 300]) { const y = streamLevel(b, d, P); if (y !== null && ground.height(crossing(b, d).center, d) > y - 0.5) throw new Error(`the river at ${b.at} lies under the land, ${d} m beside the track`); } }
    const was = own.map((b) => b.s).join(); buildLayout(route, P); if (was !== route.bridges.filter((b) => b.own).map((b) => b.s).join()) throw new Error('the rivers move when the line is laid out again');
  }
  console.log(`31. ${n} real rivers and canals have their bridge, clear of the points and open on both sides.`);
}
if (PART === undefined) console.log('ALL TESTS PASSED!');
