// Creatures: smooth procedural people and animals with a two-bone GPU rig.
// Every body is built from tapered capsules, lathed torsos/skirts, ellipsoids and swept tubes (horns, tails,
// braids, pallus) and merged into one geometry per kind. Each vertex carries its rig data:
//   limb    which bone it hangs from (see L below)
//   zone    colour slot (0 baked colour, 1 top garment, 2 lower garment, 3 skin, 4 hair, 5 accent)
//   pivot   the joint it rotates about, joint2.xyz the parent joint, joint2.w the knee direction
// The vertex shader runs walk / idle / talk / wave / work / sit / graze / run / rest cycles per instance, so
// hundreds of people and animals animate in a few instanced draws. Characters face +X, up +Y, left -Z.
import { rimLight } from './surface.js';
import { THREE, V3, PI, clamp } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { shared } from './props.js';
import { CAST, castFor, folk, folkReady, plays, PLAYS } from './folk.js';

const C = (h) => new THREE.Color(h);
export const trainSeg = { a: { value: new V3(1e9, 0, 0) }, b: { value: new V3(1e9, 0, 1) } };
export const MODE = { idle: 0, walk: 1, wave: 2, work: 3, graze: 4, sit: 5, talk: 6, run: 7, rest: 8, ride: 9, pedal: 10, ...PLAYS };
// bones
const L = { body: 0, thighL: 1, thighR: 2, armL: 3, armR: 4, aHead: 5, upper: 6, shinL: 7, shinR: 8, foreL: 9, foreR: 10, head: 11, tail: 12, skirt: 13 };

/* ---------------- geometry primitives ---------------- */
const UP = new V3(0, 1, 0);
let SEG = 10; // radial segments (lowered for low-detail builds)
function prep(g) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!g.index) { const n = g.attributes.position.count, ix = []; for (let i = 0; i < n; i++) ix.push(i); g.setIndex(ix); } return g; }
// tapered capsule from a to b, radii r0 -> r1, optional elliptical cross-section (sx across, sz depth in local frame)
function seg(a, b, r0, r1, sx = 1, sz = 1, n = SEG) {
  const dir = new V3().subVectors(b, a), len = dir.length(); dir.normalize();
  const g = new THREE.CapsuleGeometry(1, len, 1, n), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const yc = clamp(y, -len / 2, len / 2), t = (yc + len / 2) / len, r = r0 + (r1 - r0) * t;
    y = yc + (y - yc) * r; p.setXYZ(i, x * r * sz, y, z * r * sx);
  }
  g.computeVertexNormals();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir); g.applyQuaternion(q); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return prep(g);
}
function rbox(x, y, z, w, h, d, r = 0.02, ry = 0) { const g = new RoundedBoxGeometry(w, h, d, 2, r); if (ry) g.rotateY(ry); g.translate(x, y, z); return prep(g); }
function ell(x, y, z, rx, ry, rz, w = SEG + 2, h = (SEG >> 1) + 3, rot = null) {
  // tiny features (eyes, brows, lips) stay cheap, and vanish from the distant LOD
  const big = Math.max(rx, ry, rz); if (big < 0.03) { if (SEG <= 5) return null; w = 6; h = 4; } else if (big < 0.07) { w = Math.min(w, SEG); h = Math.min(h, (SEG >> 1) + 2); }
  const g = new THREE.SphereGeometry(1, w, h); g.scale(rx, ry, rz); if (rot) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot))); g.translate(x, y, z); return prep(g);
}
// lathe about Y: profile [[r, y], ...]; cross-section scaled (sx along X = depth, sz along Z = width); wob adds folds
function smoothProf(prof, k = 3) { if (prof.length < 3) return prof; const c = new THREE.SplineCurve(prof.map(([a, b]) => new THREE.Vector2(a, b))); return c.getPoints((prof.length - 1) * k).map((v) => [v.x, v.y]); }
function lat(prof, sx = 1, sz = 1, n = SEG + 2, wob = null) {
  prof = smoothProf(prof, SEG > 6 ? 2 : 1);
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), n), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), z = p.getZ(i); const y = p.getY(i); if (wob) { const a = Math.atan2(z, x), k = 1 + wob(a, y); x *= k; z *= k; } p.setXYZ(i, x * sx, y, z * sz); }
  g.computeVertexNormals(); return prep(g);
}
// lathe along X (animal bodies): profile [[r, x], ...]; ry/rz scale the round section into an oval, dy(x) bends the spine
function latX(prof, ry = 1, rz = 1, dy = null, n = SEG + 6) {
  prof = smoothProf(prof, SEG > 6 ? 2 : 1);
  const g = new THREE.LatheGeometry(prof.map(([r, x]) => new THREE.Vector2(Math.max(r, 1e-4), x)), n), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), x = p.getY(i), b = p.getZ(i); p.setXYZ(i, x, a * ry + (dy ? dy(x) : 0), -b * rz); }
  g.computeVertexNormals(); return prep(g);
}
// tube swept through points with a radius per point (horns, tails, braids); flat > 1 squashes it into a ribbon
function sweep(pts, radii, n = Math.max(SEG > 6 ? 5 : 3, SEG - 3), flat = 1) {
  const curve = new THREE.CatmullRomCurve3(pts), N = Math.max(6, pts.length * 4), fr = curve.computeFrenetFrames(N, false), pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = curve.getPointAt(t), k = t * (radii.length - 1), i0 = Math.floor(k), r = radii[Math.min(i0, radii.length - 1)] + (radii[Math.min(i0 + 1, radii.length - 1)] - radii[Math.min(i0, radii.length - 1)]) * (k - i0);
    for (let j = 0; j < n; j++) { const a = (j / n) * PI * 2, nx = Math.cos(a) * r * flat, ny = Math.sin(a) * r; pos.push(c.x + fr.normals[i].x * nx + fr.binormals[i].x * ny, c.y + fr.normals[i].y * nx + fr.binormals[i].y * ny, c.z + fr.normals[i].z * nx + fr.binormals[i].z * ny); }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// hair shell: a sphere around the skull whose vertices below the hairline sink inside the head
function hairShell(cx, cy, cz, rx, ry, rz, front, back, extra = null) {
  const g = new THREE.SphereGeometry(1, SEG + 3, (SEG >> 1) + 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const line = front + (back - front) * (0.5 - 0.5 * x) - Math.abs(z) * 0.15;
    const sm = Math.min(1, Math.max(0, (y - line + 0.1) / 0.12)); let k = 0.86 + 0.14 * sm * sm * (3 - 2 * sm); if (extra) k *= extra(x, y, z);
    p.setXYZ(i, cx + x * rx * k, cy + y * ry * k, cz + z * rz * k);
  }
  g.computeVertexNormals(); return prep(g);
}

/* ---------------- part assembly ---------------- */
// part: [geo, limb, zone, colour, pivot[3], parent[4] (x,y,z,kneeSign)]
function build(parts) {
  const out = parts.filter((p) => p[0]).map(([geo, limb, zone, col, piv = [0, 0, 0], par = [0, 0, 0, 1]]) => {
    const g = geo, n = g.attributes.position.count, c = new Float32Array(n * 3), LZ = new Float32Array(n * 2), P = new Float32Array(n * 3), J = new Float32Array(n * 4), cc = C(col || '#ffffff');
    for (let i = 0; i < n; i++) { c.set([cc.r, cc.g, cc.b], i * 3); LZ[i * 2] = limb; LZ[i * 2 + 1] = zone; P.set(piv, i * 3); J.set(par, i * 4); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('lz', new THREE.BufferAttribute(LZ, 2));
    g.setAttribute('pivot', new THREE.BufferAttribute(P, 3)); g.setAttribute('joint2', new THREE.BufferAttribute(J, 4));
    return g;
  });
  const m = mergeGeometries(out); m.computeBoundingSphere(); m.userData.shared = true; return m;
}

/* ---------------- people ---------------- */
// o: { f (female), top: shirt|kurta|blouse|kameez|tee, sleeves: short|long, lower: trousers|pyjama|saree|salwar|shorts|dhoti,
//      hair: short|bun|braid|turban|helmet|long, beard, moustache, dupatta, pallu, vest, bag: suitcase|backpack|shoulder, kid }
function human(o) {
  const f = !!o.f, parts = [], add = (...a) => parts.push(a);
  const hipY = 0.92, kneeY = 0.5, ankY = 0.085, hz = f ? 0.088 : 0.095, shY = f ? 1.41 : 1.43, shZ = f ? 0.168 : 0.188, elY = shY - 0.285, wrY = elY - 0.25, waist = [0, 1.0, 0];
  const shoe = o.lower === 'saree' || o.lower === 'dhoti' || o.lower === 'salwar' ? '#6b4a33' : '#1f1a17';
  // legs
  const looseL = o.lower === 'pyjama' || o.lower === 'salwar' ? 1.25 : 1;
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? L.thighL : L.thighR, shin = s < 0 ? L.shinL : L.shinR, hip = [0, hipY, s * hz], knee = [0.012, kneeY, s * hz * 0.98];
    const legZone = o.lower === 'shorts' ? 3 : 2, shinZone = o.lower === 'shorts' || o.lower === 'dhoti' ? 3 : 2;
    if (o.lower !== 'saree') {
      add(seg(new V3(0, hipY + 0.02, s * hz), new V3(0.012, kneeY, s * hz * 0.98), 0.078 * looseL, 0.056 * looseL, 1, 1.05), thigh, o.lower === 'shorts' ? 2 : legZone, null, hip);
      if (o.lower === 'shorts') add(seg(new V3(0, hipY - 0.12, s * hz), new V3(0.006, kneeY + 0.02, s * hz * 0.98), 0.07, 0.054), thigh, 3, null, hip);
    }
    if (o.lower !== 'saree') add(seg(new V3(0.012, kneeY, s * hz * 0.98), new V3(-0.005, ankY + 0.02, s * hz * 0.96), 0.052 * (shinZone === 2 ? looseL : 1), 0.038 * (o.lower === 'salwar' ? 0.95 : shinZone === 2 ? looseL * 0.9 : 1)), shin, shinZone, null, knee, [...hip, 1]);
    add(ell(0.045, 0.038, s * hz * 0.96, 0.12, 0.042, 0.048), shin, 0, shoe, knee, [...hip, 1]);
  }
  // torso: pelvis (rigid) + upper body (bends at the waist)
  const tw = f ? 0.92 : 1, dep = 0.62;
  add(lat([[0.0, 0.84], [0.13 * tw, 0.86], [0.16 * tw, 0.92], [(f ? 0.165 : 0.155), 1.0], [0.15 * tw, 1.03]], dep, 1), L.body, o.lower === 'saree' ? 2 : o.top === 'kurta' || o.top === 'kameez' ? 1 : 2);
  const midriff = o.lower === 'saree' ? 3 : 1;
  add(lat([[0.15 * tw, 1.0], [0.148 * tw, 1.06], [0.16 * tw, 1.14]], dep, 1), L.upper, midriff, null, waist);
  add(lat([[0.158 * tw, 1.12], [0.175 * tw, 1.24], [(f ? 0.178 : 0.188), 1.33], [0.18 * tw, 1.40], [0.135 * tw, 1.46], [0.06, 1.5], [0.0, 1.51]], dep * (f ? 1.06 : 1), 1), L.upper, 1, null, waist);
  if (f && o.top !== 'kameez') add(ell(0.07, 1.27, 0, 0.06, 0.07, 0.15), L.upper, 1, null, waist);
  if (o.top === 'shirt') { add(ell(0.105, 1.3, 0, 0.004, 0.16, 0.008), L.upper, 0, '#d8d4c8', waist); add(lat([[0.157, 0.985], [0.158, 1.015]], dep, 1, SEG + 4), L.upper, 0, '#2a2420', waist); }
  if (o.top === 'kurta' || o.top === 'kameez') { // long tunic hanging over the thighs; its hem follows the legs
    const hem = o.top === 'kameez' ? 0.56 : 0.6;
    add(lat([[0.165 * tw, 1.02], [0.19, 0.9], [0.21, 0.75], [0.225, hem]], dep * 1.3, 1, SEG + 4, (a, y) => 0.025 * Math.sin(a * 7) * (1.02 - y)), L.skirt, 1, null, [0, hipY, 0]);
  }
  if (o.lower === 'dhoti') add(lat([[0.16, 1.0], [0.19, 0.9], [0.2, 0.7], [0.18, 0.42]], dep * 1.25, 1, SEG + 4, (a, y) => 0.03 * Math.sin(a * 5 + y * 8)), L.skirt, 2, null, [0, hipY, 0]);
  if (o.lower === 'saree') {
    add(lat([[0.15, 1.04], [0.18, 0.9], [0.205, 0.6], [0.235, 0.25], [0.25, 0.06], [0.235, 0.04]], dep * 1.3, 1, SEG + 6, (a, y) => 0.035 * Math.sin(a * 9) * (1.05 - y)), L.skirt, 2, null, [0, hipY, 0]);
    // pallu: from the right hip across the chest, over the left shoulder and down the back
    add(sweep([new V3(0.1, 1.0, 0.12), new V3(0.12, 1.18, 0.04), new V3(0.09, 1.38, -0.1), new V3(0.0, 1.47, -0.16), new V3(-0.1, 1.36, -0.15), new V3(-0.14, 1.1, -0.12), new V3(-0.16, 0.86, -0.13)], [0.06, 0.07, 0.07, 0.06, 0.07, 0.08, 0.08], SEG - 2, 0.22), L.upper, 5, null, waist);
  }
  if (o.dupatta) add(sweep([new V3(0.05, 1.12, -0.17), new V3(0.1, 1.42, -0.12), new V3(0.13, 1.47, 0), new V3(0.1, 1.42, 0.12), new V3(-0.02, 1.3, 0.19), new V3(-0.1, 1.0, 0.18)], [0.045, 0.05, 0.045, 0.05, 0.055, 0.06], SEG - 2, 0.25), L.upper, 5, null, waist);
  if (o.vest) { add(lat([[0.17, 1.03], [0.19, 1.2], [0.196, 1.33], [0.185, 1.42], [0.11, 1.47]], dep * 1.08, 1.04), L.upper, 5, null, waist); add(lat([[0.192, 1.16], [0.194, 1.2]], dep * 1.1, 1.06), L.upper, 0, '#e8e8e0', waist); add(lat([[0.197, 1.28], [0.197, 1.32]], dep * 1.1, 1.06), L.upper, 0, '#e8e8e0', waist); }
  // arms
  const longS = o.sleeves === 'long' || o.top === 'kurta' || o.top === 'kameez';
  for (const s of [-1, 1]) {
    const arm = s < 0 ? L.armL : L.armR, fore = s < 0 ? L.foreL : L.foreR, sh = [0, shY, s * shZ], el = [-0.01, elY, s * (shZ + 0.012)], wr = new V3(0.02, wrY, s * (shZ + 0.018));
    add(ell(0, shY - 0.01, s * (shZ - 0.012), 0.058, 0.06, 0.058), arm, o.top === 'tee' || o.top === 'shirt' || longS || o.top === 'blouse' ? 1 : 3, null, sh);
    add(seg(new V3(0, shY - 0.02, s * shZ), new V3(...el), 0.05 * (f ? 0.9 : 1), 0.04), arm, 3, null, sh);
    const sl = longS ? 0 : o.top === 'blouse' ? 0.11 : 0.16; // sleeve length
    if (longS) add(seg(new V3(0, shY - 0.02, s * shZ), new V3(...el), 0.06, 0.05), arm, 1, null, sh);
    else add(seg(new V3(0, shY - 0.02, s * shZ), new V3(-0.003, shY - 0.02 - sl, s * (shZ + 0.004)), 0.062, 0.056), arm, 1, null, sh);
    add(seg(new V3(...el), wr, 0.039 * (f ? 0.9 : 1), 0.03), fore, 3, null, el, [...sh, 1]);
    if (longS) add(seg(new V3(...el), new V3(0.016, wrY + 0.04, s * (shZ + 0.017)), 0.05, 0.042), fore, 1, null, el, [...sh, 1]);
    add(ell(0.028, wrY - 0.06, s * (shZ + 0.02), 0.032, 0.062, 0.022), fore, 3, null, el, [...sh, 1]);
    if (f && s < 0 && SEG > 5) add(lat([[0.034, wrY + 0.01], [0.035, wrY + 0.04]], 1, 1, 8), fore, 0, '#d9b23a', el, [...sh, 1]); // bangles
  }
  // neck and head
  const nk = [0, 1.5, 0], hy = f ? 1.6 : 1.62;
  add(seg(new V3(0, 1.45, 0), new V3(0.01, hy - 0.06, 0), 0.046, 0.042), L.head, 3, null, nk);
  add(ell(0.004, hy, 0, 0.098, 0.118, 0.088), L.head, 3, null, nk);
  add(ell(0.035, hy - 0.06, 0, 0.07, 0.055, 0.066), L.head, 3, null, nk);
  add(ell(0.094, hy - 0.004, 0, 0.022, 0.032, 0.016, 8, 6), L.head, 3, null, nk);
  for (const s of [-1, 1]) {
    add(ell(-0.005, hy - 0.002, s * 0.088, 0.018, 0.03, 0.012, 8, 6), L.head, 3, null, nk);
    add(ell(0.082, hy + 0.028, s * 0.034, 0.012, 0.01, 0.014, 8, 6), L.head, 0, '#17110d', nk);
    add(ell(0.088, hy + 0.05, s * 0.036, 0.008, 0.006, 0.022, 8, 4), L.head, 4, null, nk);
  }
  add(ell(0.092, hy - 0.05, 0, 0.012, 0.006, 0.026, 8, 4), L.head, 0, '#7a3f35', nk); // lips
  if (o.moustache) add(ell(0.096, hy - 0.03, 0, 0.012, 0.008, 0.036, 8, 4), L.head, 4, null, nk);
  if (o.beard) add(hairShell(0.03, hy - 0.06, 0, 0.082, 0.08, 0.078, 0.3, 0.3, (x, y) => (y > 0.25 || x < -0.3 ? 0.8 : 1.04)), L.head, 4, null, nk);
  // hair and headwear
  if (o.hair === 'turban') {
    add(ell(-0.008, hy + 0.075, 0, 0.118, 0.085, 0.11), L.head, 5, null, nk);
    add(ell(0.035, hy + 0.11, 0, 0.09, 0.07, 0.085, SEG + 2, 7, [0, 0, -0.35]), L.head, 5, null, nk);
    add(sweep([new V3(0.1, hy + 0.04, -0.09), new V3(0.11, hy + 0.1, 0), new V3(0.1, hy + 0.04, 0.09)], [0.018, 0.02, 0.018]), L.head, 5, null, nk);
  } else if (o.hair === 'bikehelmet') {
    add(hairShell(-0.005, hy + 0.0, 0, 0.13, 0.142, 0.12, -0.25, -0.62, (x, y) => (y < -0.55 ? 0.7 : 1)), L.head, 5, null, nk);
    add(ell(0.075, hy + 0.0, 0, 0.06, 0.06, 0.1, SEG + 2, 7), L.head, 0, '#101418', nk);
  } else if (o.hair === 'helmet') {
    add(hairShell(0, hy + 0.03, 0, 0.12, 0.115, 0.11, 0.1, 0.1, (x, y) => (y < 0 ? 0.4 : 1)), L.head, 0, '#f2c21b', nk);
    add(lat([[0.0, hy + 0.02], [0.14, hy + 0.025], [0.15, hy + 0.035], [0.0, hy + 0.04]], 1.1, 1, SEG + 2), L.head, 0, '#e8b416', nk);
  } else {
    const longH = o.hair === 'bun' || o.hair === 'braid' || o.hair === 'long';
    add(hairShell(-0.004, hy + 0.008, 0, 0.106, 0.128, 0.096, longH ? 0.35 : 0.45, longH ? -0.55 : -0.25), L.head, 4, null, nk);
    if (o.hair === 'bun') add(ell(-0.1, hy + 0.0, 0, 0.05, 0.048, 0.055), L.head, 4, null, nk);
    if (o.hair === 'braid') add(sweep([new V3(-0.09, hy - 0.02, 0), new V3(-0.12, hy - 0.15, 0), new V3(-0.12, 1.3, 0.01), new V3(-0.115, 1.12, 0)], [0.03, 0.026, 0.022, 0.012]), L.head, 4, null, nk);
    if (o.hair === 'long') add(lat([[0.09, hy + 0.02], [0.1, hy - 0.1], [0.085, 1.36]], 1, 1.05, SEG + 2, (a) => (Math.cos(a) > 0.3 ? -0.6 : 0)), L.head, 4, null, nk);
  }
  // luggage
  if (o.bag === 'backpack') { add(rbox(-0.17, 1.24, 0, 0.16, 0.4, 0.3, 0.05), L.upper, 0, '#2c3e66', waist); add(rbox(-0.26, 1.16, 0, 0.06, 0.18, 0.22, 0.025), L.upper, 0, '#253457', waist); for (const s of [-1, 1]) add(sweep([new V3(-0.1, 1.42, s * 0.1), new V3(0.08, 1.4, s * 0.12), new V3(0.1, 1.2, s * 0.12), new V3(-0.1, 1.06, s * 0.12)], [0.012, 0.012, 0.012, 0.012], 5, 2.5), L.upper, 0, '#1d2a48', waist); }
  if (o.bag === 'shoulder') { add(rbox(0.0, 0.98, 0.215, 0.24, 0.17, 0.07, 0.025), L.upper, 0, '#7a3b2e', waist); add(sweep([new V3(0, 1.06, 0.2), new V3(0.03, 1.38, 0.12), new V3(0, 1.46, -0.14), new V3(-0.03, 1.3, -0.17)], [0.008, 0.008, 0.008, 0.008], 5), L.upper, 0, '#5a2b20', waist); }
  if (o.bag === 'suitcase') { const el = [-0.01, elY, shZ + 0.012], sh = [0, shY, shZ]; add(rbox(0.02, wrY - 0.3, shZ + 0.09, 0.42, 0.46, 0.17, 0.035), L.foreR, 0, '#24364f', el, [...sh, 1]); add(rbox(0.02, wrY - 0.3, shZ + 0.09, 0.425, 0.03, 0.175, 0.01), L.foreR, 0, '#121a26', el, [...sh, 1]); add(seg(new V3(-0.04, wrY - 0.05, shZ + 0.04), new V3(0.08, wrY - 0.05, shZ + 0.04), 0.012, 0.012), L.foreR, 0, '#111', el, [...sh, 1]); }
  const g = build(parts); g.userData.human = true; return g;
}

/* ---------------- animals ---------------- */
// leg helper: shoulder/hip joint J, knee, foot; sign -1 for front legs (they fold backwards), +1 hind
function leg(parts, J, K, F, r0, r1, r2, pair, sign, zoneU = 1, zoneL = 2, hoof = '#2a2420', hoofR = null) {
  const up = pair ? L.thighR : L.thighL, lo = pair ? L.shinR : L.shinL;
  parts.push([seg(new V3(...J), new V3(...K), r0, r1, 1, 1.15), up, zoneU, null, J]);
  parts.push([seg(new V3(...K), new V3(...F), r1 * 0.85, r2), lo, zoneL, null, K, [...J, sign]]);
  const h = hoofR || r2 * 1.25; parts.push([ell(F[0] + 0.01, F[1] - 0.005, F[2], h * 1.1, h * 0.8, h), lo, 0, hoof, K, [...J, sign]]);
}
function bovine(kind) {
  const P = [], buf = kind === 'buffalo', bull = kind === 'bull', gs = buf ? 1.05 : bull ? 1.12 : 1;
  const H = buf ? 1.0 : 1.08; // wither-ish height of the body axis
  // barrel body: rump at -0.85, chest at 0.7
  P.push([latX([[0.0, -0.95], [0.2, -0.92], [0.3, -0.8], [0.33, -0.5], [0.35, -0.1], [0.34, 0.3], [0.3, 0.6], [0.22, 0.78], [0.0, 0.86]], 1.12 * gs, 0.82 * gs, (x) => H + 0.04 * Math.cos(x * 2) - (x > 0.4 ? (x - 0.4) * 0.15 : 0)), L.body, 1]);
  P.push([ell(-0.6, H + 0.12, 0, 0.3, 0.2, 0.26 * gs), L.body, 1]); // hips / pin bones
  if (!buf) P.push([ell(0.42, H + 0.3, 0, bull ? 0.24 : 0.18, bull ? 0.2 : 0.13, bull ? 0.14 : 0.1, 12, 8, [0, 0, -0.25]), L.body, 2]); // zebu hump
  // neck, dewlap, head (all on the head bone so it can graze)
  const nk = [0.62, H + 0.12, 0], hx = buf ? 1.08 : 1.06, hy = buf ? H - 0.05 : H + 0.14;
  P.push([seg(new V3(0.55, H + 0.12, 0), new V3(hx - 0.1, hy + 0.04, 0), 0.2 * gs, 0.13, 1.25, 0.8), L.aHead, 1, null, nk]);
  if (!buf) P.push([ell(0.78, H - 0.18, 0, bull ? 0.26 : 0.2, bull ? 0.26 : 0.2, 0.035, 10, 8, [0, 0, -0.3]), L.aHead, 1, null, nk]);
  P.push([ell(hx + 0.02, hy + 0.05, 0, 0.18, 0.13, 0.11, 12, 8, [0, 0, -0.5]), L.aHead, 2, null, nk]);
  P.push([ell(hx + 0.17, hy - 0.06, 0, 0.1, 0.09, 0.095, 10, 7, [0, 0, -0.5]), L.aHead, 2, null, nk]);
  P.push([ell(hx + 0.235, hy - 0.11, 0, 0.04, 0.05, 0.075, 8, 6), L.aHead, 0, buf ? '#161312' : '#3d3029', nk]);
  for (const s of [-1, 1]) {
    P.push([ell(hx + 0.08, hy + 0.08, s * 0.085, 0.022, 0.022, 0.02, 8, 6), L.aHead, 0, '#120e0c', nk]);
    if (buf) P.push([ell(hx - 0.03, hy + 0.04, s * 0.16, 0.08, 0.025, 0.06, 8, 6, [0.3 * s, 0, 0]), L.aHead, 2, null, nk]);
    else P.push([ell(hx - 0.02, hy + 0.06, s * 0.16, 0.1, 0.028, 0.055, 8, 6, [-0.5 * s, 0, 0.2]), L.aHead, 2, null, nk]);
    // horns: zebu cows curve up and out, bulls thicker, buffalo sweep back in flat crescents
    if (buf) P.push([sweep([new V3(hx - 0.04, hy + 0.14, s * 0.07), new V3(hx - 0.12, hy + 0.17, s * 0.24), new V3(hx - 0.32, hy + 0.12, s * 0.33), new V3(hx - 0.42, hy + 0.2, s * 0.24)], [0.05, 0.045, 0.03, 0.01], 7, 1.6), L.aHead, 0, '#2a2622', nk]);
    else P.push([sweep([new V3(hx - 0.04, hy + 0.15, s * 0.06), new V3(hx - 0.05, hy + 0.22, s * 0.15), new V3(hx + 0.0, hy + (bull ? 0.38 : 0.34), s * 0.2)], [bull ? 0.045 : 0.032, bull ? 0.032 : 0.022, 0.006]), L.aHead, 0, '#cbbd9c', nk]);
  }
  // legs: front pair at x 0.48, hind at x -0.62
  const fH = H - 0.12, hH = H - 0.05, lr = gs;
  for (const s of [-1, 1]) {
    leg(P, [0.46, fH, s * 0.12], [0.5, 0.48, s * 0.14], [0.5, 0.05, s * 0.135], 0.085 * lr, 0.055, 0.04, s < 0 ? 0 : 1, 1);
    leg(P, [-0.6, hH - 0.05, s * 0.13], [-0.5, 0.52, s * 0.15], [-0.6, 0.05, s * 0.14], 0.11 * lr, 0.055, 0.04, s < 0 ? 1 : 0, 1);
  }
  if (kind === 'cow') P.push([ell(-0.42, H - 0.36, 0, 0.13, 0.08, 0.11), L.body, 0, '#d9a08e']);
  P.push([sweep([new V3(-0.9, H + 0.08, 0), new V3(-0.95, H - 0.2, 0), new V3(-0.94, 0.55, 0), new V3(-0.93, 0.36, 0)], [0.03, 0.022, 0.016, 0.014], 6), L.tail, 1, null, [-0.9, H + 0.08, 0]]);
  P.push([ell(-0.93, 0.3, 0, 0.035, 0.09, 0.035, 8, 6), L.tail, 0, '#1a1614', [-0.9, H + 0.08, 0]]);
  const g = build(P); g.userData.rest = hH - 0.3; return g;
}
function camel() { // dromedary: one hump, long legs, curved neck
  const P = [], H = 1.75;
  P.push([latX([[0.0, -0.75], [0.22, -0.7], [0.32, -0.45], [0.34, 0.0], [0.3, 0.4], [0.2, 0.62], [0.0, 0.68]], 1.05, 0.8, (x) => H + 0.05 * Math.cos(x * 2)), L.body, 1]);
  P.push([ell(-0.05, H + 0.35, 0, 0.42, 0.33, 0.24, 14, 9), L.body, 1]);
  const nk = [0.55, H + 0.05, 0];
  P.push([sweep([new V3(0.55, H + 0.05, 0), new V3(0.95, H - 0.15, 0), new V3(1.2, H + 0.3, 0), new V3(1.25, H + 0.65, 0)], [0.16, 0.13, 0.1, 0.09], 8), L.aHead, 1, null, nk]);
  P.push([ell(1.38, H + 0.68, 0, 0.2, 0.1, 0.09, 10, 7, [0, 0, -0.25]), L.aHead, 1, null, nk]); P.push([ell(1.55, H + 0.62, 0, 0.07, 0.06, 0.07, 8, 6), L.aHead, 2, null, nk]);
  for (const s of [-1, 1]) {
    P.push([ell(1.3, H + 0.78, s * 0.07, 0.025, 0.04, 0.02, 6, 5), L.aHead, 1, null, nk]); P.push([ell(1.42, H + 0.72, s * 0.07, 0.015, 0.015, 0.012, 6, 4), L.aHead, 0, '#120e0b', nk]);
    leg(P, [0.42, H - 0.15, s * 0.14], [0.45, 0.85, s * 0.13], [0.45, 0.06, s * 0.13], 0.09, 0.05, 0.045, s < 0 ? 0 : 1, 1, 1, 1, '#4a3a2c', 0.08);
    leg(P, [-0.55, H - 0.12, s * 0.15], [-0.42, 0.9, s * 0.14], [-0.52, 0.06, s * 0.14], 0.12, 0.05, 0.045, s < 0 ? 1 : 0, 1, 1, 1, '#4a3a2c', 0.08);
  }
  P.push([sweep([new V3(-0.75, H + 0.05, 0), new V3(-0.8, H - 0.3, 0), new V3(-0.8, H - 0.6, 0)], [0.03, 0.02, 0.012], 5), L.tail, 1, null, [-0.75, H + 0.05, 0]]);
  const g = build(P); g.userData.rest = 1.15; return g;
}
function goat() {
  const P = [], H = 0.62;
  P.push([latX([[0.0, -0.42], [0.12, -0.4], [0.17, -0.25], [0.18, 0.05], [0.17, 0.25], [0.12, 0.36], [0.0, 0.4]], 1.15, 0.85, (x) => H + 0.02 * Math.cos(x * 4)), L.body, 1]);
  const nk = [0.3, H + 0.06, 0];
  P.push([seg(new V3(0.28, H + 0.04, 0), new V3(0.44, H + 0.24, 0), 0.075, 0.055, 1, 0.8), L.aHead, 1, null, nk]);
  P.push([ell(0.5, H + 0.27, 0, 0.1, 0.065, 0.06, 10, 7, [0, 0, -0.6]), L.aHead, 1, null, nk]);
  P.push([ell(0.58, H + 0.2, 0, 0.05, 0.04, 0.04, 8, 6), L.aHead, 2, null, nk]);
  P.push([sweep([new V3(0.56, H + 0.17, 0), new V3(0.55, H + 0.1, 0), new V3(0.53, H + 0.06, 0)], [0.018, 0.014, 0.004], 5), L.aHead, 2, null, nk]);
  for (const s of [-1, 1]) {
    P.push([ell(0.46, H + 0.24, s * 0.08, 0.06, 0.016, 0.03, 8, 6, [0, 0, -1.1]), L.aHead, 2, null, nk]);
    P.push([sweep([new V3(0.46, H + 0.32, s * 0.03), new V3(0.42, H + 0.4, s * 0.05), new V3(0.36, H + 0.42, s * 0.06)], [0.014, 0.01, 0.003], 5), L.aHead, 0, '#4a3e33', nk]);
    P.push([ell(0.53, H + 0.29, s * 0.042, 0.012, 0.012, 0.01, 6, 4), L.aHead, 0, '#0c0a08', nk]);
    leg(P, [0.24, H - 0.06, s * 0.08], [0.25, 0.25, s * 0.075], [0.25, 0.03, s * 0.072], 0.045, 0.026, 0.02, s < 0 ? 0 : 1, 1, 1, 2, '#2a2420');
    leg(P, [-0.3, H - 0.04, s * 0.085], [-0.24, 0.28, s * 0.08], [-0.3, 0.03, s * 0.078], 0.06, 0.026, 0.02, s < 0 ? 1 : 0, 1, 1, 2, '#2a2420');
  }
  P.push([sweep([new V3(-0.38, H + 0.08, 0), new V3(-0.44, H + 0.16, 0), new V3(-0.45, H + 0.2, 0)], [0.025, 0.02, 0.006], 5), L.tail, 1, null, [-0.38, H + 0.08, 0]]);
  const g = build(P); g.userData.rest = 0.36; return g;
}
function dog() {
  const P = [], H = 0.46;
  P.push([latX([[0.0, -0.36], [0.09, -0.34], [0.1, -0.2], [0.085, -0.05], [0.12, 0.12], [0.135, 0.22], [0.1, 0.32], [0.0, 0.35]], 1.2, 0.75, (x) => H + (x < 0 ? x * 0.06 : -0.02 * x)), L.body, 1]);
  const nk = [0.26, H + 0.06, 0];
  P.push([seg(new V3(0.26, H + 0.06, 0), new V3(0.36, H + 0.2, 0), 0.07, 0.05, 1, 0.85), L.aHead, 1, null, nk]);
  P.push([ell(0.4, H + 0.23, 0, 0.075, 0.065, 0.06, 10, 7), L.aHead, 1, null, nk]);
  P.push([seg(new V3(0.44, H + 0.21, 0), new V3(0.54, H + 0.17, 0), 0.04, 0.022, 1, 1.0), L.aHead, 2, null, nk]);
  P.push([ell(0.548, H + 0.172, 0, 0.016, 0.014, 0.016, 8, 6), L.aHead, 0, '#0e0b0a', nk]);
  for (const s of [-1, 1]) {
    P.push([seg(new V3(0.39, H + 0.27, s * 0.035), new V3(0.375, H + 0.35, s * 0.05), 0.025, 0.004, 0.35, 1), L.aHead, 2, null, nk]);
    P.push([ell(0.46, H + 0.245, s * 0.032, 0.01, 0.01, 0.009, 6, 4), L.aHead, 0, '#140f0b', nk]);
    leg(P, [0.2, H - 0.04, s * 0.06], [0.21, 0.2, s * 0.055], [0.22, 0.02, s * 0.055], 0.04, 0.022, 0.017, s < 0 ? 0 : 1, 1, 1, 2, '#3a3029', 0.022);
    leg(P, [-0.26, H - 0.02, s * 0.06], [-0.18, 0.22, s * 0.058], [-0.25, 0.02, s * 0.056], 0.055, 0.022, 0.017, s < 0 ? 1 : 0, 1, 1, 2, '#3a3029', 0.022);
  }
  P.push([sweep([new V3(-0.33, H + 0.05, 0), new V3(-0.42, H + 0.16, 0), new V3(-0.38, H + 0.28, 0.02), new V3(-0.3, H + 0.27, 0.04)], [0.03, 0.026, 0.02, 0.008], 6), L.tail, 1, null, [-0.33, H + 0.05, 0]]);
  const g = build(P); g.userData.rest = 0.3; return g;
}
function monkey(sitting) {
  const P = [], fur = 1, face = '#d79b86';
  if (sitting) { // sitting upright on its haunches (on walls, roofs, platform edges)
    P.push([lat([[0.0, 0.08], [0.11, 0.1], [0.13, 0.2], [0.11, 0.34], [0.09, 0.42], [0.0, 0.46]], 0.9, 1), L.upper, fur, null, [0, 0.12, 0]]);
    const nk = [0, 0.44, 0];
    P.push([ell(0.01, 0.52, 0, 0.075, 0.08, 0.07), L.head, fur, null, nk]); P.push([ell(0.06, 0.5, 0, 0.04, 0.05, 0.045), L.head, 0, face, nk]);
    for (const s of [-1, 1]) { P.push([ell(0.0, 0.53, s * 0.07, 0.012, 0.022, 0.014, 6, 4), L.head, 0, face, nk]); P.push([ell(0.088, 0.525, s * 0.018, 0.008, 0.008, 0.008, 6, 4), L.head, 0, '#120c08', nk]);
      P.push([seg(new V3(0.0, 0.38, s * 0.09), new V3(0.08, 0.24, s * 0.1), 0.026, 0.02), s < 0 ? L.armL : L.armR, fur, null, [0, 0.38, s * 0.09]]);
      P.push([seg(new V3(0.08, 0.24, s * 0.1), new V3(0.12, 0.12, s * 0.07), 0.02, 0.015), s < 0 ? L.foreL : L.foreR, fur, null, [0.08, 0.24, s * 0.1], [0, 0.38, s * 0.09, 1]]);
      P.push([seg(new V3(0.0, 0.1, s * 0.07), new V3(0.14, 0.18, s * 0.09), 0.045, 0.03), L.body, fur]); P.push([seg(new V3(0.14, 0.18, s * 0.09), new V3(0.1, 0.02, s * 0.08), 0.028, 0.02), L.body, fur]); }
    P.push([sweep([new V3(-0.1, 0.1, 0), new V3(-0.22, 0.03, 0.04), new V3(-0.36, 0.02, 0.12), new V3(-0.44, 0.03, 0.28)], [0.022, 0.018, 0.014, 0.008], 6), L.tail, fur, null, [-0.1, 0.1, 0]]);
    const g = build(P); g.userData.rest = 0; return g;
  }
  const H = 0.36;
  P.push([latX([[0.0, -0.22], [0.08, -0.2], [0.1, -0.05], [0.11, 0.12], [0.08, 0.22], [0.0, 0.24]], 1.1, 0.85, (x) => H + x * 0.25), L.body, fur]);
  const nk = [0.2, H + 0.06, 0];
  P.push([ell(0.27, H + 0.11, 0, 0.07, 0.072, 0.064), L.aHead, fur, null, nk]); P.push([ell(0.32, H + 0.09, 0, 0.035, 0.045, 0.04), L.aHead, 0, face, nk]);
  for (const s of [-1, 1]) {
    leg(P, [0.16, H + 0.02, s * 0.06], [0.17, 0.2, s * 0.06], [0.18, 0.02, s * 0.06], 0.03, 0.022, 0.017, s < 0 ? 0 : 1, 1, 1, 1, '#5a463a', 0.024);
    leg(P, [-0.18, H - 0.04, s * 0.06], [-0.1, 0.18, s * 0.06], [-0.17, 0.02, s * 0.06], 0.045, 0.024, 0.017, s < 0 ? 1 : 0, 1, 1, 1, '#5a463a', 0.024);
  }
  P.push([sweep([new V3(-0.21, H - 0.04, 0), new V3(-0.32, H + 0.08, 0), new V3(-0.46, H + 0.12, 0), new V3(-0.6, H + 0.02, 0)], [0.02, 0.017, 0.013, 0.007], 6), L.tail, fur, null, [-0.21, H - 0.04, 0]]);
  const g = build(P); g.userData.rest = 0.22; return g;
}
function egret() {
  const P = [];
  P.push([latX([[0.0, -0.22], [0.07, -0.16], [0.1, -0.02], [0.08, 0.1], [0.0, 0.16]], 1.0, 0.85, (x) => 0.6 + x * 0.3), L.body, 0, '#f4f4ef']);
  const nk = [0.12, 0.66, 0];
  P.push([sweep([new V3(0.12, 0.66, 0), new V3(0.2, 0.78, 0), new V3(0.16, 0.9, 0), new V3(0.22, 0.98, 0)], [0.035, 0.026, 0.022, 0.03], 6), L.aHead, 0, '#f4f4ef', nk]);
  P.push([ell(0.24, 0.99, 0, 0.04, 0.032, 0.028), L.aHead, 0, '#f4f4ef', nk]); P.push([seg(new V3(0.26, 0.99, 0), new V3(0.38, 0.98, 0), 0.012, 0.003), L.aHead, 0, '#e3b226', nk]);
  for (const s of [-1, 1]) P.push([seg(new V3(0.0, 0.55, s * 0.035), new V3(0.01, 0.02, s * 0.04), 0.01, 0.008), L.body, 0, '#222']);
  return build(P);
}

/* ---------------- catalogue ---------------- */
const PEOPLE = {
  man: { top: 'shirt', sleeves: 'short', lower: 'trousers', hair: 'short' },
  man2: { top: 'shirt', sleeves: 'long', lower: 'trousers', hair: 'short', moustache: true },
  tee: { top: 'tee', lower: 'trousers', hair: 'short' },
  kurta: { top: 'kurta', lower: 'pyjama', hair: 'short', moustache: true },
  turban: { top: 'kurta', lower: 'pyjama', hair: 'turban', beard: true, moustache: true },
  turban2: { top: 'shirt', sleeves: 'long', lower: 'trousers', hair: 'turban', beard: true, moustache: true },
  elder: { top: 'kurta', lower: 'dhoti', hair: 'short', moustache: true },
  woman: { f: true, top: 'blouse', lower: 'saree', hair: 'bun' },
  salwar: { f: true, top: 'kameez', lower: 'salwar', hair: 'braid', dupatta: true },
  girl: { f: true, top: 'tee', lower: 'trousers', hair: 'long' },
  worker: { top: 'shirt', sleeves: 'long', lower: 'trousers', hair: 'helmet', vest: true },
  rider: { top: 'shirt', sleeves: 'long', lower: 'trousers', hair: 'bikehelmet' },
  traveller: { top: 'shirt', sleeves: 'short', lower: 'trousers', hair: 'short', bag: 'suitcase' },
  backpacker: { top: 'tee', lower: 'trousers', hair: 'short', bag: 'backpack' },
  travellerW: { f: true, top: 'kameez', lower: 'salwar', hair: 'bun', dupatta: true, bag: 'shoulder' },
  kid: { top: 'shirt', sleeves: 'short', lower: 'shorts', hair: 'short' },
  kidG: { f: true, top: 'kameez', lower: 'salwar', hair: 'braid' },
};
export const HUMAN_KINDS = Object.keys(PEOPLE);
const ANIMALS = { camel, cow: () => bovine('cow'), bull: () => bovine('bull'), buffalo: () => bovine('buffalo'), goat, dog, monkey: () => monkey(false), monkeySit: () => monkey(true), egret };
const CACHE = {};
let BLENDER_PACK = null, BLENDER_TEX = null, BLENDER_PROMISE = null;
// Decode one exported Blender character geometry (hi/lo LOD) into the same Three.js BufferGeometry layout used by makeIM.
function buildBlenderGeo(kind, lo) {
  const entry = BLENDER_PACK?.chars?.[kind];
  if (!entry) return null;
  const d = lo ? entry.lo : entry.hi, buf = BLENDER_PACK.buffer, sPos = 1 / (BLENDER_PACK.posScale || 4000);
  const g = new THREE.BufferGeometry();
  const toF = (arr, k) => { const f = new Float32Array(arr.length); for (let i = 0; i < arr.length; i++) f[i] = arr[i] * k; return f; };
  const j2i = new Int16Array(buf, d.j2, d.nv * 4), j2f = new Float32Array(d.nv * 4);
  for (let i = 0; i < d.nv * 4; i++) j2f[i] = (i & 3) === 3 ? j2i[i] : j2i[i] * sPos;
  g.setAttribute('position', new THREE.BufferAttribute(toF(new Int16Array(buf, d.p, d.nv * 3), sPos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(toF(new Int8Array(buf, d.n, d.nv * 3), 1 / 127), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(toF(new Uint16Array(buf, d.uv, d.nv * 2), 1 / 65535), 2));
  g.setAttribute('color', new THREE.BufferAttribute(toF(new Uint8Array(buf, d.c, d.nv * 3), 1 / 255), 3));
  g.setAttribute('lz', new THREE.BufferAttribute(new Float32Array(new Uint8Array(buf, d.lz, d.nv * 2)), 2));
  g.setAttribute('pivot', new THREE.BufferAttribute(toF(new Int16Array(buf, d.pv, d.nv * 3), sPos), 3));
  g.setAttribute('joint2', new THREE.BufferAttribute(j2f, 4));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, d.i, d.ni), 1));
  g.computeBoundingSphere();
  g.userData.human = true;
  return g;
}
export function loadBlenderCharacters(base = 'assets/chars/') {
  if (BLENDER_PROMISE) return BLENDER_PROMISE;
  if (typeof fetch !== 'function' || typeof Image === 'undefined') return Promise.resolve(false);
  BLENDER_PROMISE = (async () => {
    try {
      const mRes = await fetch(base + 'blender-chars.json');
      if (!mRes.ok) return false;
      const manifest = await mRes.json();
      const [binBuf, tex] = await Promise.all([
        fetch(manifest.bin || base + 'blender-chars.bin').then((r) => { if (!r.ok) throw new Error('char bin'); return r.arrayBuffer(); }),
        new Promise((res) => {
          const img = new Image();
          img.onload = () => {
            const t = new THREE.Texture(img);
            t.colorSpace = THREE.SRGBColorSpace;
            t.flipY = true;
            t.needsUpdate = true;
            res(t);
          };
          img.onerror = () => res(null);
          img.src = manifest.atlas || base + 'chars_faces.png';
        }),
      ]);
      BLENDER_PACK = { ...manifest, buffer: binBuf };
      BLENDER_TEX = tex;
      for (const k of Object.keys(CACHE)) if (PEOPLE[k.split(':')[0]]) delete CACHE[k];
      HMAT = null; HDEPTH = null;
      return true;
    } catch (e) { console.warn('[chars] fallback to procedural:', e); return false; }
  })();
  return BLENDER_PROMISE;
}
// lo: false = in full, true = a light build, 2 = a rough one for people a finger's breadth tall on the screen
export function creatureGeo(kind, lo = false) {
  const key = kind + (lo === 2 ? ':far' : lo ? ':lo' : '');
  if (lo === 2) return (CACHE[key] ||= rough(creatureGeo(kind, true)));
  if (CACHE[key]) return CACHE[key];
  if (PEOPLE[kind] && BLENDER_PACK) { const bg = buildBlenderGeo(kind, lo); if (bg) { CACHE[key] = bg; return bg; } }
  const prev = SEG; SEG = lo ? 4 : 7;
  const g = PEOPLE[kind] ? human(PEOPLE[kind]) : (ANIMALS[kind] || ANIMALS.cow)();
  SEG = prev; CACHE[key] = g; return g;
}

/* ---------------- material: the rig ---------------- */
let CMAT = null, CDEPTH = null, HMAT = null, HDEPTH = null;
const RIG_HEAD = `uniform float uTime; uniform vec3 uTrainA, uTrainB;
attribute vec2 lz; attribute vec3 pivot; attribute vec4 joint2; attribute vec4 i0, i1, i2, i3, i4;
#define limb lz.x
#define zone lz.y
#define aShirt i0.xyz
#define aLower vec3(i0.w, i1.x, i1.y)
#define aSkin vec3(i1.z, i1.w, i2.x)
#define aHair i2.yzw
#define aAcc i3.xyz
#define aAnim vec3(i4.x, i3.w, i4.y)
mat3 RZ(float a) { float s = sin(a), c = cos(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 RX(float a) { float s = sin(a), c = cos(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 RY(float a) { float s = sin(a), c = cos(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
void rot(inout vec3 p, inout vec3 n, vec3 c, mat3 M) { p = c + M * (p - c); n = M * n; }
bool isL(float v) { return abs(limb - v) < 0.5; }
`;
const RIG = `  vec3 P = position, N = N0;
  float mode = aAnim.x, ph = aAnim.y, t = uTime;
  vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  vec3 tab = uTrainB - uTrainA; float tt = clamp(dot(ipos - uTrainA, tab) / max(dot(tab, tab), 1e-3), 0.0, 1.0);
  float nearT = 1.0 - smoothstep(30.0, 140.0, length(ipos - (uTrainA + tab * tt)));
  // joint angles: thighs/upper legs, knees, upper arms, elbows (Z = swing forward/back, X = sideways)
  float thA = 0.0, thB = 0.0, knA = 0.0, knB = 0.0, arL = 0.0, arR = 0.0, elL = 0.12, elR = 0.12, arRx = 0.0, arLx = 0.0, elRx = 0.0;
  float bend = 0.0, twist = 0.0, yaw = 0.0, nod = 0.0, lean = 0.0, bob = 0.0, tailW = sin(t * 1.3 + ph) * 0.25, headA = 0.0, sway = 0.0, squash = 1.0;
  if (mode > 0.5 && mode < 1.5 || mode > 6.5 && mode < 7.5) { // walk (run: faster, bigger)
    float run = step(6.5, mode), f = mix(6.2, 11.0, run), A = mix(0.42, 0.7, run), w = t * f + ph, s = sin(w);
    thA = A * s; thB = -A * s;
    knA = -(0.08 + mix(0.7, 1.1, run) * pow(max(0.0, cos(w - 0.35)), 2.0)); knB = -(0.08 + mix(0.7, 1.1, run) * pow(max(0.0, cos(w + 3.14159 - 0.35)), 2.0));
    arL = -0.34 * s; arR = 0.34 * s; elL = 0.2 + 0.2 * max(0.0, -s); elR = 0.2 + 0.2 * max(0.0, s);
    twist = 0.07 * s; bob = 0.024 * cos(2.0 * w); headA = sin(w * 0.5) * 0.05; sway = s * 0.06; tailW = sin(w) * 0.3;
  } else if (mode > 1.5 && mode < 2.5) { // wave at the passing train
    arRx = -nearT * 2.5; elRx = -nearT * (0.5 + 0.45 * sin(t * 9.0 + ph)); arL = 0.05; nod = nearT * 0.05 * sin(t * 3.0 + ph);
    bob = nearT * max(0.0, sin(t * 7.0 + ph)) * 0.05 * step(fract(ph * 3.7), 0.35);
  } else if (mode > 2.5 && mode < 3.5) { // field / track work: bent over, arms working
    bend = 0.8 + 0.12 * sin(t * 1.4 + ph); knA = knB = -0.35; thA = thB = 0.2; bob = -0.04;
    arL = 0.6 + 0.4 * sin(t * 2.6 + ph); arR = 0.6 + 0.4 * sin(t * 2.6 + ph + 1.2); elL = elR = 0.5;
  } else if (mode > 3.5 && mode < 4.5) { // grazing: head down, slow nod, occasional look up
    headA = -(0.85 + 0.12 * sin(t * 1.7 + ph)) * smoothstep(-0.4, 0.2, sin(t * 0.21 + ph * 3.0)); thA = sin(t * 0.7 + ph) * 0.05;
  } else if (mode > 4.5 && mode < 5.5) { // sitting on a cot, step or bench
    thA = thB = 1.5; knA = knB = -1.45; bob = -0.44; elL = elR = 0.7; arL = arR = 0.25; nod = 0.06 * sin(t * 0.5 + ph); yaw = 0.3 * sin(t * 0.13 + ph);
  } else if (mode > 5.5 && mode < 6.5) { // talking: hands gesture, head nods
    elR = 0.55 + 0.35 * max(0.0, sin(t * 2.1 + ph)); arR = 0.08 + 0.1 * sin(t * 1.3 + ph); elL = 0.2 + 0.25 * max(0.0, sin(t * 1.7 + ph + 2.0));
    nod = 0.08 * sin(t * 2.4 + ph); yaw = 0.25 * sin(t * 0.4 + ph); lean = 0.02 * sin(t * 0.5 + ph);
  } else if (mode > 8.5) { // riding (two-wheeler, auto, tractor) or pedalling a bicycle: hands on the bars
    float pd = step(9.5, mode), w = t * 5.0 + ph;
    thA = 1.25 + pd * 0.35 * sin(w); thB = 1.25 - pd * 0.35 * sin(w); knA = -1.35 - pd * 0.35 * cos(w); knB = -1.35 + pd * 0.35 * cos(w);
    arL = arR = 1.0; elL = elR = 0.35; bend = 0.18 + pd * 0.12; yaw = 0.15 * sin(t * 0.3 + ph);
  } else if (mode > 7.5) { // resting animal: folds down
    squash = 0.12; bob = -aAnim.z; headA = 0.15 + 0.1 * sin(t * 0.3 + ph); tailW *= 0.3;
  } else { // idle: weight shifts, glances around
    lean = 0.025 * sin(t * 0.45 + ph); yaw = 0.5 * smoothstep(0.6, 1.0, sin(t * 0.17 + ph * 2.0)) - 0.4 * smoothstep(0.7, 1.0, sin(t * 0.11 + ph)); arR = 0.06 * sin(t * 0.6 + ph); elR = 0.15;
    headA = 0.06 * sin(t * 0.5 + ph);
  }
  // knee direction: +1 human knees / hind hocks, -1 animal front legs (fold the other way)
  float ks = joint2.w;
  if (isL(7.0)) { rot(P, N, pivot, RZ(knA * ks)); rot(P, N, joint2.xyz, RZ(thA)); }
  else if (isL(8.0)) { rot(P, N, pivot, RZ(knB * ks)); rot(P, N, joint2.xyz, RZ(thB)); }
  else if (isL(1.0)) rot(P, N, pivot, RZ(thA)); else if (isL(2.0)) rot(P, N, pivot, RZ(thB));
  if (squash < 1.0) { if (isL(1.0) || isL(2.0)) P.y = pivot.y + (P.y - pivot.y) * squash; else if (isL(7.0) || isL(8.0)) P.y = joint2.y + (P.y - joint2.y) * squash; }
  if (isL(9.0)) { rot(P, N, pivot, RZ(elL)); rot(P, N, joint2.xyz, RZ(arL) * RX(arLx)); }
  else if (isL(10.0)) { rot(P, N, pivot, RX(elRx) * RZ(elR)); rot(P, N, joint2.xyz, RX(arRx) * RZ(arR)); }
  else if (isL(3.0)) rot(P, N, pivot, RZ(arL) * RX(arLx)); else if (isL(4.0)) rot(P, N, pivot, RX(arRx) * RZ(arR));
  if (isL(11.0)) rot(P, N, pivot, RY(yaw) * RZ(nod + headA * 0.3));
  if (isL(5.0)) rot(P, N, pivot, RZ(headA) * RY(yaw * 0.6));
  if (isL(12.0)) rot(P, N, pivot, RX(tailW));
  if (isL(13.0)) { if (mode > 4.5 && mode < 5.5) rot(P, N, pivot, RZ(0.85)); else { float k = clamp((pivot.y - P.y) / 0.6, 0.0, 1.0); P.x += sway * k * 0.6; } }
  // upper body chain: everything above the waist follows the bend and twist
  if (isL(3.0) || isL(4.0) || isL(6.0) || isL(9.0) || isL(10.0) || isL(11.0)) { rot(P, N, vec3(0.0, 1.0, 0.0), RY(twist) * RZ(-bend)); }
  rot(P, N, vec3(0.0, 0.0, 0.0), RX(lean));
  P.y += bob;`;
function rigUniforms(sh) { sh.uniforms.uTime = shared.time; sh.uniforms.uTrainA = trainSeg.a; sh.uniforms.uTrainB = trainSeg.b; }
function buildRigMat(textured) {
  const opts = { vertexColors: true, roughness: 0.85 };
  if (textured && BLENDER_TEX) { opts.map = BLENDER_TEX; opts.alphaTest = 0.25; }
  const m = new THREE.MeshStandardMaterial(opts);
  m.onBeforeCompile = (sh) => {
    rigUniforms(sh);
    const tint = textured
      ? 'if (zone > 0.5 && zone < 1.5) vColor.rgb *= aShirt; else if (zone > 1.5 && zone < 2.5) vColor.rgb *= aLower; else if (zone > 2.5 && zone < 3.5) vColor.rgb *= aSkin; else if (zone > 3.5 && zone < 4.5) vColor.rgb *= aHair; else if (zone > 4.5) vColor.rgb *= aAcc;'
      : 'if (zone > 0.5 && zone < 1.5) vColor.rgb = aShirt; else if (zone > 1.5 && zone < 2.5) vColor.rgb = aLower; else if (zone > 2.5 && zone < 3.5) vColor.rgb = aSkin; else if (zone > 3.5 && zone < 4.5) vColor.rgb = aHair; else if (zone > 4.5) vColor.rgb = aAcc;';
    sh.vertexShader = RIG_HEAD + 'varying float vZone;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>\n  vZone = zone;\n  ${tint}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n vec3 N0 = objectNormal;\n' + RIG + '\n objectNormal = N;')
      .replace('#include <begin_vertex>', 'vec3 transformed = P;');
    sh.fragmentShader = 'varying float vZone;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = vZone > 3.5 && vZone < 4.5 ? 0.45 : vZone > 2.5 && vZone < 3.5 ? 0.6 : vZone > 4.5 ? 0.7 : 0.88;`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  { // light under the skin: the edge of the shadow turns warm and soft, thin parts glow against the sun; cloth lets a little through
    vec3 Ls = directionalLights[0].direction; float nl = dot(normal, Ls), skin = step(2.5, vZone) * step(vZone, 3.5), thru = pow(clamp(dot(-Ls, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * diffuseColor.rgb * (skin * vec3(1.0, 0.36, 0.2) * (0.42 * smoothstep(-0.5, 0.05, nl) * (1.0 - smoothstep(0.05, 0.6, nl)) + 0.35 * thru) + (1.0 - skin) * 0.2 * thru * step(vZone, 2.5)); }
  #endif`);
  };
  m.customProgramCacheKey = () => textured && BLENDER_TEX ? 'creature3tex' : 'creature3';
  return rimLight(m);
}
export function creatureMat(textured = false) {
  if (textured && BLENDER_TEX) return HMAT || (HMAT = buildRigMat(true));
  return CMAT || (CMAT = buildRigMat(false));
}
// shadow caster that runs the same rig, so shadows walk with their owners
export function creatureDepthMat(textured = false) {
  const useTex = !!(textured && BLENDER_TEX);
  if (useTex && HDEPTH) return HDEPTH;
  if (!useTex && CDEPTH) return CDEPTH;
  const opts = { depthPacking: THREE.RGBADepthPacking };
  if (useTex) { opts.map = BLENDER_TEX; opts.alphaTest = 0.25; }
  const m = new THREE.MeshDepthMaterial(opts);
  m.onBeforeCompile = (sh) => { rigUniforms(sh); sh.vertexShader = RIG_HEAD + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 N0 = vec3(0.0, 1.0, 0.0);\n' + RIG + '\n vec3 transformed = P;'); };
  m.customProgramCacheKey = () => useTex ? 'creature2depthtex' : 'creature2depth';
  if (useTex) HDEPTH = m; else CDEPTH = m;
  return m;
}

/* ---------------- dressing ---------------- */
const pal = (a) => a.map(C);
const SKIN = pal(['#9c6644', '#b07850', '#86553a', '#c48d64', '#74472e', '#a8714a', '#d09a70', '#6a4029', '#bb8560']);
const HAIR = pal(['#15110e', '#1b1612', '#120f0d', '#231a14', '#2c2420']);
const GREY = pal(['#8a8580', '#b9b4ad', '#d8d4ce']);
const SHIRT = pal(['#f2f2ee', '#2e6db4', '#c0392b', '#e6a020', '#3b7d3b', '#f5f0e0', '#8e44ad', '#16a085', '#d35400', '#7f8c8d', '#bcd4e6', '#e9d8b6', '#5b6b7a', '#9c3d54']);
const TEE = pal(['#1d1f24', '#c0392b', '#2e6db4', '#f2f2ee', '#3b7d3b', '#f1c40f', '#7d3c98', '#e67e22', '#6c7a89']);
const PANTS = pal(['#2b3a55', '#3b3b3b', '#5d4e3a', '#1c2833', '#4a4a4a', '#6b5d4a', '#283747', '#8a7e6a']);
const KURTA = pal(['#f4f1e8', '#e8e2d0', '#d9c9a3', '#b8cbe0', '#f0e6c8', '#c6d8c0', '#e9e0f0']);
const SAREE = pal(['#c0392b', '#e67e22', '#8e44ad', '#16a085', '#d4ac0d', '#e84393', '#2e86c1', '#28b463', '#f39c12', '#9b1b30', '#1f618d', '#b9770e']);
const SUIT = pal(['#e84393', '#16a085', '#2e86c1', '#f39c12', '#8e44ad', '#c0392b', '#f5b7b1', '#76d7c4', '#f7dc6f', '#5d6d7e']);
const TURBAN = pal(['#e67e22', '#f1c40f', '#c0392b', '#2e86c1', '#f5f5f5', '#8e44ad', '#1b2631', '#d35400', '#e91e63']);
export function dressPerson(r, region, kind) {
  const pick = (a) => a[Math.floor(r() * a.length)], skin = pick(SKIN), hair = r() < 0.12 && !/kid/.test(kind) ? pick(GREY) : pick(HAIR);
  const d = { skin, hair };
  switch (kind) {
    case 'woman': { const s = pick(SAREE); return { ...d, shirt: r() < 0.5 ? s : pick(SAREE), lower: s, acc: r() < 0.6 ? s : pick(SAREE) }; }
    case 'salwar': case 'travellerW': case 'kidG': { const s = pick(SUIT); return { ...d, shirt: s, lower: r() < 0.5 ? s : pick(SUIT), acc: pick(SUIT) }; }
    case 'girl': return { ...d, shirt: pick(TEE), lower: pick(PANTS), acc: pick(TEE) };
    case 'turban': return { ...d, shirt: pick(KURTA), lower: r() < 0.6 ? C('#f2f0e8') : pick(KURTA), acc: pick(TURBAN) };
    case 'turban2': return { ...d, hair: pick(GREY), shirt: pick(KURTA), lower: r() < 0.7 ? C('#f4f2ea') : pick(KURTA), acc: pick(TURBAN) };
    case 'kurta': return { ...d, shirt: pick(KURTA), lower: C('#f2f0e8'), acc: pick(KURTA) };
    case 'elder': return { ...d, hair: pick(GREY), shirt: pick(KURTA), lower: C('#f4f2ea'), acc: pick(KURTA) };
    case 'rider': return { ...d, shirt: pick(SHIRT), lower: pick(PANTS), acc: pick([C('#1c1c1c'), C('#c0392b'), C('#f4f4f0'), C('#2e5fa8'), C('#1c1c1c')]) };
    case 'worker': return { ...d, shirt: pick([C('#2b3a55'), C('#5b6b7a'), C('#3b4a3b')]), lower: pick(PANTS), acc: C('#ff6a13') };
    case 'tee': case 'backpacker': return { ...d, shirt: pick(TEE), lower: pick(PANTS), acc: pick(TEE) };
    case 'kid': return { ...d, shirt: r() < 0.6 ? C('#f4f4f0') : pick(SHIRT), lower: r() < 0.6 ? C('#26324f') : pick(PANTS), acc: d.skin };
    default: return { ...d, shirt: pick(SHIRT), lower: pick(PANTS), acc: pick(SHIRT) };
  }
}
// pick a kind of person that suits the region and the place
export function personKind(r, region, where = 'street') {
  const x = r();
  if (where === 'platform') { const k = region === 'punjab' ? ['traveller', 'backpacker', 'travellerW', 'turban2', 'man2', 'woman', 'salwar', 'tee', 'kurta', 'girl', 'turban'] : ['traveller', 'backpacker', 'travellerW', 'man2', 'woman', 'salwar', 'tee', 'kurta', 'girl', 'man']; return k[Math.floor(x * k.length)]; }
  if (where === 'field') return region === 'punjab' ? (x < 0.5 ? 'turban' : x < 0.75 ? 'kurta' : 'salwar') : region === 'rajasthan' ? (x < 0.45 ? 'elder' : x < 0.7 ? 'kurta' : 'woman') : x < 0.5 ? 'woman' : x < 0.75 ? 'man2' : 'elder';
  if (where === 'village') { const k = region === 'punjab' ? ['turban', 'turban', 'kurta', 'salwar', 'salwar', 'elder', 'man', 'woman'] : region === 'rajasthan' ? ['elder', 'kurta', 'woman', 'woman', 'salwar', 'man', 'elder'] : ['woman', 'man2', 'kurta', 'salwar', 'elder', 'man', 'woman']; return k[Math.floor(x * k.length)]; }
  const k = region === 'punjab' ? ['man', 'man2', 'tee', 'turban2', 'turban', 'salwar', 'salwar', 'woman', 'girl', 'kurta'] : ['man', 'man2', 'tee', 'kurta', 'salwar', 'woman', 'woman', 'girl', 'elder']; return k[Math.floor(x * k.length)];
}
export const ANIMAL_COL = { buffalo: ['#24201d', '#2e2925', '#1c1a18'], cow: ['#ece6da', '#d9cfbd', '#b48a62', '#f4f0e8', '#c9c2b6', '#8a6a4f'], bull: ['#e6e0d4', '#b8b0a4', '#9a9086', '#efe9dd'], goat: ['#1f1c1a', '#f0ebe0', '#8a6a4a', '#5a4634', '#c9b59a'], dog: ['#b8875a', '#d9b78a', '#3a3029', '#efe6d6', '#a0703f'], monkey: ['#8c7a68', '#9a8670', '#7d6d5e'], monkeySit: ['#8c7a68', '#9a8670', '#7d6d5e'], egret: ['#f4f4ef'], camel: ['#b88a52', '#c99c62', '#a87a46'] };
const POINTS = { cow: ['#8f8a84', '#c8bfb2', '#6e5a48'], bull: ['#6f6a64', '#4a4540', '#8a8278'], buffalo: ['#1a1716'], goat: ['#2a2420', '#d9cfc0', '#5a4634'], dog: ['#8a5f3a', '#c9a678', '#2a221c', '#f4ede0'] };
export function dressAnimal(r, kind) {
  const p = ANIMAL_COL[kind] || ANIMAL_COL.cow, a = C(p[Math.floor(r() * p.length)]), q = POINTS[kind];
  return { shirt: a, lower: q ? (r() < 0.6 ? a.clone().multiplyScalar(0.8) : C(q[Math.floor(r() * q.length)])) : a };
}

/* ---------------- instanced crowds with a near / far level of detail ---------------- */
// list: [{x,y,z,yaw,scale,h(height mult),girth,mode,phase, shirt,lower,skin,hair,acc}]
function makeIM(kind, list, lo, origin, shadows) {
  const base = creatureGeo(kind, lo), tex = !!base.attributes.uv, g = new THREE.BufferGeometry();
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  g.setIndex(base.index); g.boundingSphere = base.boundingSphere;
  const n = Math.max(1, list.length), buf = [0, 1, 2, 3, 4].map(() => new Float32Array(n * 4));
  const im = new THREE.InstancedMesh(g, creatureMat(tex), list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), s = new V3();
  const rest = base.userData.rest ?? -1;
  list.forEach((c, i) => {
    const k = c.scale || 1, hm = c.h || 1, gm = c.girth || 1;
    e.set(0, c.yaw || 0, 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(v.set(c.x - origin.x, c.y - origin.y, c.z - origin.z), q, s.set(k * gm, k * hm, k * gm)));
    const h = (i * 0.618 + (c.phase || 0) * 0.13) % 1;
    const sh = c.shirt || C('#ffffff'), lo2 = c.lower || sh, sk = c.skin || SKIN[Math.floor(h * SKIN.length)], hr = c.hair || HAIR[Math.floor(h * 7) % HAIR.length], ac = c.acc || sh;
    buf[0].set([sh.r, sh.g, sh.b, lo2.r], i * 4); buf[1].set([lo2.g, lo2.b, sk.r, sk.g], i * 4); buf[2].set([sk.b, hr.r, hr.g, hr.b], i * 4);
    buf[3].set([ac.r, ac.g, ac.b, c.phase ?? i * 1.7], i * 4); buf[4].set([c.mode || 0, rest, 0, 0], i * 4);
  });
  buf.forEach((b, j) => g.setAttribute('i' + j, new THREE.InstancedBufferAttribute(b, 4)));
  im.castShadow = shadows; im.userData.shadeTo = 1; im.receiveShadow = false; if (shadows) im.customDepthMaterial = creatureDepthMat(tex); im.computeBoundingSphere(); im.frustumCulled = true;
  return im;
}
// Static crowds get a LOD object: full detail near, a light build beyond `far` metres.
// phones / Low: every crowd uses the light body build, casts no shadow and drops to nothing sooner
let LITE = false; export const setCreatureLite = (on) => { LITE = !!on; };
export function crowd(kind, list, { shadows = true, far = 160, lod = false, local = true } = {}) {
  if (LITE) { shadows = false; far *= 0.6; } if (lod && folkReady() && (castFor(kind) || list.some((c) => c.who >= 0))) return new Crowd(kind, list, { shadows, local, fixed: true });
  if (!lod) return makeIM(kind, list, LITE, new V3(), shadows);
  const o = new V3(); for (const c of list) o.add(new V3(c.x, c.y, c.z)); o.divideScalar(Math.max(1, list.length));
  const L0 = new THREE.LOD(); L0.position.copy(o);
  L0.addLevel(makeIM(kind, list, LITE, o, shadows), 0); L0.addLevel(makeIM(kind, list, true, o, false), far); L0.addLevel(new THREE.Object3D(), far * (LITE ? 3 : 6)); // beyond that they are sub-pixel
  return L0;
}
// typical heights / builds so people do not all look alike
export function bodyFor(r, kind) {
  const f = /woman|salwar|girl|kidG|travellerW/.test(kind);
  return { h: (f ? 0.92 : 0.97) + r() * 0.1, girth: 0.92 + r() * 0.18 + (kind === 'elder' ? 0.04 : 0) };
}

// change the animation mode of one instance (station passengers start/stop walking, etc.)
// Draws the corners that lie in the same 10 cm box of the same limb as one, and leaves out the triangles that vanish with it
function rough(g0, cell = 0.1) {
  const P = g0.attributes.position, Z = g0.attributes.lz, names = Object.keys(g0.attributes), at = new Map(), of = new Int32Array(P.count), sum = [], idx = [], seen = new Set();
  for (let i = 0; i < P.count; i++) { const k = [Z.getX(i), Z.getY(i), Math.round(P.getX(i) / cell), Math.round(P.getY(i) / cell), Math.round(P.getZ(i) / cell)].join(); let j = at.get(k); if (j === undefined) { at.set(k, j = sum.length); sum.push([0, 0, 0, 0, 0, 0, 0, i]); } const q = sum[j]; q[0]++; q[1] += P.getX(i); q[2] += P.getY(i); q[3] += P.getZ(i); for (let c = 0; c < 3; c++) q[4 + c] += g0.attributes.normal.getComponent(i, c); of[i] = j; }
  const I = g0.index; for (let t = 0, n = I ? I.count : P.count; t < n; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => of[I ? I.getX(t + k) : t + k]); if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); idx.push(a, b, c); }
  const g = new THREE.BufferGeometry(); for (const name of names) { const A = g0.attributes[name], w = A.itemSize, B = new Float32Array(sum.length * w); sum.forEach((q, j) => { for (let c = 0; c < w; c++) B[j * w + c] = A.getComponent(q[7], c); }); g.setAttribute(name, new THREE.BufferAttribute(B, w)); }
  sum.forEach((q, j) => { g.attributes.position.setXYZ(j, q[1] / q[0], q[2] / q[0], q[3] / q[0]); const l = Math.hypot(q[4], q[5], q[6]); if (l > 1e-3) g.attributes.normal.setXYZ(j, q[4] / l, q[5] / l, q[6] / l); });
  g.setIndex(idx); g.computeBoundingSphere(); g.userData = { ...g0.userData }; return g;
}
// People who stand and walk about by themselves, chosen one by one for every picture: only those in sight are drawn, the near
// ones in full, those further off in lighter builds. Set places with setMatrixAt, ways of moving with setMode, then show(view).
const CROWD_TO = [48, 120, 750], CROWD_LITE = [26, 120, 750];
// Whoever fits is played by one of the people of the character pack (folk.js): they take over within CROWD_TO[0], the light builds further off wear
// the same colours. `who` in the list names one of them, `own` keeps the old figure (a porter in red), `local` = nobody with a big suitcase.
// `fixed`: people who stay where they are, placed in the frame of the group they stand in; they choose by themselves when the picture is drawn.
let TURN = 0;
export class Crowd extends THREE.Object3D {
  constructor(kind, list, { shadows = true, local = false, fixed = false } = {}) {
    super(); if (LITE) shadows = false; const O = new V3(), n = this.n = list.length; this.name = 'people'; this.userData.dynamic = true; this.isCrowd = true; this.dirty = true; this.level = new Uint8Array(n); this.to = !LITE ? CROWD_TO : fixed ? [26, 60, 200] : CROWD_LITE;
    const pool = castFor(kind, local), P = folk(); this.who = new Int16Array(n).fill(-1); this.rows = new Int16Array(n).fill(-1); this.tall = new Float32Array(n).fill(1);
    if (folkReady()) list = list.map((c, i) => { const w = c.who >= 0 ? c.who : pool && !c.own && plays(c.mode || 0) ? pool[TURN++ % pool.length] : -1; if (w < 0) return c; this.who[i] = w; const g = creatureGeo(kind, true); g.boundingBox || g.computeBoundingBox(); this.tall[i] = P[w].height / g.boundingBox.max.y; return { ...c, ...P[w].far }; });
    this.sets = [LITE, true, 2].map((lo, L) => { if (!L && n && this.who.every((w) => w >= 0)) return null; const im = makeIM(kind, list, lo, O, shadows && L < 2); im.boundingSphere = new THREE.Sphere(new V3(), 1e5); /* people are chosen one by one below; the shadow maps still ask shadeTo */ im.userData.castOrig = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; this.add(im); return im; });
    this.m = this.sets[1].instanceMatrix.array.slice(); this.a = [0, 1, 2, 3, 4].map((j) => this.sets[1].geometry.attributes['i' + j].array.slice()); this.sel = this.sets.map(() => new Int32Array(n).fill(-1)); this.k = [0, 0, 0]; this.w = this.m;
    if (fixed) { this.isLOD = true; /* the renderer calls `update` of such things before it draws their children */ this.autoUpdate = true; this.at = null; }
  }
  update(camera) { // only when fixed
    if (camera !== CAST.camera || !CAST.view) return; const E = this.matrixWorld.elements, c = CAST.view.cam;
    if (!this.at || E[12] !== this.at[12] || E[13] !== this.at[13] || E[14] !== this.at[14] || E[0] !== this.at[0]) { this.at = E.slice(); this.w = new Float32Array(this.n * 16); const M = new THREE.Matrix4(), b = new THREE.Box3(), v = new V3(); for (let i = 0; i < this.n; i++) { M.fromArray(this.m, i * 16).premultiply(this.matrixWorld).toArray(this.w, i * 16); b.expandByPoint(v.setFromMatrixPosition(M)); } this.ball = b.getBoundingSphere(new THREE.Sphere()); }
    if (Math.hypot(this.ball.center.x - c.x, this.ball.center.z - c.z) > this.ball.radius + this.to[2] || !CAST.view.sees(this.ball.center.x, this.ball.center.y + 1, this.ball.center.z, this.ball.radius + 6)) { for (const im of this.sets) if (im) { im.count = 0; im.visible = false; } return; }
    this.show(CAST.view);
  }
  setMatrixAt(i, m4) { m4.toArray(this.m, i * 16); }
  mode(i, v) { this.a[4][i * 4] = v; this.dirty = true; }
  show(V) {
    const { m, w, n, sets, sel, level, k, a, who, tall, to } = this, c = V.cam, now = [0, 0, 0], fresh = [this.dirty, this.dirty, this.dirty]; this.dirty = false;
    for (let i = 0; i < n; i++) {
      const o = i * 16, x = w[o + 12], y = w[o + 13], z = w[o + 14]; if (y < -900) continue; const d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d > to[2]) continue;
      let L = level[i]; while (L > 0 && d < to[L - 1] - 2) L--; while (L < 2 && d > to[L] + 2) L++; level[i] = L;
      if (!V.sees(x, y + 0.85, z, d < 25 ? 6 : 1.2 + (L < 2 ? 3 : 0))) continue; // a little beyond the edge: their shadows reach into the picture
      if (who[i] >= 0) { if (L === 0) { if (CAST.put(this, i, who[i], w, o, a[4][i * 4], a[3][i * 4 + 3], d)) continue; L = 1; } }
      const j = now[L]++, M = sets[L].instanceMatrix.array, J = j * 16; if (sel[L][j] !== i) { sel[L][j] = i; fresh[L] = true; } for (let q = 0; q < 16; q++) M[J + q] = m[o + q];
      if (who[i] >= 0) { const f = tall[i] / Math.hypot(m[o + 4], m[o + 5], m[o + 6]); for (let q = 0; q < 12; q++) M[J + q] *= f; }
    }
    for (let L = 0; L < 3; L++) {
      const im = sets[L], N = now[L]; if (!im) continue; im.count = N; im.visible = N > 0; if (!N) { k[L] = 0; continue; } const put = (at, w) => { at.clearUpdateRanges(); at.addUpdateRange(0, N * w); at.needsUpdate = true; }; put(im.instanceMatrix, 16);
      if (fresh[L] || N > k[L]) for (let j = 0; j < 5; j++) { const at = im.geometry.attributes['i' + j], A = at.array, S = a[j], s = sel[L]; for (let q = 0; q < N; q++) { const u = q * 4, v = s[q] * 4; A[u] = S[v]; A[u + 1] = S[v + 1]; A[u + 2] = S[v + 2]; A[u + 3] = S[v + 3]; } put(at, 4); } k[L] = N;
    }
  }
}
export function setMode(im, i, mode) { if (im.isCrowd) return im.mode(i, mode); const a = im.geometry.attributes.i4; a.setX(i, mode); a.needsUpdate = true; }
