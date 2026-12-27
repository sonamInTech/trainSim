// Big-station kit, after New Delhi and Mumbai CSMT: grand terminal buildings (Victorian Gothic with a central dome,
// a modern red-and-white block with a glass atrium, a pink Rajput palace front), a multi-bay arched train shed over the
// platforms, coach guidance boards, LED train indicators, food and book stalls, water coolers, dustbins and a tall
// national flag. Everything shares a few materials and one sign atlas per station, so the station bake merges it into
// a handful of draw calls.
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, FONT, flagDraw } from '../lib/util.js';
import { sweep } from './track.js';
import { stationMaterials } from './station.js';

const C = (h) => new THREE.Color(h);
const PH = 0.8; // platform height
const _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3();
// world matrix of the track frame at chainage s, lateral d (right +), height y above the rail
function frame(path, s, d = 0, y = 0) { const p = path.at(s, {}), m = new THREE.Matrix4().makeRotationY(-p.h); m.setPosition(p.x - Math.sin(p.h) * d, p.y + y, p.z + Math.cos(p.h) * d); return m; }
function put(b, F, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, col) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _l.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); b.addM(geo, mat, new THREE.Matrix4().multiplyMatrices(F, _l), col);
}

/* ---------- sign atlas: LED train indicators and stall signs ---------- */
const AW = 2048, AH = 1024;
const SERVICES = {
  punjab: [['12014', 'SHATABDI EXP', 'NEW DELHI'], ['22488', 'VANDE BHARAT', 'NEW DELHI'], ['12904', 'GOLDEN TEMPLE ML', 'MUMBAI CENTRAL'], ['12460', 'INTERCITY EXP', 'NEW DELHI'], ['12426', 'RAJDHANI EXP', 'NEW DELHI'], ['54614', 'PASSENGER', 'JALANDHAR CITY']],
  rajasthan: [['12015', 'AJMER SHATABDI', 'AJMER'], ['20978', 'VANDE BHARAT', 'AJMER'], ['12958', 'SJ RAJDHANI', 'NEW DELHI'], ['19708', 'ARAVALI EXP', 'BANDRA TERMINUS'], ['12988', 'SDAH AII SF EXP', 'AJMER'], ['59809', 'PASSENGER', 'PHULERA JN']],
  ghats: [['12124', 'DECCAN QUEEN', 'MUMBAI CSMT'], ['22226', 'VANDE BHARAT', 'MUMBAI CSMT'], ['12128', 'INTERCITY EXP', 'MUMBAI CSMT'], ['11008', 'DECCAN EXP', 'MUMBAI CSMT'], ['12263', 'DURONTO EXP', 'H NIZAMUDDIN'], ['LOCAL', 'PASSENGER', 'KARJAT']],
  konkan: [['10104', 'MANDOVI EXP', 'MUMBAI CSMT'], ['22230', 'MADGAON VB', 'MUMBAI CSMT'], ['22120', 'TEJAS EXPRESS', 'MUMBAI CSMT'], ['10112', 'KONKAN KANYA', 'MADGAON'], ['12052', 'JAN SHATABDI', 'MADGAON'], ['50104', 'PASSENGER', 'SAWANTWADI']],
  himalaya: [['52455', 'HIMALAYAN QUEEN', 'SHIMLA'], ['52451', 'SHIVALIK DELUXE', 'SHIMLA'], ['52453', 'KALKA SHIMLA EXP', 'KALKA'], ['52457', 'RAIL MOTOR CAR', 'SHIMLA'], ['52459', 'HILL PASSENGER', 'DHARAMPUR']],
  gangetic: [['12302', 'HOWRAH RAJDHANI', 'HOWRAH JN'], ['22436', 'VANDE BHARAT', 'VARANASI'], ['12418', 'PRAYAGRAJ EXP', 'NEW DELHI'], ['12310', 'RAJENDRA NAGAR', 'PATNA JN'], ['12560', 'SHIV GANGA EXP', 'NEW DELHI'], ['63234', 'MEMU LOCAL', 'PT DDU JN']],
};
const STALLS = [
  ['A.H. WHEELER & CO.  ·  BOOKS', '#1d4f9c', '#ffffff'], ['IRCTC  FOOD PLAZA', '#b5211f', '#ffffff'], ['जन आहार  ·  JAN AHAAR', '#e0791a', '#ffffff'],
  ['पेयजल  ·  DRINKING WATER', '#1f6fb5', '#ffffff'], ['पूछताछ  ·  ENQUIRY', '#1f7a3a', '#ffffff'], ['प्रतीक्षालय  ·  WAITING HALL', '#7a1d2a', '#ffffff'],
];
function signAtlas(st, region, seed) {
  const list = SERVICES[region] || SERVICES.punjab;
  const tex = canvasTex(AW, AH, (g) => {
    g.fillStyle = '#050505'; g.fillRect(0, 0, AW, AH);
    // rows 0-5: train indicators (number, name, destination, time, platform) in amber LED
    for (let i = 0; i < 6; i++) {
      const [no, name, to] = list[i % list.length], y = i * 85, hh = (seed * 7 + i * 3) % 24, mm = (seed * 13 + i * 17) % 60;
      g.fillStyle = '#0b0b0b'; g.fillRect(4, y + 4, AW - 8, 77);
      g.font = `700 56px ${FONT.bar}`; g.textBaseline = 'middle'; g.fillStyle = '#ffb22e';
      g.textAlign = 'left'; g.fillText(no, 30, y + 44); g.fillText(name, 250, y + 44); g.fillStyle = '#ffd36b'; g.fillText(to, 980, y + 44);
      g.textAlign = 'right'; g.fillStyle = '#ffb22e'; g.fillText(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, 1760, y + 44); g.fillStyle = '#7dff6a'; g.fillText(`PF ${i + 1}`, AW - 30, y + 44);
    }
    // rows at 768: six stall and facility signs, 682 x 128
    STALLS.forEach(([txt, bg, fg], i) => {
      const x = (i % 3) * 682, y = 768 + Math.floor(i / 3) * 128;
      g.fillStyle = bg; g.fillRect(x + 4, y + 4, 674, 120); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 58px ${/[ऀ-ॿ]/.test(txt) ? FONT.dev : FONT.bar}`; g.fillText(txt, x + 341, y + 68, 640);
    });
  });
  tex.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.55 }); m.userData.own = true;
  return m;
}
function quad(px0, py0, px1, py1, w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, u0 = px0 / AW, u1 = px1 / AW, vT = 1 - py0 / AH, vB = 1 - py1 / AH;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), vB + uv.getY(i) * (vT - vB));
  return g;
}
// coach guidance board cells: one canvas row per platform face, CGS_W x CGS_H pixels per board
export const CGS_GAP = 22; // m between boards: shorter than any coach, so every coach gets its own board
const CGS_W = 64, CGS_H = 46;
function cgsQuad(i, n) {
  const g = new THREE.PlaneGeometry(0.84, 0.6), uv = g.attributes.uv, u0 = (i + 0.03) / n, u1 = (i + 0.97) / n;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * (u1 - u0), 0.04 + uv.getY(k) * 0.92);
  return g;
}
const QCACHE = new Map();
const cellQuad = (key, f) => { if (!QCACHE.has(key)) QCACHE.set(key, f()); return QCACHE.get(key); };

/* ---------- platform kit ---------- */
// covered(s, p): whether a canopy or the shed is above that point of platform p (boards hang from it, else stand on posts)
export function platformKit(path, st, specs, big, region, seed, covered, avoid = []) {
  const S = stationMaterials(), A = signAtlas(st, region, seed), b = new Batch(), g = new THREE.Group();
  const faces = []; for (const p of specs) { if (p.lo !== null) faces.push({ ln: p.lo, p, edge: p.a, inw: 1 }); if (p.hi !== null) faces.push({ ln: p.hi, p, edge: p.b, inw: -1 }); }
  const mid = (p) => (p.a + p.b) / 2;
  // Coach guidance boards (CGS), as on Indian platforms: LED boards evenly spaced along every platform face. What they
  // show is set at run time (see TrafficManager.updateCoachBoards): for the train due on that line, each board shows
  // the coach that will stop beside it, ENG at the locomotive; blank when no halting train is due.
  const cgs = [];
  if (big >= 0.7) faces.forEach((fc) => {
    const ss = []; for (let s = st.s1 - 10; s > st.s0 + 6 && ss.length < 32; s -= CGS_GAP) ss.push(s);
    if (!ss.length) return;
    const n = ss.length, cv = document.createElement('canvas'); cv.width = n * CGS_W; cv.height = CGS_H;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.55 }); mat.userData.own = true;
    const fb = new Batch();
    ss.forEach((s, i) => {
      const x = fc.edge + fc.inw * 1.75, top = PH + 3.55, F = frame(path, s, x, 0), q = cgsQuad(i, n);
      put(fb, F, box(0.1, 0.68, 0.94), S.steel, 0, top - 0.34, 0);
      put(fb, F, q, mat, 0.052, top - 0.34, 0, 0, PI / 2); put(fb, F, q, mat, -0.052, top - 0.34, 0, 0, -PI / 2);
      if (covered(s, fc.p)) put(fb, F, cyl(0.02, 0.85, 4), S.steel, 0, top + 0.42, 0);
      else put(fb, F, cyl(0.045, top - PH, 6), S.steel, 0, PH + (top - PH) / 2 - 0.34, 0);
    });
    const fg = new THREE.Group(); fg.userData.dynamic = true; fb.build(fg, { cast: false }); g.add(fg);
    const face = { group:fg, line: 'L' + fc.ln, ss, gap: CGS_GAP, key: null,
      show(codes) {
        const key = codes.join(','); if (key === face.key) return; face.key = key;
        const c = cv.getContext('2d'); c.fillStyle = '#050505'; c.fillRect(0, 0, cv.width, cv.height);
        for (let i = 0; i < n; i++) {
          const x0 = i * CGS_W, code = codes[i] || ''; c.fillStyle = '#101010'; c.fillRect(x0 + 3, 3, CGS_W - 6, CGS_H - 6);
          if (!code) continue;
          c.fillStyle = code === 'ENG' ? '#ffd36b' : '#ff4526'; c.font = `800 ${code.length > 3 ? 24 : code.length > 2 ? 30 : 38}px ${FONT.bar}`;
          c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(code, x0 + CGS_W / 2, CGS_H / 2 + 2, CGS_W - 8);
        }
        tex.needsUpdate = true;
      } };
    face.show([]); cgs.push(face);
  });
  g.userData.cgs = cgs;
  // LED train indicators over the middle of each platform (both directions of view), one per face line
  for (const p of specs) {
    const n = big >= 1 ? 2 : big >= 0.7 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      let s = st.s + (k === 0 ? 0.06 : -0.3) * st.platLen; for (const a of avoid) if (Math.abs(s - a) < 21) s = a + (s < a ? -21 : 21); const F = frame(path, s, p.lo !== null && p.hi !== null ? mid(p) : p.b < 0 ? p.b - 2.7 : p.a + 2.7, 0), y = PH + 3.75; // the board is 4.5 m wide: it ends well before the edge
      const rows = [p.lo, p.hi].filter((x) => x !== null);
      put(b, F, box(0.16, 1.05, 4.5), S.steel, 0, y, 0);
      rows.forEach((ln, j) => { const r = (ln - 1) % 6, q = cellQuad('d' + r, () => quad(4, r * 85 + 4, AW - 4, r * 85 + 81, 4.3, 0.82)); const sd = rows.length === 1 ? [1, -1] : [j ? -1 : 1]; for (const sg of sd) put(b, F, q, A, sg * 0.085, y, 0, 0, sg * PI / 2); });
      if (covered(s, p)) put(b, F, cyl(0.025, 0.6, 4), S.steel, 0, y + 0.82, 0); else for (const z of [-1.9, 1.9]) put(b, F, cyl(0.07, y - PH + 0.5, 6), S.steel, 0, PH + (y - PH + 0.5) / 2, z);
    }
  }
  // stalls, water coolers and bins along each platform (clear of the stair towers)
  const clear = (s) => avoid.every((a) => Math.abs(s - a) > 24) && Math.abs(s - (st.s - 30)) > 8 && Math.abs(s - (st.s + 26)) > 6;
  const spots = big >= 1 ? [-0.36, -0.13, 0.1, 0.33] : big >= 0.7 ? [-0.3, 0.05, 0.3] : [-0.2];
  specs.forEach((p, pi) => {
    const island = p.lo !== null && p.hi !== null, c = island ? mid(p) : p.b < 0 ? p.a + 2.1 : p.b - 2.1;
    spots.forEach((f, k) => {
      const s = st.s + f * st.platLen; if (!clear(s)) return;
      const type = pi === 0 && k === 0 && big >= 0.7 ? 4 : [1, 0, 2, 1][(pi + k) % 4], F = frame(path, s, c, PH);
      const col = C(STALLS[type][1]), w = 4.2, dz = island ? 2.1 : 2.0;
      put(b, F, box(w, 2.5, dz), S.plain, 0, 1.25, 0, 0, 0, 0, 1, 1, 1, type === 4 ? C('#e9e4d6') : C('#d8d2c4'));
      put(b, F, box(w + 0.5, 0.14, dz + 0.9), S.plain, 0, 2.62, 0, 0, 0, 0, 1, 1, 1, col);
      put(b, F, box(w - 0.4, 0.9, 0.08), S.plain, 0, 1.6, (island ? 1 : Math.sign(-c)) * (dz / 2 + 0.02), 0, 0, 0, 1, 1, 1, C('#2a2420'));
      const q = cellQuad('s' + type, () => quad((type % 3) * 682 + 4, 768 + Math.floor(type / 3) * 128 + 4, (type % 3) * 682 + 678, 768 + Math.floor(type / 3) * 128 + 124, w - 0.1, 0.62));
      for (const sg of island ? [1, -1] : [Math.sign(-c) || 1]) put(b, F, q, A, 0, 2.2, sg * (dz / 2 + 0.47), 0, sg > 0 ? 0 : PI);
      // stainless water cooler with a sign, and a pair of Swachh Bharat bins
      const Fw = frame(path, s + 9, c, PH);
      put(b, Fw, box(1.3, 1.25, 0.65), S.steel, 0, 0.62, 0); for (let i = 0; i < 4; i++) put(b, Fw, cyl(0.02, 0.1, 5), S.steel, -0.45 + i * 0.3, 0.95, 0.36, PI / 2);
      put(b, Fw, cyl(0.035, 1.3, 5), S.steel, 0.75, 1.25, 0);
      const qw = cellQuad('s3s', () => quad(4, 900, 678, 1020, 1.5, 0.28)); for (const sg of [1, -1]) put(b, Fw, qw, A, 0.75 + sg * 0.02, 2.0, 0, 0, sg * PI / 2);
      for (const [dx, h] of [[-1.3, '#2f8f3a'], [-1.75, '#2a64b8']]) put(b, Fw, cyl(0.2, 0.75, 10), S.plain, dx, 0.38, 0, 0, 0, 0, 1, 1, 1, C(h));
    });
  });
  b.build(g, { cast: false });
  return g;
}

/* ---------- multi-bay arched train shed ---------- */
export function trainShed(path, st, specs, s0, s1, profile='vault') {
  const S = stationMaterials(), g = new THREE.Group(), b = new Batch();
  const shedMat = S.shed, skyMat = S.skylight;
  const cols = specs.map((p) => (p.lo !== null && p.hi !== null ? (p.a + p.b) / 2 : p.b < 0 ? p.a + 3.0 : p.b - 3.0));
  const spring = PH + 8.2, prof = [];
  const archPts = (x0, x1, n = 12) => { const span = x1 - x0, rise = Math.min(4.5, span * 0.22), out = []; for (let i = 0; i <= n; i++) { const t = i / n; out.push([x0 + span * t, spring + rise * (profile==='gable'?1-Math.abs(2*t-1):profile==='wing'?.68*Math.sin(PI*t)**2:Math.sin(PI*t))]); } return out; };
  // roof: eaves overhang outside the end columns, then one barrel per bay; the crown of each barrel is translucent
  // sheeting set into the roof, so it lights the shed from inside by day
  const add = (pts, mat, cast) => { const m = new THREE.Mesh(sweep(path, s0, s1, pts, { step: 6 }), mat); m.castShadow = cast; m.receiveShadow = !cast || true; g.add(m); };
  add([[cols[0] - 4, spring - 0.6], [cols[0], spring]], shedMat, true);
  add([[cols[cols.length - 1], spring], [cols[cols.length - 1] + 4, spring - 0.6]], shedMat, true);
  for (let i = 0; i < cols.length - 1; i++) {
    const pts = archPts(cols[i], cols[i + 1], 12);
    add(pts.slice(0, 5), shedMat, true); add(pts.slice(8), shedMat, true); add(pts.slice(4, 9), skyMat, false);
  }
  // columns, arched ribs and tie rods every 12 m
  for (let s = s0 + 2; s <= s1 - 2; s += 12) {
    const F = frame(path, s, 0, 0);
    for (const x of cols) { put(b, F, cyl(0.24, spring - PH, 10), S.steel, 0, PH + (spring - PH) / 2, x); put(b, F, box(0.7, 0.5, 0.7), S.steel, 0, PH + 0.25, x); put(b, F, box(0.6, 0.6, 1.2), S.steel, 0, spring - 0.1, x); }
    for (let i = 0; i < cols.length - 1; i++) {
      const pts = archPts(cols[i], cols[i + 1], 10);
      for (let k = 0; k < pts.length - 1; k++) { const [za, ya] = pts[k], [zb, yb] = pts[k + 1]; const a = new V3(0, ya - 0.2, za).applyMatrix4(F), c = new V3(0, yb - 0.2, zb).applyMatrix4(F); b.rod(a, c, 0.1, S.steel, 6); }
      const a = new V3(0, spring - 0.1, cols[i]).applyMatrix4(F), c = new V3(0, spring - 0.1, cols[i + 1]).applyMatrix4(F); b.rod(a, c, 0.035, S.steel, 4);
    }
  }
  // decorative glazed end screens with radial glazing bars, like the big terminus sheds
  for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const F = frame(path, s, 0, 0);
    for (let i = 0; i < cols.length - 1; i++) {
      const pts = archPts(cols[i], cols[i + 1], 12), sh = new THREE.Shape(); sh.moveTo(-pts[0][0], spring); for (const [z, y] of pts) sh.lineTo(-z, y); sh.lineTo(-pts[0][0], spring);
      const geo = new THREE.ShapeGeometry(sh); put(b, F, geo, S.glass, dir * 0.05, 0, 0, 0, PI / 2, 0);
      const cz = (cols[i] + cols[i + 1]) / 2, ctr = new V3(dir * 0.1, spring, cz).applyMatrix4(F);
      for (let k = 1; k < pts.length - 1; k += 2) b.rod(ctr, new V3(dir * 0.1, pts[k][1], pts[k][0]).applyMatrix4(F), 0.05, S.steel, 4);
      b.rod(new V3(dir * 0.1, spring, cols[i]).applyMatrix4(F), new V3(dir * 0.1, spring, cols[i + 1]).applyMatrix4(F), 0.12, S.steel, 6);
    }
  }
  b.build(g, { cast: false });
  return g;
}

/* ---------- grand terminal buildings ---------- */
// pointed (lancet) window head: a flat pyramid turned 45 degrees in its own plane, then flattened against the wall
let GH = null;
const gothicHead = () => { if (!GH) { GH = new THREE.ConeGeometry(0.72, 0.9, 4, 1); GH.rotateY(PI / 4); GH.scale(1, 1, 0.12); GH.userData.shared = true; } return GH; };
// The building's track-side face is at local z = 0, the town side at z = -D. Local x runs along the track.
export function grandBuilding(path, st, style, L = 160) {
  const f = frame(path, st.s, -12, -0.6), g = new THREE.Group(), b = new Batch();
  const info = buildGrand(b, f, style, L); b.build(g); if (L >= 150) g.add(nationalFlag(f, info.L / 2 + 10, -26));
  return { group: g, info, frame: f };
}
function buildGrand(b, f, style, L) {
  const S = stationMaterials();
  const D = 20, y0 = 1.4, nW = (step) => Math.floor((L - 6) / step);
  const win = (x, y, z, w, h, face, trim, arch) => {
    put(b, f, box(w + 0.5, h + 0.5, 0.22), S.plain, x, y, z + face * 0.06, 0, 0, 0, 1, 1, 1, trim);
    put(b, f, box(w, h, 0.26), S.glass, x, y, z + face * 0.09);
    if (arch === 'gothic') put(b, f, gothicHead(), S.plain, x, y + h / 2 + w * 0.38, z + face * 0.06, 0, 0, 0, w, w, 1, trim);
    else if (arch === 'round') put(b, f, new THREE.CircleGeometry(w / 2 + 0.25, 12, 0, PI), S.plain, x, y + h / 2, z + face * 0.2, 0, face > 0 ? 0 : PI, 0, 1, 1, 1, trim);
  };
  if (style === 'stone') {
    // Victorian Gothic after CSMT: sandstone with basalt bands, pointed windows, gabled pavilions and turrets, a central dome
    const sand = C('#d9c29b'), basalt = C('#6a645d'), trim = C('#efe5cf'), H = 15;
    put(b, f, boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, sand);
    for (const y of [y0 + 0.5, y0 + 5.3, y0 + 10.1]) put(b, f, box(L + 0.3, 0.42, D + 0.3), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, basalt);
    for (let row = 0; row < 3; row++) for (let i = 0; i < nW(4.4); i++) { const x = -L / 2 + 4 + i * 4.4; if (Math.abs(x) < 13) continue; for (const [z, fc] of [[0, 1], [-D, -1]]) win(x, y0 + 2.7 + row * 4.8, z, 1.3, 2.5, fc, trim, 'gothic'); }
    put(b, f, box(L + 0.6, 0.7, D + 0.6), S.plain, 0, y0 + H + 0.35, -D / 2, 0, 0, 0, 1, 1, 1, trim);
    for (let x = -L / 2 + 2; x <= L / 2 - 2; x += 8) for (const z of [0.1, -D - 0.1]) { put(b, f, cyl(0.22, 2.0, 6), S.plain, x, y0 + H + 1.6, z, 0, 0, 0, 1, 1, 1, sand); put(b, f, new THREE.ConeGeometry(0.34, 1.0, 6), S.plain, x, y0 + H + 3.1, z, 0, 0, 0, 1, 1, 1, basalt); }
    const roofS = new THREE.Shape([[-D / 2 - 0.4, 0], [D / 2 + 0.4, 0], [0, 6]].map(([a, c]) => new THREE.Vector2(a, c)));
    put(b, f, new THREE.ExtrudeGeometry(roofS, { depth: L - 30, bevelEnabled: false }), S.tile, -(L - 30) / 2, y0 + H + 0.7, -D / 2, 0, PI / 2, 0);
    // end pavilions: taller, with steep gables and corner turrets
    for (const sx of [-1, 1]) {
      const x = sx * (L / 2 - 9), Hp = H + 5;
      put(b, f, boxUV(18, Hp, D + 0.8, 4), S.wall, x, y0 + Hp / 2, -D / 2, 0, 0, 0, 1, 1, 1, sand);
      put(b, f, box(18.4, 0.5, D + 1.2), S.plain, x, y0 + Hp, -D / 2, 0, 0, 0, 1, 1, 1, basalt);
      const gab = new THREE.Shape([[-9.2, 0], [9.2, 0], [0, 8.5]].map(([a, c]) => new THREE.Vector2(a, c)));
      for (const z of [0.45, -D - 0.45]) put(b, f, new THREE.ShapeGeometry(gab), S.plain, x, y0 + Hp, z, 0, z > 0 ? 0 : PI, 0, 1, 1, 1, sand);
      put(b, f, new THREE.ExtrudeGeometry(new THREE.Shape([[-9.6, 0], [9.6, 0], [0, 8.9]].map(([a, c]) => new THREE.Vector2(a, c))), { depth: D + 0.4, bevelEnabled: false }), S.tile, x, y0 + Hp - 0.05, 0.2, 0, PI, 0);
      for (const z of [0, -D]) win(x, y0 + Hp + 2.4, z, 2.2, 3.0, z ? -1 : 1, trim, 'gothic');
      for (const [dx, z] of [[-9, 0.3], [9, 0.3], [-9, -D - 0.3], [9, -D - 0.3]]) { put(b, f, cyl(1.0, Hp + 7, 8), S.plain, x + dx, y0 + (Hp + 7) / 2, z, 0, 0, 0, 1, 1, 1, sand); put(b, f, new THREE.ConeGeometry(1.35, 4.5, 8), S.tile, x + dx, y0 + Hp + 9.2, z); }
    }
    // central tower with an octagonal drum, ribbed dome and lantern, rose window and clock
    const Ht = H + 9;
    put(b, f, boxUV(24, Ht, D + 0.8, 4), S.wall, 0, y0 + Ht / 2, -D / 2, 0, 0, 0, 1, 1, 1, sand);
    for (const y of [y0 + 5.3, y0 + 10.1, y0 + Ht]) put(b, f, box(24.4, 0.5, D + 1.2), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, basalt);
    for (const [z, fc] of [[0.4, 1], [-D - 0.4, -1]]) {
      for (let i = -1; i <= 1; i++) win(i * 6, y0 + 2.8, z, 3.2, 4.4, fc, trim, 'gothic');
      put(b, f, new THREE.CircleGeometry(3.4, 28), S.plain, 0, y0 + 15.5, z + fc * 0.1, 0, fc > 0 ? 0 : PI, 0, 1, 1, 1, trim);
      put(b, f, new THREE.CircleGeometry(2.8, 28), S.glass, 0, y0 + 15.5, z + fc * 0.16, 0, fc > 0 ? 0 : PI, 0);
      for (let k = 0; k < 8; k++) put(b, f, box(0.16, 5.4, 0.1), S.plain, 0, y0 + 15.5, z + fc * 0.22, 0, 0, k * PI / 8, 1, 1, 1, trim);
      put(b, f, new THREE.CircleGeometry(1.6, 24), S.plain, 0, y0 + Ht - 2.6, z + fc * 0.1, 0, fc > 0 ? 0 : PI, 0, 1, 1, 1, C('#f8f4e8'));
    }
    const dy = y0 + Ht + 0.3;
    put(b, f, cyl(8.5, 1.2, 8), S.plain, 0, dy + 0.6, -D / 2, 0, PI / 8, 0, 1, 1, 1, basalt);
    put(b, f, cyl(7.2, 6.5, 8), S.plain, 0, dy + 4.4, -D / 2, 0, PI / 8, 0, 1, 1, 1, sand);
    for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PI / 8; win(Math.cos(a) * 7.25, dy + 4.4, -D / 2 + Math.sin(a) * 7.25, 1.4, 3.6, 1, trim, null); }
    put(b, f, new THREE.SphereGeometry(7.4, 24, 10, 0, PI * 2, 0, PI / 2), S.plain, 0, dy + 7.6, -D / 2, 0, 0, 0, 1, 1.25, 1, C('#7f7768'));
    for (let k = 0; k < 8; k++) put(b, f, new THREE.TorusGeometry(7.38, 0.14, 6, 18, PI / 2), S.plain, 0, dy + 7.6, -D / 2, 0, k * PI / 4, 0, 1, 1.25, 1, trim);
    put(b, f, cyl(1.6, 3.2, 8), S.plain, 0, dy + 18.4, -D / 2, 0, 0, 0, 1, 1, 1, sand);
    put(b, f, new THREE.ConeGeometry(1.9, 2.6, 8), S.plain, 0, dy + 21.3, -D / 2, 0, 0, 0, 1, 1, 1, C('#7f7768'));
    put(b, f, cyl(0.25, 3.5, 6), S.plain, 0, dy + 24.3, -D / 2, 0, 0, 0, 1, 1, 1, C('#c9a54a'));
    // arcade of pointed arches along the ground floor on the town side (the entrance front)
    for (let i = -6; i <= 6; i++) { const x = i * 4.2; put(b, f, box(0.9, 4.2, 1.2), S.plain, x - 2.1, y0 + 2.1, -D - 2.4, 0, 0, 0, 1, 1, 1, sand); }
    put(b, f, box(56, 1.0, 3.6), S.plain, 0, y0 + 4.7, -D - 1.6, 0, 0, 0, 1, 1, 1, basalt);
    return { L, H: Ht, signY: y0 + 10.1 - 1.6, signW: 22 };
  }
  if (style === 'brick') {
    // New Delhi style: a long red block with white bands and pilasters, a glass-fronted central hall and domed towers
    const red = C('#a84a35'), white = C('#f3efe6'), H = 12;
    put(b, f, boxUV(L, H, D, 4), S.brick, 0, y0 + H / 2, -D / 2);
    for (const y of [y0 + 0.4, y0 + 5.6, y0 + H - 0.3]) put(b, f, box(L + 0.3, y === y0 + H - 0.3 ? 0.9 : 0.55, D + 0.3), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, white);
    for (let x = -L / 2; x <= L / 2; x += 6) for (const z of [0.1, -D - 0.1]) put(b, f, box(0.8, H, 0.35), S.plain, x, y0 + H / 2, z, 0, 0, 0, 1, 1, 1, white);
    for (let row = 0; row < 2; row++) for (let x = -L / 2 + 3; x < L / 2; x += 6) { if (Math.abs(x) < 20) continue; for (const [z, fc] of [[0, 1], [-D, -1]]) win(x, y0 + 3.0 + row * 5.2, z, 2.6, 2.8, fc, white, row ? null : 'round'); }
    // central hall: white frame around a full-height glass curtain wall on both faces
    const Hc = 19;
    put(b, f, box(36, Hc, D + 1.2), S.plain, 0, y0 + Hc / 2, -D / 2, 0, 0, 0, 1, 1, 1, white);
    for (const [z, fc] of [[0.62, 1], [-D - 0.62, -1]]) {
      put(b, f, box(30, Hc - 5, 0.3), S.glass, 0, y0 + (Hc - 5) / 2 + 0.6, z + fc * 0.05);
      for (let x = -15; x <= 15; x += 2.5) put(b, f, box(0.16, Hc - 5, 0.4), S.plain, x, y0 + (Hc - 5) / 2 + 0.6, z + fc * 0.1, 0, 0, 0, 1, 1, 1, white);
      for (let y = 3.5; y < Hc - 4; y += 3.4) put(b, f, box(30, 0.16, 0.4), S.plain, 0, y0 + y, z + fc * 0.1, 0, 0, 0, 1, 1, 1, white);
    }
    put(b, f, box(40, 0.8, D + 6), S.plain, 0, y0 + Hc + 0.4, -D / 2, 0, 0, 0, 1, 1, 1, white);
    put(b, f, box(40, 0.5, 6), S.plain, 0, y0 + 5.2, -D - 3, 0, 0, 0, 1, 1, 1, white); // entrance canopy on the town side
    for (const x of [-18, -6, 6, 18]) put(b, f, cyl(0.3, 5.2, 10), S.plain, x, y0 + 2.6, -D - 5.6, 0, 0, 0, 1, 1, 1, white);
    // domed corner towers (the Punjab touch) and a clock tower
    for (const x of [-L / 2 + 3, -24, 24, L / 2 - 3]) {
      const ht = Math.abs(x) > 30 ? H + 6 : H + 12;
      put(b, f, boxUV(6, ht, 6, 4), S.brick, x, y0 + ht / 2, -D / 2 + (Math.abs(x) > 30 ? 0 : 0));
      put(b, f, box(6.6, 0.6, 6.6), S.plain, x, y0 + ht, -D / 2, 0, 0, 0, 1, 1, 1, white);
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(b, f, cyl(0.16, 2.4, 6), S.plain, x + a * 2.3, y0 + ht + 1.5, -D / 2 + c * 2.3, 0, 0, 0, 1, 1, 1, white);
      put(b, f, box(6, 0.4, 6), S.plain, x, y0 + ht + 2.8, -D / 2, 0, 0, 0, 1, 1, 1, white);
      put(b, f, new THREE.SphereGeometry(2.6, 16, 8, 0, PI * 2, 0, PI / 2), S.plain, x, y0 + ht + 3.0, -D / 2, 0, 0, 0, 1, 1.15, 1, white);
      put(b, f, new THREE.ConeGeometry(0.25, 1.4, 6), S.plain, x, y0 + ht + 6.6, -D / 2, 0, 0, 0, 1, 1, 1, C('#d6a640'));
      if (Math.abs(x) < 30) for (const [z, fc] of [[0.05, 1], [-D - 0.05, -1]]) put(b, f, new THREE.CircleGeometry(1.4, 24), S.plain, x, y0 + ht - 2.4, z + fc * 3.0, 0, fc > 0 ? 0 : PI, 0, 1, 1, 1, C('#f8f4e8'));
    }
    return { L, H: Hc, signY: y0 + Hc - 2.2, signW: 26 };
  }
  // rajput (Jaipur): a pink palace front with jharokha balconies, chhatris along the roof and a tall arched gateway
  const pink = C('#e9a58e'), cream = C('#f5d7c4'), H = 12;
  put(b, f, boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, pink);
  put(b, f, box(L + 0.6, 0.6, D + 0.6), S.plain, 0, y0 + H + 0.3, -D / 2, 0, 0, 0, 1, 1, 1, cream);
  for (let row = 0; row < 2; row++) for (let x = -L / 2 + 2.5; x < L / 2; x += 4.2) { if (Math.abs(x) < 14) continue; for (const [z, fc] of [[0, 1], [-D, -1]]) win(x, y0 + 2.6 + row * 5, z, 1.8, 2.6, fc, cream, 'round'); }
  for (let x = -L / 2 + 8; x < L / 2 - 4; x += 12.5) { if (Math.abs(x) < 14) continue; for (const [z, fc] of [[0.6, 1], [-D - 0.6, -1]]) { put(b, f, box(2.6, 1.6, 1.1), S.plain, x, y0 + H - 2.6, z, 0, 0, 0, 1, 1, 1, cream); put(b, f, new THREE.SphereGeometry(1.1, 12, 6, 0, PI * 2, 0, PI / 2), S.plain, x, y0 + H - 1.8, z, 0, 0, 0, 1.25, 0.6, 0.6, pink); } }
  const chh = (x, z, s, yb) => { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(b, f, cyl(0.12 * s, 2.2 * s, 6), S.plain, x + a * 1.1 * s, yb + 1.1 * s, z + c * 1.1 * s, 0, 0, 0, 1, 1, 1, cream); put(b, f, box(2.8 * s, 0.3 * s, 2.8 * s), S.plain, x, yb + 2.3 * s, z, 0, 0, 0, 1, 1, 1, pink); put(b, f, new THREE.SphereGeometry(1.3 * s, 14, 7, 0, PI * 2, 0, PI / 2), S.plain, x, yb + 2.45 * s, z, 0, 0, 0, 1, 1, 1, cream); put(b, f, new THREE.ConeGeometry(0.15 * s, 0.6 * s, 6), S.plain, x, yb + 3.9 * s, z, 0, 0, 0, 1, 1, 1, C('#d6a640')); };
  for (let x = -L / 2 + 3; x <= L / 2 - 3; x += 15) if (Math.abs(x) > 16) chh(x, -2.2, 1, y0 + H + 0.6);
  const Hg = 22;
  put(b, f, boxUV(26, Hg, D + 1.0, 4), S.wall, 0, y0 + Hg / 2, -D / 2, 0, 0, 0, 1, 1, 1, pink);
  for (const [z, fc] of [[0.55, 1], [-D - 0.55, -1]]) { put(b, f, box(10, 11, 0.3), S.glass, 0, y0 + 5.5, z); put(b, f, new THREE.CircleGeometry(5.0, 20, 0, PI), S.plain, 0, y0 + 11, z + fc * 0.05, 0, fc > 0 ? 0 : PI, 0, 1, 1, 1, cream); put(b, f, new THREE.CircleGeometry(4.6, 20, 0, PI), S.glass, 0, y0 + 11, z + fc * 0.1, 0, fc > 0 ? 0 : PI, 0); for (const x of [-8, 8]) win(x, y0 + 14, z, 2.2, 3.0, fc, cream, 'round'); }
  put(b, f, box(27, 0.7, D + 1.6), S.plain, 0, y0 + Hg, -D / 2, 0, 0, 0, 1, 1, 1, cream);
  chh(0, -D / 2, 2.0, y0 + Hg + 0.3); for (const x of [-10.5, 10.5]) for (const z of [-2, -D + 2]) chh(x, z, 0.9, y0 + Hg + 0.3);
  return { L, H: Hg, signY: y0 + 17.5, signW: 22 };
}
// tall national flag on the forecourt (monumental flags now stand at many big stations)
export function nationalFlag(f, x, z) {
  const S = stationMaterials(), b = new Batch(), g = new THREE.Group();
  put(b, f, cyl(0.28, 36, 10), S.steel, x, 18, z); put(b, f, new THREE.SphereGeometry(0.45, 10, 6), S.steel, x, 36.3, z);
  put(b, f, box(3, 0.6, 3), S.plain, x, 0.3, z, 0, 0, 0, 1, 1, 1, C('#c9c2b4'));
  b.build(g);
  const t = canvasTex(384, 256, (c, w, h) => { flagDraw(c, w, h); c.strokeStyle = '#1b2c8f'; c.lineWidth = 5; c.beginPath(); c.arc(w / 2, h / 2, h / 7, 0, PI * 2); c.stroke(); for (let k = 0; k < 24; k++) { const a = k / 24 * PI * 2; c.beginPath(); c.moveTo(w / 2, h / 2); c.lineTo(w / 2 + Math.cos(a) * h / 7, h / 2 + Math.sin(a) * h / 7); c.lineWidth = 1.5; c.stroke(); } });
  const m = new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.8 }); m.userData.own = true;
  const geo = new THREE.PlaneGeometry(9, 6, 12, 1), pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const u = (pos.getX(i) + 4.5) / 9; pos.setZ(i, Math.sin(u * PI * 2.2) * 0.35 * u); } geo.computeVertexNormals();
  const fl = new THREE.Mesh(geo, m); fl.matrixAutoUpdate = false; fl.matrix.multiplyMatrices(f, new THREE.Matrix4().compose(new V3(x + 4.7, 33, z), new THREE.Quaternion(), new V3(1, 1, 1))); g.add(fl);
  return g;
}
