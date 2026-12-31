// The people of the character pack (character-pack/, 59 of them, made by hand) in the game: passengers, families, children, crew and station
// masters. They come in three forms baked by scripts/people/bake.mjs: `mid` for everybody within 48 m, `near` (one file each, fetched when
// somebody comes close) and `far`, which only throws the shadows. Every person in sight has a row in one small picture (`uBones`) with the
// place of all joints (folkPose.js); one draw call shows all copies of a person. The crowds (creatures.js) decide who stands where and hand
// their nearest people over with `CAST.put`; further off they draw their own light figures in the same colours.
import { THREE } from '../lib/util.js';
import { shared } from './props.js';
import { rimLight } from './surface.js';
import { pose, gait, WIDE } from './folkPose.js';

const ROWS = 192, F = { ready: false, people: [], span: 2.4, buf: null, base: 'assets/people/' }, KEEP = 14; // near forms that stay in memory
export const folkReady = () => F.ready, folk = () => F.people;
let LOADING = null;
export function loadFolk(base = F.base) {
  if (LOADING) return LOADING; if (typeof fetch !== 'function') return Promise.resolve(false); F.base = base;
  return (LOADING = (async () => { try {
    const [J, b] = await Promise.all([fetch(base + 'people.json').then((r) => { if (!r.ok) throw Error('people.json'); return r.json(); }), fetch(base + 'mid.bin').then((r) => { if (!r.ok) throw Error('mid.bin'); return r.arrayBuffer(); })]);
    F.people = J.people; F.span = J.span; F.buf = b; F.people.forEach((p, i) => { p.i = i; p.g = gait(p); p.thread = new THREE.Color(p.trim); p.far = { shirt: new THREE.Color(p.shirt), lower: new THREE.Color(p.pants), skin: new THREE.Color([0, 0xd9a176, 0xc4855a, 0xae6d48, 0x8f5233, 0x6d3d29][p.tone]), hair: new THREE.Color(p.age >= 60 ? 0x8f8881 : p.age > 50 ? 0x473d38 : 0x211c1d), acc: new THREE.Color(p.hair === 'turban' || p.outfit !== 'sari' ? p.trim : p.shirt) }; if (p.outfit === 'sari') p.far.lower = new THREE.Color(p.shirt).lerp(new THREE.Color(p.pants), 0.4); }); F.ready = true; return true;
  } catch (e) { console.warn('[people] the character pack is missing, the older figures stand in:', e.message); return false; } })());
}

/* ---------------- who plays whom ---------------- */
const BAG = (p, ...b) => b.includes(p.bag), IS = {
  man: (p) => !p.female && p.age > 15 && ['shirt', 'polo'].includes(p.outfit) && p.hair !== 'turban', man2: (p) => !p.female && p.age > 15 && ['shirt', 'jacket', 'polo'].includes(p.outfit) && p.hair !== 'turban', tee: (p) => !p.female && ['tee', 'polo', 'jacket'].includes(p.outfit) && p.age > 15 && p.age < 45,
  kurta: (p) => !p.female && p.outfit === 'kurta' && p.hair !== 'turban', turban: (p) => p.hair === 'turban', turban2: (p) => p.hair === 'turban', elder: (p) => !p.female && p.age >= 60 && p.hair !== 'turban',
  woman: (p) => p.female && p.outfit === 'sari', salwar: (p) => p.female && ['tunic', 'dress'].includes(p.outfit) && p.age > 15, girl: (p) => p.female && p.age > 15 && p.age < 34 && p.outfit !== 'sari', travellerW: (p) => p.female && p.age > 15 && BAG(p, 'duffel', 'case', 'pack', 'tote', 'satchel'),
  traveller: (p) => !p.female && p.age > 15 && p.hair !== 'turban' && BAG(p, 'case', 'duffel', 'satchel', 'tote'), backpacker: (p) => !p.female && p.age > 15 && BAG(p, 'pack'), kid: (p) => !p.female && p.age < 15, kidG: (p) => p.female && p.age < 15,
}, OF = {};
// numbers of the people that can stand for a kind of the crowds
export function castFor(kind, local = false) {
  if (!F.ready || !IS[kind]) return null; const key = kind + (local ? ':local' : ''); if (OF[key]) return OF[key];
  const all = F.people.filter((p) => p.role === 'civilian' && IS[kind](p)), few = all.filter((p) => !BAG(p, 'case', 'duffel')); return (OF[key] = (local && few.length > 1 ? few : all).map((p) => p.i));
}
export const personNamed = (id) => F.people.findIndex((p) => p.id === id);

/* ---------------- shapes ---------------- */
const attr = (buf, at, n) => ({ p: new Int16Array(buf, at, n * 4), n: new Int8Array(buf, at + n * 8, n * 4), c: new Uint8Array(buf, at + n * 12, n * 4), s: new Uint8Array(buf, at + n * 16, n * 4), end: at + n * 20 });
// one shape: the full form, and after it the light one, which alone is drawn into the shadow maps
function shape(p, form, buf) {
  const [n, k, at = 0] = p.forms[form], A = attr(buf, at, n), I = new Uint16Array(buf, A.end, k), [m, q, bt] = p.forms.far, B = attr(F.buf, bt, m), J = new Uint16Array(F.buf, B.end, q), g = new THREE.InstancedBufferGeometry();
  const join = (T, a, b) => { const o = new T(a.length + b.length); o.set(a); o.set(b, a.length); return o; }, ix = new Uint16Array(k + q); ix.set(I); for (let i = 0; i < q; i++) ix[k + i] = J[i] + n;
  g.setAttribute('position', new THREE.BufferAttribute(join(Int16Array, A.p, B.p), 4, true)); g.setAttribute('normal', new THREE.BufferAttribute(join(Int8Array, A.n, B.n), 4, true)); g.setAttribute('tone', new THREE.BufferAttribute(join(Uint8Array, A.c, B.c), 4, true)); g.setAttribute('joint', new THREE.BufferAttribute(join(Uint8Array, A.s, B.s), 4));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(0, k); g.userData = { shared: true, full: k, shade: q }; g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2.1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.7); return g;
}

/* ---------------- material ---------------- */
const U = { uBones: { value: null }, uSpan: { value: 2.4 } };
const HEAD = `attribute vec4 joint; attribute float row; uniform highp sampler2D uBones; uniform float uSpan; vec4 B0, B1, B2;
void joints() { int r = int(row + 0.5), a = int(joint.x + 0.5) * 3, b = int(joint.y + 0.5) * 3; float k = joint.z / 255.0; B0 = mix(texelFetch(uBones, ivec2(a, r), 0), texelFetch(uBones, ivec2(b, r), 0), k); B1 = mix(texelFetch(uBones, ivec2(a + 1, r), 0), texelFetch(uBones, ivec2(b + 1, r), 0), k); B2 = mix(texelFetch(uBones, ivec2(a + 2, r), 0), texelFetch(uBones, ivec2(b + 2, r), 0), k); }
`, PLACE = 'vec4 P4 = vec4(position * uSpan, 1.0); vec3 transformed = vec3(dot(B0, P4), dot(B1, P4), dot(B2, P4));';
let MAT = null, DEPTH = null;
function materials() {
  if (MAT) return; MAT = new THREE.MeshStandardMaterial({ roughness: 0.79, side: THREE.DoubleSide }); MAT.name = 'folk';
  MAT.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
    sh.vertexShader = HEAD + 'attribute vec4 tone; varying vec3 vTone; varying vec4 textile; flat varying vec3 thread;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', 'joints(); vec3 objectNormal = normalize(vec3(dot(B0.xyz, normal), dot(B1.xyz, normal), dot(B2.xyz, normal)));').replace('#include <begin_vertex>', PLACE + ' vTone = tone.rgb * tone.rgb; textile = vec4(position * uSpan, joint.w); thread = texelFetch(uBones, ivec2(63, int(row + 0.5)), 0).rgb;');
    /* the printed cloth of the pack (character-pack/fabric.mjs): threads and patterns lie on the bind pose and fade with distance */
    sh.fragmentShader = 'varying vec3 vTone; varying vec4 textile; flat varying vec3 thread;\n' + sh.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb *= vTone; {
      vec2 st = vec2(textile.x + textile.z * 0.51, textile.y); float px = max(length(fwidth(st)), 0.0001), kind = textile.w;
      if (kind > 0.5 && px < 0.019) { float grain = sin(st.x * 2378.0) * cos(st.y * 2715.0), ripple = sin(173.0 * st.y + textile.z * 60.0) * sin(113.0 * st.x + 84.0 * st.y); diffuseColor.rgb *= 1.0 + 0.093 * grain * (1.0 - smoothstep(0.0005, 0.0025, px)) + 0.038 * ripple * (1.0 - smoothstep(0.008, 0.016, px));
        vec2 grid = st * vec2(17.0, 16.0), dist = abs(fract(grid) - 0.5); float ink = 0.0, aa = clamp(px * 8.0, 0.008, 0.15);
        if (kind > 1.5 && kind < 2.5) { vec2 bars = 1.0 - smoothstep(vec2(0.09 - aa), vec2(0.09 + aa), dist), lines = 1.0 - smoothstep(vec2(0.025 - aa), vec2(0.025 + aa), abs(dist - 0.23)); diffuseColor.rgb *= 1.0 - (0.22 * (bars.x + bars.y) + 0.17 * (lines.x + lines.y)) * (1.0 - smoothstep(0.004, 0.017, px)); ink = 0.35 * (1.0 - smoothstep(0.02 - aa, 0.02 + aa, min(dist.x, dist.y))); }
        else if (kind > 2.5 && kind < 4.5) { grid.x += 0.5 * mod(floor(grid.y), 2.0); vec2 d = fract(grid) - 0.5; float a = atan(d.y, d.x + 0.00001), motif = kind < 3.5 ? length(d) - 0.114 - 0.045 * cos(a * 6.0) : abs(abs(d.x) + abs(d.y) - 0.119) - 0.033; ink = (1.0 - smoothstep(-aa, aa, motif)) * 0.65; }
        else if (kind > 4.5) ink = 0.27 * (1.0 - smoothstep(0.066 - aa, 0.066 + aa, dist.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, thread, ink * (1.0 - smoothstep(0.004, 0.019, px))); } }`); };
  MAT.customProgramCacheKey = () => 'folk1'; rimLight(MAT);
  DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); DEPTH.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = HEAD + sh.vertexShader.replace('#include <begin_vertex>', 'joints(); ' + PLACE); }; DEPTH.customProgramCacheKey = () => 'folk1depth';
}
const lightForm = (r, o, c, sc, g) => g.setDrawRange(g.userData.full, g.userData.shade), fullForm = (r, o, c, sc, g) => g.setDrawRange(0, g.userData.full);

/* ---------------- the cast: everybody of the pack who is in sight ---------------- */
const MODES = ['idle', 'walk', 'wave', null, null, 'sit', 'talk', 'walk', null, null, null, 'signal', 'drive', 'flag'];
export const PLAYS = { signal: 11, drive: 12, flag: 13 }; // ways of standing that only the people of the pack know
export const plays = (mode) => !!MODES[mode];
class Cast {
  constructor() { this.slots = Array.from({ length: ROWS }, (_, i) => ({ i, own: null, k: 0, was: -9 })); this.free = this.slots.map((s) => s.i).reverse(); this.live = []; this.now = 0; this.sets = new Map(); this.near = new Map(); this.root = null; this.view = null; this.camera = null; this.shadows = true; this.reach = 8; this.v = new Float32Array(252); this.w = new Float32Array(252); this.train = 0; this.stats = { people: 0, near: 0, calls: 0 }; }
  // a new world: the shapes stay, the people of the old one go
  enter(owner, { shadows = true, reach = 11 } = {}) { this.owner = owner; const scene = owner.scene; if (!this.root) { this.root = new THREE.Group(); this.root.name = 'cast'; this.root.userData.dynamic = true; } for (const s of this.live.splice(0)) this.drop(s); scene.add(this.root); this.shadows = shadows; this.reach = reach; for (const m of this.sets.values()) { m.count = 0; m.visible = false; m.castShadow = shadows; } }
  drop(s) { if (s.own && s.own.rows) s.own.rows[s.k] = -1; s.own = null; this.free.push(s.i); }
  leave(owner) { if (this.owner !== owner) return; for (const s of this.live.splice(0)) this.drop(s); this.root?.removeFromParent(); this.view = this.camera = null; }
  // person `who` of crowd `own` (its number k) is in sight at matrix m (16 numbers from o on, the figure looks along +x), d metres from the camera
  put(own, k, who, m, o, mode, phase, d) {
    let i = own.rows[k], s = this.slots[i]; if (i < 0 || s.own !== own || s.k !== k) { if (!this.free.length) return false; i = this.free.pop(); s = this.slots[i]; own.rows[k] = i; Object.assign(s, { own, k, who, step: (phase * 0.37) % 1, guest: false, act: '', from: '', mix: 1, turn: i % 3, fresh: true, close: false, x: m[o + 12], z: m[o + 14] }); this.live.push(s); }
    const known = !s.fresh; s.who = who; s.was = this.now; s.d = d; s.mode = mode; s.phase = phase; const sc = F.people[who].scale / Math.hypot(m[o], m[o + 1], m[o + 2]), up = F.people[who].scale / Math.hypot(m[o + 4], m[o + 5], m[o + 6]), sd = F.people[who].scale / Math.hypot(m[o + 8], m[o + 9], m[o + 10]), M = (s.m ||= new Float32Array(16));
    for (let r = 0; r < 3; r++) { M[r] = -m[o + 8 + r] * sd; M[4 + r] = m[o + 4 + r] * up; M[8 + r] = m[o + r] * sc; M[12 + r] = m[o + 12 + r]; } M[3] = M[7] = M[11] = 0; M[15] = 1; return known; /* false: not in the picture yet, the light figure stands in once more */
  }
  // somebody who rides along, as part of `parent` (the assistant in the engine cab): looks along +x of it from [x, y, z] = the floor under the seat
  guest(parent, who, [x, y, z], mode) {
    if (!F.ready || !this.free.length || who < 0) return null; const s = this.slots[this.free.pop()], own = { rows: [s.i] }; Object.assign(s, { own, k: 0, who, step: 0, act: '', from: '', mix: 1, turn: 0, fresh: true, close: true, was: this.now, d: 1, mode, phase: who, x: 0, z: 0, m: new Float32Array(16), guest: true }); this.live.push(s);
    const holder = new THREE.Group(); holder.name = 'assistant'; holder.position.set(x, y, z); holder.rotation.y = Math.PI / 2; holder.scale.setScalar(F.people[who].scale); parent.add(holder);
    const show = () => { materials(); const n = this.near.get(who), src = n?.g; if (!src) return false; const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'tone', 'joint']) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); g.setDrawRange(0, src.userData.full); g.userData = { shared: true }; g.boundingSphere = src.boundingSphere; g.setAttribute('row', new THREE.InstancedBufferAttribute(new Float32Array([s.i]), 1)); const im = new THREE.InstancedMesh(g, MAT, 1); im.setMatrixAt(0, new THREE.Matrix4()); im.frustumCulled = false; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); im.castShadow = false; im.receiveShadow = true; holder.add(im); return true; };
    let on = false; return { holder, keep: () => { if (s.own !== own) return false; s.was = this.now; if (!on) { const m = this.near.get(who); if (m) m.at = this.now; else this.mesh(who, 'near'); on = show(); } else { const m = this.near.get(who); if (m) m.at = this.now; } return true; }, leave: () => { holder.removeFromParent(); } };
  }
  mesh(who, form) {
    const key = who + form; let im = this.sets.get(key); if (im) return im; const p = F.people[who]; let g;
    if (form === 'near') { const n = this.near.get(who); if (!n) { this.near.set(who, { at: this.now }); fetch(F.base + 'near/' + who + '.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(Error(r.status)))).then((b) => { const e = this.near.get(who); if (e) e.g = shape(p, 'near', b); }).catch(() => { const e = this.near.get(who); if (e) e.lost = true; }); return null; } n.at = this.now; if (!n.g) return null; g = n.g; } else g = shape(p, 'mid', F.buf);
    materials(); im = new THREE.InstancedMesh(g, MAT, 4); im.name = 'person ' + p.id; im.frustumCulled = false; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); im.castShadow = this.shadows; im.receiveShadow = true; im.userData = { shadeTo: 1, dynamic: true, k: 0 }; im.customDepthMaterial = DEPTH; im.onBeforeShadow = lightForm; im.onAfterShadow = fullForm; im.count = 0; im.visible = false;
    g.setAttribute('row', new THREE.InstancedBufferAttribute(new Float32Array(4), 1).setUsage(THREE.DynamicDrawUsage)); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.sets.set(key, im); this.root.add(im); return im;
  }
  room(im, n) { const c = im.instanceMatrix.count; if (n <= c) return; const N = Math.max(n, c * 2); im.instanceMatrix.dispose?.(); im.dispatchEvent({ type: 'dispose' }); im.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(N * 16), 16).setUsage(THREE.DynamicDrawUsage); const a = new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage); im.geometry.dispose(); im.geometry.setAttribute('row', a); }
  // once a picture, when all crowds have said who is in sight
  flush(dt, train = null) {
    if (!this.root) return; const t = shared.time.value, tex = (U.uBones.value ||= Object.assign(new THREE.DataTexture(new Float32Array(WIDE * ROWS * 4), WIDE, ROWS, THREE.RGBAFormat, THREE.FloatType), { name: 'joints of the people' })), D = tex.image.data; U.uSpan.value = F.span;
    let n = 0; for (const s of this.live) if (s.was === this.now) this.live[n++] = s; else this.drop(s); this.live.length = n; for (const im of this.sets.values()) im.userData.k = 0; let close = 0;
    for (const s of this.live) {
      const p = F.people[s.who], g = p.g, M = s.m, moved = Math.hypot(M[12] - s.x, M[14] - s.z); s.x = M[12]; s.z = M[14]; let act = MODES[s.mode] || 'idle'; const u = t + s.phase * 3.1;
      if (act === 'wave' && train) { const dx = train.b.x - train.a.x, dz = train.b.z - train.a.z, l = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((M[12] - train.a.x) * dx + (M[14] - train.a.z) * dz) / l)); if (Math.hypot(M[12] - train.a.x - dx * k, M[14] - train.a.z - dz * k) > 90) act = 'idle'; }
      if (act === 'idle') act = Math.sin(u * 0.31) > 0.45 ? 'look' : 'idle'; else if (act === 'talk') act = Math.floor(u / 3.6) % 2 ? 'listen' : 'talk';
      if (act !== s.act) { s.from = s.act; s.act = act; s.mix = s.from ? 0 : 1; } if (act === 'walk') s.step = (s.step + (moved > 1e-4 && moved < 1.5 ? moved / g.stride : dt * g.pace)) % 1; s.mix = Math.min(1, s.mix + dt * 4);
      const every = s.d < 14 || s.fresh ? 1 : s.d < 28 ? 2 : 3; if ((this.now + s.turn) % every === 0) { const o = s.i * WIDE * 4; pose(p, g, u, act === 'flag' ? 'idle' : act, s.step, this.v); if (s.mix < 1 && s.from) { pose(p, g, u, s.from === 'flag' ? 'idle' : s.from, s.step, this.w); const k = s.mix * s.mix * (3 - 2 * s.mix); for (let i = 0; i < 252; i++) this.v[i] = this.w[i] + (this.v[i] - this.w[i]) * k; } D.set(this.v, o); D[o + 252] = p.thread.r; D[o + 253] = p.thread.g; D[o + 254] = p.thread.b; s.fresh = false; }
      if (s.guest) continue; s.close = s.d < this.reach + (s.close ? 1 : 0); let im = s.close && this.mesh(s.who, 'near'); if (im) close++; else im = this.mesh(s.who, 'mid'); const k = im.userData.k++; this.room(im, k + 1); im.instanceMatrix.array.set(M, k * 16); im.geometry.attributes.row.array[k] = s.i;
    }
    let calls = 0; for (const im of this.sets.values()) { const k = im.userData.k; im.count = k; im.visible = k > 0; if (k) { calls++; im.instanceMatrix.needsUpdate = true; im.geometry.attributes.row.needsUpdate = true; } } if (n) tex.needsUpdate = true;
    if (this.near.size > KEEP) for (const [who, e] of this.near) if (this.now - e.at > 600 && this.near.size > KEEP) { const im = this.sets.get(who + 'near'); if (im) { this.root.remove(im); im.dispose(); this.sets.delete(who + 'near'); } e.g?.dispose(); this.near.delete(who); }
    this.stats = { people: n, near: close, calls }; this.now++;
  }
}
export const CAST = new Cast();
