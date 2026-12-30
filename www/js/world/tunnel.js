// Railway tunnels: a lined bore with floor, drains, cable ducts, refuges and lamps, masonry portals with wing walls,
// and the light inside. The hill itself is terrain (Ground.height); terrainChunkGen leaves the portal opening free.
import { THREE, V3, PI, Batch, box, canvasTex, FONT, lerp, clamp, smooth } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { photo, weather } from './photo.js';
import { relief } from './surface.js';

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
      return [0.985 * (1 - Math.exp(-inn / 13)), Math.exp(-dl * dl / 70) * smooth(6, 14, inn)];
    }
    return [0, 0];
  };
}
// Materials that can lie in a tunnel: sun and sky fade with vTun.x and the lamps shine with vTun.y. Geometry without
// the aTun attribute reads zeros, that is open air. Sleepers carry both in their instance colour instead.
export function tunnelLit(mat, { instanced = false } = {}) {
  const prev = mat.onBeforeCompile, had = prev !== THREE.Material.prototype.onBeforeCompile, ck = mat.customProgramCacheKey.bind(mat), base = had ? ck() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (had) prev.call(mat, sh, r);
    sh.vertexShader = (instanced ? '' : 'attribute vec2 aTun;\n') + 'varying vec2 vTun;\n' + sh.vertexShader.replace('#include <color_vertex>', instanced ? `#include <color_vertex>
  vTun = vec2(0.0);
  #ifdef USE_INSTANCING_COLOR
    vTun = vec2(instanceColor.r - instanceColor.b, instanceColor.r - instanceColor.g); vColor.rgb = color.rgb * instanceColor.r;
  #endif` : '#include <color_vertex>\n  vTun = aTun;');
    const C = THREE.ShaderChunk;
    sh.fragmentShader = 'varying vec2 vTun;\n' + sh.fragmentShader
      .replace('#include <lights_fragment_begin>', C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= 1.0 - vTun.x;'))
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #if defined( RE_IndirectDiffuse )
    irradiance *= 1.0 - vTun.x; iblIrradiance *= 1.0 - vTun.x; irradiance += vec3(1.0, 0.82, 0.58) * vTun.y * 1.5 + vec3(0.17, 0.165, 0.155) * vTun.x; // the eye gets used to the dark
  #endif
  #if defined( RE_IndirectSpecular )
    radiance *= 1.0 - vTun.x;
  #endif`)
      .replace('#include <fog_fragment>', C.fog_fragment.replace('fogColor, fogFactor', 'fogColor * (1.0 - vTun.x), fogFactor'));
  };
  mat.customProgramCacheKey = () => 'tun' + (instanced ? 'I' : '') + base; return mat;
}

const TINT = { konkan: 0x8f5f4c, kerala: 0x8f5f4c, ghats: 0x5d5a55, himalaya: 0x7d786e, foothill: 0x7d786e, assam: 0x6f6b60, rajasthan: 0x96744f, deccan: 0x7c6a58 };
const TM = {};
function mats(region) {
  if (!TM.floor) {
    const V = { vertexColors: true, roughness: 0.96 };
    TM.floor = tunnelLit(new THREE.MeshStandardMaterial({ ...V, map: photo('grain') })); TM.floor.color.setRGB(1.5, 1.5, 1.5);
    TM.fit = tunnelLit(new THREE.MeshStandardMaterial({ ...V, roughness: 0.75 }));
    TM.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.7, 1.9), fog: false });
    TM.plain = new THREE.MeshStandardMaterial({ color: 0xcfcabd, roughness: 0.8 });
    TM.dark = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false, fog: false });
    TM.soot = new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, alphaMap: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w / 2, h, 4, w / 2, h, w * 0.5); r.addColorStop(0, '#e0e0e0'); r.addColorStop(0.45, '#8a8a8a'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.03})`; g.fillRect((i * 37) % w, 0, 2 + (i % 3) * 2, h); }
    }) });
  }
  const key = TINT[region] ? region : 'other'; if (TM[key]) return TM[key];
  const col = new THREE.Color(TINT[region] || 0x857a6a), o = { map: photo('masonry'), normalMap: photo('masonry-n', { srgb: false }), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.95, vertexColors: true };
  // the lining was limewashed once and has little of the stone's own colour left
  const lining = tunnelLit(new THREE.MeshStandardMaterial(o)), stone = weather(new THREE.MeshStandardMaterial(o), { k: 0.7, bump: 0 });
  lining.color.copy(col).lerp(new THREE.Color(0x8a8478), 0.72).multiplyScalar(4.6); lining.shadowSide = THREE.DoubleSide; stone.color.copy(col).multiplyScalar(4.2);
  for (const m of [lining, stone]) relief(m, 'masonry', { depth: 0.022, steps: 8, near: 10, far: 26, wet: 0.4 });
  return (TM[key] = { lining, stone });
}
const UV = 1 / 2.1;
// Loft: prof(s) gives [[d, y, shade, hard?], ...]; texture runs along the line (u) and round the section (v).
function loft(path, s0, s1, step, prof, { light = null, flip = false, tint = null } = {}) {
  const pos = [], uv = [], col = [], tun = [], idx = [], rows = Math.max(2, Math.ceil((s1 - s0) / step) + 1), v = new V3(); let n = 0;
  for (let r = 0; r < rows; r++) {
    const s = lerp(s0, s1, r / (rows - 1)), P = prof(s), L = light ? light(s) : [0, 0]; n = P.length; let arc = 0;
    for (let i = 0; i < n; i++) {
      const [d, y, k = 1] = P[i]; if (i) arc += Math.hypot(d - P[i - 1][0], y - P[i - 1][1]);
      path.world(s, d, y, v); pos.push(v.x, v.y, v.z); uv.push(s * UV, arc * UV); const t = tint ? tint(s, d, y, k) : [k, k, k]; col.push(...t); tun.push(L[0], L[1]);
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, b = a + 1, c = a + n, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (light) g.setAttribute('aTun', new THREE.Float32BufferAttribute(tun, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const hard = (pts) => pts.flatMap((p, i) => (i && i < pts.length - 1 ? [p, p] : [p])); // doubled points keep corners sharp
function archPts(S, n, grow = 0) { const a = []; for (let i = 0; i <= n; i++) { const t = PI - i / n * PI; a.push([S.c + Math.cos(t) * (S.R + grow), S.cy + Math.sin(t) * (S.rise + grow)]); } return a; }
export const crownY = (dbl, d = 0) => { const S = section(dbl); return S.cy + S.rise * Math.sqrt(Math.max(0, 1 - ((d - S.c) / S.R) ** 2)); };

// One chunk's share of a tunnel (s0..s1), portals included when they fall inside it.
export function* buildTunnelGen(path, t, idx, s0, s1, { region = '', double = false, electrified = true, step = 3 } = {}) {
  const g = new THREE.Group(), S = section(double), M = mats(region), a = Math.max(s0, t.s0 - 1.2), b = Math.min(s1, t.s1 + 1.2), light = tunnelLight([t], t.s0 - 9, t.s1 + 9);
  const add = (geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; g.add(m); return m; };
  if (b - a > 0.01) {
    // walls and arch: whitewashed once, now sooty towards the crown, damp and green at the foot
    const ring = [[S.c - S.R, -0.75, 0.55], [S.c - S.R, 0.4, 0.85], [S.c - S.R, S.cy * 0.55, 1], ...archPts(S, 16).map(([d, y]) => [d, y, lerp(1, 0.42, smooth(0.1, 0.95, (y - S.cy) / S.rise))]), [S.c + S.R, S.cy * 0.55, 1], [S.c + S.R, 0.4, 0.85], [S.c + S.R, -0.75, 0.55]];
    const wet = (s) => smooth(0.45, 0.8, 0.5 + 0.5 * Math.sin(s * 0.13 + idx) * Math.sin(s * 0.047 + 2)), damp = (s, d, y, k) => { const w = wet(s) * 0.45, base = 1 - smooth(-0.4, 1.3, y); k *= 1 - w; return [k * (1 - base * 0.18), k, k * (1 - base * 0.25)]; };
    const lining = add(loft(path, a, b, step, () => ring, { light, tint: damp, flip: true }), M.lining, true); lining.userData.tunnel = true; yield;
    // floor slab, cable duct along one wall, open drain along the other
    const L = S.c - S.R, R = S.c + S.R, fp = hard([[L, -0.12, 0.42], [L + 0.52, -0.12, 0.45], [L + 0.52, -0.6, 0.25], [R - 0.78, -0.6, 0.32], [R - 0.78, -0.9, 0.2], [R - 0.36, -0.9, 0.16], [R - 0.36, -0.6, 0.36], [R, -0.6, 0.36]]);
    add(loft(path, a, b, step * 2, () => fp, { light }), TM.floor); yield;
    // fittings: cables on brackets, refuges, lamps, distance marks
    const parts = [], lamps = [], put = (geo, s, d, y, c, list = parts) => {
      const p = path.at(s, {}), k = new THREE.Color(c), q = geo.index ? geo.toNonIndexed() : geo; for (const n of Object.keys(q.attributes)) if (!['position', 'normal'].includes(n)) q.deleteAttribute(n);
      q.rotateY(-p.h); q.translate(p.x - Math.sin(p.h) * d, p.y + y, p.z + Math.cos(p.h) * d); const n = q.attributes.position.count, li = light(s);
      q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [k.r, k.g, k.b][i % 3]), 3)); q.setAttribute('aTun', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => li[i % 2]), 2)); list.push(q);
    };
    for (const [y, r] of [[1.55, 0.035], [1.72, 0.028], [1.88, 0.045]]) { const q = loft(path, a, b, step * 2, (s) => { const sag = 0.05 * Math.abs(Math.sin(s * PI / 6)); return [[L + 0.1, y - r - sag], [L + 0.1 + r * 1.6, y - sag], [L + 0.1, y + r - sag]]; }, { light, tint: () => [0.03, 0.03, 0.032] }).toNonIndexed(); q.deleteAttribute('uv'); parts.push(q); }
    for (let s = Math.ceil(a / 6) * 6; s < b; s += 6) put(new THREE.BoxGeometry(0.05, 0.5, 0.14), s, L + 0.06, 1.7, 0x4a4540);
    for (let k = Math.ceil((a - t.s0 - 26) / 50); ; k++) { // man refuges, whitewashed, alternating sides
      const s = t.s0 + 26 + k * 50; if (s >= b || s > t.s1 - 14) break; if (k < 0 || s < a) continue; const sd = k & 1 ? -1 : 1, w = sd > 0 ? R - 0.02 : L + 0.02;
      put(new THREE.BoxGeometry(1.35, 2.1, 0.06), s, w, 0.95, 0x0a0908); for (const x of [-0.78, 0.78]) put(new THREE.BoxGeometry(0.2, 2.3, 0.12), s + x, w, 1.0, 0xb9b5a8); put(new THREE.BoxGeometry(1.76, 0.24, 0.12), s, w, 2.13, 0xb9b5a8);
    }
    for (let s = t.s0 + LAMP_GAP / 2; s < t.s1 - 8; s += LAMP_GAP) if (s >= a && s < b) { // lamps on the wall above the cables
      const y = S.cy + S.rise * 0.35, d = S.c + S.R * Math.sqrt(1 - 0.35 * 0.35) - 0.12; put(new THREE.BoxGeometry(1.3, 0.1, 0.16), s, d, y + 0.07, 0x6b6f70); put(new THREE.BoxGeometry(1.2, 0.07, 0.09), s, d - 0.03, y - 0.01, 0xffffff, lamps);
    }
    if (electrified) for (let k = Math.ceil(a / 45); k * 45 < b; k++) for (const d of double ? [0, 5.3] : [0]) { // the overhead line hangs from the crown
      const s = k * 45; if (s < t.s0 + 1 || s > t.s1 - 1) continue; const top = crownY(double, d), st = k & 1 ? 0.2 : -0.2;
      put(new THREE.BoxGeometry(0.34, 0.08, 0.9), s, d, top - 0.06, 0x595d5f); put(new THREE.CylinderGeometry(0.07, 0.07, top - 6.36, 8), s, d + st * 0.5, (top + 6.32) / 2, 0x6b2f22); put(new THREE.BoxGeometry(0.05, 0.05, 1.1), s, d, 6.3, 0x6e7274); put(new THREE.CylinderGeometry(0.02, 0.02, 0.74, 6), s, d + st, 5.94, 0x6e7274);
    }
    add(mergeGeometries(parts), TM.fit); if (lamps.length) g.add(new THREE.Mesh(mergeGeometries(lamps), TM.lamp));
    yield;
  }
  for (const [s, dir] of [[t.s0, -1], [t.s1, 1]]) if (s >= s0 && s < s1) { g.add(portal(path, s, dir, S, M, idx, double)); yield; const W = wings(path, s, dir, S); add(W, M.stone, true); yield; }
  return g;
}
export function buildTunnel(path, t, idx, o) { const it = buildTunnelGen(path, t, idx, t.s0 - 1, t.s1 + 1, o); let r; while (!(r = it.next()).done); return r.value; }

// Retaining walls along the cutting, highest at the portal; their backs meet the cut slope of the terrain.
function wings(path, s, dir, S) {
  const parts = [], len = 22, H = (o) => lerp(8.4, 1.1, clamp(o / len, 0, 1));
  for (const sd of [-1, 1]) {
    const e = sd < 0 ? S.lo : S.hi, prof = (q) => { const o = Math.abs(q - s), h = H(o), k = cutSlope(o), f = e + sd * 0.05; const P = [[f, -0.9, 0.5], [f + sd * 0.08, 0.6, 0.8], [f + sd * 0.3, h, 1], [f + sd * 0.1, h, 1.25], [f + sd * 0.1, h + 0.32, 1.3], [e + sd * ((h + 1.0) / k + 0.9), h + 0.32, 0.85], [e + sd * ((h + 1.0) / k + 1.3), h - 1, 0.6]]; return [P[0], P[1], P[2], P[2], P[3], P[3], P[4], P[4], P[5], P[5], P[6]]; };
    const lo = Math.min(s + dir * 0.4, s + dir * len), hi = Math.max(s + dir * 0.4, s + dir * len);
    parts.push(loft(path, lo, hi, 2, prof, { flip: sd < 0, tint: (q, d, y, k) => { const m = 1 - smooth(-0.4, 1.4, y); return [k * (1 - m * 0.25), k, k * (1 - m * 0.35)]; } }));
  }
  return mergeGeometries(parts);
}
function portal(path, s, dir, S, M, idx, double) {
  const p = path.at(s, {}), f = new THREE.Group(); f.position.set(p.x, p.y, p.z); f.rotation.y = -p.h; const yaw = dir > 0 ? PI / 2 : -PI / 2;
  // built looking at the portal from outside: X to the right along the wall, Y up, Z out of the hill
  const face = new THREE.Group(); face.rotation.y = yaw; f.add(face); const m = dir > 0 ? -1 : 1; // m: +d is to the right (1) or left (-1) of the viewer
  const X = (d) => m * d, xa = Math.min(X(S.top[0] - 0.7), X(S.top[1] + 0.7)), xb = Math.max(X(S.top[0] - 0.7), X(S.top[1] + 0.7)), cx = X(S.c), top = CREST + 0.75;
  const hole = (grow = 0) => { const h = new THREE.Path(), R = S.R + grow; h.moveTo(cx - R, -0.95); h.lineTo(cx - R, S.cy); for (let i = 1; i <= 24; i++) { const a = PI - i / 24 * PI; h.lineTo(cx + Math.cos(a) * R, S.cy + Math.sin(a) * (S.rise + grow)); } h.lineTo(cx + R, -0.95); h.closePath(); return h; };
  const slab = (x0, x1, y1, z0, depth, grow) => { const sh = new THREE.Shape(); sh.moveTo(x0, -0.95); sh.lineTo(x1, -0.95); sh.lineTo(x1, y1); sh.lineTo(x0, y1); sh.closePath(); sh.holes.push(hole(grow)); const q = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); q.translate(0, 0, z0); const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * UV, u.getY(i) * UV); return q; };
  const b = new Batch(), C = (k, g = k, l = k) => new THREE.Color(k, g, l), one = C(0.92), light = C(1.3), block = (w, h, d) => { const q = box(w, h, d), n = q.attributes.normal, u = q.attributes.uv, P = q.attributes.position; for (let i = 0; i < u.count; i++) { const ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)); u.setXY(i, (nx > 0.5 ? P.getZ(i) : P.getX(i)) * UV, (ny > 0.5 ? P.getZ(i) : P.getY(i)) * UV + 0.03); } return q; };
  const hw = S.R + 2.0; // central frontispiece between two buttresses
  b.add(slab(xa, xb, top, -0.35, 0.75, 0.0), M.stone, 0, 0, 0, 0, 0, 0, 1, 1, 1, one);
  b.add(slab(cx - hw, cx + hw, top + 0.9, 0.4, 0.4, 0.0), M.stone, 0, 0, 0, 0, 0, 0, 1, 1, 1, one);
  b.add(block(xb - xa + 0.3, 0.34, 1.05), M.stone, (xa + xb) / 2, top + 0.17, 0.02, 0, 0, 0, 1, 1, 1, light);
  b.add(block(hw * 2 + 0.5, 0.42, 1.5), M.stone, cx, top + 1.1, 0.2, 0, 0, 0, 1, 1, 1, light);
  b.add(block(hw * 2 + 0.2, 0.26, 0.3), M.stone, cx, S.cy + S.rise + 1.35, 0.9, 0, 0, 0, 1, 1, 1, light);
  for (const x of [-1, 1]) { b.add(block(1.15, top + 1.9, 0.62), M.stone, cx + x * (hw - 0.45), (top + 1.9) / 2 - 0.95, 1.0, 0, 0, 0, 1, 1, 1, one); b.add(block(1.45, 0.4, 0.9), M.stone, cx + x * (hw - 0.45), top + 1.15, 1.05, 0, 0, 0, 1, 1, 1, light); b.add(block(1.4, 1.5, 0.85), M.stone, cx + x * (hw - 0.45), -0.2, 1.05, 0, 0, 0, 1, 1, 1, C(0.75, 0.8, 0.7)); }
  // arch ring of dressed voussoirs with a keystone, and quoins down the jambs
  const nV = double ? 25 : 19; for (let j = 0; j < nV; j++) { const a = (j + 0.5) * PI / nV, key = j === (nV - 1) / 2, ex = S.R + 0.32, ey = S.rise + 0.32, w = PI * (S.R + S.rise + 0.64) / 2 / nV - 0.035, nx = Math.cos(a) / ex, ny = Math.sin(a) / ey;
    b.add(block(key ? 0.95 : 0.68, key ? w * 1.15 : w, key ? 0.42 : 0.3), M.stone, cx + Math.cos(a) * (S.R + 0.33), S.cy + Math.sin(a) * (S.rise + 0.33), 0.83, 0, 0, Math.atan2(ny, nx), 1, 1, 1, j % 2 ? light : C(1.12)); }
  for (const x of [-1, 1]) for (let y = -0.62, j = 0; y < S.cy - 0.3; y += 0.6, j++) b.add(block(j % 2 ? 0.95 : 0.66, 0.565, 0.3), M.stone, cx + x * (S.R + (j % 2 ? 0.475 : 0.33)), y, 0.83, 0, 0, 0, 1, 1, 1, y < 0.6 ? C(0.8, 0.86, 0.74) : C(1.15));
  b.build(face); face.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const soot = new THREE.Mesh(new THREE.PlaneGeometry(S.R * 1.7, 3.6), TM.soot); soot.position.set(cx, S.cy + S.rise + 1.75, 1.08); face.add(soot);
  const pm = new THREE.MeshStandardMaterial({ map: canvasTex(512, 160, (c, w, h) => { c.fillStyle = '#e9e6da'; c.fillRect(0, 0, w, h); c.strokeStyle = '#26221d'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#1c1916'; c.font = `800 ${h * 0.42}px ${FONT.bar}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TUNNEL No. ' + (20 + idx), w / 2, h * 0.53); }), roughness: 0.7 }); pm.userData.own = true;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.84), pm); plate.position.set(cx, S.cy + S.rise + 2.35, 0.84); face.add(plate);
  // from outside the bore swallows trains and track step by step; the veils lift as the viewer comes to the mouth
  const veils = []; for (const z of [46, 34, 24, 16, 10]) { const pts = [[S.c - S.R, -0.6], ...archPts(S, 12, -0.03), [S.c + S.R, -0.6]].map(([d, y]) => new THREE.Vector2(X(d), y)); const q = new THREE.ShapeGeometry(new THREE.Shape(dir > 0 ? pts.reverse() : pts)); const wp = path.world(s - dir * z, 0, 0, new V3()); face.updateMatrixWorld(true); f.updateMatrixWorld(true); const lp = face.worldToLocal(wp); q.translate(lp.x, lp.y, lp.z); veils.push(q); }
  const vm = TM.dark.clone(); vm.userData.own = true; const veil = new THREE.Mesh(mergeGeometries(veils), vm), at = new V3(p.x, p.y + 3, p.z), ax = new V3(Math.cos(p.h) * dir, 0, Math.sin(p.h) * dir), c = new V3();
  veil.renderOrder = 2; veil.onBeforeRender = (r, sc, cam) => { c.setFromMatrixPosition(cam.matrixWorld).sub(at); vm.opacity = 0.34 * smooth(2, 32, c.dot(ax)); }; face.add(veil);
  return f;
}
