// Continuous track geometry swept along the alignment: two 60 kg rails, PSC sleepers with
// clips (instanced), ballast shoulders and 25 kV overhead equipment.
import { THREE, PI, canvasTex, rng } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PREFAB } from './props.js';

const RAIL = [[-0.075, -0.172], [0.075, -0.172], [0.075, -0.160], [0.012, -0.140], [0.008, -0.06], [0.036, -0.045], [0.036, -0.006], [0.03, 0], [-0.03, 0], [-0.036, -0.006], [-0.036, -0.045], [-0.008, -0.06], [-0.012, -0.140], [-0.075, -0.160]];
const GAUGE_C = 0.874;
let ballastTex;
export const TRACK_MAT = {};
// height field -> tangent-space normal map (for ballast stones and concrete)
function normalFrom(hf, W, H, k = 2.5) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const hl = hf[y * W + ((x - 1 + W) % W)], hr = hf[y * W + ((x + 1) % W)], hu = hf[((y - 1 + H) % H) * W + x], hd = hf[((y + 1) % H) * W + x];
    let nx = (hl - hr) * k, ny = (hu - hd) * k, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * W + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = nz * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
export function initTrackMaterials(lite = false) {
  TRACK_MAT._off = {}; // polygon-offset clones for network tracks are rebuilt with the materials
  TRACK_MAT.lite = lite; // phones / Low: plain box sleepers (12 triangles) and no rail clips (sub-pixel at those resolutions)
  if (TRACK_MAT.rail) return TRACK_MAT;
  // ballast: packed angular granite chips with baked mipmapped sleepers (anti-Moire far bed)
  const BW = 512, hf = new Float32Array(BW * BW), r = rng(5);
  ballastTex = canvasTex(BW, BW, (g, w, h) => {
    g.fillStyle = '#6f6b66'; g.fillRect(0, 0, w, h);
    // Mipmapped sleeper bands along u (8 sleepers per 4.8 m repeat) within sleeper width (|d| <= 1.35 / 2.55)
    const y0 = Math.round((0.5 - 1.35 / 5.1) * h), yH = Math.round((2.70 / 5.1) * h);
    for (let k = 0; k < 8; k++) {
      const cx = (k / 8) * w, sw = Math.round((0.24 / 4.8) * w);
      for (const ox of [cx - sw / 2, cx - sw / 2 + w, cx - sw / 2 - w]) {
        if (ox + sw <= 0 || ox >= w) continue;
        g.fillStyle = '#979289';
        g.fillRect(ox, y0, sw, yH);
        g.fillStyle = 'rgba(42, 38, 34, 0.35)';
        g.fillRect(ox, y0, 2, yH); g.fillRect(ox + sw - 2, y0, 2, yH);
      }
    }
    for (let i = 0; i < 5200; i++) {
      const cx = r() * w, cy = r() * h, rad = 3 + r() * 7, sq = 0.55 + r() * 0.4, ang = r() * PI, c = 95 + r() * 120, warm = (r() - 0.5) * 16;
      g.save(); g.translate(cx, cy); g.rotate(ang); const gr = g.createRadialGradient(-rad * 0.3, -rad * 0.3, 0, 0, 0, rad);
      gr.addColorStop(0, `rgba(${c + 25 + warm | 0},${c + 22 | 0},${c + 18 - warm | 0},0.82)`); gr.addColorStop(1, `rgba(${c * 0.62 + warm | 0},${c * 0.6 | 0},${c * 0.58 - warm | 0},0.72)`);
      g.fillStyle = gr; g.beginPath(); const sides = 5 + Math.floor(r() * 3); for (let k = 0; k < sides; k++) { const a = (k / sides) * PI * 2, rr = rad * (0.75 + r() * 0.3); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * sq); } g.closePath(); g.fill(); g.restore();
      for (let yy = -rad; yy <= rad; yy++) for (let xx = -rad; xx <= rad; xx++) { const d = Math.hypot(xx, yy / sq) / rad; if (d < 1) { const X = ((cx + xx) | 0 + BW) % BW, Y = ((cy + yy) | 0 + BW) % BW; hf[((Y % BW) + BW) % BW * BW + ((X % BW) + BW) % BW] = Math.max(hf[((Y % BW) + BW) % BW * BW + ((X % BW) + BW) % BW], (1 - d * d) * rad * 0.12); } }
    }
  });
  ballastTex.wrapS = ballastTex.wrapT = THREE.RepeatWrapping;
  const ballastN = normalFrom(hf, BW, BW, 2.2);
  TRACK_MAT.ballast = new THREE.MeshStandardMaterial({ map: ballastTex, normalMap: ballastN, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.96, vertexColors: true });
  // rails: bright worn running band, steel head, rusty web and foot (colours per profile vertex)
  TRACK_MAT.rail = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.65, side: THREE.DoubleSide });
  TRACK_MAT.railTop = new THREE.MeshStandardMaterial({ color: 0xdfe2e4, roughness: 0.14, metalness: 1 });
  // PSC sleepers: weathered concrete with aggregate speckle, normal map & smooth distance sink to prevent Moire aliasing
  const SW = 256, shf = new Float32Array(SW * SW), r2 = rng(9);
  const sTex = canvasTex(SW, SW, (g, w, h) => { g.fillStyle = '#b3afa6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4000; i++) { const x = r2() * w, y = r2() * h, c = 120 + r2() * 90, s2 = 0.6 + r2() * 1.8; g.fillStyle = `rgba(${c},${c - 3},${c - 8},0.6)`; g.fillRect(x, y, s2, s2); shf[(y | 0) * SW + (x | 0)] = r2() * 0.6; } for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(90,70,50,${0.05 + r2() * 0.1})`; g.beginPath(); g.ellipse(r2() * w, r2() * h, 10 + r2() * 30, 4 + r2() * 10, 0, 0, PI * 2); g.fill(); } });
  sTex.wrapS = sTex.wrapT = THREE.RepeatWrapping;
  TRACK_MAT.sleeper = new THREE.MeshStandardMaterial({ map: sTex, normalMap: normalFrom(shf, SW, SW, 2), roughness: 0.93, vertexColors: true });
  TRACK_MAT.sleeper.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 trPos = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        trPos = batchingMatrix * trPos;
      #endif
      #ifdef USE_INSTANCING
        trPos = instanceMatrix * trPos;
      #endif
      vec4 mvCheck = modelViewMatrix * trPos;
      transformed.y -= smoothstep(24.0, 52.0, length(mvCheck.xyz)) * 0.15;
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        mvPosition = batchingMatrix * mvPosition;
      #endif
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`
    );
  };
  TRACK_MAT.sleeper.customProgramCacheKey = () => 'ir-sleeper-sink';
  TRACK_MAT.clip = new THREE.MeshStandardMaterial({ color: 0x2b2e32, roughness: 0.55, metalness: 0.6 });
  TRACK_MAT.wire = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.4, metalness: 0.85 });
  TRACK_MAT.mast = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.5 });
  TRACK_MAT.sleeperGeo = sleeperGeometry(); if (lite) { const bb = new THREE.Box3().setFromBufferAttribute(TRACK_MAT.sleeperGeo.attributes.position), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()); TRACK_MAT.sleeperGeo.dispose(); TRACK_MAT.sleeperGeo = new THREE.BoxGeometry(sz.x, sz.y, sz.z).translate(c.x, c.y, c.z); } TRACK_MAT.sleeperGeo.userData.shared = true;
  TRACK_MAT.clipGeo = clipGeometry(); TRACK_MAT.clipGeo.userData.shared = true;
  return TRACK_MAT;
}
// PSC sleeper: trapezoidal section, deeper under the rail seats and slimmer at the centre, chamfered top,
// with dark rubber rail pads; local frame x along the track, z across, y up (top at y = +0.1)
function sleeperGeometry() {
  const L = 2.75, segs = [-1.375, -1.2, -0.95, -0.55, 0, 0.55, 0.95, 1.2, 1.375], pos = [], uv = [], col = [], idx = [];
  const sec = (z) => { const az = Math.abs(z), deep = az > 0.6 && az < 1.15 ? 1 : 0.93; const bw = 0.25, tw = 0.17 + (az > 0.6 ? 0.03 : 0), h = 0.2 * deep; return [[-bw / 2, -0.1], [bw / 2, -0.1], [tw / 2 + 0.01, -0.1 + h - 0.015], [tw / 2 - 0.01, -0.1 + h], [-tw / 2 + 0.01, -0.1 + h], [-tw / 2 - 0.01, -0.1 + h - 0.015]]; };
  segs.forEach((z, i) => { sec(z).forEach(([x, y], j) => { pos.push(x, y, z); uv.push(z / L * 2 + 0.5, j / 6); const seat = Math.abs(Math.abs(z) - 0.874) < 0.13 && y > 0.05 ? 0.25 : 1; col.push(seat, seat, seat); }); });
  const n = 6; for (let i = 0; i < segs.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
  for (const [i0, flip] of [[0, true], [(segs.length - 1) * n, false]]) for (let j = 1; j < n - 1; j++) idx.push(...(flip ? [i0, i0 + j + 1, i0 + j] : [i0, i0 + j, i0 + j + 1]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}
// elastic rail clip (ERC): a bent steel bar that presses the rail foot, plus its cast-iron insert
// Rail clips are a hand's width across: kept in 40 m lengths so only those near enough to see are drawn, instead of
// every clip of a 200 m block.
const CLIP_RUN = 4 * 66, CLIP_REACH = 125;
function addClips(g, all, M) {
  if (M.lite) { all.dispose(); return; }
  const src = all.instanceMatrix.array;
  for (let a = 0; a < all.count; a += CLIP_RUN) {
    const n = Math.min(CLIP_RUN, all.count - a), im = new THREE.InstancedMesh(all.geometry, all.material, n); im.instanceMatrix.array.set(src.subarray(a * 16, (a + n) * 16));
    const mid = (a + (n >> 1)) * 16; im.userData.nearAt = new THREE.Vector3(src[mid + 12], src[mid + 13], src[mid + 14]); im.userData.nearOnly = CLIP_REACH; g.add(im);
  }
  all.dispose();
}
function clipGeometry() {
  const c = new THREE.CatmullRomCurve3([[-0.05, 0.0, 0.03], [0.02, 0.0, 0.035], [0.05, 0.02, 0.0], [0.02, 0.035, -0.03], [-0.04, 0.03, -0.02], [-0.06, 0.0, 0.02]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const bar = new THREE.TubeGeometry(c, 7, 0.01, 3, false), ins = new THREE.BoxGeometry(0.07, 0.03, 0.06); ins.translate(-0.01, -0.01, 0.05);
  const parts = [bar, ins].map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; });
  return mergeGeometries(parts);
}
// Sweep a 2D profile (in d,y) along the path between s0 and s1. Returns a BufferGeometry.
export function sweep(path, s0, s1, profile, { step = 2, dOff = 0, yOff = 0, uScale = 1, vScale = 1, vOff = 0, flatV = false, closed = false, colors = null, dFn = null } = {}) {
  const pos = [], uv = [], idx = [], col = [], p = {}, n = profile.length;
  const rows = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
  for (let r = 0; r < rows; r++) {
    const s = s0 + (s1 - s0) * r / (rows - 1); path.at(s, p);
    const rx = -Math.sin(p.h), rz = Math.cos(p.h), lat = dFn ? dFn(s) : 0;
    for (let i = 0; i < n; i++) { const [d, y] = profile[i], dd = d + dOff + lat; pos.push(p.x + rx * dd, p.y + y + yOff, p.z + rz * dd); uv.push(s * uScale, d * vScale + (flatV ? vOff : y * vScale)); if (colors) { const c = colors[i], k = 0.97 + 0.04 * Math.sin(s * 0.37 + i) * Math.sin(s * 0.11); col.push(c[0] * k, c[1] * k, c[2] * k); } }
  }
  const segs = closed ? n : n - 1;
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < segs; i++) { const a = r * n + i, b = r * n + ((i + 1) % n); idx.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const BALLAST = [[-2.55, -0.66], [-2.18, -0.44], [-1.78, -0.27], [-1.45, -0.225], [-0.95, -0.245], [-0.35, -0.25], [0.35, -0.25], [0.95, -0.245], [1.45, -0.225], [1.78, -0.27], [2.18, -0.44], [2.55, -0.66]];
const BALLAST_OPTS = { step: 4, uScale: 1 / 4.8, vScale: 1 / 5.1, vOff: 0.5, flatV: true, colors: null };
// toe of the shoulder fouled with soil, clean stone on the shoulders, rusty brake dust under the rails and in the four-foot
const BALLAST_C = [[0.62, 0.52, 0.42], [0.82, 0.76, 0.68], [0.98, 0.96, 0.93], [1, 0.98, 0.95], [0.86, 0.76, 0.66], [0.8, 0.7, 0.6], [0.8, 0.7, 0.6], [0.86, 0.76, 0.66], [1, 0.98, 0.95], [0.98, 0.96, 0.93], [0.82, 0.76, 0.68], [0.62, 0.52, 0.42]];
BALLAST_OPTS.colors = BALLAST_C;
const RAIL_C = RAIL.map(([x, y]) => (y > -0.012 ? [0.78, 0.78, 0.78] : y > -0.05 ? [0.5, 0.48, 0.46] : [0.45, 0.3, 0.2]));
export function trackChunk(path, s0, s1, { bridges = [], electrified = true, tunnels = [], mastAt = null } = {}) {
  const g = new THREE.Group(), M = TRACK_MAT;
  // ballast, skipped over bridge decks
  let a = s0;
  const cuts = bridges.map((b) => [b.s - b.len / 2, b.s + b.len / 2]).filter(([x, y]) => y > s0 && x < s1).sort((p, q) => p[0] - q[0]);
  for (const [x, y] of cuts) { if (x > a) g.add(mk(sweep(path, a, x, BALLAST, BALLAST_OPTS), M.ballast)); a = Math.max(a, y); }
  if (a < s1) g.add(mk(sweep(path, a, s1, BALLAST, BALLAST_OPTS), M.ballast));
  for (const side of [-1, 1]) {
    g.add(mk(sweep(path, s0, s1, RAIL, { step: 2, dOff: side * GAUGE_C, closed: true, colors: RAIL_C }), M.rail, true));
    g.add(mk(sweep(path, s0, s1, [[-0.028, 0.002], [0.028, 0.002]], { step: 2, dOff: side * GAUGE_C }), M.railTop));
  }
  const sp = 0.6, n0 = Math.ceil(s0 / sp), n1 = Math.floor((s1 - 0.001) / sp), N = Math.max(0, n1 - n0 + 1);
  const sl = new THREE.InstancedMesh(M.sleeperGeo, M.sleeper, N), cl = new THREE.InstancedMesh(M.clipGeo, M.clip, N * 4);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = {}, v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), q2 = new THREE.Quaternion(), e2 = new THREE.Euler(), tint = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const s = (n0 + i) * sp; path.at(s, p); e.set(0, -p.h, 0); q.setFromEuler(e);
    m4.compose(v.set(p.x, p.y - 0.272, p.z), q, one); sl.setMatrixAt(i, m4); sl.setColorAt(i, tint.setScalar(0.88 + ((i * 7919) % 97) / 97 * 0.2));
    let k = 0; const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    for (const d of [-GAUGE_C - 0.1, -GAUGE_C + 0.1, GAUGE_C - 0.1, GAUGE_C + 0.1]) { const qq = q2.setFromEuler(e2.set(0, -p.h + (d > -GAUGE_C && d < GAUGE_C ? (d < 0 ? PI / 2 : -PI / 2) : (d < 0 ? -PI / 2 : PI / 2)), 0)); m4.compose(v.set(p.x + rx * d, p.y - 0.165, p.z + rz * d), qq, one); cl.setMatrixAt(i * 4 + k++, m4); }
  }
  sl.receiveShadow = true; sl.userData.nearOnly = 490; g.add(sl); addClips(g, cl, M);
  if (electrified) g.add(oheChunk(path, s0, s1, tunnels, { mastAt }));
  return g;
}
function mk(geo, mat, cast = false) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; return m; }
export const SPAN = 45, CW = 5.55, MW = 6.95;
const stagger = (k) => (k & 1 ? 0.2 : -0.2);
// Collect OHE masts (matrices) and wires (tube vertices) for one track piece. mastAt(s) returns +1 (mast on the
// right of the track), -1 (left, rotated to face the track) or 0 (no mast here: under a canopy, on a turnout).
export function oheCollect(path, s0, s1, tunnels, dFn, mastAt, out) {
  const p = {}, dF = dFn || (() => 0), side = mastAt || (() => 1);
  const inTunnel = (s) => tunnels.some((t) => s > t.s0 - 2 && s < t.s1 + 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let k = Math.ceil(s0 / SPAN); k <= Math.floor((s1 - 0.001) / SPAN); k++) {
    const s = k * SPAN; if (inTunnel(s)) continue; const sd = side(s); if (!sd) continue;
    path.at(s, p); const d = dF(s); e.set(0, -p.h + (sd < 0 ? PI : 0), 0); q.setFromEuler(e);
    out.masts.push(new THREE.Matrix4().compose(v.set(p.x - Math.sin(p.h) * d, p.y, p.z + Math.cos(p.h) * d), q, one));
  }
  const pos = out.pos, idx = out.idx;
  const addTube = (pts, r) => {
    const base = pos.length / 3, seg = 4;
    for (const P of pts) for (let i = 0; i < seg; i++) { const a = i / seg * PI * 2; pos.push(P.x, P.y + Math.sin(a) * r, P.z + Math.cos(a) * r); }
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const a = base + j * seg + i, b = base + j * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
  };
  const pt = (s, d, up) => path.world(s, d + dF(s), up, new THREE.Vector3());
  for (let k = Math.floor(s0 / SPAN); k * SPAN < s1; k++) {
    const sa = Math.max(k * SPAN, s0), sb = Math.min((k + 1) * SPAN, s1);
    if (sb - sa < 0.5) continue;
    const cw = [], mw = [], n = Math.max(2, Math.ceil((sb - sa) / 5));
    for (let i = 0; i <= n; i++) {
      const s = sa + (sb - sa) * i / n, t = (s - k * SPAN) / SPAN, d = stagger(k) * (1 - t) + stagger(k + 1) * t;
      cw.push(pt(s, d, CW)); mw.push(pt(s, d, MW - 1.25 * 4 * t * (1 - t)));
      if (i > 0 && i < n && i % 2 === 0) addTube([pt(s, d, CW), pt(s, d, MW - 1.25 * 4 * t * (1 - t))], 0.005);
    }
    addTube(cw, 0.008); addTube(mw, 0.008);
  }
}
function oheChunk(path, s0, s1, tunnels, o = {}) {
  const g = new THREE.Group(), M = TRACK_MAT, col = { masts: [], pos: [], idx: [] };
  oheCollect(path, s0, s1, tunnels, o.dFn || null, o.mastAt || null, col);
  const inst = new THREE.InstancedMesh(PREFAB.ohe, M.mast, col.masts.length); col.masts.forEach((m, i) => inst.setMatrixAt(i, m));
  inst.castShadow = true; g.add(inst);
  const pos = col.pos, idx = col.idx;
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setIndex(idx); wg.computeVertexNormals();
  g.add(new THREE.Mesh(wg, M.wire));
  return g;
}

// All network tracks other than the surveyed main line (second main, loops, turnouts, goods siding, branch) for
// one chunk, merged per material so a busy station costs the same handful of draw calls as plain line.
export function netTrackChunk(...a) { const it = netTrackGen(...a); let r; while (!(r = it.next()).done); return r.value; }
export function* netTrackGen(path, s0, s1, net, { bridges = [], electrified = true, tunnels = [] } = {}) {
  const g = new THREE.Group(), M = TRACK_MAT, geo = { ballast: [], rail: [], top: [] }, geoO = { ballast: [], rail: [], top: [] }, slp = [], slpO = [], ohe = { masts: [], pos: [], idx: [] }, buffers = [];
  // turnouts and loop tracks are drawn with a polygon offset so where they overlap the main line (near the switch toes,
  // ballast shoulders) the main line always wins the depth test instead of flickering on low-precision depth buffers
  const OFF = (M._off ||= {}), off = (k) => { if (OFF[k]) return OFF[k]; const m = M[k].clone(); m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 2; if (M[k].onBeforeCompile) { m.onBeforeCompile = M[k].onBeforeCompile; if (M[k].customProgramCacheKey) m.customProgramCacheKey = M[k].customProgramCacheKey; } return (OFF[k] = m); };
  const cutsAll = bridges.map((b) => [b.s - b.len / 2, b.s + b.len / 2]).sort((p, q) => p[0] - q[0]);
  for (const sec of net.graph.sections) {
    if (sec.line === 'L1' || sec.s1 <= s0 || sec.s0 >= s1) continue;
    const a = Math.max(s0, sec.s0), b = Math.min(s1, sec.s1); if (b - a < 0.2) continue;
    yield;
    const dFn = (s) => sec.d(s), main = sec.kind === 'main', yb = main ? 0 : -0.02, G = main ? geo : geoO, SL = main ? slp : slpO;
    let x0 = a;
    const st = sec.d0 === sec.d1 ? 2 : 1.5;
    const bOpts = { ...BALLAST_OPTS, step: sec.d0 === sec.d1 ? 4 : 1.5, dFn, yOff: yb };
    for (const [x, y] of cutsAll) { if (y <= a || x >= b) continue; if (x > x0) G.ballast.push(sweep(path, x0, x, BALLAST, bOpts)); x0 = Math.max(x0, y); }
    if (x0 < b) G.ballast.push(sweep(path, x0, b, BALLAST, bOpts));
    for (const side of [-1, 1]) {
      G.rail.push(sweep(path, a, b, RAIL, { step: st, dOff: side * GAUGE_C, closed: true, colors: RAIL_C, dFn }));
      G.top.push(sweep(path, a, b, [[-0.028, 0.002], [0.028, 0.002]], { step: st, dOff: side * GAUGE_C, dFn }));
    }
    yield;
    for (let s = Math.ceil(a / 0.6) * 0.6; s < b; s += 0.6) {
      const d = dFn(s);
      // a turnout shares bearers with the track it leaves: skip its own sleepers where they would lie on top of another track's
      if (sec.turnout && net.graph.at(s).some((t) => t !== sec && s >= t.s0 && s <= t.s1 && Math.abs(t.d(s) - d) < 2.8)) continue;
      SL.push([s, d, Math.atan(dFn(s + 0.5) - dFn(s - 0.5)), yb]);
    }
    if (electrified && sec.kind !== 'siding') oheCollect(path, a, b, tunnels, dFn, sec.turnout ? () => 0 : (s) => net.mastSide(s, dFn(s), sec), ohe);
    if (sec.line === 'G1' && !sec.next.length && sec.s1 <= s1 && sec.s1 >= s0) buffers.push([sec.s1, sec.d1]);
  }
  for (const [GG, o] of [[geo, false], [geoO, true]]) for (const [k, mk, cast] of [['ballast', 'ballast', false], ['rail', 'rail', true], ['top', 'railTop', false]]) if (GG[k].length) { yield; const m = new THREE.Mesh(mergeGeometries(GG[k]), o ? off(mk) : M[mk]); m.receiveShadow = true; m.castShadow = cast; g.add(m); GG[k].forEach((x) => x.dispose()); }
  for (const [list, o] of [[slp, false], [slpO, true]]) if (list.length) { yield; yield* sleepers(list, o); }
  function* sleepers(slp, o) {
    const sl = new THREE.InstancedMesh(M.sleeperGeo, o ? off('sleeper') : M.sleeper, slp.length), cl = new THREE.InstancedMesh(M.clipGeo, o ? off('clip') : M.clip, slp.length * 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = {}, v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), tint = new THREE.Color(), q2 = new THREE.Quaternion(), e2 = new THREE.Euler();
    for (let i = 0; i < slp.length; i++) { const [s, d, yaw, yb] = slp[i]; if (i % 220 === 219) yield;
      path.at(s, p); const h = p.h + yaw, rx = -Math.sin(p.h), rz = Math.cos(p.h), cx = p.x + rx * d, cz = p.z + rz * d;
      q.setFromEuler(e.set(0, -h, 0)); m4.compose(v.set(cx, p.y - 0.272 + yb, cz), q, one); sl.setMatrixAt(i, m4); sl.setColorAt(i, tint.setScalar(0.88 + ((i * 7919) % 97) / 97 * 0.2));
      const ux = -Math.sin(h), uz = Math.cos(h); let k = 0;
      for (const dd of [-GAUGE_C - 0.1, -GAUGE_C + 0.1, GAUGE_C - 0.1, GAUGE_C + 0.1]) { q2.setFromEuler(e2.set(0, -h + (dd > -GAUGE_C && dd < GAUGE_C ? (dd < 0 ? PI / 2 : -PI / 2) : (dd < 0 ? -PI / 2 : PI / 2)), 0)); m4.compose(v.set(cx + ux * dd, p.y - 0.165 + yb, cz + uz * dd), q2, one); cl.setMatrixAt(i * 4 + k++, m4); }
    }
    sl.receiveShadow = true; sl.userData.nearOnly = 490; g.add(sl); addClips(g, cl, M);
  }
  if (ohe.masts.length) { const inst = new THREE.InstancedMesh(PREFAB.ohe, M.mast, ohe.masts.length); ohe.masts.forEach((m, i) => inst.setMatrixAt(i, m)); inst.castShadow = true; g.add(inst); }
  if (ohe.pos.length) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(ohe.pos, 3)); wg.setIndex(ohe.idx); wg.computeVertexNormals(); g.add(new THREE.Mesh(wg, M.wire)); }
  for (const [s, d] of buffers) { // buffer stop at the dead end of the goods siding
    const p = path.world(s, d, 0), f = new THREE.Group(); f.position.set(p.x, p.y, p.z); f.rotation.y = -p.h;
    const bm = new THREE.MeshStandardMaterial({ color: 0xb8261c, roughness: 0.6 }); bm.userData.own = true;
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 3.0), bm); blk.position.set(0.4, 0.3, 0); blk.castShadow = true; f.add(blk);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 2.6), M.clip); beam.position.set(0.05, 0.8, 0); f.add(beam); g.add(f);
  }
  return g;
}
