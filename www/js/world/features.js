import { weather } from './photo.js';
import { bridgeLayout } from './bridgeLayout.js';
import { waterStrip } from './waterways.js';
import {localClimate} from './env/RegionalClimate.js';
// Line-side features: colour-light signals, boards, level crossings, bridges, tunnels,
// villages, roads, landmarks and instanced vegetation/animal scatter.
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, rng, FONT, lerp, clamp, smooth, noise2, insulatorGeo, textDecal } from '../lib/util.js';
import { frameAt, stationMaterials } from './station.js';
import { sweep } from './track.js';
import { PREFAB, VC, FOLIAGE, shared } from './props.js';
import { TREES, initTrees, treeMesh, treeVariants, NearSet, woodsMesh, waterMaterial, fieldLayout, FIELD_PERIOD } from './nature.js';
import { crowd, dressAnimal, MODE } from './creatures.js';
import { NIGHT } from './life.js';
import { biomeWeightsAt, dominantRegionAt } from './route.js';

const C = (h) => new THREE.Color(h);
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
  FM.road = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => {
    const random = rng(451);
    g.fillStyle = '#575653'; g.fillRect(0, 0, w, h);
    // Polished wheel paths, worn tar repairs, aggregate and dusty road shoulders.
    for (let x = 0; x < w; x++) {
      const u = (x % 128) / 128;
      g.fillStyle = 'rgba(20,22,24,' + (.15 * Math.sin(2 * PI * u) ** 4) + ')'; g.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 11; i++) {
      g.fillStyle = 'rgba(27,24,23,.09)'; g.fillRect(random()*210,random()*200,12+random()*32,8+random()*44);
    }
    g.fillStyle = '#dfd9bf';
    for (let y = 0; y < h; y += 128) g.fillRect(126, y, 4, 60);
    for (const x of [10,242]) g.fillRect(x,0,4,h);
    for (let i = 0; i < 20000; i++) {
      const x = random()*w;
      g.fillStyle = x<8 || x>248 ? '#ba9b7444' : random()<.5 ? '#f5ead91b' : '#241f1e33';
      g.fillRect(x,random()*h,1.6,1.6);
    }
  }), roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  FM.road.map.wrapS = FM.road.map.wrapT = THREE.RepeatWrapping;
  FM.red = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.5 });
  FM.yellow = new THREE.MeshStandardMaterial({ color: 0xf2c21b, roughness: 0.5 });
  FM.mist = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false });
  return FM;
}
function boardTex(draw, w = 256, h = 256) { const t = canvasTex(w, h, draw); const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide }); m.userData.own = true; return m; }

/* ---------- 3-aspect colour-light signal (driver's side, left of track) ---------- */
export function buildSignal(path, sig) {
  // network signals carry their own post offset (vd) and direction; UP-direction signals face the other way
  const M = fm(), f = frameAt(path, sig.s, sig.vd ?? -2.9, 0); if (sig.dir < 0) f.rotateY(PI); const b = new Batch();
  b.add(cyl(0.09, 6.2, 10), M.steel, 0, 2.6, 0); b.add(box(0.8, 0.4, 0.8), M.concrete, 0, -0.45, 0);
  for (let k = 0; k < 10; k++) b.add(box(0.03, 0.03, 0.36), M.steel, 0.14, 0.8 + k * 0.4, 0);
  for (const z of [-0.18, 0.18]) b.add(box(0.03, 4.2, 0.03), M.steel, 0.14, 2.8, z);
  b.add(box(0.12, 1.4, 0.56), M.black, -0.05, 5.6, 0); b.add(box(0.03, 1.8, 0.95), M.black, 0.02, 5.6, 0);
  for (const y of [5.15, 5.6, 6.05]) b.add(cyl(0.22, 0.34, 12, 0.22, true), M.black, -0.24, y + 0.05, 0, 0, 0, PI / 2, 1, 1, 0.5);
  b.build(f);
  const lamps = ['#ff2a1a', '#ffb81a', '#2aff6a'].map((c, i) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(c), emissiveIntensity: 0.05 }); m.userData.own = true;
    const l = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), m); l.position.set(-0.12, 5.15 + i * 0.45, 0); l.rotation.y = -PI / 2; f.add(l); return m;
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), boardTex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `700 ${h * 0.6}px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sig.number, w / 2, h * 0.55); }, 256, 154));
  plate.position.set(-0.06, 4.55, 0); plate.rotation.y = -PI / 2; f.add(plate);
  if (sig.type === 'auto') { const a = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), boardTex((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = `800 ${h * 0.7}px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', w / 2, h * 0.55); })); a.position.set(-0.06, 4.1, 0); a.rotation.y = -PI / 2; f.add(a); }
  // junction route indicator ('feather'): five white lamps lit when the route diverges to a loop or branch
  const fm2 = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color('#fff6e0'), emissiveIntensity: 0.03 }); fm2.userData.own = true;
  if (sig.kind === 'home' || sig.kind === 'starter') { const fb = new Batch(); fb.add(box(0.1, 0.12, 0.9), M.black, -0.05, 6.75, 0.35, PI / 5, 0, 0); fb.build(f); for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), fm2); l.position.set(-0.11, 6.55 + k * 0.1, 0.12 + k * 0.12); l.rotation.y = -PI / 2; f.add(l); } }
  const api = { group: f, sig, aspect: '', feather: null };
  api.set = (asp, feather = false) => { if (feather !== api.feather) { api.feather = feather; fm2.emissiveIntensity = feather ? 3.5 : 0.03; fm2.color.set(feather ? 0xffffff : 0x111111); } if (asp === api.aspect) return; api.aspect = asp; const on = { R: 0, Y: 1, G: 2 }[asp]; lamps.forEach((m, i) => { m.emissiveIntensity = i === on ? 4 : 0.04; m.color.set(i === on ? 0xffffff : 0x111111); }); };
  api.set('G');
  return api;
}
/* ---------- line-side boards ---------- */
export function buildBoard(path, bd) {
  const M = fm(), f = frameAt(path, bd.s, -3.0, 0); const b = new Batch();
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
/* ---------- level crossing with booms, lodge, road and bell ---------- */
export function buildCrossing(path, lc, ground = null) {
  const M = fm(), g = new THREE.Group();
  const road = new THREE.Mesh(crossRoadGeo(path, lc.s, -580, 580, 7, ground), M.road); road.receiveShadow = true; g.add(road);
  const isDbl = !!(ground && ground.net && ground.net.double);
  const trackDs = isDbl ? [0, 5.3] : [0];
  const f = frameAt(path, lc.s, 0, 0); g.add(f);
  const b = new Batch();
  // Level crossing concrete apron + visible shiny running rails & flangeway check-rails across the full road width
  for (const td of trackDs) {
    b.add(box(3.2, 0.08, 7.2), stationMaterials().plain, td, -0.085, 0, 0, 0, 0, 1, 1, 1, C('#4a4c50'));
    for (const rg of [-0.874, 0.874]) {
      b.add(box(0.065, 0.06, 7.25), M.steel, td + rg, -0.024, 0);
      b.add(box(0.045, 0.055, 7.25), M.steel, td + rg + (rg < 0 ? 0.095 : -0.095), -0.026, 0);
    }
  }
  const lodge = new Batch();
  lodge.add(box(3, 2.6, 2.6), stationMaterials().plain, 0, 1.3, 0, 0, 0, 0, 1, 1, 1, C('#efe2c2')); lodge.add(box(3.4, 0.2, 3.0), stationMaterials().plain, 0, 2.7, 0, 0, 0, 0, 1, 1, 1, C('#9c3b25'));
  lodge.add(box(0.05, 0.9, 1.0), stationMaterials().glass, 1.52, 1.6, 0);
  const lf = new THREE.Group(); lf.position.set(-9, 0, -7); lodge.build(lf); f.add(lf);
  const booms = [];
  const offR = isDbl ? 5.3 : 0;
  for (const [side, bx] of [[-1, -4.3], [1, 4.3 + offR]]) {
    const pz = side * 5.6;
    b.add(box(0.5, 1.2, 0.5), M.steel, bx, 0.6, pz);
    const pivot = new THREE.Group(); pivot.position.set(bx, 1.1, pz); f.add(pivot);
    const armLen = isDbl ? 10.6 : 8.2;
    const arm = new THREE.Mesh(box(armLen, 0.14, 0.14), M.white); arm.position.x = -side * (armLen / 2); pivot.add(arm);
    for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(box(0.8, 0.15, 0.15), M.red); st.position.x = -side * (0.9 + i * (armLen / 4.3)); pivot.add(st); }
    booms.push({ pivot, side });
    b.add(cyl(0.04, 2.6, 8), M.steel, bx + side * 0.7, 1.3, side * 7.5);
    b.add(new THREE.CircleGeometry(0.4, 3), M.red, bx + side * 0.7, 2.4, side * 7.5 + side * 0.05, 0, side > 0 ? 0 : PI, 0);
  }
  b.build(f);
  const api = { group: g, lc, booms, angle: 1, down: false };
  api.update = (dt, head, tail, other = false) => {
    const want = (head > lc.s - 900 && tail < lc.s + 25) || other;
    api.down = want;
    const target = want ? 0 : 1;
    api.angle += Math.sign(target - api.angle) * Math.min(Math.abs(target - api.angle), dt * 0.5);
    for (const bm of booms) bm.pivot.rotation.z = -bm.side * api.angle * PI / 2;
  };
  api.update(0, -1e9, -1e9);
  return api;
}
// a highway crossing the track at s, spanning out into the distant hills (-580..580 m) following terrain & bend
export function crossRoadY(path, ground, s, d) {
  const p = path.at(s, {}), sr = s + Math.sin(Math.max(0, Math.abs(d) - 110) / 175) * 26;
  const ty = ground ? Math.max(ground.height(sr,d),ground.height(sr-4,d),ground.height(sr+4,d))+.16 : p.y+.04;
  const isDbl = !!(ground && ground.net && ground.net.double);
  const trackMin = -3.8, trackMax = isDbl ? 9.1 : 3.8;
  const inTrack = d >= trackMin && d <= trackMax;
  const edgeD = d < trackMin ? trackMin - d : d - trackMax;
  // Road sits slightly below rail running top (-0.045) inside the track zone so gleaming rails cut clearly through the asphalt
  return { sr, y: inTrack ? p.y - 0.045 : lerp(p.y - 0.045, ty, smooth(0, 24, edgeD)) };
}
function crossRoadGeo(path, s, d0, d1, w, ground = null) {
  const pos = [], uv = [], idx = [], n = 240;
  for (let i = 0; i <= n; i++) {
    const d = lerp(d0, d1, i / n), { sr, y } = crossRoadY(path, ground, s, d);
    const pr = path.at(sr, {}), rx = -Math.sin(pr.h), rz = Math.cos(pr.h), fx = Math.cos(pr.h), fz = Math.sin(pr.h);
    const ySkirt = y - 1.6;
    const pts = [[-w / 2 - 1.2, ySkirt, 0], [-w / 2, y, 0], [w / 2, y, 1], [w / 2 + 1.2, ySkirt, 1]];
    for (const [e, yy, u] of pts) { pos.push(pr.x + rx * d + fx * e, yy, pr.z + rz * d + fz * e); uv.push(u, d / 8); }
  }
  for (let i = 0; i < n; i++) {
    const a = i * 4;
    idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
    idx.push(a + 1, a + 5, a + 2, a + 2, a + 5, a + 6);
    idx.push(a + 2, a + 6, a + 3, a + 3, a + 6, a + 7);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/* ---------- parallel road segment with smooth curved horizon exits at both ends ---------- */
export function roadDAt(a, b, d, s) {
  const tA = smooth(a + 220, a, s), tB = smooth(b - 220, b, s);
  return d + Math.sign(d || 1) * (tA * tA + tB * tB) * 440;
}
export function roadChunk(path, ground, s0, s1, d, ra = -1e9, rb = 1e9) {
  const pos = [], uv = [], idx = [], p = {}, step = 6;
  const rows = Math.ceil((s1 - s0) / step) + 1;
  for (let r = 0; r < rows; r++) {
    const s = Math.min(s0 + r * step, s1); path.at(s, p); const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    const dc = ra > -1e8 ? roadDAt(ra, rb, d, s) : d;
    const tA = ra > -1e8 ? smooth(ra + 220, ra, s) : 0, tB = rb < 1e8 ? smooth(rb - 220, rb, s) : 0;
    const bend = Math.atan((tA - tB) * Math.sign(d || 1) * 2.2); // tangent widen factor so width stays constant on curve
    const wHalf = 3.6 / Math.max(0.45, Math.cos(bend));
    let jy = -Infinity; for (const c of ground.crossings || []) if (Math.abs(s - c) < 12 && Math.abs(dc - d) < 12) jy = Math.max(jy, p.y - 0.06 - 0.1 * smooth(5, 12, Math.abs(s - c)));
    for (const dd of [dc - wHalf, dc + wHalf]) { const y = Math.max(jy, (ground.deckAt && ground.deckAt(s, d) ? ground.roadY(s, d) : Math.max(ground.height(s, dd - 2.5), ground.height(s, dd + 2.5), ground.height(s, dd))) + 0.09); pos.push(p.x + rx * dd, y, p.z + rz * dd); uv.push(dd > dc ? 1 : 0, s / 8); }
  }
  for (let r = 0; r < rows - 1; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, fm().road); m.receiveShadow = true; return m;
}
/* ---------- road bridge where a road beside the line crosses a canal or river ---------- */
// The road ribbon itself is the deck surface; this adds footways, kerbs, parapets, the slab edge, piers in the water,
// abutments and the earth embankment under the ramps.
export function roadBridge(path, ground, k) {
  const M = fm(), g = new THREE.Group(), p = {};
  M.rbC ||= new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.85, side: THREE.DoubleSide });
  M.rbE ||= new THREE.MeshStandardMaterial({ color: 0x8b7b5c, roughness: 1, side: THREE.DoubleSide });
  const strip = (s0, s1, dIn, dOut, top, bot, mat) => { // a vertical skin between two height functions along the road edge
    const pos = [], idx = [], n = Math.max(2, Math.ceil((s1 - s0) / 2));
    for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; path.at(s, p); const rx = -Math.sin(p.h), rz = Math.cos(p.h); for (const [dd, y] of [[dIn, top(s)], [dOut, bot(s)]]) pos.push(p.x + rx * dd, y, p.z + rz * dd); }
    for (let i = 0; i < n; i++) { const q = i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; g.add(m);
  };
  const ry = (s) => ground.roadY(s, k.d) + 0.08, gy = (s, dd) => ground.height(s, k.d + dd) - 0.6;
  for (const sd of [-1, 1]) {
    const e = k.d + sd * 3.6, f = k.d + sd * 5.4;
    // footway slab beside the carriageway over the whole crossing, then its kerb face, outer edge and parapet
    strip(k.s0 - 2, k.s1 + 2, e, f, (s) => ry(s) + 0.18, (s) => ry(s) + 0.18, M.rbC);
    strip(k.s0 - 2, k.s1 + 2, e, e, (s) => ry(s) + 0.18, ry, M.rbC);
    strip(k.s0 - 2, k.s1 + 2, f, f, (s) => ry(s) + 1.1, (s) => ry(s) - 0.9, M.rbC);
    strip(k.s0 - 2, k.s1 + 2, f - 0.25, f - 0.25, (s) => ry(s) + 1.1, (s) => ry(s) + 0.18, M.rbC);
    // embankment sides under the ramps, down to the ground
    strip(k.a, k.s0 - 2, e, k.d + sd * 6.5, ry, (s) => gy(s, sd * 6.5), M.rbE);
    strip(k.s1 + 2, k.b, e, k.d + sd * 6.5, ry, (s) => gy(s, sd * 6.5), M.rbE);
  }
  // slab underside and piers / abutments
  const b = new Batch(), wy = path.at(k.br.s, {}).y - k.br.depth;
  { const pos = [], idx = [], n = Math.ceil((k.s1 - k.s0 + 4) / 2); for (let i = 0; i <= n; i++) { const s = k.s0 - 2 + (k.s1 - k.s0 + 4) * i / n; path.at(s, p); const rx = -Math.sin(p.h), rz = Math.cos(p.h), y = ry(s) - 0.9; for (const dd of [k.d - 5.4, k.d + 5.4]) pos.push(p.x + rx * dd, y, p.z + rz * dd); } for (let i = 0; i < n; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, M.rbC)); }
  const span = k.s1 - k.s0, np = Math.max(1, Math.round(span / 12));
  for (let i = 0; i <= np; i++) {
    const s = k.s0 + span * i / np, f = frameAt(path, s, k.d, 0), top = ry(s) - 0.9 - path.at(s, {}).y, bot = Math.min(wy, ground.height(s, k.d)) - 1.5 - path.at(s, {}).y;
    const end = i === 0 || i === np;
    b.add(box(end ? 2.4 : 1.2, top - bot, end ? 12 : 9.5), M.stone, 0, (top + bot) / 2, 0);
    b.add(box(end ? 2.6 : 1.6, 0.5, 11.4), M.concrete, 0, top - 0.25, 0);
    b.build(f); g.add(f);
  }
  return g;
}
/* ---------- bridges ---------- */
export function buildBridge(path, ground, br) {
  const M = fm(), g = new THREE.Group(), { a, z, spans } = bridgeLayout(br);
  const deckY = -0.35;
  for (const side of [-1,1]) {
    const d=side*2.48;
    g.add(new THREE.Mesh(sweep(path,a-4,z+4,[[d-.085,.73],[d-.085,.86],[d+.085,.86],[d+.085,.73]],{step:4}),M.yellow));
  }
  // deck slab and parapets
  g.add(new THREE.Mesh(sweep(path, a - 4, z + 4, [[-2.4, deckY - 0.9], [-2.4, deckY], [2.4, deckY], [2.4, deckY - 0.9]], { step: 4 }), M.concrete));
  for (const side of [-1, 1]) g.add(new THREE.Mesh(sweep(path, a - 4, z + 4, side < 0 ? [[-2.5, deckY], [-2.5, 0.75]] : [[2.5, 0.75], [2.5, deckY]], { step: 4 }), br.type === 'canal' ? M.concrete : M.girder));
  const b = new Batch();
  for (let i = 0; i <= spans; i++) {
    const s = a + br.len * i / spans, f = frameAt(path, s, 0, 0), py = path.at(s, {}).y;
    const bot = ground.height(s, 0) - py - 2.5;
    const h = Math.max(2, deckY - 0.9 - bot);
    const pb = new Batch();
    if (br.type === 'viaduct') { pb.add(cyl(1.6, h, 16, 2.2), M.concrete, 0, bot + h / 2, 0); pb.add(box(3.4, 1.0, 6.2), M.concrete, 0, deckY - 1.4, 0); }
    else if (br.type === 'archviaduct') { pb.add(box(2.4, h, 5.4), M.stone, 0, bot + h / 2, 0); pb.add(box(2.8, 0.55, 5.8), M.stone, 0, deckY - 1.15, 0); }
    else if (br.type === 'girder') { pb.add(cyl(1.1, h, 10, 1.5), M.concrete, 0, bot + h / 2, -1.7); pb.add(cyl(1.1, h, 10, 1.5), M.concrete, 0, bot + h / 2, 1.7); pb.add(box(2.8, 0.9, 6.2), M.concrete, 0, deckY - 1.35, 0); }
    else { pb.add(box(2.2, h, 6.0), M.stone, 0, bot + h / 2, 0); pb.add(box(2.6, 0.5, 6.6), M.concrete, 0, deckY - 1.1, 0); }
    pb.build(f); g.add(f);
  }
  if (br.type === 'girder') for (let i = 0; i < spans; i++) {
    const s0 = a + br.len * i / spans, s1 = a + br.len * (i + 1) / spans;
    for (const side of [-1, 1]) {
      const d = side * 2.45;
      b.rod(path.world(s0, d, -0.45, new V3()), path.world(s1, d, -0.45, new V3()), 0.55, M.girder, 4);
      for (let k = 1; k < 5; k++) { const sk = lerp(s0, s1, k / 5); b.rod(path.world(sk, d, -1.0, new V3()), path.world(sk, d, 0.1, new V3()), 0.12, M.girder, 4); }
    }
  }
  if (br.type === 'bowstring') for (let i = 0; i < spans; i++) {
    const s0 = a + br.len * i / spans + 0.8, s1 = a + br.len * (i + 1) / spans - 0.8;
    for (const side of [-1, 1]) {
      const d = side * 2.6, segs = 12;
      for (let k = 0; k < segs; k++) {
        const t0 = k / segs, t1 = (k + 1) / segs, h0 = Math.sin(t0 * PI) * 8.2, h1 = Math.sin(t1 * PI) * 8.2;
        b.rod(path.world(lerp(s0, s1, t0), d, h0, new V3()), path.world(lerp(s0, s1, t1), d, h1, new V3()), 0.24, M.girder, 6);
        if (k > 0 && k < segs) b.rod(path.world(lerp(s0, s1, t0), d, 0, new V3()), path.world(lerp(s0, s1, t0), d, h0, new V3()), 0.06, M.steel, 4);
      }
      b.rod(path.world(s0, d, 0, new V3()), path.world(s1, d, 0, new V3()), 0.22, M.girder, 6);
    }
    for (const t of [0.35, 0.5, 0.65]) { const sc = lerp(s0, s1, t), hc = Math.sin(t * PI) * 8.2; b.rod(path.world(sc, -2.6, hc, new V3()), path.world(sc, 2.6, hc, new V3()), 0.10, M.girder, 4); }
  }
  if (br.type === 'archviaduct') {
    for (let i = 0; i < spans; i++) {
      const sm = a + br.len * (i + 0.5) / spans, spanLen = br.len / spans, archR = Math.max(4, spanLen * 0.42);
      const f = frameAt(path, sm, 0, 0);
      const ab = new Batch();
      // stone spandrel wall + semicircular arch underside
      const sp = new THREE.Shape();
      sp.moveTo(-spanLen / 2, deckY - 0.9); sp.lineTo(spanLen / 2, deckY - 0.9);
      sp.lineTo(spanLen / 2, deckY - 0.9 - archR); sp.absarc(0, deckY - 0.9 - archR, archR, 0, PI, false);
      sp.lineTo(-spanLen / 2, deckY - 0.9 - archR); sp.closePath();
      const sg = new THREE.ExtrudeGeometry(sp, { depth: 4.8, bevelEnabled: false, curveSegments: 14 });
      sg.translate(0, 0, -2.4);
      ab.add(sg, M.stone);
      ab.build(f); g.add(f);
    }
  }
  if (br.type === 'truss') for (let i = 0; i < spans; i++) {
    const s0 = a + br.len * i / spans + 0.6, s1 = a + br.len * (i + 1) / spans - 0.6;
    for (const side of [-1, 1]) {
      const d = side * 2.6, P = (s, up) => path.world(s, d, up, new V3());
      const n = 6;
      b.rod(P(s0, 0), P(s0 + 3, 6.2), 0.16, M.girder, 6); b.rod(P(s1, 0), P(s1 - 3, 6.2), 0.16, M.girder, 6);
      b.rod(P(s0 + 3, 6.2), P(s1 - 3, 6.2), 0.16, M.girder, 6); b.rod(P(s0, 0), P(s1, 0), 0.16, M.girder, 6);
      for (let k = 0; k < n; k++) { const t0 = lerp(s0 + 3, s1 - 3, k / n), t1 = lerp(s0 + 3, s1 - 3, (k + 1) / n); b.rod(P(t0, 6.2), P((t0 + t1) / 2, 0), 0.08, M.girder, 5); b.rod(P((t0 + t1) / 2, 0), P(t1, 6.2), 0.08, M.girder, 5); }
    }
    for (let k = 0; k <= 4; k++) { const s = lerp(s0 + 3, s1 - 3, k / 4); b.rod(path.world(s, -2.6, 6.2, new V3()), path.world(s, 2.6, 6.2, new V3()), 0.07, M.girder, 5); }
  }
  if (!b.empty) b.build(g);
  return g;
}
/* ---------- tunnel: mound loft with arch bore and stone portals ---------- */
export function buildTunnel(path, t, idx) {
  const M = fm(), g = new THREE.Group(), R = 3.5, cy = 3.3;
  const arch = []; for (let i = 0; i <= 16; i++) { const a = PI - i / 16 * PI; arch.push([Math.cos(a) * R, cy + Math.sin(a) * R]); }
  const inner = [[-R, -0.7], ...arch, [R, -0.7]];
  M.bore ||= new THREE.MeshStandardMaterial({ color: 0x2b2824, roughness: 1, side: THREE.DoubleSide, flatShading: true });
  g.add(new THREE.Mesh(sweep(path, t.s0, t.s1, inner, { step: 4, uScale: 0.3, vScale: 0.3 }), M.bore)); // soot-dark bore: the opening reads as a tunnel from outside
  const outer = []; for (let i = 0; i <= 20; i++) { const d = lerp(-70, 70, i / 20); outer.push([d, 14 + 16 * Math.cos(d / 70 * PI / 2) - (Math.abs(d) > 50 ? (Math.abs(d) - 50) * 0.6 : 0)]); }
  outer[0][1] = -6; outer[outer.length - 1][1] = -6;
  // the hill over the tunnel is the terrain itself (see Ground.height); the portal sits in a rock face cut into it
  const mound = { material: M.rock };
  for (const [s, dir] of [[t.s0, -1], [t.s1, 1]]) {
    const f = frameAt(path, s, 0, 0);
    const archHole = () => { const h = new THREE.Path(); h.moveTo(R, -0.7); h.lineTo(R, cy); h.absarc(0, cy, R, 0, PI, false); h.lineTo(-R, -0.7); h.closePath(); return h; };
    // hillside cap following the mound profile, with the bore cut out
    const capShape = new THREE.Shape(outer.map(([d, y]) => new THREE.Vector2(d, y))); capShape.holes.push(archHole());
    const cap = new THREE.Mesh(new THREE.ShapeGeometry(capShape, 16), mound.material); cap.rotation.y = -PI / 2; cap.position.x = dir * 0.3; f.add(cap);
    // stone portal with wing walls
    const shape = new THREE.Shape(); shape.moveTo(-6.5, -0.7); shape.lineTo(6.5, -0.7); shape.lineTo(6.5, 9.2); shape.lineTo(-6.5, 9.2); shape.closePath(); shape.holes.push(archHole());
    const face = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false, curveSegments: 16 }), M.stone);
    face.rotation.y = -PI / 2; face.position.x = dir > 0 ? 0.35 : -1.25; f.add(face);
    const wb = new Batch();
    for(let j=0;j<19;j++){
      const a=(j+.5)*PI/19;
      wb.add(box(.56,j===9?.73:.42,.57),j%2?M.concrete:M.stone,dir*1.24,cy+3.82*Math.sin(a),3.82*Math.cos(a),-a,0,0);
    }
    for(const edge of [-1,1]) for(let k=0;k<6;k++)wb.add(box(.44,.45,.52),k%2?M.black:M.yellow,dir*1.19,.18+k*.46,edge*3.94);
    for (const side of [-1, 1]) wb.add(box(7, 6, 0.8), M.stone, dir * 3.0, 2.3, side * 7.5, 0, side * dir * 0.5, 0);
    wb.add(box(1.2, 0.5, 14), M.stone, dir * 0.3, 9.4, 0);
    wb.build(f);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), boardTex((c, w, h) => { c.fillStyle = '#f2f2ee'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = `800 ${h * 0.55}px ${FONT.bar}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TUNNEL No. ' + (20 + idx), w / 2, h * 0.55); }, 512, 128));
    plate.position.set(dir > 0 ? 1.3 : -1.3, 8.2, 0); plate.rotation.y = dir > 0 ? PI / 2 : -PI / 2; f.add(plate);
    g.add(f);
  }
  return g;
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
// Village or hamlet: non-overlapping houses with plinths, framed windows (lit at night), doors, sunshades,
// roof tanks, stair rooms, dishes; mud huts with thatch (Rajasthan), tiled roofs (Ghats), courtyard walls,
// cots, hand pumps, haystacks, a shrine with a flag, a shop, a pond, lamp posts and wires.
// Returns the group with userData.spots (open ground for people/animals) and userData.chimneys (smoke).
export function buildVillage(...a) { const it = buildVillageGen(...a); let r; do r = it.next(); while (!r.done); return r.value; }
export function* buildVillageGen(path, ground, region, s, d, seed, { n: nOpt, spread = 1 } = {}) {
  const regEff = region === 'grand' ? dominantRegionAt(ground.route, s) : region;
  const S = stationMaterials(), M = fm(), r = rng(seed), b = new Batch(), g = new THREE.Group();
  const n = nOpt || 10 + Math.floor(r() * 14), houses = [], spots = [], chimneys = [];
  const P = (ss, dd) => { const p = path.world(ss, dd, 0); return { x: p.x, z: p.z, h: p.h, y: ground.height(ss, dd) }; };
  const frameM = (ss, dd, yaw, y) => { const p = P(ss, dd); return new THREE.Matrix4().compose(new V3(p.x, y ?? p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new V3(1, 1, 1)); };
  const put = (m, geo, mat, x, y, z, c, rx = 0, ry = 0, rz = 0) => { const mm = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1)); b.addM(geo, mat, m.clone().multiply(mm), c); };
  const pal = PAL[regEff] || PAL.punjab, trims = ['#7a3b22', '#2e6db4', '#3b7d3b', '#b03a2e', '#6b4a2e', '#1f6f6f'].map(C);
  const free = (ss, dd, rad) => { if (Math.abs(dd) < 22) return false; for (const h of houses) if (Math.hypot(h.s - ss, h.d - dd) < h.r + rad + 1.2) return false; return true; };
  let lastY = 0;
  for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
    if (i - lastY >= 3) { lastY = i; b.build(g); yield; }
    const ss = s + (r() - 0.5) * 140 * spread, dd = d + (r() - 0.5) * 110 * spread;
    const hut = regEff === 'rajasthan' && r() < 0.35;
    const w = hut ? 4 : 5 + r() * 5, dp = hut ? 4 : 5 + r() * 4, rad = Math.hypot(w, dp) / 2;
    if (!free(ss, dd, rad)) continue;
    const hill = ['himalaya','ghats','konkan','foothill','assam'].includes(regEff);
    const levels = hill ? [[-1,-1],[-1,1],[1,-1],[1,1],[0,0]].map(([u,v]) => ground.height(ss+u*w*.55,dd+v*dp*.55)) : [];
    const base = hill ? Math.max(...levels) : undefined;
    if (hill && base-Math.min(...levels)>2.4) continue;
    i++; houses.push({ s: ss, d: dd, r: rad });
    const p = P(ss, dd), yaw = -p.h + (r() < 0.5 ? 0 : PI) + (r() - 0.5) * 0.25, m = frameM(ss, dd, yaw, base);
    if (hill) put(m,box(w+.2,3.2,dp+.2),S.plain,0,-1.56,0,C('#706c64'));
    const col = C(pal[Math.floor(r() * pal.length)]), trim = trims[Math.floor(r() * trims.length)];
    if (hut) { // round mud hut with conical thatch
      put(m, cyl(2.0, 2.3, 16), S.plain, 0, 1.15, 0, C('#c49a6c')); put(m, cyl(2.08, 0.35, 16), S.plain, 0, 0.17, 0, C('#a87b52'));
      put(m, new THREE.ConeGeometry(2.6, 2.1, 16), S.plain, 0, 3.3, 0, C('#b8955a')); put(m, box(0.9, 1.7, 0.1), S.wood, 0, 0.85, 2.0);
      if (r() < 0.4) chimneys.push(new V3().setFromMatrixPosition(m.clone().multiply(new THREE.Matrix4().makeTranslation(0.8, 4.2, 0))));
      continue;
    }
    const floors = regEff === 'himalaya' ? (r() < 0.48 ? 2 : 1) : r() < (regEff === 'punjab' || regEff === 'gangetic' ? 0.45 : 0.3) ? 2 : 1, h = 3.1 * floors, brick = (regEff === 'punjab' || regEff === 'gangetic') && r() < 0.22;
    const isHim = regEff === 'himalaya';
    put(m, box(w, h, dp), brick ? S.brick : S.plain, 0, h / 2, 0, col);
    put(m, box(w + 0.14, isHim ? 3.2 : 0.5, dp + 0.14), S.plain, 0, isHim ? -1.1 : 0.25, 0, isHim ? C('#5c6168') : col.clone().multiplyScalar(0.72));
    if (isHim) {
      // Himalayan Pahadi timber beams, balcony verandah, and dark cedar corner posts
      const timber = C('#4d2e1b');
      for (const [cx, cz] of [[-w / 2, -dp / 2], [w / 2, -dp / 2], [w / 2, dp / 2], [-w / 2, dp / 2]]) put(m, box(0.22, h, 0.22), S.wood, cx, h / 2, cz, timber);
      for (let fl = 1; fl <= floors; fl++) put(m, box(w + 0.12, 0.22, dp + 0.12), S.wood, 0, fl * 3.1 - 0.1, 0, timber);
      if (floors >= 2) {
        put(m, box(w + 0.2, 0.14, 1.3), S.wood, 0, 3.12, dp / 2 + 0.65, timber);
        put(m, box(w + 0.2, 0.12, 0.08), S.wood, 0, 3.95, dp / 2 + 1.25, timber);
        for (let px = -w / 2; px <= w / 2 + 0.05; px += w / Math.max(2, Math.round(w / 1.8))) put(m, box(0.1, 0.85, 0.1), S.wood, clamp(px, -w / 2, w / 2), 3.55, dp / 2 + 1.25, timber);
      }
    } else if (floors === 2) put(m, box(w + 0.06, 0.18, dp + 0.06), S.plain, 0, 3.1, 0, trim);
    // windows with frames and sunshades on each facade, per floor
    for (const [fx, fz, len, ry] of [[0, dp / 2, w, 0], [0, -dp / 2, w, PI], [w / 2, 0, dp, PI / 2], [-w / 2, 0, dp, -PI / 2]]) {
      const k = Math.max(1, Math.floor(len / 2.7));
      for (let f = 0; f < floors; f++) for (let j = 0; j < k; j++) {
        const off = (j - (k - 1) / 2) * (len / k), wy = 1.65 + f * 3.1, isDoor = f === 0 && ry === 0 && j === Math.floor(k / 2);
        const ox = fx + Math.cos(ry) * off, oz = fz - Math.sin(ry) * off, nx = Math.sin(ry) * 0.03, nz = Math.cos(ry) * 0.03;
        if (isDoor) { put(m, box(1.0, 2.1, 0.06), S.wood, ox + nx, 1.05, oz + nz, trim, 0, ry); put(m, box(1.3, 0.2, 0.6), S.plain, ox + nx * 10, 0.1, oz + nz * 10, C('#9a948a'), 0, ry); put(m, box(1.4, 0.07, 0.5), S.plain, ox + nx * 8, 2.3, oz + nz * 8, col.clone().multiplyScalar(0.85), 0, ry); continue; }
        put(m, box(0.82, 0.95, 0.05), r() < (isHim ? 0.72 : 0.55) ? NIGHT.win : NIGHT.winOff, ox + nx, wy, oz + nz, null, 0, ry);
        put(m, box(0.98, 1.1, 0.03), S.plain, ox + nx * 0.6, wy, oz + nz * 0.6, trim, 0, ry);
        put(m, box(0.03, 0.95, 0.07), S.plain, ox + nx * 1.4, wy, oz + nz * 1.4, trim, 0, ry);
        put(m, box(1.15, 0.06, 0.38), S.plain, ox + nx * 6, wy + 0.62, oz + nz * 6, col.clone().multiplyScalar(0.88), 0, ry);
      }
    }
    if (isHim) {
      // Non-overlapping colored tin fascia eave trim + crisp snow-capped gable roof + smoking stone chimney
      const tinCols = ['#8c2420', '#1f5438', '#26496e', '#464d56'], tinC = C(tinCols[Math.floor(r() * tinCols.length)]);
      const rh = 2.6 + r() * 0.6, ov = 0.72;
      put(m, box(w + 1.15, 0.18, dp + ov * 2), S.plain, 0, h + 0.09, 0, tinC);
      const snowRoof = new THREE.Shape([[-dp / 2 - ov + 0.04, 0], [dp / 2 + ov - 0.04, 0], [0, rh]].map(([a2, c]) => new THREE.Vector2(a2, c)));
      const sg = new THREE.ExtrudeGeometry(snowRoof, { depth: w + 1.04, bevelEnabled: false }); sg.rotateY(PI / 2); sg.translate(-w / 2 - 0.52, 0, 0);
      put(m, sg, S.plain, 0, h + 0.18, 0, C('#f1f6fb'));
      put(m, box(0.65, 1.8, 0.65), S.plain, w * 0.25, h + 0.18 + rh * 0.55, 0, C('#6e737a'));
      if (r() < 0.55) chimneys.push(new V3().setFromMatrixPosition(m.clone().multiply(new THREE.Matrix4().makeTranslation(w * 0.25, h + 0.18 + rh * 0.55 + 1.0, 0))));
    } else if ((region === 'ghats' || region === 'konkan') && r() < 0.78) {
      const roof = new THREE.Shape([[-dp / 2 - 0.6, 0], [dp / 2 + 0.6, 0], [0, 2.0]].map(([a2, c]) => new THREE.Vector2(a2, c)));
      const rg = new THREE.ExtrudeGeometry(roof, { depth: w + 0.8, bevelEnabled: false }); rg.rotateY(PI / 2); rg.translate(-w / 2 - 0.4, 0, 0);
      put(m, rg, S.tile, 0, h, 0);
      if (r() < 0.35) chimneys.push(new V3().setFromMatrixPosition(m.clone().multiply(new THREE.Matrix4().makeTranslation(w * 0.3, h + 1.6, 0))));
    } else {
      put(m, box(w + 0.2, 0.22, dp + 0.2), S.plain, 0, h + 0.11, 0, C('#a39d92'));
      for (const [x, z, sw, sd] of [[0, dp / 2, w, 0.15], [0, -dp / 2, w, 0.15], [w / 2, 0, 0.15, dp], [-w / 2, 0, 0.15, dp]]) put(m, box(sw + 0.1, 0.85, sd + 0.1), S.plain, x, h + 0.6, z, col);
      put(m, box(w + 0.32, 0.08, dp + 0.32), S.plain, 0, h + 1.06, 0, trim);
      if (r() < 0.7) { put(m, cyl(0.55, 1.15, 14), S.plain, w * 0.28, h + 0.8, dp * 0.22, C('#1a1a1a')); put(m, cyl(0.2, 0.08, 10), S.plain, w * 0.28, h + 1.42, dp * 0.22, C('#1a1a1a')); }
      if (r() < 0.45) { put(m, box(2.0, 2.4, 2.0), S.plain, -w / 2 + 1.3, h + 1.2, -dp / 2 + 1.3, col); put(m, box(2.3, 0.15, 2.3), S.plain, -w / 2 + 1.3, h + 2.45, -dp / 2 + 1.3, C('#a39d92')); put(m, box(0.8, 1.9, 0.05), S.wood, -w / 2 + 1.3, h + 0.95, -dp / 2 + 2.31, trim); }
      if (r() < 0.3) { put(m, new THREE.ConeGeometry(0.42, 0.22, 14, 1, true), S.plain, w * 0.1, h + 1.25, -dp * 0.3, C('#e8e8e4'), -0.9, 0.4, 0); put(m, cyl(0.025, 0.5, 5), S.plain, w * 0.1, h + 0.95, -dp * 0.3, C('#888')); }
      if (region === 'rajasthan' && r() < 0.25) put(m, new THREE.SphereGeometry(1.3, 12, 6, 0, PI * 2, 0, PI / 2), S.plain, -w * 0.2, h + 0.2, 0, col);
      if (r() < 0.25) chimneys.push(new V3().setFromMatrixPosition(m.clone().multiply(new THREE.Matrix4().makeTranslation(-w * 0.35, h + 1.0, dp * 0.35))));
    }
    // courtyard wall in lowlands; Himalayan prayer flag poles on high ridges
    if (!isHim && r() < 0.35) { const cz = dp / 2 + 3.2; put(m, box(w + 1, 1.5, 0.22), S.plain, 0, 0.75, cz + 2.8, col.clone().multiplyScalar(0.9)); for (const sx of [-1, 1]) put(m, box(0.22, 1.5, 5.6), S.plain, sx * (w / 2 + 0.5), 0.75, cz, col.clone().multiplyScalar(0.9)); put(m, box(1.6, 1.4, 0.06), S.plain, 0, 0.75, cz + 2.95, trim); }
    if (isHim && r() < 0.45) {
      const fx = w / 2 + 1.5, fz = dp / 2 + 1.4;
      put(m, cyl(0.04, 4.4, 6), S.wood, fx, 2.2, fz, C('#5c4632'));
      ['#2d6cdf', '#f4f4f0', '#d93829', '#2b8a3e', '#f2c029'].forEach((fc, fi) => put(m, box(0.32, 0.36, 0.02), S.plain, fx - 0.35 - fi * 0.4, 3.85 - fi * 0.04, fz, C(fc)));
    } else if (!isHim) {
      const ex = r();
      if (ex < 0.3) { const cx = w / 2 + 1.6; put(m, box(1.9, 0.08, 0.9), S.wood, cx, 0.45, 0, null); put(m, box(1.8, 0.04, 0.8), S.plain, cx, 0.49, 0, C('#d9c9a0')); for (const [lx, lz] of [[-0.85, -0.38], [0.85, -0.38], [-0.85, 0.38], [0.85, 0.38]]) put(m, box(0.07, 0.45, 0.07), S.wood, cx + lx, 0.22, lz, null); }
      else if (ex < 0.5) { const hx = -w / 2 - 1.5; put(m, box(0.6, 0.1, 0.6), S.plain, hx, 0.05, 0, C('#8e8a82')); put(m, cyl(0.08, 0.9, 8), S.plain, hx, 0.5, 0, C('#2f6b3a')); put(m, box(0.5, 0.06, 0.06), S.plain, hx + 0.25, 0.95, 0, C('#2f6b3a'), 0, 0, -0.3); put(m, cyl(0.03, 0.25, 6), S.plain, hx - 0.1, 0.75, 0, C('#2f6b3a'), 0, 0, PI / 2); }
      else if (ex < 0.68 && region !== 'ghats') { const hx = w / 2 + 3; put(m, cyl(1.4, 1.6, 12, 1.5), S.plain, hx, 0.8, 1, C('#c9a75a')); put(m, new THREE.ConeGeometry(1.55, 1.5, 12), S.plain, hx, 2.35, 1, C('#b8954a')); }
    }
  }
  b.build(g); yield;
  // shrine with flag, small shop with a bright shutter and board
  if (n >= 6) {
    for (let k = 0; k < 10; k++) { const ss = s + (r() - 0.5) * 120 * spread, dd = d + (r() - 0.5) * 90 * spread; if (!free(ss, dd, 3)) continue; houses.push({ s: ss, d: dd, r: 3 }); const m = frameM(ss, dd, -P(ss, dd).h + PI / 2);
      put(m, box(3.2, 0.6, 3.2), S.plain, 0, 0.3, 0, C('#efe9dc')); put(m, box(2.2, 2.4, 2.2), S.plain, 0, 1.8, 0, C('#f4efe4'));
      for (let t = 0; t < 4; t++) put(m, new THREE.CylinderGeometry(1.2 - t * 0.28, 1.35 - t * 0.28, 0.7, 8), S.plain, 0, 3.35 + t * 0.62, 0, C(t % 2 ? '#f4efe4' : '#e9c46a'));
      put(m, new THREE.ConeGeometry(0.18, 0.6, 8), S.plain, 0, 6.0, 0, C('#d4a017')); put(m, cyl(0.03, 3.2, 5), S.plain, 1.2, 3.6, 0, C('#777')); put(m, box(0.02, 0.5, 0.8), S.plain, 1.2, 4.9, 0.4, C('#ff7f1a'), 0, 0, 0.1);
      put(m, box(0.9, 1.6, 0.05), S.wood, 0, 1.4, 1.11, C('#8a2f1e')); break; }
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
    const pos = [], idx = []; const wire = new THREE.MeshStandardMaterial({ color: 0x333333 }); wire.userData.own = true;
    for (const [up, dz] of [[22, -6.5], [22, 6.5], [27, -6.5], [27, 6.5]]) {
      const pts = [];
      for (let i = 0; i < im.count - 1; i++) for (let k = 0; k <= 8; k++) { const s = 140 + (i + k / 8) * 280, sag = 4 * (k / 8) * (1 - k / 8) * 5; const p = path.world(s, lm.d + dz, 0); pts.push(p.x, lerp(ground.height(140 + i * 280, lm.d), ground.height(140 + (i + 1) * 280, lm.d), k / 8) + up - 1.2 - sag, p.z); }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.add(new THREE.Line(lg, wire));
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
const VEG = {
  punjab: [['neem', 0.32], ['tall', 0.95], ['mango', 0.12], ['banyan', 0.012], ['shrub', 0.35], ['haystack', 0.08], ['buffalo', 0.06], ['cow', 0.04], ['gulmohar', 0.03], ['bougain', 0.03]],
  rajasthan: [['khejri', 0.42], ['babool', 0.3], ['dryshrub', 0.75], ['camel', 0.05], ['neem', 0.04]],
  foothill: [['forest', 0.95], ['pine', 0.85], ['mango', 0.25], ['shrub', 0.55], ['cow', 0.03]],
  ghats: [['forest', 1.7], ['mango', 0.45], ['palm', 0.32], ['bamboo', 0.22], ['neem', 0.25], ['shrub', 0.7], ['buffalo', 0.03], ['gulmohar', 0.05], ['banana', 0.1], ['bougain', 0.04]],
  konkan: [['palm', 1.15], ['forest', 1.1], ['mango', 0.55], ['bamboo', 0.35], ['shrub', 0.75], ['buffalo', 0.03], ['gulmohar', 0.05], ['banana', 0.16], ['bougain', 0.05]],
  kerala: [['palm', 1.65], ['bamboo', 0.45], ['mango', 0.55], ['forest', 0.65], ['banyan', 0.03], ['shrub', 0.85], ['buffalo', 0.03], ['banana', 0.3], ['gulmohar', 0.04], ['bougain', 0.05]],
  coastal_tn: [['palm', 1.25], ['neem', 0.48], ['banyan', 0.04], ['mango', 0.28], ['shrub', 0.5], ['cow', 0.05], ['banana', 0.12], ['gulmohar', 0.05], ['bougain', 0.06]],
  coastal_ap: [['palm', 1.1], ['mango', 0.42], ['banyan', 0.03], ['neem', 0.35], ['bamboo', 0.2], ['shrub', 0.55], ['buffalo', 0.04], ['banana', 0.14], ['gulmohar', 0.05], ['bougain', 0.05]],
  deccan: [['neem', 0.52], ['mango', 0.36], ['banyan', 0.03], ['babool', 0.28], ['shrub', 0.55], ['cow', 0.05], ['buffalo', 0.03], ['gulmohar', 0.09], ['bougain', 0.05]],
  bengal: [['palm', 0.95], ['bamboo', 0.62], ['mango', 0.45], ['banyan', 0.04], ['neem', 0.32], ['shrub', 0.65], ['haystack', 0.06], ['cow', 0.06], ['banana', 0.26], ['gulmohar', 0.05], ['bougain', 0.04]],
  coalbelt: [['babool', 0.24], ['neem', 0.22], ['forest', 0.3], ['dryshrub', 0.55], ['shrub', 0.25]],
  assam: [['bamboo', 1.05], ['forest', 1.1], ['mango', 0.35], ['khejri', 0.38], ['palm', 0.22], ['shrub', 0.95], ['buffalo', 0.04], ['banana', 0.2]],
  himalaya: [['snowpine', 1.45], ['pine', 1.45], ['shrub', 0.35]],
  gangetic: [['neem', 0.4], ['mango', 0.32], ['banyan', 0.025], ['tall', 0.55], ['shrub', 0.4], ['haystack', 0.06], ['buffalo', 0.05], ['cow', 0.06], ['gulmohar', 0.04], ['bougain', 0.03]],
};
// every tree a little different: some yellower, some deeper, some dusty (same tint near and far, so nothing pops)
const TINT = new THREE.Color();
function treeTint(id, kind) { if (kind === 'snowpine') return TINT.setRGB(1, 1, 1); const a = Math.abs(Math.sin(id * 12.9898 + 4.1) * 43758.5453) % 1, b = Math.abs(Math.sin(id * 78.233 + 1.7) * 24634.6345) % 1, v = 0.8 + 0.32 * a; return TINT.setRGB(v * (0.94 + 0.2 * b), v, v * (1.02 - 0.24 * b)); }
// Woods, groves and field-edge tree lines beyond the detailed trees. Only the light impostors are used out here,
// so whole hillsides can be wooded for a few thousand triangles.
const WOODS = { // trees per 200 m, how much of the land stays open (-1..1), and the mix
  ghats: [520, -0.25, ['forest', 'forest', 'forest', 'mango', 'bamboo', 'neem']], konkan: [440, -0.2, ['forest', 'forest', 'palm', 'mango', 'bamboo']], kerala: [460, -0.25, ['palm', 'palm', 'palm', 'forest', 'mango', 'bamboo']],
  assam: [430, -0.2, ['forest', 'forest', 'bamboo', 'mango']], bengal: [230, 0.08, ['mango', 'palm', 'bamboo', 'neem']], foothill: [340, -0.12, ['forest', 'forest', 'neem', 'mango']], himalaya: [330, -0.15, ['pine', 'pine', 'snowpine']],
  coastal_tn: [190, 0.05, ['palm', 'palm', 'neem', 'mango']], coastal_ap: [220, 0.05, ['palm', 'mango', 'neem', 'mango']], deccan: [150, 0.12, ['neem', 'mango', 'babool', 'neem']], coalbelt: [120, 0.1, ['neem', 'babool', 'forest']],
  gangetic: [170, 0.2, ['mango', 'neem', 'mango', 'tall']], punjab: [130, 0.25, ['neem', 'tall', 'mango']], rajasthan: [46, 0.05, ['khejri', 'babool', 'khejri']],
};
export function* farWoods(path, ground, region, s0, s1, seed, avoid, density, out) {
  const r = rng(seed), reg0 = ground.route?.biomes?.length ? dominantRegionAt(ground.route, (s0 + s1) / 2) : region, [count, open, mix] = WOODS[reg0] || WOODS.gangetic, lists = {};
  const farm = reg0 === 'punjab' || reg0 === 'gangetic', n = Math.round((count * (s1 - s0) / 200) * clampN(0.35 + 0.65 * density, 0.4, 1.2)), P = {}, eu = new THREE.Euler(), qt = new THREE.Quaternion(), sc = new V3(), at = new V3(), add = (s, d, kind) => {
    if (avoid(s, d)) return; const y = ground.height(s, d); path.at(s, P); if (reg0 === 'himalaya' && y - P.y > 84) return;
    const k = 0.78 + r() * 0.6; eu.set(0, r() * PI * 2, 0); (lists[kind] ||= []).push(new THREE.Matrix4().compose(at.set(P.x - Math.sin(P.h) * d, y - 0.25, P.z + Math.cos(P.h) * d), qt.setFromEuler(eu), sc.set(k * (0.9 + r() * 0.25), k, k * (0.9 + r() * 0.25)))); };
  for (let i = 0; i < n; i++) {
    if ((i & 63) === 63) yield;
    const s = s0 + r() * (s1 - s0), d = (r() < 0.5 ? -1 : 1) * (112 + Math.pow(r(), 1.15) * 500);
    if (noise2(s / 95 + 3, d / 70) * 0.7 + noise2(s / 31, d / 27 + 9) * 0.3 < open) continue;
    add(s, d, mix[Math.floor(r() * mix.length)]);
  }
  if (farm) { // tree lines along the bunds between holdings
    yield; const F = fieldLayout(reg0).filter((f) => f.d0 > 100), lines = Math.round(5 + 5 * density);
    for (let k = 0; k < lines; k++) { const f = F[Math.floor(r() * F.length)], base = Math.floor(s0 / FIELD_PERIOD) * FIELD_PERIOD, along = r() < 0.6, kind = r() < 0.65 ? 'tall' : 'neem';
      if (along) for (let s = Math.max(s0, base + f.c0); s < Math.min(s1, base + f.c1); s += 6 + r() * 5) add(s, f.side * f.d0, kind); else if (base + f.c0 >= s0 && base + f.c0 < s1) for (let d = f.d0; d < f.d1; d += 6 + r() * 5) add(base + f.c0, f.side * d, kind); }
  }
  yield;
  const items = []; for (const [kind, list] of Object.entries(lists)) list.forEach((m, i) => items.push([kind, i, m]));
  const im = woodsMesh(items); if (im) { items.forEach((it, i) => im.setColorAt(i, treeTint(i, it[0]))); im.computeBoundingSphere(); out.add(im); }
}
export function vegetationChunk(...a) { const it = vegetationGen(...a); let r; while (!(r = it.next()).done); return r.value; }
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
  for (const [kind, dens] of speciesList) {
    const habitat=localClimate(ground.route,(s0+s1)/2)[2];
    const grove=['forest','palm','pine','bamboo','shrub','neem','banana'].includes(kind);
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
      if (avoid(s, d)) continue;
      const y = ground.height(s, d), p = path.world(s, d, 0);
      if (effReg === 'himalaya') {
        const rel = y - p.y;
        if (rel > 84 && r() < 0.92) continue; // keep bare snow & granite crags visible above timberline
        if (kind === 'snowpine' && rel < 10 && (!isMulti && s < 6500) && r() < 0.78) continue;
        if (kind === 'pine' && rel > 36 && r() < 0.72) continue;
      }
      const k = kind === 'haystack' || kind === 'buffalo' || kind === 'cow' || kind === 'camel' ? 1 : kind === 'banyan' ? 0.9 + r() * 0.3 : 0.75 + r() * 0.55;
      e.set(0, r() * PI * 2, 0); q.setFromEuler(e); m4.compose(v.set(p.x, y - 0.15, p.z), q, sc.set(k, k, k));
      mats.push(m4.clone()); dists.push([Math.abs(d), p.x, p.z]);
    }
    if (!mats.length) continue;
    const isTree = !!initTrees()[kind];
    if (kind === 'buffalo' || kind === 'cow' || kind === 'camel') { // grazing / resting animals use the rigged creature models
      const list = mats.map((mm) => { const p0 = new V3().setFromMatrixPosition(mm), q0 = new THREE.Quaternion().setFromRotationMatrix(mm), y0 = new THREE.Euler().setFromQuaternion(q0, 'YXZ').y; return { x: p0.x, y: p0.y + 0.15, z: p0.z, yaw: y0, mode: r() < 0.25 ? MODE.rest : MODE.graze, phase: r() * 20, h: 0.92 + r() * 0.16, girth: 0.95 + r() * 0.1, ...dressAnimal(r, kind) }; });
      g.add(crowd(kind, list, { lod: true, far: 70, shadows: true })); continue; }
    if (!isTree) { const im = new THREE.InstancedMesh(PREFAB[kind], VC, mats.length); mats.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = true; im.receiveShadow = false; im.computeBoundingSphere(); g.add(im); continue; }
    // spread the instances over the species' variants. Real trees are drawn only near the camera, tree by tree; the far
    // versions of every species in the chunk share one draw.
    const nv = treeVariants(kind);
    for (let v = 0; v < nv; v++) { const mm = mats.filter((_, i) => i % nv === v); if (!mm.length) continue;
      const cols = mm.map((_, i) => treeTint(i * nv + v, kind).clone()); lods.push(new NearSet(treeMesh(kind, mm.length, v, true), mm, cols)); g.add(lods[lods.length - 1].im);
      mm.forEach((m, i) => { far.push([kind, v, m, true]); farCol.push(cols[i]); }); }
  }
  yield;
  { const im = woodsMesh(far); if (im) { farCol.forEach((c, i) => im.setColorAt(i, c)); im.computeBoundingSphere(); g.add(im); } }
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
function tsMats() { if (TS) return TS; TS = { concrete: new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.9 }), yellow: new THREE.MeshStandardMaterial({ color: 0xe8c547, roughness: 0.7 }), dark: new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.8 }), wall: new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.95 }), wire: new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.5, metalness: 0.7 }), drain: new THREE.MeshStandardMaterial({ color: 0x8d8b85, roughness: 0.95 }) }; return TS; }
export function tracksideChunk(path, ground, s0, s1, stations, rng0, blocked = null, net = null) {
  const RD = net && net.double ? 5.3 : 0, srec = (st) => net && net.stations[st.index];
  const T = tsMats(), b = new Batch(), g = new THREE.Group(), r = rng(rng0), p = {};
  const put = (s, d, geo, mat, y = 0, ry = 0) => { path.at(s, p); const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d; b.add(geo, mat, x, ground.height(s, d) + y, z, 0, -p.h + ry, 0); };
  // kilometre posts every 1 km, half-km posts between (white concrete with black cap)
  for (let s = Math.ceil(s0 / 500) * 500; s < s1; s += 500) { const km = s % 1000 === 0; put(s, RD + 3.9, box(0.22, km ? 1.1 : 0.8, km ? 0.5 : 0.3), T.concrete, km ? 0.55 : 0.4); put(s, RD + 3.9, box(0.24, 0.16, km ? 0.52 : 0.32), T.dark, km ? 1.05 : 0.75);
    if (km) { const lab = textDecal(String(s / 1000), `800 120px ${FONT.bar}`, '#111', 0.24); path.at(s, p); lab.position.set(p.x - Math.sin(p.h) * (RD + 3.78), ground.height(s, RD + 3.9) + 0.7, p.z + Math.cos(p.h) * (RD + 3.78)); lab.rotation.y = -p.h - PI / 2; g.add(lab); } }
  // relay / location huts every ~1.8 km
  for (let s = Math.ceil(s0 / 1800) * 1800 + 600; s < s1; s += 1800) { const d = (s / 1800) % 2 ? -7.5 : 7.5 + RD; put(s, d, box(3.2, 2.6, 2.6), T.wall, 1.3); put(s, d, box(3.6, 0.18, 3.0), T.dark, 2.7); put(s, d - Math.sign(d) * 1.31, box(0.9, 1.9, 0.06), T.yellow, 0.95); put(s + 3, d * 0.75, box(0.5, 1.0, 0.4), T.yellow, 0.5); }
  // station precincts: drains beside the line and a boundary wall with barbed wire on the far side
  for (const st of stations) {
    const a = Math.max(s0, st.s0 - 160), c = Math.min(s1, st.s1 + 160); if (a >= c) continue;
    const rr = srec(st), dR = rr ? 0 : 4.9; // with network tracks the right side is platforms and lines out to the boundary wall
    for (let s = a; s < c; s += 4) { put(s + 2, -4.9, box(4, 0.12, 0.6), T.drain, 0.02); if (dR) put(s + 2, dR, box(4, 0.12, 0.6), T.drain, 0.02); }
    for (let s = a; s < c; s += 3) { const WD = rr ? (st.rightMax || 20) + 6 : 26; put(s + 1.5, WD, box(3, 2.0, 0.24), T.wall, 1.0); if (Math.round(s) % 6 === 0) put(s, WD, box(0.36, 2.3, 0.36), T.wall, 1.15); put(s + 1.5, WD, box(3, 0.02, 0.02), T.wire, 2.35); put(s + 1.5, WD, box(3, 0.02, 0.02), T.wire, 2.55); }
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
let lining;
export function canalChunk(path,ground,s0,s1,canal) {
  const {a,b,d,gaps}=canal;
  const g=new THREE.Group(),batch=new Batch();
  lining ||= new THREE.MeshStandardMaterial({color:0x989481,roughness:.93,side:THREE.DoubleSide});
  const spans=[];
  let start=a;
  for(const [left,right] of gaps){
    if (right<=start || left>=b) continue;
    if (left>start) spans.push([start,left]);
    start=Math.max(start,right);
  }
  if(start<b) spans.push([start,b]);
  function gate(s) {
    const p=path.world(s,d,-.96);
    batch.add(box(.55,1.75,7.8),lining,p.x,p.y,p.z,0,-p.h,0);
    for (const e of [-2.65,2.65]) {
      const v=path.world(s,d+e,-.12);
      batch.add(box(.21,1.6,.21),fm().steel,v.x,v.y,v.z,0,-p.h,0);
    }
    batch.add(box(.22,.17,5.7),fm().girder,p.x,p.y+1.64,p.z,0,-p.h,0);
  }
  for(const [left,right] of spans) {
    const lo=Math.max(left,s0),hi=Math.min(right,s1);
    if(hi<=lo || right-left<10) continue;
    if(lo===left) gate(lo);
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
    g.add(waterStrip(lo,hi,4,1,(s,t)=>path.world(s,d+(2*t-1)*2.99,-.96),fm().river));
    for(const side of [-1,1]) {
      const profile=[[2.35,-1.82],[3.17,-.37],[3.65,-.37],[4.7,-1.12]];
      g.add(waterStrip(lo,hi,4,3,(s,t)=>{
        const [w,h]=profile[Math.round(t*3)];
        return path.world(s,d+side*w,h);
      },lining));
    }
  }
  if(!batch.empty) batch.build(g);
  return g;
}
