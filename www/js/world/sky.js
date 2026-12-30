// Sky dome (gradient, sun, drifting fbm clouds, stars), day/night lighting, weather (fog, rain,
// thunderstorm lightning) and the adhesion/visibility factors that weather feeds into physics.
import './look.js';
import { LAMPS } from './surface.js';
import { solarPosition } from '../data/geo.js';
import { THREE, V3, lerp, clamp, smooth, rng } from '../lib/util.js';

// Height-aware exponential fog for every built-in material: haze settles in low ground and thins with
// altitude above the viewer, so ridges and mountain tops stand out of the valley haze.
// AIR: what else the fog must know of the place, the same for all materials (an array is handed on, not copied, when three makes a material).
// [0] height of the railway, [1] how much valley fog there is (0 = none), [4..7] a point of the line here and its direction (x, z).
// Valley fog lies on everything far off that is lower than the railway, and closes before the strip of land of the invented lines ends, 620 m
// to each side: land, trees and houses go into it together, so no tree floats and no edge of the land is seen.
export const AIR = new Float32Array(8);
if (!THREE.ShaderChunk.__irFog) {
  THREE.ShaderChunk.__irFog = true;
  const land = { value: AIR.subarray(0, 4) }, line = { value: AIR.subarray(4, 8) }; for (const u of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((l) => l.uniforms)]) if (u && u.fogColor) { u.fogLand = land; u.fogLine = line; }
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld; uniform vec4 fogLand, fogLine;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogH = clamp(exp(-max(0.0, vFogWorld.y - cameraPosition.y + 25.0) / 140.0), 0.35, 1.0);
    float fd = fogDensity * fogH;
    float fogA = fd * fd * vFogDepth * vFogDepth;
    if (fogLand.y > 0.0) { float dn = fogLand.x - vFogWorld.y, off = abs((vFogWorld.x - fogLine.x) * fogLine.w - (vFogWorld.z - fogLine.y) * fogLine.z);
      fogA += fogA * fogA * fogA * 0.3 + fogLand.y * (3.4 * smoothstep(12.0, 120.0, dn) * smoothstep(110.0, 460.0, vFogDepth) + 5.0 * smoothstep(400.0, 600.0, off) * smoothstep(200.0, 420.0, vFogDepth) * smoothstep(-45.0, 15.0, dn) + 4.0 * smoothstep(612.0, 700.0, off) * smoothstep(200.0, 420.0, vFogDepth)); }
    float fogFactor = 1.0 - exp(-fogA);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 fogC = fogColor; /* without effects (Low, Medium) three draws straight to the screen, gives the fog colour ready for it and lays it on last, past the film curve: taken back and led through the curve like the sky, or fogged land has another colour than the air behind it */
  #ifdef TONE_MAPPING
    fogC = mix(pow((fogC + 0.055) / 1.055, vec3(2.4)), fogC / 12.92, vec3(lessThanEqual(fogC, vec3(0.04045)))); fogC = linearToOutputTexel(vec4(toneMapping(fogC), 1.0)).rgb;
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor);
#endif`;
}
// Physically based sky: Preetham-style single scattering (Rayleigh + Mie with turbidity) for the blue dome,
// the sun disc and the warm horizon at dawn/dusk; a two-octave cloud deck lit from the sun with self-shadowing;
// stars and a moon glow at night. The same function runs on the CPU to colour the fog, the sunlight and the
// hemisphere light, so terrain haze always matches the sky behind it.
const vert = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const SKY_GLSL = `
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
vec3 skyScatter(vec3 dir, vec3 sd, float turb, float ray, float mie, float mieG, out vec3 Fex) {
  float sunE = 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(clamp(sd.y, -1.0, 1.0))) / 1.5)));
  vec3 bR = totalRayleigh * ray, bM = 0.434 * (0.2 * turb) * 10E-18 * MieConst * mie;
  float za = acos(max(0.0, dir.y)), inv = 1.0 / (cos(za) + 0.15 * pow(93.885 - za * 57.29578, -1.253));
  Fex = exp(-(bR * 8.4E3 * inv + bM * 1.25E3 * inv));
  float ct = dot(dir, sd), rP = 0.0596831 * (1.0 + pow(ct * 0.5 + 0.5, 2.0)), g2 = mieG * mieG, mP = 0.0795775 * (1.0 - g2) / pow(1.0 - 2.0 * mieG * ct + g2, 1.5);
  vec3 bt = (bR * rP + bM * mP) / (bR + bM);
  vec3 Lin = pow(sunE * bt * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(sunE * bt * Fex, vec3(0.5)), clamp(pow(1.0 - sd.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex + sunE * 19000.0 * Fex * smoothstep(0.99995, 0.99997, ct);
  return pow((Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075), vec3(1.0 / 1.5));
}`;
const frag = `varying vec3 vDir; uniform vec3 sunDir, cSun; uniform float cloud, time, night, dark, flash, envMode, turb, ray, mie, mieG, gain, dust, cScale, deck, deckScale, rough, veil, shower, pale; uniform vec3 cGround, cOver, cNight, cHor, deckHi, deckLo, bolt;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm3(vec2 p){ return 0.571*noise(p) + 0.286*noise(p*2.03+vec2(1.7,9.2)) + 0.143*noise(p*4.12+vec2(5.1,27.9)); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
` + SKY_GLSL + `
void main(){
  vec3 d = normalize(vDir), dU = vec3(d.x, max(d.y, 0.0), d.z), Fex;
  vec3 col = skyScatter(normalize(dU + vec3(0.0, 0.02, 0.0)), sunDir, turb, ray, mie, mieG, Fex) * gain;
  col = mix(col, dot(col, vec3(0.25, 0.55, 0.2)) * vec3(0.97, 1.0, 1.035), pale); // thin high haze: the sky over India is seldom deep blue
  // dusty / hazy low air: a warm-grey band hugging the horizon
  col = mix(col, cOver * 1.05, dust * (1.0 - smoothstep(0.0, 0.18, d.y)) * 0.55);
  // overcast weather greys the whole dome
  col = mix(col, cOver, dark * 0.85);
  float sd = max(dot(d, sunDir), 0.0);
  // night: deep blue dome, stars, a soft moon glow
  vec3 moonD = normalize(vec3(-0.45, 0.6, 0.5));
  vec3 nc = mix(cNight * 1.6, cNight * 0.6, pow(max(d.y, 0.0), 0.5)) + vec3(0.5, 0.55, 0.65) * pow(max(dot(d, moonD), 0.0), 60.0) * 0.4 + vec3(0.9) * smoothstep(0.9995, 0.9997, dot(d, moonD));
  if (night > 0.0) { vec2 sp = d.xz / (d.y + 0.35) * 160.0; float st = step(0.9965, hash(floor(sp))) * (0.6 + 0.4 * hash(floor(sp) + 3.0)); nc += st * max(d.y, 0.0) * (1.0 - cloud) * 1.3; }
  col = mix(col, nc, night);
  if (d.y > 0.0) {
    // billowing cumulus: a warped low-frequency mass gives each cloud its body, finer noise frays the edges
    if (deck < 0.97) {
    vec2 cp = d.xz / (d.y + 0.16) * cScale + vec2(time * 0.008, time * 0.003);
    cp += 0.34 * vec2(noise(cp * 1.4 + 3.1), noise(cp * 1.4 + 9.7));
    float lo = fbm3(cp * 1.55), base = lo + 0.13 * (noise(cp * 13.0) - 0.5) + 0.07 * (noise(cp * 27.0) - 0.5);
    float cov = 0.68 - 0.5 * cloud, c = smoothstep(cov, cov + mix(0.13, 0.24, cloud), base);
    // light march toward the sun: thicker cloud in that direction means a darker underside
    vec2 sp = normalize(sunDir.xz + 1e-4) * 0.13;
    float b2 = fbm3((cp + sp) * 1.55), body = smoothstep(cov, cov + 0.34, base), shade = clamp(1.12 - (b2 - lo) * 2.6 - body * 0.5, 0.3, 1.2);
    // high thin cirrus streaks above them
    float ci = smoothstep(0.42, 0.85, fbm3(vec2(cp.x * 0.7 + cp.y * 0.5, cp.y * 3.2 - cp.x * 0.6) + 17.0)) * 0.4 * (1.0 - dark) * (1.0 - night * 0.8);
    col = mix(col, col * 0.55 + cSun * 0.42 * (1.0 - night), ci * smoothstep(0.05, 0.3, d.y));
    vec3 lit = cSun * (1.0 - night) * shade * mix(1.0, 0.45, dark), amb = mix(col, cOver, 0.5) * 0.9 + vec3(0.06);
    vec3 cc = amb * 0.55 + lit * 0.75;
    cc += cSun * pow(sd, 8.0) * 0.6 * (1.0 - c) * (1.0 - night); // silver lining
    cc = mix(cc, cNight * 1.3 + vec3(0.02), night * 0.92);
    col = mix(col, cc, c * smoothstep(0.0, 0.1, d.y) * (1.0 - 0.6 * smoothstep(0.03, 0.0, d.y)));
    }
    if (deck > 0.01) { // closed layer of cloud: long rolls and darker bellies, torn scud below it when the weather is rough
      vec2 q = d.xz / (d.y + 0.2) * deckScale + vec2(time * 0.011, time * 0.004); q += 0.5 * vec2(noise(q * 0.8 + 4.1), noise(q * 0.8 + 11.3));
      float n = fbm(vec2(q.x * 0.8 + q.y * 0.3, q.y * 1.5 - q.x * 0.35)), n2 = fbm3(q * 2.7 + 31.0), ridge = 1.0 - abs(2.0 * fbm3(q * 1.5 + 57.0) - 1.0);
      float t = smoothstep(0.3, 0.72, n + (n2 - 0.5) * 0.35 * (0.4 + rough)); t = mix(t, t * (0.45 + 0.75 * ridge), rough);
      vec3 dc = mix(deckLo, deckHi, t); dc += cSun * pow(sd, 5.0) * 0.16 * (1.0 - dark) * (1.0 - night); // where the sun stands behind it
      float scud = smoothstep(0.56, 0.74, fbm3(q * 1.9 + vec2(time * 0.02, 0.0) + 83.0)) * rough; dc = mix(dc, deckLo * 0.75, scud * 0.7);
      dc = mix(dc, cNight * (0.3 + 1.6 * t), night * 0.97);
      dc += vec3(0.8, 0.85, 1.0) * flash * 2.2 * pow(max(dot(d, bolt), 0.0), 9.0) * (0.35 + t); // lightning inside the cloud
      col = mix(col, dc, deck * smoothstep(-0.02, 0.05, d.y));
    }
    if (shower > 0.0) { // curtains of rain hanging from the cloud in the distance
      float az = atan(d.z, d.x), cu = smoothstep(0.42, 0.8, noise(vec2(az * 3.0 + time * 0.01, 2.0)) * 0.7 + noise(vec2(az * 17.0 + d.y * 5.0, 9.0)) * 0.3);
      col = mix(col, mix(cHor, deckLo, 0.55), cu * shower * (1.0 - smoothstep(0.1, 0.42, d.y)) * (1.0 - night * 0.8)); }
    // haze and fog: the sky goes over into the colour of the distance, and in thick fog only a pale disc of the sun is left
    float vl = veil * (1.0 - 0.45 * smoothstep(0.0, 0.9, d.y) * (1.0 - veil)); vl = max(vl, clamp(veil * 1.6, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.16, d.y)));
    vec3 fogc = cHor * (1.0 + 0.16 * d.y) + cSun * (1.0 - night) * (0.10 * pow(sd, 6.0) + 0.35 * smoothstep(0.9988, 0.9993, sd)) * veil; col = mix(col, fogc, vl);
  } else col = mix(mix(col, cHor, (1.0 - envMode) * smoothstep(0.0, -0.07, d.y)), cGround, envMode * smoothstep(0.0, -0.2, d.y)); // below the horizon the same colour as the fog
  col += vec3(0.75, 0.8, 1.0) * flash * 0.45 * smoothstep(-0.02, 0.06, d.y); // lightning lights the sky, not the valley below the horizon
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// CPU twin of skyScatter for fog / light colours
function skyCPU(dir, sd, turb, ray, mie, mieG) {
  const TR = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5], MC = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(clamp(sd.y, -1, 1))) / 1.5)));
  const za = Math.acos(Math.max(0, dir.y)), inv = 1 / (Math.cos(za) + 0.15 * Math.pow(93.885 - za * 57.29578, -1.253));
  const ct = dir.dot(sd), rP = 0.0596831 * (1 + (ct * 0.5 + 0.5) ** 2), g2 = mieG * mieG, mP = (0.0795775 * (1 - g2)) / Math.pow(1 - 2 * mieG * ct + g2, 1.5), sf = clamp((1 - sd.y) ** 5, 0, 1);
  const col = [], fex = [];
  for (let i = 0; i < 3; i++) {
    const bR = TR[i] * ray, bM = 0.434 * 0.2 * turb * 10e-18 * MC[i] * mie, F = Math.exp(-(bR * 8.4e3 * inv + bM * 1.25e3 * inv)), bt = (bR * rP + bM * mP) / (bR + bM);
    let Lin = Math.pow(sunE * bt * (1 - F), 1.5); Lin *= lerp(1, Math.pow(sunE * bt * F, 0.5), sf);
    col.push(Math.pow((Lin + 0.1 * F) * 0.04 + [0, 0.0003, 0.00075][i], 1 / 1.5)); fex.push(F);
  }
  return { col: new THREE.Color(col[0], col[1], col[2]), fex: new THREE.Color(fex[0], fex[1], fex[2]) };
}
export const WEATHER = {
  // the look of the sky: scale of the heaps, deck = closed cloud layer (hi/lo: its light and dark parts against the overcast
  // colour, blue: cold tint), rough = torn and turbulent, veil = fog over the sky, wind = how fast it drives, amb = daylight left
  clear: { name: 'Clear', cloud: 0.3, scale: 1.75, deck: 0, veil: 0, wind: 1, amb: 1, fog: 1.0, rain: 0, snow: 0, light: 1, adhesion: 1, dark: 0 },
  cloudy: { name: 'Cloudy', cloud: 0.72, scale: 1.15, deck: 0.62, hi: 1.55, lo: 0.8, blue: 0.1, deckScale: 1.0, rough: 0.15, veil: 0.1, wind: 1.4, amb: 1, fog: 1.4, rain: 0, snow: 0, light: 0.65, adhesion: 1, dark: 0.35 },
  rain: { name: 'Light rain', cloud: 0.9, scale: 1.1, deck: 1, hi: 1.25, lo: 0.5, blue: 0.25, deckScale: 0.85, rough: 0.35, veil: 0.12, shower: 0.45, wind: 2, amb: 0.92, fog: 2.2, rain: 0.45, snow: 0, light: 0.45, adhesion: 0.8, dark: 0.6 },
  snow: { name: 'Light snowfall', cloud: 0.9, scale: 1.1, deck: 1, hi: 1.85, lo: 1.15, blue: 0.15, deckScale: 0.6, rough: 0, veil: 0.25, wind: 0.8, amb: 1.1, fog: 1.9, rain: 0, snow: 0.65, light: 0.62, adhesion: 0.78, dark: 0.38 },
  monsoon: { name: 'Monsoon', cloud: 1, scale: 1, deck: 1, hi: 1.0, lo: 0.28, blue: 0.5, deckScale: 0.8, rough: 0.7, veil: 0.14, shower: 0.85, wind: 3.2, amb: 0.8, fog: 3.2, rain: 1, snow: 0, light: 0.35, adhesion: 0.7, dark: 0.8 },
  fog: { name: 'Dense fog', cloud: 0.3, scale: 1.2, deck: 0, veil: 0.97, wind: 0.5, amb: 1, fog: 9, rain: 0, snow: 0, light: 0.5, adhesion: 0.9, dark: 0.4 },
  storm: { name: 'Thunderstorm', cloud: 1, scale: 1, deck: 1, hi: 0.7, lo: 0.13, blue: 0.6, deckScale: 0.62, rough: 1, veil: 0.12, shower: 1, wind: 4.5, amb: 0.58, fog: 3.6, rain: 1, snow: 0, light: 0.25, adhesion: 0.68, dark: 0.95, lightning: true },
};
const LAMP = new THREE.Color(1, 0.88, 0.68), LAMP_LOW = new THREE.Color(0.34, 0.29, 0.23);
export const TIMES = { sunrise: 6.3, morning: 9, afternoon: 14, sunset: 18.1, night: 22 };
// shadows fade out towards the edge of the shadow map, so they grow in softly ahead of the train instead of appearing
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('return shadow;', 'vec2 rim = abs(shadowCoord.xy * 2.0 - 1.0); return mix(shadow, 1.0, smoothstep(0.7, 0.98, max(rim.x, rim.y)));');
export class SkySystem {
  constructor(scene, renderer, region) {
    this.scene = scene; this.renderer = renderer; this.region = region;
    this.uni = { sunDir: { value: new V3(0, 1, 0) }, cSun: { value: new THREE.Color(1, 0.9, 0.7) }, turb: { value: 6 }, ray: { value: 2 }, mie: { value: 0.005 }, mieG: { value: 0.8 }, gain: { value: 0.6 }, dust: { value: 0 }, cOver: { value: new THREE.Color(0.6, 0.62, 0.64) }, cNight: { value: new THREE.Color(0.01, 0.015, 0.03) }, cloud: { value: 0.3 }, pale: { value: 0 }, time: { value: 0 }, night: { value: 0 }, dark: { value: 0 }, flash: { value: 0 }, envMode: { value: 0 }, cGround: { value: new THREE.Color(0.3, 0.32, 0.25) }, cHor: { value: new THREE.Color(0.7, 0.75, 0.8) }, deckHi: { value: new THREE.Color(0.7, 0.7, 0.7) }, deckLo: { value: new THREE.Color(0.4, 0.4, 0.4) }, bolt: { value: new V3(1, 0.3, 0).normalize() }, cScale: { value: 1.5 }, deck: { value: 0 }, deckScale: { value: 1 }, rough: { value: 0 }, veil: { value: 0 }, shower: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uni, side: THREE.BackSide, depthWrite: false }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    // a second dome, rendered into a prefiltered environment map whenever time or weather changes:
    // gives every PBR surface sky-coloured ambient light and reflections
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null;
    this.hemi = new THREE.HemisphereLight(0xeef3ff, 0x8a8577, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff3e2, 2.6); this.sun.castShadow = true;
    const sz = renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
    this.shadowHalf = 85; this.shadowSize = sz;
    this.sun.shadow.mapSize.set(sz, sz); Object.assign(this.sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 420 });
    this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = 0.035;
    scene.add(this.sun, this.sun.target);
    scene.fog = new THREE.FogExp2(0xdde1e4, 0.0012);
    // rain streaks around the camera
    const N = 5000, pos = new Float32Array(N * 6); const r = rng(3);
    this.drops = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.drops[i * 3] = (r() - 0.5) * 90; this.drops[i * 3 + 1] = r() * 45; this.drops[i * 3 + 2] = (r() - 0.5) * 90; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaabbc8, transparent: true, opacity: 0.36, depthWrite:false }));
    this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    // soft drifting 3D snowflakes around the camera for Light snowfall weather
    const SN = 3200, spos = new Float32Array(SN * 3);
    this.flakes = new Float32Array(SN * 3);
    for (let i = 0; i < SN; i++) { this.flakes[i * 3] = (r() - 0.5) * 90; this.flakes[i * 3 + 1] = r() * 42; this.flakes[i * 3 + 2] = (r() - 0.5) * 90; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    let snowTex = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = c.height = 64; const cx = c.getContext('2d');
      if (cx && typeof cx.createRadialGradient === 'function') {
        const gr = cx.createRadialGradient(32, 32, 2, 32, 32, 30);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(240,248,255,0.7)'); gr.addColorStop(1, 'rgba(240,248,255,0)');
        cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
      }
      snowTex = new THREE.CanvasTexture(c);
    }
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ map: snowTex, color: 0xf4f9ff, size: 0.28, transparent: true, opacity: 0.88, depthWrite: false, fog: true }));
    this.snow.frustumCulled = false; this.snow.visible = false; scene.add(this.snow);
    this.hours = 9; this.weather = WEATHER.clear; this.weatherId = 'clear'; this.flashT = 0; this.nextFlash = 5; this.t = 0;
    this.onThunder = null;
  }
  set(hours, weatherId) { this.hours = hours; this.weatherId = weatherId; this.weather = WEATHER[weatherId] || WEATHER.clear; this.apply(); }
  setShadowQuality(size, half) { this.shadowHalf = half; this.shadowSize = size; const sh = this.sun.shadow; Object.assign(sh.camera, { left: -half, right: half, top: half, bottom: -half }); sh.camera.updateProjectionMatrix(); if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); if (sh.map) { sh.map.dispose(); sh.map = null; } } }
  // tells the plants which square the shadow map covers; a new one when it has moved by some metres (NearSet keeps 7 m to spare)
  shadeBox(B) { if (!this.boxR) return; const c = this.sun.target.position; if (B.half !== this.shadowHalf || B.c.distanceToSquared(c) > 16 || B.r.dot(this.boxR) < 0.9995 || B.u.dot(this.boxU) < 0.9995) { B.half = this.shadowHalf; B.c.copy(c); B.r.copy(this.boxR); B.u.copy(this.boxU); B.n++; } }
  get isNight() { return this.night > 0.5; }
  apply() {
    const h = this.hours, w = this.weather;
    let elev, sd;
    if (this.geo) {
      // real sun: NOAA solar position for the route's latitude/longitude on today's date, rotated into the
      // world frame (the world is oriented so the line runs on its true compass bearing)
      const sp = solarPosition(this.geo.lat, this.geo.lon, this.geo.date, h), t = this.geo.theta;
      elev = clamp(sp.elev, -0.6, 1.25);
      const e = Math.cos(sp.elev) * Math.sin(sp.az), n = Math.cos(sp.elev) * Math.cos(sp.az);
      sd = new V3(e * Math.cos(t) + n * Math.sin(t), Math.sin(Math.max(sp.elev, -0.6)), e * Math.sin(t) - n * Math.cos(t)).normalize();
      this.solar = sp;
    } else {
      const el = Math.sin(((h - 6) / 12) * Math.PI) * 1.2, az = ((h - 6) / 12) * Math.PI;
      elev = clamp(el, -0.6, 1.15); sd = new V3(Math.cos(az) * Math.cos(elev), Math.sin(elev), -0.55 * Math.cos(elev)).normalize();
    }
    this.uni.sunDir.value.copy(sd);
    const day = smooth(-0.08, 0.25, elev), gold = 1 - smooth(0.05, 0.45, elev);
    this.night = 1 - smooth(-0.2, 0.02, elev);
    // atmosphere per region, weather and time: winter-morning haze on the plains, dust over the Thar,
    // clean air in the Ghats; haze is thickest after sunrise and thins towards noon
    const wid = this.weatherId, morning = smooth(5.8, 7.0, h) * (1 - smooth(7.5, 9.8, h));
    const R = {
      punjab: [4.2, 2.4, 0.005, 0.08], rajasthan: [6.5, 1.9, 0.008, 0.32], foothill: [3.2, 2.6, 0.0045, 0.04],
      ghats: [3.2, 2.6, 0.0045, 0.03], konkan: [3.6, 2.5, 0.005, 0.05], kerala: [3.5, 2.5, 0.0048, 0.04],
      coastal_tn: [4.1, 2.4, 0.0052, 0.09], coastal_ap: [3.9, 2.4, 0.005, 0.07], deccan: [4.5, 2.3, 0.0055, 0.14],
      bengal: [4.4, 2.3, 0.0054, 0.07], coalbelt: [6.8, 1.9, 0.0075, 0.28], assam: [3.1, 2.6, 0.0044, 0.03],
      himalaya: [2.4, 2.9, 0.0035, 0.02], gangetic: [4.8, 2.2, 0.0055, 0.12], grand: [3.9, 2.5, 0.005, 0.08],
    }[this.region] || [4.2, 2.4, 0.005, 0.08];
    let turb = R[0] + morning * 3.5, ray = R[1] - morning * 0.4, mie = R[2] * (1 + morning * 1.2), dust = R[3] + morning * 0.25;
    if (wid === 'fog') { turb = 18; ray = 0.9; mie = 0.03; dust = 0.9; } else if (w.dark > 0.3) { turb += 4 * w.dark; ray -= 0.6 * w.dark; mie *= 1 + w.dark; }
    const U = this.uni; Object.assign(U.turb, { value: turb }); U.ray.value = Math.max(0.6, ray); U.mie.value = mie; U.mieG.value = 0.78; U.dust.value = clamp(dust, 0, 1);
    const gain = lerp(0.3, 0.23, day); U.gain.value = gain;
    U.cloud.value = w.cloud; U.night.value = this.night; U.dark.value = w.dark;
    // sunlight: the transmittance of the atmosphere along the sun's path colours it (white at noon, amber low down)
    const sky = (x, y, z) => skyCPU(new V3(x, Math.max(0.0, y), z).normalize(), sd, turb, Math.max(0.6, ray), mie, 0.78);
    const sunT = sky(sd.x, Math.max(sd.y, 0.02), sd.z).fex; const sm = Math.max(sunT.r, sunT.g, sunT.b, 1e-3);
    const sunCol = new THREE.Color(sunT.r / sm, sunT.g / sm, sunT.b / sm).lerp(new THREE.Color(1, 0.93, 0.835), lerp(0.25, 0.5, day)); // daylight as a camera with a set white balance sees it
    U.cSun.value.copy(sunCol).multiplyScalar(lerp(0.6, 1.1, day));
    // horizon (fog) and zenith colours, averaged round the compass
    const hor = new THREE.Color(0, 0, 0), top = sky(0, 1, 0).col.multiplyScalar(gain);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; hor.add(sky(Math.cos(a), 0.06, Math.sin(a)).col.multiplyScalar(gain / 8)); }
    const pale = 0.3 * day * (1 - 0.75 * gold) * (1 - w.dark); U.pale.value = pale; for (const c of [hor, top]) { const l = c.r * 0.25 + c.g * 0.55 + c.b * 0.2; c.lerp(new THREE.Color(l * 0.97, l, l * 1.035), pale); }
    const over = new THREE.Color(this.region === 'rajasthan' ? '#c7bba6' : '#b9bfc3').multiplyScalar(lerp(0.25, 1, day) * lerp(1, 0.62, w.dark));
    U.cOver.value.copy(over); U.cNight.value.setRGB(0.012, 0.018, 0.04);
    const cold = new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.72, 0.9, 1.12), w.blue || 0); U.deckHi.value.copy(over).multiplyScalar(w.hi || 1).multiply(cold); U.deckLo.value.copy(over).multiplyScalar(w.lo || 1).multiply(cold);
    U.cScale.value = w.scale || 1.5; U.deck.value = w.deck || 0; U.deckScale.value = w.deckScale || 1; U.rough.value = w.rough || 0; U.veil.value = w.veil || 0; U.shower.value = w.shower || 0;
    hor.lerp(over, clamp(dust * 0.5 + w.dark * 0.8, 0, 1)); top.lerp(over, w.dark * 0.85);
    hor.lerp(new THREE.Color(0.02, 0.03, 0.055), this.night); top.lerp(new THREE.Color(0.012, 0.018, 0.04), this.night);
    if (w.deck > 0.9) hor.lerp(new THREE.Color().copy(U.deckHi.value).lerp(U.deckLo.value, 0.35), 0.6 * (1 - this.night));
    U.cHor.value.copy(hor); this.horizon = hor; this.zenith = top;
    // sun: physically tinted by day, cool blue moonlight at night
    this.sun.intensity = 5.6 * day * w.light + this.night * 0.38 * (1 - w.dark * 0.6);
    this.sun.color.copy(sunCol).lerp(new THREE.Color(0.55, 0.68, 1.0), this.night);
    this.sun.castShadow = day * w.light > 0.15 || this.night > 0.5;
    this.hemi.intensity = lerp(0.16, 0.98, day) * lerp(1, 1.12, w.dark) * lerp(w.amb || 1, 1, this.night);
    const groundC = new THREE.Color(
      this.region === 'rajasthan' ? 0xa88d66
        : this.region === 'deccan' ? 0x8a6443
          : this.region === 'coalbelt' ? 0x54524a
            : (this.region === 'ghats' || this.region === 'konkan' || this.region === 'kerala' || this.region === 'assam' || this.region === 'bengal') ? 0x456b38
              : this.region === 'himalaya' ? 0x7b8c98
                : 0x6e7a4c
    );
    { const l = groundC.r * 0.25 + groundC.g * 0.55 + groundC.b * 0.2; groundC.lerp(new THREE.Color(l * 1.06, l, l * 0.9), 0.7); } // light from grass, earth and floors together is nearly without colour: a green one made ceilings look mouldy
    this.hemi.color.copy(top).lerp(new THREE.Color(1, 1, 1), lerp(0.3, 0.6, day)); this.hemi.groundColor.copy(groundC).lerp(new THREE.Color(0.42, 0.38, 0.32), 0.35 * day).multiplyScalar(lerp(0.15, 0.85, day)); // light thrown back by a sunlit land fills the shade
    (this.hemi0 ||= { c: new THREE.Color(), g: new THREE.Color(), k: 0 }).c.copy(this.hemi.color); this.hemi0.g.copy(this.hemi.groundColor); this.hemi0.k = this.hemi.intensity; this.lit = -1;
    this.uni.cGround.value.copy(groundC).multiplyScalar(lerp(0.04, 0.55, day) * lerp(1, 0.7, w.dark));
    this.scene.fog.color.copy(hor);
    const base = ({
      ghats: 0.00125, konkan: 0.0012, kerala: 0.00118, assam: 0.00125, coalbelt: 0.00128,
      bengal: 0.00112, himalaya: 0.00105, rajasthan: 0.0008, deccan: 0.00088,
    })[this.region] || 0.00095;
    this.baseFogHorizon = hor.clone();
    this.baseFogDensity = base * (w.fog * (1 + morning * 0.5)) * (1 + this.night * 0.4);
    this.scene.fog.density = this.baseFogDensity;
    this.scene.environmentIntensity = lerp(0.35, 1.2, day) * lerp(1, 0.8, w.dark) * lerp(w.amb || 1, 1, this.night);
    this.renderer.toneMappingExposure = lerp(2.9, 1.52, day) * (this.exposure || 1);
    this.refreshEnv();
    this.rain.visible = w.rain > 0;
    this.snow.visible = (w.snow || 0) > 0;
  }
  refreshEnv() {
    this.uni.envMode.value = 1; const f = this.uni.flash.value; this.uni.flash.value = 0;
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 3000);
    this.uni.envMode.value = 0; this.uni.flash.value = f;
    if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
  }
  dispose() { if (this.envRT) this.envRT.dispose(); this.pmrem.dispose(); if (this.scene.environment === (this.envRT && this.envRT.texture)) this.scene.environment = null; }
  get visibility() { return 1 / (this.weather.fog * (1 + this.night)); }
  update(dt, focus, camera) {
    this.t += dt; this.uni.time.value += dt * (this.weather.wind || 1);
    this.dome.position.copy(camera.position);
    const sd = this.uni.sunDir.value;
    // keep the shadow map centred just ahead of the view, snapped to whole shadow texels so edges don't shimmer
    const ld = sd.y > 0.05 ? sd : this._moon || (this._moon = new V3(-0.45, 0.75, 0.5).normalize());
    const z = ld.clone().negate(), ref = Math.abs(z.y) > 0.98 ? new V3(0, 0, 1) : new V3(0, 1, 0);
    const right = new V3().crossVectors(ref, z).normalize(), up = new V3().crossVectors(z, right);
    const fwd = new V3(); camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() > 1e-6) fwd.normalize();
    const c = focus.clone().addScaledVector(fwd, 25);
    const texel = (2 * this.shadowHalf) / this.shadowSize, u = c.dot(right), v = c.dot(up);
    c.addScaledVector(right, Math.round(u / texel) * texel - u).addScaledVector(up, Math.round(v / texel) * texel - v);
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(ld, 200); (this.boxR ||= new V3()).copy(right); (this.boxU ||= new V3()).copy(up);
    if (this.rain.visible) {
      this.rain.material.opacity = 0.36 * (1 - 0.62 * this.night); // drops do not shine of themselves
      const p = this.rain.geometry.attributes.position.array, cp = camera.position, w = this.weather.rain, N = this.drops.length / 3;
      const active = Math.floor(N * Math.min(1,w*(this.climate?.rain??1)));
      this.rain.geometry.setDrawRange(0,active*2);
      for (let i = 0; i < active; i++) {
        let y = this.drops[i * 3 + 1] - dt * 26; if (y < 0) y += 45; this.drops[i * 3 + 1] = y;
        const k = i * 6;
        const x = cp.x + this.drops[i * 3], z = cp.z + this.drops[i * 3 + 2], yy = cp.y - 18 + y;
        p[k] = x; p[k + 1] = yy; p[k + 2] = z; p[k + 3] = x + 0.12; p[k + 4] = yy - 0.9; p[k + 5] = z + 0.06;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snow.visible) {
      const p = this.snow.geometry.attributes.position.array, cp = camera.position, w = this.weather.snow || 0.65, N = this.flakes.length / 3;
      const active = Math.floor(N * Math.min(1,w*(this.climate?.snow??1)));
      this.snow.geometry.setDrawRange(0,active);
      for (let i = 0; i < active; i++) {
        let y = this.flakes[i * 3 + 1] - dt * (2.6 + (i % 5) * 0.35); if (y < 0) y += 42; this.flakes[i * 3 + 1] = y;
        const k = i * 3;
        p[k] = cp.x + this.flakes[i * 3] + Math.sin(this.t * 0.9 + i * 0.7) * 0.8;
        p[k + 1] = cp.y - 16 + y;
        p[k + 2] = cp.z + this.flakes[i * 3 + 2] + Math.cos(this.t * 0.75 + i * 0.5) * 0.8;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
    if (this.weather.lightning) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) { this.flashT = 0.35; { const a = Math.random() * 6.283; this.uni.bolt.value.set(Math.cos(a), 0.25 + Math.random() * 0.3, Math.sin(a)).normalize(); } this.nextFlash = 6 + Math.random() * 12; if (this.onThunder) setTimeout(() => this.onThunder && this.onThunder(), 700 + Math.random() * 1500); }
    }
    { // the lamps of a station light its platforms, trains and roofs after dark. lamps: 0 on the open line, 1 between the platforms (world.js)
      this.lampK = lerp(this.lampK || 0, this.lamps || 0, Math.min(1, dt * 1.5)); const k = Math.round(this.lampK * this.night * 100) / 100; if (k !== this.lit && this.hemi0) { this.lit = LAMPS.value = k; this.hemi.intensity = this.hemi0.k + 1.35 * k; this.hemi.color.copy(this.hemi0.c).lerp(LAMP, k * 0.85); this.hemi.groundColor.copy(this.hemi0.g).lerp(LAMP_LOW, k * 0.85); } }
    if (this.flashT > 0) { this.flashT -= dt; const f = this.flashT > 0.2 || (this.flashT > 0.05 && this.flashT < 0.12) ? 1 : 0; this.uni.flash.value = f * 0.6; this.hemi.intensity += f * 1.5; } else if (this.uni.flash.value) { this.uni.flash.value = 0; this.apply(); }
  }
}
