import { crossBend, roadDAt } from './roadShape.js';
import { roadRows, sampleRoad, ribbonGeometry } from './roadRibbon.js';
import { photo, weather } from './photo.js';
import { waterStrip, weir, tinted } from './waterways.js';
import {localClimate} from './env/RegionalClimate.js';
import { nearWater } from './waterways.js';
// Line-side features: colour-light signals, boards, level crossings, bridges, tunnels,
// villages, roads, landmarks and instanced vegetation/animal scatter.
import { Kit, civil, CONC, STONES, mul } from './civil.js';
import { roadSeg, roadPier, facing } from './roadDeck.js';
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, rng, FONT, lerp, clamp, smooth, noise2, insulatorGeo, textDecal } from '../lib/util.js';
import { frameAt, stationMaterials } from './station.js';
import { sweep } from './track.js';
import { PREFAB, VC, FOLIAGE, shared } from './props.js';
import { reachOf } from './trees.js';
import { TREES, initTrees, treeMesh, treeVariants, NearSet, woodsMesh, plantTrees, waterMaterial, fieldLayout, FIELD_PERIOD } from './nature.js';
import { crowd, dressAnimal, MODE } from './creatures.js';
import { NIGHT } from './life.js';
import { biomeWeightsAt, dominantRegionAt } from './route.js';
import { forestAt, forestGen, farMix, forestKinds, snowy, SNOW } from './forest.js';
import { WOOD_LOD, DEEP_LOD } from './foliage.js';
import { cityLook, villageKind } from './cityStyles.js';
import { Builder, wl } from './buildings.js';
import { villageHouse, villageLook, SHRINES } from './landmarks.js';
import { prepareFacades } from './facades.js';

const C = (h) => new THREE.Color(h);
// Shared offline PBR tiles. Colours use sRGB, surface data stays linear.
// Preserve the eight-metre road repeat through bends and streaming cuts.
function roadFinish(kind) {
  const dirt=kind==='gravel';
  const map=photo(dirt ? 'verge' : kind==='marked' ? 'highway' : 'street');
  const normalMap=photo(dirt ? 'verge-n' : 'tar-n',{srgb:false});
  const roughnessMap=dirt ? null : photo('tar-r',{srgb:false});
  for (const tile of [map,normalMap,roughnessMap]) if (tile) {
    tile.anisotropy=8;
    tile.wrapS=THREE.ClampToEdgeWrapping;
  }
  const strength=dirt ? .72 : .55;
  return new THREE.MeshStandardMaterial({map,normalMap,normalScale:new THREE.Vector2(strength,strength),
    roughnessMap,roughness:1,metalness:0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
}
const FM = {};
export function featureMats() { return fm(); }
function fm() {
  if (FM.steel) return FM;
  FM.steel = weather(new THREE.MeshStandardMaterial({ color: 0x7b8286, roughness: 0.6, metalness: 0.15 }));
  FM.black = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.6 });
  FM.white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 });
  FM.concrete = weather(new THREE.MeshStandardMaterial({ color: 0xa39e94, roughness: 0.95 }));
  FM.stone = weather(new THREE.MeshStandardMaterial({ color: 0x8b8378, roughness: 0.95, side: THREE.DoubleSide }));
  FM.rock = new THREE.MeshStandardMaterial({ color: 0x5f5a50, roughness: 1, side: THREE.DoubleSide, flatShading: true });
  FM.girder = weather(new THREE.MeshStandardMaterial({ color: 0x5c6468, roughness: 0.65, metalness: 0.15 }));
  FM.water = waterMaterial(0x2d5658);
  FM.river = waterMaterial(0x33747c,{opacity:1,scale:.12,flow:[.047,.018]});
  FM.stream = waterMaterial(0xffffff,{opacity:1,scale:.12,flow:[.047,.018]}); FM.stream.vertexColors = true; /* the waters under the bridges, each in its own colour */
  FM.lining = new THREE.MeshStandardMaterial({color:0x86826f,roughness:.93,side:THREE.DoubleSide});
  FM.road = roadFinish('marked');
  FM.lane = roadFinish('lane');
  FM.gravel = roadFinish('gravel');
  FM.red = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.5 });
  FM.yellow = new THREE.MeshStandardMaterial({ color: 0xf2c21b, roughness: 0.5 });
  FM.mist = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
  return FM;
}
function boardTex(draw, w = 256, h = 256) { const t = canvasTex(w, h, draw); const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide }); m.userData.own = true; return m; }

export { buildSignal } from './railSignal.js';
/* ---------- line-side boards ---------- */
export function buildBoard(path, bd, yards = null) {
  let d = -3, s = bd.s; if (yards) for (const o of [0, 12, -12, 24, -24, 40, -40, 60, -60]) { const q = yards.clear(s + o, -3, -1, 2.3); if (q !== null && q > -6) { d = q; s += o; break; } } // beside a turnout it stands a little further on
  const M = fm(), f = frameAt(path, s, d, 0); f.name = 'board'; const b = new Batch();
  if (bd.type === 'km') {
    b.add(box(0.2, 1.1, 0.2), M.white, 0, 0.3, 0); b.build(f);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3), boardTex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `800 ${h * 0.55}px ${FONT.bar}`; g.textAlign = 'center'; g.fillText(String(bd.km), w / 2, h * 0.7); }, 128, 192));
    t.position.set(-0.105, 0.6, 0); t.rotation.y = -PI / 2; f.add(t); return f;
  }
  b.add(cyl(0.04, 2.4, 8), M.steel, 0, 1.2, 0); b.build(f);
  const txt = bd.type === 'whistle' ? 'W/L' : bd.type === 'term' ? 'T/P' : String(bd.v);
  const round = bd.type === 'limit' || bd.type === 'warn';
  const geo = round ? new THREE.CircleGeometry(0.38, 24) : new THREE.PlaneGeometry(0.7, 0.55);
  const m = boardTex((g, w, h) => { g.fillStyle = bd.type === 'warn' ? '#f2c21b' : bd.type === 'limit' ? '#ffffff' : '#f2c21b'; g.fillRect(0, 0, w, h); if (round) { g.lineWidth = 22; g.strokeStyle = bd.type === 'limit' ? '#c81e1e' : '#111'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 12, 0, PI * 2); g.stroke(); } g.fillStyle = '#111'; g.font = `800 ${h * 0.42}px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h * 0.54); });
  const p = new THREE.Mesh(geo, m); p.position.set(-0.05, 2.5, 0); p.rotation.y = -PI / 2; f.add(p);
  return f;
}
/* ---------- the road of a level crossing (its gates: gates.js) ---------- */
// a highway crossing the track at s, spanning out into the distant hills (-580..580 m) following terrain & bend
function crossingSample(path, ground, s, d) {
  const p = path.at(s, {}), sr = s + crossBend(d);
  const ty = ground ? Math.max(ground.height(sr,d),ground.height(sr-4,d),ground.height(sr+4,d))+.16 : p.y+.04;
  const isDbl = !!(ground && ground.net && ground.net.double);
  const trackMin = -3.8, trackMax = isDbl ? 9.1 : 3.8;
  const inTrack = d >= trackMin && d <= trackMax;
  const edgeD = d < trackMin ? trackMin - d : d - trackMax;
  // Road sits slightly below rail running top (-0.045) inside the track zone so gleaming rails cut clearly through the asphalt
  return { sr, y: inTrack ? p.y - 0.045 : lerp(p.y - 0.045, ty, smooth(0, 24, edgeD)) };
}
export function crossingRows(path,ground,s) {
  const cache=ground && (ground.crossingRows ||= new Map());
  if (cache?.has(s)) return cache.get(s);
  const rows=[];
  for (let d=-580;d<=580;d+=4) {
    const {sr,y}=crossingSample(path,ground,s,d), p=path.world(sr,d);
    rows.push({s:d,x:p.x,z:p.z,y,fixed:d>=-4 && d<=(ground?.net?.double?10:4)});
  }
  roadRows(rows,3.5);
  cache?.set(s,rows);
  return rows;
}
export function crossRoadY(path,ground,s,d) {
  return sampleRoad(crossingRows(path,ground,s),d);
}
/* ---------- parallel road segment with smooth curved horizon exits at both ends ---------- */
export { roadDAt };
// Test the actual curved exits and crossings, not just the main highway
// offset. Houses in classic villages are scattered on both sides of them.
export function nearHighway(ground,s,d,radius) {
  const margin=radius+4.6;
  for (const c of ground.crossings || []) {
    if (Math.abs(s-c)>margin+26 || Math.abs(d)>580+margin) continue;
    const bend=crossBend(d);
    if (Math.abs(s-c-bend)<margin*1.03) return true;
  }
  for (const [a,b,offset] of ground.route?.roads || []) {
    if (s<a-margin || s>b+margin) continue;
    const lo=Math.max(a,s-margin), hi=Math.min(b,s+margin);
    for (let x=lo;x<hi+3;x+=3) {
      const u=Math.min(x,hi);
      if (Math.hypot(s-u,d-roadDAt(a,b,offset,u))<margin+1) return true;
    }
  }
  return false;
}
export function highwayRows(path,ground,a,b,d) {
  const cache=ground.highwayRows ||= new Map(), key=[a,b,d].join(':');
  if (cache.has(key)) return cache.get(key);
  const rows=[],at=[a];
  for (let s=a;s<b-.01;) { const e=Math.min(s-a,b-s)<364 ? 2.5 : 5; s=s+e*1.4>b ? b : s+e; at.push(s); } // closer on the curved exits
  for (const s of at) {
    const dc=roadDAt(a,b,d,s), p=path.world(s,dc);
    const deck=!!ground.deckAt?.(s,d) && Math.abs(dc-d)<4;
    let y=(deck ? ground.roadY(s,d) : Math.max(ground.height(s,dc-4),ground.height(s,dc),
      ground.height(s,dc+4)))+.1;
    for (const c of ground.crossings || []) if (Math.abs(s-c)<12 && Math.abs(dc-d)<12)
      y=Math.max(y,crossRoadY(path,ground,c,dc).y-.04-.1*smooth(5,12,Math.abs(s-c)));
    rows.push({s,x:p.x,z:p.z,y,deck,fixed:deck});
  }
  roadRows(rows,3.6,.17);
  cache.set(key,rows);
  return rows;
}
export function roadChunk(path,ground,s0,s1,d,ra=s0,rb=s1) {
  const road=highwayRows(path,ground,ra,rb,d);
  const rows=[sampleRoad(road,s0),...road.filter(p=>p.s>s0+.001 && p.s<s1-.001),sampleRoad(road,s1)];
  const m=new THREE.Mesh(ribbonGeometry(rows),fm().road); m.receiveShadow=true;
  return m;
}
/* ---------- road bridge where a road beside the line crosses a canal or river ---------- */
// The road ribbon itself is the deck surface; this adds footways, kerbs, parapets, the slab edge, piers in the water,
// abutments and the earth embankment under the ramps.
export function roadBridge(path, ground, k) {
  const K = new Kit(), g = new THREE.Group(), Q = civil(), ry = (s) => ground.roadY(s, k.d) + 0.08, H = 3.6, W = 5.3, at = (s) => { const p = path.at(s, {}), nx = -Math.sin(p.h), nz = Math.cos(p.h); return { x: p.x + nx * k.d, y: ry(s), z: p.z + nz * k.d, nx, nz, w: W, s, gl: 0, gr: 0 }; }, P = (o, u, h) => [o.x + o.nx * u, o.y + h, o.z + o.nz * u];
  const a = k.s0 - 2, z = k.s1 + 2, n = Math.max(2, Math.ceil((z - a) / 6)); for (let i = 0; i < n; i++) { const p = at(lerp(a, z, i / n)), q = at(lerp(a, z, (i + 1) / n)); roadSeg(K, p, q, { deck: true, stripe: i === 0 || i === n - 1, depth: 1.25 }); for (const e of [-1, 1]) { facing(K, Q.conc, P(p, e * H, 0.18), P(q, e * H, 0.18), P(q, e * W, 0.18), P(p, e * W, 0.18), CONC, 0, 1, 0); facing(K, Q.conc, P(p, e * H, 0), P(q, e * H, 0), P(q, e * H, 0.18), P(p, e * H, 0.18), CONC, -e * p.nx, 0, -e * p.nz); } }
  // the ramps stand on banks paved with stone
  for (const [u, v] of [[k.a, a], [z, k.b]]) { const m = Math.max(1, Math.ceil((v - u) / 6)); for (let i = 0; i < m; i++) { const p = at(lerp(u, v, i / m)), q = at(lerp(u, v, (i + 1) / m)); for (const e of [-1, 1]) { const f = (o) => [o.x + o.nx * e * 6.6, ground.height(o.s, k.d + e * 6.6) - 0.6, o.z + o.nz * e * 6.6]; facing(K, Q.stone, f(p), f(q), P(q, e * H, 0), P(p, e * H, 0), mul(STONES.buff, 0.85), e * p.nx, 0.4, e * p.nz); } } }
  const wy = path.at(k.br.s, {}).y - k.br.depth, span = k.s1 - k.s0, np = Math.max(1, Math.round(span / 13)); for (let i = 0; i <= np; i++) { const o = at(k.s0 + span * i / np), top = o.y - 1.25, end = i === 0 || i === np; if (!end) { roadPier(K, o.x, o.z, top, Math.min(wy, ground.height(o.s, k.d)), o.nx, o.nz, W, { t: 1.4 }); continue; } K.at(new THREE.Matrix4().makeRotationY(-Math.atan2(-o.nx, o.nz)).setPosition(o.x, top, o.z)); const low = Math.min(wy, ground.height(o.s, k.d) - 1) - top - 1; K.box(Q.stone, -1.2, 1.2, low, 0, -W - 0.4, W + 0.4, STONES.buff, 'y'); K.box(Q.conc, -1.3, 1.3, -0.4, 0.04, -W - 0.5, W + 0.5, CONC); K.at(null); }
  K.build(g); return g;
}
/* ---------- villages, landmarks ---------- */
const PAL = {
  punjab: ['#e9dfcc', '#d9c4a3', '#f2efe7', '#c9b28e', '#ead7b5', '#b9a58a'],
  rajasthan: ['#e0b989', '#d4a373', '#efd7b0', '#c98f5b', '#e8c69a', '#b6865a'],
  foothill: ['#efe6cf', '#e8dfc8', '#d9e4dc', '#edd9b8', '#dfe8d4'],
  ghats: ['#efe6cf', '#f4e3a6', '#d9e6e0', '#f1d0b5', '#e6efc9', '#c9d6e8'],
  konkan: ['#f2e4ce', '#e6b89c', '#f4edd8', '#d99a7e', '#e8dfd1', '#f3d8b6'],
  himalaya: ['#efeae0', '#d8d4ca', '#c9b9a6', '#e6dfd2', '#b8c4c8', '#d8c2a8'],
  gangetic: ['#e8d8c0', '#d6b694', '#efe5d6', '#c89e78', '#e6caa6', '#c2b098'],
};
// Village or hamlet: houses of the region (kind: see villageKind in cityStyles.js), trees in the yards, cots, hand pumps, haystacks, a shrine with a flag, a shop, a pond, lamp posts and wires.
// Returns the group with userData.spots (open ground for people/animals) and userData.chimneys (smoke).
export function buildVillage(...a) { const it = buildVillageGen(...a); let r; do r = it.next(); while (!r.done); return r.value; }
export function* buildVillageGen(path, ground, region, s, d, seed, { n: nOpt, spread = 1, kind = null, lite = false } = {}) {
  const regEff = region === 'grand' ? dominantRegionAt(ground.route, s) : region;
  const S = stationMaterials(), M = fm(), r = rng(seed), b = new Batch(), g = new THREE.Group();
  const n = nOpt || 10 + Math.floor(r() * 14), houses = [], spots = [], chimneys = [];
  const P = (ss, dd) => { const p = path.world(ss, dd, 0); return { x: p.x, z: p.z, h: p.h, y: ground.height(ss, dd) }; };
  const frameM = (ss, dd, yaw, y) => { const p = P(ss, dd); return new THREE.Matrix4().compose(new V3(p.x, y ?? p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new V3(1, 1, 1)); };
  const put = (m, geo, mat, x, y, z, c, rx = 0, ry = 0, rz = 0) => { const mm = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1)); b.addM(geo, mat, m.clone().multiply(mm), c); };
  const pal = PAL[regEff] || PAL.punjab;
  const free = (ss, dd, rad) => { if (Math.abs(dd) < 22) return false; for (const h of houses) if (Math.hypot(h.s - ss, h.d - dd) < h.r + rad + 1.2) return false; return true; };
  // the houses themselves come from landmarks.js: raw brick in Bihar, painted kothis in Punjab, ikra and tin in Assam ...
  prepareFacades({ lite }); const B = new Builder({ tile: 1e6 }), look = villageLook(kind || { punjab: 'punjab', rajasthan: 'raj', ghats: 'konkan', konkan: 'konkan', himalaya: 'snow', bengal: 'bengal', assam: 'assam', kerala: 'kerala', coastal_tn: 'tamil', coastal_ap: 'andhra', deccan: 'deccan', foothill: 'central', coalbelt: 'jharkhand' }[regEff]);
  for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
    const ss = s + (r() - 0.5) * 140 * spread, dd = d + (r() - 0.5) * 110 * spread, kd = wl(r, look.h), rad = { punjab: 9.6, kerala: 9.6, raj: 7.4, jhopa: 3.2, small: 4 }[kd] || 6;
    if (!free(ss, dd, rad) || nearHighway(ground,ss,dd,rad+2)) continue;
    const levels = [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]].map(([u, v]) => ground.height(ss + u * rad * .6, dd + v * rad * .6)), base = Math.max(...levels); if (base - Math.min(...levels) > 2.4) continue;
    i++; houses.push({ s: ss, d: dd, r: rad }); const p = P(ss, dd), yaw = -p.h + (r() < 0.5 ? 0 : PI) + (r() - 0.5) * 0.35, dz = kd === 'punjab' || kd === 'kerala' ? -2.6 : 0;
    B.lod = (Math.abs(dd) < 160 ? 0 : 1) + (lite ? 1 : 0); B.at(p.x + dz * Math.sin(yaw), p.z + dz * Math.cos(yaw), base, yaw); const out = villageHouse(B, kd, r, look.pal[Math.floor(r() * look.pal.length)]); if (base - Math.min(...levels) > 0.8) B.box(0, -2.5, dz ? 1 : 0, out[0], 2.48, out[1], '#7d766a'); B.b = B.t.main;
    if (r() < 0.32) { const q = out[2] || [-out[0] * 0.3, 3.4, 0], [cx, cz] = B.world(q[0], q[2]); chimneys.push(new V3(cx, base + q[1], cz)); }
    const m = frameM(ss, dd, yaw, base), ex = r(), hx = out[0] / 2 + (ex < 0.5 ? 1.2 : 2); // cots, hand pumps and haystacks in the yards
    if (kind !== 'snow' && B.lod < 2) {
      if (ex < 0.3) { put(m, box(1.9, 0.08, 0.9), S.wood, hx, 0.45, 0, null); put(m, box(1.8, 0.04, 0.8), S.plain, hx, 0.51, 0, C('#d9c9a0')); for (const [lx, lz] of [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]]) put(m, box(0.07, 0.45, 0.07), S.wood, hx + lx, 0.22, lz, null); }
      else if (ex < 0.5) { put(m, box(0.6, 0.1, 0.6), S.plain, -hx, 0.05, 0, C('#8e8a82')); put(m, cyl(0.08, 0.9, 8), S.plain, -hx, 0.5, 0, C('#2f6b3a')); put(m, box(0.5, 0.06, 0.06), S.plain, -hx + 0.25, 0.95, 0, C('#2f6b3a'), 0, 0, -0.3); }
      else if (ex < 0.68 && regEff !== 'ghats') { put(m, cyl(1.4, 1.6, 12, 1.5), S.plain, hx, 0.8, 1, C('#c9a75a')); put(m, new THREE.ConeGeometry(1.55, 1.5, 12), S.plain, hx, 2.35, 1, C('#b8954a')); }
    }
    if (i % 2 === 0) yield;
  }
  if (n >= 6) { // the village shrine, in the manner of the region
    const [sh, k0, rad] = look.shrine || ['nagara', 0.5, 5]; for (let k = 0; k < 14; k++) { const ss = s + (r() - 0.5) * 130 * spread, dd = d + (r() - 0.5) * 100 * spread; if (!free(ss, dd, rad) || nearHighway(ground,ss,dd,rad+2)) continue; houses.push({ s: ss, d: dd, r: rad }); const p = P(ss, dd); B.num = 5; B.lod = lite ? 1 : 0; B.at(p.x, p.z, p.y + 0.05, -p.h + (dd > 0 ? PI : 0), k0); SHRINES[sh](B, r); break; } }
  B.build(g); yield;
  { const kinds = look.trees || VILLAGE_TREES[kind] || ['neem', 'mango', 'neem'], list = []; for (let k = 0; k < n * (lite ? 0.35 : 1.1); k++) { const ss = s + (r() - 0.5) * 150 * spread, dd = d + (r() - 0.5) * 118 * spread; if (!free(ss, dd, 1.6)) continue; houses.push({ s: ss, d: dd, r: 1.2 }); const t = kinds[Math.floor(r() * kinds.length)], p = P(ss, dd); list.push([p.x, p.y, p.z, t, 0.55 + r() * 0.35, r() * 6]); }
    if (list.length) plantTrees(g, list, treeTint); yield; }
  b.build(g); yield;
  // small shop with a bright shutter and board
  if (n >= 6) {
    for (let k = 0; k < 10; k++) { const ss = s + (r() - 0.5) * 120 * spread, dd = d + (r() - 0.5) * 90 * spread; if (!free(ss, dd, 3.5)) continue; houses.push({ s: ss, d: dd, r: 3.5 }); const m = frameM(ss, dd, -P(ss, dd).h + (dd > 0 ? PI : 0));
      const col = C(pal[Math.floor(r() * pal.length)]); put(m, box(4.2, 3.0, 4), S.plain, 0, 1.5, 0, col); put(m, box(4.6, 0.12, 5.4), S.plain, 0, 2.7, 0.7, C('#5a7d8c'));
      put(m, box(3.2, 2.0, 0.05), S.plain, 0, 1.0, 2.02, C(['#2e86c1', '#28b463', '#f39c12', '#c0392b'][Math.floor(r() * 4)])); put(m, box(3.6, 0.6, 0.06), S.plain, 0, 2.35, 2.05, C(['#f1c40f', '#ecf0f1', '#e74c3c'][Math.floor(r() * 3)]));
      for (let j = 0; j < 5; j++) put(m, box(0.35, 0.5, 0.3), S.plain, -1.2 + j * 0.6, 0.25, 2.5, C(['#e74c3c', '#f1c40f', '#27ae60', '#e67e22', '#8e44ad'][j]));
      break; }
  }
  // pond with a muddy bank (not in the desert)
  if (region !== 'rajasthan' && n >= 6 && r() < 0.8) {
    for (let k = 0; k < 12; k++) { const ss = s + (r() - 0.5) * 160 * spread, dd = d + Math.sign(d || 1) * (40 + r() * 40) * spread; if (!free(ss, dd, 14)) continue; houses.push({ s: ss, d: dd, r: 14 });
      const p = P(ss, dd), wR = 9 + r() * 6, y = p.y + 0.12;
      const bank = new THREE.Mesh(new THREE.CircleGeometry(wR + 2.5, 28), new THREE.MeshStandardMaterial({ color: 0x6d5a40, roughness: 1 })); bank.material.userData.own = true; bank.rotation.x = -PI / 2; bank.position.set(p.x, y - 0.02, p.z); g.add(bank);
      const water = new THREE.Mesh(new THREE.CircleGeometry(wR, 28), M.water); water.rotation.x = -PI / 2; water.position.set(p.x, y + 0.02, p.z); water.receiveShadow = true; g.add(water);
      g.userData.pond = { s: ss, d: dd, r: wR }; break; }
  }
  // lamp posts with wires along the village lane
  const poles = [];
  for (let k = 0; k < Math.min(8, Math.ceil(n / 2)); k++) { const ss = s + (k - n / 4) * 18 * spread, dd = d - Math.sign(d || 1) * 30 * spread * 0.6; if (Math.abs(dd) < 20) continue; const p = P(ss, dd); poles.push(new V3(p.x, p.y + 7.3, p.z));
    const m = frameM(ss, dd, -p.h); put(m, box(0.22, 7.6, 0.22), S.plain, 0, 3.8, 0, C('#a8a49a')); put(m, box(0.12, 0.12, 1.6), S.plain, 0, 7.2, 0, C('#6a6a6a'));
    if (k % 2 === 0) { put(m, box(0.06, 0.06, 1.0), S.plain, 0, 6.2, 0.5, C('#555')); put(m, box(0.3, 0.12, 0.2), NIGHT.lamp, 0, 6.12, 1.0, null); } }
  b.build(g); yield;
  if (poles.length > 1) { const pts = [], at = (a2, c2, f, off) => [lerp(a2.x, c2.x, f), lerp(a2.y, c2.y, f) - Math.sin(f * PI) * 0.45, lerp(a2.z, c2.z, f) + off];
    for (let i = 0; i < poles.length - 1; i++) for (const off of [-0.6, 0, 0.6]) for (let t = 0; t < 8; t++) pts.push(...at(poles[i], poles[i + 1], t / 8, off), ...at(poles[i], poles[i + 1], (t + 1) / 8, off));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.add(new THREE.LineSegments(lg, WIRE)); }
  // open spots for people and animals
  for (let k = 0; k < n * 4; k++) { const ss = s + (r() - 0.5) * 150 * spread, dd = d + (r() - 0.5) * 120 * spread; if (free(ss, dd, 0.8)) spots.push({ s: ss, d: dd }); }
  // packed-earth yard draped over the ground, fading out at the edges
  { const ws = 80 * spread + 12, wd = 64 * spread + 12, N = 26, pos = [], col = [], idx = [], base = C(region === 'rajasthan' ? '#c9a77a' : region === 'ghats' ? '#8a6a48' : '#9c8a68');
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const ss = s + (i / N - 0.5) * 2 * ws, dd = d + (j / N - 0.5) * 2 * wd, p = path.world(ss, dd, 0), e = Math.hypot((i / N - 0.5) * 2, (j / N - 0.5) * 2);
      const a2 = Math.abs(dd) < 18 ? 0 : clampN(1.25 - e * 1.25 + 0.25 * noise2(ss / 23, dd / 23), 0, 0.92), k = 0.9 + 0.2 * noise2(ss / 9, dd / 9);
      pos.push(p.x, ground.height(ss, dd) + 0.06, p.z); col.push(base.r * k, base.g * k, base.b * k, a2);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a3 = i * (N + 1) + j, b3 = a3 + N + 1; idx.push(a3, a3 + 1, b3, b3, a3 + 1, b3 + 1); }
    const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); yg.setIndex(idx); yg.computeVertexNormals();
    const yard = new THREE.Mesh(yg, YARD); yard.receiveShadow = true; yard.renderOrder = -1; g.add(yard); }
  // doorstep spots first, so villagers stand where they are seen
  const fronts = houses.filter((h) => h.r < 6).map((h) => ({ s: h.s + (r() - 0.5) * 2, d: h.d - Math.sign(h.d - d || 1) * (h.r + 1.5) }));
  g.userData.spots = [...fronts, ...spots]; g.userData.chimneys = chimneys; g.userData.houses = houses;
  return g;
}
const WIRE = new THREE.LineBasicMaterial({ color: 0x2a2a2a });
const YARD = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
export function buildLandmark(path, ground, lm, region, seed) {
  const S = stationMaterials(), M = fm(), r = rng(seed), g = new THREE.Group();
  const at = (s, d) => { const p = path.world(s, d, 0); const f = new THREE.Group(); f.position.set(p.x, ground.height(s, d), p.z); f.rotation.y = -p.h; g.add(f); return f; };
  const b = new Batch();
  if (lm.type === 'kiln') {
    const f = at(lm.s, lm.d);
    b.add(cyl(1.4, 32, 16, 2.4), S.brick, 0, 16, 0); b.add(box(60, 4, 30), S.brick, 0, 2, 22);
    for (let i = 0; i < 30; i++) b.add(box(3, 1.5, 1.5), S.brick, -25 + (i % 10) * 5, 0.75 + Math.floor(i / 10) * 1.5, -10);
    b.build(f);
  } else if (lm.type === 'gurdwara') {
    const f = at(lm.s, lm.d);
    b.add(box(26, 9, 26), S.plain, 0, 4.5, 0, 0, 0, 0, 1, 1, 1, C('#f5f3ee'));
    b.add(new THREE.SphereGeometry(5.5, 24, 12, 0, PI * 2, 0, PI / 2), S.plain, 0, 9, 0, 0, 0, 0, 1, 1.3, 1, C('#e8b53a'));
    b.add(new THREE.ConeGeometry(0.6, 3, 10), S.plain, 0, 17, 0, 0, 0, 0, 1, 1, 1, C('#e8b53a'));
    for (const [x, z] of [[-11, -11], [11, -11], [11, 11], [-11, 11]]) { b.add(cyl(1.2, 3, 12), S.plain, x, 10.5, z, 0, 0, 0, 1, 1, 1, C('#f5f3ee')); b.add(new THREE.SphereGeometry(1.4, 12, 8, 0, PI * 2, 0, PI / 2), S.plain, x, 12, z, 0, 0, 0, 1, 1, 1, C('#e8b53a')); }
    b.add(cyl(0.2, 24, 8), M.steel, 18, 12, 0);
    b.build(f);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.5), new THREE.MeshStandardMaterial({ color: 0xff8c1a, side: THREE.DoubleSide })); flag.material.userData.own = true; flag.position.set(18, 22.5, 2); flag.rotation.y = PI / 2; f.add(flag);
  } else if (lm.type === 'watertower') {
    const f = at(lm.s, lm.d);
    for (const [x, z] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) b.add(cyl(0.35, 18, 8), M.concrete, x, 9, z);
    b.add(cyl(5, 6, 20), M.concrete, 0, 21, 0); b.add(new THREE.ConeGeometry(5.2, 1.5, 20), M.concrete, 0, 24.7, 0);
    b.build(f);
  } else if (lm.type === 'pylons') {
    const im = new THREE.InstancedMesh(PREFAB.pylon, VC, Math.floor(path.length / 280));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < im.count; i++) { const s = 140 + i * 280, p = path.world(s, lm.d, 0); q.setFromEuler(new THREE.Euler(0, -p.h, 0)); m4.compose(new V3(p.x, ground.height(s, lm.d), p.z), q, new V3(1, 1, 1)); im.setMatrixAt(i, m4); }
    im.castShadow = false; im.computeBoundingSphere(); g.add(im);
    const pos = [], idx = []; // lines have no normals: a lit material gave black (invalid) pixels on High
    for (const [up, dz] of [[22, -6.5], [22, 6.5], [27, -6.5], [27, 6.5]]) {
      const pts = [];
      for (let i = 0; i < im.count - 1; i++) for (let k = 0; k <= 8; k++) { const s = 140 + (i + k / 8) * 280, sag = 4 * (k / 8) * (1 - k / 8) * 5; const p = path.world(s, lm.d + dz, 0); pts.push(p.x, lerp(ground.height(140 + i * 280, lm.d), ground.height(140 + (i + 1) * 280, lm.d), k / 8) + up - 1.2 - sag, p.z); }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.add(new THREE.Line(lg, WIRE));
    }
  } else if (lm.type === 'fort') {
    const f = at(lm.s, lm.d);
    const hill = new THREE.Mesh(new THREE.ConeGeometry(160, 70, 24, 4), new THREE.MeshStandardMaterial({ color: 0x9c7a55, roughness: 1, flatShading: true })); hill.material.userData.own = true; hill.position.y = 25; f.add(hill);
    const top = 58;
    for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2, a2 = (i + 1) / 10 * PI * 2, R = 52; const p1 = new V3(Math.cos(a) * R, top, Math.sin(a) * R), p2 = new V3(Math.cos(a2) * R, top, Math.sin(a2) * R); const len = p1.distanceTo(p2); const mid = p1.clone().add(p2).multiplyScalar(0.5);
      b.add(box(len, 10, 3), S.plain, mid.x, top + 5, mid.z, 0, -Math.atan2(p2.z - p1.z, p2.x - p1.x), 0, 1, 1, 1, C('#c9a074'));
      for (let k = 0; k < 8; k++) { const t = k / 8; b.add(box(1.4, 1.4, 3.2), S.plain, lerp(p1.x, p2.x, t), top + 10.7, lerp(p1.z, p2.z, t), 0, -Math.atan2(p2.z - p1.z, p2.x - p1.x), 0, 1, 1, 1, C('#c9a074')); }
      b.add(cyl(5, 14, 14), S.plain, p1.x, top + 7, p1.z, 0, 0, 0, 1, 1, 1, C('#bf9468'));
    }
    b.add(box(30, 16, 22), S.plain, 0, top + 8, 0, 0, 0, 0, 1, 1, 1, C('#d8b48a'));
    for (const x of [-10, 0, 10]) b.add(new THREE.SphereGeometry(3, 12, 6, 0, PI * 2, 0, PI / 2), S.plain, x, top + 16, 0, 0, 0, 0, 1, 1, 1, C('#e8c9a0'));
    b.build(f);
  } else if (lm.type === 'chhatri' || lm.type === 'temple') {
    const f = at(lm.s, lm.d); const col = lm.type === 'temple' ? C('#efe6d8') : C('#e3c59a');
    b.add(box(14, 1.5, 14), S.plain, 0, 0.75, 0, 0, 0, 0, 1, 1, 1, col);
    if (lm.type === 'temple') { b.add(box(8, 6, 8), S.plain, 0, 4.5, 0, 0, 0, 0, 1, 1, 1, col); for (let i = 0; i < 5; i++) b.add(new THREE.CylinderGeometry(3.6 - i * 0.7, 4 - i * 0.7, 2.2, 8), S.plain, 0, 8.5 + i * 2.1, 0, 0, 0, 0, 1, 1, 1, col); b.add(new THREE.ConeGeometry(0.4, 2, 8), S.plain, 0, 19.5, 0, 0, 0, 0, 1, 1, 1, C('#d4a017')); }
    else { for (const [x, z] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) b.add(cyl(0.4, 6, 8), S.plain, x, 4.5, z, 0, 0, 0, 1, 1, 1, col); b.add(box(10, 0.8, 10), S.plain, 0, 7.8, 0, 0, 0, 0, 1, 1, 1, col); b.add(new THREE.SphereGeometry(4.4, 16, 8, 0, PI * 2, 0, PI / 2), S.plain, 0, 8.2, 0, 0, 0, 0, 1, 1, 1, col); }
    b.build(f);
  } else if (lm.type === 'windmills') {
    const blades = [];
    for (let i = 0; i < 6; i++) {
      const f = at(lm.s + i * 180, lm.d + (i % 2) * 90); const tb = new Batch(); tb.add(cyl(1.1, 70, 12, 2.0), M.white, 0, 35, 0); tb.add(box(5, 3, 3), M.white, 0, 70, 0); tb.build(f);
      const hub = new THREE.Group(); hub.position.set(-2.6, 70, 0); f.add(hub); const hb = new Batch();
      const bl = box(0.3, 34, 1.6); bl.translate(0, 17, 0); for (let k = 0; k < 3; k++) hb.add(bl, M.white, 0, 0, 0, k * PI * 2 / 3, 0, 0);
      const hg = new THREE.Group(); hb.build(hg); hub.add(hg); hg.rotation.x = r() * 6; blades.push(hg);
    }
    g.userData.spin = blades;
  } else if (lm.type === 'dam') {
    const f = at(lm.s, lm.d); b.add(box(260, 40, 14), M.concrete, 0, 20, 0); for (let i = 0; i < 8; i++) b.add(box(6, 42, 16), M.concrete, -105 + i * 30, 21, 0); b.build(f);
  } else if (lm.type === 'lighthouse') {
    const f = at(lm.s, lm.d);
    b.add(cyl(6.5, 4, 16, 7.2), M.stone, 0, 2, 0);
    for (let i = 0; i < 6; i++) {
      b.add(cyl(3.8 - i * 0.25, 5, 20, 4.05 - i * 0.25), i % 2 ? M.red : M.white, 0, 6.5 + i * 5, 0);
    }
    b.add(cyl(3.2, 1.0, 20), M.black, 0, 34.5, 0);
    b.add(cyl(2.0, 3.2, 16), M.yellow, 0, 36.6, 0);
    b.add(new THREE.SphereGeometry(2.1, 16, 8, 0, PI * 2, 0, PI / 2), M.red, 0, 38.2, 0);
    b.build(f);
  } else if (lm.type === 'coastfort') {
    const f = at(lm.s, lm.d);
    const latMat = S.plain;
    for (let i = 0; i < 8; i++) {
      const a0 = i / 8 * PI * 2, a1 = (i + 1) / 8 * PI * 2, R = 36;
      const p1 = new V3(Math.cos(a0) * R, 0, Math.sin(a0) * R), p2 = new V3(Math.cos(a1) * R, 0, Math.sin(a1) * R);
      const len = p1.distanceTo(p2), mid = p1.clone().add(p2).multiplyScalar(0.5);
      b.add(box(len, 14, 3.2), latMat, mid.x, 4.0, mid.z, 0, -Math.atan2(p2.z - p1.z, p2.x - p1.x), 0, 1, 1, 1, C('#7e3d29'));
      b.add(cyl(4.4, 16, 12), latMat, p1.x, 5.0, p1.z, 0, 0, 0, 1, 1, 1, C('#6c3120'));
    }
    b.add(box(16, 12, 14), latMat, 0, 3.0, 0, 0, 0, 0, 1, 1, 1, C('#8c4530'));
    b.build(f);
  } else if (lm.type === 'monastery') {
    const f = at(lm.s, lm.d);
    b.add(box(24, 6.5, 20), M.stone, 0, -0.25, 0);
    b.add(box(20, 7, 15), S.plain, 0, 6.5, 0, 0, 0, 0, 1, 1, 1, C('#f4efe4'));
    b.add(box(20.4, 1.2, 15.4), S.plain, 0, 9.6, 0, 0, 0, 0, 1, 1, 1, C('#7d1e1e'));
    b.add(box(12, 4.5, 9), S.plain, 0, 12.25, 0, 0, 0, 0, 1, 1, 1, C('#f4efe4'));
    b.add(new THREE.ConeGeometry(7.2, 3.4, 4), S.plain, 0, 16.2, 0, 0, PI / 4, 0, 1, 1, 1, C('#d4a017'));
    b.add(cyl(0.12, 12, 6), M.steel, 13, 6, 6);
    b.build(f);
  } else if (lm.type === 'ghatsteps') {
    const f = at(lm.s, lm.d);
    // Solid masonry retaining plinth & riverbank terraces leading into an adjacent riverfront ghat water basin
    b.add(box(98, 6.5, 34), M.stone, 0, -2.5, 1.0);
    for (let i = 0; i < 9; i++) {
      const hStep = 0.8 + i * 0.65;
      b.add(box(94, hStep + 2.0, 3.6), S.plain, 0, (hStep - 2.0) / 2, -14 + i * 3.2, 0, 0, 0, 1, 1, 1, C('#d6bf9b'));
    }
    b.add(box(96, 7.6, 12), S.plain, 0, 2.2, 16.5, 0, 0, 0, 1, 1, 1, C('#cbb38d'));
    for (const sx of [-48, 48]) b.add(box(2.4, 7.8, 36), M.stone, sx, 2.4, 2);
    for (const x of [-32, 0, 32]) {
      b.add(box(6.5, 0.8, 6.5), M.stone, x, 6.2, 14);
      for (const [cx, cz] of [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]]) b.add(cyl(0.28, 4.6, 8), S.plain, x + cx, 8.9, 14 + cz, 0, 0, 0, 1, 1, 1, C('#e3c59a'));
      b.add(new THREE.SphereGeometry(3.2, 12, 6, 0, PI * 2, 0, PI / 2), S.plain, x, 11.3, 14, 0, 0, 0, 1, 1, 1, C('#d8b48a'));
      b.add(new THREE.ConeGeometry(0.35, 1.2, 8), S.plain, x, 15.0, 14, 0, 0, 0, 1, 1, 1, C('#d4a017'));
    }
    b.build(f);
    // Sandy embankment & sacred ghat river water flush against the lower steps
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(140, 84), new THREE.MeshStandardMaterial({ color: 0xb99e74, roughness: 1 }));
    bank.material.userData.own = true; bank.rotation.x = -PI / 2; bank.position.set(0, 0.04, -46); f.add(bank);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(132, 72), M.water);
    water.rotation.x = -PI / 2; water.position.set(0, 0.14, -48); water.receiveShadow = true; f.add(water);
  }
  return g;
}
/* ---------- instanced vegetation & animals per chunk ---------- */
const PMAT = { bank: new THREE.MeshStandardMaterial({ color: 0x5e4c36, roughness: 0.95 }) };
const BANK = { rajasthan: ['babool', 'shrub', 'dryshrub', 'khejri'], punjab: ['sheesham', 'shrub', 'thicket', 'jamun'], himalaya: ['shrub', 'oak', 'rhodo'], gangetic: ['shrub', 'thicket', 'jamun', 'bamboo', 'palmyra', 'banana', 'shrub'], deccan: ['shrub', 'thicket', 'jamun', 'palm', 'babool'], foothill: ['shrub', 'thicket', 'sheesham', 'bamboo'], coalbelt: ['shrub', 'thicket', 'jamun', 'sal'], coastal_tn: ['palm', 'palmyra', 'shrub', 'thicket', 'banana'] };
for (const k of ['ghats', 'konkan', 'kerala', 'assam', 'bengal', 'coastal_ap']) BANK[k] = ['palm', 'thicket', 'shrub', 'bamboo', 'banana', 'jamun', 'thicket', 'palm'];
const VEG = {
  punjab: [['neem', 0.3], ['sheesham', 0.2], ['tall', 0.8], ['mango', 0.16], ['jamun', 0.07], ['siris', 0.05], ['banyan', 0.014], ['shrub', 0.7], ['thicket', 0.1], ['haystack', 0.08], ['buffalo', 0.06], ['cow', 0.04], ['gulmohar', 0.03], ['bougain', 0.03]],
  rajasthan: [['khejri', 0.46], ['babool', 0.36], ['dryshrub', 0.95], ['camel', 0.05], ['neem', 0.06], ['shrub', 0.08]],
  foothill: [['forest', 0.3], ['sal', 0.28], ['sheesham', 0.3], ['mango', 0.2], ['jamun', 0.12], ['semal', 0.06], ['shrub', 0.9], ['thicket', 0.25], ['cow', 0.03]],
  ghats: [['forest', 0.55], ['jungle', 0.2], ['jamun', 0.2], ['siris', 0.08], ['semal', 0.05], ['mango', 0.26], ['palm', 0.24], ['bamboo', 0.16], ['neem', 0.12], ['shrub', 1.2], ['thicket', 0.7], ['log', 0.05], ['buffalo', 0.03], ['gulmohar', 0.05], ['banana', 0.12], ['bougain', 0.04]],
  konkan: [['palm', 0.95], ['forest', 0.45], ['jamun', 0.2], ['siris', 0.08], ['semal', 0.04], ['mango', 0.35], ['bamboo', 0.22], ['shrub', 1.2], ['thicket', 0.55], ['log', 0.03], ['buffalo', 0.03], ['gulmohar', 0.05], ['banana', 0.18], ['bougain', 0.05]],
  kerala: [['palm', 1.15], ['bamboo', 0.25], ['mango', 0.3], ['forest', 0.25], ['jamun', 0.2], ['siris', 0.12], ['areca', 0.35], ['banyan', 0.03], ['shrub', 1.25], ['thicket', 0.55], ['buffalo', 0.03], ['banana', 0.34], ['gulmohar', 0.04], ['bougain', 0.05]],
  coastal_tn: [['palm', 0.75], ['palmyra', 0.5], ['neem', 0.4], ['siris', 0.08], ['banyan', 0.04], ['mango', 0.28], ['shrub', 0.75], ['thicket', 0.12], ['cow', 0.05], ['banana', 0.14], ['gulmohar', 0.05], ['bougain', 0.06]],
  coastal_ap: [['palm', 0.7], ['palmyra', 0.5], ['mango', 0.36], ['jamun', 0.1], ['siris', 0.08], ['banyan', 0.03], ['neem', 0.35], ['bamboo', 0.2], ['shrub', 0.85], ['thicket', 0.2], ['buffalo', 0.04], ['banana', 0.16], ['gulmohar', 0.05], ['bougain', 0.05]],
  deccan: [['neem', 0.46], ['palash', 0.08], ['mango', 0.34], ['siris', 0.08], ['jamun', 0.06], ['banyan', 0.03], ['babool', 0.28], ['shrub', 0.7], ['dryshrub', 0.25], ['thicket', 0.1], ['cow', 0.05], ['buffalo', 0.03], ['gulmohar', 0.09], ['bougain', 0.05]],
  bengal: [['palm', 0.55], ['palmyra', 0.25], ['areca', 0.24], ['bamboo', 0.46], ['mango', 0.42], ['jamun', 0.16], ['siris', 0.12], ['semal', 0.04], ['banyan', 0.04], ['neem', 0.28], ['shrub', 1.0], ['thicket', 0.4], ['haystack', 0.06], ['cow', 0.06], ['banana', 0.3], ['gulmohar', 0.05], ['bougain', 0.04]],
  coalbelt: [['babool', 0.24], ['neem', 0.2], ['sal', 0.26], ['palash', 0.14], ['siris', 0.05], ['dryshrub', 0.45], ['shrub', 0.5], ['thicket', 0.1]],
  assam: [['bamboo', 0.55], ['forest', 0.42], ['jungle', 0.1], ['jamun', 0.14], ['semal', 0.08], ['mango', 0.25], ['areca', 0.35], ['palm', 0.16], ['shrub', 1.3], ['thicket', 0.55], ['buffalo', 0.04], ['banana', 0.24]],
  himalaya: [['snowpine', 0.6], ['pine', 0.6], ['chir', 0.28], ['rhodo', 0.12], ['oak', 0.08], ['shrub', 0.6], ['log', 0.03]],
  gangetic: [['neem', 0.34], ['sheesham', 0.18], ['mango', 0.34], ['jamun', 0.12], ['siris', 0.08], ['semal', 0.03], ['bamboo', 0.12], ['palmyra', 0.05], ['banyan', 0.028], ['tall', 0.5], ['shrub', 0.8], ['thicket', 0.18], ['banana', 0.06], ['haystack', 0.06], ['buffalo', 0.05], ['cow', 0.06], ['gulmohar', 0.04], ['bougain', 0.03]],
};
// every tree a little different: some yellower, some deeper, some dusty (same tint near and far, so nothing pops)
const TINT = new THREE.Color();
export function treeTint(id, kind) { if (kind === 'snowpine') return TINT.setRGB(1, 1, 1); const a = Math.abs(Math.sin(id * 12.9898 + 4.1) * 43758.5453) % 1, b = Math.abs(Math.sin(id * 78.233 + 1.7) * 24634.6345) % 1, v = 0.8 + 0.32 * a; return TINT.setRGB(v * (0.94 + 0.2 * b), v, v * (1.02 - 0.24 * b)); }
// Woods, groves and field-edge tree lines beyond the detailed trees. Only the light impostors are used out here,
// so whole hillsides can be wooded for a few thousand triangles.
const WOODS = { // trees per 200 m, how much of the land stays open (-1..1), and the mix
  ghats: [720, -0.42, ['forest', 'forest', 'jungle', 'jamun', 'teak', 'mango', 'bamboo', 'semal', 'siris']], konkan: [600, -0.34, ['forest', 'forest', 'palm', 'jamun', 'mango', 'bamboo', 'siris']], kerala: [600, -0.36, ['palm', 'palm', 'palm', 'forest', 'jamun', 'mango', 'bamboo']],
  assam: [560, -0.32, ['forest', 'forest', 'jungle', 'bamboo', 'jamun', 'semal']], bengal: [300, -0.02, ['mango', 'palm', 'bamboo', 'neem', 'jamun', 'siris']], foothill: [430, -0.2, ['forest', 'sal', 'sal', 'neem', 'jamun', 'mango']], himalaya: [330, -0.15, ['pine', 'pine', 'snowpine']],
  coastal_tn: [240, 0, ['palm', 'palm', 'neem', 'mango', 'siris']], coastal_ap: [280, 0, ['palm', 'mango', 'neem', 'mango', 'jamun']], deccan: [210, 0.04, ['neem', 'mango', 'babool', 'neem', 'siris']], coalbelt: [190, 0, ['neem', 'babool', 'sal', 'forest']],
  gangetic: [230, 0.12, ['mango', 'neem', 'mango', 'tall', 'jamun', 'bamboo', 'sheesham']], punjab: [180, 0.17, ['neem', 'tall', 'mango', 'sheesham']], rajasthan: [80, -0.02, ['khejri', 'babool', 'khejri']],
};
const VILLAGE_TREES = { snow: ['pine', 'chir', 'oak'], hill: ['pine', 'oak'] };
// every kind of tree a line will show: its pictures are taken before the drive begins (treePictures.js)
export function treesOf(route, region, stations = []) {
  const regs = new Set([region]), all = new Set(['neem', 'mango', 'gulmohar', 'ashoka']); /* ashoka: station yards everywhere */ for (const b of route.biomes || []) regs.add(b.region);
  for (const st of stations) { const reg = dominantRegionAt(route, st.s) || region, L = cityLook(st, st.region || reg); regs.add(reg); const v = villageKind(stations, st.s, reg); for (const k of [L.tree, ...(L.garden || ['banyan']), ...(villageLook(v).trees || VILLAGE_TREES[v] || [])]) all.add(k); if (/kerala|konkan|coastal/.test(reg)) all.add('palm'); }
  for (const r of regs) for (const k of [...forestKinds(r), ...(WOODS[r] || WOODS.gangetic)[2], ...(VEG[r] || VEG.punjab).map((v) => v[0]), ...(BANK[r] || BANK.gangetic)]) all.add(k);
  if (route.land) for (const k of forestKinds('gangetic')) all.add(k); return all;
}
// lods: takes the real trees that stand in for the pictures round a camera out there
export function* farWoods(path, ground, region, s0, s1, seed, avoid, density, out, lods = []) {
  const r = rng(seed), reg0 = ground.route?.biomes?.length ? dominantRegionAt(ground.route, (s0 + s1) / 2) : region, [count0, open, mix] = WOODS[reg0] || WOODS.gangetic, real = !!(ground.route && ground.route.land), count = real ? Math.max(count0, 560) : count0, lists = {}, forest = farMix(reg0, real);
  const farm = !real && (reg0 === 'punjab' || reg0 === 'gangetic'), n = Math.round((count * (s1 - s0) / 200) * clampN(0.35 + 0.65 * density, 0.4, 1.2)), P = {}, eu = new THREE.Euler(), qt = new THREE.Quaternion(), sc = new V3(), at = new V3(), add = (s, d, kind) => {
    if (avoid(s, d)) return; const y = ground.height(s, d); path.at(s, P); if (reg0 === 'himalaya' && y - P.y > SNOW[1]) return; if (kind === 'snowpine' && !snowy(ground.route, y - P.y, r())) kind = 'pine';
    const k = 0.78 + r() * 0.6; eu.set(0, r() * PI * 2, 0); const m = new THREE.Matrix4().compose(at.set(P.x - Math.sin(P.h) * d, y - 0.25, P.z + Math.cos(P.h) * d), qt.setFromEuler(eu), sc.set(k * (0.9 + r() * 0.25), k, k * (0.9 + r() * 0.25))); m.reach = Math.abs(d) < 210; (lists[kind] ||= []).push(m); };
  for (let i = 0; i < n; i++) {
    if ((i & 63) === 63) yield;
    const s = s0 + r() * (s1 - s0), d = (r() < 0.5 ? -1 : 1) * (112 + Math.pow(r(), 1.15) * 500);
    const w = forest ? forestAt(ground.route, reg0, s, d) : 0; // the forests by the line run on over the hills
    if (w < 0.5 && (noise2(s / 95 + 3, d / 70) * 0.7 + noise2(s / 31, d / 27 + 9) * 0.3 < open || (forest && r() < 0.55))) continue;
    add(s, d, w >= 0.5 ? forest(r()) : mix[Math.floor(r() * mix.length)]);
  }
  if (farm) { // tree lines along the bunds between holdings
    yield; const F = fieldLayout(reg0).filter((f) => f.d0 > 100), lines = Math.round(5 + 5 * density);
    for (let k = 0; k < lines; k++) { const f = F[Math.floor(r() * F.length)], base = Math.floor(s0 / FIELD_PERIOD) * FIELD_PERIOD, along = r() < 0.6, kind = r() < 0.65 ? 'tall' : 'neem';
      if (along) for (let s = Math.max(s0, base + f.c0); s < Math.min(s1, base + f.c1); s += 6 + r() * 5) add(s, f.side * f.d0, kind); else if (base + f.c0 >= s0 && base + f.c0 < s1) for (let d = f.d0; d < f.d1; d += 6 + r() * 5) add(base + f.c0, f.side * d, kind); }
  }
  yield;
  const items = []; for (const [kind, list] of Object.entries(lists)) { const v0 = Math.round(s0 / 200); list.forEach((m, i) => items.push([kind, m.reach ? v0 + i % 2 : i, m, m.reach ? 3 : 0])); } // where the camera can come only two forms of a kind, so few draws
  const im = woodsMesh(items); if (im) { items.forEach((it, i) => im.setColorAt(i, treeTint(i, it[0]))); yield; yield* innerTrees(items.map((it, i) => [...it, treeTint(i, it[0]).clone()]).filter((it) => it[3]), lods, out); im.computeBoundingSphere(); out.add(im); }
}
// woods on the hills: pictures from the train, real trees for a camera that stands among them. items: [kind, variant, Matrix4, , tint]
function* innerTrees(items, lods, g) {
  const by = new Map(); for (const it of items) { const v = it[1] % treeVariants(it[0]), key = it[0] + v; if (!by.has(key)) by.set(key, [it[0], v, [], []]); const b = by.get(key); b[2].push(it[2]); b[3].push(it[4].setRGB(it[4].r + 8, it[4].g, it[4].b)); }
  for (const [kind, v, mm, cols] of by.values()) { const s = new NearSet(treeMesh(kind, mm.length, v, true), mm, cols, null, true, null, mm.map(() => DEEP_LOD)); s.deep = mm.map(() => true); lods.push(s); g.add(s.im); yield; }
}
export function vegetationChunk(...a) { const it = vegetationGen(...a); let r; while (!(r = it.next()).done); return r.value; }
const LOW_PLANT = new Set(['shrub', 'thicket', 'dryshrub', 'bougain', 'log']);
// No branch hangs over a track, a signal or the wires: every crown ends 4 m from the middle of the nearest track. A tree too close steps back, or null
export function clearOfTracks(ground, kind, s, d, k, avoid) {
  const net = ground.net, need = reachOf(kind) * k + 4; if (!net || Math.abs(d) > need + 90 || (ground.route?.tunnels || []).some((t) => s > t.s0 + 7 && s < t.s1 - 7)) return d;
  const n = net.nearTrack(s, d); if (n >= need) return d; const e = d + Math.sign(d) * (need - n + 0.2); return net.nearTrack(s, e) < need || avoid(s, e) ? null : e;
}
export function* vegetationGen(path, ground, region, s0, s1, seed, avoid, density = 1) {
  const lods = [], far = [], farCol = [];
  const g = new THREE.Group(), r = rng(seed), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), sc = new V3();
  const isMulti = ground.route?.biomes?.length;
  let speciesList;
  const maxKind = {};
  if (isMulti) {
    const regs = new Set();
    for (const ss of [s0, (s0 + s1) / 2, s1]) for (const k in biomeWeightsAt(ground.route, ss)) regs.add(k);
    for (const reg of regs) for (const [kind, dens] of (VEG[reg] || [])) maxKind[kind] = Math.max(maxKind[kind] || 0, dens);
    speciesList = Object.entries(maxKind);
  } else speciesList = VEG[region] || VEG.punjab;
  const stand = {}; // forest trees; the ones further in (far) are pictures for everybody but a camera that stands among them
  const plant = (kind, s, d, k, yaw, near) => { if (near && (d = clearOfTracks(ground, kind, s, d, k, avoid)) === null) return; const y = ground.height(s, d), p = path.world(s, d, 0); e.set(0, yaw, 0); const m = new THREE.Matrix4().compose(v.set(p.x, y - 0.2, p.z), q.setFromEuler(e), sc.set(k, k * (0.92 + 0.16 * ((yaw * 7.3) % 1)), k)); m.deep = Math.abs(d) > 24; m.far = !near; (stand[kind] ||= []).push(m); };
  yield* forestGen(ground, region, s0, s1, avoid, density, plant); yield;
  // rivers, canals and ponds: palms, bamboo and bushes crowd along the water
  { const land = ground.route && ground.route.land, by = BANK[isMulti ? dominantRegionAt(ground.route, (s0 + s1) / 2) : region] || BANK.gangetic, n = Math.round((land ? 260 : 130) * density); for (let i = 0; i < n; i++) { if (i % 24 === 23) yield; const s = s0 + r() * (s1 - s0), d = (r() < 0.5 ? -1 : 1) * (16 + 260 * r() ** 1.4), w = land ? path.world(s, d, 0) : null; if (!(land ? land.bankAt(w.x, w.z, 15) : Math.abs(d) > 20 && nearWater(ground, s, d, 24)) || avoid(s, d)) continue; const kind = by[Math.floor(r() * by.length)]; plant(kind, s, d, 0.75 + r() * 0.5, r() * 6.283, Math.abs(d) < 60); } } yield;
  for (const kind in stand) if (!speciesList.some(([k]) => k === kind)) speciesList = [...speciesList, [kind, 0]];
  for (const [kind, dens] of speciesList) {
    const habitat=localClimate(ground.route,(s0+s1)/2)[2];
    const grove=['forest','palm','pine','bamboo','shrub','thicket','jamun','neem','banana'].includes(kind);
    const n = Math.round(dens * (s1 - s0) * (grove ? habitat*1.24 : 1) / 4 * (['buffalo', 'cow', 'camel', 'haystack'].includes(kind) ? 1 : Math.min(1.25, 0.45 + 0.55 * density)));
    const mats = [], dists = []; yield;
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 63) yield;
      const s = s0 + r() * (s1 - s0);
      let effReg = region;
      if (isMulti) {
        const bw = biomeWeightsAt(ground.route, s);
        let pKind = 0;
        for (const reg in bw) {
          const hit = (VEG[reg] || []).find(([k]) => k === kind);
          if (hit) pKind += bw[reg] * hit[1];
        }
        if (r() > pKind / (dens || 1)) continue;
        effReg = dominantRegionAt(ground.route, s);
      }
      let d = (r() < 0.5 ? -1 : 1) * (16 + Math.pow(r(), grove?1.92:1.6) * 600);
      if (effReg === 'punjab' && kind === 'tall' && r() < 0.7) d = Math.sign(d) * [48, 96, 160, 230][Math.floor(r() * 4)] + (r() - 0.5) * 2;
      if(grove && Math.abs(d)>28 && noise2(s/63,d/42)<-.43) continue;
      if (kind === 'haystack' && Math.abs(d) < 30 || avoid(s, d)) continue;
      const k = kind === 'haystack' || kind === 'buffalo' || kind === 'cow' || kind === 'camel' ? 1 : kind === 'banyan' ? 0.9 + r() * 0.3 : 0.75 + r() * 0.55; if ((d = clearOfTracks(ground, kind, s, d, k, avoid)) === null) continue;
      const y = ground.height(s, d), p = path.world(s, d, 0);
      if (effReg === 'himalaya') {
        const rel = y - p.y;
        if (rel > SNOW[1] && r() < 0.92) continue; // keep bare snow & granite crags visible above timberline
        if (kind === 'snowpine' && !snowy(ground.route, rel, r())) { plant('pine', s, d, k, r() * 6.283, true); continue; }
        if (kind === 'pine' && rel > SNOW[0] && r() < 0.72) continue;
      }
      e.set(0, r() * PI * 2, 0); q.setFromEuler(e); m4.compose(v.set(p.x, y - 0.15, p.z), q, sc.set(k, k, k));
      mats.push(m4.clone()); dists.push([Math.abs(d), p.x, p.z]);
    }
    if (stand[kind]) for (const m of stand[kind]) mats.push(m);
    if (!mats.length) continue;
    const isTree = !!initTrees()[kind];
    if (kind === 'buffalo' || kind === 'cow' || kind === 'camel') { // grazing / resting animals use the rigged creature models
      const list = mats.map((mm) => { const p0 = new V3().setFromMatrixPosition(mm), q0 = new THREE.Quaternion().setFromRotationMatrix(mm), y0 = new THREE.Euler().setFromQuaternion(q0, 'YXZ').y; return { x: p0.x, y: p0.y + 0.15, z: p0.z, yaw: y0, mode: r() < 0.25 ? MODE.rest : MODE.graze, phase: r() * 20, h: 0.92 + r() * 0.16, girth: 0.95 + r() * 0.1, ...dressAnimal(r, kind) }; });
      g.add(crowd(kind, list, { lod: true, far: 70, shadows: true })); continue; }
    if (!isTree) { const im = new THREE.InstancedMesh(PREFAB[kind], VC, mats.length); mats.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = true; im.receiveShadow = false; im.computeBoundingSphere(); g.add(im); continue; }
    // spread the instances over the species' variants. Real trees are drawn only near the camera, tree by tree; the far
    // versions of every species in the chunk share one draw.
    const all = treeVariants(kind), nv = Math.min(all, mats.length < 7 ? 1 : mats.length < 16 ? 2 : 9), v0 = Math.round(s0 / 200) % all; // a handful of one kind in a stretch: one or two forms are enough, the next stretch has others
    for (let e = 0; e < nv; e++) { const v = (v0 + e) % all, mm = mats.filter((_, i) => i % nv === e); if (!mm.length) continue;
      const cols = mm.map((_, i) => treeTint(i * nv + v, kind).clone()), deep = mm.map((m) => !!m.deep), low = LOW_PLANT.has(kind), wood = mm.map((m) => (m.far ? 3 : m.deep || low ? 2 : 1)); // bushes are small: their stand-ins do from half the distance; the first rows, which the traveller sees, stay real trees as far out as any other
      lods.push(new NearSet(treeMesh(kind, mm.length, v, true), mm, cols.map((c, i) => (wood[i] > 1 ? c.clone().setRGB(c.r + (wood[i] > 2 ? 8 : 4), c.g, c.b) : c)), null, true, null, wood.map((w) => (w > 2 ? DEEP_LOD : w > 1 ? WOOD_LOD : 1)))); lods[lods.length - 1].deep = wood.map((w) => w > 1); g.add(lods[lods.length - 1].im);
      mm.forEach((m, i) => { far.push([kind, v, m, wood[i]]); farCol.push(deep[i] ? cols[i].multiplyScalar(0.86) : cols[i]); }); }
  }
  yield;
  // those by the line first: from the train they hide most of what stands behind
  const la = path.world(s0, 0, 0), lb = path.world(s1, 0, 0), lx = lb.x - la.x, lz = lb.z - la.z, off = far.map(([, , m]) => Math.abs((m.elements[12] - la.x) * lz - (m.elements[14] - la.z) * lx)), order = far.map((_, i) => i).sort((a, b) => off[a] - off[b]); yield;
  { const im = woodsMesh(order.map((i) => far[i])); if (im) { order.forEach((j, i) => im.setColorAt(i, farCol[j])); im.computeBoundingSphere(); g.add(im); } }
  if (region !== 'rajasthan' && r() < 0.35) {
    const s = s0 + r() * (s1 - s0), d = (r() < 0.5 ? -1 : 1) * (55 + r() * 300);
    if (!avoid(s, d) && !avoid(s + 10, d) && !avoid(s, d + 10)) {
      const rad = 6 + r() * 7, p = path.world(s, d, 0), y = ground.height(s, d), shape = new THREE.Shape();
      for (let k = 0; k <= 24; k++) { const a = (k / 24) * PI * 2, rr = rad * (0.8 + 0.25 * Math.sin(a * 3 + s) + 0.1 * Math.sin(a * 7)); if (k) shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      const bank = new THREE.Mesh(new THREE.ShapeGeometry(shape, 4).scale(1.35, 1.35, 1), PMAT.bank); bank.rotation.x = -PI / 2; bank.position.set(p.x, y + 0.06, p.z); bank.receiveShadow = true; g.add(bank);
      const wat = new THREE.Mesh(new THREE.ShapeGeometry(shape, 4), fm().water); wat.rotation.x = -PI / 2; wat.position.set(p.x, y + 0.12, p.z); g.add(wat);
      const reeds = []; for (let k = 0; k < 10; k++) { const a = r() * PI * 2, rr = rad * (1.0 + r() * 0.25); const mm = new THREE.Matrix4().compose(new V3(p.x + Math.cos(a) * rr, y - 0.1, p.z + Math.sin(a) * rr), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0)), new V3(0.8, 0.8 + r() * 0.5, 0.8)); reeds.push(mm); }
      const im = treeMesh('shrub', reeds.length, 1); reeds.forEach((mm, i) => im.setMatrixAt(i, mm)); im.computeBoundingSphere(); g.add(im);
    }
  }
  g.userData.lods = lods;
  return g;
}

/* ---------- trackside: km posts, relay huts, station boundary walls, drains ---------- */
let TS = null;
function tsMats() { if (TS) return TS; TS = { concrete: new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.9 }), yellow: new THREE.MeshStandardMaterial({ color: 0xe8c547, roughness: 0.7 }), dark: new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.8 }), wall: new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.95 }), drain: new THREE.MeshStandardMaterial({ color: 0x8d8b85, roughness: 0.95 }) }; return TS; }
export function tracksideChunk(path, ground, s0, s1, stations, rng0, blocked = null, net = null) {
  const RD = net && net.double ? 5.3 : 0, srec = (st) => net && net.stations[st.index];
  const T = tsMats(), b = new Batch(), g = new THREE.Group(), r = rng(rng0), p = {};
  const put = (s, d, geo, mat, y = 0, ry = 0) => { path.at(s, p); const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d, h = ground.height(s, d); if (h > p.y - 2.5) b.add(geo, mat, x, h + y, z, 0, -p.h + ry, 0); /* nothing of the track stands in a valley below a bridge */ };
  // kilometre posts every 1 km, half-km posts between (white concrete with black cap)
  for (let s = Math.ceil(s0 / 500) * 500; s < s1; s += 500) { const km = s % 1000 === 0; put(s, RD + 3.9, box(0.22, km ? 1.1 : 0.8, km ? 0.5 : 0.3), T.concrete, km ? 0.55 : 0.4); put(s, RD + 3.9, box(0.24, 0.16, km ? 0.52 : 0.32), T.dark, km ? 1.05 : 0.75);
    if (km && ground.height(s, RD + 3.9) > path.at(s, p).y - 2.5) { const lab = textDecal(String(s / 1000), `800 120px ${FONT.bar}`, '#111', 0.24); path.at(s, p); lab.position.set(p.x - Math.sin(p.h) * (RD + 3.78), ground.height(s, RD + 3.9) + 0.7, p.z + Math.cos(p.h) * (RD + 3.78)); lab.rotation.y = -p.h - PI / 2; g.add(lab); } }
  // relay / location huts every ~1.8 km
  for (let s = Math.ceil(s0 / 1800) * 1800 + 600; s < s1; s += 1800) { const d = (s / 1800) % 2 ? -7.5 : 7.5 + RD; put(s, d, box(3.2, 2.6, 2.6), T.wall, 1.3); put(s, d, box(3.6, 0.18, 3.0), T.dark, 2.7); put(s, d - Math.sign(d) * 1.31, box(0.9, 1.9, 0.06), T.yellow, 0.95); put(s + 3, d * 0.75, box(0.5, 1.0, 0.4), T.yellow, 0.5); }
  // station precincts: drains beside the line (the walls are in walls.js)
  for (const st of stations) {
    const a = Math.max(s0, st.s0 - 160), c = Math.min(s1, st.s1 + 160); if (a >= c) continue;
    const rr = srec(st), dR = rr ? 0 : 4.9; // with network tracks the right side is platforms and lines out to the boundary wall
    for (let s = a; s < c; s += 4) { put(s + 2, -4.9, box(4, 0.12, 0.6), T.drain, 0.02); if (dR) put(s + 2, dR, box(4, 0.12, 0.6), T.drain, 0.02); }
  }
  // pipe culverts under the embankment: concrete headwalls with a dark barrel opening and a stone apron
  for (let s = Math.ceil(s0 / 640) * 640 + 210; s < s1; s += 640) {
    if (blocked && blocked(s)) continue;
    for (const sd of [-1, 1]) { const d = sd * 3.25 + (sd > 0 ? RD : 0); put(s, d, box(1.9, 1.05, 0.3), T.concrete, 0.25); put(s, d + sd * 0.16, cyl(0.38, 0.06, 16).rotateX(PI / 2), T.dark, 0.18); put(s, d + sd * 0.15, cyl(0.45, 0.04, 16, 0.45, true).rotateX(PI / 2), T.concrete, 0.18); put(s, d + sd * 0.9, box(1.7, 0.08, 1.4), T.drain, -0.08); for (const w of [-1, 1]) put(s + w * 0.95, d + sd * 0.55, box(0.2, 0.7, 1.1), T.concrete, 0.05); }
  }
  b.build(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
/* ---------- monsoon waterfall down a hillside ---------- */
let spray, basalt, foam;
function fallMat() {
  if (spray) return spray;
  const rand = rng(75);
  const map = canvasTex(256,512,(ctx,w,h)=>{
    ctx.clearRect(0,0,w,h);
    for(let i=0;i<1250;i++){
      const x=rand()*w, y=rand()*h, length=18+rand()*122;
      const alpha=Math.sin(PI*x/w)**.55*(.22+.56*rand());
      for (const start of [y,y-h]) {
        const grad=ctx.createLinearGradient(0,start,0,start+length);
        grad.addColorStop(0,'#b9e3eb00');
        grad.addColorStop(.43,`rgba(227,248,255,${alpha})`);
        grad.addColorStop(1,'#ffffff00');
        ctx.fillStyle=grad;ctx.fillRect(x,start,.65+rand()*3,length);
      }
    }
  });
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  spray=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:THREE.DoubleSide,alphaTest:.055});
  spray.onBeforeCompile=sh=>{
    sh.uniforms.uTime=shared.time;
    sh.fragmentShader='uniform float uTime;\n'+sh.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor *= texture2D(map, vec2(vMapUv.x, vMapUv.y * 1.75 - uTime * .94));');
  };
  return spray;
}
export function buildWaterfall(path,ground,s,side) {
  const g=new THREE.Group(), b=new Batch(), rand=rng(s|0);
  const {height:H,y}=ground.falls.find(f=>f.s===s && f.side===side);
  const point=(u,d,h)=>{
    const p=path.world(s+u,side*d,0,new V3());
    p.y=y+h; return p;
  };
  // A continuous folded face anchored below the pool. Its upper lip
  // curls back into the cut shelf instead of ending at a stack of rocks.
  basalt ||= new THREE.MeshStandardMaterial({vertexColors:true,roughness:.98,flatShading:true,side:THREE.DoubleSide});
  const face=waterStrip(0,18,1,40,(row,t)=>{
    const u=(t-.5)*82, edge=smooth(9,41,Math.abs(u));
    const k=Math.min(row/15,1), ridge=noise2(u/6,Math.floor(row/3)*.64);
    const flank=smooth(6,14,Math.abs(u));
    const crevice=noise2(u/3.2,Math.floor(row/4)*.7);
    const v=125+9*k+Math.max(0,row-15)*7+ridge*2+edge*7+flank*(crevice*5-6);
    const h=-4+(H+4)*k + ridge*(.3+3*flank)-edge*(3+H*.45);
    const anchor = Math.max(smooth(21,38,Math.abs(u)),smooth(16,18,row));
    const soil = ground.height(s+u,side*v)-y;
    return point(u,v,lerp(h,Math.min(h,soil-2.5),anchor));
  },basalt);
  const colors=[],attr=face.geometry.attributes.position;
  for(let i=0;i<attr.count;i++){
    const t=(attr.getY(i)-y)/H, moss=smooth(.68,.98,t);
    const c=C('#786f64').lerp(C('#647556'),moss).multiplyScalar(.52+rand()*.5+.22*Math.sin(t*31));
    colors.push(c.r,c.g,c.b);
  }
  face.geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  face.castShadow=true;g.add(face);
  const stone=new THREE.DodecahedronGeometry(1);
  for(let i=0;i<95;i++) {
    const u=(rand()-.5)*65, v=104+rand()*33;
    if(Math.abs(u)<10 || Math.hypot(u/20,(v-114)/17)<.84) continue;
    const h=ground.height(s+u,side*v);
    if (h>y+2.3) continue;
    const p=point(u,v,h-y-.52);
    const size=.7+rand()*2.6;
    b.add(stone,basalt,p.x,p.y,p.z,rand(),rand()*PI,rand(),size,size*.75,size*.92,C(rand()>.5?'#756e60':'#646962'));
  }
  // Ledges are embedded in the face and staggered at the sides of the lip.
  for (const bank of [-1,1]) for(let j=0;j<8;j++){
    for(let i=0;i<6;i++) {
      const u=bank*(11+i*4+rand()*1.7), k=j/8;
      const top=H*(1-.82*smooth(9,34,Math.abs(u)));
      if (top*k>H*(1-.1*i) || (i>2 && j>6)) continue;
      const p=point(u,118+k*15+rand()*4,top*k);
      const size=3+rand()*3.2;
      b.add(stone,basalt,p.x,p.y,p.z,.12*rand(),rand(),rand()*.2,size,Math.max(2.1,top*.13)+rand()*.75,size*1.23,
        C(j>5 && rand()>.55?'#646e4c':'#756e66').multiplyScalar(.62+rand()*.55));
    }
  }
  // Several separate tongues of water accelerate out from the source.
  for(const [shift,width,throwD,phase] of [[0,6,14,1],[-4.4,2,13,3],[4,2.7,16,2],[1,3,18,5],[-7,.9,15,4]]){
    const ribbon=waterStrip(0,1,1/26,8,(t,f)=>{
      const k=Math.max(0,(t-.16)/.84);
      const u=shift+(f-.5)*width*(.8+.55*k)+.38*Math.sin(t*8+phase);
      const d=143-10*Math.min(1,t/.16)-throwD*k+.4*Math.cos(f*12+phase);
      return point(u,d,H+.52-(H+1.1)*k*k+.24*Math.sin(f*11+phase));
    },fallMat());
    ribbon.renderOrder=3;g.add(ribbon);
  }
  const pool=waterStrip(-26,26,2,16,(u,t)=>point(u,91+46*(side>0?t:1-t),0),fm().river);
  g.add(pool);
  foam ||= new THREE.MeshBasicMaterial({color:0xcbe8ee,transparent:true,opacity:.64,depthWrite:false});
  for(let i=0;i<70;i++){
    const p=point((rand()-.5)*15,115+rand()*7,.07);
    b.add(stone,foam,p.x,p.y,p.z,0,rand()*PI,0,.35+rand()*1.6,.08+rand()*.36,.28+rand()*.62);
  }
  stone.dispose();
  b.build(g,{cast:false});
  g.userData.mist=point(0,117,.65);
  return g;
}

// Cut irrigation channels. Exact span clipping keeps both sides of every
// streaming boundary coincident; only real endpoints get a sluice gate.
export function canalChunk(path,ground,s0,s1,canal) {
  const {a,b,d,gaps}=canal;
  const g=new THREE.Group(),batch=new Batch();
  const lining = fm().lining, flow = (m) => (canal.tint ? tinted(m, canal.tint) : m), water = canal.tint ? fm().stream : fm().river;
  const spans=[];
  let start=a;
  for(const [left,right] of gaps){
    if (right<=start || left>=b) continue;
    if (left>start) spans.push([start,left]);
    start=Math.max(start,right);
  }
  if(start<b) spans.push([start,b]);
  function gate(s,open) {
    const p=path.world(s,d,-.96);
    if(!open) batch.add(box(.55,1.75,7.8),lining,p.x,p.y,p.z,0,-p.h,0);
    for (const e of [-2.65,2.65]) {
      const v=path.world(s,d+e,-.12);
      batch.add(box(.21,1.6,.21),fm().steel,v.x,v.y,v.z,0,-p.h,0);
    }
    batch.add(box(.22,.17,5.7),fm().girder,p.x,p.y+1.64,p.z,0,-p.h,0);
  }
  for(const [left,right] of spans) {
    const lo=Math.max(left,s0),hi=Math.min(right,s1);
    if(hi<=lo || right-left<10) continue;
    if(lo===left) gate(lo,canal.m && left===a);
    if(hi===right) gate(hi);
    // Precast coping joints and field-side outlets.
    for(let s=Math.ceil(lo/6)*6; s<hi; s+=6) {
      for (const side of [-1,1]) {
        const p=path.world(s,d+side*3.4,-.37);
        batch.add(box(.046,.024,.47),fm().steel,p.x,p.y,p.z,0,-p.h,0);
      }
      if(s%300===0) {
        const p=path.world(s,d+Math.sign(d)*3.95,-.39);
        batch.add(box(1.8,.84,1.55),lining,p.x,p.y,p.z,0,-p.h,0);
        batch.add(box(1.27,.16,1.25),fm().steel,p.x,p.y+.45,p.z,0,-p.h,0);
      }
    }
    g.add(flow(waterStrip(lo,hi,4,1,(s,t)=>path.world(s,d+(2*t-1)*2.99,-.96),water)));
    for(const side of [-1,1]) {
      const profile=[[2.35,-1.82],[3.17,-.37],[3.65,-.37],[4.7,-1.12]];
      g.add(waterStrip(lo,hi,4,3,(s,t)=>{
        const [w,h]=profile[Math.round(t*3)];
        return path.world(s,d+side*w,h);
      },lining));
    }
  }
  // the weir at its end: over it the water runs down into the main canal, between walls that step down with it
  if(canal.m && a>s0 && canal.m<s1) {
    const lo=Math.max(s0,canal.m),hi=Math.min(s1,a),H=(s)=>weir(canal,s);
    g.add(flow(waterStrip(lo,hi,.7,1,(s,t)=>path.world(s,d+(2*t-1)*2.99,H(s)),water)));
    for(const side of [-1,1]) {
      const profile=[[2.35,-.86],[3.0,.62],[3.45,.62],[4.6,-1.6]];
      g.add(waterStrip(lo,hi,.7,3,(s,t)=>{
        const [w,h]=profile[Math.round(t*3)];
        return path.world(s,d+side*w,H(s)+h);
      },lining));
    }
  }
  if(!batch.empty) batch.build(g);
  return g;
}
