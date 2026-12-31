// Railway tunnels: a bore with floor, drains, cable ducts, refuges and lamps, portals with wing walls, and the light inside. The hill itself is terrain (Ground.height); terrainChunkGen leaves the portal opening free.
import { THREE, V3, PI, Batch, box, canvasTex, FONT, lerp, clamp, smooth, hash2, noise2 } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { photo, weather } from './photo.js';
import { relief } from './surface.js';

const LAMP = { value: new THREE.Color(1.0, 0.82, 0.58) }; // colour of the lamps inside
export const LAMP_GAP = 36, CREST = 10.2, ROOF = CREST - 1.4; // CREST: height of the hill over the rails right behind a portal, ROOF: the least that lies over the bore under a road
// cross-section: c = centre line, R = half width, cy = springing, rise = height of the arch, lo / hi = edges of the cutting floor
const ONE = { c: 0, R: 3.6, cy: 3.5, rise: 3.7, lo: -6, hi: 6, top: [-10, 10] }, TWO = { c: 2.65, R: 6.3, cy: 3.2, rise: 4.9, lo: -6, hi: 10, top: [-10, 15] };
export const section = (dbl) => (dbl ? TWO : ONE);
// steepness of the cutting's sides: near vertical retained rock at the portal, laid back further out
export const cutSlope = (out) => lerp(2.75, 1.05, smooth(20, 75, out));

// Light inside: [darkness 0..1, lamp glow 0..1] at line position s, or null where these tunnels do not reach s0..s1.
export function tunnelLight(tunnels, s0, s1) {
  const near = (tunnels || []).filter((t) => t.s1 > s0 && t.s0 < s1); if (!near.length) return null;
  return (s) => {
    for (const t of near) if (s > t.s0 && s < t.s1) {
      const inn = Math.min(s - t.s0, t.s1 - s), k = ((s - t.s0) / LAMP_GAP + 1) % 1 - 0.5, dl = k * LAMP_GAP;
      return [0.985 * (1 - Math.exp(-inn / 13)), (0.38 + 0.16 * Math.exp(-dl * dl / 100)) * smooth(6, 14, inn)]; // even light with a soft pool at each lamp: dark gaps between them made the whole picture swell and fade once a second at speed
    }
    return [0, 0];
  };
}
// Materials that can lie in a tunnel: sun and sky fade with vTun.x and the lamps shine with vTun.y. Geometry without
// the aTun attribute reads zeros, that is open air. Sleepers carry both in their instance colour instead.
export function tunnelLit(mat, { instanced = false } = {}) {
  const prev = mat.onBeforeCompile, had = prev !== THREE.Material.prototype.onBeforeCompile, ck = mat.customProgramCacheKey.bind(mat), base = had ? ck() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (had) prev.call(mat, sh, r); sh.uniforms.uLamp = LAMP;
    sh.vertexShader = (instanced ? '' : 'attribute vec2 aTun;\n') + 'varying vec2 vTun;\n' + sh.vertexShader.replace('#include <color_vertex>', instanced ? `#include <color_vertex>
  vTun = vec2(0.0);
  #ifdef USE_INSTANCING_COLOR
    vTun = vec2(instanceColor.r - instanceColor.b, instanceColor.r - instanceColor.g); vColor.rgb = color.rgb * instanceColor.r;
  #endif` : '#include <color_vertex>\n  vTun = aTun;');
    const C = THREE.ShaderChunk;
    sh.fragmentShader = 'varying vec2 vTun; uniform vec3 uLamp;\n' + sh.fragmentShader
      .replace('#include <lights_fragment_begin>', C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= 1.0 - vTun.x;'))
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #if defined( RE_IndirectDiffuse )
    irradiance *= 1.0 - vTun.x; iblIrradiance *= 1.0 - vTun.x; irradiance += uLamp * vTun.y * 1.5 + vec3(0.17, 0.165, 0.155) * vTun.x; // the eye gets used to the dark
  #endif
  #if defined( RE_IndirectSpecular )
    radiance *= 1.0 - vTun.x;
  #endif`)
      .replace('#include <fog_fragment>', C.fog_fragment.replace('fogColor, fogFactor', 'fogColor * (1.0 - vTun.x), fogFactor'));
  };
  mat.customProgramCacheKey = () => 'tun' + (instanced ? 'I' : '') + base; return mat;
}

/* ---- Three kinds of Indian tunnel, after photographs on Wikimedia Commons (Sona, 31 Dec 2026) ----
   natm    the new lines of Kashmir and Assam: a smooth concrete horseshoe, wider than the train because a walkway runs beside the track; the
           lining comes out of the hill as a ring whose white face carries the name (Pir Panjal tunnel); red fire main, cables on trays, white lamps
   konkan  the Konkan Railway: a grey, streaked concrete wall with a yellow frame round the mouth, on it number, length, kilometres and the
           name in Hindi (Byndoor tunnel); lined in concrete that has gone dark and wet
   stone   the ghats and the old hill lines: masonry portals, inside masonry and bare rock by turns (Bhor Ghat, Dudhsagar, Kalka - Shimla) */
const NATM = { c: -0.8, R: 4.25, cy: 3.2, rise: 4.25, lo: -6, hi: 6, top: [-10, 10], foot: 0.6 };
export const boreOf = (dbl, kind) => (dbl ? TWO : kind === 'natm' ? NATM : ONE);
export const roomOf = (dbl) => (dbl ? [TWO.c - TWO.R, TWO.c + TWO.R] : [NATM.c - NATM.R, ONE.R]); // the widest bore from side to side: no land in there
const OUT = { natm: 2.4, konkan: 1.2, stone: 1.2 }; // how far the lining comes out of the hill
export const TUNNEL_OUT = 2.4;

// Names that are known. The tunnels from Katra to Dugga are T-30 to T-42 of the Udhampur - Srinagar - Baramulla line: their published lengths
// (3209, 5098, 3007, 5941 and 3493 m for T-33 to T-37) agree with the map.
const USBRL = { 33: 3209, 34: 5098, 35: 3007, 36: 5941, 37: 3493 }, HIGH = [34, 36, 38, 42, 44, 47, 49, 50];
const KONKAN = { 'r_konkan:2': ['TIKE', '\u091f\u093f\u0915\u0947'], 'r_konkan:12': ['BERDEWADI', '\u092c\u0947\u0930\u094d\u0921\u0947\u0935\u093e\u0921\u0940'] }; // Tike 4,077 m, Berdewadi 4,000 m
const SURANG = '\u0938\u0941\u0930\u0902\u0917', TI = '\u091f\u0940-', TUNNEL_HI = '\u091f\u0928\u0932', PIR = '\u092a\u0940\u0930\u092a\u0902\u091c\u093e\u0932';
export function tunnelLook(route, t, k, stations, region) {
  const mid = (t.s0 + t.s1) / 2; let st = null, e = 1e9; for (const q of stations) if (Math.abs(q.s - mid) < e) { e = Math.abs(q.s - mid); st = q; } const before = [...stations].reverse().find((q) => q.s < mid), after = stations.find((q) => q.s > mid), hop = [before, after].map((q) => q && (q.code || q.id)), own = route.tunnels.filter((q) => q.s0 > (before ? before.s : -1e9) && q.s0 < (after ? after.s : 1e9));
  const kind = /Jammu|Kashmir/.test(st?.state || '') || region === 'assam' ? 'natm' : region === 'konkan' || region === 'kerala' ? 'konkan' : 'stone', o = { region, kind, no: k + 1, long: Math.round(t.s1 - t.s0), plain: region === 'himalaya' || region === 'foothill' };
  if (kind === 'natm') { let n = null; if (route.id === 'r_kashmir') n = 30 + k; else if (hop.includes('SVDK') && hop.includes('BAHL') || hop.includes('REAI')) { /* counted from Katra northwards */ const low = hop.includes('SVDK') && hop.includes('REAI'), i = own.indexOf(t), u = hop[0] === 'SVDK' || hop[0] === 'REAI' && !low ? i : own.length - 1 - i; n = low ? (u < 4 ? 30 + u : null) : HIGH[u]; } else if (hop.includes('BAHL') && own.every((q) => q.s1 - q.s0 <= t.s1 - t.s0)) { /* there is one Pir Panjal tunnel: the longest one north of Banihal */ o.en = 'PIRPANJAL TUNNEL'; o.hi = PIR + ' ' + TUNNEL_HI; } if (n) { o.long = USBRL[n] || o.long; o.en = 'TUNNEL T-' + n; o.hi = SURANG + ' ' + TI + n; } o.en ||= 'TUNNEL No. ' + o.no; o.hi ||= SURANG + ' ' + o.no; }
  if (kind === 'konkan') { const nm = KONKAN[route.id + ':' + k]; o.hi = nm ? nm[1] : (st?.hi || '').split(' ')[0]; if (route.id === 'r_konkan') { const km = (s) => { const v = 203500 + s - 1607; return Math.floor(v / 1000) + '-' + String(Math.round(v % 1000)).padStart(3, '0'); }; o.km = [km(t.s0), km(t.s1)]; o.long = nm ? { TIKE: 4077, BERDEWADI: 4000 }[nm[0]] : o.long; } }
  return o;
}
// lamps are white in the new tunnels, yellow in the old ones
export function setLamps(route, stations, regionAt) { const T = route.tunnels || [], n = T.filter((t, k) => tunnelLook(route, t, k, stations, regionAt(t.s0)).kind === 'natm').length; LAMP.value.set(...(n * 2 > T.length ? [0.86, 0.95, 1.0] : [1.0, 0.82, 0.58])); }

const TINT = { konkan: 0x8f5f4c, kerala: 0x8f5f4c, ghats: 0x5d5a55, himalaya: 0x7d786e, foothill: 0x7d786e, assam: 0x6f6b60, rajasthan: 0x96744f, deccan: 0x7c6a58 };
const TM = {}, UV = 1 / 2.1, UVC = 1 / 2.71; // one sheet of masonry = 2.1 m, of concrete = 2.71 m
function mats(region, kind) {
  if (!TM.floor) {
    const V = { vertexColors: true, roughness: 0.96 };
    TM.floor = tunnelLit(new THREE.MeshStandardMaterial({ ...V, map: photo('grain') })); TM.floor.color.setRGB(1.5, 1.5, 1.5);
    TM.slab = tunnelLit(new THREE.MeshStandardMaterial({ ...V, map: photo('conc'), normalMap: photo('conc-n', { srgb: false }) })); TM.slab.color.setRGB(3.3, 3.25, 3.1);
    TM.fit = tunnelLit(new THREE.MeshStandardMaterial({ ...V, roughness: 0.75 }));
    TM.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.7, 1.9), fog: false }); TM.lampN = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.8, 3.0), fog: false }); TM.exit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 1.15, 0.42), fog: false });
    TM.dark = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false, fog: false });
    TM.end = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide });
    TM.paint = weather(new THREE.MeshStandardMaterial({ ...V, map: photo('conc'), roughness: 0.8 }), { k: 0.7, bump: 0 }); TM.paint.color.setRGB(4.67, 4.67, 4.67);
    TM.soot = new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, alphaMap: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w / 2, h, 4, w / 2, h, w * 0.5); r.addColorStop(0, '#e0e0e0'); r.addColorStop(0.45, '#8a8a8a'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.03})`; g.fillRect((i * 37) % w, 0, 2 + (i % 3) * 2, h); }
    }) });
  }
  const key = kind + (TINT[region] ? region : 'other'); if (TM[key]) return TM[key];
  const col = new THREE.Color(TINT[region] || 0x857a6a), o = { map: photo('masonry'), normalMap: photo('masonry-n', { srgb: false }), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.95, vertexColors: true }, c = { map: photo('conc'), normalMap: photo('conc-n', { srgb: false }), roughness: 0.9, vertexColors: true };
  const stone = weather(new THREE.MeshStandardMaterial(o), { k: 0.7, bump: 0 }); stone.color.copy(col).multiplyScalar(4.2); relief(stone, 'masonry', { depth: 0.022, steps: 8, near: 10, far: 26, wet: 0.4 });
  if (kind !== 'stone') { const f = kind === 'natm' ? 0x96938b : 0x858074, lining = tunnelLit(new THREE.MeshStandardMaterial(c)), wall = weather(new THREE.MeshStandardMaterial(c), { k: kind === 'natm' ? 0.75 : 1, scale: 0.3, bump: 0 }); lining.color.set(f).multiplyScalar(4.67); lining.shadowSide = THREE.DoubleSide; wall.color.set(kind === 'natm' ? 0xa7a398 : 0x9a9587).multiplyScalar(4.67); return (TM[key] = { lining, wall, wing: kind === 'natm' ? wall : stone, stone, uv: UVC, uvWing: kind === 'natm' ? UVC : UV }); }
  // the lining was limewashed once and has little of the stone's own colour left
  const lining = tunnelLit(new THREE.MeshStandardMaterial(o)), rock = tunnelLit(new THREE.MeshStandardMaterial({ map: photo('rock'), normalMap: photo('masonry-n', { srgb: false }), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.8, vertexColors: true }));
  lining.color.copy(col).lerp(new THREE.Color(0x8a8478), 0.72).multiplyScalar(4.6); lining.shadowSide = rock.shadowSide = THREE.DoubleSide; relief(lining, 'masonry', { depth: 0.022, steps: 8, near: 10, far: 26, wet: 0.4 }); rock.color.copy(col).lerp(new THREE.Color(0x6a665e), 0.4).multiplyScalar(3.4);
  return (TM[key] = { lining, wall: stone, wing: stone, stone, rock, uv: UV, uvWing: UV });
}
// Loft: prof(s) gives [[d, y, shade, hard?], ...]; texture runs along the line (u) and round the section (v). rows: own places along the line
function loft(path, s0, s1, step, prof, { light = null, flip = false, tint = null, rows: at = null, uv: K = UV } = {}) {
  const pos = [], uv = [], col = [], tun = [], idx = [], rows = at ? at.length : Math.max(2, Math.ceil((s1 - s0) / step) + 1), v = new V3(); let n = 0;
  for (let r = 0; r < rows; r++) {
    const s = at ? at[r] : lerp(s0, s1, r / (rows - 1)), P = prof(s), L = light ? light(s) : [0, 0]; n = P.length; let arc = 0;
    for (let i = 0; i < n; i++) {
      const [d, y, k = 1] = P[i]; if (i) arc += Math.hypot(d - P[i - 1][0], y - P[i - 1][1]);
      path.world(s, d, y, v); pos.push(v.x, v.y, v.z); uv.push(s * K, arc * K); const t = tint ? tint(s, d, y, k) : [k, k, k]; col.push(...t); tun.push(L[0], L[1]);
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, b = a + 1, c = a + n, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (light) g.setAttribute('aTun', new THREE.Float32BufferAttribute(tun, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const hard = (pts) => pts.flatMap((p, i) => (i && i < pts.length - 1 ? [p, p] : [p])); // doubled points keep corners sharp
export const crownY = (dbl, d = 0, kind = '') => { const S = boreOf(dbl, kind); return S.cy + S.rise * Math.sqrt(Math.max(0, 1 - ((d - S.c) / S.R) ** 2)); };
// the outline of the bore from the left foot over the crown to the right one; grow: that much wider
function outline(S, n = 16, grow = 0, low = -0.75) {
  const a = [], f = S.foot || 0, side = (e) => [low, 0.4, S.cy * 0.55].map((y) => [S.c + e * (S.R + grow - f * ((S.cy - y) / (S.cy - low)) ** 1.7), y]);
  a.push(...side(-1)); for (let i = 0; i <= n; i++) { const t = PI - i / n * PI; a.push([S.c + Math.cos(t) * (S.R + grow), S.cy + Math.sin(t) * (S.rise + grow)]); } a.push(...side(1).reverse()); return a;
}
// where an old tunnel is left as bare rock: stretches between lined ones, never near a mouth
function bareRock(t) { const out = []; if (t.s1 - t.s0 < 110) return out; for (let s = t.s0 + 30, k = 0; ; k++) { const h = hash2(t.s0 | 0, k), e = Math.min(s + 26 + h * 60, t.s1 - 30); if (e - s < 14) break; out.push([s, e]); s = e + 13 + (h * 7 % 1) * 26; } return out; }

// One chunk's share of a tunnel (s0..s1), portals included when they fall inside it.
export function* buildTunnelGen(path, t, idx, s0, s1, { region = '', kind = 'stone', double = false, electrified = true, step = 3, bridges = [], ...look } = {}) {
  const g = new THREE.Group(), S = boreOf(double, kind), M = mats(region, kind), out = OUT[kind], a = Math.max(s0, t.s0 - out), b = Math.min(s1, t.s1 + out), light = tunnelLight([t], t.s0 - 9, t.s1 + 9); look = { region, kind, no: idx + 1, long: Math.round(t.s1 - t.s0), ...look };
  const add = (geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; g.add(m); return m; };
  if (b - a > 0.01) {
    const L = S.c - S.R, R = S.c + S.R, F = S.foot || 0, form = outline(S), soot = kind === 'natm' ? 0.72 : kind === 'konkan' ? 0.5 : 0.42;
    // walls and arch: sooty towards the crown, damp and green at the foot
    const ring = form.map(([d, y], i) => [d, y, y < -0.5 ? 0.55 : y < 0.6 ? 0.85 : lerp(1, soot, smooth(0.1, 0.95, (y - S.cy) / S.rise))]);
    const wet = (s) => smooth(0.45, 0.8, 0.5 + 0.5 * Math.sin(s * 0.13 + idx) * Math.sin(s * 0.047 + 2)), damp = (s, d, y, k) => { const w = wet(s) * (kind === 'natm' ? 0.22 : 0.34), base = 1 - smooth(-0.4, 1.3, y); k *= 1 - w; return [k * (1 - base * 0.18), k, k * (1 - base * 0.25)]; };
    const bare = kind === 'stone' ? bareRock(t) : [], lined = []; { let x = a; for (const [p, q] of bare) if (q > a && p < b) { if (p > x) lined.push([x, p]); x = q; } if (x < b) lined.push([x, b]); }
    for (const [p, q] of lined) { const m = add(loft(path, p, q, step, () => ring, { light, tint: damp, flip: true, uv: M.uv }), M.lining, true); m.userData.tunnel = true; yield; }
    // bare rock as the drill and the powder left it, always wider than the lined bore
    for (const [p, q] of bare) if (q > a && p < b) { const lo = Math.max(p, a), hi = Math.min(q, b), rows = []; if (lo === p) rows.push(p - 0.35, p + 0.02); for (let s = Math.ceil((lo + 0.05) / 1.1) * 1.1; s < hi - 0.05; s += 1.1) rows.push(s); if (hi === q) rows.push(q - 0.02, q + 0.35); else rows.push(hi); if (lo !== p) rows.unshift(lo); const fine = outline(S, 26);
      const bulge = (s, i) => 0.42 + 0.5 * noise2(s * 0.16 + idx * 9, i * 0.33) + 0.28 * noise2(s * 0.6, i * 0.9 + idx), m = add(loft(path, 0, 0, 1, (s) => { const e = s < p || s > q; return fine.map(([d, y], i) => { const k = e ? -0.03 : Math.max(0.06, bulge(s, i)), nx = (d - S.c) / S.R, ny = Math.max(0, (y - S.cy) / S.rise), l = Math.hypot(nx, ny) || 1; return [d + nx / l * k, y + ny / l * k, (e ? 0.6 : 0.62 + 0.5 * Math.min(1, k)) * lerp(1, 0.6, smooth(0.2, 1, ny))]; }); }, { light, flip: true, rows, tint: (s, d, y, k) => { const w = 1 - 0.5 * wet(s * 1.7 + d), r = 1 + 0.12 * noise2(s * 0.09, y * 0.3 + d); return [k * w * r, k * w, k * w * (2 - r) * 0.97]; } }), M.rock, true); m.userData.tunnel = true; yield; }
    // the floor: in a new tunnel a walkway on the left and a covered cable duct on the right, else a duct along one wall and an open drain along the other
    const w = kind === 'stone' && bare.length ? 1.3 : 0, WK = -1.95, natm = kind === 'natm' && !double, fp = hard(natm ? [[L + F - 0.1, -0.02, 0.6], [WK, -0.02, 0.66], [WK, -0.62, 0.3], [R - F - 0.75, -0.62, 0.34], [R - F - 0.75, -0.24, 0.5], [R + 0.1, -0.24, 0.56]] : [[L - w, -0.12, 0.42], [L + 0.52, -0.12, 0.45], [L + 0.52, -0.6, 0.25], [R - 0.78, -0.6, 0.32], [R - 0.78, -0.9, 0.2], [R - 0.36, -0.9, 0.16], [R - 0.36, -0.6, 0.36], [R + w, -0.6, 0.36]]);
    add(loft(path, a, b, step * 2, () => fp, { light, uv: natm ? UVC : UV }), natm ? TM.slab : TM.floor); yield;
    // fittings: cables on brackets, refuges, lamps, doors, distance marks
    const parts = [], lamps = [], exits = [], inBare = (s) => bare.some(([p, q]) => s > p - 0.5 && s < q + 0.5), put = (geo, s, d, y, c, list = parts) => {
      const p = path.at(s, {}), k = new THREE.Color(c), q = geo.index ? geo.toNonIndexed() : geo; for (const n of Object.keys(q.attributes)) if (!['position', 'normal'].includes(n)) q.deleteAttribute(n);
      q.rotateY(-p.h); q.translate(p.x - Math.sin(p.h) * d, p.y + y, p.z + Math.cos(p.h) * d); const n = q.attributes.position.count, li = light(s);
      q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [k.r, k.g, k.b][i % 3]), 3)); q.setAttribute('aTun', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => li[i % 2]), 2)); list.push(q);
    }, tube = (d0, y, r, c, sag0 = 0, e = 1) => { const C = new THREE.Color(c), q = loft(path, a, b, step * 2, (s) => { const sag = sag0 * Math.abs(Math.sin(s * PI / 6)); return [[d0, y - r - sag], [d0 + e * r * 1.6, y - r * 0.5 - sag], [d0 + e * r * 1.6, y + r * 0.5 - sag], [d0, y + r - sag]]; }, { light, flip: e > 0, tint: () => [C.r, C.g, C.b] }).toNonIndexed(); q.deleteAttribute('uv'); parts.push(q); };
    for (const s of [t.s0 - out + 0.04, t.s1 + out - 0.04]) if (s >= a && s <= b) for (const [l, r, y] of natm ? [[L + F - 0.1, WK, -0.02], [R - F - 0.75, R, -0.24]] : [[L, L + 0.52, -0.12], [L + 0.52, R - 0.78, -0.6], [R - 0.36, R, -0.6]]) put(new THREE.BoxGeometry(0.08, 0.9, r - l), s, (l + r) / 2, y - 0.45, natm ? 0x77746b : 0x5c584f); // the walkway and the floor end at the mouth
    const wallAt = (y, e) => { const f = S.foot ? F * Math.max(0, (S.cy - y) / (S.cy + 0.75)) ** 1.7 : 0; return S.c + e * (y > S.cy ? S.R * Math.sqrt(1 - ((y - S.cy) / S.rise) ** 2) : S.R - f); }, every = (gap, off, fn) => { for (let k = Math.max(0, Math.ceil((a - t.s0 - off) / gap)); ; k++) { const s = t.s0 + off + k * gap; if (s >= b || s > t.s1 - 8) break; if (s >= a) fn(s, k); } };
    if (kind === 'natm') {
      tube(wallAt(2.75, -1) + 0.1, 2.75, 0.11, 0x8c1d14); for (const [y, r] of [[2.2, 0.03], [2.28, 0.04], [2.62, 0.035], [2.7, 0.03]]) tube(wallAt(y, 1) - 0.12, y, r, 0x070708, 0, -1); // fire main, cables on their trays
      for (let s = Math.ceil(a / 3) * 3; s < b; s += 3) { for (const y of [2.12, 2.54]) put(new THREE.BoxGeometry(0.05, 0.05, 0.34), s, wallAt(y, 1) - 0.14, y, 0x8d9294); if (s % 6 === 0) put(new THREE.BoxGeometry(0.06, 0.3, 0.16), s, wallAt(2.75, -1) + 0.08, 2.75, 0x7e8486); }
      every(12, 6, (s) => { const q = loft(path, s - 0.035, s + 0.035, 1, () => outline(S, 16, -0.014).map(([d, y]) => [d, y, 0.09]), { light, flip: true }).toNonIndexed(); q.deleteAttribute('uv'); parts.push(q); }); // joints between two casts of concrete
      every(48, 24, (s, k) => { put(new THREE.BoxGeometry(0.7, 0.95, 0.24), s, wallAt(1.3, -1) + 0.1, 1.35, 0xa3211a); put(new THREE.BoxGeometry(0.1, 0.8, 0.1), s + 0.5, wallAt(2.2, -1) + 0.1, 2.3, 0x8c1d14); put(new THREE.BoxGeometry(0.75, 0.3, 0.06), s + 3, wallAt(2.1, -1) + 0.05, 2.12, 0xffffff, exits); if (k % 2 === 0) { put(new THREE.BoxGeometry(0.5, 0.34, 0.03), s + 7, wallAt(1.9, 1) - 0.05, 1.7, 0xe7e6de); } });
      if (t.s1 - t.s0 > 1000) every(375, 190, (s) => { const w = wallAt(1.2, -1); put(new THREE.BoxGeometry(3.1, 3.0, 0.5), s, w + 0.02, 1.45, 0x8e8b82); put(new THREE.BoxGeometry(2.3, 2.45, 0.06), s, w + 0.29, 1.2, 0x3f5a55); put(new THREE.BoxGeometry(0.04, 2.4, 0.08), s, w + 0.3, 1.2, 0x1c2624); put(new THREE.BoxGeometry(1.5, 0.42, 0.1), s, w + 0.34, 2.68, 0xffffff, exits); }); // door to the cross passage and the escape tunnel
    } else {
      for (const [y, r] of [[1.55, 0.035], [1.72, 0.028], [1.88, 0.045]]) tube(L + 0.1, y, r, 0x070707, 0.05);
      for (let s = Math.ceil(a / 6) * 6; s < b; s += 6) put(new THREE.BoxGeometry(0.05, 0.5, inBare(s) ? 1.1 : 0.14), s, L + (inBare(s) ? -0.42 : 0.06), 1.7, 0x4a4540);
      every(50, 26, (s, k) => { if (s > t.s1 - 14 || inBare(s)) return; const sd = k & 1 ? -1 : 1, w = sd > 0 ? R - 0.02 : L + 0.02; // man refuges, whitewashed, alternating sides
        put(new THREE.BoxGeometry(1.35, 2.1, 0.06), s, w, 0.95, 0x0a0908); for (const x of [-0.78, 0.78]) put(new THREE.BoxGeometry(0.2, 2.3, 0.12), s + x, w, 1.0, 0xb9b5a8); put(new THREE.BoxGeometry(1.76, 0.24, 0.12), s, w, 2.13, 0xb9b5a8); });
    }
    every(LAMP_GAP, LAMP_GAP / 2, (s) => { const y = S.cy + S.rise * 0.35, d = wallAt(y, 1) - 0.12; put(new THREE.BoxGeometry(1.3, 0.1, 0.16), s, d, y + 0.07, 0x6b6f70); if (inBare(s)) put(new THREE.BoxGeometry(0.06, 0.06, 1.2), s, d + 0.5, y + 0.12, 0x4a4540); put(new THREE.BoxGeometry(1.2, 0.07, 0.09), s, d - 0.03, y - 0.01, 0xffffff, lamps); }); // lamps on the wall above the cables
    if (electrified) for (let k = Math.ceil(a / 45); k * 45 < b; k++) for (const d of double ? [0, 5.3] : [0]) { // the overhead line hangs from the crown
      if (k * 45 < t.s0 - 2 || k * 45 > t.s1 + 2) continue; const s = clamp(k * 45, t.s0 + 0.5, t.s1 - 0.5); /* the masts outside end 2 m before the mouth */ const top = crownY(double, d, kind) + (inBare(s) ? 0.7 : 0), st = k & 1 ? 0.2 : -0.2;
      put(new THREE.BoxGeometry(0.34, 0.08, 0.9), s, d, top - 0.06, 0x595d5f); put(new THREE.CylinderGeometry(0.07, 0.07, top - 6.36, 8), s, d + st * 0.5, (top + 6.32) / 2, 0x6b2f22); put(new THREE.BoxGeometry(0.05, 0.05, 1.1), s, d, 6.3, 0x6e7274); put(new THREE.CylinderGeometry(0.02, 0.02, 0.74, 6), s, d + st, 5.94, 0x6e7274);
    }
    if (parts.length) add(mergeGeometries(parts), TM.fit); if (lamps.length) g.add(new THREE.Mesh(mergeGeometries(lamps), kind === 'natm' ? TM.lampN : TM.lamp)); if (exits.length) g.add(new THREE.Mesh(mergeGeometries(exits), TM.exit));
    // black ends, shown while the next piece of the tunnel is not built (World.update)
    for (const [s, e, on] of [[s0, -1, t.s0 < s0 - 0.5], [s1, 1, t.s1 > s1 + 0.5]]) if (on) { const P = outline(S, 12, bare.length ? 1.3 : 0.05, -1).map(([d, y]) => { const w = path.world(s, d, y); return [w.x, w.y, w.z]; }), q = new THREE.BufferGeometry(), ix = []; for (let i = 2; i < P.length; i++) ix.push(0, i - 1, i); q.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); q.setIndex(ix); const m = new THREE.Mesh(q, TM.end); m.name = 'dark end'; g.add(m); (g.userData.caps ||= []).push([m, e]); }
    yield;
  }
  for (const [s, dir] of [[t.s0, -1], [t.s1, 1]]) if (s >= s0 && s < s1) {
    const room = bankAt(bridges, s, dir); g.add(portal(path, s, dir, S, M, look, double, room)); yield; const len = wingOf(room); if (len) add(wings(path, s, dir, S, M, len), M.wing, true); if (kind === 'konkan' && room > 22) add(drain(path, s, dir, S), TM.fit); yield; }
  return g;
}
export function buildTunnel(path, t, idx, o) { const it = buildTunnelGen(path, t, idx, t.s0 - 1, t.s1 + 1, o); let r; while (!(r = it.next()).done); return r.value; }

// How far the bank reaches in front of a mouth: up to the next bridge. A bridge that begins right at the mouth leaves no ground for walls.
export const bankAt = (bridges, s, dir) => { let e = 1e3; for (const b of bridges || []) { const g = dir > 0 ? b.s - b.len / 2 - s : s - b.s - b.len / 2; if (g > -b.len) e = Math.min(e, Math.max(0, g)); } return e; };
export const wingOf = (room) => { const l = Math.min(22, room - 4); return l > 3 ? l : 0; }, FOOT = -6.5; // how long the side walls are: the bank begins to fall 2 m before a bridge; how deep the wall under the portal goes where there is no bank
// Retaining walls along the cutting, highest at the portal; their backs meet the cut slope of the terrain.
function wings(path, s, dir, S, M, len = 22) {
  const parts = [], low = len < 22 ? FOOT + 1.5 : -0.9 /* near a bridge the ground falls: the foot goes down with it */, H = (o) => lerp(8.4, 1.1, clamp(o / len, 0, 1));
  for (const sd of [-1, 1]) {
    const e = sd < 0 ? S.lo : S.hi, prof = (q) => { const o = Math.abs(q - s), h = H(o), k = cutSlope(o), f = e + sd * 0.05; const P = [[f, low, 0.5], [f + sd * 0.08, 0.6, 0.8], [f + sd * 0.3, h, 1], [f + sd * 0.1, h, 1.25], [f + sd * 0.1, h + 0.32, 1.3], [e + sd * ((h + 1.0) / k + 0.9), h + 0.32, 0.85], [e + sd * ((h + 1.0) / k + 1.3), h - 1, 0.6]]; return [P[0], P[1], P[2], P[2], P[3], P[3], P[4], P[4], P[5], P[5], P[6]]; };
    const lo = Math.min(s + dir * 0.4, s + dir * len), hi = Math.max(s + dir * 0.4, s + dir * len), end = s + dir * len, rows = []; if (len < 22) { const n = Math.ceil((hi - lo) / 2); for (let i = 0; i <= n; i++) rows.push(lerp(lo, hi, i / n)); dir > 0 ? rows.push(hi + 0.02) : rows.unshift(lo - 0.02); } // its end is closed
    parts.push(loft(path, lo, hi, 2, (q) => { const P = prof(q); return (q - end) * dir > 0.01 ? P.map(() => [e + sd * 1.4, low, 0.6]) : P; }, { rows: rows.length ? rows : null, flip: sd < 0, uv: M.uvWing, tint: (q, d, y, k) => { const m = 1 - smooth(-0.4, 1.4, y); return [k * (1 - m * 0.25), k, k * (1 - m * 0.35)]; } }));
  }
  return mergeGeometries(parts);
}
// an open drain beside the track, with the dark water that runs out of the hill
function drain(path, s, dir, S) { const e = S.hi - 1.7, lo = Math.min(s, s + dir * 21), hi = Math.max(s, s + dir * 21); const g = loft(path, lo, hi, 3, () => hard([[e, -0.7, 0.2], [e, -0.36, 0.3], [e + 0.16, -0.36, 0.34], [e + 0.16, -0.58, 0.03], [e + 0.9, -0.58, 0.03], [e + 0.9, -0.36, 0.3], [e + 1.06, -0.36, 0.34], [e + 1.06, -0.7, 0.2]]), { light: () => [0, 0] }); g.deleteAttribute('uv'); return g; }

/* ---- lettering ---- */
const own = (w, h, draw, o = {}) => { const m = new THREE.MeshStandardMaterial({ map: canvasTex(w, h, draw), roughness: 0.75, ...o }); m.userData.own = true; return m; };
const dirt = (g, w, h, n, c) => { for (let i = 0; i < n; i++) { const x = (i * 97.3) % w, k = 0.03 + (i % 7) * 0.012; g.fillStyle = `rgba(${c},${k})`; g.fillRect(x, 0, 2 + (i % 5) * 3, h * (0.3 + (i * 31 % 70) / 100)); } };
// the white face of the ring: English climbs up on the left, Hindi comes down on the right
const ringFace = (look) => own(1536, 64, (g, w, h) => { g.fillStyle = '#c9c7bd'; g.fillRect(0, 0, w, h); dirt(g, w, h, 90, '70,66,56'); g.strokeStyle = '#8d8a80'; g.lineWidth = 3; g.strokeRect(-4, 1.5, w + 8, h - 3); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#17181a'; g.font = `800 50px ${FONT.bar}`; if ('letterSpacing' in g) g.letterSpacing = '7px'; g.fillText(look.en || '', w * 0.29, h * 0.55); if ('letterSpacing' in g) g.letterSpacing = '0px'; g.font = `700 42px ${FONT.dev}`; g.fillText(look.hi || '', w * 0.72, h * 0.52); });
// the yellow frame of a Konkan tunnel, W x H metres, its lower edge at y0
function yellowFace(look, S, W, H, y0) { const K = 512 / W; return own(512, Math.round(H * K), (g, w, h) => {
  const Y = (y) => h - (y - y0) * K, cx = w / 2, top = 1.62 * K; g.fillStyle = '#d3a01c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = (i * 211.7) % w, y = (i * 97.1) % (h * 0.7), l = 30 + (i * 53 % 150), q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, `rgba(60,42,14,${0.05 + (i % 5) * 0.025})`); q.addColorStop(1, 'rgba(60,42,14,0)'); g.fillStyle = q; g.fillRect(x, y, 3 + (i % 6) * 4, l); } g.strokeStyle = '#16120a'; g.fillStyle = '#16120a'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, top); g.textAlign = 'center'; g.textBaseline = 'middle';
  const line = (t, y, s) => { g.font = `800 ${s}px ${FONT.bar}`; while (g.measureText(t).width > w - 26 && s > 14) g.font = `800 ${--s}px ${FONT.bar}`; g.fillText(t, cx, y); }; line(`TUNNEL NO. ${look.no}   LENGTH-${look.long} M`, top * 0.3, 40); line(look.km ? `FROM KM ${look.km[0]} TO KM ${look.km[1]}` : 'KONKAN RAILWAY', top * 0.74, 38);
  const arc = (o) => { g.beginPath(); g.moveTo(cx - (S.R + o) * K, h); g.lineTo(cx - (S.R + o) * K, Y(S.cy)); g.ellipse(cx, Y(S.cy), (S.R + o) * K, (S.rise + o) * K, 0, PI, PI * 2); g.lineTo(cx + (S.R + o) * K, h); g.stroke(); }; g.lineWidth = 4; arc(0.05); arc(0.82);
  for (let i = 0; i <= 14; i++) { const a = PI * i / 14; g.beginPath(); g.moveTo(cx + Math.cos(a) * S.R * K, Y(S.cy + Math.sin(a) * S.rise)); g.lineTo(cx + Math.cos(a) * (S.R + 0.82) * K, Y(S.cy + Math.sin(a) * (S.rise + 0.82))); g.stroke(); } for (let y = S.cy - 1.05; y > y0; y -= 1.05) for (const e of [-1, 1]) { g.beginPath(); g.moveTo(cx + e * S.R * K, Y(y)); g.lineTo(cx + e * (S.R + 0.82) * K, Y(y)); g.stroke(); }
  const word = (t, a) => { g.save(); g.translate(cx + Math.sin(a) * (S.R + 0.42) * K, Y(S.cy + Math.cos(a) * (S.rise + 0.42))); g.rotate(a); g.fillStyle = '#d9a013'; const q = Math.min(g.measureText(t).width, 2.6 * K); g.fillRect(-q / 2 - 5, -0.35 * K, q + 10, 0.7 * K); g.fillStyle = '#16120a'; g.fillText(t, 0, 2, 2.6 * K); g.restore(); }; g.font = `700 ${0.6 * K}px ${FONT.dev}`; word(look.hi || '', -0.52); word(SURANG, 0.46);
  g.fillStyle = '#d9a013'; g.beginPath(); g.arc(cx, Y(S.cy + S.rise + 0.44), 0.42 * K, 0, 7); g.fill(); g.lineWidth = 3; g.stroke(); g.fillStyle = '#16120a'; g.font = `800 ${0.44 * K}px ${FONT.bar}`; g.fillText('KR', cx, Y(S.cy + S.rise + 0.44) + 1); }); }

function portal(path, s, dir, S, M, look, double, room = 1e3) {
  const p = path.at(s, {}), f = new THREE.Group(), { kind } = look; f.position.set(p.x, p.y, p.z); f.rotation.y = -p.h; const yaw = dir > 0 ? PI / 2 : -PI / 2;
  // built looking at the portal from outside: X to the right along the wall, Y up, Z out of the hill
  const face = new THREE.Group(); face.rotation.y = yaw; f.add(face); const m = dir > 0 ? -1 : 1; // m: +d is to the right (1) or left (-1) of the viewer
  const X = (d) => m * d, xa = Math.min(X(S.top[0] - 0.7), X(S.top[1] + 0.7)), xb = Math.max(X(S.top[0] - 0.7), X(S.top[1] + 0.7)), cx = X(S.c), top = CREST + 0.75, crown = S.cy + S.rise, rim = (grow, low = -0.95, n = 24) => { const q = outline(S, n, grow, low).map(([d, y]) => [X(d), y]); return q[0][0] < q.at(-1)[0] ? q : q.reverse(); };
  const hole = (grow = 0) => new THREE.Path(rim(grow, -0.94).map(([x, y]) => new THREE.Vector2(x, y))), planar = (q, K) => { const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * K, u.getY(i) * K); return q; };
  // a wall with the mouth cut out; its upper edge may rise to a low gable in the middle
  const slab = (x0, x1, y1, z0, depth, grow, gable = 0) => { const sh = new THREE.Shape(); sh.moveTo(x0, -0.95); sh.lineTo(x1, -0.95); sh.lineTo(x1, y1); if (gable) { sh.lineTo(cx + S.R + 1.6, y1); sh.lineTo(cx, y1 + gable); sh.lineTo(cx - S.R - 1.6, y1); } sh.lineTo(x0, y1); sh.closePath(); sh.holes.push(hole(grow)); const q = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); q.translate(0, 0, z0); return planar(q, M.uv); };
  const b = new Batch(), C = (k, g = k, l = k) => new THREE.Color(k, g, l), one = C(0.92), light = C(1.3), block = (w, h, d, K = M.uv) => { const q = box(w, h, d), n = q.attributes.normal, u = q.attributes.uv, P = q.attributes.position; for (let i = 0; i < u.count; i++) { const ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)); u.setXY(i, (nx > 0.5 ? P.getZ(i) : P.getX(i)) * K, (ny > 0.5 ? P.getZ(i) : P.getY(i)) * K + 0.03); } return q; };
  const sootAt = (z, w = 1.7) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(S.R * w, 3.6), TM.soot); q.position.set(cx, crown + 1.75, z); face.add(q); };
  // a band round the mouth between two outlines at depth z, texture along the arc
  const band = (g0, g1, z, mat) => { const A = rim(g0), B = rim(g1), pos = [], uv = [], idx = []; let l = 0; const len = A.reduce((k, q, i) => k + (i ? Math.hypot(q[0] - A[i - 1][0], q[1] - A[i - 1][1]) : 0), 0); A.forEach((q, i) => { if (i) l += Math.hypot(q[0] - A[i - 1][0], q[1] - A[i - 1][1]); pos.push(q[0], q[1], z, B[i][0], B[i][1], z); uv.push(l / len, 0, l / len, 1); if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals(); const o = new THREE.Mesh(q, mat); face.add(o); return o; };
  // the outer shell of the lining where it comes out of the wall
  const shell = (grow, z0, z1) => { const A = rim(grow), pos = [], uv = [], col = [], idx = []; let l = 0; A.forEach((q, i) => { if (i) l += Math.hypot(q[0] - A[i - 1][0], q[1] - A[i - 1][1]); for (const z of [z0, z1]) { pos.push(q[0], q[1], z); uv.push(l * UVC, z * UVC); const k = q[1] < 0.6 ? 0.7 : 0.95; col.push(k, k, k); } if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); } }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); q.setIndex(idx); q.computeVertexNormals(); face.add(new THREE.Mesh(q, M.wall)); };
  const yellow = C(...new THREE.Color('#d9a013').toArray().map((v) => v * 0.9));
  if (room < 3) { const low = -0.94, y = FOOT, e = S.R + 0.95; b.add(block(xb - xa, low - y, 0.65), M.wall, (xa + xb) / 2, (low + y) / 2, -0.025, 0, 0, 0, 1, 1, 1, C(0.8, 0.82, 0.78)); b.add(block(2 * e, low - y, OUT[kind] - 0.25), M.wall, cx, (low + y) / 2, 0.25 + (OUT[kind] - 0.25) / 2, 0, 0, 0, 1, 1, 1, C(0.86, 0.87, 0.84)); } // a bridge begins right here: the wall goes down to the ground, and a pier of concrete carries the ring and the end of the bridge
  if (kind === 'natm') {
    const T0 = 0.78, z = OUT.natm; b.add(slab(xa, xb, top, -0.35, 0.65, 0.05), M.wall, 0, 0, 0, 0, 0, 0, 1, 1, 1, one); b.add(block(xb - xa + 0.3, 0.3, 1.0), M.wall, (xa + xb) / 2, top + 0.15, 0.0, 0, 0, 0, 1, 1, 1, light);
    for (let x = xa + 2.2; x < xb - 1; x += 2.7) { const u = (x - cx) / (S.R + T0), y = Math.abs(u) < 1 ? S.cy + (S.rise + T0) * Math.sqrt(1 - u * u) : -0.95; b.add(block(0.05, top - y, 0.03), M.wall, x, (top + y) / 2, 0.31, 0, 0, 0, 1, 1, 1, C(0.35)); } // joints of the shuttering, above the mouth and beside it
    shell(T0, 0.1, z); band(0, T0, z, ringFace(look)); if (room >= 3) for (const e of [-1, 1]) { b.add(block(0.1, 1.05, 2.0), M.wall, cx + e * (S.R + 1.6), 0.0, 1.2, 0, 0, 0, 1, 1, 1, one); b.add(block(0.12, 0.12, 2.3), TM.paint, cx + e * (S.R + 1.6), 0.56, 1.2, 0, 0, 0, 1, 1, 1, yellow); }
  } else if (kind === 'konkan') {
    const w = S.R + 1.12, y1 = crown + 2.75, H = y1 + 0.6; b.add(slab(xa, xb, Math.max(top - 0.3, y1), -0.35, 0.7, 0.05), M.wall, 0, 0, 0, 0, 0, 0, 1, 1, 1, one);
    const q = new THREE.Shape(); q.moveTo(cx - w, -0.6); q.lineTo(cx + w, -0.6); q.lineTo(cx + w, y1); q.lineTo(cx - w, y1); q.closePath(); q.holes.push(new THREE.Path(rim(0, -0.59).map(([x, y]) => new THREE.Vector2(x, y)))); const fg = new THREE.ShapeGeometry(q), P = fg.attributes.position, u = fg.attributes.uv; for (let i = 0; i < P.count; i++) u.setXY(i, (P.getX(i) - cx + w) / (2 * w), (P.getY(i) + 0.6) / H); fg.translate(0, 0, 0.66); face.add(new THREE.Mesh(fg, yellowFace(look, S, 2 * w, H, -0.6)));
    for (const e of [-1, 1]) b.add(block(0.06, H, 0.34), TM.paint, cx + e * (w - 0.03), y1 - H / 2, 0.49, 0, 0, 0, 1, 1, 1, yellow); b.add(block(2 * w, 0.06, 0.34), TM.paint, cx, y1 - 0.03, 0.49, 0, 0, 0, 1, 1, 1, yellow); shell(-0.002, 0.3, 0.655); sootAt(0.68, 1.1);
  } else {
    const hw = S.R + 2.0, plain = look.plain && !double, gable = plain ? 1.15 : 0; // central frontispiece between two buttresses; on the hill lines a rough wall with a low gable
    b.add(slab(xa, xb, top, -0.35, 0.75, 0.05, gable), M.stone, 0, 0, 0, 0, 0, 0, 1, 1, 1, one);
    if (plain) { const run = S.R + 1.6, sl = Math.hypot(run, gable), a = Math.atan2(gable, run); for (const e of [-1, 1]) { b.add(block(sl + 0.12, 0.3, 1.0), M.stone, cx + e * run / 2, top + gable / 2 + 0.14, 0.02, 0, 0, -e * a, 1, 1, 1, light); const x0 = e < 0 ? xa - 0.15 : cx + run, x1 = e < 0 ? cx - run : xb + 0.15; b.add(block(x1 - x0, 0.3, 1.0), M.stone, (x0 + x1) / 2, top + 0.14, 0.02, 0, 0, 0, 1, 1, 1, light); } }
    else {
      b.add(slab(cx - hw, cx + hw, top + 0.9, 0.4, 0.4, 0.05), M.stone, 0, 0, 0, 0, 0, 0, 1, 1, 1, one);
      b.add(block(xb - xa + 0.3, 0.34, 1.05), M.stone, (xa + xb) / 2, top + 0.17, 0.02, 0, 0, 0, 1, 1, 1, light);
      b.add(block(hw * 2 + 0.5, 0.42, 1.5), M.stone, cx, top + 1.1, 0.2, 0, 0, 0, 1, 1, 1, light);
      b.add(block(hw * 2 + 0.2, 0.26, 0.3), M.stone, cx, crown + 1.35, 0.9, 0, 0, 0, 1, 1, 1, light);
      for (const x of [-1, 1]) { b.add(block(1.15, top + 1.9, 0.62), M.stone, cx + x * (hw - 0.45), (top + 1.9) / 2 - 0.95, 1.0, 0, 0, 0, 1, 1, 1, one); b.add(block(1.45, 0.4, 0.9), M.stone, cx + x * (hw - 0.45), top + 1.15, 1.05, 0, 0, 0, 1, 1, 1, light); b.add(block(1.4, 1.5, 0.85), M.stone, cx + x * (hw - 0.45), -0.2, 1.05, 0, 0, 0, 1, 1, 1, C(0.75, 0.8, 0.7)); }
    }
    // arch ring of dressed voussoirs with a keystone, and quoins down the jambs
    const zv = plain ? 0.43 : 0.83, nV = double ? 25 : 19; for (let j = 0; j < nV; j++) { const a = (j + 0.5) * PI / nV, key = j === (nV - 1) / 2, ex = S.R + 0.32, ey = S.rise + 0.32, w = PI * (S.R + S.rise + 0.64) / 2 / nV - 0.035, nx = Math.cos(a) / ex, ny = Math.sin(a) / ey;
      b.add(block(key ? 0.95 : 0.68, key ? w * 1.15 : w, key ? 0.42 : 0.3), M.stone, cx + Math.cos(a) * (S.R + 0.33), S.cy + Math.sin(a) * (S.rise + 0.33), zv, 0, 0, Math.atan2(ny, nx), 1, 1, 1, j % 2 ? light : C(1.12)); }
    for (const x of [-1, 1]) for (let y = -0.62, j = 0; y < S.cy - 0.3; y += 0.6, j++) b.add(block(j % 2 ? 0.95 : 0.66, 0.565, 0.3), M.stone, cx + x * (S.R + (j % 2 ? 0.475 : 0.33)), y, zv, 0, 0, 0, 1, 1, 1, y < 0.6 ? C(0.8, 0.86, 0.74) : C(1.15));
    sootAt(plain ? 0.62 : 1.08);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.0), own(512, 190, (c, w, h) => { c.fillStyle = '#dedacb'; c.fillRect(0, 0, w, h); dirt(c, w, h, 40, '60,50,35'); c.strokeStyle = '#26221d'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#1c1916'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 ${h * 0.42}px ${FONT.bar}`; c.fillText('TUNNEL No. ' + look.no, w / 2, h * 0.37); c.font = `700 ${h * 0.24}px ${FONT.bar}`; c.fillText(`LENGTH ${look.long} M`, w / 2, h * 0.75); })); plate.position.set(cx, crown + 2.35, plain ? 0.42 : 0.84); face.add(plate);
  }
  b.build(face); face.traverse((o) => { if (o.isMesh && o.material !== TM.soot) { o.castShadow = true; o.receiveShadow = true; } });
  // from outside the bore swallows trains and track step by step; the veils lift as the viewer comes to the mouth
  const veils = []; for (const z of [46, 34, 24, 16, 10]) { const pts = outline(S, 12, -0.03, -0.6).map(([d, y]) => new THREE.Vector2(X(d), y)); const q = new THREE.ShapeGeometry(new THREE.Shape(dir > 0 ? pts.reverse() : pts)); const wp = path.world(s - dir * z, 0, 0, new V3()); face.updateMatrixWorld(true); f.updateMatrixWorld(true); const lp = face.worldToLocal(wp); q.translate(lp.x, lp.y, lp.z); veils.push(q); }
  const vm = TM.dark.clone(); vm.userData.own = true; const veil = new THREE.Mesh(mergeGeometries(veils), vm), at = new V3(p.x, p.y + 3, p.z), ax = new V3(Math.cos(p.h) * dir, 0, Math.sin(p.h) * dir), c = new V3();
  veil.name = 'veil'; veil.renderOrder = 2; veil.onBeforeRender = (r, sc, cam) => { c.setFromMatrixPosition(cam.matrixWorld).sub(at); vm.opacity = 0.34 * smooth(2, 32, c.dot(ax)); }; face.add(veil);
  return f;
}
