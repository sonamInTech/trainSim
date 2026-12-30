// The air over the railway, worked out on the CPU: how sunlight is scattered on its way (Rayleigh, haze, ozone, light scattered more
// than once) for the height of the sun at this moment. One small table, the brightness of the whole sky, comes out of it, and everything
// that is light asks it: the dome, the fog, the fill light, the colour of the sun and the environment map. So the glow of the evening,
// the blue hour and the light on a train always belong together. Method: S. Hillaire, "A Scalable and Production Ready Sky and
// Atmosphere Rendering Technique" (2020); coefficients after Bruneton (2008, 2017). Lengths in kilometres.
const RG = 6360, RT = 6460, HR = 8, HM = 1.2, BR = [5.802e-3, 13.558e-3, 33.1e-3], BM = 3.996e-3, BMA = 0.44e-3, BO = [0.65e-3, 1.881e-3, 0.085e-3];
const TW = 64, TH = 24, MW = 24, MH = 8, H = Math.sqrt(RT * RT - RG * RG), clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ozone = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15);

// optical depth of one haze (how many times the haze of a clear day): from a height towards an angle, out of the air
class Air {
  constructor(haze) { this.haze = haze; this.ready = false; }
  *build() {
    const T = this.T = new Float32Array(TW * TH * 3);
    for (let j = 0; j < TH; j++) { const rho = (j / (TH - 1)) * H, r = Math.sqrt(rho * rho + RG * RG), d0 = RT - r, d1 = rho + H;
      for (let i = 0; i < TW; i++) { const d = d0 + (i / (TW - 1)) * (d1 - d0), mu = d === 0 ? 1 : Math.max(-1, Math.min(1, (H * H - rho * rho - d * d) / (2 * r * d))); let a = 0, b = 0, c = 0; const N = 32;
        for (let k = 0; k < N; k++) { const u0 = k / N, u1 = (k + 1) / N, t0 = u0 * u0 * d, t1 = u1 * u1 * d, t = (t0 + t1) / 2, h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG), dt = t1 - t0; a += Math.exp(-h / HR) * dt; b += Math.exp(-h / HM) * dt; c += ozone(h) * dt; }
        for (let q = 0; q < 3; q++) T[(j * TW + i) * 3 + q] = Math.exp(-(BR[q] * a + (BM + BMA) * this.haze * b + BO[q] * c)); } yield; }
    // light that has been scattered more than once, the same in all directions: by height and height of the sun
    const M = this.M = new Float32Array(MW * MH * 3), o = [0, 0, 0], L = [0, 0, 0], F = [0, 0, 0], D = 20;
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) { const h = 0.02 + 60 * (j / (MH - 1)) ** 2, ms = this.sunMu(i); L.fill(0); F.fill(0);
      for (let k = 0; k < D; k++) { const y = 1 - (2 * k + 1) / D, az = k * 2.39996; this.march(h, y, Math.cos(az) * Math.sqrt(1 - y * y), ms, 10, o, F, L); }
      for (let q = 0; q < 3; q++) M[(j * MW + i) * 3 + q] = L[q] / D / Math.max(0.2, 1 - F[q] / D); if (i % 4 === 3) yield; }
    this.ready = true;
  }
  sunMu(i) { const x = i / (MW - 1) * 2 - 1; return Math.sign(x) * x * x; } // finest round the horizon
  // sunlight that arrives at height h with the sun at cosine mu; the earth stands in the way below the horizon
  sun(h, mu, out) {
    const r = RG + Math.max(0, h), rho = Math.sqrt(Math.max(0, r * r - RG * RG)), hor = -rho / r, up = clamp01((mu - hor + 0.0046) / 0.0092); if (up <= 0) { out[0] = out[1] = out[2] = 0; return; }
    const m = Math.max(mu, hor), d = Math.max(0, -r * m + Math.sqrt(Math.max(0, r * r * (m * m - 1) + RT * RT))), d0 = RT - r, d1 = rho + H, x = clamp01((d - d0) / Math.max(1e-6, d1 - d0)) * (TW - 1), y = clamp01(rho / H) * (TH - 1), i = Math.min(TW - 2, x | 0), j = Math.min(TH - 2, y | 0), fx = x - i, fy = y - j, T = this.T, a = (j * TW + i) * 3, b = a + TW * 3;
    for (let q = 0; q < 3; q++) out[q] = up * ((T[a + q] * (1 - fx) + T[a + 3 + q] * fx) * (1 - fy) + (T[b + q] * (1 - fx) + T[b + 3 + q] * fx) * fy);
  }
  more(h, mu, out) {
    const x = (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + 1) / 2 * (MW - 1), y = clamp01(Math.sqrt(Math.max(0, h - 0.02) / 60)) * (MH - 1), i = Math.min(MW - 2, x | 0), j = Math.min(MH - 2, y | 0), fx = x - i, fy = y - j, M = this.M, a = (j * MW + i) * 3, b = a + MW * 3;
    for (let q = 0; q < 3; q++) out[q] = (M[a + q] * (1 - fx) + M[a + 3 + q] * fx) * (1 - fy) + (M[b + q] * (1 - fx) + M[b + 3 + q] * fx) * fy;
  }
  // along a line of sight: dy its rise, dx its part towards the sun. With F and L: sums for the light scattered more than once
  march(h0, dy, dx, muS, N, out, F = null, L = null) {
    const r0 = RG + h0, sx = Math.sqrt(Math.max(0, 1 - muS * muS)), nu = dx * sx + dy * muS, S = TMP, W = TMP2, disc = r0 * r0 * (dy * dy - 1) + RG * RG, ground = dy < 0 && disc > 0, end = ground ? -r0 * dy - Math.sqrt(disc) : -r0 * dy + Math.sqrt(Math.max(0, r0 * r0 * (dy * dy - 1) + RT * RT));
    const pR = 0.0596831 * (1 + nu * nu), g = 0.78, g2 = g * g, pM = 0.1193662 * ((1 - g2) * (1 + nu * nu)) / ((2 + g2) * Math.pow(Math.max(1e-4, 1 + g2 - 2 * g * nu), 1.5)), iso = 0.0795775, hz = this.haze; let tr = 1, tg = 1, tb = 1, or = 0, og = 0, ob = 0;
    for (let k = 0; k < N; k++) { const u0 = k / N, u1 = (k + 1) / N, t0 = u0 * u0 * end, t1 = u1 * u1 * end, dt = t1 - t0, t = (t0 + t1) / 2, r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * dy), h = Math.max(0, r - RG), eR = Math.exp(-h / HR), eM = Math.exp(-h / HM) * hz, oz = ozone(h), mu = (r0 * muS + t * nu) / r;
      this.sun(h, mu, S); if (F) W[0] = W[1] = W[2] = 0; else this.more(h, mu, W);
      for (let q = 0; q < 3; q++) { const sR = BR[q] * eR, sM = BM * eM, ext = sR + (BM + BMA) * eM + BO[q] * oz, tq = q === 0 ? tr : q === 1 ? tg : tb, e = Math.exp(-ext * dt), k2 = ext > 1e-9 ? (1 - e) / ext : dt, l = F ? (sR + sM) * iso * S[q] : (sR * pR + sM * pM) * S[q] + (sR + sM) * W[q]; if (F) F[q] += tq * (sR + sM) * k2; if (q === 0) { or += tq * l * k2; tr *= e; } else if (q === 1) { og += tq * l * k2; tg *= e; } else { ob += tq * l * k2; tb *= e; } } }
    if (ground && F) { this.sun(0, muS, S); const k = 0.25 / Math.PI * Math.max(0, muS); or += tr * S[0] * k; og += tg * S[1] * k; ob += tb * S[2] * k; }
    out[0] = or; out[1] = og; out[2] = ob; if (L) { L[0] += or; L[1] += og; L[2] += ob; }
  }
}
const TMP = [0, 0, 0], TMP2 = [0, 0, 0], AIRS = new Map();
function* airGen(haze) { const k = Math.round(Math.log2(Math.max(0.5, haze)) * 4) / 4; let a = AIRS.get(k); if (!a || !a.ready) { a = new Air(2 ** k); yield* a.build(); if (AIRS.size > 7) AIRS.delete(AIRS.keys().next().value); AIRS.set(k, a); } return a; }
const airOf = (haze) => { const g = airGen(haze); for (;;) { const q = g.next(); if (q.done) return q.value; } };

// The table of the sky: across the angle from the sun round the compass (0 to 180 degrees), up the height over the horizon, both finest where
// the sky changes most. RGBA in floats; the dome reads it with one look (skyUv in sky.js does the same sums).
export const SW = 40, SH = 40;
export const skyAngle = (i) => Math.PI * (i / (SW - 1)) ** 1.5, skyRise = (j) => Math.sin(Math.PI / 2 * (j / (SH - 1)) ** 2);
const OUT = [0, 0, 0];
// fills data for the sine of the sun's height; yields so that a drive can do it a little at a time
export function* skyTable(data, sinS, haze) {
  const A = yield* airGen(haze); yield; const mu = Math.max(-0.45, Math.min(1, sinS));
  for (let j = 0; j < SH; j++) { const y = Math.max(0.0015, skyRise(j)), c = Math.sqrt(1 - y * y); for (let i = 0; i < SW; i++) { A.march(0.15, y, c * Math.cos(skyAngle(i)), mu, 18, OUT); const o = (j * SW + i) * 4; data[o] = OUT[0]; data[o + 1] = OUT[1]; data[o + 2] = OUT[2]; data[o + 3] = 1; } if (j % 5 === 4) yield; }
}
// reads the table: az = angle from the sun round the compass, y = sine of the height
export function skyRead(data, az, y, out) {
  const x = clamp01(Math.abs(az) / Math.PI) ** (1 / 1.5) * (SW - 1), v = Math.sqrt(Math.asin(clamp01(y)) / (Math.PI / 2)) * (SH - 1), i = Math.min(SW - 2, x | 0), j = Math.min(SH - 2, v | 0), fx = x - i, fy = v - j, a = (j * SW + i) * 4, b = a + SW * 4;
  for (let q = 0; q < 3; q++) out[q] = (data[a + q] * (1 - fx) + data[a + 4 + q] * fx) * (1 - fy) + (data[b + q] * (1 - fx) + data[b + 4 + q] * fx) * fy; return out;
}
// mean of the sky as a level roof sees it (weighted by the cosine)
export function skyMean(data, out) { out[0] = out[1] = out[2] = 0; let w = 0; for (let j = 0; j < 12; j++) { const y = (j + 0.5) / 12; for (let i = 0; i < 12; i++) { skyRead(data, Math.PI * (i + 0.5) / 12, y, TMP); for (let q = 0; q < 3; q++) out[q] += TMP[q] * y; w += y; } } for (let q = 0; q < 3; q++) out[q] /= w; return out; }
// colour and strength of the sunlight that comes through the air, h kilometres up (a cloud still stands in the sun when the land does not)
export function sunThrough(sinS, haze, h, out) { airOf(haze).sun(h, sinS, out); return out; }
