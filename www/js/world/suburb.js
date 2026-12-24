// The city beyond the old town: suburbs that follow the line for kilometres, built four or five blocks at a time ahead of
// the train. Seen from the carriage window: the backs of houses right up to the railway wall, hutments, godowns, a
// maidan, then the town road with its shops, more rows behind it and the skyline of the place. What stands here comes
// from the same city entry in cityStyles.js as the old town; flyovers and the raised road come from flyover.js.
import { THREE, rng, lerp, clamp } from '../lib/util.js';
import { coastalShoreDist } from './terrain.js';
import { dominantRegionAt } from './route.js';
import { Builder, buildHouse, KINDS, wl, L, C, pick } from './buildings.js';
import { cityLook, rollHouse, shrineOf } from './cityStyles.js';
import { SHRINES, CIVIC } from './landmarks.js';
import { signLayer, prepareFacades } from './facades.js';
import { frame, ribbon, groundPatch } from './city.js';
import { plantTrees, initTrees } from './nature.js';
import { treeTint } from './features.js';
import { cityDepth } from './cityPlan.js';
import { buildFlyover, buildRaised, cityR0, flyoverFoot, raisedPose, raisedFlat } from './flyover.js';
import { crowd, dressPerson, personKind, bodyFor, MODE } from './life.js';
import { nearWater } from './waterways.js';

export function* buildSuburb(world, part, roadMat) {
  const { zone: z } = part, st = z.st, P = world.path, F = frame(P, world.ground), r = rng(part.seed), g = new THREE.Group(), B = new Builder({ tile: world.lite ? 420 : 210 }), lite = world.lite;
  const region = world.region === 'grand' ? (st.region || dominantRegionAt(world.route, st.s)) : world.region; prepareFacades({ lite });
  const S = cityLook(st, region), signs = [signLayer('eng'), signLayer('dev'), signLayer(S.script), signLayer(S.script)], { s0, s1, cross } = part, sts = world.layout.stations, mid = (s0 + s1) / 2, R0 = cityR0(st);
  const t = mid > st.s ? (mid - z.c1) / Math.max(1, z.s1 - z.c1) : (z.c0 - mid) / Math.max(1, z.c0 - z.s0), last = Math.abs((mid > st.s ? z.s1 : z.s0) - (mid > st.s ? s1 : s0)) < 1 && !sts.some((o) => o !== st && (Math.abs(o.zone.s0 - s1) < 2 || Math.abs(o.zone.s1 - s0) < 2));
  const k = z.k, zone = t < 0.45 ? 'mid' : 'edge', depth = cityDepth(z, mid), land = (s, d) => coastalShoreDist(world.route, region, s, d, sts) < -46;
  const blocked = (s, d, m = 6) => (world.route.tunnels || []).some((q) => s > q.s0 - 30 && s < q.s1 + 30) || world.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + m + 12) || !land(s, d) || (Math.abs(d) > 20 && nearWater(world.ground, s, d, 8));
  const fly = cross.filter((c) => c[1]).map((c) => c[0]).filter((f) => f > s0 - 1 && f < s1 - 1), nearFly = (s, m) => z.flyovers.some((f) => Math.abs(s - f) < m), raised = z.elevated && s1 > z.elevated[0] && s0 < z.elevated[1] ? z.elevated : null;
  const walk = [], roads = [], peds = []; let built = 0; g.userData.walk = walk; g.userData.roads = roads;
  const stand = (s, d, y, toLine, scale = 1) => { const h = F.head(s), q = Math.sign(d) * (toLine ? -1 : 1), [x, zz] = F.xz(s, d), ad = Math.abs(d); B.lod = (ad < 78 ? 0 : ad < 150 ? 1 : 2) + (lite ? 1 : 0); return B.at(x, zz, y, Math.atan2(-q * Math.sin(h), q * Math.cos(h)), scale); };
  const levels = (s, d, w, dp) => { let a = 1e9, b = -1e9; for (const [u, v] of [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]]) { const y = F.y(s + u * w / 2, d + v * dp / 2); a = Math.min(a, y); b = Math.max(b, y); } return [a, b]; };
  for (const side of [-1, 1]) {
    const d0 = side < 0 ? 46 : R0; let reach = depth; while (reach > 30 && blocked(mid, side * reach)) reach -= 14; if (reach < 34) continue;
    const edge = side < 0 ? 0 : Math.max(world.net.rightEdge(s0), world.net.rightEdge(mid), world.net.rightEdge(s1)), main = reach > d0 + 8 && !blocked(s0, side * d0) && !blocked(s1, side * d0), streets = main ? [d0] : [];
    for (let d = d0 + 56 + r() * 10; main && d < reach - 24 && streets.length < (lite ? 1 : 3); d += 56 + r() * 10) streets.push(d);
    g.add(groundPatch(F, s0, s1, side, 12.5 + edge, Math.min(reach + 26, (streets.at(-1) || 20) + 60), S.ground, last && mid < st.s, last && mid > st.s, 0.3 + (S.green ?? 0.5) * 0.7)); yield;
    for (const d of streets) { const w = d === d0 && d < 50 ? 9 : 6.5, pts = []; for (let s = s0 - 2; s < s1 + 2; s += 8) pts.push([s, side * d]); pts.push([s1 + 2, side * d]); ribbon(F, pts, w, roadMat, g); if (d !== d0) roads.push([s0, s1, side * d, w]); walk.push([s0, s1, side * (d + w / 2 + 1.4)]); yield; }
    if (streets.length > 1) for (const [c, f] of cross) if (!f && c < s1 - 1) { ribbon(F, Array.from({ length: Math.ceil((streets.at(-1) - d0) / 8) + 1 }, (_, i) => [c, side * Math.min(streets.at(-1), d0 + i * 8)]), 6, roadMat, g); yield; }
    // one row of plots along a street or the railway wall. face 1: the row lies outward of base, -1: towards the line
    const row = function* (base, face, sa, sb, room, zn, kind, toLine, open = 0) {
      let s = sa; while (s < sb - 4.4) {
        let H = rollHouse(S, zn, r, { k: Math.max(k, 0.45), d: base }); if (kind && H.kind !== kind && r() < 0.82) H = rollHouse({ ...S, [zn]: { [kind]: 1 } }, zn, r, { k: Math.max(k, 0.5), d: base }); if (r() < open) H.kind = 'open';
        const left = sb - s; if (left < KINDS[H.kind][0]) { if (left < 4.4) break; Object.assign(H, { kind: 'row', front: S.f.row.flat ? 'flat' : Object.keys(S.f.row)[0], fl: Math.min(H.fl, 3), roof: null }); }
        const K = KINDS[H.kind]; let len = Math.min(left, K[0] + r() * (K[1] - K[0])); if (left - len < 4.4) len = Math.min(left, K[1] * 1.15); const dep = Math.min(24, room) * K[2] * (0.74 + r() * 0.26), sc = s + len / 2, dc = base + face * dep / 2, W = len - K[3]; s += len;
        if (nearFly(sc, W / 2 + 8.5) && dc < flyoverFoot(z, side) + 6) continue; if (blocked(sc, side * dc)) continue; if (dc < 45 && world.net.nearTrack(sc, side * dc) < dep / 2 + 7.5) continue;
        const [lo, hi] = levels(sc, side * dc, W, dep); if (hi - lo > 2.3) continue; stand(sc, side * dc, hi + 0.08, toLine); if (hi - lo > 0.35 && H.kind !== 'open') B.box(0, lo - hi - 0.6, 0, W + 0.1, hi - lo + 0.58, dep + 0.1, '#716e68');
        const c = new THREE.Color(H.col).multiplyScalar(0.8 + r() * 0.2); if (r() < 0.3) c.lerp(new THREE.Color('#fbf8f0'), 0.4); buildHouse(B, H.kind, W, dep, { ...H, col: c, r, S, signs, shop: H.shop }); if (++built % 5 === 0) yield;
      } };
    for (let q = 0; q < cross.length - 1; q++) {
      const a = cross[q][0], b = cross[q + 1][0], sa = a + (streets.length > 1 || cross[q][1] ? 4.6 : 1), sb = b - (streets.length > 1 || cross[q + 1][1] ? 4.6 : 1), sm = (sa + sb) / 2, thin = 0.06 + 0.3 * t * t; if (sb - sa < 12) continue;
      for (let i = 0; i < streets.length; i++) { const d = streets[i], nx = streets[i + 1], room = nx ? (nx - d) / 2 - 7.6 : 22, kind = r() < S.ind * 0.22 ? 'shed' : r() < 0.4 ? (() => { const v = wl(r, S[zone]); return ['open', 'frame', 'deco'].includes(v) || (v === 'tower' && d < S.towerFrom) ? null : v; })() : null;
        yield* row(d + 7.4, 1, sa, sb, room, i === 0 && t < 0.7 ? (t < 0.3 ? 'main' : 'core') : zone, i === 0 ? null : kind, true, thin); if (nx) yield* row(nx - 7.4, -1, sa, sb, room, zone, kind, false, thin);
        if (nx) for (let s = sa; s < sb; s += 5 + r() * 8) { const d2 = (d + nx) / 2 + (r() - 0.5) * 6; if (r() < 0.35 + (S.green ?? 0.5) * 0.5 && !nearFly(s, 7)) { const [x, zz] = F.xz(s, side * d2); B.trees.push([x, F.y(s, side * d2), zz, pick(r, S.garden), 0.45 + r() * 0.4]); } } }
      // between the railway and the town road: what the passenger sees first
      const inner = 15.5 + edge, outer = main ? d0 - 6.6 : Math.min(reach, 40), room = outer - inner; if (room < 7) continue;
      const busy = raised && side < 0 && b > raised[0] - 4 && a < raised[1] + 4, m = r(), slum = Object.values(S.edge).length && (S.edge.slum || 0) + (S.mid.slum || 0) > 1.2;
      const wide = room > 32, what = busy ? 'road' : nearFly(sm, 60) && r() < 0.5 ? 'green' : m < (slum ? 0.2 : 0.03) ? 'slum' : m < 0.2 + S.ind * 0.14 ? 'yard' : m < (wide ? 0.88 : 0.68) - 0.2 * t ? 'backs' : m < (wide ? 0.9 : 0.78) ? 'maidan' : 'green';
      const wallCol = pick(r, ['#c9c0ae', '#b7a894', '#d8d2c2', '#a8948a']); // the railway boundary wall, with gaps where people have made their own way through
      for (let s = sa - 4; s < sb + 4; s += 9.8) if (what !== 'slum' && r() < 0.8 && !blocked(s, side * inner) && !nearFly(s, 3) && world.net.nearTrack(s, side * (inner - 2)) > 6) { stand(s, side * (inner - 2), F.y(s, side * (inner - 2)), true); B.box(0, -0.7, 0, 9.85, 2.4, 0.22, wallCol, r() < 0.4 ? L.brickwall : L.plain); B.box(0, 1.7, 0, 9.9, 0.1, 0.34, '#8f8a80'); }
      if (what === 'slum' || what === 'yard' || what === 'backs') { const rm = Math.min(what === 'yard' ? 22 : 17, room - 1.5), kind = { slum: 'slum', yard: 'shed' }[what]; yield* row(outer, -1, sa, sb, rm, zone, kind, false, what === 'backs' ? 0.08 : 0); if (room - rm > 34) { yield* row(outer - rm - 5.5, -1, sa, sb, 13, zone, kind, true, 0.12); } if (room - rm > 16) yield* row(inner + 1, 1, sa, sb, 13, zone, kind, true, 0.15); }
      else if (what !== 'road') { const dc = side * (inner + room / 2), n = what === 'maidan' ? 5 : 9; for (let i = 0; i < n; i++) { const s = lerp(sa, sb, r()), d = side * (what === 'maidan' ? (r() < 0.5 ? inner + 1.5 : outer - 1) : lerp(inner + 1, outer - 1, r())); if (blocked(s, d) || nearFly(s, 8)) continue; const [x, zz] = F.xz(s, d); B.trees.push([x, F.y(s, d), zz, pick(r, S.garden), 0.5 + r() * 0.45]); }
        if (room > 15 && !blocked(sm, dc) && !nearFly(sm, 18) && r() < 0.4) { const [lo, hi] = levels(sm, dc, 12, 12); if (hi - lo < 1.4) { const what2 = r(); if (what2 < 0.5) { stand(sm, dc, hi, false, 0.62); B.num = 9; SHRINES[shrineOf(S, r)](B, r); } else if (what2 < 0.75) { stand(sm, dc, hi, true, 0.9); CIVIC.tower(B, r); } else { stand(sm, dc, hi, true); CIVIC.mast(B, r); } } }
        if (what === 'maidan') for (let i = 0; i < 6; i++) peds.push([lerp(sa + 6, sb - 6, r()), side * lerp(inner + 4, outer - 4, r())]); }
      if (r() < 0.3 && k > 0.5 && !busy) { const s = lerp(sa + 6, sb - 6, r()), d = side * (inner + 0.4); if (!blocked(s, d) && !nearFly(s, 12)) { stand(s, d, F.y(s, d), true); for (const u of [-1.4, -5.2]) B.box(0, -0.4, u, 0.24, 6.6, 0.24, '#6d7377'); B.sign(0, 6, -6.6, 6.4, 3, r, pick(r, signs), 1); } } // hoarding facing the trains
      if (main && d0 < 62) for (let s = sa + 4; s < sb - 3; s += 11 + r() * 12) { if (r() < 0.55 || nearFly(s, 9)) continue; const d = side * (d0 - 5.7), [x, zz] = F.xz(s, d); if (busy && Math.abs(raisedPose(world, z, clamp(s, raised[0], raised[1]))[0] - d) < 9) continue; B.trees.push([x, F.y(s, d), zz, S.tree, 0.55 + r() * 0.3]); }
      if (main) for (let i = 0; i < 2; i++) if (r() < 0.6) peds.push([lerp(sa, sb, r()), side * (d0 + 5.6)]);
      yield;
    }
    // the skyline of the place, far behind the rows
    if (k > 0.5 && !lite) { const far = S.mid.tower || S.edge.tower ? ((S.mid.tower || 0) + (S.edge.tower || 0)) * 1.1 : 0, n = Math.min(7, Math.round(far + r())) + (S.mid.apt > 1 ? 2 : 0); for (let i = 0; i < n; i++) { const s = lerp(s0 + 16, s1 - 16, r()), d = (streets.at(-1) || 60) + 48 + r() * 150, kind = i < far && k >= 0.5 ? 'tower' : 'apt'; if (d > reach + 190 || blocked(s, side * d) || nearFly(s, 26)) continue; const [lo, hi] = levels(s, side * d, 22, 20); if (hi - lo > 3) continue; const H = rollHouse({ ...S, edge: { [kind]: 1 } }, 'edge', r, { k: 1, d }); stand(s, side * d, hi, true); B.box(0, lo - hi - 0.6, 0, 22, hi - lo + 0.62, 20, '#716e68'); buildHouse(B, H.kind, 17 + r() * 8, 15 + r() * 5, { ...H, col: new THREE.Color(H.col), r, S, signs, shop: false }); yield; } }
  }
  for (const f of fly) { if (!land(f, flyoverFoot(z, 1) + 10) || !land(f, -flyoverFoot(z, -1) - 10)) continue; yield* buildFlyover(B, g, world, z, f, Math.floor(r() * 12)); (g.userData.fly ||= []).push(f); for (const side of [-1, 1]) { const a = flyoverFoot(z, side) - 14, pts = []; for (let d = a; d < a + 230; d += 8) if (land(f, side * d)) pts.push([f, side * d]); if (pts.length > 1) ribbon(F, pts, 8, roadMat, g); yield; } }
  if (raised) { yield* buildRaised(B, g, world, z, s0, s1); const [a, b] = raised; for (const [u, v] of [[a, a + raisedFlat], [b - raisedFlat, b]]) { const x0 = Math.max(u, s0), x1 = Math.min(v, s1); if (x1 - x0 < 4) continue; const pts = []; for (let s = x0; s < x1; s += 6) pts.push([s, raisedPose(world, z, s)[0]]); pts.push([x1, raisedPose(world, z, x1)[0]]); ribbon(F, pts, 8.2, roadMat, g, 0.03); yield; } }
  { const max = { mobile: 50, low: 80, medium: 260, high: 330, ultra: 420 }[world.gfx && world.gfx.preset] || 260, T = B.trees, step = Math.max(1, T.length / max), list = []; for (let i = 0; i < T.length; i += step) list.push(T[Math.floor(i)]); if (list.length) { initTrees(); plantTrees(g, list, treeTint); } } yield;
  { const by = {}; for (const [s, d] of peds) { if (blocked(s, d) || world.net.nearTrack(s, d) < 12) continue; const kind = personKind(r, region, 'street'), [x, zz] = F.xz(s, d); (by[kind] ||= []).push({ kind, x, y: F.y(s, d), z: zz, yaw: r() * 6, mode: r() < 0.7 ? MODE.idle : MODE.sit, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); } for (const q in by) g.add(crowd(q, by[q], { lod: true, far: 70 })); } yield;
  yield* B.buildGen(g); g.userData.stats = { buildings: built }; return g;
}
