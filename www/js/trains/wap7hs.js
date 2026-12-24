// WAP-7HS (CLW, 25 kV AC 3-phase passenger locomotive, Co-Co, 160 km/h).
// Measured from the supplied side, front, roof and three-quarter drawings of 39112 Gomoh (rail level y = 0, middle x = 0).
// Length over buffers 20,562 mm, width 3,160 mm, Co-Co 1,850 + 1,850 mm. Driving cab: wapCab.js.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, shapeFrom, extrude, canvasTex, textDecal, decal, sideDecal, insulatorGeo, tubeAlong, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieCoCo, makePantograph } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { buildWAPCab } from './wapCab.js';

const L = { L2: 9.70, W2: 1.58, y0: 1.30, yTop: 3.94, rc: 0.24, rf: 0.004, nL: 14 };
const SLOPE = 0.36, aNose = Math.atan(SLOPE);
// distance of the nose behind its foremost line: upright skirt, eased into the raked front, then the brow running up to the cab roof
const rake = (y) => {
  if (y <= 1.7) return 0;
  if (y <= 2.2) return SLOPE * (y - 1.7) * (y - 1.7);
  if (y <= 3.62) return 0.09 + (y - 2.2) * SLOPE;
  const d = y - 3.62; return 0.6012 + d * SLOPE + 3.5 * d * d;
};

export const WAP7HS_LIVERIES = {
  gomoh: {
    name: 'Gomoh (GMO) "39112"', type: 'WAP7',
    number: '39112', shed: 'GOMOH', zone: 'ECR',
    base: '#f2f2f0', stripe: '#e3231a', low: '#2b2f38', sideBrand: 'INDIAN RAILWAYS', sideFont: 'en',
    note: 'Matches the supplied drawings of 39112 (side, front, roof and three-quarter view).',
  },
  gzb: {
    name: 'Ghaziabad (GZB) "WAP-7HS 30750"', type: 'WAP-7HS',
    number: '30750', shed: 'GHAZIABAD', zone: 'NR',
    base: '#eceef0', stripe: '#d93326', low: '#363a40', sideBrand: 'INDIAN RAILWAYS', sideFont: 'en', crest: true,
    note: 'Number, crest and colours of WAP-7HS 30750.',
  },
  gzb11577: {
    name: 'Ghaziabad / Howrah "WAP-7HS 11577"', type: 'WAP-7HS',
    number: '11577', shed: 'GHAZIABAD', zone: 'NR',
    base: '#e8eaec', stripe: '#d63628', low: '#34383e', sideBrand: 'भारतीय रेल', sideFont: 'dev',
    note: 'Number and colours of 11577.',
  },
  gzbp7: {
    name: 'Ghaziabad "Navkiran P7 30201"', type: 'WAP-7HS',
    number: '30201', shed: 'GHAZIABAD', zone: 'NR',
    base: '#f1f2f0', stripe: '#e04832', low: '#3f434a', sideBrand: 'भारतीय रेल', sideFont: 'dev', p7: true,
    note: 'Number, colours and P7 lettering of 30201.',
  },
};

function drawIRCrest(c, w, h) {
  const cx = w / 2, cy = h / 2, R = w * 0.43;
  c.fillStyle = '#c82020';
  c.beginPath(); c.arc(cx, cy, R, 0, PI * 2); c.fill();
  c.strokeStyle = '#f5f5f2'; c.lineWidth = w * 0.04;
  c.beginPath(); c.arc(cx, cy, R * 0.86, 0, PI * 2); c.stroke();
  c.strokeStyle = '#ffd24d'; c.lineWidth = w * 0.032;
  c.beginPath(); c.arc(cx, cy, R * 0.54, 0, PI * 2); c.stroke();
  c.fillStyle = '#ffd24d';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.16, cy + Math.sin(a) * R * 0.16);
    c.lineTo(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52);
    c.stroke();
  }
  c.fillStyle = '#ffffff';
  c.font = `800 ${Math.round(w * 0.13)}px ${FONT.bar}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('IR', cx, cy + 1);
}

// Materials every WAP-7HS shares, made once: fine wire mesh and louvres (drawn, not modelled), worn buffer faces, paint shades.
let OWN = null;
function mats() {
  if (OWN) return OWN;
  const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const rep = (t, u, v) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(u, v); t.anisotropy = 4; return t; };
  const mesh = canvasTex(64, 64, (g, w) => { g.fillStyle = '#23211f'; g.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) { g.fillStyle = '#6d6962'; g.fillRect(0, i * 16, w, 6); g.fillStyle = '#85817a'; g.fillRect(i * 16, 0, 5, w); } });
  const slats = canvasTex(32, 128, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = g.createLinearGradient(0, i * 16, 0, i * 16 + 16); v.addColorStop(0, '#8b8f92'); v.addColorStop(0.5, '#4c4f52'); v.addColorStop(1, '#17181a'); g.fillStyle = v; g.fillRect(0, i * 16, w, 16); } });
  const buffer = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#c9cbcc'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(110,104,96,.25)'; for (let i = 0; i < 60; i++) { const a = i * 2.4, r = 30 + (i * 37) % 95; g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, 2 + (i * 7) % 6, 0, 7); g.fill(); }
    g.fillStyle = '#26282b'; g.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * PI * 2, k = 1 + 0.09 * Math.sin(a * 5 + 1) + 0.07 * Math.sin(a * 11) + 0.04 * Math.sin(a * 23); const x = w / 2 + Math.cos(a) * 82 * k, y = w / 2 + Math.sin(a) * 56 * k; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.fill();
  });
  OWN = {
    mesh: std({ map: rep(mesh, 1, 1), roughness: 0.7, metalness: 0.35 }), slats: std({ map: rep(slats, 1, 1), roughness: 0.6, metalness: 0.3 }), buffer: std({ map: buffer, roughness: 0.55, metalness: 0.35 }),
    brow: std({ color: 0x9aa1ab, roughness: 0.42, metalness: 0.3 }), deck: std({ color: 0xc9cccd, roughness: 0.6, metalness: 0.12 }), alloy: std({ color: 0xa4a7a8, roughness: 0.5, metalness: 0.4 }), navy: std({ color: 0x333946, roughness: 0.5, metalness: 0.2 }),
    red: std({ color: 0xd61f22, roughness: 0.4 }), redLens: std({ color: 0x9c1418, roughness: 0.12, metalness: 0.1 }), clear: std({ color: 0xb9c0c4, roughness: 0.12, metalness: 0.55 }), orange: std({ color: 0xb5562a, roughness: 0.8 }), porcelain: std({ color: 0x55302a, roughness: 0.22 }), window: M.glass,
  };
  return OWN;
}
// flat sheet with a drawn pattern repeated every `tile` metres; w along x, h along y, facing +z
const sheet = (w, h, tu, tv = tu) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tu, uv.getY(i) * h / tv); return g; };

export function buildWAP7HS(liveryId = 'gomoh') {
  const lv = WAP7HS_LIVERIES[liveryId] || WAP7HS_LIVERIES.gomoh, X = mats(), Yt = L.yTop, W = L.W2;
  // cross-section: upright sides, a hair narrower above the waist, then the rounded cantrail up to the flat roof deck
  const rows = [];
  for (let i = 0; i <= 18; i++) { const y = L.y0 + (3.60 - L.y0) * (i / 18); rows.push([y, W - 0.02 * Math.max(0, (y - 2.6))]); }
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * PI / 2; rows.push([3.60 + (Yt - 3.60) * Math.sin(a), 1.24 + 0.32 * Math.cos(a)]); }
  const { geos, fx } = locoShell({ ...L, rake, rows });

  const bodyMat = liveryMaterial(L.y0, Yt, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [[1.30, 1.655, lv.low], [1.655, 1.672, '#1d2026'], [2.165, 2.435, lv.stripe], [3.585, 3.61, '#6f757e'], [3.61, Yt, '#959ca7']]);
    g.fillStyle = 'rgba(30,34,40,.13)'; for (const x of [-7.2, -3.85, -1.65, 1.7, 4.0, 7.3]) g.fillRect((x + L.L2) / (2 * L.L2) * w, 0, 2, Y(3.6)); // roof section joints on the cantrail
    g.fillStyle = 'rgba(40,44,50,.10)'; for (const x of [-6.72, 6.72]) g.fillRect((x + L.L2) / (2 * L.L2) * w, Y(3.58), 2, Y(1.67) - Y(3.58));
    const dirt = g.createLinearGradient(0, Y(2.1), 0, Y(1.67)); dirt.addColorStop(0, 'rgba(120,108,88,0)'); dirt.addColorStop(1, 'rgba(120,108,88,.16)'); g.fillStyle = dirt; g.fillRect(0, Y(2.1), w, Y(1.67) - Y(2.1));
  });

  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  for (const geo of geos) { const m = new THREE.Mesh(geo, bodyMat); m.castShadow = m.receiveShadow = true; body.add(m); }
  body.add(cabEnd(1, fx, lv, X), cabEnd(-1, fx, lv, X));

  const b = new Batch();
  b.add(box(18.0, 0.16, 2.96), M.dark, 0, 1.24, 0);
  for (const s of [-1, 1]) {
    const z = s * W, ry = s > 0 ? 0 : PI;
    b.add(box(18.4, 0.035, 0.03), M.dark, 0, 1.31, z + s * 0.006);
    b.add(box(17.0, 0.028, 0.035), X.brow, 0, 3.60, s * 1.572);
    // framed openings: four louvred vents behind cab 2, one tall narrow grille, one big radiator grille
    const vent = (x, y, w, h, split, louvre) => {
      const f = 0.045, zf = s * (W - 0.02 * Math.max(0, y - h / 2 - 2.6) + 0.004); b.add(frameGeo(w, h, 0.02, f, 0.03), louvre ? M.white : X.alloy, x, y, zf - (s > 0 ? 0.004 : 0.026));
      const g = sheet(w - f, h - f, louvre ? 0.3 : 0.12, louvre ? 0.36 : 0.12); b.add(g, louvre ? X.slats : X.mesh, x, y, zf + s * 0.008, 0, ry);
      if (split & 1) b.add(box(w - f, louvre ? 0.03 : 0.022, 0.02), louvre ? M.white : X.alloy, x, y, zf + s * 0.014); if (split & 2) b.add(box(louvre ? 0.05 : 0.022, h - f, 0.02), louvre ? M.white : X.alloy, x, y, zf + s * 0.014);
      if (!louvre) for (const a of [-1, 1]) for (let k = 0; k <= 3; k++) b.add(cyl(0.011, 0.012, 6), M.steel, x + a * (w / 2 - f / 2), y - h / 2 + 0.05 + k * (h - 0.1) / 3, zf + s * 0.03, PI / 2);
    };
    vent(-6.18, 3.24, 1.06, 0.52, 2, true); vent(-6.18, 2.2, 1.06, 0.64, 2, true); vent(-4.1, 3.0, 0.54, 1.12, 1, false); if (!lv.p7) vent(4.14, 2.94, 1.52, 1.27, 3, false);
    // cantrail clips, pipes along the frame, small yellow notices
    for (const x of [-7.2, -5.6, -3.85, -1.65, 0.05, 1.7, 4.0, 5.1, 7.3]) b.add(box(0.05, 0.16, 0.035), X.alloy, x, 3.71, s * 1.535, s * -0.32);
    b.add(cyl(0.022, 5.6, 6), M.black, 0, 1.16, s * 1.36, 0, 0, PI / 2); b.add(cyl(0.016, 5.2, 6), M.steel, 0.1, 1.10, s * 1.40, 0, 0, PI / 2);
    for (const x of [-3.75, 4.85]) b.add(box(0.09, 0.09, 0.008), M.yellow, x, 1.47, z + s * 0.004);
  }

  // underframe between the bogies: compressor and pumps, transformer with its sloping sides, battery box
  b.add(extrude([[-1.0, 1.16], [1.0, 1.16], [0.84, 0.22], [-0.84, 0.22]], 2.3, 0), M.dark, 0, 0, -1.15);
  for (const s of [-1, 1]) {
    b.add(extrude([[-1.28, 1.13], [1.02, 1.13], [0.86, 0.98], [-1.08, 0.98]], 0.12, 0.01), M.dark, 0, 0, s * 1.22 - 0.06);
    for (const x of [-0.62, 0.16]) { b.add(box(0.3, 0.72, 0.08), M.dark, x, 0.6, s * 1.18, 0, 0, 0); b.add(box(0.05, 0.74, 0.12), M.grey, x - 0.17, 0.6, s * 1.19); b.add(box(0.05, 0.74, 0.12), M.grey, x + 0.17, 0.6, s * 1.19); }
    b.add(box(0.05, 0.2, 0.02), M.yellow, 0.66, 0.72, s * 1.2); b.add(box(1.34, 0.72, 0.5), X.alloy, 1.62, 0.6, s * 1.05); b.add(box(1.38, 0.04, 0.54), M.midGrey, 1.62, 0.97, s * 1.05); for (const x of [1.02, 2.22]) for (const y of [0.32, 0.6, 0.88]) b.add(cyl(0.014, 0.012, 6), M.steel, x, y, s * 1.305, PI / 2);
    b.add(box(1.45, 0.05, 0.62), M.dark, -1.75, 0.3, s * 0.98); b.add(cyl(0.17, 0.62, 16), X.alloy, -1.52, 0.5, s * 1.04, 0, 0, PI / 2); b.add(cyl(0.19, 0.06, 16), M.midGrey, -1.86, 0.5, s * 1.04, 0, 0, PI / 2); b.add(box(0.3, 0.26, 0.3), X.alloy, -2.2, 0.5, s * 1.04); b.add(cyl(0.09, 0.5, 12), X.alloy, -2.02, 0.8, s * 1.08, 0, 0, PI / 2); b.add(cyl(0.1, 0.2, 12), M.steel, -1.62, 0.78, s * 1.08); b.add(cyl(0.05, 0.12, 10), M.steel, -2.3, 0.76, s * 1.1, PI / 2); b.add(box(0.16, 0.14, 0.14), X.alloy, -2.66, 1.1, s * 1.36);
    for (const x of [1.1, 1.62, 2.14]) b.add(box(0.07, 0.24, 0.42), M.dark, x, 1.08, s * 1.05); for (const x of [-2.4, -1.75, -1.1]) for (const z of [0.72, 1.26]) b.add(box(0.05, 0.9, 0.03), M.dark, x, 0.75, s * z);
    b.add(tubeAlong([new V3(-2.66, 1.05, s * 1.34), new V3(-2.6, 0.7, s * 1.3), new V3(-2.36, 0.5, s * 1.16)], 0.02, 10, 6), M.black); b.add(tubeAlong([new V3(-1.55, 0.88, s * 1.1), new V3(-1.4, 1.04, s * 1.2), new V3(-1.1, 1.08, s * 1.24)], 0.018, 10, 6), M.steel); b.add(tubeAlong([new V3(1.4, 0.98, s * 1.2), new V3(1.8, 1.04, s * 1.26), new V3(2.5, 1.08, s * 1.3)], 0.018, 10, 6), M.black);
  }

  // roof deck: pale plates with joints, bus bar on brown insulators, resistor grid, breaker, small grilles and hatches
  for (const [x0, x1] of [[-7.18, -3.87], [-3.83, -1.67], [-1.63, 1.68], [1.72, 3.98], [4.02, 7.18]]) b.add(box(x1 - x0, 0.03, 2.44), X.deck, (x0 + x1) / 2, Yt + 0.012, 0);
  const R = Yt + 0.027, busY = R + 0.36, ins = insulatorGeo(0.32, 5, 0.052, 0.112, 14);
  const post = (x, z, y = R) => { b.add(ins, X.porcelain, x, y, z); b.add(cyl(0.05, 0.07, 10), X.alloy, x, y + 0.35, z); };
  for (const x of [-4.14, -3.38, -2.17, -1.14, 1.71, 2.85, 3.42]) { post(x, 0); b.add(box(0.12, 0.05, 0.09), X.alloy, x, busY + 0.02, 0); }
  b.add(cyl(0.019, 3.35, 8), M.steel, -2.63, busY + 0.02, 0, 0, 0, PI / 2); b.add(cyl(0.019, 3.3, 8), M.steel, 2.58, busY + 0.02, 0, 0, 0, PI / 2);
  // resistor grid housing
  b.add(box(1.84, 0.05, 1.34), X.alloy, -0.06, R + 0.03, 0); b.add(box(1.72, 0.36, 1.22), M.black, -0.06, R + 0.22, 0);
  for (const s of [-1, 1]) { b.add(sheet(1.74, 0.36, 0.1), X.mesh, -0.06, R + 0.22, s * 0.625, 0, s > 0 ? 0 : PI); b.add(sheet(1.24, 0.36, 0.1), X.mesh, -0.06 + s * 0.875, R + 0.22, 0, 0, s * PI / 2); for (const y of [0.06, 0.42]) b.add(box(1.84, 0.045, 0.045), X.alloy, -0.06, R + y, s * 0.64); for (const x of [-0.96, -0.06, 0.84]) b.add(box(0.045, 0.4, 0.045), X.alloy, x, R + 0.24, s * 0.64); for (const y of [0.06, 0.42]) b.add(box(0.045, 0.045, 1.3), X.alloy, -0.06 + s * 0.9, R + y, 0); }
  b.add(sheet(1.78, 1.26, 0.1), X.mesh, -0.06, R + 0.415, 0, -PI / 2); b.add(box(0.05, 0.03, 1.36), X.alloy, 0.14, R + 0.44, 0); for (const x of [-0.84, -0.4, 0.7]) b.add(box(0.02, 0.02, 1.28), X.alloy, x, R + 0.43, 0);
  // small intake, breaker with its three posts, second intake, inspection hatch, end hatches
  const lidGrille = (x, z, w, d, m) => { b.add(box(w + 0.08, 0.07, d + 0.08), X.alloy, x, R + 0.03, z); b.add(sheet(w, d, m ? 0.1 : 0.3, m ? 0.1 : 0.36), m ? X.mesh : X.slats, x, R + 0.072, z, -PI / 2); };
  lidGrille(-3.1, -0.68, 0.84, 0.52, true); lidGrille(-1.34, 0.78, 0.82, 0.48, false);
  for (const x of [-2.4, -2.06, -1.72]) post(x, -0.92); b.add(box(0.5, 0.26, 0.34), X.navy, -1.28, R + 0.14, -0.74); b.add(cyl(0.05, 0.2, 10), X.alloy, -1.62, R + 0.2, -0.66, 0, 0, PI / 2); b.rod(new V3(-2.4, busY, -0.92), new V3(-1.72, busY, -0.92), 0.014, M.steel, 6); b.rod(new V3(-1.02, R + 0.24, -0.86), new V3(-0.92, R + 0.36, -1.0), 0.012, M.steel, 6);
  b.add(box(1.18, 0.035, 0.7), X.deck, 2.36, R + 0.016, -0.56); for (const x of [1.86, 2.86]) for (const z of [-0.84, -0.28]) b.add(box(0.07, 0.02, 0.035), X.alloy, x, R + 0.042, z); for (const [x, z] of [[-4.14, -0.66], [3.4, -0.6]]) { b.add(cyl(0.07, 0.02, 14), X.alloy, x, R + 0.01, z); b.add(cyl(0.045, 0.026, 12), X.deck, x, R + 0.016, z); }
  for (const z of [-0.5, 0.4]) b.add(box(0.36, 0.05, 0.72), X.alloy, 7.0, R + 0.02, z); b.add(box(0.54, 0.05, 0.38), X.alloy, -6.95, R + 0.02, 0.5);
  b.build(body);

  // lettering
  const txt = (t, f, px, col, h) => textDecal(t, `800 ${px}px ${f}`, col, h);
  if (lv.p7) {
    sideDecal(body, decal(1400, 760, (c, w, h) => { c.fillStyle = '#33363b'; c.font = `700 880px ${FONT.bar}`; c.textAlign = 'center'; c.fillText('P', w * 0.33, h * 0.93); c.fillText('7', w * 0.67, h * 0.93); }, 1.5), 4.6, 2.72, W);
    sideDecal(body, txt('नवकिरण', FONT.dev, 110, '#33363b', 0.34), -2.6, 1.93, W);
  }
  sideDecal(body, lv.sideFont === 'en' ? txt(lv.sideBrand, FONT.bar, 200, '#1b1e23', 1.16) : txt(lv.sideBrand, FONT.dev, 190, '#23262b', 0.92), 0, 3.06, W - 0.004);
  sideDecal(body, txt(lv.number, FONT.bar, 128, '#1b1e23', 0.5), 0, 1.93, W);
  if (lv.crest) sideDecal(body, decal(256, 256, drawIRCrest, 0.62), -5.35, 2.62, W);
  sideDecal(body, decal(420, 92, (g, w, h) => { g.strokeStyle = '#e9eae8'; g.lineWidth = 7; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#f2f2ef'; g.textAlign = 'center'; g.textBaseline = 'middle'; let z = 76; g.font = `800 ${z}px ${FONT.bar}`; while (g.measureText(lv.shed).width > w - 36) g.font = `800 ${z -= 2}px ${FONT.bar}`; g.fillText(lv.shed, w / 2, h * 0.55); }, 0.18), 0, 1.485, W);

  // yellow single-arm pantographs with red horns; the pan heads stand over the outer ends
  const pOpts = { armMat: M.yellow, headMat: M.yellow, hornMat: X.red, insulMat: X.porcelain, insulR: 0.105 };
  const pF = makePantograph(R, pOpts); pF.group.position.x = 4.98; pF.group.rotation.y = PI;
  const pR = makePantograph(R, pOpts); pR.group.position.x = -4.98; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  // bogies: the family's fabricated Co-Co frame with air cylinders, sand boxes and the high-speed yaw dampers
  const bogie = (end) => {
    const bg = bogieCoCo({ lifeguard: end }), e = new Batch(), dome = new THREE.SphereGeometry(0.1, 12, 8);
    for (const s of [-1, 1]) {
      for (const x of [-2.28, 0.28, 1.72]) { b1(e, x * end, s, dome); }
      const X0 = end * 2.72; e.add(box(0.36, 0.36, 0.3), M.dark, X0, 0.86, s * 1.22); e.add(extrude([[-0.18, 0], [0.18, 0], [0.08, -0.24], [-0.08, -0.24]], 0.26, 0), M.dark, X0, 0.68, s * 1.22 - 0.13); e.add(box(0.4, 0.04, 0.34), M.grey, X0, 1.05, s * 1.22); e.add(cyl(0.02, 0.4, 6), M.black, X0 - end * 0.02, 0.3, s * 1.1, 0, 0, end * -0.15);
      for (const ax of [-1.85, 0, 1.85]) { e.add(box(0.3, 0.24, 0.07), M.dark, ax, 0.55, s * 1.24); e.add(box(0.2, 0.1, 0.012), M.grey, ax, 0.57, s * 1.282); e.rod(new V3(ax + 0.34, 0.62, s * 1.24), new V3(ax + 0.38, 1.02, s * 1.24), 0.042, M.grey, 10); e.rod(new V3(ax + 0.34, 0.5, s * 1.24), new V3(ax + 0.35, 0.72, s * 1.24), 0.024, M.steel, 8); }
      e.rod(new V3(-0.75, 0.9, s * 1.3), new V3(0.5, 1.1, s * 1.3), 0.04, M.steel, 8); e.add(cyl(0.056, 0.55, 12), M.black, -0.2, 0.99, s * 1.3, 0, 0, PI / 2 - 0.16);
      e.add(tubeAlong([new V3(-1.1, 1.12, s * 1.3), new V3(-1.02, 0.94, s * 1.34), new V3(-0.6, 0.86, s * 1.32), new V3(-0.5, 0.7, s * 1.24)], 0.013, 12, 5), X.alloy); e.add(tubeAlong([new V3(1.08, 1.14, s * 1.3), new V3(1.1, 0.9, s * 1.34), new V3(1.02, 0.72, s * 1.26)], 0.013, 10, 5), M.yellow);
    }
    e.build(bg.group); return bg;
  };
  function b1(e, x, s, dome) { e.add(cyl(0.1, 0.36, 14), M.grey, x, 1.12, s * 1.3, 0, 0, PI / 2); for (const q of [-1, 1]) { e.add(dome, M.grey, x + q * 0.18, 1.12, s * 1.3); e.add(box(0.03, 0.22, 0.05), M.steel, x + q * 0.1, 1.12, s * 1.3); } }
  const bogies = [{ ...bogie(1), x: 5.75 }, { ...bogie(-1), x: -5.75 }];

  const v = makeVehicle({ group, body, bogies, length: 20.562, mass: 109, kind: 'loco', pantos: [pF, pR], name: 'WAP-7HS', cab: { x: 8.2, y: 3.2, z: -0.74, pitch: -0.16, yaw: -0.2, fov: 66 } });
  v.headlight = { x: 9.6, y: 2.3 }; v.cabKit = () => buildWAPCab({ fx, slope: SLOPE }); // interior, built for the train the player drives
  v.decals = collectDecals(body);
  return v;
}

// One end of the locomotive; the rear end is the same thing turned round.
function cabEnd(sign, fx, lv, X) {
  const g = new THREE.Group(); if (sign < 0) g.rotation.y = PI; const b = new Batch(), W = L.W2, front = sign > 0;
  // fittings on the raked front: local x out of the skin, y up the slope, z across
  const rakeM = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const lean = (y) => (y < 2.2 ? Math.atan(Math.max(0, 2 * SLOPE * (y - 1.7))) : aNose);
  const on = (y) => rakeM.makeRotationZ(lean(y)).setPosition(fx(y), y, 0);
  const put = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => b.addM(geo, m, new THREE.Matrix4().multiplyMatrices(rakeM, part.compose(new V3(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), new V3(1, 1, 1))));
  const rod = (p, r, m, seg = 5) => { for (let i = 1; i < p.length; i++) b.rod(p[i - 1].clone().applyMatrix4(rakeM), p[i].clone().applyMatrix4(rakeM), r, m, seg); };

  // windscreens in rubber, each behind its cage of upright bars, with the wiper between
  on(3.27);
  for (const z of [-0.615, 0.615]) {
    put(panel(1.04, 0.78, 0.11), M.rubber, 0.007, 0, z, 0, PI / 2); put(panel(0.97, 0.71, 0.09), M.glass, 0.014, 0, z, 0, PI / 2);
    const cw = 1.13, ch = 0.82, r = 0.12, pts = []; for (let k = 0; k <= 24; k++) { const c = Math.floor(k / 6) % 4, a = (k % 6) / 6 * PI / 2 + c * PI / 2, sx = [1, -1, -1, 1][c], sy = [1, 1, -1, -1][c]; pts.push(new V3(0.075, sy * (ch / 2 - r) + Math.sin(a) * r, z + sx * (cw / 2 - r) + Math.cos(a) * r)); }
    rod(pts, 0.011, M.black, 6); for (let i = 1; i < 17; i++) put(box(0.009, i < 2 || i > 15 ? ch - 0.1 : ch - 0.01, 0.009), M.black, 0.075, 0, z - cw / 2 + i * cw / 17);
    for (const y of [-0.27, 0.27]) { put(box(0.014, 0.014, cw), M.black, 0.086, y, z); for (const s of [-1, 1]) { put(cyl(0.03, 0.03, 10), M.black, 0.05, y, z + s * (cw / 2 + 0.03), 0, 0, PI / 2); put(box(0.07, 0.018, 0.018), M.black, 0.04, y, z + s * (cw / 2 + 0.03)); } }
    const px = z - 0.09; rod([new V3(0.05, -0.47, px), new V3(0.045, -0.12, px + 0.16)], 0.011, M.black); rod([new V3(0.03, -0.3, px + 0.09), new V3(0.03, 0.2, px + 0.3)], 0.009, M.black); put(cyl(0.032, 0.06, 10), M.black, 0.03, -0.47, px, 0, 0, PI / 2);
  }
  // handrail bent round the lamp panel
  on(2.4); { const P = (y, z) => new V3(0.075, (y - 2.4) / Math.cos(aNose), z); rod([P(2.0, 1.26), P(2.68, 1.235), P(2.74, 1.18), P(2.74, -1.18), P(2.68, -1.235), P(2.0, -1.26)], 0.014, M.white, 7); for (const [y, z] of [[2.74, 1.1], [2.74, 0.37], [2.74, -0.37], [2.74, -1.1], [2.02, 1.26], [2.02, -1.26]]) { const p = P(y, z); put(cyl(0.012, 0.09, 6), M.steel, 0.035, p.y, z, 0, 0, PI / 2); } }
  // twin headlight, marker and tail lamps, two sockets below
  on(2.3);
  put(box(0.03, 0.34, 0.54), X.alloy, 0.012, 0, 0); put(box(0.036, 0.29, 0.49), M.white, 0.014, 0, 0);
  for (const z of [-0.12, 0.12]) { put(cyl(0.118, 0.05, 24), M.chrome, 0.03, 0, z, 0, 0, PI / 2); put(cyl(0.1, 0.02, 24), front ? M.lens : X.clear, 0.052, 0, z, 0, 0, PI / 2); }
  for (const z of [-1.07, 1.07]) { put(panel(0.22, 0.43, 0.04), X.alloy, 0.012, 0, z, 0, PI / 2); put(frameGeo(0.22, 0.43, 0.04, 0.025, 0.03), M.white, 0.004, 0, z, 0, PI / 2); put(frameGeo(0.155, 0.33, 0.06, 0.018, 0.04), X.alloy, 0.006, 0, z, 0, PI / 2); put(cyl(0.062, 0.03, 18), M.chrome, 0.026, 0.085, z, 0, 0, PI / 2); put(cyl(0.05, 0.016, 18), front ? M.lens : X.clear, 0.04, 0.085, z, 0, 0, PI / 2); put(cyl(0.062, 0.03, 18), M.chrome, 0.026, -0.085, z, 0, 0, PI / 2); put(cyl(0.055, 0.016, 18), front ? X.redLens : M.lensRed, 0.04, -0.085, z, 0, 0, PI / 2); }
  on(2.02); for (const z of [-0.075, 0.075]) { put(box(0.05, 0.13, 0.09), X.alloy, 0.025, 0, z); put(cyl(0.012, 0.02, 6), M.steel, 0.05, 0.05, z, 0, 0, PI / 2); put(cyl(0.012, 0.02, 6), M.steel, 0.05, -0.05, z, 0, 0, PI / 2); }
  on(2.2); put(box(0.02, 0.05, 0.08), M.white, 0.01, -0.03, -0.64); put(cyl(0.007, 0.16, 6), M.white, 0.03, 0.05, -0.64);

  // jumper boxes with hinged lids, chequered steps on brackets
  const xf = L.L2;
  for (const s of [-1, 1]) { b.add(box(0.13, 0.16, 0.2), X.alloy, xf + 0.05, 1.75, s * 0.49, 0, 0, 0.25); b.add(box(0.025, 0.18, 0.23), M.midGrey, xf + 0.125, 1.76, s * 0.49, 0, 0, 0.25); b.add(box(0.012, 0.09, 0.13), X.alloy, xf + 0.142, 1.765, s * 0.49, 0, 0, 0.25); for (const q of [-1, 1]) { b.add(box(0.05, 0.05, 0.025), M.steel, xf + 0.1, 1.83, s * 0.49 + q * 0.12); b.add(box(0.16, 0.03, 0.02), M.grey, xf + 0.06, 1.69, s * 0.49 + q * 0.12); } b.add(cyl(0.015, 0.28, 8), M.steel, xf + 0.08, 1.85, s * 0.49, PI / 2); b.add(cyl(0.015, 0.28, 8), M.steel, xf + 0.13, 1.67, s * 0.49, PI / 2); }
  for (const [z, w] of [[0.93, 0.56], [0, 0.64], [-0.93, 0.56]]) { b.add(box(0.2, 0.03, w), M.grey, xf + 0.09, 1.61, z); b.add(box(0.012, 0.045, w), M.dark, xf + 0.19, 1.605, z); for (const s of [-1, 1]) b.rod(new V3(xf + 0.16, 1.6, z + s * w * 0.36), new V3(xf + 0.01, 1.38, z + s * w * 0.36), 0.014, M.dark, 5); }

  // buffer beam, side cheeks, buffers with worn faces
  b.add(box(0.5, 0.42, 2.84), M.dark, xf - 0.3, 1.1, 0); b.add(box(0.5, 0.03, 3.0), M.black, xf - 0.28, 1.315, 0);
  const cheek = extrude([[-0.7, 1.3], [0.0, 1.3], [0.0, 0.34], [-0.12, 0.24], [-0.7, 0.34]], 0.05, 0.006); for (const s of [-1, 1]) { b.add(cheek, M.dark, xf - 0.04, 0, s * 1.4 - 0.025); for (let k = 0; k < 4; k++) b.add(cyl(0.02, 0.012, 8), M.black, xf - 0.5 + k * 0.09, 0.78, s * 1.436, PI / 2); }
  for (const s of [-1, 1]) {
    const z = s * 0.978, y = 1.105; b.add(box(0.05, 0.44, 0.44), M.dark, xf - 0.03, y, z); b.add(cyl(0.155, 0.32, 20), M.dark, xf + 0.13, y, z, 0, 0, PI / 2); b.add(cyl(0.17, 0.05, 20), M.grey, xf + 0.29, y, z, 0, 0, PI / 2); b.add(cyl(0.115, 0.24, 16), M.steel, xf + 0.4, y, z, 0, 0, PI / 2);
    b.add(cyl(0.255, 0.045, 32), X.alloy, xf + 0.535, y, z, 0, 0, PI / 2); b.add(new THREE.CircleGeometry(0.248, 32), X.buffer, xf + 0.571, y, z, 0, PI / 2);
  }
  // coupler, screw coupling box, brake hoses with their cocks
  b.add(box(0.5, 0.22, 0.26), M.dark, xf + 0.18, 1.06, 0); b.add(box(0.24, 0.34, 0.2), M.dark, xf + 0.46, 1.08, 0.13); b.add(box(0.22, 0.32, 0.13), M.dark, xf + 0.48, 1.08, -0.12); b.add(cyl(0.05, 0.4, 12), M.grey, xf + 0.46, 1.08, -0.02); b.add(box(0.1, 0.2, 0.1), M.grey, xf + 0.4, 1.02, -0.26);
  b.add(box(0.16, 0.14, 0.4), X.orange, xf + 0.06, 1.12, 0.56); b.add(cyl(0.03, 0.05, 10), X.alloy, xf + 0.08, 1.21, 0.5);
  const hose = (p, r, m = M.rubber) => b.add(tubeAlong(p.map(([x, y, z]) => new V3(xf + x, y, z)), r, 18, 7), m);
  hose([[0.06, 1.0, 0.6], [0.16, 0.82, 0.56], [0.2, 0.6, 0.52], [0.16, 0.44, 0.6], [0.14, 0.38, 0.66]], 0.028); hose([[0.06, 0.98, 0.42], [0.15, 0.8, 0.38], [0.17, 0.6, 0.36], [0.12, 0.46, 0.33]], 0.026); hose([[0.05, 0.98, -0.34], [0.16, 0.86, -0.32], [0.18, 0.62, -0.3], [0.15, 0.44, -0.36], [0.14, 0.36, -0.42]], 0.028); hose([[0.2, 0.95, -0.08], [0.24, 0.74, -0.08], [0.24, 0.6, -0.09], [0.16, 0.48, -0.06]], 0.036);
  b.add(cyl(0.034, 0.05, 10), M.yellow, xf + 0.2, 0.66, 0.53); b.add(cyl(0.046, 0.06, 10), M.grey, xf + 0.245, 0.74, -0.08); for (const [y, z] of [[0.36, 0.67], [0.35, -0.42]]) b.add(box(0.06, 0.06, 0.09), M.white, xf + 0.14, y, z, 0.6); b.add(box(0.03, 0.03, 0.2), M.yellow, xf + 0.09, 0.62, -0.7); b.add(box(0.03, 0.03, 0.18), X.red, xf + 0.09, 0.5, -0.66, 0.1); b.add(cyl(0.02, 0.5, 8), M.steel, xf + 0.05, 0.86, -0.72, PI / 2);

  // cattle guard: open lattice of rods leaning back a little, its frame cut away at the lower corners
  const yb = 0.25, yt = 0.88, gx = (y) => xf + 0.05 - (yt - y) * 0.12, half = (y) => 1.38 - 0.24 * Math.max(0, 1 - (y - yb) / 0.17);
  for (let i = 0; i <= 18; i++) { const z = -1.3 + i * 2.6 / 18, y0 = Math.abs(z) > 1.14 ? yb + 0.17 * (Math.abs(z) - 1.14) / 0.24 : yb; b.rod(new V3(gx(y0), y0, z), new V3(gx(yt), yt, z), 0.009, M.dark, 5); }
  for (let k = 1; k < 7; k++) { const y = lerpY(yb, yt, k / 7); b.rod(new V3(gx(y) + 0.012, y, -half(y)), new V3(gx(y) + 0.012, y, half(y)), 0.009, M.dark, 5); }
  b.add(box(0.1, 0.05, 2.76), M.dark, gx(yt), yt + 0.01, 0); b.add(box(0.13, 0.09, 2.3), M.dark, gx(yb), yb - 0.02, 0); b.add(box(0.34, 0.03, 2.2), M.black, gx(yb) - 0.2, yb - 0.02, 0);
  for (const s of [-1, 1]) { b.rod(new V3(gx(0.42), 0.42, s * 1.38), new V3(gx(yt), yt, s * 1.38), 0.028, M.dark, 6); b.rod(new V3(gx(0.42), 0.42, s * 1.38), new V3(gx(yb), yb, s * 1.13), 0.032, M.dark, 6); b.add(box(0.05, 0.2, 0.13), M.dark, gx(yb) + 0.05, yb + 0.02, s * 0.98); }
  b.add(box(0.03, 0.62, 2.5), M.black, xf - 0.42, 0.62, 0);

  // cab roof: pyramid brow, air-conditioner box, hooded roof lamp, horns
  { const y0 = L.yTop - 0.002, y1 = 4.14, xb = 7.2, base = [[xb, -1.25], [xb, 1.25], [fx(L.yTop) - 0.08, 1.25], [fx(L.yTop), 1.08], [fx(L.yTop), -1.08], [fx(L.yTop) - 0.08, -1.25]], top = [[xb, -0.6], [xb, 0.6], [8.06, 0.6], [8.1, 0.52], [8.1, -0.52], [8.06, -0.6]], p = [];
    for (let i = 0; i < 6; i++) { const k = (i + 1) % 6, A = [base[i][0], y0, base[i][1]], B = [base[k][0], y0, base[k][1]], C = [top[k][0], y1, top[k][1]], D = [top[i][0], y1, top[i][1]]; p.push(...A, ...B, ...C, ...A, ...C, ...D); } for (let i = 1; i < 5; i++) p.push(top[0][0], y1, top[0][1], top[i][0], y1, top[i][1], top[i + 1][0], y1, top[i + 1][1]);
    const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); h.computeVertexNormals(); b.add(h, X.brow); }
  b.add(box(0.86, 0.38, 0.8), X.alloy, 7.42, 4.28, 0); b.add(box(0.9, 0.03, 0.84), M.midGrey, 7.42, 4.48, 0); for (const s of [-1, 1]) for (const x of [7.06, 7.42, 7.78]) b.add(cyl(0.012, 0.012, 6), M.steel, x, 4.15, s * 0.405, PI / 2);
  b.add(box(0.2, 0.2, 0.22), X.alloy, 8.14, 4.12, 0); b.add(box(0.3, 0.27, 0.25), X.navy, 8.12, 4.34, 0); b.add(box(0.16, 0.03, 0.28), X.navy, 8.32, 4.47, 0); b.add(box(0.03, 0.03, 0.29), X.navy, 8.27, 4.21, 0); b.add(cyl(0.085, 0.02, 18), M.black, 8.275, 4.35, 0, 0, 0, PI / 2);
  const horn = new THREE.LatheGeometry([[0.02, 0], [0.026, 0.2], [0.036, 0.3], [0.06, 0.38], [0.1, 0.43], [0.105, 0.44], [0.094, 0.435], [0.05, 0.36], [0.02, 0.28]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
  for (const z of [-0.64, 0.64]) { b.add(horn, X.alloy, 8.16, 4.22, z, 0, 0, -PI / 2); b.add(cyl(0.05, 0.07, 10), X.alloy, 8.14, 4.22, z, 0, 0, PI / 2); b.add(cyl(0.022, 0.2, 8), X.alloy, 8.2, 4.12, z); b.add(box(0.13, 0.02, 0.13), X.alloy, 8.2, 4.05, z); }
  b.add(box(0.16, 0.12, 0.12), M.midGrey, 7.9, 4.16, 0.34); b.add(tubeAlong([new V3(7.5, 4.12, 0.42), new V3(7.62, 4.13, 0.5), new V3(7.8, 4.14, 0.42)], 0.018, 8, 6), X.alloy);

  // sides of the cab: sliding window with raked front pane, door with steps and rails
  const dy = 3.14, frameS = shapeFrom([[-0.5, -0.38], [0.48, -0.38], [0.275, 0.36], [0.23, 0.38], [-0.46, 0.38], [-0.5, 0.34]]), pane = [[[-0.43, -0.31], [-0.06, -0.31], [-0.06, 0.31], [-0.43, 0.31]], [[0.0, -0.31], [0.385, -0.31], [0.22, 0.31], [0.0, 0.31]]]; for (const p of pane) frameS.holes.push(shapeFrom(p));
  const winFrame = new THREE.ExtrudeGeometry(frameS, { depth: 0.022, bevelEnabled: false }), panes = pane.map((p) => new THREE.ShapeGeometry(shapeFrom(p.map(([x, y]) => [x * 1.02, y * 1.02]))));
  const dx = 7.45, dw = 0.7, d0 = 1.67, d1 = 3.6;
  for (const s of [-1, 1]) {
    const z = s * W, zu = s * (W - 0.01), ry = s > 0 ? 0 : PI;
    b.add(winFrame, M.white, 8.55, dy, zu + (s > 0 ? -0.006 : -0.016)); for (const p of panes) b.add(p, M.glass, 8.55, dy, zu + s * 0.006); for (const p of pane) for (let i = 0; i < 4; i++) { const a = p[i], c = p[(i + 1) % 4]; b.rod(new V3(8.55 + a[0], dy + a[1], zu + s * 0.012), new V3(8.55 + c[0], dy + c[1], zu + s * 0.012), 0.009, M.rubber, 4); }
    b.add(frameGeo(dw, d1 - d0, 0.07, 0.014, 0.012), M.midGrey, dx, (d0 + d1) / 2, z + (s > 0 ? -0.008 : -0.004)); b.add(panel(0.5, 0.68, 0.07), M.rubber, dx, 3.14, z + s * 0.005, 0, ry); b.add(panel(0.44, 0.62, 0.05), M.glass, dx, 3.14, z + s * 0.011, 0, ry);
    for (const y of [2.66, 1.93]) { b.add(box(0.13, 0.12, 0.012), X.alloy, dx + 0.19, y, z + s * 0.006); b.add(box(0.12, 0.022, 0.03), M.black, dx + 0.17, y, z + s * 0.024); } b.add(box(0.012, 1.8, 0.02), M.midGrey, dx - dw / 2 + 0.02, 2.6, z + s * 0.006);
    for (const x of [6.98, 7.92]) { b.rod(new V3(x, 1.72, z + s * 0.07), new V3(x, 3.02, z + s * 0.07), 0.015, M.white, 7); for (const y of [1.74, 3.0]) b.add(cyl(0.012, 0.08, 6), M.white, x, y, z + s * 0.035, PI / 2); }
    b.add(box(0.74, 0.03, 0.1), M.grey, dx, 1.65, z + s * 0.03); b.add(box(0.4, 0.17, 0.02), M.black, dx, 1.48, z + s * 0.004); b.add(box(0.4, 0.02, 0.05), M.steel, dx, 1.4, z + s * 0.012);
  }
  b.build(g);

  // lettering on the nose and beside the door
  const face = (mesh, y, z) => { mesh.position.set(fx(y) + 0.008, y, z); mesh.rotation.order = 'YXZ'; mesh.rotation.y = PI / 2; mesh.rotation.x = -lean(y); g.add(mesh); };
  const T = (t, col, h, px = 110) => textDecal(t, `800 ${px}px ${FONT.bar}`, col, h);
  face(T(lv.type, '#1b1e23', lv.type.length > 5 ? 0.24 : 0.3), 1.86, 0.98); face(T(lv.number, '#1b1e23', 0.3), 1.86, -1.02); face(T(lv.zone, '#f0f1ef', 0.24, 90), 1.48, 1.3); face(decal(300, 188, flagDraw, 0.32), 2.3, 0.6);
  sideDecal(g, T('CAB-' + (front ? '1' : '2'), '#f0f0ee', 0.13, 60), 6.95, 1.48, W);
  return g;
}
const lerpY = (a, b, t) => a + (b - a) * t;
