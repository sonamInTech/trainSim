// Parts shared by the furnished driving cabs (vbCab.js, wapCab.js): vertex-coloured batching in tilted panel frames, one printed
// sheet for all labels, buttons, lamps, switches, dials with live needles, live screens, levers, rain on the glass, wipers, and
// the update / pick / dispose of the finished cab. A cab is shown only in the cab camera (see TrainOnTrack.showCab).
// Axes are those of the car body: x forward, y up, z right.
import { THREE, V3, PI, Batch, box, cyl, FONT, clamp } from '../lib/util.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const C = (h) => new THREE.Color(h), INK = C('#15171b');
export const RED = '#d3202c', YEL = '#f2c40f', GRN = '#17a05a', BLU = '#2368c4', WHT = '#e8e8e4';

// panel: colour of the instrument panels (labels are printed on it)
export function cabKit(name, panel) {
  const PANEL = C(panel), root = new THREE.Group(); root.name = name; const b = new Batch(), live = [];
  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); m.userData.own = true; return m; };
  const MAT = { plain: std({ vertexColors: true, roughness: 0.52, metalness: 0.08 }), gloss: std({ vertexColors: true, roughness: 0.22, metalness: 0.1 }), metal: std({ color: 0xb9bdc0, roughness: 0.28, metalness: 0.75 }), leather: std({ vertexColors: true, roughness: 0.42, metalness: 0.02 }) };
  // the cab is lit by the sky through its windows, not by the sun: a soft fill keeps the shaded sides readable
  const FILL = { value: 0.2 }, soft = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uFill = FILL; sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.06, 1.0, 0.92) * uFill;'); }; m.customProgramCacheKey = () => 'cabkit'; return m; }; for (const k in MAT) soft(MAT[k]);
  const surf = (nu, nv, f) => { const p = [], u = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [q, a, c] = f(i / nu, j / nv); p.push(q.x, q.y, q.z); u.push(a, c); if (i && j) { const k = j * (nu + 1) + i; ix.push(k - nu - 2, k - nu - 1, k, k, k - 1, k - nu - 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const flip = (g) => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } return g; };
  const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.receiveShadow = false; root.add(o); return o; };
  const tube = (pts, r, c, m = MAT.plain, closed = true) => b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.12), pts.length * 5, r, 6, closed), m, 0, 0, 0, 0, 0, 0, 1, 1, 1, c);
  const frame = (ox, oy, oz, ex, ez, tilt) => { const nx = -ez, nz = ex, c = Math.cos(tilt), s = Math.sin(tilt); return new THREE.Matrix4().makeBasis(new V3(ex, 0, ez), new V3(-nx * c, s, -nz * c), new V3(nx * s, c, nz * s)).setPosition(ox, oy, oz); };
  let F = new THREE.Matrix4(); const use = (f) => { F = f; }, mm = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const put = (g, m, x, y, z, c, rx = 0, ry = 0, rz = 0) => { m2.compose(new V3(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), new V3(1, 1, 1)); b.addM(g, m, mm.multiplyMatrices(F, m2), c); };
  const at = (o, x, y, z, rx = 0) => { m2.compose(new V3(x, y, z), q.setFromEuler(eu.set(rx, 0, 0)), new V3(1, 1, 1)); mm.multiplyMatrices(F, m2); mm.decompose(o.position, o.quaternion, o.scale); root.add(o); return o; };
  const SW = 2048, SH = 2048, cv = document.createElement('canvas'); cv.width = SW; cv.height = SH; const pg = cv.getContext('2d'); pg.fillStyle = panel; pg.fillRect(0, 0, SW, SH);
  let ax = 0, ay = 0, ah = 0; const sheetMat = std({ roughness: 0.5, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.08 });
  const print = (w, h, scale, draw, bg = panel) => { const W1 = Math.round(w * scale), H1 = Math.round(h * scale); if (ax + W1 + 4 > SW) { ax = 0; ay += ah + 4; ah = 0; } const x = ax, y = ay; ax += W1 + 4; ah = Math.max(ah, H1); pg.save(); pg.translate(x, y); pg.beginPath(); pg.rect(0, 0, W1, H1); pg.clip(); pg.fillStyle = bg; pg.fillRect(0, 0, W1, H1); draw(pg, W1, H1); pg.restore(); const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (x + 0.5 + uv.getX(i) * (W1 - 1)) / SW, 1 - (y + 0.5 + (1 - uv.getY(i)) * (H1 - 1)) / SH); return g; };
  const say = (g, t, x, y, s = 13, c = '#e9ebec', al = 'center', w = 700) => { g.fillStyle = c; g.font = `${w} ${s}px ${FONT.bar}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(t, x, y); };
  const plate = (x, y, w, h, c = PANEL, t = 0.012) => { put(new RoundedBoxGeometry(w, h, t, 2, 0.005), MAT.plain, x, y, t / 2 - 0.004, c); for (const a of [-1, 1]) for (const d of [-1, 1]) put(cyl(0.0042, 0.003, 8), MAT.metal, x + a * (w / 2 - 0.011), y + d * (h / 2 - 0.011), t - 0.003, null, PI / 2); };
  const face = (g, x, y, z) => put(g, sheetMat, x, y, z);
  const lamps = []; // { index, on(state) }
  const lampCol = [], lampPos = []; const lampAt = (x, y, z, r, col, on) => { m2.compose(new V3(x, y, z), q.setFromEuler(eu.set(PI / 2, 0, 0)), new V3(r / 0.01, 1, r / 0.01)); lampPos.push(new THREE.Matrix4().multiplyMatrices(F, m2)); lampCol.push(C(col)); lamps.push(on); };
  const ring = (x, y, r = 0.0135) => put(cyl(r, 0.006, 18), MAT.metal, x, y, 0.011, null, PI / 2);
  const push = (x, y, col, on = null, r = 0.0098) => { ring(x, y, r + 0.0036); if (on) lampAt(x, y, 0.0165, r, col, on); else put(cyl(r, 0.009, 16), MAT.gloss, x, y, 0.0155, C(col), PI / 2); };
  const mushroom = (x, y, col, tall = false) => { put(cyl(tall ? 0.0165 : 0.012, tall ? 0.026 : 0.016, 16), MAT.gloss, x, y, 0.02, C(tall ? YEL : '#c9ccce'), PI / 2); put(cyl(0.021, tall ? 0.026 : 0.008, 20, tall ? 0.019 : 0.0215), MAT.gloss, x, y, tall ? 0.044 : 0.032, C(col), PI / 2); if (tall) put(cyl(0.017, 0.004, 18), MAT.gloss, x, y, 0.059, C('#e0525b'), PI / 2); };
  const knob = (x, y, a = 0.5) => { put(cyl(0.0145, 0.006, 18), MAT.metal, x, y, 0.011, null, PI / 2); put(cyl(0.0115, 0.008, 16), MAT.plain, x, y, 0.016, INK, PI / 2); put(new RoundedBoxGeometry(0.008, 0.026, 0.013, 2, 0.002), MAT.plain, x, y, 0.024, C('#22252a'), 0, 0, a); put(box(0.0016, 0.012, 0.001), MAT.plain, x - Math.sin(a) * 0.006, y + Math.cos(a) * 0.006, 0.0312, C('#ffffff'), 0, 0, a); };
  // a dial with a moving needle. val(state) 0..1 runs over 270 degrees
  const gauge = (x, y, r, art, val) => { put(cyl(r + 0.008, 0.02, 28), MAT.plain, x, y, 0.012, INK, PI / 2); face(print(r * 2, r * 2, 1500, (g, w) => { g.fillStyle = panel; g.fillRect(0, 0, w, w); g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 1, 0, 7); g.fillStyle = art.bg; g.fill(); g.translate(w / 2, w / 2); const R = w / 2; for (let i = 0; i <= art.n * 5; i++) { const a = (-225 + (270 * i) / (art.n * 5)) * PI / 180, big = i % 5 === 0; g.strokeStyle = art.fg; g.lineWidth = big ? R * 0.035 : R * 0.016; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93); g.lineTo(Math.cos(a) * R * (big ? 0.78 : 0.86), Math.sin(a) * R * (big ? 0.78 : 0.86)); g.stroke(); if (big) say(g, String(Math.round((art.max * i) / (art.n * 5) * 10) / 10), Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * (art.fs || 0.2), art.fg); } say(g, art.unit, 0, R * 0.36, R * 0.17, art.fg); if (art.name) say(g, art.name, 0, R * 0.72, R * 0.15, art.fg); }), x, y, 0.0235);
    const n = new THREE.Group(), nm = new THREE.Mesh(new THREE.BoxGeometry(r * 0.045, r * 0.98, 0.002), art.needleMat ||= Object.assign(new THREE.MeshBasicMaterial({ color: art.nc || '#ffffff' }), {})); nm.material.userData.own = true; nm.position.y = r * 0.31; n.add(nm); const hub = new THREE.Mesh(cyl(r * 0.11, 0.005, 14), nm.material); hub.rotation.x = PI / 2; n.add(hub); at(n, x, y, 0.027); const base = n.quaternion.clone(), tw = new THREE.Quaternion(), Z = new V3(0, 0, 1); let cur = 0; live.push((s, dt) => { cur += (clamp(val(s), 0, 1.02) - cur) * Math.min(1, dt * 5); n.quaternion.copy(base).multiply(tw.setFromAxisAngle(Z, (135 - 270 * cur) * PI / 180)); }); };
  // a screen: own canvas, redrawn a few times a second
  const screenAt = (x, y, w, h, pxw, z, draw, every = 0.25) => { const c = document.createElement('canvas'); c.width = pxw; c.height = Math.round((pxw * h) / w); const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshBasicMaterial({ map: t, color: 0xdddddd }); m.userData.own = true; const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); at(o, x, y, z); let wait = Math.random() * every; live.push((s, dt) => { wait -= dt; if (wait > 0) return; wait = every; g.save(); draw(g, c.width, c.height, s); g.restore(); t.needsUpdate = true; m.color.setScalar(s.night ? 0.62 : 0.95); }); return o; };
  const bezel = (x, y, w, h, name) => { put(new RoundedBoxGeometry(w, h, 0.03, 3, 0.008), MAT.plain, x, y, 0.008, INK); for (const a of [-1, 1]) for (const d of [-1, 1]) put(cyl(0.0045, 0.004, 8), MAT.metal, x + a * (w / 2 - 0.013), y + d * (h / 2 - 0.013), 0.024, null, PI / 2); if (name) face(print(w * 0.5, 0.012, 1500, (g, W1, H1) => say(g, name, W1 / 2, H1 / 2, 13)), x, y - h / 2 - 0.011, 0.004); };
  // levers swing about an axis across the desk, forward = away from the driver
  const lever = (x, y, make, val) => { const o = new THREE.Group(), lb = new Batch(); make(lb); lb.build(o, { cast: false, receive: false }); at(o, x, y, 0); const base = o.quaternion.clone(), tw = new THREE.Quaternion(), X = new V3(1, 0, 0); let cur = 0; live.push((s, dt) => { cur += (val(s) - cur) * Math.min(1, dt * 12); o.quaternion.copy(base).multiply(tw.setFromAxisAngle(X, cur)); }); return o; };
  const hits = [], hit = (x0, x1, y0, y1, z1, act, z0 = -0.01) => hits.push({ inv: F.clone().invert(), box: new THREE.Box3(new V3(x0, y0, z0), new V3(x1, y1, z1)), act });
  // glass with rain: drops run back with speed, wipers clear two arcs. uWipe: wiper pivots (u, u), arm reach in u and v
  const rainGlass = ([a, c, d, e]) => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uRain: { value: 0 }, uT: { value: 0 }, uDay: { value: 1 }, uSpeed: { value: 0 }, uSwept: { value: 0 }, uWipe: { value: new THREE.Vector4(a, c, d, e) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uRain, uT, uDay, uSpeed, uSwept; uniform vec4 uWipe;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float drops(vec2 uv, vec2 n, float k){ uv.y += uT * (0.02 + uSpeed * 0.0012) * k; vec2 g = uv * n, c = floor(g), f = fract(g) - 0.5; float r = h1(c + k * 7.0), age = fract(uT * (0.12 + 0.2 * r) + r * 9.0); vec2 o = vec2(h1(c + 3.1), h1(c + 5.7)) - 0.5; float d = length((f - o * 0.55) * vec2(1.0, 0.8 - 0.25 * min(1.0, uSpeed / 40.0))), R = (0.1 + 0.2 * r) * smoothstep(0.0, 0.15, age) * (1.0 - age * 0.35); return step(0.35, r) * smoothstep(R, R * 0.55, d) * (0.35 + 0.65 * smoothstep(-R, R, f.y - o.y * 0.55)); }
      void main(){ float sheen = 0.03 * smoothstep(0.35, 0.0, abs(vUv.x + vUv.y * 0.35 - 0.42)) + 0.012; float w = 1.0; if (uRain > 0.0) { for (int s = 0; s < 2; s++) { vec2 p = (vUv - vec2(s == 0 ? uWipe.x : uWipe.y, -0.06)) * uWipe.zw; float r = length(p), a = atan(p.x, p.y); if (r > 0.18 && r < 0.92 && abs(a) < 0.92) w = min(w, 0.3 + 0.35 * uSwept); } }
        float d = uRain * w * clamp(drops(vUv, vec2(46.0, 21.0), 1.0) + drops(vUv + 0.37, vec2(78.0, 37.0), 1.6) * 0.8, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.85, 0.92, 1.0), vec3(0.75, 0.8, 0.84), d) * (0.15 + 0.85 * uDay), sheen * uDay + d * 0.5); }` }); m.userData.own = true; return m; };
  // needle: a pointer or small part turned about the panel's normal. angle(state) in radians
  const spin = (o, angle, rate = 5) => { const base = o.quaternion.clone(), tw = new THREE.Quaternion(), Z = new V3(0, 0, 1); let cur = 0; live.push((s, dt) => { cur += (angle(s) - cur) * Math.min(1, dt * rate); o.quaternion.copy(base).multiply(tw.setFromAxisAngle(Z, cur)); }); return o; };

  const P = MAT.plain;
  // switch: a black bat lever on a small plate; on(state) flips it
  const flick = (x, y, on, up = true) => { put(box(0.021, 0.044, 0.004), P, x, y, 0.009, C('#0c0d0f')); put(cyl(0.0068, 0.008, 10), MAT.metal, x, y, 0.013, null, PI / 2); const bat = (l) => { l.add(new RoundedBoxGeometry(0.0085, 0.0085, 0.026, 2, 0.003), MAT.gloss, 0, 0, 0.016, 0, 0, 0, 1, 1, 1, C('#2b2e32')); }; if (on) { const o = lever(x, y, bat, (s) => (on(s) ? -0.55 : 0.55)); return o; } put(new RoundedBoxGeometry(0.0085, 0.0085, 0.028, 2, 0.003), MAT.gloss, x, y + (up ? 0.007 : -0.007), 0.024, C('#2b2e32'), up ? -0.5 : 0.5); };
  // white-faced panel meter
  const meter = (x, w, h, y, art) => { put(new RoundedBoxGeometry(w + 0.01, h + 0.01, 0.012, 2, 0.003), P, x, y, 0.012, C('#c9cbcb')); face(print(w, h, 1800, art, '#f1f1ea'), x, y, 0.0185); };
  // upright strip meter with a red pointer. val(state) 0..1
  const strip = (x, y0, top, unit, val) => {
    meter(x, 0.04, 0.09, y0, (g, w, h) => { g.strokeStyle = '#222'; for (let i = 0; i <= 10; i++) { const y = h * (0.86 - i * 0.072); g.lineWidth = i % 5 ? 1.2 : 2.4; g.beginPath(); g.moveTo(w * 0.62, y); g.lineTo(w * (i % 5 ? 0.78 : 0.9), y); g.stroke(); if (i % 5 === 0) say(g, String(top * i / 10), w * 0.32, y, 16, '#222'); } say(g, unit, w / 2, h * 0.94, 13, '#222'); });
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0024, 0.0015), new THREE.MeshBasicMaterial({ color: 0xc01a1a })); p.material.userData.own = true; at(p, x + 0.009, y0 - 0.033, 0.0205); const base = p.position.clone(), up = new V3().setFromMatrixColumn(F, 1); let cur = 0; live.push((s, dt) => { cur += (clamp(val(s), 0, 1) - cur) * Math.min(1, dt * 4); p.position.copy(base).addScaledVector(up, cur * 0.065); });
  };

  // linings: materials whose own glow follows daylight; wipers: [{ g, angle(sweep 0..1) }]
  function finish({ linings = [], glass, wipers }) {
    b.build(root, { cast: false, receive: false }); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; sheetMat.map = tex; sheetMat.emissiveMap = tex;
    const bulbs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.009, 16), new THREE.MeshBasicMaterial(), lampPos.length); bulbs.material.userData.own = true; lampPos.forEach((m, i) => bulbs.setMatrixAt(i, m)); root.add(bulbs); const tmpC = new THREE.Color(), was = [];
    root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    const inv = new THREE.Matrix4(), ray = new THREE.Ray(), loc = new THREE.Ray(), out = new V3(), AXZ = new V3(0, 0, 1), tq = new THREE.Quaternion(); for (const w of wipers) w.q = w.g.quaternion.clone(); let wipe = 0, wiperOn = false, sweep = 0;
    let state = { t: 0, kmh: 0, throttle: 0, brake: 0, brakeCmd: 0, reverser: 1, pantos: true, limit: 110, next: null, signal: null, clock: '', msg: '' }, tick = 0, lastNight = null;
    return {
      root, hits,
      // which control lies under a ray from the camera (world space)
      pick(r) { inv.copy(root.matrixWorld).invert(); ray.copy(r).applyMatrix4(inv); let best = null, bd = 1e9; for (const h of hits) if (loc.copy(ray).applyMatrix4(h.inv).intersectBox(h.box, out)) { const d = out.distanceToSquared(loc.origin); if (d < bd) { bd = d; best = h.act; } } return best; },
      toggleWiper() { wiperOn = !wiperOn; return wiperOn; },
      update(dt, read) {
        state.t += dt; tick -= dt; const f = read.fast; state.kmh = f.kmh; state.throttle = f.throttle; state.brake = f.brake; state.brakeCmd = f.brakeCmd; state.reverser = f.reverser; state.eb = f.eb; state.moving = f.kmh > 0.5; state.night = f.night > 0.5; state.rain = f.rain > 0; state.lights = f.lights; state.horn = f.horn; if (tick <= 0) { tick = 0.12; Object.assign(state, read.slow()); }
        state.blink = state.t % 1 < 0.5; state.cruise = state.throttle > 0 && Math.abs(state.kmh - (state.limit || 999)) < 12; state.vigil = state.moving && state.t % 60 > 56; state.wiper = wiperOn || f.rain > 0; for (const u of live) u(state, dt);
        lamps.forEach((on, i) => { const v = on && on(state) ? 1 : 0; if (was[i] === v) return; was[i] = v; tmpC.copy(lampCol[i]); if (v) tmpC.multiplyScalar(1.25).addScalar(0.12); else tmpC.multiplyScalar(0.28); bulbs.setColorAt(i, tmpC); bulbs.instanceColor.needsUpdate = true; });
        const day = 1 - f.night; if (lastNight !== day) { lastNight = day; for (const m of linings) m.emissiveIntensity = 0.045 + 0.185 * day; sheetMat.emissiveIntensity = 0.12 + 0.14 * day; FILL.value = 0.075 + 0.2 * day; }
        const go = state.wiper, u = glass.uniforms; u.uRain.value += ((f.rain > 0 ? Math.min(1, 0.55 + f.rain * 0.5) : 0) - u.uRain.value) * Math.min(1, dt); u.uT.value = state.t % 1000; u.uDay.value = 0.12 + 0.88 * day; u.uSpeed.value = f.kmh / 3.6; if (go || wipe > 0.001) { sweep += dt * 2.6; wipe = 0.5 - 0.5 * Math.cos(sweep); if (!go && wipe < 0.02) { wipe = 0; sweep = 0; } } u.uSwept.value = go ? 0.5 - 0.5 * Math.cos(sweep) : 1; for (const w of wipers) w.g.quaternion.copy(w.q).multiply(tq.setFromAxisAngle(AXZ, w.angle(wipe)));
      },
      dispose() { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m && m.userData.own) { m.map && m.map.dispose(); m.dispose(); } }); },
    };
  }
  return { root, b, live, std, MAT, soft, surf, flip, mesh, tube, frame, use, put, at, print, say, plate, face, ring, push, lampAt, mushroom, knob, gauge, screenAt, bezel, lever, spin, hit, rainGlass, flick, meter, strip, finish };
}
