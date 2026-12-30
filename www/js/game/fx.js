// The light pass of High and Ultra. The scene is drawn once (multisampled, with depth); from that depth, at half resolution:
//   contact shadows    creases, eaves, the ground under trains and trees lose sky light: N8AO (vendor/n8ao, CC0 1.0). It works on our own
//                      depth and hands over its shadow alone; laying it over the picture stays here
//   volumetric fog     each line of sight is walked through the air; sunlight counts only where the shadow map says it arrives, so
//                      beams fall between trees, roofs and coaches; low mist drifts in banks; the headlight lights the air at night
// Both are smoothed along surfaces and laid over the picture before bloom and the film curve.
import { THREE, lerp, clamp, smooth } from '../lib/util.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { N8AOPass } from 'n8ao';
import { SHADE, SHADE_GLSL, none } from '../world/shadows.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMMON = `precision highp float; precision highp sampler2D; varying vec2 vUv; uniform sampler2D tDepth; uniform vec4 uProj; // x, y: scale of view position; z, w: depth to distance
float dist(float d) { return uProj.w / (d - uProj.z); } // metres in front of the camera
// a half-size pixel's middle is the corner of four full ones: always take the same one of them, and its own middle, or flat ground gets stripes
ivec2 texel(vec2 uv) { ivec2 n = textureSize(tDepth, 0); return clamp(ivec2(floor(uv * vec2(n) + 0.02)), ivec2(0), n - 1); }
float depthAt(vec2 uv) { return texelFetch(tDepth, texel(uv), 0).r; }
vec3 viewPos(vec2 uv) { ivec2 q = texel(uv); float z = dist(texelFetch(tDepth, q, 0).r); return vec3(((vec2(q) + 0.5) / vec2(textureSize(tDepth, 0)) * 2.0 - 1.0) * uProj.xy * z, -z); }\n`;
const LIGHT = COMMON + `
` + SHADE_GLSL + `
uniform vec2 uTexel; uniform mat4 uCam, uSunM; uniform highp sampler2DShadow uShadow; uniform float uHasShadow, uTime, uG, uAir, uMist, uFloor, uHead, uSunK; uniform vec3 uSunDir, uHeadPos, uHeadDir; uniform vec4 uProjC;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float lit(vec3 w) { vec3 c = (uSunM * vec4(w, 1.0)).xyz; c.z -= 0.0002; return shadeQuick(uShadow, c); }
void main() {
  float d0 = depthAt(vUv), z = dist(d0); bool sky = d0 >= 0.99999; vec3 P = viewPos(vUv); float jit = ign(gl_FragCoord.xy);
  // walk through the air, steps closer together near the camera
  vec3 org = uCam[3].xyz, dir = (uCam * vec4(P / z, 0.0)).xyz; float dl = length(dir), end = min(sky ? 1e5 : z * dl, MAXD), beam = 0.0, mist = 0.0, head = 0.0; dir /= dl;
  float mu = dot(dir, uSunDir), hg = (1.0 - uG * uG) / pow(max(1.0 + uG * uG - 2.0 * uG * mu, 1e-3), 1.5), ph = 0.08 + 0.1 * hg, pt = 0.0;
  for (int i = 0; i < FOG_N; i++) {
    float t = pow((float(i) + jit) / float(FOG_N), 1.6) * end, dt = t - pt; pt = t; vec3 w = org + dir * t; float h = w.y - uFloor;
    float bank = 0.0; if (uMist > 0.0) { float n = noise(vec3(w.xz * 0.035 + uTime * vec2(0.06, 0.02), h * 0.12)); bank = uMist * exp(-max(h, 0.0) / (2.2 + 5.0 * n)) * smoothstep(0.28, 0.72, n); }
    float den = uAir * exp(-max(h, 0.0) / 45.0) + bank, li = uHasShadow > 0.5 ? lit(w) : 1.0; beam += den * dt * li; mist += bank * dt;
    if (uHead > 0.0) { vec3 hv = w - uHeadPos; float hd = length(hv), c = dot(hv / max(hd, 0.01), uHeadDir); head += (min(den, 0.0045) + 0.0022) * dt * (0.12 * smoothstep(0.955, 0.995, c) + 0.88 * smoothstep(0.988, 0.9994, c)) * smoothstep(0.0, 3.0, hd) / (1.0 + hd * hd * 0.0009); }
  }
  /* contact shadows: from a sunlit point a short way towards the sun through the picture itself. Finds what is too fine for the shadow map: a stone, a sleeper, a pipe under a coach */
  float touch = 0.0;
  #ifdef TOUCH
  if (uSunK > 0.02 && !sky && z < 46.0) {
    vec3 L = transpose(mat3(uCam)) * uSunDir, ex = viewPos(vUv + vec2(uTexel.x, 0.0)) - P, ex2 = P - viewPos(vUv - vec2(uTexel.x, 0.0)), ey = viewPos(vUv + vec2(0.0, uTexel.y)) - P, ey2 = P - viewPos(vUv - vec2(0.0, uTexel.y));
    vec3 N = normalize(cross(abs(ex.z) < abs(ex2.z) ? ex : ex2, abs(ey.z) < abs(ey2.z) ? ey : ey2)); float nl = dot(N, L), far = smoothstep(46.0, 28.0, z);
    if (nl > 0.03) { float len = mix(0.35, 1.1, smoothstep(4.0, 30.0, z)), px = z * uTexel.y / uProjC.y * 2.0; vec3 o = P + N * (0.012 + px * 0.7); float hit = 0.0;
      for (int i = 0; i < 8; i++) { float s = (float(i) + 0.35 + 0.65 * jit) / 8.0; vec3 q = o + L * (len * s * s + px * 1.4 * float(i)); vec2 u = q.xy / (-q.z) * uProjC.xy * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break; float b = -q.z - dist(depthAt(u)); if (b > 0.008 + px * 0.5 && b < 0.3 + len * 0.6) { hit = 1.0 - 0.6 * s; break; } }
      if (hit > 0.0) touch = hit * far * smoothstep(0.03, 0.2, nl) * (uHasShadow > 0.5 ? lit(org + (uCam * vec4(P, 0.0)).xyz + (uCam * vec4(N, 0.0)).xyz * 0.05) : 1.0); }
  }
  #endif
  gl_FragColor = vec4(1.0 - touch * uSunK, min(beam * ph, 8.0), min(mist, 6.0), min(head, 8.0));
}`;
const BLUR = COMMON + `uniform sampler2D tL; uniform vec2 uTexel; void main() { float z = dist(depthAt(vUv)), wt = 0.0; vec4 s = vec4(0.0);
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 uv = vUv + (vec2(float(x), float(y)) - 0.5) * uTexel; float zz = dist(depthAt(uv)), w = 1.0 / (0.02 + abs(zz - z) / (0.05 * z + 0.02)); s += texture2D(tL, uv) * w; wt += w; } gl_FragColor = s / wt; }`;
const MIX = COMMON + `uniform sampler2D tScene, tL, tAO; uniform vec2 uTexel; uniform vec3 uSunCol, uFog, uHeadCol; uniform float uAO, uSunK, uHasShadow; uniform mat4 uCam, uSunM; uniform highp sampler2DShadow uShadow;
` + SHADE_GLSL + `
void main() {
  vec4 c = texture2D(tScene, vUv); float z = dist(depthAt(vUv)); vec2 p = vUv / uTexel - 0.5, f = fract(p), b = (floor(p) + 0.5) * uTexel; vec4 L = vec4(0.0); float wt = 0.0, touch = 0.0;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)), uv = b + o * uTexel, w2 = mix(1.0 - f, f, o); float zz = dist(depthAt(uv)), w = (w2.x * w2.y + 0.01) / (0.02 + abs(zz - z) / (0.04 * z + 0.02)); vec4 q = texture2D(tL, uv); touch += q.r * w; L += vec4(texture2D(tAO, uv).r, q.gba) * w; wt += w; } L /= wt; touch /= wt;
  /* a crease loses light of the sky, not of the sun: where the sun shines in, most of the light stays and no dark outline is drawn */
  float sun = 0.0; if (uSunK > 0.02 && z < 130.0) { if (uHasShadow > 0.5) { vec3 c3 = (uSunM * (uCam * vec4(viewPos(vUv) * 0.998, 1.0))).xyz; c3.z -= 0.0001; sun = shadeQuick(uShadow, c3) * uSunK; } else sun = uSunK * 0.5; }
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), ao = mix(1.0, 0.25 + 0.75 * pow(clamp(L.r, 0.0, 1.0), AO_POW), uAO * (1.0 - smoothstep(60.0, 130.0, z)) * (1.0 - 0.75 * smoothstep(0.5, 2.5, lum)) * (1.0 - 0.8 * sun)) * touch; vec3 col = c.rgb * mix(vec3(ao), vec3(1.0), 0.06 * vec3(1.6, 1.0, 0.7) * (1.0 - ao)); // light left in a crease has bounced and is warmer
  col = mix(col, uFog, 1.0 - exp(-L.b)); col += uSunCol * L.g + uHeadCol * L.a; gl_FragColor = vec4(col, c.a);
}`;

export class LightPass extends Pass {
  // ao: contact shadows on; aoN, fogN: samples; maxD: how far the walk through the air goes, in metres
  constructor(scene, camera, { samples = 4, ao: shade = true, aoN = 10, fogN = 9, maxD = 120 } = {}) {
    super(); Object.assign(this, { scene, camera }); this.needsSwap = false; this.fog = true; this.aoK = shade ? 1 : 0;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1) });
    const half = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }); this.a = half(); this.b = half();
    const depth = { value: this.rt.depthTexture }, proj = { value: new THREE.Vector4() }, texel = { value: new THREE.Vector2() }, ao = { value: 1 };
    const mk = (frag, uniforms, defines) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: { tDepth: depth, uProj: proj, uTexel: texel, uAO: ao, ...uniforms }, defines: defines || {}, depthTest: false, depthWrite: false }));
    this.u = { uCam: { value: new THREE.Matrix4() }, uSunM: { value: new THREE.Matrix4() }, uShadow: { value: null }, uHasShadow: { value: 0 }, shadeMid: SHADE.mid, shadeFar: SHADE.far, shadeHow: SHADE.how, uTime: { value: 0 }, uG: { value: 0.72 }, uAir: { value: 0 }, uMist: { value: 0 }, uFloor: { value: 0 }, uHead: { value: 0 }, uSunK: { value: 0 }, uProjC: { value: new THREE.Vector4() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(1, 0, 0) } };
    this.m = { uSunCol: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uHeadCol: { value: new THREE.Color(1, 0.92, 0.76) } }; this.ao = ao; this.proj = proj; this.texel = texel;
    this.n8 = null; this.white = { value: null };
    if (shade) { const n = this.n8 = new N8AOPass(scene, camera, 1, 1), q = n.configuration; n.autoDetectTransparency = false; q.transparencyAware = false; q.autoRenderBeauty = false; q.gammaCorrection = false; n.beautyRenderTarget.dispose(); n.beautyRenderTarget = this.rt; n.effectCompositerQuad.render = () => {}; // only its shadow is wanted, not its finished picture
      q.halfRes = true; q.aoRadius = 2.2; q.distanceFalloff = 1; q.aoSamples = aoN; q.denoiseSamples = 4; q.denoiseRadius = 12; q.denoiseIterations = 2; }
    this.light = mk(LIGHT, this.u, { FOG_N: fogN, MAXD: maxD.toFixed(1), ...(shade ? { TOUCH: 1 } : {}) }); this.blur = mk(BLUR, { tL: { value: this.a.texture } }); this.mix = mk(MIX, { tScene: { value: this.rt.texture }, tL: { value: this.b.texture }, tAO: this.white, uCam: this.u.uCam, uSunM: this.u.uSunM, uShadow: this.u.uShadow, uHasShadow: this.u.uHasShadow, uSunK: this.u.uSunK, shadeMid: SHADE.mid, shadeFar: SHADE.far, shadeHow: SHADE.how, ...this.m }, { AO_POW: '3.1' });
  }
  setSize(w, h) { this.rt.setSize(w, h); if (this.n8) this.n8.setSize(w, h); const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1); this.a.setSize(W, H); this.b.setSize(W, H); this.texel.value.set(1 / W, 1 / H); }
  // air of the moment: sky (sun, weather, hour), the player's train (headlight), floor = height of the ground here
  tune(sky, train, floor, t, deep = 0) { // deep: how far inside a tunnel (0..1), where neither sun nor mist gets in
    this.deep = this.deep == null ? deep : this.deep + (deep - this.deep) * 0.12;
    const u = this.u, w = sky.weatherId || 'clear', night = sky.night, sh = sky.sun.shadow, region = sky.region || '', plains = /punjab|gangetic|bengal|assam|coalbelt|kerala|konkan/.test(region) ? 1 : 0.5;
    const morning = sky.morning || 0, dusk = sky.evening || 0, wet = { rain: 0.5, monsoon: 0.6, storm: 0.5, fog: 1, cloudy: 0.12, snow: 0.3 }[w] || 0;
    u.uTime.value = t % 3600; u.uSunDir.value.copy(sky.lightDir || sky.uni.sunDir.value); u.uFloor.value += (floor - u.uFloor.value) * (Math.abs(floor - u.uFloor.value) > 30 ? 1 : 0.05);
    u.uAir.value = 0.0021 * (0.16 + 0.36 * morning + 0.5 * dusk + 1.5 * wet); u.uMist.value = (0.0035 * morning * plains + 0.016 * wet + 0.004 * night * plains) * (w === 'clear' || wet ? 1 : 0.6); const open = 1 - 0.92 * this.deep; u.uAir.value *= open; u.uMist.value *= open;
    this.m.uSunCol.value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * lerp(0.3, 0.42, clamp(morning + dusk, 0, 1)) * (1 - 0.5 * wet)); this.m.uFog.value.copy(this.scene.fog ? this.scene.fog.color : sky.sun.color);
    { const e = sky.sun.intensity * 0.32 * clamp((sky.lightDir || sky.uni.sunDir.value).y * 2.5 + 0.2, 0.2, 1), a = sky.hemi.intensity * 0.62 + this.scene.environmentIntensity * 0.35; u.uSunK.value = (1 - this.deep) * e / (e + a); } // share of the sun in the light of a sunlit place
    this.sh = sky.sun.castShadow ? sh : null;
    const b = train && train.beam; u.uHead.value = b && b.intensity > 1 ? 1 : 0; if (u.uHead.value) { b.getWorldPosition(u.uHeadPos.value); b.target.getWorldPosition(u.uHeadDir.value).sub(u.uHeadPos.value).normalize(); this.headK = b.intensity * 0.075; }
  }
  render(renderer, writeBuffer, readBuffer) {
    const c = this.camera, p = c.projectionMatrix.elements; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c);
    { const sh = this.sh, on = sh && sh.sheet && sh.map && renderer.shadowMap.enabled; this.u.uHasShadow.value = on ? 1 : 0; this.u.uShadow.value = on ? sh.map.texture : none().texture; if (on) this.u.uSunM.value.copy(sh.matrix); }
    // depth d in 0..1 -> distance = B / (d - A)
    if (this.u.uHead.value) { const e = c.matrixWorld.elements, q = this.u.uHeadPos.value, d = Math.hypot(e[12] - q.x, e[13] - q.y, e[14] - q.z); this.m.uHeadCol.value.setRGB(1, 0.92, 0.76).multiplyScalar(this.headK * lerp(0.1, 1, clamp((d - 4) / 8, 0, 1))); } // from the driver's seat one looks along the beam: the lit air must not hide the track
    const n = c.near, f = c.far; this.proj.value.set(1 / p[0], 1 / p[5], f / (f - n), -f * n / (f - n)); this.u.uProjC.value.set(p[0], p[5], 0, 0); this.u.uCam.value.copy(c.matrixWorld); this.ao.value = this.aoK; if (!this.fog) this.u.uAir.value = this.u.uMist.value = this.u.uHead.value = 0;
    if (this.n8) { if (this.floats == null) { this.floats = renderer.extensions.has('EXT_color_buffer_float'); if (!this.floats) { this.n8.configuration.aoSamples = 8; this.n8.configuration.halfRes = false; } } // its small depth needs float buffers; without them it reads the full one
      this.n8.render(renderer, null, null); this.white.value = this.n8.writeTargetInternal.texture; }
    renderer.setRenderTarget(this.a); this.light.render(renderer); renderer.setRenderTarget(this.b); this.blur.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.mix.render(renderer);
  }
  dispose() { this.rt.dispose(); this.a.dispose(); this.b.dispose(); if (this.n8) { const n = this.n8; for (const t of [n.writeTargetInternal, n.readTargetInternal, n.accumulationRenderTarget, n.depthDownsampleTarget, n.bluenoise, n.effectShaderQuad.material, n.standardDenoiseMaterial, n.standardCompositerMaterial, n.accumulationQuad.material, n.depthDownsampleQuad && n.depthDownsampleQuad.material]) if (t) t.dispose(); n.depthMipAtlas.releaseTarget(); this.n8 = null; } // the library has no clean-up of its own
    for (const q of [this.light, this.blur, this.mix]) { q.material.dispose(); q.dispose(); } }
}
