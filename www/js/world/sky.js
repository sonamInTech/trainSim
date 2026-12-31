// Sky dome (gradient, sun, drifting fbm clouds, stars), day/night lighting, weather (fog, rain,
// thunderstorm lightning) and the adhesion/visibility factors that weather feeds into physics.
import './look.js';
import './probes.js';
import { LAMPS } from './surface.js';
import { solarPosition } from '../data/geo.js';
import { SunShadow, SHADE, cascades } from './shadows.js';
import { CARD } from './treePictures.js';
import { SH, SW, skyMean, skyRead, skyTable, sunThrough } from './atmosphere.js';
import { THREE, V3, lerp, clamp, smooth, rng } from '../lib/util.js';

// Height-aware exponential fog for every built-in material: haze settles in low ground and thins with
// altitude above the viewer, so ridges and mountain tops stand out of the valley haze.
// AIR: what else the fog must know of the place, the same for all materials (an array is handed on, not copied, when three makes a material).
// [0] height of the railway, [1] how much valley fog there is (0 = none), [2] mist that lies on the ground (share taken out of the light per metre
// at the height of the rails) and [3] the height over which it thins out to a third, in metres, [4..7] a point of the line here and its direction (x, z).
// Valley fog lies on everything far off that is lower than the railway, and closes before the strip of land of the invented lines ends, 620 m
// to each side: land, trees and houses go into it together, so no tree floats and no edge of the land is seen.
export const AIR = new Float32Array(8);
// The haze is brighter and warmer towards the sun: how its colour there [0..2] and away from it [4..6] compares with the mean colour of the fog; [3], [7] the
// direction of the sun round the compass (x, z). The dome uses the same numbers, so far land always goes into the sky behind it.
export const HAZE = new Float32Array([1, 1, 1, 1, 1, 1, 1, 0]);
if (!THREE.ShaderChunk.__irFog) {
  THREE.ShaderChunk.__irFog = true;
  const land = { value: AIR.subarray(0, 4) }, line = { value: AIR.subarray(4, 8) }, to = { value: HAZE.subarray(0, 4) }, away = { value: HAZE.subarray(4, 8) }; for (const u of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((l) => l.uniforms)]) if (u && u.fogColor) { u.fogLand = land; u.fogLine = line; u.fogTo = to; u.fogAway = away; }
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld; uniform vec4 fogLand, fogLine, fogTo, fogAway;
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
    if (fogLand.z > 0.0) { float h0 = clamp((cameraPosition.y - fogLand.x) / fogLand.w, -0.3, 40.0), h1 = clamp((vFogWorld.y - fogLand.x) / fogLand.w, -0.3, 40.0), dh = h1 - h0; /* mist of the morning lies low: summed up along the line of sight */
      fogA += fogLand.z * vFogDepth * smoothstep(20.0, 160.0, vFogDepth) * (abs(dh) < 0.02 ? exp(-h0) : (exp(-h0) - exp(-h1)) / dh); }
    float fogFactor = 1.0 - exp(-fogA);
  #else
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  vec3 fogC = fogColor, fogK; { float fc = max(0.0, 0.5 + 0.5 * dot(normalize(vFogWorld.xz - cameraPosition.xz + 1e-5), vec2(fogTo.w, fogAway.w))); fogK = mix(fogAway.rgb, fogTo.rgb, fc * fc * sqrt(fc)); } /* without effects (Low, Medium) three draws straight to the screen, gives the fog colour ready for it and lays it on last, past the film curve: taken back and led through the curve like the sky, or fogged land has another colour than the air behind it */
  #ifdef TONE_MAPPING
    fogC = mix(pow((fogC + 0.055) / 1.055, vec3(2.4)), fogC / 12.92, vec3(lessThanEqual(fogC, vec3(0.04045)))); fogC = linearToOutputTexel(vec4(toneMapping(fogC * fogK), 1.0)).rgb;
  #else
    fogC *= fogK;
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor);
#endif`;
}
// The sky: its light comes from the table of atmosphere.js (scattering in clean air and haze for the height of the sun), the dome reads it
// with one look and lays clouds, haze, rain and stars over it. Fog, fill light, sunlight and the environment map read the same table.
const vert = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const SKY_GLSL = `uniform sampler2D sky; uniform vec3 gain;
vec3 skyLook(vec3 d, vec3 sd) { float az = acos(clamp(dot(normalize(d.xz + 1e-5), normalize(sd.xz + 1e-5)), -1.0, 1.0)); vec2 q = vec2(pow(az / 3.14159265, 0.6666667), sqrt(asin(clamp(d.y, 0.0, 1.0)) / 1.57079633));
  return texture2D(sky, (q * vec2(${SW - 1}.0, ${SH - 1}.0) + 0.5) / vec2(${SW}.0, ${SH}.0)).rgb * gain; }
vec3 hazeRatio(vec2 d, vec4 to, vec4 away) { float c = max(0.0, 0.5 + 0.5 * dot(normalize(d + 1e-5), vec2(to.w, away.w))); /* never below 0, or its root is invalid and the blur of the environment map spreads that over the world */ return mix(away.rgb, to.rgb, c * c * sqrt(c)); }`;
const frag = `varying vec3 vDir; uniform vec3 sunDir, cSun, cDisc; uniform vec4 hazeTo, hazeAway; uniform float cloud, time, night, dark, flash, envMode, dust, cScale, deck, deckScale, rough, veil, shower, pale, air; uniform vec3 cGround, cOver, cNight, cHor, deckHi, deckLo, bolt;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm3(vec2 p){ return 0.571*noise(p) + 0.286*noise(p*2.03+vec2(1.7,9.2)) + 0.143*noise(p*4.12+vec2(5.1,27.9)); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
` + SKY_GLSL + `
void main(){
  vec3 d = normalize(vDir), col = skyLook(d, sunDir), hz = cHor * hazeRatio(d.xz, hazeTo, hazeAway);
  col = mix(col, dot(col, vec3(0.25, 0.55, 0.2)) * vec3(0.97, 1.0, 1.035), pale); // thin high haze: the sky over India is seldom deep blue
  // dusty / hazy low air: a warm-grey band hugging the horizon
  col = mix(col, cOver * 1.05, dust * (1.0 - smoothstep(0.0, 0.18, d.y)) * 0.55);
  // overcast weather greys the whole dome
  col = mix(col, cOver, dark * 0.85);
  float sd = max(dot(d, sunDir), 0.0);
  col += cDisc * (smoothstep(0.999955, 0.999972, sd) + 0.012 * pow(sd, 900.0)) * (1.0 - veil) * smoothstep(-0.012, 0.004, d.y); // the disc of the sun and the glare round it
  // night: deep blue dome, stars, a soft moon glow
  const vec3 moonD = vec3(-0.4811, 0.6949, 0.5346);
  vec3 nc = mix(cNight * 1.6, cNight * 0.6, pow(max(d.y, 0.0), 0.5)) + vec3(0.5, 0.55, 0.65) * pow(max(dot(d, moonD), 0.0), 60.0) * 0.4 + vec3(0.9) * smoothstep(0.9995, 0.9997, dot(d, moonD));
  if (night > 0.0) { vec2 sp = d.xz / (d.y + 0.35) * 160.0; float st = step(0.9965, hash(floor(sp))) * (0.6 + 0.4 * hash(floor(sp) + 3.0)); nc += st * max(d.y, 0.0) * (1.0 - cloud) * 1.3; }
  col += nc * night;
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
      col = mix(col, mix(hz, deckLo, 0.55), cu * shower * (1.0 - smoothstep(0.1, 0.42, d.y)) * (1.0 - night * 0.8)); }
    // haze and fog: the sky goes over into the colour of the distance, and in thick fog only a pale disc of the sun is left
    if (air > 0.0) col = mix(col, hz, 1.0 - exp(-air * (1.0 / max(d.y, 0.03) - 1.0))); // the wet air between us and the cloud: thickest low down, so a hill in the haze has no pale outline before dark cloud
    float vl = veil * (1.0 - 0.45 * smoothstep(0.0, 0.9, d.y) * (1.0 - veil)); vl = max(vl, clamp(veil * 1.6, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.16, d.y)));
    vec3 fogc = hz * (1.0 + 0.16 * d.y) + cSun * (1.0 - night) * (0.10 * pow(sd, 6.0) + 0.35 * smoothstep(0.9988, 0.9993, sd)) * veil; col = mix(col, fogc, vl);
  } else col = mix(mix(col, hz, (1.0 - envMode) * max(smoothstep(0.0, -0.07, d.y), 1.0 - (1.0 - clamp(veil * 1.6, 0.0, 1.0)) * exp(-air * 32.3))), cGround, envMode * smoothstep(0.0, -0.2, d.y)); // below the horizon the same colour as the fog; it begins with as much air as lies on the horizon, or a bright line shows there in rain
  col += vec3(0.75, 0.8, 1.0) * flash * 0.45 * smoothstep(-0.02, 0.06, d.y); // lightning lights the sky, not the valley below the horizon
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const WEATHER = {
  // the look of the sky: scale of the heaps, deck = closed cloud layer (hi/lo: its light and dark parts against the overcast
  // colour, blue: cold tint), rough = torn and turbulent, veil = fog over the sky, wind = how fast it drives, amb = daylight left,
  // light = sunlight that comes through, soft = share of it that the cloud spreads over the whole sky: it lights without throwing shadows
  clear: { name: 'Clear', cloud: 0.3, scale: 1.75, deck: 0, veil: 0, wind: 1, amb: 1, fog: 1.0, rain: 0, snow: 0, light: 1, adhesion: 1, dark: 0 },
  cloudy: { name: 'Cloudy', soft: 0.35, cloud: 0.72, scale: 1.15, deck: 0.62, hi: 1.55, lo: 0.8, blue: 0.1, deckScale: 1.0, rough: 0.15, veil: 0.1, wind: 1.4, amb: 1, fog: 1.4, rain: 0, snow: 0, light: 0.65, adhesion: 1, dark: 0.35 },
  rain: { name: 'Light rain', soft: 0.75, cloud: 0.9, scale: 1.1, deck: 1, hi: 1.25, lo: 0.5, blue: 0.25, deckScale: 0.85, rough: 0.35, veil: 0.12, shower: 0.45, wind: 2, amb: 0.92, fog: 2.2, rain: 0.45, snow: 0, light: 0.45, adhesion: 0.8, dark: 0.6 },
  snow: { name: 'Light snowfall', soft: 0.7, cloud: 0.9, scale: 1.1, deck: 1, hi: 1.85, lo: 1.15, blue: 0.15, deckScale: 0.6, rough: 0, veil: 0.25, wind: 0.8, amb: 1.1, fog: 1.9, rain: 0, snow: 0.65, light: 0.62, adhesion: 0.78, dark: 0.38 },
  monsoon: { name: 'Monsoon', soft: 0.88, cloud: 1, scale: 1, deck: 1, hi: 1.0, lo: 0.28, blue: 0.5, deckScale: 0.8, rough: 0.7, veil: 0.14, shower: 0.85, wind: 3.2, amb: 0.8, fog: 3.2, rain: 1, snow: 0, light: 0.35, adhesion: 0.7, dark: 0.8 },
  fog: { name: 'Dense fog', soft: 0.85, cloud: 0.3, scale: 1.2, deck: 0, veil: 0.97, wind: 0.5, amb: 1, fog: 9, rain: 0, snow: 0, light: 0.5, adhesion: 0.9, dark: 0.4 },
  storm: { name: 'Thunderstorm', soft: 0.92, cloud: 1, scale: 1, deck: 1, hi: 0.7, lo: 0.13, blue: 0.6, deckScale: 0.62, rough: 1, veil: 0.12, shower: 1, wind: 4.5, amb: 0.58, fog: 3.6, rain: 1, snow: 0, light: 0.25, adhesion: 0.68, dark: 0.95, lightning: true },
};
// What the camera makes of the light, by the height of the sun in degrees. Outdoors the light falls ten thousand times from noon to the end of
// dusk; eye and film follow it most of the way, and these rows say how much of the fall is left: sky = mean brightness of the dome, sun = the
// direct light, fill = light of the open sky in the shade, expo = exposure of the film.
const DEG = [-18, -12, -9, -6, -4, -2, 0, 2, 5, 10, 20, 32, 50];
const BY_SUN = {
  sky: [0, 0.008, 0.024, 0.055, 0.092, 0.14, 0.2, 0.255, 0.3, 0.345, 0.4, 0.46, 0.52],
  sun: [0, 0, 0, 0, 0, 0, 0.55, 1.7, 3.0, 4.2, 5.1, 5.5, 5.6],
  fill: [0.17, 0.21, 0.32, 0.47, 0.58, 0.66, 0.71, 0.74, 0.77, 0.81, 0.88, 0.96, 0.98],
  expo: [2.9, 2.9, 2.85, 2.7, 2.5, 2.3, 2.12, 1.98, 1.84, 1.7, 1.58, 1.53, 1.52],
};
const bySun = (row, deg) => { const Y = BY_SUN[row]; if (deg <= DEG[0]) return Y[0]; for (let i = 1; i < DEG.length; i++) if (deg < DEG[i]) return lerp(Y[i - 1], Y[i], (deg - DEG[i - 1]) / (DEG[i] - DEG[i - 1])); return Y[Y.length - 1]; };
// directions of the blur of three's PMREMGenerator (a dodecahedron)
const PHI = (1 + Math.sqrt(5)) / 2, IPHI = 1 / PHI, POLES = [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1], [0, PHI, IPHI], [0, PHI, -IPHI], [IPHI, 0, PHI], [-IPHI, 0, PHI], [PHI, IPHI, 0], [-PHI, IPHI, 0]].map((v) => new V3(...v));
const RAD = 180 / Math.PI, lum3 = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, WHITE = [0, 0, 0];
const LAMP = new THREE.Color(1, 0.88, 0.68), LAMP_LOW = new THREE.Color(0.34, 0.29, 0.23);
export const TIMES = { sunrise: 6.3, morning: 9, afternoon: 14, sunset: 18.1, night: 22 };
export class SkySystem {
  constructor(scene, renderer, region) {
    this.scene = scene; this.renderer = renderer; this.region = region;
    this.data = new Float32Array(SW * SH * 4); this.next = new Float32Array(SW * SH * 4); this.half = new Uint16Array(SW * SH * 4); this.tex = new THREE.DataTexture(this.half, SW, SH, THREE.RGBAFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.mean = [1, 1, 1];
    this.uni = { sunDir: { value: new V3(0, 1, 0) }, cSun: { value: new THREE.Color(1, 0.9, 0.7) }, sky: { value: this.tex }, gain: { value: new THREE.Color(1, 1, 1) }, cDisc: { value: new THREE.Color(1, 1, 1) }, hazeTo: { value: HAZE.subarray(0, 4) }, hazeAway: { value: HAZE.subarray(4, 8) }, dust: { value: 0 }, air: { value: 0 }, cOver: { value: new THREE.Color(0.6, 0.62, 0.64) }, cNight: { value: new THREE.Color(0.01, 0.015, 0.03) }, cloud: { value: 0.3 }, pale: { value: 0 }, time: { value: 0 }, night: { value: 0 }, dark: { value: 0 }, flash: { value: 0 }, envMode: { value: 0 }, cGround: { value: new THREE.Color(0.3, 0.32, 0.25) }, cHor: { value: new THREE.Color(0.7, 0.75, 0.8) }, deckHi: { value: new THREE.Color(0.7, 0.7, 0.7) }, deckLo: { value: new THREE.Color(0.4, 0.4, 0.4) }, bolt: { value: new V3(1, 0.3, 0).normalize() }, cScale: { value: 1.5 }, deck: { value: 0 }, deckScale: { value: 1 }, rough: { value: 0 }, veil: { value: 0 }, shower: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: this.uni, side: THREE.BackSide, depthWrite: false }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);
    // a second dome, rendered into a prefiltered environment map whenever time or weather changes:
    // gives every PBR surface sky-coloured ambient light and reflections
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null;
    this.hemi = new THREE.HemisphereLight(0xeef3ff, 0x8a8577, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff3e2, 2.6); this.sun.castShadow = true; // always: switching it off and on would build every shader anew
    this.sun.shadow = new SunShadow({ tile: renderer.capabilities.maxTextureSize >= 8192 ? 2048 : 1024 }); cascades(renderer); this.near = new V3(); this.ahead = new V3(); // shadows.js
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
  // The clock of the drive goes on: the sun moves in steps of a twentieth of a degree (12 seconds), too small to be seen, and all light follows it.
  // The table of the sky and the environment map are renewed a little in every frame (renew). Returns true when it has moved
  advance(h) {
    const d = ((h - this.hours) % 24 + 36) % 24 - 12; if (Math.abs(d) < 1 / 300) return false; this.hours = h; if (Math.abs(d) > 0.1) { this.apply(); return true; }
    this.place(); this.shine(); if (!this.work && Math.abs(this.elev - this.tableAt) > (this.elev < 0.2 ? 0.0021 : 0.0044)) this.work = this.renew(); return true;
  }
  setShadowQuality(tile, half, { small = false, edge = true, turn = [1, 2, 6] } = {}) { this.sun.shadow.setSize(tile, half, small); this.sun.shadow.turn = turn; SHADE.how.value[1] = edge ? 1 : 0; }
  get shadowHalf() { return this.sun.shadow.maps[0].half; }
  // tells the plants which square the finest shadow map covers; a new one when it has moved by some metres (NearSet keeps 7 m to spare)
  shadeBox(B) { const S = this.sun.shadow, q = S.maps[0], c = q.c; if (!q.done) return; if (B.half !== q.half || B.c.distanceToSquared(c) > 16 || B.r.dot(S.right) < 0.9995 || B.u.dot(S.up) < 0.9995) { B.half = q.half; B.c.copy(c); B.r.copy(S.right); B.u.copy(S.up); B.n++; } }
  get isNight() { return this.night > 0.5; }
  // the sun of this place, day and hour (data/geo.js), or of an unknown one at the same latitude
  place() {
    const h = this.hours; let sd;
    if (this.geo) {
      // NOAA solar position for the route's latitude/longitude on today's date, rotated into the
      // world frame (the world is oriented so the line runs on its true compass bearing)
      const sp = solarPosition(this.geo.lat, this.geo.lon, this.geo.date, h), t = this.geo.theta, y = Math.max(sp.elev, -0.7), c = Math.cos(y);
      const e = c * Math.sin(sp.az), n = c * Math.cos(sp.az); this.elev = y;
      sd = this.uni.sunDir.value.set(e * Math.cos(t) + n * Math.sin(t), Math.sin(y), e * Math.sin(t) - n * Math.cos(t)); this.solar = sp;
    } else {
      const az = ((h - 6) / 12) * Math.PI, el = clamp(Math.sin(az) * 1.2, -0.7, 1.15); this.elev = el; sd = this.uni.sunDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), -0.55 * Math.cos(el));
    }
    sd.normalize(); const deg = this.deg = this.elev * RAD, am = h < 12;
    this.night = 1 - smooth(-0.2, 0.02, this.elev); this.gold = smooth(-5, 1, deg) * (1 - smooth(7, 24, deg)); this.morning = am ? smooth(-7, 2, deg) * (1 - smooth(9, 27, deg)) : 0; this.evening = am ? 0 : smooth(-6, 1, deg) * (1 - smooth(10, 22, deg));
    HAZE[3] = sd.x; HAZE[7] = sd.z; { const l = Math.hypot(sd.x, sd.z) || 1; HAZE[3] /= l; HAZE[7] /= l; }
  }
  // how hazy the air is, in hazes of a clear day: by region and weather, thickest after sunrise
  get haze() {
    const w = this.weather, R = ({ punjab: 2.4, rajasthan: 3.4, foothill: 1.7, ghats: 1.7, konkan: 1.9, kerala: 1.9, coastal_tn: 2.2, coastal_ap: 2.1, deccan: 2.5, bengal: 2.5, coalbelt: 3.6, assam: 1.7, himalaya: 1.2, gangetic: 2.8, grand: 2.1 })[this.region] || 2.3;
    return this.weatherId === 'fog' ? 12 : R * (1 + 0.6 * this.morning) * (1 + 1.5 * Math.max(0, w.dark - 0.3));
  }
  apply() {
    this.work = null; this.place(); for (const _ of skyTable(this.next, Math.sin(this.elev), this.haze)); this.useTable(); this.shine(); this.refreshEnv();
    this.rain.visible = this.weather.rain > 0; this.snow.visible = (this.weather.snow || 0) > 0;
  }
  useTable() {
    const t = this.data; this.data = this.next; this.next = t; const H = this.half, D = this.data, f = THREE.DataUtils.toHalfFloat; skyMean(D, this.mean); this.tableAt = this.elev; { const m = Math.max(1e-12, lum3(this.mean)), knee = m * lerp(9, 2.2, smooth(4, 22, this.deg)); for (let i = 0; i < D.length; i += 4) { const q = 1 / (1 + (D[i] * 0.2126 + D[i + 1] * 0.7152 + D[i + 2] * 0.0722) / knee); D[i] *= q; D[i + 1] *= q; D[i + 2] *= q; } skyMean(D, this.mean); } /* by day film does not hold a hazy horizon and the ground before it: the brightest parts are held back */ const k = 1 / Math.max(1e-12, lum3(this.mean)); // brought near 1, where half floats are finest; gain does the rest
    for (let i = 0; i < D.length; i++) { if (i % 4 !== 3) D[i] = Math.min(400, D[i] * k); H[i] = f(D[i]); } for (let q = 0; q < 3; q++) this.mean[q] *= k; this.tex.needsUpdate = true;
  }
  // the light of this moment: everything that follows the sun and costs nothing
  shine() {
    const w = this.weather, wid = this.weatherId, sd = this.uni.sunDir.value, deg = this.deg, U = this.uni, night = this.night, day = smooth(-4, 14, deg), S = bySun('sky', deg), bright = S / 0.52, fill = bySun('fill', deg), sinS = Math.sin(this.elev), haze = this.haze, T = [0, 0, 0];
    const dustR = ({ punjab: 0.08, rajasthan: 0.32, foothill: 0.04, ghats: 0.03, konkan: 0.05, kerala: 0.04, coastal_tn: 0.09, coastal_ap: 0.07, deccan: 0.14, bengal: 0.07, coalbelt: 0.28, assam: 0.03, himalaya: 0.02, gangetic: 0.12 })[this.region] ?? 0.08, dust = clamp(wid === 'fog' ? 0.9 : dustR + this.morning * 0.2, 0, 1);
    U.dust.value = dust; U.cloud.value = w.cloud; U.night.value = night; U.dark.value = w.dark;
    // the camera sets its white by the light of the whole sky, but only a little: the evening stays warm, the blue hour blue
    const g = U.gain.value, low = 1 - smooth(-3, 12, deg); { const c = [0, 1, 2].map((q) => Math.pow(Math.max(0.05, this.mean[q]), -0.4 * low)); c[0] *= lerp(0.45, lerp(0.7, 1, smooth(-7, 0.5, deg)), smooth(-15, -8, deg)); /* the blue hour: the sums leave a little too much red in it */ const l = lum3([c[0] * this.mean[0], c[1] * this.mean[1], c[2] * this.mean[2]]); g.setRGB(c[0], c[1], c[2]).multiplyScalar(S / Math.max(1e-6, l)); }
    const sky = (az, y) => { skyRead(this.data, az, y, T); return new THREE.Color(T[0] * g.r, T[1] * g.g, T[2] * g.b); };
    // sunlight as a camera with a set white balance sees it: white by day with a trace of warmth, golden and then orange low down
    if (!WHITE[0]) sunThrough(Math.sin(50 / RAD), 1, 0.05, WHITE);
    const through = (h, up, k) => { sunThrough(Math.sin((Math.max(deg, h > 1 ? -4 : 0.4) + up) / RAD), Math.min(haze, 4), h, T); const m = Math.max(T[0] / WHITE[0], T[1] / WHITE[1], T[2] / WHITE[2], 1e-6), c = new THREE.Color(T[0] / WHITE[0] / m, T[1] / WHITE[1] / m, T[2] / WHITE[2] / m); return c.lerp(new THREE.Color(1, 0.76, 0.5).lerp(new THREE.Color(1, 0.93, 0.835), smooth(3, 22, deg)), k); };
    const sunCol = through(0.05, 0, lerp(0.42, 0.55, smooth(2, 25, deg)));
    U.cSun.value.copy(through(4, 1.2, 0.5)).multiplyScalar(1.1 * smooth(-5.5, 4, deg) * lerp(0.72, 1, smooth(0, 20, deg))); // the clouds are high up and see it longer
    U.cDisc.value.copy(sunCol).multiplyScalar(9 * smooth(-1, 1.5, deg) * (1 - w.dark) * lerp(0.35, 1, smooth(0, 8, deg)));
    // horizon (fog) and mean colour of the dome; the haze towards the sun and away from it
    const to = new THREE.Color(0, 0, 0), away = new THREE.Color(0, 0, 0); for (const a of [0.35, 0.7]) to.add(sky(a, 0.06).multiplyScalar(0.5)); for (const a of [1.9, 2.5, 3.1]) away.add(sky(a, 0.06).multiplyScalar(1 / 3));
    const hor = away.clone().lerp(to, 0.32), top = new THREE.Color(this.mean[0] * g.r, this.mean[1] * g.g, this.mean[2] * g.b);
    const pale = 0.3 * day * (1 - 0.75 * this.gold) * (1 - w.dark); U.pale.value = pale; for (const c of [hor, top, to, away]) { const l = c.r * 0.25 + c.g * 0.55 + c.b * 0.2; c.lerp(new THREE.Color(l * 0.97, l, l * 1.035), pale); }
    const over = new THREE.Color(this.region === 'rajasthan' ? '#c7bba6' : '#b9bfc3').multiplyScalar(Math.pow(bright, 0.85) * 1.08 * lerp(1, 0.62, w.dark)); { const l = lum3(this.mean) || 1; over.multiply(new THREE.Color(1, 1, 1).lerp(new THREE.Color(this.mean[0] * g.r, this.mean[1] * g.g, this.mean[2] * g.b).multiplyScalar(1 / Math.max(S, 1e-5)), S > 1e-5 ? 0.3 * low * l : 0)); }
    U.cOver.value.copy(over); U.cNight.value.setRGB(0.012, 0.018, 0.04);
    const cold = new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.72, 0.9, 1.12), w.blue || 0); U.deckHi.value.copy(over).multiplyScalar(w.hi || 1).multiply(cold); U.deckLo.value.copy(over).multiplyScalar(w.lo || 1).multiply(cold);
    U.cScale.value = w.scale || 1.5; U.deck.value = w.deck || 0; U.deckScale.value = w.deckScale || 1; U.rough.value = w.rough || 0; U.veil.value = w.veil || 0; U.shower.value = w.shower || 0; U.air.value = 0.14 * (w.deck || 0) * clamp((w.fog - 1) / 2.6, 0, 1);
    const closed = clamp(dust * 0.5 + w.dark * 0.8, 0, 1); for (const c of [hor, to, away]) { c.lerp(over, closed); c.lerp(new THREE.Color(0.02, 0.03, 0.055), night * night); if (w.deck > 0.9) c.lerp(new THREE.Color().copy(U.deckHi.value).lerp(U.deckLo.value, 0.35), 0.6 * (1 - night)); } top.lerp(over, w.dark * 0.85);
    U.cHor.value.copy(hor); this.horizon = hor; this.zenith = top; const flat = clamp(w.veil || 0, 0, 1) * 0.7 + (w.deck > 0.9 ? 0.3 : 0); ['r', 'g', 'b'].forEach((q, i) => { HAZE[i] = lerp(Math.min(3.2, to[q] / Math.max(1e-4, hor[q])), 1, flat); HAZE[4 + i] = lerp(away[q] / Math.max(1e-4, hor[q]), 1, flat); });
    // the one light with shadows: the sun, and long after sunset the moon. Between the two it is out, and changes its place unseen
    const all = bySun('sun', deg) * w.light, sunI = all * (1 - (w.soft || 0)), moonI = sunI > 0 ? 0 : 0.38 * smooth(0.42, 0.95, night) * (1 - w.dark * 0.6); this.moonlit = sunI <= 0; this.sun.intensity = sunI + moonI; if (this.moonlit) this.sun.color.setRGB(0.55, 0.68, 1.0); else this.sun.color.copy(sunCol);
    this.hemi.intensity = fill * lerp(1, 1.12, w.dark) * lerp(w.amb || 1, 1, night) + (all - sunI) * Math.max(0.12, sinS) * 0.95;
    const groundC = new THREE.Color(
      this.region === 'rajasthan' ? 0xa88d66
        : this.region === 'deccan' ? 0x8a6443
          : this.region === 'coalbelt' ? 0x54524a
            : (this.region === 'ghats' || this.region === 'konkan' || this.region === 'kerala' || this.region === 'assam' || this.region === 'bengal') ? 0x456b38
              : this.region === 'himalaya' ? 0x7b8c98
                : 0x6e7a4c
    );
    { const l = groundC.r * 0.25 + groundC.g * 0.55 + groundC.b * 0.2; groundC.lerp(new THREE.Color(l * 1.06, l, l * 0.9), 0.7); } // light from grass, earth and floors together is nearly without colour: a green one made ceilings look mouldy
    { const l = Math.max(1e-4, top.r * 0.2126 + top.g * 0.7152 + top.b * 0.0722); this.hemi.color.copy(top).multiplyScalar(lerp(0.24, 0.42, day) / l).lerp(new THREE.Color(1, 1, 1), lerp(0.45, 0.6, day)); }
    const thrown = clamp((fill - 0.17) / 0.8, 0, 1); this.hemi.groundColor.copy(groundC).lerp(new THREE.Color(0.42, 0.38, 0.32), 0.35 * day).lerp(sunCol, 0.12 * this.gold).multiplyScalar(lerp(0.15, 0.85, thrown)); // light thrown back by a sunlit land fills the shade
    (this.hemi0 ||= { c: new THREE.Color(), g: new THREE.Color(), k: 0 }).c.copy(this.hemi.color); this.hemi0.g.copy(this.hemi.groundColor); this.hemi0.k = this.hemi.intensity; this.lit = -1;
    U.cGround.value.copy(groundC).multiplyScalar(lerp(0.04, 0.55, Math.pow(bright, 0.8)) * lerp(1, 0.7, w.dark));
    this.scene.fog.color.copy(hor);
    { // what sunlit leaves, walls and ground throw back into the shade (probes.js)
      const E = fill * 1.1 + 0.19 * sunI * Math.max(0.15, Math.sin(Math.max(0, this.elev))); (this.lift ||= new THREE.Color()).copy(this.sun.color).lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar(E * lerp(0.12, 1, clamp((fill - 0.17) / 0.8, 0, 1)));
    }
    const base = ({
      ghats: 0.00125, konkan: 0.0012, kerala: 0.00118, assam: 0.00125, coalbelt: 0.00128,
      bengal: 0.00112, himalaya: 0.00105, rajasthan: 0.0008, deccan: 0.00088,
    })[this.region] || 0.00095;
    this.baseFogDensity = base * (w.fog * (1 + this.morning * 0.5)) * (1 + night * 0.4);
    this.scene.fog.density = this.baseFogDensity;
    this.scene.environmentIntensity = lerp(0.5, 1.2, day) * lerp(1, 0.8, w.dark) * lerp(w.amb || 1, 1, night);
    this.renderer.toneMappingExposure = bySun('expo', deg) * (this.exposure || 1);
    SHADE.how.value[0] = lerp(1, 3, clamp(w.dark * 1.3 + (w.veil || 0), 0, 1)) * lerp(1.25, 1, smooth(2, 20, deg)); // through cloud and haze the sun is a wide lamp: soft edges
  }
  // in small steps, one or a few in each frame: the sky of the new height of the sun, then the environment map in its old place. (A new map would
  // make three look up the shader of every material again.)
  *renew() { yield* skyTable(this.next, Math.sin(this.elev), this.haze); this.useTable(); this.shine(); yield true; yield* this.envSteps(); }
  *envSteps() {
    const P = this.pmrem, r = this.renderer, U = this.uni, rt = this.envRT, G = P._sigmas, AX = POLES, on = (f) => { const old = r.getRenderTarget(), ac = r.autoClear, tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; f(); r.autoClear = ac; r.toneMapping = tm; rt.scissorTest = false; r.setRenderTarget(old); };
    on(() => { U.envMode.value = 1; const f = U.flash.value; U.flash.value = 0; P._sceneToCubeUV(this.envScene, 0.1, 3000, rt); U.envMode.value = 0; U.flash.value = f; }); yield true;
    for (let i = 1; i < P._lodPlanes.length; i++) { on(() => { r.autoClear = false; P._blur(rt, i - 1, i, Math.sqrt(G[i] * G[i] - G[i - 1] * G[i - 1]), AX[(i - 1) % AX.length]); }); yield true; }
  }
  refreshEnv() {
    if (this.envRT) { for (const _ of this.envSteps()); return; }
    this.uni.envMode.value = 1; const f = this.uni.flash.value; this.uni.flash.value = 0; this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 3000); this.uni.envMode.value = 0; this.uni.flash.value = f; this.scene.environment = this.envRT.texture;
  }
  dispose() { this.work = null; this.sun.shadow.dispose(); this.tex.dispose(); if (this.envRT) this.envRT.dispose(); this.pmrem.dispose(); if (this.scene.environment === (this.envRT && this.envRT.texture)) this.scene.environment = null; }
  // mist on the ground: a thin veil after sunrise, some at dusk and by night, more in wet air
  lowMist(k) { const w = { rain: 0.0003, monsoon: 0.0004, storm: 0.0004, fog: 0.0012, cloudy: 0.0001, snow: 0.0002 }[this.weatherId] || 0; return k * (0.00045 * (this.morning || 0) + 0.00012 * (this.evening || 0) + 0.0002 * this.night) + w; }
  get visibility() { return 1 / (this.weather.fog * (1 + this.night)); }
  update(dt, focus, camera) {
    this.t += dt; this.uni.time.value += dt * (this.weather.wind || 1);
    this.dome.position.copy(camera.position); if (this.work) { const t0 = performance.now(); for (;;) { const q = this.work.next(); if (q.done) { this.work = null; break; } if (q.value || performance.now() - t0 > 1.2) break; } }
    const sd = this.uni.sunDir.value;
    const ld = this.moonlit ? this._moon || (this._moon = new V3(-0.4811, 0.6949, 0.5346)) : (this._low ||= new V3()).copy(sd).setY(Math.max(sd.y, 0.035)).normalize(); this.lightDir = ld;
    { // the finest shadows lie where the camera looks: a little way ahead of it, or on the ground in the middle of the picture when it looks down from high up
      const f = this.ahead, cp = camera.position, h = cp.y - focus.y + 2, half = this.shadowHalf; camera.getWorldDirection(f); const hit = f.y < -0.03 && h > 0 ? h / -f.y : 1e9, t = Math.min(hit, h > half * 0.8 ? 300 : half * 0.62);
      this.near.copy(cp).addScaledVector(f, t); this.railY = focus.y; this.near.y = Math.min(cp.y, focus.y + 5); f.y = 0; this.sun.shadow.aim(ld, this); CARD.eye.value.copy(cp); CARD.to.value.copy(ld); this.sun.target.position.copy(this.near); this.sun.position.copy(this.near).addScaledVector(ld, 200);
    }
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
    if (this.flashT > 0) { this.flashT -= dt; const f = this.flashT > 0.2 || (this.flashT > 0.05 && this.flashT < 0.12) ? 1 : 0; this.uni.flash.value = f * 0.6; if (this.hemi0) this.hemi.intensity = this.hemi0.k + 1.35 * this.lit + f * lerp(1.5, 0.8, this.night); /* set, not added: the flash lasts many pictures */ } else if (this.uni.flash.value) { this.uni.flash.value = 0; this.lit = -1; }
  }
}
