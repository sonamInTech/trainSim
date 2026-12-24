import { hillBench } from './terrain.js';
// Cities and station towns: the streets, plots and squares round every station, and the buildings on them.
// cityStyles.js knows what each city looks like (researched per place), buildings.js puts up the houses, landmarks.js
// the shrines and icons, facades.js holds the one material they all share. Neighbourhoods are planned block by block
// (a bazaar, a colony of villas, a cluster of towers, a slum pocket, railway quarters), then every plot is rolled alone.
// Real OpenStreetMap footprints imported by the player use the same walls.
import { THREE, V3, PI, rng, lerp, clamp, noise2, Batch, box } from '../lib/util.js';
import { crowd, dressPerson, MODE, personKind, bodyFor } from './life.js';
import { parkMany, paintFor } from './vehicles.js';
import { STATION_GEO, enu } from '../data/geo.js';
import { PREFAB } from './props.js';
import { waterMaterial, treeMesh, initTrees, plantTrees } from './nature.js';
import { getStationIdentity } from './StationIdentityManager.js';
import { coastalShoreDist } from './terrain.js';
import { dominantRegionAt } from './route.js';
import { treeTint } from './features.js';
import { Builder, buildHouse, KINDS, wl, L, pick } from './buildings.js';
import { cityLook, townExtent, rollHouse, shrineOf } from './cityStyles.js';
import { SHRINES, ICONS, CIVIC } from './landmarks.js';
import { signLayer, prepareFacades } from './facades.js';
import { buildStationYard } from './stationYard.js';
import { stationHalf } from './station.js';

const C = (h) => new THREE.Color(h);
const FLOOR = 3.2;
const URBAN = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.95 });
// bare town earth laid over the fields on one side of the line, from the railway wall outwards; soft at the open edges
export function groundPatch(F, s0, s1, side, d0, d1, tone, open0, open1, green = 0.4) {
  const N = Math.max(2, Math.round((s1 - s0) / 14)), M2 = Math.max(4, Math.round((d1 - d0) / 13)), pos = [], col = [], idx = [], base = C(tone);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M2; j++) { const s = lerp(s0, s1, i / N), d = side * lerp(d0, d1, j / M2), [x, z] = F.xz(s, d), k = 0.85 + 0.3 * Math.abs(Math.sin(s * 12.9 + d * 78.2) * 43.7 % 1), a = clamp((Math.abs(d) - d0) / 9, 0, 1) * clamp((d1 - Math.abs(d)) / 45, 0, 1) * (1 - clamp(noise2(s / 23, d / 17) + 0.1, 0, 1) * green) * (open0 ? clamp((s - s0) / 60, 0, 1) : 1) * (open1 ? clamp((s1 - s) / 60, 0, 1) : 1) * 0.95; pos.push(x, F.y(s, d) + 0.05, z); col.push(base.r * k, base.g * k, base.b * k, a); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M2; j++) { const a = i * (M2 + 1) + j, b = a + M2 + 1; if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); yg.setIndex(idx); yg.computeVertexNormals();
  const ym = new THREE.Mesh(yg, URBAN); ym.receiveShadow = true; ym.renderOrder = -2; return ym;
}
function urbanGround(F, st, halfS, maxD, region, minD = 24, tone = '#8f8676', sA = st.s - halfS, sB = st.s + halfS) {
  const zn = st.zone, m0 = zn && zn.s0 < sA - 1 ? 0 : 40, m1 = zn && zn.s1 > sB + 1 ? 0 : 40, a0 = sA - m0, a1 = sB + m1, N = 70, M2 = 50, pos = [], col = [], idx = [], base = C(tone); // runs straight on into the suburbs
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M2; j++) { const s = lerp(a0, a1, i / N), d = (j / M2 - 0.5) * 2 * (maxD + 40), [x, z] = F.xz(s, d), ad = Math.abs(d);
    const edge = Math.min(1, m0 ? (s - a0) / 60 : 1, m1 ? (a1 - s) / 60 : 1, (maxD + 40 - ad) / 50), a = clamp(edge, 0, 1) * clamp((ad - minD) / 8, 0, 1) * 0.95, k = region === 'himalaya' ? 0.92 + 0.25 * Math.random() : 0.85 + 0.3 * Math.random();
    pos.push(x, F.y(s, d) + 0.05, z); col.push(base.r * k, base.g * k, base.b * k, a); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M2; j++) { const a = i * (M2 + 1) + j, b = a + M2 + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const yg = new THREE.BufferGeometry(); yg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); yg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); yg.setIndex(idx); yg.computeVertexNormals();
  const ym = new THREE.Mesh(yg, URBAN); ym.receiveShadow = true; ym.renderOrder = -2; return ym;
}
/* ---------------- shared helpers in track space ---------------- */
export function frame(path, ground) {
  const p = {};
  return {
    xz: (s, d) => { path.at(s, p); return [p.x - Math.sin(p.h) * d, p.z + Math.cos(p.h) * d]; },
    y: (s, d) => ground.height(s, d),
    head: (s) => path.at(s, p).h,
  };
}
const streetPaint = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92});
function townRoadY(F, s, d, w = 8) {
  return Math.max(F.y(s, d), F.y(s - 2, d - w * 0.45), F.y(s + 2, d + w * 0.45), F.y(s - 2, d + w * 0.45), F.y(s + 2, d - w * 0.45)) + 0.24;
}
// a road ribbon draped on the ground along a polyline of [s,d] points, with banked curb skirts so hillside triangles never poke through
export function ribbon(F, pts, w, mat, group, lift = 0) {
  const fine = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) {
      const [s0, d0] = pts[i - 1], [s1, d1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(s1 - s0, d1 - d0) / 4));
      for (let k = 1; k < n; k++) fine.push([lerp(s0, s1, k / n), lerp(d0, d1, k / n)]);
    }
    fine.push(pts[i]);
  }
  const pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i < fine.length; i++) {
    const [s, d] = fine[i], [s2, d2] = fine[Math.min(i + 1, fine.length - 1)], [s1, d1] = fine[Math.max(i - 1, 0)];
    const a = F.xz(s, d), b = F.xz(s2, d2), c = F.xz(s1, d1); let tx = b[0] - c[0], tz = b[1] - c[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    if (i > 0) { const q = F.xz(...fine[i - 1]); acc += Math.hypot(a[0] - q[0], a[1] - q[1]); }
    const ry = townRoadY(F, s, d, w) + lift, yb = ry - 1.5;
    for (const [e, yy, u] of [[-w / 2 - 1.0, yb, 0], [-w / 2, ry, 0], [w / 2, ry, 1], [w / 2 + 1.0, yb, 1]]) {
      pos.push(a[0] - tz * e, yy, a[1] + tx * e); uv.push(u, acc / 8);
    }
  }
  for (let i = 0; i < fine.length - 1; i++) {
    const a = i * 4;
    idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
    idx.push(a + 1, a + 5, a + 2, a + 2, a + 5, a + 6);
    idx.push(a + 2, a + 6, a + 3, a + 3, a + 6, a + 7);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = -1; group.add(m);
  if (mat.side !== THREE.DoubleSide) { mat.side = THREE.DoubleSide; mat.needsUpdate = true; }
}
const rectFp = (F, s, d, len, dep, rot = 0) => { // rectangle in track space centred at (s,d)
  const out = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const ls = (a * len) / 2, ld = (b * dep) / 2; out.push(F.xz(s + ls * Math.cos(rot) - ld * Math.sin(rot), d + ls * Math.sin(rot) + ld * Math.cos(rot))); } return out;
};

/* ---------------- procedural station town ---------------- */
// Streets parallel and perpendicular to the line, shopfronts on the station road, residential blocks behind,
// industry on the outskirts, a railway colony, goods shed, school, hospital, temple/gurdwara, water tower,
// forecourt parking with autos and cars, street trees and people.
export function* buildTown(world, st, roadMat) {
  const region = world.region === 'grand' ? (st.region || dominantRegionAt(world.route, st.s)) : world.region, P = world.path, F = frame(P, world.ground), r = rng(st.index * 7907 + 11), g = new THREE.Group(), B = new Builder({ tile: world.lite ? 500 : 230 });
  prepareFacades({ lite: world.lite });
  const S = cityLook(st, region), ext = townExtent(st), signs = [signLayer('eng'), signLayer('dev'), signLayer(S.script), signLayer(S.script)];
  const identity = getStationIdentity(st);
  const size = ext.k;
  const zn = st.zone, bench = zn.slope ? hillBench(world.route, st) : null; // narrow terrace in the hills
  const halfS = Math.max(st.s - zn.c0, zn.c1 - st.s), sA = zn.c0, sB = zn.c1; // the suburbs beyond are built by suburb.js
  const maxD = bench ? bench.width : zn.maxD;
  const R0 = Math.max(30, (st.rightMax || 9.5) + 22); // right-hand town street beyond the station's tracks and platforms
  const zones = []; g.userData.zones = zones;
  const ok = (s, d, rad = 6) => { if (s < 20 || s > P.length - 20) return false; if (coastalShoreDist(world.route, region, s, d, world.layout && world.layout.stations) > -52) return false; for (const br of world.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + rad + 10) return false; for (const t of world.route.tunnels || []) if (s > t.s0 - 30 && s < t.s1 + 30) return false; return true; };
  // streets trimmed cleanly to perimeter intersections + paved station forecourt plaza (no dangling road stubs)
  const parallel = [], cross = [];
  g.userData.turns=new Set(); g.userData.centerS=st.s; g.userData.activity=size*identity.plan.busy;
  for (const side of [-1, 1]) { const d0 = side < 0 ? 46 : R0; for (let d = d0; d < maxD - (bench ? 21 : 0); d += bench ? 46 : 58 + r() * 20) { if (coastalShoreDist(world.route, region, st.s, side * d, world.layout && world.layout.stations) > -62) break; parallel.push([side, d]); } }
  for (let s = sA; s < sB - 45; s += 70 + r() * 40) cross.push(s); cross.push(sB);
  const sMinR = cross[0], sMaxR = cross[cross.length - 1];
  for (const side of [-1, 1]) {
    const d0 = side < 0 ? 46 : R0, dsSide = parallel.filter((p) => p[0] === side).map((p) => p[1]);
    const dEnd = dsSide.length ? dsSide[dsSide.length - 1] : d0 + 60;
    zones.push({ s0: sMinR, s1: sMaxR, d0: side < 0 ? -dEnd - 12 : d0 - 8, d1: side < 0 ? -d0 + 8 : dEnd + 12 });
  }
  if (!bench) g.add(urbanGround(F, st, halfS, maxD, region, 10.5, S.ground, sA, sB));
  yield;
  // Paved station forecourt parking apron between station facade (-27) and main station road (-46)
  {
    const hB = stationHalf(st, region) + 1, fS0 = st.s - hB, fS1 = st.s + hB, fY = Math.max(F.y(fS0, -35), F.y(st.s, -35), F.y(fS1, -35), F.y(st.s, -42)) + 0.16;
    const pMat = new THREE.MeshStandardMaterial({ color: 0x5c5d60, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); pMat.userData.own = true;
    const c00 = F.xz(fS0, -27.5), c10 = F.xz(fS1, -27.5), c11 = F.xz(fS1, -43.5), c01 = F.xz(fS0, -43.5);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute([
      c00[0], fY, c00[1], c10[0], fY, c10[1], c11[0], fY, c11[1],
      c00[0], fY, c00[1], c11[0], fY, c11[1], c01[0], fY, c01[1],
    ], 3)); pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, pMat); pm.receiveShadow = true; pm.renderOrder = -1; g.add(pm);
    g.userData.plazaY = fY;
  }
  for (const [side, d] of parallel) { const pts = []; for (let s = sMinR - 3; s < sMaxR + 3; s += 8) pts.push([s, side * d]); pts.push([sMaxR+3,side*d]); ribbon(F, pts, d === parallel[0][1] || d < 50 ? 9 : 6.5, roadMat, g); yield; }
  g.userData.walk = parallel.flatMap(([side, d]) => { const w = d === parallel[0][1] || d < 50 ? 9 : 6.5; return [[sMinR, sMaxR, side * (d - w / 2 - 1.3)], [sMinR, sMaxR, side * (d + w / 2 + 1.3)]]; });
  for (const s of cross) if (ok(s, 0)) for (const side of [-1, 1]) {
    const d0 = side < 0 ? 46 : R0, dsSide = parallel.filter((p) => p[0] === side).map((p) => p[1]);
    const dEnd = dsSide.length ? dsSide[dsSide.length - 1] : d0;
    const pts = []; for (let d = d0; d <= dEnd + 0.01; d += 8) { if (coastalShoreDist(world.route, region, s, side * d, world.layout && world.layout.stations) > -52) break; pts.push([s, side * d]); }
    if (pts.length && dEnd > d0 && Math.abs(pts.at(-1)[1]) < dEnd && ok(s,side*dEnd)) pts.push([s,side*dEnd]);
    if (pts.length >= 2) {
      ribbon(F, pts, 6, roadMat, g);
      if(dsSide.length>=2 && Math.abs(pts.at(-1)[1])>=dsSide[1]) g.userData.turns.add(s);
    }
    yield;
  }
  yield;
  // Paved paths and drainage along station approaches. Leave the cross streets clear.
  const street = new Batch();
  const slab = (s,d,y,len,h,w,color) => {
    const [x,z] = F.xz(s,d);
    street.add(box(len,h,w),streetPaint,x,y,z,0,-F.head(s),0,1,1,1,C(color));
  };
  for (const side of [-1,1]) {
    const d = side<0 ? -46 : R0, w = Math.abs(d)<50 ? 9 : 6.5;
    if (!parallel.some(([sign,dist])=>sign===side && dist===Math.abs(d))) continue;
    for (let i=1; i<cross.length; i++) {
      if (i % 3 === 0) yield;
      const start=cross[i-1]+4, end=cross[i]-4, count=Math.ceil((end-start)/6), step=(end-start)/count;
      for (let k=0;k<count;k++) {
        const s=start+(k+.5)*step;
        if (!ok(s,d) || Math.abs(s-st.s)> (world.lite ? 155 : 320)) continue;
        const y=townRoadY(F,s,d,w);
        for (const dir of [-1,1]) {
          const curb=d+dir*(w/2+.12);
          if (side<0 && dir>0 && Math.abs(s-st.s)<36) continue;
          slab(s,curb+dir*.92,y-.09,step+.04,.39,1.75,'#a69b89');
          slab(s,curb,y+.025,step,.23,.24,k%2?'#353533':'#d5b559');
          if (k%3===0) slab(s,curb-dir*.32,y+.026,.78,.045,.32,'#303134');
        }
      }
    }
    if (size>=.6) for (const sj of cross) if (ok(sj,d) && Math.abs(sj-st.s)<225) {
      for(let k=-4;k<=4;k++) slab(sj+5,d+k*.92,townRoadY(F,sj+5,d,w)+.025,2.2,.025,.44,'#d1cdbb');
    }
  }
  // Puts something at (s,d) with its front towards smaller (toLine) or larger |d|. Far buildings leave out small parts.
  const stand = (s, d, y, toLine = true, scale = 1) => { const h = F.head(s), q = Math.sign(d) * (toLine ? -1 : 1), [x, z] = F.xz(s, d); B.lod = (Math.abs(d) < 150 ? 0 : Math.abs(d) < 270 ? 1 : 2) + (world.lite ? 1 : 0); return B.at(x, z, y, Math.atan2(-q * Math.sin(h), q * Math.cos(h)), scale); };
  // Plan by blocks first: shrines, school, hospital, the city's icon and the railway colony each take a piece of one block
  const blocks = [], held = [];
  for (const side of [-1, 1]) { const ds = parallel.filter((p) => p[0] === side).map((p) => p[1]); for (let bi = 0; bi < ds.length; bi++) for (let k = 0; k < cross.length - 1; k++) { const d0 = ds[bi], d1 = ds[bi + 1] ?? d0 + 60, sm = (cross[k] + cross[k + 1]) / 2; blocks.push({ side, bi, k, d0, d1, last: !ds[bi + 1], s0: cross[k] + 5, s1: cross[k + 1] - 5, sm, far: Math.max(Math.abs(sm - st.s) / halfS, d0 / maxD) }); } }
  const hold = (w, dp, test, build, scale = 1) => { // first free block that passes; returns true if it was built
    const c = blocks.filter((b) => !b.full && b.s1 - b.s0 > w * scale + 2 && b.d1 - b.d0 - 15 > dp * scale * 0.9 && test(b)); for (let t = 0; t < 8 && c.length; t++) { const b = c.splice(Math.floor(r() * c.length), 1)[0], W = w * scale, s = lerp(b.s0 + W / 2, b.s1 - W / 2, r()), D = Math.min(dp * scale, b.d1 - b.d0 - 14), d = b.side * (b.d0 + 7.5 + D / 2), q = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]].map(([a, e]) => F.y(s + a * W / 2, d + e * D / 2)); if (!ok(s, d, 20) || Math.max(...q) - Math.min(...q) > 2.2) continue; b.full = true; held.push([b, s - W / 2 - 1.5, s + W / 2 + 1.5, D]); (g.userData.sights ||= []).push([Math.round(s - st.s), Math.round(d), Math.round(W)]); stand(s, d, Math.max(...q) + 0.05, true, scale); build(b); return true; } return false; };
  const away = (b, m) => Math.abs(b.sm - st.s) > m, front = (b) => b.bi === 0 && away(b, b.side < 0 ? 110 : 60);
  if (!bench) {
    if (S.icon && size > 0.5) { const [w, dp, sc] = { golghar: [42, 42, 1], charminar: [20, 20, 1], hawamahal: [27, 16, 1], taj: [46, 46, 1], harmandir: [76, 74, 0.62], jama: [58, 52, 0.85], lingaraj: [34, 46, 0.95], meenakshi: [66, 64, 0.72], victoria: [52, 32, 1] }[S.icon]; B.num = 7; hold(w, dp, (b) => b.side > 0 && b.bi < 2 && !b.last, () => { B.lod = 0; ICONS[S.icon](B, r); }, sc) || hold(w, dp, (b) => !b.last, () => ICONS[S.icon](B, r), sc * 0.8); yield; }
    for (let i = 0; i < (size >= 0.9 ? 6 : size > 0.5 ? 4 : 2); i++) { const kind = i === 0 ? Object.keys(S.shrine)[0] : shrineOf(S, r); B.num = 11 + i * 9; hold({ gopuram: 30, jain: 16, gurdwara: 24, mosque: 24, keralat: 27, kalinga: 14, church: 14, churchk: 15 }[kind] || 13, { gopuram: 28, jain: 20, gurdwara: 24, mosque: 18, keralat: 24, kalinga: 22, church: 22, churchk: 24 }[kind] || 16, (b) => (i < 2 ? front(b) : !b.last), () => SHRINES[kind](B, r)); yield; }
    if (size >= 0.5) { hold(46, 32, (b) => !b.last && b.far > 0.3, () => CIVIC.school(B, r)); hold(38, 24, (b) => !b.last, () => CIVIC.hospital(B, r)); if (r() < 0.6) hold(8, 8, front, () => CIVIC.clock(B, r)); }
    if (size > 0.2) hold(13, 13, (b) => b.far > 0.25, () => CIVIC.tower(B, r)); for (let i = 0; i < 1 + size * 2; i++) hold(5, 5, (b) => b.bi > 0, () => CIVIC.mast(B, r)); yield;
    if (size >= 0.5) { // goods shed beside the station, railway quarters past the end of the platforms
      const gs = st.s - (st.platLen || 300) / 2 - 90, gd = Math.max(32, (st.rightMax || 9.5) + 11); if (ok(gs, gd)) { stand(gs, gd, F.y(gs, gd)); CIVIC.goods(B, r, S); }
      let n = 0; for (const b of blocks) if (b.side > 0 && b.bi === 0 && !b.full && b.sm > st.s + (st.platLen || 300) / 2 + 20 && n < 2) { b.kind = 'quarter'; b.rail = true; n++; }
    }
  }
  else { const kind = Object.keys(S.shrine)[0]; hold(kind === 'gopuram' ? 30 : 15, 14, () => true, () => SHRINES[kind](B, r), 0.8); if (size >= 0.6) hold(16, 14, () => true, () => SHRINES[S.snow ? 'church' : shrineOf(S, r)](B, r), 0.75); yield; }
  for (const b of blocks) { const zone = b.far < 0.42 ? 'core' : b.far < 0.76 ? 'mid' : 'edge'; b.zone = zone; if (b.kind || size < 0.4) continue; if (zone !== 'core' && r() < S.ind * (zone === 'edge' ? 0.32 : 0.05)) b.kind = 'shed'; else if (r() < 0.6) { const q = wl(r, S[zone]); if (q !== 'open' && q !== 'frame' && !(q === 'tower' && b.d0 < S.towerFrom)) b.kind = q === 'deco' ? 'apt' : q; } }
  // plots along every street frontage
  const peds = [], parked = [];
  let built = 0;
  for (const b of blocks) for (const face of [1, -1]) {   // plots on this street, and on the back towards the next one
    if (face < 0 && b.last) continue; const { side } = b, dBase = face > 0 ? b.d0 + 7.5 : b.d1 - 7.5, room = (b.d1 - b.d0) / 2 - 7.8, mainRoad = b.bi === 0 && face > 0; let s = b.s0;
    while (s < b.s1 - 4.4) {
      const hit = held.find((h) => h[0] === b && s + 4 > h[1] && s < h[2] && (face > 0 || h[3] > (b.d1 - b.d0) - 15 - room)); if (hit) { s = hit[2]; continue; }
      const near = 1 - Math.abs(s - st.s) / halfS, H = rollHouse(S, mainRoad && near > 0.3 ? 'main' : b.zone, r, { k: size, d: b.d0 }); if (b.kind && (!mainRoad || b.rail) && r() < 0.8 && H.kind !== b.kind) { const T = { ...S, [b.zone]: { [b.kind]: 1 } }; Object.assign(H, rollHouse(b.kind === 'shed' ? { ...S, [b.zone]: { shed: 1 } } : T, b.zone, r, { k: Math.max(size, 0.5), d: b.d0 })); if (b.rail) { H.col = '#efe0b2'; H.fl = 2 + (built % 2); } }
      if (bench && !['hill', 'bungalow', 'row', 'rowtile', 'villa'].includes(H.kind)) H.kind = 'hill', H.front = 'hill', H.fl = Math.min(H.fl, 4);
      let left = b.s1 - s; const nx = held.find((h) => h[0] === b && h[1] > s); if (nx) left = Math.min(left, nx[1] - s);
      if (left < KINDS[H.kind][0]) { Object.assign(H, { kind: bench ? 'hill' : 'row', front: bench ? 'hill' : S.f.row.flat ? 'flat' : Object.keys(S.f.row)[0], fl: Math.min(H.fl, 4), roof: null }); if (left < 4.2) break; }
      const K = KINDS[H.kind]; let len = Math.min(left, K[0] + r() * (K[1] - K[0])); if (left - len < 4.2) len = Math.min(left, K[1] * 1.15); const dep = Math.min(bench ? 11 : 24, room) * K[2] * (0.78 + r() * 0.22), sc = s + len / 2, dc = dBase + face * dep / 2, W = len - K[3]; s += len;
      if (!ok(sc, side * dc)) continue; const levels = [[-1, -1], [1, 1], [1, -1], [-1, 1], [0, 0]].map(([a, e]) => F.y(sc + a * W / 2, side * dc + e * dep / 2));
      const low = Math.min(...levels), base = Math.max(...levels) + .08;
      const onRoad = bench && world.route.roads.some(([a, e, d]) => sc > a - 10 && sc < e + 10 && Math.abs(side * dc - d) < dep / 2 + 6);
      if (base - low > 2.35 || onRoad || (bench && (r() < .2 || dc + dep / 2 > bench.width))) continue;
      if ((base - low > .4 || bench) && H.kind !== 'open') { const ht = base - low + .65; slab(sc, side * dc, base - ht / 2 - 0.02, W + .1, ht, dep + .1, '#716e68'); }
      stand(sc, side * dc, base, face > 0); const c = new THREE.Color(H.col).multiplyScalar(0.8 + r() * 0.2); if (r() < 0.3) c.lerp(new THREE.Color('#fbf8f0'), 0.4); // sun-bleached or newly painted
      buildHouse(B, H.kind, W, dep, { ...H, col: c, r, S, signs, shop: H.shop && Math.min(b.d0, 999) < maxD * 0.8 });
      if (mainRoad && r() < 0.5) peds.push([sc + (r() - 0.5) * 4, side * (b.d0 + 5.55)]);
      if (++built % 5 === 0) yield;
    }
  }
  yield;
  // forecourt parking with autos and cars on paved station plaza (track side -1)
  const PT = ['auto', 'auto', 'hatch', 'compact', 'bike', 'bike', 'scooter', 'scooter', 'sedan', 'suv', 'erick', 'cycle'];
  const fyP = g.userData.plazaY ?? F.y(st.s, -35);
  for (const side of [-1,1]) for(let k=0;k<Math.floor((stationHalf(st, region) - 9) / 2.75);k++) {
    const s=st.s+side*(7.5+2.75*k);
    parked.push([s,-38.8,r(),fyP+.03]);
    slab(s-side*1.37,-38.8,fyP+.02,.09,.03,4.6,'#e2dacc');
  }
  street.build(g,{cast:false});
  const pl = [];
  for (const [s, d, q, py] of parked) { const type = PT[Math.floor(q * PT.length)], [x, z] = F.xz(s, d), two = type === 'bike' || type === 'scooter' || type === 'cycle'; pl.push({ type, x, y: py ?? (F.y(s, d) + 0.12), z, yaw: -F.head(s) + (r() < 0.5 ? 0 : PI) + (!two && d < -28 && d > -43 ? PI / 2 : two ? PI / 2 + (r() - 0.5) * 0.3 : 0), paint: paintFor(type, r) }); }
  yield;
  // railway land on both sides of the building: stands, offices, quarters, yards
  const yardP = yield* buildStationYard({ B, F, g, st, S, r, region, size, bench, ok, lite: world.lite, s0: sA, s1: sB, track: (s, d) => world.net.nearTrack(s, d) }); pl.push(...yardP.cars); yield;
  yield* parkMany(g, pl, region, world.gfx.shadows !== 'off', world.lite);
  // traffic lights at the busiest junctions near the station, and the street lanes the traffic follows
  g.userData.roads = parallel.map(([side, d]) => [sMinR, sMaxR, side * d, d === parallel[0][1] || d < 50 ? 9 : 6.5]);
  g.userData.junctions = cross.filter((s) => (!bench || g.userData.turns.has(s)) && ok(s, 0) && Math.abs(s - st.s) < 300);
  if (size >= 0.6 && g.userData.junctions.length) {
    const red = new THREE.MeshStandardMaterial({ color: 0x3a0806, emissive: 0xff2010, emissiveIntensity: 0 }), amber = new THREE.MeshStandardMaterial({ color: 0x3a2a06, emissive: 0xffa010, emissiveIntensity: 0 }), green = new THREE.MeshStandardMaterial({ color: 0x063a12, emissive: 0x20ff60, emissiveIntensity: 3 });
    for (const m of [red, amber, green]) m.userData.own = true;
    g.userData.sig = { red, amber, green }; g.userData.sigOff = r() * 28;
    const pole = new THREE.MeshStandardMaterial({ color: 0x3c3f44, roughness: 0.6, metalness: 0.5 }), house = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5 });
    pole.userData.own = house.userData.own = true;
    for (const sj of g.userData.junctions) for (const side of [-1, 1]) { const d0 = side < 0 ? 46 : R0, dd = side * (d0 + 6), [x, z] = F.xz(sj, dd), y = F.y(sj, dd), f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = -F.head(sj);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 10), pole); p.position.y = 2.1; f.add(p);
      for (const dir of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, 0.3), house); h.position.set(dir * 0.22, 3.7, 0); f.add(h); [red, amber, green].forEach((m, k) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), m); l.position.set(dir * 0.37, 3.97 - k * 0.27, 0); f.add(l); }); }
      f.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.add(f); }
  }
  // street trees
  initTrees(); const trees = []; for (const [side, d] of parallel.filter(([side,d])=>d===(side<0?46:R0))) for (let s = sMinR + 10; s < sMaxR - 10; s += 18 + r() * 20) if (ok(s, side * d) && !cross.some(j=>Math.abs(j-s)<6) && (side>0 || Math.abs(s-st.s)>yardP.half + 2) && r() < .6) trees.push([s, side * (d - 6.35)]);
  if(st.code==='GHY'||st.id==='GHY'){
    const palms=treeMesh('palm',2),matrix=new THREE.Matrix4();
    for(const [i,ds] of [-17,17].entries()){
      const [x,z]=F.xz(st.s+ds,-35);
      matrix.makeRotationY(i*2.5).setPosition(x,fyP,z);palms.setMatrixAt(i,matrix);
    }
    palms.computeBoundingSphere();g.add(palms);
  }
  // back lanes and yards between the rows: trees, sheds, walls, washing. Delhi and Kerala are green, a bazaar is not
  if (!bench) { const near = S.garden, green = S.green ?? 0.5; let n = 0;
    for (const b of blocks) { if (b.last) continue; const dm = (b.d0 + b.d1) / 2; for (let s = b.s0 + 2; s < b.s1 - 2; s += 3 + r() * 4.5) { if (held.some((h) => h[0] === b && s > h[1] - 3 && s < h[2] + 3 && h[3] > dm - b.d0 - 11)) continue; const d = b.side * (dm + (r() - 0.5) * 6.5), a = r(); if (!ok(s, d)) continue;
      const g0 = green * (b.zone === 'core' ? 0.7 : 1.25), y = F.y(s, d), [x, z] = F.xz(s, d); if (a < g0) B.trees.push([x, y, z, pick(r, near), 0.45 + r() * 0.45]);
      else if (a < g0 + 0.22 && Math.abs(d) < 300) { stand(s, d, y, r() < 0.5); B.num = 1 + (n * 31) % 120; const w = 2.2 + r() * 2.4, h = 2.2 + r() * 0.5; B.box(0, -0.3, 0, w, h + 0.3, 2.6, C(pick(r, S.pal)), r() < 0.5 ? L.brickwall : L.plain); B.box(0, h, 0, w + 0.4, 0.09, 3.1, pick(r, ['#8d979b', '#4f7fa8', '#8a5a44', '#b3aea4']), L.tin, 0.3, true); }
      else if (a < g0 + 0.34 && Math.abs(d) < 220) { stand(s, d, y); B.box(0, -0.3, 0, 0.16, 2, 5.5, C('#ffffff'), L.brickwall); } if (++n % 40 === 0) yield; } } }
  // street trees by the station, then gardens, yards and open plots
  { const max = { mobile: 60, low: 120, medium: 700, high: 900, ultra: 1100 }[world.gfx && world.gfx.preset] || 700, list = trees.map(([s, d]) => { const [x, z] = F.xz(s, d); return [x, F.y(s, d), z, S.tree, 0.6 + r() * 0.3, r() * 6]; }), rest = B.trees, step = Math.max(1, rest.length / max); for (let k = 0; k < rest.length; k += step) list.push(rest[Math.floor(k)]); if (list.length) plantTrees(g, list, treeTint); g.userData.trees = list.length; }
  yield;
  // people on the station road
  const people = [], put = (kind, s, d, mode, yaw) => { const [x, z] = F.xz(s, d), onPlaza = d < -27.5 && d > -43.5 && Math.abs(s - st.s) < yardP.half; people.push({ kind, x, y: onPlaza ? fyP : F.y(s, d), z, yaw, mode, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); };
  for (const [s, d] of peds) { if (Math.abs(d) < 22) continue; const m = r(); if (m < 0.35) { const a = r() * PI * 2; put(personKind(r, region, 'street'), s + Math.cos(a) * 0.55, d + Math.sin(a) * 0.55, MODE.talk, -F.head(s) - a + PI); put(personKind(r, region, 'street'), s - Math.cos(a) * 0.55, d - Math.sin(a) * 0.55, MODE.talk, -F.head(s) - a); } else put(personKind(r, region, 'street'), s, d, m < 0.8 ? MODE.idle : MODE.sit, r() * 6); }
  for (const [x, z, y] of yardP.peds) { const kind = personKind(r, region, 'street'); people.push({ kind, x, y, z, yaw: r() * 6, mode: r() < 0.75 ? MODE.idle : MODE.talk, ...bodyFor(r, kind), ...dressPerson(r, region, kind) }); }
  for (const k of new Set(people.map((p) => p.kind))) g.add(crowd(k, people.filter((p) => p.kind === k), { lod: true, far: 70 }));
  yield* B.buildGen(g);
  g.userData.stats = { buildings: built };
  return g;
}

/* ---------------- OpenStreetMap import ---------------- */
// Parses an .osm (XML) export or an OSM-derived GeoJSON file into plain features with lat/lon geometry.
export function parseOSM(text) {
  const out = { buildings: [], roads: [], water: [], waterways: [], rails: [] };
  const tagKind = (t) => {
    if (t.building && t.building !== 'no') return 'building';
    if (t.highway && /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road)(_link)?$/.test(t.highway)) return 'road';
    if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.water) return 'water';
    if (t.waterway && /river|canal|stream|drain/.test(t.waterway)) return 'waterway';
    if (t.railway === 'rail') return 'rail';
    return null;
  };
  const push = (t, coords) => {
    const k = tagKind(t); if (!k || coords.length < 2) return;
    if (k === 'building') out.buildings.push({ c: coords, h: +t.height || 0, lv: +t['building:levels'] || 0, type: t.building, name: t.name || '' });
    else if (k === 'road') out.roads.push({ c: coords, cls: t.highway, lanes: +t.lanes || 0 });
    else if (k === 'water') out.water.push({ c: coords });
    else if (k === 'waterway') out.waterways.push({ c: coords, cls: t.waterway });
    else out.rails.push({ c: coords });
  };
  const trimmed = text.trimStart();
  if (trimmed.startsWith('{')) {
    const gj = JSON.parse(text);
    for (const f of gj.features || []) {
      const t = f.properties || {}, gm = f.geometry; if (!gm) continue;
      const fix = (ring) => ring.map(([lon, lat]) => [lat, lon]);
      if (gm.type === 'Polygon') push(t, fix(gm.coordinates[0])); else if (gm.type === 'MultiPolygon') for (const p of gm.coordinates) push(t, fix(p[0])); else if (gm.type === 'LineString') push(t, fix(gm.coordinates)); else if (gm.type === 'MultiLineString') for (const l of gm.coordinates) push(t, fix(l));
    }
  } else {
    const doc = new DOMParser().parseFromString(text, 'application/xml'); if (doc.querySelector('parsererror')) throw new Error('Not a valid .osm file');
    const nodes = new Map(); for (const n of doc.getElementsByTagName('node')) nodes.set(n.getAttribute('id'), [+n.getAttribute('lat'), +n.getAttribute('lon')]);
    const ways = new Map();
    for (const w of doc.getElementsByTagName('way')) { const t = {}; for (const tg of w.getElementsByTagName('tag')) t[tg.getAttribute('k')] = tg.getAttribute('v'); const c = []; for (const nd of w.getElementsByTagName('nd')) { const p = nodes.get(nd.getAttribute('ref')); if (p) c.push(p); } ways.set(w.getAttribute('id'), c); push(t, c); }
    for (const rel of doc.getElementsByTagName('relation')) { const t = {}; for (const tg of rel.getElementsByTagName('tag')) t[tg.getAttribute('k')] = tg.getAttribute('v'); if (t.type !== 'multipolygon') continue; for (const m of rel.getElementsByTagName('member')) if (m.getAttribute('type') === 'way' && m.getAttribute('role') === 'outer') { const c = ways.get(m.getAttribute('ref')); if (c) push(t, c); } }
  }
  let lat = 0, lon = 0, n = 0; for (const b of [...out.buildings, ...out.roads]) for (const [a, o] of b.c) { lat += a; lon += o; n++; }
  out.center = n ? { lat: lat / n, lon: lon / n } : null;
  return out;
}
// Which route station is a parsed file for? (nearest, within 6 km)
export function matchStation(data, routes) {
  if (!data.center) return null; let best = null;
  for (const R of routes) for (const st of R.stations) { const g = STATION_GEO[st.id]; if (!g) continue; const [e, n] = enu(data.center.lat, data.center.lon, g.lat, g.lon), dkm = Math.hypot(e, n) / 1000; if (dkm < 6 && (!best || dkm < best.dkm)) best = { route: R.id, station: st.id, name: st.name, dkm }; }
  return best;
}
// IndexedDB store for imported map data (one record per station)
const DB = 'irtuj-osm';
function db() { return new Promise((res, rej) => { try { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('st'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } }); }
export async function osmSave(key, data) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('st', 'readwrite'); tx.objectStore('st').put(data, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
export async function osmLoad(key) { try { const d = await db(); return await new Promise((res) => { const q = d.transaction('st').objectStore('st').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } }
export async function osmDelete(key) { const d = await db(); return new Promise((res) => { const tx = d.transaction('st', 'readwrite'); tx.objectStore('st').delete(key); tx.oncomplete = () => res(); }); }
export async function osmKeys() { try { const d = await db(); return await new Promise((res) => { const q = d.transaction('st').objectStore('st').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); } catch (e) { return []; } }

// Builds the imported OSM features around one station. The map is projected to local metres, rotated so the
// real railway line through the station lines up with the game's track, and trimmed to ~1 km. Features that
// would overlap the track corridor or the station platforms are left out; missing heights are estimated
// from building:levels or the building type (marked as estimated).
export function* buildOSM(world, st, data, roadMat) {
  const geo = STATION_GEO[st.id]; if (!geo) return null;
  const P = world.path, F = frame(P, world.ground), g = new THREE.Group(), B = new Builder({ tile: world.lite ? 500 : 230 }), r = rng(7);
  prepareFacades({ lite: world.lite });
  const ll = (lat, lon) => enu(lat, lon, geo.lat, geo.lon);
  // real rail bearing at the station (east = 0, counter-clockwise), from the nearest imported rail segment
  let realAng = null, best = 1e9;
  for (const w of data.rails) for (let i = 0; i < w.c.length - 1; i++) { const a = ll(...w.c[i]), b = ll(...w.c[i + 1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dd = Math.hypot(mx, my); if (dd < best && Math.hypot(b[0] - a[0], b[1] - a[1]) > 5) { best = dd; realAng = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const sts = world.layout.stations, nxt = sts[st.index + 1] || sts[st.index - 1], ng = nxt && STATION_GEO[nxt.id], sgn = sts[st.index + 1] ? 1 : -1;
  const toward = ng ? Math.atan2(...(() => { const v = ll(ng.lat, ng.lon); return [v[1] * sgn, v[0] * sgn]; })()) : 0;
  if (realAng == null) realAng = toward; else { const a2 = realAng + PI, dA = (x) => Math.abs(Math.atan2(Math.sin(x - toward), Math.cos(x - toward))); if (dA(a2) < dA(realAng)) realAng = a2; }
  const p0 = P.at(st.s, {}), gameAng = -p0.h, rot = gameAng - realAng, cr = Math.cos(rot), sr = Math.sin(rot);
  const toWorld = (lat, lon) => { const [e, n] = ll(lat, lon), x = e * cr - n * sr, nz = e * sr + n * cr; return [p0.x + x, p0.z - nz]; };
  // track-space (s,d) of a world point, by projecting onto the nearby line
  const sd = (x, z) => { let bs = st.s, bd = 1e9; for (let s = st.s - 1300; s <= st.s + 1300; s += 25) { if (s < 0 || s > P.length - 1) continue; const q = P.at(s, {}), dd = (x - q.x) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; bs = s; } } for (let s = bs - 25; s <= bs + 25; s += 2.5) { if (s < 0 || s > P.length - 1) continue; const q = P.at(s, {}), dd = (x - q.x) ** 2 + (z - q.z) ** 2; if (dd < bd) { bd = dd; bs = s; } } const q = P.at(bs, {}); return [bs, -(x - q.x) * Math.sin(q.h) + (z - q.z) * Math.cos(q.h)]; };
  const bench = st.zone.slope ? hillBench(world.route, st) : null;
  if (!bench) g.add(urbanGround(F, st, 900, 650, world.region, 26));
  const R = 1100, keep = (s, d) => Math.abs(s - st.s) < R && Math.abs(d) > (s > st.s0 - 30 && s < st.s1 + 30 ? 42 : 24) && !world.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 20);
  const est = { apartments: 18, residential: 9, house: 6.5, detached: 6.5, commercial: 12, retail: 8, office: 15, industrial: 9, warehouse: 9, school: 10, hospital: 16, temple: 11, church: 12, mosque: 12, train_station: 10, yes: 0 };
  let n = 0, nEst = 0;
  const osmReg = world.region === 'grand' ? (st.region || dominantRegionAt(world.route, st.s)) : world.region;
  const S = cityLook(st, osmReg);
  for (const b of data.buildings) {
    const fp = b.c.map(([a, o]) => toWorld(a, o)); if (fp.length > 3 && fp[0][0] === fp[fp.length - 1][0] && fp[0][1] === fp[fp.length - 1][1]) fp.pop(); if (fp.length < 3) continue;
    const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length, cz = fp.reduce((s, p) => s + p[1], 0) / fp.length, [s, d] = sd(cx, cz);
    if (!keep(s, d)) continue;
    let h = b.h || (b.lv ? b.lv * FLOOR + 0.6 : 0); if (!h) { h = est[b.type] || 6 + r() * 6; nEst++; }
    const floors = Math.max(1, Math.round(h / FLOOR)), type = b.type;
    const style = /commercial|retail|office|supermarket|kiosk/.test(type) ? wl(r, S.f.office) : /industrial|warehouse|factory|shed/.test(type) ? 'shed' : wl(r, floors > 9 ? S.f.tower : floors > 4 ? S.f.apt : S.f.row);
    const levels = fp.map(([x,z]) => world.ground.height(...sd(x,z)));
    const low=Math.min(...levels), high=Math.max(...levels);
    if (bench && high-low>.38) continue;
    const base = bench ? high : low;
    B.lod = Math.abs(d) < 150 ? 0 : 1; B.num = 1 + (n * 47) % 120; B.prism(fp, base, h, L[style], /commercial|retail/.test(type) ? L.shops : style === 'shed' ? L.shed : L.doors, C(S.pal[Math.floor(r() * S.pal.length)]), r);
    if (++n % 60 === 0) yield;
  }
  const W = { motorway: 14, trunk: 12, primary: 10, secondary: 8.5, tertiary: 7, residential: 5.5, unclassified: 5.5, living_street: 4.5, service: 3.5, road: 5 };
  for (const rd of data.roads) {
    let pts=[];
    const flush = () => {
      if (pts.length>=2) ribbon(F,pts,W[rd.cls.replace('_link','')] || 5,roadMat,g);
      pts=[];
    };
    for (const [a,o] of rd.c) {
      const [s,d]=sd(...toWorld(a,o));
      if (Math.abs(s-st.s)>=(bench?.half ?? R) || Math.abs(d)<=10 || (bench && Math.abs(d)>bench.width)) { flush(); continue; }
      if (pts.length && Math.sign(pts.at(-1)[1])!==Math.sign(d)) flush();
      pts.push([s,d]);
    }
    flush();
  }
  const water = waterMaterial(0x2c5052);
  for (const wa of data.water) { const fp = wa.c.map(([a, o]) => toWorld(a, o)); const c = fp.reduce((s, p) => [s[0] + p[0] / fp.length, s[1] + p[1] / fp.length], [0, 0]), [s, d] = sd(...c); if (!keep(s, d)) continue; const tris = THREE.ShapeUtils.triangulateShape(fp.map(([x, z]) => new THREE.Vector2(x, z)), []), pos = [], y = world.ground.height(s, d) + 0.15; for (const t of tris) for (const k of t) pos.push(fp[k][0], y, fp[k][1]); const geo2 = new THREE.BufferGeometry(); geo2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo2.computeVertexNormals(); const nm = geo2.attributes.normal; for (let i = 0; i < nm.count; i++) nm.setXYZ(i, 0, 1, 0); const uv = new Float32Array(pos.length / 3 * 2); geo2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.add(new THREE.Mesh(geo2, water)); }
  for (const ww of data.waterways) { const pts = ww.c.map(([a, o]) => sd(...toWorld(a, o))).filter(([s, d]) => Math.abs(s - st.s) < R && Math.abs(d) > 14); if (pts.length >= 2) ribbon(F, pts, ww.cls === 'river' ? 24 : ww.cls === 'canal' ? 10 : 4, water, g); }
  yield* B.buildGen(g);
  g.userData.stats = { buildings: n, estimated: nEst, roads: data.roads.length };
  g.userData.zones = [{ s0: st.s - R, s1: st.s + R, d0: -R, d1: R }];
  return g;
}
