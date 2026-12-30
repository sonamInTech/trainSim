// Every wall and roof of every town, village house and landmark shares ONE material: a texture array with one layer
// per kind of surface (Kolkata shutters, Bihar raw brick, Mumbai chawl galleries, Mangalore tiles ...).
//  - Wall layers hold 4 x 4 cells. Across: four kinds of bay (window, balcony, wide window, stair or blank). Up: four
//    states of it (shut, open, AC unit, washing). The shader picks a cell per bay and per storey from the building's
//    own number, so no two houses carry the same pattern, yet a column of balconies stays a column.
//  - Grey parts of a layer take the building's paint colour, coloured parts (brick, wood, shutters) keep their own.
//  - The alpha channel marks window glass and lit signs: dark and shiny by day, lamps behind some of them at night.
import { THREE, rng, PI, FONT } from '../lib/util.js';
import { NIGHT } from './life.js';
import { weather } from './photo.js';
import { FXU } from './surface.js';

const pick = (r, a) => a[Math.floor(r() * a.length)];
const rgb = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

/* ---------------- drawing helpers: one cell is a unit square, y down, 3 m wide and one storey high ---------------- */
const mk = (g, m, r) => {
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const lit = (x, y, w, h, c = '#fff') => { m.fillStyle = c; m.fillRect(x, y, w, h); };
  const T = {
    g, m, r, rect, lit,
    wall(v = 226) { rect(0, 0, 1, 1, rgb(v)); for (let k = 0; k < 14; k++) rect(r(), r(), 0.02 + r() * 0.16, 0.01 + r() * 0.05, r() < 0.5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.05)'); },
    streak(n = 3, a = 0.1, x0 = 0, x1 = 1) { for (let k = 0; k < n; k++) { const x = x0 + r() * (x1 - x0), w = 0.01 + r() * 0.05, h = 0.2 + r() * 0.7, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(30,28,24,${a})`); gr.addColorStop(1, 'rgba(30,28,24,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, h); } },
    band(y = 0.94, h = 0.06, v = 200) { rect(0, y, 1, h, rgb(v)); rect(0, y + h - 0.012, 1, 0.012, 'rgba(0,0,0,.35)'); rect(0, y, 1, 0.008, 'rgba(255,255,255,.35)'); },
    glass(x, y, w, h) { const gr = g.createLinearGradient(x, y, x + w * 0.7, y + h); gr.addColorStop(0, '#56646f'); gr.addColorStop(0.45, '#20282e'); gr.addColorStop(1, '#2f3a42'); g.fillStyle = gr; g.fillRect(x, y, w, h); if (r() < 0.45) { const c = pick(r, ['#8b7c66', '#7d6a72', '#66776f', '#94897a']); const cw = w * (0.2 + r() * 0.25); g.globalAlpha = 0.55; rect(x, y, cw, h, c); if (r() < 0.6) rect(x + w - cw, y, cw, h, c); g.globalAlpha = 1; } lit(x, y, w, h); },
    // framed window; o: panes, grill, frame colour, transom, sill
    win(x, y, w, h, o = {}) {
      const f = o.f || '#e9e6de', t = o.t || 0.016;
      rect(x - 0.03, y - 0.03, w + 0.06, h + 0.06, 'rgba(0,0,0,.18)'); rect(x - t, y - t, w + 2 * t, h + 2 * t, f); T.glass(x, y, w, h);
      const n = o.n || 2; for (let k = 1; k < n; k++) { rect(x + (w * k) / n - t / 2, y, t, h, f); m.fillStyle = '#000'; m.fillRect(x + (w * k) / n - t / 2, y, t, h); }
      if (o.tr) { rect(x, y + h * 0.27, w, t, f); m.fillStyle = '#000'; m.fillRect(x, y + h * 0.27, w, t); }
      if (o.grill) { g.fillStyle = o.grill === 1 ? 'rgba(40,36,32,.75)' : o.grill; for (let k = 1; k < 8; k++) g.fillRect(x + (w * k) / 8, y, 0.007, h); for (let k = 1; k < 4; k++) g.fillRect(x, y + (h * k) / 4, w, 0.008); }
      if (o.sill !== 0) { rect(x - 0.04, y + h + t, w + 0.08, 0.025, rgb(214)); rect(x - 0.04, y + h + t + 0.025, w + 0.08, 0.02, 'rgba(0,0,0,.25)'); }
    },
    hood(x, y, w, c = rgb(205)) { rect(x, y + 0.035, w, 0.07, 'rgba(0,0,0,.33)'); rect(x, y, w, 0.04, c); }, // concrete sunshade with its shadow
    door(x, w, c = '#6b4a2e', y = 0.3, h = 0.64) { rect(x - 0.02, y - 0.02, w + 0.04, h + 0.02, 'rgba(0,0,0,.3)'); rect(x, y, w, h, c); rect(x + w * 0.48, y, w * 0.04, h, 'rgba(0,0,0,.35)'); for (const k of [0.12, 0.52]) { rect(x + w * 0.1, y + h * k, w * 0.3, h * 0.32, 'rgba(0,0,0,.13)'); rect(x + w * 0.6, y + h * k, w * 0.3, h * 0.32, 'rgba(0,0,0,.13)'); } },
    // a balcony: shaded recess with a door, and its railing. kind: bars | solid | glass | jali | grill
    balc(x, w, kind = 'bars', o = {}) {
      const top = o.top ?? 0.1; rect(x, top, w, 0.86 - top + 0.08, rgb(o.v ?? 118)); const gr = g.createLinearGradient(0, top, 0, 0.6); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = gr; g.fillRect(x, top, w, 0.6);
      T.glass(x + w * 0.12, top + 0.14, w * 0.42, 0.72 - top); rect(x + w * 0.32, top + 0.14, 0.012, 0.72 - top, '#ddd'); if (o.wash) T.wash(x + 0.03, top + 0.2, w - 0.06);
      const ry = 0.6, rh = 0.33;
      if (kind === 'solid') { rect(x, ry, w, rh, rgb(o.rv ?? 222)); rect(x, ry, w, 0.02, rgb(245)); rect(x, ry + rh * 0.35, w, 0.012, 'rgba(0,0,0,.12)'); }
      else if (kind === 'glass') { rect(x, ry, w, rh, 'rgba(120,150,160,.55)'); rect(x, ry, w, 0.018, '#dfe3e4'); for (let k = 0; k <= 2; k++) rect(x + (w - 0.012) * k / 2, ry, 0.012, rh, '#d0d4d6'); }
      else if (kind === 'jali') { rect(x, ry, w, rh, rgb(224)); g.fillStyle = 'rgba(30,26,22,.55)'; for (let a = 0; a < 7; a++) for (let b = 0; b < 3; b++) g.fillRect(x + 0.02 + a * (w - 0.04) / 7, ry + 0.05 + b * 0.09, (w - 0.04) / 7 * 0.6, 0.055); }
      else { const c = o.c || '#4b4f52', n = Math.round(w * 22); g.fillStyle = c; for (let k = 0; k <= n; k++) g.fillRect(x + (w - 0.008) * k / n, ry, 0.008, rh); rect(x, ry, w, 0.018, c); rect(x, ry + rh - 0.03, w, 0.012, c); if (kind === 'grill') for (let k = 0; k <= n; k += 1) { g.globalAlpha = 0.7; rect(x + (w - 0.008) * k / n, top, 0.006, ry - top, c); g.globalAlpha = 1; } }
      rect(x - 0.01, 0.93, w + 0.02, 0.05, rgb(205)); rect(x - 0.01, 0.978, w + 0.02, 0.022, 'rgba(0,0,0,.4)');
    },
    wash(x, y, w) { rect(x, y, w, 0.006, '#777'); let q = x + 0.01; while (q < x + w - 0.05) { const cw = 0.04 + r() * 0.09, ch = 0.12 + r() * 0.2; rect(q, y, Math.min(cw, x + w - q), ch, pick(r, ['#b5433a', '#3d6fa5', '#e4dfd3', '#d9a13b', '#5a8a5b', '#8d5a8f', '#e7e3da', '#2f3b52'])); q += cw + 0.01; } },
    ac(x, y) { rect(x, y, 0.25, 0.17, '#d6d6d2'); rect(x + 0.02, y + 0.02, 0.14, 0.13, '#8b9092'); rect(x, y + 0.17, 0.25, 0.015, 'rgba(0,0,0,.45)'); },
    pipe(x, c = '#8d8a84') { rect(x + 0.02, 0, 0.012, 1, 'rgba(0,0,0,.2)'); rect(x, 0, 0.022, 1, c); rect(x - 0.006, 0.4, 0.034, 0.02, c); },
    louv(x, y, w, h, c, open = 0) { // slatted shutters; open: 0 shut, 1 one leaf open, 2 both open
      rect(x - 0.03, y - 0.03, w + 0.06, h + 0.06, 'rgba(0,0,0,.22)'); T.glass(x, y, w, h); const leaf = (lx, lw) => { rect(lx, y, lw, h, c); m.fillStyle = '#000'; m.fillRect(lx, y, lw, h); g.fillStyle = 'rgba(0,0,0,.28)'; for (let k = 0; k < 15; k++) g.fillRect(lx + lw * 0.12, y + h * (0.04 + k * 0.063), lw * 0.76, h * 0.022); rect(lx, y + h * 0.49, lw, h * 0.03, c); };
      if (open < 1) leaf(x, w / 2 - 0.004); if (open < 2) leaf(x + w / 2 + 0.004, w / 2 - 0.004); if (open >= 1) leaf(x - w * 0.42, w * 0.4); if (open >= 2) leaf(x + w * 1.02, w * 0.4);
    },
    arch(x, y, w, h, fill, pointed = 0) { g.fillStyle = fill; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w * 0.5); if (pointed) { g.quadraticCurveTo(x + w * 0.04, y + w * 0.16, x + w / 2, y - w * 0.08); g.quadraticCurveTo(x + w * 0.96, y + w * 0.16, x + w, y + w * 0.5); } else g.arc(x + w / 2, y + w * 0.5, w / 2, PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill(); },
    archWin(x, y, w, h, p, fr = '#efebe2') { T.arch(x - 0.035, y - 0.035, w + 0.07, h + 0.035, fr, p); T.arch(x, y, w, h, '#252c31', p); m.save(); m.fillStyle = '#fff'; m.fillRect(x, y + w * 0.4, w, h - w * 0.4); m.restore(); rect(x + w / 2 - 0.007, y + w * 0.3, 0.014, h - w * 0.3, fr); rect(x, y + h * 0.5, w, 0.012, fr); },
    bricks(c0 = [158, 84, 58], v = 26, x = 0, y = 0, w = 1, h = 1, mortar = 'rgba(196,182,164,.55)') { rect(x, y, w, h, `rgb(${c0})`); const ch = 1 / 32, cw = 1 / 12; for (let j = 0; j < h / ch; j++) for (let i = -1; i < w / cw; i++) { const q = (r() - 0.5) * v, bx = x + (i + (j % 2) * 0.5) * cw, x0 = Math.max(x, bx), x1 = Math.min(x + w, bx + cw); if (x1 <= x0) continue; rect(x0, y + j * ch, x1 - x0, ch, `rgb(${c0.map((k) => Math.round(k + q))})`); rect(x0, y + j * ch, 0.006, ch, mortar); } g.fillStyle = mortar; for (let j = 0; j < h / ch; j++) g.fillRect(x, y + j * ch, w, 0.007); },
    stones(cs, x = 0, y = 0, w = 1, h = 1, rows = 9) { rect(x, y, w, h, '#6e675c'); const rh = h / rows; for (let j = 0; j < rows; j++) { let q = x - r() * 0.12; while (q < x + w) { const bw = 0.1 + r() * 0.16, x0 = Math.max(x, q), x1 = Math.min(x + w, q + bw); if (x1 > x0) rect(x0 + 0.004, y + j * rh + 0.004, x1 - x0 - 0.008, rh - 0.01, pick(r, cs)); q += bw; } } },
    corr(x, y, w, h, c, n = 16) { rect(x, y, w, h, c); for (let k = 0; k < n; k++) { rect(x + (w * k) / n, y, (w / n) * 0.35, h, 'rgba(0,0,0,.17)'); rect(x + (w * (k + 0.6)) / n, y, (w / n) * 0.2, h, 'rgba(255,255,255,.12)'); } },
  };
  return T;
};

/* ---------------- wall layers ---------------- */
// c = kind of bay 0-3, v = state 0-3
const GREEN = ['#2f5d43', '#3a6b4e', '#355f55', '#4a6a45'], WOOD = ['#6b4a2e', '#5a3a26', '#7a5636'];
const WALLS = {
  // plain rendered block of flats, everywhere in India
  flat(T, c, v) {
    T.wall(); T.streak(3, 0.1); T.band(0.95, 0.05, 206);
    if (c === 0) { T.win(0.27, 0.3, 0.46, 0.42, { n: 2, grill: v % 2 ? 1 : 0 }); T.hood(0.2, 0.18, 0.6); if (v === 2) T.ac(0.66, 0.77); }
    else if (c === 1) T.balc(0.08, 0.84, v === 0 ? 'solid' : 'bars', { wash: v > 1 });
    else if (c === 2) { T.win(0.12, 0.3, 0.76, 0.4, { n: 4, grill: v === 1 ? 1 : 0 }); T.hood(0.06, 0.18, 0.88); if (v === 3) T.ac(0.1, 0.76); }
    else { T.win(0.2, 0.32, 0.18, 0.18, { n: 1, f: '#cfcac0' }); T.win(0.58, 0.32, 0.18, 0.18, { n: 1, f: '#cfcac0' }); T.pipe(0.46); T.pipe(0.86); }
  },
  // Delhi builder floor: full-width balcony, big sliding glass, stone strips
  builder(T, c, v) {
    T.wall(232); T.band(0.93, 0.07, 236);
    if (c < 2) { T.balc(0.02, 0.96, v % 2 ? 'glass' : 'bars', { top: 0.06, v: 150, c: '#83888b' }); T.glass(0.1, 0.18, 0.62, 0.55); for (const k of [0.1, 0.3, 0.51, 0.715]) T.rect(k, 0.18, 0.012, 0.55, '#3a3d40'); T.rect(0.02, 0.6, 0.96, 0.33, v % 2 ? 'rgba(150,175,182,.45)' : 'rgba(0,0,0,0)'); if (v === 3) for (let k = 0; k < 5; k++) { T.rect(0.1 + k * 0.17, 0.5, 0.09, 0.12, '#3f6b3a'); T.rect(0.12 + k * 0.17, 0.6, 0.05, 0.05, '#a4573a'); } }
    else if (c === 2) { T.stones(['#b79a78', '#a98a68', '#c4a987', '#9c8062'], 0, 0, 0.22, 1, 16); T.win(0.34, 0.12, 0.54, 0.68, { n: 3, f: '#34373a', tr: 1, sill: 0 }); if (v === 1) T.ac(0.6, 0.82); }
    else { T.win(0.3, 0.14, 0.4, 0.66, { n: 2, f: '#4c4f52' }); T.rect(0.08, 0, 0.05, 1, 'rgba(0,0,0,.12)'); T.pipe(0.9, '#c9c6bf'); }
  },
  // raw brick in a concrete frame, never plastered (Bihar, eastern UP, Delhi's colonies, small towns everywhere)
  brickraw(T, c, v) {
    T.bricks([160, 86, 60], 30); T.streak(2, 0.12); const con = '#a49d92'; T.rect(0, 0.92, 1, 0.08, con); T.rect(0, 0.985, 1, 0.015, 'rgba(0,0,0,.4)'); T.rect(0, 0, 0.07, 1, con); T.rect(0.07, 0, 0.012, 1, 'rgba(0,0,0,.25)');
    if (c === 0) { T.rect(0.3, 0.24, 0.46, 0.05, con); if (v < 2) T.win(0.34, 0.3, 0.38, 0.4, { n: 2, f: WOOD[v], grill: 1 }); else { T.rect(0.34, 0.3, 0.38, 0.4, '#1d1a18'); if (v === 3) T.bricks([150, 78, 52], 30, 0.34, 0.44, 0.38, 0.26); } }
    else if (c === 1) { T.rect(0.2, 0.18, 0.7, 0.05, con); T.rect(0.24, 0.23, 0.62, 0.69, '#2a2522'); T.door(0.3, 0.3, pick(T.r, ['#3d6b86', '#6b4a2e', '#4e7a58']), 0.26, 0.66); if (v > 1) T.wash(0.24, 0.4, 0.62); T.rect(0.2, 0.62, 0.7, 0.3, v % 2 ? '#a8a095' : 'rgba(0,0,0,0)'); if (!(v % 2)) { T.g.fillStyle = '#514b45'; for (let k = 0; k < 15; k++) T.g.fillRect(0.2 + k * 0.05, 0.62, 0.008, 0.3); } }
    else if (c === 2) { T.rect(0.2, 0.26, 0.24, 0.04, con); T.win(0.23, 0.3, 0.18, 0.24, { n: 1, f: '#59422d', grill: 1, sill: 0 }); T.g.fillStyle = '#2b211b'; for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) T.g.fillRect(0.6 + a * 0.05, 0.32 + b * 0.055, 0.03, 0.032); }
    else if (v === 1) { T.rect(0.14, 0.08, 0.8, 0.8, rgb(206)); T.win(0.34, 0.3, 0.38, 0.38, { n: 2 }); }
  },
  // well-made red brick with concrete bands (Chandigarh, Ahmedabad, DDA flats, campuses)
  brickfin(T, c, v) {
    T.bricks([150, 72, 50], 16, 0, 0, 1, 1, 'rgba(120,70,52,.6)'); T.rect(0, 0.9, 1, 0.1, '#b9b3a8'); T.rect(0, 0.985, 1, 0.015, 'rgba(0,0,0,.4)');
    if (c === 0) { T.win(0.24, 0.26, 0.52, 0.44, { n: 3, f: '#d8d4ca' }); T.hood(0.18, 0.16, 0.64, '#b9b3a8'); }
    else if (c === 1) T.balc(0.08, 0.84, v % 2 ? 'solid' : 'jali', { wash: v === 2, rv: 206 });
    else if (c === 2) { T.rect(0.1, 0.1, 0.8, 0.74, '#b1aba0'); T.win(0.16, 0.2, 0.68, 0.52, { n: 4, f: '#e4e0d6' }); if (v === 1) T.ac(0.6, 0.74); }
    else { T.g.fillStyle = '#4a261b'; for (let a = 0; a < 4; a++) for (let b = 0; b < 7; b++) T.g.fillRect(0.34 + a * 0.085, 0.12 + b * 0.105, 0.055, 0.06); }
  },
  // old Kolkata: tall windows with green slatted shutters, moulded surrounds, iron balconies, damp stains
  kolkata(T, c, v) {
    T.wall(218); T.streak(7, 0.24); T.band(0.9, 0.1, 208); T.rect(0, 0.9, 1, 0.012, 'rgba(0,0,0,.3)'); T.g.fillStyle = 'rgba(0,0,0,.3)'; for (let k = 0; k < 14; k++) T.g.fillRect(k / 14, 0.915, 0.035, 0.03);
    const gr = GREEN[c]; T.rect(0.0, 0, 0.06, 0.9, rgb(206)); T.rect(0.06, 0, 0.012, 0.9, 'rgba(0,0,0,.25)');
    if (c === 1) { T.rect(0.24, 0.08, 0.56, 0.05, rgb(240)); T.louv(0.32, 0.15, 0.4, 0.74, gr, v % 3); T.g.fillStyle = '#23352c'; for (let k = 0; k < 22; k++) T.g.fillRect(0.1 + k * 0.038, 0.62, 0.008, 0.28); T.rect(0.1, 0.61, 0.82, 0.018, '#23352c'); T.g.strokeStyle = '#23352c'; T.g.lineWidth = 0.008; for (let k = 0; k < 5; k++) { T.g.beginPath(); T.g.arc(0.18 + k * 0.16, 0.76, 0.055, 0, PI * 2); T.g.stroke(); } if (v === 2) T.wash(0.12, 0.62, 0.76); }
    else { T.rect(0.27, 0.12, 0.5, 0.035, rgb(242)); T.rect(0.27, 0.155, 0.5, 0.03, 'rgba(0,0,0,.25)'); T.louv(0.34, 0.2, 0.36, 0.58, gr, c === 3 ? 0 : v % 3); T.rect(0.28, 0.8, 0.48, 0.03, rgb(240)); if (c === 2) { T.arch(0.34, 0.02, 0.36, 0.17, '#5c7f8a'); } if (v === 3 && c === 0) T.ac(0.02, 0.66); }
  },
  // Rajasthan: cusped arches, white line work, stone lattice
  haveli(T, c, v) {
    T.wall(222); T.streak(2, 0.08); const w = 'rgba(255,250,240,.85)'; T.rect(0, 0.88, 1, 0.02, w); T.rect(0, 0.96, 1, 0.03, rgb(200)); T.rect(0, 0.99, 1, 0.01, 'rgba(0,0,0,.4)'); T.g.fillStyle = w; for (let k = 0; k < 10; k++) { T.g.beginPath(); T.g.arc(0.05 + k * 0.1, 0.88, 0.035, 0, PI); T.g.fill(); }
    if (c === 1) { T.rect(0.12, 0.08, 0.76, 0.07, rgb(238)); T.rect(0.12, 0.15, 0.76, 0.03, 'rgba(0,0,0,.35)'); for (const k of [0, 1, 2]) { T.archWin(0.18 + k * 0.23, 0.26, 0.17, 0.32, 1, '#f3e9da'); } T.rect(0.14, 0.6, 0.72, 0.17, rgb(236)); T.g.fillStyle = 'rgba(70,30,20,.5)'; for (let a = 0; a < 14; a++) for (let b = 0; b < 3; b++) T.g.fillRect(0.16 + a * 0.05, 0.62 + b * 0.05, 0.026, 0.028); T.rect(0.18, 0.77, 0.64, 0.05, 'rgba(0,0,0,.28)'); }
    else if (c === 3) { T.arch(0.28, 0.2, 0.44, 0.58, w, 1); T.arch(0.31, 0.23, 0.38, 0.55, rgb(196), 1); if (v % 2) { T.g.fillStyle = 'rgba(60,28,20,.55)'; for (let a = 0; a < 7; a++) for (let b = 0; b < 8; b++) if ((a + b) % 2) T.g.fillRect(0.34 + a * 0.047, 0.4 + b * 0.045, 0.035, 0.033); } }
    else { T.rect(0.2, 0.12, 0.6, 0.72, 'rgba(255,248,236,.35)'); T.archWin(0.32, 0.22, 0.36, 0.52, 1, '#f5ecdf'); if (v === 2) T.rect(0.32, 0.4, 0.18, 0.34, '#3f6d80'); if (v === 1) T.rect(0.3, 0.12, 0.4, 0.05, rgb(240)); }
  },
  // Ahmedabad pol: carved timber fronts
  pol(T, c, v) {
    T.wall(216); T.streak(2, 0.12); const w = ['#5b3a22', '#6a4629', '#4e3220', '#74512f'][v]; T.rect(0, 0.86, 1, 0.14, w); T.rect(0, 0.86, 1, 0.015, 'rgba(255,220,170,.35)'); T.g.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 0; k < 12; k++) T.g.fillRect(k / 12, 0.92, 0.04, 0.05); for (const x of [0, 0.93]) T.rect(x, 0, 0.07, 0.86, w); T.g.fillStyle = 'rgba(0,0,0,.4)'; for (const x of [0.08, 0.82]) { T.g.beginPath(); T.g.moveTo(x, 0); T.g.lineTo(x + 0.1, 0); T.g.lineTo(x < 0.5 ? x : x + 0.1, 0.16); T.g.fill(); }
    if (c === 1) { for (const k of [0, 1, 2]) { T.win(0.12 + k * 0.27, 0.16, 0.2, 0.5, { n: 1, f: w, t: 0.025, grill: '#3a2516', sill: 0 }); } T.rect(0.09, 0.68, 0.82, 0.16, w); T.g.fillStyle = 'rgba(255,210,150,.25)'; for (let k = 0; k < 14; k++) T.g.fillRect(0.11 + k * 0.057, 0.7, 0.03, 0.12); }
    else { T.win(0.3, 0.22, 0.4, 0.46, { n: 2, f: w, t: 0.04, grill: c === 0 ? '#3a2516' : 0 }); T.rect(0.24, 0.14, 0.52, 0.05, w); if (v > 1) { T.rect(0.18, 0.2, 0.09, 0.5, c === 2 ? '#3f7365' : w); T.rect(0.73, 0.2, 0.09, 0.5, c === 2 ? '#3f7365' : w); } }
  },
  // Mumbai chawl: open wooden galleries with a row of doors
  chawl(T, c, v) {
    T.wall(200); const w = '#5d4330'; T.rect(0, 0, 1, 0.6, 'rgba(20,16,12,.5)'); T.door(0.12, 0.24, pick(T.r, ['#3e6e8c', '#5f7f4f', '#7a4b2f', '#8c5a4a']), 0.16, 0.74); T.win(0.52, 0.24, 0.3, 0.3, { n: 2, f: '#8a7458', grill: 1, sill: 0 });
    if (v > 0) T.wash(0.05 + T.r() * 0.1, 0.1 + v * 0.04, 0.85); T.rect(0, 0, 0.05, 1, w); T.rect(0.5, 0, 0.04, 0.62, w); T.g.fillStyle = 'rgba(0,0,0,0.35)'; T.g.fillRect(0, 0, 1, 0.05);
    T.rect(0, 0.6, 1, 0.035, w); T.g.fillStyle = w; for (let k = 0; k < 16; k++) T.g.fillRect(k / 16, 0.63, 0.022, 0.26); T.rect(0, 0.88, 1, 0.12, rgb(196)); T.rect(0, 0.88, 1, 0.03, w); if (c === 2) T.corr(0.04, 0.6, 0.92, 0.29, '#7d99a8', 14); if (c === 3) { T.rect(0.06, 0.62, 0.88, 0.27, rgb(226)); }
  },
  // Mumbai art deco: rounded bands, eyebrows, colour lines
  deco(T, c, v) {
    T.wall(234); T.streak(3, 0.1); T.band(0.94, 0.06, 240); T.rect(0, 0.1, 1, 0.045, rgb(246)); T.rect(0, 0.145, 1, 0.035, 'rgba(0,0,0,.28)');
    if (c === 1) { T.rect(0, 0.18, 1, 0.42, rgb(90)); T.glass(0.1, 0.24, 0.5, 0.36); T.rect(0, 0.58, 1, 0.36, rgb(240)); for (const y of [0.66, 0.73, 0.8]) T.rect(0, y, 1, 0.02, ['#a9594a', '#4f8079', '#c79a4c', '#5d6f97'][v]); T.rect(0, 0.92, 1, 0.02, 'rgba(0,0,0,.25)'); }
    else if (c === 3) { T.g.fillStyle = 'rgba(0,0,0,.1)'; for (const x of [0.3, 0.42, 0.54, 0.66]) T.g.fillRect(x, 0, 0.05, 1); T.win(0.42, 0.3, 0.17, 0.4, { n: 1 }); }
    else { T.win(0.14, 0.26, 0.72, 0.42, { n: c ? 4 : 3, tr: 1 }); if (v === 2) T.ac(0.1, 0.72); if (v === 3) T.ac(0.62, 0.72); }
  },
  // glass office tower
  glass(T, c, v) {
    const cs = ['#5f7f90', '#4f6c7e', '#6b8b99', '#58788a'][v]; T.rect(0, 0, 1, 1, cs); const gr = T.g.createLinearGradient(0, 0, 1, 1); gr.addColorStop(0, 'rgba(220,235,245,.45)'); gr.addColorStop(0.5, 'rgba(20,35,45,.45)'); gr.addColorStop(1, 'rgba(150,180,195,.3)'); T.g.fillStyle = gr; T.g.fillRect(0, 0, 1, 1); T.lit(0, 0.2, 1, 0.6, '#ccc');
    T.rect(0, 0.82, 1, 0.18, '#33464f'); for (let k = 0; k < 2; k++) T.rect(k / 2, 0, 0.016, 1, '#b9c4c9'); T.rect(0, 0.82, 1, 0.014, '#b9c4c9'); T.rect(0, 0.985, 1, 0.015, '#b9c4c9');
  },
  // older offices: ribbon windows, sun fins, AC units, hand-painted boards
  office(T, c, v) {
    T.wall(220); T.streak(5, 0.16); T.band(0.92, 0.08, 206); T.win(0.03, 0.26, 0.94, 0.4, { n: 4, f: '#b9b5aa', tr: v % 2, sill: 0 }); T.hood(0, 0.15, 1);
    if (c === 1) for (const x of [0, 0.25, 0.5, 0.75]) { T.rect(x, 0.1, 0.05, 0.82, rgb(232)); T.rect(x + 0.05, 0.14, 0.03, 0.78, 'rgba(0,0,0,.3)'); }
    if (c === 2) { T.rect(0.04, 0.7, 0.92, 0.2, pick(T.r, ['#a83a32', '#2f5e94', '#c9992f', '#37734e'])); T.g.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 7; k++) T.g.fillRect(0.1 + k * 0.115, 0.76, 0.07, 0.08); T.lit(0.04, 0.7, 0.92, 0.2, '#777'); }
    if (v > 1 && c !== 2) { T.ac(0.08, 0.68); T.ac(0.58, 0.68); }
  },
  // residential high-rise: stacked balconies between shadowed service shafts
  tower(T, c, v) {
    T.wall(230); T.band(0.95, 0.05, 212);
    if (c === 0) { T.win(0.16, 0.24, 0.68, 0.5, { n: 3, f: '#aeb1b0' }); }
    else if (c === 1) T.balc(0.04, 0.92, v % 2 ? 'glass' : 'bars', { top: 0.05, v: 140, wash: v === 2, c: '#777b7d' });
    else if (c === 2) { T.rect(0, 0, 0.16, 1, 'rgba(0,0,0,.18)'); T.win(0.34, 0.2, 0.44, 0.54, { n: 2, f: '#8f9292' }); if (v === 1) T.ac(0.44, 0.79); }
    else { T.rect(0.18, 0, 0.64, 1, 'rgba(18,20,22,.55)'); for (const x of [0.26, 0.6]) T.win(x, 0.3, 0.14, 0.2, { n: 1, f: '#8b8d8d', sill: 0 }); T.pipe(0.48, '#a09d96'); }
  },
  // newer high-rise: coloured frames round double-height glass balconies
  tower2(T, c, v) {
    T.wall(240); const f = ['#8d7a66', '#6f7d86', '#9c6b4e', '#7b7f74'][c]; T.rect(0, 0.94, 1, 0.06, '#eceae6');
    if (c % 2) { T.rect(0.03, 0, 0.94, 0.94, f); T.balc(0.09, 0.82, 'glass', { top: 0.03, v: 120 }); T.glass(0.13, 0.12, 0.72, 0.5); for (const k of [0.13, 0.36, 0.6, 0.84]) T.rect(k, 0.12, 0.012, 0.5, '#2f3335'); } else { T.win(0.12, 0.14, 0.76, 0.62, { n: 3, f: '#45494c', sill: 0 }); T.rect(0.12, 0.78, 0.76, 0.12, f); }
  },
  // Tamil Nadu, Andhra, Karnataka towns: strong paint, projecting shades with stripes, grills
  south(T, c, v) {
    T.wall(230); T.streak(3, 0.1); const a = ['#b5533c', '#d8a640', '#3f7a8c', '#7a9a52'][c]; T.rect(0, 0.92, 1, 0.08, rgb(244)); T.rect(0, 0.95, 1, 0.02, a); T.rect(0, 0.99, 1, 0.01, 'rgba(0,0,0,.4)');
    if (c === 1) { T.balc(0.06, 0.88, v % 2 ? 'jali' : 'bars', { wash: v === 3, c: v ? '#5a5f60' : '#8c3f34' }); T.rect(0.06, 0.6, 0.88, 0.02, a); }
    else if (c === 3) { T.g.fillStyle = 'rgba(40,30,24,.5)'; for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) T.g.fillRect(0.33 + i * 0.09, 0.2 + j * 0.1, 0.05, 0.06); T.rect(0.24, 0, 0.04, 0.92, a); T.rect(0.72, 0, 0.04, 0.92, a); }
    else { T.win(0.24, 0.28, 0.52, 0.42, { n: 3, f: c ? '#5e3d28' : '#d9d3c6', grill: 1 }); T.rect(0.12, 0.14, 0.76, 0.03, a); T.hood(0.12, 0.17, 0.76, rgb(246)); if (v === 2) T.ac(0.68, 0.76); }
  },
  // Kerala and coast: white walls, dark timber windows with tiled hoods
  kerala(T, c, v) {
    T.wall(238); T.streak(4, 0.13); T.rect(0, 0.95, 1, 0.05, rgb(224)); const w = WOOD[v % 3];
    if (c === 1) { T.rect(0.02, 0.05, 0.96, 0.9, 'rgba(30,24,18,.42)'); T.door(0.36, 0.28, w, 0.2, 0.75); for (const x of [0.04, 0.9]) { T.rect(x, 0.05, 0.07, 0.9, rgb(244)); T.rect(x - 0.01, 0.12, 0.09, 0.03, rgb(250)); } T.g.fillStyle = w; for (let k = 0; k < 14; k++) T.g.fillRect(0.12 + k * 0.056, 0.68, 0.016, 0.24); T.rect(0.11, 0.67, 0.79, 0.025, w); }
    else { T.win(0.22, 0.32, 0.56, 0.4, { n: c === 2 ? 4 : 3, f: w, t: 0.024, grill: v % 2 ? '#3b2a1e' : 0 }); T.rect(0.12, 0.16, 0.76, 0.1, '#96492f'); T.g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 10; k++) T.g.fillRect(0.12 + k * 0.076, 0.16, 0.014, 0.1); T.rect(0.12, 0.26, 0.76, 0.035, 'rgba(0,0,0,.3)'); }
  },
  // Raj-era stone and brick: round arches, voussoirs, stone sills
  colonial(T, c, v) {
    T.stones(['#d9d6d0', '#cfccc6', '#e2dfd9', '#d3cfc8'], 0, 0, 1, 1, 12); T.streak(4, 0.14); T.rect(0, 0.88, 1, 0.12, rgb(236)); T.g.fillStyle = 'rgba(0,0,0,.28)'; for (let k = 0; k < 12; k++) T.g.fillRect(k / 12 + 0.01, 0.945, 0.045, 0.035); T.rect(0, 0.985, 1, 0.015, 'rgba(0,0,0,.4)');
    if (c === 1) { for (const x of [0.12, 0.52]) T.archWin(x, 0.2, 0.32, 0.6, 0); T.rect(0.46, 0.3, 0.04, 0.5, rgb(240)); }
    else { T.arch(0.2, 0.09, 0.6, 0.72, rgb(243), c === 3); T.archWin(0.28, 0.18, 0.44, 0.62, c === 3); if (v === 2) { T.rect(0.28, 0.42, 0.44, 0.38, '#4a5f50'); T.m.fillStyle = '#000'; T.m.fillRect(0.28, 0.42, 0.44, 0.38); T.rect(0.49, 0.42, 0.02, 0.38, 'rgba(0,0,0,.4)'); } }
  },
  // Assam-type house: white panels in a dark timber frame over a brick sill
  ikra(T, c, v) {
    T.wall(240); T.streak(4, 0.12); const w = ['#4b3a2c', '#3f4d3c', '#5a4636', '#46382f'][c]; for (const x of [0, 0.485, 0.965]) T.rect(x, 0, 0.035, 1, w); for (const y of [0, 0.62, 0.97]) T.rect(0, y, 1, 0.035, w);
    if (c !== 3) { T.win(0.57, 0.16, 0.34, 0.44, { n: 2, f: w, t: 0.025, sill: 0 }); if (v % 2) { T.rect(0.57, 0.16, 0.16, 0.44, '#5c7d6c'); T.m.fillStyle = '#000'; T.m.fillRect(0.57, 0.16, 0.16, 0.44); } }
    T.g.strokeStyle = w; T.g.lineWidth = 0.026; if (c === 1 || c === 3) { T.g.beginPath(); T.g.moveTo(0.03, 0.62); T.g.lineTo(0.48, 0.04); T.g.stroke(); } if (c === 0) T.door(0.12, 0.26, '#5d6f58', 0.18, 0.8);
  },
  // hill station: rows of small panes, coloured timber, glazed verandahs
  hill(T, c, v) {
    T.wall(236); const w = ['#6b3a2a', '#2f5647', '#7a5a3a', '#3e5470'][v]; T.rect(0, 0.88, 1, 0.12, w); T.rect(0, 0.88, 1, 0.012, 'rgba(255,255,255,.25)'); T.rect(0, 0.985, 1, 0.015, 'rgba(0,0,0,.4)');
    if (c === 1) { T.rect(0, 0.06, 1, 0.82, w); for (let k = 0; k < 4; k++) T.win(0.03 + k * 0.245, 0.14, 0.2, 0.44, { n: 2, tr: 1, f: '#e8e3d6', sill: 0 }); T.g.fillStyle = 'rgba(0,0,0,.16)'; for (let k = 0; k < 12; k++) T.g.fillRect(k / 12, 0.62, 0.01, 0.26); }
    else if (c === 2) { T.balc(0.03, 0.94, 'bars', { top: 0.04, c: w, v: 170 }); }
    else { T.win(0.22, 0.22, 0.56, 0.44, { n: 3, tr: 1, f: w, t: 0.026 }); if (c === 3) { T.g.strokeStyle = w; T.g.lineWidth = 0.03; T.g.strokeRect(0.02, 0.02, 0.96, 0.86); } }
  },
  // rubble or ashlar stone, small openings (Deccan basalt, laterite, sandstone); takes the paint as stone colour
  stone(T, c, v) {
    T.stones(['#cfcbc4', '#b9b5ae', '#dcd8d1', '#c4bfb7', '#a9a49c'], 0, 0, 1, 1, 11); T.streak(3, 0.14); if (c === 3) return; if (c === 1) { T.rect(0.3, 0.12, 0.44, 0.06, rgb(228)); T.door(0.34, 0.36, WOOD[v % 3], 0.18, 0.78); } else { T.rect(0.27, 0.24, 0.46, 0.06, rgb(230)); T.win(0.32, 0.31, 0.36, 0.38, { n: 2, f: v % 2 ? '#4d7189' : '#6a4b33', grill: 1 }); }
  },
  // corrugated industrial cladding with high windows
  shed(T, c, v) {
    T.corr(0, 0, 1, 1, rgb(206), 20); T.g.fillStyle = 'rgba(120,66,34,.28)'; for (let k = 0; k < 6 + v * 5; k++) T.g.fillRect(T.r(), T.r() * 0.9, 0.02 + T.r() * 0.05, 0.05 + T.r() * 0.3); T.rect(0, 0.98, 1, 0.02, 'rgba(0,0,0,.25)');
    if (c === 0) T.win(0.04, 0.2, 0.92, 0.26, { n: 6, f: '#8c9094', sill: 0 }); if (c === 2 && v === 1) { T.corr(0.2, 0.1, 0.6, 0.7, '#8a5a3c', 10); }
  },
  // self-built settlement: patched tin, brick, blue sheet
  slum(T, c, v) {
    const k = (c + v * 2) % 5; if (k === 0) T.corr(0, 0, 1, 1, '#7f97a5', 14); else if (k === 1) T.bricks([152, 82, 60], 34); else if (k === 2) { T.wall(222); T.rect(0, 0.55, 1, 0.45, 'rgba(60,110,140,.35)'); } else if (k === 3) T.corr(0, 0, 1, 1, '#8b8a7c', 12); else { T.wall(214); T.streak(6, 0.2); }
    if (v % 2) T.corr(0.5, 0.4, 0.5, 0.6, pick(T.r, ['#4f7fa6', '#8d6f58', '#9aa3a5']), 8); if (c < 3) T.win(0.12 + T.r() * 0.1, 0.24, 0.26, 0.3, { n: 2, f: '#6b5a48', grill: 1, sill: 0 }); if (c === 1) T.door(0.6, 0.24, '#5b7f94', 0.24, 0.72); if (c === 2) T.wash(0.05, 0.16, 0.9); T.rect(0, 0.96, 1, 0.04, 'rgba(0,0,0,.35)'); T.pipe(0.92, '#7a756c');
  },
  // government quarters and railway colonies: distemper with a dark red band
  govt(T, c, v) {
    T.wall(230); T.streak(5, 0.18); T.rect(0, 0.86, 1, 0.14, '#8c3a2c'); T.rect(0, 0.985, 1, 0.015, 'rgba(0,0,0,.35)'); if (c === 3) { T.g.fillStyle = 'rgba(30,24,20,.6)'; for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) T.g.fillRect(0.26 + i * 0.1, 0.06 + j * 0.095, 0.06, 0.055); } else if (c === 1) T.balc(0.1, 0.8, 'jali', { wash: v > 1 }); else { T.win(0.26, 0.28, 0.48, 0.4, { n: 3, f: '#4f6e5a', grill: 1 }); T.hood(0.2, 0.17, 0.6); }
  },
  // side walls that wait for a neighbour: stained plaster, or bare brick
  party(T, c, v) { T.wall(208); T.streak(8, 0.22); if (c === 1 && v < 2) T.win(0.4, 0.32, 0.2, 0.22, { n: 1, f: '#b8b2a6', grill: 1 }); if (c === 2) T.pipe(0.5); T.rect(0, 0.97, 1, 0.012, 'rgba(0,0,0,.14)'); if (v === 3 && c !== 1) { T.rect(0.05 + T.r() * 0.3, 0.1, 0.35 + T.r() * 0.3, 0.3 + T.r() * 0.4, 'rgba(120,114,104,.16)'); T.streak(5, 0.2); } },
  partybrick(T, c, v) { T.bricks([156, 86, 62], 34); T.streak(4, 0.16); T.rect(0, 0.93, 1, 0.07, '#a29b90'); if (c === 0) T.rect(0, 0, 0.08, 1, '#a29b90'); if (c === 1 && v < 2) T.win(0.42, 0.34, 0.18, 0.2, { n: 1, f: '#59422d', grill: 1, sill: 0 }); if (c === 3 && v > 1) T.rect(0, 0, 1, 0.5, rgb(200)); },
  // village house: small shuttered windows, plank door, colour-washed plinth
  rural(T, c, v) {
    T.wall(230); T.streak(4, 0.12); T.rect(0, 0.82, 1, 0.18, 'rgba(90,60,40,.3)'); const w = ['#4c7f98', '#6b4a2e', '#4e7a55', '#8a5a3a'][v]; if (c === 1) { T.door(0.34, 0.32, w, 0.26, 0.74); T.rect(0.3, 0.2, 0.4, 0.05, rgb(246)); for (const x of [0.12, 0.8]) { T.rect(x, 0.46, 0.08, 0.1, 'rgba(60,34,22,.55)'); } }
    else if (c === 0) { T.win(0.34, 0.34, 0.32, 0.32, { n: 2, f: w, t: 0.026, grill: 1 }); if (v > 1) { T.rect(0.34, 0.34, 0.16, 0.32, w); T.m.fillStyle = '#000'; T.m.fillRect(0.34, 0.34, 0.16, 0.32); } T.hood(0.28, 0.24, 0.44); } else if (c === 2) { T.win(0.4, 0.3, 0.2, 0.24, { n: 1, f: w, t: 0.03, grill: 1 }); if (v === 1) for (let k = 0; k < 7; k++) { T.g.fillStyle = '#7a5a3a'; T.g.beginPath(); T.g.arc(0.14 + (k % 4) * 0.13, 0.66 + Math.floor(k / 4) * 0.1, 0.045, 0, PI * 2); T.g.fill(); } }
  },
  ruralbrick(T, c, v) { T.bricks([154, 82, 56], 34); T.streak(3, 0.14); T.rect(0, 0.94, 1, 0.06, '#a0988c'); if (c === 1) { T.rect(0.28, 0.18, 0.46, 0.05, '#a49d92'); T.door(0.33, 0.35, ['#4c7f98', '#6b4a2e', '#4e7a55', '#3a2a20'][v], 0.23, 0.75); } else if (c !== 3) { T.rect(0.32, 0.28, 0.38, 0.05, '#a49d92'); if (v < 3) T.win(0.36, 0.34, 0.3, 0.32, { n: 2, f: '#5a4029', t: 0.024, grill: 1 }); else T.rect(0.36, 0.34, 0.3, 0.32, '#1c1816'); } },
  // split bamboo and mud panels (Assam, Bengal, Konkan huts)
  bamboo(T, c, v) { T.rect(0, 0, 1, 1, '#a98c5e'); for (let j = 0; j < 24; j++) for (let i = 0; i < 24; i++) T.rect(i / 24, j / 24, 1 / 24, 1 / 24, (i + j) % 2 ? 'rgba(80,56,28,.22)' : 'rgba(255,232,180,.12)'); for (const x of [0, 0.32, 0.66, 0.96]) T.rect(x, 0, 0.035, 1, '#6d5230'); T.rect(0, 0.72, 1, 0.28, '#9a7550'); if (c === 1) T.door(0.38, 0.26, '#5c4326', 0.24, 0.76); if (c === 0) T.win(0.4, 0.34, 0.2, 0.26, { n: 1, f: '#5c4326', grill: 1, sill: 0 }); },
  /* ----- street level ----- */
  shops(T, c, v) {
    const n = c * 4 + v; T.wall(214); T.rect(0, 0, 1, 0.1, rgb(200)); const s = ['#c0392b', '#1f66a8', '#e2b023', '#2f8a4c', '#e07b28', '#6b3d8a', '#1c8c97', '#b5304f'][n % 8]; T.rect(0.03, 0.1, 0.94, 0.19, s); T.g.fillStyle = n % 3 ? 'rgba(255,255,255,.9)' : 'rgba(255,236,120,.95)'; let q = 0.1; while (q < 0.86) { const w = 0.02 + T.r() * 0.055; T.g.fillRect(q, 0.155 + T.r() * 0.02, w, 0.075); q += w + 0.015; } T.lit(0.03, 0.1, 0.94, 0.19, '#999');
    if (n % 4 === 0) { T.corr(0.06, 0.32, 0.88, 0.66, ['#8f979b', '#6d8a9a', '#7e7466', '#5f7d6a'][v], 1); T.g.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0.33; y < 0.97; y += 0.028) T.g.fillRect(0.06, y, 0.88, 0.009); }
    else { T.rect(0.05, 0.31, 0.9, 0.68, '#2b211b'); T.lit(0.05, 0.31, 0.9, 0.5, '#fff'); const cs = [['#d8602f', '#e0b93c', '#6d9a3e', '#b83a2c'], ['#d9d4c6', '#8fb2c9', '#c96f7c', '#e2c36d'], ['#7a5236', '#a97c4e', '#c9a876', '#59402c'], ['#3f7fa8', '#d6d6d0', '#c2443a', '#e2d9b8']][v]; for (let j = 0; j < 4; j++) { T.rect(0.08, 0.44 + j * 0.115, 0.84, 0.012, '#6d5a48'); let x = 0.09; while (x < 0.88) { const w = 0.03 + T.r() * 0.05; T.rect(x, 0.36 + j * 0.115 + T.r() * 0.02, w, 0.075, pick(T.r, cs)); x += w + 0.006; } } T.rect(0.05, 0.8, 0.9, 0.19, pick(T.r, ['#7a5a40', '#8f9a9c', '#a3553d'])); T.rect(0.05, 0.31, 0.9, 0.06, 'rgba(0,0,0,.45)'); }
    T.rect(0, 0.1, 0.03, 0.9, rgb(196)); T.rect(0.97, 0.1, 0.03, 0.9, rgb(186));
  },
  doors(T, c, v) { // a house front at street level
    T.wall(224); T.streak(3, 0.1); T.rect(0, 0.88, 1, 0.12, 'rgba(70,56,46,.4)'); const col = ['#5b7f94', '#6b4a2e', '#55765a', '#7d3b2f'][v];
    if (c === 0) { T.door(0.3, 0.38, col, 0.24, 0.72); T.hood(0.2, 0.13, 0.6); T.rect(0.24, 0.94, 0.5, 0.06, rgb(190)); } else if (c === 1) { T.win(0.2, 0.3, 0.6, 0.38, { n: 3, f: col, grill: 1 }); T.hood(0.14, 0.18, 0.72); if (v === 2) T.ac(0.66, 0.74); }
    else if (c === 2) { T.rect(0.08, 0.26, 0.84, 0.72, '#33383a'); T.g.fillStyle = col; for (let k = 0; k < 15; k++) T.g.fillRect(0.09 + k * 0.056, 0.26, 0.03, 0.7); T.rect(0.08, 0.26, 0.84, 0.03, col); T.rect(0.08, 0.6, 0.84, 0.04, col); T.rect(0.49, 0.26, 0.02, 0.72, '#1d1f20'); } else { T.win(0.36, 0.34, 0.26, 0.3, { n: 2, f: col, grill: 1 }); T.pipe(0.86); }
  },
  stilt(T, c, v) { // parking under the flats
    T.rect(0, 0, 1, 1, '#2b2d2e'); T.rect(0, 0, 1, 0.12, rgb(214)); const gr = T.g.createLinearGradient(0, 0.12, 0, 1); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(120,116,108,.4)'); T.g.fillStyle = gr; T.g.fillRect(0, 0.12, 1, 0.88); if (c < 3) { const k = pick(T.r, ['#c9cdd0', '#8f2f2a', '#3c5468', '#e4e2dc', '#55585a']); T.rect(0.16, 0.66, 0.72, 0.22, k); T.rect(0.26, 0.5, 0.5, 0.18, k); T.rect(0.3, 0.53, 0.42, 0.12, '#1d2327'); T.rect(0.18, 0.74, 0.08, 0.05, '#eee6c8'); T.rect(0.78, 0.74, 0.08, 0.05, '#eee6c8'); T.rect(0.2, 0.86, 0.1, 0.08, '#111'); T.rect(0.74, 0.86, 0.1, 0.08, '#111'); } else { T.wall(206); T.door(0.3, 0.4, '#4c5357', 0.22, 0.76); T.lit(0.3, 0.12, 0.4, 0.06, '#fff'); }
    T.rect(0, 0, 0.1, 1, rgb(206)); T.rect(0.1, 0.12, 0.02, 0.88, 'rgba(0,0,0,.4)');
  },
  arcade(T, c, v) { T.wall(226); T.arch(0.14, 0.12, 0.72, 0.88, rgb(245), c % 2); T.arch(0.18, 0.16, 0.64, 0.84, '#2a2420', c % 2); T.lit(0.24, 0.4, 0.5, 0.36, '#ddd'); if (v < 3) { T.rect(0.24, 0.44, 0.52, 0.12, pick(T.r, ['#b0402f', '#2f6a9a', '#d3a02d', '#3b7d52'])); T.rect(0.24, 0.58, 0.52, 0.4, 'rgba(150,110,70,.5)'); for (let k = 0; k < 9; k++) T.rect(0.26 + T.r() * 0.44, 0.6 + T.r() * 0.25, 0.05, 0.06, pick(T.r, ['#c94f3c', '#dcb04a', '#6d8f5a', '#4c7da0'])); } else T.door(0.3, 0.4, '#5a3a26', 0.44, 0.56); T.rect(0, 0, 1, 0.05, rgb(204)); },
  woodfront(T, c, v) { T.wall(218); const w = ['#5b3a22', '#6a4629', '#4e3220', '#3f6a5e'][v]; T.rect(0, 0, 1, 0.14, w); T.rect(0, 0.88, 1, 0.12, rgb(190)); for (const x of [0.02, 0.92]) T.rect(x, 0.1, 0.06, 0.78, w); if (c < 2) T.door(0.28, 0.42, w, 0.24, 0.64); else T.win(0.24, 0.3, 0.5, 0.36, { n: 3, f: w, t: 0.03, grill: 1 }); T.rect(0.2, 0.17, 0.6, 0.05, w); },
  lobby(T, c, v) { T.rect(0, 0, 1, 1, '#3c4a52'); T.lit(0.02, 0.24, 0.96, 0.7, '#fff'); const gr = T.g.createLinearGradient(0, 0.2, 1, 1); gr.addColorStop(0, 'rgba(210,225,232,.4)'); gr.addColorStop(1, 'rgba(10,16,20,.4)'); T.g.fillStyle = gr; T.g.fillRect(0, 0.2, 1, 0.8); T.rect(0, 0, 1, 0.2, pick(T.r, ['#e8e6e0', '#a83a32', '#29527e', '#383a3c'])); T.g.fillStyle = '#fff'; for (let k = 0; k < 5; k++) T.g.fillRect(0.2 + k * 0.12, 0.07, 0.08, 0.07); T.lit(0, 0.03, 1, 0.14, '#888'); for (const x of [0, 0.33, 0.66]) T.rect(x, 0.2, 0.014, 0.8, '#c3c8ca'); },
};
/* ---------------- plain surfaces: the whole layer is one repeating patch ---------------- */
const SURF = {
  conc(T) { T.rect(0, 0, 1, 1, rgb(176)); for (let k = 0; k < 500; k++) T.rect(T.r(), T.r(), 0.004 + T.r() * 0.05, 0.004 + T.r() * 0.04, T.r() < 0.55 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'); T.g.fillStyle = 'rgba(0,0,0,.12)'; for (const k of [0, 0.25, 0.5, 0.75]) { T.g.fillRect(k, 0, 0.004, 1); T.g.fillRect(0, k, 1, 0.004); } for (let k = 0; k < 6; k++) { const x = T.r(), y = T.r(), gr = T.g.createRadialGradient(x, y, 0, x, y, 0.16); gr.addColorStop(0, 'rgba(20,20,18,.28)'); gr.addColorStop(1, 'rgba(20,20,18,0)'); T.g.fillStyle = gr; T.g.fillRect(0, 0, 1, 1); } },
  tile(T) { T.rect(0, 0, 1, 1, rgb(196)); const n = 14; for (let j = 0; j < n; j++) { for (let i = 0; i < 12; i++) { const v = 175 + T.r() * 60 | 0; T.rect(i / 12, j / n, 1 / 12, 1 / n, rgb(v)); T.rect(i / 12, j / n, 0.014, 1 / n, 'rgba(0,0,0,.3)'); T.rect(i / 12 + 0.035, j / n, 0.014, 1 / n, 'rgba(255,255,255,.18)'); } T.rect(0, (j + 1) / n - 0.014, 1, 0.014, 'rgba(0,0,0,.45)'); } for (let k = 0; k < 40; k++) T.rect(T.r(), T.r(), 0.05, 0.02, 'rgba(20,24,16,.22)'); },
  tin(T) { T.corr(0, 0, 1, 1, rgb(212), 26); for (const y of [0.33, 0.66, 0.995]) T.rect(0, y, 1, 0.006, 'rgba(0,0,0,.4)'); T.g.fillStyle = 'rgba(110,60,34,.22)'; for (let k = 0; k < 40; k++) T.g.fillRect(T.r(), T.r(), 0.012 + T.r() * 0.03, 0.03 + T.r() * 0.16); },
  slate(T) { for (let j = 0; j < 16; j++) for (let i = 0; i < 9; i++) { T.rect((i + (j % 2) * 0.5) / 9 - 0.05, j / 16, 1 / 9 + 0.02, 1 / 16, rgb(150 + T.r() * 80 | 0)); T.rect((i + (j % 2) * 0.5) / 9, j / 16, 0.006, 1 / 16, 'rgba(0,0,0,.4)'); if (i === 8) T.rect(0, (j + 1) / 16 - 0.01, 1, 0.01, 'rgba(0,0,0,.5)'); } },
  thatch(T) { T.rect(0, 0, 1, 1, rgb(186)); for (let k = 0; k < 2600; k++) T.rect(T.r(), T.r(), 0.004, 0.05 + T.r() * 0.1, T.r() < 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(255,255,255,.11)'); for (const y of [0.24, 0.49, 0.74, 0.99]) T.rect(0, y, 1, 0.012, 'rgba(0,0,0,.25)'); },
  khapra(T) { T.rect(0, 0, 1, 1, rgb(150)); for (let j = 0; j < 18; j++) for (let i = 0; i < 18; i++) { const x = i / 18 + (T.r() - 0.5) * 0.014, v = 150 + T.r() * 90 | 0; T.rect(x, j / 18, 0.036, 1 / 18, rgb(v)); T.rect(x + 0.036, j / 18, 0.018, 1 / 18, 'rgba(0,0,0,.45)'); T.rect(x, (j + 1) / 18 - 0.01, 0.036, 0.01, 'rgba(0,0,0,.35)'); } },
  plain(T) { T.rect(0, 0, 1, 1, rgb(236)); for (let k = 0; k < 220; k++) T.rect(T.r(), T.r(), 0.01 + T.r() * 0.12, 0.01 + T.r() * 0.05, T.r() < 0.5 ? 'rgba(0,0,0,.03)' : 'rgba(255,255,255,.05)'); },
  brickwall(T) { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) T.bricks([156, 84, 60], 32, i / 2, j / 2, 0.5, 0.5); },
};
/* ---------------- shop boards in the scripts of the route: 2 x 8 boards per layer ---------------- */
const WORDS = {
  eng: ['MOBILE WORLD', 'HOTEL & LODGE', 'MEDICAL STORE', 'STATE BANK ATM', 'SWEETS & SNACKS', 'TAILORS', 'ELECTRICALS', 'COACHING CENTRE', 'BOOK DEPOT', 'JEWELLERS', 'SAREE CENTRE', 'AUTO PARTS', 'CYBER CAFE', 'BAKERY', 'HARDWARE', 'TEA STALL'],
  dev: ['किराना स्टोर', 'मिठाई भंडार', 'दवाखाना', 'चाय नाश्ता', 'वस्त्र भंडार', 'मोबाइल रिपेयर', 'पुस्तक भंडार', 'ज्वेलर्स', 'भोजनालय', 'हार्डवेयर', 'जनरल स्टोर', 'होटल', 'साड़ी सेंटर', 'पान भंडार', 'टेलर्स', 'डेयरी'],
  gur: ['ਕਰਿਆਨਾ ਸਟੋਰ', 'ਢਾਬਾ', 'ਮੈਡੀਕਲ ਸਟੋਰ', 'ਮਿਠਾਈ', 'ਕੱਪੜਾ', 'ਮੋਬਾਈਲ', 'ਹੋਟਲ', 'ਡੇਅਰੀ'],
  ben: ['মিষ্টান্ন ভাণ্ডার', 'বস্ত্রালয়', 'ঔষধালয়', 'হোটেল', 'মোবাইল', 'চা', 'জুয়েলার্স', 'বই ঘর'],
  tam: ['உணவகம்', 'மருந்தகம்', 'ஜவுளி', 'தேநீர்', 'மொபைல்', 'பேக்கரி', 'நகை கடை', 'ஹோட்டல்'],
  tel: ['హోటల్', 'మెడికల్', 'మొబైల్', 'టీ స్టాల్', 'వస్త్రాలయం', 'జ్యూయలర్స్', 'కిరాణా', 'బేకరీ'],
  kan: ['ಹೋಟೆಲ್', 'ಮೆಡಿಕಲ್', 'ಮೊಬೈಲ್', 'ಬೇಕರಿ', 'ಜ್ಯುವೆಲ್ಲರ್ಸ್', 'ದರ್ಶಿನಿ', 'ಪ್ರಾವಿಷನ್ ಸ್ಟೋರ್', 'ಟೈಲರ್ಸ್'],
  mal: ['ഹോട്ടൽ', 'ബേക്കറി', 'മെഡിക്കൽസ്', 'ജ്വല്ലറി', 'ചായക്കട', 'ടെക്സ്റ്റൈൽസ്', 'മൊബൈൽ', 'സ്റ്റോർ'],
  guj: ['કરિયાણા સ્ટોર', 'ફરસાણ', 'મેડિકલ', 'હોટલ', 'મોબાઇલ', 'જ્વેલર્સ', 'ચા', 'વસ્ત્ર ભંડાર'],
  ori: ['ହୋଟେଲ', 'ମିଠା ଦୋକାନ', 'ମେଡିକାଲ', 'ମୋବାଇଲ', 'ଚା ଦୋକାନ', 'ବସ୍ତ୍ରାଳୟ'],
};
const SIGNF = { dev: FONT.dev, gur: FONT.gur, eng: 'Barlow, Arial, sans-serif' };
const BOARD = [['#b3261e', '#ffe9a8'], ['#14508c', '#ffffff'], ['#f2c21c', '#8c1712'], ['#1c7a43', '#ffffff'], ['#f5f3ea', '#b3261e'], ['#5b2a7a', '#ffe9a8'], ['#e2661c', '#ffffff'], ['#101418', '#f7d154']];
function signs(T, words, font) {
  for (let k = 0; k < 16; k++) { const x = (k % 2) / 2, y = Math.floor(k / 2) / 8, [bg, fg] = BOARD[(k * 5 + words.length) % 8], g = T.g; T.rect(x, y, 0.5, 0.125, bg); T.lit(x, y, 0.5, 0.125, '#8c8c8c'); g.save(); g.beginPath(); g.rect(x, y, 0.5, 0.125); g.clip(); g.strokeStyle = fg; g.lineWidth = 0.004; g.strokeRect(x + 0.007, y + 0.007, 0.486, 0.111); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.scale(1 / 512, 1 / 512); g.font = `700 34px ${font}`; g.fillText(words[k % words.length], (x + 0.25) * 512, (y + 0.066) * 512, 236); g.restore(); }
}

const NAMES = [...Object.keys(WALLS), ...Object.keys(SURF), 'signs0', 'signs1', 'signs2', 'signs3'];
export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const SLOTS = ['eng', 'dev', null, null]; // which script sits in which sign layer
export const signLayer = (script) => { const i = SLOTS.indexOf(script); return LAYER['signs' + (i < 0 ? 0 : i)]; };

let TEX = null, MAT = null, SIZE = 0, page = null;
const uMap = { value: null };
// Draws one layer into `page` (1 MB, used again for the next one). false: the canvas gave nothing back.
function drawLayer(n, P) {
  const S = P * 4, mkc = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); };
  const g = (drawLayer.g && drawLayer.S === S ? drawLayer.g : (drawLayer.g = mkc())), m = (drawLayer.m && drawLayer.S === S ? drawLayer.m : (drawLayer.m = mkc())); drawLayer.S = S;
  const i = LAYER[n], r = rng(i * 977 + 13);
  g.setTransform(1, 0, 0, 1, 0, 0); m.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#888'; g.fillRect(0, 0, S, S); m.fillStyle = '#000'; m.fillRect(0, 0, S, S);
  if (WALLS[n]) for (let c = 0; c < 4; c++) for (let v = 0; v < 4; v++) { // row 0 of the array is the bottom row
    for (const q of [g, m]) { q.save(); q.setTransform(P, 0, 0, P, c * P, (3 - v) * P); q.beginPath(); q.rect(0, 0, 1, 1); q.clip(); } WALLS[n](mk(g, m, r), c, v); g.restore(); m.restore();
  } else { for (const q of [g, m]) q.setTransform(S, 0, 0, S, 0, 0); if (SURF[n]) SURF[n](mk(g, m, r)); else { const k = SLOTS[+n.at(-1)]; if (k) signs(mk(g, m, r), WORDS[k], SIGNF[k] || 'sans-serif'); } }
  const a = g.getImageData(0, 0, S, S).data, b = m.getImageData(0, 0, S, S).data; if (!page || page.length !== S * S * 4) page = new Uint8Array(S * S * 4); const data = page; // canvas rows run down, texture rows run up
  if (!a || !b || !a[3]) { drawLayer.g = drawLayer.m = null; return false; } for (let y = 0; y < S; y++) { const src = (S - 1 - y) * S * 4, dst = y * S * 4; for (let x = 0; x < S * 4; x += 4) { data[dst + x] = Math.max(4, a[src + x]); data[dst + x + 1] = Math.max(4, a[src + x + 1]); data[dst + x + 2] = Math.max(4, a[src + x + 2]); /* never quite 0: 0 means not there */ data[dst + x + 3] = b[src + x]; } }
  return true;
}
// The sheet of all walls is the largest picture of the game (45 layers of 1 MB). In one piece it did not arrive on an iPad that
// was short of memory, and every house stood there black (31 Dec 2026). So it goes to the graphics card layer by layer, no copy
// stays in memory, `ask` reads back whether each layer is there, and `careFacades` draws a missing one again while driving.
let R = null, G = null; // the renderer; what belongs to the sheet on the card
function makeSheet(S, soft) {
  const gl = R.getContext(), n = NAMES.length, T = new THREE.DataArrayTexture(null, S, S, n); T.colorSpace = THREE.SRGBColorSpace; // version 0: three only binds it
  if (G) { gl.deleteTexture(G.tex); TEX.dispose(); } while (gl.getError()) { /* old ones */ }
  const tex = gl.createTexture(), A = gl.TEXTURE_2D_ARRAY, ext = R.extensions.get('EXT_texture_filter_anisotropic'); R.state.bindTexture(A, tex);
  gl.texStorage3D(A, Math.log2(S) + 1, gl.SRGB8_ALPHA8, S, S, n); const ok = !gl.getError();
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR]]) gl.texParameteri(A, k, v);
  if (ext) gl.texParameterf(A, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(soft ? 2 : 4, R.capabilities.getMaxAnisotropy()));
  R.properties.get(T).__webglTexture = tex; TEX = T; SIZE = S; uMap.value = T;
  G = { tex, soft, eye: G ? G.eye : gl.createFramebuffer(), buf: G ? G.buf : null, want: new Set(), todo: [], tries: 0, wait: 3, sync: null }; return ok;
}
function send(n) { // draws a layer and takes it to the card
  const gl = R.getContext(), S = SIZE; G.want.add(n); if (!drawLayer(n, S / 4) && !drawLayer(n, S / 4)) return;
  R.state.bindTexture(gl.TEXTURE_2D_ARRAY, G.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, LAYER[n], S, S, 1, gl.RGBA, gl.UNSIGNED_BYTE, page);
}
function seal() { const gl = R.getContext(); R.state.bindTexture(gl.TEXTURE_2D_ARRAY, G.tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); page = drawLayer.g = drawLayer.m = null; }
// The last mip level is one dot a layer, the mean of all of it: 0 when the layer or its small pictures did not arrive.
function ask(to) {
  const gl = R.getContext(), F = gl.READ_FRAMEBUFFER, old = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), last = Math.log2(SIZE); let ok = true; gl.bindFramebuffer(F, G.eye);
  for (let i = 0; i < NAMES.length; i++) { gl.framebufferTextureLayer(F, gl.COLOR_ATTACHMENT0, G.tex, last, i); if (!i && gl.checkFramebufferStatus(F) !== gl.FRAMEBUFFER_COMPLETE) { ok = false; break; } /* cannot be read here: no false alarm */ if (to) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); to.set(dot, i * 4); } else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, i * 4); }
  gl.bindFramebuffer(F, old); return ok;
}
const dot = new Uint8Array(4), seen = new Uint8Array(NAMES.length * 4), gone = () => [...G.want].filter((n) => { const i = LAYER[n] * 4; return seen[i] + seen[i + 1] + seen[i + 2] < 6; });
// Draws the array once (about half a second, on the loading screen). lite: half the size on phones and Low.
// scripts: the regional scripts of the route, for the shop boards. Without a renderer it only keeps what is there.
export function prepareFacades({ lite = false, scripts = [], renderer = null } = {}) {
  if (renderer) R = renderer; if (!R || !R.getContext || !renderer && TEX) return TEX;
  const S = lite ? 256 : 512, want = [...new Set(scripts)].filter((k) => WORDS[k] && k !== 'dev' && k !== 'eng').slice(0, 2), redo = new Set();
  want.forEach((k) => { if (SLOTS.includes(k)) return; const free = [2, 3].find((i) => !want.includes(SLOTS[i])); SLOTS[free] = k; redo.add('signs' + free); });
  if (!TEX || SIZE !== S) { makeSheet(S, lite) || makeSheet(S / 2, lite); NAMES.forEach((n) => redo.add(n)); }
  for (let list = [...redo], k = 0; list.length && k < 3; k++) { list.forEach(send); seal(); if (!ask(seen)) break; list = gone(); if (list.length) console.info('Walls: ' + list.length + ' layers did not arrive, sent again'); }
  G.todo = []; G.tries = 0; G.wait = 3; return TEX;
}
// Every picture while driving: now and then it looks whether the walls are still on the card (without waiting for the answer)
// and brings back what is missing, one layer a picture; when that fails again and again, in half the size.
export function careFacades(dt) {
  if (!G) return; const gl = R.getContext();
  if (G.todo.length) { send(G.todo.pop()); if (!G.todo.length) { seal(); G.wait = 1; } return; }
  if (G.sync) { if (gl.getSyncParameter(G.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return; gl.deleteSync(G.sync); G.sync = null; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, G.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, seen); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const list = gone(); G.wait = 20; if (!list.length) { G.tries = 0; return; }
    if (++G.tries > 5) { G.wait = 1e9; return; } if (G.tries === 3 && SIZE > 256) { /* half the size from now on */ const all = [...G.want]; makeSheet(SIZE / 2, G.soft); G.todo = all; G.tries = 3; } else G.todo = list; return; }
  if ((G.wait -= dt) > 0) return;
  if (!G.buf) { G.buf = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, G.buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, seen.length, gl.STREAM_READ); } else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, G.buf);
  const ok = ask(null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); if (!ok) { G.wait = 1e9; return; } G.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
}
// Vertex data: aCol = paint; uv = bays and storeys (walls) or repeats (surfaces); aF = layer, building number 0-250 (-1: plain repeat)
export function facadeMat() {
  if (MAT) return MAT;
  MAT = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  MAT.onBeforeCompile = (sh, renderer) => {
    if (!TEX) prepareFacades({ renderer }); // a page without a World
    sh.uniforms.uFac = uMap; sh.uniforms.uRelief = FXU.relief;
    sh.vertexShader = 'attribute vec2 aF; attribute vec3 aCol; varying vec2 vF; varying vec2 vFu; varying vec3 vPaint;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vF = aF; vFu = uv; vPaint = aCol;');
    sh.fragmentShader = `uniform float uRelief; uniform highp sampler2DArray uFac; varying vec2 vF; varying vec2 vFu; varying vec3 vPaint; float fcGlass = 0.0; vec3 fcLit = vec3(0.0);
float fcH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n` + sh.fragmentShader.replace('#include <map_fragment>', `
  { float lay = floor(vF.x + 0.5), num = floor(vF.y + 0.5); vec2 dx = dFdx(vFu), dy = dFdy(vFu), tuv = vFu; float h = 0.0;
    if (num >= 0.0) { vec2 c = floor(vFu), f = clamp(vFu - c, 0.004, 0.996);
      tuv = (vec2(floor(fcH(vec2(c.x + 7.0, num * 3.0 + 1.0)) * 3.999), floor(fcH(vec2(c.x + num * 5.0, c.y * 3.0 + num)) * 3.999)) + f) * 0.25; dx *= 0.25; dy *= 0.25; h = fcH(vec2(c.x * 1.7 + num, c.y * 2.3 + lay)); }
    vec4 t = textureGrad(uFac, vec3(tuv, lay), dx, dy); bool gone = t.r + t.g + t.b < 0.0006; /* no picture there (see careFacades): plain painted wall, never a black house */ if (gone) t = vec4(vec3(0.62), 0.0);
    // glass stands back in the wall: look for it where the line of sight meets that depth, and show the reveal in between
    float nr = uRelief * (1.0 - smoothstep(45.0, 90.0, length(vViewPosition)));
    if (num >= 0.0 && nr > 0.01 && !gone) { vec3 q0 = -dFdx(vViewPosition), q1 = -dFdy(vViewPosition), fn = normalize(vNormal); vec2 s0 = dFdx(vFu), s1 = dFdy(vFu); vec3 c1 = cross(q1, fn), c0 = cross(fn, q0), Tu = c1 * s0.x + c0 * s1.x, Tv = c1 * s0.y + c0 * s1.y; float dt = dot(q0, c1);
      if (abs(dt) > 1e-9) { Tu /= dt; Tv /= dt; vec3 vv = normalize(vViewPosition); vec2 of = vec2(dot(vv, Tu), dot(vv, Tv)) / max(dot(vv, fn), 0.3) * 0.17 * nr, c = floor(vFu), g1 = clamp(vFu - c - of, 0.004, 0.996), cell = tuv * 4.0 - clamp(vFu - c, 0.004, 0.996);
        vec4 tb = textureGrad(uFac, vec3((cell + g1) * 0.25, lay), dx, dy); float top = textureGrad(uFac, vec3((cell + clamp(g1 + vec2(0.0, 0.045), 0.004, 0.996)) * 0.25, lay), dx, dy).a;
        float gb = smoothstep(0.35, 0.65, tb.a), ga = smoothstep(0.35, 0.65, t.a); vec4 rev = vec4(vec3(0.46), 0.0);
        t = mix(mix(t, rev, ga), vec4(tb.rgb * mix(0.62, 1.0, smoothstep(0.3, 0.7, top)), tb.a), gb * max(ga, step(0.5, ga))); } }
    float mx = max(t.r, max(t.g, t.b)), sat = (mx - min(t.r, min(t.g, t.b))) / max(mx, 0.02), own = smoothstep(0.12, 0.34, sat), lum = dot(vPaint, vec3(0.3, 0.6, 0.1));
    diffuseColor.rgb = t.rgb * mix(vPaint, vec3(0.55 + 0.5 * lum), own);
    fcGlass = num >= 0.0 ? t.a : 0.0;
    // at night about half the windows are lit: warm bulbs, white tube lights, a few blue televisions; shop boards glow evenly
    float on = num < 0.0 ? t.a : t.a * step(0.52, h); vec3 lamp = h > 0.95 ? vec3(0.35, 0.5, 0.8) : h > 0.76 ? vec3(0.78, 0.86, 0.82) : vec3(1.0, 0.68, 0.34);
    fcLit = on * (num < 0.0 ? t.rgb * 1.3 : lamp * (0.45 + 0.55 * fract(h * 37.0))); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= fcLit;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.16, fcGlass);');
  };
  MAT.customProgramCacheKey = () => 'facade3';
  weather(MAT, { k: 0.75, scale: 0.4, bump: 0.6 });
  NIGHT.extra.add(MAT); return MAT;
}
