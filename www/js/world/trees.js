// The trees, palms, bamboos and bushes of the game, grown by rule from the leaf sprays and barks of assets/tex/leaves.webp.
// A trunk that flares at the root bends and splits into limbs (137.5 degrees from one to the next), these into branches; at the ends sit
// domes of leaf cards. Every dome is lit as a round thing of its own within the crown and is darker below and inside, which gives the
// billowing look of a real tree. One geometry and one material per tree; a light copy for the shadow pass lies behind it.
import { THREE, V3, PI, rng, lerp, clamp } from '../lib/util.js';
import { SPRAY, BARK, SOLID } from './foliage.js';

const C = (h) => new THREE.Color(h), v3 = (x, y, z) => new V3(x, y, z), GOLD = 2.39996;
class Part {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; }
  get size() { return this.p.length / 3; }
  put(x, y, z, nx, ny, nz, u, v, r, g, b) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, v); this.c.push(r, g, b); }
  quad(a, b, c, d) { this.i.push(a, b, c, c, b, d); }
}
class Plant {
  constructor(seed = 1) { this.wood = new Part(); this.leaf = new Part(); this.dark = new Part(); this.cards = 0; this.r = rng(seed); }
  // a bent round stem. bark: which bark; flare: how much wider its foot is; ribs: buttress roots round the foot; shade: it throws a shadow
  tube(pts, radii, n, col, { bark = 0, flare = 0, ribs = 0, shade = true } = {}) {
    const [u0, v0, du, dv] = BARK[bark], N = pts.length, T = new V3(), B = new V3(), sets = shade ? [this.wood, this.dark] : [this.wood], base = sets.map((s) => s.size); let prev = null, f = 0;
    for (let i = 0; i < N; i++) {
      T.subVectors(pts[Math.min(i + 1, N - 1)], pts[Math.max(i - 1, 0)]).normalize();
      if (!prev) prev = (Math.abs(T.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)).cross(T).normalize(); else prev.sub(T.clone().multiplyScalar(prev.dot(T))).normalize();
      B.crossVectors(T, prev); if (i) f = i % 2 ? Math.min(1, pts[i].distanceTo(pts[i - 1]) / 1.5) : 0; // the bark runs up and down along the stem and never breaks off
      const foot = i === 0 ? flare : i === 1 ? flare * 0.22 : 0;
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * PI * 2, cs = Math.cos(a), sn = Math.sin(a), rib = ribs && i < 2 ? 0.55 + 0.9 * Math.pow(Math.abs(Math.cos(a * ribs / 2 + 0.4)), 3) : 1, R = radii[i] * (1 + foot * rib), dx = prev.x * cs + B.x * sn, dy = prev.y * cs + B.y * sn, dz = prev.z * cs + B.z * sn, k = 0.62 + 0.38 * clamp(pts[i].y / 3.2, 0, 1);
        for (const s of sets) s.put(pts[i].x + dx * R, pts[i].y + dy * R, pts[i].z + dz * R, dx, dy, dz, u0 + du * (0.012 + 0.976 * (j / n) * Math.min(1, 0.25 + radii[i] * 4)), v0 + dv * (0.014 + 0.972 * f), col.r * k, col.g * k, col.b * k);
      }
    }
    sets.forEach((s, e) => { for (let i = 0; i < N - 1; i++) for (let j = 0; j < n; j++) { const a = base[e] + i * (n + 1) + j; s.quad(a, a + n + 1, a + 1, a + n + 2); } });
  }
  // one card of leaves: middle, the direction it faces, its turn, size, spray; tone(x, y, z) writes normal and colour of a corner to this.k
  card(x, y, z, nx, ny, nz, turn, w, h, T, tone) {
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; let ax = -nz, ay = 0, az = nx, m = Math.hypot(ax, az); if (m < 1e-3) { ax = 1; az = 0; m = 1; } ax /= m; az /= m;
    const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax, cs = Math.cos(turn), sn = Math.sin(turn), ux = ax * cs + bx * sn, uy = ay * cs + by * sn, uz = az * cs + bz * sn, wx = bx * cs - ax * sn, wy = by * cs - ay * sn, wz = bz * cs - az * sn;
    for (const [s, k] of this.cards++ % 4 ? [[this.leaf, 1]] : [[this.leaf, 1], [this.dark, 1.42]]) { const o = s.size;
      for (const e of [-0.5, 0.5]) for (const g of [-0.5, 0.5]) { const X = x + (ux * g * w + wx * e * h) * k, Y = y + (uy * g * w + wy * e * h) * k, Z = z + (uz * g * w + wz * e * h) * k, q = tone(X, Y, Z); s.put(X, Y, Z, q[0], q[1], q[2], T[0] + T[2] * (g + 0.5), T[1] + T[3] * (e + 0.5), q[3], q[4], q[5]); }
      s.quad(o, o + 1, o + 2, o + 3); }
  }
  // a dome of leaves round c within the crown (middle M, half sizes R)
  dome(c, rad, n, size, T, tint, M, R, { low = 0.62, spread = 1 } = {}) {
    const r = this.r, K = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const u = 1 - 1.55 * r(), th = r() * PI * 2, sq = Math.sqrt(1 - u * u), q = rad * (0.5 + 0.5 * Math.cbrt(r())), x = c.x + Math.cos(th) * sq * q * spread, y = c.y + u * q * 0.72, z = c.z + Math.sin(th) * sq * q * spread, sz = size * (0.72 + r() * 0.56), jit = 0.94 + r() * 0.12, hue = (r() - 0.5) * 0.09;
      const tone = (X, Y, Z) => {
        const a = (X - M.x) / R.x, b = (Y - M.y) / R.y, e = (Z - M.z) / R.z, p = (X - c.x) / rad, s = (Y - c.y) / rad, t = (Z - c.z) / rad, nx = a * 0.75 + p * 0.5, ny = b * 0.75 + s * 0.5 + 0.34, nz = e * 0.75 + t * 0.5, l = Math.hypot(nx, ny, nz) || 1;
        const deep = clamp(Math.hypot(a, b, e), 0, 1), ao = (low + (1 - low) * (0.55 * deep + 0.45 * clamp(0.5 + b * 0.5, 0, 1))) * (0.8 + 0.2 * clamp(0.55 + s * 0.6, 0, 1)) * jit; K[0] = nx / l; K[1] = ny / l; K[2] = nz / l; K[3] = tint.r * ao * (1 + hue); K[4] = tint.g * ao; K[5] = tint.b * ao * (1 - hue); return K; };
      // half face outwards, the others lie anyhow: seen from any side the dome is full and its outline is made of leaves
      const g = i % 2 ? 0.95 : 0.25; this.card(x, y, z, Math.cos(th) * sq * g + (r() - 0.5) * 1.5, Math.abs(u) * g + r() * 0.9, Math.sin(th) * sq * g + (r() - 0.5) * 1.5, r() * 6.283, sz, sz, T, tone);
    }
  }
  // a long leaf (palm, banana) from a, towards angle ang, rising by lift and bending down by sag; folded along its rib by fold
  frond(a, ang, len, wide, lift, sag, T, tint, { fold = 0.5, seg = 6, twist = 0, up = 0.7 } = {}) {
    const ux = Math.cos(ang), uz = Math.sin(ang), s = this.leaf, o = s.size, sh = this.dark, os = sh.size, P = []; let e = lift, x = a.x, y = a.y, z = a.z; const st = len / seg;
    for (let i = 0; i <= seg; i++) { const t = i / seg, tw = twist * t; P.push([x, y, z, e, tw]); e -= sag * (0.5 + t) / seg; x += ux * Math.cos(e) * st; z += uz * Math.cos(e) * st; y += Math.sin(e) * st; }
    P.forEach(([X, Y, Z, el, tw], i) => { const t = i / seg, nx = -Math.sin(el) * ux, ny = Math.cos(el), nz = -Math.sin(el) * uz, sx = -uz, sz = ux, w = wide / 2, k = 0.72 + 0.28 * Math.min(1, t * 2.5);
      for (const g of [-1, 0, 1]) { const c = Math.cos(tw), q = Math.sin(tw), ox = (sx * c + nx * q) * g * w, oy = ny * q * g * w - Math.abs(g) * fold * w * ny, oz = (sz * c + nz * q) * g * w, N = [nx + sx * g * fold * 0.8, Math.abs(ny) * 0.8 + up, nz + sz * g * fold * 0.8], l = Math.hypot(...N);
        for (const S of i % 2 && seg % 2 === 0 ? [s] : [s, sh]) S.put(X + ox - nx * Math.abs(g) * fold * w * 0.5, Y + oy, Z + oz - nz * Math.abs(g) * fold * w * 0.5, N[0] / l, N[1] / l, N[2] / l, T[0] + T[2] * (0.004 + 0.992 * t), T[1] + T[3] * (0.5 + g * 0.495), tint.r * k, tint.g * k, tint.b * k); } });
    for (const [S, b, m] of [[s, o, seg], [sh, os, seg % 2 ? seg : seg / 2]]) for (let i = 0; i < m; i++) for (const g of [0, 1]) { const q = b + i * 3 + g; S.quad(q, q + 3, q + 1, q + 4); }
  }
  // a small solid thing without a picture: coconut, stump top
  knob(c, r, col) { const o = this.wood.size, P = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; for (const [x, y, z] of P) this.wood.put(c.x + x * r, c.y + y * r * 1.2, c.z + z * r, x, y, z, SOLID[0], SOLID[1], col.r * (0.8 + 0.2 * y), col.g * (0.8 + 0.2 * y), col.b * (0.8 + 0.2 * y)); for (const [a, b, d] of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) this.wood.i.push(o + a, o + b, o + d); }
  // position in full, everything else in bytes: a third of the memory
  geometry() {
    const parts = [this.wood, this.leaf, this.dark], n = parts.reduce((a, p) => a + p.size, 0), P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Uint16Array(n * 2), K = new Uint8Array(n * 4), idx = []; let o = 0;
    for (const p of parts) { P.set(p.p, o * 3); for (let i = 0; i < p.size; i++) { for (let e = 0; e < 3; e++) { N[(o + i) * 4 + e] = Math.round(clamp(p.n[i * 3 + e], -1, 1) * 127); K[(o + i) * 4 + e] = Math.round(clamp(p.c[i * 3 + e], 0, 1) * 255); } K[(o + i) * 4 + 3] = 255; for (let e = 0; e < 2; e++) U[(o + i) * 2 + e] = Math.round(clamp(p.t[i * 2 + e], 0, 1) * 65535); } for (const i of p.i) idx.push(i + o); o += p.size; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2, true)); g.setAttribute('color', new THREE.BufferAttribute(K, 4, true)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    const full = this.wood.i.length + this.leaf.i.length; g.userData.shared = true; g.computeBoundingSphere(); g.setDrawRange(0, full); g.userData.shade = [full, idx.length - full, full]; return g;
  }
}
const quality = () => clamp((typeof window !== 'undefined' && window.__gfx && window.__gfx.veg) || 1, 0.5, 1);
// S: trunk {h, r, lean, crook, flare, ribs, bark}, along (share of the trunk from which limbs grow), scaffold (number of limbs), spread (angle
// from the stem), up, droop, ratio (length of limb and branch), levels, leaf {spray, size, per, rad, tint}, shell (domes in the outer crown),
// layers (limbs in storeys), bloom, roots, bare
function growTree(S, seed) {
  const t = new Plant(seed), r = t.r, tips = [], bk = { bark: S.trunk.bark || 0 };
  const run = (p0, dir, len, r0, r1, bend, steps) => { const pts = [p0.clone()], radii = [r0], d = dir.clone(); let p = p0.clone(); for (let i = 1; i <= steps; i++) { d.x += (r() - 0.5) * bend; d.z += (r() - 0.5) * bend; d.y += S.up * 0.08 - (S.droop || 0) * 0.06 * (i / steps); d.normalize(); p = p.clone().addScaledVector(d, len / steps); pts.push(p); radii.push(r0 + (r1 - r0) * Math.pow(i / steps, 0.8)); } return { pts, radii, end: p, dir: d }; };
  const branch = (p0, dir, len, rad, level) => {
    const L = run(p0, dir, len, rad, level ? rad * 0.3 : S.along ? rad * 0.24 : rad * 0.6, level === 0 ? S.trunk.crook : 0.36, level === 0 ? (S.along ? 7 : 5) : level === 1 ? 3 : 2);
    if (level === 0) t.tube(L.pts, L.radii, rad > 0.2 ? 8 : 6, S.bark, { ...bk, flare: S.trunk.flare ?? 0.45, ribs: S.trunk.ribs || 0 }); else if (level === 1 || S.bare || rad > 0.035) t.tube(L.pts, L.radii, level === 1 ? 4 : 3, S.bark, { ...bk, shade: level === 1 || !!S.bare });
    if (level >= S.levels) { tips.push(L.end); return; }
    const kids = level === 0 ? S.scaffold[0] + Math.floor(r() * (S.scaffold[1] - S.scaffold[0] + 1)) : 2 + Math.floor(r() * 2); let az = r() * PI * 2;
    for (let k = 0; k < kids; k++) {
      az += GOLD; const f0 = kids > 1 ? k / (kids - 1) : 1, f = S.layers && level === 0 ? Math.floor(f0 * S.layers * 0.999) / (S.layers - 1) : f0, tt = level === 0 ? (S.along ? lerp(S.along, 1, f) : 1) : 0.45 + 0.55 * ((k + 1) / kids), cone = level === 0 && S.along ? 1.3 - 0.75 * Math.abs(f - (S.belly ?? 0.3)) * 1.4 : 1, at = Math.min(L.pts.length - 1, Math.floor(tt * (L.pts.length - 1))), spread = (level === 0 ? S.spread : S.spread * 0.8) * (0.75 + r() * 0.5);
      const axis = L.dir.clone(), side = v3(Math.cos(az), 0, Math.sin(az)), nd = axis.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side.sub(axis.clone().multiplyScalar(side.dot(axis))).normalize(), Math.sin(spread)).normalize();
      branch(L.pts[at], nd, len * cone * S.ratio[Math.min(level, S.ratio.length - 1)] * (0.8 + r() * 0.4), Math.max(0.02, L.radii[at] * 0.62), level + 1);
    }
    if (level >= 1) tips.push(L.pts[Math.floor(L.pts.length * (0.45 + r() * 0.3))]);
  };
  const lean = v3((r() - 0.5) * S.trunk.lean, 1, (r() - 0.5) * S.trunk.lean).normalize();
  for (let k = 0; k < (S.trunks || 1); k++) { const b = k ? v3((r() - 0.5) * 2.5, 0, (r() - 0.5) * 2.5) : v3(0, 0, 0); branch(b, k ? v3(-b.x * 0.15, 1, -b.z * 0.15).normalize() : lean, S.trunk.h * (k ? 0.85 : 1), S.trunk.r * (k ? 0.6 : 1), 0); }
  if (S.bare) return t.geometry();
  // the crown is measured where the branches really went, so that light and shade follow the tree
  const lf = S.leaf, lq = quality(), per = Math.max(3, Math.round(lf.per * 1.25 * lq)), size = lf.size * 0.9 * (1 + (1 - lq) * 0.35), lo = v3(1e9, 1e9, 1e9), hi = v3(-1e9, -1e9, -1e9); for (const q of tips) { lo.min(q); hi.max(q); }
  const M = lo.clone().add(hi).multiplyScalar(0.5), R = hi.clone().sub(lo).multiplyScalar(0.5).addScalar(lf.rad * 0.8); R.y = Math.max(R.y, 0.9); const T = SPRAY[lf.spray], opt = { low: lf.low ?? 0.68 };
  for (const q of tips) { const bl = S.bloom && r() < S.bloom.frac && q.y > M.y - R.y * 0.2; t.dome(q, lf.rad * (0.8 + r() * 0.5), per, size, T, lf.tint, M, R, opt); if (bl) t.dome(v3(q.x, q.y + lf.rad * 0.25, q.z), lf.rad * 1.1, Math.ceil(per * 0.7), size * 0.72, T, S.bloom.tint, M, R, { low: 0.85 }); }
  // loose outer foliage closes the gaps between the limbs, thicker above, its outline uneven
  for (let k = 0, n = Math.round((S.shell || 0) * lq); k < n; k++) { const u = lerp(-0.45, 1, Math.pow(r(), 0.8)), th = r() * PI * 2, sq = Math.sqrt(1 - u * u), rr = 0.6 + 0.26 * r() + 0.16 * Math.sin(th * 3 + u * 4 + seed); t.dome(v3(M.x + Math.cos(th) * sq * R.x * rr, M.y + u * R.y * rr, M.z + Math.sin(th) * sq * R.z * rr), lf.rad * 0.75, 4, size, T, lf.tint, M, R, opt); }
  if (S.roots) for (let k = 0; k < S.roots; k++) { const q = tips[Math.floor(r() * tips.length)]; if (!q || q.y < 2.5) continue; t.tube([q.clone(), v3(q.x, q.y * 0.5, q.z), v3(q.x + (r() - 0.5) * 0.3, 0, q.z + (r() - 0.5) * 0.3)], [0.03, 0.05, 0.09], 3, S.bark, bk); } // aerial roots of the banyan
  return t.geometry();
}
const SPECIES = {
  neem: { trunk: { h: 3.6, r: 0.24, lean: 0.25, crook: 0.2 }, along: 0.6, belly: 0.5, scaffold: [5, 6], spread: 0.85, up: 0.25, ratio: [0.74, 0.58], levels: 2, shell: 24, leaf: { spray: 'compound', size: 1.75, per: 7, rad: 1.1, tint: C('#8bb558') }, bark: C('#75614d') },
  mango: { trunk: { h: 2.9, r: 0.32, lean: 0.15, crook: 0.12, flare: 0.5 }, along: 0.58, belly: 0.4, scaffold: [6, 7], spread: 0.95, up: 0.22, ratio: [0.92, 0.55], levels: 2, shell: 40, leaf: { spray: 'dense', size: 1.8, per: 8, rad: 1.2, tint: C('#7d9a4c') }, bark: C('#5f5042') },
  // poplar / eucalyptus: branches all the way up a tall pale stem
  tall: { trunk: { h: 12, r: 0.17, lean: 0.07, crook: 0.05, flare: 0.3, bark: 1 }, along: 0.3, belly: 0.35, scaffold: [11, 13], spread: 0.55, up: 0.75, ratio: [0.19, 0.55], levels: 1, shell: 26, leaf: { spray: 'compound', size: 1.5, per: 8, rad: 1.0, tint: C('#97b868') }, bark: C('#d6ccb8') },
  banyan: { trunk: { h: 3.8, r: 0.62, lean: 0.1, crook: 0.1, flare: 0.5, ribs: 7, bark: 1 }, trunks: 3, scaffold: [5, 7], spread: 1.2, up: 0.05, ratio: [1.0, 0.55], levels: 2, roots: 22, shell: 60, leaf: { spray: 'dense', size: 2.2, per: 9, rad: 1.5, tint: C('#84a254') }, bark: C('#9a8a74') },
  khejri: { trunk: { h: 2.6, r: 0.17, lean: 0.5, crook: 0.4 }, scaffold: [3, 5], spread: 1.0, up: 0.12, ratio: [0.7, 0.6], levels: 2, shell: 12, leaf: { spray: 'feather', size: 1.45, per: 7, rad: 0.95, tint: C('#a9b26c') }, bark: C('#5a4634') },
  babool: { trunk: { h: 2.2, r: 0.15, lean: 0.4, crook: 0.3 }, scaffold: [4, 5], spread: 1.1, up: 0.06, ratio: [0.85, 0.6], levels: 2, shell: 16, leaf: { spray: 'feather', size: 1.45, per: 7, rad: 0.95, tint: C('#8ea05c') }, bark: C('#4a3d30') },
  // the common trees of the moist forest: a clean stem, a rounded crown of many domes
  forest: { trunk: { h: 9, r: 0.27, lean: 0.14, crook: 0.12, bark: 1 }, along: 0.52, belly: 0.55, scaffold: [6, 8], spread: 0.85, up: 0.3, ratio: [0.4, 0.55], levels: 2, shell: 34, leaf: { spray: 'dense', size: 2.1, per: 8, rad: 1.4, tint: C('#83a552') }, bark: C('#8d7f6a') },
  // jamun: dark, glossy, thick to the ground side
  jamun: { trunk: { h: 7, r: 0.3, lean: 0.18, crook: 0.2, bark: 1 }, along: 0.42, belly: 0.4, scaffold: [7, 9], spread: 0.78, up: 0.35, ratio: [0.44, 0.55], levels: 2, shell: 44, leaf: { spray: 'broad', size: 1.9, per: 7, rad: 1.35, tint: C('#6f9446') }, bark: C('#a39884') },
  // siris, the rain tree: a wide flat umbrella of fine leaves
  siris: { trunk: { h: 6.4, r: 0.32, lean: 0.25, crook: 0.2 }, scaffold: [5, 7], spread: 0.95, up: 0.14, ratio: [0.86, 0.6], levels: 2, shell: 36, leaf: { spray: 'feather', size: 2.0, per: 9, rad: 1.4, tint: C('#8fb458') }, bark: C('#6a5b4b') },
  // semal, the silk-cotton: a straight buttressed column with its limbs in storeys
  semal: { trunk: { h: 16.5, r: 0.36, lean: 0.05, crook: 0.05, flare: 1.1, ribs: 5, bark: 1 }, along: 0.42, belly: 0.2, layers: 4, scaffold: [14, 16], spread: 1.25, up: 0.24, ratio: [0.25, 0.5], levels: 2, shell: 14, leaf: { spray: 'palmate', size: 1.9, per: 6, rad: 1.15, tint: C('#8aac52') }, bark: C('#b3a892') },
  // sal: tall clean stem, dense dark oval crown; the forest tree of the foothills and Chota Nagpur
  sal: { trunk: { h: 12.5, r: 0.24, lean: 0.06, crook: 0.06 }, along: 0.46, belly: 0.4, scaffold: [7, 8], spread: 0.68, up: 0.45, ratio: [0.27, 0.55], levels: 2, shell: 26, leaf: { spray: 'broad', size: 1.9, per: 6, rad: 1.2, tint: C('#7a9a4a') }, bark: C('#6d5b4b') },
  // teak: pale straight stem, open crown of very large leaves
  teak: { trunk: { h: 11, r: 0.19, lean: 0.12, crook: 0.1, bark: 1 }, along: 0.52, belly: 0.5, scaffold: [6, 7], spread: 0.72, up: 0.35, ratio: [0.3, 0.52], levels: 2, shell: 16, leaf: { spray: 'broad', size: 2.5, per: 5, rad: 1.25, tint: C('#93ab50') }, bark: C('#b3a288') },
  // rainforest tree: buttressed pale trunk under a broad, layered dark crown
  jungle: { trunk: { h: 14, r: 0.36, lean: 0.08, crook: 0.08, flare: 1.3, ribs: 6, bark: 1 }, along: 0.56, belly: 0.55, scaffold: [7, 9], spread: 0.98, up: 0.22, ratio: [0.38, 0.55], levels: 2, shell: 40, leaf: { spray: 'dense', size: 2.6, per: 8, rad: 1.75, tint: C('#668f42') }, bark: C('#a89c88') },
  // the giants that stand head and shoulders over the roof of the forest
  giant: { trunk: { h: 24, r: 0.46, lean: 0.05, crook: 0.05, flare: 1.7, ribs: 6, bark: 1 }, along: 0.7, belly: 0.5, scaffold: [8, 9], spread: 1.05, up: 0.2, ratio: [0.26, 0.55], levels: 2, shell: 34, leaf: { spray: 'compound', size: 2.9, per: 8, rad: 1.9, tint: C('#7fa04c') }, bark: C('#b8ad98') },
  sheesham: { trunk: { h: 6.2, r: 0.2, lean: 0.25, crook: 0.2 }, along: 0.42, belly: 0.4, scaffold: [6, 7], spread: 0.78, up: 0.35, ratio: [0.48, 0.55], levels: 2, shell: 18, leaf: { spray: 'compound', size: 1.7, per: 6, rad: 1.05, tint: C('#89af52') }, bark: C('#6b5947') },
  rubber: { trunk: { h: 10, r: 0.13, lean: 0.1, crook: 0.07, flare: 0.3, bark: 1 }, along: 0.6, belly: 0.4, scaffold: [5, 6], spread: 0.6, up: 0.55, ratio: [0.3, 0.5], levels: 2, shell: 12, leaf: { spray: 'palmate', size: 1.7, per: 6, rad: 1.1, tint: C('#86ae50') }, bark: C('#c0b39c') },
  // palash, the flame of the forest: crooked, few leaves, orange blossom
  palash: { trunk: { h: 3.8, r: 0.2, lean: 0.5, crook: 0.42 }, along: 0.55, belly: 0.5, scaffold: [4, 5], spread: 0.88, up: 0.2, ratio: [0.62, 0.55], levels: 2, shell: 8, bloom: { frac: 0.45, tint: C('#ff5a1c') }, leaf: { spray: 'broad', size: 1.6, per: 6, rad: 1.0, tint: C('#8fa654') }, bark: C('#7d6f5e') },
  oak: { trunk: { h: 5.4, r: 0.3, lean: 0.3, crook: 0.28, bark: 1 }, along: 0.48, belly: 0.45, scaffold: [6, 7], spread: 0.95, up: 0.2, ratio: [0.6, 0.55], levels: 2, shell: 34, leaf: { spray: 'dense', size: 1.75, per: 7, rad: 1.2, tint: C('#6c8248') }, bark: C('#6f6151') },
  rhodo: { trunk: { h: 3.8, r: 0.2, lean: 0.4, crook: 0.35 }, along: 0.5, belly: 0.4, scaffold: [5, 6], spread: 0.85, up: 0.2, ratio: [0.55, 0.55], levels: 2, shell: 18, bloom: { frac: 0.35, tint: C('#e0203c') }, leaf: { spray: 'palmate', size: 1.4, per: 7, rad: 1.0, tint: C('#5f7e44') }, bark: C('#7a5c4a') },
  // casuarina: feathery grey-green spire of the coastal shelter belts
  casuarina: { trunk: { h: 12, r: 0.14, lean: 0.06, crook: 0.05, flare: 0.3 }, along: 0.2, belly: 0.2, scaffold: [13, 15], spread: 0.75, up: 0.3, ratio: [0.17, 0.5], levels: 1, shell: 26, leaf: { spray: 'pine', size: 1.7, per: 8, rad: 1.0, tint: C('#8b9f70') }, bark: C('#75645a') },
  // chir pine: tall reddish stem, bare below, tufts of long needles above
  chir: { trunk: { h: 15, r: 0.24, lean: 0.08, crook: 0.06 }, along: 0.5, belly: 0.25, scaffold: [12, 14], spread: 1.02, up: 0.28, ratio: [0.18, 0.5], levels: 1, shell: 14, leaf: { spray: 'pine', size: 1.8, per: 10, rad: 1.0, tint: C('#7d9a5c') }, bark: C('#8a6a58') },
  // false ashoka: the slender dark green spire planted in rows at stations, schools and offices
  ashoka: { trunk: { h: 8.4, r: 0.1, lean: 0.03, crook: 0.03, flare: 0.3 }, along: 0.1, belly: 0.12, scaffold: [17, 19], spread: 1.2, up: -0.1, droop: 0.8, ratio: [0.095, 0.5], levels: 1, shell: 18, leaf: { spray: 'long', size: 1.05, per: 6, rad: 0.55, tint: C('#6d9248') }, bark: C('#75655a') },
  // flame tree: flat feathery umbrella with orange-red bloom on the upper boughs
  gulmohar: { trunk: { h: 3.1, r: 0.23, lean: 0.35, crook: 0.25, bark: 1 }, scaffold: [5, 6], spread: 1.08, up: 0.12, ratio: [0.95, 0.6], levels: 2, shell: 24, bloom: { frac: 0.42, tint: C('#ff6a2c') }, leaf: { spray: 'feather', size: 1.6, per: 8, rad: 1.05, tint: C('#93c15c') }, bark: C('#9a8c78') },
  // a dead tree still standing
  snag: { trunk: { h: 6.5, r: 0.2, lean: 0.3, crook: 0.25, bark: 1 }, along: 0.45, scaffold: [5, 6], spread: 0.8, up: 0.2, ratio: [0.4, 0.5], levels: 2, bare: true, bark: C('#a89c8a') },
};
const COUNT = { forest: 3, jungle: 3, jamun: 2, giant: 2, snag: 1 }, SECOND = { forest: ['dense', 'compound', 'broad'], jungle: ['dense', 'palmate', 'dense'], mango: ['dense', 'dense'], giant: ['compound', 'dense'], tall: ['compound', 'long'], oak: ['dense', 'compound'] };
function speciesVariant(kind, v) { // every variant has its own skeleton, size, colour and sometimes its own leaves
  const sp = SPECIES[kind], r = rng(kind.length * 131 + v * 977), k = 0.85 + r() * 0.3, lf = sp.leaf, spec = { ...sp, trunk: { ...sp.trunk, h: sp.trunk.h * k } };
  if (lf) spec.leaf = { ...lf, spray: (SECOND[kind] || [])[v] || lf.spray, tint: lf.tint.clone().offsetHSL((r() - 0.5) * 0.045, (r() - 0.5) * 0.1, (r() - 0.5) * 0.07) }; return growTree(spec, kind.length * 7 + v * 101 + 3);
}
const PALM = C('#a99c86');
// coconut: a slim ringed stem that leans and curves up, two dozen feather leaves from upright to hanging, nuts below them
function coconut(v) {
  const t = new Plant(31 + v * 17), r = t.r, H = [9.2, 11.6, 13.8][v], bow = [1.9, 1.1, 2.6][v], pts = [], radii = []; for (let i = 0; i <= 8; i++) { const f = i / 8; pts.push(v3(bow * Math.sin(f * 1.45) * f, H * f, 0.35 * Math.sin(f * 3 + v))); radii.push(lerp(0.19, 0.115, Math.pow(f, 0.6))); }
  t.tube(pts, radii, 7, PALM, { bark: 2, flare: 0.7 }); const top = pts[8].clone(); top.y += 0.15; t.tube([pts[8], v3(top.x, top.y + 0.75, top.z)], [0.15, 0.06], 5, C('#8d9a55'), { bark: 2, shade: false });
  const n = 25; for (let k = 0; k < n; k++) { const f = k / (n - 1), old = f > 0.88, len = lerp(3.4, 4.9, Math.min(1, f * 2.2)) * (0.9 + r() * 0.2); t.frond(v3(top.x, top.y + 0.55 - f * 0.5, top.z), k * GOLD + r() * 0.3, len, len * 0.36, lerp(1.25, -0.75, Math.pow(f, 0.85)), 1.15 + r() * 0.5 + (old ? 0.2 : 0), SPRAY.frond, C(old ? '#a8925c' : k % 3 === 0 ? '#a6bf62' : k % 3 === 1 ? '#8fae54' : '#7f9f4c'), { fold: old ? 0.9 : 0.42 + f * 0.35, twist: (r() - 0.5) * 0.9 }); }
  for (let k = 0; k < 7; k++) { const a = k * GOLD; t.knob(v3(top.x + Math.cos(a) * 0.27, top.y - 0.1 - (k % 3) * 0.16, top.z + Math.sin(a) * 0.27), 0.13, C(k % 3 ? '#6f7f36' : '#7a6636')); } return t.geometry();
}
// areca: a dozen metres of stem no thicker than an arm, with a small tuft on top
function areca(v) { const t = new Plant(90 + v * 20), r = t.r, H = 10.5 + v * 1.8, lean = 0.25 + v * 0.3, pts = [0, 0.33, 0.66, 1].map((f) => v3(lean * f * f, H * f, 0.1 * Math.sin(f * 4))), top = pts[3]; t.tube(pts, [0.085, 0.075, 0.07, 0.065], 5, C('#b3aa90'), { bark: 2, flare: 0.4 }); t.tube([top, v3(top.x, top.y + 0.85, top.z)], [0.085, 0.05], 5, C('#7f9a4a'), { bark: 1, shade: false }); for (let k = 0; k < 10; k++) { const f = k / 9; t.frond(v3(top.x, top.y + 0.8, top.z), k * GOLD, 1.9 + r() * 0.4, 0.85, lerp(1.3, -0.2, f), 1.5 + r() * 0.5, SPRAY.frond, C(k % 2 ? '#8fae54' : '#7b9b48'), { fold: 0.35, seg: 4, twist: (r() - 0.5) * 0.6 }); } return t.geometry(); }
// palmyra (toddy) palm: thick dark column, a round head of stiff fans over a skirt of dead ones
function palmyra(v) {
  const t = new Plant(140 + v * 40), r = t.r, H = 9.5 + v * 2.6, pts = [0, 0.12, 0.4, 0.7, 1].map((f) => v3(0.25 * f * f, H * f, 0)), M = v3(0.25, H + 0.4, 0), R = v3(2.4, 2.4, 2.4); t.tube(pts, [0.3, 0.24, 0.21, 0.2, 0.21], 8, C('#7d7264'), { bark: 2, flare: 0.5 });
  for (let k = 0; k < 34; k++) { const f = k / 33, dead = f > 0.8, a = k * GOLD, e = lerp(1.4, dead ? -1.25 : -0.55, f), sz = 1.9 + r() * 0.3, d = v3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), l = 0.95 + r() * 0.25, p = M.clone().addScaledVector(d, l + sz * 0.42), c = C(dead ? '#a89468' : k % 2 ? '#7e9a52' : '#93ad60'), K = [0, 0, 0, 0, 0, 0];
    const tone = (X, Y, Z) => { const nx = (X - M.x) / R.x, ny = (Y - M.y) / R.y + 0.4, nz = (Z - M.z) / R.z, q = Math.hypot(nx, ny, nz) || 1, ao = 0.62 + 0.38 * clamp(q, 0, 1); K[0] = nx / q; K[1] = ny / q; K[2] = nz / q; K[3] = c.r * ao; K[4] = c.g * ao; K[5] = c.b * ao; return K; };
    const up = v3(-Math.cos(a) * Math.sin(e), Math.cos(e), -Math.sin(a) * Math.sin(e)), side = v3(-Math.sin(a), 0, Math.cos(a)), n = up.multiplyScalar(0.8).addScaledVector(side, (r() - 0.5) * 1.5).normalize(), u = d.clone().cross(n).normalize(), w = n.clone().cross(u).normalize(), T = SPRAY.fan, o = t.leaf.size; // the fan's stalk points back to the stem
    for (const E of [-0.5, 0.5]) for (const g of [-0.5, 0.5]) { const s = Math.sign(w.dot(d)) || 1, X = p.x + (u.x * g + w.x * s * E) * sz, Y = p.y + (u.y * g + w.y * s * E) * sz, Z = p.z + (u.z * g + w.z * s * E) * sz, q = tone(X, Y, Z); for (const S of [t.leaf, t.dark]) S.put(X, Y, Z, q[0], q[1], q[2], T[0] + T[2] * (g + 0.5), T[1] + T[3] * (E + 0.5), q[3], q[4], q[5]); } for (const [S, b] of [[t.leaf, o], [t.dark, t.dark.size - 4]]) S.quad(b, b + 1, b + 2, b + 3);
    if (!dead && k % 2) t.tube([M, M.clone().addScaledVector(d, l)], [0.035, 0.02], 3, C('#8d9558'), { bark: 1, shade: false }); }
  return t.geometry();
}
// bamboo: a clump of long culms bending outwards under their leaves
function bamboo(v) {
  const t = new Plant(12 + v * 9), r = t.r, n = 22, M = v3(0, 7, 0), R = v3(4.4, 5.6, 4.4), lq = quality();
  for (let k = 0; k < n; k++) { const a = r() * PI * 2, h = 7.5 + r() * 5.5, b = 0.3 + r() * 0.75, out = h * (0.1 + r() * 0.26), pts = [], bend = 1.5 + r() * 1.2; for (let i = 0; i <= 4; i++) { const f = i / 4; pts.push(v3(Math.cos(a) * (b + out * Math.pow(f, 2.2) * bend * 0.62), h * (f - 0.13 * f * f * f * bend * 0.6), Math.sin(a) * (b + out * Math.pow(f, 2.2) * bend * 0.62))); }
    t.tube(pts, [0.055, 0.052, 0.045, 0.032, 0.012], 4, C(k % 5 === 0 ? '#b7a765' : k % 2 ? '#93a552' : '#7f9548'), { bark: 1, flare: 0 }); for (let i = 1; i <= 4; i++) t.dome(pts[i].clone().lerp(pts[i - 1], r() * 0.5), 0.75 + i * 0.12, Math.round((i === 1 ? 2 : 4) * lq + 0.4), 1.5, SPRAY.long, C(k % 3 ? '#a4bb60' : '#90ab55'), M, R, { low: 0.64 }); }
  return t.geometry();
}
// Himalayan deodar and its snow-laden sister: a straight furrowed stem with level, slightly hanging tiers of needles
function deodar(seed, snowy) {
  const t = new Plant(seed), r = t.r, H = 12 + r() * 4, lq = quality(), M = v3(0, H * 0.48, 0), R = v3(3.2, H * 0.55, 3.2), K = [0, 0, 0, 0, 0, 0]; t.tube([0, 0.25, 0.5, 0.75, 1].map((f) => v3((r() - 0.5) * 0.12 * f, H * f, (r() - 0.5) * 0.12 * f)), [0.27, 0.21, 0.15, 0.09, 0.025], 7, C('#6b5445'), { flare: 0.5 });
  const tiers = Math.round(H * 1.05), snow = C('#edf4fb');
  for (let i = 0; i < tiers; i++) { const f = i / (tiers - 1), y = lerp(H * 0.13, H * 0.985, f), rad = lerp(3.3, 0.42, Math.pow(f, 0.9)) * (0.85 + r() * 0.3), n = Math.max(3, Math.round(lerp(8, 3, f)));
    for (let k = 0; k < n; k++) { const a = (k / n) * PI * 2 + i * 1.7 + r() * 0.4, L = rad * (0.8 + r() * 0.35), sag = 0.14 + r() * 0.12, cx = Math.cos(a), cz = Math.sin(a); if (L > 1.1) t.tube([v3(0, y, 0), v3(cx * L * 0.85, y - L * sag, cz * L * 0.85)], [0.05 * (1 - f * 0.6), 0.015], 3, C('#5a4636'), { shade: false });
      const c = r() < 0.5 ? C('#5d8757') : C('#4f7a50'), m = Math.max(1, Math.round((L > 1.6 ? 3 : 2) * lq)); for (let q = 0; q < m; q++) { const g = (q + 0.62) / m, x = cx * L * g, z = cz * L * g, Y = y - L * sag * g, sz = Math.max(0.95, L * (m === 1 ? 1.4 : 0.92)) * (0.9 + r() * 0.25);
        for (const w of snowy ? [0, 1] : [0]) { const cc = w ? snow : c, tone = (X, YY, Z) => { const e = Math.hypot(X, Z) / rad, nx = X / R.x * 1.3, ny = 0.75, nz = Z / R.z * 1.3, l = Math.hypot(nx, ny, nz), ao = (0.5 + 0.5 * clamp(e, 0, 1)) * (0.85 + 0.15 * f); K[0] = nx / l; K[1] = ny / l; K[2] = nz / l; K[3] = cc.r * ao; K[4] = cc.g * ao; K[5] = cc.b * ao; return K; }; t.card(x, Y + w * 0.07, z, cx * (0.72 + sag) + (r() - 0.5) * 0.5, 1, cz * (0.72 + sag) + (r() - 0.5) * 0.5, r() * 6.283, sz * (w ? 0.86 : 1), sz * (w ? 0.86 : 1), SPRAY.fir, tone); } } } }
  return t.geometry();
}
// banana: soft green stems with great arching leaves, near homes and in wet corners
function banana(seed) { const t = new Plant(seed), r = t.r; for (let k = 0; k < 5; k++) { const a0 = r() * PI * 2, d = k ? 0.7 + r() * 0.5 : 0, x = Math.cos(a0) * d, z = Math.sin(a0) * d, h = 1.3 + r() * 1.5, top = v3(x + (r() - 0.5) * 0.3, h, z + (r() - 0.5) * 0.3); t.tube([v3(x, 0, z), top], [0.12, 0.075], 6, C('#a3ab6a'), { bark: 1 }); for (let j = 0; j < 8; j++) { const f = j / 7, L = 1.9 + r() * 0.9; t.frond(v3(top.x, top.y - 0.1, top.z), j * GOLD + r(), L, 0.62, lerp(1.42, 0.35, f), 1.1 + f * 1.1 + r() * 0.4, SPRAY.banana, C(j === 7 ? '#c0ac6c' : j % 2 ? '#a8cf68' : '#94bf5a'), { fold: 0.3 + r() * 0.25, twist: (r() - 0.5) * 1.1, seg: 4 }); } } return t.geometry(); }
// bushes: stems with domes of leaves down to the ground
function bush(tint, spray, seed, h, wide, { bloom = null, n = 6, per = 9, size = 1.1 } = {}) {
  const t = new Plant(seed), r = t.r, M = v3(0, h * 0.42, 0), R = v3(wide * 0.62, h * 0.62, wide * 0.62), p = Math.max(5, Math.round(per * quality()));
  for (let k = 0; k < n; k++) { const a = k * GOLD + r(), d = k ? (0.35 + 0.65 * r()) * wide * 0.36 : 0, y = h * (k ? 0.34 + 0.36 * r() : 0.66), q = v3(Math.cos(a) * d, y, Math.sin(a) * d); t.tube([v3(q.x * 0.15, 0, q.z * 0.15), v3(q.x * 0.6, y * 0.55, q.z * 0.6), q], [0.04, 0.03, 0.012], 3, C('#6d5a47'), { bark: 1, flare: 0.2, shade: false }); t.dome(q, h * (0.36 + r() * 0.12), p, size, SPRAY[spray], tint, M, R, { low: 0.66 }); if (bloom) t.dome(q, h * 0.46, Math.ceil(p * 0.6), size * 0.75, SPRAY[spray], bloom, M, R, { low: 0.85 }); }
  return t.geometry();
}
// a fallen trunk with the stubs of its branches, grown over with moss
function log(v) { const t = new Plant(601 + v * 7), r = t.r, L = 4.2 + v * 2.4, R = 0.2 + v * 0.07, col = C(v ? '#6f7356' : '#7c705c'), pts = [0, 0.3, 0.62, 1].map((f) => v3((f - 0.5) * L, R * 0.75 + f * (1 - f) * 0.35, Math.sin(f * 4 + v) * 0.16)); t.tube(pts, [R * 1.15, R, R * 0.85, R * 0.55], 7, col, { bark: 1 }); for (let k = 0; k < 4; k++) { const f = 0.35 + 0.18 * k, p = v3((f - 0.5) * L, R, 0), a = r() * 3; t.tube([p, v3(p.x + 0.3, R + 0.35 + r() * 0.6, Math.cos(a) * 0.7), v3(p.x + 0.7 + r() * 0.5, R + 0.2 + r() * 0.8, Math.cos(a) * 1.3)], [0.06, 0.04, 0.012], 4, col, { bark: 1, shade: false }); } if (v) for (let k = 0; k < 7; k++) { const a = k * 0.9; t.tube([v3(-L / 2, R * 0.8, 0), v3(-L / 2 - 0.12, Math.max(0.03, R * 0.8 + Math.sin(a) * 0.75), Math.cos(a) * 0.8)], [0.1, 0.02], 3, col, { bark: 0, shade: false }); } return t.geometry(); }

export const TREES = {};
export function initTrees() {
  if (TREES.neem) return TREES;
  TREES.palm = [0, 1, 2].map(coconut); TREES.areca = [0, 1].map(areca); TREES.palmyra = [0, 1].map(palmyra); TREES.bamboo = [0, 1].map(bamboo);
  TREES.pine = [deodar(101, false), deodar(203, false)]; TREES.snowpine = [deodar(307, true), deodar(409, true)]; TREES.banana = [banana(71), banana(74)];
  TREES.shrub = [bush(C('#93b45c'), 'compound', 10, 1.5, 2.5), bush(C('#7f9f50'), 'palmate', 13, 1.35, 2.2, { size: 1 }), bush(C('#88a852'), 'dense', 23, 1.8, 2.7)];
  TREES.thicket = [bush(C('#7d9f4c'), 'compound', 41, 3.1, 4.4, { n: 9, per: 10, size: 1.7 }), bush(C('#86a650'), 'broad', 43, 2.6, 4.0, { n: 8, per: 9, size: 1.6 })]; // karvi and lantana, taller than a man
  TREES.dryshrub = [bush(C('#b0ab70'), 'feather', 11, 1.2, 2.1), bush(C('#9c9862'), 'feather', 14, 0.95, 1.8)];
  TREES.bougain = [bush(C('#8fae5a'), 'compound', 17, 1.9, 2.6, { bloom: C('#f0469c') }), bush(C('#8fae5a'), 'compound', 19, 1.6, 2.5, { bloom: C('#ff8a4a') })]; // colour along fences, stations and road edges all year round
  TREES.log = [log(0), log(1)];
  for (const k of Object.keys(SPECIES)) TREES[k] = Array.from({ length: COUNT[k] || 2 }, (_, i) => speciesVariant(k, i));
  return TREES;
}
// how far the crown of a kind reaches from its stem, at size 1
const REACH = {};
export const reachOf = (kind) => (REACH[kind] ??= Math.max(0, ...(initTrees()[kind] || []).map((g) => { if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; return Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z); })));
