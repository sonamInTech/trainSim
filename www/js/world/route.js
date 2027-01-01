import { synthesizeCorridorRoute } from '../game/RoutePlanner.js';
import { stationProfile } from './biharStations.js';
import { fitStations, townProfile } from './townMap.js';
import { REAL } from '../data/real/lines.js';
export { REAL };
import { planCities } from './cityPlan.js';
import { townRivers } from './townRivers.js';
import { LINE_DS, MAX_LINES, STATION_LINES, mainAt, fans, platSpecs, stationLines, ladderLen, deadEnd, headed, BUFFER } from './stationTracks.js';
// Route definitions and continuous track alignment. The alignment is integrated from
// straights and constant-radius curves joined by linear curvature transitions (clothoid-like),
// with a smoothed vertical profile. Sampled every metre; everything else queries by distance s.
import { lerp, clamp } from '../lib/util.js';

const C = (R, dir = 1) => dir / R; // curvature helper
export const ROUTES = {
  punjab: {
    id: 'punjab', name: 'Punjab Plains', region: 'punjab', double: true, branch: { at: 'JRC', name: 'Pathankot branch' }, from: 'Amritsar Jn', to: 'Jalandhar City', electrified: true, lineSpeed: 130, unlock: { rank: 0 },
    desc: 'Flat wheat and mustard country, canals, brick kilns and level crossings. Fog in winter mornings.', difficulty: 'Easy', weather: 'clear', time: 8,
    segs: [[1600, 0], [700, C(2200, 1)], [1800, 0], [900, C(1600, -1)], [2600, 0], [600, C(3000, 1)], [1900, 0], [800, C(1800, 1)], [2200, 0], [700, C(2600, -1)], [2400, 0]],
    grades: [[16200, 0]],
    stations: [
      { id: 'ASR', name: 'Amritsar Jn', hi: 'अमृतसर जं.', reg: 'ਅੰਮ੍ਰਿਤਸਰ ਜੰ.', script: 'gur', s: 900, size: 'major', style: 'brick' },
      { id: 'BEAS', name: 'Beas', hi: 'ब्यास', reg: 'ਬਿਆਸ', script: 'gur', s: 7700, size: 'small', style: 'brick' },
      { id: 'JRC', name: 'Jalandhar City', hi: 'जालंधर सिटी', reg: 'ਜਲੰਧਰ ਸਿਟੀ', script: 'gur', s: 15100, size: 'medium', style: 'brick' },
    ],
    crossings: [3300, 10600, 12900], bridges: [{ s: 4500, len: 40, type: 'canal', depth: 4 }, { s: 9300, len: 300, type: 'truss', depth: 9, name: 'Beas river bridge' }],
    tunnels: [], limits: [{ s0: 9050, s1: 9550, v: 100 }],
    roads: [[1620, 6200, -75], [10200, 14500, 85]], villages: [[2400, -260], [3600, 220], [5600, -340], [8400, 300], [11400, -200], [13300, 240]],
    landmarks: [{ type: 'kiln', s: 2900, d: 330 }, { type: 'gurdwara', s: 2000, d: -420 }, { type: 'kiln', s: 11900, d: -380 }, { type: 'pylons', s: 0, d: 160 }, { type: 'watertower', s: 14100, d: -120 }],
  },
  rajasthan: {
    id: 'rajasthan', name: 'Thar Desert', region: 'rajasthan', from: 'Jaipur Jn', to: 'Phulera Jn', electrified: true, lineSpeed: 110, unlock: { rank: 2 },
    desc: 'Long straights through dunes and khejri scrub past an Aravalli hill fort. Heat haze, wide skies.', difficulty: 'Medium', weather: 'clear', time: 16,
    segs: [[2200, 0], [900, C(2000, -1)], [3800, 0], [600, C(2500, 1)], [4200, 0], [800, C(1700, 1)], [4000, 0]],
    grades: [[4000, 2], [4000, -1.5], [4000, 1], [4500, 0]],
    stations: [
      { id: 'JP', name: 'Jaipur Jn', hi: 'जयपुर जं.', reg: 'जयपुर जंक्शन', script: 'dev', s: 950, size: 'major', style: 'rajput' },
      { id: 'JOB', name: 'Asalpur Jobner', hi: 'आसलपुर जोबनेर', reg: 'आसलपुर जोबनेर', script: 'dev', s: 8300, size: 'small', style: 'rajput' },
      { id: 'FL', name: 'Phulera Jn', hi: 'फुलेरा जं.', reg: 'फुलेरा जंक्शन', script: 'dev', s: 15700, size: 'medium', style: 'rajput' },
    ],
    crossings: [4900, 11900], bridges: [{ s: 6200, len: 60, type: 'canal', depth: 5 }], tunnels: [], limits: [{ s0: 2150, s1: 3200, v: 90 }],
    roads: [[9000, 14800, -90]], villages: [[3000, 300], [6800, -280], [10400, 260], [13600, -320]],
    landmarks: [{ type: 'fort', s: 2600, d: -620 }, { type: 'chhatri', s: 9800, d: 220 }, { type: 'windmills', s: 12500, d: 700 }],
  },
  ghats: {
    id: 'ghats', name: 'Western Ghats', region: 'ghats', branch: { at: 'KJT', name: 'Khopoli branch' }, from: 'Pune Jn', to: 'Karjat', electrified: true, lineSpeed: 100, unlock: { rank: 3 },
    biomes: [{s:0,region:'deccan',blend:1000},{s:7900,region:'ghats',blend:3100}],
    desc: 'Monsoon green plateau, then the steep ghat descent: tunnels, a high viaduct and waterfalls.', difficulty: 'Hard', weather: 'monsoon', time: 11,
    segs: [[2000, 0], [700, C(1500, 1)], [2200, 0], [600, C(1400, -1)], [2600, 0], [500, C(1200, 1)], [1400, 0], [600, C(900, -1)], [900, 0], [700, C(800, 1)], [800, 0], [600, C(850, -1)], [1100, 0], [700, C(900, 1)], [4600, 0]],
    grades: [[6000, 1.5], [5600, 2], [800, 0], [5900, -18], [1700, 0]],
    stations: [
      { id: 'PUNE', name: 'Pune Jn', hi: 'पुणे जं.', reg: 'पुणे जंक्शन', script: 'dev', s: 950, size: 'major', style: 'stone' },
      { id: 'TGN', name: 'Talegaon', hi: 'तलेगांव', reg: 'तळेगाव', script: 'dev', s: 6400, size: 'small', style: 'konkan' },
      { id: 'LNL', name: 'Lonavala', hi: 'लोनावाला', reg: 'लोणावळा', script: 'dev', s: 11900, size: 'medium', style: 'konkan' },
      { id: 'KJT', name: 'Karjat', hi: 'कर्जत', reg: 'कर्जत', script: 'dev', s: 19400, size: 'medium', style: 'konkan' },
    ],
    crossings: [3700, 8800], bridges: [{ s: 15400, len: 220, type: 'viaduct', depth: 26, name: 'Ghat viaduct' }, { s: 4600, len: 60, type: 'canal', depth: 5 }],
    tunnels: [{ s0: 13200, s1: 13560 }, { s0: 14500, s1: 14760 }, { s0: 16300, s1: 16620 }, { s0: 17300, s1: 17480 }],
    limits: [{ s0: 12600, s1: 18700, v: 60 }],
    roads: [[1680, 5600, 80], [7200, 11200, -85]], villages: [[2600, 250], [4100, -260], [7600, 240], [9800, -230], [18600, 220]],
    landmarks: [{ type: 'waterfall', s: 15250, d: -190 }, { type: 'waterfall', s: 16900, d: 210 }, { type: 'temple', s: 9300, d: 260 }],
  },
  konkan: {
    id: 'konkan', name: 'Konkan Railway', region: 'konkan', double: false, branch: { at: 'SWV', name: 'Madgaon link' }, from: 'Ratnagiri', to: 'Sawantwadi Rd', electrified: true, lineSpeed: 110, unlock: { rank: 2 },
    desc: 'Red laterite cuttings, coconut palm groves, deep estuary viaducts and long tunnels along the Arabian Sea coast.', difficulty: 'Medium', weather: 'monsoon', time: 9.5,
    segs:  [[1700, 0], [800, C(1600, 1)], [2200, 0], [900, C(1300, -1)], [2600, 0], [800, C(1400, 1)], [2400, 0], [900, C(1200, -1)], [2800, 0], [800, C(1500, 1)], [2600, 0], [700, C(1800, -1)], [1200, 0]],
    grades: [[3000, 1.5], [4500, -2.5], [3500, 3], [4000, -2], [5400, 0.5]],
    stations: [
      { id: 'RN', name: 'Ratnagiri', hi: 'रत्नागिरी', reg: 'रत्नागिरी', script: 'dev', s: 950, size: 'major', style: 'konkan' },
      { id: 'VID', name: 'Vilavade', hi: 'विलवडे', reg: 'विलवडे', script: 'dev', s: 6900, size: 'small', style: 'konkan' },
      { id: 'KKW', name: 'Kankavli', hi: 'कणकवली', reg: 'कणकवली', script: 'dev', s: 13200, size: 'medium', style: 'konkan' },
      { id: 'SWV', name: 'Sawantwadi Rd', hi: 'सावंतवाडी रोड', reg: 'सावंतवाडी रोड', script: 'dev', s: 19200, size: 'medium', style: 'konkan' },
    ],
    crossings: [1950, 12150, 17500],
    bridges: [{ s: 4100, len: 120, type: 'truss', depth: 14, name: 'Kajali river bridge' }, { s: 10300, len: 260, type: 'viaduct', depth: 32, name: 'Panval estuary viaduct' }, { s: 16200, len: 90, type: 'truss', depth: 12 }],
    tunnels: [{ s0: 2550, s1: 2950 }, { s0: 5150, s1: 5520 }, { s0: 8400, s1: 8950 }, { s0: 11200, s1: 11680 }, { s0: 15050, s1: 15460 }],
    limits: [{ s0: 9900, s1: 10700, v: 75 }],
    roads: [[1600, 6200, 82], [13900, 18400, -88]], villages: [[2100, 220], [5900, -240], [7900, 260], [14200, -210], [17800, 240]],
    landmarks: [{ type: 'lighthouse', s: 3400, d: -260 }, { type: 'coastfort', s: 9600, d: -380 }, { type: 'temple', s: 14100, d: 240 }, { type: 'waterfall', s: 10900, d: 210 }],
  },
  himalaya: {
    id: 'himalaya', name: 'Himalayan Hill Line', region: 'himalaya', double: false, from: 'Kalka Foothills', to: 'Shimla Ridge', electrified: false, lineSpeed: 65, unlock: { rank: 3 },
    desc: 'Relentless mountain climb through deodar pine forests, stone arch galleries, tight horseshoe bends and snow-capped horizons.', difficulty: 'Hard', weather: 'clear', time: 8.5,
    segs: [[1600, 0], [700, C(800, 1)], [1400, 0], [800, C(700, -1)], [1300, 0], [900, C(650, 1)], [1500, 0], [800, C(680, -1)], [1400, 0], [900, C(620, 1)], [1300, 0], [900, C(700, -1)], [1500, 0], [800, C(750, 1)], [3000, 0]],
    grades: [[1400, 5], [5200, 24], [3000, 20], [5800, 26], [2000, 14], [1400, 0]],
    stations: [
      { id: 'KLK', name: 'Kalka Foothills', hi: 'कालका', reg: 'कालका', script: 'dev', s: 900, size: 'medium', style: 'stone' },
      { id: 'KOTI', name: 'Koti', hi: 'कोटी', reg: 'कोटी', script: 'dev', s: 6200, size: 'small', style: 'stone' },
      { id: 'DMP', name: 'Dharampur', hi: 'धरमपुर', reg: 'धरमपुर', script: 'dev', s: 12100, size: 'small', style: 'stone' },
      { id: 'SML', name: 'Shimla Ridge', hi: 'शिमला', reg: 'शिमला', script: 'dev', s: 17900, size: 'major', style: 'stone' },
    ],
    crossings: [1900, 13100],
    bridges: [{ s: 3600, len: 120, type: 'girder', depth: 18, name: 'Koti valley girder' }, { s: 9400, len: 210, type: 'archviaduct', depth: 30, name: 'Barog gallery viaduct' }, { s: 15200, len: 145, type: 'viaduct', depth: 24, name: 'Tara Devi viaduct' }],
    tunnels: [{ s0: 4550, s1: 4860 }, { s0: 8100, s1: 8650 }, { s0: 10400, s1: 10720 }, { s0: 14100, s1: 14450 }],
    limits: [{ s0: 2100, s1: 17100, v: 55 }],
    roads: [[1500, 5200, -72], [11600, 16800, 74]], villages: [[2500, 200], [7200, -210], [11300, 210], [16600, 200]],
    landmarks: [{ type: 'monastery', s: 7400, d: 230 }, { type: 'monastery', s: 16300, d: -260 }, { type: 'waterfall', s: 9100, d: -180 }],
  },
  gangetic: {
    id: 'gangetic', name: 'Gangetic Trunk', region: 'gangetic', double: true, branch: { at: 'DDU', name: 'Patna main line' }, from: 'Prayagraj Jn', to: 'Pt. DDU Jn', electrified: true, lineSpeed: 160, unlock: { rank: 1 },
    desc: 'High-speed 160 km/h electrified double-track mainline across the fertile Ganga plains, featuring the grand Ganga truss bridge and riverside ghats.', difficulty: 'Easy', weather: 'clear', time: 16.5,
    segs: [[3400, 0], [800, C(2800, 1)], [4200, 0], [800, C(2400, -1)], [4400, 0], [800, C(2600, 1)], [4000, 0]],
    grades: [[4000, 1.5], [1400, -1.5], [13000, 0]],
    stations: [
      { id: 'PRYJ', name: 'Prayagraj Jn', hi: 'प्रयागराज जं.', reg: 'प्रयागराज जंक्शन', script: 'dev', s: 950, size: 'major', style: 'brick' },
      { id: 'MZP', name: 'Mirzapur', hi: 'मिर्ज़ापुर', reg: 'मिर्ज़ापुर', script: 'dev', s: 9600, size: 'medium', style: 'brick' },
      { id: 'DDU', name: 'Pt. DDU Jn', hi: 'पं. दीनदयाल उपाध्याय जं.', reg: 'पं. दीनदयाल उपाध्याय जं.', script: 'dev', s: 17400, size: 'major', style: 'brick' },
    ],
    crossings: [2800, 6800, 14400],
    bridges: [{ s: 4600, len: 520, type: 'truss', depth: 15, name: 'Ganga river bridge' }, { s: 12900, len: 70, type: 'canal', depth: 5 }],
    tunnels: [],
    limits: [{ s0: 4250, s1: 4950, v: 110 }],
    roads: [[1700, 3900, -82], [10500, 16200, 86]], villages: [[2200, 260], [6400, -280], [8300, 250], [11600, -260], [15400, 240]],
    landmarks: [{ type: 'ghatsteps', s: 4520, d: -165 }, { type: 'temple', s: 4100, d: -210 }, { type: 'kiln', s: 7400, d: 340 }, { type: 'watertower', s: 15100, d: -130 }, { type: 'pylons', s: 0, d: 180 }],
  },
  grand: { ...synthesizeCorridorRoute({ fromCode: 'NDLS', toCode: 'SDAH' }),
    id: 'grand', name: 'Delhi – Sealdah via Kanpur' },
};

const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export function biomeWeightsAt(route, s) {
  if (!route || !route.biomes || !route.biomes.length) return { [route ? route.region : 'punjab']: 1 };
  const bands = route.biomes, w = {};
  let total = 0;
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i], bw = b.blend ?? 1200;
    const inW = i === 0 ? 1 : smooth01((s - (b.s - bw)) / (2 * bw));
    const next=bands[i+1], width=next?.blend??1200;
    const outW = !next ? 1 : 1 - smooth01((s - (next.s - width)) / (2 * width));
    const v = Math.min(inW, outW);
    if (v > 1e-4) { w[b.region] = (w[b.region] || 0) + v; total += v; }
  }
  if (total > 0) for (const k in w) w[k] /= total;
  else w[bands[0].region] = 1;
  return w;
}
export function dominantRegionAt(route, s) {
  const w = biomeWeightsAt(route, s);
  let best = route ? route.region : 'punjab', max = -1;
  for (const k in w) if (w[k] > max) { max = w[k]; best = k; }
  return best;
}

export class Path {
  constructor(route) {
    this.route = route; this.ox = this.oz = 0; this.out = { x: 0, y: 0, z: 0, h: 0, g: 0, k: 0 }; if (route.line) { this.fromMap(route.line); return; }
    const total = route.segs.reduce((a, s) => a + s[0], 0);
    this.length = Math.floor(total);
    const N = this.length + 1;
    this.X = new Float64Array(N); this.Z = new Float64Array(N); this.Y = new Float32Array(N); this.H = new Float32Array(N); this.K = new Float32Array(N);
    // curvature per metre with 90 m transitions between successive values
    const target = new Float32Array(N);
    let s = 0; for (const [len, k] of route.segs) { for (let i = 0; i < len && s < N; i++) target[s++] = k; }
    while (s < N) target[s++] = 0;
    const T = 90; let acc = 0; const win = [];
    for (let i = 0; i < N; i++) { win.push(target[i]); acc += target[i]; if (win.length > T) acc -= win.shift(); this.K[i] = acc / win.length; }
    let x = 0, z = 0, h = 0;
    for (let i = 0; i < N; i++) { this.X[i] = x; this.Z[i] = z; this.H[i] = h; h += this.K[i]; x += Math.cos(h); z += Math.sin(h); }
    // vertical profile (grades in per-mille), smoothed for vertical curves
    const g = new Float32Array(N); s = 0;
    for (const [len, pm] of route.grades) for (let i = 0; i < len && s < N; i++) g[s++] = pm / 1000;
    while (s < N) g[s++] = 0;
    // stations stand on nearly level ground, 1 in 400 at most as on every Indian line: the climb eases off before one and goes on behind it
    for (const st of route.stations || []) { const h = (st.platLen || 640) / 2 + 10; for (let i = Math.max(0, Math.floor(st.s - h - 120)); i < Math.min(N, st.s + h); i++) g[i] = clamp(g[i], -0.0025, 0.0025); }
    const gs = new Float32Array(N), W = 120; let a2 = 0; const w2 = [];
    for (let i = 0; i < N; i++) { w2.push(g[i]); a2 += g[i]; if (w2.length > W) a2 -= w2.shift(); gs[i] = a2 / w2.length; }
    this.G = gs; let y = 0;
    for (let i = 0; i < N; i++) { this.Y[i] = y; y += gs[i]; }
    this.out = { x: 0, y: 0, z: 0, h: 0, g: 0, k: 0 };
  }
  // a line taken from the map: points every few metres, drawn through smoothly and freed of their rounding
  fromMap(L) {
    const n = L.x.length, N = (n - 1) * L.step + 1; this.length = N - 1; const soft = (A, w, passes) => { for (let q = 0; q < passes; q++) { const S = new Float64Array(N + 1); for (let i = 0; i < N; i++) S[i + 1] = S[i] + A[i]; const B = new Float64Array(N); for (let i = 0; i < N; i++) { const r = Math.min(w, i, N - 1 - i); B[i] = (S[i + r + 1] - S[i - r]) / (2 * r + 1); } A = B; } return A; };
    const line = (P) => { const A = new Float64Array(N); for (let i = 0; i < N; i++) { const k = Math.min(n - 2, Math.floor(i / L.step)), t = i / L.step - k, a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(n - 1, k + 2)]; A[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); } return A; };
    const X = soft(line(L.x), 13, 3), Z = soft(line(L.z), 13, 3), Y = soft(line(L.y), 40, 2), H = new Float64Array(N); let h = Math.atan2(Z[1] - Z[0], X[1] - X[0]);
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), v = Math.atan2(Z[b] - Z[a], X[b] - X[a]); h += Math.atan2(Math.sin(v - h), Math.cos(v - h)); H[i] = h; }
    const K = soft(H.map((v, i) => (H[Math.min(N - 1, i + 1)] - H[Math.max(0, i - 1)]) / 2), 12, 2), G = Y.map((v, i) => (Y[Math.min(N - 1, i + 1)] - Y[Math.max(0, i - 1)]) / 2);
    this.X = X; this.Z = Z; this.Y = Float32Array.from(Y); this.H = Float32Array.from(H); this.K = Float32Array.from(K); this.G = Float32Array.from(G);
  }
  // The graphics card counts in numbers of 24 bits: 300 km from the zero point everything stands on steps of 3 cm, sleepers look bent
  // and the thin wires collapse. So the zero point lies where the drive is (lines from the map have theirs in their middle). ox, oz = how
  // far it was moved: whoever makes up land from a position adds them, so that the land is the same wherever a drive begins.
  centre(s) { if (this.route.line) return; const q = this.at(s, {}), W = 4800 /* whole squares of every grid the streets are found on */, x = Math.round(q.x / W) * W, z = Math.round(q.z / W) * W; if (x || z) for (let i = 0; i < this.X.length; i++) { this.X[i] -= x; this.Z[i] -= z; } this.ox += x; this.oz += z; }
  at(s, o = this.out) {
    s = clamp(s, 0, this.length - 1.0001);
    const i = Math.floor(s), f = s - i, j = i + 1;
    o.x = lerp(this.X[i], this.X[j], f); o.z = lerp(this.Z[i], this.Z[j], f); o.y = lerp(this.Y[i], this.Y[j], f);
    o.h = lerp(this.H[i], this.H[j], f); o.g = this.G[i]; o.k = this.K[i];
    return o;
  }
  // world position of a point at (s, lateral d [right positive], height above rail)
  world(s, d = 0, up = 0, v) {
    const p = this.at(s, {}); const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    if (v) return v.set(p.x + rx * d, p.y + up, p.z + rz * d);
    return { x: p.x + rx * d, y: p.y + up, z: p.z + rz * d, h: p.h };
  }
}

export * from './stationTracks.js';

export function stationHasYard(st, n, nr = n, lad = ladderLen(n)) {
  return (st.size === 'medium' || st.category === 'major_junction') && n <= 8 && (nr % 2 === 1 || st.s0 - 25 - lad - 85 >= 14);
}

// No turnout lies on a bridge: a bridge that reaches into the points of a station moves along the line to where there is room.
function clearBridges(route, stations, length) {
  for (const b of route.bridges || []) {
    const lo = (st) => st.s0 - 95 - st.yardLead - st.ladder, hi = (st) => st.s1 + 110 + st.ladder, h = b.len / 2, near = stations.find((st) => b.s + h > lo(st) && b.s - h < hi(st)); if (!near) continue;
    const next = b.s < near.s ? near : stations[near.index + 1], prev = b.s < near.s ? stations[near.index - 1] : near, x0 = prev ? hi(prev) : 30, x1 = next ? lo(next) : length - 30, s = x1 - x0 > b.len ? clamp(b.s, x0 + h, x1 - h) : (x0 + x1) / 2, d = Math.round(s) - b.s;
    for (const l of route.limits || []) if (l.s0 < b.s && l.s1 > b.s) { l.s0 += d; l.s1 += d; } b.s += d;
    for (const t of route.tunnels || []) if (t.s0 < b.s && t.s1 > b.s - h - 40) t.s1 = Math.round(b.s - h - 40); // the hill ends before the viaduct starts
  }
}

// A tunnel begins behind the last signal of a station and ends before its first one: the bore has room for the running line alone, so
// neither points nor signals may stand in it (Sona, 31 Dec 2026).
export const TUNNEL_ROOM = 18; // metres that a signal keeps from the mouth of a tunnel
function clearTunnels(route, stations) {
  const T = route.tunnels; if (!T) return;
  for (const st of stations) { const lo = Math.round(st.homeS - TUNNEL_ROOM - 3), hi = Math.round(st.s1 + 60 + st.ladder + 45 + TUNNEL_ROOM + 3); for (const t of T) { if (t.s0 < st.s && t.s1 > lo) t.s1 = lo; if (t.s1 > st.s && t.s0 < hi) t.s0 = hi; } }
  for (let i = T.length - 1; i >= 0; i--) if (T[i].s1 - T[i].s0 < 40) T.splice(i, 1);
}

// Platforms never hang in the air (Sona, 31 Dec 2026): a bridge under a station carries the platforms as well (plats, built by railBridge.js); one that
// only touches the end of a platform begins or ends some metres behind it.
function carryPlatforms(route, stations) {
  (route.bridges || []).forEach((b, i, L) => {
    delete b.plats; if (/anji|chenab|doubledeck/.test(b.type)) return;
    for (const st of stations) {
      const o = Math.min(st.s1, b.s + b.len / 2) - Math.max(st.s0, b.s - b.len / 2), cut = o + 8; if (o <= 0) continue;
      if (cut < 26 && b.len - cut > 40 && !b.road && !(b.s > st.s ? L[i - 1]?.more : b.more)) { b.len -= cut; b.s += (b.s > st.s ? 1 : -1) * cut / 2; continue; }
      b.plats = { s0: st.s0, s1: st.s1, a: st.plats[0].a, b: st.plats.at(-1).b };
    }
  });
}

// Operational layout derived from the route: platforms, stop markers, signals, speed limits, boards.
export function buildLayout(route, path) {
  const plat = { halt: 400, small: 520, medium: 560, suburban: 560, major: 600, junction: 620, terminal: 640 }; // 24-coach platforms at mainline hubs
  const stations = fitStations(route).map((st, i) => {
    const dead = deadEnd(route, i), L0 = st.platLen || plat[st.category] || plat[st.size] || 560, L = dead ? Math.max(L0, 640) : L0; // at the buffers a whole train must fit in
    const n = clamp(st.nLines || STATION_LINES[st.category] || STATION_LINES[st.size] || 4, 2, MAX_LINES), main = route.real ? 1 : mainAt(n), nr = n - main + 1, fan = fans(n, main);
    const right = !!st.side && !route.real, from = st.numFrom ? 1 : 0, plats = platSpecs(n, right, main, from), ladder = fan.all, s0 = st.s - L / 2;
    const yard = !right && !dead && stationHasYard({ ...st, s0 }, n, nr, ladder), /* no goods line between the platform and the building */ yardLead = yard && nr % 2 === 0 ? 85 : 0;
    const outerEnd = plats[plats.length - 1].b;
    const gD = yard ? (nr % 2 === 0 ? outerEnd + 4.2 : LINE_DS[nr - 1] + 5.3) : null;
    const rightMax = Math.max(outerEnd, gD !== null ? gD + 2.8 : 0);
    return { ...st, site: stationProfile(route, st, path, plats) || (route.real ? null : townProfile(st, plats)), index: i, dead, head: dead ? headed(st) : 0, platLen: L, s0, s1: st.s + L / 2, stop: st.stop ?? st.s + L / 2 - 18, nLines: n, main, fan, lines: stationLines(n, main, from), plats, ladder, yardLead, gD, rightMax, homeS: s0 - 25 - ladder - yardLead - 45 };
  });
  if (!route.real) { route._dry ||= { bridges: route.bridges || [], limits: route.limits }; route.bridges = route._dry.bridges; route.limits = route._dry.limits; clearBridges(route, stations, path.length); townRivers(route, stations, path.length); } else carryPlatforms(route, stations);
  clearTunnels(route, stations);
  planCities(route, stations, path.length); // extent of every city; crossings inside them turn into flyovers
  const signals = [];
  for (const st of stations) {
    if (st.index > 0) signals.push({ s: st.homeS, type: 'home', station: st.index, name: 'H' });
    if (st.dead !== 1) signals.push({ s: st.s1 + 40, type: 'starter', station: st.index, name: 'S' });
  }
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i].s1 + 40, b = stations[i + 1].homeS, n = Math.floor((b - a) / 1600);
    // no signal in a tunnel: one that would stand there moves to the nearest place in the open, where there is one between this station and the next
    const T = route.tunnels || [], dark = (s) => T.some((t) => s > t.s0 - TUNNEL_ROOM - 4 && s < t.s1 + TUNNEL_ROOM), clear = (s) => { if (!dark(s)) return s; let best = null; for (const t of T) for (const q of [t.s0 - 34, t.s1 + TUNNEL_ROOM + 4]) if (q > a && q < b && !dark(q) && (best === null || Math.abs(q - s) < Math.abs(best - s))) best = q; return best; };
    // one that ends up right before or behind another is left out: yellow and red must stand a braking distance apart
    let last = a; for (let k = 1; k <= n; k++) { const s = clear(a + (b - a) * k / (n + 1)); if (s === null || s - last < 700 || b - s < 700) continue; signals.push({ s, type: 'auto', name: 'A' }); last = s; }
  }
  for (const sg of signals) { const m = ((sg.s % 45) + 45) % 45; if (m < 3) sg.s += 3 - m; else if (m > 42) sg.s += 48 - m; for (const c of route.crossings) if (Math.abs(sg.s - c) < 9) for (let u = 10; u < 18; u++) { const q = (((c - u) % 45) + 45) % 45; if (q >= 3 && q <= 42) { sg.s = c - u; break; } } } // clear of the OHE masts and of the road of a level crossing
  signals.sort((p, q) => p.s - q.s);
  signals.forEach((sg, i) => { sg.id = i; sg.number = (sg.type === 'auto' ? 'A' : sg.type === 'home' ? 'H' : 'S') + (100 + i); });
  const limits = route.limits.map((l) => ({ ...l }));
  // a big yard is run through slowly, from the first points to the last
  if (!route.real) for (const st of stations) if (st.nLines >= 9) limits.push({ s0: Math.max(0, st.homeS + 45), s1: Math.min(path.length, st.s1 + 60 + st.ladder), v: Math.min(route.lineSpeed, st.nLines >= 14 ? 45 : st.nLines >= 11 ? 50 : 60), yard: 1 });
  for (const st of stations) if (st.dead > 0 && st.nLines > 4) limits.push({ s0: st.s0, s1: path.length, v: 30, yard: 1 }); // towards the buffers
  for (const t of route.tunnels || []) limits.push({ s0: t.s0 - 50, s1: t.s1 + 50, v: Math.min(route.lineSpeed, route.tunnelV || 60) });
  const boards = [];
  for (const l of limits) { boards.push({ s: l.s0 - 800, type: 'warn', v: l.v }); boards.push({ s: l.s0, type: 'limit', v: l.v }); boards.push({ s: l.s1, type: 'term' }); }
  for (const c of route.crossings) boards.push({ s: c - 600, type: 'whistle' });
  for (let km = 1; km * 1000 < path.length; km++) boards.push({ s: km * 1000, type: 'km', km });
  // the rails reach from lo to hi: at a terminus they end at the buffers
  const lo = stations[0]?.dead < 0 ? stations[0].s0 - BUFFER : 0, hi = stations.at(-1)?.dead > 0 ? stations.at(-1).s1 + BUFFER : path.length;
  return { stations, signals, limits, lo, hi, boards: boards.filter((b) => b.s >= lo && b.s <= hi), crossings: route.crossings.map((s, i) => ({ s, id: i })) };
}
export function speedLimitAt(route, layout, s) {
  let v = route.lineSpeed;
  for (const l of layout.limits) if (s >= l.s0 && s <= l.s1) v = Math.min(v, l.v);
  return v;
}

export const DYNAMIC_ROUTES = new Map();
export function registerRoute(route) {
  if (route && route.id) DYNAMIC_ROUTES.set(route.id, route);
  return route;
}
export function resolveRoute(routeOrId) {
  if (!routeOrId) return ROUTES.grand;
  if (typeof routeOrId === 'object') return routeOrId;
  return DYNAMIC_ROUTES.get(routeOrId) || REAL[routeOrId] || ROUTES[routeOrId] || ROUTES.grand;
}
