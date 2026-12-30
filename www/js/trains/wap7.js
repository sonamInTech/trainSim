// WAP-7 (CLW, Co-Co, 25 kV AC, 6,350 hp). Length over buffers 20,562 mm, width 3,152 mm, wheels 1,092 mm, axles 1,850 + 1,850 mm.
// Built from published dimensions and photographs of real engines, first of all 39342 of Vijayawada (rail level y = 0, middle x = 0,
// x towards cab 1, z to the right). skin(y, z) is the painted front, flank(x, y) the side: every fitting is laid on them.
// Driving cab: wapCab.js, the one the WAP-7HS has too.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, shapeFrom, extrude, springGeo, canvasTex, decal, textDecal, sideDecal, insulatorGeo, tubeAlong, lerp, clamp, rng, flagDraw, FONT } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { bentLoco } from '../lib/shell.js';
import { finishBogie, makePantograph, locoMats, sheet, soil } from './components.js';
import { makeVehicle, collectDecals, lowRoof, settle } from './vehicle.js';
import { buildWAPCab } from './wapCab.js';
import { wornRoof } from './roof.js';

const std = { base: '#f3f3ef', stripe: '#b80d22', cabStripe: '#c32a18', low: '#7b7f7d', hog: true };
export const WAP7_LIVERIES = {
  bza: { ...std, name: 'Vijayawada (BZA) · 39342', number: '39342', shed: 'BZA', zone: 'SCR', shedName: 'विजयवाड़ा', note: 'Number, lettering and colours after a photograph of 39342 at Vijayawada (Wikimedia Commons).' },
  gzb: { ...std, name: 'Ghaziabad (GZB) "P7" · 30201', number: '30201', shed: 'GZB', zone: 'NR', shedName: 'गाज़ियाबाद', p7: true, stripe: '#dd4a30', cabStripe: '#dd4a30', low: '#5d6166', hog: false, note: 'The first of its class, "Navkiran", with the P7 lettering of Ghaziabad.' },
  rpm: { ...std, name: 'Royapuram (RPM) · 39002', number: '39002', shed: 'RPM', zone: 'SR', shedName: 'रोयापुरम', note: 'Standard white with a red band.' },
  lgd: { ...std, name: 'Lallaguda (LGD) · 30306', number: '30306', shed: 'LGD', zone: 'SCR', shedName: 'लालागुडा', note: 'Standard white with a red band.' },
  tata: { ...std, name: 'Tatanagar (TATA) · 37269', number: '37269', shed: 'TATA', zone: 'SER', shedName: 'टाटानगर', note: 'Standard white with a red band.' },
};
const W = 1.576, L2 = 9.70, y0 = 1.28, yTop = 3.94, SOLE = 1.70, SLOPE = 0.36, sides = [-1, 1], DOOR = 8.14;
// distance of the nose behind its foremost line: the chin rolls under, the lower front stands, then it leans back to the cab roof
const rake = (y) => {
  if (y < 1.56) return 0.17 * ((1.56 - y) / 0.28) ** 2; if (y <= 1.7) return 0; if (y <= 2.2) return SLOPE * (y - 1.7) * (y - 1.7);
  if (y <= 3.62) return 0.09 + (y - 2.2) * SLOPE; const d = y - 3.62; return 0.6012 + d * SLOPE + 1.62 * Math.max(0, d - 0.02); // the cab roof falls to the windscreens as one plane
};
const rows = []; for (let i = 0; i <= 30; i++) { const y = y0 + (3.6 - y0) * i / 30; rows.push([y, W - 0.02 * Math.max(0, y - 2.6)]); }
rows.push([3.625, 1.535], [3.68, 1.44], [3.74, 1.335], [3.8, 1.23], [3.86, 1.12], [3.905, 1.0], [3.93, 0.88], [yTop, 0.78]); // sloping shoulders, a nearly level middle
const ts = [0, 0.012, 0.025, 0.04, 0.055, 0.07, 0.085, 0.1, 0.12, 0.16, 0.3, 0.5, 0.7, 0.84, 0.88, 0.9, 0.915, 0.93, 0.945, 0.96, 0.975, 0.988, 1];

let OWN = null; // materials of this type, made once
function mats() {
  if (OWN) return OWN; const m = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const rep = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  // paint of frames and boxes: khaki grey, dusty, with drips and chipped spots
  const grime = rep(canvasTex(256, 256, (g, w) => { const r = rng(77); g.fillStyle = '#e2e2dc'; g.fillRect(0, 0, w, w); const spot = (x, y, q, c, a) => { const v = g.createRadialGradient(x, y, 0, x, y, q); v.addColorStop(0, `rgba(${c},${a})`); v.addColorStop(1, `rgba(${c},0)`); g.fillStyle = v; g.fillRect(x - q, y - q, q * 2, q * 2); }; for (let i = 0; i < 90; i++) spot(r() * w, r() * w, 14 + r() * 40, r() < 0.6 ? '84,78,66' : '250,250,244', 0.05 + r() * 0.08); for (let i = 0; i < 260; i++) spot(r() * w, r() * w, 1 + r() * 2.5, '58,46,34', 0.25 + r() * 0.3); for (let i = 0; i < 30; i++) { const x = r() * w, y = r() * w * 0.5, l = 40 + r() * 90, v = g.createLinearGradient(0, y, 0, y + l); v.addColorStop(0, 'rgba(66,54,40,.16)'); v.addColorStop(1, 'rgba(66,54,40,0)'); g.fillStyle = v; g.fillRect(x, y, 1 + r() * 2.5, l); } }));
  const filter = rep(canvasTex(64, 64, (g, w) => { g.fillStyle = '#2c2a26'; g.fillRect(0, 0, w, w); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#4a463d' : '#1f1d1a'; g.fillRect(i * 4, 0, 3, w); } g.fillStyle = 'rgba(120,112,98,.25)'; for (let i = 0; i < 4; i++) g.fillRect(0, i * 16, w, 2); }));
  const louvre = rep(canvasTex(32, 128, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = g.createLinearGradient(0, i * 16, 0, i * 16 + 16); v.addColorStop(0, '#e6e5df'); v.addColorStop(0.42, '#b9b7af'); v.addColorStop(0.55, '#45433e'); v.addColorStop(1, '#2a2825'); g.fillStyle = v; g.fillRect(0, i * 16, w, 16); } }));
  const checker = rep(canvasTex(64, 64, (g, w) => { g.fillStyle = '#85867e'; g.fillRect(0, 0, w, w); g.strokeStyle = '#b5b6ad'; g.lineWidth = 4; for (const [x, y, d] of [[16, 16, 1], [48, 16, -1], [16, 48, -1], [48, 48, 1]]) { g.beginPath(); g.moveTo(x - 9, y - 9 * d); g.lineTo(x + 9, y + 9 * d); g.stroke(); } }));
  return (OWN = {
    frame: m({ color: 0x73746f, map: grime, roughness: 0.82, metalness: 0.08, vertexColors: true }), pale: m({ color: 0x8d8e8a, map: grime, roughness: 0.75, metalness: 0.08, vertexColors: true }), iron: m({ color: 0x4d4b47, map: grime, roughness: 0.85, metalness: 0.2, vertexColors: true }),
    roof: m({ color: 0xa3abb2, map: grime, roughness: 0.6, metalness: 0.15 }), filter: m({ map: filter, roughness: 0.85 }), louvre: m({ map: louvre, roughness: 0.55 }), step: m({ map: checker, roughness: 0.6, metalness: 0.35 }),
    casing: m({ color: 0xc3c8cb, map: grime, roughness: 0.62, metalness: 0.12 }), cream: m({ color: 0xe3e1d8, roughness: 0.55 }), silver: m({ color: 0xb2b6b8, roughness: 0.42, metalness: 0.45 }), blue: m({ color: 0x173f9e, roughness: 0.42 }), amber: m({ color: 0xe07a10, emissive: 0x7a3000, emissiveIntensity: 0.5, roughness: 0.25 }), panto: m({ color: 0xe9a812, roughness: 0.45 }), flag: m({ color: 0xc8321f, roughness: 0.6 }), saffron: m({ color: 0xe8452a, roughness: 0.45 }), green: m({ color: 0x1c9a4b, roughness: 0.45 }), band: m({ color: 0xe9c22a, roughness: 0.5 }),
    grease: m({ roughness: 0.5, metalness: 0.2, map: canvasTex(256, 256, (g, w) => { const r = rng(5), c = w / 2; g.fillStyle = '#dedcd4'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(90,84,74,.2)'; for (let i = 0; i < 90; i++) { const a = r() * 7, d = r() * 118; g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 1 + r() * 5, 0, 7); g.fill(); } const blob = (k, col, ph) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * PI * 2, q = k * (1 + 0.09 * Math.sin(a * 3 + ph) + 0.05 * Math.sin(a * 5 + ph * 2) + 0.018 * Math.sin(a * 13)); g.lineTo(c + Math.cos(a) * q * 1.12, c + Math.sin(a) * q * 0.86); } g.fill(); }; blob(84, 'rgba(70,60,52,.55)', 1); blob(76, '#2f2c2b', 1.4); blob(40, '#3d3733', 3); }) }),
  });
}

// The WAG-9 is the same engine geared for goods trains: another coat of paint, dark running gear, no air-conditioner on the cab roof.
const coats = new Map();
function coat(lv) {
  if (!lv.wag && !lv.hs) return mats();
  if (!coats.has(lv)) { const A = mats(), dye = (m, c) => { const n = m.clone(); n.color.set(c); return n; };
    if (lv.hs) coats.set(lv, { ...A, hs: true, frame: dye(A.frame, 0x47494b), pale: dye(A.pale, 0x66686a), iron: dye(A.iron, 0x323335) }); else coats.set(lv, { ...A, ring: A.cream, cream: dye(A.cream, lv.trim || lv.base), frame: dye(A.frame, 0x55534f), pale: dye(A.pale, 0x6f6e69), iron: dye(A.iron, 0x3b3936), panto: dye(A.silver, 0x6c7175), louvre: A.louvre }); }
  return coats.get(lv);
}
export function buildWAP7(liveryId = 'bza') { return buildCoCo(WAP7_LIVERIES[liveryId] || WAP7_LIVERIES.bza, 'WAP-7'); }
export function buildCoCo(lv, type) {
  const X = locoMats(), A = coat(lv), P = A.frame, INK = lv.ink || '#23252b', S0 = lv.s0 || 2.165, S1 = lv.s1 || 2.435;
  const Sh = bentLoco({ L2, W2: W, y0, yTop, rc: 0.12, rf: 0.004, rake, rows, ts, x0: 8.0, x1: 9.25, pinch: 0.05, p0: 2.3, ph: 1.5, bow: 0.05 }), { shell, cap, back, fx, hwAt } = Sh;
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const dirtOver = (g, w, h, Y) => { const v = g.createLinearGradient(0, Y(2.15), 0, Y(SOLE)); v.addColorStop(0, 'rgba(126,110,84,0)'); v.addColorStop(1, 'rgba(126,110,84,.17)'); g.fillStyle = v; g.fillRect(0, Y(2.15), w, Y(SOLE) - Y(2.15)); const r = rng(39342); for (let i = 0; i < 70; i++) { const x = r() * w, y = 3.58 - r() * 0.2, l = 0.15 + r() * 0.8; const q = g.createLinearGradient(0, Y(y), 0, Y(y - l)); q.addColorStop(0, `rgba(92,86,76,${0.05 + r() * 0.09})`); q.addColorStop(1, 'rgba(92,86,76,0)'); g.fillStyle = q; g.fillRect(x, Y(y), 1 + r() * 3, Y(y - l) - Y(y)); } g.fillStyle = 'rgba(70,56,40,.16)'; for (let i = 0; i < 160; i++) g.fillRect(r() * w, Y(y0 + r() * 0.42), 2 + r() * 12, 1 + r() * 3); };
  const px = (w, x) => w * (0.5 + x / (2 * (fx(2.3) - 0.27))), sidePaint = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [[y0, SOLE, lv.low], [SOLE, SOLE + 0.012, '#565a55'], [S0, S1, lv.stripe], [3.585, 3.605, '#6d757d'], [3.605, yTop, '#9aa3ad']]);
    g.fillStyle = lv.cabStripe; g.fillRect(0, Y(S1), px(w, -7.66), Y(S0) - Y(S1)); g.fillRect(px(w, 7.66), Y(S1), w, Y(S0) - Y(S1)); // the cabs were painted apart from the body
    g.fillStyle = 'rgba(30,34,40,.2)'; for (const x of [-7.66, -3.85, -1.65, 1.7, 4.95, 7.66]) g.fillRect(px(w, x), 0, 2, Y(3.6)); g.fillStyle = 'rgba(40,44,50,.13)'; for (const x of [-7.64, 7.64]) g.fillRect(px(w, x), Y(3.58), 2, Y(SOLE) - Y(3.58)); wornRoof(g, w, Y, 3.6, yTop); dirtOver(g, w, h, Y);
  }), endPaint = liveryMaterial(y0, yTop, (g, w, h, Y) => { bands(g, w, Y, lv.base, [[y0, SOLE, lv.low], [SOLE, SOLE + 0.01, '#565a55'], [S0, S1, lv.cabStripe], [3.6, 3.615, '#6d757d'], [3.615, yTop, '#9aa3ad']]);
    if (lv.vee) { const u = (z) => w * (0.5 + z / (2 * W)); g.fillStyle = lv.base; g.fillRect(u(-1.02), Y(S1 + 0.02), u(1.02) - u(-1.02), Y(S0 - 0.02) - Y(S1 + 0.02)); g.fillStyle = lv.stripe; for (const e of sides) { g.beginPath(); for (const [z, y] of [[1.03, S1], [0.42, S1], [0, 1.9], [0, 1.74], [0.72, S0], [1.03, S0]]) g.lineTo(u(e * z), Y(y)); g.fill(); } }
    const r = rng(7); g.fillStyle = 'rgba(80,70,52,.10)'; for (let i = 0; i < 120; i++) g.fillRect(r() * w, Y(y0 + r() * 1.1), 2 + r() * 6, 2 + r() * 8); wornRoof(g, w, Y, 3.615, yTop, 9); }, { w: 1024, h: 512 });
  for (const [geo, m] of [[shell, sidePaint], [cap, endPaint], [back, endPaint]]) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; body.add(o); }
  body.add(cabEnd(1, Sh, lv, X, A), cabEnd(-1, Sh, lv, X, A));

  const b = new Batch(), hw = (y) => hwAt(y); b.add(box(17.6, 0.14, 2.9), P, 0, 1.21, 0);
  /* ---- sides: filters, louvres of the coach supply, cantrail, small notices ---- */
  for (const s of sides) {
    const ry = s > 0 ? 0 : PI, on = (y, d) => s * (hw(y) + d), plate = (geo, m, x, y, d) => b.add(geo, m, x, y, on(y, d), 0, ry);
    const filter = (x, y, w, h, nx, ny) => { plate(frameGeo(w + 0.1, h + 0.1, 0.03, 0.05, 0.03), A.silver, x, y, s > 0 ? -0.006 : 0.0); plate(sheet(w, h, 0.2, 0.2), A.filter, x, y, 0.012); for (let i = 1; i < nx; i++) plate(box(0.02, h, 0.02), A.silver, x - w / 2 + i * w / nx, y, 0.016); for (let i = 1; i < ny; i++) plate(box(w, 0.02, 0.02), A.silver, x, y - h / 2 + i * h / ny, 0.016); for (const c of sides) for (let k = 0; k <= 4; k++) b.add(cyl(0.011, 0.012, 6), M.steel, x + c * (w / 2 + 0.025), y - h / 2 + k * h / 4, on(y, 0.03), PI / 2); plate(box(w + 0.16, 0.035, 0.07), A.cream, x, y + h / 2 + 0.075, 0.025); };
    filter(-4.05, 2.98, 0.48, 1.16, 1, 2); filter(4.05, 2.9, 1.46, 1.24, 2, 2);
    if (lv.hog || lv.hs) for (const [y, h] of [[3.16, 0.6], [2.26, 0.66]]) for (const x of [-6.66, -6.24]) { plate(box(0.38, h, 0.03), A.cream, x, y, 0.004); plate(sheet(0.31, h - 0.08, 0.31, 0.5), A.louvre, x, y, 0.024); plate(box(0.4, 0.03, 0.06), A.cream, x, y + h / 2 + 0.01, 0.02); }
    b.add(box(15.2, 0.035, 0.05), A.roof, 0, 3.6, s * (hw(3.6) + 0.012)); for (let i = 0; i < 10; i++) { const x = -6.75 + i * 1.5; b.add(box(0.05, 0.025, 0.5), A.roof, x, 3.755, s * 1.325, s * 0.52); b.rod(new V3(x + 0.72, 3.7, s * 1.42), new V3(x + 0.72, 3.78, s * 1.45), 0.012, M.dark, 6); b.rod(new V3(x + 0.86, 3.7, s * 1.42), new V3(x + 0.86, 3.78, s * 1.45), 0.012, M.dark, 6); b.rod(new V3(x + 0.72, 3.78, s * 1.45), new V3(x + 0.86, 3.78, s * 1.45), 0.012, M.dark, 6); }
    b.add(box(17.0, 0.04, 0.035), A.pale, 0, 1.3, s * (W + 0.006)); for (const x of [-4.4, 4.4]) { plate(frameGeo(0.2, 0.24, 0.02, 0.012, 0.006), M.midGrey, x, 1.5, 0); }
    for (const x of [-2.9, 5.0]) b.add(box(0.09, 0.09, 0.008), A.band, x, 1.5, s * (W + 0.004));
  }
  underframe(b, A, P); roofGear(b, X, A); b.build(body);

  /* ---- lettering ---- */
  const T = (t, f, z, col, h) => textDecal(t, `800 ${z}px ${f}`, col, h), ink = INK;
  if (lv.hs && !lv.p7) sideDecal(body, lv.sideFont === 'en' ? T(lv.sideBrand, FONT.bar, 200, ink, 1.1) : T(lv.sideBrand, FONT.dev, 190, ink, 0.92), -0.3, 3.02, hw(3.02)); else
  sideDecal(body, T('भारतीय रेल', FONT.dev, 190, ink, lv.p7 ? 0.42 : 0.92), lv.p7 ? 0.6 : -1.95, 3.02, hw(3.02));
  sideDecal(body, T(lv.number, FONT.bar, 150, ink, 0.56), lv.p7 ? 0.6 : lv.hs ? -0.3 : -1.95, 1.93, W); if (lv.hs) sideDecal(body, decal(420, 92, (g, w, h) => { g.strokeStyle = '#d5d6d3'; g.lineWidth = 7; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#dcddd9'; g.textAlign = 'center'; g.textBaseline = 'middle'; let z = 76; g.font = `800 ${z}px ${FONT.bar}`; while (g.measureText(lv.shed).width > w - 36) g.font = `800 ${z -= 2}px ${FONT.bar}`; g.fillText(lv.shed, w / 2, h * 0.55); }, 0.18), lv.p7 ? 0.6 : -0.3, 1.5, W); else sideDecal(body, T(lv.shedName, FONT.dev, 90, lv.wag ? INK : '#1f2226', 0.19), -1.95, 1.5, W);
  if (lv.p7) { sideDecal(body, decal(1400, 760, (c, w, h) => { c.fillStyle = '#3b3e43'; c.font = `700 880px ${FONT.bar}`; c.textAlign = 'center'; c.fillText('P', w * 0.3, h * 0.93); c.fillText('7', w * 0.7, h * 0.93); }, 1.22), 5.92, 2.72, W); sideDecal(body, T('नवकिरण', FONT.dev, 110, '#3b3e43', 0.3), 1.9, 2.72, W); }
  if (lv.crest) sideDecal(body, decal(256, 256, lv.crest, 0.62), 5.75, 2.75, W);
  for (const x of [-4.0, 4.4]) sideDecal(body, decal(64, 96, (c) => { c.fillStyle = '#eceae2'; c.textAlign = 'center'; c.font = `800 26px ${FONT.bar}`; c.fillText('LIFT', 32, 28); c.fillRect(29, 36, 6, 30); c.beginPath(); c.moveTo(18, 62); c.lineTo(46, 62); c.lineTo(32, 84); c.fill(); }, 0.2), x + 0.5, 1.5, W);

  const pO = { armMat: A.panto, headMat: lv.hs ? A.panto : A.silver, hornMat: lv.hs ? X.red : A.silver, insulMat: X.porcelain, insulR: 0.1, insulH: 0.17, fold: 0.2 }, low = lowRoof(y0, yTop), R = low(yTop) + 0.03;
  const pF = makePantograph(R, pO); pF.group.position.x = 5.0; pF.group.rotation.y = PI; const pR = makePantograph(R, pO); pR.group.position.x = -5.0; pR.target = 1; pR.set(1); body.add(pF.group, pR.group);
  const bogies = [{ ...bogie(1, A), x: 6 }, { ...bogie(-1, A), x: -6 }];
  const v = makeVehicle({ group, body, bogies, length: 20.562, mass: lv.hs ? 109 : 123, kind: 'loco', pantos: [pF, pR], name: type, cab: { x: 8.2, y: 3.2, z: -0.74, pitch: -0.16, yaw: -0.2, fov: 66 } });
  soil(body, [A.frame, A.pale, A.iron], [0.76, 0.72, 0.65], 9.0);
  v.headlight = { x: 9.6, y: 2.3 }; v.cabKit = () => buildWAPCab({ fx, slope: SLOPE, lv }); v.decals = collectDecals(body); return settle(v, low);
}

/* ---- between the bogies: transformer in its sloping casing under the oil pipes, battery box, compressors ---- */
function underframe(b, A, P) {
  b.add(extrude([[-1.25, 1.12], [1.05, 1.12], [0.72, 0.3], [-0.72, 0.3]], 2.2, 0), A.iron, -0.1, 0, -1.1);
  for (const s of sides) {
    const z = s * 1.3; for (let k = 0; k < 4; k++) b.add(cyl(0.032, 3.1 - k * 0.12, 10), A.pale, -0.35, 1.17 - k * 0.068, s * (1.44 - k * 0.018), 0, 0, PI / 2); for (const x of [-1.6, -0.75, 0.1, 0.95]) b.add(box(0.05, 0.3, 0.09), A.pale, x, 1.08, s * 1.45);
    for (const e of sides) b.add(tubeAlong([new V3(-0.35 + e * 1.5, 1.14, s * 1.44), new V3(-0.35 + e * 1.66, 1.1, s * 1.42), new V3(-0.35 + e * 1.7, 0.95, s * 1.32), new V3(-0.35 + e * 1.62, 0.8, s * 1.12)], 0.034, 12, 8), A.pale);
    // funnel-shaped apron with two slanting ribs, then the tank itself
    b.add(extrude([[-1.0, 0.9], [0.95, 0.9], [0.7, 0.62], [-0.72, 0.62]], 0.05, 0.004), P, -0.1, 0, z - 0.025); b.add(box(2.0, 0.05, 0.24), P, -0.12, 0.91, s * 1.28); b.add(extrude([[-0.7, 0.64], [0.68, 0.64], [0.54, 0.26], [-0.56, 0.26]], 0.06, 0.006), P, -0.1, 0, s * 1.2 - 0.03);
    for (const x of [-0.42, 0.22]) { b.rod(new V3(x - 0.16, 0.86, s * 1.36), new V3(x + 0.02, 0.27, s * 1.27), 0.045, A.pale, 4); } b.add(box(1.3, 0.05, 0.1), P, -0.1, 0.26, s * 1.24); for (let i = 0; i < 6; i++) b.add(cyl(0.016, 0.02, 6), A.iron, -0.62 + i * 0.21, 0.59, s * 1.238, PI / 2);
    // battery box, streaked with rust
    b.add(box(1.02, 0.7, 0.52), A.pale, 1.62, 0.64, s * 1.16); b.add(box(1.06, 0.04, 0.56), P, 1.62, 1.0, s * 1.16); b.add(box(0.012, 0.66, 0.012), A.iron, 1.62, 0.64, s * 1.425); for (const x of [1.3, 1.94]) { b.add(box(0.06, 0.14, 0.03), A.iron, x, 0.86, s * 1.43); b.add(box(0.1, 0.03, 0.04), A.iron, x, 0.4, s * 1.43); } for (const x of [1.18, 2.06]) b.add(box(0.06, 0.24, 0.4), P, x, 1.1, s * 1.1);
    // compressor, pump and air dryers on the other side of the transformer
    b.add(cyl(0.2, 0.62, 18), P, -1.72, 0.62, s * 1.08, 0, 0, PI / 2); for (let i = 0; i < 6; i++) b.add(cyl(0.225, 0.02, 18), A.pale, -1.96 + i * 0.09, 0.62, s * 1.08, 0, 0, PI / 2); b.add(box(0.34, 0.3, 0.34), P, -2.18, 0.6, s * 1.1); b.add(cyl(0.12, 0.16, 14), A.pale, -2.18, 0.62, s * 1.32, PI / 2); b.add(cyl(0.085, 0.5, 14), A.pale, -1.5, 0.98, s * 1.2); b.add(cyl(0.085, 0.5, 14), A.pale, -1.72, 0.98, s * 1.2); b.add(box(1.2, 0.05, 0.6), P, -1.86, 0.35, s * 1.05); for (const x of [-2.36, -1.34]) b.add(box(0.05, 0.86, 0.05), P, x, 0.78, s * 1.3);
    b.add(tubeAlong([new V3(-2.3, 1.14, s * 1.36), new V3(-2.42, 0.95, s * 1.38), new V3(-2.36, 0.74, s * 1.36), new V3(-2.18, 0.68, s * 1.36)], 0.018, 14, 6), M.black); b.add(tubeAlong([new V3(1.0, 1.12, s * 1.38), new V3(1.12, 0.96, s * 1.42), new V3(1.3, 1.02, s * 1.36)], 0.016, 10, 6), M.black);
    b.add(cyl(0.02, 5.2, 6), M.black, 0, 1.1, s * 1.02, 0, 0, PI / 2);
  }
  for (const z of [-0.5, 0.5]) { b.add(cyl(0.21, 1.6, 18), P, 2.05, 0.82, z, 0, 0, PI / 2); for (const e of sides) b.add(new THREE.SphereGeometry(0.21, 14, 8), P, 2.05 + e * 0.8, 0.82, z, 0, 0, 0, 0.4, 1, 1); }
}

/* ---- roof: plates, bus bar on brown insulators, circuit breaker, bushing, resistor house, vents ---- */
function roofGear(b, X, A) {
  const Y = yTop, R = Y + 0.026, bus = R + 0.44; for (const [a, c] of [[-6.9, -3.87], [-3.83, -1.67], [-1.63, 1.68], [1.72, 4.93], [4.97, 6.9]]) b.add(box(c - a, 0.03, 1.62), A.roof, (a + c) / 2, Y + 0.011, 0);
  const ins = insulatorGeo(0.38, 6, 0.05, 0.105, 14), post = (x, z) => { b.add(ins, X.porcelain, x, R, z); b.add(cyl(0.05, 0.06, 10), A.silver, x, R + 0.4, z); };
  for (const x of [-4.0, -3.55, -2.55, 2.35, 3.55, 4.0]) for (const z of Math.abs(x) > 3.2 ? [0.12, 0.42] : [0.27]) post(x, z);
  b.add(cyl(0.021, 3.2, 8), A.silver, -2.4, bus, 0.27, 0, 0, PI / 2); b.add(cyl(0.021, 2.9, 8), A.silver, 2.55, bus, 0.27, 0, 0, PI / 2); for (const e of sides) b.add(tubeAlong([new V3(e * 4.0, bus, 0.27), new V3(e * 4.25, bus + 0.05, 0.2), new V3(e * 4.45, bus - 0.08, 0.05)], 0.016, 10, 6), M.copper);
  // main bushing (grey, tall) and the vacuum breaker: a cross tube on two stacks of porcelain
  b.add(insulatorGeo(0.52, 9, 0.12, 0.19, 22), M.insulGrey, -1.35, R, 0.28); b.add(cyl(0.2, 0.05, 20), A.silver, -1.35, R + 0.03, 0.28); b.add(cyl(0.08, 0.1, 14), A.silver, -1.35, R + 0.56, 0.28);
  for (const x of [-0.72, 0.62]) b.add(insulatorGeo(0.4, 6, 0.075, 0.14, 18), X.porcelain, x, R, 0.3); b.add(cyl(0.11, 0.32, 16), X.porcelain, 0.45, R + 0.52, 0.3, 0, 0, PI / 2); b.add(box(0.34, 0.24, 0.26), A.silver, 0.8, R + 0.5, 0.3); b.add(cyl(0.06, 0.8, 12), A.silver, -0.32, R + 0.5, 0.3, 0, 0, PI / 2); b.add(cyl(0.07, 0.44, 12), M.insulGrey, -0.46, R + 0.22, 0.52); b.add(box(0.5, 0.06, 0.1), A.flag, -0.7, R + 0.55, 0.3); b.rod(new V3(-0.8, R + 0.56, 0.3), new V3(-0.98, R + 0.78, 0.46), 0.01, M.steel, 6);
  // resistor house in the middle, on the far side of the bus bar
  b.add(box(1.86, 0.34, 0.86), A.iron, 0, R + 0.18, -0.55); b.add(box(1.94, 0.04, 0.94), A.roof, 0, R + 0.37, -0.55); for (const s of sides) b.add(sheet(1.7, 0.24, 0.12), X.mesh, 0, R + 0.18, -0.55 + s * 0.436, 0, s > 0 ? 0 : PI); for (const x of [-0.7, 0, 0.7]) for (const z of [-0.85, -0.25]) b.add(cyl(0.03, 0.04, 10), A.silver, x, R + 0.41, z);
  for (const [x, z] of [[-6.45, -0.75], [-6.45, 0.75], [6.45, -0.75], [6.45, 0.75]]) { b.add(cyl(0.3, 0.07, 28), A.roof, x, R + 0.03, z); b.add(cyl(0.24, 0.05, 28, 0.3), A.roof, x, R + 0.09, z); } // round covers of the blowers
  for (const s of sides) { b.add(cyl(0.014, 13.4, 6), M.dark, 0, Y - 0.005, s * 0.99, 0, 0, PI / 2); for (let i = 0; i < 9; i++) b.add(box(0.05, 0.03, 0.06), A.iron, -6.4 + i * 1.6, Y - 0.01, s * 0.99); } // pipes of the lighting cables
  b.add(cyl(0.014, 6.2, 6), M.dark, 0, Y + 0.045, 0.72, 0, 0, PI / 2);
  for (const [x, z, w, d] of [[-2.7, -0.7, 1.2, 0.7], [2.7, -0.7, 1.2, 0.7], [-5.6, -0.95, 0.5, 0.36], [5.6, 0.95, 0.5, 0.36]]) { b.add(box(w, 0.045, d), A.roof, x, R + 0.02, z); for (const c of sides) b.add(box(0.08, 0.03, 0.04), A.silver, x + c * w * 0.38, R + 0.055, z + d * 0.42); }
}

/* ---- Co-Co bogie: fabricated box frame, axle boxes on their links, coil springs, dampers, sand boxes, brake pots ---- */
function bogie(end, A) {
  const g = new THREE.Group(), b = new Batch(), P = A.frame, R = 0.546, ax3 = [-1.85, 0, 1.85];
  const top = [[-2.62, 0.86], [-2.5, 1.02], [-1.3, 1.08], [1.3, 1.08], [2.5, 1.02], [2.62, 0.86], [2.62, 0.8]]; for (const a of [1.85, 0, -1.85]) top.push([a + 0.5, 0.84], [a + 0.42, 0.9], [a - 0.42, 0.9], [a - 0.5, 0.84]); top.push([-2.62, 0.8]);
  const side = extrude(top, 0.17, 0.012), horn = extrude([[-0.3, 0.9], [0.3, 0.9], [0.17, 0.5], [0.09, 0.42], [-0.09, 0.42], [-0.17, 0.5]], 0.1, 0.01), arm = extrude([[-0.2, 0.42], [0.18, 0.4], [0.46, 0.5], [0.46, 0.6], [0.2, 0.72], [-0.2, 0.7]], 0.09, 0.012);
  const hopper = extrude([[1.16, 1.0], [1.4, 1.0], [1.5, 0.86], [1.5, 0.66], [1.4, 0.46], [1.24, 0.46], [1.16, 0.6]], 0.4, 0.008), dome = new THREE.SphereGeometry(0.15, 16, 12);
  for (const s of sides) {
    const V = (x, y, z) => new V3(x, y, s * z); b.add(side, P, 0, 0, s * 1.13 - 0.085); b.add(box(4.9, 0.03, 0.24), A.pale, 0, 1.075, s * 1.13);
    for (const x of [-0.925, 0.925]) { b.add(horn, P, x, 0, s * 1.2 - 0.05); b.add(cyl(0.07, 0.05, 14), A.pale, x, 0.55, s * 1.27, PI / 2); b.add(cyl(0.035, 0.03, 8), M.steel, x, 0.55, s * 1.3, PI / 2); b.add(springGeo(0.13, 0.26, 3, 0.03), M.spring, x, 1.05, s * 1.05); b.add(cyl(0.16, 0.03, 18), P, x, 1.06, s * 1.05); }
    for (const a of ax3) {
      const d = a > 0 ? -1 : a < 0 ? 1 : -end; b.add(arm, P, a, 0, s * 1.2 - 0.045, 0, 0, 0, d, 1, 1); // link to the horn
      b.add(cyl(0.19, 0.24, 24), P, a, R, s * 1.16, PI / 2); b.add(cyl(0.165, 0.05, 24), A.pale, a, R, s * 1.3, PI / 2); b.add(cyl(0.09, 0.05, 18), P, a, R, s * 1.335, PI / 2); for (let k = 0; k < 6; k++) { const t = k / 6 * PI * 2; b.add(cyl(0.017, 0.02, 6), M.steel, a + Math.cos(t) * 0.13, R + Math.sin(t) * 0.13, s * 1.33, PI / 2); }
      b.add(box(0.66, 0.05, 0.2), P, a, 0.71, s * 1.17); for (const c of sides) { b.add(springGeo(0.085, 0.19, 3, 0.021), M.spring, a + c * 0.26, 0.73, s * 1.19); b.add(cyl(0.1, 0.02, 16), P, a + c * 0.26, 0.92, s * 1.19); b.add(cyl(0.1, 0.02, 16), P, a + c * 0.26, 0.74, s * 1.19); }
      // slanting damper: pale tube with a yellow ring
      const p0 = V(a + d * 0.1, 0.62, 1.38), p1 = V(a - d * 0.16, 1.2, 1.36), at = (t) => p0.clone().lerp(p1, t); b.rod(at(0), at(0.55), 0.034, M.steel, 12); b.rod(at(0.38), at(1), 0.052, A.pale, 14); b.rod(at(0.38), at(0.46), 0.055, A.band, 14); b.add(cyl(0.05, 0.08, 12), P, p0.x, p0.y, p0.z, PI / 2); b.add(cyl(0.05, 0.1, 12), P, p1.x, p1.y, p1.z, PI / 2);
      for (const c of sides) { if (Math.abs(a + c * 0.62) > 2.5) continue; b.add(box(0.07, 0.32, 0.11), A.iron, a + c * 0.61, R, s * 0.86, 0, 0, c * 0.12); b.rod(V(a + c * 0.62, R + 0.12, 0.9), V(a + c * 0.6, 0.98, 1.02), 0.022, P, 6); }
    }
    b.rod(V(0.52, 0.66, 1.36), V(0.52, 0.96, 1.36), 0.045, M.steel, 12); b.rod(V(0.52, 0.86, 1.36), V(0.52, 1.24, 1.36), 0.068, A.pale, 16); b.rod(V(0.52, 0.85, 1.36), V(0.52, 0.9, 1.36), 0.071, A.band, 16); b.add(box(0.16, 0.1, 0.22), P, 0.52, 0.64, s * 1.3); // upright damper of the body springs
    b.rod(V(-1.5, 1.0, 1.32), V(-0.7, 1.04, 1.32), 0.045, A.pale, 14); b.rod(V(-0.8, 1.04, 1.32), V(-0.3, 1.06, 1.32), 0.03, M.steel, 10);
    if (A.hs) { const e = end; b.rod(V(e * 1.15, 0.98, 1.46), V(e * 0.35, 1.02, 1.46), 0.055, M.black, 14); b.rod(V(e * 0.42, 1.02, 1.46), V(e * -0.35, 1.06, 1.46), 0.032, M.steel, 10); b.add(box(0.14, 0.2, 0.16), P, e * 1.2, 1.0, s * 1.4); b.add(box(0.14, 0.24, 0.12), P, e * -0.4, 1.12, s * 1.42); } // yaw damper against hunting at 160 km/h
    // sand boxes at both ends with their valves and pipes
    for (const e of sides) { const x = e * 2.56; if (s > 0) b.add(hopper, P, x + 0.2, 0, 0, 0, -PI / 2); else b.add(hopper, P, x - 0.2, 0, 0, 0, PI / 2); b.add(box(0.3, 0.05, 0.2), A.pale, x, 1.03, s * 1.28); b.add(box(0.08, 0.06, 0.12), P, x - 0.08, 1.07, s * 1.28); b.add(box(0.04, 0.03, 0.18), A.iron, x + 0.09, 1.07, s * 1.28); b.add(cyl(0.05, 0.12, 12), P, x, 0.42, s * 1.32); b.add(box(0.24, 0.13, 0.17), A.pale, x, 0.32, s * 1.33); b.add(tubeAlong([V(x, 0.27, 1.3), V(x - e * 0.03, 0.18, 1.2), V(x - e * 0.12, 0.1, 0.98), V(x - e * 0.2, 0.07, 0.88)], 0.02, 12, 6), M.rubber); }
    // brake pots: fat drums with a cone and an air pipe
    for (const x of [-2.12, 1.42]) { b.add(dome, A.pale, x, 1.06, s * 1.28, 0, 0, 0, 1, 1, 0.75); b.add(cyl(0.15, 0.13, 20), A.pale, x, 1.06, s * 1.22, PI / 2); b.add(cyl(0.155, 0.02, 20), P, x, 1.06, s * 1.26, PI / 2); b.add(cyl(0.05, 0.1, 10), P, x, 1.06, s * 1.41, PI / 2); b.add(tubeAlong([V(x, 1.06, 1.42), V(x + 0.1, 0.98, 1.45), V(x + 0.24, 0.82, 1.4), V(x + 0.3, 0.66, 1.3)], 0.014, 14, 6), M.rubber); }
    for (const [x, q] of [[-1.2, 0.18], [-0.35, 0.14], [0.8, 0.2], [2.0, 0.16]]) b.add(tubeAlong([V(x, 1.14, 1.3), V(x + 0.04, 0.94, 1.37), V(x + q, 0.8, 1.38), V(x + q * 1.6, 0.84, 1.33), V(x + q * 1.7, 1.02, 1.28)], 0.011, 16, 5), M.black); b.add(box(0.16, 0.12, 0.08), P, -0.72, 0.97, s * 1.27); b.add(cyl(0.013, 4.4, 6), A.iron, 0, 1.0, s * 1.235, 0, 0, PI / 2);
  }
  for (const x of [-0.925, 0.925]) b.add(box(0.36, 0.24, 2.1), P, x, 0.9, 0); for (const x of [-2.5, 2.5]) b.add(box(0.16, 0.18, 2.2), P, x, 0.9, 0);
  ax3.forEach((a, i) => { const d = i === 1 ? -0.5 : a > 0 ? -0.5 : 0.5; b.add(cyl(0.3, 1.05, 20), A.iron, a + d, 0.58, 0, PI / 2); b.add(box(0.9, 0.5, 0.12), A.iron, a + d * 0.4, 0.52, 0.66); });
  return finishBogie(g, b, ax3, R);
}

/* ---- one end of the engine; the rear end is the same thing turned round ---- */
function cabEnd(sign, Sh, lv, X, A) {
  const g = new THREE.Group(); if (sign < 0) g.rotation.y = PI; const b = new Batch(), front = sign > 0, P = A.frame, { fx, skin: S, flank, fitter } = Sh, { lay, hug } = fitter(b), rod = (p, q, r, m, n = 6) => b.rod(p, q, r, m, n);
  const flat = (sh) => { const q = new THREE.ShapeGeometry(sh, 8).toNonIndexed(); q.rotateY(PI / 2); return q; }, disc = (r, m, y, z, gap) => { const c = new THREE.CircleGeometry(r, 24); c.rotateY(PI / 2); lay(c, m, y, z, gap); }, ring = (r, t, m, y, z, gap) => { const c = new THREE.TorusGeometry(r, t, 6, 28); c.rotateY(PI / 2); lay(c, m, y, z, gap); };
  const fine = (w, h, d, gap = 0) => new THREE.BoxGeometry(d, h, w, 1, Math.max(1, Math.round(h / 0.08)), Math.max(1, Math.round(w / 0.1))); // a plate fine enough to follow the skin
  /* windscreens behind their cages, wipers */
  const cy = 3.27, k = Math.cos(Math.atan(SLOPE));
  for (const s of sides) {
    const z = s * 0.615, H = 0.73 * k, rr = (w, h, r, n = 40) => { const o = []; for (let i = 0; i <= n; i++) { const q = Math.floor(i / (n / 4)) % 4, a = (i % (n / 4)) / (n / 4) * PI / 2 + q * PI / 2, sx = [1, -1, -1, 1][q], sy = [1, 1, -1, -1][q]; o.push([sy * (h / 2 - r) + Math.sin(a) * r, sx * (w / 2 - r) + Math.cos(a) * r]); } return o; };
    lay(flat(shapeFrom(rr(1.03, H + 0.08, 0.16).map(([y, q]) => [q, y]))), M.rubber, cy, z, 0.008); lay(flat(shapeFrom(rr(0.95, H, 0.13).map(([y, q]) => [q, y]))), M.glass, cy, z, 0.016);
    const cw = 1.1, ch = 0.9 * k, G = 0.105, E = rr(cw, ch, 0.13).map(([y, q]) => S(cy + y, z + q, G)); for (let i = 1; i < E.length; i++) rod(E[i - 1], E[i], 0.0125, M.black, 6);
    for (let i = 1; i < 18; i++) { const q = -cw / 2 + i * cw / 18, h = ch / 2 - (i < 2 || i > 16 ? 0.05 : 0.005); rod(S(cy - h, z + q, G), S(cy, z + q, G), 0.0062, M.black, 5); rod(S(cy, z + q, G), S(cy + h, z + q, G), 0.0062, M.black, 5); }
    for (const y of [-0.31, 0.31]) { for (let i = 0; i < 4; i++) rod(S(cy + y * k, z - cw / 2 + i * cw / 4, G + 0.012), S(cy + y * k, z - cw / 2 + (i + 1) * cw / 4, G + 0.012), 0.009, M.black, 5); for (const q of sides) { rod(S(cy + y * k, z + q * cw / 2, G), S(cy + y * k, z + q * (cw / 2 + 0.03), 0), 0.014, M.black, 6); lay(fine(0.07, 0.07, 0.02), A.cream, cy + y * k, z + q * (cw / 2 + 0.03), 0.01); } }
    const pz = z - 0.12; rod(S(2.86, pz, 0.05), S(3.2, pz + 0.17, 0.05), 0.012, M.black); rod(S(2.86, pz - 0.05, 0.05), S(3.17, pz + 0.13, 0.05), 0.007, M.black); rod(S(3.0, pz + 0.04, 0.035), S(3.5, pz + 0.27, 0.035), 0.01, M.rubber); lay(fine(0.1, 0.08, 0.06), M.black, 2.85, pz, 0.03);
  }
  /* front panel with its hinges, tricolour, twin headlight, lamps, coach-supply sockets */
  const L = (y, z) => S(y, z, 0.005), box4 = [[1.73, 1.24], [2.79, 1.24], [2.79, -1.24], [1.73, -1.24]]; for (let i = 0; i < 4; i++) { const [ya, za] = box4[i], [yb, zb] = box4[(i + 1) % 4]; for (let j = 0; j < 12; j++) rod(L(lerp(ya, yb, j / 12), lerp(za, zb, j / 12)), L(lerp(ya, yb, (j + 1) / 12), lerp(za, zb, (j + 1) / 12)), 0.0055, M.midGrey, 4); } for (const z of [-1.0, -0.5, 0, 0.5, 1.0]) lay(fine(0.07, 0.035, 0.03), A.cream, 2.795, z, 0.015);
  for (const s of sides) { rod(S(1.95, s * 1.29, 0.075), S(2.72, s * 1.27, 0.075), 0.014, A.cream, 8); for (const y of [1.97, 2.7]) rod(S(y, s * 1.28, 0), S(y, s * 1.28, 0.075), 0.011, A.cream, 6); }
  const bars = !lv.wag && !lv.hs; if (bars) lay(fine(0.42, 0.085, 0.006), A.saffron, 2.735, 0, 0.006); if (bars) { lay(fine(0.42, 0.085, 0.006), A.green, 2.545, 0, 0.006); ring(0.034, 0.004, A.blue, 2.64, 0, 0.008); }
  lay(fine(0.52, 0.34, 0.03), A.silver, 2.3, 0, 0.012); { const f = frameGeo(0.54, 0.36, 0.03, 0.03, 0.05); f.rotateY(PI / 2); lay(f, A.cream, 2.3, 0, 0.0); } for (const z of [-0.12, 0.12]) { b.addM(cyl(0.11, 0.06, 26).rotateZ(PI / 2).translate(S(2.3, z).x + 0.035, 2.3, z), M.chrome, new THREE.Matrix4()); b.addM(new THREE.CircleGeometry(0.093, 24).rotateY(PI / 2).translate(S(2.3, z).x + 0.069, 2.3, z), front ? M.lens : X.clear, new THREE.Matrix4()); }
  for (const s of sides) { lay(fine(0.2, 0.45, 0.02), A.silver, 2.3, s * 1.11, 0.012); const f = frameGeo(0.21, 0.46, 0.02, 0.022, 0.07); f.rotateY(PI / 2); lay(f, A.silver, 2.3, s * 1.11, 0); for (const [y, m] of [[2.4, front ? M.lens : X.clear], [2.2, front ? X.redLens : M.lensRed]]) { ring(0.068, 0.012, M.chrome, y, s * 1.11, 0.03); disc(0.064, m, y, s * 1.11, 0.034); } }
  for (const z of [-0.075, 0.075]) { lay(fine(0.12, 0.14, 0.07), A.cream, 2.02, z, 0.035); lay(fine(0.06, 0.05, 0.02), M.midGrey, 2.03, z, 0.075); } lay(fine(0.05, 0.13, 0.03), lv.hs ? A.cream : A.saffron, 2.27, -0.62, 0.02); lay(fine(0.06, 0.05, 0.05), lv.hs ? A.cream : A.saffron, 2.33, -0.62, 0.04);
  if (lv.hog) for (const [y, z] of [[2.06, 0.34], [1.8, -0.72]]) { const c = S(y, z, 0.0), t = -PI / 2 - 0.3; lay(fine(0.3, 0.3, 0.02), A.cream, y + 0.07, z, 0.01); b.add(cyl(0.105, 0.16, 20, 0.09), A.blue, c.x + 0.1, y, z, 0, 0, t); b.add(cyl(0.12, 0.03, 20), A.blue, c.x + 0.16, y - 0.02, z, 0, 0, t); b.add(cyl(0.085, 0.04, 20), A.blue, c.x + 0.19, y - 0.03, z, 0, 0, t); b.add(box(0.06, 0.05, 0.16), A.blue, c.x + 0.1, y + 0.12, z, 0, 0, -0.3); for (const q of sides) b.add(box(0.13, 0.07, 0.035), A.blue, c.x + 0.09, y - 0.01, z + q * 0.13, 0, 0, -0.3); b.add(cyl(0.012, 0.3, 8), M.steel, c.x + 0.1, y + 0.13, z, PI / 2); }

  // the faster engine has jumper boxes with hinged lids over the footboard
  if (lv.hs) for (const s of sides) { const c = S(1.79, s * 0.49), x = c.x + 0.06; b.add(box(0.13, 0.16, 0.2), A.silver, x, 1.79, s * 0.49, 0, 0, 0.2); b.add(box(0.025, 0.18, 0.23), M.midGrey, x + 0.075, 1.8, s * 0.49, 0, 0, 0.2); for (const q of sides) b.add(box(0.05, 0.05, 0.025), M.steel, x + 0.05, 1.87, s * 0.49 + q * 0.12); b.add(cyl(0.015, 0.28, 8), M.steel, x + 0.03, 1.89, s * 0.49, PI / 2); }

  /* footboard on brackets, buffer beam, cheeks, buffers */
  const xf = L2; b.add(box(0.24, 0.03, 2.1), A.step, xf + 0.08, 1.6, 0); b.add(box(0.02, 0.06, 2.1), P, xf + 0.2, 1.585, 0); for (const z of [-0.98, -0.42, 0.42, 0.98]) { const br = extrude([[0, 0], [0.2, 0], [0, -0.32]], 0.03, 0); b.add(br, P, xf - 0.02, 1.59, z - 0.015); }
  b.add(box(0.5, 0.52, 2.9), P, xf - 0.36, 1.1, 0); for (const z of [-0.42, 0.42]) b.add(box(0.12, 0.5, 0.04), P, xf - 0.08, 1.1, z); b.add(box(0.2, 0.05, 2.9), P, xf - 0.2, 0.86, 0);
  const cheek = extrude([[-0.78, 1.3], [-0.06, 1.3], [0.04, 0.42], [-0.18, 0.22], [-0.62, 0.42], [-0.78, 0.75]], 0.04, 0.006); for (const s of sides) { b.add(cheek, P, xf, 0, s * 1.46 - 0.02); b.add(box(0.05, 0.86, 0.26), P, xf - 0.03, 0.86, s * 1.34, 0, -s * 0.35); for (let i = 0; i < 4; i++) b.add(box(0.05, 0.022, 0.012), M.black, xf - 0.56 + i * 0.1, 0.82, s * 1.485); }
  for (const s of sides) {
    const z = s * 0.978, y = 1.105; b.add(box(0.05, 0.46, 0.44), P, xf - 0.09, y, z); for (const c of sides) for (const d of sides) b.add(cyl(0.024, 0.03, 6), M.steel, xf - 0.055, y + c * 0.185, z + d * 0.175, 0, 0, PI / 2); b.add(cyl(0.15, 0.36, 22), P, xf + 0.1, y, z, 0, 0, PI / 2); b.add(cyl(0.165, 0.05, 22), A.pale, xf + 0.27, y, z, 0, 0, PI / 2); b.add(cyl(0.115, 0.26, 18), M.steel, xf + 0.4, y, z, 0, 0, PI / 2);
    b.add(cyl(0.16, 0.05, 28, 0.25), P, xf + 0.51, y, z, 0, 0, -PI / 2); b.add(cyl(0.255, 0.035, 36), A.ring || A.cream, xf + 0.553, y, z, 0, 0, PI / 2); b.add(new THREE.CircleGeometry(0.253, 36), A.grease, xf + 0.573, y, z, 0, PI / 2);
  }
  /* centre buffer coupler with its lifting rod, screw coupling beside it, brake pipes and hoses */
  const hose = (p, r = 0.028, m = M.rubber) => b.add(tubeAlong(p.map(([x, y, z]) => new V3(xf + x, y, z)), r, 20, 8), m);
  b.add(box(0.46, 0.26, 0.3), P, xf + 0.16, 1.1, 0); b.add(box(0.34, 0.06, 0.5), A.iron, xf + 0.12, 0.93, 0); b.add(box(0.12, 0.42, 0.06), A.iron, xf + 0.06, 1.1, 0.24); b.add(box(0.12, 0.42, 0.06), A.iron, xf + 0.06, 1.1, -0.24);
  { const K = (pts, d, m, y) => b.add(extrude(pts, d, 0.022), m, xf + 0.3, y, 0, PI / 2); K([[-0.06, -0.2], [0.14, -0.22], [0.3, -0.24], [0.33, -0.14], [0.2, -0.09], [0.15, 0.02], [0.2, 0.1], [0.12, 0.2], [-0.06, 0.2]], 0.3, A.iron, 1.25); K([[0.12, 0.06], [0.2, 0.05], [0.31, 0.02], [0.35, 0.09], [0.29, 0.19], [0.16, 0.21]], 0.26, P, 1.23); } // head and knuckle seen from above
  for (const z of [-0.17, 0.14]) b.add(cyl(0.02, 0.32, 8), M.steel, xf + 0.34, 1.1, z); b.add(cyl(0.032, 0.38, 12), A.pale, xf + 0.49, 1.1, 0.13); b.add(box(0.1, 0.3, 0.05), A.iron, xf + 0.44, 1.0, -0.26, 0.2); b.rod(new V3(xf + 0.36, 1.28, 0.05), new V3(xf + 0.3, 1.56, 0.05), 0.016, P, 8); b.rod(new V3(xf + 0.24, 0.92, -0.3), new V3(xf + 0.24, 0.9, -1.05), 0.018, A.pale, 8); b.rod(new V3(xf + 0.24, 0.9, -1.05), new V3(xf + 0.3, 0.72, -1.18), 0.018, A.pale, 8);
  b.add(box(0.06, 0.13, 0.42), A.pale, xf + 0.05, 1.02, 0.56); b.add(box(0.06, 0.26, 0.12), A.pale, xf + 0.05, 0.93, 0.42); for (const z of [0.44, 0.62]) b.add(box(0.012, 0.07, 0.1), A.flag, xf + 0.085, 1.02, z);
  hose([[0.06, 0.96, 0.6], [0.18, 0.84, 0.58], [0.22, 0.62, 0.52], [0.18, 0.42, 0.48], [0.16, 0.36, 0.46]]); hose([[0.06, 0.86, 0.42], [0.18, 0.72, 0.36], [0.22, 0.52, 0.26], [0.18, 0.36, 0.2]]); hose([[0.05, 0.98, -0.56], [0.17, 0.86, -0.56], [0.21, 0.62, -0.5], [0.17, 0.42, -0.46], [0.15, 0.36, -0.45]]); hose([[0.05, 0.94, -0.72], [0.15, 0.78, -0.74], [0.19, 0.58, -0.68], [0.15, 0.42, -0.64]]); for (const [y, z] of [[0.36, 0.46], [0.35, 0.19], [0.35, -0.45], [0.41, -0.63]]) { b.add(cyl(0.04, 0.09, 10), A.silver, xf + 0.16, y, z, PI / 2); b.add(box(0.05, 0.09, 0.035), A.silver, xf + 0.17, y - 0.03, z); } for (const [y, z] of [[0.9, 0.6], [0.94, -0.56]]) b.add(cyl(0.045, 0.08, 10), A.pale, xf + 0.12, y, z);
  /* cattle guard: lattice of flat bars, its lower rail rising to the sides; red rail-guard flags */
  const yT = 0.8, low = (z) => 0.24 + Math.max(0, Math.abs(z) - 0.78) * 0.34, gx = (y, z) => xf + 0.16 - 0.1 * (Math.abs(z) / 1.4) ** 2 - (yT - y) * 0.08, G = (y, z) => new V3(gx(y, z), y, z);
  for (let i = 0; i <= 16; i++) { const z = -1.36 + i * 0.17; rod(G(low(z), z), G(yT, z), 0.0125, P, 4); } for (const f of [0.25, 0.5, 0.75, 1]) for (let i = 0; i < 16; i++) { const a = -1.36 + i * 0.17, y = (z) => lerp(low(z), yT, f); rod(G(y(a), a), G(y(a + 0.17), a + 0.17), f === 1 ? 0.02 : 0.0125, P, 4); }
  for (let i = 0; i < 10; i++) { const a = -1.4 + i * 0.28, c = a + 0.28, p = G(low(a) - 0.03, a), q = G(low(c) - 0.03, c), m = p.clone().add(q).multiplyScalar(0.5), d = p.distanceTo(q); b.add(box(0.045, 0.11, d + 0.01), A.pale, m.x, m.y, m.z, -Math.atan2(q.y - p.y, 0.28), Math.atan2(q.x - p.x, 0.28), 0); }
  b.add(box(0.03, 0.55, 2.6), M.black, xf - 0.3, 0.56, 0); b.add(box(0.4, 0.025, 2.0), A.iron, xf - 0.06, 0.22, 0); for (const s of sides) { b.add(box(0.035, 0.2, 0.14), A.flag, gx(0.2, 0.86) + 0.04, 0.2, s * 0.86); b.add(box(0.012, 0.012, 0.05), M.white, gx(0.2, 0.86) + 0.062, 0.24, s * 0.86); for (const z of [0.5, 1.2]) b.rod(new V3(xf - 0.1, 0.9, s * z), G(0.5, s * z), 0.022, P, 6); }

  /* cab roof: sloping hood up to the bevelled air-conditioner case, flasher on its post, horns */
  { const b0 = yTop - 0.03, b1 = 4.08, xb = 6.9, hz = 0.86, F = fx(yTop), lo = [[xb, -hz], [xb, hz], [F - 0.1, hz], [F + 0.02, hz - 0.2], [F + 0.02, 0.2 - hz], [F - 0.1, -hz]], hi = [[xb + 0.25, -0.66], [xb + 0.25, 0.66], [8.06, 0.66], [8.14, 0.56], [8.14, -0.56], [8.06, -0.66]], p = []; for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, Q = [[lo[i], b0], [lo[j], b0], [hi[j], b1], [hi[i], b1]].map(([[x, z], y]) => [x, y, z]); p.push(...Q[0], ...Q[1], ...Q[2], ...Q[0], ...Q[2], ...Q[3]); } for (let i = 1; i < 5; i++) for (const q of [0, i, i + 1]) p.push(hi[q][0], b1, hi[q][1]); const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const u = []; for (let i = 0; i < p.length; i += 3) u.push(p[i] / 1.4, p[i + 2] / 1.4); h.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); h.computeVertexNormals(); b.add(h, A.roof); }
  if (!lv.wag) { const c = new THREE.BoxGeometry(1.06, 0.42, 1.34), p = c.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * 0.07, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * 0.18); c.computeVertexNormals(); b.add(box(1.14, 0.05, 1.42), A.roof, 7.55, 4.13, 0); b.add(c, A.casing, 7.55, 4.36, 0); for (const s of sides) { b.add(sheet(0.6, 0.24, 0.1), X.mesh, 7.55, 4.34, s * 0.605, s * -0.42, s > 0 ? 0 : PI); for (const x of [7.2, 7.55, 7.9]) b.add(cyl(0.014, 0.02, 6), M.steel, x, 4.18, s * 0.69); } }
  b.add(box(0.2, 0.2, 0.24), A.roof, 8.16, 4.12, 0); b.add(box(0.24, 0.03, 0.28), A.silver, 8.16, 4.235, 0); b.add(box(0.2, 0.26, 0.26), M.dark, 8.13, 4.37, 0); b.add(box(0.14, 0.025, 0.29), M.dark, 8.28, 4.505, 0); b.add(cyl(0.095, 0.03, 20), M.black, 8.24, 4.37, 0, 0, 0, PI / 2); b.add(new THREE.SphereGeometry(0.08, 16, 10, 0, PI * 2, 0, PI / 2), A.amber, 8.25, 4.37, 0, 0, 0, -PI / 2, 1, 0.5, 1);
  const bell = new THREE.LatheGeometry([[0.045, 0], [0.05, 0.12], [0.045, 0.2], [0.06, 0.3], [0.09, 0.38], [0.118, 0.42], [0.122, 0.43], [0.112, 0.428], [0.07, 0.34], [0.03, 0.2]].map(([r, h]) => new THREE.Vector2(r, h)), 20); for (const s of sides) { b.add(bell, M.black, 7.86, 4.28, s * 0.9, 0, 0, -PI / 2); b.add(cyl(0.07, 0.1, 14), M.dark, 7.84, 4.28, s * 0.9, 0, 0, PI / 2); b.add(cyl(0.03, 0.2, 8), A.silver, 7.98, 4.15, s * 0.9); b.add(box(0.14, 0.025, 0.14), A.silver, 7.98, 4.06, s * 0.9); b.add(bell, M.black, 7.82, 4.28, s * 0.9, 0, 0, PI / 2, 0.8, 0.72, 0.8); b.add(tubeAlong([new V3(7.84, 4.24, s * 0.9), new V3(7.72, 4.12, s * 0.88), new V3(7.5, 4.08, s * 0.84)], 0.014, 10, 6), A.silver); }

  /* sides of the cab: sliding pane and quarter light, door with its rails and locks, steps below */
  const panes = [[[-0.15, -0.33], [0.02, -0.33], [0.02, 0.33], [-0.15, 0.33]], [[0.05, -0.33], [0.22, -0.33], [0.1, 0.33], [0.05, 0.33]]], soft = (pts, r) => { const h = new THREE.Shape(), n = pts.length; for (let i = 0; i < n; i++) { const p = new THREE.Vector2(...pts[i]), a = new THREE.Vector2(...pts[(i + n - 1) % n]).sub(p).setLength(r).add(p), c = new THREE.Vector2(...pts[(i + 1) % n]).sub(p).setLength(r).add(p); i ? h.lineTo(a.x, a.y) : h.moveTo(a.x, a.y); h.quadraticCurveTo(p.x, p.y, c.x, c.y); } h.closePath(); return h; }, grow = (pts, q) => { const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cY = pts.reduce((t, p) => t + p[1], 0) / pts.length; return pts.map(([x, y]) => [x + Math.sign(x - cx) * q, y + Math.sign(y - cY) * q]); };
  const whole = [[-0.17, -0.35], [0.25, -0.35], [0.12, 0.35], [-0.17, 0.35]], wx = 8.83, wy = 3.12, d0 = 1.72, d1 = 3.56, dw = 0.66, hs = (sh) => new THREE.ShapeGeometry(sh, 8);
  for (const s of sides) {
    hug(hs(soft(grow(whole, 0.07), 0.1)), A.cream, s, wx, wy, 0.008); hug(hs(soft(grow(whole, 0.03), 0.08)), M.rubber, s, wx, wy, 0.014); for (const p of panes) hug(hs(soft(p, 0.05)), M.glass, s, wx, wy, 0.02); hug(box(0.022, 0.66, 0.012), A.cream, s, wx + 0.035, wy, 0.024);
    const z = s * W, ry = s > 0 ? 0 : PI, x = DOOR, at = (y, d) => s * (Sh.hwAt(y) + d);
    b.add(frameGeo(dw, d1 - d0, 0.05, 0.014, 0.014), M.midGrey, x, (d0 + d1) / 2, z + (s > 0 ? -0.012 : -0.002)); b.add(panel(0.44, 0.84, 0.13), A.cream, x, 3.1, at(3.1, 0.006), 0, ry); b.add(panel(0.39, 0.79, 0.11), M.rubber, x, 3.1, at(3.1, 0.013), 0, ry); b.add(panel(0.33, 0.73, 0.085), M.glass, x, 3.1, at(3.1, 0.02), 0, ry);
    for (const y of [2.55, 1.92]) { b.add(box(0.13, 0.2, 0.014), A.cream, x + 0.2, y, z + s * 0.007); b.add(box(0.13, 0.026, 0.035), M.black, x + 0.18, y, z + s * 0.028); b.add(box(0.03, 0.11, 0.02), M.dark, x + 0.23, y, z + s * 0.02); }
    for (const c of sides) { const r = x + c * 0.41; b.add(box(0.1, 1.5, 0.012), A.cream, r, 2.45, z + s * 0.001); b.rod(new V3(r, 1.74, z + s * 0.075), new V3(r, 3.12, z + s * 0.075), 0.016, A.cream, 8); for (const y of [1.78, 2.44, 3.08]) b.add(cyl(0.012, 0.08, 6), A.cream, r, y, z + s * 0.038, PI / 2); }
    b.add(tubeAlong([new V3(x - 0.42, 3.5, at(3.5, 0.015)), new V3(x - 0.4, 3.62, at(3.62, 0.03)), new V3(x, 3.645, at(3.645, 0.035)), new V3(x + 0.4, 3.62, at(3.62, 0.03)), new V3(x + 0.42, 3.5, at(3.5, 0.015))], 0.014, 24, 6), A.silver);
    b.add(box(0.72, 0.04, 0.12), A.step, x, 1.7, z + s * 0.03); b.add(box(0.42, 0.2, 0.014), M.black, x, 1.48, z + s * 0.004); b.add(box(0.44, 0.02, 0.05), A.pale, x, 1.38, z + s * 0.016); b.add(box(0.44, 0.02, 0.03), P, x, 1.59, z + s * 0.01);
    for (const c of sides) b.add(box(0.035, 0.92, 0.05), P, x + c * 0.24, 0.84, s * 1.47); for (const y of [0.42, 0.72, 1.02]) { b.add(box(0.48, 0.03, 0.2), A.step, x, y, s * 1.44); b.add(box(0.48, 0.06, 0.015), P, x, y, s * 1.54); } b.rod(new V3(x - 0.24, 1.28, s * 1.42), new V3(x - 0.24, 1.1, s * 1.47), 0.03, P, 6); b.rod(new V3(x + 0.24, 1.28, s * 1.42), new V3(x + 0.24, 1.1, s * 1.47), 0.03, P, 6);
  }
  b.build(g);

  /* lettering of the front, laid on the skin */
  const face = (mesh, y, z) => { const p = S(y, z, 0.007), a = S(y + 0.02, z), c = S(y - 0.02, z); mesh.position.copy(p); mesh.rotation.order = 'YXZ'; mesh.rotation.y = PI / 2 - Math.atan2(S(y, z - 0.05).x - S(y, z + 0.05).x, 0.1); mesh.rotation.x = -Math.atan2(c.x - a.x, 0.04); g.add(mesh); }, T = (t, h, q = 110) => textDecal(t, `800 ${q}px ${FONT.bar}`, lv.ink || '#23252b', h);
  if (lv.hs) { face(textDecal(lv.zone, `800 90px ${FONT.bar}`, '#dcddd9', 0.2), 1.5, 1.24); face(decal(300, 188, flagDraw, 0.3), 2.3, 0.58); } else { face(T(lv.zone, 0.24), 2.62, 0.7); face(T(lv.shed, 0.24), 2.62, -0.7); }
  face(T(lv.type || 'WAP-7', (lv.type || '').length > 6 ? 0.2 : 0.3), 1.88, (lv.type || '').length > 6 ? 0.96 : 0.9); face(T(lv.number, 0.3), 1.88, lv.hog ? -1.06 : -0.94); if (lv.hog) { face(T('TAIL LAMP', 0.075, 60), 2.12, -0.84); face(T('HOG FITTED LOCO', 0.075, 60), 2.055, -1.0); }
  sideDecal(g, textDecal('CAB-' + (front ? '1' : '2'), `700 60px ${FONT.bar}`, '#ecebe4', 0.09), 6.86, 1.5, W); return g;
}
