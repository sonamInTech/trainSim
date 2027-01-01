// Foliage art: painted leaf-spray and ground-cover textures, the grass/crop/flower card geometry that uses them,
// and the shared foliage shading (wind gusts, the rush of air beside a passing train, light through leaves).
import { THREE, PI, rng, lerp, clamp } from '../lib/util.js';
import { shared } from './props.js';
import { NATURAL_GREEN, SNOWY } from './look.js';
import { atlasImage } from './photo.js';

const TAU = PI * 2;
/* ---------------- texture helpers ---------------- */
// Canvas -> texture with the average leaf colour bled under the transparent texels, so mipmaps never pick up a
// black fringe. Falls back to a plain canvas texture where pixel read-back is unavailable (tests).
function bleedTexture(cv, g, tile = 0, loose = 0) {
  const W = cv.width, H = cv.height; let img = null;
  try { img = g.getImageData(0, 0, W, H); } catch (e) { /* no read-back */ }
  if (!img || !img.data || img.data.length !== W * H * 4) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; }
  const D = img.data, B = 64, bw = Math.ceil(W / B), bh = Math.ceil(H / B), sum = new Float64Array(bw * bh * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, a = D[i + 3]; if (a > 40) { const k = ((y / B | 0) * bw + (x / B | 0)) * 4; sum[k] += D[i]; sum[k + 1] += D[i + 1]; sum[k + 2] += D[i + 2]; sum[k + 3]++; } }
  let R = 0, G = 0, Bl = 0, N = 0; for (let k = 0; k < sum.length; k += 4) { R += sum[k]; G += sum[k + 1]; Bl += sum[k + 2]; N += sum[k + 3]; } N ||= 1;
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 4, a = D[i + 3];
    if (a > 40) { out[o] = D[i]; out[o + 1] = D[i + 1]; out[o + 2] = D[i + 2]; }
    else { const k = ((y / B | 0) * bw + (x / B | 0)) * 4, n = sum[k + 3]; out[o] = n > 20 ? sum[k] / n : R / N; out[o + 1] = n > 20 ? sum[k + 1] / n : G / N; out[o + 2] = n > 20 ? sum[k + 2] / n : Bl / N; }
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  if (tile) { t.mipmaps = leafyMips(out, W, H, tile, loose); t.generateMipmaps = false; }
  return t;
}
// Smaller copies of a leaf photo for use at a distance. Plain averaging melts the leaves into one solid blob, so here
// every tile keeps the share of gaps it has close up (cut-off 0.4), with a grain of leaf-sized light and shade.
function leafyMips(d0, W, H, T, loose) { // loose: crowns, open to the sky all through; otherwise turf, dense at the foot
  const mips = [{ data: d0, width: W, height: H }], cols = Math.round(W / T), rows = Math.round(H / T), share = [], CUT = 102;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { let n = 0; for (let y = j * T; y < (j + 1) * T; y += 2) for (let x = i * T; x < (i + 1) * T; x += 2) if (d0[(y * W + x) * 4 + 3] > CUT) n++; share.push(n * 4 / (T * T)); }
  const r = rng(17); let src = d0, sw = W, sh = H, A = new Float32Array(W * H); for (let i = 0; i < A.length; i++) A[i] = d0[i * 4 + 3];
  let C = null; // plain averages carry on from level to level; the grain is only added to what is shown
  for (let lv = 1; sw > 1 || sh > 1; lv++) {
    const w = Math.max(1, sw >> 1), h = Math.max(1, sh >> 1), c = new Float32Array(w * h * 3), a = new Float32Array(w * h), out = new Uint8Array(w * h * 4), P = C || src, st = C ? 3 : 4, grain = Math.min(1, lv / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let R = 0, G = 0, B = 0, S = 0, al = 0;
      for (let q = 0; q < 4; q++) { const k = Math.min(sh - 1, y * 2 + (q >> 1)) * sw + Math.min(sw - 1, x * 2 + (q & 1)), v = A[k], m = v + 1; R += P[k * st] * m; G += P[k * st + 1] * m; B += P[k * st + 2] * m; S += m; al += v; }
      const o = y * w + x; c[o * 3] = R / S; c[o * 3 + 1] = G / S; c[o * 3 + 2] = B / S; a[o] = al / 4;
    }
    const tw = T >> lv;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (tw < 1) continue;
      const sh1 = share[j * cols + i], solid = sh1 > 0.97, v = new Float32Array(tw * tw), hist = new Uint32Array(400);
      for (let y = 0; y < tw; y++) for (let x = 0; x < tw; x++) { const al = a[(j * tw + y) * w + i * tw + x], q = al < 3 ? 0 : solid ? al : al * (1 - 0.45 * loose * grain) + (r() - 0.5) * (110 + 120 * loose) * grain; v[y * tw + x] = q; hist[Math.max(0, Math.min(399, Math.round(q + 60)))]++; }
      let cut = 399, n = 0; const want = Math.min(1, sh1 * (1 + 0.03 * lv)) * tw * tw; while (cut > 62 && (n += hist[cut]) < want) cut--; // the level above which the right share is leaf
      for (let y = 0; y < tw; y++) for (let x = 0; x < tw; x++) { const o = (j * tw + y) * w + i * tw + x, q = v[y * tw + x], k = solid ? 1 : 1 + (r() - 0.5) * (0.34 + 0.5 * loose) * grain; out[o * 4] = Math.min(255, c[o * 3] * k); out[o * 4 + 1] = Math.min(255, c[o * 3 + 1] * k); out[o * 4 + 2] = Math.min(255, c[o * 3 + 2] * k); out[o * 4 + 3] = solid ? 255 : q <= 0 ? 0 : Math.max(0, Math.min(255, CUT + (q - (cut - 60)) * 1.6)); }
    }
    if (tw < 1) for (let o = 0; o < w * h; o++) { out[o * 4] = c[o * 3]; out[o * 4 + 1] = c[o * 3 + 1]; out[o * 4 + 2] = c[o * 3 + 2]; out[o * 4 + 3] = Math.max(110, a[o]); }
    mips.push({ data: out, width: w, height: h }); src = null; C = c; A = a; sw = w; sh = h;
  }
  return mips;
}

/* ---------------- leaf atlas: 3 x 3 leaf sprays, beside them three barks and the leaf of the fan palm (made by scripts/ground/plants) ---------------- */
const LW = 2048, LH = 1536, at = (x, y, w, h) => [x / LW, 1 - (y + h) / LH, w / LW, h / LH]; // [u, v of the lower left corner, width, height]
export const SPRAY = { dense: at(0, 0, 512, 512), feather: at(512, 0, 512, 512), frond: at(1024, 2, 512, 234), banana: at(1024, 244, 512, 128), long: at(0, 512, 512, 512), compound: at(512, 512, 512, 512), palmate: at(1024, 512, 512, 512), broad: at(0, 1024, 512, 512), fir: at(512, 1024, 512, 512), pine: at(1024, 1024, 512, 512), fan: at(1536, 1152, 384, 384) };
export const BARK = [at(1536, 0, 512, 384), at(1536, 384, 512, 384), at(1536, 768, 512, 384)], SOLID = [2000 / LW, 1 - 1344 / LH]; // rough; pale and mossy; ringed palm. SOLID: a spot without a picture
const lighten = (t) => { t.userData.leafy = true; t.onUpdate = () => { t.mipmaps.length = 0; t.image.data = null; t.onUpdate = null; }; return t; }; // the graphics card has it now: the copy in memory goes
let LEAF = null;
export function leafAtlas() {
  if (LEAF) return LEAF;
  const lite = ['mobile', 'low'].includes((window.__gfx || {}).preset), z = lite ? 0.5 : 1, cv = document.createElement('canvas'); cv.width = LW * z; cv.height = LH * z; const g = cv.getContext('2d'), r = rng(5);
  { const im = atlasImage('leaves'); if (im) { g.drawImage(im, 0, 0, cv.width, cv.height); LEAF = lighten(bleedTexture(cv, g, 128 * z, 1)); LEAF.anisotropy = 2; return LEAF; } } // photographed leaves and bark
  g.scale(z, z);
  const leaf = (x, y, len, wid, a, v, warm = 0) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = `rgb(${v * (0.8 + warm) | 0},${v | 0},${v * (0.6 - warm * 0.5) | 0})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -wid, len * 0.7, -wid * 0.8, len, 0); g.bezierCurveTo(len * 0.7, wid * 0.8, len * 0.25, wid, 0, 0); g.fill();
    // one half of the blade catches more light, and a pale midrib
    g.fillStyle = `rgba(255,255,210,${0.1 + 0.08 * r()})`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -wid, len * 0.7, -wid * 0.8, len, 0); g.fill();
    if (len > 20) { g.strokeStyle = 'rgba(240,245,200,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.92, 0); g.stroke(); }
    g.restore();
  };
  // a leafy spray: curved twigs fanning out from near the centre with alternate leaves, drawn dark (inside) to light
  const spray = (i, j, R, { twigs, len, wid, gap, ang = 0.85, hang = 0, layers = 3 }) => {
    const cx = i * 512 + 256, cy = j * 512 + 256; g.save(); g.beginPath(); g.rect(cx - 254, cy - 254, 508, 508); g.clip();
    for (let L = 0; L < layers; L++) for (let t = 0; t < twigs; t++) {
      let a = ((t + r() * 0.9) / twigs) * TAU + L * 0.7, x = cx + (r() - 0.5) * R * 0.5, y = cy + (r() - 0.5) * R * 0.5;
      const reach = R * (0.45 + 0.5 * r()) * (1 - L * 0.1), bend = (r() - 0.5) * 0.012, n = Math.floor(reach / gap);
      for (let k = 0; k < n; k++) {
        const x1 = x + Math.cos(a) * gap, y1 = y + Math.sin(a) * gap; a += bend * gap * 0.35; if (hang) a += Math.cos(a) * hang;
        g.strokeStyle = 'rgba(98,84,56,.9)'; g.lineWidth = Math.max(1, 3.4 * (1 - k / n)); g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke(); x = x1; y = y1;
        if (Math.hypot(x - cx, y - cy) > 222) break;
        const v = clamp(118 + L * 34 + (k / n) * 38 + (r() - 0.5) * 46, 80, 250), l = len * (0.75 + r() * 0.5) * (1 - 0.3 * (k / n));
        leaf(x, y, l, wid * (0.8 + r() * 0.4), a + ang * (0.7 + r() * 0.6), v, r() * 0.16); leaf(x, y, l, wid * (0.8 + r() * 0.4), a - ang * (0.7 + r() * 0.6), v * 0.94, r() * 0.16);
        if (k === n - 1) leaf(x, y, l, wid, a, v, 0.1);
      }
    }
    g.restore();
  };
  spray(0, 0, 236, { twigs: 14, len: 24, wid: 7.5, gap: 11 }); spray(1, 0, 232, { twigs: 12, len: 17, wid: 5, gap: 9, ang: 1.15 }); spray(0, 1, 226, { twigs: 13, len: 50, wid: 5.5, gap: 15, ang: 0.55, hang: 0.03 });
  spray(1, 1, 236, { twigs: 14, len: 18, wid: 7, gap: 9 }); spray(2, 1, 230, { twigs: 11, len: 52, wid: 15, gap: 24 }); spray(0, 2, 236, { twigs: 13, len: 34, wid: 11, gap: 15 });
  spray(1, 2, 226, { twigs: 15, len: 14, wid: 2.4, gap: 5, ang: 1 }); spray(2, 2, 226, { twigs: 13, len: 30, wid: 2, gap: 8, ang: 0.5 });
  // the leaf of a palm (rib along x, leaflets angled back), of a banana, and a fan
  g.strokeStyle = 'rgb(176,172,118)'; g.lineWidth = 5; g.beginPath(); g.moveTo(1030, 119); g.lineTo(1524, 119); g.stroke();
  for (let x = 6; x < 494; x += 6) for (const sd of [-1, 1]) { const L = 104 * Math.sin(Math.min(1, x / 480) * PI * 0.92) + 12; leaf(1030 + x, 119, L * (0.86 + r() * 0.2), 4.5, sd * (0.9 + 0.25 * (x / 500) + (r() - 0.5) * 0.12), 130 + r() * 105, r() * 0.15); }
  g.fillStyle = 'rgb(126,152,70)'; g.beginPath(); g.ellipse(1280, 308, 250, 56, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(214,220,140,.9)'; g.lineWidth = 5; g.beginPath(); g.moveTo(1030, 308); g.lineTo(1530, 308); g.stroke();
  for (let i = 0; i < 44; i++) leaf(1728, 1344, 178, 13, -PI / 2 + (i / 43 - 0.5) * TAU * 0.94, 110 + r() * 60, 0.05);
  g.fillStyle = '#b4a890'; g.fillRect(1952, 1152, 96, 384); // a plain spot
  // barks (light and neutral, so that vertex colours tint them): fissures, plates, lichen, rings
  for (let b = 0; b < 3; b++) { const x0 = 1536, y0 = b * 384; g.save(); g.beginPath(); g.rect(x0, y0, 512, 384); g.clip(); g.fillStyle = ['#b5ada0', '#cfc9bd', '#c4b9a6'][b]; g.fillRect(x0, y0, 512, 384);
    for (let i = 0; i < [420, 150, 60][b]; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,32,24' : '235,228,215'},${0.1 + r() * 0.25})`; g.fillRect(x0 + r() * 512, y0 + r() * 384 - 40, 1 + r() * 3, 16 + r() * 80); }
    if (b === 1) for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${130 + r() * 40},${150 + r() * 30},100,.25)`; g.beginPath(); g.ellipse(x0 + r() * 512, y0 + r() * 384, 4 + r() * 16, 3 + r() * 10, 0, 0, TAU); g.fill(); } if (b === 2) for (let y = 0; y < 384; y += 34) { g.fillStyle = 'rgba(40,32,24,.4)'; g.fillRect(x0, y0 + y + r() * 6, 512, 4); } g.restore(); }
  LEAF = bleedTexture(cv, g); LEAF.anisotropy = 4; return LEAF;
}

/* ---------------- ground-cover atlas: 4 x 4 tiles, plants rooted on each tile's lower edge ---------------- */
const COLS = 4, ROWS = 4;
export const COVER = { lush: 0, meadow: 1, dry: 2, weeds: 3, wheat: 4, wheatGold: 5, mustard: 6, cane: 7, flowersY: 8, flowersW: 9, flowersP: 10, kans: 11, fern: 12, bigleaf: 13, bushA: 14, bushB: 15 };
let COVER_TEX = null;
export function coverAtlas() {
  if (COVER_TEX) return COVER_TEX;
  const lite = ['mobile', 'low'].includes((window.__gfx || {}).preset), S = lite ? 256 : 512, cv = document.createElement('canvas'); cv.width = S * COLS; cv.height = S * ROWS;
  const g = cv.getContext('2d'), k = S / 512;
  { const im = atlasImage('cover'); if (im) { g.drawImage(im, 0, 0, cv.width, cv.height); COVER_TEX = lighten(bleedTexture(cv, g, cv.width / 4)); COVER_TEX.anisotropy = 1; return COVER_TEX; } } // photographed plants
  g.scale(k, k); const T = 512;
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), rgb = (c, m = 1) => `rgb(${clamp(c[0] * m, 0, 255) | 0},${clamp(c[1] * m, 0, 255) | 0},${clamp(c[2] * m, 0, 255) | 0})`;
  const tile = (id, seed, draw) => { const x = (id % COLS) * T, y = Math.floor(id / COLS) * T, r = rng(seed); g.save(); g.beginPath(); g.rect(x + 3, y + 3, T - 6, T - 3); g.clip(); g.translate(x, y + T); draw(r); g.restore(); };
  // one curved tapered blade from (x,0) up; returns its tip
  const blade = (x, h, w, lean, c0, c1) => {
    const tx = x + lean, ty = -h, mx = x + lean * 0.25, my = -h * 0.6, gr = g.createLinearGradient(0, 0, 0, -h); gr.addColorStop(0, rgb(c0)); gr.addColorStop(0.55, rgb(mix(c0, c1, 0.7))); gr.addColorStop(1, rgb(c1));
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - w / 2, 2); g.quadraticCurveTo(mx - w * 0.45, my, tx, ty); g.quadraticCurveTo(mx + w * 0.45, my, x + w / 2, 2); g.fill(); return [tx, ty];
  };
  const X = (r, m = 50) => { const u = r(); return m + (T - 2 * m) * (u < 0.5 ? 0.5 - 0.5 * Math.pow(1 - 2 * u, 0.8) : 0.5 + 0.5 * Math.pow(2 * u - 1, 0.8)); };
  const grass = (r, n, h0, h1, w, lean, cs) => { for (let i = 0; i < n; i++) { const f = i / n, x = X(r), edge = 1 - 0.55 * Math.pow(Math.abs(x / T - 0.5) * 2, 2), c = cs[1 + Math.floor(r() * (cs.length - 1))]; blade(x, (h0 + r() * (h1 - h0)) * edge, w * (0.7 + r() * 0.6), (r() - 0.5) * lean, mix(cs[0], c, 0.25 + f * 0.25), c.map((v) => v * (0.72 + 0.34 * f + (r() - 0.5) * 0.14))); } };
  const G0 = [58, 78, 30], G = [[108, 142, 58], [134, 164, 74], [92, 128, 50], [152, 170, 88]], D0 = [120, 102, 62], D = [[196, 172, 112], [214, 194, 136], [176, 152, 96], [160, 152, 92]];
  const dot = (x, y, s, c) => { g.fillStyle = rgb(c); g.beginPath(); g.ellipse(x, y, s, s * 0.8, 0, 0, TAU); g.fill(); };
  tile(COVER.lush, 1, (r) => grass(r, 150, 170, 470, 13, 190, [G0, ...G]));
  tile(COVER.meadow, 2, (r) => { grass(r, 120, 120, 380, 11, 210, [[74, 84, 38], [130, 146, 72], [156, 162, 88], [178, 170, 104]]); for (let i = 0; i < 26; i++) { const [x, y] = blade(X(r, 90), 330 + r() * 140, 4, (r() - 0.5) * 120, [120, 124, 64], [186, 172, 112]); for (let j = 0; j < 7; j++) dot(x + (r() - 0.5) * 9, y + j * 8, 4.5, [176 + r() * 24, 162 + r() * 16, 108]); } });
  tile(COVER.dry, 3, (r) => grass(r, 110, 130, 440, 9, 260, [D0, ...D]));
  for (const id of [COVER.weeds, COVER.fern, COVER.bigleaf, COVER.bushA, COVER.bushB]) tile(id, 4 + id, (r) => { grass(r, 40, 100, 260, 10, 150, [G0, ...G]); for (let i = 0; i < 20; i++) { const x0 = X(r, 90), h = 150 + r() * 260, lean = (r() - 0.5) * 130; blade(x0, h, 6, lean, [80, 84, 44], [120, 132, 64]); for (let j = 2; j < 11; j++) for (const sd of [-1, 1]) { const t = j / 11, x = x0 + lean * t * t, y = -h * t, L = (46 + r() * 24) * (1.15 - t * 0.6), a = sd > 0 ? -0.35 - r() * 0.4 : PI + 0.35 + r() * 0.4, c = mix(G[0], G[3], r()); g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = rgb(c, 0.75 + 0.35 * t); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.4, -L * 0.36, L, 0); g.quadraticCurveTo(L * 0.4, L * 0.36, 0, 0); g.fill(); g.strokeStyle = 'rgba(220,230,170,.35)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.9, 0); g.stroke(); g.restore(); } } });
  const cereal = (r, c0, cs, ear) => { grass(r, 74, 240, 420, 13, 150, [c0, ...cs]); for (let i = 0; i < 40; i++) { const [x, y] = blade(X(r, 36), 400 + r() * 70, 6, (r() - 0.5) * 60, c0, cs[0]); const a = (r() - 0.5) * 0.5; for (let j = 0; j < 9; j++) { const px = x + Math.sin(a) * j * 6, py = y + j * 7 - 26; dot(px - 3.5, py, 4.6, ear.map((v) => v * (0.85 + r() * 0.25))); dot(px + 3.5, py + 3, 4.6, ear.map((v) => v * (0.8 + r() * 0.25))); } g.strokeStyle = rgb(ear, 1.08); g.lineWidth = 1.3; for (let j = 0; j < 7; j++) { g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + (r() - 0.5) * 34, y - 40 - r() * 26); g.stroke(); } } };
  tile(COVER.wheat, 5, (r) => cereal(r, [62, 86, 34], [[112, 148, 66], [130, 164, 78]], [158, 172, 98]));
  tile(COVER.wheatGold, 6, (r) => cereal(r, [140, 112, 58], [[202, 170, 92], [216, 186, 110]], [226, 194, 116]));
  tile(COVER.mustard, 7, (r) => { for (let i = 0; i < 44; i++) { const x0 = X(r, 44), h = 330 + r() * 130, lean = (r() - 0.5) * 80; blade(x0, h, 7, lean, [62, 88, 36], [124, 150, 70]); for (let j = 1; j < 6; j++) { const t = j / 8, L = 60 * (1.1 - t), a = (r() < 0.5 ? -0.5 : PI + 0.5) + (r() - 0.5) * 0.5; g.save(); g.translate(x0 + lean * t * t, -h * t); g.rotate(a); g.fillStyle = rgb([104 + r() * 30, 138 + r() * 24, 62]); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, -13, L, 4); g.quadraticCurveTo(L * 0.5, 13, 0, 0); g.fill(); g.restore(); } for (let j = 0; j < 15; j++) dot(x0 + lean + (r() - 0.5) * 48, -h + (r() - 0.35) * 62, 6 + r() * 4, [238 + r() * 16, 202 + r() * 26, 34 + r() * 30]); } });
  tile(COVER.cane, 8, (r) => { for (let i = 0; i < 15; i++) { const x = X(r, 70), h = 250 + r() * 90; g.fillStyle = rgb([146 + r() * 24, 140 + r() * 20, 84]); g.fillRect(x - 5, -h, 10, h); g.fillStyle = 'rgba(70,64,36,.5)'; for (let y = 24; y < h; y += 30) g.fillRect(x - 5, -y, 10, 3); }
    for (let i = 0; i < 120; i++) { const x = X(r, 90), y0 = 60 + r() * 250, L = 130 + r() * 190, dir = r() < 0.5 ? -1 : 1, sp = dir * (30 + r() * 90), c = mix(G[0], G[1], r()), m = 0.68 + 0.4 * (i / 120); g.fillStyle = rgb(c, m); g.beginPath(); g.moveTo(x - 4, -y0); g.quadraticCurveTo(x + sp * 0.25, -y0 - L * 1.02, x + sp, -Math.min(498, y0 + L * 0.72)); g.quadraticCurveTo(x + sp * 0.35 + dir * 11, -y0 - L * 0.86, x + 5, -y0); g.fill(); } });
  const flowers = (r, cs, n, size) => { grass(r, 70, 110, 300, 9, 170, [G0, ...G]); for (let i = 0; i < n; i++) { const [x, y] = blade(X(r, 70), 210 + r() * 230, 4.5, (r() - 0.5) * 110, [80, 98, 44], [126, 146, 72]), c = cs[Math.floor(r() * cs.length)], s = size * (0.75 + r() * 0.5), a0 = r() * 3; for (let j = 0; j < 7; j++) { const a = a0 + (j / 7) * TAU; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = rgb(c, 0.88 + r() * 0.16); g.beginPath(); g.ellipse(s * 0.72, 0, s * 0.62, s * 0.34, 0, 0, TAU); g.fill(); g.restore(); } dot(x, y, s * 0.36, [226, 172, 54]); } };
  tile(COVER.flowersY, 9, (r) => flowers(r, [[246, 206, 48], [250, 222, 92]], 24, 15));
  tile(COVER.flowersW, 10, (r) => flowers(r, [[248, 246, 236], [238, 234, 246]], 24, 14));
  tile(COVER.flowersP, 11, (r) => flowers(r, [[214, 112, 176], [240, 128, 84], [186, 112, 206]], 26, 15));
  // kans / sarkanda: the tall silver-plumed grass that lines Indian railway banks
  tile(COVER.kans, 12, (r) => { grass(r, 90, 150, 340, 10, 260, [[92, 94, 52], [150, 154, 90], [172, 166, 104], [128, 142, 76]]); for (let i = 0; i < 17; i++) { const x0 = X(r, 110), h = 270 + r() * 200, lean = (r() - 0.5) * 170, [x, y] = blade(x0, h, 5, lean, [140, 128, 80], [206, 194, 154]); const a = Math.atan2(lean, h) * 1.3; for (let j = 0; j < 62; j++) { const t = r() * 128, wd = 11 * Math.sin(clamp((t + 14) / 132, 0, 1) * PI); const px = x - Math.sin(a) * t + (r() - 0.5) * 2 * wd, py = y + Math.cos(a) * t; g.fillStyle = `rgba(${188 + r() * 34 | 0},${176 + r() * 32 | 0},${150 + r() * 28 | 0},.8)`; g.beginPath(); g.ellipse(px, py, 5.5, 2.4, PI / 2 + (r() - 0.5) * 1.2, 0, TAU); g.fill(); } } });
  COVER_TEX = bleedTexture(cv, g); COVER_TEX.anisotropy = 4; return COVER_TEX;
}
// Ground cover: every kind of grass, flower and crop is the same small fan of upright cards. The instance says which
// tile it shows, how far away it is still drawn, how much it sways and how dark its foot is, so one stretch of line is
// one or two draws. Card size sits in the instance matrix (x/z = width, y = height).
// kind: [tile, width, height, geometry, foot shade, sway (crops negative: no soil tint), tint]
const K = (id, w, h, o = {}) => ({ tile: id, w, h, geo: o.geo || 'low', base: o.base ?? 0.5, amp: o.amp ?? 0.2, tint: o.tint || [1, 1, 1] });
export const COVER_KIND = {
  lush: K(COVER.lush, 1.05, 0.62), meadow: K(COVER.meadow, 1.0, 0.56), dry: K(COVER.dry, 0.95, 0.52), tall: K(COVER.meadow, 1.2, 1.05),
  carpet: K(COVER.lush, 0.95, 0.34, { base: 0.72, amp: 0.16 }), carpetDry: K(COVER.dry, 0.95, 0.3, { base: 0.74, amp: 0.16 }), weeds: K(COVER.weeds, 1.0, 0.72),
  fern: K(COVER.fern, 1.45, 0.98, { base: 0.6, amp: 0.13 }), bigleaf: K(COVER.bigleaf, 1.35, 1.1, { base: 0.55, amp: 0.1 }), scrub: K(COVER.bushA, 2.3, 1.7, { geo: 'bush', base: 0.5, amp: 0.05 }), bramble: K(COVER.bushB, 2.2, 1.75, { geo: 'bush', base: 0.5, amp: 0.05 }), herb: K(COVER.bushB, 1.15, 0.72, { base: 0.6, amp: 0.1 }),
  kans: K(COVER.kans, 1.9, 2.3),
  flowersY: K(COVER.flowersY, 0.85, 0.5), flowersW: K(COVER.flowersW, 0.85, 0.48), flowersP: K(COVER.flowersP, 0.95, 0.6), flowersR: K(COVER.flowersP, 0.95, 0.62, { tint: [1.12, 0.86, 0.72] }),
  wheat: K(COVER.wheat, 1.5, 0.86, { geo: 'crop', amp: -0.12 }), wheatGold: K(COVER.wheatGold, 1.5, 0.92, { geo: 'crop', amp: -0.12 }), young: K(COVER.lush, 1.15, 0.42, { geo: 'crop', base: 0.75, amp: -0.12, tint: [0.56, 0.82, 0.36] }),
  mustard: K(COVER.mustard, 1.5, 1.12, { geo: 'crop', amp: -0.12 }), cane: K(COVER.cane, 2.1, 3.0, { geo: 'tall', amp: -0.12 }),
};
// a tussock: three cards around the middle, each leaning outwards, so that from above it is a tuft and not a star
function tussock(seed, off, lean) {
  const pos = [], uv = [], nor = [], idx = [], r = rng(seed);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + (r() - 0.5) * 0.5, nx = Math.cos(a), nz = Math.sin(a), o = off * (0.8 + r() * 0.5), l = lean * (0.7 + r() * 0.7), flip = r() < 0.5, b = pos.length / 3;
    for (let t = 0; t <= 1; t++) for (const e of [-0.5, 0.5]) { pos.push(nx * (o + l * t) - nz * e, t, nz * (o + l * t) + nx * e); uv.push(flip ? 0.5 - e : e + 0.5, t); nor.push(0, 1, 0); }
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
function fan(seed, spread, lean, split) {
  const pos = [], uv = [], nor = [], idx = [], r = rng(seed);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI + r() * 0.35, c = Math.cos(a), s = Math.sin(a), ox = (r() - 0.5) * spread, oz = (r() - 0.5) * spread, ln = (r() - 0.5) * 2 * lean, flip = r() < 0.5, b = pos.length / 3;
    for (let q = 0; q <= split; q++) for (const e of [-0.5, 0.5]) {
      const t = q / split; pos.push(ox + c * e - s * ln * t * t, t, oz + s * e + c * ln * t * t); uv.push(flip ? 0.5 - e : e + 0.5, t); nor.push(0, 1, 0);
      if (q < split && e < 0) { const o = b + q * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
let FANS = null;
export function coverFan(kind) { FANS ||= { low: tussock(38, 0.12, 0.2), crop: fan(41, 0.5, 0.08, 1), bush: fan(47, 0.3, 0.22, 1), tall: fan(43, 0.6, 0.15, 2) }; return FANS[kind].clone(); }

/* ---------------- shared foliage shading ---------------- */
// air pushed aside by the player's train: a = head, b = tail (world), k = strength from the train's speed
export const WAKE = { a: { value: new THREE.Vector3(1e6, 0, 0) }, b: { value: new THREE.Vector3(1e6, 0, 1) }, k: { value: 0 } };
export const WINDK = { value: 1 }; // weather wind strength
export const NOISE_U = { value: null };
// distances shared by all vegetation: near/far edge of the band where real trees cross-fade with their light far
// versions, how far the furthest woods are drawn, and the ground-cover range factor (adaptive quality eases it)
// trees deep in a forest stand behind others: they change to their light stand-ins at this share of the usual distance
export const WOOD_LOD = 0.65, DEEP_LOD = 0.42; // DEEP: trees far inside a wood, which nobody sees from the train; real only round a camera that stands among them
export const TREE_LOD = { value: new THREE.Vector3(150, 180, 1e6) };
export const COVER_K = { value: 1 };
// Leaves and blades look at the shadow map once, not 16 times: a dot of it is 4 to 7 cm, no larger than they are, so nothing of the soft edge is lost
export const QUICK_SHADE = '#undef SHADOWMAP_TYPE_PCF_SOFT\n';
// screen-door dissolve: things fade in where they stand at full size, with no sorting and no popping
export const DITHER = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';
// gusts roll across the land as slow travelling waves; each plant flutters on top of them
const GUST = `float gustW = 0.5 + 0.5 * sin(dot(ip.xz, vec2(0.043, 0.027)) - uTime * 1.15) * sin(dot(ip.xz, vec2(-0.017, 0.038)) - uTime * 0.43);
  float gust = 0.35 + 1.1 * gustW * gustW;
  vec3 push = vec3(0.92, 0.0, 0.38) * (0.55 * gust + 0.45 * sin(uTime * 1.7 + ip.x * 0.31 + ip.z * 0.23)) * gust;
  push += vec3(sin(uTime * 3.4 + position.x * 2.1 + ip.z), 0.0, cos(uTime * 3.0 + position.z * 2.3 + ip.x)) * 0.24 * gust;`;
const wake = (k) => `vec2 ab = uWakeB.xz - uWakeA.xz; float L2 = max(1.0, dot(ab, ab)), h = clamp(dot(ip.xz - uWakeA.xz, ab) / L2, 0.0, 1.0); vec2 q = ip.xz - uWakeA.xz - ab * h; float wk = uWakeK * smoothstep(17.0, 3.5, length(q)); vec2 dir = -ab / sqrt(L2);
    push += wk * (vec3(dir.x, 0.0, dir.y) * (1.6 + 0.7 * sin(uTime * 13.0 + h * 90.0)) + vec3(q.x, 0.0, q.y) * 0.05 + vec3(sin(uTime * 17.0 + ip.x * 3.0), 0.0, cos(uTime * 15.0 + ip.z * 3.0)) * 0.6) * ${k};`;
// waxy leaves glint, but a whole crown seen against the sun must stay green, not turn pale
export const LEAF_SHINE = '\n  reflectedLight.directSpecular *= 0.3; reflectedLight.indirectSpecular *= 0.5;';
export const sunThrough = (trans) => `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  { // sun shining through the blades: brightest when looking towards the light
    vec3 Ld = directionalLights[0].direction; float thru = pow(clamp(dot(-Ld, normalize(vViewPosition)) , 0.0, 1.0), 3.0), wrap = clamp(0.5 - 0.5 * dot(normal, Ld), 0.0, 1.0);
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.08, 1.04, 0.74) * directionalLights[0].color * RECIPROCAL_PI * (${trans.toFixed(2)} * (0.35 * wrap + 0.9 * thru)); }
  #endif`;
export const selfGlow = (g) => `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${g.toFixed(3)} * (1.0 - uNightL);`;
const WIND_PARS = 'uniform float uTime, uWakeK, uWindK; uniform vec3 uWakeA, uWakeB;\n';
// Two-sided cards keep one normal on both faces. (three.js flips it for back faces, which lit half of all leaves
// and blades as if they faced the ground.)
export function foliageFragment(src) { return src.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = [^;]+;/, 'float faceDirection = 1.0;')); }
// mip levels average thin leaves away; scale alpha back up with the level so crowns and turf keep their density
export const alphaKeep = (w, h, k) => `#include <map_fragment>
  { vec2 tx = vMapUv * vec2(${w.toFixed(1)}, ${h.toFixed(1)}); vec2 dx = dFdx(tx), dy = dFdy(tx); float lv = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); diffuseColor.a *= 1.0 + lv * ${k.toFixed(2)}; }`;
// a card of leaves seen from its edge would be a dark spike: it thins out before that. Not the bark, nor the long leaves of palm and banana
const EDGE_ON = `
  if (vMapUv.x < 0.5 || vMapUv.x < 0.75 && vMapUv.y < 0.6667) { vec3 fc = cross(dFdx(vViewPosition), dFdy(vViewPosition)); diffuseColor.a *= smoothstep(0.1, 0.42, abs(dot(fc, normalize(vViewPosition))) / (length(fc) + 1e-12)); }`;
// opts: amp sway per metre above hMin; trans light passing through; lod: cross-fade with the far version of the tree
export function foliageMaterial(key, params, { amp, hMin, trans = 0.35, glow = 0.05, lod = false, keep = 0.22, edge = true, night }) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, metalness: 0, ...params }), img = params.map.image, tw = img.width, th = img.height;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: shared.time, uWakeA: WAKE.a, uWakeB: WAKE.b, uWakeK: WAKE.k, uWindK: WINDK, uNightL: night }); if (lod) sh.uniforms.uTreeLod = TREE_LOD;
    sh.vertexShader = WIND_PARS + (lod ? 'uniform vec3 uTreeLod; varying float vLod;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz; mat3 im3 = mat3(instanceMatrix); float is2 = max(1e-4, dot(im3[0], im3[0]));
  #else
    vec3 ip = vec3(0.0); mat3 im3 = mat3(1.0); float is2 = 1.0;
  #endif
  float sw = max(0.0, position.y - ${hMin.toFixed(2)}) * ${amp.toFixed(4)} * uWindK;
  ${GUST}
  // slipstream beside the train
  if (uWakeK > 0.01) { ${wake('0.8')} sw = max(sw, wk * max(0.0, position.y - ${hMin.toFixed(2)}) * ${(amp * 0.8).toFixed(4)}); }
  vec3 pl = (push * im3) / is2; transformed.xz += pl.xz * sw * sqrt(is2); transformed.y -= min(position.y * 0.5, dot(pl.xz, pl.xz) * sw * sw * 0.5 / max(0.2, position.y));
  ${lod ? `float inWood = 1.0;
  #ifdef USE_INSTANCING_COLOR
    if (instanceColor.r > 7.0) { inWood = ${DEEP_LOD.toFixed(2)}; vColor.r -= 8.0 * color.r; } else if (instanceColor.r > 3.0) { inWood = ${WOOD_LOD.toFixed(2)}; vColor.r -= 4.0 * color.r; } // forest trees carry a mark in their tint
  #endif
  { float td = distance(ip.xz, cameraPosition.xz); vLod = 1.0 - smoothstep(uTreeLod.x * inWood, uTreeLod.y * inWood, td); if (td < 40.0) vLod *= mix(0.12, 1.0, smoothstep(2.5, 6.5, distance(ip + im3 * position, cameraPosition))); } // leaves right before the camera let the view through
  if (vLod <= 0.0) transformed *= 0.0;` : ''}`);
    let fs = foliageFragment(sh.fragmentShader).replace('#include <map_fragment>', (lod ? 'if (vLod < 0.999 && ign(gl_FragCoord.xy) >= vLod) discard;\n' : '') + alphaKeep(tw, th, params.map.userData.leafy ? 0 : keep) + (edge ? EDGE_ON : '')).replace('#include <color_fragment>', '#include <color_fragment>\n' + SNOWY + NATURAL_GREEN).replace('#include <lights_fragment_end>', sunThrough(trans * 0.8) + LEAF_SHINE).replace('#include <emissivemap_fragment>', selfGlow(glow));
    sh.fragmentShader = QUICK_SHADE + 'uniform float uNightL;\n' + (lod ? 'varying float vLod;\n' + DITHER : '') + fs;
  };
  m.customProgramCacheKey = () => 'fol8-' + [key, amp, hMin, trans, glow, lod, keep, edge].join();
  return m;
}
// aCov per instance: tile, distance (m) at which it has dissolved completely, sway, foot shade
export function coverMaterial(night) {
  const map = coverAtlas(), m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: shared.time, uWakeA: WAKE.a, uWakeB: WAKE.b, uWakeK: WAKE.k, uWindK: WINDK, uNightL: night, uNoiseV: NOISE_U, uCoverK: COVER_K });
    sh.vertexShader = WIND_PARS + 'attribute vec4 aCov; uniform sampler2D uNoiseV; uniform float uCoverK; varying vec3 vPatch; varying float vLod;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vMapUv = vec2((mod(aCov.x, ${COLS}.0) + 0.016 + 0.968 * uv.x) / ${COLS}.0, 1.0 - (floor(aCov.x / ${COLS}.0) + 1.0 - uv.y * 0.988) / ${ROWS}.0);`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
  vec3 ip = instanceMatrix[3].xyz; mat3 im3 = mat3(instanceMatrix); float is2 = max(1e-4, dot(im3[0], im3[0])), sy = length(im3[1]), Y = position.y * sy;
  float dist = distance(ip.xz, cameraPosition.xz) * uCoverK;
  vLod = 1.0 - smoothstep(aCov.y * 0.8, aCov.y, dist);
  vLod *= mix(1.0, smoothstep(2.8, 6.2, distance(ip + vec3(0.0, sy * 0.5, 0.0), cameraPosition)), smoothstep(0.4, 0.75, sy)); // no tall plant stands right in front of the camera and hides the train
  if (vLod <= 0.0) { transformed *= 0.0; vPatch = vec3(1.0); } else {
    ${GUST}
    float sw = max(0.0, Y - 0.05) * abs(aCov.z) * uWindK;
    if (uWakeK > 0.01) { ${wake('1.6')} sw = max(sw, wk * Y * abs(aCov.z) * 0.8); }
    vec2 W = push.xz * sw; transformed.xz *= 1.0 + 0.4 * smoothstep(70.0, 330.0, dist); // the thinner stand far away keeps its cover
    transformed.xz += ((vec3(W.x, 0.0, W.y) * im3) / is2).xz; transformed.y -= min(Y * 0.5, dot(W, W) * 0.5 / max(0.2, Y)) / sy;
    vPatch = vec3(1.0);
    if (aCov.z > 0.0) { vec4 pn = textureLod(uNoiseV, ip.xz * 0.0057, 0.0), pm = textureLod(uNoiseV, ip.xz * 0.041, 2.0); float thinP = smoothstep(0.42, 0.7, pm.r * 0.55 + pn.g * 0.45);
      vPatch = mix(vec3(0.93, 1.0, 0.86), vec3(1.16, 1.0, 0.78), thinP) * (0.82 + 0.36 * pm.g); }
    vPatch *= mix(aCov.w, 1.05, min(1.0, position.y * 1.3));
  }`);
    sh.fragmentShader = QUICK_SHADE + 'uniform float uNightL; varying vec3 vPatch; varying float vLod;\n' + DITHER + foliageFragment(sh.fragmentShader).replace('#include <map_fragment>', 'if (vLod < 0.999 && ign(gl_FragCoord.xy) >= vLod) discard;\n' + alphaKeep(map.image.width, map.image.height, map.userData.leafy ? 0 : 0.22) + '\n  diffuseColor.rgb *= vPatch;').replace('#include <color_fragment>', '#include <color_fragment>\n' + NATURAL_GREEN)
      .replace('#include <lights_fragment_end>', sunThrough(0.26)).replace('#include <emissivemap_fragment>', selfGlow(0.03));
  };
  m.customProgramCacheKey = () => 'cover6'; return m;
}
