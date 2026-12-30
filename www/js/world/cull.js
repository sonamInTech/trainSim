// What the camera can really see. Things made of many copies (people, sleepers) are chosen one by one here: only those inside
// the picture are handed to the graphics chip, close ones in full form and far ones in a light one.
import { HIDDEN } from './shadows.js';
import { THREE } from '../lib/util.js';

export class View {
  constructor() { this.f = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.dir = new THREE.Vector3(); this.was = new THREE.Vector3(); this.x = this.z = 1e9; this.y = 0; this.fov = 0; this.n = 0; }
  // n counts up whenever the camera has moved 3 m or turned 4 degrees: what is chosen with `near` slack holds until then
  update(camera) {
    camera.updateMatrixWorld(); this.f.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const p = camera.position; this.px = 2 / (camera.projectionMatrix.elements[5] * 1080); this.cam = p; camera.getWorldDirection(this.dir);
    if ((p.x - this.x) ** 2 + (p.y - this.y) ** 2 + (p.z - this.z) ** 2 > 9 || this.dir.dot(this.was) < 0.9976 || Math.abs(camera.projectionMatrix.elements[5] - this.fov) > 0.03) { this.x = p.x; this.y = p.y; this.z = p.z; this.was.copy(this.dir); this.fov = camera.projectionMatrix.elements[5]; this.n++; }
  }
  // is a ball at least partly inside the picture? (the four sides and the plane behind the camera; how far it reaches is not asked)
  sees(x, y, z, r) { const P = this.f.planes; for (let i = 0; i < 6; i++) { if (i === 4) continue; const q = P[i], n = q.normal; if (n.x * x + n.y * y + n.z * z + q.constant < -r) return false; } return true; }
}

/* ---------------- sleepers: full form round the camera, light form further off ---------------- */
// Each stretch of track draws all its sleepers in one go in a light form. Those within `r` metres of the eye are taken out by the
// shader (tieEye) and drawn here instead in full form, copied from the stretches into one mesh per material.
export class NearTies {
  constructor(root, M) { this.root = root; this.M = M; this.pools = new Map(); this.key = ''; }
  update(V, list, px) {
    const M = this.M, r = Math.min(75, Math.max(40, 0.045 / px)); let sum = 0; for (const o of list) sum += o.id; const key = V.n + ' ' + sum + ' ' + Math.round(r); if (key === this.key) return; this.key = key;
    const ex = Math.fround(V.x), ez = Math.fround(V.z), R2 = (r + 0.02) ** 2; M.tieEye.value.set(ex, ez, r * r); for (const p of this.pools.values()) p.k = 0;
    for (const o of list) {
      const b = o.boundingSphere || (o.computeBoundingSphere(), o.boundingSphere), d = Math.hypot(b.center.x - ex, b.center.z - ez) - b.radius;
      o.geometry = d > 110 ? M.sleepers[3] : M.sleepers[2]; if (d > r) continue;
      let p = this.pools.get(o.material); if (!p) this.pools.set(o.material, p = { im: null, k: 0, cap: 0, sel: [] });
      const A = o.instanceMatrix.array, C = o.instanceColor.array, n = o.count; if (p.cap < p.k + n) this.grow(p, o.material, p.k + n);
      const B = p.im.instanceMatrix.array, D = p.im.instanceColor.array;
      for (let i = 0; i < n; i++) { const a = i * 16, x = A[a + 12] - ex, z = A[a + 14] - ez, q = x * x + z * z; if (q > R2 || !V.sees(A[a + 12], A[a + 13], A[a + 14], 4 + Math.sqrt(q) * 0.12)) continue;
        const k = p.k++; for (let j = 0; j < 16; j++) B[k * 16 + j] = A[a + j]; D[k * 3] = C[i * 3]; D[k * 3 + 1] = C[i * 3 + 1]; D[k * 3 + 2] = C[i * 3 + 2]; }
    }
    for (const p of this.pools.values()) { const im = p.im; if (!im) continue; im.count = p.k; im.visible = p.k > 0; if (p.k) for (const [a, w] of [[im.instanceMatrix, 16], [im.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, p.k * w); a.needsUpdate = true; } }
  }
  dispose() { for (const p of this.pools.values()) p.im?.dispose(); this.pools.clear(); this.M.tieEye.value.set(1e9, 1e9, 1); }
  grow(p, mat, need) {
    const cap = Math.ceil(need / 512) * 512, im = new THREE.InstancedMesh(this.M.sleepers[0], mat, cap), old = p.im; im.setColorAt(0, new THREE.Color()); im.name = 'near sleepers'; im.receiveShadow = true; im.frustumCulled = false; im.matrixAutoUpdate = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage); if (old) { im.instanceMatrix.array.set(old.instanceMatrix.array); im.instanceColor.array.set(old.instanceColor.array); this.root.remove(old); old.dispose(); } this.root.add(im); p.im = im; p.cap = cap;
  }
}

/* ---------------- what stands behind houses and hills ---------------- */
// Houses and ridges are entered as upright walls into a panorama round the eye: for every direction, how high the solid world stands
// up to a given distance (RINGS). A thing whose top stays below that line in every direction it fills cannot be seen and is not drawn.
// The panorama is worked out a little at a time for the place where the camera is about to be; walls are taken narrower by `slack`,
// the distance the camera may be off that place, and as soon as it is off further everything is shown again.
const RINGS = [34, 42, 52, 65, 80, 100, 125, 155, 195, 245, 310, 390, 490, 620, 780, 980, 1250, 1600, 2000, 2600, 3400], RAYS = 1400, TAU = Math.PI * 2;
const turn = (a) => (a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a);
// walls along the lines of a grid of ground points (rows x cols), each as high as the lowest point on it: [x0, z0, x1, z1, top] ...
export function groundWalls(pos, rows, cols, dr, dc, use = null) {
  const out = [], add = (a, b, step) => { let y = 1e9; for (let i = a; i <= b; i += step) y = Math.min(y, pos[i * 3 + 1]); out.push(pos[a * 3], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 2], y); };
  for (let r = 0; r < rows; r += dr) for (let c = 0; c + dc < cols; c += dc) if (!use || use(c, c + dc)) add(r * cols + c, r * cols + c + dc, 1);
  for (let c = 0; c < cols; c += dc) for (let r = 0; r < rows - 1; r += dr) if (!use || use(c, c)) add(r * cols + c, Math.min(rows - 1, r + dr) * cols + c, cols);
  return Float32Array.from(out);
}
const M4 = new THREE.Matrix4(), V = new THREE.Vector3();
// the smallest upright box round a mesh on the map: middle, direction, half length, half width, bottom and top
function boxOf(o) {
  const g = o.geometry, P = g.attributes.position; if (!P || !P.count) return null; o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, inst = o.isInstancedMesh; let X, Z, Y, n, pad = 0, up = 0, down = 0;
  if (inst) { const A = o.instanceMatrix.array; n = Math.min(o.instanceMatrix.count, A.length / 16); if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; let k = 0; for (let i = 0; i < n; i++) k = Math.max(k, Math.hypot(A[i * 16], A[i * 16 + 1], A[i * 16 + 2]), Math.hypot(A[i * 16 + 4], A[i * 16 + 5], A[i * 16 + 6]), Math.hypot(A[i * 16 + 8], A[i * 16 + 9], A[i * 16 + 10])); pad = Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.z, b.max.z)) * k; up = Math.max(0, b.max.y) * k; down = Math.min(0, b.min.y) * k; X = (i) => A[i * 16 + 12]; Y = (i) => A[i * 16 + 13]; Z = (i) => A[i * 16 + 14]; } else {
    n = P.count; if (P.isInterleavedBufferAttribute || P.itemSize < 3) { X = (i) => P.getX(i); Y = (i) => P.getY(i); Z = (i) => P.getZ(i); } else { const A = P.array, w = P.itemSize, k = !P.normalized ? 1 : A instanceof Int16Array ? 1 / 32767 : A instanceof Uint16Array ? 1 / 65535 : A instanceof Int8Array ? 1 / 127 : 1 / 255; X = (i) => A[i * w] * k; Y = (i) => A[i * w + 1] * k; Z = (i) => A[i * w + 2] * k; } }
  const N = Math.min(n, 1e7); if (!N) return null; let sx = 0, sz = 0, xx = 0, zz = 0, xz = 0, y0 = 1e9, y1 = -1e9; const q = new Float32Array(N * 2), x0 = X(0), z0 = Z(0);
  for (let i = 0; i < N; i++) { const x = X(i), y = Y(i), z = Z(i), a = e[0] * x + e[4] * y + e[8] * z + e[12], b = e[1] * x + e[5] * y + e[9] * z + e[13], c = e[2] * x + e[6] * y + e[10] * z + e[14]; q[i * 2] = a - e[12] - x0; q[i * 2 + 1] = c - e[14] - z0; if (b < y0) y0 = b; if (b > y1) y1 = b; const u = q[i * 2], v = q[i * 2 + 1]; sx += u; sz += v; xx += u * u; zz += v * v; xz += u * v; }
  if (!(y1 > -900) || !Number.isFinite(sx + sz)) return null; sx /= N; sz /= N; const a = 0.5 * Math.atan2(2 * (xz / N - sx * sz), xx / N - sx * sx - zz / N + sz * sz), c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let i = 0; i < N; i++) { const x = q[i * 2], z = q[i * 2 + 1], u = x * c + z * s, v = z * c - x * s; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2; return { x: um * c - vm * s + e[12] + x0, z: um * s + vm * c + e[14] + z0, c, s, l: (u1 - u0) / 2 + pad + 0.05, w: (v1 - v0) / 2 + pad + 0.05, y0: y0 + down, y1: y1 + up, n: N };
}
// One look round from one place
class Look {
  constructor() { this.bore = null; /* inside a tunnel: its two mouths, see through() */ this.H = RINGS.map(() => new Float32Array(RAYS)); this.ex = this.ey = this.ez = 0; this.slack = 1; this.mid = 0; this.half = 1; this.step = 1; }
  // may a round place be in the picture at all?
  toward(x, z, r) { x -= this.ex; z -= this.ez; const D = Math.hypot(x, z); return D < r * 1.05 || Math.abs(turn(Math.atan2(z, x) - this.mid)) < this.half + r / D * 1.6; }
  // a wall from ground to `top` between two points
  wall(ax, az, bx, bz, top) {
    ax -= this.ex; az -= this.ez; bx -= this.ex; bz -= this.ez; const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), k = this.slack; let far = la > lb ? la : lb; if (far > 3300) return; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / L2)), near = Math.hypot(ax + dx * t, az + dz * t); if (near < 9 + 2 * k) return;
    let a = turn(Math.atan2(az, ax) - this.mid), b = turn(Math.atan2(bz, bx) - this.mid), ka = k / la, kb = k / lb; if (Math.abs(a - b) > Math.PI) return; if (a > b) { const q = a; a = b; b = q; const w = ka; ka = kb; kb = w; } this.fill(a + ka, b - kb, far, near, top);
  }
  // a house: middle, half sides, direction, top
  house(x, z, l, w, a, top) {
    x -= this.ex; z -= this.ez; const D = Math.hypot(x, z), R = Math.hypot(l, w), k = this.slack; if (D > 1500 || D - R < 9 + 2 * k) return; const m = Math.atan2(z, x), t = turn(m - this.mid); if (Math.abs(t) > this.half + R / D * 1.6) return; const c = Math.cos(a), s = Math.sin(a); let lo = 9, hi = -9, far = 0;
    for (let i = 0; i < 4; i++) { const u = i & 1 ? l : -l, v = i & 2 ? w : -w, X = x + u * c - v * s, Z = z + u * s + v * c, q = turn(Math.atan2(Z, X) - m), d = Math.hypot(X, Z); if (q < lo) lo = q; if (q > hi) hi = q; if (d > far) far = d; } const j = k / (D - R); this.fill(t + lo + j, t + hi - j, far, D - R, top);
  }
  fill(a, b, far, near, top) {
    let i = Math.ceil((a + this.half) / this.step), j = Math.floor((b + this.half) / this.step); if (i < 0) i = 0; if (j >= RAYS) j = RAYS - 1; if (i > j) return; let r = 0; while (r < RINGS.length && RINGS[r] < far) r++; if (r === RINGS.length) return; const h = top - 0.3 - this.ey, q = h > 0 ? h / (far + this.slack) : h / (near - this.slack), A = this.H[r]; for (; i <= j; i++) if (A[i] < q) A[i] = q;
  }
  // From inside a tunnel the world outside is seen only through a mouth. mouths: [x, z, half its width]; the thing: its corners seen from the eye
  through(P) {
    const k = this.slack; for (const [mx, mz, w] of this.bore) { const x = mx - this.ex, z = mz - this.ez, D = Math.hypot(x, z) - k; if (D < 14) return true; const m = Math.atan2(z, x), h = Math.atan((w + k) / D); let lo = 9, hi = -9, far = 0; for (let i = 0; i < P.length; i += 2) { const t = turn(Math.atan2(P[i + 1], P[i]) - m), d = Math.hypot(P[i], P[i + 1]); if (t < lo) lo = t; if (t > hi) hi = t; if (d > far) far = d; } if (far > D - 8 && (hi - lo > Math.PI || lo < h && hi > -h)) return true; } return false;
  }
  // is a box (see boxOf) out of sight? more: how much larger it may be than given
  hides(b, more = 0) {
    if (this.bore) { const x = b.x - this.ex, z = b.z - this.ez, l = b.l, w = b.w; if (Math.abs(x * b.c + z * b.s) < l + 2 && Math.abs(z * b.c - x * b.s) < w + 2) return !this.through([1, 0, 0, 1, -1, 0, 0, -1].map((v) => v * (l + w))); const P = []; for (let i = 0; i < 4; i++) { const e = i & 1 ? l : -l, f = i & 2 ? w : -w; P.push(x + e * b.c - f * b.s, z + e * b.s + f * b.c); } return !this.through(P); }
    if (!this.toward(b.x, b.z, b.l + b.w + more)) return false; const x = b.x - this.ex, z = b.z - this.ez, l = b.l + more, w = b.w + more, u = x * b.c + z * b.s, v = z * b.c - x * b.s, du = Math.max(0, Math.abs(u) - l), dv = Math.max(0, Math.abs(v) - w), near = Math.hypot(du, dv) - this.slack; if (near < RINGS[0]) return false;
    const m = Math.atan2(z, x), t = turn(m - this.mid); let lo = 9, hi = -9, far = 0; for (let i = 0; i < 4; i++) { const e = i & 1 ? l : -l, f = i & 2 ? w : -w, X = x + e * b.c - f * b.s, Z = z + e * b.s + f * b.c, q = turn(Math.atan2(Z, X) - m), d = Math.hypot(X, Z); if (q < lo) lo = q; if (q > hi) hi = q; if (d > far) far = d; }
    return this.below(t + lo, t + hi, near, far, b.y1);
  }
  // the same for a round thing: a tree
  ball(x, z, r, top) { x -= this.ex; z -= this.ez; const D = Math.hypot(x, z), near = D - r - this.slack; if (this.bore) { const k = r / (D || 1), u = z * k, v = x * k; return !this.through([x - u, z + v, x + u, z - v, x + v, z + u]); } if (near < 90) return false; const t = turn(Math.atan2(z, x) - this.mid), h = r / D * 1.02; return this.below(t - h, t + h, near, D + r, top); }
  below(a, b, near, far, top) {
    let i = Math.floor((a + this.half) / this.step), j = Math.ceil((b + this.half) / this.step); if (j < 0 || i >= RAYS) return false; if (i < 0) i = 0; if (j >= RAYS) j = RAYS - 1; let r = 0; while (r + 1 < RINGS.length && RINGS[r + 1] <= near) r++; const h = top - this.ey, q = h > 0 ? h / near : h / (far + this.slack), A = this.H[r]; for (; i <= j; i++) if (A[i] <= q) return false; return true;
  }
  holds(p, d = 0) { return (p.x - this.ex) ** 2 + (p.z - this.ez) ** 2 <= (this.slack + d) ** 2 && Math.abs(p.y - this.ey) <= 0.6; }
}
export class Panorama {
  constructor() { this.now = new Look(); this.next = new Look(); this.on = false; this.done = 0; this.hid = new Set(); this.cars = []; this.job = null; this.wait = null; this.rest = 0; this.took = 0.1; this.vel = new THREE.Vector3(); this.last = null; this.stats = { missed: 0, used: 0 }; }
  ball(x, z, r, top) { return this.now.ball(x, z, r, top); }
  show() { for (const o of this.hid) o.layers.mask = 1; this.hid.clear(); /* hidden things keep a layer that only the shadow maps look at */ for (const v of this.cars) v.occ = false; this.cars = []; if (this.on) { this.on = false; this.done++; } }
  // once a picture. src: { bore(): the mouths of the tunnel the camera is in, or null, walls(look): what stands in the way (houses as six numbers, land as a list of walls), root: what to test, trains(): cars that move by themselves, shade: how far shadows are thrown }
  update(dt, view, camera, src, budget = 1.2) {
    const p = view.cam, L = this.last ||= p.clone(); if (dt > 0) { V.copy(p).sub(L).divideScalar(dt); if (V.length() > 90) this.vel.set(0, 0, 0); else this.vel.lerp(V, 0.35); } L.copy(p);
    if (this.on && !this.now.holds(p)) this.show();
    if (this.wait) { const N = this.next, [hide, cars] = this.wait; if (N.holds(p)) this.take(hide, cars); else if (!N.holds(p, 12) || (p.x - N.ex) * this.vel.x + (p.z - N.ez) * this.vel.z >= 0) { this.wait = null; this.stats.missed++; } else return; }
    if (!this.job) {
      if (this.on && view.n === this.n && Math.hypot(p.x - this.now.ex, p.z - this.now.ez) < 0.3 && this.idle < 0.7) { this.idle += dt; return; } if ((this.rest -= dt) > 0) return; // standing still, or on open ground where nothing hides anything
      this.idle = this.t0 = 0; this.n = view.n; this.job = this.pass(view, camera, src);
    }
    this.t0 += dt; const t = performance.now(); do { if (this.job.next().done) { this.job = null; this.took += (Math.min(0.4, this.t0) - this.took) * 0.3; break; } } while (performance.now() - t < budget);
  }
  take(hide, cars) {
    this.wait = null; const L = this.now; this.now = this.next; this.next = L; const old = this.hid, now = this.hid = new Set(hide); for (const o of old) if (!now.has(o)) o.layers.mask = 1; for (const o of now) o.layers.mask = HIDDEN;
    for (const c of this.cars) c.occ = false; for (const c of cars) c.occ = true; this.cars = cars; this.on = true; this.done++; this.stats.used++;
  }
  *pass(view, camera, src) {
    const N = this.next, v = this.vel, T = this.took, go = Math.hypot(v.x, v.z); N.slack = Math.min(5, 0.6 + go * T * 0.6); N.ex = view.cam.x + v.x * T * 1.45; N.ey = view.cam.y + v.y * T * 1.45; N.ez = view.cam.z + v.z * T * 1.45;
    const P = camera.projectionMatrix.elements, f = view.dir, tilt = Math.hypot(f.x, f.z); N.mid = Math.atan2(f.z, f.x); N.half = Math.min(3.1, Math.atan(1 / P[0]) / Math.max(0.35, tilt) + 0.3); N.step = 2 * N.half / (RAYS - 1); for (const A of N.H) A.fill(-1e9); yield; N.bore = src.bore(); if (tilt < 0.35 && !N.bore) { this.show(); this.rest = 0.3; return; }
    let n = 0, hills = !!N.bore; if (!N.bore) for (const q of src.walls(N)) { if (q.length === 6) N.house(...q); else for (let i = 0; i < q.length; i += 5) { N.wall(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4]); if (i % 500 === 495) yield; hills = true; } if (++n % 64 === 0) yield; } yield;
    for (let r = 1; r < RINGS.length; r++) { const A = N.H[r], B = N.H[r - 1]; for (let i = 0; i < RAYS; i++) if (A[i] < B[i]) A[i] = B[i]; if (r % 7 === 0) yield; } yield;
    const hide = [], cars = [], list = []; let k = 0; const walk = (o) => { if (!o.visible || o.isCrowd) return; if (o.isMesh && o.frustumCulled && !o.userData.lodSet) list.push(o); const C = o.children; for (let i = 0; i < C.length; i++) walk(C[i]); }; for (const c of src.root.children) { walk(c); if (list.length > k + 150) { k = list.length; yield; } } k = 0;
    for (const o of list) { const u = o.userData; if (u.bore) continue; /* lies inside a tunnel: the hill that holds it does not hide it */ if (u.obb === undefined) { u.obb = boxOf(o); if (u.obb && u.obb.n > 4000) yield; } if (u.obb && N.hides(u.obb) && (N.bore || !(u.castOrig ?? o.castShadow) || Math.hypot(u.obb.x - N.ex, u.obb.z - N.ez) - u.obb.l > src.shade)) hide.push(o); if (++k % 60 === 0) yield; }
    if (!N.bore) for (const [veh, b] of src.trains()) { if (Math.hypot(b.x - N.ex, b.z - N.ez) > src.shade + 15 && N.hides(b, 1)) cars.push(veh); if (++k % 40 === 0) yield; }
    Object.assign(this.stats, { walls: n, of: list.length, hid: hide.length, cars: cars.length, slack: N.slack, took: T }); if (hide.length + cars.length * 8 < 40 && !hills) { this.show(); this.rest = 1.5; return; } this.wait = [hide, cars];
  }
}
