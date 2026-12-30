// Distant backdrop: layered ranges with eroded ridgelines, lit spurs and gullies, forest or snow cover, and haze that
// always melts into the live fog colour (the old painted strips kept their own tint and showed as bands).
import { HAZE } from './sky.js';
import { THREE, PI, rng, lerp, clamp, smooth } from '../lib/util.js';

// per region: cover colours [low, high], ridge character (1 = sharp peaks, 0 = rolling), flat-topped mesas, and
// layers from far to near: [height, base line (from the top), haze, treeline roughness]
const plain = { low: '#3f5f36', high: '#4f6b40', sharp: 0.1, layers: [[0.05, 0.9, 0.72, 0.03], [0.05, 0.93, 0.5, 0.045]] };
const CFG = {
  punjab: plain, gangetic: plain, bengal: { ...plain, low: '#3b5a38' }, kerala: { ...plain, low: '#2f5636', layers: [[0.2, 0.86, 0.78, 0.01], [0.08, 0.92, 0.5, 0.05]] },
  coastal_tn: { ...plain, layers: [[0.13, 0.87, 0.8, 0], [0.05, 0.92, 0.5, 0.045]] }, coastal_ap: { ...plain, low: '#40603c', layers: [[0.16, 0.86, 0.8, 0], [0.06, 0.92, 0.5, 0.045]] },
  ghats: { low: '#2c5230', high: '#4d6a40', sharp: 0.35, mesa: 0.8, layers: [[0.5, 0.72, 0.84, 0], [0.42, 0.8, 0.68, 0.004], [0.26, 0.88, 0.46, 0.012]] },
  konkan: { low: '#2b5431', high: '#55683f', sharp: 0.3, mesa: 0.5, layers: [[0.42, 0.74, 0.84, 0], [0.34, 0.82, 0.68, 0.005], [0.2, 0.89, 0.46, 0.014]] },
  foothill: { low: '#325734', high: '#4d6840', sharp: 0.55, layers: [[0.5, 0.74, 0.86, 0], [0.3, 0.82, 0.7, 0.004], [0.16, 0.89, 0.46, 0.014]] },
  assam: { low: '#2f5a3a', high: '#4c6c48', sharp: 0.4, layers: [[0.4, 0.76, 0.85, 0], [0.26, 0.83, 0.68, 0.005], [0.15, 0.89, 0.45, 0.016]] },
  himalaya: { low: '#3d5142', high: '#f4f8ff', rock: '#6d7480', sharp: 1, snow: [0.42, 0.62], layers: [[0.52, 0.68, 0.6, 0], [0.36, 0.78, 0.7, 0], [0.2, 0.88, 0.8, 0.006]] },
  deccan: { low: '#50623a', high: '#77754f', sharp: 0.1, mesa: 0.9, layers: [[0.2, 0.84, 0.82, 0], [0.13, 0.89, 0.62, 0.008]] },
  coalbelt: { low: '#46573a', high: '#5b6349', sharp: 0.2, layers: [[0.16, 0.86, 0.84, 0], [0.1, 0.9, 0.62, 0.012]] },
  rajasthan: { low: '#7a7048', high: '#a08a62', sharp: 0.6, layers: [[0.26, 0.82, 0.8, 0], [0.16, 0.88, 0.6, 0]] },
};
const FLAT = ['punjab', 'gangetic', 'bengal', 'coastal_tn', 'coastal_ap'];

function ridgeTexture(cfg, seed) {
  const lite = ['mobile', 'low'].includes((window.__gfx || {}).preset), W = lite ? 1536 : 3072, H = 256, data = new Uint8Array(W * H * 4);
  // value noise, periodic in x
  const lat = (sd, px, py) => { const r = rng(sd), g = new Float32Array(px * py); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), a = ((xi % px) + px) % px, b = (a + 1) % px, c = (((yi % py) + py) % py) * px, d = ((((yi + 1) % py) + py) % py) * px; return lerp(lerp(g[a + c], g[b + c], sx), lerp(g[a + d], g[b + d], sx), sy); }; };
  const L = cfg.layers.map(([amp, base, haze, tree], li) => {
    const oct = Array.from({ length: 7 }, (_, o) => lat(seed * 131 + li * 17 + o, 6 << o, 1)), top = new Float32Array(W); let lo = 1, hi = 0;
    for (let x = 0; x < W; x++) {
      let v = 0, a = 0.5, prev = 1; for (let o = 0; o < 7; o++) { const n = oct[o]((x / W) * (6 << o), 0), rd = 1 - Math.abs(n * 2 - 1); const m = lerp(n, rd * rd, cfg.sharp); v += a * m * lerp(1, prev, cfg.sharp * 0.7); prev = m; a *= o > 3 ? 0.42 : 0.5; }
      if (cfg.mesa) { const cap = 0.52 + 0.1 * oct[1]((x / W) * 12, 0); if (v > cap) v = lerp(v, cap + (v - cap) * 0.14, cfg.mesa); }
      top[x] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    const bush = lat(seed * 7 + li, 700, 1), bush2 = lat(seed * 11 + li, 260, 1);
    for (let x = 0; x < W; x++) top[x] = base - amp * (0.12 + 0.88 * (top[x] - lo) / (hi - lo || 1)) - (tree ? tree * (0.25 + 0.75 * bush((x / W) * 700, 0)) * smooth(0.3, 0.6, bush2((x / W) * 260, 0)) : 0);
    return { amp, base, haze, tree, top, spur: lat(seed * 23 + li, 110, 40), gully: lat(seed * 29 + li, 330, 90), fine: lat(seed * 31 + li, 1100, 200) };
  });
  for (let y = 0; y < H; y++) { const v = (y + 0.5) / H, row = (H - 1 - y) * W; for (let x = 0; x < W; x++) {
    let li = L.length - 1; while (li >= 0 && v < L[li].top[x] - 0.6 / H) li--;
    const i = (row + x) * 4; if (li < 0) { data[i + 3] = 0; const F = L[0]; data[i] = 128; data[i + 1] = F.haze * 255; continue; }
    const l = L[li], dep = (v - l.top[x]) / Math.max(0.05, l.amp), u = x / W;
    // spurs run down from the ridge; light from one side gives each spur a sunny and a shaded flank
    const sp = (q) => l.spur(q * 110 + dep * 5, dep * 9) * 0.55 + l.gully(q * 330 - dep * 26, dep * 26) * 0.45, e = 0.0011;
    const flank = clamp((sp(u + e) - sp(u - e)) * 3.4, -1, 1), fine = l.fine(u * 1100, v * 200);
    let shade = 0.66 + 0.32 * flank + (fine - 0.5) * 0.22;
    const elev = clamp((l.base - v) / 0.62, 0, 1); let cover = clamp(1 - dep * 1.5 + (fine - 0.5) * 0.5, 0, 1) * 0.8, snow = 0;
    if (cfg.snow) { snow = smooth(cfg.snow[0] - 0.12, cfg.snow[1] - 0.08, elev + flank * 0.09 + (sp(u) - 0.5) * 0.2 + (l.fine(u * 1100 + dep * 90, v * 200) - 0.5) * 0.16); cover = snow; shade = lerp(shade, 0.8 + 0.2 * flank, snow); }
    data[i] = clamp(shade, 0.12, 1) * 255; data[i + 1] = clamp(l.haze + (1 - l.haze) * smooth(l.base - l.amp * 0.55, l.base + 0.06, v) * 0.95, 0, 1) * 255; data[i + 2] = cover * 255;
    data[i + 3] = 255 * clamp((v - l.top[x]) * H + 0.6, li ? 1 : 0, 1);
  } }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export function horizonMesh(reg, scene) {
  const cfg = CFG[reg] || CFG.rajasthan, flat = FLAT.includes(reg), tex = ridgeTexture(cfg, reg.length * 13 + reg.charCodeAt(0)), H = flat ? 150 : reg === 'himalaya' ? 470 : 340;
  const geo = new THREE.CylinderGeometry(1300, 1300, H, 64, 1, true), pos = geo.attributes.position, side = new Float32Array(pos.count).fill(1), coastal = ['konkan', 'kerala', 'coastal_tn', 'coastal_ap'].includes(reg);
  if (coastal) { const sd = ['konkan', 'kerala'].includes(reg) ? -1 : 1; for (let i = 0; i < pos.count; i++) side[i] = 1 - smooth(0.01, 0.45, (sd * pos.getZ(i)) / 1300); }
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  const lin = (h) => new THREE.Color(h), U = { map: { value: tex }, uLight: { value: new THREE.Color(1, 1, 1) }, uFog: { value: scene.fog ? scene.fog.color : new THREE.Color(0.8, 0.85, 0.9) }, uLow: { value: lin(cfg.low) }, uHigh: { value: lin(cfg.high) }, uOp: { value: 1 }, uClear: { value: 1 }, hazeTo: { value: HAZE.subarray(0, 4) }, hazeAway: { value: HAZE.subarray(4, 8) } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'attribute float aSide; varying vec2 vU; varying float vS; varying vec2 vDir; void main(){ vDir = position.xz; vU = vec2(uv.x * 2.0, uv.y); vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 uLight, uFog, uLow, uHigh; uniform float uOp, uClear; uniform vec4 hazeTo, hazeAway; varying vec2 vU, vDir; varying float vS;
      void main(){ vec4 t = texture2D(map, vU); if (t.a < 0.004) discard; float ck = (1.0 - t.g) * mix(uClear, sqrt(uClear), smoothstep(0.35, 0.7, vU.y)); vec3 c = mix(uLow, uHigh, t.b) * (0.25 + 1.0 * t.r) * uLight; float hc = max(0.0, 0.5 + 0.5 * dot(normalize(vDir), vec2(hazeTo.w, hazeAway.w))); c = mix(uFog * mix(hazeAway.rgb, hazeTo.rgb, hc * hc * sqrt(hc)), c, ck); /* what is lost in haze high over the horizon lets the sky behind it through, or a far ridge stands before a darker sky like a pale wall */ float thin = 1.0 - 0.75 * (1.0 - ck) * smoothstep(0.12, 0.5, vU.y);
        gl_FragColor = vec4(c, t.a * vS * uOp * thin * smoothstep(0.0, 0.05, vU.y));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  mat.map = tex; mat.color = U.uLight.value;                       // World tints .color and fades .opacity
  const m = new THREE.Mesh(geo, mat); m.renderOrder = -5; m.userData.yoff = flat ? 52 : reg === 'himalaya' ? 158 : 116; if (coastal) m.userData.coastal = true;
  m.onBeforeRender = () => { U.uOp.value = mat.opacity; if (scene.fog) { U.uFog.value = scene.fog.color; U.uClear.value = Math.exp(-1.6 * Math.max(0, scene.fog.density / 0.0014 - 1)); } }; // in thick air they go with the land in front of them
  return m;
}
