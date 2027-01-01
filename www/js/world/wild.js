// Small wildlife and air: birds feeding beside the line that scatter as the train comes, butterflies over the grass by
// day, fireflies after dark, drifting leaves, and dust or spray torn up behind a moving train.
import { THREE, V3, PI, rng, lerp, clamp } from '../lib/util.js';
import { shared } from './props.js';
import { dominantRegionAt } from './route.js';
import { WAKE, WINDK } from './foliage.js';
import { trainSeg } from './creatures.js';

const WET_REG = ['ghats', 'konkan', 'kerala', 'assam', 'bengal', 'coastal_ap', 'foothill'], HIDE = new THREE.Matrix4().makeTranslation(0, -999, 0);
// a small bird facing +x; |z| beyond the body is wing, tagged by vertex colour alpha-free: wings carry aWing 0..1
function birdGeo() {
  const P = [], N = [], W = [], tri = (a, b, c, wa, wb, wc) => { const u = new V3().fromArray(b).sub(new V3().fromArray(a)), n = u.cross(new V3().fromArray(c).sub(new V3().fromArray(a))).normalize(); if (n.y < 0 && wa + wb + wc > 0) n.negate(); for (const [p, w] of [[a, wa], [b, wb], [c, wc]]) { P.push(...p); N.push(n.x, n.y, n.z); W.push(w); } };
  const nose = [0.2, 0.05, 0], tail = [-0.3, 0.02, 0], ring = [[0.06, 0.07, 0], [0.04, 0, 0.055], [0.02, -0.06, 0], [0.04, 0, -0.055]];
  for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; tri(nose, b, a, 0, 0, 0); tri(tail, a, b, 0, 0, 0); }
  tri([-0.2, 0.02, 0], [-0.4, 0.02, 0.05], [-0.4, 0.02, -0.05], 0, 0, 0);
  for (const s of [-1, 1]) { tri([0.1, 0.03, s * 0.04], [-0.1, 0.03, s * 0.04], [0.02, 0.03, s * 0.24], 0, 0, 0.5); tri([-0.1, 0.03, s * 0.04], [-0.12, 0.03, s * 0.26], [0.02, 0.03, s * 0.24], 0, 0.5, 0.5); tri([0.02, 0.03, s * 0.24], [-0.12, 0.03, s * 0.26], [-0.16, 0.03, s * 0.5], 0.5, 0.5, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1)); return g;
}
const KINDS = { egret: { c: '#f3f2ea', k: 1.7, y: 0.32 }, crow: { c: '#24252a', k: 1.15, y: 0.1 }, myna: { c: '#5b4030', k: 0.75, y: 0.06 }, pigeon: { c: '#8d95a2', k: 0.9, y: 0.07 } };

export class Wild {
  constructor(world) {
    this.w = world; this.group = new THREE.Group(); world.scene.add(this.group); this.r = rng(451); this.t = 0; this.speed = 0; this.last = null; this.leafT = 0;
    const lite = world.lite, r = this.r;
    // feeding flocks
    this.nB = lite ? 8 : 13; this.flocks = [];
    const bg = birdGeo();
    for (let f = 0; f < (lite ? 2 : 4); f++) {
      const geo = bg.clone(); const fly = new THREE.InstancedBufferAttribute(new Float32Array(this.nB), 1); geo.setAttribute('aFly', fly);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
      mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = shared.time; sh.vertexShader = 'uniform float uTime; attribute float aWing, aFly;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float fp = float(gl_InstanceID) * 1.7, fl = sin(uTime * (17.0 + mod(fp, 4.0)) + fp) * 0.9;
        transformed.y += aWing * abs(position.z) * 1.5 * mix(-0.35, fl, aFly); transformed.z *= mix(1.0, mix(0.34, 1.0, aFly), step(0.01, aWing)); transformed.x -= aWing * 0.12 * (1.0 - aFly);
        // pecking at the ground
        transformed.y -= (1.0 - aFly) * max(0.0, position.x) * 0.9 * step(0.35, sin(uTime * 0.9 + fp * 2.0)) * abs(sin(uTime * 6.0 + fp));`); };
      mat.customProgramCacheKey = () => 'wildbird'; mat.userData.own = true;
      const im = new THREE.InstancedMesh(geo, mat, this.nB); im.frustumCulled = false; im.visible = false; this.group.add(im);
      this.flocks.push({ im, fly, s: -1e9, state: 'off', wait: f * 1.5, b: Array.from({ length: this.nB }, () => ({ p: new V3(), v: new V3(), yaw: 0, d: 0, k: 1 })) });
    }
    // butterflies: two wings hinged on the body line
    this.nF = lite ? 8 : 22;
    { const g = new THREE.BufferGeometry(), P = [], C = [], q = (s) => { for (const [x, z] of [[0.03, 0], [0.05, 0.075], [-0.015, 0.06], [0.03, 0], [-0.015, 0.06], [-0.03, 0], [-0.015, 0.05], [-0.055, 0.05], [-0.03, 0]]) { P.push(x, 0, z * s); const e = Math.abs(z) > 0.055 ? 0.45 : 1; C.push(e, e, e); } }; q(1); q(-1);
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }); m.onBeforeCompile = (sh) => { sh.uniforms.uTime = shared.time; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float a = 0.75 + 0.7 * sin(uTime * 15.0 + float(gl_InstanceID) * 2.3); transformed = vec3(position.x, abs(position.z) * sin(a), position.z * cos(a));'); }; m.customProgramCacheKey = () => 'butterfly';
      this.bf = new THREE.InstancedMesh(g, m, this.nF); this.bf.frustumCulled = false; this.group.add(this.bf); const cols = ['#ffd23c', '#fff4e0', '#ff8a2c', '#6fa8ff', '#ffe98a'];
      this.bfs = Array.from({ length: this.nF }, (_, i) => { this.bf.setColorAt(i, new THREE.Color(cols[i % cols.length])); return { p: new V3(0, -999, 0), a: r() * 6, h: 0.7, ph: r() * 9 }; }); }
    // leaves on the wind
    this.nL = lite ? 10 : 34;
    { const g = new THREE.CircleGeometry(0.032, 5).scale(1, 0.5, 1), m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }); this.lf = new THREE.InstancedMesh(g, m, this.nL); this.lf.frustumCulled = false; this.group.add(this.lf); const cols = ['#c9a24a', '#9a7a3a', '#a9b45a', '#b8692c'];
      this.lfs = Array.from({ length: this.nL }, (_, i) => { this.lf.setColorAt(i, new THREE.Color(cols[i % cols.length])); return { p: new V3(0, -999, 0), ph: r() * 9, v: 0.5 + r() * 0.7 }; }); }
    // fireflies
    this.nG = lite ? 24 : 70;
    { const g = new THREE.BufferGeometry(), a = new Float32Array(this.nG * 3), ph = new Float32Array(this.nG); for (let i = 0; i < this.nG; i++) { a.set([(r() - 0.5) * 70, r() * 2.4 + 0.3, (r() - 0.5) * 70], i * 3); ph[i] = r() * 40; } g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
      this.ff = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.time, uK: { value: 0 } },
        vertexShader: 'attribute float ph; uniform float uTime; varying float vA; void main(){ vec3 p = position + vec3(sin(uTime * 0.5 + ph), sin(uTime * 0.8 + ph * 2.0) * 0.4, cos(uTime * 0.42 + ph)) * 1.3; vA = pow(max(0.0, sin(uTime * 1.1 + ph * 3.0)), 6.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(130.0 / -mv.z, 1.5, 9.0); }',
        fragmentShader: 'uniform float uK; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.75, 1.0, 0.25), smoothstep(0.5, 0.0, d) * vA * uK); }' }));
      this.ff.frustumCulled = false; this.ff.visible = false; this.group.add(this.ff); }
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.sc = new V3(); this.tmp = new V3(); this.fwd = new V3(); this.tail = new V3(); this.dustT = 0;
  }
  move(dx, dz) { for (const q of [...this.flocks.flatMap((f) => f.b), ...this.bfs, ...this.lfs]) { q.p.x += dx; q.p.z += dz; } for (const f of this.flocks) if (f.state !== 'off') this.pose(f); if (this.last) { this.last.x += dx; this.last.z += dz; } }
  settle(f, headS, dir) { // put a flock down on open ground beside the line, ahead of the train
    const W = this.w, r = this.r, s = headS + dir * (150 + r() * 330), side = r() < 0.5 ? -1 : 1, d = side * (7.5 + r() * 9), P = W.path;
    if (s < 60 || s > P.length - 60 || W.avoidNear(s, d) || W.avoidNear(s + 3, d + side * 3)) return false;
    const reg = dominantRegionAt(W.route, s), q = r(), kind = ['punjab', 'gangetic', 'bengal', 'assam', 'kerala', 'coastal_ap'].includes(reg) && q < 0.45 ? 'egret' : q < 0.65 ? 'myna' : q < 0.85 ? 'crow' : 'pigeon', K = KINDS[kind];
    f.kind = kind; f.s = s; f.d = d; f.side = side; f.state = 'feed'; f.t = 0; f.n = kind === 'egret' ? Math.min(7, this.nB) : this.nB; f.im.material.color.set(K.c); f.im.count = f.n; f.im.visible = true; f.dir = dir;
    for (let i = 0; i < f.n; i++) { const b = f.b[i], ss = s + (r() - 0.5) * 11, dd = d + side * r() * 6; const p = P.world(ss, dd, 0); b.p.set(p.x, W.ground.height(ss, dd) + K.y, p.z); b.yaw = r() * PI * 2; b.delay = r() * 0.9; b.k = K.k * (0.88 + r() * 0.24); b.air = 0; f.fly.array[i] = 0; }
    f.fly.needsUpdate = true; this.pose(f); return true;
  }
  pose(f) { for (let i = 0; i < f.n; i++) { const b = f.b[i]; this.e.set(0, b.yaw, b.air ? clamp(b.v.y * 0.06, -0.2, 0.5) : 0, 'YXZ'); this.q.setFromEuler(this.e); this.m4.compose(b.p, this.q, this.sc.setScalar(b.k)); f.im.setMatrixAt(i, this.m4); } f.im.instanceMatrix.needsUpdate = true; }
  update(dt, focusS, camera, train) {
    this.t += dt; const W = this.w, r = this.r, sky = W.sky, night = sky.night, w = sky.weather, wetSky = w.rain > 0, cp = camera.position;
    // train speed and direction from the way its head moves
    const a = trainSeg.a.value, b = trainSeg.b.value; let v = 0;
    if (this.last && train && dt > 0) { v = a.distanceTo(this.last) / dt; if (v > 90) v = 0; } if (train) (this.last ||= new V3()).copy(a);
    this.speed += (v - this.speed) * Math.min(1, dt * 4); WAKE.a.value.copy(a); WAKE.b.value.copy(b); WAKE.k.value = clamp((this.speed - 3) / 26, 0, 1);
    WINDK.value += ((({ clear: 0.9, cloudy: 1.15, fog: 0.35, rain: 1.5, monsoon: 2.0, storm: 2.6, snow: 0.8 })[sky.weatherId] ?? 1) - WINDK.value) * Math.min(1, dt * 0.7);
    const region = dominantRegionAt(W.route, focusS); (this.nature ||= {}).night = night; this.nature.birds = region === 'himalaya' ? 0.3 : region === 'rajasthan' ? 0.4 : 1;
    // birds
    const day = night < 0.4 && !(w.rain > 0.6), dir = 1;
    for (const f of this.flocks) {
      if (f.state === 'off') { f.wait -= dt; if (f.wait < 0 && day) { f.wait = 0.8; this.settle(f, focusS, dir); } continue; }
      f.t += dt; const gap = f.s - focusS;
      if (f.state === 'feed') {
        if (gap < -260 || gap > 700 || !day) { f.state = 'off'; f.im.visible = false; f.wait = 1; continue; }
        const near = Math.min(Math.abs(gap), a.distanceTo(f.b[0].p));
        if (near < 26 + this.speed * 1.5 && this.speed > 2) { f.state = 'fly'; f.t = 0; for (let i = 0; i < f.n; i++) { const q = f.b[i], h = W.path.at(f.s, {}).h, out = h + f.side * (0.9 + r() * 0.7), sp = 5 + r() * 3.5; q.v.set(Math.cos(out) * sp, 3.2 + r() * 2.4, Math.sin(out) * sp); } }
        else if (f.t > (f.hop || 0)) { f.hop = f.t + 0.25; const q = f.b[Math.floor(r() * f.n)]; q.yaw += (r() - 0.5) * 1.6; const c = Math.cos(q.yaw) * 0.16, s = -Math.sin(q.yaw) * 0.16; q.p.x += c; q.p.z += s; this.pose(f); }
      } else {
        for (let i = 0; i < f.n; i++) { const q = f.b[i]; if (f.t < q.delay * 0.8) continue; if (!q.air) { q.air = 1; f.fly.array[i] = 1; f.fly.needsUpdate = true; }
          q.v.y += (0.9 - q.v.y) * dt * 0.5; const wob = Math.sin(f.t * 2.2 + i) * dt * 1.6; q.v.x += -q.v.z * wob * 0.15; q.v.z += q.v.x * wob * 0.15; q.v.x *= 1 + dt * 0.12; q.v.z *= 1 + dt * 0.12; q.p.addScaledVector(q.v, dt); q.yaw = -Math.atan2(q.v.z, q.v.x); }
        this.pose(f); if (f.t > 15) { f.state = 'off'; f.im.visible = false; f.wait = 2 + r() * 6; }
      }
    }
    // butterflies wander over the turf in front of the camera
    camera.getWorldDirection(this.fwd); this.fwd.y = 0; this.fwd.normalize();
    const low = cp.y - W.ground.height(focusS, 12) < 16, calm = day && !wetSky && low && sky.weatherId !== 'snow' && dominantRegionAt(W.route, focusS) !== 'himalaya';
    this.bf.visible = calm; if (calm) { for (let i = 0; i < this.nF; i++) { const o = this.bfs[i];
      if (o.p.distanceToSquared(cp) > 900) { const an = Math.atan2(this.fwd.z, this.fwd.x) + (r() - 0.5) * 1.7, R = 5 + r() * 19; this.ground(cp.x + Math.cos(an) * R, cp.z + Math.sin(an) * R, focusS, o); }
      o.a += (r() - 0.5) * dt * 9; const sp = 0.9; o.p.x += Math.cos(o.a) * sp * dt; o.p.z += Math.sin(o.a) * sp * dt; o.p.y = o.y + 0.75 + Math.sin(this.t * 1.7 + o.ph) * 0.35 + Math.sin(this.t * 6 + o.ph) * 0.06;
      this.e.set(0, -o.a, 0.25); this.q.setFromEuler(this.e); this.m4.compose(o.p, this.q, this.sc.setScalar(1.15)); this.bf.setMatrixAt(i, o.ok ? this.m4 : HIDE); } this.bf.instanceMatrix.needsUpdate = true; }
    // leaves drift down and across; near the train they are flung along
    const leafy = low && night < 0.6 && !['rajasthan', 'himalaya'].includes(dominantRegionAt(W.route, focusS)); this.lf.visible = leafy;
    if (leafy) { const wk = WINDK.value; for (let i = 0; i < this.nL; i++) { const o = this.lfs[i]; if (o.p.y < cp.y - 6 || o.p.distanceToSquared(cp) > 1000) { const an = Math.atan2(this.fwd.z, this.fwd.x) + (r() - 0.5) * 2, R = 7 + r() * 22; o.p.set(cp.x + Math.cos(an) * R, cp.y + r() * 6 - 2, cp.z + Math.sin(an) * R); }
      const sw = this.t * 2 + o.ph; o.p.x += (1.2 * wk + Math.sin(sw) * 0.8) * dt; o.p.z += (0.45 * wk + Math.cos(sw * 0.8) * 0.8) * dt; o.p.y -= o.v * dt * (0.6 + 0.4 * Math.sin(sw)); this.e.set(sw * 1.3, sw * 0.7, sw); this.q.setFromEuler(this.e); this.m4.compose(o.p, this.q, this.sc.setScalar(1)); this.lf.setMatrixAt(i, this.m4); } this.lf.instanceMatrix.needsUpdate = true; }
    // fireflies in the humid regions
    const glow = night > 0.6 && !wetSky && WET_REG.includes(dominantRegionAt(W.route, focusS)) ? 1 : 0; this.ff.material.uniforms.uK.value += (glow - this.ff.material.uniforms.uK.value) * Math.min(1, dt); this.ff.visible = this.ff.material.uniforms.uK.value > 0.02 && low;
    if (this.ff.visible && this.ff.position.distanceToSquared(this.tmp.copy(cp).addScaledVector(this.fwd, 24)) > 1300) { this.ff.position.copy(this.tmp); this.ff.position.y = W.ground.height(focusS, 14); }
    // dust or spray behind the last coach
    if (train && this.speed > 7 && w.snow === 0) { this.dustT += dt * Math.min(14, this.speed * 0.5) * (W.lite ? 0.4 : 1); this.tail.copy(b).sub(a).normalize(); const reg = dominantRegionAt(W.route, focusS), dry = ['rajasthan', 'deccan', 'coalbelt', 'gangetic'].includes(reg);
      while (this.dustT > 1) { this.dustT -= 1; const k = clamp(this.speed / 30, 0.2, 1); W.smoke.emit(b.x + (r() - 0.5) * 3, b.y + 0.5, b.z + (r() - 0.5) * 3, -this.tail.x * this.speed * 0.25, 0.5 + r(), -this.tail.z * this.speed * 0.25, 0.8, wetSky ? 4.5 : 6, wetSky ? 1.6 : 3.4, (wetSky ? 0.2 : dry ? 0.22 : 0.09) * k, wetSky ? 0.95 : 0.72); } }
  }
  ground(x, z, focusS, o) { // project a world point into track coordinates near the focus to find the ground under it
    const P = this.w.path; let s = focusS; for (let i = 0; i < 3; i++) { const p = P.at(clamp(s, 1, P.length - 1), {}); s += (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h); } s = clamp(s, 1, P.length - 1); const p = P.at(s, {}), d = -(x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h);
    o.p.set(x, 0, z); o.y = this.w.ground.height(s, d); o.ok = Math.abs(d) > 5 && Math.abs(d) < 200 && !this.w.avoidNear(s, d);
  }
  dispose() { this.w.scene.remove(this.group); this.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); WAKE.k.value = 0; }
}
