import { sampleRoad } from './roadRibbon.js';
import { planRivers, nearWater, riverChunk, crossingWater, crossing, wayOf } from './waterways.js';
import {planTurn,sampleTurn} from './TownTurn.js';
import {localClimate,weatherAt} from './env/RegionalClimate.js';
import {strawTone} from './nature.js';
// World manager: streams 200 m chunks around the train (terrain, track, OHE, vegetation, villages,
// roads, stations, signals, crossings, bridges, tunnels, landmarks), plus sky, traffic and birds.
import { THREE, V3, PI, rng, canvasTex, lerp, clamp, smooth } from '../lib/util.js';
import { ROUTES, Path, buildLayout, biomeWeightsAt, dominantRegionAt, resolveRoute } from './route.js';
import { RealLand, RealGround, realData, realGround } from './real.js';
import { levelCrossing, gatePlan, gateHas, BOOM } from './gates.js';
import { ribbonGeometry } from './roadRibbon.js';
import { greatBridgeGen } from './greatBridges.js';
import { railBridgeGen } from './railBridge.js';
import { dressBridges, openDeck } from './bridgeLayout.js';
import { Ground, terrainChunkGen, REGION_CFG, coastalShoreDist } from './terrain.js';
import { initTrackMaterials, trackChunk, netTrackGen } from './track.js';
import { RailwayNetworkManager, LINE_D, offsetPath } from '../rail/network.js';
import { LINE_DS, leftReach, ownStation } from './stationTracks.js';
import { bakeStatic, bakeStaticGen } from '../lib/bake.js';
const bakeIt = (grp, w, tag) => { const r = bakeStatic(grp); (w.bakeLog ||= []).push([tag, r.before, r.after]); grp.name = tag; return grp; };
import { initPrefabs, groundTexture, PREFAB, VC, shared } from './props.js';
import { setTreeRenderer, NIGHT_U } from './nature.js';
import { wantTrees, photographTrees } from './treePictures.js';
import { buildStationGen, stationMaterials, stationLand } from './station.js';
import { houseNight } from './houseKit.js';
import { hallNight } from './hall.js';
import { realYardGen } from './realYard.js';
import { Fleet, model, INFO, paintFor, setParkFar, setVehicleLite } from './vehicles.js';
import { setMode , setCreatureLite } from './creatures.js';
import { CAST } from './folk.js';
import { View, NearTies, Panorama } from './cull.js';
import { buildSignal, buildBoard, crossingRows, buildVillage, buildVillageGen, buildLandmark, vegetationGen, roadChunk, roadDAt, highwayRows, crossRoadY, featureMats, tracksideChunk, farWoods, treesOf, buildWaterfall, canalChunk, roadBridge } from './features.js';
import { SkySystem, AIR, TIMES } from './sky.js';
import { buildRegionalEnvironmentChunk } from './env/EnvironmentStreamingManager.js';
import { planPits, pitGen, onPit } from './colliery.js';
import { planSights, sightGen, onSight } from './sights.js';
import { blendedFogDensityFor } from './env/WeatherManager.js';
import { STATION_GEO, enu, distKm, solarPosition } from '../data/geo.js';
import { getStation } from '../data/StationDatabase.js';
import { upgradeGround, cloudShade, detailChunk, updateCover, SHADE_BOX, initTrees, fieldAt, WET } from './nature.js';
import { TREE_LOD, COVER_K } from './foliage.js';
import { TRACK_MAT, STONE } from './track.js';
import { buildTunnelGen, tunnelLook, setLamps, roomOf, TUNNEL_OUT } from './tunnel.js';
import { horizonMesh } from './horizon.js';
import { Splash } from './splash.js';
import { linesideGen } from './lineside.js';
import { Walls } from './walls.js';
import { Wild } from './wild.js';
import { buildTown, buildOSM, osmLoad } from './city.js';
import { prepareFacades, careFacades } from './facades.js';
import { villageKind, routeScripts } from './cityStyles.js';
import { cityDepth } from './cityPlan.js';
import { PAINT } from './surface.js';
import { greenAt } from './lush.js';
import { TownLand } from './townLand.js';
import { Yards } from './yardTracks.js';
import { townMapAt } from './townMap.js';
import { buildSuburb } from './suburb.js';
import { ductGen } from './duct.js';
import { flyoverPose, raisedPose, cityR0, flyoverFoot } from './flyover.js';
import { setInteriorLights } from '../lib/materials.js';
import { Walkers, Smoke, Birds as LifeBirds, crowd, dressPerson, dressAnimal, personKind, bodyFor, MODE, HUMAN_KINDS, NIGHT, trainSeg } from './life.js';

export const CH = 200;
const SOLID = new Set(['civic', 'office', 'colonial', 'haveli', 'row', 'builder', 'apt', 'bari']), HOUSE = [0, 0, 0, 0, 0, 0]; // houses that fill their plot from wall to wall
export class World {
  constructor(scene, renderer, routeId, begin = null) { // begin: where along the line the drive begins (station or metres)
    this.scene = scene; this.route = resolveRoute(routeId); this.path = new Path(this.route); if (begin) this.path.centre(begin.s ?? this.route.stations[begin.from]?.s ?? 0);
    this.layout = buildLayout(this.route, this.path); this.net = new RailwayNetworkManager(this.route, this.path, this.layout); this.yards = this.net.yards = new Yards(this.path, this.net); /* sidings, see yardTracks.js */ { const D = realData(this.route); this.land = this.route.land = D ? new RealLand(D, this.route, this.path, this.layout, this.net) : null; } this.ground = this.route.real ? new RealGround(this.route, this.path, this.layout, this.net, this.land) : new Ground(this.route, this.path, this.layout, this.net);
    this.openDecks = dressBridges(this.route, (s) => (this.route.biomes?.length ? dominantRegionAt(this.route, s) : this.route.region)).filter(openDeck);
    setLamps(this.route, this.layout.stations, (s) => (this.route.biomes?.length ? dominantRegionAt(this.route, s) : this.route.region));
    const lite = ['mobile', 'low'].includes((window.__gfx || {}).preset); this.lite = lite; this.gfx = window.__gfx || { veg: 1, shadows: 'high', preset: 'high', weather: 'full' }; this.ground.lite=lite; this.ground.yards = this.yards;
    initPrefabs(lite); initTrackMaterials(lite); setCreatureLite(lite); setVehicleLite(lite); stationMaterials();
    this.region = this.route.region; this.townLand = this.route._maps && this.route._maps.length ? new TownLand(this) : null; /* stations as they are on the map */ this.walls = new Walls(this);
    this.month=new Date().getMonth()+1;
    this.groundMat = upgradeGround(new THREE.MeshStandardMaterial({ map: groundTexture(this.land ? 'ghats' : this.region), vertexColors: true, roughness: 1 }), this.land ? 'ghats' : this.region, this.region); if (this.land) { this.land.mat = realGround(this.groundMat, this.land); this.land.lite = lite; }
    setTreeRenderer(renderer); wantTrees(treesOf(this.route, this.region, this.layout.stations)); prepareFacades({ lite, renderer, scripts: routeScripts(this.layout.stations, (st) => dominantRegionAt(this.route, st.s)) }); this.detail = new Map(); this.gfx = window.__gfx || { veg: 1, shadows: 'high', preset: 'high', weather: 'full' }; this.quality = this.gfx.veg >= 0.9 ? 'high' : this.gfx.veg >= 0.5 ? 'medium' : 'low'; this.drawBehind = 500; this.drawAhead = 1700; this.weatherFx = this.gfx.weather;
    CAST.enter(this, { shadows: !lite && this.gfx.shadows !== 'off' && this.gfx.shadows !== 'low', reach: { mobile: 0, low: 0, medium: 8, ultra: 16 }[this.gfx.preset] ?? 11 }); /* the people of the character pack */ this.root = new THREE.Group(); scene.add(this.root); if (this.land) this.root.add(this.land.group); if (this.townLand) this.root.add(this.townLand.group);
    this.sky = new SkySystem(scene, renderer, this.region); if (this.land) this.land.uni.uSunW = this.sky.uni.sunDir;
    this.chunks = new Map(); this.signals = new Map(); this.crossings = new Map(); this.stations = new Map(); this.anim = [];
    this.horizon = this.makeHorizon();
    if (this.horizons) { for (const hm of Object.values(this.horizons)) scene.add(hm); }
    else if (this.horizon) scene.add(this.horizon);
    this.renderer = renderer; this.wind = new V3(1.4, 0, 0.5); this.roadMat = () => featureMats().road;
    this.towns = new Map(); this.osm = {}; this.townZones = this.layout.stations.map((st) => st.zone); // see cityPlan.js
    // a city goes up piece by piece: the old town round the station, then the suburbs, four or five blocks at a time
    this.townParts = this.route.real ? [] : this.townZones.flatMap((z) => { if (z.map) return []; const i = z.st.index, out = [{ id: i, zone: z, s0: z.c0, s1: z.c1, core: true }]; z.cross.forEach((list, e) => { for (let k = 0; k < list.length - 1; k += 4) { const c = list.slice(k, k + 5); if (c.length > 1) out.push({ id: `${i}s${e}${k}`, zone: z, s0: c[0][0], s1: c.at(-1)[0], cross: c, seed: i * 911 + e * 77 + k * 13 + 3 }); } }); return out; });
    this.hubs = this.townZones.map((z) => { const g = new THREE.Group(); g.userData = { roads: [], turns: new Set(), junctions: [], centerS: z.st.s, activity: 1, zone: z }; this.root.add(g); return g; }); // what the traffic knows of each city
    // from some of the big canals of the plains a distributary leaves and runs beside the line for a couple of km
    this.canals = [];
    if (!this.route.real && (this.region === 'punjab' || this.region === 'gangetic' || this.region === 'grand')) for (const br of this.route.bridges) if (br.type === 'canal') {
      const W = wayOf(br), q = Math.round(br.s / 50); if (W && (!W.paved || q % 5 > 2)) continue;
      const d = -38, { center: c0, width: w0 } = crossing(br, d), a = c0 + w0 + 16, b = Math.min(br.s + 900 + (q * 7) % 9 * 210, this.path.length - 50), gaps = [];
      for (const z of this.townZones) gaps.push([z.s0 - 40, z.s1 + 40]);
      for (const c of this.route.crossings) gaps.push([c - 14, c + 14]);
      for (const [ra, rb, rd] of this.route.roads) if (Math.abs(rd - d) < 14) gaps.push([ra - 10, rb + 10]);
      for (const o of this.route.bridges) if (o !== br) gaps.push([o.s - o.len / 2 - 20, o.s + o.len / 2 + 20]);
      if (b > a + 200) this.canals.push({ a, b, d, tint: W?.tint, gaps:gaps.sort((x,y)=>x[0]-y[0]), m: gaps.some(([p, q]) => p < a + 12 && q > a - 18) ? 0 : c0 + w0 - 1, drop: this.path.at(a, {}).y - 0.96 - (this.path.at(br.s, {}).y - br.depth + 1.3) });
    }
    this.ground.canals = this.canals;
    // Named waterfalls and extra scenic falls share one streamable model.
    const candidates = [];
    this.waterfalls = this.route.landmarks.filter(l=>l.type==='waterfall').map(l=>[l.s,Math.sign(l.d)]);
    if (!this.route.real) for (let s=3000;s<this.path.length-300;s+=450) {
      if (!['himalaya','ghats','konkan'].includes(dominantRegionAt(this.route,s))) continue;
      if (this.route.tunnels.some(t=>s>t.s0-100 && s<t.s1+100) ||
          this.route.bridges.some(br=>Math.abs(br.s-s)<br.len/2+100) ||
          this.townZones.some(z=>s>z.s0-135 && s<z.s1+135) ||
          this.route.crossings.some(c=>Math.abs(s-c)<110)) continue;
      for (const side of [1,-1]) {
        if (this.route.roads.some(([a,b,d])=>s>a-60 && s<b+60 && side*d>0 && Math.abs(roadDAt(a,b,d,s))>85)) continue;
        candidates.push([this.ground.height(s,side*195)-this.ground.height(s,side*55),s,side]);
      }
    }
    candidates.sort((x,y)=>y[0]-x[0]);
    for (const [rise,s,side] of candidates) {
      if (rise<9 || this.waterfalls.length>=4) break;
      if (this.waterfalls.every(([w])=>Math.abs(w-s)>1550)) this.waterfalls.push([s,side]);
    }
    this.ground.falls = this.waterfalls.map(([s,side])=>{
      const y = this.ground.height(s,side*88)-.65;
      return {s,side,y,height:clamp(this.ground.height(s,side*185)-y,19,36)};
    });
    this.ground.rivers = this.route.real ? [] : planRivers(this);
    this.pits = []; this.hamlets = []; this.sights = []; this.sights = planSights(this); this.hamlets = this.route.real ? [] : this.makeHamlets().filter(([hs, hd]) => this.net.nearTrack(hs, hd) > 70 && !nearWater(this.ground,hs,hd,55)); this.pits = planPits(this);
    this.geo = this.makeGeo(); if (this.geo) this.sky.geo = this.geo;
    // station towns: zones are known up front (so trees and hamlets keep out); buildings stream in near the train
    for (const st of this.layout.stations) osmLoad(this.route.id + ':' + st.id).then((d) => { if (d && !this.disposed) { this.osm[st.id] = d; if (this.towns.has(st.index)) this.disposeTown(st.index); } });
    this.traffic = new Traffic(this); this.birds = new LifeBirds(this);
    this.walkers = new Walkers(this, this.quality === 'low' ? 12 : this.quality === 'medium' ? 24 : 40);
    this.smoke = new Smoke(scene, this.quality === 'low' ? 600 : 1800); if (this.land) this.land.smoke = this.smoke;
    this.wild = new Wild(this); if (!lite) this.splash = new Splash(scene);
    this.night = false;
  }
  // Distant backdrop (horizon.js): one layered range per region, blended where regions meet.
  makeHorizon() {
    if (this.land) return null; // real mountains stand there
    if (this.route.biomes?.length) {
      this.horizons = {};
      for (const b of this.route.biomes) if (!this.horizons[b.region]) this.horizons[b.region] = this.makeHorizonMesh(b.region);
      return this.horizons[this.route.biomes[0].region];
    }
    return this.makeHorizonMesh(this.region);
  }
  makeHorizonMesh(reg) { return horizonMesh(reg, this.scene); }
  // Real-world frame: rotation theta maps the world onto true east/north so the line between the first and last
  // stations runs on its real bearing; lat/lon of the route midpoint drives the sun.
  makeGeo() {
    const sts = this.layout.stations, at = (st) => st && (STATION_GEO[st.id] || (st.lat && st.lon ? st : getStation(st.code || st.id))), a = at(sts[0]), b = at(sts[sts.length - 1]);
    if (!a || !b || !a.lat || !b.lat) return null;
    const pa = this.path.world(sts[0].s, 0, 0), pb = this.path.world(sts[sts.length - 1].s, 0, 0);
    const [e, n] = enu(b.lat, b.lon, a.lat, a.lon), real = Math.atan2(n, e), game = Math.atan2(-(pb.z - pa.z), pb.x - pa.x);
    return { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2, theta: real - game, date: new Date(), from: a, to: b, realKm: distKm(a, b) };
  }
  // small clusters of houses close to the line, every 0.5-1 km, clear of stations, bridges, tunnels and roads
  makeHamlets() {
    const r = rng(this.route.id ? this.route.id.length * 131 : 911), out = [], L = this.path.length;
    for (let s = 450; s < L - 300; s += 480 + r() * 520) {
      const d = (r() < 0.5 ? -1 : 1) * (48 + r() * 80), n = 4 + Math.floor(r() * 6);
      let bad = false;
      for (const st of this.layout.stations) if (s > st.s0 - 160 && s < st.s1 + 160) bad = true;
      for (const br of this.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + 120) bad = true;
      for (const t of this.route.tunnels || []) if (s > t.s0 - 150 && s < t.s1 + 150) bad = true;
      for (const [a, b, rd] of this.route.roads) if (s > a - 60 && s < b + 60 && Math.abs(d - rd) < 45) bad = true;
      for (const c of this.route.crossings) if (Math.abs(s - c) < 75 && Math.abs(d) < 175) bad = true; // level-crossing road
      for (const [vs, vd] of this.route.villages) if (Math.abs(s - vs) < 250 && Math.sign(vd) === Math.sign(d)) bad = true;
      for (const lm of this.route.landmarks) if (lm.type !== 'pylons' && Math.abs(s - lm.s) < 260 && Math.sign(lm.d || 1) === Math.sign(d)) bad = true;
      if (this.region === 'ghats' && Math.abs(d) > 90) bad = true;
      if (this.inTown(s, d, 0)) bad = true;
      if (coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations) > -65) bad = true;
      for (const c of this.canals) if (s > c.a - 60 && s < c.b + 60 && Math.abs(d - c.d) < 50) bad = true;
      if (!bad) out.push([s, d, n]);
    }
    return out;
  }
  avoid(s, d) {
    if (this.land && this.land.bare(s, d, false)) return true;
    if (nearWater(this.ground,s,d,7)) return true;
    for (const f of this.ground.falls) if (Math.abs(s-f.s)<17 && d*f.side>0 && d*f.side<105) return true;
    const ad = Math.abs(d);
    const T = this.route.tunnels || [], over = T.some((t) => s > t.s0 + 7 && s < t.s1 - 7);
    if (!over && (ad < 14 || this.net.nearTrack(s, d) < 14)) return true;
    for (const [vs, vd] of this.route.villages) if (Math.abs(s - vs) < 78 && Math.abs(d - vd) < 62) return true;
    for (const [hs, hd] of this.hamlets) if (Math.abs(s - hs) < 44 && Math.abs(d - hd) < 36) return true;
    if (onPit(this.pits, s, d) || onSight(this.sights, s, d, true)) return true;
    if (this.onFlyover(s, d) || this.townHas(s, d, false) || this.inTown(s, d)) return true;
    for (const c of this.canals) if (s > (c.m || c.a) && s < c.b && Math.abs(d - c.d) < 7) return true;
    for (const st of this.layout.stations) if (s > st.s0 - 60 && s < st.s1 + 60 && (this.land ? d > stationLand(st)[0] - 8 && d < stationLand(st)[1] + 6 : d > -leftReach(st) - 60 && d < Math.max(70, (st.rightMax || 9.5) + 12))) return true;
    for (const [a, b, rd] of this.route.roads) if (s > a && s < b && Math.abs(d - rd) < 9) return true;
    for (const c of this.route.crossings) if (Math.abs(s - c) < 10 || Math.abs(s - c) < 18 && ad < 28) return true;
    for (const br of this.route.bridges) if (Math.abs(s - br.s) < (br.type === 'canal' ? 12 : br.len * 0.35) && (this.land || br.type !== 'canal' || ad < 40)) return true;
    if (T.length && !over && this.ground.onCut(s, d)) return true; // the cuttings; the hill over the bore takes trees
    for (const lm of this.route.landmarks) if (lm.type === 'windmills' && Math.abs(s - lm.s) < 70 && Math.abs(d - lm.d) < 70) return true;
    if (coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations) > -42) return true;
    return false;
  }
  buildChunk(i) { const it = this.buildChunkGen(i); while (!it.next().done); }
  // Chunk construction is a generator: the streaming scheduler runs a few stages per frame within a time
  // budget, so new scenery never causes a visible hitch.
  *buildChunkGen(i) {
    const s0 = i * CH, s1 = Math.min(s0 + CH, this.path.length - 1), g = new THREE.Group(), dyn = [];
    const R = this.route, P = this.path, inside = (s) => s >= s0 && s < s1;
    this.chunks.set(i, { group: g, dyn, building: true }); this.root.add(g); if (this.townLand) yield* this.townLand.ahead(s0, s1);
    g.add(this.land ? yield* this.land.stripGen(s0, s1, this.groundMat) : yield* terrainChunkGen(this.ground, s0, s1, this.groundMat)); yield;
    { const net = this.net; net.noPortal ||= (s) => { if (!this.land) return this.onFlyover(s, 60); for (let d = -8; d < 60; d += 4) { const w = P.world(s, d, 0); if (this.land.roads.hit(w.x, w.z) < 2.5) return true; } return false; };
      const r0 = Math.max(s0, net.lo), r1 = Math.min(s1, net.hi); if (r1 - r0 > 0.5) { /* no rails beyond the buffers of a terminus */ const tc = trackChunk(P, r0, r1, { bridges: this.openDecks, electrified: net.wire, tunnels: R.tunnels || [], mastAt: (s) => net.mastSide(s, 0, net.section('L1', s)), floor: (s, d) => net.platAt(s, d) }); tc.userData.bore = true; g.add(tc); const c = P.world((s0 + s1) / 2, 0, 0); for (const o of tc.children) if (o.userData.nearOnly) (this.nearOnly ||= new Map()).set(o, [o.userData.nearAt || c, o.userData.nearOnly, i]); yield;
      const nc = yield* netTrackGen(P, r0, r1, net, { bridges: this.openDecks, electrified: net.wire, tunnels: R.tunnels || [] }); nc.userData.bore = true; g.add(nc); for (const o of nc.children) if (o.userData.nearOnly) this.nearOnly.set(o, [o.userData.nearAt || c, o.userData.nearOnly, i]); }
      yield; const yc = yield* this.yards.chunkGen(s0, s1, this.lite); if (yc) { yc.userData.bore = true; g.add(yc); for (const o of yc.children) if (o.userData.nearOnly) { const b = o.boundingSphere; this.nearOnly.set(o, [b.center, o.userData.nearOnly + b.radius * 0.6, i]); } } } yield;
    { const veg = yield* vegetationGen(P, this.ground, this.region, s0, s1, i * 7919 + 13, (s, d) => this.avoid(s, d), this.gfx.veg); veg.name = 'plants'; g.add(veg); (this.vegLod ||= new Map()).set(i, veg); } yield;
    yield* farWoods(P, this.ground, this.region, s0, s1, i * 6421 + 5, (s, d) => this.avoid(s, d), this.gfx.veg, g, this.vegLod.get(i).userData.lods); yield;
    for (const [a, b, d] of R.roads) if (b > s0 && a < s1) g.add(roadChunk(P, this.ground, Math.max(a, s0), Math.min(b, s1), d, a, b));
    for (const k of this.ground.decks) { const c = (k.s0 + k.s1) / 2; if (c >= s0 && c < s1) g.add(roadBridge(P, this.ground, k)); } // road bridges over canals and rivers
    g.add(bakeIt(tracksideChunk(P, this.ground, s0, s1, this.layout.stations, i * 313 + 1, (s) => s < this.net.lo || s > this.net.hi || this.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 40) || (this.route.tunnels || []).some((t) => s > t.s0 - 40 && s < t.s1 + 40) || this.layout.stations.some((st) => s > st.s0 - 380 && s < st.s1 + 380) || this.layout.crossings.some((c) => Math.abs(s - c.s) < 30), this.net), this, 'trackside'));
    { const ls = yield* linesideGen(this, s0, s1, i * 911 + 17); ls.name = 'lineside'; ls.userData.bore = true; this.nearParts(ls, i); g.add(ls); } yield;
    { const wg = yield* this.walls.chunkGen(s0, s1); this.nearParts(wg, i); g.add(wg); } yield;
    for (const reach of this.ground.rivers) if (reach.b>s0 && reach.a<s1)
      g.add(riverChunk(P,reach,Math.max(s0,reach.a),Math.min(s1,reach.b),featureMats().river));
    for (const c of this.canals) if (c.b > s0 && (c.m || c.a) < s1) g.add(canalChunk(P, this.ground, Math.max(c.m || c.a, s0), Math.min(c.b, s1), c));
    for (const [ws, side] of this.waterfalls) if (inside(ws)) { const wf = buildWaterfall(P, this.ground, ws, side); g.add(wf); const e = { pos: wf.userData.mist, rate: 9, spread: 5, rise: 0.8, s0: 2, s1: 9, life: 4, alpha: 0.22, shade: 0.95 }; this.smoke.emitters.add(e); dyn.push(['smoke', e]); }
    for (const st of this.layout.stations) if (inside(st.s)) { yield; const own = ownStation(st), api = yield* buildStationGen(own.at ? offsetPath(P, own.at) : P, own.st, st.region || (this.region === 'grand' ? dominantRegionAt(R, st.s) : this.region), st.index + 1, { lineD: LINE_DS, exit: this.townLand || this.land ? (q, s, d, dir) => (this.townLand || this.land).exit(st, s, d + own.at, dir) : null, wired: this.net.wire, posts: this.net.platformPosts(st).map(([s, d]) => [s, d - own.at]), front: () => (this.townLand || this.land)?.front?.(st) }); if (own.at) { const board = api.board; api.board = (d, train) => board(d - own.at, train); api.st = st; } yield; const bk = yield* bakeStaticGen(api.group); (this.bakeLog ||= []).push(['station ' + st.id, bk.before, bk.after]); api.group.name = 'station ' + st.id; g.add(api.group); for (const q of api.group.userData.near) this.nearParts(q, i); if (this.land) { yield; if (this.land.yardReady(st)) yield* this.realYard(st, i, g); else (this.lateYards ||= []).push([st, i, g]); } this.stations.set(st.index, api); dyn.push(['st', st.index]); yield; }
    for (const sg of this.net.signals) if (inside(sg.s)) { const api = buildSignal(P, sg, this.net.routes); g.add(api.group); this.signals.set(sg.id, api); dyn.push(['sig', sg.id]); }
    for (const bd of this.layout.boards) if (inside(bd.s)) g.add(buildBoard(P, bd, this.yards));
    for (const lc of this.layout.crossings) if (inside(lc.s)) { yield; const api = levelCrossing(this, lc); if (!this.land) { const road = new THREE.Mesh(ribbonGeometry(crossingRows(P, this.ground, lc.s)), featureMats().road); road.receiveShadow = true; api.group.add(road); } api.group.name = 'level crossing'; this.nearParts(api.group, i); g.add(api.group); this.crossings.set(lc.id, api); dyn.push(['lc', lc.id]); }
    yield;
    for (const [k, br] of R.bridges.entries()) if (br.len <= CH && inside(br.s)) yield* this.bridgeGen(k, g, i); /* the longer ones have a life of their own: longBridges */
    for (const [k, t] of (R.tunnels || []).entries()) if (t.s1 + TUNNEL_OUT > s0 && t.s0 - TUNNEL_OUT < s1) { const tg = yield* buildTunnelGen(P, t, k, s0, s1, { ...tunnelLook(R, t, k, this.layout.stations, R.biomes?.length ? dominantRegionAt(R, t.s0) : R.region), double: !!R.double, electrified: this.net.wire, bridges: R.bridges }); if (tg.userData.caps) (this.chunks.get(i).caps ||= []).push(...tg.userData.caps); this.nearParts(tg, i); tg.userData.bore = true; g.add(tg); yield; }
    const towns = [];
    for (let k = 0; k < R.villages.length; k++) { const [s, d] = R.villages[k]; if (inside(s)) { yield; const vg = yield* buildVillageGen(P, this.ground, this.region, s, d, k * 31 + 5, { kind: villageKind(this.layout.stations, s, dominantRegionAt(this.route, s)), lite: this.lite }); this.nearParts(vg, i); g.add(vg); towns.push([vg, s, d, false]); } }
    for (let k = 0; k < this.hamlets.length; k++) { const [s, d, n] = this.hamlets[k]; if (inside(s)) { yield; const vg = yield* buildVillageGen(P, this.ground, this.region, s, d, k * 97 + 3, { n, spread: 0.55, kind: villageKind(this.layout.stations, s, dominantRegionAt(this.route, s)), lite: this.lite }); this.nearParts(vg, i); g.add(vg); towns.push([vg, s, d, true]); } }
    yield;
    for (const q of this.pits) if (inside(q.s)) { const pg = yield* pitGen(this, q); pg.name = 'colliery'; this.nearParts(pg, i); g.add(pg); for (const pos of pg.userData.smoke) { const e = { pos, rate: 5, spread: 0.7, rise: 2, s0: 1, s1: 9, life: 12, alpha: 0.3, shade: 0.5 }; this.smoke.emitters.add(e); dyn.push(['smoke', e]); } }
    if (!R.real) for (const rg of buildRegionalEnvironmentChunk(this, s0, s1, i * 9719 + 41, (s, d) => this.avoid(s, d))) g.add(rg);
    yield;
    yield* this.lifeChunk(i, s0, s1, g, dyn, towns); yield;
    if (this.land?.duct && inside(this.land.duct.s)) { const L = this.land, near = (x, z) => { const q = L.near(x, z); return Math.min(L.roads.hit(x, z), q ? Math.min(this.net.nearTrack(q.s, q.d), this.yards ? this.yards.at(q.s, q.d, 6) : 99) - 1.7 : 99); }; g.add(yield* ductGen(L.duct, (x, z) => L.surface(x, z), near)); yield; }
    for (const q of this.sights) if (inside(q.s)) { const sg = yield* sightGen(this, q); sg.name = 'sight'; this.nearParts(sg, i); g.add(sg); for (const e of sg.userData.smoke) { this.smoke.emitters.add(e); dyn.push(['smoke', e]); } yield; }
    R.landmarks.forEach((lm, k) => { if (lm.type === 'windmills' ? !inside(lm.s) : lm.type !== 'pylons' || i) return; const lg = buildLandmark(P, this.ground, lm, this.region, k + 3); g.add(lg); if (lg.userData.spin) { this.anim.push(lg); dyn.push(['anim', lg]); } });
    if ((R.tunnels || []).some((t) => t.s1 > s0 && t.s0 < s1)) for (const c of g.children) if (c.userData.bore) c.traverse((o) => { o.userData.bore = true; }); /* see cull.js */
    this.chunks.get(i).building = false;
  }
  // one railway bridge, see railBridge.js; the greatest ones are in greatBridges.js
  *bridgeGen(k, g, key) {
    const R = this.route, P = this.path, br = R.bridges[k], own = !R.real; const G = R.real && (yield* greatBridgeGen(P, this.ground, br)); if (G) { this.nearParts(G, key); g.add(G); yield; return; }
    const y = P.at(br.s, {}).y - br.depth; if (own && (br.type !== 'canal' || br.own) && !br.fall) this.ground.fall(br); if (own) g.add(crossingWater(P, br, featureMats().stream));
    const wet = own && !/viaduct/.test(br.type) ? y + (br.type === 'canal' ? 1.3 : 2.1) : null, rd = this.land && this.land.roads;
    const bg = yield* railBridgeGen(P, this.ground, br, { net: this.net, electrified: this.net.wire, water: wet, roads: rd, number: k + 1, gaps: R.bridges.reduce((o, b) => { if (b !== br) { const e = (b.len + br.len) / 2; if (b.s < br.s) o[0] = Math.min(o[0], br.s - b.s - e); else o[1] = Math.min(o[1], b.s - br.s - e); } return o; }, [1e9, 1e9]), free: (s, d) => Math.min(this.net.nearTrack(s, d), this.yards ? this.yards.at(s, d, 6) : 99) }); this.nearParts(bg, key); g.add(bg); yield;
  }
  // A bridge longer than a chunk stands from the moment its first end comes into reach until the train has left its last end behind. It hung
  // on the chunk of its middle before, and the Chenab bridge vanished under the train (Sona, 31 Dec 2026).
  *longBridgeGen(k) { const g = new THREE.Group(); g.name = 'bridge ' + k; this.spans.set(k, g); this.root.add(g); yield* this.bridgeGen(k, g, 'b' + k); }
  longBridges(focusS, now = false) {
    this.spans ||= new Map(); for (const [k, br] of this.route.bridges.entries()) { if (br.len <= CH) continue; const ahead = br.s - br.len / 2 - focusS, behind = focusS - br.s - br.len / 2, has = this.spans.has(k);
      if (!has && ahead < this.drawAhead && behind < this.drawBehind) { const it = this.longBridgeGen(k); if (now) while (!it.next().done); else if (!this.jobs.some((j) => j.kind === 'b' && j.i === k)) this.jobs.splice(Math.min(1, this.jobs.length), 0, { kind: 'b', i: k, it }); }
      else if (has && (ahead > this.drawAhead + 400 || behind > this.drawBehind + 400)) this.dropBridge(k); }
  }
  dropBridge(k) { const g = this.spans.get(k); if (!g) return; this.jobs = (this.jobs || []).filter((j) => !(j.kind === 'b' && j.i === k)); this.root.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && m.userData && m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); } }); this.spans.delete(k); this.forgetLods('b' + k); if (this.nearOnly) for (const [o, v] of this.nearOnly) if (v[2] === 'b' + k) this.nearOnly.delete(o); }
  // grass, flowers, crops and rocks exist only near the camera
  avoidNear(s, d) {
    if (this.land && this.land.bare(s, d, true)) return true;
    if (Math.abs(d)>21 && nearWater(this.ground,s,d)) return true;
    const ad = Math.abs(d);
    const T = this.route.tunnels || [], over = T.some((t) => s > t.s0 + 2.5 && s < t.s1 - 2.5);
    if (!over && (ad < 4.8 || this.net.nearTrack(s, d) < 4.8)) return true;
    for (const st of this.layout.stations) if (s > st.s0 - 25 && s < st.s1 + 25 && (this.land && st.side ? d > stationLand(st)[0] && d < stationLand(st)[1] : d > -leftReach(st) - 24.5 && d < (st.rightMax || 9.5) + 10)) return true;
    for (const [a, b, rd] of this.route.roads) if (s > a - 4 && s < b + 4 && Math.abs(d - rd) < 4.6) return true;
    for (const c of this.route.crossings) if (Math.abs(s - c) < 5.5 && ad < 165) return true;
    if (!this.land && ad < 30) for (const lc of this.layout.crossings) if (Math.abs(s - lc.s) < 26 && gateHas(gatePlan(this, lc), s, d, 0.4)) return true;
    for (const br of this.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + 8 && (this.land || br.type !== 'canal' || ad < 22) && !(br.gorge && ad > 7)) return true;
    if (T.length && !over && this.ground.onCut(s, d)) return true;
    for (const [vs, vd] of this.route.villages) if (Math.abs(s - vs) < 70 && Math.abs(d - vd) < 56) return true;
    for (const [hs, hd] of this.hamlets) if (Math.abs(s - hs) < 42 && Math.abs(d - hd) < 34) return true;
    if (onPit(this.pits, s, d) || onSight(this.sights, s, d)) return true;
    for (const c of this.canals) if (s > (c.m || c.a) - 2 && s < c.b + 2 && Math.abs(d - c.d) < 5.5) return true;
    if (this.onFlyover(s, d) || this.townHas(s, d, true) || this.inTown(s, d, 24)) return true;
    if (coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations) > -42) return true;
    return false;
  }
  onFlyover(s, d) { const ad = Math.abs(d); if (ad > 460 || !this.townZones) return false; for (const z of this.townZones) if (s > z.s0 - 20 && s < z.s1 + 20) for (const f of z.flyovers) if (Math.abs(s - f) < 11) return true; return false; }
  // The valley fog (AIR in sky.js) of an invented line: as much as the land rises and falls here, none on a plain. Real lines have land as far as one can see
  valley(dt, s) {
    const L = this.path.length, p = this.path.at(clamp(s, 0, L), {}), jump = !(Math.abs(s - this.airS) < 400); AIR[0] = p.y; AIR[2] = this.sky.lowMist(this.route.land ? 1 : 0.7); AIR[3] = 13; AIR[4] = p.x; AIR[5] = p.z; AIR[6] = Math.cos(p.h); AIR[7] = Math.sin(p.h);
    if (this.land) { AIR[1] = 0; return; } if (jump) this.airT = 0; this.airS = s;
    if ((this.airT -= dt) <= 0) { this.airT = 0.8; let m = 0; for (const e of [-300, 0, 300, 600]) for (const d of [-600, -300, 300, 600]) m = Math.max(m, Math.abs(this.ground.height(clamp(s + e, 0, L), d) - p.y)); this.airK = smooth(18, 50, m); }
    AIR[1] = jump ? this.airK : AIR[1] + (this.airK - AIR[1]) * Math.min(1, dt * 0.6);
  }
  dryAt(s, d, z) { return coastalShoreDist(this.route, this.region, clamp(s, z.s0, z.s1), d, this.layout.stations) < -46; }
  // on ground known from a map: whether a house, road, siding or pond is in the way there
  townHas(s, d, small) { const f = this.townLand && townMapAt(this.route, s); return !!f && this.townLand.blocks(f, s, d, small); }
  inTown(s, d, dMin = 26) { if (!this.townZones) return false; const ad = Math.abs(d); for (const z of this.townZones) if ((!z.map || dMin === 0) && s > z.s0 && s < z.s1 && ad > Math.min(dMin, 13.5) && ad < cityDepth(z, s) + 15) return true; return false; }
  *buildTownGen(i) {
    const part = this.townParts.find((p) => p.id === i), st = part.zone.st, g0 = new THREE.Group(); this.towns.set(i, g0); this.root.add(g0);
    const data = part.core && this.osm[st.id], roadMat = featureMats().road;
    if (!part.core) { const g = yield* buildSuburb(this, part, roadMat); g0.add(g); this.nearParts(g, 't' + i); for (const k of ['walk', 'roads', 'streets', 'stats']) g0.userData[k] = g.userData[k]; return; }
    const g = data ? yield* buildOSM(this, st, data, roadMat) : yield* buildTown(this, st, roadMat);
    if (g) { g0.add(g); this.nearParts(g, 't' + i); } g0.userData.osm = !!data; g0.userData.stats = g && g.userData.stats; g0.userData.walk = (g && g.userData.walk) || []; for (const k of ['roads', 'streets', 'junctions', 'sig', 'sigOff','turns','centerS','activity']) if (g && g.userData[k] !== undefined) g0.userData[k] = this.hubs[i].userData[k] = g.userData[k];
  }
  // small parts (railings, signs, roof clutter) are drawn near the camera only
  nearParts(g, key) { for (const o of g.children) if (o.userData.nearOnly) (this.nearOnly ||= new Map()).set(o, [o.userData.nearAt, o.userData.nearOnly, key]); if (g.userData.lods) (this.vegLod ||= new Map()).set(key + '#' + g.id, g); }
  forgetLods(key) { if (this.vegLod) for (const k of this.vegLod.keys()) if (k === key || String(k).startsWith(key + '#')) this.vegLod.delete(k); }
  disposeTown(i) { const g = this.towns.get(i); if (!g) return; if (this.hubs[i]) { const u = this.hubs[i].userData; u.sig = undefined; u.roads = []; u.junctions = []; u.turns = new Set(); } if (this.nearOnly) for (const [o, v] of this.nearOnly) if (v[2] === 't' + i) this.nearOnly.delete(o); this.forgetLods('t' + i); this.jobs = (this.jobs || []).filter((j) => !(j.kind === 't' && j.i === i)); this.root.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && m.userData && m.userData.own) m.dispose(); }); this.towns.delete(i); }
  buildDetail(i) { const it = this.buildDetailGen(i); while (!it.next().done); }
  *buildDetailGen(i) {
    const s0 = i * CH, s1 = Math.min(s0 + CH, this.path.length - 1), g = new THREE.Group();
    g.userData.c = this.path.world((s0 + s1) / 2, 0, 0); this.detail.set(i, g); this.root.add(g);
    yield* detailChunk(this.path, this.ground, this.region, s0, s1, i * 4513 + 7, (s, d) => this.avoidNear(s, d), this.gfx.veg * (this.lite ? 0.55 : 1), g);
  }
  disposeDetail(i) { const g = this.detail.get(i); if (!g) return; this.jobs = (this.jobs || []).filter((j) => !(j.kind === 'd' && j.i === i)); this.root.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); this.detail.delete(i); }
  // people, animals and birds for one chunk, drawn as a handful of instanced, GPU-animated crowds
  *lifeChunk(i, s0, s1, g, dyn, towns) {
    const P = this.path, G = this.ground, r = rng(i * 7717 + 29), reg = this.region === 'grand' ? dominantRegionAt(this.route, (s0 + s1) / 2) : this.region, lists = {};
    const add = (kind, s, d, mode, o = {}) => {
      // safety: nobody stands or walks within reach of a running train (gangmen and crossing queues keep their own wider limits)
      if (Math.abs(d) < (o.minD ?? 14) || this.net.nearTrack(s, d) < (o.minD ?? 14)) return;
      for (const st of this.layout.stations) if (s > st.s0 - 40 && s < st.s1 + 40 && d > -leftReach(st) - 20 && d < Math.max(30, (st.rightMax || 0) + 6)) return;
      if (this.avoidNear(s, d) && !o.force) return;
      const p = P.world(s, d, 0), y = G.height(s, d), yaw = o.yaw ?? r() * PI * 2;
      const geo = kind === 'kid' ? (r() < 0.5 ? 'kid' : 'kidG') : kind, human = HUMAN_KINDS.includes(geo);
      const dress = o.dress ? { ...dressPerson(r, reg, geo), ...o.dress } : human ? dressPerson(r, reg, geo) : dressAnimal(r, geo);
      const body = human ? bodyFor(r, geo) : { h: 0.92 + r() * 0.16, girth: 0.94 + r() * 0.12 };
      (lists[geo] || (lists[geo] = [])).push({ x: p.x, y, z: p.z, yaw, scale: (kind === 'kid' ? 0.58 + r() * 0.14 : 1) * (o.scale || 1), ...body, mode, phase: r() * 20, ...dress });
    };
    const faceTrack = (s, d) => -P.at(s, {}).h + (d > 0 ? -PI / 2 : PI / 2);
    // Grazing pairs and working smallholders in the clear strip beside fields.
    if(i%3===1 && ['gangetic','punjab','bengal','deccan','assam'].includes(reg)){
      const side=i%2?1:-1, d=side*(26+r()*13), s=(s0+s1)/2;
      add(reg==='punjab'?'turban':'kurta',s,d,MODE.work);
      for(let j=0;j<3;j++)add(reg==='bengal'?'buffalo':'goat',s+4+j*2,d+side*(2+r()*3),j===1?MODE.rest:MODE.graze);
    }
    // villages and hamlets: villagers, children waving at trains, cattle, dogs, chimney smoke
    for (const [vg, vs, vd, small] of towns) {
      const spots = vg.userData.spots || [], n = Math.min(spots.length, small ? 11 : 20);
      for (let k = 0; k < n; k++) {
        const sp = spots[k < spots.length * 0.4 ? k : Math.floor(r() * spots.length)], m = r();
        if (m < 0.22) { // two neighbours talking, facing each other
          const a = r() * PI * 2, dx = Math.cos(a) * 0.55, dz = Math.sin(a) * 0.55;
          add(personKind(r, reg, 'village'), sp.s + dx, sp.d + dz, MODE.talk, { force: true, yaw: -a + PI }); add(personKind(r, reg, 'village'), sp.s - dx, sp.d - dz, MODE.talk, { force: true, yaw: -a });
        } else add(personKind(r, reg, 'village'), sp.s, sp.d, m < 0.55 ? MODE.idle : m < 0.78 ? MODE.sit : MODE.work, { force: true });
      }
      for (let k = 0; k < (small ? 2 : 4); k++) { const sp = spots[Math.floor(r() * spots.length)], q = r(); if (sp) add(reg === 'rajasthan' ? (q < 0.7 ? 'goat' : 'cow') : q < 0.45 ? 'buffalo' : q < 0.85 ? 'cow' : 'bull', sp.s, sp.d, q < 0.3 ? MODE.rest : MODE.graze, { force: true }); }
      if (spots.length && r() < 0.75) { const sp = spots[Math.floor(r() * spots.length)]; add('dog', sp.s, sp.d, r() < 0.5 ? MODE.rest : MODE.idle, { force: true }); }
      if (reg !== 'punjab' && spots.length && r() < (reg === 'ghats' ? 0.6 : 0.3)) { const sp = spots[Math.floor(r() * spots.length)]; for (let k = 0; k < 2 + Math.floor(r() * 4); k++) add(r() < 0.6 ? 'monkeySit' : 'monkey', sp.s + (r() - 0.5) * 6, sp.d + (r() - 0.5) * 6, r() < 0.5 ? MODE.idle : MODE.graze, { force: true }); }
      const kd = Math.sign(vd) * Math.min(Math.abs(vd) - (small ? 14 : 30), 26), ks = vs + (r() - 0.5) * 40, nk = 2 + Math.floor(r() * 4);
      if (Math.abs(kd) > 17) for (let k = 0; k < nk; k++) { const s = ks + k * 1.1 + r() * 0.5, d = kd + (r() - 0.5) * 2; add('kid', s, d, MODE.wave, { yaw: faceTrack(s, d) }); }
      for (const c of vg.userData.chimneys || []) { const e = { pos: c, rate: 2.2, spread: 0.3, rise: 1.3, s0: 0.5, s1: 4.5, life: 9, alpha: 0.3, shade: 0.72 }; this.smoke.emitters.add(e); dyn.push(['smoke', e]); }
    }
    // working countryside
    const len = s1 - s0, rs = () => s0 + 10 + r() * (len - 20), rd = (a, b) => (r() < 0.5 ? -1 : 1) * (a + r() * (b - a));
    if (reg === 'punjab' || reg === 'gangetic') {
      if (r() < 0.55) { const s = rs(), d = rd(22, 110), f = fieldAt(reg, s, d); if (f) { for (let k = 0; k < 2 + Math.floor(r() * 3); k++) add(personKind(r, reg, 'field'), s + (r() - 0.5) * 10, d + (r() - 0.5) * 6, MODE.work); for (let k = 0; k < 3 + Math.floor(r() * 6); k++) add('egret', s + (r() - 0.5) * 18, d + (r() - 0.5) * 12, MODE.graze, { scale: 1.1 }); } }
      if (r() < 0.4) { const s = rs(), d = rd(30, 160); for (let k = 0; k < 4 + Math.floor(r() * 6); k++) add('buffalo', s + (r() - 0.5) * 22, d + (r() - 0.5) * 16, MODE.graze); add(reg === 'punjab' ? 'turban' : 'kurta', s + 8, d + 4, MODE.idle); if (r() < 0.5) add('dog', s + 10, d + 6, MODE.rest); for (let k = 0; k < 3; k++) add('egret', s + (r() - 0.5) * 20, d + (r() - 0.5) * 14, MODE.graze, { scale: 1.1 }); }
    } else if (reg === 'assam') {
      // Tea pluckers working on tea estate terraces + water buffalo + white egrets
      if (r() < 0.65) { const s = rs(), d = rd(30, 62); for (let k = 0; k < 4 + Math.floor(r() * 4); k++) add(r() < 0.75 ? 'woman' : 'sari', s + k * 3.4, d + (k % 2) * 3.2, MODE.work); }
      if (r() < 0.45) { const s = rs(), d = rd(24, 90); for (let k = 0; k < 2 + Math.floor(r() * 4); k++) add('buffalo', s + (r() - 0.5) * 16, d + (r() - 0.5) * 10, MODE.graze); for (let k = 0; k < 4; k++) add('egret', s + (r() - 0.5) * 14, d + (r() - 0.5) * 10, MODE.graze, { scale: 1.1 }); }
    } else if (reg === 'konkan' || reg === 'kerala' || reg === 'coastal_tn' || reg === 'coastal_ap') {
      if (r() < 0.45) { const s = rs(), d = rd(28, 120); for (let k = 0; k < 2 + Math.floor(r() * 4); k++) add(personKind(r, reg, 'village'), s + (r() - 0.5) * 8, d + (r() - 0.5) * 6, MODE.work); for (let k = 0; k < 4 + Math.floor(r() * 5); k++) add('egret', s + (r() - 0.5) * 16, d + (r() - 0.5) * 12, MODE.graze, { scale: 1.1 }); }
      if (r() < 0.35) { const s = rs(), d = rd(20, 80); for (let k = 0; k < 2 + Math.floor(r() * 4); k++) add('buffalo', s + (r() - 0.5) * 14, d + (r() - 0.5) * 10, MODE.graze); }
    } else if (reg === 'coalbelt') {
      if (r() < 0.45) { const s = rs(), d = rd(38, 110); for (let k = 0; k < 3 + Math.floor(r() * 4); k++) add('worker', s + (r() - 0.5) * 10, d + (r() - 0.5) * 8, k % 2 ? MODE.work : MODE.talk); }
    } else if (reg === 'bengal' || reg === 'deccan') {
      if (r() < 0.5) { const s = rs(), d = rd(24, 110); for (let k = 0; k < 2 + Math.floor(r() * 3); k++) add(personKind(r, reg, 'field'), s + (r() - 0.5) * 8, d + (r() - 0.5) * 6, MODE.work); for (let k = 0; k < 3 + Math.floor(r() * 4); k++) add('cow', s + (r() - 0.5) * 16, d + (r() - 0.5) * 10, MODE.graze); }
    } else if (reg === 'rajasthan') {
      if (r() < 0.5) { const s = rs(), d = rd(25, 180); for (let k = 0; k < 8 + Math.floor(r() * 14); k++) add('goat', s + (r() - 0.5) * 26, d + (r() - 0.5) * 20, MODE.graze); add('elder', s, d + 6, MODE.idle, { dress: { shirt: new THREE.Color('#f2f0e8'), lower: new THREE.Color('#f2f0e8') } }); }
      if (r() < 0.25) { const s = rs(), d = rd(15, 60); for (let k = 0; k < 2 + Math.floor(r() * 3); k++) add('woman', s + k * 1.2, d, k % 2 ? MODE.talk : MODE.idle, { yaw: k % 2 ? 0 : PI }); }
    } else {
      if (r() < 0.45) { const s = rs(), d = rd(20, 90); for (let k = 0; k < 2 + Math.floor(r() * 5); k++) add(r() < 0.8 ? 'cow' : 'bull', s + (r() - 0.5) * 18, d + (r() - 0.5) * 12, r() < 0.25 ? MODE.rest : MODE.graze); }
      if (r() < 0.35) { const s = rs(), d = rd(22, 60); for (let k = 0; k < 3 + Math.floor(r() * 5); k++) add(r() < 0.7 ? 'monkey' : 'monkeySit', s + (r() - 0.5) * 12, d + (r() - 0.5) * 8, r() < 0.4 ? MODE.graze : MODE.idle); }
      if (r() < 0.3) { const s = rs(), d = rd(20, 70); for (let k = 0; k < 3 + Math.floor(r() * 3); k++) add(personKind(r, reg, 'field'), s + (r() - 0.5) * 8, d + (r() - 0.5) * 6, MODE.work); }
    }
    // railway gangmen: a lookout and a small gang standing well clear of the line on the cess path
    if (r() < 0.16) { const s = rs(), side = r() < 0.5 ? -1 : 1; for (let k = 0; k < 3 + Math.floor(r() * 3); k++) { const ss = s + k * 2.4, d = side * (11.5 + r() * 1.5); add('worker', ss, d, k === 0 ? MODE.idle : r() < 0.6 ? MODE.work : MODE.talk, { force: true, minD: 11, yaw: faceTrack(ss, d) }); } }
    // people waiting on the road behind level-crossing gates
    for (const lc of this.layout.crossings) if (lc.s >= s0 && lc.s < s1) { const P_ = gatePlan(this, lc); for (const side of [-1, 1]) for (let k = 0; k < 2 + Math.floor(r() * 3); k++) { const kid = r() < 0.25, z = (side > 0 ? P_.hi : P_.lo) + side * (BOOM + 1.6 + k * 1.5 + r() * 0.8); add(kid ? 'kid' : personKind(r, reg, 'street'), lc.s + P_.at(z) + side * (P_.w + 0.9 + r() * 0.8), z, kid ? MODE.wave : r() < 0.4 ? MODE.talk : MODE.idle, { force: true, minD: 6, yaw: faceTrack(lc.s, side) }); } if (P_.house) add('worker', lc.s + P_.house.x + 1.2, P_.house.z - P_.house.e * 3.5, MODE.idle, { force: true, minD: 5.5, yaw: faceTrack(lc.s, P_.house.e) }); }
    for (const [kind, list] of Object.entries(lists)) if (list.length) { yield; g.add(crowd(kind, list, { shadows: this.gfx.shadows !== 'off' && this.gfx.shadows !== 'low', lod: true, far: this.gfx.veg < 0.5 ? 40 : 70 })); }
  }
  // the yard in front of a station of a real line; where the map of the next section is not there yet it follows later (update)
  *realYard(st, i, g) { const yg = yield* realYardGen(this, st); yg.name = 'forecourt'; this.nearParts(yg, i); g.add(yg); }
  disposeChunk(i) {
    const c = this.chunks.get(i); if (!c) return;
    this.jobs = (this.jobs || []).filter((j) => !((j.kind === 'c' || j.kind === 'y') && j.i === i));
    for (const [k, id] of c.dyn) { if (k === 'smoke') this.smoke.emitters.delete(id); if (k === 'st') this.stations.delete(id); if (k === 'sig') this.signals.delete(id); if (k === 'lc') this.crossings.delete(id); if (k === 'anim') this.anim = this.anim.filter((a) => a !== id); }
    this.root.remove(c.group);
    c.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const m = o.material; if (m && m.userData && m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); }
    });
    this.chunks.delete(i); this.forgetLods(i); if (this.nearOnly) for (const [o, v] of this.nearOnly) if (v[2] === i) this.nearOnly.delete(o);
  }
  setDrawDistance(behind, ahead) { this.drawBehind = behind; this.drawAhead = ahead; }
  wanted(focusS) { const a = Math.max(0, Math.floor((focusS - this.drawBehind) / CH)), b = Math.min(Math.floor((this.path.length - 2) / CH), Math.floor((focusS + this.drawAhead) / CH)); return [a, b]; }
  // vegetation level of detail, eased so an adaptive-quality step never jumps; trees and stones are re-sorted only
  // after the camera has moved a few metres
  vegetationLod(cp, dt) {
    const G = window.__gfx || this.gfx, k = this.lodScale || 1, far = Math.min({ mobile: 60, low: 66, medium: 88, high: 105, ultra: 170 }[this.gfx.preset] || 105, G.battery ? 88 : 1e9) /* metres to which a tree is real; beyond it is a picture (treePictures.js) */ * Math.max(k, 0.8), kc = Math.max(k, 0.75), T = TREE_LOD.value, L = this._lod ||= { x: 1e9, z: 0, far, k: 1 / kc, n: -1 }; // a slow device never pulls the plants right up to the train
    const e = Math.min(1, dt * 0.6); L.far += (far - L.far) * e; L.k += (1 / kc - L.k) * e; T.set(L.far * 0.86, L.far, this.drawAhead); COVER_K.value = L.k;
    for (const g of this.detail.values()) if (g.visible && g.userData.cells) updateCover(g.userData.cells, cp, L.k);
    const n = this.jobs.length + this.chunks.size * 100 + this.detail.size * 10000; if ((cp.x - L.x) ** 2 + (cp.z - L.z) ** 2 < 9 && n === L.n && Math.abs(far - L.far) < 0.5 && L.seen === (this.pano?.done || 0) && L.bn === (this.sky.shadeBox(SHADE_BOX), SHADE_BOX.n)) return; L.bn = SHADE_BOX.n; L.x = cp.x; L.z = cp.z; L.n = n; L.seen = this.pano?.done || 0;
    const H = this.pano?.on ? this.pano : null; if (this.vegLod) for (const veg of this.vegLod.values()) for (const s of veg.userData.lods) s.update(cp.x, cp.z, L.far + 4, H);
    for (const g of this.detail.values()) if (g.userData.rocks) for (const s of g.userData.rocks) s.update(cp.x, cp.z, 26);
  }
  parkFar() { setParkFar(({ mobile: 45, low: 60, medium: 100, high: 120, ultra: 150 }[this.gfx.preset] || 120) * (this.lodScale || 1)); }
  // forests and undergrowth by stretches of the line, for the test whether a hill or a tunnel hides them
  *landGroups() {
    const at = (g, i) => (g.userData.mid ||= (() => { const s = (i + 0.5) * CH, w = this.path.world(s); return [w.x, w.z, Math.max(w.y, this.land.raw(w.x, w.z)) + 26]; })());
    if (this.vegLod) for (const [i, g] of this.vegLod) if (typeof i === 'number') { const m = at(g, i); yield [g, ...m]; } for (const [i, g] of this.detail) { const m = at(g, i); yield [g, ...m]; }
  }
  preload(focusS) { if (this.land) this.land.preload(this.path.world(focusS), focusS); if (this.townLand) this.townLand.preload(this.path.world(focusS), focusS); this.parkFar(); for (const j of this.jobs || []) while (!j.it.next().done); this.jobs = []; for (const p of this.townParts || []) if (p.s0 - focusS < 700 && focusS - p.s1 < 350 && !this.towns.has(p.id)) { const it = this.buildTownGen(p.id); while (!it.next().done); } const [a, b] = this.wanted(focusS); for (let i = a; i <= b; i++) if (!this.chunks.has(i)) this.buildChunk(i); this.longBridges(focusS, true); const fc = Math.floor(focusS / CH); for (let i = fc - 1; i <= fc + (this.lite ? 2 : 3); i++) if (i >= 0 && i * CH < this.path.length - 2 && !this.detail.has(i)) this.buildDetail(i); }
  // Takes the zero point to the place s (see centre in route.js). Everything that was built knows its old one, so it is taken away and has to be
  // built anew with preload. Gives the way all places moved, or null if s is near enough. The real lines have theirs in the middle of the map.
  recentre(s, far = 20000) {
    const P = this.path, q = P.at(s, {}), x = P.ox, z = P.oz; if (this.land || Math.hypot(q.x, q.z) < far) return null;
    for (const j of this.jobs || []) while (!j.it.next().done); this.jobs = [];
    for (const i of [...this.chunks.keys()]) this.disposeChunk(i); for (const i of [...this.detail.keys()]) this.disposeDetail(i); for (const i of [...this.towns.keys()]) this.disposeTown(i); if (this.spans) for (const k of [...this.spans.keys()]) this.dropBridge(k);
    this.ties?.dispose(); this.ties = null; while (this.traffic.cars.length) this.traffic.despawn(this.traffic.cars[0]); for (const lc of this.layout.crossings) lc.plan = null; this.ground.crossingRows = this.ground.highwayRows = undefined;
    P.centre(s); this.yards = this.net.yards = this.ground.yards = new Yards(P, this.net); this.walls = new Walls(this);
    if (this.townLand) { this.root.remove(this.townLand.group); this.townLand.dispose(); this.townLand = new TownLand(this); this.root.add(this.townLand.group); }
    const dx = x - P.ox, dz = z - P.oz; this.birds.move(dx, dz); this.wild.move(dx, dz); this.smoke.move(dx, dz); return [dx, dz];
  }
  update(dt, focusS, focusPos, camera, train) {
    photographTrees(); careFacades(dt);
    if (camera) {
      const px = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, this.renderer.domElement.height)); (this.view ||= new View()).update(camera);
      TRACK_MAT.wirePx.value = px;
      // Keep a 12 cm spring visible down to roughly two pixels, with a
      // ceiling on the number of full-detail fasteners in telephoto views.
      TRACK_MAT.clipRange.value = clamp(.062 / px, 65, 112);
    }
    /* over 200 km/h (the test train) more time goes into building, and the most when the next pieces of the line are not there yet */
    let rush = 1, late = 0; if (this.speed > 56) { const f = Math.floor(focusS / CH); let n = 0; while (n < 4 && (this.chunks.has(f + n) && !this.chunks.get(f + n).building || (f + n) * CH > this.path.length - 2)) n++; late = 4 - n; rush = 1 + 0.9 * late; }
    shared.time.value += dt; if (this.land && camera) this.land.update(dt, camera.position, (this.lite ? 1.6 : 2.4) * rush, focusS, this.landGroups());
    { const far = this.land ? 9500 : 4000; if (camera && camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); } }
    if (this.townLand && camera) this.townLand.update(dt, camera.position, (this.lite ? 1.4 : 2.2) * rush, focusS);
    const [a, b] = this.wanted(focusS);
    this.jobs = this.jobs || []; this.longBridges(focusS);
    // queue the nearest missing chunk and near-detail block, then spend at most ~5 ms per frame building
    if (!this.jobs.some((j) => j.kind === 'c')) for (let k = 0; k <= 2*(b - a); k++) { const i = Math.floor(focusS / CH) + (k % 2 ? -Math.ceil(k / 2) : Math.ceil(k / 2)); if (i >= a && i <= b && !this.chunks.has(i)) { const job = { kind: 'c', i, it: this.buildChunkGen(i) }; if (late) this.jobs.splice(Math.min(1, this.jobs.length), 0, job); else this.jobs.push(job); break; } }
    const fc = Math.floor(focusS / CH), ahead = this.lite ? 2 : 3, da = fc - 1, db = fc + ahead;
    if (!this.jobs.some((j) => j.kind === 'd')) for (const i of [fc, fc + 1, fc - 1, fc + 2, fc + ahead]) if (i >= 0 && i * CH < this.path.length - 2 && !this.detail.has(i)) { this.jobs.push({ kind: 'd', i, it: this.buildDetailGen(i) }); break; }
    for (const p of this.townParts) { // nearest first; what lies behind goes sooner than what lies ahead
      const ahead = p.s0 - focusS, behind = focusS - p.s1, keep = p.core ? this.drawAhead : this.drawBehind + 120, has = this.towns.has(p.id);
      if (!has && ahead < this.drawAhead + (p.core ? 0 : 60) && behind < keep && !this.jobs.some((j) => j.kind === 't' && j.i === p.id)) { const near = Math.max(ahead, behind), job = { kind: 't', i: p.id, near, it: this.buildTownGen(p.id) }, k = this.jobs.findIndex((j, q) => q > 0 && j.kind === 't' && j.near > near); if (k > 0) this.jobs.splice(k, 0, job); else this.jobs.push(job); }
      else if (has && (ahead > this.drawAhead + 700 || behind > keep + (p.core ? 700 : 450))) this.disposeTown(p.id); }
    if (this.lateYards?.length) this.lateYards = this.lateYards.filter(([st, i, g]) => { if (this.chunks.get(i)?.group !== g) return false; if (!this.land.yardReady(st)) return true; this.jobs.push({ kind: 'y', i, it: this.realYard(st, i, g) }); return false; });
    const t0 = performance.now(), budget = (this.lite ? 3.2 : 4.8) * (late ? 1.6 + 1.6 * late : 1);
    while (this.jobs.length && performance.now() - t0 < budget) { const j = this.jobs[0]; if (j.it.next().done) this.jobs.shift(); }
    for (const i of [...this.chunks.keys()]) if (i < a - 1 || i > b + 1) this.disposeChunk(i);
    // where a tunnel is not built further yet, a black end closes it: nobody looks out into the sky from inside a hill
    for (const [i, c] of this.chunks) if (c.caps) for (const [m, e] of c.caps) { const n = this.chunks.get(i + e); m.visible = !n || !!n.building; }
    for (const i of [...this.detail.keys()]) if (i < da - 1 || i > db + 1) this.disposeDetail(i);
    const weights=biomeWeightsAt(this.route,focusS);
    const climate=weatherAt(weights,localClimate(this.route,focusS),this.month);
    this.sky.climate=climate;
    strawTone.value=climate.straw;
    this.sky.lamps = this.layout.stations.reduce((k, st) => Math.max(k, 1 - clamp(Math.max(st.s0 - focusS, focusS - st.s1, 0) / 140, 0, 1)), 0) * (camera ? clamp(1.3 - Math.hypot(camera.position.x - focusPos.x, camera.position.z - focusPos.z) / 500, 0, 1) : 1);
    if (!(this._gk = ((this._gk || 0) + 1) % 40)) { this.sky.greenK = greenAt(this.route, focusS)[0]; let k = 0; for (const z of this.townZones || []) k = Math.max(k, 1 - clamp(Math.max(z.c0 - focusS, focusS - z.c1, 0) / 200, 0, 1)); this.townK = k; }
    this.sky.update(dt, focusPos, camera);
    if (this.horizons) {
      const bw = weights;
      for (const reg in this.horizons) {
        const hm = this.horizons[reg], op = bw[reg] || 0;
        hm.visible = op > 0.01;
        if (hm.visible) { hm.material.opacity = op; hm.position.set(camera.position.x, focusPos.y + hm.userData.yoff, camera.position.z); }
      }
      const fd = blendedFogDensityFor(bw, this.sky);
      if (fd !== null && this.scene && this.scene.fog) this.scene.fog.density = fd;
    } else if (this.horizon) this.horizon.position.set(camera.position.x, focusPos.y + this.horizon.userData.yoff, camera.position.z);
    // The open water side of a coast has no painted mountain backdrop.
    const facing=-this.path.at(focusS,{}).h;
    if(this.horizons) {
      for(const h of Object.values(this.horizons)) if(h.userData.coastal)h.rotation.y=facing;
    } else if(this.horizon?.userData.coastal) this.horizon.rotation.y=facing;
    this.scene.fog.density=(this.horizons?this.scene.fog.density:this.sky.baseFogDensity)*climate.haze*(this.land?.22:1); // over real country one sees as far as in nature
    this.valley(dt, focusS);
    const t = shared.time.value;
    for (const st of this.stations.values()) {
      if (this.view) st.show(this.view);
      st.elapsed=(st.elapsed||0)+dt;
      const distance=Math.abs(focusS-st.st.s)-st.st.platLen/2;
      if(distance>650 || (distance>160 && st.elapsed<.13)) continue;
      st.update(Math.min(st.elapsed,.14),t,train);st.elapsed=0;
    }
    for (const lg of this.anim) { if (lg.userData.spin) for (const s of lg.userData.spin) s.rotation.x += dt * 0.9; }
    // small track parts (rail clips) only near the camera
    if (this.nearOnly) {
      const cp = camera.position, ties = [];
      for (const [o, [c, r]] of this.nearOnly) {
        const clip = o.userData.clip, range = clip ? r + TRACK_MAT.clipRange.value : r, d2 = (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2;
        o.visible = d2 < range * range; if (!o.visible) continue;
        if (clip) o.geometry = d2 > (r + 30) ** 2 ? TRACK_MAT.clipLight : TRACK_MAT.clipGeo; else if (o.userData.tie) ties.push(o);
      }
      if (!this.lite) (this.ties ||= new NearTies(this.root, TRACK_MAT)).update(this.view, ties, TRACK_MAT.wirePx.value);
    }
    // battery saver only: ground cover (grass, flowers, crops, pebbles) only in the detail chunks
    // within ~330 m; the painted ground texture carries the colour beyond that
    { const G = window.__gfx || this.gfx, cull = !!G.battery, cp = camera.position;
      for (const g of this.detail.values()) { const c = g.userData.c; g.visible = !cull || !c || (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 < 330 * 330; } }
    this.parkFar(); this.vegetationLod(camera.position, dt);
    { const pf = window.__app && window.__app.perf, t = pf ? pf.t() : 0; this.traffic.update(dt, focusS, camera); if (pf) pf.add('traffic', pf.t() - t); }
    this.birds.update(dt, focusPos, focusS);
    if (train) { train.headWorld(trainSeg.a.value); const lv = train.vehicles[train.vehicles.length - 1]; trainSeg.b.value.setFromMatrixPosition(lv.group.matrixWorld); }
    this.walkers.update(dt, focusS); CAST.view = this.view || null; CAST.camera = camera; CAST.flush(dt, { a: trainSeg.a.value, b: trainSeg.b.value });
    this.wild.update(dt, focusS, camera, train);
    if (this.splash) { const P = this.path, p = P.at(focusS, {}), ch = Math.cos(p.h), sh = Math.sin(p.h); this.splash.update(dt, this.weatherFx === 'reduced' ? 0 : this.sky.weather.rain, camera, (x, z) => { const s = focusS + (x - p.x) * ch + (z - p.z) * sh; if (s < 5 || s > P.length - 5) return null; const q = P.at(s, {}), d = -(x - q.x) * Math.sin(q.h) + (z - q.z) * Math.cos(q.h); if (Math.abs(s - focusS) > 700 || this.layout.stations.some((st) => s > st.s0 - 5 && s < st.s1 + 5 && Math.abs(d) < 48) || (this.route.tunnels || []).some((t) => s > t.s0 && s < t.s1) || this.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2) || (d > -2.2 && d < 7.6)) return null; return this.ground.height(s, d); }, this.sky.night); }
    const dbs = this._db || (this._db = new THREE.Vector2()); this.renderer.getDrawingBufferSize(dbs); this.smoke.setScale(dbs.y);
    this.smoke.update(dt, this.wind, this.sky, this.scene);
    if (camera && this.occlude !== false) (this.pano ||= new Panorama()).update(dt, this.view, camera, { bore: () => this.mouths(camera.position, focusS), walls: (look) => this.solids(look), root: this.root, trains: () => this.carsAfar?.() || [], shade: this.sky.sun.castShadow ? this.sky.shadowHalf * 1.5 + 20 : 40 }, this.lite ? 0.8 : 1.3); else this.pano?.show();
  }
  // is a point inside a tunnel? Then the two mouths, [x, z, half the width], else null
  mouths(cp, focusS) {
    const T = this.route.tunnels || []; if (!T.some((t) => focusS > t.s0 - 400 && focusS < t.s1 + 400)) return null; const q = {}, P = this.path; let s = focusS, d = 0; for (let i = 0; i < 4; i++) { P.at(clamp(s, 1, P.length - 1), q); const x = cp.x - q.x, z = cp.z - q.z, C = Math.cos(q.h), S = Math.sin(q.h); s += x * C + z * S; d = z * C - x * S; }
    const t = T.find((t) => s > t.s0 && s < t.s1), [a, b] = roomOf(!!this.route.double); if (!t || d < a - 1 || d > b + 1 || cp.y > q.y + 9.5 || cp.y < q.y - 2) return null; return [t.s0 - TUNNEL_OUT, t.s1 + TUNNEL_OUT].map((m) => { const w = P.world(m, (a + b) / 2, 0); return [w.x, w.z, (b - a) / 2 + 1.5]; });
  }
  // what stands in the way of a look: solid houses (gardens and set-back houses are left out) and, in the hills, the land itself
  *solids(look) {
    const E = this.view.cam; for (const L of [this.land, this.townLand]) if (L) for (const c of L.cells.values()) if (c.dist < 1300 && c.list.length && (c.near && c.near !== 1 || c.far && c.far !== 1) && !c.occ && look.toward(c.x + (c.size || 500) / 2, c.z + (c.size || 500) / 2, 370)) for (const h of c.list) { const K = h.K; if (K && h.lv && SOLID.has(K.kind) && h.l > 5 && h.w > 5) yield (HOUSE[0] = h.x, HOUSE[1] = h.z, HOUSE[2] = h.l / 2 - 1.4, HOUSE[3] = h.w / 2 - 1.4, HOUSE[4] = h.a, HOUSE[5] = h.lv[1] + K.fl * 3 - 0.6, HOUSE); }
    if (this.land) { if (this.land.hilly) for (const t of this.land.tiles.values()) if (t.mesh?.visible && t.mesh.userData.walls && Math.hypot(Math.max(t.x - E.x, E.x - t.x - t.size, 0), Math.max(t.z - E.z, E.z - t.z - t.size, 0)) < 3000) yield t.mesh.userData.walls; } else for (const c of this.chunks.values()) for (const o of c.group.children) if (o.userData.walls) yield o.userData.walls;
  }
  // the clock of the drive goes on (session.js, every frame)
  clock(h) { if (this.sky.advance(h)) this.lightAll(this.sky.weatherId); }
  // the hour of the clock for 'sunrise' and 'sunset' here and today: the sun stands three degrees high, so the light is at its best
  sunHour(which) { const S = this.sky, g = S.geo; if (!g) return null; let best = null, m = 1; const [a, b] = which === 'sunrise' ? [4, 11] : [13, 20.5]; for (let h = a; h < b; h += 1 / 60) { const d = Math.abs(solarPosition(g.lat, g.lon, g.date, h).elev - 0.052); if (d < m) { m = d; best = h; } } return best; }
  hourOf(h) { return (h === TIMES.sunrise ? this.sunHour('sunrise') : h === TIMES.sunset ? this.sunHour('sunset') : null) ?? h; }
  setTime(h, weather) {
    this.sky.set(h, weather); this.lightAll(weather);
  }
  // everything in the world that follows daylight and weather
  lightAll(weather) {
    const night = this.sky.isNight; this.night = night;
    NIGHT.set(this.sky.night); NIGHT_U.value = this.sky.night; setInteriorLights(Math.max(this.sky.night, this.sky.weather.dark * 0.6) * 1.2);
    // wet weather: darker, glossier ballast, sleepers, rails and roads; puddles in the ground shader
    const wet = { clear: 0, cloudy: 0.05, snow: 0.15, fog: 0.3, rain: 0.75, monsoon: 1, storm: 0.95 }[weather] ?? 0; WET.value = wet; PAINT[0] = weather === 'fog' || weather === 'snow' ? 0.15 : wet; this.wet = wet;
    const T = TRACK_MAT; if (T.ballast) { T.ballast.roughness = 1 - wet * 0.45; T.ballast.color.copy(STONE).multiplyScalar(1 - wet * 0.35); T.sleeper.roughness = 0.95 - wet * 0.5; T.rail.roughness = 0.5 - wet * 0.3; T.railTop.roughness = 0.24 - wet * 0.14;
      T.chip.color.setScalar(1-wet*.35); T.chip.roughness=T.ballast.roughness;
      for (const key of ['rail','railTop','sleeper','ballast']) for (const m of [T._off[key], T._off[key + 4]]) if (m) {
        m.roughness=T[key].roughness;
        m.color.copy(T[key].color);
      } }
    const road = this.roadMat && this.roadMat(); if (road) { road.roughness = 0.9 - wet * 0.62; road.color.set(0xffffff).multiplyScalar(1 - wet * 0.3); }
    cloudShade.value = ({ clear: 0.5, cloudy: 0.95, snow: 0.72, rain: 0.25, monsoon: 0.12, fog: 0.05, storm: 0.15 }[weather] ?? 0.4) * (1 - this.sky.night);
    const S = stationMaterials(); S.lamp.emissiveIntensity = night ? 3 : 0.1; S.glass.emissiveIntensity = night ? 0.6 : 0; houseNight(night); hallNight(night);
    const hCols = this.horizons ? Object.values(this.horizons) : this.horizon ? [this.horizon] : [];
    for (const hm of hCols) hm.material.color.set(0xf2f4f5).lerp(new THREE.Color(0xa0a6ac), this.sky.weather.dark * 0.6).lerp(new THREE.Color(0xffc49a), this.sky.gold * 0.4).multiplyScalar(lerp(0.012, 1, clamp((this.sky.hemi0.k - 0.17) / 0.8, 0, 1) ** 1.6)).lerp(new THREE.Color(0x141a22), this.sky.night ** 2);
  }
  dispose() {
    CAST.leave(this); this.ties?.dispose(); if (this.land) { this.land.dispose(); this.route.land = null; } if (this.townLand) this.townLand.dispose();
    for (const i of [...this.chunks.keys()]) this.disposeChunk(i);
    for (const i of [...this.detail.keys()]) this.disposeDetail(i);
    for (const i of [...this.towns.keys()]) this.disposeTown(i); if (this.spans) for (const k of [...this.spans.keys()]) this.dropBridge(k); this.disposed = true;
    this.scene.remove(this.root, this.sky.dome, this.sky.hemi, this.sky.sun, this.sky.sun.target, this.sky.rain, this.sky.snow, this.traffic.group); this.traffic.fleet.dispose();
    this.birds.dispose(); this.walkers.dispose(); this.wild.dispose(); this.smoke.dispose(); if (this.splash) this.splash.dispose();
    const hList = this.horizons ? Object.values(this.horizons) : this.horizon ? [this.horizon] : [];
    for (const hm of hList) { this.scene.remove(hm); hm.geometry.dispose(); if (hm.material.map) hm.material.map.dispose(); hm.material.dispose(); }
    // crowds that live outside the world root (riders, walkers) and the sky meshes
    for (const g of [this.traffic.riders.g, this.walkers.group]) g.traverse((o) => { if (o.isMesh) { if (o.isInstancedMesh) o.dispose(); if (!o.geometry.userData.shared) o.geometry.dispose(); } });
    this.sky.dome.geometry.dispose(); this.sky.dome.material.dispose();
    this.sky.sun.shadow.dispose();
    this.sky.rain.geometry.dispose(); this.sky.rain.material.dispose();
    if (this.sky.snow) { this.sky.snow.geometry.dispose(); if (this.sky.snow.material.map) this.sky.snow.material.map.dispose(); this.sky.snow.material.dispose(); }
    this.groundMat.map.dispose(); this.groundMat.dispose(); this.sky.dispose();
  }
}

/* ---------- road traffic ----------
   Vehicles drive on the left in lanes along the parallel roads, the station-town streets and the level-crossing
   roads. Each follows the vehicle ahead with an intelligent-driver model (keeps a safe gap, brakes smoothly,
   brake lights on), two-wheelers filter past slow traffic, town junctions run signal cycles and everyone queues
   at closed level-crossing gates. Bodies and spinning wheels draw through an instanced fleet with a far LOD;
   riders and auto passengers sit in stable slots of instanced crowds. */
const MIX = {
  road: { bike: 22, scooter: 8, hatch: 14, compact: 8, sedan: 6, suv: 8, van: 4, cargo: 3, auto: 6, erick: 2, bus: 6, truck: 8, minitruck: 6, tractor: 4, cycle: 6 },
  fast: { hatch: 18, compact: 10, sedan: 12, suv: 14, van: 5, bus: 8, truck: 16, minitruck: 4 },
  town: { bike: 26, scooter: 18, auto: 14, erick: 8, hatch: 12, compact: 8, sedan: 5, suv: 4, cycle: 6, minitruck: 3, bus: 2, van: 3 },
};
function pickType(r, mix, region) { const m = { ...mix }; if (region === 'punjab') m.tractor = (m.tractor || 0) + 6; let tot = 0; for (const k in m) tot += m[k]; let x = r() * tot; for (const k in m) { x -= m[k]; if (x <= 0) return k; } return 'hatch'; }
class Riders { // stable slots in a few instanced crowds of seated people
  constructor(scene, region) {
    this.g = new THREE.Group(); scene.add(this.g); this.r = rng(91); this.kinds = region === 'punjab' ? ['rider', 'man2', 'turban2', 'salwar', 'tee'] : ['rider', 'man2', 'tee', 'salwar', 'woman']; this.sets = {};
    for (const k of this.kinds) { const n = 14, list = []; for (let i = 0; i < n; i++) list.push({ x: 0, y: -999, z: 0, mode: MODE.ride, phase: this.r() * 9, ...bodyFor(this.r, k), ...dressPerson(this.r, region, k) }); const im = crowd(k, list, { shadows: true }); im.frustumCulled = false; this.g.add(im); this.sets[k] = { im, list, free: [...Array(n).keys()].reverse() }; im.count = 0; im.visible = false; }
    this.m4 = new THREE.Matrix4(); this.hide = new THREE.Matrix4().makeTranslation(0, -999, 0);
  }
  // lowest free slot first, and the instance count trimmed to the highest slot in use: idle slots cost nothing
  take(kind, mode) { const s = this.sets[kind] || this.sets[this.kinds[0]]; const i = s.free.pop(); if (i === undefined) return null; setMode(s.im, i, mode); s.im.count = Math.max(s.im.count, i + 1); s.im.visible = true; return { s, i, kind }; }
  give(slot) { if (!slot) return; const s = slot.s; s.free.push(slot.i); s.free.sort((a, b) => b - a); s.im.setMatrixAt(slot.i, this.hide); let top = 0; for (let i = 0; i < s.list.length; i++) if (!s.free.includes(i)) top = i + 1; s.im.count = top; s.im.visible = top > 0; }
  place(slot, vm, x, y, z) { if (!slot) return; const b = slot.s.list[slot.i]; this.m4.makeTranslation(x, y, z).scale(new V3(b.girth, b.h, b.girth)); slot.s.im.setMatrixAt(slot.i, this.m4.premultiply(vm)); }
  end() { for (const s of Object.values(this.sets)) s.im.instanceMatrix.needsUpdate = true; }
  dispose() { this.g.parent && this.g.parent.remove(this.g); }
}
class Traffic {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); world.scene.add(this.group); this.r = rng(11);
    this.fleet = new Fleet(this.group, { max: 14, region: world.region, shadows: world.gfx.shadows !== 'off' }); this.cap = world.gfx.veg < 0.5 ? 24 : 46;
    this.riders = new Riders(this.group, world.region);
    this.cars = []; this.t = 0; this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new V3(); this.one = new V3(1, 1, 1);
  }
  get pool() { return this.cars; }
  spawnOn(lane, s, dir, mix) {
    const r = this.r, type = pickType(r, mix, dominantRegionAt(this.w.route,s)), def = model(type), info = INFO[type];
    const v0 = info.v[0] + r() * (info.v[1] - info.v[0]);
    const c = { ...lane, type, def, len: def.L, two: !!info.two, s, dir, v: v0 * 0.8, v0, lat: 0, latT: 0, paint: paintFor(type, r), spin: 0, brake: 0, ind: 0, indT: 0, seed: r() * 10, slots: [], acc: 0 };
    if (def.rider) { const kind = c.two && type !== 'cycle' ? (r() < 0.7 ? 'rider' : this.riders.kinds[1 + Math.floor(r() * 2)]) : this.riders.kinds[1 + Math.floor(r() * 2)]; c.slots.push([this.riders.take(kind, type === 'cycle' ? MODE.pedal : MODE.ride), def.rider]); }
    if (def.pillion && r() < 0.35) c.slots.push([this.riders.take(this.riders.kinds[3 + Math.floor(r() * 2)], MODE.ride), [...def.pillion, 'ride']]);
    if ((type === 'auto' || type === 'erick') && r() < 0.7) for (let k = 0; k < 1 + Math.floor(r() * 2); k++) c.slots.push([this.riders.take(this.riders.kinds[1 + Math.floor(r() * 4)], MODE.sit), [type === 'auto' ? -0.85 : -0.55, type === 'auto' ? 0.36 : 0.4, (k ? -1 : 1) * 0.28, 'sit']]);
    if(lane.kind==='town' && lane.town.userData.turns && c.len<6.2){
      const road=lane.town.userData.roads.find(rd=>Math.sign(rd[2])===Math.sign(c.d)&&Math.sign(rd[2]-c.d)===-dir);
      const js=lane.junctions.filter(j=>dir*(j-s)>32&&lane.town.userData.turns.has(j));
      if(road && js.length && r()<.58 && Math.abs(road[2]-c.d)<90)
        c.intent=planTurn(c,js[Math.floor(r()*js.length)],road[2]);
    }
    this.cars.push(c); return c;
  }
  despawn(c) { for (const [sl] of c.slots) this.riders.give(sl); this.cars.splice(this.cars.indexOf(c), 1); }
  // footprint of everything that might need traffic near the focus
  lanes(focusS) {
    const W = this.w, out = []; if (W.route.real) { if (!W.land) return out; const p = W.path.world(focusS); return W.land.lanesNear(p.x, p.z).map((L) => ((L.mix = L.k ? MIX.road : MIX.fast), L)); }
    for (const [a, b, d] of W.route.roads) if (b > focusS - 600 && a < focusS + 1000) out.push({ kind: 'road', id: 'r' + a, a, b, d, mix: MIX.road, max: 12 });
    // the two town roads beside the line run the whole length of a city; side streets belong to the piece they are in
    W.townZones.forEach((z, i) => { if (z.s1 < focusS - 600 || z.s0 > focusS + 1000) return; const hub = W.hubs[i], R0 = cityR0(z.st); if (!z.map) for (const d of [-46, R0]) { if (d > z.maxD || !W.dryAt(focusS, d, z)) continue; out.push({ kind: 'town', id: 'c' + i + ':' + d, a: z.s0 + 6, b: z.s1 - 6, d, mix: MIX.town, max: Math.round((z.k > 0.8 ? 8 : 5) * (hub.userData.activity || 1)), town: hub, junctions: hub.userData.junctions || [] }); }
      for (const f of z.flyovers) if (Math.abs(f - focusS) < 900) out.push({ kind: 'fo', id: 'f' + Math.round(f), f, zone: z, a: -1e9, b: 1e9, d: 0, mix: MIX.road, max: z.k > 0.8 ? 6 : 4 }); });
    for (const [i, t] of W.towns) for (const rd of t.userData.roads || []) if (rd[1] > focusS - 600 && rd[0] < focusS + 1000 && rd[2] !== -46 && !W.townZones.some((z) => rd[2] === cityR0(z.st) && rd[0] < z.s1 && rd[1] > z.s0)) out.push({ kind: 'town', id: 't' + i + ':' + rd[2], a: rd[0], b: rd[1], d: rd[2], mix: MIX.town, max: 3, town: t, junctions: t.userData.junctions || [] });
    if (W.townLand) { const p = W.path.world(focusS); for (const L of W.townLand.lanesNear(p.x, p.z)) { L.mix = L.k ? MIX.town : MIX.road; out.push(L); } }
    return out;
  }
  update(dt, focusS, camera) {
    const W = this.w, P = W.path, r = this.r; this.t += dt;
    // spawn along lanes, entering from beyond the view
    if (r() < dt * 3) for (const L of this.lanes(focusS)) {
      const n = this.cars.filter((c) => c.id === L.id).length; if (n >= L.max || this.cars.length >= this.cap) continue;
      const dir = r() < 0.5 ? 1 : -1, edge = focusS - dir * (500 + r() * 300);
      if (L.kind === 'fo') { const side = dir, pos = side * (flyoverFoot(L.zone, side, L.f) + (L.zone.map ? 10 : 60)); if (!this.cars.some((c) => c.id === L.id && c.side === side && Math.abs(c.pos - pos) < 25)) { const c = this.spawnOn(L, 0, 1, L.mix); Object.assign(c, { side, pos, end: flyoverFoot(L.zone, -side, L.f) + (L.zone.map ? 10 : 80), two: c.two }); } continue; }
      if (L.kind === 'real') { const s = clamp(L.x + (r() - 0.5) * 1100, 10, L.b - 10), way = L.one || dir; if (!this.cars.some((c) => c.id === L.id && c.dir === way && Math.abs(c.s - s) < 30)) this.spawnOn(L, s, way, L.mix); continue; }
      if (L.b - L.a < 80) continue;
      let s = clamp(edge, L.a + 25, L.b - 25); if (n < L.max * 0.4 && r() < 0.5) s = clamp(focusS + (r() - 0.3) * 600, L.a + 25, L.b - 25);
      if (this.cars.some((c) => c.id === L.id && c.dir === dir && Math.abs(c.s - s) < 30)) continue;
      this.spawnOn(L, s, dir, L.mix);
    }
    // level-crossing queues spawn/despawn far beyond visible hillsides (420 m)
    if (!W.route.real) for (const lc of W.layout.crossings) {
      if (Math.abs(lc.s - focusS) > 900) continue; const api = W.crossings.get(lc.id); if (!api) continue;
      for (const side of [-1, 1]) if (this.cars.filter((c) => c.kind === 'lc' && c.lc === lc.id && c.side === side).length < 4 && r() < dt * 0.6) {
        const pos = side * 420; if (this.cars.some((c) => c.kind === 'lc' && c.lc === lc.id && c.side === side && Math.abs(c.pos - pos) < 25)) continue;
        const c = this.spawnOn({ kind: 'lc', id: 'lc' + lc.id, a: -1e9, b: 1e9, d: 0 }, 0, 1, MIX.road); Object.assign(c, { lc: lc.id, api, side, pos });
      }
    }
    // car following (IDM) per lane and direction
    const groups = this._groups || (this._groups = new Map()); for (const l of groups.values()) l.length = 0;
    for (const c of this.cars) { if(c.turn)continue; const k = c.gk || (c.gk = c.kind === 'lc' || c.kind === 'fo' ? c.id + ':' + c.side : c.id + ':' + c.dir + (c.el ? 'e' : '')); let l = groups.get(k); if (!l) groups.set(k, (l = [])); l.push(c); }
    for (const list of groups.values()) {
      if (!list.length) continue; const lc = list[0].kind === 'lc' || list[0].kind === 'fo', fw = (c) => (lc ? -c.side * c.pos : c.dir * c.s);
      list.sort((a, b) => fw(b) - fw(a)); // leader first
      for (let i = 0; i < list.length; i++) {
        const c = list[i]; let gap = 1e9, vl = c.v0;
        for (let j = i - 1; j >= 0; j--) { const o = list[j]; if (c.two && !o.two && o.v < c.v0 * 0.8 && fw(o) - fw(c) < 25) { c.latT = 1; continue; } gap = fw(o) - fw(c) - (o.len + c.len) / 2; vl = o.v; break; }
        if (gap > 30 || !c.two) c.latT = 0;
        // red signal at a town junction / closed gates at a level crossing act as a stopped leader
        if (c.kind === 'town' && !c.el && c.junctions.length) { const red = this.signalRed(c.town); if (red) for (const sj of c.junctions) { const ahead = (sj - c.s) * c.dir; if (ahead > 4 && ahead < 45) { const g2 = ahead - 7 - c.len / 2; if (g2 < gap) { gap = g2; vl = 0; } } } }
        if (c.gates) for (const G of c.gates) { const api = W.crossings.get(G.id); if (!api || !api.down) continue; const e = (G.at - c.s) * c.dir - api.stop[c.dir * (G.up || 1) > 0 ? 0 : 1] - c.len / 2; if (e > -4 && e < gap) { gap = Math.max(0.5, e); vl = 0; } }
        if (lc && c.api && c.api.down) { const at = c.api.stop[c.side > 0 ? 1 : 0], stopGap = c.side * c.pos - at - c.len / 2; if (c.side * c.pos > at - 2 && stopGap < gap) { gap = stopGap; vl = 0; } }
        const a = c.two ? 2.2 : c.type === 'bus' || c.type === 'truck' ? 1.0 : 1.6, b = 2.6, s0 = c.two ? 1.2 : 2.2, T = c.two ? 0.9 : 1.4;
        const sS = s0 + Math.max(0, c.v * T + (c.v * (c.v - vl)) / (2 * Math.sqrt(a * b)));
        const nearStation=c.kind==='town'&&Math.abs(c.s-c.town.userData.centerS)<115;
        const turning=c.intent && (c.intent.s-c.s)*c.dir<24;
        const limit=Math.min(c.v0,turning?4.7:nearStation?7.2:c.kind==='town'?11:Infinity);
        if(turning)c.indT=2;
        c.acc = clamp(a * (1 - (c.v / limit) ** 4 - (sS / Math.max(gap, 0.3)) ** 2), -7, a);
      }
    }
    // integrate, pose and draw
    this.fleet.begin(); const cp = camera ? camera.position : this.v;
    for (let ci = this.cars.length - 1; ci >= 0; ci--) { const c = this.cars[ci];
      if(c.town && !c.town.parent){this.despawn(c);continue}
      if(c.turn)c.acc=clamp(4.8-c.v,-3,1.2);
      c.v = Math.max(0, c.v + c.acc * dt); const step = c.v * dt; c.brake += ((c.acc < -0.7 || c.v < 0.3 ? 1 : 0) - c.brake) * Math.min(1, dt * 6);
      c.lat += (c.latT - c.lat) * Math.min(1, dt * 1.5); c.spin += step / c.def.R;
      if (c.latT && c.indT <= 0) c.indT = 3; c.indT -= dt;
      let x, y, z, yaw;
      if(c.intent && (c.intent.s-c.s)*c.dir<=step) {
        const t=c.intent;
        const blocked=this.cars.some(o=>o!==c && o.town===c.town &&
          (o.turn?.junction===t.junction || (o.d===t.other && Math.abs(o.s-t.s)<25)));
        if(!blocked && !this.signalRed(c.town)){c.turn=t;c.lat=c.latT=0}
        c.intent=null;
      }
      if(c.turn){
        const t=c.turn;
        t.travel+=step;
        const [s,d,angle]=sampleTurn(t);
        const p=P.world(s,d,0);
        c.s=s;x=p.x;z=p.z;
        const roadD=Math.abs(d-c.d)<7?c.d:Math.abs(d-t.other)<7?t.other:d;
        y=Math.max(...[-1,1].flatMap(i=>[-1,1].map(j=>W.ground.height(s+i*2,roadD+j*3.5))))+.27;
        yaw=-p.h+(c.dir<0?PI:0)+angle;
        if(t.travel>=t.length){
          const busy=this.cars.some(o=>o!==c && o.town===c.town && o.d===t.other && o.dir===-c.dir && Math.abs(o.s-s)<12);
          if(busy){t.travel=t.length;c.v=0}
          else {c.d=t.other;c.dir*=-1;c.id=c.id.split(':')[0]+':'+c.d;c.gk=null;c.turn=null;const rd=(c.town.userData.roads||[]).find((q)=>q[2]===c.d);if(rd){c.a=rd[0];c.b=rd[1]}}
        }
      } else if (c.kind === 'real') { // along a road of the map
        c.s += c.dir * step; if (c.s < 6 || c.s > c.b - 6) { this.despawn(c); continue; } const o = (c.roads || W.land.roads).pose(c.road, c.s, this._o ||= {}), lane = c.dir * (c.one ? (c.two ? o.w * 0.5 : o.w * 0.12) : Math.max(c.two ? 1.4 : 1.15, o.w * (c.two ? 0.6 : 0.46))) - c.dir * c.lat * Math.min(1.3, o.w * 0.3), fp = this._fp ||= new V3(); P.world(focusS, 0, 0, fp); if (o.gone || (o.x - fp.x) ** 2 + (o.z - fp.z) ** 2 > 1e6) { this.despawn(c); continue; }
        x = o.x + o.tz * lane; z = o.z - o.tx * lane; y = o.y + 0.03; yaw = -Math.atan2(o.tz, o.tx) + (c.dir < 0 ? PI : 0); c.grade = o.grade * c.dir;
      } else if (c.kind === 'fo') { // over the railway on a flyover
        c.pos -= c.side * step; if (Math.sign(c.pos) === -c.side && Math.abs(c.pos) > c.end) { this.despawn(c); continue; }
        const h = P.at(c.f, {}).h, p = P.world(c.f, c.pos, 0), lane = c.side * (c.two ? 2.4 : 1.85); x = p.x + Math.cos(h) * lane; z = p.z + Math.sin(h) * lane; y = flyoverPose(W, c.zone, c.f, c.pos) + 0.03; yaw = -h + (c.side > 0 ? PI / 2 : -PI / 2);
        c.grade = Math.atan2(flyoverPose(W, c.zone, c.f, c.pos - c.side * 2) - flyoverPose(W, c.zone, c.f, c.pos + c.side * 2), 4);
      } else if (c.kind === 'lc') {
        c.pos -= c.side * step; if (Math.sign(c.pos) === -c.side && Math.abs(c.pos) > 460) { this.despawn(c); continue; }
        const cr = crossRoadY(P, W.ground, c.api.lc.s, c.pos), lane = c.side * (c.two ? 2.4 : 1.75);
        x = cr.x - cr.nx * lane; z = cr.z - cr.nz * lane; y = cr.y + 0.03;
        yaw = -Math.atan2(-cr.nx, cr.nz) + (c.side > 0 ? PI : 0);
        c.grade = -c.side * cr.grade;
      } else {
        c.s += c.dir * step;
        if (c.s < c.a + 8 || c.s > c.b - 8 || Math.abs(c.s - focusS) > 1100) { this.despawn(c); continue; }
        const el = c.kind === 'town' && c.d === -46 && c.town.userData.zone && c.town.userData.zone.elevated; // some take the raised road
        if (el) { const inn = c.s > el[0] && c.s < el[1], at = c.dir > 0 ? c.s - el[0] : el[1] - c.s; if (inn && !c.el && at < 12 && c.elAsk !== el[0]) { c.elAsk = el[0]; if (r() < 0.5) { c.el = true; c.gk = null; } } else if (!inn && c.el) { c.el = false; c.gk = null; } if (!inn) c.elAsk = null; }
        const up = c.el ? raisedPose(W, c.town.userData.zone, c.s) : null; c.grade = up ? Math.atan2(raisedPose(W, c.town.userData.zone, clamp(c.s + c.dir * 2, el[0], el[1]))[1] - raisedPose(W, c.town.userData.zone, clamp(c.s - c.dir * 2, el[0], el[1]))[1], 4) : 0;
        const rows = !up && (c.kind==='road' ? highwayRows(P,W.ground,c.a,c.b,c.d) : c.town?.userData.streets?.get(c.d));
        const offset = -c.dir*((c.two && !c.intent ? 2.3 : 1.75)-c.lat*1.3);
        if (rows) {
          const q=sampleRoad(rows,c.s);
          x=q.x+q.nx*offset; z=q.z+q.nz*offset; y=q.y+.03;
          yaw=-Math.atan2(-q.nx,q.nz)+(c.dir<0?PI:0); c.grade=q.grade*c.dir;
        } else {
          const d=up ? up[0] : c.d, p=P.world(c.s,d+offset);
          x=p.x; z=p.z; yaw=-p.h+(c.dir<0?PI:0);
          y=up ? up[1]+.04 : Math.max(W.ground.roadY(c.s,d),W.ground.height(c.s-2,d-3.5),
            W.ground.height(c.s+2,d+3.5),W.ground.height(c.s-2,d+3.5),W.ground.height(c.s+2,d-3.5))+.27;
        }
      }
      // suspension: dive under braking, squat when pulling away, a little road shake
      const pitch = clamp(-c.acc * 0.006, -0.03, 0.03), shake = Math.sin(this.t * 9 + c.seed) * 0.006 * Math.min(1, c.v / 10);
      this.q.setFromEuler(this.e.set(shake * 0.6, yaw, pitch + (c.grade || 0) + (c.two ? -c.lat * 0.1 : 0), 'YXZ'));
      this.m4.compose(this.v.set(x, y + shake, z), this.q, this.one);
      const near = (x - cp.x) ** 2 + (z - cp.z) ** 2 < (W.lite ? 3600 : 14400); // full model + spinning wheels within 60 m on phones, 120 m otherwise
      this.fleet.add(c.type, this.m4, c.paint, [c.brake, c.indT > 0 ? 1 : 0, 0, c.seed], c.spin, near);
      for (const [sl, [sx,sy,sz,pose]] of c.slots) {
        if(near) this.riders.place(sl,this.m4,sx,pose==='sit'?sy:sy-.9,sz);
        else if(sl) sl.s.im.setMatrixAt(sl.i,this.riders.hide);
      }
    }
    this.fleet.end(); this.riders.end();
    // traffic lights in towns
    for (const [, t] of W.towns) if (t.userData.sig) { const st = this.signalState(t); const S = t.userData.sig; S.red.emissiveIntensity = st === 2 ? 3 : 0.05; S.amber.emissiveIntensity = st === 1 ? 3 : 0.05; S.green.emissiveIntensity = st === 0 ? 3 : 0.05; }
  }
  signalState(town) { const ph = (this.t + (town.userData.sigOff || 0)) % 28; return ph < 16 ? 0 : ph < 19 ? 1 : 2; }
  signalRed(town) { return town.userData.sig ? this.signalState(town) !== 0 : false; }
}
