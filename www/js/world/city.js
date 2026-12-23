import { hillBench } from './terrain.js';
// Cities and station towns. One building generator serves both real OpenStreetMap footprints (imported by the
// player) and procedurally laid-out towns: facades are tiled per bay and floor with framed windows, sunshades,
// balconies, grilles, AC units, shopfronts and signage, windows light up at night, and roofs carry parapets,
// water tanks, stair rooms and dishes. Styles follow the region (Punjab brick and pastel RCC, Rajasthan
// sandstone/pink with jharokhas, Pune/Konkan RCC towers and tiled houses).
import { THREE, V3, PI, rng, lerp, clamp, canvasTex, Batch, box } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NIGHT, crowd, dressPerson, MODE, personKind, bodyFor } from './life.js';
import { parked as parkedFleet, paintFor } from './vehicles.js';
import { STATION_GEO, enu } from '../data/geo.js';
import { PREFAB } from './props.js';
import { waterMaterial, treeMesh, initTrees } from './nature.js';
import { getStationIdentity } from './StationIdentityManager.js';
import { coastalShoreDist } from './terrain.js';
import { dominantRegionAt } from './route.js';

const C = (h) => new THREE.Color(h);
const BAY = 3.0, FLOOR = 3.2, GF = 3.8, AT = 4; // atlas = 4 bays x 4 floors

/* ---------------- facade atlases ---------------- */
function tileDraw(style, g, x, y, w, h, r, lit) {
  // x,y,w,h: one bay x one floor cell in pixels. lit: draw an emissive mask instead of colour.
  const win = (wx, wy, ww, wh, arch = false) => {
    if (lit) { if (r() < 0.38) { g.fillStyle = `rgb(${200 + r() * 55 | 0},${160 + r() * 60 | 0},${90 + r() * 60 | 0})`; g.fillRect(wx, wy, ww, wh); } return; }
    const gr = g.createLinearGradient(wx, wy, wx + ww, wy + wh); gr.addColorStop(0, '#5d6f80'); gr.addColorStop(0.5, '#27313b'); gr.addColorStop(1, '#3c4a57');
    g.fillStyle = gr; if (arch) { g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, PI, 0); g.lineTo(wx + ww, wy + wh); g.fill(); } else g.fillRect(wx, wy, ww, wh);
    g.strokeStyle = 'rgba(235,235,230,.85)'; g.lineWidth = 3; if (!arch) g.strokeRect(wx, wy, ww, wh); g.beginPath(); g.moveTo(wx + ww / 2, wy + (arch ? ww / 2 : 0)); g.lineTo(wx + ww / 2, wy + wh); g.stroke();
  };
  if (lit) { g.fillStyle = '#000'; g.fillRect(x, y, w, h); }
  else { g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(0,0,0,.05)'; for (let k = 0; k < 18; k++) g.fillRect(x + r() * w, y + r() * h, 2 + r() * 10, 1 + r() * 4); }
  const ww = w * 0.42, wh = h * 0.46, wx = x + (w - ww) / 2, wy = y + h * 0.26;
  if (style === 'commercial') {
    if (lit) { if (r() < 0.55) { g.fillStyle = '#d8e6f0'; g.fillRect(x + 4, y + h * 0.15, w - 8, h * 0.7); } return; }
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#7f9fb2'); gr.addColorStop(0.6, '#2c4250'); gr.addColorStop(1, '#456273'); g.fillStyle = gr; g.fillRect(x + 4, y + h * 0.15, w - 8, h * 0.7);
    g.fillStyle = '#d9dcdf'; for (let k = 1; k < 3; k++) g.fillRect(x + 4 + (w - 8) * k / 3 - 1, y + h * 0.15, 3, h * 0.7); g.fillRect(x, y + h * 0.85, w, h * 0.15);
    return;
  }
  if (style === 'industrial') {
    if (lit) { if (r() < 0.2) { g.fillStyle = '#e8e2c8'; g.fillRect(x + w * 0.2, y + h * 0.15, w * 0.6, h * 0.18); } return; }
    g.fillStyle = 'rgba(0,0,0,.12)'; for (let k = 0; k < w; k += 8) g.fillRect(x + k, y, 2, h); g.fillStyle = '#3a4550'; g.fillRect(x + w * 0.2, y + h * 0.15, w * 0.6, h * 0.18);
    return;
  }
  const arch = style === 'heritage' || style === 'pink' || style === 'sandstone';
  if (style === 'chalet' || style === 'hilltown') {
    if (lit) {
      if (r() < 0.56) { g.fillStyle = `rgb(${235 + r() * 20 | 0},${185 + r() * 40 | 0},${105 + r() * 45 | 0})`; g.fillRect(wx, wy, ww, wh); }
      return;
    }
    if (style === 'hilltown') { g.fillStyle = '#e7e2d8'; g.fillRect(x, y, w, h); g.fillStyle = '#757b82'; g.fillRect(x, y, 7, h); g.fillRect(x + w - 7, y, 7, h); }
    // dark cedar Tudor half-timber framing & horizontal floor lintels
    g.fillStyle = '#4d2e1b';
    g.fillRect(x, y, w, 7); g.fillRect(x, y + h - 7, w, 7); g.fillRect(x, y, 6, h); g.fillRect(x + w - 6, y, 6, h);
    win(wx, wy, ww, wh, false);
    g.fillStyle = '#5c3822'; g.fillRect(wx - 6, wy - 8, ww + 12, 6); g.fillRect(wx - 4, wy + wh, ww + 8, 5);
    return;
  }
  win(wx, wy, ww, wh, arch);
  if (lit) return;
  // monsoon weathering: dark streaks running down from sills and the floor slab
  for (let k = 0; k < 3; k++) { const sx = x + r() * w, gr2 = g.createLinearGradient(0, y, 0, y + h); gr2.addColorStop(0, 'rgba(40,38,30,.22)'); gr2.addColorStop(1, 'rgba(40,38,30,0)'); g.fillStyle = gr2; g.fillRect(sx, y + (r() < 0.5 ? 0 : h * 0.72), 3 + r() * 10, h * (0.3 + r() * 0.5)); }
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(wx - 6, wy - 12, ww + 12, 8);           // chajja (sunshade) shadow line
  g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(wx - 6, wy - 14, ww + 12, 4);
  g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(wx - 3, wy + wh, ww + 6, 4);            // sill
  if (style === 'apartment' && r() < 0.55) {                                            // balcony with railing
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 6, y + h * 0.84, w - 12, h * 0.05); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + 6, y + h * 0.8, w - 12, 4);
    g.strokeStyle = 'rgba(40,40,40,.55)'; g.lineWidth = 2; for (let k = x + 10; k < x + w - 8; k += 7) { g.beginPath(); g.moveTo(k, y + h * 0.8); g.lineTo(k, y + h * 0.95); g.stroke(); }
  }
  if ((style === 'apartment' || style === 'house') && r() < 0.35) { g.fillStyle = '#d7d9d6'; g.fillRect(wx + ww + 6, wy + wh * 0.55, w * 0.18, h * 0.16); g.fillStyle = '#9a9c98'; g.beginPath(); g.arc(wx + ww + 6 + w * 0.09, wy + wh * 0.63, w * 0.05, 0, PI * 2); g.fill(); }
  if (style === 'house' && r() < 0.4) { g.strokeStyle = 'rgba(30,30,30,.5)'; g.lineWidth = 2; for (let k = wx + 6; k < wx + ww; k += 8) { g.beginPath(); g.moveTo(k, wy); g.lineTo(k, wy + wh); g.stroke(); } }
  if (arch) { g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x, y + 3, w, 5); if (style !== 'heritage' && r() < 0.3) { g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x + w / 2, wy + wh + 10, ww * 0.7, 8, 0, 0, PI * 2); g.fill(); } }
  if (style === 'brick') { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#b5634a'; g.fillRect(x, y, w, h); g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(255,240,220,.25)'; g.lineWidth = 1; for (let k = y; k < y + h; k += 6) { g.beginPath(); g.moveTo(x, k); g.lineTo(x + w, k); g.stroke(); } win(wx, wy, ww, wh); }
}
const URBAN = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95 });
function urbanGround(F, st, halfS, maxD, region, minD = 24) {
  const N = 70, M2 = 50, pos = [], col = [], idx = [], base = C(region === 'rajasthan' ? '#b9a07c' : region === 'ghats' || region === 'konkan' ? '#8d8576' : region === 'himalaya' ? '#95a0aa' : '#8f8676');
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M2; j++) { const s = st.s + (i / N - 0.5) * 2 * (halfS + 40), d = (j / M2 - 0.5) * 2 * (maxD + 40), [x, z] = F.xz(s, d), ad = Math.abs(d);
    const edge = Math.min(1, (halfS + 40 - Math.abs(s - st.s)) / 60, (maxD + 40 - ad) / 50), a = clamp(edge, 0, 1) * clamp((ad - minD) / 8, 0, 1) * 0.95, k = region === 'himalaya' ? 0.92 + 0.25 * Math.random() : 0.85 + 0.3 * Math.random();
    pos.push(x, F.y(s, d) + 0.05, z); col.push(base.r * k, base.g * k, base.b * k, a); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M2; j++) { const a = i * (M2 + 1) + j, b = a + M2 + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); yg.setIndex(idx); yg.computeVertexNormals();
  const ym = new THREE.Mesh(yg, URBAN); ym.receiveShadow = true; ym.renderOrder = -2; return ym;
}
const SIGN = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#f4511e'];
function groundDraw(style, g, x, y, w, h, r, lit) {
  if (lit) { g.fillStyle = '#000'; g.fillRect(x, y, w, h); if (style === 'commercial' || style === 'shop' || style === 'hilltown') { g.fillStyle = '#ffdca0'; g.fillRect(x + 6, y + h * 0.32, w - 12, h * 0.64); g.fillStyle = '#ffffff'; g.fillRect(x + 4, y + h * 0.08, w - 8, h * 0.18); } else if (r() < 0.4) { g.fillStyle = '#e8c890'; g.fillRect(x + w * 0.3, y + h * 0.35, w * 0.4, h * 0.3); } return; }
  g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h);
  if (style === 'commercial' || style === 'shop' || style === 'hilltown') {
    if (style === 'hilltown') {
      g.fillStyle = '#5c626a'; g.fillRect(x, y, w, h);
      g.fillStyle = '#4a2c19'; for (const px of [x, x + w - 10]) g.fillRect(px, y, 10, h);
      g.fillStyle = ['#8c2420', '#1f5438', '#26496e', '#c97a1e'][Math.floor(r() * 4)];
      g.fillRect(x + 8, y + h * 0.08, w - 16, h * 0.22);
      g.fillStyle = '#3a2b20'; g.fillRect(x + 12, y + h * 0.34, w - 24, h * 0.62);
      g.fillStyle = 'rgba(255,216,145,.42)'; g.fillRect(x + 18, y + h * 0.40, w - 36, h * 0.44);
      return;
    }
    g.fillStyle = SIGN[Math.floor(r() * SIGN.length)]; g.fillRect(x + 4, y + h * 0.08, w - 8, h * 0.18);
    g.fillStyle = 'rgba(255,255,255,.9)'; for (let k = 0; k < 4; k++) g.fillRect(x + 12 + k * (w - 24) / 4, y + h * 0.13, (w - 24) / 5, h * 0.08);
    if (r() < 0.5) { g.fillStyle = '#8f9499'; g.fillRect(x + 6, y + h * 0.32, w - 12, h * 0.64); g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = y + h * 0.32; k < y + h; k += 5) g.fillRect(x + 6, k, w - 12, 1); }
    else { g.fillStyle = '#3b2f28'; g.fillRect(x + 6, y + h * 0.32, w - 12, h * 0.64); for (let k = 0; k < 14; k++) { g.fillStyle = SIGN[Math.floor(r() * SIGN.length)]; g.fillRect(x + 10 + r() * (w - 24), y + h * 0.4 + r() * h * 0.45, 6 + r() * 8, 6 + r() * 10); } }
    return;
  }
  if (style === 'industrial') { g.fillStyle = '#5b636b'; g.fillRect(x + w * 0.15, y + h * 0.2, w * 0.7, h * 0.8); g.fillStyle = 'rgba(0,0,0,.2)'; for (let k = y + h * 0.2; k < y + h; k += 6) g.fillRect(x + w * 0.15, k, w * 0.7, 1); return; }
  if (style === 'apartment') { g.fillStyle = '#3a3d40'; g.fillRect(x + 4, y + h * 0.15, w - 8, h * 0.85); g.fillStyle = '#d9d6cf'; g.fillRect(x + w / 2 - 6, y + h * 0.15, 12, h * 0.85); return; }
  g.fillStyle = r() < 0.5 ? '#6b4a2e' : '#2e5d8a'; g.fillRect(x + w * 0.3, y + h * 0.3, w * 0.38, h * 0.7);
  g.fillStyle = '#2a3036'; g.fillRect(x + w * 0.74, y + h * 0.35, w * 0.18, h * 0.3);
}
const ATLAS = {};
function atlas(style) {
  if (ATLAS[style]) return ATLAS[style];
  const r = rng(style.length * 131), P = 128, S = P * AT, mk = (fn, lit) => canvasTex(S, S, (g) => { const rr = rng(style.length * 977 + (lit ? 1 : 0)); for (let i = 0; i < AT; i++) for (let j = 0; j < AT; j++) fn(style, g, i * P, j * P, P, P, lit ? rr : r, lit); });
  const up = mk(tileDraw, false), upLit = mk(tileDraw, true), gr = mk(groundDraw, false), grLit = mk(groundDraw, true);
  for (const t of [up, upLit, gr, grLit]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  for (const t of [upLit, grLit]) t.colorSpace = THREE.SRGBColorSpace;
  const mat = (map, em) => { const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffd6a0, emissiveIntensity: 0, vertexColors: true, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide }); NIGHT.extra.add(m); return m; };
  ATLAS[style] = { upper: mat(up, upLit), ground: mat(gr, grLit) };
  return ATLAS[style];
}
let ROOF = null;
function roofMat() {
  if (ROOF) return ROOF;
  const t = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#9f9a91'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6000; i++) { const v = Math.random() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.03 + Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } g.strokeStyle = 'rgba(0,0,0,.08)'; for (let k = 0; k < w; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; ROOF = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }); return ROOF;
}
let SNOW_ROOF = null;
function snowRoofMat() { if (SNOW_ROOF) return SNOW_ROOF; SNOW_ROOF = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }); return SNOW_ROOF; }
let TILE = null;
function tileRoofMat() { if (TILE) return TILE; const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#9c4a2f'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 10) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, w, 2); for (let x = (y / 10) % 2 ? 0 : 8; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x, y, 2, 10); } } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; TILE = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide }); return TILE; }

/* ---------------- geometry accumulator ---------------- */
export class CityBatch {
  // geometry is bucketed per material AND per 280 m tile, so towns get real frustum and shadow culling
  constructor() { this.buf = new Map(); this.tanks = []; this.acs = []; this.dishes = []; this.tile = '0'; }
  arr(mat) { const k = mat.uuid + '|' + this.tile; let e = this.buf.get(k); if (!e) { e = { mat, p: [], u: [], c: [] }; this.buf.set(k, e); } return e; }
  quad(mat, a, b, c, d, ua, ub, uc, ud, col) { const A = this.arr(mat); for (const [P, U] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { A.p.push(P[0], P[1], P[2]); A.u.push(U[0], U[1]); A.c.push(col.r, col.g, col.b); } }
  // footprint: [[x,z],...] world; base: ground y; h: height above base; style; col: paint colour
  building(fp, base, h, style, col, { roof = 'flat', rnd = Math.random, details = true } = {}) {
    if (fp.length < 3) return;
    { let cx = 0, cz = 0; for (const [x, z] of fp) { cx += x; cz += z; } this.tile = Math.floor(cx / fp.length / CITY_TILE) + ',' + Math.floor(cz / fp.length / CITY_TILE); }
    let area = 0; for (let i = 0; i < fp.length; i++) { const [x0, z0] = fp[i], [x1, z1] = fp[(i + 1) % fp.length]; area += x0 * z1 - x1 * z0; }
    if (area > 0) fp = fp.slice().reverse();   // outward-facing walls need clockwise (seen from above, x right z down)
    const A = atlas(style), gf = Math.min(GF, h * 0.5), top = base + h, drop = roof === 'snowgable' ? 2.8 : 0.4; let per = Math.floor(Math.abs(fp[0][0]*.31 + fp[0][1]*.57) % AT)*BAY;
    for (let i = 0; i < fp.length; i++) {
      const [x0, z0] = fp[i], [x1, z1] = fp[(i + 1) % fp.length], L = Math.hypot(x1 - x0, z1 - z0), u0 = per / (AT * BAY), u1 = (per + L) / (AT * BAY); per += L;
      this.quad(A.ground, [x0, base - drop, z0], [x1, base - drop, z1], [x1, base + gf, z1], [x0, base + gf, z0], [u0, 0], [u1, 0], [u1, (gf + drop) / GF / AT], [u0, (gf + drop) / GF / AT], col);
      if (h > gf + 0.1) this.quad(A.upper, [x0, base + gf, z0], [x1, base + gf, z1], [x1, top, z1], [x0, top, z0], [u0, 0], [u1, 0], [u1, (h - gf) / FLOOR / AT], [u0, (h - gf) / FLOOR / AT], col);
      if (roof === 'flat') { const pc = col.clone().multiplyScalar(0.9); this.quad(A.upper, [x0, top, z0], [x1, top, z1], [x1, top + 0.9, z1], [x0, top + 0.9, z0], [u0, 0.97], [u1, 0.97], [u1, 0.995], [u0, 0.995], pc); }
    }
    const shape = fp.map(([x, z]) => new THREE.Vector2(x, z)), tris = THREE.ShapeUtils.triangulateShape(shape, []);
    if (roof === 'flat' || roof === 'dome') {
      const R = this.arr(roofMat()), rc = C('#ffffff'), y = top + 0.05;
      for (const [a, b, c] of tris) for (const k of [a, c, b]) { R.p.push(fp[k][0], y, fp[k][1]); R.u.push(fp[k][0] / 8, fp[k][1] / 8); R.c.push(rc.r, rc.g, rc.b); }
      if (details && h < 40) {
        const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length, cz = fp.reduce((s, p) => s + p[1], 0) / fp.length;
        const n = Math.max(1, Math.min(CITY_DETAIL >= 1 ? 3 : 2, Math.round(Math.sqrt(Math.abs(area) / 2) / 8)));
        for (let k = 0; k < n; k++) if (rnd() < Math.min(1, CITY_DETAIL + 0.1)) this.tanks.push([cx + (rnd() - 0.5) * 4, top, cz + (rnd() - 0.5) * 4]);
        if (rnd() < 0.3 * CITY_DETAIL) this.dishes.push([cx + (rnd() - 0.5) * 3, top, cz + (rnd() - 0.5) * 3, rnd() * PI * 2]);
      }
    } else if (roof === 'snowgable' || roof === 'tile') {
      const snowM = roof === 'snowgable', RM = snowM ? snowRoofMat() : tileRoofMat(), white = C('#ffffff');
      const ov = snowM ? 0.44 : 0.36;
      const q = (a, b, c, d, tint = white) => this.quad(RM, a, b, c, d, [0, 0], [1, 0], [1, 1], [0, 1], tint);
      if (fp.length === 4) {
        const c = fp.map((cur, i) => {
          const prev = fp[(i + 3) % 4], next = fp[(i + 1) % 4];
          let ux1 = cur[0] - prev[0], uz1 = cur[1] - prev[1], l1 = Math.hypot(ux1, uz1) || 1; ux1 /= l1; uz1 /= l1;
          let ux2 = cur[0] - next[0], uz2 = cur[1] - next[1], l2 = Math.hypot(ux2, uz2) || 1; ux2 /= l2; uz2 /= l2;
          return [cur[0] + (ux1 + ux2) * ov, cur[1] + (uz1 + uz2) * ov];
        });
        const L01 = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), L12 = Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]);
        const short = Math.min(L01, L12), rh = Math.max(1.8, short * 0.36), inset = short * 0.34;
        const ey = snowM ? top + 0.16 : top;
        if (snowM) {
          const tinCols = ['#8c2420', '#1f5438', '#26496e', '#3f464e'], tin = C(tinCols[Math.floor(rnd() * tinCols.length)]);
          for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; q([a[0], top, a[1]], [b[0], top, b[1]], [b[0], ey, b[1]], [a[0], ey, a[1]], tin); }
          q([c[0][0], top, c[0][1]], [c[3][0], top, c[3][1]], [c[2][0], top, c[2][1]], [c[1][0], top, c[1][1]], tin);
        }
        const ridgeLong01 = L01 >= L12;
        const [a0, a1, b0, b1] = ridgeLong01 ? [c[3], c[0], c[1], c[2]] : [c[0], c[1], c[2], c[3]];
        const mA = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2], mB = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2];
        let dx = mB[0] - mA[0], dz = mB[1] - mA[1]; const rL = Math.hypot(dx, dz) || 1; dx /= rL; dz /= rL;
        const rA = [mA[0] + dx * inset, ey + rh, mA[1] + dz * inset], rB = [mB[0] - dx * inset, ey + rh, mB[1] - dz * inset];
        const snowCol = snowM ? C('#f1f6fb') : white;
        const E = (p2, dx2 = 0, dz2 = 0) => [p2[0] + dx2, ey, p2[1] + dz2];
        const [s0, s1, s2, s3] = ridgeLong01 ? [c[0], c[1], c[2], c[3]] : [c[1], c[2], c[3], c[0]];
        q(E(s0), E(s1), rB, rA, snowCol);
        q(E(s2), E(s3), rA, rB, snowCol);
        q(E(s3), E(s0), rA, rA, snowCol);
        q(E(s1), E(s2), rB, rB, snowCol);
      } else {
        const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length, cz = fp.reduce((s, p) => s + p[1], 0) / fp.length;
        const peak = [cx, top + 2.4, cz], rc = snowM ? C('#f1f6fb') : white;
        for (let i = 0; i < fp.length; i++) { const a = fp[i], b = fp[(i + 1) % fp.length]; q([a[0], top, a[1]], [b[0], top, b[1]], peak, peak, rc); }
      }
    }
    if (details && style !== 'industrial' && style !== 'commercial' && fp.length >= 3 && rnd() < 0.6) { const [x0, z0] = fp[0], [x1, z1] = fp[1]; const t = 0.3 + rnd() * 0.4, nx = z1 - z0, nz = -(x1 - x0), l = Math.hypot(nx, nz) || 1; this.acs.push([lerp(x0, x1, t) + (nx / l) * 0.35, base + gf + 1.2 + Math.floor(rnd() * Math.max(1, (h - gf) / FLOOR)) * FLOOR, lerp(z0, z1, t) + (nz / l) * 0.35, Math.atan2(nx, nz)]); }
  }
  build(group) {
    for (const A of this.buf.values()) {
      const mat = A.mat; if (!A.p.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(A.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(A.c, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; group.add(m);
    }
    const inst = (geo, mat, list, f) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); list.forEach((p, i) => { e.set(0, p[3] || 0, 0); q.setFromEuler(e); m4.compose(new V3(p[0], p[1], p[2]), q, new V3(1, 1, 1)); im.setMatrixAt(i, m4); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); };
    const D = details();
    inst(D.tank, D.black, this.tanks); inst(D.ac, D.ac.userData.mat, this.acs); inst(D.dish, D.white, this.dishes);
    this.buf.clear();
  }
}
let CITY_DETAIL = 1;
let DET = null;
function details() {
  if (DET) return DET;
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.55 }), white = new THREE.MeshStandardMaterial({ color: 0xe6e6e2, roughness: 0.5 }), acm = new THREE.MeshStandardMaterial({ color: 0xcfd2cf, roughness: 0.6, metalness: 0.2 });
  const tank = mergeGeometries([new THREE.CylinderGeometry(0.6, 0.6, 1.25, 9, 1, true).translate(0, 0.7, 0), new THREE.CylinderGeometry(0.62, 0.62, 0.04, 9).translate(0, 1.32, 0), new THREE.CylinderGeometry(0.22, 0.22, 0.12, 6).translate(0, 1.38, 0), new THREE.BoxGeometry(1.5, 0.1, 1.5).translate(0, 0.05, 0)].map((g) => (g.index ? g.toNonIndexed() : g)));
  const ac = new THREE.BoxGeometry(0.85, 0.6, 0.32); ac.userData.mat = acm;
  const dish = new THREE.ConeGeometry(0.42, 0.2, 14, 1, true); dish.rotateX(-1.0); dish.translate(0, 0.9, 0);
  for (const g of [tank, ac, dish]) g.userData.shared = true;
  DET = { tank, ac, dish, black, white }; return DET;
}

/* ---------------- regional styles ---------------- */
const PAINT = {
  punjab: ['#f2efe6', '#efe3c8', '#e8d9b9', '#dfe7ea', '#f1d9c6', '#e6e0f0', '#d9e6d2', '#f4f0e0', '#f3c9b8', '#f6e3a1', '#c9e2ef', '#cfe8cf', '#e9b9c9'],
  rajasthan: ['#e9b48f', '#e2a07c', '#d9b98c', '#e8c99a', '#f0d8b0', '#d68f6e', '#e6c9a8'],
  foothill: ['#efe6cf', '#e8dfc8', '#d9e4dc', '#edd9b8', '#dfe8d4', '#e4e0d5'],
  ghats: ['#f4f2ec', '#e9eef0', '#f0e6d2', '#dfe8e4', '#efe9dd', '#e6dccb', '#f2d9a6', '#cfe3ea', '#e8cfe0'],
  konkan: ['#f4ece0', '#edd4bf', '#e5efe9', '#f2dfc8', '#dfeadf', '#f4d9c4', '#e8e4d8'],
  kerala: ['#f6f1e6', '#efe6c6', '#e3efe5', '#f3dec9', '#d8e9ef', '#f5e9b8'],
  coastal_tn: ['#f7f0dc', '#ecd9b2', '#d7e8dc', '#f5deb8', '#cfe4ea', '#ead2c4'],
  coastal_ap: ['#f4ead4', '#ecd7b6', '#dfe9df', '#f1dcb6', '#e2d7ca', '#d9e7ee'],
  deccan: ['#efe5d4', '#e4d4be', '#d8e1de', '#ebd8be', '#dfd6cc', '#c9d7db'],
  bengal: ['#f2df9e', '#e7c68c', '#d88c6c', '#efe8d6', '#cce0d2', '#e4d4b8', '#eed6c0'],
  coalbelt: ['#cbc6bc', '#b6afa5', '#d8cec0', '#9f9890', '#c7baa8', '#8d8882'],
  assam: ['#f3ecd8', '#e6dfc8', '#d9e6d8', '#edd6bc', '#e2d9c6', '#d4e2d8'],
  himalaya: ['#f3efe6', '#e6dfd0', '#d8e0e4', '#eddcc4', '#e0e6df', '#ccd6dc'],
  gangetic: ['#f0e6d4', '#ebd9bc', '#e2e6e0', '#f2d6be', '#e8dfd0', '#f5e4b4', '#d8e4d6'],
};
function pickStyle(region, zone, r, floors) {
  if (region === 'himalaya') return zone === 'industrial' ? 'industrial' : (zone === 'commercial' || floors >= 3) ? 'hilltown' : 'chalet';
  if (region === 'foothill') return zone === 'industrial' ? 'industrial' : zone === 'commercial' ? 'commercial' : floors >= 3 ? 'hilltown' : r() < 0.45 ? 'chalet' : 'house';
  if (region === 'coalbelt') return (zone === 'industrial' || (zone === 'res' && r() < 0.35)) ? 'industrial' : zone === 'commercial' ? 'commercial' : 'brick';
  if (region === 'assam') return zone === 'industrial' ? 'industrial' : zone === 'commercial' ? 'commercial' : r() < 0.55 ? 'chalet' : 'house';
  if (zone === 'commercial') return 'commercial';
  if (zone === 'industrial') return 'industrial';
  if (region === 'punjab' || region === 'gangetic' || region === 'bengal') return floors >= 4 ? 'apartment' : r() < 0.34 ? 'brick' : 'house';
  if (region === 'rajasthan') return floors >= 4 ? 'apartment' : r() < 0.45 ? (r() < 0.5 ? 'pink' : 'sandstone') : 'house';
  return floors >= 4 ? 'apartment' : 'house';
}

/* ---------------- shared helpers in track space ---------------- */
function frame(path, ground) {
  const p = {};
  return {
    xz: (s, d) => { path.at(s, p); return [p.x - Math.sin(p.h) * d, p.z + Math.cos(p.h) * d]; },
    y: (s, d) => ground.height(s, d),
    head: (s) => path.at(s, p).h,
  };
}
const streetPaint = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92});
function townRoadY(F, s, d, w = 8) {
  return Math.max(F.y(s, d), F.y(s - 2, d - w * 0.45), F.y(s + 2, d + w * 0.45), F.y(s - 2, d + w * 0.45), F.y(s + 2, d - w * 0.45)) + 0.24;
}
// a road ribbon draped on the ground along a polyline of [s,d] points, with banked curb skirts so hillside triangles never poke through
function ribbon(F, pts, w, mat, group) {
  const fine = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) {
      const [s0, d0] = pts[i - 1], [s1, d1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(s1 - s0, d1 - d0) / 4));
      for (let k = 1; k < n; k++) fine.push([lerp(s0, s1, k / n), lerp(d0, d1, k / n)]);
    }
    fine.push(pts[i]);
  }
  const pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i < fine.length; i++) {
    const [s, d] = fine[i], [s2, d2] = fine[Math.min(i + 1, fine.length - 1)], [s1, d1] = fine[Math.max(i - 1, 0)];
    const a = F.xz(s, d), b = F.xz(s2, d2), c = F.xz(s1, d1); let tx = b[0] - c[0], tz = b[1] - c[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i > 0) { const q = F.xz(...fine[i - 1]); acc += Math.hypot(a[0] - q[0], a[1] - q[1]); }
    const ry = townRoadY(F, s, d, w), yb = ry - 1.5;
    for (const [e, yy, u] of [[-w / 2 - 1.0, yb, 0], [-w / 2, ry, 0], [w / 2, ry, 1], [w / 2 + 1.0, yb, 1]]) {
      pos.push(a[0] - tz * e, yy, a[1] + tx * e); uv.push(u, acc / 8);
    }
  }
  for (let i = 0; i < fine.length - 1; i++) {
    const a = i * 4;
    idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
    idx.push(a + 1, a + 5, a + 2, a + 2, a + 5, a + 6);
    idx.push(a + 2, a + 6, a + 3, a + 3, a + 6, a + 7);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = -1; group.add(m);
  if (mat.side !== THREE.DoubleSide) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
}
const rectFp = (F, s, d, len, dep, rot = 0) => { // rectangle in track space centred at (s,d)
  const out = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const ls = (a * len) / 2, ld = (b * dep) / 2; out.push(F.xz(s + ls * Math.cos(rot) - ld * Math.sin(rot), d + ls * Math.sin(rot) + ld * Math.cos(rot))); } return out;
};

/* ---------------- procedural station town ---------------- */
// Streets parallel and perpendicular to the line, shopfronts on the station road, residential blocks behind,
// industry on the outskirts, a railway colony, goods shed, school, hospital, temple/gurdwara, water tower,
// forecourt parking with autos and cars, street trees and people.
let CITY_TILE = 280;
export function* buildTown(world, st, roadMat) {
  CITY_TILE = world.lite ? 700 : 280; // phones: fewer, larger merged tiles (fewer objects to cull and draw)
  CITY_DETAIL = Math.min(1.3, (world.gfx && world.gfx.veg) || 1) * (world.lite ? 0.6 : 1); // phones: fewer rooftop tanks, dishes and AC units
  const region = world.region === 'grand' ? (st.region || dominantRegionAt(world.route, st.s)) : world.region, P = world.path, F = frame(P, world.ground), r = rng(st.index * 7907 + 11), g = new THREE.Group(), B = new CityBatch();
  const identity = getStationIdentity(st);
  const size = st.size === 'major' ? 1 : st.size === 'medium' ? 0.6 : 0.25;
  const tk = { mobile: 0.55, low: 0.75 }[world.gfx && world.gfx.preset] || 1; // phones / Low: a smaller town around each station
  const dens = identity && identity.id !== 'generic' ? identity.urbanDensity : 1;
  const bench = hillBench(world.route,st);
  const halfS = Math.min(bench?.half ?? Infinity, (160 + 520 * size * Math.min(1.25, dens)) * tk);
  const maxD = bench ? bench.width : Math.max(90 + 430 * size * Math.min(1.25, dens) * tk, (st.rightMax || 9.5) + 90), pal = (identity && identity.buildingPalette) || PAINT[region] || PAINT.punjab;
  const R0 = Math.max(30, (st.rightMax || 9.5) + 22); // right-hand town street beyond the station's tracks and platforms
  const zones = []; g.userData.zones = zones;
  const ok = (s, d, rad = 6) => { if (s < 20 || s > P.length - 20) return false; if (coastalShoreDist(world.route, region, s, d, world.layout && world.layout.stations) > -52) return false; for (const br of world.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + rad + 10) return false; for (const t of world.route.tunnels || []) if (s > t.s0 - 30 && s < t.s1 + 30) return false; return true; };
  // streets trimmed cleanly to perimeter intersections + paved station forecourt plaza (no dangling road stubs)
  const parallel = [], cross = [];
  g.userData.turns=new Set(); g.userData.centerS=st.s; g.userData.activity=size*identity.plan.busy;
  for (const side of [-1, 1]) { const d0 = side < 0 ? 46 : R0; for (let d = d0; d < maxD - (bench ? 21 : 0); d += bench ? 46 : 58 + r() * 20) { if (coastalShoreDist(world.route, region, st.s, side * d, world.layout && world.layout.stations) > -62) break; parallel.push([side, d]); } }
  for (let s = st.s - halfS; s <= st.s + halfS; s += 70 + r() * 40) cross.push(s);
  const sMinR = cross[0], sMaxR = cross[cross.length - 1];
  for (const side of [-1, 1]) {
    const d0 = side < 0 ? 46 : R0, dsSide = parallel.filter((p) => p[0] === side).map((p) => p[1]);
    const dEnd = dsSide.length ? dsSide[dsSide.length - 1] : d0 + 60;
    zones.push({ s0: sMinR, s1: sMaxR, d0: side < 0 ? -dEnd - 12 : d0 - 8, d1: side < 0 ? -d0 + 8 : dEnd + 12 });
  }
  if (!bench) g.add(urbanGround(F, st, halfS, maxD, region));
  // Paved station forecourt parking apron between station facade (-27) and main station road (-46)
  {
    const fS0 = st.s - 34, fS1 = st.s + 34, fY = Math.max(F.y(fS0, -35), F.y(st.s, -35), F.y(fS1, -35), F.y(st.s, -42)) + 0.16;
    const pMat = new THREE.MeshStandardMaterial({ color: 0x5c5d60, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); pMat.userData.own = true;
    const c00 = F.xz(fS0, -27.5), c10 = F.xz(fS1, -27.5), c11 = F.xz(fS1, -43.5), c01 = F.xz(fS0, -43.5);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute([
      c00[0], fY, c00[1], c10[0], fY, c10[1], c11[0], fY, c11[1],
      c00[0], fY, c00[1], c11[0], fY, c11[1], c01[0], fY, c01[1],
    ], 3)); pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, pMat); pm.receiveShadow = true; pm.renderOrder = -1; g.add(pm);
    g.userData.plazaY = fY;
  }
  for (const [side, d] of parallel) { const pts = []; for (let s = sMinR - 3; s < sMaxR + 3; s += 8) pts.push([s, side * d]); pts.push([sMaxR+3,side*d]); ribbon(F, pts, d === parallel[0][1] || d < 50 ? 9 : 6.5, roadMat, g); }
  g.userData.walk = parallel.flatMap(([side, d]) => { const w = d === parallel[0][1] || d < 50 ? 9 : 6.5; return [[sMinR, sMaxR, side * (d - w / 2 - 1.3)], [sMinR, sMaxR, side * (d + w / 2 + 1.3)]]; });
  for (const s of cross) if (ok(s, 0)) for (const side of [-1, 1]) {
    const d0 = side < 0 ? 46 : R0, dsSide = parallel.filter((p) => p[0] === side).map((p) => p[1]);
    const dEnd = dsSide.length ? dsSide[dsSide.length - 1] : d0;
    const pts = []; for (let d = d0; d <= dEnd + 0.01; d += 8) { if (coastalShoreDist(world.route, region, s, side * d, world.layout && world.layout.stations) > -52) break; pts.push([s, side * d]); }
    if (pts.length && dEnd > d0 && Math.abs(pts.at(-1)[1]) < dEnd && ok(s,side*dEnd)) pts.push([s,side*dEnd]);
    if (pts.length >= 2) {
      ribbon(F, pts, 6, roadMat, g);
      if(dsSide.length>=2 && Math.abs(pts.at(-1)[1])>=dsSide[1]) g.userData.turns.add(s);
    }
  }
  yield;
  // Paved paths and drainage along station approaches. Leave the cross streets clear.
  const street = new Batch();
  const slab = (s,d,y,len,h,w,color) => {
    const [x,z] = F.xz(s,d);
    street.add(box(len,h,w),streetPaint,x,y,z,0,-F.head(s),0,1,1,1,C(color));
  };
  for (const side of [-1,1]) {
    const d = side<0 ? -46 : R0, w = Math.abs(d)<50 ? 9 : 6.5;
    if (!parallel.some(([sign,dist])=>sign===side && dist===Math.abs(d))) continue;
    for (let i=1; i<cross.length; i++) {
      const start=cross[i-1]+4, end=cross[i]-4, count=Math.ceil((end-start)/6), step=(end-start)/count;
      for (let k=0;k<count;k++) {
        const s=start+(k+.5)*step;
        if (!ok(s,d) || Math.abs(s-st.s)> (world.lite ? 155 : 320)) continue;
        const y=townRoadY(F,s,d,w);
        for (const dir of [-1,1]) {
          const curb=d+dir*(w/2+.12);
          if (side<0 && dir>0 && Math.abs(s-st.s)<36) continue;
          slab(s,curb+dir*.92,y-.09,step+.04,.39,1.75,'#a69b89');
          slab(s,curb,y+.025,step,.23,.24,k%2?'#353533':'#d5b559');
          if (k%3===0) slab(s,curb-dir*.32,y+.026,.78,.045,.32,'#303134');
        }
      }
    }
    if (size>=.6) for (const sj of cross) if (ok(sj,d) && Math.abs(sj-st.s)<225) {
      for(let k=-4;k<=4;k++) slab(sj+5,d+k*.92,townRoadY(F,sj+5,d,w)+.025,2.2,.025,.44,'#d1cdbb');
    }
  }
  // plots along every street frontage
  const peds = [], parked = [];
  let built = 0;
  for (const side of [-1, 1]) {
    const ds = parallel.filter((p) => p[0] === side).map((p) => p[1]);
    for (let bi = 0; bi < ds.length; bi++) {
      const dStreet = ds[bi], dNext = ds[bi + 1] ?? dStreet + 60;
      for (let k = 0; k < cross.length - 1; k++) {
        const sa = cross[k] + 5, sb = cross[k + 1] - 5;
        for (const face of [1, -1]) {           // plots facing this street (outer) and the next street (inner)
          const dBase = face > 0 ? dStreet + 7.5 : dNext - 7.5; if (face < 0 && !ds[bi + 1]) continue;
          let s = sa;
          while (s < sb - 6) {
            const front = Math.min(sb - s, 7 + r() * 9), depth = Math.min(bench ? 11 : 22, (dNext - dStreet) / 2 - 8) * (0.7 + r() * 0.3);
            const sc = s + front / 2, dc = dBase + face * depth / 2;
            if (!ok(sc, side * dc)) { s += front; continue; }
            const near = clamp(1 - Math.abs(sc - st.s) / halfS, 0, 1), mainRoad = bi === 0 && face > 0;
            const zone = dStreet > maxD * 0.8 && r() < 0.5 ? 'industrial' : mainRoad && r() < 0.85 ? 'commercial' : 'res';
            let floors = Math.max(1, Math.round((1 + r() * 2.2) * (0.5 + 0.5 * size) * (0.7 + near * 0.6)));
            const hiRate = identity && identity.id !== 'generic' ? identity.highriseRate : (region === 'ghats' ? 0.07 : region === 'punjab' ? 0.012 : 0.006);
            if (region === 'himalaya' || region === 'kashmir') floors = Math.min(4, floors + (mainRoad && size >= 0.7 && r() < 0.45 ? 1 : 0));
            else if (size >= 1 && zone === 'res' && dStreet > 110 && r() < hiRate) floors = 7 + Math.floor(r() * (hiRate > 0.12 ? 12 : 6));
            if (zone === 'industrial') floors = 1;
            const style = pickStyle(region, zone === 'res' ? 'res' : zone, r, floors);
            const h = zone === 'industrial' ? 7 + r() * 4 : GF + (floors - 1) * FLOOR + 0.2, len = front - 1.2, dep = depth;
            const fp = rectFp(F, sc, side * dc, len, dep);
            const levels = [[-1,-1],[1,1],[1,-1],[-1,1],[0,0]].map(([a,b]) => F.y(sc+a*len/2,side*dc+b*dep/2));
            const low = Math.min(...levels), base = Math.max(...levels)+.08;
            const onRoad = bench && world.route.roads.some(([a,b,d]) => sc>a-10 && sc<b+10 && Math.abs(side*dc-d)<dep/2+6);
            if (base-low > 2.35 || onRoad || (bench && (r()<.28 || dc+dep/2>bench.width))) { s+=front; continue; }
            if (base-low > .3 || bench) {
              const ht = base-low+.65;
              slab(sc,side*dc,base-ht/2,len+.25,ht,dep+.25,'#716e68');
            }
            const roof = (identity && identity.roofMode && zone !== 'industrial' && floors <= 4)
              ? (identity.roofMode === 'tile' && r() < 0.65 ? 'tile' : identity.roofMode === 'snowgable' ? 'snowgable' : 'flat')
              : (region === 'himalaya' || region === 'kashmir') ? (zone === 'industrial' ? 'tile' : 'snowgable') : region === 'foothill' ? 'tile' : ((region === 'ghats' || region === 'konkan' || region === 'kerala' || region === 'assam') && style === 'house' && r() < 0.72 ? 'tile' : 'flat');
            B.building(fp, base, h, style, C(style === 'commercial' && r() < 0.32 ? '#e9e3d7' : pal[Math.floor(r() * pal.length)]).multiplyScalar(.79+.19*Math.cos(sc*3.3)**2), { roof, rnd: r, details: dStreet < (world.lite ? 96 : 185) });
            if (mainRoad && r() < 0.5) peds.push([sc + (r() - 0.5) * 4, side * (dStreet + 5.55)]);
            s += front; built++;
            if (built % 40 === 0) yield;
          }
        }
      }
    }
  }
  yield;
  // landmarks: worship, school, hospital, water tower, railway colony, goods shed
  const place = (dMin, dMax, side) => { for (let k = 0; k < 30; k++) { const s = st.s + (r() - 0.5) * halfS * 1.6, d = side * (dMin + r() * (dMax - dMin)); if (ok(s, d, 20)) return [s, d]; } return null; };
  const colonySide = 1;
  if (!bench && size >= 0.5) {
    // railway colony: rows of identical two-storey quarters near the line, cream with maroon trim
    const c0 = st.s + (st.platLen || 300) / 2 + 40, hRoof = region === 'himalaya' ? 'snowgable' : 'flat', hStyle = region === 'himalaya' ? 'chalet' : 'house';
    for (let row = 0; row < 3; row++) for (let k = 0; k < 6; k++) { const s = c0 + k * 16, d = colonySide * ((colonySide > 0 ? R0 + 10 : 40) + row * 22); if (!ok(s, d)) continue; const fp = rectFp(F, s, d, 12, 9); B.building(fp, F.y(s, d), GF + FLOOR, hStyle, C('#efe0b2'), { roof: hRoof, rnd: r }); }
    // goods shed beside the station: long shed with a sloped roof and loading platform
    const gs = st.s - (st.platLen || 300) / 2 - 90, gd = Math.max(32, (st.rightMax || 9.5) + 11);
    if (ok(gs, gd)) { const fp = rectFp(F, gs, gd, 70, 14); B.building(fp, F.y(gs, gd), 7, 'industrial', C('#c9c4b8'), { roof: region === 'himalaya' ? 'snowgable' : 'tile', rnd: r, details: false }); const pf = rectFp(F, gs, gd - 9, 70, 4); B.building(pf, F.y(gs, gd - 9) - 0.2, 1.2, 'industrial', C('#9e9a90'), { rnd: r, details: false }); }
  }
  const lm = [];
  if (!bench) for (const [kind, n] of [['worship', size >= 0.5 ? 2 : 1], ['school', size >= 0.5 ? 1 : 0], ['hospital', size >= 1 ? 1 : 0], ['tower', size >= 0.5 ? 1 : 0]]) for (let i = 0; i < n; i++) { const p = place(70, maxD - 20, r() < 0.5 ? -1 : 1); if (p) lm.push([kind, ...p]); }
  for (const [kind, s, d] of lm) {
    const y = F.y(s, d), lmRoof = region === 'himalaya' ? 'snowgable' : 'flat';
    if (kind === 'school') { B.building(rectFp(F, s, d, 40, 12), y, GF + 2 * FLOOR, region === 'himalaya' ? 'hilltown' : 'house', C('#f2d7a0'), { roof: lmRoof, rnd: r }); B.building(rectFp(F, s - 14, d + Math.sign(d) * 16, 12, 22), y, GF + FLOOR, region === 'himalaya' ? 'chalet' : 'house', C('#f2d7a0'), { roof: lmRoof, rnd: r }); }
    else if (kind === 'hospital') B.building(rectFp(F, s, d, 34, 18), y, GF + (region === 'himalaya' ? 2 : 4) * FLOOR, region === 'himalaya' ? 'hilltown' : 'apartment', C('#f6f6f4'), { roof: lmRoof, rnd: r });
    else if (kind === 'tower') { const [x, z] = F.xz(s, d); const tg = new THREE.Group(); tg.position.set(x, y, z); const m = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.9 }); m.userData.own = true; for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2, c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 18, 8), m); c.position.set(Math.cos(a) * 4, 9, Math.sin(a) * 4); c.castShadow = true; tg.add(c); } const t = new THREE.Mesh(new THREE.CylinderGeometry(6, 5, 6, 20), m); t.position.y = 21; t.castShadow = true; tg.add(t); const cap = new THREE.Mesh(new THREE.ConeGeometry(6.2, 1.6, 20), m); cap.position.y = 24.8; tg.add(cap); g.add(tg); }
    else {
      // worship: gurdwara (Punjab, white with gold domes), temple with shikhara elsewhere
      const [x, z] = F.xz(s, d), wg = new THREE.Group(); wg.position.set(x, y, z); wg.rotation.y = -F.head(s);
      const white = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.6 }), gold = new THREE.MeshStandardMaterial({ color: 0xd8a93a, roughness: 0.25, metalness: 0.9 }), saff = new THREE.MeshStandardMaterial({ color: 0xff8a1e, side: THREE.DoubleSide });
      for (const m of [white, gold, saff]) m.userData.own = true;
      const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = true; o.receiveShadow = true; wg.add(o); };
      if (region === 'punjab') { add(new THREE.BoxGeometry(16, 7, 16), white, 0, 3.5, 0); add(new THREE.SphereGeometry(4, 20, 12, 0, PI * 2, 0, PI / 2), gold, 0, 7, 0); add(new THREE.ConeGeometry(0.5, 2.5, 10), gold, 0, 11.6, 0); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { add(new THREE.CylinderGeometry(0.9, 0.9, 2, 10), white, a * 7, 8, b * 7); add(new THREE.SphereGeometry(1.1, 12, 8, 0, PI * 2, 0, PI / 2), gold, a * 7, 9, b * 7); } add(new THREE.CylinderGeometry(0.08, 0.08, 14, 6), gold, 10, 7, 0); add(new THREE.PlaneGeometry(1.6, 1.0), saff, 10.8, 13.4, 0); }
      else { add(new THREE.BoxGeometry(10, 5, 10), white, 0, 2.5, 0); for (let t = 0; t < 6; t++) add(new THREE.CylinderGeometry(3.6 - t * 0.55, 4.0 - t * 0.55, 1.6, 8), t % 2 ? white : new THREE.MeshStandardMaterial({ color: 0xf0c27a }), 0, 5.8 + t * 1.5, 0); add(new THREE.ConeGeometry(0.6, 1.8, 8), gold, 0, 15.2, 0); add(new THREE.CylinderGeometry(0.05, 0.05, 4, 5), gold, 0.8, 16, 0); add(new THREE.PlaneGeometry(1.0, 0.6), saff, 1.3, 17.6, 0); }
      g.add(wg);
    }
  }
  yield;
  // forecourt parking with autos and cars on paved station plaza (track side -1)
  const PT = ['auto', 'auto', 'hatch', 'compact', 'bike', 'bike', 'scooter', 'scooter', 'sedan', 'suv', 'erick', 'cycle'];
  const fyP = g.userData.plazaY ?? F.y(st.s, -35);
  for (const side of [-1,1]) for(let k=0;k<Math.round(4+5*size);k++) {
    const s=st.s+side*(7.5+2.75*k);
    parked.push([s,-38.8,r(),fyP+.03]);
    slab(s-side*1.37,-38.8,fyP+.02,.09,.03,4.6,'#e2dacc');
  }
  street.build(g,{cast:false});
  const pl = [];
  for (const [s, d, q, py] of parked) { const type = PT[Math.floor(q * PT.length)], [x, z] = F.xz(s, d), two = type === 'bike' || type === 'scooter' || type === 'cycle'; pl.push({ type, x, y: py ?? (F.y(s, d) + 0.12), z, yaw: -F.head(s) + (r() < 0.5 ? 0 : PI) + (!two && d < -28 && d > -43 ? PI / 2 : two ? PI / 2 + (r() - 0.5) * 0.3 : 0), paint: paintFor(type, r) }); }
  if (pl.length) g.add(parkedFleet(pl, region));
  // traffic lights at the busiest junctions near the station, and the street lanes the traffic follows
  g.userData.roads = parallel.map(([side, d]) => [sMinR, sMaxR, side * d, d === parallel[0][1] || d < 50 ? 9 : 6.5]);
  g.userData.junctions = cross.filter((s) => (!bench || g.userData.turns.has(s)) && ok(s, 0) && Math.abs(s - st.s) < 300);
  if (size >= 0.6 && g.userData.junctions.length) {
    const red = new THREE.MeshStandardMaterial({ color: 0x3a0806, emissive: 0xff2010, emissiveIntensity: 0 }), amber = new THREE.MeshStandardMaterial({ color: 0x3a2a06, emissive: 0xffa010, emissiveIntensity: 0 }), green = new THREE.MeshStandardMaterial({ color: 0x063a12, emissive: 0x20ff60, emissiveIntensity: 3 });
    for (const m of [red, amber, green]) m.userData.own = true;
    g.userData.sig = { red, amber, green }; g.userData.sigOff = r() * 28;
    const pole = new THREE.MeshStandardMaterial({ color: 0x3c3f44, roughness: 0.6, metalness: 0.5 }), house = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 });
    pole.userData.own = house.userData.own = true;
    for (const sj of g.userData.junctions) for (const side of [-1, 1]) { const d0 = side < 0 ? 46 : R0, dd = side * (d0 + 6), [x, z] = F.xz(sj, dd), y = F.y(sj, dd), f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = -F.head(sj);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 10), pole); p.position.y = 2.1; f.add(p);
      for (const dir of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, 0.3), house); h.position.set(dir * 0.22, 3.7, 0); f.add(h); [red, amber, green].forEach((m, k) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), m); l.position.set(dir * 0.37, 3.97 - k * 0.27, 0); f.add(l); }); }
      f.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(f); }
  }
  // street trees
  initTrees(); const trees = []; for (const [side, d] of parallel.filter(([side,d])=>d===(side<0?46:R0))) for (let s = sMinR + 10; s < sMaxR - 10; s += 18 + r() * 20) if (ok(s, side * d) && !cross.some(j=>Math.abs(j-s)<6) && (side>0 || Math.abs(s-st.s)>40) && r() < .73) trees.push([s, side * (d - 6.35)]);
  if(st.code==='GHY'||st.id==='GHY'){
    const palms=treeMesh('palm',2),matrix=new THREE.Matrix4();
    for(const [i,ds] of [-17,17].entries()){
      const [x,z]=F.xz(st.s+ds,-35);
      matrix.makeRotationY(i*2.5).setPosition(x,fyP,z);palms.setMatrixAt(i,matrix);
    }
    palms.computeBoundingSphere();g.add(palms);
  }
  if (trees.length) { const stTree = (identity && identity.streetTree) || (region === 'rajasthan' ? 'neem' : region === 'ghats' ? 'mango' : (region === 'konkan' || region === 'kerala' || region === 'coastal_tn' || region === 'coastal_ap') ? 'palm' : region === 'assam' ? 'bamboo' : (region === 'himalaya' || region === 'kashmir') ? 'snowpine' : region === 'foothill' ? 'pine' : 'neem'); const im = treeMesh(stTree, trees.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(); trees.forEach(([s, d], i) => { const [x, z] = F.xz(s, d), k = 0.6 + r() * 0.3; q.setFromEuler(new THREE.Euler(0, r() * 6, 0)); m4.compose(new V3(x, F.y(s, d), z), q, new V3(k, k, k)); im.setMatrixAt(i, m4); }); im.computeBoundingSphere(); g.add(im); }
  // people on the station road
  const people = [], put = (kind, s, d, mode, yaw) => { const [x, z] = F.xz(s, d), onPlaza = d < -27.5 && d > -43.5 && Math.abs(s - st.s) < 34; people.push({ kind, x, y: onPlaza ? fyP : F.y(s, d), z, yaw, mode, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); };
  for (const [s, d] of peds) { if (Math.abs(d) < 22) continue; const m = r(); if (m < 0.35) { const a = r() * PI * 2; put(personKind(r, region, 'street'), s + Math.cos(a) * 0.55, d + Math.sin(a) * 0.55, MODE.talk, -F.head(s) - a + PI); put(personKind(r, region, 'street'), s - Math.cos(a) * 0.55, d - Math.sin(a) * 0.55, MODE.talk, -F.head(s) - a); } else put(personKind(r, region, 'street'), s, d, m < 0.8 ? MODE.idle : MODE.sit, r() * 6); }
  for (const k of new Set(people.map((p) => p.kind))) g.add(crowd(k, people.filter((p) => p.kind === k), { lod: true, far: 70 }));
  yield;
  B.build(g);
  return g;
}

/* ---------------- OpenStreetMap import ---------------- */
// Parses an .osm (XML) export or an OSM-derived GeoJSON file into plain features with lat/lon geometry.
export function parseOSM(text) {
  const out = { buildings: [], roads: [], water: [], waterways: [], rails: [] };
  const tagKind = (t) => {
    if (t.building && t.building !== 'no') return 'building';
    if (t.highway && /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road)(_link)?$/.test(t.highway)) return 'road';
    if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.water) return 'water';
    if (t.waterway && /river|canal|stream|drain/.test(t.waterway)) return 'waterway';
    if (t.railway === 'rail') return 'rail';
    return null;
  };
  const push = (t, coords) => {
    const k = tagKind(t); if (!k || coords.length < 2) return;
    if (k === 'building') out.buildings.push({ c: coords, h: +t.height || 0, lv: +t['building:levels'] || 0, type: t.building, name: t.name || '' });
    else if (k === 'road') out.roads.push({ c: coords, cls: t.highway, lanes: +t.lanes || 0 });
    else if (k === 'water') out.water.push({ c: coords });
    else if (k === 'waterway') out.waterways.push({ c: coords, cls: t.waterway });
    else out.rails.push({ c: coords });
  };
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{')) {
    const gj = JSON.parse(text);
    for (const f of gj.features || []) {
      const t = f.properties || {}, gm = f.geometry; if (!gm) continue;
      const fix = (ring) => ring.map(([lon, lat]) => [lat, lon]);
      if (gm.type === 'Polygon') push(t, fix(gm.coordinates[0])); else if (gm.type === 'MultiPolygon') for (const p of gm.coordinates) push(t, fix(p[0])); else if (gm.type === 'LineString') push(t, fix(gm.coordinates)); else if (gm.type === 'MultiLineString') for (const l of gm.coordinates) push(t, fix(l));
    }
  } else {
    const doc = new DOMParser().parseFromString(text, 'application/xml'); if (doc.querySelector('parsererror')) throw new Error('Not a valid .osm file');
    const nodes = new Map(); for (const n of doc.getElementsByTagName('node')) nodes.set(n.getAttribute('id'), [+n.getAttribute('lat'), +n.getAttribute('lon')]);
    const ways = new Map();
    for (const w of doc.getElementsByTagName('way')) { const t = {}; for (const tg of w.getElementsByTagName('tag')) t[tg.getAttribute('k')] = tg.getAttribute('v'); const c = []; for (const nd of w.getElementsByTagName('nd')) { const p = nodes.get(nd.getAttribute('ref')); if (p) c.push(p); } ways.set(w.getAttribute('id'), c); push(t, c); }
    for (const rel of doc.getElementsByTagName('relation')) { const t = {}; for (const tg of rel.getElementsByTagName('tag')) t[tg.getAttribute('k')] = tg.getAttribute('v'); if (t.type !== 'multipolygon') continue; for (const m of rel.getElementsByTagName('member')) if (m.getAttribute('type') === 'way' && m.getAttribute('role') === 'outer') { const c = ways.get(m.getAttribute('ref')); if (c) push(t, c); } }
  }
  let lat = 0, lon = 0, n = 0; for (const b of [...out.buildings, ...out.roads]) for (const [a, o] of b.c) { lat += a; lon += o; n++; }
  out.center = n ? { lat: lat / n, lon: lon / n } : null;
  return out;
}
// Which route station is a parsed file for? (nearest, within 6 km)
export function matchStation(data, routes) {
  if (!data.center) return null; let best = null;
  for (const R of routes) for (const st of R.stations) { const g = STATION_GEO[st.id]; if (!g) continue; const [e, n] = enu(data.center.lat, data.center.lon, g.lat, g.lon), dkm = Math.hypot(e, n) / 1000; if (dkm < 6 && (!best || dkm < best.dkm)) best = { route: R.id, station: st.id, name: st.name, dkm }; }
  return best;
}
// IndexedDB store for imported map data (one record per station)
const DB = 'irtuj-osm';
function db() { return new Promise((res, rej) => { try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('st'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } }); }
export async function osmSave(key, data) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('st', 'readwrite'); tx.objectStore('st').put(data, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
export async function osmLoad(key) { try { const d = await db(); return await new Promise((res) => { const q = d.transaction('st').objectStore('st').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } }
export async function osmDelete(key) { const d = await db(); return new Promise((res) => { const tx = d.transaction('st', 'readwrite'); tx.objectStore('st').delete(key); tx.oncomplete = () => res(); }); }
export async function osmKeys() { try { const d = await db(); return await new Promise((res) => { const q = d.transaction('st').objectStore('st').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); } catch (e) { return []; } }

// Builds the imported OSM features around one station. The map is projected to local metres, rotated so the
// real railway line through the station lines up with the game's track, and trimmed to ~1 km. Features that
// would overlap the track corridor or the station platforms are left out; missing heights are estimated
// from building:levels or the building type (marked as estimated).
export function* buildOSM(world, st, data, roadMat) {
  CITY_DETAIL = Math.min(1.3, (world.gfx && world.gfx.veg) || 1) * (world.lite ? 0.6 : 1); // phones: fewer rooftop tanks, dishes and AC units
  const geo = STATION_GEO[st.id]; if (!geo) return null;
  const P = world.path, F = frame(P, world.ground), g = new THREE.Group(), B = new CityBatch(), r = rng(7);
  const ll = (lat, lon) => enu(lat, lon, geo.lat, geo.lon);
  // real rail bearing at the station (east = 0, counter-clockwise), from the nearest imported rail segment
  let realAng = null, best = 1e9;
  for (const w of data.rails) for (let i = 0; i < w.c.length - 1; i++) { const a = ll(...w.c[i]), b = ll(...w.c[i + 1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dd = Math.hypot(mx, my); if (dd < best && Math.hypot(b[0] - a[0], b[1] - a[1]) > 5) { best = dd; realAng = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const sts = world.layout.stations, nxt = sts[st.index + 1] || sts[st.index - 1], ng = nxt && STATION_GEO[nxt.id], sgn = sts[st.index + 1] ? 1 : -1;
  const toward = ng ? Math.atan2(...(() => { const v = ll(ng.lat, ng.lon); return [v[1] * sgn, v[0] * sgn]; })()) : 0;
  if (realAng == null) realAng = toward; else { const a2 = realAng + PI, dA = (x) => Math.abs(Math.atan2(Math.sin(x - toward), Math.cos(x - toward))); if (dA(a2) < dA(realAng)) realAng = a2; }
  const p0 = P.at(st.s, {}), gameAng = -p0.h, rot = gameAng - realAng, cr = Math.cos(rot), sr = Math.sin(rot);
  const toWorld = (lat, lon) => { const [e, n] = ll(lat, lon), x = e * cr - n * sr, nz = e * sr + n * cr; return [p0.x + x, p0.z - nz]; };
  // track-space (s,d) of a world point, by projecting onto the nearby line
  const sd = (x, z) => { let bs = st.s, bd = 1e9; for (let s = st.s - 1300; s <= st.s + 1300; s += 25) { if (s < 0 || s > P.length - 1) continue; const q = P.at(s, {}), dd = (x - q.x) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; bs = s; } } for (let s = bs - 25; s <= bs + 25; s += 2.5) { if (s < 0 || s > P.length - 1) continue; const q = P.at(s, {}), dd = (x - q.x) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; bs = s; } } const q = P.at(bs, {}); return [bs, -(x - q.x) * Math.sin(q.h) + (z - q.z) * Math.cos(q.h)]; };
  const bench = hillBench(world.route,st);
  if (!bench) g.add(urbanGround(F, st, 900, 650, world.region, 26));
  const R = 1100, keep = (s, d) => Math.abs(s - st.s) < R && Math.abs(d) > (s > st.s0 - 30 && s < st.s1 + 30 ? 42 : 24) && !world.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 20);
  const est = { apartments: 18, residential: 9, house: 6.5, detached: 6.5, commercial: 12, retail: 8, office: 15, industrial: 9, warehouse: 9, school: 10, hospital: 16, temple: 11, church: 12, mosque: 12, train_station: 10, yes: 0 };
  let n = 0, nEst = 0;
  const osmReg = world.region === 'grand' ? (st.region || dominantRegionAt(world.route, st.s)) : world.region;
  const osmPal = PAINT[osmReg] || PAINT.punjab;
  const osmStyleReg = osmReg === 'foothill' ? 'foothill' : osmReg;
  for (const b of data.buildings) {
    const fp = b.c.map(([a, o]) => toWorld(a, o)); if (fp.length > 3 && fp[0][0] === fp[fp.length - 1][0] && fp[0][1] === fp[fp.length - 1][1]) fp.pop(); if (fp.length < 3) continue;
    const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length, cz = fp.reduce((s, p) => s + p[1], 0) / fp.length, [s, d] = sd(cx, cz);
    if (!keep(s, d)) continue;
    let h = b.h || (b.lv ? b.lv * FLOOR + 0.6 : 0); if (!h) { h = est[b.type] || 6 + r() * 6; nEst++; }
    const floors = Math.max(1, Math.round(h / FLOOR)), type = b.type;
    const style = /commercial|retail|office|supermarket|kiosk/.test(type) ? 'commercial' : /industrial|warehouse|factory|shed/.test(type) ? 'industrial' : pickStyle(osmStyleReg, 'res', r, floors);
    const levels = fp.map(([x,z]) => world.ground.height(...sd(x,z)));
    const low=Math.min(...levels), high=Math.max(...levels);
    if (bench && high-low>.38) continue;
    const base = bench ? high : low;
    B.building(fp, base, h, style, C(osmPal[Math.floor(r() * osmPal.length)]), { rnd: r });
    if (++n % 60 === 0) yield;
  }
  const W = { motorway: 14, trunk: 12, primary: 10, secondary: 8.5, tertiary: 7, residential: 5.5, unclassified: 5.5, living_street: 4.5, service: 3.5, road: 5 };
  for (const rd of data.roads) {
    let pts=[];
    const flush = () => {
      if (pts.length>=2) ribbon(F,pts,W[rd.cls.replace('_link','')] || 5,roadMat,g);
      pts=[];
    };
    for (const [a,o] of rd.c) {
      const [s,d]=sd(...toWorld(a,o));
      if (Math.abs(s-st.s)>=(bench?.half ?? R) || Math.abs(d)<=10 || (bench && Math.abs(d)>bench.width)) { flush(); continue; }
      if (pts.length && Math.sign(pts.at(-1)[1])!==Math.sign(d)) flush();
      pts.push([s,d]);
    }
    flush();
  }
  const water = waterMaterial(0x2c5052);
  for (const wa of data.water) { const fp = wa.c.map(([a, o]) => toWorld(a, o)); const c = fp.reduce((s, p) => [s[0] + p[0] / fp.length, s[1] + p[1] / fp.length], [0, 0]), [s, d] = sd(...c); if (!keep(s, d)) continue; const tris = THREE.ShapeUtils.triangulateShape(fp.map(([x, z]) => new THREE.Vector2(x, z)), []), pos = [], y = world.ground.height(s, d) + 0.15; for (const t of tris) for (const k of t) pos.push(fp[k][0], y, fp[k][1]); const geo2 = new THREE.BufferGeometry(); geo2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo2.computeVertexNormals(); const nm = geo2.attributes.normal; for (let i = 0; i < nm.count; i++) nm.setXYZ(i, 0, 1, 0); const uv = new Float32Array(pos.length / 3 * 2); geo2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.add(new THREE.Mesh(geo2, water)); }
  for (const ww of data.waterways) { const pts = ww.c.map(([a, o]) => sd(...toWorld(a, o))).filter(([s, d]) => Math.abs(s - st.s) < R && Math.abs(d) > 14); if (pts.length >= 2) ribbon(F, pts, ww.cls === 'river' ? 24 : ww.cls === 'canal' ? 10 : 4, water, g); }
  yield;
  B.build(g);
  g.userData.stats = { buildings: n, estimated: nEst, roads: data.roads.length };
  g.userData.zones = [{ s0: st.s - R, s1: st.s + R, d0: -R, d1: R }];
  return g;
}
