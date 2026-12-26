// Shared helpers: batching, geometry builders, noise, canvas textures, decals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE };
export const V3 = THREE.Vector3, V2 = THREE.Vector2, PI = Math.PI;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mm = (v) => v / 1000; // millimetre -> metre conversion layer

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
export function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise2(x * f + i * 17.3, y * f - i * 9.1); f *= 2.03; a *= 0.5; } return s; }

/* -------- batching: merges many parts per material into one mesh -------- */
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(), _p = new V3();
const WHITE = new THREE.Color(1, 1, 1);
export class Batch {
  constructor() { this.map = new Map(); }
  add(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, color) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m4.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.addM(geo, m, _m4, color);
  }
  addM(geo, m, matrix, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!m.vertexColors && g.attributes.color) g.deleteAttribute('color');
    if (m.vertexColors && !g.attributes.color) {
      const n = g.attributes.position.count, c = new Float32Array(n * 3), col = color || WHITE;
      for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {}; g.clearGroups();
    g.applyMatrix4(matrix);
    if (!this.map.has(m)) this.map.set(m, []);
    this.map.get(m).push(g);
  }
  rod(a, b, r, m, seg = 8, color) {
    const d = new V3().subVectors(b, a), len = d.length();
    if (len < 1e-5) return;
    _q.setFromUnitVectors(new V3(0, 1, 0), d.normalize());
    _m4.compose(new V3().addVectors(a, b).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
    this.addM(cylCached(r, len, seg), m, _m4, color);
  }
  get empty() { return this.map.size === 0; }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [m, list] of this.map) {
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      parent.add(mesh); out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}
const cylCache = new Map();
function cylCached(r, len, seg) { return new THREE.CylinderGeometry(r, r, len, seg); }

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r, h, s = 16, r2 = r, open = false) => new THREE.CylinderGeometry(r, r2, h, s, 1, open);
export function boxUV(w, h, d, tile = 3) { // box with world-scaled UVs so wall textures tile
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const sx = nx > 0.5 ? d : w, sy = ny > 0.5 ? d : h;
    uv.setXY(i, uv.getX(i) * sx / tile, uv.getY(i) * sy / tile);
  }
  return g;
}
export function rrect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export const panel = (w, h, r) => new THREE.ShapeGeometry(rrect(w, h, r), 6);
export function frameGeo(w, h, r, t, depth) {
  const s = rrect(w, h, r); s.holes.push(rrect(w - 2 * t, h - 2 * t, Math.max(0.005, r - t)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 });
}
export function shapeFrom(pts) { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; }
export function extrude(pts, depth, bevel = 0.012) {
  return new THREE.ExtrudeGeometry(shapeFrom(pts), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 });
}
class Helix extends THREE.Curve {
  constructor(r, h, t) { super(); this.r = r; this.h = h; this.t = t; }
  getPoint(t, o = new V3()) { const a = t * this.t * PI * 2; return o.set(this.r * Math.cos(a), this.h * t - this.h / 2, this.r * Math.sin(a)); }
}
const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const springGeo = (r, h, turns, wire) => memo('sp' + [r, h, turns, wire], () => new THREE.TubeGeometry(new Helix(r, h, turns), Math.ceil(turns * 18), wire, 6, false));
export function insulatorGeo(h, sheds = 4, rc = 0.035, rs = 0.075, segs = 16) {
  return memo('in' + [h, sheds, rc, rs, segs], () => {
    const p = [new V2(0, 0), new V2(rc * 1.6, 0), new V2(rc * 1.6, 0.03), new V2(rc, 0.04)];
    const step = (h - 0.1) / sheds;
    for (let i = 0; i < sheds; i++) { const y = 0.05 + i * step; p.push(new V2(rc, y), new V2(rs, y + step * 0.35), new V2(rs, y + step * 0.45), new V2(rc, y + step * 0.6)); }
    p.push(new V2(rc, h - 0.04), new V2(rc * 1.6, h - 0.03), new V2(rc * 1.6, h), new V2(0, h));
    return new THREE.LatheGeometry(p, segs);
  });
}
export function tubeAlong(points, r, seg = 24, rs = 8) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, rs, false); }

/* -------- canvas textures & decals -------- */
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  // Once the picture is on the graphics card its canvas is let go (over 100 MB on a tablet, where canvases live in graphics
  // memory too). Whoever asks for it again, a second upload or a copy of the texture, gets it drawn anew.
  if (w * h >= 65536) {
    let cv = c; const src = t.source;
    Object.defineProperty(src, 'data', { configurable: true, enumerable: true, get() { if (!cv) { cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); } return cv; }, set(v) { cv = v; } });
    t.onUpdate = () => { const old = cv; cv = null; if (old && 'width' in old) old.width = old.height = 1; };
  }
  return t;
}
export const FONT = {
  dev: '"Noto Sans Devanagari", "Nirmala UI", Mangal, sans-serif',
  gur: '"Noto Sans Gurmukhi", "Raavi", "Nirmala UI", sans-serif',
  bar: '"Barlow Condensed", "Arial Narrow", sans-serif',
  sans: 'Barlow, Arial, sans-serif',
};
export function decal(w, h, draw, heightM, { emissive = false } = {}) {
  const t = canvasTex(w, h, draw);
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.45, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
  if (emissive) { m.emissiveMap = t; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = 0.6; }
  m.userData.own = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(heightM * w / h, heightM), m);
  mesh.renderOrder = 3;
  return mesh;
}
export function textDecal(txt, font, color, heightM, padX = 10) {
  const c = document.createElement('canvas').getContext('2d'); c.font = font;
  const w = Math.ceil(c.measureText(txt).width + padX * 2), h = Math.ceil(parseInt(font.match(/(\d+)px/)[1]) * 1.45);
  return decal(w, h, (g) => { g.font = font; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h * 0.54); }, heightM);
}
export function sideDecal(parent, mesh, x, y, zHalf, both = true) {
  for (const s of both ? [-1, 1] : [-1]) {
    const m = mesh.clone(); m.position.set(x, y, s * (zHalf + 0.006)); m.rotation.y = s > 0 ? 0 : PI; parent.add(m);
  }
}
export function flagDraw(c, w, h) {
  c.fillStyle = '#ff9933'; c.fillRect(0, 0, w, h / 3); c.fillStyle = '#ffffff'; c.fillRect(0, h / 3, w, h / 3); c.fillStyle = '#138808'; c.fillRect(0, 2 * h / 3, w, h / 3);
  c.strokeStyle = '#000080'; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, h / 2, h / 7, 0, PI * 2); c.stroke();
  for (let i = 0; i < 24; i++) { const a = i / 24 * PI * 2; c.lineWidth = 1.6; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * h / 7, h / 2 + Math.sin(a) * h / 7); c.stroke(); }
}
// Disposes geometries and any material/texture flagged as owned by the model.
export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) if (m.userData && m.userData.own) { for (const k of ['map', 'emissiveMap', 'roughnessMap']) if (m[k]) m[k].dispose(); m.dispose(); }
  });
}
// Ray-place helper: find the surface of a mesh from outside along a direction.
const _ray = new THREE.Raycaster();
export function hitPoint(mesh, origin, dir) {
  _ray.set(origin, dir.clone().normalize()); _ray.far = 100;
  mesh.updateMatrixWorld(true);
  const h = _ray.intersectObject(mesh, false)[0];
  return h ? { p: h.point.clone(), n: h.face.normal.clone() } : null;
}
