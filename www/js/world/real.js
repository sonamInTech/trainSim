// Real land: a stretch of India as the maps have it (route.real). Heights, land cover, buildings, roads and water come from one file
// in assets/real, made by scripts/real/bake.py. Unlike the invented country of terrain.js it lies in true map position and reaches
// 9 km to either side: near the track a strip that follows the rails (cuttings, banks, portals), beyond it square tiles that get
// coarser with distance. x is metres east, z metres south; y = 0 is the level of the rails at the start of the line.
//   RealLand     the data, the shape of the ground, and the streaming of tiles, houses, roads and lakes
//   RealGround   what the rest of the game asks for: ground.height(s, d)
import { THREE, clamp, lerp, smooth, noise2, fbm, hash2, rng } from '../lib/util.js';
import { Ground } from './terrain.js';
import { section, cutSlope, CREST } from './tunnel.js';
import { Builder, buildHouse } from './buildings.js';
import { cityLook, rollHouse } from './cityStyles.js';
import { featureMats } from './features.js';
import { NIGHT_U } from './nature.js';
import { LAYER as LAY } from './facades.js';

const FILES = new Map();
async function unpack(b64) { const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }
// Read before the world is built; the world itself is put together without waiting. Without the file the route still runs, on invented land.
export function loadReal(id) {
  if (!FILES.has(id)) FILES.set(id, (async () => {
    const D = await (await fetch('assets/real/' + id + '.json')).json();
    const heights = async (g) => { const b = await unpack(g.d), n = g.w * g.h, v = new Int16Array(n); for (let j = 0, i = 0; j < g.h; j++) for (let c = 0, a = 0; c < g.w; c++, i++) v[i] = a = (a + (b[i] | b[n + i] << 8)) << 16 >> 16; g.v = v; g.d = null; };
    const bytes = async (g) => { g.v = await unpack(g.d); g.d = null; };
    await Promise.all([heights(D.near), heights(D.far), bytes(D.cover), bytes(D.coverFar), (async () => { D.bld.v = new Int16Array((await unpack(D.bld.d)).buffer); D.bld.d = null; })()]);
    FILES.get(id).data = D; return D;
  })().catch((e) => { FILES.delete(id); throw e; }));
  return FILES.get(id);
}
export const realData = (route) => (route && route.real && FILES.get(route.real) || {}).data || null;

const TREES = 1, SHRUB = 2, CROP = 4, BUILT = 5, BARE = 6, WATER = 8, STRIP = 60;
const D_STRIP = [-60, -52, -45, -38, -32, -27, -22, -18, -14.5, -11.5, -9, -6.5, -4.6, -2, 0, 2.6, 5.3, 8, 10, 12.5, 15.5, 19, 23, 28, 33, 39, 46, 53, 60];
const HALF = [5.6, 4.3, 3.4, 2.6, 1.6], REACH = [6000, 3500, 1700, 900, 420]; // half width of a road and how far off it is still drawn, by class

export class RealLand {
  constructor(data, route, path, layout, net) {
    Object.assign(this, { data, route, path, layout, net }); this.group = new THREE.Group(); this.bore = section(!!route.double); this.tiles = new Map(); this.jobs = []; this.p = {}; this.q = { s: 0, d: 0 }; for (const st of layout.stations) { const w = path.world(st.s); st.lx = w.x; st.lz = w.z; }
    const C = data.cover, n = Math.floor((path.length - 1) / 10), R = 640, m = R / C.res, best = new Float32Array(C.w * C.h).fill(1e9), idx = this.idx = new Int16Array(C.w * C.h).fill(-1);
    // nearest place on the line for every 20 m of land beside it
    for (let i = 0; i <= n; i++) { const x = path.X[i * 10], z = path.Z[i * 10], ci = Math.round((x - C.x0) / C.res), cj = Math.round((z - C.z0) / C.res); for (let j = Math.max(0, cj - m); j <= Math.min(C.h - 1, cj + m); j++) for (let c = Math.max(0, ci - m); c <= Math.min(C.w - 1, ci + m); c++) { const dx = C.x0 + c * C.res - x, dz = C.z0 + j * C.res - z, d = dx * dx + dz * dz, k = j * C.w + c; if (d < best[k] && d < R * R) { best[k] = d; idx[k] = i; } } }
    this.n10 = n; this.taken = new Uint8Array(Math.ceil(C.w * 2) * Math.ceil(C.h * 2)); // 10 m squares under houses and roads: nothing grows there
    this.sortHouses(); this.sortRoads(); this.water = this.makeWater(); this.group.add(this.water);
  }
  /* ---------- the ground ---------- */
  spline(g, x, z) { // smooth surface through the height points
    const u = clamp((x - g.x0) / g.res, 1, g.w - 2.001), v = clamp((z - g.z0) / g.res, 1, g.h - 2.001), i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), a = u - i, b = v - j, A = g.v, w = g.w;
    const u0 = 0.5 * (0.5 - a) ** 2, u1 = 0.75 - a * a, u2 = 0.5 * (0.5 + a) ** 2, r = (k) => u0 * A[k - 1] + u1 * A[k] + u2 * A[k + 1], k = j * w + i;
    return (0.5 * (0.5 - b) ** 2 * r(k - w) + (0.75 - b * b) * r(k) + 0.5 * (0.5 + b) ** 2 * r(k + w)) * g.k;
  }
  raw(x, z) { // height of the land by the map
    const N = this.data.near, F = this.data.far, e = Math.min(x - N.x0, N.x0 + (N.w - 1) * N.res - x, z - N.z0, N.z0 + (N.h - 1) * N.res - z); if (e <= 30) return this.spline(F, x, z) - this.data.datum;
    const h = this.spline(N, x, z) - this.data.datum; return e > 400 ? h : lerp(this.spline(F, x, z) - this.data.datum, h, smooth(30, 400, e));
  }
  cell(x, z) { const C = this.data.cover, i = Math.round((x - C.x0) / C.res), j = Math.round((z - C.z0) / C.res); return i < 0 || j < 0 || i >= C.w || j >= C.h ? -1 : j * C.w + i; }
  cover(x, z) { const k = this.cell(x, z); if (k >= 0) return this.data.cover.v[k]; const F = this.data.coverFar, i = Math.round((x - F.x0) / F.res), j = Math.round((z - F.z0) / F.res); return i < 0 || j < 0 || i >= F.w || j >= F.h ? TREES : F.v[j * F.w + i]; }
  share(kind, x, z, r) { let n = 0; for (const [a, b] of [[0, 0], [1, 0.3], [-1, -0.3], [0.3, -1], [-0.3, 1]]) if (this.cover(x + a * r, z + b * r) === kind) n++; return n / 5; }
  wet(x, z) { const C = this.data.cover, u = (x - C.x0) / C.res, v = (z - C.z0) / C.res, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= C.w - 1 || j >= C.h - 1) return this.cover(x, z) === WATER ? 1 : 0; const a = u - i, b = v - j, k = j * C.w + i, W = (q) => (C.v[q] === WATER ? 1 : 0); return lerp(lerp(W(k), W(k + 1), a), lerp(W(k + C.w), W(k + C.w + 1), a), b); }
  base(x, z) { const h = this.raw(x, z), w = this.wet(x, z); return h + 1.5 * fbm(x / 64, z / 64, 3) * (1 - w) - 4.2 * smooth(0.3, 0.8, w); }
  // where on the line a point lies: { s, d } or null when it is further off than 600 m
  near(x, z) {
    const k = this.cell(x, z), i0 = k < 0 ? -1 : this.idx[k]; if (i0 < 0) return null; const P = this.path; let i = i0, bd = 1e12;
    for (let q = Math.max(0, i0 - 3); q <= Math.min(this.n10, i0 + 3); q++) { const dx = x - P.X[q * 10], dz = z - P.Z[q * 10], d = dx * dx + dz * dz; if (d < bd) { bd = d; i = q; } }
    let p = P.at(i * 10, this.p), s = clamp(i * 10 + (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), 0, P.length - 1.01); p = P.at(s, p); s = clamp(s + (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), 0, P.length - 1.01); p = P.at(s, p);
    this.q.s = s; this.q.d = -(x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h); return this.q;
  }
  surface(x, z) { const h = this.base(x, z), q = this.near(x, z); return !q || Math.abs(q.d) > 170 ? h : this.shape(h, x, z, q.s, q.d); }
  // what the railway did to the hillside: benches, cuttings, banks, bridges, tunnels
  shape(nat, x, z, s, d) {
    const p = this.path.at(s, {}), form = p.y - 0.64, T = this.route.tunnels, bore = this.bore; let e = Math.max(0, Math.abs(d) - 4.6, 0), port = null, out = 1e9;
    const nd = this.net ? this.net.graph.nearest(s, d, true) : 1e9; e = Math.min(e, Math.max(0, nd - 4.6)); if (d > 0 && d < 5.3) e = 0;
    for (const st of this.layout.stations) { const ds = Math.max(st.s0 - 45 - s, s - st.s1 - 45, 0); if (ds < 90) e = Math.min(e, Math.max(-40 - d, d - (st.rightMax + 12), 0) + ds * 0.8); }
    for (const t of T) { const o = s < t.s0 ? t.s0 - s : s > t.s1 ? s - t.s1 : 0; if (o < out) { out = o; port = t; } }
    const rough = 1 + 0.16 * noise2(x / 23, z / 23) + 0.1 * noise2(x / 9, z / 9), dc = d - bore.c, ad = Math.abs(dc), lat = ad < 70 ? 14 + 16 * Math.cos(ad / 70 * Math.PI / 2) : 14 * (1 - smooth(70, 170, ad));
    if (out === 0) { // over the bore
      const inn = Math.min(s - port.s0, port.s1 - s), dip = (1 - smooth(4, 52, inn)) * (1 - smooth(bore.R + 6, 58, ad)), hill = Math.max(nat, p.y + lat * rough);
      return Math.max(lerp(hill, p.y + CREST, dip), ad < bore.R + 4 ? p.y + CREST - 0.6 : -1e9);
    }
    let h = nat; if (out < 130) { const i = T.indexOf(port), o = s < port.s0 ? T[i - 1] : T[i + 1], gap = o ? (s < port.s0 ? port.s0 - o.s1 : o.s0 - port.s1) : 1e9, reach = Math.min(120, gap * 0.8), hill = Math.max(nat, p.y + lat * rough * (1 - smooth(0, reach, out))), dip = (1 - smooth(reach * 0.35, reach, out)) * (1 - smooth(bore.R + 6, 58, ad)); h = lerp(hill, p.y + CREST * (1 - 0.75 * smooth(4, 90, out)) * (0.85 + 0.15 * rough), dip); const E = Math.max(bore.lo - d, d - bore.hi, 0); if (h > form) h = lerp(Math.min(h, form + E * cutSlope(out) * (1 + (rough - 1) * 1.6 * smooth(18, 40, out))), h, smooth(16, 60, E)); }
    const up = form + e * (0.85 + 0.25 * rough) + smooth(0, 60, e) * e * 0.4, dn = form - e * 0.66, far = smooth(18, 80, e); h = lerp(clamp(h, dn, up), h, far); if (e < 7 && h < form) h = lerp(form, h, smooth(0, 7, e));
    for (const b of this.route.bridges) { const u = Math.abs(s - b.s) / (b.len / 2); if (u < 1.05) { const k = (1 - smooth(0.62, 1.03, u)) * (1 - smooth(50, 110, Math.abs(d))) * (1 - smooth(1, 12, nat - p.y)); if (k > 0) h = lerp(h, Math.min(nat, p.y - b.depth), k); } }
    return h;
  }
  woods(s, d) { const w = this.path.world(s, d, 0), c = this.cover(w.x + 11 * noise2(w.x / 17, w.z / 17), w.z + 11 * noise2(w.x / 17 + 9, w.z / 17)); return c === TREES ? 1 : c === SHRUB ? 0.5 : 0; }
  // may nothing grow at (s, d)? small: grass and flowers
  bare(s, d, small) {
    if (!small && Math.abs(d - 2.6) < 22 && !this.route.tunnels.some((t) => s > t.s0 + 7 && s < t.s1 - 7)) return true; // the railway keeps its margin clear, and the outside camera its view
    const w = this.path.world(s, d, 0), { x, z } = w, C = this.data.cover; if (Math.abs(d) > 24) { const q = this.near(x, z); if (q && Math.abs(q.d - 2.6) < (small ? 7.5 : 17) && Math.abs(q.d) < Math.abs(d) - 4 && !this.route.tunnels.some((t) => q.s > t.s0 + 7 && q.s < t.s1 - 7)) return true; } // the line comes round again
    const i = Math.floor((x - C.x0) / 10 + 1), j = Math.floor((z - C.z0) / 10 + 1); if (this.taken[j * C.w * 2 + i]) return true; if (this.wet(x, z) > 0.12) return true;
    const c = this.cover(x, z); if (c === BUILT) return hash2(x * 3 | 0, z * 3 | 0) < (small ? 0.4 : 0.55); if (c === CROP) return small ? hash2(Math.floor(x / 40), Math.floor(z / 30)) < 0.4 : hash2(x * 3 | 0, z * 3 | 0) < 0.9; return c === BARE && hash2(x | 0, z | 0) < 0.8;
  }
  /* ---------- meshes of the ground ---------- */
  paint(x, z, slope, r, col, land, i) { const n = 0.88 + 0.18 * noise2(x / 35, z / 35), rock = smooth(1.0, 1.7, slope + 0.35 * noise2(x / 30, z / 30)); col[i * 3] = lerp(0.36 * n, 0.4, rock); col[i * 3 + 1] = lerp(0.5 * n, 0.36, rock); col[i * 3 + 2] = lerp(0.28 * n, 0.31, rock); land[i * 4] = this.share(TREES, x, z, r); land[i * 4 + 1] = this.share(CROP, x, z, r) * (1 - smooth(0.25, 0.5, slope)); land[i * 4 + 2] = this.share(BUILT, x, z, r); land[i * 4 + 3] = rock; }
  mesh(pos, uv, col, land, nor, idx, mat) { const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k)); A('position', pos, 3); A('uv', uv, 2); A('color', col, 3); A('aLand', land, 4); A('aBeach', new Float32Array(pos.length / 3), 1); g.setIndex(idx); if (nor) A('normal', nor, 3); else g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
  // the strip along the rails
  *stripGen(s0, s1, mat) {
    const rowS = [], D = D_STRIP, cols = D.length + 2, T = this.route.tunnels, P = this.path, p = {}; for (let s = s0; s < s1 - 0.01; s += 8) rowS.push(s); rowS.push(s1); for (const t of T) for (const e of [t.s0 - 0.3, t.s0 + 0.3, t.s1 - 0.3, t.s1 + 0.3]) if (e > s0 && e < s1) rowS.push(e); rowS.sort((a, b) => a - b);
    const N = rowS.length * cols, pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), col = new Float32Array(N * 3), land = new Float32Array(N * 4);
    for (let r = 0; r < rowS.length; r++) {
      if (r % 2 === 1) yield; const s = rowS[r], under = T.some((t) => s >= t.s0 && s <= t.s1); P.at(s, p); const rx = -Math.sin(p.h), rz = Math.cos(p.h); let last = 0;
      for (let c = 0; c < cols; c++) { const k = clamp(c - 1, 0, D.length - 1), skirt = c === 0 || c === cols - 1, d = D[k], x = p.x + rx * d, z = p.z + rz * d, i = r * cols + c, y = this.shape(this.base(x, z), x, z, s, d); pos[i * 3] = x; pos[i * 3 + 1] = y - (skirt ? 4 : 0); pos[i * 3 + 2] = z; uv[i * 2] = x / 1200; uv[i * 2 + 1] = 1 - ((under ? d + 45 * (d < 0 ? -1 : 1) : d) + 620) / 1240; this.paint(x, z, c > 1 && !skirt ? Math.abs(y - last) / (D[k] - D[k - 1]) : 0, 8, col, land, i); last = y; }
    }
    yield; const idx = [], holed = (s) => T.some((t) => s >= t.s0 && s <= t.s1), [dl, dr] = this.bore.top;
    for (let r = 0; r < rowS.length - 1; r++) for (let c = 0, gate = holed(rowS[r]) !== holed(rowS[r + 1]); c < cols - 1; c++) { if (gate && c > 0 && c < cols - 2 && D[c - 1] >= dl && D[c] <= dr) continue; const a = r * cols + c, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    return this.mesh(pos, uv, col, land, null, idx, mat);
  }
  // one square of land, 20 x 20 cells, with a skirt that hides the joint to a coarser neighbour
  *tileGen(x0, z0, size) {
    const n = 20, c = size / n, w = n + 3, H = new Float32Array(w * w), N = (n + 1) * (n + 1), pos = new Float32Array((N + 4 * (n + 1)) * 3), uv = new Float32Array(pos.length / 3 * 2), col = new Float32Array(pos.length), land = new Float32Array(pos.length / 3 * 4), nor = new Float32Array(pos.length), hide = Math.max(34, STRIP - 1.45 * c);
    for (let j = 0; j < w; j++) { if (j % (c < 30 ? 3 : 6) === 2) yield; for (let i = 0; i < w; i++) H[j * w + i] = this.surface(x0 + (i - 1) * c, z0 + (j - 1) * c); }
    for (let j = 0, o = 0; j <= n; j++) { if (j % 7 === 6) yield; for (let i = 0; i <= n; i++, o++) {
      const x = x0 + i * c, z = z0 + j * c, k = (j + 1) * w + i + 1, gx = (H[k + 1] - H[k - 1]) / (2 * c), gz = (H[k + w] - H[k - w]) / (2 * c), l = 1 / Math.hypot(gx, 1, gz), q = this.near(x, z), d = q ? clamp(q.d, -600, 600) : 600; let y = H[k]; if (q && Math.abs(q.d) < hide) y -= 4;
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; nor[o * 3] = -gx * l; nor[o * 3 + 1] = l; nor[o * 3 + 2] = -gz * l; uv[o * 2] = x / 1200; uv[o * 2 + 1] = 1 - (d + 620) / 1240; this.paint(x, z, Math.hypot(gx, gz), Math.max(8, c * 0.45), col, land, o); } }
    const idx = [], g = n + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * g + i; idx.push(a, a + g, a + 1, a + 1, a + g, a + g + 1); }
    let o = N; const deep = 3 + c * 0.5; for (const [f, flip] of [[(i) => i, 0], [(i) => n * g + i, 1], [(i) => i * g, 1], [(i) => i * g + n, 0]]) { for (let i = 0; i <= n; i++, o++) { const a = f(i); for (const [A, k] of [[pos, 3], [uv, 2], [col, 3], [land, 4], [nor, 3]]) for (let e = 0; e < k; e++) A[o * k + e] = A[a * k + e]; pos[o * 3 + 1] -= deep; if (i) { const b = f(i - 1), u = o - 1; if (flip) idx.push(b, u, a, a, u, o); else idx.push(b, a, u, a, o, u); } } }
    return this.mesh(pos, uv, col, land, nor, idx, this.mat);
  }
  // which squares are wanted from here: fine ones round the viewer, coarse ones further off; an old one stays until the new is ready
  layTiles(x, z) {
    const show = new Set(), F = this.data.far, top = 3840, want = [];
    const visit = (tx, tz, size) => { const key = size + ':' + tx + ':' + tz, dx = Math.max(tx - x, x - tx - size, 0), dz = Math.max(tz - z, z - tz - size, 0), d = Math.hypot(dx, dz), t = this.tiles.get(key); let ok = false;
      if (size > 240 && d < size * 0.85) { const h = size / 2, kids = [[0, 0], [h, 0], [0, h], [h, h]].map(([a, b]) => visit(tx + a, tz + b, h)); if (kids.every((k) => k.ok)) { for (const k of kids) for (const q of k.list) k.own.add(q); return { ok: true, list: kids.flatMap((k) => k.list), own: new Set() }; } }
      if (t && t.mesh) ok = true; else want.push([d - (size > 1000 ? 4000 : 0), key, tx, tz, size]); return { ok, list: ok ? [key] : [], own: new Set() }; };
    for (let tx = Math.floor(F.x0 / top) * top; tx < F.x0 + F.w * F.res; tx += top) for (let tz = Math.floor(F.z0 / top) * top; tz < F.z0 + F.h * F.res; tz += top) if (Math.hypot(Math.max(tx - x, x - tx - top, 0), Math.max(tz - z, z - tz - top, 0)) < 9000) for (const k of visit(tx, tz, top).list) show.add(k);
    for (const [k, t] of this.tiles) if (t.mesh) { t.mesh.visible = show.has(k); if (t.mesh.visible) t.seen = this.clock; else if (this.clock - t.seen > 25) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); this.tiles.delete(k); } }
    want.sort((a, b) => a[0] - b[0]); this.want = want;
  }
  /* ---------- houses ---------- */
  sortHouses() { // by squares of 500 m; every house keeps its number, so it looks the same from afar and close by
    const B = this.data.bld, C = this.data.cover, W = C.w * 2; this.cells = new Map();
    for (let i = 0; i < B.n; i++) { const x = B.v[i * 4] / 2, z = B.v[i * 4 + 1] / 2, l = (B.v[i * 4 + 2] >> 8) & 127, w = (B.v[i * 4 + 2] & 255) / 4, a = B.v[i * 4 + 3] / 1000, q = this.near(x, z), r = Math.min(9, l / 2);
      if (q) { const half = Math.max(w, l) * 0.5; if (Math.abs(q.d - 2.6) < 9 + half * 0.8 && !this.route.tunnels.some((t) => q.s > t.s0 + 12 && q.s < t.s1 - 12)) continue; if (this.layout.stations.some((st) => q.s > st.s0 - 70 && q.s < st.s1 + 70 && q.d > -44 - half && q.d < st.rightMax + 10 + half)) continue; }
      const k = Math.floor(x / 500) + ',' + Math.floor(z / 500); let c = this.cells.get(k); if (!c) this.cells.set(k, c = { x: Math.floor(x / 500) * 500, z: Math.floor(z / 500) * 500, list: [], roads: [] }); c.list.push({ i, x, z, l, w, a, off: q ? Math.abs(q.d) : 700, s: q ? q.s : 0 });
      for (let u = -l / 2; u <= l / 2 + 0.1; u += Math.max(5, l / 6)) for (const v of [-w / 2 - 1, 0, w / 2 + 1]) { const X = Math.floor((x + u * Math.cos(a) - v * Math.sin(a) - C.x0) / 10 + 1), Z = Math.floor((z + u * Math.sin(a) + v * Math.cos(a) - C.z0) / 10 + 1); if (X >= 0 && X < W && Z >= 0) this.taken[Z * W + X] = 1; } }
  }
  // kind, height and colours by size of the footprint, the place and its style
  look(h) {
    const r = rng(h.i * 131 + 17), area = h.l * h.w, st = this.layout.stations.reduce((b, q) => (Math.hypot(q.lx - h.x, q.lz - h.z) < Math.hypot(b.lx - h.x, b.lz - h.z) ? q : b)), S = st.style2 ||= cityLook(st, 'konkan'), town = this.cover(h.x, h.z) === BUILT && Math.hypot(st.lx - h.x, st.lz - h.z) < 2600;
    let kind, fl; if (area > 420) { kind = town && r() < 0.6 ? 'apt' : 'shed'; fl = kind === 'apt' ? 3 + Math.floor(r() * 3) : 1; } else if (area > 170 && h.w > 8) { kind = town ? (r() < 0.55 ? 'apt' : 'villa') : r() < 0.6 ? 'villa' : 'bungalow'; fl = kind === 'apt' ? 3 + Math.floor(r() * 2) : kind === 'villa' ? 2 : 1; } else if (area > 60 && h.w > 5.4) { kind = r() < (town ? 0.4 : 0.8) ? 'bungalow' : 'villa'; fl = kind === 'villa' ? 1 + Math.floor(r() * 2) : 1; } else { kind = 'low'; fl = 1; }
    const H = kind === 'low' || kind === 'shed' ? null : rollHouse({ ...S, main: { [kind]: 1 }, edge: { [kind]: 1 }, mid: { [kind]: 1 } }, 'mid', r, { k: 1, d: 100 }), pitched = kind === 'low' || kind === 'bungalow' || kind === 'shed' || (H && H.roof);
    return { r, S, kind, fl, H, pitched, col: new THREE.Color(H ? H.col : ['#d9cfba', '#c9b596', '#e4ddd0', '#b9a48a', '#cfd6d2', '#a9604a'][Math.floor(r() * 6)]).multiplyScalar(0.82 + r() * 0.18), roof: new THREE.Color(kind === 'shed' ? ['#8fa0a8', '#7f97a6', '#a9aca8'][Math.floor(r() * 3)] : (H && H.roof === 'tin') || (kind === 'low' && r() < 0.45) ? ['#8d999d', '#7c8f9a', '#9a7a64', '#5f86a0'][Math.floor(r() * 4)] : ['#a4593f', '#94503a', '#b0694c'][Math.floor(r() * 3)]) };
  }
  levels(h) { let a = 1e9, b = -1e9; const c = Math.cos(h.a), s = Math.sin(h.a); for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const y = this.surface(h.x + u * h.l / 2 * c - v * h.w / 2 * s, h.z + u * h.l / 2 * s + v * h.w / 2 * c); a = Math.min(a, y); b = Math.max(b, y); } return [a, b]; }
  *farHouses(cell) { // walls and roof only, one mesh for the whole square
    const n = cell.list.length, pos = [], nor = [], col = [], idx = [], win = []; let fl = 0, low = 0; const quad = (a, b, c, d, C, k) => { const o = pos.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; for (const q of [a, b, c, d]) { pos.push(...q); nor.push(nx / l, ny / l, nz / l); col.push(C.r * k, C.g * k, C.b * k); } { const w = Math.hypot(ux, uy, uz), m = Math.max(1, Math.round(w / 3)); if (fl) win.push(0, -low, m, -low, m, fl, 0, fl); else win.push(0, -9, 0, -9, 0, -9, 0, -9); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (let e = 0; e < n; e++) { if (e % 10 === 9) yield; const h = cell.list[e], K = h.K ||= this.look(h), [lo, hi] = h.lv ||= this.levels(h), top = hi + (K.kind === 'shed' ? 6.5 : K.kind === 'low' ? 2.7 : 0.4 + K.fl * 3.2), c = Math.cos(h.a), s = Math.sin(h.a), P = (u, v, y) => [h.x + u * c - v * s, y, h.z + u * s + v * c], a = h.l / 2, b = h.w / 2, base = Math.max(lo - 0.6, hi - 9); fl = K.kind === 'shed' ? 0 : K.fl; low = (hi - base) / 3.2;
      quad(P(-a, b, base), P(a, b, base), P(a, b, top), P(-a, b, top), K.col, 0.74); quad(P(a, -b, base), P(-a, -b, base), P(-a, -b, top), P(a, -b, top), K.col, 0.74); quad(P(a, b, base), P(a, -b, base), P(a, -b, top), P(a, b, top), K.col, 0.74); quad(P(-a, -b, base), P(-a, b, base), P(-a, b, top), P(-a, -b, top), K.col, 0.74);
      fl = 0; if (K.pitched) { const o = 0.4, ri = top + Math.min(3.4, b * 0.62), A = a + o, B = b + o, i = Math.min(A - 0.3, B); quad(P(-A, B, top - 0.1), P(A, B, top - 0.1), P(A - i, 0, ri), P(-A + i, 0, ri), K.roof, 1); quad(P(A, -B, top - 0.1), P(-A, -B, top - 0.1), P(-A + i, 0, ri), P(A - i, 0, ri), K.roof, 1); quad(P(A, B, top - 0.1), P(A, -B, top - 0.1), P(A - i, 0, ri), P(A - i, 0, ri + 0.01), K.roof, 0.95); quad(P(-A, -B, top - 0.1), P(-A, B, top - 0.1), P(-A + i, 0, ri), P(-A + i, 0, ri + 0.01), K.roof, 0.95); }
      else { quad(P(-a, b, top), P(a, b, top), P(a, -b, top), P(-a, -b, top), GREY, 1); if (h.l * h.w > 60) for (const [u, y] of [[-0.3, 1.5]]) { const x = u * a; quad(P(x - 0.8, 0.8, top), P(x + 0.8, 0.8, top), P(x + 0.8, 0.8, top + y), P(x - 0.8, 0.8, top + y), DARK, 1); quad(P(x - 0.8, 0.8, top + y), P(x + 0.8, 0.8, top + y), P(x + 0.8, -0.8, top + y), P(x - 0.8, -0.8, top + y), DARK, 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aWin', new THREE.Float32BufferAttribute(win, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, FARM.house ||= farMat()); m.castShadow = m.receiveShadow = true; return m;
  }
  *nearHouses(cell, lite) { // the same houses as they are seen from the train, by the building kit of the cities
    const B = new Builder({ tile: 260 }), g = new THREE.Group();
    for (let e = 0; e < cell.list.length; e++) { if (e % 3 === 2) yield; const h = cell.list[e], K = h.K ||= this.look(h), [lo, hi] = h.lv ||= this.levels(h), { r, S, H, kind } = { ...K, r: rng(h.i * 77 + 5) }, face = -h.a + (hash2(h.i, 7) < 0.5 ? Math.PI : 0); let l = h.l, w = h.w;
      B.lod = (h.off < 95 ? 0 : h.off < 190 ? 1 : 2) + (lite ? 1 : 0); B.at(h.x, h.z, hi + 0.06, face); if (hi - lo > 0.3) B.box(0, Math.max(lo - hi - 0.8, -9), 0, l + 0.1, Math.min(hi - lo + 0.78, 8.98), w + 0.1, '#716e68');
      if (kind === 'low') { B.box(0, 0, 0, l, 2.7, w, K.col); B.box(l * 0.15, 0, w / 2 + 0.02, 1, 2, 0.06, '#4b3a2c'); B.box(-l * 0.22, 1, w / 2 + 0.02, 0.9, 0.9, 0.06, '#33383a'); B.roof('gable', -l / 2, l / 2, -w / 2, w / 2, 2.7, Math.min(2.2, w * 0.3), LAY.tile, K.roof, { over: 0.5, wall: LAY.plain, wallCol: K.col }); }
      else if (kind === 'shed') { B.box(0, 0, 0, l, 6.2, w, K.col, LAY.tin, 0.3); B.roof('gable', -l / 2, l / 2, -w / 2, w / 2, 6.2, Math.min(4, w * 0.18), LAY.tin, K.roof, { over: 0.4, k: 0.12, wall: LAY.tin, wallCol: K.col }); B.box(0, 0, w / 2 + 0.04, Math.min(5, l * 0.3), 4.4, 0.08, '#5a6a72', LAY.tin, 0.3); }
      else buildHouse(B, kind, l, w, { ...H, kind, fl: K.fl, col: K.col, r, S, signs: [0], shop: H.shop && h.off < 400 && hash2(h.i, 3) < 0.3 }); B.b = B.t.main; }
    yield* B.buildGen(g); return g;
  }
  /* ---------- roads ---------- */
  // Main roads are joined into through routes first: traffic runs along them (lanes), and where one meets the railway it climbs a
  // bridge over it. A point of a road is [x, z, y once known, least height or undefined, over the rails?]
  sortRoads() {
    const C = this.data.cover, W = C.w * 2, mark = (x, z) => { const X = Math.floor((x - C.x0) / 10 + 1), Z = Math.floor((z - C.z0) / 10 + 1); if (X >= 0 && X < W && Z >= 0 && Z < C.h * 2) this.taken[Z * W + X] = 1; };
    const put = (k, pts) => { for (let i = 0; i < pts.length - 1; i += 31) { const run = pts.slice(i, i + 32), m = run[run.length >> 1], cx = Math.floor(m[0] / 500), cz = Math.floor(m[1] / 500), q = cx + ',' + cz; let c = this.cells.get(q); if (!c) this.cells.set(q, c = { x: cx * 500, z: cz * 500, list: [], roads: [] }); c.roads.push([k, run]); } };
    const dense = (P, step) => { const out = [[P[0], P[1]]]; for (let i = 0; i < P.length - 2; i += 2) { const L = Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]), n = Math.max(1, Math.round(L / step)); for (let j = 1; j <= n; j++) out.push([lerp(P[i], P[i + 2], j / n), lerp(P[i + 1], P[i + 3], j / n)]); } for (const p of out) mark(p[0], p[1]); return out; };
    const main = []; for (const r of this.data.roads) { if (r[0] > 2) put(r[0], dense(r.slice(1), 11)); else main.push({ k: r[0], p: r.slice(1), used: false }); }
    const ends = new Map(), key = (x, z) => x + ',' + z; for (const m of main) for (const e of [0, 1]) { const q = e ? key(m.p.at(-2), m.p.at(-1)) : key(m.p[0], m.p[1]); (ends.get(q) || ends.set(q, []).get(q)).push([m, e]); }
    const flip = (p) => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; }; this.lanes = [];
    for (const m of main) { if (m.used) continue; m.used = true; let line = m.p; for (let side = 0; side < 2; side++) { for (let g = 0; g < 60; g++) { const n = line.length, tx = line[n - 2] - line[n - 4], tz = line[n - 1] - line[n - 3], tl = Math.hypot(tx, tz) || 1; let best = null, bc = 0.6; for (const [o, e] of ends.get(key(line[n - 2], line[n - 1])) || []) { if (o.used || Math.abs(o.k - m.k) > 1) continue; const q = e ? flip(o.p) : o.p, ux = q[2] - q[0], uz = q[3] - q[1], c = (ux * tx + uz * tz) / ((Math.hypot(ux, uz) || 1) * tl); if (c > bc) { bc = c; best = [o, q]; } } if (!best) break; best[0].used = true; line = line.concat(best[1].slice(2)); } line = flip(line); }
      const pts = dense(line, 13), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      let pd = null; for (let i = 0; i < pts.length; i++) { const q = this.near(pts[i][0], pts[i][1]), d = q ? q.d - 2.6 : null, open = q && !this.route.tunnels.some((t) => q.s > t.s0 + 4 && q.s < t.s1 - 4); if (open && pd !== null && Math.abs(d) < 40 && Math.abs(pd) < 40 && Math.sign(d) !== Math.sign(pd) && !this.layout.stations.some((st) => q.s > st.s0 - 20 && q.s < st.s1 + 20)) { const y = this.path.at(q.s, {}).y + 8.5; for (let j = 0; j < pts.length; j++) { const D = Math.abs(cum[j] - cum[i]); if (D < 170) { pts[j][3] = Math.max(pts[j][3] ?? -1e9, y - Math.max(0, D - 18) * 0.068); if (D < 26) pts[j][4] = true; } } } pd = open ? d : null; }
      put(m.k, pts); if (cum.at(-1) > 160) this.lanes.push({ kind: 'real', id: 'm' + this.lanes.length, k: m.k, pts, cum, a: 0, b: cum.at(-1), d: 0, x: 0 }); }
  }
  roadLevel(p, tx, tz, w) { if (p[2] !== undefined) return p[2]; const [x, z] = p; let y = -1e9; for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 6], [0, -6]]) y = Math.max(y, this.surface(x - tz * w * u + tx * v, z + tx * w * u + tz * v)); p[5] = y; return (p[2] = Math.max(y, p[3] ?? -1e9) + 0.14); }
  *roadMesh(cell, major) {
    const g = new THREE.Group(), M = featureMats(), off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, bank = FARM.bank ||= new THREE.MeshStandardMaterial({ color: 0x8b7a62, roughness: 1 }), conc = FARM.deck ||= new THREE.MeshStandardMaterial({ color: 0xa9a398, roughness: 0.9, side: THREE.DoubleSide }), mats = [M.road, M.road, M.road, FARM.lane ||= new THREE.MeshStandardMaterial({ color: 0x5b5751, roughness: 0.95, ...off }), FARM.dirt ||= new THREE.MeshStandardMaterial({ color: 0x8a6d4c, roughness: 1, ...off })], by = new Map(), of = (m) => by.get(m) || by.set(m, { pos: [], nor: [], uv: [], idx: [] }).get(m); let n = 0;
    const strip = (b, prev, o, a) => { if (prev >= 0) b.idx.push(prev + a, prev + a + 1, o + a, prev + a + 1, o + a + 1, o + a); };
    for (const [k, run] of cell.roads) { if ((k < 3) !== major) continue; const w = HALF[k], b = of(mats[k]), e = of(bank), f = of(conc); let prev = -1, pe = -1, pf = -1, along = 0;
      for (let i = 0; i < run.length; i++) { if (++n % 12 === 0) yield; const p = run[i], [x, z] = p, a = run[Math.max(0, i - 1)], c = run[Math.min(run.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l, q = this.near(x, z), y = this.roadLevel(p, tx, tz, w); if (i) along += Math.hypot(x - run[i - 1][0], z - run[i - 1][1]);
        if (p[3] === undefined && q && Math.abs(q.d - 2.6) < 12 && !this.route.tunnels.some((t) => q.s > t.s0 + 20 && q.s < t.s1 - 20)) { prev = pe = pf = -1; continue; }
        const at = (B, u, yy, nx, ny) => { B.pos.push(x - tz * u, yy, z + tx * u); B.nor.push(-tz * nx, ny, tx * nx); B.uv.push(clamp((u / w + 1) / 2, 0.01, 0.99), along / 8); }, o = b.pos.length / 3; at(b, -w, y, 0, 1); at(b, w, y, 0, 1); strip(b, prev, o, 0); prev = o;
        const lift = y - 0.14 - (p[5] ?? y - 0.14); if (!p[4]) { const E = e.pos.length / 3, dr = 0.8 + lift, out = 0.9 + lift * 0.5; at(e, -w - out, y - dr, -0.7, 0.7); at(e, -w, y - 0.01, -0.7, 0.7); at(e, w, y - 0.01, 0.7, 0.7); at(e, w + out, y - dr, 0.7, 0.7); strip(e, pe, E, 0); strip(e, pe, E, 2); pe = E; } else pe = -1;
        if (lift > 1.2 || p[4]) { const F = f.pos.length / 3, u = w + 0.3, lo = p[4] ? -1.1 : -0.2; for (const [uu, yy, nx, ny] of [[-u, 0.9, -1, 0], [-u, lo, -1, 0], [u, 0.9, 1, 0], [u, lo, 1, 0], [-u, -1.1, 0, -1], [u, -1.1, 0, -1]]) at(f, uu, y + yy, nx, ny); if (pf >= 0) { strip(f, pf, F, 0); strip(f, pf, F, 2); if (p[4]) strip(f, pf, F, 4); } pf = F; if (p[4] && q && Math.abs(q.d - 2.6) > 9.5) { const P = f.pos.length / 3, lo2 = this.surface(x, z) - y - 1, c4 = [[-0.6, -w * 0.8], [0.6, -w * 0.8], [0.6, w * 0.8], [-0.6, w * 0.8]]; for (let e = 0; e < 4; e++) { const A = c4[e], D = c4[(e + 1) % 4], O = f.pos.length / 3; for (const [Q, yy] of [[A, -1], [D, -1], [D, lo2], [A, lo2]]) { f.pos.push(x + tx * Q[0] - tz * Q[1], y + yy, z + tz * Q[0] + tx * Q[1]); const m = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2], ml = Math.hypot(...m) || 1; f.nor.push((tx * m[0] - tz * m[1]) / ml, 0, (tz * m[0] + tx * m[1]) / ml); f.uv.push(0, 0); } f.idx.push(O, O + 1, O + 2, O, O + 2, O + 3); } pf = P - 6; } } else pf = -1; } }
    for (const [m, b] of by) if (b.idx.length) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); G.setIndex(b.idx); const q = new THREE.Mesh(G, m); q.receiveShadow = true; q.castShadow = m === conc; g.add(q); }
    return g;
  }
  // roads with traffic near a point, and where a vehicle stands at a distance along one
  lanesNear(x, z) { const out = []; for (const L of this.lanes) { let bd = 1e9, bi = 0; for (let i = 0; i < L.pts.length; i += 6) { const d = (L.pts[i][0] - x) ** 2 + (L.pts[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } } if (bd < 650 * 650) { L.x = L.cum[bi]; L.max = clamp(Math.round(L.b / (L.k ? 190 : 110)), 1, L.k ? 6 : 10); out.push(L); } } return out; }
  onLane(L, s) { let a = 0, b = L.cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L.cum[m] <= s) a = m; else b = m; } const p = L.pts[a], q = L.pts[b], l = L.cum[b] - L.cum[a] || 1, t = clamp((s - L.cum[a]) / l, 0, 1), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l, w = HALF[L.k], y0 = this.roadLevel(p, tx, tz, w), y1 = this.roadLevel(q, tx, tz, w); return { x: lerp(p[0], q[0], t), z: lerp(p[1], q[1], t), y: lerp(y0, y1, t), tx, tz, grade: Math.atan2(y1 - y0, l) }; }
  /* ---------- lakes and rivers ---------- */
  makeWater() {
    const g = new THREE.Group(), mat = featureMats().river, low = (x, z) => { let m = 1e9; for (const [a, b] of [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]]) m = Math.min(m, this.raw(x + a, z + b)); return m; };
    const add = (pos, idx) => { const G = new THREE.BufferGeometry(), n = pos.length / 3, nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { nor[i * 3 + 1] = 1; uv[i * 2] = pos[i * 3] / 20; uv[i * 2 + 1] = pos[i * 3 + 2] / 20; } G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setIndex(idx); const m = new THREE.Mesh(G, mat); m.receiveShadow = true; g.add(m); };
    const even = (a) => { for (let k = 0; k < 6; k++) a = a.map((v, i) => (a[(i + a.length - 1) % a.length] + 2 * v + a[(i + 1) % a.length]) / 4); return a; };
    for (const w of this.data.water) {
      const P = []; for (let i = 0; i < w.p.length; i += 2) P.push(new THREE.Vector2(w.p[i], w.p[i + 1])); let lv = P.map((q) => low(q.x, q.y)); if (w.c !== 'river' && w.c !== 'stream') { const s = [...lv].sort((a, b) => a - b), y = s[Math.floor(s.length * 0.25)]; lv = lv.map(() => y - 0.4); } else lv = even(lv).map((y) => y - 0.9);
      const idx = THREE.ShapeUtils.triangulateShape(P, []).flatMap(([a, b, c]) => ((P[b].x - P[a].x) * (P[c].y - P[a].y) - (P[b].y - P[a].y) * (P[c].x - P[a].x) > 0 ? [a, c, b] : [a, b, c])); add(P.flatMap((q, i) => [q.x, lv[i], q.y]), idx); }
    for (const r of this.data.rivers) { if (r[0] < 10) continue; const pts = []; for (let i = 1; i < r.length - 2; i += 2) { const n = Math.max(1, Math.round(Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]) / 25)); for (let j = 0; j < n; j++) pts.push([lerp(r[i], r[i + 2], j / n), lerp(r[i + 1], r[i + 3], j / n)]); } if (pts.length < 3) continue;
      const lv = even(pts.map(([x, z]) => low(x, z))), pos = [], idx = []; pts.forEach(([x, z], i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / l * 13, nz = (c[0] - a[0]) / l * 13; pos.push(x + nx, lv[i] - 1.1, z + nz, x - nx, lv[i] - 1.1, z - nz); if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o, o - 1, o + 1); } }); if (idx.length) { const [a, b, c] = idx, cr = (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]); add(pos, cr > 0 ? idx.reverse() : idx); } }
    return g;
  }
  /* ---------- streaming ---------- */
  drop(c, k) { const m = c[k]; if (!m || m === 1) return; this.group.remove(m); m.traverse((o) => { if (o.geometry && !(o.geometry.userData || {}).shared) o.geometry.dispose(); }); c[k] = null; }
  *work(x, z) { // one piece at a time, the most wanted first
    if (this.want && this.want.length) { const [, key, tx, tz, size] = this.want[0]; this.tiles.set(key, { seen: this.clock }); const m = yield* this.tileGen(tx, tz, size); m.visible = false; this.group.add(m); this.tiles.set(key, { mesh: m, seen: this.clock }); this.stale = true; return; }
    let best = null, bd = 1e9; const lite = this.lite, far = lite ? 1400 : 2600; for (const c of this.cells.values()) { const d = Math.hypot(Math.max(c.x - x, x - c.x - 500, 0), Math.max(c.z - z, z - c.z - 500, 0)); c.dist = d;
      if (c.near && c.near !== 1 && d > 520) { this.drop(c, 'near'); if (c.far) c.far.visible = true; } if (c.far && c.far !== 1 && d > far + 400) this.drop(c, 'far'); if (c.major && d > 6400) this.drop(c, 'major'); if (c.minor && d > 1300) this.drop(c, 'minor');
      const try_ = (k, on, w) => { if (on && !c[k] && d * w < bd) { bd = d * w; best = [c, k]; } }; if (c.list.length) { try_('far', d < far, 1); try_('near', d < 330, 1.2); } if (c.roads.length) { try_('major', d < (lite ? 2500 : 6000), 0.7); try_('minor', d < 900, 1.1); } }
    if (!best) return; const [c, k] = best; c[k] = 1; const m = k === 'far' ? yield* this.farHouses(c) : k === 'near' ? yield* this.nearHouses(c, lite) : yield* this.roadMesh(c, k === 'major'); c[k] = m; this.group.add(m); if (k === 'near' && c.far && c.far !== 1) c.far.visible = false; if (k === 'far' && c.near && c.near !== 1) m.visible = false;
  }
  update(dt, cam, budget = 2.4) {
    this.clock = (this.clock || 0) + dt; const x = cam.x, z = cam.z, L = this.at ||= { x: 1e9, z: 0 }; if ((x - L.x) ** 2 + (z - L.z) ** 2 > 1600 || this.stale) { L.x = x; L.z = z; this.stale = false; this.layTiles(x, z); }
    const t = performance.now(); do { if (!this.job) this.job = this.work(x, z); if (this.job.next().done) { this.job = null; if (this.stale) { this.stale = false; this.layTiles(x, z); } } } while (performance.now() - t < budget);
    for (const c of this.cells.values()) if (c.near && c.near !== 1) for (const o of c.near.children) if (o.userData.nearOnly) { const a = o.userData.nearAt; o.visible = (a.x - x) ** 2 + (a.z - z) ** 2 < o.userData.nearOnly ** 2; }
  }
  preload(at) { this.clock ||= 0; this.at = { x: at.x, z: at.z }; for (let k = 0; k < 900; k++) { this.layTiles(at.x, at.z); const n = this.want.length; const j = this.work(at.x, at.z); let r = j.next(), any = !r.done; while (!r.done) r = j.next(); if (!n && !any) break; } this.layTiles(at.x, at.z); }
  dispose() { for (const t of this.tiles.values()) if (t.mesh) t.mesh.geometry.dispose(); for (const c of this.cells.values()) for (const k of ['near', 'far', 'major', 'minor']) this.drop(c, k); for (const m of this.water.children) m.geometry.dispose(); if (this.group.parent) this.group.parent.remove(this.group); }
}
// far houses: windows drawn by the shader, lit in some rooms after dark
function farMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); m.onBeforeCompile = (sh) => { sh.uniforms.uNightL = NIGHT_U;
    sh.vertexShader = 'attribute vec2 aWin; varying vec2 vWin;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWin = aWin;');
    sh.fragmentShader = 'uniform float uNightL; varying vec2 vWin; float wLit = 0.0;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  if (vWin.y > 0.0) { vec2 f = fract(vWin), fw = fwidth(vWin) + 0.02; vec2 e = smoothstep(vec2(0.24, 0.3) - fw, vec2(0.24, 0.3) + fw, f) * (1.0 - smoothstep(vec2(0.74, 0.76) - fw, vec2(0.74, 0.76) + fw, f)); float k = e.x * e.y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.055, 0.06), k * 0.85); wLit = k * step(0.62, fract(sin(dot(floor(vWin) + floor(vViewPosition.xy * 0.0), vec2(12.9, 78.2)) + vColor.r * 91.0) * 43758.5)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * wLit * uNightL * 0.9;'); }; m.customProgramCacheKey = () => 'realhouse'; return m;
}
const GREY = new THREE.Color('#a29d93'), DARK = new THREE.Color('#26282a'), FARM = {};

export class RealGround extends Ground {
  constructor(route, path, layout, net, land) { super(route, path, layout, net); this.land = land; }
  height(s, d) { const L = this.land; if (!L) return this.path.at(s, {}).y - 0.64; const p = this.path.at(s, {}), x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d; return Math.abs(d) <= STRIP ? L.shape(L.base(x, z), x, z, s, d) : L.surface(x, z); }
}
// The ground material of the region, with what the satellite saw: crowns of the forest from afar, a patchwork of fields, trodden earth in the towns
export function realGround(mat) {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat); mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r); sh.vertexShader = 'attribute vec4 aLand; varying vec4 vLand;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLand = aLand;');
    sh.fragmentShader = 'varying vec4 vLand;\nfloat fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' + sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  roughnessFactor = max(roughnessFactor, 0.94 * smoothstep(25.0, 110.0, length(vViewPosition) + (1.0 - smoothstep(0.93, 0.985, normalize(cross(dFdx(vWPos), dFdy(vWPos))).y * sign(cross(dFdx(vWPos), dFdy(vWPos)).y))) * 110.0)); // puddles near by and on level ground only').replace('#include <color_fragment>', `#include <color_fragment>
  { float far = length(vViewPosition); vec2 w = vWPos.xz; vec3 jit = vec3(n1.r - 0.5, n1.g - 0.5, n2.b - 0.5);
    // open hill grass: golden once the rains are over, green in them
    { float dry = clamp(uStraw * 1.6 + 0.25, 0.0, 1.0) * (1.0 - uWet) * (1.0 - vLand.w) * (1.0 - clamp(vLand.x * 0.8, 0.0, 1.0)), t = 0.5 + 0.5 * n2.r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.275, 0.205, 0.09) * (0.6 + 0.55 * n1.b) * t * 1.25, dry * 0.72 * smoothstep(0.3, 0.6, n2.g * 0.5 + n3.r * 0.5 + 0.1)); }
    { float lush = uWet * (1.0 - vLand.w * 0.7) * (1.0 - smoothstep(0.3, 0.8, vLand.z)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.112, 0.022) * (0.65 + 0.7 * n1.b) * (0.75 + 0.5 * n2.g), lush * 0.8 * smoothstep(8.0, 16.0, ad)); }
    // fields: holdings of a quarter hectare, turned a little from place to place, with bunds between them
    float crop = 0.0; if (vLand.y > 0.12) { float a = fHash(floor(w / 430.0)) * 3.0; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * w / vec2(47.0, 31.0), c = floor(q), f = abs(fract(q) - 0.5); float h = fHash(c), g = fHash(c + 7.3), fw = clamp(far * 0.0009, 0.012, 0.2); crop = smoothstep(0.42, 0.5, vLand.y + (fHash(c + 3.1) - 0.5) * 0.6);
      vec3 straw = vec3(0.30, 0.225, 0.105), fallow = vec3(0.19, 0.128, 0.078), green = vec3(0.085, 0.135, 0.032), fc = h < 0.46 ? straw : h < 0.72 ? fallow : green; fc *= 0.8 + 0.4 * g; fc *= 0.8 + 0.4 * n1.b; float bund = smoothstep(0.5 - fw * 1.6, 0.5 - fw * 0.4, max(f.x, f.y)); fc = mix(fc, vec3(0.105, 0.115, 0.045), bund * 0.75); diffuseColor.rgb = mix(diffuseColor.rgb, fc, crop * 0.88 * smoothstep(8.0, 16.0, ad)); }
    float town = smoothstep(0.2, 0.8, vLand.z + jit.y * 0.6); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.235, 0.19, 0.14) * (0.75 + 0.5 * n1.r), town * 0.6 * smoothstep(8.0, 16.0, ad));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.105, 0.08) * (0.6 + 0.8 * n1.g), vLand.w * 0.7); // black Deccan basalt
    // forest seen from above and afar: crowns, dark gaps between them
    float wood = smoothstep(0.2, 0.55, vLand.x + jit.z * 0.4) * (1.0 - vLand.w * 0.6); if (wood > 0.01) { float cr = texture2D(uNoise, w * 0.021).r * 0.5 + texture2D(uNoise, w * 0.0083 + 0.3).g * 0.5, k = smoothstep(0.3, 0.7, cr); vec3 can = mix(vec3(0.017, 0.03, 0.009), vec3(0.075, 0.1, 0.028), k) * (0.8 + 0.5 * n3.g); diffuseColor.rgb = mix(diffuseColor.rgb, can, wood * mix(0.4, 0.96, smoothstep(50.0, 240.0, far)) * smoothstep(9.0, 20.0, ad)); } }`);
  }; mat.customProgramCacheKey = () => key() + '-real'; return mat;
}
