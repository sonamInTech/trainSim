// Train on the track: distance-based vehicle placement (bogie pivots on the curve), wheel spin,
// body sway, headlight, and the longitudinal physics model.
import { HIDDEN } from '../world/shadows.js';
import { THREE, V3, PI, clamp, lerp } from '../lib/util.js';
import { M, setHeadlights } from '../lib/materials.js';
import { spinWheels } from '../trains/vehicle.js';
import { rimLight } from '../world/surface.js';
import { TRACK_MAT } from '../world/track.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merge every static mesh of a vehicle body (shell, frames, grilles, handrails, windows...) into one mesh per
// material. Moving or switchable parts stay separate: bogies and wheelsets, pantographs, decals that fade with
// distance, and anything flagged userData.keep. A 20-coach train drops from hundreds of draw calls to tens.
// The shadow pass draws every shadow-casting mesh separately; a vehicle has ~40 of them. Replace them with one
// merged positions-only copy attached to the vehicle that writes nothing in the colour pass (no colour, no depth)
// but casts exactly the same shadow. Bogie yaw on curves and wheel spin don't change the shadow visibly.
let PROXY_MAT = null;
// Far bogies: a frame block and wheel discs (about 300 triangles instead of ~24,000 for a detailed FIAT bogie).
// One shared geometry per bogie size; the stand-in rides inside the bogie group so it still swivels.
const LO_GEO = new Map();
function bogieStandIn(bg) {
  if (bg.lo) return bg.lo;
  bg.group.updateMatrixWorld(true);
  const box3 = new THREE.Box3(), inv = new THREE.Matrix4().copy(bg.group.matrixWorld).invert(), tmp = new THREE.Box3();
  bg.group.traverse((m) => { if (m.isMesh && m.geometry) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); tmp.copy(m.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); box3.union(tmp); } });
  if (box3.isEmpty()) return null;
  const ws = (bg.wheelsets || []).map((w) => [+w.obj.position.x.toFixed(2), +(w.R || 0.46).toFixed(3), +w.obj.position.y.toFixed(2)]);
  const key = [box3.min.x, box3.max.x, box3.min.y, box3.max.y, box3.min.z, box3.max.z].map((v) => v.toFixed(2)).join(',') + '|' + ws.join(';');
  let geo = LO_GEO.get(key);
  if (!geo) {
    const parts = [], sz = box3.getSize(new V3()), c = box3.getCenter(new V3());
    const fy0 = Math.max(box3.min.y, (ws[0] ? ws[0][2] : c.y) - 0.15);
    const fr = new THREE.BoxGeometry(sz.x * 0.92, Math.max(0.2, box3.max.y - fy0), Math.min(sz.z, 2.3)); fr.translate(c.x, (fy0 + box3.max.y) / 2, c.z); parts.push(fr);
    for (const [x, R, y] of ws) for (const z of [-0.8, 0.8]) { const w = new THREE.CylinderGeometry(R, R, 0.14, 14, 1); w.rotateX(PI / 2); w.translate(x, y, z); parts.push(w); }
    geo = mergeGeometries(parts.map((g) => g.toNonIndexed()), false); parts.forEach((g) => g.dispose()); geo.userData.shared = true; LO_GEO.set(key, geo);
  }
  const lo = new THREE.Mesh(geo, M.dark); lo.visible = false; lo.userData.bogieLo = true; lo.userData.keep = true; bg.group.add(lo); bg.lo = lo;
  return lo;
}
// A car far off: every plain painted part, the stand-ins of the bogies too, in one mesh with its colours in the points. Points less than
// a finger's length apart are drawn as one and what vanishes with them is left out. Parts with a picture, glass that lets light
// through and lamps stay as they are. A coach goes from 23 draw calls to 7, and from 16,000 triangles to a quarter.
const FAR = new Map(); let FAR_MAT = null;
function farForm(veh) {
  veh.group.updateMatrixWorld(true); const inv = veh.body.matrixWorld.clone().invert(), m4 = new THREE.Matrix4(), parts = [], own = new Set([...veh.decals, ...veh.pantos.map((p) => p.group), ...veh.bogies.map((b) => b.group), veh.beam]);
  const plain = (m) => m && !Array.isArray(m) && m.isMeshStandardMaterial && !m.map && !m.transparent && !m.vertexColors && !m.alphaTest && m.emissive.getHex() === 0 && !m.emissiveMap;
  const visit = (o) => { if (own.has(o) || o.isLight || o.userData.keep || o.userData.shadowProxy) return; if (o.isMesh && !o.isInstancedMesh && o.visible && plain(o.material)) parts.push(o); for (const c of o.children) visit(c); }; for (const c of veh.body.children) visit(c);
  const near = parts.slice(); if (near.length < 4) return; for (const b of veh.bogies) if (b.lo) parts.push(b.lo);
  const key = parts.map((o) => o.geometry.id + ':' + o.material.id + ':' + m4.multiplyMatrices(inv, o.matrixWorld).elements.map((v) => Math.round(v * 200)).join()).join('|'); let geo = FAR.get(key);
  if (!geo) {
    const cell = 0.07, at = new Map(), pos = [], nor = [], col = [], num = [], idx = [], v = new V3(), n = new V3(), n3 = new THREE.Matrix3(), hue = new Map();
    for (const o of parts) {
      const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.index, c = o.material.color, h = c.getHex(); if (!hue.has(h)) hue.set(h, hue.size); const H = hue.get(h) % 64; m4.multiplyMatrices(inv, o.matrixWorld); n3.getNormalMatrix(m4); const of = new Int32Array(P.count);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m4); if (N) n.fromBufferAttribute(N, i).applyMatrix3(n3).normalize(); else n.set(0, 1, 0); const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z), s = ay > ax && ay > az ? (n.y > 0 ? 0 : 1) : az > ax ? (n.z > 0 ? 2 : 3) : n.x > 0 ? 4 : 5;
        const k = ((((Math.round(v.x / cell) + 1024) * 128 + Math.round(v.y / cell) + 16) * 128 + Math.round(v.z / cell) + 64) * 6 + s) * 64 + H; let j = at.get(k); if (j === undefined) { at.set(k, j = num.length); num.push(0); pos.push(0, 0, 0); nor.push(0, 0, 0); col.push(c.r, c.g, c.b); } num[j]++; pos[j * 3] += v.x; pos[j * 3 + 1] += v.y; pos[j * 3 + 2] += v.z; nor[j * 3] += n.x; nor[j * 3 + 1] += n.y; nor[j * 3 + 2] += n.z; of[i] = j; }
      for (let t = 0, m = I ? I.count : P.count; t < m; t += 3) { const a = of[I ? I.getX(t) : t], b = of[I ? I.getX(t + 1) : t + 1], d = of[I ? I.getX(t + 2) : t + 2]; if (a !== b && b !== d && a !== d) idx.push(a, b, d); }
    }
    num.forEach((k, j) => { const l = Math.hypot(nor[j * 3], nor[j * 3 + 1], nor[j * 3 + 2]) || 1; for (let e = 0; e < 3; e++) { pos[j * 3 + e] /= k; nor[j * 3 + e] /= l; } });
    geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor, (x) => Math.round(x * 127)), 3, true)); geo.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(col, (x) => Math.round(Math.min(1, x) * 65535)), 3, true)); geo.setIndex(idx); geo.computeBoundingSphere(); FAR.set(key, geo);
  }
  FAR_MAT ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15, side: THREE.DoubleSide });
  const f = new THREE.Mesh(geo, FAR_MAT); f.name = 'far form'; f.visible = false; f.receiveShadow = f.castShadow = true; f.userData.keep = true; veh.body.add(f); veh.farBody = f; veh.nearParts = near;
}
export const bogieLOD = { near: 90 };
// Copy a built consist for another train: objects are cloned, geometry, materials and textures are shared, and the
// vehicle's references (body, bogies, wheelsets, pantographs, decals, doors, shadow proxy) point at the copies.
export function cloneConsist(c) {
  const vehicles = c.vehicles.map((v) => {
    const a = []; v.group.traverse((o) => a.push(o));
    const ud = a.map((o) => o.userData); a.forEach((o) => { o.userData = {}; });     // userData may hold the vehicle itself (not clonable as JSON)
    const g2 = v.group.clone(true); a.forEach((o, i) => { o.userData = ud[i]; });
    const b = []; g2.traverse((o) => b.push(o)); const map = new Map(); a.forEach((o, i) => { map.set(o, b[i]); b[i].userData = { ...ud[i] }; });
    const remap = (x, d = 0) => { if (x && x.isObject3D) return map.get(x) || x; if (d > 4 || x === null || typeof x !== 'object') return x; if (Array.isArray(x)) return x.map((y) => remap(y, d + 1)); if (Object.getPrototypeOf(x) !== Object.prototype) return x; const o = {}; for (const k in x) o[k] = remap(x[k], d + 1); return o; };
    const nv = remap(v); nv.group = g2; g2.userData.vehicle = nv; return nv;
  });
  return { ...c, vehicles };
}
// Cars of one train are alike: a finished piece that is the same, point for point, as one made for an earlier car is thrown away and the
// earlier one used again (a coal train of 60 wagons kept 190 MB of shapes before). Call shareStart() at the head of every train.
let SAME = new Map();
export function shareStart() { SAME = new Map(); }
function same(geo) {
  if (SAME.has(geo)) return geo;
  let h = 2166136261; for (const k of Object.keys(geo.attributes).sort()) { const a = geo.attributes[k].array; if (!(a instanceof Float32Array)) continue; const u = new Uint32Array(a.buffer, a.byteOffset, a.length); h = Math.imul(h ^ u.length, 16777619); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619); }
  const key = (h >>> 0) + ':' + geo.attributes.position.count + ':' + (geo.index ? geo.index.count : 0) + ':' + Object.keys(geo.attributes).sort().join(), old = SAME.get(key);
  if (old) { geo.dispose(); return old; } SAME.set(key, geo); SAME.set(geo, key); return geo;
}
export function shadowProxy(veh) {
  veh.group.updateMatrixWorld(true);
  // bogies sit in the body's own shadow; they would add ~45k triangles per coach to the shadow pass, so they don't cast at all
  for (const bg of veh.bogies) bg.group.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.userData.noProxy = true; } });
  const inv = new THREE.Matrix4().copy(veh.group.matrixWorld).invert(), m4 = new THREE.Matrix4(), geos = [], casters = [];
  veh.group.traverse((m) => {
    if (!m.isMesh || !m.castShadow || m.isInstancedMesh || m.userData.noProxy) return;
    const src = m.geometry; if (!src.attributes.position) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', src.attributes.position.clone()); if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld)); geos.push(g.index ? g : g); casters.push(m);
  });
  if (casters.length < 3) { geos.forEach((g) => g.dispose()); return; }
  const allIdx = geos.every((g) => g.index), joined = mergeGeometries(allIdx ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)), false); let merged = joined;
  geos.forEach((g) => g.dispose()); if (!merged) return; merged = same(merged);
  PROXY_MAT ||= Object.assign(new THREE.MeshBasicMaterial(), { colorWrite: false, depthWrite: false });
  const px = new THREE.Mesh(merged, PROXY_MAT); px.castShadow = true; px.receiveShadow = false; px.userData.shadowProxy = true;
  px.layers.mask = HIDDEN; px.userData.shadeTo = 0; // drawn into the shadow maps alone (shadows.js): the car itself into the finest one, a plain copy of a tenth of the triangles into the wide ones
  const rough = new THREE.Mesh(coarse(merged), PROXY_MAT); rough.castShadow = true; rough.receiveShadow = false; rough.userData.shadowProxy = true; rough.userData.shadeFrom = 1; rough.layers.mask = HIDDEN; px.add(rough);
  veh.group.add(px); for (const m of casters) m.castShadow = false; veh.shadowProxy = px;
}
// the same shape from points a hand's breadth and more apart: whatever is smaller vanishes
const COARSE = new WeakMap();
function coarse(g, cell = 0.16) {
  let q = COARSE.get(g); if (q) return q; const P = g.attributes.position, I = g.index, of = new Int32Array(P.count), at = new Map(), pos = [], num = [], idx = [], seen = new Set();
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = ((Math.round(x / cell) + 2048) * 256 + Math.round(y / cell) + 64) * 256 + Math.round(z / cell) + 128; let j = at.get(k); if (j === undefined) { at.set(k, j = num.length); num.push(0); pos.push(0, 0, 0); } num[j]++; pos[j * 3] += x; pos[j * 3 + 1] += y; pos[j * 3 + 2] += z; of[i] = j; }
  for (let t = 0, m = I ? I.count : P.count; t < m; t += 3) { const a = of[I ? I.getX(t) : t], b = of[I ? I.getX(t + 1) : t + 1], c = of[I ? I.getX(t + 2) : t + 2]; if (a === b || b === c || a === c) continue; const lo = Math.min(a, b, c), hi = Math.max(a, b, c), k = (lo * 65536 + a + b + c - lo - hi) * 65536 + hi; if (seen.has(k)) continue; seen.add(k); idx.push(a, b, c); }
  num.forEach((n, j) => { pos[j * 3] /= n; pos[j * 3 + 1] /= n; pos[j * 3 + 2] /= n; });
  q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); q.computeBoundingSphere(); q.userData.shared = g.userData.shared; COARSE.set(g, q); return q;
}

export function mergeStatic(veh) {
  const skip = new Set();
  for (const b of veh.bogies) skip.add(b.group); for (const p of veh.pantos) skip.add(p.group); for (const d of veh.decals) skip.add(d); if (veh.beam) skip.add(veh.beam);
  mergeIn(veh.body, skip);
  // bogie frames, springs and brake gear merge too; only the wheelsets keep spinning on their own
  for (const b of veh.bogies) { const ks = new Set(); for (const w of b.wheelsets || []) { ks.add(w.obj); mergeIn(w.obj, new Set()); } mergeIn(b.group, ks); }
  veh.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.geometry.userData.shared) o.geometry = same(o.geometry); });
}
function mergeIn(body, skip) {
  body.updateMatrixWorld(true); const inv = body.matrixWorld.clone().invert(), buckets = new Map(), victims = [];
  const visit = (o) => {
    if (skip.has(o) || o.userData.keep || o.isLight) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.visible && !Array.isArray(o.material) && o.geometry && !o.morphTargetInfluences) {
      const g = o.geometry, sig = Object.keys(g.attributes).sort().join(',') + (g.index ? ':i' : ':n') + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '') + o.renderOrder;
      const key = o.material.uuid + '|' + sig; let b = buckets.get(key); if (!b) buckets.set(key, (b = { mat: o.material, list: [], cast: o.castShadow, recv: o.receiveShadow, order: o.renderOrder }));
      b.list.push(o);
    }
    for (const c of o.children) visit(c);
  };
  for (const c of body.children) visit(c);
  const m4 = new THREE.Matrix4();
  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    const geos = b.list.map((o) => { const g = o.geometry.clone(); g.morphAttributes = {}; for (const k of Object.keys(g.attributes)) if (g.attributes[k].isInterleavedBufferAttribute) return null; m4.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(m4); return g; });
    if (geos.some((g) => !g)) continue;
    let merged = null; try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
    if (!merged) continue;
    const m = new THREE.Mesh(merged, b.mat); m.castShadow = b.cast; m.receiveShadow = b.recv; m.renderOrder = b.order; m.name = 'merged'; body.add(m);
    victims.push(...b.list);
  }
  for (const o of victims) { o.parent && o.parent.remove(o); if (!o.geometry.userData.shared) o.geometry.dispose(); }
}

export class TrainPhysics {
  constructor(tr, massT) {
    this.tr = tr; this.massT = massT; this.v = 0; this.throttle = 0; this.brake = 0; this.brakeApplied = 0; this.eb = false; this.handbrake = false; this.reverser = 1; this.te = 0; this.slip = false;
    this.notched = tr.sound === 'diesel';
  }
  get notch() { return Math.round(this.throttle * 8); }
  // The test train (phys.test): the power lever says how fast to go (all the way = top speed), a full brake or the emergency brake
  // stops it on the spot, and it neither rolls away on a slope nor loses speed on one
  quick(dt) {
    const top = this.tr.vmax / 3.6, want = this.reverser * this.throttle * top, b = this.brake; this.slip = false; this.brakeApplied = this.eb ? 1 : b;
    if (this.eb || b >= 0.92 || this.handbrake) { this.v = 0; this.te = 0; return; }
    const v0 = this.v, to = (goal, a) => { this.v += clamp(goal - this.v, -a * dt, a * dt); };
    if (b > 0.02) to(0, 3 + 120 * b * b); else if (want) to(want, Math.abs(want) > Math.abs(this.v) ? 16 : 30); else to(0, 0.6);
    this.te += (this.tr.teKN * 1000 * (want && !(b > 0.02) ? clamp(Math.abs(this.v - v0) / Math.max(dt, 1e-3) / 16, 0.25, 1) * this.throttle : 0) - this.te) * Math.min(1, dt * 4);
  }
  step(dt, grade, adhesion) {
    if (this.tr.test) return this.quick(dt);
    const m = this.massT * 1000 * 1.06, tr = this.tr, va = Math.abs(this.v);
    const thr = this.notched ? this.notch / 8 : this.throttle;
    let f = 0;
    if (this.reverser !== 0 && !this.eb && thr > 0 && this.brakeApplied < 0.15) {
      const help = this.help || 1, teMax = tr.teKN * 1000 * help, adh = teMax * adhesion;
      f = Math.min(teMax, tr.powerKW * 1000 * help / Math.max(va, 1.2)) * thr;
      this.slip = f > adh * 0.98 && adhesion < 0.95; f = Math.min(f, adh);
      const vcap = tr.vmax / 3.6; if (va > vcap) f *= clamp(1 - (va - vcap) / 1.5, 0, 1);
    }
    const ramp = this.notched ? 0.6 : 1.4;
    this.te += (f - this.te) * Math.min(1, dt * ramp);
    const target = this.eb ? 1 : this.brake;
    const rate = this.eb ? 1.6 : target > this.brakeApplied ? 0.45 : 0.35;
    this.brakeApplied += clamp(target - this.brakeApplied, -rate * dt, rate * dt);
    const decel = (this.eb ? tr.emergency : tr.service) * Math.min(1, this.brakeApplied / Math.max(0.01, this.eb ? 1 : 1)) * Math.min(1, adhesion + 0.18);
    let fb = decel * m + (this.handbrake && va < 2 ? 0.8 * m : 0);
    const vk = va * 3.6;
    const res = this.massT * (11 + 0.06 * vk + 0.0007 * vk * vk);
    const fg = m / 1.06 * 9.81 * grade;
    const drive = this.te * Math.sign(this.reverser || 1) - fg;
    if (va < 0.05) {
      if (Math.abs(drive) <= fb + res) { this.v = 0; return; }
      this.v += (drive - Math.sign(drive) * (fb + res)) / m * dt; return;
    }
    const dir = Math.sign(this.v);
    let a = (drive - dir * (fb + res)) / m;
    const nv = this.v + a * dt;
    if (Math.sign(nv) !== dir && Math.abs(drive) < fb + res) this.v = 0; else this.v = nv;
  }
}

export class TrainOnTrack {
  constructor(consist, path, scene, opts = {}) {
    this.ai = !!opts.ai; this.dir = 1; this.lat = null; // lat(s): lateral offset of the track under the train (loops, turnouts); dir: -1 runs towards falling chainage
    this.c = consist; this.path = path; this.vehicles = consist.vehicles; this.root = new THREE.Group(); scene.add(this.root);
    if (!opts.merged) shareStart(); if (!opts.merged) for (const v of this.vehicles) mergeStatic(v); // fewer draw calls: static body parts merged per material
    if (!opts.noProxy) { for (const v of this.vehicles) shadowProxy(v); shareStart(); }
    bogieLOD.near = ['mobile', 'low'].includes((window.__gfx || {}).preset) ? 45 : 90;
    if (!opts.noProxy) for (const v of this.vehicles) { for (const bg of v.bogies) bogieStandIn(bg); if (this.ai || v !== this.vehicles[0]) farForm(v); /* the engine one drives stays as it is: its cab opens and shuts */ } FAR.clear(); // clones copy the stand-in with the bogie // one shadow-casting proxy per vehicle instead of ~40 shadow draw calls
    if (!['mobile', 'low'].includes((window.__gfx || {}).preset)) for (const v of this.vehicles) v.group.traverse((o) => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) rimLight(m); });
    let off = 0; this.offsets = [];
    for (const v of this.vehicles) { this.offsets.push(off + v.length / 2); off += v.length; this.root.add(v.group); }
    this.length = off; this.dist = 0; this.sHead = 0; this.t = 0;
    const lead = this.vehicles[0];
    if (this.ai) { this.lights = true; return; } // AI trains: lit lenses only, no per-train spotlight (it would add a light to every shader)
    // phones / Low: no headlight spotlight (a spot light adds per-pixel lighting work to every surface); the lit lenses and beam cone stay
    if (!['mobile', 'low'].includes((window.__gfx || {}).preset)) {
      this.beam = new THREE.SpotLight(0xfff2d6, 0, 260, 0.46, 1, 0.8);
      this.beam.position.set(lead.headlight?.x ?? lead.length / 2, lead.headlight?.y ?? 2.6, 0); this.beam.target.position.set(lead.length / 2 + 60, 0.3, 0);
      lead.body.add(this.beam, this.beam.target);
    }
    // visible beam: an additive cone that shows in darkness, fog and rain
    const cg = new THREE.ConeGeometry(6.5, 70, 32, 1, true); cg.translate(0, -35, 0); cg.rotateZ(PI / 2);
    this.coneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uI: { value: 0 } },
      vertexShader: 'varying float vL; varying vec3 vN, vV; void main(){ vL = clamp(position.x / 70.0, 0.0, 1.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float uI; varying float vL; varying vec3 vN, vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.6); float a = uI * edge * (1.0 - vL) * (1.0 - vL) * smoothstep(0.0, 0.04, vL); gl_FragColor = vec4(vec3(1.0, 0.95, 0.82) * a, a); }' });
    this.cone = new THREE.Mesh(cg, this.coneMat); this.cone.position.set(lead.headlight?.x ?? lead.length / 2 + 0.3, lead.headlight?.y ?? 2.6, 0); this.cone.rotation.z = -0.025; this.cone.frustumCulled = false; this.cone.renderOrder = 3; lead.body.add(this.cone);
    this.lights = true; this.setLights(true, false);
    if (lead.cabKit && !opts.noCab) { this.cabin = lead.cabKit(); this.cabin.root.visible = false; lead.body.add(this.cabin.root); }
  }
  // inside view of the leading cab: the furnished interior replaces the outer skin, which would block the windows
  showCab(on) {
    if (this.cone) this.cone.visible = !on; if (!this.cabin || this.cabOn === on) return; this.cabOn = on; const body = this.vehicles[0].body; this.cabin.root.visible = on;
    if (on) { this.cabHid = body.children.filter((o) => o !== this.cabin.root && o !== this.beam && o !== this.cone && !(this.beam && o === this.beam.target) && o.visible); for (const o of this.cabHid) o.visible = false; } else { for (const o of this.cabHid || []) o.visible = true; this.cabHid = null; }
  }
  setLights(on, night) { this.lights = on; setHeadlights(M.lens, on); this.night = night; this.updateBeam(this.haze || 0); }
  // haze: 0 clear daylight .. 1 dense fog / heavy rain / night
  updateBeam(haze) { if (!this.beam && !this.coneMat) return; this.haze = haze; const on = this.lights, k = on ? Math.max(this.night ? 1 : 0, haze) : 0; if (this.beam) this.beam.intensity = k * 62; if (this.coneMat) this.coneMat.uniforms.uI.value = on ? (this.night ? 0.05 : 0) + haze * 0.07 : 0; }
  place(sHead, v) {
    const P = this.path, a = {}, b = {}, c = {}, e = {}, dir = this.dir || 1, lat = this.lat, L = P.length;
    const W = (s, o) => { P.at(s, o); if (lat) { const d = lat(s); o.x -= Math.sin(o.h) * d; o.z += Math.cos(o.h) * d; } return o; };
    this.dist += (sHead - this.sHead) * dir; this.sHead = sHead; this.t += 0.016;
    const speed = Math.abs(v);
    this.vehicles.forEach((veh, i) => {
      const sc = sHead - dir * this.offsets[i];
      const hide = sc < 4 || sc > L - 4 || !!veh.occ; /* occ: behind houses or a hill (cull.js) */ if (veh.group.visible === hide) veh.group.visible = !hide; if (hide) return;
      const bx = veh.bogies.length ? Math.abs(veh.bogies[0].x) : veh.length * 0.35;
      W(sc + dir * bx, a); W(sc - dir * bx, b);
      const dx = a.x - b.x, dz = a.z - b.z, dy = a.y - b.y, Lh = Math.hypot(dx, dz);
      const yaw = Math.atan2(dz, dx);
      veh.group.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      veh.group.rotation.set(0, -yaw, Math.atan2(dy, Lh), 'YZX');
      for (const bg of veh.bogies) { W(sc + dir * (bg.x + 1), c); W(sc + dir * (bg.x - 1), e); bg.group.rotation.y = -(Math.atan2(c.z - e.z, c.x - e.x) - yaw); }
      const k = P.at(sc, {}).k * dir, roll = clamp(-v * v * k * 0.012, -0.03, 0.03);
      veh.body.rotation.x = roll + Math.sin(this.t * 5.3 + i * 1.7) * 0.0025 * Math.min(1, speed / 25);
      veh.body.position.y = Math.sin(this.t * 7.1 + i) * 0.006 * Math.min(1, speed / 25);
      spinWheels(veh, this.dist);
    });
  }
  get tailS() { return this.sHead - this.dir*this.length; }
  headWorld(out = new V3()) { const v = this.vehicles[0]; return out.setFromMatrixPosition(v.group.matrixWorld); }
  cabWorld(out = new V3()) { const v = this.vehicles[0]; const c = v.cab || { x: v.length / 2 - 2, y: 3.2 }; return v.body.localToWorld(out.set(c.x, c.y, c.z ?? -0.55)); }
  doorNear(s) {
    let best = null, bd = 25;
    for (const car of this.formation?.cars || []) {
      const sc = this.sHead - this.dir * car.offset;
      for (const x of car.doors) {
        const door = sc + this.dir*x, d = Math.abs(door - s);
        if (d < bd) { bd = d; best = door; }
      }
    }
    return best;
  }
  lod(camPos) {
    const nb = bogieLOD.near, away = Math.max(170, 0.182 / (TRACK_MAT.wirePx?.value || 0.001));
    for (const v of this.vehicles) {
      const d2 = v.group.position.distanceToSquared(camPos), far = d2 > 170 * 170;
      if (v._far !== far && !(this.cabOn && v === this.vehicles[0])) { v._far = far; // from inside, the outer lettering stays hidden
        for (const d of v.decals) d.visible = !far; }
      const ff = v.farBody && (v._ff ? d2 > (away - 8) ** 2 : d2 > away * away); if (v.farBody && v._ff !== ff) { v._ff = ff; v.farBody.visible = ff; for (const o of v.nearParts) o.visible = !ff; for (const b of v.bogies) if (b.lo) b.group.visible = !ff; if (v.shadowProxy) v.shadowProxy.visible = !ff; }
      // detailed bogies near the camera, stand-ins beyond (10 m of hysteresis so they don't flicker at the edge)
      const bf = v._bFar ? d2 > (nb - 10) * (nb - 10) : d2 > nb * nb;
      if (v._bFar !== bf) { v._bFar = bf; for (const bg of v.bogies) { const lo = bg.lo || bg.group.children.find((o) => o.userData.bogieLo); if (!lo) continue; bg.lo = lo; for (const o of bg.group.children) o.visible = o === lo ? bf : !bf; } }
    }
  }
  pantos(dt) { for (const v of this.vehicles) for (const p of v.pantos) p.update(dt); }
  dispose(scene) { scene.remove(this.root); }
}
