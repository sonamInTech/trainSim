// Indian road vehicles, built procedurally from real side profiles.
// Each body is an extruded silhouette (wheel arches cut in, plan-view corners rounded) with a tumblehome
// glasshouse, pillars, roof, bumpers, grille, lamps, mirrors, door shut-lines, handles, plates and arch liners.
// One physically based material serves every part: per-vertex roughness / metalness / clearcoat / paint mask
// and a lamp code are packed into attributes, the paint colour and lamp state are per instance, so all the
// traffic of one model draws in a single instanced call. Wheels are separate instances so they can spin.
// Vehicles face +X; Y up; +Z is the vehicle's right side.
import { rimLight } from './surface.js';
import { THREE, V3, PI, clamp } from '../lib/util.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { shared } from './props.js';
import { NIGHT } from './life.js';

const C = (h) => new THREE.Color(h);
/* ---------------- material ---------------- */
let VMAT = null, VLITE = false;
// phones / Low: standard PBR without the clearcoat layer (a second specular lobe per pixel)
export const setVehicleLite = (on) => { if (!!on !== VLITE) { VLITE = !!on; VMAT = null; } };
export function vehicleMat() {
  if (VMAT) return VMAT;
  const m = VLITE ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 }) : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT.uNight; sh.uniforms.uTime = shared.time;
    sh.vertexShader = 'attribute vec4 vm; attribute float ve; attribute vec3 iPaint; attribute vec4 iState;\nvarying vec4 vVM; varying float vVE; varying vec4 vState;\n' + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
  vColor.rgb = mix(vColor.rgb, iPaint, vm.w); vVM = vm; vVE = ve; vState = iState;`);
    sh.fragmentShader = 'uniform float uNight, uTime;\nvarying vec4 vVM; varying float vVE; varying vec4 vState;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vVM.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vVM.y;')
      .replace('#include <lights_physical_fragment>', VLITE ? '#include <lights_physical_fragment>' : '#include <lights_physical_fragment>\n material.clearcoat = vVM.z;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vVE > 0.5 && vVE < 1.5) totalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * (0.03 + uNight * 7.0);
  else if (vVE > 1.5 && vVE < 2.5) totalEmissiveRadiance += vec3(1.0, 0.07, 0.03) * (0.04 + uNight * 1.8 + vState.x * 3.5);
  else if (vVE > 2.5 && vVE < 3.5) totalEmissiveRadiance += vec3(1.0, 0.48, 0.04) * step(0.5, fract(uTime * 1.5 + vState.w)) * vState.y * 4.0;
  else if (vVE > 3.5) totalEmissiveRadiance += vec3(1.0, 0.72, 0.4) * uNight * 1.1;`);
  };
  m.customProgramCacheKey = () => (VLITE ? 'vehicle1lite' : 'vehicle1');
  VMAT = VLITE ? m : rimLight(m); return m;
}

/* ---------------- geometry kit ---------------- */
let CURVE = 4, LO = false, PARK_FAR = 90;
export const setParkFar = (d) => { PARK_FAR = d; }; // curve segments; LO = building the distant LOD
function finish(g) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; }
// material stamp: colour, roughness, metalness, clearcoat, paint mask, lamp code
function stamp(g, col, rough = 0.6, metal = 0, coat = 0, paint = 0, lamp = 0) {
  g = finish(g); const n = g.attributes.position.count, c = C(col), cA = new Float32Array(n * 3), vA = new Float32Array(n * 4), eA = new Float32Array(n);
  for (let i = 0; i < n; i++) { cA.set([c.r, c.g, c.b], i * 3); vA.set([rough, metal, coat, paint], i * 4); eA[i] = lamp; }
  g.setAttribute('color', new THREE.BufferAttribute(cA, 3)); g.setAttribute('vm', new THREE.BufferAttribute(vA, 4)); g.setAttribute('ve', new THREE.BufferAttribute(eA, 1)); return g;
}
const M = { // material presets
  paint: (g) => stamp(g, '#ffffff', 0.32, 0.25, 1, 1),
  glass: (g) => stamp(g, '#1a242c', 0.05, 0.35, 1),
  trim: (g, c = '#17181a') => stamp(g, c, 0.7, 0, 0),
  chrome: (g) => stamp(g, '#d9dde1', 0.12, 1, 0),
  rubber: (g) => stamp(g, '#151515', 0.92, 0, 0),
  head: (g) => stamp(g, '#eef2f4', 0.05, 0.3, 1, 0, 1),
  tail: (g) => stamp(g, '#6e0d08', 0.15, 0.1, 1, 0, 2),
  ind: (g) => stamp(g, '#c46a10', 0.15, 0.1, 1, 0, 3),
  glow: (g, c = '#2a2620') => stamp(g, c, 0.3, 0, 0, 0, 4),
  plate: (g, c = '#f2f2ec') => stamp(g, c, 0.4, 0, 0),
  col: (g, c, r = 0.55, coat = 0.6) => stamp(g, c, r, 0.1, coat),
};
function toward(p, q, r) { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), k = Math.min(r, l / 2) / l; return [p[0] + dx * k, p[1] + dy * k]; }
// closed shape with per-corner rounding: pts [[x, y, radius?], ...]
function rshape(pts) {
  const s = new THREE.Shape(), n = pts.length;
  pts.forEach(([x, y, r = 0], i) => {
    if (!r) { if (i) s.lineTo(x, y); else s.moveTo(x, y); return; }
    const a = toward(pts[i], pts[(i - 1 + n) % n], r), b = toward(pts[i], pts[(i + 1) % n], r);
    if (i) s.lineTo(a[0], a[1]); else s.moveTo(a[0], a[1]); s.quadraticCurveTo(x, y, b[0], b[1]);
  });
  s.closePath(); return s;
}
// wheel-arch cut-out points along the sill line (front to rear order handled by caller)
function arch(cx, cy, R, yb, n = 9) { const t0 = Math.asin(clamp((yb - cy) / R, -1, 1)), out = []; for (let i = 0; i <= n; i++) { const t = t0 + (PI - 2 * t0) * (i / n); out.push([cx - R * Math.cos(t), cy + R * Math.sin(t)]); } return out; }
// extrude a side profile across the vehicle's width, centred on z = 0
function ext(pts, width, bevel = 0.03) {
  if (LO || bevel < 0.01) bevel = 0;
  const g = new THREE.ExtrudeGeometry(rshape(pts), { depth: Math.max(0.001, width - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: bevel > 0.04 ? 2 : 1, curveSegments: CURVE });
  g.translate(0, 0, -(width - 2 * bevel) / 2); return crease(g);
}
function crease(g) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return toCreasedNormals(g, 0.6); }
// pinch the plan-view corners: z shrinks towards both ends so the body is not a slab
function taper(g, x0, x1, kf, kr, ky = null) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); let k = 0; if (x > x1) k = kf * ((x - x1) / Math.max(0.01, x0 - x1)) ** 2; if (x < -x1) k = kr * ((-x - x1) / Math.max(0.01, x0 - x1)) ** 2; if (ky) k += ky(y); p.setZ(i, p.getZ(i) * (1 - clamp(k, 0, 0.6))); }
  return crease(g);
}
// thin plate on both sides of the body (pillars, door frames, panels): profile pts in XY, at |z| = zAbs
function sides(pts, zAbs, t = 0.025) { const out = []; for (const s of [-1, 1]) { const g = ext(pts, t, 0.004); g.translate(0, 0, s * zAbs); out.push(g); } return out; }
const rb = (x, y, z, w, h, d, r = 0.02, ry = 0, rz = 0) => { const big = Math.max(w, h, d), g = LO || big < 0.12 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, big > 0.8 ? 2 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
const cy = (x, y, z, r, len, n = 14, axis = 'z', open = false, th = PI * 2, ts = 0) => { const g = new THREE.CylinderGeometry(r, r, len, LO ? Math.max(5, n >> 1) : Math.min(n, 12), 1, open, ts, th); if (axis === 'z') g.rotateX(PI / 2); if (axis === 'x') g.rotateZ(PI / 2); g.translate(x, y, z); return g; };
const sp = (x, y, z, rx, ry, rz, w = 10, h = 6) => { const g = new THREE.SphereGeometry(1, LO ? 6 : w, LO ? 4 : h); g.scale(rx, ry, rz); g.translate(x, y, z); return g; };
const tube = (pts, r, n = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), LO ? pts.length * 2 : pts.length * 4, r, LO ? 3 : Math.min(n, 5), false);
const mirrorZ = (g) => { const m = g.clone(); m.scale(1, 1, -1); const ix = m.index; if (!ix) { const p = m.attributes.position, nrm = m.attributes.normal; for (let i = 0; i < p.count; i += 3) { for (const a of [p, nrm]) { const t = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)]; a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, ...t); } } } return m; };
const pair = (fn) => [fn(1), fn(-1)];

/* ---------------- shared detail builders ---------------- */
function archLiners(out, xs, R, W) { for (const x of xs) out.push(M.trim(cy(x, R * 0.98, 0, R + 0.06, W - 0.12, 16, 'z', true, PI, -PI / 2), '#0b0b0b')); }
function lamps(out, o) { // o: front x, y, z half-spacing, size; rear
  const { fx, fy, fz, fw = 0.3, fh = 0.12, rx, ry, rz, rw = 0.2, rh = 0.16, wrap = 0.25 } = o;
  for (const s of [-1, 1]) {
    out.push(M.head(rb(fx, fy, s * fz, 0.1, fh, fw, 0.04, -s * wrap)));
    out.push(M.tail(rb(rx, ry, s * rz, 0.08, rh, rw, 0.03, s * wrap)));
    if (o.ind !== false) { out.push(M.ind(rb(fx - 0.02, fy - fh * 0.75, s * (fz + fw * 0.35), 0.08, 0.05, 0.1, 0.02))); out.push(M.ind(rb(rx + 0.01, ry - rh * 0.8, s * rz, 0.06, 0.05, rw * 0.8, 0.02))); }
  }
}
function mirrors(out, x, y, z) { for (const s of [-1, 1]) { out.push(M.paint(rb(x, y, s * (z + 0.08), 0.1, 0.09, 0.17, 0.035))); out.push(M.glass(rb(x - 0.052, y, s * (z + 0.085), 0.008, 0.07, 0.14, 0.003))); out.push(M.trim(rb(x + 0.02, y - 0.04, s * (z + 0.02), 0.05, 0.03, 0.07, 0.01))); } }
function shutLines(out, xs, y0, y1, zAbs) { for (const x of xs) for (const s of [-1, 1]) out.push(M.trim(rb(x, (y0 + y1) / 2, s * (zAbs + 0.004), 0.008, y1 - y0, 0.01, 0.002), '#08090a')); }
function handles(out, xs, y, zAbs) { for (const x of xs) for (const s of [-1, 1]) out.push(M.chrome(rb(x, y, s * (zAbs + 0.012), 0.12, 0.025, 0.02, 0.01))); }
function plates(out, fx, fy, rx, ry, w = 0.36, yel = false) { out.push(M.plate(rb(fx, fy, 0, 0.012, 0.1, w, 0.004), yel ? '#f2c21b' : '#f2f2ec')); out.push(M.plate(rb(rx, ry, 0, 0.012, 0.1, w, 0.004), yel ? '#f2c21b' : '#f2f2ec')); }

/* ---------------- passenger cars ---------------- */
// generic car from a few key dimensions and silhouette points
function car(spec, lo) {
  const { L, W, R, fa, ra, yb = 0.24, belt, nose, tail, glass, roofPts, pillarB, pillarC, aBase, cladding, rails, spare, boxy } = spec;
  const out = [], hl = L / 2, Wg = W - 0.2;
  // lower shell: rear bottom -> sill with arches -> front -> hood -> belt -> boot/hatch -> rear
  const pts = [[-hl + 0.12, yb, 0.08], ...arch(ra, R, R + 0.065, yb), ...arch(fa, R, R + 0.065, yb), [hl - 0.1, yb + 0.02, 0.08], ...nose, ...tail];
  out.push(M.paint(taper(ext(pts, W, 0.06), hl, hl - 0.35, boxy ? 0.03 : 0.05, boxy ? 0.025 : 0.04)));
  // glasshouse (tinted glass all round) and roof skin
  out.push(M.glass(taper(ext(glass, Wg, 0.03), hl, hl - 0.6, 0.1, 0.1, (y) => (boxy ? 0.02 : 0.06) * clamp((y - belt) / 0.5, 0, 1))));
  out.push(M.paint(taper(ext(roofPts, Wg + 0.02, 0.025), hl, hl - 0.6, 0.1, 0.1, (y) => (boxy ? 0.02 : 0.06) * clamp((y - belt) / 0.5, 0, 1))));
  // pillars as thin plates on each side
  const zP = Wg / 2 - (boxy ? 0.005 : 0.025);
  for (const p of [pillarB, pillarC, aBase].filter(Boolean)) out.push(...sides(p, zP, 0.03).map(M.paint));
  // bumpers, grille, lamps, plates
  const fx = hl - 0.06, rx = -hl + 0.06;
  out.push(M.trim(rb(fx - 0.02, yb + 0.12, 0, 0.16, 0.12, W - 0.16, 0.05)));
  out.push(M.trim(rb(rx + 0.02, yb + 0.12, 0, 0.16, 0.12, W - 0.16, 0.05)));
  out.push(M.trim(rb(fx + 0.01, spec.grY, 0, 0.05, spec.grH, spec.grW, 0.03), '#111214'));
  if (!lo) for (let i = 0; i < 3; i++) out.push(M.chrome(rb(fx + 0.035, spec.grY - spec.grH * 0.3 + i * spec.grH * 0.3, 0, 0.01, 0.012, spec.grW * 0.9, 0.004)));
  lamps(out, { fx: fx - 0.02, fy: spec.hlY, fz: W / 2 - 0.22, fw: spec.hlW || 0.3, fh: spec.hlH || 0.11, rx: rx + 0.02, ry: spec.tlY, rz: W / 2 - 0.16, rw: 0.22, rh: spec.tlH || 0.15, ind: !lo });
  archLiners(out, [fa, ra], R, W);
  out.push(M.trim(rb(0, yb + 0.03, 0, L - 0.7, 0.06, W - 0.1, 0.02), '#0c0c0c')); // underbody
  if (!lo) {
    plates(out, fx + 0.07, yb + 0.18, rx - 0.07, spec.rpY || yb + 0.3);
    mirrors(out, spec.mirX, belt + 0.05, W / 2 - 0.06);
    shutLines(out, spec.doors, yb + 0.12, belt - 0.02, W / 2 - 0.02);
    handles(out, spec.handles, belt - 0.09, W / 2 - 0.02);
    out.push(M.trim(rb(aBase ? spec.mirX + 0.18 : hl - 1, belt + 0.02, 0, 0.04, 0.02, Wg * 0.8, 0.008), '#0a0a0a')); // wipers
    if (cladding) for (const s of [-1, 1]) out.push(M.trim(rb(0, yb + 0.12, s * (W / 2 - 0.01), L - 1.6, 0.12, 0.03, 0.01), '#1b1b1b'));
    if (rails) for (const s of [-1, 1]) out.push(M.trim(tube([[rails[0], rails[2], s * Wg * 0.42], [rails[0] + 0.1, rails[2] + 0.05, s * Wg * 0.42], [rails[1] - 0.1, rails[2] + 0.05, s * Wg * 0.42], [rails[1], rails[2], s * Wg * 0.42]], 0.018), '#202022'));
    if (spare) { out.push(M.rubber(cy(rx - 0.14, spare, 0, R + 0.02, 0.2, 18, 'x'))); out.push(M.trim(cy(rx - 0.25, spare, 0, R - 0.02, 0.02, 18, 'x'), '#2a2a2a')); }
  }
  return { geo: mergeGeometries(out), wheels: [[fa, R, W / 2 - 0.14], [fa, R, -(W / 2 - 0.14)], [ra, R, W / 2 - 0.14], [ra, R, -(W / 2 - 0.14)]], R, wheel: 'car', L, W };
}
const SPECS = {
  hatch: () => { const L = 3.85, h = L / 2, belt = 0.98; return car({ L, W: 1.7, R: 0.3, fa: 1.25, ra: -1.2, belt,
    nose: [[h, 0.48, 0.12], [h - 0.06, 0.74, 0.12], [h - 0.55, 0.84, 0.3], [0.62, belt, 0.05]], tail: [[-1.3, belt + 0.02, 0.1], [-h + 0.02, belt - 0.02, 0.08], [-h, 0.55, 0.1]],
    glass: [[0.64, belt - 0.02], [0.02, 1.48, 0.12], [-1.6, 1.44, 0.12], [-h + 0.12, belt + 0.0, 0.05], [-h + 0.12, belt - 0.04], [0.64, belt - 0.04]], roofPts: [[0.06, 1.455], [-1.62, 1.415, 0.06], [-1.7, 1.46, 0.04], [0.0, 1.51, 0.08], [0.14, 1.455]],
    pillarB: [[-0.5, belt], [-0.42, belt], [-0.44, 1.47], [-0.53, 1.47]], pillarC: [[-1.5, belt], [-1.32, belt], [-1.52, 1.44], [-1.72, 1.43]], aBase: [[0.6, belt], [0.7, belt], [0.1, 1.48], [0.0, 1.48]],
    grY: 0.58, grH: 0.13, grW: 0.7, hlY: 0.72, tlY: 0.96, mirX: 0.55, doors: [0.62, -0.47, -1.4], handles: [-0.2, -1.1] }); },
  compact: () => { const L = 3.65, h = L / 2, belt = 1.0; return car({ L, W: 1.62, R: 0.29, fa: 1.2, ra: -1.15, belt, boxy: true,
    nose: [[h, 0.5, 0.1], [h - 0.04, 0.8, 0.12], [h - 0.4, 0.88, 0.2], [0.85, belt, 0.05]], tail: [[-h + 0.02, belt, 0.05], [-h, 0.55, 0.06]],
    glass: [[0.87, belt - 0.02], [0.4, 1.6, 0.08], [-h + 0.05, 1.6, 0.06], [-h + 0.04, belt - 0.02, 0.03], [0.87, belt - 0.04]], roofPts: [[0.42, 1.58], [-h + 0.03, 1.58, 0.03], [-h + 0.02, 1.64, 0.03], [0.38, 1.645, 0.06], [0.5, 1.58]],
    pillarB: [[-0.25, belt], [-0.16, belt], [-0.16, 1.6], [-0.25, 1.6]], pillarC: [[-h + 0.04, belt], [-h + 0.2, belt], [-h + 0.2, 1.6], [-h + 0.04, 1.6]], aBase: [[0.82, belt], [0.92, belt], [0.46, 1.6], [0.37, 1.6]],
    grY: 0.62, grH: 0.12, grW: 0.6, hlY: 0.78, tlY: 0.98, tlH: 0.25, mirX: 0.8, doors: [0.84, -0.22, -1.3], handles: [0.05, -1.0] }); },
  sedan: () => { const L = 4.4, h = L / 2, belt = 0.97; return car({ L, W: 1.72, R: 0.3, fa: 1.35, ra: -1.25, belt,
    nose: [[h, 0.47, 0.14], [h - 0.06, 0.72, 0.14], [h - 0.7, 0.83, 0.3], [0.6, belt, 0.05]], tail: [[-1.15, belt + 0.01, 0.06], [-h + 0.1, belt - 0.0, 0.15], [-h, 0.55, 0.12]],
    glass: [[0.62, belt - 0.02], [0.0, 1.45, 0.14], [-0.85, 1.45, 0.14], [-1.3, belt + 0.02, 0.06], [-1.3, belt - 0.04], [0.62, belt - 0.04]], roofPts: [[0.04, 1.425], [-0.86, 1.425, 0.08], [-0.92, 1.47, 0.06], [0.0, 1.48, 0.06], [0.12, 1.425]],
    pillarB: [[-0.45, belt], [-0.37, belt], [-0.39, 1.45], [-0.48, 1.45]], pillarC: [[-1.2, belt], [-1.0, belt], [-0.82, 1.44], [-0.95, 1.44]], aBase: [[0.58, belt], [0.68, belt], [0.08, 1.45], [-0.02, 1.45]],
    grY: 0.58, grH: 0.14, grW: 0.78, hlY: 0.72, tlY: 0.9, rpY: 0.72, mirX: 0.52, doors: [0.6, -0.42, -1.18], handles: [-0.15, -0.95] }); },
  suv: () => { const L = 4.45, h = L / 2, belt = 1.18; return car({ L, W: 1.82, R: 0.37, fa: 1.4, ra: -1.28, yb: 0.36, belt, boxy: true, cladding: true, rails: [-1.9, 0.5, 1.93], spare: 0.95,
    nose: [[h, 0.6, 0.08], [h - 0.02, 1.02, 0.1], [h - 0.65, 1.08, 0.12], [0.75, belt, 0.04]], tail: [[-h + 0.02, belt, 0.05], [-h, 0.62, 0.06]],
    glass: [[0.77, belt - 0.02], [0.32, 1.86, 0.06], [-h + 0.06, 1.86, 0.05], [-h + 0.05, belt - 0.02, 0.03], [0.77, belt - 0.04]], roofPts: [[0.34, 1.84], [-h + 0.04, 1.84, 0.03], [-h + 0.03, 1.91, 0.04], [0.3, 1.915, 0.06], [0.42, 1.84]],
    pillarB: [[-0.3, belt], [-0.2, belt], [-0.2, 1.86], [-0.3, 1.86]], pillarC: [[-1.35, belt], [-1.22, belt], [-1.22, 1.86], [-1.35, 1.86]], aBase: [[0.73, belt], [0.84, belt], [0.38, 1.86], [0.28, 1.86]],
    grY: 0.86, grH: 0.24, grW: 0.9, hlY: 0.92, hlH: 0.16, tlY: 1.25, tlH: 0.3, rpY: 0.75, mirX: 0.72, doors: [0.76, -0.25, -1.3, -h + 0.1], handles: [0.05, -1.0] }); },
  van: () => { const L = 3.68, h = L / 2, belt = 1.05; return car({ L, W: 1.48, R: 0.28, fa: 1.25, ra: -1.08, belt, boxy: true,
    nose: [[h, 0.48, 0.1], [h - 0.02, 0.86, 0.1], [h - 0.25, 0.94, 0.12], [1.45, belt, 0.04]], tail: [[-h + 0.02, belt, 0.05], [-h, 0.55, 0.05]],
    glass: [[1.47, belt - 0.02], [1.08, 1.76, 0.07], [-h + 0.05, 1.76, 0.05], [-h + 0.04, belt - 0.02, 0.03], [1.47, belt - 0.04]], roofPts: [[1.1, 1.74], [-h + 0.03, 1.74, 0.03], [-h + 0.02, 1.81, 0.03], [1.04, 1.815, 0.06], [1.16, 1.74]],
    pillarB: [[0.55, belt], [0.65, belt], [0.65, 1.76], [0.55, 1.76]], pillarC: [[-0.45, belt], [-0.35, belt], [-0.35, 1.76], [-0.45, 1.76]], aBase: [[1.42, belt], [1.52, belt], [1.12, 1.76], [1.02, 1.76]],
    grY: 0.62, grH: 0.12, grW: 0.55, hlY: 0.78, tlY: 0.95, tlH: 0.22, mirX: 1.4, doors: [1.42, 0.58, -0.4, -h + 0.06], handles: [0.8, 0.4] }); },
  cargo: () => { // delivery panel van: rear glass panelled over in body colour, contrasting stripe
    const v = SPECS.van(); const out = [v.geo];
    out.push(...sides([[-1.78, 1.06], [0.52, 1.06], [0.52, 1.74], [-1.78, 1.74]], 0.66, 0.02).map(M.paint));
    out.push(...sides([[-1.78, 0.72], [1.7, 0.72], [1.7, 0.82], [-1.78, 0.82]], 0.735, 0.012).map((g) => M.col(g, '#d63b2f', 0.4, 0.8)));
    return { ...v, geo: mergeGeometries(out) };
  },
};

/* ---------------- commercial vehicles ---------------- */
function bus(lo) {
  const out = [], L = 11, h = L / 2, W = 2.5, R = 0.5, fa = h - 2.3, ra = -h + 3.1, yb = 0.42;
  const prof = [[-h, yb, 0.1], ...arch(ra, R, R + 0.1, yb), ...arch(fa, R, R + 0.1, yb), [h, yb, 0.1], [h + 0.04, 1.6, 0.2], [h - 0.05, 3.05, 0.25], [-h + 0.05, 3.05, 0.25], [-h, 1.4, 0.15]];
  out.push(M.paint(taper(ext(prof, W, 0.05), h, h - 0.4, 0.05, 0.04)));
  // window band with pillars, front/rear screens, livery stripes, destination board
  out.push(...sides([[-h + 0.4, 1.72], [h - 1.25, 1.72], [h - 1.25, 2.62, 0.04], [-h + 0.4, 2.62, 0.04]], W / 2, 0.02).map(M.glass));
  for (let x = -h + 0.4; x < h - 1.3; x += 1.25) out.push(...sides([[x, 1.72], [x + 0.1, 1.72], [x + 0.1, 2.62], [x, 2.62]], W / 2 + 0.012, 0.012).map(M.paint));
  out.push(...sides([[h - 1.2, 0.62], [h - 0.35, 0.62], [h - 0.35, 2.62, 0.04], [h - 1.2, 2.62, 0.04]], W / 2 - 0.0, 0.02).map(M.glass)); // door
  out.push(M.glass(rb(h + 0.03, 2.15, 0, 0.04, 1.05, W - 0.2, 0.03)));
  out.push(M.glass(rb(-h - 0.01, 2.2, 0, 0.04, 0.8, W - 0.3, 0.03)));
  out.push(M.glow(rb(h + 0.05, 2.82, 0, 0.04, 0.24, W - 0.5, 0.02), '#3a2a12'));
  out.push(...sides([[-h + 0.05, 1.4], [h, 1.4], [h, 1.55], [-h + 0.05, 1.55]], W / 2 + 0.005, 0.01).map((g) => M.col(g, '#f2efe6', 0.4, 0.8)));
  out.push(...sides([[-h + 0.05, 1.16], [h, 1.16], [h, 1.24], [-h + 0.05, 1.24]], W / 2 + 0.005, 0.01).map((g) => M.col(g, '#f1c40f', 0.4, 0.8)));
  out.push(M.trim(rb(h + 0.05, 0.58, 0, 0.2, 0.25, W - 0.05, 0.06), '#202020')); out.push(M.trim(rb(-h - 0.03, 0.58, 0, 0.16, 0.25, W - 0.05, 0.06), '#202020'));
  lamps(out, { fx: h + 0.04, fy: 0.95, fz: W / 2 - 0.25, fw: 0.28, fh: 0.16, rx: -h - 0.01, ry: 1.0, rz: W / 2 - 0.15, rw: 0.18, rh: 0.3, wrap: 0, ind: !lo });
  out.push(M.trim(rb(h + 0.06, 1.15, 0, 0.04, 0.3, 1.0, 0.02), '#111'));
  archLiners(out, [fa, ra], R, W); out.push(M.trim(rb(0, 0.5, 0, L - 1.5, 0.12, W - 0.2, 0.03), '#0c0c0c'));
  if (!lo) { mirrors(out, h - 0.05, 2.1, W / 2 + 0.12); out.push(M.trim(rb(0, 3.12, 0, 4.5, 0.18, 1.6, 0.06), '#d9d6cf')); plates(out, h + 0.15, 0.6, -h - 0.12, 0.62, 0.5, true); }
  return { geo: mergeGeometries(out), wheels: [[fa, R, W / 2 - 0.25], [fa, R, -(W / 2 - 0.25)], [ra, R, W / 2 - 0.25], [ra, R, -(W / 2 - 0.25)], [ra, R, W / 2 - 0.55], [ra, R, -(W / 2 - 0.55)]], R, wheel: 'truck', L, W };
}
function truck(lo) { // Indian goods lorry: painted cab, decorated timber body, tarpaulin
  const out = [], L = 9.4, h = L / 2, W = 2.45, R = 0.5, fa = h - 1.25, ra = -h + 2.6, yb = 0.62;
  // cab
  const cab = [[h - 2.3, yb, 0.05], ...arch(fa, R, R + 0.1, yb), [h - 0.05, yb, 0.08], [h + 0.02, 1.35, 0.2], [h - 0.15, 2.3, 0.15], [h - 0.35, 2.9, 0.2], [h - 2.3, 2.9, 0.1]];
  out.push(M.col(taper(ext(cab, W, 0.05), h, h - 0.5, 0.12, 0), '#e2a21b', 0.4, 0.8));
  out.push(M.glass(rb(h - 0.22, 2.42, 0, 0.06, 0.62, W - 0.3, 0.03, 0, -0.18)));
  out.push(...sides([[h - 1.5, 1.95], [h - 0.55, 1.95], [h - 0.45, 2.75, 0.04], [h - 1.5, 2.75, 0.04]], W / 2, 0.02).map(M.glass));
  out.push(M.col(rb(h - 0.3, 2.98, 0, 0.5, 0.12, W + 0.05, 0.04), '#c0392b', 0.5, 0.6)); // visor
  out.push(M.chrome(rb(h + 0.03, 1.2, 0, 0.05, 0.42, 1.3, 0.03)));
  for (let i = 0; i < 4; i++) out.push(M.col(rb(h - 0.02 - i * 0.002, 0.8 + i * 0.18, 0, 0.04, 0.08, W - 0.1, 0.02), ['#27ae60', '#c0392b', '#2e86c1', '#f1c40f'][i], 0.5, 0.6));
  out.push(M.trim(rb(h + 0.05, 0.75, 0, 0.18, 0.28, W - 0.05, 0.05), '#1c1c1c'));
  lamps(out, { fx: h + 0.04, fy: 1.0, fz: W / 2 - 0.22, fw: 0.22, fh: 0.18, rx: -h - 0.02, ry: 0.9, rz: W / 2 - 0.15, rw: 0.18, rh: 0.18, wrap: 0, ind: !lo });
  // load body: painted timber panels, flared top rail, tarpaulin hump
  const by0 = 1.1, bx0 = -h, bx1 = h - 2.35;
  out.push(M.paint(rb((bx0 + bx1) / 2, by0 + 0.9, 0, bx1 - bx0, 1.8, W + 0.05, 0.04)));
  if (!lo) {
    const stripe = ['#c0392b', '#f1c40f', '#27ae60', '#2e86c1', '#e67e22', '#8e44ad'];
    for (let i = 0; i < 6; i++) out.push(...sides([[bx0 + 0.05, by0 + 0.12 + i * 0.27], [bx1 - 0.05, by0 + 0.12 + i * 0.27], [bx1 - 0.05, by0 + 0.2 + i * 0.27], [bx0 + 0.05, by0 + 0.2 + i * 0.27]], W / 2 + 0.03, 0.01).map((g) => M.col(g, stripe[i], 0.5, 0.5)));
    for (let x = bx0 + 0.5; x < bx1; x += 1.0) out.push(...sides([[x, by0], [x + 0.06, by0], [x + 0.06, by0 + 1.8], [x, by0 + 1.8]], W / 2 + 0.04, 0.012).map((g) => M.col(g, '#6b4423', 0.7, 0)));
    out.push(M.col(rb(-h - 0.01, by0 + 0.9, 0, 0.03, 1.6, W - 0.2, 0.02), '#e8e4d8', 0.6, 0.3));
  }
  const tarp = new THREE.CylinderGeometry(W / 2 + 0.02, W / 2 + 0.02, bx1 - bx0 - 0.1, 14, 1, false, -PI / 2, PI); tarp.rotateZ(PI / 2); tarp.scale(1, 0.35, 1); tarp.translate((bx0 + bx1) / 2, by0 + 1.8, 0); out.push(M.col(tarp, '#3e5a3a', 0.85, 0));
  out.push(M.trim(rb(0, 0.82, 0, L - 0.4, 0.22, 1.0, 0.04), '#1e1e1e')); // chassis
  out.push(M.chrome(cy(h - 2.8, 0.85, W / 2 - 0.35, 0.22, 0.9, 14, 'x'))); // fuel tank
  for (const x of [ra - 0.75, fa - 0.7]) for (const s of [-1, 1]) out.push(M.trim(rb(x, 0.55, s * (W / 2 - 0.2), 0.02, 0.5, 0.45, 0.01), '#111'));
  archLiners(out, [fa], R, W);
  if (!lo) { mirrors(out, h - 0.4, 2.2, W / 2 + 0.1); plates(out, h + 0.15, 0.75, -h - 0.04, 0.7, 0.5, true); }
  return { geo: mergeGeometries(out), wheels: [[fa, R, W / 2 - 0.2], [fa, R, -(W / 2 - 0.2)], [ra, R, W / 2 - 0.2], [ra, R, -(W / 2 - 0.2)], [ra, R, W / 2 - 0.5], [ra, R, -(W / 2 - 0.5)], [ra - 1.25, R, W / 2 - 0.2], [ra - 1.25, R, -(W / 2 - 0.2)]], R, wheel: 'truck', L, W };
}
function minitruck(lo) { // "chhota haathi": small tall cab, open load bed
  const out = [], L = 3.8, h = L / 2, W = 1.5, R = 0.27, fa = h - 0.55, ra = -h + 0.85, yb = 0.32;
  const cab = [[h - 1.25, yb, 0.03], ...arch(fa, R, R + 0.06, yb), [h - 0.02, yb, 0.06], [h + 0.02, 1.0, 0.1], [h - 0.18, 1.8, 0.1], [h - 1.25, 1.85, 0.06]];
  out.push(M.paint(taper(ext(cab, W, 0.04), h, h - 0.3, 0.1, 0)));
  out.push(M.glass(rb(h - 0.07, 1.4, 0, 0.04, 0.55, W - 0.2, 0.03, 0, -0.2)));
  out.push(...sides([[h - 1.05, 1.15], [h - 0.35, 1.15], [h - 0.25, 1.72, 0.03], [h - 1.05, 1.72, 0.03]], W / 2, 0.015).map(M.glass));
  out.push(M.trim(rb(h - 0.0, 0.55, 0, 0.1, 0.18, W - 0.05, 0.04)));
  lamps(out, { fx: h + 0.02, fy: 0.85, fz: W / 2 - 0.2, fw: 0.18, fh: 0.12, rx: -h, ry: 0.75, rz: W / 2 - 0.08, rw: 0.1, rh: 0.15, wrap: 0, ind: !lo });
  const bx0 = -h, bx1 = h - 1.3;
  out.push(M.trim(rb((bx0 + bx1) / 2, 0.66, 0, bx1 - bx0, 0.08, W + 0.05, 0.02), '#2a2a2a'));
  for (const s of [-1, 1]) out.push(M.col(rb((bx0 + bx1) / 2, 0.88, s * (W / 2 + 0.01), bx1 - bx0, 0.36, 0.04, 0.015), '#cfcfc8', 0.5, 0.4));
  out.push(M.col(rb(bx0 + 0.02, 0.88, 0, 0.04, 0.36, W, 0.015), '#cfcfc8', 0.5, 0.4)); out.push(M.col(rb(bx1 - 0.02, 1.0, 0, 0.04, 0.6, W, 0.015), '#cfcfc8', 0.5, 0.4));
  out.push(M.trim(rb(0, 0.45, 0, L - 0.6, 0.12, 0.7, 0.03), '#1a1a1a'));
  archLiners(out, [fa], R, W);
  if (!lo) { mirrors(out, h - 0.3, 1.2, W / 2 + 0.02); plates(out, h + 0.07, 0.55, -h - 0.02, 0.62, 0.3, true); }
  return { geo: mergeGeometries(out), wheels: [[fa, R, W / 2 - 0.1], [fa, R, -(W / 2 - 0.1)], [ra, R, W / 2 - 0.1], [ra, R, -(W / 2 - 0.1)]], R, wheel: 'small', L, W };
}
function auto(lo, region) { // Bajaj three-wheeler: front cowl, open cabin, canvas roof
  const out = [], R = 0.21, W = 1.3, yb = 0.22, roofCol = region === 'rajasthan' || region === 'ghats' ? '#f2c21b' : '#f2c21b';
  // floor pan + rear passenger tub, tapered nose cowl in body colour
  out.push(M.paint(taper(ext([[-1.25, yb + 0.06, 0.05], [0.9, yb + 0.06], [1.22, 0.35, 0.1], [1.25, 1.0, 0.08], [1.05, 1.08, 0.05], [0.95, 0.62, 0.05], [-0.25, 0.6], [-0.3, 0.95, 0.05], [-1.25, 1.0, 0.12]], W, 0.04), 1.25, 0.6, 0.55, 0.05)));
  out.push(M.col(rb(-0.72, 0.4, 0, 1.0, 0.32, W + 0.04, 0.05), '#161616', 0.6, 0.3)); // black lower skirt
  // canopy roof and its frame
  const roof = new THREE.CylinderGeometry(0.75, 0.75, 2.05, 18, 1, false, -PI * 0.42, PI * 0.84); roof.rotateZ(PI / 2); roof.scale(1, 0.3, (W + 0.06) / 1.5); roof.translate(-0.12, 1.5, 0);
  out.push(M.col(roof, roofCol, 0.75, 0.2));
  out.push(M.col(rb(-0.12, 1.52, 0, 2.05, 0.04, W + 0.04, 0.02), roofCol, 0.75, 0.2));
  out.push(M.col(ext([[-1.25, 0.95], [-1.12, 0.95], [-1.0, 1.55, 0.2], [-1.25, 1.55]], W - 0.02, 0.02), roofCol, 0.8, 0)); // rear canvas
  for (const s of [-1, 1]) { out.push(M.trim(tube([[1.0, 1.05, s * 0.55], [0.98, 1.5, s * 0.6]], 0.022))); out.push(M.trim(tube([[-0.25, 0.95, s * 0.62], [-0.27, 1.5, s * 0.63]], 0.022))); }
  out.push(M.glass(rb(1.02, 1.3, 0, 0.03, 0.42, 1.1, 0.03, 0, -0.08)));
  out.push(M.trim(rb(1.0, 1.03, 0, 0.12, 0.04, 1.15, 0.02)));
  // handlebar, headlight on the cowl nose, tail lamps, seats
  out.push(M.chrome(tube([[0.75, 0.98, -0.35], [0.82, 1.02, 0], [0.75, 0.98, 0.35]], 0.016)));
  out.push(M.head(sp(1.25, 0.82, 0, 0.05, 0.08, 0.08)));
  for (const s of [-1, 1]) { out.push(M.tail(rb(-1.26, 0.75, s * 0.52, 0.03, 0.12, 0.08, 0.02))); if (!lo) out.push(M.ind(rb(1.08, 1.0, s * 0.45, 0.04, 0.04, 0.06, 0.01))); }
  out.push(M.col(rb(-0.85, 0.72, 0, 0.45, 0.14, W - 0.15, 0.05), '#1c1c1c', 0.6, 0.2)); out.push(M.col(rb(-1.05, 1.0, 0, 0.1, 0.45, W - 0.15, 0.04), '#1c1c1c', 0.6, 0.2));
  out.push(M.col(rb(0.45, 0.72, 0, 0.35, 0.12, 0.55, 0.04), '#1c1c1c', 0.6, 0.2));
  if (!lo) { plates(out, 1.27, 0.5, -1.27, 0.55, 0.26, true); for (const s of [-1, 1]) out.push(M.chrome(tube([[0.95, 1.05, s * 0.5], [1.05, 1.15, s * 0.68]], 0.008))); }
  return { geo: mergeGeometries(out), wheels: [[1.0, R, 0], [-0.78, R, 0.55], [-0.78, R, -0.55]], R, wheel: 'small', L: 2.65, W, rider: [0.45, 0.62, 0, 'ride'] };
}
function erick(lo) { // battery e-rickshaw: low box, flat roof on poles, open sides
  const out = [], R = 0.2, W = 1.0;
  out.push(M.paint(taper(ext([[-1.25, 0.25, 0.05], [0.9, 0.25], [1.18, 0.35, 0.1], [1.25, 0.95, 0.08], [1.08, 1.0, 0.04], [0.98, 0.58], [-1.25, 0.6, 0.05]], W, 0.03), 1.25, 0.7, 0.45, 0.02)));
  out.push(M.col(rb(-0.15, 1.82, 0, 2.5, 0.06, W + 0.15, 0.03), '#2a6db3', 0.6, 0.4));
  for (const x of [1.0, -1.2]) for (const s of [-1, 1]) out.push(M.chrome(tube([[x, 0.58, s * 0.47], [x, 1.8, s * 0.5]], 0.018)));
  out.push(M.glass(rb(1.02, 1.32, 0, 0.03, 0.55, 0.85, 0.03, 0, -0.06)));
  out.push(M.col(rb(-0.55, 0.78, 0, 0.45, 0.12, W - 0.1, 0.04), '#3a2a22', 0.7, 0.1)); out.push(M.col(rb(-0.78, 1.05, 0, 0.08, 0.45, W - 0.1, 0.03), '#3a2a22', 0.7, 0.1));
  out.push(M.col(rb(-1.1, 0.78, 0, 0.35, 0.12, W - 0.1, 0.04), '#3a2a22', 0.7, 0.1));
  out.push(M.chrome(tube([[0.72, 1.0, -0.3], [0.8, 1.04, 0], [0.72, 1.0, 0.3]], 0.015)));
  out.push(M.head(sp(1.25, 0.8, 0, 0.05, 0.07, 0.07))); for (const s of [-1, 1]) out.push(M.tail(rb(-1.26, 0.5, s * 0.4, 0.03, 0.1, 0.06, 0.02)));
  if (!lo) plates(out, 1.26, 0.45, -1.26, 0.45, 0.24, true);
  return { geo: mergeGeometries(out), wheels: [[1.0, R, 0], [-0.85, R, 0.45], [-0.85, R, -0.45]], R, wheel: 'small', L: 2.6, W, rider: [0.42, 0.6, 0, 'ride'] };
}
function tractor(lo) {
  const out = [], Rf = 0.38, Rr = 0.72;
  out.push(M.paint(rb(0.55, 1.15, 0, 1.75, 0.62, 0.72, 0.1))); // hood
  out.push(M.trim(rb(1.43, 1.12, 0, 0.04, 0.48, 0.55, 0.03), '#141414'));
  out.push(M.paint(rb(-0.55, 1.1, 0, 0.7, 0.8, 0.8, 0.08)));
  for (const s of [-1, 1]) { const f = new THREE.CylinderGeometry(Rr + 0.08, Rr + 0.08, 0.5, 18, 1, true, -PI * 0.1, PI * 1.1); f.rotateX(PI / 2); f.translate(-0.75, Rr, s * 0.72); out.push(M.paint(f)); }
  out.push(M.col(rb(-0.75, 1.42, 0, 0.42, 0.1, 0.5, 0.05), '#1a1a1a', 0.7, 0)); out.push(M.col(rb(-0.95, 1.7, 0, 0.08, 0.45, 0.45, 0.04), '#1a1a1a', 0.7, 0));
  out.push(M.trim(tube([[-0.25, 1.45, 0], [-0.05, 1.75, 0]], 0.025))); out.push(M.trim(cy(-0.05, 1.78, 0, 0.18, 0.03, 16, 'y')));
  out.push(M.chrome(tube([[0.9, 1.4, 0.25], [0.9, 2.15, 0.25]], 0.04)));
  out.push(M.head(sp(1.45, 1.25, 0.2, 0.03, 0.06, 0.06))); out.push(M.head(sp(1.45, 1.25, -0.2, 0.03, 0.06, 0.06)));
  for (const s of [-1, 1]) out.push(M.tail(rb(-1.1, 1.3, s * 0.85, 0.04, 0.08, 0.08, 0.02)));
  out.push(M.trim(rb(0.6, 0.62, 0, 1.6, 0.3, 0.5, 0.06), '#2a2a2a'));
  return { geo: mergeGeometries(out), wheels: [[1.15, Rf, 0.62], [1.15, Rf, -0.62], [-0.75, Rr, 0.72], [-0.75, Rr, -0.72]], R: Rr, wheel: 'tractor', wheelSizes: [Rf, Rf, Rr, Rr], L: 3.3, W: 1.8, rider: [-0.72, 1.48, 0, 'ride'] };
}

/* ---------------- two-wheelers ---------------- */
function motorcycle(lo) { // commuter 100-125 cc
  const out = [], R = 0.3;
  out.push(M.paint(sp(0.18, 0.88, 0, 0.3, 0.12, 0.15)));                                   // tank
  out.push(M.paint(rb(-0.12, 0.66, 0, 0.36, 0.2, 0.2, 0.06)));                             // side panels
  out.push(M.col(rb(-0.25, 0.86, 0, 0.62, 0.08, 0.22, 0.04), '#141414', 0.7, 0.1));        // seat
  out.push(M.trim(rb(0.12, 0.48, 0, 0.32, 0.26, 0.22, 0.05), '#6b6e72'));                  // engine
  out.push(M.chrome(tube([[0.18, 0.36, 0.13], [-0.2, 0.38, 0.17], [-0.62, 0.45, 0.17]], 0.035)));
  out.push(M.trim(tube([[0.52, 0.95, 0], [0.18, 0.62, 0], [-0.3, 0.7, 0], [-0.72, 0.82, 0]], 0.025), '#202020')); // frame
  for (const s of [-1, 1]) out.push(M.chrome(tube([[0.6, 0.3, s * 0.07], [0.48, 0.98, s * 0.07]], 0.02)));        // forks
  out.push(M.chrome(tube([[0.46, 1.05, -0.33], [0.5, 1.02, 0], [0.46, 1.05, 0.33]], 0.013)));
  out.push(M.paint(rb(0.53, 0.96, 0, 0.1, 0.16, 0.2, 0.05))); out.push(M.head(sp(0.6, 0.93, 0, 0.03, 0.07, 0.07)));
  out.push(M.paint(new THREE.TorusGeometry(R + 0.04, 0.04, 6, 14, PI * 0.6).rotateZ(PI * 0.2).translate(0.62, R, 0)));
  out.push(M.col(new THREE.TorusGeometry(R + 0.04, 0.05, 6, 14, PI * 0.6).rotateZ(PI * 0.35).translate(-0.62, R, 0), '#141414', 0.6, 0.2));
  out.push(M.tail(rb(-0.8, 0.86, 0, 0.04, 0.05, 0.1, 0.015)));
  if (!lo) { for (const s of [-1, 1]) { out.push(M.ind(rb(0.55, 0.9, s * 0.13, 0.04, 0.03, 0.04, 0.01))); out.push(M.chrome(tube([[0.46, 1.06, s * 0.25], [0.44, 1.22, s * 0.28]], 0.008))); out.push(M.chrome(sp(0.44, 1.23, s * 0.28, 0.01, 0.03, 0.04))); } out.push(M.plate(rb(-0.84, 0.7, 0, 0.01, 0.1, 0.18, 0.004), '#f2f2ec')); }
  return { geo: mergeGeometries(out), wheels: [[0.62, R, 0], [-0.62, R, 0]], R, wheel: 'bike', L: 2.0, W: 0.7, rider: [-0.22, 0.86, 0, 'ride'], pillion: [-0.5, 0.88, 0] };
}
function scooter(lo) { // step-through gearless scooter
  const out = [], R = 0.22;
  out.push(M.paint(ext([[0.42, 0.3, 0.04], [0.62, 0.42, 0.08], [0.7, 1.0, 0.05], [0.6, 1.02], [0.48, 0.42]], 0.4, 0.04)));   // front apron
  out.push(M.paint(rb(0.18, 0.3, 0, 0.5, 0.08, 0.32, 0.03)));                                                                   // floorboard
  out.push(M.paint(taper(ext([[-0.72, 0.36, 0.1], [-0.05, 0.3, 0.05], [0.05, 0.55, 0.1], [-0.1, 0.78, 0.1], [-0.78, 0.74, 0.15]], 0.38, 0.05), 0.8, 0.0, 0.3, 0.3))); // rear cowl
  out.push(M.col(rb(-0.38, 0.8, 0, 0.62, 0.08, 0.3, 0.04), '#141414', 0.7, 0.1));
  out.push(M.paint(rb(0.6, 1.05, 0, 0.16, 0.12, 0.42, 0.05))); out.push(M.head(sp(0.68, 1.04, 0, 0.03, 0.05, 0.08)));
  out.push(M.chrome(tube([[0.58, 1.08, -0.34], [0.62, 1.1, 0], [0.58, 1.08, 0.34]], 0.012)));
  out.push(M.trim(new THREE.TorusGeometry(R + 0.04, 0.035, 6, 14, PI * 0.7).rotateZ(PI * 0.15).translate(0.62, R, 0), '#181818'));
  out.push(M.tail(rb(-0.8, 0.66, 0, 0.04, 0.06, 0.16, 0.02)));
  if (!lo) for (const s of [-1, 1]) { out.push(M.ind(rb(0.67, 0.98, s * 0.16, 0.03, 0.03, 0.05, 0.01))); out.push(M.chrome(tube([[0.58, 1.1, s * 0.22], [0.56, 1.25, s * 0.25]], 0.008))); }
  return { geo: mergeGeometries(out), wheels: [[0.62, R, 0], [-0.55, R, 0]], R, wheel: 'scooter', L: 1.76, W: 0.7, rider: [-0.3, 0.8, 0, 'ride'], pillion: [-0.6, 0.82, 0] };
}
function bicycle() {
  const out = [], R = 0.34, t = (p, r = 0.014) => M.col(tube(p, r, 5), '#1d3b6b', 0.5, 0.4);
  out.push(t([[-0.52, R, 0], [-0.05, 0.5, 0]])); out.push(t([[-0.05, 0.5, 0], [0.38, 0.88, 0]])); out.push(t([[-0.05, 0.5, 0], [-0.15, 0.9, 0]])); out.push(t([[-0.15, 0.88, 0], [0.38, 0.88, 0]])); out.push(t([[-0.52, R, 0], [-0.15, 0.88, 0]]));
  out.push(M.chrome(tube([[0.52, R, 0], [0.4, 0.98, 0]], 0.012))); out.push(M.chrome(tube([[0.36, 1.0, -0.28], [0.4, 1.02, 0], [0.36, 1.0, 0.28]], 0.011)));
  out.push(M.col(rb(-0.17, 0.93, 0, 0.22, 0.05, 0.1, 0.02), '#151515', 0.7, 0)); out.push(M.chrome(cy(-0.05, 0.5, 0, 0.08, 0.02, 12)));
  out.push(M.col(rb(-0.6, 0.72, 0, 0.36, 0.02, 0.16, 0.005), '#222', 0.6, 0));
  return { geo: mergeGeometries(out), wheels: [[0.52, R, 0], [-0.52, R, 0]], R, wheel: 'cycle', L: 1.75, W: 0.6, rider: [-0.17, 0.92, 0, 'ride'] };
}

/* ---------------- wheels ---------------- */
function wheelGeo(type, R, lo) {
  const out = [], w = { car: 0.19, truck: 0.28, small: 0.14, bike: 0.08, scooter: 0.1, cycle: 0.035, tractor: 0.36 }[type] || 0.18, rr = type === 'cycle' ? R - 0.03 : R * (type === 'tractor' ? 0.62 : 0.66), n = lo ? 8 : 16;
  // tyre: rounded-section lathe around Z
  const prof = [[rr, -w / 2], [R - 0.035, -w / 2], [R, -w / 2 + 0.03], [R, w / 2 - 0.03], [R - 0.035, w / 2], [rr, w / 2]].map(([r, y]) => new THREE.Vector2(r, y));
  const ty = new THREE.LatheGeometry(prof, n); ty.rotateX(PI / 2); out.push(M.rubber(ty));
  if (type === 'tractor' && !lo) for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2, g = new THREE.BoxGeometry(0.08, 0.05, w * 0.9); g.rotateZ(a); g.translate(Math.cos(a) * R, Math.sin(a) * R, 0); out.push(M.rubber(g)); }
  if (type === 'cycle' || (type === 'bike' && !lo)) { // wire spokes
    out.push(M.chrome(cy(0, 0, 0, rr, 0.02, n, 'z', true))); out.push(M.chrome(cy(0, 0, 0, 0.035, w * 0.8, 10)));
    if (!lo) for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2, g = new THREE.CylinderGeometry(0.003, 0.003, rr, 3, 1, true); g.rotateZ(a - PI / 2); g.translate(Math.cos(a) * rr / 2, Math.sin(a) * rr / 2, (i % 2 ? 1 : -1) * 0.01); out.push(M.chrome(g)); }
  } else { // pressed / alloy rim with spokes, hub cap
    const face = type === 'truck' || type === 'small' || type === 'tractor' ? '#3a3d40' : '#c8ccd0';
    const dish = new THREE.LatheGeometry([[0.0, w * 0.32], [rr * 0.25, w * 0.34], [rr * 0.8, w * 0.22], [rr, w * 0.4]].map(([r, y]) => new THREE.Vector2(r, y)), n); dish.rotateX(PI / 2); out.push(stamp(dish, face, 0.35, 0.8, 0.5));
    if (!lo && type === 'car') for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2, g = new THREE.BoxGeometry(rr * 0.7, rr * 0.16, 0.03).translate(rr * 0.52, 0, w * 0.36); g.rotateZ(a); out.push(stamp(g, '#d8dce0', 0.25, 0.9, 0.6)); }
    if (type === 'tractor') out.push(M.col(cy(0, 0, w * 0.3, rr * 0.95, 0.02, n), '#f2c21b', 0.5, 0.4));
    out.push(M.chrome(cy(0, 0, w * 0.38, rr * 0.18, 0.03, 12)));
  }
  return mergeGeometries(out);
}

/* ---------------- catalogue ---------------- */
const BUILD = { hatch: (lo) => SPECS.hatch(lo), compact: (lo) => SPECS.compact(lo), sedan: (lo) => SPECS.sedan(lo), suv: (lo) => SPECS.suv(lo), van: (lo) => SPECS.van(lo), cargo: (lo) => SPECS.cargo(lo), bus, truck, minitruck, auto, erick, tractor, bike: motorcycle, scooter, cycle: bicycle };
export const TYPES = Object.keys(BUILD);
export const INFO = { // speed range m/s, two-wheeler flag, paint palette
  hatch: { v: [11, 16] }, compact: { v: [10, 14] }, sedan: { v: [12, 17] }, suv: { v: [12, 17] }, van: { v: [9, 13] }, cargo: { v: [9, 13], paint: ['#f4f4f0', '#e9e6dc'] },
  bus: { v: [10, 13], paint: ['#c43b2c', '#2a6db3', '#d9d4c8', '#1f7a4a', '#e2a21b'] }, truck: { v: [8, 12], paint: ['#e85d1a', '#2e86c1', '#27ae60', '#c0392b', '#f1c40f'] }, minitruck: { v: [8, 11], paint: ['#f4f4f0', '#f2c21b', '#2e86c1'] },
  auto: { v: [7, 10], paint: ['#2f8a3a', '#1c1c1c', '#2f8a3a'] }, erick: { v: [5, 7], paint: ['#2a6db3', '#f4f4f0', '#27ae60', '#c0392b'] }, tractor: { v: [5, 7], paint: ['#c0392b', '#2e5fa8', '#c0392b'] },
  bike: { v: [10, 15], two: true, paint: ['#1c1c1c', '#c0392b', '#2e5fa8', '#7f8c8d', '#1c1c1c'] }, scooter: { v: [9, 12], two: true, paint: ['#f4f4f0', '#7f8c8d', '#c0392b', '#2e5fa8', '#1c1c1c', '#8e44ad'] }, cycle: { v: [3.5, 5], two: true, paint: ['#1d3b6b'] },
};
const CAR_PAINT = ['#f4f4f0', '#f4f4f0', '#f4f4f0', '#c9ccd0', '#c9ccd0', '#7d8288', '#2b2d30', '#b22d2d', '#2d4f8a', '#6b4a33', '#3c6b52', '#e8e2d0'];
export function paintFor(type, r) { const p = INFO[type].paint || CAR_PAINT; return C(p[Math.floor(r() * p.length)]); }
const MODELS = {};
export function model(type, lo = false, region = 'punjab') {
  const key = type + (lo ? ':lo' : '');
  if (MODELS[key]) return MODELS[key];
  const prev = CURVE; CURVE = lo ? 1 : 4; LO = lo;
  const d = BUILD[type](lo, region); CURVE = prev; LO = false;
  d.geo.computeBoundingSphere(); d.geo.userData.shared = true;
  // distant LOD carries its wheels baked in (no spinning needed that far away)
  if (lo) { LO = true; const ws = d.wheels.map(([x, y, z], i) => { const g = wheelGeo(d.wheel, (d.wheelSizes && d.wheelSizes[i]) || d.R, true).clone(); if (z < 0) g.rotateY(PI); g.translate(x, y, z); return g; }); d.geo = mergeGeometries([d.geo, ...ws]); d.geo.computeBoundingSphere(); d.geo.userData.shared = true; LO = false; }
  MODELS[key] = d; return d;
}
const WHEELS = {};
export function wheelModel(type, R) { const key = type + R.toFixed(2); return (WHEELS[key] ||= (() => { const g = wheelGeo(type, R, false); g.computeBoundingSphere(); g.userData.shared = true; return g; })()); }

/* ---------------- instanced fleet: draws any number of vehicles of every model ---------------- */
// add(type, matrix, paint, state, wheelSpin, near) each frame between begin() and end()
export class Fleet {
  constructor(parent, { max = 24, shadows = true, region = 'punjab', types = TYPES } = {}) {
    this.g = new THREE.Group(); parent.add(this.g); this.sets = {}; this.region = region; this.m4 = new THREE.Matrix4(); this.w4 = new THREE.Matrix4(); this.r4 = new THREE.Matrix4();
    for (const t of types) {
      const mk = (geo, n) => { const gg = new THREE.BufferGeometry(); for (const k of Object.keys(geo.attributes)) gg.setAttribute(k, geo.attributes[k]); gg.boundingSphere = new THREE.Sphere(new V3(), 1e5); gg.setAttribute('iPaint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); gg.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); const im = new THREE.InstancedMesh(gg, vehicleMat(), n); im.count = 0; im.castShadow = shadows; im.receiveShadow = true; im.frustumCulled = false; this.g.add(im); return im; };
      const hi = model(t, false, region), lo = model(t, true, region), wheelIMs = {};
      for (let i = 0; i < hi.wheels.length; i++) { const R = (hi.wheelSizes && hi.wheelSizes[i]) || hi.R, key = R.toFixed(2); if (!wheelIMs[key]) wheelIMs[key] = mk(wheelModel(hi.wheel, R), max * 4); }
      this.sets[t] = { hi: mk(hi.geo, max), lo: mk(lo.geo, max), wheels: wheelIMs, def: hi }; this.sets[t].lo.castShadow = false;
    }
  }
  begin() { for (const s of Object.values(this.sets)) { s.hi.count = 0; s.lo.count = 0; for (const w of Object.values(s.wheels)) w.count = 0; } }
  add(type, mat, paint, state, spin, near) {
    const s = this.sets[type]; if (!s) return; const im = near ? s.hi : s.lo, i = im.count; if (i >= im.instanceMatrix.count) return;
    im.setMatrixAt(i, mat); im.geometry.attributes.iPaint.setXYZ(i, paint.r, paint.g, paint.b); im.geometry.attributes.iState.setXYZW(i, state[0], state[1], state[2], state[3]); im.count = i + 1;
    if (!near) return;
    s.def.wheels.forEach(([x, y, z], k) => {
      const R = (s.def.wheelSizes && s.def.wheelSizes[k]) || s.def.R, w = s.wheels[R.toFixed(2)], j = w.count; if (j >= w.instanceMatrix.count) return;
      const a = spin * (s.def.R / R);
      if (z < -0.01) this.r4.makeRotationY(PI).multiply(this.m4.makeRotationZ(a)); else this.r4.makeRotationZ(-a);
      this.w4.makeTranslation(x, y, z).multiply(this.r4); this.m4.multiplyMatrices(mat, this.w4); w.setMatrixAt(j, this.m4); w.geometry.attributes.iState.setXYZW(j, 0, 0, 0, 0); w.count = j + 1;
    });
  }
  end() { for (const s of Object.values(this.sets)) for (const im of [s.hi, s.lo, ...Object.values(s.wheels)]) { im.visible = im.count > 0; if (!im.visible) continue; im.instanceMatrix.needsUpdate = true; im.geometry.attributes.iPaint.needsUpdate = true; im.geometry.attributes.iState.needsUpdate = true; } }
  dispose() { this.g.parent && this.g.parent.remove(this.g); for (const s of Object.values(this.sets)) for (const im of [s.hi, s.lo, ...Object.values(s.wheels)]) { im.geometry.dispose(); im.dispose(); } }
}
// Hundreds of parked vehicles round a station: full models only right beside the camera, the light build a little further,
// and one simple shape for all types beyond that (a single draw per cell). World.update moves them between the three
// through g.userData.lods, the same way as the trees. Yields between cells.
let TINY = null;
function tinyCar() { // unit size, standing on y = 0: body and roof take the paint, the windows between them stay dark
  if (TINY) return TINY; const pos = [], nor = [], col = [], idx = [], bx = (x0, x1, y0, y1, w, c, top = true) => { for (const [n, q] of [[[0, 0, 1], [[x0, y0, w], [x1, y0, w], [x1, y1, w], [x0, y1, w]]], [[0, 0, -1], [[x1, y0, -w], [x0, y0, -w], [x0, y1, -w], [x1, y1, -w]]], [[1, 0, 0], [[x1, y0, w], [x1, y0, -w], [x1, y1, -w], [x1, y1, w]]], [[-1, 0, 0], [[x0, y0, -w], [x0, y0, w], [x0, y1, w], [x0, y1, -w]]], ...(top ? [[[0, 1, 0], [[x0, y1, w], [x1, y1, w], [x1, y1, -w], [x0, y1, -w]]]] : [])]) { const a = pos.length / 3; for (const p of q) { pos.push(...p); nor.push(...n); col.push(c, c, c); } idx.push(a, a + 1, a + 2, a, a + 2, a + 3); } };
  bx(-0.5, 0.5, 0.16, 0.56, 0.5, 1); bx(-0.42, 0.24, 0.56, 0.9, 0.45, 0.06, false); bx(-0.42, 0.24, 0.9, 1, 0.45, 1); bx(-0.4, 0.4, 0, 0.16, 0.44, 0.04, false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.userData.shared = true;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }); return (TINY = { g, mat, size: {} });
}
class ParkedCell {
  constructor(group, list, region, shadows, lite) {
    this.list = list; this.n = list.length; this.near = lite ? 14 : 26; this.mid = lite ? 45 : 85; const T = tinyCar(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new V3(), by = {};
    for (const v of list) { c.add(new V3(v.x, v.y, v.z)); by[v.type] = (by[v.type] || 0) + 1; } c.divideScalar(this.n); let rad = 0; for (const v of list) rad = Math.max(rad, Math.hypot(v.x - c.x, v.z - c.z)); this.c = c; this.rad = rad; this.key = ''; this.far = 0;
    const g = this.g = new THREE.Group(); group.add(g); this.fleet = new Fleet(g, { max: Math.max(...Object.values(by)), shadows, region, types: Object.keys(by) }); const ball = new THREE.Sphere(c, rad + 8); for (const s of Object.values(this.fleet.sets)) for (const im of [s.hi, s.lo, ...Object.values(s.wheels)]) im.boundingSphere = ball;
    const im = this.tiny = new THREE.InstancedMesh(T.g, T.mat, this.n); im.boundingSphere = ball; im.receiveShadow = true; g.add(im); this.mats = []; this.small = []; this.tier = new Int8Array(this.n).fill(-1);
    for (const v of list) { const z = (T.size[v.type] ||= (() => { const b = model(v.type, true, region).geo; if (!b.boundingBox) b.computeBoundingBox(); return b.boundingBox.getSize(new V3()); })()); q.setFromEuler(e.set(0, v.yaw, 0)); this.mats.push(m.compose(new V3(v.x, v.y, v.z), q, new V3(1, 1, 1)).clone()); this.small.push(m.compose(new V3(v.x, v.y, v.z), q, new V3(z.x, z.y, z.z)).clone()); }
    this.tint = list.map((v) => (v.type === 'auto' ? C('#a9a13a') : INFO[v.type].two ? C('#3a3c40') : v.paint)); im.setColorAt(0, this.tint[0]); this.update(1e7, 1e7);
  }
  update(x, z) {
    const d0 = Math.hypot(x - this.c.x, z - this.c.z); if (d0 - this.rad > this.mid + 6 && this.far === 2) return; this.g.visible = d0 - this.rad < 900; let changed = false, any = false;
    for (let i = 0; i < this.n; i++) { const v = this.list[i], d = Math.hypot(v.x - x, v.z - z), t = this.tier[i], k = d < this.near + (t === 0 ? 3 : 0) ? 0 : d < this.mid + (t === 1 ? 5 : 0) ? 1 : 2; if (k !== t) { this.tier[i] = k; changed = true; } if (k < 2) any = true; }
    this.far = any ? 1 : 2; if (!changed) return; const f = this.fleet; let n = 0; f.begin(); for (let i = 0; i < this.n; i++) { const v = this.list[i]; if (this.tier[i] === 2) { this.tiny.setMatrixAt(n, this.small[i]); this.tiny.setColorAt(n++, this.tint[i]); } else f.add(v.type, this.mats[i], v.paint, [0, 0, 0, 0], v.spin || 0, this.tier[i] === 0); }
    f.end(); this.tiny.count = n; this.tiny.visible = n > 0; this.tiny.instanceMatrix.needsUpdate = true; this.tiny.instanceColor.needsUpdate = true;
  }
}
export function* parkMany(g, list, region, shadows, lite, cell = 90) {
  const cells = new Map(); for (const v of list) { const k = Math.floor(v.x / cell) + ',' + Math.floor(v.z / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v); }
  for (const vs of cells.values()) { (g.userData.lods ||= []).push(new ParkedCell(g, vs, region, shadows, lite)); yield; }
}
// a static group of parked vehicles (forecourts, streets): list [{type, x, y, z, yaw, paint}]
export function parked(list, region, shadows = true, cell = 140) {
  // Parked vehicles sit still, so each ~140 m cell gets a LOD: full models with wheels and shadows near,
  // the light baked-wheel build beyond PARK_FAR, nothing past that. Real bounds let the cells frustum-cull.
  const g = new THREE.Group(), cells = new Map(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new V3(1, 1, 1), fleets = [];
  for (const v of list) { const k = Math.floor(v.x / cell) + ',' + Math.floor(v.z / cell); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(v); }
  for (const vs of cells.values()) {
    const c = new V3(); for (const v of vs) c.add(new V3(v.x, v.y, v.z)); c.divideScalar(vs.length);
    const lod = new THREE.LOD(); lod.position.copy(c); lod.autoUpdate = true; g.add(lod);
    const byT = {}; for (const v of vs) (byT[v.type] ||= []).push(v);
    const max = Math.max(1, ...Object.values(byT).map((l) => l.length)), types = Object.keys(byT);
    for (const near of [true, false]) {
      const holder = new THREE.Group(), off = new THREE.Group(); off.position.copy(c).negate(); holder.add(off);
      const f = new Fleet(off, { max, shadows: shadows && near, region, types }); fleets.push(f);
      f.begin(); for (const v of vs) { q.setFromEuler(e.set(0, v.yaw, 0)); m.compose(new V3(v.x, v.y, v.z), q, one); f.add(v.type, m, v.paint, [0, 0, 0, 0], v.spin || 0, near); } f.end();
      for (const s of Object.values(f.sets)) for (const im of [s.hi, s.lo, ...Object.values(s.wheels)]) { if (!im.count) { im.parent && im.parent.remove(im); continue; } im.geometry.boundingSphere = null; im.geometry.computeBoundingSphere(); im.boundingSphere = null; im.computeBoundingSphere(); }
      lod.addLevel(holder, near ? 0 : PARK_FAR);
    }
    lod.addLevel(new THREE.Object3D(), PARK_FAR * 6);
  }
  g.userData.fleets = fleets; return g;
}
