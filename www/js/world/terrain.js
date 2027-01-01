import { groundWalls } from './cull.js';
import { crossBend, roadDAt, EXIT } from './roadShape.js';
import { townExtent } from './cityStyles.js';
import { section, cutSlope, CREST } from './tunnel.js';
import { forestAt, SNOW } from './forest.js';
import { crossing, riverSection, waterwayHeight, FALL, planWays, wayOf, wayReach, bedLevel, bankRise } from './waterways.js';
import {localClimate} from './env/RegionalClimate.js';
import { townMapAt, townNear, lean, CROP } from './townMap.js';
// Procedural terrain in a track-aligned frame (s along the line, d across it).
// Natural relief is region noise around the line's own level; near the line it blends into
// the formation (cuttings and embankments), flattened around stations and opened under bridges.
import { THREE, fbm, noise2, smooth, lerp, clamp } from '../lib/util.js';
import { biomeWeightsAt, dominantRegionAt } from './route.js';
import { leftReach } from './stationTracks.js';
import { fieldAt } from './nature.js';
import { under } from './bridgeLayout.js';
// ground under each crop, so a field keeps its colour where the plants themselves are too far away to draw
const FIELD_COL = [[0.42, 0.56, 0.24], [0.46, 0.62, 0.28], [0.74, 0.6, 0.32], [0.8, 0.7, 0.2], [0.36, 0.52, 0.22], [0.47, 0.37, 0.27], [0.4, 0.54, 0.27]];
const HALF_PI = Math.PI / 2;

export const REGION_CFG = {
  punjab: { fog: 0xd9dcd6, far: '#8c9a62', sky: ['#7fa6cc', '#dfe6ea'], hills: 0 },
  rajasthan: { fog: 0xe6d8c0, far: '#c9ab7c', sky: ['#7aa2cf', '#efe4cf'], hills: 1 },
  foothill: { fog: 0xd0dad2, far: '#4e7445', sky: ['#769fc8', '#d7e2de'], hills: 1 },
  ghats: { fog: 0xc9d4d0, far: '#3f6a34', sky: ['#7c95ad', '#d4dcdc'], hills: 2 },
  konkan: { fog: 0xc8d8d6, far: '#3b6b38', sky: ['#75a3cc', '#d4e2e6'], hills: 2 },
  kerala: { fog: 0xcde0d9, far: '#2e6f36', sky: ['#74a4cb', '#d8e9e4'], hills: 1 },
  coastal_tn: { fog: 0xd8dfd9, far: '#537b3b', sky: ['#79a8d4', '#e0ebe8'], hills: 1 },
  coastal_ap: { fog: 0xd2dedb, far: '#45763a', sky: ['#77a5cf', '#dce8e6'], hills: 1 },
  deccan: { fog: 0xded3c4, far: '#8a6845', sky: ['#7ca4cc', '#ebe3d5'], hills: 2 },
  bengal: { fog: 0xd2ded5, far: '#3c7238', sky: ['#79a2c8', '#dce8e0'], hills: 0 },
  coalbelt: { fog: 0xc7c6c2, far: '#57544c', sky: ['#8896a3', '#d4d5d2'], hills: 1 },
  assam: { fog: 0xcbdad6, far: '#2e6e2e', sky: ['#7ca2c0', '#d8e6e2'], hills: 2 },
  himalaya: { fog: 0xd4e0ea, far: '#4b6852', sky: ['#6f9fd4', '#dde8f2'], hills: 3 },
  gangetic: { fog: 0xdad7c9, far: '#86965e', sky: ['#7da5c9', '#e2e4da'], hills: 0 },
  grand: { fog: 0xd9dcd6, far: '#8c9a62', sky: ['#7fa6cc', '#dfe6ea'], hills: 2 },
};

const COASTAL_REGS = ['konkan', 'kerala', 'coastal_tn', 'coastal_ap'];
export const SEA_DEPTH = -4.8; // ocean surface relative to local track elevation p.y

// Deterministic window [0..1] controlling where coastal tracks open toward ocean beaches vs inland headlands
export function coastalSeaFactor(s, reg) {
  if (!COASTAL_REGS.includes(reg)) return 0;
  const wave = 0.5 + 0.5 * Math.sin(s * 0.0014 + (reg === 'kerala' ? 1.1 : reg === 'coastal_tn' ? 0.6 : reg === 'coastal_ap' ? 0.8 : 0.9));
  return smooth(0.18, 0.58, wave);
}

// Authoritative shoreline query shared across terrain, vegetation, cities and the animated ocean shader.
export function coastalInfoAt(route, region, s, stations = null) {
  if (route && route.real) return null; // real lines have the water where the map has it
  let maxReg = null, cw = 0;
  if (route && route.biomes && route.biomes.length) {
    const bw = biomeWeightsAt(route, s);
    let totalCoast = 0;
    for (const cr of COASTAL_REGS) {
      const w = bw[cr] || 0;
      totalCoast += w;
      if (w > cw) { cw = w; maxReg = cr; }
    }
    cw = totalCoast;
  } else if (COASTAL_REGS.includes(region)) {
    maxReg = region;
    cw = 1;
  }
  if (!maxReg || cw < 0.2) return null;

  const side = (maxReg === 'konkan' || maxReg === 'kerala') ? -1 : 1;
  const promontory=route?.id==='konkan'?Math.max(1-smooth(270,1100,Math.abs(s-3430)),1-smooth(310,1260,Math.abs(s-9570))):0;
  const open = Math.max(promontory,coastalSeaFactor(s, maxReg)) * smooth(0.2, 0.72, cw);
  const coves = 24 * Math.sin(s * 0.0043 + 0.7) + 14 * Math.cos(s * 0.0107);
  let bayD = lerp(690, 127, open) + coves - promontory*39;

  for (const b of route?.bridges || []) if (/viaduct/.test(b.type) || b.own && b.type !== 'canal') { const e = Math.abs(s - b.s) - b.len / 2; if (e < 480) bayD = Math.max(bayD, 690 * (1 - smooth(60, 480, e))); } // a deep valley and the sea cannot lie side by side, and the map of a real river (Penna at Nellore) has none
  const sts = stations || (route && route.stations) || [];
  for (const st of sts) {
    const stS = st.s ?? st.stop;
    if (stS == null) continue;
    const big = st.size === 'major' ? 1 : st.size === 'medium' ? 0.6 : 0.25;
    const z = st.zone, ds = z ? Math.max(0, z.s0 - s, s - z.s1) : Math.max(0, Math.abs(s - stS) - 240 - 480 * big); // the sea keeps clear of the whole city
    if (ds < 260) {
      const stPush = (st.size === 'major' ? 350 : st.size === 'medium' ? 255 : 195) * (1 - smooth(0, 260, ds));
      bayD = Math.max(bayD, z && z.map ? 690 * (1 - smooth(60, 260, ds)) : stPush); // a mapped station has its own water
    }
  }
  return { region: maxReg, weight: cw, side, shoreD: side * bayD, open };
}

// Metres from the shore, over water positive, measured square to it: where the shore runs away from the line, beach and bank would else shrink
// to a step. The shore of a route is worked out once, every 10 m.
const SHORES = new WeakMap(), DRY = 1e9;
export function coastalShoreDist(route, region, s, d, stations = null) {
  if (route && route.real) return -1e9; const key = stations || route && route.stations; if (!key) { const c = coastalInfoAt(route, region, s, stations); return c ? (d - c.shoreD) * c.side : -1e9; }
  let T = SHORES.get(key); if (!T) SHORES.set(key, (T = new Map()));
  const at = (i) => { let v = T.get(i); if (v === undefined) { const c = coastalInfoAt(route, region, i * 10, stations); T.set(i, (v = c ? c.shoreD : DRY)); } return v; };
  const i0 = Math.floor(s / 10), a = at(i0), b = at(i0 + 1); if (a === DRY || b === DRY) return -1e9;
  const side = Math.sign(a), o = (d - lerp(a, b, s / 10 - i0)) * side; if (o > 700 || o < -700) return o; let m = Math.abs(o);
  for (let k = 0; k * 10 < m; k++) for (const i of k ? [i0 + k, i0 - k] : [i0]) { const p = at(i), q = at(i + 1); if (p === DRY || q === DRY) continue; const v = q - p, x = s - i * 10, y = d - p, t = clamp((x * 10 + y * v) / (100 + v * v), 0, 1); m = Math.min(m, Math.hypot(x - t * 10, y - t * v)); }
  return o < 0 ? -m : m;
}
// A station in the hills sits on a short bench cut across the slope.
// Both the town layout and the terrain generator use these same limits.
// Towns that really lie on a slope or a narrow coast shelf. Every other place in those regions stands on a plain, so the
// ground under the whole city is level (Mumbai, Surat, Pune, Bhopal, Guwahati ...).
const ON_SLOPE = new Set('KLK KOTI RN VID KKW SWV CHI KUDL LNL TGN KJT IGP PTKC JAT JSME MDP LMG MXN DMV KRMI UD KUDA BYNR BTJL MRDW KT KAWR'.split(' '));
export function hillBench(route, st) {
  const region = st.region || dominantRegionAt(route,st.s);
  if (!['himalaya','ghats','konkan','foothill','assam'].includes(region)) return null;
  const e = region !== 'himalaya' && !ON_SLOPE.has(String(st.code || st.id)) ? townExtent(st) : null;
  const reach = e ? e.halfS : st.size === 'major' ? 410 : st.size === 'medium' ? 304 : 205;
  let half = Math.min(reach, st.s - 28);
  for (const br of route.bridges) half = Math.min(half, Math.abs(st.s-br.s)-br.len/2-65);
  for (const t of route.tunnels || []) half = Math.min(half,Math.max(t.s0-st.s,st.s-t.s1)-110);
  if (e) return { s: st.s, half: Math.max(90, half), width: Math.max(e.maxD, Math.max(st.rightMax || 0, leftReach(st)) + 94), city: true };
  return {s:st.s,half:Math.max(90,half),width:Math.max(118,Math.max(st.rightMax||0,leftReach(st))+94)};
}
// height of the bed of a road that leaves the line, at the distance d: level beside the track, then with the land, but never steeper than a road climbs or falls.
// Where the land is gentler nothing is cut or filled
const bed = (y, nat, d) => { const r = 0.068 * Math.max(0, d - 90); return y + clamp(nat - y, -r, r); };
export class Ground {
  constructor(route, path, layout, net = null) {
    this.route = route; this.path = path; this.layout = layout; this.region = route.region; this.net = net;
    this.flat = layout.stations.map((st) => [st.s0 - 120, st.s1 + 120, Math.max(55, leftReach(st) + 12)]);
    this.rivers = []; this.falls = []; this.canals = []; planWays(route, path, layout.stations);
    this.bridges = route.bridges || [];
    this.hilly = layout.stations.some((st) => hillBench(route, st)); // level ground under every city, a narrow shelf under the hill towns
    this.benches = layout.stations.map((st) => { const z = st.zone; if (z) return { s0: z.s0, s1: z.s1, width: z.maxD, city: !z.slope, map: !!z.map }; const b = hillBench(route, st); return b && { s0: b.s - b.half, s1: b.s + b.half, width: b.width }; }).filter(Boolean);
    this.roads = route.roads || [];
    this.crossings = route.crossings || [];
    this.tunnels = route.tunnels || []; this.bore = section(!!route.double);
    // where a road beside the line meets a river or canal it rises onto a flat bridge deck: the deck sits at the road's
    // level on the banks (beyond the carved valley) and short ramps lead up to it
    this.decks = [];
    for (const r of this.roads) for (const br of this.bridges) {
      if (br.s < r[0] + 10 || br.s > r[1] - 10) continue;
      const wet = crossing(br,r[2]), own = br.type === 'canal' && wayOf(br), c = own ? wet.center : br.s; // over a small water the bridge stands where the water is
      const half = own ? wet.width + 9 : (br.gorge ? br.len * 0.42 : wet.width) + Math.abs(wet.center-br.s) + 7, reach = own ? half + 46 : (br.len * 0.5 + 25) * 1.35;
      const y = Math.max(this.height(c - reach, r[2]), this.height(c + reach, r[2])) + 0.35;
      this.decks.push({ s0: c - half, s1: c + half, a: c - reach, b: c + reach, d: r[2], y, br });
    }
  }
  // road surface height: the ground, or the bridge deck and its ramps where the road crosses water
  roadY(s, d) {
    const h = this.height(s, d);
    for (const k of this.decks) {
      if (s <= k.a || s >= k.b || Math.abs(d - k.d) > 7) continue;
      const t = s < k.s0 ? (s - k.a) / (k.s0 - k.a) : s > k.s1 ? (k.b - s) / (k.b - k.s1) : 1, e = t * t * (3 - 2 * t);
      return Math.max(h, lerp(h, k.y, e));
    }
    return h;
  }
  deckAt(s, d) { for (const k of this.decks) if (s > k.a && s < k.b && Math.abs(d - k.d) <= 7) return k; return null; }
  naturalReg(reg, x, z, d, s) {
    const ad = Math.abs(d);
    if (reg === 'punjab' || reg === 'gangetic' || reg === 'bengal') {
      const undul = reg === 'bengal' ? -smooth(40, 220, ad) * Math.max(0, noise2(x / 180, z / 180) - 0.35) * 2.2 : 0;
      return 0.5 * fbm(x / 300, z / 300, 3) + 0.15 * noise2(x / 40, z / 40) + undul;
    }
    if (reg === 'rajasthan') {
      const dune = Math.abs(fbm(x / 160, z / 220, 3)) * 7 + fbm(x / 600, z / 600, 2) * 4;
      const ridge = smooth(350, 900, ad) * (40 + 30 * fbm(x / 500, z / 500, 3));
      return dune * smooth(18, 80, ad) + ridge;
    }
    if (reg === 'foothill') {
      const hills = 7.5 * fbm(x / 380, z / 380, 4) * smooth(22, 115, ad);
      const low = smooth(150, 620, ad) * (24 + 22 * fbm(x / 620, z / 620, 3));
      return hills + low;
    }
    if (reg === 'konkan') {
      const hills = 11 * fbm(x / 360, z / 360, 4) * smooth(18, 100, ad);
      const inland = d > 0 ? smooth(120, 560, d) * (55 + 45 * fbm(x / 600, z / 600, 3)) : 0;
      return hills + inland;
    }
    if (reg === 'kerala') {
      const gentle = 3.2 * fbm(x / 340, z / 340, 3) * smooth(24, 130, ad);
      const lagoon = -smooth(48, 280, ad) * Math.max(0, noise2(x / 160 + 2.3, z / 160 - 1.7) - 0.15) * 4.5;
      return gentle + lagoon;
    }
    if (reg === 'coastal_tn' || reg === 'coastal_ap') {
      const hillBase = reg === 'coastal_ap' ? 9.5 : 3.5;
      const inland = d < 0 ? smooth(160, 580, -d) * (hillBase + hillBase * fbm(x / 460, z / 460, 3)) : 0;
      return 1.2 * fbm(x / 300, z / 300, 3) * smooth(20, 90, ad) + inland;
    }
    if (reg === 'deccan') {
      const und = 5.5 * fbm(x / 380, z / 380, 3) * smooth(22, 110, ad);
      const torRaw = Math.max(0, 1 - Math.abs(noise2(x / 230 + 4.1, z / 230 - 2.3)) * 1.9);
      const tors = smooth(115, 440, ad) * Math.pow(torRaw, 1.4) * 34;
      return und + tors;
    }
    if (reg === 'coalbelt') {
      const roll = 6.0 * fbm(x / 320, z / 320, 3) * smooth(24, 115, ad);
      const spoil = smooth(105, 380, ad) * Math.max(0, noise2(x / 150 + 5.7, z / 150 + 1.1)) * 22;
      const bench = Math.round((roll + spoil) / 3.5) * 3.5;
      return lerp(roll, bench, smooth(120, 320, ad) * 0.55);
    }
    if (reg === 'assam') {
      const teaHills = 10.5 * fbm(x / 320, z / 320, 4) * smooth(20, 110, ad);
      const distant = smooth(190, 620, ad) * (32 + 26 * fbm(x / 580, z / 580, 3));
      const terrace = Math.floor((teaHills + distant) / 2.2) * 2.2;
      return lerp(teaHills + distant, terrace, 0.35 * smooth(24, 160, ad));
    }
    if (reg === 'himalaya') {
      // Dramatic asymmetric Himalayan valleys and towering ridged granite/snow peaks
      const valley = (d < 0 ? -1 : 1) * smooth(14, 150, ad) * (22 + 16 * fbm(x / 280, z / 280, 3));
      const r1 = 1 - Math.abs(noise2(x / 360 + 2.1, z / 360 - 1.4));
      const r2 = 1 - Math.abs(noise2(x / 170 + 7.3, z / 170 + 3.2));
      const ridge = Math.pow(clamp(r1 * 0.68 + r2 * 0.32, 0, 1.2), 1.55);
      const peak = smooth(65, 520, ad) * (75 + 175 * ridge + 40 * fbm(x / 520 + 5, z / 520, 3));
      return valley + peak;
    }
    const hills = 14 * fbm(x / 420, z / 420, 4) * smooth(20, 120, ad);
    const mount = smooth(140, 620, ad) * (70 + 60 * fbm(x / 700 + 3, z / 700, 4));
    return hills + mount;
  }
  natural(x, z, d, s) {
    const F = this.route && this.route._film, real = F ? F.relief(s, d) : null; if (real === null) return lean(this.invented(x, z, d, s), s, d);
    // the true lie of the land, with small unevenness; where a coast is drawn the shore keeps its own shape
    const sea = coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations), w = smooth(-60, -170, sea), h = real * smooth(8, 26, Math.abs(d)) + (0.5 + Math.min(4, Math.abs(real) * 0.07)) * fbm(x / 90, z / 90, 3) * smooth(18, 60, Math.abs(d)); return w >= 1 ? h : lerp(lean(this.invented(x, z, d, s), s, d), h, w);
  }
  invented(x, z, d, s) {
    if (!this.route || !this.route.biomes || !this.route.biomes.length) return this.naturalReg(this.region, x, z, d, s);
    const w = biomeWeightsAt(this.route, s);
    let h = 0;
    for (const k in w) h += w[k] * this.naturalReg(k, x, z, d, s);
    return h;
  }
  // a road beside the line, which swings away from it at both ends: [metres to its middle, how far from the track it is there]
  roadAt(r, s, d) {
    const E = Math.min(EXIT, (r[1] - r[0]) / 2), L = r.swing ||= [0, 1].map((k) => { const o = []; for (const i of [-1, 5, 10, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24]) { const u = k ? r[1] - i * E / 24 : r[0] + i * E / 24; o.push(u, roadDAt(r[0], r[1], r[2], u)); } return o; });
    let b = s > r[0] + E && s < r[1] - E ? Math.abs(d - r[2]) : 1e9, rd = r[2]; for (const P of [s < r[0] + E + 200 && L[0], s > r[1] - E - 200 && L[1]]) if (P) for (let i = 0; i + 3 < P.length; i += 2) { const u = P[i + 2] - P[i], v = P[i + 3] - P[i + 1], t = clamp(((s - P[i]) * u + (d - P[i + 1]) * v) / (u * u + v * v), 0, 1), e = Math.hypot(s - P[i] - u * t, d - P[i + 1] - v * t); if (e < b) { b = e; rd = P[i + 1] + v * t; } } return [b, rd];
  }
  // the way a river takes down its valley on both sides of the bridge: never up again, first gently and nowhere steeper than one in four and a half, or the water ends in a brow
  fall(br) {
    const y = this.path.at(br.s, {}).y - br.depth, F = new Float32Array(1 + 2 * FALL).fill(y); if (wayOf(br)?.sea) { br.fall = F; return; } this.bare = true; const high = br.gorge ? (this.height(crossing(br, 220).center, 220) > this.height(crossing(br, -220).center, -220) ? 1 : 0) : -1; /* the stream of a ravine comes down from the higher side */ for (const g of [0, 1]) for (let i = 4; i < FALL; i++) { const d = (g ? 1 : -1) * i * 20, a = F[g * FALL + i]; if (g === high) { F[g * FALL + i + 1] = a + clamp(this.height(crossing(br, d).center, d) - 7 - a, 0, Math.min(3, (i - 3) * 0.4)); continue; } F[g * FALL + i + 1] = Math.max(a - Math.min(4.5, (i - 4) * 0.35), Math.min(a, this.height(crossing(br, d).center, d) - 2)); } this.bare = false; br.fall = F;
  }
  // height of the ground at track frame (s, d)
  // level ground of a temple, fort or kiln (`pads`, made by planSights in sights.js); roads, rails and water have the last word
  levelled(nat, s, d) { for (const q of this.pads) { const e = Math.hypot(Math.max(0, Math.abs(s - q.s) - q.hw), Math.max(0, Math.abs(d - q.d) - q.hd)); if (e < 34) nat = lerp(nat, q.y, 1 - smooth(1, clamp(Math.abs(nat - q.y) * 3, 9, 34), e)); } return nat; }
  height(s, d) {
    const p = this.path.at(s, {}); const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d, gx = x + this.path.ox, gz = z + this.path.oz; // gx, gz: see centre in route.js
    const form = p.y - 0.64;
    let nat = p.y + this.natural(gx, gz, d, s) - 0.5;
    let pin = 1 - smooth(4.5, 24, Math.abs(d));
    // formation under the other network tracks (second main, loops, sidings, branch)
    if (this.net) { const nd = this.net.graph.nearest(s, d, true); if (nd < 24) pin = Math.max(pin, 1 - smooth(4.5, 24, nd)); const off = Math.max(this.net.lo - s, s - this.net.hi); if (off > 14) pin *= 1 - smooth(14, 46, off); /* behind the buffers of a terminus there is no bank */ }
    const bank = pin; /* the railway's own bank alone */ if (this.pads) nat = this.levelled(nat, s, d);
    for (const r of this.roads) if (s > r[0] - (this.hilly ? 420 : 150) && s < r[1] + (this.hilly ? 420 : 150)) {
      const [e, rd] = this.roadAt(r, s, d), hill = this.hilly, ry = bed(p.y - 0.3, nat, Math.abs(rd));
      const edge = (hill ? 12 : 6)+Math.max(0,Math.abs(rd)-110)*.14;
      const k = 1 - smooth(edge, edge+Math.max(hill ? 50 : 24, Math.abs(nat-ry)*2), e); // the higher the hill it passes, the wider the valley it lies in
      nat = lerp(nat, ry, k);
    }
    // level-crossing roads extend out toward the horizon along a gentle bend so they never chop abruptly into a hillside
    for (const c of this.crossings) if (Math.abs(d) < 621) {
      const sRoad = c + crossBend(d);
      if (Math.abs(s - sRoad) < 260) {
        const hy = bed(p.y - 0.3, nat, Math.abs(d)), e0 = 10 + Math.max(0, Math.abs(d) - 110) * 0.14;
        const k = 1 - smooth(e0, e0 + clamp(Math.abs(nat - hy) * 2, 42, 250), Math.abs(s - sRoad));
        nat = lerp(nat, hy, k);
      }
    }
    const town = this.route._maps && townNear(this.route, s, this.hilly ? 520 : 108); // in the hills the level ground of a town runs out in a long slope, not in a wall
    if (town) { // the surroundings of a station after the map; between two towns both have their share, so nothing steps where one hands over to the other
      const far = this.hilly ? 520 : 108; let a = 0, sum = 0, rest = 1; for (const f of this.route._maps) { const ds = Math.max(f.zone.s0 - s, s - f.zone.s1); if (ds >= far) continue; const w = 1 - smooth(8, far, ds); if (w > 0.999) { a = 1; sum = f.relief(s, d); rest = 0; break; } const o = w / (1 - w); a += o; sum += o * f.relief(s, d); rest *= 1 - w; }
      if (a) { nat = lerp(form + sum / a, nat, rest); if (this.pads) nat = this.levelled(nat, s, d); }
    }
    for (const bench of this.benches) {
      if (bench.map) continue;
      const ds = Math.max(bench.s0 - s, s - bench.s1);
      if (ds>108 || Math.abs(d)>bench.width+85) continue;
      const blend = (1-smooth(12,108,ds)) * (1-smooth(bench.width,bench.width+85,Math.abs(d)));
      const terrace = form + (bench.city ? 1.2 * smooth(24, 240, Math.abs(d)) : 1.55*smooth(54,86,Math.abs(d))); // gentle enough for the ground mesh to follow, so streets never sink into it
      nat = lerp(nat,terrace,blend);
    }
    // the level ground of a station; the higher the land behind it, the longer its foot
    for (const [a, b, r] of this.flat) if (s > a && s < b) { const k = Math.min(smooth(a, a + 100, s), 1 - smooth(b - 100, b, s)), r0 = d < 0 ? r : 55; pin = Math.max(pin, k * (1 - smooth(r0, r0 + Math.max(65, Math.abs(nat - form) * 2), Math.abs(d)))); }
    // towards the end of the strip a hill comes down again, so it ends in a ridge with trees on it and not in a cut
    if (nat > p.y + 8 && Math.abs(d) > 360) nat = lerp(nat, p.y + 8 + (nat - p.y - 8) * 0.45, smooth(360, 640, Math.abs(d)));
    // tunnels: the hillside itself rises over the bore (clear of the crown) and runs on past each portal, where the
    // formation cuts a rock cutting through it up to the portal face
    let inTunnel = false;
    for (const t of this.tunnels) {
      const out = s < t.s0 ? t.s0 - s : s > t.s1 ? s - t.s1 : 0; if (out > 130) continue;
      const dc = d - this.bore.c, ad = Math.abs(dc), lat = ad < 70 ? 14 + 16 * Math.cos(ad / 70 * HALF_PI) : 14 * (1 - smooth(70, 170, ad));
      const rough = 1 + 0.16 * noise2(gx / 23, gz / 23) + 0.1 * noise2(gx / 9, gz / 9);
      const hill = Math.max(nat, p.y + lat * rough * (out > 0 ? 1 - smooth(0, 120, out) : 1) - (Math.max(0, ad - 62) * 0.62 + Math.max(0, out - 46) * 0.7) * (1 + 0.1 * noise2(gx / 90, gz / 90)) + (rough - 1) * 12 * smooth(62, 110, ad)); // and it comes down again on all sides, as steep as earth and trees hold
      // the hill dips to the crest of the portal and climbs again behind it
      const dip = (out > 0 ? 1 - smooth(40, 130, out) : 1 - smooth(4, 52, Math.min(s - t.s0, t.s1 - s))) * (1 - smooth(this.bore.R + 6, 58, ad));
      nat = lerp(hill, p.y + CREST * (1 - 0.75 * smooth(4, 90, out)) * (out > 0 ? 0.85 + 0.15 * rough : 1), dip);
      if (out > 0) { // rock cutting: floor as wide as the formation, sides near vertical at the portal, laid back further out
        const e = Math.max(this.bore.lo - d, d - this.bore.hi), cut = 1 - smooth(95, 130, out);
        nat = lerp(nat, Math.min(nat, form + Math.max(0, e) * cutSlope(out) * (1 + (rough - 1) * 1.6 * smooth(18, 40, out))), cut); pin = Math.max(pin * (1 - cut), e <= 0 ? cut : 0);
      } else { nat = Math.max(nat, ad < this.bore.R + 4 ? p.y + CREST - 0.6 : -1e9); pin = 0; inTunnel = true; }
    }
    if (!inTunnel) {
      for (const br of this.bridges) {
        if (Math.abs(s-br.s)>wayReach(br)+(this.hilly?330:108)) continue;
        const {center,width} = crossing(br,d);
        const bank = Math.abs(s-center)-width;
        if (this.bare) break; if (!br.fall && (br.type!=='canal' || br.own)) this.fall(br); const level = bedLevel(br,d,this.path);
        const slope = br.town ? 12 : Math.max(br.gorge ? br.len*.5-br.gorge-9 : 0, Math.min(55, Math.max(10,br.len*.17)) + 48*smooth(70,260,Math.abs(d)), this.hilly ? Math.min(260, Math.abs(nat-level)*1.8) * smooth(14,60,Math.abs(d)) : 0); // a deep valley is a wide one
        if (bank>8+slope) continue;
        const bed = level + bankRise(br,bank);
        const cut = 1-smooth(5,8+slope,bank);
        nat = lerp(nat,bed,cut);
        pin *= br.gorge ? smooth(br.len*.44,br.len*.5,Math.abs(s-br.s)) : 1-cut*(1-smooth(br.len*.4,br.len*.5,Math.abs(s-br.s)));
      }
    }
    let h = pin > 0 ? lerp(nat, form, clamp(pin, 0, 1)) : nat;
    if (!inTunnel && !this.bare) for (const br of this.bridges) if (Math.abs(s - br.s) < br.len / 2 + 14 && Math.abs(d) < 75) { const U = under(br, s, Math.max(0, Math.min(Math.abs(d), this.net ? this.net.nearTrack(s, d) : 1e9) - 4.6)); if (U) { let low = p.y - U[1]; if (!br.kind || !/viaduct/.test(br.type)) { const { center, width } = crossing(br, d); low = Math.max(low, Math.min(p.y - (br.deep ?? 2.6) - 0.45, bedLevel(br, d, this.path) + bankRise(br, Math.abs(s - center) - width))); } /* the same bank as outside the bridge: else the water filled the whole opening with straight edges, or square notches */ h = lerp(h, Math.min(h, low), U[0]); } } // no earth in the spans of a bridge
    if (town && s > town.zone.s0 && s < town.zone.s1) {
      if (this.yards && pin < 1 && Math.abs(d) > 5) h = lerp(this.yards.level(h, x, z), h, clamp(pin, 0, 1)); // the sidings lie level
      const st = town.st, dry = Math.max(bank, s > st.s0 - 20 && s < st.s1 + 20 ? 1 - smooth(5, 17, Math.max(st.plats[0].a - d, d - st.plats.at(-1).b)) : 0); /* a pond reaches to the bank of the railway, it is not cut off where the level ground of the station begins */
      if (town.wet && dry < 1) h = lerp(town.bed(h, form, s, d), h, Math.max(clamp(dry, 0, 1), 1 - smooth(4, 60, Math.min(s - town.zone.s0, town.zone.s1 - s)))); // the bank closes before the map ends
      if (town.laid && pin < 1 && Math.abs(d) < 420) { let v = h; for (const q of town.laid) { if (q.flats) v = q.layLots(v, x, z); v = q.lay(v, x, z); } h = lerp(v, h, clamp(pin, 0, 1)); } // yards and car parks are level
      if (town.ready && (town.hills || Math.abs(d) > 40)) { const own = h; h = town.roads.apply(h, x, z, town.hills ? wide(d) : 24, smooth(9, 16, Math.abs(d)), town.hills); if (town.laid && h !== own && Math.abs(d) < 420) { let w = 0; for (const q of town.laid) w = Math.max(w, q.hold(x, z, (a, b) => town.roads.hit(a, b))); if (w > 0) { h = lerp(h, own, w); if (town.roads.hit(x, z) < 3) { const y = town.roads.level(x, z); if (y !== null) h = Math.min(h, y - 0.16); } } } } // no street lies under the grass, and no bank of a road on a yard
    }
    // Smooth coastal beach profile: berm (-64..-34) -> sunlit golden sand (-34..0) -> sloping seabed (>0)
    if (!inTunnel) {
      const sdCoast = coastalShoreDist(this.route, this.region, s, d, this.layout && this.layout.stations);
      if (sdCoast > -420) { const y = p.y + SEA_DEPTH + 2.2, m = 1 + Math.max(0, -64 - sdCoast) * 0.7; h = lerp(clamp(h, y - m, y + m), h, clamp(pin, 0, 1)); } // the land comes down to the beach in a slope
      if (sdCoast > -64) {
        const seaY = p.y + SEA_DEPTH;
        const berm = seaY + 2.2;
        const edge = seaY + 0.05;
        const slope = sdCoast < -34
          ? lerp(berm, seaY + 1.45, smooth(-64, -34, sdCoast))
          : sdCoast < 0
            ? lerp(seaY + 1.45, edge, smooth(-34, 0, sdCoast))
            : seaY - smooth(0, 95, sdCoast) * 5.8 - Math.min(sdCoast * 0.04, 2.0);
        const wc = smooth(-64, -36, sdCoast) * (1 - clamp(pin, 0, 1));
        h = lerp(h, slope, wc);
      }
      // a stream or river keeps its bed open through the beach, down into the sea
      if (sdCoast > -420) for (const br of this.bridges) { const W = wayOf(br); if (!W || !W.sea || /viaduct/.test(br.type) || Math.abs(s - br.s) > wayReach(br) + 60) continue; const { center, width } = crossing(br, d), bank = Math.abs(s - center) - width; if (bank < 26) h = lerp(h, Math.min(h, bedLevel(br, d, this.path) + bankRise(br, bank)), (1 - smooth(5, 26, bank)) * (1 - smooth(12, 60, sdCoast)) * (1 - clamp(pin, 0, 1))); }
    }
    return inTunnel ? h : waterwayHeight(this,s,d,p.y,h);
  }
  // the field at a place; round a mapped station only where the satellite saw fields
  field(reg, s, d) { const t = this.route._maps && townMapAt(this.route, s) || this.route._film; if (t) { const c = t.cover(s, d); if (c && c !== CROP) return null; } return fieldAt(reg, s, d); }
  // the columns of the strip at s: closer together, for a whole chunk, where the map of a station has water or hills away from the line, or where a road leaves through hills
  colsAt(s) { const c = Math.floor(s / 200) * 200, L = this.route._maps; if (this.winds(c)) return D_HILL; return this.hilly && this.roads.some((r) => c + 200 > r[0] - 60 && c < r[0] + EXIT || c + 200 > r[1] - EXIT && c < r[1] + 60) || L && L.some((f) => f.fine && f.zone.s1 > c && f.zone.s0 < c + 200) ? L && L.some((f) => f.hills && f.zone.s1 > c && f.zone.s0 < c + 200) ? D_HILL : D_FINE : D_OFFS; }
  // does water that winds under a bridge lie in the chunk that begins at c? Its banks need points close together
  winds(c) { const M = this.wound ||= new Map(); let v = M.get(c); if (v === undefined) M.set(c, (v = !this.route.real && this.bridges.some((b) => wayOf(b) && c + 200 > b.s - wayReach(b) - 24 && c < b.s + wayReach(b) + 24))); return v; }
  // on the bare rock side of a tunnel's approach cutting?
  onCut(s, d) {
    const e = Math.max(this.bore.lo - d, d - this.bore.hi);
    for (const t of this.tunnels) { const out = s < t.s0 ? t.s0 - s : s > t.s1 ? s - t.s1 : 0; if (out > 0 && out < 115 && e < 45) return e < 1 || this.height(s, d) > this.path.at(s, {}).y - 0.64 + e * cutSlope(out) * 0.8; }
    return false;
  }
  water(s) { for (const br of this.bridges) if (Math.abs(s - br.s) < br.len) return br; return null; }
}
// Close columns resolve the 5 m channel, sloping banks and station benches.
const OFF = [0,3,6,10,15,22,28,32,35.4,38,40.6,43,46,52,59,66,73,80,87,94,101,108,115,122,129,136,145,155,173,195,250,320,400,500,620];
const FINE = [...OFF.slice(0, 30), 213, 231, 250, 273, 297, 320, 346, 373, 400, 425, 450, 475, 500, 530, 560, 590, 620]; // has every column of OFF
// how far apart the columns of the fine strip are at the distance d, with a little to spare
export const wide = (d) => Math.min(15.5, 9 + Math.max(0, Math.abs(d) - 145) * 0.13); // of the strip through a hill town
// a hill town: nowhere more than 14 m apart, so the winding road to its station lies on the slope and does not cut through it
const HILLS = OFF.flatMap((d, i) => { const e = OFF[i + 1], n = e ? Math.max(1, Math.ceil((e - d) / 14)) : 1; return Array.from({ length: n }, (_, k) => (k ? d + (e - d) * k / n : d)); });
export const D_HILL = [...HILLS.slice(1).reverse().map((v) => -v), ...HILLS];
export const D_FINE = [...FINE.slice(1).reverse().map((v) => -v), ...FINE];
export const D_OFFS = [...OFF.slice(1).reverse().map((v) => -v), ...OFF];
export function terrainChunk(...a) { const it = terrainChunkGen(...a); let r; while (!(r = it.next()).done); return r.value; }
export function* terrainChunkGen(ground, s0, s1, mat) {
  const D = ground.colsAt(s0 + 1), fine = D !== D_OFFS, edge = [fine && ground.colsAt(s0 - 1) !== D, fine && ground.colsAt(s1 + 1) !== D]; // beside a coarse chunk the edge follows its points
  const step = ground.lite && ['punjab','gangetic','bengal','rajasthan'].includes(ground.region) ? 10 : 8, cols = D.length, rowS = [];
  for (let s = s0; s < s1 - 0.01; s += step) rowS.push(s); rowS.push(s1);
  // the ground steps from the cutting floor to the hilltop exactly at each portal (hidden behind the portal face)
  for (const t of ground.tunnels || []) for (const e of [t.s0 - 0.3, t.s0 + 0.3, t.s1 - 0.3, t.s1 + 0.3]) if (e > s0 && e < s1) rowS.push(e);
  for (const b of ground.bridges) for (const e of [-1.6 - b.len / 2, 0.6 - b.len / 2, b.len / 2 - 0.6, b.len / 2 + 1.6]) if (b.s + e > s0 + 0.2 && b.s + e < s1 - 0.2 && !rowS.includes(b.s + e)) rowS.push(b.s + e);
  for (const c of ground.canals) for (const [a,b] of [[c.a,c.b],...c.gaps]) {
    for (const e of [a,b]) if (e>s0 && e<s1 && !rowS.includes(e)) rowS.push(e);
  }
  if (!ground.lite) for (const b of ground.bridges) if ((b.type === 'canal' || b.own || b.gorge) && wayOf(b)) for (let s = s0 + 4; s < s1; s += 8) if ((b.gorge ? Math.abs(s - b.s) < Math.min(255, b.len) * 0.21 + b.gorge * 1.4 + 14 : b.own ? b.own.edge.some(([p, q]) => s - b.s > p && s - b.s < q) : Math.abs(s - b.s) < wayReach(b) + 12) && !rowS.some((q) => Math.abs(q - s) < 1)) rowS.push(s); // small waters have narrow banks
  rowS.sort((a, b) => a - b); const rows = rowS.length;
  const beach=new Float32Array(rows*cols+rows*2), town = (ground.route._maps || []).some((f) => f.zone.s1 > s0 && f.zone.s0 < s1) ? new Float32Array((rows * cols + rows * 2) * 4) : null, tone = [0, 0, 0, 1];
  const back = rows * 2, pos = new Float32Array((rows * cols + back) * 3), uv = new Float32Array((rows * cols + back) * 2), col = new Float32Array((rows * cols + back) * 3); // back: see below
  const p = {}, ways = ground.route && !ground.route.real ? ground.bridges.filter((b) => { const W = b.type === 'canal' || b.own || b.gorge ? wayOf(b) : null; return W && !W.paved && s1 > b.s - wayReach(b) - 8 && s0 < b.s + wayReach(b) + 8; }) : [];
  const base = (ground.region === 'ghats' || ground.region === 'konkan') ? [0.82, 0.9, 0.78] : ground.region === 'himalaya' ? [0.76, 0.84, 0.76] : ground.region === 'rajasthan' ? [1, 0.97, 0.92] : [0.92, 0.95, 0.88];
  for (let r = 0; r < rows; r++) {
    if (r % 3 === 2) yield;
    const s = rowS[r];
    ground.path.at(s, p);
    const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    const climate=localClimate(ground.route,s);
    const reach=ground.rivers.find(r=>s>=r.a && s<=r.b);
    const shore=reach && riverSection(reach,s);
    const under = ground.tunnels.some((t) => s >= t.s0 && s <= t.s1);
    const bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, s) : null;
    for (let c = 0; c < cols; c++) {
      const d = D[c], i = r * cols + c;
      let y; if ((r === 0 && edge[0] || r === rows - 1 && edge[1]) && !D_OFFS.includes(d)) { let k = 0; while (D_OFFS[k + 1] < d) k++; y = lerp(ground.height(s, D_OFFS[k]), ground.height(s, D_OFFS[k + 1]), (d - D_OFFS[k]) / (D_OFFS[k + 1] - D_OFFS[k])); } else y = ground.height(s, d);
      const wx = p.x + rx * d, wz = p.z + rz * d, gx = wx + ground.path.ox, gz = wz + ground.path.oz;
      pos[i * 3] = wx; pos[i * 3 + 1] = y; pos[i * 3 + 2] = wz;
      uv[i * 2] = s / 1200; uv[i * 2 + 1] = 1 - ((under ? d + 45 : d) + 620) / 1240; // the hill over a tunnel shows no trackside earth
      const n = 0.88 + 0.18 * noise2(gx / 35, gz / 35);
      let cr = base[0] * n, cg = base[1] * n, cb = base[2] * n;
      if (bw) {
        const rel = y - p.y;
        cr = 0; cg = 0; cb = 0;
        for (const reg in bw) {
          const wt = bw[reg];
          let rr = 0.4, rg = 0.54, rb = 0.28;
          if (reg === 'punjab' || reg === 'gangetic') {
            const fp = noise2(Math.floor(gx / 60) * 3.1 + 1.2, Math.floor(gz / 60) * 2.7 - 0.5);
            if (fp > 0.36) { rr = 0.58; rg = 0.62; rb = 0.25; }
            else if (fp < -0.22) { rr = 0.28; rg = 0.49; rb = 0.22; }
            else { rr = 0.35; rg = 0.55; rb = 0.25; }
            rr *= n; rg *= n; rb *= n;
            const f = Math.abs(d) > 17 && ground.field(reg, s, d), fcol = f && FIELD_COL[f.crop]; if (fcol) { rr = lerp(rr, fcol[0] * n, 0.8); rg = lerp(rg, fcol[1] * n, 0.8); rb = lerp(rb, fcol[2] * n, 0.8); }
          } else if (reg === 'rajasthan') {
            const rock = smooth(15, 45, rel);
            rr = lerp(0.86 * n, 0.76, rock); rg = lerp(0.73 * n, 0.60, rock); rb = lerp(0.49 * n, 0.44, rock);
          } else if (reg === 'foothill') {
            const rock = smooth(16, 46, rel);
            rr = lerp(0.32 * n, 0.50, rock); rg = lerp(0.49 * n, 0.51, rock); rb = lerp(0.26 * n, 0.44, rock);
          } else if (reg === 'himalaya') {
            const snowPatch = 0.5 + 0.5 * noise2(gx / 55, gz / 55);
            const rock = smooth(60, 170, rel) * 0.8;
            rr = lerp(0.28 * n, 0.52, rock); rg = lerp(0.41 * n, 0.55, rock); rb = lerp(0.27 * n, 0.60, rock);
            const snow = clamp(smooth(SNOW[0], SNOW[1], rel) * (0.65 + 0.55 * snowPatch) + smooth(SNOW[0] - 20, SNOW[1] - 30, rel) * snowPatch * 0.4, 0, 1);
            rr = lerp(rr, 0.96, snow); rg = lerp(rg, 0.98, snow); rb = lerp(rb, 1.00, snow);
          } else if (reg === 'ghats') {
            const rock = smooth(40, 90, rel) * (0.5 + 0.5 * noise2(gx / 50, gz / 50));
            rr = lerp(0.34 * n, 0.62, rock); rg = lerp(0.50 * n, 0.60, rock); rb = lerp(0.28 * n, 0.58, rock);
          } else if (reg === 'konkan') {
            const sand = smooth(-0.5, -5.5, rel) * smooth(100, 220, -d);
            const lat = smooth(8, 38, rel) * (0.5 + 0.5 * noise2(gx / 40, gz / 40));
            rr = lerp(0.34 * n, 0.76, lat); rg = lerp(0.51 * n, 0.45, lat); rb = lerp(0.27 * n, 0.34, lat);
            rr = lerp(rr, 0.85 * n, sand); rg = lerp(rg, 0.77 * n, sand); rb = lerp(rb, 0.56 * n, sand);
          } else if (reg === 'kerala' || reg === 'coastal_tn' || reg === 'coastal_ap') {
            const sand = smooth(-0.8, -5.0, rel);
            const lush = reg === 'kerala' ? 0.96 : 0.88;
            rr = lerp((reg === 'coastal_tn' ? 0.40 : 0.28) * n, 0.84 * n, sand);
            rg = lerp(0.54 * lush * n, 0.75 * n, sand);
            rb = lerp(0.24 * n, 0.54 * n, sand);
          } else if (reg === 'bengal') {
            const fp = noise2(Math.floor(gx / 55) * 2.9, Math.floor(gz / 55) * 3.1);
            rr = lerp(0.26, 0.34, clamp(fp + 0.5, 0, 1)) * n; rg = lerp(0.50, 0.59, clamp(fp + 0.5, 0, 1)) * n; rb = 0.23 * n;
          } else if (reg === 'coalbelt') {
            const slag = smooth(5, 22, rel) * (0.5 + 0.5 * noise2(gx / 32, gz / 32));
            rr = lerp(0.36 * n, 0.16, slag); rg = lerp(0.35 * n, 0.16, slag); rb = lerp(0.30 * n, 0.17, slag);
          } else if (reg === 'deccan') {
            const fp = noise2(Math.floor(gx / 65) * 2.7 + 0.8, Math.floor(gz / 65) * 3.1 - 1.1);
            const gran = smooth(14, 34, rel);
            let br = 0.36, bg = 0.52, bb = 0.24;
            if (fp > 0.32) { br = 0.54; bg = 0.58; bb = 0.25; }
            else if (fp < -0.25) { br = 0.52; bg = 0.39; bb = 0.24; }
            rr = lerp(br * n, 0.50 * n, gran); rg = lerp(bg * n, 0.49 * n, gran); rb = lerp(bb * n, 0.46 * n, gran);
          } else if (reg === 'assam') {
            const teaRow = 0.5 + 0.5 * Math.sin(gx * 0.22 + gz * 0.18);
            const bush = smooth(1.5, 16, rel);
            rr = lerp(0.26 * n, 0.22 + 0.14 * teaRow, bush);
            rg = lerp(0.52 * n, 0.56 + 0.14 * teaRow, bush);
            rb = lerp(0.20 * n, 0.16, bush);
          }
          cr += wt * rr; cg += wt * rg; cb += wt * rb;
        }
      } else {
        if (ground.region === 'ghats') { const rel = y - p.y; const rock = smooth(40, 90, rel) * (0.5 + 0.5 * noise2(gx / 50, gz / 50)); cr = lerp(cr, 0.62, rock); cg = lerp(cg, 0.6, rock); cb = lerp(cb, 0.58, rock); }
        if (ground.region === 'konkan') { const rel = y - p.y; const lat = smooth(8, 38, rel) * (0.5 + 0.5 * noise2(gx / 40, gz / 40)); cr = lerp(cr, 0.76, lat); cg = lerp(cg, 0.45, lat); cb = lerp(cb, 0.34, lat); }
        if (ground.region === 'himalaya') {
          const rel = y - p.y;
          const snowPatch = 0.5 + 0.5 * noise2(gx / 55, gz / 55);
          const rock = smooth(60, 170, rel) * 0.8;
          cr = lerp(cr, 0.52, rock); cg = lerp(cg, 0.55, rock); cb = lerp(cb, 0.60, rock);
          const snow = clamp(smooth(SNOW[0], SNOW[1], rel) * (0.65 + 0.55 * snowPatch) + smooth(SNOW[0] - 20, SNOW[1] - 30, rel) * snowPatch * 0.4, 0, 1);
          cr = lerp(cr, 0.96, snow); cg = lerp(cg, 0.98, snow); cb = lerp(cb, 1.00, snow);
        }
        if (ground.region === 'kerala' || ground.region === 'coastal_tn' || ground.region === 'coastal_ap') { const rel = y - p.y; const sand = smooth(-0.8, -5.0, rel); cr = lerp(cr, 0.84 * n, sand); cg = lerp(cg, 0.75 * n, sand); cb = lerp(cb, 0.54 * n, sand); }
        if (ground.region === 'rajasthan') { const rel = y - p.y; const rock = smooth(15, 45, rel); cr = lerp(cr, 0.78, rock); cg = lerp(cg, 0.66, rock); cb = lerp(cb, 0.55, rock); }
        if (ground.region === 'deccan') { const rel = y - p.y; const gran = smooth(14, 34, rel); cr = lerp(cr * 0.72, 0.52 * n, gran); cg = lerp(cg * 0.96, 0.50 * n, gran); cb = lerp(cb * 0.62, 0.46 * n, gran); }
        if (ground.region === 'coalbelt') { const rel = y - p.y; const slag = smooth(5, 22, rel); cr = lerp(cr, 0.25, slag); cg = lerp(cg, 0.25, slag); cb = lerp(cb, 0.27, slag); }
        if (ground.region === 'assam') { const rel = y - p.y; const tea = smooth(1.5, 16, rel); cr = lerp(cr, 0.55, tea * 0.45); cg = lerp(cg, 0.96, tea * 0.45); cb = lerp(cb, 0.35, tea * 0.45); }
      }
      if (town) { const f = townMapAt(ground.route, s); if (f) { f.tone(s, d, y - p.y, tone); const e = ground.yards ? ground.yards.near(wx, wz, 17) : 1e9; if (e < 17) { const w = (1 - smooth(4.6, 17, e)) * (0.86 + 0.14 * noise2(gx / 9, gz / 9)), m = 0.9 + 0.2 * noise2(gx / 6, gz / 6), a = (1 - tone[3]) * (1 - w), t = a + w; tone[0] = (tone[0] * a + 0.2 * m * w) / t; tone[1] = (tone[1] * a + 0.172 * m * w) / t; tone[2] = (tone[2] * a + 0.13 * m * w) / t; tone[3] = 1 - t; } /* earth and coal dust between the sidings, up to the running lines */ } else tone[3] = 1; const k = 1 - tone[3], u = 0.42 * n; cr = lerp(cr, u, k); cg = lerp(cg, u, k); cb = lerp(cb, u, k); for (let q = 0; q < 4; q++) town[i * 4 + q] = tone[q]; }
      // Golden sandy beach, wet tidal swash, and shallow turquoise seabed tint on coastal routes
      const dry=climate[0]*(1-smooth(22,75,y-p.y));
      cr*=1+dry*.25; cg*=1-dry*.12; cb*=1-dry*.23;
      // forest floor: leaf litter and shade under the trees
      if (Math.abs(d) < 330 && Math.abs(d) > 9) { const w = forestAt(ground.route, ground.region, s, d) * smooth(9, 18, Math.abs(d)) * (town && tone[3] < 0.5 ? 0.3 : 0.8); /* in the gardens of a town grass goes on under the trees, and their shade is real */ cr *= 1 - w * 0.34; cg *= 1 - w * 0.48; cb *= 1 - w * 0.44; }
      const sdBeach = coastalShoreDist(ground.route, ground.region, s, d, ground.layout && ground.layout.stations);
      if (sdBeach > -52) {
        beach[i]=smooth(-47,-20,sdBeach);
        const dryW = smooth(-52, -38, sdBeach);
        const wetW = smooth(-7, 2, sdBeach);
        const bedW = smooth(3, 35, sdBeach);
        let sr = 0.90 * n, sg = 0.81 * n, sb = 0.58 * n; // warm golden beach sand
        sr = lerp(sr, 0.68 * n, wetW); sg = lerp(sg, 0.59 * n, wetW); sb = lerp(sb, 0.41 * n, wetW);
        sr = lerp(sr, 0.42 * n, bedW); sg = lerp(sg, 0.62 * n, bedW); sb = lerp(sb, 0.58 * n, bedW);
        cr = lerp(cr, sr, dryW); cg = lerp(cg, sg, dryW); cb = lerp(cb, sb, dryW);
      }
      if (shore) {
        const bank=Math.abs(d-shore.center)-shore.width;
        beach[i]=Math.max(beach[i],.67*shore.fade*(1-smooth(0,6,Math.abs(bank))));
      }
      for (const b of ways) { const w = crossing(b, d), e = Math.abs(s - w.center) - w.width; if (e > -6 && e < 9) { const v = clamp(0.5 + 0.9 * noise2(gx / 31, gz / 31), 0, 1); beach[i] = Math.max(beach[i], (0.22 + 0.4 * v) * (1 - smooth(0.5, 3 + 5 * v, Math.abs(e - 0.4)))); } } // silt and sand at the edge of a stream, here more, there less
      col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
    }
  }
  yield;
  const idx = [];
  // the opening of a portal: no ground between the cutting floor and the crest of the hill (the portal wall stands there)
  const T = ground.tunnels || [], holed = (s) => T.some((t) => s >= t.s0 && s <= t.s1), [dl, dr] = ground.bore.top;
  for (let r = 0; r < rows - 1; r++) for (let c = 0, gate = T.length && holed(rowS[r]) !== holed(rowS[r + 1]); c < cols - 1; c++) { if (gate && D[c] >= dl && D[c + 1] <= dr) continue; const a = r * cols + c, b = a + cols; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  // behind the last column the land goes down again, so a hill that stands higher than the line ends in a ridge and not in a cut
  for (let r = 0; r < rows; r++) for (const e of [0, 1]) {
    const a = r * cols + (e ? cols - 1 : 0), b = r * cols + (e ? cols - 2 : 1), i = rows * cols + r * 2 + e, k = 170 / Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 2] - pos[b * 3 + 2]); ground.path.at(rowS[r], p);
    pos[i * 3] = pos[a * 3] + (pos[a * 3] - pos[b * 3]) * k; pos[i * 3 + 2] = pos[a * 3 + 2] + (pos[a * 3 + 2] - pos[b * 3 + 2]) * k; pos[i * 3 + 1] = pos[a * 3 + 1] - 2 - Math.max(90, pos[a * 3 + 1] - p.y + 25) * smooth(6, 60, Math.abs(pos[a * 3 + 1] - p.y));
    for (let q = 0; q < 3; q++) col[i * 3 + q] = col[a * 3 + q]; uv[i * 2] = uv[a * 2]; uv[i * 2 + 1] = uv[a * 2 + 1]; if (town) for (let q = 0; q < 4; q++) town[i * 4 + q] = town[a * 4 + q];
    if (r) { const u = i - 2, v = a - cols; if (e) idx.push(v, u, a, a, u, i); else idx.push(u, v, i, i, v, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aBeach',new THREE.BufferAttribute(beach,1)); if (town) g.setAttribute('aTown', new THREE.BufferAttribute(town, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  let lo = 1e9, hi = -1e9; for (let i = 1; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; } m.castShadow = hi - lo > 5; /* only the slopes turned away from the sun are drawn into the shadow maps: a ridge shades what lies behind it, never itself */ if (hi - lo > 12) m.userData.walls = groundWalls(pos, rows, cols, 5, 3, (a, b) => D[a] * D[b] > 0 && Math.min(Math.abs(D[a]), Math.abs(D[b])) > 22);
  return m;
}
