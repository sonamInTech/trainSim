import { planRivers, nearWater, riverChunk, crossingWater } from './waterways.js';
import {planTurn,sampleTurn} from './TownTurn.js';
import {localClimate,weatherAt} from './env/RegionalClimate.js';
import {strawTone} from './nature.js';
// World manager: streams 200 m chunks around the train (terrain, track, OHE, vegetation, villages,
// roads, stations, signals, crossings, bridges, tunnels, landmarks), plus sky, traffic and birds.
import { THREE, V3, PI, rng, canvasTex, lerp, clamp, smooth } from '../lib/util.js';
import { ROUTES, Path, buildLayout, biomeWeightsAt, dominantRegionAt, resolveRoute } from './route.js';
import { Ground, terrainChunk, REGION_CFG, coastalShoreDist } from './terrain.js';
import { initTrackMaterials, trackChunk, netTrackChunk } from './track.js';
import { RailwayNetworkManager, LINE_D, offsetPath } from '../rail/network.js';
import { LINE_DS } from './route.js';
import { bakeStatic } from '../lib/bake.js';
const bakeIt = (grp, w, tag) => { const r = bakeStatic(grp); (w.bakeLog ||= []).push([tag, r.before, r.after]); return grp; };
import { initPrefabs, groundTexture, PREFAB, VC, shared } from './props.js';
import { setTreeRenderer, NIGHT_U } from './nature.js';
import { buildStation, stationMaterials } from './station.js';
import { Fleet, model, INFO, paintFor, setParkFar, setVehicleLite } from './vehicles.js';
import { setMode , setCreatureLite } from './creatures.js';
import { buildSignal, buildBoard, buildCrossing, buildBridge, buildTunnel, buildVillage, buildVillageGen, buildLandmark, vegetationChunk, roadChunk, roadDAt, crossRoadY, featureMats, tracksideChunk, buildWaterfall, canalChunk, roadBridge } from './features.js';
import { SkySystem } from './sky.js';
import { buildRegionalEnvironmentChunk } from './env/EnvironmentStreamingManager.js';
import { blendedFogDensityFor } from './env/WeatherManager.js';
import { STATION_GEO, enu, distKm } from '../data/geo.js';
import { upgradeGround, cloudShade, detailChunk, initTrees, fieldAt, WET } from './nature.js';
import { TRACK_MAT } from './track.js';
import { buildTown, buildOSM, osmLoad } from './city.js';
import { setInteriorLights } from '../lib/materials.js';
import { Walkers, Smoke, Birds as LifeBirds, crowd, dressPerson, dressAnimal, personKind, bodyFor, MODE, HUMAN_KINDS, NIGHT, trainSeg } from './life.js';

export const CH = 200;
export class World {
  constructor(scene, renderer, routeId) {
    this.scene = scene; this.route = resolveRoute(routeId); this.path = new Path(this.route);
    this.layout = buildLayout(this.route, this.path); this.net = new RailwayNetworkManager(this.route, this.path, this.layout); this.ground = new Ground(this.route, this.path, this.layout, this.net);
    const lite = ['mobile', 'low'].includes((window.__gfx || {}).preset); this.lite = lite; this.ground.lite=lite;
    initPrefabs(lite); initTrackMaterials(lite); setCreatureLite(lite); setVehicleLite(lite); stationMaterials();
    this.region = this.route.region;
    this.month=new Date().getMonth()+1;
    this.groundMat = upgradeGround(new THREE.MeshStandardMaterial({ map: groundTexture(this.region), vertexColors: true, roughness: 1 }), this.region);
    setTreeRenderer(renderer); initTrees(); this.detail = new Map(); this.gfx = window.__gfx || { veg: 1, shadows: 'high', preset: 'high', weather: 'full' }; this.quality = this.gfx.veg >= 0.9 ? 'high' : this.gfx.veg >= 0.5 ? 'medium' : 'low'; this.drawBehind = 500; this.drawAhead = 1700; this.weatherFx = this.gfx.weather;
    this.root = new THREE.Group(); scene.add(this.root);
    this.sky = new SkySystem(scene, renderer, this.region);
    this.chunks = new Map(); this.signals = new Map(); this.crossings = new Map(); this.stations = new Map(); this.anim = [];
    this.horizon = this.makeHorizon();
    if (this.horizons) { for (const hm of Object.values(this.horizons)) scene.add(hm); }
    else if (this.horizon) scene.add(this.horizon);
    this.renderer = renderer; this.wind = new V3(1.4, 0, 0.5); this.roadMat = () => featureMats().road;
    this.towns = new Map(); this.osm = {}; this.townZones = this.layout.stations.map((st) => { const k = st.size === 'major' ? 1 : st.size === 'medium' ? 0.6 : 0.25; const bench=this.ground.benches.find(b=>b.s===st.s); return { st, halfS: bench?.half ?? 160 + 520 * k, maxD: bench?.width ?? 100 + 430 * k }; });
    // a Punjab distributary leaves each main canal and runs beside the line for a couple of km
    this.canals = [];
    if (this.region === 'punjab' || this.region === 'gangetic' || this.region === 'grand') for (const br of this.route.bridges) if (br.type === 'canal') {
      const d = -38, a = br.s + 25, b = Math.min(br.s + 2600, this.path.length - 50), gaps = [];
      for (const z of this.townZones) gaps.push([z.st.s - z.halfS - 40, z.st.s + z.halfS + 40]);
      for (const c of this.route.crossings) gaps.push([c - 14, c + 14]);
      for (const [ra, rb, rd] of this.route.roads) if (Math.abs(rd - d) < 14) gaps.push([ra - 10, rb + 10]);
      for (const o of this.route.bridges) if (o !== br) gaps.push([o.s - o.len / 2 - 20, o.s + o.len / 2 + 20]);
      if (b > a + 200) this.canals.push({ a, b, d, gaps:gaps.sort((x,y)=>x[0]-y[0]) });
    }
    this.ground.canals = this.canals;
    // Named waterfalls and extra scenic falls share one streamable model.
    const candidates = [];
    this.waterfalls = this.route.landmarks.filter(l=>l.type==='waterfall').map(l=>[l.s,Math.sign(l.d)]);
    for (let s=3000;s<this.path.length-300;s+=450) {
      if (!['himalaya','ghats','konkan'].includes(dominantRegionAt(this.route,s))) continue;
      if (this.route.tunnels.some(t=>s>t.s0-100 && s<t.s1+100) ||
          this.route.bridges.some(br=>Math.abs(br.s-s)<br.len/2+100) ||
          this.townZones.some(z=>Math.abs(z.st.s-s)<z.halfS+135) ||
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
    this.ground.rivers = planRivers(this);
    this.hamlets = this.makeHamlets().filter(([hs, hd]) => this.net.nearTrack(hs, hd) > 70 && !nearWater(this.ground,hs,hd,55));
    this.geo = this.makeGeo(); if (this.geo) this.sky.geo = this.geo;
    // station towns: zones are known up front (so trees and hamlets keep out); buildings stream in near the train
    for (const st of this.layout.stations) osmLoad(this.route.id + ':' + st.id).then((d) => { if (d && !this.disposed) { this.osm[st.id] = d; if (this.towns.has(st.index)) this.disposeTown(st.index); } });
    this.traffic = new Traffic(this); this.birds = new LifeBirds(this);
    this.walkers = new Walkers(this, this.quality === 'low' ? 12 : this.quality === 'medium' ? 24 : 40);
    this.smoke = new Smoke(scene, this.quality === 'low' ? 600 : 1800);
    this.night = false;
  }
  // Distant backdrop: three ridge layers with atmospheric perspective (farther = lighter, bluer, hazier),
  // tree-line silhouettes on the ridges, and a soft fade into the ground haze at the bottom.
  makeHorizon() {
    if (this.route.biomes?.length) {
      this.horizons = {};
      for (const b of this.route.biomes) if (!this.horizons[b.region]) this.horizons[b.region] = this.makeHorizonMesh(b.region);
      return this.horizons[this.route.biomes[0].region];
    }
    return this.makeHorizonMesh(this.region);
  }
  makeHorizonMesh(reg) {
    const L = (reg === 'punjab' || reg === 'gangetic' || reg === 'bengal' || reg === 'kerala') ? [[0.06, 0.88, '#7d8a86', 3, 1, 0.012], [0.05, 0.9, '#5f7066', 5, 1, 0.02]]
      : (reg === 'coastal_tn' || reg === 'coastal_ap') ? [[0.07, 0.88, '#8fa3a8', 3, 0, 0.01], [0.06, 0.9, '#5d7a5e', 5, 1, 0.022]]
      : (reg === 'ghats' || reg === 'konkan' || reg === 'foothill' || reg === 'assam') ? [[(reg === 'foothill' || reg === 'assam') ? 0.34 : 0.62, (reg === 'foothill' || reg === 'assam') ? 0.71 : 0.62, '#8ea3a6', 1, 0, 0.006], [(reg === 'foothill' || reg === 'assam') ? 0.26 : 0.48, (reg === 'foothill' || reg === 'assam') ? 0.79 : 0.74, reg === 'assam' ? '#4f7a62' : '#5f7f74', 2, 1, 0.012], [(reg === 'foothill' || reg === 'assam') ? 0.19 : 0.32, (reg === 'foothill' || reg === 'assam') ? 0.86 : 0.84, reg === 'assam' ? '#2f5a3e' : '#3f6150', 4, 1, 0.02]]
      : reg === 'himalaya' ? [[0.46, 0.58, '#eef5fb', 2, 0, 0.004], [0.38, 0.68, '#9cb0bf', 3, 0, 0.008], [0.28, 0.78, '#425d4c', 5, 1, 0.018]]
      : reg === 'deccan' ? [[0.24, 0.74, '#9a8c82', 1, 0, 0], [0.18, 0.82, '#7d6e62', 2, 0, 0], [0.12, 0.88, '#665a4e', 4, 1, 0.01]]
      : reg === 'coalbelt' ? [[0.20, 0.76, '#7b7c7d', 1, 0, 0], [0.14, 0.84, '#595854', 3, 0, 0]]
      : [[0.5, 0.66, '#b9a58e', 1, 0, 0], [0.36, 0.78, '#a08467', 2, 0, 0], [0.22, 0.86, '#8a6c50', 4, 0, 0]];
    const tex = canvasTex(4096, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      L.forEach(([amp, base, col, seed, trees, tf], li) => {
        const r = rng(seed * 17), ph = [r() * 6, r() * 6, r() * 6, r() * 6, r() * 6], ys = [];
        for (let x = 0; x <= w; x += 2) { const u = x / w * Math.PI * 2;
          let n = reg === 'himalaya' && li < 2
            ? 0.22 + 0.34 * (1 - Math.abs(Math.sin(u * 3 + ph[0]))) + 0.22 * (1 - Math.abs(Math.sin(u * 7 + ph[1]))) + 0.12 * Math.sin(u * 19 + ph[2]) + 0.06 * Math.sin(u * 43 + ph[3])
            : 0.5 + 0.22 * Math.sin(u * 3 + ph[0]) + 0.14 * Math.sin(u * 7 + ph[1]) + 0.08 * Math.sin(u * 17 + ph[2]) + 0.05 * Math.sin(u * 41 + ph[3]) + 0.025 * Math.sin(u * 97 + ph[4]);
          if (trees) n += (Math.sin(x * 0.9 + ph[0]) * 0.5 + 0.5) * Math.abs(Math.sin(x * 0.13 + ph[1])) * tf * (reg === 'punjab' || reg === 'gangetic' ? 4 : 1);
          ys.push(h * clamp(base - amp * clamp(n, 0, 1.0), 0.02, 1.0)); }
        const top = Math.max(0, Math.min(...ys)), gr = g.createLinearGradient(0, top, 0, h); const c = new THREE.Color(col);
        if (reg === 'himalaya' && li === 0) {
          gr.addColorStop(0, '#f6fafe'); gr.addColorStop(0.42, '#dce8f2'); gr.addColorStop(0.75, '#a8bccb'); gr.addColorStop(1, 'rgba(221,232,242,0)');
        } else if (reg === 'himalaya' && li === 1) {
          gr.addColorStop(0, '#edf4fa'); gr.addColorStop(0.36, '#9eb3c3'); gr.addColorStop(0.72, '#697e8c'); gr.addColorStop(1, 'rgba(221,232,242,0)');
        } else {
          gr.addColorStop(0, col); gr.addColorStop(0.55, '#' + c.clone().lerp(new THREE.Color(0xdfe5e8), 0.35).getHexString()); gr.addColorStop(1, 'rgba(223,229,232,0)');
        }
        g.fillStyle = gr; g.beginPath(); g.moveTo(0, h); ys.forEach((y, k) => g.lineTo(k * 2, y)); g.lineTo(w, h); g.closePath(); g.fill();
        if (reg !== 'punjab' && reg !== 'gangetic') { g.save(); g.clip(); g.globalAlpha = reg === 'himalaya' && li < 2 ? 0.16 : 0.05; for (let k = 0; k < 400; k++) { g.fillStyle = r() < (reg === 'himalaya' && li === 0 ? 0.65 : 0.5) ? '#fff' : '#2a3d52'; g.fillRect(r() * w, top + r() * (h - top), 20 + r() * 80, 2 + r() * 5); } g.restore(); }
      });
    });
    tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = 2;
    const flatHor = ['punjab', 'gangetic', 'bengal', 'kerala', 'coastal_tn', 'coastal_ap'].includes(reg);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1300, 1300, flatHor ? 120 : reg === 'himalaya' ? 440 : 340, 64, 1, true), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, color: 0xffffff }));
    if(['konkan','kerala','coastal_tn','coastal_ap'].includes(reg)){
      const pos=m.geometry.attributes.position,rgba=[],side=['konkan','kerala'].includes(reg)?-1:1;
      for(let i=0;i<pos.count;i++)rgba.push(1,1,1,1-smooth(.01,.45,side*pos.getZ(i)/1300));
      m.geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgba,4));
      m.material.vertexColors=true; m.userData.coastal=true;
    }
    m.renderOrder = -5; m.userData.yoff = flatHor ? 40 : reg === 'himalaya' ? 150 : 120; return m;
  }
  // Real-world frame: rotation theta maps the world onto true east/north so the line between the first and last
  // stations runs on its real bearing; lat/lon of the route midpoint drives the sun.
  makeGeo() {
    const sts = this.layout.stations, a = sts[0] && STATION_GEO[sts[0].id], b = sts[sts.length - 1] && STATION_GEO[sts[sts.length - 1].id];
    if (!a || !b) return null;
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
    if (nearWater(this.ground,s,d,7)) return true;
    for (const f of this.ground.falls) if (Math.abs(s-f.s)<17 && d*f.side>0 && d*f.side<105) return true;
    const ad = Math.abs(d);
    if (ad < 14 || this.net.nearTrack(s, d) < 14) return true;
    for (const [vs, vd] of this.route.villages) if (Math.abs(s - vs) < 78 && Math.abs(d - vd) < 62) return true;
    for (const [hs, hd] of this.hamlets) if (Math.abs(s - hs) < 44 && Math.abs(d - hd) < 36) return true;
    if (this.inTown(s, d)) return true;
    for (const c of this.canals) if (s > c.a && s < c.b && Math.abs(d - c.d) < 7) return true;
    for (const st of this.layout.stations) if (s > st.s0 - 60 && s < st.s1 + 60 && ad < 70) return true;
    for (const [a, b, rd] of this.route.roads) if (s > a && s < b && Math.abs(d - rd) < 9) return true;
    for (const c of this.route.crossings) if (Math.abs(s - c) < 10) return true;
    for (const br of this.route.bridges) if (Math.abs(s - br.s) < (br.type === 'canal' ? 12 : br.len * 0.35)) return true;
    for (const t of this.route.tunnels || []) if (s > t.s0 - 60 && s < t.s1 + 60 && ad < 16) return true; // the cuttings; the hill over the bore takes trees
    for (const lm of this.route.landmarks) if (lm.type !== 'pylons' && Math.abs(s - lm.s) < (lm.type === 'fort' ? 220 : 70) && Math.abs(d - lm.d) < (lm.type === 'fort' ? 220 : 70)) return true;
    if (coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations) > -42) return true;
    return false;
  }
  buildChunk(i) { const it = this.buildChunkGen(i); while (!it.next().done); }
  // Chunk construction is a generator: the streaming scheduler runs a few stages per frame within a time
  // budget, so new scenery never causes a visible hitch.
  *buildChunkGen(i) {
    const s0 = i * CH, s1 = Math.min(s0 + CH, this.path.length - 1), g = new THREE.Group(), dyn = [];
    const R = this.route, P = this.path, inside = (s) => s >= s0 && s < s1;
    this.chunks.set(i, { group: g, dyn, building: true }); this.root.add(g);
    g.add(terrainChunk(this.ground, s0, s1, this.groundMat)); yield;
    { const net = this.net, tc = trackChunk(P, s0, s1, { bridges: R.bridges, electrified: R.electrified, tunnels: R.tunnels || [], mastAt: (s) => net.mastSide(s, 0, net.section('L1', s)) }); g.add(tc); const c = P.world((s0 + s1) / 2, 0, 0); for (const o of tc.children) if (o.userData.nearOnly) (this.nearOnly ||= new Map()).set(o, [c, o.userData.nearOnly, i]);
      const nc = netTrackChunk(P, s0, s1, net, { bridges: R.bridges, electrified: R.electrified, tunnels: R.tunnels || [] }); g.add(nc); for (const o of nc.children) if (o.userData.nearOnly) this.nearOnly.set(o, [c, o.userData.nearOnly, i]); } yield;
    { const veg = vegetationChunk(P, this.ground, this.region, s0, s1, i * 7919 + 13, (s, d) => this.avoid(s, d), this.gfx.veg); g.add(veg); (this.vegLod ||= new Map()).set(i, veg); } yield;
    for (const [a, b, d] of R.roads) if (b > s0 && a < s1) g.add(roadChunk(P, this.ground, Math.max(a, s0), Math.min(b, s1), d, a, b));
    for (const k of this.ground.decks) { const c = (k.s0 + k.s1) / 2; if (c >= s0 && c < s1) g.add(roadBridge(P, this.ground, k)); } // road bridges over canals and rivers
    g.add(bakeIt(tracksideChunk(P, this.ground, s0, s1, this.layout.stations, i * 313 + 1, (s) => this.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 40) || (this.route.tunnels || []).some((t) => s > t.s0 - 40 && s < t.s1 + 40) || this.layout.stations.some((st) => s > st.s0 - 380 && s < st.s1 + 380) || this.layout.crossings.some((c) => Math.abs(s - c.s) < 30), this.net), this, 'trackside'));
    for (const reach of this.ground.rivers) if (reach.b>s0 && reach.a<s1)
      g.add(riverChunk(P,reach,Math.max(s0,reach.a),Math.min(s1,reach.b),featureMats().river));
    for (const c of this.canals) if (c.b > s0 && c.a < s1) g.add(canalChunk(P, this.ground, Math.max(c.a, s0), Math.min(c.b, s1), c));
    for (const [ws, side] of this.waterfalls) if (inside(ws)) { const wf = buildWaterfall(P, this.ground, ws, side); g.add(wf); const e = { pos: wf.userData.mist, rate: 9, spread: 5, rise: 0.8, s0: 2, s1: 9, life: 4, alpha: 0.22, shade: 0.95 }; this.smoke.emitters.add(e); dyn.push(['smoke', e]); }
    this.layout.stations.forEach((st) => { if (inside(st.s)) { const api = buildStation(P, st, st.region || (this.region === 'grand' ? dominantRegionAt(R, st.s) : this.region), st.index + 1, { lineD: LINE_DS }); const bk = bakeStatic(api.group); (this.bakeLog ||= []).push(['station ' + st.id, bk.before, bk.after]); g.add(api.group); this.stations.set(st.index, api); dyn.push(['st', st.index]); } });
    for (const sg of this.net.signals) if (inside(sg.s)) { const api = buildSignal(P, sg); g.add(api.group); this.signals.set(sg.id, api); dyn.push(['sig', sg.id]); }
    for (const bd of this.layout.boards) if (inside(bd.s)) g.add(buildBoard(P, bd));
    for (const lc of this.layout.crossings) if (inside(lc.s)) { const api = buildCrossing(this.net.double ? offsetPath(P, LINE_D.L2 / 2) : P, lc, this.ground); g.add(api.group); this.crossings.set(lc.id, api); dyn.push(['lc', lc.id]); }
    yield;
    for (const br of R.bridges) if (inside(br.s)) { g.add(crossingWater(P,br,featureMats().river),buildBridge(P, this.ground, br)); if (this.net.double) g.add(buildBridge(offsetPath(P, LINE_D.L2), this.ground, br)); }
    (R.tunnels || []).forEach((t, k) => { if (inside(t.s0)) g.add(buildTunnel(P, t, k)); });
    const towns = [];
    for (let k = 0; k < R.villages.length; k++) { const [s, d] = R.villages[k]; if (inside(s)) { yield; const vg = yield* buildVillageGen(P, this.ground, this.region, s, d, k * 31 + 5); g.add(vg); towns.push([vg, s, d, false]); } }
    for (let k = 0; k < this.hamlets.length; k++) { const [s, d, n] = this.hamlets[k]; if (inside(s)) { yield; const vg = yield* buildVillageGen(P, this.ground, this.region, s, d, k * 97 + 3, { n, spread: 0.55 }); g.add(vg); towns.push([vg, s, d, true]); } }
    yield;
    for (const rg of buildRegionalEnvironmentChunk(this, s0, s1, i * 9719 + 41, (s, d) => this.avoid(s, d), dyn)) g.add(rg);
    yield;
    yield* this.lifeChunk(i, s0, s1, g, dyn, towns); yield;
    R.landmarks.forEach((lm, k) => { if (lm.type === 'waterfall') return; if (inside(lm.s) || (lm.type === 'pylons' && i === 0)) { const lg = buildLandmark(P, this.ground, lm, this.region === 'grand' ? dominantRegionAt(R, lm.s) : this.region, k + 3); g.add(lg);
      if (lm.type === 'kiln') { const p = P.world(lm.s, lm.d, 0); const e = { pos: new V3(p.x, this.ground.height(lm.s, lm.d) + 32.5, p.z), rate: 7, spread: 1.2, rise: 2.6, s0: 3, s1: 16, life: 14, alpha: 0.45, shade: 0.28 }; this.smoke.emitters.add(e); dyn.push(['smoke', e]); } if (lg.userData.spin) { this.anim.push(lg); dyn.push(['anim', lg]); } } });
    this.chunks.get(i).building = false;
  }
  // grass, flowers, crops and rocks exist only near the camera
  avoidNear(s, d) {
    if (Math.abs(d)>21 && nearWater(this.ground,s,d)) return true;
    const ad = Math.abs(d);
    if (ad < 4.8 || this.net.nearTrack(s, d) < 4.8) return true;
    for (const st of this.layout.stations) if (s > st.s0 - 25 && s < st.s1 + 25 && d > -34 && d < (st.rightMax || 9.5) + 10) return true;
    for (const [a, b, rd] of this.route.roads) if (s > a - 4 && s < b + 4 && Math.abs(d - rd) < 4.6) return true;
    for (const c of this.route.crossings) if (Math.abs(s - c) < 5.5 && ad < 165) return true;
    for (const br of this.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + 8) return true;
    for (const t of this.route.tunnels || []) if (s > t.s0 - 6 && s < t.s1 + 6 && ad < 80) return true;
    for (const [vs, vd] of this.route.villages) if (Math.abs(s - vs) < 70 && Math.abs(d - vd) < 56) return true;
    for (const [hs, hd] of this.hamlets) if (Math.abs(s - hs) < 42 && Math.abs(d - hd) < 34) return true;
    for (const c of this.canals) if (s > c.a - 2 && s < c.b + 2 && Math.abs(d - c.d) < 5.5) return true;
    if (this.inTown(s, d, 24)) return true;
    if (coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations) > -42) return true;
    return false;
  }
  inTown(s, d, dMin = 26) { if (!this.townZones) return false; const ad = Math.abs(d); for (const z of this.townZones) if (Math.abs(s - z.st.s) < z.halfS && ad > dMin && ad < z.maxD + 15) return true; return false; }
  *buildTownGen(i) {
    const st = this.layout.stations[i], g0 = new THREE.Group(); this.towns.set(i, g0); this.root.add(g0);
    const data = this.osm[st.id], roadMat = featureMats().road;
    const g = data ? yield* buildOSM(this, st, data, roadMat) : yield* buildTown(this, st, roadMat);
    if (g) g0.add(g); g0.userData.osm = !!data; g0.userData.stats = g && g.userData.stats; g0.userData.walk = (g && g.userData.walk) || []; for (const k of ['roads', 'junctions', 'sig', 'sigOff','turns','centerS','activity']) if (g && g.userData[k] !== undefined) g0.userData[k] = g.userData[k];
  }
  disposeTown(i) { const g = this.towns.get(i); if (!g) return; this.jobs = (this.jobs || []).filter((j) => !(j.kind === 't' && j.i === i)); this.root.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && m.userData && m.userData.own) m.dispose(); }); this.towns.delete(i); }
  buildDetail(i) { const it = this.buildDetailGen(i); while (!it.next().done); }
  *buildDetailGen(i) {
    const s0 = i * CH, s1 = Math.min(s0 + CH, this.path.length - 1), g = new THREE.Group();
    g.userData.c = this.path.world((s0 + s1) / 2, 0, 0); this.detail.set(i, g); this.root.add(g);
    yield* detailChunk(this.path, this.ground, this.region, s0, s1, i * 4513 + 7, (s, d) => this.avoidNear(s, d), this.gfx.veg * (this.lite ? 0.55 : 1), g);
  }
  disposeDetail(i) { const g = this.detail.get(i); if (!g) return; this.jobs = (this.jobs || []).filter((j) => !(j.kind === 'd' && j.i === i)); this.root.remove(g); g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); this.detail.delete(i); }
  // people, animals and birds for one chunk, drawn as a handful of instanced, GPU-animated crowds
  *lifeChunk(i, s0, s1, g, dyn, towns) {
    const P = this.path, G = this.ground, r = rng(i * 7717 + 29), reg = this.region === 'grand' ? dominantRegionAt(this.route, (s0 + s1) / 2) : this.region, lists = {};
    const add = (kind, s, d, mode, o = {}) => {
      // safety: nobody stands or walks within reach of a running train (gangmen and crossing queues keep their own wider limits)
      if (Math.abs(d) < (o.minD ?? 14) || this.net.nearTrack(s, d) < (o.minD ?? 14)) return;
      for (const st of this.layout.stations) if (s > st.s0 - 40 && s < st.s1 + 40 && Math.abs(d) < 30) return;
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
    for (const lc of this.layout.crossings) if (lc.s >= s0 && lc.s < s1) for (const side of [-1, 1]) { for (let k = 0; k < 2 + Math.floor(r() * 3); k++) { const kid = r() < 0.25; add(kid ? 'kid' : personKind(r, reg, 'street'), lc.s + (r() < 0.5 ? -1 : 1) * (3.9 + r() * 0.8), side * (11.5 + k * 1.6 + r()), kid ? MODE.wave : r() < 0.4 ? MODE.talk : MODE.idle, { force: true, minD: 10, yaw: faceTrack(lc.s, side) }); } }
    for (const [kind, list] of Object.entries(lists)) if (list.length) { yield; g.add(crowd(kind, list, { shadows: this.gfx.shadows !== 'off' && this.gfx.shadows !== 'low', lod: true, far: this.gfx.veg < 0.5 ? 40 : 70 })); }
  }
  disposeChunk(i) {
    const c = this.chunks.get(i); if (!c) return;
    this.jobs = (this.jobs || []).filter((j) => !(j.kind === 'c' && j.i === i));
    for (const [k, id] of c.dyn) { if (k === 'smoke') this.smoke.emitters.delete(id); if (k === 'st') this.stations.delete(id); if (k === 'sig') this.signals.delete(id); if (k === 'lc') this.crossings.delete(id); if (k === 'anim') this.anim = this.anim.filter((a) => a !== id); }
    this.root.remove(c.group);
    c.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const m = o.material; if (m && m.userData && m.userData.own) { if (m.map) m.map.dispose(); m.dispose(); }
    });
    this.chunks.delete(i); if (this.vegLod) this.vegLod.delete(i); if (this.nearOnly) for (const [o, v] of this.nearOnly) if (v[2] === i) this.nearOnly.delete(o);
  }
  setDrawDistance(behind, ahead) { this.drawBehind = behind; this.drawAhead = ahead; }
  wanted(focusS) { const a = Math.max(0, Math.floor((focusS - this.drawBehind) / CH)), b = Math.min(Math.floor((this.path.length - 2) / CH), Math.floor((focusS + this.drawAhead) / CH)); return [a, b]; }
  parkFar() { setParkFar(({ mobile: 45, low: 60, medium: 100, high: 120, ultra: 150 }[this.gfx.preset] || 120) * (this.lodScale || 1)); }
  preload(focusS) { this.parkFar(); for (const j of this.jobs || []) while (!j.it.next().done); this.jobs = []; for (const z of this.townZones || []) if (Math.abs(focusS - z.st.s) - z.halfS < 600 && !this.towns.has(z.st.index)) { const it = this.buildTownGen(z.st.index); while (!it.next().done); } const [a, b] = this.wanted(focusS); for (let i = a; i <= b; i++) if (!this.chunks.has(i)) this.buildChunk(i); const fc = Math.floor(focusS / CH); for (let i = fc - 1; i <= fc + 2; i++) if (i >= 0 && i * CH < this.path.length - 2 && !this.detail.has(i)) this.buildDetail(i); }
  update(dt, focusS, focusPos, camera, train) {
    shared.time.value += dt;
    const [a, b] = this.wanted(focusS);
    this.jobs = this.jobs || [];
    // queue the nearest missing chunk and near-detail block, then spend at most ~5 ms per frame building
    if (!this.jobs.some((j) => j.kind === 'c')) for (let k = 0; k <= 2*(b - a); k++) { const i = Math.floor(focusS / CH) + (k % 2 ? -Math.ceil(k / 2) : Math.ceil(k / 2)); if (i >= a && i <= b && !this.chunks.has(i)) { this.jobs.push({ kind: 'c', i, it: this.buildChunkGen(i) }); break; } }
    const fc = Math.floor(focusS / CH), da = fc - 1, db = fc + 2;
    if (!this.jobs.some((j) => j.kind === 'd')) for (const i of [fc, fc + 1, fc - 1, fc + 2]) if (i >= 0 && i * CH < this.path.length - 2 && !this.detail.has(i)) { this.jobs.push({ kind: 'd', i, it: this.buildDetailGen(i) }); break; }
    for (const z of this.townZones) { const i = z.st.index, dist = Math.abs(focusS - z.st.s) - z.halfS; if (dist < this.drawAhead && !this.towns.has(i) && !this.jobs.some((j) => j.kind === 't' && j.i === i)) this.jobs.push({ kind: 't', i, it: this.buildTownGen(i) }); else if (dist > this.drawAhead + 700 && this.towns.has(i)) this.disposeTown(i); }
    const t0 = performance.now(), budget = this.lite ? 3.2 : 4.8;
    while (this.jobs.length && performance.now() - t0 < budget) { const j = this.jobs[0]; if (j.it.next().done) this.jobs.shift(); }
    for (const i of [...this.chunks.keys()]) if (i < a - 1 || i > b + 1) this.disposeChunk(i);
    for (const i of [...this.detail.keys()]) if (i < da - 1 || i > db + 1) this.disposeDetail(i);
    const weights=biomeWeightsAt(this.route,focusS);
    const climate=weatherAt(weights,localClimate(this.route,focusS),this.month);
    this.sky.climate=climate;
    strawTone.value=climate.straw;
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
    this.scene.fog.density=(this.horizons?this.scene.fog.density:this.sky.baseFogDensity)*climate.haze;
    const t = shared.time.value;
    for (const st of this.stations.values()) {
      st.elapsed=(st.elapsed||0)+dt;
      const distance=Math.abs(focusS-st.st.s)-st.st.platLen/2;
      if(distance>650 || (distance>160 && st.elapsed<.13)) continue;
      st.update(Math.min(st.elapsed,.14),t,train);st.elapsed=0;
    }
    for (const lg of this.anim) { if (lg.userData.spin) for (const s of lg.userData.spin) s.rotation.x += dt * 0.9; }
    // shadow budget: only objects near the shadow-map box cast (every 10th frame; spheres cached for static objects)
    if (((this._sf = (this._sf || 0) + 1) % 10) === 0 && this.sky.sun.castShadow) {
      const c = this.sky.sun.target.position, reach = this.lite ? this.sky.shadowHalf + 8 : this.sky.shadowHalf * 1.5 + 20, sph = this._sph || (this._sph = new THREE.Sphere());
      this.root.traverse((o) => {
        if (!o.isMesh) return; const u = o.userData;
        if (u.castOrig === undefined) { u.castOrig = o.castShadow; if (!o.castShadow) return; }
        if (!u.castOrig) return;
        if (!u.wsph) { const b = o.isInstancedMesh ? (o.boundingSphere || (o.computeBoundingSphere(), o.boundingSphere)) : (o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)); if (!b) return; o.updateWorldMatrix(true, false); u.wsph = b.clone().applyMatrix4(o.matrixWorld); }
        sph.copy(u.wsph); const dx = sph.center.x - c.x, dz = sph.center.z - c.z; o.castShadow = Math.sqrt(dx * dx + dz * dz) - sph.radius < reach;
      });
    }
    // small track parts (rail clips) only near the camera
    if (this.nearOnly) { const cp = camera.position; for (const [o, [c, r]] of this.nearOnly) o.visible = (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 < (r + 110) ** 2; }
    // tree LOD: whole chunks switch between real trees and impostors by distance
    // battery saver only: ground cover (grass, flowers, crops, pebbles) only in the detail chunks
    // within ~330 m; the painted ground texture carries the colour beyond that
    { const G = window.__gfx || this.gfx, cull = !!G.battery, cp = camera.position;
      for (const g of this.detail.values()) { const c = g.userData.c; g.visible = !cull || !c || (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 < 330 * 330; } }
    this.parkFar(); if (this.vegLod) { const far = Math.min(({ mobile: 100, low: 110, medium: 170, high: 250, ultra: 380 }[this.gfx.preset] || 240), (window.__gfx || this.gfx).battery ? 170 : 1e9) * (this.lodScale || 1), cp = camera.position;
      for (const veg of this.vegLod.values()) for (const e of veg.userData.lods) { const c = e[2], lo = (e[4] && far<=175 && cp.distanceToSquared(focusPos)<10000) || (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 > far * far * (e[3] ? .87 : 1.09); if (e[3] !== lo) { e[3] = lo; e[0].visible = !lo; e[1].visible = lo; } } }
    { const pf = window.__app && window.__app.perf, t = pf ? pf.t() : 0; this.traffic.update(dt, focusS, camera); if (pf) pf.add('traffic', pf.t() - t); }
    this.birds.update(dt, focusPos, focusS);
    if (train) { train.headWorld(trainSeg.a.value); const lv = train.vehicles[train.vehicles.length - 1]; trainSeg.b.value.setFromMatrixPosition(lv.group.matrixWorld); }
    this.walkers.update(dt, focusS);
    const dbs = this._db || (this._db = new THREE.Vector2()); this.renderer.getDrawingBufferSize(dbs); this.smoke.setScale(dbs.y);
    this.smoke.update(dt, this.wind, this.sky, this.scene);
  }
  setTime(h, weather) {
    this.sky.set(h, weather);
    const night = this.sky.isNight; this.night = night;
    NIGHT.set(this.sky.night); NIGHT_U.value = this.sky.night; setInteriorLights(Math.max(this.sky.night, this.sky.weather.dark * 0.6) * 1.2);
    // wet weather: darker, glossier ballast, sleepers, rails and roads; puddles in the ground shader
    const wet = { clear: 0, cloudy: 0.05, snow: 0.15, fog: 0.3, rain: 0.75, monsoon: 1, storm: 0.95 }[weather] ?? 0; WET.value = wet; this.wet = wet;
    const T = TRACK_MAT; if (T.ballast) { T.ballast.roughness = 1 - wet * 0.45; T.ballast.color.set(0xd8d4cc).multiplyScalar(1 - wet * 0.35); T.sleeper.roughness = 0.95 - wet * 0.5; T.rail.roughness = 0.5 - wet * 0.3; T.railTop.roughness = 0.18 - wet * 0.12; }
    const road = this.roadMat && this.roadMat(); if (road) { road.roughness = 0.9 - wet * 0.62; road.color.set(0xffffff).multiplyScalar(1 - wet * 0.3); }
    cloudShade.value = ({ clear: 0.5, cloudy: 0.95, snow: 0.72, rain: 0.25, monsoon: 0.12, fog: 0.05, storm: 0.15 }[weather] ?? 0.4) * (1 - this.sky.night);
    const S = stationMaterials(); S.lamp.emissiveIntensity = night ? 3 : 0.1; S.glass.emissiveIntensity = night ? 0.6 : 0;
    const hCols = this.horizons ? Object.values(this.horizons) : this.horizon ? [this.horizon] : [];
    for (const hm of hCols) hm.material.color.set(0xf2f4f5).lerp(new THREE.Color(0x141a22), this.sky.night).lerp(new THREE.Color(0xa0a6ac), this.sky.weather.dark * 0.6 * (1 - this.sky.night)).lerp(new THREE.Color(0xffc49a), (1 - this.sky.night) * smooth(4.2, 6.0, Math.abs(this.sky.hours - 12)) * 0.35);
  }
  dispose() {
    for (const i of [...this.chunks.keys()]) this.disposeChunk(i);
    for (const i of [...this.detail.keys()]) this.disposeDetail(i);
    for (const i of [...this.towns.keys()]) this.disposeTown(i); this.disposed = true;
    this.scene.remove(this.root, this.sky.dome, this.sky.hemi, this.sky.sun, this.sky.sun.target, this.sky.rain, this.sky.snow, this.traffic.group); this.traffic.fleet.dispose();
    this.birds.dispose(); this.walkers.dispose(); this.smoke.dispose();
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
    this.fleet = new Fleet(this.group, { max: 14, region: world.region, shadows: world.gfx.shadows !== 'off' }); this.cap = world.gfx.veg < 0.5 ? 22 : 36;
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
    const W = this.w, out = [];
    for (const [a, b, d] of W.route.roads) if (b > focusS - 600 && a < focusS + 1000) out.push({ kind: 'road', id: 'r' + a, a, b, d, mix: MIX.road, max: 12 });
    for (const [i, t] of W.towns) for (const rd of t.userData.roads || []) if (rd[1] > focusS - 600 && rd[0] < focusS + 1000) out.push({ kind: 'town', id: 't' + i + ':' + rd[2], a: rd[0], b: rd[1], d: rd[2], mix: MIX.town, max: rd[3] > 8 ? Math.round(5*(t.userData.activity||1)) : 3, town: t, junctions: t.userData.junctions || [] });
    return out;
  }
  update(dt, focusS, camera) {
    const W = this.w, P = W.path, r = this.r; this.t += dt;
    // spawn along lanes, entering from beyond the view
    if (r() < dt * 3) for (const L of this.lanes(focusS)) {
      const n = this.cars.filter((c) => c.id === L.id).length; if (n >= L.max || this.cars.length >= this.cap) continue;
      const dir = r() < 0.5 ? 1 : -1, edge = focusS - dir * (500 + r() * 300);
      if (L.b - L.a < 80) continue;
      let s = clamp(edge, L.a + 25, L.b - 25); if (n < L.max * 0.4 && r() < 0.5) s = clamp(focusS + (r() - 0.3) * 600, L.a + 25, L.b - 25);
      if (this.cars.some((c) => c.id === L.id && c.dir === dir && Math.abs(c.s - s) < 30)) continue;
      this.spawnOn(L, s, dir, L.mix);
    }
    // level-crossing queues spawn/despawn far beyond visible hillsides (420 m)
    for (const lc of W.layout.crossings) {
      if (Math.abs(lc.s - focusS) > 900) continue; const api = W.crossings.get(lc.id); if (!api) continue;
      for (const side of [-1, 1]) if (this.cars.filter((c) => c.kind === 'lc' && c.lc === lc.id && c.side === side).length < 4 && r() < dt * 0.6) {
        const pos = side * 420; if (this.cars.some((c) => c.kind === 'lc' && c.lc === lc.id && c.side === side && Math.abs(c.pos - pos) < 25)) continue;
        const c = this.spawnOn({ kind: 'lc', id: 'lc' + lc.id, a: -1e9, b: 1e9, d: 0 }, 0, 1, MIX.road); Object.assign(c, { lc: lc.id, api, side, pos });
      }
    }
    // car following (IDM) per lane and direction
    const groups = this._groups || (this._groups = new Map()); for (const l of groups.values()) l.length = 0;
    for (const c of this.cars) { if(c.turn)continue; const k = c.gk || (c.gk = c.kind === 'lc' ? c.id + ':' + c.side : c.id + ':' + c.dir); let l = groups.get(k); if (!l) groups.set(k, (l = [])); l.push(c); }
    for (const list of groups.values()) {
      if (!list.length) continue; const lc = list[0].kind === 'lc', fw = (c) => (lc ? -c.side * c.pos : c.dir * c.s);
      list.sort((a, b) => fw(b) - fw(a)); // leader first
      for (let i = 0; i < list.length; i++) {
        const c = list[i]; let gap = 1e9, vl = c.v0;
        for (let j = i - 1; j >= 0; j--) { const o = list[j]; if (c.two && !o.two && o.v < c.v0 * 0.8 && fw(o) - fw(c) < 25) { c.latT = 1; continue; } gap = fw(o) - fw(c) - (o.len + c.len) / 2; vl = o.v; break; }
        if (gap > 30 || !c.two) c.latT = 0;
        // red signal at a town junction / closed gates at a level crossing act as a stopped leader
        if (c.kind === 'town' && c.junctions.length) { const red = this.signalRed(c.town); if (red) for (const sj of c.junctions) { const ahead = (sj - c.s) * c.dir; if (ahead > 4 && ahead < 45) { const g2 = ahead - 7 - c.len / 2; if (g2 < gap) { gap = g2; vl = 0; } } } }
        if (lc && c.api.down) { const ahead = -c.side * c.pos - (-c.side * c.side * 11); const stopGap = c.side * c.pos - 11 - c.len / 2; if (c.side * c.pos > 9 && stopGap < gap) { gap = stopGap; vl = 0; } }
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
          else {c.d=t.other;c.dir*=-1;c.id=c.id.split(':')[0]+':'+c.d;c.gk=null;c.turn=null}
        }
      } else if (c.kind === 'lc') {
        c.pos -= c.side * step; if (Math.sign(c.pos) === -c.side && Math.abs(c.pos) > 460) { this.despawn(c); continue; }
        const L = c.api.lc, cr = crossRoadY(P, W.ground, L.s, c.pos), sr = cr.sr;
        const h = P.at(sr, {}).h, p = P.world(sr, c.pos, 0), lane = c.side * (c.two ? 2.4 : 1.75);
        x = p.x + Math.cos(h) * lane; z = p.z + Math.sin(h) * lane; y = cr.y + 0.03; yaw = -h + (c.side > 0 ? PI / 2 : -PI / 2);
      } else {
        c.s += c.dir * step;
        if (c.s < c.a + 8 || c.s > c.b - 8 || Math.abs(c.s - focusS) > 1100) { this.despawn(c); continue; }
        const baseD = c.kind === 'road' ? roadDAt(c.a, c.b, c.d, c.s) : c.d;
        const d = baseD - c.dir * ((c.two && !c.intent ? 2.3 : 1.75) - c.lat * 1.3), p = P.world(c.s, d, 0);
        const surfY = c.kind === 'town'
          ? Math.max(W.ground.roadY(c.s, baseD), W.ground.height(c.s - 2, baseD - 3.5), W.ground.height(c.s + 2, baseD + 3.5), W.ground.height(c.s - 2, baseD + 3.5), W.ground.height(c.s + 2, baseD - 3.5)) + 0.27
          : (W.ground.deckAt && W.ground.deckAt(c.s, c.d) && Math.abs(baseD - c.d) <= 4 ? W.ground.roadY(c.s, c.d) : Math.max(W.ground.height(c.s, d - 2.5), W.ground.height(c.s, d + 2.5), W.ground.height(c.s, d))) + 0.13;
        x = p.x; z = p.z; y = surfY; yaw = -p.h + (c.dir < 0 ? PI : 0);
      }
      // suspension: dive under braking, squat when pulling away, a little road shake
      const pitch = clamp(-c.acc * 0.006, -0.03, 0.03), shake = Math.sin(this.t * 9 + c.seed) * 0.006 * Math.min(1, c.v / 10);
      this.q.setFromEuler(this.e.set(shake * 0.6, yaw, pitch + (c.two ? -c.lat * 0.1 : 0), 'YXZ'));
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
