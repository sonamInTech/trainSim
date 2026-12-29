// Flyovers of the cities: road bridges that climb over the railway (instead of a level crossing), and the raised road
// that runs beside the line in the big cities. Both are one swept deck on piers, with ramps between walls at the ends.
// Traffic asks flyoverPose / raisedPose for the road surface, so cars drive exactly on what is drawn.
import { THREE, Batch, box, smooth, clamp, lerp } from '../lib/util.js';
import { L, C } from './buildings.js';
import { Kit, lin, mul, PAINTS } from './civil.js';
import { roadSeg, roadPier } from './roadDeck.js';
import { featureMats } from './features.js';
import { ribbonGeometry } from './roadRibbon.js';
import { stationMaterials } from './station.js';

const RISE = 9.2, RAMP = 165, HW = 4.6, DEEP = 1.35;        // road above rail level, ramp length, half width, deck depth
const EL_H = 7.7, EL_D = -28, EL_IN = 75, EL_RAMP = 135;    // raised road: height, distance from the track, entry curve, ramp

export const cityR0 = (st) => Math.max(30, (st.rightMax || 9.5) + 22); // the town road on the right-hand side
// the road stays up as far as the outermost siding under it (z.yard: flyover -> [left, right], see townLand.js)
const level = (z, d, f) => { const y = z.yard && z.yard.get(f); return Math.max(d < 0 ? 57 : cityR0(z.st) + 11, y ? y[d < 0 ? 0 : 1] : 0); };
export const flyoverFoot = (z, side, f) => level(z, side, f) + RAMP;
// height of the flyover's road at distance d from the track, and whether that is still above the ground road
export function flyoverPose(world, z, f, d) {
  const y0 = world.path.at(f, {}).y, u = Math.abs(d) - level(z, d, f); if (u <= 0) return y0 + RISE; const g = world.ground.height(f, d) + 0.3; return u >= RAMP ? g : lerp(y0 + RISE, g, smooth(0, 1, u / RAMP));
}
// raised road: [distance from the track, height of the road] at s; it leaves the town road at both ends
export function raisedPose(world, z, s) {
  const [a, b] = z.elevated, e = Math.min(s - a, b - s), g = (d) => world.ground.height(s, d) + 0.3, d = lerp(-46, EL_D, smooth(0, EL_IN, e)); return [d, lerp(g(d), world.path.at(s, {}).y + EL_H, smooth(EL_IN * 0.75, EL_IN * 0.75 + EL_RAMP, e))];
}

// K: Kit. pts: { x, y, z, g ground level, lane? } about every 10 m. o: colours, over(i) = above the tracks
function deck(K, g, pts, o) {
  const n = pts.length, N = o.normals || pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; }), hw = o.hw || HW, col = lin(o.col || '#a9a499');
  const rows = pts.map((p, i) => ({ x: p.x, y: p.y, z: p.z, nx: N[i][0], nz: N[i][1], w: hw, v: (p.s ?? p.d) / 8, deck: !p.slip, s: p.s ?? p.d, gl: p.g - 0.6, gr: p.g - 0.6 }));
  const surface = new THREE.Mesh(ribbonGeometry(rows), featureMats().road); surface.receiveShadow = true; g.add(surface);
  for (let i = 0; i < n - 1; i++) { const p = pts[i], q = pts[i + 1]; if (p.slip || q.slip) continue; const low = Math.min(p.y - p.g, q.y - q.g) < 3.4, over = o.over && o.over(i); roadSeg(K, rows[i], rows[i + 1], { deck: !low, steel: over ? o.steel : null, stripe: o.stripe && o.stripe(i), depth: DEEP, col }); }
}
function beam(B, a, b, w, col) { // square steel member between two world points
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; B.at(m[0], m[2], 0, 0); const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(t, u).normalize(); u.crossVectors(s, t);
  const K = (p, i, j) => [p[0] - m[0] + (s.x * i + u.x * j) * w / 2, p[1] + (s.y * i + u.y * j) * w / 2, p[2] - m[2] + (s.z * i + u.z * j) * w / 2], c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let k = 0; k < 4; k++) { const [i, j] = c[k], [x, y] = c[(k + 1) % 4]; B.surf(K(a, i, j), K(b, i, j), K(b, x, y), K(a, x, y), L.plain, col); B.surf(K(b, i, j), K(a, i, j), K(a, x, y), K(b, x, y), L.plain, col); }
}
function lamps(B, g, list) { // [x, y, z, inward normal]
  const S = stationMaterials(), b = new Batch(), grey = C('#8e969b'); for (const [x, y, z, nx, nz] of list) { beam(B, [x, y - 0.4, z], [x, y + 7.4, z], 0.13, grey); beam(B, [x, y + 7.4, z], [x + nx * 1.9, y + 7.75, z + nz * 1.9], 0.09, grey); b.add(box(0.7, 0.1, 0.3), S.lamp, x + nx * 2, y + 7.7, z + nz * 2, 0, Math.atan2(-nz, nx)); } if (!b.empty) b.build(g, { cast: false });
}

// road bridge across the line at s = f
export function* buildFlyover(B, g, world, z, f, look = 0) {
  const P = world.path, p = P.at(f, {}), right = world.net.rightEdge(f), c = Math.cos(p.h), sn = Math.sin(p.h), K = new Kit(), X = (d) => [p.x - sn * d, p.z + c * d], pts = [], dl = -8.4, dr = Math.max(5.3, right) + 8.4;
  const a = -flyoverFoot(z, -1, f), b = flyoverFoot(z, 1, f), ds = new Set([a, dl, dr, b]); for (let d = -8.4 - 11; d > a; d -= 11) ds.add(d); for (let d = dr + 11; d < b; d += 11) ds.add(d); for (let k = 1; k < 3; k++) ds.add(lerp(dl, dr, k / 3));
  const D = [...ds].sort((u, v) => u - v).filter((d, i, q) => !i || d - q[i - 1] > 2.5 || d === b); for (const d of D) { const [x, zz] = X(d); pts.push({ x, z: zz, d, y: flyoverPose(world, z, f, d), g: world.ground.height(f, d) }); }
  const steel = [PAINTS.blue, PAINTS.oxide, PAINTS.green, PAINTS.silver][look % 4], over = (i) => D[i] >= dl - 0.1 && D[i + 1] <= dr + 0.1;
  deck(K, g, pts, { over, steel, col: ['#a5a095', '#aea797', '#9b9d9a'][look % 3], stripe: (i) => i < 4 || i > D.length - 6 }); yield;
  // piers: one pair each side of the tracks, then every 22 m, never on a road or a line
  const R0 = cityR0(z.st), Y = world.yards; let last = null; for (let q of pts) { let d = q.d; const main = d === dl || d === dr; if (!main && (d > dl - 15 && d < dr + 15)) continue; if (!main && last !== null && Math.abs(d - last) < 21) continue;
    if (Y) { const o = [0, 1.5, -1.5, 3, -3, 4.5, -4.5].find((e) => Y.at(f, d + e, 3.1) > 3.1 && (!main || e * d >= 0)); if (o === undefined) continue; if (o) { d += o; const [x, zz] = X(d); q = { x, z: zz, d, y: flyoverPose(world, z, f, d), g: world.ground.height(f, d) }; } } // between two sidings, or none here
    if (Math.abs(d + 46) < 6.5 && !z.map || Math.abs(d - R0) < 6.5 && !z.map || world.net.nearTrack(f, d) < 4.6) continue; if (q.y - q.g < 3.4) continue; roadPier(K, q.x, q.z, q.y - DEEP, q.g, -c, -sn, HW, { bands: true, t: main ? 2 : 1.7 }); if (!main) last = d; }
  if (look % 2 === 0) { // tied steel arch over the tracks
    const m = 14, rise = 6.2, col = steel, beam = (a, b, w) => K.bar(a, b, w, w, col, { up: [c, 0, sn], ends: w > 0.5 }); for (const s of [-1, 1]) { const at = (k) => { const d = lerp(dl, dr, k / m), [x, zz] = X(d), o = s * (HW + 0.35), t = 1 - (2 * k / m - 1) ** 2; return [x + c * o, p.y + RISE + 0.1 + rise * t, zz + sn * o]; }; for (let k = 0; k < m; k++) { beam(at(k), at(k + 1), 0.62); if (k) { const q = at(k); beam(q, [q[0], p.y + RISE, q[2]], 0.12); } } }
    for (const k of [4, 6, 7, 8, 10]) { const d = lerp(dl, dr, k / m), [x, zz] = X(d), y = p.y + RISE + 0.1 + rise * (1 - (2 * k / m - 1) ** 2), o = HW + 0.35; K.bar([x + c * o, y, zz + sn * o], [x - c * o, y, zz - sn * o], 0.34, 0.34, col); }
  }
  yield; K.build(g); yield; const list = []; pts.forEach((q, i) => { if (i % 3 || over(i) || over(i - 1)) return; const s = i % 2 ? 1 : -1, o = s * (HW + 0.1); list.push([q.x + c * o, q.y, q.z + sn * o, -s * c, -s * sn]); }); lamps(B, g, list); yield;
}
// raised road beside the line, only the stretch [s0, s1) that belongs to one building piece
export function* buildRaised(B, g, world, z, s0, s1) {
  const [a, b] = z.elevated, P = world.path, u0 = Math.max(a, s0), u1 = Math.min(b, s1);
  if (u1 <= u0) return;
  // Sample the approaches and bridge as one surface. Use the same tangent
  // on both sides of every streaming cut, even inside the entry curve.
  const point = (s) => {
    const [d, y] = raisedPose(world, z, s), p = P.at(s, {});
    return { s, x: p.x - Math.sin(p.h)*d, z: p.z + Math.cos(p.h)*d,
      y: y + 0.02, g: world.ground.height(s, d), h: p.h, slip: Math.min(s-a, b-s) < EL_IN*0.72 };
  };
  const pts = [], normals = [], n = Math.ceil((u1-u0)/4);
  for (let i=0; i<=n; i++) {
    const s = i === n ? u1 : lerp(u0, u1, i/n);
    const l = point(Math.max(a, s-0.5)), r = point(Math.min(b, s+0.5));
    const dx = r.x-l.x, dz = r.z-l.z, length = Math.hypot(dx,dz) || 1;
    normals.push([-dz/length, dx/length]);
    pts.push(point(s));
    if (i%12 === 11) yield;
  }
  const K = new Kit(); deck(K, g, pts, { normals, col: '#a7a296', hw: 4.1, stripe: (i) => Math.min(pts[i].s-a, b-pts[i].s) < EL_IN+35 });
  yield;
  const k0 = Math.ceil(u0 / 28), k1 = Math.floor((u1 - 0.01) / 28); for (let k = k0; k <= k1; k++) { const s = k * 28, [d, y] = raisedPose(world, z, s), p = P.at(s, {}), q = { x: p.x - Math.sin(p.h) * d, z: p.z + Math.cos(p.h) * d, y, g: world.ground.height(s, d) }; if (y - q.g > 3.4) roadPier(K, q.x, q.z, q.y - DEEP, q.g, -Math.sin(p.h), Math.cos(p.h), 4.1, { bands: true }); } K.build(g);
  const list = []; pts.forEach((q, i) => { if (i % 7 !== 1 || q.slip) return; const nx = -Math.sin(q.h), nz = Math.cos(q.h), s = 1; list.push([q.x + nx * 4.2 * s, q.y, q.z + nz * 4.2 * s, -nx * s, -nz * s]); }); lamps(B, g, list); yield;
}
