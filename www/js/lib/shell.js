// Custom body-shell geometry: lofted locomotive shells with raked cab ends,
// prism coach bodies and superellipse ring lofts for aerodynamic noses.
import { THREE, lerp, clamp, smooth, PI } from './util.js';

function bufferGeo(pos, uv, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/* Locomotive shell: vertical sides, rounded roof corners, both cab ends follow
   xF(y,z) which encodes the windscreen rake, plan-corner rounding and roof-edge roll.
   ts: optional list 0..1 of stations along the body (closer together where the caller bends the shell). */
export function locoShell(o) {
  const { L2, W2, y0, yTop, r, rc = 0.2, rf = 0.26, rake, rakeRear = true } = o;
  const cornerOff = (z, hw) => { const d = Math.abs(z) - (hw - rc); return d > 0 ? rc - Math.sqrt(Math.max(0, rc * rc - d * d)) : 0; };
  const roll = (y) => { const ys = yTop - rf; if (y <= ys) return 0; const d = Math.min(y - ys, rf); return rf - Math.sqrt(Math.max(0, rf * rf - d * d)); };
  const fx = (y) => L2 - rake(y) - roll(y);
  const xF = (y, z, hw) => fx(y) - cornerOff(z, hw);
  let rows;
  if (o.rows) {
    rows = o.rows;
  } else {
    rows = [];
    const nS = o.nS || 16;
    for (let i = 0; i <= nS; i++) rows.push([lerp(y0, yTop - r, i / nS), W2]);
    for (let i = 1; i <= 12; i++) { const a = i / 12 * PI / 2; rows.push([yTop - r + r * Math.sin(a), W2 - r + r * Math.cos(a)]); }
  }
  const M = 28, us = [];
  for (let j = 0; j <= M; j++) us.push(Math.sin((j / M - 0.5) * PI));
  const hwTop = rows[rows.length - 1][1], vy = (y) => (y - y0) / (yTop - y0);
  const per = [];
  for (const [y, hw] of rows) per.push([-hw, y, hw]);
  if (hwTop > 1e-4) for (let j = 1; j < M; j++) per.push([us[j] * hwTop, yTop, hwTop]);
  for (let i = rows.length - 1; i >= 0; i--) per.push([rows[i][1], rows[i][0], rows[i][1]]);
  const nL = o.ts ? o.ts.length - 1 : o.nL || 8, pos = [], uv = [], idx = [];
  for (const [z, y, hw] of per) {
    const xf = xF(y, z, hw), xr = rakeRear ? -xf : -L2;
    for (let k = 0; k <= nL; k++) { const t = o.ts ? o.ts[k] : k / nL; pos.push(lerp(xr, xf, t), y, z); uv.push(t, vy(y)); }
  }
  for (let a = 0; a < per.length - 1; a++) for (let k = 0; k < nL; k++) { const i0 = a * (nL + 1) + k, i1 = (a + 1) * (nL + 1) + k; idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1); }
  const shell = bufferGeo(pos, uv, idx);
  const cp = [], cu = [], ci = [], C = M + 1;
  for (const [y, hw] of rows) for (const u of us) { const z = u * hw; cp.push(xF(y, z, hw), y, z); cu.push(o.capUV ? (1 - u) * 0.5 : 1, vy(y)); }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * C + j, b = a + C; ci.push(a, b, a + 1, b, b + 1, a + 1); }
  const cap = bufferGeo(cp, cu, ci);
  let back;
  if (rakeRear) {
    back = cap.clone(); back.scale(-1, 1, 1);
    const bu = back.attributes.uv; for (let i = 0; i < bu.count; i++) bu.setX(i, 0);
    back.computeVertexNormals();
  } else {
    const bp = [], bu = [], bi = [];
    for (const [y, hw] of rows) for (const u of us) { const z = u * hw; bp.push(-L2, y, z); bu.push(0, vy(y)); }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * C + j, b = a + C; bi.push(a, a + 1, b, b, a + 1, b + 1); }
    back = bufferGeo(bp, bu, bi);
  }
  return { geos: [shell, cap, back], fx, xF };
}

/* Locomotive with drawn-in cabs and a bowed front: locoShell bent afterwards, with the tools to lay fittings on it.
   Bend runs from x0 to x1: the cab narrows by `pinch` over the height p0 .. p0 + ph, the front falls back by `bow` at its corners.
   skin(y, z, gap): point of the front; flank(x, y): half width of the side; fitter(batch): lay (front) and hug (side) for parts
   whose own x (lay) or z (hug) is the height above the paint. */
export function bentLoco(o) {
  const { L2, W2: W, rows, rc, x0, x1, pinch, p0, ph, bow } = o, { geos: [shell, cap, back], fx, xF } = locoShell({ ...o, capUV: true });
  const hwAt = (y) => { let k = 1; while (k < rows.length - 1 && rows[k][0] < y) k++; const [a, h] = rows[k - 1], [c, j] = rows[k]; return lerp(h, j, clamp((y - a) / (c - a), 0, 1)); };
  const bend = (p) => { const s = Math.sign(p.x), k = smooth(x0, x1, Math.abs(p.x)), z = p.z; p.z = z * (1 - pinch * k * clamp((p.y - p0) / ph, 0, 1)); p.x -= s * bow * k * (z / W) ** 2; return p; };
  const q = new THREE.Vector3(); for (const g of [shell, cap, back]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { bend(q.fromBufferAttribute(p, i)); p.setXYZ(i, q.x, q.y, q.z); } g.computeVertexNormals(); }
  { const u = back.attributes.uv, c = cap.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - c.getX(i)); } // rear lettering reads the right way round
  const raw = (y, z) => { const h = hwAt(y), w = clamp(z, -h, h); return bend(new THREE.Vector3(xF(y, w, h), y, w)); }, e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const skin = (y, z, gap = 0) => { const p = raw(y, z); if (gap) { const d = 0.012; e1.copy(raw(y + d, z)).sub(raw(y - d, z)); e2.copy(raw(y, z + d)).sub(raw(y, z - d)); e1.cross(e2).normalize(); if (e1.x < 0) e1.negate(); p.addScaledVector(e1, gap); } return p; };
  const flank = (x, y) => bend(new THREE.Vector3(x, y, hwAt(y))).z, I4 = new THREE.Matrix4();
  const fitter = (b) => ({
    lay(geo, m, dy = 0, dz = 0, gap = 0) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = skin(p.getY(i) + dy, p.getZ(i) + dz, p.getX(i) + gap); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); b.addM(geo, m, I4); },
    hug(geo, m, s, x, y, gap = 0) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i) + x, py = p.getY(i) + y; p.setXYZ(i, px, py, s * (flank(px, py) + p.getZ(i) + gap)); } geo.computeVertexNormals(); b.addM(geo, m, I4); },
  });
  return { shell, cap, back, fx, hwAt, skin, flank, fitter };
}

/* Straight prism body (coaches, hoods, wagons): perimeter [[z,y],...] open at the bottom, planar end caps. */
export function prismShell(per, x0, x1, y0, y1, { caps = true, nL = 4 } = {}) {
  const pos = [], uv = [], idx = [], vy = (y) => (y - y0) / (y1 - y0);
  for (const [z, y] of per) for (let k = 0; k <= nL; k++) { const t = k / nL; pos.push(lerp(x0, x1, t), y, z); uv.push(t, vy(y)); }
  for (let a = 0; a < per.length - 1; a++) for (let k = 0; k < nL; k++) { const i0 = a * (nL + 1) + k, i1 = (a + 1) * (nL + 1) + k; idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1); }
  const out = [bufferGeo(pos, uv, idx)];
  if (caps) {
    const shape = new THREE.Shape(per.map(([z, y]) => new THREE.Vector2(z, y)));
    for (const [x, u] of [[x1, 1], [x0, 0]]) {
      const cap = new THREE.ShapeGeometry(shape);
      const p = cap.attributes.position, uva = cap.attributes.uv;
      for (let i = 0; i < p.count; i++) uva.setXY(i, u, vy(p.getY(i)));
      cap.rotateY(PI / 2); cap.translate(x, 0, 0);
      out.push(cap);
    }
  }
  return out;
}

/* Superellipse ring loft. stations: [{x, hw, yb, yt, n}] sorted by x. Closed rings,
   smooth normals; u maps x across [ux0,ux1], v maps y across [vy0,vy1]. */
export function ringLoft(stations, { seg = 56, ux0, ux1, vy0, vy1 }) {
  const pos = [], uv = [], idx = [];
  for (const st of stations) {
    const yc = (st.yb + st.yt) / 2, n = st.n || 4, ht = st.yt - yc, hb = yc - st.yb;
    for (let i = 0; i <= seg; i++) {
      const a = -PI / 2 + (i / seg) * PI * 2, c = Math.cos(a), s = Math.sin(a);
      const z = st.hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      const y = yc + (s >= 0 ? ht : hb) * Math.sign(s) * Math.pow(Math.abs(s), 2 / (st.nv || n));
      pos.push(st.x, y, z);
      uv.push((st.x - ux0) / (ux1 - ux0), (y - vy0) / (vy1 - vy0));
    }
  }
  const R = seg + 1;
  for (let k = 0; k < stations.length - 1; k++) for (let i = 0; i < seg; i++) { const a = k * R + i, b = a + R; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  return bufferGeo(pos, uv, idx);
}

// Keep only triangles whose centroid passes the predicate (used for glass overlays on lofted noses).
export function clipGeometry(geo, keep, inflate = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const P = [], N = [], U = [];
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (!keep(cx, cy, cz)) continue;
    for (let k = 0; k < 3; k++) {
      const j = i + k;
      P.push(p.getX(j) + n.getX(j) * inflate, p.getY(j) + n.getY(j) * inflate, p.getZ(j) + n.getZ(j) * inflate);
      N.push(n.getX(j), n.getY(j), n.getZ(j)); U.push(uv.getX(j), uv.getY(j));
    }
  }
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return out;
}
