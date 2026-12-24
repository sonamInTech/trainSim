// WAP-7 AD (BLW Varanasi, aerodynamic cab, 25 kV AC, Co-Co). Measured from the supplied side, front, roof and three-quarter
// drawings of 37873 (rail level y = 0, middle x = 0, x towards cab 1, z to the right). Driving cab: adCab.js.
// The bent nose is one function: skin(y, z) gives a point of the painted surface, and every fitting on it is laid on that.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, extrude, canvasTex, decal, textDecal, sideDecal, insulatorGeo, tubeAlong, clamp, lerp, smooth, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieCoCo, makePantograph, locoMats, sheet } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { buildADCab } from './adCab.js';

export const WAP7AD_LIVERIES = {
  tkd: { name: 'Tughlakabad · 37873', number: '37873', base: '#f3f2ef', stripe: '#f5510b', low: '#3f4246', roof: '#b3b8bf',
    note: 'Matches the supplied drawings of 37873 (side, front, roof and three-quarter view).' },
};
const W = 1.576, NOSE = 9.85, BEAM = 9.45, y0 = 1.30, yTop = 4.08, rc = 0.55, SOLE = 1.667, S0 = 2.224, S1 = 2.524, sides = [-1, 1];
// Distance of the nose behind its foremost line: rolls under below the lamps, swells just under the stripe, then leans back at 45°.
const rake = (y) => {
  if (y < 2) return 0.28 * ((2 - y) / 0.7) ** 2;
  const d = y - 2; return d < 0.9 ? 0.5556 * d * d : 0.45 + (d - 0.9);
};
const rows = [];
for (let i = 0; i <= 34; i++) rows.push([y0 + (3.8 - y0) * (i / 34), W]);
for (let i = 1; i <= 8; i++) { const a = (i / 8) * PI / 2; rows.push([3.8 + (yTop - 3.8) * Math.sin(a), 1.24 + (W - 1.24) * Math.cos(a)]); }
const hwAt = (y) => { let k = 1; while (k < rows.length - 1 && rows[k][0] < y) k++; const [a, h] = rows[k - 1], [c, j] = rows[k]; return lerp(h, j, clamp((y - a) / (c - a), 0, 1)); };
// the cabs draw in towards the roof, and the front is bowed in plan
const bend = (p) => { const s = Math.sign(p.x), ax = Math.abs(p.x), k = smooth(7.3, 8.9, ax), z = p.z; p.z = z * (1 - 0.085 * k * clamp((p.y - 2.4) / 1.6, 0, 1)); p.x -= s * 0.09 * k * (z / W) ** 2; return p; };
const ts = [0, 0.012, 0.025, 0.04, 0.055, 0.07, 0.085, 0.1, 0.12, 0.16, 0.3, 0.5, 0.7, 0.84, 0.88, 0.9, 0.915, 0.93, 0.945, 0.96, 0.975, 0.988, 1];

let AD = null; // materials of this type, made once
function mats() {
  if (AD) return AD; const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const led = canvasTex(128, 128, (g, w) => { const c = w / 2; g.fillStyle = '#8c9296'; g.fillRect(0, 0, w, w); const spot = (x, y, r) => { const v = g.createRadialGradient(x, y, 0, x, y, r); v.addColorStop(0, '#ffffff'); v.addColorStop(0.45, '#dfe5e8'); v.addColorStop(0.8, '#8f979c'); v.addColorStop(1, '#5f666a'); g.fillStyle = v; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }; spot(c, c, 13); for (let i = 0; i < 8; i++) spot(c + Math.cos(i * PI / 4) * 38, c + Math.sin(i * PI / 4) * 38, 14); });
  const lamp = canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#3f454a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7b838a'; g.lineWidth = 3; g.strokeRect(24, 40, 80, 72); g.fillStyle = '#626a70'; g.fillRect(27, 43, 74, 66); g.lineWidth = 2; for (let i = 0; i < 6; i++) g.strokeRect(30 + i * 6, 46 + i * 5.4, 68 - i * 12, 60 - i * 11); for (let i = 0; i < 7; i++) { g.strokeStyle = i % 2 ? '#a7aeb3' : '#6c747a'; g.lineWidth = 4; g.beginPath(); g.arc(64, 176, 45 - i * 6.4, 0, 7); g.stroke(); } const v = g.createLinearGradient(0, 0, w, h); v.addColorStop(0, 'rgba(210,225,235,.28)'); v.addColorStop(0.5, 'rgba(210,225,235,.03)'); g.fillStyle = v; g.fillRect(0, 0, w, h); });
  // the glass seen from outside: sky-blue tint, darker towards the sill
  const glass = canvasTex(1024, 512, (g, w, h) => {
    const X = (z) => (0.5 - z / 2.4) * w, Y = (y) => (1 - (y - 2.98) / 1.12) * h, trap = (g2, m) => { const t = 1.07 + m, b = 0.9 + m, a = Y(3.885 + m * 0.7), c = Y(3.06 - m * 0.7), r = 46; const p = [[X(t), a], [X(-t), a], [X(-b), c], [X(b), c]]; g2.beginPath(); g2.moveTo((p[0][0] + p[1][0]) / 2, a); for (let i = 1; i <= 4; i++) { const q = p[i % 4], n = p[(i + 1) % 4]; g2.arcTo(q[0], q[1], n[0], n[1], r); } g2.closePath(); };
    trap(g, 0.045); g.fillStyle = '#101317'; g.fill(); trap(g, 0); const v = g.createLinearGradient(0, Y(3.9), 0, Y(3.05)); v.addColorStop(0, '#4d7490'); v.addColorStop(0.13, '#6e9cba'); v.addColorStop(0.16, '#5f8dab'); v.addColorStop(1, '#456f8c'); g.fillStyle = v; g.fill(); g.strokeStyle = 'rgba(200,225,240,.35)'; g.lineWidth = 3; trap(g, -0.02); g.stroke();
    const slot = (m, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(X(0.86 + m), Y(4.058 + m * 0.5), 2 * (0.86 + m) / 2.4 * w, (0.075 + m) / 1.12 * h, 40); g.fill(); }; slot(0.024, '#101317'); slot(0, '#3f6780');
  });
  const slats = canvasTex(32, 128, (g, w, h) => { for (let i = 0; i < 8; i++) { const v = g.createLinearGradient(0, i * 16, 0, i * 16 + 16); v.addColorStop(0, '#d6d9da'); v.addColorStop(0.55, '#a5a9ab'); v.addColorStop(0.62, '#4a4d50'); v.addColorStop(1, '#2c2e31'); g.fillStyle = v; g.fillRect(0, i * 16, w, 16); } }); slats.wrapS = slats.wrapT = THREE.RepeatWrapping;
  AD = {
    louvre: std({ map: slats, roughness: 0.5, metalness: 0.3 }),
    // running gear in dark grey (Sona's choice, not the khaki of the drawings), and a lighter shade for tanks, boxes and covers. Vertex colours carry shadow and dust (soil)
    paint: std({ color: 0x404347, roughness: 0.62, metalness: 0.06, vertexColors: true }), pale: std({ color: 0x5b5f63, roughness: 0.5, metalness: 0.06, vertexColors: true }), wheel: std({ color: 0x44474a, roughness: 0.6, metalness: 0.25 }), rim: std({ color: 0xd2d3d2, roughness: 0.28, metalness: 0.55 }), silver: std({ color: 0xb4b9c0, roughness: 0.42, metalness: 0.4 }), tin: std({ color: 0xc6cacf, roughness: 0.45, metalness: 0.3 }), amber: std({ color: 0xf2a00f, roughness: 0.42 }), socket: std({ color: 0x1b36a6, roughness: 0.38 }), cream: std({ color: 0xdedbd2, roughness: 0.5 }), orange: std({ color: 0xe8562a, roughness: 0.5 }), brown: std({ color: 0xa4683c, roughness: 0.7 }), rust: std({ color: 0x7a4128, roughness: 0.85 }),
    led: std({ map: led, roughness: 0.25, metalness: 0.25 }), lamp: std({ map: lamp, roughness: 0.16, metalness: 0.1 }), glass: new THREE.MeshPhysicalMaterial({ map: glass, transparent: true, roughness: 0.12, metalness: 0.05, clearcoat: 0.6, envMapIntensity: 0.55, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  return AD;
}

// Depth for the painted running gear: parts high under the body and far in lie in shadow, low ones carry brown brake dust.
function soil(root, A) {
  root.updateMatrixWorld(true); const p = new V3(), low = new THREE.Color(0.94, 0.86, 0.78);
  root.traverse((o) => {
    if (!o.isMesh || (o.material !== A.paint && o.material !== A.pale) || !o.geometry.attributes.color) return; const g = o.geometry, a = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); const under = Math.abs(p.x) < 8.6 && p.y < 1.29, ny = n.getY(i);
      let k = 1; if (under) { k = 1 - 0.3 * smooth(0.95, 1.24, p.y); k *= lerp(0.5, 1, smooth(0.75, 1.24, Math.abs(p.z))); if (ny < -0.5) k *= 0.55; else if (ny > 0.5) k *= 1.08; }
      const d = clamp(0.75 * (1 - smooth(0.25, 0.95, p.y)) + 0.12 * Math.sin(p.x * 5.1 + p.z * 3.7) * Math.sin(p.x * 11.3), 0, 0.8); c.setXYZ(i, k * lerp(1, low.r, d), k * lerp(1, low.g, d), k * lerp(1, low.b, d));
    } c.needsUpdate = true;
  });
}

export function buildWAP7AD(liveryId = 'tkd') {
  const lv = WAP7AD_LIVERIES[liveryId] || WAP7AD_LIVERIES.tkd, X = locoMats(), A = mats();
  const { geos: [shell, cap, back], fx, xF } = locoShell({ L2: NOSE, W2: W, y0, yTop, rc, rf: 0.05, rake, rows, ts, capUV: true });
  const p3 = new V3(); for (const g of [shell, cap, back]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { bend(p3.fromBufferAttribute(p, i)); p.setXYZ(i, p3.x, p3.y, p3.z); } g.computeVertexNormals(); }
  // a point of the front surface at height y, offset gap metres along its normal
  const raw = (y, z) => { const h = hwAt(y); return bend(new V3(xF(y, clamp(z, -h, h), h), y, clamp(z, -h, h))); }, e1 = new V3(), e2 = new V3();
  const skin = (y, z, gap = 0) => { const p = raw(y, z); if (gap) { const d = 0.012; e1.copy(raw(y + d, z)).sub(raw(y - d, z)); e2.copy(raw(y, z + d)).sub(raw(y, z - d)); e1.cross(e2).normalize(); if (e1.x < 0) e1.negate(); p.addScaledVector(e1, gap); } return p; };
  const flank = (x, y) => bend(new V3(x, y, hwAt(y))).z; // half width of the side at (x, y)

  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const DOOR = 7.1, sidePaint = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [[y0, SOLE, lv.low], [SOLE, SOLE + 0.012, '#2b2d30'], [S0, S1, lv.stripe]]);
    const px = (x, y) => w * (0.5 + x / (2 * (fx(y) - rc))), ys = (S0 + S1) / 2;
    g.fillStyle = lv.base; for (const s of sides) { const a = px(s * 6.6, ys), c = px(s * 7.62, ys); g.fillRect(Math.min(a, c), Y(S1) - 1, Math.abs(c - a), Y(S0) - Y(S1) + 2); }
    { const a = px(-6.35, 3.9), c = px(6.35, 3.9); g.fillStyle = lv.roof; g.fillRect(a, 0, c - a, Y(3.835)); g.fillStyle = '#7d828a'; g.fillRect(a, Y(3.845), c - a, 4); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(a, Y(3.93), c - a, 5); }
    const dirt = g.createLinearGradient(0, Y(2.1), 0, Y(SOLE)); dirt.addColorStop(0, 'rgba(120,108,88,0)'); dirt.addColorStop(1, 'rgba(120,108,88,.12)'); g.fillStyle = dirt; g.fillRect(0, Y(2.1), w, Y(SOLE) - Y(2.1));
  });
  const endPaint = liveryMaterial(y0, yTop, (g, w, h, Y) => {
    bands(g, w, Y, lv.base, [[S0, S1, lv.stripe]]); const Z = (z) => w * (0.5 - z / (2 * W));
    for (const s of sides) { g.fillStyle = lv.low; g.beginPath(); g.moveTo(Z(s * W), Y(SOLE)); g.quadraticCurveTo(Z(s * 1.47), Y(1.36), Z(s * 1.2), Y(y0)); g.lineTo(Z(s * W), Y(y0)); g.fill(); }
    g.fillStyle = '#15171a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 58px Arial, ${FONT.sans}`; g.fillText('WAP 7', Z(1.12), Y(1.88)); g.fillText(lv.number, Z(-1.1), Y(1.88));
    g.strokeStyle = 'rgba(70,72,74,.7)'; g.lineWidth = 2.5; g.strokeRect(Z(0.645), Y(2.965), Z(-0.645) - Z(0.645), Y(2.6) - Y(2.965)); g.fillStyle = '#5b5e60'; for (const z of [0.61, -0.61]) for (const y of [2.935, 2.63]) { g.beginPath(); g.arc(Z(z), Y(y), 5, 0, 7); g.fill(); }
    g.save(); g.translate(Z(0.24), Y(2.945)); flagDraw(g, Z(-0.24) - Z(0.24), Y(2.665) - Y(2.945)); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 0, Z(-0.24) - Z(0.24), Y(2.665) - Y(2.945)); g.restore();
  }, { w: 1024, h: 1024 });
  for (const [geo, m] of [[shell, sidePaint], [cap, endPaint], [back, endPaint]]) { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; body.add(o); }
  { const u = back.attributes.uv, c = cap.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 1 - c.getX(i)); } // rear lettering reads the right way round
  for (const s of sides) body.add(cabEnd(s, { fx, skin, flank, X, A, lv, DOOR }));

  const b = new Batch(), P = A.paint;
  b.add(box(17.9, 0.16, 2.96), P, 0, 1.24, 0);
  for (const s of sides) {
    const z = s * W, ry = s > 0 ? 0 : PI;
    b.add(box(12.7, 0.02, 0.05), A.silver, 0, 3.835, z + s * 0.006); for (let i = 0; i < 14; i++) b.add(cyl(0.016, 0.014, 8), M.steel, -6.05 + i * 0.93, 3.9, s * (hwAt(3.9) + 0.006), PI / 2);
    // four black intakes in bolted frames, two aluminium louvres
    const bolts = (x, y, w, h, nx, ny, r, m, d) => { for (let i = 0; i <= nx; i++) for (const q of sides) b.add(cyl(r, 0.012, 6), m, x - w / 2 + (w * i) / nx, y + q * h / 2, z + s * d, PI / 2); for (let j = 1; j < ny; j++) for (const q of sides) b.add(cyl(r, 0.012, 6), m, x + q * w / 2, y - h / 2 + (h * j) / ny, z + s * d, PI / 2); };
    for (const x of [5.45, 4.59]) for (const [y, h] of [[3.295, 0.57], [2.27, 0.78]]) { b.add(frameGeo(0.7, h, 0.03, 0.07, 0.034), M.black, x, y, z - (s > 0 ? 0.004 : 0.03)); const g = sheet(0.6, h - 0.1, 0.05); b.add(g, X.mesh, x, y, z + s * 0.012, 0, ry); b.add(new THREE.PlaneGeometry(0.6, h - 0.1), M.black, x, y, z + s * 0.006, 0, ry); bolts(x, y, 0.635, h - 0.065, 3, 3, 0.013, M.chrome, 0.034); }
    for (const x of [1.15, -5.95]) { b.add(frameGeo(0.9, 1.2, 0.03, 0.07, 0.03), A.silver, x, 3.08, z - (s > 0 ? 0.004 : 0.026)); b.add(sheet(0.78, 1.08, 0.3, 0.44), A.louvre, x, 3.08, z + s * 0.009, 0, ry); b.add(box(0.014, 1.06, 0.02), A.silver, x, 3.08, z + s * 0.014); bolts(x, 3.08, 0.83, 1.13, 2, 4, 0.012, M.steel, 0.03); }
    // long pipes above the transformer
    for (const [y, r] of [[1.17, 0.022], [1.09, 0.02]]) b.add(cyl(r, 2.8, 8), P, -0.35, y, s * 1.42, 0, 0, PI / 2); for (const x of [-1.7, -0.9, -0.2, 0.5, 1.0]) b.add(box(0.05, 0.17, 0.05), P, x, 1.13, s * 1.42);
  }
  // between the bogies: transformer with black straps, battery boxes, compressor side with its valves
  b.add(box(1.5, 0.72, 2.3), M.black, -0.25, 0.62, 0); b.add(box(5.2, 0.8, 1.3), M.black, -0.3, 0.78, 0);
  for (const s of sides) {
    b.add(extrude([[-1.68, 1.05], [1.0, 1.05], [0.76, 0.96], [0.62, 0.86], [-1.1, 0.86], [-1.26, 0.96]], 0.05, 0.004), P, 0, 0, s * 1.36 - 0.025);
    for (const x of [-0.6, 0.12]) { b.add(box(0.16, 0.78, 0.1), M.black, x, 0.6, s * 1.18); b.add(box(0.06, 0.7, 0.03), M.dark, x, 0.6, s * 1.235); } for (const x of [-0.92, -0.25, 0.42]) b.add(cyl(0.018, 0.012, 8), M.steel, x, 0.32, s * 1.155, PI / 2);
    b.add(box(0.42, 0.5, 0.4), A.pale, -1.25, 0.56, s * 1.12); b.add(cyl(0.035, 0.014, 8), M.steel, -1.25, 0.42, s * 1.325, PI / 2); b.add(tubeAlong([new V3(-1.33, 0.8, s * 1.2), new V3(-1.33, 0.93, s * 1.2), new V3(-1.17, 0.93, s * 1.2), new V3(-1.17, 0.8, s * 1.2)], 0.02, 10, 6), P);
    b.add(box(1.2, 0.76, 0.5), A.pale, -2.12, 0.6, s * 1.1); b.add(box(1.24, 0.03, 0.54), P, -2.12, 0.99, s * 1.1); b.add(box(1.1, 0.06, 0.4), M.dark, -2.12, 0.2, s * 1.08); for (let i = 0; i < 5; i++) for (const y of [0.29, 0.91]) b.add(cyl(0.02, 0.014, 8), M.steel, -2.64 + i * 0.26, y, s * 1.355, PI / 2); for (const x of [-2.6, -2.1, -1.62]) b.add(box(0.09, 0.22, 0.1), P, x, 1.08, s * 1.2);
    b.add(box(1.3, 0.05, 0.5), M.dark, 1.42, 0.24, s * 1.0); b.add(box(1.2, 0.5, 0.2), M.dark, 1.4, 0.66, s * 0.78); b.add(cyl(0.13, 0.12, 20), A.pale, 1.72, 0.76, s * 1.2, PI / 2); b.add(cyl(0.1, 0.02, 20), A.rim, 1.72, 0.76, s * 1.265, PI / 2); b.add(box(0.24, 0.42, 0.2), P, 1.75, 0.5, s * 1.08); b.add(box(0.2, 0.15, 0.06), A.silver, 1.86, 0.4, s * 1.24); b.add(cyl(0.05, 0.5, 10), P, 1.38, 0.74, s * 1.14, 0, 0, PI / 2); b.add(box(0.12, 0.17, 0.14), A.pale, 1.5, 0.75, s * 1.16); b.add(box(0.24, 0.28, 0.18), A.pale, 1.02, 0.8, s * 1.18); b.add(box(0.28, 0.26, 0.16), A.silver, 1.04, 0.45, s * 1.18); b.add(cyl(0.025, 0.02, 8), A.orange, 1.04, 0.5, s * 1.265, PI / 2); b.add(cyl(0.05, 0.2, 10), P, 1.02, 1.03, s * 1.18); for (const x of [0.84, 1.44, 2.0]) b.add(box(0.05, 0.96, 0.05), M.dark, x, 0.7, s * 0.95);
    b.add(tubeAlong([new V3(2.0, 1.12, s * 1.3), new V3(1.98, 0.98, s * 1.3), new V3(1.7, 0.96, s * 1.3), new V3(1.3, 0.98, s * 1.28)], 0.022, 14, 6), P); b.add(tubeAlong([new V3(1.36, 1.1, s * 1.26), new V3(1.3, 0.92, s * 1.24), new V3(1.16, 0.84, s * 1.22)], 0.015, 10, 6), P);
  }

  // roof: grey plates, three aluminium housings on the centre line, posts and bus bar between the pantographs
  const seams = [-6.35, -2.94, -0.27, 0.26, 2.93, 6.35]; for (let i = 0; i < 5; i++) b.add(box(seams[i + 1] - seams[i] - 0.03, 0.03, 2.44), A.silver, (seams[i] + seams[i + 1]) / 2, yTop + 0.012, 0);
  const R = yTop + 0.027, ins = insulatorGeo(0.3, 5, 0.055, 0.118, 14), bus = R + 0.35;
  const lid = (x, z, w, d, h) => { const t = 0.05, g = new THREE.BoxGeometry(w, h - 0.07, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * t, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * t); g.computeVertexNormals(); b.add(box(w + 0.07, 0.07, d + 0.07), A.silver, x, R + 0.035, z); b.add(g, A.tin, x, R + 0.07 + (h - 0.07) / 2, z); for (const s of sides) { for (let i = 0; i < 4; i++) b.add(cyl(0.013, 0.012, 6), M.steel, x - w * 0.42 + (w * 0.84 * i) / 3, R + 0.035, z + s * (d / 2 + 0.04), PI / 2); for (const q of [-0.32, 0.32]) b.add(box(0.05, 0.12, 0.02), A.silver, x + q * w, R + 0.14, z + s * (d / 2 - 0.01), s * -0.3); } };
  lid(0.18, 0, 1.86, 0.86, 0.36); lid(1.86, 0, 0.9, 0.74, 0.31); lid(-1.82, 0, 1.02, 0.78, 0.33); lid(1.36, 0.7, 0.44, 0.26, 0.2);
  for (const x of [3.33, 2.52, -1.02, -2.56, -3.33]) { b.add(ins, X.porcelain, x, R, 0); b.add(cyl(0.05, 0.05, 10), M.dark, x, R + 0.32, 0); b.add(box(0.13, 0.05, 0.1), M.steel, x, bus, 0); }
  for (const [a, c] of [[4.2, 2.3], [-2.3, -4.2]]) b.add(cyl(0.02, a - c, 8), M.steel, (a + c) / 2, bus + 0.01, 0, 0, 0, PI / 2); b.add(cyl(0.02, 0.5, 8), M.steel, 1.25, R + 0.27, 0, 0, 0, PI / 2); b.add(cyl(0.018, 0.5, 8), M.steel, -1.0, bus + 0.01, 0, 0, 0, PI / 2);
  for (const s of sides) for (const e of sides) { b.add(box(0.27, 0.16, 0.23), A.tin, e * 6.62, R + 0.06, s * 0.9); b.add(box(0.31, 0.03, 0.27), A.silver, e * 6.62, R + 0.15, s * 0.9); }
  b.build(body);

  const T = (t, col, h, f = FONT.bar, px = 100) => textDecal(t, `700 ${px}px ${f}`, col, h);
  sideDecal(body, T('भारतीय रेल', '#15171a', 0.92, FONT.dev, 190), -1.8, 3.2, W); for (const x of [4.32, 1.24]) sideDecal(body, decal(128, 128, (g) => { g.fillStyle = '#f2f3f0'; g.textAlign = 'center'; g.font = `700 58px ${FONT.bar}`; g.fillText('LIFT', 64, 50); g.fillRect(60, 62, 8, 26); g.beginPath(); g.moveTo(46, 84); g.lineTo(82, 84); g.lineTo(64, 108); g.fill(); }, 0.24), x, 1.47, W);

  const pOpts = { armMat: A.amber, headMat: A.amber, hornMat: A.amber, insulMat: X.porcelain, insulR: 0.115, stripMat: A.brown };
  const pF = makePantograph(R, pOpts); pF.group.position.x = 5.1; pF.group.rotation.y = PI;
  const pR = makePantograph(R, pOpts); pR.group.position.x = -5.1; pR.target = 1; pR.set(1);
  body.add(pF.group, pR.group);

  // bogies in the same grey-green: big sand hoppers at both ends, air cylinders, dampers, axle-box arms
  const bogie = (end) => {
    const bg = bogieCoCo({ lifeguard: end, paint: P }), e = new Batch(), dome = new THREE.SphereGeometry(0.115, 14, 8);
    for (const s of sides) {
      const z = s * 1.27;
      for (const q of sides) {
        const x = q * 2.62; e.add(box(0.92, 0.06, 0.4), P, x, 1.0, s * 1.2); e.add(box(0.84, 0.2, 0.36), A.pale, x, 0.88, s * 1.2); e.add(extrude([[-0.42, 0], [0.42, 0], [0.15, -0.3], [-0.15, -0.3]], 0.34, 0.004), A.pale, x, 0.78, s * 1.2 - 0.17); e.add(box(0.24, 0.12, 0.26), A.pale, x, 0.42, s * 1.2); e.add(box(0.28, 0.05, 0.12), P, x, 1.05, s * 1.24); for (const c of sides) { e.add(box(0.05, 0.44, 0.3), P, x + c * 0.45, 0.84, s * 1.2); for (const y of [0.7, 0.96]) e.add(cyl(0.015, 0.012, 6), M.steel, x + c * 0.45, y, s * 1.355, PI / 2); }
        e.add(tubeAlong([new V3(x, 0.38, s * 1.12), new V3(x - q * 0.1, 0.24, s * 1.0), new V3(x - q * 0.2, 0.14, s * 0.88)], 0.02, 10, 6), M.black);
        const c = q * 1.62; e.add(cyl(0.115, 0.4, 16), A.pale, c, 1.13, z, 0, 0, PI / 2); for (const k of sides) { e.add(dome, A.pale, c + k * 0.2, 1.13, z); e.add(box(0.025, 0.25, 0.06), P, c + k * 0.12, 1.13, z); } e.add(cyl(0.035, 0.12, 8), P, c - q * 0.37, 1.13, z, 0, 0, PI / 2); e.add(tubeAlong([new V3(c - q * 0.42, 1.13, z), new V3(c - q * 0.6, 1.1, z), new V3(c - q * 0.7, 0.98, z)], 0.013, 10, 5), P);
      }
      for (const ax of [-1.85, 0, 1.85]) {
        e.add(box(0.32, 0.26, 0.08), A.pale, ax, 0.55, s * 1.24); e.add(cyl(0.13, 0.05, 16), A.pale, ax, 0.546, s * 1.3, PI / 2); e.add(cyl(0.07, 0.03, 12), A.pale, ax, 0.546, s * 1.335, PI / 2); for (let i = 0; i < 6; i++) e.add(cyl(0.013, 0.012, 6), M.steel, ax + Math.cos(i * PI / 3) * 0.1, 0.546 + Math.sin(i * PI / 3) * 0.1, s * 1.33, PI / 2);
        e.rod(new V3(ax + 0.36, 0.66, s * 1.24), new V3(ax + 0.36, 1.12, s * 1.24), 0.055, P, 12); e.rod(new V3(ax + 0.36, 0.5, s * 1.24), new V3(ax + 0.36, 0.7, s * 1.24), 0.03, M.steel, 8);
        e.add(tubeAlong([new V3(ax - 0.05, 0.7, s * 1.28), new V3(ax, 0.84, s * 1.33), new V3(ax + 0.1, 0.8, s * 1.33), new V3(ax + 0.12, 0.66, s * 1.3)], 0.013, 12, 5), A.pale);
      }
      e.rod(new V3(-0.75, 0.94, s * 1.31), new V3(0.55, 1.1, s * 1.31), 0.04, M.steel, 8); e.add(cyl(0.055, 0.55, 12), P, -0.2, 1.01, s * 1.31, 0, 0, PI / 2 - 0.12);
      for (const x of [-0.93, 0.93]) { e.add(box(0.2, 0.34, 0.1), P, x, 0.66, s * 1.4 - s * 0.1); e.add(box(0.26, 0.04, 0.14), P, x, 0.48, s * 1.3); } e.add(tubeAlong([new V3(1.0, 1.18, s * 1.34), new V3(0.98, 0.94, s * 1.4), new V3(1.1, 0.86, s * 1.4), new V3(1.18, 1.02, s * 1.34)], 0.018, 14, 6), M.black);
    }
    // wheels as drawn: khaki discs, bright rolled rims; black depth behind them instead of daylight
    for (const s of sides) { const back = s > 0 ? 0 : PI; for (const ax of [-1.85, 0, 1.85]) { e.add(new THREE.RingGeometry(0.462, 0.545, 44), A.rim, ax, 0.546, s * 0.92, 0, back); e.add(new THREE.RingGeometry(0.19, 0.468, 40), A.wheel, ax, 0.546, s * 0.891, 0, back); } e.add(box(5.5, 0.86, 0.02), M.black, 0, 0.74, s * 0.7); }
    e.build(bg.group); return bg;
  };
  const bogies = [{ ...bogie(1), x: 5.75 }, { ...bogie(-1), x: -5.75 }];

  const v = makeVehicle({ group, body, bogies, length: 20.562, mass: 123, kind: 'loco', pantos: [pF, pR], name: 'WAP-7 AD', cab: { x: 7.92, y: 3.28, z: -0.7, pitch: -0.2, yaw: -0.08, fov: 66 } });
  soil(group, A); v.headlight = { x: 9.8, y: 2.38 }; v.cabKit = () => buildADCab({ skin, flank, fx, rc }); // interior, built for the train the player drives
  v.decals = collectDecals(body);
  return v;
}

// One end of the locomotive; the rear end is the same thing turned round.
function cabEnd(sign, { fx, skin, flank, X, A, lv, DOOR }) {
  const g = new THREE.Group(); if (sign < 0) g.rotation.y = PI; const b = new Batch(), front = sign > 0, P = A.paint, I4 = new THREE.Matrix4();
  // lay a part on the nose: its x is the height above the paint, y and z are taken as they are. y0/z0 shift it
  const lay = (geo, m, dy = 0, dz = 0, gap = 0) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const q = skin(p.getY(i) + dy, p.getZ(i) + dz, p.getX(i) + gap); p.setXYZ(i, q.x, q.y, q.z); } geo.computeVertexNormals(); b.addM(geo, m, I4); };
  const S = (y, z, gap) => skin(y, z, gap), rod = (a, c, r, m, n = 6) => b.rod(a, c, r, m, n);
  // lay a part on the side of the cab: its z is the height above the paint
  const hug = (geo, m, s, x, y, gap = 0) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const px = p.getX(i) + x, py = p.getY(i) + y; p.setXYZ(i, px, py, s * (flank(px, py) + p.getZ(i) + gap)); } geo.computeVertexNormals(); b.addM(geo, m, I4); };

  // windscreen with the slim light above it, rubber seal, wipers on double arms
  { const nu = 30, nv = 24, p = [], uv = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const z = 1.2 - (2.4 * i) / nu, y = 2.98 + (1.1 * j) / nv, q = skin(Math.min(y, yTop - 0.004), z, 0.008); p.push(q.x, q.y, q.z); uv.push(i / nu, (y - 2.98) / 1.12); if (i && j) { const k = j * (nu + 1) + i; ix.push(k - nu - 2, k - nu - 1, k, k, k - 1, k - nu - 2); } } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(ix); o.computeVertexNormals(); const m = new THREE.Mesh(o, A.glass); m.renderOrder = 1; g.add(m); }
  { const pts = []; for (const [z, y] of [[-0.86, 3.045], [-0.4, 3.04], [0, 3.04], [0.4, 3.04], [0.86, 3.045], [0.935, 3.11], [1.0, 3.45], [1.09, 3.84], [1.02, 3.9], [0.5, 3.905], [0, 3.905], [-0.5, 3.905], [-1.02, 3.9], [-1.09, 3.84], [-1.0, 3.45], [-0.935, 3.11]]) pts.push(S(y, z, 0.006)); b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35), 90, 0.017, 6, true), M.rubber); }
  for (const s of sides) {
    lay(box(0.03, 0.055, 0.2, 1, 1, 2), M.black, 2.86, s * 0.4, 0.015); for (const d of [-0.075, 0.075]) lay(cyl(0.014, 0.02, 8).rotateZ(PI / 2), M.steel, 2.86, s * 0.4 + d, 0.035); const k0 = [S(2.86, s * 0.37, 0.05), S(2.86, s * 0.44, 0.05)], k1 = [S(3.0, s * 0.44, 0.075), S(3.02, s * 0.51, 0.075)], k2 = [S(3.55, s * 0.765, 0.07), S(3.57, s * 0.79, 0.07)];
    for (const i of [0, 1]) { rod(k0[i], k1[i], 0.017, M.black, 8); rod(k1[i], k2[i], 0.011, M.black); } rod(S(3.16, s * 0.715, 0.045), S(3.8, s * 0.835, 0.045), 0.012, M.rubber); rod(S(3.3, s * 0.75, 0.062), S(3.72, s * 0.83, 0.062), 0.008, M.black); lay(box(0.03, 0.05, 0.05), M.black, 3.56, s * 0.78, 0.06);
  }
  // twin LED headlight in its oval, marker units, two blue jumper sockets on hinged plates, small covers between
  const yS = (S0 + S1) / 2; const ov = panel(0.47, 0.235, 0.117); ov.rotateY(PI / 2); lay(ov, M.midGrey, yS, 0, 0.012);
  for (const z of [-0.107, 0.107]) { const r = new THREE.CircleGeometry(0.1, 24); r.rotateY(PI / 2); lay(r, front ? A.led : X.clear, yS, z, 0.03); const t = new THREE.TorusGeometry(0.1, 0.01, 6, 28); t.rotateY(PI / 2); lay(t, M.chrome, yS, z, 0.026); if (front) { const c = new THREE.CircleGeometry(0.055, 18); c.rotateY(PI / 2); lay(c, M.lens, yS, z, 0.036); } }
  for (const s of sides) {
    lay(box(0.05, 0.53, 0.27, 1, 8, 2), M.black, 2.34, s * 1.05, 0.02); const f = new THREE.PlaneGeometry(0.215, 0.47, 2, 8); f.rotateY(PI / 2); lay(f, A.lamp, 2.34, s * 1.05, 0.05); const o = new THREE.CircleGeometry(0.052, 18); o.rotateY(PI / 2); lay(o, front ? M.lens : M.lensRed, 2.257, s * 1.05, 0.056);
    const sy = s > 0 ? 2.05 : 1.76, sz = s * 0.57, q = S(sy + 0.03, sz, 0.09); lay(box(0.02, 0.38, 0.3, 1, 4, 1), A.cream, sy, sz, 0.012); lay(box(0.07, 0.03, 0.31), A.cream, sy + 0.17, sz, 0.04); b.add(cyl(0.115, 0.13, 20, 0.095), A.socket, q.x, q.y, q.z, 0, 0, -PI / 2 - 0.35); b.add(cyl(0.125, 0.022, 20), A.socket, q.x + 0.045, q.y - 0.018, q.z, 0, 0, -PI / 2 - 0.35); b.add(box(0.05, 0.07, 0.1), A.socket, q.x + 0.05, q.y + 0.09, q.z, 0, 0, -0.35); b.add(box(0.05, 0.05, 0.08), A.socket, q.x + 0.02, q.y - 0.135, q.z, 0, 0, -0.35);
    for (const d of sides) { rod(S(sy + 0.05, sz + d * 0.135, 0.03), S(sy - 0.17, sz + d * 0.135, 0.09), 0.009, A.cream); lay(box(0.05, 0.05, 0.03), A.cream, sy + 0.04, sz + d * 0.135, 0.03); } rod(S(sy - 0.17, sz - 0.135, 0.09), S(sy - 0.17, sz + 0.135, 0.09), 0.009, A.cream);
  }
  for (const z of [-0.08, 0.08]) { lay(box(0.03, 0.13, 0.14), A.cream, 2.07, z, 0.015); for (const d of [-0.055, 0.055]) lay(cyl(0.007, 0.01, 6).rotateZ(PI / 2), M.steel, 2.12, z + d, 0.034); } lay(box(0.03, 0.15, 0.13), A.cream, 1.925, 0, 0.015); lay(cyl(0.012, 0.012, 8).rotateZ(PI / 2), M.dark, 1.93, 0, 0.034); lay(box(0.03, 0.05, 0.02), M.brass, 2.07, 0.07, 0.04); lay(new THREE.PlaneGeometry(0.08, 0.02).rotateY(PI / 2), A.socket, 2.075, -0.08, 0.032);

  // buffer beam and side cheeks in the frame colour; long buffers with an orange ring and worn heads
  b.add(box(0.7, 0.5, 2.96), P, BEAM - 0.35, 1.07, 0); b.add(box(0.36, 0.05, 2.7), P, BEAM - 0.02, 1.31, 0); const cheek = extrude([[-0.95, 1.31], [-0.3, 1.31], [-0.3, 0.28], [-0.95, 0.38]], 0.05, 0.006); for (const s of sides) { b.add(cheek, P, BEAM, 0, s * 1.47 - 0.025); for (let k = 0; k < 3; k++) b.add(box(0.075, 0.035, 0.012), M.black, BEAM - 0.8 + k * 0.14, 0.8, s * 1.505); b.add(cyl(0.05, 0.01, 16), P, BEAM - 0.62, 1.1, s * 1.505, PI / 2); }
  for (const s of sides) {
    const z = s * 0.978, y = 1.105, x = BEAM; b.add(box(0.05, 0.46, 0.46), P, x + 0.02, y, z); for (const c of sides) for (const d of sides) b.add(cyl(0.028, 0.03, 6), M.steel, x + 0.055, y + c * 0.18, z + d * 0.18, 0, 0, PI / 2); b.add(cyl(0.15, 0.44, 20), P, x + 0.24, y, z, 0, 0, PI / 2); b.add(box(0.3, 0.03, 0.05), P, x + 0.22, y + 0.155, z); b.add(cyl(0.165, 0.05, 20), A.orange, x + 0.46, y, z, 0, 0, PI / 2); b.add(cyl(0.12, 0.3, 18), M.steel, x + 0.62, y, z, 0, 0, PI / 2);
    b.add(cyl(0.15, 0.06, 28, 0.262), X.alloy, x + 0.785, y, z, 0, 0, -PI / 2); b.add(cyl(0.262, 0.03, 32), X.alloy, x + 0.82, y, z, 0, 0, PI / 2); b.add(new THREE.CircleGeometry(0.256, 32), X.buffer, x + 0.838, y, z, 0, PI / 2);
  }
  // centre buffer coupler, screw coupling beside it, brake pipes with their cocks and hoses
  const K = (x, y, z) => new V3(BEAM + x, y, z), hose = (p, r = 0.03, m = M.rubber) => b.add(tubeAlong(p.map((q) => K(...q)), r, 22, 8), m);
  b.add(box(0.5, 0.2, 0.26), P, BEAM + 0.24, 1.1, 0.02); b.add(box(0.26, 0.4, 0.27), P, BEAM + 0.56, 1.11, 0.17); b.add(box(0.2, 0.42, 0.16), P, BEAM + 0.5, 1.11, -0.12); b.add(box(0.05, 0.2, 0.12), A.rust, BEAM + 0.6, 1.13, 0.0); b.add(cyl(0.035, 0.12, 10), M.dark, BEAM + 0.6, 1.1, 0); b.add(box(0.22, 0.12, 0.2), P, BEAM + 0.5, 1.3, 0.02); b.add(box(0.012, 0.07, 0.07), A.rust, BEAM + 0.697, 1.22, 0.16); b.add(box(0.012, 0.05, 0.06), A.rust, BEAM + 0.697, 0.97, 0.13); b.add(box(0.16, 0.16, 0.14), P, BEAM + 0.42, 1.1, -0.27);
  b.add(box(0.1, 0.13, 0.42), P, BEAM + 0.2, 1.08, 0.5); b.add(box(0.1, 0.24, 0.1), P, BEAM + 0.2, 0.97, 0.36); b.add(box(0.09, 0.07, 0.17), A.cream, BEAM + 0.22, 1.18, 0.33); b.add(cyl(0.018, 0.42, 8), P, BEAM + 0.3, 1.38, -0.36); b.add(box(0.13, 0.2, 0.12), P, BEAM + 0.3, 1.12, -0.36); b.add(cyl(0.06, 0.05, 14), P, BEAM + 0.38, 1.02, -0.32, 0, 0, PI / 2); b.add(cyl(0.05, 0.14, 12), A.rust, BEAM + 0.3, 0.82, -0.37); b.add(cyl(0.055, 0.07, 12), P, BEAM + 0.3, 0.92, -0.37); hose([[0.32, 0.9, -0.52], [0.34, 0.92, -0.62], [0.36, 0.78, -0.62], [0.36, 0.66, -0.48], [0.34, 0.66, -0.36]], 0.032, P); b.add(cyl(0.06, 0.12, 14), P, BEAM + 0.34, 0.67, -0.42, 0, 0, PI / 2); b.add(box(0.03, 0.05, 0.1), X.red, BEAM + 0.4, 0.98, -0.46);
  b.add(cyl(0.035, 0.18, 10), A.amber, BEAM + 0.2, 1.17, -0.56, PI / 2); b.add(cyl(0.025, 0.16, 10), A.amber, BEAM + 0.2, 1.2, -0.54); b.add(box(0.03, 0.28, 0.02), A.amber, BEAM + 0.26, 1.21, -0.65); b.add(cyl(0.038, 0.06, 10), A.cream, BEAM + 0.2, 1.07, -0.54);
  hose([[0.2, 1.04, 0.5], [0.28, 0.86, 0.5], [0.36, 0.7, 0.58], [0.36, 0.6, 0.72], [0.32, 0.58, 0.84]]); hose([[0.2, 0.92, 0.32], [0.3, 0.74, 0.36], [0.38, 0.54, 0.46], [0.38, 0.44, 0.6], [0.34, 0.43, 0.7]]); hose([[0.2, 1.04, -0.54], [0.3, 0.86, -0.58], [0.38, 0.66, -0.72], [0.38, 0.57, -0.9], [0.32, 0.57, -1.02]]); hose([[0.34, 0.64, -0.42], [0.4, 0.54, -0.52], [0.4, 0.47, -0.68], [0.34, 0.47, -0.86]]); for (const [x, y, z] of [[0.32, 0.58, 0.88], [0.34, 0.43, 0.74], [0.32, 0.57, -1.06], [0.34, 0.47, -0.9]]) { b.add(cyl(0.042, 0.08, 10), A.cream, BEAM + x, y, z, PI / 2); b.add(box(0.05, 0.1, 0.04), A.cream, BEAM + x, y, z); }
  // cattle guard: painted lattice bent to a shallow plough, frame with cut corners, rail brackets
  const gx = (y, z) => BEAM + 0.24 - 0.1 * (Math.abs(z) / 1.3) ** 2 + 0.05 * (0.9 - y), yb = 0.3, cut = (z) => Math.max(yb, yb + (Math.abs(z) - 1.12) * 0.9), G = (y, z, d = 0) => new V3(gx(y, z) + d, y, z);
  for (let i = 0; i <= 18; i++) { const z = -1.26 + i * 0.14; b.rod(G(cut(z), z), G(0.92, z), i === 9 ? 0.018 : 0.0095, P, 5); } for (const y of [0.45, 0.57, 0.69, 0.81]) for (let i = 0; i < 8; i++) { const a = -1.3 + i * 0.325; b.rod(G(y, a, 0.012), G(y, a + 0.325, 0.012), 0.011, P, 5); }
  for (let i = 0; i < 8; i++) { const a = -1.12 + i * 0.28, c = a + 0.28, m = (a + c) / 2, p = G(yb - 0.03, m); b.add(box(0.05, 0.13, 0.285), P, p.x, p.y, m, 0, Math.atan2(gx(yb, a) - gx(yb, c), 0.28) * -1, 0); } for (const s of sides) { const a = G(yb - 0.02, s * 1.12), c = G(0.47, s * 1.33); b.rod(a, c, 0.045, P, 6); b.rod(c, G(0.93, s * 1.33), 0.045, P, 6); const q = G(0.32, s * 0.94, 0.05); b.add(box(0.04, 0.24, 0.17), P, q.x, 0.3, q.z); b.add(box(0.05, 0.06, 0.2), P, q.x, 0.19, q.z); b.add(box(0.012, 0.09, 0.02), M.black, q.x + 0.024, 0.31, q.z); }
  b.add(box(0.03, 0.62, 2.5), M.black, BEAM - 0.3, 0.6, 0); b.add(box(0.5, 0.03, 2.3), M.dark, BEAM - 0.02, 0.26, 0); for (const z of [-0.95, 0.95]) b.add(box(0.05, 0.5, 0.08), P, BEAM - 0.05, 0.6, z); b.rod(G(0.9, -0.62, 0.06), G(0.9, -1.36, 0.06), 0.02, P, 8); b.rod(G(0.83, -0.7, 0.06), G(0.83, -1.3, 0.06), 0.02, P, 8); b.add(box(0.05, 0.13, 0.12), P, BEAM + 0.26, 0.96, -0.76);

  // cab roof: air conditioner in its bevelled case, black horns on posts, small lamp and fittings
  { const y = yTop, t = 0.09, c = new THREE.BoxGeometry(0.8, 0.2, 1.04), p = c.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * t, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * t); c.computeVertexNormals(); b.add(box(0.88, 0.1, 1.12), A.silver, 7.4, y + 0.06, 0); b.add(c, A.tin, 7.4, y + 0.21, 0); for (const s of sides) for (const d of [-0.3, 0, 0.3]) b.add(cyl(0.013, 0.012, 6), M.steel, 7.4 + d, y + 0.06, s * 0.565, PI / 2); }
  const bell = new THREE.LatheGeometry([[0.05, 0], [0.055, 0.1], [0.05, 0.2], [0.07, 0.33], [0.11, 0.43], [0.142, 0.47], [0.15, 0.48], [0.138, 0.482], [0.1, 0.42], [0.05, 0.3]].map(([r, h]) => new THREE.Vector2(r, h)), 22);
  for (const s of sides) { b.add(box(0.2, 0.14, 0.2), A.tin, 7.42, yTop + 0.06, s * 0.9); b.add(box(0.13, 0.1, 0.16), M.black, 7.42, yTop + 0.17, s * 0.9); b.add(bell, M.black, 7.26, yTop + 0.3, s * 0.9, 0, 0, -PI / 2); b.add(cyl(0.075, 0.1, 14), M.black, 7.24, yTop + 0.3, s * 0.9, 0, 0, PI / 2); b.add(cyl(0.05, 0.02, 14), M.rubber, 7.52, yTop + 0.3, s * 0.9, 0, 0, PI / 2); b.add(cyl(0.05, 0.16, 12), A.tin, 7.0, yTop + 0.06, s * 1.12); b.add(cyl(0.07, 0.03, 14), A.silver, 7.0, yTop + 0.14, s * 1.12); }
  b.add(cyl(0.06, 0.06, 14), A.tin, 7.72, yTop + 0.04, 0.68); b.add(cyl(0.055, 0.14, 14), M.dark, 7.74, yTop + 0.13, 0.7, 0, 0, PI / 2); b.add(cyl(0.035, 0.012, 14), X.clear, 7.815, yTop + 0.13, 0.7, 0, 0, PI / 2); b.add(cyl(0.035, 0.1, 10), M.dark, 7.74, yTop + 0.11, 0.6, 0, 0, PI / 2);

  // sides of the cab: quarter-light and sliding pane, mirror on its bow, door between ribbed rail recesses, gutter
  const tri = [[0.07, -0.37], [0.55, -0.37], [0.07, 0.24]], rect = [[-0.36, -0.37], [-0.03, -0.37], [-0.03, 0.36], [-0.36, 0.36]];
  const win = (pts, r) => { const h = new THREE.Shape(), n = pts.length; for (let i = 0; i < n; i++) { const p = new THREE.Vector2(...pts[i]), a = new THREE.Vector2(...pts[(i + n - 1) % n]).sub(p).setLength(r).add(p), c = new THREE.Vector2(...pts[(i + 1) % n]).sub(p).setLength(r).add(p); i ? h.lineTo(a.x, a.y) : h.moveTo(a.x, a.y); h.quadraticCurveTo(p.x, p.y, c.x, c.y); } h.closePath(); return h; };
  const grow = (pts, k) => { const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length; return pts.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]); }, wx = 8.02, wy = 3.245, d0 = 1.7, d1 = 3.86, dw = 0.7;
  for (const s of sides) {
    for (const [pts, k] of [[tri, 1.17], [rect, 1.13]]) { hug(new THREE.ShapeGeometry(win(grow(pts, k), 0.09), 8), M.rubber, s, wx, wy, 0.006); hug(new THREE.ShapeGeometry(win(pts, 0.05), 8), M.glass, s, wx, wy, 0.013); }
    hug(cyl(0.062, 0.02, 18).rotateX(PI / 2), M.dark, s, 7.86, 2.374, 0.008); hug(cyl(0.035, 0.024, 14).rotateX(PI / 2), M.black, s, 7.86, 2.374, 0.01);
    const q = (x, y, d) => new V3(x, y, s * (flank(x, y) + d)); b.add(tubeAlong([q(8.0, 3.72, 0.01), q(7.84, 3.72, 0.1), q(7.72, 3.7, 0.13), q(7.7, 3.56, 0.135), q(7.7, 3.2, 0.135), q(7.7, 2.86, 0.135), q(7.74, 2.68, 0.12), q(7.86, 2.64, 0.08), q(8.0, 2.63, 0.01)], 0.014, 40, 6), M.black); { const c = q(7.74, 3.2, 0.085); b.add(box(0.25, 0.56, 0.055), M.black, c.x, c.y, c.z); b.add(box(0.012, 0.5, 0.05), X.clear, c.x - 0.128, c.y, c.z); }
    const z = s * W, ry = s > 0 ? 0 : PI, x = DOOR;
    b.add(frameGeo(dw, d1 - d0, 0.08, 0.012, 0.012), M.midGrey, x, (d0 + d1) / 2, z + (s > 0 ? -0.006 : -0.006)); b.add(panel(0.5, 0.82, 0.09), M.rubber, x, 3.36, z + s * 0.006, 0, ry); b.add(panel(0.42, 0.74, 0.06), M.glass, x, 3.36, z + s * 0.012, 0, ry);
    for (const y of [2.75, 1.93]) { b.add(panel(0.17, 0.27, 0.03), A.cream, x + 0.2, y, z + s * 0.005, 0, ry); b.add(box(0.15, 0.025, 0.03), M.midGrey, x + 0.2, y + 0.02, z + s * 0.02); }
    for (const c of sides) { const rx = x + c * 0.47; b.add(box(0.15, 1.42, 0.012), A.cream, rx, 2.44, z + s * 0.002); for (const d of [-0.07, 0.07]) b.add(box(0.012, 1.42, 0.03), M.white, rx + d, 2.44, z + s * 0.012); b.rod(new V3(rx, 1.76, z + s * 0.06), new V3(rx, 3.12, z + s * 0.06), 0.014, M.white, 7); for (const y of [1.78, 3.1]) b.add(cyl(0.011, 0.07, 6), M.white, rx, y, z + s * 0.03, PI / 2); }
    b.add(tubeAlong([new V3(x - 0.5, 3.86, z + s * 0.015), new V3(x - 0.46, 3.94, s * (hwAt(3.94) + 0.03)), new V3(x, 3.95, s * (hwAt(3.95) + 0.03)), new V3(x + 0.5, 3.95, s * (hwAt(3.95) + 0.03))], 0.016, 20, 6), A.silver); b.add(box(0.1, 0.09, 0.07), M.dark, x + 0.55, 3.94, s * (hwAt(3.94) + 0.02));
    b.add(box(0.74, 0.035, 0.09), M.grey, x, 1.685, z + s * 0.03); b.add(box(0.5, 0.18, 0.016), M.black, x, 1.48, z + s * 0.004); b.add(box(0.5, 0.02, 0.04), P, x, 1.4, z + s * 0.014); b.add(box(0.5, 0.02, 0.04), P, x, 1.57, z + s * 0.014);
  }
  b.build(g);
  const T = (t, col, h, f = FONT.bar, px = 100) => textDecal(t, `700 ${px}px ${f}`, col, h);
  sideDecal(g, T('र.रे.का.', '#17191c', 0.32, FONT.dev), DOOR - 0.03, 2.36, W); sideDecal(g, T('CAB-' + (front ? '1' : '2'), '#f2f3f0', 0.19), 6.42, 1.48, W);
  if (front) sideDecal(g, decal(256, 112, (c, w, h) => { c.fillStyle = '#141518'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8d9094'; c.lineWidth = 3; c.strokeRect(3, 3, w - 6, h - 6); c.fillStyle = '#e9eaea'; c.textAlign = 'center'; c.font = `700 23px ${FONT.bar}`; ['BANARAS', 'LOCOMOTIVE WORKS', 'VARANASI', 'WAP-7 AD'].forEach((t, i) => c.fillText(t, w / 2, 30 + i * 23)); }, 0.27), 8.1, 1.48, W);
  return g;
}
