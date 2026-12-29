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
import { setMode } from './creatures.js';
import { platformKit, trainShed, grandBuilding } from './stationkit.js';
import { DISTINCT_MAJOR_STYLES, distinctLength, buildDistinctStation, addSubwaysAndEscalators } from './StationGenerator.js';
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

// Draw the retaining faces, chamfers and the end masonry in the same path
// frame. Duplicate the end vertices for a sharp corner and upright tile UVs.
export function platformGeometry(path,s0,s1,{a,b,lo,hi}) {
  const base = -1.25;
  const outline = [[a,base]];
  if (lo != null) outline.push([a,PLAT_H-.06]);
  outline.push([a+(lo != null ? .08 : 0),PLAT_H],[b-(hi != null ? .08 : 0),PLAT_H]);
  if (hi != null) outline.push([b,PLAT_H-.06]);
  outline.push([b,base]);
  const shell = sweep(path,s0,s1,outline,{step:4,uScale:.5,vScale:.5,closed:true});
  const n=outline.length, pos=shell.attributes.position, uv=shell.attributes.uv;
  const xyz=new Float32Array((pos.count+2*n)*3), tex=new Float32Array((pos.count+2*n)*2);
  xyz.set(pos.array); tex.set(uv.array);
  const index=Array.from(shell.index.array);
  for (const start of [true,false]) {
    const row=start ? 0 : pos.count-n, offset=pos.count+(start?0:n);
    for (let i=0;i<n;i++) {
      xyz.set(pos.array.subarray((row+i)*3,(row+i)*3+3),(offset+i)*3);
      tex.set([(outline[i][0]-a)*.5,(outline[i][1]-base)*.5],(offset+i)*2);
      if (i>=2) index.push(offset,offset+i-(start?0:1),offset+i-(start?1:0));
    }
  }
  shell.setAttribute('position',new THREE.BufferAttribute(xyz,3));
  shell.setAttribute('uv',new THREE.BufferAttribute(tex,2));
  shell.deleteAttribute('normal'); shell.setIndex(index); shell.computeVertexNormals();
  return shell;
}
const bigOf = (st) => (st.category === 'rural_halt' ? 0.28 : st.size === 'major' ? 1 : st.size === 'medium' ? 0.7 : 0.45);
const canopyHalf = (st, big, plan) => (st.category === 'rural_halt' ? 36 : st.platLen * (.19 + .21 * big + .015 * (plan.seed % 4)));
const shedAt = (st, big, plan) => { if (st.open || st.bihar) return null; const span = Math.min(canopyHalf(st, big, plan) - 12, 64 + 10 * (plan.seed % 6)); return big >= 1 ? [st.s - span, st.s + span] : null; };
// where the footbridges of a station stand, and half the length of ground its building takes: the station yard keeps clear
export function stationBridges(st, region) {
  if (st.bihar) return st.bihar.bridges.map(k => bridgeAt(st.s + k * st.platLen))
    .filter(s => s > st.s0 + 22 && s < st.s1 - 22);
  if (st.category === 'rural_halt') return []; const big = bigOf(st), shed = shedAt(st, big, architecture(st, region));
  return (st.fobs ? [0.22, -0.25, -0.02].slice(0, st.fobs) : big >= 0.7 ? [0.22, -0.25] : [0.22]).map((k) => k * st.platLen).map((ds) => { let s = bridgeAt(st.s + ds); while (shed && s > shed[0] - 21 && s < shed[1] + 21) s += Math.sign(ds) * SPAN; return s; }).filter((s) => s > st.s0 + 22 && s < st.s1 - 22);
}
export function stationHalf(st, region) {
  if (st.side && st.bihar?.offices.length)
    return 3+Math.max(...st.bihar.offices.flat().map(([x])=>Math.abs(x)));
  const bays = entranceBays(st);
  if (bays) return entranceHalf(bays);
  const big = bigOf(st), id = getStationIdentity(st).id; if (st.code || DISTINCT_MAJOR_STYLES.has(id) || architecture(st).named || !['stone', 'brick', 'rajput', 'konkan'].includes(st.style) || big < 0.7) return (distinctLength(st, region, big) + 12) / 2 + 1;
  return region !== 'himalaya' && ['stone', 'brick', 'rajput'].includes(st.style) ? ((big >= 1 ? 160 : 110) + 26) / 2 : (30 + 60 * big + 20) / 2 + 1;
}
// side: 1 when the station building stands on the right of the line (d > 0): it is then built on the line as seen from there
export const turnShift = (st) => Math.max(st.plats.at(-1).b, st.rightMax || 0) + st.plats[0].a;
// the railway's own ground at a station, from the left of the line to its right
export const stationLand = (st, m = 0) => (st.side ? [st.plats[0].a - (st.bihar?.pondSide ? 9 : 16) - m, (st.rightMax || 9.5) + 33 + m] : [-40 - m, (st.rightMax || 9.5) + 12 + m]);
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
    const pm = new THREE.Mesh(platformGeometry(path, st.s0, st.s1, p), S.plat);
    pm.name = 'Platform deck'; pm.receiveShadow = true; pm.castShadow = true; g.add(pm);
    // yellow safety line and white coping along each edge that faces a track
    for (const [e, sg] of [[lo, 1], [hi, -1]]) {
      if (!e) continue; const x = sg > 0 ? p.a : p.b;
      g.add(new THREE.Mesh(sweep(path, st.s0, st.s1, [[x + sg * 0.56, PLAT_H + MK], [x + sg * 0.81, PLAT_H + MK]].sort((u, v) => u[0] - v[0]), { step: 4 }), yel));
      g.add(new THREE.Mesh(sweep(path, st.s0, st.s1, [[x + sg * 0.08, PLAT_H + MK * 0.8], [x + sg * 0.36, PLAT_H + MK * 0.8]].sort((u, v) => u[0] - v[0]), { step: 4 }), edg));
    }
  }
  yield;
  // canopies, columns, lamps, benches, number and name boards on every platform
  const plan = { ...architecture(st, region) };
  const cL = canopyHalf(st, big, plan);
  const stIdent = getStationIdentity(st);
  if (st.bihar) {
    stIdent.shelterColor = st.bihar.roof;
    stIdent.bridgeRoof = st.bihar.bridge || st.bihar.roof;
    stIdent.fasciaColor = '#dfded5';
    plan.canopy = 'gable';
  }
  const canopyMat = stIdent && stIdent.id !== 'generic' ? (() => { const m = S.roofTop.clone(); m.color = new THREE.Color(stIdent.shelterColor); m.userData.own = true; return m; })() : S.roofTop;
  const trim=S.roofTop.clone(); trim.userData.own=true; trim.color.set(stIdent.fasciaColor); trim.metalness=.12;
  // major stations: a multi-bay arched shed covers the 220 m beside the station building; platform canopies run on beyond it
  const shed = shedAt(st, big, plan);
  const rlOf = (p) => Math.min(cL, p === specs[0] ? cL : cL * (0.75 + 0.25 * big));
  // foot overbridges: between two masts, clear of the arched shed; the platform roofs stop short of their stairs
  const bridgeS = stationBridges(st, region), gapH = bridgeGap(stIdent, PLAT_H);
  const shelters = st.bihar && new Map(specs.map(p => [p, shelterRuns(st, p, bridgeS, gapH)]));
  const underBridge = (s, m = 0) => bridgeS.some((q) => Math.abs(s - q) < gapH + m);
  const covered = (s, p) => shelters ? shelters.get(p).some(([a,b]) => a <= s && s <= b) : !underBridge(s) && ((shed && s > shed[0] && s < shed[1]) || Math.abs(s - st.s) < rlOf(p) - 1);
  const lines = [[st.hi, FONT.dev]];
  if (st.reg && st.reg !== st.hi) lines.push([st.reg, st.script === 'gur' ? FONT.gur : FONT.dev]);
  lines.push([st.name.toUpperCase(), FONT.bar]);
  for (const p of specs) {
    const sd = side(p), c = mid(p), w = p.b - p.a, rl = Math.min(cL, p === specs[0] ? cL : cL * (0.75 + 0.25 * big));
    const a=p.a-(p.lo?0:.3), z=p.b+(p.hi?0:.3);
    const roof = plan.canopy==='vault' ? Array.from({length:9},(_,i)=>[a+(z-a)*i/8,4.72+1.28*Math.sin(PI*i/8)]) :
      plan.canopy==='wing' ? [[a,5.62],[c-.28,4.91],[c+.28,4.91],[z,5.62]] : [[a,4.76],[c,6.15],[z,4.76]];
    const runs = shelters ? shelters.get(p) : shed ? [[st.s - rl, shed[0]], [shed[1], st.s + rl]].filter(([a, c]) => c - a > 4) : [[st.s - rl, st.s + rl]];
    if (!shelters) for (const q of bridgeS) for (let i = runs.length - 1; i >= 0; i--) { const [ra, rb] = runs[i], a0 = q - gapH, a1 = q + gapH; if (a1 < ra || a0 > rb) continue; runs.splice(i, 1, ...[[ra, a0], [a1, rb]].filter(([u, v]) => v - u > 5)); }
    for (const [ra, rb] of runs) {
      let sheet = sweep(path, ra, rb, roof, { step: st.bihar?.stripe ? 2 : 4 });
      if (st.bihar?.stripe) {
        // Alternate pale daylight panels with darker weathered metal.
        const flat = sheet.toNonIndexed(); sheet.dispose(); sheet = flat;
        const tint = new Float32Array(sheet.attributes.position.count * 3);
        const row = (roof.length - 1) * 6;
        for (let j = 0; j < tint.length; j += 3 * row)
          tint.fill(j / (3 * row) % 3 === 1 ? 1.48 : 0.80, j, j + 3 * row);
        sheet.setAttribute('color', new THREE.BufferAttribute(tint, 3));
        canopyMat.vertexColors = true;
      }
      const rm = new THREE.Mesh(sheet, canopyMat); rm.castShadow = true; rm.receiveShadow=true; g.add(rm);
      for (const [edge,h] of [roof[0],roof.at(-1)]) {
        const fascia = new THREE.Mesh(sweep(path,ra,rb,[[edge,h],[edge,h-.26]],{step:6}),trim);
        g.add(fascia);
      }
    }
    const supports = shelters ? runs : [[st.s - rl, st.s + rl]];
    for (const [start, end] of supports) for (let s = start + 4; s < end; s += 8) {
      if ((shed && s > shed[0] - 2 && s < shed[1] + 2) || underBridge(s, -0.5)) continue;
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
      if (underBridge(s, -1)) continue; // the bridge has its own lights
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
    // Put each number just beside the central 8 m support, clear of its post.
    const numbers = shelters ? runs.map(([a,b]) => a + 4.16 + 8 * Math.floor((b-a-8)/16) - st.s) : [-rl * 0.6, rl * 0.6];
    for (const ds of numbers) { const lb = label(p), f = frameAt(path, st.s + ds, c, PLAT_H + 3.4); const nb = textBoard(lb, lb.length > 1 ? 1.3 : 0.7, 0.7, '#1b3d7a'); nb.rotation.y = PI / 2; f.add(nb); g.add(f); }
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
  yield; if (st.side && st.bihar?.offices.length) g.add(mappedOffice(frameAt(path,st.s,0,-.6),st,S,boardDecal));
  else g.add(stationBuilding(st.side ? turnedPath(path, st.s, turnShift(st)) : path, st, region, big, r));
  yield;
  { let lo = 0, hi = 0; g.children.at(-1).updateMatrixWorld(true); const hd = path.at(st.s, {}), v = new V3(); g.children.at(-1).traverse((o) => { if (!o.isMesh) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const q = o.geometry.boundingBox; for (const x of [q.min.x, q.max.x]) for (const z of [q.min.z, q.max.z]) { v.set(x, 0, z).applyMatrix4(o.matrixWorld); const u = (v.x - hd.x) * Math.cos(hd.h) + (v.z - hd.z) * Math.sin(hd.h); lo = Math.min(lo, u); hi = Math.max(hi, u); } }); g.userData.building = [st.s + lo, st.s + hi]; }
  // Patna's mapped south hall is across the tracks from the main facade.
  if (!st.side && st.bihar?.offices.length) g.add(mappedOffice(frameAt(path,st.s,0,-.6),st,S,boardDecal));
  const fobs = [], bridges = [], R0 = Math.max(30, (st.rightMax || 9.5) + 22);
  for (const s of bridgeS) { // the street stairs keep clear of the station building; the outer ones land beyond the last line
    const zOf = (p) => (p.b < 0 ? -6.2 : mid(p)), c = (zOf(specs[0]) + zOf(specs.at(-1))) / 2, f = frameAt(path, s, c, 0), free = s - gapH - 6 > g.userData.building[1] || s + 6 < g.userData.building[0], right = Math.max(specs.at(-1).b, st.rightMax || 0) + 4.2;
    footbridge(f, S, { plats: specs.map((p) => ({ z: zOf(p) - c, label: label(p).replaceAll(' · ', ' & '), wide: big >= 1 })), ends: { left: !st.bihar?.pondSide && (free || st.side) && region !== 'himalaya' ? -15.5 - c : null, right: (st.side ? free : big >= 0.7) && region !== 'himalaya' ? right - c : null, road: { left: 46 - 15.5 - 5.6, right: R0 - right - 5.6 } }, ident: stIdent, plat: PLAT_H, escalators: big >= 1 ? 2 : 0 });
    g.add(f); f.updateMatrixWorld(true); fobs.push(s); bridges.push(f); yield;
  }
  const fob = bridges[0] || null;
  yield; if (shed) { g.add(trainShed(path, st, specs, shed[0], shed[1],plan.canopy)); yield; }
  g.add(addSubwaysAndEscalators(path, st, specs, S)); yield;
  const kit = platformKit(path, st, specs, big, region, seed, covered, fobs); g.add(kit); yield;
  // passengers and staff
  const people = [];
  const nP = Math.round((10 + 34 * big)*plan.busy), lists = {};
  const clearD = (pl, a, b) => { const c = pl.b < 0 ? -6.2 : mid(pl); for (let k = 0; k < 6; k++) { const d = a + r() * (b - a); if (Math.abs(d - c) > 1.75) return d; } return Math.abs(a - c) > 1.75 ? a : b; }; // beside the stairs, never through them
  // passengers keep behind the yellow line (3.6 m+ from the track centre); some stand in chatting groups, some walk with luggage
  for (const side of [-1, 1]) for (let i = 0; i < Math.round(nP * (side < 0 ? 1 : 0.6 + 0.4 * (specs.length - 1))); i++) {
    const kid = r() < 0.1, kind = kid ? (r() < 0.5 ? 'kid' : 'kidG') : personKind(r, region, 'platform'), grp = !kid && r() < 0.3;
    const pl = side < 0 ? specs[0] : specs[1 + Math.floor(r() * (specs.length - 1))], dA = pl.a + (pl.lo ? 2.1 : 0.8), dB = pl.b - (pl.hi ? 2.1 : 0.8);
    const p = { s: st.s + (r() - 0.5) * st.platLen * 0.8, d: clearD(pl, dA, dB), plat: pl, v: !grp && r() < 0.28 ? (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.6) : 0, kind, kid, phase: r() * 10, side, boarding: false, gone: false, mode: -1, face: null };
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
    const pts = fob.userData.walk(0, 1 + Math.floor(r() * (specs.length - 1))).map(([x, y, z]) => new V3(x, y + 0.02, z).applyMatrix4(fob.matrixWorld));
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
  const bays = entranceBays(st);
  if (bays) return buildEntrance(frameAt(path, st.s, -12, -.6), st, bays, stationMaterials(), boardDecal);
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
