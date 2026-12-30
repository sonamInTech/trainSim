// What stands and lies along the railway's own land: relay and battery boxes of the signals with their cable route and cable markers.
// The walls and fences are in walls.js.
import { THREE, V3, PI, Batch, box, rng } from '../lib/util.js';
import { photo, weather } from './photo.js';

const C = (h) => new THREE.Color(h); let MATS = null;
function mats() {
  return (MATS ||= {
    plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }),
    slab: weather(new THREE.MeshStandardMaterial({ vertexColors: true, map: photo('grain'), roughness: 0.95, color: new THREE.Color().setRGB(2.1, 2.05, 1.95) }), { k: 0.9 }),
  });
}
export function* linesideGen(W, s0, s1, seed) { s0 = Math.max(s0, W.net.lo); s1 = Math.min(s1, W.net.hi); if (s1 <= s0) return new THREE.Group(); /* nothing behind the buffers */
  const P = W.path, G = W.ground, net = W.net, land = W.land, R = W.route, st = W.layout.stations, g = new THREE.Group(), r = rng(seed), M = mats(), b = new Batch(), at = {}, tun = R.tunnels || [];
  const put = (geo, s, d, y, c, ry = 0) => { P.at(s, at); const h = at.h; b.add(geo, M.plain, at.x - Math.sin(h) * d, y, at.z + Math.cos(h) * d, 0, -h + ry, 0, 1, 1, 1, C(c)); };
  const clear = (s, m) => s > net.lo && s < net.hi && !tun.some((t) => s > t.s0 - m && s < t.s1 + m) && !R.bridges.some((q) => Math.abs(s - q.s) < q.len / 2 + m) && !W.layout.crossings.some((c) => Math.abs(c.s - s) < m);
  const right = (s) => net.rightEdge(s), road = (s, d) => { if (!land) return 1e9; const w = P.world(s, d, 0); return land.roads.hit(w.x, w.z); };
  /* boxes at the signals: a relay case with double doors, a slim battery case, on a plinth; cables come up from the route beside it */
  for (const sg of net.signals) { const s = sg.s + 2.6; if (s < s0 || s >= s1 || !clear(s, 9)) continue; const d0 = sg.vd < 0.5 * right(s) ? -5.5 : right(s) + 5.5, d = W.yards.clear(s, d0, Math.sign(d0), 3.1), f = d < 0 ? 0 : PI; if (d === null) continue; if (net.nearTrack(s, d) < 4.4 || road(s, d) < 1.2 || net.roofAt(s, d) || st.some((q) => s > q.s0 - 4 && s < q.s1 + 4)) continue; const y = G.height(s, d), top = Math.max(y + 0.12, P.at(s, at).y - 0.6);
    put(box(2.5, top - y + 0.5, 0.95), s, d, (top + y - 0.5) / 2, '#aaa69b'); for (const [x, w, h, k] of [[-0.55, 1.05, 1.55, '#b9bfbf'], [0.62, 0.72, 1.2, '#aeb6b7']]) { put(box(w, h, 0.62), s + x, d, top + h / 2 + 0.06, k); put(box(w + 0.1, 0.05, 0.74), s + x, d, top + h + 0.09, '#8f9698'); for (const e of [-1, 1]) { put(box(w / 2 - 0.03, h - 0.12, 0.02), s + x + e * w / 4, d + (d < 0 ? 1 : -1) * 0.318, top + h / 2 + 0.06, '#c6cbca'); put(box(0.03, 0.14, 0.03), s + x + e * 0.05, d + (d < 0 ? 1 : -1) * 0.335, top + h * 0.55, '#3b3d3e'); for (let q = 0; q < 4; q++) put(box(w * 0.3, 0.018, 0.012), s + x + e * w / 4, d + (d < 0 ? 1 : -1) * 0.332, top + h - 0.16 - q * 0.05, '#5a5f60'); } }
    put(box(0.2, 0.12, 0.012), s - 0.55, d + (d < 0 ? 1 : -1) * 0.334, top + 1.2, '#c9a21c'); yield; }
  /* cable route: concrete slabs along the cess through station limits, a marker every 60 m elsewhere */
  const inYard = (s) => net.stations.some((q) => (s > q.a0 - 90 && s < q.st.s0 - 6) || (s > q.st.s1 + 6 && s < q.b0 + 90)), D = -4.75;
  { const slab = new THREE.BoxGeometry(0.96, 0.09, 0.38), M4 = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new V3(1, 1, 1); for (let s = Math.ceil(s0); s < s1; s++) { if (s % 24 === 23) yield; if (!inYard(s) || !clear(s, 6) || road(s, D) < 0.6 || W.yards.at(s, D, 3.2) < 3.2) continue; P.at(s, at); const y = G.height(s, D); if (Math.abs(y - at.y + 0.64) > 0.35) continue; q.setFromEuler(e.set((r() - 0.5) * 0.03, -at.h + (r() - 0.5) * 0.03, (r() - 0.5) * 0.02)); M4.push(m.compose(new V3(at.x - Math.sin(at.h) * D, y + 0.035, at.z + Math.cos(at.h) * D), q, one).clone()); }
    if (M4.length) { const col = new THREE.Float32BufferAttribute(new Float32Array(slab.attributes.position.count * 3).fill(1), 3); slab.setAttribute('color', col); const im = new THREE.InstancedMesh(slab, M.slab, M4.length), c = new THREE.Color(); M4.forEach((x, i) => { im.setMatrixAt(i, x); im.setColorAt(i, c.setScalar(0.62 + r() * 0.2)); }); im.receiveShadow = true; im.userData.nearOnly = 170; im.userData.nearAt = P.world((s0 + s1) / 2, D, 0); g.add(im); } }
  for (let s = Math.ceil(s0 / 60) * 60 + 19; s < s1; s += 60) { const d = -5.1; if (!clear(s, 8) || road(s, d) < 0.8 || W.yards.at(s, d, 2.6) < 2.6 || st.some((q) => s > q.s0 - 20 && s < q.s1 + 20)) continue; const y = G.height(s, d); put(box(0.13, 0.62, 0.13), s, d, y + 0.2, '#b9b5a9'); put(box(0.135, 0.13, 0.135), s, d, y + 0.45, '#b8301f'); }
  b.build(g); return g;
}
