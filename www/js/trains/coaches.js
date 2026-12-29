import { buildLhbExterior, underframe, pane, door, doorPaint } from './lhb.js';
import { addDestinationPlates } from './coachBoards.js';
// Coach library: LHB (23,540 mm body) and ICF (21,337 mm body). Goods wagons: wagons.js.
import { THREE, V3, PI, Batch, box, cyl, panel, tubeAlong, textDecal, sideDecal, FONT, lerp, rng } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { prismShell } from '../lib/shell.js';
import { roofForm, roofMaterial, endMaterial, warningBoard, grime } from './roof.js';
import { bogieICF, addBuffers } from './components.js';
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
  icfblue: { name: 'ICF blue (representative)', text: '#ffffff', draw: (g, w, h, Y) => bands(g, w, Y, '#9aa0a6', [[1.15, 1.26, '#26292d'], [1.26, 3.26, '#1d3366'], [2.09, 2.99, '#8fb4bf']]) },
  icfbrown: { name: 'ICF beige and brown (2018)', text: '#3b2414', draw: (g, w, h, Y) => bands(g, w, Y, '#9aa0a6', [[1.15, 1.26, '#26292d'], [1.26, 2.09, '#5c3420'], [2.09, 3.26, '#cdb583']]) },
};
// ICF body: upright walls, then one even arc of roof from gutter to gutter.
const ICF = { L: 10.67, W: 1.625, EAVE: 3.27 };
const icfRoof = roofForm({ L: ICF.L, W: ICF.W, y0: ICF.EAVE, rise: 4.025 - ICF.EAVE });
let icfShell, icfTop;
function icfParts() {
  if (!icfShell) {
    const half = [[ICF.W - .04, 1.15], [ICF.W, 1.2], [ICF.W, ICF.EAVE]];
    icfShell = [...prismShell(half.map(([z, y]) => [-z, y]), -ICF.L, ICF.L, 1.15, 4, { caps: false }), ...prismShell([...half].reverse(), -ICF.L, ICF.L, 1.15, 4, { caps: false })];
    const foot = [[ICF.W, 1.2], [ICF.W - .04, 1.15]];
    icfTop = [icfRoof.shell(), icfRoof.cap(ICF.L, foot), icfRoof.cap(-ICF.L, foot)];
    for (const g of icfShell) g.userData.shared = true;
  }
  return [icfShell, icfTop];
}
const worn = new Map(); // the paint of a livery with years of dust on it
function wornPaint(id, lv) {
  if (!worn.has(id)) worn.set(id, (g, w, h, Y) => {
    lv.draw(g, w, h, Y);
    g.fillStyle = '#6f1f22'; for (const e of [0, 1]) g.fillRect(e ? w * .985 : 0, Y(3.27), w * .015, Y(1.26) - Y(3.27)); // oxide red at the ends
    grime(g, w, Y, 1.15, 3.27, 1.25, 57);
  });
  return worn.get(id);
}
export function buildLHB(kind='AC3', liveryId='rajdhani', code, number='230457', {tail=false}={}) {
  const livery = Object.hasOwn(COACH_LIVERIES,liveryId) ? liveryId : 'rajdhani';
  return buildLhbExterior(kind,livery,COACH_LIVERIES[livery],code,number,tail);
}

/* ---------- ICF coach (blue or brown, side buffers) ---------- */
const std = (color, roughness = .6) => new THREE.MeshStandardMaterial({ color, roughness, metalness: .08, side: THREE.DoubleSide });
const ICF_FRAME = { icfblue: std(0x86a9b4), icfbrown: std(0xb79f70) }, shutter = std(0x8d938f, .7);
const ICF_WIN = { GS: { n: 16, w: 0.9, bars: true }, SL: { n: 14, w: 1.0, bars: true }, AC: { n: 9, w: 1.3 }, CC: { n: 13, w: 0.95 }, SLR: { n: 3, w: 0.8, bars: true } };
export function buildICF(kind = 'GS', liveryId = 'icfblue', code = 'GS', number = '07421', { tail = false } = {}) {
  const lv = COACH_LIVERIES[liveryId] || COACH_LIVERIES.icfblue, W2 = 1.625, L2 = 10.67;
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const mat = liveryMaterial(1.15, 4.0, wornPaint(COACH_LIVERIES[liveryId] ? liveryId : 'icfblue', lv), { clearcoat: 0.18, rough: 0.56, cache: true, closed: true });
  const [walls, top] = icfParts(), cream = roofMaterial(0xb9b7aa);
  const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; body.add(o); };
  for (const g of walls) add(g, mat);
  top.forEach((g, i) => add(g, i ? endMaterial(0x74504b) : cream));
  const b = new Batch(), wl = ICF_WIN[kind] || ICF_WIN.GS;
  underframe(b,kind,L2);
  const boards = addDestinationPlates(body,b,3.19,W2,M.dark);
  for(const s of [-1,1]) {
    const style=kind==='GS'?'general':wl.bars?'sleeper':'ac';
    const xs=kind==='SLR'?[-7.5,0,7.5]:Array.from({length:wl.n},(_,i)=>lerp(-8.6,8.6,i/(wl.n-1)));
    for(const [i,x] of xs.entries()) {
      pane(b,s,x,2.543,wl.w,.649,style,i,W2,wl.bars?ICF_FRAME[liveryId]||ICF_FRAME.icfblue:null);
      if(wl.bars && (i*7+(s>0?3:0))%11===4) for(let k=0;k<9;k++) b.add(box(wl.w-.05,.05,.03),shutter,x,2.265+k*.069,s*(W2+.028),s*.35); // shutter let down
      b.add(box(wl.w+.125,.028,.05),ICF_FRAME[liveryId]||ICF_FRAME.icfblue,x,2.93,s*(W2+.03));
    }
    if(kind==='SLR') for(const x of [-3.93,3.93]) {
      b.add(box(2.245,1.98,.054),M.dark,x,2.284,s*W2);
      for(let i=0;i<22;i++) b.add(box(2.135,.075,.058),M.midGrey,x,1.371+i*.087,s*(W2+.042),s*.26);
      b.add(box(.06,1.919,.081),M.grey,x,2.304,s*(W2+.083));
    }
    for(const x of [-9.95,9.95]) door(b,s,x,doorPaint(liveryId),false,W2);
  }
  for (const s of [-1, 1]) {
    b.add(box(2 * L2 + .02, .045, .04), cream, 0, ICF.EAVE + .004, s * (W2 + .006));
    for (const x of [-9.95, 9.95]) { // a drip rail bows over each door
      b.add(tubeAlong([[-.78, -.02], [-.6, .13], [0, .17], [.6, .13], [.78, -.02]].map(([dx, dy]) => { const y = 3.31 + dy, k = Math.max(0, (y - ICF.EAVE) / .755); return new V3(x + dx, y, s * (W2 * Math.sqrt(Math.max(0, 1 - k * k)) + .012)); }), .016, 18, 5), cream);
      b.add(cyl(.019, 1.02, 7), M.steel, x - s * .6, .92, s * (W2 + .03), 0, 0, 0);
    }
    for (let i = 0; i < 8; i++) { // low ventilators in two rows
      const x = -8.05 + i * 2.3, z = s * .78, y = icfRoof.top(x, z);
      b.add(cyl(.1, .1, 10), cream, x, y + .02, z); b.add(cyl(.09, .07, 12, .19), cream, x, y + .09, z);
    }
    b.add(box(1.5, .05, .62), cream, 9.3, icfRoof.top(9.3, .42) + .03, s * .42, s * .13); b.add(box(1.5, .05, .62), cream, -9.3, icfRoof.top(9.3, .42) + .03, s * .42, s * .13); // water tanks
  }
  for (const x of [-7.1, -3.55, 0, 3.55, 7.1]) b.add(icfRoof.rim(x, .013), cream);
  if (kind === 'AC') for (const e of [-1, 1]) { b.add(box(2.6, .24, 1.7), cream, e * 7.4, 4.05, 0); b.add(box(2.66, .03, 1.76), cream, e * 7.4, 4.17, 0); for (let i = -5; i <= 5; i++) b.add(box(.05, .02, 1.3), M.dark, e * 7.4 + i * .2, 4.19, 0); }

  const oxide = endMaterial(0x74504b);
  for (const e of [-1, 1]) {
    const x = e * L2;
    b.add(icfRoof.rim(x, .024), cream);
    b.add(box(.1, 2.28, 1.42), M.dark, x + e * .05, 2.34, 0);                       // vestibule frame
    for (let k = 0; k < 4; k++) { b.add(box(.045, 2.16, 1.22), M.rubber, x + e * (.12 + k * .1), 2.32, 0); b.add(box(.05, 2.06, 1.1), M.black, x + e * (.17 + k * .1), 2.32, 0); }
    b.add(box(.04, 2.2, .1), M.midGrey, x + e * .53, 2.32, .6); b.add(box(.04, 2.2, .1), M.midGrey, x + e * .53, 2.32, -.6); b.add(box(.04, .12, 1.3), M.midGrey, x + e * .53, 3.4, 0);
    for (const s of [-1, 1]) {
      b.add(box(.05, 2.05, .07), oxide, x + e * .03, 2.25, s * 1.05); b.add(box(.05, 2.05, .07), oxide, x + e * .03, 2.25, s * 1.56);
      b.add(box(.03, .3, .22), M.dark, x + e * .03, 1.62, s * 1.3);
    }
    for (let k = 0; k < 6; k++) b.add(cyl(.013, .34, 6), M.midGrey, x + e * .09, 1.5 + k * .34, e * 1.31, PI / 2);  // steps up to the roof
    b.add(new THREE.PlaneGeometry(.3, .3), warningBoard(), x + e * .02, 2.95, -e * 1.3, 0, e * PI / 2);
    b.add(box(0.3, 0.42, 2.95), M.dark, x - e * 0.05, 1.05, 0);
    const eb = new Batch(); addBuffers(eb, 0, { white: false });
    eb.add(box(0.4, 0.12, 0.12), M.dark, 0.25, 1.05, 0); eb.add(cyl(0.03, 0.3, 8), M.steel, 0.5, 1.05, 0, 0, 0, PI / 2);
    for (const s of [-1, 1]) eb.add(tubeAlong([[.1, .95, .4], [.32, .62, .44], [.42, .42, .5], [.3, .5, .62]].map(([a, y, z]) => new V3(a, y, s * z)), .026, 12, 6), M.rubber);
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
