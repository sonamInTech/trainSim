// The shadows of the sun. One sun, three maps on one sheet, each wider and coarser than the one before (cascades):
//   0  the ground round the camera, a dot of 4 cm: every caster down to fences and fittings
//   1  out to about 130 m: houses, masts, trains, every tree as a flat picture turned to the sun (treePictures.js)
//   2  out to about 400 m: woods, houses, bridges, ridges
// All three look along the same light, so a point seen by the first is turned into the others by a matrix and no shader needs more than it had.
// The first is drawn anew in every picture, the others in turns; a map leaves out what lies wholly inside the finer one (nobody asks there)
// and what is smaller than its dots. The sheet is a depth texture that compares while it reads: one look gives the mean of four dots.
import { THREE, V3 } from '../lib/util.js';

const Base = Object.getPrototypeOf(new THREE.DirectionalLight().shadow).constructor; // three does not hand it out by name
const UP = 700, DEEP = 1200, SLOT = [1, 0, 2]; // the light stands 700 m up the ray and sees 1,200 m; SLOT: place of each map on the sheet (the first in the middle, so that it and either other one lie side by side)
export const HIDDEN = 1 << 30; // layer of things the camera does not see because something stands before them (cull.js): their shadow may still fall into view
// what the shaders need besides three's own numbers; arrays are handed on, not copied, when three makes a material
const MID = new Float32Array(16), FAR = new Float32Array(16), HOW = new Float32Array([1, 0, 0, 0]); // HOW: [0] softness, [1] 1 = look how far off the caster is, [2] 1/sheet width, [3] 1/height
export const SHADE = { mid: { value: MID }, far: { value: FAR }, how: { value: HOW } };
export const SHADE_GLSL = `uniform mat4 shadeMid, shadeFar; uniform vec4 shadeHow;
float shadeTap(highp sampler2DShadow m, vec3 c, float slot) { return texture(m, vec3((c.x + slot) / 3.0, c.yz)); }
/* one look, the quick way: leaves and the light in the air */
float shadeQuick(highp sampler2DShadow m, vec3 c) {
  float slot = 1.0; vec2 r = abs(c.xy - 0.5);
  if (max(r.x, r.y) > 0.485) { vec3 q = (shadeMid * vec4(c, 1.0)).xyz; r = abs(q.xy - 0.5); c = q; slot = 0.0; if (max(r.x, r.y) > 0.485) { c = (shadeFar * vec4(q, 1.0)).xyz; r = abs(c.xy - 0.5); slot = 2.0; if (max(r.x, r.y) > 0.497) return 1.0; } }
  if (c.z >= 1.0 || c.z <= 0.0) return 1.0; float s = shadeTap(m, c, slot); return slot > 1.5 ? mix(s, 1.0, smoothstep(0.4, 0.49, max(r.x, r.y))) : s; }`;
const SOFT = `
/* soft edge: five looks tell whether the point lies in an edge at all; only there it is worked out, narrow where the caster is near, wide where it is far */
float shadeSoft(highp sampler2DShadow m, vec3 c, float slot, float w) {
  vec2 px = shadeHow.zw, uv = vec2((c.x + slot) / 3.0, c.y), a = px * w, b = vec2(a.x, -a.y); float o = texture(m, vec3(uv, c.z)), p = texture(m, vec3(uv + a, c.z)) + texture(m, vec3(uv - a, c.z)) + texture(m, vec3(uv + b, c.z)) + texture(m, vec3(uv - b, c.z)), s = o + p;
  if (s < 0.01) return 0.0; if (s > 4.99) return 1.0;
  if (shadeHow.y > 0.5) { float z = c.z - 3.0 / ${DEEP}.0, f = min(texture(m, vec3(uv, z)), min(min(texture(m, vec3(uv + a, z)), texture(m, vec3(uv - a, z))), min(texture(m, vec3(uv + b, z)), texture(m, vec3(uv - b, z)))));
    if (f > 0.02) { a *= mix(1.0, 0.45, f); b *= mix(1.0, 0.45, f); p = texture(m, vec3(uv + a, c.z)) + texture(m, vec3(uv - a, c.z)) + texture(m, vec3(uv + b, c.z)) + texture(m, vec3(uv - b, c.z)); } }
  vec2 e = vec2(a.x, 0.0), g = vec2(0.0, a.y); return (o * 4.0 + p + 2.0 * (texture(m, vec3(uv + e, c.z)) + texture(m, vec3(uv - e, c.z)) + texture(m, vec3(uv + g, c.z)) + texture(m, vec3(uv - g, c.z)))) / 16.0; }
float getShadow(highp sampler2DShadow m, vec2 size, float bias, float radius, vec4 at) {
  vec3 c = at.xyz; c.z += bias;
  #ifndef SHADOWMAP_TYPE_PCF_SOFT
    return shadeQuick(m, c);
  #else
    vec2 r = abs(c.xy - 0.5); float d = max(r.x, r.y), s = 1.0, k = smoothstep(0.43, 0.485, d);
    if (c.z <= 0.0 || c.z >= 1.0) return 1.0;
    if (k < 1.0) s = shadeSoft(m, c, 1.0, 1.9 * shadeHow.x);
    if (k > 0.0) { vec3 q = (shadeMid * vec4(c, 1.0)).xyz; r = abs(q.xy - 0.5); d = max(r.x, r.y); float t = 1.0, j = smoothstep(0.43, 0.485, d);
      if (j < 1.0) t = shadeSoft(m, q, 0.0, 1.0 + 0.4 * shadeHow.x);
      if (j > 0.0) { q = (shadeFar * vec4(q, 1.0)).xyz; r = abs(q.xy - 0.5); d = max(r.x, r.y); float u = d < 0.49 ? shadeSoft(m, q, 2.0, 1.0 + 0.2 * shadeHow.x) : 1.0; t = mix(t, mix(u, 1.0, smoothstep(0.4, 0.49, d)), j); }
      s = mix(s, t, k); }
    return s;
  #endif
}`;
if (!THREE.ShaderChunk.__irShade) {
  THREE.ShaderChunk.__irShade = true;
  for (const u of [THREE.UniformsLib.lights, ...Object.values(THREE.ShaderLib).map((l) => l.uniforms)]) if (u && u.directionalShadowMap) { u.shadeMid = SHADE.mid; u.shadeFar = SHADE.far; u.shadeHow = SHADE.how; }
  const C = THREE.ShaderChunk; C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace('uniform sampler2D directionalShadowMap', 'uniform highp sampler2DShadow directionalShadowMap').replace('vec2 cubeToUV(', '#if NUM_DIR_LIGHT_SHADOWS > 0\n' + SHADE_GLSL + SOFT + '\n#endif\nvec2 cubeToUV(');
}
const m0 = new THREE.Matrix4(), box = new THREE.Vector4(), v = new V3(), sph = new THREE.Sphere(), EYE = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

// before the first map is drawn the shaders still need a sheet of the right sort
const depthSheet = (w, h, type) => { const t = new THREE.DepthTexture(w, h, type); t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; return t; };
let NONE = null; export const none = () => { if (!NONE) { NONE = depthSheet(1, 1, THREE.UnsignedIntType); NONE.needsUpdate = true; } return { texture: NONE, dispose() {} }; };

// Stands in for the view pyramid of three: is this thing worth drawing into the map at hand? A mesh may say so itself: userData.shadeTo = the widest
// map it is drawn into, shadeFrom = the finest one.
export class Sieve {
  constructor(S) { this.S = S; }
  intersectsObject(o) {
    const S = this.S, q = S.now, u = o.userData, k = q.i; if (u.shadeTo !== undefined && k > u.shadeTo || k < u.shadeFrom) return false;
    let b; if (o.boundingSphere !== undefined) { if (o.boundingSphere === null) o.computeBoundingSphere(); b = o.boundingSphere; } else { const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere(); b = g.boundingSphere; }
    sph.copy(b).applyMatrix4(o.matrixWorld); const r = sph.radius, c = sph.center; if (r < q.least || !(r >= 0)) return false;
    const a = c.dot(S.right), e = c.dot(S.up), d = c.dot(S.dir) - q.w; if (Math.abs(a - q.u) - r > q.half || Math.abs(e - q.v) - r > q.half || d - r > UP || d + r < UP - DEEP) return false;
    const n = S.inner; if (n) { const h = n.half * 0.86 - (k === 2 ? 14 : 3); if (Math.abs(a - n.u) + r < h && Math.abs(e - n.v) + r < h) return false; }
    return true;
  }
}
export class SunShadow extends Base {
  // half: half the side of each map in metres; small: a device short of memory gets 2 bytes a dot instead of 4
  constructor({ tile = 2048, half = [42, 130, 400], small = false } = {}) {
    super(new THREE.OrthographicCamera()); this.isSun = true; this.normalBias = 0.035; this.bias = -0.06 / DEEP; this._frameExtents.set(3, 1); this.mapSize.set(tile, tile);
    this.right = new V3(1, 0, 0); this.up = new V3(0, 0, 1); this.dir = new V3(0, 1, 0); this.tick = 0; this.turn = [1, 2, 6]; this.small = small; this.sheet = null;
    this.maps = half.map((h, i) => { const cam = new THREE.OrthographicCamera(-h, h, h, -h, 0, DEEP); cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false; return { i, half: h, cam, c: new V3(0, -1e6, 0), u: 0, v: 0, m: new THREE.Matrix4(), least: [0, 0.3, 1.5][i], dir: new V3(), done: false }; });
    this.todo = []; this.map = none(); this._viewports = SLOT.map((x) => new THREE.Vector4(x, 0, 1, 1)); 
    this._frustum = new Sieve(this);
  }
  setSize(tile, half, small) {
    this.maps.forEach((q, i) => { if (q.half !== half[i]) { q.half = half[i]; Object.assign(q.cam, { left: -half[i], right: half[i], top: half[i], bottom: -half[i] }); q.cam.updateProjectionMatrix(); q.done = false; } });
    if (this.mapSize.x !== tile || this.small !== small) { this.small = small; this.mapSize.set(tile, tile); this.drop(); }
  }
  drop() { if (this.sheet) { this.sheet.depthTexture.dispose(); this.sheet.dispose(); this.sheet = null; } this.map = none(); for (const q of this.maps) q.done = false; }
  dispose() { this.drop(); }
  // where the light comes from and the point round which the shadows matter
  aim(dir, at) {
    this.dir.copy(dir); const ref = Math.abs(dir.y) > 0.98 ? v.set(0, 0, 1) : v.set(0, 1, 0); this.right.crossVectors(ref, dir).normalize(); this.up.crossVectors(dir, this.right).normalize(); this.at = (this.at || new V3()).copy(at.near); this.ahead = (this.ahead || new V3()).copy(at.ahead);
  }
  place(q) { // lays the map on whole dots, so that edges do not crawl when the camera moves
    const px = 2 * q.half / this.mapSize.x, c = v.copy(this.at).addScaledVector(this.ahead, q.i ? q.half * 0.45 : 0); let a = c.dot(this.right), b = c.dot(this.up); const d = c.dot(this.dir); a = Math.round(a / px) * px; b = Math.round(b / px) * px; q.u = a; q.v = b; q.dir.copy(this.dir); q.done = true;
    q.c.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(this.dir, d); q.w = d; const M = q.cam.matrixWorld; M.makeBasis(this.right, this.up, this.dir); M.setPosition(q.c.x + this.dir.x * UP, q.c.y + this.dir.y * UP, q.c.z + this.dir.z * UP);
    q.cam.matrixWorldInverse.copy(M).invert(); q.m.copy(EYE).multiply(q.cam.projectionMatrix).multiply(q.cam.matrixWorldInverse);
  }
  begin(renderer) {
    const n = this.tick++, T = this.turn, [a, b, c] = this.maps, moved = (q) => { const g = v.copy(this.at).addScaledVector(this.ahead, q.half * 0.45).sub(q.c); return !q.done || q.dir.dot(this.dir) < 0.99999 || Math.max(Math.abs(g.dot(this.right)), Math.abs(g.dot(this.up))) > q.half * 0.3; };
    // the wide maps in turns, never both in one picture unless they are not there yet
    const todo = this.todo; todo.length = 0; todo.push(a); const far = !c.done || n % T[2] === 1 || moved(c) && c.late; if (!b.done || !c.done) { if (!b.done) todo.push(b); if (!c.done) todo.push(c); } else if (far) todo.push(c); else if (n % T[1] === 0 || moved(b)) todo.push(b); c.late = !far && moved(c);
    for (const q of todo) this.place(q); this.matrix.copy(a.m); m0.copy(a.m).invert().premultiply(b.m).toArray(MID); m0.copy(b.m).invert().premultiply(c.m).toArray(FAR);
    MID[14] -= 0.12 / DEEP; FAR[14] -= 0.5 / DEEP; HOW[2] = 1 / (3 * this.mapSize.x); HOW[3] = 1 / this.mapSize.y; // coarse maps need more room before a surface shades itself
    if (!this.sheet) {
      const W = this.mapSize.x * 3, H = this.mapSize.y, t = depthSheet(W, H, this.small ? THREE.UnsignedShortType : THREE.UnsignedIntType);
      this.sheet = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: t }); this.sheet.texture.name = 'sun shadows'; this.sheet.scissorTest = true; this.seen = { texture: t, dispose() {} };
    }
    let lo = 3, hi = 0; for (const q of todo) { lo = Math.min(lo, SLOT[q.i]); hi = Math.max(hi, SLOT[q.i] + 1); } const S = this.mapSize.x; this.sheet.scissor.set(lo * S, 0, (hi - lo) * S, S); this.map = this.sheet; this._viewports = todo.map((q) => (q.port ||= new THREE.Vector4(SLOT[q.i], 0, 1, 1)));
  }
  end() { this.map = this.seen; } // the lights hand on map.texture: the depth itself, not the empty colour sheet beside it
  getViewportCount() { return this.todo.length; }
  updateMatrices(light, i) { const q = this.now = this.todo[i]; this.camera = q.cam; this.inner = q.i ? this.maps[q.i - 1] : null; }
}
// three draws all shadow maps in one place: there the sun's own is made ready before and handed on after
export function cascades(renderer) {
  const sm = renderer.shadowMap; if (sm.isCascaded) return; sm.isCascaded = true; const draw = sm.render;
  sm.render = function (lights, scene, camera) {
    if (!sm.enabled || !sm.autoUpdate && !sm.needsUpdate || !lights.length) return; const S = lights.map((l) => l.shadow).filter((s) => s && s.isSun && s.at); if (!S.length) return draw.call(sm, lights.filter((l) => !(l.shadow && l.shadow.isSun)), scene, camera);
    const mask = camera.layers.mask; camera.layers.mask = mask | HIDDEN; if (sm.also) { const q = sm.also; sm.also = null; const was = sm.needsUpdate; q.before?.(); draw.call(sm, [{ shadow: q.shadow }], q.scene, camera); q.after?.(); sm.needsUpdate = was; } /* also: one more view of the world made like a shadow map (probes.js) */
    for (const s of S) s.begin(renderer); draw.call(sm, lights, scene, camera); camera.layers.mask = mask; for (const s of S) s.end();
  };
}
