// Life layer: GPU-animated people and animals (one shader drives walking, waving, field work, grazing and
// idling from per-vertex limb tags and per-instance clothing colours/modes), smoke particles (loco exhaust,
// chimneys, kilns), flapping bird flocks and kites, and the lights that come on at night.
import { THREE, V3, PI, rng, lerp, clamp, smooth } from '../lib/util.js';
import { shared } from './props.js';

const C = (h) => new THREE.Color(h);
import { Crowd, crowd, dressPerson, dressAnimal, personKind, bodyFor, MODE, ANIMAL_COL, trainSeg, HUMAN_KINDS, setMode } from './creatures.js';
export { crowd, dressPerson, dressAnimal, personKind, bodyFor, MODE, ANIMAL_COL, trainSeg, HUMAN_KINDS };

/* ---------------- pedestrians on footpaths and town streets (CPU-moved, GPU-animated) ----------------
   Walkers only ever use footpaths: the verges of the parallel roads (75-90 m from the line) and the
   sidewalks of station towns. Every spawn and every step is checked against a safety corridor around the
   track, so nobody walks beside a running train. People keep to the left, pass each other with a side-step,
   walk alone, in pairs or with luggage, and stop now and then to chat. */
const SAFE_D = 18;
export class Walkers {
  constructor(world, count = 36) {
    this.w = world; this.group = new THREE.Group(); world.scene.add(this.group); this.r = rng(77);
    this.items = []; this.meshes = {};
    const reg = world.region, kinds = reg === 'punjab' ? ['man', 'man2', 'turban2', 'turban', 'salwar', 'woman', 'tee', 'girl'] : reg === 'rajasthan' ? ['man', 'man2', 'kurta', 'elder', 'woman', 'woman', 'salwar', 'tee'] : ['man', 'man2', 'tee', 'kurta', 'woman', 'salwar', 'salwar', 'girl'];
    const per = Math.max(2, Math.ceil(count / kinds.length));
    for (const k of new Set(kinds)) {
      const n = per * kinds.filter((x) => x === k).length, list = [];
      for (let i = 0; i < n; i++) list.push({ x: 0, y: -999, z: 0, mode: MODE.walk, phase: this.r() * 10, ...bodyFor(this.r, k), ...dressPerson(this.r, reg, k) });
      const im = new Crowd(k, list, { local: true }); this.group.add(im); this.meshes[k] = im;
      for (let i = 0; i < n; i++) this.items.push({ im, i, kind: k, active: false, s: 0, d: 0, lane: 0, off: 0, dir: 1, v: 1.3, h: list[i].h, g: list[i].girth, pause: 0, mode: MODE.walk });
    }
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new V3(); this.sc = new V3();
  }
  paths(focusS) { // footpaths near the focus: [s0, s1, d]
    const W = this.w, out = [];
    for (const [a, b, rd] of W.route.roads) if (b > focusS - 300 && a < focusS + 700) for (const sd of [-1, 1]) out.push([a, b, rd + sd * 4.8]);
    for (const [, t] of W.towns || []) for (const p of (t.group || t).userData?.walk || []) if (p[1] > focusS - 300 && p[0] < focusS + 700) out.push(p);
    return out.filter((p) => Math.abs(p[2]) >= SAFE_D);
  }
  spawn(it, focusS, paths) {
    const W = this.w, r = this.r; if (!paths.length) return false;
    const [a, b, d] = paths[Math.floor(r() * paths.length)], s = clamp(focusS + (r() * 900 - 250), a + 5, b - 5);
    if (s <= a || s >= b) return false;
    for (const br of W.route.bridges) if (Math.abs(s - br.s) < br.len / 2 + 10) return false;
    const dir = r() < 0.5 ? 1 : -1;
    Object.assign(it, { active: true, s, a, b, d, dir, lane: dir * 0.45 * Math.sign(d || 1), off: 0, v: 1.05 + r() * 0.5, pause: 0, mode: MODE.walk });
    // a friend walking alongside
    if (r() < 0.3) { const f = this.items.find((o) => !o.active); if (f) Object.assign(f, { active: true, s: s + (r() - 0.5) * 0.6, a, b, d, dir, lane: it.lane + 0.7 * Math.sign(it.lane || 1), off: 0, v: it.v, pause: 0, mode: MODE.walk }); }
    return true;
  }
  setMode(it, m) { if (it.mode !== m) { it.mode = m; setMode(it.im, it.i, m); } }
  update(dt, focusS) {
    const W = this.w, P = W.path, p = {}, r = this.r; let paths = null;
    const act = this._act || (this._act = []); act.length = 0; for (const o of this.items) if (o.active) act.push(o);
    for (const it of this.items) {
      if (!it.active) { if (r() < dt * 0.6) { paths ||= this.paths(focusS); this.spawn(it, focusS, paths); } if (!it.active) { this.m4.makeTranslation(0, -999, 0); it.im.setMatrixAt(it.i, this.m4); continue; } }
      if (it.pause > 0) { it.pause -= dt; if (it.pause <= 0) this.setMode(it, MODE.walk); }
      else {
        // side-step around oncoming people on the same footpath
        let want = 0; for (const o of act) if (o !== it && o.d === it.d && o.dir !== it.dir && Math.abs(o.s - it.s) < 2.5) want = 0.5 * Math.sign(it.lane || 1);
        it.off += (want - it.off) * Math.min(1, dt * 3);
        it.s += it.dir * it.v * dt;
        if (r() < dt * 0.012) { it.pause = 4 + r() * 8; this.setMode(it, r() < 0.6 ? MODE.talk : MODE.idle); }
      }
      if (Math.abs(it.s - focusS) > 900 || it.s < it.a || it.s > it.b) { it.active = false; continue; }
      const d = it.d + it.lane + it.off;
      if (Math.abs(d) < SAFE_D - 1) { it.active = false; continue; }
      P.at(it.s, p); const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d, y = W.ground.roadY(it.s, d) + (W.ground.deckAt(it.s, d) ? 0.18 : 0); // footways on road bridges
      this.e.set(0, -p.h + (it.dir < 0 ? PI : 0), 0); this.q.setFromEuler(this.e);
      this.m4.compose(this.v.set(x, y, z), this.q, this.sc.set(it.g, it.h, it.g)); it.im.setMatrixAt(it.i, this.m4);
    }
    if (W.view) for (const im of Object.values(this.meshes)) im.show(W.view);
  }
  dispose() { this.w.scene.remove(this.group); }
}

/* ---------------- smoke particles ---------------- */
export class Smoke {
  constructor(scene, max = 1800) {
    this.max = max; this.n = 0; this.scene = scene;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.data = new Float32Array(max * 4); // size, alpha, shade, unused
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('pdata', new THREE.BufferAttribute(this.data, 4));
    this.vel = new Float32Array(max * 3); this.age = new Float32Array(max); this.life = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max); this.shade = new Float32Array(max);
    this.uni = { uLight: { value: new THREE.Color(1, 1, 1) }, uScale: { value: 600 }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.001 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 pdata; uniform float uScale; varying vec4 vD; varying float vFog; uniform float uFogDensity;
        void main(){ vD = pdata; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = pdata.x * uScale / max(1.0, -mv.z); float fd = uFogDensity * -mv.z; vFog = 1.0 - exp(-fd * fd); }`,
      fragmentShader: `uniform vec3 uLight, uFogColor; varying vec4 vD; varying float vFog;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard;
          float n = h(floor(gl_PointCoord * 6.0 + vD.w)) * 0.25; float a = smoothstep(0.5, 0.1, r) * vD.y * (0.8 + n);
          vec3 col = mix(vec3(vD.z), vec3(vD.z) * 1.15, c.y + 0.5) * uLight; col = mix(col, uFogColor, vFog);
          gl_FragColor = vec4(col, a); }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 2; scene.add(this.points);
    this.emitters = new Set();
  }
  move(dx, dz) { for (let i = 0; i < this.n; i++) { this.pos[i * 3] += dx; this.pos[i * 3 + 2] += dz; } }
  emit(x, y, z, vx, vy, vz, size0, size1, life, alpha, shade) {
    let i = this.n < this.max ? this.n++ : -1;
    if (i < 0) { let best = 0, ba = -1; for (let k = 0; k < this.max; k++) { const f = this.age[k] / this.life[k]; if (f > ba) { ba = f; best = k; } if (f >= 1) { best = k; break; } } i = best; }
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.age[i] = 0; this.life[i] = life; this.s0[i] = size0; this.s1[i] = size1; this.a0[i] = alpha; this.shade[i] = shade;
    this.data[i * 4 + 3] = Math.random() * 10;
  }
  update(dt, wind, sky, scene) {
    for (const e of this.emitters) {
      e.acc = (e.acc || 0) + dt * e.rate;
      while (e.acc > 1) { e.acc -= 1; const j = e.spread; this.emit(e.pos.x + (Math.random() - 0.5) * j, e.pos.y, e.pos.z + (Math.random() - 0.5) * j, (Math.random() - 0.5) * 0.4, e.rise * (0.8 + Math.random() * 0.4), (Math.random() - 0.5) * 0.4, e.s0, e.s1, e.life * (0.8 + Math.random() * 0.4), e.alpha, e.shade); }
    }
    for (let i = 0; i < this.n; i++) {
      const a = (this.age[i] += dt), L = this.life[i], f = a / L;
      if (f >= 1) { this.data[i * 4 + 1] = 0; continue; }
      const k = i * 3; this.vel[k + 1] *= 1 - dt * 0.25; this.vel[k] += wind.x * dt * 0.6; this.vel[k + 2] += wind.z * dt * 0.6;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      this.data[i * 4] = lerp(this.s0[i], this.s1[i], Math.sqrt(f)); this.data[i * 4 + 1] = this.a0[i] * Math.min(1, f * 6) * (1 - f) * (1 - f); this.data[i * 4 + 2] = this.shade[i];
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.pdata.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.n);
    if (sky) { const sun = sky.sun, hemi = sky.hemi; this.uni.uLight.value.copy(sun.color).multiplyScalar(Math.min(1.2, sun.intensity * 0.28)).add(hemi.color.clone().multiplyScalar(hemi.intensity * 0.55)); }
    if (scene && scene.fog) { this.uni.uFogColor.value.copy(scene.fog.color); this.uni.uFogDensity.value = scene.fog.density; }
  }
  setScale(h) { this.uni.uScale.value = h * 0.9; }
  dispose() { this.scene.remove(this.points); this.points.geometry.dispose(); this.mat.dispose(); }
}

/* ---------------- birds: flapping flocks and circling kites ---------------- */
export class Birds {
  constructor(world) {
    this.group = new THREE.Group(); world.scene.add(this.group); this.w = world;
    const wing = new THREE.BufferGeometry(), P = [0, 0, 0, -0.22, 0, -0.08, -0.05, 0.02, -0.55, 0, 0, 0, -0.05, 0.02, 0.55, -0.22, 0, 0.08, 0.12, 0.02, 0, -0.3, 0, 0, -0.05, 0.03, 0];
    wing.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wing.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x1d1d1f, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = shared.time; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      float fl = sin(uTime * (7.0 + mod(ip.x, 3.0)) + ip.z * 0.3) * 0.9; transformed.y += abs(position.z) * fl;`); };
    mat.customProgramCacheKey = () => 'birdflap';
    const r = rng(4); this.flocks = [];
    for (let f = 0; f < 4; f++) { const n = 8 + Math.floor(r() * 10), im = new THREE.InstancedMesh(wing, mat, n); im.frustumCulled = false; this.group.add(im); this.flocks.push({ im, n, off: Array.from({ length: n }, () => new V3((r() - 0.5) * 14, (r() - 0.5) * 3, (r() - 0.5) * 14)), c: new V3(), dir: r() * PI * 2, h: 22 + r() * 25, sp: 9 + r() * 5, t: r() * 100, scale: 0.8 + r() * 0.5 }); }
    const kite = new THREE.InstancedMesh(wing, mat, 5); kite.frustumCulled = false; this.group.add(kite);
    this.kites = { im: kite, b: Array.from({ length: 5 }, () => ({ r: 25 + r() * 35, a: r() * PI * 2, h: 45 + r() * 30, sp: 0.12 + r() * 0.1, c: new V3((r() - 0.5) * 300, 0, (r() - 0.5) * 300) })) };
    this.center = new V3(); this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
  }
  move(dx, dz) { for (const q of [this.center, ...this.flocks.map((f) => f.c), ...this.kites.b.map((k) => k.c)]) { q.x += dx; q.z += dz; } }
  update(dt, focus, focusS) {
    this.group.visible=this.w.sky.night<.74;
    if (!this.group.visible) return;
    const reset=!this.init || this.center.distanceTo(focus)>500;
    if (this.center.distanceTo(focus) > 500 || !this.init) { this.center.copy(focus); this.init = true; for (const f of this.flocks) { f.c.copy(focus).add(new V3((Math.random() - 0.5) * 500, 0, (Math.random() - 0.5) * 500)); } for (const k of this.kites.b) k.c.set(focus.x + (Math.random() - 0.5) * 400, 0, focus.z + (Math.random() - 0.5) * 400); }
    if(reset){
      const water=this.w.route.bridges.find(br=>Math.abs(br.s-focusS)<440);
      const flock=this.flocks[0];
      this.w.path.world(water?.s??focusS+115,water?28:-50,0,flock.c);
      flock.h=water?10:19;
    }
    const sc = new V3();
    for (const f of this.flocks) {
      f.t += dt; f.dir += Math.sin(f.t * 0.13) * dt * 0.25; f.c.x += Math.cos(f.dir) * f.sp * dt; f.c.z += Math.sin(f.dir) * f.sp * dt;
      if (f.c.distanceTo(focus) > 650) f.dir = Math.atan2(focus.z - f.c.z, focus.x - f.c.x) + (Math.random() - 0.5);
      this.e.set(0, -f.dir, Math.sin(f.t * 0.7) * 0.15); this.q.setFromEuler(this.e);
      for (let i = 0; i < f.n; i++) { const o = f.off[i]; this.m4.compose(new V3(f.c.x + o.x + Math.sin(f.t * 0.9 + i) * 1.2, focus.y + f.h + o.y + Math.sin(f.t * 1.3 + i * 2) * 0.8, f.c.z + o.z + Math.cos(f.t * 0.8 + i) * 1.2), this.q, sc.setScalar(f.scale)); f.im.setMatrixAt(i, this.m4); }
      f.im.instanceMatrix.needsUpdate = true;
    }
    this.kites.b.forEach((k, i) => { k.a += k.sp * dt; this.e.set(0, -k.a - PI / 2, 0.35); this.q.setFromEuler(this.e); this.m4.compose(new V3(k.c.x + Math.cos(k.a) * k.r, focus.y + k.h, k.c.z + Math.sin(k.a) * k.r), this.q, sc.setScalar(2.1)); this.kites.im.setMatrixAt(i, this.m4); });
    this.kites.im.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.w.scene.remove(this.group);
    for (const {im} of [...this.flocks,this.kites]) im.dispose();
    this.kites.im.geometry.dispose(); this.kites.im.material.dispose();
  }
}

/* ---------------- lights that come on at night ---------------- */
export const NIGHT = {
  win: new THREE.MeshStandardMaterial({ color: 0x2a2620, emissive: 0xffc777, emissiveIntensity: 0, roughness: 0.4 }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffe2a8, emissiveIntensity: 0.05 }),
  winOff: new THREE.MeshStandardMaterial({ color: 0x1f2428, roughness: 0.25, metalness: 0.3 }),
  head: new THREE.MeshStandardMaterial({ color: 0xf4f4ee, emissive: 0xfff2d0, emissiveIntensity: 0.05 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x5a0f0b, emissive: 0xff2a14, emissiveIntensity: 0.1 }),
  extra: new Set(), uNight: { value: 0 },
  set(night) {
    const n = clamp(night, 0, 1); this.uNight.value = n;
    for (const m of this.extra) m.emissiveIntensity = n * 1.35;
    this.win.emissiveIntensity = n * 1.6; this.win.color.set(n > 0.5 ? 0x3a3020 : 0x24282c);
    this.lamp.emissiveIntensity = 0.05 + n * 4.5; this.head.emissiveIntensity = 0.05 + n * 5; this.tail.emissiveIntensity = 0.1 + n * 2.5;
  },
};
