import { buildLhbExterior, underframe, pane, door, doorPaint } from './lhb.js';
import { addDestinationPlates } from './coachBoards.js';
// Coach and wagon library: LHB (23,540 mm body), ICF (21,337 mm body) and BOXN open wagon.
import { THREE, V3, PI, Batch, box, cyl, panel, textDecal, sideDecal, FONT, lerp, rng } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { prismShell } from '../lib/shell.js';
import { bogieICF, bogieCasnub, addBuffers, addCBC } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

/* ---------- liveries (drawn on canvas: x along body, y by height) ---------- */
function leafy(g, w, Y, y0, y1, c1, c2, seed) {
  const r = rng(seed);
  for (let i = 0; i < 260; i++) {
    const x = r() * w, y = Y(lerp(y0, y1, Math.pow(r(), 1.4))), s = 18 + r() * 40, a = r() * PI;
    g.fillStyle = r() > 0.5 ? c1 : c2;
    g.beginPath(); g.ellipse(x, y, s, s * 0.32, a, 0, PI * 2); g.fill();
  }
}
export const COACH_LIVERIES = {
  rajdhani: { name: 'Rajdhani red', text: '#efe3c4', draw: (g, w, h, Y) => bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#a51f27'], [2.24, 2.27, '#efe3c4'], [3.0, 3.03, '#efe3c4']]) },
  shatabdi: { name: 'Shatabdi light blue', text: '#1d3557', draw: (g, w, h, Y) => bands(g, w, Y, '#a7adb3', [[1.15, 1.32, '#4b5057'], [1.32, 1.62, '#7d848c'], [1.62, 3.12, '#79b1dd'], [2.24, 2.27, '#ffffff'], [3.0, 3.03, '#ffffff']]) },
  duronto: { name: 'Duronto yellow-green vinyl', text: '#1b5e20', draw: (g, w, h, Y) => { bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#f4c21c']]); leafy(g, w, Y, 1.3, 2.3, '#2e7d32', '#7cb342', 7); leafy(g, w, Y, 2.95, 3.18, '#2e7d32', '#7cb342', 9); } },
  garibrath: { name: 'Garib Rath green', text: '#fff4c2', draw: (g, w, h, Y) => { bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#2f7d3a']]); g.fillStyle = '#f6c90e'; g.beginPath(); g.moveTo(0, Y(1.95)); for (let x = 0; x <= w; x += 16) g.lineTo(x, Y(1.95 + 0.1 * Math.sin(x / w * PI * 6))); g.lineTo(w, Y(1.8)); for (let x = w; x >= 0; x -= 16) g.lineTo(x, Y(1.8 + 0.1 * Math.sin(x / w * PI * 6))); g.fill(); } },
  humsafar: { name: 'Humsafar blue vinyl', text: '#ffffff', draw: (g, w, h, Y) => { bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#1d4e9e'], [1.3, 1.62, '#f28c28'], [1.62, 1.72, '#3fa34d']]); } },
  tejas: { name: 'Tejas golden-saffron', text: '#f6d658', draw: (g, w, h, Y) => { bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#8a2b17'], [1.3, 1.85, '#c74d1b'], [1.85, 2.02, '#f4b41a'], [2.98, 3.06, '#f4b41a']]); } },
  eog: { name: 'Generator car grey', text: '#2c2f34', draw: (g, w, h, Y) => bands(g, w, Y, '#b4b8bc', [[1.15, 1.3, '#3a3d42'], [1.3, 3.18, '#c9ccd0'], [1.9, 2.0, '#b3262d'], [2.04, 2.14, '#1f4fa3']]) },
  icfblue: { name: 'ICF blue (representative)', text: '#ffffff', draw: (g, w, h, Y) => bands(g, w, Y, '#9aa0a6', [[1.15, 1.26, '#26292d'], [1.26, 3.2, '#22408a'], [2.18, 2.21, '#e9e9e4'], [3.0, 3.03, '#e9e9e4']]) },
  icfbrown: { name: 'ICF beige and brown (2018)', text: '#3b2414', draw: (g, w, h, Y) => bands(g, w, Y, '#9aa0a6', [[1.15, 1.26, '#26292d'], [1.26, 2.2, '#6b3d24'], [2.2, 3.2, '#e3cfa1']]) },
};
function icfProfile() {
  const right = [], W2 = 1.625;
  right.push([W2 - 0.04, 1.15]);
  for (let i = 0; i <= 10; i++) right.push([W2, lerp(1.2, 3.25, i / 10)]);
  for (let i = 1; i <= 22; i++) { const ph = i / 22 * PI / 2; right.push([W2 * Math.cos(ph), 3.25 + 0.75 * Math.sin(ph)]); }
  const left = right.slice(0, -1).map(([z, y]) => [-z, y]);
  return [...left, ...right.slice().reverse()];
}
const profile = icfProfile();
let icfShell;
export function buildLHB(kind='AC3', liveryId='rajdhani', code, number='230457', {tail=false}={}) {
  const livery = Object.hasOwn(COACH_LIVERIES,liveryId) ? liveryId : 'rajdhani';
  return buildLhbExterior(kind,livery,COACH_LIVERIES[livery],code,number,tail);
}

/* ---------- ICF coach (blue or brown, side buffers) ---------- */
const ICF_WIN = { GS: { n: 16, w: 0.9, bars: true }, SL: { n: 14, w: 1.0, bars: true }, AC: { n: 9, w: 1.3 }, CC: { n: 13, w: 0.95 }, SLR: { n: 3, w: 0.8, bars: true } };
export function buildICF(kind = 'GS', liveryId = 'icfblue', code = 'GS', number = '07421', { tail = false } = {}) {
  const lv = COACH_LIVERIES[liveryId] || COACH_LIVERIES.icfblue, W2 = 1.625, L2 = 10.67;
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const mat = liveryMaterial(1.15, 4.0, lv.draw, { clearcoat: 0.25, rough: 0.5, cache: true });
  if (!icfShell) {
    icfShell = prismShell(profile,-L2,L2,1.15,4);
    for(const g of icfShell) g.userData.shared=true;
  }
  for (const g of icfShell) { const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; body.add(m); }
  const b = new Batch(), wl = ICF_WIN[kind] || ICF_WIN.GS;
  underframe(b,kind,L2);
  const boards = addDestinationPlates(body,b,3.19,W2,M.dark);
  for(const s of [-1,1]) {
    const style=kind==='GS'?'general':wl.bars?'sleeper':'ac';
    const xs=kind==='SLR'?[-7.5,0,7.5]:Array.from({length:wl.n},(_,i)=>lerp(-8.6,8.6,i/(wl.n-1)));
    for(const [i,x] of xs.entries()) {
      pane(b,s,x,2.543,wl.w,.649,style,i,W2);
      b.add(box(wl.w+.125,.035,.066),M.dark,x,2.938,s*(W2+.035));
    }
    if(kind==='SLR') for(const x of [-3.93,3.93]) {
      b.add(box(2.245,1.98,.054),M.dark,x,2.284,s*W2);
      for(let i=0;i<22;i++) b.add(box(2.135,.075,.058),M.midGrey,x,1.371+i*.087,s*(W2+.042),s*.26);
      b.add(box(.06,1.919,.081),M.grey,x,2.304,s*(W2+.083));
    }
    for(const x of [-9.95,9.95]) door(b,s,x,doorPaint(liveryId),false,W2);
  }
  // roof ventilator cowls along both sides of the roof
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b.add(cyl(0.11, 0.18, 10, 0.17), M.roofGrey, -8.4 + i * 2.1, 3.915, s * 0.9);
  if (kind === 'AC') for (const e of [-1, 1]) b.add(box(2.0, 0.28, 1.6), M.roofGrey, e * 7.9, 4.04, 0);

  for (const e of [-1, 1]) {
    const x = e * L2;
    b.add(box(0.12, 2.25, 1.3), M.dark, x + e * 0.05, 2.35, 0);
    b.add(box(0.5, 2.0, 1.0), M.black, x + e * 0.32, 2.35, 0);
    b.add(box(0.3, 0.55, 2.95), M.dark, x - e * 0.05, 1.05, 0);
    const eb = new Batch(); addBuffers(eb, 0, { white: false });
    eb.add(box(0.4, 0.12, 0.12), M.dark, 0.25, 1.05, 0); eb.add(cyl(0.03, 0.3, 8), M.steel, 0.5, 1.05, 0, 0, 0, PI / 2);
    const eg = new THREE.Group(); eg.position.x = x + e * 0.1; if (e < 0) eg.rotation.y = PI; eb.build(eg); body.add(eg);
    if (tail && e < 0) for (const s of [-1, 1]) b.add(cyl(0.07, 0.04, 16), M.lensRed, x - 0.12, 1.6, s * 1.1, 0, 0, PI / 2);
  }
  b.build(body);
  sideDecal(body, textDecal(code, `700 110px ${FONT.bar}`, lv.text, 0.3), -7.6, 1.75, W2);
  sideDecal(body, textDecal(number + '  NR', `700 70px ${FONT.bar}`, lv.text, 0.17), 6.8, 1.75, W2);
  sideDecal(body, textDecal(({ GS: 'द्वितीय श्रेणी   SECOND CLASS', SL: 'शयनयान   SLEEPER', AC: 'वातानुकूलित   AC THREE TIER', SLR: 'सामान   LUGGAGE', CC: 'कुर्सी यान   CHAIR CAR' })[kind] || 'भारतीय रेल', `800 90px ${FONT.dev}`, lv.text, 0.24), 0, 1.75, W2);
  const bogies = [{ ...bogieICF(), x: 7.39 }, { ...bogieICF(), x: -7.39 }];
  const v = makeVehicle({ group, body, bogies, length: 22.3, mass: 55, kind: 'coach', name: 'ICF ' + kind });
  v.decals = collectDecals(body); v.doors = [-9.95, 9.95]; v.boards=boards;
  return v;
}

/* ---------- BOXN open wagon (dimensions estimated: ~10.7 m over couplers) ---------- */
export function buildBOXN(number = '24051', loaded = true) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const b = new Batch(), L2 = 4.83, W2 = 1.6, H0 = 1.18, H1 = 3.2;
  b.add(box(9.8, 0.3, 2.9), M.rust, 0, 1.04, 0);
  for (const s of [-1, 1]) {
    b.add(box(9.66, H1 - H0, 0.03), M.rust, 0, (H0 + H1) / 2, s * W2);
    for (let i = 0; i <= 8; i++) { const x = lerp(-4.7, 4.7, i / 8); b.add(box(0.14, H1 - H0, 0.08), M.rust, x, (H0 + H1) / 2, s * (W2 + 0.05)); }
    b.add(box(9.7, 0.1, 0.16), M.rust, 0, H1, s * (W2 + 0.04));
    b.add(box(9.7, 0.12, 0.12), M.rust, 0, H0 + 0.06, s * (W2 + 0.05));
  }
  for (const e of [-1, 1]) {
    b.add(box(0.03, H1 - H0, 3.2), M.rust, e * L2, (H0 + H1) / 2, 0);
    for (const z of [-0.9, 0, 0.9]) b.add(box(0.08, H1 - H0, 0.12), M.rust, e * (L2 + 0.05), (H0 + H1) / 2, z);
    for (let k = 0; k < 6; k++) b.add(box(0.04, 0.03, 0.45), M.steel, e * (L2 + 0.12), 1.4 + k * 0.3, 1.2);
    const eb = new Batch(); addCBC(eb, 0, { y: 1.05, reach: 0.45 }); const eg = new THREE.Group(); eg.position.x = e * L2; if (e < 0) eg.rotation.y = PI; eb.build(eg); body.add(eg);
  }
  b.add(cyl(0.2, 1.4, 14), M.dark, 0.6, 0.72, 0.6, 0, 0, PI / 2);
  b.add(box(1.0, 0.25, 0.3), M.dark, -1.2, 0.8, -0.5);
  if (loaded) {
    const r = rng(parseInt(number, 10) || 7), pos = [], seg = 24;
    const geo = new THREE.PlaneGeometry(9.5, 3.1, seg, 8); geo.rotateX(-PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 4.75, z = p.getZ(i) / 1.55; p.setY(i, 0.55 * (1 - x * x) * (1 - z * z) + (r() - 0.5) * 0.08); }
    geo.computeVertexNormals();
    b.add(geo, M.coal, 0, H1 - 0.35, 0);
  }
  b.build(body);
  const mk = (t, f, c, h, x, y) => sideDecal(body, textDecal(t, f, c, h), x, y, W2 + 0.09);
  mk('BOXNHL', `700 90px ${FONT.bar}`, '#f2f2ef', 0.2, -2.6, 2.6);
  mk('NR ' + number, `700 80px ${FONT.bar}`, '#f2f2ef', 0.16, 2.4, 2.6);
  mk('भारतीय रेल', `800 80px ${FONT.dev}`, '#f2f2ef', 0.18, 0, 1.7);
  const bogies = [{ ...bogieCasnub(), x: 3.26 }, { ...bogieCasnub(), x: -3.26 }];
  const v = makeVehicle({ group, body, bogies, length: 10.713, mass: loaded ? 81 : 22.5, kind: 'wagon', name: 'BOXN' });
  v.decals = collectDecals(body);
  return v;
}

/* ---------- BLC CONCOR container flat wagon (~13.6 m over couplers, twin 20ft or single 40ft ISO containers) ---------- */
const CONT_COLS = [
  ['#1d5b96', 'MAERSK', '#ffffff'],
  ['#d85a1c', 'CONCOR', '#ffffff'],
  ['#2e6d3a', 'EVERGREEN', '#ffffff'],
  ['#9b2626', 'HAMBURG SÜD', '#ffffff'],
  ['#c98c1e', 'MSC', '#1a1d20'],
];
const CONT_MATS = new Map();
function contMat(col) {
  if (CONT_MATS.has(col)) return CONT_MATS.get(col);
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.58, metalness: 0.22 });
  CONT_MATS.set(col, m);
  return m;
}
export function buildBLC(number = '52101', loaded = true) {
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const b = new Batch(), L2 = 6.28, W2 = 1.48;
  // Low-slung spine flatcar deck with end headstocks & yellow twist-lock bolsters
  b.add(box(12.56, 0.24, 2.2), M.dark, 0, 1.02, 0);
  b.add(box(12.2, 0.14, 2.86), M.grey, 0, 1.08, 0);
  for (const x of [-5.8, -0.1, 0.1, 5.8]) b.add(box(0.24, 0.2, 2.92), M.yellow, x, 1.12, 0);
  for (const e of [-1, 1]) {
    b.add(box(0.32, 0.34, 2.9), M.dark, e * L2, 1.05, 0);
    const eb = new Batch(); addCBC(eb, 0, { y: 1.05, reach: 0.45 });
    const eg = new THREE.Group(); eg.position.x = e * L2; if (e < 0) eg.rotation.y = PI; eb.build(eg); body.add(eg);
  }
  b.add(cyl(0.2, 1.3, 12), M.dark, 0.5, 0.72, 0.55, 0, 0, PI / 2);

  const decals = [];
  if (loaded) {
    const r = rng(parseInt(number, 10) || 19);
    const twin = r() < 0.65;
    const boxes = twin ? [[-3.12, 6.02], [3.12, 6.02]] : [[0, 12.1]];
    for (const [cx, clen] of boxes) {
      const [col, brand, fg] = CONT_COLS[Math.floor(r() * CONT_COLS.length)];
      const cm = contMat(col);
      b.add(box(clen, 2.58, 2.44), cm, cx, 2.48, 0);
      // corrugated vertical ribs
      const ribs = Math.floor(clen * 2.2);
      for (let i = 1; i < ribs; i++) {
        const rx = cx - clen / 2 + i * (clen / ribs);
        for (const s of [-1, 1]) b.add(box(0.05, 2.44, 0.03), cm, rx, 2.48, s * 1.23);
      }
      const d = textDecal(brand, `800 95px ${FONT.bar}`, fg, 0.36);
      sideDecal(body, d, cx, 2.55, 1.24);
      decals.push(d);
    }
  }
  b.build(body);
  sideDecal(body, textDecal('BLC  ' + number, `700 72px ${FONT.bar}`, '#f2f2ef', 0.14), 0, 1.08, 1.45);
  const bogies = [{ ...bogieCasnub(), x: 4.35 }, { ...bogieCasnub(), x: -4.35 }];
  const v = makeVehicle({ group, body, bogies, length: 13.6, mass: loaded ? 68 : 21, kind: 'wagon', name: 'BLC' });
  v.decals = collectDecals(body);
  return v;
}
