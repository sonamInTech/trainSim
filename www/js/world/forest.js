// Forests by place: which trees stand together where, how thickly, and whether they grew wild or were planted in rows.
// Stands lie on a fixed grid along the line, so they run on seamlessly from one piece of the world to the next.
import { clamp, smooth, noise2, hash2 } from '../lib/util.js';
import { biomeWeightsAt, dominantRegionAt } from './route.js';
import { fieldAt } from './nature.js';
import { townMapAt, TREES, SHRUB } from './townMap.js';

// cover: share of the land under forest. stands: [weight, gap in metres, mix, planted in rows?, undergrowth 0..1]
const FORESTS = {
  // Western Ghats: evergreen jungle in the wet folds, teak and bamboo on the drier slopes
  ghats: { cover: 0.86, stands: [[3.6, 6.4, { jungle: 4, forest: 3, jamun: 1.6, giant: 0.35, semal: 0.3, bamboo: 1, areca: 0.5, snag: 0.08 }, 0, 0.95], [2.4, 6.2, { teak: 4, forest: 2, siris: 0.7, semal: 0.4, bamboo: 1.4, palash: 0.3 }, 0, 0.75], [1, 5.4, { bamboo: 3, forest: 1 }, 0, 0.6]] },
  // Konkan: laterite forest, cashew and mango orchards, areca and coconut gardens in the hollows
  konkan: { cover: 0.78, stands: [[3.4, 6.3, { jungle: 2.5, forest: 3, jamun: 1.2, siris: 0.4, semal: 0.3, giant: 0.15, teak: 1, bamboo: 1, palm: 0.6 }, 0, 0.92], [1.6, 7.4, { mango: 1 }, 1, 0.15], [1.3, 4.6, { areca: 4, palm: 1.4, banana: 0.5 }, 0, 0.3]] },
  // Kerala: rubber estates, coconut and areca gardens, rainforest on the hills
  kerala: { cover: 0.74, stands: [[2.2, 5.2, { rubber: 1 }, 1, 0.3], [2.6, 6.4, { jungle: 4, forest: 2, jamun: 1.2, giant: 0.3, siris: 0.4, areca: 1, bamboo: 1 }, 0, 0.95], [2, 5.6, { palm: 4, areca: 2, banana: 1 }, 0, 0.4]] },
  // Assam: tall semi-evergreen forest, sal, bamboo brakes
  assam: { cover: 0.72, stands: [[3, 6.5, { jungle: 4, forest: 2, giant: 0.35, jamun: 0.8, semal: 0.5, bamboo: 1.2, areca: 0.4 }, 0, 0.95], [1.6, 6.2, { sal: 5, forest: 1 }, 0, 0.5], [1.6, 5, { bamboo: 4, banana: 0.5, areca: 0.6 }, 0, 0.4]] },
  // Bengal: red-soil sal woods and village groves of palmyra, mango and bamboo
  bengal: { cover: 0.4, stands: [[2.4, 6, { sal: 6, palash: 0.6 }, 0, 0.5], [2, 7, { mango: 2, jamun: 1, siris: 0.7, palmyra: 1.6, bamboo: 2, areca: 1.5, banana: 0.5 }, 0, 0.7]] },
  // Shivalik foothills: sal, with sheesham along the stream beds and chir pine on the ridges
  foothill: { cover: 0.74, stands: [[4, 6.2, { sal: 6, forest: 1, semal: 0.5, jamun: 0.6 }, 0, 0.75], [1.6, 7, { sheesham: 4, babool: 0.8 }, 0, 0.4], [1.6, 6.6, { chir: 1 }, 0, 0.12]] },
  // Himalaya: chir pine low down, oak and rhododendron, deodar higher up
  himalaya: { cover: 0.7, stands: [[2.4, 6.4, { chir: 6, rhodo: 0.6 }, 0, 0.15], [1.4, 6, { oak: 4, rhodo: 2.4, pine: 1 }, 0, 0.5], [3, 6, { pine: 5, snowpine: 1, rhodo: 0.3 }, 0, 0.2]] },
  // Chota Nagpur: sal forest with flame-of-the-forest and mahua
  coalbelt: { cover: 0.6, stands: [[4, 6.2, { sal: 6, palash: 1 }, 0, 0.45], [1.4, 8, { palash: 3, mango: 1, babool: 1 }, 0, 0.5]] },
  // Deccan: open dry teak forest and thorn scrub
  deccan: { cover: 0.42, stands: [[2.6, 6.8, { teak: 4, palash: 1, siris: 0.5, neem: 0.8 }, 0, 0.5], [1.8, 8.6, { babool: 3, neem: 1, palash: 0.6 }, 0, 0.6]] },
  // the two coasts: casuarina shelter belts on the sand, palmyra stands inland
  coastal_tn: { cover: 0.46, stands: [[2, 4.6, { casuarina: 1 }, 1, 0.05], [2, 8.4, { palmyra: 5, neem: 1, babool: 1 }, 0, 0.5]] },
  coastal_ap: { cover: 0.46, stands: [[1.6, 4.6, { casuarina: 1 }, 1, 0.05], [1.6, 7.6, { mango: 1 }, 1, 0.1], [2, 8, { palmyra: 5, neem: 1 }, 0, 0.5]] },
  // Aravalli thorn forest: low, open, grey-green
  rajasthan: { cover: 0.3, stands: [[1, 8.8, { babool: 4, khejri: 3, palash: 0.3 }, 0, 0.9]] },
  // the plains are farmed: woods are plantations on fields out of the plough, in rows
  punjab: { fields: true, stands: [[2.4, 5, { tall: 1 }, 1, 0], [1.4, 6.2, { sheesham: 1 }, 1, 0.1]] },
  gangetic: { fields: true, stands: [[2.4, 9, { mango: 1 }, 1, 0], [1.6, 6.2, { sheesham: 1 }, 1, 0.1], [1.2, 5, { tall: 1 }, 1, 0], [1.4, 7.4, { mango: 2, jamun: 1, neem: 1, siris: 0.6, bamboo: 0.8 }, 0, 0.6]] },
};
// what grows below the trees: [kind, weight]
const WET = [['shrub', 5], ['thicket', 3.2], ['banana', 0.25], ['log', 0.7]], DRY = [['dryshrub', 4], ['shrub', 2], ['thicket', 0.5], ['log', 0.35]], COLD = [['shrub', 4], ['log', 0.8]];
const UNDER = { rajasthan: DRY, deccan: DRY, coalbelt: DRY, coastal_tn: DRY, himalaya: COLD };
const below = (reg, h) => { const L = UNDER[reg] || WET; let t = h * L.reduce((a, b) => a + b[1], 0); for (const [k, w] of L) { t -= w; if (t < 0) return k; } return 'shrub'; };
const weights = (route, region, s) => (route?.biomes?.length ? biomeWeightsAt(route, s) : { [region]: 1 });
// every kind of tree the forests of a region have
export const forestKinds = (reg) => [...(FORESTS[reg]?.stands || []).flatMap((s) => Object.keys(s[2])), ...(UNDER[reg] || WET).map((u) => u[0])];
// how much of a forest stands at (s, d): 0 open land .. 1 inside it
export function forestAt(route, region, s, d) {
  if (route && route.land) return route.land.woods(s, d); // real land: what the satellite saw
  const town = route && townMapAt(route, s); if (town) return Math.min(1, town.share(TREES, s, d, 14) * 1.25 + town.share(SHRUB, s, d, 14) * 0.3); // round a station: the woods seen from space
  const film = route && route._film; if (film && film.at(s)) return Math.min(1, film.share(TREES, s, d, 22) * 1.2 + film.share(SHRUB, s, d, 22) * 0.35);
  let cover = 0; const w = weights(route, region, s); for (const k in w) cover += w[k] * (FORESTS[k]?.cover || 0);
  if (cover < 0.02) return 0;
  const n = noise2(s / 210 + 11.3, d / 130 - 4.7) * 0.66 + noise2(s / 64 + 2.1, d / 46 + 8.9) * 0.34, th = (0.5 - cover) * 0.95;
  return smooth(th - 0.05, th + 0.09, n) * smooth(0.02, 0.2, cover);
}
// Calls plant(kind, s, d, size, yaw, near) for every forest tree of the stretch. Trees near the line are real ones;
// those further in are seen behind them and are drawn as light stand-ins only.
// Snow lies on the firs only high above the line, more and more of them the higher one looks; the real lines have no snow on the ground at all
export const SNOW = [120, 190]; // metres above the line where the ground turns white; above it no tree grows
export const snowy = (route, rel, h) => !(route && route.land) && rel > SNOW[0] - 15 + 50 * h;
export function* forestGen(ground, region, s0, s1, avoid, density, plant) {
  const route = ground.route, P = {}, NEAR = 38, FAR = 116, q = clamp(0.5 + 0.5 * density, 0.6, 1.1); let steps = 0;
  const regs = new Set(); for (const s of [s0, (s0 + s1) / 2, s1]) for (const k in weights(route, region, s)) regs.add(k);
  for (const reg of regs) {
    const F = FORESTS[route.land && reg === 'punjab' ? 'gangetic' : reg]; if (!F) continue; const total = F.stands.reduce((a, b) => a + b[0], 0);
    for (const [si, [, gap0, mix, rows, under]] of F.stands.entries()) {
      const gap = gap0 / Math.sqrt(q), kinds = Object.keys(mix), sum = kinds.reduce((a, k) => a + mix[k], 0), n = Math.ceil(FAR / gap);
      const lo = F.stands.slice(0, si).reduce((a, b) => a + b[0], 0) / total, hi = lo + F.stands[si][0] / total;
      for (let i = Math.ceil(s0 / gap); i * gap < s1; i++) for (let j = -n; j <= n; j++) {
        if (++steps > 320) { steps = 0; yield; }
        const h = hash2(i * 7 + si * 131, j * 13 + reg.length * 71), h2 = hash2(i * 17 + 5, j * 3 + si * 57), h3 = hash2(j * 29 + 3, i * 5 + si), jit = rows ? 0.12 : 0.82;
        const s = (i + (h - 0.5) * jit) * gap, d = (j + (h2 - 0.5) * jit) * gap, ad = Math.abs(d); if (ad < 14.5 && !(route.tunnels || []).some((t) => s > t.s0 + 10 && s < t.s1 - 10) || ad > FAR || s < s0 || s >= s1) continue; // the wood runs on over a tunnel
        if (regs.size > 1 && dominantRegionAt(route, s + (h3 - 0.5) * 500) !== reg) continue; // one region's forest thins into the next
        // which stand rules this spot: broad patches
        let pick; if (F.fields && !route.land) { const f = fieldAt(reg, s, d); if (!f || f.crop !== 5 || ad < f.d0 + 2 || ad > f.d1 - 2 || s < f.s0 + 2 || s > f.s1 - 2) continue; pick = hash2(Math.round(f.s0), Math.round(f.d0) * f.side); if (hash2(Math.round(f.d0), Math.round(f.s0)) > 0.6) continue; }
        else { steps += 4; pick = clamp(0.5 + 0.78 * noise2(s / 170 + 31.7, d / 110 + 5.3), 0, 0.999); if (forestAt(route, region, s, d) < 0.35 + 0.4 * h3) continue; }
        if (pick < lo || pick >= hi) continue; steps += 12; if (avoid(s, d)) continue;
        steps += 24; let rel = 0;
        if (reg === 'himalaya') { route && ground.path.at(s, P); rel = ground.height(s, d) - P.y; if (rel > SNOW[1]) continue; }
        let t = hash2(i * 3 + 11, j * 19 + si) * sum, kind = kinds[0]; for (const k of kinds) { t -= mix[k]; if (t < 0) { kind = k; break; } }
        if (kind === 'snowpine' || (kind === 'pine' && rel > 34)) kind = snowy(route, rel, h3) ? 'snowpine' : 'pine';
        const edge = smooth(0.35, 0.8, forestAt(route, region, s, d)); // lower at the margin of the wood
        const size = rows ? 0.92 + h3 * 0.16 : (0.72 + h3 * 0.55) * (F.fields && !route.land ? 1 : 0.8 + 0.2 * edge);
        plant(kind, s, d, size, rows ? h * 0.6 : h * 6.283, ad < NEAR);
        if (under && ad < NEAR && hash2(i * 23, j * 31 + 7) < under * q) plant(reg === 'rajasthan' ? 'dryshrub' : below(reg, hash2(i * 41 + 3, j * 11 + si)), s + (h2 - 0.5) * gap * 0.9, d + (h - 0.5) * gap * 0.9, 0.8 + h3 * 0.8, h2 * 6.283, true);
      }
      yield;
    }
  }
}
// trees of the woods beyond, drawn from the same stands
export function farMix(reg, real) { const F = FORESTS[reg]; if (!F || (F.fields && !real)) return null; const out = []; for (const [w, , mix] of F.stands) { const sum = Object.values(mix).reduce((a, b) => a + b, 0); for (const k in mix) out.push([k, w * mix[k] / sum]); } const t = out.reduce((a, b) => a + b[1], 0); return (x) => { x *= t; for (const [k, w] of out) { x -= w; if (x < 0) return k; } return out[0][0]; }; }
