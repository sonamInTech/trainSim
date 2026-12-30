// Walls and fences on the edge of the railway's own land, as they stand in India: plastered brick with pilasters and a painted foot, bare
// brick, precast concrete planks between posts, rubble and basalt, laterite blocks in Kerala and the Konkan, upright sandstone slabs in
// Rajasthan, concrete pickets, iron railings, old rails with wires, and the steel beams put up beside the fast lines.
// Every wall follows the outermost track or platform in one smooth line (Walls.line) and leaves a gap wherever a track, a street, water,
// a bridge or a house is in the way. Everything depends on the place alone, never on the chunk, so the pieces fit together.
import { THREE, clamp, lerp, hash2, rng, canvasTex, FONT } from '../lib/util.js';
import { Kit, civil, STONES, BRICK, CONC, OLDCONC, BAND, lin, mul, blend } from './civil.js';
import { cityLook } from './cityStyles.js';
import { dominantRegionAt } from './route.js';
import { officeAt } from './biharStations.js';
import { stationHalf } from './station.js';
import { platformY } from './platforms.js';
import { weather } from './photo.js';

const STEP = 3, BIN = 12, R = 5, FAR = 72, BLOCK = 57; // a panel, a step of the smooth line, how far it looks ahead, tracks further out lead away, panels of one kind
const TRACK = 6.9, SIDING = 6.1, EDGE = 0.24, FREE = 3.9; // from the middle of a running line, of a siding, from the edge of a platform; least distance of any wall from any track
const MUD = lin('#4f4536'), MOULD = lin('#3b3a33'), MOSS = lin('#59603c'), RUST = lin('#6a4030'), GALV = lin('#9a9fa1');

/* ---------------- fences that are mostly air: iron railing, concrete pickets, wire coil ---------------- */
export const SHEET = { iron: [0.67, 0.995], picket: [0.338, 0.66], coil: [0.005, 0.328] }; let FM = null;
export function fence() {
  if (FM) return FM; const t = canvasTex(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); const Y = (v) => h - v * h, X = (i, n) => (i + 0.5) * w / n;
    { const y0 = Y(SHEET.iron[1]), y1 = Y(SHEET.iron[0]), H = y1 - y0; g.fillStyle = '#e2e2e0'; for (let i = 0; i < 10; i++) { const x = X(i, 10); g.fillRect(x - 4, y0 + 20, 8, H - 20); g.beginPath(); g.moveTo(x, y0 + 2); g.lineTo(x + 7, y0 + 15); g.lineTo(x, y0 + 24); g.lineTo(x - 7, y0 + 15); g.fill(); g.fillStyle = 'rgba(40,40,40,.4)'; g.fillRect(x + 2, y0 + 22, 2, H - 22); g.fillStyle = '#e2e2e0'; } g.fillRect(0, y0 + 34, w, 9); g.fillRect(0, y1 - 22, w, 9); g.fillStyle = 'rgba(40,40,40,.45)'; g.fillRect(0, y0 + 41, w, 2.5); g.fillRect(0, y1 - 15, w, 2.5); }
    { const y0 = Y(SHEET.picket[1]), y1 = Y(SHEET.picket[0]), H = y1 - y0; g.fillStyle = '#b9b9b6'; g.fillRect(0, y0 + 34, w, 17); g.fillRect(0, y1 - 34, w, 17); for (let i = 0; i < 6; i++) { const x = X(i, 6); g.fillStyle = '#e0e0dd'; g.beginPath(); g.moveTo(x - 23, y1); g.lineTo(x - 23, y0 + 18); g.lineTo(x, y0 + 2); g.lineTo(x + 23, y0 + 18); g.lineTo(x + 23, y1); g.fill(); g.fillStyle = 'rgba(50,48,44,.35)'; g.fillRect(x + 17, y0 + 18, 6, H); g.fillStyle = 'rgba(70,64,54,.3)'; g.fillRect(x - 23, y0 + 14, 46, 10); } }
    { const y0 = Y(SHEET.coil[1]), y1 = Y(SHEET.coil[0]), H = y1 - y0; g.strokeStyle = '#d6d6d4'; g.lineWidth = 3.4; for (let i = 0; i < 6; i++) for (const o of [-w, 0, w]) { g.beginPath(); g.ellipse(X(i, 6) + o, (y0 + y1) / 2, 62, H / 2 - 7, (i & 1 ? 1 : -1) * 0.16, 0, 7); g.stroke(); } g.fillStyle = '#e8e8e6'; const r = rng(3); for (let k = 0; k < 90; k++) { const a = r() * 6.28, x = X(Math.floor(r() * 6), 6) + 62 * Math.cos(a), y = (y0 + y1) / 2 + (H / 2 - 7) * Math.sin(a); g.fillRect((x + w) % w - 4, y - 1.2, 8, 2.4); } }
  }); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  FM = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.03, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.8 }); FM.color.setRGB(1.28, 1.28, 1.28); FM.userData.per = 1 / 1.2; return FM;
}

/* ---------------- old plaster: algae running down from the coping, damp rising from the foot, cracks and mended places. A sheet is 6 m of wall, from the ground to the top ---------------- */
const per = (x, y, n, k) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), h = (p, q) => hash2(((p % n) + n) % n + k * 57, q + k * 131); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v); }; // noise that joins at both ends of the sheet
const pixels = (g, w, h, f) => { if (!g.createImageData) return; const im = g.createImageData(w, h), d = im.data; if (!d || !d.length) return; const o = [0, 0, 0, 1]; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { o[3] = 1; f(x / w, 1 - (y + 0.5) / h, o); d[i] = o[0] * 255; d[i + 1] = o[1] * 255; d[i + 2] = o[2] * 255; d[i + 3] = o[3] * 255; } g.putImageData(im, 0, 0); };
let SM = null, CM = null;
function stucco() {
  if (SM) return SM; const t = canvasTex(512, 256, (g, w, h) => {
    const len = new Float32Array(w), dark = new Float32Array(w), damp = new Float32Array(w); for (let x = 0; x < w; x++) { const u = x / w; len[x] = 0.05 + 0.75 * per(u * 26, 0.5, 26, 1) ** 3 + 0.35 * per(u * 90, 0.5, 90, 2) ** 4; dark[x] = 0.25 + 0.6 * per(u * 34, 3.5, 34, 3); damp[x] = 0.07 + 0.2 * per(u * 9, 0.5, 9, 4) + 0.06 * per(u * 60, 0.5, 60, 5); }
    pixels(g, w, h, (u, v, o) => { const x = Math.min(w - 1, Math.floor(u * w)); let k = 0.97 + 0.12 * (per(u * 7, v * 2.4, 7, 6) - 0.5) + 0.1 * (per(u * 24, v * 8, 24, 7) - 0.5) + 0.07 * (per(u * 170, v * 5, 170, 8) - 0.5) + 0.05 * (hash2(x, Math.floor(v * h)) - 0.5); const a = Math.min(0.85, Math.exp(-(1 - v) / len[x]) * dark[x] * 1.15 * (0.75 + 0.5 * per(u * 60, v * 20, 60, 9))), q = v < damp[x] * 1.6 ? clamp(1.35 - v / damp[x], 0, 1) * (0.5 + 0.5 * per(u * 40, v * 14, 40, 10)) : 0; if (per(u * 5 + 0.4, v * 1.6, 5, 12) > 0.74) k *= 0.88 + 0.08 * per(u * 50, v * 20, 50, 13);
      o[0] = k * (1 - 0.72 * a) * (1 - 0.42 * q); o[1] = k * (1 - 0.7 * a) * (1 - 0.45 * q); o[2] = k * (1 - 0.74 * a) * (1 - 0.58 * q); for (let i = 0; i < 3; i++) o[i] = clamp(o[i] * 0.94, 0, 1); });
    const r = rng(17); g.lineWidth = 1; for (let i = 0; i < 9; i++) { let x = r() * w, y = r() * h * 0.9; g.strokeStyle = `rgba(40,36,30,${0.22 + r() * 0.3})`; g.beginPath(); g.moveTo(x, y); let a = r() * 6.3; for (let k = 0; k < 14; k++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * 7; y += Math.sin(a) * 7 + 1.5; g.lineTo(x, y); } g.stroke(); }
  }); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; SM = new THREE.MeshStandardMaterial({ vertexColors: true, map: t, roughness: 0.95 }); SM.color.setRGB(1.14, 1.14, 1.14); SM.userData.per = 1; return weather(SM, { k: 0.55, scale: 0.5, bump: 0.6 });
}
// patches, two by two: bricks where the plaster fell off (twice), lime wash left on bare brick, green damp
const SCAR = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];
function scars() {
  if (CM) return CM; const t = canvasTex(512, 512, (g, w, h) => pixels(g, w, h, (u, v, o) => {
    const c = (u >= 0.5 ? 1 : 0) + (v < 0.5 ? 2 : 0), x = (u * 2) % 1, y = (v * 2) % 1, n = per(x * 5 + c * 9, y * 5, 997, 20) * 0.55 + per(x * 15 + c * 9, y * 15, 997, 21) * 0.3 + per(x * 42, y * 42 + c * 5, 997, 22) * 0.15, rx = x * 2 - 1, ry = y * 2 - 1, m = 1.18 - Math.hypot(rx * 1.06, ry * 1.12) - (0.72 - n) * 1.15, e = (z, q) => clamp((z - q) * 9, 0, 1);
    if (c < 2) { const row = Math.floor(y * 15.5), f = y * 15.5 - row, b = x * 5.2 + (row & 1) * 0.5, i = Math.floor(b), q = b - i, mortar = f < 0.14 || q < 0.045, k = 0.72 + 0.42 * hash2(i + c * 7, row) + 0.2 * (n - 0.5), sh = 1 - 0.55 * clamp(1 - m * 7, 0, 1); if (mortar) { o[0] = 0.5 * sh; o[1] = 0.46 * sh; o[2] = 0.4 * sh; } else { o[0] = 0.62 * k * sh; o[1] = 0.335 * k * sh; o[2] = 0.245 * k * sh; } o[3] = e(m, 0.02); }
    else if (c === 2) { const k = 0.86 + 0.4 * (n - 0.5), q = 1 - Math.max(Math.abs(rx), Math.abs(ry)) + 0.55 * (n - 0.5); o[0] = 0.72 * k; o[1] = 0.68 * k; o[2] = 0.6 * k; o[3] = clamp(q * 3.4, 0, 0.8) * clamp((per(x * 9 + 3, y * 4, 997, 25) * 0.6 + n * 0.6 - 0.36) * 3.2, 0, 1); }
    else { o[0] = 0.21; o[1] = 0.24; o[2] = 0.14; o[3] = clamp(m * 1.2, 0, 0.62) * clamp(n * 2.2 - 0.4, 0, 1); }
  })); t.anisotropy = 4; CM = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.95 }); CM.userData.per = 1; return CM;
}
const scar = (D, i, x, y, z, f, w, h, col) => { const [u, v] = SCAR[i], a = f > 0 ? x - w : x + w, b = f > 0 ? x + w : x - w; D.quad(scars(), [a, y - h, z], [b, y - h, z], [b, y + h, z], [a, y + h, z], col, [u + 0.004, u + 0.496, v + 0.004, v + 0.496]); };

/* ---------------- what is painted on them: rules of the railway, campaigns, small trades. No real firm is named ---------------- */
const SAY = {
  gur: ['ਪਟੜੀ ਪਾਰ ਕਰਨਾ|ਮਨ੍ਹਾ ਹੈ', 'ਰੇਲ ਭੂਮੀ', 'ਪਾਣੀ ਬਚਾਓ'], ben: ['রেললাইন পার|হওয়া নিষেধ', 'রেল ভূমি', 'জল বাঁচান'], tam: ['தண்டவாளத்தை|கடக்காதீர்', 'ரயில்வே நிலம்', 'மரம் வளர்ப்போம்'], tel: ['పట్టాలు|దాటరాదు', 'రైల్వే స్థలం', 'నీటిని కాపాడండి'],
  kan: ['ಹಳಿ|ದಾಟಬೇಡಿ', 'ರೈಲ್ವೆ ಜಾಗ', 'ನೀರು ಉಳಿಸಿ'], mal: ['പാളം മുറിച്ചു|കടക്കരുത്', 'റെയിൽവേ ഭൂമി', 'ജലം സംരക്ഷിക്കൂ'], guj: ['પાટા ઓળંગવા|મના છે', 'રેલ ભૂમિ', 'પાણી બચાવો'], ori: ['ରେଳ ଧାରଣା ପାର|ହେବା ମନା', 'ରେଳ ଭୂମି', 'ଜଳ ବଞ୍ଚାନ୍ତୁ'],
  dev: ['रेल फाटक पर|रुकें · देखें · चलें', 'रेल सम्पत्ति|आपकी सम्पत्ति', 'पेड़ लगाओ|जीवन बचाओ'],
};
const COMMON = [['पटरी पार करना|मना है', '#a82a20', '#d9d6cb'], ['स्वच्छ रेल|स्वच्छ भारत', '#1f4f8f', '#dcdace'], ['RAILWAY LAND|रेल भूमि', '#1d1f21', '#c9a53a'], ['जल ही जीवन है', '#1c5fa0', '#d5d8d4'], ['सीमेंट · सरिया · बालू|थोक भाव', '#ead36a', '#8f2f26'], ['COACHING CENTRE|IX · X · XI · XII', '#23315e', '#d2a93e'], ['बेटी बचाओ|बेटी पढ़ाओ', '#8d2d6c', '#dad6c8']], PAINT = [['#1f5c3a', '#d8d5c9'], ['#1d1f21', '#c9a53a'], ['#1c5fa0', '#d3d6d2']];
const WORDS = new Map();
function words(script) { // ten boards, two in a row
  if (WORDS.has(script)) return WORDS.get(script); const own = (SAY[script] || SAY.dev).map((t, i) => [t, ...PAINT[i]]), all = [...COMMON, ...own], f = script === 'gur' ? FONT.gur : 'sans-serif';
  const t = canvasTex(1024, 640, (g, w, h) => {
    g.clearRect(0, 0, w, h); const W = w / 2, H = h / 5; all.forEach(([text, ink, ground], i) => {
      const x0 = (i % 2) * W, y0 = Math.floor(i / 2) * H, r = rng(i * 7 + 5), L = text.split('|'); g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip(); g.fillStyle = ground; g.fillRect(x0 + 5, y0 + 5, W - 10, H - 10); g.strokeStyle = ink; g.lineWidth = 2.5; if (i % 3 !== 1) g.strokeRect(x0 + 13, y0 + 12, W - 26, H - 24);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; L.forEach((s, k) => { let z = L.length > 1 ? 50 : 72; const fam = i < 7 ? (/[A-Z]{3}/.test(s) ? FONT.bar : FONT.dev) : f; g.font = `800 ${z}px ${fam}`; while (g.measureText(s).width > W - 44) g.font = `800 ${(z -= 2)}px ${fam}`; g.fillText(s, x0 + W / 2, y0 + H * (L.length > 1 ? 0.3 + k * 0.42 : 0.52)); });
      g.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 420; k++) { g.globalAlpha = 0.12 + r() * 0.5; const s = r() < 0.12 ? 14 : 4; g.fillRect(x0 + r() * W, y0 + r() * H, 1 + r() * s, 1 + r() * s * 0.6); } g.globalAlpha = 1; g.restore();
    });
  }); t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); m.userData.per = 1; m.vertexColors = true; WORDS.set(script, m); return m;
}

/* ---------------- pieces ---------------- */
// one side of a wall between two posts. rows: [height at the first post, height at the second, colour there, colour there], lowest first; f: 1 looks to +z
function side(K, mat, L, z, f, rows, u0, k = 1) {
  const per = (mat.userData.per || 1) * k; for (let i = 0; i + 1 < rows.length; i++) { const [a0, b0, ca, cb] = rows[i], [a1, b1, da, db] = rows[i + 1]; if (a1 - a0 < 0.005 && b1 - b0 < 0.005) continue; const uv = [u0 * per, (u0 + L) * per, a0 * per, a1 * per];
    if (f > 0) K.quad(mat, [0, a0, z], [L, b0, z], [L, b1, z], [0, a1, z], [ca, cb, db, da], uv); else K.quad(mat, [L, b0, z], [0, a0, z], [0, a1, z], [L, b1, z], [cb, ca, da, db], [-uv[1], -uv[0], uv[2], uv[3]]); } }
// coping: a slab over the wall, falling to both sides
function cope(K, mat, L, ya, yb, h, w, col) {
  const p = (x, y, z) => [x, y, z], W = w / 2, e = h * 0.62, up = (z0, y0, z1, y1) => K.quad(mat, p(0, ya + y0, z0), p(L, yb + y0, z0), p(L, yb + y1, z1), p(0, ya + y1, z1), col);
  up(W, 0, W, e); up(W, e, 0, h); K.quad(mat, p(0, ya + h, 0), p(L, yb + h, 0), p(L, yb + e, -W), p(0, ya + e, -W), col); K.quad(mat, p(L, yb, -W), p(0, ya, -W), p(0, ya + e, -W), p(L, yb + e, -W), col); K.quad(mat, p(0, ya, -W), p(L, yb, -W), p(L, yb, W), p(0, ya, W), mul(col, 0.7)); }
// a post or pilaster standing on x, its foot darker; cap: [over the edge, height]
function post(K, mat, x, w, d, lo, foot, hi, col, dark, cap = null, capMat = mat, capCol = col) {
  const a = w / 2, b = d / 2, q = (p0, p1, y0, y1, c0, c1) => K.quad(mat, [p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], [c0, c0, c1, c1]), C = [[x - a, b], [x + a, b], [x + a, -b], [x - a, -b]];
  for (let i = 0; i < 4; i++) { const p = C[i], n = C[(i + 1) % 4]; q(p, n, lo, foot, mul(dark, 0.86), dark); q(p, n, foot, hi, col, col); } if (cap) K.box(capMat, x - a - cap[0], x + a + cap[0], hi, hi + cap[1], -b - cap[0], b + cap[0], capCol, ''); else K.quad(mat, [x - a, hi, b], [x + a, hi, b], [x + a, hi, -b], [x - a, hi, -b], col); }

// Every kind draws one panel: p = { L, u, y: [ground, ground], t: [top, top], h: random numbers, a, b: the wall ends here }. S: its look, the same for a whole block
const P = {
  // brick wall with a coat of plaster and lime wash, a dark foot, pilasters
  plaster(K, D, p, S) {
    const M = civil(), m = stucco(), L = p.L, T = 0.12, [ya, yb] = p.y, [ta, tb] = p.t, w = (i) => p.h(20 + i), tint = mul(S.col, 0.95 + 0.08 * w(0)), foot = S.band || tint, dado = 0.34, u0 = p.u / 6 + S.shift, u1 = (p.u + L) / 6 + S.shift;
    for (const f of [1, -1]) { const z = T * f, A = f > 0 ? 0 : L, B = f > 0 ? L : 0, q = (y0, y1, v0, v1, c0, c1) => K.quad(m, [A, f > 0 ? y0[0] : y0[1], z], [B, f > 0 ? y0[1] : y0[0], z], [B, f > 0 ? y1[1] : y1[0], z], [A, f > 0 ? y1[0] : y1[1], z], [c0, c0, c1, c1], [f > 0 ? u0 : -u1, f > 0 ? u1 : -u0, v0, v1]); q([ya - 0.45, yb - 0.45], [ya, yb], 0.004, 0.02, mul(foot, 0.55), mul(foot, 0.8)); if (S.band) q([ya, yb], [ya + dado, yb + dado], 0.02, 0.19, foot, foot); q([ya + (S.band ? dado : 0), yb + (S.band ? dado : 0)], [ta, tb], S.band ? 0.19 : 0.02, 0.996, tint, tint); } cope(K, M.render, L, ta, tb, 0.075, 0.36, blend(S.cope, MOULD, 0.2 + 0.35 * w(1)));
    /* where the plaster has come off, the brick shows */
    if (w(2) < S.bald) { const f = w(3) < 0.7 ? S.face : -S.face, h = 0.3 + 0.3 * w(6), rx = h * (0.9 + 0.7 * w(7)), y0 = Math.max(ya, yb), t = Math.min(ta, tb), y = w(5) < 0.6 ? y0 + h * 0.72 : t - h * 0.8; scar(D, w(8) < 0.5 ? 0 : 1, lerp(rx + 0.2, L - rx - 0.2, w(4)), y, (T + 0.006) * f, f, rx, h, [0.9, 0.9, 0.9]); }
    const pil = (x, y, t, k) => post(K, M.render, x, 0.36, 0.38, y - 0.45, y + (S.band ? dado : 0.3), t + 0.02, blend(tint, MOULD, 0.1 + 0.12 * k), S.band ? foot : blend(tint, MUD, 0.45), [0.045, 0.09], M.render, blend(S.cope, MOULD, 0.25)); if (p.i % S.every === 0 || p.a) pil(0, ya, ta, w(9)); if (p.b) pil(L, yb, tb, w(1));
  },
  // bare brick: piers, a row of bricks on edge or a skim of cement on top, broken in places
  brick(K, D, p, S) {
    const M = civil(), m = M.brick, sc = S.scale || 1, L = p.L, T = 0.115, [ya, yb] = p.y, [ta, tb] = p.t, w = (i) => p.h(20 + i), c = (e) => mul(S.col, 0.88 + 0.22 * p.n(e, 1)), low = (e) => blend(c(e), blend(MUD, MOSS, 0.4), 0.45), top = (e) => blend(c(e), MOULD, 0.3 + 0.35 * p.n(e, 3)), broken = w(1) < S.broken && !p.a && !p.b;
    if (!broken) { for (const f of [1, -1]) side(K, m, L, T * f, f, [[ya - 0.45, yb - 0.45, mul(low(0), 0.7), mul(low(1), 0.7)], [ya + 0.2 + 0.3 * p.n(0, 5), yb + 0.2 + 0.3 * p.n(1, 5), low(0), low(1)], [ya + 0.75, yb + 0.75, c(0), c(1)], [ta - 0.25, tb - 0.25, c(0), c(1)], [ta, tb, top(0), top(1)]], p.u, sc); if (S.cement) cope(K, M.render, L, ta, tb, 0.06, 0.29, blend(CONC, MOULD, 0.35)); else { K.quad(m, [0, ta, T], [L, tb, T], [L, tb, -T], [0, ta, -T], top(0)); } }
    else { let x = 0, d = 0; const N = 7; for (let i = 0; i < N; i++) { const x1 = L * (i + 1) / N, u = i / (N - 1), dip = Math.round((0.16 + 0.75 * w(2)) * Math.sin(Math.PI * clamp(u * 1.1 - 0.05, 0, 1)) ** 0.7 * (0.75 + 0.5 * p.h(50 + i)) / 0.075) * 0.075, g = lerp(ya, yb, (x + x1) / 2 / L), t = Math.max(g + 0.3, lerp(ta, tb, (x + x1) / 2 / L) - dip), q = c(0); for (const f of [1, -1]) { const z = T * f, a = f > 0 ? x : x1, b = f > 0 ? x1 : x, per = m.userData.per * sc, U = (v) => (p.u + v) * per * f; K.quad(m, [a, g - 0.45, z], [b, g - 0.45, z], [b, g + 0.4, z], [a, g + 0.4, z], [low(0), low(0), q, q], [U(a), U(b), (g - 0.45) * per, (g + 0.4) * per]); K.quad(m, [a, g + 0.4, z], [b, g + 0.4, z], [b, t, z], [a, t, z], [q, q, top(0), top(1)], [U(a), U(b), (g + 0.4) * per, t * per]); } K.quad(m, [x, t, T], [x1, t, T], [x1, t, -T], [x, t, -T], mul(BRICK, 1.05)); if (i && Math.abs(t - d) > 0.01) { const y0 = Math.min(t, d), y1 = Math.max(t, d); if (t > d) K.quad(m, [x, y0, -T], [x, y0, T], [x, y1, T], [x, y1, -T], q); else K.quad(m, [x, y0, T], [x, y0, -T], [x, y1, -T], [x, y1, T], q); } d = t; x = x1; } }
    /* lime wash or plaster of earlier years, left in patches; green damp at the foot */
    if (!broken) { const f = w(4) < 0.75 ? S.face : -S.face, y0 = Math.max(ya, yb), t = Math.min(ta, tb), h = (t - y0) / 2; if (w(3) < S.coat) scar(D, 2, L / 2, y0 + h * 1.02, (T + 0.006) * f, f, L * (0.36 + 0.13 * w(6)), h * 0.95, [0.86, 0.85, 0.82]); else if (w(3) > 0.88) scar(D, 3, L * (0.3 + 0.4 * w(5)), y0 + 0.36, (T + 0.006) * f, f, 0.85, 0.42, [1, 1, 1]); }
    if (p.i % S.every === 0 || p.a) post(K, m, 0, 0.35, 0.36, ya - 0.45, ya + 0.35, ta + 0.09, c(0), low(0), [0.03, 0.06], M.render, blend(CONC, MOULD, 0.3)); if (p.b) post(K, m, L, 0.35, 0.36, yb - 0.45, yb + 0.35, tb + 0.09, c(1), low(1), [0.03, 0.06], M.render, blend(CONC, MOULD, 0.3));
  },
  // planks of concrete, 30 cm each, slid between posts; every panel is level and steps with the ground
  precast(K, D, p, S) {
    const m = civil().conc, L = p.L, [ya, yb] = p.y, H = Math.min(...p.t), lo = Math.min(ya, yb) - 0.4, k = civil().plank, P = k.userData.per, n = Math.round((H - lo) / 0.3), w = (i) => p.h(20 + i), u = p.h(29), v = Math.floor(p.h(28) * 8) / 8, miss = w(1) < 0.035 && !p.a && !p.b ? 1 + Math.floor(w(2) * 2) : 0, top = H - miss * 0.3, c = mul(S.col, 0.92 + 0.14 * w(0)), mud = blend(c, MUD, 0.5), dark = blend(c, MOULD, 0.18 + 0.3 * w(3)), g = Math.max(ya, yb);
    for (const f of [1, -1]) { const z = 0.03 * f, q = (y0, y1, c0, c1) => (f > 0 ? K.quad(k, [0, y0, z], [L, y0, z], [L, y1, z], [0, y1, z], [c0, c0, c1, c1], [u, u + L * P, (y0 - H) * P + v, (y1 - H) * P + v]) : K.quad(k, [L, y0, z], [0, y0, z], [0, y1, z], [L, y1, z], [c0, c0, c1, c1], [u, u + L * P, (y0 - H) * P + v, (y1 - H) * P + v])); q(lo, g + 0.22, mul(mud, 0.75), mud); q(g + 0.22, g + 0.7, mud, c); q(g + 0.7, top - 0.2, c, c); q(top - 0.2, top, c, dark); } K.quad(m, [0, top, 0.03], [L, top, 0.03], [L, top, -0.03], [0, top, -0.03], dark);
    const one = (x, y, t) => { const h = t + 0.1, q = mul(S.post, 0.95 + 0.1 * w(5)); post(K, m, x, 0.2, 0.2, y - 0.4, y + 0.3, h, q, blend(q, MUD, 0.45)); K.face(m, [[x - 0.1, h, 0.1, 0, 0], [x + 0.1, h, 0.1, 0.2, 0], [x, h + 0.09, 0, 0.1, 0.1]], q); K.face(m, [[x + 0.1, h, -0.1, 0, 0], [x - 0.1, h, -0.1, 0.2, 0], [x, h + 0.09, 0, 0.1, 0.1]], q); K.face(m, [[x + 0.1, h, 0.1, 0, 0], [x + 0.1, h, -0.1, 0.2, 0], [x, h + 0.09, 0, 0.1, 0.1]], q); K.face(m, [[x - 0.1, h, -0.1, 0, 0], [x - 0.1, h, 0.1, 0.2, 0], [x, h + 0.09, 0, 0.1, 0.1]], q); };
    one(0, ya, p.a ? H : Math.max(H, p.before)); if (p.b) one(L, yb, H);
  },
  // rubble or squared stone with a cement coping
  stone(K, D, p, S) {
    const M = civil(), m = M.stone, L = p.L, T = 0.2, [ya, yb] = p.y, [ta, tb] = p.t, c = (e) => mul(S.col, 0.86 + 0.24 * p.n(e, 1)), low = (e) => blend(c(e), blend(MUD, MOSS, S.moss), 0.4), top = (e) => blend(c(e), MOULD, 0.2 + 0.4 * p.n(e, 3));
    for (const f of [1, -1]) side(K, m, L, T * f, f, [[ya - 0.45, yb - 0.45, mul(low(0), 0.72), mul(low(1), 0.72)], [ya + 0.15 + 0.3 * p.n(0, 5), yb + 0.15 + 0.3 * p.n(1, 5), low(0), low(1)], [ya + 0.7, yb + 0.7, c(0), c(1)], [ta - 0.22, tb - 0.22, c(0), c(1)], [ta, tb, top(0), top(1)]], p.u, S.scale || 1);
    if (S.dry) { let x = 0; while (x < L - 0.05) { const l = Math.min(L - x, 0.42 + 0.45 * p.h(60 + Math.round(x * 5))), h = 0.12 + 0.12 * p.h(80 + Math.round(x * 5)), y = lerp(ta, tb, (x + l / 2) / L); K.box(m, x + 0.02, x + l - 0.02, y - 0.05, y + h, -T - 0.02, T + 0.02, mul(c(0), 0.85 + 0.3 * p.h(70 + Math.round(x * 5))), 'y'); x += l; } } else cope(K, M.render, L, ta, tb, 0.09, 0.5, blend(OLDCONC, MOULD, 0.2 + 0.25 * p.h(21)));
    if (p.i % S.every === 0 || p.a) post(K, m, 0, 0.5, 0.52, ya - 0.45, ya + 0.3, ta + 0.12, c(0), low(0), [0.04, 0.09], M.render, OLDCONC); if (p.b) post(K, m, L, 0.5, 0.52, yb - 0.45, yb + 0.3, tb + 0.12, c(1), low(1), [0.04, 0.09], M.render, OLDCONC);
  },
  // upright slabs of split sandstone, shoulder to shoulder, no two of one height
  slab(K, D, p, S) {
    const m = civil().render, L = p.L, [ya, yb] = p.y, [ta, tb] = p.t, n = 6; for (let i = 0; i < n; i++) { const h = (k) => p.h(20 + i * 5 + k), x0 = L * i / n + 0.015, x1 = L * (i + 1) / n - 0.015, u = (i + 0.5) / n, g = lerp(ya, yb, u), t = lerp(ta, tb, u) - 0.28 * h(0) ** 2, z = 0.03 * (h(1) - 0.5), T = 0.028 + 0.014 * h(2), c = mul(blend(S.col, S.col2, h(3)), 0.88 + 0.2 * h(4)), lo = blend(c, MUD, 0.35), sl = 0.07 * (h(2) - 0.5); if (h(1) > 0.985) continue;
      for (const f of [1, -1]) { const zz = z + T * f, a = f > 0 ? x0 : x1, b = f > 0 ? x1 : x0, s = f > 0 ? 1 : -1; K.quad(m, [a, g - 0.4, zz], [b, g - 0.4, zz], [b, g + 0.45, zz], [a, g + 0.45, zz], [lo, lo, c, c]); K.quad(m, [a, g + 0.45, zz], [b, g + 0.45, zz], [b, t + sl * s, zz], [a, t - sl * s, zz], c); } K.quad(m, [x0, t - sl, z + T], [x1, t + sl, z + T], [x1, t + sl, z - T], [x0, t - sl, z - T], mul(c, 1.06)); K.quad(m, [x1, g, z + T], [x1, g, z - T], [x1, t + sl, z - T], [x1, t + sl, z + T], mul(c, 0.9)); K.quad(m, [x0, g, z - T], [x0, g, z + T], [x0, t - sl, z + T], [x0, t - sl, z - T], mul(c, 0.9)); }
    if (S.bar) { const M = civil().steel; for (const f of [1, -1]) K.bar([0, ta - 0.42, 0.075 * f], [L, tb - 0.42, 0.075 * f], 0.01, 0.05, RUST, { mat: M }); }
  },
  // concrete pickets, or an iron railing on a low wall between pillars
  picket(K, D, p, S) {
    const M = civil(), F = fence(), L = p.L, [ya, yb] = p.y, [ta, tb] = p.t, [v0, v1] = SHEET[S.iron ? 'iron' : 'picket'], n = Math.max(1, Math.round((L - 0.3) / 1.2)), sill = S.sill || 0, e = S.iron ? 0.17 : 0.09, c = mul(S.col, 0.92 + 0.14 * p.h(20)), z0 = sill ? sill : 0.06;
    if (sill) { const d = S.band, r = (f) => [[ya - 0.45, yb - 0.45, mul(blend(d, MUD, 0.5), 0.8), mul(blend(d, MUD, 0.5), 0.8)], [ya + 0.25, yb + 0.25, blend(d, MUD, 0.2), blend(d, MUD, 0.2)], [ya + sill, yb + sill, d, d]]; for (const f of [1, -1]) side(K, M[S.mat || 'render'], L, 0.14 * f, f, r(f), p.u); cope(K, M.render, L, ya + sill, yb + sill, 0.05, 0.36, S.cope); }
    K.quad(F, [e, ya + z0, 0], [L - e, yb + z0, 0], [L - e, tb, 0], [e, ta, 0], [blend(c, MUD, 0.25), blend(c, MUD, 0.25), c, c], [0, n, v0, v1]);
    const q = S.pillar || c, w = S.iron ? 0.34 : 0.18, one = (x, y, t) => post(K, M[S.iron ? S.mat || 'render' : 'conc'], x, w, w, y - 0.45, y + 0.25, t + (S.iron ? 0.14 : 0.06), q, blend(q, MUD, S.iron ? 0.2 : 0.4), S.iron ? [0.045, 0.1] : null, M.render, S.cope); one(0, ya, ta); if (p.b) one(L, yb, tb);
  },
  // two steel beams on posts, as put up along the fast lines
  beam(K, D, p, S) {
    const m = civil().steel, L = p.L, [ya, yb] = p.y, out = [[-0.155, 0.02], [-0.1, 0.075], [-0.045, 0.02], [0.045, 0.02], [0.1, 0.075], [0.155, 0.02]], v = BAND.plain, c = mul(S.col, 0.94 + 0.1 * p.h(20)), f = S.face;
    for (const h of [0.52, 1.12]) for (let i = 0; i + 1 < out.length; i++) { const [y0, a] = out[i], [y1, b] = out[i + 1], uv = [p.u / 1.2, (p.u + L) / 1.2, ...v], za = (a + 0.03) * f, zb = (b + 0.03) * f, A = [0, ya + h + y0, za], B = [L, yb + h + y0, za], C = [L, yb + h + y1, zb], E = [0, ya + h + y1, zb], e = -0.006 * f, k = mul(c, i === 2 ? 0.86 : 1); if (f > 0) { K.quad(m, A, B, C, E, k, uv); K.quad(m, [B[0], B[1], B[2] + e], [A[0], A[1], A[2] + e], [E[0], E[1], E[2] + e], [C[0], C[1], C[2] + e], mul(k, 0.8), uv); } else { K.quad(m, B, A, E, C, k, uv); K.quad(m, [A[0], A[1], A[2] + e], [B[0], B[1], B[2] + e], [C[0], C[1], C[2] + e], [E[0], E[1], E[2] + e], mul(k, 0.8), uv); } }
    const one = (x, y) => K.box(m, x - 0.04, x + 0.04, y - 0.4, y + 1.36, -0.05, 0.05, mul(c, 0.86), 'y'); one(0, ya); if (p.b) one(L, yb);
  },
  // old rails as posts, three wires or tubes
  rails(K, D, p, S) {
    const m = civil().steel, L = p.L, [ya, yb] = p.y, one = (x, y, k) => { K.box(m, x - 0.035, x + 0.035, y - 0.4, y + S.H, -0.055, 0.055, S.col, 'y'); K.box(m, x - 0.038, x + 0.038, y + S.H - 0.3, y + S.H + 0.004, -0.058, 0.058, k ? lin('#b9b5a8') : S.col, 'y'); }; one(0, ya, S.tip); if (p.b) one(L, yb, S.tip); for (const h of [0.34, 0.72, 1.08]) { const s = 0.03 * p.h(20 + h * 10); K.rod([0, ya + h, 0.06 * S.face], [L / 2, (ya + yb) / 2 + h - s, 0.06 * S.face], S.rod, S.wire, 3, m); K.rod([L / 2, (ya + yb) / 2 + h - s, 0.06 * S.face], [L, yb + h, 0.06 * S.face], S.rod, S.wire, 3, m); }
  },
};
// barbed wire on bent arms or a coil of blade wire along the top
function crown(D, p, S) {
  const m = civil().steel, L = p.L, [ta, tb] = S.kind === 'precast' ? [Math.min(...p.t), Math.min(...p.t)] : p.t, y0 = S.kind === 'precast' ? 0.1 : 0.08; if (S.wire === 2) { const [v0, v1] = SHEET.coil, F = fence(), h = 0.46; D.quad(F, [0, ta + y0, 0], [L, tb + y0, 0], [L, tb + y0 + h, 0], [0, ta + y0 + h, 0], GALV, [p.u / 1.2, (p.u + L) / 1.2, v0, v1]); for (const x of p.b ? [0, L] : [0]) D.rod([x, (x ? tb : ta) + y0 - 0.05, 0], [x, (x ? tb : ta) + y0 + 0.5, 0], 0.018, RUST, 3, m); return; }
  const f = -S.face, arm = (t) => [[0, t + y0 - 0.05, 0], [0, t + y0 + 0.38, 0.26 * f]], A = arm(ta), B = arm(tb); for (const [x, q] of p.b ? [[0, A], [L, B]] : [[0, A]]) D.bar([x, q[0][1], 0], [x, q[1][1], q[1][2]], 0.04, 0.04, RUST, { mat: m }); for (const k of [0.3, 0.63, 0.96]) { const y = (q) => lerp(q[0][1], q[1][1], k), z = 0.26 * f * k; D.rod([0, y(A), z], [L, y(B), z], 0.008, RUST, 3, m); }
}

/* ---------------- which kind stands where ---------------- */
const LIME = ['#bdb8aa', '#c4b793', '#b99a62', '#b4aa94', '#b98f78', '#a3a092', '#9aa79f', '#b7a071'].map(lin), DADO = [lin('#5c3428'), lin('#5c3428'), lin('#3b3f42'), lin('#6c4632'), null, null].map((c) => c);
const TOWN = { // the masonry of the region, the commonest first
  gangetic: ['plaster', 'brick', 'plaster', 'precast', 'brick'], punjab: ['brick', 'plaster', 'precast', 'plaster'], rajasthan: ['slab', 'stone', 'plaster', 'slab', 'precast'], foothill: ['stone', 'plaster', 'brick', 'precast'], himalaya: ['stone', 'stone', 'plaster'], ghats: ['stone', 'plaster', 'precast', 'stone'], deccan: ['stone', 'plaster', 'precast', 'plaster'],
  konkan: ['laterite', 'laterite', 'plaster', 'precast'], kerala: ['laterite', 'plaster', 'laterite', 'precast'], coastal_tn: ['plaster', 'precast', 'plaster', 'brick'], coastal_ap: ['plaster', 'precast', 'stone', 'plaster'], bengal: ['brick', 'plaster', 'brick', 'precast'], coalbelt: ['brick', 'plaster', 'precast', 'stone'], assam: ['brick', 'plaster', 'picket', 'precast'] };
const ROCK = { rajasthan: lin('#a37a60'), ghats: STONES.basalt, deccan: STONES.grey, himalaya: STONES.grey, foothill: STONES.grey, coastal_ap: STONES.grey, coastal_tn: STONES.buff, konkan: STONES.laterite, kerala: STONES.laterite };
// q: a number from 0 to 1 that settles everything else; face: which side the tracks are on
export function wallStyle(kind, region, q, face) {
  const h = (i) => { const v = Math.sin(q * 997.13 + i * 12.9898) * 43758.5453; return v - Math.floor(v); }, of = (L, i) => L[Math.floor(h(i) * L.length) % L.length], S = { kind, face, draw: P[kind], H: 1.9, every: 1, wire: 0, ads: 0 };
  if (kind === 'plaster') Object.assign(S, { col: of(LIME, 1), band: of(DADO, 2), cope: blend(CONC, MOULD, 0.15), every: 1 + Math.floor(h(3) * 3), H: 1.65 + 0.45 * h(4), bald: 0.08 + 0.2 * h(5), shift: Math.floor(h(8) * 6) / 6 + 0.1 * h(9), wire: h(6) < 0.14 ? 1 : h(6) < 0.2 ? 2 : 0, ads: 0.2 });
  else if (kind === 'brick') Object.assign(S, { col: mul(blend(BRICK, lin('#8c7a66'), 0.12 + 0.2 * h(8)), 1.02 + 0.3 * h(1)), cement: h(2) < 0.7, every: h(3) < 0.75 ? 1 : 2, H: 1.55 + 0.5 * h(4), broken: 0.02 + 0.09 * h(5), coat: h(6) < 0.5 ? 0.35 : 0.08, ads: 0.13, wire: h(7) < 0.08 ? 1 : 0 });
  else if (kind === 'precast') { const w = h(1) < 0.28; Object.assign(S, { col: w ? lin('#b7b3a6') : mul(CONC, 0.88 + 0.16 * h(2)), post: w ? lin('#aeb0a8') : CONC, H: 1.95 + 0.3 * h(3), wire: h(4) < 0.22 ? 1 : h(4) < 0.36 ? 2 : 0, ads: w ? 0.24 : 0.07 }); }
  else if (kind === 'stone') Object.assign(S, { col: mul(ROCK[region] || STONES.grey, 0.92 + 0.2 * h(1)), H: 1.3 + 0.5 * h(2), scale: 1.75, every: h(3) < 0.5 ? 2 : 99, moss: ['konkan', 'kerala', 'ghats', 'himalaya', 'assam'].includes(region) ? 0.7 : 0.2, dry: ['himalaya', 'foothill', 'rajasthan'].includes(region) && h(4) < 0.5 });
  else if (kind === 'laterite') Object.assign(S, { kind: 'stone', draw: P.brick, col: mul(STONES.laterite, 1.12 + 0.2 * h(1)), scale: 0.55, H: 1.4 + 0.45 * h(2), every: 2, cement: true, broken: 0.01, coat: 0.12, ads: 0.08 });
  else if (kind === 'slab') { const kota = h(1) < 0.25; Object.assign(S, { col: kota ? lin('#7d867f') : lin('#ab7558'), col2: kota ? lin('#8f9285') : lin('#bd946f'), H: 1.35 + 0.4 * h(2), bar: h(3) < 0.4 }); }
  else if (kind === 'picket') Object.assign(S, { col: h(1) < 0.45 ? lin('#c1beb2') : CONC, H: 1.25 + 0.25 * h(2), cope: CONC });
  else if (kind === 'iron') Object.assign(S, { draw: P.picket, iron: 1, col: of(['#2f5d86', '#b89b3a', '#7d8285', '#2f6a4d', '#5b3a33', '#383d40'].map(lin), 1), band: of(LIME, 2), pillar: of(LIME, 2), sill: 0.45, H: 1.75, cope: blend(CONC, MOULD, 0.1) });
  else if (kind === 'beam') Object.assign(S, { col: GALV, H: 1.3 });
  else if (kind === 'rails') Object.assign(S, { col: RUST, tip: h(1) < 0.6, rod: h(2) < 0.5 ? 0.022 : 0.012, wire: h(2) < 0.5 ? mul(GALV, 0.8) : RUST, H: 1.22 });
  if (S.kind === 'beam' || S.kind === 'rails') S.wire = S.kind === 'rails' ? S.wire : 0; return S;
}

// Four lines: 0 and 1 the edge of the railway's land on the left and on the right, 2 and 3 the back of the outermost platforms there.
export class Walls {
  constructor(world) { this.W = world; this.age = -1; this.seed = [...String(world.route.id || world.route.name || 'x')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7); this.fresh(); }
  fresh() { const M = () => [new Map(), new Map(), new Map(), new Map()]; this.edges = M(); this.raws = M(); this.posts = M(); this.solid = M(); this.kinds = M(); this.homes = new Map(); this.age = this.W.yards ? this.W.yards.all.length : 0; }
  // the outer platform of a station on one side: [edge, from, to], null where a track lies outside of it
  outer(st, e) { const n = e ? st.plats.length - 1 : 0, p = st.plats[n], k = st.site?.decks?.[n]; if ((e ? p.hi : p.lo) !== null) return null; return [e ? p.b : -p.a, k ? st.s + k[0] : st.s0, k ? st.s + k[1] : st.s1]; }
  // the outermost track or platform at one step of the line, with the room a wall keeps from it
  raw(e, j) {
    const W = this.W, s = clamp(j * BIN, 1, W.path.length - 2), f = e ? 1 : -1; let m = -1e9; for (const t of W.net.graph.at(s)) if (s >= t.s0 && s <= t.s1) { const d = t.d(s) * f; if (d < FAR && d + TRACK > m) m = d + TRACK; } if (m < -1e8) m = TRACK;
    if (W.yards) for (const S of W.yards.sets.values()) if (S.s1 > s - BIN && S.s0 < s + BIN) { const E = S.edge ||= sidingEdge(S), i = j - E.j0; if (i >= 0 && i < E.n && E.v[e][i] > -1e8) m = Math.max(m, E.v[e][i] + SIDING); }
    for (const st of W.layout.stations) if (s > st.s0 - 400 && s < st.s1 + 400) { const o = this.outer(st, e); if (o && s > o[1] - BIN && s < o[2] + BIN) m = Math.max(m, o[0] + EDGE); } return m;
  }
  bin(e, j) { let v = this.edges[e].get(j); if (v !== undefined) return v; const raw = this.raws[e], q = (i) => { let x = raw.get(i); if (x === undefined) raw.set(i, x = this.raw(e, i)); return x; }, top = (i) => { let m = -1e9; for (let k = i - R; k <= i + R; k++) m = Math.max(m, q(k)); return m; }; let a = 0, n = 0; for (let i = -R + 1; i < R; i++) { const w = R - Math.abs(i); a += w * top(j + i); n += w; } this.edges[e].set(j, v = a / n); return v; }
  // where a line runs: metres from the first track, positive to the right
  line(e, s) { if (this.W.yards && this.W.yards.all.length !== this.age) this.fresh(); if (e > 1) { const st = this.stationAt(s, 30), o = st && this.outer(st, e - 2); return o ? (e > 2 ? 1 : -1) * (o[0] + EDGE) : 0; } const u = s / BIN, j = Math.floor(u); return (e ? 1 : -1) * lerp(this.bin(e, j), this.bin(e, j + 1), u - j); }
  ground(s, d) { const W = this.W; if (W.townLand) return W.townLand.level(s, d); if (W.land) { const p = W.path.world(s, d); return W.land.surface(p.x, p.z); } return W.ground.height(s, d); }
  post(e, k) { let q = this.posts[e].get(k); if (!q) { const s = clamp(k * STEP, 0, this.W.path.length - 1.01), d = this.line(e, s), p = this.W.path.world(s, d); this.posts[e].set(k, q = { s, d, x: p.x, z: p.z, y: this.ground(s, d) }); } return q; }
  // the houses of the map beside one stretch of 200 m, and whether one of them is nearer than r
  house(s, x, z, r) {
    const b = Math.floor(s / 200); let L = this.homes.get(b); if (!L) { const c = this.W.path.world(clamp(b * 200 + 100, 0, this.W.path.length - 1.01), 0), q = this.W.land || this.W.townLand; L = []; if (q && q.cells) for (const C of q.cells.values()) if (C.x < c.x + 210 && C.x + (C.size || 500) > c.x - 210 && C.z < c.z + 210 && C.z + (C.size || 500) > c.z - 210) for (const h of C.list) if ((h.x - c.x) ** 2 + (h.z - c.z) ** 2 < 210 * 210) L.push(h); this.homes.set(b, L); }
    for (const h of L) { const dx = x - h.x, dz = z - h.z, m = (h.l + h.w) / 2 + r; if (dx * dx + dz * dz > m * m) continue; const a = h.a || 0, u = dx * Math.cos(a) + dz * Math.sin(a), v = -dx * Math.sin(a) + dz * Math.cos(a); if (Math.max(Math.abs(u) - h.l / 2, Math.abs(v) - h.w / 2) < r) return true; } return false;
  }
  // is the place free for a wall?
  free(s, d) {
    const W = this.W, y = W.path.at(s, AT).y; if (W.net.nearTrack(s, d) < FREE || W.yards && W.yards.at(s, d, FREE) < FREE) return false; for (const t of W.route.tunnels || []) if (s > t.s0 - 14 && s < t.s1 + 14) return false; for (const b of W.route.bridges) if (Math.abs(s - b.s) < b.len / 2 + 9) return false; for (const c of W.layout.crossings) if (Math.abs(s - c.s) < 9) return false; for (const c of W.canals || []) if (s > c.a - 2 && s < c.b + 2 && Math.abs(d - c.d) < 7) return false;
    const g = this.ground(s, d); if (Math.abs(g + 0.64 - y) > 4.5) return false; const p = W.path.world(s, d), x = p.x, z = p.z, L = W.land || W.townLand; return !L || !(L.roads.hit(x, z) < 1.3 || L.wet(x, z) > 0.12 || Number.isFinite(L.ponds?.at(x, z)) || this.house(s, x, z, 0.8));
  }
  stationAt(s, m) { for (const st of this.W.layout.stations) if (s > st.s0 - m && s < st.s1 + m) return st; return null; }
  regionAt(s) { const W = this.W; if (W.region !== 'grand' && !W.route.biomes?.length) return W.region; let b = null, bd = 1e9; for (const st of W.layout.stations) { const d = Math.abs(st.s - s); if (d < bd) { bd = d; b = st; } } return (b && b.region) || dominantRegionAt(W.route, s); }
  // the kind of one block of the boundary, null where the line runs through open land without a fence
  kind(e, b) {
    let S = this.kinds[e].get(b); if (S !== undefined) return S; const W = this.W, s = clamp((b + 0.5) * BLOCK * STEP, 1, W.path.length - 2), q = hash2(b * 7 + e * 3 + this.seed, 11), v = hash2(b * 5 + e + this.seed, 29), st = this.stationAt(s, 170), reg = this.regionAt(s), L = TOWN[reg] || TOWN.gangetic, L_ = W.land || W.townLand; S = null;
    if (st && st.size !== 'halt' && st.category !== 'rural_halt') { const i = hash2(st.index + this.seed, 3 + e); S = wallStyle(v < 0.62 ? L[Math.floor(i * L.length)] : L[Math.floor(q * L.length)], reg, v < 0.62 ? i : q, e ? -1 : 1); }
    else { let n = 0, k = 0; if (L_) for (const u of [-70, -25, 25, 70]) for (const o of [9, 26, 44]) { const p = W.path.world(clamp(s + u, 1, W.path.length - 2), this.line(e, s) + (e ? o : -o)); n++; if (L_.cover(p.x, p.z) === 5) k++; } if (n && k / n > 0.42) { if (v < 0.86) S = wallStyle(L[Math.floor(q * L.length)], reg, q, e ? -1 : 1); } else if (fast(W.route) ? v < 0.62 : v < 0.05) S = wallStyle(fast(W.route) ? 'beam' : 'rails', reg, q, e ? -1 : 1); }
    this.kinds[e].set(b, S); return S;
  }
  // behind a platform: a lighter fence, the same all along it; nothing where the building stands
  behind(e, s) {
    const st = this.stationAt(s, 0), o = st && this.outer(st, e); if (!o || s < o[1] || s > o[2]) return null; if (!st.pre) this.W.land?.yard?.(st); const Q = st.pre && st.pre[(st.side ? 1 : 0) === e ? 0 : 1]; if ((Q ? Q.gap(s) : (st.side ? 1 : 0) === e && Math.abs(s - st.s - (st.bx || 0)) < stationHalf(st, this.regionAt(s)) + 1.5) || officeAt(st, s, this.line(e + 2, s), 1.5)) return null; const F = st.fence ||= [], reg = this.regionAt(s), i = hash2(st.index * 3 + this.seed, 5 + e), L = TOWN[reg] || TOWN.gangetic, small = st.size === 'halt' || st.category === 'rural_halt';
    return (F[e] ||= Object.assign(wallStyle(small ? (i < 0.6 ? 'picket' : 'rails') : i < (st.size === 'major' ? 0.5 : 0.24) ? 'iron' : i < 0.62 ? 'picket' : L[Math.floor(hash2(st.index, 9 + e) * L.length)], reg, i, e ? -1 : 1), { onPlat: st, wire: 0, ads: 0 }));
  }
  look(e, k) {
    const s = (k + 0.5) * STEP, d = this.line(e, s), N = this.W.net; if (N && (s < N.lo || s > N.hi)) return null; let K; if (e > 1) { K = this.behind(e - 2, s); if (!K) return null; } else { const st = this.stationAt(s, 6), o = st && this.outer(st, e); if (o && s > o[1] - 6 && s < o[2] + 6 && Math.abs(d) < o[0] + 9) return null; /* the fence of the platform is the edge */ K = this.kind(e, Math.floor((k + (e ? 23 : 0)) / BLOCK)); if (!K || hash2(k * 3 + e, this.seed) < 0.012) return null; }
    for (const u of [0.02, 0.5, 0.98]) { const q = (k + u) * STEP; if (q > this.W.path.length - 3 || q < 3 || !this.free(q, this.line(e, q))) return null; } return e < 2 && Math.abs(this.post(e, k).y - this.post(e, k + 1).y) > 1.2 ? null : K;
  }
  // the wall of one panel; short remnants are left out
  at(e, k) { const M = this.solid[e], q = (i) => { let v = M.get(i); if (v === undefined) M.set(i, v = this.look(e, i)); return v; }, S = q(k); return S && (q(k - 1) && q(k + 1) || q(k - 1) && q(k - 2) || q(k + 1) && q(k + 2)) ? S : null; }
  // does a wall stand within m metres of this place?
  near(s, d, m) { for (const e of [0, 1, 2, 3]) { const l = this.line(e, s); if (l && Math.abs(l - d) < m && this.at(e, Math.floor(s / STEP))) return true; } return false; }

  *chunkGen(s0, s1) {
    const W = this.W, g = new THREE.Group(); g.name = 'walls'; if (W.townLand) yield* W.townLand.ahead(s0 - 140, s1 + 140); this.line(0, s0); const K = new Kit(), D = new Kit(), T = new Kit(), m4 = new THREE.Matrix4(); let n = 0; const script = this.script((s0 + s1) / 2), Wm = words(script);
    for (const e of [0, 1, 2, 3]) for (let k = Math.ceil(s0 / STEP); k * STEP < s1; k++) {
      if (++n % 6 === 0) yield; const S = this.at(e, k); if (!S) continue; const A = this.post(e, k), B = this.post(e, k + 1), L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 0.5) continue; const back = this.at(e, k - 1), next = this.at(e, k + 1);
      const lev = (i) => { let a = 0, c = 0; for (let o = -2; o <= 2; o++) { a += this.post(e, i + o).y; c++; } return a / c; }, base = (i) => (S.onPlat ? Math.max(W.path.at(this.post(e, i).s, AT).y + Math.max(0, platformY(S.onPlat, this.post(e, i).s)), this.post(e, i).y) : Math.max(lev(i), this.post(e, i).y - 0.1)), t = [base(k) + S.H, base(k + 1) + S.H], y2 = S.onPlat ? [t[0] - S.H, t[1] - S.H] : [A.y, B.y];
      const p = { L, u: A.s, i: k, y: y2, t, a: back !== S, b: next !== S, before: back === S ? Math.min(base(k - 1), base(k)) + S.H : -1e9, h: (i) => hash2(k * 17 + e * 5, i + this.seed), n: (q, i) => hash2((k + q) * 13 + e * 7, i + 400) };
      m4.makeRotationY(-Math.atan2(B.z - A.z, B.x - A.x)); m4.setPosition(A.x, 0, A.z); K.at(m4); D.at(m4); if (S.onPlat) { const c = blend(OLDCONC, MUD, 0.35), q = Math.min(A.y, B.y) - 0.4; for (const f of [1, -1]) side(K, civil().render, L, 0.13 * f, f, [[q, q, mul(c, 0.75), mul(c, 0.75)], [y2[0] - 0.4, y2[1] - 0.4, c, c]], A.s); } S.draw(K, D, p, S); if (S.wire) crown(D, p, S);
      /* writing on the side of the tracks */
      if (S.ads && p.h(90) < S.ads && Math.min(...t) - Math.max(A.y, B.y) > 1.45) { T.at(m4); const f = S.face, i = script === 'dev' || script === 'gur' || !SAY[script] ? Math.floor(p.h(91) * 10) : [2, 5, 7, 8, 9, 7, 9, 1][Math.floor(p.h(91) * 8)], z = (S.kind === 'precast' ? 0.05 : 0.142) * f, x0 = 0.26, x1 = L - 0.26, yy = (Math.max(A.y, B.y) + Math.min(...t)) / 2 + 0.12, h = Math.min(0.52, (Math.min(...t) - Math.max(A.y, B.y)) / 2 - 0.3), u0 = (i % 2) / 2, v1 = 1 - Math.floor(i / 2) / 5, v0 = v1 - 0.2, a = f > 0 ? x0 : x1, b = f > 0 ? x1 : x0; T.quad(Wm, [a, yy - h, z], [b, yy - h, z], [b, yy + h, z], [a, yy + h, z], [1, 1, 1], [u0, u0 + 0.5, v0, v1]); }
    }
    if (!K.empty) { K.build(g); yield; } const c = W.path.world((s0 + s1) / 2, 0, 0); for (const [Q, r] of [[D, 260], [T, 420]]) if (!Q.empty) { const o = new THREE.Group(); Q.build(o, { cast: false }); for (const m of [...o.children]) { m.userData.nearOnly = r; m.userData.nearAt = c; m.castShadow = false; g.add(m); } }
    return g;
  }
  script(s) { const W = this.W; let b = null, bd = 1e9; for (const st of W.layout.stations) { const d = Math.abs(st.s - s); if (d < bd) { bd = d; b = st; } } if (!b) return 'dev'; b.style2 ||= cityLook(b, b.region || (W.region === 'grand' ? dominantRegionAt(W.route, b.s) : W.region)); return b.style2.script || 'dev'; }
}
const AT = {};
// the two trunk lines raised to 160 km/h are fenced for long stretches: Delhi to Howrah and Delhi to Mumbai
const fast = (route) => (route._fast ??= /grand|rajdhani|gangetic|punjab/i.test(`${route.id} ${route.real || ''} ${route.region}`));
// the outermost sidings of one station on either side, for those that run beside the line
function sidingEdge(S) {
  const j0 = Math.floor(S.s0 / BIN) - 1, n = Math.ceil(S.s1 / BIN) + 2 - j0, v = [new Float32Array(n).fill(-1e9), new Float32Array(n).fill(-1e9)];
  for (const r of S.runs) for (let i = 0; i + 1 < r.n; i++) { const d = (r.D[i] + r.D[i + 1]) / 2, l = Math.abs(r.S[i + 1] - r.S[i]); if (Math.abs(d) > FAR || l < 0.5 || Math.abs(r.D[i + 1] - r.D[i]) > l * 0.12) continue; const e = d > 0 ? 1 : 0, q = Math.abs(d), a = Math.floor(Math.min(r.S[i], r.S[i + 1]) / BIN) - j0, b = Math.ceil(Math.max(r.S[i], r.S[i + 1]) / BIN) - j0; for (let k = a; k <= b; k++) if (k >= 0 && k < n && v[e][k] < q) v[e][k] = q; } return { j0, n, v };
}
