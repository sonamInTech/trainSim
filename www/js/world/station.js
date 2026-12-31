// Station construction kit: swept platforms, canopies, regional station buildings, foot overbridge,
// yellow name boards (Hindi / regional / English), benches, lamps, tea stall, passengers and staff.
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, rng, FONT, lerp, clamp } from '../lib/util.js';
import { entranceBays, entranceHalf, buildEntrance, mappedOffice } from './biharEntrance.js';
import { shelterRuns } from './biharStations.js';
import { sweep, SPAN } from './track.js';
import { turnedPath } from '../rail/network.js';
import { footbridge, bridgeAt, bridgeGap } from './footbridge.js';
import { PREFAB, VC, wallTexture } from './props.js';
import { crowd, dressPerson, MODE, personKind, bodyFor } from './life.js';
import { plantTrees } from './nature.js';
import { setMode, Crowd } from './creatures.js';
import { folkReady, personNamed } from './folk.js';
import { platformKit, trainShed } from './stationkit.js';
import { houseGen, houseSize, housePlace } from './stationHouse.js';
import { headOf, headGen, WIDE } from './terminus.js';
import { platformGen, platformLook, roofRuns, SHEDS } from './platforms.js';
import { photo, weather } from './photo.js';
import { relief } from './surface.js';
import { architecture } from './StationArchitecture.js';
import { getStationIdentity } from './StationIdentityManager.js';

let SM = null;
export function stationMaterials() {
  if (SM) return SM;
  SM = {
    plat: relief(new THREE.MeshStandardMaterial({ map: photo('paver'), normalMap: photo('paver-n', { srgb: false }), roughness: 0.9 }), 'paver', { depth: 0.004, steps: 5, near: 7, far: 16, wet: 1, pave: true }),
    edge: weather(new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.85 })),
    yellow: weather(new THREE.MeshStandardMaterial({ color: 0xd9a514, roughness: 0.7 }), { scale: 0.8 }),
    roofTop: weather(new THREE.MeshStandardMaterial({ color: 0x3d6f5a, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide }), { bump: 0 }),
    steel: weather(new THREE.MeshStandardMaterial({ color: 0x7f868a, roughness: 0.6, metalness: 0.12 }), { k: 0.9 }),
    wall: weather(new THREE.MeshStandardMaterial({ vertexColors: true, map: wallTexture(), roughness: 0.88 })),
    brick: relief(new THREE.MeshStandardMaterial({ map: photo('brick', { repeat: 4 }), normalMap: photo('brick-n', { srgb: false, repeat: 4 }), roughness: 0.92 }), 'brick', { repeat: 4, depth: 0.014, steps: 7, near: 9, far: 22, hollow: 0.55 }),
    plain: weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })),
    tile: weather(new THREE.MeshStandardMaterial({ color: 0x8a4030, roughness: 0.85, side: THREE.DoubleSide })),
    glass: weather(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, emissive: 0xffd9a0, emissiveIntensity: 0 }), { k: 0, bump: 0, frame: true }),
    clear: new THREE.MeshStandardMaterial({ color: 0x9fb0b0, roughness: 0.06, transparent: true, opacity: 0.28, depthWrite: false }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe6b0, emissiveIntensity: 0.1 }),
    wood: weather(new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 })),
    shed: weather(new THREE.MeshStandardMaterial({ color: 0xa9aeb0, roughness: 0.7, metalness: 0.1, emissive: 0x171920, side: THREE.DoubleSide }), { bump: 0 }),
    skylight: new THREE.MeshStandardMaterial({ color: 0xf2f5f6, roughness: 0.4, emissive: 0xfff6e4, emissiveIntensity: 0.22, transparent:true, opacity:.47, depthWrite:false, side: THREE.DoubleSide }),
  };
  return SM;
}
const C = (h) => new THREE.Color(h);
function boardDecal(lines, w = 4.2, h = 1.5, bg = '#f5c518', ink = '#111') {
  const t = canvasTex(1024, 366, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H); g.strokeStyle = ink; g.lineWidth = 14; g.strokeRect(7, 7, W - 14, H - 14);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach(([txt, font], i) => { let size = n === 3 ? 92 : 120; g.font = `800 ${size}px ${font}`; while (g.measureText(txt).width > W - 80 && size > 40) { size -= 4; g.font = `800 ${size}px ${font}`; } g.fillText(txt, W / 2, H * (i + 0.55) / n); });
  });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); m.userData.own = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); return mesh;
}
function textBoard(txt, w, h, bg = '#1b3d7a', fg = '#fff', font = FONT.bar) {
  const t = canvasTex(512, Math.round(512 * h / w), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${Math.round(H * 0.62)}px ${font}`; g.fillText(txt, W / 2, H * 0.55); });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide }); m.userData.own = true;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
// Local frame helper: a group positioned on the path at s with x along track, z lateral (right positive).
export function frameAt(path, s, d = 0, up = 0) {
  const p = path.at(s, {}); const g = new THREE.Group();
  g.position.set(p.x - Math.sin(p.h) * d, p.y + up, p.z + Math.cos(p.h) * d); g.rotation.y = -p.h; return g;
}
const PLAT_H = 0.8;

const bigOf = (st) => (st.category === 'rural_halt' ? 0.28 : st.size === 'major' ? 1 : st.size === 'medium' ? 0.7 : 0.45);
// a great roof over all tracks stands only at a few termini
const shedAt = (st) => { if (st.open || st.site || bigOf(st) < 1 || !SHEDS[String(st.code || st.id).toUpperCase()]) return null; const h = Math.min(0.3 * st.platLen, 118); return [st.s - h, st.s + h]; };
// where the footbridges of a station stand, and half the length of ground its building takes: the station yard keeps clear
export function stationBridges(st, region) {
  if (st.site) return st.site.bridges.map(k => bridgeAt(st.s + k * st.platLen))
    .filter(s => s > st.s0 + 22 && s < st.s1 - 22);
  if (st.category === 'rural_halt') return []; const big = bigOf(st), shed = shedAt(st);
  return (st.fobs ? [0.22, -0.25, -0.02].slice(0, st.fobs) : big >= 0.7 ? [0.22, -0.25] : [0.22]).map((k) => k * st.platLen).map((ds) => { let s = bridgeAt(st.s + ds); while (shed && s > shed[0] - 21 && s < shed[1] + 21) s += Math.sign(ds) * SPAN; return s; }).filter((s) => s > st.s0 + 22 && s < st.s1 - 22);
}
export function stationHalf(st, region) {
  if (st.side && st.site?.offices.length)
    return 3+Math.max(...st.site.offices.flat().map(([x])=>Math.abs(x)));
  const bays = entranceBays(st);
  if (bays) return entranceHalf(bays);
  return houseSize(st, region)[0] / 2 + 1.2;
}
// how deep the building is, from the wall on platform 1 to the one on the street
export const stationDepth = (st, region) => houseSize(st, region)[1];
// side: 1 when the station building stands on the right of the line (d > 0): it is then built on the line as seen from there
export const turnShift = (st) => Math.max(st.plats.at(-1).b, st.rightMax || 0) - 9.5;
// the railway's own ground at a station, from the left of the line to its right
export const stationLand = (st, m = 0) => (st.side ? [st.plats[0].a - (st.site?.pondSide ? 9 : 16) - m, (st.rightMax || 9.5) + 33 + m] : [st.plats[0].a - 30.5 - m, (st.rightMax || 9.5) + 12 + m]);
export function buildStation(...a) { const it = buildStationGen(...a); let r; while (!(r = it.next()).done); return r.value; }
// built in slices: the streaming scheduler spreads a big station over many frames instead of stopping the game for it
export function* buildStationGen(path, st, region, seed = 1, lay = {}) {
  const S = stationMaterials(), g = new THREE.Group(), r = rng(seed * 131 + 7);
  // platform list from the station layout: PF1 beside the main line, island platforms between line pairs, an outer side platform
  const D = st.lines?.at || lay.lineD || [0, 5.3], specs = st.plats || [{ a: -9.5, b: -1.64, lo: null, hi: 1 }, { a: 1.64, b: 9.5, lo: 1, hi: null }];
  const big = st.category === 'rural_halt' ? 0.28 : st.size === 'major' ? 1 : st.size === 'medium' ? 0.7 : 0.45;
  const halt = st.category === 'rural_halt';
  const mid = (p) => (p.a + p.b) / 2, side = (p) => (p.b < 0 ? -1 : 1), label = (p) => [p.lo, p.hi].filter((x) => x).sort((x, y) => x - y).join(' · ');
  const stIdent = getStationIdentity(st), plan = architecture(st, region);
  if (st.site) {
    stIdent.shelterColor = st.site.roof;
    stIdent.bridgeRoof = st.site.bridge || st.site.roof;
    stIdent.fasciaColor = '#dfded5';
  }
  // foot overbridges stand between two masts; the platform roofs stop short of their stairs
  const shed = shedAt(st), bridgeS = stationBridges(st, region), gapH = bridgeGap(stIdent, PLAT_H);
  // the building comes first: the floor and the roof of its platform reach to its wall
  const bays = entranceBays(st), H = st.head ? headOf(path, st) : null, house = H || st.side && st.site?.offices.length || bays ? null : housePlace(path, st, region);
  const runs = st.site ? new Map(specs.map((p) => [p, shelterRuns(st, p, bridgeS, gapH)])) : roofRuns(st, platformLook(st, region), specs, house, bridgeS, gapH, shed);
  const deck = yield* platformGen(path, st, region, { specs, runs, house, bridges: bridgeS, keep: gapH, shed, lines: D, posts: lay.posts });
  // platforms, building and trees keep their own small parts and lengths: they are not joined with the rest (world.js draws the small parts near by only)
  const near = g.userData.near = [deck.group]; let cross = null; if (H) { const [p] = H.st.plats; cross = yield* platformGen(H.path, H.st, region, { specs: H.st.plats, runs: new Map([[p, [[H.st.s0 + 7, H.st.s1 - 7]]]]), house: housePlace(H.path, H.st, region), bridges: [], keep: 0, shed: null, lines: null }); near.push(cross.group); } if (st.dead) near.push(headGen(path, st, D, lay.wired !== false)); if (deck.trees.length) { const tg = new THREE.Group(); plantTrees(tg, deck.trees); near.push(tg); }
  yield;
  const stopBoards = new Map();
  // STOP boards on the driver's (left) side of every platform line, at the stop marker
  for (const ln of new Set(specs.flatMap((p) => [p.lo, p.hi]).filter((x) => x))) {
    const dl = D[ln - 1] ?? 0, onPlat = specs.some((p) => dl - 2.3 > p.a && dl - 2.3 < p.b);
    const f = frameAt(path, st.stop, dl - 2.3, onPlat ? PLAT_H : 0); const b = new Batch(); b.add(cyl(0.05, 1.8, 8), S.steel, 0, 0.9, 0); b.build(f); const sb = textBoard('STOP', 0.7, 0.45, '#ffffff', '#c81e1e'); sb.position.set(0, 1.9, 0); sb.rotation.y = -PI / 2; f.add(sb); f.userData.dynamic = true; stopBoards.set(ln,f); g.add(f);
  }
  // clock under the platform-1 canopy (shows the time the station was built in the session)
  if (deck.covered(st.s + 4, specs[0])) { const f = frameAt(path, st.s + 4, mid(specs[0]) - 1.1, PLAT_H + 3.1), hang = new Batch(); hang.add(cyl(0.015, 0.7, 5), S.steel, 0, 0.62, 0); hang.build(f, { cast: false }); const t = canvasTex(256, 256, (c, W, H) => { c.fillStyle = '#f7f3e8'; c.beginPath(); c.arc(128, 128, 120, 0, PI * 2); c.fill(); c.lineWidth = 10; c.strokeStyle = '#222'; c.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; c.fillRect(128 + Math.cos(a) * 100 - 4, 128 + Math.sin(a) * 100 - 4, 8, 8); } c.lineWidth = 8; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 60); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(128, 128); c.lineTo(185, 150); c.stroke(); });
    const cm = new THREE.MeshStandardMaterial({ map: t }); cm.userData.own = true;
    for (const ry of [PI / 2, -PI / 2]) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), cm); c.rotation.y = ry; c.position.x = ry > 0 ? 0.04 : -0.04; f.add(c); }
    g.add(f);
  }
  yield;
  let hall = null, hallPeople = []; if (st.side && st.site?.offices.length) g.add(hall = mappedOffice(frameAt(path,st.s,0,-.6),st,S,boardDecal));
  else if (bays) g.add(hall = buildEntrance(frameAt(st.side ? turnedPath(path, st.s, turnShift(st)) : path, st.s, -12, -.6), st, bays, S, boardDecal));
  else { const h = yield* houseGen(H?.path || path, H?.st || st, region, lay.front?.(st) || {}); near.push(h); hallPeople = h.userData.people || []; }
  for (const q of near) { q.userData.dynamic = true; g.add(q); }
  yield;
  if (H) g.userData.building = [1e9, 1e9]; else if (house) g.userData.building = [house.s - house.L / 2 - 1.5, house.s + house.L / 2 + 1.5]; else { let lo = 0, hi = 0; hall.updateMatrixWorld(true); const hd = path.at(st.s, {}), v = new V3(); hall.traverse((o) => { if (!o.isMesh) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const q = o.geometry.boundingBox; for (const x of [q.min.x, q.max.x]) for (const z of [q.min.z, q.max.z]) { v.set(x, 0, z).applyMatrix4(o.matrixWorld); const u = (v.x - hd.x) * Math.cos(hd.h) + (v.z - hd.z) * Math.sin(hd.h); lo = Math.min(lo, u); hi = Math.max(hi, u); } }); g.userData.building = [st.s + lo, st.s + hi]; }
  // Patna's mapped south hall is across the tracks from the main facade.
  if (!st.side && st.site?.offices.length) g.add(mappedOffice(frameAt(path,st.s,0,-.6),st,S,boardDecal));
  const fobs = [], bridges = [], R0 = Math.max(30, (st.rightMax || 9.5) + 22);
  // where the land is known the street steps lead to the yard or to a street there; where neither is near, the bridge has none
  const exit = (s, d, dir) => { const l = lay.exit ? lay.exit(st, s - 20, d, dir) : undefined; return l === undefined ? null : [l]; };
  for (const s of bridgeS) { // the street stairs keep clear of the station building; the outer ones land beyond the last line
    const zOf = (p) => (p.b < 0 ? -6.2 : mid(p)), c = (zOf(specs[0]) + zOf(specs.at(-1))) / 2, f = frameAt(path, s, c, 0), free = s - gapH - 6 > g.userData.building[1] || s + 6 < g.userData.building[0], right = Math.max(specs.at(-1).b, st.rightMax || 0) + 4.2;
    const outL = exit(s, -15.5, -1), outR = exit(s, right, 1);
    footbridge(f, S, { plats: specs.map((p) => ({ z: zOf(p) - c, label: label(p).replaceAll(' · ', ' & '), wide: big >= 1 })), ends: { left: !st.site?.pondSide && (free || st.side) && region !== 'himalaya' && (!outL || outL[0]) ? -15.5 - c : null, right: (st.side ? free : big >= 0.7 || outR) && region !== 'himalaya' && (!outR || outR[0]) ? right - c : null, road: { left: outL ? outL[0] : 46 - 15.5 - 5.6, right: outR ? outR[0] : R0 - right - 5.6 } }, ident: stIdent, plat: PLAT_H, escalators: big >= 1 ? 2 : 0 });
    g.add(f); f.updateMatrixWorld(true); fobs.push(s); bridges.push(f); yield;
  }
  const fob = bridges[0] || null;
  yield; if (shed) { g.add(trainShed(path, st, specs, shed[0], shed[1], SHEDS[String(st.code || st.id).toUpperCase()])); yield; }
  const kit = platformKit(path, st, specs, big, region, seed, deck.covered, fobs); g.add(kit); yield;
  // passengers and staff
  const people = [];
  const nP = Math.round((10 + 34 * big) * plan.busy), lists = {};
  const clearD = (pl, a, b) => { const c = pl.b < 0 ? -6.2 : mid(pl); for (let k = 0; k < 6; k++) { const d = a + r() * (b - a); if (Math.abs(d - c) > 1.75) return d; } return Math.abs(a - c) > 1.75 ? a : b; }; // beside the stairs, never through them
  // passengers keep behind the yellow line (3.6 m+ from the track centre); some stand in chatting groups, some walk with luggage
  for (const side of [-1, 1]) for (let i = 0; i < Math.round(nP * (side < 0 ? 1 : 0.6 + 0.4 * (specs.length - 1))); i++) {
    const kid = r() < 0.1, kind = kid ? (r() < 0.5 ? 'kid' : 'kidG') : personKind(r, region, 'platform'), grp = !kid && r() < 0.3;
    const pl = side < 0 ? specs[0] : specs[1 + Math.floor(r() * (specs.length - 1))], dA = pl.a + (pl.lo ? 2.1 : 0.8), dB = pl.b - (pl.hi ? 2.1 : 0.8);
    let s0 = 0, d0 = 0; for (let k = 0; k < 8; k++) { s0 = st.s + (r() - 0.5) * st.platLen * 0.8; d0 = clearD(pl, dA, dB); if (!deck.solid(s0, d0)) break; }
    const p = { s: s0, d: d0, plat: pl, v: !grp && r() < 0.28 ? (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.6) : 0, kind, kid, phase: r() * 10, side, boarding: false, gone: false, mode: -1, face: null };
    const add = (q) => { (lists[q.kind] ||= []); q.idx = lists[q.kind].length; lists[q.kind].push({ x: 0, y: -999, z: 0, scale: q.kid ? 0.62 : 1, mode: MODE.idle, phase: q.phase, ...bodyFor(r, q.kind), ...dressPerson(r, region, q.kind) }); people.push(q); };
    add(p);
    // Reserve a few seats in the crowd buffer for passengers stepping off a stopped train.
    if(i%6===0&&!kid) add({...p,pending:true,gone:true,v:0,phase:r()*10});
    if (grp) { const q = { ...p, kind: personKind(r, region, 'platform'), s: p.s + 1.05, phase: r() * 10, talk: true }; p.talk = true; p.face = 1; q.face = -1; add(q); }
  }
  yield;
  const meshes = {}, extra = (kind, q) => (lists[kind] ||= []).push(q) - 1;
  { // those who sell, and the porters in red
    const red = new THREE.Color('#a82a20'); for (const q of deck.people) { const kind = q.kind === 'man' ? (r() < 0.5 ? 'man' : 'man2') : q.kind, p = path.world(q.s, q.d, PLAT_H), h = path.at(q.s, {}).h, look = dressPerson(r, region, kind); if (q.red) { look.shirt = red; look.own = true; } extra(kind, { x: p.x, y: p.y, z: p.z, yaw: -h + (Math.abs(q.yaw) === 1 ? -q.yaw * PI / 2 : q.yaw), mode: MODE[q.mode] ?? MODE.idle, phase: r() * 9, ...bodyFor(r, kind), ...look }); }
    // the cross platform of a terminus: those who sell, and people waiting for their train
    if (cross) { const { path: P, st: h } = H, stand = (kind, s, d, yaw, mode, red) => { const p = P.world(s, d, PLAT_H), look = dressPerson(r, region, kind); if (red) { look.shirt = new THREE.Color('#a82a20'); look.own = true; } extra(kind, { x: p.x, y: p.y, z: p.z, yaw: -P.at(s).h + yaw, mode: MODE[mode] ?? MODE.idle, phase: r() * 9, ...bodyFor(r, kind), ...look }); };
      for (const q of cross.people) stand(q.kind === 'man' ? (r() < 0.5 ? 'man' : 'man2') : q.kind, q.s, q.d, Math.abs(q.yaw) === 1 ? -q.yaw * PI / 2 : q.yaw, q.mode, q.red);
      for (let i = 0, n = Math.round(16 + h.platLen * 0.24); i < n; i++) { const s = h.s0 + 8 + r() * (h.platLen - 16), d = -1.2 - r() * (WIDE - 2.6), pair = r() < 0.4, yaw = r() * 6.28; if (cross.solid(s, d, 0.5)) continue; stand(personKind(r, region, 'platform'), s, d, yaw, pair ? 'talk' : 'idle'); if (pair && !cross.solid(s + 1.05 * Math.cos(yaw), d + 1.05 * Math.sin(yaw), 0.3)) stand(personKind(r, region, 'platform'), s + 1.05 * Math.cos(yaw), d + 1.05 * Math.sin(yaw), yaw + PI, 'talk'); } }
    for (const q of hallPeople) { const kind = q.kind || personKind(r, region, 'platform'); extra(kind, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, mode: MODE[q.mode] ?? MODE.idle, phase: r() * 9, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); } // and those in the hall
  }
// the station master at the end of platform 1 shows the green flag to a train that moves off or runs through; a colleague by the office, and at the
  // big stations the crew that takes over the next train (people of the character pack; without it the older figure and a flag beside it)
  const pack = folkReady(), pick = (i) => (String(st.code || st.id).charCodeAt(1) || 0) + i, stand1 = (s, d, yaw, id, mode) => { const p = path.world(s, d, PLAT_H); extra('man2', { x: p.x, y: p.y, z: p.z, yaw: -path.at(s, {}).h + yaw, mode, phase: r() * 9, who: personNamed(id), h: 1, girth: 1 }); return lists.man2.length - 1; };
  let master = null, flag = null;
  if (pack) {
    master = stand1(st.s1 - 6, -3.2, -PI / 2, ['master-01', 'master-02', 'master-05'][pick(0) % 3], MODE.flag); const side = specs[0], dq = side.a + 1.5, free = (s, d) => !deck.solid(s, d) && !bridges.some((b) => Math.abs(b.position.x - path.world(s, d, 0).x) < 3 && Math.abs(b.position.z - path.world(s, d, 0).z) < 3);
    for (const ds of [7, -9, 13, -16]) if (free(st.s + ds, dq)) { stand1(st.s + ds, dq, -PI / 2, pick(1) % 2 ? 'master-03' : 'master-04', MODE.idle); break; }
    if (big >= 0.7) for (const ds of [9, 14, 20]) { const s = Math.min(st.stop, st.s1) - ds, d = clearD(side, side.a + 0.9, side.b - 1); if (!free(s, d) || !free(s - 0.9, d)) continue; const a = pick(2) % 4; stand1(s, d, PI, 'pilot-0' + (a + 1), MODE.talk); stand1(s - 0.95, d, 0, 'pilot-0' + ((a + 1 + pick(3) % 3) % 4 + 1), MODE.talk); break; }
  } else {
    const sf = frameAt(path, st.s1 - 6, -3.2, PLAT_H), W = new THREE.Color('#f4f4f0'); sf.add(crowd('man2', [{ x: 0, y: 0, z: 0, yaw: -PI / 2, mode: MODE.idle, phase: 1, shirt: W, lower: W, acc: W, skin: new THREE.Color('#9c6644'), hair: new THREE.Color('#15110e') }]));
    flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), new THREE.MeshStandardMaterial({ color: 0x1f9d3a, side: THREE.DoubleSide })); flag.material.userData.own = true; flag.position.set(0.1, 1.55, -0.45); sf.add(flag); g.add(sf);
  }
  // people crossing the foot overbridge: up one flight, across the deck, down to the other platform
  const fobW = [];
  if (fob) {
    const pts = fob.userData.walk(0, 1 + Math.floor(r() * (specs.length - 1))).map(([x, y, z]) => new V3(x, y + 0.02, z).applyMatrix4(fob.matrixWorld));
    const segL = pts.slice(1).map((q, i) => q.distanceTo(pts[i])), tot = segL.reduce((a, b) => a + b, 0);
    for (let i = 0; i < 2 + Math.round(4 * big); i++) { const kind = personKind(r, region, 'platform'); const idx = extra(kind, { x: 0, y: -999, z: 0, mode: MODE.walk, phase: r() * 10, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); fobW.push({ kind, idx, u: r() * tot, dir: r() < 0.5 ? 1 : -1, v: 0.9 + r() * 0.4, wait: 0 }); }
    Object.assign(fobW, { pts, segL, tot, fm: meshes, fl: lists });
  }
  for (const k in lists) { g.add(meshes[k] = new Crowd(k, lists[k])); yield; }
  const api = { group: g, st, people, meshes, flag, lamps: [S.lamp], update: null, stopBoards, cgs: kit.userData.cgs || [], clock: deck.clock };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), sc = new V3(1, 1, 1);
  api.update = (dt, t, train) => {
    for (const p of people) {
      const im = meshes[p.kind];
      if (p.gone) { if (!p.hidden) { m4.makeTranslation(0, -999, 0); im.setMatrixAt(p.idx, m4); p.hidden = true; } continue; }
      if(p.exiting){
        const step=Math.sign(p.exitD-p.d)*Math.min(dt*1.25,Math.abs(p.exitD-p.d));
        p.d+=step;
        if(Math.abs(p.exitD-p.d)<.05){p.exiting=false;p.v=p.idx%2?1:-1}
      } else if (p.boarding && train) {
        const target = train.doorNear(p.s);
        if (target !== null) { const dir = Math.sign(target - p.s); p.s += dir * Math.min(Math.abs(target - p.s), dt * 1.6); const bd = p.boardD ?? p.side * 2.0; p.d += (bd - p.d) * Math.min(1, dt * 1.5); if (Math.abs(target - p.s) < 0.4 && Math.abs(p.d - bd) < 0.3) p.gone = true; }
      } else if (p.v) { p.s += p.v * dt; if (p.s < st.s0 + 10 || p.s > st.s1 - 10) p.v = -p.v; }
      const pp = path.at(p.s, {});
      const yaw = -pp.h + (p.exiting ? (p.exitD>p.d?-PI/2:PI/2) : p.v || p.boarding ? (p.v < 0 ? PI : 0) : p.face ? (p.face > 0 ? 0 : PI) : (p.side < 0 ? PI / 2 : -PI / 2));
      e.set(0, yaw, 0); q.setFromEuler(e);
      const k = p.kid ? 0.62 : 1, b = lists[p.kind][p.idx]; sc.set(k * b.girth, k * b.h, k * b.girth);
      m4.compose(v.set(pp.x - Math.sin(pp.h) * p.d, pp.y + PLAT_H, pp.z + Math.cos(pp.h) * p.d), q, sc);
      im.setMatrixAt(p.idx, m4);
      const mode = p.v || p.boarding || p.exiting ? MODE.walk : p.kid ? MODE.wave : p.talk ? MODE.talk : MODE.idle;
      if (mode !== p.mode) { p.mode = mode; setMode(im, p.idx, mode); }
    }
    if (fobW.length) {
      const { pts, segL, tot, fm, fl } = fobW;
      for (const w of fobW) {
        if (w.wait > 0) { w.wait -= dt; if (w.wait <= 0) { w.dir = -w.dir; setMode(fm[w.kind], w.idx, MODE.walk); } }
        else { w.u += w.dir * w.v * dt; if (w.u <= 0 || w.u >= tot) { w.u = clamp(w.u, 0, tot); w.wait = 3 + Math.random() * 6; setMode(fm[w.kind], w.idx, MODE.idle); } }
        let u = w.u, i = 0; while (i < segL.length - 1 && u > segL[i]) { u -= segL[i]; i++; }
        const a0 = pts[i], a1 = pts[i + 1], t2 = clamp(u / segL[i], 0, 1); v.lerpVectors(a0, a1, t2);
        const dx = (a1.x - a0.x) * w.dir, dz = (a1.z - a0.z) * w.dir; e.set(0, Math.atan2(-dz, dx), 0); q.setFromEuler(e);
        const b = fl[w.kind][w.idx]; sc.set(b.girth, b.h, b.girth); m4.compose(v, q, sc); fm[w.kind].setMatrixAt(w.idx, m4);
      }
    }
    if (flag) flag.rotation.z = Math.sin(t * 6) * 0.25;
    if (master !== null) { // the flag goes up while the engine is on its way through or out of the station
      const at = train ? train.sHead : 0, go = !!train && Math.abs(at - (api.seen ?? at)) > 0.6 * dt && at > st.s0 - 60 && at < st.s1 + 60; api.seen = at; if (go !== api.waves) { api.waves = go; setMode(meshes.man2, master, go ? MODE.signal : MODE.flag); }
    }
  };
  api.show = (V) => { for (const k in meshes) meshes[k].show(V); }; // every picture: who of them is in sight
  // board(side, lineD): passengers on that platform walk to the doors of the train standing on the track at lineD
  // board(lineD): passengers on the platform face beside the track at lineD walk to the doors of the train standing there
  api.board = (lineD = 0, train=null) => {
    const used=new Set();
    let n = 0;
    for (const p of people) {
      if ((p.gone && !p.pending) || !p.plat) continue; const pl = p.plat, c = mid(pl);
      const near = pl.hi && Math.abs(pl.b + 1.64 - lineD) < 0.3 ? (pl.lo ? p.d >= c : true) && 'hi' : pl.lo && Math.abs(pl.a - 1.64 - lineD) < 0.3 ? (pl.hi ? p.d < c : true) && 'lo' : false;
      if(p.pending) {
        const door=near && train ? train.doorNear(p.s) : null;
        if(door!=null && door>st.s0+6 && door<st.s1-6 && !used.has(door)){
          used.add(door);
          p.s=door; p.exitD=p.d; p.d=lineD+(near==='hi'?-2:2);
          p.exiting=true;p.pending=p.hidden=p.gone=false;
        }
        continue;
      }
      if (!near || Math.random() > 0.6) continue; p.boarding = true; p.boardD = near === 'hi' ? lineD - 2.0 : lineD + 2.0; n++;
    }
    return n;
  };

  // the halt is over (or interrupted): passengers still walking to the doors stop where they are; anyone
  // already stepping off carries on
  api.endBoarding = () => { for (const p of people) if (p.boarding) { p.boarding = false; p.v = 0; } };
  api.update(0, 0, null);
  return api;
}
