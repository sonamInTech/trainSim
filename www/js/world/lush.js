// How green India is. The satellite pictures were taken in the dry months; the game shows the land after the rains: grass on what was bare,
// green shoots on part of the fields, scrub on the hills. One table, asked for by the ground (seen from space, painted and round the towns),
// by the plants on it and by the far hills, so that all of them agree.
//   GREEN[region] = [share of open ground under grass, red, green, blue of that grass at brightness 1 (linear), how thick bushes and ferns stand]
import { clamp, lerp, smooth, noise2 } from '../lib/util.js';
import { biomeWeightsAt } from './route.js';

export const GREEN = {
  kerala: [0.96, 0.66, 1.25, 0.32, 1.5], assam: [0.95, 0.68, 1.24, 0.34, 1.35], bengal: [0.88, 0.76, 1.2, 0.36, 1.0], konkan: [0.92, 0.7, 1.23, 0.32, 1.35], ghats: [0.93, 0.68, 1.23, 0.33, 1.5],
  foothill: [0.86, 0.74, 1.2, 0.4, 1.0], himalaya: [0.6, 0.8, 1.16, 0.5, 0.55], coastal_ap: [0.8, 0.8, 1.18, 0.36, 0.75], coastal_tn: [0.7, 0.86, 1.15, 0.38, 0.6], deccan: [0.68, 0.86, 1.15, 0.38, 0.5],
  coalbelt: [0.62, 0.84, 1.15, 0.4, 0.5], gangetic: [0.78, 0.82, 1.17, 0.36, 0.6], punjab: [0.72, 0.84, 1.16, 0.37, 0.5], rajasthan: [0.36, 0.98, 1.09, 0.46, 0.26], grand: [0.75, 0.82, 1.17, 0.36, 0.6],
};
// the same mixed along the line: o = the five numbers at chainage s
export function greenAt(route, s, o = [0, 0, 0, 0, 0]) { const w = biomeWeightsAt(route, s); o.fill(0); for (const k in w) { const g = GREEN[k] || GREEN.gangetic; for (let i = 0; i < 5; i++) o[i] += g[i] * w[k]; } return o; }
// how much of a kind of land cover (ESA classes, see real.js) turns green: woods, scrub, grass, fields, built, bare, -, water
const KEEP = [0.8, 1, 1, 1, 0.72, 0.4, 0.62, 0, 0, 1, 0.8, 0.8];
export const share = (cover, G, x, z) => { const k = G[0] * (KEEP[cover] ?? 0.8); return cover === 4 ? k * (0.35 + 0.75 * smooth(-0.35, 0.25, noise2(x / 95, z / 80))) : cover === 6 || cover === 5 ? k * (0.55 + 0.55 * smooth(-0.3, 0.3, noise2(x / 60, z / 60))) : k; };
const DEC = new Float32Array(256); for (let i = 0; i < 256; i++) DEC[i] = (i / 255) ** 2 * 0.4;
const enc = (v) => Math.min(255, Math.round(Math.sqrt(v / 0.4) * 255));
// one dot of a satellite picture (bytes, square root of the light) grown over by share k. What is green already only becomes a little
// deeper; snow, cloud and water keep their colour (k = 0 for water). The light and dark of the picture stay, so fields and paths can still be told apart.
// bank = 1: the railway's own strip, where the picture shows ballast, dust and shadows: plain grass there
export function greenDot(d, i, k, G, bank = 0) {
  const r = DEC[d[i]], g = DEC[d[i + 1]], b = DEC[d[i + 2]], l = 0.3 * r + 0.59 * g + 0.11 * b, grey = Math.max(r, g, b) - Math.min(r, g, b) < 0.12 * l; if (k <= 0 && bank <= 0) return;
  if (grey) k *= 1 - 0.7 * smooth(0.19, 0.27, l); k *= 1 - smooth(0.28, 0.36, l); const has = smooth(0.02, 0.35, (g - r) / l); let t = lerp(clamp(0.078 + 0.95 * (l - 0.1), 0.042, 0.14), Math.min(0.13, 0.012 + 1.12 * l), 0.7 * has); k *= lerp(1, 0.75, has);
  if (bank > 0) { k = lerp(k, 0.94 * Math.min(1, G[0] * 1.1), bank); t = lerp(t, 0.07 + 0.25 * Math.min(l, 0.16), bank); }
  if (l < 0.03) { const dark = 1 - smooth(0.004, 0.03, l); k = Math.max(k, 0.85 * dark); t = Math.max(t, 0.07 * dark); } // land is never black: a deep shadow, or a hole in the picture
  d[i] = enc(lerp(r, t * G[1], k)); d[i + 1] = enc(lerp(g, t * G[2], k)); d[i + 2] = enc(lerp(b, t * G[3], k));
}
