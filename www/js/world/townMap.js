// The real surroundings of the stations on the classic lines and on the all-India network. scripts/real/town_map.py lays the map
// round a station out along its railway: u metres along the line from the middle of the platforms, v metres to its right. This file
// loads those maps and turns them to the way the train runs: a TownFrame answers in the track frame (s, d) of the game what lies there.
// The things themselves are built in townLand.js. © OpenStreetMap contributors · Copernicus · ESA WorldCover.
import { roofsOf } from '../data/real/roofs.js';
import { LINE_DS as DS, fans } from './stationTracks.js';
import { clamp, lerp, smooth, noise2 } from '../lib/util.js';
import { TOWNS, PACKS } from '../data/real/towns.js';

const EDGE = 640, FADE = 340;
const LUSH = { kerala: 1, assam: 1, bengal: 0.97, konkan: 0.96, himalaya: 0.95, foothill: 0.92, ghats: 0.95, gangetic: 0.85, coastal_ap: 0.86, coastal_tn: 0.8, coalbelt: 0.78, punjab: 0.8, deccan: 0.76, rajasthan: 0.42 };
export const TREES = 1, SHRUB = 2, GRASS = 3, CROP = 4, BUILT = 5, WATER = 8;
const codeOf = (st) => String(st.code || st.id || '').toUpperCase();
const bin = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const unzip = async (t) => new Uint8Array(await new Response(new Blob([bin(t)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
async function picture(t) { // the colours seen from space, as r, g, b
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  const im = await createImageBitmap(new Blob([bin(t)], { type: 'image/webp' }), { colorSpaceConversion: 'none' }), c = document.createElement('canvas');
  c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  return { w: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data };
}
// t: the middle of the real running lines beside the axis of the map, every 50 m; rail: the other tracks, { a, b: what is at the ends, k, P: [u, v, ...] }
function rails(R) { const n = R[0], t = Array.from(R.subarray(1, n + 1), (v) => v / 10), rail = []; for (let i = n + 1; i < R.length;) { const [a, b, k, m] = R.subarray(i, i + 4), P = []; i += 4; let u = 0, v = 0; for (let q = 0; q < m; q++, i += 2) { u += R[i]; v += R[i + 1]; P.push(u / 10, v / 10); } rail.push({ a, b, k, P }); } return { t, rail }; }
const read = async (n) => { const r = await fetch('assets/real/towns/' + n + '.json'); if (!r.ok) throw new Error('town map ' + n + ' ' + r.status); return r.json(); };

const DATA = new Map(); let FILM = null;
export const townRow = (st) => TOWNS[codeOf(st)] || null;
// metres a station takes on each side of its middle: half of the platforms, the signals and the points
export const stationReach = (st, n = 0) => { const T = townRow(st); return (T ? T[2] : 600) / 2 + 60 + fans(n || (T ? T[1] : st.platforms || 4)).all; };
// Fetches the maps of all stations of a classic or network route. What cannot be read is built from rules as before.
export async function loadTowns(route, reader = read) {
  if (route.real) return; const want = route.stations.map(codeOf).filter((c) => TOWNS[c]);
  for (const c of [...DATA.keys()]) if (!want.includes(c)) DATA.delete(c);
  const packs = new Set(want.filter((c) => !DATA.has(c)).map((c) => TOWNS[c][0]));
  const reel = FILM ? null : reader('film').catch(() => ({})); // everything is unpacked at once: one after another, each piece would wait for a picture on a slow machine
  await Promise.all([...packs].map(async (n) => {
    try { const P = await reader(PACKS[n]); await Promise.all(want.filter((c) => P[c] && !DATA.has(c)).map(async (c) => { const D = P[c], [h, k, s, r] = await Promise.all([unzip(D.h), unzip(D.c), D.s ? picture(D.s) : null, unzip(D.r)]); DATA.set(c, { ...D, h: new Int16Array(h.buffer, 0, h.length >> 1), c: k, s, ...rails(new Int16Array(r.buffer, 0, r.length >> 1)), r: null }); })); }
    catch (e) { console.warn('station map', e); }
  }));
  if (reel) FILM = await reel; const film = {}; await Promise.all(want.slice(1).map(async (b, i) => { const a = want[i], k = a < b ? a + '-' + b : b + '-' + a; if (FILM[k]) { const [n, t] = FILM[k], u = await unzip(t); film[a + '-' + b] = { n, h: new Int8Array(u.buffer, 0, n * 18), c: u.subarray(n * 18), back: a > b }; } }))
  route._frames = film;
}

// The land beside the real track between two stations (scripts/real/film.py): a few dozen cuts across the line, evenly spread over the
// shorter way the game has between them. d: metres to the right of the train.
const LAT = [-620, -500, -380, -280, -200, -140, -90, -50, -20, 20, 50, 90, 140, 200, 280, 380, 500, 620];
// No hill stands beside the track like a wall: the land climbs or falls away from the railway's own ground about as steeply as earth and trees hold
export function lean(h, s, d) {
  const x = Math.max(0.01, Math.abs(d) - 12), m = 0.74 * x + 0.16 * Math.min(x, 70) * noise2(s / 64 + 9.3, d / 48), k = Math.abs(h) / m; return k < 0.7 ? h : Math.sign(h) * m * (0.7 + 0.3 * Math.tanh((k - 0.7) / 0.3));
}
// a rock face in the model of heights is one step between two points 40 m apart: spread over the points round it
function gentle(R) { if (R.done) return; R.done = true; const max = 42; for (let go = 0; go < 80; go++) { let n = 0; const fix = (A, i, B, j) => { const o = A[i] - B[j], e = Math.abs(o) - max; if (e > 0.5) { const t = Math.sign(o) * e / 2; A[i] -= t; B[j] += t; n++; } }; for (let j = 0; j < R.length; j++) for (let i = 0; i < R[j].length; i++) { if (i) fix(R[j], i, R[j], i - 1); if (j) fix(R[j], i, R[j - 1], i); } if (!n) break; } }
// the same across the line for the land between two stations: from the track outwards no step steeper than 1 in 1
function soften(F) {
  if (F.soft) return F; F.soft = true; for (let q = 0; q < F.n; q++) for (const e of [1, -1]) for (let j = e > 0 ? 9 : 8; j >= 0 && j < 18; j += e) { const i = q * 18 + j, o = i - e, m = Math.abs(LAT[j] - LAT[j - e]) / 2; F.h[i] = clamp(F.h[i], Math.ceil(F.h[o] - m), Math.floor(F.h[o] + m)); }
  return F;
}
export class Film {
  constructor(route, stations) { this.parts = []; for (let i = 1; i < stations.length; i++) { const a = stations[i - 1], b = stations[i], F = route._frames && route._frames[codeOf(a) + '-' + codeOf(b)]; if (F) this.parts.push({ ...soften(F), s0: a.s, s1: b.s }); } }
  at(s) { const L = this.last; if (L && s >= L.s0 && s < L.s1) return L; for (const p of this.parts) if (s >= p.s0 && s < p.s1) return (this.last = p); return null; }
  slot(d) { let i = 0; while (i < 16 && LAT[i + 1] < d) i++; return i; }
  relief(s, d) {
    const p = this.at(s); if (!p) return null; if (p.back) d = -d; d = clamp(d, -620, 620); let t = (s - p.s0) / (p.s1 - p.s0); if (p.back) t = 1 - t; const x = clamp(t * p.n - 0.5, 0, p.n - 1.001), i = Math.floor(x), a = smooth(0, 1, x - i), j = this.slot(d), b = (d - LAT[j]) / (LAT[j + 1] - LAT[j]), H = p.h, q = i * 18 + j; return lean(2 * lerp(lerp(H[q], H[q + 1], b), lerp(H[q + 18], H[q + 19], b), a), s, d);
  }
  cover(s, d) { // the borders between two samples wander, so no field or wood is a rectangle
    const p = this.at(s); if (!p) return 0; const e = noise2(s / 90 + 3.1, d / 70) * 0.8; d += noise2(s / 60, d / 45 + 7.7) * (10 + Math.abs(d) * 0.12); if (p.back) d = -d; let t = (s - p.s0) / (p.s1 - p.s0); if (p.back) t = 1 - t; const i = clamp(Math.floor(t * p.n + e), 0, p.n - 1); let j = this.slot(clamp(d, -620, 620)); if (d - LAT[j] > (LAT[j + 1] - LAT[j]) / 2) j++; return p.c[i * 18 + j];
  }
  share(k, s, d, r) { let n = 0; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.cover(s + a, d + b) === k) n++; return n / 5; }
}

// Does the train run against the direction the map is laid out in? Asked of the stations before and after.
function turned(list, i) {
  const g = (k) => list[k] && townRow(list[k]), a = g(i - 1) || g(i), b = g(i + 1) || g(i), T = g(i); if (!a || !b || a === b) return false;
  const e = (b[6] - a[6]) * Math.cos(a[5] * Math.PI / 180), s = a[5] - b[5]; return e * Math.cos(T[4]) + s * Math.sin(T[4]) < 0;
}
// Tracks, length of the platforms and side of the building after the map: [pack, n, len, side, head, lat, lon, U, o, footbridges]
export function fitStations(route) {
  if (route.real) return route.stations;
  return route.stations.map((st, i) => {
    const T = townRow(st); if (!T) return st; const flip = turned(route.stations, i), prev = route.stations[i - 1], next = route.stations[i + 1], room = (q, d) => d - 420 - (q ? townRow(q) ? stationReach(q) : 480 : 0), gap = Math.min(prev ? st.s - prev.s : 1e9, next ? next.s - st.s : 1e9), free = Math.max(gap / 2 - 210, Math.min(prev ? room(prev, st.s - prev.s) : 1e9, next ? room(next, next.s - st.s) : 1e9, !prev ? st.s - 40 : 1e9));
    let n = st.size === 'small' || st.size === 'halt' ? T[1] : Math.max(3, T[1]), len = T[2]; while (n > 2 && len / 2 + 60 + fans(n).all > free) n--; // short lines have no room for long ladders
    if (gap < 1900) len = Math.min(len, 440);
    const size = n >= 8 ? 'major' : n >= 5 && st.size !== 'major' ? 'medium' : st.size;
    return { ...st, size, nLines: n, numFrom: (T[10] ?? T[3]) ^ (flip ? 1 : 0), platLen: len, side: T[3] ^ (flip ? 1 : 0) || undefined, mapFlip: flip, lat: st.lat ?? T[5], lon: st.lon ?? T[6], fobAt: T[9].map((u) => (flip ? -u : u) / T[2]) };
  });
}
// platform roofs and footbridges for the station builder
export function townProfile(st, plats) {
  const T = townRow(st); if (!T) return null; const L = st.platLen, span = { halt: 44, small: 74, medium: 120, major: 200 }[st.size] ?? 60;
  const roof = { konkan: '#a5a69c', ghats: '#9fa9ae', kerala: '#9a6a58', himalaya: '#7c4b41', assam: '#7f9a8c', rajasthan: '#b3aa98', punjab: '#8fa0ab', bengal: '#93a7a4' }[st.region] || '#9aa4aa';
  return { roof, ...roofsOf(codeOf(st)), span: Math.min(span, L / 2 - 14), split: st.size === 'halt' || st.size === 'small', bridges: (st.fobAt || []).filter((f) => Math.abs(f) * L < L / 2 - 26), decks: plats.map(() => null), offices: [], lots: [] };
}

// main buildings the map does not outline, or only together with everything round them: from, to in metres from the middle of the platforms,
// read off the satellite picture by eye
const SEEN = { NDLS: [150, 290], ALJN: [-16, 119], PRYJ: [-330, -210], DLI: [100, 240] };
// how the map of a station lies along the line of the game: all that `sd` and `uv` need, before anything is built
export function townAxis(st, route, F = Object.create(TownFrame.prototype)) {
  const T = townRow(st), D = DATA.get(codeOf(st)); Object.assign(F, { st, D, U: T[7], flip: !!st.mapFlip, mid: route && route.double ? 2.65 : 0, half: st.platLen / 2 + 20 }); const n = st.nLines, W = DS[T[1] - 1], w = DS[n - 1], main = DS[(st.main || 1) - 1];
  F.sh = F.flip ? T[8] + W - (st.side ? W - w : 0) - main : T[8] + (st.side ? W - w : 0) + main; // the side of the building stays where it is when tracks are left out
  if (F.hills === undefined) { const all = D.rel.flat().sort((a, b) => a - b); F.hills = all[Math.floor(all.length * 0.97)] - all[Math.floor(all.length * 0.03)] > 26; } return F; // else the model sees no more than roofs and trees
}
export class TownFrame {
  constructor(st, zone, route) {
    const D = townAxis(st, route, this).D; this.zone = zone;
    this.nu = D.nc[0]; this.nv = D.nc[1]; this.big = 0; for (const r of D.rel) for (const v of r) this.big = Math.max(this.big, Math.abs(v));
    if (this.hills) gentle(this.D.rel); this.house(); this.wetN = Math.ceil(2 * this.U / 10); this.wet = null; this.water = this.rings(); if (this.water.length) this.soak(); this.fine = this.hills || !!this.wet;
  }
  // where the building of the station really stands: st.bx = its middle along the line, st.bl = its length, st.bd = its depth. It is the largest one the map has
  // along platform 1, with what touches it; without one in the map the middle stays the middle
  house() {
    const { st, D } = this, side = st.side ? 1 : -1, line = side > 0 ? Math.max(st.plats.at(-1).b, st.rightMax || 0) + 2.5 : st.plats[0].a - 2.5, L = [], lim = st.platLen / 2; delete st.bx; delete st.bl; delete st.bd; if (st.size === 'halt') return;
    for (const [k, , , ...q] of D.p || []) if ((k === 'S' || k === 'S2') && q.length > 5) { let a = 1e9, b = -1e9, lo = 1e9, hi = -1e9, A = 0; const P = []; for (let i = 0; i < q.length; i += 2) { const [s, d] = this.sd(q[i], q[i + 1]), x = s - st.s, e = side * (d - line); P.push([x, e]); a = Math.min(a, x); b = Math.max(b, x); lo = Math.min(lo, e); hi = Math.max(hi, e); } P.forEach((p, i) => { const r = P[(i + 1) % P.length]; A += p[0] * r[1] - r[0] * p[1]; }); A = Math.abs(A) / 2; if (A > 60 && hi > 6 && lo > -70 && lo < (A > 1200 ? 50 : 26) && b > -lim && a < lim) L.push({ a: Math.max(a, -lim - 6), b: Math.min(b, lim + 6), lo, hi, A }); }
    const own = SEEN[codeOf(st)]; if (own) { const [a, b] = this.flip ? [-own[1], -own[0]] : own; L.length = 0; L.push({ a: Math.max(a, -lim - 6), b: Math.min(b, lim + 6), lo: 0, hi: 20, A: 1 }); } if (!L.length) return; L.sort((p, q) => q.A - p.A); const m = L.shift(); for (let go = true; go;) { go = false; for (const q of L) if (!q.in && q.lo < m.hi + 4 && q.hi > m.lo - 4 && q.a < m.b + 9 && q.b > m.a - 9) { q.in = go = true; m.a = Math.min(m.a, q.a); m.b = Math.max(m.b, q.b); } }
    if (!own) st.bd = Math.round(clamp(m.A / Math.max(12, m.b - m.a) < 9 ? 9 : m.hi - Math.max(m.lo, 0), 9, 24));
    const l = clamp(m.b - m.a, { small: 16, medium: 24 }[st.size] ?? 40, { small: 90, medium: 150 }[st.size] ?? 230), x = (m.a + m.b) / 2, r = Math.max(0, lim - l / 2 + 8); st.bl = Math.round(l); st.bx = Math.round(clamp(x, -r, r));
  }
  // how far the first line of the game lies to the right of the axis at u: beside the platforms as they were fitted there, beyond them it
  // follows the real running lines, so everything keeps its real distance from the train
  off(u) {
    const e = Math.abs(u) - this.half, t = this.D.t; if (e <= 0 || !t.length) return this.sh; const x = clamp((u + this.U) / 50, 0, t.length - 1.001), i = Math.floor(x), T = lerp(t[i], t[i + 1], x - i) + (this.flip ? this.mid : -this.mid);
    const m = 0.28 * (e - 40 * (1 - Math.exp(-e / 40))) + 0.01; return this.sh + m * Math.tanh((T - this.sh) / m);
  }
  uv(s, d) { const u = s - this.st.s; return this.flip ? [-u, this.off(-u) - d] : [u, d + this.off(u)]; }
  sd(u, v) { return this.flip ? [this.st.s - u, this.off(u) - v] : [this.st.s + u, v - this.off(u)]; }
  turn(u) { return -Math.atan((this.off(u + 6) - this.off(u - 6)) / 12); } // what ran along the axis there is turned by so much
  // towards the ends of the map everything swings away from the line, so no road breaks off beside the track
  warp(s, d) {
    const z = this.zone, e = Math.min(s - z.s0, z.s1 - s), f = Math.min(FADE, (z.s1 - z.s0) * 0.2); if (e >= f) return d; const t = Math.min(1, 1 - e / f); return d + Math.sign(d) * 690 * t * t;
  }
  unwarp(s, d) { const z = this.zone, e = Math.min(s - z.s0, z.s1 - s), f = Math.min(FADE, (z.s1 - z.s0) * 0.2); if (e >= f) return d; const t = Math.min(1, 1 - e / f); return Math.sign(d) * Math.max(Math.min(40, Math.abs(d)), Math.abs(d) - 690 * t * t); }
  cover(s, d) { const [u, v] = this.uv(s, this.unwarp(s, d)), i = Math.floor((u + this.U) / 20), j = Math.floor((v + EDGE) / 20); return i < 0 || j < 0 || i >= this.nu || j >= this.nv ? 0 : this.D.c[j * this.nu + i]; }
  share(k, s, d, r) { let n = 0; for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.cover(s + a, d + b) === k) n++; return n / 5; }
  hue(s, d, o) {
    const S = this.D.s; if (!S) return null; const [u, v] = this.uv(s, this.unwarp(s, d)), x = clamp((u + this.U) / (2 * this.U) * S.w - 0.5, 0, S.w - 1.001), y = clamp((v + EDGE) / (2 * EDGE) * S.h - 0.5, 0, S.h - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    for (let k = 0; k < 3; k++) { const q = (p, r) => S.d[((j + r) * S.w + i + p) * 4 + k]; o[k] = (lerp(lerp(q(0, 0), q(1, 0), a), lerp(q(0, 1), q(1, 1), a), b) / 255) ** 2; } return o;
  }
  // colour of the ground, and how much of the painted ground of the region stays (1 = all of it)
  tone(s, d, rel, o) {
    const z = this.zone, ad = Math.abs(d), w = smooth(0, 90, Math.min(s - z.s0, z.s1 - s)) * smooth(7, 15, ad) * (1 - smooth(560, 620, ad)); o[3] = 1 - w; if (w <= 0) { o[0] = o[1] = o[2] = 0; return; }
    let g = 0, e = 0; for (const [a, b] of [[0, 0], [22, 0], [-22, 0], [0, 22], [0, -22]]) { const c = this.cover(s + a, d + b); if (c === TREES || c === GRASS || c === CROP) g++; else if (c === SHRUB || !c) { g += 0.6; e += 0.4; } else e++; } g /= g + e || 1; const G = LUSH[this.st.region] ?? 0.55; g = Math.max(g, G * (0.45 + 0.55 * smooth(-0.35, 0.3, noise2(s / 41, d / 27) + 0.4 * noise2(s / 13, d / 11)))); // gardens, weeds and grass between the houses, as thick as the climate lets them
    const S = this.hue(s, d, o) ? 1 : 0, l = S ? (o[0] + o[1] + o[2]) / 3 || 0.1 : 1, k = S ? clamp(l / 0.15, 0.72, 1.4) : 1, m = [lerp(0.25, 0.165, g), lerp(0.212, 0.225, g), lerp(0.15, 0.083, g)], a = (m[0] + m[1] + m[2]) / 3; for (let q = 0; q < 3; q++) o[q] = lerp(m[q], S ? o[q] / l * a : m[q], 0.35) * k;
  }
  // height of the land over the railway; only the hill stations keep it, elsewhere the model of heights shows roofs and trees
  relief(s, d) {
    if (!this.hills) return 1.2 * smooth(24, 240, Math.abs(d)); const [u, v] = this.uv(s, d), R = this.D.rel, x = clamp((u + this.U) / 40 - 0.5, 0, R[0].length - 1.001), y = clamp((v + EDGE) / 40 - 0.5, 0, R.length - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return lean(lerp(lerp(R[j][i], R[j][i + 1], a), lerp(R[j + 1][i], R[j + 1][i + 1], a), b) * smooth(8, 60, Math.abs(d)), s, d);
  }
  rings() {
    const z = this.zone, out = [], rivers = this.st.rivers || []; for (const [k, [t, name, ...R]] of this.D.water.entries()) {
      if (rivers.some((r) => r.skip.has(k))) continue; // it crosses the railway: a bridge of the line has it, see townRivers.js
      const L = R.map((r) => { const o = []; for (let i = 0; i < r.length; i += 2) { let [s, d] = this.sd(r[i], r[i + 1]); o.push([clamp(s, z.s0 + 4, z.s1 - 4), d]); } return o; });
      let a = 0, lo = 1e9, hi = -1e9; const r = L[0]; r.forEach(([s, d], i) => { const q = r[(i + 1) % r.length]; a += s * q[1] - q[0] * d; lo = Math.min(lo, Math.abs(d)); hi = Math.max(hi, Math.abs(d)); }); a = Math.abs(a) / 2;
      if (a <= (lo > 250 ? 1100 : 420)) continue;
      if (this.hills) { // water lies level: a stream that runs down a slope would cut a gorge into it, so only what has nearly level ground under it is drawn
        const h = L[0].filter(([, d]) => Math.abs(d) < 620).map(([s, d]) => this.relief(s, d)).sort((x, y) => x - y); if (h.length < 3 || h[Math.floor(h.length * 0.9)] - h[Math.floor(h.length * 0.1)] > 9) continue; out.push({ t, name, L, a, y: h[Math.floor(h.length * 0.3)] }); continue;
      }
      out.push({ t, name, L, a });
    }
    for (const { br } of rivers) if (br.town) { const { C, B } = br.own, L = [], in_ = (s) => clamp(s, z.s0 + 4, z.s1 - 4); for (let i = 3; i < 130; i++) L.push([in_(br.s + C[i] - B[i]), (i - 66) * 10]); for (let i = 129; i > 2; i--) L.push([in_(br.s + C[i] + B[i]), (i - 66) * 10]); out.push({ t: 'r', name: br.name, L: [L], a: 1e4, br, y: 0 }); } // streets, houses and trees keep off it
    return out;
  }
  // water on a grid of 10 m, soft at the edges, for the bed cut into the ground
  soak() {
    const N = this.wetN, M = EDGE / 5, A = new Float32Array(N * M), z = this.zone, id = new Uint8Array(N * M); this.levels = [];
    this.water.forEach((w, k) => {
      w.y = (this.hills ? w.y : 0.4) - 1.1; this.levels.push(w.br ? null : w.y);
      for (let j = 0; j < M; j++) { const v = -EDGE + 5 + j * 10, X = []; for (const r of w.L) for (let i = 0; i < r.length; i++) { const p = this.uv(...r[i]), q = this.uv(...r[(i + 1) % r.length]); if ((p[1] > v) !== (q[1] > v)) X.push(p[0] + (v - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } X.sort((a, b) => a - b);
        for (let e = 0; e + 1 < X.length; e += 2) for (let i = Math.max(0, Math.ceil((X[e] + this.U) / 10 - 0.5)); i < N && (i + 0.5) * 10 - this.U <= X[e + 1]; i++) { A[j * N + i] = 1; id[j * N + i] = k + 1; } }
    });
    const B = A.slice(), J = id.slice(); for (let j = 1; j < M - 1; j++) for (let i = 1; i < N - 1; i++) { let t = 0; for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) { const q = (j + y) * N + i + x; t += A[q] * (x && y ? 0.5 : x || y ? 1 : 2); if (id[q] && !J[j * N + i]) J[j * N + i] = id[q]; } B[j * N + i] = t / 8; }
    this.wet = B; this.wetId = J;
  }
  wetAt(s, d) { if (!this.wet) return 0; const [u, v] = this.uv(s, d), N = this.wetN, M = EDGE / 5, x = clamp((u + this.U) / 10 - 0.5, 0, N - 1.001), y = clamp((v + EDGE) / 10 - 0.5, 0, M - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, W = this.wet, q = j * N + i; this.wi = this.wetId[(b > 0.5 ? q + N : q) + (a > 0.5 ? 1 : 0)] || this.wetId[q]; return lerp(lerp(W[q], W[q + 1], a), lerp(W[q + N], W[q + N + 1], a), b); }
  // the land's height h with the ponds and rivers cut into it; form = level of the railway's own ground
  bed(h, form, s, d) { const w = this.wetAt(s, d); if (w < 0.12 || !this.wi || this.levels[this.wi - 1] === null) return h; const y = form + this.levels[this.wi - 1]; return lerp(this.hills ? Math.max(h, lerp(h, y + 0.5, smooth(0.12, 0.3, w))) : h, this.hills ? y - 1.6 : Math.min(h, y - 1.6), smooth(0.3, 0.75, w)); } // the banks stand a little over the water
}
export const mapped = (route) => route._maps || null;
export function townMapAt(route, s, m = 0) { const L = route && route._maps; if (L) for (const f of L) if (s > f.zone.s0 - m && s < f.zone.s1 + m) return f; return null; }
// the nearest one, up to m metres outside its zone
export function townNear(route, s, m) { let b = null, e = m; for (const f of (route && route._maps) || []) { const o = Math.max(f.zone.s0 - s, s - f.zone.s1); if (o < 0) return f; if (o < e) { e = o; b = f; } } return b; }
export const hasTown = (st) => DATA.has(codeOf(st)) && !!TOWNS[codeOf(st)];
export const townFlyovers = (st) => DATA.get(codeOf(st)).over.map(([u, k]) => [st.s + (st.mapFlip ? -u : u), k]);
