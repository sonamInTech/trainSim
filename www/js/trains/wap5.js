// WAP-5 (ABB / CLW, Bo-Bo, 25 kV AC, 160 km/h). Measured from the supplied side, front, roof and three-quarter drawings of
// 30022 Ghaziabad (rail level y = 0, middle x = 0, x towards cab 1, z to the right). Driving cab: wap5Cab.js.
// Length over buffers 18,162 mm, width 3,152 mm, bogie wheelbase 2,800 mm. Nose fittings are laid on skin(y, z), see bentLoco.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, extrude, springGeo, canvasTex, decal, textDecal, sideDecal, insulatorGeo, tubeAlong, clamp, rng, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands, oneSided } from '../lib/materials.js';
import { bentLoco } from '../lib/shell.js';
import { finishBogie, makePantograph, locoMats, sheet, soil } from './components.js';
import { makeVehicle, collectDecals, lowRoof, settle } from './vehicle.js';
import { buildWAP5Cab } from './wap5Cab.js';
import { wornRoof } from './roof.js';

export const WAP5_LIVERIES = {
  gzb30022: {
    name: 'Ghaziabad "30022 भारतीय रेल"', number: '30022', shed: 'गाजियाबाद', brand: 'भारतीय रेल', brandFont: 'dev', brandCol: '#1f416f', banner: true,
    base: '#ece5d9', red: '#c4310f', low: '#3f434b', note: 'Matches the supplied drawings of 30022 (side, front, roof and three-quarter view).',
  },
  gzb: {
    name: 'Ghaziabad (GZB) "30012 NAVJAGRAN"', number: '30012', shed: 'गाजियाबाद', brand: 'INDIAN RAILWAYS', brandFont: 'en', brandCol: '#22252a', named: 'NAVJAGRAN', namedFont: 'en',
    base: '#f2f3f0', red: '#cc242b', low: '#363a40', arms: 'stripe', note: 'Name and colours of 30012 NAVJAGRAN.',
  },
  std: {
    name: 'Ghaziabad (GZB) "30033 भारतीय रेल"', number: '30033', shed: 'गाजियाबाद', brand: 'भारतीय रेल', brandFont: 'dev', brandCol: '#2c2f34',
    base: '#f0efe9', red: '#c82b2e', low: '#363a40', arms: 'yellow', note: 'Number and colours of 30033.',
  },
  gzbp5: {
    name: 'Ghaziabad (GZB) "P-5 Navjagaran"', number: '30012', shed: 'गाजियाबाद', brand: 'भारतीय रेल', brandFont: 'dev', brandCol: '#2c2f34', named: 'नवजागरण', namedFont: 'dev', p5: true,
    base: '#f3f3f0', red: '#cc242b', low: '#363a40', arms: 'stripe', note: 'Classic GZB "P-5" graphic variant.',
  },
};

const W = 1.576, NOSE = 8.66, BEAM = 8.36, y0 = 1.30, yTop = 4.02, SOLE = 1.666, EAVE = 3.57, RED = [[1.78, 2.025], [2.156, 2.41]], SLOPE = 0.47, DOOR = 5.85, sides = [-1, 1];
// Nose behind its foremost line: tucked under at the sill, upright past the sockets, leaning back at the windows, then the sloping cab roof.
const rake = (y) => {
  if (y < 1.6) return 0.27 * ((1.6 - y) / 0.3) ** 2;
  if (y < 1.75) return 0;
  if (y < 2.1) return SLOPE * (y - 1.75) ** 2 / 0.7;
  if (y < 3.6) return 0.0823 + (y - 2.1) * SLOPE;
  const d = y - 3.6; return 0.7873 + d * SLOPE + 1.9 * Math.max(0, d - 0.02); // the cab roof falls to the windscreens as one plane
};
const rows = [];
for (let i = 0; i <= 24; i++) rows.push([y0 + (3.62 - y0) * (i / 24), W - 0.012 * Math.max(0, y0 + (3.62 - y0) * (i / 24) - 2.6)]);
rows.push([3.645, 1.54], [3.7, 1.45], [3.78, 1.33], [3.86, 1.2], [3.93, 1.05], [3.98, 0.92], [yTop, 0.78]); // sloping shoulders like a house roof
const ts = [0, 0.012, 0.025, 0.04, 0.055, 0.07, 0.085, 0.1, 0.12, 0.15, 0.3, 0.5, 0.7, 0.85, 0.88, 0.9, 0.915, 0.93, 0.945, 0.96, 0.975, 0.988, 1];
const SHAPE = { L2: NOSE, W2: W, y0, yTop, rc: 0.13, rf: 0.01, rake, rows, ts, x0: 6.3, x1: 7.9, pinch: 0.05, p0: 2.1, ph: 1.9, bow: 0.05 };

let A5 = null; // materials of this type, made once
function mats() {
  if (A5) return A5; const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const buffer = canvasTex(256, 256, (g, w) => { const r = rng(7); g.fillStyle = '#313134'; g.fillRect(0, 0, w, w); const v = g.createRadialGradient(128, 128, 40, 128, 128, 128); v.addColorStop(0, 'rgba(38,38,42,.75)'); v.addColorStop(0.8, 'rgba(48,44,42,.4)'); v.addColorStop(0.95, 'rgba(84,66,54,.7)'); v.addColorStop(1, 'rgba(112,86,66,.85)'); g.fillStyle = v; g.fillRect(0, 0, w, w); for (let i = 0; i < 300; i++) { g.fillStyle = ['rgba(112,82,60,.38)', 'rgba(24,24,27,.5)', 'rgba(150,140,130,.3)'][i % 3]; const a = r() * 7, d = Math.sqrt(r()) * 126; g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 1 + r() * 4, 1 + r() * 2, a, 0, 7); g.fill(); } });
  const hose = canvasTex(16, 16, (g) => { g.fillStyle = '#2b2c2f'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 6, 16); g.fillStyle = '#505257'; g.fillRect(9, 0, 3, 16); }); hose.wrapS = hose.wrapT = THREE.RepeatWrapping; hose.repeat.set(26, 1);
  const lamp = canvasTex(128, 128, (g, w) => { const v = g.createRadialGradient(64, 58, 4, 64, 64, 64); v.addColorStop(0, '#ffffff'); v.addColorStop(0.35, '#d9dedf'); v.addColorStop(0.8, '#8f979a'); v.addColorStop(1, '#5c6366'); g.fillStyle = v; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(70,78,82,.35)'; g.lineWidth = 2; for (let i = 4; i < w; i += 9) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.stroke(); } });
  const glass = canvasTex(256, 192, (g, w, h) => { g.fillStyle = '#27343a'; g.fillRect(0, 0, w, h); g.fillStyle = '#3d4f56'; g.beginPath(); g.moveTo(w * 0.26, 0); g.lineTo(w * 0.8, 0); g.lineTo(w * 0.84, h); g.lineTo(w * 0.3, h); g.fill(); g.strokeStyle = 'rgba(60,80,86,.4)'; g.lineWidth = 5; for (const x of [0.36, 0.47, 0.6, 0.72]) { g.beginPath(); g.moveTo(w * x, 0); g.lineTo(w * (x + 0.03), h); g.stroke(); } const v = g.createLinearGradient(0, 0, w, h); v.addColorStop(0, 'rgba(230,242,246,.35)'); v.addColorStop(0.4, 'rgba(230,242,246,0)'); v.addColorStop(1, 'rgba(10,18,22,.35)'); g.fillStyle = v; g.fillRect(0, 0, w, h); });
  A5 = {
    // running gear under its brown dust, a lighter shade for boxes; vertex colours carry shadow (soil)
    paint: oneSided(std({ color: 0x675b49, roughness: 0.82, metalness: 0.04, vertexColors: true })), pale: std({ color: 0x7a6d58, roughness: 0.8, metalness: 0.04, vertexColors: true }), wheel: std({ color: 0x3f382f, roughness: 0.75, metalness: 0.2 }), rim: std({ color: 0x8f7f68, roughness: 0.45, metalness: 0.45 }),
    front: std({ color: 0x3c3f44, roughness: 0.72, metalness: 0.15 }), rust: std({ color: 0x413b3a, roughness: 0.8, metalness: 0.25 }), roof: std({ color: 0x8d9093, roughness: 0.6, metalness: 0.25 }), steel: std({ color: 0x9d9c98, roughness: 0.5, metalness: 0.45 }), cream: std({ color: 0xcfc7b8, roughness: 0.55 }), copper: std({ color: 0xc0623a, roughness: 0.4, metalness: 0.5 }), lead: std({ color: 0xe05a22, roughness: 0.5 }), cock: std({ color: 0xe0b01c, roughness: 0.45 }),
    buffer: std({ map: buffer, roughness: 0.75, metalness: 0.2 }), hose: std({ map: hose, roughness: 0.7 }), lamp: std({ map: lamp, roughness: 0.15, metalness: 0.25 }), glass: std({ map: glass, roughness: 0.1, metalness: 0.15 }), bronze: std({ color: 0x6f6654, roughness: 0.6, metalness: 0.35 }),
  };
  return A5;
}
// rust specks and running stains of an engine in service
function wear(g, w, h, Y, n, seed, k = 1) {
  const r = rng(seed); for (let i = 0; i < n; i++) { const y = 1.68 + r() * 1.88; g.fillStyle = r() < 0.7 ? 'rgba(120,84,52,.45)' : 'rgba(70,62,56,.4)'; g.beginPath(); g.arc(r() * w, Y(y), (0.5 + r() * 1.2) * k, 0, 7); g.fill(); }
  for (let i = 0; i < n / 14; i++) { const x = r() * w, y = 2.5 + r() * 1.05, l = 0.15 + r() * 0.5, v = g.createLinearGradient(0, Y(y), 0, Y(y - l)); v.addColorStop(0, 'rgba(140,108,72,.22)'); v.addColorStop(1, 'rgba(140,108,72,0)'); g.fillStyle = v; g.fillRect(x, Y(y), (1 + r() * 3) * k, Y(y - l) - Y(y)); }
  const d = g.createLinearGradient(0, Y(2.05), 0, Y(1.666)); d.addColorStop(0, 'rgba(120,98,66,0)'); d.addColorStop(1, 'rgba(120,98,66,.26)'); g.fillStyle = d; g.fillRect(0, Y(2.05), w, Y(1.666) - Y(2.05)); const s = g.createLinearGradient(0, Y(1.62), 0, Y(1.3)); s.addColorStop(0, 'rgba(120,98,66,0)'); s.addColorStop(1, 'rgba(120,98,66,.35)'); g.fillStyle = s; g.fillRect(0, Y(1.62), w, Y(1.3) - Y(1.62));
}

export function buildWAP5(liveryId = 'gzb30022') {
  const lv = WAP5_LIVERIES[liveryId] || WAP5_LIVERIES.gzb30022, X = locoMats(), A = mats();
  const { shell, cap, back, fx, hwAt, skin, flank, fitter } = bentLoco(SHAPE);
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const stripes = [[y0, SOLE, lv.low], [SOLE, SOLE + 0.01, '#23262b'], ...RED.map(([a, c]) => [a, c, lv.red]), [EAVE, yTop, '#8f9294']];
  const roofWear = (g, w, Y, k) => { const r = rng(11); g.fillStyle = 'rgba(50,54,60,.5)'; g.fillRect(0, Y(EAVE) - 1, w, 2); g.fillRect(0, Y(3.68), w, 2 * k); for (let i = 0; i < 260; i++) { g.fillStyle = i % 3 ? 'rgba(60,60,62,.22)' : 'rgba(200,205,212,.2)'; g.fillRect(r() * w, Y(EAVE + r() * 0.44), (2 + r() * 16) * k, (1 + r() * 2) * k); } };
  const sidePaint = liveryMaterial(y0, yTop, (g, w, h, Y) => { bands(g, w, Y, lv.base, stripes); wear(g, w, h, Y, 1100, 3); roofWear(g, w, Y, 1); wornRoof(g, w, Y, EAVE, yTop, 17); }, { rough: 0.5, clearcoat: 0.25 });
  const endPaint = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, stripes); const Z = (z) => w * (0.5 - z / (2 * W)); wear(g, w, h, Y, 420, 5, 1.6); roofWear(g, w, Y, 2);
    g.fillStyle = '#f5f3ee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 800 78px ${FONT.bar}`; g.fillText('WAP-5', Z(0.605), Y(2.283)); g.fillText(lv.number, Z(-0.585), Y(2.283)); g.font = `700 62px ${FONT.dev}`; g.fillText(lv.shed, Z(0), Y(1.49));
  }, { w: 1024, h: 1024, rough: 0.5, clearcoat: 0.25 });
  for (const [geo, m] of [[shell, sidePaint], [cap, endPaint], [back, endPaint]]) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; body.add(o); }
  for (const s of sides) body.add(cabEnd(s, { skin, flank, hwAt, fitter, X, A, lv }));

  const b = new Batch(), P = A.paint, Q = A.pale;
  b.add(box(15.6, 0.14, 2.9), P, 0, 1.235, 0);
  for (const s of sides) {
    const z = s * W, ry = s > 0 ? 0 : PI; b.add(box(14.4, 0.02, 0.03), A.roof, 0, 3.66, s * (hwAt(3.66) + 0.008));
    // intakes: weathered bronze frames round fine mesh
    const intake = (x, y, w, h, split) => { const f = 0.075; b.add(frameGeo(w, h, 0.05, f, 0.05), A.bronze, x, y, z - (s > 0 ? 0.02 : 0.03)); b.add(frameGeo(w - f, h - f, 0.03, 0.028, 0.03), A.steel, x, y, z - (s > 0 ? 0.0 : 0.03)); b.add(sheet(w - 2 * f, h - 2 * f, 0.07), X.mesh, x, y, z + s * 0.012, 0, ry); b.add(box(w - 2 * f, 0.024, 0.02), A.steel, x, y, z + s * 0.022); if (split) b.add(box(0.024, h - 2 * f, 0.02), A.steel, x, y, z + s * 0.022); for (let k = 0; k <= 5; k++) for (const q of sides) b.add(cyl(0.012, 0.012, 6), A.steel, x + q * (w / 2 - 0.03), y - h / 2 + 0.07 + k * (h - 0.14) / 5, z + s * 0.035, PI / 2); };
    intake(1.17, 2.985, 0.72, 1.0, false); if (!lv.p5) intake(-4.52, 2.91, 1.34, 1.11, true);
    // pipes over the transformer, then what hangs under the floor: valve panel, tank with its slanting straps, battery box
    for (const [y, r] of [[1.17, 0.03], [1.09, 0.03]]) b.add(cyl(r, 3.0, 8), P, -0.35, y, s * 1.4, 0, 0, PI / 2); for (const x of [-1.8, -1.2, -0.2, 0.75, 1.1]) b.add(box(0.06, 0.18, 0.06), P, x, 1.13, s * 1.4); for (const x of [1.72, -2.25]) b.add(box(0.16, 0.36, 0.12), P, x, 1.12, s * 1.36);
    b.add(extrude([[-1.55, 1.05], [1.05, 1.05], [0.62, 0.84], [-1.12, 0.84]], 0.05, 0.004), Q, 0, 0, s * 1.34 - 0.025); b.add(box(1.66, 0.66, 0.4), P, 0.0, 0.53, s * 1.08); for (const x of [0.38, -0.42]) { b.add(box(0.1, 0.66, 0.05), Q, x, 0.52, s * 1.3, 0, 0, -0.24); b.add(box(0.22, 0.07, 0.07), Q, x + 0.09, 0.82, s * 1.3); } for (const [x, y] of [[-0.72, 0.26], [0.72, 0.26], [0, 0.42], [0, 0.72]]) b.add(cyl(0.022, 0.014, 8), A.steel, x, y, s * 1.285, PI / 2);
    b.add(box(0.98, 0.62, 0.5), Q, -1.76, 0.6, s * 1.08); b.add(box(1.06, 0.7, 0.4), P, -1.76, 0.58, s * 1.0); for (let i = 0; i < 4; i++) for (const y of [0.35, 0.86]) b.add(cyl(0.018, 0.014, 6), A.steel, -2.18 + i * 0.28, y, s * 1.335, PI / 2); for (const x of [-1.5, -2.0]) b.add(tubeAlong([new V3(x - 0.08, 0.9, s * 1.2), new V3(x - 0.05, 0.98, s * 1.2), new V3(x + 0.05, 0.98, s * 1.2), new V3(x + 0.08, 0.9, s * 1.2)], 0.014, 8, 5), P);
    b.add(box(1.0, 0.62, 0.36), P, 1.5, 0.55, s * 1.02); b.add(box(0.22, 0.68, 0.14), Q, 1.0, 0.68, s * 1.24); b.add(cyl(0.016, 0.42, 6), P, 1.0, 0.5, s * 1.33); b.add(box(0.26, 0.2, 0.18), Q, 1.56, 0.74, s * 1.28); b.add(cyl(0.05, 0.4, 10), Q, 1.56, 0.74, s * 1.3, 0, 0, PI / 2); b.add(box(0.28, 0.22, 0.16), Q, 1.32, 0.42, s * 1.26); b.add(cyl(0.07, 0.3, 12), Q, 1.64, 0.45, s * 1.26, 0, 0, PI / 2); b.add(cyl(0.09, 0.05, 12), P, 1.82, 0.45, s * 1.26, 0, 0, PI / 2); b.add(tubeAlong([new V3(1.72, 0.74, s * 1.3), new V3(1.92, 0.76, s * 1.3), new V3(1.96, 0.5, s * 1.28), new V3(1.86, 0.45, s * 1.26)], 0.014, 12, 5), P);
  }
  b.add(box(4.6, 0.84, 1.9), M.black, -0.1, 0.74, 0);

  // roof: joints, lifting clamps, copper bus bar over brown posts, breaker, grille, hatches
  const R = yTop, clampX = [6.1, 4.77, 2.73, 0.61, -1.5, -2.96, -4.97, -6.3];
  for (const x of [6.1, 2.73, 0.61, -1.5, -2.96, -6.3]) { b.add(box(0.014, 0.008, 1.9), M.black, x, R + 0.003, 0); for (const s of sides) b.add(box(0.014, 0.008, 0.72), M.black, x, 3.858, s * 1.215, s * 0.55); }
  for (const x of clampX) for (const s of sides) { b.add(box(0.13, 0.03, 0.26), A.roof, x, R - 0.085, s * 1.06, s * 0.5); b.add(box(0.05, 0.07, 0.17), A.steel, x, R - 0.05, s * 1.06, s * 0.5); b.add(cyl(0.022, 0.09, 8), A.steel, x, R - 0.01, s * 1.0, 0, 0, PI / 2); }
  const post = (x, z, h, r, n) => { b.add(insulatorGeo(h, n, r * 0.55, r, 16), X.porcelain, x, R + 0.03, z); b.add(box(r * 2.6, 0.03, r * 3.4), A.roof, x, R + 0.015, z); b.add(cyl(r * 0.45, 0.05, 10), A.steel, x, R + h + 0.05, z); };
  post(0.97, 0, 0.5, 0.13, 6); post(-0.63, 0, 0.36, 0.2, 6); post(-1.2, 0, 0.38, 0.21, 6);
  b.add(tubeAlong([new V3(2.52, R + 0.12, 0), new V3(2.3, R + 0.13, 0), new V3(2.24, R + 0.27, 0), new V3(1.9, R + 0.3, 0), new V3(0.97, R + 0.33, 0.02), new V3(-0.4, R + 0.44, 0), new V3(-0.6, R + 0.43, 0), new V3(-0.63, R + 0.36, 0)], 0.018, 60, 7), A.copper);
  for (const x of [2.7, -2.92]) { b.add(box(0.42, 0.04, 0.5), A.roof, x, R + 0.02, 0); b.add(box(0.34, 0.13, 0.34), A.steel, x, R + 0.1, 0); for (const c of sides) for (const d of sides) b.add(cyl(0.013, 0.01, 6), M.dark, x + c * 0.13, R + 0.17, d * 0.13); } b.add(cyl(0.016, 0.3, 7), A.copper, -2.6, R + 0.1, 0, 0, 0, PI / 2);
  b.add(box(0.98, 0.1, 0.66), A.steel, -2.05, R + 0.05, 0); { const g = sheet(0.84, 0.52, 0.08); b.add(g, X.mesh, -2.05, R + 0.108, 0, -PI / 2); }
  for (const [x, z, w, d] of [[1.75, 0.5, 0.96, 0.56], [1.75, -0.86, 0.92, 0.4]]) { b.add(box(w, 0.03, d), A.steel, x, R + (Math.abs(z) > 0.8 ? -0.03 : 0.012), z, z < -0.8 ? -0.33 : 0); for (const c of [-1, 0, 1]) for (const q of sides) b.add(cyl(0.016, 0.014, 6), M.dark, x + c * (w / 2 - 0.05), R + (z < -0.8 ? 0.012 : 0.03), z + q * (d / 2 - 0.05)); }
  // orange flexible leads from the pantograph foot down to the roof box
  for (const e of sides) for (const d of [0, 0.1]) b.add(tubeAlong([new V3(e * (3.55 + d), R + 0.42, 0.42), new V3(e * (3.25 + d), R + 0.47, 0.36), new V3(e * (3.05 + d * 0.5), R + 0.36, 0.2), new V3(e * (2.98 + d * 0.5), R + 0.14, 0.06)], 0.02, 20, 7), A.lead);
  for (const e of sides) { b.add(box(0.5, 0.05, 0.5), A.roof, e * 5.5, R + 0.025, 0); b.add(box(0.42, 0.24, 0.42), A.steel, e * 5.5, R + 0.16, 0); }
  b.build(body);

  // lettering
  const T = (t, col, h, f, px = 100, st = '700') => textDecal(t, `${st} ${px}px ${f}`, col, h);
  if (lv.p5) { sideDecal(body, decal(1500, 700, (c, w, h) => { c.fillStyle = '#33363b'; c.font = `700 760px ${FONT.bar}`; c.textAlign = 'center'; c.fillText('P-5', w / 2, h * 0.9); }, 1.15), -4.3, 2.9, W); }
  sideDecal(body, lv.brandFont === 'dev' ? T(lv.brand, lv.brandCol, 1.02, FONT.dev, 190, '800') : T(lv.brand, lv.brandCol, 0.78, FONT.bar, 170, '800'), -1.3, 3.0, W - 0.004);
  if (lv.named) sideDecal(body, T(lv.named, '#c8202a', 0.42, lv.namedFont === 'dev' ? FONT.dev : FONT.bar, 110, '800'), 3.55, 3.0, W - 0.004);
  sideDecal(body, T(lv.shed, '#f1f0ec', 0.26, FONT.dev), -0.2, 1.49, W);
  if (lv.banner) sideDecal(body, decal(700, 400, (g, w, h) => { // ribbon
    g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = '#27365e'; const line = (p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    for (const s of [0, 1]) { const f = (x) => (s ? w - x : x); line([[f(128), 262], [f(10), 236], [f(66), 128], [f(24), 10], [f(130), 58], [f(206), 48], [f(210), 78], [f(128), 72]].map((q) => q)); }
    g.beginPath(); g.moveTo(128, 66); g.quadraticCurveTo(350, 118, w - 128, 66); g.lineTo(w - 128, 334); g.quadraticCurveTo(350, 392, 128, 334); g.closePath(); g.fillStyle = lv.base; g.fill(); g.stroke();
    g.fillStyle = '#d3222a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 66px ${FONT.dev}`; g.fillText('विद्युत', w / 2, 148); g.font = `800 58px ${FONT.dev}`; g.fillText('के गौरवपूर्ण वर्ष', w / 2, 230); g.font = `800 52px ${FONT.dev}`; g.fillText('1950 से', w / 2, 308);
  }, 0.88), 3.72, 3.02, W - 0.004);

  // silver single-arm pantographs, pan heads towards the middle of the roof, black horns
  const arm = lv.arms ? M[lv.arms] : A.steel, pOpts = { armMat: arm, headMat: M.dark, hornMat: M.black, insulMat: X.porcelain, insulR: 0.115, insulH: 0.24 };
  const low = lowRoof(y0, yTop), pan = { ...pOpts, insulH: 0.17, fold: 0.2 }, pF = makePantograph(low(yTop) + 0.02, pan); pF.group.position.x = 4.35;
  const pR = makePantograph(low(yTop) + 0.02, pan); pR.group.position.x = -4.35; pR.group.rotation.y = PI; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  const bogies = [{ ...bogie(1, A), x: 5.1 }, { ...bogie(-1, A), x: -5.1 }];
  const v = makeVehicle({ group, body, bogies, length: 18.162, mass: 78, kind: 'loco', pantos: [pF, pR], name: 'WAP-5', cab: { x: 6.96, y: 3.16, z: -0.68, pitch: -0.16, yaw: -0.12, fov: 66 } });
  soil(group, [A.paint, A.pale], [0.92, 0.84, 0.74], 8.0);
  v.headlight = { x: 8.55, y: 2.25 }; v.cabKit = () => buildWAP5Cab({ fx, slope: SLOPE, number: lv.number }); // interior, built for the train the player drives
  v.decals = collectDecals(body);
  return settle(v, low);
}

// Two-axle bogie: frame dipping in the middle, axle boxes between paired coil springs, traction links, dampers.
function bogie(end, A) {
  const g = new THREE.Group(), b = new Batch(), P = A.paint, Q = A.pale, RW = 0.546, axles = [-1.4, 1.4];
  const side = extrude([[-2.54, 1.12], [-0.87, 1.12], [-0.53, 0.98], [0.53, 0.98], [0.87, 1.12], [2.54, 1.12], [2.54, 0.82], [0.74, 0.82], [0.46, 0.63], [-0.46, 0.63], [-0.74, 0.82], [-2.54, 0.82]], 0.17, 0.014), coil = springGeo(0.1, 0.3, 3.2, 0.03), dome = new THREE.SphereGeometry(0.06, 10, 8);
  for (const s of sides) {
    const z = s * 1.2, back = s > 0 ? 0 : PI; b.add(side, P, 0, 0, z - 0.085);
    for (const e of sides) { b.add(box(0.05, 0.38, 0.24), Q, e * 2.54, 0.97, z); b.add(box(0.16, 0.42, 0.1), P, e * 2.46, 0.62, z); b.add(cyl(0.02, 0.4, 6), P, e * 2.4, 0.34, z - s * 0.08, 0, 0, e * 0.3); }
    b.add(cyl(0.07, 0.02, 16), P, 0.35, 0.94, z + s * 0.1, PI / 2); b.add(cyl(0.045, 0.026, 14), M.dark, 0.35, 0.94, z + s * 0.1, PI / 2);
    for (const ax of axles) {
      b.add(new THREE.RingGeometry(0.455, 0.546, 44), A.rim, ax, RW, s * 0.92, 0, back); b.add(new THREE.RingGeometry(0.17, 0.462, 40), A.wheel, ax, RW, s * 0.905, 0, back);
      b.add(box(0.36, 0.3, 0.3), P, ax, 0.55, s * 1.1); b.add(cyl(0.15, 0.09, 18), Q, ax, RW, s * 1.28, PI / 2); b.add(cyl(0.085, 0.03, 14), P, ax, RW, s * 1.335, PI / 2); for (let i = 0; i < 6; i++) b.add(cyl(0.014, 0.012, 6), A.steel, ax + Math.cos(i * PI / 3) * 0.118, RW + Math.sin(i * PI / 3) * 0.118, s * 1.33, PI / 2);
      for (const d of sides) { b.add(coil, Q, ax + d * 0.32, 0.665, s * 1.2); b.add(cyl(0.13, 0.03, 14), P, ax + d * 0.32, 0.5, s * 1.2); b.add(box(0.2, 0.05, 0.2), P, ax + d * 0.24, 0.48, s * 1.2); }
      b.add(box(0.17, 0.46, 0.08), Q, ax, 0.93, s * 1.33); b.add(box(0.5, 0.07, 0.14), P, ax, 1.1, s * 1.33); b.add(box(0.34, 0.05, 0.12), Q, ax, 0.9, s * 1.34); for (const d of sides) { b.add(cyl(0.022, 0.05, 8), A.steel, ax + d * 0.2, 1.14, s * 1.33); b.add(box(0.04, 0.24, 0.05), P, ax + d * 0.13, 0.78, s * 1.34); }
    }
    // links under the dip, dampers, brake rigging
    for (const x of [-0.56, 0.56]) { b.add(box(0.12, 0.34, 0.1), P, x, 0.5, z); b.add(dome, Q, x, 0.34, z + s * 0.03); } b.add(cyl(0.035, 1.1, 10), Q, 0, 0.34, z + s * 0.03, 0, 0, PI / 2); b.add(box(1.0, 0.26, 0.5), M.black, 0, 0.48, s * 0.86);
    b.rod(new V3(-0.12, 0.72, s * 1.36), new V3(-0.12, 1.0, s * 1.36), 0.055, Q, 12); b.rod(new V3(-0.12, 0.96, s * 1.36), new V3(-0.12, 1.24, s * 1.36), 0.035, A.steel, 8); b.add(box(0.36, 0.12, 0.12), P, -0.12, 1.22, s * 1.34); b.add(cyl(0.08, 0.1, 12), Q, -0.12, 1.1, s * 1.34, PI / 2); b.add(tubeAlong([new V3(-0.4, 1.16, s * 1.33), new V3(-0.46, 0.98, s * 1.37), new V3(-0.36, 0.84, s * 1.36), new V3(-0.24, 0.92, s * 1.34)], 0.014, 14, 5), P); b.rod(new V3(0.9, 1.0, s * 1.33), new V3(0.1, 1.17, s * 1.35), 0.03, P, 8);
    b.add(box(5.0, 0.8, 0.02), M.black, 0, 0.72, s * 0.7);
  }
  for (const x of [-0.75, 0.75]) b.add(box(0.3, 0.24, 2.1), P, x, 0.86, 0); for (const x of [-2.45, 2.45]) b.add(box(0.12, 0.2, 2.3), P, x, 0.92, 0); for (const ax of axles) b.add(cyl(0.3, 1.0, 18), M.dark, ax - Math.sign(ax) * 0.55, 0.62, 0, PI / 2);
  b.add(box(0.05, 0.3, 1.9), P, end * 2.5, 0.34, 0);
  return finishBogie(g, b, axles, RW, { webDisc: true });
}

// One end of the locomotive; the rear end is the same thing turned round.
function cabEnd(sign, { skin, flank, hwAt, fitter, X, A, lv }) {
  const g = new THREE.Group(); if (sign < 0) g.rotation.y = PI; const b = new Batch(), front = sign > 0, { lay, hug } = fitter(b), S = (y, z, gap) => skin(y, z, gap), rod = (a, c, r, m, n = 6) => b.rod(a, c, r, m, n), flat = (r, t, n = 20) => cyl(r, t, n).rotateZ(PI / 2), disc = (r, n = 24) => new THREE.CircleGeometry(r, n).rotateY(PI / 2);

  // windscreens deep in black rubber behind their cages, with clamps, wipers and the drip strip above
  for (const c of [0.6, -0.6]) {
    const cy = 3.183, w = 0.98, h = 0.76; lay(panel(w, h, 0.12).rotateY(PI / 2), M.rubber, cy, c, 0.014); lay(frameGeo(w, h, 0.12, 0.045, 0.03).rotateY(PI / 2), A.rust, cy, c, 0.012); lay(panel(0.88, 0.66, 0.08).rotateY(PI / 2), A.glass, cy, c, 0.022);
    const pts = [], r = 0.15, cw = 1.04, ch = 0.8; for (let k = 0; k <= 28; k++) { const q = Math.floor(k / 7) % 4, a = (k % 7) / 7 * PI / 2 + q * PI / 2, sx = [1, -1, -1, 1][q], sy = [1, 1, -1, -1][q]; pts.push(S(cy + 0.015 + sy * (ch / 2 - r) + Math.sin(a) * r, c + sx * (cw / 2 - r) + Math.cos(a) * r, 0.115)); } for (let i = 1; i < pts.length; i++) rod(pts[i - 1], pts[i], 0.012, M.black);
    for (let i = 1; i < 18; i++) { const z = c - cw / 2 + i * cw / 18, e = i < 3 || i > 15 ? 0.07 : 0; rod(S(cy - 0.38 + e, z, 0.115), S(cy + 0.41 - e, z, 0.115), 0.0055, M.black, 4); }
    for (const y of [3.4, 2.94]) for (const d of sides) { lay(box(0.05, 0.07, 0.1), A.cream, y, c + d * 0.545, 0.06); lay(box(0.03, 0.05, 0.05), A.cream, y, c + d * 0.545, 0.1); }
    const pv = S(2.7, c + 0.0, 0.07), kn = S(3.25, c - 0.3, 0.16); lay(flat(0.045, 0.08), M.black, 2.7, c, 0.04); rod(pv, S(2.86, c - 0.09, 0.15), 0.019, M.black, 8); for (const d of [-0.018, 0.018]) rod(S(2.86, c - 0.09 + d, 0.15), S(3.25, c - 0.3 + d, 0.16), 0.0085, M.black); b.add(box(0.05, 0.05, 0.05), M.black, kn.x, kn.y, kn.z); rod(S(2.99, c - 0.315, 0.145), S(3.44, c - 0.315, 0.145), 0.012, M.rubber);
  }
  { const p = []; for (const [z, y] of [[1.19, 3.36], [1.18, 3.52], [1.1, 3.625], [0.95, 3.655], [0.5, 3.66], [0, 3.66], [-0.5, 3.66], [-0.95, 3.655], [-1.1, 3.625], [-1.18, 3.52], [-1.19, 3.36]]) p.push(S(y, z, 0.02)); b.add(tubeAlong(p, 0.016, 50, 6), A.cream); }
  for (const z of [1.02, 0.365, -0.345, -1.02]) lay(flat(0.024, 0.05, 12), A.steel, 2.597, z, 0.02);
  // lamps sunk in black boxes: twin headlight, marker over tail lamp at both sides
  const cy = 2.243; lay(box(0.02, 0.34, 0.52, 1, 2, 4), M.black, cy, 0, 0.006); lay(box(0.03, 0.28, 0.46, 1, 2, 4), A.bronze, cy - 0.005, 0, 0.016);
  for (const z of [-0.115, 0.115]) { lay(new THREE.TorusGeometry(0.104, 0.013, 8, 28).rotateY(PI / 2), A.steel, cy, z, 0.045); lay(disc(0.1), front ? A.lamp : X.clear, cy, z, 0.044); if (front) lay(disc(0.062, 18), M.lens, cy, z, 0.05); for (const y of [-0.125, 0.125]) lay(flat(0.014, 0.02, 8), A.steel, cy + y, z, 0.04); }
  for (const z of [1.02, -1.02]) { const y = 2.208; lay(box(0.02, 0.42, 0.21, 1, 4, 1), M.black, y, z, 0.006); lay(panel(0.165, 0.37, 0.03).rotateY(PI / 2), A.bronze, y, z, 0.03); for (const d of sides) { lay(new THREE.TorusGeometry(0.06, 0.011, 8, 22).rotateY(PI / 2), A.steel, y + d * 0.09, z, 0.036); lay(disc(0.056, 18), d > 0 ? (front ? M.lens : X.clear) : front ? X.redLens : M.lensRed, y + d * 0.09, z, 0.04); } }
  lay(box(0.06, 0.14, 0.13), A.steel, 1.975, 0, 0.03); lay(flat(0.012, 0.02, 8), M.dark, 1.925, 0, 0.065);
  // jumper sockets hanging in their U-shaped handles
  for (const z of [0.63, -0.63]) { lay(box(0.03, 0.12, 0.21), A.steel, 1.835, z, 0.018); for (const d of sides) for (const y of [1.87, 1.805]) lay(flat(0.018, 0.02, 8), M.dark, y, z + d * 0.07, 0.04); const c = S(1.72, z, 0.08); b.add(cyl(0.07, 0.13, 18), A.steel, c.x, c.y, c.z, 0, 0, PI / 2); b.add(cyl(0.052, 0.02, 16), M.midGrey, c.x + 0.07, c.y, c.z, 0, 0, PI / 2); b.add(box(0.03, 0.07, 0.03), A.steel, c.x + 0.05, c.y + 0.08, c.z); for (const d of sides) rod(S(1.74, z + d * 0.105, 0.05), S(1.54, z + d * 0.105, 0.09), 0.014, A.cream); rod(S(1.54, z - 0.115, 0.09), S(1.54, z + 0.115, 0.09), 0.014, A.cream); }

  // buffer beam, dusty side cheeks, dark guard plate with its lattice window
  const F = A.front; b.add(box(0.7, 0.5, 2.86), F, BEAM - 0.36, 1.07, 0); b.add(box(0.04, 0.42, 2.7), F, BEAM, 1.08, 0); for (const s of sides) { b.add(box(0.98, 0.9, 0.05), A.paint, 7.72, 0.85, s * 1.47); b.add(extrude([[7.23, 0.42], [8.21, 0.42], [8.21, 0.18], [8.05, 0.18]], 0.05, 0), A.paint, 0, 0, s * 1.47 - 0.025); for (let k = 0; k < 2; k++) b.add(box(0.08, 0.035, 0.012), M.black, 7.62 + k * 0.2, 0.83, s * 1.502); b.add(box(0.035, 0.15, 0.03), F, 7.48, 0.83, s * 1.505); b.add(box(0.16, 0.36, 0.14), F, BEAM - 0.1, 1.1, s * 1.35); }
  { const o = new THREE.Shape([[-1.49, 0.87], [1.49, 0.87], [1.49, 0.34], [1.3, 0.165], [-1.3, 0.165], [-1.49, 0.34]].map(([x, y]) => new THREE.Vector2(x, y))), h = new THREE.Path([[-1.27, 0.76], [-1.27, 0.235], [1.27, 0.235], [1.27, 0.76]].map(([x, y]) => new THREE.Vector2(x, y))); o.holes.push(h); b.add(new THREE.ExtrudeGeometry(o, { depth: 0.05, bevelEnabled: false }).rotateY(PI / 2), F, BEAM + 0.02, 0, 0); }
  for (const s of sides) { b.add(box(0.5, 0.66, 0.05), F, BEAM - 0.2, 0.55, s * 1.46); b.add(box(0.05, 0.13, 0.05), A.rust, BEAM + 0.09, 0.25, s * 1.05); b.add(box(0.03, 0.2, 0.04), F, BEAM + 0.09, 0.8, s * 1.18); } b.add(box(0.03, 0.6, 2.6), M.black, BEAM - 0.32, 0.5, 0); b.add(box(0.5, 0.03, 2.5), F, BEAM - 0.2, 0.18, 0);
  for (let i = 0; i <= 17; i++) b.add(box(0.012, 0.56, 0.018), A.rust, BEAM + 0.05, 0.5, -1.27 + i * 2.54 / 17); for (const [y, w] of [[0.67, 2.7], [0.53, 2.56], [0.385, 2.56]]) b.add(box(0.03, 0.026, w), A.rust, BEAM + 0.075, y, 0); b.add(box(0.04, 0.28, 0.03), A.rust, BEAM + 0.09, 0.3, 0);
  // buffers with rusty heads
  for (const s of sides) { const z = s * 0.978, y = 1.105; b.add(box(0.04, 0.44, 0.42), F, BEAM + 0.03, y, z); for (const c of sides) b.add(cyl(0.022, 0.03, 8), A.rust, BEAM + 0.06, y + c * 0.17, z - s * 0.16, 0, 0, PI / 2); b.add(cyl(0.14, 0.34, 20), F, BEAM + 0.2, y, z, 0, 0, PI / 2); b.add(cyl(0.155, 0.05, 20), F, BEAM + 0.36, y, z, 0, 0, PI / 2); b.add(cyl(0.11, 0.3, 16), A.rust, BEAM + 0.5, y, z, 0, 0, PI / 2); b.add(cyl(0.13, 0.05, 28, 0.25), A.rust, BEAM + 0.655, y, z, 0, 0, -PI / 2); b.add(cyl(0.25, 0.04, 32), A.rust, BEAM + 0.695, y, z, 0, 0, PI / 2); b.add(disc(0.246, 32), A.buffer, BEAM + 0.718, y, z); b.add(box(0.05, 0.13, 0.26), F, BEAM + 0.05, 0.95, s * 0.58); }
  // coupler, shackle, ribbed hoses, yellow cock and red cap
  const K = A.rust; b.add(box(0.44, 0.22, 0.26), K, BEAM + 0.22, 1.05, 0); b.add(box(0.24, 0.32, 0.22), K, BEAM + 0.5, 1.06, 0.16); b.add(box(0.2, 0.12, 0.34), K, BEAM + 0.44, 1.24, -0.02); b.add(cyl(0.075, 0.36, 14), K, BEAM + 0.46, 1.06, -0.18); b.add(box(0.14, 0.1, 0.2), K, BEAM + 0.44, 0.9, -0.02); b.add(box(0.05, 0.2, 0.1), M.black, BEAM + 0.42, 1.05, 0.0); b.add(box(0.12, 0.24, 0.07), K, BEAM + 0.36, 1.0, -0.33); for (const z of [0.38, -0.32]) b.add(box(0.05, 0.42, 0.03), F, BEAM + 0.12, 1.16, z); b.add(box(0.06, 0.05, 1.0), F, BEAM + 0.1, 1.27, 0);
  b.add(box(0.07, 0.1, 0.2), K, BEAM + 0.17, 0.7, 0); b.add(tubeAlong([[0.68, 0.075], [0.5, 0.075], [0.42, 0.04], [0.405, 0], [0.42, -0.04], [0.5, -0.075], [0.68, -0.075]].map(([y, z]) => new V3(BEAM + 0.2, y, z)), 0.024, 24, 8), K);
  const hose = (p) => b.add(tubeAlong(p.map(([x, y, z]) => new V3(BEAM + x, y, z)), 0.032, 26, 9), A.hose), end = (x, y, z, m = A.steel) => { b.add(cyl(0.042, 0.08, 10), m, BEAM + x, y, z); };
  hose([[0.14, 1.0, 0.44], [0.2, 0.85, 0.47], [0.24, 0.6, 0.53], [0.2, 0.4, 0.58]]); hose([[0.2, 0.88, 0.25], [0.26, 0.74, 0.31], [0.28, 0.56, 0.42], [0.22, 0.4, 0.53]]); hose([[0.14, 1.0, -0.56], [0.22, 0.82, -0.61], [0.24, 0.6, -0.69], [0.2, 0.4, -0.76]]); end(0.14, 1.06, 0.43); b.add(box(0.05, 0.05, 0.2), A.steel, BEAM + 0.14, 1.14, 0.48); end(0.2, 0.9, 0.25); end(0.2, 0.37, 0.59); end(0.22, 0.37, 0.53); end(0.2, 0.36, -0.77);
  b.add(cyl(0.05, 0.11, 12), A.cock, BEAM + 0.14, 1.05, -0.55); b.add(cyl(0.032, 0.2, 10), A.cock, BEAM + 0.14, 1.07, -0.55, PI / 2); b.add(cyl(0.018, 0.16, 8), A.cock, BEAM + 0.14, 1.18, -0.57); b.add(cyl(0.03, 0.03, 12), A.cock, BEAM + 0.14, 1.27, -0.57, PI / 2); b.add(cyl(0.045, 0.1, 12), X.red, BEAM + 0.16, 0.9, -0.42, PI / 2); b.add(cyl(0.035, 0.09, 12), X.red, BEAM + 0.15, 0.95, -0.46); b.add(cyl(0.028, 0.06, 10), X.red, BEAM + 0.16, 0.89, -0.35, PI / 2);

  // cab roof: hooded lamp, two horns on one stand, lifting eyes
  b.add(box(0.16, 0.14, 0.2), A.roof, 6.98, yTop + 0.03, 0); b.add(cyl(0.11, 0.2, 18), M.dark, 7.0, yTop + 0.2, 0, 0, 0, PI / 2); b.add(cyl(0.088, 0.02, 18), M.black, 7.1, yTop + 0.2, 0, 0, 0, PI / 2); b.add(box(0.12, 0.02, 0.2), M.dark, 7.12, yTop + 0.31, 0);
  const bell = new THREE.LatheGeometry([[0.035, 0], [0.038, 0.12], [0.034, 0.3], [0.045, 0.42], [0.075, 0.5], [0.11, 0.54], [0.115, 0.55], [0.103, 0.548], [0.065, 0.48], [0.03, 0.38]].map(([r, h]) => new THREE.Vector2(r, h)), 20), rt = yTop;
  b.add(box(0.62, 0.05, 0.46), A.roof, 6.62, rt + 0.02, 0); for (const [z, x, y] of [[0.13, 6.44, 0.3], [-0.13, 6.36, 0.22]]) { b.add(bell, A.rust, x, rt + y, z, 0, 0, -PI / 2); b.add(cyl(0.055, 0.07, 12), A.rust, x, rt + y, z, 0, 0, PI / 2); b.add(cyl(0.034, 0.02, 12), M.black, x + 0.42, rt + y, z, 0, 0, PI / 2); for (const d of [0.06, 0.32]) b.add(box(0.06, y - 0.03, 0.07), A.rust, x + d, rt + y / 2, z); }
  for (const s of sides) { const e = new V3(6.55, rt - 0.03, s * 0.92); b.add(cyl(0.05, 0.03, 12), A.steel, e.x, e.y + 0.02, e.z); b.add(new THREE.TorusGeometry(0.035, 0.011, 6, 14), A.steel, e.x, e.y + 0.08, e.z); }

  // cab side: twin-pane window in an aluminium frame, door with sunk handles, grooved rail recesses, gutter, step
  const wx = 6.76, wy = 3.135, poly = (p, r) => { const h = new THREE.Shape(), n = p.length; for (let i = 0; i < n; i++) { const q = new THREE.Vector2(...p[i]), a = new THREE.Vector2(...p[(i + n - 1) % n]).sub(q).setLength(r).add(q), c = new THREE.Vector2(...p[(i + 1) % n]).sub(q).setLength(r).add(q); i ? h.lineTo(a.x, a.y) : h.moveTo(a.x, a.y); h.quadraticCurveTo(q.x, q.y, c.x, c.y); } h.closePath(); return h; };
  const outer = [[-0.45, -0.385], [0.48, -0.385], [0.24, 0.385], [-0.45, 0.385]], pa = [[-0.38, -0.32], [0.0, -0.32], [0.0, 0.32], [-0.38, 0.32]], pb = [[0.05, -0.32], [0.39, -0.32], [0.19, 0.32], [0.05, 0.32]], d0 = 1.68, d1 = 3.58, dw = 0.7;
  for (const s of sides) {
    hug(new THREE.ShapeGeometry(poly(outer, 0.1), 8), A.steel, s, wx, wy, 0.012); hug(new THREE.ShapeGeometry(poly([[-0.4, -0.34], [0.43, -0.34], [0.21, 0.34], [-0.4, 0.34]], 0.07), 8), M.rubber, s, wx, wy, 0.018); for (const p of [pa, pb]) hug(new THREE.ShapeGeometry(poly(p, 0.05), 8), M.glass, s, wx, wy, 0.026); hug(box(0.035, 0.68, 0.02), A.steel, s, wx + 0.025, wy, 0.03);
    const z = s * W, ry = s > 0 ? 0 : PI, x = DOOR; b.add(frameGeo(dw, d1 - d0, 0.07, 0.012, 0.012), M.midGrey, x, (d0 + d1) / 2, z - 0.006); b.add(panel(0.52, 0.74, 0.09), M.rubber, x, 3.1, z + s * 0.004, 0, ry); b.add(panel(0.45, 0.67, 0.07), M.glass, x, 3.1, z + s * 0.012, 0, ry);
    for (const y of [2.5, 1.87]) { b.add(box(0.19, 0.24, 0.012), A.cream, x + 0.2, y, z + s * 0.004); b.add(box(0.15, 0.2, 0.012), A.bronze, x + 0.2, y, z + s * 0.007); b.add(cyl(0.016, 0.05, 8), A.steel, x + 0.24, y + 0.03, z + s * 0.03, PI / 2); b.add(box(0.13, 0.022, 0.022), A.steel, x + 0.19, y + 0.02, z + s * 0.05, 0, 0, 0.25); }
    for (const c of sides) { const rx = x + c * 0.45; b.add(box(0.13, 1.36, 0.012), A.bronze, rx, 2.37, z + s * 0.004); for (const d of [-0.062, 0.062]) b.add(box(0.014, 1.36, 0.03), A.steel, rx + d, 2.37, z + s * 0.012); b.rod(new V3(rx, 1.72, z + s * 0.045), new V3(rx, 3.02, z + s * 0.045), 0.013, A.steel, 7); for (const y of [1.74, 3.0]) b.add(cyl(0.011, 0.05, 6), A.steel, rx, y, z + s * 0.02, PI / 2); }
    { const q = (px, y) => new V3(px, y, s * (flank(px, y) + 0.022)); b.add(tubeAlong([q(x - 0.42, 3.5), q(x - 0.4, 3.62), q(x - 0.3, 3.655), q(x + 0.4, 3.655), q(x + 1.0, 3.655), q(x + 1.32, 3.655), q(x + 1.44, 3.6), q(x + 1.48, 3.5)], 0.016, 44, 6), A.steel); }
    b.add(box(0.72, 0.03, 0.08), A.steel, x, 1.665, z + s * 0.03); b.add(box(0.62, 0.24, 0.014), A.front, x, 1.5, z + s * 0.004); b.add(box(0.52, 0.16, 0.014), M.black, x, 1.5, z + s * 0.009); b.add(box(0.54, 0.02, 0.05), A.steel, x, 1.4, z + s * 0.02);
  }
  b.build(g);
  sideDecal(g, textDecal('WAP-5  ' + lv.number, `italic 800 110px ${FONT.bar}`, '#f5f3ee', 0.245), 7.28, 2.28, W - 0.002); sideDecal(g, textDecal('CAB-' + (front ? '1' : '2'), `700 60px ${FONT.bar}`, '#d9d6cf', 0.11), 5.12, 1.57, W);
  return g;
}
