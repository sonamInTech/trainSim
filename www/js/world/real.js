import { groundWalls } from './cull.js';
import { officeAt } from './biharStations.js';
// Real land: a stretch of India as the maps have it (route.real). Heights, land cover, buildings, roads, water, places and the colours
// of the ground seen from space come from assets/real/<id>/, made by scripts/real/make.py: line.json for the whole line with a coarse
// picture of its surroundings, s<k>.json for every 12 km, fetched ahead of the train and let go behind it. The land lies in true map
// position and reaches 9 km and more to either side: near the track a strip that follows the rails (cuttings, banks, portals), beyond it
// square tiles that get coarser with distance. x is metres east, z metres south; y = 0 is the rail level at the start of the line.
//   loadReal     fetches what is needed round a place; must be awaited before the World is made
//   RealLand     the shape and colour of the ground; streams sections, tiles, houses, works, roads, lakes
//   RealGround   what the rest of the game asks for: ground.height(s, d)
import { THREE, clamp, lerp, smooth, noise2, fbm, hash2, rng } from '../lib/util.js';
import { yardOf, onLine, BLOCK } from './sidings.js';
import { RoadMap, tidy, joinClass } from './way.js';
import { WAYS } from '../data/real/ways.js';
import { DOORS } from '../data/real/doors.js';
import { PondBed } from './pondBed.js';
import { decodeLine, footprint, crossTrackRadius, mapped, gridPoint } from './corridor.js';
import { Ground } from './terrain.js';
import { chenabWorks } from './chenab.js';
import { anjiWorks } from './anji.js';
import { section, roomOf, cutSlope, CREST, ROOF, bankAt, wingOf } from './tunnel.js';
import { Builder, buildHouse, KINDS } from './buildings.js';
import { cityLook, rollHouse, shrineOf } from './cityStyles.js';
import { villageLook, villageHouse, SHRINES, CIVIC, ICONS } from './landmarks.js';
import { dominantRegionAt } from './route.js';
import { stationLand, stationHalf, turnShift } from './station.js';
import { entranceBays } from './biharEntrance.js';
import { Precinct } from './precinct.js';
import { featureMats } from './features.js';
import { ductOf, dry } from './duct.js';
import { LAYER as LAY } from './facades.js';
import { NIGHT_U, waterMaterial } from './nature.js';
import { factory, PART } from './industry.js';
import { Roads, UNDER } from './roads.js';
import { greenAt, greenDot, share as grown } from './lush.js';
import { gatePlan, gateHas } from './gates.js';
import { under } from './bridgeLayout.js';

const FILES = new Map(), SEC = 12000, Q = 3840, SP = {}, SPV = new THREE.Vector3();
const bin = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const unzip = async (b64) => new Uint8Array(await new Response(new Blob([bin(b64)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const heights = (b, w, n) => { const v = new Int16Array(n); for (let i = 0; i < n; i += w) for (let c = 0, a = 0; c < w; c++) v[i + c] = a = (a + (b[i + c] | b[n + i + c] << 8)) << 16 >> 16; return v; };
async function picture(b64) { const im = await createImageBitmap(new Blob([bin(b64)], { type: 'image/webp' }), { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); im.close && im.close(); const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 1; return d; }
const file = async (id, name) => { const r = await fetch('assets/real/' + id + '/' + name + '.json'); if (!r.ok) throw new Error('map ' + id + '/' + name + ' ' + r.status); return r.json(); };
export class RealData {
  constructor(id) { this.id = id; this.sec = new Map(); }
  async open() {
    const [L, Y] = await Promise.all([file(this.id, 'line'), file(this.id, 'yards')]), F = L.far; this.yards = Y; this.datum = L.datum; this.n = L.n; this.line = decodeLine(this.id, L.line);
    const [d, c, p] = await Promise.all([unzip(F.d), unzip(F.c), picture(F.sat)]); this.far = { ...F, v: heights(d, F.w, F.w * F.h), c, sat: p, d: null }; return this;
  }
  ahead(s) { const out = []; for (let k = 0; k < this.n; k++) if ((k + 1) * SEC > s - 7000 && k * SEC < s + 9500 || k === this.n - 1 && s > k * SEC) out.push(k); return out; }
  load(k) { if (!this.sec.has(k)) { const p = this.read(k).then((d) => { p.data = d; return d; }, (e) => { this.sec.delete(k); throw e; }); this.sec.set(k, p); } return this.sec.get(k); }
  async read(k) { const D = await file(this.id, 's' + k), n = D.sq.length, [h, c, b, sat] = await Promise.all([unzip(D.h), unzip(D.c), unzip(D.b), picture(D.sat)]); D.h = heights(h, 131, n * 131 * 131); D.c = c; D.b = new Int16Array(b.buffer, b.byteOffset, D.bn * 5); D.sat = sat.data; return D; }
}
export async function loadReal(route, s = 0) { const id = route.real; for (const k of [...FILES.keys()]) if (k !== id) FILES.delete(k); /* one line at a time in memory */ if (!FILES.has(id)) { const p = new RealData(id).open(); FILES.set(id, p); p.catch(() => FILES.delete(id)); } const D = await FILES.get(id); FILES.get(id).data = D; route.line = D.line; await Promise.all(D.ahead(s).map((k) => D.load(k))); return D; }
export const realData = (route) => (route && route.real && FILES.get(route.real) || {}).data || null;

const TREES = 1, SHRUB = 2, GRASS = 3, CROP = 4, BUILT = 5, BARE = 6, WATER = 8, STRIP = 60, N_TILE = 20, LAYERS = 20;
export const D_STRIP = [-60, -56, -52, -48, -44, -40, -36, -32, -28.5, -25, -21.5, -18, -14.5, -11.5, -9, -6.5, -4.6, -2, 0, 2.6, 5.3, 8, 10, 12.5, 15.5, 19, 22.5, 26, 29.5, 33, 37, 41, 45, 49, 52.5, 56, 60]; // at most 4 m apart: between a siding and the road beside it there is a bank
const key = (a, b) => (a + 4096) * 8192 + b + 4096;
// vertices in small numbers: normals and colours in bytes instead of floats (24 bytes a vertex instead of 44)
function quantized(pos, nor, col, idx) { const g = new THREE.BufferGeometry(), n = pos.length / 3, N = new Int8Array(n * 4), C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) { N[i * 4 + e] = Math.round(nor[i * 3 + e] * 127); C[i * 4 + e] = Math.min(255, Math.round(Math.sqrt(Math.max(0, col[i * 3 + e])) * 255)); } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('aCol', new THREE.BufferAttribute(C, 4, true)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); return g; }

export class RealLand {
  constructor(data, route, path, layout, net) {
    Object.assign(this, { data, route, path, layout, net }); this.group = new THREE.Group(); this.bore = section(!!route.double); this.tiles = new Map(); this.p = {}; this.q = { s: 0, d: 0 }; this.rgb = [0, 0, 0]; for (const st of layout.stations) { const w = path.world(st.s); st.lx = w.x; st.lz = w.z; }
    this.sq = new Map(); this.secs = new Map(); this.cells = new Map(); this.lanes = []; this.pool = []; this.inbox = []; this.n10 = Math.floor((path.length - 1) / 10); this.last = null; this.lastK = -1; this.lcs = layout.crossings.map((c) => ({ ...c, ...(route.lc[c.s] || {}) })); for (const c of layout.crossings) Object.assign(c, route.lc[c.s] || {});
    this.duct = ductOf(route, path); this.roads = new Roads(this); this.hilly = !!route.hilly; if (this.hilly) this.roads.reach = 50; this.fields = []; this.spans = []; for (const b of route.bridges) { const p = this.spans.at(-1); if (p && p.more) { const a = p.s - p.len / 2, e = b.s + b.len / 2; p.s = (a + e) / 2; p.len = e - a; p.depth = Math.max(p.depth, b.depth); p.more = b.more; } else this.spans.push({ ...b }); } /* a long bridge comes in lengths: for the land it is one */ this.corridor = mapped(route);
    this.yards = net.yards; this.sidings = { runs: new Map(), close: (x, z, r = 4) => net.yards.near(x, z, r) < r };
    this.ponds = this.corridor ? new PondBed() : null;
    this.mid = route.double ? 2.65 : 0;
    this.scrub = 0.55 * (greenAt(route, path.length / 2)[4] - 0.4); this.scrub = clamp(this.scrub, 0, 0.6); this.rough = this.corridor ? 0.08 : this.hilly ? 1.5 : 0.3; this.clock = 0;
    // colours from space: the squares round the viewer in full (10 m a dot), everything else from the coarse picture
    const tex = new THREE.DataArrayTexture(new Uint8Array(384 * 384 * 4 * LAYERS), 384, 384, LAYERS); tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; this.satTex = tex; this.layers = Array(LAYERS).fill(null);
    const F = data.far; if (!F.lush) { F.lush = true; const G = greenAt(route, path.length / 2), N = 12, at = Array.from({ length: N + 1 }, (_, i) => { const s = path.length * i / N, w = path.world(s); return [w.x, w.z, greenAt(route, s)]; }), d = F.sat.data; for (let j = 0, n = 0; j < F.h; j++) for (let i = 0; i < F.w; i++, n++) { const x = F.x0 + i * F.res, z = F.z0 + j * F.res; let m = 1e18, g = G; if (route.biomes) for (const a of at) { const e = (a[0] - x) ** 2 + (a[1] - z) ** 2; if (e < m) { m = e; g = a[2]; } } greenDot(d, n * 4, grown(F.c[n], g, x, z), g); } } /* the land after the rains */
    const ft = new THREE.DataTexture(new Uint8Array(F.sat.data.buffer), F.w, F.h); ft.minFilter = THREE.LinearMipmapLinearFilter; ft.magFilter = THREE.LinearFilter; ft.generateMipmaps = true; ft.needsUpdate = true; this.farTex = ft;
    this.uni = { uSat: { value: tex }, uSatIdx: { value: new Int32Array(81).fill(-1) }, uSatO: { value: new THREE.Vector2(0, 0) }, uSatFar: { value: ft }, uFarR: { value: new THREE.Vector4(F.x0 - F.res / 2, F.z0 - F.res / 2, 1 / (F.w * F.res), 1 / (F.h * F.res)) }, uSunW: { value: new THREE.Vector3(0, 1, 0) } };
  }
  /* ---------- sections coming and going ---------- */
  *attach(D) {
    if (this.secs.has(D.k)) return; const S = { D, sq: [], cells: [], lanes: [], water: null, icons: [] }; this.secs.set(D.k, S); const P = this.path, [ox, oz] = D.o; if (this.duct) D.water = dry(D.water, D.o, this.duct);
    for (let i = 0; i < D.sq.length; i++) { const [a, b] = D.sq[i], q = { a, b, x0: a * Q, z0: b * Q, h: D.h.subarray(i * 17161, (i + 1) * 17161), c: D.c.subarray(i * 36864, (i + 1) * 36864), sat: D.sat.subarray(i * 589824, (i + 1) * 589824), idx: new Int16Array(36864).fill(-1), taken: new Uint8Array(147456), layer: -1, k: D.k };
      const best = new Float32Array(36864).fill(1e9), m = 32; for (let j = 0, n = 0; j <= this.n10; j++) { const x = P.X[j * 10] - q.x0, z = P.Z[j * 10] - q.z0; if (x < -640 || z < -640 || x > Q + 640 || z > Q + 640) { const far = Math.max(-x, -z, x - Q, z - Q); if (far > 700) j += Math.floor((far - 640) / 10); continue; } const ci = Math.round((x - 10) / 20), cj = Math.round((z - 10) / 20); for (let r = Math.max(0, cj - m); r <= Math.min(191, cj + m); r++) for (let c = Math.max(0, ci - m); c <= Math.min(191, ci + m); c++) { const dx = 10 + c * 20 - x, dz = 10 + r * 20 - z, d = dx * dx + dz * dz, k = r * 192 + c; if (d < best[k] && d < 409600) { best[k] = d; q.idx[k] = j; } } if (++n % 24 === 0) yield; }
      if (!D.lush) { const G = [], sc = this.route.biomes ? best.reduce((a, v, k) => (v < a[0] ? [v, q.idx[k] * 10] : a), [1e9, D.k * SEC + SEC / 2])[1] : 0; for (let j = 0; j < 192; j++) { if (j % 6 === 5) yield; for (let c = 0; c < 192; c++) { const n = j * 192 + c, s = this.route.biomes ? (q.idx[n] < 0 ? sc : q.idx[n] * 10) : 0, g = G[s / 500 | 0] ||= greenAt(this.route, s), k = grown(q.c[n], g, q.x0 + c * 20, q.z0 + j * 20), bank = q.c[n] === WATER ? 0 : 1 - smooth(26, 48, Math.sqrt(best[n])); if (k > 0.01 || bank > 0) for (let e = 0; e < 4; e++) greenDot(q.sat, ((j * 2 + (e >> 1)) * 384 + c * 2 + (e & 1)) * 4, k, g, bank); } } }
      S.sq.push(q); }
    D.lush = true;
    for (const q of S.sq) this.sq.set(key(q.a, q.b), q); this.last = null; this.moved = true;
    for (const c of this.cells.values()) if (c.list.length && S.sq.some((q) => c.x < q.x0 + Q && c.x + 500 > q.x0 && c.z < q.z0 + Q && c.z + 500 > q.z0)) { yield; for (const h of c.list) this.stand(h); } // houses of the section before that stand on this land
    // room for the landmarks: nothing else grows or stands there
    for (const i of this.route.icons || []) { const R = i.r || 0; if (!S.sq.some((q) => i.x > q.x0 - R && i.x < q.x0 + Q + R && i.z > q.z0 - R && i.z < q.z0 + Q + R)) continue; S.icons.push(i); for (let u = -R; u <= R; u += 9) for (let v = -R; v <= R; v += 9) if (u * u + v * v < R * R) this.mark(i.x + u, i.z + v); if (i.l && !this.fields.includes(i)) { const c = Math.cos(i.a) * i.l / 2, s = -Math.sin(i.a) * i.l / 2; i.h0 = this.raw(i.x - c, i.z - s); i.h1 = this.raw(i.x + c, i.z + s); this.fields.push(i); } if (i.l) for (let u = -i.l / 2; u <= i.l / 2; u += 9) for (let v = -465; v <= 60; v += 9) if (v > -130 || u > i.l * 0.15 && u < i.l * 0.36) this.mark(i.x + u * Math.cos(i.a) + v * Math.sin(i.a), i.z - u * Math.sin(i.a) + v * Math.cos(i.a)); }
    if (this.duct) for (let i = 0; i < this.duct.length; i += 4) for (const u of [-8, 0, 8]) for (const v of [-8, 0, 8]) this.mark(this.duct.X[i] + u, this.duct.Z[i] + v);
    if (this.ponds) yield* this.ponds.attach(S); yield* this.ebb(D); yield* this.shores(S);
    yield; S.water = yield* this.makeWater(D); this.group.add(S.water); yield* this.roads.build(D, S); S.built = true; yield* this.layYards(); yield* this.layDrives(); yield* this.sortHouses(D, S); yield* this.clearYards();
    for (const other of this.secs.values()) if (other!==S) for (const cell of other.cells) {
      if (!cell.list.length || !S.cells.some(c=>c.roads.length && Math.abs(c.x-cell.x)<=500 && Math.abs(c.z-cell.z)<=500)) continue;
      const safe=cell.list.filter(h=>this.roads.houseGap(h.x,h.z,h.l,h.w,h.a)>=1.15);
      if (safe.length!==cell.list.length) {
        this.drop(cell,'near'); this.drop(cell,'far'); cell.list=safe;
      }
      yield;
    }
    for (const [, t] of this.tiles) if (t.mesh && S.sq.some((q) => t.x < q.x0 + Q && t.x + t.size > q.x0 && t.z < q.z0 + Q && t.z + t.size > q.z0)) t.old = true; this.stale = true; // the land is laid once its roads are known
    for (const p of D.pts) { const x = p[1] + ox, z = p[2] + oz; if (p[0] >= 20 || p[4]) this.cellAt(S, x, z).pts.push([p[0], x, z, p[3]]); }
    for (const f of D.fac) this.cellAt(S, f[0] + ox, f[1] + oz).fac.push([f[0] + ox, f[1] + oz, f[2], f[3], f[4], f[7]]);
    for (const i of this.route.icons || []) if (S.sq.some((q) => i.x >= q.x0 && i.x < q.x0 + Q && i.z >= q.z0 && i.z < q.z0 + Q)) this.cellAt(S, i.x, i.z).icon = true;
    this.lanes.push(...S.lanes);
  }
  // The tracks beside the running lines, station by station, as soon as the land and the roads of all sections they reach into are there
  *layYards() {
    const N = this.layout.stations, P = this.path, id = this.route.real; for (const st of N) {
      if (this.sidings.runs.has(st.id)) continue; const list = this.data.yards[st.id], i = st.index, a = Math.max(0, st.s0 - 2100, i ? (N[i - 1].s1 + st.s0) / 2 : 0), b = Math.min(P.length, st.s1 + 2100, i < N.length - 1 ? (N[i + 1].s0 + st.s1) / 2 : 1e9); let all = true;
      for (let k = Math.floor(a / SEC); k <= Math.floor(b / SEC); k++) if (!(this.secs.get(Math.min(k, this.data.n - 1)) || {}).built) all = false; /* the last section is longer than 12 km */ if (!all) continue; if (!list) { this.sidings.runs.set(st.id, []); continue; } yield;
      // from metres round the station into the frame of the line
      const T = yield* onLine(P, list, gridPoint(id, st.lat, st.lon), a, b);
      // what stands in the way: the platforms with their buildings, water, steep ground, roads that are not carried over the tracks
      const seen = new Map(), land = st.side ? [-12.5, st.rightMax + 35] : [-41, st.rightMax + 4], bar = (s, d) => { const k = Math.round(s / 3) * 1024 + Math.round((d + 700) / 2.5); let v = seen.get(k); if (v === undefined) seen.set(k, v = this.barred(st, s, d)); return v; };
      const runs = yield* yardOf({ net: this.net, route: this.route, path: P }, st, T, { s0: a, s1: b }, land, bar); yield* this.yards.add(st.index, runs, (s, d, x, z) => { let h = this.ground0(x, z); for (const m of [13, 26]) for (let e = 0; e < 5; e++) if (this.drowned(x + TAP[e * 2] * m, z + TAP[e * 2 + 1] * m)) h = Math.max(h, this.waterTop + 1.5); return h; }, (x, z) => this.roads.level(x, z, null, 0.6, true)); /* a siding at a pond lies on a bank above it */ this.sidings.runs.set(st.id, runs); this.stale = true;
      // houses, pillars and squares of land made before the tracks were known
      for (const c of this.cells.values()) { if (!c.list.length && !c.piers.length) continue; yield; const l = c.list.filter((h) => { const r = Math.hypot(h.l, h.w) / 2 + 4, d = this.yards.near(h.x, h.z, r); return d >= r || d > Math.min(h.l, h.w) / 2 + 3 && !this.astride(h); }), q = c.piers.filter((p) => this.yards.near(p.x, p.z, 5) > 4.2); if (l.length < c.list.length) { this.drop(c, 'near'); this.drop(c, 'far'); c.list = l; } if (q.length < c.piers.length) { this.drop(c, 'major'); this.drop(c, 'minor'); c.piers = q; } }
      { const Q = this.yard(st), w = Q && P.world(Q.s, Q.line, 0); if (Q) for (const [, t] of this.tiles) if (t.mesh && Math.hypot(t.x + t.size / 2 - w.x, t.z + t.size / 2 - w.z) < t.size * 0.75 + 130) t.old = true; }
      for (const [, t] of this.tiles) if (t.mesh && this.yards.near(t.x + t.size / 2, t.z + t.size / 2, t.size * 0.75) < 1e9) t.old = true;
    }
  }
  // on the way to the station's door (doors.js): no siding lies there
  onWay(st, x, z) { const D = DOORS[this.route.real]?.[st.id]; if (D) for (let i = 0; i + 3 < D.length; i += 2) { const ux = D[i + 2] - D[i], uz = D[i + 3] - D[i + 1], t = clamp(((x - D[i]) * ux + (z - D[i + 1]) * uz) / (ux * ux + uz * uz || 1), 0, 1); if (Math.hypot(x - D[i] - ux * t, z - D[i + 1] - uz * t) < 8.5) return true; } return false; }
  barred(st, s, d) {
    const p = this.path.at(s, {}), y = p.y, x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d; const q = this.near(x, z); if (q && Math.abs(q.s - s) > 60 && Math.abs(q.d) < 40) return BLOCK; /* where the line winds it comes past here once more, far above or below */ if (this.onWay(st, x, z) || officeAt(st, s, d, 3) || this.ponds && Number.isFinite(this.ponds.at(x, z)) || this.wet(x, z) > 0.3) return BLOCK;
    if (Math.abs(d) > 24 && Math.abs(this.ground0(x, z) + 0.64 - y) > 6.5) return BLOCK; const e = this.roads.hit(x, z, false); if (e < 2.6) return BLOCK; if (e < 24) { /* between a track and a road that lies higher or lower there must be room for the bank */ const w = smooth(9, 80, this.net.nearTrack(s, d)), at = y + w * clamp(this.ground0(x, z) + 0.67 - y, -7, 7), v = this.roads.level(x, z, null, 24, true); if (v !== null && Math.abs(v - at) > 0.4 && e < (Math.abs(d) > 54 ? 7 + Math.abs(v - at) * 4 : 3.5 + Math.abs(v - at) * 2.6)) return BLOCK; } const r = this.roads.level(x, z, null, 2.4); return r !== null && r - y < 6.4 ? BLOCK : 0;
  }
  detach(k, keep = false) { const S = this.secs.get(k); if (!S) return; this.secs.delete(k); this.ponds?.detach(S); this.roads.leave(S); for (const q of S.sq) { if (this.sq.get(key(q.a, q.b)) === q) this.sq.delete(key(q.a, q.b)); if (q.layer >= 0) this.layers[q.layer] = null; } this.last = null; for (const c of S.cells) { for (const p of ['near', 'far', 'major', 'minor', 'works']) this.drop(c, p); this.cells.delete(c.key); } this.lanes = this.lanes.filter((l) => !S.lanes.includes(l)); if (S.water) { this.group.remove(S.water); S.water.traverse((o) => o.geometry && o.geometry.dispose()); } if (!keep) this.data.sec.delete(k); this.moved = true; }
  cellAt(S, x, z) { const cx = Math.floor(x / 500), cz = Math.floor(z / 500), k = S.D.k + ':' + cx + ',' + cz; let c = this.cells.get(k); if (!c) { this.cells.set(k, c = { key: k, x: cx * 500, z: cz * 500, list: [], roads: [], piers: [], pts: [], fac: [], top: 0 }); S.cells.push(c); } return c; }
  square(x, z) { const a = Math.floor(x / Q), b = Math.floor(z / Q), L = this.last; if (L && L.a === a && L.b === b) return L; const q = this.sq.get(key(a, b)); if (q) this.last = q; return q; }
  /* ---------- the ground ---------- */
  spline(A, w, h, k0, u, v) { // smooth surface through the height points
    u = clamp(u, 1, w - 2.001); v = clamp(v, 1, h - 2.001); const i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), a = u - i, b = v - j, u0 = 0.5 * (0.5 - a) ** 2, u1 = 0.75 - a * a, u2 = 0.5 * (0.5 + a) ** 2, k = j * w + i, l = k - w, m = k + w;
    return (0.5 * (0.5 - b) ** 2 * (u0 * A[l - 1] + u1 * A[l] + u2 * A[l + 1]) + (0.75 - b * b) * (u0 * A[k - 1] + u1 * A[k] + u2 * A[k + 1]) + 0.5 * (0.5 + b) ** 2 * (u0 * A[m - 1] + u1 * A[m] + u2 * A[m + 1])) * k0;
  }
  // ground made level for something big (an airport): along its length a plane between the levels of the two ends
  level(h, x, z) { for (const i of this.fields) { const c = Math.cos(i.a || 0), s = Math.sin(i.a || 0), u = (x - i.x) * c - (z - i.z) * s, v = (x - i.x) * s + (z - i.z) * c, e = Math.max(Math.abs(u) - i.l / 2 - 40, v - 60, -v - 480, 0); if (e < 90) h = lerp(lerp(i.h0, i.h1, clamp(u / i.l + 0.5, 0, 1)) - 0.3, h, smooth(0, 90, e)); } return h; }
  raw(x, z) { const q = this.square(x, z); if (q) return this.spline(q.h, 131, 131, 0.25, (x - q.x0) / 30 + 1, (z - q.z0) / 30 + 1); const F = this.data.far; return this.spline(F.v, F.w, F.h, F.k, (x - F.x0) / F.res, (z - F.z0) / F.res); }
  cover(x, z) { const q = this.square(x, z); if (q) return q.c[Math.min(191, (z - q.z0) / 20 | 0) * 192 + Math.min(191, (x - q.x0) / 20 | 0)]; const F = this.data.far, i = Math.round((x - F.x0) / F.res), j = Math.round((z - F.z0) / F.res); return i < 0 || j < 0 || i >= F.w || j >= F.h ? GRASS : F.c[j * F.w + i]; }
  share(kind, x, z, r) { let n = 0; for (let e = 0; e < 5; e++) if (this.cover(x + TAP[e * 2] * r, z + TAP[e * 2 + 1] * r) === kind) n++; return n / 5; }
  // The drawn shore lines of ponds, lakes and rivers (the land cover knows water only in dots of 20 m): no house and no tree stands in it.
  // Every outline keeps its edges sorted into rows of 32 m, so that asking for a place looks at a few of them only.
  // Water beside the railway lies well below the rails. The heights of the map's shores are read from a model of the land that took the bank of the railway
  // for the shore, and at Kamshet the river rose from 5 m below the rails to 1 m above them (1 Jan 2027)
  *ebb(D) {
    if (D.low) return; let n = 0; const P = this.path, k = this.hilly ? 0.2 : 0.05, [ox, oz] = D.o; for (const [, , rings] of D.water) for (const r of rings) for (let i = 0; i < r.length; i += 3) { if (++n % 400 === 0) yield; const q = this.near(r[i] + ox, r[i + 1] + oz); if (q && !this.inTunnel(q.s)) { const top = P.at(q.s, SP).y - 2 + Math.max(0, Math.abs(q.d) - 70) * k; if (r[i + 2] > top * 10) r[i + 2] = Math.round(top * 10); } }
    D.low = true;
  }
  *shores(S) {
    const M = S.pools = new Map(); let n = 0;
    for (const [, , rings] of S.D.water) {
      if (++n % 12 === 0) yield; const W = { rows: new Map(), a: 1e9, b: -1e9, c: 1e9, d: -1e9 };
      for (const r of rings) for (let i = 0, m = r.length, j = m - 3; i < m; j = i, i += 3) { const x = r[i], z = r[i + 1], u = r[j], v = r[j + 1]; W.a = Math.min(W.a, x); W.b = Math.max(W.b, x); W.c = Math.min(W.c, z); W.d = Math.max(W.d, z); if (z !== v) for (let q = Math.floor(Math.min(z, v) / 32); q <= Math.floor(Math.max(z, v) / 32); q++) { if (!W.rows.has(q)) W.rows.set(q, []); W.rows.get(q).push(x, z, u, v, r[i + 2] / 10, r[j + 2] / 10); } }
      for (let i = Math.floor(W.a / 128); i <= Math.floor(W.b / 128); i++) for (let j = Math.floor(W.c / 128); j <= Math.floor(W.d / 128); j++) { const k = i * 65536 + j; if (!M.has(k)) M.set(k, []); M.get(k).push(W); }
    }
  }
  drowned(x, z) { // this.waterTop = level of that water at the nearer shore, waterLow = the lower one of its two shores
    for (const S of this.secs.values()) { if (!S.pools) continue; const u = x - S.D.o[0], v = z - S.D.o[1]; for (const W of S.pools.get(Math.floor(u / 128) * 65536 + Math.floor(v / 128)) || []) { if (u < W.a || u > W.b || v < W.c || v > W.d) continue; const E = W.rows.get(Math.floor(v / 32)); let c = false, b = 1e9, y = 0, l = 1e9, r = 1e9, yl = 1e9, yr = 1e9; if (E) for (let i = 0; i < E.length; i += 6) if (E[i + 1] > v !== E[i + 3] > v) { const t = (v - E[i + 1]) / (E[i + 3] - E[i + 1]), X = (E[i + 2] - E[i]) * t + E[i]; if (u < X) c = !c; const Y = lerp(E[i + 4], E[i + 5], t); if (Math.abs(X - u) < b) { b = Math.abs(X - u); y = Y; } if (X > u ? X - u < r : u - X < l) if (X > u) { r = X - u; yr = Y; } else { l = u - X; yl = Y; } } if (c) { this.waterTop = y; this.waterLow = Math.min(y, yl, yr); return true; } } }
    return false;
  }
  wet(x, z) { let n = 0; const u = x / 20 - 0.5, v = z / 20 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; for (let e = 0; e < 4; e++) { const p = e & 1, q = e >> 1; if (this.cover((i + p + 0.5) * 20, (j + q + 0.5) * 20) === WATER) n += (p ? a : 1 - a) * (q ? b : 1 - b); } return n; }
  // colour of the ground from space at a point: share of light given back, red green blue
  hue(x, z) { const q = this.square(x, z), o = this.rgb; if (!q) return null; const k = (Math.min(383, (z - q.z0) / 10 | 0) * 384 + Math.min(383, (x - q.x0) / 10 | 0)) * 4; for (let e = 0; e < 3; e++) o[e] = (q.sat[k + e] / 255) ** 2 * 0.4; return o; }
  base(x, z) { const h = this.fields.length ? this.level(this.raw(x, z), x, z) : this.raw(x, z), c = this.cover(x, z), w = c === WATER || this.cover(x + 20, z) === WATER || this.cover(x - 20, z) === WATER || this.cover(x, z + 20) === WATER || this.cover(x, z - 20) === WATER ? this.wet(x, z) : 0; const terrain = h + this.rough * fbm(x / 64, z / 64, 3) * (1 - w) - (this.hilly ? 4.2 : 3) * smooth(0.3, 0.8, w);
    return this.ponds ? Math.min(terrain, this.ponds.at(x,z)) : terrain;
  }
  // where on the line a point lies: { s, d } or null when it is further off than 600 m
  onField(i, x, z) { const c = Math.cos(i.a), s = Math.sin(i.a), u = (x - i.x) * c - (z - i.z) * s, v = (x - i.x) * s + (z - i.z) * c; return Math.abs(u) < i.l / 2 + 60 && v < 66 && (v > -135 || u > i.l * 0.14 && u < i.l * 0.37 && v > -475); }
  // the same where the map of the place is not there yet: houses and roads reach over the end of their section, and every one of them
  // has to know the track there. The line in steps of 40 m, by squares of 640 m
  nearest(x, z) {
    const P = this.path, C = 640; if (!this.trail) { this.trail = new Map(); for (let j = 0; j <= this.n10; j += 4) { const a = Math.floor(P.X[j * 10] / C), b = Math.floor(P.Z[j * 10] / C); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const k = key(a + u, b + v), l = this.trail.get(k); if (l) l.push(j); else this.trail.set(k, [j]); } } }
    const L = this.trail.get(key(Math.floor(x / C), Math.floor(z / C))); if (!L) return -1; let b = -1, bd = C * C; for (const j of L) { const dx = x - P.X[j * 10], dz = z - P.Z[j * 10], d = dx * dx + dz * dz; if (d < bd) { bd = d; b = j; } } if (b < 0) return -1;
    let i = b; for (let q = Math.max(0, b - 3); q <= Math.min(this.n10, b + 3); q++) { const dx = x - P.X[q * 10], dz = z - P.Z[q * 10], d = dx * dx + dz * dz; if (d < bd) { bd = d; i = q; } } return i;
  }
  near(x, z) {
    const g = this.square(x, z), i0 = g ? g.idx[Math.min(191, (z - g.z0) / 20 | 0) * 192 + Math.min(191, (x - g.x0) / 20 | 0)] : this.nearest(x, z); if (i0 < 0) return null; const P = this.path; let i = i0, bd = 1e12;
    for (let q = Math.max(0, i0 - 3); q <= Math.min(this.n10, i0 + 3); q++) { const dx = x - P.X[q * 10], dz = z - P.Z[q * 10], d = dx * dx + dz * dz; if (d < bd) { bd = d; i = q; } }
    let p = P.at(i * 10, this.p), s = clamp(i * 10 + (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), 0, P.length - 1.01); p = P.at(s, p); s = clamp(s + (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), 0, P.length - 1.01); p = P.at(s, p);
    this.q.s = s; this.q.d = -(x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h); return this.q;
  }
  // the land without its roads, and with them. c: distance between the points of the mesh it is asked for
  ground0(x, z) { const h = this.base(x, z), q = this.near(x, z); return this.yards.level(!q || Math.abs(q.d) > 170 ? h : this.shape(h, x, z, q.s, q.d), x, z); }
  // A canal is narrower than the squares of the land mesh: points close to drawn water go just below it, or the land lies over the canal and
  // only puddles are left of it. c: distance between the points of the mesh
  channel(h, x, z, c) {
    if (c > 26 || h < -900) return h; let y = 1e9; for (const r of c <= 8 ? [c * 0.55, c * 1.05] /* near the line no triangle that touches the water may rise out of it, or the shore gets teeth */ : [c * 0.62]) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (this.drowned(x + a * r, z + b * r)) y = Math.min(y, this.waterLow); return y < 1e8 ? Math.min(h, y - 0.1 - c * 0.012) : h;
  }
  // The ground under a track has the last word: a road beside it, a shore or a pond must not pull it down or bury it (1 Jan 2027). Beyond the bed the land
  // comes back to its own height as steep as a bank; right beside a road the road decides. c: distance between the points of the mesh
  firm(y, x, z, s, d, c) {
    const wide = c > 8, core = 4.6 + Math.max(0, Math.min(c, 30) - 8) * 2, R = core + 11; let e = this.yards.near(x, z, R), t = this.yards.y - 0.67; const n = Math.abs(d) < 200 ? this.net.nearTrack(s, d) : 1e9; if (n < e || n < 4.6) { e = n; t = this.path.at(s, SP).y - 0.64; }
    if (e > R || this.inTunnel(s)) return y; for (const b of this.spans) if (Math.abs(s - b.s) < b.len / 2 + (e === n ? 9 : 1.5)) return y;
    const g = this.roads.hit(x, z, false); if (e <= (wide ? 6 : core) && !(e > 3.1 && g < 0.4)) return t; if (g < (wide ? Math.min(c * 0.62, 12) : 2.5)) { if (g > 0.3 || e < 3.1) return y; const r = this.roads.level(x, z, null, 0.4, true); return r === null ? y : Math.min(y, r - 0.16); } /* nor does the bank of a track lie on the edge of a road */ if (e > 6 && Math.abs(d) < 220) for (const st of this.layout.stations) if (st.pre && Math.abs(s - st.s) < st.platLen / 2 + 260 && st.pre[0].core(s, d, wide ? 7 : 3)) return y; /* a yard keeps its own level (only one that is planned: the plan itself asks for the land) */ if (e <= (e === n && Math.abs(d) < 40 ? 4.6 : core)) return t; const k = Math.max(0, e - core); y = Math.max(y, t - k * 0.7); if (e === n) return y; /* the hill beside a running line has its slope from shape() */ const o = y - t - k; return o <= 0 ? y : o < 6 ? t + k : t + k + (o - 6) * smooth(0, 11, k);
  }
  // In the hills the land comes down to the water beside a bridge in a slope: south of Vaibhavwadi Road it ended there as a wall 11 m high
  foreshore(h, x, z, s, d) {
    if (!this.hilly || Math.abs(d) < 9 || Math.abs(d) > 90 || !this.spans.some((b) => Math.abs(s - b.s) < b.len / 2 + 45)) return h;
    for (const m of [5, 10, 15, 20, 27, 35]) for (let e = 1; e < 5; e++) if (this.drowned(x + TAP[e * 2] * m, z + TAP[e * 2 + 1] * m)) return Math.min(h, this.waterTop + 0.5 + (m - 5) * 1.1);
    return h;
  }
  inTunnel(s) { for (const t of this.route.tunnels) if (s > t.s0 - 12 && s < t.s1 + 12) return true; return false; }
  // well inside a railway bridge: there the river keeps its drawn width right under the rails
  inSpan(s) { for (const b of this.route.bridges) if (!b.road && Math.abs(s - b.s) < b.len / 2 - 3) return true; return false; }
  // A canal or river is often wider than the bridge over it. The bank of the railway ends there in a slant on both sides of the opening, like the guide banks of
  // real bridges, and the shore runs softly out of it (1 Jan 2027: it stood square across the water). Gives the height of that land, null where nothing of it is near
  spur(x, z, s, d) {
    const m = this.route.double ? 2.65 : 0, a = Math.abs(d - m); if (a < 9 || a > 58) return null; let o = 1e9, B = null; for (const b of this.spans) { const e = Math.abs(s - b.s) - b.len / 2; if (e < o && b.type !== 'chenab' && b.type !== 'anji') { o = e; B = b; } } if (!B || o > 60 || o < -9) return null;
    const p = this.path.world(s, m + Math.sign(d - m) * 13, 0, SPV); if (!this.drowned(p.x, p.z)) return null; const in0 = clamp((p.y - this.waterTop - (B.deep ?? 2.6) - 0.7) / 0.35, 0, Math.min(9, B.len / 2 - 2)); /* so far inside the opening the bank below the bridge meets the water (under in bridgeLayout.js) */ if (o <= -in0) return null;
    const R = lerp(13 + 3 * Math.min(o + in0, 11), 13, smooth(28, 60, o)); return this.drowned(x, z) ? this.waterTop + clamp((R - a) * 0.2, -1.5, 2.2) : null;
  }
  surface(x, z, c = 12) { const q = this.near(x, z), e = q ? this.spur(x, z, q.s, q.d) : null, w = e === null ? this.channel(1e9, x, z, c) : 1e9, h = e ?? Math.min(w, this.base(x, z)); const r0 = 4.4 + Math.max(0, Math.min(c, 30) - 6) * 0.8; const y = !q || Math.abs(q.d) > 170 ? this.roads.apply(this.yards.level(h, x, z, r0, r0 + 10), x, z, c) : this.beside(h, x, z, q.s, q.d, c, r0); const v = y > w && this.roads.hit(x, z, false) > 1.5 && (!q || this.inSpan(q.s) || Math.abs(q.d) > 30 && this.net.nearTrack(q.s, q.d) > 14 && !this.sink(x, z, q, 0.5)) ? w : y; return q && Math.abs(q.d) < 620 ? this.firm(this.foreshore(v, x, z, q.s, q.d), x, z, q.s, q.d, c) : v; /* the bank of a lane ends at the shore */ }
  // The yard of a station keeps its own level: a path that leads to it does not pull its floor down, and a road above it raises no land round it
  beside(h, x, z, s, d, c, r0 = 4.4) { if (c <= 3 || !this.sink(x, z, { s, d }, 6)) return this.bedded(h, x, z, s, d, c, r0); const y = this.bedded(h, x, z, s, d, 3); return this.sink(x, z, { s, d }, 0.5) ? y : Math.min(y, this.bedded(h, x, z, s, d, c, r0)); }
  // does a siding run through the opening of a bridge? If not, the level ground of one that ends beside the bridge stops at its end wall
  crossed(b) {
    const n = this.yards.all.length, m = (this.crossings ||= new Map()), o = m.get(b); if (o && o.n === n) return o.on; const a = b.s - b.len / 2 + 1, z = b.s + b.len / 2 - 1; let on = false;
    for (const Y of this.yards.sets.values()) if (Y.s1 > a && Y.s0 < z) for (const R of Y.runs) for (let i = 1; i < R.n && !on; i++) on = Math.min(R.S[i], R.S[i - 1]) < z && Math.max(R.S[i], R.S[i - 1]) > a && Math.abs(R.D[i]) < 30;
    m.set(b, { n, on }); return on;
  }
  bedded(h, x, z, s, d, c, r0 = 4.4) {
    const raw = this.levelled(this.shape(h, x, z, s, d), x, z, s, d); h = this.yards.level(raw, x, z, r0, r0 + 10); const a = Math.abs(d - (this.route.double ? 2.65 : 0));
    if (h > raw + 0.05 && a < 40) for (const b of this.spans) { const o = Math.abs(s - b.s) - b.len / 2; if (o < 14 && !this.crossed(b)) h = lerp(raw, h, smooth(-0.4, 1.5, o - Math.min(12, Math.max(0, a - 4.6) * 0.8))); }
    if (a < 26) for (const b of this.spans) if (Math.abs(s - b.s) < b.len / 2 + 1.5) return Math.min(h, this.roads.apply(h, x, z, c)); /* a road passes below */ const T = this.route.tunnels; if (a < 60) for (const t of T) if (s > t.s0 + 10 && s < t.s1 - 10) { h = this.roads.apply(h, x, z, c); return Math.abs(d - this.bore.c) < this.bore.R + 4 ? Math.max(h, this.path.at(s, SP).y + ROOF) : h; } /* over a tunnel a road is cut into the hill as anywhere else */
    const k0 = this.route.double ? 7 : 4.6, open = this.lcs.some((l) => Math.abs(s - l.s) < 45) || this.spans.some((b) => b.road && Math.abs(s - b.s) < b.len / 2 + 30); // at gates and underpasses the bank gives way to the road
    return a < k0 ? h : this.roads.apply(h, x, z, c, open ? smooth(k0, k0 + 1, a) : a < 7 ? 0 : smooth(7, 13, a)); } // nothing changes on the railway's own ground
  // what the railway did to the hillside: benches, cuttings, banks, bridges, tunnels
  shape(nat, x, z, s, d) {
    const p = this.path.at(s, SP), form = p.y - 0.64, T = this.route.tunnels, bore = this.bore; let e = Math.max(0, Math.abs(d) - 4.6, 0), port = null, out = 1e9;
    const nd = this.net ? this.net.graph.nearest(s, d, true) : 1e9; e = Math.min(e, Math.max(0, nd - 4.6)); if (this.route.double && d > 0 && d < 5.3) e = 0;
    for (const st of this.layout.stations) { const ds = Math.max(st.s0 - 45 - s, s - st.s1 - 45, 0); if (ds < 90 && officeAt(st,s,d,4)) e=0; if (ds < 90) e = Math.min(e, Math.max(stationLand(st)[0] - d, d - stationLand(st)[1], 0) + ds * 0.8); }
    for (const t of T) { const o = s < t.s0 ? t.s0 - s : s > t.s1 ? s - t.s1 : 0; if (o < out) { out = o; port = t; } }
    const rough = 1 + 0.16 * noise2(x / 23, z / 23) + 0.1 * noise2(x / 9, z / 9), dc = d - bore.c, ad = Math.abs(dc), lat = ad < 70 ? 14 + 16 * Math.cos(ad / 70 * Math.PI / 2) : 14 * (1 - smooth(70, 170, ad));
    if (out === 0) { // over the bore
      const inn = Math.min(s - port.s0, port.s1 - s), dip = (1 - smooth(4, 52, inn)) * (1 - smooth(bore.R + 6, 58, ad)), hill = Math.max(nat, p.y + lat * rough);
      return Math.max(lerp(hill, p.y + CREST, dip), ad < bore.R + 4 ? p.y + CREST - 0.6 : -1e9);
    }
    let h = nat; if (out < 130) { const i = T.indexOf(port), o = s < port.s0 ? T[i - 1] : T[i + 1], gap = o ? (s < port.s0 ? port.s0 - o.s1 : o.s0 - port.s1) : 1e9, reach = Math.min(120, gap * 0.8), hill = lerp(Math.max(nat, p.y + lat * rough), nat, smooth(0, reach, out)) /* down to the real land, not to the level of the rails: that left a shelf with a cliff at its end */, dip = (1 - smooth(reach * 0.35, reach, out)) * (1 - smooth(bore.R + 6, 58, ad)); h = lerp(hill, p.y + CREST * (1 - 0.75 * smooth(4, 90, out)) * (0.85 + 0.15 * rough), dip); const E = Math.max(bore.lo - d, d - bore.hi, 0); if (h > form) h = lerp(Math.min(h, form + E * cutSlope(out) * (1 + (rough - 1) * 1.6 * smooth(18, 40, out))), h, smooth(16, 60, E)); }
    const up = form + e * (0.85 + 0.25 * rough) + smooth(0, 60, e) * e * 0.4, dn = form - e * 0.66, far = smooth(18, 80, e); h = lerp(clamp(h, dn, up), h, far); if (e < 7 && h < form) h = lerp(form, h, smooth(0, 7, e));
    for (const b of this.spans) { const u = Math.abs(s - b.s) / (b.len / 2); if (u < (b.road ? 1.7 : 1.05)) { const k = (1 - smooth(b.road ? 1.05 : 0.62, b.road ? 1.7 : 1.03, u)) * (1 - smooth(50, 110, Math.abs(d))) * (1 - smooth(1, 12, nat - p.y)); if (k > 0) h = lerp(h, Math.min(nat, p.y - (b.road ? UNDER + 0.25 : Math.min(b.depth, 5.5))), k); } }
    for (const b of this.route.bridges) if (!b.road && Math.abs(s - b.s) < b.len / 2 + 14) { const B = b.plats, U = under(b, s, B && s > B.s0 - 8 && s < B.s1 + 8 ? Math.max(0, B.a - 0.3 - d, d - B.b - 0.3) : Math.max(0, Math.min(Math.abs(d), nd) - 4.6)); if (U) h = lerp(h, Math.min(h, p.y - U[1]), U[0]); } // no earth in the spans of a bridge
    for (const c of this.lcs) if (Math.abs(s - c.s) < 11) h = Math.max(h, p.y - 0.3 - Math.max(0, Math.abs(d - this.mid) - 9) * 0.07 - Math.max(0, Math.abs(s - c.s) - 6) * 0.3);
    return h;
  }
  // water within r metres of dry ground: where palms, reeds and thickets crowd
  bankAt(x, z, r) { return this.wet(x, z) < 0.12 && (this.wet(x + r, z) > 0.4 || this.wet(x - r, z) > 0.4 || this.wet(x, z + r) > 0.4 || this.wet(x, z - r) > 0.4); }
  woods(s, d) { const w = this.path.world(s, d, 0), c = this.cover(w.x + 11 * noise2(w.x / 17, w.z / 17), w.z + 11 * noise2(w.x / 17 + 9, w.z / 17)); if (c === BUILT && this.route.works) { const o = this.hue(w.x, w.z); return o && o[1] - o[0] > 0.004 ? 0.62 : 0.06; } return c === TREES ? 1 : c === SHRUB ? 0.5 + this.scrub * 0.75 : 0; } // trees between the houses where the picture shows green
  // may nothing grow at (s, d)? small: grass and flowers
  // the yard before a station's building, planned as on the classic lines (precinct.js) once the land, the roads and the sidings round it
  // are there. A few stations of Bihar were drawn after the satellite picture and keep their own building and forecourt (ownHouse)
  yard(st) {
    if (st.pre) return st.pre[0]; if (!this.sidings.runs.has(st.id)) return null; const P = this.path, net = this.net, lanes = this.lines(st, 620, 4);
    const own = (x, z) => this.near(x, z) || { s: st.s, d: 1e3 }, ground = { path: P, level: (x, z) => this.surface(x, z), wet: (x, z) => (this.ponds && Number.isFinite(this.ponds.at(x, z)) ? 1 : this.wet(x, z)), rail: (x, z) => { const q = own(x, z); return officeAt(st, q.s, q.d, 2) ? 0 : Math.min(net.nearTrack(q.s, q.d), Math.abs(q.d), this.yards.near(x, z, 14)); }, hut: (x, z) => { const g = this.square(x, z), q = own(x, z); return !g || g.taken[((z - g.z0) / 10 | 0) * 384 + ((x - g.x0) / 10 | 0)] > 0 || officeAt(st, q.s, q.d, 2); } };
    const Q = new Precinct({ st, region: st.region || dominantRegionAt(this.route, st.s), ground, lanes, code: st.code || st.id, own: this.ownHouse(st) }); Q.flatten(); st.pre = [Q, null]; return Q;
  }
  // planned, and joined to its road if there is one
  yardReady(st) { if (!this.sidings.runs.has(st.id)) return false; const Q = this.yard(st); return !Q || !(Q.front || Q.apron) || st.way !== undefined; }
  // how far the steps of a footbridge at s have to go to reach the yard or a street; null: there is nothing to go to. side: -1 left, 1 right
  exit(st, s, d, side) {
    if (!this.yardReady(st)) return undefined; const F = this.yard(st), y0 = this.path.at(s, {}).y - 0.64; for (let e = 1; e < 62; e++) { const { x, z } = this.path.world(s, d + side * e, 0); if (F?.front && F.front.inside(...F.inv(x, z))) return e + 1; const h = this.roads.hit(x, z); if (h < 0) return e; if (Math.abs(this.surface(x, z) - y0) > 0.9) return null; if (h < 2.6) continue; if (e > 3 && this.isTaken(x, z) || this.yards.near(x, z, 4) < 4 || this.wet(x, z) > 0.2 || this.ponds && Number.isFinite(this.ponds.at(x, z))) return null; } return null;
  }
  // the buildings of biharEntrance.js: how they stand, and the paved ground some of them bring along
  ownHouse(st) {
    if (entranceBays(st) === 3) return { half: stationHalf(st), D: 8.5, ds: 0, line: st.side ? turnShift(st) + 12 : -12 }; /* a halt of the two lines of Bihar: its yard is planned like any other */
    if (entranceBays(st)) { const spj = st.id === 'SPJ', step = spj ? 21.4 : 16.5; return { half: stationHalf(st), D: step, ds: 0, line: st.side ? turnShift(st) + 12 : -12, front: { half: spj ? 54 : 44, e0: step + 2.5, e1: 33, y: this.path.at(st.s, {}).y - 0.62 } }; }
    const L = st.side && st.site?.offices?.length ? [...st.site.lots].sort((a, b) => (b[1] - b[0]) * (b[3] - b[2]) - (a[1] - a[0]) * (a[3] - a[2]))[0] : null; return L ? { half: (L[1] - L[0]) / 2, D: L[3] - L[2], ds: (L[0] + L[1]) / 2, line: L[2] } : null;
  }
  // the roads round a station as lines, without the pieces that are not built. most: the smallest class of road
  lines(st, r, most) {
    const c = this.path.world(st.s, 0, 0), out = []; for (const S of this.secs.values()) for (const R of S.roads || []) { if (R.k > most || R.drive) continue; let P = [], i0 = 0; const end = () => { if (P.length > 3) out.push({ k: R.k, P, R, i0 }); P = []; }; for (let i = 0; i < R.n; i++) { if (Math.abs(R.X[i] - c.x) + Math.abs(R.Z[i] - c.z) > r * 1.4 || R.F[i] & 1) { end(); continue; } if (!P.length) i0 = i; P.push(R.X[i], R.Z[i]); } end(); } return out;
  }
  // How far a side road along P would have to leave the land, up or down, to be no steeper than 1 in 8 from the yard (level y0) to the road it
  // joins: half the difference of the two limits. 99 when it would end at a bridge. The path to Dugga had dug itself 60 m deep into the hill
  strain(P, y0, lines) {
    const C = [0], G = [y0], x = P.at(-2), z = P.at(-1); for (let i = 2; i < P.length; i += 2) { const l = Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]), n = Math.max(1, Math.ceil(l / 5)), c = C.at(-1); for (let q = 1; q <= n; q++) { C.push(c + l * q / n); G.push(this.ground0(lerp(P[i - 2], P[i], q / n), lerp(P[i - 1], P[i + 1], q / n))); } }
    let R = null, j = 0, b = 144; for (const l of lines) for (let i = 0; i < l.P.length; i += 2) { const d = (l.P[i] - x) ** 2 + (l.P[i + 1] - z) ** 2; if (d < b) { b = d; R = l.R; j = l.i0 + (i >> 1); } } if (R && R.Y) { for (let e = Math.max(0, j - 2); e <= Math.min(R.n - 1, j + 2); e++) if (R.F[e] & 6) return 99; /* DECK or HIGH in roads.js */ G[G.length - 1] = R.Y[j]; if (Math.abs(R.Y[j] - y0) > C.at(-1) * 0.125 + 0.4) return 99; /* too short to reach that height */ }
    const h = G.slice(), l = G.slice(), n = G.length; for (let i = 1; i < n; i++) { const e = (C[i] - C[i - 1]) * 0.125; h[i] = Math.max(h[i], h[i - 1] - e); l[i] = Math.min(l[i], l[i - 1] + e); } for (let i = n - 2; i >= 0; i--) { const e = (C[i + 1] - C[i]) * 0.125; h[i] = Math.max(h[i], h[i + 1] - e); l[i] = Math.min(l[i], l[i + 1] + e); }
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, (h[i] - l[i]) / 2); return m;
  }
  // The side road from the yard of a station to the nearest road: no yard and no car park lies in the open without one
  *layDrives() {
    const N = this.layout.stations, P = this.path, net = this.net; for (const st of N) {
      const S = this.secs.get(Math.min(this.data.n - 1, Math.floor(st.s / SEC))); if (!S || !S.built || !this.sidings.runs.has(st.id) || S.roads.some((R) => R.drive === st.id)) continue; const Q = this.yard(st); if (!Q || !(Q.front || Q.apron)) continue;
      if (st.way === undefined) { // planned once
        const lines = this.lines(st, 1500, 3), o = { s: 0, d: 0 }, sd = (x, z) => { const q = this.near(x, z); if (q) { o.s = q.s; o.d = q.d; } else { o.s = st.s; o.d = 1e3; } return o; }, clear = (x, z, w, ford) => { const q = sd(x, z); return !(Math.abs(q.d) < 170 && Math.min(net.nearTrack(q.s, q.d), Math.abs(q.d)) < w + 6 || officeAt(st, q.s, q.d, w + 2) || Q.core(q.s, q.d, 2) || N.some((e) => e !== st && q.s > e.s0 - 60 && q.s < e.s1 + 60 && Math.abs(q.d) < 90)) && !(this.yards.near(x, z, w + 5) < w + 5) && (ford || !(this.wet(x, z) > 0.12) && !(this.ponds && Number.isFinite(this.ponds.at(x, z)))) && !(this.route.icons || []).some((i) => (i.l ? this.onField(i, x, z) : (i.x - x) ** 2 + (i.z - z) ** 2 < ((i.r || 0) + 4) ** 2)); };
        const own0 = (x, z) => { const [X, e] = Q.inv(x, z); return Math.max(0, Q.beyond(X, e)) * 0.12 + 0.5; }, gate = Q.front || Q.apron, yard0 = Q.level((gate.a + gate.b) / 2, gate.top((gate.a + gate.b) / 2)), h = (x, z) => { const y = this.ground0(x, z); if (!Q.front || !this.hilly) return y; const r = own0(x, z); return clamp(y, yard0 - r, yard0 + r); } /* out of a yard below the land round it the way runs in a cutting */, cost = (x, z) => (!clear(x, z, 0) || Q.front && this.hilly && Math.abs(this.ground0(x, z) - h(x, z)) > 7.5 ? 0 : this.isTaken(x, z) ? 5 : 1), good = (x, z, l, i) => { const R = l.R, j = l.i0 + (i >> 1), c = R.cum[j]; for (let e = Math.max(0, j - 3); e <= Math.min(R.n - 1, j + 3); e++) if (R.F[e]) return false; return !R.gates.some((g) => Math.abs(g.at - c) < 45) && R.cum[R.n - 1] > 60 && Math.abs(R.Y[j] - yard0) < own0(x, z) + 0.3; /* so far off that the way can reach the height of that road */ };
        const long = (P) => { let l = 0; for (let i = 2; i < P.length; i += 2) l += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); return l; };
        const door = DOORS[this.route.real]?.[st.id], most = door ? 7 : this.hilly ? 4.5 : 6, fits = (V) => this.strain(V.P, Q.level(...Q.inv(V.P[0], V.P[1])) + 0.15, lines) <= most; let L = Q.front ? Q.link(lines, (x, z) => clear(x, z, 3)) : null, lost = false; if (L && !fits(L)) { L = null; lost = true; } yield; const own = door || WAYS[this.route.real]?.[st.id]; if (L ? door || long(L.P) > 70 : lost || !Q.linked) { // further off: the real road of the map, else the easiest way over the land
          let W = null; if (own && own.length > 5 && long(own) > 30) { const F = Q.front, bad = (x, z) => !clear(x, z, 0, !!door); /* a way of doors.js crosses a stream on a bridge */ let i = 0; while (i + 6 < own.length && bad(own[i], own[i + 1])) i += 2; const O = own.slice(i); let ok = O.length > 3; for (let j = 0; j + 3 < O.length; j += 2) for (let t = 0, n = Math.ceil(Math.hypot(O[j + 2] - O[j], O[j + 3] - O[j + 1]) / 8); t < n; t++) if (bad(lerp(O[j], O[j + 2], t / n), lerp(O[j + 1], O[j + 3], t / n))) ok = false;
            if (ok) { W = yield* Q.way(new RoadMap([{ k: 3, P: O }]), cost, { h, reach: 420 }); if (W) { const e = W.P.splice(-2), r = new RoadMap([{ k: 3, P: O }]).near(...e); W.P.push(...e); let j = r.i + 2; while (j < O.length - 2 && Math.hypot(O[j] - e[0], O[j + 1] - e[1]) < 6) j += 2; W.P.push(...O.slice(j)); if (!fits(W)) W = null; } } }
          L = W || L || (yield* Q.way(new RoadMap(lines), cost, { h, good, reach: 1500, step: 8 })); if (L && !W && !fits(L)) L = null; }
        if (L) { tidy(L.P, (x, z) => clear(x, z, 1, !!door)); L.k = joinClass(L.P, lines, L.k); if (L.k < 3 && L.P.length > 7) { const P = L.P, a = Math.hypot(P[2] - P[0], P[3] - P[1]), b = Math.hypot(P[4] - P[2], P[5] - P[3]); if (a < 16 && Math.abs(Math.atan2((P[2] - P[0]) * (P[5] - P[3]) - (P[3] - P[1]) * (P[4] - P[2]), (P[2] - P[0]) * (P[4] - P[2]) + (P[3] - P[1]) * (P[5] - P[3]))) > 1.5) P.splice(2, 2, lerp(P[2], P[4], Math.min(0.5, 6 / b)), lerp(P[3], P[5], Math.min(0.5, 6 / b))); } /* no hairpin right at the gate */ } st.way = L || null;
        if (!L && (lost || !Q.linked) && Q.front && !Q.drawn) Q.front.bare = true; // no road can reach it: nothing stands parked there
      }
      if (!st.way) continue; const R = this.roads.make(st.way.P, st.way.k, 'd' + st.id); if (!R) continue; R.drive = st.id; R.y0 = Q.level(...Q.inv(R.X[0], R.Z[0])) + 0.15; S.roads.push(R); this.roads.enter(R, S); yield* this.roads.profile(R, [], true); R.ready = true; const had = new Set(S.cells); this.roads.share(R, S); this.roads.mouths(R); yield;
      for (const c of S.cells) if (had.has(c) && c.roads.some((e) => e[0] === R)) { this.drop(c, 'major'); this.drop(c, 'minor'); } const x0 = Math.min(...R.X) - 40, x1 = Math.max(...R.X) + 40, z0 = Math.min(...R.Z) - 40, z1 = Math.max(...R.Z) + 40;
      for (const c of this.cells.values()) { if (!c.list.length || c.x > x1 || c.x + 500 < x0 || c.z > z1 || c.z + 500 < z0) continue; yield; const l = c.list.filter((h) => this.roads.houseGap(h.x, h.z, h.l, h.w, h.a) >= 1.15); if (l.length < c.list.length) { this.drop(c, 'near'); this.drop(c, 'far'); c.list = l; } }
      for (const [, t] of this.tiles) if (t.mesh && t.x < x1 && t.x + t.size > x0 && t.z < z1 && t.z + t.size > z0) t.old = true; this.stale = true;
    }
  }
  // no house of the map stands in the yard of a station or in its offices
  *clearYards() {
    for (const st of this.layout.stations) { const Q = this.secs.has(Math.min(this.data.n - 1, Math.floor(st.s / SEC))) ? this.yard(st) : null; if (!Q || !(Q.front || Q.apron)) continue;
      for (const c of this.cells.values()) { if (!c.list.length || c.swept?.has(st) || Math.hypot(c.x + 250 - Q.o[0], c.z + 250 - Q.o[1]) > 560) continue; (c.swept ||= new Set()).add(st); yield;
        let moved = false; const free = (h, x, z) => { const p = Math.cos(h.a), q = Math.sin(h.a), n = Math.max(2, Math.ceil(h.l / 4)), m = Math.max(2, Math.ceil(h.w / 4)); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = h.l * (i / n - 0.5), v = h.w * (j / m - 0.5); if (Q.claimed(x + u * p - v * q, z + u * q + v * p, 0.6)) return false; } return true; }, l = c.list.flatMap((h) => { if (Math.hypot(h.x - Q.o[0], h.z - Q.o[1]) > 190 || free(h, h.x, h.z)) return [h]; if (!h.k) return []; /* a temple steps aside: away from the building, to the edge of the yard */
          for (let e = 1; e < 20; e++) { const x = h.x + Q.n[0] * e, z = h.z + Q.n[1] * e; if (free(h, x, z) && this.roads.houseGap(x, z, h.l, h.w, h.a) >= 1.15) { moved = true; return [{ ...h, x, z }]; } } return []; });
        if (moved || l.length < c.list.length) { this.drop(c, 'near'); this.drop(c, 'far'); c.list = l; } } }
  }
  // the yard as the building meets it: how high it lies there and how far the steps may reach
  front(st) { const P = this.yard(st); return P && (P.rank || P.front) ? { yard: P.level(0, P.D + 3) + 0.17 - P.rail, room: P.e0 - P.D } : null; }
  // the coarse mesh of the land lies a little lower under a paved yard, so that none of its triangles comes up through the paving
  levelled(h, x, z, s, d) { if (Math.abs(d) > 210) return h; for (const st of this.layout.stations) if (st.pre && Math.abs(s - st.s) < st.platLen / 2 + 240) h = st.pre[0].lay(h, x, z); return h; }
  sink(x, z, q, w = -0.3) { if (!q || Math.abs(q.d) > 190) return 0; for (const st of this.layout.stations) if (st.pre && Math.abs(q.s - st.s) < st.platLen / 2 + 200 && st.pre[0].claimed(x, z, w)) return 0.2; return 0; }
  inYard(s, d, m) { for (const st of this.layout.stations) if (Math.abs(s - st.s) < st.platLen / 2 + 260 && Math.abs(d) < 200 && this.yard(st)?.core(s, d, m)) return true; return false; }
  // does a house stand here?
  built(x, z, m = 0.8) { const cx = Math.floor(x / 500), cz = Math.floor(z / 500); for (const S of this.secs.values()) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = this.cells.get(S.D.k + ':' + (cx + i) + ',' + (cz + j)); if (c) for (const h of c.list) { const dx = x - h.x, dz = z - h.z; if (Math.abs(dx) + Math.abs(dz) > h.l + h.w + 4) continue; const p = Math.cos(h.a), q = Math.sin(h.a); if (Math.abs(dx * p + dz * q) < h.l / 2 + m && Math.abs(dz * p - dx * q) < h.w / 2 + m) return true; } } return false; }
  // is this place taken by a level crossing: its barriers, its guard house?
  gate(s, d, m) {
    if (Math.abs(d) > 40 || !this.route.real) return false; for (const lc of this.layout.crossings) if (Math.abs(s - lc.s) < 26) return gateHas(gatePlan({ path: this.path, net: this.net, yards: this.yards, land: this, ground: this.flat ||= { height: (a, b) => { const w = this.path.world(a, b, 0); return this.surface(w.x, w.z); } } }, lc), s, d, m); return false;
  }
  bare(s, d, small) {
    if (small && this.gate(s, d, 0.3)) return true;
    if (this.inYard(s, d, small ? 1 : 5)) return true;
    if (Math.abs(d) < 17 && this.route.tunnels.some((t) => s > t.s0 - 27 && s < t.s0 + 4 || s > t.s1 - 4 && s < t.s1 + 27)) return true; // walls and drains in front of a tunnel
    if (Math.abs(d) < 31) for (const [a, b] of this.concrete ||= [...chenabWorks(this.route.bridges), ...anjiWorks(this.route.bridges)]) if (s > a && s < b) return true;
    if (!small && (d < this.mid ? this.mid - d < 21 : d - this.mid < 15.5) && !this.route.tunnels.some((t) => s > t.s0 + 7 && s < t.s1 - 7)) return true; // the railway keeps its margin clear, and on the left the outside camera its view
    const w = this.path.world(s, d, 0), { x, z } = w; if (Math.abs(d) > 24) { const q = this.near(x, z); if (q && Math.abs(q.d - this.mid) < (small ? 7.5 : 17) && Math.abs(q.d) < Math.abs(d) - 4 && !this.route.tunnels.some((t) => q.s > t.s0 + 7 && q.s < t.s1 - 7)) return true; } // the line comes round again
    if (this.ponds && Number.isFinite(this.ponds.at(x,z)) || this.drowned(x, z) || this.sidings.close(x, z, small ? 3.6 : 8)) return true;
    const g = this.square(x, z); if (!g || g.taken[((z - g.z0) / 10 | 0) * 384 + ((x - g.x0) / 10 | 0)] || this.wet(x, z) > 0.12 || this.roads.hit(x, z) < (small ? 1.1 : 3)) return true;
    const c = this.cover(x, z); if (c === BUILT) return hash2(x * 3 | 0, z * 3 | 0) < (small ? 0.5 : 0.6); if (c === CROP) return small ? Math.abs(d - this.mid) > 17.5 && this.crop(x, z) !== 0 : hash2(x * 3 | 0, z * 3 | 0) < (noise2(x / 85 + 4, z / 85) > 0.3 ? 0.22 : 0.78); /* single trees on the bunds, and here and there a grove; the railway's own margin is grass */ return c === BARE && hash2(x | 0, z | 0) < 0.8;
  }
  taking(s, d, x, z) { const g = this.square(x, z); return !g || this.inYard(s, d, 3) || this.roads.hit(x, z) < 1.4 || g.taken[((z - g.z0) / 10 | 0) * 384 + ((x - g.x0) / 10 | 0)] > 0 || this.net.nearTrack(s, d) < 15 || this.layout.stations.some((st) => s > st.s0 - 40 && s < st.s1 + 40 && d > stationLand(st)[0] - 4 && d < stationLand(st)[1] + 2); }
  // what stands on a field, read from its colour seen from space: 0 nothing sown (weeds), 1 stubble or ploughed, else a plant of COVER_KIND
  crop(x, z) {
    if (this.cover(x, z) !== CROP) return 0; const o = this.hue(x, z); if (!o) return 0; const [r, g, b] = o, reg = this.region(x, z), h = hash2(Math.floor(x / 70), Math.floor(z / 55)), green = g - r, plain = reg === 'punjab' || reg === 'gangetic';
    if (r > 0.12 && g > 0.14 && b < 0.5 * g && r / g > 0.8 && r / g < 1.12 && h < 0.7 && reg !== 'konkan' && reg !== 'ghats') return 'mustard'; if (green > 0.006) return plain ? (h < 0.06 ? 'cane' : 'young') : h < 0.12 && reg === 'deccan' ? 'cane' : reg === 'rajasthan' ? (h < 0.3 ? 'mustard' : 'young') : 'young';
    return h < (plain ? 0.12 : 0.2) ? 'wheatGold' : 1;
  }
  region(x, z) { const q = this.near(x, z); return dominantRegionAt(this.route, q ? q.s : this.focusS || 0); }
  // Light baked into the land: how much sky each point sees, and how high the hills stand to the east, south, west and north of it, so
  // that valleys lie in shade until the sun has cleared the ridge
  skyAt(x, z, y, bake, sky, i) { let sum = 0; for (let e = 0; e < 8; e++) { const ux = DIR8[e * 2], uz = DIR8[e * 2 + 1]; let m = 0; for (let k = 0; k < FARS.length; k++) { const d = FARS[k], t = (this.raw(x + ux * d, z + uz * d) - y - 1.5) / d; if (t > m) m = t; } const a = Math.atan(m); sum += Math.sin(a); if (!(e & 1)) bake[i * 4 + (e >> 1)] = Math.min(255, a / 1.5708 * 255); } sky[i * 4] = Math.round(255 * clamp(1 - sum / 8 * 1.15, 0.25, 1)); }
  /* ---------- meshes of the ground ---------- */
  paint(x, z, slope, r, col, land, i) { const n = 0.88 + 0.18 * noise2(x / 35, z / 35), rock = this.hilly ? smooth(1.0, 1.7, slope + 0.35 * noise2(x / 30, z / 30)) : 0; col[i * 4] = 255 * lerp(0.36 * n, 0.4, rock); col[i * 4 + 1] = 255 * lerp(0.5 * n, 0.36, rock); col[i * 4 + 2] = 255 * lerp(0.28 * n, 0.31, rock); land[i * 4] = 255 * Math.min(1, this.share(TREES, x, z, r) + this.scrub * this.share(SHRUB, x, z, r)); land[i * 4 + 1] = 255 * this.share(CROP, x, z, r) * (1 - smooth(0.25, 0.5, slope)); land[i * 4 + 2] = 255 * this.share(BUILT, x, z, r); land[i * 4 + 3] = 255 * rock; }
  mesh(pos, uv, col, land, bake, sky, idx, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aLand', new THREE.BufferAttribute(land, 4, true)); g.setAttribute('aHor', new THREE.BufferAttribute(bake, 4, true)); g.setAttribute('aSky', new THREE.BufferAttribute(sky, 4, true)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
  // the strip along the rails
  // height of one point of that strip
  stripY(s, d, x, z, span = this.inSpan(s)) { let y = this.beside(this.spur(x, z, s, d) ?? (Math.abs(d) > 14 ? this.channel(this.base(x, z), x, z, 8) : this.base(x, z)), x, z, s, d, 8) - (Math.abs(d) > 11 ? this.sink(x, z, { s, d }) : 0); if (span && this.roads.hit(x, z, false) > 1.5) y = this.channel(y, x, z, 8); return this.firm(this.foreshore(y, x, z, s, d), x, z, s, d, 8); }
  // the cross-sections of the strip beside the rails between s0 and s1 (audit-tracks.mjs asks the same)
  rows(s0, s1) {
    const rowS = [], T = this.route.tunnels; for (let s = s0; s < s1 - 0.01; s += 8) rowS.push(s); rowS.push(s1); for (const t of T) for (const e of [t.s0 - 0.3, t.s0 + 0.3, t.s1 - 0.3, t.s1 + 0.3]) if (e > s0 && e < s1) rowS.push(e); for (const t of T) for (const [m, dir] of [[t.s0, -1], [t.s1, 1]]) { const room = bankAt(this.route.bridges, m, dir), e = m + dir * wingOf(room); if (room < 26 && e !== m && e > s0 + 0.2 && e < s1 - 0.2) rowS.push(e); } /* the ground stays up to the end of the side walls */ for (const b of this.route.bridges) for (const e of b.road ? [-1.4 - b.len / 2, 0, 1.4 + b.len / 2] : [-1.6 - b.len / 2, 0.6 - b.len / 2, b.len / 2 - 0.6, b.len / 2 + 1.6]) if (b.s + e > s0 + 0.2 && b.s + e < s1 - 0.2) rowS.push(b.s + e); rowS.sort((a, b) => a - b); return rowS;
  }
  *stripGen(s0, s1, mat) {
    const rowS = this.rows(s0, s1), D = D_STRIP, cols = D.length + 2, T = this.route.tunnels, P = this.path, p = {};
    const N = rowS.length * cols, pos = new Float32Array(N * 3), uv = new Float32Array(N * 2), col = new Uint8Array(N * 4), land = new Uint8Array(N * 4), nor = null, bake = new Uint8Array(N * 4), sky = new Uint8Array(N * 4);
    for (let r = 0; r < rowS.length; r++) {
      if (r % 2 === 1) yield; const s = rowS[r], tun = T.some((t) => s >= t.s0 && s <= t.s1), span = this.inSpan(s); P.at(s, p); const under = tun || this.spans.some((b) => Math.abs(s - b.s) < b.len / 2) && p.y - this.base(p.x, p.z) > 5; /* no trodden strip in a tunnel's hill nor in a valley far below a bridge */ const rx = -Math.sin(p.h), rz = Math.cos(p.h); let last = 0;
      for (let c = 0; c < cols; c++) { const k = clamp(c - 1, 0, D.length - 1), skirt = c === 0 || c === cols - 1, d = D[k], x = p.x + rx * d, z = p.z + rz * d, i = r * cols + c; const y = this.stripY(s, d, x, z, span); pos[i * 3] = x; pos[i * 3 + 1] = y - (skirt ? 4 : 0); pos[i * 3 + 2] = z; uv[i * 2] = x / 1200; uv[i * 2 + 1] = 1 - (d + 620) / 1240; col[i * 4 + 3] = under ? 255 : 0; this.paint(x, z, c > 1 && !skirt ? Math.abs(y - last) / (D[k] - D[k - 1]) : 0, 8, col, land, i); last = y; if (c % 3 === 1 || skirt) this.skyAt(x, z, y, bake, sky, i); else { for (let e = 0; e < 4; e++) bake[i * 4 + e] = bake[i * 4 - 4 + e]; sky[i * 4] = sky[i * 4 - 4]; } }
    }
    yield; const idx = [], holed = (s) => T.some((t) => s >= t.s0 && s <= t.s1), [dl, dr] = this.bore.top;
    for (let r = 0; r < rowS.length - 1; r++) for (let c = 0, gate = holed(rowS[r]) !== holed(rowS[r + 1]); c < cols - 1; c++) { if (gate && c > 0 && c < cols - 2 && D[c - 1] >= dl && D[c] <= dr) continue; const a = r * cols + c, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const m = this.mesh(pos, uv, col, land, bake, sky, idx, mat); let lo = 1e9, hi = -1e9; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); } m.castShadow = hi - lo > 6; return m; // the walls of a cutting shade the track (far hills are in the baked light, skyAt)
  }
  // Squares of land all have the same number of points, so their meshes are used over and over (no new memory while driving)
  takeTile() {
    const m = this.pool.pop(); if (m) return m; const n = N_TILE, V = (n + 1) * (n + 1) + 4 * (n + 1), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(V * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(V * 2), 2)); for (const k of ['aCol', 'aLand', 'aHor', 'aSky']) g.setAttribute(k, new THREE.BufferAttribute(new Uint8Array(V * 4), 4, true));
    if (!this.tileIdx) { const idx = [], G = n + 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * G + i; idx.push(a, a + G, a + 1, a + 1, a + G, a + G + 1); } let o = G * G; for (const [f, flip] of EDGE) for (let i = 0; i <= n; i++, o++) if (i) { const a = f(i, n, G), b = f(i - 1, n, G), u = o - 1; if (flip) idx.push(b, u, a, a, u, o); else idx.push(b, a, u, a, o, u); } this.tileIdx = new THREE.BufferAttribute(new Uint16Array(idx), 1); }
    g.setIndex(this.tileIdx); g.boundingSphere = new THREE.Sphere(); const mesh = new THREE.Mesh(g, this.mat); mesh.receiveShadow = true; return mesh;
  }
  retire(m) { this.group.remove(m); m.visible = false; if (this.pool.length < 40) this.pool.push(m); else m.geometry.dispose(); }
  // one square of land, 20 x 20 cells, with a skirt that hides the joint to a coarser neighbour
  *tileGen(x0, z0, size) {
    const n = N_TILE, c = size / n, w = n + 3, H = this.H ||= new Float32Array(w * w), m = this.takeTile(), A = m.geometry.attributes, pos = A.position.array, uv = A.uv.array, col = A.aCol.array, land = A.aLand.array, nor = A.normal.array, bake = A.aHor.array, sky = A.aSky.array, hide = Math.max(34, STRIP - 1.45 * c); let lo = 1e9, hi = -1e9;
    for (let j = 0; j < w; j++) { if (j % (c < 30 ? 3 : 6) === 2) yield; for (let i = 0; i < w; i++) H[j * w + i] = this.surface(x0 + (i - 1) * c, z0 + (j - 1) * c, c); }
    for (let j = 0, o = 0; j <= n; j++) { if (j % 3 === 2) yield; for (let i = 0; i <= n; i++, o++) {
      const x = x0 + i * c, z = z0 + j * c, k = (j + 1) * w + i + 1, gx = (H[k + 1] - H[k - 1]) / (2 * c), gz = (H[k + w] - H[k - w]) / (2 * c), l = 127 / Math.hypot(gx, 1, gz), q = this.near(x, z), d = q ? clamp(q.d, -600, 600) : 600; let y = H[k] - this.sink(x, z, q); if (q && Math.abs(q.d) < hide) y -= 4; if (q && c < 30 && Math.abs(q.d - this.bore.c) < this.bore.R + 4 + 1.45 * c) for (const t of this.route.tunnels) if (q.s > t.s0 - 8 - 1.45 * c && q.s < t.s1 + 8 + 1.45 * c) { const r = this.path.at(q.s, SP).y; if (y < r + 11) y = Math.min(y, r - 7); } /* the bore and its mouth stay free: the fine strip carries the hill there */ lo = Math.min(lo, y); hi = Math.max(hi, y);
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; nor[o * 4] = -gx * l; nor[o * 4 + 1] = l; nor[o * 4 + 2] = -gz * l; uv[o * 2] = x / 1200; uv[o * 2 + 1] = 1 - (d + 620) / 1240; this.paint(x, z, Math.hypot(gx, gz), Math.max(8, c * 0.45), col, land, o);
      if (!this.hilly) { sky[o * 4] = 255; bake.fill(0, o * 4, o * 4 + 4); } else if (i % 2 && j % 2 === 0 || j % 2) { const p = j % 2 ? o - n - 1 : o - 1; for (let e = 0; e < 4; e++) bake[o * 4 + e] = bake[p * 4 + e]; sky[o * 4] = sky[p * 4]; } else this.skyAt(x, z, H[k], bake, sky, o); } }
    let o = (n + 1) * (n + 1); const deep = 3 + c * 0.5; for (const [f] of EDGE) for (let i = 0; i <= n; i++, o++) { const a = f(i, n, n + 1); for (const [B, k] of [[pos, 3], [uv, 2], [col, 4], [land, 4], [nor, 4], [bake, 4], [sky, 4]]) for (let e = 0; e < k; e++) B[o * k + e] = B[a * k + e]; pos[o * 3 + 1] -= deep; }
    this.openBores(m, pos, x0, z0, size); for (const k in A) A[k].needsUpdate = true; m.geometry.boundingSphere.center.set(x0 + size / 2, (lo + hi) / 2, z0 + size / 2); m.geometry.boundingSphere.radius = Math.hypot(size * 0.71, (hi - lo) / 2 + deep); m.userData.obb = undefined; m.userData.walls = this.hilly && hi - lo > 12 ? groundWalls(pos, n + 1, n + 1, size > 1000 ? 2 : 4, size > 1000 ? 2 : 4) : null; return m;
  }
  // A triangle of a square of land that would lie across the bore of a tunnel, or across the cutting in front of its mouth, is left out: the
  // fine strip beside the rails carries the land there. Without this a sheet of earth stood 20 m behind every mouth.
  openBores(m, pos, x0, z0, size) {
    const g = m.geometry, n = N_TILE, c = size / n, G = n + 1, S = this.bore, [dl, dr] = roomOf(!!this.route.double), P = this.path, p = {}, h = Math.max(0.8, c / 24), deep = 3 + c * 0.5, SK = n * n * 6; if (g.index !== this.tileIdx) g.setIndex(this.tileIdx); if (c > 50) return; // coarser ones only stand beyond the strip
    let ix = null; const drop = (o) => { if (!ix) { ix = m.userData.cut ||= new THREE.BufferAttribute(new Uint16Array(this.tileIdx.count), 1); ix.array.set(this.tileIdx.array); } ix.array[o + 1] = ix.array[o + 2] = ix.array[o]; };
    for (const t of this.route.tunnels) for (let a = t.s0 - 70; a < t.s1 + 70; a += size / 4) { P.at(a, p); if (p.x < x0 - size * 0.4 || p.x > x0 + size * 1.4 || p.z < z0 - size * 0.4 || p.z > z0 + size * 1.4) continue;
      const b = Math.min(a + size / 4, t.s1 + 70), rows = 9, was = new Int8Array(rows), tri = new Int32Array(rows).fill(-1); for (let s = a; s < b + h; s += h) { P.at(s, p); const top = (s > t.s0 && s < t.s1 ? S.cy + S.rise + 0.4 : 9) + c * 0.04;
        for (let r = 0; r < rows; r++) { const d = dl + (dr - dl) * r / (rows - 1), x = (p.x - Math.sin(p.h) * d - x0) / c, z = (p.z + Math.cos(p.h) * d - z0) / c; if (x < 0 || z < 0 || x >= n || z >= n) { tri[r] = -1; continue; }
          const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, k = j * G + i, Y = (q) => pos[q * 3 + 1], lower = u + v < 1, y = (lower ? Y(k) + (Y(k + 1) - Y(k)) * u + (Y(k + G) - Y(k)) * v : Y(k + G + 1) + (Y(k + G) - Y(k + G + 1)) * (1 - u) + (Y(k + 1) - Y(k + G + 1)) * (1 - v)) - p.y, o = (j * n + i) * 6 + (lower ? 0 : 3), st = y < -0.45 ? -1 : y > top ? 1 : 0;
          if (!st || tri[r] >= 0 && was[r] * st < 0) { drop(o); if (tri[r] >= 0) drop(tri[r]); } was[r] = st; tri[r] = o;
          if (y > -0.45 && y - deep < top) for (const [e, w, q] of [[0, z, i], [1, n - z, i], [2, x, j], [3, n - x, j]]) if (w * c < h * 2 + 1) { drop(SK + (e * n + q) * 6); drop(SK + (e * n + q) * 6 + 3); } } } } // the skirt of the square
    if (ix) { ix.needsUpdate = true; g.setIndex(ix); }
  }
  // which squares are wanted from here: fine ones round the viewer, coarse ones further off; an old one stays until the new is ready
  layTiles(x, z) {
    const show = new Set(), F = this.data.far, top = 3840, want = [];
    const visit = (tx, tz, size) => { const key = size + ':' + tx + ':' + tz, dx = Math.max(tx - x, x - tx - size, 0), dz = Math.max(tz - z, z - tz - size, 0), d = Math.hypot(dx, dz), t = this.tiles.get(key); let ok = false;
      if (size > 240 && d < size * 0.85) { const h = size / 2, kids = [[0, 0], [h, 0], [0, h], [h, h]].map(([a, b]) => visit(tx + a, tz + b, h)); if (kids.every((k) => k.ok)) { for (const k of kids) for (const q of k.list) k.own.add(q); return { ok: true, list: kids.flatMap((k) => k.list), own: new Set() }; } }
      if (t && t.mesh) { ok = true; if (t.old) want.push([d + 300, key, tx, tz, size]); } else want.push([d - (size > 1000 ? 4000 : 0), key, tx, tz, size]); return { ok, list: ok ? [key] : [], own: new Set() }; };
    for (let tx = Math.floor(F.x0 / top) * top; tx < F.x0 + F.w * F.res; tx += top) for (let tz = Math.floor(F.z0 / top) * top; tz < F.z0 + F.h * F.res; tz += top) if (Math.hypot(Math.max(tx - x, x - tx - top, 0), Math.max(tz - z, z - tz - top, 0)) < 9000) for (const k of visit(tx, tz, top).list) show.add(k);
    for (const [k, t] of this.tiles) if (t.mesh) { t.mesh.visible = show.has(k); if (t.mesh.visible) t.seen = this.clock; else if (this.clock - t.seen > 25) { this.retire(t.mesh); this.tiles.delete(k); } }
    want.sort((a, b) => a[0] - b[0]); this.want = want;
  }
  /* ---------- houses ---------- */
  // by squares of 500 m; every house keeps its number, so it looks the same from afar and close by
  // does a siding run through this house, or come close to it?
  astride({ x, z, l, w, a }) { const c = Math.cos(a), s = Math.sin(a), n = Math.max(2, Math.ceil(l / 4)), m = Math.max(2, Math.ceil(w / 4)); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = l * (i / n - 0.5), v = w * (j / m - 0.5); if (this.sidings.close(x + u * c - v * s, z + u * s + v * c)) return true; } return false; }
  *sortHouses(D, S) {
    const posts = D.pts.filter((p) => p[0] >= 20);
    for (let i = 0; i < D.bn; i++) {
      if (i % 80 === 79) yield;
      const h = footprint(D, i), { l, a } = h, w = Math.max(3, h.w);
      let { x, z } = h;
      // near() reuses a scratch record. Road clearance checks below call it
      // again, so keep the centre's chainage independent of the last corner.
      const centre = this.near(x, z), q = centre && { s: centre.s, d: centre.d };
      if (this.ponds && Number.isFinite(this.ponds.at(x,z)) || this.sidings.close(x,z)) continue;
      if (posts.some((p) => { const u = p[1] + D.o[0] - x, v = p[2] + D.o[1] - z; if (Math.abs(u) + Math.abs(v) > l + w + 12) return false; const c = Math.cos(a), k = Math.sin(a); return Math.abs(u * c + v * k) < l / 2 + 4 && Math.abs(v * c - u * k) < w / 2 + 4; })) continue; // a pylon, a mast or a tank stands there, no house round it
      if (this.duct && this.duct.near(x, z) < 8 + Math.hypot(l, w) / 2) continue;
      if (S.icons.some((e) => e.l ? this.isTaken(x, z) && this.onField(e, x, z) : (x - e.x) ** 2 + (z - e.z) ** 2 < ((e.r || 0) + l * 0.4) ** 2)) continue;
      if (q) {
        const half = this.corridor ? crossTrackRadius(l, w, a - this.path.at(q.s, SP).h) : Math.max(w, l) * 0.5;
        const margin = this.corridor ? 6 + this.mid + half : 9 + half * 0.8;
        if (Math.abs(q.d) < 40 + half && this.gate(q.s, q.d, half)) continue; // room for the guard house of a gate
        if (Math.abs(q.d - this.mid) < margin + 14) { const L = this.levels({ x, z, l, w, a }); if (L[1] - L[0] > 2.4) continue; } // nobody builds into the railway's bank
        if (Math.abs(q.d - this.mid) < margin && !this.route.tunnels.some((t) => q.s > t.s0 + 12 && q.s < t.s1 - 12)) continue; if (this.layout.stations.some((st) => officeAt(st,q.s,q.d,half+2) || q.s > st.s0 - 70 && q.s < st.s1 + 70 && q.d > stationLand(st)[0] - 4 - half && q.d < stationLand(st)[1] - 2 + half || (st.size === 'major' || st.size === 'medium') && Math.abs(q.s - st.s) < 75 + half && (st.side ? q.d > 0 && q.d < stationLand(st)[1] + 28 + half : q.d < 0 && q.d > stationLand(st)[0] - 28 - half) /* the forecourt */)) continue; }
      // Allow a small setback for overhangs and the road shoulder. Keep
      // nearby houses by shifting shallow overlaps away from the roadway.
      const setback=1.15;
      const gap=this.roads.houseGap(x,z,l,w,a);
      if (gap<setback) {
        if (gap<setback-3.5) continue;
        const gx=this.roads.hit(x+1,z)-this.roads.hit(x-1,z);
        const gz=this.roads.hit(x,z+1)-this.roads.hit(x,z-1);
        const t=(setback+.15-gap)/(Math.hypot(gx,gz)||1);
        x+=gx*t; z+=gz*t;
        if (this.roads.houseGap(x,z,l,w,a)<setback || this.wet(x,z)>.1) continue;
      }
      { const c = Math.cos(a), s = Math.sin(a); let sunk = false; for (const u of [0, -0.5, 0.5]) for (const v of [0, -0.5, 0.5]) sunk ||= this.drowned(x + u * l * c - v * w * s, z + u * l * s + v * w * c); if (sunk) continue; }
      if (this.sidings || (q && Math.abs(q.d)<90)) {
        const c=Math.cos(a), s=Math.sin(a);
        let blocked=false; const nu=Math.max(2,Math.ceil(l/4)), nv=Math.max(2,Math.ceil(w/4)); // a siding may run through a long building
        for (let iu=0;iu<=nu && !blocked;iu++) for (let iv=0;iv<=nv && !blocked;iv++) {
          const u=iu/nu-.5, v=iv/nv-.5, px=x+u*l*c-v*w*s, pz=z+u*l*s+v*w*c;
          if (this.sidings?.close(px,pz) || (q && Math.abs(q.d)<90 && this.roads.rail(px,pz)<4.2)) blocked=true;
        }
        if (blocked) continue;
      }
      this.cellAt(S, x, z).list.push({ i: D.k * 20011 + i, x, z, l, w, a, k: h.k, f: h.f, off: q ? Math.abs(q.d) : 700, s: q ? q.s : 0 }); this.stand({ x, z, l, w, a }); }
  }
  stand({ x, z, l, w, a }) { const c = Math.cos(a), s = Math.sin(a); for (let e = -l / 2; e <= l / 2 + 0.1; e += Math.max(5, l / 6)) for (const v of [-w / 2 - 1, 0, w / 2 + 1]) this.mark(x + e * c - v * s, z + e * s + v * c); }
  mark(x, z) { const g = this.square(x, z); if (g) g.taken[((z - g.z0) / 10 | 0) * 384 + ((x - g.x0) / 10 | 0)] = 1; }
  isTaken(x, z) { if (this.sidings?.close(x,z)) return true; const g = this.square(x, z); return !g || g.taken[((z - g.z0) / 10 | 0) * 384 + ((x - g.x0) / 10 | 0)] > 0; }
  styleAt(h) { const st = this.layout.stations.reduce((b, q) => (Math.hypot(q.lx - h.x, q.lz - h.z) < Math.hypot(b.lx - h.x, b.lz - h.z) ? q : b)), reg = st.region || dominantRegionAt(this.route, st.s); st.style2 ||= cityLook(st, reg); return { st, reg, S: st.style2, D: Math.hypot(st.lx - h.x, st.lz - h.z) }; }
  // kind, height and colours: from the map where it says so, else by the footprint, the place and the manner of building there
  look(h) {
    const r = rng(h.i * 131 + 17), area = h.l * h.w, { st, reg, S, D } = this.styleAt(h), reach = st.size === 'major' ? 5200 : st.size === 'medium' ? 2600 : 900, built = this.cover(h.x, h.z) === BUILT, town = built && D < reach, k = D < reach * 0.16 ? 'main' : D < reach * 0.32 ? 'core' : D < reach * 0.65 ? 'mid' : 'edge'; let kind = null, H = null, fl = h.f || 0;
    const big = st.size === 'major' ? 1 : 0.6;
    if (h.k === 1 || h.k === 15 || (area > 620 && h.k === 0 && r() < (town ? 0.35 : 0.8))) kind = 'shed';
    else if (h.k >= 3 && h.k <= 6 && area < 1500) kind = 'shrine';
    else if (h.k === 2 || h.k === 13 || h.k === 7 || h.k === 11 || h.k === 12) { kind = area > 90 ? 'civic' : 'bungalow'; fl ||= area > 700 ? 3 : 1 + Math.floor(r() * 2); }
    else if (h.k === 8 && area > 120) { kind = 'office'; fl ||= 3 + Math.floor(r() * 3); }
    else if (h.k === 14 || area < 34) kind = 'low';
    if (!kind) { for (let e = 0; e < 5 && !kind; e++) { const T = rollHouse(S, town ? k : 'edge', r, { k: town ? big : 0.42, d: Math.max(100, h.off) }), P = KINDS[T.kind]; if (T.kind !== 'open' && T.kind !== 'slum' && P && h.l > P[0] * 0.75 && h.l < P[1] * 1.6 && h.w > 3.6 && h.w > h.l * 0.24) { kind = T.kind; H = T; if (!town) H.fl = Math.min(H.fl, 2); } } if (!kind) kind = area > 260 ? 'apt' : area > 90 ? (S.fl && r() < 0.6 ? 'villa' : 'bungalow') : area > 52 ? 'row' : 'low'; }
    if (!town && ['apt', 'office', 'tower', 'builder', 'colonial'].includes(kind)) { kind = area > 280 ? 'civic' : area > 100 ? 'villa' : 'bungalow'; H = null; fl = Math.min(fl || 1 + Math.floor(r() * 2), 2); }
    // A recorded storey count wins over the generic town/village roll.
    // The civic block kit follows the footprint and supports any floor count.
    if (this.corridor && h.f > 1 && kind !== 'shrine' && kind !== 'shed') {
      kind = 'civic'; H = null; fl = h.f;
    }
    if (!H && !['low', 'shed', 'shrine', 'civic'].includes(kind)) H = rollHouse({ ...S, main: { [kind]: 1 }, core: { [kind]: 1 }, mid: { [kind]: 1 }, edge: { [kind]: 1 } }, 'mid', r, { k: 1, d: 100 }); if (H && h.k !== 9 && !town) H.shop = false;
    fl ||= kind === 'apt' ? clamp(H.fl, 3, town ? 9 : 4) : H ? H.fl : 1; if (kind === 'bungalow') fl = 1; if (kind === 'villa') fl = Math.min(fl, 3); const V = villageLook(S.village), tiled = reg === 'konkan' || reg === 'ghats' || reg === 'himalaya', pitched = kind === 'shed' || (kind === 'low' && tiled) || (H && H.roof), P = kind === 'low' ? V.pal || S.pal : S.pal;
    return { r, S, reg, V, town, kind, fl, H, pitched, col: new THREE.Color(kind === 'civic' ? ['#e9d9a8', '#f0dcc0', '#dfe6e8', '#ecd9c9', '#e6e0cc'][Math.floor(r() * 5)] : kind === 'shed' ? ['#c9cdc8', '#b9c4c8', '#d3cbb8', '#a9b7b0', '#c4ab90'][Math.floor(r() * 5)] : H ? H.col : P[Math.floor(r() * P.length)]).multiplyScalar(0.82 + r() * 0.18), roof: new THREE.Color(kind === 'shed' ? ['#8fa0a8', '#7f97a6', '#a9aca8', '#9c8f80', '#6f8a9a'][Math.floor(r() * 5)] : (H && H.roof === 'tin') || reg === 'himalaya' || (kind === 'low' && r() < 0.4) ? ['#8d999d', '#7c8f9a', '#9a7a64', '#5f86a0', '#5f7f6a'][Math.floor(r() * 5)] : ['#a4593f', '#94503a', '#b0694c'][Math.floor(r() * 3)]) };
  }
  levels(h) { let a = 1e9, b = -1e9; const c = Math.cos(h.a), s = Math.sin(h.a); for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const y = this.surface(h.x + u * h.l / 2 * c - v * h.w / 2 * s, h.z + u * h.l / 2 * s + v * h.w / 2 * c); a = Math.min(a, y); b = Math.max(b, y); } return [a, b]; }
  *farHouses(cell) { // walls and roof only, one mesh for the whole square
    const n = cell.list.length, pos = [], nor = [], col = [], idx = [], win = []; let fl = 0, low = 0; const quad = (a, b, c, d, C, k) => { const o = pos.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; for (const q of [a, b, c, d]) { pos.push(...q); nor.push(nx / l, ny / l, nz / l); col.push(C.r * k, C.g * k, C.b * k); } { const w = Math.hypot(ux, uy, uz), m = Math.max(1, Math.round(w / 3)); if (fl) win.push(0, -low, m, -low, m, fl, 0, fl); else win.push(0, -9, 0, -9, 0, -9, 0, -9); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (let e = 0; e < n; e++) { if (e % 10 === 9) yield; const h = cell.list[e], K = h.K ||= this.look(h), [lo, hi] = h.lv ||= this.levels(h), top = hi + (K.kind === 'shed' ? 6.5 : K.kind === 'low' ? 2.8 : 0.4 + K.fl * 3.2), c = Math.cos(h.a), s = Math.sin(h.a), P = (u, v, y) => [h.x + u * c - v * s, y, h.z + u * s + v * c], a = h.l / 2, b = h.w / 2, base = Math.max(lo - 0.6, hi - 9); fl = K.kind === 'shed' ? 0 : K.fl; low = (hi - base) / 3.2;
      quad(P(-a, b, base), P(a, b, base), P(a, b, top), P(-a, b, top), K.col, 0.74); quad(P(a, -b, base), P(-a, -b, base), P(-a, -b, top), P(a, -b, top), K.col, 0.74); quad(P(a, b, base), P(a, -b, base), P(a, -b, top), P(a, b, top), K.col, 0.74); quad(P(-a, -b, base), P(-a, b, base), P(-a, b, top), P(-a, -b, top), K.col, 0.74);
      fl = 0; if (K.pitched) { const o = 0.4, ri = top + Math.min(3.4, b * 0.62), A = a + o, B = b + o, i = Math.min(A - 0.3, B); quad(P(-A, B, top - 0.1), P(A, B, top - 0.1), P(A - i, 0, ri), P(-A + i, 0, ri), K.roof, 1); quad(P(A, -B, top - 0.1), P(-A, -B, top - 0.1), P(-A + i, 0, ri), P(A - i, 0, ri), K.roof, 1); quad(P(A, B, top - 0.1), P(A, -B, top - 0.1), P(A - i, 0, ri), P(A - i, 0, ri + 0.01), K.roof, 0.95); quad(P(-A, -B, top - 0.1), P(-A, B, top - 0.1), P(-A + i, 0, ri), P(-A + i, 0, ri + 0.01), K.roof, 0.95); }
      else { quad(P(-a, b, top), P(a, b, top), P(a, -b, top), P(-a, -b, top), GREY, 1); if (h.l * h.w > 60) for (const [u, y] of [[-0.3, 1.5]]) { const x = u * a; quad(P(x - 0.8, 0.8, top), P(x + 0.8, 0.8, top), P(x + 0.8, 0.8, top + y), P(x - 0.8, 0.8, top + y), DARK, 1); quad(P(x - 0.8, 0.8, top + y), P(x + 0.8, 0.8, top + y), P(x + 0.8, -0.8, top + y), P(x - 0.8, -0.8, top + y), DARK, 1); } } }
    const g = quantized(pos, nor, col, idx); g.setAttribute('aWin', new THREE.BufferAttribute(Int16Array.from(win, (v) => Math.round(v * 256)), 2)); const m = new THREE.Mesh(g, FARM.house ||= farMat()); m.castShadow = m.receiveShadow = true; return m;
  }
  entrance(h) {
    // Keep the measured axis. Face the nearer mapped street where the
    // road grid has an unambiguous answer on either side of the building.
    if (this.corridor) {
      const d = h.w / 2 + 1, dx = -Math.sin(h.a) * d, dz = Math.cos(h.a) * d;
      const front = this.roads.hit(h.x + dx, h.z + dz, false);
      const back = this.roads.hit(h.x - dx, h.z - dz, false);
      if (Math.min(front, back) < 35 && Math.abs(front - back) > 1)
        return -h.a + (back < front ? Math.PI : 0);
    }
    return -h.a + (hash2(h.i, 7) < 0.5 ? Math.PI : 0);
  }
  *nearHouses(cell, lite) { // the same houses as they are seen from the train, by the building kit of the cities
    const B = new Builder({ tile: 260 }), g = new THREE.Group();
    for (let e = 0; e < cell.list.length; e++) { if (e % 3 === 2) yield; const h = cell.list[e], K = h.K ||= this.look(h), [lo, hi] = h.lv ||= this.levels(h), { S, H, kind, V } = K, r = rng(h.i * 77 + 5), face = this.entrance(h), l = h.l, w = h.w;
      B.lod = (h.off < 95 ? 0 : h.off < 190 ? 1 : 2) + (lite ? 1 : 0); B.at(h.x, h.z, hi + 0.06, face); if (hi - lo > 0.3) B.box(0, Math.max(lo - hi - 0.8, -9), 0, l + 0.1, Math.min(hi - lo + 0.78, 8.98), w + 0.1, '#716e68');
      if (kind === 'low') { const vk = !K.town && l > 5 && l < 15 && V.h ? Object.keys(V.h)[Math.floor(r() * Object.keys(V.h).length)] : null; if (vk && B.lod < 2 && this.roads.hit(h.x,h.z)>Math.max(l,w)+2) { B.at(h.x, h.z, hi + 0.06, face, clamp(l / ({ punjab: 13, kerala: 13, raj: 10, jhopa: 5, small: 6 }[vk] || 9), 0.6, 1.3)); villageHouse(B, vk, r, V.pal[Math.floor(r() * V.pal.length)]); } else { B.box(0, 0, 0, l, 2.7, w, K.col); B.box(l * 0.15, 0, w / 2 + 0.02, 1, 2, 0.06, '#4b3a2c'); B.box(-l * 0.22, 1, w / 2 + 0.02, 0.9, 0.9, 0.06, '#33383a'); if (K.pitched) B.roof('gable', -l / 2, l / 2, -w / 2, w / 2, 2.7, Math.min(2.2, w * 0.3), LAY.tile, K.roof, { over: 0.5, wall: LAY.plain, wallCol: K.col }); else B.terrace(-l / 2, l / 2, -w / 2, w / 2, 2.7, 'low', K.col); } }
      else if (kind === 'shed') PART.hall(B, 0, 0, l, w, clamp(4 + Math.sqrt(l * w) * 0.13, 4.6, 13), r, { roof: '#' + K.roof.getHexString(), wall: '#' + K.col.getHexString(), kind: l * w > 1500 ? undefined : 'gable' });
      else if (kind === 'shrine') { const sh = h.k === 4 ? 'mosque' : h.k === 5 ? 'gurdwara' : h.k === 6 ? 'church' : (() => { let n = shrineOf(S, r); return ['mosque', 'church', 'churchk', 'gurdwara'].includes(n) ? 'nagara' : n; })(); B.at(h.x, h.z, hi + 0.06, face, clamp(Math.max(l, w) / ({ gopuram: 26, jain: 16, gurdwara: 24, mosque: 24, keralat: 24 }[sh] || 13), 0.5, 1.7)); SHRINES[sh](B, r); }
      else if (kind === 'civic') { const t = B.body(-l / 2, l / 2, -w / 2, w / 2, 0, Math.max(0, K.fl - 1), { front: h.k === 7 ? LAY.office : LAY.govt, back: LAY.flat, side: LAY.flat, ground: h.k === 7 ? LAY.lobby : LAY.govt, groundSide: LAY.doors, col: K.col }); B.terrace(-l / 2, l / 2, -w / 2, w / 2, t, 'solid', K.col); B.clutter(-l / 2, l / 2, -w / 2, w / 2, t, r, { col: K.col }); if (h.k === 7) { B.box(0, t + 1, w / 2 - 0.1, 3, 1, 0.2, '#c0392b'); B.box(0, t + 0.1, w / 2 - 0.1, 1, 3, 0.2, '#c0392b'); } else B.box(0, 0, w / 2 + 6, 0.1, 7, 0.1, '#ccc'); }
      else buildHouse(B, kind, l, w, { ...H, kind, fl: K.fl, col: K.col, r, S, signs: [0, 1, 2], shop: h.k === 9 || (H.shop && h.off < 400 && hash2(h.i, 3) < 0.4) }); B.b = B.t.main; }
    yield* B.buildGen(g); return g;
  }
  // factories, water towers, masts, tanks, and shrines that have no building on the map: seen from far off, so made once and kept
  *worksOf(cell) {
    const B = new Builder({ tile: 600 }), g = new THREE.Group(), puffs = []; B.lod = 1;
    for (const [x, z, l, w, a, inside] of cell.fac) { yield; const y = this.surface(x, z), c = Math.cos(a), s = Math.sin(a), reg = this.route.works || this.styleAt({ x, z }).reg, full = inside > 14; B.at(x, z, y, -a); const free = (u, v, R) => { for (const [e, f] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + (u + e * R) * c - (v + f * R) * s, Z = z + (u + e * R) * s + (v + f * R) * c, q = this.near(X, Z); if (this.isTaken(X, Z) || (q && Math.abs(q.d - this.mid) < 34) || Math.abs(this.surface(X, Z) - y) > 2.6) return false; } return true; };
      for (const p of factory(B, reg, full ? l * 1.1 : l * 0.9, full ? w * 1.1 : w * 0.9, Math.round(x * 7 + z), free)) { const [X, Z] = B.world(p[0], p[2]); puffs.push({ pos: new THREE.Vector3(X, y + p[1], Z), rate: 5, spread: 1, rise: 2.4, s0: 2, s1: 15, life: 12, alpha: 0.4, shade: p[3] }); } for (let u = -0.5; u <= 0.5; u += 0.12) for (let v = -0.5; v <= 0.5; v += 0.16) this.mark(x + u * l * c - v * w * s, z + u * l * s + v * w * c); }
    for (const [t, x, z, nm] of cell.pts) {
      // Point features have no measured footprint. Keep their generated
      // plinths and canopies off the pavement, including at flyovers.
      const clearance = t === 24 ? 17 : t === 10 || t === 23 ? 10 : t <= 6 || t === 21 ? 7 : 4;
      if (this.roads.hit(x,z) < clearance) continue;
      const q = this.near(x, z); if (q && Math.abs(q.d - this.mid) < 16) continue; const y = this.surface(x, z), r = rng(Math.round(x * 3 + z * 7)); B.at(x, z, y, r() * 6.28); const E = this.styleAt({ x, z });
      if (t === 20) { const H = 26; for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = 0; i < 4; i++) { const u = 2.6 * (1 - i / 4.6), v = 2.6 * (1 - (i + 1) / 4.6); B.box(a * (u + v) / 2, i * H / 4, b * (u + v) / 2, 0.2, H / 4, 0.2, '#a9b0b2'); } for (const [h, w] of [[H * 0.72, 9], [H * 0.86, 7.4], [H, 5.4]]) B.box(0, h, 0, w, 0.3, 0.4, '#a9b0b2'); }
      else if (t === 21) CIVIC.tower(B, r, E.S); else if (t === 22) CIVIC.mast(B, r); else if (t === 23) PART.tanks(B, 0, 0, 1, r); else if (t === 24) PART.silos(B, 0, 0, 2, 3, 13, r); else if (t === 25) { const c = PART.chimney(B, 0, 0, 34 + r() * 14, r, r() < 0.5 ? 'brick' : 'band'); puffs.push({ pos: new THREE.Vector3(x, y + c[1], z), rate: 4, spread: 1, rise: 2.2, s0: 2, s1: 12, life: 11, alpha: 0.35, shade: 0.4 }); }
      else if (t >= 3 && t <= 6 && !this.isTaken(x, z)) { B.at(x, z, y, r() * 6.28, 0.55); const n = shrineOf(E.S, r); SHRINES[t === 4 ? 'mosque' : t === 5 ? 'gurdwara' : t === 6 ? 'church' : ['mosque', 'church', 'churchk', 'gurdwara'].includes(n) ? 'nagara' : n](B, r); this.mark(x, z); }
      else if (t === 10 && !this.isTaken(x, z)) { B.box(0, 5, 0, 16, 0.7, 10, '#e8e6e0', LAY.plain, 0.25, true); B.box(0, 5.7, 5, 16, 0.9, 0.2, ['#d9622b', '#1f4e8c', '#c0392b'][Math.floor(r() * 3)]); for (const a of [-5, 5]) { B.box(a, 0, 0, 0.6, 5, 0.6, '#c9ccca'); B.box(a, 0, 2.5, 1, 1.7, 0.6, '#d8423a'); } this.mark(x, z); } }
    for (const i of this.route.icons || []) if (Math.floor(i.x / 500) * 500 === cell.x && Math.floor(i.z / 500) * 500 === cell.z) { yield; const y = i.l ? (i.h0 + i.h1) / 2 : this.surface(i.x, i.z); B.at(i.x, i.z, y, i.a || 0); for (const p of ICONS[i.kind](B, rng(Math.abs(Math.round(i.x * 3 + i.z))), i) || []) { const [X, Z] = B.world(p[0], p[2]); puffs.push({ pos: new THREE.Vector3(X, y + p[1], Z), rate: 5, spread: 1, rise: 2.2, s0: 1.6, s1: 14, life: 13, alpha: 0.4, shade: p[3] }); } }
    B.b = B.t.main; yield* B.buildGen(g); g.userData.puffs = puffs; if (this.smoke) for (const p of puffs) this.smoke.emitters.add(p); return g;
  }
  // roads with traffic near a point (the roads themselves are in roads.js)
  lanesNear(x, z) { const out = []; for (const L of this.lanes) { const R = L.road; let bd = 1e9, bi = 0; for (let i = 0; i < R.n; i += 6) { const d = (R.X[i] - x) ** 2 + (R.Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } if (bd < 650 * 650) { L.x = R.cum[bi]; L.max = clamp(Math.round(L.b / (L.k ? 190 : 110)), 1, L.k ? 6 : 10); out.push(L); } } return out; }
  /* ---------- lakes, rivers, canals ---------- */
  *makeWater(D) {
    const g = new THREE.Group(), pos = [], idx = [], [ox, oz] = D.o; let n = 0;
    for (const [, , rings] of D.water) { if (++n % 4 === 0) yield; const V = rings.map((r) => { const o = []; for (let i = 0; i < r.length; i += 3) o.push(new THREE.Vector2(r[i] + ox, r[i + 1] + oz)); return o; }), o = pos.length / 3; for (const r of rings) for (let i = 0; i < r.length; i += 3) pos.push(r[i] + ox, r[i + 2] / 10, r[i + 1] + oz); const A = V.flat(); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) { if (!A[a] || !A[b] || !A[c]) continue; if ((A[b].x - A[a].x) * (A[c].y - A[a].y) - (A[b].y - A[a].y) * (A[c].x - A[a].x) > 0) idx.push(o + a, o + c, o + b); else idx.push(o + a, o + b, o + c); } }
    if (idx.length) { const G = new THREE.BufferGeometry(), m = pos.length / 3, nor = new Int8Array(m * 4), uv = new Float32Array(m * 2); for (let i = 0; i < m; i++) { nor[i * 4 + 1] = 127; uv[i * 2] = pos[i * 3] / 20; uv[i * 2 + 1] = pos[i * 3 + 2] / 20; } G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setIndex(idx); const w = new THREE.Mesh(G, this.route.works ? (FARM.pond ||= waterMaterial(0x3b5a3a, { opacity: 1, scale: 0.12, flow: [0.03, 0.012] })) : this.route.region === 'himalaya' ? (FARM.snow ||= waterMaterial(0x6d7156, { opacity: 1, scale: 0.09, flow: [0.05, 0.02] })) : featureMats().river); /* ponds and rivers of Bihar are green and silty, the Chenab carries the grey-green rock flour of the glaciers */ w.receiveShadow = true; g.add(w); } return g;
  }
  /* ---------- what cannot be seen is not drawn ---------- */
  // Occlusion: a square of houses or a stretch of forest behind a hill. Its top is hidden when the land stands higher than the line of
  // sight to it anywhere on the way.
  hidden(cam, x, z, top) { const dx = x - cam.x, dz = z - cam.z, dy = top - cam.y, L = Math.hypot(dx, dz); if (L < 260) return false; const n = Math.min(14, 4 + L / 140 | 0); for (let i = 1; i < n; i++) { const t = i / n; if (t * L < 60 || (1 - t) * L < 90) continue; if (this.raw(cam.x + dx * t, cam.z + dz * t) > cam.y + dy * t + 4) return true; } return false; }
  cull(cam, groups) {
    const T = this.route.tunnels, q = this.near(cam.x, cam.z), under = q && T.some((t) => q.s > t.s0 + 900 && q.s < t.s1 - 900) && Math.abs(q.d - this.mid) < 9 && cam.y < this.path.at(q.s, SP).y + 9; this.under = !!under; this.group.visible = !under; let hid = 0;
    if (!under && this.hilly) for (const c of this.cells.values()) { if (c.dist > 2800) continue; if (!c.top) c.top = this.raw(c.x + 250, c.z + 250) + 18; let h = c.dist > 200; for (const [a, b] of [[250, 250], [0, 0], [500, 500], [0, 500], [500, 0]]) { if (!h) break; h = this.hidden(cam, c.x + a, c.z + b, Math.max(c.top, this.raw(c.x + a, c.z + b) + 16)); } if (h) hid++; if (c.occ !== h) { c.occ = h; this.showCell(c); } }
    for (const [g, x, z, top] of groups) { const h = under || (this.hilly && this.hidden(cam, x, z, top)); if (h) hid++; g.visible = !h; } this.hid = hid;
  }
  showCell(c) { const v = !c.occ, n = c.near && c.near !== 1; if (n) c.near.visible = v; if (c.far && c.far !== 1) c.far.visible = v && !n; if (c.minor && c.minor !== 1) c.minor.visible = v; }
  /* ---------- streaming ---------- */
  drop(c, k) { const m = c[k]; if (!m || m === 1) { c[k] = null; return; } this.group.remove(m); if (m.userData.puffs && this.smoke) for (const p of m.userData.puffs) this.smoke.emitters.delete(p); m.traverse((o) => { if (o.geometry && !(o.geometry.userData || {}).shared) o.geometry.dispose(); }); c[k] = null; }
  *work(x, z) { // one piece at a time, the most wanted first
    if (this.inbox.length) { yield* this.attach(this.inbox.shift()); return true; }
    if (this.want && this.want.length) { const [, key, tx, tz, size] = this.want[0], old = this.tiles.get(key); if (!old) this.tiles.set(key, { seen: this.clock, x: tx, z: tz, size }); const m = yield* this.tileGen(tx, tz, size); m.visible = false; this.group.add(m); if (old && old.mesh) this.retire(old.mesh); this.tiles.set(key, { mesh: m, seen: this.clock, x: tx, z: tz, size }); this.stale = true; return true; }
    let best = null, bd = 1e9; const lite = this.lite, far = lite ? 1400 : 2600; for (const c of this.cells.values()) { const d = Math.hypot(Math.max(c.x - x, x - c.x - 500, 0), Math.max(c.z - z, z - c.z - 500, 0)); c.dist = d; let ch = false;
      if (c.near && c.near !== 1 && d > 520) { this.drop(c, 'near'); ch = true; } if (c.far && c.far !== 1 && d > far + 400) this.drop(c, 'far'); if (c.works && c.works !== 1 && d > 4400) this.drop(c, 'works'); if (c.major && d > 5400) this.drop(c, 'major'); if (c.minor && d > 1300) this.drop(c, 'minor'); if (ch) this.showCell(c);
      const try_ = (k, on, w) => { if (on && !c[k] && d * w < bd) { bd = d * w; best = [c, k]; } }; if (c.list.length) { try_('far', d < far, 1); try_('near', d < 330, 1.2); } if (c.roads.length || c.piers.length) { try_('major', d < (lite ? 2200 : 5000), 0.7); try_('minor', d < 900, 1.1); } if (c.fac.length || c.pts.length || c.icon) try_('works', d < (lite ? 1600 : 4000), 0.8); }
    if (!best) return; const [c, k] = best; c[k] = 1; const m = k === 'far' ? yield* this.farHouses(c) : k === 'near' ? yield* this.nearHouses(c, lite) : k === 'works' ? yield* this.worksOf(c) : yield* this.roads.mesh(c, k === 'major'); if (!this.cells.has(c.key)) { m.traverse((o) => o.geometry && o.geometry.dispose()); return true; } c[k] = m; this.group.add(m); this.showCell(c); return true;
  }
  // the sections round the train, and the pictures of the squares round the viewer
  sections(focusS) { const D = this.data; this.focusS = focusS; for (const k of D.ahead(focusS)) if (!this.secs.has(k) && !(this.asked ||= new Set()).has(k)) { this.asked.add(k); D.load(k).then((d) => { this.asked.delete(k); if (!this.dead) this.inbox.push(d); }, (e) => { console.warn('map section', k, e); setTimeout(() => this.asked.delete(k), 4000); }); } for (const k of [...this.secs.keys()]) if ((k + 1) * SEC < focusS - 11000 || k * SEC > focusS + 14500) this.detach(k); }
  paintSat(x, z) {
    const a0 = Math.floor(x / Q) - 4, b0 = Math.floor(z / Q) - 4, U = this.uni; if (!this.moved && U.uSatO.value.x === a0 && U.uSatO.value.y === b0) return; this.moved = false; const list = [...this.sq.values()].map((q) => [Math.hypot(q.x0 + Q / 2 - x, q.z0 + Q / 2 - z), q]).sort((p, q) => p[0] - q[0]).slice(0, LAYERS), keep = new Set(list.map((l) => l[1])); let ch = false;
    for (let i = 0; i < LAYERS; i++) if (this.layers[i] && !keep.has(this.layers[i])) { this.layers[i].layer = -1; this.layers[i] = null; } for (const q of keep) if (q.layer < 0) { const i = this.layers.indexOf(null); q.layer = i; this.layers[i] = q; this.satTex.image.data.set(q.sat, i * 589824); ch = true; } if (ch) this.satTex.needsUpdate = true;
    U.uSatO.value.set(a0, b0); U.uSatIdx.value.fill(-1); for (const q of keep) { const i = q.a - a0, j = q.b - b0; if (i >= 0 && j >= 0 && i < 9 && j < 9) U.uSatIdx.value[j * 9 + i] = q.layer; }
  }
  update(dt, cam, budget = 2.4, focusS = 0, groups = []) {
    this.clock += dt; const x = cam.x, z = cam.z, L = this.at ||= { x: 1e9, z: 0 }; if ((x - L.x) ** 2 + (z - L.z) ** 2 > 1600 || this.stale) { L.x = x; L.z = z; this.stale = false; this.layTiles(x, z); } if ((this.tick = (this.tick || 0) + 1) % 30 === 1) { this.sections(focusS); this.paintSat(x, z); } if (this.tick % 9 === 4) this.cull(cam, groups);
    const t = performance.now(); do { if (!this.job) this.job = this.work(x, z); if (this.job.next().done) { this.job = null; if (this.stale) { this.stale = false; this.layTiles(x, z); } } } while (performance.now() - t < budget);
    for (const c of this.cells.values()) for (const k of ['near', 'works']) if (c[k] && c[k] !== 1) for (const o of c[k].children) if (o.userData.nearOnly) { const a = o.userData.nearAt; o.visible = (a.x - x) ** 2 + (a.z - z) ** 2 < o.userData.nearOnly ** 2; }
  }
  preload(at, s) { this.focusS = s; if (this.job) while (!this.job.next().done); this.job = null; /* what was begun is finished: a map section given up half way had no yards and no station roads for the rest of the drive */ for (const c of this.cells.values()) for (const k of ['near', 'far', 'major', 'minor', 'works']) if (c[k] === 1) c[k] = null; for (const [k, t] of this.tiles) if (!t.mesh) this.tiles.delete(k); const run = (it) => { let r = it.next(), any = !r.done; while (!r.done) r = it.next(); return any || r.value === true; };
    for (const k of [...this.secs.keys()]) if ((k + 1) * SEC < s - 11000 || k * SEC > s + 14500) this.detach(k); for (const k of this.data.ahead(s)) { const p = this.data.sec.get(k); if (p && p.data && !this.secs.has(k)) run(this.attach(p.data)); } this.inbox.length = 0; this.at = { x: at.x, z: at.z }; this.paintSat(at.x, at.z);
    for (let k = 0; k < 1500; k++) { this.layTiles(at.x, at.z); const n = this.want.length; if (!run(this.work(at.x, at.z)) && !n) break; } this.layTiles(at.x, at.z); }
  ready(s) { return this.data.ahead(s).every((k) => this.secs.has(k) || (this.data.sec.get(k) || {}).data); }
  dispose() { this.dead = true; for (const k of [...this.secs.keys()]) this.detach(k, true); /* the map itself stays: the next drive on this line has already asked for it */ for (const t of this.tiles.values()) if (t.mesh) t.mesh.geometry.dispose(); for (const m of this.pool) m.geometry.dispose(); this.satTex.dispose(); this.farTex.dispose(); if (this.group.parent) this.group.parent.remove(this.group); }
}
const TAP = [0, 0, 1, 0.3, -1, -0.3, 0.3, -1, -0.3, 1], DIR8 = [1, 0, 0.7071, 0.7071, 0, 1, -0.7071, 0.7071, -1, 0, -0.7071, -0.7071, 0, -1, 0.7071, -0.7071], FARS = [50, 150, 420, 1100, 2600];
const EDGE = [[(i) => i, 0], [(i, n, g) => n * g + i, 1], [(i, n, g) => i * g, 1], [(i, n, g) => i * g + n, 0]];
// far houses: windows drawn by the shader, lit in some rooms after dark
function farMat() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9 }); m.onBeforeCompile = (sh) => { sh.uniforms.uNightL = NIGHT_U;
    sh.vertexShader = 'attribute vec2 aWin; attribute vec4 aCol; varying vec2 vWin; varying vec3 vCol;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWin = aWin / 256.0; vCol = aCol.rgb * aCol.rgb;');
    sh.fragmentShader = 'uniform float uNightL; varying vec2 vWin; varying vec3 vCol; float wLit = 0.0;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vCol;
  if (vWin.y > 0.0) { vec2 f = fract(vWin), fw = fwidth(vWin) + 0.02; vec2 e = smoothstep(vec2(0.24, 0.3) - fw, vec2(0.24, 0.3) + fw, f) * (1.0 - smoothstep(vec2(0.74, 0.76) - fw, vec2(0.74, 0.76) + fw, f)); float k = e.x * e.y; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.055, 0.06), k * 0.85); wLit = k * step(0.62, fract(sin(dot(floor(vWin) + floor(vViewPosition.xy * 0.0), vec2(12.9, 78.2)) + vCol.r * 91.0) * 43758.5)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * wLit * uNightL * 0.9;'); }; m.customProgramCacheKey = () => 'realhouse'; return m;
}
const GREY = new THREE.Color('#a29d93'), DARK = new THREE.Color('#26282a'), FARM = {};

export class RealGround extends Ground {
  constructor(route, path, layout, net, land) { super(route, path, layout, net); this.land = land; }
  height(s, d) { const L = this.land; if (!L) return this.path.at(s, {}).y - 0.64; const p = this.path.at(s, {}), x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d; return Math.abs(d) <= STRIP ? L.firm(L.beside(L.base(x, z), x, z, s, d, 8), x, z, s, d, 8) : L.surface(x, z); }
}
// The ground material of the region with what the satellite saw: its colours, the crowns of the forest, fields and bunds, trodden earth in the
// towns; the light baked into the land; and the shade of the hills at the hour of the day
export function realGround(mat, land) {
  mat.vertexColors = false; const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.bind(mat); mat.onBeforeCompile = (sh, r) => {
    if (land.corridor) sh.defines = { ...sh.defines, BIHAR_FIELDS: 1 };
    prev.call(mat, sh, r); Object.assign(sh.uniforms, land.uni); sh.vertexShader = 'attribute vec4 aLand, aHor, aSky, aCol; varying vec4 vLand, vHor; varying vec4 vSkyC; varying float vAway;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLand = aLand; vHor = aHor; vSkyC = vec4(aCol.rgb, aSky.x); vAway = aCol.a;');
    sh.fragmentShader = `precision highp sampler2DArray; uniform sampler2DArray uSat; uniform int uSatIdx[81]; uniform vec2 uSatO; uniform sampler2D uSatFar; uniform vec4 uFarR; uniform vec3 uSunW; varying vec4 vLand, vHor; varying vec4 vSkyC; varying float vAway;
#ifdef BIHAR_FIELDS
  #define BENT 8.0
  #define SOFT 0.34
#else
  #define BENT 13.0
  #define SOFT 0.2
#endif
float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 satDx, satDy;
vec3 fromSpace(vec2 at, vec2 stray) { vec2 w = at + stray, g = w / 3840.0, gx = satDx, gy = satDy, c = floor(g); ivec2 i = ivec2(c - uSatO); int l = -1; if (i.x >= 0 && i.y >= 0 && i.x < 9 && i.y < 9) l = uSatIdx[i.y * 9 + i.x]; vec2 t = (g - c) * 384.0 - 0.5, k = floor(t), f = t - k, z = vec2(clamp(length(gx) * 384.0 * 1.5, SOFT, 0.5), clamp(length(gy) * 384.0 * 1.5, SOFT, 0.5)); float e = max(z.x, z.y); f = smoothstep(0.5 - e, 0.5 + e, f); t = (k + f + 0.5) / 384.0; // near by, fields end in an edge and not in a blur
  vec3 s = l >= 0 ? textureGrad(uSat, vec3(clamp(t, 0.0015, 0.9985), float(l)), gx, gy).rgb : textureGrad(uSatFar, (w - uFarR.xy) * uFarR.zw, gx * 3840.0 * uFarR.zw, gy * 3840.0 * uFarR.zw).rgb; return s * s * 0.4; }
` + sh.fragmentShader.replace('ad = abs(dd);', 'ad = abs(dd) + 45.0 * vAway;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  roughnessFactor = max(roughnessFactor, 0.94 * smoothstep(25.0, 110.0, length(vViewPosition) + (1.0 - smoothstep(0.93, 0.985, normalize(cross(dFdx(vWPos), dFdy(vWPos))).y * sign(cross(dFdx(vWPos), dFdy(vWPos)).y))) * 110.0)); // puddles near by and on level ground only').replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= vSkyC.rgb;
  { float far = length(vViewPosition); vec2 w = vWPos.xz; vec3 jit = vec3(n1.r - 0.5, n1.g - 0.5, n2.b - 0.5), sat;
    satDx = dFdx(w / 3840.0); satDy = dFdy(w / 3840.0);
    sat = fromSpace(w, (n2.rg - 0.5) * BENT + (n1.ba - 0.5) * 2.6); /* the edges of the 10 m dots are bent, or the land shows squares from above */
    // colourless white is cloud, haze or glare in the photo and looks like snow: the earth of the region stands there instead
    { float l0 = dot(sat, vec3(0.3, 0.59, 0.11)), hi = max(sat.r, max(sat.g, sat.b)), grey = 1.0 - smoothstep(0.1, 0.28, (hi - min(sat.r, min(sat.g, sat.b))) / (hi + 1e-4)); sat = mix(sat, gHue * (0.17 + 0.06 * n2.g), 0.9 * grey * smoothstep(0.2, 0.33, l0)); }
    float lum = dot(sat, vec3(0.3, 0.59, 0.11)), clear = smoothstep(9.0, 22.0, ad);
    // the photo from space gives the colour, the ground close by its grain
    float lean = 1.0 - abs(normalize(cross(dFdx(vWPos), dFdy(vWPos))).y), bareK = max(gBare, (0.85 - 0.7 * gLush) * smoothstep(0.03, 0.14, lean)); // a cut or a steep bank shows the earth below, but not where the rains let it grow over
    vec3 tone = mix(sat, gHue * max(lum, gLight), bareK * 0.8 * (1.0 - smoothstep(60.0, 700.0, far))) * (0.8 + 0.4 * n1.b) * mix(1.0, 0.8 + 0.4 * n2.g, 0.5) * mix(vec3(1.0), gPhoto, 0.92); float crop = smoothstep(0.35, 0.6, vLand.y);
    if (crop > 0.01) { vec2 dx0 = satDx, dy0 = satDy; satDx = vec2(0.055, 0.0); satDy = vec2(0.0, 0.055); vec3 mean = max(fromSpace(w, vec2(0.0)), vec3(0.004)); satDx = dx0; satDy = dy0; tone *= mix(vec3(1.0), pow(clamp(sat / mean, vec3(0.45), vec3(2.1)), vec3(0.62)), crop); } // one field against the next, as the eye sees it from a train and not as the hazy photo
    #ifdef BIHAR_FIELDS
    // Contrast between neighbouring 10 m Sentinel samples locates likely
    // field edges. Fade in the distance and avoid artificial parcel grids.
    if (crop > 0.01 && far < 450.0) {
      vec3 east = fromSpace(w, vec2(5.0, 0.0)) - fromSpace(w, vec2(-5.0, 0.0));
      vec3 south = fromSpace(w, vec2(0.0, 5.0)) - fromSpace(w, vec2(0.0, -5.0));
      vec2 grad = vec2(dot(east, vec3(0.3,0.59,0.11)), dot(south, vec3(0.3,0.59,0.11)));
      float edge = smoothstep(0.014, 0.055, length(grad));
      tone *= 1.0 - 0.22 * edge * crop * (1.0 - smoothstep(90.0, 450.0, far));
    }
    #else
    if (crop > 0.01) { float a = fHash(floor(w / 430.0)) * 3.0, fw = clamp(far * 0.0012, 0.02, 0.5); vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * w, b = abs(fract(q / vec2(47.0, 31.0)) - 0.5); { float h = fHash(floor(q / vec2(47.0, 31.0)) + a * 7.0), h2 = fHash(floor(q / vec2(47.0, 31.0)) * 1.7 + 3.1 + a); tone *= mix(vec3(1.0), (0.74 + 0.52 * h) * mix(vec3(0.86, 1.04, 0.8), vec3(1.16, 1.02, 0.84), h2 * h2), crop * 0.85 * (1.0 - smoothstep(900.0, 2600.0, far))); } tone *= mix(1.0, 0.84 + 0.16 * smoothstep(-0.3, 0.8, sin(q.x * 5.2 + n1.g * 2.0)), crop * clamp(1.0 - far * 0.018, 0.0, 1.0)); tone = mix(tone, vec3(0.12, 0.125, 0.05), crop * 0.55 * smoothstep(0.5 - fw * 0.1, 0.5 - fw * 0.03, max(b.x, b.y)) * (1.0 - smoothstep(150.0, 420.0, far))); }
    #endif
    tone = mix(tone, vec3(0.05, 0.078, 0.018) * (0.7 + 0.7 * n1.r) * mix(gSoil, vec3(1.0), 0.4), gMoss * 0.7 * smoothstep(0.05, 0.2, lean) * (1.0 - vLand.w)); // moss on the cuttings
    float wet = uWet; tone = mix(tone, vec3(0.062, 0.112, 0.022) * (0.65 + 0.7 * n1.b) * (0.75 + 0.5 * n2.g), wet * (1.0 - vLand.w * 0.7) * (1.0 - smoothstep(0.3, 0.8, vLand.z)) * 0.72);
    diffuseColor.rgb = mix(diffuseColor.rgb, tone, max(clear, smoothstep(3.0, 6.0, ad)) * mix(0.9, 0.96, smoothstep(20.0, 160.0, far)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.105, 0.08) * (0.6 + 0.8 * n1.g), vLand.w * 0.55 * (1.0 - 0.5 * smoothstep(300.0, 1500.0, far)));
    float wood = smoothstep(0.2, 0.55, vLand.x + jit.z * 0.4) * (1.0 - vLand.w * 0.6); if (wood > 0.01) { if (far < 90.0) { vec3 lf = rel(texture2D(uLitter, vWPos.xz * 0.43).rgb); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.125, 0.094, 0.055), vec3(0.058, 0.084, 0.022), max(gMoss, 0.35 * gLush) * 0.85) * lf * lf * (0.7 + 0.6 * n1.g), wood * gFall * clear * (1.0 - smoothstep(40.0, 90.0, far))); } // fallen leaves and moss under the trees
      float up = 1.0 - smoothstep(0.18, 0.42, lean), cr = texture2D(uNoise, w * 0.0046).r * 0.55 + texture2D(uNoise, w * 0.0118 + 0.3).g * 0.45; if (up < 0.99) { /* on a steep slope the crowns are seen from the side: the picture lies on the slope, or it is drawn out into scales */ vec3 fa = abs(cross(dFdx(vWPos), dFdy(vWPos))); vec2 v2 = fa.x > fa.z ? vWPos.zy : vWPos.xy; cr = mix(texture2D(uNoise, v2 * 0.0046).r * 0.55 + texture2D(uNoise, v2 * 0.0118 + 0.3).g * 0.45, cr, up); } float k = smoothstep(0.33, 0.66, cr); /* crowns 7 to 10 m wide */ vec3 can = mix(vec3(0.016, 0.031, 0.008), vec3(0.07, 0.108, 0.024), k) * (0.8 + 0.5 * n3.g); can = mix(can, sat * mix(0.55, 1.15, k), 0.5 * smoothstep(400.0, 1600.0, far)); diffuseColor.rgb = mix(diffuseColor.rgb, can, wood * mix(gFall * 0.47, 0.9, smoothstep(50.0, 240.0, far)) * clear);
      // the roof of a far forest is a field of round crowns, each with a sunny and a shaded side
      if (uRelief > 0.0 && far > 70.0) { vec2 e = vec2(2.6 * 0.0046, 0.0), uv = w * 0.0046; wood *= up * mix(0.22, 0.75, smoothstep(0.15, 0.7, dot(normalize(cross(dFdy(vWPos), dFdx(vWPos))) * sign(cross(dFdy(vWPos), dFdx(vWPos)).y), uSunW))); /* where the sun only grazes a slope, full bumps are black and white scales */ float cx = texture2D(uNoise, uv + e.xy).r - texture2D(uNoise, uv - e.xy).r, cz = texture2D(uNoise, uv + e.yx).r - texture2D(uNoise, uv - e.yx).r; gBump += vec3(-cx, 0.0, -cz) * 2.6 * wood * smoothstep(70.0, 260.0, far) * (1.0 - smoothstep(1800.0, 4200.0, far)); } } }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { reflectedLight.indirectDiffuse *= min(1.0, vSkyC.a / max(probeO, 0.05)) * (1.0 - 0.3 * vLand.x * (1.0 - smoothstep(60.0, 260.0, length(vViewPosition)))); float el = asin(clamp(uSunW.y, -1.0, 1.0)); if (el > 0.0) { vec2 a = normalize(uSunW.xz + 1e-5); vec4 q = vec4(max(a.x, 0.0), max(a.y, 0.0), max(-a.x, 0.0), max(-a.y, 0.0)); q *= q; float sun = smoothstep(-0.02, 0.03, el - dot(q, vHor) * 1.5708); reflectedLight.directDiffuse *= sun; reflectedLight.directSpecular *= sun; } }`);
  }; mat.customProgramCacheKey = () => key() + (land.corridor ? '-bihar18' : '-real17'); return mat;
}
