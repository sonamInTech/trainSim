// Station construction kit: swept platforms, canopies, regional station buildings, foot overbridge,
// yellow name boards (Hindi / regional / English), benches, lamps, tea stall, passengers and staff.
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, rng, FONT, lerp, clamp } from '../lib/util.js';
import { sweep } from './track.js';
import { PREFAB, VC, wallTexture } from './props.js';
import { crowd, dressPerson, MODE, personKind, bodyFor } from './life.js';
import { setMode } from './creatures.js';
import { platformKit, trainShed, grandBuilding } from './stationkit.js';
import { DISTINCT_MAJOR_STYLES, buildDistinctStation, addSubwaysAndEscalators } from './StationGenerator.js';
import { architecture } from './StationArchitecture.js';
import { getStationIdentity } from './StationIdentityManager.js';

const tileTex = () => { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(80,70,60,.35)'; g.lineWidth = 2; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); } for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 4, 4); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const brickTex = () => { const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#8f3f2c'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < w; x += 32) { g.fillStyle = `rgb(${140 + Math.random() * 40},${60 + Math.random() * 20},${40 + Math.random() * 15})`; g.fillRect(x + 1, y + 1, 30, 14); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
let SM = null;
export function stationMaterials() {
  if (SM) return SM;
  SM = {
    plat: new THREE.MeshStandardMaterial({ map: tileTex(), roughness: 0.8 }),
    edge: new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 0.85 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c21b, roughness: 0.6 }),
    roofTop: new THREE.MeshStandardMaterial({ color: 0x3d6f5a, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }),
    steel: new THREE.MeshStandardMaterial({ color: 0x5d6670, roughness: 0.5, metalness: 0.6 }),
    wall: new THREE.MeshStandardMaterial({ vertexColors: true, map: wallTexture(), roughness: 0.85 }),
    brick: new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.9 }),
    plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
    tile: new THREE.MeshStandardMaterial({ color: 0x9c3b25, roughness: 0.75, side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: 0x446277, roughness: 0.23, metalness: 0.19, emissive: 0xffd9a0, emissiveIntensity: 0 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffe6b0, emissiveIntensity: 0.1 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 }),
    shed: new THREE.MeshStandardMaterial({ color: 0xb4bcc1, roughness: 0.7, metalness: 0.16, emissive: 0x171920, side: THREE.DoubleSide }),
    skylight: new THREE.MeshStandardMaterial({ color: 0xf2f5f6, roughness: 0.4, emissive: 0xfff6e4, emissiveIntensity: 0.22, transparent:true, opacity:.47, depthWrite:false, side: THREE.DoubleSide }),
  };
  return SM;
}
const C = (h) => new THREE.Color(h);
function boardDecal(lines, w = 4.2, h = 1.5) {
  const t = canvasTex(1024, 366, (g, W, H) => {
    g.fillStyle = '#f5c518'; g.fillRect(0, 0, W, H); g.strokeStyle = '#111'; g.lineWidth = 14; g.strokeRect(7, 7, W - 14, H - 14);
    g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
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
export function buildStation(...a) { const it = buildStationGen(...a); let r; while (!(r = it.next()).done); return r.value; }
// built in slices: the streaming scheduler spreads a big station over many frames instead of stopping the game for it
export function* buildStationGen(path, st, region, seed = 1, lay = {}) {
  const S = stationMaterials(), g = new THREE.Group(), r = rng(seed * 131 + 7);
  // platform list from the station layout: PF1 beside the main line, island platforms between line pairs, an outer side platform
  const D = lay.lineD || [0, 5.3], specs = st.plats || [{ a: -9.5, b: -1.64, lo: null, hi: 1 }, { a: 1.64, b: 9.5, lo: 1, hi: null }];
  const big = st.category === 'rural_halt' ? 0.28 : st.size === 'major' ? 1 : st.size === 'medium' ? 0.7 : 0.45;
  const halt = st.category === 'rural_halt';
  const mid = (p) => (p.a + p.b) / 2, side = (p) => (p.b < 0 ? -1 : 1), label = (p) => [p.lo, p.hi].filter((x) => x).sort((x, y) => x - y).join(' · ');
  const MK = 0.012; // markings sit 12 mm proud of the deck and use a polygon offset, so they never shimmer at a distance
  const mark = (m) => { if (!m.userData.mk) { m = m.clone(); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; m.userData.mk = true; m.userData.own = true; } return m; };
  const yel = mark(S.yellow), edg = mark(S.edge);
  for (const p of specs) {
    const lo = p.lo !== null, hi = p.hi !== null;
    const prof = [lo ? [p.a, -0.3] : [p.a, -0.7], lo ? [p.a, PLAT_H - 0.06] : [p.a, PLAT_H], [p.a + (lo ? 0.08 : 0), PLAT_H], [p.b - (hi ? 0.08 : 0), PLAT_H], hi ? [p.b, PLAT_H - 0.06] : [p.b, PLAT_H], hi ? [p.b, -0.3] : [p.b, -0.7]];
    const pm = new THREE.Mesh(sweep(path, st.s0, st.s1, prof, { step: 4, uScale: 0.5, vScale: 0.5 }), S.plat); pm.receiveShadow = true; g.add(pm);
    // yellow safety line and white coping along each edge that faces a track
    for (const [e, sg] of [[lo, 1], [hi, -1]]) {
      if (!e) continue; const x = sg > 0 ? p.a : p.b;
      g.add(new THREE.Mesh(sweep(path, st.s0, st.s1, [[x + sg * 0.56, PLAT_H + MK], [x + sg * 0.81, PLAT_H + MK]].sort((u, v) => u[0] - v[0]), { step: 6 }), yel));
      g.add(new THREE.Mesh(sweep(path, st.s0, st.s1, [[x + sg * 0.08, PLAT_H + MK * 0.8], [x + sg * 0.36, PLAT_H + MK * 0.8]].sort((u, v) => u[0] - v[0]), { step: 6 }), edg));
    }
  }
  yield;
  // canopies, columns, lamps, benches, number and name boards on every platform
  const plan=architecture(st,region);
  const cL = halt ? 36 : st.platLen * (.19 + .21 * big + .015*(plan.seed%4));
  const stIdent = getStationIdentity(st);
  const canopyMat = stIdent && stIdent.id !== 'generic' ? (() => { const m = S.roofTop.clone(); m.color = new THREE.Color(stIdent.shelterColor); m.userData.own = true; return m; })() : S.roofTop;
  const trim=S.roofTop.clone(); trim.userData.own=true; trim.color.set(stIdent.fasciaColor); trim.metalness=.12;
  // major stations: a multi-bay arched shed covers the 220 m beside the station building; platform canopies run on beyond it
  const span = Math.min(cL-12, 64 + 10*(plan.seed%6));
  const shed = big >= 1 ? [st.s - span, st.s + span] : null;
  const rlOf = (p) => Math.min(cL, p === specs[0] ? cL : cL * (0.75 + 0.25 * big));
  const covered = (s, p) => (shed && s > shed[0] && s < shed[1]) || Math.abs(s - st.s) < rlOf(p) - 1;
  const lines = [[st.hi, FONT.dev]];
  if (st.reg && st.reg !== st.hi) lines.push([st.reg, st.script === 'gur' ? FONT.gur : FONT.dev]);
  lines.push([st.name.toUpperCase(), FONT.bar]);
  for (const p of specs) {
    const sd = side(p), c = mid(p), w = p.b - p.a, rl = Math.min(cL, p === specs[0] ? cL : cL * (0.75 + 0.25 * big));
    const a=p.a-(p.lo?0:.3), z=p.b+(p.hi?0:.3);
    const roof = plan.canopy==='vault' ? Array.from({length:9},(_,i)=>[a+(z-a)*i/8,4.72+1.28*Math.sin(PI*i/8)]) :
      plan.canopy==='wing' ? [[a,5.62],[c-.28,4.91],[c+.28,4.91],[z,5.62]] : [[a,4.76],[c,6.15],[z,4.76]];
    const runs = shed ? [[st.s - rl, shed[0]], [shed[1], st.s + rl]].filter(([a, c]) => c - a > 4) : [[st.s - rl, st.s + rl]];
    for (const [ra, rb] of runs) { const rm = new THREE.Mesh(sweep(path, ra, rb, roof, { step: 4 }), canopyMat); rm.castShadow = true; rm.receiveShadow=true; g.add(rm);
      for (const [edge,h] of [roof[0],roof.at(-1)]) {
        const fascia = new THREE.Mesh(sweep(path,ra,rb,[[edge,h],[edge,h-.26]],{step:6}),trim);
        g.add(fascia);
      }
    }
    for (let s = st.s - rl + 4; s < st.s + rl; s += 8) {
      if (shed && s > shed[0] - 2 && s < shed[1] + 2) continue;
      const f = frameAt(path, s, c, PLAT_H); const b = new Batch();
      b.add(cyl(0.12, 4.2, 10), S.steel, 0, 2.1, 0); b.add(box(0.2, 0.25, w - 0.8), S.steel, 0, 4.1, 0);
      for(const dir of [-1,1]) {
        b.rod(new V3(0,3.15,0),new V3(0,4.08,dir*w*.31),.057,S.steel,5);
        b.rod(new V3(0,4.1,0),new V3(0,roof[0][1]-PLAT_H,dir*w*.5),.064,S.steel,5);
      }
      if ((Math.round((s - st.s) / 8) & 7) === 0) yield;
      if (plan.canopy!=='wing') b.add(box(.12,roof[1][1]-4.85+(plan.canopy==='vault'?.78:0),.12),S.steel,0,4.65,0);
      b.build(f, { cast: false }); g.add(f);
    }
    yield;
    for (let s = st.s0 + 6; s < st.s1; s += 15) {
      if ((Math.round((s - st.s0) / 15) & 7) === 7) yield;
      const ld = p.lo && p.hi ? c + (((s - st.s0) / 15 | 0) % 2 ? 1.4 : -1.4) : p.lo ? p.b - 1.2 : p.a + 1.2;
      const f = frameAt(path, s, ld, PLAT_H); const b = new Batch();
      b.add(cyl(0.06, 4.0, 8), S.steel, 0, 2.0, 0); b.add(box(0.8, 0.08, 0.12), S.steel, 0, 4.0, -sd * 0.35);
      b.add(box(0.5, 0.08, 0.22), S.lamp, 0, 3.94, -sd * 0.6);
      b.build(f, { cast: false }); g.add(f);
      if (((s - st.s0) / 15 | 0) % 2 === 0) {
        const fb = frameAt(path, s + 7, c + (p.lo && p.hi ? 0 : -sd * 1.2), PLAT_H); const bb = new Batch();
        bb.add(box(1.8, 0.06, 0.45), S.wood, 0, 0.45, 0); bb.add(box(1.8, 0.4, 0.05), S.wood, 0, 0.7, sd * 0.22);
        for (const x of [-0.8, 0.8]) bb.add(box(0.05, 0.45, 0.45), S.steel, x, 0.22, 0);
        bb.add(cyl(0.18, 0.6, 10), S.steel, 1.4, 0.3, 0);
        bb.build(fb, { cast: false }); g.add(fb);
      }
    }
    for (const ds of [-rl * 0.6, rl * 0.6]) { const lb = label(p), f = frameAt(path, st.s + ds, c, PLAT_H + 3.4); const nb = textBoard(lb, lb.length > 1 ? 1.3 : 0.7, 0.7, '#1b3d7a'); nb.rotation.y = PI / 2; f.add(nb); g.add(f); }
    for (const ds of [-st.platLen * 0.42, 0.07 * st.platLen, st.platLen * 0.42]) {
      const f = frameAt(path, st.s + ds, p === specs[0] ? -8.2 : c, PLAT_H); const b = new Batch();
      for (const x of [-1.8, 1.8]) b.add(cyl(0.06, 3.2, 8), S.steel, x, 1.6, 0);
      b.add(box(4.3, 1.6, 0.06), S.steel, 0, 2.6, sd * 0.05); b.build(f, { cast: false });
      const bd = boardDecal(lines); bd.position.set(0, 2.6, -sd * 0.01); if (sd > 0) bd.rotation.y = PI; f.add(bd);
      if (p.lo && p.hi) { const bd2 = boardDecal(lines); bd2.position.set(0, 2.6, 0.04); f.add(bd2); }
      g.add(f);
    }
  }
  yield;
  const stopBoards = new Map();
  // STOP boards on the driver's (left) side of every platform line, at the stop marker
  for (const ln of specs.flatMap((p) => [p.lo, p.hi]).filter((x) => x)) {
    const dl = D[ln - 1] ?? 0, onPlat = specs.some((p) => dl - 2.3 > p.a && dl - 2.3 < p.b);
    const f = frameAt(path, st.stop, dl - 2.3, onPlat ? PLAT_H : 0); const b = new Batch(); b.add(cyl(0.05, 1.8, 8), S.steel, 0, 0.9, 0); b.build(f); const sb = textBoard('STOP', 0.7, 0.45, '#ffffff', '#c81e1e'); sb.position.set(0, 1.9, 0); sb.rotation.y = -PI / 2; f.add(sb); f.userData.dynamic = true; stopBoards.set(ln,f); g.add(f);
  }
  // tea stall and water booth on platform 1
  { const f = frameAt(path, st.s - 30, -6.6, PLAT_H); const b = new Batch();
    b.add(box(3.0, 2.4, 2.0), S.plain, 0, 1.2, 0, 0, 0, 0, 1, 1, 1, C('#c23b22')); b.add(box(3.2, 0.12, 2.3), S.plain, 0, 2.5, 0.1, 0, 0, 0, 1, 1, 1, C('#e8b51c'));
    b.add(box(2.6, 0.9, 0.1), S.plain, 0, 1.6, 1.02, 0, 0, 0, 1, 1, 1, C('#2a1f18')); b.add(cyl(0.18, 0.35, 10), S.steel, -0.6, 1.15, 1.2);
    b.build(f); const sign = textBoard('चाय · TEA · SNACKS', 2.8, 0.42, '#7a1d12', '#ffd76b', FONT.dev); sign.position.set(0, 2.25, 1.05); f.add(sign); g.add(f);
    const w = frameAt(path, st.s + 26, -6.0, PLAT_H); const wb = new Batch(); wb.add(box(1.4, 1.1, 0.7), S.plain, 0, 0.55, 0, 0, 0, 0, 1, 1, 1, C('#2c6fb5')); for (let i = 0; i < 4; i++) wb.add(cyl(0.025, 0.12, 6), S.steel, -0.5 + i * 0.33, 0.9, 0.38, PI / 2); wb.build(w); g.add(w);
  }
  // clock under the platform-1 canopy (shows the time the station was built in the session)
  { const f = frameAt(path, st.s, -5.6, PLAT_H + 3.65); const t = canvasTex(256, 256, (c, W, H) => { c.fillStyle = '#f7f3e8'; c.beginPath(); c.arc(128, 128, 120, 0, PI * 2); c.fill(); c.lineWidth = 10; c.strokeStyle = '#222'; c.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; c.fillRect(128 + Math.cos(a) * 100 - 4, 128 + Math.sin(a) * 100 - 4, 8, 8); } c.lineWidth = 8; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 60); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(128, 128); c.lineTo(185, 150); c.stroke(); });
    const cm = new THREE.MeshStandardMaterial({ map: t }); cm.userData.own = true;
    for (const ry of [PI / 2, -PI / 2]) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), cm); c.rotation.y = ry; c.position.x = ry > 0 ? 0.04 : -0.04; f.add(c); }
    g.add(f);
  }
  yield; g.add(stationBuilding(path, st, region, big, r)); yield;
  const fob = !halt ? footOverBridge(path, st.s + st.platLen * 0.22, specs.map((p) => (p.b < 0 ? -6.2 : mid(p))), stIdent) : null;
  if (fob) { g.add(fob); fob.updateMatrixWorld(true); }
  yield;
  // a second foot overbridge at the other end of the long platforms (medium and major stations)
  const fobs = fob ? [st.s + st.platLen * 0.22] : [];
  if (!halt && big >= 0.7) { const f2 = footOverBridge(path, st.s - st.platLen * 0.25, specs.map((p) => (p.b < 0 ? -6.2 : mid(p))), stIdent); if (f2) { g.add(f2); fobs.push(st.s - st.platLen * 0.25); } }
  yield; if (shed) { g.add(trainShed(path, st, specs, shed[0], shed[1],plan.canopy)); yield; }
  g.add(addSubwaysAndEscalators(path, st, specs, S)); yield;
  const kit = platformKit(path, st, specs, big, region, seed, covered, fobs); g.add(kit); yield;
  // passengers and staff
  const people = [];
  const nP = Math.round((10 + 34 * big)*plan.busy), lists = {};
  // passengers keep behind the yellow line (3.6 m+ from the track centre); some stand in chatting groups, some walk with luggage
  for (const side of [-1, 1]) for (let i = 0; i < Math.round(nP * (side < 0 ? 1 : 0.6 + 0.4 * (specs.length - 1))); i++) {
    const kid = r() < 0.1, kind = kid ? (r() < 0.5 ? 'kid' : 'kidG') : personKind(r, region, 'platform'), grp = !kid && r() < 0.3;
    const pl = side < 0 ? specs[0] : specs[1 + Math.floor(r() * (specs.length - 1))], dA = pl.a + (pl.lo ? 2.1 : 0.8), dB = pl.b - (pl.hi ? 2.1 : 0.8);
    const p = { s: st.s + (r() - 0.5) * st.platLen * 0.8, d: dA + r() * (dB - dA), plat: pl, v: !grp && r() < 0.28 ? (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.6) : 0, kind, kid, phase: r() * 10, side, boarding: false, gone: false, mode: -1, face: null };
    const add = (q) => { (lists[q.kind] ||= []); q.idx = lists[q.kind].length; lists[q.kind].push({ x: 0, y: -999, z: 0, scale: q.kid ? 0.62 : 1, mode: MODE.idle, phase: q.phase, ...bodyFor(r, q.kind), ...dressPerson(r, region, q.kind) }); people.push(q); };
    add(p);
    // Reserve a few seats in the crowd buffer for passengers stepping off a stopped train.
    if(i%6===0&&!kid) add({...p,pending:true,gone:true,v:0,phase:r()*10});
    if (grp) { const q = { ...p, kind: personKind(r, region, 'platform'), s: p.s + 0.75, phase: r() * 10, talk: true }; p.talk = true; p.face = 1; q.face = -1; add(q); }
  }
  yield;
  const kinds = Object.keys(lists), meshes = {};
  for (const k of kinds) { const im = crowd(k, lists[k]); im.frustumCulled = false; g.add(im); meshes[k] = im; }
  const sf = frameAt(path, st.s1 - 6, -3.2, PLAT_H); { const W = new THREE.Color('#f4f4f0'); sf.add(crowd('man2', [{ x: 0, y: 0, z: 0, yaw: -PI / 2, mode: MODE.idle, phase: 1, shirt: W, lower: W, acc: W, skin: new THREE.Color('#9c6644'), hair: new THREE.Color('#15110e') }])); }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), new THREE.MeshStandardMaterial({ color: 0x1f9d3a, side: THREE.DoubleSide })); flag.material.userData.own = true; flag.position.set(0.1, 1.55, -0.45); sf.add(flag); g.add(sf);
  // people crossing the foot overbridge: up one flight, across the deck, down to the other platform
  const fobW = [];
  if (fob) {
    const D = 7.6, za = fob.userData.stairs[0], zb = fob.userData.stairs[1 + Math.floor(r() * (fob.userData.stairs.length - 1))], pts = [[9.9, PLAT_H, za], [0.9, D, za], [0, D, za + 1], [0, D, zb - 1], [0.9, D, zb], [9.9, PLAT_H, zb]].map(([x, y, z]) => new V3(x, y + 0.02, z).applyMatrix4(fob.matrixWorld));
    const segL = pts.slice(1).map((q, i) => q.distanceTo(pts[i])), tot = segL.reduce((a, b) => a + b, 0), fl = {};
    for (let i = 0; i < 2 + Math.round(4 * big); i++) { const kind = personKind(r, region, 'platform'); (fl[kind] ||= []).push({ x: 0, y: -999, z: 0, mode: MODE.walk, phase: r() * 10, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); fobW.push({ kind, idx: fl[kind].length - 1, u: r() * tot, dir: r() < 0.5 ? 1 : -1, v: 0.9 + r() * 0.4, wait: 0 }); }
    const fm = {}; for (const k in fl) { const im = crowd(k, fl[k]); im.frustumCulled = false; g.add(im); fm[k] = im; }
    Object.assign(fobW, { pts, segL, tot, fm, fl });
  }
  const api = { group: g, st, people, meshes, flag, lamps: [S.lamp], update: null, stopBoards, cgs: kit.userData.cgs || [] };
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
    for (const im of Object.values(meshes)) im.instanceMatrix.needsUpdate = true;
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
      for (const im of Object.values(fm)) im.instanceMatrix.needsUpdate = true;
    }
    flag.rotation.z = Math.sin(t * 6) * 0.25;
  };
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
function stationBuilding(path, st, region, big, r) {
  if (st.code || DISTINCT_MAJOR_STYLES.has(getStationIdentity(st).id) || architecture(st).named || !['stone','brick','rajput','konkan'].includes(st.style) || big<.7) return buildDistinctStation(path, st, region, big, r);
  if (region !== 'himalaya' && big >= 0.7 && ['stone', 'brick', 'rajput'].includes(st.style)) {
    const { group, info } = grandBuilding(path, st, st.style, big >= 1 ? 160 : 110);
    const S = stationMaterials(), fp = frameAt(path, st.s, -12, -0.6), pb = new Batch();
    pb.add(box(info.L + 24, 1.4, 31), S.plain, 0, 0.7, -13.5, 0, 0, 0, 1, 1, 1, C('#b0aaa0')); pb.build(fp, { cast: false }); group.add(fp);
    for (const [z, ry] of [[0.75, 0], [-20.75, PI]]) { const sign = textBoard(st.name.toUpperCase(), info.signW, 1.5, '#f5c518', '#111'); sign.position.set(0, info.signY, z); sign.rotation.y = ry; fp.add(sign); }
    return group;
  }
  const S = stationMaterials(), f = frameAt(path, st.s, -12, 0); const b = new Batch();
  const L = 30 + 60 * big, D = 10 + 6 * big, H = 6 + 4 * big;
  const style = st.style;
  const wallC = style === 'rajput' ? C('#e9a58e') : style === 'stone' ? C('#9a958c') : style === 'konkan' ? C('#efe2c2') : C('#ffffff');
  const base = path.at(st.s, {}).y;
  f.position.y = base - 0.6;
  // forecourt plinth
  b.add(box(L + 20, 1.4, D + 26), S.plain, 0, 0.7, -(D / 2 + 8), 0, 0, 0, 1, 1, 1, C('#b0aaa0'));
  if (style === 'brick') {
    b.add(boxUV(L, H, D, 4), S.brick, 0, 1.4 + H / 2, -D / 2);
    for (let i = 0; i < Math.floor(L / 4); i++) { const x = -L / 2 + 2 + i * 4; b.add(box(2.4, 3.2, 0.3), S.plain, x, 1.4 + 1.9, 0.12, 0, 0, 0, 1, 1, 1, C('#f2ede2')); b.add(box(1.6, 2.4, 0.32), S.glass, x, 1.4 + 1.6, 0.14); }
    b.add(box(L + 0.6, 0.6, D + 0.6), S.plain, 0, 1.4 + H + 0.3, -D / 2, 0, 0, 0, 1, 1, 1, C('#f2ede2'));
    for (let i = 0; i <= Math.floor(L / 3); i++) b.add(box(0.3, 0.8, 0.3), S.plain, -L / 2 + i * 3, 1.4 + H + 1.0, 0.1, 0, 0, 0, 1, 1, 1, C('#f2ede2'));
    if (big >= 1) { b.add(boxUV(5, 10, 5, 4), S.brick, 0, 1.4 + H + 5, -D / 2); b.add(box(5.6, 0.6, 5.6), S.plain, 0, 1.4 + H + 10.3, -D / 2, 0, 0, 0, 1, 1, 1, C('#f2ede2')); b.add(new THREE.ConeGeometry(3.6, 3.6, 4), S.tile, 0, 1.4 + H + 12.4, -D / 2, 0, PI / 4, 0); for (const z of [-2.52, 2.52]) b.add(new THREE.CircleGeometry(1.2, 24), S.plain, 0, 1.4 + H + 8.2, -D / 2 + z, 0, z > 0 ? 0 : PI, 0, 1, 1, 1, C('#f7f3e8')); }
  } else if (style === 'rajput') {
    b.add(boxUV(L, H, D, 4), S.wall, 0, 1.4 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
    for (let i = 0; i < Math.floor(L / 3.5); i++) { const x = -L / 2 + 1.75 + i * 3.5; b.add(box(2.2, 3.4, 0.3), S.plain, x, 1.4 + 2.0, 0.12, 0, 0, 0, 1, 1, 1, C('#f3d2c0')); b.add(new THREE.CircleGeometry(1.1, 16, 0, PI), S.glass, x, 1.4 + 3.0, 0.3); b.add(box(2.2, 2.0, 0.32), S.glass, x, 1.4 + 2.0, 0.13); }
    b.add(box(L + 0.8, 0.5, D + 0.8), S.plain, 0, 1.4 + H + 0.25, -D / 2, 0, 0, 0, 1, 1, 1, C('#f3d2c0'));
    const chh = (x, z, s = 1) => { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(cyl(0.12 * s, 2.2 * s, 8), S.plain, x + a * 1.1 * s, 1.4 + H + 1.6 * s, z + c * 1.1 * s, 0, 0, 0, 1, 1, 1, C('#f3d2c0')); b.add(box(2.8 * s, 0.3 * s, 2.8 * s), S.plain, x, 1.4 + H + 2.8 * s, z, 0, 0, 0, 1, 1, 1, wallC); b.add(new THREE.SphereGeometry(1.3 * s, 16, 8, 0, PI * 2, 0, PI / 2), S.plain, x, 1.4 + H + 2.95 * s, z, 0, 0, 0, 1, 1, 1, C('#f3d2c0')); b.add(new THREE.ConeGeometry(0.15 * s, 0.6 * s, 8), S.plain, x, 1.4 + H + 4.5 * s, z, 0, 0, 0, 1, 1, 1, C('#d4a017')); };
    for (const x of [-L / 2 + 2, L / 2 - 2]) chh(x, -2); if (big >= 0.7) chh(0, -D / 2, 1.6);
    for (let i = 0; i < 4; i++) { const x = -L / 3 + i * L / 4.5; b.add(box(2.4, 1.4, 1.0), S.plain, x, 1.4 + H - 1.6, 0.6, 0, 0, 0, 1, 1, 1, C('#f3d2c0')); b.add(new THREE.SphereGeometry(1.0, 12, 6, 0, PI * 2, 0, PI / 2), S.plain, x, 1.4 + H - 0.9, 0.6, 0, 0, 0, 1.2, 0.6, 0.5, wallC); }
  } else if (style === 'stone') {
    const isHim = region === 'himalaya';
    b.add(boxUV(L, H, D, 4), S.wall, 0, 1.4 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
    if (isHim) {
      b.add(box(L + 0.4, 0.35, D + 0.4), S.plain, 0, 1.4 + H * 0.52, -D / 2, 0, 0, 0, 1, 1, 1, C('#4d2e1b'));
      b.add(box(L + 0.4, 0.35, D + 0.4), S.plain, 0, 1.4 + H - 0.1, -D / 2, 0, 0, 0, 1, 1, 1, C('#4d2e1b'));
    }
    if (isHim) {
      b.add(box(L + 1.5, 0.26, D + 1.5), S.plain, 0, 1.4 + H + 0.13, -D / 2, 0, 0, 0, 1, 1, 1, C('#8c2420'));
      const sg = new THREE.Shape([[-D / 2 - 0.65, 0], [D / 2 + 0.65, 0], [0, 4.2]].map(([a, c]) => new THREE.Vector2(a, c)));
      b.add(new THREE.ExtrudeGeometry(sg, { depth: L + 1.35, bevelEnabled: false }), S.plain, -L / 2 - 0.675, 1.4 + H + 0.26, -D / 2, 0, PI / 2, 0, 1, 1, 1, C('#f1f6fb'));
    } else {
      const gable = new THREE.Shape([[-D / 2 - 0.5, 0], [D / 2 + 0.5, 0], [0, 3.6]].map(([a, c]) => new THREE.Vector2(a, c)));
      b.add(new THREE.ExtrudeGeometry(gable, { depth: L + 1, bevelEnabled: false }), S.tile, -L / 2 - 0.5, 1.4 + H, -D / 2, 0, PI / 2, 0);
    }
    for (let i = 0; i < Math.floor(L / 3); i++) { const x = -L / 2 + 1.5 + i * 3; b.add(box(1.2, 2.6, 0.3), S.glass, x, 1.4 + 2.6, 0.05); b.add(new THREE.ConeGeometry(0.75, 0.9, 4), S.plain, x, 1.4 + 4.3, 0.1, 0, PI / 4, 0, 1, 1, 0.2, C('#d8d2c4')); }
    if (big >= 1) { b.add(boxUV(4.5, 16, 4.5, 4), S.wall, L * 0.25, 1.4 + 8, -D / 2, 0, 0, 0, 1, 1, 1, wallC); b.add(cyl(2.6, 0.4, 4), S.plain, L * 0.25, 1.4 + 16.2, -D / 2, 0, PI / 4, 0, 1, 1, 1, C(isHim ? '#8c2420' : '#9c3b25')); b.add(new THREE.ConeGeometry(3.2, 5.8, 4), S.plain, L * 0.25, 1.4 + 19.3, -D / 2, 0, PI / 4, 0, 1, 1, 1, C(isHim ? '#f1f6fb' : '#9c3b25')); b.add(new THREE.CircleGeometry(1.2, 24), S.plain, L * 0.25, 1.4 + 13, -D / 2 + 2.28, 0, 0, 0, 1, 1, 1, C('#f7f3e8')); }
  } else {
    b.add(boxUV(L, H * 0.75, D, 4), S.wall, 0, 1.4 + H * 0.375, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
    const roofS = new THREE.Shape([[-D / 2 - 2.5, 0], [D / 2 + 1.5, 0], [-0.5, 3.0]].map(([a, c]) => new THREE.Vector2(a, c)));
    b.add(new THREE.ExtrudeGeometry(roofS, { depth: L + 2, bevelEnabled: false }), S.tile, -L / 2 - 1, 1.4 + H * 0.75, -D / 2, 0, PI / 2, 0);
    for (let i = 0; i <= Math.floor(L / 3); i++) b.add(cyl(0.15, H * 0.75, 8), S.plain, -L / 2 + i * 3, 1.4 + H * 0.375, 1.6, 0, 0, 0, 1, 1, 1, C('#e8e1cf'));
  }
  b.add(box(L * 0.6, 1.0, 0.1), S.plain, 0, 1.4 + H - 1.4, 0.32, 0, 0, 0, 1, 1, 1, C('#f5c518'));
  b.build(f);
  const sign = textBoard(st.name.toUpperCase(), L * 0.58, 0.9, '#f5c518', '#111'); sign.position.set(0, 1.4 + H - 1.4, 0.38); f.add(sign);
  return f;
}
function footOverBridge(path, s, stairs, identity = null) {
  const S = stationMaterials(), lo = Math.min(...stairs), hi = Math.max(...stairs), c = (lo + hi) / 2, f = frameAt(path, s, c, 0);
  const b = new Batch(), deckY = 7.6, half = (hi - lo) / 2 + 4.8, n = Math.round(half);
  const isWide = identity && (identity.fobStyle === 'suburban_wide' || identity.fobStyle === 'modern_enclosed');
  const deckW = isWide ? 4.4 : 3.2, xRail = deckW / 2;
  const roofCol = identity && identity.id !== 'generic' ? C(identity.shelterColor) : null;
  const trussCol = identity && identity.id !== 'generic' ? C(identity.fobColor) : null;
  b.add(box(deckW, 0.35, half * 2), S.steel, 0, deckY, 0, 0, 0, 0, 1, 1, 1, trussCol);
  for (const x of [-xRail, xRail]) {
    for (let i = 0; i <= n; i++) b.add(box(0.08, 1.4, 0.08), S.steel, x, deckY + 0.85, -half + i * (2 * half / n), 0, 0, 0, 1, 1, 1, trussCol);
    b.rod(new V3(x, deckY + 1.55, -half), new V3(x, deckY + 1.55, half), 0.05, S.steel);
    if (identity && identity.fobStyle === 'modern_enclosed') b.add(box(0.06, 1.15, half * 2), S.glass, x, deckY + 2.15, 0);
  }
  b.add(box(deckW + 0.5, 0.14, half * 2 + 0.4), roofCol ? S.plain : S.roofTop, 0, deckY + 2.8, 0, 0, 0, 0, 1, 1, 1, roofCol);
  for (const z of [-half, half]) for (const x of [-xRail, xRail]) b.add(box(0.12, 2.8, 0.12), S.steel, x, deckY + 1.4, z, 0, 0, 0, 1, 1, 1, trussCol);
  // a stair tower down to every platform
  for (const d of stairs) {
    const z = d - c;
    b.add(box(1.0, deckY - PLAT_H, 1.0), S.steel, 0, PLAT_H + (deckY - PLAT_H) / 2, z);
    const len = Math.hypot(9, deckY - PLAT_H), ang = Math.atan2(deckY - PLAT_H, 9);
    for (const dir of [-1, 1]) b.add(box(len, 0.2, 1.8), S.steel, dir * 5.4, PLAT_H + (deckY - PLAT_H) / 2, z, 0, 0, -dir * ang);
  }
  b.build(f); f.userData.stairs = stairs.map((d) => d - c);
  return f;
}
