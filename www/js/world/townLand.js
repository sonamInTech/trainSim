// The real surroundings of the stations on the classic lines and the all-India network, built from townMap.js: streets, houses, water,
// sidings, the station yard and the trees between the houses. It answers the same questions as RealLand (real.js), so the houses,
// roads and yards here are the very same as on the real lines.
import { THREE, clamp, lerp, rng, hash2, smooth } from '../lib/util.js';
import { TownFrame, townMapAt, TREES, SHRUB, BUILT, WATER } from './townMap.js';
import { wide } from './terrain.js';
import { RealLand } from './real.js';
import { Roads, HALF } from './roads.js';
import { stationHalf, stationBridges } from './station.js';
import { Precinct, rankOf, frontZone } from './precinct.js';
import { headOf } from './terminus.js';
import { precinctGen } from './precinctBuild.js';
import { buildFlyover, flyoverFoot } from './flyover.js';
import { Builder } from './buildings.js';
import { waterMaterial, plantTrees } from './nature.js';
import { reachOf } from './trees.js';
import { crossTrackRadius } from './corridor.js';
import { dominantRegionAt } from './route.js';
import { cityLook } from './cityStyles.js';
import { levelProfile } from './roadShape.js';
import { howrahBridge } from './greatBridges.js';
import { yardOf, BLOCK } from './sidings.js';
import { RoadMap, joinClass } from './way.js';
import { crossing, wayReach } from './waterways.js';

const SEE = 3000, SP = {};
const GRADE = 0.12, DAM = 3.6, FLANK = 9, DOOR = 1.35; // streets in the hills: steepest grade, highest dam or cutting, how far the land may rise or fall beside it before its bank ends; DOOR: how much more the road to a station may ask of its slope
class TownRoads extends Roads { // laid by scripts/real/roads.py, so they come smooth and end on one another
  aside() {}
  rail(x, z) { const q = this.land.near(x, z); return q ? Math.min(this.land.net.nearTrack(q.s, q.d), Math.abs(q.d)) : 1e9; }
}
const len = (P) => { let l = 0; for (let i = 2; i < P.length; i += 2) l += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); return l; };
const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// nearest point of a polyline [s, d, s, d ...]: [distance, index of the piece, share along it]
function onto(P, s, d, max = 1e9) {
  if (max < 50) { const B = P.box ||= P.reduce((b, v, i) => { const k = i % 2 * 2; if (v < b[k]) b[k] = v; if (v > b[k + 1]) b[k + 1] = v; return b; }, [1e9, -1e9, 1e9, -1e9]); if (s < B[0] - max || s > B[1] + max || d < B[2] - max || d > B[3] + max) return [max, -1, 0]; }
  let b = max, bi = -1, bt = 0; for (let i = 0; i + 3 < P.length; i += 2) { const ux = P[i + 2] - P[i], uz = P[i + 3] - P[i + 1], t = clamp(((s - P[i]) * ux + (d - P[i + 1]) * uz) / (ux * ux + uz * uz || 1), 0, 1), e = Math.hypot(s - P[i] - ux * t, d - P[i + 1] - uz * t); if (e < b) { b = e; bi = i; bt = t; } }
  return [b, bi, bt];
}
// The streets of one station in the track frame: where they cross the line a flyover takes over, towards the ends of the map they swing
// away, and whatever then leads nowhere is taken back to the last junction.
export function* streets(f, cut, open = () => false, climbs = null) { let work = 0;
  const z = f.zone, R = []; let L = [...f.D.roads, ...(f.D.w ? [f.D.w] : [])].map(([k, ...p], q) => { const o = [], door = q === f.D.roads.length; /* w: the road to the station's door, 0 = none was found (access.py) */ for (let i = 0; i < p.length; i += 2) { const [s, d] = f.sd(p[i], p[i + 1]); const n = o.length, l = n ? Math.hypot(s - o[n - 2], d - o[n - 1]) : 0, c = Math.ceil(l / (door && i < 8 ? 4 : 22)), s0 = o[n - 2], d0 = o[n - 1]; for (let e = 1; e < c; e++) o.push(lerp(s0, s, e / c), lerp(d0, d, e / c)); o.push(s, d); } return { k: door ? rankOf(f.st) ? 2 : 3 : k, P: o, a: 0, b: 0, door, sure: door && k === 2, i: door ? -1 : q }; }); /* class 2 in the map: looked for by scripts/real/doors.mjs */
  const split = (r, keep) => { const out = []; let c = []; for (let i = 0; i < r.P.length; i += 2) { if (keep(r.P[i], r.P[i + 1])) c.push(r.P[i], r.P[i + 1]); else { if (c.length > 3) out.push({ ...r, P: c }); c = []; } } if (c.length > 3) out.push({ ...r, P: c }); return out; };
  L = L.flatMap((r) => split(r, (s) => s > z.s0 + 2 && s < z.s1 - 2));
  // a road that ends in the open goes on, bending square away from the line, to the next road or off the map
  const onward = (r) => { const P = r.P, n = P.length, sg = Math.sign(P[n - 1]) || 1; let s = P[n - 2], d = P[n - 1], us = s - P[n - 4], ud = d - P[n - 3], l = Math.hypot(us, ud) || 1; us /= l; ud /= l; for (let i = 0; i < 60 && Math.abs(d) < 690; i++) { us *= 0.86; ud += (sg - ud) * 0.14; l = Math.hypot(us, ud) || 1; us /= l; ud /= l; s += us * 14; d += ud * 14; let hit = null; for (const q of L) if (q !== r) { const [e, k, t] = onto(q.P, s, d, 10); if (k >= 0 && (!hit || e < hit[0])) hit = [e, lerp(q.P[k], q.P[k + 2], t), lerp(q.P[k + 1], q.P[k + 3], t)]; } if (hit) { P.push(hit[1], hit[2]); P.box = null; return; } P.push(s, d); } };
  const feet = []; for (const fo of z.flyovers) { // the real road over the line meets the ramps of the bridge
    const FL = [flyoverFoot(z, -1, fo), flyoverFoot(z, 1, fo)]; let best = null; for (const r of L) if (r.k < 3) for (let i = 2; i < r.P.length; i += 2) if (r.P[i - 1] * r.P[i + 1] <= 0 && Math.abs(r.P[i] - fo) < 75 && (!best || Math.abs(r.P[i] - fo) < best[2])) best = [r, i, Math.abs(r.P[i] - fo)];
    const sides = { '-1': null, 1: null }; if (best) { const [r, i] = best, P = r.P; L.splice(L.indexOf(r), 1); for (const e of [-1, 1]) { const Q = []; if (e < 0) for (let j = i - 2; j >= 0; j -= 2) Q.push(P[j], P[j + 1]); else for (let j = i; j < P.length; j += 2) Q.push(P[j], P[j + 1]); if (Q.length) sides[Math.sign(Q[1]) || 1] = [r.k, Q]; } }
    for (const sg of [-1, 1]) { const foot = FL[sg < 0 ? 0 : 1], [k, Q] = sides[sg] || [2, []], o = [fo, sg * foot, fo, sg * (foot + 14)]; let j = 0; while (j < Q.length && Math.abs(Q[j + 1]) < foot + 26) j += 2;
      let c = 0, px = Q[j], pz = Q[j + 1]; for (; j < Q.length; j += 2) { c += Math.hypot(Q[j] - px, Q[j + 1] - pz); px = Q[j]; pz = Q[j + 1]; o.push(lerp(fo, Q[j], smoothstep(c / Math.max(170, Math.abs(Q[0] - fo) * 3.5))), Q[j + 1]); } feet.push({ k, P: o, foot: true }); }
  }
  yield; for (const r of feet) { L.push(r); const s = r.P.at(-2), d = r.P.at(-1); if (Math.abs(d) < 640 && !L.some((q) => q !== r && onto(q.P, s, d, 5)[1] >= 0)) onward(r); }
  for (const r of L) for (let i = 0; i < r.P.length; i += 2) { r.P[i + 1] = f.warp(r.P[i], r.P[i + 1]); r.P.box = null; }
  // asked every 4 m, not only at the points of the map: a road could step right over the railway between two of them
  const part = (r, keep) => { const P = r.P, out = []; let c = [], ok = false, ps = P[0], pd = P[1]; const close = () => { if (c.length > 3) out.push({ ...r, P: c }); c = []; }; for (let i = 0; i < P.length; i += 2) { const n = i ? Math.max(1, Math.ceil(Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]) / 4)) : 1; for (let e = i ? 1 : n; e <= n; e++) { const s = i ? lerp(P[i - 2], P[i], e / n) : P[0], d = i ? lerp(P[i - 1], P[i + 1], e / n) : P[1], g = keep(s, d); if (g) { if (!ok || e === n) c.push(s, d); } else if (ok) { if (c.at(-2) !== ps || c.at(-1) !== pd) c.push(ps, pd); close(); } ok = g; ps = s; pd = d; } } close(); return out; };
  L = L.flatMap((r) => part(r, (s, d) => Math.abs(d) < 676 && !cut(s, d, HALF[r.k])));
  if (climbs) { const N = []; for (const r of L) { if (r.sure) N.push(r); else N.push(...climbs(r)); yield; } L = N; } // in the hills only what a road can really follow; the way to the door was looked for on this very ground
  const free = (r, e) => { const s = r.P[e ? r.P.length - 2 : 0], d = r.P[e ? r.P.length - 1 : 1]; return Math.abs(d) > 585 || r.foot && !e || r.door && Math.hypot(s - door0[0], d - door0[1]) < 12 || open(s, d); }, door0 = f.D.w ? f.sd(f.D.w[1], f.D.w[2]) : [1e9, 1e9];
  for (let go = 0; go < 12; go++) { let ch = false; // take loose ends back
    const N = []; L.forEach((r, i) => { r.J = [0, 1].map(() => false); }); const touch = L.map(() => []);
    for (const [i, r] of L.entries()) { if (++work % 5 === 0) yield; for (const e of [0, 1]) { const s = r.P[e ? r.P.length - 2 : 0], d = r.P[e ? r.P.length - 1 : 1]; L.forEach((q, j) => { if (i === j) return; const [b, n, t] = onto(q.P, s, d, 5); if (n >= 0) { r.J[e] = true; touch[j].push(n / 2 + t); } }); } }
    for (const [i, r] of L.entries()) {
      const n = r.P.length / 2 - 1, okA = r.J[0] || free(r, 0), okB = r.J[1] || free(r, 1); if (okA && okB) { if (len(r.P) > 20) N.push(r); else ch = true; continue; } ch = true; const T = touch[i].filter((t) => t > 0.02 && t < n - 0.02).sort((a, b) => a - b); if (!T.length) continue;
      const A = okA ? 0 : T[0], B = okB ? n : T.at(-1); if (B - A < 0.05) continue; const at = (t) => { const k = Math.min(n - 1, Math.floor(t)), u = t - k; return [lerp(r.P[k * 2], r.P[k * 2 + 2], u), lerp(r.P[k * 2 + 1], r.P[k * 2 + 3], u)]; }, P = [...at(A)]; for (let k = Math.floor(A) + 1; k < B; k++) P.push(r.P[k * 2], r.P[k * 2 + 1]); P.push(...at(B)); if (len(P) > 20) N.push({ ...r, P, foot: r.foot && okA });
    }
    L = N; if (!ch) break;
  }
  // groups of streets joined to nothing else are too small to be a place
  const up = L.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (const [i, r] of L.entries()) { if (++work % 5 === 0) yield; for (const e of [0, 1]) { const s = r.P[e ? r.P.length - 2 : 0], d = r.P[e ? r.P.length - 1 : 1]; L.forEach((q, j) => { if (i !== j && root(i) !== root(j) && onto(q.P, s, d, 5)[1] >= 0) up[root(i)] = root(j); }); } }
  // no corner sharper than a car can take, but where another road joins the point stays
  const tips = L.flatMap((r) => [[r.P[0], r.P[1], r], [r.P.at(-2), r.P.at(-1), r]]);
  for (const r of L) { const P = r.P, held = (i) => tips.some(([s, d, q]) => q !== r && Math.abs(s - P[i]) < 14 && Math.abs(d - P[i + 1]) < 14); if (!P.some((_, i) => i % 2 === 0 && i > 1 && i < P.length - 2)) continue; for (let e = 0; e < 14; e++) { let ch = false; for (let i = 2; i < P.length - 2; i += 2) { const ax = P[i] - P[i - 2], az = P[i + 1] - P[i - 1], bx = P[i + 2] - P[i], bz = P[i + 3] - P[i + 1], l = Math.hypot(ax, az) + Math.hypot(bx, bz); if (l < 60 && Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) > 0.55 && !held(i)) { P[i] = (P[i] * 2 + P[i - 2] + P[i + 2]) / 4; P[i + 1] = (P[i + 1] * 2 + P[i - 1] + P[i + 3]) / 4; ch = true; } } if (!ch) break; } P.box = null; }
  const sum = {}, out = {}; L.forEach((r, i) => { const g = root(i); sum[g] = (sum[g] || 0) + len(r.P); if (r.k < 3 && !r.door || Math.abs(r.P[1]) > 585 || Math.abs(r.P.at(-1)) > 585) out[g] = true; }); L.forEach((r, i) => { r.good = !!out[root(i)]; }); /* good: its streets hold a main road or lead away out of sight */ return L.filter((r, i) => sum[root(i)] > 260 || r.k < 3);
}

// What a bridge of the railway keeps free: a band across the whole strip under an invented one; for a real river inside the town only its
// water, the banks and the ground beside the end walls. Streets cross it on bridges of their own.
function spanned(b, s, d, w, house = 0) {
  if (!b.town) return Math.abs(s - b.s) < b.len / 2 + 30; if (Math.abs(d) < 48 + w && Math.abs(s - b.s) < b.len / 2 + 8 + w) return true;
  if (!house || Math.abs(s - b.s) > wayReach(b) + 20) return false; const c = crossing(b, d); return Math.abs(s - c.center) < c.width + 13 + w * 0.7;
}
// is a street over the water of such a river?
const overRiver = (f, q) => { for (const { br } of f.st.rivers || []) if (br.town) { const c = crossing(br, q.d); if (Math.abs(q.s - c.center) < c.width + 3.5) return true; } return false; };

// Howrah Bridge is one straight line from bank to bank, and the road goes on straight behind it
function straightOver(f, L) {
  let best = null; for (const r of L) { if (r.k > 1) continue; let a = -1, b = -1; for (let i = 0; i < r.P.length; i += 2) if (f.wetAt(r.P[i], r.P[i + 1]) > 0.4) { if (a < 0) a = i; b = i; } if (a >= 0 && (!best || b - a > best.b - best.a)) best = { r, a, b }; } if (!best) return;
  const { r } = best; let P = r.P; if (P[0] < P.at(-2)) { const Q = []; for (let i = P.length - 2; i >= 0; i -= 2) Q.push(P[i], P[i + 1]); P = Q; } // from the station's side outwards
  let i = 0; while (i < P.length - 8 && f.wetAt(P[i], P[i + 1]) <= 0.4) i += 2; const j = Math.min(P.length - 2, i + 6), l = Math.hypot(P[j] - P[i], P[j + 1] - P[i + 1]) || 1, us = (P[j] - P[i]) / l, ud = (P[j + 1] - P[i + 1]) / l, Q = P.slice(0, i + 2), s0 = P[i], d0 = P[i + 1]; let w = 0;
  for (let e = 1; e < 45; e++) { const s = s0 + us * e * 16, d = d0 + ud * e * 16; if (s < f.zone.s0 + 6 || Math.abs(d) > 670) break; Q.push(s, d); if (f.wetAt(s, d) > 0.4) w = e * 16; }
  r.P = Q; r.over = [s0 + us * w / 2, d0 + ud * w / 2, w];
}

export class TownLand {
  constructor(world) {
    const { route, path, layout, net } = world; Object.assign(this, { world, route, path, layout, net, lite: world.lite }); this.group = new THREE.Group(); this.cells = new Map(); this.lanes = []; this.inbox = []; this.want = []; this.rgb = [0, 0, 0]; this.q = { s: 0, d: 0 }; this.mid = 0; this.hilly = false; this.towns = [];
    for (const f of route._maps || []) { if (f.first) { for (const k of Object.keys(f)) if (!f.first.has(k)) delete f[k]; f.st.pre = undefined; } /* the zero point was moved: laid out anew */ else f.first = new Set([...Object.keys(f), 'first']); f.owner = this; const w = path.world(f.st.s); f.st.lx = w.x; f.st.lz = w.z; f.x = w.x; f.z = w.z; f.roads = new TownRoads(this); if (f.hills) f.roads.reach = 62; f.taken = new Uint8Array(Math.ceil(2 * f.U / 8) * 160); f.tn = Math.ceil(2 * f.U / 8); f.cells = []; this.towns.push(f); }
    this.yards = world.yards; this.sidings = { runs: new Map(), close: (x, z, r = 4) => world.yards.near(x, z, r) < r };
    this.ponds = { at: (x, z) => { const q = this.near(x, z), f = q && townMapAt(route, q.s); return f && f.wetAt(q.s, q.d) > 0.35 ? this.path.at(q.s, SP).y : Infinity; } };
    // a road asks every town through the one that owns the place
    this.roads = { hit: (x, z, h) => { const f = this.townNear(x, z); return f && f.ready ? f.roads.hit(x, z, h) : 1e9; }, houseGap: (...a) => { const f = this.townNear(a[0], a[1]); return f ? f.roads.houseGap(...a) : 1e9; }, pose: Roads.prototype.pose, mesh: (c, major) => c.town.roads.mesh(c, major), rail: (x, z) => TownRoads.prototype.rail.call({ land: this }, x, z) };
  }
  townNear(x, z) { let b = null, bd = 1e12; for (const f of this.towns) { const d = (f.x - x) ** 2 + (f.z - z) ** 2; if (d < bd) { bd = d; b = f; } } return b; }
  near(x, z) { const f = this.townNear(x, z); if (!f) return null; const P = this.path, p = SP; let s = f.st.s, s0 = 0, e0 = 0; for (let i = 0; i < 9; i++) { P.at(s, p); const e = (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h), g = i && Math.abs(s - s0) > 1e-4 ? clamp((e0 - e) / (s - s0), 0.4, 3) : 1; /* far outside a tight curve a plain step swings to and fro */ s0 = s; e0 = e; s = clamp(s + e / g, 0, P.length - 1.01); if (Math.abs(e) < 0.02) break; } P.at(s, p); this.q.s = s; this.q.d = -(x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h); return this.q; }
  // the ground as its mesh draws it: straight between the columns of the strip
  surface(x, z) { const q = this.near(x, z); return q ? this.level(q.s, q.d) : 0; }
  level(s, d) { const G = this.world.ground, C = G.colsAt(s); if (Math.abs(d) >= 619) return G.height(s, clamp(d, -620, 620)); let a = 0, b = C.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (C[m] <= d) a = m; else b = m; } return lerp(G.height(s, C[a]), G.height(s, C[b]), (d - C[a]) / (C[b] - C[a])); }
  ground0(x, z) { return this.surface(x, z); }
  raw(x, z) { return this.surface(x, z); }
  channel(h) { return h; } // roads.js asks it: only the real lines sink the land below drawn water
  drowned() { return false; }
  cover(x, z) { const q = this.near(x, z), f = townMapAt(this.route, q.s); return f ? f.cover(q.s, q.d) : 0; }
  hue(x, z) { const q = this.near(x, z), f = townMapAt(this.route, q.s); return f ? f.hue(q.s, q.d, this.rgb) : null; }
  wet(x, z) { const q = this.near(x, z), f = townMapAt(this.route, q.s); return f ? f.wetAt(q.s, q.d) : 0; }
  slot(f, s, d) { const [u, v] = f.uv(s, d), i = Math.floor((u + f.U) / 8), j = Math.floor((v + 640) / 8); return i < 0 || j < 0 || i >= f.tn || j >= 160 ? -1 : j * f.tn + i; }
  mark(x, z) { const q = this.near(x, z), f = townMapAt(this.route, q.s); if (f) { const k = this.slot(f, q.s, q.d); if (k >= 0) f.taken[k] = 1; } }
  isTaken(x, z) { const q = this.near(x, z), f = townMapAt(this.route, q.s); if (!f) return false; const k = this.slot(f, q.s, q.d); return k < 0 || f.taken[k] > 0 || !!f.rails && f.rails(x, z, 4); }
  // does something of the map stand here? Asked by the fields, forests and people of the open country
  blocks(f, s, d, small) {
    this.prepare(f); const k = this.slot(f, s, d), ad = Math.abs(d); if (k < 0) return false; if (ad > 9 && (f.taken[k] || f.wetAt(s, d) > 0.12)) return true; if (f.pre.core(s, d, 5)) return true; if (this.world.net.nearTrack(s, d) < (small ? 4.8 : 14)) return true;
    const p = this.path.world(s, d); if (f.roads.hit(p.x, p.z) < (small ? 1 : 4) || f.rails && f.rails(p.x, p.z, small ? 3.4 : 8)) return true; const c = f.cover(s, d); return c === BUILT || c === WATER || !small && !c;
  }
  styleAt(h) { const f = this.townNear(h.x, h.z), st = f.st, reg = st.region || dominantRegionAt(this.route, st.s); st.style2 ||= cityLook(st, reg); return { st, reg, S: st.style2, D: Math.hypot(f.x - h.x, f.z - h.z) }; }
  cellAt(f, x, z) { const a = Math.floor(x / 400), b = Math.floor(z / 400), k = f.st.index + ':' + a + ',' + b; let c = this.cells.get(k); if (!c) { this.cells.set(k, c = { key: k, x: a * 400, z: b * 400, size: 400, list: [], roads: [], piers: [], pts: [], fac: [], trees: [], top: 0, town: f }); f.cells.push(c); } return c; }

  prepare(f) { if (!f.ready) { f.job ||= this.prepareGen(f); while (!f.job.next().done); } }
  // the maps along a stretch are worked out before its ground is made
  *ahead(s0, s1) { for (const f of this.towns) if (f.zone.s1 + 110 > s0 && f.zone.s0 - 110 < s1) while (!f.ready) { if ((f.job ||= this.prepareGen(f)).next().done) break; yield; } }
  // the station's own ground, planned after the map before anything else is laid: building, yard, offices, car parks, a second entrance
  *own(f, W) {
    const { st, D, zone } = f, P = this.path, net = this.net, Y = this.yards, reg = st.region || dominantRegionAt(this.route, st.s), half = stationHalf(st, reg), H = D.h, C = new Map(), key = (x, z) => Math.floor(x / 24) * 4096 + Math.floor(z / 24);
    for (let i = 0; i < H.length / 5; i++) { if (i % 200 === 199) yield; const j = i * 5, [s, d] = f.sd(H[j] / 2, H[j + 1] / 2); if (Math.abs(s - st.s) > st.platLen / 2 + 190 || Math.abs(d) > 330) continue; const t = H[j + 3] + 16384, l = H[j + 2] + 128, w = Math.max(3, (t & 1023) / 4), a = P.at(s, SP).h + (t >> 10) * Math.PI / 31 + f.turn(f.uv(s, d)[0]), [x, z] = W(s, d), h = [x, z, Math.cos(a), Math.sin(a), l / 2 + 0.8, w / 2 + 0.8], R = Math.hypot(l, w) / 2 + 1; for (let u = Math.floor((x - R) / 24); u <= (x + R) / 24; u++) for (let v = Math.floor((z - R) / 24); v <= (z + R) / 24; v++) { const k = u * 4096 + v; if (!C.has(k)) C.set(k, []); C.get(k).push(h); } }
    const ground = { path: P, level: (x, z) => this.surface(x, z), wet: (x, z) => { const q = this.near(x, z); return f.wetAt(q.s, q.d); }, rail: (x, z) => { const q = this.near(x, z); return Math.min(net.nearTrack(q.s, q.d), q.s < net.lo || q.s > net.hi ? 1e9 : Math.abs(q.d), Y.near(x, z, 14)); }, hut: (x, z) => { const L = C.get(key(x, z)); if (L) for (const [hx, hz, c, e, a, b] of L) { const u = x - hx, v = z - hz; if (Math.abs(u * c + v * e) < a && Math.abs(v * c - u * e) < b) return true; } return false; } };
    const world = (q) => { const o = []; for (let i = 0; i < q.length; i += 2) o.push(...W(...f.sd(q[i], q[i + 1]))); return o; }, lanes = D.roads.map(([k, ...p]) => ({ k, P: world(p) })), places = (D.p || []).map(([k, n, m, ...q]) => [k, n, m, world(q)]), code = st.code || st.id; yield;
    if (st.head) { const h = headOf(P, st); f.pre = new Precinct({ st: h.st, region: reg, ground: { ...ground, path: h.path, railway: (x, z) => { const q = this.near(x, z); return q.s > st.s0 - 30 && q.s < st.s1 + 30 && q.d > st.plats[0].a - 3 && q.d < Math.max(st.plats.at(-1).b, st.rightMax || 0) + 3; } }, places, lanes, code, main: { st, path: P } }); }
    else f.pre = new Precinct({ st, region: reg, ground, places, lanes, code }); yield;
    // a second entrance beyond the last platform: where the map has a building there, else at the foot of the bridge of a large station
    const side = st.side ? 1 : -1, far = (d) => (side < 0 ? d - Math.max(st.plats.at(-1).b, st.rightMax || 0) : st.plats[0].a - d); let B = null; for (const [k, , , ...q] of D.p || []) if ((k === 'S' || k === 'S2') && q.length > 5) { let a = 1e9, b = -1e9, lo = 1e9, hi = -1e9; for (let i = 0; i < q.length; i += 2) { const [s, d] = f.sd(q[i], q[i + 1]), e = far(d); a = Math.min(a, s - st.s); b = Math.max(b, s - st.s); lo = Math.min(lo, e); hi = Math.max(hi, e); } if (lo > -6 && lo < 42 && b - a > 12 && Math.abs(a + b) / 2 < st.platLen / 2 - 12 && (!B || b - a > B[1])) B = [(a + b) / 2, b - a]; }
    const rank = rankOf(st), foot = stationBridges(st, reg)[0]; if (!B && rank === 3 && foot) B = [foot - st.s - 34, 26]; if (B && rank > 1) { const hw = clamp(B[1] / 2, 9, 21), rear = { ds: Math.round(clamp(B[0], -st.platLen / 2 + hw + 12, st.platLen / 2 - hw - 12)), half: hw, D: 9 }, q = new Precinct({ st, region: reg, ground, lanes, code, rear }); let ok = true; for (const X of [-hw, 0, hw]) for (const e of [0.5, 9, 14]) { const [x, z] = q.at(X, e); if (ground.wet(x, z) > 0.12 || ground.rail(x, z) < 5 || Math.abs(q.level(X, e) - q.rail + 0.64) > 2) ok = false; } if (ok) f.back = q; } yield;
  }
  // how far the steps of a footbridge at s have to go to reach the yard or a street; null: there is nothing to go to. side: -1 left, 1 right
  exit(st, s, d, side) {
    const f = this.towns.find((q) => q.st === st); if (!f || !f.ready) return undefined; for (let e = 1; e < 62; e++) { const { x, z } = this.path.world(s, d + side * e, 0); if ([f.pre, f.back].some((P) => P && P.front && (([X, q]) => P.front.inside(X, q))(P.inv(x, z)))) return e + 1; const h = f.roads.hit(x, z); if (h < 0) return e; if (h < 2.6) continue; if (e > 3 && this.isTaken(x, z) || this.yards.near(x, z, 4) < 4 || f.wetAt(s, d + side * e) > 0.2) return null; } return null;
  }
  // the yard as the building meets it: how high it lies there and how far the steps may reach
  front(st) { const f = this.towns.find((q) => q.st === st), P = f && f.ready && f.pre; return P && (P.rank || P.front) ? { yard: P.level(0, P.D + 3) + (f.hills ? 0.07 : 0.17) - P.rail, room: P.e0 - P.D } : null; }
  *prepareGen(f) {
    const { st, zone, D } = f, P = this.path, net = this.net, W = (s, d) => { const p = P.world(s, d); return [p.x, p.z]; };
    // the yard: tracks of the map led into the running lines (sidings.js). They come before everything else, the rest keeps clear of them; only the road to the station's door (w) goes first, a siding ends before it
    const way = []; if (D.w) for (let i = 1; i < D.w.length; i += 2) way.push(...f.sd(D.w[i], D.w[i + 1])); const Y = this.yards, runs = yield* yardOf({ net, route: this.route, path: P }, st, D.rail.map((t) => { const Q = []; for (let i = 0; i < t.P.length; i += 2) Q.push(f.sd(t.P[i], t.P[i + 1])); return { P: Q, a: t.a, b: t.b, k: t.k }; }), zone, [st.plats[0].a - (st.side ? 4 : 31), Math.max(st.plats.at(-1).b, st.rightMax || 0) + (st.side ? 31 : 4)],
      ((zone0) => (s, d) => (zone0(s, d) || s < net.lo + 2 || s > net.hi - 2 || f.wetAt(s, d) > 0.3 || way.length && onto(way, s, d, 9)[0] < 8 || f.hills && Math.abs(f.relief(s, d)) > 4.5 || Math.abs(d) > 205 && zone.flyovers.some((q) => Math.abs(s - q) < 11) ? BLOCK : 0))(frontZone(st, st.region || dominantRegionAt(this.route, st.s))));
    yield* Y.add(st.index, runs, (s, d) => this.level(s, d)); this.sidings.runs.set(st.id, runs); f.rails = (x, z, r) => Y.near(x, z, r) < r;
    // a flyover stays up until it has passed over the last siding
    zone.yard = new Map(zone.flyovers.map((q) => { const o = [0, 0]; for (const r of runs) for (const [s, d] of r.P) if (Math.abs(s - q) < 14 && Math.abs(d) < 212) { const k = d < 0 ? 0 : 1; o[k] = Math.max(o[k], Math.abs(d) + 9); } return [q, o]; }));
    yield* this.own(f, W); const pre = f.pre; let back = f.back; f.laid = [pre, back].filter((q) => { if (!q) return false; q.room = 12; q.flatten(); q.flattenLots(); return q.plane || q.flats; }); yield; const core = (s, d, w) => pre.core(s, d, w) || !!back && Math.abs(s - back.s) < back.half + 90 && (([x, z]) => back.claimed(x, z, w))(W(s, d));
    // streets
    const T = this.route.tunnels || [], cut = (s, d, w) => net.nearTrack(s, d) < w + 5.2 || !this.soft && Y.at(s, d, w + 3.6) < w + 3.6 || Math.abs(d) < w + 6 && s > net.lo - 6 - w && s < net.hi + 6 + w || core(s, d, w + 0.4) || T.some((t) => s > t.s0 - 60 && s < t.s1 + 60) || this.route.bridges.some((b) => spanned(b, s, d, w));
    const list = yield* streets(f, cut, (s, d) => { const [x, z] = W(s, d); return pre.open(x, z) || !!back && back.open(x, z); }, f.hills ? (r) => this.climbs(r) : null); if (f.st.code === 'HWH') straightOver(f, list); yield; let id = 0;
    // the finished streets as lines of the world, for the side roads of yards and car parks: ends of a flyover's ramp are no place to join
    const xz = (Q) => { const o = []; for (let i = 0; i < Q.length; i += 2) o.push(...W(Q[i], Q[i + 1])); return o; }, back2 = (Q) => { const o = []; for (let i = 0; i < Q.length; i += 2) { const q = this.near(Q[i], Q[i + 1]); o.push(q.s, q.d); } return o; }, hut = pre.G.hut, lot = (q, x, z) => q.lots.some((l) => { const [X, e] = l.inv(x, z); return X > l.a - 1 && X < l.b + 1 && e > l.foot(X) - 1 && e < l.top(X) + 1; });
    const ground = (x, z) => { const q = this.near(x, z), s = q.s, d = q.d; const m = this.climb ? 75 : 12; if (this.climb && Math.abs(d) > 150) { const a = W(s - 20, d), b = W(s + 20, d); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 18) return 0; } /* inside a tight curve the strip of land folds over itself */ return Math.abs(d) > (this.climb ? 645 : 600) || s < zone.s0 + m || s > zone.s1 - m || f.hills && !this.climb && this.steep(s, d, 2.2) || cut(s, d, this.climb ? 4 : 2) || !this.soft && f.wetAt(s, d) > 0.12 || zone.flyovers.some((e) => Math.abs(s - e) < 16 && Math.abs(d) < flyoverFoot(zone, Math.sign(d) || 1, e) + 10) ? 0 : this.soft && f.wetAt(s, d) > 0.12 ? 7 : this.soft && Y.at(s, d, 7) < 7 ? 4 : hut(x, z) ? 5 : 1; }, open = (x, z) => (lot(pre, x, z) ? this.soft ? 6 * ground(x, z) : 0 : ground(x, z)) * (this.climb && Math.abs(this.near(x, z).d) < 24 ? 3 : 1); let map = null; const edge = () => { const o = [], a = Math.max(zone.s0 + 30, st.s - 600), b = Math.min(zone.s1 - 30, st.s + 600); for (let s = a; s <= b; s += 20) o.push(...W(s, (st.side ? 1 : -1) * 632)); return new RoadMap([{ k: 3, P: o }]); }, parks = () => new RoadMap(pre.lots.filter((l) => 'PMCB'.includes(l.kind)).map((l) => { const o = []; for (let X = l.a; X < l.b; X += 3) o.push(...l.at(X, l.top(X))); o.push(...l.at(l.b, l.top(l.b))); for (let X = l.b; X > l.a; X -= 3) o.push(...l.at(X, l.foot(X))); o.push(...l.at(l.a, l.foot(l.a)), o[0], o[1]); return { k: 4, P: o }; })), main = () => (map ||= new RoadMap(list.filter((r) => !r.foot && r.good).map((r) => ({ k: r.k, P: xz(r.P) })))), roads = () => new RoadMap(list.filter((r) => !r.foot).map((r) => ({ k: r.k, P: xz(r.P) }))), lay = (L, good = true) => { list.push({ door: true, k: joinClass(L.P, list.filter((r) => !r.foot).map((r) => ({ k: r.k, P: xz(r.P) })), L.k), P: back2(L.P), good }); map = null; }, h = (x, z) => this.surface(x, z), long = this.long, none = f.D.w === 0 && !long;
    // does a street that leads on touch this yard? One that ends in the next lane is not enough: a station has a road to the main road or out of sight
    const onMain = (q) => { const F = q.front, m = main(), by = (x, z) => { const r = m.near(x, z); return !!r && r.e < 1.4; }; for (let X = F.a; X <= F.b + 0.1; X += 1.5) if (by(...q.at(X, F.top(X) + 0.4))) return true; for (const X of [F.a - 0.4, F.b + 0.4]) for (let e = F.foot(X); e < F.top(X); e += 1.5) if (by(...q.at(X, e))) return true; return list.some((r) => r.good && [0, r.P.length - 2].some((i) => { const [x, z] = W(r.P[i], r.P[i + 1]); return q.front.inside(...q.inv(x, z)); })); };
    // the way out: to the nearest road that leads on, or over the land until it is out of sight. long: as far as it takes (scripts/real/doors.mjs looks once and keeps the way in the map)
    const away = function* (q, near) { if (land.climb && f.hills) { const L = land.climb(land, st, q, { cost: open, rim: 630, roads: list.filter((r) => !r.foot && r.good).map((r) => ({ k: r.k, P: xz(r.P) })) }); if (L) { q.found = L.P; q.far = L.len; return { P: L.P, k: 3, len: L.len }; } return null; } /* offline: a road with a level of its own (scripts/real/climb.mjs) */ const a = yield* q.way(main(), open, { h, reach: long ? 3000 : near }); if (q === back || a && (!long || a.len < 900)) return a; const g = q.front?.gates, b = yield* q.way(edge(), (x, z) => (Math.abs(land.near(x, z).d) > 600 ? 1 : open(x, z)), { h, reach: long ? 3400 : 1100, step: 9 }); if (a && b && a.len < b.len * 1.7 + 200) { if (g) q.front.gates = g; q.found = a.P; q.far = a.len; return a; } return b || a; }, land = this;
    for (const q of [pre, back]) if (q && q.front) { // streets end in the yard, and a yard without one gets a way out
      const sd = (x, z) => { const o = this.near(x, z); return [o.s, o.d]; }; for (const r of list) for (const e of [0, 1]) { const n = r.P.length, i = e ? n - 2 : 0, [x, z] = W(r.P[i], r.P[i + 1]); if (Math.abs(r.P[i + 1]) < 200 && q.open(x, z)) { const m = sd(...q.meet(x, z)); if (Math.hypot(m[0] - r.P[i], m[1] - r.P[i + 1]) < 1) continue; if (e) r.P.push(...m); else r.P.unshift(...m); r.P.box = null; } } yield;
      const L = q.link(list.filter((r) => !r.foot).map((r) => { const o = []; for (let i = 0; i < r.P.length; i += 2) o.push(...W(r.P[i], r.P[i + 1])); return { k: r.k, P: o }; }), (x, z) => { const [s, d] = sd(x, z); return !cut(s, d, 2) && f.wetAt(s, d) < 0.2; }); if (L) { if (long) q.found = L.P; const r = main().near(...L.P.slice(-2)); lay(L, !!r && r.e < 1); } if (!q.linked && q === pre && none) q.front.bare = true; else if (!q.linked || q === pre && !none && !onMain(q)) { const had = q.linked ? q.front.gates : [], e = yield* away(q, q === back ? 260 : 700); if (e) { lay(e); q.front.gates = [...had, ...q.front.gates]; } else if (had.length) q.front.gates = had; else if (q !== back) q.front.bare = true; /* nothing stands parked there */ } if (q === back && !back.linked) back = f.back = null; /* no way to it: no second entrance */ yield;
    } else if (q && q === back) back = f.back = null; else if (q && q.apron && !none) { const e = yield* away(q, 400); if (e) lay(e); }
    for (const e of yield* pre.join(roads(), ground, { h })) list.push({ k: e.k, P: back2(e.P) }); yield; if (pre.front?.bare && !none) { const e = yield* pre.way(parks(), open, { h, reach: 300, step: 5 }); if (e) { lay(e); pre.front.bare = false; } } /* into a car park that has a street */ yield;
    st.pre = [pre, back];
    for (const r of list) {
      const Q = []; for (let i = 0; i < r.P.length; i += 2) { const [x, z] = W(r.P[i], r.P[i + 1]); Q.push(x, z); } const R = f.roads.make(Q, r.k, 't' + st.index + ':' + id++); if (!R) continue; R.sd = r.P; R.town = f; R.door = !!r.door; R.src = r.i; f.roads.enter(R); (f.list ||= []).push(R); if (id % 6 === 0) yield;
    }
    // houses: as many as the map has, clear of roads, rails and the railway's own land
    const H = D.h; for (let i = 0; i < H.length / 5; i++) {
      if (i % 60 === 59) yield; const j = i * 5, t = H[j + 3] + 16384; let [s, d] = f.sd(H[j] / 2, H[j + 1] / 2), l = H[j + 2] + 128, w = Math.max(3, (t & 1023) / 4); const a0 = (t >> 10) * Math.PI / 31; if (s < zone.s0 + 30 || s > zone.s1 - 30) continue; const d1 = f.warp(s, d); if (Math.abs(d1) > Math.max(600, Math.abs(d))) continue; if (d1 !== d && (Math.abs(d1) - Math.abs(d)) > 260 + 200 * hash2(i, 3)) continue; d = d1;
      const half = crossTrackRadius(l, w, a0), near = Math.min(net.nearTrack(s, d - half), net.nearTrack(s, d), net.nearTrack(s, d + half)); if (near < 5.5 || Math.abs(d) < 7 + half && s > net.lo - 8 - half && s < net.hi + 8 + half) continue; { let own = false; for (const u of [-0.5, -0.25, 0, 0.25, 0.5]) for (const v of [-0.5, 0, 0.5]) if (!own && core(s + u * l * Math.cos(a0) - v * w * Math.sin(a0), d + u * l * Math.sin(a0) + v * w * Math.cos(a0), 0.8)) own = true; if (own) continue; }
      if (zone.flyovers.some((q) => Math.abs(s - q) < 9 + Math.max(l, w) / 2 && Math.abs(d) < flyoverFoot(zone, Math.sign(d), q) + 8) || f.wetAt(s, d) > 0.25 || T.some((t) => s > t.s0 - 60 && s < t.s1 + 60) || this.route.bridges.some((b) => spanned(b, s, d, Math.max(l, w) / 2, 1))) continue;
      let [x, z] = W(s, d); const h = P.at(s, SP).h, a = h + a0 + f.turn(f.uv(s, d)[0]); let gap = f.roads.houseGap(x, z, l, w, a); if (gap < 1.15) { if (gap < -2.4) continue; const gx = f.roads.hit(x + 1, z) - f.roads.hit(x - 1, z), gz = f.roads.hit(x, z + 1) - f.roads.hit(x, z - 1), m = (1.3 - gap) / (Math.hypot(gx, gz) || 1); x += gx * m; z += gz * m; if (f.roads.houseGap(x, z, l, w, a) < 1.1) continue; }
      const c = Math.cos(a), e = Math.sin(a); let bad = false; const nu = Math.max(2, Math.ceil(l / 7)), nv = Math.max(2, Math.ceil(w / 7)); for (let p = 0; p <= nu && !bad; p++) for (let q = 0; q <= nv; q++) { const u = p / nu - 0.5, v = q / nv - 0.5; const px = x + u * l * c - v * w * e, pz = z + u * l * e + v * w * c, t1 = Math.abs(d) < 170 ? this.near(px, pz) : null, s1 = t1 ? t1.s : -1e9, d1 = t1 ? t1.d : 1e9; if (f.rails(px, pz, 4) || t1 && net.nearTrack(s1, d1) < 4 || s1 > st.s0 - 2 && s1 < st.s1 + 2 && st.plats.some((p) => d1 > p.a - 1.5 && d1 < p.b + 1.5)) { bad = true; break; } } if (bad) continue;
      this.cellAt(f, x, z).list.push({ i: st.index * 4001 + i, x, z, l, w, a, k: H[j + 4] & 31, f: H[j + 4] >> 5, off: Math.abs(d), s }); const st_ = Math.max(4, l / 6); for (let u = -l / 2; u <= l / 2 + 0.1; u += st_) for (const v of [-w / 2 - 0.5, 0, w / 2 + 0.5]) { const k = this.slot(f, s + u * Math.cos(a0) - v * Math.sin(a0), d + u * Math.sin(a0) + v * Math.cos(a0)); if (k >= 0) f.taken[k] = 1; }
    }
    // the level of every street: over the ground on both sides, evened out along its way
    for (const R of f.hills ? (f.list || []).slice().sort((a, b) => a.k - b.k) : f.list || []) {
      const lo = new Float32Array(R.n), up = new Float32Array(R.n).fill(1e9); for (let i = 0; i < R.n; i++) { if (i % 24 === 23) yield; let m = -1e9; for (const u of [-1, 0, 1]) { const q = this.near(R.X[i] + R.NX[i] * u * R.W[i], R.Z[i] + R.NZ[i] * u * R.W[i]); m = Math.max(m, this.level(q.s, q.d)); } R.G[i] = m; R.Y[i] = m + (f.hills ? 0.1 : 0.2); lo[i] = f.hills ? -1e9 : R.Y[i]; if (f.wet && f.wetAt(this.q.s, this.q.d) > 0.15) lo[i] = Math.max(lo[i], P.at(this.q.s, SP).y - 0.4 + (f.hills && f.wi ? f.levels[f.wi - 1] + 0.7 : 0)); }
      const y = Array.from(R.Y); if (f.hills) yield* this.slope(R, y, lo, up); levelProfile(y, R.cum, 0.12, lo, up); for (let i = 0; i < R.n; i++) R.Y[i] = y[i];
      if (f.wet) { let run = []; for (let i = 0; i <= R.n; i++) { const wet = i < R.n && (() => { const q = this.near(R.X[i], R.Z[i]); return f.wetAt(q.s, q.d) > 0.4 || overRiver(f, q); })(); if (wet) { run.push(i); continue; } if (run.length > 1 && R.cum[run.at(-1)] - R.cum[run[0]] > 14) this.bridge(f, R, Math.max(0, run[0] - 1), Math.min(R.n - 1, i)); run = []; } }
      R.ready = true; for (const p of R.piers) this.cellAt(f, p.x, p.z).piers.push(p);
      for (let i = 0; i < R.n - 1; i += 31) { const j = Math.min(R.n - 1, i + 31), m = (i + j) >> 1; this.cellAt(f, R.X[m], R.Z[m]).roads.push([R, i, j]); } if (R.k < 3 && R.cum[R.n - 1] > 160) { R.lane = { kind: 'real', id: R.id, road: R, k: R.k === 2 ? 1 : 0, a: 0, b: R.cum[R.n - 1], d: 0, roads: this.roads, town: f }; this.lanes.push(R.lane); }
    }
    for (const q of [pre, back]) if (q) for (const L of [...(q.front ? [q.front] : []), ...q.lots]) for (let X = L.a; X <= L.b; X += 3.5) for (let e = L.foot(X); e <= L.top(X); e += 3.5) this.mark(...L.at(X, e)); for (const m of pre.marks) this.mark(m.x, m.z); yield;
    yield* this.scatter(f); f.ready = true;
  }
  // The level of a street in the hills. Between the highest and the lowest line a road of this grade can take over the ground lies the one that needs
  // the least digging and heaping; where it meets a street that is there already it takes the level of that one.
  *slope(R, y, lo, up) {
    const n = R.n, C = R.cum, g = GRADE, hi = y.slice(), lw = y.slice(), pin = []; for (let i = 1; i < n; i++) { const e = (C[i] - C[i - 1]) * g; hi[i] = Math.max(hi[i], hi[i - 1] - e); lw[i] = Math.min(lw[i], lw[i - 1] + e); } for (let i = n - 2; i >= 0; i--) { const e = (C[i + 1] - C[i]) * g; hi[i] = Math.max(hi[i], hi[i + 1] - e); lw[i] = Math.min(lw[i], lw[i + 1] + e); }
    for (let i = 0; i < n; i++) y[i] = (hi[i] + lw[i]) / 2; yield;
    for (let i = 0; i < n; i++) { if (i % 24 === 23) yield; const h = R.town.roads.level(R.X[i], R.Z[i], R); if (h !== null && Math.abs(h - y[i]) < 14) pin.push([i, h]); }
    for (const [j, h] of pin) for (let i = 0; i < n; i++) { const e = Math.abs(C[i] - C[j]) * g; up[i] = Math.min(up[i], h + e); lo[i] = Math.max(lo[i], h - e); } for (let i = 0; i < n; i++) if (lo[i] > up[i]) lo[i] = up[i] = (lo[i] + up[i]) / 2;
  }
  // on such a flank a road of half width w has no room for its banks
  steep(s, d, w) { const r = w + wide(d) * 1.25; return Math.hypot(this.level(s + r, d) - this.level(s - r, d), this.level(s, d + r) - this.level(s, d - r)) / 2 > FLANK * DOOR; }
  // the pieces of a street in the hills that lie on ground a road can follow: no long dam or cutting on the way, no steep flank under it
  climbs(r) {
    const out = [], P = [], g = r.door ? DOOR : 1; { const Q = r.P; P.push(Q[0], Q[1]); for (let i = 2; i < Q.length; i += 2) { const n = Math.max(1, Math.ceil(Math.hypot(Q[i] - Q[i - 2], Q[i + 1] - Q[i - 1]) / 12)); for (let e = 1; e <= n; e++) P.push(lerp(Q[i - 2], Q[i], e / n), lerp(Q[i - 1], Q[i + 1], e / n)); } }
    const n = P.length / 2, G = [], C = [0], bad = []; for (let i = 0; i < n; i++) { const s = P[i * 2], d = P[i * 2 + 1], a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2, l = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1]) || 1, us = -(P[b + 1] - P[a + 1]) / l, ud = (P[b] - P[a]) / l, w = HALF[r.k] + wide(d) * 1.25; G.push(this.level(s, d)); if (i) C.push(C[i - 1] + Math.hypot(s - P[i * 2 - 2], d - P[i * 2 - 1])); bad.push(Math.max(Math.abs(this.level(s + us * w, d + ud * w) - G[i]), Math.abs(this.level(s - us * w, d - ud * w) - G[i])) > FLANK * g); }
    const take = (a, b) => { if (b - a < 1 || C[b] - C[a] < 24) return; const h = G.slice(a, b + 1), l = h.slice(), m = b - a; for (let i = 1; i <= m; i++) { const e = (C[a + i] - C[a + i - 1]) * GRADE; h[i] = Math.max(h[i], h[i - 1] - e); l[i] = Math.min(l[i], l[i - 1] + e); } for (let i = m - 1; i >= 0; i--) { const e = (C[a + i + 1] - C[a + i]) * GRADE; h[i] = Math.max(h[i], h[i + 1] - e); l[i] = Math.min(l[i], l[i + 1] + e); }
      let top = 0; for (let i = 0; i <= m; i++) top = Math.max(top, (h[i] - l[i]) / 2); if (top <= DAM * g) { out.push({ ...r, P: P.slice(a * 2, b * 2 + 2) }); return; } const lim = Math.max(DAM * g, top * 0.7); for (let i = 0, q = -1; i <= m + 1; i++) { const ok = i <= m && (h[i] - l[i]) / 2 < lim; if (ok && q < 0) q = i; else if (!ok && q >= 0) { take(a + q, a + i - 1); q = -1; } } };
    for (let i = 0, q = -1; i <= n; i++) { const ok = i < n && !bad[i]; if (ok && q < 0) q = i; else if (!ok && q >= 0) { take(q, i - 1); q = -1; } } return out;
  }
  // a road over water stands on piers: DECK | HIGH in roads.js draws parapets and the underside
  bridge(f, R, a, b) {
    const great = f.st.code === 'HWH' && R.k < 2 && R.cum[b] - R.cum[a] > 240; if (great) f.great = [R, (R.cum[a] + R.cum[b]) / 2, R.cum[b] - R.cum[a]];
    const up = (great ? 5 : R.k < 3 ? 2.2 : 0.9) * clamp(Math.min(R.cum[a], R.cum[R.n - 1] - R.cum[b]) / 60, 0, 1), y0 = R.Y[a], y1 = R.Y[b], L = R.cum[b] - R.cum[a], ramp = great ? 90 : 60; for (let i = 0; i < R.n; i++) { const s = R.cum[i], out = s < R.cum[a] ? R.cum[a] - s : s > R.cum[b] ? s - R.cum[b] : 0; if (out < ramp) R.Y[i] += up * smooth(ramp, 0, out); }
    for (let i = a; i <= b; i++) { R.F[i] |= i > a && i < b ? 6 : 4; R.Y[i] = Math.max(R.Y[i], lerp(y0, y1, (R.cum[i] - R.cum[a]) / (L || 1)) + up); }
    if (great) return; const m = Math.round(L / 24); for (let e = 1; e < m; e++) { const p = this.roads.pose(R, R.cum[a] + L * e / m, {}); R.piers.push({ x: p.x, z: p.z, nx: p.nx, nz: p.nz, w: p.w, y: p.y - 1.1, g: this.surface(p.x, p.z) - 1 }); }
  }
  // trees of the gardens, streets and banks: where the satellite saw them
  *scatter(f) {
    const { st, zone } = f, r = rng(st.index * 517 + 3), S = this.styleAt({ x: f.x, z: f.z }).S, kinds = S.garden || ['neem'], max = this.lite ? 500 : 5200, n = this.lite ? 5000 : 30000; let k = 0;
    for (let i = 0; i < n && k < max; i++) { if (i % 90 === 89) yield; const s = lerp(zone.s0 + 20, zone.s1 - 20, r()), d = (r() < 0.5 ? -1 : 1) * (15 + 590 * r() ** 1.7), c = f.cover(s, d); if (c === WATER || !c) continue; const wood = c === TREES ? 1 : c === SHRUB ? 0.25 : c === BUILT ? 0.24 + 0.46 * (S.green ?? 0.5) : 0.08, bank = f.wetAt(s + 9, d) > 0.4 || f.wetAt(s, d + 9) > 0.4 || f.wetAt(s, d - 9) > 0.4; if (r() > (bank ? 0.5 : wood) || f.wetAt(s, d) > 0.1) continue;
      const q = this.slot(f, s, d); const free = this.net.nearTrack(s, d); if (q < 0 || f.taken[q] || free < 9) continue; if (f.pre.core(s, d, 3)) continue; if (zone.flyovers.some((e) => Math.abs(s - e) < 13)) continue; const p = this.path.world(s, d); if (f.roads.hit(p.x, p.z) < 1.8 || f.rails(p.x, p.z, 8)) continue;
      const kind = kinds[Math.floor(r() * kinds.length)], size = Math.min(0.62 + r() * 0.6, (free - 4) / reachOf(kind)); if (size < 0.45) continue; // beside a siding only a young tree, no branch over the wires
      f.taken[q] = 2; k++; this.cellAt(f, p.x, p.z).trees.push([p.x, this.level(s, d), p.z, kind, size, r() * 6.28]); }
  }
  *waterOf(f) {
    const g = new THREE.Group(), pos = [], idx = []; for (const w of f.water) { if (w.br) continue; yield; const V = w.L.map((r) => r.map(([s, d]) => new THREE.Vector2(s, d))), A = V.flat(), o = pos.length / 3; for (const q of A) { const p = this.path.world(q.x, q.y); pos.push(p.x, this.path.at(q.x, SP).y - 0.64 + w.y, p.z); } let T; try { T = THREE.ShapeUtils.triangulateShape(V[0], V.slice(1)); } catch (e) { continue; }
      for (const [a, b, c] of T) { if (!A[a] || !A[b] || !A[c]) continue; if ((A[b].x - A[a].x) * (A[c].y - A[a].y) - (A[b].y - A[a].y) * (A[c].x - A[a].x) > 0) idx.push(o + a, o + c, o + b); else idx.push(o + a, o + b, o + c); } }
    if (idx.length) { const G = new THREE.BufferGeometry(), m = pos.length / 3, uv = new Float32Array(m * 2), nor = new Float32Array(m * 3); for (let i = 0; i < m; i++) { nor[i * 3 + 1] = 1; uv[i * 2] = pos[i * 3] / 20; uv[i * 2 + 1] = pos[i * 3 + 2] / 20; } G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setIndex(idx); const M = new THREE.Mesh(G, TownLand.water ||= waterMaterial(0x49645c, { opacity: 1, scale: 0.12, flow: [0.03, 0.012] })); M.receiveShadow = true; g.add(M); }
    return g;
  }
  // station yard, water and flyovers of one town
  *placeOf(f) {
    this.prepare(f); const g = new THREE.Group(), w = this.world; if (f.water.length) g.add(yield* this.waterOf(f)); yield;
    { const y = new THREE.Group(), B = new Builder({ tile: 260 }), E = this.styleAt({ x: f.x, z: f.z }); y.name = 'forecourt'; for (const q of [f.pre, f.back]) if (q) yield* precinctGen(q, { g: y, path: this.path, B, land: this, S: E.S, reg: E.reg, lite: this.lite, shadows: w.gfx.shadows !== 'off', up: f.hills ? 0.07 : 0.17 }); yield* B.buildGen(y); plantTrees(y, B.trees); g.add(y); } yield;
    if (f.great) { const [R, m, l] = f.great, q = {}; g.add(howrahBridge((s) => { const p = this.roads.pose(R, clamp(m + s, 0, R.cum[R.n - 1]), q); return [p.x, p.y, p.z, p.nx, p.nz, p.w]; }, l, (x, z) => this.surface(x, z))); yield; }
    if (f.zone.flyovers.length) { const B = new Builder({ tile: 260 }); let k = f.st.index; for (const q of f.zone.flyovers) yield* buildFlyover(B, g, w, f.zone, q, k++); yield* B.buildGen(g); }
    return g;
  }
  *treesOf(c) { const g = new THREE.Group(); yield; plantTrees(g, c.trees); return g; }
  *work(x, z) { // one piece at a time, the most wanted first
    let best = null, bd = 1e9; const lite = this.lite, gone = (o, k) => { if (o[k] && o[k] !== 1) { this.world.forgetLods('T' + o[k].id); o[k].traverse((m) => { this.world.nearOnly?.delete(m); if (m.isInstancedMesh) m.dispose(); }); } this.drop(o, k); }, ask = (o, k, d, w) => { if (!o[k] && d * w < bd) { bd = d * w; best = [o, k]; } };
    for (const f of this.towns) { const d = Math.max(0, f.zone.s0 - this.focusS, this.focusS - f.zone.s1); f.dist = d; if (d < (lite ? 1500 : 2500)) { if (!f.ready) { yield* this.ahead(f.zone.s0, f.zone.s1); return true; } ask(f, 'place', d, 1); } else if (d > 3600 && f.place && f.place !== 1) gone(f, 'place'); }
    for (const c of this.cells.values()) { const d = Math.hypot(Math.max(c.x - x, x - c.x - c.size, 0), Math.max(c.z - z, z - c.z - c.size, 0)), far = lite ? 1200 : 2200; c.dist = d;
      if (c.near && c.near !== 1 && d > 470) { this.drop(c, 'near'); this.showCell(c); } if (c.far && c.far !== 1 && d > far + 500) this.drop(c, 'far'); if (c.major && c.major !== 1 && d > 3200) this.drop(c, 'major'); if (c.minor && c.minor !== 1 && d > 1300) this.drop(c, 'minor'); if (c.wood && c.wood !== 1 && d > 1900) gone(c, 'wood');
      if (c.list.length) { if (d < far) ask(c, 'far', d, 1); if (d < 270) ask(c, 'near', d, 1.2); } if (c.roads.length) { if (d < 2600) ask(c, 'major', d, 0.7); if (d < 900) ask(c, 'minor', d, 1.1); } if (c.trees.length && d < 1500) ask(c, 'wood', d, 1.3); }
    if (!best) return; const [c, k] = best; c[k] = 1; const m = k === 'place' ? yield* this.placeOf(c) : k === 'wood' ? yield* this.treesOf(c) : k === 'far' ? yield* this.farHouses(c) : k === 'near' ? yield* this.nearHouses(c, lite) : yield* this.roads.mesh(c, k === 'major'); if (this.dead) return; c[k] = m; m.name = 'town ' + k; this.group.add(m); if (k === 'place' || k === 'wood') m.traverse((o) => { if (o.isGroup) this.world.nearParts(o, 'T' + m.id); }); /* the yard is a group of its own inside the place */ if (c.key) this.showCell(c); return true;
  }
  update(dt, cam, budget, focusS) {
    this.focusS = focusS; const t = performance.now(); do { if (!this.job) this.job = this.work(cam.x, cam.z); const r = this.job.next(); if (r.done) { this.job = null; if (!r.value) break; } } while (performance.now() - t < budget);
    for (const c of this.cells.values()) if (c.near && c.near !== 1) for (const o of c.near.children) if (o.userData.nearOnly) { const a = o.userData.nearAt; o.visible = (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 < o.userData.nearOnly ** 2; }
  }
  preload(at, s) { this.focusS = s; if (this.job) { while (!this.job.next().done); this.job = null; } const t = performance.now(); for (let n = 0; n < 900; n++) { const it = this.work(at.x, at.z); let r = it.next(); while (!r.done) r = it.next(); if (!r.value || performance.now() - t > 9000) break; } }
  shown() { return this.towns.some((f) => f.place && f.place !== 1); }
  dispose() { this.dead = true; for (const f of this.towns) { if (f.place) this.drop(f, 'place'); f.owner = null; } for (const c of this.cells.values()) for (const k of ['near', 'far', 'major', 'minor', 'wood']) if (c[k]) this.drop(c, k); this.cells.clear(); }
}
for (const k of ['look', 'levels', 'farHouses', 'nearHouses', 'entrance', 'lanesNear', 'showCell', 'drop']) TownLand.prototype[k] = RealLand.prototype[k];
