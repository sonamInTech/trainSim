// Foot overbridge of a station: a steel truss bridge across every line, with real flights of steps (half landing,
// handrails, their own sloping roof) down to each platform and out to the street on both sides, and an escalator bank
// at the biggest stations. The platform roofs leave a gap for it (see bridgeGap), so nothing pierces anything.
// Local frame: x runs along the track, z across it, y = 0 at rail level.
import { THREE, PI, Batch, box as solid, FONT, canvasTex } from '../lib/util.js';
import { SPAN } from './track.js';
import { civil } from './civil.js';

const DECK = 7.85, TOP = 2.55, RISE = 0.168, TREAD = 0.29, LANDING = 1.5;
const C = (h) => new THREE.Color(h), box = (w, h, d) => [w, h, d];
// A bridge is some two thousand small boxes: they are written straight into one buffer, merging them would stop the game
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]], _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _y = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
class Soup {
  constructor(per = 0) { this.per = per; this.n = 0; this.cap = 0; this.p = new Float32Array(0); this.u = new Float32Array(0); this.m = new Float32Array(0); this.c = new Float32Array(0); }
  add(size, x, y, z, col, q) {
    const E = _m.makeRotationFromQuaternion(q).elements; if (this.n + 24 > this.cap) { this.cap = Math.max(6144, this.cap * 2); for (const [k, w] of [['p', 3], ['u', 2], ['m', 3], ['c', 3]]) { const a = new Float32Array(this.cap * w); a.set(this[k]); this[k] = a; } }
    for (const [ax, u, v, s] of FACES) { const nx = E[ax * 4] * s, ny = E[ax * 4 + 1] * s, nz = E[ax * 4 + 2] * s; for (let k = 0; k < 4; k++) { const a = (k === 1 || k === 2 ? 1 : -1) * s, b = k > 1 ? 1 : -1, i = this.n++, L = [0, 0, 0]; L[ax] = (s * size[ax]) / 2; L[u] = (a * size[u]) / 2; L[v] = (b * size[v]) / 2;
      for (let j = 0; j < 3; j++) this.p[i * 3 + j] = [x, y, z][j] + E[j] * L[0] + E[4 + j] * L[1] + E[8 + j] * L[2]; this.m[i * 3] = nx; this.m[i * 3 + 1] = ny; this.m[i * 3 + 2] = nz; this.u[i * 2] = this.per ? a * size[u] * this.per / 2 : (a + 1) / 2; this.u[i * 2 + 1] = this.per ? b * size[v] * this.per / 2 : (b + 1) / 2; this.c[i * 3] = col.r; this.c[i * 3 + 1] = col.g; this.c[i * 3 + 2] = col.b; } }
  }
  build(parent, mat, cast) { const n = this.n; if (!n) return; const g = new THREE.BufferGeometry(), I = new (n > 65535 ? Uint32Array : Uint16Array)(n * 1.5); for (let q = 0, i = 0; q < n; q += 4) { I[i++] = q; I[i++] = q + 1; I[i++] = q + 2; I[i++] = q; I[i++] = q + 2; I[i++] = q + 3; } for (const [name, k, w] of [['position', 'p', 3], ['normal', 'm', 3], ['uv', 'u', 2], ['color', 'c', 3]]) g.setAttribute(name, new THREE.BufferAttribute(this[k].slice(0, n * w), w)); g.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); }
}
export const bridgeAt = (s) => (Math.round(s / SPAN - 0.5) + 0.5) * SPAN; // halfway between two overhead-wire masts
const widthOf = (ident) => (ident && (ident.fobStyle === 'suburban_wide' || ident.fobStyle === 'modern_enclosed') ? 4.8 : 3.5);
const runOf = (rise) => Math.round(rise / RISE) * TREAD + LANDING;
export const bridgeGap = (ident, plat) => widthOf(ident) / 2 + runOf(DECK - plat) + 1.2; // half length the platform roof leaves open

let SIGNS = new Map();
function signMat(text) { // green board with white lettering, one texture per wording
  let m = SIGNS.get(text); if (m) return m;
  const t = canvasTex(512, 72, (g, W, H) => { g.fillStyle = '#0d5c36'; g.fillRect(0, 0, W, H); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(5, 5, W - 10, H - 10); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 40px ${FONT.bar}`; g.fillText(text, W / 2, H * 0.55, W - 30); });
  m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.16 }); SIGNS.set(text, m); return m;
}

// plats: [{ z, label, wide }] stair positions; ends: { left, right } street stairs at these z (null = none)
export function footbridge(f, S, { plats, ends = {}, ident = null, plat = 0.8, street = -0.6, escalators = 0 }) {
  const b = new Batch(), main = new Soup(), fine = new Soup(), tin = new Soup(civil().tin.userData.per), /* sheets of the roofs */ style = ident ? ident.fobStyle : 'standard_truss', W = widthOf(ident), hw = W / 2, own = ident && ident.id !== 'generic';
  const steel = own ? C(ident.fobColor).lerp(C('#8b949a'), 0.25) : C('#5f7480'), pale = C('#b4b4ae'), deckC = C('#8f8c85'), roofC = own ? C(ident.bridgeRoof || ident.shelterColor) : C('#4d7f69'), yellow = C('#d8a520');
  const P = (size, x, y, z, c, rx = 0, ry = 0, rz = 0) => main.add(size, x, y, z, c, _q.setFromEuler(_e.set(rx, ry, rz)));
  const T = (size, x, y, z, c, rx = 0, ry = 0, rz = 0) => tin.add(size, x, y, z, c, _q.setFromEuler(_e.set(rx, ry, rz)));
  const Q = (size, x, y, z, c, rx = 0, ry = 0, rz = 0) => fine.add(size, x, y, z, c, _q.setFromEuler(_e.set(rx, ry, rz))); // small parts throw no shadow of their own
  const rod = (a, c, r, col = steel) => { _d.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); const l = _d.length(); main.add([r * 1.7, l, r * 1.7], (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, col, _q.setFromUnitVectors(_y, _d.divideScalar(l))); };
  const zs = plats.map((p) => p.z), stops = [...plats.map((p) => ({ ...p, y: plat, sw: p.wide ? 2.6 : 2.2 })), ...['left', 'right'].filter((k) => ends[k] != null).map((k) => ({ z: ends[k], y: street, sw: 2.2, street: k }))];
  const z0 = Math.min(...stops.map((p) => p.z)) - 1.9, z1 = Math.max(...stops.map((p) => p.z)) + 1.9, len = z1 - z0, zc = (z0 + z1) / 2;

  // deck: floor plate on two plate girders with cross beams
  P(box(W, 0.14, len), 0, DECK - 0.07, zc, deckC);
  for (const x of [-hw, hw]) { P(box(0.2, 0.5, len), x, DECK - 0.33, zc, steel); P(box(0.34, 0.05, len), x, DECK - 0.58, zc, steel); }
  for (let z = z0 + 1; z < z1; z += 3) P(box(W, 0.26, 0.12), 0, DECK - 0.27, z, steel);

  // which side of the deck each flight leaves from: platforms go both ways, street stairs towards the station entrance
  const flights = []; let esc = 0;
  for (const p of stops) for (const dir of p.street ? [-1] : [-1, 1]) flights.push({ ...p, dir, esc: !p.street && dir > 0 && p.wide && esc < escalators && ++esc > 0 });

  // side trusses and railings, open where a flight joins the deck
  for (const sx of [-1, 1]) {
    const x = sx * hw, open = flights.filter((q) => q.dir === sx).map((q) => [q.z - q.sw / 2 - 0.08, q.z + q.sw / 2 + 0.08]).sort((a, c) => a[0] - c[0]);
    P(box(0.13, 0.16, len), x, DECK + TOP, zc, steel);
    let a = z0; for (const [o0, o1] of [...open, [z1, z1]]) {
      if (o0 - a > 0.3) {
        const L = o0 - a, n = Math.max(1, Math.round(L / 2.5)), m = (a + o0) / 2; for (const y of [0.42, 0.78, 1.12]) Q(box(0.05, y > 1 ? 0.07 : 0.035, L), x, DECK + y, m, y > 1 ? yellow : pale);
        if (style === 'modern_enclosed') b.add(solid(0.03, 2.2, L - 0.1), S.clear, x + sx * 0.05, DECK + 1.3, m);
        else P(box(0.03, 0.34, L), x, DECK + 0.2, m, roofC); // kick plate in the station's colour
        for (let i = 0; i < n; i++) { const p0 = a + (L * i) / n, p1 = a + (L * (i + 1)) / n; P(box(0.12, TOP, 0.12), x, DECK + TOP / 2, p0 + 0.06, steel); if (style !== 'modern_enclosed') { rod([x, DECK + (i % 2 ? TOP : 0.05), p0], [x, DECK + (i % 2 ? 0.05 : TOP), p1], 0.045); if (style === 'heritage_truss') rod([x, DECK + (i % 2 ? 0.05 : TOP), p0], [x, DECK + (i % 2 ? TOP : 0.05), p1], 0.045); } }
        P(box(0.12, TOP, 0.12), x, DECK + TOP / 2, o0 - 0.06, steel);
      }
      a = o1;
    }
  }
  // gabled sheet roof on rafters, with a gutter edge
  const rs = hw + 0.65, rh = style === 'alpine_covered' ? 1.5 : 0.62, sl = Math.hypot(rs, rh), an = Math.atan2(rh, rs);
  for (const sx of [-1, 1]) { T(box(sl, 0.05, len + 0.9), sx * rs / 2, DECK + TOP + 0.2 + rh / 2, zc, roofC, 0, 0, -sx * an); P(box(0.07, 0.17, len + 0.9), sx * rs, DECK + TOP + 0.14, zc, C('#e6e2d6')); }
  for (let z = z0; z <= z1 + 0.01; z += len / Math.max(1, Math.round(len / 2.6))) for (const sx of [-1, 1]) rod([sx * hw, DECK + TOP + 0.08, z], [0, DECK + TOP + 0.13 + rh, z], 0.04);
  // closed ends
  for (const [z, s] of [[z0, -1], [z1, 1]]) { P(box(W, 1.15, 0.06), 0, DECK + 0.6, z + s * 0.03, roofC); for (const x of [-hw / 2, 0, hw / 2]) P(box(0.05, 1.5, 0.05), x, DECK + 1.9, z, steel); }

  // trestles: two columns on every platform with a head beam and bracing
  for (const p of stops) for (const x of [-hw, hw]) {
    const h = DECK - 0.6 - p.y; P(box(0.34, h, 0.34), x, p.y + h / 2, p.z, steel); P(box(0.8, 0.45, 0.8), x, p.y + 0.2, p.z, pale); if (x < 0) { P(box(W, 0.3, 0.3), 0, DECK - 0.72, p.z, steel); rod([-hw, p.y + 3.4, p.z], [hw, DECK - 0.9, p.z], 0.05); rod([hw, p.y + 3.4, p.z], [-hw, DECK - 0.9, p.z], 0.05); }
  }

  // flights of steps
  for (const q of flights) {
    const rise = DECK - q.y, n = Math.round(rise / RISE), rh2 = rise / n, half = Math.ceil(n / 2), X = (u) => q.dir * (hw + u), sw = q.sw, zz = q.z;
    // sheet roof that follows the flight down, on posts
    const sheet = (u1) => { const u0 = 0.55, y0 = DECK + 2.42, y1 = q.y + 2.5, L = Math.hypot(u1 - u0, y1 - y0), g = Math.atan2(y1 - y0, u1 - u0) * q.dir; T(box(L, 0.05, sw + 0.9), X((u1 + u0) / 2), (y0 + y1) / 2, zz, roofC, 0, 0, g); const k = Math.round(L / 3.2); for (let i = 1; i <= k; i++) { const t = (i - 0.1) / k, u = u0 + (u1 - u0) * t, yt = y0 + (y1 - y0) * t; for (const s of [-1, 1]) P(box(0.07, 2.5, 0.07), X(u), yt - 1.27, zz + s * (sw / 2 + 0.12), steel); P(box(0.06, 0.1, sw + 0.8), X(u), yt - 0.07, zz, steel); } };
    if (q.esc) { // escalator pair, 30 degrees
      const run = rise / Math.tan(PI / 6), L = Math.hypot(run, rise), ang = -q.dir * PI / 6, cx = X(run / 2 + 0.6), cy = q.y + rise / 2;
      P(box(L + 0.6, 0.75, sw + 0.1), cx, cy - 0.42, zz, C('#a9afb3'), 0, 0, ang); P(box(1.3, 0.1, sw), X(0.6), DECK - 0.05, zz, C('#7e8387')); P(box(1.4, 0.12, sw), X(run + 1.2), q.y + 0.06, zz, C('#7e8387'));
      const m = Math.round(rise / 0.2); for (let i = 0; i < m; i++) { const x = X(0.6 + ((i + 0.5) * run) / m), y = DECK - (i * rise) / m - 0.1; for (const s of [-1, 1]) { Q(box(run / m, 0.2, sw / 2 - 0.34), x, y, zz + (s * sw) / 4, C('#5d6165')); Q(box(0.03, 0.014, sw / 2 - 0.34), X(0.6 + ((i + 0.96) * run) / m), y + 0.107, zz + (s * sw) / 4, yellow); } }
      for (const z of [-sw / 2, 0, sw / 2]) { b.add(solid(L, 0.8, 0.03), S.clear, cx, cy + 0.42, zz + z, 0, 0, ang); P(box(L + 0.3, 0.07, 0.13), cx, cy + 0.86, zz + z, C('#17181a'), 0, 0, ang); }
      sheet(run + 0.6); continue;
    }
    for (let i = 0; i < n; i++) { const u = (i + 0.5) * TREAD + (i >= half ? LANDING : 0), y = DECK - (i + 1) * rh2; Q(box(TREAD + 0.03, 0.07, sw), X(u), y - 0.035, zz, C('#a8a39a')); Q(box(0.03, rh2, sw), X(u - TREAD / 2), y + rh2 / 2, zz, C('#77736c')); Q(box(0.045, 0.012, sw), X(u + TREAD / 2 - 0.02), y + 0.007, zz, yellow); }
    const yl = DECK - half * rh2, uA = half * TREAD, uB = uA + LANDING, uC = uB + (n - half) * TREAD; P(box(LANDING, 0.1, sw), X((uA + uB) / 2), yl - 0.05, zz, C('#a8a39a'));
    const bars = [[0, DECK, uA, yl], [uA, yl, uB, yl], [uB, yl, uC, q.y]];
    for (const s of [-1, 1]) { const z = zz + s * (sw / 2 + 0.04);
      for (const [u0, y0, u1, y1] of bars) { const L = Math.hypot(u1 - u0, y1 - y0), g = Math.atan2(y1 - y0, u1 - u0) * q.dir, cx = X((u0 + u1) / 2), cy = (y0 + y1) / 2; P(box(L + 0.12, 0.34, 0.07), cx, cy - 0.12, z, steel, 0, 0, g); for (const [h, t, c] of [[0.98, 0.065, yellow], [0.52, 0.035, pale]]) Q(box(L + 0.03, t, t), cx, cy + h, z, c, 0, 0, g); const k = Math.max(1, Math.round(L / 1.5)); for (let i = 0; i <= k; i++) Q(box(0.045, 0.98, 0.045), X(u0 + ((u1 - u0) * i) / k), y0 + ((y1 - y0) * i) / k + 0.49, z, steel); }
      for (const u of [uA + 0.2, uB - 0.2]) { const h = yl - q.y - 0.2; P(box(0.2, h, 0.2), X(u), q.y + h / 2, z, steel); }
    }
    sheet(uC);
  }
  // boards: platform numbers over the flights, the bridge's name at the street
  for (const p of plats) for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.32), signMat('PLATFORM ' + p.label)); m.position.set(0, DECK + 2.32, p.z + s * 1.45); m.rotation.y = s > 0 ? 0 : PI; f.add(m); }
  for (const q of flights) if (q.street) { // gateway, paved path to the town road
    const u = runOf(DECK - q.y), x = -(hw + u + 0.5), out = q.street === 'left' ? -1 : 1, L = Math.max(4, Math.abs(ends.road?.[q.street] ?? 0) || 16); for (const s of [-1, 1]) P(box(0.16, 3, 0.16), x, q.y + 1.5, q.z + s * 1.35, steel); P(box(0.14, 0.62, 3), x, q.y + 2.95, q.z, C('#0d5c36'));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.42), signMat('FOOT OVER BRIDGE')); m.position.set(x + s * 0.08, q.y + 2.95, q.z); m.rotation.y = (s * PI) / 2; f.add(m); }
    P(box(3.4, 0.3, 3.2), x - 0.9, q.y - 0.08, q.z, C('#a59d8f')); P(box(2.4, 0.3, L), x - 1.2, q.y - 0.06, q.z + (out * L) / 2, C('#a59d8f'));
  }
  if (!b.empty) b.build(f, { cast: false }); main.build(f, S.plain, true); tin.build(f, civil().tin, true); fine.build(f, S.plain, false);
  // way for people: foot of the stairs at platform i, over the bridge, down at platform k
  f.userData.walk = (i, k) => { const down = (z, y) => { const n = Math.round((DECK - y) / RISE), h = Math.ceil(n / 2), yl = DECK - (h * (DECK - y)) / n, uA = h * TREAD, x = (u) => -(hw + u); return [[x(uA + LANDING + (n - h) * TREAD + 1.2), y, z], [x(uA + LANDING + (n - h) * TREAD), y, z], [x(uA + LANDING), yl, z], [x(uA), yl, z], [x(0), DECK, z], [-hw + 0.9, DECK, z]]; }; return [...down(zs[i], plat), ...down(zs[k], plat).reverse()]; };
  f.userData.flights = zs; return f;
}
