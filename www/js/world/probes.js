// How much of the open sky reaches a place, and what light comes back from the trees, walls and slopes round it: a field of light probes, three
// metres apart, that goes with the camera. The world is drawn once from straight above (only heights), and for every probe the graphics card looks
// round in twelve directions how high things stand. All materials ask the field with one look, so ground, plants, houses, trains and people in a
// cutting, in a wood or under a roof are in the same shade, and in a wood it is a green one.
import { THREE, V3 } from '../lib/util.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Sieve } from './shadows.js';
import { CARD } from './treePictures.js';

const N = 64, CELL = 3, HALF = N * CELL / 2, MAP = 256, REACH = HALF + 32, TALL = 320; // probes, metres between them; dots of the picture from above, half its side, and its depth in metres
const sheet = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, depthBuffer: false }), T = sheet.texture; T.name = 'light probes'; T.isRenderTargetTexture = false; T.clone = () => T; // every material gets this very texture when three copies its uniforms
// box: middle of the field (x, z), 1 / its side, strength; lift: the light thrown back, and the height the field counts from
// mid: the place the field is meant for, which goes with the camera without steps; the shade fades out round it, so nothing jumps when the field moves on
const BOX = new Float32Array([0, 0, 1 / (N * CELL), 0]), LIFT = new Float32Array(4), MID = new Float32Array(2);
export const PROBE = { map: { value: T }, box: { value: BOX }, lift: { value: LIFT }, mid: { value: MID } };
if (!THREE.ShaderChunk.__irProbe) {
  THREE.ShaderChunk.__irProbe = true; const C = THREE.ShaderChunk;
  for (const u of [THREE.UniformsLib.lights, ...Object.values(THREE.ShaderLib).map((l) => l.uniforms)]) if (u && u.directionalShadowMap) { u.probeMap = PROBE.map; u.probeBox = PROBE.box; u.probeLift = PROBE.lift; u.probeMid = PROBE.mid; }
  C.lights_pars_begin = `#ifdef USE_FOG
  uniform sampler2D probeMap; uniform vec4 probeBox, probeLift; uniform vec2 probeMid;
#endif
float probeO = 1.0; /* share of the open sky at this point */
` + C.lights_pars_begin;
  C.lights_fragment_maps += `
#if defined( USE_FOG ) && defined( RE_IndirectDiffuse )
  if (probeBox.w > 0.0) { vec2 pq = (vFogWorld.xz - probeBox.xy) * probeBox.z; float pe = max(abs(pq.x), abs(pq.y)); vec2 pm = abs(vFogWorld.xz - probeMid) * probeBox.z;
    if (pe < 0.5) { vec4 pf = texture2D(probeMap, pq + 0.5); float oc = pf.r * probeBox.w * (1.0 - smoothstep(pf.g, pf.b, vFogWorld.y - probeLift.w)) * (1.0 - smoothstep(0.34, 0.46, max(pm.x, pm.y))); probeO = 1.0 - oc; vec3 pl = probeLift.rgb * oc * pf.a;
      irradiance = irradiance * probeO + pl;
      #ifdef RE_IndirectSpecular
        iblIrradiance *= probeO; radiance = radiance * mix(1.0, probeO, 0.8) + pl * 0.16;
      #endif
    } }
#endif`;
}
const FIELD = `precision highp float; varying vec2 vUv; uniform highp sampler2D uDepth; uniform vec4 uFrame; /* x: half side of the picture from above, y: half side of the field, z: height of its top over the railway, w: its depth */
const float NONE = -1.0; /* no caster there: open, level ground about a metre below the rails */
float high(vec2 m) { float d = texture2D(uDepth, 0.5 - m / (2.0 * uFrame.x) /* the view is mirrored in x, and its top is north, where z is small */).r; return d > 0.9999 ? NONE : uFrame.z - d * uFrame.w; }
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uFrame.y; float own = high(p), g = own; for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 e = vec2(cos(a), sin(a)); g = min(g, min(high(p + e * 2.6), high(p + e * 6.0))); }
  float y = g + 1.4, sky = 0.0, over = 0.0, top = y + 1.5, all = 0.0;
  for (int i = 0; i < 12; i++) { float a = (float(i) + 0.5) * 0.5236, t = 0.0; vec2 e = vec2(cos(a), sin(a)); for (int j = 0; j < 5; j++) { float r = j == 0 ? 2.5 : j == 1 ? 5.0 : j == 2 ? 9.0 : j == 3 ? 16.0 : 28.0, h = high(p + e * r) - y; t = max(t, h / r); if (j < 3) { over += smoothstep(1.5, 4.0, h) / 36.0; top = max(top, h + y); } if (h > 9.0) all += 1.0 / 60.0; } sky += 1.0 - t / sqrt(1.0 + t * t); }
  sky /= 12.0; over = mix(over, smoothstep(1.5, 4.0, own - y), 0.4); float shut = 1.0 - max(sky, 0.5 * (1.0 - over)); /* under a roof or a crown light still comes in from the sides */
  gl_FragColor = vec4(clamp(shut, 0.0, 0.92), g + 1.0, max(top, g + 2.5), 1.0 - smoothstep(0.9, 1.0, all)); }`;

const Base = Object.getPrototypeOf(new THREE.DirectionalLight().shadow).constructor;
class FromAbove extends Base { // the picture from above, drawn like a shadow map: mirrored, because three draws the far side of things into those
  constructor() { const cam = new THREE.OrthographicCamera(REACH, -REACH, REACH, -REACH, 0, TALL); super(); this.camera = cam; /* the constructor of three takes no camera: handed to it, this view was 10 m wide and the shade jumped */ cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = false; this.mapSize.set(MAP, MAP); this.right = new V3(1, 0, 0); this.up = new V3(0, 0, -1); this.dir = new V3(0, 1, 0); this.now = { i: 1, half: REACH, least: 0.8, u: 0, v: 0, w: 0 };
    const t = new THREE.DepthTexture(MAP, MAP, THREE.UnsignedShortType); this.map = this.sheet = new THREE.WebGLRenderTarget(MAP, MAP, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: t }); this.sieve = new Sieve(this); }
  aim(x, y, z) { const q = this.now, M = this.camera.matrixWorld; q.u = x; q.v = -z; q.w = y + TALL / 2 - 700; M.makeBasis(this.right, this.up, this.dir).setPosition(x, y + TALL / 2, z); this.camera.matrixWorldInverse.copy(M).invert(); }
  updateMatrices() {}
  getFrustum() { return this.sieve; }
}
export class Probes {
  constructor() { this.n = 0; this.x = this.z = 1e9; this.top = null; }
  // once before each picture; draws only when the camera has gone 12 m further, or now and then for what has been built meanwhile
  update(renderer, world, camera, on) {
    if (!on || !renderer.shadowMap.enabled) { BOX[3] = 0; return; } const p = camera.position, step = CELL * 4, f = this.f ||= new V3(); camera.getWorldDirection(f); MID[0] = p.x + f.x * 40; MID[1] = p.z + f.z * 40; const x = Math.round(MID[0] / step) * step, z = Math.round(MID[1] / step) * step;
    if (this.seen) this.look(renderer); this.tint(world); if (this.asked) return; if (x === this.x && z === this.z && ++this.n < 45) return; this.n = 0; this.x = x; this.z = z;
    const V = this.top ||= new FromAbove(), Q = this.quad ||= new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { uDepth: { value: V.sheet.depthTexture }, uFrame: { value: new THREE.Vector4() } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FIELD, depthTest: false, depthWrite: false })), y = world.sky.railY ?? p.y;
    V.aim(x, y, z); Q.material.uniforms.uFrame.value.set(REACH, HALF, TALL / 2, TALL); this.asked = true; const to = CARD.to.value, was = to.clone(); // drawn together with the next shadow maps, read before the picture after that
    renderer.shadowMap.also = { shadow: V, scene: world.root, before: () => { was.copy(to); to.set(0.02, 1, 0.02).normalize(); }, after: () => { to.copy(was); this.asked = false; this.seen = [x, y, z]; } };
  }
  look(renderer) { const [x, y, z] = this.seen, old = renderer.getRenderTarget(); this.seen = null; renderer.setRenderTarget(sheet); this.quad.render(renderer); renderer.setRenderTarget(old); BOX[0] = x; BOX[1] = z; BOX[3] = 1; LIFT[3] = y; }
  // light thrown back into the shade by sunlit leaves, or by walls and paving in a town
  tint(world) {
    const s = world.sky, up = s.lift; if (!up) return; const town = world.townK ?? 0, k = 1 - town, G = s.greenK ?? 0.8;
    if (BOX[3]) BOX[3] = 1 - 0.72 * s.night; // after dark the eye finds light everywhere: shade never turns quite black
    LIFT[0] = up.r * (1 - 0.3 * k * G); LIFT[1] = up.g * (1 + 0.1 * k * G); LIFT[2] = up.b * (1 - 0.5 * k * G);
  }
  dispose() { BOX[3] = 0; this.asked = this.seen = null; if (this.top) { this.top.sheet.depthTexture.dispose(); this.top.sheet.dispose(); this.quad.material.dispose(); this.quad.dispose(); this.top = null; } }
}
