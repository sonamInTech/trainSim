// Trees far off are pictures, taken once from the real 3D trees when a drive begins: from eight sides, and from the level as
// well as from above. Each picture always faces the camera and changes with the side one looks from, so a tree stays round and
// solid from a train, from a hill or from the high outside camera, for two triangles instead of 1,500. A second, small sheet
// holds which way the leaves face, so the sun lights the picture like the crown itself.
// Four pictures cover the full circle: seen from behind, a crown has the same outline the other way round.
import { THREE } from '../lib/util.js';
import { TREES, initTrees } from './trees.js';
import { leafAtlas, sunThrough, selfGlow, LEAF_SHINE, TREE_LOD, WOOD_LOD, DEEP_LOD, DITHER } from './foliage.js';
import { NATURAL_GREEN, SNOWY } from './look.js';

const SIDES = 4, TURN = Math.PI / 4, HIGH = 0.47, PAD = 5, MOST = 128; // HIGH: how steeply the upper row looks down (27 degrees); PAD: empty dots round a picture; MOST: forms of trees in all
const LOW = new Set(['shrub', 'thicket', 'dryshrub', 'bougain', 'banana', 'log', 'snag']); // small things are seen from nearer: more dots a metre
const ROOM = { mobile: 2, low: 2, medium: 3.6, high: 4.2, ultra: 9 }; // size of the sheet in million dots (6 bytes each: 25 MB on High)
const S = { r: null, night: { value: 0 }, grain: null, pic: { value: null }, shade: null, list: [], id: {}, want: new Set(), due: false, late: [], faces: { value: null }, size: { value: new THREE.Vector2(1, 1) }, table: null, mat: null, unit: null };
export function treePhotographer(r, night, grain) { S.r = r; S.night = night; S.grain = grain; }
// the kinds of trees a new drive will show; one that was not foreseen is added when it turns up, and all pictures are taken again
export function wantTrees(kinds) { initTrees(); S.want = new Set([...kinds].filter((k) => TREES[k])); S.late = []; S.due = true; }

// size of the pictures of one tree in metres: half width, top, and for the view from above its lowest and highest point
function extent(g) {
  const P = g.attributes.position, sn = Math.sin(HIGH), cs = Math.cos(HIGH), c = [], v = new THREE.Vector3(); for (let k = 0; k < SIDES; k++) c.push([Math.cos(k * TURN), Math.sin(k * TURN)]);
  let w = 0, top = 0, lo = 0, hi = 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (v.y > top) top = v.y; for (const [a, b] of c) { const x = Math.abs(v.x * a - v.z * b), z = Math.abs(v.x * b + v.z * a); if (x > w) w = x; if (z > w) w = z; const n = v.y * cs - z * sn, m = v.y * cs + z * sn; if (n < lo) lo = n; if (m > hi) hi = m; } }
  return { w, top, lo, hi };
}
// the number of a form is given once and stays, so what is already built keeps its trees when new pictures are taken
function number(kind, v) { const all = TREES[kind].length, L = (S.id[kind] ||= []); v %= all; if (L[v] === undefined) { const g = TREES[kind][v]; L[v] = S.list.length; S.list.push({ kind, g, ...extent(g) }); } return L[v]; }
const sheetOf = (W, H, o) => new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o });
const FLAT = 'varying vec2 u; uniform vec2 k; void main() { u = uv * k; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }', LEAFY = 'varying vec2 u; varying vec3 n; varying float d; uniform float r; void main() { u = uv; n = mat3(viewMatrix) * normal.xyz; vec4 p = modelViewMatrix * vec4(position, 1.0); d = 0.5 + 0.35 * (p.z + 1.0) / r; gl_Position = projectionMatrix * p; }';
// takes the pictures if they are due; called before a frame is drawn
export function photographTrees() {
  if (!S.due || !S.r) return; S.due = false; const G = window.__gfx || {}, R = S.r, list = []; for (const kind of S.want) TREES[kind].forEach((g, v) => list.push(S.list[number(kind, v)])); if (!list.length) return; if (S.sheets) for (const o of S.sheets) o.dispose(); /* the old ones first: the tablet has little room */
  // as many dots a metre as the sheet has room for; the giants get fewer, their leaves are larger
  const room = (G.memory ? 2.6 : ROOM[G.preset] || ROOM.high) * 1e6, weigh = (q) => { let a = 0; for (const b of list) { b.px = q * (LOW.has(b.kind) ? 1.7 : Math.min(1, Math.sqrt(11.5 / b.top))); b.w0 = Math.ceil(2 * b.w * b.px / 2) * 2 + 2 * PAD; b.h0 = Math.ceil(b.top * b.px) + 2 * PAD; b.h1 = Math.ceil((b.hi - b.lo) * b.px) + 2 * PAD; b.low = Math.floor(b.lo * b.px) - PAD; b.W = b.w0 * SIDES; b.H = b.h0 + b.h1; a += b.W * b.H; } return a; };
  let q = 14; for (let i = 0; i < 4; i++) { const a = weigh(q) * 1.12; if (a <= room) break; q *= Math.sqrt(room / a); } weigh(q);
  // one block a tree, laid in rows on one sheet
  const order = [...list].sort((a, b) => b.H - a.H), lay = (W) => { let x = 0, y = 0, row = 0; for (const b of order) { if (x + b.W > W) { x = 0; y += row; row = 0; } b.x = x; b.y = y; x += b.W; row = Math.max(row, b.H + (b.H & 1)); } return y + row; };
  const most = Math.min(4096, R.capabilities.maxTextureSize), wide = Math.max(...list.map((b) => b.W)), tall = Math.max(...list.map((b) => b.H)); let best = null; for (let W = wide + (wide & 1); W <= most; W += 32) { const H = lay(W); if (H <= most && (!best || W * H < best[0] * best[1])) best = [W, H]; } best ||= [most, lay(most)]; lay(best[0]);
  const [W, H] = best, sheet = sheetOf(W, H, { minFilter: THREE.LinearMipmapLinearFilter }), T = sheet.texture; T.colorSpace = THREE.SRGBColorSpace; const faces = sheetOf(W / 2, H / 2, { format: THREE.RGFormat, minFilter: THREE.LinearMipmapLinearFilter }), F = faces.texture;
  const mW = wide * 2, mH = tall * 2, big = sheetOf(mW, mH, { depthBuffer: true }), big2 = sheetOf(mW, mH, { depthBuffer: true }), one = 1 / mW; big.texture.colorSpace = THREE.SRGBColorSpace;
  const leaf = new THREE.MeshBasicMaterial({ map: leafAtlas(), vertexColors: true, alphaTest: 0.36, side: THREE.DoubleSide, fog: false }); leaf.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + SNOWY); }; leaf.customProgramCacheKey = () => 'bake1';
  const face = new THREE.ShaderMaterial({ uniforms: { map: { value: leafAtlas() }, r: { value: 1 } }, side: THREE.DoubleSide, vertexShader: LEAFY, fragmentShader: 'varying vec2 u; varying vec3 n; varying float d; uniform sampler2D map; void main() { if (texture2D(map, u).a < 0.36) discard; gl_FragColor = vec4(normalize(n).xy * 0.5 + 0.5, d, 1.0); }' });
  const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, k: { value: new THREE.Vector2() } }, vertexShader: FLAT, fragmentShader: 'varying vec2 u; ' + fragmentShader, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  // the direction reaches a little beyond the leaves, or the edge of a crown would look at the camera
  const spread = pass({ t: { value: big2.texture } }, 'uniform sampler2D t; void main() { vec4 s = vec4(0.0); vec2 d = 1.0 / vec2(textureSize(t, 0)); for (float i = -7.0; i <= 7.0; i += 2.0) for (float j = -7.0; j <= 7.0; j += 2.0) { vec4 q = texture2D(t, u + d * vec2(i, j)); s += vec4(q.rgb, 1.0) * q.a * exp(-0.09 * (i * i + j * j)); } gl_FragColor = s.a > 0.0 ? s / s.a : vec4(0.5, 0.5, 1.0, 1.0); }');
  // what lies deeper in the crown than the leaves round and above it is in their shade; m: metres of the full depth, p: dots a metre
  const copy = pass({ t: { value: big.texture }, f: { value: big2.texture }, m: { value: 1 }, p: { value: 1 } }, `uniform sampler2D t, f; uniform float m, p; void main() { vec2 one = 1.0 / vec2(textureSize(t, 0)); vec4 c = texture2D(t, u), o = texture2D(f, u);
    if (c.a > 0.0 && o.a > 0.0) { float own = o.b / o.a, s = 0.0, w = 0.0; /* always two leaves facing each other across the dot, or the round edge of a crown would count as a hollow */ for (float i = -2.5; i <= 2.5; i += 1.0) for (float j = 0.4; j <= 3.0; j += 1.0) { vec2 e = one * vec2(i, j) * p * 0.34; vec4 q = texture2D(f, u + e), z = texture2D(f, u - e); if (q.a * z.a > 0.0) { s += clamp((0.6 * q.b / q.a + 0.4 * z.b / z.a - own) * m, -1.2, 2.0); w += 1.0; } } c.rgb *= clamp(0.94 - 0.5 * s / max(w, 1.0), 0.34, 1.2); } gl_FragColor = c; }`);
  const was = [R.getRenderTarget(), R.getClearColor(new THREE.Color()), R.getClearAlpha(), R.getScissorTest(), R.autoClear, R.shadowMap.autoUpdate], scene = new THREE.Scene(), flat = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), copy), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -80, 80), m = new THREE.Mesh(list[0].g, leaf); quad.frustumCulled = m.frustumCulled = false; scene.add(m); flat.add(quad);
  const area = (rt, x, y, w, h) => { rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h); rt.scissorTest = true; R.setRenderTarget(rt); }; R.autoClear = R.shadowMap.autoUpdate = false;
  R.setClearColor(0x808080, 1); area(faces, 0, 0, W / 2, H / 2); R.clear(); R.setClearColor(0x000000, 0); area(sheet, 0, 0, W, H); R.clear();
  list.forEach((b, n) => { // each picture is drawn at twice its size and laid on the sheet at half of it: soft edges, no lost twigs
    m.geometry = b.g; face.uniforms.r.value = b.w; copy.uniforms.m.value = b.w / 0.35; copy.uniforms.p.value = b.px * 2; const d = b.g.drawRange, d0 = [d.start, d.count], s = b.g.userData.shade; if (s) b.g.setDrawRange(0, s[2]);
    for (const [to, mat] of [[big, leaf], [big2, face]]) { area(to, 0, 0, b.W * 2, b.H * 2); R.clear(); m.material = mat; for (let row = 0; row < 2; row++) for (let k = 0; k < SIDES; k++) { const E = row ? HIGH : 0, a = k * TURN, h = row ? b.h1 : b.h0, y0 = row ? b.low : -PAD, hw = b.w0 / 2 / b.px; Object.assign(cam, { left: -hw, right: hw, bottom: y0 / b.px, top: (y0 + h) / b.px }); cam.position.set(Math.sin(a) * Math.cos(E), Math.sin(E), Math.cos(a) * Math.cos(E)); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); area(to, k * b.w0 * 2, (row ? b.h0 : 0) * 2, b.w0 * 2, h * 2); R.render(scene, cam); } }
    b.g.setDrawRange(...d0); if (n === list.length - 1) T.generateMipmaps = F.generateMipmaps = true; for (const [mat, to, z] of [[copy, sheet, 1], [spread, faces, 2]]) { quad.material = mat; mat.uniforms.k.value.set(b.W * 2 * one, b.H * 2 / mH); area(to, b.x / z, b.y / z, b.W / z, b.H / z); R.render(flat, cam); }
  });
  for (const t of [sheet, faces]) t.scissorTest = false; R.autoClear = was[4]; R.shadowMap.autoUpdate = was[5]; R.setScissorTest(was[3]); R.setRenderTarget(was[0]); R.setClearColor(was[1], was[2]); { const p = R.getPixelRatio(), c = R.domElement; R.setViewport(0, 0, c.width / p, c.height / p); }
  for (const o of [big, big2, leaf, face, copy, spread, quad.geometry]) o.dispose(); S.sheets = [sheet, faces];
  // where the pictures of each tree lie, read by the shader: x, y, width, height of the level row; height and lowest row of the upper one, metres a dot, half width
  make(); const D = S.table.image.data; D.fill(0); for (const b of list) { const i = S.list.indexOf(b); D.set([b.x, b.y, b.w0, b.h0], i * 4); D.set([b.h1, b.low, 1 / b.px, b.w], (MOST + i) * 4); } S.table.needsUpdate = true;
  S.mat.map = S.pic.value = T; S.faces.value = F; S.size.value.set(W, H);
}
function make() {
  if (S.mat) return; S.table = new THREE.DataTexture(new Float32Array(MOST * 8), MOST, 2, THREE.RGBAFormat, THREE.FloatType); const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.colorSpace = THREE.SRGBColorSpace; none.needsUpdate = true; S.faces.value = none;
  // two flat cards, the one for the level and the one from above: only the one in use has a size
  const unit = S.unit = new THREE.BufferGeometry(), q = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]], put = (name, n, f) => unit.setAttribute(name, new THREE.Float32BufferAttribute([0, 1].flatMap((z) => q.flatMap(([x, y]) => f(x, y, z))), n)); put('position', 3, (x, y, z) => [x, y, z]); put('normal', 3, () => [0, 1, 0]); put('uv', 2, (x, y) => [x + 0.5, y]); unit.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const mat = S.mat = new THREE.MeshStandardMaterial({ map: none, alphaTest: 0.43, side: THREE.DoubleSide, roughness: 0.85, emissive: 0x070b04 });
  mat.onBeforeCompile = (sh) => { // aTree: number of the tree, plus 256 when a real tree takes over close by, 512 when that one stands in a wood, 768 when deep inside
    Object.assign(sh.uniforms, { uTreeLod: TREE_LOD, uNightL: S.night, uTrees: { value: S.table }, uFaces: S.faces, uSheet: S.size, uGrain: { value: S.grain ? S.grain() : null } });
    sh.vertexShader = `attribute float aTree; uniform highp sampler2D uTrees; uniform vec3 uTreeLod; uniform vec2 uSheet; varying float vLod, vEdge, vRow, vTurn; varying vec4 vPic; varying vec3 vRight, vRise; varying vec4 vBack; vec3 cardAt;\n` + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
  { float tree = mod(aTree, 256.0), kind = floor(aTree / 256.0 + 0.001); vec4 A = texelFetch(uTrees, ivec2(int(tree), 0), 0), B = texelFetch(uTrees, ivec2(int(tree), 1), 0);
    vec3 foot = instanceMatrix[3].xyz, rel = cameraPosition - foot; float away = length(rel.xz), wide = length(instanceMatrix[0].xyz), tall = length(instanceMatrix[1].xyz); vec2 tc = rel.xz / max(away, 0.01); vec3 right = vec3(tc.y, 0.0, -tc.x);
    float wr = kind > 2.5 ? ${DEEP_LOD.toFixed(2)} : kind > 1.5 ? ${WOOD_LOD.toFixed(2)} : 1.0; vLod = min(kind, 1.0) * (1.0 - smoothstep(uTreeLod.x * wr, uTreeLod.y * wr, away)); vEdge = 1.0 - smoothstep(uTreeLod.z * 0.86, uTreeLod.z, away);
    /* from which side: eight pictures round the tree, one melting into the next */
    float side = atan(dot(tc, instanceMatrix[0].xz), dot(tc, instanceMatrix[2].xz)) / ${TURN.toFixed(6)} + 8.0, k0 = mod(floor(side), 8.0), k1 = mod(k0 + 1.0, 8.0); vTurn = smoothstep(0.3, 0.7, fract(side));
    /* from how high: every tree changes at an angle of its own, so never all at once */
    float e = atan(rel.y - 0.35 * A.w * B.z * tall, away), own = fract(sin(dot(foot.xz, vec2(12.9898, 78.233))) * 437.5453); vRow = smoothstep(0.0, 0.008, e - mix(0.16, 0.29, own)); float up = position.z;
    vec2 size = vec2(A.z, mix(A.w, B.x, up)); vBack.xy = vec2(k0 >= 4.0 ? -1.0 : 1.0, k1 >= 4.0 ? -1.0 : 1.0); vec2 u = 0.5 + (uv.x - 0.5) * vBack.xy;
    vec2 px = A.x + (mod(vec2(k0, k1), 4.0) + u) * A.z; float py = A.y + up * A.w + uv.y * size.y; vPic = vec4(px.x, py, px.y, py) / uSheet.xyxy;
    float x = position.x * A.z * B.z * wide, y = (uv.y * size.y + mix(-${PAD.toFixed(1)}, B.y, up)) * B.z * tall; vec3 rise = vec3(0.0, 1.0, 0.0); vBack.zw = vec2(x, y) + own * 40.0;
    if (up > 0.5) { rise = vec3(-tc.x * sin(e), cos(e), -tc.y * sin(e)); y *= (cos(e) + 0.2 * sin(e)) / ${(Math.cos(HIGH) + 0.2 * Math.sin(HIGH)).toFixed(5)}; }
    cardAt = right * x + rise * y; if (up > 0.5) cardAt += normalize(rel - cardAt) * B.w * 0.8 * wide; /* stands where the front of the crown is, so the ground before the tree does not cut it */
    if (vLod >= 1.0 || vEdge <= 0.0 || (up > 0.5 ? vRow <= 0.0 : vRow >= 1.0)) cardAt = vec3(0.0); vRow = up > 0.5 ? vRow : -1.0 - vRow;
    /* the axes of the picture, for the direction of its leaves */
    vRight = mat3(viewMatrix) * right; vRise = mat3(viewMatrix) * (up > 0.5 ? vec3(-tc.x * ${Math.sin(HIGH).toFixed(5)}, ${Math.cos(HIGH).toFixed(5)}, -tc.y * ${Math.sin(HIGH).toFixed(5)}) : vec3(0.0, 1.0, 0.0)); }`)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = vRise;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(instanceMatrix[3].xyz + cardAt, 1.0); gl_Position = projectionMatrix * mvPosition;')
      .replace('#include <worldpos_vertex>', '#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0\n vec4 worldPosition = vec4(instanceMatrix[3].xyz + cardAt, 1.0);\n#endif');
    sh.fragmentShader = 'uniform float uNightL; uniform sampler2D uFaces, uGrain; uniform vec2 uSheet; varying float vLod, vEdge, vRow, vTurn; varying vec4 vPic; varying vec3 vRight, vRise; varying vec4 vBack;\n' + DITHER + sh.fragmentShader.replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
  vec2 way = (texture2D(uFaces, vPic.xy).rg * 2.0 - 1.0) * vec2(vBack.x, 1.0); { vec4 two = vec4(dFdx(vPic.zw), dFdy(vPic.zw)); if (vTurn > 0.0) way = mix(way, (textureGrad(uFaces, vPic.zw, two.xy, two.zw).rg * 2.0 - 1.0) * vec2(vBack.y, 1.0), vTurn); } way *= 1.22; way *= min(1.0, 0.94 / (length(way) + 1e-4));
  vec3 normal = normalize(vRight * way.x + vRise * way.y + cross(vRight, vRise) * sqrt(max(0.02, 1.0 - dot(way, way)))), nonPerturbedNormal = normal;`).replace('#include <map_fragment>', `
  { float dz = ign(gl_FragCoord.xy); if (dz < vLod || dz >= vEdge) discard; if (vRow > 0.0 ? ign(gl_FragCoord.yx + 31.0) >= vRow : ign(gl_FragCoord.yx + 31.0) < -1.0 - vRow) discard;
    vec4 pic = texture2D(map, vPic.xy, -0.5), two = vec4(dFdx(vPic.zw), dFdy(vPic.zw)); if (vTurn > 0.0) pic = mix(pic, textureGrad(map, vPic.zw, two.xy * 0.7, two.zw * 0.7), vTurn); /* empty dots are black: dividing by the share of leaves gives the leaves' own colour right up to the edge of a crown */
    vec2 tx = vPic.xy * uSheet, dx = dFdx(tx), dy = dFdy(tx); float lv = 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-9), near = clamp(-lv, 0.0, 1.0); lv = max(0.0, lv);
    /* single leaves: a grain as fine as the screen shows, never finer than a leaf */
    vec2 mx = dFdx(vBack.zw), my = dFdy(vBack.zw); float z = log2(max(0.07, sqrt(0.5 * (dot(mx, mx) + dot(my, my))))), z0 = floor(z); vec2 g0 = vBack.zw * exp2(-z0) / 96.0; float grain = mix(textureLod(uGrain, g0, 0.0).r, textureLod(uGrain, g0 * 0.5, 0.0).r, z - z0) - 0.5;
    diffuseColor.rgb *= pic.rgb / max(pic.a, 0.03) * max(0.25, 1.0 + grain * 2.3); diffuseColor.a = (pic.a + grain * 0.9 * near * (1.0 - abs(pic.a * 2.0 - 1.0))) * (1.0 + lv * 0.3) * (1.0 - 0.8 * vTurn * (1.0 - vTurn)); }`).replace('#include <color_fragment>', '#include <color_fragment>\n' + NATURAL_GREEN)
      .replace('#include <lights_fragment_end>', sunThrough(0.288).replace('0.9 * thru', '(1.5 + 1.5 * dot(way, way)) * thru') + LEAF_SHINE).replace('#include <emissivemap_fragment>', selfGlow(0.05));
  };
  mat.customProgramCacheKey = () => 'woods9';
  // The shadow of a tree: its picture from the side of the sun, on one card through the middle of the crown, square to the light. In the finest
  // map (uFirst) only where no real tree stands in its place.
  S.shade = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uPic: S.pic, uTrees: { value: S.table }, uSheet: S.size, uTreeLod: TREE_LOD, uEye: CARD.eye, uTo: CARD.to, uFirst: { value: 0 } }, vertexShader: `attribute float aTree; uniform highp sampler2D uTrees; uniform vec2 uSheet; uniform vec3 uTreeLod, uEye, uTo; uniform float uFirst; varying vec2 vPic;
  void main() { float tree = mod(aTree, 256.0), kind = floor(aTree / 256.0 + 0.001); vec4 A = texelFetch(uTrees, ivec2(int(tree), 0), 0), B = texelFetch(uTrees, ivec2(int(tree), 1), 0); vec3 foot = instanceMatrix[3].xyz; float wide = length(instanceMatrix[0].xyz), tall = length(instanceMatrix[1].xyz), flat_ = max(length(uTo.xz), 1e-4), sn = uTo.y, cs = flat_; vec2 tc = uTo.xz / flat_; vec3 right = vec3(tc.y, 0.0, -tc.x) * sign(projectionMatrix[0][0]) /* in the mirrored view of probes.js the card turns round, or only its back is there and it is not drawn */, rise = vec3(-tc.x * sn, cs, -tc.y * sn);
    float k = mod(floor(atan(dot(tc, instanceMatrix[0].xz), dot(tc, instanceMatrix[2].xz)) / ${TURN.toFixed(6)} + 8.5), 8.0), up = step(0.22, sn), wr = kind > 2.5 ? ${DEEP_LOD.toFixed(2)} : kind > 1.5 ? ${WOOD_LOD.toFixed(2)} : 1.0; vec2 size = vec2(A.z, mix(A.w, B.x, up)); float u = 0.5 + (uv.x - 0.5) * (k >= 4.0 ? -1.0 : 1.0);
    vPic = vec2(A.x + (mod(k, 4.0) + u) * A.z, A.y + up * A.w + uv.y * size.y) / uSheet; float top = A.w * B.z * tall, w = B.w * wide, y = (uv.y * size.y + mix(-${PAD.toFixed(1)}, B.y, up)) * B.z * tall; y *= up > 0.5 ? (top * cs + 1.5 * w * sn) / (top * ${Math.cos(HIGH).toFixed(4)} + 1.5 * w * ${Math.sin(HIGH).toFixed(4)}) : cs;
    vec3 at = foot + right * (position.x * A.z * B.z * wide) + rise * y + uTo * (0.5 * top * sn); if (uFirst > 0.5 && kind > 0.5 && distance(uEye.xz, foot.xz) < uTreeLod.y * wr) at = foot; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }`,
    fragmentShader: 'uniform sampler2D uPic; varying vec2 vPic; void main() { if (texture2D(uPic, vPic).a < 0.42) discard; gl_FragColor = vec4(1.0); }' });
}
export const CARD = { eye: { value: new THREE.Vector3() }, to: { value: new THREE.Vector3(0, 1, 0) } }; // the camera and the way to the light, for the shadows of the pictures (sky.js)
const oneCard = (r, o, c, sc, g, mat) => { const q = Math.abs(sc.right) < 60 ? 1 : 0; /* the view from above of probes.js is mirrored: its right side is negative */ if (mat.uniforms.uFirst.value !== q) { mat.uniforms.uFirst.value = q; mat.uniformsNeedUpdate = true; } g.setDrawRange(0, 6); }, bothCards = (r, o, c, sc, g) => g.setDrawRange(0, Infinity);
// items: [kind, variant, Matrix4, near] (near: 1 a real tree takes over close to the camera, 2 one that stands in a wood, 3 deep inside one). One draw for all.
export function woodsMesh(items) {
  if (!S.r || !items.length) return null; initTrees(); make();
  const n = items.length, g = S.unit.clone(), at = new Float32Array(n), im = new THREE.InstancedMesh(g, S.mat, n); let r = 1, top = 1;
  items.forEach(([k, v, mm, near], i) => { if (!S.want.has(k)) { S.want.add(k); S.late.push(k); S.due = true; } const b = number(k, v), q = S.list[b]; at[i] = b + 256 * (+near || 0); im.setMatrixAt(i, mm); if (q.w > r) r = q.w; if (q.top > top) top = q.top; });
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(at, 1)); g.boundingBox = new THREE.Box3(new THREE.Vector3(-r, -1, -r), new THREE.Vector3(r, top, r)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); im.castShadow = true; im.receiveShadow = false; im.customDepthMaterial = S.shade; im.onBeforeShadow = oneCard; im.onAfterShadow = bothCards; return im;
}
export const treeSheet = () => S.mat && { w: S.size.value.x, h: S.size.value.y, kinds: S.want.size, late: S.late /* kinds nobody foresaw: should be none */, dots: S.list.length && S.list.find((b) => b.px)?.px };
