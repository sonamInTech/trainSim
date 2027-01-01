// Continuous track geometry swept along the alignment: two 60 kg rails, PSC sleepers with
// clips (instanced), ballast shoulders and 25 kV overhead equipment.
import { THREE, PI, canvasTex, rng, hash2 } from '../lib/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MZ, EARTH, EZ, ZIG, WIRE_ON, mastGeo, weightsGeo, guyGeo, portalGeo, platesMesh } from './ohe.js';
import { photo, weather } from './photo.js';
import { relief } from './surface.js';
import { tunnelLight, tunnelLit } from './tunnel.js';

const RAIL = [[-0.075, -0.172], [0.075, -0.172], [0.075, -0.160], [0.012, -0.140], [0.008, -0.06], [0.036, -0.045], [0.036, -0.006], [0.03, 0], [-0.03, 0], [-0.036, -0.006], [-0.036, -0.045], [-0.008, -0.06], [-0.012, -0.140], [-0.075, -0.160]];
// Broad gauge is measured between running faces. Each head is 72 mm wide.
export const GAUGE_C = (1.676+.072)/2;
const CROWN = [[-.026,.0004],[-.016,.0018],[.004,.0022],[.023,.0005]];
export const TRACK_MAT = {}, STONE = new THREE.Color().setRGB(0.51, 0.53, 0.56); // the ballast: dark grey granite (rain darkens it in world.js)
// A copy of a track material for a track that lies over another one near a turnout: the running line always wins the depth test there. Its
// depth is that of a track a few centimetres lower (2: loops and turnouts, 4: sidings), at every distance the same. A polygon offset grew
// with the distance: seen from the air it pushed the stones and the tops of the sleepers under the grass 40 cm below, and only the dark
// faces of the sleepers were left, a black strip.
export function offMat(k, n = 2) {
  const M = TRACK_MAT, O = (M._off ||= {}), key = n === 2 ? k : k + n; if (O[key]) return O[key]; const m = M[k].clone(), prev = M[k].onBeforeCompile, was = M[k].customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(M[k], sh, r); sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { float up = max(0.6, abs(dot(mvPosition.xyz, viewMatrix[1].xyz))); gl_Position.z += projectionMatrix[3][2] * (up / (up + ${(n * 0.018).toFixed(3)}) - 1.0); }`); };
  m.customProgramCacheKey = () => was.call(M[k]) + '-low' + n; return (O[key] = m);
}
export function initTrackMaterials(lite = false) {
  TRACK_MAT._off = {}; // polygon-offset clones for network tracks are rebuilt with the materials
  TRACK_MAT.lite = lite; // phones / Low: plain box sleepers (12 triangles) and no rail clips (sub-pixel at those resolutions)
  if (TRACK_MAT.rail) { TRACK_MAT.sleeperGeo = TRACK_MAT.sleepers[lite ? 1 : 0]; return TRACK_MAT; }
  TRACK_MAT.wirePx = { value: 0.001 };
  TRACK_MAT.clipRange = { value: 65 }; TRACK_MAT.tieEye = { value: new THREE.Vector3(1e9, 1e9, 1) }; // where the sleepers are drawn in full form (cull.js)
  // The ballast UVs follow the alignment even on loops. Keep eight sleepers
  // per 4.8 m tile, with the same phase as the 60 cm instance grid.
  TRACK_MAT.ballast = new THREE.MeshStandardMaterial({ map: photo('ballast', { repeat: 2 }), normalMap: photo('ballast-n', { srgb: false, repeat: 2 }), normalScale: new THREE.Vector2(0.67, 0.67), roughness: 0.96, vertexColors: true, color: STONE }); // dark grey granite
  TRACK_MAT.ballast.onBeforeCompile = (sh) => {
    sh.fragmentShader = 'float slBand = 0.0;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 bu = vMapUv * 0.5;
    float pitch=bu.x*8., phase=abs(fract(pitch+.5)-.5);
    // Cycles per pixel measured perpendicular to the projected ties. Filter
    // the edges first, then converge to mean coverage at the Nyquist limit.
    float fw=length(vec2(dFdx(pitch),dFdy(pitch)));
    float aa=clamp(.48*fw,.008,.24), unresolved=smoothstep(.32,.54,fw);
    float band=1.-smoothstep(.18-aa,.18+aa,phase);
    band=mix(band,.36,unresolved);
    float lateral=abs((bu.y-.5)*5.1), rail=abs(lateral-.874);
    float soil=smoothstep(2.12,2.98,lateral+.21*sin(bu.x*9.1)+.07*sin(bu.x*45.));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.82,.71,.52)+vec3(.043,.034,.017),soil);
    float footprint=1.-smoothstep(1.33,1.42,lateral);
    float tieShade=mix(1.-smoothstep(.16,.315,phase),.475,unresolved)*footprint;
    float rust=1.-smoothstep(.055,.39,rail);
    float oil=(1.-smoothstep(.04,.52,lateral))*(.5+.5*sin(bu.x*1.2+sin(bu.x*.3)));
    diffuseColor.rgb*=mix(vec3(1.),vec3(.84,.59,.44),rust*.78)*(1.-.4*tieShade-.24*oil);
    diffuseColor.rgb*=1.-.36*(1.-smoothstep(.063,.13,rail));

    // Match the darker exposed faces and iron seats as the geometry recedes.
    // A telephoto lens can still resolve ties beyond the instance cutoff.
    float lod=max(smoothstep(.23,.42,fw),smoothstep(300.,375.,length(vViewPosition)));
    float seat=1.-smoothstep(.13,.20,rail);
    vec3 concrete=vec3(.205,.191,.17)*mix(vec3(1.),vec3(.82,.59,.44),rust);
    concrete*=1.-.63*seat-.10*oil;
    diffuseColor.rgb*=1.-lod*footprint*.49;
    slBand=band*footprint*lod;
    diffuseColor.rgb=mix(diffuseColor.rgb,concrete,slBand);

    // Fine stone mipmaps average to grey at grazing angles. Sample the same
    // granite at a coarser scale so patches of dark fines remain between rails.
    float fines=texture2D(map,vMapUv*vec2(.105,.23)+.37).g;
    diffuseColor.rgb*=1.+smoothstep(.09,.52,fw)*clamp((fines-.215)*2.6,-.38,.34); }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, slBand)); rX = mix(rX, vec3(1.0), slBand);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n  { float dry = smoothstep(0.35, 0.7, roughnessFactor); reflectedLight.directSpecular *= 1.0 - 0.8 * dry; reflectedLight.indirectSpecular *= 1.0 - 0.8 * dry; } // dry stones have no sheen, wet ones do');
  };
  TRACK_MAT.ballast.customProgramCacheKey = () => 'ir-ballast5'; tunnelLit(TRACK_MAT.ballast); relief(TRACK_MAT.ballast, 'ballast', { repeat: 2, depth: 0.016, steps: 12, near: 8, far: 21, wet: 0.7 }); // stones stand about 5 cm proud
  // rails: bright worn running band, steel head, rusty web and foot (colours per profile vertex)
  TRACK_MAT.rail = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.25, side: THREE.DoubleSide }), { scale: 1.3, bump: 0 }); tunnelLit(TRACK_MAT.rail);
  TRACK_MAT.railTop = new THREE.MeshStandardMaterial({ color: 0xbfc2c1, roughness: 0.28, metalness: 0.48 }); tunnelLit(TRACK_MAT.railTop);
  // PSC sleepers: weathered concrete with aggregate speckle, normal map & smooth distance sink to prevent Moire aliasing
  TRACK_MAT.sleeper = new THREE.MeshStandardMaterial({ map: photo('grain'), normalMap: photo('grain-n', { srgb: false }), roughness: 0.93, vertexColors: true }); TRACK_MAT.sleeper.color.setRGB(0.73, 0.705, 0.65);
  TRACK_MAT.clip = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.69, metalness:.28 });
  // Keep fasteners attached through the fade. Measure spacing perpendicular
  // to the projected sleeper, also when viewing adjacent tracks obliquely.
  for (const mat of [TRACK_MAT.sleeper, TRACK_MAT.clip]) {
    const clip = mat === TRACK_MAT.clip;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWirePx = TRACK_MAT.wirePx;
      if (clip) sh.uniforms.uClipRange = TRACK_MAT.clipRange; else sh.uniforms.uTieEye = TRACK_MAT.tieEye;
      sh.vertexShader = (clip ? '' : 'attribute float aFull; uniform vec3 uTieEye;\n') + 'uniform float uWirePx, uClipRange;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 eye = (modelViewMatrix * instanceMatrix[3]).xyz;
        vec3 up = modelViewMatrix[1].xyz;
        ${clip ? 'eye -= .107 * up;' : ''}
        float dc = max(.001, length(eye));
        vec3 across = mat3(modelViewMatrix) * instanceMatrix[2].xyz;
        float side = length(cross(eye, across));
        float px = .6 * abs(dot(eye, up)) / (max(.001, side) * dc * uWirePx);
        float detail = smoothstep(1.8, 3.3, px) * (1. - smoothstep(300., 375., dc));
        ${clip ? 'transformed = mix(vec3(0.,0.,.021), transformed, detail * (1. - smoothstep(.74 * uClipRange, uClipRange, dc)));' : ''}
        transformed.y -= (1. - detail) * .15;
        ${clip ? '' : 'vec2 fromEye = instanceMatrix[3].xz - uTieEye.xy; if (aFull < .5 && dot(fromEye, fromEye) < uTieEye.z) transformed = vec3(0.);'}
      #endif`);
    };
    mat.customProgramCacheKey = () => clip ? 'ir-clip-fade1' : 'ir-sleeper-sink4';
  }
  tunnelLit(TRACK_MAT.sleeper, { instanced: true });
  TRACK_MAT.wire = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.4, metalness: 0.85 }); tunnelLit(TRACK_MAT.wire);
  // wires are thinner than a pixel from a few metres on: hold them near one pixel, so they stay lines instead of flickering dashes
  { const w = TRACK_MAT.wire, prev = w.onBeforeCompile, key = w.customProgramCacheKey;
    w.onBeforeCompile = (sh, r) => { prev.call(w, sh, r); sh.uniforms.uWirePx = TRACK_MAT.wirePx; sh.vertexShader = 'uniform float uWirePx; attribute vec3 aOff;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  { float dw = length((modelViewMatrix * vec4(position, 1.0)).xyz); transformed += aOff * max(0.0, uWirePx * dw * mix(0.5, 0.2, smoothstep(90.0, 500.0, dw)) - 0.007); }`); };
    w.customProgramCacheKey = () => 'wire' + key.call(w); }
  TRACK_MAT.mast = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.28 });
  // The Low box ends at the concrete seat height, below the metal fittings.
  const full = sleeperGeometry(), plain = new THREE.BoxGeometry(.219, .204, 2.75).translate(0, .002, 0);
  const shades = [];
  for (let i=0; i<plain.attributes.normal.count; i++) {
    const shade = plain.attributes.normal.getY(i) > .5 ? 1 : .43;
    shades.push(shade, shade, shade);
  }
  plain.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  const light = lightSleeper(false), far = lightSleeper(true); full.setAttribute('aFull', new THREE.Float32BufferAttribute(new Float32Array(full.attributes.position.count).fill(1), 1));
  for (const q of [full, plain, light, far]) q.userData.shared = true; TRACK_MAT.sleepers = [full, plain, light, far]; TRACK_MAT.sleeperGeo = TRACK_MAT.sleepers[lite ? 1 : 0];
  TRACK_MAT.chip = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.99,flatShading:true});
  // Let close stones settle into their texture before the 36 m groups
  // leave range. Small facets would otherwise flash on and off at speed.
  TRACK_MAT.chip.onBeforeCompile=sh=>{
    sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float dist=length((modelViewMatrix*instanceMatrix[3]).xyz);
        transformed*=1.-smoothstep(13.,27.,dist);
      #endif`);
  };
  const stone=new THREE.IcosahedronGeometry(1,0), pts=stone.attributes.position;
  // Shear the facets and flatten the underside, keeping common edges welded.
  const rgb=[];
  for (let i=0;i<pts.count;i++) {
    const x=pts.getX(i), y=pts.getY(i), z=pts.getZ(i);
    pts.setXYZ(i,x+.19*y,Math.max(-.42,y+.21*z-.08*x),z+.18*x*y);
    const c=.82+.18*y;
    rgb.push(c,c,c);
  }
  stone.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  stone.computeVertexNormals(); stone.userData.shared=true;
  TRACK_MAT.stone=stone;
  TRACK_MAT.clipGeo = clipGeometry(); TRACK_MAT.clipLight = clipGeometry(true); TRACK_MAT.clipGeo.userData.shared = TRACK_MAT.clipLight.userData.shared = true;
  return TRACK_MAT;
}
// PSC monoblock sleeper of Indian broad gauge (2.75 m): deep and broad under the rails, waisted and lower in the middle, sloping ends;
// the seats lean 1 in 20 towards the track's middle and carry a dark rubber pad. Local frame: x along the track, z across, y up (seat at
// y = +0.1). The bottom lies in the ballast and is left out.
function sleeperGeometry() {
  //          z      foot   top    height
  const K = [[1.375, 0.25, 0.185, 0.045], [1.3, 0.252, 0.178, 0.078], [1.06, 0.255, 0.172, 0.104], [0.70, 0.252, 0.168, 0.094], [0.42, 0.226, 0.142, 0.052], [0, 0.218, 0.132, 0.044]];
  const S = [...K.map(([z, ...r]) => [-z, ...r]), ...K.slice(0, -1).reverse()], pos = [], uv = [], col = [], idx = [], n = 6;
  S.forEach(([z, f, t, h]) => { [[-f / 2, -0.1], [-t / 2 - 0.008, h - 0.02], [-t / 2 + 0.012, h], [t / 2 - 0.012, h], [t / 2 + 0.008, h - 0.02], [f / 2, -0.1]].forEach(([x, y], j) => { pos.push(x, y, z); uv.push(z / 2.75 * 2 + 0.5, j / 6); const shade=j===0||j===5 ? .22 : j===1||j===4 ? .47 : 1;
    const rust=Math.abs(Math.abs(z)-GAUGE_C)<.21;
    col.push(shade,shade*(rust ? .81:1),shade*(rust ? .66:1)); }); });
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + 1; idx.push(a, a + n, b, b, a + n, b + n); }
  const e = (S.length - 1) * n; for (let j = 1; j < n - 1; j++) { idx.push(0, j, j + 1); idx.push(e, e + j + 1, e + j); }
  const pad = (z) => { const o = pos.length / 3; for (const [x, w] of [[-0.082, -0.09], [0.082, -0.09], [0.082, 0.09], [-0.082, 0.09]]) { pos.push(x, 0.1045 + (z > 0 ? w : -w) * 0.05, z + w); uv.push(0, 0); col.push(0.2, 0.2, 0.2); } idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }; pad(-0.874); pad(0.874);
  // A small cast shoulder under each clip remains part of the sleeper
  // beyond the range of the curved spring mesh. No extra instance batches.
  for (const rail of [-GAUGE_C, GAUGE_C]) for (const side of [-1, 1]) {
    const base = pos.length / 3, z = rail + side * .121;
    for (const dz of [-.039, .039]) for (const [x,y] of [[-.053,.093],[0,.148],[.053,.093]]) {
      pos.push(x,y,z+dz); uv.push(.5+x,.5+dz); col.push(.19,.11,.072);
    }
    idx.push(base,base+1,base+2,base+3,base+5,base+4);
    for (let j=base;j<base+2;j++) idx.push(j,j+3,j+1,j+1,j+3,j+4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}
// The same sleeper for the middle distance (raised ends, low middle, dark shoulders of the clips) and for afar (one level, 18 triangles)
function lightSleeper(far) {
  const K = far ? [[1.375, 0.074], [1.08, 0.074], [0.66, 0.074]] : [[1.375, 0.045], [1, 0.1], [0.42, 0.05]], S = [...K.map(([z, h]) => [-z, h]), ...K.map(([z, h]) => [z, h]).reverse()], pos = [], uv = [], col = [];
  const quad = (p, c) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); uv.push(p[i][2] / 2.75 * 2 + 0.5, p[i][0] + 0.5); col.push(...(c.length === 4 ? c[i] : c)); } };
  const rust = far ? [0.86, 0.69, 0.56] : [1, 0.81, 0.66], top = (z) => (Math.abs(Math.abs(z) - GAUGE_C) < 0.215 ? rust : [1, 1, 1]), foot = 0.127, w = 0.092, ends = [S[0], S.at(-1)];
  for (let i = 0; i < S.length - 1; i++) { const [z0, h0] = S[i], [z1, h1] = S[i + 1], m = far ? top((z0 + z1) / 2) : null; quad([[-w, h0, z0], [-w, h1, z1], [w, h1, z1], [w, h0, z0]], m || [top(z0), top(z1), top(z1), top(z0)]);
    if (!far) for (const s of [-1, 1]) { const a = [s * foot, -0.1, z0], b = [s * foot, -0.1, z1], c = [s * w, h1, z1], d = [s * w, h0, z0], lo = [0.22, 0.21, 0.2], hi = [0.56, 0.53, 0.5]; quad(s > 0 ? [b, a, d, c] : [a, b, c, d], s > 0 ? [lo, lo, hi, hi] : [lo, lo, hi, hi]); } }
  if (far) for (const s of [-1, 1]) { const h = 0.074, a = [s * foot, -0.1, -1.375], b = [s * foot, -0.1, 1.375], c = [s * w, h, 1.375], d = [s * w, h, -1.375]; quad(s > 0 ? [b, a, d, c] : [a, b, c, d], [0.37, 0.35, 0.33]); }
  for (const [z, h] of ends) { const s = Math.sign(z); quad([[-s * foot, -0.1, z], [s * foot, -0.1, z], [s * w, h, z], [-s * w, h, z]], [0.4, 0.4, 0.4]); }
  if (!far) for (const rail of [-GAUGE_C, GAUGE_C]) for (const side of [-1, 1]) { const z = rail + side * 0.121, a = z - 0.039, b = z + 0.039, c = [0.19, 0.11, 0.072]; for (const s of [-1, 1]) quad(s > 0 ? [[0.053, 0.088, b], [0.053, 0.088, a], [0, 0.146, a], [0, 0.146, b]] : [[-0.053, 0.088, a], [-0.053, 0.088, b], [0, 0.146, b], [0, 0.146, a]], c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
// elastic rail clip (ERC): a bent steel bar that presses the rail foot, plus its cast-iron insert
// Rail clips are a hand's width across: kept in 40 m lengths so only those near enough to see are drawn, instead of
// every clip of a 200 m block.
const CLIP_RUN = 4 * 66;
function addClips(g, all, M) {
  if (M.lite) { all.dispose(); return; }
  const src = all.instanceMatrix.array;
  for (let a = 0; a < all.count;) {
    // A station batch can jump to the start of another track. Split there
    // so the clips on one line never inherit the other line's distance.
    let n = 4;
    while (n < CLIP_RUN && a + n < all.count) {
      const i = (a + n) * 16;
      const prev = i - 4 * 16;
      if (Math.hypot(src[i+12]-src[prev+12], src[i+14]-src[prev+14]) > 1) break;
      n += 4;
    }
    const im = new THREE.InstancedMesh(all.geometry, all.material, n);
    im.instanceMatrix.array.set(src.subarray(a * 16, (a + n) * 16));
    const mid = (a + (n >> 1)) * 16;
    const centre = new THREE.Vector3(src[mid + 12], src[mid + 13], src[mid + 14]);
    im.userData.nearAt = centre;
    // World adds the same camera-dependent fade range used in the shader.
    let radiusSq = 0;
    for (let i = a * 16; i < (a + n) * 16; i += 16) {
      radiusSq = Math.max(radiusSq, (src[i+12]-centre.x)**2 + (src[i+14]-centre.z)**2);
    }
    im.userData.nearOnly = Math.sqrt(radiusSq); im.userData.clip = true;
    g.add(im);
    a += n;
  }
  all.dispose();
}
function clipGeometry(light = false) {
  // A sprung loop in the cast shoulder, curling back onto the insulated
  // rail foot. Local +Z always points outwards from the nearest rail.
  const path=new THREE.CatmullRomCurve3([
    [-.059,.018,.022],[.048,.018,.022],[.066,.033,.047],
    [.03,.052,.071],[-.04,.051,.062],[-.064,.041,.019],
    [-.036,.031,-.038],[.018,.023,-.049],[.049,.019,-.041]
  ].map(v=>new THREE.Vector3(...v)));
  const bar=new THREE.TubeGeometry(path,light?5:10,.0105,light?3:4,false);
  const insert=new THREE.BoxGeometry(.074,.052,.039).translate(0,.001,.021);
  const toe=new THREE.BoxGeometry(.088,.011,.038).translate(.006,.01,-.044);
  const parts=(light?[bar,insert]:[bar,insert,toe]).map((g,i)=>{
    g.deleteAttribute('uv');
    const colour=new THREE.Color([0x704734,0x51463f,0x312e29][i]), data=[];
    for(let j=0;j<g.attributes.position.count;j++) data.push(colour.r,colour.g,colour.b);
    g.setAttribute('color',new THREE.Float32BufferAttribute(data,3));
    return g;
  });
  return mergeGeometries(parts);
}
const clipAngle=d=>d-Math.sign(d)*GAUGE_C<0 ? PI : 0;
// Sweep a 2D profile (in d,y) along the path between s0 and s1. Returns a BufferGeometry.
export function sweep(path, s0, s1, profile, { step = 2, dOff = 0, yOff = 0, uScale = 1, vScale = 1, vOff = 0, flatV = false, closed = false, colors = null, dFn = null, light = null } = {}) {
  const pos = [], uv = [], idx = [], col = [], tun = [], p = {}, n = profile.length;
  const rows = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
  for (let r = 0; r < rows; r++) {
    const s = s0 + (s1 - s0) * r / (rows - 1); path.at(s, p);
    const rx = -Math.sin(p.h), rz = Math.cos(p.h), lat = dFn ? dFn(s) : 0; if (light) { const L = light(s); for (let i = 0; i < n; i++) tun.push(L[0], L[1]); }
    for (let i = 0; i < n; i++) { const [d, y] = profile[i], dd = d + dOff + lat; pos.push(p.x + rx * dd, p.y + y + yOff, p.z + rz * dd); uv.push(s * uScale, d * vScale + (flatV ? vOff : y * vScale)); if (colors) { const c = colors[i], k = 0.97 + 0.04 * Math.sin(s * 0.37 + i) * Math.sin(s * 0.11); col.push(c[0] * k, c[1] * k, c[2] * k); } }
  }
  const segs = closed ? n : n - 1;
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < segs; i++) { const a = r * n + i, b = r * n + ((i + 1) % n); idx.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (light) g.setAttribute('aTun', new THREE.Float32BufferAttribute(tun, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a full bed: level with the sleepers, a broad crown, and between two tracks one flat field of stones
const BALLAST = [[-3.24,-.71],[-2.53,-.388],[-1.96,-.222],[-1.47,-.22],[-.95,-.257],[-.35,-.279],
  [.35,-.279],[.95,-.257],[1.47,-.22],[1.96,-.222],[2.53,-.388],[3.24,-.71]];
const BALLAST_OPTS = { step: 4, uScale: 1 / 4.8, vScale: 1 / 5.1, vOff: 0.5, flatV: true, colors: null };
// toe of the shoulder fouled with soil, clean stone on the shoulders, rusty brake dust under the rails and in the four-foot
const BALLAST_C = [[0.72, 0.66, 0.58], [0.88, 0.86, 0.83], [1, 1, 1], [1, 1, 1], [.94,.89,.84], [.88,.84,.78], [.88,.84,.78], [.94,.89,.84], [1, 1, 1], [1, 1, 1], [0.88, 0.86, 0.83], [0.72, 0.66, 0.58]];
BALLAST_OPTS.colors = BALLAST_C;
const RAIL_C = RAIL.map(([,y])=>y>-.006 ? [.28,.23,.19] :
  y>-.049 ? [.18,.102,.065] : y>-.145 ? [.225,.096,.043] : [.125,.064,.042]);

// Smooth, irregular berms with metre-based noise. At cuts the two pieces
// evaluate the same coordinates, even when a turnout changes sample spacing.
function bed(g,path,a,b,opts) {
  const geo=sweep(path,a,b,BALLAST,{...opts,step:Math.min(opts.step,1.2)}), pos=geo.attributes.position, col=geo.attributes.color;
  const n=BALLAST.length, rows=pos.count/n, p={};
  for(let i=0;i<rows;i++){
    const s=a+(b-a)*i/(rows-1);
    path.at(s,p);
    const d=opts.dFn ? opts.dFn(s) : 0;
    for(let j=0;j<n;j++){
      const k=i*n+j, u=BALLAST[j][0], f=Math.min(1,Math.max(0,(Math.abs(u)-1.37)/1.04));
      const phase=.89*s+u*4.71+d, scatter=.63*Math.sin(phase)+.37*Math.sin(phase*2.81);
      const lateral=f*(.171*scatter+.112*Math.sin(s*.32+d+u));
      pos.setXYZ(k,pos.getX(k)-Math.sin(p.h)*lateral,
        pos.getY(k)+scatter*(.003+f*.036),pos.getZ(k)+Math.cos(p.h)*lateral);
      const shade=.95+.085*Math.sin(.17*s+u+d)+.09*scatter;
      col.setXYZ(k,col.getX(k)*shade,col.getY(k)*shade,col.getZ(k)*shade);
    }
  }
  geo.computeVertexNormals();
  if(!TRACK_MAT.lite) looseStone(g,geo,a,b,opts);
  return geo;
}

// Low-poly fractured pieces break up the shoulder silhouette. Barycentric
// interpolation on the actual bed keeps them seated even on steep banks.
function looseStone(g,geo,a,b,opts){
  const pos=geo.attributes.position,n=BALLAST.length,rows=pos.count/n;
  const random=rng(Math.floor(a*529)+Math.round((opts.dFn?.(a)||0)*91));
  const mat=new THREE.Matrix4(),rot=new THREE.Quaternion(),e=new THREE.Euler();
  const at=new THREE.Vector3(),scale=new THREE.Vector3(),tint=new THREE.Color();
  const M=TRACK_MAT;
  for(let start=a;start<b;start+=36){
    const len=Math.min(36,b-start),count=Math.ceil(len*23);
    const stones=new THREE.InstancedMesh(M.stone,M.chip,count);
    let used=0;
    for(let i=0;i<count;i++){
      const s=start+len*random(), t=(s-a)/(b-a)*(rows-1);
      if(opts.light && opts.light(s)[0]>.1) continue;
      const row=Math.min(rows-2,Math.floor(t)), f=t-row;
      const j=random()<.72 ? Math.floor(random()*3)+(random()<.5 ? 0 : n-4) : 3+Math.floor(random()*5);
      const u=random();
      if(j>=3 && j<=7 && Math.abs(s/.6-Math.round(s/.6))<.26) continue;
      const id=row*n+j, k=f+u<=1 ? id : id+n+1, v=id+1, w=id+n;
      const m=Math.abs(1-f-u),l=f+u<=1?u:1-f,r=1-m-l;
      for(let axis=0;axis<3;axis++) at.setComponent(axis,
        pos.array[k*3+axis]*m+pos.array[v*3+axis]*l+pos.array[w*3+axis]*r);
      const size=.018+random()*.025;
      at.y-=size*.11;
      scale.set(size*1.24,size*(.52+random()*.35),size*(.6+.33*random()));
      rot.setFromEuler(e.set(random()*.56-.28,random()*PI*2,random()*.54-.27));
      mat.compose(at,rot,scale);
      const c=.056+.16*random(), rust=random()<.16;
      stones.setMatrixAt(used,mat);
      stones.setColorAt(used++,tint.setRGB(c*(rust?1.21:1),c*.96,c*(rust ? .72:1.02)));
    }
    stones.count=used;
    if(!used){stones.dispose();continue;}
    stones.name='Loose ballast';stones.receiveShadow=true;
    const mid=Math.floor((start+len/2-a)/(b-a)*(rows-1))*n+5;
    stones.userData.nearAt=new THREE.Vector3().fromBufferAttribute(pos,mid);
    stones.userData.nearOnly=47;
    g.add(stones);
  }
}

export function trackChunk(path, s0, s1, { bridges = [], electrified = true, tunnels = [], mastAt = null, floor = null } = {}) {
  const g = new THREE.Group(), M = TRACK_MAT, light = tunnelLight(tunnels, s0, s1), BO = { ...BALLAST_OPTS, light, step: light ? 3 : 4 };
  // ballast, skipped over bridge decks
  let a = s0;
  const cuts = bridges.map((b) => [b.s - b.len / 2, b.s + b.len / 2]).filter(([x, y]) => y > s0 && x < s1).sort((p, q) => p[0] - q[0]);
  for (const [x, y] of cuts) { if (x > a) g.add(mk(bed(g,path,a,x,BO), M.ballast)); a = Math.max(a, y); }
  if (a < s1) g.add(mk(bed(g,path,a,s1,BO), M.ballast));
  for (const side of [-1, 1]) {
    g.add(mk(sweep(path, s0, s1, RAIL, { step: 2, dOff: side * GAUGE_C, closed: true, colors: RAIL_C, light }), M.rail, true));
    g.add(mk(sweep(path, s0, s1, CROWN, { step: 2, dOff: side * GAUGE_C, light }), M.railTop));
  }
  const sp = 0.6, n0 = Math.ceil(s0 / sp), n1 = Math.floor((s1 - 0.001) / sp), N = Math.max(0, n1 - n0 + 1);
  const sl = new THREE.InstancedMesh(M.lite ? M.sleeperGeo : M.sleepers[2], M.sleeper, N), cl = new THREE.InstancedMesh(M.clipGeo, M.clip, N * 4);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = {}, v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), q2 = new THREE.Quaternion(), e2 = new THREE.Euler(), tint = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const s = (n0 + i) * sp; path.at(s, p); e.set(0, -p.h, 0); q.setFromEuler(e);
    m4.compose(v.set(p.x, p.y - 0.272, p.z), q, one); sl.setMatrixAt(i, m4); sleeperTint(tint, Math.round(s/.6), light && light(s)); if (onSteel(cuts, s)) tint.multiplyScalar(.5); sl.setColorAt(i, tint);
    let k = 0; const rx = -Math.sin(p.h), rz = Math.cos(p.h);
    for (const d of [-GAUGE_C - 0.1, -GAUGE_C + 0.1, GAUGE_C - 0.1, GAUGE_C + 0.1]) { const qq = q2.setFromEuler(e2.set(0, -p.h + clipAngle(d), 0)); m4.compose(v.set(p.x + rx * d, p.y - 0.165, p.z + rz * d), qq, one); cl.setMatrixAt(i * 4 + k++, m4); }
  }
  sl.receiveShadow = true; sl.userData.nearOnly = 490; sl.userData.tie = !M.lite; g.add(sl); addClips(g, cl, M);
  if (electrified) g.add(oheChunk(path, s0, s1, tunnels, { mastAt, floor }));
  return g;
}
// on steel bridges lie steel or old wooden sleepers, much darker than the concrete ones
const onSteel = (cuts, s) => cuts.some(([a, b]) => s > a && s < b);
// tint in red; how far green and blue fall short of it carries the lamp glow and the darkness of a tunnel
export function sleeperTint(c, i, L) { const t=.79+.31*hash2(i,71)+.06*Math.sin(i*.21); return L ? c.setRGB(t, t - L[1], t - L[0]) : c.setRGB(t, t, t); }
function mk(geo, mat, cast = false) { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; return m; }
export const SPAN = 45, CW = 5.55, MW = 6.95;
const stagger = (k) => (k & 1 ? ZIG : -ZIG), JOIST = 2 / 5; // share of the stretches (2.7 km each) whose masts are rolled joists instead of battened channels
const joist = (s) => ((Math.floor(s / 2700) + 7) * 2654435761 >>> 0) / 4294967296 < JOIST;
// Collect OHE masts (matrices) and wires (tube vertices) for one track piece. mastAt(s) returns +1 (mast on the
// right of the track), -1 (left, rotated to face the track) or 0 (no mast here: under a canopy, on a turnout).
// adds a wire of four sides through the given points to the lists of `out`; light: lamps of a tunnel at S
export const tuber = (out, light = null) => (pts, r, S) => {
  const pos = out.pos, idx = out.idx, base = pos.length / 3, seg = 4, A = pts[0], B = pts[pts.length - 1], hx = B.x - A.x, hz = B.z - A.z, hl = Math.hypot(hx, hz), up = hl < 0.5; // droppers hang, wires run
  const px = up ? 1 : -hz / hl, pz = up ? 0 : hx / hl; out.off ||= [];
  if (out.tun) pts.forEach((P, j) => { const L = light ? light(S[j]) : [0, 0]; for (let i = 0; i < seg; i++) out.tun.push(L[0], L[1]); });
  for (const P of pts) for (let i = 0; i < seg; i++) { const a = i / seg * PI * 2, sn = Math.sin(a), cs = Math.cos(a), ox = cs * px, oy = up ? 0 : sn, oz = cs * pz + (up ? sn : 0); out.off.push(ox, oy, oz); pos.push(P.x + ox * r, P.y + oy * r, P.z + oz * r); }
  for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const a = base + j * seg + i, b = base + j * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
};
export function wireGeo(o) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(o.off || [], 3)); if (o.tun) g.setAttribute('aTun', new THREE.Float32BufferAttribute(o.tun, 2)); { const F = o.off || [], N = new Int8Array(F.length / 3 * 4); for (let i = 0, j = 0; i < F.length; i += 3, j += 4) { N[j] = Math.round(F[i] * 127); N[j + 1] = Math.round(F[i + 1] * 127); N[j + 2] = Math.round(F[i + 2] * 127); } g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); } /* never worked out from the corners: far from the zero point a thin wire has no breadth in 24 bits, and a zero normal draws black */ g.setIndex(o.idx); return g; }
export const oheList = () => ({ masts: [[], [], [], []], weights: [], guys: [], plates: [], pos: [], idx: [] });
export function oheCollect(path, s0, s1, tunnels, dFn, mastAt, out, o = {}) {
  const p = {}, dF = dFn || (() => 0), side = mastAt || (() => 1);
  const inTunnel = (s) => tunnels.some((t) => s > t.s0 - 2 && s < t.s1 + 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), anchors = [];
  for (let k = Math.ceil(s0 / SPAN); k <= Math.floor((s1 - 0.001) / SPAN); k++) {
    const s = k * SPAN, pull = ((k % 30) + 30) % 30 === 7; if (inTunnel(s)) continue; const sd = side(s); if (!sd) continue;
    path.at(s, p); const d = dF(s); e.set(0, -p.h + (sd < 0 ? PI : 0), 0); q.setFromEuler(e);
    { const m = new THREE.Matrix4().compose(v.set(p.x - Math.sin(p.h) * d, p.y, p.z + Math.cos(p.h) * d), q, one); out.masts[(joist(s) && !pull ? 2 : 0) + (sd * stagger(k) < 0 ? 1 : 0)].push(m); out.plates.push([m, s]); if (pull) { out.weights.push(m); anchors.push([k, sd]); if (!o.floor?.(s, d + sd * MZ)) out.guys.push(m); } }
  }
  const pos = out.pos, idx = out.idx, light = tunnelLight(tunnels, s0, s1); if (light) out.tun ||= new Array(pos.length / 3 * 2).fill(0);
  const addTube = out.tube = tuber(out, light);
  // under a tunnel's crown the messenger wire runs lower
  const mw0 = (k) => (inTunnel(k * SPAN) ? 6.3 : MW), mwY = (k, t) => { const a = mw0(k), b = mw0(k + 1), y = a + (b - a) * t; return y - (y - CW) * 0.893 * 4 * t * (1 - t); };
  const pt = (s, d, up) => path.world(s, d + dF(s), up, new THREE.Vector3());
  // from the tensioning weights both wires run in to the next support
  for (const [k, sd] of anchors) { const s = k * SPAN, n = 6, far = s + sd * (SPAN - 0.4); if (far < 0 || far > path.length || inTunnel(far)) continue; for (const [y0, y1] of [[WIRE_ON[1], MW + 0.03], [WIRE_ON[2], CW + 0.22]]) { const P = [], S = []; for (let i = 0; i <= n; i++) { const t = i / n, x = s + sd * (WIRE_ON[0] + (SPAN - 0.4 - WIRE_ON[0]) * t); P.push(pt(x, sd * MZ + (stagger(k + sd) + sd * 0.1 - sd * MZ) * t, y0 + (y1 - y0) * t - 0.1 * 4 * t * (1 - t))); S.push(x); } addTube(P, 0.008, S); } }
  for (let k = Math.floor(s0 / SPAN); k * SPAN < s1; k++) {
    const sa = Math.max(k * SPAN, s0), sb = Math.min((k + 1) * SPAN, s1);
    if (sb - sa < 0.5) continue;
    const cw = [], mw = [], ss = [], n = Math.max(2, Math.ceil((sb - sa) / 5));
    for (let i = 0; i <= n; i++) {
      const s = sa + (sb - sa) * i / n, t = (s - k * SPAN) / SPAN, d = stagger(k) * (1 - t) + stagger(k + 1) * t;
      cw.push(pt(s, d, CW)); mw.push(pt(s, d, mwY(k, t))); ss.push(s);
      if (i > 0 && i < n && i % 2 === 0) addTube([pt(s, d, CW), pt(s, d, mwY(k, t))], 0.005, [s, s]);
    }
    addTube(cw, 0.008, ss); addTube(mw, 0.008, ss);
    // earth wire from mast top to mast top
    const ea = !inTunnel(k * SPAN) && side(k * SPAN), eb = !inTunnel((k + 1) * SPAN) && side((k + 1) * SPAN); if (ea && ea === eb) { const ew = [], es = []; for (let i = 0; i <= 3; i++) { const s = sa + (sb - sa) * i / 3, t = (s - k * SPAN) / SPAN; ew.push(pt(s, ea * EZ, EARTH - 0.32 * 4 * t * (1 - t))); es.push(s); } addTube(ew, 0.007, es); }
  }
}
// masts of one chunk with their lacing, tensioning weights and number plates
function addMasts(g, col, M) {
  for (const [list, geo] of [...col.masts.map((q, i) => [q, q.length && mastGeo(M.lite, i >> 1, !!(i & 1))]), [col.weights, weightsGeo(M.lite)], [col.guys, guyGeo()]]) if (list.length) { const inst = new THREE.InstancedMesh(geo, M.mast, list.length); list.forEach((m, i) => inst.setMatrixAt(i, m)); inst.castShadow = inst.receiveShadow = true; inst.userData.shadeTo = geo === guyGeo() ? 0 : 1; g.add(inst); }
  if (col.plates.length && !M.lite) { const p = platesMesh(col.plates); p.userData.nearAt = new THREE.Vector3().setFromMatrixPosition(col.plates[col.plates.length >> 1][0]); p.userData.nearOnly = 190; g.add(p); }
}
function oheChunk(path, s0, s1, tunnels, o = {}) {
  const g = new THREE.Group(), M = TRACK_MAT, col = oheList();
  oheCollect(path, s0, s1, tunnels, o.dFn || null, o.mastAt || null, col, o); addMasts(g, col, M);
  g.add(new THREE.Mesh(wireGeo(col), M.wire));
  return g;
}

// All network tracks other than the surveyed main line (second main, loops, turnouts, goods siding, branch) for
// one chunk, merged per material so a busy station costs the same handful of draw calls as plain line.
export function netTrackChunk(...a) { const it = netTrackGen(...a); let r; while (!(r = it.next()).done); return r.value; }
export function* netTrackGen(path, s0, s1, net, { bridges = [], electrified = true, tunnels = [] } = {}) {
  const g = new THREE.Group(), M = TRACK_MAT, geo = { ballast: [], rail: [], top: [] }, geoO = { ballast: [], rail: [], top: [] }, slp = [], slpO = [], light = tunnelLight(tunnels, s0, s1), ohe = oheList(), buffers = [];
  // turnouts and loop tracks are drawn with a polygon offset so where they overlap the main line (near the switch toes,
  // ballast shoulders) the main line always wins the depth test instead of flickering on low-precision depth buffers
  const off = (k) => offMat(k);
  const cutsAll = bridges.map((b) => [b.s - b.len / 2, b.s + b.len / 2]).sort((p, q) => p[0] - q[0]);
  for (const sec of net.graph.sections) {
    if (sec.line === 'L1' || sec.s1 <= s0 || sec.s0 >= s1) continue;
    const a = Math.max(s0, sec.s0), b = Math.min(s1, sec.s1); if (b - a < 0.2) continue;
    yield;
    const dFn = (s) => sec.d(s), main = sec.kind === 'main', yb = main ? 0 : -0.02, G = main ? geo : geoO, SL = main ? slp : slpO;
    let x0 = a;
    const st = sec.d0 === sec.d1 ? 2 : 1.5;
    const bOpts = { ...BALLAST_OPTS, step: sec.d0 === sec.d1 ? 4 : 1.5, dFn, yOff: yb, light };
    for (const [x, y] of cutsAll) { if (y <= a || x >= b) continue; if (x > x0) G.ballast.push(bed(g,path,x0,x,bOpts)); x0 = Math.max(x0, y); }
    if (x0 < b) G.ballast.push(bed(g,path,x0,b,bOpts));
    for (const side of [-1, 1]) {
      G.rail.push(sweep(path, a, b, RAIL, { step: st, dOff: side * GAUGE_C, closed: true, colors: RAIL_C, dFn, light }));
      G.top.push(sweep(path, a, b, CROWN, { step: st, dOff: side * GAUGE_C, dFn, light }));
    }
    yield;
    for (let s = Math.ceil(a / 0.6) * 0.6; s < b; s += 0.6) {
      const d = dFn(s);
      // a turnout shares bearers with the track it leaves: skip its own sleepers where they would lie on top of another track's
      if (sec.turnout && net.graph.at(s).some((t) => t !== sec && s >= t.s0 && s <= t.s1 && Math.abs(t.d(s) - d) < 2.8)) continue;
      SL.push([s, d, Math.atan(dFn(s + 0.5) - dFn(s - 0.5)), yb]);
    }
    if (electrified && sec.kind !== 'siding') oheCollect(path, a, b, tunnels, dFn, sec.turnout ? () => 0 : (s) => net.mastSide(s, dFn(s), sec), ohe, { floor: (s, d) => net.platAt(s, d) });
    if (sec.line === 'G1' && !sec.next.length && sec.s1 <= s1 && sec.s1 >= s0) buffers.push([sec.s1, sec.d1]);
  }
  for (const [GG, o] of [[geo, false], [geoO, true]]) for (const [k, mk, cast] of [['ballast', 'ballast', false], ['rail', 'rail', true], ['top', 'railTop', false]]) if (GG[k].length) { yield; const m = new THREE.Mesh(mergeGeometries(GG[k]), o ? off(mk) : M[mk]); m.receiveShadow = true; m.castShadow = cast; m.userData.shadeTo = 0; g.add(m); GG[k].forEach((x) => x.dispose()); }
  for (const [list, o] of [[slp, false], [slpO, true]]) if (list.length) { yield; yield* sleepers(list, o); }
  function* sleepers(slp, o) {
    const sl = new THREE.InstancedMesh(M.lite ? M.sleeperGeo : M.sleepers[2], o ? off('sleeper') : M.sleeper, slp.length), cl = new THREE.InstancedMesh(M.clipGeo, o ? off('clip') : M.clip, slp.length * 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = {}, v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), tint = new THREE.Color(), q2 = new THREE.Quaternion(), e2 = new THREE.Euler();
    for (let i = 0; i < slp.length; i++) { const [s, d, yaw, yb] = slp[i]; if (i % 220 === 219) yield;
      path.at(s, p); const h = p.h + yaw, rx = -Math.sin(p.h), rz = Math.cos(p.h), cx = p.x + rx * d, cz = p.z + rz * d;
      q.setFromEuler(e.set(0, -h, 0)); m4.compose(v.set(cx, p.y - 0.272 + yb, cz), q, one); sl.setMatrixAt(i, m4); sleeperTint(tint, Math.round(s/.6), light && light(s)); if (onSteel(cutsAll, s)) tint.multiplyScalar(.5); sl.setColorAt(i, tint);
      const ux = -Math.sin(h), uz = Math.cos(h); let k = 0;
      for (const dd of [-GAUGE_C - 0.1, -GAUGE_C + 0.1, GAUGE_C - 0.1, GAUGE_C + 0.1]) { q2.setFromEuler(e2.set(0, -h + clipAngle(dd), 0)); m4.compose(v.set(cx + ux * dd, p.y - 0.165 + yb, cz + uz * dd), q2, one); cl.setMatrixAt(i * 4 + k++, m4); }
    }
    sl.receiveShadow = true; sl.userData.nearOnly = 490; sl.userData.tie = !M.lite; g.add(sl); addClips(g, cl, M);
  }
  addMasts(g, ohe, M);
  if (electrified) for (let k = Math.ceil(s0 / SPAN); k * SPAN < s1 - 0.001; k++) { // portals over the yards
    const po = net.portalAt(k); if (!po) continue; yield; const at = path.at(k * SPAN, {}), [main, brace] = portalGeo(po.ds, po.a, po.z, M.lite, po.posts, stagger(k));
    for (const [q, cast] of [[main, true], [brace, false]]) if (q) { q.rotateY(-at.h); q.translate(at.x, at.y, at.z); const o = new THREE.Mesh(q, M.mast); o.castShadow = cast; o.userData.shadeTo = 1; o.receiveShadow = true; if (q === brace) { o.userData.nearOnly = 230; o.userData.nearAt = new THREE.Vector3(at.x, at.y, at.z); } g.add(o); yield; }
  }
  if (ohe.pos.length) g.add(new THREE.Mesh(wireGeo(ohe), M.wire));
  for (const [s, d] of buffers) { // buffer stop at the dead end of the goods siding
    const p = path.world(s, d, 0), f = new THREE.Group(); f.position.set(p.x, p.y, p.z); f.rotation.y = -p.h;
    const bm = new THREE.MeshStandardMaterial({ color: 0xb8261c, roughness: 0.6 }); bm.userData.own = true;
    const blk = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 3.0), bm); blk.position.set(0.4, 0.3, 0); blk.castShadow = true; f.add(blk);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 2.6), M.clip); beam.position.set(0.05, 0.8, 0); f.add(beam); g.add(f);
  }
  return g;
}
