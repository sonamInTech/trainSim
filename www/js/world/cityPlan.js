// How far every town reaches along the line, and what that changes on the route: level crossings inside a city become
// flyovers, roads and villages of the open country stay outside, stations of one metropolis grow together.
// Worked out once per layout; the ground, the vegetation, the town builders and the road traffic all read st.zone:
//   { s0, s1        ends of the built-up area along the line
//     c0, c1        the old town round the station (city.js), the rest are suburbs (suburb.js)
//     maxD, k       depth of the old town, size of the place
//     slope         a hill town on its narrow shelf: no suburbs
//     cross         [s, flyover] cross streets of the suburbs   parts  pieces built one by one ahead of the train
//     flyovers      [s] road bridges over the line              elevated [a, b] raised road beside the line, or null }
import { leftReach } from './stationTracks.js';
import { rng } from '../lib/util.js';
import { hillBench } from './terrain.js';
import { townExtent } from './cityStyles.js';
import { SPAN } from './track.js';
import { hasTown, townFlyovers, townRow, TownFrame, Film, BUILT, TREES } from './townMap.js';

const EDGE_D = 640; // the map of a station reaches this far to both sides

// stations of one built-up area
const METRO = {}; ['NDLS NZM ANVT DLI ANDI NUR SZM GZB FDB', 'CSMT MMCT DR DDR LTT BA BDTS ADH BVI TNA KYN BSR PNVL', 'HWH SDAH KOAA DKAE BDC', 'MAS MS TBM PER', 'SBC SMVB BNC KJM CRLM', 'SC HYB', 'PNBE RJPB DNR PPTA PNC PWS', 'LKO LJN', 'CNB GOY', 'BPL RKMP', 'PRYJ PCOI', 'ADI GNC', 'NJP SGUJ', 'BBS CTC', 'CDG SASN', 'ST UDN', 'GHY KYQ'].forEach((l, i) => { for (const c of l.split(' ')) METRO[c] = i + 1; });
const BIG = new Set('NDLS NZM ANVT DLI CSMT MMCT DR DDR LTT BA BDTS ADH BVI TNA HWH SDAH KOAA MAS MS SBC SMVB SC HYB ADI PUNE ST'.split(' '));
const code = (st) => String(st.code || st.id || '').toUpperCase();
const mast = (s) => (Math.round(s / SPAN - 0.5) + 0.5) * SPAN; // halfway between two overhead-wire masts

// half the length of line that a bridge and its water take
export const spread = (b) => (b.own ? Math.max(b.len / 2, b.own.far) : b.len / 2);
// how far the map of station i may reach towards its neighbour (dir = -1 before it, 1 behind it)
export const mapReach = (stations, i, dir, length) => { const st = stations[i], n = stations[i + dir], id = code(st), gap = n ? Math.abs(n.s - st.s) : 1e9, one = n && METRO[id] && METRO[id] === METRO[code(n)]; return Math.min(townRow(st)[7], one ? gap * 0.49 : gap * 0.36, dir < 0 ? st.s - 24 : length - 24 - st.s); };
export function planCities(route, stations, length) {
  if (route.real) { for (const st of stations) st.zone = { st, s0: st.s0 - 30, s1: st.s1 + 30, c0: st.s0 - 30, c1: st.s1 + 30, maxD: (st.rightMax || 9.5) + 2, k: 0.3, slope: true, cross: [], flyovers: [], elevated: null }; return stations.map((st) => st.zone); } // the houses stand where the map has them (real.js)
  const O = (route._open ||= { crossings: route.crossings, roads: route.roads, villages: route.villages, landmarks: route.landmarks });
  const tk = { mobile: 0.55, low: 0.75 }[globalThis.window && window.__gfx && window.__gfx.preset] || 1;
  // how far a bridge, river or tunnel lets the town go on this side
  const stopAt = (st, dir) => { let m = 1e9; for (const b of route.bridges || []) { const g = dir * (b.s - st.s); if (g > 0 && !b.town) m = Math.min(m, g - b.len / 2 - (b.type === 'canal' ? 45 : 95)); } for (const t of route.tunnels || []) { const g = dir * ((dir > 0 ? t.s0 : t.s1) - st.s); if (g > 0) m = Math.min(m, g - 150); } return m; };
  // a station whose surroundings are known from the map: its streets and houses come from there, see townLand.js
  const mapZone = (st, i) => {
    const side = (dir) => Math.max(140, Math.min(mapReach(stations, i, dir, length), stopAt(st, dir) + 40)), a = side(-1), b = side(1);
    const z = st.zone = { st, s0: st.s - a, s1: st.s + b, c0: st.s - a, c1: st.s + b, maxD: EDGE_D, k: townExtent(st).k, slope: false, cross: [], flyovers: [], elevated: null };
    const lo = st.s0 - 70 - (st.ladder || 90) - (st.yardLead || 0), hi = st.s1 + 100 + (st.ladder || 90);
    for (const [s] of townFlyovers(st).sort((p, q) => p[1] - q[1])) { const f = mast(s); if ((f < lo || f > hi) && !(st.dead && (f - st.s) * st.dead > 0) && f > z.s0 + 360 && f < z.s1 - 360 && !z.flyovers.some((q) => Math.abs(q - f) < 130) && !(route.bridges || []).some((b) => b.own && Math.abs(b.s - f) < b.len / 2 + 60) && !(route.tunnels || []).some((t) => f > t.s0 - 90 && f < t.s1 + 90)) z.flyovers.push(f); }
    z.flyovers.sort((p, q) => p - q);
  };
  route._maps = [];
  stations.forEach((st, i) => {
    if (hasTown(st)) { mapZone(st, i); return; }
    const e = townExtent(st), shelf = hillBench(route, st);
    if (shelf && !shelf.city) { st.zone = { st, s0: shelf.s - shelf.half, s1: shelf.s + shelf.half, c0: shelf.s - shelf.half, c1: shelf.s + shelf.half, maxD: shelf.width, k: e.k, slope: true, cross: [], flyovers: [], elevated: null }; return; }
    const id = code(st), reach = BIG.has(id) ? 3000 : METRO[id] && e.k > 0.5 ? 2300 : e.k >= 0.9 ? 1900 : e.k > 0.5 ? 1250 : e.k > 0.4 ? 900 : 640;
    const side = (dir) => { const n = stations[i + dir], gap = n ? Math.abs(n.s - st.s) : 1e9, one = n && METRO[id] && METRO[id] === METRO[code(n)]; return Math.max(90, Math.min(one ? gap / 2 : Math.min(reach, gap * (e.k > 0.5 ? 0.4 : e.k > 0.4 ? 0.28 : 0.21)), stopAt(st, dir), dir < 0 ? st.s - 24 : length - 24 - st.s)); };
    const a = side(-1), b = side(1), z = { st, s0: st.s - a, s1: st.s + b, maxD: Math.max(e.maxD * tk, Math.max(st.rightMax || 9.5, leftReach(st)) + 94), k: e.k, slope: false, cross: [], flyovers: [], elevated: null };
    z.c0 = st.s - Math.min(a, e.halfS * tk); z.c1 = st.s + Math.min(b, e.halfS * tk); st.zone = z;
    // flyovers: outside the old town, clear of the station throat; about one a kilometre in the suburbs
    const r = rng(i * 377 + id.length * 31 + 5); if (e.k > 0.45) for (const [from, to, dir] of [[Math.max(z.c1, st.s1 + 190), z.s1, 1], [Math.min(z.c0, st.s0 - 60 - (st.ladder || 90) - (st.yardLead || 0)), z.s0, -1]]) for (let u = 75 + r() * 60; u < Math.abs(to - from) - 90 && z.flyovers.length < 8; u += 900 + r() * 500) z.flyovers.push(mast(from + dir * u));
    z.flyovers.sort((p, q) => p - q);
    // raised road along the line in the big cities, on the longest free stretch between two flyovers past the station
    if (e.k >= 0.9) { const cuts = [z.c1 + 20, ...z.flyovers.filter((f) => f > z.c1), z.s1]; let best = null; for (let k = 0; k < cuts.length - 1; k++) { const p = cuts[k] + 95, q = Math.min(cuts[k + 1] - 95, p + 880); if (q - p > 430 && (!best || q - p > best[1] - best[0] + 60)) best = [p, q]; } z.elevated = best; }
    // cross streets and building pieces of the suburbs
    for (const [from, to] of [[z.c1, z.s1], [z.c0, z.s0]]) { const dir = Math.sign(to - from) || 1, list = [[from, 0]]; let s = from; while (Math.abs(to - s) > 45) { let n = s + dir * (78 + r() * 52); const f = z.flyovers.find((q) => dir * (q - s) > 40 && dir * (q - n) < 48); if (f !== undefined) n = f; if (dir * (to - n) < 45) n = to; list.push([n, f !== undefined ? 1 : 0]); s = n; } z.cross.push(list.sort((p, q) => p[0] - q[0])); }
  });
  route._film = route._frames ? new Film(route, stations) : null; if (route._film && !route._film.parts.length) route._film = null;
  for (const st of stations) if (hasTown(st)) route._maps.push((st.zone.map = new TownFrame(st, st.zone, route)));
  // whatever stood in the open country keeps out of the cities
  const zones = stations.map((st) => st.zone), at = (s, m = 0) => zones.find((z) => s > z.s0 - m && s < z.s1 + m);
  route.crossings = (O.crossings || []).filter((c) => !at(c, 60) && !(route.bridges || []).some((b) => b.own && Math.abs(b.s - c) < spread(b) + 110)).map((c) => { const m = c - Math.round(c / 45) * 45; return Math.abs(m) < 5.5 ? c + Math.sign(m || 1) * (6 - Math.abs(m)) : c; }); // no mast of the overhead line (every 45 m) on the road
  // a road beside the line turns off before the slopes round a town and before the hill over a tunnel: both are laid over its own bed, and it would hang in the air or be buried
  const far = stations.some((st) => hillBench(route, st)) ? 520 : 110, shut = [...zones.map((z) => [z.s0 - far, z.s1 + far]), ...(route.tunnels || []).map((t) => [t.s0 - 150, t.s1 + 150])].sort((x, y) => x[0] - y[0]);
  route.roads = (O.roads || []).flatMap(([a, b, d]) => { let p = a, best = [0, 0]; for (const [u, v] of [...shut, [b, b]]) { if (v <= p && u < b) continue; const q = Math.min(u, b); if (q - p > best[1] - best[0]) best = [p, q]; p = Math.max(p, v); if (p >= b) break; }
    for (const q of route.bridges || []) { const w = Math.max(q.len * 0.6, spread(q)) + (far > 200 ? 240 : 90); if (q.s + w > best[0] && q.s - w < best[0] + 360) best[0] = q.s + w; if (q.s - w < best[1] && q.s + w > best[1] - 360) best[1] = q.s - w; } /* it does not turn off through the valley of a river */
    return best[1] - best[0] > 800 ? [[Math.round(best[0]), Math.round(best[1]), d]] : []; });
  const open = (s, m) => { if (!at(s, m) && !(route.bridges || []).some((b) => b.own && Math.abs(b.s - s) < spread(b) + 130)) return s; for (let u = 60; u < 1500; u += 60) for (const g of [u, -u]) if (s + g > 250 && s + g < length - 250 && !at(s + g, m) && !(route.bridges || []).some((b) => Math.abs(b.s - s - g) < spread(b) + 130) && !(route.tunnels || []).some((t) => s + g > t.s0 - 130 && s + g < t.s1 + 130) && !route.crossings.some((c) => Math.abs(c - s - g) < 110)) return s + g; return null; };
  route.villages = (O.villages || []).map(([s, d, ...x]) => [open(s, 95), d, ...x]).filter(([s]) => s !== null).filter(([s, d], i, L) => !L.some(([u, w], j) => j < i && Math.abs(u - s) < 170 && Math.sign(w) === Math.sign(d)));
  if (route._film) { // villages where the satellite saw houses beside the real line
    const F = route._film, V = [], clear = (s, d) => !at(s, 110) && s > 300 && s < length - 300 && !(route.bridges || []).some((b) => Math.abs(b.s - s) < spread(b) + 130) && !(route.tunnels || []).some((t) => s > t.s0 - 130 && s < t.s1 + 130) && !route.crossings.some((c) => Math.abs(c - s) < 120) && !route.roads.some(([a, b, rd]) => s > a - 70 && s < b + 70 && Math.abs(d - rd) < 66) && !V.some(([u, w]) => Math.abs(u - s) < (Math.sign(w) === Math.sign(d) ? 330 : 180));
    for (const p of F.parts) for (let s = p.s0 + 150; s < p.s1 - 150; s += 60) for (const d of [-105, 112, -190, 200]) if (F.share(BUILT, s, d, 26) > 0.5 && clear(s, d)) V.push([Math.round(s), d]);
    route.villages = [...V, ...route.villages.filter(([s, d]) => !F.at(s) || (F.share(TREES, s, d, 40) < 0.5 && clear(s, d)))].sort((a, b) => a[0] - b[0]);
  }
  route.landmarks = (O.landmarks || []).map((l) => (l.type === 'pylons' || l.type === 'waterfall' ? l : { ...l, s: open(l.s, l.type === 'fort' ? 230 : 90) })).filter((l) => l.s !== null);
  return zones;
}
// depth of the built-up area at s: full in the old town, thinning out towards the end of the suburbs
export function cityDepth(z, s) {
  if (s < z.s0 || s > z.s1) return 0; if (z.slope || (s >= z.c0 && s <= z.c1)) return z.maxD;
  const t = s > z.c1 ? (s - z.c1) / Math.max(1, z.s1 - z.c1) : (z.c0 - s) / Math.max(1, z.c0 - z.s0); return Math.min(z.maxD, (z.k > 0.4 ? 330 : 150) * (1 - 0.45 * t));
}
